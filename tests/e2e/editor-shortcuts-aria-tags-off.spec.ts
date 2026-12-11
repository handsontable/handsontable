import type { Locator } from '@playwright/test';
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

  test('closes on Escape without saving when the grid has no focus scope to activate', async({ page }) => {
    await grid.enableCommentsWithoutHeaders();

    await selectCellLeavingFocusOnBody(grid, 0, COLUMN.text);
    await page.keyboard.press('Control+Alt+m');
    await expect(page.locator('.htCommentTextArea')).toBeFocused();
    await page.keyboard.type('Note');
    await page.keyboard.press('Escape');

    await expect(page.locator('.htCommentTextArea')).toBeHidden();
    // Leaving the editor stores what it held when it opened (an empty comment), not the typed text.
    await expect.poll(() => grid.commentAt(0, COLUMN.text)).toBe('');
  });
});

test.describe('An application focus scope around the grid', { tag: CROSS_BROWSER_TAG }, () => {
  let grid: EditorRejectionPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new EditorRejectionPage(page, theme, bundle);
    await grid.goto();
  });

  test('gets Enter in its own field while a cell editor stays open', async({ page }) => {
    const appField = await grid.addAppScopeAroundGrid('app');

    await grid.cell(0, COLUMN.text).click();
    await page.keyboard.press('Enter');
    // The validator rejects `abx`, so the editor stays open when the click leaves it.
    await page.keyboard.type('x');
    await appField.click();
    await page.keyboard.press('Enter');

    expect(await grid.appEnterCount()).toBe(1);
    expect(await grid.isEditorOpened()).toBe(true);
    expect(await grid.sourceAt(0, COLUMN.text)).toBe('ab');
  });

  test('leaves the grid keys working after its field took them from an editor and a dialog came and went',
    async({ page }) => {
      // With ariaTags off the click, not a focus move, activates the grid scope, after the editor closed.
      await grid.goto({ aria: 'off' });
      await grid.enableCommentsAndDialog();
      const appField = await grid.addAppScopeAroundGrid();

      await grid.cell(0, COLUMN.text).click();
      await page.keyboard.press('Enter');
      // An application shortcut moves the focus into its field and leaves the editor open (a click there
      // would close it).
      await appField.focus();
      expect(await grid.isEditorOpened()).toBe(true);
      await grid.cell(1, COLUMN.text).click();
      await expect.poll(() => grid.isEditorOpened()).toBe(false);

      await grid.showAndHideDialog();
      await page.keyboard.press('ArrowDown');

      expect(await grid.shortcutsContext()).toBe('grid');
      expect(await grid.selectedLast()).toEqual([2, COLUMN.text, 2, COLUMN.text]);
    });

  test('gives the comment editor its keys when its field is clicked after a hover', async({ page }) => {
    await grid.enableCommentsAndDialog();
    await grid.keepSelectionOnOutsideClick();
    await grid.setComment(0, COLUMN.date, 'Due');
    const appField = await grid.addAppScopeAroundGrid();

    await grid.selectCell(0, COLUMN.text);
    await appField.click();
    await grid.cell(0, COLUMN.date).hover();

    const field = page.locator('.htCommentTextArea');

    await expect(field).toBeVisible();
    await field.click();
    await expect(field).toBeFocused();
    await page.keyboard.press('ArrowDown');

    await expect(field).toBeFocused();
    expect(await grid.selectedLast()).toEqual([0, COLUMN.text, 0, COLUMN.text]);
    expect(await grid.shortcutsContext()).toBe('plugin:comments');
  });

  /**
   * With `navigableHeaders` and no headers the grid's own scope is disabled. Selects a cell, moves the
   * keyboard to the application's field, and opens the comment of another cell by a hover and a click on its
   * field, then types after the comment.
   *
   * @param {Locator} appField The application's field.
   */
  async function editCommentFromAppScope(appField: Locator) {
    const field = grid.page.locator('.htCommentTextArea');

    await grid.setComment(0, COLUMN.date, 'Due');
    await grid.selectCell(0, COLUMN.text);
    await appField.click();
    expect(await grid.activeScopeId()).toBe('app');
    await grid.cell(0, COLUMN.date).hover();
    await expect(field).toBeVisible();
    await field.click();
    await expect(field).toBeFocused();
    await grid.page.keyboard.press('End');
    await grid.page.keyboard.type('!');

    expect(await grid.isListening()).toBe(true);
    expect(await grid.shortcutsContext()).toBe('plugin:comments');
  }

  // A scope around the grid's element leaves out the portal the comment editor lives in, so the editor's field
  // takes the keyboard from it. A scope on `document.body` holds the portal too: it guards against a fix that
  // deactivates the application scope first, which made the field's `focusin` activate it again and take the
  // context from the editor.
  for (const { placement, title } of [
    { placement: 'around-grid', title: 'around the grid, without its portal' },
    { placement: 'body', title: 'on the document body' },
  ] as const) {
    test.describe(`with the grid scope disabled and the application scope ${title}`, () => {
      let appField: Locator;

      test.beforeEach(async() => {
        await grid.enableCommentsWithoutHeaders();
        await grid.keepSelectionOnOutsideClick();
        appField = await grid.addAppScope(placement);
      });

      test('saves the comment on Ctrl+Enter', async({ page }) => {
        await editCommentFromAppScope(appField);
        await page.keyboard.press('ControlOrMeta+Enter');

        await expect(page.locator('.htCommentTextArea')).toBeHidden();
        await expect.poll(() => grid.commentAt(0, COLUMN.date)).toBe('Due!');
        expect(await grid.isEditorOpened()).toBe(false);
        expect(await grid.sourceAt(0, COLUMN.text)).toBe('ab');

        await expect(grid.cell(0, COLUMN.text)).toBeFocused();
        await page.keyboard.press('ArrowDown');
        expect(await grid.selectedLast()).toEqual([1, COLUMN.text, 1, COLUMN.text]);
      });

      test('closes the comment editor on Escape without saving', async({ page }) => {
        await editCommentFromAppScope(appField);
        await page.keyboard.press('Escape');

        await expect(page.locator('.htCommentTextArea')).toBeHidden();
        await expect.poll(() => grid.commentAt(0, COLUMN.date)).toBe('Due');
        expect(await grid.isEditorOpened()).toBe(false);
        expect(await grid.sourceAt(0, COLUMN.text)).toBe('ab');

        await expect(grid.cell(0, COLUMN.text)).toBeFocused();
        await page.keyboard.press('ArrowDown');
        expect(await grid.selectedLast()).toEqual([1, COLUMN.text, 1, COLUMN.text]);
      });

      test('opens the comment on Ctrl+Alt+M from the application field and saves it on Ctrl+Enter',
        async({ page }) => {
          const field = page.locator('.htCommentTextArea');

          await grid.setComment(0, COLUMN.date, 'Due');
          await grid.selectCell(0, COLUMN.date);
          await appField.click();
          expect(await grid.activeScopeId()).toBe('app');

          await page.keyboard.press('Control+Alt+m');
          await expect(field).toBeFocused();
          await page.keyboard.press('End');
          await page.keyboard.type('!');

          expect(await grid.isListening()).toBe(true);
          expect(await grid.shortcutsContext()).toBe('plugin:comments');

          await page.keyboard.press('ControlOrMeta+Enter');

          await expect(field).toBeHidden();
          await expect.poll(() => grid.commentAt(0, COLUMN.date)).toBe('Due!');
          await expect(grid.cell(0, COLUMN.date)).toBeFocused();
          await page.keyboard.press('ArrowDown');
          expect(await grid.selectedLast()).toEqual([1, COLUMN.date, 1, COLUMN.date]);
        });
    });
  }

  test('gives the grid its keys back when a cell is clicked after a toolbar scope with its own context',
    async({ page }) => {
      await grid.enableCommentsWithoutHeaders();
      const appField = await grid.addAppScope('toolbar', 'app');

      await appField.click();
      expect(await grid.activeScopeId()).toBe('app');
      expect(await grid.shortcutsContext()).toBe('app');

      await grid.cell(1, COLUMN.text).click();
      await page.keyboard.press('ArrowDown');

      expect(await grid.isListening()).toBe(true);
      expect(await grid.shortcutsContext()).toBe('grid');
      expect(await grid.selectedLast()).toEqual([2, COLUMN.text, 2, COLUMN.text]);
    });

  test('stops the grid keys once the focus moves to a page field after a cell click', async({ page }) => {
    await grid.enableCommentsWithoutHeaders();
    const appField = await grid.addAppScope('toolbar');
    const pageField = await grid.addPageField();

    await appField.click();
    await grid.cell(0, COLUMN.text).click();
    expect(await grid.isListening()).toBe(true);

    await pageField.focus();
    await page.keyboard.press('Backspace');

    expect(await grid.isListening()).toBe(false);
    expect(await grid.sourceAt(0, COLUMN.text)).toBe('ab');
  });

  test('keeps the grid listening when a header of a grid with no rows is clicked', async() => {
    // With no cells drawn the grid's focus scope is disabled, as with `navigableHeaders` and no headers.
    await grid.loadNoRows();
    const appField = await grid.addAppScope('toolbar', 'app');

    await appField.click();
    expect(await grid.activeScopeId()).toBe('app');

    await grid.columnHeader('Code').click();

    expect(await grid.activeScopeId()).toBeNull();
    expect(await grid.isListening()).toBe(true);
    expect(await grid.shortcutsContext()).toBe('grid');
  });
});
