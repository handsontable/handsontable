import { test, expect } from '../fixtures/test';
import { AutocompleteEditorGridPage } from '../fixtures/pages/AutocompleteEditorGridPage';

const CHOICES = ['yellow', 'red', 'orange', 'green', 'blue', 'gray', 'black',
  'white', 'purple', 'lime', 'olive', 'cyan'];

/**
 * An `autocomplete` column in its default, non strict mode: the list suggests, and what the user typed is
 * what the cell holds, whether or not the list has it. A second plain column gives the pointer a cell the
 * open list does not cover, and the list draws every choice, whatever row height the theme has.
 *
 * @param {object} [extra] Settings added to the autocomplete column.
 * @returns {object} The grid settings.
 */
function nonStrictGrid(extra: Record<string, unknown> = {}) {
  return {
    columns: [{ editor: 'autocomplete', source: CHOICES, visibleRows: CHOICES.length + 1, ...extra }, {}],
  };
}

test.describe('autocomplete editor in non strict mode', () => {
  let grid: AutocompleteEditorGridPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new AutocompleteEditorGridPage(page, theme, bundle);
    await grid.goto();
  });

  /**
   * Opens the editor on the first cell and waits until the list is open and holds the focus-taking input.
   */
  async function openFirstCell(): Promise<void> {
    await grid.openEditor(0, 0);
    await grid.combobox().expectOpen();
    await expect(grid.combobox().input).toBeFocused();
  }

  test('keeps a typed value the list does not have when Enter closes the editor', async({ page }) => {
    // `filter: false` keeps the whole list on screen while the typed text matches none of it.
    await grid.buildGrid(nonStrictGrid({ filter: false }));
    await openFirstCell();

    await page.keyboard.type('foo');
    await expect(grid.combobox().input).toHaveValue('foo');
    await expect.poll(() => grid.combobox().optionLabels()).toEqual(CHOICES);
    expect(await grid.combobox().highlightedOption()).toBeNull();

    await page.keyboard.press('Enter');

    await expect.poll(() => grid.dataAtCell(0, 0)).toBe('foo');
  });

  test('keeps a typed value when a press on another cell of the table closes the editor', async({ page }) => {
    await grid.buildGrid(nonStrictGrid({ filter: false }));
    await openFirstCell();

    await page.keyboard.type('foo');
    await expect(grid.combobox().input).toHaveValue('foo');

    await grid.cell(1, 1).click();

    await grid.combobox().expectClosed();
    await expect.poll(() => grid.dataAtCell(0, 0)).toBe('foo');
  });

  test('keeps a typed value when a press outside of the table closes the editor', async({ page }) => {
    await grid.buildGrid(nonStrictGrid({ filter: false }));
    await openFirstCell();

    await page.keyboard.type('foo');
    await expect(grid.combobox().input).toHaveValue('foo');

    await grid.clickOutside();

    await grid.combobox().expectClosed();
    await expect.poll(() => grid.dataAtCell(0, 0)).toBe('foo');
  });

  test('narrows the list to the typed text, highlights nothing, and keeps the text on Enter', async({ page }) => {
    await grid.buildGrid(nonStrictGrid());
    expect(await grid.dataAtCell(0, 0)).toBeNull();
    await openFirstCell();

    await page.keyboard.type('b');

    // The list is drawn by a query the editor defers, so the narrowed list is polled.
    await expect.poll(() => grid.combobox().optionLabels()).toEqual(['blue', 'black']);
    expect(await grid.combobox().highlightedOption()).toBeNull();

    await page.keyboard.press('Enter');

    await expect.poll(() => grid.dataAtCell(0, 0)).toBe('b');
  });

  // Hovering and leaving picks nothing, so the editor closes holding what it opened with and the cell
  // keeps its `null`. The cell used to read `''`, because closing an unchanged editor wrote the editor's
  // stringified value back over the cell.
  test('leaves the cell untouched when the pointer only crosses the list before a press outside', async() => {
    await grid.buildGrid(nonStrictGrid({ filter: false }));
    expect(await grid.dataAtCell(0, 0)).toBeNull();
    await openFirstCell();
    await expect.poll(() => grid.combobox().optionLabels()).toEqual(CHOICES);

    await grid.combobox().hoverOption('red');
    await grid.clickOutside();

    await grid.combobox().expectClosed();
    expect(await grid.dataAtCell(0, 0)).toBeNull();
  });

  test('picks the empty entry of the list and stores the empty string', async() => {
    await grid.buildGrid({
      data: [['one', 'two'], ['three', 'four']],
      columns: [{ editor: 'autocomplete', source: ['', 'BMW', 'Bentley'], filter: false }],
    });
    await openFirstCell();

    await expect(grid.combobox().input).toHaveValue('one');
    await expect.poll(() => grid.combobox().optionLabels()).toEqual(['', 'BMW', 'Bentley']);

    await grid.combobox().pickOption('');

    await expect.poll(() => grid.dataAtCell(0, 0)).toBe('');
  });

  test('writes one change when a pick closes the editor', async() => {
    await grid.installRecorder();
    await grid.buildGridWith(async(settings) => {
      const win = window as unknown as {
        buildGrid(s: unknown): Promise<void>;
        htRecord(name: string, payload: unknown): void;
      };

      await win.buildGrid({
        ...settings,
        afterChange(changes: unknown, source: unknown) {
          win.htRecord('afterChange', [changes, source]);
        },
      });
    }, nonStrictGrid());
    await openFirstCell();
    await expect.poll(() => grid.combobox().optionLabels()).toEqual(CHOICES);

    // The `loadData` change of the build is not the edit.
    await grid.clearRecorded();
    await grid.combobox().pickOption('red');

    await expect.poll(() => grid.dataAtCell(0, 0)).toBe('red');
    await expect.poll(() => grid.recorded('afterChange')).toEqual([[[[0, 0, null, 'red']], 'edit']]);
  });

  // The cells of the column kept their values while the user opened one editor after another, each press
  // landing while the editor before it was still open. The list of an editor covers the cells below its
  // own, so the walk goes up the column: the next cell is clear of every list that is open.
  test('keeps every value of the column while the user opens one editor after another', async() => {
    await grid.buildGrid({
      columns: [{}, {}, { editor: 'autocomplete', source: CHOICES }, {}],
      data: [
        [null, null, 'yellow', null],
        [null, null, 'red', null],
        [null, null, 'blue', null],
      ],
    });

    for (const [row, value] of [[2, 'blue'], [1, 'red'], [0, 'yellow']] as const) {
      await expect.poll(() => grid.cellText(row, 2)).toBe(value);

      await grid.doubleClickCell(row, 2);
      await expect.poll(() => grid.isEditorOpened()).toBe(true);
      await grid.combobox().expectOpen();
      await expect.poll(() => grid.selected()).toEqual([[row, 2, row, 2]]);
    }

    for (const [row, value] of [[0, 'yellow'], [1, 'red'], [2, 'blue']] as const) {
      expect(await grid.dataAtCell(row, 2)).toBe(value);
    }
  });
});
