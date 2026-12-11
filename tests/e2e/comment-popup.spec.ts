import { test, expect, THEMES_TAG } from '../fixtures/test';
import { CommentPopupPage, type Box } from '../fixtures/pages/CommentPopupPage';

/**
 * A comment opens, read only, when the selection moves to its cell, and closes when the selection leaves or
 * on Escape; the page still gets the key. It opens at the cell's inline end, top-aligned, kept inside the grid,
 * like the error popup. When the cell is also invalid, the error popup stays at the cell and the comment sits
 * under it, a theme gap apart. On the grid's own scroll a comment the pointer opened closes, and one being
 * edited follows its cell until the cell leaves the view. A comment and an error popup the selection opened
 * follow their cell, hide while a header or a frozen column covers part of it, and show again, in their stack
 * order, once the cell is whole in the view and still selected.
 *
 * Fixture: (0, 0) holds an invalid value and a comment, (2, 1) and (3, 1) a comment only. With `frozen: 'on'`
 * the first column is frozen and (1, 2) holds an invalid value and a comment too.
 */
const ERROR_AND_COMMENT = [0, 0] as const;
const COMMENT_ONLY = [2, 1] as const;
const ERROR_AND_COMMENT_PAST_FROZEN = [1, 2] as const;
const HOVER_DELAY_MS = 250;
const PIXEL = 1;

/**
 * Asserts a box is present and returns it.
 */
function present(box: Box | null, what: string): Box {
  if (!box) {
    throw new Error(`The ${what} has no box.`);
  }

  return box;
}

test.describe('Comment popup', { tag: THEMES_TAG }, () => {
  let grid: CommentPopupPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    await page.clock.install();
    grid = new CommentPopupPage(page, theme, bundle);
    await grid.goto();
  });

  test.describe('keyboard focus', () => {
    test('opens the comment, read only, when the selection moves to its cell, and closes it when the selection leaves', async({ page }) => {
      await grid.selectCell(2, 0);
      await page.keyboard.press('ArrowRight');

      await expect(grid.comment()).toBeVisible();
      await expect(grid.commentField()).toHaveValue('A plain note.');
      await expect(grid.commentField()).not.toBeFocused();
      await expect(grid.cell(...COMMENT_ONLY)).toBeFocused();

      await page.keyboard.press('ArrowDown');

      await expect(grid.commentField()).toHaveValue('Another note.');
      await expect(grid.cell(3, 1)).toBeFocused();

      await page.keyboard.press('ArrowRight');

      await expect(grid.comment()).toBeHidden();
      await expect(grid.cell(3, 2)).toBeFocused();
    });

    test('the comment shortcut still opens the comment for editing', async({ page }) => {
      await grid.selectCell(...COMMENT_ONLY);
      await expect(grid.comment()).toBeVisible();

      await page.keyboard.press('Control+Alt+m');

      await expect(grid.commentField()).toBeFocused();
    });

    test('a comment the selection opened stays while the pointer moves over cells without a comment', async({ page }) => {
      await grid.selectCell(...COMMENT_ONLY);
      await expect(grid.comment()).toBeVisible();

      await grid.cell(3, 0).hover();
      await page.clock.runFor(HOVER_DELAY_MS * 2);

      await expect(grid.comment()).toBeVisible();
      await expect(grid.commentField()).toHaveValue('A plain note.');
    });

    test('opens the comment again, read only, once the cell editor on its cell closes', async({ page }) => {
      await grid.selectCell(...COMMENT_ONLY);
      await expect(grid.comment()).toBeVisible();

      await page.keyboard.press('F2');

      await expect(grid.comment()).toBeHidden();

      await page.keyboard.press('Escape');

      await expect(grid.comment()).toBeVisible();
      await expect(grid.commentField()).toHaveValue('A plain note.');
      await expect(grid.commentField()).not.toBeFocused();
      await expect(grid.cell(...COMMENT_ONLY)).toBeFocused();
    });

    test('opens the comment and the error popup again together once the cell editor on their cell closes', async({ page }) => {
      await grid.selectCell(...ERROR_AND_COMMENT);
      await expect(grid.comment()).toBeVisible();
      await expect(grid.errorPopup()).toBeVisible();

      await page.keyboard.press('F2');

      await expect(grid.comment()).toBeHidden();

      await page.keyboard.press('Escape');

      await expect(grid.errorPopup()).toBeVisible();
      await expect(grid.comment()).toBeVisible();
      await expect(grid.commentField()).toHaveValue('Check the quantity with the warehouse.');
    });
  });

  test.describe('Escape', () => {
    test('hides a comment the selection opened, and the page still gets the key', async({ page }) => {
      await grid.selectCell(...COMMENT_ONLY);
      await expect(grid.comment()).toBeVisible();

      await page.keyboard.press('Escape');

      await expect(grid.comment()).toBeHidden();
      expect((await grid.pageKeys()).at(-1)).toEqual({ key: 'Escape', defaultPrevented: false });

      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('ArrowUp');

      await expect(grid.comment()).toBeVisible();
    });

    test('hides a comment the pointer opened, and the page still gets the key', async({ page }) => {
      await grid.cell(...COMMENT_ONLY).hover();
      await page.clock.runFor(HOVER_DELAY_MS + 10);
      await expect(grid.comment()).toBeVisible();

      await page.keyboard.press('Escape');

      await expect(grid.comment()).toBeHidden();
      expect((await grid.pageKeys()).at(-1)).toEqual({ key: 'Escape', defaultPrevented: false });
    });

    test('hides the error popup and the comment of one cell together', async({ page }) => {
      await grid.selectCell(...ERROR_AND_COMMENT);
      await expect(grid.comment()).toBeVisible();
      await expect(grid.errorPopup()).toBeVisible();

      await page.keyboard.press('Escape');

      await expect(grid.comment()).toBeHidden();
      await expect(grid.errorPopup()).toBeHidden();
      expect((await grid.pageKeys()).at(-1)).toEqual({ key: 'Escape', defaultPrevented: false });
    });

    test('keeps the comment of the selected cell hidden once the pointer rested on the cell and moves away', async({ page }) => {
      await grid.cell(...COMMENT_ONLY).click();
      await page.clock.runFor(HOVER_DELAY_MS + 10);
      await expect(grid.comment()).toBeVisible();

      await page.keyboard.press('Escape');

      await expect(grid.comment()).toBeHidden();

      await grid.cell(3, 0).hover();
      await page.clock.runFor(HOVER_DELAY_MS * 2);

      await expect(grid.comment()).toBeHidden();

      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('ArrowUp');

      await expect(grid.comment()).toBeVisible();
    });

    test('keeps the error popup and the comment hidden together when the pointer comes back to their selected cell', async({ page }) => {
      await grid.cell(...ERROR_AND_COMMENT).click();
      await page.clock.runFor(HOVER_DELAY_MS + 10);
      await expect(grid.comment()).toBeVisible();
      await expect(grid.errorPopup()).toBeVisible();

      await page.keyboard.press('Escape');

      await expect(grid.comment()).toBeHidden();
      await expect(grid.errorPopup()).toBeHidden();

      await grid.cell(1, 3).hover();
      await page.clock.runFor(HOVER_DELAY_MS * 2);
      await grid.cell(...ERROR_AND_COMMENT).hover();
      await page.clock.runFor(HOVER_DELAY_MS * 2);

      await expect(grid.errorPopup()).toBeHidden();
      await expect(grid.comment()).toBeHidden();

      await grid.cell(1, 3).hover();
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('ArrowUp');

      await expect(grid.errorPopup()).toBeVisible();
      await expect(grid.comment()).toBeVisible();
    });
  });

  test.describe('a press outside the grid', () => {
    test('closes the comment the selection opened, with the selection', async({ page }) => {
      await grid.selectCell(...COMMENT_ONLY);
      await expect(grid.comment()).toBeVisible();

      await grid.outsideField().click();

      await expect(grid.comment()).toBeHidden();
      await page.clock.runFor(HOVER_DELAY_MS * 2);
      await expect(grid.comment()).toBeHidden();
    });

    test('keeps the comment the selection opened while outsideClickDeselects keeps the selection', async({ page }) => {
      await grid.goto({ outsideClickDeselects: 'off' });
      await grid.selectCell(...COMMENT_ONLY);
      await expect(grid.comment()).toBeVisible();

      await grid.outsideField().click();

      expect(await grid.comment().isVisible()).toBe(true);

      await page.clock.runFor(HOVER_DELAY_MS * 2);

      await expect(grid.comment()).toBeVisible();
      await expect(grid.commentField()).toHaveValue('A plain note.');

      await grid.selectCell(5, 3);

      await expect(grid.comment()).toBeHidden();
    });
  });

  test.describe('placement', () => {
    test('opens at the cell\'s inline end, top-aligned, inside the grid', async() => {
      await grid.selectCell(...COMMENT_ONLY);
      await expect(grid.comment()).toBeVisible();

      const { comment, cell, grid: root } = await grid.boxes(...COMMENT_ONLY);
      const commentBox = present(comment, 'comment');
      const cellBox = present(cell, 'cell');

      expect(Math.abs(commentBox.left - cellBox.right)).toBeLessThanOrEqual(PIXEL);
      expect(Math.abs(commentBox.top - cellBox.top)).toBeLessThanOrEqual(PIXEL);
      expect(commentBox.right).toBeLessThanOrEqual(root.right);
      expect(commentBox.bottom).toBeLessThanOrEqual(root.bottom);
    });

    test('caps a comment larger than the window to the window, and keeps its saved size', async({ page }) => {
      await grid.setCommentSize(...COMMENT_ONLY, 200, 2000);
      await grid.selectCell(...COMMENT_ONLY);
      await expect(grid.comment()).toBeVisible();

      const { comment } = await grid.boxes(...COMMENT_ONLY);
      const commentBox = present(comment, 'comment');
      const viewport = page.viewportSize()!;

      expect(commentBox.top).toBeGreaterThanOrEqual(0);
      expect(commentBox.bottom).toBeLessThanOrEqual(viewport.height);
      expect(await grid.savedCommentSize(...COMMENT_ONLY)).toEqual({ width: 200, height: 2000 });
    });

    test('a comment capped to the window draws its box 12px from each of its edges', async({ page }) => {
      await grid.setCommentSize(...COMMENT_ONLY, 200, 2000);
      await grid.selectCell(...COMMENT_ONLY);
      await expect(grid.comment()).toBeVisible();

      const { comment } = await grid.boxes(...COMMENT_ONLY);
      const box = present(comment, 'comment');
      const viewport = page.viewportSize()!;

      expect(Math.abs(box.top - 12)).toBeLessThanOrEqual(PIXEL);
      expect(Math.abs(box.bottom - (viewport.height - 12))).toBeLessThanOrEqual(PIXEL);
    });
  });

  test.describe('a cell with an error and a comment', () => {
    test('keeps the error popup at the cell and stacks the comment under it, a theme gap apart', async() => {
      await grid.selectCell(...ERROR_AND_COMMENT);
      await expect(grid.errorPopup()).toBeVisible();
      await expect(grid.comment()).toBeVisible();

      const gap = await grid.gapSize();

      await expect.poll(async() => {
        const { comment, error, cell } = await grid.boxes(...ERROR_AND_COMMENT);
        const commentBox = present(comment, 'comment');
        const errorBox = present(error, 'error popup');
        const cellBox = present(cell, 'cell');

        return {
          errorAtCell: Math.abs(errorBox.top - cellBox.top) <= PIXEL && Math.abs(errorBox.left - cellBox.right) <= PIXEL,
          commentUnderError: Math.abs(commentBox.top - (errorBox.bottom + gap)) <= PIXEL,
          sameStartEdge: Math.abs(commentBox.left - errorBox.left) <= PIXEL,
        };
      }).toEqual({ errorAtCell: true, commentUnderError: true, sameStartEdge: true });
    });

    test('opens and closes both with the selection', async({ page }) => {
      await grid.selectCell(1, 0);
      await page.keyboard.press('ArrowUp');

      await expect(grid.errorPopup()).toBeVisible();
      await expect(grid.comment()).toBeVisible();

      await page.keyboard.press('ArrowDown');

      await expect(grid.errorPopup()).toBeHidden();
      await expect(grid.comment()).toBeHidden();
    });

    test('opens both on hover, and the pointer moving from one popup to the other keeps both', async({ page }) => {
      await grid.cell(...ERROR_AND_COMMENT).hover();
      await page.clock.runFor(HOVER_DELAY_MS + 10);

      await expect(grid.errorPopup()).toBeVisible();
      await expect(grid.comment()).toBeVisible();

      await grid.errorPopup().hover();
      await page.clock.runFor(HOVER_DELAY_MS * 2);
      await grid.commentField().hover();
      await page.clock.runFor(HOVER_DELAY_MS * 2);

      await expect(grid.errorPopup()).toBeVisible();
      await expect(grid.comment()).toBeVisible();

      await grid.parkPointer();
      await page.clock.runFor(HOVER_DELAY_MS * 2);

      await expect(grid.errorPopup()).toBeHidden();
      await expect(grid.comment()).toBeHidden();
    });
  });

  test.describe('the grid\'s own scroll', () => {
    test('closes a comment the pointer opened', async({ page }) => {
      await grid.cell(...COMMENT_ONLY).hover();
      await page.clock.runFor(HOVER_DELAY_MS + 10);
      await expect(grid.comment()).toBeVisible();

      await grid.nudgeGridScroll(10);

      await expect(grid.comment()).toBeHidden();
    });

    test('a comment the selection opened follows its cell, and hides once the cell leaves the view', async() => {
      await grid.selectCell(...COMMENT_ONLY);
      await expect(grid.comment()).toBeVisible();

      await grid.nudgeGridScroll(10);

      await expect.poll(async() => {
        const { comment, cell } = await grid.boxes(...COMMENT_ONLY);

        return Math.abs(present(comment, 'comment').top - present(cell, 'cell').top) <= PIXEL;
      }).toBe(true);

      await grid.scrollGridPastRow(COMMENT_ONLY[0]);

      await expect(grid.comment()).toBeHidden();
    });

    test('a comment being edited follows its cell, and closes once the cell leaves the view', async({ page }) => {
      await grid.selectCell(...COMMENT_ONLY);
      await page.keyboard.press('Control+Alt+m');
      await expect(grid.commentField()).toBeFocused();

      await grid.nudgeGridScroll(10);

      await expect(grid.comment()).toBeVisible();
      await expect.poll(async() => {
        const { comment, cell } = await grid.boxes(...COMMENT_ONLY);

        return Math.abs(present(comment, 'comment').top - present(cell, 'cell').top) <= PIXEL;
      }).toBe(true);

      await grid.scrollGridPastRow(COMMENT_ONLY[0]);

      await expect(grid.comment()).toBeHidden();
    });
  });

  test.describe('a cell partly covered by a header or a frozen column', () => {
    /**
     * Asserts the error popup and the comment are both shown, the comment stacked under the error popup, and
     * returns their boxes.
     */
    async function expectStacked(row: number, col: number): Promise<{ error: Box, comment: Box }> {
      await expect(grid.errorPopup()).toBeVisible();
      await expect(grid.comment()).toBeVisible();

      let stacked: { error: Box, comment: Box } | null = null;

      await expect.poll(async() => {
        const { error, comment } = await grid.boxes(row, col);

        stacked = { error: present(error, 'error popup'), comment: present(comment, 'comment') };

        return stacked.comment.top > stacked.error.top;
      }).toBe(true);

      return stacked!;
    }

    /**
     * Asserts both popups are shown again in the boxes they had before the scroll.
     */
    async function expectRestored(row: number, col: number, before: { error: Box, comment: Box }): Promise<void> {
      await expect(grid.errorPopup()).toBeVisible();
      await expect(grid.comment()).toBeVisible();
      await expect.poll(async() => {
        const { error, comment } = await grid.boxes(row, col);

        return { error, comment };
      }).toEqual(before);
    }

    for (const direction of ['ltr', 'rtl'] as const) {
      test(`hides both popups while the column header covers part of the selected cell, and shows them again (${direction})`, async() => {
        await grid.goto({ direction });
        await grid.selectCell(...ERROR_AND_COMMENT);
        const before = await expectStacked(...ERROR_AND_COMMENT);

        await grid.nudgeGridScroll(10);

        await expect(grid.errorPopup()).toBeHidden();
        await expect(grid.comment()).toBeHidden();

        await grid.nudgeGridScroll(-10);

        await expectRestored(...ERROR_AND_COMMENT, before);
      });

      test(`hides both popups while a frozen column covers part of the selected cell, and shows them again (${direction})`, async() => {
        await grid.goto({ direction, frozen: 'on' });
        await grid.selectCell(...ERROR_AND_COMMENT_PAST_FROZEN);
        const before = await expectStacked(...ERROR_AND_COMMENT_PAST_FROZEN);

        await grid.nudgeGridScrollInline(200);

        await expect(grid.errorPopup()).toBeHidden();
        await expect(grid.comment()).toBeHidden();

        await grid.nudgeGridScrollInline(-200);

        await expectRestored(...ERROR_AND_COMMENT_PAST_FROZEN, before);
      });
    }

    for (const pointer of ['the selected cell', 'another cell'] as const) {
      test(`keeps both popups hidden on every small wheel step while the header covers the cell, with the pointer on ${pointer}`, async({ page }) => {
        const STEP = 4;
        const STEPS = 5;

        await grid.selectCell(...ERROR_AND_COMMENT);
        await expectStacked(...ERROR_AND_COMMENT);
        await (pointer === 'the selected cell' ? grid.cell(...ERROR_AND_COMMENT) : grid.cell(3, 0)).hover();

        const seen: Array<{ step: string, error: boolean, comment: boolean }> = [];
        const record = async(step: string): Promise<void> => {
          await page.clock.runFor(HOVER_DELAY_MS * 2);
          seen.push({ step, ...await grid.popupsShown() });
        };

        for (let i = 1; i <= STEPS; i++) {
          await grid.wheelGrid(STEP);
          await record(`down ${i * STEP}`);
        }

        for (let i = STEPS - 1; i >= 0; i--) {
          await grid.wheelGrid(-STEP);
          await record(`up ${i * STEP}`);
        }

        await record('rest 0');

        const hidden = { error: false, comment: false };
        const shown = { error: true, comment: true };

        expect(seen).toEqual([
          ...Array.from({ length: STEPS }, (_, i) => ({ step: `down ${(i + 1) * STEP}`, ...hidden })),
          ...Array.from({ length: STEPS - 1 }, (_, i) => ({ step: `up ${(STEPS - 1 - i) * STEP}`, ...hidden })),
          { step: 'up 0', ...shown },
          { step: 'rest 0', ...shown },
        ]);
      });
    }

    test('opens both popups hidden when the selection lands on a cell the header covers part of, and shows them once the cell is whole', async() => {
      await grid.selectCell(...COMMENT_ONLY);
      await expect(grid.comment()).toBeVisible();
      await grid.nudgeGridScroll(10);

      await grid.selectCellWithoutScroll(...ERROR_AND_COMMENT);

      await expect(grid.errorPopup()).toBeHidden();
      await expect(grid.comment()).toBeHidden();

      await grid.nudgeGridScroll(-10);

      await expectStacked(...ERROR_AND_COMMENT);
    });

    test('keeps both popups hidden after the scroll back once Escape hid them', async({ page }) => {
      await grid.selectCell(...ERROR_AND_COMMENT);
      await expectStacked(...ERROR_AND_COMMENT);

      await page.keyboard.press('Escape');
      await expect(grid.errorPopup()).toBeHidden();
      await expect(grid.comment()).toBeHidden();

      await grid.nudgeGridScroll(10);
      await grid.nudgeGridScroll(-10);

      await expect(grid.errorPopup()).toBeHidden();
      await expect(grid.comment()).toBeHidden();
    });

    test('keeps both popups hidden after the scroll back once the selection left the cell', async() => {
      await grid.selectCell(...ERROR_AND_COMMENT);
      await expectStacked(...ERROR_AND_COMMENT);

      await grid.nudgeGridScroll(10);
      await expect(grid.comment()).toBeHidden();

      await grid.selectCell(5, 3);
      await grid.nudgeGridScroll(-10);

      await expect(grid.errorPopup()).toBeHidden();
      await expect(grid.comment()).toBeHidden();
    });

    test('a comment the pointer opened still closes on the grid\'s own scroll, and stays closed after the scroll back', async({ page }) => {
      await grid.cell(...COMMENT_ONLY).hover();
      await page.clock.runFor(HOVER_DELAY_MS + 10);
      await expect(grid.comment()).toBeVisible();
      await grid.parkPointer();

      await grid.nudgeGridScroll(10);
      await expect(grid.comment()).toBeHidden();

      await grid.nudgeGridScroll(-10);
      await page.clock.runFor(HOVER_DELAY_MS * 2);

      await expect(grid.comment()).toBeHidden();
    });
  });
});
