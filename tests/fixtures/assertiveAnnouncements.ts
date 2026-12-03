import type { Page } from '@playwright/test';

/**
 * How long the announcer waits before it writes a message into its live region (`announce()` in
 * `handsontable/src/utils/a11yAnnouncer.ts`), plus a margin.
 */
const ANNOUNCER_SETTLE_MS = 200;

/**
 * Installs a clock and a recorder of every message written to the assertive live region, before the page
 * loads, so the announcements a grid makes while it is built are recorded too. Call it before `goto()`.
 *
 * The announcer clears the region at once and writes the message 100 ms later, and a second
 * announcement inside that window replaces the first. A spec therefore runs the clock forward with
 * {@link settleAnnouncements} after each action, so an announcement it made cannot be hidden by the next
 * one.
 *
 * @param {Page} page The page.
 */
export async function recordAssertiveAnnouncements(page: Page): Promise<void> {
  await page.clock.install();
  await page.addInitScript(() => {
    const log: string[] = [];

    (window as unknown as { assertiveAnnouncementLog: string[] }).assertiveAnnouncementLog = log;

    new MutationObserver((records) => {
      records.forEach((record) => {
        const node = record.target;
        const element = node.nodeType === Node.ELEMENT_NODE ? node as Element : node.parentElement;
        const region = element?.closest('[aria-live="assertive"]');

        if (region?.textContent) {
          log.push(region.textContent);
        }
      });
    }).observe(document, { childList: true, characterData: true, subtree: true });
  });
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
 * Every message written to the assertive live region since the page loaded.
 *
 * @param {Page} page The page.
 * @returns {Promise<string[]>}
 */
export function assertiveAnnouncements(page: Page): Promise<string[]> {
  return page.evaluate(() => [...(window as unknown as { assertiveAnnouncementLog: string[] })
    .assertiveAnnouncementLog]);
}
