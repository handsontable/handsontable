import { type Page, type Locator, expect } from '@playwright/test';

/**
 * A serializable border-side style, as configured in `customBorders`.
 */
export interface BorderSideStyle {
  width?: number;
  color?: string;
  hide?: boolean;
}

/**
 * Page Object for the CustomBorders lab fixture.
 *
 * Unlike the static demo fixture, the lab page exposes `window.createHot(settings)` so every
 * test builds the exact grid it needs (settings arrive JSON-serialized). Border-DOM geometry
 * helpers live in the fixture (`window.borderUtils`) — a single definition shared by every
 * geometry assertion — and this object wraps them as intent-level queries. Waits are
 * condition-based, never fixed timeouts.
 */
export class CustomBordersLabPage {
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
   * Navigate to the lab fixture (no grid exists until `createGrid` is called). The theme and
   * bundle travel as query params so the fixture loads the matching stylesheet and Handsontable
   * build — miss either and the leg silently tests something other than what its name says.
   */
  async goto(scheme: 'light' | 'dark' = 'light'): Promise<void> {
    await this.page.goto(
      `/tests/fixtures/demo/custom-borders-lab.html?theme=${this.theme}&bundle=${this.bundle}&scheme=${scheme}`);
    await expect(this.grid).toBeAttached();
  }

  /**
   * Create the grid under test. Returns the size of the plugin's border model captured
   * synchronously at init — the only race-free way to observe the progressive path's
   * "deferred at init" state before the first background batch lands.
   */
  async createGrid(settings: Record<string, unknown>): Promise<number> {
    const modelSizeAtInit = await this.page.evaluate(
      s => (window as any).createHot(s), settings);

    await expect(this.cellInMaster(0, 0)).toBeVisible();

    return modelSizeAtInit;
  }

  /** A data cell in the master overlay (frozen clones duplicate test ids). */
  cellInMaster(row: number, col: number): Locator {
    return this.page.locator('.ht_master').getByTestId(`cell-${row}-${col}`);
  }

  /**
   * Run `alter`. It renders synchronously before returning, so the DOM is already settled when
   * this resolves — callers may read it directly without retrying.
   */
  async alter(action: string, index: number, amount = 1): Promise<void> {
    await this.page.evaluate(
      ([a, i, n]) => (window as any).hot.alter(a, i, n), [action, index, amount] as const);
  }

  /**
   * The column-header labels as painted in the master overlay's DOM. Compared against
   * `apiColumnHeaders()` this reveals a header row the renderer left stale — the labels the user
   * clicks on would then belong to a different column than the one the click selects.
   */
  async renderedColumnHeaders(): Promise<string[]> {
    return this.page.locator('.ht_master thead tr:last-child th')
      .allTextContents()
      .then(labels => labels.map(label => label.trim()));
  }

  /** The column-header labels Handsontable reports through its API. */
  async apiColumnHeaders(): Promise<string[]> {
    return this.page.evaluate(() => (window as any).hot.getColHeader().map(String));
  }

  /** The plugin's border model, reduced to its coordinates. */
  async borderCoords(): Promise<Array<{ row: number, col: number }>> {
    return this.page.evaluate(() => (window as any).hot.getPlugin('customBorders').getBorders()
      .map((border: any) => ({ row: border.row, col: border.col })));
  }

  /** The `borders` cell meta of a cell, or `null` when the cell carries none. */
  async cellBorders(row: number, col: number): Promise<Record<string, BorderSideStyle> | null> {
    return this.page.evaluate(
      ([r, c]) => (window as any).hot.getCellMeta(r, c).borders ?? null, [row, col] as const);
  }

  /** The cell's data value — for data-anchored assertions under trimming/moving. */
  async dataAtCell(row: number, col: number): Promise<string> {
    return this.page.evaluate(([r, c]) => (window as any).hot.getDataAtCell(r, c), [row, col] as const);
  }

  /** Number of custom-border divs in the DOM (visible or not). */
  async countCustomBorders(): Promise<number> {
    return this.page.evaluate(() => (window as any).borderUtils.countCustomBorders());
  }

  /** Number of visible custom-border divs in the DOM. */
  async countVisibleCustomBorders(): Promise<number> {
    return this.page.evaluate(() => (window as any).borderUtils.countVisibleCustomBorders());
  }

  /** Background colors of all visible custom-border edges. */
  async visibleBorderColors(): Promise<string[]> {
    return this.page.evaluate(() => (window as any).borderUtils.visibleBorderColors());
  }

  /**
   * Y position of the horizontal border edge of `color` crossing the cell, nearest to the
   * cell's `anchor` edge.
   */
  async horizontalEdgeTop(row: number, col: number, color: string, anchor: 'top' | 'bottom'): Promise<number> {
    return this.page.evaluate(
      ([r, c, col_, a]) => (window as any).borderUtils.horizontalEdgeTop(r, c, col_, a),
      [row, col, color, anchor] as const);
  }

  /** Inline z-index of the first visible border edge of `color`. */
  async zIndexOfColor(color: string): Promise<number> {
    return this.page.evaluate(c => (window as any).borderUtils.zIndexOfColor(c), color);
  }

  /**
   * Painted box size of the first custom-border edge of `color`, including a 0-size edge.
   * Hidden sides (`display: none`) have no client rects and are skipped.
   */
  async edgeBoxSize(color: string): Promise<{ width: number, height: number } | null> {
    return this.page.evaluate(c => (window as any).borderUtils.edgeBoxSize(c), color);
  }

  /** Right-most outer edge of `color` border edges touching the cell's box. */
  async outerRightNear(row: number, col: number, color: string, wantHorizontal: boolean): Promise<number> {
    return this.page.evaluate(
      ([r, c, col_, h]) => (window as any).borderUtils.outerRightNear(r, c, col_, h),
      [row, col, color, wantHorizontal] as const);
  }

  /** Left-most outer edge of `color` border edges touching the cell's box (RTL mirror). */
  async outerLeftNear(row: number, col: number, color: string, wantHorizontal: boolean): Promise<number> {
    return this.page.evaluate(
      ([r, c, col_, h]) => (window as any).borderUtils.outerLeftNear(r, c, col_, h),
      [row, col, color, wantHorizontal] as const);
  }

  /** Right-most outer edge of the horizontal `color` edge along the cell's bottom. */
  async bottomEdgeOuterRight(row: number, col: number, color: string): Promise<number> {
    return this.page.evaluate(
      ([r, c, col_]) => (window as any).borderUtils.bottomEdgeOuterRight(r, c, col_),
      [row, col, color] as const);
  }

  /** Left-most outer edge of the horizontal `color` edge along the cell's bottom (RTL mirror). */
  async bottomEdgeOuterLeft(row: number, col: number, color: string): Promise<number> {
    return this.page.evaluate(
      ([r, c, col_]) => (window as any).borderUtils.bottomEdgeOuterLeft(r, c, col_),
      [row, col, color] as const);
  }

  /** Number of custom-border divs materialized inside the given overlay root. */
  async countCustomBordersIn(overlaySelector: string): Promise<number> {
    return this.page.evaluate(
      s => (window as any).borderUtils.countCustomBordersIn(s), overlaySelector);
  }

  /**
   * Scroll the master holder to the right in `steps` equal steps, one animation frame apart, and
   * report how many forced layouts the browser ran (Chromium `Performance.getMetrics`
   * `LayoutCount`) and how many view renders the steps caused. A warm-up pass runs first so the
   * measured pass starts from a settled grid.
   */
  async measureHorizontalScrollLayouts(steps: number): Promise<{ layouts: number, renders: number }> {
    const cdp = await this.page.context().newCDPSession(this.page);

    await cdp.send('Performance.enable');

    const readLayoutCount = async() => {
      const { metrics } = await cdp.send('Performance.getMetrics');

      return metrics.find(metric => metric.name === 'LayoutCount')!.value;
    };
    const scrollPass = () => this.page.evaluate(async(stepCount) => {
      const hot = (window as any).hot;
      const holder = document.querySelector('.ht_master > .wtHolder') as HTMLElement;
      const stepSize = (holder.scrollWidth - holder.clientWidth) / stepCount;
      let renders = 0;
      const onRender = () => {
        renders += 1;
      };

      hot.addHook('afterViewRender', onRender);
      holder.scrollLeft = 0;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      renders = 0;

      for (let i = 1; i <= stepCount; i++) {
        holder.scrollLeft = stepSize * i;
        await new Promise(resolve => requestAnimationFrame(resolve));
      }

      hot.removeHook('afterViewRender', onRender);

      return renders;
    }, steps);

    try {
      await scrollPass();

      const before = await readLayoutCount();
      const renders = await scrollPass();
      const after = await readLayoutCount();

      return { layouts: after - before, renders };
    } finally {
      await cdp.detach();
    }
  }

  /**
   * Run `Border#measure()` on every selection layer the grid draws (focus, area, custom borders)
   * and report, per layer, whether it measured something and how many DOM mutations it caused.
   * Walkontable's measure pass must write nothing: one write between two geometry reads brings
   * back a forced layout per border.
   */
  async measureBordersAndCountWrites(): Promise<Array<{ measured: boolean, mutations: number }>> {
    return this.page.evaluate(() => {
      const hot = (window as any).hot;
      const manager = hot.view._wt.selectionManager;
      const { highlight } = hot.selection;
      const selections = [highlight.getFocus(), ...highlight.areas.values(), ...highlight.customSelections];
      const observer = new MutationObserver(() => {});

      observer.observe(document.body, { attributes: true, childList: true, subtree: true, characterData: true });
      observer.takeRecords();

      const results = [];

      for (const selection of selections) {
        for (const border of manager.getBorderInstances(selection)) {
          const measurement = border.measure(selection.getCorners());

          results.push({ measured: measurement !== null, mutations: observer.takeRecords().length });
        }
      }

      observer.disconnect();

      return results;
    });
  }

  /** The bounding box of a master-overlay cell. */
  async cellRect(row: number, col: number): Promise<{ top: number, right: number, bottom: number, left: number }> {
    return this.page.evaluate(([r, c]) => {
      const rect = (window as any).hot.getCell(r, c).getBoundingClientRect();

      return { top: rect.top, right: rect.right, bottom: rect.bottom, left: rect.left };
    }, [row, col] as const);
  }

  /**
   * How many pixels of `color` are on screen in an 8px strip across a cell's `start` (inline-start) or
   * `top` boundary, read from a screenshot of the topmost copy of the cell. A hit test cannot tell: the
   * inline-start clone's holder answers `elementFromPoint` over the cell it covers, and a border's
   * element is in the DOM whether or not it is painted. A 1px edge counts 1 and a 3px edge 3, so an edge
   * the freeze line's overlay covers part of reads short, and one that is not drawn reads 0.
   */
  async edgePixelCount(
    row: number, col: number, edge: 'start' | 'top', color: string, isRtl = false,
  ): Promise<number> {
    const cell = await this.page.evaluate(([r, c]) => {
      const rect = (window as any).hot.getCell(r, c, true).getBoundingClientRect();

      return { left: rect.left, right: rect.right, top: rect.top, middleX: rect.left + rect.width / 2, middleY: rect.top + rect.height / 2 };
    }, [row, col] as const);
    const isStart = edge === 'start';
    const boundary = Math.round(isStart ? (isRtl ? cell.right : cell.left) : cell.top);
    const clip = isStart ?
      { x: boundary - 4, y: Math.floor(cell.middleY), width: 8, height: 1 } :
      { x: Math.floor(cell.middleX), y: boundary - 4, width: 1, height: 8 };

    return this.#countColorPixels(clip, color);
  }

  /**
   * Where the pixels of `color` lie across a cell's `start` or `top` boundary, read from the same 8px strip as
   * {@link CustomBordersLabPage#edgePixelCount}: each pixel's offset from the boundary, in screen order (0 is the
   * cell's first pixel, -1 the one before it). A count cannot tell an edge from the same edge moved, because the
   * strip holds it either way; the offsets can.
   */
  async edgePixelOffsets(
    row: number, col: number, edge: 'start' | 'top', color: string, isRtl = false,
  ): Promise<number[]> {
    const cell = await this.page.evaluate(([r, c]) => {
      const rect = (window as any).hot.getCell(r, c, true).getBoundingClientRect();

      return { left: rect.left, right: rect.right, top: rect.top, middleX: rect.left + rect.width / 2, middleY: rect.top + rect.height / 2 };
    }, [row, col] as const);
    const isStart = edge === 'start';
    const boundary = Math.round(isStart ? (isRtl ? cell.right : cell.left) : cell.top);
    const clip = isStart ?
      { x: boundary - 4, y: Math.floor(cell.middleY), width: 8, height: 1 } :
      { x: Math.floor(cell.middleX), y: boundary - 4, width: 1, height: 8 };

    return (await this.#colorPixelIndexes(clip, color)).map(index => index - 4);
  }

  /**
   * How many pixels of `color` a custom edge of the cell at `row`, `col` shows before a freeze line: its
   * bottom edge before the `fixedRowsBottom` line, or its inline-end edge before the `fixedColumnsEnd` line.
   * Read from a 12px strip across the line, centered on the frozen clone's first pixel, at the middle of the
   * topmost copy of the cell. The clone covers everything past its first pixel, so an edge that runs under
   * it reads short and one that is not drawn reads 0.
   */
  async freezeLineEdgePixelCount(
    row: number, col: number, line: 'bottom' | 'end', color: string, isRtl = false,
  ): Promise<number> {
    const { x, y } = await this.page.evaluate(([r, c, l, rtl]) => {
      const hot = (window as any).hot;
      const cell = hot.getCell(r, c, true).getBoundingClientRect();
      const clone = hot.rootElement.querySelector(l === 'bottom' ? '.ht_clone_bottom .wtHolder' : '.ht_clone_inline_end .wtHolder')
        .getBoundingClientRect();

      if (l === 'bottom') {
        return { x: Math.floor(cell.left + (cell.width / 2)), y: Math.round(clone.top) };
      }

      // The clone's first pixel column: its left one in LTR, its right one in RTL.
      return { x: Math.round(rtl ? clone.right - 1 : clone.left), y: Math.floor(cell.top + (cell.height / 2)) };
    }, [row, col, line, isRtl] as const);
    const clip = line === 'bottom' ?
      { x, y: y - 6, width: 1, height: 12 } :
      { x: x - 6, y, width: 12, height: 1 };

    return this.#countColorPixels(clip, color);
  }

  /**
   * Whether the pixel right before a freeze line, next to the cell at `row`, `col`, is `color`: the pixel above the
   * `fixedRowsBottom` line or the one before the `fixedColumnsEnd` line. A custom edge on the line that ends there
   * touches the line; one moved further off it leaves that pixel to the cell.
   */
  async freezeLineEdgeTouchesLine(
    row: number, col: number, line: 'bottom' | 'end', color: string, isRtl = false,
  ): Promise<boolean> {
    const { x, y } = await this.page.evaluate(([r, c, l, rtl]) => {
      const hot = (window as any).hot;
      const cell = hot.getCell(r, c, true).getBoundingClientRect();
      const clone = hot.rootElement.querySelector(l === 'bottom' ? '.ht_clone_bottom .wtHolder' : '.ht_clone_inline_end .wtHolder')
        .getBoundingClientRect();

      if (l === 'bottom') {
        return { x: Math.floor(cell.left + (cell.width / 2)), y: Math.round(clone.top) - 1 };
      }

      return { x: rtl ? Math.round(clone.right) : Math.round(clone.left) - 1, y: Math.floor(cell.top + (cell.height / 2)) };
    }, [row, col, line, isRtl] as const);

    return (await this.#countColorPixels({ x, y, width: 1, height: 1 }, color)) === 1;
  }

  /**
   * How many pixels of `color` a custom edge that crosses a freeze line shows next to it: the start edge of the
   * cell at `row`, `col` across the `fixedRowsBottom` line, or its top edge across the `fixedColumnsEnd` line.
   * Read from a 12px strip centered on the frozen clone's first pixel, at the cell's start or top gridline, so an
   * edge that runs on unbroken across the line reads 12 and one that stops short of the clone reads less.
   */
  async freezeLineCrossingEdgePixelCount(
    row: number, col: number, line: 'top' | 'bottom' | 'start' | 'end', color: string, isRtl = false,
  ): Promise<number> {
    const { x, y } = await this.page.evaluate(([r, c, l, rtl]) => {
      const hot = (window as any).hot;
      const cell = hot.getCell(r, c, true).getBoundingClientRect();
      const selectors: Record<string, string> = {
        top: '.ht_clone_top .htCore',
        bottom: '.ht_clone_bottom .wtHolder',
        start: '.ht_clone_inline_start .htCore',
        end: '.ht_clone_inline_end .wtHolder',
      };
      const clone = hot.rootElement.querySelector(selectors[l]).getBoundingClientRect();
      const cellStartX = Math.round(rtl ? cell.right - 1 : cell.left);

      // The line's pixel: the first one of a bottom or end clone, the last one of a top or start clone's table.
      if (l === 'bottom') {
        return { x: cellStartX, y: Math.round(clone.top) };
      }

      if (l === 'top') {
        return { x: cellStartX, y: Math.round(clone.bottom) - 1 };
      }

      if (l === 'start') {
        return { x: Math.round(rtl ? clone.left : clone.right - 1), y: Math.round(cell.top) };
      }

      return { x: Math.round(rtl ? clone.right - 1 : clone.left), y: Math.round(cell.top) };
    }, [row, col, line, isRtl] as const);
    const clip = line === 'top' || line === 'bottom' ?
      { x, y: y - 6, width: 1, height: 12 } :
      { x: x - 6, y, width: 12, height: 1 };

    return this.#countColorPixels(clip, color);
  }

  /**
   * Counts the pixels of `color` in a screenshot of `clip`.
   */
  async #countColorPixels(
    clip: { x: number, y: number, width: number, height: number }, color: string,
  ): Promise<number> {
    return (await this.#colorPixelIndexes(clip, color)).length;
  }

  /**
   * The indexes, in reading order, of the pixels of `color` in a screenshot of `clip`.
   */
  async #colorPixelIndexes(
    clip: { x: number, y: number, width: number, height: number }, color: string,
  ): Promise<number[]> {
    const shot = await this.page.screenshot({ clip, scale: 'css' });

    return this.page.evaluate(async([base64, wanted]) => {
      const image = new Image();

      image.src = `data:image/png;base64,${base64}`;
      await image.decode();

      const canvas = document.createElement('canvas');

      canvas.width = image.width;
      canvas.height = image.height;

      const context = canvas.getContext('2d')!;

      context.drawImage(image, 0, 0);

      const { data } = context.getImageData(0, 0, image.width, image.height);
      const indexes: number[] = [];

      for (let i = 0; i < data.length; i += 4) {
        if (`rgb(${data[i]}, ${data[i + 1]}, ${data[i + 2]})` === wanted) {
          indexes.push(i / 4);
        }
      }

      return indexes;
    }, [shot.toString('base64'), color] as const);
  }

  /** How many times `afterCustomBordersUpdate` has fired since the grid was created. */
  async bordersUpdateCount(): Promise<number> {
    return this.page.evaluate(() => (window as any).bordersUpdateCount);
  }

  /**
   * Dropdown-menu (`changeType`) buttons rendered in the given clone-top header row (1-based).
   * With nested headers only the bottom-most row may carry them.
   */
  headerDropdownButtons(headerRowIndex: number): Locator {
    return this.page.locator(`.ht_clone_top thead tr:nth-child(${headerRowIndex}) button.changeType`);
  }

  /**
   * Add one border side to a cell through the context menu's Borders submenu (`Top`, `Bottom`,
   * `Left`, or `Right`), then deselect so the built-in selection borders cannot mask the result.
   */
  async addBorderViaContextMenu(row: number, col: number, side: 'Top' | 'Bottom' | 'Left' | 'Right'): Promise<void> {
    await this.#pickBordersSubmenuItem(row, col, side);
  }

  /**
   * The painted (computed) background colors of all visible custom-border edges. Unlike
   * `visibleBorderColors()`, which reads the inline value, this resolves CSS variables and
   * `light-dark()` to the color the user sees.
   */
  async visibleBorderComputedColors(): Promise<string[]> {
    return this.page.evaluate(() => (window as any).borderUtils.visibleBorderComputedColors());
  }

  /**
   * The computed background color of a cell.
   */
  async cellBackgroundColor(row: number, col: number): Promise<string> {
    return this.cellInMaster(row, col).evaluate(td => getComputedStyle(td).backgroundColor);
  }

  /**
   * Remove the border of a cell through the real context menu ("Borders" → "Remove
   * border(s)") — the user path that regressed with orphaned border ids.
   */
  async removeBorderViaContextMenu(row: number, col: number): Promise<void> {
    await this.#pickBordersSubmenuItem(row, col, 'Remove border(s)');
  }

  /**
   * Right-click a cell, open the context menu's Borders submenu, and click `label` in it. Then
   * deselect so the built-in selection borders cannot mask the caller's border assertions.
   */
  async #pickBordersSubmenuItem(row: number, col: number, label: string): Promise<void> {
    await this.cellInMaster(row, col).click({ button: 'right' });

    const menu = this.page.locator('.htContextMenu:visible').last();

    await menu.getByText('Borders', { exact: true }).hover();
    await this.page.locator('.htContextMenuSub_Borders').getByText(label, { exact: true }).click();
    await this.page.evaluate(() => (window as any).hot.deselectCell());
  }
}
