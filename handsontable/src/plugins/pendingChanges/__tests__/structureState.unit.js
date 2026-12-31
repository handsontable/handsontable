import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges, UndoRedo } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(PendingChanges);
registerPlugin(UndoRedo);

describe('PendingChanges inserted rows and columns', () => {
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
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    }));
  }

  it('reports nothing inserted on a new grid', () => {
    const plugin = createGrid().getPlugin('pendingChanges');

    expect(plugin.getChanges()).toEqual({
      cells: [],
      insertedCells: [],
      insertedRows: [],
      removedRows: [],
      insertedColumns: [],
      removedColumns: [],
      affected: [],
    });
    expect(plugin.hasChanges()).toBe(false);
  });

  it('an inserted row is reported by physical index, and its cells are part of it', () => {
    const data = [['a', 'b'], ['c', 'd'], ['e', 'f']];
    const hot = createGrid({ data });
    const plugin = hot.getPlugin('pendingChanges');

    hot.alter('insert_row_above', 1, 1);
    hot.setDataAtCell(1, 0, 'new');
    hot.setDataAtCell(0, 0, 'A');

    expect(plugin.getChanges()).toEqual({
      cells: [{ physicalRow: 0, prop: 0, oldValue: 'a', newValue: 'A', valid: true }],
      insertedCells: [{ physicalRow: 1, prop: 0, oldValue: null, newValue: 'new', valid: true }],
      insertedRows: [1],
      removedRows: [],
      insertedColumns: [],
      removedColumns: [],
      affected: [],
    });
    expect(plugin.isCellChanged(1, 0)).toBe(false);
    expect(plugin.isCellChanged(0, 0)).toBe(true);
    expect(plugin.hasChanges()).toBe(true);
    // The row is inserted physically, and its value is pending like any other.
    expect(data.length).toBe(4);
    expect(data[1]).toEqual([null, null]);
    expect(hot.getDataAtCell(1, 0)).toBe('new');
  });

  it('an inserted row with no edit is a change of its own', () => {
    const hot = createGrid();
    const plugin = hot.getPlugin('pendingChanges');

    hot.alter('insert_row_below', 2, 2);

    expect(plugin.getChanges().insertedRows).toEqual([3, 4]);
    expect(plugin.getChanges().cells).toEqual([]);
    expect(plugin.hasChanges()).toBe(true);
  });

  it('an inserted row is reported by its physical index while the rows are in another order', () => {
    const hot = createGrid();
    const plugin = hot.getPlugin('pendingChanges');

    hot.rowIndexMapper.setIndexesSequence([2, 1, 0]);
    // Above visual row 0, which is physical row 2.
    hot.alter('insert_row_above', 0, 1);

    const [physicalRow] = plugin.getChanges().insertedRows;

    expect(plugin.getChanges().insertedRows.length).toBe(1);
    expect(hot.toVisualRow(physicalRow)).toBe(0);
    expect(hot.getSourceDataAtRow(physicalRow)).toEqual([null, null]);
  });

  it('an inserted row moves with a later insert above it, and goes with its removal', () => {
    const hot = createGrid();
    const plugin = hot.getPlugin('pendingChanges');

    hot.alter('insert_row_above', 2, 1);
    hot.alter('insert_row_above', 0, 1, 'pendingChanges.bypass');

    expect(plugin.getChanges().insertedRows).toEqual([3]);

    hot.alter('remove_row', 3, 1, 'pendingChanges.bypass');

    expect(plugin.getChanges().insertedRows).toEqual([]);
    expect(plugin.hasChanges()).toBe(false);
  });

  it('an inserted column is reported, and its cells are part of it', () => {
    const hot = createGrid();
    const plugin = hot.getPlugin('pendingChanges');

    hot.alter('insert_col_end', 1, 1);
    hot.setDataAtCell(0, 2, 'x');
    hot.setDataAtCell(0, 0, 'A');

    expect(plugin.getChanges().insertedColumns).toEqual([2]);
    expect(plugin.getChanges().cells.map(({ physicalRow, prop }) => [physicalRow, prop])).toEqual([[0, 0]]);
    expect(plugin.isCellChanged(0, 2)).toBe(false);
    expect(plugin.hasChanges()).toBe(true);
    expect(hot.getDataAtCell(0, 2)).toBe('x');
  });

  it('an inserted column moves with a later insert before it', () => {
    const hot = createGrid();
    const plugin = hot.getPlugin('pendingChanges');

    hot.alter('insert_col_start', 1, 1);
    hot.alter('insert_col_start', 0, 2, 'pendingChanges.bypass');

    expect(plugin.getChanges().insertedColumns).toEqual([3]);
  });

  it('the rows a paste past the last row creates are inserted, the minSpareRows filler is not', () => {
    const hot = createGrid({ minSpareRows: 1 });
    const plugin = hot.getPlugin('pendingChanges');

    expect(hot.countRows()).toBe(4);
    expect(plugin.getChanges().insertedRows).toEqual([]);
    expect(plugin.hasChanges()).toBe(false);

    hot.populateFromArray(4, 0, [['p'], ['q']]);

    expect(hot.countRows()).toBe(7);
    expect(plugin.getChanges().insertedRows).toEqual([4, 5]);
  });

  it('the minSpareCols filler column is not inserted', () => {
    const hot = createGrid({ minSpareCols: 1 });
    const plugin = hot.getPlugin('pendingChanges');

    expect(hot.countCols()).toBe(3);
    expect(plugin.getChanges().insertedColumns).toEqual([]);

    hot.setDataAtCell(0, 2, 'x');

    // The edit of the filler is a cell change; the filler appended after it is no new column.
    expect(hot.countCols()).toBe(4);
    expect(plugin.getChanges().insertedColumns).toEqual([]);
    expect(plugin.getChanges().cells.map(({ prop }) => prop)).toEqual([2]);
  });

  it('nothing is flagged with no session, or for a pass-through source', () => {
    const hot = createGrid({ pendingChanges: { autoStart: false } });
    const plugin = hot.getPlugin('pendingChanges');

    hot.alter('insert_row_above', 0, 1);
    hot.alter('insert_col_start', 0, 1);
    plugin.start();

    ['pendingChanges.bypass', 'pendingChanges.commit', 'pendingChanges.discard'].forEach((source) => {
      hot.alter('insert_row_above', 0, 1, source);
      hot.alter('insert_col_start', 0, 1, source);
    });

    expect(plugin.getChanges().insertedRows).toEqual([]);
    expect(plugin.getChanges().insertedColumns).toEqual([]);
    expect(plugin.hasChanges()).toBe(false);

    hot.alter('insert_row_above', 0, 1);

    expect(plugin.getChanges().insertedRows).toEqual([0]);
  });

  it('an insert fires afterStartChanges once, and afterCreateRow at once', () => {
    const afterStartChanges = jest.fn();
    const afterCreateRow = jest.fn();
    const hot = createGrid({ afterStartChanges, afterCreateRow });

    hot.alter('insert_row_above', 0, 1);

    expect(afterStartChanges).toHaveBeenCalledTimes(1);
    expect(afterCreateRow).toHaveBeenCalledTimes(1);

    hot.alter('insert_row_above', 0, 1);
    hot.setDataAtCell(2, 0, 'x');

    expect(afterStartChanges).toHaveBeenCalledTimes(1);
    expect(afterCreateRow).toHaveBeenCalledTimes(2);
  });

  it('an inserted column fires afterStartChanges and afterCreateCol at once', () => {
    const afterStartChanges = jest.fn();
    const afterCreateCol = jest.fn();
    const hot = createGrid({ afterStartChanges, afterCreateCol });

    hot.alter('insert_col_start', 0, 1);

    expect(afterStartChanges).toHaveBeenCalledTimes(1);
    expect(afterCreateCol).toHaveBeenCalledTimes(1);
  });

  it('a load drops the flags', () => {
    const hot = createGrid();
    const plugin = hot.getPlugin('pendingChanges');

    hot.alter('insert_row_above', 0, 1);
    hot.alter('insert_col_start', 0, 1);
    hot.loadData([['z', 'y'], ['x', 'w']]);

    expect(plugin.getChanges().insertedRows).toEqual([]);
    expect(plugin.getChanges().insertedColumns).toEqual([]);
    expect(plugin.hasChanges()).toBe(false);
  });

  it('discard() and commit() go ahead for a session that holds only an inserted row, and end it', () => {
    const beforeDiscardChanges = jest.fn();
    const hot = createGrid({ beforeDiscardChanges });
    const plugin = hot.getPlugin('pendingChanges');

    hot.alter('insert_row_above', 0, 1);

    expect(plugin.discard()).toBe(true);
    expect(beforeDiscardChanges.mock.calls[0][0].insertedRows).toEqual([0]);
    expect(plugin.hasChanges()).toBe(false);

    hot.alter('insert_row_above', 0, 1);

    expect(plugin.commit()).toBe(true);
    expect(plugin.hasChanges()).toBe(false);
  });

  it('commit() writes the cells of an inserted row', () => {
    const data = [['a', 'b'], ['c', 'd']];
    const hot = createGrid({ data });
    const plugin = hot.getPlugin('pendingChanges');

    hot.alter('insert_row_above', 1, 1);
    hot.setDataAtCell(1, 0, 'new');

    expect(plugin.commit()).toBe(true);
    expect(data).toEqual([['a', 'b'], ['new', null], ['c', 'd']]);
    expect(hot.getDataAtCell(1, 0)).toBe('new');
  });

  it('keeps a session with autoStart turned off open while a row is inserted', () => {
    const hot = createGrid();
    const plugin = hot.getPlugin('pendingChanges');

    hot.alter('insert_row_above', 0, 1);
    hot.updateSettings({ pendingChanges: { autoStart: false } });

    expect(plugin.isActive()).toBe(true);
  });

  it('answers with nothing inserted, and unregisters its maps, once disabled', () => {
    const hot = createGrid();
    const plugin = hot.getPlugin('pendingChanges');

    hot.alter('insert_row_above', 0, 1);
    hot.updateSettings({ pendingChanges: false });

    expect(plugin.getChanges().insertedRows).toEqual([]);
    expect(plugin.hasChanges()).toBe(false);
    expect(hot.rowIndexMapper.variousMapsCollection.get('pendingChanges.structure')).toBe(undefined);
    expect(hot.rowIndexMapper.hidingMapsCollection.get('pendingChanges.removed')).toBe(undefined);
    expect(hot.columnIndexMapper.variousMapsCollection.get('pendingChanges.structure')).toBe(undefined);
    expect(hot.columnIndexMapper.hidingMapsCollection.get('pendingChanges.removed')).toBe(undefined);

    hot.updateSettings({ pendingChanges: true });
    hot.alter('insert_row_above', 0, 1);

    expect(plugin.getChanges().insertedRows).toEqual([0]);
  });

  it('undo of an insert takes the row and its flag away, redo brings both back', () => {
    const hot = createGrid({ undo: true });
    const plugin = hot.getPlugin('pendingChanges');
    const undoRedo = hot.getPlugin('undoRedo');

    hot.alter('insert_row_above', 1, 1);
    undoRedo.undo();

    expect(hot.countRows()).toBe(3);
    expect(plugin.getChanges().insertedRows).toEqual([]);
    expect(plugin.hasChanges()).toBe(false);

    undoRedo.redo();

    expect(hot.countRows()).toBe(4);
    expect(plugin.getChanges().insertedRows).toEqual([1]);
  });
});
