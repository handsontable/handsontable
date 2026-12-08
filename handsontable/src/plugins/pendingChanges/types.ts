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
