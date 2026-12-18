import type { Shortcut } from '../../../shortcuts/context';
import type { Menu } from './menu';
import { createDefaultShortcutsList } from './defaultShortcutsList';

/**
 * @typedef KeyboardShortcutsMenuController
 * @property {function(KeyboardShortcut[]): void} addCustomShortcuts Adds (by replacing) new keyboard shortcuts to the menu.
 * @property {function(string): number} getContext Gets the keyboard shortcuts context by name.
 * @property {function(string): void} listen Sets the active keyboard shortcuts context of the menu.
 * @property {function(string): string} getContextName Returns the full name of a context of the menu.
 * @property {function(string[]): void} clear Removes the menu's shortcuts from the grid's shortcut manager.
 */
/**
 * Creates the controller object that allows extending the keyboard shortcuts of the menu.
 *
 * The menu has no shortcut manager of its own: its keys run in the host grid's shortcut manager, in contexts
 * named after the menu (`Menu#shortcutsContextName`), so a menu and its open submenu answer the same key each
 * in its own context.
 *
 * @param {Menu} menu The menu instance.
 * @param {Array<{ shortcuts: KeyboardShortcut, contextName: string }>} [customKeyboardShortcuts] The list of the custom keyboard shortcuts.
 * @returns {KeyboardShortcutsMenuController}
 */
export function createKeyboardShortcutsCtrl(
  menu: Menu, customKeyboardShortcuts: { shortcuts: Shortcut[]; contextName: string }[] = []
) {
  const customShortcuts: { shortcuts: Shortcut[]; contextName: string }[] = [];
  const contextNames = new Set<string>();

  _addShortcuts(createDefaultShortcutsList(menu));

  customKeyboardShortcuts.forEach(({ shortcuts, contextName }) => {
    addCustomShortcuts(shortcuts, contextName);
  });

  /**
   * Adds keyboard shortcuts to the menu.
   *
   * @param {KeyboardShortcut[]} shortcuts Keyboard shortcuts to add.
   * @param {string} [contextName] The context name to create or use.
   */
  function _addShortcuts(shortcuts: Shortcut[], contextName?: string) {
    getContext(contextName).addShortcuts(shortcuts, {
      group: getContextName(),
    });
  }

  /**
   * Adds the custom keyboard shortcuts to the menu, replacing the ones bound to the same keys.
   *
   * @param {KeyboardShortcut[]} shortcuts Keyboard shortcuts to add.
   * @param {string} [contextName] The context name to create or use.
   */
  function addCustomShortcuts(shortcuts: Shortcut[], contextName?: string) {
    const context = getContext(contextName);

    shortcuts.forEach(({ keys }) => {
      keys.forEach(k => context.removeShortcutsByKeys(k));
    });

    customShortcuts.push({
      shortcuts,
      contextName: getContextName(contextName),
    });

    _addShortcuts(shortcuts, contextName);
  }

  /**
   * Gets the list of the custom keyboard shortcuts added to the menu.
   *
   * @returns {Array}
   */
  function getCustomShortcuts() {
    return [...customShortcuts];
  }

  /**
   * Returns the full name of a context of the menu: the menu's own name, or a sub-context under it
   * (`<menu>:sections`).
   *
   * @param {string} [contextName] The name of the sub-context.
   * @returns {string}
   */
  function getContextName(contextName?: string) {
    return contextName ? `${menu.shortcutsContextName}:${contextName}` : menu.shortcutsContextName;
  }

  /**
   * Gets or creates a context of the menu in the grid's shortcut manager.
   *
   * @param {string} [contextName] The name of the sub-context.
   * @returns {object}
   */
  function getContext(contextName?: string) {
    const manager = menu.hot.getShortcutManager();
    const name = getContextName(contextName);

    contextNames.add(name);

    const context = manager.getContext(name) ?? manager.addContext(name);

    context.setGlobalShortcutsPassThrough(true);

    return context;
  }

  /**
   * Makes a context of the menu the active one of the grid's shortcut manager.
   *
   * @param {string} [contextName] The name of the sub-context.
   */
  function listen(contextName?: string) {
    getContext(contextName);
    menu.hot.getShortcutManager().setActiveContextName(getContextName(contextName));
  }

  /**
   * Removes the shortcuts the menu added from every context it used. The grid's shortcut manager keeps its
   * contexts for the grid's life, and the menu adds its shortcuts again on each open.
   *
   * @param {string[]} [groups] More groups to remove, besides the menu's own.
   */
  function clear(groups: string[] = []) {
    const manager = menu.hot.getShortcutManager();

    contextNames.forEach((name) => {
      const context = manager.getContext(name);

      [getContextName(), ...groups].forEach(group => context?.removeShortcutsByGroup(group));
    });
    contextNames.clear();
  }

  return {
    addCustomShortcuts,
    getCustomShortcuts,
    getContext,
    getContextName,
    listen,
    clear,
  };
}
