import { test, expect, THEMES_TAG, CROSS_BROWSER_TAG } from '../fixtures/test';
import { CommentPopupPage } from '../fixtures/pages/CommentPopupPage';

/**
 * In a capped error popup only the message scrolls, and its scrollbar sits flush at the popup's inline-end
 * edge: the popup has no inline-end padding of its own, and the title and the message carry it instead, so the
 * text stays where it was. Playwright's headless Chromium starts with `--hide-scrollbars`, which draws no
 * scrollbar at all; this file drops the flag, and on Chromium each test first asserts that a scrollbar is drawn.
 * Firefox and WebKit may draw overlay scrollbars that take no room, so there the side is read only when the
 * scrollbar has a width, and the message's edge is checked on every engine.
 */
test.use({
  launchOptions: {
    ignoreDefaultArgs: ['--hide-scrollbars'],
  },
});

const HALF_PIXEL = 0.5;

for (const direction of ['ltr', 'rtl'] as const) {
  test.describe(`error popup scrollbar at the inline-end edge (${direction})`, {
    tag: [THEMES_TAG, CROSS_BROWSER_TAG],
  }, () => {
    let grid: CommentPopupPage;

    test.beforeEach(async({ page, theme, bundle }) => {
      await page.setViewportSize({ width: 1280, height: 720 });
      grid = new CommentPopupPage(page, theme, bundle);
      await grid.goto({ stack: 'long', direction });
      await page.keyboard.press('ArrowUp');
      await expect(grid.errorPopup()).toBeVisible();
    });

    test('puts the message\'s scrollbar against the popup\'s inner border edge', async({ page, browserName }) => {
      await page.setViewportSize({ width: 1280, height: 300 });
      await expect.poll(async() => (await grid.errorScrollbarEdge()).scrolls).toBe(true);

      const edge = await grid.errorScrollbarEdge();

      if (browserName === 'chromium') {
        expect(edge.scrollbarWidth).toBeGreaterThan(0);
      }

      if (direction === 'ltr') {
        expect(Math.abs(edge.messageRight - edge.popupInnerRight)).toBeLessThanOrEqual(HALF_PIXEL);
      } else {
        expect(Math.abs(edge.messageLeft - edge.popupInnerLeft)).toBeLessThanOrEqual(HALF_PIXEL);
      }

      if (edge.scrollbarWidth > 0) {
        expect(edge.scrollbarSide).toBe(direction === 'ltr' ? 'right' : 'left');
      }
    });

    test('cuts the scrolled message at a clean edge above the popup\'s bottom padding band', async({ page }) => {
      await page.setViewportSize({ width: 1280, height: 300 });
      await expect.poll(async() => (await grid.errorScrollbarEdge()).scrolls).toBe(true);
      await grid.scrollErrorMessageTo(0.5);
      await expect.poll(async() => {
        const { scrollTop, scrollRange } = await grid.errorScrollbarEdge();

        return scrollTop > 0 && scrollTop < scrollRange;
      }).toBe(true);

      const edge = await grid.errorScrollbarEdge();

      expect(edge.popupPaddingBottom).toBeGreaterThan(0);
      expect(edge.messagePaddingBottom).toBe(0);
      expect(edge.messagePaddingTop).toBe(0);
      expect(Math.abs((edge.messageBottom + edge.popupPaddingBottom) - edge.popupInnerBottom))
        .toBeLessThanOrEqual(HALF_PIXEL);
      expect(edge.messageTop).toBeGreaterThanOrEqual(edge.titleBottom - HALF_PIXEL);
    });
  });
}
