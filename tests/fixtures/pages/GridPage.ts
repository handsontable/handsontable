import { type Page, type Locator, expect } from '@playwright/test';
import { readClipboardText } from '../clipboard';

/**
 * Page Object for the Handsontable demo fixture.
 *
 * The point of a page object: tests express intent (`editCell`, `rowCount`),
 * and the selectors + interaction mechanics live here, in one place. When the
 * DOM shifts, one file changes, not every spec. Selectors prefer `data-testid`
 * (stamped by the fixture renderer) over structural CSS, so hooks are stable
 * and unambiguous. Waits are condition-based — never fixed timeouts.
 */
export class GridPage {
  readonly page: Page;
  readonly theme: string;
  readonly bundle: string;
  readonly grid: Locator;
  readonly addRowButton: Locator;

  constructor(page: Page, theme = 'main', bundle = 'umd') {
    this.page = page;
    this.theme = theme;
    this.bundle = bundle;
    this.grid = page.getByTestId('grid');
    this.addRowButton = page.getByTestId('add-row');
  }

  /**
   * Navigate to the fixture and wait for the grid to render. The active theme
   * and bundle are passed as query params so the fixture loads the matching
   * stylesheet and Handsontable build (umd/full-min — the Puppeteer parity
   * legs). We wait on a real DOM condition (the first cell is visible) rather
   * than a custom readiness flag or a fixed timeout — the web-first pattern
   * the authoring skill teaches.
   */
  async goto(): Promise<void> {
    await this.page.goto(`/tests/fixtures/demo/grid.html?theme=${this.theme}&bundle=${this.bundle}`);
    await expect(this.cell(0, 0)).toBeVisible();
  }

  /** A single data cell, by visual row/column, via its stable test id. */
  cell(row: number, col: number): Locator {
    return this.page.getByTestId(`cell-${row}-${col}`);
  }

  /** Assert a cell shows the expected text (web-first, auto-retrying). */
  async expectCell(row: number, col: number, text: string): Promise<void> {
    await expect(this.cell(row, col)).toHaveText(text);
  }

  /** Open a cell's editor, type a value, and commit it. */
  async editCell(row: number, col: number, value: string): Promise<void> {
    await this.cell(row, col).dblclick();
    const editor = this.page.locator('.handsontableInput');
    await expect(editor).toBeVisible();
    await editor.fill(value);
    await editor.press('Enter');
  }

  /** Click a cell to select it. */
  async selectCell(row: number, col: number): Promise<void> {
    await this.cell(row, col).click();
  }

  /** Press a sequence of keys — e.g. keyboard navigation across the grid. */
  async pressKeys(...keys: string[]): Promise<void> {
    for (const key of keys) {
      await this.page.keyboard.press(key);
    }
  }

  /** Type into the currently selected cell (HOT fast-edit) and commit with Enter. */
  async typeIntoSelected(value: string): Promise<void> {
    await this.page.keyboard.type(value);
    await this.page.keyboard.press('Enter');
  }

  /** The number of rendered data rows in the master overlay. */
  rowLocator(): Locator {
    return this.page.locator('.ht_master .htCore tbody tr');
  }

  async rowCount(): Promise<number> {
    return this.rowLocator().count();
  }

  /** Open the context menu on a cell and wait for it to be visible. */
  async openContextMenu(row: number, col: number): Promise<void> {
    await this.cell(row, col).click({ button: 'right' });
    await expect(this.page.locator('.htContextMenu.handsontable')).toBeVisible();
  }

  /** Click a context-menu entry by its visible label (e.g. "Copy", "Cut"). */
  async clickContextMenuItem(label: string): Promise<void> {
    await this.page
      .locator('.htContextMenu > .ht-menu__list > li')
      .filter({ hasText: new RegExp(`^${label}$`) })
      .click();
  }

  /**
   * Put plain text on the real clipboard (requires clipboard-write permission). The Async
   * Clipboard API rejects while the document is unfocused, so interact with the page first.
   */
  async writeClipboardText(text: string): Promise<void> {
    await this.page.evaluate(value => navigator.clipboard.writeText(value), text);
  }

  /**
   * Put both clipboard flavors on the real clipboard, the way a spreadsheet app does.
   * Handsontable prefers `text/html` whenever it holds a table, so passing a different
   * `text` makes it unambiguous which flavor a paste actually consumed.
   */
  async writeClipboardHtml(html: string, text: string): Promise<void> {
    await this.page.evaluate(async ({ htmlValue, textValue }) => {
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/html': new Blob([htmlValue], { type: 'text/html' }),
          'text/plain': new Blob([textValue], { type: 'text/plain' }),
        }),
      ]);
    }, { htmlValue: html, textValue: text });
  }

  /** Read the page clipboard (requires clipboard-read permission). */
  async clipboardText(): Promise<string> {
    return readClipboardText(this.page);
  }

  /**
   * How many times the plugin ran a paste to completion, counted through `afterPaste` (fixture
   * probe). One Ctrl+V must produce exactly one, however many listeners saw the event.
   */
  async pasteHookCalls(): Promise<number> {
    return this.page.evaluate(() => (window as any).__pasteHookCalls);
  }

  /** The grid's current selection, or `null` when nothing is selected. */
  async selected(): Promise<number[][] | null> {
    return this.page.evaluate(() => (window as any).hot.getSelected() ?? null);
  }

  /** Apply settings through `updateSettings()`. */
  async updateSettings(settings: Record<string, unknown>): Promise<void> {
    await this.page.evaluate(value => (window as any).hot.updateSettings(value), settings);
  }

  /** Replace the grid's data through `loadData()`. */
  async loadData(rows: string[][]): Promise<void> {
    await this.page.evaluate(data => (window as any).hot.loadData(data), rows);
  }

  /**
   * Appends a toolbar with a text field after the grid and registers it as a focus scope of the
   * application's own, with no shortcuts context of its own (so it keeps the default `grid` context).
   *
   * @returns {Promise<Locator>} The toolbar's text field.
   */
  async addToolbarScopeWithField(): Promise<Locator> {
    await this.page.evaluate(() => {
      const toolbar = document.createElement('div');
      const field = document.createElement('input');

      field.type = 'text';
      field.setAttribute('aria-label', 'Search');
      field.setAttribute('data-testid', 'toolbar-field');
      toolbar.appendChild(field);
      document.body.appendChild(toolbar);
      (window as any).hot.getFocusScopeManager().registerScope('app-toolbar', toolbar);
    });

    return this.page.getByTestId('toolbar-field');
  }

  /**
   * The id of the focus scope that holds the keyboard, whether the grid listens, and whether the cell
   * editor is open, read in one evaluation.
   *
   * @returns {Promise<{scope: string | null, listening: boolean, editorOpened: boolean}>}
   */
  async keyboardState(): Promise<{ scope: string | null; listening: boolean; editorOpened: boolean }> {
    return this.page.evaluate(() => {
      const { hot } = window as any;

      return {
        scope: hot.getFocusScopeManager().getActiveScopeId(),
        listening: hot.isListening(),
        editorOpened: hot.getActiveEditor()?.isOpened() ?? false,
      };
    });
  }

  /**
   * Append a focusable field after the grid, so Shift+Tab from it enters the grid from below.
   */
  async appendFieldBelow(): Promise<Locator> {
    await this.page.evaluate(() => {
      const field = document.createElement('textarea');

      field.setAttribute('data-testid', 'field-below');
      document.body.appendChild(field);
    });

    return this.page.getByTestId('field-below');
  }
}
