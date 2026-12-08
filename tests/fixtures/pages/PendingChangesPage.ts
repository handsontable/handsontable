import { type Page, type Locator, expect } from '@playwright/test';
import { awaitBundle, awaitFixtureBuilt, assertKnownBundle, type Bundle } from '../bundle';

/**
 * One pending cell as `getChanges()` reports it, with the fields a spec compares.
 */
export interface PendingCell {
  physicalRow: number;
  prop: string | number;
  oldValue: unknown;
  newValue: unknown;
}

/**
 * Page Object for the PendingChanges fixture: one grid over `window.appData` with a text column
 * (`name`, column 0) and a numeric column (`qty`, column 1), a session open from init, and a record
 * of the `afterChange` calls made after the grid was built.
 */
export class PendingChangesPage {
  readonly page: Page;
  readonly theme: string;
  readonly bundle: Bundle;

  constructor(page: Page, theme = 'main', bundle: Bundle = 'umd') {
    assertKnownBundle(bundle, '(page, theme, bundle)');
    this.page = page;
    this.theme = theme;
    this.bundle = bundle;
  }

  /**
   * Navigate to the fixture and wait for the grid to render.
   */
  async goto(): Promise<void> {
    await this.page.goto(`/tests/fixtures/demo/pending-changes.html?theme=${this.theme}&bundle=${this.bundle}`);
    await awaitBundle(this.page);
    await awaitFixtureBuilt(this.page);
    await expect(this.cell(0, 0)).toBeVisible();
  }

  /**
   * A data cell by visual position, via its stable test id.
   */
  cell(row: number, col: number): Locator {
    return this.page.getByTestId(`cell-${row}-${col}`);
  }

  /**
   * Selects a cell with a real click, types the value with real key presses (the grid opens the
   * editor on the first printable key) and commits it with Enter.
   */
  async typeIntoCell(row: number, col: number, value: string): Promise<void> {
    await this.cell(row, col).click();
    await this.page.keyboard.type(value);
    await this.page.keyboard.press('Enter');
  }

  /**
   * Types the value into the selected cell with real key presses and commits it with Enter. A spec that
   * edits the same cell twice moves back to it with a key: two clicks on one cell within the browser's
   * double-click interval open the editor with the cell's value, and the typed text is appended to it.
   */
  async typeIntoSelected(value: string): Promise<void> {
    await this.page.keyboard.type(value);
    await this.page.keyboard.press('Enter');
  }

  /**
   * The sources of the `afterChange` calls made since the grid was built.
   */
  async afterChangeSources(): Promise<string[]> {
    return this.page.evaluate(() => [...(window as any).afterChangeCalls]);
  }

  /**
   * One field of one record of the application's own data array.
   */
  async appValue(row: number, prop: string): Promise<unknown> {
    return this.page.evaluate(([r, p]) => (window as any).appData[r][p], [row, prop] as const);
  }

  /**
   * The pending cells, as `getChanges()` reports them.
   */
  async pendingCells(): Promise<PendingCell[]> {
    return this.page.evaluate(() => (window as any).hot.getPlugin('pendingChanges').getChanges().cells
      .map(({ physicalRow, prop, oldValue, newValue }: PendingCell) => ({ physicalRow, prop, oldValue, newValue })));
  }

  /**
   * Calls `commit()` and returns its result.
   */
  async commit(): Promise<boolean> {
    return this.page.evaluate(() => (window as any).hot.getPlugin('pendingChanges').commit());
  }

  /**
   * Calls `discard()` and returns its result.
   */
  async discard(): Promise<boolean> {
    return this.page.evaluate(() => (window as any).hot.getPlugin('pendingChanges').discard());
  }
}
