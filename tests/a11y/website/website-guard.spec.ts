import { expect, test, type Page } from '@playwright/test';
import { supportCallCalendar } from './calendar.mjs';
import { guardSite, openWebsitePage, pickTime } from './website-site';

/**
 * The guard of the website scan, and the support call's first step, on pages with no site behind them
 * (`website-site.ts`; `tests/AGENTS.md`, "A11y: the website scan"). The scan itself proves the guard on production
 * every run; this proves what a run on production cannot show without a broken site: that a read of the support
 * call's calendar gets the runner's calendar, that a booking is never taken for that read, and that `pickTime()`
 * refuses a page whose latest load read its times from anywhere but the guard.
 *
 * Nothing here reaches a network. The site is a name that does not exist, each document is served from a page route
 * (which runs before the context's routes, so before the guard), and every other request the pages make is one the
 * guard answers or aborts.
 */

const ORIGIN = 'https://guard.test';
const ROUTE = '/support-call/';
const BOOKING = '/api/meetings/support/book';

/**
 * Serves the document of each visit to the test's page.
 *
 * @param page The page.
 * @param html The document of a visit, by its number, from 1.
 */
async function serve(page: Page, html: (visit: number) => string): Promise<void> {
  let visit = 0;

  await page.route(`${ORIGIN}${ROUTE}`, (route) => {
    visit += 1;

    return route.fulfill({ status: 200, contentType: 'text/html', body: html(visit) });
  });
}

/**
 * A page that draws its times the way the booking widget names them: a group named "Time" with a button per time.
 *
 * @param fromGuard Whether the page reads its times from the calendar's address; otherwise it draws one it read nowhere.
 * @returns The document.
 */
function picker(fromGuard: boolean): string {
  return `<!doctype html><html lang="en"><title>Support call</title><main><div role="group" aria-label="Time"></div></main><script>
    (async () => {
      const slots = ${fromGuard} ? (await (await fetch('/api/meetings/support')).json()).slots : [{ start: 0 }];

      for (const slot of slots) {
        const time = document.createElement('button');

        time.type = 'button';
        time.textContent = new Date(slot.start).toISOString();
        time.addEventListener('click', () => { document.body.dataset.picked = String(slot.start); });
        document.querySelector('[role="group"]').append(time);
      }
    })();
  </script></html>`;
}

/**
 * Posts a booking from the page.
 *
 * @param page The page.
 * @param pathname Where to post it.
 * @param body The booking.
 * @returns The answer, or that the request never left the page.
 */
async function post(page: Page, pathname: string, body: object) {
  return page.evaluate(async([path, payload]) => {
    try {
      const response = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });

      return { status: response.status, body: await response.json() };
    } catch {
      return 'aborted';
    }
  }, [pathname, body] as const);
}

test.describe('website guard', () => {
  test('a read of the support call\'s calendar is answered on the page, for any month, apart from the writes', async({ page }) => {
    const guard = await guardSite(page.context(), ORIGIN);

    await serve(page, () => '<!doctype html><title>Support call</title>');
    await page.goto(`${ORIGIN}${ROUTE}`);

    const before = supportCallCalendar();
    const read = await page.evaluate(async() => {
      const response = await fetch('/api/meetings/support?monthOffset=1');

      return { status: response.status, type: response.headers.get('content-type'), body: await response.json() };
    });

    expect(read.status).toBe(200);
    expect(read.type).toContain('application/json');
    // The answer is built when the read arrives, from the runner's clock: across midnight UTC it is the next day's.
    expect([before, supportCallCalendar()], 'the page got supportCallCalendar()').toContainEqual(read.body);
    expect(guard.calendar).toEqual(['GET /api/meetings/support?monthOffset=1']);
    expect({ answered: guard.answered, refused: guard.refused }, 'a read is no write').toEqual({ answered: [], refused: [] });
  });

  test('a booking is never taken for the calendar: the state that books has it answered on the page', async({ page }) => {
    const guard = await guardSite(page.context(), ORIGIN, { booking: true });
    const startTime = supportCallCalendar().slots[0].start;

    await serve(page, () => '<!doctype html><title>Support call</title>');
    await page.goto(`${ORIGIN}${ROUTE}`);

    expect(await post(page, BOOKING, { startTime, duration: 1_800_000 }))
      .toEqual({ status: 200, body: { start: startTime, end: startTime + 1_800_000, duration: 1_800_000, isOffline: false } });
    expect(guard.answered).toEqual([`POST ${BOOKING}`]);
    expect({ calendar: guard.calendar, refused: guard.refused }).toEqual({ calendar: [], refused: [] });
  });

  test('a booking is never taken for the calendar: every other state has it refused, like any write to the calendar\'s address', async({ page }) => {
    const guard = await guardSite(page.context(), ORIGIN);

    await serve(page, () => '<!doctype html><title>Support call</title>');
    await page.goto(`${ORIGIN}${ROUTE}`);

    expect(await post(page, BOOKING, { startTime: supportCallCalendar().slots[0].start, duration: 1_800_000 })).toBe('aborted');
    expect(await post(page, '/api/meetings/support', {})).toBe('aborted');
    expect(guard.refused).toEqual([`POST ${BOOKING}`, 'POST /api/meetings/support']);
    expect({ calendar: guard.calendar, answered: guard.answered }).toEqual({ calendar: [], answered: [] });
  });

  test('pickTime() takes the calendar read of the page\'s latest load, never of an earlier one', async({ page }) => {
    const pageErrors: string[] = [];
    const open = () => openWebsitePage(page, { route: ROUTE, state: 'none' }, { viewport: 'desktop', baseUrl: ORIGIN, pageErrors });
    const before = supportCallCalendar().slots[0].start;

    // The first visit reads its times from the guard; the second draws a time it read nowhere the guard answers.
    await serve(page, visit => picker(visit === 1));

    const { guard } = await open();

    await pickTime(page);

    const picked = Number(await page.evaluate(() => document.body.dataset.picked));

    expect(picked, 'the first time of the answered calendar was picked').toBeGreaterThanOrEqual(before);
    expect(picked).toBeLessThanOrEqual(supportCallCalendar().slots[0].start);

    await open();

    // The guard's list still holds the first visit's read, which must not vouch for this one.
    expect(guard.calendar).toEqual(['GET /api/meetings/support']);
    await expect(pickTime(page)).rejects.toThrow(/reads its calendar where the guard answers it/);
    expect(await page.evaluate(() => document.body.dataset.picked ?? null), 'no time was picked on the second visit').toBeNull();
    expect(pageErrors).toEqual([]);
  });
});
