import { type Locator, expect } from '@playwright/test';
import { awaitBundle, awaitFixtureBuilt } from '../bundle';
import { PendingChangesPage } from './PendingChangesPage';

/**
 * The query params of the committed-views fixture.
 */
export interface PendingChangesCommittedViewsOptions {
  reapplyViewOnCommit?: boolean;
  /**
   * The type of the total cell: `numeric` (default, like the rest of its column, so its write is
   * validated) or `text` (no validator, so ColumnSummary writes it synchronously).
   */
  totalType?: 'numeric' | 'text';
}

/**
 * Page Object for PendingChanges with ColumnSorting, Filters and ColumnSummary: three records (Alpha 30,
 * Bravo 10, Charlie 20) and a pinned "Total" row holding the sum of `qty`, a session open from init.
 * `cell()`, `typeIntoCell()`, `pendingCells()`, `commit()`, `discard()` and `afterChangeSources()` come
 * from {@link PendingChangesPage}.
 */
export class PendingChangesCommittedViewsPage extends PendingChangesPage {
  /**
   * Navigate to the fixture and wait for the grid to render.
   */
  async goto(options: PendingChangesCommittedViewsOptions = {}): Promise<void> {
    const params = new URLSearchParams({
      theme: this.theme,
      bundle: this.bundle,
      reapply: options.reapplyViewOnCommit === false ? '0' : '1',
      total: options.totalType ?? 'numeric',
    });

    await this.page.goto(`/tests/fixtures/demo/pending-changes-committed-views.html?${params}`);
    await awaitBundle(this.page);
    await awaitFixtureBuilt(this.page);
    await expect(this.cell(0, 0)).toBeVisible();
  }

  /**
   * The total of `qty` in the bottom-pinned row. A pinned row is drawn in the bottom overlay and the
   * master table, so the locator is scoped to the overlay the user sees.
   */
  totalCell(): Locator {
    return this.page.locator('.ht_clone_bottom').getByTestId('cell-3-1');
  }

  /**
   * The sorting label of a column's top header. The header is drawn in the top overlay and the master
   * table, so the locator is scoped to the overlay the user sees.
   */
  sortLabel(col: number): Locator {
    return this.page.locator('.ht_clone_top').getByTestId(`col-header-${col}`).locator('span.colHeader');
  }

  /**
   * Sorts a column by clicking its header label, the way a user does; each click moves the column to its
   * next order (ascending, descending, none). Waits until the header shows the expected order.
   */
  async clickSortLabel(col: number, expectedOrder: 'ascending' | 'descending'): Promise<void> {
    await this.sortLabel(col).click();
    await expect(this.sortLabel(col)).toHaveClass(new RegExp(`\\b${expectedOrder}\\b`));
  }

  /**
   * Keeps the rows whose `qty` is greater than the value, through the Filters API.
   */
  async filterQtyGreaterThan(value: number): Promise<void> {
    await this.page.evaluate((v) => {
      const filters = (window as any).hot.getPlugin('filters');

      filters.addCondition(1, 'gt', [v]);
      filters.filter();
    }, value);
  }

  /**
   * The names of the data rows in visual order, without the pinned total row.
   */
  async names(): Promise<string[]> {
    return this.page.evaluate(() => {
      const hot = (window as any).hot;

      return hot.getDataAtCol(0).slice(0, hot.countRows() - 1);
    });
  }

  /**
   * The value of a cell by visual position, as the grid reads it (the pending value while one is held).
   */
  async value(row: number, col: number): Promise<unknown> {
    return this.page.evaluate(([r, c]) => (window as any).hot.getDataAtCell(r, c), [row, col] as const);
  }

  /**
   * The sort and filter passes since the grid was built, in order (`'sort'`, `'filter'`).
   */
  async viewPasses(): Promise<string[]> {
    return this.page.evaluate(() => [...(window as any).viewPasses]);
  }

  /**
   * Waits until the pending layer holds the given value for one record's `qty`. A numeric edit reaches
   * the pending layer a task after Enter, once its validator has answered.
   */
  async expectPendingQty(physicalRow: number, newValue: number): Promise<void> {
    await expect.poll(async() => (await this.pendingCells())
      .find(cell => cell.physicalRow === physicalRow && cell.prop === 'qty')?.newValue)
      .toBe(newValue);
  }

  /**
   * The highlighted cell of the active selection range (visual coords), or `null` with no selection.
   */
  async highlight(): Promise<{ row: number; col: number } | null> {
    return this.page.evaluate(() => {
      const range = (window as any).hot.getSelectedRangeActive();

      return range ? { row: range.highlight.row, col: range.highlight.col } : null;
    });
  }
}
