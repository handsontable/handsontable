import { type Page, type Locator, expect } from '@playwright/test';
import { awaitBundle } from '../bundle';
import type { Bundle } from '../bundle';

export type Half = 'upper' | 'lower';

interface GridOptions {
  top?: number;
  bottom?: number;
  scroll?: 'grid' | 'window';
  hidden?: number;
  headers?: 'on' | 'off';
}

/**
 * Page Object for the frozen rows fixture: 60 rows, of which the first or the last ones can be frozen, scrolled
 * by the grid or by the page. Rows are addressed by their visual index, through the row header the user grabs.
 */
export class ManualRowMoveFrozenRowsPage {
  readonly page: Page;
  readonly theme: string;
  readonly bundle: Bundle;
  readonly grid: Locator;
  readonly guidelineInMaster: Locator;
  readonly backlight: Locator;
  #scroll: 'grid' | 'window' = 'grid';

  constructor(page: Page, theme = 'main', bundle: Bundle = 'umd') {
    this.page = page;
    this.theme = theme;
    this.bundle = bundle;
    this.grid = page.getByTestId('grid');
    this.guidelineInMaster = this.grid.locator('.ht_master .ht__manualRowMove--guideline');
    this.backlight = this.grid.locator('.ht__manualRowMove--backlight');
  }

  /**
   * Navigate to the fixture and wait for the grid to render.
   */
  async goto({ top = 0, bottom = 0, scroll = 'grid', hidden, headers = 'on' }: GridOptions = {}): Promise<void> {
    this.#scroll = scroll;
    await this.page.goto('/tests/fixtures/demo/manual-row-move-frozen-rows.html' +
      `?theme=${this.theme}&bundle=${this.bundle}&top=${top}&bottom=${bottom}&scroll=${scroll}&headers=${headers}` +
      `${hidden === undefined ? '' : `&hidden=${hidden}`}`);
    await awaitBundle(this.page);
    await expect(this.grid.locator('.ht_master tbody td').first()).toBeVisible();
  }

  /**
   * Zoom the page as a browser does: the zoom, then the `resize` a zoom change dispatches.
   */
  async zoomPage(zoom: number): Promise<void> {
    await this.page.evaluate((value) => {
      document.documentElement.style.zoom = String(value);
      window.dispatchEvent(new Event('resize'));
    }, zoom);
    await expect.poll(() => this.page.evaluate(() => {
      const cell = (window as any).hot.getCell(0, 1, true);

      return parseFloat(getComputedStyle(cell).borderBottomWidth);
    }), 'the zoom thickened the cell border').toBeGreaterThan(1);
  }

  /**
   * Scroll the rows to the middle of the grid, and wait until rows from there are drawn.
   */
  async scrollToMiddle(): Promise<void> {
    await this.page.evaluate((scroll) => {
      const scroller = scroll === 'window'
        ? document.scrollingElement!
        : document.querySelector('[data-testid="grid"] .ht_master .wtHolder')!;

      scroller.scrollTop = (scroller.scrollHeight - scroller.clientHeight) / 2;
    }, this.#scroll);
    await expect.poll(() => this.firstVisibleRow()).toBeGreaterThan(10);
  }

  /**
   * Scroll the grid until a row is the last one it shows in full.
   */
  async scrollToEndAt(row: number): Promise<void> {
    await this.page.evaluate(visualRow => (window as any).hot.scrollViewportTo({
      row: visualRow, verticalSnap: 'bottom',
    }), row);
    await expect.poll(() => this.lastVisibleRow()).toBe(row);
  }

  /**
   * Scroll the grid until the overlay at the given side covers a quarter of a row.
   */
  async scrollPartlyUnder(side: 'top' | 'bottom', row: number): Promise<void> {
    const wanted = side === 'top' ? -0.25 : 0.25;
    const coveredPart = () => this.page.evaluate(([overlaySide, visualRow]) => {
      const rowRect = (window as any).hot.getCell(visualRow, -1, true).getBoundingClientRect();
      const bandRect = document.querySelector(`[data-testid="grid"] .ht_clone_${overlaySide} table.htCore`)!
        .getBoundingClientRect();
      const covered = overlaySide === 'top' ? rowRect.top - bandRect.bottom : rowRect.bottom - bandRect.top;

      return { covered, height: rowRect.height };
    }, [side, row] as const);
    const { covered, height } = await coveredPart();

    await this.page.evaluate((distance) => {
      document.querySelector('[data-testid="grid"] .ht_master .wtHolder')!.scrollTop += distance;
    }, Math.round(covered - (wanted * height)));
    await expect.poll(async() => {
      const now = await coveredPart();

      return Math.abs((now.covered / now.height) - wanted);
    }).toBeLessThan(0.1);
  }

  /**
   * The first scrolling row the grid shows in full.
   */
  async firstVisibleRow(): Promise<number> {
    return this.page.evaluate(() => (window as any).hot.getFirstFullyVisibleRow());
  }

  /**
   * The last scrolling row the grid shows in full.
   */
  async lastVisibleRow(): Promise<number> {
    return this.page.evaluate(() => (window as any).hot.getLastFullyVisibleRow());
  }

  /**
   * The box of a row's header, as the user sees it: of a frozen row, the one in the overlay.
   */
  async rowBox(row: number): Promise<{ x: number, top: number, bottom: number, width: number }> {
    return this.page.evaluate((visualRow) => {
      const { x, top, bottom, width } = (window as any).hot.getCell(visualRow, -1, true).getBoundingClientRect();

      return { x, top, bottom, width };
    }, row);
  }

  /**
   * Select a row and press its header. The button stays down.
   */
  async grabRow(row: number): Promise<void> {
    // The API selects the row: a header click followed by a press on the same point would read as a double click.
    await this.page.evaluate(visualRow => (window as any).hot.selectRows(visualRow), row);

    const { x, top, bottom, width } = await this.rowBox(row);

    await this.page.mouse.move(x + (width / 2), (top + bottom) / 2);
    await this.page.mouse.down();
  }

  /**
   * Move the held pointer over a row's header: in the middle of its upper or lower half, or at a part of its
   * height counted from the top.
   */
  async hoverRow(row: number, place: Half | number): Promise<void> {
    const { x, top, bottom, width } = await this.rowBox(row);
    const halves = { upper: 0.25, lower: 0.75 };
    const part = typeof place === 'number' ? place : halves[place];

    await this.page.mouse.move(x + (width / 2), top + ((bottom - top) * part), { steps: 8 });
  }

  /**
   * Release the held pointer.
   */
  async drop(): Promise<void> {
    await this.page.mouse.up();
  }

  /**
   * Whether the guideline is on the edge of a row, and whether the user sees it.
   */
  async guidelineAt(row: number, half: Half): Promise<{ onEdge: boolean, visible: boolean }> {
    const { top, bottom } = await this.rowBox(row);

    return this.#guidelineOn(half === 'upper' ? top : bottom);
  }

  /**
   * Whether the guideline is on the edge where the scrolling rows meet an overlay, and whether the user sees it.
   */
  async guidelineAtOverlay(side: 'top' | 'bottom'): Promise<{ onEdge: boolean, visible: boolean }> {
    const edge = await this.page.evaluate((overlaySide) => {
      const { top, bottom } = document.querySelector(`[data-testid="grid"] .ht_clone_${overlaySide} table.htCore`)!
        .getBoundingClientRect();

      return overlaySide === 'top' ? bottom : top;
    }, side);

    return this.#guidelineOn(edge);
  }

  /**
   * Compares the guideline with a height in the window, and probes whether it is the topmost element there. The
   * distance alone cannot tell if the user sees the line: an overlay can paint over it or cut it.
   */
  async #guidelineOn(edge: number): Promise<{ onEdge: boolean, visible: boolean }> {
    return this.page.evaluate((wantedEdge) => {
      const line = document.querySelector('[data-testid="grid"] .ht__manualRowMove--guideline')!;
      const { top, bottom } = line.getBoundingClientRect();
      const cellRect = (window as any).hot.getCell(
        (window as any).hot.getFirstFullyVisibleRow(), 1, true).getBoundingClientRect();
      const isLineAt = (y: number) => document.elementFromPoint(cellRect.left + (cellRect.width / 2), y) === line;
      // Whole pixels: Chromium rounds the point, so half a pixel down the last line of the window is outside it.
      const firstPixel = Math.round(top);

      return {
        // The line covers the border above the edge, so its bottom is on the edge however thick the zoom draws it.
        onEdge: Math.abs(bottom - wantedEdge) <= 1,
        visible: isLineAt(firstPixel) && isLineAt(Math.max(firstPixel, Math.round(bottom) - 1)),
      };
    }, edge);
  }

  /**
   * The physical indexes of the rows right before and right after a physical row (`null` at an end of the grid).
   */
  async neighborsOf(physicalRow: number): Promise<(number | null)[]> {
    return this.page.evaluate((row) => {
      const order: number[] = (window as any).hot.rowIndexMapper.getIndexesSequence();
      const position = order.indexOf(row);

      return [order[position - 1] ?? null, order[position + 1] ?? null];
    }, physicalRow);
  }
}
