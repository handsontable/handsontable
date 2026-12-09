import type { HotInstance } from '../../../core/types';
import EventManager from '../../../eventManager';
import { getDeepActiveElement } from '../../../helpers/dom/element';
import { hasOwnProperty } from '../../../helpers/object';
import type { ColumnKey, PivotRow, SortOrder } from '../engine';
import type { PivotViewHost } from './host';
import { applyNestedGridTheme, createNestedGrid } from './nestedGrid';
import { showsRowValues } from './rowTotals';
import type { PivotEmptyReason, PivotViewModel } from './viewModel';

/**
 * The key the view is registered under as a replacement of the grid area
 * (`LayoutManager#registerGridReplacement`).
 */
export const GRID_REPLACEMENT_KEY = 'pivot';
/**
 * The id of the focus scope of the pivot view in the focus scope manager of the source grid.
 */
export const FOCUS_SCOPE_ID = 'pivot';

const VIEW_CLASS = 'ht-pivot-view';
const VIEW_EMPTY_CLASS = `${VIEW_CLASS}--empty`;
const GRID_CLASS = `${VIEW_CLASS}__grid`;
const EMPTY_CLASS = `${VIEW_CLASS}__empty`;

export const ROW_GROUP_CLASS = 'ht-pivot-row--group';
export const ROW_SUBTOTAL_CLASS = 'ht-pivot-row--subtotal';
export const ROW_GRAND_TOTAL_CLASS = 'ht-pivot-row--grand-total';

/**
 * The cached kind of a group row whose value cells show only while it is collapsed.
 */
const COLLAPSED_ONLY = 'group:collapsed';

/**
 * The options of the source grid the nested grid follows after an `updateSettings()` call.
 */
const FOLLOWED_OPTIONS = ['language', 'locale'] as const;

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' };

/**
 * Header labels come from data and Handsontable writes them as HTML, so they are escaped to plain text.
 *
 * @param {string} content The content to sanitize.
 * @param {string} source What the content is for.
 * @returns {string}
 */
function escapeHeader(content: string, source: string): string {
  return source === 'header' ? content.replace(/[&<>"']/g, character => ESCAPES[character] as string) : content;
}

/**
 * The parts of a nested header's state (`nestedHeaders.getHeaderSettings`) a reload reads.
 */
interface HeaderState {
  origColspan?: number;
  isCollapsed?: boolean;
  isPlaceholder?: boolean;
}

/**
 * A collapsible header of the current column layout.
 */
interface HeaderSection {
  row: number;
  col: number;
}

/**
 * The parts of the plugins of the nested grid the host calls.
 */
interface NestedHeadersApi {
  getHeaderSettings(row: number, column: number): HeaderState | null;
}

interface CollapsibleColumnsApi {
  expandAll(): void;
  toggleCollapsibleSection(sections: HeaderSection[], action: 'collapse' | 'expand'): void;
}

interface ColumnSortingApi {
  setSortConfig(config: { column: number; sortOrder: SortOrder }[]): void;
}

/**
 * What the host asks the plugin for.
 */
export interface NestedGridHostOptions {
  /**
   * A header click asked for a sort by `column` in `order`, or for no sort (`null`, `null`). The
   * engine sorts; the nested grid only shows the indicator.
   */
  onSortRequest(column: ColumnKey | null, order: SortOrder | null): void;
  /**
   * Returns the translated message of an empty view.
   */
  emptyMessage(reason: PivotEmptyReason): string;
  /**
   * The key the view is registered under as a grid replacement and as a focus scope. Defaults to
   * `'pivot'`. Each pivot of a workbook of the SheetsBar plugin has a host of its own, so each needs
   * a key of its own.
   */
  key?: string;
}

/**
 * Shows the pivot view in the grid area of the source grid. The view is a nested Handsontable
 * instance, built the way core builds its own nested grids (`new hot.constructor()` + `init()`), and
 * registered with the layout manager as a replacement of the grid area. While it is shown, the source
 * table steps aside and the root wrapper with its layout slots (top, bottom, start, end) stays in
 * place, so there is one root and one set of slots.
 *
 * The nested grid is not a root instance: it has no layout manager, no Dialog, and no
 * EmptyDataState, so the host draws the empty message itself.
 */
export class NestedGridHost implements PivotViewHost {
  /**
   * The source grid.
   */
  #hot: HotInstance;
  /**
   * The callbacks the host calls: the sort request and the empty message.
   */
  #options: NestedGridHostOptions;
  /**
   * The element registered as the grid replacement: it holds the nested grid and the empty message.
   */
  #element: HTMLElement | null = null;
  /**
   * The element of the empty message.
   */
  #emptyElement: HTMLElement | null = null;
  /**
   * The nested grid, built on first use.
   */
  #grid: HotInstance | null = null;
  /**
   * The pivot view is on screen.
   */
  #shown = false;
  /**
   * The DOM listeners of the host.
   */
  #eventManager = new EventManager(this);
  /**
   * Set once `destroy()` started. Handsontable still runs `cells` while it tears the nested grid down
   * (after its data source is gone), so every callback bails out then.
   */
  #destroyed = false;
  /**
   * The column key of each grid column, in column order; a header sort click maps back through it.
   */
  #columnKeys: ColumnKey[] = ['label'];
  /**
   * The column layout last applied with `updateSettings()`; a reload with the same layout skips it.
   */
  #layoutKey: string | null = null;
  /**
   * The collapsible headers of the current layout with the number of columns each spans.
   */
  #sections: (HeaderSection & { span: number })[] = [];
  /**
   * `__kind` per physical row of the nested grid, read lazily by `cells` and reset right after every
   * `loadData()`.
   */
  #kinds: (string | null)[] = [];
  /**
   * Whether `#emptyCollapsedOnly` is registered as `afterRenderer`: only while the result has group
   * rows whose value cells show only while collapsed, so other configs pay nothing per cell.
   */
  #rendererHooked = false;
  /**
   * The reason of the empty message that is shown, or `null`.
   */
  #emptyReason: PivotEmptyReason | null = null;
  /**
   * The key of the grid replacement and of the focus scope.
   */
  #key: string;

  /**
   * @param {HotInstance} hot The source grid (a root instance).
   * @param {NestedGridHostOptions} options The callbacks of the host.
   */
  constructor(hot: HotInstance, options: NestedGridHostOptions) {
    this.#hot = hot;
    this.#options = options;
    this.#key = options.key ?? GRID_REPLACEMENT_KEY;
  }

  /**
   * Shows the pivot view in place of the source table.
   *
   * @param {boolean} [render=true] `false` when the caller renders right after (`update()` does).
   */
  show(render = true): void {
    const grid = this.getGrid();

    this.#syncSize();
    this.#hot.getLayoutManager().showGridReplacement(this.#key);
    this.#shown = true;

    if (render) {
      grid.render();
    }
  }

  /**
   * Loads a view model. The column settings are replaced only when the column layout changed, so a
   * reload after a sort, a filter, or a data change keeps the collapsed column groups.
   *
   * @param {PivotViewModel} model The view model.
   */
  update(model: PivotViewModel): void {
    const grid = this.getGrid();

    this.#columnKeys = model.columnKeys;
    // One suspension = one render. Unsuspended, every step of the reload renders the grid again,
    // which costs about three times more with wide nested headers.
    grid.suspendRender();
    grid.suspendExecution();

    try {
      this.#load(grid, model);
    } finally {
      grid.resumeExecution();
      grid.resumeRender();
    }

    this.#showEmptyMessage(model.emptyReason);
  }

  /**
   * Shows the source table again and renders it.
   */
  hide(): void {
    if (!this.#shown) {
      return;
    }

    this.#shown = false;
    this.#hot.getLayoutManager().hideGridReplacement(this.#key);
    this.#hot.render();
  }

  /**
   * Tells whether the pivot view is shown.
   *
   * @returns {boolean}
   */
  isShown(): boolean {
    return this.#shown;
  }

  /**
   * Returns the nested grid, building it on first use.
   *
   * @returns {HotInstance}
   */
  getGrid(): HotInstance {
    this.#grid ??= this.#createGrid();

    return this.#grid;
  }

  /**
   * Applies a theme the source grid switched to, or its new color scheme and density (the theme
   * engine reports those with the same theme name).
   *
   * `useTheme()` puts the theme class on the root element of the nested grid. The theme engine writes
   * the color scheme and the density of the source grid under that class doubled with the scope class
   * of the grid, so the nested root takes both classes, before the nested grid measures its rows.
   *
   * @param {string|null|undefined} themeName The theme class name.
   */
  useTheme(themeName: string | null | undefined): void {
    const grid = this.#grid;

    if (!grid) {
      return;
    }

    applyNestedGridTheme(this.#hot, grid, themeName);
  }

  /**
   * Follows the size, language, and locale of the source grid.
   *
   * @param {object} changed The settings an `updateSettings()` call of the source grid carried.
   */
  syncSettings(changed: object): void {
    if (!this.#grid) {
      return;
    }

    const settings = this.#hot.getSettings() as unknown as Record<string, unknown>;
    const patch: Record<string, unknown> = {};

    FOLLOWED_OPTIONS.forEach((key) => {
      if (hasOwnProperty(changed, key)) {
        patch[key] = settings[key];
      }
    });

    if (hasOwnProperty(changed, 'width') || hasOwnProperty(changed, 'height')) {
      Object.assign(patch, this.#readSize());
    }

    if (Object.keys(patch).length > 0) {
      this.#grid.updateSettings(patch);
    }

    if (this.#emptyReason !== null) {
      this.#showEmptyMessage(this.#emptyReason);
    }
  }

  /**
   * Destroys the nested grid and removes the view. The source table is shown again.
   */
  destroy(): void {
    this.#destroyed = true;
    this.#shown = false;
    this.#hot.removeHook('afterRender', this.#followSize);
    this.#eventManager.destroy();
    this.#unregisterFocusScope();
    this.#grid?.destroy();
    this.#grid = null;

    if (this.#element) {
      this.#hot.getLayoutManager().unregisterGridReplacement(this.#key);
    }

    this.#element = null;
    this.#emptyElement = null;
  }

  /**
   * Registers the view as a focus scope of the source grid, so Tab reaches the nested grid. The
   * nested grid is not a root instance and has no focus catchers of its own, and the catchers of
   * the source grid are hidden with its table.
   *
   * @param {HTMLElement} element The view element.
   */
  #registerFocusScope(element: HTMLElement): void {
    const { rootDocument } = this.#hot;

    this.#hot.getFocusScopeManager().registerScope(this.#key, element, {
      runOnlyIf: () => this.#shown && !this.#destroyed && (this.#grid?.countRows() ?? 0) > 0,
      onActivate: this.#onScopeActivate,
      onDeactivate: this.#onScopeDeactivate,
    });
    // After the click listener of the focus scope manager (same element, added when the source grid
    // was built). That one makes the source grid listen on every click inside a scope, which takes
    // the keyboard from the nested grid.
    this.#eventManager.addEventListener(rootDocument.documentElement, 'click', this.#onDocumentClick);
  }

  /**
   * Unregisters the focus scope of the view.
   */
  #unregisterFocusScope(): void {
    if (!this.#element || this.#hot.isDestroyed) {
      return;
    }

    this.#hot.getFocusScopeManager().unregisterScope(this.#key);
  }

  /**
   * Enters the nested grid when the focus came in with Tab or Shift+Tab: the first or the last cell
   * is selected, and the nested grid takes the keyboard.
   *
   * @param {string} source The source of the focus.
   */
  #onScopeActivate = (source: string): void => {
    const grid = this.#grid;

    if (!grid || (source !== 'tab_from_above' && source !== 'tab_from_below')) {
      return;
    }

    const selected = grid.getSelectedRangeActive()?.highlight;

    if (selected && selected.row !== null && selected.col !== null) {
      grid.selectCell(selected.row, selected.col);
    } else if (source === 'tab_from_above') {
      grid.selectCell(0, 0);
    } else {
      grid.selectCell(grid.countRows() - 1, grid.countCols() - 1);
    }

    grid.listen();
  };

  /**
   * Gives the keyboard back when the focus left the view. A menu of the nested grid (in the portal
   * of the source grid) keeps it.
   */
  #onScopeDeactivate = (): void => {
    const active = getDeepActiveElement(this.#hot.rootDocument);

    if (active && this.#hot.rootPortalElement.contains(active)) {
      return;
    }

    this.#grid?.unlisten();
  };

  /**
   * Makes the nested grid listen again after a click that left the focus inside the view: a click
   * on the view itself, or on a control that handed the focus to a cell of the view (the Save button
   * of the drill-through dialog).
   */
  #onDocumentClick = (): void => {
    const active = getDeepActiveElement(this.#hot.rootDocument);

    if (this.#shown && this.#grid && active && this.#element?.contains(active) && this.#hot.isListening()) {
      this.#grid.listen();
    }
  };

  /**
   * Builds the view element, registers it as the replacement of the grid area, and builds the
   * nested grid in it.
   *
   * @returns {HotInstance}
   */
  #createGrid(): HotInstance {
    const { rootDocument } = this.#hot;
    const element = rootDocument.createElement('div');
    const gridElement = rootDocument.createElement('div');
    const emptyElement = rootDocument.createElement('div');

    element.className = VIEW_CLASS;
    gridElement.className = GRID_CLASS;
    emptyElement.className = EMPTY_CLASS;
    emptyElement.setAttribute('role', 'status');
    emptyElement.hidden = true;
    element.append(gridElement, emptyElement);

    this.#element = element;
    this.#emptyElement = emptyElement;
    this.#hot.getLayoutManager().registerGridReplacement(this.#key, element);
    this.#registerFocusScope(element);

    // The theme, the direction, the language, and the locale come from the source grid, as for every
    // nested grid core builds (`createNestedGrid()`).
    const grid = createNestedGrid(this.#hot, gridElement, {
      ...this.#readSize(),
      data: [],
      columns: [{ data: 'label', type: 'text' }],
      nestedHeaders: [['']],
      collapsibleColumns: [],
      readOnly: true,
      // Read-only, but selectable, so it must not look dimmed.
      readOnlyStyling: false,
      sanitizer: escapeHeader,
      rowHeaders: true,
      // The fixed default width clips the nested rows' indent, button, and number at four levels.
      autoRowHeaderSize: true,
      nestedRows: true,
      columnSorting: { headerAction: true, indicator: true },
      cells: (row: number, column: number) => this.#cellMeta(row, column),
      beforeColumnSort: (_current: unknown, destination: { column: number; sortOrder: string }[]) => {
        this.#requestSort(destination[0]);

        // The engine sorts: the plugin of the nested grid only draws the indicator.
        return false;
      },
    });

    this.#hot.addHook('afterRender', this.#followSize);

    return grid;
  }

  /**
   * Reads the box of the source table: the inline width and height core wrote on its root element,
   * with the layout slots already taken off. A grid sized by its content has neither, and the pivot
   * view then follows its own content too.
   *
   * @returns {{ width: string | undefined, height: string | undefined }}
   */
  #readSize(): { width: string | undefined; height: string | undefined } {
    const { width, height } = this.#hot.rootElement.style;

    return { width: width || undefined, height: height || undefined };
  }

  /**
   * Follows the box of the source table while the view is shown. Core writes a new inline size on the
   * root element of the source grid when a layout slot fills, empties, or resizes (a toolbar in the
   * `top` slot, a side panel next to a grid with a `width`), and renders the source grid after it.
   * No `updateSettings()` call reports that.
   */
  #followSize = (): void => {
    if (this.#shown && !this.#destroyed && this.#grid) {
      this.#syncSize();
    }
  };

  /**
   * Gives the nested grid the box of the source table.
   */
  #syncSize(): void {
    const grid = this.getGrid();
    const size = this.#readSize();
    const settings = grid.getSettings() as unknown as Record<string, unknown>;

    if (settings.width !== size.width || settings.height !== size.height) {
      grid.updateSettings(size);
    }
  }

  /**
   * Applies the column layout when it changed, loads the tree, and restores the collapsed column
   * groups and the sort indicator.
   *
   * @param {HotInstance} grid The nested grid.
   * @param {PivotViewModel} model The view model.
   */
  #load(grid: HotInstance, model: PivotViewModel): void {
    const collapsibleColumns = grid.getPlugin('collapsibleColumns') as unknown as CollapsibleColumnsApi;
    const sameLayout = model.layoutKey === this.#layoutKey;
    // `loadData()` rebuilds the nested header state, which expands every group: note the collapsed ones.
    const collapsed = sameLayout ? this.#collapsedSections(grid) : [];

    if (!sameLayout) {
      this.#layoutKey = model.layoutKey;
      // The plugin must be all expanded before the nested headers are swapped.
      collapsibleColumns.expandAll();
      grid.updateSettings(model.settings as unknown as Parameters<HotInstance['updateSettings']>[0]);
      this.#sections = model.settings.collapsibleColumns
        .map(({ row, col }) => ({ row, col, span: this.#headerAt(grid, row, col)?.origColspan ?? 1 }));
    }

    this.#hookRenderer(grid, model.hasCollapsedOnlyRows);
    // Never `updateData()`: the positional collapse replay of `nestedRows` collapses the wrong groups
    // after a shape change.
    grid.loadData(model.data);
    // `cells` already ran for the previous rows during `updateSettings()`: forget those kinds.
    this.#kinds = [];

    if (collapsed.length > 0) {
      collapsibleColumns.toggleCollapsibleSection(collapsed, 'collapse');
    }

    (grid.getPlugin('columnSorting') as unknown as ColumnSortingApi).setSortConfig(model.sortConfig);
  }

  /**
   * Shows or hides the empty message.
   *
   * @param {PivotEmptyReason|null} reason Why the view has no rows, or `null` when it has some.
   */
  #showEmptyMessage(reason: PivotEmptyReason | null): void {
    const emptyElement = this.#emptyElement;

    this.#emptyReason = reason;

    if (!emptyElement || !this.#element) {
      return;
    }

    emptyElement.hidden = reason === null;
    emptyElement.textContent = reason === null ? '' : this.#options.emptyMessage(reason);
    this.#element.classList.toggle(VIEW_EMPTY_CLASS, reason !== null);
  }

  /**
   * Returns the cell meta of a row: the class of its kind.
   *
   * @param {number} row The physical row.
   * @param {number} column The physical column.
   * @returns {object}
   */
  #cellMeta(row: number, column: number): { className?: string; copyable?: boolean } {
    if (this.#destroyed || !this.#grid) {
      return {};
    }

    const kind = this.#kindOf(this.#grid, row);

    if (kind === 'group') {
      return { className: ROW_GROUP_CLASS };
    }

    if (kind === COLLAPSED_ONLY) {
      // Explicit both ways: the cell meta is kept between calls while the row collapses and expands.
      return {
        className: ROW_GROUP_CLASS,
        copyable: column === 0 || showsRowValues(this.#grid, row, { __totalsWhen: 'collapsed' }),
      };
    }

    if (kind === 'subtotal') {
      return { className: ROW_SUBTOTAL_CLASS };
    }

    return kind === 'grandTotal' ? { className: ROW_GRAND_TOTAL_CLASS } : {};
  }

  /**
   * Forwards a header click as a sort request.
   *
   * @param {{ column: number, sortOrder: string }} [target] The first entry of the sort the click asks for.
   */
  #requestSort(target: { column: number; sortOrder: string } | undefined): void {
    if (this.#destroyed) {
      return;
    }

    if (!target || target.sortOrder === 'none') {
      this.#options.onSortRequest(null, null);
    } else {
      this.#options.onSortRequest(this.#columnKeys[target.column] ?? null, target.sortOrder as SortOrder);
    }
  }

  /**
   * Returns the state of a nested header.
   *
   * @param {HotInstance} grid The nested grid.
   * @param {number} row The header row.
   * @param {number} column The column.
   * @returns {HeaderState|null}
   */
  #headerAt(grid: HotInstance, row: number, column: number): HeaderState | null {
    return (grid.getPlugin('nestedHeaders') as unknown as NestedHeadersApi).getHeaderSettings(row, column);
  }

  /**
   * Returns the collapsible headers that are collapsed now. A collapsed header's settings move to its
   * first visible column, so each header is looked up within its span. A header hidden by a collapsed
   * ancestor counts as expanded.
   *
   * @param {HotInstance} grid The nested grid.
   * @returns {HeaderSection[]}
   */
  #collapsedSections(grid: HotInstance): HeaderSection[] {
    return this.#sections
      .filter(({ row, col, span }) => {
        for (let column = col; column < col + span; column += 1) {
          const header = this.#headerAt(grid, row, column);

          if (header && !header.isPlaceholder) {
            return header.isCollapsed === true;
          }
        }

        return false;
      })
      .map(({ row, col }) => ({ row, col }));
  }

  /**
   * Returns the cached kind of a physical row.
   *
   * @param {HotInstance} grid The nested grid.
   * @param {number} physicalRow The physical row.
   * @returns {string|null}
   */
  #kindOf(grid: HotInstance, physicalRow: number): string | null {
    let kind = this.#kinds[physicalRow];

    if (kind === undefined) {
      const node = grid.getSourceDataAtRow(physicalRow) as Partial<PivotRow> | undefined;

      kind = node?.__totalsWhen === 'collapsed' ? COLLAPSED_ONLY : node?.__kind ?? null;
      this.#kinds[physicalRow] = kind;
    }

    return kind;
  }

  /**
   * Adds or removes the `afterRenderer` listener of the nested grid.
   *
   * @param {HotInstance} grid The nested grid.
   * @param {boolean} on Whether the listener is needed.
   */
  #hookRenderer(grid: HotInstance, on: boolean): void {
    if (on !== this.#rendererHooked) {
      this.#rendererHooked = on;
      grid[on ? 'addHook' : 'removeHook']('afterRenderer', this.#emptyCollapsedOnly);
    }
  }

  /**
   * Renders the value cells of an expanded group row whose totals show only while collapsed empty.
   * The data stays in the tree; `nestedRows` renders again on every collapse and expand, so the state
   * is read here, at render time.
   *
   * @param {HTMLTableCellElement} td The rendered cell.
   * @param {number} row The visual row.
   * @param {number} column The visual column.
   */
  #emptyCollapsedOnly = (td: HTMLTableCellElement, row: number, column: number): void => {
    const grid = this.#grid;

    if (column <= 0 || this.#destroyed || !grid) {
      return;
    }

    const physicalRow = grid.toPhysicalRow(row);

    if (this.#kindOf(grid, physicalRow) === COLLAPSED_ONLY &&
        !showsRowValues(grid, physicalRow, { __totalsWhen: 'collapsed' })) {
      td.replaceChildren();
    }
  };
}
