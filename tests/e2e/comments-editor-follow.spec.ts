import { test, expect, THEMES_TAG } from '../fixtures/test';
import { CommentsEditorFollowPage } from '../fixtures/pages/CommentsEditorFollowPage';

/**
 * The comment editor is placed in page coordinates, so a window scroll carries it along with its cell.
 * A scroll of an element that contains the grid, and a window resize that moves the grid, moved the
 * cell and left the editor where it was (WCAG 1.4.10, 1.4.4: a zoom is a resize). The editor now
 * follows its cell through both, also out of the window and back, and never
 * writes the size a small window shrinks it to into the comment's saved size.
 *
 * Every assertion compares the editor with its cell, read in the same state, so it holds on every
 * theme and in both directions without pinning a side.
 */
for (const dir of ['ltr', 'rtl'] as const) {
  test.describe(`comment editor follows its cell (${dir})`, { tag: THEMES_TAG }, () => {
    let grid: CommentsEditorFollowPage;

    test.beforeEach(async({ page, theme, bundle }) => {
      await page.setViewportSize({ width: 1000, height: 600 });
      grid = new CommentsEditorFollowPage(page, theme, bundle);
      await grid.goto(dir);
    });

    test('follows the cell when a scrolling ancestor of the grid scrolls', async() => {
      await grid.showCommentAt(1, 1);

      const opened = await grid.editorOffsetFromCell(1, 1);
      const cellBefore = await grid.box(grid.cell(1, 1));

      await grid.scrollAncestorTo(40);

      // Precondition: the scroll moved the cell, or the test would pass without any follow.
      await expect.poll(async() => (await grid.box(grid.cell(1, 1))).top).toBe(cellBefore.top - 40);
      await expect.poll(() => grid.editorOffsetFromCell(1, 1)).toEqual(opened);
      await expect(grid.editor()).toBeVisible();
    });

    test('stays at the cell when an ancestor scroll takes the cell out of the window and back', async({ page }) => {
      // A shorter window, so the ancestor can scroll the cell above the window's top edge.
      await page.setViewportSize({ width: 1000, height: 340 });
      await grid.showCommentAt(1, 1);

      const opened = await grid.editorOffsetFromCell(1, 1);

      await grid.scrollAncestorTo(400);

      await expect.poll(async() => (await grid.box(grid.cell(1, 1))).top + (await grid.box(grid.cell(1, 1))).height)
        .toBeLessThan(0);
      await expect.poll(() => grid.editorOffsetFromCell(1, 1)).toEqual(opened);

      await grid.scrollAncestorTo(0);

      await expect(grid.editor()).toBeVisible();
      await expect.poll(() => grid.editorOffsetFromCell(1, 1)).toEqual(opened);
    });

    test('is placed again on a window resize that moves the cell', async({ page }) => {
      await grid.showCommentAt(1, 1);

      const opened = await grid.editorOffsetFromCell(1, 1);
      const cellBefore = await grid.box(grid.cell(1, 1));

      // The scrolling ancestor is centered, so a wider window moves it by half the difference.
      await page.setViewportSize({ width: 1300, height: 600 });

      await expect.poll(async() => (await grid.box(grid.cell(1, 1))).left).toBe(cellBefore.left + 150);
      await expect.poll(() => grid.editorOffsetFromCell(1, 1)).toEqual(opened);
    });

    test('keeps the saved size when a resize shrinks the editor to a small window', async({ page }) => {
      await grid.showCommentAt(2, 1);

      expect(await grid.savedCommentSize(2, 1)).toEqual({ width: 300, height: 200 });
      await expect.poll(async() => (await grid.box(grid.textarea())).width).toBe(300);

      // Narrower than the saved width, with the cell still in the window: the editor is shrunk on screen
      // to fit the window.
      await page.setViewportSize({ width: 260, height: 600 });
      await expect(grid.editor()).toBeVisible();
      await expect.poll(async() => (await grid.box(grid.textarea())).width).toBeLessThan(300);

      await page.setViewportSize({ width: 1000, height: 600 });
      await expect.poll(async() => (await grid.box(grid.textarea())).width).toBe(300);
      expect(await grid.savedCommentSize(2, 1)).toEqual({ width: 300, height: 200 });
    });

    test('stays put while its own text scrolls', async({ page }) => {
      await grid.showCommentAt(1, 1);

      const opened = await grid.box(grid.editor());

      await grid.textarea().focus();
      await page.keyboard.type('line\n'.repeat(30));
      // Precondition: the text scrolled inside the textarea, firing a `scroll` the editor must ignore.
      await expect.poll(() => grid.textarea().evaluate((textarea: HTMLTextAreaElement) => textarea.scrollTop))
        .toBeGreaterThan(0);

      expect(await grid.box(grid.editor())).toEqual(opened);
    });
  });
}
