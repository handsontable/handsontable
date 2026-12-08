import Handsontable from '../../../index';
import { SheetsBarMenus } from '../ui/menus';
import { TabStrip } from '../ui/tabStrip';
import { TabDrag } from '../ui/tabDrag';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

const LICENSE_KEY = TEST_LICENSE_KEY;

/**
 * `sheetsBar: { tabMenu: false }` leaves the tabs switching sheets only: no chevron, no sheet menu from any
 * gesture, no rename on double-click, and no reorder by drag. The API keeps working.
 */
describe('SheetsBar: `tabMenu` option', () => {
  let container;
  let hot;
  let strips;
  const renderTabStrip = TabStrip.prototype.render;

  beforeAll(() => {
    Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, value: () => {} });
  });

  afterAll(() => {
    delete Element.prototype.scrollIntoView;
  });

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    strips = [];
    jest.spyOn(TabStrip.prototype, 'render').mockImplementation(function(...args) {
      if (!strips.includes(this)) {
        strips.push(this);
      }

      return renderTabStrip.apply(this, args);
    });
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    container.remove();
    jest.restoreAllMocks();
  });

  /**
   * Builds a workbook with three sheets, the first one active.
   *
   * @param {object} [options] Extra `sheetsBar` options.
   * @returns {object} The SheetsBar plugin.
   */
  function buildWorkbook(options = {}) {
    hot = new Handsontable(container, {
      licenseKey: LICENSE_KEY,
      sheetsBar: {
        sheets: [
          { name: 'First', data: [['a']] },
          { name: 'Second', data: [['b']] },
          { name: 'Third', data: [['c']] },
        ],
        ...options,
      },
    });

    return hot.getPlugin('sheetsBar');
  }

  /**
   * Returns the tab of a sheet.
   *
   * @param {string} name The sheet name.
   * @returns {HTMLElement}
   */
  function tabOf(name) {
    return Array.from(hot.rootWrapperElement.querySelectorAll('.ht-sheets-bar__tab'))
      .find(tab => tab.textContent.includes(name));
  }

  /**
   * Returns the names of the sheets in tab order, the active one marked with a trailing `*`.
   *
   * @param {object} plugin The SheetsBar plugin.
   * @returns {string[]}
   */
  function sheetStates(plugin) {
    return plugin.getSheets().map(sheet => `${sheet.name}${sheet.isActive ? '*' : ''}`);
  }

  /**
   * Replaces the sheet menu with a spy, so a call means the menu would have opened.
   *
   * @returns {jest.SpyInstance}
   */
  function spyOnTabMenu() {
    return jest.spyOn(SheetsBarMenus.prototype, 'openTabMenu').mockImplementation(() => {});
  }

  /**
   * Dispatches a `contextmenu` event on a tab.
   *
   * @param {HTMLElement} tab The tab.
   * @param {object} [init] The mouse event init.
   * @returns {MouseEvent} The dispatched event.
   */
  function contextMenuOn(tab, init = { button: 2, buttons: 2 }) {
    const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, ...init });

    tab.dispatchEvent(event);

    return event;
  }

  describe('with `tabMenu: false`', () => {
    it('renders no chevron and advertises no popup on the active tab', () => {
      buildWorkbook({ tabMenu: false });

      const tabs = Array.from(hot.rootWrapperElement.querySelectorAll('.ht-sheets-bar__tab'));
      const active = tabOf('First');

      expect(tabs.length).toBe(3);
      expect(hot.rootWrapperElement.querySelectorAll('.ht-sheets-bar__tab-chevron').length).toBe(0);
      expect(active.getAttribute('role')).toBe('button');
      expect(active.getAttribute('aria-current')).toBe('true');
      expect(active.hasAttribute('aria-haspopup')).toBe(false);
      expect(active.hasAttribute('aria-expanded')).toBe(false);
    });

    it('keeps the popup off the tab that becomes active after a switch', () => {
      const plugin = buildWorkbook({ tabMenu: false });

      plugin.setActiveSheet('Second');

      const active = tabOf('Second');

      expect(active.getAttribute('aria-current')).toBe('true');
      expect(active.hasAttribute('aria-haspopup')).toBe(false);
      expect(active.hasAttribute('aria-expanded')).toBe(false);
      expect(tabOf('First').hasAttribute('aria-current')).toBe(false);
    });

    it('switches to the sheet of a clicked inactive tab', () => {
      const plugin = buildWorkbook({ tabMenu: false });
      const opened = spyOnTabMenu();

      tabOf('Third').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));

      expect(opened).not.toHaveBeenCalled();
      expect(sheetStates(plugin)).toEqual(['First', 'Second', 'Third*']);
    });

    it('opens no menu and switches no sheet on a right-click, and keeps the browser menu off', () => {
      const plugin = buildWorkbook({ tabMenu: false });
      const opened = spyOnTabMenu();

      const onActive = contextMenuOn(tabOf('First'));
      const onInactive = contextMenuOn(tabOf('Second'));

      expect(opened).not.toHaveBeenCalled();
      expect(onActive.defaultPrevented).toBe(true);
      expect(onInactive.defaultPrevented).toBe(true);
      expect(sheetStates(plugin)).toEqual(['First*', 'Second', 'Third']);
    });

    it('opens no menu on a keyboard-raised context menu (Shift+F10)', () => {
      const plugin = buildWorkbook({ tabMenu: false });
      const opened = spyOnTabMenu();

      tabOf('First').focus();

      const event = contextMenuOn(tabOf('First'), { button: 0, buttons: 0 });

      expect(opened).not.toHaveBeenCalled();
      expect(event.defaultPrevented).toBe(true);
      expect(sheetStates(plugin)).toEqual(['First*', 'Second', 'Third']);
    });

    it('opens no menu when the focused active tab is activated, and switches on an inactive one', () => {
      const plugin = buildWorkbook({ tabMenu: false });
      const opened = spyOnTabMenu();
      const strip = strips[strips.length - 1];

      tabOf('First').focus();

      expect(strip.activateFocusedTab()).toBe(true);
      expect(opened).not.toHaveBeenCalled();
      expect(sheetStates(plugin)).toEqual(['First*', 'Second', 'Third']);

      tabOf('Second').focus();
      strip.activateFocusedTab();

      expect(opened).not.toHaveBeenCalled();
      expect(sheetStates(plugin)).toEqual(['First', 'Second*', 'Third']);
    });

    it('starts no rename on a double-click', () => {
      const plugin = buildWorkbook({ tabMenu: false });

      tabOf('First').dispatchEvent(new MouseEvent('dblclick', { bubbles: true, detail: 2 }));

      expect(tabOf('First').querySelectorAll('input').length).toBe(0);
      expect(tabOf('First').getAttribute('role')).toBe('button');
      expect(sheetStates(plugin)).toEqual(['First*', 'Second', 'Third']);
    });

    it('starts no drag on a primary-button press', () => {
      buildWorkbook({ tabMenu: false });

      const start = jest.spyOn(TabDrag.prototype, 'start');

      tabOf('Second').dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 }));

      expect(start).not.toHaveBeenCalled();
    });

    it('keeps the API that renames and moves sheets working', () => {
      const plugin = buildWorkbook({ tabMenu: false });
      const [first, second] = plugin.getSheets();

      plugin.renameSheet(second.id, 'Renamed');
      plugin.moveSheetToIndex(first.id, 2);

      expect(sheetStates(plugin)).toEqual(['Renamed', 'Third', 'First*']);
      expect(hot.rootWrapperElement.querySelectorAll('.ht-sheets-bar__tab-chevron').length).toBe(0);
    });
  });

  describe('with `tabMenu` omitted', () => {
    it('renders a chevron on every tab and advertises the popup on the active tab', () => {
      const plugin = buildWorkbook();
      const active = tabOf('First');

      expect(plugin.getSetting('tabMenu')).toBe(true);
      expect(hot.rootWrapperElement.querySelectorAll('.ht-sheets-bar__tab-chevron').length).toBe(3);
      expect(active.getAttribute('aria-haspopup')).toBe('menu');
      expect(active.getAttribute('aria-expanded')).toBe('false');
    });

    it('opens the menu on a right-click and starts a rename on a double-click', () => {
      buildWorkbook();

      const opened = spyOnTabMenu();

      contextMenuOn(tabOf('First'));
      tabOf('First').dispatchEvent(new MouseEvent('dblclick', { bubbles: true, detail: 2 }));

      expect(opened).toHaveBeenCalledTimes(1);
      expect(tabOf('First').querySelectorAll('input').length).toBe(1);
    });
  });

  describe('a live change through `updateSettings()`', () => {
    it('turns the tab menu off and back on', () => {
      const plugin = buildWorkbook();
      const settings = hot.getSettings().sheetsBar;
      const opened = spyOnTabMenu();

      hot.updateSettings({ sheetsBar: { ...settings, tabMenu: false } });

      expect(hot.rootWrapperElement.querySelectorAll('.ht-sheets-bar__tab-chevron').length).toBe(0);
      expect(tabOf('First').hasAttribute('aria-haspopup')).toBe(false);

      contextMenuOn(tabOf('First'));

      expect(opened).not.toHaveBeenCalled();

      hot.updateSettings({ sheetsBar: { ...settings, tabMenu: true } });

      expect(hot.rootWrapperElement.querySelectorAll('.ht-sheets-bar__tab-chevron').length).toBe(3);
      expect(tabOf('First').getAttribute('aria-haspopup')).toBe('menu');

      contextMenuOn(tabOf('First'));

      expect(opened).toHaveBeenCalledTimes(1);
      expect(plugin.getSheets().map(sheet => sheet.name)).toEqual(['First', 'Second', 'Third']);
    });
  });

  describe('validation', () => {
    it('warns about a value that is not a boolean and keeps the default', () => {
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
      const plugin = buildWorkbook({ tabMenu: 'no' });

      const warnings = warnSpy.mock.calls.map(args => String(args[0]));

      expect(warnings.some(message => message.includes('"tabMenu" option is not valid'))).toBe(true);
      expect(plugin.getSetting('tabMenu')).toBe(true);
      expect(hot.rootWrapperElement.querySelectorAll('.ht-sheets-bar__tab-chevron').length).toBe(3);
    });
  });

  describe('a per-sheet `tabMenu`', () => {
    /**
     * Returns the tab of a sheet, by its id.
     *
     * @param {number} id The sheet id.
     * @returns {HTMLElement}
     */
    function tabById(id) {
      return hot.rootWrapperElement.querySelector(`.ht-sheets-bar__tab[data-sheet-id="${id}"]`);
    }

    /**
     * Returns the names of the sheets whose tab has a chevron, in tab order.
     *
     * @param {object} plugin The SheetsBar plugin.
     * @returns {string[]}
     */
    function namesWithChevron(plugin) {
      return plugin.getSheets()
        .filter(sheet => tabById(sheet.id).querySelector('.ht-sheets-bar__tab-chevron') !== null)
        .map(sheet => sheet.name);
    }

    /**
     * Builds a workbook whose second sheet declares its own `tabMenu`.
     *
     * @param {boolean} ownValue The second sheet's `tabMenu`.
     * @param {object} [options] Extra `sheetsBar` options.
     * @returns {object} The SheetsBar plugin.
     */
    function buildWithOwnValue(ownValue, options = {}) {
      return buildWorkbook({
        sheets: [
          { name: 'First', data: [['a']] },
          { name: 'Second', data: [['b']], tabMenu: ownValue },
          { name: 'Third', data: [['c']] },
        ],
        ...options,
      });
    }

    it('turns the gestures off on that tab only when the grid keeps the menu on', () => {
      const plugin = buildWithOwnValue(false);
      const opened = spyOnTabMenu();
      const start = jest.spyOn(TabDrag.prototype, 'start').mockImplementation(() => {});

      expect(namesWithChevron(plugin)).toEqual(['First', 'Third']);

      const onLocked = contextMenuOn(tabOf('Second'));

      expect(onLocked.defaultPrevented).toBe(true);
      expect(opened).not.toHaveBeenCalled();
      expect(sheetStates(plugin)).toEqual(['First*', 'Second', 'Third']);

      tabOf('Second').dispatchEvent(new MouseEvent('dblclick', { bubbles: true, detail: 2 }));
      tabOf('Second').dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 }));

      expect(tabOf('Second').querySelectorAll('input').length).toBe(0);
      expect(start).not.toHaveBeenCalled();

      tabOf('Third').dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 }));

      expect(start).toHaveBeenCalledTimes(1);

      contextMenuOn(tabOf('Third'));

      expect(opened).toHaveBeenCalledTimes(1);
      expect(sheetStates(plugin)).toEqual(['First', 'Second', 'Third*']);

      tabOf('First').dispatchEvent(new MouseEvent('dblclick', { bubbles: true, detail: 2 }));

      expect(tabOf('First').querySelectorAll('input').length).toBe(1);
    });

    it('turns the gestures on for that tab only when the grid turns the menu off, the others follow the grid', () => {
      const plugin = buildWithOwnValue(true, { tabMenu: false });
      const opened = spyOnTabMenu();

      expect(namesWithChevron(plugin)).toEqual(['Second']);

      contextMenuOn(tabOf('Third'));

      expect(opened).not.toHaveBeenCalled();
      expect(sheetStates(plugin)).toEqual(['First*', 'Second', 'Third']);

      contextMenuOn(tabOf('Second'));

      expect(opened).toHaveBeenCalledTimes(1);
      expect(sheetStates(plugin)).toEqual(['First', 'Second*', 'Third']);

      tabOf('Second').dispatchEvent(new MouseEvent('dblclick', { bubbles: true, detail: 2 }));

      expect(tabOf('Second').querySelectorAll('input').length).toBe(1);
    });

    it('advertises the popup only on an active tab that offers the menu, across switches', () => {
      const plugin = buildWithOwnValue(false);

      expect(tabOf('First').getAttribute('aria-haspopup')).toBe('menu');

      plugin.setActiveSheet('Second');

      expect(tabOf('Second').getAttribute('aria-current')).toBe('true');
      expect(tabOf('Second').hasAttribute('aria-haspopup')).toBe(false);
      expect(tabOf('Second').hasAttribute('aria-expanded')).toBe(false);
      expect(tabOf('First').hasAttribute('aria-haspopup')).toBe(false);

      plugin.setActiveSheet('Third');

      expect(tabOf('Third').getAttribute('aria-haspopup')).toBe('menu');
      expect(tabOf('Third').getAttribute('aria-expanded')).toBe('false');
      expect(tabOf('Second').hasAttribute('aria-current')).toBe(false);
      expect(tabOf('Second').hasAttribute('aria-haspopup')).toBe(false);
    });

    it('refuses a `sheets` value whose entry has a `tabMenu` that is not a boolean, with a warning', () => {
      const plugin = buildWorkbook();
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

      hot.updateSettings({ sheetsBar: { sheets: [{ name: 'Other', data: [['x']], tabMenu: 'no' }] } });

      expect(warn).toHaveBeenCalledWith(expect.stringContaining('"sheets" option is not valid'));
      expect(sheetStates(plugin)).toEqual(['First*', 'Second', 'Third']);
      expect(namesWithChevron(plugin)).toEqual(['First', 'Second', 'Third']);
    });

    it('applies a changed entry flag in a re-sent copy of `sheets` and keeps the workbook', () => {
      const plugin = buildWorkbook();
      const sheets = hot.getSettings().sheetsBar.sheets;
      const ids = plugin.getSheets().map(sheet => sheet.id);

      plugin.setActiveSheet('Third');
      hot.setDataAtCell(0, 0, 'edited');

      const lockedSecond = sheets.map((entry, index) => (index === 1 ? { ...entry, tabMenu: false } : { ...entry }));

      hot.updateSettings({ sheetsBar: { sheets: lockedSecond } });

      expect(namesWithChevron(plugin)).toEqual(['First', 'Third']);
      expect(plugin.getSheets().map(sheet => sheet.id)).toEqual(ids);
      expect(sheetStates(plugin)).toEqual(['First', 'Second', 'Third*']);
      expect(hot.getDataAtCell(0, 0)).toBe('edited');

      hot.updateSettings({ sheetsBar: { sheets: sheets.map(entry => ({ ...entry })) } });

      expect(namesWithChevron(plugin)).toEqual(['First', 'Second', 'Third']);
      expect(plugin.getSheets().map(sheet => sheet.id)).toEqual(ids);
      expect(sheetStates(plugin)).toEqual(['First', 'Second', 'Third*']);
    });

    it('copies the own value into a duplicate of a locked sheet and leaves it out for an unlocked one', () => {
      const plugin = buildWithOwnValue(false);
      const sheets = hot.getSettings().sheetsBar.sheets;
      const [first, second] = plugin.getSheets();

      const lockedCopy = plugin.duplicateSheet(second.id);
      const lockedEntry = sheets[sheets.length - 1];

      expect(lockedEntry.name).toBe(lockedCopy.name);
      expect(lockedEntry.tabMenu).toBe(false);
      expect(tabById(lockedCopy.id).querySelector('.ht-sheets-bar__tab-chevron')).toBe(null);

      const unlockedCopy = plugin.duplicateSheet(first.id);
      const unlockedEntry = sheets[sheets.length - 1];

      expect(unlockedEntry.name).toBe(unlockedCopy.name);
      expect('tabMenu' in unlockedEntry).toBe(false);
      expect(tabById(unlockedCopy.id).querySelector('.ht-sheets-bar__tab-chevron')).not.toBe(null);
    });

    it('keeps the bar\'s elements when the same `sheets` array is sent again after the bar added entries', () => {
      const plugin = buildWithOwnValue(false);
      const settings = hot.getSettings().sheetsBar;
      const bar = hot.rootWrapperElement.querySelector('.ht-sheets-bar');

      const added = plugin.addSheet();

      plugin.duplicateSheet(plugin.getSheets()[1].id);
      hot.updateSettings({ sheetsBar: { ...settings, sheets: settings.sheets } });

      expect(hot.rootWrapperElement.querySelector('.ht-sheets-bar')).toBe(bar);
      expect(namesWithChevron(plugin)).toEqual(['First', 'Third', added.name]);
    });

    it('repaints the chevron of a sheet whose `tabMenu` changed in place before a write of the bar', () => {
      const plugin = buildWithOwnValue(true);
      const sheets = hot.getSettings().sheetsBar.sheets;
      const [first, second, third] = plugin.getSheets();
      const opened = spyOnTabMenu();

      sheets[1].tabMenu = false;
      plugin.renameSheet(third.id, 'Renamed');
      hot.updateSettings({ sheetsBar: { sheets } });

      expect(namesWithChevron(plugin)).toEqual(['First', 'Renamed']);

      sheets[1].tabMenu = true;
      plugin.setActiveSheet(second.id);
      hot.updateSettings({ sheetsBar: { sheets } });

      expect(namesWithChevron(plugin)).toEqual(['First', 'Second', 'Renamed']);
      expect(tabById(second.id).getAttribute('aria-haspopup')).toBe('menu');

      contextMenuOn(tabById(second.id));

      expect(opened).toHaveBeenCalledTimes(1);
      expect(tabById(first.id).querySelector('.ht-sheets-bar__tab-chevron')).not.toBe(null);
    });

    it('keeps `renameSheet()` working on a locked sheet', () => {
      const plugin = buildWithOwnValue(false);
      const second = plugin.getSheets()[1];

      expect(plugin.renameSheet(second.id, 'Renamed')).toBe(true);
      expect(sheetStates(plugin)).toEqual(['First*', 'Renamed', 'Third']);
      expect(tabById(second.id).textContent).toContain('Renamed');
      expect(tabById(second.id).querySelector('.ht-sheets-bar__tab-chevron')).toBe(null);
    });
  });
});
