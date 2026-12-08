import { describeColumnKey } from './columnKeys';
import type { FieldDescriptor, PivotConfig, PivotResult } from './types';

/**
 * What a pivot grid header stands for, so a header menu can offer the right actions.
 * `valueIndex` points into `config.values`; it is missing when the values are the implicit Count of records.
 */
export type HeaderRole =
  | { kind: 'rowLabels' }
  | { kind: 'columnFields'; fields: string[] }
  | { kind: 'columnField'; field: string; valueIndex?: number }
  | { kind: 'value'; valueIndex?: number };

/**
 * Maps a pivot grid header (`row` is negative: -1 is the level next to the cells) to its role.
 */
export function getHeaderRole(
  result: PivotResult,
  config: PivotConfig,
  fields: FieldDescriptor[],
  row: number,
  column: number,
): HeaderRole | null {
  const levels = result.nestedHeaders.length;
  const level = levels + row;

  if (row >= 0 || level < 0 || column < 0 || column >= result.columnKeys.length) {
    return null;
  }

  if (column === 0) {
    return { kind: 'rowLabels' };
  }

  const span = Math.max(config.values.length, 1);
  const valueIndex = config.values.length > 0 ? { valueIndex: (column - 1) % span } : {};
  const description = describeColumnKey(result.columnKeys[column] as string, fields);
  const columnFields = config.columns.slice(
    0, description?.kind === 'leaf' ? description.path.length : config.columns.length
  );
  const depthCount = config.columns.length;

  if (!description || depthCount === 0) {
    return { kind: 'value', ...valueIndex };
  }

  if (level === 0) {
    return { kind: 'columnFields', fields: [...config.columns] };
  }

  if (span > 1 && level === levels - 1) {
    return { kind: 'value', ...valueIndex };
  }

  // A total's own header starts under its group's header; the grand total starts at level 1.
  const totalStart = description.kind === 'leaf' ? Infinity : description.path.length + 1;

  if (level >= totalStart) {
    return { kind: 'value', ...valueIndex };
  }

  const field = (description.kind === 'leaf' ? columnFields : config.columns)[level - 1];

  if (field === undefined) {
    return null;
  }

  // With one value, the bottom group label is also the header of exactly one value column.
  return span === 1 && level === levels - 1 ? { kind: 'columnField', field, ...valueIndex } : {
    kind: 'columnField', field
  };
}
