import { test, expect, THEMES_TAG } from '../fixtures/test';
import { DropdownMenuPositionPage } from '../fixtures/pages/DropdownMenuPositionPage';

/**
 * The check mark of a checked column menu item ("Read only" on a read-only column) is drawn on the
 * item's own row, centered on it, at the item's inline end (the right in a left-to-right grid), on
 * the two layouts whose grid is left to right: an LTR page, and an RTL page with an LTR grid. Where
 * a submenu opens is `submenu-position.spec.ts`. The glyph's size and the item's padding come from
 * the theme, so the spec runs on every theme. The legacy spec measured the mark's wrapper, a box as
 * wide as the whole item, so it could not tell where the glyph was drawn; this one measures the glyph.
 */

const LAYOUTS = [
  { doc: 'ltr', layoutDirection: 'inherit' },
  { doc: 'rtl', layoutDirection: 'ltr' },
] as const;

test.describe('column menu: check mark placement (LTR grid)', { tag: THEMES_TAG }, () => {
  let grid: DropdownMenuPositionPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new DropdownMenuPositionPage(page, theme, bundle);
    await grid.goto();
  });

  for (const { doc, layoutDirection } of LAYOUTS) {
    test(`draws the "Read only" mark at the item's right end (page ${doc}, grid ${layoutDirection})`, async() => {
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
      expect(mark.left, boxes).toBeGreaterThan(itemMiddle);
      expect(mark.right, boxes).toBeLessThanOrEqual(item.right);
    });
  }
});
