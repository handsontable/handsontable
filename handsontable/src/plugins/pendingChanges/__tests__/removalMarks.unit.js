import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges, UndoRedo } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(PendingChanges);
registerPlugin(UndoRedo);

describe('PendingChanges removal marks', () => {
  const grids = [];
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
    const grid = new Handsontable(container, {
      data: [['a', 'b'], ['c', 'd'], ['e', 'f']],
      pendingChanges: true,
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    });

    grids.push(grid);

    return grid;
  }

  it.each(['strike', 'hide'])('does not count a marked row against maxRows (removed: %s)', (removed) => {
    const data = [['a'], ['b'], ['c']];
    const hot = createGrid({ data, maxRows: 3, pendingChanges: { removed } });
    const plugin = hot.getPlugin('pendingChanges');

    hot.alter('insert_row_below', 2, 1);

    expect(hot.countSourceRows()).toBe(3);

    hot.alter('remove_row', 0, 1);
    hot.alter('insert_row_below', hot.countRows() - 1, 1);

    expect(hot.countSourceRows()).toBe(4);
    expect(hot.countRows()).toBe(4);
    expect(hot.toVisualRow(3)).toBe(3);
    expect(plugin.getChanges().insertedRows).toEqual([3]);

    // The cap still holds for the rows that stay.
    hot.alter('insert_row_below', hot.countRows() - 1, 1);

    expect(hot.countSourceRows()).toBe(4);

    expect(plugin.commit()).toBe(true);
    expect(data.length).toBe(3);
  });

  it('remove_row marks the row: the data keeps it, getChanges() reports it, afterRemoveRow does not fire', () => {
    const data = [['a'], ['b'], ['c']];
    const afterRemoveRow = jest.fn();
    const afterStartChanges = jest.fn();
    const hot = createGrid({ data, afterRemoveRow, afterStartChanges });
    const plugin = hot.getPlugin('pendingChanges');

    hot.alter('remove_row', 1, 1);

    expect(data).toEqual([['a'], ['b'], ['c']]);
    expect(hot.countRows()).toBe(3);
    expect(hot.getData()).toEqual([['a'], ['b'], ['c']]);
    expect(plugin.getChanges().removedRows).toEqual([1]);
    expect(plugin.hasChanges()).toBe(true);
    expect(afterRemoveRow).not.toHaveBeenCalled();
    expect(afterStartChanges).toHaveBeenCalledTimes(1);
    // In `strike` the row stays on screen.
    expect(hot.rowIndexMapper.isHidden(1)).toBe(false);
  });

  it('marks the record, not the visual index, while the rows are in another order', () => {
    const hot = createGrid();

    hot.rowIndexMapper.setIndexesSequence([2, 1, 0]);
    hot.alter('remove_row', 0, 1);

    expect(hot.getPlugin('pendingChanges').getChanges().removedRows).toEqual([2]);
  });

  it('an application veto in beforeRemoveRow marks nothing', () => {
    const hot = createGrid({ beforeRemoveRow: () => false });
    const plugin = hot.getPlugin('pendingChanges');

    hot.alter('remove_row', 0, 1);

    expect(plugin.getChanges().removedRows).toEqual([]);
    expect(plugin.hasChanges()).toBe(false);
    expect(hot.countRows()).toBe(3);
  });

  it('an application listener added after the plugin still runs first, sees the caller source and can veto', () => {
    const hot = createGrid();
    const beforeRemoveRow = jest.fn(() => false);

    hot.addHook('beforeRemoveRow', beforeRemoveRow);
    hot.alter('remove_row', 0, 1, 'ContextMenu.removeRow');

    expect(beforeRemoveRow).toHaveBeenCalledWith(0, 1, [0], 'ContextMenu.removeRow');
    expect(hot.getPlugin('pendingChanges').getChanges().removedRows).toEqual([]);
  });

  it('an application veto in beforeRemoveCol marks nothing', () => {
    const hot = createGrid();

    hot.addHook('beforeRemoveCol', () => false);
    hot.alter('remove_col', 0, 1);

    expect(hot.getPlugin('pendingChanges').getChanges().removedColumns).toEqual([]);
  });

  it('marks several groups by record', () => {
    const hot = createGrid({ data: [['a'], ['b'], ['c'], ['d'], ['e']] });

    hot.alter('remove_row', [[0, 1], [3, 2]]);

    expect(hot.getPlugin('pendingChanges').getChanges().removedRows).toEqual([0, 3, 4]);
    expect(hot.countRows()).toBe(5);
  });

  it('a marked frozen row leaves fixedRowsTop and fixedRowsBottom alone, and the selection where it is', () => {
    const hot = createGrid({ fixedRowsTop: 1, fixedRowsBottom: 1 });

    hot.selectCell(2, 1);
    hot.alter('remove_row', 0, 1);
    hot.alter('remove_row', 2, 1);

    expect(hot.getSettings().fixedRowsTop).toBe(1);
    expect(hot.getSettings().fixedRowsBottom).toBe(1);
    expect(hot.getSelected()).toEqual([[2, 1, 2, 1]]);
  });

  it('remove_col marks a column of array data', () => {
    const data = [['a', 'b', 'c']];
    const afterRemoveCol = jest.fn();
    const hot = createGrid({ data, afterRemoveCol });
    const plugin = hot.getPlugin('pendingChanges');

    hot.alter('remove_col', 1, 1);

    expect(hot.countCols()).toBe(3);
    expect(data).toEqual([['a', 'b', 'c']]);
    expect(plugin.getChanges().removedColumns).toEqual([1]);
    expect(plugin.getChanges().removedRows).toEqual([]);
    expect(afterRemoveCol).not.toHaveBeenCalled();
    expect(hot.columnIndexMapper.isHidden(1)).toBe(false);
  });

  it('edits made to a row before it was marked stay in the store but leave the change set', () => {
    const hot = createGrid();
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(1, 0, 'B');
    hot.setDataAtCell(0, 0, 'A');
    hot.alter('remove_row', 1, 1);

    expect(plugin.getChanges().cells.map(({ physicalRow }) => physicalRow)).toEqual([0]);
    expect(plugin.isCellChanged(1, 0)).toBe(false);
    expect(hot.getDataAtCell(1, 0)).toBe('B');
  });

  it('edits made to a column before it was marked leave the change set', () => {
    const hot = createGrid();
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(0, 1, 'B');
    hot.alter('remove_col', 1, 1);

    expect(plugin.getChanges().cells).toEqual([]);
    expect(hot.getDataAtCell(0, 1)).toBe('B');
  });

  it('a row inserted and then marked is in neither list', () => {
    const hot = createGrid();
    const plugin = hot.getPlugin('pendingChanges');

    hot.alter('insert_row_above', 0, 1);
    hot.alter('remove_row', 0, 1);

    expect(hot.countRows()).toBe(4);
    expect(plugin.getChanges().insertedRows).toEqual([]);
    expect(plugin.getChanges().removedRows).toEqual([]);
    expect(plugin.hasChanges()).toBe(true);
  });

  it('marking an already marked row changes nothing and still removes nothing', () => {
    const hot = createGrid();
    const plugin = hot.getPlugin('pendingChanges');

    hot.alter('remove_row', 1, 1);
    hot.alter('remove_row', 1, 1);

    expect(hot.countRows()).toBe(3);
    expect(plugin.getChanges().removedRows).toEqual([1]);
  });

  it('pass-through sources remove at once, and the marks follow their records', () => {
    const afterRemoveRow = jest.fn();
    const hot = createGrid({ afterRemoveRow });
    const plugin = hot.getPlugin('pendingChanges');

    hot.alter('remove_row', 2, 1);
    hot.alter('remove_row', 0, 1, 'pendingChanges.bypass');

    expect(hot.countRows()).toBe(2);
    expect(afterRemoveRow).toHaveBeenCalledTimes(1);
    expect(plugin.getChanges().removedRows).toEqual([1]);

    hot.alter('remove_row', 1, 1, 'pendingChanges.commit');

    expect(hot.countRows()).toBe(1);
    expect(plugin.getChanges().removedRows).toEqual([]);

    hot.alter('remove_col', 0, 1, 'pendingChanges.discard');

    expect(hot.countCols()).toBe(1);
  });

  it('lowering minSpareRows gives the filler rows back at once, marking nothing', () => {
    const hot = createGrid({ minSpareRows: 3 });
    const plugin = hot.getPlugin('pendingChanges');

    expect(hot.countRows()).toBe(6);

    hot.updateSettings({ minSpareRows: 1 });

    expect(hot.countRows()).toBe(4);
    expect(plugin.getChanges().removedRows).toEqual([]);
    expect(plugin.hasChanges()).toBe(false);
  });

  it('lowering minRows gives the filler rows back at once', () => {
    const hot = createGrid({ minRows: 6 });

    hot.updateSettings({ minRows: 3 });

    expect(hot.countRows()).toBe(3);
    expect(hot.getPlugin('pendingChanges').hasChanges()).toBe(false);
  });

  it('lowering minSpareCols and minCols gives the filler columns back at once, marking nothing', () => {
    const hot = createGrid({ minSpareCols: 2 });
    const plugin = hot.getPlugin('pendingChanges');

    expect(hot.countCols()).toBe(4);

    hot.updateSettings({ minSpareCols: 0 });

    expect(hot.countCols()).toBe(2);
    expect(plugin.getChanges().removedColumns).toEqual([]);

    hot.updateSettings({ minCols: 5 });
    hot.updateSettings({ minCols: 2 });

    expect(hot.countCols()).toBe(2);
    expect(plugin.hasChanges()).toBe(false);
  });

  it('a removal that takes a data row with the filler rows is still a mark', () => {
    const hot = createGrid({ minSpareRows: 1 });
    const plugin = hot.getPlugin('pendingChanges');

    hot.alter('remove_row', 2, 2);

    expect(hot.countRows()).toBe(4);
    expect(plugin.getChanges().removedRows).toEqual([2, 3]);
  });

  it('with no session a removal is a removal', () => {
    const hot = createGrid({ pendingChanges: { autoStart: false } });

    hot.alter('remove_row', 0, 1);
    hot.alter('remove_col', 0, 1);

    expect(hot.countRows()).toBe(2);
    expect(hot.countCols()).toBe(1);
    expect(hot.getPlugin('pendingChanges').hasChanges()).toBe(false);
  });

  it('with removed: hide the marked row is hidden, and a switch to strike shows it again', () => {
    const hot = createGrid({ pendingChanges: { removed: 'hide' } });
    const plugin = hot.getPlugin('pendingChanges');

    hot.alter('remove_row', 1, 1);

    expect(hot.rowIndexMapper.isHidden(1)).toBe(true);
    expect(hot.countRows()).toBe(3);
    expect(plugin.getChanges().removedRows).toEqual([1]);

    hot.updateSettings({ pendingChanges: { removed: 'strike' } });

    expect(hot.rowIndexMapper.isHidden(1)).toBe(false);
    expect(plugin.getChanges().removedRows).toEqual([1]);

    hot.updateSettings({ pendingChanges: { removed: 'hide' } });

    expect(hot.rowIndexMapper.isHidden(1)).toBe(true);
    expect(hot.rowIndexMapper.isHidden(0)).toBe(false);
  });

  it('with removed: hide a marked column is hidden, and follows a switch of the option', () => {
    const hot = createGrid({ pendingChanges: { removed: 'hide' } });

    hot.alter('remove_col', 0, 1);

    expect(hot.columnIndexMapper.isHidden(0)).toBe(true);

    hot.updateSettings({ pendingChanges: { removed: 'strike' } });

    expect(hot.columnIndexMapper.isHidden(0)).toBe(false);
  });

  it('an inserted row is never hidden by removed: hide', () => {
    const hot = createGrid({ pendingChanges: { removed: 'hide' } });

    hot.alter('insert_row_above', 0, 1);

    expect(hot.rowIndexMapper.isHidden(0)).toBe(false);
  });

  it('a wrapper sending the same removed value again leaves the marks and the hidden rows as they are', () => {
    const hot = createGrid({ pendingChanges: { removed: 'hide' } });

    hot.alter('remove_row', 1, 1);
    hot.updateSettings({ pendingChanges: { removed: 'hide' } });

    expect(hot.rowIndexMapper.isHidden(1)).toBe(true);
    expect(hot.getPlugin('pendingChanges').getChanges().removedRows).toEqual([1]);
  });

  it('the switch of the removed option is no undo step', () => {
    const hot = createGrid({ undo: true });
    const undoRedo = hot.getPlugin('undoRedo');

    hot.updateSettings({ pendingChanges: { removed: 'hide' } });

    expect(undoRedo.isUndoAvailable()).toBe(false);

    hot.alter('remove_row', 1, 1);
    hot.updateSettings({ pendingChanges: { removed: 'strike' } });
    undoRedo.undo();

    expect(hot.getPlugin('pendingChanges').getChanges().removedRows).toEqual([]);
    expect(undoRedo.isUndoAvailable()).toBe(false);
  });

  it('discard() unmarks the rows and shows the hidden ones', () => {
    const hot = createGrid({ pendingChanges: { removed: 'hide' } });
    const plugin = hot.getPlugin('pendingChanges');

    hot.alter('remove_row', 1, 1);
    hot.alter('remove_col', 0, 1);

    expect(plugin.discard()).toBe(true);
    expect(plugin.getChanges().removedRows).toEqual([]);
    expect(plugin.getChanges().removedColumns).toEqual([]);
    expect(hot.rowIndexMapper.isHidden(1)).toBe(false);
    expect(hot.columnIndexMapper.isHidden(0)).toBe(false);
    expect(hot.countRows()).toBe(3);
  });

  it('a mark closes an editor open on the marked row without saving it', () => {
    const hot = createGrid();

    hot.selectCell(1, 0);
    hot.getActiveEditor().beginEditing();
    hot.getActiveEditor().setValue('typed');
    hot.alter('remove_row', 1, 1);

    expect(hot.getActiveEditor().isOpened()).toBe(false);
    expect(hot.getDataAtCell(1, 0)).toBe('c');
    expect(hot.getPlugin('pendingChanges').getChanges().cells).toEqual([]);
  });

  it('a mark closes an editor open on a cell of the marked column', () => {
    const hot = createGrid();

    hot.selectCell(0, 1);
    hot.getActiveEditor().beginEditing();
    hot.getActiveEditor().setValue('typed');
    hot.alter('remove_col', 1, 1);

    expect(hot.getActiveEditor().isOpened()).toBe(false);
    expect(hot.getDataAtCell(0, 1)).toBe('b');
  });

  it('a mark leaves an editor open on another row alone', () => {
    const hot = createGrid();

    hot.selectCell(0, 0);
    hot.getActiveEditor().beginEditing();
    hot.getActiveEditor().setValue('typed');
    hot.alter('remove_row', 1, 1);

    expect(hot.getActiveEditor().isOpened()).toBe(true);
    expect(hot.getActiveEditor().getValue()).toBe('typed');
  });

  describe('with UndoRedo', () => {
    it('a mark is one undo step: undo unmarks the row, redo marks it again', () => {
      const hot = createGrid({ undo: true });
      const plugin = hot.getPlugin('pendingChanges');
      const undoRedo = hot.getPlugin('undoRedo');

      hot.alter('remove_row', 1, 1);

      expect(undoRedo.isUndoAvailable()).toBe(true);

      undoRedo.undo();

      expect(plugin.getChanges().removedRows).toEqual([]);
      expect(plugin.hasChanges()).toBe(false);
      expect(undoRedo.isUndoAvailable()).toBe(false);

      undoRedo.redo();

      expect(plugin.getChanges().removedRows).toEqual([1]);
      expect(hot.countRows()).toBe(3);
    });

    it('in hide, undo shows the row again and redo hides it', () => {
      const hot = createGrid({ undo: true, pendingChanges: { removed: 'hide' } });
      const undoRedo = hot.getPlugin('undoRedo');

      hot.alter('remove_row', 1, 1);
      undoRedo.undo();

      expect(hot.rowIndexMapper.isHidden(1)).toBe(false);

      undoRedo.redo();

      expect(hot.rowIndexMapper.isHidden(1)).toBe(true);
    });

    it('undo brings back the edits made to the row before it was marked', () => {
      const hot = createGrid({ undo: true });
      const plugin = hot.getPlugin('pendingChanges');

      hot.setDataAtCell(1, 0, 'C');
      hot.alter('remove_row', 1, 1);
      hot.getPlugin('undoRedo').undo();

      expect(plugin.getChanges().cells.map(({ physicalRow, newValue }) => [physicalRow, newValue])).toEqual([[1, 'C']]);
      expect(plugin.isCellChanged(1, 0)).toBe(true);
    });

    it('a mark made in strike and undone in hide leaves the row shown', () => {
      const hot = createGrid({ undo: true });
      const undoRedo = hot.getPlugin('undoRedo');

      hot.alter('remove_row', 1, 1);
      hot.updateSettings({ pendingChanges: { removed: 'hide' } });

      expect(hot.rowIndexMapper.isHidden(1)).toBe(true);

      undoRedo.undo();

      expect(hot.rowIndexMapper.isHidden(1)).toBe(false);

      undoRedo.redo();

      expect(hot.rowIndexMapper.isHidden(1)).toBe(true);
    });

    it('a mark made in hide and redone in strike leaves the row shown', () => {
      const hot = createGrid({ undo: true, pendingChanges: { removed: 'hide' } });
      const undoRedo = hot.getPlugin('undoRedo');

      hot.alter('remove_row', 1, 1);
      undoRedo.undo();
      hot.updateSettings({ pendingChanges: { removed: 'strike' } });
      undoRedo.redo();

      expect(hot.getPlugin('pendingChanges').getChanges().removedRows).toEqual([1]);
      expect(hot.rowIndexMapper.isHidden(1)).toBe(false);
    });

    it('undo of a later edit keeps a row hidden by a switch to hide made before the edit', () => {
      const hot = createGrid({ undo: true });
      const undoRedo = hot.getPlugin('undoRedo');

      hot.alter('remove_row', 1, 1);
      hot.updateSettings({ pendingChanges: { removed: 'hide' } });
      hot.setDataAtCell(0, 0, 'A');
      undoRedo.undo();

      expect(hot.getDataAtCell(0, 0)).toBe('a');
      expect(hot.rowIndexMapper.isHidden(1)).toBe(true);
    });
  });
});
