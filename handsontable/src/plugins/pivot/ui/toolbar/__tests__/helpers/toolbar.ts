import type { HotInstance } from '../../../../../../core/types';
import type { Menu } from '../../../../../../utils/menu/menu';
import { generateSales } from '../../../../engine/__tests__/fixtures';
import { mountPivot } from '../../../../__tests__/helpers/mount';
import type { MountedPivot } from '../../../../__tests__/helpers/mount';
import { closePivotMenu, isPivotMenuOpened, openPivotMenu } from '../../../common/menu';

/**
 * The size and the seed of the sales data every toolbar test uses.
 */
export const DATASET = { rows: 100, seed: 1 };

/**
 * A source grid with the zone bar as its fields UI.
 */
export interface MountedToolbar extends MountedPivot {
  /**
   * The `data-shared` host of the grid.
   */
  host: HTMLElement;
}

/**
 * Mounts a source grid whose fields UI is the zone bar, in a `data-shared` host.
 *
 * @param {object} [pivot] Pivot settings merged over `{ fields, fieldsUi: 'toolbar', wizard: false }`.
 * @param {object} [extra] Grid settings merged over the defaults.
 * @returns {MountedToolbar}
 */
export function mountToolbar(
  pivot: Record<string, unknown> = {}, extra: Record<string, unknown> = {},
): MountedToolbar {
  const host = document.createElement('div');
  const { fields } = generateSales(DATASET);

  host.dataset.shared = '';
  document.body.appendChild(host);

  const mounted = mountPivot({
    dropdownMenu: true,
    ...extra,
    pivot: { fields, fieldsUi: 'toolbar', wizard: false, ...pivot },
  }, host, DATASET);

  return { ...mounted, host };
}

/**
 * Destroys a grid of `mountToolbar()` and removes its host.
 *
 * @param {MountedToolbar} mounted The mounted grid.
 */
export function unmountToolbar(mounted: MountedToolbar): void {
  if (!mounted.raw.isDestroyed) {
    mounted.raw.destroy();
  }

  mounted.host.remove();
}

/**
 * Puts a shared grid back: the pivot off, no filters, the given layout, no selection, no focus, no menu.
 *
 * @param {MountedToolbar} mounted The mounted grid.
 * @param {object} layout The layout every test starts from.
 */
export function restoreToolbar(mounted: MountedToolbar, layout: Record<string, unknown>): void {
  const { raw, controller } = mounted;
  const filters = raw.getPlugin('filters');

  closePivotMenu({ hot: raw });

  if (controller.isPivotOn()) {
    controller.disablePivot();
  }

  if (filters.exportConditions().length > 0) {
    filters.clearConditions();
    filters.filter();
  }

  controller.setConfig(layout);
  raw.deselectCell();
  raw.unlisten();
  (document.activeElement as HTMLElement | null)?.blur();
}

/**
 * Returns the bar of a grid.
 *
 * @param {MountedPivot} mounted The mounted grid.
 * @returns {HTMLElement}
 */
export function barOf(mounted: MountedPivot): HTMLElement {
  return mounted.container.querySelector('.ht-pivot-toolbar') as HTMLElement;
}

/**
 * Returns every bar in the document.
 *
 * @returns {HTMLElement[]}
 */
export function bars(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>('.ht-pivot-toolbar'));
}

/**
 * Clicks the control a selector matches in a bar.
 *
 * @param {HTMLElement} bar The bar.
 * @param {string} selector The selector of the control.
 */
export function click(bar: HTMLElement, selector: string): void {
  (bar.querySelector(selector) as HTMLButtonElement).click();
}

/**
 * Returns the texts of the pill labels of a zone.
 *
 * @param {HTMLElement} bar The bar.
 * @param {string} zone The zone.
 * @returns {string[]}
 */
export function chipTexts(bar: HTMLElement, zone: string): (string | null)[] {
  return Array.from(bar.querySelectorAll(`[data-zone="${zone}"] .ht-pivot-pill__label`)).map(el => el.textContent);
}

/**
 * Returns the menu the bar opened last. The test file mocks `../../common/menu` so `openPivotMenu`
 * records its handles.
 *
 * @returns {Menu}
 */
export function lastMenu(): Menu {
  const { results } = (openPivotMenu as jest.Mock).mock;

  return results[results.length - 1].value.menu;
}

/**
 * A menu item as the menu's grid holds it.
 */
interface MenuRow {
  key?: string;
  name: string;
  disabled?: boolean;
  checked?: boolean;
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

/**
 * Tells whether the grid has an open pivot menu.
 *
 * @param {HotInstance} hot The source grid.
 * @returns {boolean}
 */
export function isMenuOpen(hot: HotInstance): boolean {
  return isPivotMenuOpened({ hot });
}
