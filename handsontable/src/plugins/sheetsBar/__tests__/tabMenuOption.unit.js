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
});
