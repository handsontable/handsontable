import { type Page, expect } from '@playwright/test';
import { type Bundle } from '../bundle';
import { DropdownMenuGridPage } from './DropdownMenuGridPage';
import { type Box, type MenuPage, menuRootSelector } from './MenuPage';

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
 * Page object for the column menu specs that open the menu from the keyboard and check where it
 * lands, what it selects, and what it highlights. It builds on `DropdownMenuGridPage`, and reads the
 * menu's items through `MenuPage` only.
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
   * How many columns of 50 px fit in the viewport beside the row headers, so the last column's
   * button ends close to the viewport's right edge.
   *
   * @returns {Promise<number>} The column count.
   */
  async columnsThatFitTheViewport(): Promise<number> {
    return this.page.evaluate(() => Math.floor((document.documentElement.clientWidth - 160) / 50));
  }

  /**
   * The boxes the open column menu is placed from, in one evaluation. The header is the one of
   * column `col` that holds the menu button: with a header spanning rows, the placeholder cell
   * without a button is skipped.
   *
   * @param {number} col The visual column index whose header to read.
   * @returns {Promise<MenuAnchorBoxes>} The boxes.
   */
  async menuAnchorBoxes(col: number): Promise<MenuAnchorBoxes> {
    return this.page.evaluate(([column, menuSelector]) => {
      const toBox = (element: Element | null | undefined, what: string) => {
        if (!element) {
          throw new Error(`${what} is not in the DOM.`);
        }

        const { top, left, bottom, right, width, height } = element.getBoundingClientRect();

        return { top, left, bottom, right, width, height };
      };
      const header = Array.from(document.querySelectorAll(`.ht_clone_top [data-testid="header-${column}"]`))
        .find(cell => cell.querySelector('.changeType'));
      const icon = header?.querySelector('.changeType .ht-icon');

      return {
        menu: toBox(document.querySelector(menuSelector), 'The menu'),
        icon: toBox(icon, 'The menu button icon'),
        header: toBox(header, 'The header with a menu button'),
        viewportWidth: document.documentElement.clientWidth,
      };
    }, [col, menuRootSelector('dropdown')] as const);
  }

  /**
   * Asserts the open column menu hangs from the icon of column `col`'s menu button: its top edge
   * between the icon's bottom and the header's bottom, and its left edge on the icon's left edge.
   * The boxes are read in one evaluation, and compared with a pixel of tolerance.
   *
   * @param {number} col The visual column index whose button the menu belongs to.
   */
  async expectMenuBelowIcon(col: number): Promise<void> {
    const { menu, icon, header } = await this.menuAnchorBoxes(col);
    const boxes = JSON.stringify({ menu, icon, header });

    expect(menu.top, boxes).toBeGreaterThanOrEqual(icon.bottom);
    expect(menu.top, boxes).toBeLessThanOrEqual(header.bottom + 1);
    expect(Math.abs(menu.left - icon.left), boxes).toBeLessThanOrEqual(1);
  }

  /**
   * Asserts the open column menu opens toward the left of column `col`'s menu button because it
   * has no room on the right: there is less room between the icon and the viewport's right edge than
   * the menu is wide, and the menu's right edge sits on the icon's right edge, below the icon.
   *
   * @param {number} col The visual column index whose button the menu belongs to.
   */
  async expectMenuFlippedToIcon(col: number): Promise<void> {
    const { menu, icon, header, viewportWidth } = await this.menuAnchorBoxes(col);
    const boxes = JSON.stringify({ menu, icon, header, viewportWidth });

    expect(viewportWidth - icon.left, boxes).toBeLessThan(menu.width);
    expect(menu.top, boxes).toBeGreaterThanOrEqual(icon.bottom);
    expect(menu.top, boxes).toBeLessThanOrEqual(header.bottom + 1);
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
