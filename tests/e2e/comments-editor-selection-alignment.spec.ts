import { test, expect, THEMES_TAG } from '../fixtures/test';
import { CommentsMergedEditorSizePage } from '../fixtures/pages/CommentsMergedEditorSizePage';

/**
 * The comment editor opens next to the cell it belongs to, top aligned with the cell's own box, as the error
 * popup does: it does not reach up to a selection border drawn around the cell. Where it opens beside the cell
 * is pinned by `comment-popup.spec.ts`.
 */
test.describe('Comment editor - alignment with its cell', { tag: THEMES_TAG }, () => {
  let grid: CommentsMergedEditorSizePage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new CommentsMergedEditorSizePage(page, theme, bundle);
    await grid.goto();
  });

  test('keeps the editor on the top edge of its selected cell in the row under the column headers, where the border sits on the cell', async() => {
    // The border of such a cell is drawn on the cell's own top edge, so there is nothing to reach.
    await expect.poll(async() => {
      const { editor, border } = await grid.selectionAlignment(0, 3);

      return Math.abs(editor.top - border.top);
    }).toBeLessThan(0.5);
  });

  test('keeps the editor on the top edge of its cell when nothing is selected', async() => {
    // A comment opened by a hover has no selection border to reach.
    await grid.showEditorWithoutSelection(4, 4);

    await expect.poll(async() => {
      const { editor, cell } = await grid.verticalExtents(4, 4);

      return Math.abs(editor.top - cell.top);
    }).toBeLessThan(0.5);
  });

  test('keeps the editor on the top edge of its cell when the selection border belongs to another cell', async() => {
    await grid.selectCellAndShowEditorAt({ row: 4, col: 3 }, { row: 4, col: 4 });

    await expect.poll(async() => {
      const { editor, cell } = await grid.verticalExtents(4, 4);

      return Math.abs(editor.top - cell.top);
    }).toBeLessThan(0.5);
  });

  test('keeps the editor on the top edge of the cell it is anchored to in a hidden column', async() => {
    // The editor of a comment in a hidden column sits on the cell before it, which is the selected one,
    // but the border drawn there does not belong to the comment.
    await grid.selectCellAndShowEditorAt({ row: 6, col: 5 }, { row: 6, col: 6 });

    await expect.poll(async() => {
      const { editor, cell } = await grid.verticalExtents(6, 5);

      return Math.abs(editor.top - cell.top);
    }).toBeLessThan(0.5);
  });

});
