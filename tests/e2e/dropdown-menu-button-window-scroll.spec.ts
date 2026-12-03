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
      test(`opens the menu on the first press, without moving the page, when the inline-${edge} edge cuts the header`, async() => {
        await expectFirstPressOpensMenu(grid, edge);
      });

      // NestedHeaders selects the column in its own `afterOnCellMouseDown`, later in the press than
      // the grid's own selection.
      test(`opens the menu on the first press, without moving the page, when the inline-${edge} edge cuts a header under a nested group`, async({
        page, theme, bundle,
      }) => {
        const nestedGrid = new DropdownMenuButtonWindowScrollPage(page, theme, bundle, dir, 'nested');

        await nestedGrid.goto();
        await expectFirstPressOpensMenu(nestedGrid, edge);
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

    test('lets a later keyboard selection scroll the window after a listener stopped a press on the button', async({
      page,
    }) => {
      // A `beforeOnCellMouseDown` listener that stops the press skips the rest of the grid's handling,
      // so only the release can tell the plugin that the press is over.
      await grid.selectCell(0, 0);
      await grid.stopNextPress();

      await grid.pressAt(await grid.buttonCenter(0), await grid.headerLabelPoint(1));

      expect(await grid.isMenuOpen()).toBe(false);
      expect(await grid.highlightedColumn()).toBe(0);

      const lastColumn = await grid.lastColumn();

      await page.keyboard.press(dir === 'rtl' ? 'ControlOrMeta+ArrowLeft' : 'ControlOrMeta+ArrowRight');

      await expect.poll(() => grid.highlightedColumn()).toBe(lastColumn);
      await expect.poll(() => grid.isHighlightInViewport()).toBe(true);
    });
  });
}

/**
 * Cuts column 3's header at the given edge, presses its menu button once, and checks that the menu
 * opened, that the page did not move, and that the press selected the column. The page check is the one
 * that fails on its own where the button is wide enough to stay under the pointer after a small move.
 *
 * @param {DropdownMenuButtonWindowScrollPage} grid The page object of the opened fixture.
 * @param {'start' | 'end'} edge The viewport edge that cuts the header.
 */
async function expectFirstPressOpensMenu(
  grid: DropdownMenuButtonWindowScrollPage,
  edge: 'start' | 'end',
): Promise<void> {
  const cut = await grid.cutHeaderAt(3, edge);

  expect(cut.hiddenWidth).toBeGreaterThan(0);
  expect(cut.buttonIsHit).toBe(true);

  const scrollBefore = await grid.windowScroll();

  await grid.pressAt(cut.center);

  await expect.poll(() => grid.isMenuOpen()).toBe(true);
  expect(await grid.windowScroll()).toEqual(scrollBefore);
  // The press still selects the column it opened the menu for.
  expect(await grid.selectedColumns()).toEqual([3, 3]);
}
