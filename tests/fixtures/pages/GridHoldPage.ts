import { type Page, type Locator, expect } from '@playwright/test';
import { awaitBundle } from '../bundle';

export interface HoldLogEntry {
  hook: string;
  rows: number;
  firstValue: unknown;
  menuOpened: boolean;
  secondRowValue: unknown;
  contextMenuOpened: boolean;
  sweepInProgress: boolean;
}

export interface EditLogEntry {
  hook: string;
  onHold: boolean;
  editorOpened: boolean;
  focusTag: string | null;
  focusInGrid: boolean;
}

export type GridHoldMode = 'plain' | 'formulas' | 'editors' | 'autosize';

/**
 * Page object for the on-hold state fixture: a 12,000 x 4 grid with filters and sorting, large enough for
 * a user action to run on hold, with one button before it and one after it.
 */
export class GridHoldPage {
  readonly page: Page;
  readonly theme: string;
  readonly bundle: string;
  readonly root: Locator;
  readonly wrapper: Locator;
  readonly afterButton: Locator;
  readonly beforeButton: Locator;
  readonly contextMenu: Locator;
  readonly selectEditor: Locator;
  readonly dateEditor: Locator;
  readonly filterOkButton: Locator;
  readonly clearValuesLink: Locator;
  readonly editorField: Locator;
  readonly politeAnnouncer: Locator;

  constructor(page: Page, theme = 'main', bundle = 'umd') {
    this.page = page;
    this.theme = theme;
    this.bundle = bundle;
    this.root = page.locator('[data-testid="grid"] .ht-wrapper.handsontable').first();
    this.wrapper = page.locator('[data-testid="grid"] .ht-root-wrapper').first();
    this.afterButton = page.getByTestId('after');
    this.beforeButton = page.getByTestId('before');
    this.contextMenu = page.locator('.htContextMenu').first();
    this.selectEditor = page.locator('.htSelectEditor select');
    this.dateEditor = page.locator('[data-testid="grid"] input[type="date"]');
    this.filterOkButton = page.locator('.htDropdownMenu .htUIButtonOK input');
    this.clearValuesLink = page.locator('.htDropdownMenu .htUIClearAll a');
    this.editorField = page.locator('[data-testid="grid"] textarea.handsontableInput');
    this.politeAnnouncer = page.locator('.ht-portal [aria-live="polite"]');
  }

  /**
   * Opens the fixture and waits for the first cell.
   *
   * @param {string} [mode] The grid of the fixture: `plain` (12,000 rows of text), `formulas` (12,000 rows
   * whose column B reads cell A1), `editors` (40 rows with a select, a dropdown, a date and a checkbox column)
   * or `autosize` (12,000 rows of 120 columns sized by AutoColumnSize, which measures them in idle tasks).
   */
  async goto(mode: GridHoldMode = 'plain'): Promise<void> {
    await this.page.goto(
      `/tests/fixtures/demo/grid-hold.html?theme=${this.theme}&bundle=${this.bundle}&mode=${mode}`
    );
    await awaitBundle(this.page);
    await expect(this.cell(0, 0)).toBeVisible();
  }

  /**
   * A data cell by its visual coordinates.
   *
   * @param {number} row The visual row.
   * @param {number} col The visual column.
   * @returns {Locator}
   */
  cell(row: number, col: number): Locator {
    return this.page.locator('.ht_master').getByTestId(`cell-${row}-${col}`);
  }

  /**
   * The corner header cell of the grid.
   *
   * @returns {Locator}
   */
  cornerCell(): Locator {
    return this.page.locator('.ht_clone_top_inline_start_corner thead th').first();
  }

  /**
   * Selects a cell or a header through the API and waits for the browser focus to follow.
   *
   * @param {number} row The visual row, `-1` for the column header.
   * @param {number} col The visual column.
   */
  async select(row: number, col: number): Promise<void> {
    await this.page.evaluate(([r, c]) => {
      const { hot } = window as any;

      hot.selectCell(r, c);
      hot.listen();
    }, [row, col]);
    await expect.poll(() => this.selection()).toEqual([[row, col, row, col]]);
    await expect.poll(() => this.isFocusInGrid()).toBe(true);
  }

  /**
   * Begins a manual hold and keeps the release function on the window.
   *
   * @param {object} [options] The options of the hold.
   */
  async hold(options: { indicator?: boolean, indicatorDelay?: number } = {}): Promise<void> {
    await this.page.evaluate((holdOptions) => {
      const win = window as any;

      win.__release = win.hot.hold(holdOptions);
    }, options);
  }

  /**
   * Releases the manual hold.
   */
  async release(): Promise<void> {
    await this.page.evaluate(() => (window as any).__release());
  }

  /**
   * Whether the grid is on hold.
   *
   * @returns {Promise<boolean>}
   */
  async isOnHold(): Promise<boolean> {
    return this.page.evaluate(() => (window as any).hot.isOnHold());
  }

  /**
   * What the hold wrote on the grid's elements: the busy attribute of the root element, and the classes
   * of the hold and of its spinner.
   *
   * @returns {Promise<object>}
   */
  async holdMarkers(): Promise<{ ariaBusy: string | null, role: string | null, held: boolean, spinner: boolean }> {
    return this.page.evaluate(() => {
      const { hot } = window as any;

      return {
        ariaBusy: hot.rootElement.getAttribute('aria-busy'),
        role: hot.rootElement.getAttribute('role'),
        held: hot.rootWrapperElement.classList.contains('ht-on-hold'),
        spinner: hot.rootElement.classList.contains('ht-on-hold-indicator') &&
          document.querySelectorAll('.ht-on-hold-corner').length === 1,
      };
    });
  }

  /**
   * Empties the log of the hold hooks.
   */
  async clearHoldLog(): Promise<void> {
    await this.page.evaluate(() => {
      (window as any).__holdLog.length = 0;
    });
  }

  /**
   * The hold hooks fired so far, each with what the grid showed at that moment.
   *
   * @returns {Promise<HoldLogEntry[]>}
   */
  async holdLog(): Promise<HoldLogEntry[]> {
    return this.page.evaluate(() => (window as any).__holdLog);
  }

  /**
   * The writes an editor made so far (`beforeChange` and `afterChange` with the `edit` source), each with
   * the state of the hold, the editor and the browser focus at that moment.
   *
   * @returns {Promise<EditLogEntry[]>}
   */
  async editLog(): Promise<EditLogEntry[]> {
    return this.page.evaluate(() => (window as any).__editLog);
  }

  /**
   * The tag of the focused element, and whether it is inside the grid.
   *
   * @returns {Promise<{ tag: string | null, inGrid: boolean }>}
   */
  async focusedElement(): Promise<{ tag: string | null, inGrid: boolean }> {
    return this.page.evaluate(() => {
      const focused = document.activeElement;

      return {
        tag: focused?.tagName ?? null,
        inGrid: !!focused && (window as any).hot.rootElement.contains(focused),
      };
    });
  }

  /**
   * Loads the data again, which starts a column size sweep, then puts the grid on hold and releases that
   * hold at once.
   *
   * @returns {Promise<object>} Whether the sweep ran when the hold began, whether the grid stayed on hold
   * after the release, and whether the sweep still ran when the grid left the on-hold state.
   */
  async holdDuringSweep(): Promise<{
    sweepAtHold: boolean, heldAfterRelease: boolean | null, sweepAtRelease: boolean | null,
  }> {
    return this.page.evaluate(() => (window as any).holdDuringSweep());
  }

  /**
   * The selection as `getSelected()` returns it.
   *
   * @returns {Promise<number[][] | undefined>}
   */
  async selection(): Promise<number[][] | undefined> {
    return this.page.evaluate(() => (window as any).hot.getSelected());
  }

  /**
   * The number of rows the grid shows.
   *
   * @returns {Promise<number>}
   */
  async countRows(): Promise<number> {
    return this.page.evaluate(() => (window as any).hot.countRows());
  }

  /**
   * The value of a cell.
   *
   * @param {number} row The visual row.
   * @param {number} col The visual column.
   * @returns {Promise<unknown>}
   */
  async dataAt(row: number, col: number): Promise<unknown> {
    return this.page.evaluate(([r, c]) => (window as any).hot.getDataAtCell(r, c), [row, col]);
  }

  /**
   * Whether the active editor is open.
   *
   * @returns {Promise<boolean>}
   */
  async isEditorOpen(): Promise<boolean> {
    return this.page.evaluate(() => (window as any).hot.getActiveEditor()?.isOpened() === true);
  }

  /**
   * Whether the browser focus is inside the grid's root wrapper.
   *
   * @returns {Promise<boolean>}
   */
  async isFocusInGrid(): Promise<boolean> {
    return this.page.evaluate(() => {
      const wrapper = document.querySelector('[data-testid="grid"] .ht-root-wrapper');

      return !!wrapper && wrapper.contains(document.activeElement);
    });
  }

  /**
   * Filters the first column down to one row through the API.
   */
  async filterToOneRow(): Promise<void> {
    await this.page.evaluate(() => {
      const filters = (window as any).hot.getPlugin('filters');

      filters.addCondition(0, 'eq', ['A5']);
      filters.filter();
    });
  }

  /**
   * Starts synchronous work on hold without waiting for it, and waits until the grid is on hold.
   *
   * @param {number} duration How long the work blocks the page, in milliseconds.
   */
  async startBlockingWorkOnHold(duration: number): Promise<void> {
    await this.page.evaluate((ms) => {
      const win = window as any;

      win.__workResult = undefined;
      win.hot.runOnHold(() => win.busyWait(ms)).then((result: unknown) => {
        win.__workResult = result;
      });
    }, duration);
  }

  /**
   * The result of the work started with `startBlockingWorkOnHold()`, `undefined` until it ends.
   *
   * @returns {Promise<unknown>}
   */
  async workResult(): Promise<unknown> {
    return this.page.evaluate(() => (window as any).__workResult);
  }

  /**
   * The cell element the grid renders for the given coordinates, whatever its renderer.
   *
   * @param {number} row The visual row.
   * @param {number} col The visual column.
   * @returns {Promise<{ x: number, y: number }>} The center of the cell on the page.
   */
  async cellCenter(row: number, col: number): Promise<{ x: number, y: number }> {
    return this.page.evaluate(([r, c]) => {
      const rect = (window as any).hot.getCell(r, c).getBoundingClientRect();

      return { x: rect.left + (rect.width / 2), y: rect.top + (rect.height / 2) };
    }, [row, col]);
  }

  /**
   * Writes text to the system clipboard, for a paste made with the keyboard shortcut.
   *
   * @param {string} text The text to put on the clipboard.
   */
  async writeClipboard(text: string): Promise<void> {
    await this.page.evaluate(value => navigator.clipboard.writeText(value), text);
  }

  /**
   * Writes a value through the data API, which never puts the grid on hold.
   *
   * @param {number} row The visual row.
   * @param {number} col The visual column.
   * @param {*} value The value.
   */
  async setDataAt(row: number, col: number, value: unknown): Promise<void> {
    await this.page.evaluate(([r, c, v]) => (window as any).hot.setDataAtCell(r, c, v), [row, col, value]);
  }

  /**
   * The vertical scroll position of the grid's own scroll container.
   *
   * @returns {Promise<number>}
   */
  async scrollTop(): Promise<number> {
    return this.page.evaluate(() => (window as any).hot.view._wt.wtTable.holder.scrollTop);
  }

  /**
   * The key of the item the keyboard highlights in the open context menu.
   *
   * @returns {Promise<string|undefined>}
   */
  async contextMenuSelectedKey(): Promise<string | undefined> {
    return this.page.evaluate(() => (window as any).hot.getPlugin('contextMenu').menu?.getSelectedItem()?.key);
  }

  /**
   * The computed styles of the corner header cell's spinner (`::before`) and license glyph (`::after`).
   *
   * @returns {Promise<object>}
   */
  async cornerPseudoStyles(): Promise<{
    spinnerContent: string, spinnerAnimation: string, spinnerWidth: number, spinnerStart: string,
    glyphContent: string, glyphWidth: number, glyphStart: string, glyphAnimation: string,
  }> {
    return this.page.evaluate(() => {
      const corner = document.querySelector('.ht-on-hold-corner thead tr:first-child th:first-child')!;
      const spinner = getComputedStyle(corner, '::before');
      const glyph = getComputedStyle(corner, '::after');

      return {
        spinnerContent: spinner.content,
        spinnerAnimation: spinner.animationName,
        spinnerWidth: parseFloat(spinner.width),
        spinnerStart: spinner.insetInlineStart,
        glyphContent: glyph.content,
        glyphWidth: parseFloat(glyph.width),
        glyphStart: glyph.insetInlineStart,
        glyphAnimation: glyph.animationName,
      };
    });
  }

  /**
   * A choice in the open list of a dropdown editor.
   *
   * @param {string} label The text of the choice.
   * @returns {Locator}
   */
  dropdownChoice(label: string): Locator {
    return this.page.locator('.autocompleteEditor td', { hasText: label }).first();
  }

}
