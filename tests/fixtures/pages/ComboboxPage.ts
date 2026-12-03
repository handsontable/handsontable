import { type Locator, expect } from '@playwright/test';
import { type UiScope, escapeLabel } from './MenuPage';

/**
 * Page object for the option list of the `autocomplete`, `dropdown` and `handsontable` editors.
 *
 * Today the list is a nested Handsontable grid inside the editor's holder: each option is a `<td>`,
 * and the highlighted option carries `current`. This class hides that DOM from the specs. When the
 * list is rebuilt as semantic DOM, only this file changes.
 *
 * It reads the DOM only, never the grid instance, so it works in every host. The list renders inside
 * the grid's root, so its scope is the document of the grid (a frame for a grid in an iframe), also
 * when the menus render elsewhere through `uiContainer`. Keys stay with `page.keyboard` in the spec.
 */
export class ComboboxPage {
  readonly scope: UiScope;
  readonly holder: Locator;
  readonly list: Locator;
  readonly input: Locator;
  readonly options: Locator;

  /**
   * Builds the page object for the open editor's list.
   *
   * @param {UiScope} scope The page or the frame that holds the grid.
   */
  constructor(scope: UiScope) {
    this.scope = scope;
    this.holder = scope.locator('.handsontableInputHolder:not(.ht_editor_hidden)');
    this.list = this.holder.locator('.handsontableEditor');
    this.input = this.holder.locator('.handsontableInput');
    this.options = this.list.locator('.ht_master .htCore tbody tr');
  }

  /**
   * Waits for the list to be open.
   */
  async expectOpen(): Promise<void> {
    await expect(this.list).toBeVisible();
  }

  /**
   * Waits for the list to be closed.
   */
  async expectClosed(): Promise<void> {
    await expect(this.list).toBeHidden();
  }

  /**
   * The labels of the drawn options, top to bottom. An option of a `handsontable` editor with several
   * columns reads as its cells joined with a tab. The list is virtualized, so a long list has options
   * this does not return.
   *
   * @returns {Promise<string[]>} The labels.
   */
  async optionLabels(): Promise<string[]> {
    return this.options.evaluateAll(rows => rows.map(row => Array.from(row.querySelectorAll('td'))
      .map(cell => (cell.textContent ?? '').trim())
      .join('\t')));
  }

  /**
   * The label of the highlighted option, or `null` when no option is highlighted.
   *
   * @returns {Promise<string|null>} The label.
   */
  async highlightedOption(): Promise<string | null> {
    const highlighted = this.list.locator('.ht_master .htCore tbody td.current');

    if (await highlighted.count() === 0) {
      return null;
    }

    return (await highlighted.first().innerText()).trim();
  }

  /**
   * Clicks the option with this label, and waits for the list to close.
   *
   * @param {string} label The option's visible label.
   */
  async pickOption(label: string): Promise<void> {
    await this.list
      .locator('.ht_master .htCore tbody td')
      .filter({ hasText: new RegExp(`^${escapeLabel(label)}$`) })
      .first()
      .click();
    await this.expectClosed();
  }
}
