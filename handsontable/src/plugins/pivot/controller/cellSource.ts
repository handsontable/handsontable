import type { HotInstance } from '../../../core/types';
import {
  RECORDS_FIELD, describeColumnKey, totalsOf, effectiveValues, fieldLabel, matchSourceRows, resolveColumnPath,
  valueLabel,
  type ColumnKeyDescription, type FieldDescriptor, type PathStep, type PivotConfig, type PivotResult, type PivotRow,
  type ValueSpec,
} from '../engine';
import { showsRowValues } from '../grid/rowTotals';
import type { SurvivingSource } from './sourceRows';

/**
 * The source rows behind one pivot grid body cell, for drill-through.
 */
export interface CellSource {
  /**
   * "<Value label> · <row path labels> · <column path labels>", leaving out a path that adds nothing
   * ("Sum of Revenue · Grand total" for the corner cell). The "Row labels" column has no value label.
   */
  title: string;
  /**
   * The row field keys from the top down to the clicked row. Empty for Grand total.
   */
  rowPath: PathStep[];
  /**
   * The column field keys of the clicked column (a prefix for a group total). Empty for Grand total and
   * for the "Row labels" column.
   */
  columnPath: PathStep[];
  /**
   * The field keys to show: row fields, column fields, then the clicked value's field (none for Count of
   * records; every value field for the "Row labels" column). Each field once.
   */
  fields: string[];
  /**
   * The raw grid's physical row indexes of the matching surviving rows, in the raw grid's visual order.
   */
  physicalRows: number[];
}

const SEPARATOR = ' › ';

/**
 * The raw rows a cell can drill into: the surviving rows (visual order), or every source row
 * (physical order), read lazily.
 */
export interface CellSourceRows {
  surviving(): SurvivingSource;
  all(): SurvivingSource;
}

/**
 * Tells whether a cell is a total the engine computes from every source row while totals include
 * filtered items (`fillTotals` in `totalCells.ts`): a subtotal, group, or Grand total row, or a total
 * or Grand total column, of a value without "Show values as".
 */
function readsAllRows(node: PivotRow, description: ColumnKeyDescription, config: PivotConfig): boolean {
  if (!totalsOf(config).includeFiltered || description.value.showAs) {
    return false;
  }

  const kind = node.__kind;
  const totalRow = kind === 'group' || kind === 'subtotal' || (kind === 'grandTotal' && config.rows.length > 0);
  const totalColumn = description.kind === 'total' || (description.kind === 'grand' && config.columns.length > 0);

  return totalRow || totalColumn;
}

/**
 * Reads the source of the pivot grid cell at visual (`row`, `column`) from `sources`, the raw grid's
 * surviving rows (every source row for a total cell while totals include filtered items). Returns
 * `null` outside the body (headers included) and for a value cell the grid renders empty.
 * `grandTotalLabel` names the cell that has neither a row nor a column path.
 */
export function readCellSource(
  sources: CellSourceRows,
  grid: HotInstance,
  result: PivotResult,
  config: PivotConfig,
  fields: FieldDescriptor[],
  row: number,
  column: number,
  grandTotalLabel = 'Grand total',
): CellSource | null {
  if (row < 0 || column < 0 || row >= grid.countRows() || column >= grid.countCols()) {
    return null;
  }

  const physicalRow = grid.toPhysicalRow(row);
  const physicalColumn = grid.toPhysicalColumn(column);
  const node = (physicalRow === null ? undefined : grid.getSourceDataAtRow(physicalRow)) as PivotRow | undefined;
  const key = physicalColumn === null ? undefined : result.columnKeys[physicalColumn];

  if (!node?.__path || key === undefined) {
    return null;
  }

  const description = key === 'label' ? null : describeColumnKey(key, fields);

  if (key !== 'label' && (description === null || !showsRowValues(grid, physicalRow as number, node))) {
    return null;
  }

  const source = description && readsAllRows(node, description, config) ? sources.all() : sources.surviving();

  const rowPath: PathStep[] = node.__path.map((pathKey, depth) => ({
    field: config.rows[depth] as string,
    key: pathKey,
  }));
  const columnPath = description ? resolveColumnPath(source.rows, config.columns, description.path, fields) : [];
  const values: ValueSpec[] = description ? [description.value] : effectiveValues(config);
  // A field date grouping added shows as its date column.
  const dateColumn = (key: string) => fields.find(f => f.key === key)?.group?.field ?? key;
  const valueFields = values.map(v => v.field).filter(field => field !== RECORDS_FIELD);
  const shown = [...config.rows, ...config.columns, ...valueFields].map(dateColumn);
  const rowLabels = rowPath.map(step => fieldLabel(fields.find(f => f.key === step.field), step.key)).join(SEPARATOR);
  const columnLabels = (description?.path ?? []).join(SEPARATOR);
  const where = [rowLabels, columnLabels].filter(part => part !== '');
  const title = [
    ...(description ? [valueLabel(description.value, fields, description.occurrence)] : []),
    ...(where.length > 0 ? where : [grandTotalLabel]),
  ].join(' · ');

  return {
    title,
    rowPath,
    columnPath,
    fields: [...new Set(shown)],
    physicalRows: matchSourceRows(source.rows, rowPath, columnPath, fields)
      .map(index => source.physicalRows[index] as number),
  };
}
