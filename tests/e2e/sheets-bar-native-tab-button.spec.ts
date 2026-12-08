import type { Page } from '@playwright/test';
import { test, expect, THEMES_TAG, CROSS_BROWSER_TAG } from '../fixtures/test';
import { SheetsBarUiPage } from '../fixtures/pages/SheetsBarUiPage';

/**
 * A sheet tab is a native `<button type="button">`: the platform gives it the button role, its
 * Enter and Space activation, and its name from the sheet name inside it, with no `role` attribute
 * of its own. The bar's own Enter and Space shortcut runs the activation and prevents the key's
 * default, so the button's native `click` never runs a second activation. A rename swaps the button
 * for a `div`, because an `<input>` may not sit inside a `<button>`.
 */
const DIRECTIONS = [
  { name: 'ltr', rtl: false, next: 'ArrowRight' },
  { name: 'rtl', rtl: true, next: 'ArrowLeft' },
] as const;

/**
 * Waits two animation frames, so a second activation the browser queued behind a key has run.
 * Used only beside a positive assertion on the first activation in the same test.
 */
async function settle(page: Page): Promise<void> {
  await page.evaluate(() => new Promise<void>((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  }));
}

for (const direction of DIRECTIONS) {
  test.describe(`native sheet tab buttons (${direction.name})`, { tag: [THEMES_TAG, CROSS_BROWSER_TAG] }, () => {
    let fixture: SheetsBarUiPage;

    test.beforeEach(async({ page, theme, bundle }) => {
      fixture = new SheetsBarUiPage(page, theme, bundle);

      await fixture.goto({ rtl: direction.rtl, tabNames: ['Budget', 'Report', 'Notes'] });
      await page.evaluate(() => {
        const hot = (window as any).hot;

        (window as any).htTabChanges = [];
        hot.addHook('afterSheetTabChange', (from: number, to: number) => {
          (window as any).htTabChanges.push(to);
        });
      });
    });

    const tabChanges = (page: Page) =>
      page.evaluate(() => (window as any).htTabChanges.length as number);

    test('every tab is a button with no role attribute, named by its sheet', async() => {
      for (const [index, name] of ['Budget', 'Report', 'Notes'].entries()) {
        await expect(fixture.tab(index)).toHaveJSProperty('tagName', 'BUTTON');
        await expect(fixture.tab(index)).toHaveJSProperty('type', 'button');
        await expect(fixture.tab(index)).not.toHaveAttribute('role', /./);
        await expect(fixture.tab(index)).toHaveRole('button');
        await expect(fixture.tab(index)).toHaveAccessibleName(name);
      }
    });

    for (const key of ['Enter', 'Space'] as const) {
      test(`${key} on another tab switches to its sheet once and opens no menu`, async({ page }) => {
        await fixture.activeTab.focus();
        await page.keyboard.press(direction.next);
        await expect(fixture.tab(1)).toBeFocused();

        await page.keyboard.press(key);

        await expect.poll(() => tabChanges(page)).toBe(1);
        await expect(fixture.tab(1)).toHaveClass(/ht-sheets-bar__tab--active/);

        // A native `click` after the switch would land on what is now the active tab and open its menu.
        await settle(page);

        expect(await tabChanges(page)).toBe(1);
        await expect(fixture.openMenu).toHaveCount(0);
      });

      test(`${key} on the active tab opens its menu and keeps it open`, async({ page }) => {
        await fixture.activeTab.focus();
        await page.keyboard.press(key);

        await expect(fixture.openMenu).toHaveCount(1);

        // A second activation would close the menu again, or run its first item.
        await settle(page);

        await expect(fixture.openMenu).toHaveCount(1);
        expect(await tabChanges(page)).toBe(0);
      });
    }

    test('the arrow keys move the focus along the tab buttons', async({ page }) => {
      await fixture.activeTab.focus();
      await page.keyboard.press(direction.next);

      await expect(fixture.tab(1)).toBeFocused();
      await expect(fixture.tab(1)).toHaveAttribute('tabindex', '0');
      await expect(fixture.tab(0)).toHaveAttribute('tabindex', '-1');
    });

    test('a mouse click on a tab leaves the focus on it, so the arrow keys go on from there', async({ page }) => {
      await fixture.label(1).click();

      await expect(fixture.tab(1)).toHaveClass(/ht-sheets-bar__tab--active/);
      await expect(fixture.tab(1)).toBeFocused();

      await page.keyboard.press(direction.next);

      await expect(fixture.tab(2)).toBeFocused();
    });

    test('a click with no key (a screen reader activation) switches the sheet once', async({ page }) => {
      await page.evaluate(() => {
        (document.querySelectorAll('.ht-sheets-bar__tab')[2] as HTMLButtonElement).click();
      });

      await expect.poll(() => tabChanges(page)).toBe(1);
      await expect(fixture.tab(2)).toHaveClass(/ht-sheets-bar__tab--active/);

      await settle(page);

      expect(await tabChanges(page)).toBe(1);
      await expect(fixture.openMenu).toHaveCount(0);
    });

    test('the rename element stands where the button stood, and the button comes back to the same box',
      async({ page }) => {
        const readBox = () => page.evaluate(() => {
          const tab = document.querySelector('.ht-sheets-bar__tab[data-sheet-id]') as HTMLElement;
          const { x, y, width, height } = tab.getBoundingClientRect();

          return { tag: tab.tagName, x, y, width, height };
        });
        const before = await readBox();

        await fixture.label(0).dblclick();
        await expect(fixture.renameInput).toBeFocused();

        const during = await readBox();

        expect(during.tag).toBe('DIV');
        expect({ y: during.y, height: during.height }).toEqual({ y: before.y, height: before.height });

        await page.keyboard.press('Escape');
        await expect(fixture.tab(0)).toHaveJSProperty('tagName', 'BUTTON');

        expect(await readBox()).toEqual(before);
      });

    for (const key of ['Enter', 'Escape'] as const) {
      test(`a rename holds its field outside any button, and ${key} gives the focus back to the tab button`,
        async({ page }) => {
          await fixture.label(0).dblclick();
          await expect(fixture.renameInput).toBeFocused();

          await expect(fixture.tab(0)).toHaveJSProperty('tagName', 'DIV');
          expect(await page.evaluate(() => document.activeElement?.closest('button') ?? null)).toBeNull();

          await page.keyboard.press(key);

          await expect(fixture.renameInput).toHaveCount(0);
          await expect(fixture.tab(0)).toHaveJSProperty('tagName', 'BUTTON');
          await expect(fixture.tab(0)).toBeFocused();
        });
    }
  });
}
