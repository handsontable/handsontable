import { type Page, type Locator, expect } from '@playwright/test';
import { awaitBundle, awaitFixtureBuilt, type Bundle } from '../bundle';

/**
 * Columns of the custom-base-editor fixture.
 */
export const COLUMN = {
  task: 0,
  priority: 1,
  owner: 2,
} as const;

/**
 * Page Object for the custom-base-editor fixture: two custom editors built on `BaseEditor` the way the
 * cell editor guide builds them, whose `open()` never touches the shortcut manager.
 */
export class CustomBaseEditorPage {
  readonly page: Page;
  readonly theme: string;
  readonly bundle: Bundle;

  constructor(page: Page, theme = 'main', bundle: Bundle = 'umd') {
    this.page = page;
    this.theme = theme;
    this.bundle = bundle;
  }

  /**
   * Navigate to the fixture and wait for the grid to render.
   */
  async goto(): Promise<void> {
    await this.page.goto(`/tests/fixtures/demo/custom-base-editor.html?theme=${this.theme}&bundle=${this.bundle}`);
    await awaitBundle(this.page);
    await awaitFixtureBuilt(this.page);
    await expect(this.cell(0, 0)).toBeVisible();
  }

  /**
   * A single data cell, by visual row/column, via its stable test id.
   */
  cell(row: number, col: number): Locator {
    return this.page.locator('.ht_master').getByTestId(`cell-${row}-${col}`);
  }

  /**
   * The `<select>` of the guide's SelectEditor.
   */
  selectField(): Locator {
    return this.page.getByTestId('custom-select');
  }

  /**
   * The `<input>` of the input editor.
   */
  inputField(): Locator {
    return this.page.getByTestId('custom-input');
  }

  /**
   * Select a cell through the API, so the keys that follow reach the grid.
   */
  async selectCell(row: number, col: number): Promise<void> {
    await this.page.evaluate(([r, c]) => {
      (window as unknown as { hot: { selectCell(row: number, col: number): void } }).hot.selectCell(r, c);
    }, [row, col] as const);
  }

  /**
   * Whether the active editor is open.
   */
  async isEditorOpened(): Promise<boolean> {
    return this.page.evaluate(() => {
      const { hot } = window as unknown as {
        hot: { getActiveEditor(): { isOpened(): boolean } | undefined };
      };

      return hot.getActiveEditor()?.isOpened() ?? false;
    });
  }

  /**
   * The source value of a cell.
   */
  async sourceAt(row: number, col: number): Promise<unknown> {
    return this.page.evaluate(([r, c]) => {
      const { hot } = window as unknown as { hot: { getSourceDataAtCell(row: number, col: number): unknown } };

      return hot.getSourceDataAtCell(r, c);
    }, [row, col] as const);
  }

  /**
   * The grid's selected ranges, as `[startRow, startCol, endRow, endCol]` tuples.
   */
  async selected(): Promise<number[][] | undefined> {
    return this.page.evaluate(() => {
      const { hot } = window as unknown as { hot: { getSelected(): number[][] | undefined } };

      return hot.getSelected();
    });
  }

  /**
   * Put the caret of the input editor's field at a position, with no text selected.
   */
  async placeInputCaret(position: number): Promise<void> {
    await this.inputField().evaluate((input: HTMLInputElement, at: number) => {
      input.setSelectionRange(at, at);
    }, position);
  }

  /**
   * The text selected inside the input editor's field, as `[start, end]`.
   */
  async inputSelection(): Promise<[number | null, number | null]> {
    return this.inputField().evaluate((input: HTMLInputElement) => [input.selectionStart, input.selectionEnd]);
  }
}
