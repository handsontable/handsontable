import { test, expect, THEMES_TAG, CROSS_BROWSER_TAG } from '../fixtures/test';
import { DropdownMenuButtonWindowScrollPage } from '../fixtures/pages/DropdownMenuButtonWindowScrollPage';

/**
 * The column menu button on a header the window cuts.
 *
 * A press on the button selects the column. The selection's scroll used to move the WINDOW to the
 * cut header before the press ended: the grid's own horizontal scroll was blocked for a button press,
 * but the window step of the scroll runs outside that hook. The button then moved out from under the
 * pointer, the release and the click landed beside it, and the menu did not open. A second click did.
 *
 * Each case presses with the real pointer at the button's centre, and first checks that the button is
 * the element under that point, so a case cannot pass by pressing something else.
 */
for (const dir of ['ltr', 'rtl'] as const) {
  test.describe(`Column menu button on a header the window cuts (${dir})`, {
    tag: [THEMES_TAG, CROSS_BROWSER_TAG],
  }, () => {
    let grid: DropdownMenuButtonWindowScrollPage;

    test.beforeEach(async({ page, theme, bundle }) => {
      grid = new DropdownMenuButtonWindowScrollPage(page, theme, bundle, dir);
      await grid.goto();
    });

    for (const edge of ['start', 'end'] as const) {
      test(`opens the menu on the first press when the inline-${edge} edge cuts the header`, async() => {
        const cut = await grid.cutHeaderAt(3, edge);

        expect(cut.hiddenWidth).toBeGreaterThan(0);
        expect(cut.buttonIsHit).toBe(true);

        const scrollBefore = await grid.windowScroll();

        await grid.pressAt(cut.center);

        await expect.poll(() => grid.isMenuOpen()).toBe(true);
        expect(await grid.windowScroll()).toEqual(scrollBefore);
        // The press still selects the column it opened the menu for.
        expect(await grid.selectedColumns()).toEqual([3, 3]);
      });
    }

    test('still opens the menu on the first press when the header is fully visible', async() => {
      const center = await grid.buttonCenter(0);
      const scrollBefore = await grid.windowScroll();

      await grid.pressAt(center);

      await expect.poll(() => grid.isMenuOpen()).toBe(true);
      expect(await grid.windowScroll()).toEqual(scrollBefore);
    });

    test('lets a later keyboard selection scroll the window after a press released off the button', async({
      page,
    }) => {
      // The press that does not end on the button opens nothing, and must not leave the grid believing
      // a button press is still running: that belief blocks the scroll of every later selection.
      const start = await grid.buttonCenter(0);
      const elsewhere = await grid.headerLabelPoint(1);

      await grid.pressAt(start, elsewhere);

      expect(await grid.isMenuOpen()).toBe(false);

      const lastColumn = await grid.lastColumn();

      // Toward the inline end: ArrowLeft in a right-to-left grid.
      await page.keyboard.press(dir === 'rtl' ? 'ControlOrMeta+ArrowLeft' : 'ControlOrMeta+ArrowRight');

      await expect.poll(() => grid.highlightedColumn()).toBe(lastColumn);
      await expect.poll(() => grid.isHighlightInViewport()).toBe(true);
    });

    test('scrolls the window when a drag that starts on the button reaches a header cut at the inline-end edge', async() => {
      // Only the press itself keeps the page still. A drag from the button over the column headers
      // extends the selection, and that selection scrolls the window to the header it reaches.
      const start = await grid.buttonCenter(0);
      const cutColumn = await grid.firstColumnCutAtInlineEnd();
      const target = await grid.headerLabelPoint(cutColumn);
      const scrollBefore = await grid.windowScroll();

      await grid.pressAt(start, target);

      await expect.poll(async() => (await grid.windowScroll()).x).not.toBe(scrollBefore.x);
      expect(await grid.selectedColumns()).toEqual([0, cutColumn]);
      expect(await grid.isMenuOpen()).toBe(false);
    });
  });
}
