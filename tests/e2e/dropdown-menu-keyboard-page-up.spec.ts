import { test, expect, THEMES_TAG } from '../fixtures/test';
import { DropdownMenuGridPage } from '../fixtures/pages/DropdownMenuGridPage';
import { type MenuPage } from '../fixtures/pages/MenuPage';
import {
  testItems,
  openColumnMenuWithoutPointer,
} from '../fixtures/pages/DropdownMenuKeyboardPage';

/**
 * Where a PageUp left the highlight: on the first item the window shows whole, with the item that
 * was highlighted before now the last one the window shows.
 *
 * @param {MenuPage} menu The menu.
 * @param {string} previous The item highlighted before the key.
 * @returns {Promise<object>} What the window shows, as flags.
 */
async function pageUpState(menu: MenuPage, previous: string) {
  const highlighted = await menu.highlightedItem();
  const { partial, full } = await menu.itemsInWindow();

  return {
    moved: highlighted !== null && highlighted !== previous,
    onFirstWholeItem: highlighted === full[0],
    previousAtBottom: partial[partial.length - 1] === previous,
  };
}

test.describe('column menu: PageUp', { tag: THEMES_TAG }, () => {
  let grid: DropdownMenuGridPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new DropdownMenuGridPage(page, theme, bundle);
    await grid.goto();
  });

  test('highlights the first item and scrolls the window back to it when no item is highlighted', async({ page }) => {
    await grid.buildGrid({ colHeaders: true, dropdownMenu: testItems(200) });

    const menu = await openColumnMenuWithoutPointer(grid, 0);

    await expect.poll(() => menu.highlightedItem()).toBeNull();

    await page.evaluate(() => window.scrollTo(0, 1000));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(1000);

    await page.keyboard.press('PageUp');

    await expect.poll(() => menu.highlightedItem()).toBe('Test item 1');
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeLessThan(100);
  });

  test('highlights the first item when the whole menu fits in the window', async({ page }) => {
    await grid.buildGrid({ colHeaders: true, dropdownMenu: testItems(10) });

    const menu = await grid.openColumnMenuWithKeyboard(0, 0);

    await page.keyboard.press('ArrowUp');
    await expect.poll(() => menu.highlightedItem()).toBe('Test item 10');

    await page.keyboard.press('PageUp');

    await expect.poll(() => menu.highlightedItem()).toBe('Test item 1');
  });

  test('moves the highlight up by the items the window shows', async({ page }) => {
    await grid.buildGrid({ colHeaders: true, dropdownMenu: testItems(200) });

    const menu = await grid.openColumnMenuWithKeyboard(0, 0);
    let previous = 'Test item 200';

    await page.keyboard.press('ArrowUp');
    await expect.poll(() => menu.highlightedItem()).toBe(previous);

    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect.poll(() => page.evaluate(() => (
      document.documentElement.scrollHeight - window.scrollY - document.documentElement.clientHeight
    ))).toBe(0);

    for (let step = 0; step < 4; step++) {
      await page.keyboard.press('PageUp');

      await expect.poll(() => pageUpState(menu, previous)).toEqual({
        moved: true,
        onFirstWholeItem: true,
        previousAtBottom: true,
      });

      previous = (await menu.highlightedItem()) ?? '';
    }
  });
});
