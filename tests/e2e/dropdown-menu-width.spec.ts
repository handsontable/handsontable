import { test, expect, THEMES_TAG } from '../fixtures/test';
import { DropdownMenuPluginPage } from '../fixtures/pages/DropdownMenuPluginPage';

/**
 * The width a menu whose labels are short never goes below, in CSS pixels.
 */
const MENU_MIN_WIDTH = 215;

test.describe('column menu: minimum width', { tag: THEMES_TAG }, () => {
  let grid: DropdownMenuPluginPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new DropdownMenuPluginPage(page, theme, bundle);
    await grid.goto();
  });

  test('a menu of short labels keeps the minimum width', async() => {
    await grid.buildGrid({
      colHeaders: true,
      dropdownMenu: {
        items: {
          custom1: { name: 'a' },
          custom2: { name: 'b' },
        },
      },
    });

    const menu = await grid.openColumnMenu(0);

    expect(await menu.listWidth()).toBe(MENU_MIN_WIDTH);
  });

  test('a submenu of short labels keeps the minimum width', async() => {
    await grid.buildGridWith(async() => {
      await (window as unknown as { buildGrid(settings: unknown): Promise<void> }).buildGrid({
        colHeaders: true,
        dropdownMenu: {
          items: {
            custom1: { name: 'a' },
            custom2: {
              name: () => 'Menu',
              submenu: { items: [{ name: () => 'Submenu' }] },
            },
          },
        },
      });
    });

    const menu = await grid.openColumnMenu(0);
    const submenu = await menu.hoverItem('Menu');

    expect(await submenu.listWidth()).toBe(MENU_MIN_WIDTH);
  });
});
