import type { DataAccessorFn } from './dataSource';
import type { CellChange } from '../settings';

/**
 * A column address as the data layer uses it: a property, an array index, or a `columns[].data`
 * accessor function.
 */
export type CellProp = string | number | DataAccessorFn;

/**
 * A feature that can read the committed values while a value overlay holds pending ones. The overlay
 * decides per purpose (`CellValueOverlay#readsCommitted()`); the feature asks through
 * `Core#_runOnCommittedValues()` and never learns who registered the overlay.
 */
export type CommittedReadPurpose = 'sort' | 'filter' | 'summary';

/**
 * A feature that reorders or hides rows by their values: the sort and the filter. An overlay can keep rows
 * out of it (`CellValueOverlay#rowsKeptInPlace()`), asked through `Core#_getRowsKeptInPlace()`.
 */
export type KeptInPlacePurpose = 'sort' | 'filter';

/**
 * A layer of cell values that sits over the data source. While one is registered
 * (`Core#_setValueOverlay()`), every raw read asks it first and every raw write is offered to it.
 * Only the PendingChanges plugin registers one. Addresses are physical rows. Sorting, filters and
 * ColumnSummary ask it `readsCommitted(purpose)` through `Core#_runOnCommittedValues()`.
 *
 * An address's property is what the data layer writes the cell under: the property name, the array
 * index (a numeric string in an array row becomes its index, see `toOverlayProp()` in `dataSource.ts`),
 * or the `columns[].data` accessor function itself. Compare properties by identity.
 *
 * Known gaps, where a read still shows the source's value while the grid shows the pending one:
 * - `DataSource#getAtRow()` for an object row read whole (`getSourceDataAtRow(row)`, and
 *   `getSourceData()` without a range) walks the row's own top-level keys, then the declared columns for a
 *   pending value under a property the row does not own (a dotted property, a key the row has not got yet).
 *   It misses a pending value under an accessor column, which has no key to read it under. While the
 *   overlay holds a cell, that walk also reads
 *   and writes every own key through `dataDotNotation`, so a literal dotted key (`{ 'a.b': 1 }`) comes back
 *   as a path (`{ a: {} }`), as it does under a `modifyRowData` hook. An overlay that holds no cell
 *   (`isEmpty()`) leaves `getSourceData()` on its fast path, which clones the rows as they are.
 * - A column declared `{ data: null }` has no property, so its cells never reach the overlay: their
 *   writes go to the source, and the `afterChange` call they are part of is still offered to `holdChanges()`
 *   (PendingChanges fires `afterChange` for those cells itself).
 *
 * A change set the overlay holds back goes to the functions `Core#_addHeldChangesListener()` added instead of
 * `afterChange`: the plugins that keep state in step with the values the grid shows. An overlay that gives a
 * value up with no write (a discard) tells them through `Core#_notifyHeldChanges()`, and fires the held
 * changes' `afterChange` through `Core#_reportHeldChanges()`.
 * - With `dataDotNotation: false`, `setSourceDataAtCell(row, 'a.b', value)` and `setDataAtCell()` of
 *   an `'a.b'` column share the address `'a.b'`, while the source writes of the two differ (the first
 *   walks the dots, the second writes the literal `'a.b'` key), so a commit replays one of them as the other.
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
   * @param {string} [source] The change source of the write (`setDataAtCell()`, `setSourceDataAtCell()`, and
   * the deferred write after an asynchronous validator), or `undefined` for a write made through another
   * path. An overlay can decline a write by its source (PendingChanges lets `ColumnSummary.set`,
   * `ColumnSummary.reset` and `pendingChanges.bypass` through), so a new raw write path in core that has a
   * change source must pass it on, or that source's writes are taken into the overlay. An undo or a redo
   * replays a write that reached the data source under `UndoRedo.undo` / `UndoRedo.redo`: an overlay that
   * implements `restoreCell()` declines those, or the replay of a source write lands in the layer.
   * @returns {boolean} `true` when the overlay took the write, so the data source must not be written.
   */
  write(physicalRow: number, prop: CellProp, value: unknown, committed: unknown, source?: string): boolean;
  /**
   * Puts a cell of the layer back as a recorded write left it, when an undo or a redo replays a write the
   * overlay took (`CellDelta#overlay` in `dataJournal.ts`). `held: false` takes the cell out of the layer,
   * so it shows what the data source holds now; `held: true` holds `value` over it. The overlay reads the
   * committed value itself: the recorded one may be stale. Fires no hook, and `afterChange` does not report
   * the cell (the data source did not change); the cell is validated again when it is visible.
   *
   * Three cases, decided per recorded change when it is replayed:
   * - The overlay implements the method: it is called, and the data source is not written. Such an overlay
   *   must decline the `UndoRedo.undo` / `UndoRedo.redo` sources in `write()`.
   * - No overlay is registered anymore: the change is skipped, reported nowhere and not validated. The
   *   layer it describes is gone.
   * - The overlay leaves the method out: the change is replayed as a source write, offered to `write()`
   *   under the `UndoRedo.undo` / `UndoRedo.redo` source, and the overlay decides there.
   *
   * @param {number} physicalRow The physical row index.
   * @param {string|number|Function} prop The column property.
   * @param {boolean} held Whether the overlay holds the cell after the replay.
   * @param {*} value The value it holds then.
   */
  restoreCell?(physicalRow: number, prop: CellProp, held: boolean, value: unknown): void;
  /**
   * Offers the `afterChange` call of an applied change set.
   *
   * The answer covers the whole change set. An overlay that declined some of its writes (`write()`
   * answered `false`), or a set that holds cells of a `{ data: null }` column, which never reach the
   * overlay, had part of the set written to the source: an overlay that holds the call back must fire
   * `afterChange` itself for that part.
   *
   * @param {Array} changes The applied changes.
   * @param {string} source The change source.
   * @returns {boolean} `true` when the overlay holds the call back, so core must not fire it.
   */
  holdChanges(changes: CellChange[], source: string): boolean;
  /**
   * Tells whether a feature reads past the overlay, on the committed values. Asked once per read pass
   * (`Core#_runOnCommittedValues()`), not per cell, and only by the outermost call: inside a suspension
   * the overlay is out of the way, so a nested call of any purpose reads the committed values without
   * asking. Any write made inside such a pass reaches the data source too; a feature that must write its
   * results past the overlay while its listeners keep the pending layer uses a change source `write()`
   * declines instead (ColumnSummary does).
   *
   * @param {string} purpose The feature: `'sort'`, `'filter'` or `'summary'`.
   * @returns {boolean} `true` when the feature reads the data source, ignoring the overlay.
   */
  readsCommitted(purpose: CommittedReadPurpose): boolean;

  /**
   * Returns the physical rows a sort or a filter must leave where they are. PendingChanges keeps the rows
   * inserted during a session there: they have no committed values yet, so a sort would drop them to the
   * bottom and a filter would hide them. Asked once per sort or filter pass. An overlay that keeps no rows
   * in place leaves it out.
   *
   * @param {string} purpose `'sort'` or `'filter'`.
   * @returns {Set<number>|null} Physical rows, or `null`.
   */
  rowsKeptInPlace?(purpose: KeptInPlacePurpose): ReadonlySet<number> | null;

  /**
   * Returns how many of the data source's rows wait for their removal: PendingChanges keeps a row removed
   * during a session in the data until the commit. The `maxRows` cap leaves them out, so a marked row does
   * not block the insert of the row that replaces it. An overlay that holds no such rows leaves it out.
   *
   * @returns {number}
   */
  countRowsPendingRemoval?(): number;

  /**
   * Tells whether the overlay holds no cell, so that `has()` answers `false` for every address. The bulk
   * reads (`DataSource#getData()`, `DataMap#getAtColumnForRows()`) take their fast paths then, and return
   * exactly what they return with no overlay registered. An overlay that leaves it out counts as holding
   * cells, and those reads ask it per cell.
   *
   * @returns {boolean}
   */
  isEmpty?(): boolean;
}

/**
 * Tells whether a read can skip the value overlay: none is registered, or the registered one holds no cell.
 *
 * @param {CellValueOverlay|null} overlay The registered overlay (`Core#_getValueOverlay()`).
 * @returns {boolean}
 */
export function holdsNoCell(overlay: CellValueOverlay | null): boolean {
  return overlay === null || overlay.isEmpty?.() === true;
}
