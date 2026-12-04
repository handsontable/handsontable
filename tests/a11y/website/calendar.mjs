/**
 * The support call's calendar as a test's page gets it (`website-site.ts`, `guardSite()`). Policy: `tests/AGENTS.md`,
 * "A11y: the website scan". No import and no I/O, so the tooling test reads it without a browser.
 *
 * The site's booking widget reads its open times from the site's own Worker, which passes on the host's HubSpot
 * calendar. That calendar is a person's diary, not the site: it holds as many open times as the host has, and none
 * while the host is away. A test that picked a real open time passed or failed with the diary, so the guard answers
 * the read with this calendar instead, and every run gets the same widget whatever the diary holds.
 */

/**
 * The widget's read of its calendar on the site's origin: `/api/meetings/<key>`, a month per request
 * (`?monthOffset=1` to `3`), as `loadAvailability()` of the website's `meeting-booker.tsx` asks for it. The booking is
 * the same path with `/book` (`BOOKING` in `website-site.ts`), which this never matches.
 */
export const CALENDAR = /^\/api\/meetings\/[^/]+\/?$/;

const HALF_HOUR = 30 * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;
/**
 * The days the answered calendar offers, and the hours of each (UTC, half-hour times from the first to the last).
 */
export const CALENDAR_DAYS = 3;
export const CALENDAR_HOURS = Object.freeze({ from: 9, to: 12 });

/**
 * The calendar the guard answers with, in the shape the site's Worker gives the widget (`normalizeAvailability()` of
 * its `worker/hubspot-meetings.js`): three days of half-hour times, 09:00 to 12:00 UTC, from the day after `now`. It
 * is the calendar the website's own browser tests answer with (`availabilityFixture()` of its
 * `scripts/browser-isolation.mjs`), so a finding on the widget names the same DOM in both scans.
 *
 * Every time starts at least nine hours after `now`, so none is in the past by the time a test books it, and
 * `hasMore` is false, so the widget asks for no later month. The widget groups the times into days in the browser's
 * time zone: from UTC-9 to UTC+12 each UTC day is one day there, so the picker draws three days of six times.
 *
 * @param {number} [now] The time of the read, in milliseconds.
 * @returns {{durations: number[], duration: number, slots: Array<{start: number, end: number}>, hasMore: boolean}} The calendar.
 */
export function supportCallCalendar(now = Date.now()) {
  const firstDay = (Math.floor(now / DAY) + 1) * DAY;
  const slots = [];

  for (let day = 0; day < CALENDAR_DAYS; day += 1) {
    for (let hour = CALENDAR_HOURS.from; hour < CALENDAR_HOURS.to; hour += 0.5) {
      const start = firstDay + (day * DAY) + (hour * 2 * HALF_HOUR);

      slots.push({ start, end: start + HALF_HOUR });
    }
  }

  return { durations: [HALF_HOUR], duration: HALF_HOUR, slots, hasMore: false };
}
