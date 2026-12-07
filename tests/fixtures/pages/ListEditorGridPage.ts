import { type Page, type Locator } from '@playwright/test';
import { type Bundle } from '../bundle';
import { UiHostPage } from './UiHostPage';

/**
 * The ARIA attributes the active editor writes on its input, read whether the editor is open or not.
 */
export interface EditorFieldAria {
  role: string | null;
  expanded: string | null;
  hasPopup: string | null;
  autocomplete: string | null;
  controls: string | null;
  activeDescendant: string | null;
}

interface ListEditorWindow {
  hot: {
    getActiveEditor(): {
      isOpened(): boolean;
      TEXTAREA: HTMLElement;
    } | undefined;
    getDataAtCell(row: number, col: number): unknown;
    getSourceDataAtCell(row: number, col: number): unknown;
    setDataAtCell(row: number, col: number, value: unknown): void;
  };
}

/**
 * Page object for the `autocomplete` and `dropdown` editor specs. It builds one grid in the plain host
 * of `demo/ui-host.html` and reads the open list through `ComboboxPage` (`combobox()`), so no spec reads
 * the list's nested grid. The editor's own state is read through the public API of the grid and its
 * editor, never through the list.
 *
 * A spec whose settings hold functions (a `source` callback, a validator, a hook) builds the grid with
 * `buildGridWith()`.
 */
export class ListEditorGridPage extends UiHostPage {
  /**
   * Builds the page object for one theme and bundle.
   *
   * @param {Page} page The Playwright page.
   * @param {string} theme The active theme.
   * @param {Bundle} bundle The active bundle.
   */
  constructor(page: Page, theme = 'main', bundle: Bundle = 'umd') {
    super(page, 'plain', theme, bundle);
  }

  /**
   * Whether the active editor is open. A closed editor's input stays in the DOM, so this reads the
   * editor's own state.
   *
   * @returns {Promise<boolean>} `true` when an editor is open.
   */
  async isEditorOpened(): Promise<boolean> {
    return this.page.evaluate(() => (window as unknown as ListEditorWindow).hot.getActiveEditor()?.isOpened() ?? false);
  }

  /**
   * The value of one cell, read through `getDataAtCell()`.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   * @returns {Promise<unknown>} The value.
   */
  async dataAtCell(row: number, col: number): Promise<unknown> {
    return this.page.evaluate(([r, c]) => (window as unknown as ListEditorWindow).hot.getDataAtCell(r, c), [row, col]);
  }

  /**
   * The raw data of one cell, read through `getSourceDataAtCell()`: the whole `source` entry a
   * key/value column stores, where `dataAtCell()` returns its `value`.
   *
   * @param {number} row The physical row index.
   * @param {number} col The visual column index.
   * @returns {Promise<unknown>} The stored data.
   */
  async sourceDataAtCell(row: number, col: number): Promise<unknown> {
    return this.page.evaluate(([r, c]) => (window as unknown as ListEditorWindow).hot.getSourceDataAtCell(r, c), [row, col]);
  }

  /**
   * Writes a value into a cell through `setDataAtCell()`.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   * @param {unknown} value The value to write.
   */
  async setDataAtCell(row: number, col: number, value: unknown): Promise<void> {
    await this.page.evaluate(([r, c, v]) => (window as unknown as ListEditorWindow).hot
      .setDataAtCell(r as number, c as number, v), [row, col, value]);
  }

  /**
   * The fill handle of the selection, the one that is not hidden: each overlay draws a corner, and
   * only one shows.
   *
   * @returns {Locator} The handle.
   */
  fillHandle(): Locator {
    return this.page.locator('.ht_master .wtBorder.corner:visible');
  }

  /**
   * The ARIA attributes on the active editor's input, open or closed. The reference attributes are
   * returned as written; `ComboboxPage.references()` follows them while the list is open.
   *
   * @returns {Promise<EditorFieldAria|null>} The attributes, or `null` when no editor is active.
   */
  async fieldAria(): Promise<EditorFieldAria | null> {
    return this.page.evaluate(() => {
      const field = (window as unknown as ListEditorWindow).hot.getActiveEditor()?.TEXTAREA;

      if (!field) {
        return null;
      }

      return {
        role: field.getAttribute('role'),
        expanded: field.getAttribute('aria-expanded'),
        hasPopup: field.getAttribute('aria-haspopup'),
        autocomplete: field.getAttribute('aria-autocomplete'),
        controls: field.getAttribute('aria-controls'),
        activeDescendant: field.getAttribute('aria-activedescendant'),
      };
    });
  }
}
