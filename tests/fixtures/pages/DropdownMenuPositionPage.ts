import { type Page, expect } from '@playwright/test';
import { type Bundle } from '../bundle';
import { DropdownMenuGridPage } from './DropdownMenuGridPage';
import { type Box, menuRootSelector } from './MenuPage';

/**
 * One selection layer, as `[row, col]` pairs: the focused cell, the start, and the end.
 */
export type SelectedRange = { highlight: [number, number], from: [number, number], to: [number, number] };

/**
 * The boxes the column menu is placed from, read in one evaluation: the open menu's container, the
 * icon in the button of a column header (the box `DropdownMenu` positions the menu from), and the
 * header cell that holds that button.
 */
export type MenuAnchorBoxes = { menu: Box, icon: Box, header: Box, viewportWidth: number };

/**
 * How far below the icon's bottom edge the plugin opens the menu, in CSS pixels: it passes
 * `below: 3` to the menu (`DropdownMenu`), and the menu's positioner adds 1.
 */
const MENU_GAP_BELOW_ICON = 4;

/**
 * The width, in CSS pixels, that `columnsThatFitTheViewport()` keeps free beside the 50 px columns,
 * for the row header column and the host page's margins, so every column fits in the viewport. It
 * is not a measured value: the flip spec checks that the room right of the last icon is smaller than
 * the menu's width before it asserts the flip, so a value that leaves too much room fails there.
 */
const VIEWPORT_WIDTH_BESIDE_COLUMNS = 160;

/**
 * The header cells a column header can render in: a frozen column's header renders in a top corner
 * clone, which covers the top clone's copy of it, and any other column's header in the top clone.
 */
const HEADER_CLONE_SELECTORS = [
  '.ht_clone_top_inline_start_corner',
  '.ht_clone_top_inline_end_corner',
  '.ht_clone_top',
];

/**
 * Page object for the column menu specs that check where the menu lands. The positioning specs open
 * the menu with a click on the header button, and the keyboard specs with Shift+Alt+ArrowDown or
 * Ctrl/Cmd+Enter, and also check what the menu selects and whether a cell editor opens. It builds on
 * `DropdownMenuGridPage`.
 */
export class DropdownMenuPositionPage extends DropdownMenuGridPage {
  /**
   * Builds the page object for one theme and bundle.
   *
   * @param {Page} page The Playwright page.
   * @param {string} theme The active theme.
   * @param {Bundle} bundle The active bundle.
   */
  constructor(page: Page, theme = 'main', bundle: Bundle = 'umd') {
    super(page, theme, bundle);
  }

  /**
   * Sets the document's direction (`<html dir>`). Call it before `buildGrid()`, so a grid that
   * inherits its direction reads the new one.
   *
   * @param {'ltr'|'rtl'} dir The direction.
   */
  async setDocumentDirection(dir: 'ltr' | 'rtl'): Promise<void> {
    await this.page.evaluate((value) => {
      document.documentElement.setAttribute('dir', value);
    }, dir);
  }

  /**
   * Selects several ranges through the API (`hot.selectCells()`), each as
   * `[fromRow, fromCol, toRow, toCol]`.
   *
   * @param {number[][]} ranges The ranges.
   */
  async selectRanges(ranges: number[][]): Promise<void> {
    await this.page.evaluate(value => (window as unknown as {
      hot: { selectCells(r: number[][]): void };
    }).hot.selectCells(value), ranges);
  }

  /**
   * Selects whole columns through the API (`hot.selectColumns()`) and makes the grid listen.
   *
   * @param {number} from The first visual column.
   * @param {number} to The last visual column.
   * @param {number} focusRow The row the focus goes to (`-1` for the column header).
   */
  async selectColumns(from: number, to: number, focusRow: number): Promise<void> {
    await this.page.evaluate(([start, end, focus]) => {
      const hot = (window as unknown as {
        hot: { selectColumns(s: number, e: number, f: number): void, listen(): void };
      }).hot;

      hot.selectColumns(start, end, focus);
      hot.listen();
    }, [from, to, focusRow]);
  }

  /**
   * Applies settings to the built grid through `updateSettings()`.
   *
   * @param {Record<string, unknown>} settings Plain data settings.
   */
  async updateSettings(settings: Record<string, unknown>): Promise<void> {
    await this.page.evaluate(value => (window as unknown as {
      hot: { updateSettings(s: unknown): void };
    }).hot.updateSettings(value), settings);
  }

  /**
   * Hides columns through a hiding map of the column index mapper, the way a plugin hides them, and
   * renders the grid.
   *
   * @param {number[]} columns The physical columns to hide.
   */
  async hideColumnsWithIndexMap(columns: number[]): Promise<void> {
    await this.page.evaluate((physicalColumns) => {
      const hot = (window as unknown as {
        hot: {
          columnIndexMapper: {
            createAndRegisterIndexMap(name: string, type: string): { setValueAtIndex(i: number, v: boolean): void };
          };
          render(): void;
        };
      }).hot;
      const hidingMap = hot.columnIndexMapper.createAndRegisterIndexMap('spec-hiding-map', 'hiding');

      physicalColumns.forEach(column => hidingMap.setValueAtIndex(column, true));
      hot.render();
    }, columns);
  }

  /**
   * The grid's selection, one entry per layer.
   *
   * @returns {Promise<SelectedRange[]>} The layers.
   */
  async selectedRanges(): Promise<SelectedRange[]> {
    return this.page.evaluate(() => {
      type Coords = { row: number, col: number };
      const hot = (window as unknown as {
        hot: { getSelectedRange(): { highlight: Coords, from: Coords, to: Coords }[] | undefined };
      }).hot;

      return (hot.getSelectedRange() ?? []).map(({ highlight, from, to }) => ({
        highlight: [highlight.row, highlight.col] as [number, number],
        from: [from.row, from.col] as [number, number],
        to: [to.row, to.col] as [number, number],
      }));
    });
  }

  /**
   * Whether the grid has an open cell editor.
   *
   * @returns {Promise<boolean>} `true` when an editor is open.
   */
  async isEditorOpened(): Promise<boolean> {
    return this.page.evaluate(() => {
      const hot = (window as unknown as {
        hot: { getActiveEditor(): { isOpened(): boolean } | undefined };
      }).hot;

      return hot.getActiveEditor()?.isOpened() ?? false;
    });
  }

  /**
   * Whether the grid has an active editor at all, open or not. With a header selected the grid has
   * none.
   *
   * @returns {Promise<boolean>} `true` when `getActiveEditor()` returns an editor.
   */
  async hasActiveEditor(): Promise<boolean> {
    return this.page.evaluate(() => (window as unknown as {
      hot: { getActiveEditor(): unknown };
    }).hot.getActiveEditor() !== undefined);
  }

  /**
   * How many columns of 50 px fit in the viewport beside the row headers, so the last column's
   * button ends close to the viewport's right edge. It keeps `VIEWPORT_WIDTH_BESIDE_COLUMNS` free.
   *
   * @returns {Promise<number>} The column count.
   */
  async columnsThatFitTheViewport(): Promise<number> {
    return this.page.evaluate(
      reserved => Math.floor((document.documentElement.clientWidth - reserved) / 50),
      VIEWPORT_WIDTH_BESIDE_COLUMNS,
    );
  }

  /**
   * The boxes the open column menu is placed from, in one evaluation. The header is the one of
   * column `col` that holds the menu button: with a header spanning rows, the placeholder cell
   * without a button is skipped. A frozen column's header is read from the top corner clone that
   * draws it.
   *
   * @param {number} col The visual column index whose header to read.
   * @returns {Promise<MenuAnchorBoxes>} The boxes.
   */
  async menuAnchorBoxes(col: number): Promise<MenuAnchorBoxes> {
    return this.page.evaluate(([column, menuSelector, cloneSelectors]) => {
      const toBox = (element: Element | null | undefined, what: string) => {
        if (!element) {
          throw new Error(`${what} is not in the DOM.`);
        }

        const { top, left, bottom, right, width, height } = element.getBoundingClientRect();

        return { top, left, bottom, right, width, height };
      };
      const header = cloneSelectors
        .flatMap(clone => Array.from(document.querySelectorAll(`${clone} [data-testid="header-${column}"]`)))
        .find(cell => cell.querySelector('.changeType'));
      const icon = header?.querySelector('.changeType .ht-icon');

      return {
        menu: toBox(document.querySelector(menuSelector), 'The menu'),
        icon: toBox(icon, 'The menu button icon'),
        header: toBox(header, 'The header with a menu button'),
        viewportWidth: document.documentElement.clientWidth,
      };
    }, [col, menuRootSelector('dropdown'), HEADER_CLONE_SELECTORS] as const);
  }

  /**
   * Asserts the menu's top edge against the icon. Pinned, it sits `MENU_GAP_BELOW_ICON` below the
   * icon's bottom. Not pinned, it sits anywhere between the icon's bottom and the header's bottom,
   * for a header the plugin anchors elsewhere (one spanning rows).
   *
   * @param {MenuAnchorBoxes} boxes The boxes, read in one evaluation.
   * @param {boolean} pinned Whether to pin the top edge.
   */
  #expectMenuTop({ menu, icon, header }: MenuAnchorBoxes, pinned: boolean): void {
    const boxes = JSON.stringify({ menu, icon, header });

    if (pinned) {
      expect(Math.abs(menu.top - (icon.bottom + MENU_GAP_BELOW_ICON)), boxes).toBeLessThanOrEqual(1);
    } else {
      expect(menu.top, boxes).toBeGreaterThanOrEqual(icon.bottom);
      expect(menu.top, boxes).toBeLessThanOrEqual(header.bottom + 1);
    }
  }

  /**
   * Asserts the open column menu hangs from the icon of column `col`'s menu button: its top edge
   * `MENU_GAP_BELOW_ICON` below the icon's bottom, and its left edge on the icon's left edge. With
   * `pinned: false` the top edge only has to sit between the icon's bottom and the header's bottom.
   * The boxes are read in one evaluation, and compared with a pixel of tolerance.
   *
   * @param {number} col The visual column index whose button the menu belongs to.
   * @param {object} [options] The options.
   * @param {boolean} [options.pinned] Whether to pin the top edge (the default).
   */
  async expectMenuBelowIcon(col: number, { pinned = true }: { pinned?: boolean } = {}): Promise<void> {
    const anchor = await this.menuAnchorBoxes(col);
    const { menu, icon, header } = anchor;

    this.#expectMenuTop(anchor, pinned);
    expect(Math.abs(menu.left - icon.left), JSON.stringify({ menu, icon, header })).toBeLessThanOrEqual(1);
  }

  /**
   * Asserts the open column menu opens toward the left of column `col`'s menu button because it
   * has no room on the right: there is less room between the icon and the viewport's right edge than
   * the menu is wide, and the menu's right edge sits on the icon's right edge, its top edge
   * `MENU_GAP_BELOW_ICON` below the icon's bottom. With `pinned: false` the top edge only has to sit
   * between the icon's bottom and the header's bottom.
   *
   * @param {number} col The visual column index whose button the menu belongs to.
   * @param {object} [options] The options.
   * @param {boolean} [options.pinned] Whether to pin the top edge (the default).
   */
  async expectMenuFlippedToIcon(col: number, { pinned = true }: { pinned?: boolean } = {}): Promise<void> {
    const anchor = await this.menuAnchorBoxes(col);
    const { menu, icon, header, viewportWidth } = anchor;
    const boxes = JSON.stringify({ menu, icon, header, viewportWidth });

    expect(viewportWidth - icon.left, boxes).toBeLessThan(menu.width);
    this.#expectMenuTop(anchor, pinned);
    expect(Math.abs(menu.right - icon.right), boxes).toBeLessThanOrEqual(1);
    expect(menu.right, boxes).toBeLessThanOrEqual(viewportWidth);
  }

  /**
   * How many header cells of a column draw the menu button. A header spanning rows draws one cell
   * per header row, and only the one the user sees carries the button.
   *
   * @param {number} col The visual column index.
   * @returns {Promise<number>} The count.
   */
  async menuButtonCount(col: number): Promise<number> {
    return this.gridScope.locator(`.ht_clone_top [data-testid="header-${col}"] .changeType`).count();
  }
}
