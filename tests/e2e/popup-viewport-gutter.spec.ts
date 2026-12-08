import { test, expect, THEMES_TAG } from '../fixtures/test';
import { PopupViewportPage, type ViewportBox } from '../fixtures/pages/PopupViewportPage';

/**
 * A popup measures its room against one viewport box: the box a `position: fixed` element is laid out in,
 * which a reserved scrollbar gutter (`scrollbar-gutter: stable both-edges`) or a forced vertical
 * scrollbar narrows. Before, each popup read `scrollX`, `innerWidth` or `clientWidth` on its own, so a
 * reserved gutter left the comment editor 15px off its cell, let the context menu open into the gutter,
 * let a window-scrolled RTL list overhang it, and let the comment editor run under a scrollbar of a page
 * too short to scroll.
 *
 * Playwright's headless Chromium starts with `--hide-scrollbars`, which makes every scrollbar 0px wide. This
 * file drops the flag, and each test first asserts that a scrollbar is drawn, so it cannot pass on a
 * launch that hides it. The same layouts under the default launch are in
 * `popup-viewport-gutter-hidden-scrollbars.spec.ts`.
 */
test.use({
  viewport: { width: 1000, height: 700 },
  launchOptions: {
    ignoreDefaultArgs: ['--hide-scrollbars'],
  },
});

const TOLERANCE = 2;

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

test.describe('popups and a reserved scrollbar gutter', { tag: THEMES_TAG }, () => {
  for (const dir of ['ltr', 'rtl'] as const) {
    test.describe(`${dir} page`, () => {
      let grid: PopupViewportPage;

      test.beforeEach(async({ page, theme, bundle }) => {
        grid = new PopupViewportPage(page, theme, bundle);
      });

      test('the gutter leaves the viewport box narrower than the window', async() => {
        await grid.goto({ dir, layout: 'gutter', x: 200 });
        await grid.expectScrollbarDrawn();

        const reads = await grid.viewportReads();

        expect(reads.fixedLeft).toBeGreaterThan(0);
        expect(reads.fixedRight).toBeLessThan(reads.innerWidth);
      });

      test('the comment editor sits at its cell as it does without the gutter', async() => {
        await grid.goto({ dir, layout: 'plain', x: 200 });
        await grid.expectScrollbarDrawn();

        const plainOffset = offsetFromCell(await grid.showComment(2, 1), await grid.cellBox(2, 1));

        await grid.goto({ dir, layout: 'gutter', x: 200 });
        await grid.expectScrollbarDrawn();

        expect((await grid.viewportReads()).fixedLeft).toBeGreaterThan(0);

        const gutterOffset = offsetFromCell(await grid.showComment(2, 1), await grid.cellBox(2, 1));

        expect(Math.abs(gutterOffset.left - plainOffset.left)).toBeLessThanOrEqual(TOLERANCE);
        expect(Math.abs(gutterOffset.right - plainOffset.right)).toBeLessThanOrEqual(TOLERANCE);
      });

      test('the context menu opens inside the box, not in the gutter', async() => {
        await grid.goto({ dir, layout: 'gutter', x: 200 });
        await grid.expectScrollbarDrawn();

        const reads = await grid.viewportReads();

        expect(reads.fixedLeft).toBeGreaterThan(0);

        // Learn the menu's width first: in RTL it opens to the left of the point and needs that much room. With
        // room on the preferred side the menu's edge is at the point: its left edge in LTR, its right edge in RTL.
        const open = await grid.openContextMenuAt(600, 100);
        const width = open.right - open.left;

        expect(dir === 'rtl' ? open.right : open.left).toBeCloseTo(600, 0);

        await grid.closeContextMenu();

        // A point just inside the room the preferred side needs: the menu starts a few pixels from the
        // window's left edge, which the gutter covers.
        const pointX = dir === 'rtl' ? Math.ceil(width) + 5 : 5;
        const menu = await grid.openContextMenuAt(pointX, 100);

        expect(menu.left).toBeGreaterThanOrEqual(reads.fixedLeft - 0.5);
        expect(menu.right).toBeLessThanOrEqual(reads.fixedRight + 0.5);
      });
    });
  }

  for (const dir of ['ltr', 'rtl'] as const) {
    for (const plugin of ['contextMenu', 'dropdownMenu'] as const) {
      test(`${plugin}.open(event) opens at the point of the event, not a gutter's width past it (${dir})`, async({ page, theme, bundle }) => {
        const grid = new PopupViewportPage(page, theme, bundle);

        await grid.goto({ dir, layout: 'gutter', x: 200 });
        await grid.expectScrollbarDrawn();

        expect((await grid.viewportReads()).fixedLeft).toBeGreaterThan(0);

        // A point with room on the preferred side, so nothing is clamped and the menu's edge sits at the point.
        const menu = await grid.openMenuWithEvent(plugin, 600, 100);

        expect(dir === 'rtl' ? menu.right : menu.left).toBeCloseTo(600, 0);
      });
    }
  }

  for (const dir of ['ltr', 'rtl'] as const) {
    test.describe(`${dir} page, content inserted above the grid`, () => {
      const INSERTED = 120;
      // Frames the observer needs to arm and settle before the block goes in. An observer whose root is
      // mis-measured by the gutter re-arms on each frame for dozens of frames, and a block inserted during
      // that time is still found.
      const SETTLE_FRAMES = 60;
      let grid: PopupViewportPage;

      test.beforeEach(async({ page, theme, bundle }) => {
        grid = new PopupViewportPage(page, theme, bundle);

        // A reserved gutter on both edges and scrollbars that are drawn: the observer's root is the
        // document's viewport, which then spans less than 0 to `clientWidth`.
        await grid.goto({ dir, layout: 'gutter', x: 200 });
        await grid.expectScrollbarDrawn();

        expect((await grid.viewportReads()).fixedLeft).toBeGreaterThan(0);
      });

      test('the comment editor follows its cell', async() => {
        const before = await grid.showComment(2, 1);

        await grid.waitFrames(SETTLE_FRAMES);
        await grid.insertBlockAbove(INSERTED);
        await grid.expectMovedDown(() => grid.commentBox(), before.top, INSERTED);
      });

      test('the context menu follows the cell it opened on', async() => {
        const before = await grid.openContextMenuOnCell(2, 1);

        await grid.waitFrames(SETTLE_FRAMES);
        await grid.insertBlockAbove(INSERTED);
        await grid.expectMovedDown(() => grid.contextMenuBox(), before.top, INSERTED);
      });
    });
  }

  test.describe('a transformed root element, the window scrolled horizontally', () => {
    // The root element is the containing block of the absolutely positioned comment editor, and its box
    // moves with the window's scroll, so the page's origin is not the box's left edge less the scroll.
    for (const scrollX of [0, 50, 120]) {
      test(`the comment editor sits at its cell at scrollX ${scrollX}`, async({ page, theme, bundle }) => {
        const grid = new PopupViewportPage(page, theme, bundle);

        await grid.goto({ dir: 'ltr', layout: 'plain', x: 200 });
        await grid.expectScrollbarDrawn();
        await grid.widenPage(null);
        await grid.scrollWindowToX(scrollX);

        const plain = offsetFromCell(await grid.showComment(2, 1), await grid.cellBox(2, 1));

        await grid.goto({ dir: 'ltr', layout: 'plain', x: 200 });
        await grid.expectScrollbarDrawn();
        await grid.widenPage('translateX(20px)');
        await grid.scrollWindowToX(scrollX);

        const transformed = offsetFromCell(await grid.showComment(2, 1), await grid.cellBox(2, 1));

        expect(Math.abs(transformed.left - plain.left)).toBeLessThanOrEqual(TOLERANCE);
        expect(Math.abs(transformed.right - plain.right)).toBeLessThanOrEqual(TOLERANCE);
      });
    }
  });

  test.describe('a transformed root element, menus on a page the window scrolled horizontally', () => {
    // The menu's container is absolute too, so its origin is read from the same page origin as the comment
    // editor's: counting the window's scroll twice puts the menu a scroll's width away from the pointer.
    for (const scrollX of [0, 50, 120]) {
      test(`the context menu opens at the pointer at scrollX ${scrollX}`, async({ page, theme, bundle }) => {
        const grid = new PopupViewportPage(page, theme, bundle);

        await grid.goto({ dir: 'ltr', layout: 'plain', x: 200 });
        await grid.expectScrollbarDrawn();
        await grid.widenPage(null);
        await grid.scrollWindowToX(scrollX);

        const plain = offsetFromCell(await grid.openContextMenuOnCell(2, 1), await grid.cellBox(2, 1));

        await grid.goto({ dir: 'ltr', layout: 'plain', x: 200 });
        await grid.expectScrollbarDrawn();
        await grid.widenPage('translateX(20px)');
        await grid.scrollWindowToX(scrollX);

        const transformed = offsetFromCell(await grid.openContextMenuOnCell(2, 1), await grid.cellBox(2, 1));

        expect(Math.abs(transformed.left - plain.left)).toBeLessThanOrEqual(TOLERANCE);
        expect(Math.abs(transformed.right - plain.right)).toBeLessThanOrEqual(TOLERANCE);
      });

      test(`the column menu opens at its header at scrollX ${scrollX}`, async({ page, theme, bundle }) => {
        const grid = new PopupViewportPage(page, theme, bundle);

        await grid.goto({ dir: 'ltr', layout: 'plain', x: 200 });
        await grid.expectScrollbarDrawn();
        await grid.widenPage(null);
        await grid.scrollWindowToX(scrollX);

        const plain = offsetFromCell(await grid.openColumnMenu(1), await grid.cellBox(0, 1));

        await grid.goto({ dir: 'ltr', layout: 'plain', x: 200 });
        await grid.expectScrollbarDrawn();
        await grid.widenPage('translateX(20px)');
        await grid.scrollWindowToX(scrollX);

        const transformed = offsetFromCell(await grid.openColumnMenu(1), await grid.cellBox(0, 1));

        expect(Math.abs(transformed.left - plain.left)).toBeLessThanOrEqual(TOLERANCE);
        expect(Math.abs(transformed.right - plain.right)).toBeLessThanOrEqual(TOLERANCE);
      });
    }
  });

  test.describe('rtl page, grid scrolled by the window', () => {
    test('an autocomplete list does not overhang the gutter', async({ page, theme, bundle }) => {
      const grid = new PopupViewportPage(page, theme, bundle);

      // Page x 0 is where the gutter ends, so the leftmost column sits at the viewport box's left edge.
      await grid.goto({ dir: 'rtl', layout: 'gutter', scroll: 'window', x: 0 });
      await grid.expectScrollbarDrawn();

      const reads = await grid.viewportReads();

      expect(reads.fixedLeft).toBeGreaterThan(0);
      expect((await grid.cellBox(2, 4)).left).toBeCloseTo(reads.fixedLeft, 0);

      const list = await grid.openEditorList(2, 4);

      expect(list.left).toBeGreaterThanOrEqual(reads.fixedLeft - 0.5);
      expect(list.right).toBeLessThanOrEqual(reads.fixedRight + 0.5);
    });
  });

  for (const dir of ['ltr', 'rtl'] as const) {
    test(`the comment editor stays out of the scrollbar of a short page (${dir})`, async({ page, theme, bundle }) => {
      const grid = new PopupViewportPage(page, theme, bundle);

      // The page is too short to scroll, and a vertical scrollbar is forced: `body.scrollHeight` says there
      // is none. The cell's inline end is 5px past the room before the scrollbar's edge.
      await grid.goto({ dir, layout: 'forced', scroll: 'window', x: 255 });
      await grid.expectScrollbarDrawn();

      const reads = await grid.viewportReads();
      const editor = await grid.showComment(2, 4);

      expect(editor.right).toBeLessThanOrEqual(reads.fixedRight + 0.5);
      expect(editor.left).toBeGreaterThanOrEqual(reads.fixedLeft - 0.5);
    });
  }
});
