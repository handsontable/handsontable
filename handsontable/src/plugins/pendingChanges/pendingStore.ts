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
function toIndexAfterRemoval(removedIndexes: number[]): (index: number) => number | null {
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
   * The number of cells held.
   *
   * @returns {number}
   */
  get size(): number {
    return this.#size;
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

    if (row?.delete(prop) !== true) {
      return;
    }

    this.#size -= 1;

    if (row.size === 0) {
      this.#rows.delete(physicalRow);
    }
  }

  /**
   * Drops every cell.
   */
  clear(): void {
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
   * Rebuilds the row map with every row moved by `toRow`, dropping the rows it maps to `null`.
   *
   * @param {Function} toRow Maps an old physical row to the new one, or `null`.
   */
  #remapRows(toRow: (row: number) => number | null) {
    const rows = new Map<number, Map<CellProp, CellRecord>>();
    let size = 0;

    this.#rows.forEach((cells, row) => {
      const target = toRow(row);

      if (target !== null) {
        rows.set(target, cells);
        size += cells.size;
      }
    });

    this.#rows = rows;
    this.#size = size;
  }

  /**
   * Rebuilds every row's cells with each numeric prop moved by `toColumn`, in write order, dropping the
   * props it maps to `null`. Non-numeric props keep their place.
   *
   * @param {Function} toColumn Maps an old physical column to the new one, or `null`.
   */
  #remapProps(toColumn: (column: number) => number | null) {
    const rows = new Map<number, Map<CellProp, CellRecord>>();
    let size = 0;

    this.#rows.forEach((cells, row) => {
      const moved = new Map<CellProp, CellRecord>();

      cells.forEach((record, prop) => {
        const target = typeof prop === 'number' ? toColumn(prop) : prop;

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
  }
}
