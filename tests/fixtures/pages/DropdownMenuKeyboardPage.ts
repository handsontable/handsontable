import { type MenuPage } from './MenuPage';
import { type DropdownMenuGridPage } from './DropdownMenuGridPage';

/**
 * One column menu item, as the `dropdownMenu` setting takes it.
 */
export type TestItem = { name: string, disabled?: boolean, disableSelection?: boolean };

/**
 * The label of a menu separator (`ContextMenu.SEPARATOR.name`).
 */
export const SEPARATOR = '---------';

/**
 * Builds the column menu items `Test item 1` to `Test item <count>`.
 *
 * @param {number} count The number of items.
 * @param {Function} [map] Changes one item, by its zero-based index.
 * @returns {TestItem[]} The items.
 */
export function testItems(
  count: number,
  map: (index: number, item: TestItem) => TestItem = (_, item) => item,
): TestItem[] {
  return Array.from({ length: count }, (_, index) => map(index, { name: `Test item ${index + 1}` }));
}

/**
 * Opens the column menu with no item highlighted. The press on the header button is dispatched to
 * the button, so no pointer rests over the menu and no hover highlights an item.
 *
 * @param {DropdownMenuGridPage} grid The page object.
 * @param {number} col The visual column index.
 * @returns {Promise<MenuPage>} The menu.
 */
export async function openColumnMenuWithoutPointer(grid: DropdownMenuGridPage, col: number): Promise<MenuPage> {
  const button = grid.menuButton(col);

  await button.dispatchEvent('mousedown');
  await button.dispatchEvent('mouseup');
  await button.dispatchEvent('click');

  const menu = grid.columnMenu();

  await menu.expectOpen();

  return menu;
}
