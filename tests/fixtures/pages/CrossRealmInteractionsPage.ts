import { type Locator, expect } from '@playwright/test';
import { UiHostPage } from './UiHostPage';

interface GridWindow {
  hot: {
    rootElement: HTMLElement;
    rootDocument: Document;
    rootWindow: Window & typeof globalThis;
    selectCell(row: number, col: number): void;
    getSelected(): number[][] | undefined;
    getDataAtCell(row: number, col: number): unknown;
    getColWidth(col: number): number;
    getSettings(): { fixedColumnsStart: number };
    getCell(row: number, col: number, topmost: boolean): HTMLElement | null;
    getActiveEditor(): { isOpened(): boolean } | undefined;
    scrollViewportTo(options: { row?: number, col?: number }): boolean;
    refreshDimensions(): void;
    render(): void;
    getPlugin(name: 'contextMenu'): { open(event: Event): void };
  };
}

/**
 * Page object for the gestures that have to work the same in the page and in a same-origin iframe.
 * It drives the grid with the real pointer: `boundingBox()` answers in the page's coordinates for a
 * node of the iframe too, which is what `page.mouse` takes.
 */
export class CrossRealmInteractionsPage extends UiHostPage {
  /**
   * The center of an element in the page's coordinates.
   *
   * @param {Locator} locator The element.
   * @returns {Promise<{ x: number, y: number }>} The point.
   */
  async centerOf(locator: Locator): Promise<{ x: number, y: number }> {
    const box = await locator.boundingBox();

    if (!box) {
      throw new Error('The element is not laid out');
    }

    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }

  /**
   * A point beyond the grid's inline-end edge, level with a row.
   *
   * @param {number} row The visual row index.
   * @returns {Promise<{ x: number, y: number }>} The point.
   */
  async pointBeyondGridAtRow(row: number): Promise<{ x: number, y: number }> {
    const gridBox = await this.gridScope.locator('.ht_master .wtHolder').boundingBox();
    const { y } = await this.centerOf(this.cell(row, 0));

    if (!gridBox) {
      throw new Error('The grid is not laid out');
    }

    return { x: gridBox.x + gridBox.width * 1.2, y };
  }

  /**
   * Presses on an element and moves through the given points, leaving the button down.
   *
   * @param {Locator} from The element to press.
   * @param {Array} points The points to move through.
   */
  async pressAndMove(from: Locator, points: { x: number, y: number }[]): Promise<void> {
    const start = await this.centerOf(from);

    await this.page.mouse.move(start.x, start.y);
    await this.page.mouse.down();

    for (const point of points) {
      await this.page.mouse.move(point.x, point.y, { steps: 6 });
    }
  }

  /**
   * The selected ranges.
   *
   * @returns {Promise<number[][] | null>} The ranges, or `null` with no selection.
   */
  async selected(): Promise<number[][] | null> {
    return this.page.evaluate(() => (window as unknown as GridWindow).hot.getSelected() ?? null);
  }

  /**
   * The values of one column in the given rows.
   *
   * @param {number[]} rows The visual row indexes.
   * @param {number} col The visual column index.
   * @returns {Promise<unknown[]>} The values.
   */
  async valuesInColumn(rows: number[], col: number): Promise<unknown[]> {
    return this.page.evaluate(([r, c]) => (r as number[])
      .map(row => (window as unknown as GridWindow).hot.getDataAtCell(row, c as number)), [rows, col]);
  }

  /**
   * Whether the active cell editor is open.
   *
   * @returns {Promise<boolean>} `true` when it is open.
   */
  async isEditorOpen(): Promise<boolean> {
    return this.page.evaluate(() =>
      (window as unknown as GridWindow).hot.getActiveEditor()?.isOpened() ?? false);
  }

  /**
   * The number of columns frozen at the inline-start edge.
   *
   * @returns {Promise<number>} The count.
   */
  async frozenStartCount(): Promise<number> {
    return this.page.evaluate(() => (window as unknown as GridWindow).hot.getSettings().fixedColumnsStart);
  }

  /**
   * The width the grid reports for a column.
   *
   * @param {number} col The visual column index.
   * @returns {Promise<number>} The width.
   */
  async columnWidth(col: number): Promise<number> {
    return this.page.evaluate(c => (window as unknown as GridWindow).hot.getColWidth(c), col);
  }

  /**
   * Puts empty space before the grid, so its start edges are away from the window's.
   *
   * @param {string} padding The CSS `padding` of the grid document's body.
   */
  async padDocument(padding: string): Promise<void> {
    await this.page.evaluate((value) => {
      const { hot } = window as unknown as GridWindow;

      hot.rootDocument.body.style.padding = value;
      hot.refreshDimensions();
      hot.render();
    }, padding);
  }

  /**
   * Scrolls the window that holds the grid.
   *
   * @param {number} x The horizontal offset.
   * @param {number} y The vertical offset.
   */
  async scrollGridWindowTo(x: number, y: number): Promise<void> {
    await this.page.evaluate(([left, top]) =>
      (window as unknown as GridWindow).hot.rootWindow.scrollTo(left, top), [x, y]);
    await this.#waitForGridFrames();
  }

  /**
   * Calls `scrollViewportTo()`.
   *
   * @param {object} target The visual row, column, or both.
   */
  async scrollViewportTo(target: { row?: number, col?: number }): Promise<void> {
    await this.page.evaluate(value => (window as unknown as GridWindow).hot.scrollViewportTo(value), target);
  }

  /**
   * Whether a whole cell is inside the viewport of the window that holds the grid.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   * @returns {Promise<boolean>} `false` also when the cell is not rendered.
   */
  async isCellInWindow(row: number, col: number): Promise<boolean> {
    return this.page.evaluate(([r, c]) => {
      const { hot } = window as unknown as GridWindow;
      const rect = hot.getCell(r, c, true)?.getBoundingClientRect();

      return rect !== undefined && rect.left >= 0 && rect.top >= 0 &&
        rect.right <= hot.rootWindow.innerWidth && rect.bottom <= hot.rootWindow.innerHeight;
    }, [row, col]);
  }

  /**
   * Opens the context menu through its API with a mouse event of the grid's own window, the way a
   * handler in that document passes one on, and returns how far the menu's corner is from the event.
   *
   * @param {{ x: number, y: number }} point The event's point in the grid window's viewport.
   * @returns {Promise<number>} The distance in pixels on the axis where it is larger.
   */
  async openContextMenuWithEvent(point: { x: number, y: number }): Promise<number> {
    await this.page.evaluate(({ x, y }) => {
      const { hot } = window as unknown as GridWindow;
      const event = new hot.rootWindow.MouseEvent('click', { clientX: x, clientY: y, bubbles: true });

      hot.selectCell(0, 0);
      // The dispatch is what gives the event its target.
      hot.getCell(0, 0, true)?.dispatchEvent(event);
      hot.getPlugin('contextMenu').open(event);
    }, point);
    await this.menu('context').expectOpen();

    return this.page.evaluate(({ x, y }) => {
      const { hot } = window as unknown as GridWindow;
      const menu = Array.from(hot.rootDocument.querySelectorAll('.htContextMenu'))
        .find(element => element.getClientRects().length > 0);

      if (!menu) {
        throw new Error('The context menu is not in the grid\'s document');
      }

      const rect = menu.getBoundingClientRect();

      return Math.max(Math.abs(rect.left - x), Math.abs(rect.top - y));
    }, point);
  }

  /**
   * The heights of the column header rows in one of the grid's tables.
   *
   * @param {'master' | 'corner'} table The master table or the frozen top corner.
   * @returns {Promise<number[]>} One height per header level.
   */
  async headerRowHeights(table: 'master' | 'corner'): Promise<number[]> {
    const root = table === 'master' ? '.ht_master' : '.ht_clone_top_inline_start_corner';

    return this.gridScope.locator(`${root} thead tr`)
      .evaluateAll(rows => rows.map(row => row.getBoundingClientRect().height));
  }

  /**
   * The bar that changes the number of columns frozen at the inline-start edge.
   *
   * @returns {Locator} The bar.
   */
  startFreezeBar(): Locator {
    return this.gridScope.locator('.ht-freeze-bar--start:not(.ht-freeze-bar--segment)');
  }

  /**
   * The column resize handle.
   *
   * @returns {Locator} The handle.
   */
  columnResizeHandle(): Locator {
    return this.gridScope.locator('.manualColumnResizer');
  }

  /**
   * The handle that moves the bottom edge of the selection.
   *
   * @returns {Locator} The handle.
   */
  bottomSelectionHandle(): Locator {
    return this.gridScope.locator('.ht_master .wtSelectionHandle--bottom:visible').first();
  }

  /**
   * The grid's root while a click is awaited that picks the new edge of the selection.
   *
   * @returns {Locator} The root, or nothing when no pick is on.
   */
  selectionPickRoot(): Locator {
    return this.gridScope.locator('[class*="ht__picking-selection--"]');
  }

  /**
   * Builds a grid whose editor shows a panel that the page's document created and the grid's document
   * holds, the way a picker library loaded in the page makes one. The editor names the panel in
   * `afterOpen`, so the grid alone tells that a press in it is a press in the editor.
   */
  async buildGridWithPagePanelEditor(): Promise<void> {
    await this.buildGridWith(async() => {
      const win = window as unknown as {
        buildGrid(settings: object): Promise<void>,
        Handsontable: { editors: { editorFactory(definition: object): unknown } },
      };
      const panel = document.createElement('div');
      const option = document.createElement('div');

      panel.setAttribute('data-testid', 'page-panel');
      panel.style.cssText = 'position: fixed; top: 250px; left: 20px; width: 150px; padding: 8px;';
      option.setAttribute('data-testid', 'page-panel-option');
      option.tabIndex = 0;
      option.textContent = 'option';
      panel.appendChild(option);

      await win.buildGrid({
        data: [['a', 'b'], ['c', 'd']],
        width: 300,
        height: 150,
        editor: win.Handsontable.editors.editorFactory({
          init(editor: { input: HTMLElement, hot: { rootDocument: Document } }) {
            editor.input = editor.hot.rootDocument.createElement('input');
          },
          afterOpen(editor: { preventCloseElement: HTMLElement, hot: { rootDocument: Document } }) {
            editor.hot.rootDocument.body.appendChild(panel);
            editor.preventCloseElement = panel;
          },
        }),
      });
    });
  }

  /**
   * How far the pointer is outside the preview a header drag draws, along the axis of the move.
   *
   * @param {'column' | 'row'} axis The moved headers.
   * @param {{ x: number, y: number }} pointer The pointer in the page's coordinates.
   * @returns {Promise<number>} `0` when the pointer is over the preview.
   */
  async pointerDistanceFromMovePreview(axis: 'column' | 'row', pointer: { x: number, y: number }): Promise<number> {
    const name = axis === 'column' ? 'Column' : 'Row';
    const box = await this.gridScope.locator(`.ht__manual${name}Move--backlight`).boundingBox();

    if (!box) {
      return Number.POSITIVE_INFINITY;
    }

    const [start, size, at] = axis === 'column' ?
      [box.x, box.width, pointer.x] : [box.y, box.height, pointer.y];

    return Math.max(start - at, at - (start + size), 0);
  }

  /**
   * Builds a grid with movable rows between two tall blocks inside a box that scrolls them all, and
   * scrolls the box to the grid. The box, not the grid's holder, then owns the vertical scroll.
   */
  async buildRowMoveGridInScrolledBox(): Promise<void> {
    await this.buildGridWith(async() => {
      await (window as unknown as { buildGrid(settings: object): Promise<void> }).buildGrid({
        data: Array.from({ length: 30 }, (_, row) => [`A${row}`, `B${row}`]),
        rowHeaders: true,
        manualRowMove: true,
        beforeInit(this: { rootElement: HTMLElement }) {
          const container = this.rootElement.closest('[data-testid="grid"]');

          if (!container?.parentElement) {
            throw new Error('The grid container is not in the document');
          }

          const doc = container.ownerDocument;
          const box = doc.createElement('div');
          const before = doc.createElement('div');
          const after = doc.createElement('div');

          box.setAttribute('data-testid', 'scrolling-box');
          box.style.cssText = 'width: 400px; height: 300px; overflow: auto;';
          before.style.height = '600px';
          after.style.height = '600px';
          container.parentElement.appendChild(box);
          box.append(before, container, after);
        },
      });
    });
    await this.gridScope.getByTestId('scrolling-box').evaluate((box) => {
      box.scrollTop = 600;
    });
    await this.#waitForGridFrames();
    await expect(this.rowHeader(0)).toBeInViewport();
  }

  /**
   * A row header in the table that draws it on top.
   *
   * @param {number} row The visual row index.
   * @returns {Locator} The header.
   */
  rowHeader(row: number): Locator {
    return this.gridScope.locator('.ht_clone_inline_start tbody tr').nth(row).locator('th');
  }

  /**
   * Sends a mouse event of the grid's own window to the master holder, at the edge where its vertical
   * scrollbar is. A headless browser draws no scrollbar for the real pointer to press.
   *
   * @param {'mousedown' | 'mouseup'} type The event type.
   */
  async sendScrollbarEvent(type: 'mousedown' | 'mouseup'): Promise<void> {
    await this.gridScope.locator('.ht_master .wtHolder').evaluate((holder, eventType) => {
      const view = holder.ownerDocument.defaultView;
      const rect = holder.getBoundingClientRect();

      if (!view) {
        throw new Error('The holder is in no window');
      }

      holder.dispatchEvent(new view.MouseEvent(eventType, {
        bubbles: true,
        button: 0,
        clientX: rect.right - 1,
        clientY: rect.top + rect.height / 2,
      }));
    }, type);
  }

  /**
   * Scrolls the master holder down.
   *
   * @param {number} top The scroll offset.
   */
  async scrollHolderTo(top: number): Promise<void> {
    await this.gridScope.locator('.ht_master .wtHolder').evaluate((holder, value) => {
      holder.scrollTop = value;
    }, top);
  }

  /**
   * The inline `position` the engine writes on the master spreader.
   *
   * @returns {Promise<string>} The value.
   */
  async spreaderPosition(): Promise<string> {
    return this.gridScope.locator('.ht_master .wtSpreader')
      .evaluate(spreader => (spreader as HTMLElement).style.position);
  }

  /**
   * Waits for two frames of the window that holds the grid: the browser dispatches a `scroll` event at
   * the start of the next frame, and the engine redraws from it.
   */
  async #waitForGridFrames(): Promise<void> {
    await this.page.evaluate(() => {
      const { rootWindow } = (window as unknown as GridWindow).hot;

      return new Promise<void>((resolve) => {
        rootWindow.requestAnimationFrame(() => rootWindow.requestAnimationFrame(() => resolve()));
      });
    });
  }
}
