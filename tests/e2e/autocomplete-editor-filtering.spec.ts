import { type Page } from '@playwright/test';
import { test, expect } from '../fixtures/test';
import { AutocompleteEditorGridPage } from '../fixtures/pages/AutocompleteEditorGridPage';

const CHOICES = ['yellow', 'red', 'orange', 'green', 'blue', 'gray', 'black',
  'white', 'purple', 'lime', 'olive', 'cyan'];

/**
 * The choices that hold an `e`, in source order.
 */
const WITH_E = ['yellow', 'red', 'orange', 'green', 'blue', 'white', 'purple', 'lime', 'olive'];

test.describe('autocomplete editor filtering the list', () => {
  let grid: AutocompleteEditorGridPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new AutocompleteEditorGridPage(page, theme, bundle);
    await grid.goto();
  });

  /**
   * Builds one `autocomplete` column that draws every choice of `source`, whatever row height the theme
   * has.
   *
   * @param {object} column Settings of the column.
   * @param {number} length The number of choices the list can hold.
   */
  async function buildColumn(column: Record<string, unknown>, length = CHOICES.length): Promise<void> {
    await grid.buildGrid({ columns: [{ editor: 'autocomplete', visibleRows: length + 1, ...column }] });
  }

  /**
   * Opens the editor of the first cell, which holds nothing.
   */
  async function openEmptyCell(): Promise<void> {
    expect(await grid.dataAtCell(0, 0)).toBeNull();
    await grid.openEditor(0, 0);
    await grid.combobox().expectOpen();
    await expect(grid.combobox().input).toBeFocused();
  }

  /**
   * Types text into the open editor and waits until its list answers that text.
   *
   * @param {Page} page The page.
   * @param {string} text The text the field holds afterwards.
   * @param {boolean} replace Whether the text replaces what the field holds.
   */
  async function typeAndSettle(page: Page, text: string, replace = false): Promise<void> {
    if (replace) {
      await page.keyboard.press('ControlOrMeta+a');
    }

    await page.keyboard.type(text);
    await expect(grid.combobox().input).toHaveValue(text);
    // The query is deferred, so wait for the one this text asked.
    await expect.poll(() => grid.queriedText()).toBe(text);
  }

  test('narrows the list to the choices a function source returns for the typed text', async({ page }) => {
    await grid.buildGridWith(async(choices) => {
      const win = window as unknown as { buildGrid(s: unknown): Promise<void> };

      await win.buildGrid({
        columns: [{
          editor: 'autocomplete',
          visibleRows: choices.length + 1,
          source(query: string, process: (list: string[]) => void) {
            process(choices.filter(choice => choice.indexOf(query) !== -1));
          },
        }],
      });
    }, CHOICES);
    await openEmptyCell();

    await typeAndSettle(page, 'e');
    await expect.poll(() => grid.combobox().optionLabels()).toEqual(WITH_E);

    await page.keyboard.type('d');
    await expect(grid.combobox().input).toHaveValue('ed');
    await expect.poll(() => grid.combobox().optionLabels()).toEqual(['red']);
  });

  test('ignores the case of the typed text by default', async({ page }) => {
    await buildColumn({ source: CHOICES });
    await openEmptyCell();
    await expect.poll(() => grid.combobox().optionLabels()).toEqual(CHOICES);

    // An uppercase `E` narrows the full list to the choices that hold a lowercase `e`.
    await typeAndSettle(page, 'E');
    await expect.poll(() => grid.combobox().optionLabels()).toEqual(WITH_E);
  });

  test('tells the case of the typed text apart when filteringCaseSensitive is true', async({ page }) => {
    await buildColumn({ source: CHOICES, filteringCaseSensitive: true });
    await openEmptyCell();

    await typeAndSettle(page, 'e');
    await expect.poll(() => grid.combobox().optionLabels()).toEqual(WITH_E);

    // No choice holds an uppercase `E`: the list has nothing to show, which the previous list proves is
    // the filter's doing.
    await typeAndSettle(page, 'E', true);
    await grid.combobox().expectClosed();
    expect(await grid.isEditorOpened()).toBe(true);
  });

  test('keeps the whole list for any typed text when filtering is disabled', async({ page }) => {
    await buildColumn({ source: CHOICES, filter: false });
    await openEmptyCell();

    await typeAndSettle(page, 'e');
    await expect.poll(() => grid.combobox().optionLabels()).toEqual(CHOICES);

    await typeAndSettle(page, 'ed', true);
    await expect.poll(() => grid.combobox().optionLabels()).toEqual(CHOICES);
  });

  test('reads the typed text as plain text, not as a regular expression', async({ page }) => {
    await buildColumn({ source: CHOICES });
    await openEmptyCell();

    // A plain phrase narrows the list, so the empty list that follows comes from the filter.
    await typeAndSettle(page, 'yellow');
    await expect.poll(() => grid.combobox().optionLabels()).toEqual(['yellow']);

    // As a pattern `yellow|red` would match two choices. No choice holds that text.
    await typeAndSettle(page, 'yellow|red', true);
    await grid.combobox().expectClosed();
    // With the editor open, a hidden list means it has nothing to show, not that the editor closed.
    expect(await grid.isEditorOpened()).toBe(true);
  });

  test('stores any typed value when filtering is disabled and invalid values are allowed', async({ page }) => {
    await buildColumn({ source: CHOICES, filter: false, strict: true, allowInvalid: true });
    expect(await grid.dataAtCell(0, 0)).toBeNull();
    await grid.selectCell(0, 0);

    // A printable key opens the editor with that character.
    await page.keyboard.type('foobar');
    await grid.combobox().expectOpen();
    await expect(grid.combobox().input).toHaveValue('foobar');
    await expect.poll(() => grid.queriedText()).toBe('foobar');

    await page.keyboard.press('Enter');

    await expect.poll(() => grid.dataAtCell(0, 0)).toBe('foobar');
  });

  test('highlights the best choice for the typed text in strict mode', async({ page }) => {
    await buildColumn({ source: ['Male', 'Female'], filter: false, strict: true }, 2);
    await openEmptyCell();

    await typeAndSettle(page, 'e');

    await expect.poll(() => grid.combobox().optionLabels()).toEqual(['Male', 'Female']);
    await expect.poll(() => grid.combobox().highlightedOption()).toBe('Male');
  });

  test('keeps the order of the source when sortByRelevance is true, whatever the typed text', async({ page }) => {
    const names = ['Wayne', 'Draven', 'Banner', 'Stark', 'Parker', 'Kent', 'Gordon', 'Kyle', 'Simmons'];

    await buildColumn({ source: names, sortByRelevance: true }, names.length);

    const rounds: [string, string[]][] = [
      ['a', ['Wayne', 'Draven', 'Banner', 'Stark', 'Parker']],
      ['o', ['Gordon', 'Simmons']],
      ['er', ['Banner', 'Parker']],
    ];

    for (const [text, listed] of rounds) {
      await openEmptyCell();
      await typeAndSettle(page, text);
      await expect.poll(() => grid.combobox().optionLabels()).toEqual(listed);

      await page.keyboard.press('Escape');
      await expect.poll(() => grid.isEditorOpened()).toBe(false);
    }
  });

  // An invalid locale tag (`en_US`) once made the filter throw, which left the list empty.
  test('filters the choices ignoring case when the column has an invalid locale', async({ page }) => {
    await buildColumn(
      { source: ['Apple', 'Apricot', 'Banana'], locale: 'en_US', filter: true },
      3,
    );
    await openEmptyCell();

    await typeAndSettle(page, 'AP');

    await expect.poll(() => grid.combobox().optionLabels()).toEqual(['Apple', 'Apricot']);
  });
});
