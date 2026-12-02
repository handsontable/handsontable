import { test, expect, THEMES_TAG, BUNDLES_TAG } from '../fixtures/test';
import { GridHoldPage } from '../fixtures/pages/GridHoldPage';

test.describe('the on-hold state of the grid', { tag: [THEMES_TAG, BUNDLES_TAG] }, () => {
  let grid: GridHoldPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new GridHoldPage(page, theme, bundle);
    await grid.goto();
  });

  test('marks the grid as busy and drops keys and clicks until the release', async({ page }) => {
    await grid.select(1, 1);
    await grid.hold({ indicatorDelay: 0 });

    expect(await grid.holdMarkers()).toEqual({ ariaBusy: 'true', role: 'treegrid', held: true, spinner: true });

    await page.keyboard.press('ArrowDown');
    await page.keyboard.type('x');
    await grid.cell(3, 2).click();
    await grid.release();

    expect(await grid.holdMarkers()).toEqual({ ariaBusy: null, role: 'treegrid', held: false, spinner: false });
    expect(await grid.isEditorOpen()).toBe(false);
    expect(await grid.dataAt(1, 1)).toBe(1);

    await page.keyboard.press('ArrowDown');

    await expect.poll(() => grid.selection()).toEqual([[2, 1, 2, 1]]);
  });

  test('freezes the grid without the spinner when the hold asks for no indicator', async({ page }) => {
    await grid.select(1, 1);
    await grid.hold({ indicator: false });

    expect(await grid.holdMarkers()).toEqual({ ariaBusy: 'true', role: 'treegrid', held: true, spinner: false });

    await page.keyboard.press('ArrowDown');
    await grid.release();
    await page.keyboard.press('ArrowDown');

    await expect.poll(() => grid.selection()).toEqual([[2, 1, 2, 1]]);
  });

  test('lets Tab take the focus out of the grid during a hold', async({ page }) => {
    await grid.select(1, 1);
    await grid.hold();
    await page.keyboard.press('Tab');

    await expect(grid.afterButton).toBeFocused();
    expect(await grid.selection()).toEqual([[1, 1, 1, 1]]);
    expect(await grid.isOnHold()).toBe(true);
  });

  test('keeps an open editor open and read-only during a hold', async({ page }) => {
    await grid.select(1, 0);
    await page.keyboard.press('Enter');
    await expect(grid.editorField).toBeFocused();
    await page.keyboard.type('x');
    await expect(grid.editorField).toHaveValue('A2x');

    await grid.hold();

    await expect(grid.editorField).toHaveAttribute('readonly', '');

    await page.keyboard.type('yz');
    await grid.release();
    await page.keyboard.type('q');

    await expect(grid.editorField).toHaveValue('A2xq');
    await expect(grid.editorField).not.toHaveAttribute('readonly', '');
    expect(await grid.isEditorOpen()).toBe(true);
  });

  test('drops a key pressed while synchronous work blocks the page', async({ page }) => {
    await grid.select(1, 1);
    await grid.startBlockingWorkOnHold(400);
    await page.keyboard.press('ArrowDown');

    await expect.poll(() => grid.workResult()).toBe('done');
    expect(await grid.isOnHold()).toBe(false);

    await page.keyboard.press('ArrowDown');

    await expect.poll(() => grid.selection()).toEqual([[2, 1, 2, 1]]);
  });

  test('runs the clear-filters shortcut on hold and announces the rows shown', async({ page }) => {
    await grid.filterToOneRow();
    expect(await grid.countRows()).toBe(1);
    await grid.select(0, 0);
    await grid.clearHoldLog();

    await page.keyboard.press('Alt+A');

    await expect.poll(() => grid.holdLog()).toMatchObject([
      { hook: 'beforeHold', rows: 1 },
      { hook: 'afterHold', rows: 1 },
      { hook: 'afterRelease', rows: 12000 },
    ]);
    await expect(grid.politeAnnouncer).toHaveText('Rows shown: 12000');
  });

  test('runs a filter confirmed in the column menu on hold, with the menu closed', async({ page }) => {
    await grid.select(0, 0);
    await page.keyboard.press('Shift+Alt+ArrowDown');
    await expect(grid.filterOkButton).toBeVisible();
    await grid.clearValuesLink.focus();
    await page.keyboard.press('Enter');
    await grid.filterOkButton.focus();
    await page.keyboard.press('Enter');

    await expect.poll(() => grid.holdLog()).toMatchObject([
      { hook: 'beforeHold' },
      { hook: 'afterHold', rows: 12000, menuOpened: false },
      { hook: 'afterRelease', rows: 0, menuOpened: false },
    ]);
    await expect(grid.politeAnnouncer).toHaveText('Rows shown: 0');
    expect(await grid.isOnHold()).toBe(false);
  });

  test('runs a sort started from a column header on hold', async({ page }) => {
    await grid.select(-1, 0);
    await page.keyboard.press('Enter');

    await expect.poll(() => grid.holdLog()).toMatchObject([
      { hook: 'beforeHold', firstValue: 'A1' },
      { hook: 'afterHold', firstValue: 'A1' },
      { hook: 'afterRelease', firstValue: 'A1' },
    ]);
    expect(await grid.dataAt(1, 0)).toBe('A10');
  });
});
