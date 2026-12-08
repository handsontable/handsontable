import { toNumber } from './aggregations';
import type { FieldDescriptor, FieldKind } from './types';
import { dateTime } from './valueStore';

/**
 * What `inferFields` reads: rows of cells addressed by column index (the rows of a grid without
 * `columns`, e.g. a stock blank sheet).
 */
export interface InferFieldsInput {
  /**
   * The source rows, in physical order. A row is an array of cells; a missing row or cell is blank.
   */
  data: readonly (readonly unknown[] | null | undefined)[];
  /**
   * How many columns get a field: keys `'0'` to `String(columns - 1)`.
   */
  columns: number;
  /**
   * The physical row whose cells label the fields, or `null` (the fields are named A, B, C, …). It is
   * never read for a kind.
   */
  headerRow: number | null;
  /**
   * The physical rows the kinds are read from; `null`: every row but the header row.
   */
  rows: readonly number[] | null;
}

/**
 * Tells whether a cell counts as blank: `null`, `undefined`, or a string of white space only.
 */
function isBlank(value: unknown): boolean {
  return value === null || value === undefined || (typeof value === 'string' && value.trim() === '');
}

/**
 * Tells whether a cell reads as text, not as a number or a date: a non-blank string that `toNumber` and
 * `dateTime` both reject.
 */
function isText(value: unknown): boolean {
  return typeof value === 'string' && !isBlank(value) && toNumber(value) === null && dateTime(value) === null;
}

/**
 * Tells whether a row of cells (the first selected row, in the selected columns) is a header row:
 * every cell is non-empty text. One blank cell, number, or date makes it a data row.
 */
export function isHeaderRow(cells: readonly unknown[]): boolean {
  return cells.length > 0 && cells.every(isText);
}

/**
 * Returns the spreadsheet letter of a column index: 0 → `A`, 25 → `Z`, 26 → `AA`.
 */
export function columnLetter(index: number): string {
  let letter = '';

  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    letter = String.fromCharCode(65 + ((n - 1) % 26)) + letter;
  }

  return letter;
}

/**
 * Returns the kind of a column from its values, blanks ignored: `number` when every value is a number
 * or a numeric string, `date` when every value is an ISO date (`2026-01-05`, what the engine's date
 * aggregations parse, `dateTime`), else `string`. A column with no value is `string`.
 */
export function inferKind(values: Iterable<unknown>): FieldKind {
  let numbers = true;
  let dates = true;
  let any = false;

  for (const value of values) {
    if (isBlank(value)) {
      continue;
    }

    any = true;
    numbers &&= toNumber(value) !== null;
    dates &&= dateTime(value) !== null;

    if (!numbers && !dates) {
      return 'string';
    }
  }

  if (!any) {
    return 'string';
  }

  if (numbers) {
    return 'number';
  }

  return dates ? 'date' : 'string';
}

/**
 * Infers the fields of rows addressed by column index. A field's key is its column index as a string
 * (`'0'`, `'1'`, …): an array row reads it as `row['0']`, and Handsontable's
 * `setSourceDataAtCell(row, '0', value)` writes it, so drill-through needs no mapping. Its label is the
 * header row's text (trimmed), or the column letter when there is no header row or that cell is blank.
 * Its kind comes from the source rows (`inferKind`).
 */
export function inferFields({ data, columns, headerRow, rows }: InferFieldsInput): FieldDescriptor[] {
  const header = headerRow === null ? null : data[headerRow];
  const sourceRows = rows ?? data.map((_, row) => row).filter(row => row !== headerRow);
  const fields: FieldDescriptor[] = [];

  for (let column = 0; column < columns; column += 1) {
    const title = header?.[column];
    const label = typeof title === 'string' && !isBlank(title) ? title.trim() : columnLetter(column);
    const kind = inferKind(valuesAt(data, sourceRows, column, headerRow));

    fields.push({ key: String(column), label, kind });
  }

  return fields;
}

/**
 * Yields a column's values from the given rows, without the header row.
 */
function* valuesAt(
  data: InferFieldsInput['data'], rows: readonly number[], column: number, headerRow: number | null
): Generator<unknown> {
  for (const row of rows) {
    if (row !== headerRow) {
      yield data[row]?.[column];
    }
  }
}

/**
 * The smallest block that holds every non-blank cell: first and last physical row, first and last
 * column, all inclusive. `null` when every cell is blank.
 */
export interface UsedRange {
  firstRow: number;
  lastRow: number;
  firstColumn: number;
  lastColumn: number;
}

/**
 * Returns the used range of rows addressed by column index (a spreadsheet's "current region" for a
 * one-cell selection), or `null` when every cell is blank.
 */
export function usedRange(data: InferFieldsInput['data']): UsedRange | null {
  let range: UsedRange | null = null;

  data.forEach((cells, row) => {
    cells?.forEach((value, column) => {
      if (isBlank(value)) {
        return;
      }

      if (range === null) {
        range = { firstRow: row, lastRow: row, firstColumn: column, lastColumn: column };
      } else {
        range.lastRow = row;
        range.firstColumn = Math.min(range.firstColumn, column);
        range.lastColumn = Math.max(range.lastColumn, column);
      }
    });
  });

  return range;
}
