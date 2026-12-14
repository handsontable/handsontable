import { test, expect } from '../fixtures/test';
import { AutocompleteEditorGridPage } from '../fixtures/pages/AutocompleteEditorGridPage';

test.describe('autocomplete editor lifecycle', () => {
  let grid: AutocompleteEditorGridPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new AutocompleteEditorGridPage(page, theme, bundle);
    await grid.goto();
  });

  test('leaves the editor input without a dir attribute', async() => {
    await grid.buildGrid({
      data: [['A1', 'B1'], ['A2', 'B2']],
      editor: 'autocomplete',
    });
    await grid.selectCell(0, 0);

    // An editor is active and its input exists (the control), and the input has no `dir` attribute.
    expect(await grid.fieldAria()).not.toBeNull();
    expect(await grid.editorFieldAttribute('dir')).toBeNull();
  });

  test('closes the editor when the theme is reset with useTheme()', async() => {
    await grid.buildGrid({
      columns: [{ type: 'autocomplete', source: ['yellow', 'red'] }],
    });
    await grid.openEditor(0, 0);
    await grid.combobox().expectOpen();
    expect(await grid.isEditorOpened()).toBe(true);

    await grid.useNoTheme();

    await expect.poll(() => grid.isEditorOpened()).toBe(false);
  });

  test('keeps the grid listening to the keyboard after Escape closes an editor that holds a typed text', async({ page }) => {
    await grid.buildGrid({
      data: [['', 'two'], ['three', 'four']],
      columns: [{ type: 'autocomplete', source: ['brown', 'yellow', 'green'], visibleRows: 4 }, {}],
    });
    await grid.openEditor(0, 0);
    await grid.combobox().expectOpen();
    // The first query is deferred: a key pressed before the list is drawn finds nothing to move through.
    await expect.poll(() => grid.combobox().optionLabels()).toEqual(['brown', 'yellow', 'green']);

    for (const label of ['brown', 'yellow', 'green']) {
      await page.keyboard.press('ArrowDown');
      await expect.poll(() => grid.combobox().highlightedOption()).toBe(label);
    }

    await page.keyboard.type('r');
    await expect(grid.combobox().input).toHaveValue('r');
    await expect.poll(() => grid.queriedText()).toBe('r');

    // Escape is the check that the editor still takes keys.
    await page.keyboard.press('Escape');

    await grid.combobox().expectClosed();
    expect(await grid.isEditorOpened()).toBe(false);
    expect(await grid.isListening()).toBe(true);
    expect(await grid.dataAtCell(0, 0)).toBe('');
  });
});
