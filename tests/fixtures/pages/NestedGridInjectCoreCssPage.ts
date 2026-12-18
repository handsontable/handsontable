import { type Page, type Locator, expect } from '@playwright/test';
import { awaitBundle, awaitFixtureBuilt } from '../bundle';
import { ComboboxPage } from './ComboboxPage';

export type NestedGridSurface = 'editor' | 'contextMenu' | 'dropdownMenu' | 'contextMenuInFrame';
export type InjectCoreCssMode = 'off' | 'default';

/**
 * Page Object for the nested-grid-inject-core-css fixture: a grid whose handsontable column, context menu, or
 * dropdown menu with Filters each build a nested grid (its dropdown and autocomplete columns open a listbox that
 * builds none, and stay as the check that a list injects nothing). One
 * surface is enabled per page, because the core stylesheet is injected at most once per document.
 */
export class NestedGridInjectCoreCssPage {
  readonly page: Page;
  readonly theme: string;
  readonly bundle: string;
  /**
   * The open list editor's list.
   */
  readonly list: ComboboxPage;

  constructor(page: Page, theme = 'main', bundle = 'umd') {
    this.page = page;
    this.theme = theme;
    this.bundle = bundle;
    this.list = new ComboboxPage(page);
  }

  /**
   * Navigate and wait for the grid to render.
   */
  async goto(surface: NestedGridSurface, inject: InjectCoreCssMode = 'off'): Promise<void> {
    await this.page.goto(
      `/tests/fixtures/demo/nested-grid-inject-core-css.html?theme=${this.theme}&bundle=${this.bundle}` +
        `&surface=${surface}&inject=${inject}`
    );
    await awaitBundle(this.page);
    await awaitFixtureBuilt(this.page);

    const firstCell = surface === 'contextMenuInFrame'
      ? this.page.frameLocator('#grid-frame').locator('.ht_master tbody tr').first().locator('td').first()
      : this.cell(0, 0);

    await expect(firstCell).toBeVisible();
  }

  /**
   * Open the list or nested grid of a surface: the dropdown editor's list (a listbox, no nested grid), the
   * context menu with a submenu, or the dropdown menu with its Filters value list.
   */
  async openNestedGrid(surface: NestedGridSurface): Promise<void> {
    if (surface === 'editor') {
      await this.openListEditor(0, 0);
    } else if (surface === 'contextMenu') {
      await this.openContextMenuWithSubmenu(0, 3);
    } else {
      await this.openDropdownMenuWithValueList(0);
    }
  }

  /**
   * How many core stylesheets Handsontable has injected into the document head.
   */
  async injectedCoreStylesCount(): Promise<number> {
    return this.page.locator('head style#handsontable-core-styles').count();
  }

  /**
   * How many core stylesheets Handsontable has injected into the head of the frame that holds the grid (the
   * `contextMenuInFrame` surface).
   */
  async injectedCoreStylesCountInGridFrame(): Promise<number> {
    return this.page.frameLocator('#grid-frame').locator('head style#handsontable-core-styles').count();
  }

  /**
   * Open the context menu on a cell of the grid in the frame. The menu renders into this page through
   * `uiContainer`, so it is found among the page's own elements.
   */
  async openContextMenuOfGridInFrame(row: number, col: number): Promise<void> {
    await this.page.frameLocator('#grid-frame').locator('.ht_master tbody tr').nth(row).locator('td').nth(col)
      .click({ button: 'right' });
    await expect.poll(() => this.page.evaluate(
      () => (window as any).hot.getPlugin('contextMenu').menu?.isOpened() ?? false
    )).toBe(true);
  }

  /**
   * Change `injectCoreCss` on the main grid after it was built.
   */
  async updateInjectCoreCss(value: boolean): Promise<void> {
    await this.page.evaluate(v => (window as any).hot.updateSettings({ injectCoreCss: v }), value);
  }

  /**
   * A data cell of the main grid.
   */
  cell(row: number, col: number): Locator {
    return this.page.locator('.ht_master tbody tr').nth(row).locator('td').nth(col);
  }

  /**
   * Open the editor of a list column and wait for its nested list grid.
   */
  async openListEditor(row: number, col: number): Promise<void> {
    await this.cell(row, col).dblclick();
    await this.list.expectOpen();
    await expect.poll(() => this.list.optionLabels()).not.toEqual([]);
  }

  /**
   * Close the open editor without saving.
   */
  async closeEditor(): Promise<void> {
    await this.page.keyboard.press('Escape');
    await this.list.expectClosed();
    // A holder marked hidden counts as closed above, so also require that no list element is displayed.
    await expect.poll(() => this.list.displayedListCount()).toBe(0);
  }

  /**
   * Open the context menu on a cell, then its Alignment submenu, which is a second nested grid.
   */
  async openContextMenuWithSubmenu(row: number, col: number): Promise<void> {
    await this.cell(row, col).click({ button: 'right' });

    const menu = this.page.locator('.htContextMenu:visible');

    await expect(menu).toBeVisible();
    await menu.locator('.ht-menu__list > li', { hasText: 'Alignment' }).hover();
    await expect(this.page.locator('.htContextMenuSub_Alignment:visible')).toBeVisible();
  }

  /**
   * Open a column's dropdown menu and wait for the Filters value list inside it.
   */
  async openDropdownMenuWithValueList(col: number): Promise<void> {
    await this.page.locator('.ht_clone_top thead th').nth(col).locator('.changeType').click();

    const menu = this.page.locator('.htDropdownMenu:visible');

    await expect(menu).toBeVisible();
    await expect(menu.locator('.ht-filters-value-list > li').first()).toBeVisible();
  }
}
