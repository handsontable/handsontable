import { test, expect, CROSS_BROWSER_TAG, CLIPBOARD_SHORTCUT_TAG } from '../fixtures/test';
import { CustomBaseEditorPage, COLUMN } from '../fixtures/pages/CustomBaseEditorPage';

/**
 * A custom editor built on `BaseEditor` the way the cell editor guide builds one, whose `open()` never
 * touches the shortcut manager, gets the editor shortcuts while it is open: Enter and Tab save, Escape cancels,
 * an arrow key moves the caret in an editor opened with Enter and saves in one opened by typing,
 * and the keys the grid would take (select all, Backspace) stay in the field.
 *
 * Fixture data: Priority (the guide's SelectEditor) holds `Medium`, `High`, `Low` and offers `Low`,
 * `Medium`, `High`, `Critical`; Owner (an input editor) holds `Ana Garcia`, `James Okafor`, `Li Wei`.
 */
test.describe('A custom editor built on BaseEditor', { tag: CROSS_BROWSER_TAG }, () => {
  let grid: CustomBaseEditorPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new CustomBaseEditorPage(page, theme, bundle);
    await grid.goto();
  });

  test('saves on Enter and moves the selection down, keeping its own arrow keys', async({ page }) => {
    await grid.selectCell(0, COLUMN.priority);
    await page.keyboard.press('Enter');
    await expect(grid.selectField()).toBeFocused();
    await expect(grid.selectField()).toHaveValue('Medium');

    // The guide's beforeKeyDown override moves through the options.
    await page.keyboard.press('ArrowDown');
    await expect(grid.selectField()).toHaveValue('High');
    await page.keyboard.press('ArrowDown');
    await expect(grid.selectField()).toHaveValue('Critical');
    await page.keyboard.press('ArrowUp');
    await expect(grid.selectField()).toHaveValue('High');

    await page.keyboard.press('Enter');

    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    expect(await grid.sourceAt(0, COLUMN.priority)).toBe('High');
    expect(await grid.selected()).toEqual([[1, COLUMN.priority, 1, COLUMN.priority]]);
  });

  test('cancels on Escape and keeps the stored value', async({ page }) => {
    await grid.selectCell(1, COLUMN.owner);
    await page.keyboard.press('Enter');
    await expect(grid.inputField()).toBeFocused();

    await page.keyboard.type(' Jr.');
    await expect(grid.inputField()).toHaveValue('James Okafor Jr.');
    await page.keyboard.press('Escape');

    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    expect(await grid.sourceAt(1, COLUMN.owner)).toBe('James Okafor');
    expect(await grid.selected()).toEqual([[1, COLUMN.owner, 1, COLUMN.owner]]);
  });

  test('saves on Tab and moves the selection to the next column', async({ page }) => {
    await grid.selectCell(0, COLUMN.priority);
    await page.keyboard.press('Enter');
    await expect(grid.selectField()).toBeFocused();

    await page.keyboard.press('ArrowDown');
    await expect(grid.selectField()).toHaveValue('High');
    await page.keyboard.press('Tab');

    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    expect(await grid.sourceAt(0, COLUMN.priority)).toBe('High');
    expect(await grid.selected()).toEqual([[0, COLUMN.owner, 0, COLUMN.owner]]);
  });

  test('keeps ArrowLeft and ArrowRight in the field in an editor opened with Enter', async({ page }) => {
    await grid.selectCell(1, COLUMN.owner);
    await page.keyboard.press('Enter');
    await expect(grid.inputField()).toBeFocused();
    await grid.placeInputCaret('James Okafor'.length);

    await page.keyboard.press('ArrowLeft');
    expect(await grid.inputSelection()).toEqual(['James Okafor'.length - 1, 'James Okafor'.length - 1]);
    expect(await grid.isEditorOpened()).toBe(true);
    expect(await grid.selected()).toEqual([[1, COLUMN.owner, 1, COLUMN.owner]]);

    await page.keyboard.press('ArrowRight');
    expect(await grid.inputSelection()).toEqual(['James Okafor'.length, 'James Okafor'.length]);
    expect(await grid.isEditorOpened()).toBe(true);
    expect(await grid.selected()).toEqual([[1, COLUMN.owner, 1, COLUMN.owner]]);
    await expect(grid.inputField()).toBeFocused();
  });

  test('saves on an arrow key and moves the selection in an editor opened by typing', async({ page }) => {
    await grid.selectCell(0, COLUMN.owner);
    await page.keyboard.type('Maya Patel');
    await expect(grid.inputField()).toBeFocused();
    await expect(grid.inputField()).toHaveValue('Maya Patel');

    await page.keyboard.press('ArrowDown');

    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    expect(await grid.sourceAt(0, COLUMN.owner)).toBe('Maya Patel');
    expect(await grid.selected()).toEqual([[1, COLUMN.owner, 1, COLUMN.owner]]);
  });
});

/**
 * Select all is a native editing command, which Linux WebKit does not run on a real shortcut, so these tests
 * stay off the WebKit leg (`CLIPBOARD_SHORTCUT_TAG`).
 */
test.describe('A custom editor built on BaseEditor, editing keys', { tag: [CROSS_BROWSER_TAG, CLIPBOARD_SHORTCUT_TAG] }, () => {
  let grid: CustomBaseEditorPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new CustomBaseEditorPage(page, theme, bundle);
    await grid.goto();
  });

  test('keeps select all and Backspace in the field', async({ page }) => {
    await grid.selectCell(2, COLUMN.owner);
    await page.keyboard.press('Enter');
    await expect(grid.inputField()).toBeFocused();

    await page.keyboard.press('Backspace');
    await expect(grid.inputField()).toHaveValue('Li We');
    expect(await grid.isEditorOpened()).toBe(true);
    expect(await grid.sourceAt(2, COLUMN.owner)).toBe('Li Wei');

    await page.keyboard.press('ControlOrMeta+A');
    expect(await grid.inputSelection()).toEqual([0, 'Li We'.length]);
    expect(await grid.selected()).toEqual([[2, COLUMN.owner, 2, COLUMN.owner]]);

    await page.keyboard.type('Ana Garcia');
    await page.keyboard.press('Enter');

    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    expect(await grid.sourceAt(2, COLUMN.owner)).toBe('Ana Garcia');
  });
});
