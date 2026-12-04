import { test, expect, CROSS_BROWSER_TAG } from '../fixtures/test';
import { TabMovesVerticalPage } from '../fixtures/pages/TabMovesVerticalPage';

const LAST_ROW = 7;
const LAST_COLUMN = 4;

type AXNode = {
  nodeId: string;
  ignored: boolean;
  role?: { value: string };
  name?: { value: string };
  properties?: { name: string; value: { value: unknown } }[];
  childIds?: string[];
  parentId?: string;
};

/**
 * The accessibility tree in document order, without the nodes the browser ignores.
 *
 * @param {AXNode[]} nodes The nodes `Accessibility.getFullAXTree` returns.
 * @returns {AXNode[]}
 */
function inDocumentOrder(nodes: AXNode[]): AXNode[] {
  const byId = new Map(nodes.map(node => [node.nodeId, node]));
  const root = nodes.find(node => node.parentId === undefined);
  const ordered: AXNode[] = [];
  const visit = (node: AXNode | undefined) => {
    if (!node) {
      return;
    }

    if (!node.ignored) {
      ordered.push(node);
    }

    (node.childIds ?? []).forEach(id => visit(byId.get(id)));
  };

  visit(root);

  return ordered;
}

/**
 * Whether the browser exposes the node as focusable.
 *
 * @param {AXNode} node The node.
 * @returns {boolean}
 */
function isFocusable(node: AXNode): boolean {
  return (node.properties ?? []).some(property => property.name === 'focusable' && property.value.value === true);
}

/**
 * The Tab entry into the grid from the control before it is the grid's `treegrid` root, not the hidden
 * focus catcher in front of it. Chromium exposes every focusable element to assistive technology, so the
 * armed catcher was an empty item where the table should be, and NVDA's browse mode read it as "blank".
 * The catcher stays in the DOM, but it is never focusable; the root is a Tab stop only while the focus is
 * outside the grid, and it hands the focus on to a cell right away.
 */
test.describe('Tab entry into the grid from above', { tag: CROSS_BROWSER_TAG }, () => {
  let grid: TabMovesVerticalPage;

  const topCatcher = () => grid.grid.locator('.ht-grid-content > .htFocusCatcher').first();
  const root = () => grid.grid.locator('.ht-wrapper.handsontable[role="treegrid"]');

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new TabMovesVerticalPage(page, theme, bundle);
  });

  test('Tab from the control before the grid selects and focuses the first cell', async() => {
    await grid.goto({});
    await grid.beforeInput.focus();
    await grid.press('Tab');

    await expect.poll(() => grid.selected()).toEqual([[0, 0, 0, 0]]);
    await expect(grid.cell(0, 0)).toBeFocused();
    await expect(root()).not.toBeFocused();
  });

  test('Tab from the control before the grid returns to the cell the grid remembers', async() => {
    await grid.goto({});
    await grid.cell(2, 1).click();
    await expect.poll(() => grid.selected()).toEqual([[2, 1, 2, 1]]);

    await grid.beforeInput.focus();
    await grid.press('Tab');

    await expect.poll(() => grid.selected()).toEqual([[2, 1, 2, 1]]);
    await expect(grid.cell(2, 1)).toBeFocused();
  });

  test('Shift+Tab from the control after the grid enters at the last cell', async() => {
    await grid.goto({});
    await grid.afterInput.focus();
    await grid.press('Shift+Tab');

    await expect.poll(() => grid.selected()).toEqual([[LAST_ROW, LAST_COLUMN, LAST_ROW, LAST_COLUMN]]);
  });

  test('Shift+Tab from the first cell leaves the grid for the control before it, not for the root', async() => {
    await grid.goto({});
    await grid.beforeInput.focus();
    await grid.press('Tab');
    await expect(grid.cell(0, 0)).toBeFocused();

    await grid.press('Shift+Tab');

    await expect(grid.beforeInput).toBeFocused();
    await expect.poll(() => grid.selected()).toBeUndefined();
  });

  test('the root is a Tab stop only while the focus is outside the grid', async() => {
    await grid.goto({});
    await grid.beforeInput.focus();

    await expect(root()).toHaveAttribute('tabindex', '0');
    await expect(root()).toHaveAttribute('data-ht-focus-source', 'tab_from_above');

    await grid.press('Tab');
    await expect(grid.cell(0, 0)).toBeFocused();
    await grid.press('ArrowRight');
    await expect.poll(() => grid.selected()).toEqual([[0, 1, 0, 1]]);
    await grid.press('Tab');

    await expect(root()).toHaveAttribute('tabindex', '-1');
    await expect(root()).not.toHaveAttribute('data-ht-focus-source');
  });

  test('the root keeps its tabindex attribute while Tab takes the focus into the grid and out of it', async() => {
    await grid.goto({});
    await grid.beforeInput.focus();

    const presence = await root().evaluateHandle((element) => {
      const record = [element.hasAttribute('tabindex')];

      new MutationObserver(() => record.push(element.hasAttribute('tabindex')))
        .observe(element, { attributes: true, attributeFilter: ['tabindex'] });

      return record;
    });

    await grid.press('Tab');
    await expect(grid.cell(0, 0)).toBeFocused();
    await grid.press('Shift+Tab');
    await expect(grid.beforeInput).toBeFocused();
    await grid.press('Tab');
    await expect(grid.cell(0, 0)).toBeFocused();
    await grid.selectCell(LAST_ROW, LAST_COLUMN);
    await expect(grid.cell(LAST_ROW, LAST_COLUMN)).toBeFocused();
    await grid.press('Tab');
    await expect(grid.afterInput).toBeFocused();

    await expect(root()).toHaveAttribute('tabindex', '0');
    expect((await presence.jsonValue()).filter(present => !present)).toEqual([]);
  });

  test('the top focus catcher stays in the DOM and is never focusable', async() => {
    await grid.goto({});

    await expect(topCatcher()).toHaveAttribute('data-ht-focus-source', 'tab_from_above');
    await expect(topCatcher()).not.toHaveAttribute('tabindex');

    await grid.beforeInput.focus();

    await expect(topCatcher()).not.toHaveAttribute('tabindex');

    const focusedAfterFocusCall = await topCatcher().evaluate((catcher: HTMLElement) => {
      catcher.focus();

      return { tabIndex: catcher.tabIndex, focused: catcher.matches(':focus') };
    });

    expect(focusedAfterFocusCall).toEqual({ tabIndex: -1, focused: false });
  });

  test('a click on a cell with the focus outside the grid selects that cell', async() => {
    await grid.goto({ fragmentSelection: true });
    await grid.cell(5, 3).click();
    await expect.poll(() => grid.selected()).toEqual([[5, 3, 5, 3]]);

    await grid.beforeInput.focus();
    await grid.cell(2, 1).click();

    await expect.poll(() => grid.selected()).toEqual([[2, 1, 2, 1]]);
    await grid.press('ArrowDown');
    await expect.poll(() => grid.selected()).toEqual([[3, 1, 3, 1]]);
  });
});

/**
 * The root is a real element with a role, so a screen reader's cursor and a script can give it the focus
 * with no Tab key press: VoiceOver moves the keyboard focus to the table when its cursor reaches it. Such
 * a focus is not a Tab entry. The root keeps the focus and no cell is selected, and Tab, Enter or an arrow
 * key then enters the grid the way a Tab from above does.
 */
test.describe('focus on the grid root that no Tab key press brought', { tag: CROSS_BROWSER_TAG }, () => {
  let grid: TabMovesVerticalPage;

  const root = () => grid.grid.locator('.ht-wrapper.handsontable[role="treegrid"]');

  /**
   * Focuses the root from a script and reads, in the same task, what the grid did with that focus.
   *
   * @returns {Promise<{ rootFocused: boolean, selected: number[][] | null }>}
   */
  const focusRootByScript = () => root().evaluate((element: HTMLElement) => {
    element.focus();

    const { hot } = window as unknown as { hot: { getSelected(): number[][] | undefined } };

    return { rootFocused: document.activeElement === element, selected: hot.getSelected() ?? null };
  });

  /**
   * Whether the grid has an open cell editor.
   *
   * @returns {Promise<boolean>}
   */
  const editorOpened = () => grid.page.evaluate(() => {
    const { hot } = window as unknown as { hot: { getActiveEditor(): { isOpened(): boolean } | undefined } };

    return hot.getActiveEditor()?.isOpened() === true;
  });

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new TabMovesVerticalPage(page, theme, bundle);
  });

  test('a script focus on the root selects no cell and leaves the focus on the root', async() => {
    await grid.goto({});
    await grid.beforeInput.focus();

    expect(await focusRootByScript()).toEqual({ rootFocused: true, selected: null });
    await expect(root()).toBeFocused();
    await expect.poll(() => grid.selected()).toBeUndefined();
  });

  test('a script focus on the root keeps the selection the grid has', async() => {
    await grid.goto({ outsideClickDeselects: false });
    await grid.cell(2, 1).click();
    await expect.poll(() => grid.selected()).toEqual([[2, 1, 2, 1]]);
    await grid.beforeInput.focus();

    expect(await focusRootByScript()).toEqual({ rootFocused: true, selected: [[2, 1, 2, 1]] });
    await expect(root()).toBeFocused();
  });

  test('the focused root keeps its role, its name and its row count', async() => {
    await grid.goto({});
    await grid.beforeInput.focus();

    const nameBefore = await root().getAttribute('aria-label');

    await focusRootByScript();

    await expect(root()).toBeFocused();
    await expect(root()).toHaveRole('treegrid');
    await expect(root()).toHaveAttribute('aria-rowcount', String(LAST_ROW + 2));
    expect(await root().getAttribute('aria-label')).toBe(nameBefore);
  });

  for (const key of ['Tab', 'Enter', 'ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft']) {
    test(`${key} on the focused root enters the grid at the first cell`, async() => {
      await grid.goto({});
      await grid.beforeInput.focus();
      await focusRootByScript();
      await expect(root()).toBeFocused();

      await grid.press(key);

      await expect(grid.cell(0, 0)).toBeFocused();
      await expect.poll(() => grid.selected()).toEqual([[0, 0, 0, 0]]);
      expect(await editorOpened()).toBe(false);

      await grid.press('ArrowRight');
      await expect.poll(() => grid.selected()).toEqual([[0, 1, 0, 1]]);
    });
  }

  test('Tab on the focused root enters the grid at the cell the grid remembers', async() => {
    await grid.goto({});
    await grid.cell(2, 1).click();
    await expect.poll(() => grid.selected()).toEqual([[2, 1, 2, 1]]);
    await grid.beforeInput.click();
    await expect.poll(() => grid.selected()).toBeUndefined();
    await focusRootByScript();
    await expect(root()).toBeFocused();

    await grid.press('Tab');

    await expect(grid.cell(2, 1)).toBeFocused();
    await expect.poll(() => grid.selected()).toEqual([[2, 1, 2, 1]]);
  });

  test('the root leaves the Tab order once a key on it entered the grid', async() => {
    await grid.goto({});
    await grid.beforeInput.focus();
    await focusRootByScript();
    await grid.press('Tab');
    await expect(grid.cell(0, 0)).toBeFocused();

    await expect(root()).toHaveAttribute('tabindex', '-1');
    await expect(root()).not.toHaveAttribute('data-ht-focus-source');

    await grid.press('Shift+Tab');

    await expect(grid.beforeInput).toBeFocused();
    await expect.poll(() => grid.selected()).toBeUndefined();
  });

  test('Shift+Tab on the focused root goes to the control before the grid and selects no cell', async() => {
    await grid.goto({});
    await grid.beforeInput.focus();
    await focusRootByScript();
    await expect(root()).toBeFocused();

    await grid.press('Shift+Tab');

    await expect(grid.beforeInput).toBeFocused();
    await expect.poll(() => grid.selected()).toBeUndefined();

    await grid.press('Tab');

    await expect(grid.cell(0, 0)).toBeFocused();
    await expect.poll(() => grid.selected()).toEqual([[0, 0, 0, 0]]);
  });

  test('a key with no entry role leaves the focus on the root and selects no cell', async() => {
    await grid.goto({});
    await grid.beforeInput.focus();
    await focusRootByScript();
    await expect(root()).toBeFocused();

    await grid.press('a');
    await grid.press('Escape');
    await grid.press('Space');

    await expect(root()).toBeFocused();
    expect(await grid.selected()).toBeUndefined();

    await grid.press('Tab');

    await expect(grid.cell(0, 0)).toBeFocused();
  });

  test('Tab on the focused root goes on to the control after the grid when a hook refuses the entry', async() => {
    await grid.goto({});
    await grid.page.evaluate(() => {
      const { hot } = window as unknown as { hot: { addHook(name: string, callback: () => boolean): void } };

      hot.addHook('modifyFocusOnTabNavigation', () => false);
    });
    await grid.beforeInput.focus();
    await focusRootByScript();
    await expect(root()).toBeFocused();

    await grid.press('Tab');

    await expect(grid.afterInput).toBeFocused();
    await expect.poll(() => grid.selected()).toBeUndefined();
  });

  test('the first focus on the root after the window was without the focus is a Tab entry', async() => {
    await grid.goto({});
    await grid.beforeInput.focus();
    await grid.page.evaluate(() => window.dispatchEvent(new FocusEvent('blur')));
    await root().evaluate((element: HTMLElement) => element.focus());

    await expect(grid.cell(0, 0)).toBeFocused();
    await expect.poll(() => grid.selected()).toEqual([[0, 0, 0, 0]]);
  });
});

/**
 * The accessibility tree is read through the Chromium DevTools protocol, so this block carries no engine
 * tag and runs on the Chromium legs only.
 */
test.describe('Tab entry into the grid from above, in the accessibility tree', () => {
  let grid: TabMovesVerticalPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new TabMovesVerticalPage(page, theme, bundle);
  });

  test('the accessibility tree has no empty focusable node between the control before the grid and the treegrid',
    async({ page }) => {
      await grid.goto({});
      await grid.beforeInput.focus();
      await expect(grid.beforeInput).toBeFocused();

      const cdp = await page.context().newCDPSession(page);
      const { nodes } = await cdp.send('Accessibility.getFullAXTree') as { nodes: AXNode[] };
      const ordered = inDocumentOrder(nodes);
      const beforeIndex = ordered.findIndex(node => node.role?.value === 'textbox' && node.name?.value === 'Before grid');
      const treegridIndex = ordered.findIndex(node => node.role?.value === 'treegrid');

      expect(beforeIndex).toBeGreaterThan(-1);
      expect(treegridIndex).toBeGreaterThan(beforeIndex);

      const focusableBetween = ordered.slice(beforeIndex + 1, treegridIndex).filter(isFocusable);

      expect(focusableBetween.map(node => ({ role: node.role?.value, name: node.name?.value }))).toEqual([]);
      expect(isFocusable(ordered[treegridIndex])).toBe(true);
    });

  test('the treegrid stays focusable in the accessibility tree while the focus crosses the edge of the grid',
    async({ page }) => {
      await grid.goto({});
      await grid.beforeInput.focus();

      const cdp = await page.context().newCDPSession(page);
      const treegridIsFocusable = async() => {
        const { nodes } = await cdp.send('Accessibility.getFullAXTree') as { nodes: AXNode[] };
        const treegrid = nodes.find(node => !node.ignored && node.role?.value === 'treegrid');

        return treegrid !== undefined && isFocusable(treegrid);
      };

      expect(await treegridIsFocusable()).toBe(true);

      await grid.press('Tab');
      await expect(grid.cell(0, 0)).toBeFocused();
      await grid.press('Tab');
      await expect(grid.cell(0, 1)).toBeFocused();

      expect(await treegridIsFocusable()).toBe(true);

      await grid.selectCell(LAST_ROW, LAST_COLUMN);
      await expect(grid.cell(LAST_ROW, LAST_COLUMN)).toBeFocused();
      await grid.press('Tab');
      await expect(grid.afterInput).toBeFocused();

      expect(await treegridIsFocusable()).toBe(true);
    });
});
