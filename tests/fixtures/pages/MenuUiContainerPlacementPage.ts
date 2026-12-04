import { type Page, type FrameLocator, expect } from '@playwright/test';
import { type Bundle, assertKnownBundle, awaitBundle } from '../bundle';
import { type MenuKind, type UiScope, MenuPage, menuRootSelector } from './MenuPage';

/**
 * What lies between the grid's frame and the `uiContainer` in `demo/menu-ui-container-placement.html`.
 */
export const UI_CONTAINER_LAYOUTS = ['nested', 'bordered', 'relative', 'transformed'] as const;

/**
 * One layout of `UI_CONTAINER_LAYOUTS`.
 */
export type UiContainerLayout = typeof UI_CONTAINER_LAYOUTS[number];

/**
 * A box in the top page's viewport coordinates.
 */
export type TopBox = { left: number, top: number, right: number, bottom: number };

/**
 * A point in the top page's viewport coordinates.
 */
export type TopPoint = { x: number, y: number };

/**
 * Page object for `demo/menu-ui-container-placement.html`: a grid in a same-origin iframe whose
 * context menu and column menu render in `[data-testid="ui-container"]` of the top page. Menus are
 * read through `MenuPage` in that element; boxes are read in the top page's viewport coordinates.
 */
export class MenuUiContainerPlacementPage {
  readonly page: Page;
  readonly layout: UiContainerLayout;
  readonly theme: string;
  readonly bundle: Bundle;
  readonly gridScope: FrameLocator;

  /**
   * Builds the page object for one layout, theme and bundle.
   *
   * @param {Page} page The Playwright page.
   * @param {UiContainerLayout} layout What lies between the grid's frame and the uiContainer.
   * @param {string} theme The active theme.
   * @param {Bundle} bundle The active bundle.
   */
  constructor(page: Page, layout: UiContainerLayout, theme = 'main', bundle: Bundle = 'umd') {
    this.page = page;
    this.layout = layout;
    this.theme = theme;
    this.bundle = bundle;
    this.gridScope = layout === 'nested'
      ? page.frameLocator('[data-testid="outer-frame"]').frameLocator('[data-testid="grid-frame"]')
      : page.frameLocator('[data-testid="grid-frame"]');
  }

  /**
   * Opens the fixture in the layout and waits for the bundle. The page builds no grid on load.
   */
  async goto(): Promise<void> {
    assertKnownBundle(this.bundle, '(page, layout, theme, bundle)');

    const query = new URLSearchParams({ theme: this.theme, bundle: this.bundle, layout: this.layout });

    await this.page.goto(`/tests/fixtures/demo/menu-ui-container-placement.html?${query}`);
    await awaitBundle(this.page);
  }

  /**
   * Builds the grid in the frame and waits for its first cell. A constructor error fails with its
   * message.
   *
   * @param {'ltr' | 'rtl'} layoutDirection The grid's layout direction.
   */
  async buildGrid(layoutDirection: 'ltr' | 'rtl'): Promise<void> {
    const buildError = await this.page.evaluate(async(direction) => {
      const win = window as unknown as {
        buildGrid(s: { layoutDirection: string }): Promise<void>;
        htBuildError?: string;
      };

      try {
        await win.buildGrid({ layoutDirection: direction });
      } catch (error) {
        return win.htBuildError ?? String(error);
      }

      return null;
    }, layoutDirection);

    if (buildError !== null) {
      throw new Error(`Handsontable constructor threw in the ${this.layout} layout:\n${buildError}`);
    }

    await expect(this.gridScope.locator('.ht_master').getByTestId('cell-0-0')).toBeVisible();
  }

  /**
   * A menu, read in the uiContainer.
   *
   * @param {MenuKind} kind Which menu.
   * @returns {MenuPage} The menu.
   */
  menu(kind: MenuKind): MenuPage {
    return new MenuPage(this.page.getByTestId('ui-container') as UiScope, kind);
  }

  /**
   * Opens the context menu with a right click at the middle of a cell, rounded to a whole pixel of
   * the top page.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   * @returns {Promise<TopPoint>} The point the pointer pressed, in the top page's viewport.
   */
  async openContextMenu(row: number, col: number): Promise<TopPoint> {
    const cell = await this.#cellBox(row, col);
    const point = {
      x: Math.round((cell.left + cell.right) / 2),
      y: Math.round((cell.top + cell.bottom) / 2),
    };

    await this.page.mouse.click(point.x, point.y, { button: 'right' });
    await this.menu('context').expectOpen();

    return point;
  }

  /**
   * Opens the column menu with the button in a column header.
   *
   * @param {number} col The visual column index.
   */
  async openColumnMenu(col: number): Promise<void> {
    await this.gridScope.locator('.ht_clone_top').getByTestId(`header-${col}`).locator('.changeType').click();
    await this.menu('dropdown').expectOpen();
  }

  /**
   * Scrolls the box that holds the grid's frame and the uiContainer (the `transformed` layout) and
   * waits two animation frames, so the scroll event has reached the menu.
   *
   * @param {number} by How far to scroll the box down, in pixels.
   */
  async scrollBox(by: number): Promise<void> {
    await this.page.evaluate(async(distance) => {
      const box = document.querySelector<HTMLElement>('[data-testid="scroll-box"]');

      if (!box) {
        throw new Error('The layout has no scroll box');
      }

      const before = box.scrollTop;

      box.scrollTop = before + distance;

      if (box.scrollTop === before) {
        throw new Error('The scroll box did not scroll');
      }

      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    }, by);
  }

  /**
   * Reads, in one evaluation, the box of an open menu and the box of its anchor, both in the top
   * page's viewport coordinates. The anchor is a cell, or the icon in a column header's menu button
   * (the box `DropdownMenu` places its menu from).
   *
   * @param {MenuKind} kind Which menu.
   * @param {{ cell: [number, number] } | { headerButton: number }} anchor The anchor.
   * @returns {Promise<{ menu: TopBox, anchor: TopBox }>} The two boxes.
   */
  async boxes(
    kind: MenuKind,
    anchor: { cell: [number, number] } | { headerButton: number },
  ): Promise<{ menu: TopBox, anchor: TopBox }> {
    return this.page.evaluate(([rootSelector, target]) => {
      const toTop = (element: Element) => {
        const rect = element.getBoundingClientRect();
        let { left, top } = rect;
        let win = element.ownerDocument.defaultView;

        while (win && win.frameElement) {
          const frame = win.frameElement as HTMLElement;
          const frameRect = frame.getBoundingClientRect();

          left += frameRect.left + frame.clientLeft;
          top += frameRect.top + frame.clientTop;
          win = win.parent;
        }

        return { left, top, right: left + rect.width, bottom: top + rect.height };
      };
      const gridDoc = (window as unknown as { htGridFrame: HTMLIFrameElement }).htGridFrame.contentDocument!;
      const anchorElement = 'cell' in target
        ? gridDoc.querySelector(`.ht_master [data-testid="cell-${target.cell[0]}-${target.cell[1]}"]`)
        : gridDoc.querySelector(`.ht_clone_top [data-testid="header-${target.headerButton}"] .changeType .ht-icon`) ??
          gridDoc.querySelector(`.ht_clone_top [data-testid="header-${target.headerButton}"] .changeType`);
      const menuElement = Array.from(document.querySelectorAll(`[data-testid="ui-container"] ${rootSelector}`))
        .find(element => element.getClientRects().length > 0);

      if (!anchorElement || !menuElement) {
        throw new Error(`No ${anchorElement ? 'open menu' : 'anchor'} to measure`);
      }

      return { menu: toTop(menuElement), anchor: toTop(anchorElement) };
    }, [menuRootSelector(kind), anchor] as const);
  }

  /**
   * The box of a cell in the top page's viewport coordinates.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   * @returns {Promise<TopBox>} The box.
   */
  async #cellBox(row: number, col: number): Promise<TopBox> {
    const box = await this.gridScope.locator('.ht_master').getByTestId(`cell-${row}-${col}`).boundingBox();

    if (!box) {
      throw new Error(`Cell ${row}, ${col} is not laid out`);
    }

    return { left: box.x, top: box.y, right: box.x + box.width, bottom: box.y + box.height };
  }
}
