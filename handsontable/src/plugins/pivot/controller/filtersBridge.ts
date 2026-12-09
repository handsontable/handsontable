import type { HotInstance } from '../../../core/types';
import { summarizeFilter, valuesForLabels } from '../engine';
import type { FiltersPort, OpenFilterOptions, RawFieldFilter } from './controller';
import { fieldColumn } from './fieldColumn';

const FILTER_ITEMS = new Set([
  'filter_by_condition',
  'filter_operators',
  'filter_by_condition2',
  'filter_by_value',
  'filter_action_bar',
]);

type Entry = { column: number; operation: string; conditions: { name: string; args: unknown[] }[] };

/**
 * The parts of the Filters plugin the bridge calls.
 */
interface FiltersApi {
  enabled: boolean;
  exportConditions(): Entry[];
  addCondition(column: number, name: string, args: unknown[], operation?: string): void;
  removeConditions(column: number): void;
  clearConditions(): void;
  importConditions(conditions: Entry[]): void;
  filter(): void;
}

/**
 * Wraps the raw grid's public Filters API and opens its real filter UI from toolbar elements. It adds
 * no listeners of its own: the `Pivot` plugin forwards the raw grid's hooks and the document's
 * `pointerdown` to `clearCounts()`, `filterMenuItems()`, `handleMenuHide()`, and `snapshotSelection()`,
 * so they are released with the plugin. While the Filters plugin is off, every read answers "no
 * filter" and every write does nothing.
 */
export class FiltersBridge implements FiltersPort {
  /**
   * The raw grid.
   */
  #raw: HotInstance;
  /**
   * The raw grid's filter menu is open because `openFilter()` opened it.
   */
  #fromToolbar = false;
  /**
   * The element `openFilter()` anchored the menu to.
   */
  #anchor: HTMLElement | null = null;
  /**
   * The callback that gives the focus back when the menu closes (`OpenFilterOptions.restoreFocus`).
   */
  #restoreFocus: (() => void) | null = null;
  /**
   * The raw grid's selection when `openFilter()` ran, put back when the menu closes.
   */
  #savedSelection: ReturnType<HotInstance['getSelected']> = undefined;
  /**
   * The selection captured at the last `pointerdown` (`snapshotSelection()`), until `openFilter()` takes it.
   */
  #snapshot: { selection: ReturnType<HotInstance['getSelected']> } | null = null;
  /**
   * Distinct value count per field, over all source rows; cleared when the raw data changes.
   */
  #distinctCounts = new Map<string, number>();

  /**
   * Creates the bridge for a raw grid.
   *
   * @param {HotInstance} raw The raw grid.
   */
  constructor(raw: HotInstance) {
    this.#raw = raw;
  }

  /**
   * Returns the raw grid's Filters plugin while it runs, else `null`.
   */
  #filters(): FiltersApi | null {
    const filters = this.#raw.getPlugin('filters') as unknown as FiltersApi | undefined;

    return filters?.enabled ? filters : null;
  }

  /**
   * Returns the conditions of every filtered column (`[]` while the Filters plugin is off).
   */
  #entries(): Entry[] {
    return this.#filters()?.exportConditions() ?? [];
  }

  /**
   * Returns each filtered field with its chip summary.
   *
   * @returns {Array<{ field: string, summary: string }>}
   */
  getFilteredFields(): { field: string; summary: string }[] {
    const entries = this.#entries();

    return entries.map((entry) => {
      const visual = this.#raw.toVisualColumn(entry.column);
      const field = String(this.#raw.colToProp(visual));

      return { field, summary: summarizeFilter(entry, () => this.#distinctCount(field, visual)) };
    });
  }

  /**
   * Reads the raw filter of `field`: a by-value list, or a condition summary (with the by-value part
   * kept apart when the filter has both). `null` when the field has no filter.
   *
   * @param {string} field The field key.
   * @returns {RawFieldFilter | null}
   */
  getFieldFilter(field: string): RawFieldFilter | null {
    const visual = fieldColumn(this.#raw, field) as number;
    const entry = this.#entryAt(visual);

    if (!entry || entry.conditions.length === 0) {
      return null;
    }

    const [first] = entry.conditions;

    if (entry.conditions.length === 1 && first?.name === 'by_value' && Array.isArray(first.args[0])) {
      return { kind: 'values', values: [...(first.args[0] as unknown[])] };
    }

    const distinct = () => this.#distinctCount(field, visual);
    const filter: RawFieldFilter = {
      kind: 'condition',
      summary: summarizeFilter(entry, distinct),
      sentence: summarizeFilter(entry, distinct, 'words'),
    };
    const byValue = entry.conditions.find(c => c.name === 'by_value' && Array.isArray(c.args[0]));

    if (byValue) {
      const others = {
        operation: entry.operation === 'conjunction' ? 'conjunction' : 'disjunction',
        conditions: entry.conditions.filter(c => c !== byValue),
      };

      filter.values = [...(byValue.args[0] as unknown[])];
      filter.others = {
        summary: summarizeFilter(others, distinct),
        sentence: summarizeFilter(others, distinct, 'words'),
      };
    }

    return filter;
  }

  /**
   * Sets a by-value filter on `field` that keeps the raw values behind the `keep` labels; `null`
   * removes the filter.
   *
   * @param {string} field The field key.
   * @param {string[] | null} keep The display labels to keep, or `null` for no filter.
   */
  setFieldFilter(field: string, keep: string[] | null): void {
    const filters = this.#filters();
    const column = fieldColumn(this.#raw, field) as number;

    if (!filters) {
      return;
    }

    filters.removeConditions(column);

    if (keep !== null) {
      // Handsontable compares the raw cell values strictly, so each label becomes the raw values that carry it.
      const values = valuesForLabels(this.#raw.getSourceDataAtCol(column) as unknown[], keep);

      filters.addCondition(column, 'by_value', [values]);
    }

    filters.filter();
  }

  /**
   * Returns a copy of the raw source values of the column of `field`.
   *
   * @param {string} field The field key.
   * @returns {unknown[]}
   */
  getColumnValues(field: string): unknown[] {
    return [...(this.#raw.getSourceDataAtCol(fieldColumn(this.#raw, field) as number) as unknown[])];
  }

  /**
   * Sets a by-value filter on `field` from raw values (`null` for none). With `keepConditions`, the
   * field's other conditions stay and the list joins them.
   *
   * @param {string} field The field key.
   * @param {unknown[] | null} values The raw values to keep, or `null` for no by-value part.
   * @param {{ keepConditions?: boolean }} [options] Whether to keep the field's other conditions.
   */
  setFieldValues(field: string, values: unknown[] | null, options: { keepConditions?: boolean } = {}): void {
    const filters = this.#filters();
    const column = fieldColumn(this.#raw, field) as number;
    const entry = options.keepConditions ? this.#entryAt(column) : undefined;
    const others = entry ? entry.conditions.filter(c => c.name !== 'by_value') : [];

    if (!filters) {
      return;
    }

    filters.removeConditions(column);

    if (others.length > 0 && entry) {
      // Handsontable's own menu keeps a by-value list next to conditions the same way: ANDed to a
      // conjunction, or as the extra condition of a disjunction.
      const or = entry.operation !== 'conjunction' && others.length > 1;
      let operation = 'conjunction';

      if (or) {
        operation = values === null ? 'disjunction' : 'disjunctionWithExtraCondition';
      }

      others.forEach(c => filters.addCondition(column, c.name, c.args, operation));

      if (values !== null) {
        filters.addCondition(column, 'by_value', [values], operation);
      }
    } else if (values !== null) {
      filters.addCondition(column, 'by_value', [values]);
    }

    filters.filter();
  }

  /**
   * Opens the raw grid's filter menu for `field` at `anchor`, with only the filter items. Does nothing
   * without the Filters and DropdownMenu plugins.
   *
   * @param {string} field The field key.
   * @param {HTMLElement} anchor The element the menu opens under.
   * @param {OpenFilterOptions} [options] Where the focus goes when the menu closes.
   */
  openFilter(field: string, anchor: HTMLElement, options: OpenFilterOptions = {}): void {
    const dropdownMenu = this.#raw.getPlugin('dropdownMenu');

    // The filter menu is the dropdown menu of the field's column: without both plugins there is none.
    if (!this.#filters() || !dropdownMenu?.enabled) {
      return;
    }

    const column = fieldColumn(this.#raw, field) as number;
    const rect = anchor.getBoundingClientRect();
    const win = this.#raw.rootWindow;

    // Handsontable's document mousedown has already deselected by click time, so prefer the pointerdown snapshot.
    this.#savedSelection = this.#snapshot ? this.#snapshot.selection : this.#raw.getSelected();
    this.#snapshot = null;
    this.#anchor = anchor;
    this.#restoreFocus = options.restoreFocus ?? null;
    this.#fromToolbar = true;
    this.#raw.selectColumns(column);

    let opened = false;

    try {
      dropdownMenu.open(
        { top: rect.bottom + win.scrollY, left: rect.left + win.scrollX },
        undefined,
        () => anchor.getBoundingClientRect(),
      );
      opened = !!dropdownMenu.menu?.isOpened();
    } finally {
      // No open menu means no `afterDropdownMenuHide` will ever reset the toolbar-only state.
      if (!opened) {
        this.#reset(false);
      }
    }
  }

  /**
   * Removes the raw filter of `field`.
   *
   * @param {string} field The field key.
   */
  clearFilter(field: string): void {
    const filters = this.#filters();

    if (!filters) {
      return;
    }

    filters.removeConditions(fieldColumn(this.#raw, field) as number);
    filters.filter();
  }

  /**
   * Removes the raw filters of every column.
   */
  clearAllFilters(): void {
    const filters = this.#filters();

    if (!filters) {
      return;
    }

    filters.clearConditions();
    filters.filter();
  }

  /**
   * Returns the conditions of the Filters plugin as plain data (`[]` while the plugin is off).
   *
   * @returns {unknown[]}
   */
  exportConditions(): unknown[] {
    return this.#entries();
  }

  /**
   * Replaces the conditions of the Filters plugin and runs one filter pass. Does nothing while the
   * plugin is off: a grid being destroyed turns Filters off before the Pivot plugin releases its UI.
   *
   * @param {unknown[]} conditions The result of `exportConditions()`.
   */
  importConditions(conditions: unknown[]): void {
    const filters = this.#filters();

    if (!filters) {
      return;
    }

    filters.importConditions(conditions as Entry[]);
    filters.filter();
  }

  /**
   * Forgets the distinct value counts: the raw data changed.
   */
  clearCounts(): void {
    this.#distinctCounts.clear();
  }

  /**
   * Remembers the raw grid's selection at a `pointerdown` anywhere in the document, before the grid's
   * own outside-click handler drops it (see `openFilter()`).
   */
  snapshotSelection(): void {
    if (!this.#fromToolbar) {
      this.#snapshot = { selection: this.#raw.getSelected() };
    }
  }

  /**
   * Leaves only the filter items in the raw grid's dropdown menu while `openFilter()` opened it
   * (`beforeDropdownMenuSetItems`). Changes `items` in place.
   */
  filterMenuItems(items: { key?: string }[]): void {
    if (!this.#fromToolbar) {
      return;
    }

    const kept = items.filter(item => item.key !== undefined && FILTER_ITEMS.has(item.key));

    items.splice(0, items.length, ...kept);
  }

  /**
   * Ends a filter menu `openFilter()` opened (`afterDropdownMenuHide`): the selection and the focus go
   * back where they were.
   */
  handleMenuHide(): void {
    this.#reset(true);
  }

  /**
   * Returns the filter conditions of the column at `visualColumn`, if it has any.
   */
  #entryAt(visualColumn: number): Entry | undefined {
    const physical = this.#raw.toPhysicalColumn(visualColumn);

    return this.#entries().find(e => e.column === physical);
  }

  /**
   * Counts the distinct values of a column (blanks as one), memoized per field.
   */
  #distinctCount(field: string, visualColumn: number): number {
    let count = this.#distinctCounts.get(field);

    if (count === undefined) {
      const values = this.#raw.getSourceDataAtCol(visualColumn) as unknown[];

      count = new Set(values.map(v => (v === null || v === undefined ? '' : String(v)))).size;
      this.#distinctCounts.set(field, count);
    }

    return count;
  }

  /**
   * Ends the toolbar-only state: puts the selection back and, with `restoreFocus`, the focus.
   */
  #reset(restoreFocus: boolean): void {
    if (!this.#fromToolbar) {
      return;
    }

    this.#fromToolbar = false;

    const selection = this.#savedSelection;

    if (selection && selection.length > 0) {
      this.#raw.selectCells(selection);
    } else {
      this.#raw.deselectCell();
    }

    // A re-render on filterChange may have replaced the anchor: the UI's callback finds its successor,
    // and a detached anchor is never focused.
    if (restoreFocus) {
      if (this.#restoreFocus) {
        this.#restoreFocus();
      } else if (this.#anchor?.isConnected) {
        this.#anchor.focus();
      }
    }

    this.#anchor = null;
    this.#restoreFocus = null;
  }
}
