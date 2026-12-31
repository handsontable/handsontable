import Handsontable from 'handsontable';
import type { PendingChanges } from 'handsontable/plugins';
import type {
  PendingAffectedCell,
  PendingCellAddress,
  PendingCellChange,
  PendingChangeSet,
  PendingChangesSettings,
  PendingChangesSummary,
} from 'handsontable/plugins/pendingChanges';

// The option takes a boolean or the object form.
new Handsontable(document.createElement('div'), {
  pendingChanges: true,
});
new Handsontable(document.createElement('div'), {
  pendingChanges: false,
});
new Handsontable(document.createElement('div'), {
  pendingChanges: {},
});

const settings: PendingChangesSettings = {
  autoStart: false,
  removed: 'hide',
  blockCommitOnInvalid: false,
};
const strikeSettings: PendingChangesSettings = { removed: 'strike' };

new Handsontable(document.createElement('div'), {
  pendingChanges: settings,
});
new Handsontable(document.createElement('div'), {
  pendingChanges: strikeSettings,
});

// @ts-expect-error `removed` takes 'strike' or 'hide'
const badRemoved: PendingChangesSettings = { removed: 'delete' };
// @ts-expect-error `autoStart` is a boolean
const badAutoStart: PendingChangesSettings = { autoStart: 'yes' };

// `showPrevious` is a boolean.
const showPreviousSettings: PendingChangesSettings = { showPrevious: true };

new Handsontable(document.createElement('div'), {
  pendingChanges: { showPrevious: false },
});
new Handsontable(document.createElement('div'), {
  pendingChanges: showPreviousSettings,
});

// @ts-expect-error `showPrevious` is a boolean, not a string
const badShowPrevious: PendingChangesSettings = { showPrevious: 'yes' };

// `reapplyViewOnCommit` is a boolean.
const reapplySettings: PendingChangesSettings = { reapplyViewOnCommit: false };

new Handsontable(document.createElement('div'), {
  pendingChanges: { reapplyViewOnCommit: true },
});
new Handsontable(document.createElement('div'), {
  pendingChanges: reapplySettings,
});

// @ts-expect-error `reapplyViewOnCommit` is a boolean, not a string
const badReapply: PendingChangesSettings = { reapplyViewOnCommit: 'yes' };

// `showImpact` is a boolean, and `dependsOn` a column option.
new Handsontable(document.createElement('div'), {
  pendingChanges: { showImpact: true },
  columns: [{ data: 'quantity' }, { data: 'total', dependsOn: ['quantity', 0] }],
});

// @ts-expect-error `showImpact` is a boolean, not a string
const badShowImpact: PendingChangesSettings = { showImpact: 'yes' };

new Handsontable(document.createElement('div'), {
  // @ts-expect-error `dependsOn` lists properties or indexes
  columns: [{ data: 'total', dependsOn: [true] }],
});

new Handsontable(document.createElement('div'), {
  // @ts-expect-error the option is a boolean or the object form
  pendingChanges: 'on',
});

// The five hooks, as options.
const hot = new Handsontable(document.createElement('div'), {
  pendingChanges: true,
  afterStartChanges() {},
  beforeCommitChanges(changes) {
    const typed: PendingChangeSet = changes;

    return typed.cells.length > 0 ? undefined : false;
  },
  afterCommitChanges(changes) {
    const typed: PendingChangeSet = changes;

    typed.insertedRows.length === 0;
  },
  beforeDiscardChanges(changes) {
    const typed: PendingChangeSet = changes;

    return typed.removedRows.length > 0;
  },
  afterDiscardChanges(changes) {
    const typed: PendingChangeSet = changes;

    typed.removedColumns.length === 0;
  },
});

// The five hooks, through addHook.
hot.addHook('afterStartChanges', () => {});
hot.addHook('beforeCommitChanges', (changes) => {
  const typed: PendingChangeSet = changes;

  return typed.cells.length === 0 ? false : undefined;
});
hot.addHook('afterCommitChanges', (changes) => {
  const typed: PendingChangeSet = changes;

  typed.insertedColumns.length === 0;
});
hot.addHook('beforeDiscardChanges', (changes) => {
  const typed: PendingChangeSet = changes;

  return typed.cells.length === 0 ? false : undefined;
});
hot.addHook('afterDiscardChanges', (changes) => {
  const typed: PendingChangeSet = changes;

  typed.cells.length === 0;
});
hot.addHook('afterUpdateChanges', (summary) => {
  const typed: PendingChangesSummary = summary;

  typed.total + typed.cells + typed.insertedCells + typed.insertedRows + typed.removedRows +
    typed.insertedColumns + typed.removedColumns === 0 && typed.hasChanges;

  // @ts-expect-error the summary carries counts, not the change set
  const notAChangeSet: PendingChangeSet = summary;

  notAChangeSet.cells.length === 0;
});
new Handsontable(document.createElement('div'), {
  pendingChanges: true,
  afterUpdateChanges({ hasChanges, total }) {
    const enabled: boolean = hasChanges;
    const count: number = total;

    [enabled, count].forEach(value => value);
  },
});

// The methods.
const plugin: PendingChanges = hot.getPlugin('pendingChanges');
const umdPlugin: Handsontable.plugins.PendingChanges = hot.getPlugin('pendingChanges');
const PluginCtor = Handsontable.plugins.PendingChanges;
const constructed: Handsontable.plugins.PendingChanges = new PluginCtor(hot);

plugin.start();

const active: boolean = plugin.isActive();
const committed: boolean = plugin.commit();
const discarded: boolean = plugin.discard();
const committedLater: Promise<boolean> = plugin.commitAsync();
const validating: boolean = plugin.hasPendingValidations();
const hasChanges: boolean = plugin.hasChanges();
const hasChangesOnAnySheet: boolean = plugin.hasChangesOnAnySheet();
const changed: boolean = plugin.isCellChanged(0, 0);
const committedValue: unknown = plugin.getCommittedDataAtCell(0, 0);
const changeSet: PendingChangeSet = plugin.getChanges();
const restoredRows: boolean = plugin.restoreRows([1, 2]);
const restoredColumns: boolean = plugin.restoreColumns(plugin.getChanges().removedColumns);
const cell: PendingCellChange = changeSet.cells[0];

const physicalRow: number = cell.physicalRow;
const valid: boolean = cell.valid;
const oldValue: unknown = cell.oldValue;
const newValue: unknown = cell.newValue;
const insertedRows: number[] = changeSet.insertedRows;
const removedRows: number[] = changeSet.removedRows;
// The row ids are there with the `rowId` option only.
const insertedRowIds: unknown[] | undefined = changeSet.insertedRowIds;
const removedRowIds: unknown[] | undefined = changeSet.removedRowIds;
const changedRowId: unknown = changeSet.cells[0]?.rowId;
// @ts-expect-error the ids are left out with no `rowId` option
const alwaysRemovedRowIds: unknown[] = changeSet.removedRowIds;
const insertedColumns: number[] = changeSet.insertedColumns;
const removedColumns: number[] = changeSet.removedColumns;
const insertedCells: PendingCellChange[] = changeSet.insertedCells;
const insertedRow: number | undefined = changeSet.insertedRows[0];
const insertedCellValid: boolean | undefined = changeSet.insertedCells[0]?.valid;
const removedMode: Handsontable.GridSettings['pendingChanges'] = { removed: 'hide' };

// @ts-expect-error insertedRows lists physical indexes, not the rows' cells
const notInsertedCells: PendingCellChange[] = changeSet.insertedRows;

cell.prop === 'name';
cell.prop === 0;

// @ts-expect-error commit() reports a boolean, not the change set
const notAChangeSet: PendingChangeSet = plugin.commit();

// @ts-expect-error commitAsync() resolves to a boolean, it does not return one
const notSynchronous: boolean = plugin.commitAsync();

// @ts-expect-error hasPendingValidations() reports a boolean, not a count
const notACount: number = plugin.hasPendingValidations();

// @ts-expect-error isCellChanged() takes a row and a column
plugin.isCellChanged(0);

// @ts-expect-error restoreRows() takes an array of physical row indexes
plugin.restoreRows(1);

// discardCells() takes the cells as `getChanges().cells` names them, and an entry of that list as is.
const address: PendingCellAddress = { physicalRow: 0, prop: 'name' };
const revertedOne: boolean = plugin.discardCells([address]);
const revertedAll: boolean = plugin.discardCells(plugin.getChanges().cells);

// @ts-expect-error discardCells() takes cell addresses, not visual coordinates
plugin.discardCells([[0, 0]]);

// `affected` is always in the change set.
const affectedCells: PendingAffectedCell[] = plugin.getChanges().affected;
const firstAffected: { physicalRow: number, oldValue: unknown, newValue: unknown } | undefined = affectedCells[0];

[
  affectedCells, firstAffected, badShowImpact,
  active, committed, discarded, hasChanges, hasChangesOnAnySheet, changed, committedValue, physicalRow, valid,
  oldValue, newValue,
  insertedRows, removedRows, insertedColumns, removedColumns, badRemoved, badAutoStart, notAChangeSet,
  badShowPrevious, umdPlugin, constructed, committedLater, validating, notSynchronous, notACount,
  insertedCells, insertedRow, insertedCellValid, removedMode, notInsertedCells, restoredRows, restoredColumns,
  revertedOne, revertedAll,
].forEach(value => value);
