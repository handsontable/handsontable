import { expect } from '@playwright/test';
import { GridPage } from './GridPage';

/**
 * What the grid states about its rows: the `aria-rowcount` of its `treegrid` element and the `aria-rowindex`
 * of every row of the grid's tree, in document order.
 */
export interface RowCountState {
  rowCount: number | null;
  rowIndexes: number[];
  heldRowIndexes: number[];
}

/**
 * Page Object for the row count the grid's `treegrid` element states (`aria-rowcount`) against the row indexes its rows
 * carry (`aria-rowindex`). It runs on the shared `grid.html` fixture, whose grid has row and column
 * headers, and changes that grid through its own API.
 */
export class AriaRowCountPage extends GridPage {
  /**
   * Applies settings to the fixture's grid. `rows` loads generated data of that many rows and four
   * columns in the same call.
   *
   * @param settings The settings to apply.
   * @param rows The number of data rows to load, when the data changes.
   */
  async configure(settings: Record<string, unknown>, rows?: number): Promise<void> {
    await this.page.evaluate(({ nextSettings, rowsToLoad }) => {
      const { hot, Handsontable } = window as unknown as {
        hot: { updateSettings(value: Record<string, unknown>): void },
        Handsontable: { helper: { createSpreadsheetData(rows: number, columns: number): unknown[][] } },
      };

      hot.updateSettings(rowsToLoad === undefined ? nextSettings : {
        ...nextSettings,
        data: Handsontable.helper.createSpreadsheetData(rowsToLoad, 4),
      });
    }, { nextSettings: settings, rowsToLoad: rows });
  }

  /**
   * Runs a method of the grid, or of one of its plugins, and renders.
   *
   * @param plugin The plugin's name, or `null` for the grid itself.
   * @param method The method to call.
   * @param args The arguments to pass.
   */
  async call(plugin: string | null, method: string, ...args: unknown[]): Promise<void> {
    await this.page.evaluate(({ pluginName, methodName, methodArgs }) => {
      const { hot } = window as unknown as {
        hot: Record<string, (...values: unknown[]) => unknown> & {
          getPlugin(name: string): Record<string, (...values: unknown[]) => unknown>,
        },
      };
      const target = pluginName === null ? hot : hot.getPlugin(pluginName);

      target[methodName](...methodArgs);
      hot.render();
    }, { pluginName: plugin, methodName: method, methodArgs: args });
  }

  /**
   * Collapses or expands the children of a nested row.
   *
   * @param row The parent's visual row.
   * @param collapsed Whether to collapse.
   */
  async setCollapsed(row: number, collapsed: boolean): Promise<void> {
    await this.page.evaluate(({ parentRow, isCollapsed }) => {
      const { hot } = window as unknown as {
        hot: { getPlugin(name: string): { collapsingUI: Record<string, (row: number) => void> } },
      };

      hot.getPlugin('nestedRows').collapsingUI[isCollapsed ? 'collapseChildren' : 'expandChildren'](parentRow);
    }, { parentRow: row, isCollapsed: collapsed });
  }

  /**
   * Reads the `aria-rowcount` of the grid's `treegrid` element and the `aria-rowindex` of every row of the
   * grid's tree, with the indexes of the rows a row hold keeps without cells (husks) listed apart as well.
   *
   * @returns The state.
   */
  async state(): Promise<RowCountState> {
    return this.grid.evaluate((container) => {
      const root = container.querySelector('.ht-wrapper.handsontable > [role]') as HTMLElement;
      const rows = Array.from(root.querySelectorAll('tr[role="row"][aria-rowindex]'));
      const indexOf = (row: Element) => Number(row.getAttribute('aria-rowindex'));
      const count = root.getAttribute('aria-rowcount');

      return {
        rowCount: count === null ? null : Number(count),
        rowIndexes: rows.map(indexOf),
        heldRowIndexes: rows.filter(row => row.classList.contains('htHeldRow')).map(indexOf),
      };
    });
  }

  /**
   * Asserts the count, and that the rows of the tree carry exactly the indexes from 1 to the count, each
   * once, in order. For a grid that renders every row.
   *
   * @param rowCount The expected `aria-rowcount`.
   */
  async expectWholeGrid(rowCount: number): Promise<void> {
    await expect.poll(() => this.state()).toMatchObject({
      rowCount,
      rowIndexes: Array.from({ length: rowCount }, (_, index) => index + 1),
    });
  }

  /**
   * Scrolls the rows the way a screen reader's cursor does: a write to the scroll position that no input
   * and no grid API explains.
   *
   * @param distance The distance to scroll by, in pixels.
   */
  async scrollRowsWithoutInput(distance: number): Promise<void> {
    await this.grid.evaluate((container, by) => {
      (container.querySelector('.ht_master .wtHolder') as HTMLElement).scrollTop += by;
    }, distance);
  }

  /**
   * Scrolls the grid to a row through its API.
   *
   * @param row The visual row.
   */
  async scrollToRow(row: number): Promise<void> {
    await this.page.evaluate((targetRow) => {
      const { hot } = window as unknown as { hot: { scrollViewportTo(target: object): boolean } };

      hot.scrollViewportTo({ row: targetRow, col: 0, verticalSnap: 'bottom' });
    }, row);
  }
}
