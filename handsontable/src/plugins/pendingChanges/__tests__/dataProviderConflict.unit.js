import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(PendingChanges);

/**
 * A `dataProvider` setting. The conflict reads the setting, so the DataProvider plugin itself stays
 * unregistered here and nothing is fetched.
 */
const DATA_PROVIDER = { rowId: 'id' };
const WARNING = 'The `pendingChanges` plugin cannot be used with the `dataProvider` option.';

// A data provider sends every change to the server when it is made and loads rows through `fetchRows`, which
// ends a session. So the two never run together.
describe('PendingChanges and dataProvider', () => {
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

  it('stays off, with a warning, on a grid created with `dataProvider`', () => {
    const hot = track(new Handsontable(container, {
      data: [['a']],
      pendingChanges: true,
      dataProvider: DATA_PROVIDER,
      licenseKey: TEST_LICENSE_KEY,
    }));

    expect(hot.getPlugin('pendingChanges').enabled).toBe(false);
    expect(hot._getValueOverlay()).toBeNull();
    // A block at init rewrites the option (`base/AGENTS.md`, "Hard conflicts").
    expect(hot.getSettings().pendingChanges).toBe(false);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(WARNING));

    hot.destroy();
  });

  it('writes an edit straight to the data source on such a grid', () => {
    const afterChange = jest.fn();
    const data = [['a']];
    const hot = track(new Handsontable(container, {
      data,
      pendingChanges: true,
      dataProvider: DATA_PROVIDER,
      afterChange,
      licenseKey: TEST_LICENSE_KEY,
    }));

    afterChange.mockClear();
    hot.setDataAtCell(0, 0, 'b');

    expect(data[0][0]).toBe('b');
    expect(afterChange).toHaveBeenCalledTimes(1);

    hot.destroy();
  });

  it('stays off, with a warning, when the option is turned on later on a grid with `dataProvider`', () => {
    const data = [['a']];
    const hot = track(new Handsontable(container, {
      data, dataProvider: DATA_PROVIDER, licenseKey: TEST_LICENSE_KEY,
    }));

    hot.updateSettings({ pendingChanges: true });

    expect(hot.getPlugin('pendingChanges').enabled).toBe(false);
    expect(hot._getValueOverlay()).toBeNull();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(WARNING));

    hot.setDataAtCell(0, 0, 'b');

    expect(data[0][0]).toBe('b');

    hot.destroy();
  });

  it('is switched off, and drops the pending changes, when `dataProvider` is set later', () => {
    const data = [['a']];
    const hot = track(new Handsontable(container, { data, pendingChanges: true, licenseKey: TEST_LICENSE_KEY }));

    hot.setDataAtCell(0, 0, 'b');
    hot.updateSettings({ dataProvider: DATA_PROVIDER });

    expect(hot.getPlugin('pendingChanges').enabled).toBe(false);
    expect(hot._getValueOverlay()).toBeNull();
    expect(data[0][0]).toBe('a');
    expect(hot.getDataAtCell(0, 0)).toBe('a');
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(WARNING));

    hot.destroy();
  });

  it('is enabled again by an update that turns the option on once `dataProvider` is gone', () => {
    const hot = track(new Handsontable(container, {
      data: [['a']], pendingChanges: true, licenseKey: TEST_LICENSE_KEY,
    }));

    hot.updateSettings({ dataProvider: DATA_PROVIDER });
    hot.updateSettings({ dataProvider: undefined, pendingChanges: true });

    expect(hot.getPlugin('pendingChanges').enabled).toBe(true);

    hot.setDataAtCell(0, 0, 'b');

    expect(hot.getPlugin('pendingChanges').hasChanges()).toBe(true);

    hot.destroy();
  });
});
