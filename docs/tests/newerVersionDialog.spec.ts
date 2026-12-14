import { test, expect, type Page } from '@playwright/test';

/**
 * The "You're viewing old docs" banner and popup (`PageTitle.astro`).
 *
 * Both decide in the browser, from the live `https://handsontable.com/docs/data/common.json`,
 * whether this build's minor is older than the latest one. Develop's own version usually equals the
 * live latest, so the spec answers that request itself and never depends on the real file.
 *
 * Two things around the popup are stubbed or overridden, because the popup stays closed for both:
 * - Cookiebot's `uc.js` is replaced, so the spec does not depend on Cookiebot's servers or on its
 *   timing (it reports `hasResponse: false` for about two seconds on every load).
 * - `navigator.webdriver` is hidden for the main group of tests. The popup never opens in an
 *   automated browser, which is what keeps it from making the page inert for every other spec. The
 *   last group runs without the override.
 *
 * The preview parameter (`?preview-banner-version=X.Y`) is dev-only and is not used here: the
 * preview is a production-mode build, and the spec must run against it.
 */

const PAGE = '/javascript-data-grid/';
const COMMON_JSON = 'https://handsontable.com/docs/data/common.json';
const COOKIEBOT = /consent\.cookiebot\.com\/uc\.js/;
const DISMISS_KEY = 'hot-newer-version-dismissed';
const LATEST = '99.0';
const DAY_MS = 24 * 60 * 60 * 1000;
const DIALOG_NAME = 'You\'re viewing old docs';
const BANNER = '#hot-newer-version-banner';
const DIALOG = '#hot-newer-version-dialog';

/**
 * The answer the stubbed `common.json` gives. A test changes it between page loads.
 */
interface Answer {
  latest: string;
}

/**
 * Answers the request for `common.json` with the given latest version.
 *
 * @param page The page.
 * @param answer The `latestVersion` to report, read on each request.
 * @param gate Resolves when the answer may be sent, to hold the request back.
 */
async function stubCommonJson(page: Page, answer: Answer, gate?: Promise<void>): Promise<void> {
  await page.route(COMMON_JSON, async(route) => {
    if (gate) {
      await gate;
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({
        latestVersion: answer.latest,
        versions: ['99.0', '18.1'],
        versionsWithPatches: [['99.0', ['99.0.0']], ['18.1', ['18.1.0']]],
      }),
    });
  });
}

/**
 * Replaces Cookiebot's script with a stand-in that reports whether the visitor has answered.
 *
 * @param page The page.
 * @param hasResponse The value of `Cookiebot.hasResponse`.
 */
async function stubCookiebot(page: Page, hasResponse: boolean): Promise<void> {
  await page.route(COOKIEBOT, route => route.fulfill({
    status: 200,
    contentType: 'application/javascript',
    body: `window.Cookiebot = window.CookieConsent = { hasResponse: ${hasResponse} };`,
  }));
}

/**
 * Opens the docs page and waits until the page has asked for `common.json` and got the answer.
 *
 * @param page The page.
 * @param baseURL The docs base URL.
 * @param path The page's path under the docs base URL.
 */
async function openPage(page: Page, baseURL: string | undefined, path = PAGE): Promise<void> {
  const answered = page.waitForResponse(COMMON_JSON);

  await page.goto(`${baseURL}${path}`);
  await answered;
}

/**
 * Reloads the docs page and waits until the page has got the answer.
 *
 * @param page The page.
 */
async function reloadPage(page: Page): Promise<void> {
  const answered = page.waitForResponse(COMMON_JSON);

  await page.reload();
  await answered;
}

/**
 * Reads the stored dismissals.
 *
 * @param page The page.
 * @returns The stored pairs and the time each was closed, or `null` when nothing is stored.
 */
async function readStored(page: Page): Promise<Record<string, number> | null> {
  const raw = await page.evaluate(key => window.localStorage.getItem(key), DISMISS_KEY);

  return raw === null ? null : JSON.parse(raw);
}

/**
 * Checks that exactly the given pairs are stored and that each was closed after `since`.
 *
 * @param page The page.
 * @param pairs The expected `current->latest` pairs.
 * @param since The time in ms before which no pair may have been closed.
 * @param fresh The pairs that must carry a new time. The others keep the time they were seeded with.
 */
async function expectStoredPairs(page: Page, pairs: string[], since: number, fresh: string[] = pairs): Promise<void> {
  // A seeded key already exists before the close writes, so the poll waits for the written time
  // itself, not only for the key.
  await expect.poll(async() => {
    let stored: Record<string, number>;

    try {
      stored = await readStored(page) ?? {};
    } catch {
      // A seeded value that is not JSON is still in place: the close has not written yet.
      return false;
    }

    return Object.keys(stored).sort().join('|') === [...pairs].sort().join('|')
      && fresh.every(pair => typeof stored[pair] === 'number' && stored[pair] >= since);
  }).toBe(true);

  const stored = await readStored(page) as Record<string, number>;

  for (const pair of fresh) {
    expect(stored[pair]).toBeLessThanOrEqual(Date.now());
  }
}

/**
 * Reads this build's minor from the banner's markup.
 *
 * @param page The page.
 * @returns The minor, such as `19.0`.
 */
async function currentMinor(page: Page): Promise<string> {
  const minor = await page.locator(BANNER).getAttribute('data-current-minor');

  expect(minor).toMatch(/^\d+\.\d+$/);

  return minor as string;
}

/**
 * Checks the inline banner above the page title: a note with the same two actions as the popup.
 *
 * It shows only once the page script has acted on the answer, so it is the proof that a check that
 * the popup stayed closed does not run too early.
 *
 * @param page The page.
 * @param current This build's minor.
 * @param prefix The framework prefix the links must use.
 */
async function expectBanner(page: Page, current: string, prefix = 'javascript-data-grid'): Promise<void> {
  const note = page.getByRole('note').and(page.locator(BANNER));

  await expect(note).toBeVisible();
  await expect(note).toContainText(`This page documents Handsontable ${current}. The latest version is ${LATEST}.`);
  await expect(note.getByRole('link', { name: `Switch to ${LATEST}` }))
    .toHaveAttribute('href', `https://handsontable.com/docs/${prefix}/`);

  const compareLink = note.getByRole('link', { name: `See what changed between ${current} and ${LATEST}` });
  const compareHref = new URL(await compareLink.getAttribute('href') as string);

  expect(compareHref.origin + compareHref.pathname)
    .toBe(`https://handsontable.com/docs/${prefix}/changes-between-versions/`);
  expect(compareHref.searchParams.get('from')).toBe(current);
  expect(compareHref.searchParams.get('to')).toBe(LATEST);
}

/**
 * Opens the page with an answer that is not older than this build, so nothing opens and nothing is
 * stored, and returns this build's minor.
 *
 * @param page The page.
 * @param baseURL The docs base URL.
 * @param answer The stubbed answer, set to a version below any real one.
 * @returns This build's minor.
 */
async function learnCurrent(page: Page, baseURL: string | undefined, answer: Answer): Promise<string> {
  answer.latest = '0.1';
  await openPage(page, baseURL);

  return currentMinor(page);
}

/**
 * Stores a raw value and reloads the page with the older-than-latest answer.
 *
 * @param page The page.
 * @param answer The stubbed answer.
 * @param stored The raw value to store.
 */
async function reloadWithStored(page: Page, answer: Answer, stored: string): Promise<void> {
  answer.latest = LATEST;
  await page.evaluate(([key, value]) => window.localStorage.setItem(key, value), [DISMISS_KEY, stored]);
  await reloadPage(page);
}

test.beforeEach(async({ page, baseURL }) => {
  const url = new URL(baseURL?.toString() || 'http://localhost');
  const cookies = [
    {
      name: 'CookieConsent',
      value: '-2',
      domain: url.hostname,
      path: '/',
      expires: -1,
      httpOnly: false,
      secure: false,
      sameSite: 'Lax' as const,
    },
  ];

  if (process.env.PASS_COOKIE) {
    cookies.push({
      name: '70d6d6e3-3a3e-4392-a095-5fe2a6b8bd70',
      value: process.env.PASS_COOKIE,
      domain: 'dev.handsontable.com',
      path: '/',
      expires: -1,
      httpOnly: false,
      secure: false,
      sameSite: 'Lax' as const,
    });
  }

  await page.context().addCookies(cookies);
  await stubCookiebot(page, true);
});

test.describe('Newer-version popup', () => {
  let answer: Answer;

  test.beforeEach(async({ page }) => {
    answer = { latest: LATEST };
    await page.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });
    });
    await stubCommonJson(page, answer);
  });

  /**
   * Opens the page and waits for the popup.
   *
   * @param page The page.
   * @param baseURL The docs base URL.
   * @param path The page's path under the docs base URL.
   * @returns This build's minor.
   */
  async function openDialog(page: Page, baseURL: string | undefined, path = PAGE): Promise<string> {
    await openPage(page, baseURL, path);
    await expect(page.getByRole('dialog', { name: DIALOG_NAME })).toBeVisible();

    return currentMinor(page);
  }

  test('opens as a named, described dialog with the focus on "Switch to" and the links filled in', async({ page, baseURL }) => {
    const current = await openDialog(page, baseURL);
    const dialog = page.getByRole('dialog', { name: DIALOG_NAME });

    // The override took effect, so the popup is allowed to open.
    expect(await page.evaluate(() => navigator.webdriver)).toBe(false);
    await expect(dialog).toHaveAccessibleDescription(`This page documents Handsontable ${current}. The latest version is ${LATEST}.`);

    const switchLink = dialog.getByRole('link', { name: `Switch to ${LATEST}` });

    await expect(switchLink).toBeFocused();
    await expect(switchLink).toHaveAttribute('href', 'https://handsontable.com/docs/javascript-data-grid/');

    const compareLink = dialog.getByRole('link', { name: `See what changed between ${current} and ${LATEST}` });

    await expect(compareLink).toHaveText('See what changed');

    const compareHref = new URL(await compareLink.getAttribute('href') as string);

    expect(compareHref.origin + compareHref.pathname)
      .toBe('https://handsontable.com/docs/javascript-data-grid/changes-between-versions/');
    expect(compareHref.searchParams.get('from')).toBe(current);
    expect(compareHref.searchParams.get('to')).toBe(LATEST);
  });

  test('closes on Escape, and stays closed after a reload', async({ page, baseURL }) => {
    const current = await openDialog(page, baseURL);
    const dialog = page.getByRole('dialog', { name: DIALOG_NAME });
    const since = Date.now();

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expectStoredPairs(page, [`${current}->${LATEST}`], since);

    // The banner is not part of the dismissal: it stays while the page is older.
    await expectBanner(page, current);

    await reloadPage(page);
    await expectBanner(page, current);
    await expect(dialog).toBeHidden();
  });

  test('closes with the X button, named "Close"', async({ page, baseURL }) => {
    const current = await openDialog(page, baseURL);
    const dialog = page.getByRole('dialog', { name: DIALOG_NAME });
    const since = Date.now();

    await dialog.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(dialog).toBeHidden();
    await expectStoredPairs(page, [`${current}->${LATEST}`], since);
  });

  test('closes with "Stay on version", named after this page\'s version', async({ page, baseURL }) => {
    const current = await openDialog(page, baseURL);
    const dialog = page.getByRole('dialog', { name: DIALOG_NAME });
    const since = Date.now();

    await dialog.getByRole('button', { name: `Stay on version ${current}`, exact: true }).click();
    await expect(dialog).toBeHidden();
    await expectStoredPairs(page, [`${current}->${LATEST}`], since);
  });

  test('closes on a click on the backdrop', async({ page, baseURL }) => {
    const current = await openDialog(page, baseURL);
    const dialog = page.getByRole('dialog', { name: DIALOG_NAME });
    const since = Date.now();

    // The corner of the viewport is outside the dialog's box.
    await page.mouse.click(2, 2);
    await expect(dialog).toBeHidden();
    await expectStoredPairs(page, [`${current}->${LATEST}`], since);
  });

  test('stays open when a text selection is dragged from the box onto the backdrop', async({ page, baseURL }) => {
    const current = await openDialog(page, baseURL);
    const dialog = page.getByRole('dialog', { name: DIALOG_NAME });
    const since = Date.now();
    const text = await dialog.locator('p').first().boundingBox();

    expect(text).not.toBeNull();

    await page.mouse.move(text!.x + 10, text!.y + text!.height / 2);
    await page.mouse.down();
    await page.mouse.move(2, 2, { steps: 8 });
    await page.mouse.up();

    await expect(dialog).toBeVisible();
    expect(await readStored(page)).toBeNull();

    // A click that starts on the backdrop still closes it, so the check above is not vacuous.
    await page.mouse.click(2, 2);
    await expect(dialog).toBeHidden();
    await expectStoredPairs(page, [`${current}->${LATEST}`], since);
  });

  for (const name of ['See what changed', 'Switch to']) {
    test(`a click on "${name}" counts as closing the popup`, async({ page, baseURL }) => {
      const current = await openDialog(page, baseURL);
      const dialog = page.getByRole('dialog', { name: DIALOG_NAME });
      const since = Date.now();

      expect(await readStored(page)).toBeNull();
      // Keep the test local: the link would leave for production. This listener runs after the
      // popup's own, which has recorded the click by then.
      await page.evaluate(() => {
        document.addEventListener('click', event => event.preventDefault());
      });
      await dialog.getByRole('link', { name: new RegExp(`^${name}`) }).click();

      // The popup is still open, so the pair is not from its close.
      await expect(dialog).toBeVisible();
      await expectStoredPairs(page, [`${current}->${LATEST}`], since);
    });
  }

  test('keeps the page from scrolling behind it, and lets it scroll again once closed', async({ page, baseURL }) => {
    await openDialog(page, baseURL);

    const html = page.locator('html');

    await expect(html).toHaveClass(/hot-nv-scroll-lock/);
    // Headless Chromium draws overlay scrollbars, which take no width, so no gutter is reserved.
    await expect(html).not.toHaveClass(/hot-nv-scroll-lock--gutter/);

    // A wheel over the backdrop is outside the dialog's box, where showModal() alone scrolls the page.
    await page.mouse.move(2, 2);
    await page.mouse.wheel(0, 600);
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);

    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: DIALOG_NAME })).toBeHidden();
    await expect(html).not.toHaveClass(/hot-nv-scroll-lock/);

    await page.mouse.wheel(0, 600);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  });

  test('reserves the scrollbar gutter only when the page shows a classic scrollbar', async({ page, baseURL }) => {
    // Playwright's Chromium hides scrollbars, so a 15px classic scrollbar is simulated by
    // making the root report 15px less than the window, the measure the script reads.
    await page.addInitScript(() => {
      // Patched on the prototype, because the root element may not exist yet when this runs.
      const native = Object.getOwnPropertyDescriptor(Element.prototype, 'clientWidth')!;

      Object.defineProperty(Element.prototype, 'clientWidth', {
        configurable: true,
        get(this: Element) {
          const width = native.get!.call(this) as number;

          return this === document.documentElement ? width - 15 : width;
        },
      });
    });
    await openDialog(page, baseURL);

    const html = page.locator('html');

    await expect(html).toHaveClass(/hot-nv-scroll-lock--gutter/);
    expect(await html.evaluate(element => getComputedStyle(element).scrollbarGutter)).toBe('stable');

    await page.keyboard.press('Escape');
    await expect(html).not.toHaveClass(/hot-nv-scroll-lock/);
    expect(await html.evaluate(element => getComputedStyle(element).scrollbarGutter)).toBe('auto');
  });

  test('draws its backdrop with the docs overlay color in both themes', async({ page, baseURL }) => {
    await openDialog(page, baseURL);

    // Starlight sets the overlay variable on `::backdrop` itself, so the docs value has to be set there too.
    const backdropColor = () => page.evaluate(() => {
      const dialog = document.querySelector('dialog[open]') as HTMLElement;
      const probe = document.createElement('div');

      probe.style.background = getComputedStyle(dialog, '::backdrop').backgroundColor;
      document.body.append(probe);

      const resolved = getComputedStyle(probe).backgroundColor;

      probe.remove();

      return resolved;
    });
    const expected = (token: string) => page.evaluate((value) => {
      const probe = document.createElement('div');

      probe.style.background = value;
      document.body.append(probe);

      const resolved = getComputedStyle(probe).backgroundColor;

      probe.remove();

      return resolved;
    }, token);

    for (const [theme, token] of [['dark', 'oklch(24% 0 0 / 0.7)'], ['light', 'oklch(84% 0 0 / 0.7)']]) {
      await page.evaluate(value => document.documentElement.setAttribute('data-theme', value), theme);
      expect(await backdropColor()).toBe(await expected(token));
    }
  });

  test('keeps the same visual order and Tab order of its actions on a narrow screen', async({ page, baseURL }) => {
    await page.setViewportSize({ width: 320, height: 640 });

    const current = await openDialog(page, baseURL);
    const dialog = page.getByRole('dialog', { name: DIALOG_NAME });
    const compareLink = dialog.getByRole('link', { name: `See what changed between ${current} and ${LATEST}` });
    const switchLink = dialog.getByRole('link', { name: `Switch to ${LATEST}` });
    const stay = dialog.getByRole('button', { name: `Stay on version ${current}`, exact: true });

    const [compareBox, switchBox, stayBox] = await Promise.all([compareLink, switchLink, stay].map(el => el.boundingBox()));

    // The actions are in one column, and each is drawn below the one before it in the DOM.
    expect(compareBox!.y).toBeLessThan(switchBox!.y);
    expect(switchBox!.y).toBeLessThan(stayBox!.y);

    await expect(switchLink).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(stay).toBeFocused();
  });

  for (const prefix of ['react-data-grid', 'angular-data-grid', 'vue-data-grid']) {
    test(`links to the ${prefix} docs from the banner and the popup`, async({ page, baseURL }) => {
      const current = await openDialog(page, baseURL, `/${prefix}/`);
      const dialog = page.getByRole('dialog', { name: DIALOG_NAME });

      await expectBanner(page, current, prefix);
      await expect(dialog.getByRole('link', { name: `Switch to ${LATEST}` }))
        .toHaveAttribute('href', `https://handsontable.com/docs/${prefix}/`);

      const compareHref = new URL(await dialog
        .getByRole('link', { name: `See what changed between ${current} and ${LATEST}` })
        .getAttribute('href') as string);

      expect(compareHref.origin + compareHref.pathname)
        .toBe(`https://handsontable.com/docs/${prefix}/changes-between-versions/`);
      expect(compareHref.searchParams.get('from')).toBe(current);
      expect(compareHref.searchParams.get('to')).toBe(LATEST);
    });
  }

  test('a dismissal of another version pair does not suppress it, and expired or replaced ones are dropped', async({ page, baseURL }) => {
    const now = Date.now();

    const seeded = JSON.stringify({
      // An earlier pair for the same latest.
      '1.0->99.0': now - DAY_MS,
      // One for a latest that was replaced since.
      '1.0->50.0': now - DAY_MS,
      // One for the same latest that has expired.
      '2.0->99.0': now - 8 * DAY_MS,
    });

    // Seeds the top frame only: the script also runs in the page's same-origin iframes, and one that
    // loads after the popup closed would overwrite the stored close with the seed.
    await page.addInitScript(([key, value]) => {
      if (window === window.top) window.localStorage.setItem(key, value);
    }, [DISMISS_KEY, seeded]);

    const current = await openDialog(page, baseURL);

    await page.keyboard.press('Escape');
    await expectStoredPairs(page, ['1.0->99.0', `${current}->${LATEST}`], now, [`${current}->${LATEST}`]);

    // The earlier pair keeps its own time, and this one is new.
    const stored = await readStored(page) as Record<string, number>;

    expect(stored['1.0->99.0']).toBe(now - DAY_MS);
    expect(stored[`${current}->${LATEST}`]).toBeGreaterThanOrEqual(now);
  });

  test('a stored pair for this version keeps it closed for 7 days', async({ page, baseURL }) => {
    const current = await learnCurrent(page, baseURL, answer);
    const pair = `${current}->${LATEST}`;

    for (const closedAgo of [60 * 1000, 6 * DAY_MS]) {
      await reloadWithStored(page, answer, JSON.stringify({ [pair]: Date.now() - closedAgo, '1.0->99.0': Date.now() }));
      await expectBanner(page, current);
      await expect(page.getByRole('dialog', { name: DIALOG_NAME })).toBeHidden();
    }
  });

  test('a stored pair older than 7 days no longer keeps it closed', async({ page, baseURL }) => {
    const current = await learnCurrent(page, baseURL, answer);
    const since = Date.now();

    await reloadWithStored(page, answer, JSON.stringify({ [`${current}->${LATEST}`]: Date.now() - 8 * DAY_MS }));
    await expect(page.getByRole('dialog', { name: DIALOG_NAME })).toBeVisible();

    // The expired time is replaced by the new close.
    await page.keyboard.press('Escape');
    await expectStoredPairs(page, [`${current}->${LATEST}`], since);
  });

  test('an unreadable stored value is ignored and replaced', async({ page, baseURL }) => {
    const current = await learnCurrent(page, baseURL, answer);
    const pair = `${current}->${LATEST}`;

    for (const stored of [
      '{not json',
      '["1.0->99.0"]',
      '"text"',
      'null',
      // The format of an earlier build: a bare string, which is not JSON.
      pair,
      // Not a time.
      JSON.stringify({ [pair]: 'yes' }),
      JSON.stringify({ [pair]: null }),
    ]) {
      const since = Date.now();

      await reloadWithStored(page, answer, stored);
      await expect(page.getByRole('dialog', { name: DIALOG_NAME })).toBeVisible();
      await page.keyboard.press('Escape');
      await expectStoredPairs(page, [pair], since);
    }
  });

  test('does not open when the latest version is this build\'s own', async({ page, baseURL }) => {
    const current = await learnCurrent(page, baseURL, answer);

    answer.latest = current;
    await reloadPage(page);

    // The page script records the live answer it acted on, so the checks below run after it.
    await expect(page.locator(BANNER)).toHaveAttribute('data-live-latest', current);
    await expect(page.locator(BANNER)).toBeHidden();
    await expect(page.getByRole('dialog', { name: DIALOG_NAME })).toBeHidden();
    expect(await readStored(page)).toBeNull();

    // The popup's text is not part of the page until it opens.
    await expect(page.locator(DIALOG)).toHaveCount(0);
    await expect(page.getByText(DIALOG_NAME)).toHaveCount(0);
    expect(await page.evaluate(() => document.body.innerText)).not.toContain(DIALOG_NAME);
  });

  test('does not open while a control has the focus, and records no dismissal', async({ page, baseURL }) => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    // Held back until the reader has focused a control.
    await page.unroute(COMMON_JSON);
    await stubCommonJson(page, answer, gate);
    await page.goto(`${baseURL}${PAGE}`);
    // The reader starts typing before the answer arrives.
    await page.evaluate(() => {
      const input = document.createElement('input');

      input.id = 'reader-input';
      document.body.append(input);
      input.focus();
    });
    release();

    await expectBanner(page, await currentMinor(page));
    await expect(page.getByRole('dialog', { name: DIALOG_NAME })).toBeHidden();
    await expect(page.locator('#reader-input')).toBeFocused();
    expect(await readStored(page)).toBeNull();
  });

  test('does not open while the visitor has not answered the consent banner, not even after the answer', async({ page, baseURL }) => {
    // A first-time visitor: no stored answer, and Cookiebot reports none yet.
    await page.context().clearCookies({ name: 'CookieConsent' });
    await stubCookiebot(page, false);
    await openPage(page, baseURL);

    const current = await currentMinor(page);

    // The banner shows once the page script has acted on the answer.
    await expectBanner(page, current);
    await expect(page.getByRole('dialog', { name: DIALOG_NAME })).toBeHidden();
    expect(await readStored(page)).toBeNull();

    // Cookiebot answers during the visitor's first click, and a popup opened then would cover it.
    // A listener would open it inside this call, before it returns.
    await page.evaluate(() => {
      (window as any).Cookiebot.hasResponse = true;
      window.dispatchEvent(new Event('CookiebotOnAccept'));
    });
    await expect(page.getByRole('dialog', { name: DIALOG_NAME })).toBeHidden();
    expect(await readStored(page)).toBeNull();
  });

  test('opens for a returning visitor while Cookiebot still reports no answer', async({ page, baseURL }) => {
    // The real script reports `hasResponse: false` for about two seconds on every load, also when the
    // `CookieConsent` cookie (set in the top-level beforeEach) holds an earlier answer.
    await stubCookiebot(page, false);
    await openPage(page, baseURL);

    await expect(page.getByRole('dialog', { name: DIALOG_NAME })).toBeVisible();
  });
});

test.describe('Newer-version popup in an automated browser', () => {
  test('shows the banner but never opens the popup', async({ page, baseURL }) => {
    await stubCommonJson(page, { latest: LATEST });
    await openPage(page, baseURL);

    // Playwright's browser reports `navigator.webdriver`, as every automation does.
    expect(await page.evaluate(() => navigator.webdriver)).toBe(true);

    await expectBanner(page, await currentMinor(page));
    await expect(page.getByRole('dialog', { name: DIALOG_NAME })).toBeHidden();
    await expect(page.locator(DIALOG)).toHaveCount(0);
    expect(await readStored(page)).toBeNull();
  });
});
