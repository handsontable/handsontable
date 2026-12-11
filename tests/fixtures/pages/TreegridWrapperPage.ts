import { type Page, type Locator, expect } from '@playwright/test';
import { awaitBundle, type Bundle } from '../bundle';

type HotWindow = Window & {
  hot: {
    rootElement: HTMLElement;
    updateSettings(settings: Record<string, unknown>): void;
    selectCell(row: number, column: number): boolean;
    getActiveEditor(): { isOpened(): boolean } | undefined;
  };
  buildGrid(extraSettings?: Record<string, unknown>): void;
};

export type TreegridWrapperMode = 'editors' | 'window';

/**
 * Where the tables of the grid sit, read in one evaluation.
 */
export interface TablesPlacement {
  tables: number;
  tablesOutsideWrapper: number;
  rows: number;
  rowsOutsideWrapper: number;
  overlayRoots: number;
  overlayRootsOutsideWrapper: number;
  rails: number;
  railsOutsideWrapper: number;
  masterParentIsWrapper: boolean;
}

/**
 * The element that holds the keyboard focus, described against the grid's elements.
 */
export interface FocusedElement {
  tagName: string;
  insideRoot: boolean;
  insideTreegrid: boolean;
  isRoot: boolean;
  isTreegrid: boolean;
}

/**
 * The layout properties that keep the tables' wrapper a plain box.
 */
export interface WrapperBox {
  position: string;
  overflowX: string;
  overflowY: string;
  transform: string;
  contain: string;
  display: string;
}

/**
 * The distance of the pinned clones from the viewport's edges.
 */
export interface PinnedClones {
  scrollX: number;
  scrollY: number;
  topCloneTop: number;
  startCloneInlineStart: number;
}

const GRID_TREE_ATTRIBUTES = ['role', 'aria-rowcount', 'aria-colcount', 'aria-multiselectable'];
const NAME_ATTRIBUTES = ['aria-label', 'aria-labelledby', 'aria-describedby'];

/**
 * Page Object for the treegrid wrapper fixture.
 *
 * The fixture stamps the grid's root element with `data-testid="grid-root"` and the element that holds
 * the tables with `data-testid="grid-tables"` after every build.
 */
export class TreegridWrapperPage {
  readonly page: Page;
  readonly theme: string;
  readonly bundle: Bundle;
  readonly grid: Locator;
  readonly root: Locator;
  readonly tablesWrapper: Locator;
  readonly treegrids: Locator;
  readonly beforeGridButton: Locator;

  constructor(page: Page, theme = 'main', bundle: Bundle = 'umd') {
    this.page = page;
    this.theme = theme;
    this.bundle = bundle;
    this.grid = page.getByTestId('grid');
    this.root = page.getByTestId('grid-root');
    this.tablesWrapper = page.getByTestId('grid-tables');
    this.treegrids = page.locator('[role="treegrid"]');
    this.beforeGridButton = page.getByTestId('before-grid');
  }

  /**
   * Navigates to the fixture and waits for the grid to render.
   *
   * @param {TreegridWrapperMode} mode The grid the fixture builds.
   */
  async goto(mode: TreegridWrapperMode = 'editors'): Promise<void> {
    await this.page.goto(
      `/tests/fixtures/demo/treegrid-wrapper.html?theme=${this.theme}&bundle=${this.bundle}&mode=${mode}`
    );
    await awaitBundle(this.page);
    await this.expectBuilt();
  }

  /**
   * Rebuilds the grid with extra settings merged over the fixture defaults.
   *
   * @param {object} extraSettings JSON-serializable settings.
   */
  async rebuild(extraSettings: Record<string, unknown>): Promise<void> {
    await this.page.evaluate(
      settings => (window as unknown as HotWindow).buildGrid(settings),
      extraSettings
    );
    await this.expectBuilt();
  }

  /**
   * Calls `updateSettings()` on the grid.
   *
   * @param {object} settings JSON-serializable settings.
   */
  async updateSettings(settings: Record<string, unknown>): Promise<void> {
    await this.page.evaluate(
      nextSettings => (window as unknown as HotWindow).hot.updateSettings(nextSettings),
      settings
    );
  }

  /**
   * The locator of the treegrid with the given accessible name.
   *
   * @param {string} name The accessible name.
   * @returns {Locator}
   */
  treegridNamed(name: string): Locator {
    return this.page.getByRole('treegrid', { name, exact: true });
  }

  /**
   * Reads which of the given attributes the element carries.
   *
   * @param {Locator} element The element to read.
   * @param {string[]} names The attribute names to look for.
   * @returns {Promise<string[]>}
   */
  private async presentAttributes(element: Locator, names: string[]): Promise<string[]> {
    return element.evaluate(
      (node, attributeNames) => attributeNames.filter(name => node.hasAttribute(name)),
      names
    );
  }

  /**
   * The role and the grid-tree attributes the root element carries.
   */
  async rootGridTreeAttributes(): Promise<string[]> {
    return this.presentAttributes(this.root, [...GRID_TREE_ATTRIBUTES, ...NAME_ATTRIBUTES]);
  }

  /**
   * The role, the grid-tree attributes and the naming attributes the tables' wrapper carries.
   */
  async wrapperGridTreeAttributes(): Promise<string[]> {
    return this.presentAttributes(this.tablesWrapper, [...GRID_TREE_ATTRIBUTES, ...NAME_ATTRIBUTES]);
  }

  /**
   * Reads where the grid's tables, rows, overlay roots and overlay rails sit.
   */
  async tablesPlacement(): Promise<TablesPlacement> {
    return this.page.evaluate(() => {
      const root = document.querySelector<HTMLElement>('[data-testid="grid-root"]')!;
      const wrapper = document.querySelector<HTMLElement>('[data-testid="grid-tables"]');
      const count = (selector: string) => {
        const elements = Array.from(root.querySelectorAll(selector));

        return {
          all: elements.length,
          outside: elements.filter(element => !wrapper || !wrapper.contains(element) || element === wrapper).length,
        };
      };
      const tables = count('table.htCore');
      const rows = count('[role="row"]');
      const overlayRoots = count('.ht_master, [class*="ht_clone_"]');
      const rails = count('.htOverlayRail');

      return {
        tables: tables.all,
        tablesOutsideWrapper: tables.outside,
        rows: rows.all,
        rowsOutsideWrapper: rows.outside,
        overlayRoots: overlayRoots.all,
        overlayRootsOutsideWrapper: overlayRoots.outside,
        rails: rails.all,
        railsOutsideWrapper: rails.outside,
        masterParentIsWrapper: wrapper !== null && root.querySelector('.ht_master')?.parentElement === wrapper,
      };
    });
  }

  /**
   * Selects a cell through the API and opens its editor with Enter.
   *
   * @param {number} row The visual row.
   * @param {number} column The visual column.
   */
  async openEditor(row: number, column: number): Promise<void> {
    await this.page.evaluate(
      ([visualRow, visualColumn]) => (window as unknown as HotWindow).hot.selectCell(visualRow, visualColumn),
      [row, column]
    );
    await this.page.keyboard.press('Enter');
    await expect.poll(() => this.page.evaluate(
      () => (window as unknown as HotWindow).hot.getActiveEditor()?.isOpened() === true
    )).toBe(true);
  }

  /**
   * Describes the element that holds the keyboard focus.
   */
  async focusedElement(): Promise<FocusedElement> {
    return this.page.evaluate(() => {
      const root = document.querySelector<HTMLElement>('[data-testid="grid-root"]')!;
      const treegrid = document.querySelector<HTMLElement>('[role="treegrid"]');
      const focused = document.activeElement;

      return {
        tagName: focused?.tagName ?? '',
        insideRoot: focused !== null && focused !== root && root.contains(focused),
        insideTreegrid: focused !== null && treegrid !== null && treegrid.contains(focused),
        isRoot: focused === root,
        isTreegrid: focused !== null && focused === treegrid,
      };
    });
  }

  /**
   * The computed layout properties of the tables' wrapper.
   */
  async wrapperBox(): Promise<WrapperBox> {
    return this.tablesWrapper.evaluate((node) => {
      const style = getComputedStyle(node);

      return {
        position: style.position,
        overflowX: style.overflowX,
        overflowY: style.overflowY,
        transform: style.transform,
        contain: style.contain,
        display: style.display,
      };
    });
  }

  /**
   * Scrolls the window and reads how far the pinned clones stand from the viewport's edges, in one
   * evaluation per read.
   *
   * @param {number} left The horizontal scroll position.
   * @param {number} top The vertical scroll position.
   */
  async scrollWindowTo(left: number, top: number): Promise<void> {
    await this.page.evaluate(([x, y]) => window.scrollTo(x, y), [left, top]);
    await expect.poll(async() => {
      const pinned = await this.pinnedClones();

      return [pinned.scrollX, pinned.scrollY];
    }).toEqual([left, top]);
  }

  /**
   * Reads the window scroll and the pinned clones' distance from the viewport's top and inline start.
   */
  async pinnedClones(): Promise<PinnedClones> {
    return this.page.evaluate(() => {
      const root = document.querySelector<HTMLElement>('[data-testid="grid-root"]')!;
      const topClone = root.querySelector<HTMLElement>('.ht_clone_top')!;
      const startClone = root.querySelector<HTMLElement>('.ht_clone_inline_start')!;

      return {
        scrollX: Math.round(window.scrollX),
        scrollY: Math.round(window.scrollY),
        topCloneTop: Math.round(topClone.getBoundingClientRect().top),
        startCloneInlineStart: Math.round(startClone.getBoundingClientRect().left),
      };
    });
  }

  /**
   * Scrolls the master holder of a grid that scrolls in its own box and waits for the rows to follow.
   *
   * @param {number} top The vertical scroll position.
   */
  async scrollHolderTo(top: number): Promise<void> {
    await this.page.evaluate((scrollTop) => {
      const holder = document.querySelector<HTMLElement>('[data-testid="grid-root"] .ht_master .wtHolder')!;

      holder.scrollTop = scrollTop;
    }, top);
    await expect.poll(() => this.page.evaluate(() => {
      const firstRow = document.querySelector('[data-testid="grid-root"] .ht_master tbody tr[aria-rowindex]');

      return Number(firstRow?.getAttribute('aria-rowindex') ?? 0);
    })).toBeGreaterThan(5);
  }

  /**
   * Fails loud on a constructor throw, then waits for the rendered root.
   */
  private async expectBuilt(): Promise<void> {
    const initError = await this.grid.getAttribute('data-init-error');

    if (initError) {
      throw new Error(`Fixture failed to build the grid: ${initError}`);
    }

    await expect(this.root).toBeVisible();
  }
}
