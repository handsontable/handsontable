import { type Page, type Locator, expect } from '@playwright/test';
import { awaitBundle, awaitFixtureBuilt, type Bundle } from '../bundle';

/**
 * The layouts `focused-row-kept.html` builds, one per `?variant=` value.
 */
export type FocusedRowKeptVariant = 'no-row-headers' | 'row-headers' | 'fixed-columns-start';

/**
 * A box relative to the holder's own box: `[x, y, width, height]`, rounded to a hundredth of a pixel.
 */
export type Box = [number, number, number, number];

/**
 * One row the accessibility tree holds as a row: an element with `role="row"` in a table body.
 */
export interface TreeRow {
  /**
   * Its `aria-rowindex`.
   */
  index: number;
  /**
   * How many data cells the row has, its own and the ones it owns through `aria-owns`.
   */
  cells: number;
}

/**
 * The grid as one evaluation reads it.
 */
export interface KeptRowSnapshot {
  treeRows: TreeRow[];
  persistedRows: number;
  /**
   * The test ids of the master table's data cells that reach more than a pixel into the viewport.
   */
  cellsInView: string[];
}

/**
 * What the browser focus is on, and where the row of that element sits.
 */
export interface FocusState {
  /**
   * The test id of the focused element, or `null`.
   */
  focused: string | null;
  /**
   * Whether the focused element is the one `markFocusedCell()` stamped.
   */
  sameElement: boolean;
  /**
   * Whether the row of the stamped cell is the row element it was in when it was stamped.
   */
  sameRow: boolean;
  /**
   * Whether that row is kept outside the rendered rows (`htPersistedRow`).
   */
  persisted: boolean;
  /**
   * How many persisted rows the grid holds.
   */
  persistedRows: number;
  /**
   * Whether a point of the stamped cell's box hits the cell.
   */
  hittable: boolean;
  /**
   * Whether any part of the stamped cell's box lies inside the holder's viewport.
   */
  inViewport: boolean;
}

type GridWindow = Window & { hot: any };
type FocusStore = { keptRowFocus: { cell: HTMLElement; row: HTMLElement | null } };

/**
 * Page Object for the focused row fixture (`focused-row-kept.html`).
 *
 * The row element that holds the browser focus is never given to another row: it stays in the DOM with
 * its cells while the viewport is elsewhere. Everything here reads the grid in one evaluation on the
 * grid's root, which is never recycled.
 */
export class FocusedRowKeptPage {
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
   * @param {FocusedRowKeptVariant} variant The layout to build.
   */
  async goto(variant: FocusedRowKeptVariant = 'row-headers'): Promise<void> {
    const params = new URLSearchParams({ theme: this.theme, bundle: this.bundle, variant });

    await this.page.goto(`/tests/fixtures/demo/focused-row-kept.html?${params}`);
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
  async snapshot(): Promise<KeptRowSnapshot> {
    return this.page.evaluate(() => {
      const hot = (window as unknown as GridWindow).hot;
      const root: HTMLElement = hot.rootElement;
      const holder: HTMLElement = hot.view._wt.wtTable.holder;
      const frame = holder.getBoundingClientRect();
      const viewBottom = frame.top + holder.clientHeight;
      const treeRows = Array.from(root.querySelectorAll('tbody [role="row"]')).map((row) => {
        const owned = (row.getAttribute('aria-owns') ?? '').split(' ').filter(id => id !== '')
          .map(id => document.getElementById(id));
        const rowCells = new Set<Element | null>([...owned, ...Array.from(row.children)]);

        return {
          index: Number(row.getAttribute('aria-rowindex')),
          cells: Array.from(rowCells).filter(cell => cell?.tagName === 'TD').length + (rowCells.has(null) ? 1 : 0),
        };
      });
      const cellsInView = Array.from(root.querySelectorAll('.ht_master td[data-testid^="cell-"]'))
        .filter((cell) => {
          const rect = cell.getBoundingClientRect();

          return rect.height > 0 && rect.bottom > frame.top + 1 && rect.top < viewBottom - 1;
        })
        .map(cell => cell.getAttribute('data-testid') as string);

      return {
        treeRows,
        persistedRows: root.querySelectorAll('tr.htPersistedRow').length,
        cellsInView,
      };
    });
  }

  /**
   * How far the grid's holder is scrolled down.
   */
  async scrollPosition(): Promise<number> {
    return this.page.evaluate(() => (window as unknown as GridWindow).hot.view._wt.wtTable.holder.scrollTop);
  }

  /**
   * Waits two animation frames inside the page. A scroll is answered one frame later: the browser
   * dispatches the `scroll` event at the start of the next frame, and the engine draws from it.
   */
  async waitForFrames(): Promise<void> {
    await this.page.evaluate(() => new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    }));
  }

  /**
   * Parks the pointer over the middle of the grid's viewport.
   */
  private async pointAtViewport(): Promise<void> {
    const point = await this.page.evaluate(() => {
      const rect = (window as unknown as GridWindow).hot.view._wt.wtTable.holder.getBoundingClientRect();

      return { x: rect.left + (rect.width / 2), y: rect.top + (rect.height / 2) };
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
   * Scrolls the grid's holder down as a script does, with no input behind it, and waits for the draw.
   *
   * @param {number} distance How far to scroll, in pixels.
   */
  async scrollByScript(distance: number): Promise<void> {
    const before = await this.scrollPosition();

    await this.page.evaluate((by) => {
      (window as unknown as GridWindow).hot.view._wt.wtTable.holder.scrollTop += by;
    }, distance);
    await expect.poll(() => this.scrollPosition()).toBe(before + distance);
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
   * Turns the mouse wheel until the viewport is at the last row.
   */
  async wheelToBottom(): Promise<void> {
    const end = await this.page.evaluate(() => {
      const holder: HTMLElement = (window as unknown as GridWindow).hot.view._wt.wtTable.holder;

      return holder.scrollHeight - holder.clientHeight;
    });

    await this.pointAtViewport();
    await this.page.mouse.wheel(0, end);
    await expect.poll(() => this.scrollPosition()).toBe(end);
    await this.waitForFrames();
  }

  /**
   * Sorts the grid by one column through the ColumnSorting plugin, which `enableSorting()` turned on, and
   * waits for the draw.
   *
   * @param {number} column The column to sort by.
   * @param {'asc' | 'desc'} sortOrder The order.
   */
  async sort(column: number, sortOrder: 'asc' | 'desc'): Promise<void> {
    await this.page.evaluate((config) => {
      (window as unknown as GridWindow).hot.getPlugin('columnSorting').sort(config);
    }, { column, sortOrder });
    await this.waitForFrames();
  }

  /**
   * Turns the ColumnSorting plugin on.
   */
  async enableSorting(): Promise<void> {
    await this.callGrid('updateSettings', { columnSorting: true });
  }

  /**
   * Gives the grid's viewport another height with no settings update, as a resized container does, and
   * waits for the draw.
   *
   * @param {number} height The height of the grid, in pixels.
   */
  async resizeViewport(height: number): Promise<void> {
    await this.page.evaluate((nextHeight) => {
      const hot = (window as unknown as GridWindow).hot;

      hot.rootElement.style.height = `${nextHeight}px`;
      hot.refreshDimensions();
    }, height);
    await this.waitForFrames();
  }

  /**
   * How many row elements the master table's body holds.
   */
  async bodyRowsCount(): Promise<number> {
    return this.page.evaluate(() => (window as unknown as GridWindow).hot.view._wt.wtTable.TBODY.childElementCount);
  }

  /**
   * Whether the grid takes the keyboard.
   */
  async isListening(): Promise<boolean> {
    return this.page.evaluate(() => (window as unknown as GridWindow).hot.isListening());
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
   * The cell the grid's selection highlights.
   */
  async highlight(): Promise<[number, number] | null> {
    return this.page.evaluate(() => {
      const range = (window as unknown as GridWindow).hot.getSelectedRangeLast();

      return range ? [range.highlight.row, range.highlight.col] : null;
    });
  }

  /**
   * One cell of the master table as drawn: its box against the holder and its text, or `null` when the
   * table does not draw it.
   */
  async cellInfo(row: number, column: number): Promise<{ box: Box; text: string } | null> {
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
        text: (cell.textContent ?? '').trim(),
      };
    }, [row, column]);
  }

  /**
   * Every cell the tables draw in their bodies, read through the grid's `getCoords()`: the count of row
   * headers whose label is not the row `getCoords()` gives plus one, and the count of data cells whose
   * test id names another row.
   */
  async misplacedCoords(): Promise<{ rowHeaders: number; cells: number; checked: number }> {
    return this.page.evaluate(() => {
      const hot = (window as unknown as GridWindow).hot;
      const root: HTMLElement = hot.rootElement;
      const result = { rowHeaders: 0, cells: 0, checked: 0 };

      root.querySelectorAll('.ht_master tbody td, .ht_clone_inline_start tbody td').forEach((cell) => {
        const row = Number((cell.getAttribute('data-testid') ?? '').split('-')[1]);

        result.checked += 1;
        result.cells += hot.getCoords(cell)?.row === row ? 0 : 1;
      });
      root.querySelectorAll('.ht_clone_inline_start tbody th').forEach((header) => {
        result.checked += 1;
        result.rowHeaders += hot.getCoords(header)?.row === Number(header.textContent) - 1 ? 0 : 1;
      });

      return result;
    });
  }

  /**
   * The cell the browser focus is on: its text, the row its row element gives in `aria-rowindex`, the
   * row `getCoords()` gives it, the value the grid holds for those coordinates, and whether its row is
   * kept outside the rendered rows.
   */
  async focusedCell(): Promise<{
    text: string;
    ariaRowIndex: number;
    coordsRow: number | null;
    gridValue: string | null;
    persisted: boolean;
  }> {
    return this.page.evaluate(() => {
      const hot = (window as unknown as GridWindow).hot;
      const focused = document.activeElement as HTMLElement;
      const row = focused.closest('tr');
      const coords = hot.getCoords(focused);

      return {
        text: (focused.textContent ?? '').trim(),
        ariaRowIndex: Number(row?.getAttribute('aria-rowindex')),
        coordsRow: coords?.row ?? null,
        gridValue: coords ? String(hot.getDataAtCell(coords.row, coords.col) ?? '') : null,
        persisted: Boolean(row?.classList.contains('htPersistedRow')),
      };
    });
  }

  /**
   * Where the row kept outside the rendered rows stands in the master table's body: its first child,
   * its last child, or `null` when the body keeps no such row at either end.
   */
  async keptRowPlace(): Promise<'first' | 'last' | null> {
    return this.page.evaluate(() => {
      const body: HTMLElement = (window as unknown as GridWindow).hot.view._wt.wtTable.TBODY;

      if (body.firstElementChild?.classList.contains('htPersistedRow')) {
        return 'first';
      }

      return body.lastElementChild?.classList.contains('htPersistedRow') ? 'last' : null;
    });
  }

  /**
   * Stamps the element the browser focus is on, and the row element it sits in, so a later read can
   * tell whether either was replaced.
   */
  async markFocusedCell(): Promise<void> {
    await this.page.evaluate(() => {
      const focused = document.activeElement as HTMLElement;

      (window as unknown as FocusStore).keptRowFocus = { cell: focused, row: focused.closest('tr') };
    });
  }

  /**
   * Where the browser focus is, against the cell `markFocusedCell()` stamped.
   */
  async focusState(): Promise<FocusState> {
    return this.page.evaluate(() => {
      const hot = (window as unknown as GridWindow).hot;
      const root: HTMLElement = hot.rootElement;
      const holder: HTMLElement = hot.view._wt.wtTable.holder;
      const frame = holder.getBoundingClientRect();
      const { cell, row } = (window as unknown as FocusStore).keptRowFocus;
      const rect = cell.getBoundingClientRect();
      const currentRow = cell.closest('tr');
      const hit = document.elementFromPoint(rect.left + (rect.width / 2), rect.top + (rect.height / 2));
      const inViewport = rect.width > 0 && rect.height > 0 &&
        rect.right > frame.left && rect.left < frame.left + holder.clientWidth &&
        rect.bottom > frame.top && rect.top < frame.top + holder.clientHeight;

      return {
        focused: document.activeElement?.getAttribute('data-testid') ?? null,
        sameElement: document.activeElement === cell,
        sameRow: cell.isConnected && currentRow === row,
        persisted: Boolean(currentRow?.classList.contains('htPersistedRow')),
        persistedRows: root.querySelectorAll('tr.htPersistedRow').length,
        hittable: hit !== null && cell.contains(hit),
        inViewport,
      };
    });
  }
}
