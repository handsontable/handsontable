import { type Page, type Locator, expect } from '@playwright/test';
import { awaitBundle } from '../bundle';

/**
 * Page Object for the native date editor fixture.
 *
 * Wraps the grid seeded with a `date` column that has `allowInvalid: false`, and an `intl-date` column
 * last (see `tests/fixtures/demo/date-editor.html`). Cells carry a `data-testid` stamped by the fixture's
 * afterRenderer hook; the native `<input type="date">` is located by its stable type/class hooks
 * because Handsontable renders it without a test id.
 */
export class DateEditorPage {
  readonly page: Page;
  readonly theme: string;
  readonly bundle: string;
  readonly editorInput: Locator;
  /**
   * The visible native input of whichever editor is open, whatever its type (date, time, datetime-local).
   */
  readonly openInput: Locator;
  /**
   * The native input that has the focus: the one of the open editor, when several editors have a date input.
   */
  readonly focusedInput: Locator;

  constructor(page: Page, theme = 'main', bundle = 'umd') {
    this.page = page;
    this.theme = theme;
    this.bundle = bundle;
    this.editorInput = page.locator('input[type="date"].handsontableInput');
    this.openInput = page.locator('input.handsontableInput').filter({ visible: true });
    this.focusedInput = page.locator('input.handsontableInput:focus');
  }

  /**
   * Navigate to the fixture and wait for the grid to render, with a web-first wait on the first cell.
   *
   * @param options.aria `off` builds the grid with `ariaTags: false`.
   * @param options.validator `later` adds column 7, whose validator answers 300 ms later and rejects an
   * empty value.
   */
  async goto(options: { aria?: 'on' | 'off', validator?: 'none' | 'later' } = {}): Promise<void> {
    await this.page.goto(
      `/tests/fixtures/demo/date-editor.html?theme=${this.theme}&bundle=${this.bundle}&aria=${options.aria ?? 'on'}` +
      `&validator=${options.validator ?? 'none'}`);
    await awaitBundle(this.page);
    await expect(this.cell(0, 1)).toBeVisible();
  }

  /**
   * A single data cell, by visual row and column, via its stable test id.
   */
  cell(row: number, col: number): Locator {
    return this.page.getByTestId(`cell-${row}-${col}`);
  }

  /**
   * Selects a cell with a click, so the editor can be opened from the keyboard.
   */
  async selectCell(row: number, col: number): Promise<void> {
    await this.cell(row, col).click();
  }

  /**
   * Opens the editor in full edit mode on the selected cell, which seeds the input with the cell's date.
   */
  async openEditorWithEnter(row: number, col: number): Promise<void> {
    await this.selectCell(row, col);
    await this.page.keyboard.press('Enter');
    await expect.poll(() => this.isEditorOpened()).toBe(true);
  }

  /**
   * The raw source value of a cell, which is the ISO string, not the formatted text.
   */
  async sourceAt(row: number, col: number): Promise<unknown> {
    return this.page.evaluate(
      ([r, c]) => (window as unknown as { hot: { getSourceDataAtCell: (r: number, c: number) => unknown } })
        .hot.getSourceDataAtCell(r, c),
      [row, col]
    );
  }

  /**
   * The `[row, col]` of the last selected cell.
   */
  async selectedCell(): Promise<number[]> {
    return this.page.evaluate(() => {
      const [row, col] = (window as unknown as { hot: { getSelectedLast: () => number[] } }).hot.getSelectedLast();

      return [row, col];
    });
  }

  /**
   * Whether the active editor is open.
   */
  async isEditorOpened(): Promise<boolean> {
    return this.page.evaluate(
      () => (window as unknown as { hot: { getActiveEditor: () => { isOpened: () => boolean } } })
        .hot.getActiveEditor().isOpened()
    );
  }

  /**
   * Makes the native input report `validity.badInput === false`, as Firefox does for an incomplete date,
   * so a spec can show what the editor does without that signal.
   */
  async hideBadInput(): Promise<void> {
    await this.editorInput.evaluate((input) => {
      Object.defineProperty(input, 'validity', { get: () => ({ badInput: false }) });
    });
  }

  /**
   * Switches the open editor into full edit mode, as the `F2` shortcut does while an editor is open.
   * The key press does not reach the grid's shortcut while the date input has the focus, so the editor is
   * switched through its API.
   */
  async enableFullEditMode(): Promise<void> {
    await this.page.evaluate(() => {
      (window as unknown as { hot: { getActiveEditor: () => { enableFullEditMode: () => void } } })
        .hot.getActiveEditor().enableFullEditMode();
    });
  }
}
