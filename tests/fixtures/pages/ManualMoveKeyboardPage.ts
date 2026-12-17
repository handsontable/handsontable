import { type Page, type Locator, expect } from '@playwright/test';
import { awaitBundle, type Bundle } from '../bundle';
import { MenuPage } from './MenuPage';

type MoveRecord = {
  axis: 'column' | 'row';
  columns?: number[];
  rows?: number[];
  finalIndex: number;
  dropIndex: number | undefined;
  orderChanged: boolean;
};

type TreeRow = { name: string; __children?: TreeRow[] };

type HotWindow = Window & {
  hot: {
    getDataAtRow(row: number): unknown[];
    getSourceData(): unknown[];
    loadData(data: unknown[]): void;
    getDataAtCol(col: number): unknown[];
    setDataAtCell(row: number, col: number, value: unknown): void;
    getSelected(): number[][] | undefined;
    selectCell(row: number, col: number, endRow?: number, endCol?: number): boolean;
    selectCells(ranges: number[][]): boolean;
    updateSettings(settings: Record<string, unknown>): void;
    getPlugin(name: 'undoRedo'): { isUndoAvailable(): boolean };
    getPlugin(name: 'manualColumnMove'): { destroy(): void };
    getPlugin(name: 'filters'): {
      addCondition(column: number, name: string, args: unknown[]): void;
      filter(): void;
    };
    getPlugin(name: 'nestedRows'): {
      enabled: boolean;
      collapseParent(row: number): boolean;
      dataManager: { getRawSourceData(): TreeRow[] };
    };
    getPlugin(name: 'autoColumnSize'): { recalculateAllColumnsWidth(): void };
    destroy(): void;
    rootElement: HTMLElement;
    getSelectedRangeActive(): { highlight: { row: number; col: number } } | undefined;
    addHook(name: string, callback: (...args: unknown[]) => unknown, orderIndex?: number): void;
    deselectCell(): void;
    batch(callback: () => void): void;
    unlisten(): void;
    setCellMeta(row: number, col: number, key: string, value: unknown): void;
    getCellMeta(row: number, col: number): Record<string, unknown>;
    getCoords(element: Element): { row: number; col: number } | null;
    countRows(): number;
  };
  moves: MoveRecord[];
  vetoed: number;
  pageErrors?: string[];
  buildGrid(extraSettings?: Record<string, unknown>): void;
};

/**
 * Page Object for the fixture of moving columns and rows without a drag: the keyboard move and the menu items.
 */
export class ManualMoveKeyboardPage {
  readonly page: Page;
  readonly theme: string;
  readonly bundle: Bundle;
  readonly grid: Locator;

  constructor(page: Page, theme = 'main', bundle: Bundle = 'umd') {
    this.page = page;
    this.theme = theme;
    this.bundle = bundle;
    this.grid = page.getByTestId('grid');
  }

  /**
   * Navigates to the fixture and waits for the default grid.
   *
   * @param {string} [scheme='light'] The color scheme of the theme.
   */
  async goto(scheme: 'light' | 'dark' = 'light'): Promise<void> {
    const query = `theme=${this.theme}&bundle=${this.bundle}&scheme=${scheme}`;

    await this.page.goto(`/tests/fixtures/demo/manual-move-keyboard.html?${query}`);
    await awaitBundle(this.page);
    await this.expectBuilt();
  }

  /**
   * Rebuilds the grid with extra settings merged over the fixture defaults.
   *
   * @param {object} extraSettings JSON-serializable settings.
   */
  async rebuild(extraSettings: Record<string, unknown>): Promise<void> {
    await this.page.evaluate(settings => (window as unknown as HotWindow).buildGrid(settings), extraSettings);
    await this.expectBuilt();
  }

  /**
   * Calls `updateSettings()` on the grid.
   *
   * @param {object} settings JSON-serializable settings.
   */
  async updateSettings(settings: Record<string, unknown>): Promise<void> {
    await this.page.evaluate(nextSettings => (window as unknown as HotWindow).hot.updateSettings(nextSettings), settings);
  }

  /**
   * Loads a copy of the grid's data with `loadData()`, as a sheet switch does.
   */
  async reloadData(): Promise<void> {
    await this.page.evaluate(() => {
      const { hot } = window as unknown as HotWindow;

      hot.loadData(hot.getSourceData().map(row => (Array.isArray(row) ? [...row] : row)));
    });
  }

  /**
   * Sends the grid's data back with `updateSettings()`, with the other settings given, as the React and Angular
   * wrappers do on every render.
   *
   * @param {object} settings JSON-serializable settings sent along with `data`.
   */
  async resendData(settings: Record<string, unknown> = {}): Promise<void> {
    await this.page.evaluate((nextSettings) => {
      const { hot } = window as unknown as HotWindow;
      const nestedRows = hot.getPlugin('nestedRows');

      // `getSourceData()` lists nested rows one by one, and an application sends them as a tree
      hot.updateSettings({
        ...nextSettings,
        data: nestedRows.enabled ? nestedRows.dataManager.getRawSourceData() : hot.getSourceData(),
      });
    }, settings);
  }

  /**
   * Clears the selection through the API, as a click outside the grid does.
   */
  async deselect(): Promise<void> {
    await this.page.evaluate(() => (window as unknown as HotWindow).hot.deselectCell());
  }

  /**
   * Makes the grid stop listening to the keyboard, as a click outside the grid with `outsideClickDeselects: false`
   * does.
   */
  async unlisten(): Promise<void> {
    await this.page.evaluate(() => (window as unknown as HotWindow).hot.unlisten());
  }

  /**
   * Removes the four move items from the default context menu, the way the migration guide shows: `addHook()` with
   * an order index that runs after the plugins' own listeners.
   */
  async removeMoveItemsWithHooks(): Promise<void> {
    await this.page.evaluate(() => {
      const { hot } = window as unknown as HotWindow;
      const moveKeys = ['move_column_left', 'move_column_right', 'move_row_up', 'move_row_down'];
      const removeMoveItems = (options: unknown) => {
        const menu = options as { items: { key?: string }[] };

        menu.items = menu.items.filter(item => !moveKeys.includes(item.key ?? ''));
      };

      hot.addHook('afterContextMenuDefaultOptions', removeMoveItems, 2);
    });
  }

  /**
   * Sends a `keydown` of `Ctrl`+`Alt`+`G` to the focused element, as Windows reports `AltGr`+`G`, or as a plain
   * chord when `altGraph` is `false`. A real key press cannot set the `AltGraph` modifier state.
   *
   * @param {boolean} altGraph Whether the event reports `AltGr` held.
   */
  async dispatchStartChord(altGraph: boolean): Promise<void> {
    await this.page.evaluate((withAltGraph) => {
      const target = document.activeElement ?? document.body;
      // the grid reads `Cmd` as the chord's first key on macOS, `Ctrl` elsewhere
      const isMac = /Mac/.test(navigator.platform);
      const init: KeyboardEventInit & { modifierAltGraph?: boolean; keyCode?: number; which?: number } = {
        key: 'g', code: 'KeyG', keyCode: 71, which: 71, ctrlKey: !isMac, metaKey: isMac, altKey: true,
        modifierAltGraph: withAltGraph, bubbles: true, cancelable: true, composed: true,
      };
      const event = new KeyboardEvent('keydown', init);

      // `keyCode` and `which` are read-only on a constructed event, and the shortcut manager reads them
      Object.defineProperty(event, 'keyCode', { value: 71 });
      Object.defineProperty(event, 'which', { value: 71 });

      if (withAltGraph) {
        Object.defineProperty(event, 'getModifierState', { value: (key: string) => key === 'AltGraph' });
      }

      target.dispatchEvent(event);
    }, altGraph);
  }

  /**
   * Tells whether the grid's root element carries the class that marks a running keyboard move of the axis.
   *
   * @param {string} axis `columns` or `rows`.
   */
  async isMarkedAsMoving(axis: 'columns' | 'rows'): Promise<boolean> {
    return this.page.evaluate(name => (window as unknown as HotWindow).hot.rootElement
      .classList.contains(`on-keyboard-moving--${name}`), axis);
  }

  /**
   * Destroys the ManualColumnMove plugin alone, as a plugin's teardown does.
   */
  async destroyColumnMovePlugin(): Promise<void> {
    await this.page.evaluate(() => (window as unknown as HotWindow).hot.getPlugin('manualColumnMove').destroy());
  }

  /**
   * Destroys the grid, and records the errors the page throws from then on.
   */
  async destroyGrid(): Promise<void> {
    await this.page.evaluate(() => {
      const win = window as unknown as HotWindow;

      win.pageErrors = [];
      win.addEventListener('error', event => win.pageErrors!.push(String(event.message)));
      win.hot.destroy();
    });
  }

  /**
   * Reads the errors the page threw since `destroyGrid()`.
   */
  async pageErrors(): Promise<string[]> {
    return this.page.evaluate(() => (window as unknown as HotWindow).pageErrors ?? []);
  }

  /**
   * Makes every `beforeColumnMove` and `beforeRowMove` refuse the move.
   */
  async vetoMoves(): Promise<void> {
    await this.page.evaluate(() => {
      const win = window as unknown as HotWindow;
      const veto = () => {
        win.vetoed += 1;

        return false;
      };

      win.vetoed = 0;
      win.hot.addHook('beforeColumnMove', veto);
      win.hot.addHook('beforeRowMove', veto);
    });
  }

  /**
   * Reads the first and the last column of the last selected range.
   */
  async selectedColumns(): Promise<number[]> {
    return (await this.selected() ?? []).slice(-1).flatMap(([, fromColumn, , toColumn]) => [fromColumn, toColumn]);
  }

  /**
   * Makes the next `afterColumnMove` throw, as a broken listener of an application does.
   */
  async throwFromNextMove(): Promise<void> {
    await this.page.evaluate(() => {
      const { hot } = window as unknown as HotWindow;
      let thrown = false;

      hot.addHook('afterColumnMove', () => {
        if (!thrown) {
          thrown = true;
          throw new Error('A listener failed');
        }
      });
    });
  }

  /**
   * Runs an empty `batch()`, an operation that writes nothing.
   */
  async runEmptyBatch(): Promise<void> {
    await this.page.evaluate(() => (window as unknown as HotWindow).hot.batch(() => {}));
  }

  /**
   * Measures every column again, as AutoColumnSize does on its own for the columns it measures after a draw.
   */
  async measureColumns(): Promise<void> {
    await this.page.evaluate(() =>
      (window as unknown as HotWindow).hot.getPlugin('autoColumnSize').recalculateAllColumnsWidth());
  }

  /**
   * Makes every `afterColumnMove` write a cell, as an application that saves the order next to the data does.
   */
  async writeOnEachColumnMove(): Promise<void> {
    await this.page.evaluate(() => {
      const win = window as unknown as HotWindow;
      let count = 0;

      win.hot.addHook('afterColumnMove', () => {
        count += 1;
        win.hot.setDataAtCell(5, 5, `moved ${count}`);
      });
    });
  }

  /**
   * Reads how many moves `vetoMoves()` refused.
   */
  async vetoedCount(): Promise<number> {
    return this.page.evaluate(() => (window as unknown as HotWindow).vetoed);
  }

  /**
   * Tells whether the grid has an undo step.
   */
  async isUndoAvailable(): Promise<boolean> {
    return this.page.evaluate(() => (window as unknown as HotWindow).hot.getPlugin('undoRedo').isUndoAvailable());
  }

  /**
   * Reads the focus of the active selection layer.
   */
  async focus(): Promise<{ row: number; col: number } | undefined> {
    return this.page.evaluate(() => {
      const highlight = (window as unknown as HotWindow).hot.getSelectedRangeActive()?.highlight;

      return highlight ? { row: highlight.row, col: highlight.col } : undefined;
    });
  }

  /**
   * Reads where the browser's focus is, and the treegrid attributes of that row: the name of the row, and
   * `level`, `position` and `setSize` as assistive technologies get them. Returns `null` when the focus is not on a
   * cell or a header of the grid.
   */
  async focusedTreeRow(): Promise<{
    name: unknown; level: string | null; position: string | null; setSize: string | null;
  } | null> {
    return this.page.evaluate(() => {
      const { hot } = window as unknown as HotWindow;
      const element = document.activeElement?.closest('th, td') ?? null;
      const coords = element && hot.rootElement.contains(element) ? hot.getCoords(element) : null;

      if (!element || !coords) {
        return null;
      }

      const row = element.closest('tr')!;

      return {
        name: hot.getDataAtRow(coords.row)[0],
        level: row.getAttribute('aria-level'),
        position: row.getAttribute('aria-posinset'),
        setSize: row.getAttribute('aria-setsize'),
      };
    });
  }

  /**
   * Reads the values of the first row, which name the columns in their order (`A1`, `B1`, ...).
   */
  async columnOrder(): Promise<unknown[]> {
    return this.page.evaluate(() => (window as unknown as HotWindow).hot.getDataAtRow(0));
  }

  /**
   * Reads the values of a visual column.
   *
   * @param {number} col The visual column.
   */
  async columnValues(col: number): Promise<unknown[]> {
    return this.page.evaluate(index => (window as unknown as HotWindow).hot.getDataAtCol(index), col);
  }

  /**
   * Writes a cell through the API, as an application's timer or save callback does.
   *
   * @param {number} row The visual row.
   * @param {number} col The visual column.
   * @param {unknown} value The value.
   */
  async writeCell(row: number, col: number, value: unknown): Promise<void> {
    await this.page.evaluate(([r, c, v]) => (window as unknown as HotWindow).hot.setDataAtCell(r as number, c as number, v),
      [row, col, value]);
  }

  /**
   * Reads the values of the first column, which name the rows in their order (`A1`, `A2`, ...).
   */
  async rowOrder(): Promise<unknown[]> {
    return this.page.evaluate(() => (window as unknown as HotWindow).hot.getDataAtCol(0));
  }

  /**
   * Reads the selection as `getSelected()` returns it.
   */
  async selected(): Promise<number[][] | undefined> {
    return this.page.evaluate(() => (window as unknown as HotWindow).hot.getSelected());
  }

  /**
   * Reads the nested rows as an outline, one line per row with `- ` for each level, collapsed rows included. The
   * order of the rows alone does not say which parent a row has.
   */
  async tree(): Promise<string[]> {
    return this.page.evaluate(() => {
      const outline = (rows: TreeRow[], indent: string): string[] => rows
        .flatMap(row => [`${indent}${row.name}`, ...outline(row.__children ?? [], `${indent}- `)]);

      return outline(
        (window as unknown as HotWindow).hot.getPlugin('nestedRows').dataManager.getRawSourceData(), ''
      );
    });
  }

  /**
   * Filters the first column by a list of values through the API.
   *
   * @param {string[]} values The values to keep.
   */
  async filterByNames(values: string[]): Promise<void> {
    await this.page.evaluate((names) => {
      const filters = (window as unknown as HotWindow).hot.getPlugin('filters');

      filters.addCondition(0, 'by_value', [names]);
      filters.filter();
    }, values);
  }

  /**
   * Collapses a parent row through the API.
   *
   * @param {number} row Visual row index of the parent.
   */
  async collapseParent(row: number): Promise<void> {
    await this.page.evaluate(
      visualRow => (window as unknown as HotWindow).hot.getPlugin('nestedRows').collapseParent(visualRow), row
    );
  }

  /**
   * Gives the first cell of a row a class name, as cell meta.
   *
   * @param {number} row Visual row index.
   * @param {string} className The class name.
   */
  async markRow(row: number, className: string): Promise<void> {
    await this.page.evaluate(([visualRow, name]) => {
      (window as unknown as HotWindow).hot.setCellMeta(visualRow as number, 0, 'className', name);
    }, [row, className]);
  }

  /**
   * Reads the class name each row's first cell has in its meta, with the value of the cell: `['Li Wei: marked']`.
   */
  async markedRows(): Promise<string[]> {
    return this.page.evaluate(() => {
      const { hot } = window as unknown as HotWindow;

      return hot.getDataAtCol(0).flatMap((value, row) => {
        const { className } = hot.getCellMeta(row, 0);

        return className ? [`${value}: ${className}`] : [];
      });
    });
  }

  /**
   * Reads the moves the grid reported through `afterColumnMove` and `afterRowMove`.
   */
  async moves(): Promise<MoveRecord[]> {
    return this.page.evaluate(() => (window as unknown as HotWindow).moves);
  }

  /**
   * Selects ranges through the API.
   *
   * @param {number[][]} ranges The ranges, `[row, col, row2, col2]` each.
   */
  async selectCells(ranges: number[][]): Promise<void> {
    await this.page.evaluate(nextRanges => (window as unknown as HotWindow).hot.selectCells(nextRanges), ranges);
  }

  /**
   * Returns a data cell of the master table.
   *
   * @param {number} row The rendered row.
   * @param {number} col The rendered column.
   */
  cell(row: number, col: number): Locator {
    return this.grid.locator('.ht_master tbody tr').nth(row).locator('td').nth(col);
  }

  /**
   * Returns the header of a rendered column, in the top overlay.
   *
   * @param {number} col The rendered column.
   */
  columnHeader(col: number): Locator {
    // the first header cell of the row is the corner above the row headers
    return this.grid.locator('.ht_clone_top thead tr:last-child th').nth(col + 1);
  }

  /**
   * Returns the label of a rendered column's header. A press on the middle of a header can land on the dropdown
   * menu button, which opens the menu instead of selecting the column.
   *
   * @param {number} col The rendered column.
   */
  columnHeaderLabel(col: number): Locator {
    return this.columnHeader(col).locator('.colHeader');
  }

  /**
   * Returns the header of a rendered row, in the inline-start overlay.
   *
   * @param {number} row The rendered row.
   */
  rowHeader(row: number): Locator {
    return this.grid.locator('.ht_clone_inline_start tbody tr').nth(row).locator('th');
  }

  /**
   * Returns the polite live region of the announcer.
   */
  politeRegion(): Locator {
    return this.page.locator('[role="status"][aria-live="polite"]');
  }

  /**
   * Returns the page object of the context menu.
   */
  contextMenu(): MenuPage {
    return new MenuPage(this.page, 'context');
  }

  /**
   * Returns the page object of the column menu.
   */
  dropdownMenu(): MenuPage {
    return new MenuPage(this.page, 'dropdown');
  }

  /**
   * Returns the dropdown menu button of a rendered column's header.
   *
   * @param {number} col The rendered column.
   */
  dropdownButton(col: number): Locator {
    return this.columnHeader(col).locator('.changeType');
  }

  /**
   * Waits until the grid is built, and fails with the constructor's error when it threw.
   */
  async expectBuilt(): Promise<void> {
    await expect(this.grid).not.toHaveAttribute('data-init-error');
    await expect(this.page.getByTestId('grid-root')).toBeVisible();
  }
}
