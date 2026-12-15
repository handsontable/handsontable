import Handsontable from '../../../index';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

// With the `rowId` option the change set names the rows by their ids, which stay with their records, so an
// application can send them to a server. Without it the change set has no id keys at all.
describe('PendingChanges getChanges() and row ids', () => {
  let container;
  let hot;

  const pending = () => hot.getPlugin('pendingChanges');
  const createGrid = (settings) => {
    hot = new Handsontable(container, {
      data: [{ id: 'r1', name: 'a' }, { id: 'r2', name: 'b' }, { id: 'r3', name: 'c' }],
      columns: [{ data: 'id' }, { data: 'name' }],
      pendingChanges: true,
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    });
  };

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    hot.destroy();
    container.remove();
  });

  it('names the row of every changed cell by its id', () => {
    createGrid({ rowId: 'id' });

    hot.setDataAtCell(1, 1, 'B');

    expect(pending().getChanges().cells).toEqual([
      { physicalRow: 1, prop: 'name', oldValue: 'b', newValue: 'B', valid: true, rowId: 'r2' },
    ]);
  });

  it('keeps the id of a record a sort moved', () => {
    createGrid({ rowId: 'id', columnSorting: true });
    hot.getPlugin('columnSorting').sort({ column: 1, sortOrder: 'desc' });

    hot.setDataAtCell(0, 1, 'C');

    expect(pending().getChanges().cells.map(({ physicalRow, rowId }) => [physicalRow, rowId])).toEqual([[2, 'r3']]);
  });

  it('lists the ids of the rows marked for removal and of the inserted rows, in the order of the indexes', () => {
    createGrid({ rowId: 'id' });

    hot.alter('remove_row', 2);
    hot.alter('remove_row', 0);
    hot.alter('insert_row_below', 2);
    hot.setDataAtCell(3, 1, 'new');

    const changes = pending().getChanges();

    expect(changes.removedRows).toEqual([0, 2]);
    expect(changes.removedRowIds).toEqual(['r1', 'r3']);
    expect(changes.insertedRows).toEqual([3]);
    expect(changes.insertedRowIds).toEqual([null]);
    expect(changes.insertedCells.map(({ rowId }) => rowId)).toEqual([null]);
  });

  it('gives an inserted row its id only after the commit: the id is read from the data source', () => {
    createGrid({ rowId: 'id' });

    hot.alter('insert_row_below', 2);
    hot.setDataAtCell(3, 0, 'r4');

    expect(pending().getChanges().insertedRowIds).toEqual([null]);

    pending().commit();

    expect(hot.getRowIdAtPhysicalRow(3)).toBe('r4');
  });

  it('reads a row id function that throws on a blank inserted row as no id, and commits and discards as usual', () => {
    createGrid({
      data: [{ meta: { id: 'r1' }, name: 'a' }],
      columns: [{ data: 'name' }],
      dataSchema: { name: null },
      rowId: row => row.meta.id,
    });

    hot.alter('insert_row_above', 0, 1);

    const changes = pending().getChanges();

    expect(changes.insertedRows).toEqual([0]);
    expect(changes.insertedRowIds).toEqual([null]);
    expect(pending().hasChanges()).toBe(true);
    expect(pending().discard()).toBe(true);
    expect(pending().hasChanges()).toBe(false);
    expect(hot.countRows()).toBe(1);

    hot.alter('insert_row_above', 0, 1);
    hot.setDataAtCell(0, 0, 'new');

    expect(pending().getChanges().insertedCells.map(({ rowId }) => rowId)).toEqual([null]);
    expect(pending().commit()).toBe(true);
    expect(hot.getSourceData().length).toBe(2);
  });

  it('adds no id key with no rowId option', () => {
    createGrid({});

    hot.setDataAtCell(1, 1, 'B');
    hot.alter('remove_row', 0);

    const changes = pending().getChanges();

    expect(changes.cells).toEqual([{ physicalRow: 1, prop: 'name', oldValue: 'b', newValue: 'B', valid: true }]);
    expect('removedRowIds' in changes).toBe(false);
    expect('insertedRowIds' in changes).toBe(false);
  });
});
