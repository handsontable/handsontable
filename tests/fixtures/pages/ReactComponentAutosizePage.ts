import { type Page, type Locator, expect } from '@playwright/test';
import { awaitBundle } from '../bundle';

type GridWindow = {
  hot: {
    getColWidth(column: number): number,
    getRowHeight(row: number): number | undefined,
    getFirstFullyVisibleRow(): number,
    getPlugin(name: 'autoColumnSize' | 'autoRowSize'): {
      inProgress: boolean, recalculateAllColumnsWidth(): void, recalculateAllRowsHeight(): void,
    },
    setDataAtCell(row: number, column: number, value: unknown): void,
    scrollViewportTo(options: { row: number, verticalSnap: 'top' }): void,
    render(): void,
  },
  htStats: { mounted: number, appRenders: number },
  buildData(textLength: number): unknown[][],
  setGridData(data: unknown[][]): void,
  setLabel(label: string): void,
  finishLoading(): void,
  reactRoot: { unmount(): void },
};

/**
 * Page Object for the fixture of a React grid whose cells are components measured by the auto-size plugins.
 */
export class ReactComponentAutosizePage {
  readonly page: Page;
  readonly theme: string;
  readonly bundle: string;
  readonly root: Locator;
  readonly outsideButton: Locator;
  readonly badges: Locator;
  /**
   * What the page reported as an error. React reports its own misuse there.
   */
  readonly errors: string[] = [];

  constructor(page: Page, theme = 'main', bundle = 'umd') {
    this.page = page;
    this.theme = theme;
    this.bundle = bundle;
    this.root = page.getByTestId('react-root');
    this.outsideButton = page.getByTestId('outside-button');
    this.badges = this.root.locator('.ht_master tbody .badge');

    page.on('console', message => message.type() === 'error' && this.errors.push(message.text()));
    page.on('pageerror', error => this.errors.push(error.message));
  }

  /**
   * Navigates to a scenario of the fixture and waits for the grid.
   *
   * @param {string} scenario The scenario, a key of `SCENARIOS` in the fixture.
   * @param {number} [rows] The number of rows.
   */
  async goto(scenario: string, rows = 100): Promise<void> {
    await this.page.goto(`/tests/fixtures/demo/react-component-autosize.html?theme=${this.theme}`
      + `&bundle=${this.bundle}&scenario=${scenario}&rows=${rows}`);
    await awaitBundle(this.page);
    await expect(this.root.locator('.ht_master tbody tr').first()).toBeVisible();
  }

  /**
   * How many pixels the widest badge on screen is wider than the room its cell has. A negative number is free room.
   */
  async badgeOverflow(): Promise<number> {
    // A cell a merge covers holds a hidden badge.
    return this.badges.evaluateAll(badges => Math.max(...badges.filter(badge => badge.clientWidth).map((badge) => {
      const cell = badge.closest('td')!;
      const { paddingInlineStart, paddingInlineEnd } = getComputedStyle(cell);

      return badge.getBoundingClientRect().width + parseFloat(paddingInlineStart) + parseFloat(paddingInlineEnd)
        - cell.getBoundingClientRect().width;
    })));
  }

  /**
   * The largest distance between the top of a row and the top of its row header, among the rows on screen.
   */
  async headerOffset(): Promise<number> {
    return this.root.evaluate((root) => {
      const tops = (selector: string) => Array.from(root.querySelectorAll(selector),
        row => row.getBoundingClientRect().top);
      const headers = tops('.ht_clone_inline_start tbody tr');

      return Math.max(...tops('.ht_master tbody tr').map((top, index) => Math.abs(top - headers[index])));
    });
  }

  /**
   * Waits until every badge fits its column and every row header is beside its row.
   */
  async expectSizesToFit(): Promise<void> {
    await expect.poll(() => this.badgeOverflow()).toBeLessThanOrEqual(1);
    await expect.poll(() => this.headerOffset()).toBeLessThanOrEqual(1);
  }

  /**
   * Waits until no plugin measures in idle tasks.
   */
  async waitForSweepsToEnd(): Promise<void> {
    await expect.poll(() => this.isMeasuring()).toBe(false);
  }

  async isMeasuring(): Promise<boolean> {
    return this.page.evaluate(() => {
      const { hot } = window as unknown as GridWindow;

      return hot.getPlugin('autoColumnSize').inProgress || hot.getPlugin('autoRowSize').inProgress;
    });
  }

  async columnWidth(column: number): Promise<number> {
    return this.page.evaluate(target => (window as unknown as GridWindow).hot.getColWidth(target), column);
  }

  async firstVisibleRow(): Promise<number> {
    return this.page.evaluate(() => (window as unknown as GridWindow).hot.getFirstFullyVisibleRow());
  }

  async scrollToRow(row: number): Promise<void> {
    await this.page.evaluate(target => (window as unknown as GridWindow).hot
      .scrollViewportTo({ row: target, verticalSnap: 'top' }), row);
  }

  async setCell(row: number, column: number, value: unknown): Promise<void> {
    await this.page.evaluate(([targetRow, targetColumn, newValue]) => (window as unknown as GridWindow).hot
      .setDataAtCell(targetRow as number, targetColumn as number, newValue), [row, column, value]);
  }

  /**
   * Replaces the `data` prop with rows of longer texts.
   */
  async loadLongerTexts(): Promise<void> {
    await this.page.evaluate(() => {
      const { setGridData, buildData } = window as unknown as GridWindow;

      setGridData(buildData(30));
    });
  }

  /**
   * Changes the context value that every badge and box shows.
   */
  async changeLabel(label: string): Promise<void> {
    await this.page.evaluate(value => (window as unknown as GridWindow).setLabel(value), label);
  }

  async finishLoading(): Promise<void> {
    await this.page.evaluate(() => (window as unknown as GridWindow).finishLoading());
  }

  async render(): Promise<void> {
    await this.page.evaluate(() => (window as unknown as GridWindow).hot.render());
  }

  /**
   * Measures the grid again through the public methods of both plugins.
   */
  async recalculate(): Promise<void> {
    await this.page.evaluate(() => {
      const { hot } = window as unknown as GridWindow;

      hot.getPlugin('autoColumnSize').recalculateAllColumnsWidth();
      hot.getPlugin('autoRowSize').recalculateAllRowsHeight();
    });
  }

  async setHidden(isHidden: boolean): Promise<void> {
    await this.root.evaluate((root, hidden) => {
      root.style.display = hidden ? 'none' : '';
    }, isHidden);
  }

  async appRendersCount(): Promise<number> {
    return this.page.evaluate(() => (window as unknown as GridWindow).htStats.appRenders);
  }

  async mountedCount(): Promise<number> {
    return this.page.evaluate(() => (window as unknown as GridWindow).htStats.mounted);
  }

  /**
   * Edits a cell and removes the grid in the same task, before the measurement that waits for a microtask.
   */
  async editAndUnmount(): Promise<void> {
    await this.page.evaluate(() => {
      const { hot, reactRoot } = window as unknown as GridWindow;

      hot.setDataAtCell(0, 0, 'x'.repeat(40));
      reactRoot.unmount();
    });
  }

  /**
   * Double-clicks the resize handle of a column.
   */
  async autofitColumn(column: number): Promise<void> {
    await this.root.locator('.ht_clone_top thead th').nth(column + 1).hover();
    await this.root.locator('.manualColumnResizer').dblclick();
  }

  /**
   * Double-clicks the resize handle of a row.
   */
  async autofitRow(row: number): Promise<void> {
    await this.root.locator('.ht_clone_inline_start tbody th').nth(row).hover();
    await this.root.locator('.manualRowResizer').dblclick();
  }

  /**
   * The height the grid keeps for a row, 0 when it keeps none. A row on screen is never lower than its content.
   */
  async rowHeight(row: number): Promise<number> {
    return this.page.evaluate(target => (window as unknown as GridWindow).hot.getRowHeight(target) ?? 0, row);
  }
}
