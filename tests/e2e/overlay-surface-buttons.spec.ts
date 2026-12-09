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

/**
 * Opens the notification fixture with one persistent toast whose "Undo" action counts its runs, and selects
 * cell (0, 0).
 *
 * @param {NotificationStatesPage} grid The page object.
 * @param {'ltr' | 'rtl'} dir The layout direction.
 */
async function showUndoToast(grid: NotificationStatesPage, dir: 'ltr' | 'rtl'): Promise<void> {
  await grid.goto('bottom-end', dir);
  await grid.showOnlyCountedUndoToast();
  expect(await grid.focusCell(0, 0)).toBe(true);
}

/**
 * Switches the grid to a theme other than the one it runs on, through `hot.useTheme()`, after the target
 * theme's stylesheet has loaded. It lives in this spec, which declares the theme axis, so the shared
 * notification page object names no theme class.
 *
 * @param {Page} page The page.
 */
async function switchToAnotherTheme(page: Page): Promise<void> {
  await page.evaluate(async() => {
    const { hot } = window as unknown as {
      hot: { getCurrentThemeName(): string | undefined; useTheme(name: string): void };
    };
    const current = hot.getCurrentThemeName();
    const target = ['ht-theme-main', 'ht-theme-horizon', 'ht-theme-classic'].find(name => name !== current)!;
    const link = document.createElement('link');

    link.rel = 'stylesheet';
    link.href = `/handsontable/styles/${target}.min.css`;
    await new Promise<void>((resolve, reject) => {
      link.onload = () => resolve();
      link.onerror = () => reject(new Error(`The stylesheet of ${target} did not load`));
      document.head.appendChild(link);
    });
    hot.useTheme(target);
  });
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
    test(`a toast's action is named by its text and runs once per Enter or Space (${dir})`, async({
      page, theme, bundle,
    }) => {
      const grid = new NotificationStatesPage(page, theme, bundle);

      await showUndoToast(grid, dir);

      const undo = grid.toast.getByRole('button', { name: 'Undo', exact: true });

      await expect(undo).toBeVisible();
      // F6 moves the focus into the region, onto the first control of the newest toast.
      await page.keyboard.press('F6');
      await expect(undo).toBeFocused();

      await page.keyboard.press('Enter');
      await expect.poll(() => presses(page)).toEqual({ undo: 1 });
      await expect(undo).toBeFocused();

      // Space is the button's own key: it runs the action and opens no cell editor.
      await page.keyboard.press('Space');
      await expect.poll(() => presses(page)).toEqual({ undo: 2 });
      await expect(undo).toBeFocused();
      expect(await grid.editorState()).toEqual({ opened: false, text: null, cell: 'Company 0' });
    });
  }

  for (const dir of ['ltr', 'rtl'] as const) {
    test(`a host rule on a button sizes neither the toast's close nor its body (${dir})`, async({
      page, theme, bundle,
    }) => {
      const grid = new NotificationStatesPage(page, theme, bundle);

      await showUndoToast(grid, dir);

      const close = grid.toast.getByRole('button', { name: dir === 'rtl' ? 'إغلاق' : 'Close', exact: true });

      await expect(close).toBeVisible();

      const body = grid.toast.locator('.ht-notification__body');
      const bodyWidth = await body.evaluate(el => el.getBoundingClientRect().width);

      // A host rule on the button reaches every button that sets no size of its own. The close must keep
      // its 24px square, or it stretches across the toast and squeezes the body to nothing. The rules
      // weigh up to (0,2,1), so a size set with one class alone would lose to them.
      await page.addStyleTag({
        content: [
          'button { width: 100%; height: 60px; }',
          '.handsontable button { width: 100%; height: 60px; }',
          '.handsontable button[type="button"] { width: 100%; height: 60px; }',
        ].join('\n'),
      });

      await expect.poll(() => close.evaluate((el) => {
        const { width, height } = el.getBoundingClientRect();

        return { width, height };
      })).toEqual({ width: 24, height: 24 });
      expect(await body.evaluate(el => el.getBoundingClientRect().width)).toBe(bodyWidth);
    });

    test(`a letter typed on a toast's action stays out of the selected cell (${dir})`, async({
      page, theme, bundle,
    }) => {
      const grid = new NotificationStatesPage(page, theme, bundle);

      await showUndoToast(grid, dir);

      const undo = grid.toast.getByRole('button', { name: 'Undo', exact: true });

      await expect(undo).toBeVisible();
      await page.keyboard.press('F6');
      await expect(undo).toBeFocused();

      await page.keyboard.press('x');
      await expect(undo).toBeFocused();
      expect(await grid.editorState()).toEqual({ opened: false, text: null, cell: 'Company 0' });
      expect(await presses(page)).toEqual({ undo: 0 });

      // Positive control: back in the grid, the same letter opens the editor of the selected cell.
      await page.keyboard.press('Escape');
      await expect(undo).not.toBeFocused();
      expect(await grid.selected()).toEqual([[0, 0, 0, 0]]);
      await page.keyboard.press('x');
      await expect.poll(() => grid.editorState()).toEqual({ opened: true, text: 'x', cell: 'Company 0' });
    });
  }

  for (const dir of ['ltr', 'rtl'] as const) {
    test(`a toast's close button is named, keeps one icon across a theme change, and closes on Space (${dir})`, async({
      page, theme, bundle,
    }) => {
      const grid = new NotificationStatesPage(page, theme, bundle);

      await showUndoToast(grid, dir);

      const undo = grid.toast.getByRole('button', { name: 'Undo', exact: true });
      // The RTL fixture runs in the ar-AR language pack, which translates the close label.
      const close = grid.toast.getByRole('button', { name: dir === 'rtl' ? 'إغلاق' : 'Close', exact: true });
      const iconClasses = ['ht-button__icon', 'ht-icon', 'ht-icon-chip-close', 'ht-notification__close-icon'];

      await expect(close).toBeVisible();
      await expect(close).toHaveClass(/ht-button--ghost/);
      expect(await grid.closeIconClasses()).toEqual([iconClasses]);

      // A theme change re-syncs the icon and leaves one. A class-name theme keeps the element as it is, so the
      // classes of a rebuilt icon are pinned by the unit tests of `refreshIcons()`.
      await switchToAnotherTheme(page);
      await expect.poll(() => grid.closeIconClasses()).toEqual([iconClasses]);

      // The close follows the action in the Tab order, and Space on it closes the toast.
      await page.keyboard.press('F6');
      await expect(undo).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(close).toBeFocused();
      // The base button takes every outline off with `!important`; the ghost variant puts the focus ring back.
      await expect(close).toHaveCSS('outline-style', 'solid');
      await expect(close).toHaveCSS('outline-width', '2px');
      await page.keyboard.press('Space');
      await expect(grid.toast).toHaveCount(0);
      expect(await presses(page)).toEqual({ undo: 0 });
      expect(await grid.editorState()).toEqual({ opened: false, text: null, cell: 'Company 0' });
    });
  }
});
