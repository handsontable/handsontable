import { type Locator, type Page, expect } from '@playwright/test';
import { awaitBundle } from '../bundle';

/**
 * Which grid of the fixture a locator addresses: the cell type set through the `cell` option, or
 * through `setCellMeta()` after construction.
 */
export type CellTypeGridName = 'option' | 'runtime';

/**
 * Page Object for the fixture with a `type: 'text'` cell inside a `type: 'date'` column.
 */
export class CellTypeOverColumnTypePage {
  readonly page: Page;
  readonly theme: string;
  readonly bundle: string;

  constructor(page: Page, theme = 'main', bundle = 'umd') {
    this.page = page;
    this.theme = theme;
    this.bundle = bundle;
  }

  /**
   * Opens the fixture and waits for the bundle and the last grid's first data cell.
   */
  async goto(): Promise<void> {
    await this.page.goto(`/tests/fixtures/demo/cell-type-over-column-type.html?theme=${this.theme}&bundle=${this.bundle}`);
    await awaitBundle(this.page);

    const buildError = await this.page.evaluate(() => (window as unknown as { htBuildError?: string }).htBuildError);

    if (buildError) {
      throw new Error(`The fixture grids failed to build: ${buildError}`);
    }

    await expect(this.cell('runtime', 0, 0)).toBeVisible();
  }

  /**
   * Returns a data cell through its fixture-owned test id.
   */
  cell(grid: CellTypeGridName, row: number, col: number): Locator {
    return this.page.getByTestId(`${grid}-${row}-${col}`);
  }
}
