import { type Page, type Locator, expect } from '@playwright/test';
import { awaitBundle, awaitFixtureBuilt, type Bundle } from '../bundle';

/**
 * The layouts `row-hold.html` builds, one per `?variant=` value.
 */
export type RowHoldVariant =
  | 'no-row-headers'
  | 'row-headers'
  | 'fixed-columns-start'
  | 'fixed-columns-start-no-row-headers'
  | 'fixed-rows'
  | 'rtl'
  | 'shadow'
  | 'nested-headers'
  | 'hidden-rows'
  | 'window'
  | 'merged'
  | 'variable-heights';

/**
 * How a script scrolls the grid, with no input behind it: a write to the holder's `scrollTop`, or
 * `scrollIntoView()` on a cell or on a row header below the viewport.
 */
export type ScriptScroll = 'scrollTop' | 'cell' | 'rowHeader';

/**
 * A box relative to the holder's own box: `[x, y, width, height]`, rounded to a hundredth of a pixel.
 */
export type Box = [number, number, number, number];

/**
 * One row the accessibility tree holds as a row: an element with `role="row"` in a table body.
 */
export interface TreeRow {
  /** Its `aria-rowindex`. */
  index: number;
  /** Whether it is a held row: kept in the DOM without its cells. */
  held: boolean;
  /** How many data cells the row has, its own and the ones it owns through `aria-owns`. */
  cells: number;
  /** How many row headers the row has, its own and the ones it owns through `aria-owns`. */
  headers: number;
  /** The row index the element had when `markRows()` first saw it, or `null` when it never did. */
  mark: number | null;
  /** The row's height in pixels. */
  height: number;
}

/**
 * The grid as one evaluation reads it.
 */
export interface HoldSnapshot {
  hold: boolean;
  scrollTop: number;
  scrollHeight: number;
  windowY: number;
  treeRows: TreeRow[];
  /** The marks of the master table's held rows, in document order. */
  masterHeldMarks: (number | null)[];
  /** How many cells the master table's held rows have between them. */
  masterHeldCells: number;
  persistedRows: number;
  /** The data rows the master table draws with cells, by their row number. */
  filledRows: number[];
  /** How many rows of the master table are boxes of held rows. */
  huskRuns: number;
  /**
   * The box of every data cell of the master table that reaches more than a pixel into the viewport,
   * by test id. The first rendered row draws its top border in the pixel above it, where a hold has
   * the row before: that one pixel is the same line either way.
   */
  cells: Record<string, Box>;
  /** The box of every row header that reaches into the viewport, by its label. */
  rowHeaders: Record<string, Box>;
  /** The test id of the data cell under three points of the viewport, top to bottom. */
  hits: (string | null)[];
  /** The rows the draw computed for the viewport, before a hold widens them: first and last. */
  computedRows: [number, number];
}

/**
 * What the browser focus is on, and where the row of that element sits.
 */
export interface FocusState {
  /** The test id of the focused element, or `null`. */
  focused: string | null;
  /** Whether the focused element is the one `markFocusedCell()` stamped. */
  sameElement: boolean;
  /** Whether the row of the stamped cell is the row element it was in when it was stamped. */
  sameRow: boolean;
  /** Whether that row is kept outside the rendered rows (`htPersistedRow`). */
  persisted: boolean;
  /** How many persisted rows the grid holds. */
  persistedRows: number;
  /** Whether a point of the stamped cell's box hits the cell. */
  hittable: boolean;
  /** Whether any part of the stamped cell's box lies inside the holder's viewport. */
  inViewport: boolean;
}

type GridWindow = Window & { hot: any };

/**
 * Page Object for the row hold fixture (`row-hold.html`).
 *
 * A vertical scroll that no input explains - a screen reader walking the rows, or a script - starts a
 * hold: the rows that leave the rendered rows at their leading edge keep their row element, emptied of
 * its cells, until a scroll that an input explains ends the hold. Everything here reads the grid in one
 * evaluation on the grid's root, which is never recycled, and reaches the grid through `window.hot`, so
 * the same code reads a grid inside a shadow root.
 */
export class RowHoldPage {
  readonly page: Page;
  readonly theme: string;
  readonly bundle: Bundle;
  readonly grid: Locator;

  constructor(page: Page, theme = 'main', bundle: Bundle = 'umd') {
    this.page = page;
    this.theme = theme;
    this.bundle = bundle;
    this.grid = page.getByTestId('grid');
  }

  /**
   * Opens the fixture on one layout and waits for the grid to draw.
   *
   * @param {RowHoldVariant} variant The layout to build.
   * @param {object} [options] Fixture options.
   * @param {boolean} [options.freezeBar] Whether the grid enables the freeze bar.
   */
  async goto(variant: RowHoldVariant = 'row-headers', options: { freezeBar?: boolean } = {}): Promise<void> {
    const params = new URLSearchParams({ theme: this.theme, bundle: this.bundle, variant });

    if (options.freezeBar) {
      params.set('freezeBar', '1');
    }

    await this.page.goto(`/tests/fixtures/demo/row-hold.html?${params}`);
    await awaitBundle(this.page);
    await awaitFixtureBuilt(this.page);
    await expect(this.grid.getByTestId('cell-0-3').first()).toBeVisible();
  }

  /**
   * A data cell, by its row and column.
   */
  cell(row: number, column: number): Locator {
    return this.grid.locator('.ht_master').getByTestId(`cell-${row}-${column}`);
  }

  /**
   * Reads the grid in one evaluation.
   */
  async snapshot(): Promise<HoldSnapshot> {
    return this.page.evaluate(() => {
      const hot = (window as unknown as GridWindow).hot;
      const wt = hot.view._wt;
      const root: HTMLElement = hot.rootElement;
      const holder: HTMLElement = wt.wtTable.holder;
      const master = root.querySelector('.ht_master') as HTMLElement;
      const scrollsWindow = holder.scrollHeight <= holder.clientHeight;
      const frame = holder.getBoundingClientRect();
      const viewTop = scrollsWindow ? 0 : frame.top;
      const viewBottom = scrollsWindow ? window.innerHeight : frame.top + holder.clientHeight;
      const round = (value: number) => Math.round(value * 100) / 100;
      const boxOf = (element: Element): [number, number, number, number] => {
        const rect = element.getBoundingClientRect();

        return [round(rect.left - frame.left), round(rect.top - frame.top), round(rect.width), round(rect.height)];
      };
      const inView = (element: Element) => {
        const rect = element.getBoundingClientRect();

        return rect.height > 0 && rect.bottom > viewTop + 1 && rect.top < viewBottom - 1;
      };
      const markOf = (element: Element) => (element as unknown as { rowHoldMark?: number }).rowHoldMark ?? null;
      const idScope = root.getRootNode() as Document | ShadowRoot;
      const treeRows = Array.from(root.querySelectorAll('tbody [role="row"]')).map((row) => {
        const owned = (row.getAttribute('aria-owns') ?? '').split(' ').filter(id => id !== '')
          .map(id => idScope.getElementById(id));
        const rowCells = new Set<Element | null>([...owned, ...Array.from(row.children)]);
        const count = (tagName: string) => Array.from(rowCells).filter(cell => cell?.tagName === tagName).length;

        return {
          index: Number(row.getAttribute('aria-rowindex')),
          held: row.classList.contains('htHeldRow'),
          cells: count('TD') + (rowCells.has(null) ? 1 : 0),
          headers: count('TH'),
          mark: markOf(row),
          height: round(row.getBoundingClientRect().height),
        };
      });
      const masterHeld = Array.from(master.querySelectorAll('tr.htHeldRow'));
      const cells: Record<string, [number, number, number, number]> = {};
      const filled = new Set<number>();

      master.querySelectorAll('td[data-testid^="cell-"]').forEach((cell) => {
        filled.add(Number((cell.getAttribute('data-testid') as string).split('-')[1]));

        if (inView(cell)) {
          cells[cell.getAttribute('data-testid') as string] = boxOf(cell);
        }
      });

      const rowHeaders: Record<string, [number, number, number, number]> = {};

      root.querySelectorAll('.ht_clone_inline_start tbody th').forEach((header) => {
        if (inView(header)) {
          rowHeaders[(header.textContent ?? '').trim()] = boxOf(header);
        }
      });

      const scope = root.getRootNode() as Document | ShadowRoot;
      const hits = [0.3, 0.6, 0.9].map((share) => {
        const x = frame.left + (frame.width / 2);
        const y = viewTop + ((viewBottom - viewTop) * share);
        const hit = scope.elementFromPoint(x, y);

        return hit?.closest('[data-testid^="cell-"]')?.getAttribute('data-testid') ?? null;
      });

      return {
        hold: wt.wtOverlays.rowBandHold.active,
        scrollTop: holder.scrollTop,
        scrollHeight: holder.scrollHeight,
        windowY: window.scrollY,
        treeRows,
        masterHeldMarks: masterHeld.map(markOf),
        masterHeldCells: masterHeld.reduce((sum, row) => sum + row.querySelectorAll('td, th').length, 0),
        persistedRows: root.querySelectorAll('tr.htPersistedRow').length,
        huskRuns: master.querySelectorAll('tr.htHuskRun').length,
        filledRows: Array.from(filled).sort((a, b) => a - b),
        cells,
        rowHeaders,
        hits,
        computedRows: [
          (wt.wtOverlays.plainRowBand ?? wt.wtViewport.rowsRenderCalculator).startRow,
          (wt.wtOverlays.plainRowBand ?? wt.wtViewport.rowsRenderCalculator).endRow,
        ] as [number, number],
      };
    });
  }

  /**
   * Whether a hold is on.
   */
  async holdActive(): Promise<boolean> {
    return this.page.evaluate(() => (window as unknown as GridWindow).hot.view._wt.wtOverlays.rowBandHold.active);
  }

  /**
   * How far the grid's vertical axis is scrolled: the holder's offset, or the window's for a grid the
   * window scrolls.
   */
  async scrollPosition(): Promise<number> {
    return this.page.evaluate(() => {
      const holder: HTMLElement = (window as unknown as GridWindow).hot.view._wt.wtTable.holder;

      return holder.scrollHeight <= holder.clientHeight ? window.scrollY : holder.scrollTop;
    });
  }

  /**
   * Stamps every row element that has no stamp yet with the row it draws now: the tree rows with their
   * `aria-rowindex`, and the master table's rows with that same number, read from their first cell. A
   * stamp is a property of the element, so it changes nothing a reader or a style can see, and an
   * element that later draws another row keeps the stamp of the first one.
   */
  async markRows(): Promise<void> {
    await this.page.evaluate(() => {
      const hot = (window as unknown as GridWindow).hot;
      const root: HTMLElement = hot.rootElement;
      const stamp = (element: Element, index: number) => {
        const target = element as unknown as { rowHoldMark?: number };

        if (target.rowHoldMark === undefined && Number.isFinite(index)) {
          target.rowHoldMark = index;
        }
      };

      root.querySelectorAll('tbody [role="row"]').forEach((row) => {
        stamp(row, Number(row.getAttribute('aria-rowindex')));
      });
      root.querySelectorAll('.ht_master tbody tr').forEach((row) => {
        const cell = row.querySelector(':scope > td[id]');
        const treeRow = cell?.id ? root.querySelector(`[aria-owns~="${cell.id}"]`) : null;

        stamp(row, Number((treeRow ?? row).getAttribute('aria-rowindex')));
      });
    });
  }

  /**
   * Waits two animation frames inside the page. A scroll write is answered one frame later: the browser
   * dispatches the `scroll` event at the start of the next frame, and the engine draws from it.
   */
  async waitForFrames(): Promise<void> {
    await this.page.evaluate(() => new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    }));
  }

  /**
   * Scrolls the grid down as a script does, one step at a time, with no input behind any step. Every
   * step stamps the rows first, moves the viewport by a few rows (so the rendered rows of two steps
   * overlap, as they do under a reader that walks row by row), and waits for the draw.
   *
   * @param {ScriptScroll} how What the script calls.
   * @param {number} steps How many steps to take.
   */
  async scrollByScript(how: ScriptScroll, steps: number): Promise<void> {
    for (let step = 0; step < steps; step++) {
      const before = await this.scrollPosition();

      await this.markRows();
      await this.page.evaluate((kind) => {
        const hot = (window as unknown as GridWindow).hot;
        const holder: HTMLElement = hot.view._wt.wtTable.holder;
        const scrollsWindow = holder.scrollHeight <= holder.clientHeight;
        const column = kind === 'rowHeader' ? -1 : 0;
        const row: number = hot.rowIndexMapper.getVisualFromRenderableIndex(
          hot.view._wt.wtTable.getLastRenderedRow());

        if (kind === 'scrollTop') {
          const cell: HTMLElement = hot.getCell(row, column, true);
          const bottom = scrollsWindow ? window.innerHeight : holder.getBoundingClientRect().top + holder.clientHeight;
          const distance = Math.max(cell.getBoundingClientRect().bottom - bottom, 0) + cell.offsetHeight;

          if (scrollsWindow) {
            window.scrollBy(0, distance);
          } else {
            holder.scrollTop += distance;
          }
        } else {
          (hot.getCell(row, column, true) as HTMLElement).scrollIntoView({ block: 'center', inline: 'nearest' });
        }
      }, how);
      await this.waitForFrames();
      await expect.poll(() => this.scrollPosition(), {
        message: `step ${step + 1} of the script scroll (${how}) to move the viewport down`,
      }).toBeGreaterThan(before);
    }
  }

  /**
   * Scrolls the grid up as a script does, one step of a third of the viewport at a time, back to one
   * offset: the first row unless another is given.
   *
   * @param {number} [top] The offset to walk back to.
   */
  async scrollBackByScript(top = 0): Promise<void> {
    const { distance, step } = await this.page.evaluate((target) => {
      const holder: HTMLElement = (window as unknown as GridWindow).hot.view._wt.wtTable.holder;

      return { distance: holder.scrollTop - target, step: holder.clientHeight / 3 };
    }, top);

    for (let taken = 0; taken < Math.ceil(distance / step); taken++) {
      await this.page.evaluate(([target, size]) => {
        const holder: HTMLElement = (window as unknown as GridWindow).hot.view._wt.wtTable.holder;

        holder.scrollTop = Math.max(target, holder.scrollTop - size);
      }, [top, step]);
      await this.waitForFrames();
    }

    await expect.poll(() => this.scrollPosition(), {
      message: `the script to walk the viewport back to ${top}px`,
    }).toBe(top);
  }

  /**
   * Parks the pointer over the middle of the grid's viewport, clear of every frozen pane's corner.
   */
  private async pointAtViewport(): Promise<void> {
    const point = await this.page.evaluate(() => {
      const holder: HTMLElement = (window as unknown as GridWindow).hot.view._wt.wtTable.holder;
      const rect = holder.getBoundingClientRect();
      const height = Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0);

      return { x: rect.left + (rect.width / 2), y: Math.max(rect.top, 0) + (height / 2) };
    });

    await this.page.mouse.move(point.x, point.y);
  }

  /**
   * Turns the mouse wheel over the grid, as a user does, and waits for the viewport to move.
   *
   * @param {number} deltaY The wheel distance, in pixels; negative scrolls up.
   */
  async wheel(deltaY: number): Promise<void> {
    const before = await this.scrollPosition();

    await this.pointAtViewport();
    await this.page.mouse.wheel(0, deltaY);
    await expect.poll(() => this.scrollPosition(), {
      message: `a wheel of ${deltaY}px to move the viewport`,
    }).not.toBe(before);
    await this.waitForFrames();
  }

  /**
   * Turns the mouse wheel until the viewport is back at the first row.
   */
  async wheelToTop(): Promise<void> {
    const position = await this.scrollPosition();

    if (position > 0) {
      await this.pointAtViewport();
      await this.page.mouse.wheel(0, -position);
    }

    await expect.poll(() => this.scrollPosition()).toBe(0);
    await this.waitForFrames();
  }

  /**
   * Turns the mouse wheel until the viewport is at one offset, by the exact distance that is left.
   *
   * @param {number} top The offset to reach.
   */
  async wheelTo(top: number): Promise<void> {
    const position = await this.scrollPosition();

    if (position !== top) {
      await this.pointAtViewport();
      await this.page.mouse.wheel(0, top - position);
    }

    await expect.poll(() => this.scrollPosition()).toBe(top);
    await this.waitForFrames();
  }

  /**
   * Drags the vertical scrollbar: a pointer press on the scrolling element itself, a run of offsets the
   * browser writes while the thumb follows the pointer, and the release. The test browsers draw no
   * scrollbar to press, so the press and the release are dispatched on the element a press on its
   * scrollbar targets, and the offsets are written between them.
   *
   * @param {number} distance How far the thumb moves the viewport, in pixels.
   */
  async dragScrollbarBy(distance: number): Promise<void> {
    const before = await this.scrollPosition();
    const pointer = (type: 'pointerdown' | 'pointermove' | 'pointerup') => this.page.evaluate((eventType) => {
      const holder: HTMLElement = (window as unknown as GridWindow).hot.view._wt.wtTable.holder;

      holder.dispatchEvent(new PointerEvent(eventType, {
        bubbles: true,
        composed: true,
        pointerType: 'mouse',
        pointerId: 1,
        buttons: eventType === 'pointerup' ? 0 : 1,
      }));
    }, type);
    const steps = 5;

    await pointer('pointerdown');

    for (let step = 1; step <= steps; step++) {
      await pointer('pointermove');
      await this.page.evaluate((top) => {
        (window as unknown as GridWindow).hot.view._wt.wtTable.holder.scrollTop = top;
      }, before + ((distance * step) / steps));
      await this.waitForFrames();
    }

    await pointer('pointerup');
    await expect.poll(() => this.scrollPosition()).toBe(before + distance);
    await this.waitForFrames();
  }

  /**
   * Pans a finger up over the grid, which scrolls it down: trusted touch events through CDP, the way
   * `CloneHolderScrollPage.panTouch()` sends them. Chromium only.
   *
   * @param {number} distance How far the finger travels, in pixels.
   */
  async panTouchUp(distance: number): Promise<void> {
    const before = await this.scrollPosition();
    const start = await this.page.evaluate(() => {
      const rect = (window as unknown as GridWindow).hot.view._wt.wtTable.holder.getBoundingClientRect();

      return { x: Math.round(rect.left + (rect.width / 2)), y: Math.round(rect.top + (rect.height * 0.8)) };
    });
    const cdp = await this.page.context().newCDPSession(this.page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', y?: number) => cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: y === undefined ? [] : [{ x: start.x, y, radiusX: 12, radiusY: 12, force: 1, id: 1 }],
    });
    const steps = 12;

    await touch('touchStart', start.y);

    for (let step = 1; step <= steps; step++) {
      await touch('touchMove', Math.round(start.y - ((distance * step) / steps)));
    }

    await touch('touchEnd');
    await cdp.detach();
    await expect.poll(() => this.scrollPosition(), {
      message: 'the touch pan to scroll the grid down',
    }).toBeGreaterThan(before);
    await this.waitForFrames();
  }

  /**
   * Calls one of the grid's own methods by name and waits for the draw it makes.
   *
   * @param {string} method The method of the instance.
   * @param {unknown[]} args Its arguments.
   */
  async callGrid(method: string, ...args: unknown[]): Promise<void> {
    await this.page.evaluate(([name, params]) => {
      const hot = (window as unknown as GridWindow).hot;

      hot[name as string](...(params as unknown[]));
    }, [method, args] as [string, unknown[]]);
    await this.waitForFrames();
  }

  /**
   * The rows the viewport shows whole, first and last.
   */
  async visibleRows(): Promise<{ first: number; last: number }> {
    return this.page.evaluate(() => {
      const hot = (window as unknown as GridWindow).hot;

      return { first: hot.getFirstFullyVisibleRow(), last: hot.getLastFullyVisibleRow() };
    });
  }

  /**
   * The cell the grid's selection highlights, and the cells the DOM marks as selected.
   */
  async selectionState(): Promise<{ highlight: [number, number] | null; selectedCells: string[] }> {
    return this.page.evaluate(() => {
      const hot = (window as unknown as GridWindow).hot;
      const range = hot.getSelectedRangeLast();

      return {
        highlight: range ? [range.highlight.row, range.highlight.col] : null,
        selectedCells: Array.from(hot.rootElement.querySelectorAll('.ht_master td[aria-selected="true"]'))
          .map(cell => (cell as Element).getAttribute('data-testid') as string).sort(),
      };
    });
  }

  /**
   * The open editor's box beside the box of the cell it edits, read in one evaluation.
   */
  async editorAndCell(row: number, column: number): Promise<{ opened: boolean; editor: Box; cell: Box }> {
    return this.page.evaluate(([cellRow, cellColumn]) => {
      const hot = (window as unknown as GridWindow).hot;
      const editor = hot.getActiveEditor();
      const frame = hot.view._wt.wtTable.holder.getBoundingClientRect();
      const boxOf = (element: Element): [number, number, number, number] => {
        const rect = element.getBoundingClientRect();

        return [
          Math.round(rect.left - frame.left), Math.round(rect.top - frame.top),
          Math.round(rect.width), Math.round(rect.height),
        ];
      };

      return {
        opened: Boolean(editor?.isOpened()),
        editor: boxOf(editor.TEXTAREA),
        cell: boxOf(hot.getCell(cellRow, cellColumn, true)),
      };
    }, [row, column]);
  }

  /**
   * One cell of the master table as drawn: its box against the holder, its spans and its text, or `null`
   * when the table does not draw it.
   */
  async cellInfo(row: number, column: number): Promise<{ box: Box; rowSpan: number; colSpan: number; text: string } | null> {
    return this.page.evaluate(([cellRow, cellColumn]) => {
      const hot = (window as unknown as GridWindow).hot;
      const frame = hot.view._wt.wtTable.holder.getBoundingClientRect();
      const cell = hot.rootElement.querySelector(
        `.ht_master td[data-testid="cell-${cellRow}-${cellColumn}"]`) as HTMLTableCellElement | null;

      if (cell === null) {
        return null;
      }

      const rect = cell.getBoundingClientRect();
      const round = (value: number) => Math.round(value * 100) / 100;

      return {
        box: [round(rect.left - frame.left), round(rect.top - frame.top), round(rect.width), round(rect.height)] as
          [number, number, number, number],
        rowSpan: cell.rowSpan,
        colSpan: cell.colSpan,
        text: (cell.textContent ?? '').trim(),
      };
    }, [row, column]);
  }

  /**
   * Stamps the element the browser focus is on, and the row element it sits in, so a later read can
   * tell whether either was replaced.
   */
  async markFocusedCell(): Promise<void> {
    await this.page.evaluate(() => {
      const hot = (window as unknown as GridWindow).hot;
      const scope = hot.rootElement.getRootNode() as Document | ShadowRoot;
      const focused = scope.activeElement as HTMLElement;
      const store = window as unknown as { rowHoldFocus?: { cell: HTMLElement; row: HTMLElement | null } };

      store.rowHoldFocus = { cell: focused, row: focused.closest('tr') };
    });
  }

  /**
   * Where the browser focus is, against the cell `markFocusedCell()` stamped.
   */
  async focusState(): Promise<FocusState> {
    return this.page.evaluate(() => {
      const hot = (window as unknown as GridWindow).hot;
      const root: HTMLElement = hot.rootElement;
      const scope = root.getRootNode() as Document | ShadowRoot;
      const holder: HTMLElement = hot.view._wt.wtTable.holder;
      const frame = holder.getBoundingClientRect();
      const { cell, row } = (window as unknown as {
        rowHoldFocus: { cell: HTMLElement; row: HTMLElement | null }
      }).rowHoldFocus;
      const rect = cell.getBoundingClientRect();
      const currentRow = cell.closest('tr');
      const hit = scope.elementFromPoint(rect.left + (rect.width / 2), rect.top + (rect.height / 2));
      const inViewport = rect.width > 0 && rect.height > 0 &&
        rect.right > frame.left && rect.left < frame.left + holder.clientWidth &&
        rect.bottom > frame.top && rect.top < frame.top + holder.clientHeight;

      return {
        focused: scope.activeElement?.getAttribute('data-testid') ?? null,
        sameElement: scope.activeElement === cell,
        sameRow: cell.isConnected && currentRow === row,
        persisted: Boolean(currentRow?.classList.contains('htPersistedRow')),
        persistedRows: root.querySelectorAll('tr.htPersistedRow').length,
        hittable: hit !== null && cell.contains(hit),
        inViewport,
      };
    });
  }

  /**
   * The freeze bar's handle on the grid's top edge.
   */
  freezeBar(): Locator {
    return this.grid.locator('.ht-freeze-bar--top:not(.ht-freeze-bar--segment)');
  }
}

/**
 * The boxes of `reference` that `current` lacks or holds elsewhere: `id: [reference] -> [current]`.
 * Boxes only `current` has are not listed, since a hold draws more rows than the viewport needs.
 *
 * @param {Record<string, Box>} reference The boxes to find.
 * @param {Record<string, Box>} current The boxes to search.
 * @returns {string[]}
 */
export function movedBoxes(reference: Record<string, Box>, current: Record<string, Box>): string[] {
  return Object.keys(reference)
    .filter(id => JSON.stringify(reference[id]) !== JSON.stringify(current[id]))
    .map(id => `${id}: ${JSON.stringify(reference[id])} -> ${JSON.stringify(current[id])}`);
}
