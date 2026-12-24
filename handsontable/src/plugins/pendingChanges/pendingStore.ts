import { countLowerIndexes } from '../../translations/indexShift';
import type { CellProp } from '../../dataMap/valueOverlay';

/**
 * One cell the store holds: what the data source holds now (`oldValue`) and what the user entered
 * (`newValue`). A detached copy - changing it does not change the store.
 */
export interface PendingCellEntry {
  physicalRow: number;
  prop: CellProp;
  oldValue: unknown;
  newValue: unknown;
}

interface CellRecord {
  committed: unknown;
  pending: unknown;
}

/**
 * Builds the map from an index before a removal to the index after it: `null` for a removed index, and a
 * later one moved up by the number of removed indexes below it.
 *
 * @param {number[]} removedIndexes The removed physical indexes, in any order.
 * @returns {Function}
 */
export function toIndexAfterRemoval(removedIndexes: number[]): (index: number) => number | null {
  const sorted = Array.from(new Set(removedIndexes)).sort((a, b) => a - b);

  return (index) => {
    const lower = countLowerIndexes(sorted, index);

    return sorted[lower] === index ? null : index - lower;
  };
}

/**
 * The pending cell values of the PendingChanges plugin, keyed by physical row and column property.
 * Pure data: it knows nothing about the grid, so index translation stays with the plugin.
 */
export class PendingStore {
  /**
   * Rows by physical index, each holding its cells by prop in write order.
   */
  #rows = new Map<number, Map<CellProp, CellRecord>>();
  /**
   * The number of cells held.
   */
  #size = 0;
  /**
   * What each cell written since the last `takeChanged()` held before its first write (`null`: nothing). Only
   * the cells written are listed, so the check costs the number of writes, not the number of cells held.
   */
  #baseline: Map<number, Map<CellProp, CellRecord | null>> | null = null;
  /**
   * Whether a remap moved a cell to another key since the last `takeChanged()`: the baseline's keys then name
   * other cells, and the change set changed anyway (its physical indexes did).
   */
  #moved = false;
  /**
   * Called on the first write after a `takeChanged()`.
   */
  #onFirstChange: (() => void) | null = null;
  /**
   * Tells whether anybody reads `takeChanged()`; with nobody, a write notes nothing.
   */
  #isTracked: () => boolean = () => true;
  /**
   * Whether a write was made since the last `takeChanged()` that noted nothing: the round then reads as
   * changed, since what the cell held before it is unknown.
   */
  #untracked = false;
  /**
   * How many times a cell was written, deleted or moved to another key. Never reset.
   */
  #writes = 0;

  /**
   * How many times a cell was written, deleted or moved to another key. Two equal readings mean the store
   * holds what it held, so a caller can tell cheaply whether code it called changed it.
   *
   * @returns {number}
   */
  get writes(): number {
    return this.#writes;
  }

  /**
   * The number of cells held.
   *
   * @returns {number}
   */
  get size(): number {
    return this.#size;
  }

  /**
   * Sets the function called on the first write after a `takeChanged()`.
   *
   * @param {Function|null} listener The function, or `null` for none.
   */
  setFirstChangeListener(listener: (() => void) | null): void {
    this.#onFirstChange = listener;
  }

  /**
   * Sets the function that tells whether anybody reads `takeChanged()` (the plugin: an `afterUpdateChanges`
   * listener exists). While it answers `false`, a write notes nothing, and the round reads as changed.
   *
   * @param {Function} isTracked The function.
   */
  setTracking(isTracked: () => boolean): void {
    this.#isTracked = isTracked;
  }

  /**
   * Tells whether the cells written since the last call hold anything else now than they did before: a cell
   * added or dropped, another pending or committed value, or a cell moved to another physical index. A value
   * written and written back reads as unchanged. Starts the next round.
   *
   * @returns {boolean}
   */
  takeChanged(): boolean {
    const baseline = this.#baseline;
    const moved = this.#moved || this.#untracked;

    this.#baseline = null;
    this.#moved = false;
    this.#untracked = false;

    if (moved) {
      return true;
    }

    if (baseline === null) {
      return false;
    }

    for (const [physicalRow, cells] of baseline) {
      for (const [prop, before] of cells) {
        const now = this.#rows.get(physicalRow)?.get(prop) ?? null;

        if (before === null || now === null
          ? before !== now
          : !Object.is(before.committed, now.committed) || !Object.is(before.pending, now.pending)) {
          return true;
        }
      }
    }

    return false;
  }

  /**
   * Calls a function with the address of every cell held.
   *
   * @param {Function} callback Called with the physical row and the prop.
   */
  forEachAddress(callback: (physicalRow: number, prop: CellProp) => void): void {
    this.#rows.forEach((cells, physicalRow) => {
      cells.forEach((record, prop) => callback(physicalRow, prop));
    });
  }

  /**
   * Records a pending value. The committed value is taken from the first write of a cell only; a
   * pending value equal to the committed one drops the cell.
   *
   * @param {number} physicalRow The physical row index.
   * @param {string|number|Function} prop The column property.
   * @param {*} committed What the data source holds.
   * @param {*} pending The value the user entered.
   */
  set(physicalRow: number, prop: CellProp, committed: unknown, pending: unknown): void {
    this.#note(physicalRow, prop);

    const row = this.#rows.get(physicalRow);
    const record = row?.get(prop);
    const committedValue = record === undefined ? committed : record.committed;

    if (Object.is(committedValue, pending)) {
      this.delete(physicalRow, prop);

      return;
    }

    if (record !== undefined) {
      record.pending = pending;

      return;
    }

    const targetRow = row ?? new Map<CellProp, CellRecord>();

    targetRow.set(prop, { committed: committedValue, pending });
    this.#rows.set(physicalRow, targetRow);
    this.#size += 1;
  }

  /**
   * @param {number} physicalRow The physical row index.
   * @param {string|number|Function} prop The column property.
   * @returns {boolean}
   */
  has(physicalRow: number, prop: CellProp): boolean {
    return this.#rows.get(physicalRow)?.has(prop) === true;
  }

  /**
   * @param {number} physicalRow The physical row index.
   * @param {string|number|Function} prop The column property.
   * @returns {*} The pending value, or `undefined` for a cell the store does not hold.
   */
  get(physicalRow: number, prop: CellProp): unknown {
    return this.#rows.get(physicalRow)?.get(prop)?.pending;
  }

  /**
   * @param {number} physicalRow The physical row index.
   * @param {string|number|Function} prop The column property.
   * @returns {*} The committed value, or `undefined` for a cell the store does not hold.
   */
  getCommitted(physicalRow: number, prop: CellProp): unknown {
    return this.#rows.get(physicalRow)?.get(prop)?.committed;
  }

  /**
   * Replaces the committed value of a cell the store holds: the data source got a new value while the user's
   * value stays pending (a `'pendingChanges.bypass'` write). The cell drops when the new committed value equals
   * the pending one, as a `set()` back to the committed value does. A cell the store does not hold is left
   * alone.
   *
   * @param {number} physicalRow The physical row index.
   * @param {string|number|Function} prop The column property.
   * @param {*} committed What the data source holds now.
   */
  rebase(physicalRow: number, prop: CellProp, committed: unknown): void {
    const record = this.#rows.get(physicalRow)?.get(prop);

    if (record === undefined) {
      return;
    }

    this.#note(physicalRow, prop);

    if (Object.is(committed, record.pending)) {
      this.delete(physicalRow, prop);

      return;
    }

    record.committed = committed;
  }

  /**
   * @param {number} physicalRow The physical row index.
   * @param {string|number|Function} prop The column property.
   */
  delete(physicalRow: number, prop: CellProp): void {
    const row = this.#rows.get(physicalRow);

    if (row?.has(prop) !== true) {
      return;
    }

    this.#note(physicalRow, prop);
    row.delete(prop);

    this.#size -= 1;

    if (row.size === 0) {
      this.#rows.delete(physicalRow);
    }
  }

  /**
   * Drops every cell. O(1) for the change check: a clear of a store that held anything reads as a change, the
   * way a remap does, without noting each cell.
   */
  clear(): void {
    if (this.#size > 0) {
      this.#noteMoved();
    }

    this.#rows.clear();
    this.#size = 0;
  }

  /**
   * Moves the cells of the rows at and after `firstRow` down by `amount`: that many rows were inserted
   * there. O(held cells); nothing when the store is empty.
   *
   * @param {number} firstRow The first inserted physical row.
   * @param {number} amount The number of inserted rows.
   */
  insertRows(firstRow: number, amount: number): void {
    if (amount > 0 && this.#size > 0) {
      this.#remapRows(row => (row >= firstRow ? row + amount : row));
    }
  }

  /**
   * Drops the cells of the removed rows and moves the cells of the later rows up.
   *
   * @param {number[]} physicalRows The removed physical rows, as they were before the removal.
   */
  removeRows(physicalRows: number[]): void {
    if (physicalRows.length > 0 && this.#size > 0) {
      this.#remapRows(toIndexAfterRemoval(physicalRows));
    }
  }

  /**
   * Moves the cells of the numeric props at and after `firstColumn` by `amount`. A numeric prop of
   * array rows is the physical column index; other props never move.
   *
   * @param {number} firstColumn The first inserted physical column.
   * @param {number} amount The number of inserted columns.
   */
  insertColumns(firstColumn: number, amount: number): void {
    if (amount > 0 && this.#size > 0) {
      this.#remapProps(column => (column >= firstColumn ? column + amount : column));
    }
  }

  /**
   * Drops the cells of the removed numeric props and moves the later ones.
   *
   * @param {number[]} physicalColumns The removed physical columns, as they were before the removal.
   */
  removeColumns(physicalColumns: number[]): void {
    if (physicalColumns.length > 0 && this.#size > 0) {
      this.#remapProps(toIndexAfterRemoval(physicalColumns));
    }
  }

  /**
   * @returns {PendingCellEntry[]} Detached entries, by physical row, then by write order.
   */
  entries(): PendingCellEntry[] {
    const result: PendingCellEntry[] = [];
    const physicalRows = Array.from(this.#rows.keys()).sort((a, b) => a - b);

    physicalRows.forEach((physicalRow) => {
      this.#rows.get(physicalRow)!.forEach((record, prop) => {
        result.push({ physicalRow, prop, oldValue: record.committed, newValue: record.pending });
      });
    });

    return result;
  }

  /**
   * Notes what a cell holds before a write changes it, on its first write since the last `takeChanged()`.
   *
   * @param {number} physicalRow The physical row index.
   * @param {string|number|Function} prop The column property.
   */
  #note(physicalRow: number, prop: CellProp) {
    this.#writes += 1;

    if (this.#moved || this.#untracked) {
      return;
    }

    const isFirst = this.#baseline === null;

    if (!this.#isTracked()) {
      this.#untracked = true;
      this.#baseline = null;

      if (isFirst) {
        this.#onFirstChange?.();
      }

      return;
    }

    const baseline = this.#baseline ?? new Map<number, Map<CellProp, CellRecord | null>>();
    const cells = baseline.get(physicalRow) ?? new Map<CellProp, CellRecord | null>();

    if (!cells.has(prop)) {
      const record = this.#rows.get(physicalRow)?.get(prop);

      cells.set(prop, record === undefined ? null : { committed: record.committed, pending: record.pending });
      baseline.set(physicalRow, cells);
    }

    this.#baseline = baseline;

    if (isFirst) {
      this.#onFirstChange?.();
    }
  }

  /**
   * Notes that a remap moved a cell to another key.
   */
  #noteMoved() {
    this.#writes += 1;

    const isFirst = this.#baseline === null && !this.#moved && !this.#untracked;

    this.#moved = true;
    this.#baseline = null;

    if (isFirst) {
      this.#onFirstChange?.();
    }
  }

  /**
   * Rebuilds the row map with every row moved by `toRow`, dropping the rows it maps to `null`.
   *
   * @param {Function} toRow Maps an old physical row to the new one, or `null`.
   */
  #remapRows(toRow: (row: number) => number | null) {
    const rows = new Map<number, Map<CellProp, CellRecord>>();
    let size = 0;

    let moved = false;

    this.#rows.forEach((cells, row) => {
      const target = toRow(row);

      moved = moved || target !== row;

      if (target !== null) {
        rows.set(target, cells);
        size += cells.size;
      }
    });

    this.#rows = rows;
    this.#size = size;

    if (moved) {
      this.#noteMoved();
    }
  }

  /**
   * Rebuilds every row's cells with each numeric prop moved by `toColumn`, in write order, dropping the
   * props it maps to `null`. Non-numeric props keep their place.
   *
   * @param {Function} toColumn Maps an old physical column to the new one, or `null`.
   */
  #remapProps(toColumn: (column: number) => number | null) {
    this.#rebuildProps(prop => (typeof prop === 'number' ? toColumn(prop) : prop));
  }

  /**
   * Moves the cells of the props the map names to the props it maps them to, in write order, dropping the ones
   * it maps to `null`. Other props keep their place. A settings update that brings new `columns[].data`
   * accessor functions uses it: the cells are keyed by the function itself.
   *
   * @param {Map} props Maps an old prop to the new one, or to `null`.
   */
  replaceProps(props: ReadonlyMap<CellProp, CellProp | null>) {
    if (props.size > 0) {
      this.#rebuildProps(prop => (props.has(prop) ? props.get(prop)! : prop));
    }
  }

  /**
   * Rebuilds every row's cells with each prop moved by `toProp`, in write order, dropping the props it maps to
   * `null`.
   *
   * @param {Function} toProp Maps an old prop to the new one, or `null`.
   */
  #rebuildProps(toProp: (prop: CellProp) => CellProp | null) {
    const rows = new Map<number, Map<CellProp, CellRecord>>();
    let size = 0;

    let changed = false;

    this.#rows.forEach((cells, row) => {
      const moved = new Map<CellProp, CellRecord>();

      cells.forEach((record, prop) => {
        const target = toProp(prop);

        changed = changed || target !== prop;

        if (target !== null) {
          moved.set(target, record);
        }
      });

      if (moved.size > 0) {
        rows.set(row, moved);
        size += moved.size;
      }
    });

    this.#rows = rows;
    this.#size = size;

    if (changed) {
      this.#noteMoved();
    }
  }
}
