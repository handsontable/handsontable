import { type Page } from '@playwright/test';
import { type Bundle } from '../bundle';
import { ListEditorGridPage } from './ListEditorGridPage';
import { type UiHostSettings } from './UiHostPage';

interface EditorPlacementWindow {
  hot: {
    rootElement: HTMLElement;
    getCell(row: number, col: number, topmost?: boolean): HTMLTableCellElement | null;
    getActiveEditor(): { TEXTAREA_PARENT: HTMLElement } | undefined;
  };
}

/**
 * Page object for the specs that measure where the open `autocomplete` or `dropdown` editor sits on its
 * cell. It adds the measurements to `ListEditorGridPage`, in a class of its own because they read
 * computed styles and boxes, which a spec declares the theme axis for.
 */
export class EditorPlacementPage extends ListEditorGridPage {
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
   * Builds the grid with a `height` that shows this many data rows below the headers, so the theme's
   * row height decides the pixel value: the grid is built once to measure the header and the row pitch,
   * then built again with that height.
   *
   * @param {UiHostSettings} settings The grid settings, plain data only, without a `height`.
   * @param {number} rows How many data rows the height fits.
   */
  async buildGridFittingRows(settings: UiHostSettings, rows: number): Promise<void> {
    await this.buildGrid(settings, { row: 0, col: 0 });

    const height = await this.page.evaluate((count) => {
      const { hot } = window as unknown as EditorPlacementWindow;
      const root = hot.rootElement.getBoundingClientRect();
      const first = hot.getCell(0, 0, true)!.getBoundingClientRect();
      const second = hot.getCell(1, 0, true)!.getBoundingClientRect();

      return Math.round(first.top - root.top + count * (second.top - first.top) + 1);
    }, rows);

    await this.buildGrid({ ...settings, height }, { row: 0, col: 0 });
  }

  /**
   * How far the open editor sits from the edited cell's top left corner, read in one evaluation from
   * the topmost drawn copy of the cell (the one in an overlay, when an overlay draws it). `top` is the
   * cell's top minus the editor's top. `left` is the cell's left minus the editor's left, and
   * `inlineStartShift` is the part of it the editor is shifted by on purpose: it covers the gridline
   * the inline-start neighbour draws, unless the cell draws its own inline-start border or an overlay
   * is painted over that pixel.
   *
   * @param {number} row The visual row of the edited cell.
   * @param {number} col The visual column of the edited cell.
   * @returns {Promise<{ top: number, left: number, inlineStartShift: number }>} The offsets.
   */
  async editorOffsetFromCell(row: number, col: number): Promise<{ top: number, left: number, inlineStartShift: number }> {
    return this.page.evaluate(([r, c]) => {
      const { hot } = window as unknown as EditorPlacementWindow;
      const editor = hot.getActiveEditor()!.TEXTAREA_PARENT.getBoundingClientRect();
      const td = hot.getCell(r, c, true)!;
      const cell = td.getBoundingClientRect();
      const style = getComputedStyle(td);

      if (style.direction === 'rtl') {
        throw new Error('editorOffsetFromCell() measures the physical left edge, which is the inline start in LTR only');
      }

      let inlineStartShift = 1;

      if (Number.parseFloat(style.borderLeftWidth) > 0 || td.previousElementSibling?.nodeName === 'TH') {
        inlineStartShift = 0;
      } else {
        const overlay = [
          ['.ht_master', '.ht_clone_inline_start'],
          ['.ht_clone_top', '.ht_clone_top_inline_start_corner'],
          ['.ht_clone_bottom', '.ht_clone_bottom_inline_start_corner'],
        ].find(([host]) => td.closest(host));
        const table = overlay ? hot.rootElement.querySelector(`${overlay[1]} .htCore`) : null;

        if (table && cell.left - table.getBoundingClientRect().right < 0.5) {
          inlineStartShift = 0;
        }
      }

      return { top: cell.top - editor.top, left: cell.left - editor.left, inlineStartShift };
    }, [row, col]);
  }

  /**
   * How wide the open editor's list is beside the edited cell, read in one evaluation from the topmost
   * drawn copy of the cell. `list` is the width of the list box's content area, which a theme's border
   * on the box does not change, `cell` is the cell's width, and `scrollbar` is the width of the scrollbar
   * the box draws for its options (0 when it draws none, or when the browser hides scrollbars). The list
   * makes room for that scrollbar, so `list - scrollbar` is the width of its options.
   *
   * @param {number} row The visual row of the edited cell.
   * @param {number} col The visual column of the edited cell.
   * @returns {Promise<{ list: number, cell: number, scrollbar: number }>} The widths in pixels.
   */
  async listWidthBesideCell(row: number, col: number): Promise<{ list: number, cell: number, scrollbar: number }> {
    return this.page.evaluate(([r, c]) => {
      const { hot } = window as unknown as EditorPlacementWindow;
      const box = hot.getActiveEditor()!.TEXTAREA_PARENT.querySelector('.handsontableEditor') as HTMLElement;
      const holder = box.querySelector('.ht_master .wtHolder') as HTMLElement;

      return {
        list: box.clientWidth,
        cell: hot.getCell(r, c, true)!.getBoundingClientRect().width,
        scrollbar: holder.offsetWidth - holder.clientWidth,
      };
    }, [row, col]);
  }
}
