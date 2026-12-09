import { totalsOf } from '../engine';
import type {
  CollapsibleHeader, ColumnKey, HeaderCell, PivotColumn, PivotConfig, PivotResult, PivotRow, SortOrder,
} from '../engine';
import { rowSubtotalMode } from '../engine/totals';

/**
 * Why a pivot view has no rows: the layout has neither a row field nor a value (`'layout'`), or the
 * raw filters leave no source row (`'filters'`).
 */
export type PivotEmptyReason = 'layout' | 'filters' | 'source';

/**
 * The settings of the pivot view that follow the column layout. A host applies them only when
 * `layoutKey` changed.
 */
export interface PivotViewSettings {
  columns: PivotColumn[];
  nestedHeaders: (string | HeaderCell)[][];
  collapsibleColumns: CollapsibleHeader[];
  /**
   * `'all'` for an empty layout (only the row labels column) and for an empty result, so the headers
   * span the view above the empty message.
   */
  stretchH: 'all' | 'none';
}

/**
 * Everything a host needs to show one engine result: the tree for `nestedRows`, the settings of the
 * column layout, and the view state the engine decides (sort indicator, empty reason).
 */
export interface PivotViewModel {
  /**
   * The row tree (`__children`), loaded as the view's data.
   */
  data: PivotRow[];
  settings: PivotViewSettings;
  /**
   * Identifies the column layout. Two models with the same key need no settings update, so a reload
   * after a sort, a filter, or a data change keeps the collapsed column groups.
   */
  layoutKey: string;
  /**
   * The column key of each physical column of the view, `'label'` first.
   */
  columnKeys: ColumnKey[];
  /**
   * The sort indicator for the `columnSorting` plugin (`setSortConfig`): one entry, or none.
   */
  sortConfig: { column: number; sortOrder: SortOrder }[];
  /**
   * Whether some group rows show their value cells only while they are collapsed
   * (`__totalsWhen: 'collapsed'`), so the host must empty those cells at render time.
   */
  hasCollapsedOnlyRows: boolean;
  /**
   * Why the view has no rows, or `null` when it has some.
   */
  emptyReason: PivotEmptyReason | null;
}

/**
 * Tells whether some row field above the innermost one shows its subtotals off the group row (bottom,
 * off, or custom), so some group rows carry `__totalsWhen: 'collapsed'`.
 *
 * @param {PivotConfig} config The pivot config.
 * @returns {boolean}
 */
function hasCollapsedOnlyRows(config: PivotConfig): boolean {
  const totals = totalsOf(config);

  return config.rows.slice(0, -1).some(field => rowSubtotalMode(totals, field) !== 'top');
}

/**
 * Returns the sort indicator of a config: the physical column of the sorted column key.
 *
 * @param {PivotConfig} config The pivot config.
 * @param {ColumnKey[]} columnKeys The column key of each physical column.
 * @returns {Array<{ column: number, sortOrder: SortOrder }>}
 */
function sortConfigOf(config: PivotConfig, columnKeys: ColumnKey[]): { column: number; sortOrder: SortOrder }[] {
  const { sort } = config;

  if (sort === null) {
    return [];
  }

  const column = columnKeys.indexOf(sort.by === 'label' ? 'label' : sort.column);

  return column < 0 ? [] : [{ column, sortOrder: sort.order }];
}

/**
 * Turns an engine result into what a pivot view host shows: `{ data, settings }` plus the view state
 * the engine decides. Pure: it reads no grid and no DOM.
 *
 * @param {PivotResult} result The engine result.
 * @param {PivotConfig} config The config the result was computed from.
 * @returns {PivotViewModel}
 */
export function buildPivotViewModel(result: PivotResult, config: PivotConfig): PivotViewModel {
  const isEmpty = result.tree.length === 0;
  let emptyReason: PivotEmptyReason | null = null;

  if (isEmpty) {
    emptyReason = config.rows.length === 0 && config.values.length === 0 ? 'layout' : 'filters';
  }

  return {
    data: result.tree,
    settings: {
      columns: result.columns,
      nestedHeaders: result.nestedHeaders,
      collapsibleColumns: result.collapsibleColumns,
      // An empty layout leaves only the row labels column, and filtered-out rows leave a few narrow
      // columns: stretch them so the headers span the view.
      stretchH: result.columns.length === 1 || result.isEmpty ? 'all' : 'none',
    },
    layoutKey: JSON.stringify([result.columns, result.nestedHeaders, result.collapsibleColumns, result.isEmpty]),
    columnKeys: result.columnKeys,
    sortConfig: sortConfigOf(config, result.columnKeys),
    hasCollapsedOnlyRows: !result.isEmpty && hasCollapsedOnlyRows(config),
    emptyReason,
  };
}
