import { test, expect, CROSS_BROWSER_TAG } from '../fixtures/test';
import { NotificationStatesPage } from '../fixtures/pages/NotificationStatesPage';

// leg-declarations: ignore computed-style -- this spec calls no page-object method that reads a style; it asserts timing and focus only
// leg-declarations: ignore css-token -- this spec reads no design token; the countdown does not depend on the theme

/**
 * A toast with a `duration` closes on its own, but not while the focus is in the notification region (WCAG
 * 2.2.1). Hover already paused the countdown; the focus did not, so a keyboard user who reached an action
 * with F6 lost the toast after the duration and the focus jumped elsewhere. While the focus is in the
 * region every timed toast keeps its time, so the toast the next Tab reaches is still there.
 *
 * The clock is installed and paused once the fixture is built and before the timed toasts show, because
 * their countdown starts with them (the fixture's own toast has no duration). The unfocused case proves the
 * clock drives the countdown, so the focused cases cannot pass by standing still.
 */

const DURATION_MS = 1000;
// The countdown ticks every 200 ms, so a toast is gone one tick after its duration at the latest.
const PAST_DURATION_MS = DURATION_MS + 400;

test.describe('Notification countdown and the focus', { tag: [CROSS_BROWSER_TAG] }, () => {
  let grid: NotificationStatesPage;
  let pageErrors: string[] = [];

  test.beforeEach(async({ page, theme, bundle }) => {
    pageErrors = [];
    page.on('pageerror', error => pageErrors.push(error.message));

    grid = new NotificationStatesPage(page, theme, bundle);
    await grid.goto('bottom-end', 'ltr');
    await page.clock.install();
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  });

  test.afterEach(async() => {
    expect(pageErrors).toEqual([]);
  });

  test('timed toasts nobody focuses close after their duration', async({ page }) => {
    const ids = await grid.showOnlyTimedToasts(DURATION_MS, 2);

    expect(await grid.shown(ids)).toEqual([true, true]);

    await page.clock.runFor(PAST_DURATION_MS);

    expect(await grid.shown(ids)).toEqual([false, false]);
  });

  test('every timed toast stays while the keyboard focus is in the region', async({ page }) => {
    const ids = await grid.showOnlyTimedToasts(DURATION_MS, 2);

    expect(await grid.focusCell(0, 0)).toBe(true);
    await page.keyboard.press('F6');
    expect((await grid.notificationFocus()).inRegion).toBe(true);

    await page.clock.runFor(DURATION_MS * 3);

    // The toast without the focus stays too: the next Tab must still find it.
    expect(await grid.shown(ids)).toEqual([true, true]);

    // The window losing the focus leaves it in the region, so the countdown must not resume.
    await grid.simulateWindowBlur();
    await page.clock.runFor(DURATION_MS * 3);

    expect(await grid.shown(ids)).toEqual([true, true]);

    // Hover pauses the countdown too; the pointer leaving must not resume it while the focus stays. The
    // pointer is simulated with the non-bubbling events the toast listens to, so only the toast sees it; the
    // real pointer leaving the page's body has a test of its own below.
    await grid.pointerEntersAndLeavesToast(0);
    await page.clock.runFor(DURATION_MS * 3);

    expect(await grid.shown(ids)).toEqual([true, true]);
    expect((await grid.notificationFocus()).inRegion).toBe(true);

    // Escape leaves the region and the countdown resumes.
    await page.keyboard.press('Escape');
    expect((await grid.notificationFocus()).inRegion).toBe(false);

    await page.clock.runFor(PAST_DURATION_MS);

    expect(await grid.shown(ids)).toEqual([false, false]);
  });

  test('the real pointer leaving the page keeps the focus on a toast control and the toasts held', async({
    page,
    browserName,
  }) => {
    const ids = await grid.showOnlyTimedToasts(DURATION_MS, 2);

    expect(await grid.focusCell(0, 0)).toBe(true);
    await page.keyboard.press('F6');

    const focusInRegion = await grid.notificationFocus();

    expect(focusInRegion.inRegion).toBe(true);
    // F6 keeps the grid listening, which is what let the CopyPaste plugin's Safari copy workaround run here.
    expect(await grid.gridListens()).toBe(true);

    await grid.countBodyMouseLeaves();
    await grid.toast.first().hover();
    await grid.movePointerOutOfBody();

    // The body got the `mouseleave` that workaround runs on in WebKit: it makes the highlighted cell editable
    // and selects it, which took the focus from the toast.
    await expect.poll(() => grid.bodyMouseLeaves()).toBeGreaterThan(0);

    expect(await grid.notificationFocus()).toEqual(focusInRegion);
    expect(await grid.cellHasCopyWorkaround(0, 0)).toBe(false);

    await page.clock.runFor(DURATION_MS * 3);

    expect(await grid.shown(ids)).toEqual([true, true]);
    expect(await grid.notificationFocus()).toEqual(focusInRegion);

    // The positive control: with the focus back in the grid, the same real pointer move runs the workaround
    // in WebKit, so the fixture does reach it. The other engines never run it.
    await page.keyboard.press('Escape');
    expect(await grid.focusInGrid()).toBe(true);

    await grid.parkPointerOnGrid();
    await grid.countBodyMouseLeaves();
    await grid.movePointerOutOfBody();
    await expect.poll(() => grid.bodyMouseLeaves()).toBeGreaterThan(0);

    await expect.poll(() => grid.cellHasCopyWorkaround(0, 0)).toBe(browserName === 'webkit');
  });

  test('a click that focuses a toast holds it until the focus leaves the region', async({ page }) => {
    const ids = await grid.showOnlyTimedToasts(DURATION_MS, 1);

    await grid.toastWithMessage('Timed toast 1.').locator('.ht-notification__message').click();
    expect(await grid.notificationFocus()).toEqual({ inRegion: true, toastMessage: 'Timed toast 1.' });

    // The pointer leaving ends the hover pause, so only the focus holds the toast now.
    await grid.parkPointerOnGrid();
    await page.clock.runFor(DURATION_MS * 3);

    expect(await grid.shown(ids)).toEqual([true]);

    expect(await grid.focusCell(0, 0)).toBe(true);
    await page.clock.runFor(PAST_DURATION_MS);

    expect(await grid.shown(ids)).toEqual([false]);
  });

  test('closing a toast with the mouse moves the focus to the next toast, which then holds', async({ page }) => {
    const ids = await grid.showOnlyTimedToasts(DURATION_MS, 2);

    await grid.toastWithMessage('Timed toast 1.').locator('.ht-notification__close').click();
    expect(await grid.notificationFocus()).toEqual({ inRegion: true, toastMessage: 'Timed toast 2.' });

    await grid.parkPointerOnGrid();
    await page.clock.runFor(DURATION_MS * 3);

    expect(await grid.shown(ids)).toEqual([false, true]);

    expect(await grid.focusCell(0, 0)).toBe(true);
    await page.clock.runFor(PAST_DURATION_MS);

    expect(await grid.shown(ids)).toEqual([false, false]);
  });

  test('Escape after a click that did not come from the grid moves the focus to the grid', async({ page }) => {
    const ids = await grid.showOnlyTimedToasts(DURATION_MS, 1);

    // Nothing to restore: the focus is on the page's body when the toast is clicked.
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await grid.toastWithMessage('Timed toast 1.').locator('.ht-notification__message').click();
    expect((await grid.notificationFocus()).inRegion).toBe(true);

    await grid.parkPointerOnGrid();
    await page.keyboard.press('Escape');

    expect((await grid.notificationFocus()).inRegion).toBe(false);
    expect(await grid.focusInGrid()).toBe(true);

    await page.clock.runFor(PAST_DURATION_MS);

    expect(await grid.shown(ids)).toEqual([false]);
  });

  test('F6 and Escape with nothing focused move the focus to the grid, and the countdown resumes', async({ page }) => {
    const ids = await grid.showOnlyTimedToasts(DURATION_MS, 1);

    // F6 from the page's body records the body as the earlier focus, which cannot take the focus back.
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press('F6');
    expect((await grid.notificationFocus()).inRegion).toBe(true);

    await page.clock.runFor(DURATION_MS * 3);

    expect(await grid.shown(ids)).toEqual([true]);

    await page.keyboard.press('Escape');

    expect((await grid.notificationFocus()).inRegion).toBe(false);
    expect(await grid.focusInGrid()).toBe(true);

    await page.clock.runFor(PAST_DURATION_MS);

    expect(await grid.shown(ids)).toEqual([false]);
  });

  test('Escape on a grid with no cell to focus moves the focus out of the region', async({ page }) => {
    const ids = await grid.showOnlyTimedToasts(DURATION_MS, 1);

    await grid.toastWithMessage('Timed toast 1.').locator('.ht-notification__message').click();
    await grid.parkPointerOnGrid();
    await grid.loadEmptyData();
    expect((await grid.notificationFocus()).inRegion).toBe(true);

    await page.keyboard.press('Escape');

    expect((await grid.notificationFocus()).inRegion).toBe(false);

    await page.clock.runFor(PAST_DURATION_MS);

    expect(await grid.shown(ids)).toEqual([false]);
  });

  test('F6 from a control inside a shadow root in a cell reaches the region with two grids on the page', async({
    page,
  }) => {
    await grid.showOnlyTimedToasts(DURATION_MS, 1);
    await grid.addSecondGridAndShadowWidgetInCell();

    expect(await grid.focusCellShadowWidget()).toBe(true);

    await page.keyboard.press('F6');

    expect(await grid.notificationFocus()).toEqual({ inRegion: true, toastMessage: 'Timed toast 1.' });
  });

  test('a focused control inside a shadow root of the message holds the toast', async({ page }) => {
    const id = await grid.showOnlyTimedToastWithShadowButton(DURATION_MS);

    expect(await grid.focusShadowButton()).toBe(true);

    await page.clock.runFor(DURATION_MS * 3);

    expect(await grid.shown([id])).toEqual([true]);

    expect(await grid.focusCell(0, 0)).toBe(true);
    await page.clock.runFor(PAST_DURATION_MS);

    expect(await grid.shown([id])).toEqual([false]);
  });
});
