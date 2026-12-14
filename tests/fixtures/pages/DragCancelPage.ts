import { type Page, type Locator, expect } from '@playwright/test';
import { SelectionFeaturesPage } from './SelectionFeaturesPage';

/**
 * The ways a running drag ends without a release that a user or a host page can trigger: the Escape key, the
 * window losing the focus, the browser's context menu, the browser taking the pointer away (`pointercancel`),
 * and a data load through `loadData()`.
 */
export type CancelPath = 'Escape' | 'window blur' | 'the context menu' | 'pointercancel' | 'a data load';

export const CANCEL_PATHS: CancelPath[] = ['Escape', 'window blur', 'the context menu', 'pointercancel', 'a data load'];

/**
 * The cancel paths after which the click that the release of the held button makes is swallowed. After the
 * context menu the button is up once the menu closes, and after `pointercancel` the browser sends no release, so
 * neither has a click to swallow.
 */
export const CLICK_SWALLOWING_PATHS: ReadonlySet<CancelPath> = new Set<CancelPath>([
  'Escape', 'window blur', 'a data load',
]);

/**
 * Records the `pointerId` of every `pointerdown` on the page, so a `pointercancel` can name the pointer the
 * browser would take away. Call it before the page loads.
 *
 * @param {Page} page The page under test.
 */
export async function recordPointerIds(page: Page): Promise<void> {
  await page.addInitScript(() => {
    window.addEventListener('pointerdown', (event) => {
      (window as never as { htLastPointerId: number }).htLastPointerId = event.pointerId;
    }, true);
  });
}

/**
 * Ends the running drag by one of the cancel paths, with the pointer button still held. The context menu path
 * presses and releases the right button on top of the held left one, which fires a trusted `contextmenu`. The
 * `pointercancel` path dispatches the event the browser fires when it takes the pointer away, for the pointer
 * that pressed. The data load path loads the grid's own source data again.
 *
 * @param {Page} page The page under test.
 * @param {CancelPath} path The cancel path.
 */
export async function cancelDrag(page: Page, path: CancelPath): Promise<void> {
  if (path === 'Escape') {
    await page.keyboard.press('Escape');
  } else if (path === 'window blur') {
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  } else if (path === 'the context menu') {
    await page.mouse.down({ button: 'right' });
    await page.mouse.up({ button: 'right' });
  } else if (path === 'pointercancel') {
    await page.evaluate(() => {
      const { htLastPointerId } = window as never as { htLastPointerId?: number };

      if (htLastPointerId === undefined) {
        throw new Error('No pointerdown was recorded: call recordPointerIds() before the page loads.');
      }

      document.dispatchEvent(new PointerEvent('pointercancel', {
        pointerId: htLastPointerId,
        pointerType: 'mouse',
        isPrimary: true,
        bubbles: true,
      }));
    });
  } else {
    await page.evaluate(() => window.hot.loadData(window.hot.getSourceData()));
  }
}

/**
 * Starts counting the `click` events that reach the page's window. The count is what a host page sees of the
 * release of the held button.
 *
 * @param {Page} page The page under test.
 */
export async function countPageClicks(page: Page): Promise<void> {
  await page.evaluate(() => {
    const counter = window as never as { htPageClicks: number };

    counter.htPageClicks = 0;
    window.addEventListener('click', () => {
      counter.htPageClicks += 1;
    });
  });
}

/**
 * The number of `click` events that reached the page's window since `countPageClicks()`.
 *
 * @param {Page} page The page under test.
 * @returns {Promise<number>}
 */
export function pageClicks(page: Page): Promise<number> {
  return page.evaluate(() => (window as never as { htPageClicks: number }).htPageClicks);
}

/**
 * The cells the held pointer sweeps after a cancel, as shares of the grid's row and column counts, so the sweep
 * crosses several rows and columns on any fixture.
 */
const SWEEP_POINTS: Array<[number, number]> = [[0.3, 0.3], [0.5, 0.7], [0.7, 0.4], [0.9, 0.9]];

/**
 * Every range the grid has selected, or `null` when nothing is selected.
 *
 * @param {Page} page The page under test.
 * @returns {Promise<number[][] | null>}
 */
export function gridSelection(page: Page): Promise<number[][] | null> {
  return page.evaluate(() => window.hot.getSelected() ?? null);
}

/**
 * Moves the held pointer across several cells of the grid, in steps, without releasing it: what a user does
 * after a cancel while the button is still down.
 *
 * @param {Page} page The page under test.
 */
export async function sweepHeldPointerOverCells(page: Page): Promise<void> {
  const points = await page.evaluate((shares) => {
    const { view } = window.hot;
    const firstRow = view.getFirstFullyVisibleRow() ?? 0;
    const lastRow = view.getLastFullyVisibleRow() ?? 0;
    const firstCol = view.getFirstFullyVisibleColumn() ?? 0;
    const lastCol = view.getLastFullyVisibleColumn() ?? 0;
    const found: Array<{ x: number, y: number }> = [];

    shares.forEach(([rowShare, colShare]) => {
      const row = firstRow + Math.floor((lastRow - firstRow) * rowShare);
      const col = firstCol + Math.floor((lastCol - firstCol) * colShare);
      const rect = window.hot.getCell(row, col, true)?.getBoundingClientRect();

      if (rect) {
        found.push({ x: rect.left + (rect.width / 2), y: rect.top + (rect.height / 2) });
      }
    });

    return found;
  }, SWEEP_POINTS);

  if (points.length < 2) {
    throw new Error('The grid renders too few cells to sweep the pointer over.');
  }

  for (const point of points) {
    await page.mouse.move(point.x, point.y, { steps: 5 });
  }
}

/**
 * Sweeps the held pointer across the cells after a cancel, on the paths where the browser still sends that
 * pointer's moves. After a `pointercancel` it sends none, so there is nothing to sweep.
 *
 * @param {Page} page The page under test.
 * @param {CancelPath} path The cancel path the drag ended by.
 */
export async function sweepHeldPointerAfterCancel(page: Page, path: CancelPath): Promise<void> {
  if (path !== 'pointercancel') {
    await sweepHeldPointerOverCells(page);
  }
}

/**
 * Page Object for the drag cancel spec, on the selection features fixture
 * (tests/fixtures/demo/selection-features.html). It adds the header drags (resize and move) to the cell
 * drags `SelectionFeaturesPage` already drives, and the reads that tell whether a cancelled drag left
 * anything behind.
 */
export class DragCancelPage extends SelectionFeaturesPage {
  constructor(page: Page, theme = 'main', bundle = 'umd') {
    super(page, theme, bundle);
  }

  /**
   * A column header in the top overlay. Index 0 is the first data column (the corner cell is skipped).
   *
   * @param {number} col The visual column.
   * @returns {Locator}
   */
  columnHeader(col: number): Locator {
    return this.page.locator('.ht_clone_top thead tr').first().locator('th').nth(col + 1);
  }

  /**
   * A row header in the inline-start overlay.
   *
   * @param {number} row The visual row.
   * @returns {Locator}
   */
  rowHeader(row: number): Locator {
    return this.page.locator('.ht_clone_inline_start tbody tr').nth(row).locator('th');
  }

  /**
   * The resize guides that show while a resize drag runs.
   *
   * @returns {Locator}
   */
  activeResizeGuides(): Locator {
    return this.grid.locator('.manualColumnResizerGuide.active, .manualRowResizerGuide.active');
  }

  /**
   * The backlight and guideline of a column or row move, while they show.
   *
   * @returns {Locator}
   */
  visibleMoveIndicators(): Locator {
    return this.grid.locator([
      '.ht__manualColumnMove--backlight:visible',
      '.ht__manualColumnMove--guideline:visible',
      '.ht__manualRowMove--backlight:visible',
      '.ht__manualRowMove--guideline:visible',
    ].join(', '));
  }

  /**
   * The root wrapper while a column or row move drag runs.
   *
   * @returns {Locator}
   */
  headerMovingRoot(): Locator {
    return this.page.locator('.ht__manualColumnMove.on-moving--columns, .ht__manualRowMove.on-moving--rows');
  }

  /**
   * Every value of the grid, by visual row and column.
   *
   * @returns {Promise<unknown[][]>}
   */
  async data(): Promise<unknown[][]> {
    return this.page.evaluate(() => window.hot.getData());
  }

  /**
   * The width of every column and the height of every row, as the grid reports them.
   *
   * @returns {Promise<{ widths: number[], heights: Array<number | undefined> }>}
   */
  async trackSizes(): Promise<{ widths: number[], heights: Array<number | undefined> }> {
    return this.page.evaluate(() => {
      const columns = Array.from({ length: window.hot.countCols() }, (_, col) => col);
      const rows = Array.from({ length: window.hot.countRows() }, (_, row) => row);

      return {
        widths: columns.map(col => window.hot.getColWidth(col)),
        heights: rows.map(row => window.hot.getRowHeight(row)),
      };
    });
  }

  /**
   * Presses a column's resize handle and drags it by `deltaX` pixels, without releasing.
   *
   * @param {number} col The visual column.
   * @param {number} deltaX How far to drag.
   */
  async startColumnResize(col: number, deltaX: number): Promise<void> {
    await this.#pressResizeHandle(this.columnHeader(col), this.grid.locator('.manualColumnResizer'), { x: deltaX });
  }

  /**
   * Presses a row's resize handle and drags it by `deltaY` pixels, without releasing.
   *
   * @param {number} row The visual row.
   * @param {number} deltaY How far to drag.
   */
  async startRowResize(row: number, deltaY: number): Promise<void> {
    await this.#pressResizeHandle(this.rowHeader(row), this.grid.locator('.manualRowResizer'), { y: deltaY });
  }

  /**
   * Selects a column, presses its header and drags it over another column's header, without releasing.
   *
   * @param {number} col The visual column to move.
   * @param {number} overCol The visual column to drag over.
   */
  async startColumnMove(col: number, overCol: number): Promise<void> {
    await this.page.evaluate(column => window.hot.selectColumns(column), col);
    await this.#pressHeaderAndDragOver(this.columnHeader(col), this.columnHeader(overCol));
  }

  /**
   * Selects a row, presses its header and drags it over another row's header, without releasing.
   *
   * @param {number} row The visual row to move.
   * @param {number} overRow The visual row to drag over.
   */
  async startRowMove(row: number, overRow: number): Promise<void> {
    await this.page.evaluate(visualRow => window.hot.selectRows(visualRow), row);
    await this.#pressHeaderAndDragOver(this.rowHeader(row), this.rowHeader(overRow));
  }

  /**
   * Moves the held pointer by a distance from where it is, in several steps.
   *
   * @param {{ x: number, y: number }} from Where the pointer is.
   * @param {{ x?: number, y?: number }} delta How far to move it.
   */
  async #movePointerBy(from: { x: number, y: number }, delta: { x?: number, y?: number }): Promise<void> {
    await this.page.mouse.move(from.x + (delta.x ?? 0), from.y + (delta.y ?? 0), { steps: 5 });
  }

  /**
   * Hovers a header so its resize handle shows, presses the handle and drags it, without releasing.
   *
   * @param {Locator} header The header to hover.
   * @param {Locator} handle The resize handle the hover attaches.
   * @param {{ x?: number, y?: number }} delta How far to drag.
   */
  async #pressResizeHandle(header: Locator, handle: Locator, delta: { x?: number, y?: number }): Promise<void> {
    await this.page.mouse.move(0, 0);
    await header.hover();
    await expect(handle).toBeVisible();

    const box = await handle.boundingBox();

    if (!box) {
      throw new Error('The resize handle is not rendered.');
    }

    const start = { x: box.x + (box.width / 2), y: box.y + (box.height / 2) };

    await this.page.mouse.move(start.x, start.y);
    await this.page.mouse.down();
    await this.#movePointerBy(start, delta);
  }

  /**
   * Presses a header of the selection and drags over another header, without releasing.
   *
   * @param {Locator} header The header to drag.
   * @param {Locator} over The header to drag over.
   */
  async #pressHeaderAndDragOver(header: Locator, over: Locator): Promise<void> {
    const from = await header.boundingBox();
    const to = await over.boundingBox();

    if (!from || !to) {
      throw new Error('The header to drag or the header to drag over is not rendered.');
    }

    const start = { x: from.x + (from.width / 2), y: from.y + (from.height / 2) };

    await this.page.mouse.move(start.x, start.y);
    await this.page.mouse.down();
    await this.page.mouse.move(to.x + (to.width / 2), to.y + (to.height / 2), { steps: 10 });
  }
}
