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
}
