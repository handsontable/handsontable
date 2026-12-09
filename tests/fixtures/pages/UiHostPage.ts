import { type Page, type FrameLocator, type Locator, expect } from '@playwright/test';
import { type Bundle, BUNDLE_POLLING_MS, assertKnownBundle, awaitBundle } from '../bundle';
import { type MenuKind, type UiScope, MenuPage } from './MenuPage';
import { FilterPanelPage } from './FilterPanelPage';
import { ComboboxPage } from './ComboboxPage';

/**
 * Every host a spec can build its grid in:
 *
 * - `plain`: the grid in the page.
 * - `shadow`: the grid in an open shadow root; menus mount in the portal on the page's body. The
 *   grid is read inside the shadow host and popups inside the portal, so a menu mounted anywhere else
 *   fails.
 * - `iframe`: the grid in a same-origin iframe, built with the page's Handsontable; popups render in
 *   the iframe.
 * - `ui-container`: the same iframe, with `contextMenu.uiContainer` and `dropdownMenu.uiContainer` in
 *   the page; menus render in the page, editor lists in the iframe.
 * - `trusted-types`: the grid in a page that enforces Trusted Types with no Handsontable policy.
 */
export const UI_HOSTS = ['plain', 'shadow', 'iframe', 'ui-container', 'trusted-types'] as const;

/**
 * One host of `UI_HOSTS`.
 */
export type UiHost = typeof UI_HOSTS[number];

/**
 * Settings for `buildGrid()`. They cross `page.evaluate()` as JSON, so they hold plain data only.
 */
export type UiHostSettings = Record<string, unknown>;

/**
 * The page's `window` as a `buildGridWith()` callback sees it: `buildGrid()` builds the grid from
 * settings that may hold functions.
 */
export interface UiHostWindow {
  buildGrid(settings: UiHostSettings): Promise<void>;
}

interface GridApiWindow {
  hot: {
    getCellMeta(row: number, col: number): Record<string, unknown>;
    getSelectedRangeLast(): { highlight: { row: number, col: number } } | undefined;
    selectAll(): void;
    selectCell(row: number, col: number, endRow: number, endCol: number, scroll: boolean, listen: boolean): boolean;
  };
}

/**
 * Page object for `demo/ui-host.html` and `demo/ui-host-trusted-types.html`: one grid, built in the
 * host a spec names, with the menus, the Filters panel and the editor lists read through
 * `MenuPage`, `FilterPanelPage` and `ComboboxPage` in the scope where that host renders them.
 */
export class UiHostPage {
  readonly page: Page;
  readonly host: UiHost;
  readonly theme: string;
  readonly bundle: Bundle;
  readonly gridScope: Page | FrameLocator | Locator;
  readonly popupScope: Page | FrameLocator | Locator;

  /**
   * Builds the page object for one host, theme and bundle.
   *
   * @param {Page} page The Playwright page.
   * @param {UiHost} host The host to build the grid in.
   * @param {string} theme The active theme.
   * @param {Bundle} bundle The active bundle.
   */
  constructor(page: Page, host: UiHost, theme = 'main', bundle: Bundle = 'umd') {
    this.page = page;
    this.host = host;
    this.theme = theme;
    this.bundle = bundle;

    if (host === 'iframe' || host === 'ui-container') {
      this.gridScope = page.frameLocator('[data-testid="grid-frame"]');
      this.popupScope = host === 'ui-container' ? page.getByTestId('ui-container') : this.gridScope;
    } else if (host === 'shadow') {
      this.gridScope = page.getByTestId('shadow-host');
      this.popupScope = page.locator('body > .ht-portal');
    } else {
      this.gridScope = page;
      this.popupScope = page;
    }
  }

  /**
   * The CSP violations the page raised, in order, as `<directive> | <sample>`. Only the
   * `trusted-types` host records them; the other hosts return an empty list.
   *
   * @returns {Promise<string[]>} The violations.
   */
  async violations(): Promise<string[]> {
    return this.page.evaluate(() => {
      const list = (window as unknown as {
        htViolations?: { directive: string, sample: string }[];
      }).htViolations ?? [];

      return list.map(violation => `${violation.directive} | ${violation.sample}`);
    });
  }

  /**
   * Asserts the page raised no CSP violation. Read once, after the test's last web-first assertion:
   * a negative check passes on its first read, so polling would add nothing.
   */
  async expectNoViolations(): Promise<void> {
    expect(await this.violations()).toEqual([]);
  }

  /**
   * Opens the fixture of the host and waits for the bundle. The page builds no grid on load. In the
   * `trusted-types` host it first proves the page enforces Trusted Types: a raw `innerHTML` write must
   * throw and raise its violation, which is then cleared, so a typo in the policy cannot turn the host
   * into a second plain one.
   */
  async goto(): Promise<void> {
    assertKnownBundle(this.bundle, '(page, host, theme, bundle)');

    const file = this.host === 'trusted-types' ? 'ui-host-trusted-types.html' : `ui-host.html`;
    const query = new URLSearchParams({ theme: this.theme, bundle: this.bundle });

    if (this.host !== 'trusted-types') {
      query.set('host', this.host);
    }

    await this.page.goto(`/tests/fixtures/demo/${file}?${query}`);
    await awaitBundle(this.page);

    if (this.host === 'trusted-types') {
      await this.#expectTrustedTypesEnforced();
    }
  }

  /**
   * Writes a string through `innerHTML`, which an enforcing page refuses, waits for the violation it
   * raises, and clears the recorded violations.
   */
  async #expectTrustedTypesEnforced(): Promise<void> {
    const threw = await this.page.evaluate(() => {
      try {
        document.createElement('div').innerHTML = '<b>probe</b>';
      } catch (error) {
        return error instanceof TypeError;
      }

      return false;
    });

    expect(threw, 'The trusted-types host must refuse a string written through innerHTML').toBe(true);
    await expect.poll(() => this.violations()).toEqual([expect.stringMatching(/^require-trusted-types-for/)]);
    await this.page.evaluate(() => {
      (window as unknown as { htViolations: unknown[] }).htViolations.length = 0;
    });
  }

  /**
   * Builds the grid in the host, replacing the one built before, and waits for its first cell, or for
   * the cell named by `showing`. A constructor error fails with its message.
   *
   * `showing` is for a grid whose cell (0, 0) the master table never draws (a hidden first row or
   * column, a frozen band). The cell is waited for in whichever table draws it, so a build that
   * shows it is the one the page object waits for.
   *
   * @param {UiHostSettings} settings The grid settings, plain data only.
   * @param {{ row: number, col: number }} [showing] The visual cell to wait for, instead of (0, 0).
   */
  async buildGrid(settings: UiHostSettings, showing?: { row: number, col: number }): Promise<void> {
    const buildError = await this.page.evaluate(async(value) => {
      const win = window as unknown as { buildGrid(s: unknown): Promise<void>; htBuildError?: string };

      try {
        await win.buildGrid(value);
      } catch (error) {
        return win.htBuildError ?? String(error);
      }

      return null;
    }, settings);

    if (buildError !== null) {
      throw new Error(`Handsontable constructor threw in the ${this.host} host:\n${buildError}`);
    }

    if (showing) {
      await expect(this.gridScope.getByTestId(`cell-${showing.row}-${showing.col}`).first()).toBeVisible();
    } else {
      await expect(this.cell(0, 0)).toBeVisible();
    }
  }

  /**
   * Builds the grid from settings that hold functions (a `source` callback, a validator, a hook).
   * The callback runs in the page: it calls and awaits `window.buildGrid(settings)` itself. A
   * constructor error fails with its message.
   *
   * @param {Function} build The in-page builder.
   * @param {unknown} [arg] A serializable argument passed to the builder.
   */
  async buildGridWith<A>(build: (arg: A) => Promise<void>, arg?: A): Promise<void> {
    await this.page.evaluate(build as (value: unknown) => Promise<void>, arg);
    // A builder that does not await `buildGrid()` returns before the grid is built in the hosts that
    // wait for their container, so wait for the build to end either way.
    await this.page.waitForFunction(() => {
      const win = window as unknown as { hot?: unknown, htBuildError?: string };

      return win.hot !== undefined || win.htBuildError !== undefined;
    }, null, { polling: BUNDLE_POLLING_MS });

    const buildError = await this.page.evaluate(() => (window as unknown as { htBuildError?: string }).htBuildError ?? null);

    if (buildError !== null) {
      throw new Error(`Handsontable constructor threw in the ${this.host} host:\n${buildError}`);
    }

    await expect(this.cell(0, 0)).toBeVisible();
  }

  /**
   * One data cell, by visual row and column.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   * @returns {Locator} The cell.
   */
  cell(row: number, col: number): Locator {
    return this.gridScope.locator('.ht_master').getByTestId(`cell-${row}-${col}`);
  }

  /**
   * The text of one data cell without the dropdown arrow an `autocomplete`, `dropdown` or
   * `handsontable` cell draws.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   * @returns {Promise<string>} The text.
   */
  async cellText(row: number, col: number): Promise<string> {
    return this.cell(row, col).evaluate((cell) => {
      const copy = cell.cloneNode(true) as HTMLElement;

      copy.querySelectorAll('.htAutocompleteArrow').forEach(arrow => arrow.remove());

      return (copy.textContent ?? '').trim();
    });
  }

  /**
   * The data cells drawn in one column, top to bottom.
   *
   * @param {number} col The visual column index.
   * @returns {Locator} One element per drawn cell.
   */
  columnCells(col: number): Locator {
    return this.gridScope.locator(`.ht_master .htCore tbody td[data-testid$="-${col}"]`);
  }

  /**
   * One column header, by visual column.
   *
   * @param {number} col The visual column index.
   * @returns {Locator} The header.
   */
  header(col: number): Locator {
    return this.gridScope.locator('.ht_clone_top').getByTestId(`header-${col}`);
  }

  /**
   * Opens the context menu with a right click on a cell.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   * @returns {Promise<MenuPage>} The open menu.
   */
  async openContextMenu(row: number, col: number): Promise<MenuPage> {
    await this.cell(row, col).click({ button: 'right' });

    const menu = this.menu('context');

    await menu.expectOpen();

    return menu;
  }

  /**
   * Selects a cell through the API and opens the context menu with Shift+F10, so the pointer never
   * rests over the menu. The keyboard open highlights the first item.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   * @returns {Promise<MenuPage>} The open menu.
   */
  async openContextMenuWithKeyboard(row: number, col: number): Promise<MenuPage> {
    await this.selectCell(row, col);
    await this.page.keyboard.press('Shift+F10');

    const menu = this.menu('context');

    await menu.expectOpen();

    return menu;
  }

  /**
   * Opens the column menu with the button in a column header.
   *
   * @param {number} col The visual column index.
   * @returns {Promise<MenuPage>} The open menu.
   */
  async openColumnMenu(col: number): Promise<MenuPage> {
    await this.header(col).locator('.changeType').click();

    const menu = this.menu('dropdown');

    await menu.expectOpen();

    return menu;
  }

  /**
   * Opens the menu of the active sheet tab with the button on the tab.
   *
   * @returns {Promise<MenuPage>} The open menu.
   */
  async openSheetTabMenu(): Promise<MenuPage> {
    await this.gridScope.locator('.ht-sheets-bar__tab--active .ht-sheets-bar__tab-chevron').click();

    const menu = this.menu('sheetsBar');

    await menu.expectOpen();

    return menu;
  }

  /**
   * Selects a cell and opens its editor with Enter. The cell is selected through the API, because a
   * click can land on the dropdown arrow of a cell and open the editor by itself.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   */
  async openEditor(row: number, col: number): Promise<void> {
    await this.selectCell(row, col);
    await this.page.keyboard.press('Enter');
  }

  /**
   * Selects a cell through the API.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   */
  async selectCell(row: number, col: number): Promise<void> {
    await this.page.evaluate(([r, c]) => (window as unknown as {
      hot: { selectCell(row: number, column: number): void };
    }).hot.selectCell(r, c), [row, col]);
  }

  /**
   * Selects a cell through the API without handing it the keyboard (`selectCell()` with
   * `changeListener` off), the way an application selects a cell while another element has the focus.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   */
  async selectCellWithoutListening(row: number, col: number): Promise<void> {
    await this.page.evaluate(([r, c]) => (window as unknown as GridApiWindow).hot
      .selectCell(r, c, r, c, true, false), [row, col]);
  }

  /**
   * Selects every cell and header through `selectAll()`.
   */
  async selectAll(): Promise<void> {
    await this.page.evaluate(() => (window as unknown as GridApiWindow).hot.selectAll());
  }

  /**
   * The cell the selection highlights, read through `getSelectedRangeLast()`.
   *
   * @returns {Promise<[number, number]|null>} The visual row and column, or `null` with no selection.
   */
  async highlightedCell(): Promise<[number, number] | null> {
    return this.page.evaluate(() => {
      const range = (window as unknown as GridApiWindow).hot.getSelectedRangeLast();

      return range ? [range.highlight.row, range.highlight.col] : null;
    });
  }

  /**
   * One option the cell meta holds, read through `getCellMeta()`.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   * @param {string} key The meta key.
   * @returns {Promise<unknown>} The value.
   */
  async cellMeta(row: number, col: number, key: string): Promise<unknown> {
    return this.page.evaluate(([r, c, k]) => (window as unknown as GridApiWindow).hot
      .getCellMeta(r as number, c as number)[k as string], [row, col, key]);
  }

  /**
   * A menu, read where this host renders it.
   *
   * @param {MenuKind} kind Which menu.
   * @returns {MenuPage} The menu.
   */
  menu(kind: MenuKind = 'context'): MenuPage {
    return new MenuPage(this.popupScope as UiScope, kind);
  }

  /**
   * The Filters panel of the column menu, read where this host renders it.
   *
   * @returns {FilterPanelPage} The panel.
   */
  filterPanel(): FilterPanelPage {
    return new FilterPanelPage(this.popupScope as UiScope);
  }

  /**
   * The open editor's list. It renders inside the grid's root, so it is read in `gridScope`.
   *
   * @returns {ComboboxPage} The list.
   */
  combobox(): ComboboxPage {
    return new ComboboxPage(this.gridScope as UiScope);
  }
}
