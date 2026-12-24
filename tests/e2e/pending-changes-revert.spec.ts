import { test, expect, THEMES_TAG } from '../fixtures/test';
import { MenuPage } from '../fixtures/pages/MenuPage';
import { PendingChangesStructurePage } from '../fixtures/pages/PendingChangesStructurePage';

/**
 * PendingChanges: the "Revert change" item of the context menu puts a changed cell back to its committed value
 * and keeps the rest of the session pending (`discardCells()`). The unit suite covers the API, the skip rules,
 * the formula engine and the step group; this spec proves the item through the real menu and real keys on a
 * built bundle: Shift+F10, the arrow keys and Enter, the cell's value, its decoration, its accessible
 * description, the polite announcement, and Ctrl+Z and Ctrl+Y. It uses the structure fixture, whose page object
 * reads theme colors, so it runs on every theme leg.
 */
test.describe('pending changes: reverting a changed cell', { tag: THEMES_TAG }, () => {
  let grid: PendingChangesStructurePage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new PendingChangesStructurePage(page, theme, bundle);
  });

  /**
   * Opens the context menu on the selection with Shift+F10 and runs an item reached with ArrowDown.
   *
   * @param {MenuPage} menu The context menu.
   * @param {string} label The item's label.
   */
  async function runWithKeyboard(menu: MenuPage, label: string): Promise<void> {
    await grid.page.keyboard.press('Shift+F10');
    await menu.expectOpen();
    await expect(grid.page.getByRole('menuitem', { name: label, exact: true })).toHaveCount(1);

    for (let step = 0; step < 30 && await menu.highlightedItem() !== label; step += 1) {
      await grid.page.keyboard.press('ArrowDown');
    }

    expect(await menu.highlightedItem()).toBe(label);
    await grid.page.keyboard.press('Enter');
    await menu.expectClosed();
  }

  test('"Revert change", reached with the keyboard, reverts the cell; Ctrl+Z makes it pending again', async({
    page,
  }) => {
    await grid.gotoStructure();
    await grid.typeIntoCell(0, 0, 'Alpine');
    await grid.typeIntoCell(2, 0, 'Charles');

    await expect(grid.cell(0, 0)).toHaveClass(/\bhtPendingCell\b/);
    await expect(grid.cell(0, 0)).toHaveAccessibleDescription(/unsaved change/);

    const menu = new MenuPage(page, 'context');

    // An unchanged cell offers no "Revert change".
    await grid.cell(1, 0).click();
    await page.keyboard.press('Shift+F10');
    await menu.expectOpen();
    expect(await menu.itemLabels()).not.toContain('Revert change');
    await page.keyboard.press('Escape');
    await menu.expectClosed();

    await grid.cell(0, 0).click();
    await runWithKeyboard(menu, 'Revert change');

    await expect(grid.cell(0, 0)).toHaveText('Alpha');
    await expect(grid.cell(0, 0)).not.toHaveClass(/\bhtPendingCell\b/);
    await expect(grid.cell(0, 0)).not.toHaveAccessibleDescription(/unsaved change/);
    await expect(grid.politeAnnouncer()).toHaveText('1 change reverted');
    // The rest of the session stays pending, and nothing reached the application's data.
    await expect(grid.cell(2, 0)).toHaveClass(/\bhtPendingCell\b/);
    expect((await grid.changes()).cells).toEqual([
      { physicalRow: 2, prop: 0, oldValue: 'Charlie', newValue: 'Charles' },
    ]);
    expect(await grid.appRows()).toEqual([['Alpha', 3], ['Bravo', 1], ['Charlie', 2]]);

    // The revert is one undo step: Ctrl+Z makes the value pending again, Ctrl+Y reverts it again.
    await grid.undoWithKeyboard();

    await expect(grid.cell(0, 0)).toHaveText('Alpine');
    await expect(grid.cell(0, 0)).toHaveClass(/\bhtPendingCell\b/);
    await expect(grid.cell(0, 0)).toHaveAccessibleDescription(/unsaved change/);

    await grid.redoWithKeyboard();

    await expect(grid.cell(0, 0)).toHaveText('Alpha');
    await expect(grid.cell(0, 0)).not.toHaveClass(/\bhtPendingCell\b/);
    expect(await grid.appRows()).toEqual([['Alpha', 3], ['Bravo', 1], ['Charlie', 2]]);
  });

  test('"Revert changes" reverts every changed cell of a range selection', async({ page }) => {
    await grid.gotoStructure();
    await grid.typeIntoCell(0, 0, 'Alpine');
    await grid.typeIntoCell(2, 0, 'Charles');

    const menu = new MenuPage(page, 'context');

    await grid.cell(0, 0).click();
    await page.keyboard.press('Shift+ArrowDown');
    await page.keyboard.press('Shift+ArrowDown');
    await runWithKeyboard(menu, 'Revert changes');

    await expect(grid.cell(0, 0)).toHaveText('Alpha');
    await expect(grid.cell(2, 0)).toHaveText('Charlie');
    await expect(grid.cell(2, 0)).not.toHaveClass(/\bhtPendingCell\b/);
    await expect(grid.politeAnnouncer()).toHaveText('2 changes reverted');
    expect((await grid.changes()).cells).toEqual([]);
  });
});
