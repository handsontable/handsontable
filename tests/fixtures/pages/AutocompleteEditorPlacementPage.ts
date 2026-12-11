import { type Page, expect } from '@playwright/test';
import { type Bundle } from '../bundle';
import { AutocompleteEditorListPage } from './AutocompleteEditorListPage';

interface PlacementWindow {
  hot: {
    getActiveEditor(): { TEXTAREA_PARENT: HTMLElement } | undefined;
    getSelectedRangeLast(): { highlight: { row: number, col: number } } | undefined;
    getCell(row: number, col: number, topmost: boolean): HTMLElement | null;
  };
}

/**
 * A box in the viewport, in CSS pixels.
 */
export interface ViewportBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * Where the open editor's box stands against the cell it edits, in CSS pixels: how far the box starts
 * past the cell's top and left edges. A negative value means the box starts before the cell's edge.
 */
export interface EditorBoxOffset {
  top: number;
  left: number;
}

/**
 * The room the viewport leaves for the open list on the side it opens on, and the height of one option,
 * read in one evaluation.
 */
export interface ListRoom {
  /**
   * Whether the list opens below the cell (`true`) or above it.
   */
  opensBelow: boolean;
  /**
   * The height between the cell's edge on the side the list opens on and the viewport's edge, in CSS pixels.
   */
  room: number;
}

/**
 * Page object for the `autocomplete` editor specs that read where the editor's box and its list stand
 * against the cell, in the viewport. It extends `AutocompleteEditorListPage`.
 */
export class AutocompleteEditorPlacementPage extends AutocompleteEditorListPage {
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
   * Where the open editor's box starts against the cell it edits, read in one evaluation. The cell is the
   * one the selection highlights, asked from the grid as the topmost copy of that cell (`getCell()` with
   * `topmost`), so a cell in a frozen overlay counts as the copy the user sees. The editor is never asked
   * which cell it edits: a spec that did would agree with the editor whatever the editor chose.
   *
   * @returns {Promise<EditorBoxOffset>} The offsets.
   */
  async editorBoxOffset(): Promise<EditorBoxOffset> {
    return this.page.evaluate(() => {
      const { hot } = window as unknown as PlacementWindow;
      const { row, col } = hot.getSelectedRangeLast()!.highlight;
      const box = hot.getActiveEditor()!.TEXTAREA_PARENT.getBoundingClientRect();
      const cell = hot.getCell(row, col, true)!.getBoundingClientRect();

      return { top: box.top - cell.top, left: box.left - cell.left };
    });
  }

  /**
   * The box of the cell the selection highlights, the topmost copy of it (a cell in a frozen overlay is
   * the copy the user sees), asked from the grid and not from the editor.
   *
   * @returns {Promise<ViewportBox>} The box.
   */
  async editedCellBox(): Promise<ViewportBox> {
    return this.page.evaluate(() => {
      const { hot } = window as unknown as PlacementWindow;
      const { row, col } = hot.getSelectedRangeLast()!.highlight;
      const { left, top, right, bottom } = hot.getCell(row, col, true)!.getBoundingClientRect();

      return { left, top, right, bottom };
    });
  }

  /**
   * The room the viewport leaves for the open list on the side of the edited cell it opens on, read in one
   * evaluation. The cell is the one the selection highlights; the side is the one the list's box, read
   * with `ComboboxPage.geometry()`, touches.
   *
   * @param {{ top: number, bottom: number }} listBox The list's box in the viewport.
   * @returns {Promise<ListRoom>} The side and the room.
   */
  async listRoom(listBox: { top: number, bottom: number }): Promise<ListRoom> {
    return this.page.evaluate((box) => {
      const { hot } = window as unknown as PlacementWindow;
      const { row, col } = hot.getSelectedRangeLast()!.highlight;
      const cell = hot.getCell(row, col, true)!.getBoundingClientRect();
      const opensBelow = Math.abs(box.top - cell.bottom) < Math.abs(box.bottom - cell.top);

      return {
        opensBelow,
        room: opensBelow ? document.documentElement.clientHeight - cell.bottom : cell.top,
      };
    }, { top: listBox.top, bottom: listBox.bottom });
  }

  /**
   * The first-column row that lies a number of row heights above the bottom of the viewport on a page
   * the window scrolls, so a list that is taller than that much room cannot open below it.
   *
   * @param {number} rows How many row heights above the viewport's bottom edge.
   * @returns {Promise<number>} The visual row index.
   */
  async rowAboveViewportBottom(rows: number): Promise<number> {
    const row = await this.page.evaluate((count) => {
      const first = document.querySelector('.ht_master td[data-testid^="cell-0-"]');
      const height = first === null ? 0 : first.getBoundingClientRect().height;
      const hit = document.elementsFromPoint(24, document.documentElement.clientHeight - height * count)
        .find(element => /^cell-\d+-0$/.test(element.getAttribute('data-testid') ?? ''));

      return hit === undefined ? -1 : Number(hit.getAttribute('data-testid')!.split('-')[1]);
    }, rows);

    expect(row, 'a first-column cell lies that far above the viewport bottom').toBeGreaterThanOrEqual(0);

    return row;
  }

  /**
   * The height of a data row on the active theme, measured on a small grid this builds, replacing the
   * grid on the page.
   *
   * @returns {Promise<number>} The height in CSS pixels.
   */
  async measureRowHeight(): Promise<number> {
    await this.buildGrid({ data: [[''], ['']] });

    return (await this.cell(0, 0).boundingBox())!.height;
  }

  /**
   * The height a grid of this many data rows has on the active theme, with or without headers, measured
   * on a grid this builds as tall as its rows, replacing the grid on the page. It stands for "the room
   * for this many rows" on every theme, whatever the theme's row and header heights are.
   *
   * @param {number} rows The data row count.
   * @param {boolean} headers Whether the grid has column and row headers.
   * @returns {Promise<number>} The height in CSS pixels.
   */
  async measureGridHeight(rows: number, headers: boolean): Promise<number> {
    await this.buildGrid({
      data: Array.from({ length: rows }, () => ['']),
      rowHeaders: headers,
      colHeaders: headers,
      height: 'auto',
    });

    return (await this.gridScope.getByTestId('grid').boundingBox())!.height;
  }

  /**
   * How much room the text of the open list's current option has: its content width against the width of
   * its box, read in one evaluation. An option whose text is wider than its box scrolls sideways or is cut.
   *
   * @returns {Promise<{ scrollWidth: number, clientWidth: number } | null>} The widths, or `null` when no
   * option is current.
   */
  async currentOptionRoom(): Promise<{ scrollWidth: number, clientWidth: number } | null> {
    return this.page.evaluate(() => {
      const option = document.querySelector('.ht-popup[data-ht-open] [data-ht-active]');

      return option === null ? null : { scrollWidth: option.scrollWidth, clientWidth: option.clientWidth };
    });
  }
}
