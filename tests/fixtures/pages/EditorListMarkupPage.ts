import { type Page, type Locator, expect } from '@playwright/test';
import { type Bundle } from '../bundle';
import { UiHostPage } from './UiHostPage';

/**
 * The editor members the nested-grid editor owns and the list editors dropped, as `typeof` strings read
 * in the page: `'undefined'` for a member the editor does not have.
 */
export interface NestedGridMembers {
  htEditor: string;
  htContainer: string;
  htOptions: string;
}

interface EditorWindow {
  hot: {
    getActiveEditor(): Record<string, unknown> | undefined;
    getDataAtCell(row: number, col: number): unknown;
  };
}

/**
 * Page object for the markup of the editor lists: the DOM of the open `autocomplete`, `dropdown` and
 * `handsontable` editors, the classes of every text-based editor's holder and field, and the members
 * the active editor carries. It builds one grid in the plain host of `demo/ui-host.html` (through
 * `UiHostPage`) and reads the markup itself, because the markup is the subject: `ComboboxPage` reads
 * the list through the same selectors in every shape, so it cannot tell which shape it read.
 */
export class EditorListMarkupPage extends UiHostPage {
  /**
   * The open editor's holder, in either generation of its class names.
   */
  readonly holder: Locator;

  /**
   * The editor's field: the text input or textarea the user types in.
   */
  readonly field: Locator;

  /**
   * The popup that holds the list of an `autocomplete` or `dropdown` editor. It is in the DOM while
   * closed and carries `data-ht-open` only while open.
   */
  readonly popup: Locator;

  /**
   * The open popup, which is the one marked `data-ht-open`.
   */
  readonly openPopup: Locator;

  /**
   * The list itself: the `ul` the popup holds.
   */
  readonly listbox: Locator;

  /**
   * The options the list draws, in order.
   */
  readonly options: Locator;

  /**
   * The nested grid of a `handsontable` editor.
   */
  readonly nestedGrid: Locator;

  /**
   * Builds the page object for one theme and bundle.
   *
   * @param {Page} page The Playwright page.
   * @param {string} theme The active theme.
   * @param {Bundle} bundle The active bundle.
   */
  constructor(page: Page, theme = 'main', bundle: Bundle = 'umd') {
    super(page, 'plain', theme, bundle);

    this.holder = page.locator('div.ht-editor.handsontableInputHolder:not(.ht_editor_hidden)');
    this.field = this.holder.locator('.ht-editor__input.handsontableInput');
    this.popup = this.holder.locator('div.ht-popup.handsontable.ht-editor__list');
    this.openPopup = this.popup.locator('xpath=self::*[@data-ht-open]');
    this.listbox = this.popup.locator('ul.ht-list.ht-listbox');
    this.options = this.listbox.locator('li.ht-list__item.ht-listbox__option');
    this.nestedGrid = this.holder.locator('.handsontableEditor');
  }

  /**
   * Opens the editor of a cell and waits for the field to take the focus.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   */
  async openEditorOf(row: number, col: number): Promise<void> {
    await this.openEditor(row, col);
    await expect(this.field).toBeFocused();
  }

  /**
   * Opens the editor of a cell and waits for its list of choices to be drawn.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   * @param {number} choices How many options the list has to draw.
   */
  async openListOf(row: number, col: number, choices: number): Promise<void> {
    await this.openEditorOf(row, col);
    await expect(this.openPopup).toBeVisible();
    await expect(this.options).toHaveCount(choices);
  }

  /**
   * The value a cell holds, read through `getDataAtCell()`.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   * @returns {Promise<unknown>} The value.
   */
  async valueOf(row: number, col: number): Promise<unknown> {
    return this.page.evaluate(([r, c]) => (window as unknown as EditorWindow).hot.getDataAtCell(r, c), [row, col]);
  }

  /**
   * The names of every attribute on the elements a locator matches, one list per element. For the
   * `ariaTags: false` rule: the caller decides which names are allowed.
   *
   * @param {Locator} locator The elements to read.
   * @returns {Promise<string[][]>} The attribute names of each matched element, in DOM order.
   */
  async attributeNames(locator: Locator): Promise<string[][]> {
    return locator.evaluateAll(elements => elements.map(element => element.getAttributeNames()));
  }

  /**
   * The names of the ARIA attributes (`role` and every `aria-*`) on the elements a locator matches.
   *
   * @param {Locator} locator The elements to read.
   * @returns {Promise<string[]>} The names found on any matched element, each once.
   */
  async ariaAttributeNames(locator: Locator): Promise<string[]> {
    const names = (await this.attributeNames(locator)).flat();

    return [...new Set(names.filter(name => name === 'role' || name.startsWith('aria-')))];
  }

  /**
   * The `typeof` of the nested-grid members on the active editor, read after the editor is prepared
   * for a cell. A list editor has none of them.
   *
   * @returns {Promise<NestedGridMembers|null>} The type names, or `null` when no editor is active.
   */
  async nestedGridMembers(): Promise<NestedGridMembers | null> {
    return this.page.evaluate(() => {
      const editor = (window as unknown as EditorWindow).hot.getActiveEditor();

      if (!editor) {
        return null;
      }

      return {
        htEditor: typeof editor.htEditor,
        htContainer: typeof editor.htContainer,
        htOptions: typeof editor.htOptions,
      };
    });
  }

  /**
   * Whether the active editor's `htContainer` is a DOM element and its `htEditor` an instance that
   * has a rendered table, which a nested-grid editor has once it is open.
   *
   * @returns {Promise<{ container: boolean, grid: boolean }>} What the members hold.
   */
  async nestedGridMemberKinds(): Promise<{ container: boolean, grid: boolean }> {
    return this.page.evaluate(() => {
      const editor = (window as unknown as EditorWindow).hot.getActiveEditor() as {
        htContainer?: unknown;
        htEditor?: { rootElement?: unknown };
      } | undefined;

      return {
        container: editor?.htContainer instanceof HTMLElement,
        grid: editor?.htEditor?.rootElement instanceof HTMLElement,
      };
    });
  }
}
