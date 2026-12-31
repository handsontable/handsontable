import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges, UndoRedo } from 'handsontable/plugins';
import { registerCellType, NumericCellType } from 'handsontable/cellTypes';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';
import { waitUntil } from '../../../../test/helpers/common';

registerPlugin(PendingChanges);
registerPlugin(UndoRedo);
registerCellType(NumericCellType);

describe('PendingChanges discard of inserted and removed rows and columns', () => {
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

  it('removes inserted rows and columns, unmarks marked ones, fires no afterChange', () => {
    const data = [['a', 'b'], ['c', 'd']];
    const afterChange = jest.fn();
    const removals = [];
    const hot = createGrid({
      data,
      afterChange,
      afterRemoveRow: (index, amount, rows, source) => removals.push(['row', rows, source]),
      afterRemoveCol: (index, amount, columns, source) => removals.push(['column', columns, source]),
    });
    const plugin = hot.getPlugin('pendingChanges');

    hot.alter('insert_row_above', 1, 1);
    hot.setDataAtCell(1, 0, 'new');
    hot.alter('insert_col_end', 1, 1);
    hot.alter('remove_row', 0, 1);
    hot.setDataAtCell(2, 0, 'C');
    afterChange.mockClear();

    expect(plugin.discard()).toBe(true);

    expect(data).toEqual([['a', 'b'], ['c', 'd']]);
    expect(hot.getData()).toEqual([['a', 'b'], ['c', 'd']]);
    expect(plugin.hasChanges()).toBe(false);
    expect(plugin.getChanges()).toEqual({
      cells: [],
      insertedCells: [],
      insertedRows: [],
      removedRows: [],
      insertedColumns: [],
      removedColumns: [],
      affected: [],
    });
    expect(afterChange).not.toHaveBeenCalled();
    expect(removals).toEqual([
      ['row', [1], 'pendingChanges.discard'],
      ['column', [2], 'pendingChanges.discard'],
    ]);
    expect(hot.getCellMeta(0, 0).readOnly).toBe(false);
  });

  it('hands the listeners the change set from before the discard', () => {
    const afterDiscardChanges = jest.fn();
    const hot = createGrid({ afterDiscardChanges });

    hot.alter('insert_row_above', 0, 1);
    hot.alter('remove_row', 2, 1);
    hot.getPlugin('pendingChanges').discard();

    expect(afterDiscardChanges.mock.calls[0][0].insertedRows).toEqual([0]);
    expect(afterDiscardChanges.mock.calls[0][0].removedRows).toEqual([2]);
  });

  it('removes a row inserted and then marked', () => {
    const data = [['a']];
    const hot = createGrid({ data });

    hot.alter('insert_row_above', 0, 1);
    hot.alter('remove_row', 0, 1);

    expect(hot.getPlugin('pendingChanges').discard()).toBe(true);
    expect(data).toEqual([['a']]);
  });

  it('removes inserted rows the user sorted apart, by record', () => {
    const data = [['a'], ['b']];
    const hot = createGrid({ data });

    hot.alter('insert_row_above', 0, 1);
    hot.alter('insert_row_below', 2, 1);
    hot.getPlugin('pendingChanges').discard();

    expect(data).toEqual([['a'], ['b']]);
  });

  it('shows the rows hide mode hid', () => {
    const hot = createGrid({ pendingChanges: { removed: 'hide' } });

    hot.alter('remove_row', 0, 1);
    hot.getPlugin('pendingChanges').discard();

    expect(hot.rowIndexMapper.isHidden(0)).toBe(false);
    expect(hot.countRows()).toBe(3);
  });

  it('keeps the selection on its record below a removed inserted row', () => {
    const hot = createGrid({ data: [['a'], ['b']] });

    hot.alter('insert_row_above', 0, 1);
    hot.selectCell(2, 0);
    hot.getPlugin('pendingChanges').discard();

    expect(hot.getSelectedLast()).toEqual([1, 0, 1, 0]);
    expect(hot.getDataAtCell(1, 0)).toBe('b');
  });

  it('deselects when the active cell was in a removed inserted row', () => {
    const hot = createGrid();

    hot.alter('insert_row_above', 1, 1);
    hot.selectCell(1, 0);
    hot.getPlugin('pendingChanges').discard();

    expect(hot.getSelected()).toBeUndefined();
  });

  it('leaves the selection alone when nothing was inserted', () => {
    const afterSelection = jest.fn();
    const hot = createGrid({ afterSelection });

    hot.alter('remove_row', 0, 1);
    hot.selectCell(1, 1);
    afterSelection.mockClear();
    hot.getPlugin('pendingChanges').discard();

    expect(hot.getSelectedLast()).toEqual([1, 1, 1, 1]);
    expect(afterSelection).not.toHaveBeenCalled();
  });

  it('validates the committed value of a discarded invalid cell again, on the row it moved to', async() => {
    const hot = createGrid({ data: [[1], [2]], columns: [{ type: 'numeric' }] });
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(1, 0, 'not a number');
    await waitUntil(() => plugin.getChanges().cells.length === 1);
    hot.alter('insert_row_above', 0, 1);

    expect(hot.getCellMeta(2, 0).valid).toBe(false);

    plugin.discard();
    await waitUntil(() => hot.getCellMeta(1, 0).valid === true);

    expect(hot.getDataAtCell(1, 0)).toBe(2);
    expect(hot.getCellMeta(0, 0).valid).not.toBe(false);
  });

  it('an inserted row the application keeps at discard stays in the data, still new, with one warning', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const data = [['a'], ['b']];
    const hot = createGrid({ data, pendingChanges: { autoStart: false } });
    const plugin = hot.getPlugin('pendingChanges');
    let veto = true;

    plugin.start();
    hot.alter('insert_row_above', 0, 1);
    hot.setDataAtCell(0, 0, 'typed');
    hot.setDataAtCell(1, 0, 'A');
    hot.addHook('beforeRemoveRow', (index, amount, rows, source) => {
      return veto && source === 'pendingChanges.discard' ? false : undefined;
    });

    expect(plugin.discard()).toBe(true);
    expect(data).toEqual([[null], ['a'], ['b']]);
    expect(hot.getData()).toEqual([[null], ['a'], ['b']]);
    expect(plugin.getChanges().insertedRows).toEqual([0]);
    expect(plugin.getChanges().cells).toEqual([]);
    expect(plugin.isActive()).toBe(true);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0].join(' ')).toContain('were not removed by the discard');

    veto = false;

    expect(plugin.discard()).toBe(true);
    expect(data).toEqual([['a'], ['b']]);
    expect(plugin.hasChanges()).toBe(false);
    expect(plugin.isActive()).toBe(false);
    warn.mockRestore();
  });

  it('a kept inserted row that was also marked is unmarked by the discard', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const hot = createGrid();
    const plugin = hot.getPlugin('pendingChanges');

    hot.alter('insert_row_above', 0, 1);
    hot.alter('remove_row', 0, 1);
    hot.addHook('beforeRemoveRow', (index, amount, rows, source) => {
      return source === 'pendingChanges.discard' ? false : undefined;
    });
    plugin.discard();

    expect(plugin.getChanges().insertedRows).toEqual([0]);
    expect(hot.getCellMeta(0, 0).readOnly).toBe(false);
    warn.mockRestore();
  });

  it('renders once', () => {
    const afterRender = jest.fn();
    const hot = createGrid({ afterRender });

    hot.alter('insert_row_above', 0, 1);
    hot.alter('remove_row', 2, 1);
    hot.setDataAtCell(1, 0, 'x');
    afterRender.mockClear();
    hot.getPlugin('pendingChanges').discard();

    expect(afterRender).toHaveBeenCalledTimes(1);
  });

  // A discard removes the session's steps instead of recording a step of its own.
  it('removes the insert step with the inserted row, and records no step', () => {
    const hot = createGrid({ undo: true });
    const plugin = hot.getPlugin('pendingChanges');
    const undoRedo = hot.getPlugin('undoRedo');

    hot.alter('insert_row_above', 0, 1);
    plugin.discard();

    expect(hot.countRows()).toBe(3);
    expect(undoRedo.isUndoAvailable()).toBe(false);

    undoRedo.undo();

    expect(hot.countRows()).toBe(3);
    expect(plugin.getChanges().insertedRows).toEqual([]);
  });
  it('gives back the spare row a discarded value made the grid add', () => {
    const data = [['a', 'b']];
    const hot = createGrid({ data, minSpareRows: 1 });
    const plugin = hot.getPlugin('pendingChanges');

    expect(hot.countSourceRows()).toBe(2);

    // The value fills the spare row, so the grid appends another one.
    hot.setDataAtCell(1, 0, 'typed');

    expect(hot.countSourceRows()).toBe(3);
    expect(plugin.discard()).toBe(true);
    expect(data).toEqual([['a', 'b'], [null, null]]);
    expect(hot.countRows()).toBe(2);
  });

  it('keeps the spare rows a committed value needs', () => {
    const data = [['a', 'b']];
    const hot = createGrid({ data, minSpareRows: 1 });
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(1, 0, 'typed');
    plugin.commit();
    hot.setDataAtCell(0, 0, 'A');
    plugin.discard();

    expect(data).toEqual([['a', 'b'], ['typed', null], [null, null]]);
  });

});
