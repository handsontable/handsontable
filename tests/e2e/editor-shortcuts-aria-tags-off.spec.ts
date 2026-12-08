import { test, expect } from '../fixtures/test';
import type { Page } from '@playwright/test';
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
 * Reads the last selection range as `[row, col, row2, col2]`.
 *
 * @param {Page} page The page under test.
 * @returns {Promise<number[] | undefined>}
 */
function selectedLast(page: Page): Promise<number[] | undefined> {
  return page.evaluate(() => (window as unknown as {
    hot: { getSelectedLast(): number[] | undefined };
  }).hot.getSelectedLast());
}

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
 * @param {Page} page The page under test.
 * @param {EditorRejectionPage} grid The page object.
 * @param {number} row The visual row index.
 * @param {number} col The visual column index.
 */
async function selectCellLeavingFocusOnBody(page: Page, grid: EditorRejectionPage, row: number, col: number) {
  await grid.selectCell(row, col);

  expect(await page.evaluate(() => ({
    focusOnBody: document.activeElement === document.body,
    activeScope: (window as unknown as {
      hot: { getFocusScopeManager(): { getActiveScopeId(): string | null } };
    }).hot.getFocusScopeManager().getActiveScopeId(),
  }))).toEqual({ focusOnBody: true, activeScope: null });
}

test.describe('An editor opened after an API selection, with ariaTags off', () => {
  let grid: EditorRejectionPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new EditorRejectionPage(page, theme, bundle);
    await grid.goto({ aria: 'off' });
  });

  test('text editor: End, ArrowLeft, and Home move the caret and keep the editor open', async({ page }) => {
    await selectCellLeavingFocusOnBody(page, grid, 0, COLUMN.text);
    await page.keyboard.press('Enter');
    await expect(grid.textField()).toBeFocused();

    await page.keyboard.press('Home');
    expect(await caret(grid)).toBe(0);

    await page.keyboard.press('End');
    expect(await caret(grid)).toBe(2);

    await page.keyboard.press('ArrowLeft');
    expect(await caret(grid)).toBe(1);

    expect(await grid.isEditorOpened()).toBe(true);
    expect(await selectedLast(page)).toEqual([0, COLUMN.text, 0, COLUMN.text]);
  });

  test('text editor: Escape closes the editor without saving', async({ page }) => {
    await selectCellLeavingFocusOnBody(page, grid, 0, COLUMN.text);
    await page.keyboard.press('Enter');
    await expect(grid.textField()).toBeFocused();
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type('x');

    await page.keyboard.press('Escape');

    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    expect(await grid.sourceAt(0, COLUMN.text)).toBe('ab');
    expect(await selectedLast(page)).toEqual([0, COLUMN.text, 0, COLUMN.text]);
  });

  test('text editor: Enter confirms, and a value the validator rejects keeps the editor open', async({ page }) => {
    await selectCellLeavingFocusOnBody(page, grid, 0, COLUMN.text);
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
    expect(await selectedLast(page)).toEqual([1, COLUMN.text, 1, COLUMN.text]);
  });

  test('select editor: ArrowDown changes the option and keeps the editor open', async({ page }) => {
    await selectCellLeavingFocusOnBody(page, grid, 0, COLUMN.select);
    await page.keyboard.press('Enter');
    await expect(grid.selectField()).toBeFocused();

    await page.keyboard.press('ArrowDown');

    expect(await grid.isEditorOpened()).toBe(true);
    expect(await grid.editorValue()).toBe('Closed');
    expect(await selectedLast(page)).toEqual([0, COLUMN.select, 0, COLUMN.select]);

    await page.keyboard.press('Enter');

    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    expect(await grid.sourceAt(0, COLUMN.select)).toBe('Closed');
  });

  test('select editor: Escape closes the editor without saving', async({ page }) => {
    await selectCellLeavingFocusOnBody(page, grid, 0, COLUMN.select);
    await page.keyboard.press('Enter');
    await expect(grid.selectField()).toBeFocused();
    await page.keyboard.press('ArrowDown');
    expect(await grid.editorValue()).toBe('Closed');

    await page.keyboard.press('Escape');

    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    expect(await grid.sourceAt(0, COLUMN.select)).toBe('Open');
    expect(await selectedLast(page)).toEqual([0, COLUMN.select, 0, COLUMN.select]);
  });

  test('multiselect editor: ArrowDown moves through the options and keeps the editor open', async({ page }) => {
    await selectCellLeavingFocusOnBody(page, grid, 0, COLUMN.multiselect);
    await page.keyboard.press('Enter');
    await expect(grid.multiselectSearch()).toBeFocused();

    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');

    await expect(grid.multiselectOption('Green')).toBeFocused();
    expect(await grid.isEditorOpened()).toBe(true);
    expect(await selectedLast(page)).toEqual([0, COLUMN.multiselect, 0, COLUMN.multiselect]);

    await page.keyboard.press('Escape');

    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    expect(await grid.sourceAt(0, COLUMN.multiselect)).toEqual(['Red']);
  });
});

test.describe('The comment editor opened after an API selection, with ariaTags off', () => {
  test('leaves the grid shortcuts working after it closes and a dialog comes and goes', async({
    page, theme, bundle,
  }) => {
    const grid = new EditorRejectionPage(page, theme, bundle);

    await grid.goto({ aria: 'off' });
    await page.evaluate(() => (window as unknown as {
      hot: { updateSettings(settings: object): void };
    }).hot.updateSettings({ comments: true, dialog: true }));

    await selectCellLeavingFocusOnBody(page, grid, 0, COLUMN.text);
    await page.keyboard.press('Control+Alt+m');
    await expect(page.locator('.htCommentTextArea')).toBeFocused();
    await page.keyboard.type('Note');
    await page.keyboard.press('Escape');
    await expect(page.locator('.htCommentTextArea')).toBeHidden();

    await page.evaluate(() => {
      const { hot } = window as unknown as {
        hot: { getPlugin(name: string): { show(options: object): void, hide(): void } };
      };

      hot.getPlugin('dialog').show({ content: 'Hello', closable: true });
      hot.getPlugin('dialog').hide();
    });

    await grid.selectCell(0, COLUMN.text);
    await page.keyboard.press('ArrowRight');

    expect(await selectedLast(page)).toEqual([0, COLUMN.date, 0, COLUMN.date]);
    expect(await page.evaluate(() => (window as unknown as {
      hot: { getShortcutManager(): { getActiveContextName(): string } };
    }).hot.getShortcutManager().getActiveContextName())).toBe('grid');
  });
});
