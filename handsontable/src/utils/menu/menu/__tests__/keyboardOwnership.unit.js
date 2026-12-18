import Handsontable from 'handsontable/base';
import { AutoColumnSize, ContextMenu, registerPlugin } from 'handsontable/plugins';
import { Menu } from 'handsontable/utils/menu/menu';
import { TEST_LICENSE_KEY } from '../../../../../test/helpers/licenseKey';

registerPlugin(AutoColumnSize);
registerPlugin(ContextMenu);

/**
 * The menu runs its keys in the host grid's shortcut manager: the context it switches to, the one it gives back,
 * and the keys it lets through to the page.
 */
describe('Menu: the keys it takes from the host grid and gives back', () => {
  let container;
  let hot;

  /**
   * Builds a grid with the context menu enabled.
   *
   * @param {object} [settings] Extra settings.
   * @returns {object} The Handsontable instance.
   */
  function createGrid(settings = {}) {
    hot = new Handsontable(container, {
      licenseKey: TEST_LICENSE_KEY,
      data: [['A1', 'B1'], ['A2', 'B2']],
      contextMenu: true,
      ...settings,
    });

    return hot;
  }

  /**
   * Opens the context menu.
   *
   * @returns {Menu} The opened menu.
   */
  function openContextMenu() {
    hot.selectCell(0, 0);
    hot.getPlugin('contextMenu').open({ top: 0, left: 0 });

    return hot.getPlugin('contextMenu').menu;
  }

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    if (hot) {
      hot.destroy();
      hot = null;
    }

    container.remove();
  });

  it('should give the host grid its context back when the open fails partway through', () => {
    createGrid();
    hot.selectCell(0, 0);
    hot.listen();

    const menu = new Menu(hot, {
      sections: () => [{
        key: 'broken',
        title: 'Broken',
        render() {
          throw new Error('section failed');
        },
      }],
    });

    menu.setMenuItems([{ key: 'one', name: 'One' }]);

    expect(() => menu.open()).toThrowError('section failed');
    expect(menu.isOpened()).toBe(false);
    expect(hot.getShortcutManager().getActiveContextName()).toBe('grid');

    menu.destroy();
  });

  it('should not hand the host grid back its context when another menu whose name starts the same holds the keys',
    () => {
      // No focus scope is active, so the close can only give the context back.
      createGrid();

      const manager = hot.getShortcutManager();
      // A menu with no owner: nothing moves the focus or the context when it closes.
      const menu = new Menu(hot);

      menu.setMenuItems([{ key: 'one', name: 'One' }]);
      menu.open();

      const otherContextName = `${menu.shortcutsContextName}0`;

      manager.addContext(otherContextName);
      manager.setActiveContextName(otherContextName);
      menu.close();

      expect(manager.getActiveContextName()).toBe(otherContextName);

      menu.destroy();
    });

  it('should let Enter reach the page\'s own `window` keydown listeners', () => {
    createGrid();

    const menu = openContextMenu();
    const seen = [];
    const onKeyDown = event => seen.push(event.key);

    window.addEventListener('keydown', onKeyDown);
    menu.getNavigator().toFirstItem();
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Enter', code: 'Enter', bubbles: true, cancelable: true,
    }));
    window.removeEventListener('keydown', onKeyDown);

    expect(seen).toEqual(['Enter']);
  });

  describe('after a submenu closed from inside', () => {
    /**
     * Opens the Alignment submenu with the keyboard and closes it with Escape, which leaves its entry in
     * `subMenus`.
     *
     * @returns {Menu} The top-level menu.
     */
    function openAndEscapeSubMenu() {
      const menu = openContextMenu();
      const subMenu = menu.openSubMenu(menu.getItemPositionByKey('alignment'));

      subMenu.focus();
      document.activeElement.dispatchEvent(new KeyboardEvent('keydown', {
        key: 'Escape', bubbles: true, cancelable: true,
      }));

      expect(subMenu.isOpened()).toBe(false);
      expect(menu.isOpened()).toBe(true);

      return menu;
    }

    it('should report every submenu closed', () => {
      createGrid();

      expect(openAndEscapeSubMenu().isAllSubMenusClosed()).toBe(true);
    });

    it('should close the menu on a press outside it', () => {
      createGrid();

      const menu = openAndEscapeSubMenu();

      document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));

      expect(menu.isOpened()).toBe(false);
    });

    it('should keep the keys with the menu when a script moves the focus to the page', async() => {
      createGrid();

      const menu = openAndEscapeSubMenu();
      const input = document.body.appendChild(document.createElement('input'));

      input.focus();
      await Promise.resolve();
      await Promise.resolve();

      expect(hot.isListening()).toBe(true);
      expect(hot.getShortcutManager().getActiveContextName()).toBe(menu.shortcutsContextName);

      input.remove();
    });
  });

  describe('global-scoped shortcuts while a menu holds the keys', () => {
    /**
     * Sends a key to the element that holds the focus, the way the browser does.
     *
     * @param {string} key The `KeyboardEvent.key` value.
     */
    function pressKey(key) {
      (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', {
        key, bubbles: true, cancelable: true,
      }));
    }

    it('should run a shortcut of a global context while the menu is open', () => {
      createGrid();

      const spy = jasmine.createSpy('globalShortcut');

      hot.getShortcutManager().getOrCreateContext('test:global', 'global').addShortcut({
        keys: [['F6']],
        callback: spy,
        group: 'test',
      });

      openContextMenu();
      pressKey('F6');

      expect(spy).toHaveBeenCalledTimes(1);
    });

    it('should run the menu\'s shortcut for a key it answers and not the global one', () => {
      createGrid();

      const spy = jasmine.createSpy('globalShortcut');
      const menu = openContextMenu();

      hot.getShortcutManager().getOrCreateContext('test:global', 'global').addShortcut({
        keys: [['ArrowDown']],
        callback: spy,
        group: 'test',
      });
      pressKey('ArrowDown');

      expect(spy).not.toHaveBeenCalled();
      expect(menu.getSelectedIndex()).toBe(0);
    });

    it('should not run a shortcut of the grid context while the menu is open', () => {
      createGrid();

      const spy = jasmine.createSpy('gridShortcut');

      hot.getShortcutManager().getContext('grid').addShortcut({
        keys: [['F7']],
        callback: spy,
        group: 'test',
      });

      openContextMenu();
      pressKey('F7');

      expect(spy).not.toHaveBeenCalled();
    });
  });

  it('should reuse the shortcut contexts of destroyed menus instead of adding new ones', () => {
    createGrid();

    const manager = hot.getShortcutManager();
    const countMenuContexts = () => {
      let count = 0;

      for (let id = 0; id < 500; id++) {
        if (manager.getContext(`menu:${id}`)) {
          count += 1;
        }
      }

      return count;
    };

    for (let round = 0; round < 50; round++) {
      hot.updateSettings({ contextMenu: { items: [{ key: `item${round}`, name: `Item ${round}` }] } });
      openContextMenu().close();
    }

    expect(countMenuContexts()).toBeLessThan(5);
  });
});
