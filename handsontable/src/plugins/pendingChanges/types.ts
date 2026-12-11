import type { CellProp } from '../../dataMap/valueOverlay';

/**
 * The object form of the `pendingChanges` option.
 */
export interface PendingChangesSettings {
  /**
   * `true`: every edit is pending until `commit()`. `false`: only after `start()`.
   */
  autoStart?: boolean;
  /**
   * How a pending-removed row or column looks: struck through, or hidden.
   */
  removed?: 'strike' | 'hide';
  /**
   * `commit()` refuses while a pending cell is invalid.
   */
  blockCommitOnInvalid?: boolean;
  /**
   * Shows the committed value of a changed cell, crossed out, before its new value. Only cells drawn by
   * a text-like renderer (`text`, `numeric`, and the date and time renderers) show it; every changed cell
   * is described as an unsaved change.
   */
  showPrevious?: boolean;
  /**
   * `true`: `commit()` filters the rows again when a committed cell is in a column with an applied filter
   * condition, and sorts them again when a committed cell is in a sorted column or the rows were filtered
   * again. `false`: the rows stay where they are.
   */
  reapplyViewOnCommit?: boolean;
  /**
   * Shows what the pending changes do to the cells that follow from them: a formula cell that depends on a
   * changed cell, and a cell of a column that lists a changed cell's column in its `dependsOn` option. A
   * number shows the difference with an arrow, any other value its committed value crossed out. Only cells
   * drawn by a text-like renderer show either; every such cell is described as affected.
   */
  showImpact?: boolean;
}

/**
 * A cell by its physical row and its column property, the address `getChanges().cells` reports. An entry of
 * `getChanges().cells` is one too.
 */
export interface PendingCellAddress {
  physicalRow: number;
  prop: CellProp;
}

/**
 * One pending cell: its physical row, its column property, what the data source holds, and what the
 * user entered.
 */
export interface PendingCellChange {
  physicalRow: number;
  prop: CellProp;
  oldValue: unknown;
  newValue: unknown;
  valid: boolean;
  /**
   * The id of the cell's row, with the `rowId` option set: `null` for a row with no id yet. Left out with
   * no `rowId` option.
   */
  rowId?: unknown;
}

/**
 * A cell whose value follows from a pending change: its physical row, its column property, the value it had
 * before the changes, and the value it shows now. It is reported, never written.
 */
export interface PendingAffectedCell {
  physicalRow: number;
  prop: CellProp;
  oldValue: unknown;
  newValue: unknown;
}

/**
 * Everything pending, as the data is before the commit: every row and column is named by the physical index it
 * has then.
 */
export interface PendingChangeSet {
  /**
   * The changed cells of the rows and columns that existed before the session.
   */
  cells: PendingCellChange[];
  /**
   * The values entered into the rows and columns the session inserted (`insertedRows`, `insertedColumns`). Their
   * `oldValue` is what the insert put there: `null`, or the `dataSchema` default.
   */
  insertedCells: PendingCellChange[];
  insertedRows: number[];
  removedRows: number[];
  /**
   * The ids of `insertedRows`, in the same order, with the `rowId` option set: `null` for a row with no id
   * yet. Left out with no `rowId` option.
   */
  insertedRowIds?: unknown[];
  /**
   * The ids of `removedRows`, in the same order, with the `rowId` option set. Left out with no `rowId` option.
   */
  removedRowIds?: unknown[];
  insertedColumns: number[];
  removedColumns: number[];
  /**
   * The cells of the sheet shown whose value follows from the pending changes and differs from the committed
   * one (`showImpact`). Always present: `[]` with `showImpact` off. Reported, never written.
   */
  affected: PendingAffectedCell[];
}

/**
 * The counts `afterUpdateChanges` reports: how much is pending, not what. Call `getChanges()` for the changes
 * themselves.
 */
export interface PendingChangesSummary {
  /**
   * What `hasChanges()` answers.
   */
  hasChanges: boolean;
  /**
   * The changes a commit would save, counted the way its "N changes saved" announcement counts them: `cells`
   * plus the inserted and removed rows and columns. The values typed into inserted rows and columns are part of
   * those rows and columns, so `insertedCells` is not added.
   */
  total: number;
  /**
   * The length of `getChanges().cells`.
   */
  cells: number;
  /**
   * The length of `getChanges().insertedCells`.
   */
  insertedCells: number;
  /**
   * The length of `getChanges().insertedRows`.
   */
  insertedRows: number;
  /**
   * The length of `getChanges().removedRows`.
   */
  removedRows: number;
  /**
   * The length of `getChanges().insertedColumns`.
   */
  insertedColumns: number;
  /**
   * The length of `getChanges().removedColumns`.
   */
  removedColumns: number;
}
