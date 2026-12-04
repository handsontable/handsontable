import { type Page, type Locator, expect } from '@playwright/test';
import { type Bundle } from '../bundle';
import { type MenuPage } from './MenuPage';
import { UiHostPage } from './UiHostPage';

/**
 * Page object for the column menu (the `DropdownMenu` plugin) specs. It builds one grid in the plain
 * host of `demo/ui-host.html` and reads the menu through `MenuPage`, so no spec reads the menu's
 * nested grid.
 *
 * A spec whose settings hold functions (an item's `callback` or `disabled`, a hook) builds the grid
 * with `buildGridWith()`, whose callback runs in the page and calls `window.buildGrid()` there.
 */
export class DropdownMenuGridPage extends UiHostPage {
  /**
   * Builds the page object for one theme and bundle.
   *
   * @param {Page} page The Playwright page.
   * @param {string} theme The active theme.
   * @param {Bundle} bundle The active bundle.
   */
  constructor(page: Page, theme = 'main', bundle: Bundle = 'umd') {
    super(page, 'plain', theme, bundle);
  }

  /**
   * Builds the grid from settings that hold functions. The callback runs in the page: it calls
   * `window.buildGrid(settings)` itself. A constructor error fails with its message.
   *
   * @param {Function} build The in-page builder.
   * @param {unknown} [arg] A serializable argument passed to the builder.
   */
  async buildGridWith<A>(build: (arg: A) => Promise<void> | void, arg?: A): Promise<void> {
    await this.page.evaluate(build, arg as A);

    const buildError = await this.page.evaluate(() => (window as unknown as { htBuildError?: string }).htBuildError ?? null);

    if (buildError !== null) {
      throw new Error(`Handsontable constructor threw:\n${buildError}`);
    }

    await expect(this.cell(0, 0)).toBeVisible();
  }

  /**
   * The column menu, read in the page.
   *
   * @returns {MenuPage} The menu.
   */
  columnMenu(): MenuPage {
    return this.menu('dropdown');
  }

  /**
   * The button in a column header that opens the column menu.
   *
   * @param {number} col The visual column index.
   * @returns {Locator} The button.
   */
  menuButton(col: number): Locator {
    return this.header(col).locator('.changeType');
  }

  /**
   * Selects a range through the API (`hot.selectCell()`), with the focus on its start corner.
   *
   * @param {number} fromRow The start row (negative for a header).
   * @param {number} fromCol The start column (negative for a header).
   * @param {number} [toRow] The end row.
   * @param {number} [toCol] The end column.
   */
  async selectCells(fromRow: number, fromCol: number, toRow = fromRow, toCol = fromCol): Promise<void> {
    await this.page.evaluate(([r1, c1, r2, c2]) => (window as unknown as {
      hot: { selectCell(r1: number, c1: number, r2: number, c2: number): void };
    }).hot.selectCell(r1, c1, r2, c2), [fromRow, fromCol, toRow, toCol]);
  }

  /**
   * Waits for two animation frames of the page, in one evaluation: a bounded settle before a
   * negative read, used only beside a positive control in the same test.
   */
  async settleTwoFrames(): Promise<void> {
    await this.page.evaluate(() => new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    }));
  }

  /**
   * Opens the column menu from the keyboard: selects a cell through the API, then presses
   * Shift+Alt+ArrowDown. It waits for the menu only when `expectOpen` is true.
   *
   * @param {number} row The visual row index (negative for a header).
   * @param {number} col The visual column index.
   * @param {boolean} [expectOpen] Whether to wait for the menu.
   * @returns {Promise<MenuPage>} The menu.
   */
  async openColumnMenuWithKeyboard(row: number, col: number, expectOpen = true): Promise<MenuPage> {
    await this.selectCells(row, col);
    await this.page.keyboard.press('Shift+Alt+ArrowDown');

    const menu = this.columnMenu();

    if (expectOpen) {
      await menu.expectOpen();
    }

    return menu;
  }
}
