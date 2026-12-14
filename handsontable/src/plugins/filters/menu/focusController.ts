import type { Menu } from '../../../utils/menu/menu/menu';
import { createFocusNavigator } from './focusNavigator';
import { BaseUI } from '../ui/_base';
import { LinkUI } from '../ui/link';

const SHORTCUTS_MENU_CONTEXT = 'filters';

/**
 * @typedef MenuFocusNavigator
 * @property {function(number): void} setCurrentPage Sets the current index of the selected focus.
 * @property {function(): number} getCurrentPage Gets the index of currently focus element.
 * @property {function(): void} toFirstItem Move the focus index to the first element in the list.
 * @property {function(): void} toLastItem Move the focus index to the last element in the list.
 * @property {function(): void} toNextItem Move the focus index to the next element in the list.
 * @property {function(): void} toPreviousItem Move the focus index to the previous element in the list.
 * @property {function(): void} clear Clear the internal state of the navigator.
 * @property {function(): void} listen Activate the navigator by listening the keyboard shortcuts.
 */
/**
 * Creates navigator controller for filter subcomponents in the menu.
 *
 * @param {Menu} mainMenu The main Menu instance.
 * @param {BaseUI[]} menuItems The list of the component's elements to paginate to.
 * @returns {Paginator}
 */
export function createMenuFocusController(mainMenu: Menu, menuItems: unknown[]) {
  /**
   * @type {number} The last selected menu item (before clearing the the menu state after going
   * into the focus mode triggered by the TAB or SHIFT+TAB keys).
   */
  let lastSelectedMenuItem = -1;
  /**
   * @type {boolean} Whether the last move went backward (Shift+Tab), so a stand-in item can enter its target
   * from the right end.
   */
  let movingBackward = false;
  let menuInstance: Menu;

  const focusNavigator = createFocusNavigator(menuItems);
  const toNextItem = () => {
    movingBackward = false;
    focusNavigator.toNextItem();
  };
  const toPreviousItem = () => {
    movingBackward = true;
    focusNavigator.toPreviousItem();
  };
  const updateNavigatorPosition = (element: unknown) => () => {
    if (menuInstance.isOpened()) {
      menuInstance.getKeyboardShortcutsCtrl()!.listen(SHORTCUTS_MENU_CONTEXT);
    }

    focusNavigator.setCurrentPage(menuItems.indexOf(element));
  };

  // update navigator position (internal state) to element that was recently clicked or focused
  menuItems.forEach((element: unknown) => {
    if (element instanceof BaseUI) {
      element.addLocalHook('click', updateNavigatorPosition(element));
      element.addLocalHook('focus', updateNavigatorPosition(element));
      element.addLocalHook('afterClose', updateNavigatorPosition(element));
    }
  });

  setMenu(mainMenu);

  /**
   * Extends the menu and submenus with new keyboard shortcuts.
   *
   * @param {*} menu The menu (as main menu or submenu) instance.
   */
  function addKeyboardShortcuts(menu: Menu) {
    const mainMenuShortcutsCtrl = menuInstance.getKeyboardShortcutsCtrl()!;
    const currentMenuShortcutsCtrl = menu.getKeyboardShortcutsCtrl()!;

    focusNavigator.clear();
    // A direction left by an earlier Shift+Tab must not decide which end of the sections a later entry takes.
    movingBackward = false;

    currentMenuShortcutsCtrl.addCustomShortcuts([{
      keys: [['Tab'], ['Shift', 'Tab']],
      forwardToContext: mainMenuShortcutsCtrl.getContext(SHORTCUTS_MENU_CONTEXT),
      callback: () => {
        if (menu.isSubMenu()) {
          menu.close();
        }

        mainMenuShortcutsCtrl.listen(SHORTCUTS_MENU_CONTEXT);
      },
    }]);

    if (menu.isSubMenu()) {
      return;
    }

    mainMenuShortcutsCtrl.addCustomShortcuts([{
      keys: [['Tab'], ['Shift', 'Tab']],
      callback: (event: KeyboardEvent) => {
        const menuNavigator = menuInstance.getNavigator()!;

        if (menuNavigator.getCurrentPage() > -1) {
          lastSelectedMenuItem = menuNavigator.getCurrentPage();
        }

        menuNavigator.clear();

        if (event.shiftKey) {
          toPreviousItem();
        } else {
          toNextItem();
        }
      },
    }, {
      keys: [['Escape']],
      callback: () => {
        menuInstance.close();
      }
    }, {
      keys: [['Enter'], ['Space']],
      preventDefault: false,
      callback: (event: Event) => {
        const element = menuItems[focusNavigator.getCurrentPage()];

        if (element instanceof LinkUI) {
          element.activate();
          event.preventDefault();
        }

        if (!(element instanceof BaseUI)) {
          event.preventDefault();
        }
      }
    }], SHORTCUTS_MENU_CONTEXT);
  }

  /**
   * Focuses the menu and switches its shortcut context to that one which controls
   * the focus navigation.
   */
  function listen() {
    menuInstance.focus();
    menuInstance.getKeyboardShortcutsCtrl()!.listen(SHORTCUTS_MENU_CONTEXT);
  }

  /**
   * Applies the focus controller to the new menu instance.
   *
   * @param {Menu} menu The new menu instance.
   */
  function setMenu(menu: Menu) {
    menu.addLocalHook('afterSelectionChange', (selectedItem: Record<string, unknown> | null) => {
      // A keyless item (a separator) of an array `items` list has its array index as the key.
      if (typeof selectedItem?.key !== 'string' || !selectedItem.key.startsWith('filter_')) {
        focusNavigator.clear();
        movingBackward = false;
      }
    });

    menu.addLocalHook('afterSubmenuOpen', addKeyboardShortcuts);
    menu.addLocalHook('afterOpen', addKeyboardShortcuts);

    menuInstance = menu;
  }

  /**
   * Retrieves the current menu instance.
   *
   * @returns {Menu} The current menu instance.
   */
  function getMenu() {
    return menuInstance;
  }

  /**
   * Switches the menu's shortcut context to the one that controls the focus navigation, and leaves the focus
   * where it is.
   */
  function listenWithoutFocus() {
    menuInstance.getKeyboardShortcutsCtrl()!.listen(SHORTCUTS_MENU_CONTEXT);
  }

  /**
   * Tells whether the last move went backward (Shift+Tab).
   *
   * @returns {boolean}
   */
  function isMovingBackward() {
    return movingBackward;
  }

  /**
   * Retrieves the last selected menu item (before clearing the state after going into the focus mode).
   *
   * @returns {number} The last selected menu item.
   */
  function getLastMenuPage() {
    return lastSelectedMenuItem;
  }

  return {
    ...focusNavigator,
    toNextItem,
    toPreviousItem,
    isMovingBackward,
    listen,
    listenWithoutFocus,
    setMenu,
    getMenu,
    getLastMenuPage,
  };
}
