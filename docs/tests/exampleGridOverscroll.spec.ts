import { test, expect } from '@playwright/test';

/**
 * Fails when the docs styles change the `overscroll-behavior` of the grids in examples.
 *
 * A touchpad swipe past the edge of a grid must not go Back. The grid takes care of that itself, by
 * canceling the wheel. `overscroll-behavior-x: contain` on the holders looks like a shortcut and is not:
 * Chromium then drops the whole wheel once it has any sideways part, so a slightly diagonal swipe over a
 * grid at its top or bottom edge no longer scrolls the page. Safari goes Back in spite of it.
 *
 * This asserts the property on the element the browser reads it from: the master `.wtHolder`, the scroll
 * container of each grid.
 */

const PAGES = [
  { prefix: 'js', path: '/javascript-data-grid/row-height' },
  { prefix: 'react', path: '/react-data-grid/row-height' },
];

test.beforeEach(async({ page, baseURL }) => {
  const url = new URL(baseURL?.toString() || '');
  const extractedDomain = url.hostname;

  await page.context().addCookies([
    {
      name: 'CookieConsent',
      value: '-2',
      domain: extractedDomain,
      path: '/',
      expires: -1,
      httpOnly: false,
      secure: false,
      sameSite: 'Lax',
    },
    {
      name: '70d6d6e3-3a3e-4392-a095-5fe2a6b8bd70',
      value: process.env.PASS_COOKIE ? process.env.PASS_COOKIE : '',
      domain: 'dev.handsontable.com',
      path: '/',
      expires: -1,
      httpOnly: false,
      secure: false,
      sameSite: 'Lax',
    },
  ]);
});

PAGES.forEach(({ prefix, path }) => {
  test(`${prefix}: example grids keep the default overscroll behavior`, async({ page, baseURL }) => {
    await page.goto(`${baseURL}${path}`);
    await expect(page.getByText('We are verifying your connection')).toHaveCount(0, { timeout: 30000 });
    await expect(page.getByText('Page not found (404)')).toHaveCount(0);
    await expect(page.getByText('Password protected site')).toHaveCount(0);
    await expect(page.locator('.hot-example-preview--loading')).toHaveCount(0, { timeout: 30000 });

    const holders = page.locator('.hot-example-preview .ht_master .wtHolder');

    await expect(holders.first()).toBeAttached();

    const overscroll = await holders.evaluateAll(elements => elements.map((element) => {
      const style = getComputedStyle(element);

      return { x: style.overscrollBehaviorX, y: style.overscrollBehaviorY };
    }));

    expect(overscroll.length).toBeGreaterThan(0);
    expect(overscroll, `every example grid on ${path}`).toEqual(overscroll.map(() => ({ x: 'auto', y: 'auto' })));
  });
});
