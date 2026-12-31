import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(PendingChanges);

describe('PendingChanges and updateSettings', () => {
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

  it('keeps a pending edit when the same option is sent again (a wrapper re-render)', () => {
    const data = [['a', 'b'], ['c', 'd']];
    const hot = createGrid({ data });
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(0, 0, 'x');
    hot.updateSettings({ pendingChanges: true });

    expect(plugin.hasChanges()).toBe(true);
    expect(plugin.isActive()).toBe(true);
    expect(hot.getDataAtCell(0, 0)).toBe('x');
    expect(data[0][0]).toBe('a');

    hot.destroy();
  });

  it('keeps a pending edit when autoStart turns off, commits it, and then closes the session', () => {
    const data = [['a', 'b'], ['c', 'd']];
    const afterChange = jest.fn();
    const hot = createGrid({ data, afterChange });
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(0, 0, 'x');
    hot.updateSettings({ pendingChanges: { autoStart: false } });

    expect(plugin.hasChanges()).toBe(true);
    expect(plugin.isActive()).toBe(true);
    expect(hot.getDataAtCell(0, 0)).toBe('x');

    // The session stays open until it is committed: a further edit is pending too.
    hot.setDataAtCell(0, 1, 'y');

    expect(data[0][1]).toBe('b');

    afterChange.mockClear();

    expect(plugin.commit()).toBe(true);
    expect(data).toEqual([['x', 'y'], ['c', 'd']]);
    expect(afterChange).toHaveBeenCalledWith([[0, 0, 'a', 'x'], [0, 1, 'b', 'y']], 'pendingChanges.commit');
    expect(plugin.isActive()).toBe(false);

    hot.setDataAtCell(1, 0, 'direct');

    expect(data[1][0]).toBe('direct');

    hot.destroy();
  });

  it('closes the session when autoStart turns off with nothing pending', () => {
    const data = [['a']];
    const hot = createGrid({ data });
    const plugin = hot.getPlugin('pendingChanges');

    hot.updateSettings({ pendingChanges: { autoStart: false } });

    expect(plugin.isActive()).toBe(false);

    hot.setDataAtCell(0, 0, 'direct');

    expect(data[0][0]).toBe('direct');

    hot.destroy();
  });

  it('keeps a session opened with start() when the option is sent again', () => {
    const data = [['a']];
    const hot = createGrid({ data, pendingChanges: { autoStart: false } });
    const plugin = hot.getPlugin('pendingChanges');

    plugin.start();
    hot.updateSettings({ pendingChanges: { autoStart: false } });

    expect(plugin.isActive()).toBe(true);

    hot.setDataAtCell(0, 0, 'x');

    expect(data[0][0]).toBe('a');

    hot.destroy();
  });

  it('opens a session when autoStart turns on', () => {
    const data = [['a']];
    const hot = createGrid({ data, pendingChanges: { autoStart: false } });
    const plugin = hot.getPlugin('pendingChanges');

    hot.updateSettings({ pendingChanges: { autoStart: true } });

    expect(plugin.isActive()).toBe(true);

    hot.setDataAtCell(0, 0, 'x');

    expect(data[0][0]).toBe('a');

    hot.destroy();
  });

  it('keeps a pending edit through an unrelated settings update', () => {
    const hot = createGrid();
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(0, 0, 'x');
    hot.updateSettings({ colHeaders: true });

    expect(plugin.hasChanges()).toBe(true);
    expect(hot.getDataAtCell(0, 0)).toBe('x');

    hot.destroy();
  });

  it('keeps a pending value of an accessor column on its column when columns brings new function instances', () => {
    const data = [{ a: 'a', b: 'b' }, { a: 'c', b: 'd' }];
    const accessor = key => function(row, value) {
      if (value === undefined) {
        return row[key];
      }

      row[key] = value;
    };
    const hot = createGrid({ data, columns: [{ data: accessor('a') }, { data: accessor('b') }] });
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(0, 1, 'X');
    // A framework wrapper builds the columns again on every render.
    hot.updateSettings({ columns: [{ data: accessor('a') }, { data: accessor('b') }] });

    expect(hot.getDataAtCell(0, 1)).toBe('X');
    expect(plugin.getChanges().cells).toEqual([
      expect.objectContaining({ physicalRow: 0, prop: hot.colToProp(1), oldValue: 'b', newValue: 'X' }),
    ]);

    expect(plugin.commit()).toBe(true);
    expect(data[0].b).toBe('X');
    expect(plugin.hasChanges()).toBe(false);
  });

  it('drops a pending value of an accessor column with a warning when a column is added ahead of it', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const data = [{ x: 'x', a: 'a', b: 'b' }];
    const accessor = key => function(row, value) {
      if (value === undefined) {
        return row[key];
      }

      row[key] = value;
    };
    const hot = createGrid({ data, columns: [{ data: accessor('a') }, { data: accessor('b') }] });
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(0, 1, 'B');
    hot.updateSettings({ columns: [{ data: 'x' }, { data: accessor('a') }, { data: accessor('b') }] });

    expect(plugin.getChanges().cells).toEqual([]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('removed columns that held pending changes'));

    plugin.commit();

    expect(data[0]).toEqual({ x: 'x', a: 'a', b: 'b' });
    warn.mockRestore();
  });

  it('still drops the pending edits when the plugin is turned off', () => {
    const data = [['a']];
    const hot = createGrid({ data });

    hot.setDataAtCell(0, 0, 'x');
    hot.updateSettings({ pendingChanges: false });

    expect(hot._getValueOverlay()).toBeNull();
    expect(hot.getDataAtCell(0, 0)).toBe('a');
    expect(data[0][0]).toBe('a');

    hot.destroy();
  });
});
