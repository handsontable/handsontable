import type { Shortcut } from '../../../shortcuts/context';
import type { Menu } from './menu';

/**
 * Creates a keyboard shortcuts list with default keyboards binds.
 *
 * @param {Menu} menu The main menu instance.
 * @returns {KeyboardShortcut[]}
 */
export function createDefaultShortcutsList(menu: Menu): Shortcut[] {
  const hot = menu.hot;
  const hotMenu = menu.hotMenu;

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
    callback: () => menu.close(),
  }, {
    keys: [['ArrowDown']],
    callback: () => menu.getNavigator()?.toNextItem(),
  }, {
    keys: [['ArrowUp']],
    callback: () => menu.getNavigator()?.toPreviousItem(),
  }, {
    keys: [[hot.isRtl() ? 'ArrowLeft' : 'ArrowRight']],
    callback: () => {
      const selection = hotMenu?.getSelectedActive();

      if (selection) {
        const subMenu = menu.openSubMenu(selection[0]);

        if (subMenu) {
          subMenu.getNavigator()?.toFirstItem();
        }
      }
    }
  }, {
    keys: [[hot.isRtl() ? 'ArrowRight' : 'ArrowLeft']],
    callback: () => {
      const selection = hotMenu?.getSelectedActive();

      if (selection && menu.isSubMenu()) {
        menu.close();

        if (menu.isSubMenu()) {
          menu.parentMenu?.hotMenu?.listen();
        }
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
      const selection = hotMenu?.getSelectedActive();

      if (!selection) {
        return;
      }

      if ((hotMenu?.getSourceDataAtRow(selection[0]) as Record<string, unknown>)?.submenu) {
        const subMenu = menu.openSubMenu(selection[0]);

        if (subMenu) {
          subMenu.getNavigator()?.toFirstItem();
        }
      } else {
        menu.executeCommand(event);
        menu.close(true);
      }
    }
  }, {
    keys: [['PageUp']],
    callback: () => {
      const selection = hotMenu?.getSelectedActive();

      if (selection) {
        hotMenu?.selection.transformStart(-hotMenu.countVisibleRows(), 0);
      } else {
        menu.getNavigator()?.toFirstItem();
      }
    },
  }, {
    keys: [['PageDown']],
    callback: () => {
      const selection = hotMenu?.getSelectedActive();

      if (selection) {
        hotMenu?.selection.transformStart(hotMenu.countVisibleRows(), 0);
      } else {
        menu.getNavigator()?.toLastItem();
      }
    },
  }];
}
