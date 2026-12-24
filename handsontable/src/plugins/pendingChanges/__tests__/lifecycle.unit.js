import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(PendingChanges);

describe('PendingChanges lifecycle', () => {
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

  it('is off by default', () => {
    const hot = track(new Handsontable(container, { data: [['a']], licenseKey: TEST_LICENSE_KEY }));

    expect(hot.getPlugin('pendingChanges').enabled).toBe(false);
    expect(hot._getValueOverlay()).toBeNull();

    hot.destroy();
  });

  it('registers the overlay when enabled and removes it when disabled', () => {
    const hot = track(new Handsontable(container, {
      data: [['a']],
      pendingChanges: true,
      licenseKey: TEST_LICENSE_KEY,
    }));

    expect(hot._getValueOverlay()).not.toBeNull();

    hot.updateSettings({ pendingChanges: false });

    expect(hot._getValueOverlay()).toBeNull();

    hot.destroy();
  });

  it('reads the object settings with defaults', () => {
    const hot = track(new Handsontable(container, {
      data: [['a']],
      pendingChanges: { autoStart: false },
      licenseKey: TEST_LICENSE_KEY,
    }));
    const plugin = hot.getPlugin('pendingChanges');

    expect(plugin.getSetting('autoStart')).toBe(false);
    expect(plugin.getSetting('removed')).toBe('strike');
    expect(plugin.getSetting('blockCommitOnInvalid')).toBe(true);

    hot.destroy();
  });

  it('discards the pending values when disabled, and the source keeps its data', () => {
    const data = [['a']];
    const hot = track(new Handsontable(container, { data, pendingChanges: true, licenseKey: TEST_LICENSE_KEY }));

    hot.setDataAtCell(0, 0, 'x');
    hot.updateSettings({ pendingChanges: false });

    expect(hot.getDataAtCell(0, 0)).toBe('a');
    expect(data[0][0]).toBe('a');

    hot.destroy();
  });

  it('drops the pending values on loadData and opens a new session', () => {
    const afterChange = jest.fn();
    const loaded = [['b']];
    const hot = track(new Handsontable(container, {
      data: [['a']],
      pendingChanges: true,
      afterChange,
      licenseKey: TEST_LICENSE_KEY,
    }));

    hot.setDataAtCell(0, 0, 'x');
    hot.loadData(loaded);
    afterChange.mockClear();
    hot.setDataAtCell(0, 0, 'y');

    // A session is open again, so the new edit is pending: the loaded array keeps its value.
    expect(hot.getDataAtCell(0, 0)).toBe('y');
    expect(afterChange).not.toHaveBeenCalled();
    expect(loaded).toEqual([['b']]);

    hot.destroy();
  });

  describe('disabled with inserted and marked rows and columns', () => {
    const elements = [];

    // After the suite's own `afterEach`, which destroys the grids.
    afterEach(() => {
      elements.forEach(element => element.remove());
      elements.length = 0;
    });

    function createStructureGrid(data, settings = {}) {
      const element = document.createElement('div');

      document.body.appendChild(element);
      elements.push(element);

      return track(new Handsontable(element, {
        data, pendingChanges: true, licenseKey: TEST_LICENSE_KEY, ...settings,
      }));
    }

    it('removes the inserted rows and columns, unmarks the rest, fires no discard hook, and warns once', () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
      const data = [['a', 'b'], ['c', 'd']];
      const discardHooks = jest.fn();
      const hot = createStructureGrid(data, {
        beforeDiscardChanges: discardHooks,
        afterDiscardChanges: discardHooks,
      });

      hot.alter('insert_row_above', 1, 1);
      hot.setDataAtCell(1, 0, 'typed');
      hot.alter('insert_col_start', 0, 1);
      hot.alter('remove_row', 0, 1);
      hot.setDataAtCell(2, 1, 'C');
      hot.updateSettings({ pendingChanges: false });

      expect(data).toEqual([['a', 'b'], ['c', 'd']]);
      expect(hot.getData()).toEqual([['a', 'b'], ['c', 'd']]);
      expect(hot.getCellMeta(0, 0).readOnly).toBe(false);
      expect(discardHooks).not.toHaveBeenCalled();
      expect(warn.mock.calls.filter(args => /disabled with pending changes/.test(args.join(' ')))).toHaveLength(1);

      // A removal after it is a real one.
      hot.alter('remove_row', 0, 1);

      expect(data).toEqual([['c', 'd']]);
      warn.mockRestore();
      hot.destroy();
    });

    it('leaves the data as it is when the grid is destroyed', () => {
      const data = [['a'], ['b']];
      const hot = createStructureGrid(data);

      hot.alter('insert_row_above', 0, 1);

      expect(() => hot.destroy()).not.toThrow();
      expect(data).toEqual([[null], ['a'], ['b']]);
    });
  });
});
