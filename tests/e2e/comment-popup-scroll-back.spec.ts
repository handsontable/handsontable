import { type Page } from '@playwright/test';
import { test, expect, THEMES_TAG } from '../fixtures/test';
import { CommentPopupPage } from '../fixtures/pages/CommentPopupPage';

/**
 * The popups a key opened at the selected cell hide together when the grid's own scroll takes the cell out of
 * the grid's view, and come back together once the scroll brings it back, while the selection is still on it.
 * What the pointer does on the way (resting on the grid, outside it, or nowhere) does not change that: after
 * every scroll step the two are both shown or both hidden. Escape keeps them hidden until the selection leaves
 * the cell.
 *
 * Fixture: with `stack: 'long'` the grid is 120px tall and (0, 0) holds an invalid value and a comment. With the
 * normal stack, (2, 1) holds a comment only, and the test makes (3, 0) invalid, with no comment. A pointer resting
 * on (4, 0) sees only rows below both pass under it, and no popup covers it.
 */
const ERROR_AND_COMMENT = [0, 0] as const;
const COMMENT_ONLY = [2, 1] as const;
const ERROR_ONLY = [3, 0] as const;
const REST_BELOW_THE_POPUP_CELLS = [4, 0] as const;
const HOVER_DELAY_MS = 250;
const POINTER_OFFSETS = [-12, -8, -4, 4];
const DOWN = [120, 120, 120, 120];
const SMOOTH_BACK = Array.from({ length: 24 }, () => -20);
const JUMP_BACK = [-120, -120, -120, -120];

/**
 * Stops the page clock, so only `runFor()` moves it and every hover delay a step armed runs at the same point.
 */
async function pauseClock(page: Page) {
  await page.clock.pauseAt(await page.evaluate(() => Date.now()) + 1000);
}

/**
 * Turns the wheel over the grid step by step, and lets every hover delay a step armed run out.
 */
async function wheelInSteps(page: Page, grid: CommentPopupPage, steps: number[]) {
  for (const step of steps) {
    await grid.wheelGridAndDraw(step);
    await page.clock.runFor(HOVER_DELAY_MS + 10);
  }
}

/**
 * Turns the wheel over the grid step by step, lets every hover delay the step armed run out, and asserts after
 * each step that the two popups are both shown or both hidden.
 */
async function wheelInStepsTogether(page: Page, grid: CommentPopupPage, steps: number[]) {
  for (const step of steps) {
    await wheelInSteps(page, grid, [step]);

    const { error, comment } = await grid.popupsShown();

    expect(error, `after a wheel step of ${step}px`).toBe(comment);
  }
}

test.describe('The popups of the selected cell on the grid\'s own scroll', { tag: THEMES_TAG }, () => {
  let grid: CommentPopupPage;

  test.describe('a cell with an error and a comment', () => {
    test.beforeEach(async({ page, theme, bundle }) => {
      await page.clock.install();
      grid = new CommentPopupPage(page, theme, bundle);
      await grid.goto({ stack: 'long' });
      await page.keyboard.press('ArrowUp');
      await expect(grid.errorPopup()).toBeVisible();
      await expect(grid.comment()).toBeVisible();
      await pauseClock(page);
    });

    for (const offset of POINTER_OFFSETS) {
      for (const [name, back] of [['a smooth wheel', SMOOTH_BACK], ['a jump wheel', JUMP_BACK]] as const) {
        test(`hide together and come back together on ${name}, with the pointer resting ${offset}px from a cell's center`, async({ page }) => {
          await grid.restPointerOnGrid(offset);
          await page.clock.runFor(HOVER_DELAY_MS + 10);
          await grid.startStackRecorder();

          await wheelInStepsTogether(page, grid, DOWN);

          expect(await grid.popupsShown()).toEqual({ error: false, comment: false });

          await wheelInStepsTogether(page, grid, back);

          expect(await grid.popupsShown()).toEqual({ error: true, comment: true });
          expect((await grid.stackChanges()).filter(change => change.error !== change.comment)).toEqual([]);
        });
      }
    }

    test('come back together on a wheel that turns back halfway', async({ page }) => {
      await grid.restPointerOnGrid(-8);
      await page.clock.runFor(HOVER_DELAY_MS + 10);
      await grid.startStackRecorder();

      await wheelInStepsTogether(page, grid, [20, 20, 20, 20]);

      expect(await grid.popupsShown()).toEqual({ error: false, comment: false });

      await wheelInStepsTogether(page, grid, [-20, -20, -20, -20]);

      expect(await grid.popupsShown()).toEqual({ error: true, comment: true });
      expect((await grid.stackChanges()).filter(change => change.error !== change.comment)).toEqual([]);
    });

    test('come back together on a scroll with no pointer over the grid', async({ page }) => {
      await grid.parkPointer();
      await grid.startStackRecorder();

      await grid.scrollGridPastRow(ERROR_AND_COMMENT[0]);
      await page.clock.runFor(HOVER_DELAY_MS + 10);

      expect(await grid.popupsShown()).toEqual({ error: false, comment: false });

      await grid.scrollGridToTop();
      await page.clock.runFor(HOVER_DELAY_MS + 10);

      expect(await grid.popupsShown()).toEqual({ error: true, comment: true });
      expect((await grid.stackChanges()).filter(change => change.error !== change.comment)).toEqual([]);
    });

    test('stay shown together on a wheel over the page outside the grid', async({ page }) => {
      const outside = (await page.getByTestId('outside').boundingBox())!;

      await page.mouse.move(outside.x + (outside.width / 2), outside.y + (outside.height / 4));
      await page.clock.runFor(HOVER_DELAY_MS + 10);
      await grid.startStackRecorder();

      for (const step of [120, 120, -120, -120]) {
        await grid.wheelPage(step);
        await page.clock.runFor(HOVER_DELAY_MS + 10);

        expect(await grid.popupsShown()).toEqual({ error: true, comment: true });
      }

      expect((await grid.stackChanges()).filter(change => !change.error || !change.comment)).toEqual([]);
    });

    test('stay hidden after Escape until the selection leaves the cell', async({ page }) => {
      await grid.restPointerOnGrid(-8);
      await page.clock.runFor(HOVER_DELAY_MS + 10);
      await page.keyboard.press('Escape');
      await expect(grid.errorPopup()).toBeHidden();
      await expect(grid.comment()).toBeHidden();

      await wheelInStepsTogether(page, grid, DOWN);
      await wheelInStepsTogether(page, grid, SMOOTH_BACK);

      expect(await grid.popupsShown()).toEqual({ error: false, comment: false });

      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('ArrowUp');

      await expect(grid.errorPopup()).toBeVisible();
      await expect(grid.comment()).toBeVisible();
    });
  });

  test.describe('a cell with one popup', () => {
    test.beforeEach(async({ page, theme, bundle }) => {
      await page.clock.install();
      grid = new CommentPopupPage(page, theme, bundle);
      await grid.goto();
    });

    test('a comment alone comes back with its cell', async({ page }) => {
      await grid.selectCellWithKey(...COMMENT_ONLY);
      await expect(grid.comment()).toBeVisible();
      await pauseClock(page);
      await grid.restPointerOnGrid(-8, REST_BELOW_THE_POPUP_CELLS);
      await page.clock.runFor(HOVER_DELAY_MS + 10);

      await wheelInSteps(page, grid, DOWN);

      expect(await grid.popupsShown()).toEqual({ error: false, comment: false });

      await wheelInSteps(page, grid, SMOOTH_BACK);

      expect(await grid.popupsShown()).toEqual({ error: false, comment: true });
    });

    test('an error popup alone comes back with its cell', async({ page }) => {
      await grid.setValue(ERROR_ONLY[0], ERROR_ONLY[1], 900);
      await grid.selectCellWithKey(...ERROR_ONLY);
      await expect(grid.errorPopup()).toBeVisible();
      await pauseClock(page);
      await grid.restPointerOnGrid(-8, REST_BELOW_THE_POPUP_CELLS);
      await page.clock.runFor(HOVER_DELAY_MS + 10);

      await wheelInSteps(page, grid, DOWN);

      expect(await grid.popupsShown()).toEqual({ error: false, comment: false });

      await wheelInSteps(page, grid, SMOOTH_BACK);

      expect(await grid.popupsShown()).toEqual({ error: true, comment: false });
    });
  });
});
