import { type Page } from '@playwright/test';
import { test, expect, THEMES_TAG } from '../fixtures/test';
import { DialogStatesPage } from '../fixtures/pages/DialogStatesPage';
import { EmptyDataStateLayoutPage } from '../fixtures/pages/EmptyDataStateLayoutPage';
import { NotificationStatesPage } from '../fixtures/pages/NotificationStatesPage';

/**
 * The buttons of the dialog, the empty data state, and the notification toasts are built with the
 * shared button control (`utils/ui/controls/button.ts`). Each one is named by its text and runs its
 * action exactly once per key press, from the keyboard alone.
 */

type CountingWindow = Window & { htPresses: Record<string, number> };

/**
 * Reads how many times each counted action ran.
 *
 * @param {Page} page The page.
 * @returns {Promise<Record<string, number>>}
 */
async function presses(page: Page): Promise<Record<string, number>> {
  return page.evaluate(() => ({ ...(window as unknown as CountingWindow).htPresses }));
}

test.describe('overlay surface buttons', { tag: THEMES_TAG }, () => {
  for (const dir of ['ltr', 'rtl'] as const) {
    test(`a confirm dialog's buttons are named by their text and run once per Enter or Space (${dir})`, async({
      page, theme, bundle,
    }) => {
      const dialogPage = new DialogStatesPage(page, theme, bundle);

      await dialogPage.goto({ dir });
      await dialogPage.prepareForNextDialog();
      await page.evaluate(() => {
        const win = window as unknown as CountingWindow & {
          hot: { getPlugin(name: string): { showConfirm(message: string, onOk: () => void, onCancel: () => void): void } };
        };

        win.htPresses = { ok: 0, cancel: 0 };
        // Neither callback closes the dialog, so one dialog takes both presses.
        win.hot.getPlugin('dialog').showConfirm(
          'Confirm', () => { win.htPresses.ok += 1; }, () => { win.htPresses.cancel += 1; },
        );
      });

      const dialog = page.getByRole('alertdialog');
      const cancel = dialog.getByRole('button', { name: 'Cancel', exact: true });
      const ok = dialog.getByRole('button', { name: 'OK', exact: true });

      await expect(cancel).toBeFocused();
      await page.keyboard.press('Enter');
      await expect.poll(() => presses(page)).toEqual({ ok: 0, cancel: 1 });

      await page.keyboard.press('Tab');
      await expect(ok).toBeFocused();
      await page.keyboard.press('Space');
      await expect.poll(() => presses(page)).toEqual({ ok: 1, cancel: 1 });
    });
  }

  const EMPTY_DATA_STATE_TEXT = {
    ltr: { reset: 'Reset filters', noResults: 'No results found', noData: 'No data available' },
    rtl: { reset: 'إعادة تعيين المرشحات', noResults: 'لم يتم العثور على نتائج', noData: 'لا توجد بيانات متاحة' },
  } as const;

  for (const dir of ['ltr', 'rtl'] as const) {
    test(`the empty data state's button is named by its text and runs from the keyboard alone (${dir})`, async({
      page, theme, bundle,
    }) => {
      const edsPage = new EmptyDataStateLayoutPage(page, theme, bundle);
      const text = EMPTY_DATA_STATE_TEXT[dir];

      await edsPage.goto({ dir });
      await edsPage.filterOutEveryValue();
      await expect(edsPage.title).toHaveText(text.noResults);

      const reset = edsPage.button(text.reset);

      // The button's accessible name is its visible text.
      await expect(reset).toHaveAccessibleName(text.reset);
      await expect(reset).toHaveText(text.reset);

      // Tab walks the header stops and reaches the button.
      await edsPage.tabTo(reset);
      await page.keyboard.press('Space');

      await expect(edsPage.title).toHaveText(text.noData);
      expect(await edsPage.filterConditions()).toEqual([]);
    });
  }

  for (const dir of ['ltr', 'rtl'] as const) {
    test(`a toast's action is named by its text and runs once on Enter (${dir})`, async({
      page, theme, bundle,
    }) => {
      const grid = new NotificationStatesPage(page, theme, bundle);

      await grid.goto('bottom-end', dir);
      await page.evaluate(() => {
        const win = window as unknown as CountingWindow & {
          hot: { getPlugin(name: string): { hideAll(): void; showMessage(options: object): string } };
        };

        win.htPresses = { undo: 0 };
        win.hot.getPlugin('notification').hideAll();
        win.hot.getPlugin('notification').showMessage({
          message: 'Row removed.',
          duration: 0,
          actions: [{ label: 'Undo', type: 'primary', callback: () => { win.htPresses.undo += 1; } }],
        });
      });
      expect(await grid.focusCell(0, 0)).toBe(true);

      const undo = grid.toast.getByRole('button', { name: 'Undo', exact: true });

      await expect(undo).toBeVisible();
      // F6 moves the focus into the region, onto the first control of the newest toast.
      await page.keyboard.press('F6');
      await expect(undo).toBeFocused();

      await page.keyboard.press('Enter');
      await expect.poll(() => presses(page)).toEqual({ undo: 1 });
      await expect(undo).toBeFocused();
    });
  }
});
