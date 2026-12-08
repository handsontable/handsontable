import { test, expect, THEMES_TAG } from '../fixtures/test';
import { PopupViewportPage } from '../fixtures/pages/PopupViewportPage';

/**
 * Content inserted above the grid moves the grid, and with it the anchor of every popup around it: the
 * window does not scroll and nothing resizes, so no `scroll` or `resize` event says it happened. Each popup
 * has to find out by itself, and move by the distance its anchor moved.
 *
 * Every case opens a popup, puts a block above the grid and waits until the popup has moved down by exactly
 * the block's height.
 */
test.use({ viewport: { width: 1280, height: 720 } });

const BLOCK_HEIGHT = 100;

test.describe('popups follow an anchor that a reflow moved', { tag: THEMES_TAG }, () => {
  for (const dir of ['ltr', 'rtl'] as const) {
    test.describe(`${dir} page`, () => {
      let grid: PopupViewportPage;

      test.beforeEach(async({ page, theme, bundle }) => {
        grid = new PopupViewportPage(page, theme, bundle);

        await grid.goto({ dir, layout: 'plain', x: 200 });
      });

      test('the comment editor moves with its cell', async() => {
        const before = await grid.showComment(2, 1);

        await grid.insertBlockAbove(BLOCK_HEIGHT);
        await grid.expectMovedDown(() => grid.commentBox(), before.top, BLOCK_HEIGHT);
      });

      test('an autocomplete list moves with its cell', async() => {
        const before = await grid.openEditorList(2, 4);

        await grid.insertBlockAbove(BLOCK_HEIGHT);
        await grid.expectMovedDown(() => grid.editorListBox(), before.top, BLOCK_HEIGHT);
      });

      test('a multi-select list moves with its cell', async() => {
        const before = await grid.openMultiSelectList(2, 2);

        await grid.insertBlockAbove(BLOCK_HEIGHT);
        await grid.expectMovedDown(() => grid.multiSelectListBox(), before.top, BLOCK_HEIGHT);
      });

      test('the context menu moves with the cell it opened on', async() => {
        const before = await grid.openContextMenuOnCell(2, 1);

        await grid.insertBlockAbove(BLOCK_HEIGHT);
        await grid.expectMovedDown(() => grid.contextMenuBox(), before.top, BLOCK_HEIGHT);
      });

      test('the column menu moves with its header button', async() => {
        const before = await grid.openColumnMenu(1);

        await grid.insertBlockAbove(BLOCK_HEIGHT);
        await grid.expectMovedDown(() => grid.columnMenuBox(), before.top, BLOCK_HEIGHT);
      });
    });
  }

  test('the context menu closes when the grid it belongs to is removed', async({ page, theme, bundle }) => {
    const grid = new PopupViewportPage(page, theme, bundle);

    await grid.goto({ dir: 'ltr', layout: 'plain', x: 200 });
    await grid.openContextMenuOnCell(2, 1);
    await grid.removeGridBox();

    await expect.poll(() => grid.contextMenuBox()).toBeNull();
  });
});
