import { type Page, type Locator, expect } from '@playwright/test';
import { awaitBundle, type Bundle } from '../bundle';
import { MenuPage, menuRootSelector } from './MenuPage';
import { FilterPanelPage } from './FilterPanelPage';

/**
 * Page Object for the column menu sections fixture (`dropdown-menu-sections.html`): the column menu with a
 * "Column note" section (a "Note" field and a "Save" button) beside its items. The menu list is a function that
 * leaves the section out for the last column.
 *
 * Everything is found by role and name, never by DOM order: the menu renders into a body-level portal.
 */
export class DropdownMenuSectionsPage {
  readonly page: Page;
  readonly theme: string;
  readonly bundle: Bundle;
  readonly grid: Locator;

  constructor(page: Page, theme = 'main', bundle: Bundle = 'umd') {
    this.page = page;
    this.theme = theme;
    this.bundle = bundle;
    this.grid = page.getByTestId('grid');
  }

  /**
   * Load the fixture and build the grid.
   *
   * @param {object} [options] The options.
   * @param {boolean} [options.ariaTags=true] The `ariaTags` setting.
   * @param {boolean} [options.noItems=false] Build the column menu with no items.
   * @param {boolean} [options.filters=false] Turn Filters on, with its panel after the items.
   */
  async goto(options: { ariaTags?: boolean; noItems?: boolean; filters?: boolean } = {}): Promise<void> {
    await this.page.goto(
      `/tests/fixtures/demo/dropdown-menu-sections.html?theme=${this.theme}&bundle=${this.bundle}`);
    await awaitBundle(this.page);
    await this.page.evaluate((value) => {
      (window as unknown as { buildGrid: (options: object) => void }).buildGrid(value);
    }, options);

    const initError = await this.grid.getAttribute('data-init-error');

    if (initError) {
      throw new Error(`Fixture failed to build the grid: ${initError}`);
    }

    await expect(this.cell(1, 1)).toBeVisible();
  }

  /**
   * A data cell in the master overlay.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   * @returns {Locator} The cell.
   */
  cell(row: number, col: number): Locator {
    return this.grid.locator('.ht_master').getByTestId(`cell-${row}-${col}`);
  }

  /**
   * Opens the column menu of a column with the keyboard: a click on a cell of the column, then
   * Shift+Alt+ArrowDown.
   *
   * @param {number} [col=0] The visual column index.
   */
  async openWithKeyboard(col = 0): Promise<void> {
    await this.cell(0, col).click();
    await this.page.keyboard.press('Shift+Alt+ArrowDown');
    await expect(this.popup).toBeVisible();
  }

  /**
   * Opens the column menu of a column with a press on its header button.
   *
   * @param {number} [col=0] The visual column index.
   */
  async openWithPointer(col = 0): Promise<void> {
    await this.menuButton(col).click();
    await expect(this.popup).toBeVisible();
  }

  /**
   * Opens the column menu of a column with a tap on its header button, as on a touch screen.
   *
   * @param {number} [col=0] The visual column index.
   */
  async openWithTap(col = 0): Promise<void> {
    await this.menuButton(col).tap();
    await expect(this.popup).toBeVisible();
  }

  /**
   * The menu button of a column header.
   *
   * @param {number} col The visual column index.
   * @returns {Locator}
   */
  menuButton(col: number): Locator {
    return this.grid.locator('.ht_clone_top th').nth(col + 1).locator('.changeType');
  }

  /**
   * The column menu's container: the group around the items and the sections while a section shows.
   *
   * @returns {Locator}
   */
  get popup(): Locator {
    return this.page.locator(`${menuRootSelector('dropdown')}:not(.htGhostTable)`).first();
  }

  /**
   * The `menu` that holds the items.
   *
   * @returns {Locator}
   */
  get items(): Locator {
    return this.page.getByRole('menu', { name: 'Column actions', exact: true });
  }

  /**
   * A menu item by its visible text.
   *
   * @param {string} name The item's name.
   * @returns {Locator}
   */
  item(name: string): Locator {
    return this.items.getByRole('menuitem', { name, exact: true });
  }

  /**
   * The "Column note" section.
   *
   * @returns {Locator}
   */
  get section(): Locator {
    return this.page.getByRole('group', { name: 'Column note', exact: true });
  }

  /**
   * The "Note" field of the section.
   *
   * @returns {Locator}
   */
  get noteField(): Locator {
    return this.section.getByRole('textbox', { name: 'Note', exact: true });
  }

  /**
   * The "Save" button of the section.
   *
   * @returns {Locator}
   */
  get saveButton(): Locator {
    return this.section.getByRole('button', { name: 'Save', exact: true });
  }

  /**
   * The text of the menu item the keyboard highlights, or `null` for none.
   *
   * @returns {Promise<string|null>}
   */
  async highlightedItem(): Promise<string | null> {
    return this.menu.highlightedItem();
  }

  /**
   * The column menu read through the shared menu reader.
   *
   * @returns {MenuPage}
   */
  get menu(): MenuPage {
    return new MenuPage(this.page, 'dropdown');
  }

  /**
   * Tells whether the grid listens to the keyboard.
   *
   * @returns {Promise<boolean>}
   */
  async isListening(): Promise<boolean> {
    return this.page.evaluate(() => (window as unknown as { hot: { isListening(): boolean } }).hot.isListening());
  }

  /**
   * What the section recorded: each Save and each cleanup.
   *
   * @returns {Promise<string[]>}
   */
  async sectionLog(): Promise<string[]> {
    return this.page.evaluate(() => [...(window as unknown as { sectionLog: string[] }).sectionLog]);
  }

  /**
   * How the open menu fits the viewport, read in one evaluation: the popup's box against the layout viewport,
   * and whether the popup scrolls in itself.
   *
   * @returns {Promise<{ top: number, bottom: number, viewportHeight: number, scrollHeight: number,
   * clientHeight: number, overflowY: string }>}
   */
  async popupFit(): Promise<{
    top: number, bottom: number, viewportHeight: number, scrollHeight: number, clientHeight: number, overflowY: string,
  }> {
    return this.popup.evaluate((popup) => {
      const { top, bottom } = popup.getBoundingClientRect();

      return {
        top,
        bottom,
        viewportHeight: popup.ownerDocument.documentElement.clientHeight,
        scrollHeight: popup.scrollHeight,
        clientHeight: popup.clientHeight,
        overflowY: getComputedStyle(popup).overflowY,
      };
    });
  }

  /**
   * Passes the grid its own `dropdownMenu` setting again, which makes the plugin build a new menu, as a settings
   * update of an application does.
   */
  async restateDropdownMenu(): Promise<void> {
    await this.page.evaluate(() => {
      const hot = (window as unknown as { hot: {
        getSettings(): { dropdownMenu: unknown }; updateSettings(settings: object): void;
      } }).hot;

      hot.updateSettings({ dropdownMenu: hot.getSettings().dropdownMenu });
    });
  }

  /**
   * The Filters panel of the open column menu.
   *
   * @returns {FilterPanelPage}
   */
  get filterPanel(): FilterPanelPage {
    return new FilterPanelPage(this.page);
  }

  /**
   * The number of columns of the grid.
   *
   * @returns {Promise<number>}
   */
  async countCols(): Promise<number> {
    return this.page.evaluate(() => (window as unknown as { hot: { countCols(): number } }).hot.countCols());
  }
}
