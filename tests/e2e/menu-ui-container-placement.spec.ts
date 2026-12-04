import { test, expect, THEMES_TAG, BUNDLES_TAG } from '../fixtures/test';
import {
  MenuUiContainerPlacementPage,
  UI_CONTAINER_LAYOUTS,
  type TopBox,
} from '../fixtures/pages/MenuUiContainerPlacementPage';

/**
 * A grid in an iframe whose context menu and column menu render in a `uiContainer` of the top page.
 * Wherever the uiContainer sits (two frames up, past a bordered frame, in a moved `position: relative`
 * box, in a translated box that scrolls its content), each menu opens against its anchor.
 *
 * An inline edge of the menu meets the same edge of the anchor (the pointer, a point, or the icon in
 * the header's menu button) within `INLINE_TOLERANCE`, and the menu sits beside the anchor on the
 * block axis, at most `BLOCK_GAP` away and never over it. The column menu adds 3px below its icon and
 * the placement truncates a fraction, so its gap is up to 4px. A frame's 2px border missed by the
 * placement moves the menu by 2px on both axes, past the inline tolerance.
 */
const INLINE_TOLERANCE = 1;
const BLOCK_GAP = 4;

/**
 * Asserts that a menu opens against its anchor: aligned on the inline axis, beside it on the block one.
 *
 * @param {TopBox} menu The menu's box.
 * @param {TopBox} anchor The anchor's box.
 */
function expectMenuTouches(menu: TopBox, anchor: TopBox) {
  const inlineMiss = Math.min(Math.abs(menu.left - anchor.left), Math.abs(menu.right - anchor.right));
  const blockGap = Math.max(menu.top - anchor.bottom, anchor.top - menu.bottom);

  expect(inlineMiss, `menu ${JSON.stringify(menu)} against anchor ${JSON.stringify(anchor)}`)
    .toBeLessThanOrEqual(INLINE_TOLERANCE);
  expect(blockGap, `menu ${JSON.stringify(menu)} against anchor ${JSON.stringify(anchor)}`)
    .toBeGreaterThanOrEqual(0);
  expect(blockGap, `menu ${JSON.stringify(menu)} against anchor ${JSON.stringify(anchor)}`)
    .toBeLessThanOrEqual(BLOCK_GAP);
}

for (const layoutDirection of ['ltr', 'rtl'] as const) {
  test.describe(`menus in a uiContainer away from the grid's frame (${layoutDirection})`, { tag: [THEMES_TAG, BUNDLES_TAG] }, () => {
    for (const layout of UI_CONTAINER_LAYOUTS) {
      test.describe(`layout: ${layout}`, () => {
        let grid: MenuUiContainerPlacementPage;

        test.beforeEach(async({ page, theme, bundle }) => {
          grid = new MenuUiContainerPlacementPage(page, layout, theme, bundle);
          await grid.goto();
          await grid.buildGrid(layoutDirection);
        });

        test('the context menu opens at the pointer that pressed the cell', async() => {
          const point = await grid.openContextMenu(1, 1);
          const { menu, anchor: cell } = await grid.boxes('context', { cell: [1, 1] });

          expect(point.x).toBeGreaterThan(cell.left);
          expect(point.x).toBeLessThan(cell.right);
          expect(point.y).toBeGreaterThan(cell.top);
          expect(point.y).toBeLessThan(cell.bottom);
          expect(await grid.menu('context').itemLabels()).toEqual(['Insert row above', 'Insert row below', 'Remove row']);
          expectMenuTouches(menu, { left: point.x, right: point.x, top: point.y, bottom: point.y });
        });

        test('the column menu opens against the button in the header', async() => {
          await grid.openColumnMenu(1);

          const { menu, anchor } = await grid.boxes('dropdown', { headerButton: 1 });

          expect(await grid.menu('dropdown').itemLabels())
            .toEqual(['Insert column left', 'Insert column right', 'Remove column']);
          expectMenuTouches(menu, anchor);
        });

        if (layout === 'transformed') {
          test('the context menu stays at its pointer when the box that holds the frame scrolls', async() => {
            const point = await grid.openContextMenu(1, 1);
            const before = await grid.boxes('context', { cell: [1, 1] });

            await grid.scrollBox(40);

            const { menu, anchor: cell } = await grid.boxes('context', { cell: [1, 1] });
            const moved = cell.top - before.anchor.top;

            expect(moved).toBeCloseTo(-40, 0);
            expectMenuTouches(menu, { left: point.x, right: point.x, top: point.y + moved, bottom: point.y + moved });
          });

          test('the column menu stays at its button when the box that holds the frame scrolls', async() => {
            await grid.openColumnMenu(1);
            await grid.scrollBox(40);

            const { menu, anchor } = await grid.boxes('dropdown', { headerButton: 1 });

            expectMenuTouches(menu, anchor);
          });
        }
      });
    }
  });
}
