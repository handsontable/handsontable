import { test, expect, THEMES_TAG, BUNDLES_TAG } from '../fixtures/test';
import { AutocompleteChoicesListPage } from '../fixtures/pages/AutocompleteChoicesListPage';

const CHOICES = ['yellow', 'red', 'orange', 'green', 'blue', 'gray', 'black', 'white', 'purple', 'lime', 'olive', 'cyan'];

/**
 * The `visibleRows` of the lists that draw every choice: one more than the choices, so each reads through
 * `optionLabels()`.
 */
const ALL_ROWS = CHOICES.length + 1;

/**
 * The list of choices an autocomplete cell opens: what it holds, in which order, how it marks the text
 * the user typed, and what it does with HTML entries.
 *
 * The list is drawn after a query the editor defers a few milliseconds behind
 * the key press, so every read below is polled until the list answers the query the test sent. Nothing
 * here waits a fixed number of frames. Only the default row count reads how much of an option is on
 * screen, which the theme's row height decides, so the themes are declared; the bundle axis is declared
 * because the full bundle is where this surface has flaked.
 */
test.describe('autocomplete choices list', { tag: [THEMES_TAG, BUNDLES_TAG] }, () => {
  let grid: AutocompleteChoicesListPage;

  /**
   * One read of the open list: the labels of the options it draws, in order.
   */
  async function listedChoices() {
    return (await grid.listState()).labels;
  }

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new AutocompleteChoicesListPage(page, theme, bundle);
    await grid.goto();
  });

  // A very long list (dev-handsontable#2313) opens: the editor opens and the list draws its rows. How
  // fast it does so is not asserted here, a timing budget belongs to `performance-tests/`; the poll's
  // own timeout is the only bound, and a list that took the page down would not get there.
  test('opens the editor and draws the list when the choice list is very long', async() => {
    // Distinct numbers, in an order that is not sorted, like the random ones the legacy case used.
    const options = Array.from({ length: 25000 }, (_, index) => ((index * 7919) % 25000) / 25000);

    await grid.initGrid({
      data: [[], [], [], [], []],
      columns: [
        {
          type: 'autocomplete',
          source: options,
        },
      ],
    });
    await grid.openEditor(0, 0);

    // One read for both facts: the list is loaded with every option and has drawn rows of it.
    await expect.poll(async() => {
      const { rows, drawnRows } = await grid.listSize();

      return { rows, hasDrawnRows: drawnRows > 0 };
    }).toEqual({ rows: options.length, hasDrawnRows: true });
  });

  // The `visibleRows` default is 10, on every theme. The list draws the next option and a buffer row beyond
  // the tenth too, but the holder clips them, so the count is of the options with a part on screen. A source
  // of thirty makes the count unambiguous.
  for (const editor of ['autocomplete', 'dropdown']) {
    test(`shows ten options at once in a ${editor} list that leaves visibleRows unset`, async() => {
      await grid.initGrid({
        editor,
        source: Array.from({ length: 30 }, (_, index) => `Choice ${index}`),
        height: 1000,
      });
      await grid.openEditor(0, 0);

      await expect.poll(async() => {
        const heights = await Promise.all((await grid.list.optionLabels())
          .map(label => grid.list.optionVisibleHeight(label)));

        return heights.filter(height => height > 0).length;
      }).toBe(10);
    });
  }

  // With `sortByRelevance: true` the user sees the choices in the order the `source` gives them.
  test('lists the choices in source order when sortByRelevance is true', async() => {
    await grid.initGrid({
      editor: 'autocomplete',
      source: CHOICES,
      sortByRelevance: true,
      visibleRows: ALL_ROWS,
      height: 1000,
    });
    await grid.openEditor(0, 0);

    await expect.poll(listedChoices).toEqual(CHOICES);
  });

  // With `sortByRelevance: false` the user sees the choices sorted alphabetically.
  test('lists the choices alphabetically when sortByRelevance is false', async() => {
    const sortedChoices = [...CHOICES].sort();

    await grid.initGrid({
      editor: 'autocomplete',
      source: CHOICES,
      sortByRelevance: false,
      visibleRows: ALL_ROWS,
      height: 1000,
    });
    await grid.openEditor(0, 0);

    await expect.poll(listedChoices).toEqual(sortedChoices);
  });

  test.describe('highlighting the typed phrase', () => {
    test.beforeEach(async() => {
      await grid.useFilteringSource(['Male', 'Female']);
      expect(await grid.dataAt(0, 0)).toBeNull();
      await grid.openEditor(0, 0);
    });

    // Typing `Male` marks the phrase wherever it sits in an entry: all of `Male`, the tail of `Female`.
    test('marks the matching phrase in the listed entries', async() => {
      await grid.type('Male');

      await expect.poll(async() => {
        const { query, labels, highlights } = await grid.listState();

        return { query, labels, highlights };
      }).toEqual({ query: 'Male', labels: ['Male', 'Female'], highlights: [['Male'], ['male']] });
    });

    // The typed text is a plain phrase, never a regular expression: `M|F` marks nothing, because no entry
    // contains those three characters, even though the filtering source reads it as a pattern that lists
    // both entries. The same list marks a plain phrase right after, so the missing marks are the editor's
    // doing and not a list that cannot mark at all.
    test('does not read the typed text as a regular expression when it highlights', async() => {
      await grid.type('M|F');

      await expect.poll(async() => {
        const { query, labels, highlights } = await grid.listState();

        return { query, labels, highlights };
      }).toEqual({ query: 'M|F', labels: ['Male', 'Female'], highlights: [[], []] });

      await grid.press('Backspace');
      await grid.press('Backspace');

      await expect.poll(async() => {
        const { query, labels, highlights } = await grid.listState();

        return { query, labels, highlights };
      }).toEqual({ query: 'M', labels: ['Male', 'Female'], highlights: [['M'], ['m']] });
    });
  });

  test.describe('HTML entries (allowHtml)', () => {
    // With `allowHtml` the list draws the entries as markup and narrows to the entries whose visible text
    // holds what was typed. The choice the user picks is written to the cell as the markup it is.
    test('lists, narrows and commits HTML entries', async() => {
      await grid.initGrid({
        columns: [
          {
            type: 'autocomplete',
            source: ['<b>foo <span>zip</span></b>', '<i>bar</i>', '<strong>baz</strong>'],
            allowHtml: true,
          },
        ],
      });
      expect(await grid.dataAt(0, 0)).toBeNull();
      await grid.openEditor(0, 0);

      // The labels read the text the entries render. The tags read their markup, so a list that wrote
      // the entries as stripped text passes the labels and fails the tags.
      await expect.poll(listedChoices).toEqual(['foo zip', 'bar', 'baz']);
      await expect.poll(() => grid.list.optionElementTags()).toEqual([['b', 'span'], ['i'], ['strong']]);

      await grid.type('b');

      await expect.poll(async() => {
        const { query, labels } = await grid.listState();

        return { query, labels };
      }).toEqual({ query: 'b', labels: ['bar', 'baz'] });
      await expect.poll(() => grid.list.optionElementTags()).toEqual([['i'], ['strong']]);

      await grid.type('ar');

      await expect.poll(async() => {
        const { query, labels } = await grid.listState();

        return { query, labels };
      }).toEqual({ query: 'bar', labels: ['bar'] });
      await expect.poll(() => grid.list.optionElementTags()).toEqual([['i']]);

      await grid.pickFirstWithKeyboard();

      // The cell's dropdown arrow carries its own decorative `<i class="ht-icon">`, ahead of the cell's
      // content in the DOM, so it is left out to reach the `<i>` the picked entry injected.
      await expect(grid.cell(0, 0).locator('i:not(.ht-icon)')).toHaveText('bar');
      expect(await grid.dataAt(0, 0)).toBe('<i>bar</i>');
    });

    // `allowHtml` is an explicit opt-in to raw markup: the list writes the entries as they are, without
    // sanitizing them, so an `onerror` handler in one of them runs once the list opens.
    test('renders HTML entries without sanitizing their content', async() => {
      const entries = [
        '<b>foo <span>zip</span></b>',
        '<i>bar</i><img src onerror="__xssTestInjection = true">',
        '<strong>baz</strong>',
      ];

      await grid.initGrid({
        columns: [
          {
            type: 'autocomplete',
            source: entries,
            allowHtml: true,
          },
        ],
      });
      await grid.openEditor(0, 0);

      // The handler runs when the image fails to load, a task after the markup is written.
      await expect.poll(() => grid.injectedHandlerRan()).toBe(true);
      // The entries are parsed as markup: the list shows their text, never the tags.
      await expect.poll(async() => (await grid.listState()).labels).toEqual(['foo zip', 'bar', 'baz']);
    });
  });
});
