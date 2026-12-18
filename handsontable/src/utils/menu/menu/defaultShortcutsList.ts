import type { Shortcut } from '../../../shortcuts/context';
import type { Menu } from './menu';
import { isItemDisabled } from './utils';

/**
 * Creates a keyboard shortcuts list with default keyboards binds.
 *
 * @param {Menu} menu The main menu instance.
 * @returns {KeyboardShortcut[]}
 */
export function createDefaultShortcutsList(menu: Menu): Shortcut[] {
  const hot = menu.hot;

  const gridContext = hot.getShortcutManager().getContext('grid');

  return [{
    keys: [['Control/Meta', 'A']],
    ...(gridContext ? { forwardToContext: gridContext } : {}),
    callback: () => menu.close(true)
  }, {
    keys: [['Tab'], ['Shift', 'Tab']],
    callback: (event: KeyboardEvent, keys?: string[]) => {
      // A menu with sections takes the Tab into them first. A Tab past their last control leaves the menu. A
      // submenu has no sections of its own: it closes, and the Tab enters the sections of the menu it belongs to.
      let rootMenu = menu;

      while (rootMenu.parentMenu) {
        rootMenu = rootMenu.parentMenu;
      }

      if (rootMenu.hasFocusableSections()) {
        rootMenu.closeAllSubMenus();
      }

      if (rootMenu.enterSections(!!keys?.includes('shift'))) {
        return;
      }

      menu.closeByTab(event, !!keys?.includes('shift'));
    },
  }, {
    keys: [['Escape']],
    callback: () => {
      // A submenu a hover opened leaves the keys with this menu: Escape closes that submenu first, as it would
      // from inside it, and the menu stays open.
      // Asked of the submenus themselves: one closed from inside (Escape, ArrowLeft) keeps its entry until the next
      // `openSubMenu()`.
      if (Object.values(menu.subMenus).some(subMenu => subMenu.isOpened())) {
        menu.closeAllSubMenus();

        return;
      }

      menu.close();
    },
  }, {
    keys: [['ArrowDown']],
    callback: () => menu.getNavigator()?.toNextItem(),
  }, {
    keys: [['ArrowUp']],
    callback: () => menu.getNavigator()?.toPreviousItem(),
  }, {
    keys: [[hot.isRtl() ? 'ArrowLeft' : 'ArrowRight']],
    callback: () => {
      // With no item current (the menu was opened with the pointer), the key enters the submenu a hover opened.
      const openSubMenuKey = Object.keys(menu.subMenus).find(key => menu.subMenus[key].isOpened());
      const index = menu.getSelectedIndex() >= 0 || openSubMenuKey === undefined
        ? menu.getSelectedIndex()
        : menu.getItemPositionByKey(openSubMenuKey);

      if (index >= 0) {
        const subMenu = menu.openSubMenu(index, { deferFocus: true });

        if (subMenu) {
          subMenu.getNavigator()?.toFirstItem();
        }
      }
    }
  }, {
    keys: [[hot.isRtl() ? 'ArrowRight' : 'ArrowLeft']],
    callback: () => {
      if (menu.getSelectedIndex() >= 0 && menu.isSubMenu()) {
        menu.close();
      }
    },
  }, {
    keys: [['Control/Meta', 'ArrowUp'], ['Home']],
    callback: () => menu.getNavigator()?.toFirstItem(),
  }, {
    keys: [['Control/Meta', 'ArrowDown'], ['End']],
    callback: () => menu.getNavigator()?.toLastItem(),
  }, {
    keys: [['Enter'], ['Space']],
    callback: (event: Event) => {
      // The menu runs its keys in the grid's shortcut manager, so the key reaches the grid's own keydown
      // listeners after this callback, when the menu may be closed already: Space is a printable key that opens
      // the cell editor there. The flag only: `stopImmediatePropagation()` also sets `cancelBubble`, which kept the
      // key from the page's own `document` and `window` listeners.
      (event as Event & { isImmediatePropagationEnabled: boolean }).isImmediatePropagationEnabled = false;

      const index = menu.getSelectedIndex();
      const item = menu.getSelectedItem();

      if (index < 0 || !item) {
        return;
      }

      if (item.submenu) {
        const subMenu = menu.openSubMenu(index, { deferFocus: true });

        if (subMenu) {
          subMenu.getNavigator()?.toFirstItem();
        }

      // A disabled item is reachable, and says it is disabled: Enter and Space on it do nothing, and the menu
      // stays open.
      } else if (!isItemDisabled(item, hot)) {
        menu.executeCommand(event);
        menu.close(true);
      }
    }
  }, {
    keys: [['PageUp']],
    callback: () => menu.getNavigator()?.toPreviousPage(menu.countVisibleItems(-1)),
  }, {
    keys: [['PageDown']],
    callback: () => menu.getNavigator()?.toNextPage(menu.countVisibleItems()),
  }];
}
