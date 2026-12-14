import { test, expect, BUNDLES_TAG } from '../fixtures/test';
import { GridInIframePage } from '../fixtures/pages/GridInIframePage';

test.describe('a grid loaded inside an iframe listens to its parent page', { tag: BUNDLES_TAG }, () => {
  let grid: GridInIframePage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new GridInIframePage(page, theme, bundle);
    await grid.goto();
  });

  test('a press in the parent page closes the open context menu', async() => {
    const menu = await grid.openContextMenu(1, 1);

    await grid.pressParentPage();

    await menu.expectClosed();
  });

  test('a press in the parent page takes the keyboard from the grid', async() => {
    await grid.cell(1, 1).click();
    await expect.poll(() => grid.isListening()).toBe(true);

    await grid.pressParentPage();

    await expect.poll(() => grid.isListening()).toBe(false);
  });
});
