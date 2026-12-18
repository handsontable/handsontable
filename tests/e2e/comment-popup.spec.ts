import { type Page } from '@playwright/test';
import { test, expect, THEMES_TAG } from '../fixtures/test';
import { CommentPopupPage, type Box } from '../fixtures/pages/CommentPopupPage';

/**
 * A comment opens, read only, at once when a key moves the selection to its cell, and closes when the selection
 * leaves or on Escape; the page still gets the key. A click opens it after the hover delay, and an API selection
 * opens nothing. It opens at the cell's inline end, top-aligned, kept inside the grid,
 * like the error popup. When the cell is also invalid, the error popup stays at the cell and the comment sits
 * under it, a theme gap apart. On the grid's own scroll a comment the pointer opened closes, and one the
 * selection opened, or one being edited, follows its cell until the cell leaves the view. While a header or a
 * frozen row or column covers part of the cell, the popups slide under it with the cell: they are cut at the
 * band's edge, and the cut part does not catch the pointer.
 *
 * Fixture: (0, 0) holds an invalid value and a comment, (2, 1) and (3, 1) a comment only. With `frozen: 'on'`
 * the first row and the first column are frozen and (1, 2) holds an invalid value and a comment too.
 */
const ERROR_AND_COMMENT = [0, 0] as const;
const COMMENT_ONLY = [2, 1] as const;
const ERROR_AND_COMMENT_PAST_FROZEN = [1, 2] as const;
const STEP = 4;
const STEPS = 5;
const HOVER_DELAY_MS = 250;
const PIXEL = 1;

/**
 * Stops the page clock, so only `runFor()` moves it: an installed clock runs at real speed, and a loaded runner
 * then passes a delay the test checks has not passed yet.
 */
async function pauseClock(page: Page) {
  await page.clock.pauseAt(await page.evaluate(() => Date.now()) + 1000);
}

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

    test('keeps a comment the pointer opened when the API selects another cell, as before', async({ page }) => {
      await grid.cell(...COMMENT_ONLY).hover();
      await page.clock.runFor(300);
      await expect(grid.comment()).toBeVisible();

      await grid.selectCell(0, 3);
      await page.clock.runFor(1000);

      await expect(grid.comment()).toBeVisible();
      await expect(grid.commentField()).toHaveValue('A plain note.');
    });

    test('the comment shortcut still opens the comment for editing', async({ page }) => {
      await grid.selectCellWithKey(...COMMENT_ONLY);
      await expect(grid.comment()).toBeVisible();

      await page.keyboard.press('Control+Alt+m');

      await expect(grid.commentField()).toBeFocused();
    });

    test('a comment the selection opened stays while the pointer moves over cells without a comment', async({ page }) => {
      await grid.selectCellWithKey(...COMMENT_ONLY);
      await expect(grid.comment()).toBeVisible();

      await grid.cell(3, 0).hover();
      await page.clock.runFor(HOVER_DELAY_MS * 2);

      await expect(grid.comment()).toBeVisible();
      await expect(grid.commentField()).toHaveValue('A plain note.');
    });

    test('opens the comment again, read only, once the cell editor on its cell closes', async({ page }) => {
      await grid.selectCellWithKey(...COMMENT_ONLY);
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
      await grid.selectCellWithKey(...ERROR_AND_COMMENT);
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

  test.describe('the cell\'s accessible description', () => {
    test('names the comment of the cell the selection opened it on, and drops it when the selection leaves', async({ page }) => {
      await grid.selectCell(2, 0);
      await page.keyboard.press('ArrowRight');

      await expect(grid.comment()).toBeVisible();
      await expect(grid.cell(...COMMENT_ONLY)).toHaveAccessibleDescription(/Comment\. A plain note\.$/);

      await page.keyboard.press('ArrowDown');

      await expect(grid.cell(3, 1)).toHaveAccessibleDescription(/Comment\. Another note\.$/);
      await expect(grid.cell(...COMMENT_ONLY)).not.toHaveAccessibleDescription(/A plain note/);

      await page.keyboard.press('ArrowRight');

      await expect(grid.comment()).toBeHidden();
      await expect(grid.cell(3, 1)).not.toHaveAccessibleDescription(/Another note/);
    });

    test('names the error first and the comment after it on a cell with both', async({ page }) => {
      await grid.selectCellWithKey(...ERROR_AND_COMMENT);

      await expect(grid.errorPopup()).toBeVisible();
      await expect(grid.comment()).toBeVisible();
      await expect(grid.cell(...ERROR_AND_COMMENT)).toHaveAccessibleDescription(
        /Qty must be 1 to 100 Comment\. Check the quantity with the warehouse\.$/);

      await page.keyboard.press('ArrowDown');

      await expect(grid.comment()).toBeHidden();
      await expect(grid.cell(...ERROR_AND_COMMENT)).not.toHaveAccessibleDescription(/Check the quantity/);
    });
  });

  test.describe('what opens the comment', () => {
    test('a key opens the comment at once, and an API selection of a cell with a comment opens nothing', async({ page }) => {
      await pauseClock(page);
      await grid.selectCell(...COMMENT_ONLY);
      await expect(grid.cell(...COMMENT_ONLY)).toBeFocused();
      await page.clock.runFor(HOVER_DELAY_MS * 2);

      await expect(grid.comment()).toBeHidden();

      await page.keyboard.press('ArrowDown');

      await expect(grid.comment()).toBeVisible();
      await expect(grid.commentField()).toHaveValue('Another note.');
      await expect(grid.commentField()).not.toBeFocused();
    });

    test('a click opens nothing at once, opens the comment after the hover delay, and the pointer leaving closes it', async({ page }) => {
      await pauseClock(page);
      await grid.cell(...COMMENT_ONLY).click();
      await expect(grid.cell(...COMMENT_ONLY)).toBeFocused();

      await expect(grid.comment()).toBeHidden();

      await page.clock.runFor(HOVER_DELAY_MS + 10);

      await expect(grid.comment()).toBeVisible();
      await expect(grid.commentField()).toHaveValue('A plain note.');

      await grid.parkPointer();
      await page.clock.runFor(HOVER_DELAY_MS * 2);

      await expect(grid.comment()).toBeHidden();
      await expect(grid.cell(...COMMENT_ONLY)).toBeFocused();
    });

    test('an API move closes a comment a key opened, and opens none at the new cell', async({ page }) => {
      await grid.selectCellWithKey(...COMMENT_ONLY);
      await expect(grid.comment()).toBeVisible();

      await pauseClock(page);
      await grid.selectCell(3, 1);
      await page.clock.runFor(HOVER_DELAY_MS * 2);

      await expect(grid.comment()).toBeHidden();
    });
  });

  test.describe('Escape', () => {
    test('hides a comment the selection opened, and the page still gets the key', async({ page }) => {
      await grid.selectCellWithKey(...COMMENT_ONLY);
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
      await grid.selectCellWithKey(...COMMENT_ONLY);
      await expect(grid.comment()).toBeVisible();

      await grid.outsideField().click();

      await expect(grid.comment()).toBeHidden();
      await page.clock.runFor(HOVER_DELAY_MS * 2);
      await expect(grid.comment()).toBeHidden();
    });

    test('keeps the comment the selection opened while outsideClickDeselects keeps the selection', async({ page }) => {
      await grid.goto({ outsideClickDeselects: 'off' });
      await grid.selectCellWithKey(...COMMENT_ONLY);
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
      await grid.selectCellWithKey(...COMMENT_ONLY);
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
      await grid.selectCellWithKey(...COMMENT_ONLY);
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
      await grid.selectCellWithKey(...COMMENT_ONLY);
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
      await grid.selectCellWithKey(...ERROR_AND_COMMENT);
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

  test.describe('the popups of one cell open and close together', () => {
    /**
     * Asserts that the error popup and the comment changed their visibility in the same tasks, and that the
     * comment never moved while it showed.
     */
    function expectTogether(changes: Array<{ error: boolean, comment: boolean, commentTop: number | null }>) {
      expect(changes.length).toBeGreaterThan(0);
      expect(changes.filter(change => change.error !== change.comment)).toEqual([]);
      expect(new Set(changes.filter(change => change.comment).map(change => change.commentTop)).size)
        .toBeLessThanOrEqual(1);
    }

    test('on hover in and out', async({ page }) => {
      await grid.startStackRecorder();
      await grid.cell(...ERROR_AND_COMMENT).hover();
      await page.clock.runFor(HOVER_DELAY_MS * 2);

      await expect(grid.errorPopup()).toBeVisible();
      await expect(grid.comment()).toBeVisible();
      await grid.waitForStackRecorded(true);

      await grid.cell(3, 0).hover();
      await page.clock.runFor(HOVER_DELAY_MS * 2);

      await expect(grid.errorPopup()).toBeHidden();
      await expect(grid.comment()).toBeHidden();

      expectTogether(await grid.stackChanges());
    });

    test('on hover in, and the pointer leaving the grid', async({ page }) => {
      await grid.startStackRecorder();
      await grid.cell(...ERROR_AND_COMMENT).hover();
      await page.clock.runFor(HOVER_DELAY_MS * 2);
      await grid.parkPointer();
      await page.clock.runFor(HOVER_DELAY_MS * 2);

      await expect(grid.errorPopup()).toBeHidden();
      await expect(grid.comment()).toBeHidden();

      expectTogether(await grid.stackChanges());
    });

    test('on the keyboard moving in and out', async({ page }) => {
      await grid.selectCell(1, 0);
      await grid.startStackRecorder();
      await page.keyboard.press('ArrowUp');

      await expect(grid.errorPopup()).toBeVisible();
      await expect(grid.comment()).toBeVisible();
      await grid.waitForStackRecorded(true);

      await page.keyboard.press('ArrowDown');

      await expect(grid.errorPopup()).toBeHidden();
      await expect(grid.comment()).toBeHidden();

      expectTogether(await grid.stackChanges());
    });

    test('on a click, both after the shared hover delay', async({ page }) => {
      await pauseClock(page);
      await grid.startStackRecorder();
      await grid.cell(...ERROR_AND_COMMENT).click();
      await expect(grid.cell(...ERROR_AND_COMMENT)).toBeFocused();

      await expect(grid.errorPopup()).toBeHidden();
      await expect(grid.comment()).toBeHidden();

      await page.clock.runFor(HOVER_DELAY_MS + 10);

      await expect(grid.errorPopup()).toBeVisible();
      await expect(grid.comment()).toBeVisible();
      await grid.waitForStackRecorded(true);

      await grid.parkPointer();
      await page.clock.runFor(HOVER_DELAY_MS * 2);

      await expect(grid.errorPopup()).toBeHidden();
      await expect(grid.comment()).toBeHidden();

      expectTogether(await grid.stackChanges());
    });

    test('on an API selection, neither opens, and an API move closes both a key opened', async({ page }) => {
      await pauseClock(page);
      await grid.selectCell(...ERROR_AND_COMMENT);
      await page.clock.runFor(HOVER_DELAY_MS * 2);

      await expect(grid.errorPopup()).toBeHidden();
      await expect(grid.comment()).toBeHidden();

      await grid.selectCell(1, 0);
      await grid.startStackRecorder();
      await page.keyboard.press('ArrowUp');

      await expect(grid.errorPopup()).toBeVisible();
      await expect(grid.comment()).toBeVisible();
      await grid.waitForStackRecorded(true);

      await grid.selectCell(...COMMENT_ONLY);
      await page.clock.runFor(HOVER_DELAY_MS * 2);

      await expect(grid.errorPopup()).toBeHidden();
      await expect(grid.comment()).toBeHidden();

      expectTogether(await grid.stackChanges());
    });

    test('after the comments\' displayDelay, which a cell with a comment only keeps too', async({ page }) => {
      await grid.setCommentDisplayDelay(600);
      await pauseClock(page);
      await grid.startStackRecorder();
      await grid.cell(...ERROR_AND_COMMENT).hover();
      await page.clock.runFor(500);

      await expect(grid.errorPopup()).toBeHidden();
      await expect(grid.comment()).toBeHidden();

      await page.clock.runFor(200);

      await expect(grid.errorPopup()).toBeVisible();
      await expect(grid.comment()).toBeVisible();
      await grid.waitForStackRecorded(true);

      expectTogether(await grid.stackChanges());

      await grid.parkPointer();
      await page.clock.runFor(HOVER_DELAY_MS * 2);
      await grid.cell(...COMMENT_ONLY).hover();
      await page.clock.runFor(500);

      await expect(grid.comment()).toBeHidden();

      await page.clock.runFor(200);

      await expect(grid.comment()).toBeVisible();
    });

    test('an error popup alone keeps its own delay', async({ page }) => {
      await grid.setCommentDisplayDelay(600);
      await grid.setValue(5, 0, 900);
      await pauseClock(page);
      await grid.cell(5, 0).hover();
      await page.clock.runFor(HOVER_DELAY_MS + 10);

      await expect(grid.errorPopup()).toBeVisible();
      await expect(grid.comment()).toBeHidden();
    });
  });

  test.describe('a scroll outside the grid', () => {
    /**
     * Reads which popups of a cell show, and where they sit against the cell: `stacked` when the error popup is
     * at the cell and the comment under it, `alone` for the error popup at the cell with no comment.
     */
    async function readOutsideScrollState(row: number, col: number) {
      const gap = await grid.gapSize();
      const { cell, error, comment } = await grid.boxes(row, col);

      if (!cell || !error) {
        return { error: Boolean(error), comment: Boolean(comment), placement: 'none' };
      }

      const errorAtCell = Math.abs(error.top - cell.top) <= PIXEL;

      if (!comment) {
        return { error: true, comment: false, placement: errorAtCell ? 'alone' : 'away', top: Math.sign(cell.top) };
      }

      const commentUnder = Math.abs(comment.top - (error.bottom + gap)) <= PIXEL;

      return {
        error: true,
        comment: true,
        placement: errorAtCell && commentUnder ? 'stacked' : 'away',
        top: Math.sign(cell.top),
      };
    }

    for (const target of ['window', 'scroller'] as const) {
      for (const opener of ['keyboard', 'hover'] as const) {
        test(`keeps a stack ${opener === 'keyboard' ? 'a key' : 'the pointer'} opened at its cell while the ${target} scrolls the cell out and back`, async({ page }) => {
          if (target === 'scroller') {
            await grid.goto({ scroller: 'on' });
          }

          await pauseClock(page);

          if (opener === 'keyboard') {
            await grid.selectCellWithKey(...ERROR_AND_COMMENT);
          } else {
            await grid.cell(...ERROR_AND_COMMENT).hover();
            await page.clock.runFor(HOVER_DELAY_MS + 10);
          }

          await expect.poll(() => readOutsideScrollState(...ERROR_AND_COMMENT))
            .toEqual({ error: true, comment: true, placement: 'stacked', top: 1 });

          await grid.scrollOutsideGrid(target, 800);

          await expect.poll(() => readOutsideScrollState(...ERROR_AND_COMMENT))
            .toEqual({ error: true, comment: true, placement: 'stacked', top: -1 });

          await grid.scrollOutsideGrid(target, 0);

          await expect.poll(() => readOutsideScrollState(...ERROR_AND_COMMENT))
            .toEqual({ error: true, comment: true, placement: 'stacked', top: 1 });
        });
      }

      test(`keeps an error popup alone at its cell while the ${target} scrolls the cell out and back`, async({ page }) => {
        if (target === 'scroller') {
          await grid.goto({ scroller: 'on' });
        }

        await grid.setValue(5, 0, 900);
        await pauseClock(page);
        await grid.selectCellWithKey(5, 0);

        await expect.poll(() => readOutsideScrollState(5, 0))
          .toEqual({ error: true, comment: false, placement: 'alone', top: 1 });

        await grid.scrollOutsideGrid(target, 800);

        await expect.poll(() => readOutsideScrollState(5, 0))
          .toEqual({ error: true, comment: false, placement: 'alone', top: -1 });

        await grid.scrollOutsideGrid(target, 0);

        await expect.poll(() => readOutsideScrollState(5, 0))
          .toEqual({ error: true, comment: false, placement: 'alone', top: 1 });
      });
    }
  });

  test.describe('the grid\'s own scroll', () => {
    test('closes a comment the pointer opened', async({ page }) => {
      await grid.cell(...COMMENT_ONLY).hover();
      await page.clock.runFor(HOVER_DELAY_MS + 10);
      await expect(grid.comment()).toBeVisible();

      await grid.nudgeGridScroll(10);

      await expect(grid.comment()).toBeHidden();
    });

    test('a comment the selection opened follows its cell, and closes once the cell leaves the view', async() => {
      await grid.selectCellWithKey(...COMMENT_ONLY);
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
      await grid.selectCellWithKey(...COMMENT_ONLY);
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

  test.describe('a cell sliding under a header or a frozen band', () => {
    /**
     * Reads, for one scroll step, whether both popups show, whether the error popup stays at its cell, and
     * whether each popup's visible part starts at the band edge it slid under (or at its own edge when it did not
     * reach the band). `axis` is the axis the grid scrolled on. `offset` is the error popup's distance from its
     * cell on that axis, read before the scroll.
     */
    async function readStep(row: number, col: number, axis: 'block' | 'inline', offset: number) {
      const state = await grid.clipState(row, col);
      const rtl = await grid.isRtl();
      const cutAt = (view: typeof state.error): boolean => {
        if (view === null) {
          return false;
        }

        if (axis === 'block') {
          return view.visibleTop !== null &&
            Math.abs(view.visibleTop - Math.max(view.box.top, state.bandTop)) <= PIXEL;
        }

        const expected = rtl ? Math.min(view.box.right, state.bandStart) : Math.max(view.box.left, state.bandStart);

        return view.visibleStart !== null && Math.abs(view.visibleStart - expected) <= PIXEL;
      };
      const distance = state.error === null ? null :
        (axis === 'block' ? state.error.box.top - state.cell.top : state.error.box.left - state.cell.left);

      return {
        error: state.error !== null,
        comment: state.comment !== null,
        errorAtCell: distance !== null && Math.abs(distance - offset) <= PIXEL,
        errorCut: cutAt(state.error),
        commentCut: cutAt(state.comment),
      };
    }

    /**
     * Reads the error popup's distance from its cell on an axis.
     */
    async function readOffset(row: number, col: number, axis: 'block' | 'inline'): Promise<number> {
      const state = await grid.clipState(row, col);
      const error = state.error;

      if (error === null) {
        throw new Error('The error popup is not shown.');
      }

      return axis === 'block' ? error.box.top - state.cell.top : error.box.left - state.cell.left;
    }

    /**
     * Turns the wheel in small steps toward the band and back, and asserts after every step that both popups
     * show, stay at their cell, and are cut at the band's edge.
     */
    async function slide(page: Page, row: number, col: number, axis: 'block' | 'inline') {
      const offset = await readOffset(row, col, axis);
      const expected = { error: true, comment: true, errorAtCell: true, errorCut: true, commentCut: true };
      const turn = (px: number) => (axis === 'block' ? grid.wheelGrid(px) : grid.wheelGridInline(px));

      for (const px of [...Array(STEPS).fill(STEP), ...Array(STEPS).fill(-STEP)]) {
        await turn(px);
        await page.clock.runFor(HOVER_DELAY_MS * 2);
        await expect.poll(() => readStep(row, col, axis, offset)).toEqual(expected);
      }
    }

    for (const direction of ['ltr', 'rtl'] as const) {
      for (const pointer of ['on the cell', 'on another cell'] as const) {
        test(`slides under the column header with the selected cell, pointer ${pointer} (${direction})`, async({ page }) => {
          await grid.goto({ direction });
          await grid.selectCellWithKey(...ERROR_AND_COMMENT);
          await expect(grid.errorPopup()).toBeVisible();
          await expect(grid.comment()).toBeVisible();
          await (pointer === 'on the cell' ? grid.cell(...ERROR_AND_COMMENT) : grid.cell(3, 0)).hover();

          await slide(page, ...ERROR_AND_COMMENT, 'block');

          await grid.scrollGridPastRow(ERROR_AND_COMMENT[0]);

          await expect(grid.errorPopup()).toBeHidden();
          await expect(grid.comment()).toBeHidden();
        });
      }

      test(`slides under the row header with the selected cell (${direction})`, async({ page }) => {
        await grid.goto({ direction });
        await grid.setColumnWidths(150);
        await grid.selectCellWithKey(...ERROR_AND_COMMENT);
        await expect(grid.errorPopup()).toBeVisible();
        await grid.cell(3, 0).hover();

        await slide(page, ...ERROR_AND_COMMENT, 'inline');
      });

      test(`slides under a frozen row with the selected cell (${direction})`, async({ page }) => {
        await grid.goto({ direction, frozen: 'on' });
        await grid.selectCellWithKey(...ERROR_AND_COMMENT_PAST_FROZEN);
        await expect(grid.errorPopup()).toBeVisible();
        await expect(grid.comment()).toBeVisible();
        await grid.frozenColumnCell(3).hover();

        await slide(page, ...ERROR_AND_COMMENT_PAST_FROZEN, 'block');
      });

      test(`slides under a frozen column with the selected cell (${direction})`, async({ page }) => {
        await grid.goto({ direction, frozen: 'on' });
        await grid.selectCellWithKey(...ERROR_AND_COMMENT_PAST_FROZEN);
        await expect(grid.errorPopup()).toBeVisible();
        await grid.frozenColumnCell(3).hover();
        await grid.nudgeGridScrollInline(160);

        await slide(page, ...ERROR_AND_COMMENT_PAST_FROZEN, 'inline');
      });
    }
  });
});

/**
 * The error popup and the comment of one cell are one stack that never overlaps. When the window has too little
 * room for both, the comment shrinks first, down to two lines of text, and then the error popup is capped and
 * scrolls. Fixture: `stack: 'long'`, a 120px grid whose (0, 0) has a long error message and a long comment; (1, 0)
 * is selected on load, and ArrowUp moves the selection to (0, 0).
 */
test.describe('Comment popup stacked under a long error popup', { tag: THEMES_TAG }, () => {
  let grid: CommentPopupPage;

  /**
   * Reads the stack once both popups show, and checks the comment does not cover the error popup on either side.
   */
  async function readStack() {
    const gap = await grid.gapSize();
    let state = await grid.stackState();

    await expect.poll(async() => {
      state = await grid.stackState();

      if (!state.error || !state.comment) {
        return 'hidden';
      }

      const below = state.comment.top >= state.error.bottom + gap - PIXEL;
      const above = state.comment.bottom <= state.error.top - gap + PIXEL;

      return below || above ? 'apart' : 'overlap';
    }).toBe('apart');

    return { ...state, error: present(state.error, 'error popup'), comment: present(state.comment, 'comment'), gap };
  }

  test.beforeEach(async({ page, theme, bundle }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    grid = new CommentPopupPage(page, theme, bundle);
    await grid.goto({ stack: 'long' });
    await page.keyboard.press('ArrowUp');
    await expect(grid.errorPopup()).toBeVisible();
    await expect(grid.comment()).toBeVisible();
  });

  test('shows both at full size in a 720px window', async() => {
    const { error, comment, errorScrolls, twoLinesHeight } = await readStack();
    const cell = present((await grid.boxes(...ERROR_AND_COMMENT)).cell, 'cell');

    expect(Math.abs(error.top - cell.top)).toBeLessThanOrEqual(PIXEL);
    expect(errorScrolls).toBe(false);
    expect(comment.bottom - comment.top).toBeGreaterThan(twoLinesHeight + PIXEL);
  });

  test('shrinks the comment before it caps the error popup', async({ page }) => {
    const full = await readStack();
    const fullCommentHeight = full.comment.bottom - full.comment.top;
    const roomBelowError = full.twoLinesHeight + 12;

    expect(roomBelowError).toBeLessThan(fullCommentHeight);

    await page.setViewportSize({
      width: 1280,
      height: Math.ceil(full.error.bottom + full.gap + roomBelowError + 12),
    });

    await expect.poll(async() => {
      const { comment, errorScrolls } = await grid.stackState();
      const height = comment ? comment.bottom - comment.top : 0;

      return {
        shrunk: height < fullCommentHeight - PIXEL,
        aboveMinimum: height >= full.twoLinesHeight - PIXEL,
        errorScrolls,
      };
    }).toEqual({ shrunk: true, aboveMinimum: true, errorScrolls: false });

    const { error } = await readStack();

    expect(Math.abs(error.top - full.error.top)).toBeLessThanOrEqual(PIXEL);
  });

  test('keeps the comment at two lines and caps the error popup in a 300px window', async({ page }) => {
    await page.setViewportSize({ width: 1280, height: 300 });

    await expect.poll(async() => {
      const { comment, errorScrolls, twoLinesHeight } = await grid.stackState();
      const height = comment ? comment.bottom - comment.top : 0;

      return { twoLines: Math.abs(height - twoLinesHeight) <= PIXEL, errorScrolls };
    }).toEqual({ twoLines: true, errorScrolls: true });

    const { error, comment, viewportHeight } = await readStack();

    expect(Math.min(error.top, comment.top)).toBeGreaterThanOrEqual(0);
    expect(Math.max(error.bottom, comment.bottom)).toBeLessThanOrEqual(viewportHeight);
  });

  for (const [width, height] of [[1440, 800], [1280, 720], [1280, 300]] as const) {
    for (const opener of ['keyboard', 'hover'] as const) {
      test(`shows the comment uncovered beside the error popup at ${width}x${height}, opened by ${opener}`,
        async({ page }) => {
          await page.setViewportSize({ width, height });

          if (opener === 'hover') {
            await grid.deselect();
            await expect(grid.comment()).toBeHidden();
            await grid.cell(...ERROR_AND_COMMENT).hover();
            await expect(grid.errorPopup()).toBeVisible();
            await expect(grid.comment()).toBeVisible();
          }

          await expect.poll(async() => {
            const { comment, viewportHeight } = await grid.stackState();

            return Boolean(comment && comment.bottom > comment.top && comment.top >= 0 &&
              comment.bottom <= viewportHeight);
          }).toBe(true);
          await readStack();
          await expect.poll(() => grid.isCommentFieldOnTop()).toBe(true);
        });
    }
  }

  for (const opener of ['keyboard', 'hover'] as const) {
    test(`keeps the scroll inside the capped error popup and the comment, opened by ${opener}`, async({ page }) => {
      await page.setViewportSize({ width: 1280, height: 300 });

      if (opener === 'hover') {
        await grid.deselect();
        await expect(grid.comment()).toBeHidden();
        await grid.cell(...ERROR_AND_COMMENT).hover();
        await expect(grid.comment()).toBeVisible();
      }

      await expect.poll(async() => (await grid.stackState()).errorScrolls).toBe(true);
      await readStack();

      await grid.errorMessage().hover();
      await page.mouse.wheel(0, 40);
      await expect.poll(async() => (await grid.popupScrollTops()).error).toBeGreaterThan(0);

      await grid.commentField().hover();
      await page.mouse.wheel(0, 20);
      await expect.poll(async() => (await grid.popupScrollTops()).comment).toBeGreaterThan(0);

      const before = await grid.popupScrollTops();

      expect(await grid.popupScrollTopsAfterRender()).toEqual(before);
    });
  }

  test('keeps the shrunk comment reachable by the pointer in a 300px window', async({ page }) => {
    await page.setViewportSize({ width: 1280, height: 300 });
    await readStack();

    await grid.errorPopup().hover();
    await grid.commentField().click();

    await expect(grid.commentField()).toBeFocused();
    await expect(grid.errorPopup()).toBeVisible();
    await readStack();
  });

  test('keeps the shrunk comment reachable by Ctrl+Alt+M in a 300px window', async({ page }) => {
    await page.setViewportSize({ width: 1280, height: 300 });
    await readStack();

    await page.keyboard.press('Control+Alt+m');

    await expect(grid.commentField()).toBeFocused();
    await expect(grid.errorPopup()).toBeVisible();
    await readStack();
  });

  test('keeps the error popup\'s title in view while its message scrolls', async({ page }) => {
    await page.setViewportSize({ width: 1280, height: 300 });
    await expect.poll(async() => (await grid.stackState()).errorScrolls).toBe(true);

    const before = await grid.stackState();
    const titleOffset = present(before.errorTitle, 'title').top - present(before.error, 'error popup').top;

    await grid.errorMessage().hover();
    await page.mouse.wheel(0, 40);
    await expect.poll(async() => (await grid.popupScrollTops()).error).toBeGreaterThan(0);

    const after = await grid.stackState();
    const error = present(after.error, 'error popup');
    const title = present(after.errorTitle, 'title');

    expect(title.top).toBeGreaterThanOrEqual(error.top - PIXEL);
    expect(title.bottom).toBeLessThanOrEqual(error.bottom + PIXEL);
    expect(Math.abs((title.top - error.top) - titleOffset)).toBeLessThanOrEqual(PIXEL);
  });

  /**
   * The window heights that split the room between the two popups, worked out from the full sizes the 720px
   * window shows: (a) only the comment shrinks, (b) the comment is at its minimum and the error popup shrinks, (c)
   * both are at their minimums, and (d) the window is shorter than the two minimums together.
   */
  async function splitHeights() {
    const full = await readStack();
    const errorHeight = full.error.bottom - full.error.top;
    const commentHeight = full.comment.bottom - full.comment.top;
    const edges = 12 * 2;

    expect(commentHeight).toBeGreaterThan(full.twoLinesHeight + 8);
    expect(errorHeight).toBeGreaterThan(full.errorMinHeight + 8);

    return {
      full,
      errorHeight,
      commentHeight,
      heights: {
        commentShrinks: Math.ceil(full.error.bottom + full.gap + ((full.twoLinesHeight + commentHeight) / 2) + 12),
        bothShrink: Math.ceil(edges + ((full.errorMinHeight + errorHeight) / 2) + full.gap + full.twoLinesHeight),
        bothAtMinimum: Math.ceil(edges + full.errorMinHeight + full.gap + full.twoLinesHeight),
        belowMinimums: Math.floor(full.errorMinHeight + full.gap + full.twoLinesHeight) - 10,
      },
    };
  }

  test('shrinks only the comment while the error popup still fits whole', async({ page }) => {
    const { full, errorHeight, commentHeight, heights } = await splitHeights();

    await page.setViewportSize({ width: 1280, height: heights.commentShrinks });

    await expect.poll(async() => {
      const { error, comment } = await grid.stackState();
      const errorNow = error ? error.bottom - error.top : 0;
      const commentNow = comment ? comment.bottom - comment.top : 0;

      return {
        errorWhole: Math.abs(errorNow - errorHeight) <= PIXEL,
        commentShrunk: commentNow < commentHeight - PIXEL && commentNow >= full.twoLinesHeight - PIXEL,
      };
    }).toEqual({ errorWhole: true, commentShrunk: true });
    await readStack();
  });

  test('shrinks the error popup once the comment is at its minimum', async({ page }) => {
    const { full, errorHeight, heights } = await splitHeights();

    await page.setViewportSize({ width: 1280, height: heights.bothShrink });

    await expect.poll(async() => {
      const { error, comment } = await grid.stackState();
      const errorNow = error ? error.bottom - error.top : 0;
      const commentNow = comment ? comment.bottom - comment.top : 0;

      return {
        errorShrunk: errorNow < errorHeight - PIXEL && errorNow > full.errorMinHeight + PIXEL,
        commentAtMinimum: Math.abs(commentNow - full.twoLinesHeight) <= PIXEL,
      };
    }).toEqual({ errorShrunk: true, commentAtMinimum: true });
    await readStack();
  });

  test('keeps both at their minimums inside a window that holds only that', async({ page }) => {
    const { full, heights } = await splitHeights();

    await page.setViewportSize({ width: 1280, height: heights.bothAtMinimum });

    await expect.poll(async() => {
      const { error, comment } = await grid.stackState();
      const errorNow = error ? error.bottom - error.top : 0;
      const commentNow = comment ? comment.bottom - comment.top : 0;

      return {
        errorAtMinimum: errorNow >= full.errorMinHeight - PIXEL && errorNow <= full.errorMinHeight + (PIXEL * 2),
        commentAtMinimum: Math.abs(commentNow - full.twoLinesHeight) <= PIXEL,
      };
    }).toEqual({ errorAtMinimum: true, commentAtMinimum: true });

    const { error, comment, viewportHeight } = await readStack();

    expect(Math.min(error.top, comment.top)).toBeGreaterThanOrEqual(0);
    expect(Math.max(error.bottom, comment.bottom)).toBeLessThanOrEqual(viewportHeight);
  });

  test('keeps both at their minimums, apart, past the edge of a window shorter than the two', async({ page }) => {
    const { full, heights } = await splitHeights();

    await page.setViewportSize({ width: 1280, height: heights.belowMinimums });

    await expect.poll(async() => {
      const { error, comment, viewportHeight } = await grid.stackState();
      const errorNow = error ? error.bottom - error.top : 0;
      const commentNow = comment ? comment.bottom - comment.top : 0;

      return {
        errorAtMinimum: errorNow >= full.errorMinHeight - PIXEL,
        commentAtMinimum: commentNow >= full.twoLinesHeight - PIXEL,
        pastTheEdge: !!comment && comment.bottom > viewportHeight,
      };
    }).toEqual({ errorAtMinimum: true, commentAtMinimum: true, pastTheEdge: true });

    const { error, comment, gap } = await readStack();

    expect(comment.top).toBeGreaterThanOrEqual(error.bottom + gap - PIXEL);
  });

  test('keeps an error popup with no comment at its minimum, past the window edge', async({ page }) => {
    const full = await readStack();

    await grid.removeComment(...ERROR_AND_COMMENT);
    await expect(grid.comment()).toBeHidden();
    await page.setViewportSize({ width: 1280, height: full.errorMinHeight });

    await expect.poll(async() => {
      const { error, viewportHeight } = await grid.stackState();
      const errorNow = error ? error.bottom - error.top : 0;

      return {
        atMinimum: errorNow >= full.errorMinHeight - PIXEL && errorNow <= full.errorMinHeight + (PIXEL * 2),
        pastTheEdge: !!error && error.bottom > viewportHeight,
      };
    }).toEqual({ atMinimum: true, pastTheEdge: true });
  });

  test('keeps a one-line error popup at its own height, under the two-line minimum, while the comment shrinks', async({ page }) => {
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(grid.errorPopup()).toContainText('Answer yes or no');

    const full = await readStack();
    const errorHeight = full.error.bottom - full.error.top;
    const commentHeight = full.comment.bottom - full.comment.top;

    expect(errorHeight).toBeLessThan(full.errorMinHeight - PIXEL);
    expect(full.errorScrolls).toBe(false);

    await page.setViewportSize({ width: 1280, height: Math.ceil(full.comment.top + (commentHeight / 2)) });

    await expect.poll(async() => {
      const { error, comment } = await grid.stackState();
      const errorNow = error ? error.bottom - error.top : 0;
      const commentNow = comment ? comment.bottom - comment.top : 0;

      return {
        errorUnchanged: Math.abs(errorNow - errorHeight) <= PIXEL,
        commentShrunk: commentNow < commentHeight - PIXEL && commentNow >= full.twoLinesHeight - PIXEL,
      };
    }).toEqual({ errorUnchanged: true, commentShrunk: true });
    await readStack();
  });
});
