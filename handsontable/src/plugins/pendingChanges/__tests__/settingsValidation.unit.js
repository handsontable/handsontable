import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(PendingChanges);

describe('PendingChanges settings', () => {
  let container;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
  });

  function createGrid(pendingChanges) {
    return new Handsontable(container, {
      data: [['a', 'b']],
      pendingChanges,
      licenseKey: TEST_LICENSE_KEY,
    });
  }

  it('defaults showPrevious to false', () => {
    const hot = createGrid(true);

    expect(hot.getPlugin('pendingChanges').getSetting('showPrevious')).toBe(false);
  });

  it('reads showPrevious from the object option', () => {
    const hot = createGrid({ showPrevious: true });

    expect(hot.getPlugin('pendingChanges').getSetting('showPrevious')).toBe(true);
  });

  it.each([
    ['showPrevious', 'yes'],
    ['autoStart', 1],
    ['removed', 'fade'],
    ['blockCommitOnInvalid', null],
  ])('warns about an invalid %s and keeps the default', (key, value) => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const hot = createGrid({ [key]: value });

    expect(warn).toHaveBeenCalledWith(expect.stringContaining(`"${key}" option is not valid`));
    expect(hot.getPlugin('pendingChanges').getSetting(key)).toBe(PendingChanges.DEFAULT_SETTINGS[key]);

    warn.mockRestore();
  });

  it('keeps the pending values when showPrevious changes', () => {
    const hot = createGrid(true);
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(0, 0, 'x');
    hot.updateSettings({ pendingChanges: { showPrevious: true } });

    expect(plugin.hasChanges()).toBe(true);
    expect(plugin.getSetting('showPrevious')).toBe(true);
  });
});
