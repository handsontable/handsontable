import { type Locator, type Page, expect } from '@playwright/test';
import { awaitBundle, type Bundle } from '../bundle';
import { COMBOBOX_LIST } from './ComboboxPage';

/**
 * What `goto()` takes: the direction of the page, what reserves room at the viewport's edges, who scrolls
 * the grid, and where the grid sits.
 */
export interface PopupViewportOptions {
  dir: 'ltr' | 'rtl';
  /**
   * `plain` reserves nothing, `gutter` is `scrollbar-gutter: stable both-edges`, `forced` is a vertical
   * scrollbar on a page too short to scroll.
   */
  layout?: 'plain' | 'gutter' | 'stable' | 'forced';
  /**
   * `grid` gives the grid its own size, `window` leaves the window to scroll its columns.
   */
  scroll?: 'grid' | 'window';
  /**
   * The grid's distance from the left edge of the page, in pixels.
   */
  x?: number;
  /**
   * The grid's distance from the top of the page, in pixels.
   */
  top?: number;
  /**
   * `absolute` takes the grid's box out of the flow, `flow` leaves it in, so content inserted above it moves
   * it and the browser keeps the page where the user looks by scrolling (scroll anchoring), `fixed` pins it to the
   * viewport, so a scroll of the window moves it on the page and not on the screen.
   */
  place?: 'absolute' | 'flow' | 'fixed';
  /**
   * `ancestor` puts the grid in a box 200px tall that clips it, so the grid's root shows only partly.
   */
  clip?: 'none' | 'ancestor';
  /**
   * The number of rows, 8 by default. A long grid scrolls its edited cell out of the rendered range.
   */
  rows?: number;
  /**
   * `handsontable` adds a sixth column, of the `handsontable` cell type.
   */
  extra?: 'none' | 'handsontable';
}

/**
 * A box in viewport coordinates, in CSS pixels.
 */
export interface ViewportBox {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/**
 * The reads that say what the page reserves: the window's sizes with and without its scrollbars, and
 * the box a `position: fixed` element is laid out in, measured with an empty probe.
 */
export interface ViewportReads {
  innerWidth: number;
  clientWidth: number;
  innerHeight: number;
  clientHeight: number;
  fixedLeft: number;
  fixedRight: number;
}

/**
 * The room around a cell and where its open editor list sits, in viewport coordinates.
 */
export interface ListFlipState {
  above: number;
  below: number;
  cellHeight: number;
  listHeight: number;
  flippedUp: boolean;
}

interface HotHandle {
  selectCell(row: number, col: number): boolean;
  scrollViewportTo(coords: { row?: number, col?: number }): boolean;
  updateSettings(settings: { width: string }): void;
  getPlugin(name: 'contextMenu' | 'comments' | 'dropdownMenu'): {
    open?(position: { top: number, left: number, width: number, height: number } | Event): void;
    close?(): void;
    hide?(): void;
    showAtCell?(row: number, col: number): boolean;
  };
  getActiveEditor(): {
    beginEditing(): void,
    finishEditing(restore?: boolean): void,
  };
}

type FixtureWindow = Window & { hot: HotHandle };

/**
 * What the init script of `trackObservers()` counts: the observers the page built, and every `error` event.
 */
interface ObserverTally {
  intersection: number;
  resize: number;
  errors: string[];
  frames: number;
}

type TalliedWindow = Window & { __observerTally?: ObserverTally };

const CONTEXT_MENU = '.htContextMenu:not([class*="htContextMenuSub_"]):not(.htGhostTable)';
const COLUMN_MENU = '.htDropdownMenu:not([class*="htDropdownMenuSub_"]):not(.htGhostTable)';
const COMMENT_EDITOR = '.htComments';
const COMMENT_TEXTAREA = '.htCommentTextArea';
const SUBMENU = '.htContextMenuSub_Alignment';
/**
 * The list of the open editor: the popup of the `autocomplete` and `dropdown` editors, or the nested grid of the
 * `handsontable` editor.
 */
const EDITOR_LIST = `.handsontableInputHolder:not(.ht_editor_hidden) ${COMBOBOX_LIST}`;
const MULTI_SELECT_LIST = '.ht-multi-select-editor';
const CONDITION_SELECT = '.htDropdownMenu .htFiltersMenuCondition .htUISelect';
const CONDITION_LIST = '.htFiltersConditionsMenu';
const EDITOR_INPUT = '.handsontableInputHolder:not(.ht_editor_hidden) .handsontableInput';

/**
 * Page object for `demo/popup-viewport.html`: a grid in an absolutely positioned box on a page whose
 * layout the spec chooses. It opens each popup (the comment editor, the autocomplete and multi-select
 * lists, the context menu and the column menu) and reads the popup's box, its cell's box, and the box
 * the viewport leaves for it, always in viewport coordinates and in one evaluation, so a scroll or a
 * re-render cannot land between two reads.
 */
export class PopupViewportPage {
  readonly page: Page;
  readonly theme: string;
  readonly bundle: Bundle;
  readonly grid: Locator;

  /**
   * Builds the page object for one theme and bundle.
   *
   * @param {Page} page The Playwright page.
   * @param {string} theme The active theme.
   * @param {Bundle} bundle The active bundle.
   */
  constructor(page: Page, theme = 'main', bundle: Bundle = 'umd') {
    this.page = page;
    this.theme = theme;
    this.bundle = bundle;
    this.grid = page.getByTestId('grid');
  }

  /**
   * Opens the fixture and waits for the bundle and the grid.
   *
   * @param {PopupViewportOptions} options The page layout.
   */
  async goto(options: PopupViewportOptions): Promise<void> {
    const query = new URLSearchParams({
      theme: this.theme,
      bundle: this.bundle,
      dir: options.dir,
      layout: options.layout ?? 'plain',
      scroll: options.scroll ?? 'grid',
      x: String(options.x ?? 20),
      top: String(options.top ?? 120),
      place: options.place ?? 'absolute',
      clip: options.clip ?? 'none',
      rows: String(options.rows ?? 8),
      extra: options.extra ?? 'none',
    });

    await this.page.goto(`/tests/fixtures/demo/popup-viewport.html?${query}`);
    await awaitBundle(this.page);

    const initError = await this.grid.getAttribute('data-init-error');

    if (initError) {
      throw new Error(`Fixture failed to build the grid: ${initError}`);
    }

    await expect(this.cell(0, 0)).toBeVisible();
  }

  /**
   * A data cell of the master table, by its fixture-owned test id.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   * @returns {Locator} The cell.
   */
  cell(row: number, col: number): Locator {
    return this.grid.locator('.ht_master').getByTestId(`cell-${row}-${col}`);
  }

  /**
   * Reads what the page reserves at the viewport's edges.
   *
   * @returns {Promise<ViewportReads>} The reads.
   */
  async viewportReads(): Promise<ViewportReads> {
    return this.page.evaluate(() => {
      const root = document.documentElement;
      const probe = document.createElement('div');

      probe.style.cssText = 'position: fixed; top: 0; left: 0; right: 0; height: 0; visibility: hidden;';
      root.appendChild(probe);

      const { left, right } = probe.getBoundingClientRect();

      probe.remove();

      return {
        innerWidth: window.innerWidth,
        clientWidth: root.clientWidth,
        innerHeight: window.innerHeight,
        clientHeight: root.clientHeight,
        fixedLeft: left,
        fixedRight: right,
      };
    });
  }

  /**
   * Waits until the page draws a vertical scrollbar, the precondition of every case here: Playwright's
   * headless Chromium hides the scrollbars unless the spec drops `--hide-scrollbars`.
   */
  async expectScrollbarDrawn(): Promise<void> {
    await expect.poll(async() => {
      const { innerWidth, clientWidth } = await this.viewportReads();

      return innerWidth - clientWidth;
    }).toBeGreaterThan(0);
  }

  /**
   * Counts the `IntersectionObserver` and `ResizeObserver` objects the page builds and the frames it draws, and collects
   * every window `error` event (the browser reports `ResizeObserver loop completed with undelivered notifications` there). Call it before
   * `goto()`: it is an init script.
   */
  async trackObservers(): Promise<void> {
    await this.page.addInitScript(() => {
      const tally: ObserverTally = { intersection: 0, resize: 0, errors: [], frames: 0 };
      const NativeIntersection = window.IntersectionObserver;
      const NativeResize = window.ResizeObserver;

      Object.assign(window, { __observerTally: tally });
      window.IntersectionObserver = class extends NativeIntersection {
        constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
          super(callback, options);
          tally.intersection += 1;
        }
      };
      window.ResizeObserver = class extends NativeResize {
        constructor(callback: ResizeObserverCallback) {
          super(callback);
          tally.resize += 1;
        }
      };
      window.addEventListener('error', (event) => {
        tally.errors.push(event.message);
      });

      const countFrame = () => {
        tally.frames += 1;
        requestAnimationFrame(countFrame);
      };

      requestAnimationFrame(countFrame);
    });
  }

  /**
   * Starts counting again from zero, and forgets the errors collected so far.
   */
  async resetObserverTally(): Promise<void> {
    await this.page.evaluate(() => {
      const tally = (window as TalliedWindow).__observerTally!;

      tally.intersection = 0;
      tally.resize = 0;
      tally.errors = [];
      tally.frames = 0;
    });
  }

  /**
   * What `trackObservers()` counted since the page loaded or since `resetObserverTally()`.
   *
   * @returns {Promise<ObserverTally>} The observers built, the error messages, and the frames drawn.
   */
  async observerTally(): Promise<ObserverTally> {
    return this.page.evaluate(() => {
      const { intersection, resize, errors, frames } = (window as TalliedWindow).__observerTally!;

      return { intersection, resize, errors: [...errors], frames };
    });
  }

  /**
   * Gives the grid's box a width of its own, and makes the grid fill it, so the box can narrow later.
   *
   * @param {number} width The box's width in pixels.
   */
  async sizeBox(width: number): Promise<void> {
    await this.page.evaluate((px) => {
      document.getElementById('box')!.style.width = `${px}px`;
      (window as FixtureWindow).hot.updateSettings({ width: '100%' });
    }, width);
    await this.waitFrames(3);
  }

  /**
   * Moves the grid's box to a new `top` and `width` with a CSS transition, and returns at once. The anchor moves on
   * every frame of the transition, and the grid narrows while it runs.
   *
   * @param {object} target Where the box ends.
   * @param {number} target.top The box's `top` in pixels.
   * @param {number} target.width The box's width in pixels.
   * @param {number} duration The transition's length in milliseconds.
   */
  async animateBox(target: { top: number, width: number }, duration: number): Promise<void> {
    await this.page.evaluate(({ top, width, ms }) => {
      const box = document.getElementById('box')!;

      box.style.transition = `top ${ms}ms linear, width ${ms}ms linear`;
      box.style.top = `${top}px`;
      box.style.width = `${width}px`;
    }, { ...target, ms: duration });
  }

  /**
   * Waits for a number of animation frames, long enough for an observer that delivers its entry a frame after
   * the change to have run, so a case that expects nothing to move has given a late move time to show.
   *
   * @param {number} count The number of frames.
   */
  async waitFrames(count = 5): Promise<void> {
    await this.page.evaluate(async(frames) => {
      for (let i = 0; i < frames; i++) {
        await new Promise(resolve => requestAnimationFrame(resolve));
      }
    }, count);
  }

  /**
   * The window's vertical scroll offset.
   *
   * @returns {Promise<number>} The offset.
   */
  async scrollY(): Promise<number> {
    return this.page.evaluate(() => window.scrollY);
  }

  /**
   * Scrolls the grid's own viewport to a row, and waits a few frames for the editor to follow.
   *
   * @param {number} row The visual row index.
   */
  async scrollGridTo(row: number): Promise<void> {
    await this.page.evaluate((target) => {
      (window as FixtureWindow).hot.scrollViewportTo({ row: target });
    }, row);
    await this.waitFrames(4);
  }

  /**
   * Makes the page wider than the window, so the window can scroll horizontally, and sets a `transform` on the
   * root element when one is given. Call it before the popup opens.
   *
   * @param {string | null} transform The root element's `transform`, or `null` to leave it alone.
   */
  async widenPage(transform: string | null): Promise<void> {
    await this.page.evaluate((value) => {
      document.getElementById('tall')!.style.width = '3000px';

      if (value !== null) {
        document.documentElement.style.transform = value;
      }
    }, transform);
  }

  /**
   * Scrolls the window horizontally and waits until it got there.
   *
   * @param {number} x The window's `scrollX`.
   */
  async scrollWindowToX(x: number): Promise<void> {
    await this.page.evaluate(left => window.scrollTo(left, 0), x);
    await expect.poll(() => this.page.evaluate(() => window.scrollX)).toBe(x);
  }

  /**
   * Scrolls the window on both axes and waits until it got there.
   *
   * @param {number} x The window's `scrollX`.
   * @param {number} y The window's `scrollY`.
   */
  async scrollWindowToPosition(x: number, y: number): Promise<void> {
    await this.page.evaluate(([left, top]) => window.scrollTo(left, top), [x, y]);
    await expect.poll(() => this.page.evaluate(() => [window.scrollX, window.scrollY])).toEqual([x, y]);
  }

  /**
   * Moves the grid's box sideways by a number of pixels, the way a change of the page's layout would.
   *
   * @param {number} dx How far to move it; positive is toward the viewport's right edge.
   */
  async moveBoxBy(dx: number): Promise<void> {
    await this.page.evaluate((delta) => {
      const box = document.getElementById('box')!;

      box.style.left = `${parseFloat(box.style.left) + delta}px`;
    }, dx);
  }

  /**
   * Scrolls the window and waits until it got there.
   *
   * @param {number} y The window's `scrollY`.
   */
  async scrollWindowTo(y: number): Promise<void> {
    await this.page.evaluate(top => window.scrollTo(0, top), y);
    await expect.poll(() => this.page.evaluate(() => window.scrollY)).toBe(y);
  }

  /**
   * The box of a data cell, read from the DOM.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   * @returns {Promise<ViewportBox>} The cell's box.
   */
  async cellBox(row: number, col: number): Promise<ViewportBox> {
    return this.#box(this.cell(row, col));
  }

  /**
   * The box of the grid's root element, the box a cell popup is kept inside.
   *
   * @returns {Promise<ViewportBox>} The root element's box.
   */
  async gridBox(): Promise<ViewportBox> {
    return this.#box(this.grid);
  }

  /**
   * Shows the comment editor of a cell through the plugin and returns its box.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   * @returns {Promise<ViewportBox>} The editor's box.
   */
  async showComment(row: number, col: number): Promise<ViewportBox> {
    await this.page.evaluate(([r, c]) => {
      (window as FixtureWindow).hot.getPlugin('comments').showAtCell!(r, c);
    }, [row, col]);

    return this.#box(this.page.locator(COMMENT_EDITOR));
  }

  /**
   * Puts the focus in the shown comment editor's text area, the way a user who starts typing does.
   */
  async focusCommentEditor(): Promise<void> {
    await this.page.locator(COMMENT_TEXTAREA).focus();
    await expect(this.page.locator(COMMENT_TEXTAREA)).toBeFocused();
  }

  /**
   * The comment editor's box, or `null` while it is hidden.
   *
   * @returns {Promise<ViewportBox | null>} The box.
   */
  async commentBox(): Promise<ViewportBox | null> {
    return this.#boxIfShown(this.page.locator(COMMENT_EDITOR));
  }

  /**
   * Opens the context menu at a point of the viewport through the plugin and returns its box.
   *
   * @param {number} left The point's x in the viewport.
   * @param {number} top The point's y in the viewport.
   * @returns {Promise<ViewportBox>} The menu's box.
   */
  async openContextMenuAt(left: number, top: number): Promise<ViewportBox> {
    await this.page.evaluate(([x, y]) => {
      const { hot } = window as FixtureWindow;

      hot.selectCell(1, 1);
      hot.getPlugin('contextMenu').open!({ left: x, top: y, width: 0, height: 0 });
    }, [left, top]);

    return this.#box(this.page.locator(CONTEXT_MENU).filter({ visible: true }));
  }

  /**
   * Opens a menu through its plugin's `open()` with a real `MouseEvent`, the way an application hands over the
   * event of its own `contextmenu` listener, and returns the menu's box. The event goes through a detached
   * element, so the grid's own handler never sees it and the target adds no width to the room the menu needs.
   *
   * @param {'contextMenu' | 'dropdownMenu'} plugin The plugin that opens the menu.
   * @param {number} left The event's `clientX`.
   * @param {number} top The event's `clientY`.
   * @returns {Promise<ViewportBox>} The menu's box.
   */
  async openMenuWithEvent(plugin: 'contextMenu' | 'dropdownMenu', left: number, top: number): Promise<ViewportBox> {
    await this.page.evaluate(([name, x, y]) => {
      const { hot } = window as FixtureWindow;
      const target = document.createElement('span');
      const event = new MouseEvent('contextmenu', { clientX: Number(x), clientY: Number(y), bubbles: true });

      hot.selectCell(1, 1);
      target.dispatchEvent(event);
      hot.getPlugin(name as 'contextMenu' | 'dropdownMenu').open!(event);
    }, [plugin, left, top]);

    return this.#box(this.page.locator(plugin === 'contextMenu' ? CONTEXT_MENU : COLUMN_MENU).filter({ visible: true }));
  }

  /**
   * Opens the context menu with a right click on a cell, which gives the menu the cell as its anchor, and
   * returns its box.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   * @returns {Promise<ViewportBox>} The menu's box.
   */
  async openContextMenuOnCell(row: number, col: number): Promise<ViewportBox> {
    await this.cell(row, col).click({ button: 'right', position: { x: 5, y: 5 } });

    return this.#box(this.page.locator(CONTEXT_MENU).filter({ visible: true }));
  }

  /**
   * Closes the context menu and waits until it is gone.
   */
  async closeContextMenu(): Promise<void> {
    await this.page.evaluate(() => {
      (window as FixtureWindow).hot.getPlugin('contextMenu').close!();
    });
    await expect(this.page.locator(CONTEXT_MENU).filter({ visible: true })).toBeHidden();
  }

  /**
   * The context menu's box, or `null` while it is closed.
   *
   * @returns {Promise<ViewportBox | null>} The box.
   */
  async contextMenuBox(): Promise<ViewportBox | null> {
    return this.#boxIfShown(this.page.locator(CONTEXT_MENU).filter({ visible: true }));
  }

  /**
   * Opens the "Alignment" submenu of the open context menu by hovering its item, and returns its box.
   *
   * @returns {Promise<ViewportBox>} The submenu's box.
   */
  async openAlignmentSubmenu(): Promise<ViewportBox> {
    await this.page.locator(CONTEXT_MENU).filter({ visible: true }).getByText('Alignment', { exact: true }).hover();

    return this.#box(this.page.locator(SUBMENU).filter({ visible: true }));
  }

  /**
   * The open submenu's box, or `null` while it is closed.
   *
   * @returns {Promise<ViewportBox | null>} The box.
   */
  async submenuBox(): Promise<ViewportBox | null> {
    return this.#boxIfShown(this.page.locator(SUBMENU).filter({ visible: true }));
  }

  /**
   * Opens the column menu of a column through its header button and returns its box.
   *
   * @param {number} col The visual column index.
   * @returns {Promise<ViewportBox>} The menu's box.
   */
  async openColumnMenu(col: number): Promise<ViewportBox> {
    await this.grid.locator('.ht_clone_top .changeType').nth(col).click();

    return this.#box(this.page.locator(COLUMN_MENU).filter({ visible: true }));
  }

  /**
   * The column menu's box, or `null` while it is closed.
   *
   * @returns {Promise<ViewportBox | null>} The box.
   */
  async columnMenuBox(): Promise<ViewportBox | null> {
    return this.#boxIfShown(this.page.locator(COLUMN_MENU).filter({ visible: true }));
  }

  /**
   * Opens the column menu of a column, then the Filters condition list under its first condition select, and
   * returns the list's box.
   *
   * @param {number} col The visual column index.
   * @returns {Promise<ViewportBox>} The list's box.
   */
  async openConditionList(col: number): Promise<ViewportBox> {
    await this.openColumnMenu(col);
    await this.page.locator(CONDITION_SELECT).first().click();

    return this.#box(this.page.locator(CONDITION_LIST).filter({ visible: true }));
  }

  /**
   * The Filters condition list's box, or `null` while it is closed.
   *
   * @returns {Promise<ViewportBox | null>} The box.
   */
  async conditionListBox(): Promise<ViewportBox | null> {
    return this.#boxIfShown(this.page.locator(CONDITION_LIST).filter({ visible: true }));
  }

  /**
   * Replaces the text of the open editor with real key presses, so the editor queries its list for it.
   *
   * @param {string} text The text to type.
   */
  async replaceEditorText(text: string): Promise<void> {
    const input = this.page.locator(EDITOR_INPUT);

    await input.selectText();
    await this.page.keyboard.type(text);
  }

  /**
   * Opens the editor of a cell through the API and returns the box of its list (the `autocomplete`,
   * `dropdown` or `handsontable` editors).
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   * @returns {Promise<ViewportBox>} The list's box.
   */
  async openEditorList(row: number, col: number): Promise<ViewportBox> {
    await this.#beginEditing(row, col);

    return this.#box(this.page.locator(EDITOR_LIST));
  }

  /**
   * The open editor list's box, or `null` while no list is shown.
   *
   * @returns {Promise<ViewportBox | null>} The box.
   */
  async editorListBox(): Promise<ViewportBox | null> {
    return this.#boxIfShown(this.page.locator(EDITOR_LIST));
  }

  /**
   * Opens the multi-select editor of a cell through the API and returns the box of its list.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   * @returns {Promise<ViewportBox>} The list's box.
   */
  async openMultiSelectList(row: number, col: number): Promise<ViewportBox> {
    await this.#beginEditing(row, col);

    return this.#box(this.page.locator(MULTI_SELECT_LIST));
  }

  /**
   * The open multi-select list's box, or `null` while no list is shown.
   *
   * @returns {Promise<ViewportBox | null>} The box.
   */
  async multiSelectListBox(): Promise<ViewportBox | null> {
    return this.#boxIfShown(this.page.locator(MULTI_SELECT_LIST));
  }

  /**
   * Closes the open editor without saving and waits until its list is gone.
   */
  async closeEditor(): Promise<void> {
    await this.page.evaluate(() => {
      (window as FixtureWindow).hot.getActiveEditor()?.finishEditing(true);
    });
  }

  /**
   * Puts a block of the given height above the grid, so the grid moves down by it. Nothing but the layout moves:
   * the window does not scroll, unless the browser scrolls it to keep the page where it was (a grid placed with
   * `place: 'flow'`, whose block goes in front of its box so the box moves).
   *
   * @param {number} height The block's height in pixels.
   */
  async insertBlockAbove(height: number): Promise<void> {
    await this.page.evaluate((px) => {
      const block = document.createElement('div');
      const box = document.getElementById('box')!;
      const inFlow = getComputedStyle(box).position === 'static';

      block.id = 'reflow-block';
      block.style.height = `${px}px`;

      if (inFlow) {
        document.body.insertBefore(block, box);
      } else {
        box.insertBefore(block, document.getElementById('clip') ?? document.getElementById('grid'));
      }
    }, height);
  }

  /**
   * Turns the page into a flex row whose grid fills what the row leaves it, so a sidebar added later narrows
   * the grid and moves its left edge. Call it before the popup opens.
   */
  async makeGridFillRow(): Promise<void> {
    await this.page.evaluate(() => {
      const box = document.getElementById('box')!;

      document.body.style.display = 'flex';
      box.style.flex = '1';
      box.style.minWidth = '0';
      (window as FixtureWindow).hot.updateSettings({ width: '100%' });
    });
    await this.waitFrames(3);
  }

  /**
   * Opens a sidebar next to the grid, on the left of it, so the grid narrows and its left edge moves right
   * by the sidebar's width. The grid must fill its row (`makeGridFillRow()`).
   *
   * @param {number} width The sidebar's width in pixels.
   */
  async openSidebar(width: number): Promise<void> {
    await this.page.evaluate((px) => {
      const sidebar = document.createElement('div');

      sidebar.id = 'sidebar';
      sidebar.style.cssText = `flex: none; width: ${px}px; height: 50px;`;
      document.body.insertBefore(sidebar, document.getElementById('box'));
    }, width);
  }

  /**
   * Removes the grid's box, and with it every anchor a popup follows.
   */
  async removeGridBox(): Promise<void> {
    await this.page.evaluate(() => document.getElementById('box')!.remove());
  }

  /**
   * Waits until a popup box has moved down by a distance, relative to where it was.
   *
   * @param {() => Promise<ViewportBox | null>} read Reads the popup's box.
   * @param {number} before The popup's top before the reflow.
   * @param {number} distance How far it has to move.
   */
  async expectMovedDown(read: () => Promise<ViewportBox | null>, before: number, distance: number): Promise<void> {
    await expect.poll(async() => {
      const box = await read();

      return box === null ? null : Math.round(box.top - before);
    }).toBe(distance);
  }

  /**
   * Waits until a popup's edge is at a distance from its anchor's same edge again: the distance it had before
   * the page moved. A window scroll moves both by the same amount, a reflow moves the anchor and asks the popup
   * to come after it.
   *
   * @param {() => Promise<ViewportBox | null>} read Reads the popup's box.
   * @param {() => Promise<ViewportBox>} readAnchor Reads the anchor's box.
   * @param {number} offset The popup's edge less the anchor's edge, before the page moved.
   * @param {'top' | 'left'} edge The edge to compare, `top` by default.
   */
  async expectKeepsOffset(
    read: () => Promise<ViewportBox | null>,
    readAnchor: () => Promise<ViewportBox>,
    offset: number,
    edge: 'top' | 'left' = 'top'
  ): Promise<void> {
    await expect.poll(async() => {
      const box = await read();

      return box === null ? null : Math.round(box[edge] - (await readAnchor())[edge]);
    }).toBe(Math.round(offset));
  }

  /**
   * Scrolls the window so a cell sits halfway between the top and the bottom of the viewport, and waits
   * for the scroll to settle.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   */
  async centerCell(row: number, col: number): Promise<void> {
    await this.page.evaluate(async([r, c]) => {
      const { clientHeight } = document.documentElement;
      const cell = document.querySelector(`[data-testid="cell-${r}-${c}"]`)!.getBoundingClientRect();

      window.scrollBy(0, cell.top - (clientHeight - cell.height) / 2);
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    }, [row, col]);
  }

  /**
   * Scrolls the window by a distance and waits two frames, so the popups that follow the grid have placed
   * themselves again.
   *
   * @param {number} dy The distance in pixels, negative scrolls up.
   */
  async scrollWindowBy(dy: number): Promise<void> {
    await this.page.evaluate(async(distance) => {
      window.scrollBy(0, distance);
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    }, dy);
  }

  /**
   * Reads the room around a cell and where the open editor list sits against it, in one evaluation.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   * @returns {Promise<ListFlipState>} The room above and below, the cell's height, the list's height and
   * whether the list is above the cell.
   */
  async listFlipState(row: number, col: number): Promise<ListFlipState> {
    return this.page.evaluate(([r, c, listSelector]) => {
      const cell = document.querySelector(`[data-testid="cell-${r}-${c}"]`)!.getBoundingClientRect();
      const list = document.querySelector(listSelector as string)!.getBoundingClientRect();
      const { clientHeight } = document.documentElement;

      return {
        above: cell.top,
        below: clientHeight - cell.bottom,
        cellHeight: cell.height,
        listHeight: list.height,
        // The list's middle is above the cell's top: a list taller than the room above it is clamped a few pixels
        // over the cell, and still opens above it.
        flippedUp: list.top + list.height / 2 < cell.top,
      };
    }, [row, col, EDITOR_LIST]);
  }

  /**
   * Scrolls the window so the room between a cell's bottom edge and the viewport's bottom edge is a given
   * height, and waits for the scroll to settle.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   * @param {number} room The room below the cell in pixels.
   */
  async placeCellWithRoomBelow(row: number, col: number, room: number): Promise<void> {
    await this.page.evaluate(async([r, c, below]) => {
      const { clientHeight } = document.documentElement;
      const cell = document.querySelector(`[data-testid="cell-${r}-${c}"]`)!.getBoundingClientRect();

      window.scrollBy(0, cell.bottom - (clientHeight - below));
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    }, [row, col, room]);
  }

  /**
   * Starts an editor on a cell through the API.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   */
  async #beginEditing(row: number, col: number): Promise<void> {
    await this.page.evaluate(([r, c]) => {
      const { hot } = window as FixtureWindow;

      hot.selectCell(r, c);
      hot.getActiveEditor()!.beginEditing();
    }, [row, col]);
  }

  /**
   * Reads a shown element's box in one evaluation, waiting for it to be visible first.
   *
   * @param {Locator} locator The element.
   * @returns {Promise<ViewportBox>} The box.
   */
  async #box(locator: Locator): Promise<ViewportBox> {
    await expect(locator).toBeVisible();

    const box = await this.#boxIfShown(locator);

    if (box === null) {
      throw new Error('The element has no box');
    }

    return box;
  }

  /**
   * Reads a box, or `null` when the element is not in the DOM or is not displayed.
   *
   * @param {Locator} locator The element.
   * @returns {Promise<ViewportBox | null>} The box.
   */
  async #boxIfShown(locator: Locator): Promise<ViewportBox | null> {
    // One call that waits for nothing: `locator.evaluate()` waits for the element to exist, so a popup that
    // closed between a count and the read made the read hang until the test timed out.
    return locator.evaluateAll((elements) => {
      const [element] = elements;

      if (!element) {
        return null;
      }

      const { left, right, top, bottom, width, height } = element.getBoundingClientRect();

      return width === 0 && height === 0 ? null : { left, right, top, bottom };
    });
  }
}
