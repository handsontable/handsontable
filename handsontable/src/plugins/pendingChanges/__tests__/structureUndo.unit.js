import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges, UndoRedo } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(PendingChanges);
registerPlugin(UndoRedo);

// The undo of a single mark and of a single insert is pinned next to the feature (`removalMarks`,
// `markedReadOnly`, `structureState`). This suite pins the sequences.
describe('PendingChanges undo and redo of inserted and marked rows and columns', () => {
  const grids = [];
  const track = (grid) => {
    grids.push(grid);

    return grid;
  };
  let container;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    grids.forEach(grid => !grid.isDestroyed && grid.destroy());
    grids.length = 0;
    container.remove();
  });

  function createGrid(settings = {}) {
    return track(new Handsontable(container, {
      data: [['a', 'b'], ['c', 'd'], ['e', 'f']],
      pendingChanges: true,
      undo: true,
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    }));
  }

  it('undoes an edit in an inserted row, then the insert, and redoes both', () => {
    const hot = createGrid();
    const plugin = hot.getPlugin('pendingChanges');
    const undoRedo = hot.getPlugin('undoRedo');

    hot.alter('insert_row_above', 0, 1);
    hot.setDataAtCell(0, 0, 'x');
    undoRedo.undo();

    expect(hot.getDataAtCell(0, 0)).toBe(null);
    expect(plugin.getChanges().insertedRows).toEqual([0]);
    expect(plugin.getChanges().insertedCells).toEqual([]);

    undoRedo.undo();

    expect(hot.countRows()).toBe(3);
    expect(plugin.hasChanges()).toBe(false);

    undoRedo.redo();
    undoRedo.redo();

    expect(plugin.getChanges().insertedRows).toEqual([0]);
    expect(plugin.getChanges().insertedCells.map(({ physicalRow, newValue }) => [physicalRow, newValue]))
      .toEqual([[0, 'x']]);
    expect(hot.getDataAtCell(0, 0)).toBe('x');
  });

  it('undoing an insert keeps a pending value and a mark below it on their records', () => {
    const hot = createGrid();
    const plugin = hot.getPlugin('pendingChanges');
    const undoRedo = hot.getPlugin('undoRedo');

    hot.setDataAtCell(1, 0, 'C');
    hot.alter('remove_row', 2, 1);
    hot.alter('insert_row_above', 0, 1);

    expect(plugin.getChanges().cells.map(({ physicalRow }) => physicalRow)).toEqual([2]);
    expect(plugin.getChanges().removedRows).toEqual([3]);

    undoRedo.undo();

    expect(plugin.getChanges().cells.map(({ physicalRow, newValue }) => [physicalRow, newValue])).toEqual([[1, 'C']]);
    expect(plugin.getChanges().removedRows).toEqual([2]);
    expect(plugin.getChanges().insertedRows).toEqual([]);
    expect(hot.getCellMeta(2, 0).readOnly).toBe(true);
    expect(hot.getCellMeta(0, 0).readOnly).toBe(false);
  });

  it('undoes marks one at a time, in the order they were made', () => {
    const hot = createGrid();
    const plugin = hot.getPlugin('pendingChanges');
    const undoRedo = hot.getPlugin('undoRedo');

    hot.alter('remove_row', 0, 1);
    hot.alter('remove_col', 1, 1);
    hot.alter('remove_row', 2, 1);
    undoRedo.undo();

    expect(plugin.getChanges().removedRows).toEqual([0]);
    expect(plugin.getChanges().removedColumns).toEqual([1]);

    undoRedo.undo();

    expect(plugin.getChanges().removedColumns).toEqual([]);
    expect(hot.getCellMeta(1, 1).readOnly).toBe(false);

    undoRedo.undo();

    expect(plugin.hasChanges()).toBe(false);
    expect(undoRedo.isUndoAvailable()).toBe(false);
  });

  it('undoes an inserted column, and redo brings it back flagged', () => {
    const hot = createGrid();
    const plugin = hot.getPlugin('pendingChanges');
    const undoRedo = hot.getPlugin('undoRedo');

    hot.alter('insert_col_start', 1, 1);
    hot.setDataAtCell(0, 2, 'B');
    undoRedo.undo();
    undoRedo.undo();

    expect(hot.countCols()).toBe(2);
    expect(plugin.hasChanges()).toBe(false);

    undoRedo.redo();

    expect(plugin.getChanges().insertedColumns).toEqual([1]);

    undoRedo.redo();

    expect(plugin.getChanges().cells.map(({ prop, newValue }) => [prop, newValue])).toEqual([[2, 'B']]);
  });

  it('undoes the mark of a row inserted in the session, leaving it inserted', () => {
    const hot = createGrid();
    const plugin = hot.getPlugin('pendingChanges');

    hot.alter('insert_row_above', 0, 1);
    hot.alter('remove_row', 0, 1);

    expect(plugin.getChanges().insertedRows).toEqual([]);

    hot.getPlugin('undoRedo').undo();

    expect(plugin.getChanges().insertedRows).toEqual([0]);
    expect(plugin.getChanges().removedRows).toEqual([]);
    expect(hot.getCellMeta(0, 0).readOnly).toBe(false);
  });

  it('a redone insert is not flagged twice, and a commit after it keeps the row', () => {
    const data = [['a'], ['b']];
    const hot = createGrid({ data });
    const plugin = hot.getPlugin('pendingChanges');
    const undoRedo = hot.getPlugin('undoRedo');

    hot.alter('insert_row_below', 1, 1);
    undoRedo.undo();
    undoRedo.redo();
    hot.setDataAtCell(2, 0, 'new');

    expect(plugin.getChanges().insertedRows).toEqual([2]);
    expect(plugin.commit()).toBe(true);
    expect(data).toEqual([['a'], ['b'], ['new']]);
  });
});
