import { test, expect, CROSS_BROWSER_TAG } from '../fixtures/test';
import { EditorRejectionPage, COLUMN } from '../fixtures/pages/EditorRejectionPage';

/**
 * With `ariaTags: false`, a selection made through the API leaves the browser focus on `body`, so the grid's
 * focus scope is first activated by the editor's own field taking the focus. The editor keeps its shortcuts
 * there, as it does after a click or with `ariaTags: true`: the caret keys move the caret, Escape cancels and
 * Enter saves, and none of them moves the selection while the editor is open.
 *
 * Fixture data: row 0 holds `ab` in the text column, which accepts fewer than three characters, and `Open` in
 * the select column, whose options are `Open`, `Closed`, and `Archived`.
 */

/**
 * Reads the caret position in the text editor's field.
 *
 * @param {EditorRejectionPage} grid The page object.
 * @returns {Promise<number | null>}
 */
function caret(grid: EditorRejectionPage): Promise<number | null> {
  return grid.textField().evaluate(field => (field as HTMLTextAreaElement).selectionStart);
}

/**
 * Selects a cell through the API and checks the state the bug needs: the focus stays on `body` and no focus
 * scope is active yet, so the editor's field taking the focus is the scope's first activation.
 *
 * @param {EditorRejectionPage} grid The page object.
 * @param {number} row The visual row index.
 * @param {number} col The visual column index.
 */
async function selectCellLeavingFocusOnBody(grid: EditorRejectionPage, row: number, col: number) {
  await grid.selectCell(row, col);

  expect(await grid.focusState()).toEqual({ focusOnBody: true, activeScope: null });
}

test.describe('An editor opened after an API selection, with ariaTags off', { tag: CROSS_BROWSER_TAG }, () => {
  let grid: EditorRejectionPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new EditorRejectionPage(page, theme, bundle);
    await grid.goto({ aria: 'off' });
  });

  test('text editor: End, ArrowLeft, and Home move the caret and keep the editor open', async({ page }) => {
    await selectCellLeavingFocusOnBody(grid, 0, COLUMN.text);
    await page.keyboard.press('Enter');
    await expect(grid.textField()).toBeFocused();

    await page.keyboard.press('Home');
    expect(await caret(grid)).toBe(0);

    await page.keyboard.press('End');
    expect(await caret(grid)).toBe(2);

    await page.keyboard.press('ArrowLeft');
    expect(await caret(grid)).toBe(1);

    expect(await grid.isEditorOpened()).toBe(true);
    expect(await grid.selectedLast()).toEqual([0, COLUMN.text, 0, COLUMN.text]);
  });

  test('text editor: Escape closes the editor without saving', async({ page }) => {
    await selectCellLeavingFocusOnBody(grid, 0, COLUMN.text);
    await page.keyboard.press('Enter');
    await expect(grid.textField()).toBeFocused();
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type('x');

    await page.keyboard.press('Escape');

    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    expect(await grid.sourceAt(0, COLUMN.text)).toBe('ab');
    expect(await grid.selectedLast()).toEqual([0, COLUMN.text, 0, COLUMN.text]);
  });

  test('text editor: Enter confirms, and a value the validator rejects keeps the editor open', async({ page }) => {
    await selectCellLeavingFocusOnBody(grid, 0, COLUMN.text);
    await page.keyboard.press('Enter');
    await expect(grid.textField()).toBeFocused();
    await page.keyboard.press('End');
    await page.keyboard.type('c');
    await expect(grid.textField()).toHaveValue('abc');

    const answersBefore = await grid.validatedCount();

    await page.keyboard.press('Enter');

    await expect.poll(() => grid.validatedCount()).toBeGreaterThan(answersBefore);
    expect(await grid.isEditorOpened()).toBe(true);
    await expect(grid.textField()).toHaveValue('abc');
    expect(await grid.sourceAt(0, COLUMN.text)).toBe('ab');

    await page.keyboard.press('Backspace');
    await page.keyboard.press('Enter');

    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    expect(await grid.sourceAt(0, COLUMN.text)).toBe('ab');
    expect(await grid.selectedLast()).toEqual([1, COLUMN.text, 1, COLUMN.text]);
  });

  test('text editor: Tab confirms, and a value the validator rejects keeps the editor open', async({ page }) => {
    await selectCellLeavingFocusOnBody(grid, 0, COLUMN.text);
    await page.keyboard.press('Enter');
    await expect(grid.textField()).toBeFocused();
    await page.keyboard.press('End');
    await page.keyboard.type('c');

    const answersBefore = await grid.validatedCount();

    await page.keyboard.press('Tab');

    await expect.poll(() => grid.validatedCount()).toBeGreaterThan(answersBefore);
    expect(await grid.isEditorOpened()).toBe(true);
    await expect(grid.textField()).toHaveValue('abc');
    expect(await grid.selectedLast()).toEqual([0, COLUMN.text, 0, COLUMN.text]);

    await page.keyboard.press('Backspace');
    await page.keyboard.press('Tab');

    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    expect(await grid.sourceAt(0, COLUMN.text)).toBe('ab');
    expect(await grid.selectedLast()).toEqual([0, COLUMN.date, 0, COLUMN.date]);
  });

  test('select editor: ArrowDown changes the option and keeps the editor open', async({ page }) => {
    await selectCellLeavingFocusOnBody(grid, 0, COLUMN.select);
    await page.keyboard.press('Enter');
    await expect(grid.selectField()).toBeFocused();

    await page.keyboard.press('ArrowDown');

    expect(await grid.isEditorOpened()).toBe(true);
    expect(await grid.editorValue()).toBe('Closed');
    expect(await grid.selectedLast()).toEqual([0, COLUMN.select, 0, COLUMN.select]);

    await page.keyboard.press('Enter');

    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    expect(await grid.sourceAt(0, COLUMN.select)).toBe('Closed');
  });

  test('select editor: Escape closes the editor without saving', async({ page }) => {
    await selectCellLeavingFocusOnBody(grid, 0, COLUMN.select);
    await page.keyboard.press('Enter');
    await expect(grid.selectField()).toBeFocused();
    await page.keyboard.press('ArrowDown');
    expect(await grid.editorValue()).toBe('Closed');

    await page.keyboard.press('Escape');

    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    expect(await grid.sourceAt(0, COLUMN.select)).toBe('Open');
    expect(await grid.selectedLast()).toEqual([0, COLUMN.select, 0, COLUMN.select]);
  });

  test('multiselect editor: ArrowDown moves through the options and keeps the editor open', async({ page }) => {
    await selectCellLeavingFocusOnBody(grid, 0, COLUMN.multiselect);
    await page.keyboard.press('Enter');
    await expect(grid.multiselectSearch()).toBeFocused();

    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');

    await expect(grid.multiselectOption('Green')).toBeFocused();
    expect(await grid.isEditorOpened()).toBe(true);
    expect(await grid.selectedLast()).toEqual([0, COLUMN.multiselect, 0, COLUMN.multiselect]);

    await page.keyboard.press('Escape');

    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    expect(await grid.sourceAt(0, COLUMN.multiselect)).toEqual(['Red']);
  });
});

test.describe('The comment editor opened after an API selection, with ariaTags off', { tag: CROSS_BROWSER_TAG }, () => {
  let grid: EditorRejectionPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new EditorRejectionPage(page, theme, bundle);
    await grid.goto({ aria: 'off' });
  });

  test('leaves the grid shortcuts working after it closes and a dialog comes and goes', async({ page }) => {
    await grid.enableCommentsAndDialog();

    await selectCellLeavingFocusOnBody(grid, 0, COLUMN.text);
    await page.keyboard.press('Control+Alt+m');
    await expect(page.locator('.htCommentTextArea')).toBeFocused();
    await page.keyboard.type('Note');
    await page.keyboard.press('Escape');
    await expect(page.locator('.htCommentTextArea')).toBeHidden();
    // The hidden field gives the focus up at the next rendering update. The dialog must come after that, so
    // the focus left no scope active and the dialog's scope is the next one the manager activates.
    await grid.waitForFocusOnBody();

    await grid.showAndHideDialog();

    await grid.selectCell(0, COLUMN.text);
    await page.keyboard.press('ArrowRight');

    expect(await grid.selectedLast()).toEqual([0, COLUMN.date, 0, COLUMN.date]);
    expect(await grid.shortcutsContext()).toBe('grid');
  });

  test('keeps its keys when the field is clicked after a hover shows the comment', async({ page }) => {
    await grid.enableCommentsAndDialog();
    await grid.setComment(0, COLUMN.date, 'Due');

    await selectCellLeavingFocusOnBody(grid, 0, COLUMN.text);
    await grid.cell(0, COLUMN.date).hover();

    const field = page.locator('.htCommentTextArea');

    await expect(field).toBeVisible();
    await field.click();
    await expect(field).toBeFocused();
    await page.keyboard.press('End');
    await page.keyboard.type('!');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowDown');

    await expect(field).toBeFocused();
    expect(await grid.selectedLast()).toEqual([0, COLUMN.text, 0, COLUMN.text]);
    expect(await grid.shortcutsContext()).toBe('plugin:comments');
  });

  test('keeps the grid listening when the grid has no focus scope to activate', async({ page }) => {
    await grid.enableCommentsWithoutHeaders();

    await selectCellLeavingFocusOnBody(grid, 0, COLUMN.text);
    await page.keyboard.press('Control+Alt+m');
    await expect(page.locator('.htCommentTextArea')).toBeFocused();
    await page.keyboard.type('Note');

    expect(await grid.isListening()).toBe(true);

    await page.keyboard.press('ControlOrMeta+Enter');

    await expect(page.locator('.htCommentTextArea')).toBeHidden();
    await expect.poll(() => grid.commentAt(0, COLUMN.text)).toBe('Note');
  });
});
