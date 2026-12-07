import { test, expect } from '../fixtures/test';
import { AutocompleteEditorGridPage } from '../fixtures/pages/AutocompleteEditorGridPage';

const CHOICES = ['yellow', 'red', 'orange', 'green', 'blue', 'gray', 'black',
  'white', 'purple', 'lime', 'olive', 'cyan'];

/**
 * `imeFastEdit` on an `autocomplete` column. The editor's input has to hold the browser focus from the
 * moment a cell is selected and through the editing that follows: an input that loses the focus while
 * characters are entered breaks the IME composition of Asian-language users.
 *
 * The focus manager moves the focus with a debounced `select()` once the selection ends, so the specs wait
 * for it to arrive with `expectFieldFocused()`. A focus that left and came back a moment later passes a
 * focus check, so the typing case counts the input's `focusout` events instead. Focus and DOM identity do
 * not depend on the theme or the bundle, so the spec declares no leg tags and runs on `e2e-main`.
 */
test.describe('imeFastEdit with the autocomplete editor', () => {
  let grid: AutocompleteEditorGridPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new AutocompleteEditorGridPage(page, theme, bundle);
    await grid.goto();
    await grid.buildGrid({
      data: [['one', 'two'], ['three', 'four']],
      columns: [{ type: 'autocomplete', source: CHOICES }, {}],
      imeFastEdit: true,
    });
  });

  // Selecting the cell hands the browser focus to the editor's input without opening the editor, so an IME
  // can start composing at once.
  test('moves the focus to the editor input when a cell is selected, without opening the editor', async() => {
    await grid.selectCell(0, 0);

    await grid.expectFieldFocused();
    expect(await grid.isEditorOpened()).toBe(false);
    // Positive control: the wait above proved the focus arrived. Now let frames pass and look again.
    expect(await grid.fieldKeepsFocusAcrossFrames()).toBe(true);
  });

  // `selectCell()` with `changeListener` off is how an application selects a cell while another element has
  // the focus: the grid does not start to listen, and the input still has to get the focus.
  test('moves the focus to the editor input when a cell is selected without the grid listening', async() => {
    await grid.selectCellWithoutListening(0, 0);

    await grid.expectFieldFocused();
    expect(await grid.isEditorOpened()).toBe(false);
    expect(await grid.fieldKeepsFocusAcrossFrames()).toBe(true);
  });

  test('keeps the focus on the editor input when Enter opens the editor and characters are typed', async({ page }) => {
    await grid.selectCell(0, 0);
    await grid.expectFieldFocused();

    await page.keyboard.press('Enter');

    await expect.poll(() => grid.isEditorOpened()).toBe(true);
    await grid.expectFieldFocused();

    // The focus is on the input and the editor is open: from here on any `focusout` is a loss.
    await grid.watchEditorFocusLoss();

    for (const character of ['t', 'e', 'o']) {
      await page.keyboard.press(character);
    }

    await expect(grid.combobox().input).toHaveValue('oneteo');
    expect(await grid.isEditorOpened()).toBe(true);
    expect(await grid.editorFocusLossesSeen()).toBe(0);
    expect(await grid.fieldKeepsFocusAcrossFrames()).toBe(true);
  });
});
