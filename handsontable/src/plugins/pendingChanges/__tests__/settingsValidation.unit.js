import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(PendingChanges);

describe('PendingChanges settings', () => {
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

  function createGrid(pendingChanges) {
    const grid = new Handsontable(container, {
      data: [['a', 'b']],
      pendingChanges,
      licenseKey: TEST_LICENSE_KEY,
    });

    grids.push(grid);

    return grid;
  }

  it('defaults showPrevious to false', () => {
    const hot = createGrid(true);

    expect(hot.getPlugin('pendingChanges').getSetting('showPrevious')).toBe(false);
  });

  it('defaults showImpact to false', () => {
    const hot = createGrid(true);

    expect(hot.getPlugin('pendingChanges').getSetting('showImpact')).toBe(false);
  });

  it('reads showImpact from the object option', () => {
    const hot = createGrid({ showImpact: true });

    expect(hot.getPlugin('pendingChanges').getSetting('showImpact')).toBe(true);
  });

  it('defaults reapplyViewOnCommit to true', () => {
    const hot = createGrid(true);

    expect(hot.getPlugin('pendingChanges').getSetting('reapplyViewOnCommit')).toBe(true);
  });

  it('reads reapplyViewOnCommit from the object option', () => {
    const hot = createGrid({ reapplyViewOnCommit: false });

    expect(hot.getPlugin('pendingChanges').getSetting('reapplyViewOnCommit')).toBe(false);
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
    ['reapplyViewOnCommit', 'no'],
    ['showImpact', 'yes'],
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

  describe('on update (an object merges into the previous one)', () => {
    it('keeps the value of a key the update leaves out', () => {
      const hot = createGrid({ showPrevious: true, autoStart: false });
      const plugin = hot.getPlugin('pendingChanges');

      hot.updateSettings({ pendingChanges: { blockCommitOnInvalid: false } });

      expect(plugin.getSetting('showPrevious')).toBe(true);
      expect(plugin.getSetting('autoStart')).toBe(false);
      expect(plugin.getSetting('blockCommitOnInvalid')).toBe(false);
    });

    it('warns about a showImpact that is not a boolean and keeps the previous value', () => {
      const hot = createGrid({ showImpact: true });
      const plugin = hot.getPlugin('pendingChanges');
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

      hot.updateSettings({ pendingChanges: { showImpact: 'yes' } });

      expect(warn).toHaveBeenCalledWith(expect.stringContaining('"showImpact" option is not valid'));
      expect(plugin.getSetting('showImpact')).toBe(true);

      warn.mockRestore();
    });

    it('warns about an invalid value and keeps the previous one', () => {
      const hot = createGrid({ showPrevious: true });
      const plugin = hot.getPlugin('pendingChanges');
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

      hot.updateSettings({ pendingChanges: { showPrevious: 'no' } });

      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('"showPrevious" option is not valid'));
      expect(plugin.getSetting('showPrevious')).toBe(true);

      warn.mockRestore();
    });

    it('resets every key to its default on pendingChanges: true', () => {
      const hot = createGrid({ showPrevious: true, autoStart: false, blockCommitOnInvalid: false, showImpact: true });
      const plugin = hot.getPlugin('pendingChanges');

      hot.updateSettings({ pendingChanges: true });

      expect(plugin.getSetting('showImpact')).toBe(false);
      expect(plugin.getSetting('showPrevious')).toBe(false);
      expect(plugin.getSetting('autoStart')).toBe(true);
      expect(plugin.getSetting('blockCommitOnInvalid')).toBe(true);
    });

    it.each(['showPrevious', 'autoStart', 'removed', 'blockCommitOnInvalid', 'reapplyViewOnCommit', 'showImpact'])(
      'takes an undefined %s as its default, without a warning (a wrapper prop left unset)', (key) => {
        const changed = {
          showPrevious: true,
          autoStart: false,
          removed: 'hide',
          blockCommitOnInvalid: false,
          reapplyViewOnCommit: false,
          showImpact: true,
        };
        const hot = createGrid(changed);
        const plugin = hot.getPlugin('pendingChanges');
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

        // A wrapper sends the option again on every render.
        hot.updateSettings({ pendingChanges: { ...changed, [key]: undefined } });
        hot.updateSettings({ pendingChanges: { ...changed, [key]: undefined } });

        expect(warn).not.toHaveBeenCalled();
        expect(plugin.getSetting(key)).toBe(PendingChanges.DEFAULT_SETTINGS[key]);

        warn.mockRestore();
      });

    it('takes an undefined key as its default at init too', () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
      const hot = createGrid({ showPrevious: undefined });

      expect(warn).not.toHaveBeenCalled();
      expect(hot.getPlugin('pendingChanges').getSetting('showPrevious')).toBe(false);

      warn.mockRestore();
    });
  });
});
