import { test, expect, THEMES_TAG, BUNDLES_TAG } from '../fixtures/test';
import { GridHoldPage } from '../fixtures/pages/GridHoldPage';
import { LicenseBrandingPage, INSTANT } from '../fixtures/pages/LicenseBrandingPage';

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

test.describe('user actions that run while the grid is on hold', { tag: [THEMES_TAG, BUNDLES_TAG] }, () => {
  let grid: GridHoldPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new GridHoldPage(page, theme, bundle);
  });

  test('runs a paste made with the keyboard on hold', async({ page }) => {
    await grid.goto();
    await grid.select(0, 0);
    await grid.writeClipboard('P1\tP2');
    await page.keyboard.press('ControlOrMeta+V');

    await expect.poll(() => grid.holdLog()).toMatchObject([
      { hook: 'beforeHold', firstValue: 'A1' },
      { hook: 'afterHold', firstValue: 'A1' },
      { hook: 'afterRelease', firstValue: 'P1' },
    ]);
    expect(await grid.dataAt(0, 1)).toBe('P2');
    expect(await grid.isOnHold()).toBe(false);
  });

  test('keeps a write made through the data API synchronous, and runs its undo shortcut on hold', async({ page }) => {
    await grid.goto();
    await grid.setDataAt(0, 0, 'changed');

    expect(await grid.dataAt(0, 0)).toBe('changed');
    expect(await grid.holdLog()).toEqual([]);

    await grid.select(0, 0);
    await page.keyboard.press('ControlOrMeta+Z');

    await expect.poll(() => grid.holdLog()).toMatchObject([
      { hook: 'beforeHold', firstValue: 'changed' },
      { hook: 'afterHold', firstValue: 'changed' },
      { hook: 'afterRelease', firstValue: 'A1' },
    ]);
  });

  test('runs a row insert picked in the context menu on hold, with the menu closed', async({ page }) => {
    await grid.goto();
    await grid.select(2, 0);
    await page.keyboard.press('Shift+F10');
    await expect(grid.contextMenu).toBeVisible();
    await expect.poll(() => grid.contextMenuSelectedKey()).toBe('row_above');
    await page.keyboard.press('Enter');

    await expect.poll(() => grid.holdLog()).toMatchObject([
      { hook: 'beforeHold', rows: 12000 },
      { hook: 'afterHold', rows: 12000, contextMenuOpened: false },
      { hook: 'afterRelease', rows: 12001, contextMenuOpened: false },
    ]);
    expect(await grid.dataAt(2, 0)).toBe(null);
    expect(await grid.dataAt(3, 0)).toBe('A3');
  });

  test('saves an edit of a cell that 11,999 formulas read on hold', async({ page }) => {
    await grid.goto('formulas');
    await grid.select(0, 0);
    await page.keyboard.type('5');
    await page.keyboard.press('Enter');

    await expect.poll(() => grid.holdLog()).toMatchObject([
      { hook: 'beforeHold', firstValue: 1, secondRowValue: 2 },
      { hook: 'afterHold', firstValue: 1, secondRowValue: 2 },
      { hook: 'afterRelease', secondRowValue: 6, sweepInProgress: false },
    ]);
    expect(await grid.isEditorOpen()).toBe(false);
    expect(await grid.isOnHold()).toBe(false);
  });

  test('closes the editor of an edit saved on hold, saves it once and moves the focus as a plain edit does', async({
    page,
  }) => {
    await grid.goto('formulas');
    await grid.select(0, 0);
    await page.keyboard.press('Enter');
    await expect.poll(() => grid.isEditorOpen()).toBe(true);
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type('5');
    await page.keyboard.press('Enter');

    await expect.poll(async() => (await grid.holdLog()).map(entry => entry.hook))
      .toEqual(['beforeHold', 'afterHold', 'afterRelease']);
    expect(await grid.editLog()).toEqual([
      { hook: 'beforeChange', onHold: true, editorOpened: false, focusTag: 'TD', focusInGrid: true },
      { hook: 'afterChange', onHold: true, editorOpened: false, focusTag: 'TD', focusInGrid: true },
    ]);
    expect(String(await grid.dataAt(0, 0))).toBe('5');
    expect(await grid.selection()).toEqual([[1, 0, 1, 0]]);
    expect(await grid.isEditorOpen()).toBe(false);
    await expect.poll(() => grid.focusedElement()).toEqual({ tag: 'TD', inGrid: true });

    await page.keyboard.press('ControlOrMeta+Z');

    await expect.poll(() => grid.dataAt(0, 0)).toBe(1);
  });

  test('stays on hold until a column size sweep that ran when the hold began has ended', async() => {
    await grid.goto('autosize');

    expect(await grid.holdDuringSweep()).toEqual({
      sweepAtHold: true,
      heldAfterRelease: true,
      sweepAtRelease: false,
    });
  });

  test('saves an edit of a cell that no formula reads at once, with no hold', async({ page }) => {
    await grid.goto('formulas');
    await grid.select(1, 0);
    await page.keyboard.type('9');
    await page.keyboard.press('Enter');

    await expect.poll(() => grid.selection()).toEqual([[2, 0, 2, 0]]);
    expect(String(await grid.dataAt(1, 0))).toBe('9');
    expect(await grid.holdLog()).toEqual([]);
  });
});

test.describe('editors and scrolling during a hold', { tag: [THEMES_TAG, BUNDLES_TAG] }, () => {
  let grid: GridHoldPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new GridHoldPage(page, theme, bundle);
  });

  test('keeps a select editor open and unchanged', async({ page }) => {
    await grid.goto('editors');
    await grid.select(0, 1);
    await page.keyboard.press('Enter');
    await expect(grid.selectEditor).toBeVisible();

    await grid.hold();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await grid.beforeButton.click();
    await grid.release();

    await expect(grid.selectEditor).toBeVisible();
    await expect(grid.selectEditor).toHaveValue('one');
    expect(await grid.dataAt(0, 1)).toBe('one');
  });

  test('keeps a dropdown editor open with its list visible and takes no choice from it', async({ page }) => {
    await grid.goto('editors');
    await grid.select(0, 2);
    await page.keyboard.press('Enter');
    await expect(grid.dropdownChoice('green')).toBeVisible();

    await grid.hold();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await grid.dropdownChoice('green').click({ force: true });

    await expect(grid.dropdownChoice('green')).toBeVisible();
    expect(await grid.dataAt(0, 2)).toBe('red');

    await grid.release();

    expect(await grid.isEditorOpen()).toBe(true);
    expect(await grid.dataAt(0, 2)).toBe('red');
  });

  test('keeps a date editor open and takes no value typed into it', async({ page }) => {
    await grid.goto('editors');
    await grid.select(0, 3);
    await page.keyboard.press('Enter');
    await expect(grid.dateEditor).toBeFocused();
    await expect(grid.dateEditor).toHaveValue('2026-01-15');

    await grid.hold();
    await page.keyboard.type('03');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Enter');
    await grid.release();

    await expect(grid.dateEditor).toHaveValue('2026-01-15');
    expect(await grid.isEditorOpen()).toBe(true);
    expect(await grid.dataAt(0, 3)).toBe('2026-01-15');
  });

  test('does not toggle a checkbox cell with the keyboard or the mouse', async({ page }) => {
    await grid.goto('editors');
    await grid.select(0, 4);
    await grid.hold();
    await page.keyboard.press('Space');
    await page.keyboard.press('Enter');

    const center = await grid.cellCenter(0, 4);

    await page.mouse.click(center.x, center.y);
    await grid.release();

    expect(await grid.dataAt(0, 4)).toBe(false);

    await page.keyboard.press('Space');

    await expect.poll(() => grid.dataAt(0, 4)).toBe(true);
  });

  test('keeps the selection and an open editor when the user clicks outside the grid', async({ page }) => {
    await grid.goto();
    await grid.select(1, 0);
    await page.keyboard.press('Enter');
    await page.keyboard.type('x');
    await grid.hold();
    await grid.beforeButton.click();
    await grid.release();

    expect(await grid.isEditorOpen()).toBe(true);
    await expect(grid.editorField).toHaveValue('A2x');
    expect(await grid.dataAt(1, 0)).toBe('A2');
  });

  test('scrolls with the wheel', async({ page }) => {
    await grid.goto();
    await grid.select(1, 1);
    await grid.hold();

    const center = await grid.cellCenter(2, 1);

    await page.mouse.move(center.x, center.y);
    await page.mouse.wheel(0, 300);

    await expect.poll(() => grid.scrollTop()).toBe(300);
    expect(await grid.isOnHold()).toBe(true);
    expect(await grid.selection()).toEqual([[1, 1, 1, 1]]);
  });
});

test.describe('the spinner of the on-hold state', { tag: [THEMES_TAG, BUNDLES_TAG] }, () => {
  test('spins in the corner cell, and stands still when the user asks for reduced motion', async({
    page, theme, bundle,
  }) => {
    const grid = new GridHoldPage(page, theme, bundle);

    await grid.goto();
    await grid.hold({ indicatorDelay: 0 });

    expect(await grid.cornerPseudoStyles()).toMatchObject({
      spinnerContent: '""',
      spinnerAnimation: 'ht-on-hold-spin',
      spinnerWidth: 14,
      glyphContent: 'none',
    });

    await page.emulateMedia({ reducedMotion: 'reduce' });

    expect(await grid.cornerPseudoStyles()).toMatchObject({ spinnerContent: '""', spinnerAnimation: 'none' });
  });

  test('takes turns with the license badge of a trial, and stands beside it without motion', async({ page, theme, bundle }) => {
    const license = new LicenseBrandingPage(page, theme, bundle);
    const grid = new GridHoldPage(page, theme, bundle);

    await license.goto(INSTANT.duringTrial);
    await grid.hold({ indicatorDelay: 0 });

    const styles = await grid.cornerPseudoStyles();

    expect(styles).toMatchObject({
      spinnerContent: '""',
      glyphContent: '""',
      spinnerAnimation: 'ht-on-hold-spin, ht-on-hold-swap-spinner',
      glyphAnimation: 'ht-on-hold-swap-badge',
    });
    expect(styles.glyphWidth).toBeGreaterThan(0);
    expect(styles.spinnerWidth).toBeGreaterThan(0);
    expect(styles.spinnerStart).toBe(styles.glyphStart);

    await page.emulateMedia({ reducedMotion: 'reduce' });

    const still = await grid.cornerPseudoStyles();

    expect(still).toMatchObject({ spinnerAnimation: 'none', glyphAnimation: 'none' });
    expect(parseFloat(still.spinnerStart)).toBeGreaterThanOrEqual(parseFloat(still.glyphStart) + still.glyphWidth);
  });
});
