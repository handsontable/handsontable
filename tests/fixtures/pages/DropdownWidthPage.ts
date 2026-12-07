import { type Page, type Locator, expect } from '@playwright/test';
import { ComboboxPage } from './ComboboxPage';

/**
 * Page Object for the dropdown-width fixture (#13180): three dropdown columns
 * exercising trimDropdown:false with short items (the bug), trimDropdown:false
 * with long items (must keep growing), and default trimDropdown (must keep
 * matching the cell). Encapsulates opening the editor list; the list's boxes are read
 * through `list` (`ComboboxPage`).
 */
export class DropdownWidthPage {
  readonly page: Page;
  readonly theme: string;
  readonly bundle: string;
  readonly grid: Locator;
  readonly list: ComboboxPage;

  constructor(page: Page, theme = 'main', bundle = 'umd') {
    this.page = page;
    this.theme = theme;
    this.bundle = bundle;
    this.grid = page.getByTestId('grid');
    this.list = new ComboboxPage(page);
  }

  /**
   * Navigate and wait for the grid to render (a real DOM condition, no sleep).
   */
  async goto(): Promise<void> {
    await this.page.goto(`/tests/fixtures/demo/dropdown-width.html?theme=${this.theme}&bundle=${this.bundle}`);
    await expect(this.cell(0, 0)).toBeVisible();
  }

  /** A data cell in the master table, addressed by the stamped test id. */
  cell(row: number, col: number): Locator {
    return this.page.locator('.ht_master').getByTestId(`cell-${row}-${col}`);
  }

  /** Open the dropdown editor on a cell and wait for the list to show. */
  async openDropdownAt(row: number, col: number): Promise<void> {
    await this.cell(row, col).dblclick();
    await this.list.expectOpen();
  }

  /** Close the editor between measurements so lists never overlap. */
  async closeDropdown(): Promise<void> {
    await this.page.keyboard.press('Escape');
    await this.list.expectClosed();
  }
}
