import Handsontable from '../../../base';
import { registerPlugin } from '../../registry';
import { SheetsBar } from '../sheetsBar';
import { isValidControlsSetting, resolveControlsSetting } from '../ui/controlsSettings';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(SheetsBar);

const BOTH_SHOWN = { addSheet: true, allSheets: true };
const BOTH_HIDDEN = { addSheet: false, allSheets: false };

describe('sheets bar controls settings', () => {
  describe('resolveControlsSetting', () => {
    it('shows both buttons for `true`', () => {
      expect(resolveControlsSetting(true)).toEqual(BOTH_SHOWN);
    });

    it('hides both buttons for `false`', () => {
      expect(resolveControlsSetting(false)).toEqual(BOTH_HIDDEN);
    });

    it('keeps an omitted key shown and hides only the keys set to `false`', () => {
      expect(resolveControlsSetting({ addSheet: false })).toEqual({ addSheet: false, allSheets: true });
      expect(resolveControlsSetting({ allSheets: false })).toEqual({ addSheet: true, allSheets: false });
      expect(resolveControlsSetting({ addSheet: true })).toEqual(BOTH_SHOWN);
      expect(resolveControlsSetting({})).toEqual(BOTH_SHOWN);
    });

    it('takes every key of a full object', () => {
      expect(resolveControlsSetting({ addSheet: false, allSheets: false })).toEqual(BOTH_HIDDEN);
    });

    it('keeps a key set to `undefined` shown', () => {
      expect(resolveControlsSetting({ addSheet: false, allSheets: undefined }))
        .toEqual({ addSheet: false, allSheets: true });
    });

    it('shows both buttons for a missing value', () => {
      expect(resolveControlsSetting(undefined)).toEqual(BOTH_SHOWN);
    });
  });

  describe('the `controls` validator', () => {
    const validators = [
      ['isValidControlsSetting', isValidControlsSetting],
      ['SheetsBar.SETTINGS_VALIDATORS.controls', SheetsBar.SETTINGS_VALIDATORS.controls],
    ];

    validators.forEach(([name, validate]) => {
      describe(name, () => {
        it('accepts a boolean', () => {
          expect(validate(true)).toBe(true);
          expect(validate(false)).toBe(true);
        });

        it('accepts an object of booleans, an empty one included', () => {
          expect(validate({ addSheet: false, allSheets: true })).toBe(true);
          expect(validate({ allSheets: false })).toBe(true);
          expect(validate({})).toBe(true);
        });

        it('accepts a key set to `undefined`, as a key left out', () => {
          expect(validate({ addSheet: undefined })).toBe(true);
          expect(validate({ addSheet: false, allSheets: undefined })).toBe(true);
        });

        it('rejects an unknown key, a non-boolean value, and a value that is not an object', () => {
          expect(validate({ add: false })).toBe(false);
          expect(validate({ addSheet: 'no' })).toBe(false);
          expect(validate({ addSheet: null })).toBe(false);
          expect(validate('addSheet')).toBe(false);
          expect(validate(null)).toBe(false);
          expect(validate([])).toBe(false);
          expect(validate(0)).toBe(false);
        });
      });
    });
  });

  describe('the plugin setting', () => {
    let hot;

    afterEach(() => {
      hot?.destroy();
      hot = null;
      document.body.innerHTML = '';
      jest.restoreAllMocks();
    });

    /**
     * Builds a grid with two sheets and the given `controls` value.
     *
     * @param {*} [controls] The `controls` setting, left out when `undefined`.
     * @returns {{ sheets: object[] }} The `sheets` array the grid got.
     */
    function createGrid(controls) {
      const container = document.createElement('div');
      const sheets = [{ name: 'Budget', data: [['a']] }, { name: 'Notes', data: [['b']] }];

      document.body.appendChild(container);
      hot = new Handsontable(container, {
        licenseKey: TEST_LICENSE_KEY,
        sheetsBar: controls === undefined ? { sheets } : { sheets, controls },
      });

      return { sheets };
    }

    /**
     * Reads which parts of the controls section are hidden.
     *
     * @returns {{ section: boolean, addSheet: boolean, allSheets: boolean }}
     */
    function hiddenParts() {
      const bar = hot.rootWrapperElement.querySelector('.ht-sheets-bar');

      return {
        section: bar.querySelector('.ht-sheets-bar__controls').hidden,
        addSheet: bar.querySelector('.ht-sheets-bar__add').hidden,
        allSheets: bar.querySelector('.ht-sheets-bar__all').hidden,
      };
    }

    /**
     * Moves the keyboard into the bar the way a Tab from the grid does, and returns what took the
     * focus.
     *
     * @returns {Element}
     */
    function tabIntoBar() {
      hot.listen();
      hot.getFocusScopeManager().activateScope('sheetsBar', 'tab_from_above');

      return document.activeElement;
    }

    it('defaults to `true` and shows both buttons', () => {
      createGrid();

      expect(hot.getPlugin('sheetsBar').getSetting('controls')).toBe(true);
      expect(hiddenParts()).toEqual({ section: false, addSheet: false, allSheets: false });
    });

    it('hides only the "+" button for `{ addSheet: false }`', () => {
      createGrid({ addSheet: false });

      expect(hiddenParts()).toEqual({ section: false, addSheet: true, allSheets: false });
    });

    it('hides only the "≡" button for `{ allSheets: false }`', () => {
      createGrid({ allSheets: false });

      expect(hiddenParts()).toEqual({ section: false, addSheet: false, allSheets: true });
    });

    it('takes a key bound to an unset value as a key left out, with no warning', () => {
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

      createGrid({ addSheet: false, allSheets: undefined });

      expect(warnSpy).not.toHaveBeenCalled();
      expect(hiddenParts()).toEqual({ section: false, addSheet: true, allSheets: false });
    });

    it('hides the whole section when the object hides both buttons, as `false` does', () => {
      createGrid({ addSheet: false, allSheets: false });

      expect(hiddenParts()).toEqual({ section: true, addSheet: true, allSheets: true });

      hot.destroy();
      createGrid(false);

      expect(hiddenParts()).toEqual({ section: true, addSheet: true, allSheets: true });
    });

    it('puts the "≡" button first in the Tab order when the "+" button is hidden', () => {
      createGrid({ addSheet: false });

      expect(tabIntoBar()).toBe(hot.rootWrapperElement.querySelector('.ht-sheets-bar__all'));
    });

    it('puts the "+" button first in the Tab order when both buttons show', () => {
      createGrid();

      expect(tabIntoBar()).toBe(hot.rootWrapperElement.querySelector('.ht-sheets-bar__add'));
    });

    it('puts the active tab first in the Tab order when both buttons are hidden', () => {
      createGrid({ addSheet: false, allSheets: false });

      expect(tabIntoBar()).toBe(hot.rootWrapperElement.querySelector('.ht-sheets-bar__tab--active'));
    });

    it('keeps `addSheet()` working through the API while the "+" button is hidden', () => {
      createGrid({ addSheet: false });

      const plugin = hot.getPlugin('sheetsBar');

      expect(plugin.addSheet('Forecast')).not.toBe(null);
      expect(plugin.getSheets().map(sheet => sheet.name)).toEqual(['Budget', 'Notes', 'Forecast']);
    });

    it('ignores an invalid value with a warning and keeps the previous one', () => {
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
      const { sheets } = createGrid({ addSheet: false });
      const plugin = hot.getPlugin('sheetsBar');

      hot.updateSettings({ sheetsBar: { sheets, controls: { add: false } } });

      expect(warnSpy).toHaveBeenCalledWith('SheetsBar Plugin: "controls" option is not valid and it will be ignored.');
      expect(plugin.getSetting('controls')).toEqual({ addSheet: false });
      expect(hiddenParts()).toEqual({ section: false, addSheet: true, allSheets: false });
    });

    it('rebuilds the bar and keeps the workbook when one key changes through `updateSettings()`', () => {
      const { sheets } = createGrid({ addSheet: false });
      const plugin = hot.getPlugin('sheetsBar');

      plugin.setActiveSheet('Notes');
      plugin.addSheet('Forecast');
      hot.updateSettings({ sheetsBar: { sheets, controls: { addSheet: true, allSheets: false } } });

      expect(hiddenParts()).toEqual({ section: false, addSheet: false, allSheets: true });
      expect(plugin.getSheets().map(sheet => sheet.name)).toEqual(['Budget', 'Notes', 'Forecast']);
      expect(plugin.getSheets().find(sheet => sheet.isActive).name).toBe('Notes');
    });

    it('keeps the bar when a wrapper sends an equal object again', () => {
      const { sheets } = createGrid({ addSheet: false });
      const before = hot.rootWrapperElement.querySelector('.ht-sheets-bar');

      hot.updateSettings({ sheetsBar: { sheets, controls: { addSheet: false } } });

      expect(hot.rootWrapperElement.querySelector('.ht-sheets-bar')).toBe(before);
    });
  });
});
