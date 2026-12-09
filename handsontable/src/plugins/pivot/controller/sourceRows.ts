import type { SourceRow } from '../engine';
import type { PivotSource } from './source';

/**
 * The raw rows that survive filtering and trimming, in visual order, with the physical row index of
 * each one (`physicalRows[i]` is the physical row of `rows[i]`).
 */
export interface SurvivingSource {
  rows: SourceRow[];
  physicalRows: number[];
}

/**
 * Caches the source rows of a pivot for the engine. `all()` reads every source row once, in physical
 * order, with one `PivotSource#readRows()` call (for a grid one `getSourceData()`: a shallow copy of
 * each row; `getSourceDataAtRow` copies each cell through the data map and costs several times more).
 * `surviving()` picks the rows that survive filtering and trimming from that array, by the physical
 * rows the source reports. The engine never mutates rows.
 *
 * Invalidation (wired by `Pivot` through the controller): `invalidateData()` on any change to the
 * source data (edits, row inserts and removals, loads); `invalidateOrder()` on any change to which rows
 * survive or their visual order (filters, column sorting, trimming, row moves).
 */
export class SourceRowCache {
  /**
   * Where the rows come from: the grid, or a sheet that is not loaded.
   */
  #source: PivotSource;
  /**
   * Every source row, or `null` until the first read.
   */
  #data: SourceRow[] | null = null;
  /**
   * The surviving rows, or `null` until the first read after an invalidation.
   */
  #surviving: SurvivingSource | null = null;
  /**
   * The raw grid's row count when `#surviving` was collected.
   */
  #survivingCount = -1;

  /**
   * Creates the cache for a source.
   *
   * @param {PivotSource} source The source of the pivot.
   */
  constructor(source: PivotSource) {
    this.#source = source;
  }

  /**
   * Every source row of the raw grid, filtered or not, in physical order.
   */
  all(): SourceRow[] {
    return this.#sourceData();
  }

  /**
   * Every source row, filtered or not, in physical order, with its physical row: what drill-through
   * matches a total cell against while totals include filtered items.
   */
  allSource(): SurvivingSource {
    const rows = this.all();
    const physicalRows = rows.map((_, index) => index);

    return { rows, physicalRows };
  }

  /**
   * The rows that survive filtering and trimming, in visual order, with their physical rows.
   */
  surviving(): SurvivingSource {
    const count = this.#source.countRows();

    // A row count that moved means a change no hook reported: read again rather than serve stale rows.
    if (this.#surviving === null || this.#survivingCount !== count) {
      this.#surviving = this.#collect(count);
      this.#survivingCount = count;
    }

    return this.#surviving;
  }

  /**
   * Drops everything: the source data changed.
   */
  invalidateData(): void {
    this.#data = null;
    this.#surviving = null;
    this.#source.invalidate();
  }

  /**
   * Drops the surviving rows only: which rows survive, or their order, changed.
   */
  invalidateOrder(): void {
    this.#surviving = null;
    this.#source.invalidate();
  }

  /**
   * Reads every source row once and keeps it until `invalidateData()`.
   */
  #sourceData(): SourceRow[] {
    this.#data ??= this.#source.readRows();

    return this.#data;
  }

  /**
   * Runs for every pivot recompute: keep it a plain loop.
   */
  #collect(count: number): SurvivingSource {
    const all = this.#sourceData();
    const physicalRows = this.#source.readPhysicalRows();
    const rows = new Array<SourceRow>(count);

    for (let row = 0; row < count; row += 1) {
      rows[row] = all[physicalRows[row] as number] as SourceRow;
    }

    return { rows, physicalRows };
  }
}
