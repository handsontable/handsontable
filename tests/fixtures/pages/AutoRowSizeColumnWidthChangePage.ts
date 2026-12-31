import { type Page, type Locator, expect } from '@playwright/test';
import { awaitBundle } from '../bundle';

type GridInstance = {
  stylesHandler: { getDefaultRowHeight(): number },
  getPlugin(name: 'autoRowSize'): { inProgress: boolean, recalculateAllRowsHeight(): void },
  getPlugin(name: 'trimRows'): { trimRows(rows: number[]): void, untrimAll(): void },
  getPlugin(name: 'autoColumnSize'): { inProgress: boolean, recalculateAllColumnsWidth(): void },
  batch(callback: () => void): void,
  getColWidth(column: number): number,
  getRowHeight(row: number): number | undefined,
  countCols(): number,
  countRows(): number,
  loadData(data: unknown[][]): void,
  refreshDimensions(): void,
  updateSettings(settings: Record<string, unknown>): void,
  render(): void,
  scrollViewportTo(options: { row: number, verticalSnap: string }): boolean,
};

type BuildOptions = {
  rows: number,
  columns?: number,
  text?: string,
  tallFromWidth?: number,
  settings?: Record<string, unknown>,
};

type GridWindow = {
  hot: GridInstance,
  renderCount: number,
  buildData(rows: number, text: string): unknown[][],
  buildGrid(options: BuildOptions): void,
};

/**
 * What the grid draws and stores, read in one evaluation.
 */
type GridState = {
  // The largest distance, in whole pixels, between the top of a drawn row and the top of its header.
  headerOffset: number,
  // The first row in view below the headers and the frozen rows, as the index of its data.
  firstRow: number,
  // Every height the grid stores for a row, without repeats.
  storedHeights: number[],
  // Every height of a drawn row, without repeats, in whole pixels.
  drawnHeights: number[],
  measuring: boolean,
};

/**
 * Page Object for a grid with AutoRowSize whose columns change width.
 */
export class AutoRowSizeColumnWidthChangePage {
  readonly page: Page;
  readonly theme: string;
  readonly bundle: string;
  readonly grid: Locator;
  readonly holder: Locator;
  #text = '';

  constructor(page: Page, theme = 'main', bundle = 'umd') {
    this.page = page;
    this.theme = theme;
    this.bundle = bundle;
    this.grid = page.getByTestId('grid');
    this.holder = this.grid.locator('.ht_master .wtHolder');
  }

  /**
   * Navigate. No grid is built yet.
   */
  async goto(): Promise<void> {
    await this.page.goto(
      `/tests/fixtures/demo/auto-row-size-column-width-change.html?theme=${this.theme}&bundle=${this.bundle}`
    );
    await awaitBundle(this.page);
  }

  /**
   * Builds the grid and waits until its rows are measured.
   *
   * @param {BuildOptions} options The grid to build.
   */
  async build(options: BuildOptions): Promise<void> {
    this.#text = options.text ?? 'ab cd ef g';

    await this.page.evaluate((buildOptions) => {
      (window as unknown as GridWindow).buildGrid(buildOptions as BuildOptions);
    }, { settings: {}, ...options, text: this.#text });
    await expect(this.grid.locator('.ht_master tbody tr').first()).toBeVisible();
    await this.waitUntilMeasured();
  }

  /**
   * Waits until the plugin measures no rows.
   */
  async waitUntilMeasured(): Promise<void> {
    await expect.poll(async() => (await this.state()).measuring).toBe(false);
  }

  /**
   * Reads what the grid draws and stores.
   *
   * @returns {Promise<GridState>}
   */
  async state(): Promise<GridState> {
    return this.page.evaluate(() => {
      const { hot } = window as unknown as GridWindow;
      const root = document.querySelector('[data-testid="grid"]') as HTMLElement;
      const rowsOf = (table: string) => Array.from(root.querySelectorAll(`${table} tbody tr`));
      const largestOffset = (rows: Element[], headers: Element[]) => {
        if (rows.length !== headers.length) {
          throw new Error(`${rows.length} rows are drawn with ${headers.length} headers.`);
        }

        return Math.max(0, ...rows.map((row, index) => Math.abs(
          row.getBoundingClientRect().top - headers[index].getBoundingClientRect().top
        )));
      };
      const rows = rowsOf('.ht_master');
      const frozenRows = rowsOf('.ht_clone_top');
      const topBand = [root.querySelector('.ht_clone_top thead') as HTMLElement, ...frozenRows];
      const viewTop = topBand[topBand.length - 1].getBoundingClientRect().bottom;
      const firstRow = rows.find(row => row.getBoundingClientRect().bottom > viewTop + 1);
      const unique = (heights: number[]) => Array.from(new Set(heights)).sort((a, b) => a - b);

      return {
        headerOffset: Math.round(Math.max(
          largestOffset(rows, rowsOf('.ht_clone_inline_start')),
          largestOffset(frozenRows, rowsOf('.ht_clone_top_inline_start_corner')),
        )),
        firstRow: Number(firstRow?.querySelector('td')?.textContent ?? NaN),
        storedHeights: unique(Array.from({ length: hot.countRows() }, (_, row) => hot.getRowHeight(row) ?? 0)),
        drawnHeights: unique(rows.map(row => Math.round(row.getBoundingClientRect().height))),
        measuring: hot.getPlugin('autoRowSize').inProgress,
      };
    });
  }

  /**
   * The height of a row whose text fits on one line.
   *
   * @returns {Promise<number>}
   */
  async oneLineHeight(): Promise<number> {
    return this.page.evaluate(() => (window as unknown as GridWindow).hot.stylesHandler.getDefaultRowHeight());
  }

  /**
   * The width of the last column.
   *
   * @returns {Promise<number>}
   */
  async lastColumnWidth(): Promise<number> {
    return this.page.evaluate(() => {
      const { hot } = window as unknown as GridWindow;

      return hot.getColWidth(hot.countCols() - 1);
    });
  }

  /**
   * The space right of the last column inside the scrolled area, and the width of the vertical scrollbar.
   *
   * @returns {Promise<{ gap: number, scrollbar: number, overflows: boolean }>}
   */
  async lastColumnFit(): Promise<{ gap: number, scrollbar: number, overflows: boolean }> {
    return this.holder.evaluate((holder) => {
      const table = holder.querySelector('.htCore') as HTMLElement;

      return {
        gap: Math.round(holder.clientWidth - table.getBoundingClientRect().width),
        scrollbar: (holder as HTMLElement).offsetWidth - holder.clientWidth,
        overflows: holder.scrollHeight > holder.clientHeight,
      };
    });
  }

  /**
   * Changes the width of the element around the grid, and waits until the last column followed and the rows
   * are measured. The grid is not asked to render.
   *
   * @param {number} width The width in pixels.
   */
  async setHostWidth(width: number): Promise<void> {
    const before = await this.lastColumnWidth();

    await this.page.evaluate((hostWidth) => {
      (document.querySelector('#host') as HTMLElement).style.width = `${hostWidth}px`;
    }, width);
    await expect.poll(() => this.lastColumnWidth()).not.toBe(before);
    await this.waitUntilMeasured();
  }

  /**
   * Changes the width of the element around the grid, hides that element while the rows are still measured, and
   * shows it again once the measure noticed.
   *
   * @param {number} width The width in pixels.
   */
  async setHostWidthAndHideWhileMeasuring(width: number): Promise<void> {
    const isMeasuring = () => this.page.evaluate(
      () => (window as unknown as GridWindow).hot.getPlugin('autoRowSize').inProgress
    );
    const measuringRows = await this.page.evaluate((hostWidth) => {
      const { hot } = window as unknown as GridWindow;
      const host = document.querySelector('#host') as HTMLElement;

      host.style.width = `${hostWidth}px`;
      hot.refreshDimensions();

      const wasMeasuring = hot.getPlugin('autoRowSize').inProgress;

      host.style.display = 'none';

      return wasMeasuring;
    }, width);

    expect(measuringRows).toBe(true);
    await expect.poll(isMeasuring).toBe(false);
    await this.page.evaluate(() => {
      const { hot } = window as unknown as GridWindow;

      (document.querySelector('#host') as HTMLElement).style.display = '';
      hot.refreshDimensions();
      hot.render();
    });
    await this.waitUntilMeasured();
  }

  /**
   * Starts a measure of every column and changes the width of the element around the grid in the same task,
   * while the columns past the synchronous limit still wait to be measured.
   *
   * @param {number} width The width in pixels.
   */
  async setHostWidthWhileMeasuringColumns(width: number): Promise<void> {
    const measuringColumns = await this.page.evaluate((hostWidth) => {
      const { hot } = window as unknown as GridWindow;
      const autoColumnSize = hot.getPlugin('autoColumnSize');

      autoColumnSize.recalculateAllColumnsWidth();

      const isMeasuring = autoColumnSize.inProgress;

      (document.querySelector('#host') as HTMLElement).style.width = `${hostWidth}px`;
      hot.refreshDimensions();

      return isMeasuring;
    }, width);

    expect(measuringColumns).toBe(true);
    await expect.poll(() => this.page.evaluate(
      () => (window as unknown as GridWindow).hot.getPlugin('autoColumnSize').inProgress
    )).toBe(false);
    await this.waitUntilMeasured();
  }

  /**
   * Scrolls until the row is the first one in view.
   *
   * @param {number} row Visual row index.
   */
  async scrollToRow(row: number): Promise<void> {
    await this.page.evaluate((target) => {
      (window as unknown as GridWindow).hot.scrollViewportTo({ row: target, verticalSnap: 'top' });
    }, row);
    await expect.poll(async() => (await this.state()).firstRow).toBe(row);
  }

  /**
   * Drags the right edge of the last column, and releases it.
   *
   * @param {number} distance The distance in pixels, negative to make the column narrower.
   */
  async dragLastColumnEdge(distance: number): Promise<void> {
    const before = await this.lastColumnWidth();

    await this.grid.locator('.ht_clone_top thead th').last().hover();

    const handle = this.grid.locator('.manualColumnResizer');

    await expect(handle).toBeVisible();

    const box = await handle.boundingBox();

    if (!box) {
      throw new Error('The resize handle has no box.');
    }

    const x = box.x + (box.width / 2);
    const y = box.y + (box.height / 2);

    await this.page.mouse.move(x, y);
    await this.page.mouse.down();
    await this.page.mouse.move(x + distance, y, { steps: 5 });
    await this.page.mouse.up();
    await expect.poll(() => this.lastColumnWidth()).toBe(before + distance);
  }

  /**
   * Gives the columns new widths through the settings, which measures the drawn rows only. The second render
   * measures the rows that the first one drew for the first time.
   *
   * @param {number[]} colWidths The widths.
   */
  async setColumnWidths(colWidths: number[]): Promise<void> {
    await this.page.evaluate((widths) => {
      const { hot } = window as unknown as GridWindow;

      hot.updateSettings({ colWidths: widths });
      hot.render();
    }, colWidths);
    await expect.poll(() => this.lastColumnWidth()).toBe(colWidths[colWidths.length - 1]);
  }

  /**
   * Asks the plugin to measure every row again, and does not render the grid.
   */
  async measureAllRows(): Promise<void> {
    await this.page.evaluate(() => {
      (window as unknown as GridWindow).hot.getPlugin('autoRowSize').recalculateAllRowsHeight();
    });
    await this.waitUntilMeasured();
  }

  /**
   * Turns the wheel over the grid and waits for the rows to be drawn again.
   *
   * @param {number} distance The distance in pixels.
   */
  async wheel(distance: number): Promise<void> {
    const before = await this.holder.evaluate(holder => holder.scrollTop);

    await this.holder.hover();
    await this.page.mouse.wheel(0, distance);
    await expect.poll(() => this.holder.evaluate(holder => holder.scrollTop)).toBe(before + distance);
  }

  /**
   * Loads new data of the same shape, and waits until its rows are measured.
   *
   * @param {number} rows The number of rows.
   */
  async loadData(rows: number): Promise<void> {
    await this.page.evaluate(([count, text]) => {
      const { hot, buildData } = window as unknown as GridWindow;

      hot.loadData(buildData(count as number, text as string));
    }, [rows, this.#text] as const);
    await this.waitUntilMeasured();
  }

  /**
   * Loads new data of the same shape and scrolls to a row, with one render for both.
   *
   * @param {number} rows The number of rows.
   * @param {number} row Visual row index.
   */
  async loadDataAndScrollInBatch(rows: number, row: number): Promise<void> {
    await this.page.evaluate(([count, target, text]) => {
      const { hot, buildData } = window as unknown as GridWindow;

      hot.batch(() => {
        hot.loadData(buildData(count as number, text as string));
        hot.scrollViewportTo({ row: target as number, verticalSnap: 'top' });
      });
    }, [rows, row, this.#text] as const);
    await this.waitUntilMeasured();
  }

  /**
   * Loads new data of the same shape and asks the plugin to measure every row, with one render for both.
   *
   * @param {number} rows The number of rows.
   */
  async loadDataAndMeasureInBatch(rows: number): Promise<void> {
    await this.page.evaluate(([count, text]) => {
      const { hot, buildData } = window as unknown as GridWindow;

      hot.batch(() => {
        hot.loadData(buildData(count as number, text as string));
        hot.getPlugin('autoRowSize').recalculateAllRowsHeight();
      });
    }, [rows, this.#text] as const);
    await this.waitUntilMeasured();
  }

  /**
   * Takes the first rows out of the grid.
   *
   * @param {number} count The number of rows.
   */
  async trimFirstRows(count: number): Promise<void> {
    await this.page.evaluate((rows) => {
      const { hot } = window as unknown as GridWindow;

      hot.getPlugin('trimRows').trimRows(Array.from({ length: rows }, (_, row) => row));
      hot.render();
    }, count);
    await expect.poll(async() => (await this.state()).firstRow).toBe(count);
  }

  /**
   * Brings every trimmed row back, and waits until the rows are measured.
   */
  async untrimRows(): Promise<void> {
    await this.page.evaluate(() => {
      const { hot } = window as unknown as GridWindow;

      hot.getPlugin('trimRows').untrimAll();
      hot.render();
    });
    await this.waitUntilMeasured();
  }

  /**
   * Makes the lines of every cell taller with a stylesheet. The grid is not told.
   */
  async makeLinesTaller(): Promise<void> {
    await this.page.addStyleTag({ content: '.handsontable .htCore td { line-height: 60px !important; }' });
  }

  /**
   * Changes the width of the first column over and over, each time while the rows are still measured for the
   * previous one. The last column takes the rest of the width, and its text fits on one line at the last step only.
   *
   * @param {number[]} widths The widths.
   */
  async setFirstColumnWidthsWhileMeasuring(widths: number[]): Promise<void> {
    const measuring = await this.page.evaluate(async(steps) => {
      const { hot } = window as unknown as GridWindow;
      const states: boolean[] = [];

      for (const width of steps) {
        hot.updateSettings({ colWidths: [width, 60, 60, 40] });
        // eslint-disable-next-line no-await-in-loop
        await new Promise(resolve => requestIdleCallback(resolve));
        states.push(hot.getPlugin('autoRowSize').inProgress);
      }

      return states;
    }, widths);

    expect(measuring).toEqual(widths.map(() => true));
    await this.waitUntilMeasured();
  }

  /**
   * Renders the grid with nothing changed.
   *
   * @returns {Promise<{ measuring: boolean, renders: number }>} Whether the render started a measure, and how
   * many times the grid rendered.
   */
  async renderUnchanged(): Promise<{ measuring: boolean, renders: number }> {
    return this.page.evaluate(() => {
      const gridWindow = window as unknown as GridWindow;
      const before = gridWindow.renderCount;

      gridWindow.hot.render();

      return {
        measuring: gridWindow.hot.getPlugin('autoRowSize').inProgress,
        renders: gridWindow.renderCount - before,
      };
    });
  }

  /**
   * How many times the grid rendered so far, and how many more times during the next idle moments.
   *
   * @returns {Promise<{ renders: number, later: number }>}
   */
  async countLaterRenders(): Promise<{ renders: number, later: number }> {
    return this.page.evaluate(async() => {
      const gridWindow = window as unknown as GridWindow;
      const renders = gridWindow.renderCount;

      for (let i = 0; i < 40; i++) {
        // eslint-disable-next-line no-await-in-loop
        await new Promise(resolve => requestIdleCallback(resolve));
      }

      return { renders, later: gridWindow.renderCount - renders };
    });
  }
}
