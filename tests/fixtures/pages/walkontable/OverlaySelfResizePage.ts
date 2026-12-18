import { type Page, type Locator, expect } from '@playwright/test';

/**
 * Geometry read back from the fixture: what the engine wrote to the hider, how much of the grid is
 * actually in the DOM, and what the spreader measures.
 */
export interface OverlayGeometry {
  hiderWidth: number;
  hiderHeight: number;
  renderedRows: number;
  spreaderWidth: number;
  spreaderHeight: number;
}

/**
 * How many resizes happened, and who asked. `engineResizes` counts `Overlays#adjustElementsSize` —
 * the master hider write plus the scrollbar-band sync — and NOT the three region overlays re-sizing
 * their own roots, which `placeFixedOverlays` does on every master draw by design. So a zero means
 * that master write was skipped, not that no element was resized. `externalRequests` counts anything
 * reaching `view.adjustElementsSize()` from outside the engine.
 */
export interface ResizeCounters {
  engineResizes: number;
  externalRequests: number;
}

/**
 * The engine's own view of the geometry, read from the layout snapshot it resolves once per draw.
 * This is what the resize gate compares — not the DOM it eventually writes.
 */
export interface LayoutInputs {
  workspaceWidth: number;
  workspaceHeight: number;
  rowHeaderWidth: number;
  columnHeaderHeight: number;
  hiderWidth: number;
  hiderHeight: number;
}

/**
 * Page Object for the overlay self-resize fixture (DEV-19).
 *
 * The grid is virtualized on both axes, so the hider size (the whole grid) and the rendered band
 * (what is on screen) move independently. Every method here drives the grid through its public API
 * only — no test may reach for `view.adjustElementsSize()`, because whether the engine needs that
 * call is the thing under test.
 */
export class OverlaySelfResizePage {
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
   * Navigate to the fixture and wait for the first draw to settle — the hider carrying a real
   * height is the condition, because that is the write this whole spec is about.
   */
  async goto(): Promise<void> {
    await this.page.goto(
      `/tests/fixtures/demo/walkontable/overlay-self-resize.html?theme=${this.theme}&bundle=${this.bundle}`
    );
    await expect(this.grid.locator('.ht_master > .wtHolder > .wtHider')).toBeVisible();
    await this.page.waitForFunction(
      () => (window as any).readGeometry?.().hiderHeight > 0,
      undefined,
      { polling: 50 }
    );
  }

  /** The hider size the engine wrote, plus the rendered band and the spreader measurements. */
  async geometry(): Promise<OverlayGeometry> {
    return this.page.evaluate(() => (window as any).readGeometry());
  }

  /** How many resizes ran, and how many were requested from outside the engine. */
  async counters(): Promise<ResizeCounters> {
    return this.page.evaluate(() => ({ ...(window as any).counters }));
  }

  /**
   * The layout snapshot the engine's own gate reads — the inputs that decide whether a resize is
   * needed, rather than the DOM it eventually writes.
   */
  async layoutInputs(): Promise<LayoutInputs> {
    return this.page.evaluate(() => (window as any).readLayoutInputs());
  }

  /** Zero both counters so the next operation is measured on its own. */
  async resetCounters(): Promise<void> {
    await this.page.evaluate(() => (window as any).resetCounters());
  }

  /**
   * Hide a run of columns through the HiddenColumns plugin. A pure width change: the total narrows
   * while the rendered row band is untouched.
   *
   * @param {number[]} columns Visual column indexes to hide.
   */
  async hideColumns(columns: number[]): Promise<void> {
    await this.page.evaluate((cols) => {
      const hot = (window as any).hot;

      hot.updateSettings({ hiddenColumns: { columns: cols } });
    }, columns);
  }

  /**
   * Replace the dataset with one of a different height. A pure total-height change: with far more
   * rows than fit, the rendered band comes back the same size.
   *
   * @param {number} rows How many rows the new dataset has.
   * @param {number} cols How many columns the new dataset has.
   */
  async loadRows(rows: number, cols: number): Promise<void> {
    await this.page.evaluate(({ rows: r, cols: c }) => {
      const hot = (window as any).hot;

      hot.loadData((window as any).Handsontable.helper.createSpreadsheetData(r, c));
    }, { rows, cols });
  }

  /** Force a draw that changes nothing. Used to prove the resize does not fire on every render. */
  async renderWithoutChanges(): Promise<void> {
    await this.page.evaluate(() => (window as any).hot.render());
  }

  /**
   * Resize the grid's scrollport and let the grid react.
   *
   * The `height` option is what makes the container the scrollport. A stylesheet height on a grid
   * that has no `height` option leaves the window as the scrollport, so the workspace term the
   * resize gate compares never moves. The hider is the sum of the rows and does not follow this.
   *
   * @param {number} height The new container height in pixels.
   */
  async resizeContainerTo(height: number): Promise<void> {
    await this.page.evaluate((px) => {
      (window as any).hot.updateSettings({ height: px });
    }, height);
  }

  /**
   * Run several geometry-changing operations inside one `batchRender`, so the engine sees one draw.
   * Used to show the resize is deduplicated rather than repeated per operation.
   */
  async batchSeveralGeometryChanges(): Promise<void> {
    await this.page.evaluate(() => {
      const hot = (window as any).hot;

      hot.batchRender(() => {
        hot.alter('insert_row_above', 1, 20);
        hot.alter('insert_col_start', 1, 5);
        hot.alter('remove_row', 40, 10);
      });
    });
  }

  /**
   * Scroll the viewport to a row and wait until the master has actually rendered it. Waiting on the
   * rendered band, rather than on the call returning, matters here: the engine debounces its
   * scroll-path size check by 200ms, so a counter read before the band settles would measure the
   * scroll that has not happened yet.
   *
   * @param {number} row The row to bring to the top of the viewport.
   */
  async scrollVerticallyTo(row: number): Promise<void> {
    // Wait for the band to MOVE, not to reach an exact index: `scrollViewportTo` clamps near the
    // end of the data, so an absolute target past the last reachable row never arrives.
    const before = await this.page.evaluate(
      () => (window as any).hot.view._wt.wtTable.getFirstRenderedRow()
    );

    await this.page.evaluate((top) => {
      (window as any).hot.scrollViewportTo({ row: top, verticalSnap: 'top' });
    }, row);

    await this.page.waitForFunction(
      (previous) => (window as any).hot.view._wt.wtTable.getFirstRenderedRow() !== previous,
      before,
      { polling: 50 }
    );

    await this.drainScrollResizeCheck();
  }

  /**
   * Wait until the engine's debounced scroll-path size check has run.
   *
   * On a scroll-driven draw the engine does not ask "is a resize needed?" inline — it debounces the
   * question by 200ms (`Overlays#postponedAdjustElementsSize`). A counter read straight after the
   * rendered band settles would therefore measure a scroll the engine has not judged yet, and a
   * `toBe(0)` would pass whether the contract holds or not.
   *
   * The debounce is a private field bound at construction, so the fixture cannot observe it firing.
   * What can be observed is its only effect: the resize counter. The timer is already running when
   * this is called, with at most 200ms left, so two equal readings 300ms apart mean it has fired and
   * decided against a resize. This is the one place the spec proves a negative, and it needs the
   * settle to do it.
   */
  private async drainScrollResizeCheck(): Promise<void> {
    let previous = -1;

    await expect.poll(async() => {
      const { engineResizes } = await this.counters();
      const settled = engineResizes === previous;

      previous = engineResizes;

      return settled;
    }, { intervals: [300, 300, 300] }).toBe(true);
  }
}
