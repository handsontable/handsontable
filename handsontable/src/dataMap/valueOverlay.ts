import type { DataAccessorFn } from './dataSource';
import type { CellChange } from '../settings';

/**
 * A column address as the data layer uses it: a property, an array index, or a `columns[].data`
 * accessor function.
 */
export type CellProp = string | number | DataAccessorFn;

/**
 * A layer of cell values that sits over the data source. While one is registered
 * (`Core#_setValueOverlay()`), every raw read asks it first and every raw write is offered to it.
 * Only the PendingChanges plugin registers one. Addresses are physical rows.
 */
export interface CellValueOverlay {
  /**
   * @param {number} physicalRow The physical row index.
   * @param {string|number|Function} prop The column property.
   * @returns {boolean} `true` when the overlay holds a value for the cell.
   */
  has(physicalRow: number, prop: CellProp): boolean;
  /**
   * @param {number} physicalRow The physical row index.
   * @param {string|number|Function} prop The column property.
   * @returns {*} The overlay's value for a cell it holds.
   */
  get(physicalRow: number, prop: CellProp): unknown;
  /**
   * Offers a write. `committed` is what the data source holds now.
   *
   * @param {number} physicalRow The physical row index.
   * @param {string|number|Function} prop The column property.
   * @param {*} value The value being written.
   * @param {*} committed What the data source holds now.
   * @returns {boolean} `true` when the overlay took the write, so the data source must not be written.
   */
  write(physicalRow: number, prop: CellProp, value: unknown, committed: unknown): boolean;
  /**
   * Offers the `afterChange` call of an applied change set.
   *
   * @param {Array} changes The applied changes.
   * @param {string} source The change source.
   * @returns {boolean} `true` when the overlay holds the call back, so core must not fire it.
   */
  holdChanges(changes: CellChange[], source: string): boolean;
}
