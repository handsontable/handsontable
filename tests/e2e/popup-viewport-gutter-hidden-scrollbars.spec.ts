import { test, expect, THEMES_TAG } from '../fixtures/test';
import { PopupViewportPage, type ViewportBox } from '../fixtures/pages/PopupViewportPage';

/**
 * A page with `scrollbar-gutter: stable both-edges` reserves a gutter on both edges even when the browser
 * draws no scrollbar (Playwright's headless Chromium hides them): the viewport box a `position: fixed`
 * element is laid out in starts after the left gutter, while `innerWidth` and `clientWidth` are equal.
 * The probe that reads that box was gated on `innerWidth > clientWidth`, so it never ran there, and an RTL
 * list written against the box landed as far from its cell as the gutter is wide.
 *
 * The default launch keeps `--hide-scrollbars`, which is the point: the gutter is the only thing that
 * narrows the box. A launch that draws scrollbars is in `popup-viewport-gutter.spec.ts`.
 */
test.use({ viewport: { width: 1000, height: 700 } });

/**
 * Where a popup sits against its cell: the popup's edges less the cell's, so it holds wherever the cell is.
 *
 * @param {ViewportBox} popup The popup's box.
 * @param {ViewportBox} cell The cell's box.
 * @returns {{ left: number, right: number }} The distances of the two inline edges.
 */
function offsetFromCell(popup: ViewportBox, cell: ViewportBox): { left: number, right: number } {
  return { left: popup.left - cell.left, right: popup.right - cell.right };
}

test.describe('editor lists and a gutter with no scrollbar', { tag: THEMES_TAG }, () => {
  for (const dir of ['ltr', 'rtl'] as const) {
    test(`an autocomplete list sits at its cell as it does without the gutter (${dir})`, async({ page, theme, bundle }) => {
      const grid = new PopupViewportPage(page, theme, bundle);

      await grid.goto({ dir, layout: 'plain', x: 200 });

      const plainOffset = offsetFromCell(await grid.openEditorList(2, 4), await grid.cellBox(2, 4));

      await grid.goto({ dir, layout: 'gutter', x: 200 });

      // The precondition: the window and the root report the same width, and the box is still narrower.
      const reads = await grid.viewportReads();

      expect(reads.innerWidth).toBe(reads.clientWidth);
      expect(reads.fixedLeft).toBeGreaterThan(0);

      const gutterOffset = offsetFromCell(await grid.openEditorList(2, 4), await grid.cellBox(2, 4));

      expect(gutterOffset.left).toBeCloseTo(plainOffset.left, 0);
      expect(gutterOffset.right).toBeCloseTo(plainOffset.right, 0);
    });
  }
});
