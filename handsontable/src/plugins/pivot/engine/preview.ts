import { formatDateValue } from './dateDisplay';
import type { PivotColumn, PivotResult, PivotRow, RowKind } from './types';

/**
 * A pivot result reduced to display strings, for a small read-only preview.
 */
export interface PivotPreview {
  headers: { label: string; colspan: number; rowspan?: number }[][];
  rows: { level: number; kind: RowKind; cells: string[] }[];
  totalRows: number;
}

const NUMBER: Intl.NumberFormatOptions = { maximumFractionDigits: 2 };

/**
 * Returns a formatter for a column's cells: numbers in the column's own format (percentages, whole
 * counts, decimals), a date column's stored dates in its raw column's date format (as the grid shows
 * them), anything else (labels, unformatted date strings) as text.
 */
function formatter(column: PivotColumn): (value: unknown) => string {
  const format = new Intl.NumberFormat('en-US', column.numericFormat ?? NUMBER);
  const { type, dateFormat, locale } = column;
  const isDate = type === 'intl-date' || type === 'date';

  return (value) => {
    if (value === null || value === undefined) {
      return '';
    }

    if (typeof value === 'number') {
      return format.format(value);
    }

    return isDate && typeof value === 'string' ? formatDateValue(value, { type, dateFormat, locale }) : String(value);
  };
}

/**
 * Flattens a pivot result into header rows and the first `maxRows` body rows (depth first), every
 * group expanded.
 */
export function buildPreview(result: PivotResult, maxRows: number): PivotPreview {
  const props = result.columns.map(c => c.data);
  const formats = result.columns.map(formatter);
  const rows: PivotPreview['rows'] = [];
  let totalRows = 0;

  const walk = (list: PivotRow[], level: number) => {
    for (const row of list) {
      totalRows += 1;

      if (rows.length < maxRows) {
        // The preview is fully expanded, so a group row whose totals show only while collapsed is empty.
        const empty = row.__totalsWhen === 'collapsed';

        rows.push({ level,
          kind: row.__kind,
          cells: props.map(
            (prop, i) => (empty && i > 0 ? '' : (formats[i] as (value: unknown) => string)(row[prop]))
          ) });
      }

      walk(row.__children ?? [], level + 1);
    }
  };

  walk(result.tree, 0);

  const headers = result.nestedHeaders.map(level => level.map(cell => (typeof cell === 'string'
    ? { label: cell, colspan: 1 }
    : {
      label: cell.label,
      colspan: cell.colspan ?? 1,
      ...(cell.rowspan && cell.rowspan > 1 ? { rowspan: cell.rowspan } : {})
    })));

  return { headers, rows, totalRows };
}
