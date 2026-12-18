import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(PendingChanges);

describe('PendingChanges when the data is replaced', () => {
  const grids = [];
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
    const grid = new Handsontable(container, {
      pendingChanges: true,
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    });

    grids.push(grid);

    return grid;
  }

  function makeChanges(hot) {
    hot.setDataAtCell(0, 0, 'A');
    hot.alter('remove_row', 1, 1);
    hot.alter('insert_row_below', 2, 1);
    hot.setDataAtCell(3, 0, 'new');
  }

  [
    ['updateData()', (hot, data) => hot.updateData(data)],
    ['updateSettings({ data })', (hot, data) => hot.updateSettings({ data })],
  ].forEach(([name, replace]) => {
    it(`${name} with another array ends the session: nothing pending, no row removed, one warning`, () => {
      const hot = createGrid({ data: [['a'], ['b'], ['c']] });
      const plugin = hot.getPlugin('pendingChanges');
      const hooks = jest.fn();
      const other = [['x'], ['y'], ['z'], ['w']];

      makeChanges(hot);
      ['afterDiscardChanges', 'afterCommitChanges', 'afterRemoveRow', 'afterChange'].forEach((hook) => {
        hot.addHook(hook, (...args) => (hook === 'afterChange' && args[0] === null ? null : hooks(hook)));
      });
      replace(hot, other);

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
      expect(plugin.isActive()).toBe(true);
      expect(hot.getData()).toEqual([['x'], ['y'], ['z'], ['w']]);
      expect(hot.getCellMeta(1, 0).readOnly).toBe(false);
      expect(hooks).not.toHaveBeenCalled();
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0].join(' ')).toContain('replaced the data');

      // No flag is left to act on another record.
      expect(plugin.commit()).toBe(false);
      expect(plugin.discard()).toBe(false);
      expect(other).toEqual([['x'], ['y'], ['z'], ['w']]);
    });

    it(`${name} with the same array keeps the session`, () => {
      const data = [['a'], ['b'], ['c']];
      const hot = createGrid({ data });
      const plugin = hot.getPlugin('pendingChanges');

      makeChanges(hot);
      // The array the grid holds, with the inserted row in it: what a wrapper sends again on a render.
      replace(hot, data);

      expect(plugin.getChanges().cells.map(({ physicalRow, newValue }) => [physicalRow, newValue])).toEqual([[0, 'A']]);
      expect(plugin.getChanges().insertedRows).toEqual([3]);
      expect(plugin.getChanges().removedRows).toEqual([1]);
      expect(hot.getDataAtCell(3, 0)).toBe('new');
      expect(warn).not.toHaveBeenCalled();

      expect(plugin.commit()).toBe(true);
      expect(data).toEqual([['A'], ['c'], ['new']]);
    });
  });

  it('does not warn when another array arrives with nothing pending', () => {
    const hot = createGrid({ data: [['a']] });

    hot.updateData([['x']]);

    expect(warn).not.toHaveBeenCalled();
  });

  it('keeps following the array a second replacement brought', () => {
    const hot = createGrid({ data: [['a']] });
    const plugin = hot.getPlugin('pendingChanges');
    const second = [['x'], ['y']];

    hot.updateData(second);
    hot.setDataAtCell(0, 0, 'X');
    hot.updateData(second);

    expect(plugin.getChanges().cells.length).toBe(1);

    hot.loadData(second);
    hot.setDataAtCell(1, 0, 'Y');
    hot.updateData(second);

    expect(plugin.getChanges().cells.map(({ newValue }) => newValue)).toEqual(['Y']);
  });

  it('keeps the session when the array a load brought is sent again', () => {
    const hot = createGrid({ data: [['a']] });
    const loaded = [['x'], ['y']];

    hot.loadData(loaded);
    hot.setDataAtCell(0, 0, 'X');
    hot.updateData(loaded);

    expect(hot.getPlugin('pendingChanges').getChanges().cells.length).toBe(1);
    expect(warn).not.toHaveBeenCalled();
  });

  it('ends the session when the same array comes back with another number of rows', () => {
    const data = [['r0', 'a'], ['r1', 'b'], ['r2', 'c'], ['r3', 'd']];
    const hot = createGrid({ data });
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(1, 1, 'EDIT-r1');
    hot.setDataAtCell(3, 1, 'EDIT-r3');
    data.splice(0, 1);
    hot.updateData(data);

    // Kept, the edit of record r1 would sit on record r2 now, and the one of r3 would be gone.
    expect(plugin.hasChanges()).toBe(false);
    expect(hot.getDataAtCol(1)).toEqual(['b', 'c', 'd']);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('replaced the data while changes were pending'));
  });

  it('ends the session with marks only when rows were spliced off ahead of the marked row', () => {
    const data = [['r0'], ['r1'], ['r2'], ['r3']];
    const hot = createGrid({ data });
    const plugin = hot.getPlugin('pendingChanges');

    hot.alter('remove_row', 3, 1);
    data.splice(0, 1);
    hot.updateData(data);

    // Kept, the mark would sit on no record and a commit would remove the wrong row.
    expect(plugin.hasChanges()).toBe(false);
    expect(plugin.commit()).toBe(false);
    expect(data).toEqual([['r1'], ['r2'], ['r3']]);
  });

  it('ends the session when the record that slid under a pending cell has the same committed value', () => {
    const data = [['r0', 'same'], ['r1', 'same'], ['r2', 'other']];
    const hot = createGrid({ data });
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(1, 1, 'EDIT-r1');
    data.splice(0, 1);
    hot.updateData(data);

    expect(plugin.hasChanges()).toBe(false);
    expect(hot.getDataAtCell(0, 1)).toBe('same');
  });

  it('keeps the session when the application edits a committed value in place and appends a row', () => {
    const data = [['r0', 'a'], ['r1', 'b']];
    const hot = createGrid({ data });
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(0, 1, 'A');
    data[0][1] = 'server';
    data.push(['r2', 'c']);
    hot.updateData(data);

    expect(plugin.hasChanges()).toBe(true);
    expect(hot.getDataAtCell(0, 1)).toBe('A');
    expect(warn).not.toHaveBeenCalled();
  });

  it('ends the session when rows were spliced off ahead of a pending cell and as many were appended', () => {
    const data = [['r0', 'x'], ['r1', 'x'], ['r2', 'x']];
    const hot = createGrid({ data });
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(1, 1, 'EDIT-r1');
    data.splice(0, 1);
    data.push(['r3', 'x']);
    hot.updateData(data);

    expect(plugin.hasChanges()).toBe(false);
    expect(hot.getData()).toEqual([['r1', 'x'], ['r2', 'x'], ['r3', 'x']]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('replaced the data'));
  });

  it('ends the session when the same array comes back reversed', () => {
    const data = [['r0', 'x'], ['r1', 'x'], ['r2', 'x'], ['r3', 'x']];
    const hot = createGrid({ data });
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(1, 1, 'EDIT-r1');
    data.reverse();
    hot.updateData(data);

    expect(plugin.hasChanges()).toBe(false);
    expect(hot.getData()).toEqual([['r3', 'x'], ['r2', 'x'], ['r1', 'x'], ['r0', 'x']]);
  });

  it('ends the session when a row spliced off the middle moves the last row with its pending cell', () => {
    const data = [['r0', 'a'], ['r1', 'b'], ['r2', 'c'], ['r3', 'd']];
    const hot = createGrid({ data });
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(3, 1, 'EDIT-r3');
    data.splice(1, 1);
    hot.updateData(data);

    // Record r3 is at index 2 now, and index 3 is gone: its edit would be dropped without a word.
    expect(plugin.hasChanges()).toBe(false);
    expect(hot.getData()).toEqual([['r0', 'a'], ['r2', 'c'], ['r3', 'd']]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('replaced the data while changes were pending'));
  });

  it('ends the session when a row spliced off the middle moves the last row of object data', () => {
    const data = [{ name: 'r0' }, { name: 'r1' }, { name: 'r2' }, { name: 'r3' }];
    const hot = createGrid({ data });
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(3, 0, 'EDIT-r3');
    data.splice(1, 1);
    hot.updateData(data);

    expect(plugin.hasChanges()).toBe(false);
    expect(hot.getDataAtCol(0)).toEqual(['r0', 'r2', 'r3']);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('replaced the data while changes were pending'));
  });

  it('ends the session when a row spliced off the middle moves the last, marked row', () => {
    const data = [['r0'], ['r1'], ['r2'], ['r3']];
    const hot = createGrid({ data });
    const plugin = hot.getPlugin('pendingChanges');

    hot.alter('remove_row', 3, 1);
    data.splice(1, 1);
    hot.updateData(data);

    expect(plugin.hasChanges()).toBe(false);
    expect(data).toEqual([['r0'], ['r2'], ['r3']]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('replaced the data while changes were pending'));
  });

  it('keeps the session when the row spliced off the end held a pending cell: its record is gone', () => {
    const data = [['r0', 'a'], ['r1', 'b'], ['r2', 'c'], ['r3', 'd']];
    const hot = createGrid({ data });
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(0, 1, 'EDIT-r0');
    hot.setDataAtCell(3, 1, 'EDIT-r3');
    data.splice(3, 1);
    hot.updateData(data);

    expect(plugin.getChanges().cells.map(cell => [cell.physicalRow, cell.newValue])).toEqual([[0, 'EDIT-r0']]);
    expect(warn).not.toHaveBeenCalled();
  });

  it('keeps the session when the same rows come back and a modifyRowData listener hands out copies', () => {
    const data = [['r0', 'x'], ['r1', 'x'], ['r2', 'x']];
    const hot = createGrid({ data });
    const plugin = hot.getPlugin('pendingChanges');

    // A listener that returns a new object on every call: the records cannot be told apart by identity.
    hot.addHook('modifyRowData', row => [...data[row]]);
    hot.setDataAtCell(1, 1, 'EDIT-r1');
    hot.updateData(data);

    expect(plugin.hasChanges()).toBe(true);
    expect(hot.getDataAtCell(1, 1)).toBe('EDIT-r1');
  });

  it('ends the session when the array comes back reversed under a modifyRowData listener that hands out copies', () => {
    const data = [['r0', 'x'], ['r1', 'x'], ['r2', 'x']];
    const hot = createGrid({ data });
    const plugin = hot.getPlugin('pendingChanges');

    hot.addHook('modifyRowData', row => [...data[row]]);
    hot.setDataAtCell(0, 1, 'EDIT-r0');
    data.reverse();
    hot.updateData(data);

    expect(plugin.hasChanges()).toBe(false);
  });

  describe('with a row id read from the record', () => {
    const createRows = () => [{ id: 'k0', name: 'r0' }, { id: 'k1', name: 'r1' }, { id: 'k2', name: 'r2' }];

    it('keeps the session when the row object of a pending cell is replaced by one with the same id', () => {
      const data = createRows();
      const hot = createGrid({ data, rowId: 'id', columns: [{ data: 'id' }, { data: 'name' }] });
      const plugin = hot.getPlugin('pendingChanges');

      hot.setDataAtCell(1, 1, 'EDIT-r1');
      data[1] = { ...data[1], name: 'server' };
      hot.updateData(data);

      expect(plugin.hasChanges()).toBe(true);
      expect(hot.getDataAtCell(1, 1)).toBe('EDIT-r1');
      expect(warn).not.toHaveBeenCalled();
    });

    it('ends the session when a record with another id slid under the pending cell', () => {
      const data = createRows();
      const hot = createGrid({ data, rowId: 'id', columns: [{ data: 'id' }, { data: 'name' }] });
      const plugin = hot.getPlugin('pendingChanges');

      hot.setDataAtCell(1, 1, 'EDIT-r1');
      data.splice(0, 1);
      data.push({ id: 'k3', name: 'r3' });
      hot.updateData(data);

      expect(plugin.hasChanges()).toBe(false);
      expect(hot.getDataAtCell(1, 1)).toBe('r2');
    });

    it('ends the session when the row object is replaced and the ids are generated', () => {
      const data = createRows();
      const hot = createGrid({ data, rowId: true, columns: [{ data: 'id' }, { data: 'name' }] });
      const plugin = hot.getPlugin('pendingChanges');

      hot.setDataAtCell(1, 1, 'EDIT-r1');
      data[1] = { ...data[1] };
      hot.updateData(data);

      // A generated id belongs to the row index, so it cannot tell the record apart.
      expect(plugin.hasChanges()).toBe(false);
    });

    it('ends the session when the last row, replaced by a copy with its id, moved up after a middle splice', () => {
      const data = [{ id: 1, name: 'a' }, { id: 2, name: 'b' }, { id: 3, name: 'c' }];
      const hot = createGrid({ data, rowId: 'id', columns: [{ data: 'id' }, { data: 'name' }] });
      const plugin = hot.getPlugin('pendingChanges');

      hot.setDataAtCell(2, 1, 'EDIT-3');
      data.splice(1, 2, { id: 3, name: 'c' });
      hot.updateData(data);

      expect(plugin.hasChanges()).toBe(false);
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('replaced the data while changes were pending'));
    });
  });

  it('ends the session when the same array comes back with another number of columns', () => {
    const data = [['a', 'b'], ['c', 'd']];
    const hot = createGrid({ data });
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(0, 1, 'B');
    data.forEach(row => row.shift());
    hot.updateData(data);

    expect(plugin.hasChanges()).toBe(false);
    expect(hot.getDataAtCell(0, 0)).toBe('b');
  });

  it('a commitAsync() waiting when another array arrives resolves to false', async() => {
    const hot = createGrid({ data: [['a']] });
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(0, 0, 'A');
    hot.updateData([['x']]);

    await expect(plugin.commitAsync()).resolves.toBe(false);
  });
});
