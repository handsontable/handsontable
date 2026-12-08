import type { HotInstance } from '../../../core/types';
import type { SourceRow } from '../engine';

/**
 * The raw rows that survive filtering and trimming, in visual order, with the physical row index of
 * each one (`physicalRows[i]` is the physical row of `rows[i]`).
 */
export interface SurvivingSource {
  rows: SourceRow[];
  physicalRows: number[];
}

/**
 * Caches the raw grid's source rows for the engine. `all()` reads every source row once, in physical
 * order, with one `getSourceData()` call (a shallow copy of each row; `getSourceDataAtRow` copies each
 * cell through the data map and costs several times more). `surviving()` picks the rows that survive
 * filtering and trimming from that array with a `toPhysicalRow` loop. The engine never mutates rows.
 *
 * Invalidation (wired by `Pivot` through the controller): `invalidateData()` on any change to the
 * source data (edits, row inserts and removals, loads); `invalidateOrder()` on any change to which rows
 * survive or their visual order (filters, column sorting, trimming, row moves).
 */
export class SourceRowCache {
  /**
   * The raw grid.
   */
  #raw: HotInstance;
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
   * Creates the cache for a raw grid.
   *
   * @param {HotInstance} raw The raw grid.
   */
  constructor(raw: HotInstance) {
    this.#raw = raw;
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
    const count = this.#raw.countRows();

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
  }

  /**
   * Drops the surviving rows only: which rows survive, or their order, changed.
   */
  invalidateOrder(): void {
    this.#surviving = null;
  }

  /**
   * Reads every source row once and keeps it until `invalidateData()`.
   */
  #sourceData(): SourceRow[] {
    this.#data ??= ((this.#raw.getSourceData() ?? []) as SourceRow[]);

    return this.#data;
  }

  /**
   * Runs for every pivot recompute: keep it a plain loop.
   */
  #collect(count: number): SurvivingSource {
    const all = this.#sourceData();
    const rows = new Array<SourceRow>(count);
    const physicalRows = new Array<number>(count);

    for (let row = 0; row < count; row += 1) {
      const physicalRow = this.#raw.toPhysicalRow(row);

      physicalRows[row] = physicalRow;
      rows[row] = all[physicalRow] as SourceRow;
    }

    return { rows, physicalRows };
  }
}
