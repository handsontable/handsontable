import { type Locator, expect } from '@playwright/test';
import { type UiScope } from './MenuPage';

/**
 * Page object for the option list of the `autocomplete`, `dropdown` and `handsontable` editors.
 *
 * Today the list is a nested Handsontable grid inside the editor's holder: each option is a table row,
 * and the highlighted option's cell carries `current`. This class hides that DOM from the specs. When the
 * list is rebuilt as semantic DOM, only this file changes.
 *
 * It reads the DOM only, never the grid instance, so it works in every host. The list renders inside
 * the grid's root, so its scope is the document of the grid (a frame for a grid in an iframe), also
 * when the menus render elsewhere through `uiContainer`. Keys stay with `page.keyboard` in the spec.
 */
export class ComboboxPage {
  readonly scope: UiScope;
  readonly input: Locator;
  readonly #list: Locator;
  readonly #options: Locator;

  /**
   * Builds the page object for the open editor's list.
   *
   * @param {UiScope} scope The page or the frame that holds the grid.
   */
  constructor(scope: UiScope) {
    const holder = scope.locator('.handsontableInputHolder:not(.ht_editor_hidden)');

    this.scope = scope;
    this.input = holder.locator('.handsontableInput');
    this.#list = holder.locator('.handsontableEditor');
    this.#options = this.#list.locator('.ht_master .htCore tbody tr');
  }

  /**
   * Waits for the list to be open.
   */
  async expectOpen(): Promise<void> {
    await expect(this.#list).toBeVisible();
  }

  /**
   * Waits for the list to be closed.
   */
  async expectClosed(): Promise<void> {
    await expect(this.#list).toBeHidden();
  }

  /**
   * The labels of the drawn options, top to bottom: each option's cells joined with a tab, so an
   * option of a `handsontable` editor with several columns reads as its whole row. The list is
   * virtualized, so a long list has options this does not return.
   *
   * @returns {Promise<string[]>} The labels.
   */
  async optionLabels(): Promise<string[]> {
    return (await this.#readOptions()).labels;
  }

  /**
   * The label of the highlighted option, read as `optionLabels()` reads it, or `null` when no option
   * is highlighted.
   *
   * @returns {Promise<string|null>} The label.
   */
  async highlightedOption(): Promise<string | null> {
    const { labels, highlighted } = await this.#readOptions();

    return highlighted === -1 ? null : labels[highlighted];
  }

  /**
   * Reads the drawn options in one pass: each row's cells joined with a tab, and the index of the
   * highlighted row (`-1` for none).
   *
   * @returns {Promise<{ labels: string[], highlighted: number }>} The options.
   */
  async #readOptions(): Promise<{ labels: string[], highlighted: number }> {
    return this.#options.evaluateAll(rows => ({
      labels: rows.map(row => Array.from(row.querySelectorAll('td'))
        .map(cell => (cell.textContent ?? '').trim())
        .join('\t')),
      highlighted: rows.findIndex(row => row.querySelector('td.current') !== null),
    }));
  }

  /**
   * Clicks the option with this label, read as `optionLabels()` reads it, and waits for the list to
   * close. It throws when no drawn option, or more than one, has the label.
   *
   * @param {string} label The option's label.
   */
  async pickOption(label: string): Promise<void> {
    await expect(this.#options.first()).toBeVisible();

    const labels = await this.optionLabels();
    const matches = labels.flatMap((option, index) => (option === label ? [index] : []));

    if (matches.length !== 1) {
      throw new Error(`Expected one option labeled ${JSON.stringify(label)}, found ${matches.length}.`);
    }

    await this.#options.nth(matches[0]).locator('td').first().click();
    await this.expectClosed();
  }
}
