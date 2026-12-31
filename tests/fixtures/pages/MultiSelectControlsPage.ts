import { type Locator, type Page, expect } from '@playwright/test';
import { awaitBundle, assertKnownBundle, type Bundle } from '../bundle';

interface FixtureWindow {
  hot: {
    guid: string;
    selectCell(row: number, col: number): boolean;
    getActiveEditor(): { isOpened(): boolean } | undefined;
    getSourceDataAtCell(row: number, col: number): unknown;
  };
  htSearchEvents?: string[];
}

/**
 * The multi-select editor of `cell-dropdown-arrow.html` (`?cellType=multiselect`), read as the controls of
 * the shared UI layer it is built from: a search field named by its hidden label, and one native checkbox per
 * option, wrapped with its text in a `label`. The fixture lists `Alpha`, `Alfa` and `Alto` and seeds cell
 * (0, 0) with `['Alpha']`.
 */
export class MultiSelectControlsPage {
  readonly page: Page;

  readonly theme: string;

  readonly bundle: Bundle;

  constructor(page: Page, theme = 'main', bundle: Bundle = 'umd') {
    assertKnownBundle(bundle, '(page, theme, bundle)');
    this.page = page;
    this.theme = theme;
    this.bundle = bundle;
  }

  /**
   * Opens the fixture and waits for its first cell.
   *
   * @param {object} [options] Fixture options.
   * @param {boolean} [options.rtl] Build a right-to-left grid in a right-to-left document.
   * @param {boolean} [options.ariaTags] The grid's `ariaTags` setting.
   * @param {boolean} [options.maxSelections] Cap the column at one option, so the seeded cell opens the
   * editor with every unchecked option blocked.
   */
  async goto({ rtl = false, ariaTags = true, maxSelections = false }: {
    rtl?: boolean, ariaTags?: boolean, maxSelections?: boolean,
  } = {}): Promise<void> {
    const query = `theme=${this.theme}&bundle=${this.bundle}&cellType=multiselect`
      + (rtl ? '&dir=rtl' : '')
      + (ariaTags ? '' : '&ariaTags=false')
      + (maxSelections ? '&maxSelections=1' : '');

    await this.page.goto(`/tests/fixtures/demo/cell-dropdown-arrow.html?${query}`);
    await awaitBundle(this.page);
    await expect(this.page.locator('.ht_master').getByTestId('cell-0-0')).toBeVisible();
  }

  /**
   * Selects cell (0, 0) through the API and opens its editor with Enter.
   */
  async openEditor(): Promise<void> {
    await this.page.evaluate(() => {
      (window as unknown as FixtureWindow).hot.selectCell(0, 0);
    });
    await this.page.keyboard.press('Enter');
    await expect.poll(() => this.isEditorOpened()).toBe(true);
  }

  /**
   * Whether the grid's active editor is open.
   */
  async isEditorOpened(): Promise<boolean> {
    return this.page.evaluate(() => (window as unknown as FixtureWindow).hot.getActiveEditor()?.isOpened() ?? false);
  }

  /**
   * The source value of cell (0, 0).
   */
  async cellValue(): Promise<unknown> {
    return this.page.evaluate(() => (window as unknown as FixtureWindow).hot.getSourceDataAtCell(0, 0));
  }

  /**
   * The id the editor gives its search field, as the migration guide documents it.
   */
  async documentedSearchId(): Promise<string> {
    return this.page.evaluate(() => `${(window as unknown as FixtureWindow).hot.guid}-ht-multi-select-editor-search-input`);
  }

  /**
   * The search field of cell (0, 0), by its role and accessible name, which names the cell.
   */
  search(): Locator {
    return this.page.getByRole('searchbox', { name: 'Search options for A, row 1', exact: true });
  }

  /**
   * An option's checkbox, by its role and accessible name.
   */
  option(name: string): Locator {
    return this.page.locator('.ht-multi-select-editor').getByRole('checkbox', { name, exact: true });
  }

  /**
   * The text of an option, the part of its `label` a pointer user aims at.
   */
  optionText(name: string): Locator {
    return this.page.locator('.ht-multi-select-editor li .ht-checkbox__label').getByText(name, { exact: true });
  }

  /**
   * The `li` that holds an option, which carries the editor's own state classes.
   */
  optionRow(name: string): Locator {
    return this.page.locator('.ht-multi-select-editor li')
      .filter({ has: this.page.getByRole('checkbox', { name, exact: true }) });
  }

  /**
   * What the editor exposes through the classes and attributes applications select on.
   */
  async legacyHooks(): Promise<{
    searchInputs: number, searchWrappers: number, searchIcons: number, searchHasAriaLabel: boolean,
    searchId: string, labelFor: string, options: { value: string | null, index: string | null }[],
  }> {
    return this.page.evaluate(() => {
      const editor = document.querySelector('.ht-multi-select-editor')!;
      const input = editor.querySelector<HTMLInputElement>('input.ht-multi-select-editor-search-input')!;
      const label = input.labels?.[0];

      return {
        searchInputs: editor.querySelectorAll('input.ht-multi-select-editor-search-input').length,
        searchWrappers: editor.querySelectorAll('.ht-multi-select-editor-search-input-wrapper').length,
        searchIcons: editor.querySelectorAll('.ht-multi-select-editor-search-icon').length,
        searchHasAriaLabel: input.hasAttribute('aria-label'),
        searchId: input.id,
        labelFor: label?.htmlFor ?? '',
        options: Array.from(editor.querySelectorAll<HTMLInputElement>('li input[type="checkbox"]'))
          .map(box => ({ value: box.getAttribute('data-value'), index: box.getAttribute('data-index') })),
      };
    });
  }

  /**
   * How the focused element draws its focus ring: the element's own outline for the search field, the
   * outline of the box (`::before`) for an option's checkbox. Also reads the cursor the element shows.
   */
  async focusRing(): Promise<{ element: string, outlineStyle: string, outlineWidth: string, cursor: string }> {
    return this.page.evaluate(() => {
      const focused = document.activeElement as HTMLElement;
      const isOption = focused.matches('input[type="checkbox"]');
      const style = getComputedStyle(focused, isOption ? '::before' : null);

      return {
        element: isOption ? 'option' : focused.getAttribute('type') ?? focused.tagName.toLowerCase(),
        outlineStyle: style.outlineStyle,
        outlineWidth: style.outlineWidth,
        cursor: getComputedStyle(focused).cursor,
      };
    });
  }

  /**
   * The room the search field keeps for its icon, read along the writing direction: the field's paddings,
   * the icon's distance from the field's inline start and its width, and the theme's horizontal input
   * padding and icon size.
   */
  async searchIconRoom(): Promise<{
    paddingStart: number, paddingEnd: number, iconFromStart: number, iconWidth: number, inputPadding: number,
    iconSize: number,
  }> {
    return this.page.evaluate(() => {
      const input = document.querySelector('input.ht-multi-select-editor-search-input') as HTMLElement;
      const icon = document.querySelector('.ht-multi-select-editor-search-icon') as HTMLElement;
      const style = getComputedStyle(input);
      const inputRect = input.getBoundingClientRect();
      const iconRect = icon.getBoundingClientRect();
      const isRtl = style.direction === 'rtl';

      return {
        paddingStart: parseFloat(isRtl ? style.paddingRight : style.paddingLeft),
        paddingEnd: parseFloat(isRtl ? style.paddingLeft : style.paddingRight),
        iconFromStart: isRtl ? inputRect.right - iconRect.right : iconRect.left - inputRect.left,
        iconWidth: iconRect.width,
        inputPadding: parseFloat(style.getPropertyValue('--ht-input-horizontal-padding')),
        iconSize: parseFloat(style.getPropertyValue('--ht-icon-size')),
      };
    });
  }

  /**
   * Starts recording the `input` and `search` events of the search field, with the value it held at each.
   */
  async recordSearchEvents(): Promise<void> {
    await this.search().evaluate((input: HTMLInputElement) => {
      const log: string[] = [];

      (window as unknown as FixtureWindow).htSearchEvents = log;
      input.addEventListener('input', () => log.push(`input:${input.value}`));
      input.addEventListener('search', () => log.push(`search:${input.value}`));
    });
  }

  /**
   * The events {@link MultiSelectControlsPage#recordSearchEvents} recorded.
   */
  async searchEvents(): Promise<string[]> {
    return this.page.evaluate(() => (window as unknown as FixtureWindow).htSearchEvents ?? []);
  }
}
