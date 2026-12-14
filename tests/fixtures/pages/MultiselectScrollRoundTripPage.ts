import { type Locator, type Page, expect } from '@playwright/test';
import { awaitBundle } from '../bundle';

interface EditorHandle {
  isOpened(): boolean;
  state: string;
  getEditedCell(): HTMLElement | null;
}

interface HandsontableFixture {
  getActiveEditor(): EditorHandle | undefined;
  selectCell(row: number, col: number): boolean;
  rootElement: HTMLElement;
}

type FixtureWindow = Window & { hot: HandsontableFixture };

/**
 * Page Object for the multiselect-scroll-round-trip fixture: a multi-select editor opened in a
 * fixed-height grid (`?dir=` for the direction), whose edited cell is scrolled out of the rendered
 * range and back. Column 1 has the search field, column 2 does not.
 */
export class MultiselectScrollRoundTripPage {
  readonly page: Page;
  readonly theme: string;
  readonly bundle: string;
  readonly dropdown: Locator;

  constructor(page: Page, theme = 'main', bundle = 'umd') {
    this.page = page;
    this.theme = theme;
    this.bundle = bundle;
    this.dropdown = page.locator('.ht-multi-select-editor');
  }

  /**
   * Navigates in the given direction and waits for the bundle and the first data cell.
   */
  async goto(dir: 'ltr' | 'rtl'): Promise<void> {
    await this.page.goto(
      `/tests/fixtures/demo/multiselect-scroll-round-trip.html?theme=${this.theme}&bundle=${this.bundle}&dir=${dir}`,
    );
    await awaitBundle(this.page);
    await expect(this.cell(0, 0)).toBeVisible();
  }

  /**
   * A data cell of the master table, by its fixture-owned test id.
   */
  cell(row: number, col: number): Locator {
    return this.page.getByTestId('grid').locator('.ht_master').getByTestId(`cell-${row}-${col}`);
  }

  /**
   * Opens the editor of a cell: a selection through the API, then Enter. A centered press can land on
   * the cell's arrow or a chip's remove button (`tests/AGENTS.md`).
   */
  async openEditorAt(row: number, col: number): Promise<void> {
    await this.page.evaluate(([r, c]) => {
      (window as FixtureWindow).hot.selectCell(r, c);
    }, [row, col]);
    await this.page.keyboard.press('Enter');
    await expect(this.dropdown).toBeVisible();
  }

  /**
   * The search field of the open list.
   */
  searchInput(): Locator {
    return this.dropdown.locator('.ht-multi-select-editor-search-input');
  }

  /**
   * An option's checkbox, by the option's label.
   */
  optionCheckbox(label: string): Locator {
    return this.dropdown.locator('li').filter({ hasText: label }).locator('input[type="checkbox"]');
  }

  /**
   * The text field above the grid, outside every scope of the grid.
   */
  outsideField(): Locator {
    return this.page.getByTestId('outside');
  }

  /**
   * The scroll offset of the open list's options.
   */
  async listScrollTop(): Promise<number> {
    return this.dropdown.evaluate((list: HTMLElement) => list.scrollTop);
  }

  /**
   * Scrolls the open list's options and waits until the offset is applied.
   */
  async scrollListTo(top: number): Promise<void> {
    await this.dropdown.evaluate((list: HTMLElement, value: number) => {
      list.scrollTop = value;
    }, top);
    await expect.poll(() => this.listScrollTop()).toBe(top);
  }

  /**
   * Ends the edit through the API, as an application does.
   */
  async destroyEditor(): Promise<void> {
    await this.page.evaluate(() => {
      (window as FixtureWindow & { hot: { destroyEditor(): void } }).hot.destroyEditor();
    });
  }

  /**
   * The grid's master vertical scroll holder.
   */
  #masterHolder(): Locator {
    return this.page.getByTestId('grid').locator('.ht_master .wtHolder').first();
  }

  /**
   * Scrolls to the bottom and waits until the edited cell is no longer rendered.
   */
  async scrollToBottom(): Promise<void> {
    await this.#masterHolder().evaluate((holder: HTMLElement) => {
      holder.scrollTop = holder.scrollHeight;
    });
    await expect.poll(() => this.editedCellRendered()).toBe(false);
  }

  /**
   * Scrolls back to the top and waits until the edited cell is rendered again.
   */
  async scrollToTop(): Promise<void> {
    await this.#masterHolder().evaluate((holder: HTMLElement) => {
      holder.scrollTop = 0;
    });
    await expect.poll(() => this.editedCellRendered()).toBe(true);
  }

  /**
   * Whether the edited cell has a rendered element.
   */
  async editedCellRendered(): Promise<boolean> {
    return this.page.evaluate(() => (
      (window as FixtureWindow).hot.getActiveEditor()?.getEditedCell() != null
    ));
  }

  /**
   * The active editor's state and `isOpened()`, read in one evaluation.
   */
  async editorStatus(): Promise<{ state: string | null, opened: boolean }> {
    return this.page.evaluate(() => {
      const editor = (window as FixtureWindow).hot.getActiveEditor();

      return { state: editor?.state ?? null, opened: editor?.isOpened() === true };
    });
  }

  /**
   * The cell's data value (the multi-select stores an array of picks).
   */
  async cellValue(row: number, col: number): Promise<unknown> {
    return this.page.evaluate(([r, c]) => (
      (window as FixtureWindow & { hot: { getSourceDataAtCell(r: number, c: number): unknown } })
        .hot.getSourceDataAtCell(r, c)
    ), [row, col]);
  }
}
