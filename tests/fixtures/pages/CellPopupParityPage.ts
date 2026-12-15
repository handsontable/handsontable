import { expect, type Locator } from '@playwright/test';
import { CommentPopupPage, type Box } from './CommentPopupPage';

/**
 * What a cell holds: an invalid value and a comment (`stack`), an invalid value alone (`error`), or a comment on
 * a valid value (`comment`).
 */
export type ParityVariant = 'stack' | 'error' | 'comment';

/**
 * The grid of the parity window: the cell's popups, the cell, and the cell before it in the column, read in one
 * evaluation.
 */
export interface ParityState {
  error: Box | null;
  comment: Box | null;
  cell: Box | null;
  cellBefore: Box | null;
}

/**
 * The popups of a cell, the cell, and the column header row on top of the grid.
 */
export interface ShortGridState {
  error: Box | null;
  comment: Box | null;
  cell: Box | null;
  header: Box | null;
}

/**
 * The cell each popup shows for, as `row,col`, or `null` while the popup is closed.
 */
export interface PopupOwners {
  error: string | null;
  comment: string | null;
}

interface ParityWindow {
  hot: {
    guid: string;
    rootDocument: Document;
    rootElement: HTMLElement;
    getCoords(element: Element): { row: number, col: number } | null;
    getCurrentThemeName(): string | undefined;
    useTheme(themeName: string): void;
    getSourceData(): unknown[][];
    loadData(data: unknown[][]): void;
    setDataAtCell(row: number, col: number, value: unknown): void;
    getCellMeta(row: number, col: number): { validator?: unknown };
    setCellMeta(row: number, col: number, key: string, value: unknown): void;
    selectCell(row: number, col: number): void;
    scrollViewportTo(options: { row?: number, col?: number, verticalSnap?: 'top' | 'bottom' }): boolean;
    updateSettings(settings: Record<string, unknown>): void;
    getCell(row: number, col: number, topmost?: boolean): HTMLElement | null;
    getPlugin(name: 'comments'): {
      setCommentAtCell(row: number, col: number, value: string): void,
      removeCommentAtCell(row: number, col: number): void,
      range: { from?: { row: number, col: number } },
    };
    getPlugin(name: 'undoRedo'): {
      isUndoAvailable(): boolean;
      isRedoAvailable(): boolean;
      undo(): void;
      redo(): void;
    };
  };
}

/**
 * The parity matrix's page: the comment-popup fixture with one more cell, (PARITY_CELL), set up for a variant
 * through the API. The cell sits below row 0, so a hidden row has a visible cell before it, and away from the
 * cells the fixture fills.
 */
export class CellPopupParityPage extends CommentPopupPage {
  static readonly CELL = [2, 0] as const;

  /**
   * Fills a cell for a variant: an invalid value, a comment, or both. A valid value and no comment replace what the
   * variant does not hold. The parity cell and the quantity column's values (1 and 500) are the default.
   */
  async setUpVariant(
    variant: ParityVariant,
    [row, col]: readonly [number, number] = CellPopupParityPage.CELL,
    values: { valid: unknown, invalid: unknown } = { valid: 1, invalid: 500 },
  ): Promise<void> {
    await this.page.evaluate(([r, c, v, valid, invalid]) => {
      const { hot } = window as unknown as ParityWindow;
      const comments = hot.getPlugin('comments');

      hot.setDataAtCell(r as number, c as number, v === 'comment' ? valid : invalid);

      if (v === 'error') {
        comments.removeCommentAtCell(r as number, c as number);
      } else {
        comments.setCommentAtCell(r as number, c as number, 'Count the boxes again.');
      }
    }, [row, col, variant, values.valid, values.invalid] as const);

    if (variant === 'comment') {
      await expect(this.cell(row, col)).not.toHaveClass(/htInvalid/);
    } else {
      await expect(this.cell(row, col)).toHaveClass(/htInvalid/);
    }
  }

  /**
   * Scrolls the grid's holder through the API until the cell is drawn, with no pointer involved.
   */
  async scrollGridToCell(row: number, col: number): Promise<void> {
    await this.page.evaluate(([r, c]) => {
      (window as unknown as ParityWindow).hot.scrollViewportTo({ row: r, col: c, verticalSnap: 'bottom' });
    }, [row, col]);
    await expect(this.cell(row, col)).toBeVisible();
  }

  /**
   * Gives a cell the quantity validator of column 0, so a value of 500 makes it invalid.
   */
  async validateLikeQty(row: number, col: number): Promise<void> {
    await this.page.evaluate(([r, c]) => {
      const { hot } = window as unknown as ParityWindow;

      hot.setCellMeta(r, c, 'validator', hot.getCellMeta(0, 0).validator);
    }, [row, col]);
  }

  /**
   * Adds a text field before the grid and one after it, so a Tab from the first or a Shift+Tab from the second
   * enters the grid.
   */
  async addFieldsAroundGrid(): Promise<{ above: Locator, below: Locator }> {
    await this.page.evaluate(() => {
      const host = document.querySelector('[data-testid="grid-host"]')!;
      const above = document.createElement('input');
      const below = document.createElement('input');

      above.setAttribute('data-testid', 'field-above');
      above.setAttribute('aria-label', 'Field above');
      below.setAttribute('data-testid', 'field-below');
      below.setAttribute('aria-label', 'Field below');
      host.before(above);
      host.after(below);
    });

    return { above: this.page.getByTestId('field-above'), below: this.page.getByTestId('field-below') };
  }

  /**
   * Keeps the selection on the edited cell when Enter commits a value.
   */
  async stayOnEnter(): Promise<void> {
    await this.page.evaluate(() => {
      (window as unknown as ParityWindow).hot.updateSettings({ enterMoves: { row: 0, col: 0 } });
    });
  }

  /**
   * Gives the parity cell a valid quantity, with a comment or without one.
   */
  async setUpValidCell(withComment: boolean): Promise<void> {
    const [row, col] = CellPopupParityPage.CELL;

    await this.page.evaluate(([r, c, comment]) => {
      const { hot } = window as unknown as ParityWindow;
      const comments = hot.getPlugin('comments');

      hot.setDataAtCell(r as number, c as number, 1);

      if (comment) {
        comments.setCommentAtCell(r as number, c as number, 'Count the boxes again.');
      } else {
        comments.removeCommentAtCell(r as number, c as number);
      }
    }, [row, col, withComment] as const);

    await expect(this.cell(row, col)).not.toHaveClass(/htInvalid/);
  }

  /**
   * Scrolls the window so that a cell's top edge sits `offset` pixels below the window's top edge, and waits for
   * the scroll to land.
   */
  async scrollCellToWindowTop(row: number, col: number, offset: number): Promise<void> {
    const target = await this.cell(row, col).evaluate((cell, gap) => {
      return Math.round(cell.getBoundingClientRect().top + window.scrollY - gap);
    }, offset);

    await this.page.evaluate(top => window.scrollTo(0, top), target);
    await expect.poll(() => this.page.evaluate(() => Math.round(window.scrollY))).toBe(target);
  }

  /**
   * Hides the parity cell's row, or shows it again.
   */
  async setRowHidden(hidden: boolean): Promise<void> {
    const [row] = CellPopupParityPage.CELL;

    await this.page.evaluate(([r, h]) => {
      (window as unknown as ParityWindow).hot.updateSettings({ hiddenRows: { rows: h ? [r] : [] } });
    }, [row, hidden] as const);
  }

  /**
   * Sets the grid's theme again (`useTheme()`), which fires `afterSetTheme` as a switch to another theme does,
   * and keeps the look of the page.
   */
  async switchTheme(): Promise<void> {
    await this.page.evaluate(() => {
      const { hot } = window as unknown as ParityWindow;

      hot.useTheme(hot.getCurrentThemeName()!);
    });
  }

  /**
   * Loads a copy of the grid's data (`loadData()`), which drops the cell meta the API wrote: the parity cell's
   * comment and its invalid state.
   */
  async loadSameData(): Promise<void> {
    await this.page.evaluate(() => {
      const { hot } = window as unknown as ParityWindow;

      hot.loadData(hot.getSourceData().map(row => [...row]));
    });
  }

  /**
   * Undoes every step, or redoes every step, through the API.
   */
  async undoAll(direction: 'undo' | 'redo'): Promise<void> {
    await this.page.evaluate((way) => {
      const undoRedo = (window as unknown as ParityWindow).hot.getPlugin('undoRedo');

      while (way === 'undo' ? undoRedo.isUndoAvailable() : undoRedo.isRedoAvailable()) {
        undoRedo[way]();
      }
    }, direction);
  }

  /**
   * Scrolls the grid's own holder to a block offset.
   */
  async scrollGrid(top: number): Promise<void> {
    await this.page.evaluate((offset) => {
      document.querySelector<HTMLElement>('[data-testid="grid"] .ht_master .wtHolder')!.scrollTop = offset;
    }, top);
  }

  /**
   * Waits for two animation frames, the bounded settle a negative assertion stands beside.
   */
  async settleFrames(): Promise<void> {
    await this.page.evaluate(() => new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    }));
  }

  /**
   * Reads the popups of the parity cell, the cell and the cell before it, in one evaluation.
   */
  async parityState(): Promise<ParityState> {
    const [row, col] = CellPopupParityPage.CELL;

    return this.page.evaluate(([r, c]) => {
      const { hot } = window as unknown as ParityWindow;
      const boxOf = (element: Element | null) => {
        if (!element || getComputedStyle(element).display === 'none' || (element as HTMLElement).hidden) {
          return null;
        }

        const { left, top, right, bottom } = element.getBoundingClientRect();

        return { left, top, right, bottom };
      };

      return {
        error: boxOf(hot.rootDocument.querySelector('.htValidationMessage')),
        comment: boxOf(hot.rootDocument.querySelector('.htCommentsContainer .htComments')),
        cell: boxOf(hot.getCell(r, c, true)),
        cellBefore: boxOf(hot.getCell(r - 1, c, true)),
      };
    }, [row, col] as const);
  }

  /**
   * Reads the popups, a cell, and the column header row drawn on top of the grid, in one evaluation.
   */
  async shortGridState(row: number, col: number): Promise<ShortGridState> {
    return this.page.evaluate(([r, c]) => {
      const { hot } = window as unknown as ParityWindow;
      const boxOf = (element: Element | null | undefined) => {
        if (!element || getComputedStyle(element).display === 'none' || (element as HTMLElement).hidden) {
          return null;
        }

        const { left, top, right, bottom } = element.getBoundingClientRect();

        return { left, top, right, bottom };
      };

      return {
        error: boxOf(hot.rootDocument.querySelector('.htValidationMessage')),
        comment: boxOf(hot.rootDocument.querySelector('.htCommentsContainer .htComments')),
        cell: boxOf(hot.getCell(r, c, true)),
        header: boxOf(hot.rootElement.querySelector('.ht_clone_top thead')),
      };
    }, [row, col] as const);
  }

  /**
   * Reads the cell each popup shows for: the cell the error popup is linked to (`aria-describedby`), and the
   * comment's range. A closed popup reads `null`.
   */
  async popupOwners(): Promise<PopupOwners> {
    return this.page.evaluate(() => {
      const { hot } = window as unknown as ParityWindow;
      const isShown = (element: Element | null) => element !== null &&
        getComputedStyle(element).display !== 'none' && !(element as HTMLElement).hidden &&
        element.getClientRects().length > 0;
      const linked = hot.rootDocument.querySelector(`[aria-describedby~="${hot.guid}-validation-message"]`);
      const errorCoords = linked && isShown(hot.rootDocument.querySelector('.htValidationMessage')) ?
        hot.getCoords(linked) : null;
      const { from } = hot.getPlugin('comments').range;
      const commentShown = isShown(hot.rootDocument.querySelector('.htCommentsContainer .htCommentTextArea'));

      return {
        error: errorCoords ? `${errorCoords.row},${errorCoords.col}` : null,
        comment: commentShown && from ? `${from.row},${from.col}` : null,
      };
    });
  }
}
