import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges, UndoRedo } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(PendingChanges);
registerPlugin(UndoRedo);

// A settings update that keeps the data can still restart the index mappers (`columns` with no `data`, a
// `dataSchema` with another layout, `{ data, columns }` with another layout), which resets every index map.
describe('PendingChanges when a settings update restarts the index mappers', () => {
  const grids = [];
  const track = (grid) => {
    grids.push(grid);

    return grid;
  };
  let container;
  let warn;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    grids.forEach(grid => !grid.isDestroyed && grid.destroy());
    grids.length = 0;
    warn.mockRestore();
    container.remove();
  });

  function createGrid(settings = {}) {
    return track(new Handsontable(container, {
      pendingChanges: true,
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    }));
  }

  function makeChanges(hot) {
    hot.setDataAtCell(0, 0, 'A');
    hot.alter('remove_row', 1, 1);
    hot.alter('insert_row_below', 2, 1);
    hot.setDataAtCell(3, 0, 'new');
  }

  function expectSessionKept(hot) {
    const plugin = hot.getPlugin('pendingChanges');

    expect(plugin.getChanges().removedRows).toEqual([1]);
    expect(plugin.getChanges().insertedRows).toEqual([3]);
    expect(plugin.getChanges().cells.map(({ physicalRow, newValue }) => [physicalRow, newValue])).toEqual([[0, 'A']]);
    expect(plugin.getChanges().insertedCells.map(({ newValue }) => newValue)).toEqual(['new']);
    expect(hot.getCellMeta(1, 0).readOnly).toBe(true);
    expect(hot.getCellMeta(0, 0).readOnly).toBe(false);
  }

  it('updateSettings({ columns }) with the same number of columns keeps the session', () => {
    const data = [['a', 'b'], ['c', 'd'], ['e', 'f']];
    const hot = createGrid({ data, columns: [{}, {}] });

    makeChanges(hot);
    hot.updateSettings({ columns: [{ className: 'x' }, {}] });

    expectSessionKept(hot);
    expect(warn).not.toHaveBeenCalled();

    hot.getPlugin('pendingChanges').discard();

    expect(data).toEqual([['a', 'b'], ['c', 'd'], ['e', 'f']]);
  });

  it('keeps the marked row hidden in removed: hide', () => {
    const hot = createGrid({
      data: [['a', 'b'], ['c', 'd'], ['e', 'f']], columns: [{}, {}], pendingChanges: { removed: 'hide' },
    });

    makeChanges(hot);
    hot.updateSettings({ columns: [{ className: 'x' }, {}] });

    expect(hot.rowIndexMapper.isHidden(1)).toBe(true);
    expect(hot.rowIndexMapper.isHidden(0)).toBe(false);
    expect(hot.getPlugin('pendingChanges').getChanges().removedRows).toEqual([1]);
  });

  it('a commit after it removes the marked row and keeps the inserted one', () => {
    const data = [['a', 'b'], ['c', 'd'], ['e', 'f']];
    const hot = createGrid({ data, columns: [{}, {}] });

    makeChanges(hot);
    hot.updateSettings({ columns: [{ className: 'x' }, {}] });

    expect(hot.getPlugin('pendingChanges').commit()).toBe(true);
    expect(data).toEqual([['A', 'b'], ['e', 'f'], ['new', null]]);
  });

  it('{ data, columns } with another column layout keeps the row flags, and ends a session with column flags', () => {
    const data = [{ a: 'a', b: 'b' }, { a: 'c', b: 'd' }, { a: 'e', b: 'f' }];
    const hot = createGrid({ data, columns: [{ data: 'a' }, { data: 'b' }] });
    const plugin = hot.getPlugin('pendingChanges');

    hot.alter('remove_row', 1, 1);
    hot.setDataAtCell(0, 0, 'A');
    // One column instead of two: the column mapper restarts, the rows stay.
    hot.updateSettings({ data, columns: [{ data: 'b' }] });

    expect(plugin.getChanges().removedRows).toEqual([1]);
    expect(plugin.getChanges().cells.map(({ prop, newValue }) => [prop, newValue])).toEqual([['a', 'A']]);
    expect(hot.getCellMeta(1, 0).readOnly).toBe(true);
  });

  it('ends the session with a warning when the restart changes the number of flagged columns', () => {
    const data = [['a', 'b', 'c'], ['d', 'e', 'f']];
    const hot = createGrid({ data });
    const plugin = hot.getPlugin('pendingChanges');

    hot.alter('remove_col', 1, 1);
    hot.setDataAtCell(0, 0, 'A');

    expect(plugin.getChanges().removedColumns).toEqual([1]);

    // `columns` now shows two of the three columns.
    hot.updateSettings({ columns: [{ data: 0 }, { data: 2 }] });

    expect(plugin.hasChanges()).toBe(false);
    expect(plugin.getChanges().removedColumns).toEqual([]);
    expect(hot.getCellMeta(0, 1).readOnly).toBe(false);
    expect(data).toEqual([['a', 'b', 'c'], ['d', 'e', 'f']]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(plugin.commit()).toBe(false);
  });

  it('updateSettings({ dataSchema }) with another layout keeps the row flags', () => {
    const data = [{ a: 1 }, { a: 2 }, { a: 3 }];
    const hot = createGrid({ data, dataSchema: { a: null } });
    const plugin = hot.getPlugin('pendingChanges');

    hot.alter('remove_row', 1, 1);
    hot.updateSettings({ dataSchema: { a: null, b: null } });

    expect(plugin.getChanges().removedRows).toEqual([1]);
    expect(hot.getCellMeta(1, 0).readOnly).toBe(true);
  });

  it('a load still drops everything, also when the loaded data has as many rows', () => {
    const hot = createGrid({ data: [['a'], ['b'], ['c']] });
    const plugin = hot.getPlugin('pendingChanges');

    hot.alter('remove_row', 1, 1);
    hot.loadData([['x'], ['y'], ['z']]);

    expect(plugin.hasChanges()).toBe(false);
    expect(hot.getCellMeta(1, 0).readOnly).toBe(false);
    expect(warn).not.toHaveBeenCalled();

    hot.alter('remove_row', 1, 1);
    hot.loadData([['x'], ['y']]);

    expect(plugin.hasChanges()).toBe(false);
    expect(warn).not.toHaveBeenCalled();
  });

  it('undo and redo after it leave the marks and the read-only cells in step', () => {
    const hot = createGrid({ data: [['a', 'b'], ['c', 'd'], ['e', 'f']], columns: [{}, {}], undo: true });
    const plugin = hot.getPlugin('pendingChanges');
    const undoRedo = hot.getPlugin('undoRedo');

    hot.alter('remove_row', 1, 1);
    hot.updateSettings({ columns: [{ className: 'x' }, {}] });
    hot.alter('remove_row', 0, 1);

    expect(plugin.getChanges().removedRows).toEqual([0, 1]);

    undoRedo.undo();

    expect(plugin.getChanges().removedRows).toEqual([1]);
    expect(hot.getCellMeta(0, 0).readOnly).toBe(false);
    expect(hot.getCellMeta(1, 0).readOnly).toBe(true);

    undoRedo.redo();

    expect(plugin.getChanges().removedRows).toEqual([0, 1]);
  });
});
