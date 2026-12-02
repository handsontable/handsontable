import { test, expect, THEMES_TAG } from '../fixtures/test';
import {
  LAYOUTS,
  PopupPlacementPage,
  type Layout,
  type Observation,
  type PopupId,
} from '../fixtures/pages/PopupPlacementPage';

/**
 * Where the sheets bar's tab menu and all-sheets menu open, in both directions and with a grid whose
 * direction differs from the page's.
 *
 * Each menu hangs below its button with a gap of about 4px, lined up with the button's inline-start edge
 * in the grid's direction. At a viewport edge it lines up with the button's edge on that side instead,
 * so it stays inside the viewport, and at the bottom edge it opens above the button with the same gap,
 * so it never covers the button.
 *
 * The window is scrolled to put the button at each spot; `PopupPlacementPage` reads the menu and the
 * button in one evaluation and names their relation.
 */

const SHEETS_MENUS: PopupId[] = ['sheets-bar-tab-menu', 'sheets-bar-all-sheets-menu'];
// The gap between the menu and its button: 4px on the main and horizon themes, 3.5px below and 4.5px
// above on the classic theme, whose button sits half a pixel off the pixel grid.
const GAP = { min: 3, max: 5 };
const ALIGNED = 1;

/**
 * The grid's own direction in a layout.
 *
 * @param {Layout} layout The layout.
 * @returns {'ltr' | 'rtl'} The direction the grid is laid out in.
 */
function gridDirection(layout: Layout): 'ltr' | 'rtl' {
  return layout.grid === 'inherit' ? layout.doc : layout.grid;
}

/**
 * Asserts the menu lies inside the viewport horizontally.
 *
 * @param {Observation} observation What the page object read.
 * @param {string} label The scenario, for the message.
 */
function expectInsideViewport(observation: Observation, label: string): void {
  const { rect } = observation.result;

  expect(rect.left, `${label}: the menu starts inside the viewport`).toBeGreaterThanOrEqual(0);
  expect(rect.left + rect.width, `${label}: the menu ends inside the viewport`)
    .toBeLessThanOrEqual(observation.reads.viewport.clientWidth);
}

test.describe('sheets bar menus open beside their button', { tag: THEMES_TAG }, () => {
  for (const popup of SHEETS_MENUS) {
    test(`the ${popup} hangs below its button, lined up with its inline start, and flips at the edges`,
      async({ page, theme, bundle }) => {
        // Four layouts, one page load each, and four openings per layout.
        test.setTimeout(60_000);

        const fixture = new PopupPlacementPage(page, theme, bundle);

        for (const layout of LAYOUTS) {
          const direction = gridDirection(layout);
          const startAligned = direction === 'rtl' ? 'right-aligned' : 'left-aligned';
          const label = `doc ${layout.doc}, grid ${layout.grid}`;

          await fixture.goto(layout, 'sheets');

          const open = await fixture.openAt(popup, 'open');

          expect(open.reads.direction.grid, `${label}: the grid's direction`).toBe(direction);
          expect(open.result.relation.block, `${label}: room below`).toBe('below');
          expect(open.result.relation.blockGap, `${label}: the gap below`).toBeGreaterThanOrEqual(GAP.min);
          expect(open.result.relation.blockGap, `${label}: the gap below`).toBeLessThanOrEqual(GAP.max);
          expect(open.result.relation.inline, `${label}: lined up with the inline start`).toBe(startAligned);
          expect(Math.abs(open.result.relation.inlineGap), `${label}: lined up with the inline start`)
            .toBeLessThanOrEqual(ALIGNED);
          await fixture.close(popup);

          const right = await fixture.openAt(popup, 'right');

          expect(right.result.relation.inline, `${label}, at the right edge`).toBe('right-aligned');
          expect(Math.abs(right.result.relation.inlineGap), `${label}, at the right edge`).toBeLessThanOrEqual(ALIGNED);
          expectInsideViewport(right, `${label}, at the right edge`);
          await fixture.close(popup);

          const left = await fixture.openAt(popup, 'left');

          expect(left.result.relation.inline, `${label}, at the left edge`).toBe('left-aligned');
          expect(Math.abs(left.result.relation.inlineGap), `${label}, at the left edge`).toBeLessThanOrEqual(ALIGNED);
          expectInsideViewport(left, `${label}, at the left edge`);
          await fixture.close(popup);

          const bottom = await fixture.openAt(popup, 'bottom');

          expect(bottom.result.relation.block, `${label}, at the bottom edge: no room below`).toBe('above');
          expect(bottom.result.relation.blockGap, `${label}, at the bottom edge: the gap above`)
            .toBeGreaterThanOrEqual(GAP.min);
          expect(bottom.result.relation.blockGap, `${label}, at the bottom edge: the gap above`)
            .toBeLessThanOrEqual(GAP.max);
          expect(bottom.result.relation.inline, `${label}, at the bottom edge`).toBe(startAligned);
          expect(Math.abs(bottom.result.relation.inlineGap), `${label}, at the bottom edge`).toBeLessThanOrEqual(ALIGNED);
          expect(bottom.result.rect.top + bottom.result.rect.height, `${label}, at the bottom edge: inside the viewport`)
            .toBeLessThanOrEqual(bottom.reads.viewport.clientHeight);
          await fixture.close(popup);
        }
      });
  }
});
