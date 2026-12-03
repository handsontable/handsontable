import { type Page, expect } from '@playwright/test';
import { awaitBundle } from '../bundle';

/**
 * A point on the page, in viewport (client) pixels.
 */
export interface Point {
  x: number;
  y: number;
}

/**
 * The window's scroll offsets.
 */
export interface WindowScroll {
  x: number;
  y: number;
}

/**
 * Where the button of a column header sits once the window cuts the header.
 */
export interface CutHeaderButton {
  /** The centre of the menu button, where a press aims. */
  center: Point;
  /** How many pixels of the header the viewport hides. */
  hiddenWidth: number;
  /** Whether the menu button itself is the element under the centre. */
  buttonIsHit: boolean;
}

/**
 * Page Object for the column menu button on a header the window cuts.
 *
 * The grid has no `width` and no `height`, so the window scrolls it, and the page is wider than the
 * viewport, so a column header can sit partly outside it. A press on such a header's menu button
 * selects the column, and the selection used to scroll the window to the header before the press
 * ended: the button moved out from under the pointer and the click opened nothing.
 *
 * Every press is a real pointer gesture at the button's centre (`page.mouse`), because the defect is
 * where the browser hit-tests the release after the page moved. A `click` dispatched on the button
 * itself lands there whatever the page did, and passes on the defect.
 */
export class DropdownMenuButtonWindowScrollPage {
  readonly page: Page;
  readonly theme: string;
  readonly bundle: string;
  readonly dir: 'ltr' | 'rtl';
  readonly headers: 'flat' | 'nested';

  constructor(
    page: Page,
    theme = 'main',
    bundle = 'umd',
    dir: 'ltr' | 'rtl' = 'ltr',
    headers: 'flat' | 'nested' = 'flat',
  ) {
    this.page = page;
    this.theme = theme;
    this.bundle = bundle;
    this.dir = dir;
    this.headers = headers;
  }

  /**
   * Opens the fixture and waits for the column headers to be drawn.
   */
  async goto(): Promise<void> {
    await this.page.goto(
      `/tests/fixtures/demo/dropdown-menu-button-window-scroll.html?theme=${this.theme}&bundle=${this.bundle}` +
      `&dir=${this.dir}&headers=${this.headers}`
    );
    await awaitBundle(this.page);
    await expect(this.page.locator('.ht_clone_top .changeType').first()).toBeVisible();
  }

  /**
   * Scrolls the window so the viewport's inline-start edge (or, with `edge: 'end'`, its inline-end
   * edge) cuts the given column's header while its menu button stays under the pointer. The button
   * sits at the header's inline-end side, so at the start edge the label is cut and the button's
   * centre is placed 30px inside; at the end edge the cut runs through the button itself and its
   * centre is placed 6px inside. Ends once the button is the element under its centre and the header
   * is cut, read in one evaluation.
   *
   * @param {number} column The visual column index.
   * @param {'start' | 'end'} edge The viewport edge that cuts the header, in the page's direction.
   * @returns {Promise<CutHeaderButton>}
   */
  async cutHeaderAt(column: number, edge: 'start' | 'end'): Promise<CutHeaderButton> {
    await this.page.evaluate(({ col, atEnd, rtl }) => {
      const button = (window as any).hot.getCell(-1, col, true).querySelector('.changeType');
      const rect = button.getBoundingClientRect();
      const center = rect.left + (rect.width / 2);
      const atRightEdge = atEnd !== rtl;
      const inset = atEnd ? 6 : 30;
      const target = atRightEdge ? document.documentElement.clientWidth - inset : inset;

      window.scrollBy(center - target, 0);
    }, { col: column, atEnd: edge === 'end', rtl: this.dir === 'rtl' });

    let result: CutHeaderButton | null = null;

    await expect.poll(async() => {
      result = await this.#readCutButton(column);

      return result !== null && result.buttonIsHit && result.hiddenWidth > 0;
    }).toBe(true);

    return result!;
  }

  /**
   * Presses and releases the primary button at a point, as a user does. With `releaseAt`, the
   * pointer moves there before the release, as when the user drags off the button.
   *
   * @param {Point} point Where the press starts.
   * @param {Point} [releaseAt] Where the pointer is released.
   */
  async pressAt(point: Point, releaseAt?: Point): Promise<void> {
    await this.page.mouse.move(point.x, point.y);
    await this.page.mouse.down();

    if (releaseAt) {
      await this.page.mouse.move(releaseAt.x, releaseAt.y, { steps: 5 });
    }

    await this.page.mouse.up();
  }

  /**
   * The centre of the given column header's menu button, from the top overlay clone, which draws
   * the headers the user sees.
   *
   * @param {number} column The visual column index.
   * @returns {Promise<Point>}
   */
  async buttonCenter(column: number): Promise<Point> {
    return this.page.evaluate((col) => {
      const rect = (window as any).hot.getCell(-1, col, true).querySelector('.changeType').getBoundingClientRect();

      return { x: rect.left + (rect.width / 2), y: rect.top + (rect.height / 2) };
    }, column);
  }

  /**
   * Selects a cell through the API, without moving the page.
   *
   * @param {number} row The visual row index.
   * @param {number} column The visual column index.
   */
  async selectCell(row: number, column: number): Promise<void> {
    await this.page.evaluate(({ r, c }) => {
      (window as any).hot.selectCell(r, c, r, c, false);
    }, { r: row, c: column });
  }

  /**
   * Makes the next press on the grid stop at `beforeOnCellMouseDown`, as an application listener that
   * calls `Handsontable.dom.stopImmediatePropagation()` does: the grid then neither selects nor runs
   * `afterOnCellMouseDown` for that press.
   */
  async stopNextPress(): Promise<void> {
    await this.page.evaluate(() => {
      const { hot, Handsontable } = window as any;

      hot.addHookOnce('beforeOnCellMouseDown', (event: MouseEvent) => {
        Handsontable.dom.stopImmediatePropagation(event);
      });
    });
  }

  /**
   * The centre of the part of a column header that is in view, away from its menu button. A press or
   * a release there lands on the header, not on the button.
   *
   * @param {number} column The visual column index.
   * @returns {Promise<Point>}
   */
  async headerLabelPoint(column: number): Promise<Point> {
    return this.page.evaluate((col) => {
      const header = (window as any).hot.getCell(-1, col, true);
      const rect = header.getBoundingClientRect();
      const button = header.querySelector('.changeType').getBoundingClientRect();
      const viewportWidth = document.documentElement.clientWidth;
      // The visible span of the header without the button's side.
      const buttonOnRight = button.left > rect.left + (rect.width / 2);
      const left = Math.max(rect.left, 0, buttonOnRight ? -Infinity : button.right);
      const right = Math.min(rect.right, viewportWidth, buttonOnRight ? button.left : Infinity);

      return { x: (left + right) / 2, y: rect.top + (rect.height / 2) };
    }, column);
  }

  /**
   * The first column, in the page's direction, whose header the viewport's inline-end edge cuts.
   *
   * @returns {Promise<number>}
   */
  async firstColumnCutAtInlineEnd(): Promise<number> {
    return this.page.evaluate((rtl) => {
      const hot = (window as any).hot;
      const viewportWidth = document.documentElement.clientWidth;

      for (let col = 0; col < hot.countCols(); col++) {
        const header = hot.getCell(-1, col, true);

        if (header) {
          const rect = header.getBoundingClientRect();
          const cut = rtl ? rect.left < 0 && rect.right > 0 : rect.right > viewportWidth && rect.left < viewportWidth;

          if (cut) {
            return col;
          }
        }
      }

      throw new Error('No column header is cut at the inline-end edge.');
    }, this.dir === 'rtl');
  }

  /**
   * The visual columns the active selection layer covers, or `null` with nothing selected.
   *
   * @returns {Promise<[number, number] | null>}
   */
  async selectedColumns(): Promise<[number, number] | null> {
    return this.page.evaluate(() => {
      const range = (window as any).hot.getSelectedRangeActive();

      return range ? [range.getOuterTopStartCorner().col, range.getOuterBottomEndCorner().col] : null;
    });
  }

  /**
   * Whether the column menu is open.
   *
   * @returns {Promise<boolean>}
   */
  async isMenuOpen(): Promise<boolean> {
    return this.page.evaluate(() => (window as any).hot.getPlugin('dropdownMenu').menu?.isOpened() === true);
  }

  /**
   * The window's scroll offsets.
   *
   * @returns {Promise<WindowScroll>}
   */
  async windowScroll(): Promise<WindowScroll> {
    return this.page.evaluate(() => ({ x: window.scrollX, y: window.scrollY }));
  }

  /**
   * Whether the cell the selection highlights lies fully inside the window's viewport on the
   * horizontal axis.
   *
   * @returns {Promise<boolean>}
   */
  async isHighlightInViewport(): Promise<boolean> {
    return this.page.evaluate(() => {
      const hot = (window as any).hot;
      const range = hot.getSelectedRangeActive();

      if (!range) {
        return false;
      }

      const cell = hot.getCell(Math.max(range.highlight.row, 0), range.highlight.col, true);

      if (!cell) {
        return false;
      }

      const rect = cell.getBoundingClientRect();

      return rect.left >= 0 && rect.right <= document.documentElement.clientWidth;
    });
  }

  /**
   * The visual column of the cell the selection highlights.
   *
   * @returns {Promise<number | null>}
   */
  async highlightedColumn(): Promise<number | null> {
    return this.page.evaluate(() => (window as any).hot.getSelectedRangeActive()?.highlight.col ?? null);
  }

  /**
   * The last visual column index of the grid.
   *
   * @returns {Promise<number>}
   */
  async lastColumn(): Promise<number> {
    return this.page.evaluate(() => (window as any).hot.countCols() - 1);
  }

  /**
   * Reads the cut header and its button in one evaluation, so the header box and the hit test
   * describe the same draw.
   *
   * @param {number} column The visual column index.
   * @returns {Promise<CutHeaderButton | null>}
   */
  async #readCutButton(column: number): Promise<CutHeaderButton | null> {
    return this.page.evaluate((col) => {
      const header = (window as any).hot.getCell(-1, col, true);
      const button = header?.querySelector('.changeType');

      if (!button) {
        return null;
      }

      const headerRect = header.getBoundingClientRect();
      const rect = button.getBoundingClientRect();
      const center = { x: rect.left + (rect.width / 2), y: rect.top + (rect.height / 2) };
      const hit = document.elementFromPoint(center.x, center.y);
      const hiddenWidth = Math.max(0, -headerRect.left) + Math.max(0, headerRect.right - document.documentElement.clientWidth);

      return { center, hiddenWidth, buttonIsHit: hit !== null && button.contains(hit) };
    }, column);
  }
}
