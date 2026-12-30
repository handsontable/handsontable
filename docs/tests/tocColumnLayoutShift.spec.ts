import { test, expect } from '@playwright/test';

/*
 * Starlight's two-column layout puts the "On this page" column before the main content in the HTML.
 * A browser that paints while the rest of the page is still downloading shows the column alone. The
 * column must already be in its final place then, or it jumps when the main content arrives, which
 * costs 0.31 to 0.42 of layout shift (CLS).
 *
 * How the network splits a page is not repeatable, so the test serves the page's own HTML cut right
 * before the main content. That is the document the browser holds at that moment.
 */

const PAGE = '/javascript-data-grid/accessibility/';
const MAIN_CONTENT_START = '<div class="main-pane';

for (const viewport of [{ width: 1366, height: 768 }, { width: 1920, height: 1080 }]) {
  test(`the "On this page" column does not move when the main content arrives at ${viewport.width}px`, async({
    page,
    baseURL,
  }) => {
    const url = `${baseURL}${PAGE}`;
    // The panel, not its `.right-sidebar-container` wrapper: the wrapper only holds a fixed child, so it has no height.
    const column = page.locator('.right-sidebar-panel').first();

    await page.setViewportSize(viewport);
    await page.goto(url);
    await expect(page.locator('.main-pane')).toBeVisible();
    await expect(column).toBeVisible();

    const finalBox = await column.boundingBox();

    await page.route(url, async(route) => {
      const response = await route.fetch();
      const html = await response.text();
      const mainContentIndex = html.indexOf(MAIN_CONTENT_START);

      expect(mainContentIndex, 'the page HTML holds the main content').toBeGreaterThan(-1);

      await route.fulfill({ response, body: html.slice(0, mainContentIndex) });
    });
    await page.goto(url);

    await expect(page.locator('.main-pane')).toHaveCount(0);
    await expect(column).toBeVisible();

    const earlyBox = await column.boundingBox();

    expect(earlyBox?.x).toBeCloseTo(finalBox?.x ?? NaN, 0);
    expect(earlyBox?.width).toBeCloseTo(finalBox?.width ?? NaN, 0);
  });
}
