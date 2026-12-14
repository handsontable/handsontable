import { test, expect, THEMES_TAG } from '../fixtures/test';
import { DropdownMenuPositionPage } from '../fixtures/pages/DropdownMenuPositionPage';

/**
 * The check mark of a checked column menu item ("Read only" on a read-only column) is drawn on the
 * item's own row, centered on it, at the item's inline end (the left in a right-to-left grid), on the
 * two layouts whose grid is right to left: an RTL page, and an LTR page with an RTL grid. The grid
 * fits the viewport, so the window does not scroll and the page needs no RTL document for the second
 * layout. Where a submenu opens is `submenu-position.spec.ts`. The glyph's size and the item's
 * padding come from the theme, so the spec runs on every theme. The legacy spec measured the mark's
 * wrapper, a box as wide as the whole item, so it could not tell where the glyph was drawn; this one
 * measures the glyph.
 */

const LAYOUTS = [
  { doc: 'rtl', layoutDirection: 'inherit' },
  { doc: 'ltr', layoutDirection: 'rtl' },
] as const;

test.describe('column menu: check mark placement (RTL grid)', { tag: THEMES_TAG }, () => {
  let grid: DropdownMenuPositionPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new DropdownMenuPositionPage(page, theme, bundle);
    await grid.goto();
  });

  for (const { doc, layoutDirection } of LAYOUTS) {
    test(`draws the "Read only" mark at the item's left end (page ${doc}, grid ${layoutDirection})`, async() => {
      await grid.setDocumentDirection(doc);
      await grid.buildGrid({
        layoutDirection,
        data: Array.from({ length: 10 }, () => Array.from({ length: 10 }, () => 'x')),
        dropdownMenu: true,
        colHeaders: true,
        readOnly: true,
      });

      const menu = await grid.openColumnMenu(0);

      expect((await menu.itemState('Read only')).checked).toBe(true);

      const { item, mark } = await menu.checkMarkBoxes('Read only');
      const boxes = JSON.stringify({ item, mark });
      const itemMiddle = item.left + (item.width / 2);

      expect(Math.abs((mark.top + mark.bottom) / 2 - (item.top + item.bottom) / 2), boxes).toBeLessThanOrEqual(1);
      expect(mark.right, boxes).toBeLessThan(itemMiddle);
      expect(mark.left, boxes).toBeGreaterThanOrEqual(item.left);
    });
  }
});
