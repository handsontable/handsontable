import { type Locator, expect } from '@playwright/test';
import { awaitBundle, awaitFixtureBuilt } from '../bundle';
import { MenuPage } from './MenuPage';
import { PendingChangesPage } from './PendingChangesPage';

/**
 * The query params of the PendingChanges formulas fixture. Each one maps to an allowlisted value in the
 * fixture's head script.
 */
export interface PendingChangesFormulasOptions {
  showPrevious?: boolean;
  /**
   * Shows the grid in a sheets bar workbook: `Items` and `Summary` (`D1` is `=Items!D4`).
   */
  sheets?: boolean;
}

/**
 * One `afterChange` call: its source and the `[row, prop]` of each change.
 */
export interface AfterChangeCall {
  source: string;
  cells: Array<[number, number]>;
}

/**
 * Page Object for PendingChanges with Formulas: array rows `[Item, Qty, Price, Value]`, three items whose
 * `Value` is `=Qty*Price` (Bolts 2 x 10, Nuts 3 x 20, Washers 4 x 30) and a `Total` row whose `Value` is
 * `=SUM(D1:D3)` (visual row 3, column 3). HyperFormula is the engine, the context menu and UndoRedo are on,
 * and a session is open from init. `cell()`, `typeIntoCell()`, `pendingCells()`, `commit()`, `discard()`,
 * `writeWithBypass()` and the undo and redo shortcuts come from {@link PendingChangesPage}.
 */
export class PendingChangesFormulasPage extends PendingChangesPage {
  /**
   * Navigate to the fixture and wait for the grid to render.
   */
  async gotoFormulas(options: PendingChangesFormulasOptions = {}): Promise<void> {
    const params = new URLSearchParams({
      theme: this.theme,
      bundle: this.bundle,
      showPrevious: options.showPrevious ? '1' : '0',
      sheets: options.sheets ? '1' : '0',
    });

    await this.page.goto(`/tests/fixtures/demo/pending-changes-formulas.html?${params}`);
    await awaitBundle(this.page);
    await awaitFixtureBuilt(this.page);
    await expect(this.cell(0, 0)).toBeVisible();
  }

  /**
   * Switches the sheet with a real click on its tab in the sheets bar, and waits until the tab is the active
   * one.
   */
  async clickSheetTab(name: string): Promise<void> {
    const tab = this.page.locator('.ht-sheets-bar').getByRole('button', { name, exact: true });

    await tab.locator('.ht-sheets-bar__tab-label').click();
    await expect(tab).toHaveAttribute('aria-current', 'true');
  }

  /**
   * The `afterChange` calls since the grid was built: the source and the `[row, prop]` of each change.
   */
  async afterChangeCalls(): Promise<AfterChangeCall[]> {
    return this.page.evaluate(() => JSON.parse(JSON.stringify((window as any).afterChangeCalls)));
  }

  /**
   * A copy of the application's own data array, row by row.
   */
  async appRows(): Promise<unknown[][]> {
    return this.page.evaluate(() => (window as any).appData.map((row: unknown[]) => row.slice()));
  }

  /**
   * What the formula engine holds for the grid's sheet (formulas as their text) and what the grid shows
   * through the pending layer (`getSourceDataArray()`), read in one evaluation. The two are equal whenever
   * the plugin kept the engine on the pending layer.
   */
  async engineAndGrid(): Promise<{ engine: unknown[][]; grid: unknown[][] }> {
    return this.page.evaluate(() => {
      const hot = (window as any).hot;
      const formulas = hot.getPlugin('formulas');
      // The engine leaves an empty cell out of its serialized sheet; the grid reads it as `null`.
      const engine = formulas.engine.getSheetSerialized(formulas.sheetId)
        .map((row: unknown[]) => Array.from({ length: 4 }, (_, column) => row[column] ?? null));

      return { engine, grid: hot.getSourceDataArray() };
    });
  }

  /**
   * Writes a value the way a server push does, with the `'pendingChanges.bypass'` source: through
   * `setDataAtCell()` (visual row) or `setSourceDataAtCell()` (physical row). The rows are arrays, so the
   * column is its index.
   */
  async serverWrite(
    method: 'setDataAtCell' | 'setSourceDataAtCell', row: number, column: number, value: unknown,
  ): Promise<void> {
    await this.page.evaluate(([m, r, c, v]) => {
      (window as any).hot[m](r, c, v, 'pendingChanges.bypass');
    }, [method, row, column, value] as const);
  }

  /**
   * The committed value, crossed out, that `showPrevious` puts before the new one.
   */
  previousValue(row: number, col: number): Locator {
    return this.cell(row, col).locator('del.htPendingPrevious');
  }

  /**
   * The new value: the renderer's own nodes, moved into the value box when the old value is shown.
   */
  newValue(row: number, col: number): Locator {
    return this.cell(row, col).locator('.htPendingNew');
  }

  /**
   * Opens the context menu on a cell with a real right click, picks an item by its visible label, and
   * waits for the menu to close.
   */
  async contextMenuOnCell(row: number, col: number, label: string): Promise<void> {
    const menu = new MenuPage(this.page, 'context');

    await this.cell(row, col).click({ button: 'right' });
    await menu.expectOpen();
    await menu.clickItem(label);
    await menu.expectClosed();
  }
}
