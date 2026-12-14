import type { Page } from '@playwright/test';

/**
 * How long the announcer waits before it writes a message into its live region (`announce()` in
 * `handsontable/src/utils/a11yAnnouncer.ts`), plus a margin.
 */
const ANNOUNCER_SETTLE_MS = 200;

/**
 * The two live regions the announcer writes to.
 */
type Politeness = 'polite' | 'assertive';

/**
 * The logs the recorder keeps in the page, one per live region.
 */
interface AnnouncementLogWindow {
  announcementLog: Record<Politeness, string[]>;
}

/**
 * Installs a clock and a recorder of every message written to the announcer's polite and assertive live
 * regions (the two `role="status"` children of the portal, so a notification toast is not recorded), before
 * the page loads, so the announcements a grid makes while it is built are recorded too. Call it
 * before `goto()`.
 *
 * The announcer clears a region at once and writes the message 100 ms later, and a second announcement
 * into the same region inside that window replaces the first. A spec therefore runs the clock forward with
 * {@link settleAnnouncements} after each action, so an announcement it made cannot be hidden by the next
 * one.
 *
 * @param {Page} page The page.
 */
export async function recordAnnouncements(page: Page): Promise<void> {
  await page.clock.install();
  await page.addInitScript(() => {
    const log: Record<'polite' | 'assertive', string[]> = { polite: [], assertive: [] };

    (window as unknown as { announcementLog: typeof log }).announcementLog = log;

    new MutationObserver((records) => {
      records.forEach((record) => {
        const node = record.target;
        const element = node.nodeType === Node.ELEMENT_NODE ? node as Element : node.parentElement;
        const region = element?.closest('.ht-portal > [role="status"][aria-live]');
        const politeness = region?.getAttribute('aria-live');

        if (region?.textContent && (politeness === 'polite' || politeness === 'assertive')) {
          log[politeness].push(region.textContent);
        }
      });
    }).observe(document, { childList: true, characterData: true, subtree: true });
  });
}

/**
 * How far ahead of the page's time the clock is stopped. The clock moves on when a timer of the page
 * fires or the page reads the time, so by the time the stop arrives it can be past the time that was
 * read, and a clock cannot be stopped in the past.
 */
const PAUSE_MARGIN_MS = 1000;

/**
 * Stops the clock `recordAnnouncements()` installed. An installed clock still runs in real time, so a step
 * that takes longer than the announcer's delay lets a pending message be written. A spec that proves a
 * message taken back is never written stops the clock first: a message is then written only when
 * {@link settleAnnouncements} runs the clock forward.
 *
 * The clock stops {@link PAUSE_MARGIN_MS} ahead, which also writes a message that was already pending.
 * Call it before the action whose announcement the spec counts.
 *
 * @param {Page} page The page.
 */
export async function pauseAnnouncementClock(page: Page): Promise<void> {
  await page.clock.pauseAt(await page.evaluate(margin => Date.now() + margin, PAUSE_MARGIN_MS));
}

/**
 * Runs the clock past the announcer's delay, so an announcement already made lands in the log.
 *
 * @param {Page} page The page.
 */
export async function settleAnnouncements(page: Page): Promise<void> {
  await page.clock.runFor(ANNOUNCER_SETTLE_MS);
}

/**
 * Every message written to the polite live region since the page loaded.
 *
 * @param {Page} page The page.
 * @returns {Promise<string[]>}
 */
export function politeAnnouncements(page: Page): Promise<string[]> {
  return page.evaluate(() => [...(window as unknown as AnnouncementLogWindow).announcementLog.polite]);
}

/**
 * Every message written to the assertive live region since the page loaded.
 *
 * @param {Page} page The page.
 * @returns {Promise<string[]>}
 */
export function assertiveAnnouncements(page: Page): Promise<string[]> {
  return page.evaluate(() => [...(window as unknown as AnnouncementLogWindow).announcementLog.assertive]);
}
