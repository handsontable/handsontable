import { type Locator } from '@playwright/test';
import { awaitBundle, awaitFixtureBuilt } from '../bundle';
import { PendingChangesDecorationPage } from './PendingChangesDecorationPage';

/**
 * The query params of the PendingChanges impact fixture. Each one maps to an allowlisted value in the
 * fixture's head script.
 */
export interface PendingChangesImpactOptions {
  renderMode?: 'always' | 'onChange';
  /**
   * Makes the order value column 80px wide.
   */
  narrow?: boolean;
  rows?: 'auto' | 'exact';
}

/**
 * A cell `getChanges().affected` reports.
 */
export interface AffectedCell {
  physicalRow: number;
  prop: string | number;
  oldValue: unknown;
  newValue: unknown;
}

/**
 * Page Object for the impact of pending changes (`showImpact`): array rows `[Item, Qty, Unit price, Order value,
 * Status]`, three orders whose `Order value` (column 3, currency) is `=Qty*Price`, a `Total` row (visual row 3)
 * whose `Order value` is `=SUM(D1:D3)`, and a `Status` column (4) that declares `dependsOn: [1]` (`Bulk` above
 * 100 pieces). The cell, the marker, the old and new value readers and the layout probes come from
 * {@link PendingChangesDecorationPage}.
 */
export class PendingChangesImpactPage extends PendingChangesDecorationPage {
  /**
   * Navigate to the fixture and wait for the grid to render.
   */
  async gotoImpact(options: PendingChangesImpactOptions = {}): Promise<void> {
    const params = new URLSearchParams({
      theme: this.theme,
      bundle: this.bundle,
      renderMode: options.renderMode ?? 'always',
      narrow: options.narrow ? '1' : '0',
      rows: options.rows ?? 'auto',
    });

    await this.page.goto(`/tests/fixtures/demo/pending-changes-impact.html?${params}`);
    await awaitBundle(this.page);
    await awaitFixtureBuilt(this.page);
    await this.cell(0, 0).waitFor();
  }

  /**
   * The difference a pending change makes to a cell that follows from it.
   */
  impactDelta(row: number, col: number): Locator {
    return this.cell(row, col).locator('.htPendingImpactDelta');
  }

  /**
   * Every element of the impact decoration in the grid.
   */
  impactElements(): Locator {
    return this.page.getByTestId('grid').locator('.htPendingImpact, .htPendingImpactDelta, .htPendingImpactMessage');
  }

  /**
   * `getChanges().affected`.
   */
  async affected(): Promise<AffectedCell[]> {
    return this.page.evaluate(() => (window as any).hot.getPlugin('pendingChanges').getChanges().affected);
  }

  /**
   * The value a cell shows, as `getDataAtCell()` reads it.
   */
  async dataAt(row: number, col: number): Promise<unknown> {
    return this.page.evaluate(([r, c]) => (window as any).hot.getDataAtCell(r, c), [row, col] as const);
  }
}
