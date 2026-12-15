import { type Page, type Locator, type FrameLocator, expect } from '@playwright/test';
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
 * A popup's box, and where its visible part starts: the first row of pixels from its top, and the first
 * column of pixels from its inline start, where a hit test lands on the popup. Both read `null` when no point
 * on the scanned line hits it.
 */
export interface PopupView {
  box: Box;
  visibleTop: number | null;
  visibleStart: number | null;
}

/**
 * A cell, the inner edges of the bands that cover the grid's scrolled part (the block-end edge of the column
 * header with the frozen rows, and the inline-end edge of the row header with the frozen columns), and how the
 * error popup and the comment show, read in one evaluation. A popup that is hidden reads `null`.
 */
export interface ClipState {
  cell: Box;
  bandTop: number;
  bandStart: number;
  error: PopupView | null;
  comment: PopupView | null;
}

/**
 * One change the stack recorder saw: whether the error popup and the comment show, and the comment's top edge,
 * after a task that changed any of them. Changes made in one task land in one entry.
 */
export interface StackChange {
  error: boolean;
  comment: boolean;
  commentTop: number | null;
}

/**
 * The error popup and the comment box of a stack, read in one evaluation: their boxes (`null` when hidden),
 * whether the error popup's content is taller than its box, the height of two lines of the comment's text with
 * its padding and borders, and the viewport's height.
 */
export interface StackState {
  error: Box | null;
  errorTitle: Box | null;
  comment: Box | null;
  errorScrolls: boolean;
  twoLinesHeight: number;
  errorMinHeight: number;
  viewportHeight: number;
}

/**
 * The in-page state the fixture keeps.
 */
interface CommentPopupWindow {
  htValidated?: boolean;
  htGridScrolls?: number;
  htPageKeys: Array<{ key: string, defaultPrevented: boolean }>;
  hot: {
    selectCell(row: number, col: number): void;
    deselectCell(): void;
    scrollViewportTo(options: { row?: number, col?: number, verticalSnap?: 'top' | 'bottom' }): boolean;
    getCellMeta(row: number, col: number): Record<string, unknown>;
    setCellMeta(row: number, col: number, key: string, value: unknown): void;
    render(): void;
    isRtl(): boolean;
    updateSettings(settings: Record<string, unknown>): void;
    setDataAtCell(row: number, col: number, value: unknown): void;
    view: { getFirstRenderedVisibleRow(): number | null, getFirstPartiallyVisibleRow(): number | null };
    addHook(name: string, callback: () => void): void;
    getPlugin(name: 'comments'): {
      showAtCell(row: number, col: number): boolean;
      removeCommentAtCell(row: number, col: number): void;
    };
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
  #mount: 'page' | 'shadow' | 'iframe' = 'page';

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
   * @param options.frozen `on` freezes the first row and the first column, widens the columns, and adds the
   * invalid Note cell (1, 2) with a comment.
   * @param options.stack `long` makes the grid 120px tall, gives (0, 0) a long error message and a long comment,
   * and selects (0, 0) on load.
   * @param options.mount `shadow` renders the grid in a shadow root, `iframe` in an iframe of the page.
   */
  async goto(options: {
    direction?: 'ltr' | 'rtl',
    messages?: 'on' | 'off',
    outsideClickDeselects?: 'on' | 'off',
    frozen?: 'on' | 'off',
    stack?: 'normal' | 'long',
    scroller?: 'on' | 'off',
    mount?: 'page' | 'shadow' | 'iframe',
  } = {}): Promise<void> {
    this.#mount = options.mount ?? 'page';
    await this.page.goto(
      `/tests/fixtures/demo/comment-popup.html?theme=${this.theme}&bundle=${this.bundle}` +
      `&direction=${options.direction ?? 'ltr'}&messages=${options.messages ?? 'on'}` +
      `&outsideClickDeselects=${options.outsideClickDeselects ?? 'on'}&frozen=${options.frozen ?? 'off'}` +
      `&stack=${options.stack ?? 'normal'}&scroller=${options.scroller ?? 'off'}&mount=${this.#mount}`);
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
   * The frame the grid renders in: the page, or the iframe with `mount: 'iframe'`.
   */
  root(): Page | FrameLocator {
    return this.#mount === 'iframe' ? this.page.frameLocator('[data-testid="frame"]') : this.page;
  }

  /**
   * A data cell of the master table, by visual row and column.
   */
  cell(row: number, col: number): Locator {
    return this.root().getByTestId('grid').locator('.ht_master').getByTestId(`cell-${row}-${col}`);
  }

  /**
   * A cell of the frozen first column, as the grid draws it on top of the master cell under it.
   */
  frozenColumnCell(row: number): Locator {
    return this.page.getByTestId('grid').locator('.ht_clone_inline_start').getByTestId(`cell-${row}-0`);
  }

  /**
   * Gives every column the same width, so the grid scrolls sideways.
   */
  async setColumnWidths(width: number): Promise<void> {
    await this.page.evaluate((w) => {
      (window as unknown as CommentPopupWindow).hot.updateSettings({ colWidths: w });
    }, width);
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
   * The message part of the error popup, the part that scrolls in a capped popup.
   */
  errorMessage(): Locator {
    return this.page.locator('.htValidationMessage__message');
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
   * Moves the selection to a cell with a key: selects the cell below it through the API, then presses ArrowUp.
   * Only a key opens the popups of a cell at once; an API selection opens nothing.
   */
  async selectCellWithKey(row: number, col: number): Promise<void> {
    await this.selectCell(row + 1, col);
    await this.page.keyboard.press('ArrowUp');
    await expect(this.cell(row, col)).toBeFocused();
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
   * Scrolls the page, or the element around the grid (`scroller: 'on'`), to a block offset. The browser sends
   * the `scroll` event with its next frame, so read the result with a web-first wait.
   */
  async scrollOutsideGrid(target: 'window' | 'scroller', top: number): Promise<void> {
    await this.page.evaluate(([where, offset]) => {
      if (where === 'window') {
        window.scrollTo(0, offset as number);
      } else {
        document.querySelector('[data-testid="scroller"]')!.scrollTop = offset as number;
      }
    }, [target, top] as const);
  }

  /**
   * Drops the selection through the API, so the popups of the selected cell close and a hover can open them.
   */
  async deselect(): Promise<void> {
    await this.page.evaluate(() => (window as unknown as CommentPopupWindow).hot.deselectCell());
  }

  /**
   * Removes the comment of a cell through the API, so the cell's error popup shows alone.
   */
  async removeComment(row: number, col: number): Promise<void> {
    await this.page.evaluate(([r, c]) => {
      (window as unknown as CommentPopupWindow).hot.getPlugin('comments').removeCommentAtCell(r, c);
    }, [row, col]);
  }

  /**
   * The scroll offsets inside the error popup's message and the comment's textarea, read in one evaluation after the grid
   * rendered and two animation frames passed, so a placement the render or the frames made has run.
   */
  async popupScrollTopsAfterRender(): Promise<{ error: number, comment: number }> {
    return this.page.evaluate(async() => {
      (window as unknown as CommentPopupWindow).hot.render();
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));

      return {
        error: (document.querySelector('.htValidationMessage__message') as HTMLElement).scrollTop,
        comment: (document.querySelector('.htCommentsContainer .htCommentTextArea') as HTMLElement).scrollTop,
      };
    });
  }

  /**
   * The scroll offsets inside the error popup's message and the comment's textarea.
   */
  async popupScrollTops(): Promise<{ error: number, comment: number }> {
    return this.page.evaluate(() => ({
      error: (document.querySelector('.htValidationMessage__message') as HTMLElement).scrollTop,
      comment: (document.querySelector('.htCommentsContainer .htCommentTextArea') as HTMLElement).scrollTop,
    }));
  }

  /**
   * Checks whether the comment's textarea is what the pointer hits at its own center, so no other popup covers it.
   */
  async isCommentFieldOnTop(): Promise<boolean> {
    return this.page.evaluate(() => {
      const field = document.querySelector('.htCommentsContainer .htCommentTextArea') as HTMLElement | null;

      if (!field || field.getClientRects().length === 0) {
        return false;
      }

      const { left, top, width, height } = field.getBoundingClientRect();

      return width > 0 && height > 0 && document.elementFromPoint(left + (width / 2), top + (height / 2)) === field;
    });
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
   * Reads the cell, the band edges and how the popups show (`ClipState`). The visible part of a popup is found by
   * hit tests, one pixel apart, along the popup's middle: a part a band cuts away is not hit, so the read also
   * proves that part does not catch the pointer.
   */
  async clipState(row: number, col: number): Promise<ClipState> {
    return this.page.evaluate(([r, c]) => {
      const rtl = (window as unknown as CommentPopupWindow).hot.isRtl();
      const read = (element: Element): Box => {
        const { left, top, right, bottom } = element.getBoundingClientRect();

        return { left, top, right, bottom };
      };
      const hits = (element: Element, x: number, y: number): boolean => document.elementsFromPoint(x, y)
        .some(target => target === element || element.contains(target));
      const view = (element: Element | null): { box: Box, visibleTop: number | null, visibleStart: number | null } | null => {
        if (!element || element.getClientRects().length === 0 || (element as HTMLElement).hidden) {
          return null;
        }

        const box = read(element);
        const middleX = (box.left + box.right) / 2;
        let visibleTop: number | null = null;

        for (let y = Math.floor(box.top); y <= Math.ceil(box.bottom); y++) {
          if (hits(element, middleX, y)) {
            visibleTop = y;
            break;
          }
        }

        const middleY = ((visibleTop ?? box.top) + box.bottom) / 2;
        let visibleStart: number | null = null;

        if (rtl) {
          for (let x = Math.ceil(box.right); x >= Math.floor(box.left); x--) {
            if (hits(element, x, middleY)) {
              visibleStart = x;
              break;
            }
          }
        } else {
          for (let x = Math.floor(box.left); x <= Math.ceil(box.right); x++) {
            if (hits(element, x, middleY)) {
              visibleStart = x;
              break;
            }
          }
        }

        return { box, visibleTop, visibleStart };
      };
      const top = document.querySelector('[data-testid="grid"] .ht_clone_top')!.getBoundingClientRect();
      const start = document.querySelector('[data-testid="grid"] .ht_clone_inline_start')!.getBoundingClientRect();

      return {
        cell: read(document.querySelector(`[data-testid="grid"] .ht_master [data-testid="cell-${r}-${c}"]`)!),
        bandTop: top.bottom,
        bandStart: rtl ? start.left : start.right,
        error: view(document.querySelector('.htValidationMessage')),
        comment: view(document.querySelector('.htCommentsContainer .htComments')),
      };
    }, [row, col]);
  }

  /**
   * Reads the error popup, its title, and the comment box of the stack (`StackState`). The error popup's minimum is
   * its title and two lines of its message, with the message's top margin and the popup's padding and borders.
   */
  async stackState(): Promise<StackState> {
    return this.page.evaluate(() => {
      const read = (element: Element | null): Box | null => {
        if (!element || element.getClientRects().length === 0) {
          return null;
        }

        const { left, top, right, bottom } = element.getBoundingClientRect();

        return { left, top, right, bottom };
      };
      const error = document.querySelector('.htValidationMessage') as HTMLElement | null;
      const title = document.querySelector('.htValidationMessage__title') as HTMLElement | null;
      const message = document.querySelector('.htValidationMessage__message') as HTMLElement | null;
      const field = document.querySelector('.htCommentsContainer .htCommentTextArea') as HTMLTextAreaElement | null;
      const sides = ['paddingTop', 'paddingBottom', 'borderTopWidth', 'borderBottomWidth'] as const;
      const style = field ? getComputedStyle(field) : null;
      const chrome = style ? sides.reduce((sum, key) => sum + parseFloat(style[key]), 0) : 0;
      const shown = !!error && !error.hidden;
      let errorMinHeight = 0;

      if (shown && title && message) {
        const errorStyle = getComputedStyle(error);
        const messageStyle = getComputedStyle(message);

        errorMinHeight = Math.ceil(sides.reduce((sum, key) => sum + parseFloat(errorStyle[key]), 0) +
          title.getBoundingClientRect().height + parseFloat(messageStyle.marginTop) +
          (parseFloat(messageStyle.lineHeight) * 2));
      }

      return {
        error: shown ? read(error) : null,
        errorTitle: shown ? read(title) : null,
        comment: read(field),
        errorScrolls: shown && !!message && message.scrollHeight > message.clientHeight + 1,
        twoLinesHeight: style ? Math.ceil((parseFloat(style.lineHeight) * 2) + chrome) : 0,
        errorMinHeight,
        viewportHeight: document.documentElement.clientHeight,
      };
    });
  }

  /**
   * Reads where the error popup's message ends against the popup's inner border edges, and where its scrollbar
   * sits: `scrollbarWidth` is the message's `offsetWidth` less its `clientWidth` and borders (0 for an overlay
   * scrollbar), and `scrollbarSide` is the side `clientLeft` puts it on. It also reads the block axis: the popup's
   * inner bottom edge and bottom padding, the message's box and block paddings, the title's bottom edge, and the
   * message's scroll offset and range.
   */
  async errorScrollbarEdge(): Promise<{
    popupInnerLeft: number, popupInnerRight: number, messageLeft: number, messageRight: number,
    scrollbarWidth: number, scrollbarSide: 'left' | 'right' | 'none', scrolls: boolean,
    popupInnerBottom: number, popupPaddingBottom: number, messageTop: number, messageBottom: number,
    messagePaddingTop: number, messagePaddingBottom: number, titleBottom: number, scrollTop: number,
    scrollRange: number,
  }> {
    return this.page.evaluate(() => {
      const popup = document.querySelector('.htValidationMessage') as HTMLElement;
      const message = popup.querySelector('.htValidationMessage__message') as HTMLElement;
      const title = popup.querySelector('.htValidationMessage__title') as HTMLElement;
      const popupRect = popup.getBoundingClientRect();
      const popupStyle = getComputedStyle(popup);
      const messageRect = message.getBoundingClientRect();
      const messageStyle = getComputedStyle(message);
      const borderLeft = parseFloat(messageStyle.borderLeftWidth);
      const borders = borderLeft + parseFloat(messageStyle.borderRightWidth);
      const scrollbarWidth = message.offsetWidth - message.clientWidth - borders;
      let scrollbarSide: 'left' | 'right' | 'none' = 'none';

      if (scrollbarWidth > 0) {
        scrollbarSide = message.clientLeft > Math.round(borderLeft) ? 'left' : 'right';
      }

      return {
        popupInnerLeft: popupRect.left + parseFloat(popupStyle.borderLeftWidth),
        popupInnerRight: popupRect.right - parseFloat(popupStyle.borderRightWidth),
        messageLeft: messageRect.left,
        messageRight: messageRect.right,
        scrollbarWidth,
        scrollbarSide,
        scrolls: message.scrollHeight > message.clientHeight + 1,
        popupInnerBottom: popupRect.bottom - parseFloat(popupStyle.borderBottomWidth),
        popupPaddingBottom: parseFloat(popupStyle.paddingBottom),
        messageTop: messageRect.top,
        messageBottom: messageRect.bottom,
        messagePaddingTop: parseFloat(messageStyle.paddingTop),
        messagePaddingBottom: parseFloat(messageStyle.paddingBottom),
        titleBottom: title.getBoundingClientRect().bottom,
        scrollTop: message.scrollTop,
        scrollRange: message.scrollHeight - message.clientHeight,
      };
    });
  }

  /**
   * Scrolls the error popup's message to a fraction of its scroll range (0 is the top, 1 the end).
   *
   * @param {number} fraction The part of the range to scroll to.
   */
  async scrollErrorMessageTo(fraction: number): Promise<void> {
    await this.page.evaluate((part) => {
      const message = document.querySelector('.htValidationMessage__message') as HTMLElement;

      message.scrollTop = Math.round((message.scrollHeight - message.clientHeight) * part);
    }, fraction);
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
   * Turns the mouse wheel over the grid by a number of pixels down (a negative number scrolls up), where the
   * pointer rests, and waits for the holder to scroll by them.
   */
  async wheelGrid(pixels: number): Promise<void> {
    const holder = this.page.locator('[data-testid="grid"] .ht_master .wtHolder');
    const before = await holder.evaluate(element => element.scrollTop);

    await this.page.mouse.wheel(0, pixels);
    await expect.poll(() => holder.evaluate(element => element.scrollTop)).toBe(before + pixels);
  }

  /**
   * Reads whether the grid is laid out right to left.
   */
  async isRtl(): Promise<boolean> {
    return this.page.evaluate(() => (window as unknown as CommentPopupWindow).hot.isRtl());
  }

  /**
   * Turns the mouse wheel over the grid by a number of pixels toward the inline end (a negative number scrolls
   * back), in either direction of the layout, where the pointer rests, and waits for the holder to scroll by them.
   */
  async wheelGridInline(pixels: number): Promise<void> {
    const holder = this.page.locator('[data-testid="grid"] .ht_master .wtHolder');
    const sign = await this.isRtl() ? -1 : 1;
    const before = await holder.evaluate(element => element.scrollLeft);

    await this.page.mouse.wheel(pixels * sign, 0);
    await expect.poll(() => holder.evaluate(element => element.scrollLeft)).toBe(before + (pixels * sign));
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
   * Sets the comments' `displayDelay` through `updateSettings()`.
   */
  async setCommentDisplayDelay(delay: number): Promise<void> {
    await this.page.evaluate((ms) => {
      (window as unknown as CommentPopupWindow).hot.updateSettings({ comments: { displayDelay: ms } });
    }, delay);
  }

  /**
   * Writes a value to a cell through the API, so its validator runs.
   */
  async setValue(row: number, col: number, value: unknown): Promise<void> {
    await this.page.evaluate(([r, c, v]) => {
      (window as unknown as CommentPopupWindow).hot.setDataAtCell(r as number, c as number, v);
    }, [row, col, value] as const);
  }

  /**
   * Starts recording the stack of the error popup and the comment. A `MutationObserver` notes that the page
   * changed, and a message posted to the page's own `MessageChannel` reads the state when the task that changed
   * it ends - the browser paints only between tasks, so this is what the user can see. A reading that differs
   * from the last one is kept: whether each popup shows, and where the comment's top edge is.
   */
  async startStackRecorder(): Promise<void> {
    await this.page.evaluate(() => {
      const target = window as unknown as {
        htStackChanges: unknown[],
        htStackObserver?: MutationObserver,
      };
      const read = () => {
        const error = document.querySelector('.htValidationMessage') as HTMLElement | null;
        const comment = document.querySelector('.htCommentsContainer .htComments');
        const field = document.querySelector('.htCommentsContainer .htCommentTextArea');
        const commentShown = comment !== null && comment.getClientRects().length > 0;

        return {
          error: error !== null && !error.hidden && error.getClientRects().length > 0,
          comment: commentShown,
          commentTop: commentShown && field ? Math.round(field.getBoundingClientRect().top) : null,
        };
      };
      const channel = new MessageChannel();
      let last = JSON.stringify(read());
      let pending = false;

      channel.port1.onmessage = () => {
        pending = false;

        const state = read();
        const key = JSON.stringify(state);

        if (key !== last) {
          last = key;
          target.htStackChanges.push(state);
        }
      };

      target.htStackChanges = [];
      target.htStackObserver?.disconnect();
      target.htStackObserver = new MutationObserver(() => {
        if (!pending) {
          pending = true;
          channel.port2.postMessage(null);
        }
      });
      target.htStackObserver.observe(document.body, {
        subtree: true, childList: true, attributes: true, attributeFilter: ['style', 'hidden', 'class'],
      });
    });
  }

  /**
   * Waits until the stack recorder (`startStackRecorder()`) has read the error popup and the comment both shown, or
   * both hidden, in its latest entry. A visibility assertion does not prove the recorder's task ran: on a busy
   * machine the next step of a test can close the popups before the recorder reads them.
   */
  async waitForStackRecorded(shown: boolean): Promise<void> {
    await expect.poll(() => this.page.evaluate(() => {
      const changes = (window as unknown as { htStackChanges: StackChange[] }).htStackChanges;
      const last = changes[changes.length - 1];

      return last ? last.error && last.comment : null;
    })).toBe(shown);
  }

  /**
   * Reads what the stack recorder saw since it started (`startStackRecorder()`).
   */
  async stackChanges(): Promise<StackChange[]> {
    return this.page.evaluate(() => (window as unknown as { htStackChanges: StackChange[] }).htStackChanges);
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

  /**
   * Rests the pointer on the grid: at the center of the first plain cell (no comment, a valid value) of the master
   * table below the column headers that no popup covers, moved `offset` pixels down (a negative number moves it
   * up). Where the pointer sits in its row decides which hover events a wheel over it sends between scroll steps.
   * `at` names the cell to rest on instead, so the rows a scroll moves under the pointer hold no comment and no
   * error.
   */
  async restPointerOnGrid(offset: number, at?: readonly [number, number]): Promise<void> {
    const point = await this.page.evaluate((testId) => {
      const cells = Array.from(document.querySelectorAll('[data-testid="grid"] .ht_master td'))
        .filter(cell => testId === null || cell.getAttribute('data-testid') === testId);
      const header = document.querySelector('[data-testid="grid"] .ht_clone_top')!.getBoundingClientRect();

      for (const cell of cells) {
        const { left, top, width, height } = cell.getBoundingClientRect();
        const x = left + (width / 2);
        const y = top + (height / 2);

        if (top >= header.bottom && !cell.classList.contains('htCommentCell') &&
            !cell.classList.contains('htInvalid') && document.elementFromPoint(x, y) === cell) {
          return { x, y };
        }
      }

      return null;
    }, at ? `cell-${at[0]}-${at[1]}` : null);

    if (!point) {
      throw new Error('No cell of the grid is free of the popups.');
    }

    await this.page.mouse.move(point.x, point.y + offset);
  }

  /**
   * Turns the mouse wheel where the pointer rests, by a number of pixels down (a negative number scrolls up), and
   * waits for the grid to handle the scroll: the holder at its new offset and an `afterScroll` after the wheel,
   * read in one evaluation.
   */
  async wheelGridAndDraw(pixels: number): Promise<void> {
    const read = () => this.page.evaluate(() => {
      const target = window as unknown as CommentPopupWindow;
      const holder = document.querySelector('[data-testid="grid"] .ht_master .wtHolder') as HTMLElement;

      if (target.htGridScrolls === undefined) {
        target.htGridScrolls = 0;
        target.hot.addHook('afterScroll', () => {
          target.htGridScrolls! += 1;
        });
      }

      return { top: holder.scrollTop, scrolls: target.htGridScrolls };
    });
    const before = await read();

    await this.page.mouse.wheel(0, pixels);
    await expect.poll(async() => {
      const after = await read();

      return after.top === before.top + pixels && after.scrolls > before.scrolls;
    }).toBe(true);
  }

  /**
   * Turns the mouse wheel where the pointer rests, by a number of pixels down (a negative number scrolls up), and
   * waits for the page to scroll by them.
   */
  async wheelPage(pixels: number): Promise<void> {
    const before = await this.page.evaluate(() => window.scrollY);

    await this.page.mouse.wheel(0, pixels);
    await expect.poll(() => this.page.evaluate(() => window.scrollY)).toBe(before + pixels);
  }

  /**
   * Scrolls the grid's holder back to its first row through the API, with no pointer involved, and waits for that
   * draw.
   */
  async scrollGridToTop(): Promise<void> {
    await this.page.evaluate(() => {
      (window as unknown as CommentPopupWindow).hot.scrollViewportTo({ row: 0, verticalSnap: 'top' });
    });
    await expect.poll(() => this.page.evaluate(() => {
      return (window as unknown as CommentPopupWindow).hot.view.getFirstPartiallyVisibleRow() ?? -1;
    })).toBe(0);
  }

  /**
   * Reads whether the error popup and the comment show, in one evaluation.
   */
  async popupsShown(): Promise<{ error: boolean, comment: boolean }> {
    return this.page.evaluate(() => {
      const error = document.querySelector('.htValidationMessage') as HTMLElement | null;
      const comment = document.querySelector('.htCommentsContainer .htComments');

      return {
        error: error !== null && !error.hidden && error.getClientRects().length > 0,
        comment: comment !== null && comment.getClientRects().length > 0,
      };
    });
  }
}
