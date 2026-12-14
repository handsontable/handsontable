import { type Page } from '@playwright/test';
import { test, expect } from '../fixtures/test';
import { AutocompleteEditorGridPage } from '../fixtures/pages/AutocompleteEditorGridPage';

const CHOICES = ['yellow', 'red', 'orange', 'green', 'blue', 'gray', 'black',
  'white', 'purple', 'lime', 'olive', 'cyan'];

/**
 * The choices that hold an `e`, in source order.
 */
const WITH_E = ['yellow', 'red', 'orange', 'green', 'blue', 'white', 'purple', 'lime', 'olive'];

// leg-declarations: ignore geometry-helper -- isScrollable() compares the holder's scrollHeight with its clientHeight, and the list is as tall as its ten rows on every theme, so only the option count decides
/**
 * The keys of an `autocomplete` editor the user opened by typing on the selected cell (quick edit mode),
 * and the caret the editor keeps when it opened with Enter. The list draws every choice, whatever row
 * height the theme has, except in the case of a list that scrolls, which keeps the default `visibleRows`.
 */
test.describe('autocomplete editor keys', () => {
  let grid: AutocompleteEditorGridPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new AutocompleteEditorGridPage(page, theme, bundle);
    await grid.goto();
  });

  /**
   * Builds a non strict `autocomplete` column in the first column, or in the second one.
   *
   * @param {number} column The index of the autocomplete column: 0 or 1.
   * @param {object} extra Settings added to the grid.
   */
  async function buildGrid(column = 0, extra: Record<string, unknown> = {}): Promise<void> {
    const autocomplete = { type: 'autocomplete', source: CHOICES, strict: false, visibleRows: CHOICES.length + 1 };

    await grid.buildGrid({ columns: column === 0 ? [autocomplete, {}] : [{}, autocomplete], ...extra });
  }

  /**
   * Types text into the cell the grid has selected, which opens the editor in quick edit mode, and waits
   * until the list answers that text.
   *
   * @param {Page} page The page.
   * @param {string} text The text the field holds afterwards.
   */
  async function typeToQuickEdit(page: Page, text: string): Promise<void> {
    await page.keyboard.type(text);
    await expect(grid.combobox().input).toHaveValue(text);
    await expect.poll(() => grid.queriedText()).toBe(text);
  }

  test.describe('in quick edit mode', () => {
    test('ArrowUp commits the typed text and selects the cell above', async({ page }) => {
      await buildGrid();
      await grid.selectCell(1, 0);

      await typeToQuickEdit(page, 'an');
      await expect.poll(() => grid.combobox().optionLabels()).toEqual(['orange', 'cyan']);

      await page.keyboard.press('ArrowUp');

      await expect.poll(() => grid.selected()).toEqual([[0, 0, 0, 0]]);
      expect(await grid.isEditorOpened()).toBe(false);
      await expect.poll(() => grid.dataAtCell(1, 0)).toBe('an');
    });

    test('ArrowRight commits the typed text and selects the cell on the right', async({ page }) => {
      await buildGrid();
      await grid.selectCell(1, 0);

      await typeToQuickEdit(page, 'an');
      await page.keyboard.press('ArrowRight');

      await expect.poll(() => grid.selected()).toEqual([[1, 1, 1, 1]]);
      expect(await grid.isEditorOpened()).toBe(false);
      await expect.poll(() => grid.dataAtCell(1, 0)).toBe('an');
    });

    test('ArrowLeft commits the typed text and selects the cell on the left', async({ page }) => {
      await buildGrid(1);
      await grid.selectCell(1, 1);

      await typeToQuickEdit(page, 'an');
      await page.keyboard.press('ArrowLeft');

      await expect.poll(() => grid.selected()).toEqual([[1, 0, 1, 0]]);
      expect(await grid.isEditorOpened()).toBe(false);
      await expect.poll(() => grid.dataAtCell(1, 1)).toBe('an');
    });

    test('ArrowDown moves into the list, and not to the cell below, while the list has choices', async({ page }) => {
      await buildGrid();
      await grid.selectCell(1, 0);

      await typeToQuickEdit(page, 'an');
      await expect.poll(() => grid.combobox().optionLabels()).toEqual(['orange', 'cyan']);

      await page.keyboard.press('ArrowDown');

      await expect.poll(() => grid.combobox().highlightedOption()).toBe('orange');
      expect(await grid.selected()).toEqual([[1, 0, 1, 0]]);
      expect(await grid.isEditorOpened()).toBe(true);
    });

    test('ArrowDown selects the cell below when no choice matches the typed text', async({ page }) => {
      await buildGrid();
      await grid.selectCell(1, 0);

      await typeToQuickEdit(page, 'anananan');
      // Nothing holds that text, so the list has nothing to show.
      await grid.combobox().expectClosed();
      expect(await grid.isEditorOpened()).toBe(true);

      await page.keyboard.press('ArrowDown');

      await expect.poll(() => grid.selected()).toEqual([[2, 0, 2, 0]]);
      expect(await grid.isEditorOpened()).toBe(false);
    });

    // A printable key opens the editor with that key's character, so `e` stands for the empty text of the
    // case it replaces: it keeps the nine choices that hold an `e`.
    test('ArrowDown moves the highlight down the list one choice at a time', async({ page }) => {
      await buildGrid();
      await grid.selectCell(1, 0);

      await typeToQuickEdit(page, 'e');
      await expect.poll(() => grid.combobox().optionLabels()).toEqual(WITH_E);
      expect(await grid.combobox().highlightedOption()).toBeNull();

      for (const label of WITH_E.slice(0, 3)) {
        await page.keyboard.press('ArrowDown');
        await expect.poll(() => grid.combobox().highlightedOption()).toBe(label);
      }

      expect(await grid.selected()).toEqual([[1, 0, 1, 0]]);
    });

    test('ArrowUp moves the highlight up the list one choice at a time', async({ page }) => {
      await buildGrid();
      await grid.selectCell(1, 0);

      await typeToQuickEdit(page, 'e');
      await expect.poll(() => grid.combobox().optionLabels()).toEqual(WITH_E);

      for (const label of WITH_E.slice(0, 3)) {
        await page.keyboard.press('ArrowDown');
        await expect.poll(() => grid.combobox().highlightedOption()).toBe(label);
      }

      for (const label of ['red', 'yellow']) {
        await page.keyboard.press('ArrowUp');
        await expect.poll(() => grid.combobox().highlightedOption()).toBe(label);
      }

      expect(await grid.selected()).toEqual([[1, 0, 1, 0]]);
      expect(await grid.isEditorOpened()).toBe(true);
    });

    test('ArrowDown keeps the editor open when the last choice is highlighted', async({ page }) => {
      await buildGrid();
      await grid.selectCell(1, 0);

      await typeToQuickEdit(page, 'e');
      await expect.poll(() => grid.combobox().optionLabels()).toEqual(WITH_E);

      for (const label of WITH_E) {
        await page.keyboard.press('ArrowDown');
        await expect.poll(() => grid.combobox().highlightedOption()).toBe(label);
      }

      for (let press = 0; press < 3; press++) {
        await page.keyboard.press('ArrowDown');
      }

      await expect.poll(() => grid.combobox().highlightedOption()).toBe('olive');
      expect(await grid.isEditorOpened()).toBe(true);
      expect(await grid.selected()).toEqual([[1, 0, 1, 0]]);
    });

    test('ArrowUp closes the editor and selects the cell above once no choice is highlighted', async({ page }) => {
      await buildGrid();
      await grid.selectCell(1, 0);

      await typeToQuickEdit(page, 'e');
      await expect.poll(() => grid.combobox().optionLabels()).toEqual(WITH_E);

      await page.keyboard.press('ArrowDown');
      await expect.poll(() => grid.combobox().highlightedOption()).toBe('yellow');
      await page.keyboard.press('ArrowDown');
      await expect.poll(() => grid.combobox().highlightedOption()).toBe('red');

      await page.keyboard.press('ArrowUp');
      await expect.poll(() => grid.combobox().highlightedOption()).toBe('yellow');
      await page.keyboard.press('ArrowUp');
      await expect.poll(() => grid.combobox().highlightedOption()).toBeNull();
      expect(await grid.isEditorOpened()).toBe(true);

      await page.keyboard.press('ArrowUp');

      await expect.poll(() => grid.selected()).toEqual([[0, 0, 0, 0]]);
      expect(await grid.isEditorOpened()).toBe(false);
    });
  });

  // The grid above draws every choice. At the default `visibleRows` the twelve choices do not fit the list,
  // which scrolls to keep the highlighted choice in view.
  test.describe('in quick edit mode with a list that scrolls', () => {
    test('ArrowDown walks past the last choice of the scrolled list and keeps the editor open', async({ page }) => {
      await grid.buildGrid({ columns: [{ type: 'autocomplete', source: CHOICES, strict: false }, {}] });
      await grid.selectCell(1, 0);

      // The text is emptied after a first character, so the list answers the empty text: every choice.
      await typeToQuickEdit(page, 'e');
      await page.keyboard.press('Backspace');
      await typeToQuickEdit(page, '');
      await expect.poll(async() => (await grid.combobox().optionAria()).map(option => option.setSize))
        .toContain(`${CHOICES.length}`);
      await expect.poll(() => grid.combobox().isScrollable()).toBe(true);
      expect((await grid.combobox().geometry()).visibleOptions.length).toBeLessThan(CHOICES.length);
      expect(await grid.combobox().highlightedOption()).toBeNull();

      for (const label of CHOICES) {
        await page.keyboard.press('ArrowDown');
        await expect.poll(() => grid.combobox().highlightedOption()).toBe(label);
      }

      // The list scrolled down to the last choice.
      await expect.poll(async() => (await grid.combobox().geometry()).visibleOptions.at(-1)).toBe('cyan');

      for (let press = 0; press < 3; press++) {
        await page.keyboard.press('ArrowDown');
      }

      await expect.poll(() => grid.combobox().highlightedOption()).toBe('cyan');
      expect(await grid.isEditorOpened()).toBe(true);
      expect(await grid.selected()).toEqual([[1, 0, 1, 0]]);
    });
  });

  test.describe('when Enter opened the editor', () => {
    /**
     * Opens the editor on the first cell and types `an`.
     *
     * @param {Page} page The page.
     */
    async function openAndType(page: Page): Promise<void> {
      await buildGrid();
      await grid.openEditor(0, 0);
      await grid.combobox().expectOpen();
      await expect(grid.combobox().input).toBeFocused();
      await typeToQuickEdit(page, 'an');
      await expect.poll(() => grid.combobox().optionLabels()).toEqual(['orange', 'cyan']);
    }

    test('keeps the caret where it was when ArrowDown moves into the list', async({ page }) => {
      await openAndType(page);

      // The arrow keys move the caret in this mode: put it between the two letters.
      await page.keyboard.press('ArrowLeft');
      await expect.poll(() => grid.fieldSelection()).toEqual({ value: 'an', start: 1, end: 1 });

      await page.keyboard.press('ArrowDown');
      await expect.poll(() => grid.combobox().highlightedOption()).toBe('orange');
      expect(await grid.fieldSelection()).toEqual({ value: 'an', start: 1, end: 1 });

      await page.keyboard.press('ArrowDown');
      await expect.poll(() => grid.combobox().highlightedOption()).toBe('cyan');
      expect(await grid.fieldSelection()).toEqual({ value: 'an', start: 1, end: 1 });
    });

    test('keeps the selected text where it was when ArrowDown moves into the list', async({ page }) => {
      await openAndType(page);

      await page.keyboard.press('Shift+ArrowLeft');
      await expect.poll(() => grid.fieldSelection()).toEqual({ value: 'an', start: 1, end: 2 });

      await page.keyboard.press('ArrowDown');
      await expect.poll(() => grid.combobox().highlightedOption()).toBe('orange');
      expect(await grid.fieldSelection()).toEqual({ value: 'an', start: 1, end: 2 });

      await page.keyboard.press('ArrowDown');
      await expect.poll(() => grid.combobox().highlightedOption()).toBe('cyan');
      expect(await grid.fieldSelection()).toEqual({ value: 'an', start: 1, end: 2 });
    });
  });
});
