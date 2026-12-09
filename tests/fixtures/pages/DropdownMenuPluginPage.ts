import { expect } from '@playwright/test';
import { type UiScope, MenuPage } from './MenuPage';
import { type UiHostSettings } from './UiHostPage';
import { DropdownMenuGridPage } from './DropdownMenuGridPage';

/**
 * The part of a Handsontable instance this page object calls in the page.
 */
type HotApi = {
  getPlugin(name: string): {
    isEnabled(): boolean;
    enablePlugin(): void;
    disablePlugin(): void;
  };
  render(): void;
  updateSettings(settings: unknown): void;
  countCols(): number;
  getDataAtCol(col: number): unknown[];
  getCellMeta(row: number, col: number): { className?: string };
  scrollViewportTo(options: { row: number, col: number }): boolean;
  view: {
    getLastFullyVisibleColumn(): number;
    _wt: { wtOverlays: { inlineStartOverlay: { getScrollPosition(): number } } };
  };
};

/**
 * The window of the plain host, with the grid it built and a second grid a spec can add.
 */
type HostWindow = {
  hot: HotApi;
  hot2?: HotApi;
  buildGrid(settings: unknown): Promise<void>;
  htBuildError?: string;
  htTestLicenseKey: string;
  Handsontable: new (element: HTMLElement, settings: unknown) => HotApi;
};

/**
 * Page object for the column menu plugin specs: the plugin's lifecycle, its settings and its hooks.
 * It adds to `DropdownMenuGridPage` the reads those specs need: whether the plugin is on, a grid
 * with no rows, a menu rendered in a container of the spec's own, a second grid on the page, and the
 * grid's horizontal scroll.
 */
export class DropdownMenuPluginPage extends DropdownMenuGridPage {
  /**
   * Builds a grid that may have no data rows, and waits for its first column header.
   *
   * @param {UiHostSettings} settings The grid settings, plain data only.
   */
  async buildGridWithHeadersOnly(settings: UiHostSettings): Promise<void> {
    const buildError = await this.page.evaluate(async(value) => {
      const win = window as unknown as HostWindow;

      try {
        await win.buildGrid(value);
      } catch (error) {
        return win.htBuildError ?? String(error);
      }

      return null;
    }, settings);

    if (buildError !== null) {
      throw new Error(`Handsontable constructor threw:\n${buildError}`);
    }

    await expect(this.header(0)).toBeVisible();
  }

  /**
   * Builds a second grid on the page, below the first, and keeps it as `window.hot2`.
   *
   * @param {UiHostSettings} settings The grid settings, plain data only.
   */
  async buildSecondGrid(settings: UiHostSettings): Promise<void> {
    await this.page.evaluate((value) => {
      const win = window as unknown as HostWindow;
      const container = document.createElement('div');

      container.setAttribute('data-testid', 'second-grid');
      document.body.appendChild(container);
      win.hot2 = new win.Handsontable(container, { ...value, licenseKey: win.htTestLicenseKey });
    }, settings);

    await expect(this.page.getByTestId('second-grid').locator('.ht_master')).toBeVisible();
  }

  /**
   * Whether the column menu plugin of each grid on the page is on, the first grid first.
   *
   * @returns {Promise<boolean[]>} One entry per grid.
   */
  async pluginEnabledStates(): Promise<boolean[]> {
    return this.page.evaluate(() => {
      const win = window as unknown as HostWindow;

      return [win.hot, win.hot2]
        .filter((hot): hot is HotApi => hot !== undefined)
        .map(hot => hot.getPlugin('dropdownMenu').isEnabled());
    });
  }

  /**
   * Turns the column menu plugin on or off through its API, then renders the grid. With
   * `render: false` the grid is not rendered, so the header buttons drawn before stay in the DOM.
   *
   * @param {boolean} enabled Whether to turn it on.
   * @param {object} [options] The options.
   * @param {boolean} [options.render] Whether to render the grid afterwards (the default).
   */
  async setPluginEnabled(enabled: boolean, { render = true }: { render?: boolean } = {}): Promise<void> {
    await this.page.evaluate(([on, rerender]) => {
      const { hot } = window as unknown as HostWindow;
      const plugin = hot.getPlugin('dropdownMenu');

      if (on) {
        plugin.enablePlugin();
      } else {
        plugin.disablePlugin();
      }

      if (rerender) {
        hot.render();
      }
    }, [enabled, render] as const);
  }

  /**
   * Updates the settings of the first grid, or of the second one.
   *
   * @param {UiHostSettings} settings The settings to apply, plain data only.
   * @param {boolean} [secondGrid] Whether to update the second grid.
   */
  async updateSettings(settings: UiHostSettings, secondGrid = false): Promise<void> {
    await this.page.evaluate(([value, second]) => {
      const win = window as unknown as HostWindow;

      (second ? win.hot2 as HotApi : win.hot).updateSettings(value);
    }, [settings, secondGrid] as const);
  }

  /**
   * The number of columns of the grid.
   *
   * @returns {Promise<number>} The count.
   */
  async countCols(): Promise<number> {
    return this.page.evaluate(() => (window as unknown as HostWindow).hot.countCols());
  }

  /**
   * The values of one column, top to bottom.
   *
   * @param {number} col The visual column index.
   * @returns {Promise<unknown[]>} The values.
   */
  async dataAtCol(col: number): Promise<unknown[]> {
    return this.page.evaluate(column => (window as unknown as HostWindow).hot.getDataAtCol(column), col);
  }

  /**
   * The `className` of cells' meta, read in one evaluation.
   *
   * @param {Array<[number, number]>} coords The cells, as `[row, col]` pairs.
   * @returns {Promise<Array<string|undefined>>} One class name per cell.
   */
  async cellClassNames(coords: Array<[number, number]>): Promise<Array<string | undefined>> {
    return this.page.evaluate(cells => cells.map(([row, col]) => (window as unknown as HostWindow)
      .hot.getCellMeta(row, col).className), coords);
  }

  /**
   * The column menu rendered in an element of the page, found by its `data-testid`.
   *
   * @param {string} testId The `data-testid` of the element.
   * @returns {MenuPage} The menu.
   */
  columnMenuIn(testId: string): MenuPage {
    return new MenuPage(this.page.getByTestId(testId) as UiScope, 'dropdown');
  }

  /**
   * Scrolls the grid through the API so a column is the last one fully shown, and waits until the
   * grid draws it there.
   *
   * @param {number} col The visual column index.
   */
  async scrollToColumn(col: number): Promise<void> {
    await this.page.evaluate(column => (window as unknown as HostWindow).hot.scrollViewportTo({ row: 0, col: column }), col);
    await expect.poll(() => this.page.evaluate(() => (window as unknown as HostWindow)
      .hot.view.getLastFullyVisibleColumn())).toBe(col);
    await expect(this.header(col)).toBeVisible();
  }

  /**
   * How far the grid is scrolled along the inline axis, in CSS pixels.
   *
   * @returns {Promise<number>} The scroll position.
   */
  async inlineScrollPosition(): Promise<number> {
    return this.page.evaluate(() => (window as unknown as HostWindow)
      .hot.view._wt.wtOverlays.inlineStartOverlay.getScrollPosition());
  }
}
