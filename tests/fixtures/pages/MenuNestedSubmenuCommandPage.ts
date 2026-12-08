import { type Locator, type Page, expect } from '@playwright/test';
import { awaitBundle } from '../bundle';
import * as menuItems from './menuItems';

const ROOT_MENU = '.htContextMenu:not([class*="htContextMenuSub_"])';
const PIVOT_SUBMENU = '.htContextMenuSub_Pivot';
const SUMMARIZE_SUBMENU = '.htContextMenuSub_Summarize_by';

/**
 * Page Object for the "command in a nested submenu" fixture: a context menu with a command two
 * submenus below the root ("Pivot" > "Summarize by" > "Sum").
 */
export class MenuNestedSubmenuCommandPage {
  readonly page: Page;
  readonly theme: string;
  readonly bundle: string;

  constructor(page: Page, theme = 'main', bundle = 'umd') {
    this.page = page;
    this.theme = theme;
    this.bundle = bundle;
  }

  async goto(): Promise<void> {
    await this.page.goto(
      `/tests/fixtures/demo/menu-nested-submenu-command.html?theme=${this.theme}&bundle=${this.bundle}`
    );
    await awaitBundle(this.page);

    const grid = this.page.getByTestId('grid');

    await expect(grid.locator('.ht_master')).toBeVisible();

    const initError = await grid.getAttribute('data-init-error');

    if (initError) {
      throw new Error(`Fixture failed to build the grid: ${initError}`);
    }
  }

  /**
   * The root context menu, while it is open.
   */
  rootMenu(): Locator {
    return menuItems.openMenu(this.page, ROOT_MENU);
  }

  /**
   * The third-level menu ("Summarize by"), while it is open.
   */
  summarizeMenu(): Locator {
    return menuItems.openMenu(this.page, SUMMARIZE_SUBMENU);
  }

  /**
   * Opens the context menu on the first cell through the plugin API. The menu takes the keyboard.
   */
  async openContextMenu(): Promise<void> {
    await this.page.evaluate(() => {
      const hot = (window as unknown as { hot: any }).hot;

      hot.selectCell(0, 0);
      hot.getPlugin('contextMenu').open({ top: 60, left: 60 });
    });
    await expect(this.rootMenu()).toBeVisible();
  }

  /**
   * Walks to "Pivot" > "Summarize by" with the keyboard and leaves the first item of the
   * third-level menu ("Sum") highlighted.
   */
  async openSummarizeMenuWithKeyboard(): Promise<void> {
    await this.page.keyboard.press('ArrowDown');
    await this.page.keyboard.press('ArrowRight');
    await expect(menuItems.openMenu(this.page, PIVOT_SUBMENU)).toBeVisible();
    await this.page.keyboard.press('ArrowDown');
    await this.page.keyboard.press('ArrowRight');
    await expect(this.summarizeMenu()).toBeVisible();
  }

  /**
   * Walks to "Pivot" > "Summarize by" with the pointer. Each submenu opens on hover.
   */
  async openSummarizeMenuWithPointer(): Promise<void> {
    await menuItems.menuItem(this.page, ROOT_MENU, 'Pivot').hover();
    await expect(menuItems.openMenu(this.page, PIVOT_SUBMENU)).toBeVisible();
    await menuItems.menuItem(this.page, PIVOT_SUBMENU, 'Summarize by').hover();
    await expect(this.summarizeMenu()).toBeVisible();
  }

  /**
   * Clicks one item of the third-level menu.
   */
  async clickSummarizeItem(label: string): Promise<void> {
    await menuItems.menuItem(this.page, SUMMARIZE_SUBMENU, label).click();
  }

  /**
   * Opens "Pivot" with the keyboard and runs its first item ("Refresh"), one level below the root.
   */
  async runRefreshWithKeyboard(): Promise<void> {
    await this.page.keyboard.press('ArrowDown');
    await this.page.keyboard.press('ArrowRight');
    await expect(menuItems.openMenu(this.page, PIVOT_SUBMENU)).toBeVisible();
    await this.page.keyboard.press('Enter');
  }

  /**
   * Runs a command through the plugin API.
   */
  async executeCommand(key: string): Promise<void> {
    await this.page.evaluate((commandKey) => {
      (window as unknown as { hot: any }).hot.getPlugin('contextMenu').executeCommand(commandKey);
    }, key);
  }

  /**
   * What the item callbacks and the listener on the root menu recorded, in call order.
   */
  commandLog(): Promise<string[]> {
    return this.page.evaluate(() => (window as unknown as { menuCommandLog: string[] }).menuCommandLog);
  }
}
