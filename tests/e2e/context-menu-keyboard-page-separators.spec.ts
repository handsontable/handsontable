import { test, expect, THEMES_TAG } from '../fixtures/test';
import { UiHostPage } from '../fixtures/pages/UiHostPage';

/**
 * Page Down and Page Up in a menu with separators. A separator is an item of the list, 1px tall, so a page
 * counted from the height of one item covered fewer rows than the menu shows and stopped short of the end. The
 * default context menu fits on the screen whole, so one Page Down from its first item reaches its last one,
 * and one Page Up goes back.
 */
test.describe('context menu: Page Down and Page Up across separators', { tag: THEMES_TAG }, () => {
  test('reach the last and the first item of the default menu in one press', async({ page, theme, bundle }) => {
    const grid = new UiHostPage(page, 'plain', theme, bundle);

    await grid.goto();
    await grid.buildGrid({ data: [['A1', 'B1'], ['A2', 'B2']], colHeaders: true, rowHeaders: true, contextMenu: true });

    const menu = await grid.openContextMenuWithKeyboard(0, 0);
    const labels = await menu.itemLabels();

    // The positive control: the menu holds separators, and enough items for the old count to stop short.
    expect(await menu.separatorCount()).toBeGreaterThan(3);
    expect(labels.length).toBeGreaterThan(8);

    await page.keyboard.press('Home');
    await expect.poll(() => menu.highlightedItem()).toBe(labels[0]);

    await page.keyboard.press('PageDown');
    await expect.poll(() => menu.highlightedItem()).toBe(labels[labels.length - 1]);

    await page.keyboard.press('PageUp');
    await expect.poll(() => menu.highlightedItem()).toBe(labels[0]);
  });
});
