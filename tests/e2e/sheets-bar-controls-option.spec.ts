import { test, expect, THEMES_TAG, CROSS_BROWSER_TAG } from '../fixtures/test';
import { SheetsBarPage } from '../fixtures/pages/SheetsBarPage';

/**
 * Tells whether the focus sits on one of the bar's "+" or "≡" buttons.
 */
async function focusOnControls(bar: SheetsBarPage): Promise<boolean> {
  return bar.page.evaluate(() => Boolean(document.activeElement?.closest('.ht-sheets-bar__controls')));
}

/**
 * Tells whether the engine leaves buttons out of the Tab order. Safari does unless the user turned it
 * on, and Playwright's WebKit does the same on macOS; on the Linux runner it stops on
 * buttons. The native Tab steps between a button and a tab are left out there.
 */
function skipsButtonsOnTab(browserName: string): boolean {
  return browserName === 'webkit' && process.platform === 'darwin';
}

/**
 * The names of the workbook's sheets, in tab order.
 */
async function sheetNames(bar: SheetsBarPage): Promise<string[]> {
  return bar.page.evaluate(() => (window as never as { hot: any }).hot.getPlugin('sheetsBar')
    .getSheets()
    .map((sheet: { name: string }) => sheet.name));
}

test.describe('sheets bar `controls` option', { tag: [THEMES_TAG, CROSS_BROWSER_TAG] }, () => {
  test('`{ addSheet: false }` hides "+" and keeps "≡" in the Tab order before the tabs', async({
    page, theme, bundle, browserName,
  }) => {
    const bar = new SheetsBarPage(page, theme, bundle);

    await bar.goto();
    await bar.setControls({ addSheet: false });

    await expect(bar.addButton).toBeHidden();
    await expect(bar.allButton).toBeVisible();

    if (!skipsButtonsOnTab(browserName)) {
      await bar.tab(0).focus();
      await page.keyboard.press('Shift+Tab');
      await expect(bar.allButton).toBeFocused();

      await page.keyboard.press('Shift+Tab');
      expect(await focusOnControls(bar)).toBe(false);

      await bar.allButton.focus();
      await page.keyboard.press('Tab');
      await expect(bar.tab(0)).toBeFocused();
    }

    await bar.allButton.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('menu', { name: 'All sheets' })).toBeVisible();
  });

  test('`{ allSheets: false }` hides "≡" and keeps "+" in the Tab order before the tabs', async({
    page, theme, bundle, browserName,
  }) => {
    const bar = new SheetsBarPage(page, theme, bundle);

    await bar.goto();
    await bar.setControls({ allSheets: false });

    await expect(bar.allButton).toBeHidden();
    await expect(bar.addButton).toBeVisible();

    if (!skipsButtonsOnTab(browserName)) {
      await bar.tab(0).focus();
      await page.keyboard.press('Shift+Tab');
      await expect(bar.addButton).toBeFocused();

      await page.keyboard.press('Tab');
      await expect(bar.tab(0)).toBeFocused();
    }

    await bar.addButton.focus();
    await page.keyboard.press('Enter');
    await expect.poll(async() => (await sheetNames(bar)).length).toBe(4);
  });

  test('an object that hides both buttons leaves no control to Tab to', async({ page, theme, bundle }) => {
    const bar = new SheetsBarPage(page, theme, bundle);

    await bar.goto();
    await bar.setControls({ addSheet: false, allSheets: false });

    await expect(bar.addButton).toBeHidden();
    await expect(bar.allButton).toBeHidden();
    await expect(bar.bar.locator('.ht-sheets-bar__controls')).toBeHidden();

    await bar.tab(0).focus();
    await page.keyboard.press('Shift+Tab');
    expect(await focusOnControls(bar)).toBe(false);
  });

  test('a hidden "+" keeps `addSheet()` working, and a later change shows it again', async({
    page, theme, bundle,
  }) => {
    const bar = new SheetsBarPage(page, theme, bundle);

    await bar.goto();
    await bar.setControls({ addSheet: false });
    await page.evaluate(() => (window as never as { hot: any }).hot.getPlugin('sheetsBar').addSheet('Delta'));

    await expect(bar.tabByName('Delta')).toBeVisible();
    await expect(bar.addButton).toBeHidden();

    await bar.setControls({ addSheet: true });

    await expect(bar.addButton).toBeVisible();
    await expect(bar.allButton).toBeVisible();
    expect(await sheetNames(bar)).toEqual(['Alpha', 'Beta', 'Gamma', 'Delta']);
  });
});
