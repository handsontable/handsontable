import { test, expect, CROSS_BROWSER_TAG, CLIPBOARD_SHORTCUT_TAG } from '../fixtures/test';
import { CustomBaseEditorPage, COLUMN } from '../fixtures/pages/CustomBaseEditorPage';

/**
 * A custom editor built on `BaseEditor` the way the cell editor guide builds one, whose `open()` never
 * touches the shortcut manager, gets the editor shortcuts while it is open: Enter and Tab save, Escape cancels,
 * an arrow key moves the caret in an editor opened with Enter and saves in one opened by typing,
 * the keys the grid would take (select all, Backspace, Delete) stay in the field, and the focus goes back to
 * the cell when the editor closes.
 *
 * Fixture data: Priority (the guide's SelectEditor) holds `Medium`, `High`, `Low` and offers `Low`,
 * `Medium`, `High`, `Critical`; Owner (an input editor) holds `Ana Garcia`, `James Okafor`, `Li Wei`;
 * Status (a toggle editor whose focus sits on a `<button>`) holds `Open`, `Done`, `Open`.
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
    await expect(grid.cell(1, COLUMN.priority)).toBeFocused();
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
    await expect(grid.cell(1, COLUMN.owner)).toBeFocused();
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
    await expect(grid.cell(0, COLUMN.owner)).toBeFocused();
  });

  test('saves on Shift+Enter and moves the selection up', async({ page }) => {
    await grid.selectCell(1, COLUMN.owner);
    await page.keyboard.type('Maya Patel');
    await expect(grid.inputField()).toHaveValue('Maya Patel');

    await page.keyboard.press('Shift+Enter');

    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    expect(await grid.sourceAt(1, COLUMN.owner)).toBe('Maya Patel');
    expect(await grid.selected()).toEqual([[0, COLUMN.owner, 0, COLUMN.owner]]);
    await expect(grid.cell(0, COLUMN.owner)).toBeFocused();
  });

  test('saves on Shift+Tab and moves the selection to the previous column', async({ page }) => {
    await grid.selectCell(2, COLUMN.owner);
    await page.keyboard.type('Maya Patel');
    await expect(grid.inputField()).toHaveValue('Maya Patel');

    await page.keyboard.press('Shift+Tab');

    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    expect(await grid.sourceAt(2, COLUMN.owner)).toBe('Maya Patel');
    expect(await grid.selected()).toEqual([[2, COLUMN.priority, 2, COLUMN.priority]]);
    await expect(grid.cell(2, COLUMN.priority)).toBeFocused();
  });

  test('saves on PageDown and PageUp and moves the selection', async({ page }) => {
    await grid.selectCell(0, COLUMN.owner);
    await page.keyboard.type('Maya Patel');
    await page.keyboard.press('PageDown');

    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    expect(await grid.sourceAt(0, COLUMN.owner)).toBe('Maya Patel');
    expect(await grid.selected()).toEqual([[2, COLUMN.owner, 2, COLUMN.owner]]);

    await page.keyboard.press('Enter');
    await expect(grid.inputField()).toHaveValue('Li Wei');
    await page.keyboard.type(' Jr.');
    await page.keyboard.press('PageUp');

    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    expect(await grid.sourceAt(2, COLUMN.owner)).toBe('Li Wei Jr.');
    expect(await grid.selected()).toEqual([[0, COLUMN.owner, 0, COLUMN.owner]]);
  });

  test('saves to every selected cell on Ctrl/Cmd+Enter', async({ page }) => {
    await grid.selectRange(0, COLUMN.owner, 2, COLUMN.owner);
    await page.keyboard.type('Maya Patel');
    await expect(grid.inputField()).toHaveValue('Maya Patel');

    await page.keyboard.press('ControlOrMeta+Enter');

    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    expect(await grid.sourceAt(0, COLUMN.owner)).toBe('Maya Patel');
    expect(await grid.sourceAt(1, COLUMN.owner)).toBe('Maya Patel');
    expect(await grid.sourceAt(2, COLUMN.owner)).toBe('Maya Patel');
    expect(await grid.selected()).toEqual([[0, COLUMN.owner, 2, COLUMN.owner]]);
  });

  test('keeps Delete in the field', async({ page }) => {
    await grid.selectCell(2, COLUMN.owner);
    await page.keyboard.press('Enter');
    await expect(grid.inputField()).toBeFocused();
    await grid.placeInputCaret(0);

    await page.keyboard.press('Delete');

    await expect(grid.inputField()).toHaveValue('i Wei');
    expect(await grid.isEditorOpened()).toBe(true);
    expect(await grid.sourceAt(2, COLUMN.owner)).toBe('Li Wei');
  });

  test('gives the focus back to the cell on Escape when the editor holds it on a button', async({ page }) => {
    await grid.selectCell(0, COLUMN.status);
    await page.keyboard.press('Enter');
    await expect(grid.toggleButton()).toBeFocused();

    await page.keyboard.press('Escape');

    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    expect(await grid.sourceAt(0, COLUMN.status)).toBe('Open');
    await expect(grid.cell(0, COLUMN.status)).toBeFocused();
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
 * With `imeFastEdit` the grid is in the `mixed` focus mode, where Escape gives the focus back to the editor's
 * hidden field. An editor with no such field gets the cell instead.
 */
test.describe('A custom editor built on BaseEditor, with imeFastEdit', { tag: CROSS_BROWSER_TAG }, () => {
  let grid: CustomBaseEditorPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new CustomBaseEditorPage(page, theme, bundle);
    await grid.goto({ imeFastEdit: true });
  });

  test('gives the focus back to the cell on Escape when the editor has no field to refocus', async({ page }) => {
    const pageErrors: Error[] = [];

    page.on('pageerror', error => pageErrors.push(error));

    await grid.selectCell(1, COLUMN.status);
    await page.keyboard.press('Enter');
    await expect(grid.toggleButton()).toBeFocused();

    await page.keyboard.press('Escape');

    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    expect(await grid.sourceAt(1, COLUMN.status)).toBe('Done');
    await expect(grid.cell(1, COLUMN.status)).toBeFocused();
    expect(pageErrors).toEqual([]);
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
