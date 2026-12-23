import { type Page, type Locator, expect } from '@playwright/test';
import { awaitBundle, type Bundle } from '../../bundle';

/** Who scrolls the rows: the grid's own holder, or the page. */
export type ScrollOwner = 'holder' | 'window';

/**
 * Where the rows are, read from the drawn boxes in one evaluation.
 */
export interface RowsView {
  /** The first and the last row drawn whole between the headers, the frozen rows and the edges. */
  firstWholeRow: number;
  lastWholeRow: number;
  /** How many pixels of rows lie above the visible area, judged by where the drawn rows stand. */
  rowOffset: number;
  /** Pixels of the visible area no row covers. */
  blank: number;
  /** The largest distance between a row and its own header in the inline-start overlay. */
  headerDrift: number;
}

/**
 * Page Object for a grid whose rows add up to more pixels than the browser lets one element take.
 *
 * Every read goes through the boxes the browser drew, never through `scrollTop`: past the limit the
 * scroll offset is not the sum of the rows above the viewport, so it says nothing about which rows show.
 */
export class RowsPastMaxElementHeightPage {
  /** The height of every row, matching the fixture. */
  static readonly ROW_HEIGHT = 100;
  /** The number of rows that is past the limit in every engine, matching the fixture's default. */
  static readonly ROWS = 400000;

  readonly page: Page;
  readonly theme: string;
  readonly bundle: Bundle;
  readonly grid: Locator;

  #scroll: ScrollOwner = 'holder';

  constructor(page: Page, theme = 'main', bundle: Bundle = 'umd') {
    this.page = page;
    this.theme = theme;
    this.bundle = bundle;
    this.grid = page.getByTestId('grid');
  }

  /**
   * Navigate and wait for the first row to render.
   */
  async goto({
    rows = RowsPastMaxElementHeightPage.ROWS, scroll = 'holder' as ScrollOwner, frozen = false, zoom = 1, below = 60,
  } = {}): Promise<void> {
    const params = new URLSearchParams({ theme: this.theme, bundle: this.bundle, rows: String(rows), scroll });

    if (frozen) {
      params.set('frozen', '1');
    }

    if (below !== 60) {
      params.set('below', String(below));
    }

    if (zoom !== 1) {
      params.set('zoom', String(zoom));
    }

    this.#scroll = scroll;

    await this.page.goto(`/tests/fixtures/demo/walkontable/rows-past-max-element-height.html?${params}`);
    await awaitBundle(this.page);

    const buildError = await this.page.evaluate(() => (window as any).htBuildError as string | undefined);

    if (buildError) {
      throw new Error(`The fixture failed to build its grid: ${buildError}`);
    }

    await expect(this.grid.locator('.ht_master')).toBeVisible();
    await expect.poll(async() => (await this.view()).blank).toBe(0);
  }

  /**
   * Where the rows stand right now.
   */
  async view(): Promise<RowsView> {
    return this.page.evaluate((rowHeight) => {
      const root = document.querySelector('[data-testid="grid"]') as HTMLElement;
      const holder = root.querySelector('.ht_master .wtHolder') as HTMLElement;
      const box = (selector: string) => root.querySelector(selector)?.getBoundingClientRect();
      const bottomClone = box('.ht_clone_bottom');
      const holderBox = holder.getBoundingClientRect();
      const viewTop = box('.ht_clone_top')!.bottom;
      const viewBottom = Math.min(
        window.innerHeight,
        holderBox.top + (holder.clientHeight || holderBox.height),
        bottomClone && bottomClone.height > 0 ? bottomClone.top : Infinity,
      );

      // The row index comes from the row itself: the cells show data, which moves when rows are added above.
      // One header row and the one-based count stand before it. Only the table that owns a grid row carries
      // aria-rowindex (the master, or the inline-start clone with frozen columns), and both draw the same band,
      // so the two tables are paired row by row.
      const rowNodes = (table: string) => Array.from(root.querySelectorAll(`${table} tbody tr`));
      const masterNodes = rowNodes('.ht_master');
      const headerNodes = rowNodes('.ht_clone_inline_start');
      const rowIndexAt = (position: number) => {
        const owner = [masterNodes[position], headerNodes[position]]
          .find(node => node?.hasAttribute('aria-rowindex'));

        return owner ? Number(owner.getAttribute('aria-rowindex')) - 2 : Number.NaN;
      };
      const readRows = (nodes: Element[]) => new Map(nodes.map((node, position) => {
        const { top, bottom } = node.getBoundingClientRect();

        return [rowIndexAt(position), { top, bottom }] as const;
      }));
      const rows = readRows(masterNodes);
      const headers = readRows(headerNodes);

      const drawn = [...rows].sort(([a], [b]) => a - b);
      // The gridline shared with a frozen row is 1px, and this deep the browser draws on even pixels only,
      // which is 1px more. A grid just under the limit stands the same way.
      const slack = 2.5;
      const whole = drawn.filter(([, { top, bottom }]) => top >= viewTop - slack && bottom <= viewBottom + slack);
      const covered = drawn.reduce((sum, [, { top, bottom }]) =>
        sum + Math.max(0, Math.min(bottom, viewBottom) - Math.max(top, viewTop)), 0);
      const [anchorRow, anchorBox] = drawn.find(([, { bottom }]) => bottom > viewTop) ?? drawn[drawn.length - 1];
      const drifts = drawn.filter(([row]) => headers.has(row))
        .map(([row, { top }]) => Math.abs(headers.get(row)!.top - top));

      return {
        firstWholeRow: whole[0]?.[0] ?? -1,
        lastWholeRow: whole[whole.length - 1]?.[0] ?? -1,
        rowOffset: (anchorRow * rowHeight) - (anchorBox.top - viewTop),
        blank: Math.round(Math.max(0, viewBottom - viewTop - covered)),
        headerDrift: drifts.length > 0 ? Math.round(Math.max(...drifts)) : -1,
      };
    }, RowsPastMaxElementHeightPage.ROW_HEIGHT);
  }

  /**
   * Whether the given row is drawn whole, with no blank area beside it and its header level with it.
   */
  async expectRowInView(row: number): Promise<void> {
    await expect.poll(async() => {
      const { firstWholeRow, lastWholeRow, blank, headerDrift } = await this.view();

      return {
        shown: row >= firstWholeRow && row <= lastWholeRow,
        blank: blank > 1,
        headersLevel: headerDrift >= 0 && headerDrift <= 1,
        range: row >= firstWholeRow && row <= lastWholeRow ? '' : `${firstWholeRow}-${lastWholeRow}`,
      };
    }).toEqual({ shown: true, blank: false, headersLevel: true, range: '' });
  }

  /**
   * Scroll natively to the far end or to the start, the way a dragged scrollbar does.
   */
  async scrollNativelyTo(edge: 'start' | 'end'): Promise<void> {
    await this.page.evaluate(({ scroll, toEnd }) => {
      const scroller = scroll === 'window' ?
        document.scrollingElement! :
        document.querySelector('[data-testid="grid"] .ht_master .wtHolder')!;

      scroller.scrollTop = toEnd ? scroller.scrollHeight : 0;
    }, { scroll: this.#scroll, toEnd: edge === 'end' });
  }

  /**
   * Scroll natively to a share of the whole range.
   */
  async scrollNativelyBy(share: number): Promise<void> {
    await this.page.evaluate(({ scroll, part }) => {
      const scroller = scroll === 'window' ?
        document.scrollingElement! :
        document.querySelector('[data-testid="grid"] .ht_master .wtHolder')!;

      scroller.scrollTop = Math.round(scroller.scrollHeight * part);
    }, { scroll: this.#scroll, part: share });
  }

  /**
   * Press the scrollbar. Headless browsers draw none, so this sends what the grid sees of such a press: a
   * `mousedown` on the scrolled element itself. The drag then arrives as plain scrolling.
   */
  async pressScrollbar(): Promise<void> {
    await this.page.evaluate((scroll) => {
      const target = scroll === 'window' ?
        document.documentElement :
        document.querySelector('[data-testid="grid"] .ht_master > .wtHolder')!;

      target.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    }, this.#scroll);
  }

  /** Let go of the pressed scrollbar. */
  async releaseScrollbar(): Promise<void> {
    await this.page.evaluate(() => {
      document.documentElement.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    });
  }

  /**
   * The offset the browser holds for the scrolled element.
   */
  async nativeScrollTop(): Promise<number> {
    return this.page.evaluate(scroll => (scroll === 'window' ?
      document.scrollingElement! :
      document.querySelector('[data-testid="grid"] .ht_master .wtHolder')!).scrollTop, this.#scroll);
  }

  /**
   * How many pixels of rows one pixel of scroll stands for: about 1.2 in Chromium and WebKit, about 4.5 in
   * Firefox, which takes the lowest grid.
   */
  async rowPixelsPerScrolledPixel(rows: number): Promise<number> {
    const scrollHeight = await this.page.evaluate(scroll => (scroll === 'window' ?
      document.scrollingElement! :
      document.querySelector('[data-testid="grid"] .ht_master .wtHolder')!).scrollHeight, this.#scroll);

    return (rows * RowsPastMaxElementHeightPage.ROW_HEIGHT) / scrollHeight;
  }

  /** Turn the wheel over the middle of the rows. */
  async wheel(deltaY: number): Promise<void> {
    await this.page.mouse.move(250, 250);
    await this.page.mouse.wheel(0, deltaY);
  }

  /** Select a cell through the API. */
  async selectCell(row: number, col: number): Promise<void> {
    await this.page.evaluate(([r, c]) => (window as any).hot.selectCell(r, c), [row, col]);
  }

  /** Scroll a row to the top of the visible area through the API. */
  async scrollRowToTop(row: number): Promise<void> {
    await this.page.evaluate(r => (window as any).hot.scrollViewportTo({ row: r, verticalSnap: 'top' }), row);
  }

  /** Whether a row is drawn inside the holder. It compares two boxes, so it reads right on a zoomed page. */
  async isRowWholeInHolder(row: number): Promise<boolean> {
    return this.page.evaluate((r) => {
      const holder = document.querySelector('[data-testid="grid"] .ht_master .wtHolder')!.getBoundingClientRect();
      const cell = (window as any).hot.getCell(r, 1)?.getBoundingClientRect();

      return cell !== undefined && cell.height > 0 && cell.top >= holder.top - 2 && cell.bottom <= holder.bottom + 2;
    }, row);
  }

  /** The row of the current selection. */
  async selectedRow(): Promise<number | undefined> {
    return this.page.evaluate(() => (window as any).hot.getSelectedLast()?.[0]);
  }

  /** Insert rows at the top of the data. */
  async insertRowsAtTop(amount: number): Promise<void> {
    await this.page.evaluate(count => (window as any).hot.alter('insert_row_above', 0, count), amount);
  }

  /** Append rows to the data. */
  async insertRowsAtBottom(amount: number): Promise<void> {
    await this.page.evaluate((count) => {
      const { hot } = window as any;

      hot.alter('insert_row_below', hot.countRows() - 1, count);
    }, amount);
  }

  /** Remove the first row of the data. */
  async removeFirstRow(): Promise<void> {
    await this.page.evaluate(() => (window as any).hot.alter('remove_row', 0, 1));
  }

  /** Change the height of a grid that scrolls its own rows. */
  async setHeight(height: number): Promise<void> {
    await this.page.evaluate(value => (window as any).hot.updateSettings({ height: value }), height);
  }

  /** Change the width of the grid. */
  async setWidth(width: number): Promise<void> {
    await this.page.evaluate(value => (window as any).hot.updateSettings({ width: value }), width);
  }

  /** The height of the horizontal scrollbar the holder draws. */
  async horizontalScrollbarHeight(): Promise<number> {
    return this.page.evaluate(() => {
      const holder = document.querySelector('[data-testid="grid"] .ht_master .wtHolder') as HTMLElement;

      return holder.offsetHeight - holder.clientHeight;
    });
  }

  /** Whether the page is scrolled past the whole grid. */
  async isGridAboveWindow(): Promise<boolean> {
    return this.page.evaluate(() =>
      document.querySelector('[data-testid="grid"] .ht_master .wtHider')!.getBoundingClientRect().bottom < 0);
  }

  /** Replace the data with its first rows. */
  async keepFirstRows(count: number): Promise<void> {
    await this.page.evaluate((length) => {
      const { hot } = window as any;

      hot.updateData(hot.getSourceData(0, 0, length - 1, 2));
    }, count);
  }

  /** How far the open editor stands from the cell it edits, read together. */
  async editorOffsetFromCell(row: number, col: number): Promise<{ top: number, left: number } | null> {
    return this.page.evaluate(([r, c]) => {
      const { hot } = window as any;
      const cell = hot.getCell(r, c, true);

      if (!cell || !hot.getActiveEditor()?.isOpened()) {
        return null;
      }

      const cellBox = cell.getBoundingClientRect();
      const editorBox = hot.getActiveEditor().TEXTAREA_PARENT.getBoundingClientRect();

      return { top: editorBox.top - cellBox.top, left: editorBox.left - cellBox.left };
    }, [row, col]);
  }

  /**
   * Press a selected row's header and drag it onto the lower half of another row's header, with the
   * button left pressed.
   */
  async dragRowOnto(row: number, target: number): Promise<void> {
    await this.page.evaluate(r => (window as any).hot.selectRows(r), row);
    await this.expectRowInView(row);
    await this.expectRowInView(target);

    const header = (index: number) => this.grid.locator('.ht_clone_inline_start tbody th')
      .filter({ hasText: new RegExp(`^${index + 1}$`) });
    const box = (await header(row).boundingBox())!;
    const targetBox = (await header(target).boundingBox())!;
    const x = box.x + (box.width / 2);

    await this.page.mouse.move(x, box.y + (box.height / 2));
    await this.page.mouse.down();
    await this.page.mouse.move(x, targetBox.y + (targetBox.height * 0.6), { steps: 4 });
    await this.page.mouse.move(x, targetBox.y + (targetBox.height * 0.75), { steps: 4 });
  }

  /** The distance between the row move guideline and the bottom edge of a row. */
  async guidelineDistanceFromBottomOf(row: number): Promise<number> {
    return this.page.evaluate((r) => {
      const line = document.querySelector('[data-testid="grid"] .ht__manualRowMove--guideline')!;
      const cell = (window as any).hot.getCell(r, 1, true);

      return Math.abs(line.getBoundingClientRect().top - cell.getBoundingClientRect().bottom);
    }, row);
  }
}
