import { type Page, type Locator, expect } from '@playwright/test';
import { ComboboxPage } from './ComboboxPage';

/**
 * Page Object for the dropdown-height fixture (#8872 / DEV-1656): an autocomplete
 * dropdown opened in a grid that a flexbox parent squeezed to 1.5 rows, plus a
 * normal-height control grid. Encapsulates opening the list, reading the theme's
 * rendered row height, and measuring the list box.
 */
export class DropdownHeightPage {
  readonly page: Page;
  readonly theme: string;
  readonly bundle: string;
  /**
   * The open editor's list, whichever of the fixture's grids opened it.
   */
  readonly list: ComboboxPage;

  constructor(page: Page, theme = 'main', bundle = 'umd') {
    this.page = page;
    this.theme = theme;
    this.bundle = bundle;
    this.list = new ComboboxPage(page);
  }

  /**
   * Navigate and wait for both grids to render (a real DOM condition, no sleep).
   */
  async goto(): Promise<void> {
    await this.page.goto(`/tests/fixtures/demo/dropdown-height.html?theme=${this.theme}&bundle=${this.bundle}`);
    await expect(this.cell(0, 0)).toBeVisible();
    await expect(this.cell(0, 0, 'grid-tall')).toBeVisible();
  }

  /**
   * A data cell in the master table of one of the fixture's grids.
   */
  cell(row: number, col: number, gridTestId = 'grid'): Locator {
    return this.page.getByTestId(gridTestId).locator('.ht_master').getByTestId(`cell-${row}-${col}`);
  }

  /**
   * Open the autocomplete editor on a cell and wait for the list to be populated.
   *
   * Waiting on the list table itself resolves too early: the inner grid is built
   * synchronously with `startRows: 0`, so `.htCore` is attached and empty while everything
   * that sizes the list runs later, in the `_registerTimeout` that `open()` schedules for
   * `queryChoices()`. Measuring in that window reads an unsized ~1px holder. An option row
   * only exists once `updateChoicesList()` has loaded the choices, and that call sizes the
   * list in the same synchronous block, so a rendered option is the honest gate.
   */
  async openDropdownAt(row: number, col: number, gridTestId = 'grid'): Promise<void> {
    await this.cell(row, col, gridTestId).dblclick();
    await expect.poll(() => this.list.optionLabels()).not.toEqual([]);
  }

  /**
   * Walk down the option list with the keyboard, the way a user reaches the options
   * that a trimmed list does not show. Navigation stops on the last option, so
   * pressing more times than there are options always lands on it.
   */
  async arrowDownThroughList(times: number): Promise<void> {
    for (let i = 0; i < times; i++) {
      await this.page.keyboard.press('ArrowDown');
    }
  }

  /**
   * The row height the active theme actually rendered, published by the fixture.
   */
  async defaultRowHeight(): Promise<number> {
    return this.page.evaluate(() => (window as unknown as { htRowHeight: number }).htRowHeight);
  }

  /**
   * The row height the editor sizes its option rows by (`getDefaultRowHeight()`),
   * published by the fixture. It is 1px under `defaultRowHeight()` — the first-row
   * border compensation — so the two must not be used interchangeably when asserting
   * against an exact one-row boundary.
   */
  async listRowHeight(): Promise<number> {
    return this.page.evaluate(() => (window as unknown as { htListRowHeight: number }).htListRowHeight);
  }

  /**
   * The number of options the fixture feeds to the autocomplete `source`.
   */
  async sourceOptionCount(): Promise<number> {
    return this.page.evaluate(() => (window as unknown as { htOptionCount: number }).htOptionCount);
  }
}
