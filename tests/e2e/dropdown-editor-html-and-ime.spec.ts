import { test, expect } from '../fixtures/test';
import { ListEditorGridPage } from '../fixtures/pages/ListEditorGridPage';

const CHOICES = ['yellow', 'red', 'orange', 'green', 'blue', 'gray', 'black',
  'white', 'purple', 'lime', 'olive', 'cyan'];

/**
 * Options holding markup, one with an `onerror` handler that sets a global once its image fails to load.
 */
const HTML_ENTRIES = [
  '<b>foo <span>zip</span></b>',
  '<i>bar</i><img src onerror="__xssTestInjection = true">',
  '<strong>baz</strong>',
];

/**
 * What the list shows for `HTML_ENTRIES` either way: with `allowHtml` the markup is rendered, without it
 * the tags are stripped, and both leave the same text.
 */
const HTML_ENTRY_TEXTS = ['foo zip', 'bar', 'baz'];

test.describe('dropdown editor: HTML in the options', () => {
  let grid: ListEditorGridPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new ListEditorGridPage(page, theme, bundle);
    await grid.goto();
  });

  test('`allowHtml: true` renders the markup of an option without sanitizing it', async() => {
    await grid.buildGrid({
      columns: [{ type: 'dropdown', source: HTML_ENTRIES, allowHtml: true }],
    });
    await grid.openEditor(0, 0);

    const list = grid.combobox();

    await list.expectOpen();
    await expect.poll(() => list.optionLabels()).toEqual(HTML_ENTRY_TEXTS);
    await expect.poll(() => list.optionElementTags()).toEqual([['b', 'span'], ['i', 'img'], ['strong']]);
    // The handler runs when the image fails to load, a task after the markup is written.
    await expect.poll(() => grid.injectedHandlerRan()).toBe(true);
  });

  test('`allowHtml: false` strips the markup of an option, so no handler runs', async() => {
    await grid.buildGrid({
      columns: [{ type: 'dropdown', source: HTML_ENTRIES, allowHtml: false }],
    });
    await grid.openEditor(0, 0);

    const list = grid.combobox();

    await list.expectOpen();
    await expect.poll(() => list.optionLabels()).toEqual(HTML_ENTRY_TEXTS);
    // The structural check: no element of the markup was drawn.
    await expect.poll(() => list.optionElementTags()).toEqual([[], [], []]);
    // `injectedHandlerRan()` settles on an image error of its own before it reads the flag, which is the
    // positive control of this negative read; the allowed case above shows the handler does set it.
    expect(await grid.injectedHandlerRan()).toBe(false);
  });
});

test.describe('dropdown editor: the input', () => {
  let grid: ListEditorGridPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new ListEditorGridPage(page, theme, bundle);
    await grid.goto();
  });

  test('has no `dir` attribute, closed or open', async({ page }) => {
    await grid.buildGrid({
      data: [['A1', 'B1'], ['A2', 'B2']],
      editor: 'dropdown',
    });
    await grid.selectCell(0, 0);

    expect(await grid.editorFieldAttribute('dir')).toBeNull();

    await page.keyboard.press('Enter');
    // With no `source` the list has no option to show, so the open editor is read from its state.
    await expect.poll(() => grid.isEditorOpened()).toBe(true);
    await expect(grid.combobox().input).not.toHaveAttribute('dir');
  });
});

test.describe('dropdown editor: IME support', () => {
  let grid: ListEditorGridPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new ListEditorGridPage(page, theme, bundle);
    await grid.goto();
  });

  // The input must not lose the focus while characters are entered: a blur ends the browser's IME
  // composition. The focus can come back a moment later, so the blur itself is counted.
  test('with `imeFastEdit` the input keeps the focus while characters are entered', async({ page }) => {
    await grid.buildGrid({
      data: [['one', 'two'], ['three', 'four']],
      columns: [{ type: 'dropdown', source: CHOICES }, {}],
      imeFastEdit: true,
    });
    await grid.selectCell(0, 0);
    await expect.poll(() => grid.isEditorFieldFocused()).toBe(true);

    // Armed before the Enter that opens the editor, so a blur at the open counts too.
    await grid.watchEditorFocusLoss();
    await page.keyboard.press('Enter');

    const list = grid.combobox();

    await list.expectOpen();
    await expect(list.input).toBeFocused();

    await page.keyboard.press('ControlOrMeta+a');

    for (const [index, key] of ['t', 'e', 'o'].entries()) {
      await page.keyboard.type(key);
      await expect(list.input).toHaveValue('teo'.slice(0, index + 1));
      await expect(list.input).toBeFocused();
    }

    // The focus is back on the input (above), so it was never lost in between: a debounced refocus
    // would repair a blur and still pass the focus checks.
    expect(await grid.editorFocusLossesSeen()).toBe(0);
  });

  test('with `imeFastEdit` selecting a cell hands the focus to the input after a timeout', async() => {
    await grid.buildGrid({
      columns: [{ type: 'dropdown', source: CHOICES }],
      imeFastEdit: true,
    });
    await grid.selectCellWithoutListening(0, 0);

    await expect.poll(() => grid.isEditorFieldFocused()).toBe(true);
  });
});
