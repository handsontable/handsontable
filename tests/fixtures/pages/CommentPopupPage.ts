import { type Page, type Locator, expect } from '@playwright/test';
import { awaitBundle, awaitFixtureBuilt, BUNDLE_POLLING_MS, type Bundle } from '../bundle';

/**
 * A box in viewport coordinates.
 */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * The boxes of the comment box, the error popup and a cell, read in one evaluation. A popup that is hidden
 * reads `null`.
 */
export interface PopupBoxes {
  comment: Box | null;
  error: Box | null;
  cell: Box | null;
  grid: Box;
}

/**
 * The in-page state the fixture keeps.
 */
interface CommentPopupWindow {
  htValidated?: boolean;
  htPageKeys: Array<{ key: string, defaultPrevented: boolean }>;
  hot: {
    selectCell(row: number, col: number): void;
    deselectCell(): void;
    scrollViewportTo(options: { row?: number, col?: number, verticalSnap?: 'top' | 'bottom' }): boolean;
    getCellMeta(row: number, col: number): Record<string, unknown>;
    setCellMeta(row: number, col: number, key: string, value: unknown): void;
    render(): void;
    isRtl(): boolean;
    view: { getFirstRenderedVisibleRow(): number | null };
    getPlugin(name: 'comments'): { showAtCell(row: number, col: number): boolean };
  };
}

/**
 * Page Object for the comment-popup fixture: a grid with comments and `validationMessages` on, where cell
 * (0, 0) holds both an invalid value and a comment, and cells (2, 1) and (3, 1) hold a comment only.
 */
export class CommentPopupPage {
  readonly page: Page;
  readonly theme: string;
  readonly bundle: Bundle;

  constructor(page: Page, theme = 'main', bundle: Bundle = 'umd') {
    this.page = page;
    this.theme = theme;
    this.bundle = bundle;
  }

  /**
   * Navigate to the fixture and wait until its cells are validated.
   *
   * @param options.direction `rtl` builds a right-to-left grid.
   * @param options.messages `off` turns the error popup off.
   * @param options.outsideClickDeselects `off` keeps the selection on a press outside the grid.
   * @param options.frozen `on` freezes the first column, widens the columns, and adds the invalid Note cell
   * (1, 2) with a comment.
   */
  async goto(options: {
    direction?: 'ltr' | 'rtl',
    messages?: 'on' | 'off',
    outsideClickDeselects?: 'on' | 'off',
    frozen?: 'on' | 'off',
  } = {}): Promise<void> {
    await this.page.goto(
      `/tests/fixtures/demo/comment-popup.html?theme=${this.theme}&bundle=${this.bundle}` +
      `&direction=${options.direction ?? 'ltr'}&messages=${options.messages ?? 'on'}` +
      `&outsideClickDeselects=${options.outsideClickDeselects ?? 'on'}&frozen=${options.frozen ?? 'off'}`);
    await awaitBundle(this.page);
    await awaitFixtureBuilt(this.page);
    await this.page.waitForFunction(
      () => (window as unknown as CommentPopupWindow).htValidated === true,
      undefined,
      { polling: BUNDLE_POLLING_MS },
    );
    await expect(this.cell(0, 0)).toBeVisible();
  }

  /**
   * A data cell of the master table, by visual row and column.
   */
  cell(row: number, col: number): Locator {
    return this.page.getByTestId('grid').locator('.ht_master').getByTestId(`cell-${row}-${col}`);
  }

  /**
   * The comment box.
   */
  comment(): Locator {
    return this.page.locator('.htCommentsContainer .htComments');
  }

  /**
   * The comment's text field.
   */
  commentField(): Locator {
    return this.page.locator('.htCommentsContainer .htCommentTextArea');
  }

  /**
   * The error popup.
   */
  errorPopup(): Locator {
    return this.page.locator('.htValidationMessage');
  }

  /**
   * A field outside the grid.
   */
  outsideField(): Locator {
    return this.page.getByTestId('outside-field');
  }

  /**
   * Selects a cell through the API, which hands the grid the keyboard.
   */
  async selectCell(row: number, col: number): Promise<void> {
    await this.page.evaluate(([r, c]) => {
      (window as unknown as CommentPopupWindow).hot.selectCell(r, c);
    }, [row, col]);
  }

  /**
   * Selects a cell through the API without scrolling the viewport to it.
   */
  async selectCellWithoutScroll(row: number, col: number): Promise<void> {
    await this.page.evaluate(([r, c]) => {
      (window as unknown as CommentPopupWindow).hot.selectCell(r, c, r, c, false);
    }, [row, col]);
  }

  /**
   * Opens a cell's comment through the API.
   */
  async showCommentThroughApi(row: number, col: number): Promise<void> {
    await this.page.evaluate(([r, c]) => {
      (window as unknown as CommentPopupWindow).hot.getPlugin('comments').showAtCell(r, c);
    }, [row, col]);
  }

  /**
   * Moves the pointer to the page's top-left corner, away from the grid and its popups.
   */
  async parkPointer(): Promise<void> {
    await this.page.mouse.move(1, 1);
  }

  /**
   * Every `keydown` that reached the page's document, in order.
   */
  async pageKeys(): Promise<Array<{ key: string, defaultPrevented: boolean }>> {
    return this.page.evaluate(() => [...(window as unknown as CommentPopupWindow).htPageKeys]);
  }

  /**
   * Gives a cell's comment a saved size.
   */
  async setCommentSize(row: number, col: number, width: number, height: number): Promise<void> {
    await this.page.evaluate(([r, c, w, h]) => {
      const { hot } = window as unknown as CommentPopupWindow;
      const comment = hot.getCellMeta(r, c).comment as Record<string, unknown>;

      hot.setCellMeta(r, c, 'comment', { ...comment, style: { width: w, height: h } });
      hot.render();
    }, [row, col, width, height]);
  }

  /**
   * The size saved in a cell's comment.
   */
  async savedCommentSize(row: number, col: number): Promise<unknown> {
    return this.page.evaluate(([r, c]) => {
      const comment = (window as unknown as CommentPopupWindow).hot.getCellMeta(r, c).comment as
        Record<string, unknown> | undefined;

      return comment?.style;
    }, [row, col]);
  }

  /**
   * Reads the boxes of the comment's text field, the comment's whole box, the error popup, a cell and the grid's
   * root in one evaluation.
   */
  async boxes(row: number, col: number): Promise<PopupBoxes> {
    return this.page.evaluate(([r, c]) => {
      const read = (element: Element | null): Box | null => {
        if (!element || element.getClientRects().length === 0) {
          return null;
        }

        const { left, top, right, bottom } = element.getBoundingClientRect();

        return { left, top, right, bottom };
      };
      const error = document.querySelector('.htValidationMessage') as HTMLElement | null;

      return {
        comment: read(document.querySelector('.htCommentsContainer .htCommentTextArea')),
        error: error && !error.hidden ? read(error) : null,
        cell: read(document.querySelector(`[data-testid="grid"] .ht_master [data-testid="cell-${r}-${c}"]`)),
        grid: read(document.querySelector('[data-testid="grid"]'))!,
      };
    }, [row, col]);
  }

  /**
   * The theme's gap (`--ht-gap-size`) in pixels, resolved on the grid's root.
   */
  async gapSize(): Promise<number> {
    return this.page.getByTestId('grid').evaluate((grid) => {
      const probe = grid.ownerDocument.createElement('div');

      probe.style.width = 'var(--ht-gap-size)';
      grid.appendChild(probe);

      const width = probe.getBoundingClientRect().width;

      probe.remove();

      return width;
    });
  }

  /**
   * Scrolls the grid's holder by a few pixels, keeping the first rows rendered, and waits for the scroll.
   */
  async nudgeGridScroll(pixels: number): Promise<void> {
    const holder = this.page.locator('[data-testid="grid"] .ht_master .wtHolder');
    const before = await holder.evaluate(element => element.scrollTop);

    await holder.evaluate((element, px) => {
      element.scrollTop += px;
    }, pixels);
    await expect.poll(() => holder.evaluate(element => element.scrollTop)).toBe(before + pixels);
  }

  /**
   * Turns the mouse wheel over the grid by a number of pixels, where the pointer rests, and waits for the holder
   * to scroll by them.
   */
  async wheelGrid(pixels: number): Promise<void> {
    const holder = this.page.locator('[data-testid="grid"] .ht_master .wtHolder');
    const before = await holder.evaluate(element => element.scrollTop);

    await this.page.mouse.wheel(0, pixels);
    await expect.poll(() => holder.evaluate(element => element.scrollTop)).toBe(before + pixels);
  }

  /**
   * Reads whether the error popup and the comment are shown.
   */
  async popupsShown(): Promise<{ error: boolean, comment: boolean }> {
    return {
      error: await this.errorPopup().isVisible(),
      comment: await this.comment().isVisible(),
    };
  }

  /**
   * Scrolls the grid's holder toward the inline end by a number of pixels (a negative number scrolls back), in
   * either direction of the layout, and waits for the scroll.
   */
  async nudgeGridScrollInline(pixels: number): Promise<void> {
    const holder = this.page.locator('[data-testid="grid"] .ht_master .wtHolder');
    const rtl = await this.page.evaluate(() => (window as unknown as CommentPopupWindow).hot.isRtl());
    const sign = rtl ? -1 : 1;
    const before = await holder.evaluate(element => element.scrollLeft);

    await holder.evaluate((element, px) => {
      element.scrollLeft += px;
    }, pixels * sign);
    await expect.poll(() => holder.evaluate(element => element.scrollLeft)).toBe(before + (pixels * sign));
  }

  /**
   * Scrolls the grid's holder down until the first rendered row is past the given one, and waits for that draw.
   */
  async scrollGridPastRow(row: number): Promise<void> {
    await this.page.evaluate((r) => {
      (window as unknown as CommentPopupWindow).hot.scrollViewportTo({ row: r + 20, verticalSnap: 'top' });
    }, row);
    await expect.poll(() => this.page.evaluate(() => {
      return (window as unknown as CommentPopupWindow).hot.view.getFirstRenderedVisibleRow() ?? -1;
    })).toBeGreaterThan(row);
  }
}
