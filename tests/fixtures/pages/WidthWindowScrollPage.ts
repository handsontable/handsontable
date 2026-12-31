import { type Page, type Locator, expect } from '@playwright/test';
import { awaitBundle } from '../bundle';

/**
 * Page Object for the width-only window-scroll fixture: a grid with a definite
 * `width`, no `height`, and frozen rows and columns. The root clips the
 * horizontal axis only, so the holder scrolls the columns while the WINDOW
 * scrolls the rows. Encapsulates the overlay locators, the two scroll drivers,
 * and the geometry reads the specs compare.
 */
export class WidthWindowScrollPage {
  readonly page: Page;
  readonly theme: string;
  readonly bundle: string;
  readonly grid: Locator;
  readonly master: Locator;
  readonly holder: Locator;
  readonly topOverlay: Locator;
  readonly bottomOverlay: Locator;
  readonly inlineStartOverlay: Locator;
  readonly topCorner: Locator;

  constructor(page: Page, theme = 'main', bundle = 'umd') {
    this.page = page;
    this.theme = theme;
    this.bundle = bundle;
    this.grid = page.getByTestId('grid');
    this.master = this.grid.locator('.ht_master');
    this.holder = this.master.locator('.wtHolder');
    this.topOverlay = this.grid.locator('.ht_clone_top');
    this.bottomOverlay = this.grid.locator('.ht_clone_bottom');
    this.inlineStartOverlay = this.grid.locator('.ht_clone_inline_start');
    this.topCorner = this.grid.locator('.ht_clone_top_inline_start_corner');
  }

  /**
   * Navigate and wait for the bundle and the first render (a real DOM
   * condition, no sleep).
   */
  async goto(): Promise<void> {
    await this.page.goto(`/tests/fixtures/demo/width-window-scroll.html?theme=${this.theme}&bundle=${this.bundle}`);
    await awaitBundle(this.page);
    await this.waitForRender();
  }

  /**
   * Rebuilds the grid with setting overrides. `containerWidth` sizes the
   * parent instead of the grid (the legacy `preventOverflow` leg).
   */
  async rebuild(overrides: Record<string, unknown>, containerWidth = ''): Promise<void> {
    await this.page.evaluate(([o, w]) => window.initGrid(o, w), [overrides, containerWidth] as const);
    await this.waitForRender();
  }

  /**
   * Rebuilds the grid inside a parent that declares a `height` (the legacy `preventOverflow:
   * 'vertical'` leg). The parent is the element the grid is built in; it gets no `overflow` unless
   * `overflowY` says so.
   */
  async rebuildInHeightParent(
    overrides: Record<string, unknown>,
    height: string,
    overflowY = '',
  ): Promise<void> {
    await this.page.evaluate(
      ([o, h, v]) => window.initGrid(o, '', h, v),
      [overrides, height, overflowY] as const,
    );
    await this.waitForRender();
  }

  /**
   * Appends a block of `height` px after the grid's parent, so the page has a vertical scroll range
   * the grid itself does not provide.
   */
  async addPageSpacer(height: number): Promise<void> {
    await this.page.evaluate((h) => {
      const spacer = document.createElement('div');

      spacer.style.height = `${h}px`;
      document.body.appendChild(spacer);
    }, height);
  }

  /**
   * What the vertical axis looks like, read in ONE evaluation: the box of the grid's root element
   * (`hot.rootElement`, the element the vertical `preventOverflow` forces to own the axis, which
   * takes the parent's height through the root wrapper chain), the master holder's client and scroll
   * heights, and the top clone (the column headers). One call, because the grid recycles its nodes
   * and a read split across round trips can see two draws.
   */
  async verticalState(): Promise<{
    rootTop: number,
    rootBottom: number,
    holderClientHeight: number,
    holderScrollHeight: number,
    holderScrollTop: number,
    headerTop: number,
    headerBottom: number,
    windowScrollY: number,
  }> {
    return this.page.evaluate(() => {
      const holder = document.querySelector('.ht_master > .wtHolder') as HTMLElement | null;
      const top = document.querySelector('.ht_clone_top') as HTMLElement | null;

      if (!holder || !top) {
        throw new Error('the grid is not rendered');
      }

      const rootBox = window.hot.rootElement.getBoundingClientRect();
      const topBox = top.getBoundingClientRect();

      return {
        rootTop: rootBox.top,
        rootBottom: rootBox.bottom,
        holderClientHeight: holder.clientHeight,
        holderScrollHeight: holder.scrollHeight,
        holderScrollTop: holder.scrollTop,
        headerTop: topBox.top,
        headerBottom: topBox.bottom,
        windowScrollY: window.scrollY,
      };
    });
  }

  /**
   * Waits for the frozen corner to render. The master never renders the
   * frozen columns, so cell (0,0) exists only in the corner clone.
   */
  async waitForRender(): Promise<void> {
    await expect(this.frozenCornerCell(0, 0)).toBeVisible();
  }

  /** A data cell in the MASTER table (frozen cells live only in the clones). */
  cell(row: number, col: number): Locator {
    return this.master.getByTestId(`cell-${row}-${col}`);
  }

  /** A frozen-row cell in the top clone. */
  topCloneCell(row: number, col: number): Locator {
    return this.topOverlay.getByTestId(`cell-${row}-${col}`);
  }

  /** A frozen-row cell in the bottom clone. */
  bottomCloneCell(row: number, col: number): Locator {
    return this.bottomOverlay.getByTestId(`cell-${row}-${col}`);
  }

  /** A frozen-column cell in the inline-start clone. */
  inlineStartCloneCell(row: number, col: number): Locator {
    return this.inlineStartOverlay.getByTestId(`cell-${row}-${col}`);
  }

  /** The visible instance of a cell inside the top/inline-start corner clone. */
  frozenCornerCell(row: number, col: number): Locator {
    return this.topCorner.getByTestId(`cell-${row}-${col}`);
  }

  /** Scrolls the master holder horizontally and waits two frames. */
  async scrollHolderBy(x: number): Promise<void> {
    await this.page.evaluate((dx) => {
      const holder = document.querySelector('.ht_master > .wtHolder');

      if (!holder) {
        throw new Error('holder is not rendered');
      }

      holder.scrollLeft += dx;

      return new Promise(resolve => {
        requestAnimationFrame(() => requestAnimationFrame(resolve));
      });
    }, x);
  }

  /**
   * Starts recording the wheel events the page sees, so a spec can tell whether the grid swallowed
   * one.
   *
   * The listener is on the WINDOW in the bubble phase, which is what makes `defaultPrevented`
   * meaningful: the grid's own handler sits on `.ht_master` and the clone holders, so it has already
   * run by the time this fires. A capture-phase listener runs first and always reports `false`.
   */
  async watchWheelEvents(): Promise<void> {
    await this.page.evaluate(() => {
      window.wheelLog = [];
      window.addEventListener('wheel', (event) => {
        window.wheelLog.push({
          deltaX: event.deltaX,
          deltaY: event.deltaY,
          defaultPrevented: event.defaultPrevented,
        });
      }, { passive: true });
    });
  }

  /** The wheel events recorded since `watchWheelEvents()`. */
  async wheelLog(): Promise<Array<{ deltaX: number, deltaY: number, defaultPrevented: boolean }>> {
    return this.page.evaluate(() => window.wheelLog);
  }

  /**
   * Sends a real wheel gesture over the middle of the grid and waits two frames.
   *
   * A trusted event, so the grid's `preventDefault()` really does suppress the browser's own scroll.
   * `deltaX` defaults to the small sideways drift a trackpad carries on an ordinary vertical swipe.
   */
  async wheelOverGrid(deltaY: number, deltaX = 2): Promise<void> {
    // The ROOT's box, not the `#grid` container's: the container is full page width while the root
    // carries the 500px `width`, so the container's centre is beside the grid, over the wrapper, and
    // the wheel listeners (on `.ht_master` and the clone holders) never see the event.
    const box = await this.rootBox();
    const viewport = this.page.viewportSize();
    // A grid with no `height` is far taller than the viewport, and once the page has scrolled its
    // box starts above it - so aim at the middle of the part that is on screen right now.
    const top = Math.max(box.y, 0);
    const bottom = viewport ? Math.min(box.y + box.height, viewport.height) : box.y + box.height;

    await this.page.mouse.move(box.x + (box.width / 2), (top + bottom) / 2);
    await this.page.mouse.wheel(deltaX, deltaY);
    await this.page.evaluate(() => new Promise(resolve => {
      requestAnimationFrame(() => requestAnimationFrame(resolve));
    }));
  }

  /** Scrolls the master holder to its horizontal end and waits two frames. */
  async scrollHolderToEnd(): Promise<void> {
    await this.page.evaluate(() => {
      const holder = document.querySelector('.ht_master > .wtHolder');

      if (!holder) {
        throw new Error('holder is not rendered');
      }

      holder.scrollLeft = holder.scrollWidth;

      return new Promise(resolve => {
        requestAnimationFrame(() => requestAnimationFrame(resolve));
      });
    });
  }

  /**
   * Turns the wheel over an element, the way a trackpad does. The deltas reach the grid's own wheel
   * listener (bound on the root and on every clone holder), which is what decides whether to
   * translate them itself or leave them to the browser.
   */
  async wheelOver(target: Locator, deltaX: number, deltaY: number): Promise<void> {
    await target.hover();
    await this.page.mouse.wheel(deltaX, deltaY);
  }

  /** Scrolls the window by a delta and waits two frames. */
  async scrollWindowBy(x: number, y: number): Promise<void> {
    await this.page.evaluate(([dx, dy]) => {
      window.scrollBy(dx, dy);

      return new Promise(resolve => {
        requestAnimationFrame(() => requestAnimationFrame(resolve));
      });
    }, [x, y]);
  }

  /** Holder and document scroll extents, to tell which one scrolls each axis. */
  async scrollExtents(): Promise<{
    holderScrollWidth: number,
    holderClientWidth: number,
    holderScrollLeft: number,
    documentScrollWidth: number,
    documentClientWidth: number,
    windowScrollX: number,
    windowScrollY: number,
  }> {
    return this.page.evaluate(() => {
      const holder = document.querySelector('.ht_master > .wtHolder');

      if (!holder) {
        throw new Error('holder is not rendered');
      }

      return {
        holderScrollWidth: holder.scrollWidth,
        holderClientWidth: holder.clientWidth,
        holderScrollLeft: holder.scrollLeft,
        documentScrollWidth: document.documentElement.scrollWidth,
        documentClientWidth: document.documentElement.clientWidth,
        windowScrollX: window.scrollX,
        windowScrollY: window.scrollY,
      };
    });
  }

  /** Applies settings to the live grid through `updateSettings()` and waits for the render. */
  async updateSettings(settings: Record<string, unknown>): Promise<void> {
    await this.page.evaluate((s) => {
      window.hot.updateSettings(s);

      return new Promise(resolve => {
        requestAnimationFrame(() => requestAnimationFrame(resolve));
      });
    }, settings);
    await this.waitForRender();
  }

  /**
   * The grid root's inline overflow longhands and class list. The root is the `<div>` core builds
   * inside the container (`hot.rootElement`), not the `#grid` container itself.
   */
  async rootState(): Promise<{ overflow: string, overflowX: string, classes: string[] }> {
    return this.page.evaluate(() => {
      const root = window.hot.rootElement;

      return {
        overflow: root.style.overflow,
        overflowX: root.style.overflowX,
        classes: Array.from(root.classList),
      };
    });
  }

  /** Bounding box of the grid root (`hot.rootElement`), which carries the `width`. */
  async rootBox(): Promise<{ x: number, y: number, width: number, height: number }> {
    return this.page.evaluate(() => {
      const { x, y, width, height } = window.hot.rootElement.getBoundingClientRect();

      return { x, y, width, height };
    });
  }

  /** The engine's own answer to which element owns each axis. */
  async axisOwners(): Promise<{ verticalByWindow: boolean, horizontalByWindow: boolean }> {
    return this.page.evaluate(() => ({
      verticalByWindow: window.hot.view.isVerticallyScrollableByWindow(),
      horizontalByWindow: window.hot.view.isHorizontallyScrollableByWindow(),
    }));
  }

  /** How many rows and columns the master rendered (virtualization probe). */
  async renderedCounts(): Promise<{ rows: number, columns: number }> {
    return this.page.evaluate(() => ({
      rows: document.querySelectorAll('.ht_master tbody tr').length,
      columns: document.querySelectorAll('.ht_master tbody tr:first-child td').length,
    }));
  }

  /**
   * The column indexes the master currently renders, in DOM order. Each theme
   * sizes the columns differently, so the same scroll offset puts a different
   * range in the viewport — a spec reads its probe column from here instead of
   * hardcoding an index that only exists on one theme.
   */
  async renderedColumns(): Promise<number[]> {
    return this.page.evaluate(() => Array
      .from(document.querySelectorAll('.ht_master tbody tr:first-child td[data-testid]'))
      .map(td => Number(td.getAttribute('data-testid')?.split('-').pop())));
  }

  /**
   * How far the engine's `getRelativeCellPosition()` for a frozen-column cell sits from where that
   * cell actually is, relative to the grid root. Both numbers are 0 when the two agree. The probe
   * row is read from what the inline-start clone renders right now, so it survives the window
   * scroll that virtualizes the rows away.
   */
  async frozenCellPositionError(): Promise<{ start: number, top: number }> {
    return this.page.evaluate(() => {
      const wt = (window as unknown as {
        hot: { view: { _wt: {
          wtTable: { wtRootElement: HTMLElement },
          wtOverlays: { inlineStartOverlay: {
            clone: { wtTable: {
              getCell(coords: { row: number, col: number }): HTMLElement | number,
              getFirstRenderedRow(): number,
            } },
            getRelativeCellPosition(
              element: HTMLElement, row: number, column: number): { start: number, top: number },
          } },
        } } },
      }).hot.view._wt;
      const overlay = wt.wtOverlays.inlineStartOverlay;
      const row = overlay.clone.wtTable.getFirstRenderedRow() + 3;
      const cell = overlay.clone.wtTable.getCell({ row, col: 0 });

      if (!(cell instanceof HTMLElement)) {
        throw new Error(`row ${row} is not rendered in the inline-start clone`);
      }

      const reported = overlay.getRelativeCellPosition(cell, row, 0);
      const cellBox = cell.getBoundingClientRect();
      const rootBox = wt.wtTable.wtRootElement.getBoundingClientRect();

      return {
        start: reported.start - (cellBox.left - rootBox.left),
        top: reported.top - (cellBox.top - rootBox.top),
      };
    });
  }

  /**
   * Puts the page at `end` (the frozen bottom rows come to rest on the holder's bottom edge, where the
   * holder's horizontal scrollbar is painted) or mid-page (they float over live cells), scrolls the
   * holder horizontally so a floating horizontal scrollbar is on screen, waits for that scroll to be
   * PROCESSED, and snapshots the bottom edge — all inside one page call, because the band closes on
   * its own a second after the scroll and separate round-trips would race it. `coversBottomEdge` is
   * the engine's own answer per overlay, `clips` the computed `clip-path` it wrote; `gutterY` tells
   * a classic scrollbar (space-taking) from a floating one.
   */
  async bottomEdgeState(pagePosition: 'end' | 'middle'): Promise<{
    gutterY: number,
    windowAtEnd: boolean,
    coversBottomEdge: { bottomRows: boolean, corner: boolean, frozenColumns: boolean },
    clips: { bottomRows: string, corner: string },
    bands: number,
  }> {
    return this.page.evaluate((position) => new Promise((resolve) => {
      const wt = (window as unknown as { hot: { view: { _wt: { wtOverlays: {
        bottomOverlay: { coversScrollbarEdge(edge: 'bottom'): boolean },
        bottomInlineStartCornerOverlay: { coversScrollbarEdge(edge: 'bottom'): boolean },
        inlineStartOverlay: { coversScrollbarEdge(edge: 'bottom'): boolean },
      } } } } }).hot.view._wt;
      const holder = document.querySelector('.ht_master > .wtHolder') as HTMLElement;
      const clip = (selector: string) => getComputedStyle(document.querySelector(selector)!).clipPath;
      const twoFrames = (fn: () => void) => requestAnimationFrame(() => requestAnimationFrame(fn));

      window.scrollTo(0, position === 'end' ? document.documentElement.scrollHeight : 800);

      twoFrames(() => {
        holder.addEventListener('scroll', () => twoFrames(() => resolve({
          gutterY: holder.offsetHeight - holder.clientHeight,
          windowAtEnd: Math.round(window.scrollY + window.innerHeight) >= document.documentElement.scrollHeight - 1,
          coversBottomEdge: {
            bottomRows: wt.wtOverlays.bottomOverlay.coversScrollbarEdge('bottom'),
            corner: wt.wtOverlays.bottomInlineStartCornerOverlay.coversScrollbarEdge('bottom'),
            frozenColumns: wt.wtOverlays.inlineStartOverlay.coversScrollbarEdge('bottom'),
          },
          clips: { bottomRows: clip('.ht_clone_bottom'), corner: clip('.ht_clone_bottom_inline_start_corner') },
          bands: document.querySelectorAll('.htScrollbarClearanceFiller').length,
        })), { once: true });
        holder.scrollLeft += 160;
      });
    }), pagePosition);
  }

  /**
   * The holder's own inline sizing, plus the column band the master renders. Split mode pins the
   * holder to its owner's box in pixels; window mode must leave both to the DOM, or a grid that
   * left split mode stays boxed at the size it had there.
   */
  async holderSizing(): Promise<{ width: string, height: string, firstColumn: number }> {
    return this.page.evaluate(() => {
      const holder = document.querySelector('.ht_master > .wtHolder') as HTMLElement | null;
      const firstCell = document.querySelector('.ht_master tbody tr:first-child td[data-testid]');

      if (!holder || !firstCell) {
        throw new Error('the master is not rendered');
      }

      return {
        width: holder.style.width,
        height: holder.style.height,
        firstColumn: Number(firstCell.getAttribute('data-testid')?.split('-').pop()),
      };
    });
  }

  /** The count of `afterScrollVertically` calls since the last rebuild. */
  async verticalScrollCount(): Promise<number> {
    return this.page.evaluate(() => window.verticalScrollCount);
  }

  /** Bounding box of a locator, throwing when it is not rendered. */
  async box(locator: Locator): Promise<{ x: number, y: number, width: number, height: number }> {
    const b = await locator.boundingBox();

    if (!b) {
      throw new Error('element is not rendered');
    }

    return b;
  }
}
