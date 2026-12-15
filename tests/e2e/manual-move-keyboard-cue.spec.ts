import { test, expect, THEMES_TAG } from '../fixtures/test';
import { ManualMoveKeyboardPage } from '../fixtures/pages/ManualMoveKeyboardPage';

/**
 * The visible cue of a keyboard move: while `Ctrl`/`Cmd`+`Alt`+`G` holds the move, the headers of the columns or
 * rows the arrow keys move carry an outline in the move indicator color. The theme draws it, so every theme runs it.
 */
test.describe('the keyboard move shows which headers it moves', { tag: THEMES_TAG }, () => {
  let grid: ManualMoveKeyboardPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new ManualMoveKeyboardPage(page, theme, bundle);
    await grid.goto();
  });

  test('outlines the header of the moving column until the move ends', async({ page }) => {
    await grid.cell(1, 1).click();
    await expect(grid.columnHeader(1)).toHaveCSS('outline-style', 'none');

    await page.keyboard.press('ControlOrMeta+Alt+g');
    await expect(grid.columnHeader(1)).toHaveCSS('outline-style', 'solid');
    await expect(grid.columnHeader(1)).toHaveCSS('outline-width', '2px');
    // the other headers stay as they were
    await expect(grid.columnHeader(2)).toHaveCSS('outline-style', 'none');

    await page.keyboard.press('ArrowRight');
    await expect(grid.columnHeader(2)).toHaveCSS('outline-style', 'solid');
    await expect(grid.columnHeader(1)).toHaveCSS('outline-style', 'none');

    await page.keyboard.press('Enter');
    await expect(grid.columnHeader(2)).toHaveCSS('outline-style', 'none');
  });

  test('outlines the header of the moving row until the move ends', async({ page }) => {
    await grid.rowHeader(2).click();
    await page.keyboard.press('ControlOrMeta+Alt+g');
    await expect(grid.rowHeader(2)).toHaveCSS('outline-style', 'solid');

    await page.keyboard.press('Escape');
    await expect(grid.rowHeader(2)).toHaveCSS('outline-style', 'none');
  });
});
