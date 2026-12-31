import { type Page, type Locator, expect } from '@playwright/test';
import { awaitBundle } from '../bundle';

/**
 * How the fixture sizes the grid: `sized` scrolls both axes itself, `width` leaves the rows to the
 * page, `fits` is wider than its columns, `window` leaves both axes to the page.
 */
export type OverscrollMode = 'sized' | 'width' | 'fits' | 'window';

/**
 * The places a wheel can land on: a plain cell, each kind of header and frozen part, and the cells
 * that hold an element of their own.
 */
export type WheelSpot = 'cell' | 'rowHeader' | 'columnHeader' | 'frozenColumn' | 'frozenRow' | 'corner' |
  'innerScroller' | 'truncatedText';

const SPOTS: Record<WheelSpot, string> = {
  cell: '.ht_master tbody tr:nth-child(7) td:nth-of-type(3)',
  rowHeader: '.ht_clone_inline_start tbody tr:nth-child(7) th',
  columnHeader: '.ht_clone_top thead th:nth-child(4)',
  frozenColumn: '.ht_clone_inline_start tbody tr:nth-child(7) td',
  frozenRow: '.ht_clone_top tbody tr:nth-child(1) td:nth-of-type(3)',
  corner: '.ht_clone_top_inline_start_corner thead th:nth-child(1)',
  innerScroller: '.ht_master [data-testid="inner-scroller"]',
  truncatedText: '.ht_master .htTextEllipsis',
};

/**
 * The page offset every case starts from, away from both edges, so the page can move either way.
 */
export const PAGE_START = { x: 200, y: 150 };

/**
 * Page Object for the horizontal overscroll fixture: a page that scrolls on both axes around one grid
 * with headers, a frozen row and a frozen column.
 */
export class HorizontalOverscrollPage {
  readonly page: Page;
  readonly theme: string;
  readonly bundle: string;
  readonly grid: Locator;
  /**
   * The scrolling holder of the master table.
   */
  readonly holder: Locator;

  constructor(page: Page, theme = 'main', bundle = 'umd') {
    this.page = page;
    this.theme = theme;
    this.bundle = bundle;
    this.grid = page.getByTestId('grid');
    this.holder = this.grid.locator('.ht_master > .wtHolder');
  }

  /**
   * Opens the fixture, waits for the grid, puts the page at `PAGE_START` and starts the wheel log.
   *
   * @param {OverscrollMode} mode How the grid is sized.
   * @param {'ltr' | 'rtl'} dir The layout direction of the grid.
   */
  async goto(mode: OverscrollMode = 'sized', dir: 'ltr' | 'rtl' = 'ltr'): Promise<void> {
    await this.page.goto(
      `/tests/fixtures/demo/horizontal-overscroll.html?theme=${this.theme}&bundle=${this.bundle}` +
      `&mode=${mode}&dir=${dir}`
    );
    await awaitBundle(this.page);
    await expect(this.grid.locator(SPOTS.cell)).toBeVisible();
    await expect(this.grid.locator(SPOTS.corner)).toBeVisible();
    await this.page.evaluate(({ x, y }) => {
      const log: boolean[] = [];

      (window as unknown as { wheelPrevented: boolean[] }).wheelPrevented = log;
      // On the window in the bubble phase, after the grid's own listeners.
      window.addEventListener('wheel', event => log.push(event.defaultPrevented), { passive: true });
      window.scrollTo(x, y);
    }, PAGE_START);
    await expect.poll(() => this.pageOffset()).toEqual(PAGE_START);
  }

  /**
   * Turns a real wheel over one place in the grid and waits until the page received the event.
   *
   * @param {WheelSpot} spot Where the pointer rests.
   * @param {number} deltaX The horizontal wheel delta.
   * @param {number} deltaY The vertical wheel delta.
   * @returns {Promise<boolean>} Whether the grid canceled the event.
   */
  async wheelOver(spot: WheelSpot, deltaX: number, deltaY: number): Promise<boolean> {
    return (await this.swipeOver(spot, [[deltaX, deltaY]]))[0];
  }

  /**
   * Turns real wheels over one place right after each other, as the steps of one swipe, and waits until
   * the page received them all. Nothing is awaited between them, because the grid ends a swipe on a pause.
   *
   * @param {WheelSpot} spot Where the pointer rests.
   * @param {Array<[number, number]>} steps The horizontal and vertical delta of each wheel.
   * @returns {Promise<boolean[]>} Whether the grid canceled each event.
   */
  async swipeOver(spot: WheelSpot, steps: Array<[number, number]>): Promise<boolean[]> {
    const box = await this.grid.locator(SPOTS[spot]).boundingBox();

    if (!box) {
      throw new Error(`No box for ${spot}`);
    }

    const before = (await this.wheelLog()).length;

    await this.page.mouse.move(box.x + (box.width / 2), box.y + (box.height / 2));

    for (const [deltaX, deltaY] of steps) {
      await this.page.mouse.wheel(deltaX, deltaY);
    }

    await expect.poll(async() => (await this.wheelLog()).length).toBe(before + steps.length);

    return (await this.wheelLog()).slice(before);
  }

  /**
   * Scrolls the page up with a wheel over the same place and waits for it to land. The browser handles
   * wheels in order, so once this one moved the page, an earlier sideways one is settled too.
   *
   * @param {WheelSpot} spot Where the pointer rests.
   */
  async expectVerticalWheelMovesPage(spot: WheelSpot): Promise<void> {
    const { y } = await this.pageOffset();

    await this.wheelOver(spot, 0, -60);
    await expect.poll(async() => (await this.pageOffset()).y, { message: 'the page scrolled up' }).toBeLessThan(y);
  }

  /**
   * The scroll offset of the page.
   */
  async pageOffset(): Promise<{ x: number; y: number }> {
    return this.page.evaluate(() => ({ x: window.scrollX, y: window.scrollY }));
  }

  /**
   * Scrolls the grid sideways to its far edge and waits until the frozen row followed it.
   */
  async scrollGridToEnd(): Promise<void> {
    await this.holder.evaluate((holder) => {
      holder.scrollLeft = holder.scrollWidth;
    });
    await expect(this.grid.locator('.ht_clone_top thead th').last()).toContainText('T');
  }

  /**
   * The horizontal scroll offset of the scrollable element inside a cell.
   */
  async innerScrollLeft(): Promise<number> {
    return this.grid.locator(SPOTS.innerScroller).evaluate(element => element.scrollLeft);
  }

  /**
   * Scrolls the element inside a cell.
   *
   * @param {number} left The offset to scroll it to.
   */
  async scrollInnerTo(left: number): Promise<void> {
    await this.grid.locator(SPOTS.innerScroller).evaluate((element, offset) => {
      element.scrollLeft = offset;
    }, left);
    await expect.poll(() => this.innerScrollLeft()).toBe(left);
  }

  /**
   * The distinct computed `overscroll-behavior` values, as `x y`, of the holders.
   */
  async holderOverscroll(): Promise<string[]> {
    return this.grid.evaluate((root) => {
      const holders = Array.from(root.querySelectorAll<HTMLElement>('.wtHolder'));

      return Array.from(new Set(holders.map((holder) => {
        const { overscrollBehaviorX, overscrollBehaviorY } = getComputedStyle(holder);

        return `${overscrollBehaviorX} ${overscrollBehaviorY}`;
      })));
    });
  }

  /**
   * For each wheel event since the page opened, whether the grid canceled it.
   */
  private async wheelLog(): Promise<boolean[]> {
    return this.page.evaluate(() => (window as unknown as { wheelPrevented: boolean[] }).wheelPrevented);
  }
}
