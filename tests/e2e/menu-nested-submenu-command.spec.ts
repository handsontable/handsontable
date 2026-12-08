import { test, expect } from '../fixtures/test';
import { MenuNestedSubmenuCommandPage } from '../fixtures/pages/MenuNestedSubmenuCommandPage';

/**
 * A command picked in a submenu of a submenu must reach the root menu.
 *
 * A menu ran its `executeCommand` local hook on itself and on its direct parent only. The plugins
 * listen on the root menu, so a command two levels below it ran no callback, and its
 * `parent:child:grandchild` key resolved to the top-level item.
 */
test.describe('a command in a submenu of a submenu', () => {
  const SUM = ['callback:pivot:summarize:sum', 'root:pivot:summarize:sum'];
  let grid: MenuNestedSubmenuCommandPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new MenuNestedSubmenuCommandPage(page, theme, bundle);
    await grid.goto();
  });

  test('reaches the root menu once and runs its callback when chosen with Enter, and closes every menu', async() => {
    await grid.openContextMenu();
    await grid.openSummarizeMenuWithKeyboard();
    await grid.page.keyboard.press('Enter');

    await expect.poll(() => grid.commandLog()).toEqual(SUM);
    await expect(grid.summarizeMenu()).toBeHidden();
    await expect(grid.rootMenu()).toBeHidden();
    expect(await grid.commandLog()).toEqual(SUM);
  });

  test('reaches the root menu once and runs its callback when clicked, and closes every menu', async() => {
    await grid.openContextMenu();
    await grid.openSummarizeMenuWithPointer();
    await grid.clickSummarizeItem('Sum');

    await expect.poll(() => grid.commandLog()).toEqual(SUM);
    await expect(grid.rootMenu()).toBeHidden();
    expect(await grid.commandLog()).toEqual(SUM);
  });

  test('runs through `executeCommand()` by its three-level key', async() => {
    await grid.executeCommand('pivot:summarize:count');

    expect(await grid.commandLog()).toEqual(['callback:pivot:summarize:count']);
  });

  test('a command one level below the root still runs once (the control)', async() => {
    await grid.openContextMenu();
    await grid.runRefreshWithKeyboard();

    await expect.poll(() => grid.commandLog()).toEqual(['callback:pivot:refresh', 'root:pivot:refresh']);
    await expect(grid.rootMenu()).toBeHidden();
    expect(await grid.commandLog()).toEqual(['callback:pivot:refresh', 'root:pivot:refresh']);
  });
});
