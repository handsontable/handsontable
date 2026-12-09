import { BLANK } from '../../engine';
import type { CellSource, SourceChanges, SourceEdit } from '../../types';

/**
 * The hidden prop that ties a draft row to its source row. Added rows have none.
 */
export const PHYSICAL_ROW = '__physicalRow';

/**
 * One row of a drill-through draft: the shown fields, plus the physical source row it was copied from.
 */
export type DraftRow = Record<string, unknown> & { [PHYSICAL_ROW]?: number };

/**
 * Tells whether a cell value is empty for the draft.
 *
 * @param {*} value The value.
 * @returns {boolean}
 */
function isEmpty(value: unknown): boolean {
  return value === null || value === undefined || value === '';
}

/**
 * Tells whether two cell values are the same for the draft: `null`, `undefined`, and `''` are one
 * empty value.
 *
 * @param {*} a The first value.
 * @param {*} b The second value.
 * @returns {boolean}
 */
function sameValue(a: unknown, b: unknown): boolean {
  return Object.is(a, b) || (isEmpty(a) && isEmpty(b));
}

/**
 * Copies the source rows behind a cell into draft rows: only `source.fields` (missing ones as `null`)
 * plus the physical row. `rows[i]` is the source row of `source.physicalRows[i]`.
 *
 * @param {CellSource} source The source of the cell.
 * @param {object[]} rows The source rows.
 * @returns {DraftRow[]}
 */
export function createDraft(source: CellSource, rows: Record<string, unknown>[]): DraftRow[] {
  return rows.map((row, index) => {
    const copy: DraftRow = {};

    source.fields.forEach((field) => {
      copy[field] = row[field] ?? null;
    });
    copy[PHYSICAL_ROW] = source.physicalRows[index] as number;

    return copy;
  });
}

/**
 * Returns a new draft row that belongs to the cell: its row path and column path values (`(blank)`
 * as `null`), every other shown field `null`.
 *
 * @param {CellSource} source The source of the cell.
 * @returns {object}
 */
export function prefill(source: CellSource): Record<string, unknown> {
  const row: Record<string, unknown> = Object.fromEntries(source.fields.map(field => [field, null]));

  [...source.rowPath, ...source.columnPath].forEach((step) => {
    row[step.field] = step.key === BLANK ? null : step.key;
  });

  return row;
}

/**
 * Returns the changes that turn the opened rows into the draft: edited shown fields of kept rows,
 * opened rows no longer in the draft, and draft rows without a physical row (added). Row order does
 * not matter.
 *
 * @param {DraftRow[]} draft The draft rows.
 * @param {DraftRow[]} opened The rows the draft was opened with.
 * @returns {SourceChanges}
 */
export function diff(draft: DraftRow[], opened: DraftRow[]): SourceChanges {
  const kept = new Map<number, DraftRow>();
  const added: Record<string, unknown>[] = [];

  draft.forEach((row) => {
    const physicalRow = row[PHYSICAL_ROW];

    if (typeof physicalRow === 'number') {
      kept.set(physicalRow, row);
    } else {
      added.push(Object.fromEntries(Object.entries(row).filter(([prop]) => prop !== PHYSICAL_ROW)));
    }
  });

  const edits: SourceEdit[] = [];
  const removed: number[] = [];

  opened.forEach((original) => {
    const physicalRow = original[PHYSICAL_ROW] as number;
    const current = kept.get(physicalRow);

    if (!current) {
      removed.push(physicalRow);

      return;
    }

    Object.entries(original).forEach(([prop, value]) => {
      if (prop !== PHYSICAL_ROW && !sameValue(current[prop], value)) {
        edits.push({ physicalRow, prop, value: current[prop] });
      }
    });
  });

  return { edits, removed, added };
}

/**
 * Tells whether the draft differs from the opened rows.
 *
 * @param {DraftRow[]} draft The draft rows.
 * @param {DraftRow[]} opened The rows the draft was opened with.
 * @returns {boolean}
 */
export function isDirty(draft: DraftRow[], opened: DraftRow[]): boolean {
  const { edits, removed, added } = diff(draft, opened);

  return edits.length + removed.length + added.length > 0;
}

/**
 * Tells whether a draft differs from its opened rows without copying or diffing them, so the dialog
 * can keep the state of Save current on every edit. It agrees with `isDirty()`: the draft is dirty
 * when it has a row that was not opened, misses an opened row, or holds an edited cell whose value is
 * not the opened one. The caller reports every change: `edit` with the previous value of the cell,
 * `insert` and `remove` with the row objects. Rows are tracked by object, so the caller passes the
 * source rows of the draft grid themselves.
 */
export class DirtyTracker {
  /**
   * How many rows the draft was opened with.
   *
   * @type {number}
   */
  #opened: number;
  /**
   * How many rows the draft holds.
   *
   * @type {number}
   */
  #count: number;
  /**
   * How many opened rows the draft still holds.
   *
   * @type {number}
   */
  #kept: number;
  /**
   * The opened value of every edited cell, by row and prop.
   *
   * @type {Map<DraftRow, Map<string, *>>}
   */
  #originals = new Map<DraftRow, Map<string, unknown>>();

  /**
   * @param {number} openedCount The number of rows the draft was opened with.
   */
  constructor(openedCount: number) {
    this.#opened = openedCount;
    this.#count = openedCount;
    this.#kept = openedCount;
  }

  /**
   * Records a cell change of `row` (its `prop` was `previous`). The first change of a cell keeps the
   * opened value; added rows are skipped (they make the draft dirty on their own).
   *
   * @param {DraftRow} row The draft row.
   * @param {string} prop The changed prop.
   * @param {*} previous The value before the change.
   */
  edit(row: DraftRow, prop: string, previous: unknown): void {
    if (typeof row[PHYSICAL_ROW] !== 'number' || prop === PHYSICAL_ROW) {
      return;
    }

    let originals = this.#originals.get(row);

    if (!originals) {
      originals = new Map();
      this.#originals.set(row, originals);
    }

    if (!originals.has(prop)) {
      originals.set(prop, previous);
    }
  }

  /**
   * Records rows inserted into the draft.
   *
   * @param {DraftRow[]} rows The inserted rows.
   */
  insert(rows: DraftRow[]): void {
    this.#count += rows.length;
    this.#kept += rows.filter(row => typeof row[PHYSICAL_ROW] === 'number').length;
  }

  /**
   * Records rows removed from the draft.
   *
   * @param {DraftRow[]} rows The removed rows.
   */
  remove(rows: DraftRow[]): void {
    this.#count -= rows.length;
    this.#kept -= rows.filter(row => typeof row[PHYSICAL_ROW] === 'number').length;
  }

  /**
   * Tells whether the draft differs from the opened rows. The cost follows the edited cells.
   *
   * @returns {boolean}
   */
  isDirty(): boolean {
    if (this.#count !== this.#opened || this.#kept !== this.#opened) {
      return true;
    }

    return [...this.#originals].some(
      ([row, originals]) => [...originals].some(([prop, value]) => !sameValue(row[prop], value))
    );
  }
}
