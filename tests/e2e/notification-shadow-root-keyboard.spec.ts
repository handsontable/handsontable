import { test, expect, THEMES_TAG, BUNDLES_TAG, CROSS_BROWSER_TAG } from '../fixtures/test';
import { ShadowGridPage } from '../fixtures/pages/ShadowGridPage';

/**
 * The notification region's keys for a grid mounted inside a shadow root. There the document's `activeElement` is
 * the shadow host, so the region's guards read the focus through the shadow roots: Escape, Shift+Tab from the
 * first control and Tab from the last control move the focus back to the grid, as they do in the light DOM. A
 * timed toast pauses while the focus is in the region, so a key that left the focus there kept the toast forever.
 */

const DURATION_MS = 1000;
// The countdown ticks every 200 ms, so a toast is gone one tick after its duration at the latest.
const PAST_DURATION_MS = DURATION_MS + 400;

test.describe('notification keys in a grid inside a shadow root', {
  tag: [THEMES_TAG, BUNDLES_TAG, CROSS_BROWSER_TAG],
}, () => {
  let grid: ShadowGridPage;
  let pageErrors: string[] = [];

  test.beforeEach(async({ page, theme, bundle }) => {
    pageErrors = [];
    page.on('pageerror', error => pageErrors.push(error.message));

    grid = new ShadowGridPage(page, theme, bundle);
    await grid.goto();
    await page.clock.install();
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  });

  test.afterEach(async() => {
    expect(pageErrors).toEqual([]);
  });

  test('Escape moves the focus back to the cell, and the countdown resumes', async({ page }) => {
    const id = await grid.showTimedToast(DURATION_MS);

    await grid.cell(0, 0).click();
    await page.keyboard.press('F6');
    expect(await grid.deepFocus()).toEqual({ place: 'notification', text: 'Undo' });

    await page.clock.runFor(DURATION_MS * 3);
    expect(await grid.toastShown(id)).toBe(true);

    await page.keyboard.press('Escape');
    expect(await grid.deepFocus()).toEqual({ place: 'cell', text: 'A1' });

    await page.clock.runFor(PAST_DURATION_MS);
    expect(await grid.toastShown(id)).toBe(false);
  });

  test('Shift+Tab from the first control moves the focus back to the cell', async({ page }) => {
    await grid.showTimedToast(DURATION_MS);

    await grid.cell(0, 0).click();
    await page.keyboard.press('F6');
    expect(await grid.deepFocus()).toEqual({ place: 'notification', text: 'Undo' });

    await page.keyboard.press('Shift+Tab');
    expect(await grid.deepFocus()).toEqual({ place: 'cell', text: 'A1' });
  });

  test('Tab from the last control moves the focus to the cell', async({ page }) => {
    await grid.showTimedToast(DURATION_MS);

    await grid.cell(0, 0).click();
    await page.keyboard.press('F6');
    await page.keyboard.press('Tab');
    expect((await grid.deepFocus()).place).toBe('notification');

    await page.keyboard.press('Tab');
    expect(await grid.deepFocus()).toEqual({ place: 'cell', text: 'A1' });
  });
});
