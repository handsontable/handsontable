import { test, expect, BUNDLES_TAG, CROSS_BROWSER_TAG } from '../fixtures/test';
import { UiHostPage } from '../fixtures/pages/UiHostPage';

const SETTINGS = {
  data: [['a1', 'b1'], ['a2', 'b2'], ['a3', 'b3']],
  colHeaders: true,
  rowHeaders: true,
};

type RootRead = { rootFocused: boolean, highlighted: [number, number] | null };

/**
 * The grid's root element as the entry into a grid that lives in a shadow root. The page's
 * `document.activeElement` is the shadow host there, and an event that leaves the shadow tree names the
 * host as its target, so the entry has to read the focus and the focused element inside the tree. Each
 * test starts with the focus on a text field before the grid, which is when the root is a Tab stop.
 */
test.describe('the grid root as the entry into a grid in a shadow root', { tag: [BUNDLES_TAG, CROSS_BROWSER_TAG] }, () => {
  let grid: UiHostPage;

  /**
   * Runs a step on the root element inside the shadow root, then reads where the focus is and which
   * cell the grid highlights, in the same task.
   *
   * @param step What to do with the root: `focus` it, or send the `focusin` the browser sends when it
   *   gives the focus back to the element that held it before the window lost the focus.
   * @returns Whether the root holds the focus inside the shadow root, and the highlighted cell.
   */
  const onRoot = (step: 'focus' | 'window-returns' | 'read'): Promise<RootRead> => grid.page.evaluate((name) => {
    const { hot } = window as unknown as {
      hot: { rootElement: HTMLElement, getSelectedRangeLast(): { highlight: { row: number, col: number } } | undefined },
    };
    const shadowRoot = hot.rootElement.getRootNode() as ShadowRoot;
    const root = shadowRoot.querySelector('.ht-wrapper.handsontable[role="treegrid"]') as HTMLElement;

    if (name === 'focus') {
      root.focus();

    } else if (name === 'window-returns') {
      window.dispatchEvent(new FocusEvent('blur'));
      root.dispatchEvent(new FocusEvent('focusin', { bubbles: true, composed: true }));
    }

    const range = hot.getSelectedRangeLast();

    return {
      rootFocused: shadowRoot.activeElement === root && shadowRoot.host !== undefined,
      highlighted: range ? [range.highlight.row, range.highlight.col] as [number, number] : null,
    };
  }, step);

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new UiHostPage(page, 'shadow', theme, bundle);
    await grid.goto();
    await grid.buildGrid(SETTINGS);
    await grid.page.evaluate(() => {
      const before = document.createElement('input');

      before.setAttribute('aria-label', 'Before grid');
      document.body.prepend(before);
    });
    await grid.page.getByRole('textbox', { name: 'Before grid' }).focus();
  });

  test('a script focus on the root selects no cell and leaves the focus on the root', async() => {
    expect(await onRoot('focus')).toEqual({ rootFocused: true, highlighted: null });
  });

  for (const key of ['Enter', 'ArrowDown', 'Tab']) {
    test(`${key} on the focused root enters the grid at the first cell`, async() => {
      expect(await onRoot('focus')).toEqual({ rootFocused: true, highlighted: null });

      await grid.page.keyboard.press(key);

      await expect(grid.cell(0, 0)).toBeFocused();
      await expect.poll(() => grid.highlightedCell()).toEqual([0, 0]);

      await grid.page.keyboard.press('ArrowRight');

      await expect.poll(() => grid.highlightedCell()).toEqual([0, 1]);
    });
  }

  test('the focus the browser gives back to the root after the window lost it selects no cell', async() => {
    expect(await onRoot('focus')).toEqual({ rootFocused: true, highlighted: null });
    expect(await onRoot('window-returns')).toEqual({ rootFocused: true, highlighted: null });

    await grid.page.keyboard.press('ArrowDown');

    await expect.poll(() => grid.highlightedCell(), {
      message: 'the root to still take a key into the grid, so the step above ran on a live root',
    }).toEqual([0, 0]);
  });
});
