import { type Page, type Locator, expect } from '@playwright/test';
import { awaitBundle } from '../bundle';

type GridInstance = {
  getPlugin(name: 'autoRowSize'): { inProgress: boolean, recalculateAllRowsHeight(): void },
  getSelectedLast(): number[] | undefined,
  getLastFullyVisibleRow(): number | null,
  getRowHeight(row: number): number | undefined,
  countRows(): number,
  scrollViewportTo(options: { row: number, verticalSnap: string }): boolean,
  selectCell(row: number, column: number): boolean,
  setDataAtCell(row: number, column: number, value: string): void,
  alter(action: string, index: number, amount: number): void,
  suspendRender(): void,
  resumeRender(): void,
};

type BuildOptions = {
  rows: number,
  equalRows?: boolean,
  settings?: Record<string, unknown>,
};

type GridWindow = {
  hot: GridInstance,
  renderCount: number,
  buildGrid(options: BuildOptions): void,
  runIdleTasks(count: number): void,
  releaseIdleTasks(): void,
};

/**
 * The first move of the grid, made in the task that builds it.
 */
type FirstMove =
  { scrollToRow: number } |
  { scrollToRowAtBottom: number } |
  { selectRow: number } |
  { scrollTop: number };

/**
 * What the grid draws, read in one evaluation. The rows are the values of the first column, which hold the
 * row's index in the data.
 */
type DrawnState = {
  // The largest distance, in whole pixels, between the top of a row in view and the top of its header.
  headerOffset: number,
  // The same, for the frozen bottom rows.
  bottomHeaderOffset: number,
  firstRow: number,
  lastWholeRow: number,
  measuring: boolean,
};

/**
 * Page Object for the fixture that holds AutoRowSize's idle tasks, so a test scrolls while rows are still
 * being measured, on any machine.
 */
export class AutoRowSizeScrollWhileMeasuringPage {
  readonly page: Page;
  readonly theme: string;
  readonly bundle: string;
  readonly grid: Locator;

  constructor(page: Page, theme = 'main', bundle = 'umd') {
    this.page = page;
    this.theme = theme;
    this.bundle = bundle;
    this.grid = page.getByTestId('grid');
  }

  /**
   * Navigate. No grid is built yet.
   */
  async goto(): Promise<void> {
    await this.page.goto(
      `/tests/fixtures/demo/auto-row-size-scroll-while-measuring.html?theme=${this.theme}&bundle=${this.bundle}`
    );
    await awaitBundle(this.page);
  }

  /**
   * Builds the grid and makes its first move in the same task, then waits for the rows to be drawn. Fails
   * when the plugin was not measuring at that moment: the test would then prove nothing.
   *
   * @param {BuildOptions} options The grid to build.
   * @param {FirstMove} [move] The first move.
   */
  async build(options: BuildOptions, move?: FirstMove): Promise<void> {
    const measuring = await this.page.evaluate(([buildOptions, firstMove]) => {
      const gridWindow = window as unknown as GridWindow;

      gridWindow.buildGrid(buildOptions as BuildOptions);

      const { hot } = gridWindow;
      const isMeasuring = hot.getPlugin('autoRowSize').inProgress;
      const target = firstMove as Record<string, number> | null;

      if (target && 'scrollToRow' in target) {
        hot.scrollViewportTo({ row: target.scrollToRow, verticalSnap: 'top' });
      } else if (target && 'scrollToRowAtBottom' in target) {
        hot.scrollViewportTo({ row: target.scrollToRowAtBottom, verticalSnap: 'bottom' });
      } else if (target && 'selectRow' in target) {
        hot.selectCell(target.selectRow, 1);
      } else if (target) {
        const holder = document.querySelector('[data-testid="grid"] .ht_master .wtHolder');

        if (!holder) {
          throw new Error('The master holder is not rendered.');
        }

        holder.scrollTop = target.scrollTop;
      }

      return isMeasuring;
    }, [options, move ?? null] as const);

    expect(measuring).toBe(true);
    await expect(this.grid.locator('.ht_master tbody tr').first()).toBeVisible();

    if (move) {
      // The scroll draws a frame later. The first row of the data leaves the drawn rows with it.
      await expect.poll(async() => (await this.drawnState()).firstRow).toBeGreaterThan(0);
    }
  }

  /**
   * Reads what the grid draws.
   *
   * @returns {Promise<DrawnState>}
   */
  async drawnState(): Promise<DrawnState> {
    return this.page.evaluate(() => {
      const root = document.querySelector('[data-testid="grid"]') as HTMLElement;
      const rowsOf = (table: string) => Array.from(root.querySelectorAll(`${table} tbody tr`));
      const tops = (rows: Element[]) => rows.map(row => row.getBoundingClientRect().top);
      const largestDistance = (rows: Element[], headers: Element[]) => {
        const headerTops = tops(headers);

        if (rows.length !== headers.length) {
          throw new Error(`${rows.length} rows are drawn with ${headers.length} headers.`);
        }

        return Math.round(Math.max(0, ...tops(rows).map((top, index) => Math.abs(top - headerTops[index]))));
      };
      const holder = root.querySelector('.ht_master .wtHolder') as HTMLElement;
      const topBand = [root.querySelector('.ht_clone_top thead') as HTMLElement, ...rowsOf('.ht_clone_top')];
      const viewTop = topBand[topBand.length - 1].getBoundingClientRect().bottom;
      const frozenRows = rowsOf('.ht_clone_bottom');
      const viewBottom = frozenRows.length > 0 ?
        frozenRows[0].getBoundingClientRect().top :
        holder.getBoundingClientRect().top + holder.clientHeight;
      const rows = rowsOf('.ht_master');
      const isInView = rows.map((row) => {
        const { top, bottom } = row.getBoundingClientRect();

        return bottom > viewTop + 1 && top < viewBottom - 1;
      });
      const inView = (elements: Element[]) => elements.filter((_, index) => isInView[index]);
      const rowsInView = inView(rows);
      const wholeRows = rowsInView.filter(row => row.getBoundingClientRect().bottom <= viewBottom + 1);
      const indexOf = (row: Element | undefined) => Number(row?.querySelector('td')?.textContent ?? NaN);

      return {
        headerOffset: largestDistance(rowsInView, inView(rowsOf('.ht_clone_inline_start'))),
        bottomHeaderOffset: largestDistance(frozenRows, rowsOf('.ht_clone_bottom_inline_start_corner')),
        firstRow: indexOf(rowsInView[0]),
        lastWholeRow: indexOf(wholeRows[wholeRows.length - 1]),
        measuring: (window as unknown as GridWindow).hot.getPlugin('autoRowSize').inProgress,
      };
    });
  }

  /**
   * Runs a number of the held idle tasks. Each measures one chunk of rows.
   *
   * @param {number} count The number of tasks.
   */
  async runIdleTasks(count: number): Promise<void> {
    await this.page.evaluate(tasks => (window as unknown as GridWindow).runIdleTasks(tasks), count);
  }

  /**
   * Lets the plugin measure the remaining rows, and waits until it has.
   */
  async finishMeasuring(): Promise<void> {
    await this.page.evaluate(() => (window as unknown as GridWindow).releaseIdleTasks());
    await expect.poll(async() => (await this.drawnState()).measuring).toBe(false);
  }

  /**
   * Starts measuring every row again, from the first one.
   */
  async measureAgain(): Promise<void> {
    await this.page.evaluate(() => {
      (window as unknown as GridWindow).hot.getPlugin('autoRowSize').recalculateAllRowsHeight();
    });
  }

  /**
   * Turns the wheel over the grid and waits for the rows to be drawn again.
   *
   * @param {number} distance The distance in pixels.
   */
  async wheel(distance: number): Promise<void> {
    const before = (await this.drawnState()).firstRow;

    await this.grid.locator('.ht_master .wtHolder').hover();
    await this.page.mouse.wheel(0, distance);
    await expect.poll(async() => (await this.drawnState()).firstRow).not.toBe(before);
  }

  /**
   * Scrolls until the row is the last one in view.
   *
   * @param {number} row Visual row index.
   */
  async scrollToRowAtBottom(row: number): Promise<void> {
    await this.page.evaluate((target) => {
      (window as unknown as GridWindow).hot.scrollViewportTo({ row: target, verticalSnap: 'bottom' });
    }, row);
  }

  /**
   * Writes a text of the given number of lines to the second column.
   *
   * @param {number} row Visual row index.
   * @param {number} lines The number of lines.
   */
  async writeLines(row: number, lines: number): Promise<void> {
    await this.page.evaluate(([target, text]) => {
      (window as unknown as GridWindow).hot.setDataAtCell(target as number, 1, text as string);
    }, [row, Array(lines).fill('x').join('\n')] as const);
  }

  /**
   * The height of everything the grid scrolls through.
   *
   * @returns {Promise<number>}
   */
  async scrollRange(): Promise<number> {
    return this.grid.locator('.ht_master .wtHolder').evaluate(holder => holder.scrollHeight);
  }

  /**
   * The row of the last selected cell.
   *
   * @returns {Promise<number>}
   */
  async selectedRow(): Promise<number> {
    return this.page.evaluate(() => (window as unknown as GridWindow).hot.getSelectedLast()?.[0] ?? -1);
  }

  /**
   * The last fully visible row, as the API reports it.
   *
   * @returns {Promise<number | null>}
   */
  async reportedLastWholeRow(): Promise<number | null> {
    return this.page.evaluate(() => (window as unknown as GridWindow).hot.getLastFullyVisibleRow());
  }

  /**
   * The height the grid stores for a row.
   *
   * @param {number} row Visual row index.
   * @returns {Promise<number>}
   */
  async rowHeight(row: number): Promise<number> {
    return this.page.evaluate(target => (window as unknown as GridWindow).hot.getRowHeight(target) ?? 0, row);
  }

  /**
   * How far the grid is scrolled, and the row that stands there, summed from the heights the grid stores.
   *
   * @returns {Promise<{ scrollTop: number, row: number }>}
   */
  async rowAtScrollPosition(): Promise<{ scrollTop: number, row: number }> {
    return this.grid.locator('.ht_master .wtHolder').evaluate((holder) => {
      const { hot } = window as unknown as GridWindow;
      const { scrollTop } = holder;
      let row = 0;
      let bottom = hot.getRowHeight(0) ?? 0;

      if (bottom === 0) {
        throw new Error('The grid stores no height for its first row.');
      }

      // A row with a pixel or less in view does not count, as in `drawnState()`.
      while (bottom <= scrollTop + 1 && row < hot.countRows() - 1) {
        row += 1;
        bottom += hot.getRowHeight(row) ?? 0;
      }

      return { scrollTop, row };
    });
  }

  /**
   * How many times the grid rendered.
   *
   * @returns {Promise<number>}
   */
  async renderCount(): Promise<number> {
    return this.page.evaluate(() => (window as unknown as GridWindow).renderCount);
  }

  /**
   * Inserts a row above the given one.
   *
   * @param {number} row Visual row index.
   */
  async insertRowAbove(row: number): Promise<void> {
    await this.page.evaluate(
      target => (window as unknown as GridWindow).hot.alter('insert_row_above', target, 1), row
    );
  }

  /**
   * Holds the renders of the grid.
   */
  async suspendRender(): Promise<void> {
    await this.page.evaluate(() => (window as unknown as GridWindow).hot.suspendRender());
  }

  /**
   * Scrolls to a row and stops holding the renders in one task, so the grid renders before the browser reports
   * the scroll.
   *
   * @param {number} row Visual row index.
   */
  async scrollToRowAndResumeRender(row: number): Promise<void> {
    await this.page.evaluate((target) => {
      const { hot } = window as unknown as GridWindow;

      hot.scrollViewportTo({ row: target, verticalSnap: 'top' });
      hot.resumeRender();
    }, row);
  }

  /**
   * Stops holding the renders of the grid.
   */
  async resumeRender(): Promise<void> {
    await this.page.evaluate(() => (window as unknown as GridWindow).hot.resumeRender());
  }
}
