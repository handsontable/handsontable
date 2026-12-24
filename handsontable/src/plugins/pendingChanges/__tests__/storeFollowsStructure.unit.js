import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(PendingChanges);

describe('PendingChanges store follows inserted and removed rows and columns', () => {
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
      pendingChanges: true,
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    });

    grids.push(grid);

    return grid;
  }

  it('a pending value stays on its record when rows are inserted above it past the session', () => {
    const data = [['a'], ['b'], ['c']];
    const hot = createGrid({ data });
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(1, 0, 'B');
    hot.alter('insert_row_above', 0, 2, 'pendingChanges.bypass');

    expect(hot.getDataAtCell(3, 0)).toBe('B');
    expect(hot.getDataAtCell(1, 0)).toBe(null);
    expect(plugin.getChanges().cells).toEqual([
      { physicalRow: 3, prop: 0, oldValue: 'b', newValue: 'B', valid: true },
    ]);
    expect(data[3]).toEqual(['b']);
  });

  it('a pending value keeps its row when a row is inserted below it, and moves when one is inserted below ' +
     'the row above', () => {
    const hot = createGrid({ data: [['a'], ['b'], ['c']] });
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(1, 0, 'B');
    hot.alter('insert_row_below', 1, 1, 'pendingChanges.bypass');

    expect(plugin.getChanges().cells.map(({ physicalRow }) => physicalRow)).toEqual([1]);
    expect(hot.getDataAtCell(1, 0)).toBe('B');

    hot.alter('insert_row_below', 0, 1, 'pendingChanges.bypass');

    expect(plugin.getChanges().cells.map(({ physicalRow }) => physicalRow)).toEqual([2]);
    expect(hot.getDataAtCell(2, 0)).toBe('B');
  });

  it('a pending value of the last row stays when a row is appended after it', () => {
    const hot = createGrid({ data: [['a'], ['b']] });
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(1, 0, 'B');
    hot.alter('insert_row_below', 1, 1, 'pendingChanges.bypass');

    expect(plugin.getChanges().cells.map(({ physicalRow }) => physicalRow)).toEqual([1]);
    expect(hot.getDataAtCell(1, 0)).toBe('B');
    expect(hot.getDataAtCell(2, 0)).toBe(null);
  });

  it('a pending value of a removed row is dropped, and the later ones move up', () => {
    const hot = createGrid({ data: [['a'], ['b'], ['c']] });
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(0, 0, 'A');
    hot.setDataAtCell(2, 0, 'C');
    hot.alter('remove_row', 0, 1, 'pendingChanges.bypass');

    expect(plugin.getChanges().cells.map(({ physicalRow, newValue }) => [physicalRow, newValue])).toEqual([[1, 'C']]);
    expect(hot.getDataAtCell(1, 0)).toBe('C');
    expect(hot.getDataAtCell(0, 0)).toBe('b');
  });

  it('a pending value follows its record by physical row while the rows are sorted the other way', () => {
    const hot = createGrid({ data: [['a'], ['b'], ['c']] });
    const plugin = hot.getPlugin('pendingChanges');

    hot.rowIndexMapper.setIndexesSequence([2, 1, 0]);
    // Visual row 0 is physical row 2.
    hot.setDataAtCell(0, 0, 'C');
    // Visual row 2 is physical row 0: removing it moves physical row 2 to 1.
    hot.alter('remove_row', 2, 1, 'pendingChanges.bypass');

    expect(plugin.getChanges().cells.map(({ physicalRow, newValue }) => [physicalRow, newValue])).toEqual([[1, 'C']]);
    expect(hot.getDataAtCell(0, 0)).toBe('C');
  });

  it('a pending value of array data follows its column when a column is inserted before it', () => {
    const hot = createGrid({ data: [['a', 'b']] });
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(0, 1, 'B');
    hot.alter('insert_col_start', 0, 1, 'pendingChanges.bypass');

    expect(hot.getDataAtCell(0, 2)).toBe('B');
    expect(plugin.getChanges().cells[0].prop).toBe(2);

    hot.alter('insert_col_end', 2, 1, 'pendingChanges.bypass');

    expect(hot.getDataAtCell(0, 2)).toBe('B');
    expect(plugin.getChanges().cells[0].prop).toBe(2);
  });

  it('a pending value of a removed column of array data is dropped, and the later ones move', () => {
    const hot = createGrid({ data: [['a', 'b', 'c']] });
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(0, 0, 'A');
    hot.setDataAtCell(0, 2, 'C');
    hot.alter('remove_col', 0, 1, 'pendingChanges.bypass');

    expect(plugin.getChanges().cells.map(({ prop, newValue }) => [prop, newValue])).toEqual([[1, 'C']]);
    expect(hot.getDataAtCell(0, 1)).toBe('C');
    expect(hot.getDataAtCell(0, 0)).toBe('b');
  });

  it('an object-data prop never moves', () => {
    const hot = createGrid({ data: [{ name: 'a' }, { name: 'b' }], columns: [{ data: 'name' }] });
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(1, 0, 'B');
    hot.alter('insert_row_above', 0, 1, 'pendingChanges.bypass');

    expect(plugin.getChanges().cells.map(({ physicalRow, prop }) => [physicalRow, prop])).toEqual([[2, 'name']]);
  });

  it('stops following the mappers when disabled', () => {
    const hot = createGrid({ data: [['a'], ['b']] });
    const rowHooksBefore = hot.rowIndexMapper._localHooks.indexesInserted.length;

    hot.updateSettings({ pendingChanges: false });

    expect(hot.rowIndexMapper._localHooks.indexesInserted.length).toBe(rowHooksBefore - 1);
    expect(() => hot.alter('insert_row_above', 0, 1)).not.toThrow();

    hot.updateSettings({ pendingChanges: true });

    expect(hot.rowIndexMapper._localHooks.indexesInserted.length).toBe(rowHooksBefore);
  });
});
