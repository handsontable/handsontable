import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(PendingChanges);

describe('PendingChanges commit and discard', () => {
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
      data: [['a', 'b'], ['c', 'd']],
      pendingChanges: true,
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    }));
  }

  /**
   * Returns the `afterChange` call a plain `setDataAtCell()` makes on a grid built from `settings` without
   * the plugin, so a commit can be compared with it.
   * @param settings
   * @param row
   * @param column
   * @param value
   */
  function plainAfterChange(settings, row, column, value) {
    const afterChange = jest.fn();
    const hot = track(new Handsontable(container, { licenseKey: TEST_LICENSE_KEY, ...settings, afterChange }));

    afterChange.mockClear();
    hot.setDataAtCell(row, column, value);

    const call = afterChange.mock.calls[0];

    hot.destroy();

    return call;
  }

  it('commit() writes every pending value to the source and fires afterChange once', () => {
    const data = [['a', 'b'], ['c', 'd']];
    const afterChange = jest.fn();
    const hot = createGrid({ data, afterChange });
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(0, 0, 'x');
    hot.setDataAtCell(1, 1, 'y');
    afterChange.mockClear();

    expect(plugin.commit()).toBe(true);
    expect(data).toEqual([['x', 'b'], ['c', 'y']]);
    expect(afterChange).toHaveBeenCalledTimes(1);
    expect(afterChange).toHaveBeenCalledWith(
      [[0, 0, 'a', 'x'], [1, 1, 'd', 'y']],
      'pendingChanges.commit',
    );
    expect(plugin.commit()).toBe(false);

    hot.destroy();
  });

  it('commit() reports a cell edited twice once, from its committed to its last value', () => {
    const afterChange = jest.fn();
    const hot = createGrid({ afterChange });

    hot.setDataAtCell(0, 0, 'x');
    hot.setDataAtCell(0, 0, 'z');
    afterChange.mockClear();
    hot.getPlugin('pendingChanges').commit();

    expect(afterChange).toHaveBeenCalledWith([[0, 0, 'a', 'z']], 'pendingChanges.commit');

    hot.destroy();
  });

  it('commit() reports the visual row and the prop a plain setDataAtCell() reports (array data, moved columns)', () => {
    const data = [['a', 'b'], ['c', 'd']];
    const afterChange = jest.fn();
    const hot = createGrid({ data, afterChange });

    hot.columnIndexMapper.setIndexesSequence([1, 0]);
    hot.rowIndexMapper.setIndexesSequence([1, 0]);

    hot.updateSettings({ pendingChanges: false });
    afterChange.mockClear();
    hot.setDataAtCell(1, 0, 'plain');

    const plain = afterChange.mock.calls[0][0];

    hot.updateSettings({ pendingChanges: true });
    hot.setDataAtCell(1, 0, 'x');
    afterChange.mockClear();
    hot.getPlugin('pendingChanges').commit();

    expect(afterChange.mock.calls[0][0]).toEqual([[plain[0][0], plain[0][1], 'plain', 'x']]);
    expect(afterChange.mock.calls[0][0]).toEqual([[1, 1, 'plain', 'x']]);
    expect(data).toEqual([['a', 'x'], ['c', 'd']]);

    hot.destroy();
  });

  it('commit() reports the prop name for object data, as a plain setDataAtCell() does', () => {
    const settings = { data: [{ id: 1, name: 'Ann' }], columns: [{ data: 'id' }, { data: 'name' }] };
    const plain = plainAfterChange(settings, 0, 1, 'Annie');
    const data = [{ id: 1, name: 'Ann' }];
    const afterChange = jest.fn();
    const hot = createGrid({ ...settings, data, afterChange });

    hot.setDataAtCell(0, 1, 'Annie');
    afterChange.mockClear();
    hot.getPlugin('pendingChanges').commit();

    expect(afterChange.mock.calls[0][0]).toEqual(plain[0]);
    expect(afterChange.mock.calls[0][0]).toEqual([[0, 'name', 'Ann', 'Annie']]);
    expect(data).toEqual([{ id: 1, name: 'Annie' }]);

    hot.destroy();
  });

  it('commit() writes a cell of an accessor column through the accessor', () => {
    const data = [{ name: { first: 'Ann' } }];
    const accessor = function(row, value) {
      if (value === undefined) {
        return row.name.first;
      }

      row.name.first = value;
    };
    const afterChange = jest.fn();
    const hot = createGrid({ data, columns: [{ data: accessor }], afterChange });

    hot.setDataAtCell(0, 0, 'Annie');

    expect(data[0].name.first).toBe('Ann');

    afterChange.mockClear();
    hot.getPlugin('pendingChanges').commit();

    expect(data[0].name.first).toBe('Annie');
    expect(hot.getDataAtCell(0, 0)).toBe('Annie');
    expect(afterChange).toHaveBeenCalledWith([[0, accessor, 'Ann', 'Annie']], 'pendingChanges.commit');

    hot.destroy();
  });

  it('commit() writes the source of a row the grid shows elsewhere (sorted order), by its physical index', () => {
    const data = [['a'], ['b'], ['c']];
    const afterChange = jest.fn();
    const hot = createGrid({ data, afterChange });

    hot.rowIndexMapper.setIndexesSequence([2, 1, 0]);
    hot.setDataAtCell(0, 0, 'x');
    afterChange.mockClear();
    hot.getPlugin('pendingChanges').commit();

    expect(data).toEqual([['a'], ['b'], ['x']]);
    expect(afterChange).toHaveBeenCalledWith([[0, 0, 'c', 'x']], 'pendingChanges.commit');

    hot.destroy();
  });

  it('commit() runs beforeCommitChanges and afterCommitChanges, and a false return cancels', () => {
    const data = [['a', 'b'], ['c', 'd']];
    const beforeCommitChanges = jest.fn(() => false);
    const afterCommitChanges = jest.fn();
    const hot = createGrid({ data, beforeCommitChanges, afterCommitChanges });
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(0, 0, 'x');

    expect(plugin.commit()).toBe(false);
    expect(data[0][0]).toBe('a');
    expect(hot.getDataAtCell(0, 0)).toBe('x');
    expect(afterCommitChanges).not.toHaveBeenCalled();
    expect(beforeCommitChanges.mock.calls[0][0].cells).toEqual([
      { physicalRow: 0, prop: 0, oldValue: 'a', newValue: 'x', valid: true },
    ]);

    hot.destroy();
  });

  it('afterCommitChanges gets the committed change set, after afterChange', () => {
    const order = [];
    const afterChange = jest.fn(() => order.push('afterChange'));
    const afterCommitChanges = jest.fn(() => order.push('afterCommitChanges'));
    const hot = createGrid({ afterChange, afterCommitChanges });

    hot.setDataAtCell(0, 0, 'x');
    order.length = 0;
    hot.getPlugin('pendingChanges').commit();

    expect(order).toEqual(['afterChange', 'afterCommitChanges']);
    expect(afterCommitChanges.mock.calls[0][0]).toEqual({
      cells: [{ physicalRow: 0, prop: 0, oldValue: 'a', newValue: 'x', valid: true }],
      insertedCells: [],
      insertedRows: [],
      removedRows: [],
      insertedColumns: [],
      removedColumns: [],
      affected: [],
    });

    hot.destroy();
  });

  it('commit() with nothing pending returns false and fires nothing', () => {
    const beforeCommitChanges = jest.fn();
    const hot = createGrid({ beforeCommitChanges });

    expect(hot.getPlugin('pendingChanges').commit()).toBe(false);
    expect(beforeCommitChanges).not.toHaveBeenCalled();

    hot.destroy();
  });

  it('discard() restores the display, leaves the source alone and fires no afterChange', () => {
    const data = [['a', 'b'], ['c', 'd']];
    const afterChange = jest.fn();
    const beforeDiscardChanges = jest.fn();
    const afterDiscardChanges = jest.fn();
    const hot = createGrid({ data, afterChange, beforeDiscardChanges, afterDiscardChanges });
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(0, 0, 'x');
    afterChange.mockClear();

    expect(plugin.discard()).toBe(true);
    expect(hot.getDataAtCell(0, 0)).toBe('a');
    expect(data[0][0]).toBe('a');
    expect(afterChange).not.toHaveBeenCalled();
    expect(beforeDiscardChanges.mock.calls[0][0].cells).toEqual([
      { physicalRow: 0, prop: 0, oldValue: 'a', newValue: 'x', valid: true },
    ]);
    expect(afterDiscardChanges).toHaveBeenCalledTimes(1);
    expect(afterDiscardChanges.mock.calls[0][0].cells.length).toBe(1);

    hot.destroy();
  });

  it('beforeDiscardChanges returning false keeps the changes', () => {
    const afterDiscardChanges = jest.fn();
    const hot = createGrid({ beforeDiscardChanges: () => false, afterDiscardChanges });
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(0, 0, 'x');

    expect(plugin.discard()).toBe(false);
    expect(hot.getDataAtCell(0, 0)).toBe('x');
    expect(afterDiscardChanges).not.toHaveBeenCalled();

    hot.destroy();
  });

  it('discard() with nothing pending returns false and fires nothing', () => {
    const beforeDiscardChanges = jest.fn();
    const hot = createGrid({ beforeDiscardChanges });

    expect(hot.getPlugin('pendingChanges').discard()).toBe(false);
    expect(beforeDiscardChanges).not.toHaveBeenCalled();

    hot.destroy();
  });

  it('with autoStart, a new session opens right after commit', () => {
    const data = [['a', 'b'], ['c', 'd']];
    const hot = createGrid({ data });
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(0, 0, 'x');
    plugin.commit();
    hot.setDataAtCell(0, 1, 'y');

    expect(plugin.isActive()).toBe(true);
    expect(data[0][1]).toBe('b');
    expect(hot.getDataAtCell(0, 1)).toBe('y');

    hot.destroy();
  });

  it('without autoStart, start() opens a session and commit() closes it', () => {
    const data = [['a', 'b'], ['c', 'd']];
    const hot = createGrid({ data, pendingChanges: { autoStart: false } });
    const plugin = hot.getPlugin('pendingChanges');

    expect(plugin.isActive()).toBe(false);

    plugin.start();

    expect(plugin.isActive()).toBe(true);

    hot.setDataAtCell(0, 0, 'x');

    expect(data[0][0]).toBe('a');

    plugin.commit();

    expect(plugin.isActive()).toBe(false);
    expect(data[0][0]).toBe('x');

    hot.setDataAtCell(0, 1, 'direct');

    expect(data[0][1]).toBe('direct');

    hot.destroy();
  });

  it('without autoStart, discard() closes the session too', () => {
    const data = [['a']];
    const hot = createGrid({ data, pendingChanges: { autoStart: false } });
    const plugin = hot.getPlugin('pendingChanges');

    plugin.start();
    hot.setDataAtCell(0, 0, 'x');
    plugin.discard();

    expect(plugin.isActive()).toBe(false);

    hot.setDataAtCell(0, 0, 'direct');

    expect(data[0][0]).toBe('direct');

    hot.destroy();
  });

  it('afterStartChanges fires again in the next session', () => {
    const afterStartChanges = jest.fn();
    const hot = createGrid({ afterStartChanges });
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(0, 0, 'x');
    plugin.commit();
    hot.setDataAtCell(0, 0, 'y');

    expect(afterStartChanges).toHaveBeenCalledTimes(2);

    hot.destroy();
  });

  it('getChanges() lists the pending cells by physical row and prop', () => {
    const hot = createGrid();
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(1, 1, 'y');
    hot.setDataAtCell(0, 0, 'x');

    expect(plugin.getChanges()).toEqual({
      cells: [
        { physicalRow: 0, prop: 0, oldValue: 'a', newValue: 'x', valid: true },
        { physicalRow: 1, prop: 1, oldValue: 'd', newValue: 'y', valid: true },
      ],
      insertedCells: [],
      insertedRows: [],
      removedRows: [],
      insertedColumns: [],
      removedColumns: [],
      affected: [],
    });

    hot.destroy();
  });
});
