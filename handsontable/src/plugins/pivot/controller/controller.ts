import type { HotInstance } from '../../../core/types';
import {
  applyDateDisplays, autoDateUnits, buildPreview, cloneConfig, countColumnGroups, defaultTotals, emptyConfig,
  fieldItems, fieldLabelKeys, fieldValueLabels, getHeaderRole, groupFields, dateKeyRenames, earliestDate,
  inferDefaultConfig, labelsOfValues, normalizeConfig, regroupDate, unplacedDates, valuesForLabels, resolvePivot,
  sameConfig, totalsOf,
  type DateUnit, type LabelKeysOf, type ColumnKey, type FieldDescriptor, type FieldItem, type HeaderRole,
  type PivotConfig, type PivotPreview, type PivotResult,
} from '../engine';
import { isCurrent, keptValues, rawValuePart, regroupState, type DateFilterState } from './dateFilters';
import { readCellSource, type CellSource } from './cellSource';
import { Emitter } from './emitter';
import { GridSource, type PivotSource, type SourceColumn } from './source';
import { isEmptyChanges, type SourceChanges } from './sourceChanges';
import { SourceRowCache } from './sourceRows';

/**
 * A field's filter as a UI can show it: a by-value filter as the display labels it keeps, or any other
 * filter as the chip summary (`> 1000`) and, when the port provides it, a sentence in everyday words
 * (`greater than 1,000`).
 */
export type FieldFilter =
  | { kind: 'values'; keep: string[] }
  | { kind: 'condition'; summary: string; sentence?: string };

export type PivotEvents = { configChange: [PivotConfig]; toggle: [boolean]; filterChange: []; commandsChange: [] };

/**
 * An action one UI offers to the others, by name only (`addCommand`): the pivot wizard's "Summarize
 * your data", which the toolbar and the sidebar show as their start button. The core never renders it.
 */
export interface PivotCommand {
  /**
   * A stable id, unique among the commands (menu item keys use it).
   */
  key: string;
  /**
   * The command's name ("Summarize your data").
   */
  label: string;
  /**
   * Marks a way to start a layout (the wizard): on an empty layout the fields UIs show only their start
   * prompt, whose "Guide me" runs it, next to their own "Start from scratch".
   */
  start?: boolean;
  run(options?: PivotCommandRunOptions): void;
}

/**
 * What the UI that runs a command passes to it.
 */
export interface PivotCommandRunOptions {
  /**
   * Where the focus goes once the command changed the layout (the wizard's Finish): the runner knows
   * its controls (the start prompt is gone by then), the command does not. Without it, the command
   * puts the focus back on what had it.
   */
  focusAfterFinish?(): void;
}

export interface PivotView {
  show(result: PivotResult, config: PivotConfig): void;
  /**
   * Shows the pivot grid (`true`) or the raw grid, and renders the grid that is shown unless `render`
   * is `false` (the caller renders it right after, e.g. with `show()`).
   */
  setVisible(on: boolean, render?: boolean): void;
  getGrid(): HotInstance;
}

/**
 * A field's filter as the raw grid's `filters` plugin holds it: a single by-value condition (its raw
 * values, blanks as `''`), or anything else as the chip summary.
 */
/**
 * Options of `openFilter`.
 */
export interface OpenFilterOptions {
  /**
   * Gives focus back when the filter menu closes, instead of focusing the anchor (which a re-render
   * on `filterChange` may have replaced).
   */
  restoreFocus?: () => void;
}

export type RawFieldFilter =
  | { kind: 'values'; values: unknown[] }
  | {
    kind: 'condition';
    summary: string;
    sentence?: string;
    /**
     * The values of a by-value condition the column holds next to other conditions.
     */
    values?: unknown[];
    /**
     * The summary of the other conditions alone, when `values` is set.
     */
    others?: { summary: string; sentence?: string };
  };

export interface FiltersPort {
  getFilteredFields(): { field: string; summary: string }[];
  getFieldFilter(field: string): RawFieldFilter | null;
  /**
   * Replaces the field's conditions with a by-value filter keeping the cells whose display label is
   * in `keep`, or removes them (`null`), then runs one filter pass.
   */
  setFieldFilter(field: string, keep: string[] | null): void;
  /**
   * Returns the raw values of the field's column over every source row, filtered or not.
   */
  getColumnValues(field: string): unknown[];
  /**
   * Replaces the field's conditions with a by-value filter that keeps exactly `values` (raw cell
   * values, blanks as `''`), or removes them (`null`), then runs one filter pass. With
   * `keepConditions`, only the by-value part is replaced: the column's other conditions stay.
   */
  setFieldValues(field: string, values: unknown[] | null, options?: { keepConditions?: boolean }): void;

  /**
   * Opens the raw grid's filter menu for `field` at `anchor`. When it closes, focus goes back through
   * `options.restoreFocus`, else to `anchor` while it is still in the document.
   */
  openFilter(field: string, anchor: HTMLElement, options?: OpenFilterOptions): void;
  clearFilter(field: string): void;
  clearAllFilters(): void;
  /**
   * Returns the filters as plain data, for a snapshot a draft can put back.
   */
  exportConditions?(): unknown[];
  /**
   * Replaces the filters with a snapshot of `exportConditions()` and runs one filter pass.
   */
  importConditions?(conditions: unknown[]): void;
}

interface Deps {
  /**
   * The grid that carries the plugin: the pivot view, the dialogs, and the menus belong to it.
   */
  raw: HotInstance;
  /**
   * Where the source rows are read and written. Defaults to the rows `raw` holds (`GridSource`).
   */
  source?: PivotSource;
  fields: FieldDescriptor[];
  view: PivotView;
  filters: FiltersPort;
  /**
   * The translated "Grand total", for the title of a drill-through cell without a row or column path.
   */
  grandTotalLabel?: () => string;
  initialConfig?: Partial<PivotConfig>;
  /**
   * The config seeded on load; `false` seeds nothing.
   */
  defaults?: Partial<Pick<PivotConfig, 'rows' | 'columns' | 'values' | 'dateGroups'>> | false;
  onConfigChange?: (config: PivotConfig) => void;
  onToggle?: (on: boolean) => void;
}

/**
 * Where `getColumnGroupCount` stops counting. The suggestion heuristics need exact counts only for small
 * fields (`defaultZone` reads 2–12); counting stops early so a wide field costs one partial pass.
 */
const GROUP_COUNT_LIMIT = 50;

/**
 * The only API that pivot UI packages use.
 */
export class PivotController {
  /**
   * The collaborators the plugin passes in: the raw grid, the pivot view, the filters bridge, and the hooks.
   */
  #deps: Deps;
  /**
   * The current, normalized pivot config.
   */
  #config: PivotConfig = emptyConfig();
  /**
   * Whether the pivot grid is on (visible).
   */
  #on = false;
  /**
   * The pivot result is out of date and `#recompute` must run before the next show.
   */
  #dirty = true;
  /**
   * The raw data changed since the base items were last checked (`normalizeConfig` in `#recompute`).
   */
  #dataChanged = false;
  /**
   * The result of the last `#recompute`, or `null` before the first one.
   */
  #lastResult: PivotResult | null = null;
  /**
   * The emitter behind `on` and `off`.
   */
  #events = new Emitter<PivotEvents>();
  /**
   * The memoized `getColumnGroupCount` results, by column list; cleared with the rows.
   */
  #groupCounts = new Map<string, number>();
  /**
   * The earliest date of each date field over every source row (`earliestDate`), for the label of
   * its blank dates (`<1/3/2022`); cleared with the rows.
   */
  #earliest = new Map<string, number | null>();
  /**
   * The cache of the raw grid's source rows (all rows, and the rows that survive the filters).
   */
  #rows: SourceRowCache;
  /**
   * The source fields (`deps.fields`, from enable).
   */
  readonly #fields: FieldDescriptor[];
  /**
   * The field filters of each grouped date, by date key (`dateFilters.ts`).
   */
  #dateFilters = new Map<string, DateFilterState>();
  /**
   * `setConfig` is carrying filters over a regrouping: `handleFilterChange` only marks the pivot dirty
   * and remembers (`#filterChangeHeld`) to emit `filterChange` after `configChange`.
   */
  #holdFilterChange = false;
  /**
   * A `filterChange` waits for `setConfig` to emit it after `configChange`.
   */
  #filterChangeHeld = false;
  /**
   * The commands UIs added (`addCommand`), in the order they were added.
   */
  #commands: PivotCommand[] = [];
  /**
   * Whether the raw grid has loaded its data (`markDataReady()`, called from the plugin's ready step).
   * Until then nothing reads the source rows.
   */
  #dataReady = false;
  /**
   * Where the source rows are read and written.
   */
  readonly #source: PivotSource;
  /**
   * Whether the pivot may show and compute: `false` while the sheet tab it belongs to is not the
   * active one. `#on` keeps what the tab shows when it is active again.
   */
  #active = true;

  /**
   * Creates the controller and normalizes the initial config against the source fields.
   *
   * @param {Deps} deps The collaborators and the initial settings.
   */
  constructor(deps: Deps) {
    this.#deps = deps;
    this.#fields = deps.fields;
    this.#source = deps.source ?? new GridSource(deps.raw);
    this.#rows = new SourceRowCache(this.#source);
    this.#config = normalizeConfig(deps.initialConfig ?? {}, emptyConfig(), this.#fields, undefined, this.#labelKeys());
  }

  /**
   * Subscribes a callback to a controller event.
   */
  on: Emitter<PivotEvents>['on'] = (event, callback) => this.#events.on(event, callback);

  /**
   * Removes a callback added with `on`.
   */
  off: Emitter<PivotEvents>['off'] = (event, callback) => this.#events.off(event, callback);

  /**
   * Returns a copy of the current pivot config.
   *
   * @returns {PivotConfig}
   */
  getConfig(): PivotConfig {
    return cloneConfig(this.#config);
  }

  /**
   * Adds a command another UI may show (the fields UIs run a `start` command from their start prompt),
   * and returns its remover. A UI adds its commands when it binds and removes them
   * when it releases. Both emit `commandsChange`, so a UI that renders them can follow.
   */
  addCommand(command: PivotCommand): () => void {
    const entry = { ...command };

    this.#commands.push(entry);
    this.#events.emit('commandsChange');

    return () => {
      if (this.#commands.includes(entry)) {
        this.#commands = this.#commands.filter(c => c !== entry);
        this.#events.emit('commandsChange');
      }
    };
  }

  /**
   * Returns the commands UIs added, in the order they were added.
   */
  getCommands(): PivotCommand[] {
    return [...this.#commands];
  }

  /**
   * Returns the fields the pivot offers: the source fields, in column order, with the fields date
   * grouping adds right before their date field, coarse to fine (`groupFields`: `orderDate#years`,
   * "Years (Order date)"). A grouped
   * date field and its added fields carry `group`. With `dateGroups` (a draft's, `{}` for none), the
   * fields are grouped by those instead of the config's.
   */
  getFields(dateGroups?: PivotConfig['dateGroups']): FieldDescriptor[] {
    const config = dateGroups === undefined ? this.#config : { ...this.#config, dateGroups };

    return this.#grouped(this.#fields, config).map(f => (f.group ? { ...f, group: { ...f.group } } : { ...f }));
  }

  /**
   * Returns the units a date field with no grouping gets when it is added to Rows or Columns, from the
   * span of its dates over every source row (`autoDateUnits`); `[]` for any other field.
   */
  autoDateUnits(field: string): DateUnit[] {
    const descriptor = this.#fields.find(f => f.key === field);

    return descriptor?.kind === 'date' ? autoDateUnits(this.#rows.all(), field) : [];
  }

  /**
   * Groups the date field `field` by `units` (`null` or empty: Ungroup) in one `setConfig`, placing
   * and removing its fields as `regroupDate` does; `zone` takes a new unit when no field of the date
   * is placed. Filters on units that go away go with them; a filter on the date field itself stays.
   */
  setDateGroup(field: string, units: DateUnit[] | null, zone?: 'rows' | 'columns'): void {
    this.setConfig(regroupDate(this.#config, field, units, zone));
  }

  /**
   * Returns how many leaf column groups `columns` would produce: the distinct combinations of their
   * values over all source rows of the raw grid, filtered or not, capped at `GROUP_COUNT_LIMIT + 1`
   * (51): the UIs read it only for suggestions (`defaultZone`), never as a limit.
   * Memoized until the raw data changes.
   */
  getColumnGroupCount(columns: string[]): number {
    const key = JSON.stringify([columns, this.#config.dateGroups ?? null]);
    let count = this.#groupCounts.get(key);

    if (count === undefined) {
      count = countColumnGroups(this.#rows.all(), columns, GROUP_COUNT_LIMIT, this.#grouped());
      this.#groupCounts.set(key, count);
    }

    return count;
  }

  /**
   * Applies `partial` (normalized). A grouped date none of whose fields is placed, valued (an added
   * field), or filtered any more is ungrouped in the same change (`unplacedDates`), so adding it again
   * groups it afresh.
   */
  setConfig(partial: Partial<PivotConfig>): void {
    const normalized = normalizeConfig(partial, this.#config, this.#fields, undefined, this.#labelKeys());
    const next = this.#ungroupUnplaced(normalized);

    // A change that normalizes away (a duplicate row) must not reload the grid.
    if (sameConfig(next, this.#config)) {
      return;
    }

    const previous = this.#config;

    this.#config = next;
    this.#dirty = true;
    this.#holdFilterChange = true;

    try {
      this.#regroupFilters(previous, next);
    } finally {
      this.#holdFilterChange = false;
    }

    if (this.#shows()) {
      this.#recompute();
    }

    this.#deps.onConfigChange?.(this.getConfig());
    this.#events.emit('configChange', this.getConfig());

    if (this.#filterChangeHeld) {
      this.#filterChangeHeld = false;
      this.#events.emit('filterChange');
    }
  }

  /**
   * Clears the config to the empty one, keeping the default totals.
   */
  reset(): void {
    this.setConfig({ ...emptyConfig(), totals: defaultTotals() });
  }

  /**
   * Shows the pivot grid, recomputing first when the result is out of date.
   */
  enablePivot(): void {
    if (this.#on) {
      return;
    }

    if (this.#active) {
      this.#showView();
    }

    this.#on = true;
    this.#deps.onToggle?.(true);
    this.#events.emit('toggle', true);
  }

  /**
   * Hides the pivot grid and shows the raw grid again.
   */
  disablePivot(): void {
    if (!this.#on) {
      return;
    }

    this.#on = false;

    if (this.#active) {
      this.#deps.view.setVisible(false);
    }

    this.#deps.onToggle?.(false);
    this.#events.emit('toggle', false);
  }

  /**
   * Returns whether the pivot grid is on.
   *
   * @returns {boolean}
   */
  isPivotOn(): boolean {
    return this.#on;
  }

  /**
   * Tells the controller whether the sheet tab its pivot belongs to is the active one. An inactive
   * pivot hides its view and computes nothing; it keeps its config and whether it is on. Activating
   * it shows the view again when the pivot is on, recomputed when the source changed in between.
   * Neither fires `toggle`: the pivot is as on as it was.
   *
   * @param {boolean} active Whether the tab of the pivot is the active one.
   */
  setActive(active: boolean): void {
    if (this.#active === active) {
      return;
    }

    this.#active = active;

    if (!this.#on) {
      return;
    }

    if (active) {
      this.#showView();
    } else {
      this.#deps.view.setVisible(false);
    }
  }

  /**
   * Tells whether the pivot belongs to the active sheet tab (always, without sheet tabs).
   *
   * @returns {boolean}
   */
  isActive(): boolean {
    return this.#active;
  }

  /**
   * Returns the source fields as the controller got them, without the fields date grouping adds.
   *
   * @returns {FieldDescriptor[]}
   */
  getSourceFields(): FieldDescriptor[] {
    return this.#fields.map(field => ({ ...field }));
  }

  /**
   * Returns a copy of one source row, for the draft of a drill-through.
   *
   * @param {number} physicalRow The physical row of the source data.
   * @returns {object}
   */
  getSourceRow(physicalRow: number): Record<string, unknown> {
    return this.#source.readRow(physicalRow);
  }

  /**
   * Returns the column of a source field as the drill-through shows it: its column definition in the
   * source data, its header, and its width.
   *
   * @param {string} field The field key.
   * @returns {SourceColumn}
   */
  getSourceColumn(field: string): SourceColumn {
    return this.#source.getColumn(field);
  }

  /**
   * Returns the locale the source data is shown in.
   *
   * @returns {string|undefined}
   */
  getSourceLocale(): string | undefined {
    return this.#source.getLocale();
  }

  /**
   * Tells whether the source data still exists (`false` once the source sheet was removed).
   *
   * @returns {boolean}
   */
  hasSource(): boolean {
    return this.#source.isAvailable();
  }

  /**
   * Returns the filters as plain data, for a snapshot `importFilters()` puts back.
   *
   * @returns {unknown[]}
   */
  exportFilters(): unknown[] {
    return this.#deps.filters.exportConditions?.() ?? [];
  }

  /**
   * Puts a snapshot of `exportFilters()` back and runs one filter pass.
   *
   * @param {unknown[]} conditions The snapshot.
   */
  importFilters(conditions: unknown[]): void {
    this.#deps.filters.importConditions?.(conditions);
  }

  /**
   * Returns the raw grid and the pivot grid.
   *
   * @returns {{ raw: HotInstance, pivot: HotInstance }}
   */
  getGrids(): { raw: HotInstance; pivot: HotInstance } {
    return { raw: this.#deps.raw, pivot: this.#deps.view.getGrid() };
  }

  /**
   * Returns the source fields that have a raw filter, with the chip summary.
   */
  getFilteredFields(): { field: string; summary: string }[] {
    const all = this.#deps.filters.getFilteredFields();
    const grouped = this.#grouped();

    return all.flatMap((entry) => {
      const ofDate = grouped.filter(f => f.group?.field === entry.field);

      if (ofDate.length === 0) {
        return [entry];
      }

      // Each field of a grouped date lists its own filter; they share the date's one raw filter.
      return ofDate.flatMap((descriptor) => {
        const filter = this.#groupedFieldFilter(descriptor);

        if (filter === null) {
          return [];
        }

        const summary = filter.kind === 'values'
          ? `${filter.keep.length} of ${fieldValueLabels(this.#rows.all(), descriptor).length}`
          : filter.summary;

        return [{ field: descriptor.key, summary }];
      });
    });
  }

  /**
   * Opens the raw grid's filter menu for `field` at `anchor`. When it closes, focus goes back through
   * `options.restoreFocus`, else to `anchor` while it is still in the document.
   */
  openFilter(field: string, anchor: HTMLElement, options?: OpenFilterOptions): void {
    this.#deps.filters.openFilter(field, anchor, options);
  }

  /**
   * Removes the filter of `field`, also for a field that date grouping added.
   *
   * @param {string} field The field key.
   */
  clearFilter(field: string): void {
    if (this.#grouped().find(f => f.key === field)?.group) {
      this.setFieldFilter(field, null);
    } else {
      this.#deps.filters.clearFilter(field);
    }
  }

  /**
   * Removes every raw filter, with the field filters of grouped dates.
   */
  clearAllFilters(): void {
    this.#dateFilters.clear();
    this.#deps.filters.clearAllFilters();
  }

  /**
   * Returns the distinct display labels of `field`, in display order (`(blank)` last), cut to `limit`,
   * with the full count in `total`. Reads the rows that survive the raw filters; for a field with a
   * filter of its own it reads every source row instead (Handsontable's filters cannot leave out one field's
   * conditions), so a checklist can show the values that filter hides. With `dateGroups` (a draft's),
   * a grouped date field reads those groups instead of the config's.
   */
  getFieldValues(
    field: string,
    limit?: number,
    dateGroups?: PivotConfig['dateGroups'],
  ): { values: string[]; total: number } {
    const config = dateGroups === undefined ? this.#config : { ...this.#config, dateGroups };
    const descriptor = this.#grouped(this.#fields, config).find(f => f.key === field);

    if (!descriptor) {
      return { values: [], total: 0 };
    }

    // A grouped field's filter sits on its date column, so any filter there reads every row.
    const column = descriptor.group?.field ?? field;
    const rows = this.#deps.filters.getFieldFilter(column) === null ? this.#rows.surviving().rows : this.#rows.all();
    const labels = fieldValueLabels(rows, descriptor);

    return { values: limit === undefined ? labels : labels.slice(0, Math.max(0, limit)), total: labels.length };
  }

  /**
   * Returns the distinct values of `field` as grouping keys with their display labels (each label
   * once, display order, `(blank)` last), cut to `limit`, with the full count in `total`. Reads the
   * rows that survive the raw filters. The keys keep their type (`2023` stays a number), so a UI can
   * put one into a "Show values as" base item (`{ kind: 'value', key }`), which `getFieldValues`'
   * labels cannot do. Unknown field: `{ items: [], total: 0 }`.
   */
  getFieldItems(field: string, limit?: number): { items: FieldItem[]; total: number } {
    const descriptor = this.#grouped().find(f => f.key === field);

    if (!descriptor) {
      return { items: [], total: 0 };
    }

    const items = fieldItems(this.#rows.surviving().rows, descriptor);

    return { items: limit === undefined ? items : items.slice(0, Math.max(0, limit)), total: items.length };
  }

  /**
   * Returns the raw filter on `field`: a single by-value condition as the display labels it keeps (in
   * display order), any other filter as the chip summary, or `null` when the field is not filtered.
   */
  getFieldFilter(field: string): FieldFilter | null {
    const grouped = this.#grouped().find(f => f.key === field);

    if (grouped?.group) {
      return this.#groupedFieldFilter(grouped);
    }

    const filter = this.#deps.filters.getFieldFilter(field);

    if (filter === null || filter.kind === 'condition') {
      return filter;
    }

    const descriptor = this.#fields.find(f => f.key === field) ?? { key: field, label: field, kind: 'string' as const };

    return { kind: 'values', keep: labelsOfValues(filter.values, descriptor) };
  }

  /**
   * Replaces the raw filter on `field` with a by-value filter that keeps the rows whose display label
   * is in `keep` (labels as `getFieldValues` returns them), or removes it with `null`. Runs one filter
   * pass, so the pivot recomputes once and `filterChange` fires once.
   */
  setFieldFilter(field: string, keep: string[] | null): void {
    const descriptor = this.#grouped().find(f => f.key === field);
    const dateKey = descriptor?.group?.field;

    if (dateKey === undefined) {
      this.#deps.filters.setFieldFilter(field, keep);

      return;
    }

    const state = this.#currentDateFilter(dateKey);
    const keeps = state ? { ...state.keeps } : {};
    // A by-value list set on the date column elsewhere (Handsontable's menu) stays as raw values, and
    // its other conditions stay on the column; a filter on the date field itself replaces them all.
    let base = state ? state.base : rawValuePart(this.#deps.filters.getFieldFilter(dateKey));

    if (field === dateKey) {
      base = null;
    }

    if (keep === null) {
      delete keeps[field];
    } else {
      keeps[field] = [...keep];
    }

    this.#applyDateFilter(dateKey, keeps, base, field !== dateKey);
  }

  /**
   * Tells the controller that the raw grid has loaded its data, so the source rows may be read. The
   * plugin calls it from its ready step (`onGridReady()`), before it seeds the defaults.
   */
  markDataReady(): void {
    this.#dataReady = true;
  }

  /**
   * The raw source data changed (edit, row insert or removal, load, trim): drops the cached rows and
   * column group counts, and recomputes on the next switch to the pivot view.
   */
  markDirty(): void {
    this.#dirty = true;
    this.#dataChanged = true;
    this.#groupCounts.clear();
    this.#earliest.clear();
    this.#rows.invalidateData();
  }

  /**
   * The raw grid's visual row order changed (column sort, row move) without changing which rows
   * survive: drops the cached surviving rows, so drill-through lists rows in the new order. The pivot
   * itself does not depend on the raw order.
   */
  markRowOrderChanged(): void {
    this.#rows.invalidateOrder();
  }

  /**
   * Handles a change of the raw filters: marks the pivot dirty, recomputes it when it is on, and
   * emits `filterChange`.
   */
  handleFilterChange(): void {
    this.#dirty = true;
    this.#rows.invalidateOrder();

    // A filter pass inside `setConfig` (filters carried over a regrouping): `setConfig` recomputes
    // once and announces it after `configChange`.
    if (this.#holdFilterChange) {
      this.#filterChangeHeld = true;

      return;
    }

    if (this.#shows()) {
      const configChanged = this.#recompute();

      if (configChanged) {
        this.#deps.onConfigChange?.(this.getConfig());
        this.#events.emit('configChange', this.getConfig());
      }
    }

    this.#events.emit('filterChange');
  }

  /**
   * Returns the result of the last computation, or `null` before the first one.
   *
   * @returns {PivotResult | null}
   */
  getLastResult(): PivotResult | null {
    return this.#lastResult;
  }

  /**
   * Returns a copy of the column keys of the last result.
   *
   * @returns {ColumnKey[]}
   */
  getColumnKeys(): ColumnKey[] {
    return this.#lastResult ? [...this.#lastResult.columnKeys] : [];
  }

  /**
   * Computes `config` over the current filtered rows without applying it: no state change, no events.
   * Returns the headers and the first `maxRows` body rows as display strings.
   */
  preview(config: PivotConfig, maxRows = 10): PivotPreview {
    const fields = this.#fields;
    const normalized = normalizeConfig(config, emptyConfig(), fields, () => {}, this.#labelKeys());

    const totalRows = totalsOf(normalized).includeFiltered ? this.#rows.all() : undefined;
    const grouped = this.#grouped(fields, normalized);
    const { result } = resolvePivot(this.#rows.surviving().rows, normalized, grouped, totalRows);

    return buildPreview(applyDateDisplays(result, fields, this.#source.getDateDisplays(fields)), maxRows);
  }

  /**
   * Tells what a pivot grid header stands for (row labels, a column field, or a value), from the last
   * rendered result. `row` is negative, as Handsontable passes header coordinates. Null before the first render.
   */
  getHeaderRole(row: number, column: number): HeaderRole | null {
    if (!this.#lastResult) {
      return null;
    }

    return getHeaderRole(this.#lastResult, this.#config, this.#grouped(this.#fields), row, column);
  }

  /**
   * Returns the source rows behind the pivot grid body cell at visual (`row`, `column`): the cell's row
   * and column paths, the fields to show, a title, and the physical raw rows that survive the raw filters
   * and match both paths (every matching source row for a total cell while totals include filtered
   * items). `null` for header coordinates, outside the body, a value cell the grid renders empty (a
   * group row whose totals show only while collapsed), or while the pivot is off.
   */
  getCellSource(row: number, column: number): CellSource | null {
    if (!this.#on || !this.#lastResult) {
      return null;
    }

    const rows = this.#rows;

    return readCellSource(
      { surviving: () => rows.surviving(), all: () => rows.allSource() },
      this.#deps.view.getGrid(), this.#lastResult, this.#config, this.#grouped(this.#fields), row, column,
      this.#deps.grandTotalLabel?.(),
    );
  }

  /**
   * Applies a drill-through draft to the raw grid in one batch (edits, then removals, then appended
   * rows; see `SourceChanges`) and recomputes the pivot once when it is on. Emits `configChange` only
   * if the recompute changed the config (a sort fallback).
   */
  commitSourceChanges(changes: SourceChanges): void {
    if (isEmptyChanges(changes)) {
      return;
    }

    if (!this.#source.applyChanges(changes)) {
      return;
    }

    this.markDirty();

    if (this.#shows() && this.#recompute()) {
      this.#deps.onConfigChange?.(this.getConfig());
      this.#events.emit('configChange', this.getConfig());
    }
  }

  /**
   * Removes every event listener.
   */
  destroy(): void {
    this.#events.clear();
  }

  /**
   * After a raw data change, resets "Show values as" base items the source rows no longer carry
   * (`normalizeConfig`, as `setConfig` does). Only a config with a `{ kind: 'value' }` base item pays
   * for it; any other config comes back as is.
   */
  #recheckBaseItems(): PivotConfig {
    const changed = this.#dataChanged;

    this.#dataChanged = false;

    if (!changed || !this.#config.values.some(v => v.showAs && 'item' in v.showAs && v.showAs.item.kind === 'value')) {
      return this.#config;
    }

    const next = normalizeConfig({}, this.#config, this.#fields, () => {}, this.#labelKeys());

    return sameConfig(next, this.#config) ? this.#config : next;
  }

  /**
   * Looks up a field's grouping keys over every source row (filtered or not), for `normalizeConfig`'s
   * base item check. Lazy: it reads rows only for a showAs with a value base item. `null` (no check)
   * until the raw data exists (`markDataReady()`).
   */
  #labelKeys(): LabelKeysOf {
    return (field, descriptor) => (this.#dataReady ? fieldLabelKeys(this.#rows.all(), descriptor ?? field) : null);
  }

  /**
   * Returns `fields` with the date groups of `config` applied (`groupFields`), month names and the
   * blank dates' `<1/3/2022` in the raw grid's locale, from the earliest date over every source row.
   */
  #grouped(fields: FieldDescriptor[] = this.#fields, config: PivotConfig = this.#config): FieldDescriptor[] {
    const locale = this.#source.getLocale();

    if (!config.dateGroups) {
      return groupFields(fields, undefined, locale);
    }

    return groupFields(fields, config.dateGroups, locale, this.#dataReady ? key => this.#earliestDate(key) : undefined);
  }

  /**
   * Returns the earliest date of a date field over every source row, memoized in `#earliest`.
   */
  #earliestDate(key: string): number | null {
    let time = this.#earliest.get(key);

    if (time === undefined) {
      time = earliestDate(this.#rows.all(), key);
      this.#earliest.set(key, time);
    }

    return time;
  }

  /**
   * Returns the field filters of a date while they still describe its raw filter, else drops them.
   */
  #currentDateFilter(dateKey: string): DateFilterState | null {
    const state = this.#dateFilters.get(dateKey);

    if (!state) {
      return null;
    }

    if (isCurrent(state, rawValuePart(this.#deps.filters.getFieldFilter(dateKey)))) {
      return state;
    }

    this.#dateFilters.delete(dateKey);

    return null;
  }

  /**
   * Reads the filter of a field of a grouped date from its date column's raw filter: each field's own
   * kept labels; for the date field itself also the raw values kept before any field filter (`base`,
   * or a by-value list without field state) and the column's other conditions.
   */
  #groupedFieldFilter(descriptor: FieldDescriptor): FieldFilter | null {
    const dateKey = descriptor.group?.field as string;
    const raw = this.#deps.filters.getFieldFilter(dateKey);

    if (raw === null) {
      return null;
    }

    const state = this.#currentDateFilter(dateKey);
    const own = state?.keeps[descriptor.key];

    if (own) {
      return { kind: 'values', keep: [...own] };
    }

    if (descriptor.key !== dateKey) {
      return null;
    }

    if (raw.kind === 'condition') {
      // Conditions next to the field state: the state's by-value part belongs to the unit fields.
      if (state && raw.others) {
        return { kind: 'condition', ...raw.others };
      }

      if (state) {
        return null;
      }

      return { kind: 'condition', summary: raw.summary, sentence: raw.sentence };
    }

    const base = state ? state.base : raw.values;

    return base ? this.#baseFilter(descriptor, base) : null;
  }

  /**
   * Reads raw date values kept on a grouped date column as the date field's unit labels, only when
   * they are exactly the dates those labels stand for; otherwise as a count of kept dates, so the
   * field never claims a wider filter than the grid applies.
   */
  #baseFilter(descriptor: FieldDescriptor, base: readonly unknown[]): FieldFilter {
    const column = this.#deps.filters.getColumnValues(descriptor.group?.field as string);
    const keep = labelsOfValues(base, descriptor);
    const kept = new Set(base);

    if (valuesForLabels(column, keep, descriptor).every(value => kept.has(value))) {
      return { kind: 'values', keep };
    }

    const all = new Set(column.map(value => (value === null || value === undefined ? '' : value)));
    const count = [...all].filter(value => kept.has(value)).length;

    return { kind: 'condition', summary: `${count} of ${all.size}`, sentence: `${count} of ${all.size} dates` };
  }

  /**
   * Sets the raw filter of a date column from its fields' kept labels and the kept raw values (`base`),
   * and remembers them; nothing left to keep removes the filter.
   */
  #applyDateFilter(
    dateKey: string,
    keeps: Record<string, string[]>,
    base: unknown[] | null,
    keepConditions: boolean,
    fields = this.#grouped(),
  ): void {
    const values = keptValues(this.#deps.filters.getColumnValues(dateKey), keeps, base, fields);
    const previous = this.#dateFilters.get(dateKey);

    if (values === null) {
      this.#dateFilters.delete(dateKey);
    } else {
      this.#dateFilters.set(dateKey, { values, keeps, base });
    }

    // Same raw values: the grid already filters them, so no filter pass.
    if (previous && values !== null && isCurrent(previous, values)) {
      return;
    }

    this.#deps.filters.setFieldValues(dateKey, values, { keepConditions });
  }

  /**
   * Carries the field filters of every date whose grouping changed between two configs: each field's
   * labels follow its unit to its new key (`regroupState`), a unit that goes takes its filter with it,
   * and Ungroup leaves a plain raw by-value filter (what the date field kept), with no field state.
   */
  #regroupFilters(before: PivotConfig, after: PivotConfig): void {
    const dates = new Set([...Object.keys(before.dateGroups ?? {}), ...Object.keys(after.dateGroups ?? {})]);

    for (const dateKey of dates) {
      const was = before.dateGroups?.[dateKey] ?? [];
      const now = after.dateGroups?.[dateKey] ?? [];
      const state = was.join() === now.join() ? null : this.#currentDateFilter(dateKey);

      if (!state) {
        continue;
      }

      // The filter moves to other fields (or becomes a raw one) even when the raw dates stay the same,
      // so filter chips must read it again: `setConfig` emits `filterChange` after `configChange`.
      this.#filterChangeHeld = true;

      const keeps = regroupState(state, dateKeyRenames(dateKey, was, now));

      if (now.length > 0) {
        this.#applyDateFilter(dateKey, keeps, state.base, true, this.#grouped(this.#fields, after));
        continue;
      }

      // Ungroup: the date field's labels (its old finest unit) become raw dates.
      const own = keeps[dateKey];
      const values = keptValues(
        this.#deps.filters.getColumnValues(dateKey),
        own ? { [dateKey]: own } : {},
        state.base,
        this.#grouped(this.#fields, before),
      );

      this.#dateFilters.delete(dateKey);

      if (!(values !== null && isCurrent(state, values))) {
        this.#deps.filters.setFieldValues(dateKey, values, { keepConditions: true });
      }
    }
  }

  /**
   * Ungroups every grouped date of `config` whose fields all left the zones (`unplacedDates`; a raw
   * filter on the date column keeps it), as `regroupDate(config, date, null)` does. `#regroupFilters`
   * then carries the date's filter state like any Ungroup. Returns `config` itself when nothing goes.
   */
  #ungroupUnplaced(config: PivotConfig): PivotConfig {
    const groups = config.dateGroups;

    if (!groups) {
      return config;
    }

    const filtered = new Set(Object.keys(groups).filter(date => this.#deps.filters.getFieldFilter(date) !== null));
    const dates = unplacedDates(config, filtered);

    if (dates.length === 0) {
      return config;
    }

    const ungrouped = dates.reduce((next, date) => regroupDate(next, date, null), config);

    return normalizeConfig(ungrouped, config, this.#fields, undefined, this.#labelKeys());
  }

  /**
   * Fills an empty config with the defaults (`pivot.defaults`, else a guess from the surviving rows;
   * nothing with `defaults: false`). `Pivot` calls it once, when the raw grid has loaded its data.
   * Turning the pivot on never seeds, so a reset stays empty until the user adds fields.
   */
  seedDefaults(): void {
    const { rows, columns, values } = this.#config;

    if (this.#deps.defaults === false || rows.length > 0 || columns.length > 0 || values.length > 0) {
      return;
    }

    this.setConfig(this.#deps.defaults ?? inferDefaultConfig(this.#rows.surviving().rows, this.#fields));
  }

  /**
   * Tells whether the pivot view is on screen: the pivot is on and its sheet tab is the active one.
   *
   * @returns {boolean}
   */
  #shows(): boolean {
    return this.#on && this.#active;
  }

  /**
   * Shows the pivot view, recomputing first when the result is out of date.
   */
  #showView(): void {
    if (this.#dirty) {
      // Show first without rendering: the reload in `#recompute` renders the visible grid once.
      this.#deps.view.setVisible(true, false);

      if (this.#recompute()) {
        this.#deps.onConfigChange?.(this.getConfig());
        this.#events.emit('configChange', this.getConfig());
      }
    } else {
      this.#deps.view.setVisible(true);
    }
  }

  /**
   * Computes the pivot over the surviving rows and shows it in the pivot grid. Returns whether the
   * config changed on the way (a base item the rows no longer carry).
   */
  #recompute(): boolean {
    const checked = this.#recheckBaseItems();
    // Only "include filtered items in totals" reads every source row; the default costs nothing.
    const totalRows = totalsOf(checked).includeFiltered ? this.#rows.all() : undefined;
    const { result: computed, config } = resolvePivot(
      this.#rows.surviving().rows,
      checked,
      this.#grouped(this.#fields, checked),
      totalRows,
    );
    // Latest/Earliest cells show their date as the raw grid shows that column; the data stays stored.
    const result = applyDateDisplays(computed, this.#fields, this.#source.getDateDisplays(this.#fields));
    const configChanged = config !== this.#config;

    this.#config = config;
    this.#lastResult = result;
    this.#dirty = false;
    this.#deps.view.show(result, this.getConfig());

    return configChanged;
  }
}
