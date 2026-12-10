import { type Page, type Locator, expect } from '@playwright/test';
import { awaitBundle, awaitFixtureBuilt, BUNDLE_POLLING_MS, type Bundle } from '../bundle';

/**
 * Columns of the validation-messages fixture.
 */
export const COLUMN = {
  qty: 0,
  code: 1,
  note: 2,
  answer: 3,
  last: 4,
} as const;

/**
 * The in-page state the fixture keeps.
 */
interface ValidationMessagesWindow {
  htValidated?: boolean;
  htPageKeys: Array<{ key: string, defaultPrevented: boolean }>;
  hot: {
    selectCell(row: number, col: number): void;
    deselectCell(): void;
    getActiveEditor(): { isOpened(): boolean } | undefined;
    getCellMeta(row: number, col: number): Record<string, unknown>;
    getDataAtCell(row: number, col: number): unknown;
    scrollViewportTo(options: { row?: number, col?: number, verticalSnap?: 'top' | 'bottom' }): boolean;
    view: { getFirstRenderedVisibleRow(): number | null };
  };
}

/**
 * Page Object for the validation-messages fixture: a grid with `validationMessages` on, invalid cells
 * validated on load, a column whose validator passes a message, a column that takes it from the
 * `validationMessage` option, and an `allowInvalid: false` column.
 */
export class ValidationMessagesPage {
  readonly page: Page;
  readonly theme: string;
  readonly bundle: Bundle;

  constructor(page: Page, theme = 'main', bundle: Bundle = 'umd') {
    this.page = page;
    this.theme = theme;
    this.bundle = bundle;
  }

  /**
   * Navigate to the fixture and wait until its cells are validated.
   *
   * @param options.direction `rtl` builds a right-to-left grid.
   * @param options.messages `off` leaves `validationMessages` at its default.
   */
  async goto(options: { direction?: 'ltr' | 'rtl', messages?: 'on' | 'off' } = {}): Promise<void> {
    await this.page.goto(
      `/tests/fixtures/demo/validation-messages.html?theme=${this.theme}&bundle=${this.bundle}` +
      `&direction=${options.direction ?? 'ltr'}&messages=${options.messages ?? 'on'}`);
    await awaitBundle(this.page);
    await awaitFixtureBuilt(this.page);
    await this.page.waitForFunction(
      () => (window as unknown as ValidationMessagesWindow).htValidated === true,
      undefined,
      { polling: BUNDLE_POLLING_MS },
    );
    await expect(this.cell(0, 0)).toBeVisible();
  }

  /**
   * A data cell of the master table, by visual row and column.
   */
  cell(row: number, col: number): Locator {
    return this.page.locator('.ht_master').getByTestId(`cell-${row}-${col}`);
  }

  /**
   * The validation message popup.
   */
  popup(): Locator {
    return this.page.locator('.htValidationMessage');
  }

  /**
   * The popup's title.
   */
  popupTitle(): Locator {
    return this.popup().locator('.htValidationMessage__title');
  }

  /**
   * The popup's message.
   */
  popupMessage(): Locator {
    return this.popup().locator('.htValidationMessage__message');
  }

  /**
   * The text editor's field.
   */
  textField(): Locator {
    return this.page.locator('textarea.handsontableInput');
  }

  /**
   * A field outside the grid.
   */
  outsideField(): Locator {
    return this.page.getByTestId('outside-field');
  }

  /**
   * Selects a cell through the API, which hands the grid the keyboard.
   */
  async selectCell(row: number, col: number): Promise<void> {
    await this.page.evaluate(([r, c]) => {
      (window as unknown as ValidationMessagesWindow).hot.selectCell(r, c);
    }, [row, col]);
  }

  /**
   * Clears the selection through the API.
   */
  async deselect(): Promise<void> {
    await this.page.evaluate(() => {
      (window as unknown as ValidationMessagesWindow).hot.deselectCell();
    });
  }

  /**
   * Whether the cell editor is open.
   */
  async isEditorOpened(): Promise<boolean> {
    return this.page.evaluate(() => {
      return (window as unknown as ValidationMessagesWindow).hot.getActiveEditor()?.isOpened() ?? false;
    });
  }

  /**
   * The message and its title the cell meta holds.
   */
  async invalidReason(row: number, col: number): Promise<{ reason: unknown, title: unknown }> {
    return this.page.evaluate(([r, c]) => {
      const meta = (window as unknown as ValidationMessagesWindow).hot.getCellMeta(r, c);

      return { reason: meta.invalidReason, title: meta.invalidReasonTitle };
    }, [row, col]);
  }

  /**
   * The value of a cell.
   */
  async valueAt(row: number, col: number): Promise<unknown> {
    return this.page.evaluate(([r, c]) => {
      return (window as unknown as ValidationMessagesWindow).hot.getDataAtCell(r, c);
    }, [row, col]);
  }

  /**
   * Every `keydown` that reached the page's document, in order.
   */
  async pageKeys(): Promise<Array<{ key: string, defaultPrevented: boolean }>> {
    return this.page.evaluate(() => [...(window as unknown as ValidationMessagesWindow).htPageKeys]);
  }

  /**
   * The text of the element a cell's `aria-errormessage` names, or `null` when it names none.
   */
  async errorMessageTextOf(row: number, col: number): Promise<string | null> {
    return this.cell(row, col).evaluate((td) => {
      const id = td.getAttribute('aria-errormessage');

      return id ? (td.ownerDocument.getElementById(id)?.textContent ?? null) : null;
    });
  }

  /**
   * Scrolls the grid's holder down until the first rendered row is past the given one, and waits for
   * that draw.
   */
  async scrollGridPastRow(row: number): Promise<void> {
    await this.page.evaluate((r) => {
      (window as unknown as ValidationMessagesWindow).hot.scrollViewportTo({ row: r + 20, verticalSnap: 'top' });
    }, row);
    await expect.poll(() => this.page.evaluate(() => {
      return (window as unknown as ValidationMessagesWindow).hot.view.getFirstRenderedVisibleRow() ?? -1;
    })).toBeGreaterThan(row);
  }

  /**
   * Scrolls the grid's holder by a few pixels, keeping the first rows rendered, and waits for the scroll.
   */
  async nudgeGridScroll(pixels: number): Promise<void> {
    await this.page.locator('.ht_master .wtHolder').evaluate((holder, px) => {
      holder.scrollTop += px;
    }, pixels);
    await expect.poll(() => this.page.locator('.ht_master .wtHolder').evaluate(holder => holder.scrollTop))
      .toBeGreaterThan(0);
  }
}
