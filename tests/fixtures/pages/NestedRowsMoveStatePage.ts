import { type Page, type Locator, expect } from '@playwright/test';
import { awaitBundle } from '../bundle';

/**
 * Page object for the moved nested rows fixture: the tree `Eng(x1 x2 x3) Sales(y1) Ops(xz)`, with row moving, row
 * resizing, filters, the context menu, and undo turned on.
 */
export class NestedRowsMoveStatePage {
  readonly page: Page;
  readonly theme: string;
  readonly bundle: string;
  readonly grid: Locator;
  readonly pageErrors: string[] = [];

  constructor(page: Page, theme = 'main', bundle = 'umd') {
    this.page = page;
    this.theme = theme;
    this.bundle = bundle;
    this.grid = page.getByTestId('grid');
    page.on('pageerror', (error) => { this.pageErrors.push(error.message); });
  }

  /** Navigate to the fixture and wait for the bundle and the first cell. */
  async goto(): Promise<void> {
    await this.page.goto(
      `/tests/fixtures/demo/nested-rows-move-state.html?theme=${this.theme}&bundle=${this.bundle}`
    );
    await awaitBundle(this.page);
    await expect(this.cells().first()).toBeVisible();
  }

  /** The cells of the name column, top to bottom. */
  cells(): Locator {
    return this.grid.locator('.ht_master [data-testid^="cell-"]');
  }

  /** The cell that shows a name. */
  cell(name: string): Locator {
    return this.cells().filter({ hasText: new RegExp(`^${name}$`) });
  }

  /** The row header beside the cell that shows a name. */
  async rowHeader(name: string): Promise<Locator> {
    const row = (await this.cells().allTextContents()).indexOf(name);

    return this.grid.locator('.ht_clone_inline_start tbody th').nth(row);
  }

  /** Keep only the rows whose name contains the text, with their parents. */
  async filterBy(text: string): Promise<void> {
    await this.page.evaluate((value) => {
      const filters = window.hot.getPlugin('filters');

      filters.addCondition(0, 'contains', [value]);
      filters.filter();
    }, text);
  }

  /** Make the application's `beforeRowMove` listener return `false`. */
  async vetoMoves(): Promise<void> {
    await this.page.evaluate(() => { (window as any).vetoMoves = true; });
  }

  /** The number of moves `afterRowMove` reported. */
  moveCount(): Promise<number> {
    return this.page.evaluate(() => (window as any).moveLog.length);
  }

  /** Collapse a parent with the button in its row header. */
  async collapse(name: string): Promise<void> {
    await (await this.rowHeader(name)).locator('.ht_nestingButton').click();
  }

  /** Drag the header of one row into the upper half of the header of another. */
  async dragRow(name: string, targetName: string): Promise<void> {
    await this.selectRow(name);

    const source = await (await this.rowHeader(name)).boundingBox();
    const target = await (await this.rowHeader(targetName)).boundingBox();

    if (!source || !target) {
      throw new Error('A row header of the drag is not rendered');
    }

    // The right part of the header: the left one holds the button of a parent.
    const x = source.x + source.width - 6;

    await this.page.mouse.move(x, source.y + (source.height / 2));
    await this.page.mouse.down();
    await this.page.mouse.move(x, target.y + 4, { steps: 8 });
    await this.page.mouse.up();
  }

  /** Select a whole row through the API: a click before the press of a drag would read as a double click. */
  async selectRow(name: string): Promise<void> {
    await this.page.evaluate((text) => {
      window.hot.selectRows(window.hot.getDataAtCol(0).indexOf(text));
    }, name);
    await expect(this.cell(name)).toBeVisible();
  }

  /** Drag the lower edge of a row header down by the given number of pixels. */
  async resizeRow(name: string, by: number): Promise<void> {
    const header = await this.rowHeader(name);

    await header.hover();

    const handle = this.grid.locator('.manualRowResizer');
    const box = await handle.boundingBox();

    if (!box) {
      throw new Error('The resize handle is not rendered');
    }

    const x = box.x + (box.width / 2);
    const y = box.y + (box.height / 2);

    await this.page.mouse.move(x, y);
    await this.page.mouse.down();
    await this.page.mouse.move(x, y + by, { steps: 5 });
    await this.page.mouse.up();
  }

  /** The names of the rows drawn clearly taller than the lowest one. */
  tallRows(): Promise<string[]> {
    return this.cells().evaluateAll((cells) => {
      const heights = cells.map(cell => cell.getBoundingClientRect().height);
      const lowest = Math.min(...heights);

      return cells.filter((_, row) => heights[row] > lowest + 20).map(cell => cell.textContent ?? '');
    });
  }

  /** Run "Detach from parent" from the context menu of a row. */
  async detachFromParent(name: string): Promise<void> {
    await this.cell(name).click({ button: 'right' });

    const menu = this.page.locator('.htContextMenu.handsontable').locator('visible=true');

    await expect(menu).toBeVisible();
    await menu.locator('.ht_master td').filter({ hasText: /^Detach from parent$/ }).click();
    await expect(menu).toBeHidden();
  }

  /** The source tree as text, such as `Eng(x1 x2) Sales(y1)`. */
  tree(): Promise<string> {
    return this.page.evaluate(() => {
      const read = (rows: any[]): string => rows
        .map(({ name, __children: children }) => (children?.length ? `${name}(${read(children)})` : name)).join(' ');

      return read(window.hot.getPlugin('nestedRows').dataManager.getRawSourceData());
    });
  }
}
