import type { HotInstance } from '../../../core/types';
import type { DateDisplay, FieldDescriptor, SourceRow } from '../engine';
import { readDateDisplays } from './dateColumns';
import { applySourceChanges, type SourceChanges } from './sourceChanges';

/**
 * A column of the source data as the drill-through shows it: the column definition of the source
 * grid (type, format, validator, `readOnly`), its header, and its width.
 */
export interface SourceColumn {
  /**
   * The entry of the `columns` option with the field as its `data`, or `{ data: field }`.
   */
  definition: Record<string, unknown>;
  /**
   * The header of the column when its definition has no `title`.
   */
  header?: unknown;
  /**
   * The width of the column in the source grid.
   */
  width?: number;
}

/**
 * Where a pivot reads its rows and writes the changes of a drill-through. The controller talks to
 * the source data only through this interface, so the rows can be the ones the grid holds
 * (`GridSource`) or the rows of a sheet of the SheetsBar plugin that is not loaded (`SheetSource`).
 */
export interface PivotSource {
  /**
   * Tells whether the source data still exists. A sheet source answers `false` once its sheet was
   * removed; the pivot then shows a message in place of its rows.
   */
  isAvailable(): boolean;
  /**
   * Returns every source row, filtered or not, in physical order. The caller never changes a row.
   */
  readRows(): SourceRow[];
  /**
   * Returns the number of rows that survive the filters and trimming of the source. `SourceRowCache`
   * reads it to notice a change no hook reported.
   */
  countRows(): number;
  /**
   * Returns the physical rows that survive the filters and trimming of the source, in visual order.
   */
  readPhysicalRows(): number[];
  /**
   * Returns a copy of one source row.
   *
   * @param {number} physicalRow The physical row.
   */
  readRow(physicalRow: number): Record<string, unknown>;
  /**
   * Returns the locale the source data is shown in.
   */
  getLocale(): string | undefined;
  /**
   * Returns how the source shows each date field.
   *
   * @param {FieldDescriptor[]} fields The source fields.
   */
  getDateDisplays(fields: FieldDescriptor[]): Map<string, DateDisplay>;
  /**
   * Returns the column of a field as the drill-through shows it.
   *
   * @param {string} field The field key.
   */
  getColumn(field: string): SourceColumn;
  /**
   * Writes the changes of a drill-through to the source data. Returns `false` when nothing was written.
   *
   * @param {SourceChanges} changes The changes.
   */
  applyChanges(changes: SourceChanges): boolean;
  /**
   * Drops what the source cached about the surviving rows. `SourceRowCache` calls it with its own
   * invalidation.
   */
  invalidate(): void;
}

/**
 * Reads the column of `field` from a grid that holds the source rows.
 *
 * @param {HotInstance} hot The grid.
 * @param {string} field The field key.
 * @returns {SourceColumn}
 */
function readColumn(hot: HotInstance, field: string): SourceColumn {
  const settings = hot.getSettings() as unknown as Record<string, unknown>;
  const columns = Array.isArray(settings.columns) ? settings.columns as Record<string, unknown>[] : [];
  const index = columns.findIndex(column => column.data === field);
  const definition = index >= 0 ? columns[index] as Record<string, unknown> : { data: field };
  const headers = Array.isArray(settings.colHeaders) ? settings.colHeaders as unknown[] : [];
  const width = index >= 0 ? hot.getColWidth(hot.toVisualColumn(index)) : undefined;

  return {
    definition,
    ...(index >= 0 && headers[index] !== undefined ? { header: headers[index] } : {}),
    ...(typeof width === 'number' ? { width } : {}),
  };
}

/**
 * Reads the physical rows a grid shows, in visual order.
 *
 * @param {HotInstance} hot The grid.
 * @returns {number[]}
 */
function readVisibleRows(hot: HotInstance): number[] {
  const count = hot.countRows();
  const rows = new Array<number>(count);

  // Runs for every pivot recompute: keep it a plain loop.
  for (let row = 0; row < count; row += 1) {
    rows[row] = hot.toPhysicalRow(row);
  }

  return rows;
}

/**
 * The source of a pivot whose rows the grid holds: the single-grid pivot, and a pivot shown in place
 * of the rows of its own sheet. Every read goes to the grid, so it is valid only while the grid holds
 * those rows.
 */
export class GridSource implements PivotSource {
  /**
   * The grid that holds the source rows.
   */
  #hot: HotInstance;

  /**
   * @param {HotInstance} hot The grid that holds the source rows.
   */
  constructor(hot: HotInstance) {
    this.#hot = hot;
  }

  /**
   * The grid always has its rows.
   *
   * @returns {boolean}
   */
  isAvailable(): boolean {
    return true;
  }

  /**
   * Reads every source row with one `getSourceData()` call.
   *
   * @returns {SourceRow[]}
   */
  readRows(): SourceRow[] {
    return (this.#hot.getSourceData() ?? []) as SourceRow[];
  }

  /**
   * Returns the row count of the grid.
   *
   * @returns {number}
   */
  countRows(): number {
    return this.#hot.countRows();
  }

  /**
   * Returns the physical row of every visual row.
   *
   * @returns {number[]}
   */
  readPhysicalRows(): number[] {
    return readVisibleRows(this.#hot);
  }

  /**
   * Returns a copy of one source row.
   *
   * @param {number} physicalRow The physical row.
   * @returns {object}
   */
  readRow(physicalRow: number): Record<string, unknown> {
    return this.#hot.getSourceDataAtRow(physicalRow) as Record<string, unknown>;
  }

  /**
   * Returns the `locale` option of the grid.
   *
   * @returns {string|undefined}
   */
  getLocale(): string | undefined {
    const settings = (this.#hot as { getSettings?: () => { locale?: unknown } }).getSettings?.();

    return typeof settings?.locale === 'string' ? settings.locale : undefined;
  }

  /**
   * Reads how the grid shows each date field.
   *
   * @param {FieldDescriptor[]} fields The source fields.
   * @returns {Map<string, DateDisplay>}
   */
  getDateDisplays(fields: FieldDescriptor[]): Map<string, DateDisplay> {
    return readDateDisplays(this.#hot, fields);
  }

  /**
   * Reads the column of a field from the `columns` option of the grid.
   *
   * @param {string} field The field key.
   * @returns {SourceColumn}
   */
  getColumn(field: string): SourceColumn {
    return readColumn(this.#hot, field);
  }

  /**
   * Writes the changes through the API of the grid, in one batch.
   *
   * @param {SourceChanges} changes The changes.
   * @returns {boolean}
   */
  applyChanges(changes: SourceChanges): boolean {
    applySourceChanges(this.#hot, changes);

    return true;
  }

  /**
   * The grid caches nothing here.
   */
  invalidate(): void {}
}

/**
 * What a sheet source keeps of its sheet from the last time the grid held it: the rows that survived
 * its filters, and how it shows its columns. The Pivot plugin takes it when the user leaves the sheet
 * (and when a pivot is created from it), because the SheetsBar plugin gives no public read of the
 * view state or the settings of a sheet that is not loaded.
 */
export interface SourceSnapshot {
  /**
   * The physical rows that survived the filters and trimming of the sheet, in visual order.
   */
  physicalRows: number[];
  /**
   * The number of source rows the sheet had.
   */
  rowCount: number;
  /**
   * The `locale` option the sheet is shown with.
   */
  locale: string | undefined;
  /**
   * How the sheet shows each date field.
   */
  dateDisplays: Map<string, DateDisplay>;
  /**
   * The column of each source field.
   */
  columns: Map<string, SourceColumn>;
}

/**
 * Takes the snapshot of the sheet the grid holds.
 *
 * @param {HotInstance} hot The grid, while it holds the rows of the sheet.
 * @param {FieldDescriptor[]} fields The source fields.
 * @returns {SourceSnapshot}
 */
export function captureSourceSnapshot(hot: HotInstance, fields: FieldDescriptor[]): SourceSnapshot {
  const source = new GridSource(hot);

  return {
    physicalRows: source.readPhysicalRows(),
    rowCount: hot.countSourceRows(),
    locale: source.getLocale(),
    dateDisplays: source.getDateDisplays(fields),
    columns: new Map(fields.map(field => [field.key, source.getColumn(field.key)])),
  };
}

/**
 * Tells whether two snapshots keep the same rows in the same order.
 *
 * @param {SourceSnapshot|null} a A snapshot.
 * @param {SourceSnapshot|null} b Another snapshot.
 * @returns {boolean}
 */
export function keepsSameRows(a: SourceSnapshot | null, b: SourceSnapshot | null): boolean {
  if (a === null || b === null) {
    return a === b;
  }

  return a.rowCount === b.rowCount && a.physicalRows.length === b.physicalRows.length
    && a.physicalRows.every((row, index) => row === b.physicalRows[index]);
}

/**
 * What a sheet source asks its owner for.
 */
export interface SheetSourceOptions {
  /**
   * Returns the rows of the sheet (`SheetsBar#getSheetData()`), or `null` once the sheet is gone.
   */
  getData(): unknown[] | null;
  /**
   * Returns the last snapshot of the sheet, or `null` when none was taken.
   */
  getSnapshot(): SourceSnapshot | null;
  /**
   * Tells whether a source row passes the filters the pivot keeps itself (`SheetFilters`).
   */
  passes(row: SourceRow): boolean;
  /**
   * Writes the changes of a drill-through to the sheet. Returns `false` when nothing was written.
   */
  write(changes: SourceChanges): boolean;
}

/**
 * The source of a pivot shown in a sheet tab of its own: the rows of another sheet of the SheetsBar
 * plugin, which the grid does not hold while the pivot tab is active. The rows come from
 * `getSheetData()`; which of them survive the filters of the sheet, and how the sheet shows its
 * columns, come from the snapshot taken when the user left the sheet.
 */
export class SheetSource implements PivotSource {
  /**
   * The callbacks of the owner.
   */
  #options: SheetSourceOptions;
  /**
   * The surviving physical rows, or `null` until the next read.
   */
  #visible: number[] | null = null;

  /**
   * @param {SheetSourceOptions} options The callbacks of the owner.
   */
  constructor(options: SheetSourceOptions) {
    this.#options = options;
  }

  /**
   * Tells whether the sheet still exists.
   *
   * @returns {boolean}
   */
  isAvailable(): boolean {
    return this.#options.getData() !== null;
  }

  /**
   * Returns the rows of the sheet. The rows are the sheet's own objects: nothing here changes them.
   *
   * @returns {SourceRow[]}
   */
  readRows(): SourceRow[] {
    return (this.#options.getData() ?? []) as SourceRow[];
  }

  /**
   * Returns the number of surviving rows.
   *
   * @returns {number}
   */
  countRows(): number {
    return this.readPhysicalRows().length;
  }

  /**
   * Returns the rows that survived the filters of the sheet when the user left it and that pass the
   * filters of the pivot. A row added to the sheet after the snapshot survives; a row index the sheet
   * no longer has is left out.
   *
   * @returns {number[]}
   */
  readPhysicalRows(): number[] {
    if (this.#visible === null) {
      const rows = this.readRows();
      const snapshot = this.#options.getSnapshot();
      const candidates = snapshot ? [...snapshot.physicalRows] : rows.map((_, index) => index);

      for (let row = snapshot ? snapshot.rowCount : rows.length; row < rows.length; row += 1) {
        candidates.push(row);
      }

      this.#visible = candidates.filter(row => row < rows.length && this.#options.passes(rows[row] as SourceRow));
    }

    return this.#visible;
  }

  /**
   * Returns a copy of one source row.
   *
   * @param {number} physicalRow The physical row.
   * @returns {object}
   */
  readRow(physicalRow: number): Record<string, unknown> {
    const row = this.readRows()[physicalRow] as Record<string, unknown> | unknown[] | undefined;

    return (Array.isArray(row) ? [...row] : { ...row }) as Record<string, unknown>;
  }

  /**
   * Returns the locale of the snapshot.
   *
   * @returns {string|undefined}
   */
  getLocale(): string | undefined {
    return this.#options.getSnapshot()?.locale;
  }

  /**
   * Returns the date displays of the snapshot.
   *
   * @returns {Map<string, DateDisplay>}
   */
  getDateDisplays(): Map<string, DateDisplay> {
    return this.#options.getSnapshot()?.dateDisplays ?? new Map<string, DateDisplay>();
  }

  /**
   * Returns the column of a field from the snapshot.
   *
   * @param {string} field The field key.
   * @returns {SourceColumn}
   */
  getColumn(field: string): SourceColumn {
    return this.#options.getSnapshot()?.columns.get(field) ?? { definition: { data: field } };
  }

  /**
   * Hands the changes to the owner, which loads the sheet to write them.
   *
   * @param {SourceChanges} changes The changes.
   * @returns {boolean}
   */
  applyChanges(changes: SourceChanges): boolean {
    const written = this.#options.write(changes);

    this.#visible = null;

    return written;
  }

  /**
   * Drops the cached surviving rows.
   */
  invalidate(): void {
    this.#visible = null;
  }
}
