import { test, expect } from '../fixtures/test';
import { AutocompleteEditorGridPage } from '../fixtures/pages/AutocompleteEditorGridPage';

const MARKUP = ['<b>foo <span>zip</span></b>', '<i>bar</i>', '<strong>baz</strong>'];

test.describe('autocomplete editor with HTML in its source', () => {
  let grid: AutocompleteEditorGridPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new AutocompleteEditorGridPage(page, theme, bundle);
    await grid.goto();
  });

  /**
   * Opens the editor of the first cell, which holds nothing, and waits for its list.
   */
  async function openEmptyCell(): Promise<void> {
    expect(await grid.dataAtCell(0, 0)).toBeNull();
    await grid.openEditor(0, 0);
    await grid.combobox().expectOpen();
    await expect(grid.combobox().input).toBeFocused();
  }

  test.describe('values that hold HTML entity characters', () => {
    const SOURCE = ['cost&center', 'R&D', 'plain text'];

    test.beforeEach(async() => {
      await grid.buildGrid({ columns: [{ type: 'autocomplete', source: SOURCE, visibleRows: SOURCE.length + 1 }] });
      await openEmptyCell();
    });

    test('lists the values as plain text, without decoding the entities', async() => {
      await expect.poll(() => grid.combobox().optionLabels()).toEqual(SOURCE);
    });

    test('filters the list when the typed text is an ampersand', async({ page }) => {
      await page.keyboard.type('&');

      await expect.poll(() => grid.combobox().optionLabels()).toEqual(['cost&center', 'R&D']);
    });

    test('filters the list when the typed text matches the tail of a value that holds an ampersand', async({ page }) => {
      await page.keyboard.type('center');

      await expect.poll(() => grid.combobox().optionLabels()).toEqual(['cost&center']);
    });

    test('marks the typed text inside a value that holds an ampersand', async({ page }) => {
      await page.keyboard.type('cost');

      await expect.poll(() => grid.combobox().optionLabels()).toEqual(['cost&center']);
      await expect.poll(() => grid.combobox().matchHighlights()).toEqual([['cost']]);
    });
  });

  test.describe('with allowHtml', () => {
    /**
     * Builds a column whose `source` function answers with `MARKUP`.
     *
     * @param {string[]} markup The entries the source answers with.
     */
    async function buildWithFunctionSource(markup: string[]): Promise<void> {
      await grid.buildGridWith(async(entries) => {
        const win = window as unknown as { buildGrid(s: unknown): Promise<void> };

        await win.buildGrid({
          columns: [{
            type: 'autocomplete',
            visibleRows: entries.length + 1,
            source(_query: string, process: (list: string[]) => void) {
              process(entries);
            },
            allowHtml: true,
          }],
        });
      }, markup);
    }

    test('shows the entries as the markup renders, narrows them, and stores the markup that is picked', async({ page }) => {
      await buildWithFunctionSource(MARKUP);
      await openEmptyCell();

      // The entries are drawn as elements: the labels read the text they render, the tags read the markup.
      await expect.poll(() => grid.combobox().optionLabels()).toEqual(['foo zip', 'bar', 'baz']);
      await expect.poll(() => grid.combobox().optionElementTags()).toEqual([['b', 'span'], ['i'], ['strong']]);

      await page.keyboard.type('b');
      await expect(grid.combobox().input).toHaveValue('b');
      // The function source answers every query with the three entries. The editor narrows them by the
      // text the markup renders: `foo zip` holds no `b`.
      await expect.poll(() => grid.combobox().optionLabels()).toEqual(['bar', 'baz']);

      await page.keyboard.type('ar');
      await expect(grid.combobox().input).toHaveValue('bar');
      await expect.poll(() => grid.combobox().optionLabels()).toEqual(['bar']);
      await expect.poll(() => grid.combobox().optionElementTags()).toEqual([['i']]);

      await page.keyboard.press('ArrowDown');
      await expect.poll(() => grid.combobox().highlightedOption()).toBe('bar');
      await page.keyboard.press('Enter');

      await grid.combobox().expectClosed();
      // The cell's dropdown arrow draws an `<i class="ht-icon">` of its own, ahead of the content.
      await expect(grid.cell(0, 0).locator('i:not(.ht-icon)')).toHaveText('bar');
      expect(await grid.dataAtCell(0, 0)).toBe('<i>bar</i>');
    });

    test('does not warn about a missing sanitizer for the entries', async({ page }) => {
      const warnings: string[] = [];

      page.on('console', (message) => {
        if (message.type() === 'warning') {
          warnings.push(message.text());
        }
      });

      const sanitizerWarnings = () => warnings.filter(text => /without a sanitizer/.test(text));

      // Positive control: the capture sees the warning an implicit raw write of markup raises (a column
      // header, with no sanitizer configured and no opt-in).
      await grid.buildGrid({ colHeaders: ['<b>Header</b>'], data: [['']] });
      await expect.poll(sanitizerWarnings).toHaveLength(1);
      warnings.length = 0;

      await grid.buildGrid({
        columns: [{ type: 'autocomplete', source: ['<b>foo</b>', '<i>bar</i>'], allowHtml: true }],
      });
      await openEmptyCell();

      // `allowHtml` opts in to raw HTML, so the list declares that intent instead of tripping the nudge
      // meant for implicit raw writes. The list drew the entries, so the warning had its chance.
      await expect.poll(() => grid.combobox().optionLabels()).toEqual(['foo', 'bar']);
      expect(sanitizerWarnings()).toEqual([]);
    });

    test('lists plain-text entries unchanged', async() => {
      await grid.buildGrid({
        columns: [{ type: 'autocomplete', source: ['plain one', 'plain two'], allowHtml: true }],
      });
      await openEmptyCell();

      await expect.poll(() => grid.combobox().optionLabels()).toEqual(['plain one', 'plain two']);
      expect(await grid.combobox().optionElementTags()).toEqual([[], []]);
    });
  });

  test.describe('without allowHtml', () => {
    for (const mode of ['an array', 'a function'] as const) {
      test(`strips the markup from the entries of ${mode} source in the list, and draws none in the cell`, async({ page }) => {
        if (mode === 'an array') {
          await grid.buildGrid({
            columns: [{ type: 'autocomplete', source: MARKUP, allowHtml: false, visibleRows: MARKUP.length + 1 }],
          });
        } else {
          await grid.buildGridWith(async(entries) => {
            const win = window as unknown as { buildGrid(s: unknown): Promise<void> };

            await win.buildGrid({
              columns: [{
                type: 'autocomplete',
                visibleRows: entries.length + 1,
                source(_query: string, process: (list: string[]) => void) {
                  process(entries);
                },
                allowHtml: false,
              }],
            });
          }, MARKUP);
        }

        await openEmptyCell();

        // The text of the entries is listed and none of their markup is drawn.
        await expect.poll(() => grid.combobox().optionLabels()).toEqual(['foo zip', 'bar', 'baz']);
        expect(await grid.combobox().optionElementTags()).toEqual([[], [], []]);

        await page.keyboard.type('b');
        await expect(grid.combobox().input).toHaveValue('b');
        await expect.poll(() => grid.combobox().optionLabels()).toEqual(['bar', 'baz']);

        await page.keyboard.type('ar');
        await expect(grid.combobox().input).toHaveValue('bar');
        await expect.poll(() => grid.combobox().optionLabels()).toEqual(['bar']);

        await page.keyboard.press('ArrowDown');
        await expect.poll(() => grid.combobox().highlightedOption()).toBe('bar');
        await page.keyboard.press('Enter');

        await grid.combobox().expectClosed();
        // The cell holds the entry as text and draws no element from it.
        await expect.poll(() => grid.cellText(0, 0)).toContain('bar');
        await expect(grid.cell(0, 0).locator('i:not(.ht-icon)')).toHaveCount(0);
      });
    }
  });
});
