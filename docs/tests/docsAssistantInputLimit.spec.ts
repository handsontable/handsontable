import { test, expect, type Page } from '@playwright/test';

/**
 * Docs assistant input limit (SU-1353).
 *
 * The input accepts 8,000 characters. A counter shows from 7,000 and describes the input, and a
 * status message says when the limit is near or reached. Nothing is sent, so the tests need no backend.
 */

const PAGE = '/javascript-data-grid/';
const LIMIT_NOTICE = 'Character limit reached. Longer text is cut off.';
const NEAR_LIMIT_NOTICE = 'You are close to the limit of 8,000 characters.';

// Mirror the cookie setup used by the other docs E2E tests.
test.beforeEach(async ({ page, baseURL }) => {
  const url = new URL(baseURL?.toString() || 'http://localhost');

  await page.context().addCookies([
    {
      name: 'CookieConsent',
      value: '-2',
      domain: url.hostname,
      path: '/',
      expires: -1,
      httpOnly: false,
      secure: false,
      sameSite: 'Lax',
    },
    {
      name: '70d6d6e3-3a3e-4392-a095-5fe2a6b8bd70',
      value: process.env.PASS_COOKIE ?? '',
      domain: 'dev.handsontable.com',
      path: '/',
      expires: -1,
      httpOnly: false,
      secure: false,
      sameSite: 'Lax',
    },
  ]);
  await page.setViewportSize({ width: 1440, height: 900 });
});

/**
 * Opens the panel and returns its input.
 */
async function openInput(page: Page, baseURL: string | undefined) {
  await page.addInitScript(() => {
    try {
      localStorage.setItem('hot-docs-chat-open', 'true');
    } catch {
      // localStorage may be unavailable; the widget defaults to closed.
    }
  });
  await page.goto(`${baseURL}${PAGE}`);
  await page.waitForLoadState('load');
  await page.evaluate(() => window.docsAssistantEnsureMounted?.());
  await expect(page.locator('.da-panel')).toHaveAttribute('data-open', 'true');

  return page.getByRole('textbox', { name: 'Ask a question' });
}

test('shows the counter from 7,000 characters and describes the input with it', async ({ page, baseURL }) => {
  const input = await openInput(page, baseURL);

  await input.fill('a'.repeat(6999));
  await expect(page.locator('#da-input-count')).toHaveCount(0);

  await input.press('End');
  await input.press('a');

  await expect(input).toHaveAccessibleDescription('7,000 / 8,000 characters');
});

test('stops typing at 8,000 characters and announces the limit', async ({ page, baseURL }) => {
  const input = await openInput(page, baseURL);
  const notice = page.getByRole('status').filter({ hasText: LIMIT_NOTICE });

  await input.fill('a'.repeat(7999));
  await expect(notice).toHaveCount(0);

  await input.press('End');
  await input.pressSequentially('bc');

  await expect(input).toHaveValue(`${'a'.repeat(7999)}b`);
  await expect(notice).toBeVisible();
});

test('announces the limit when the next character does not fit', async ({ page, baseURL }) => {
  const input = await openInput(page, baseURL);
  const notice = page.getByRole('status').filter({ hasText: LIMIT_NOTICE });

  await input.fill('a'.repeat(7999));
  await input.press('End');
  // The emoji is two UTF-16 units, so the browser drops it and the length stays 7,999.
  await page.keyboard.insertText('😀');

  await expect(input).toHaveValue('a'.repeat(7999));
  await expect(notice).toBeVisible();

  await input.press('Backspace');
  await expect(notice).toHaveCount(0);
});

test('announces once that the limit is near', async ({ page, baseURL }) => {
  const input = await openInput(page, baseURL);
  const warning = page.getByRole('status').filter({ hasText: NEAR_LIMIT_NOTICE });

  await input.fill('a'.repeat(6999));
  await expect(warning).toHaveCount(0);

  await input.press('End');
  await input.press('a');

  await expect(warning).toHaveText(NEAR_LIMIT_NOTICE);
});
