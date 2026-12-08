import type { FieldDescriptor, PivotConfig, SourceRow } from './types';

const MIN_DISTINCT = 2;
const MAX_DISTINCT = 12;

/**
 * Tells whether a field has few enough distinct, non-blank values to be a default grouping field.
 */
function hasLowCardinality(rows: SourceRow[], key: string): boolean {
  const seen = new Set<unknown>();

  for (const row of rows) {
    const value = row[key];

    if (value === null || value === undefined || value === '') {
      continue;
    }

    seen.add(value);

    if (seen.size > MAX_DISTINCT) {
      return false;
    }
  }

  return seen.size >= MIN_DISTINCT;
}

/**
 * Guesses a starter pivot: the first string field as rows, the first low-cardinality number field as
 * the only column field, and the sum of the last other number field as the value.
 */
export function inferDefaultConfig(
  sourceRows: SourceRow[],
  fields: FieldDescriptor[],
): Pick<PivotConfig, 'rows' | 'columns' | 'values'> {
  const firstString = fields.find(f => f.kind === 'string');
  const numbers = fields.filter(f => f.kind === 'number');
  const column = numbers.find(f => hasLowCardinality(sourceRows, f.key)) ?? null;
  const valueField = [...numbers].reverse().find(f => f.key !== column?.key);

  return {
    rows: firstString ? [firstString.key] : [],
    columns: column ? [column.key] : [],
    values: valueField ? [{ field: valueField.key, aggregation: 'sum' }] : [],
  };
}
