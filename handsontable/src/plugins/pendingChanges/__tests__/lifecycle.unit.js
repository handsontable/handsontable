import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(PendingChanges);

describe('PendingChanges lifecycle', () => {
  let container;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
  });

  it('is off by default', () => {
    const hot = new Handsontable(container, { data: [['a']], licenseKey: TEST_LICENSE_KEY });

    expect(hot.getPlugin('pendingChanges').enabled).toBe(false);
    expect(hot._getValueOverlay()).toBeNull();

    hot.destroy();
  });

  it('registers the overlay when enabled and removes it when disabled', () => {
    const hot = new Handsontable(container, {
      data: [['a']],
      pendingChanges: true,
      licenseKey: TEST_LICENSE_KEY,
    });

    expect(hot._getValueOverlay()).not.toBeNull();

    hot.updateSettings({ pendingChanges: false });

    expect(hot._getValueOverlay()).toBeNull();

    hot.destroy();
  });

  it('reads the object settings with defaults', () => {
    const hot = new Handsontable(container, {
      data: [['a']],
      pendingChanges: { autoStart: false },
      licenseKey: TEST_LICENSE_KEY,
    });
    const plugin = hot.getPlugin('pendingChanges');

    expect(plugin.getSetting('autoStart')).toBe(false);
    expect(plugin.getSetting('removed')).toBe('strike');
    expect(plugin.getSetting('blockCommitOnInvalid')).toBe(true);

    hot.destroy();
  });

  it('discards the pending values when disabled, and the source keeps its data', () => {
    const data = [['a']];
    const hot = new Handsontable(container, { data, pendingChanges: true, licenseKey: TEST_LICENSE_KEY });

    hot.setDataAtCell(0, 0, 'x');
    hot.updateSettings({ pendingChanges: false });

    expect(hot.getDataAtCell(0, 0)).toBe('a');
    expect(data[0][0]).toBe('a');

    hot.destroy();
  });

  it('drops the pending values on loadData and opens a new session', () => {
    const afterChange = jest.fn();
    const loaded = [['b']];
    const hot = new Handsontable(container, {
      data: [['a']],
      pendingChanges: true,
      afterChange,
      licenseKey: TEST_LICENSE_KEY,
    });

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
});
