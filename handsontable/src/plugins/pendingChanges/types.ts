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
}

/**
 * Everything pending: the changed cells, and the inserted and removed rows and columns (physical
 * indexes).
 */
export interface PendingChangeSet {
  cells: PendingCellChange[];
  insertedRows: number[];
  removedRows: number[];
  insertedColumns: number[];
  removedColumns: number[];
}
