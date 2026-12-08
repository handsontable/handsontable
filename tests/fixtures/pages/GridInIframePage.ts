import { type Page, type Frame, type FrameLocator, type Locator } from '@playwright/test';
import { type Bundle, BUNDLE_POLLING_MS, assertKnownBundle } from '../bundle';
import { MenuPage } from './MenuPage';

/**
 * Page object for `grid-in-iframe.html`: `grid.html` in an iframe that loads the bundle itself, inside
 * a parent page with an area of its own to press.
 */
export class GridInIframePage {
  readonly page: Page;

  readonly theme: string;

  readonly bundle: Bundle;

  readonly frameScope: FrameLocator;

  /**
   * @param {Page} page The Playwright page.
   * @param {string} theme The theme the fixture loads.
   * @param {Bundle} bundle The bundle the iframe loads.
   */
  constructor(page: Page, theme = 'main', bundle: Bundle = 'umd') {
    this.page = page;
    this.theme = theme;
    this.bundle = bundle;
    this.frameScope = page.frameLocator('[data-testid="frame"]');
  }

  /**
   * Opens the fixture and waits for the grid inside the iframe.
   */
  async goto(): Promise<void> {
    assertKnownBundle(this.bundle, '(page, theme, bundle)');

    const query = new URLSearchParams({ theme: this.theme, bundle: this.bundle });

    await this.page.goto(`/tests/fixtures/demo/grid-in-iframe.html?${query}`);
    await (await this.#frame()).waitForFunction(() => !!(window as unknown as { hot?: unknown }).hot, undefined, {
      polling: BUNDLE_POLLING_MS,
    });
  }

  /**
   * A cell of the grid in the iframe.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   * @returns {Locator} The cell.
   */
  cell(row: number, col: number): Locator {
    return this.frameScope.getByTestId(`cell-${row}-${col}`);
  }

  /**
   * Opens the context menu on a cell with a right click.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   * @returns {Promise<MenuPage>} The open menu.
   */
  async openContextMenu(row: number, col: number): Promise<MenuPage> {
    await this.cell(row, col).click({ button: 'right' });

    const menu = new MenuPage(this.frameScope, 'context');

    await menu.expectOpen();

    return menu;
  }

  /**
   * Presses the area of the parent page, outside the iframe.
   */
  async pressParentPage(): Promise<void> {
    await this.page.getByTestId('outside').click();
  }

  /**
   * Whether the grid in the iframe takes the keyboard.
   *
   * @returns {Promise<boolean>} The grid's `isListening()`.
   */
  async isListening(): Promise<boolean> {
    return (await this.#frame()).evaluate(() => (window as unknown as { hot: { isListening(): boolean } }).hot.isListening());
  }

  /**
   * The frame of the iframe element, read from the element rather than by its URL: WebKit attaches the
   * frame before it navigates to `grid.html`, so a lookup by URL right after `goto()` finds nothing.
   *
   * @returns {Promise<Frame>} The frame.
   */
  async #frame(): Promise<Frame> {
    const element = await this.page.getByTestId('frame').elementHandle();
    const frame = await element?.contentFrame();

    if (!frame) {
      throw new Error('The fixture has no frame for grid.html');
    }

    return frame;
  }
}
