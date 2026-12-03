import { test, expect, BUNDLES_TAG, CROSS_BROWSER_TAG } from '../fixtures/test';
import { SelectionAnnouncementIframePage } from '../fixtures/pages/SelectionAnnouncementIframePage';

/**
 * A click in the parent page of a grid inside an iframe takes the keyboard from the grid, unless the click's
 * own handler gave the focus back to it (DEV-4009). The handler here selects the cell that already had the
 * focus, so neither the focused element nor the listening state changes inside the iframe: only the iframe's
 * document getting the focus back tells the two clicks apart.
 */
test.describe('a parent page button and a grid in an iframe', { tag: [BUNDLES_TAG, CROSS_BROWSER_TAG] }, () => {
  test('a parent button whose handler selects the focused cell leaves the grid listening', async({
    page, theme, bundle,
  }) => {
    const grid = new SelectionAnnouncementIframePage(page, theme, bundle);

    await grid.goto();

    const button = await grid.addParentButton('select-cell');

    await grid.cell(1, 1).click();
    await expect.poll(() => grid.isListening()).toBe(true);
    await button.click();
    await expect.poll(() => grid.selected()).toEqual([[1, 1, 1, 1]]);
    expect(await grid.isListening()).toBe(true);

    await page.keyboard.press('ArrowDown');
    await expect.poll(() => grid.selected()).toEqual([[2, 1, 2, 1]]);
  });

  test('a parent button that does nothing unlistens the grid', async({ page, theme, bundle }) => {
    const grid = new SelectionAnnouncementIframePage(page, theme, bundle);

    await grid.goto();

    const button = await grid.addParentButton('none');

    await grid.cell(1, 1).click();
    await expect.poll(() => grid.isListening()).toBe(true);
    await button.click();

    await expect.poll(() => grid.isListening()).toBe(false);
  });
});
