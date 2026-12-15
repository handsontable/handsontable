import { test, expect, THEMES_TAG } from '../../fixtures/test';
import { RowsPastMaxElementHeightPage } from '../../fixtures/pages/walkontable/RowsPastMaxElementHeightPage';

/**
 * A classic horizontal scrollbar takes room from the rows, so the last row stands at the end of the scroll
 * range only when the range is measured without it. Playwright's headless Chromium starts with
 * `--hide-scrollbars`, which makes the scrollbar 0px high. This file drops the flag, and first asserts that a
 * scrollbar is drawn, so it cannot pass on a launch that hides it.
 */
test.use({
  launchOptions: {
    ignoreDefaultArgs: ['--hide-scrollbars'],
  },
});

const LAST_ROW = RowsPastMaxElementHeightPage.ROWS - 1;

test.describe('rows past the maximum element height, over a horizontal scrollbar',
  { tag: ['@walkontable', THEMES_TAG] }, () => {
    test('a row removed elsewhere leaves the last row whole above the scrollbar', async({ page, theme, bundle }) => {
      const grid = new RowsPastMaxElementHeightPage(page, theme, bundle);

      await grid.goto();
      await grid.setWidth(250);
      await expect.poll(() => grid.horizontalScrollbarHeight()).toBeGreaterThan(5);

      await grid.scrollNativelyTo('end');
      await grid.expectRowInView(LAST_ROW);

      await grid.removeFirstRow();
      await grid.expectRowInView(LAST_ROW - 1);
    });
  });
