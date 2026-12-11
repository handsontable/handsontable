import { type Page, type Locator, type CDPSession, expect } from '@playwright/test';

/**
 * Page Object for the mobile selection handles fixture (DEV-2165).
 *
 * The spec using this page object must run with touch + mobile user agent
 * emulation (`test.use({ hasTouch: true, ... })`) — Handsontable decides
 * whether to create the selection handles from `isMobileOrIpadOS()` at grid
 * construction time. iPadOS 13+ needs a Macintosh Safari UA plus an init
 * script that sets `navigator.platform` to `MacIntel` and `maxTouchPoints`
 * to 5 before the grid script loads (see `e2e/ipad-selection-handles.spec.ts`).
 */
/**
 * The overlay root classes a handle can sit in, corners first, so the most specific one is found.
 */
const OVERLAY_NAMES = [
  'ht_clone_top_inline_start_corner', 'ht_clone_bottom_inline_start_corner',
  'ht_clone_top_inline_end_corner', 'ht_clone_bottom_inline_end_corner',
  'ht_clone_inline_start', 'ht_clone_inline_end', 'ht_clone_top', 'ht_clone_bottom', 'ht_master',
];

export class MobileHandlesPage {
  readonly page: Page;
  readonly theme: string;
  readonly bundle: string;
  readonly grid: Locator;
  #cdp: CDPSession | null = null;

  constructor(page: Page, theme = 'main', bundle = 'umd') {
    this.page = page;
    this.theme = theme;
    this.bundle = bundle;
    this.grid = page.getByTestId('grid');
  }

  /**
   * Navigate to the fixture and wait for the grid to render. Frozen panes are off by default, and
   * headers are on, which is the configuration most grids run with.
   */
  async goto({
    direction = 'ltr', frozen = false, frozenBottom = false, frozenEnd = false, headers = true, rows = 'short',
    cols = 'short', rowHeaders, overscan = 'default',
  }: {
    direction?: 'ltr' | 'rtl';
    frozen?: boolean;
    frozenBottom?: boolean;
    frozenEnd?: boolean;
    headers?: boolean;
    rows?: 'short' | 'tall';
    cols?: 'short' | 'wide';
    rowHeaders?: boolean;
    overscan?: 'default' | 'none';
  } = {}): Promise<void> {
    const query = new URLSearchParams({
      theme: this.theme,
      bundle: this.bundle,
      direction,
      frozen: frozen ? '1' : '0',
      frozenBottom: frozenBottom ? '2' : '0',
      frozenEnd: frozenEnd ? '2' : '0',
      headers: headers ? 'on' : 'off',
      rows,
      cols,
      overscan,
    });

    // Without a value the row headers follow `headers`.
    if (rowHeaders !== undefined) {
      query.set('rowHeaders', rowHeaders ? 'on' : 'off');
    }

    await this.page.goto(`/tests/fixtures/demo/mobile-handles.html?${query}`);
    await expect(this.cell(1, 1)).toBeVisible();
  }

  /**
   * A single data cell, by visual row/column, via its stable test id.
   */
  cell(row: number, col: number): Locator {
    return this.page.locator('.ht_master').getByTestId(`cell-${row}-${col}`);
  }

  /**
   * Tap a cell to select it with a touch gesture.
   */
  async tapCell(row: number, col: number): Promise<void> {
    await this.cell(row, col).tap();
  }

  /**
   * Extends the current selection while preserving its top-left corner.
   */
  async selectRange(fromRow: number, fromCol: number, toRow: number, toCol: number): Promise<void> {
    await this.page.evaluate(
      range => window.hot.selectCell(range.fromRow, range.fromCol, range.toRow, range.toCol),
      { fromRow, fromCol, toRow, toCol }
    );
  }

  /**
   * The top-left mobile selection handle of the focus selection, scoped to
   * the master overlay.
   */
  topHandle(overlay = 'ht_master'): Locator {
    return this.page.locator(`.${overlay} .htBorders .topSelectionHandle:visible`).first();
  }

  /**
   * The bottom-right mobile selection handle of the focus selection, scoped
   * to the master overlay.
   */
  bottomHandle(): Locator {
    return this.page.locator('.ht_master .htBorders .bottomSelectionHandle:visible').first();
  }

  /**
   * The fill-handle square on the selection's bottom-end corner. On mobile and
   * iPadOS this element exists but stays hidden; on desktop it is the visible
   * autocomplete handle.
   */
  fillHandle(): Locator {
    return this.page.locator('.ht_master .htBorders .wtBorder.corner').first();
  }

  /**
   * The hit area of the bottom-right mobile selection handle — the element a
   * finger grabs. It is larger than the painted handle. A frozen pane's cell has
   * its handles drawn by that pane's overlay clone, so pass the clone's class there.
   */
  bottomHitArea(overlay = 'ht_master'): Locator {
    return this.page.locator(`.${overlay} .htBorders .bottomSelectionHandle-HitArea:visible`).first();
  }

  /**
   * The hit area of the top-left mobile selection handle, scoped to the master overlay.
   */
  topHitArea(): Locator {
    return this.page.locator('.ht_master .htBorders .topSelectionHandle-HitArea:visible').first();
  }

  /**
   * The root while a tap on a handle waits for the tap that picks where the corner goes.
   */
  pickingRoot(): Locator {
    return this.page.locator('[class*="ht__picking-selection--"]');
  }

  /**
   * The polite live region the announcements go to.
   */
  politeAnnouncer(): Locator {
    return this.page.locator('[role="status"][aria-live="polite"]');
  }

  /**
   * Assert both mobile selection handles are attached and visible with a
   * non-zero rendered size.
   */
  async expectHandlesVisible(): Promise<void> {
    await expect(this.topHandle()).toBeVisible();
    await expect(this.bottomHandle()).toBeVisible();

    for (const handle of [this.topHandle(), this.bottomHandle()]) {
      const box = await handle.boundingBox();

      expect(box).not.toBeNull();
      expect(box!.width).toBeGreaterThan(0);
      expect(box!.height).toBeGreaterThan(0);
    }
  }

  /**
   * Returns whether the top handle owns the pixels at the center of its visible marker.
   */
  async isTopHandleHitAreaAtHandleCenter(overlay = 'ht_master'): Promise<boolean> {
    return this.topHandle(overlay).evaluate((handle) => {
      const { left, top, width, height } = handle.getBoundingClientRect();
      const element = document.elementFromPoint(left + (width / 2), top + (height / 2));

      return element?.closest('.topSelectionHandle-HitArea') !== null;
    });
  }

  /**
   * Where the bottom handle and a cell end against the top edge of the frozen bottom rows, in one read:
   * `cellEnd` is the cell's bottom edge minus that edge (`1` for a row lined up with the bottom rows, whose
   * border lies under their first pixel row), `handleEnd` the same for the bottom handle's box.
   *
   * @param {number} row The visual row of the cell.
   * @param {number} col The visual column of the cell.
   */
  async bottomHandleAgainstBottomRows(row: number, col: number): Promise<{ cellEnd: number; handleEnd: number }> {
    const handle = await this.bottomHandle().boundingBox();

    if (!handle) {
      throw new Error('The bottom handle is not rendered.');
    }

    return this.page.evaluate(({ r, c, handleBottom }) => {
      const band = document.querySelector('.ht_clone_bottom tbody tr:first-child > td');

      if (!band) {
        throw new Error('No frozen bottom row is rendered.');
      }

      const edge = band.getBoundingClientRect().top;

      return {
        cellEnd: Math.round(window.hot.getCell(r, c)!.getBoundingClientRect().bottom - edge),
        handleEnd: Math.round(handleBottom - edge),
      };
    }, { r: row, c: col, handleBottom: handle.y + handle.height });
  }

  /**
   * Returns whether the bottom handle owns the pixels at the center of its visible marker.
   */
  async isBottomHandleHitAreaAtHandleCenter(): Promise<boolean> {
    return this.bottomHandle().evaluate((handle) => {
      const { left, top, width, height } = handle.getBoundingClientRect();
      const element = document.elementFromPoint(left + (width / 2), top + (height / 2));

      return element?.closest('.bottomSelectionHandle-HitArea') !== null;
    });
  }

  /**
   * Returns whether the top handle hangs off the cell's outer corner (LTR), which is where it
   * belongs whenever no overlay clone renders over that corner. The corner placement leaves the
   * handle touching the cell edge, while the clone placement moves it a full handle inside, so
   * half a handle separates the two.
   */
  async isTopHandleOnCellOuterCorner(row: number, col: number): Promise<boolean> {
    const handleBox = await this.topHandle().boundingBox();
    const cellBox = await this.cell(row, col).boundingBox();

    if (!handleBox || !cellBox) {
      return false;
    }

    return handleBox.y + handleBox.height <= cellBox.y + (handleBox.height / 2)
      && handleBox.x + handleBox.width <= cellBox.x + (handleBox.width / 2);
  }

  /**
   * Returns whether the painted handle sits fully inside the grid's root box, so no edge of the grid
   * clips it.
   */
  async isHandleInsideGrid(handle: Locator): Promise<boolean> {
    const handleBox = await handle.boundingBox();
    const gridBox = await this.grid.boundingBox();

    if (!handleBox || !gridBox) {
      return false;
    }

    return handleBox.x >= gridBox.x
      && handleBox.y >= gridBox.y
      && handleBox.x + handleBox.width <= gridBox.x + gridBox.width
      && handleBox.y + handleBox.height <= gridBox.y + gridBox.height;
  }

  /**
   * Asserts the fill-handle square is not shown. On iPadOS the desktop
   * autocomplete corner used to appear instead of the mobile range handles.
   */
  async expectFillHandleHidden(): Promise<void> {
    await expect(this.fillHandle()).toBeHidden();
  }

  /**
   * Whether MultipleSelectionHandles turned on at construction time.
   */
  async isHandlesPluginEnabled(): Promise<boolean> {
    return this.page.evaluate(() => window.hot.getPlugin('multipleSelectionHandles').enabled);
  }

  /**
   * Whether the active cell editor is currently open (the engine's own state, not DOM visibility —
   * the `.handsontableInput` textarea is always rendered, off-screen when closed).
   */
  async isEditorOpen(): Promise<boolean> {
    return this.page.evaluate(() => window.hot.getActiveEditor()?.isOpened() ?? false);
  }

  async expectEditorOpen(): Promise<void> {
    await expect.poll(() => this.isEditorOpen()).toBe(true);
  }

  async expectEditorClosed(): Promise<void> {
    await expect.poll(() => this.isEditorOpen()).toBe(false);
  }

  /**
   * The `moveCells` edge-band overlays. iPad keeps these when the option is on
   * (`!isMobileBrowser()`); phones do not (`isMobileOrIpadOS()` must not gate them).
   */
  moveZones(): Locator {
    return this.page.locator('.ht_master .htBorders .wtMoveZone');
  }

  /**
   * Turns `moveCells` on after construction so the iPad handle fixture can also
   * assert the drag band still appears (DEV-1081 gate split).
   */
  async enableMoveCells(): Promise<void> {
    await this.page.evaluate(() => {
      window.hot.updateSettings({ moveCells: true });
    });
  }

  /**
   * Merges the given blocks after construction, so the frozen-pane fixture can put a merged cell
   * across its freeze lines.
   */
  async mergeCells(cells: { row: number, col: number, rowspan: number, colspan: number }[]): Promise<void> {
    await this.page.evaluate((mergedCells) => {
      window.hot.updateSettings({ mergeCells: mergedCells });
    }, cells);
  }

  /**
   * Registers a `modifyGetCellCoords` hook that ignores `source` and answers every call with a
   * short `[row, column]` result - a shape the setting's own type documents as legal
   * (`core/settings.ts`). Used to prove a plain cell's mobile bottom handle does not depend on a
   * hook that has nothing to do with it (DEV-143 follow-up).
   */
  async addNaiveModifyGetCellCoordsHook(): Promise<void> {
    await this.page.evaluate(() => {
      window.hot.addHook('modifyGetCellCoords', (row: number, col: number) => [row, col]);
    });
  }

  /**
   * Tap a cell at the point where it is painted. A cell of a frozen pane is painted by its overlay
   * clone, which sits on top of the master's copy, so `locator.tap()` on the master cell would be
   * refused as intercepted. Before any scroll both copies share the same position.
   */
  async tapPaintedCell(row: number, col: number): Promise<void> {
    const box = await this.cell(row, col).boundingBox();

    expect(box, 'the cell must be laid out').not.toBeNull();

    await this.page.touchscreen.tap(box!.x + (box!.width / 2), box!.y + (box!.height / 2));
  }

  /**
   * The overlays whose bottom mobile selection handle a finger can actually reach: the handle's hit
   * area (the element a finger grabs) displayed, and the topmost element at its own center. Every
   * overlay draws its own handles, and a copy drawn under a frozen pane still passes a `:visible`
   * count.
   */
  async reachableBottomHandles(): Promise<string[]> {
    return this.#reachableHandles('bottomSelectionHandle-HitArea');
  }

  /**
   * The overlays whose top mobile selection handle a finger can actually reach. See
   * {@link MobileHandlesPage#reachableBottomHandles}.
   */
  async reachableTopHandles(): Promise<string[]> {
    return this.#reachableHandles('topSelectionHandle-HitArea');
  }

  /**
   * The overlays whose hit area of the given class is displayed and is the topmost element at its
   * own center.
   */
  async #reachableHandles(hitAreaClass: string): Promise<string[]> {
    return this.page.evaluate(({ className, names }) => {
      const overlays: string[] = [];
      const overlayName = (element: Element) => names.find(name => element.closest(`.${name}`)) ?? 'none';

      document.querySelectorAll(`.${className}`).forEach((handle) => {
        const rect = handle.getBoundingClientRect();

        if (getComputedStyle(handle).display === 'none' || rect.width === 0 || rect.height === 0) {
          return;
        }

        const hit = document.elementFromPoint(rect.x + (rect.width / 2), rect.y + (rect.height / 2));

        if (hit && (hit === handle || handle.contains(hit))) {
          overlays.push(overlayName(handle));
        }
      });

      return overlays.sort();
    }, { className: hitAreaClass, names: OVERLAY_NAMES });
  }

  /**
   * The overlays whose hit area of the given class is displayed, whether or not anything paints
   * over it. Stacked copies on the same pixel each count, which the reachable list cannot show: it
   * keeps only the topmost element at a handle's center.
   */
  async displayedHandles(hitAreaClass: 'topSelectionHandle-HitArea' | 'bottomSelectionHandle-HitArea'):
  Promise<string[]> {
    return this.page.evaluate(({ className, names }) => {
      const overlays: string[] = [];

      document.querySelectorAll(`.${className}`).forEach((handle) => {
        const rect = handle.getBoundingClientRect();

        if (getComputedStyle(handle).display !== 'none' && rect.width > 0 && rect.height > 0) {
          overlays.push(names.find(name => handle.closest(`.${name}`)) ?? 'none');
        }
      });

      return overlays.sort();
    }, { className: hitAreaClass, names: OVERLAY_NAMES });
  }

  /**
   * How far the center of the reachable bottom handle sits from the bottom-end corner of a cell, as
   * `{ dx, dy }` in CSS pixels (physical: right and down are positive). Read in one evaluation from
   * the cell the user sees at that position, so a frozen pane's copy of the cell is the one measured.
   */
  async bottomHandleOffsetFromCellCorner(row: number, col: number): Promise<{ dx: number, dy: number } | null> {
    const box = await this.cell(row, col).boundingBox();

    expect(box, 'the cell must be laid out').not.toBeNull();

    return this.page.evaluate(({ x, y, rtl }) => {
      const td = document.elementFromPoint(x, y)?.closest('td');
      const handle = [...document.querySelectorAll('.bottomSelectionHandle-HitArea')].find((element) => {
        const rect = element.getBoundingClientRect();
        const hit = rect.width > 0 ? document.elementFromPoint(rect.x + (rect.width / 2), rect.y + (rect.height / 2)) : null;

        return getComputedStyle(element).display !== 'none' && hit !== null && (hit === element || element.contains(hit));
      })?.parentElement?.querySelector('.bottomSelectionHandle');

      if (!td || !handle) {
        return null;
      }

      const cell = td.getBoundingClientRect();
      const mark = handle.getBoundingClientRect();
      const cornerX = rtl ? cell.left : cell.right;

      return {
        dx: Math.round((mark.x + (mark.width / 2)) - cornerX),
        dy: Math.round((mark.y + (mark.height / 2)) - cell.bottom),
      };
    }, { x: box!.x + (box!.width / 2), y: box!.y + (box!.height / 2), rtl: await this.isRtl() });
  }

  /**
   * Whether the grid lays its columns out right to left.
   */
  async isRtl(): Promise<boolean> {
    return this.page.evaluate(() => window.hot.isRtl());
  }

  /**
   * Scroll a row to the bottom of the viewport and wait until the viewport calculators count it
   * as the last fully visible row.
   */
  async scrollRowToBottom(row: number): Promise<void> {
    await this.page.evaluate(targetRow => window.hot.scrollViewportTo({ row: targetRow, verticalSnap: 'bottom' }), row);
    await expect.poll(() => this.page.evaluate(() => window.hot.getLastFullyVisibleRow())).toBe(row);
  }

  /**
   * Select a cell through the API without scrolling the viewport to it.
   */
  async selectCellWithoutScroll(row: number, col: number): Promise<void> {
    await this.page.evaluate(cell => window.hot.selectCell(cell.row, cell.col, cell.row, cell.col, false), { row, col });
  }

  /**
   * Scroll the grid to its last row and wait until the master renders it.
   */
  async scrollToLastRow(): Promise<void> {
    await this.page.evaluate(() => window.hot.scrollViewportTo({ row: window.hot.countRows() - 1, verticalSnap: 'bottom' }));
    await expect.poll(() => this.page.evaluate(() => window.hot.view._wt.wtTable.getLastRenderedRow()
      === window.hot.countRows() - 1)).toBe(true);
  }

  /**
   * Scroll the grid to the end of its scrollable columns and wait until the viewport calculators
   * count the last one as fully visible. The frozen end columns are left out: the master does not
   * render them, the inline-end pane does.
   */
  async scrollToLastScrollableColumn(): Promise<void> {
    const lastScrollable = await this.page.evaluate(() => window.hot.countCols() - 1
      - (window.hot.getSettings().fixedColumnsEnd ?? 0));

    await this.page.evaluate(col => window.hot.scrollViewportTo({ col, horizontalSnap: 'end' }), lastScrollable);
    await expect.poll(() => this.page.evaluate(() => window.hot.getLastFullyVisibleColumn()))
      .toBe(lastScrollable);
  }

  /**
   * Tap a cell in one overlay's copy, at the point where it is painted.
   */
  async tapCellIn(overlay: string, row: number, col: number): Promise<void> {
    const box = await this.page.locator(`.${overlay}`).getByTestId(`cell-${row}-${col}`).boundingBox();

    expect(box, 'the cell must be laid out').not.toBeNull();

    await this.page.touchscreen.tap(box!.x + (box!.width / 2), box!.y + (box!.height / 2));
  }

  /**
   * Scroll the master viewport until the given column's inline-end edge sits a few pixels inside the
   * frozen inline-start pane (row headers and the frozen column), so the column is off screen.
   */
  async scrollColumnEndUnderFrozenPane(col: number): Promise<void> {
    const paneInset = 8;

    await this.page.evaluate(({ targetCol, inset }) => {
      const holder = document.querySelector('.ht_master > .wtHolder');
      const cell = document.querySelector(`.ht_master [data-testid="cell-1-${targetCol}"]`);
      const pane = document.querySelector('.ht_clone_inline_start');

      if (!holder || !cell || !pane) {
        throw new Error('The master viewport, the target cell or the frozen pane is not rendered.');
      }

      holder.scrollLeft += cell.getBoundingClientRect().right - (pane.getBoundingClientRect().right - inset);
    }, { targetCol: col, inset: paneInset });

    // The redraw is rAF-batched, so wait until the viewport calculators stop counting the column.
    await expect.poll(() => this.page.evaluate(column => window.hot.getFirstPartiallyVisibleColumn() > column, col))
      .toBe(true);
  }

  /**
   * Scroll the grid until the given row is the first one the viewport shows, and wait until the master
   * has drawn that band, with its first rendered row past `rangeStartRow` (the start of the selection
   * that must be scrolled out).
   */
  async scrollRowToTop(row: number, rangeStartRow = 0): Promise<void> {
    await this.page.evaluate(target => window.hot.scrollViewportTo({ row: target, verticalSnap: 'top' }), row);
    await expect.poll(() => this.page.evaluate(() => window.hot.getFirstFullyVisibleRow())).toBe(row);
    await expect.poll(() => this.page.evaluate(() => window.hot.view._wt.wtTable.getFirstRenderedRow()))
      .toBeGreaterThan(rangeStartRow);
  }

  /**
   * Scroll back to the top-start corner of the grid and wait until its first row is the first one rendered.
   */
  async scrollToGridStart(): Promise<void> {
    await this.page.evaluate(() => window.hot.scrollViewportTo({ row: 0, col: 0, verticalSnap: 'top' }));
    await expect.poll(() => this.page.evaluate(() => window.hot.view._wt.wtTable.getFirstRenderedRow())).toBe(0);
  }

  /**
   * Scroll horizontally so the given column is the first fully visible one, and wait until the table's
   * first rendered column is past `rangeStartCol` (the start of the selection that must be scrolled out).
   */
  async scrollColumnToStart(col: number, rangeStartCol = 0): Promise<void> {
    await this.page.evaluate(target => window.hot.scrollViewportTo({ col: target, horizontalSnap: 'start' }), col);
    await expect.poll(() => this.page.evaluate(() => window.hot.getFirstFullyVisibleColumn())).toBe(col);
    await expect.poll(() => this.page.evaluate(() => window.hot.view._wt.wtTable.getFirstRenderedColumn()))
      .toBeGreaterThan(rangeStartCol);
  }

  /**
   * Scroll back to the start of the grid so the given column is on screen again, and wait until the
   * viewport calculators count it.
   */
  async scrollColumnIntoView(col: number): Promise<void> {
    await this.page.evaluate(column => window.hot.scrollViewportTo({ col: column, horizontalSnap: 'start' }), col);
    await expect.poll(() => this.page.evaluate(column => window.hot.getFirstFullyVisibleColumn() <= column
      && column <= window.hot.getLastFullyVisibleColumn(), col)).toBe(true);
  }

  /**
   * Turns the fill handle off so a frozen-row overlay-size assertion can pin the
   * `isMobileOrIpadOS()` corner-reserve branch without `cornerVisible` also being true.
   */
  async disableFillHandle(): Promise<void> {
    await this.page.evaluate(() => {
      window.hot.updateSettings({ fillHandle: false });
    });
  }

  /**
   * How many extra pixels the top overlay's holder is taller than its parent. On iPad this is
   * half the autofill-corner size whenever the selection's bottom-end sits inside `fixedRowsTop`.
   */
  async topOverlayHolderOverhang(): Promise<number> {
    return this.page.evaluate(() => {
      const holder = document.querySelector('.ht_clone_top .wtHolder');
      const parent = holder?.parentElement;

      if (!(holder instanceof HTMLElement) || !(parent instanceof HTMLElement)) {
        return Number.NaN;
      }

      return parseFloat(holder.style.height) - parseFloat(parent.style.height);
    });
  }

  /**
   * Half of `--ht-cell-autofill-size`, which is the strip `TopOverlay` adds when it reserves
   * the selection-corner offset.
   */
  async autofillCornerHalfHeight(): Promise<number> {
    return this.page.evaluate(() => {
      const themeRoot = document.querySelector('[data-testid="grid"]');
      const size = getComputedStyle(themeRoot as Element).getPropertyValue('--ht-cell-autofill-size');

      return parseInt(size, 10) / 2;
    });
  }

  /**
   * The grid's root wrapper carrying the `ht__moving` drag-state class.
   */
  movingRoot(): Locator {
    return this.page.locator('.handsontable.ht__moving');
  }

  /**
   * Presses the midpoint of the top `moveCells` band with the mouse. That point sits on the
   * selection edge, away from the round range handles that hang off the corners.
   */
  async pressTopMoveBandMidpoint(): Promise<void> {
    await this.pressTopMoveBandAt();
  }

  /**
   * Presses the top `moveCells` band with the mouse, `along` pixels in from its left edge, or at its
   * midpoint when `along` is left out.
   */
  async pressTopMoveBandAt(along?: number): Promise<void> {
    const box = await this.moveZones().first().boundingBox();

    expect(box, 'the top move band must be laid out').not.toBeNull();

    await this.page.mouse.move(
      box!.x + (along ?? (box!.width / 2)),
      box!.y + (box!.height / 2),
    );
    await this.page.mouse.down();
  }

  /**
   * Drags the painted bottom range handle with the mouse. The plugin listens for `touchstart`
   * only, so a trackpad drag from this point must not extend the selection.
   */
  async mouseDragBottomHandleBy(deltaX: number, deltaY: number): Promise<void> {
    const box = await this.bottomHandle().boundingBox();

    expect(box, 'the bottom range handle must be laid out').not.toBeNull();

    const startX = box!.x + (box!.width / 2);
    const startY = box!.y + (box!.height / 2);

    await this.page.mouse.move(startX, startY);
    await this.page.mouse.down();
    await this.page.mouse.move(startX + deltaX, startY + deltaY);
    await this.page.mouse.up();
  }

  /**
   * The current selection as `[fromRow, fromCol, toRow, toCol]`.
   */
  async selectedLast(): Promise<number[]> {
    return this.page.evaluate(() => window.hot.getSelectedLast());
  }

  /**
   * Drags the bottom range handle onto another cell with a trusted touch
   * gesture. Playwright's `touchscreen` only taps, so this goes through CDP.
   * `overlay` names the overlay that draws the handle (see `bottomHitArea()`).
   */
  async dragBottomHandleToCell(row: number, col: number, overlay = 'ht_master'): Promise<void> {
    if (!this.#cdp) {
      this.#cdp = await this.page.context().newCDPSession(this.page);
    }

    const startBox = await this.bottomHitArea(overlay).boundingBox();
    const targetBox = await this.cell(row, col).boundingBox();

    expect(startBox, 'the bottom handle hit area must be laid out').not.toBeNull();
    expect(targetBox, 'the target cell must be laid out').not.toBeNull();

    const start = {
      x: startBox!.x + (startBox!.width / 2),
      y: startBox!.y + (startBox!.height / 2),
    };
    const target = {
      x: targetBox!.x + (targetBox!.width / 2),
      y: targetBox!.y + (targetBox!.height / 2),
    };

    await this.#dispatchTouch('touchStart', start);

    for (let step = 1; step <= 12; step++) {
      await this.#dispatchTouch('touchMove', {
        x: start.x + ((target.x - start.x) * step) / 12,
        y: start.y + ((target.y - start.y) * step) / 12,
      });
    }

    await this.#dispatchTouch('touchEnd');
  }

  /**
   * Taps the bottom handle with a second finger while a first finger still holds the top handle, then lifts the first
   * finger without moving it. Playwright's `touchscreen` is a single finger, so this goes through the DevTools protocol.
   */
  async tapBottomHandleWhileHoldingTopHandle(): Promise<void> {
    if (!this.#cdp) {
      this.#cdp = await this.page.context().newCDPSession(this.page);
    }

    const topBox = await this.topHitArea().boundingBox();
    const bottomBox = await this.bottomHitArea().boundingBox();

    expect(topBox, 'the top handle hit area must be laid out').not.toBeNull();
    expect(bottomBox, 'the bottom handle hit area must be laid out').not.toBeNull();

    // a small radius keeps Chromium's touch adjustment from moving the touch to a cell beside the hit area
    const first = { x: topBox!.x + (topBox!.width / 2), y: topBox!.y + (topBox!.height / 2), radiusX: 1, radiusY: 1, force: 1, id: 1 };
    const second = { x: bottomBox!.x + (bottomBox!.width / 2), y: bottomBox!.y + (bottomBox!.height / 2), radiusX: 1, radiusY: 1, force: 1, id: 2 };

    await this.#cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [first] });
    await this.#cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [first, second] });
    // a touchEnd lists the fingers that lift: the second one first, then the one that held the top handle
    await this.#cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [second] });
    await this.#cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [first] });
  }

  /**
   * Holds the top handle with one finger, arms a pick with the bottom handle by tapping it with a second, clicks a cell
   * with a mouse click while the first still holds, and returns whether the first finger's drag was still live afterwards.
   * Then lifts the first finger.
   *
   * @param row The row of the cell the third finger taps.
   * @param col The column of the cell the third finger taps.
   */
  async tapCellWhileHoldingTopHandle(row: number, col: number): Promise<boolean> {
    if (!this.#cdp) {
      this.#cdp = await this.page.context().newCDPSession(this.page);
    }

    const topBox = await this.topHitArea().boundingBox();
    const bottomBox = await this.bottomHitArea().boundingBox();
    const cellBox = await this.cell(row, col).boundingBox();

    expect(topBox, 'the top handle hit area must be laid out').not.toBeNull();
    expect(bottomBox, 'the bottom handle hit area must be laid out').not.toBeNull();
    expect(cellBox, 'the target cell must be laid out').not.toBeNull();

    const point = (box: { x: number, y: number, width: number, height: number }, id: number) => ({
      x: box.x + (box.width / 2), y: box.y + (box.height / 2), radiusX: 1, radiusY: 1, force: 1, id,
    });
    const first = point(topBox!, 1);
    const second = point(bottomBox!, 2);
    const third = point(cellBox!, 3);
    const send = (type: string, touchPoints: unknown[]) => this.#cdp!.send('Input.dispatchTouchEvent', { type, touchPoints } as never);

    await send('touchStart', [first]);
    await send('touchStart', [first, second]);
    await send('touchEnd', [second]);
    // a touch that comes while two others are down makes no click in Chromium, so a mouse click finishes the pick
    await this.page.mouse.click(third.x, third.y);

    const stillHeld = await this.page.evaluate(() => window.hot.getPlugin('multipleSelectionHandles').isDragged());

    await send('touchEnd', [first]);

    return stillHeld;
  }

  /**
   * Dispatches one touch event carrying a single touch point.
   */
  async #dispatchTouch(
    type: 'touchStart' | 'touchMove' | 'touchEnd',
    point?: { x: number, y: number },
  ): Promise<void> {
    await this.#cdp!.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: point ? [{ x: point.x, y: point.y, radiusX: 12, radiusY: 12, force: 1, id: 1 }] : [],
    });
  }
}
