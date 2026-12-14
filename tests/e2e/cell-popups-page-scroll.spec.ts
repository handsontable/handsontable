import { test, expect, THEMES_TAG } from '../fixtures/test';
import { CommentPopupPage, type Box } from '../fixtures/pages/CommentPopupPage';

/**
 * The popups of a cell are glued to the grid, not to the screen: a scroll of the page moves the error popup and
 * the comment with their cell as one unit, by exactly the scroll, with the side, the order, the gap and the
 * heights they had. Nothing is placed again, flipped, capped or clamped against the window during that scroll.
 *
 * Fixture: `stack=long`, where (0, 0) holds a long error and a long comment and (2, 3) a one-line error and a long
 * comment; the page has a tall block under the grid, so the window scrolls.
 */
const STEP = 10;
const STEPS = 6;
const HALF_PIXEL = 0.5;

/**
 * A box in page coordinates: the viewport box plus the window's scroll.
 */
function onPage(box: Box, scrollY: number) {
  return { left: box.left, top: box.top + scrollY, width: box.right - box.left, height: box.bottom - box.top };
}

/**
 * Asserts two page boxes are the same, within half a pixel.
 */
function expectSameBox(actual: ReturnType<typeof onPage>, expected: ReturnType<typeof onPage>, what: string) {
  for (const key of ['left', 'top', 'width', 'height'] as const) {
    expect(Math.abs(actual[key] - expected[key]), `${what} ${key}`).toBeLessThanOrEqual(HALF_PIXEL);
  }
}

const CELLS = [
  { name: 'the long error', cell: [0, 0] as const, keys: ['ArrowUp'] },
  { name: 'the one-line error', cell: [2, 3] as const, keys: ['ArrowDown', 'ArrowRight', 'ArrowRight', 'ArrowRight'] },
];

for (const { name, cell, keys } of CELLS) {
  test.describe(`cell popups on a page scroll, ${name}`, { tag: THEMES_TAG }, () => {
    let grid: CommentPopupPage;

    test.beforeEach(async({ page, theme, bundle }) => {
      await page.setViewportSize({ width: 1280, height: 720 });
      grid = new CommentPopupPage(page, theme, bundle);
      await grid.goto({ stack: 'long' });
    });

    /**
     * Scrolls the window down and back up in small steps, and checks at each step that both popups kept their page
     * boxes, so they moved by exactly the scroll.
     */
    async function scrollAndCompare(range: number) {
      await expect(grid.errorPopup()).toBeVisible();
      await expect(grid.comment()).toBeVisible();

      const start = await grid.stackState();
      const scrollStart = await grid.page.evaluate(() => window.scrollY);
      const error = onPage(start.error!, scrollStart);
      const comment = onPage(start.comment!, scrollStart);
      const offsets = [];

      for (let offset = STEP; offset <= range; offset += STEP) {
        offsets.push(offset);
      }

      for (const offset of [...offsets, ...offsets.reverse().slice(1), 0]) {
        await grid.scrollOutsideGrid('window', offset);
        await expect.poll(() => grid.page.evaluate(() => window.scrollY)).toBe(offset);

        const state = await grid.stackState();

        expect(state.error, `error popup at ${offset}`).not.toBeNull();
        expect(state.comment, `comment at ${offset}`).not.toBeNull();
        expectSameBox(onPage(state.error!, offset), error, `error popup at ${offset}`);
        expectSameBox(onPage(state.comment!, offset), comment, `comment at ${offset}`);
      }
    }

    test('moves both keyboard-opened popups by exactly the page scroll', async({ page }) => {
      for (const key of keys) {
        await page.keyboard.press(key);
      }

      await scrollAndCompare(STEP * STEPS * 2);
    });

    test('moves both hover-opened popups by exactly the page scroll', async() => {
      await grid.cell(...cell).hover();
      await expect(grid.comment()).toBeVisible();
      await grid.commentField().hover();

      await scrollAndCompare(STEP * STEPS);
    });
  });
}
