import { type Locator, type Page, expect } from '@playwright/test';
import { awaitBundle, type Bundle } from '../bundle';

/**
 * The part of the fixture's window this page object reads. Not `extends Window`: `windowTypes.ts` declares
 * `hot` globally with the full instance type, so every access is cast.
 */
interface FixtureWindow {
  hot: {
    rootElement: HTMLElement;
    selectCell(row: number, col: number): boolean;
    getCell(row: number, col: number, topmost: boolean): HTMLElement | null;
    getActiveEditor(): { isOpened(): boolean } | undefined;
    scrollViewportTo(options: { row: number; col: number; verticalSnap: string }): boolean;
    view: { getFirstRenderedVisibleRow(): number | null };
  };
  focusRecords?: FocusRecord[];
}

/**
 * One focus event on an element other than the editor's field: the element that took the focus, and whether
 * any cell or header still owned the field at that moment.
 */
export interface FocusRecord {
  tag: string;
  testId: string | null;
  fieldOwned: boolean;
}

/**
 * What the grid exposes about the field of the open editor: every cell and header of the grid's root that
 * carries `aria-owns` (the rows carry one of their own, for the cells the frozen overlays draw), and the
 * focused element.
 */
export interface OwnedFieldState {
  owners: Array<{ testId: string | null; overlay: string; owns: string }>;
  focused: { tag: string; id: string; testId: string | null; insideRoot: boolean } | null;
}

/**
 * The accessibility parent of the focused node, as Chromium exposes it.
 */
export interface FocusedAxNode {
  role: string;
  parentRole: string;
  parentName: string;
}

interface AxNode {
  nodeId: string;
  ignored?: boolean;
  parentId?: string;
  role?: { value?: string };
  name?: { value?: string };
  properties?: Array<{ name: string; value?: { value?: unknown } }>;
}

/**
 * Page Object for the editor field ownership fixture: a 100x20 grid that scrolls, with a text column, a
 * select column (C), a column whose editor field lives in the portal (D), a checkbox column (E) and
 * renamable column headers.
 */
export class EditorFieldOwnedByCellPage {
  readonly page: Page;
  readonly theme: string;
  readonly bundle: Bundle;

  constructor(page: Page, theme = 'main', bundle: Bundle = 'umd') {
    this.page = page;
    this.theme = theme;
    this.bundle = bundle;
  }

  /**
   * Opens the fixture in one of its modes.
   */
  async goto(mode: 'plain' | 'frozen' | 'ime' = 'plain'): Promise<void> {
    await this.page.goto(
      `/tests/fixtures/demo/editor-field-owned-by-cell.html?theme=${this.theme}&bundle=${this.bundle}&mode=${mode}`
    );

    await awaitBundle(this.page);
    await expect(this.page.getByTestId('cell-0-1').first()).toBeVisible();
  }

  /**
   * Returns the copy of a data cell the accessibility tree exposes: the topmost one.
   */
  cell(row: number, col: number, overlay = '.ht_master'): Locator {
    return this.page.locator(overlay).getByTestId(`cell-${row}-${col}`);
  }

  /**
   * Returns the column header the top clone draws.
   */
  columnHeader(col: number): Locator {
    return this.page.locator('.ht_clone_top').getByTestId(`col-header-${col}`);
  }

  /**
   * Returns the field of the editor that lives in the portal.
   */
  portalField(): Locator {
    return this.page.getByTestId('portal-field');
  }

  /**
   * Returns the input laid over a header while it is renamed.
   */
  headerInput(): Locator {
    return this.page.getByRole('textbox', { name: 'Header name' });
  }

  /**
   * Selects a cell through the API and hands the grid the keyboard.
   */
  async selectCell(row: number, col: number): Promise<void> {
    await this.selectCellWithoutFocusWait(row, col);
    await expect.poll(() => this.page.evaluate(([r, c]) => {
      const hot = (window as unknown as FixtureWindow).hot;

      return hot.getCell(r, c, true) === document.activeElement;
    }, [row, col])).toBe(true);
  }

  /**
   * Selects a cell through the API. The caller waits for the focus: with `imeFastEdit` it goes to the field
   * of the closed editor, not to the cell.
   */
  async selectCellWithoutFocusWait(row: number, col: number): Promise<void> {
    await this.page.evaluate(([r, c]) => (window as unknown as FixtureWindow).hot.selectCell(r, c), [row, col]);
  }

  /**
   * Whether the active editor is open.
   */
  async editorOpened(): Promise<boolean> {
    return this.page.evaluate(() => (window as unknown as FixtureWindow).hot.getActiveEditor()?.isOpened() === true);
  }

  /**
   * Reads every `aria-owns` of the grid and the focused element in one evaluation.
   */
  async ownedFieldState(): Promise<OwnedFieldState> {
    return this.page.evaluate(() => {
      const root = (window as unknown as FixtureWindow).hot.rootElement;
      const active = document.activeElement;
      const owners = Array.from(root.querySelectorAll('td[aria-owns], th[aria-owns]')).map(element => ({
        testId: element.getAttribute('data-testid'),
        overlay: (/ht_clone_\w+|ht_master/).exec(
          element.closest('[class*="ht_clone_"], .ht_master')?.className ?? ''
        )?.[0] ?? '',
        owns: element.getAttribute('aria-owns') ?? '',
      }));

      return {
        owners,
        focused: active === null || active === document.body ? null : {
          tag: active.tagName,
          id: active.id,
          testId: active.getAttribute('data-testid'),
          insideRoot: root.contains(active),
        },
      };
    });
  }

  /**
   * Starts recording every focus event of the grid root whose target is not the focused field of the open
   * editor. Each record tells whether an element of the root still listed that field in `aria-owns` when the
   * focus arrived. The listener runs in the capture phase, before any handler of the grid.
   */
  async recordFocusOutsideField(): Promise<void> {
    await this.page.evaluate(() => {
      const fixture = window as unknown as FixtureWindow;
      const root = fixture.hot.rootElement;
      const field = document.activeElement;
      const fieldId = field?.id ?? '';
      const records: FocusRecord[] = [];

      if (field === null || fieldId === '' || !root.contains(field)) {
        throw new Error('The focused element is not an editor field with an id inside the grid root.');
      }

      fixture.focusRecords = records;
      root.addEventListener('focusin', (event) => {
        const target = event.target as HTMLElement;

        if (target === field) {
          return;
        }

        records.push({
          tag: target.tagName,
          testId: target.getAttribute('data-testid'),
          fieldOwned: Array.from(root.querySelectorAll('[aria-owns]'))
            .some(element => (element.getAttribute('aria-owns') ?? '').split(/\s+/).includes(fieldId)),
        });
      }, true);
    });
  }

  /**
   * Returns the focus events recorded since `recordFocusOutsideField()`.
   */
  async focusRecords(): Promise<FocusRecord[]> {
    return this.page.evaluate(() => (window as unknown as FixtureWindow).focusRecords ?? []);
  }

  /**
   * Scrolls the grid until the given row is the last one in view, and waits until the rendered band moved.
   */
  async scrollRowIntoBand(row: number): Promise<void> {
    const before = await this.firstRenderedRow();

    await this.page.evaluate(r => (window as unknown as FixtureWindow).hot
      .scrollViewportTo({ row: r, col: 0, verticalSnap: 'bottom' }), row);
    await expect.poll(() => this.firstRenderedRow()).not.toBe(before);
  }

  /**
   * The first row the master table renders.
   */
  async firstRenderedRow(): Promise<number | null> {
    return this.page.evaluate(() => (window as unknown as FixtureWindow).hot.view.getFirstRenderedVisibleRow());
  }

  /**
   * Reads the focused node of Chromium's accessibility tree and its nearest exposed ancestor.
   */
  async focusedAxNode(): Promise<FocusedAxNode | null> {
    const cdp = await this.page.context().newCDPSession(this.page);
    const { nodes } = await cdp.send('Accessibility.getFullAXTree') as { nodes: AxNode[] };

    await cdp.detach();

    const byId = new Map(nodes.map(node => [node.nodeId, node]));
    const focused = nodes.find(node => !node.ignored && node.role?.value !== 'RootWebArea' &&
      node.properties?.some(property => property.name === 'focused' && property.value?.value === true));

    if (!focused) {
      return null;
    }

    let parent = focused.parentId === undefined ? undefined : byId.get(focused.parentId);

    while (parent && (parent.ignored || parent.role?.value === 'generic' || parent.role?.value === 'none')) {
      parent = parent.parentId === undefined ? undefined : byId.get(parent.parentId);
    }

    return {
      role: focused.role?.value ?? '',
      parentRole: parent?.role?.value ?? '',
      parentName: parent?.name?.value ?? '',
    };
  }
}
