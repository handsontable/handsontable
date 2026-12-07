import { type Locator, type Page, expect } from '@playwright/test';
import { awaitBundle } from '../bundle';

interface CommentsPluginHandle {
  showAtCell(row: number, column: number): boolean;
  getCommentMeta(row: number, column: number, property: string): unknown;
}

interface HandsontableFixture {
  getPlugin(name: 'Comments'): CommentsPluginHandle;
}

type FixtureWindow = Window & { hot: HandsontableFixture };

/**
 * A box read from `getBoundingClientRect()`, rounded to whole pixels.
 */
export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Page Object for the comments-editor-follow fixture: a grid with comments inside a centered, scrolling
 * `div`, in the direction the spec asks for (`?dir=`). It opens the comment editor through the plugin
 * API, scrolls the ancestor, and reads the cell's and the editor's boxes.
 */
export class CommentsEditorFollowPage {
  readonly page: Page;
  readonly theme: string;
  readonly bundle: string;

  constructor(page: Page, theme = 'main', bundle = 'umd') {
    this.page = page;
    this.theme = theme;
    this.bundle = bundle;
  }

  /**
   * Navigates in the given direction and waits for the bundle and the first data cell.
   */
  async goto(dir: 'ltr' | 'rtl'): Promise<void> {
    await this.page.goto(
      `/tests/fixtures/demo/comments-editor-follow.html?theme=${this.theme}&bundle=${this.bundle}&dir=${dir}`,
    );
    await awaitBundle(this.page);
    await expect(this.cell(0, 0)).toBeVisible();
  }

  /**
   * A data cell of the master table, by its fixture-owned test id.
   */
  cell(row: number, col: number): Locator {
    return this.page.getByTestId('grid').locator('.ht_master').getByTestId(`cell-${row}-${col}`);
  }

  /**
   * The comment editor's box (`.htComments`), which the plugin places.
   */
  editor(): Locator {
    return this.page.locator('.htComments');
  }

  /**
   * The comment editor's textarea.
   */
  textarea(): Locator {
    return this.page.locator('.htCommentTextArea');
  }

  /**
   * Opens the comment editor of a cell through the plugin API and waits until it is shown.
   */
  async showCommentAt(row: number, col: number): Promise<void> {
    await this.page.evaluate(([r, c]) => {
      (window as FixtureWindow).hot.getPlugin('Comments').showAtCell(r, c);
    }, [row, col]);
    await expect(this.editor()).toBeVisible();
  }

  /**
   * Scrolls the grid's scrolling ancestor to the given offset and waits two frames, so the `scroll`
   * event has been dispatched and handled.
   */
  async scrollAncestorTo(top: number): Promise<void> {
    await this.page.getByTestId('scroller').evaluate((scroller: HTMLElement, value: number) => {
      scroller.scrollTop = value;
    }, top);
    await this.#nextFrames();
  }

  /**
   * Waits two animation frames.
   */
  async #nextFrames(): Promise<void> {
    await this.page.evaluate(() => new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    }));
  }

  /**
   * The rounded viewport box of an element.
   */
  async box(locator: Locator): Promise<Box> {
    return locator.evaluate((element: Element) => {
      const rect = element.getBoundingClientRect();

      return {
        left: Math.round(rect.left),
        top: Math.round(rect.top),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
      };
    });
  }

  /**
   * Where the editor sits relative to a cell: the offset of its top-left corner from the cell's
   * top-left corner. A placement that follows the cell keeps it.
   */
  async editorOffsetFromCell(row: number, col: number): Promise<{ x: number; y: number }> {
    const cell = await this.box(this.cell(row, col));
    const editor = await this.box(this.editor());

    return { x: editor.left - cell.left, y: editor.top - cell.top };
  }

  /**
   * The size saved in a cell's comment meta (`style`), or `null` without one.
   */
  async savedCommentSize(row: number, col: number): Promise<unknown> {
    return this.page.evaluate(([r, c]) => (
      (window as FixtureWindow).hot.getPlugin('Comments').getCommentMeta(r, c, 'style') ?? null
    ), [row, col]);
  }
}
