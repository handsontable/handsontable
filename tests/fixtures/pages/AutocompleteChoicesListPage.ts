import { type Locator, type Page, expect } from '@playwright/test';
import { awaitBundle, awaitFixtureBuilt } from '../bundle';
import {
  ComboboxPage, COMBOBOX_OPTION_ROWS, COMBOBOX_HIGHLIGHTED_ROW, COMBOBOX_OPTION_CELLS, COMBOBOX_MATCH_MARK,
} from './ComboboxPage';

/**
 * The slice of the open autocomplete editor the probes below read. `query` is the text the editor last
 * queried its list with: the editor has no public read of it, and it is the only way to tell that the list
 * on screen answers the text a test typed.
 */
interface ListEditor {
  query: string | null;
  TEXTAREA: HTMLTextAreaElement;
  beginEditing(): void;
}

/**
 * What the fixture (`demo/autocomplete-choices-list.html`) puts on `window`. Deliberately not an
 * `interface Window` augmentation: `windowTypes.ts` owns that and already declares `hot` with another
 * shape, so every access here goes through an explicit cast.
 */
interface FixtureWindow {
  hot: {
    selectCell(row: number, col: number): boolean;
    getDataAtCell(row: number, col: number): unknown;
    getSourceDataAtCell(row: number, col: number): unknown;
    setSourceDataAtCell(row: number, col: number, value: unknown): void;
    addHook(name: string, callback: () => void): void;
    getActiveEditor(): ListEditor | undefined;
  };
  initGrid(overrides?: Record<string, unknown>): boolean;
  useFilteringSource(list: string[]): boolean;
  htBuildError?: string;
  __xssTestInjection?: boolean;
  __afterChangeCount?: number;
}

/**
 * Everything the tests compare about the open list, read in one go.
 */
export interface ListState {
  /**
   * The text the list was last queried with. `null` until the editor ran its first query, so a
   * test that waits for the query it typed knows the list on screen answers that query.
   */
  query: string | null;
  /**
   * The labels of the drawn options, top to bottom (`ComboboxPage.optionLabels()`). A list that draws
   * every entry needs `visibleRows` of its length plus one.
   */
  labels: string[];
  /**
   * The phrases each drawn option marks as matching the typed text, top to bottom
   * (`ComboboxPage.markedOptions()`): where the highlight shows.
   */
  highlights: string[][];
}

/**
 * Page object for the autocomplete choices list fixture (`demo/autocomplete-choices-list.html`): a
 * one-column grid that is rebuilt per test with the settings under test.
 *
 * The drawn options are read from the list's DOM in one evaluation together with the editor's query
 * (`listState()`), never from two round trips: the list is redrawn on every query, and two reads that
 * land on either side of one describe two different lists. Text goes in through real key presses, so
 * the editor's own key handling and deferred query are what the tests observe.
 */
export class AutocompleteChoicesListPage {
  /**
   * The Playwright page the fixture is driven through.
   */
  readonly page: Page;
  /**
   * The active theme, passed through to the fixture URL.
   */
  readonly theme: string;
  /**
   * The active bundle, passed through to the fixture URL.
   */
  readonly bundle: string;
  /**
   * The open cell editor's input.
   */
  readonly editor: Locator;
  /**
   * The open editor's list.
   */
  readonly list: ComboboxPage;

  /**
   * Wires up the page object for one theme/bundle leg.
   *
   * @param {Page} page The Playwright page.
   * @param {string} [theme] The theme the fixture loads.
   * @param {string} [bundle] The bundle the fixture loads.
   */
  constructor(page: Page, theme = 'main', bundle = 'umd') {
    this.page = page;
    this.theme = theme;
    this.bundle = bundle;
    // Every editor class keeps its own holder in the DOM for good and only hides it when it closes
    // (`ht_editor_hidden`), so the input of the editor that is open now is the one in a visible holder.
    this.editor = page.locator('.handsontableInputHolder:not(.ht_editor_hidden) .handsontableInput');
    this.list = new ComboboxPage(page);
  }

  /**
   * Navigates to the fixture and waits for its default grid to render. The shared `awaitFixtureBuilt()`
   * waits for the grid or for the constructor failure the fixture captured in `htBuildError`, and rethrows
   * the failure with its cause, so a bad build is a red test with the cause instead of a mute timeout on a
   * missing cell.
   */
  async goto(): Promise<void> {
    await this.page.goto(`/tests/fixtures/demo/autocomplete-choices-list.html?theme=${this.theme}&bundle=${this.bundle}`);
    await awaitBundle(this.page);
    await awaitFixtureBuilt(this.page);
    await this.expectBuilt();
  }

  /**
   * Rebuilds the grid with the given serializable settings merged over the fixture defaults.
   *
   * @param {Record<string, unknown>} [overrides] The settings to build the grid with.
   */
  async initGrid(overrides: Record<string, unknown> = {}): Promise<void> {
    await this.page.evaluate(settings => (window as unknown as FixtureWindow).initGrid(settings), overrides);
    await this.expectBuilt();
  }

  /**
   * Rebuilds the grid with one autocomplete column whose `source` is a function, which cannot cross
   * `evaluate()`, so the fixture builds it inside the page. It answers synchronously with the entries
   * of `list` that match the typed query read as a case-insensitive regular expression, and the
   * column runs with `filter: false`, so the editor only highlights the phrase in what it is given.
   *
   * @param {string[]} list The entries the source chooses from.
   */
  async useFilteringSource(list: string[]): Promise<void> {
    await this.page.evaluate(choices => (window as unknown as FixtureWindow).useFilteringSource(choices), list);
    await this.expectBuilt();
  }

  /**
   * A single data cell of the grid, by visual row and column, via its stable test id.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   * @returns {Locator}
   */
  cell(row: number, col: number): Locator {
    return this.page.getByTestId(`cell-${row}-${col}`);
  }

  /**
   * Selects a cell through the API, so the press cannot land on the cell's dropdown arrow, then opens
   * its editor with Enter and waits for the editor to hold the focus.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   */
  async openEditor(row: number, col: number): Promise<void> {
    await this.page.evaluate(
      ({ r, c }) => (window as unknown as FixtureWindow).hot.selectCell(r, c),
      { r: row, c: col }
    );
    await this.page.keyboard.press('Enter');
    await expect(this.editor).toBeVisible();
    await expect(this.editor).toBeFocused();
  }

  /**
   * Types text into the open editor, one key press per character, the way a user does.
   *
   * @param {string} text The text to type.
   */
  async type(text: string): Promise<void> {
    await this.page.keyboard.type(text);
  }

  /**
   * Presses one key (Playwright's key names) in the open editor.
   *
   * @param {string} key The key to press.
   */
  async press(key: string): Promise<void> {
    await this.page.keyboard.press(key);
  }

  /**
   * Picks the first entry of the open list the way a keyboard user does: ArrowDown to move the
   * highlight onto it, then Enter to commit it, and waits for the editor to close.
   */
  async pickFirstWithKeyboard(): Promise<void> {
    await this.page.keyboard.press('ArrowDown');
    await this.page.keyboard.press('Enter');
    await expect(this.editor).toBeHidden();
  }

  /**
   * Reads the open list in one evaluation, so every value a comparison needs comes from the same
   * moment. Meant for `expect.poll()`: the deferred query and the rendering after it are what a test
   * waits out. Without an open editor every field is empty.
   *
   * @returns {Promise<ListState>}
   */
  async listState(): Promise<ListState> {
    return this.page.evaluate(([rowsSelector, cellSelector, markSelector]) => {
      const editor = (window as unknown as FixtureWindow).hot.getActiveEditor();
      const holder = editor?.TEXTAREA.closest('.handsontableInputHolder');

      if (!editor || !holder) {
        return { query: null, labels: [], highlights: [] };
      }

      const rows = Array.from(holder.querySelectorAll(rowsSelector));

      return {
        query: editor.query,
        // The label rule is `ComboboxPage.#readOptions()`: the trimmed texts of the cells joined with a tab, or
        // the row's own trimmed text when it has no cell (an option of a semantic list), read from its drawn
        // label when it marks a match.
        labels: rows.map((row) => {
          const cells = Array.from(row.querySelectorAll(cellSelector));

          return cells.length > 0
            ? cells.map(cell => (cell.textContent ?? '').trim()).join('\t')
            : ((row.querySelector(':scope > .ht-listbox__label') ?? row).textContent ?? '').trim();
        }),
        highlights: rows.map(row => Array.from(row.querySelectorAll(markSelector)).map(mark => mark.textContent ?? '')),
      };
    }, [COMBOBOX_OPTION_ROWS, COMBOBOX_OPTION_CELLS, COMBOBOX_MATCH_MARK] as const);
  }

  /**
   * How long the open list is and how many of its options it has drawn. The length is the
   * `aria-setsize` the options carry, which a virtualized list writes for the whole list. A lighter read
   * than `listState()` for a list too long to read whole.
   *
   * @returns {Promise<{ rows: number, drawnRows: number }>}
   */
  async listSize(): Promise<{ rows: number, drawnRows: number }> {
    const options = await this.list.optionAria();

    return { rows: Number(options[0]?.setSize ?? 0), drawnRows: options.length };
  }

  /**
   * The cell's current value.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   * @returns {Promise<unknown>}
   */
  async dataAt(row: number, col: number): Promise<unknown> {
    return this.page.evaluate(
      ({ r, c }) => (window as unknown as FixtureWindow).hot.getDataAtCell(r, c),
      { r: row, c: col }
    );
  }

  /**
   * The value the cell stores, before the column's `valueGetter`: a key/value entry stays an object.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   * @returns {Promise<unknown>}
   */
  async sourceDataAt(row: number, col: number): Promise<unknown> {
    return this.page.evaluate(
      ({ r, c }) => (window as unknown as FixtureWindow).hot.getSourceDataAtCell(r, c),
      { r: row, c: col }
    );
  }

  /**
   * What the open list highlights, read in one evaluation: the label of the highlighted option
   * (`null` when nothing is highlighted), the query the list last answered, and the text of the
   * option the editor input names in `aria-activedescendant` (`null` when it names none, or names an
   * element that is not on the page). Meant for `expect.poll()`, which waits out the deferred query.
   *
   * @returns {Promise<{ query: string | null, highlighted: string | null, activeDescendant: string | null }>}
   */
  async highlightState(): Promise<{ query: string | null, highlighted: string | null, activeDescendant: string | null }> {
    return this.page.evaluate(([highlightedRowSelector, cellSelector]) => {
      const editor = (window as unknown as FixtureWindow).hot.getActiveEditor();
      const holder = editor?.TEXTAREA.closest('.handsontableInputHolder');

      if (!editor || !holder) {
        return { query: null, highlighted: null, activeDescendant: null };
      }

      const row = holder.querySelector(highlightedRowSelector);
      const descendantId = editor.TEXTAREA.getAttribute('aria-activedescendant');
      const descendant = descendantId ? document.getElementById(descendantId) : null;
      const cells = row ? Array.from(row.querySelectorAll(cellSelector)) : [];

      return {
        query: editor.query,
        // The label rule is `ComboboxPage.#readOptions()`: the trimmed texts of the cells joined with a tab, or
        // the row's own trimmed text when it has no cell (an option of a semantic list).
        highlighted: row === null
          ? null
          : cells.length > 0
            ? cells.map(cell => (cell.textContent ?? '').trim()).join('\t')
            : ((row.querySelector(':scope > .ht-listbox__label') ?? row).textContent ?? '').trim(),
        activeDescendant: descendant
          ? (descendant.querySelector(':scope > .ht-listbox__label') ?? descendant).textContent
          : null,
      };
    }, [COMBOBOX_HIGHLIGHTED_ROW, COMBOBOX_OPTION_CELLS] as const);
  }

  /**
   * Selects a cell through the API without opening its editor, so the next printable key opens it
   * with that key (a fast edit).
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   */
  async selectCell(row: number, col: number): Promise<void> {
    await this.page.evaluate(
      ({ r, c }) => (window as unknown as FixtureWindow).hot.selectCell(r, c),
      { r: row, c: col }
    );
  }

  /**
   * Writes a value into a cell's source data through the API, the way an application changes the
   * cell under an open editor. The open editor takes the written value as its own.
   *
   * @param {number} row The physical row index.
   * @param {number} col The physical column index.
   * @param {unknown} value The value to write.
   */
  async setSourceDataAt(row: number, col: number, value: unknown): Promise<void> {
    await this.page.evaluate(
      ({ r, c, v }) => (window as unknown as FixtureWindow).hot.setSourceDataAtCell(r, c, v),
      { r: row, c: col, v: value }
    );
  }

  /**
   * Starts counting the `afterChange` calls that carry changes, so a test can tell a confirm that
   * wrote a value (even an equal one) from one that wrote nothing.
   */
  async countChanges(): Promise<void> {
    await this.page.evaluate(() => {
      const fixture = window as unknown as FixtureWindow;

      fixture.__afterChangeCount = 0;
      fixture.hot.addHook('afterChange', (changes?: unknown) => {
        if (changes) {
          fixture.__afterChangeCount = (fixture.__afterChangeCount ?? 0) + 1;
        }
      });
    });
  }

  /**
   * How many `afterChange` calls carried changes since `countChanges()`.
   *
   * @returns {Promise<number>}
   */
  async changeCount(): Promise<number> {
    return this.page.evaluate(() => (window as unknown as FixtureWindow).__afterChangeCount ?? 0);
  }

  /**
   * Asks the open editor to begin editing again, as a double-click on the edited cell does
   * (`EditorManager` opens the editor in full edit mode with no initial value).
   */
  async beginEditingAgain(): Promise<void> {
    await this.page.evaluate(() => {
      (window as unknown as FixtureWindow).hot.getActiveEditor()?.beginEditing();
    });
  }

  /**
   * Presses the page outside the grid and the open list, the way a user leaves an edit with the
   * mouse, and waits for the editor to close.
   */
  async clickOutside(): Promise<void> {
    // The page's top-left corner: the body's margin (1rem) keeps the grid and the list clear of it.
    await this.page.mouse.click(2, 2);
    await expect(this.editor).toBeHidden();
  }

  /**
   * What the `onerror` handler of the injected `<img>` writes: `true` once the browser ran it, and
   * `undefined` until then. The handler fires when the image fails to load, a task after the markup
   * is written, so a test polls this rather than reading it once.
   *
   * @returns {Promise<boolean | undefined>}
   */
  async injectedHandlerRan(): Promise<boolean | undefined> {
    return this.page.evaluate(() => (window as unknown as FixtureWindow).__xssTestInjection);
  }

  /**
   * Rethrows a constructor failure the fixture captured in `htBuildError` (a rebuild through `initGrid()` runs
   * after `goto()`, so the shared wait does not cover it), then waits for the grid to render.
   */
  private async expectBuilt(): Promise<void> {
    const buildError = await this.page.evaluate(() => (window as unknown as FixtureWindow).htBuildError ?? null);

    if (buildError !== null) {
      throw new Error(`Handsontable constructor threw in the fixture:\n${buildError}`);
    }

    await expect(this.cell(0, 0)).toBeVisible();
  }
}
