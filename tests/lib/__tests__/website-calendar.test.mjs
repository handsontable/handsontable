import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CALENDAR, CALENDAR_DAYS, CALENDAR_HOURS, supportCallCalendar } from '../../a11y/website/calendar.mjs';

// tests/AGENTS.md, "A11y: the website scan": the support call's calendar is answered on the page, so its states do
// not depend on the host's open times. What the guard does with it is proven in a browser, by
// `a11y/website/website-guard.spec.ts`: the tooling job that runs this file installs no package, so it cannot load the
// guard, which imports Playwright.

const HALF_HOUR = 30 * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;
const PER_DAY = (CALENDAR_HOURS.to - CALENDAR_HOURS.from) * 2;
// The moments a calendar built from the clock could get wrong: a midnight, the millisecond before and after it, the
// last day of a month and of a year, a leap day, and the days the clocks change in Europe and in the United States.
const MOMENTS = [
  '2026-11-30T00:00:00.000Z', '2026-11-29T23:59:59.999Z', '2026-11-30T00:00:00.001Z', '2026-11-30T11:59:00.000Z',
  '2026-12-31T23:30:00.000Z', '2028-02-28T22:00:00.000Z', '2027-03-28T00:30:00.000Z', '2027-10-31T00:30:00.000Z',
  '2027-03-14T09:00:00.000Z', '2027-11-07T09:00:00.000Z',
].map(moment => Date.parse(moment));

test('the answered calendar has the shape the booking widget reads, and asks for no later month', () => {
  const calendar = supportCallCalendar(MOMENTS[0]);

  assert.deepEqual(Object.keys(calendar), ['durations', 'duration', 'slots', 'hasMore']);
  assert.deepEqual(calendar.durations, [HALF_HOUR]);
  assert.equal(calendar.duration, HALF_HOUR);
  // `hasMore` is what makes the widget read the next month: true would send it on to three more reads.
  assert.equal(calendar.hasMore, false);
  assert.equal(calendar.slots.length, CALENDAR_DAYS * PER_DAY);
  assert.deepEqual(calendar.slots[0], { start: Date.parse('2026-12-01T09:00:00.000Z'), end: Date.parse('2026-12-01T09:30:00.000Z') });
  assert.deepEqual(calendar.slots.at(-1), { start: Date.parse('2026-12-03T11:30:00.000Z'), end: Date.parse('2026-12-03T12:00:00.000Z') });
});

test('at any moment the answered calendar offers open times, all of them ahead, on three days', () => {
  for (const now of MOMENTS) {
    const { slots, duration } = supportCallCalendar(now);
    const at = new Date(now).toISOString();

    assert.ok(slots.length > 0, `${at}: a time is open, which is what pickTime() needs`);
    // The Worker refuses a booking whose start is not after its own clock, and so would a page that checked.
    assert.ok(slots.every(slot => slot.start - now >= 9 * 60 * 60 * 1000), `${at}: every time starts at least nine hours ahead`);
    assert.ok(slots.every(slot => Number.isInteger(slot.start) && slot.end - slot.start === duration), `${at}: every time lasts the duration`);
    assert.deepEqual(slots.map(slot => slot.start), slots.map(slot => slot.start).sort((a, b) => a - b), `${at}: the times are in order`);
    assert.equal(new Set(slots.map(slot => slot.start)).size, slots.length, `${at}: no time is listed twice`);

    const days = [...new Set(slots.map(slot => Math.floor(slot.start / DAY)))];

    assert.deepEqual(days, [1, 2, 3].map(ahead => Math.floor(now / DAY) + ahead), `${at}: the three days after today, in UTC`);
  }
});

test('the picker draws the same days and times in every time zone a runner is likely to be in', () => {
  const { slots } = supportCallCalendar(MOMENTS[0]);

  // The widget groups the times into days in the browser's zone. From UTC-9 to UTC+12 a UTC day's times stay on one
  // local day, so the picker holds three days of six times and the scanned DOM has one shape.
  for (const timeZone of ['America/Anchorage', 'America/Los_Angeles', 'UTC', 'Europe/Warsaw', 'Asia/Tokyo', 'Pacific/Fiji']) {
    const day = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
    const perDay = new Map();

    for (const slot of slots) {
      perDay.set(day.format(slot.start), (perDay.get(day.format(slot.start)) ?? 0) + 1);
    }
    assert.deepEqual([...perDay.values()], Array.from({ length: CALENDAR_DAYS }, () => PER_DAY), timeZone);
  }
});

test('CALENDAR matches the widget\'s read of its calendar and never the booking', () => {
  for (const pathname of ['/api/meetings/support', '/api/meetings/support/', '/api/meetings/another-call']) {
    assert.ok(CALENDAR.test(pathname), pathname);
  }
  for (const pathname of ['/api/meetings/support/book', '/api/meetings/support/book/', '/api/meetings/', '/api/meetings', '/api/stats',
    '/support-call/', '/x/api/meetings/support']) {
    assert.ok(!CALENDAR.test(pathname), pathname);
  }
});
