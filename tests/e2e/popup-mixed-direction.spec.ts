import { test, expect, THEMES_TAG } from '../fixtures/test';
import {
  PopupPlacementPage,
  type Layout,
  type PopupId,
} from '../fixtures/pages/PopupPlacementPage';

/**
 * Popups follow the grid's direction, not the page's.
 *
 * An RTL grid on an LTR page, and an LTR grid on an RTL page: the context menu opens toward the grid's
 * inline end and flips at that edge of the viewport, the column menu hangs below its button's icon lined up
 * with the icon's inline-start edge, and the autocomplete, dropdown, and multi-select lists hang below their
 * cell lined up with its inline-start edge, and the submenu and the comment editor open toward the grid's
 * inline end. Inline start and end are the grid's.
 *
 * The window is scrolled to put the anchor at each spot; `PopupPlacementPage` reads the popup and its
 * anchor in one evaluation and names their relation.
 */

const MIXED_LAYOUTS: Array<Layout & { grid: 'ltr' | 'rtl' }> = [
  { doc: 'ltr', grid: 'rtl' },
  { doc: 'rtl', grid: 'ltr' },
];
const LISTS: PopupId[] = ['autocomplete-list', 'dropdown-list', 'multiselect-list'];
// A list's edge lies within 1px of its cell's. The multi-select list's width is fractional (232.88px on the
// main theme), and in an RTL grid its edge lands 1.01px off, so the bound leaves half a pixel for rounding.
const LIST_ALIGNED = 1.5;
// The context menu opens at the pointer: 0.5px below it (1px on the classic theme) and within a pixel of it
// sideways, on every theme.
const POINTER_GAP = 1.5;
// The column menu hangs from the icon inside its header button (`DropdownMenu#getButtonRect`): its top sits
// 4px below the icon on the main and horizon themes and 3.5px on classic, and its inline-start edge lines up
// with the icon's. Both within a pixel.
const ICON_GAP: Record<string, number> = { main: 4, horizon: 4, classic: 3.5 };
const ICON_TOLERANCE = 1;
// The popups that open beside their anchor, toward the grid's inline end: the submenu beside its parent row,
// the comment editor beside its cell. Each touches its anchor: 0 to 2px apart on every theme.
const BESIDE: PopupId[] = ['submenu', 'comment-editor'];
const BESIDE_GAP = 3;

test.describe('popups follow the grid\'s direction on a page of the other direction', { tag: THEMES_TAG }, () => {
  for (const layout of MIXED_LAYOUTS) {
    const direction = layout.grid;
    const label = `a ${direction.toUpperCase()} grid on a ${layout.doc.toUpperCase()} page`;
    const towardEnd = direction === 'rtl' ? 'left-of' : 'right-of';
    const towardStart = direction === 'rtl' ? 'right-of' : 'left-of';
    const startAligned = direction === 'rtl' ? 'right-aligned' : 'left-aligned';
    // The viewport edge on the grid's inline-end side.
    const endEdge = direction === 'rtl' ? 'left' : 'right';

    test(`${label}: the context menu opens toward the grid's inline end and flips at that edge`,
      async({ page, theme, bundle }) => {
        const fixture = new PopupPlacementPage(page, theme, bundle);

        await fixture.goto(layout, 'cells');

        const open = await fixture.openAt('context-menu', 'open');

        expect(open.reads.direction.grid, 'the grid\'s direction').toBe(direction);
        expect(open.reads.direction.document, 'the page\'s direction').toBe(layout.doc);
        expect(open.result.relation.block).toBe('below');
        expect(open.result.relation.blockGap, 'right under the pointer').toBeGreaterThanOrEqual(0);
        expect(open.result.relation.blockGap, 'right under the pointer').toBeLessThanOrEqual(POINTER_GAP);
        expect(open.result.relation.inline, 'room on both sides').toBe(towardEnd);
        expect(Math.abs(open.result.relation.inlineGap), 'right beside the pointer').toBeLessThanOrEqual(POINTER_GAP);
        await fixture.close('context-menu');

        const atEnd = await fixture.openAt('context-menu', endEdge);

        expect(atEnd.result.relation.inline, `at the ${endEdge} edge`).toBe(towardStart);
        expect(Math.abs(atEnd.result.relation.inlineGap), `at the ${endEdge} edge`).toBeLessThanOrEqual(POINTER_GAP);
        await fixture.close('context-menu');
      });

    test(`${label}: the column menu hangs below its button's icon, lined up with its inline start`,
      async({ page, theme, bundle }) => {
        const fixture = new PopupPlacementPage(page, theme, bundle);

        await fixture.goto(layout, 'cells');

        const open = await fixture.openAt('column-menu', 'open');

        expect(open.reads.direction.grid, 'the grid\'s direction').toBe(direction);
        expect(open.result.relation.block).toBe('below');
        expect(Math.abs(open.result.relation.blockGap - ICON_GAP[theme]), 'the gap below the icon')
          .toBeLessThanOrEqual(ICON_TOLERANCE);
        expect(open.result.relation.inline).toBe(startAligned);
        expect(Math.abs(open.result.relation.inlineGap), 'lined up with the icon').toBeLessThanOrEqual(ICON_TOLERANCE);
        await fixture.close('column-menu');
      });

    for (const popup of LISTS) {
      test(`${label}: the ${popup} hangs below its cell, lined up with its inline start`,
        async({ page, theme, bundle }) => {
          const fixture = new PopupPlacementPage(page, theme, bundle);

          await fixture.goto(layout, 'cells');

          const open = await fixture.openAt(popup, 'open');

          expect(open.reads.direction.grid, 'the grid\'s direction').toBe(direction);
          expect(open.result.relation.block).toBe('below');
          expect(Math.abs(open.result.relation.blockGap), 'touching the cell').toBeLessThanOrEqual(LIST_ALIGNED);
          expect(open.result.relation.inline).toBe(startAligned);
          expect(Math.abs(open.result.relation.inlineGap), 'lined up with the cell').toBeLessThanOrEqual(LIST_ALIGNED);
          await fixture.close(popup);
        });
    }

    for (const popup of BESIDE) {
      test(`${label}: the ${popup} opens toward the grid's inline end`, async({ page, theme, bundle }) => {
        const fixture = new PopupPlacementPage(page, theme, bundle);

        await fixture.goto(layout, 'cells');

        const open = await fixture.openAt(popup, 'open');

        expect(open.reads.direction.grid, 'the grid\'s direction').toBe(direction);
        expect(open.result.relation.inline).toBe(towardEnd);
        expect(Math.abs(open.result.relation.inlineGap), 'touching its anchor').toBeLessThanOrEqual(BESIDE_GAP);
        await fixture.close(popup);
      });
    }
  }
});
