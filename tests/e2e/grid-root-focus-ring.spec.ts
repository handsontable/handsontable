import { test, expect, THEMES_TAG, CROSS_BROWSER_TAG } from '../fixtures/test';
import { TabMovesVerticalPage } from '../fixtures/pages/TabMovesVerticalPage';

/**
 * The grid's `treegrid` element (the wrapper of the tables inside the root element, called the root in
 * the tests below) keeps the keyboard focus, with no cell selected, after a focus that no Tab key press
 * brought (a screen reader's cursor, a script). A focused element needs a visible focus indicator
 * (WCAG 2.4.7), so the root draws a ring inside its own box while it holds the focus, and none otherwise. The ring
 * is a pseudo-element above the frozen overlays, because the tables paint over an outline of the root
 * itself.
 */
test.describe('focus ring of the grid root', { tag: [THEMES_TAG, CROSS_BROWSER_TAG] }, () => {
  let grid: TabMovesVerticalPage;

  const root = () => grid.grid.locator('.ht-wrapper.handsontable > [role="treegrid"]');

  /**
   * The ring the root draws: the border of its `::after` box, the color of the accent token resolved on
   * the root, and the layer the ring is on.
   *
   * @returns {Promise<{ content: string, style: string, width: string, color: string, accent: string,
   * layer: string, inset: string }>}
   */
  const ring = () => root().evaluate((element: HTMLElement) => {
    const probe = document.createElement('span');

    probe.style.color = 'var(--ht-accent-color)';
    element.appendChild(probe);

    const accent = getComputedStyle(probe).color;

    probe.remove();

    const after = getComputedStyle(element, '::after');

    return {
      content: after.content,
      style: after.borderTopStyle,
      width: after.borderTopWidth,
      color: after.borderTopColor,
      accent,
      layer: after.zIndex,
      inset: `${after.top} ${after.right} ${after.bottom} ${after.left}`,
    };
  });

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new TabMovesVerticalPage(page, theme, bundle);
  });

  test('the root draws no ring while it does not hold the focus', async() => {
    await grid.goto({});
    await grid.beforeInput.focus();

    expect((await ring()).content).toBe('none');
  });

  test('the root draws a ring in the accent color, above the frozen overlays, while it holds the focus',
    async() => {
      await grid.goto({});
      await grid.beforeInput.focus();
      await grid.press('Shift');
      await root().evaluate((element: HTMLElement) => element.focus());

      await expect(root()).toBeFocused();

      const drawn = await ring();

      expect(drawn).toMatchObject({ style: 'solid', width: '2px', inset: '0px 0px 0px 0px' });
      expect(drawn.content).not.toBe('none');
      expect(drawn.color).toBe(drawn.accent);

      const topCornerLayer = await grid.grid.locator('.ht_clone_top_inline_start_corner')
        .evaluate((corner: HTMLElement) => Number(getComputedStyle(corner).zIndex));

      expect(Number(drawn.layer)).toBeGreaterThan(topCornerLayer);
    });

  test('the ring goes away when a key takes the focus into the grid', async() => {
    await grid.goto({});
    await grid.beforeInput.focus();
    await grid.press('Shift');
    await root().evaluate((element: HTMLElement) => element.focus());
    await expect.poll(async() => (await ring()).style).toBe('solid');

    await grid.press('ArrowDown');

    await expect(grid.cell(0, 0)).toBeFocused();
    expect((await ring()).content).toBe('none');
  });
});
