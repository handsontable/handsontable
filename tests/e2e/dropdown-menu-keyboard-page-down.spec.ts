import { test, expect, THEMES_TAG } from '../fixtures/test';
import { DropdownMenuGridPage } from '../fixtures/pages/DropdownMenuGridPage';
import { type MenuPage } from '../fixtures/pages/MenuPage';
import {
  testItems,
  openColumnMenuWithoutPointer,
} from '../fixtures/pages/DropdownMenuKeyboardPage';

/**
 * Where a PageDown left the highlight: on the last item the window shows whole, with the item that
 * was highlighted before now the first one the window shows.
 *
 * @param {MenuPage} menu The menu.
 * @param {string} previous The item highlighted before the key.
 * @returns {Promise<object>} What the window shows, as flags.
 */
async function pageDownState(menu: MenuPage, previous: string) {
  const highlighted = await menu.highlightedItem();
  const { partial, full } = await menu.itemsInWindow();

  return {
    moved: highlighted !== null && highlighted !== previous,
    onLastWholeItem: highlighted === full[full.length - 1],
    previousOnTop: partial[0] === previous,
  };
}

test.describe('column menu: PageDown', { tag: THEMES_TAG }, () => {
  let grid: DropdownMenuGridPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new DropdownMenuGridPage(page, theme, bundle);
    await grid.goto();
  });

  test('highlights the last item and scrolls the window to the bottom when no item is highlighted', async({ page }) => {
    await grid.buildGrid({ colHeaders: true, dropdownMenu: testItems(200) });

    const menu = await openColumnMenuWithoutPointer(grid, 0);

    await expect.poll(() => menu.highlightedItem()).toBeNull();

    await page.keyboard.press('PageDown');

    await expect.poll(() => menu.highlightedItem()).toBe('Test item 200');
    await expect.poll(() => page.evaluate(() => (
      document.documentElement.scrollHeight - window.scrollY - document.documentElement.clientHeight
    ))).toBe(0);
  });

  test('highlights the last item when the whole menu fits in the window', async({ page }) => {
    await grid.buildGrid({ colHeaders: true, dropdownMenu: testItems(10) });

    const menu = await grid.openColumnMenuWithKeyboard(0, 0);

    await expect.poll(() => menu.highlightedItem()).toBe('Test item 1');

    await page.keyboard.press('PageDown');

    await expect.poll(() => menu.highlightedItem()).toBe('Test item 10');
  });

  test('moves the highlight down by the items the window shows', async({ page }) => {
    await grid.buildGrid({ colHeaders: true, dropdownMenu: testItems(200) });

    const menu = await grid.openColumnMenuWithKeyboard(0, 0);
    let previous = 'Test item 1';

    await expect.poll(() => menu.highlightedItem()).toBe(previous);

    for (let step = 0; step < 4; step++) {
      await page.keyboard.press('PageDown');

      await expect.poll(() => pageDownState(menu, previous)).toEqual({
        moved: true,
        onLastWholeItem: true,
        previousOnTop: true,
      });

      previous = (await menu.highlightedItem()) ?? '';
    }
  });
});
