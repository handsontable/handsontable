import { test, expect } from '../fixtures/test';
import { AutocompleteEditorListPage, type SourceKind } from '../fixtures/pages/AutocompleteEditorListPage';

const CHOICES = ['yellow', 'red', 'orange', 'green', 'blue', 'gray', 'black',
  'white', 'purple', 'lime', 'olive', 'cyan'];
const NUMBERS = [1, 2, 3, 4, 5, 11, 14];
const SOURCE_KINDS: SourceKind[] = ['array', 'function'];

/**
 * How an `autocomplete` editor ends: what a pick, Enter, Escape and a press outside the grid leave in the
 * cell, which type the stored value has, and what happens to the fill handle once the editor is gone. The
 * list is drawn by a query the editor defers, so a read of it is polled before a key relies on it.
 */
test.describe('autocomplete editor closing', () => {
  let grid: AutocompleteEditorListPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new AutocompleteEditorListPage(page, theme, bundle);
    await grid.goto();
  });

  /**
   * Opens the editor on the first cell with Enter, and waits until the list holds its first choice.
   *
   * @param {string} first The label of the list's first option.
   */
  async function openFirstCell(first: string): Promise<void> {
    await grid.openEditor(0, 0);
    await grid.combobox().expectOpen();
    await expect.poll(async() => (await grid.combobox().optionLabels())[0]).toBe(first);
  }

  for (const kind of SOURCE_KINDS) {
    test(`stores the choice a click picks from ${kind === 'array' ? 'an array' : 'a function'} source`, async() => {
      await grid.buildChoiceGrid(kind, CHOICES);
      await openFirstCell('yellow');

      await grid.combobox().pickOption('green');

      await expect.poll(() => grid.dataAtCell(0, 0)).toBe('green');
      await expect.poll(() => grid.isEditorOpened()).toBe(false);
    });

    test(`keeps a numeric choice a number when a click picks it from ${kind === 'array' ? 'an array' : 'a function'} source`, async() => {
      await grid.buildChoiceGrid(kind, NUMBERS);
      await openFirstCell('1');

      await grid.combobox().pickOption('1');

      await expect.poll(() => grid.dataAtCell(0, 0)).toBe(1);
    });

    test(`reports a numeric choice a click picks as a number to afterChange with ${kind === 'array' ? 'an array' : 'a function'} source`, async() => {
      await grid.buildChoiceGrid(kind, NUMBERS);
      await openFirstCell('1');

      await grid.combobox().pickOption('2');

      await expect.poll(() => grid.recorded('afterChange')).toEqual([[[0, 0, null, 2]]]);
    });
  }

  test('keeps a typed number a number when Enter commits it', async({ page }) => {
    await grid.buildChoiceGrid('function', NUMBERS);
    await openFirstCell('1');

    await page.keyboard.type('1');
    await expect(grid.combobox().input).toHaveValue('1');
    await expect.poll(() => grid.combobox().optionLabels()).toEqual(['1', '11', '14']);

    await page.keyboard.press('Enter');

    await expect.poll(() => grid.dataAtCell(0, 0)).toBe(1);
  });

  test('stores the option the arrow keys reach when Enter commits', async({ page }) => {
    await grid.buildChoiceGrid('function', CHOICES);
    await openFirstCell('yellow');

    for (let press = 0; press < 4; press++) {
      await page.keyboard.press('ArrowDown');
    }

    await expect.poll(() => grid.combobox().highlightedOption()).toBe('green');

    await page.keyboard.press('Enter');

    await expect.poll(() => grid.dataAtCell(0, 0)).toBe('green');
  });

  test('closes the editor and its list on Escape after Enter opened it', async({ page }) => {
    await grid.buildChoiceGrid('function', CHOICES);
    await openFirstCell('yellow');

    await page.keyboard.press('Escape');

    await grid.combobox().expectClosed();
    await expect.poll(() => grid.isEditorOpened()).toBe(false);
  });

  test('closes the editor and its list on Escape after a double click opened it', async({ page }) => {
    await grid.buildChoiceGrid('function', CHOICES);
    await grid.doubleClickCell(0, 0);
    await grid.combobox().expectOpen();
    await expect.poll(() => grid.isEditorOpened()).toBe(true);

    await page.keyboard.press('Escape');

    await grid.combobox().expectClosed();
    await expect.poll(() => grid.isEditorOpened()).toBe(false);
  });

  test('restores the previous value when Escape cancels the edit', async({ page }) => {
    await grid.buildChoiceGrid('function', CHOICES);
    await grid.setDataAtCell(0, 0, 'black');
    await expect.poll(() => grid.dataAtCell(0, 0)).toBe('black');

    await grid.openEditor(0, 0);
    await grid.combobox().expectOpen();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('ye');
    await expect(grid.combobox().input).toHaveValue('ye');
    await expect.poll(() => grid.combobox().optionLabels()).toEqual(['yellow']);

    await page.keyboard.press('Escape');

    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    expect(await grid.dataAtCell(0, 0)).toBe('black');
  });

  test('closes the editor and its list when the page outside the grid is pressed', async() => {
    await grid.buildChoiceGrid('function', CHOICES);
    await grid.doubleClickCell(0, 0);
    await grid.combobox().expectOpen();
    await expect.poll(() => grid.isEditorOpened()).toBe(true);

    await grid.clickOutside();

    await grid.combobox().expectClosed();
    await expect.poll(() => grid.isEditorOpened()).toBe(false);
  });

  test('shows the fill handle again once the editor closes', async({ page }) => {
    await grid.buildGrid({
      columns: [{ type: 'autocomplete', source: CHOICES, strict: false }, {}],
    });
    await grid.selectCell(1, 0);
    await expect(grid.fillHandle()).toHaveCount(1);

    // A letter on a selected cell starts the edit with that letter, and Enter commits it.
    await page.keyboard.press('x');
    await expect.poll(() => grid.isEditorOpened()).toBe(true);
    await expect(grid.fillHandle()).toHaveCount(0);

    await page.keyboard.press('Enter');

    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    await expect(grid.fillHandle()).toHaveCount(1);
  });
});
