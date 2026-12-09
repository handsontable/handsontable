import type { Menu } from '../../../../../../utils/menu/menu';
import { openPivotMenu } from '../../../common/menu';

/**
 * A menu item as the menu's grid holds it.
 */
export interface MenuRow {
  key?: string;
  name: string;
  disabled?: boolean;
  checked?: boolean;
}

/**
 * Returns the menu the field list opened last. The test file mocks `ui/common/menu` so `openPivotMenu`
 * records its handles.
 *
 * @returns {Menu}
 */
export function lastMenu(): Menu {
  const { results } = (openPivotMenu as jest.Mock).mock;

  return results[results.length - 1].value.menu;
}

/**
 * Returns the rows of a menu.
 *
 * @param {Menu} menu The menu.
 * @returns {MenuRow[]}
 */
export function menuRows(menu: Menu): MenuRow[] {
  return menu.hotMenu!.getSourceData() as unknown as MenuRow[];
}

/**
 * Returns the names of the items of a menu, separators left out.
 *
 * @param {Menu} menu The menu.
 * @returns {string[]}
 */
export function menuNames(menu: Menu): string[] {
  return menuRows(menu).filter(row => row.key !== undefined).map(row => row.name);
}

/**
 * Returns the row index of the item with a name.
 *
 * @param {Menu} menu The menu.
 * @param {string} name The name of the item.
 * @returns {number}
 */
function rowOf(menu: Menu, name: string): number {
  const row = menuRows(menu).findIndex(item => item.name === name);

  if (row < 0) {
    throw new Error(`No menu item "${name}" in ${JSON.stringify(menuNames(menu))}`);
  }

  return row;
}

/**
 * Returns the item with a name.
 *
 * @param {Menu} menu The menu.
 * @param {string} name The name of the item.
 * @returns {MenuRow}
 */
export function menuItem(menu: Menu, name: string): MenuRow {
  return menuRows(menu)[rowOf(menu, name)];
}

/**
 * Opens the submenu of the item with a name and returns it.
 *
 * @param {Menu} menu The menu.
 * @param {string} name The name of the item.
 * @returns {Menu}
 */
export function openSubMenu(menu: Menu, name: string): Menu {
  return menu.openSubMenu(rowOf(menu, name)) as Menu;
}

/**
 * Opens the submenus a path names, from the menu opened last, and returns the last one.
 *
 * @param {string[]} path The names of the submenu items, outermost first.
 * @returns {Menu}
 */
export function openPath(...path: string[]): Menu {
  return path.reduce((menu, name) => openSubMenu(menu, name), lastMenu());
}

/**
 * Selects the item with a name and runs it, then closes the whole menu, as a click or Enter does.
 *
 * @param {Menu} menu The menu, or a submenu.
 * @param {string} name The name of the item.
 */
export function pick(menu: Menu, name: string): void {
  menu.hotMenu!.selectCell(rowOf(menu, name), 0);
  menu.executeCommand();
  menu.close(true);
}
