import { type Locator, type Page, expect } from '@playwright/test';
import { awaitBundle, BUNDLE_POLLING_MS, type Bundle } from '../bundle';
import { COMBOBOX_LIST } from './ComboboxPage';
import { menuRootSelector } from './MenuPage';

/**
 * Where the scroller and the grid of the fixture live: `none` both in the document, `one` both in one shadow
 * root, `two` the scroller in an outer shadow root and the grid in a shadow root inside it, `slotted` the
 * scroller in a component's shadow root and the grid in the document, shown in the component's slot, `frame` the
 * scroller in a shadow root and the grid in an iframe inside it, with its menus in a `uiContainer` of the page.
 */
export type ShadowNesting = 'none' | 'one' | 'two' | 'slotted' | 'frame';

/**
 * The popups the spec opens, as the selectors that find them.
 */
export const POPUPS = {
  comment: '.htComments',
  multiSelectList: '.ht-multi-select-editor',
  editorList: `.handsontableInputHolder:not(.ht_editor_hidden) ${COMBOBOX_LIST}`,
  contextMenu: `${menuRootSelector('context')}:not(.htGhostTable)`,
  columnMenu: `${menuRootSelector('dropdown')}:not(.htGhostTable)`,
} as const;

export type PopupName = keyof typeof POPUPS;

/**
 * What a popup is placed against: a cell, or the menu button in a column header.
 */
export type PopupAnchor = { cell: [number, number] } | { headerButton: number };

/**
 * The start position of the scroller. The grid's top edge sits at the scroller's top edge there, and the grid
 * runs 200px past its bottom edge, so a scroll of the scroller by less than that keeps the scroller filled
 * with the grid.
 */
const START_SCROLL_TOP = 200;

type FixtureWindow = Window & {
  hot: {
    rootElement: HTMLElement;
    selectCell(row: number, col: number): void;
    getActiveEditor(): { beginEditing(): void } | undefined;
    getPlugin(name: 'comments'): { showAtCell(row: number, col: number): void };
    getPlugin(name: 'contextMenu'): {
      open(position: { left: number, top: number, width: number, height: number }): void;
    };
  };
  htScroller: HTMLElement;
  htOtherScroller: HTMLElement;
  htReady?: boolean;
  htBuildError?: string;
};

/**
 * Page Object for `popup-shadow-scroll.html`: a grid taller than the scrolling box around it, the two in the
 * document or in shadow roots. Every read of a popup and its anchor happens in one evaluation, and finds the
 * elements in the document and in every open shadow root, because the editor lists render inside the grid's
 * root and the comment editor and the menus in the portal on `document.body`.
 */
export class PopupShadowScrollPage {
  readonly page: Page;
  readonly theme: string;
  readonly bundle: Bundle;
  #nesting: ShadowNesting = 'one';

  constructor(page: Page, theme = 'main', bundle: Bundle = 'umd') {
    this.page = page;
    this.theme = theme;
    this.bundle = bundle;
  }

  /**
   * Opens the fixture, waits for the grid, and puts the scroller at its start position.
   *
   * @param {ShadowNesting} nesting Where the scroller and the grid live.
   */
  async goto(nesting: ShadowNesting): Promise<void> {
    await this.page.goto(
      `/tests/fixtures/demo/popup-shadow-scroll.html?theme=${this.theme}&bundle=${this.bundle}&nesting=${nesting}`
    );
    await awaitBundle(this.page);
    this.#nesting = nesting;
    // The fixture builds its grid once the stylesheets of every root have loaded.
    await this.page.waitForFunction(() => {
      const fixture = window as FixtureWindow;

      return fixture.htReady === true || fixture.htBuildError !== undefined;
    }, undefined, { polling: BUNDLE_POLLING_MS });

    const buildError = await this.page.evaluate(() => (window as FixtureWindow).htBuildError ?? null);

    if (buildError !== null) {
      throw new Error(`The fixture grid failed to build: ${buildError}`);
    }

    await expect(this.cell(0, 0)).toBeVisible();
    await this.scrollScrollerTo(START_SCROLL_TOP);
  }

  /**
   * A cell of the grid, in the frame that holds it.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   * @returns {Locator}
   */
  cell(row: number, col: number): Locator {
    const scope = this.#nesting === 'frame' ? this.page.frameLocator('[data-testid="grid-frame"]') : this.page;

    return scope.getByTestId(`cell-${row}-${col}`);
  }

  /**
   * Scrolls the box around the grid to a position and waits two frames, so its `scroll` event has been handled.
   *
   * @param {number} top The scroll position.
   */
  async scrollScrollerTo(top: number): Promise<void> {
    await this.page.evaluate(async(scrollTop) => {
      (window as FixtureWindow).htScroller.scrollTop = scrollTop;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    }, top);
  }

  /**
   * Scrolls the box around the grid by a distance from where it is.
   *
   * @param {number} dy The distance in pixels, negative scrolls up.
   */
  async scrollScrollerBy(dy: number): Promise<void> {
    const top = await this.page.evaluate(() => (window as FixtureWindow).htScroller.scrollTop);

    await this.scrollScrollerTo(top + dy);
  }

  /**
   * Scrolls the scroller beside the one around the grid, which holds neither the grid nor its frame, by a
   * distance, and waits two frames.
   *
   * @param {number} dy The distance in pixels, negative scrolls up.
   * @returns {Promise<number>} The scroller's `scrollTop` after the scroll, which proves it moved.
   */
  async scrollOtherScrollerBy(dy: number): Promise<number> {
    return this.page.evaluate(async(distance) => {
      const scroller = (window as FixtureWindow).htOtherScroller;

      scroller.scrollTop += distance;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));

      return scroller.scrollTop;
    }, dy);
  }

  /**
   * Scrolls the grid's own rows by a distance and waits until the grid has drawn them.
   *
   * @param {number} dy The distance in pixels.
   */
  async scrollGridBy(dy: number): Promise<void> {
    await this.page.evaluate(async(distance) => {
      const { hot } = window as FixtureWindow;
      const holder = hot.rootElement.querySelector<HTMLElement>('.ht_master .wtHolder')!;

      holder.scrollTop += distance;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    }, dy);
  }

  /**
   * Waits a number of animation frames, so the observer that watches the grid's box has reported where the box
   * is. A first report that arrives after a scroll reports any move, which would hide a missed `scroll` event.
   *
   * @param {number} [count] The number of frames.
   */
  async waitFrames(count = 8): Promise<void> {
    await this.page.evaluate(async(frames) => {
      for (let frame = 0; frame < frames; frame += 1) {
        await new Promise(resolve => requestAnimationFrame(resolve));
      }
    }, count);
  }

  /**
   * Shows the comment editor of a cell through the plugin.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   */
  async showComment(row: number, col: number): Promise<void> {
    await this.page.evaluate(([r, c]) => {
      (window as FixtureWindow).hot.getPlugin('comments').showAtCell(r, c);
    }, [row, col]);
    await this.#expectShown('comment');
  }

  /**
   * Opens the editor of a cell through the API, and waits for the popup it shows.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   * @param {'multiSelectList' | 'editorList'} popup The list the editor shows.
   */
  async openEditor(row: number, col: number, popup: 'multiSelectList' | 'editorList'): Promise<void> {
    await this.page.evaluate(([r, c]) => {
      const { hot } = window as FixtureWindow;

      hot.selectCell(r, c);
      hot.getActiveEditor()!.beginEditing();
    }, [row, col]);
    await this.#expectShown(popup);
  }

  /**
   * Opens the context menu with a right click on a cell, which gives the menu the cell as its anchor.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   */
  async openContextMenuOnCell(row: number, col: number): Promise<void> {
    await this.cell(row, col).click({ button: 'right', position: { x: 5, y: 5 } });
    await this.#expectShown('contextMenu');
  }

  /**
   * Opens the context menu through the plugin at a point of the viewport, so it has no anchor.
   *
   * @param {number} left The point's x in the viewport.
   * @param {number} top The point's y in the viewport.
   */
  async openContextMenuAt(left: number, top: number): Promise<void> {
    await this.page.evaluate(([x, y]) => {
      const { hot } = window as FixtureWindow;

      hot.selectCell(1, 1);
      hot.getPlugin('contextMenu').open({ left: x, top: y, width: 0, height: 0 });
    }, [left, top]);
    await this.#expectShown('contextMenu');
  }

  /**
   * Opens the column menu of a column through its header button.
   *
   * @param {number} col The visual column index.
   */
  async openColumnMenu(col: number): Promise<void> {
    const scope = this.#nesting === 'frame' ? this.page.frameLocator('[data-testid="grid-frame"]') : this.page;

    await scope.getByTestId('grid').locator('.ht_clone_top .changeType').nth(col).click();
    await this.#expectShown('columnMenu');
  }

  /**
   * Whether a popup is shown.
   *
   * @param {PopupName} popup The popup.
   * @returns {Promise<boolean>}
   */
  async isShown(popup: PopupName): Promise<boolean> {
    return (await this.page.locator(POPUPS[popup]).filter({ visible: true }).count()) > 0;
  }

  /**
   * Reads, in one evaluation, the distance from the anchor's top edge to the popup's top edge, or `null`
   * while the popup is not shown. Both edges are read in the page's viewport: an element inside the iframe
   * is moved by the frame's own top edge.
   *
   * @param {PopupName} popup The popup.
   * @param {PopupAnchor} anchor What the popup is placed against.
   * @returns {Promise<number | null>}
   */
  async offsetFromAnchor(popup: PopupName, anchor: PopupAnchor): Promise<number | null> {
    return this.page.evaluate(([selector, place]) => {
      // Every match in the document, in each open shadow root and in each same-origin frame, with the top
      // edge of the viewport it is measured in.
      const queryAll = (query: string): Array<{ element: Element, top: number }> => {
        const found: Array<{ element: Element, top: number }> = [];
        const roots: Array<{ root: Document | ShadowRoot, top: number }> = [{ root: document, top: 0 }];

        while (roots.length > 0) {
          const { root, top } = roots.shift()!;

          root.querySelectorAll(query).forEach(element => found.push({ element, top }));
          root.querySelectorAll('*').forEach((element) => {
            if (element.shadowRoot) {
              roots.push({ root: element.shadowRoot, top });
            }

            if (element instanceof HTMLIFrameElement && element.contentDocument) {
              roots.push({
                root: element.contentDocument,
                top: top + element.getBoundingClientRect().top + element.clientTop,
              });
            }
          });
        }

        return found;
      };
      const topOf = ({ element, top }: { element: Element, top: number }) => top + element.getBoundingClientRect().top;
      const shown = queryAll(selector as string).find(({ element }) => {
        const { width, height } = element.getBoundingClientRect();

        return width > 0 && height > 0;
      });

      if (!shown) {
        return null;
      }

      const target = place as PopupAnchor;
      const anchorElement = 'cell' in target
        ? queryAll(`[data-testid="cell-${target.cell[0]}-${target.cell[1]}"]`)[0]
        : queryAll('.ht_clone_top .changeType')[target.headerButton];

      return Math.round(topOf(shown) - topOf(anchorElement));
    }, [POPUPS[popup], anchor] as const);
  }

  /**
   * Waits until a popup's top edge is at a distance from its anchor's top edge.
   *
   * @param {PopupName} popup The popup.
   * @param {PopupAnchor} anchor What the popup is placed against.
   * @param {number} offset The distance it has to keep.
   */
  async expectKeepsOffset(popup: PopupName, anchor: PopupAnchor, offset: number): Promise<void> {
    await expect.poll(() => this.offsetFromAnchor(popup, anchor)).toBe(offset);
  }

  /**
   * Waits until a popup is shown.
   *
   * @param {PopupName} popup The popup.
   */
  async #expectShown(popup: PopupName): Promise<void> {
    await expect.poll(() => this.isShown(popup)).toBe(true);
  }
}
