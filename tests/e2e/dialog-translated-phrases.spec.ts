import { test, expect, CROSS_BROWSER_TAG } from '../fixtures/test';
import { DialogTranslatedPhrasesPage } from '../fixtures/pages/DialogTranslatedPhrasesPage';

/**
 * The phrases the Dialog plugin shows on its own are read in the grid's language: the accessible name of a
 * content dialog (the default `a11y.ariaLabel`) and the default titles of `showAlert()` and `showConfirm()`,
 * which name those dialogs through `aria-labelledby`. Each test reads the name the accessibility tree computes.
 */
test.describe('dialog translated phrases', { tag: CROSS_BROWSER_TAG }, () => {
  let grid: DialogTranslatedPhrasesPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new DialogTranslatedPhrasesPage(page, theme, bundle);
    await grid.goto();
  });

  test('names a content dialog in the grid language', async({ page }) => {
    await grid.build({ language: 'pl-PL' });

    await grid.callDialog('show', [{ content: 'Treść' }]);

    await expect(page.getByRole('dialog', { name: 'Okno dialogowe', exact: true })).toBeVisible();
  });

  test('keeps the English name on an en-US grid and a custom name as given', async({ page }) => {
    await grid.build({});

    await grid.callDialog('show', [{ content: 'Text' }]);

    await expect(page.getByRole('dialog', { name: 'Dialog', exact: true })).toBeVisible();

    await grid.callDialog('show', [{ content: 'Text', a11y: { ariaLabel: 'Export settings' } }]);

    await expect(page.getByRole('dialog', { name: 'Export settings', exact: true })).toBeVisible();
  });

  test('renames a content dialog when the language changes while it is shown', async({ page }) => {
    await grid.build({});
    await grid.callDialog('show', [{ content: 'Text' }]);
    await expect(page.getByRole('dialog', { name: 'Dialog', exact: true })).toBeVisible();

    await grid.setLanguage('pl-PL');

    await expect(page.getByRole('dialog', { name: 'Okno dialogowe', exact: true })).toBeVisible();
  });

  test('titles an alert and a confirm dialog in the grid language', async({ page }) => {
    await grid.build({ language: 'pl-PL' });

    await grid.callDialog('showAlert', [{ description: 'Zapisano zmiany.' }]);

    await expect(page.getByRole('alertdialog', { name: 'Komunikat', exact: true })).toBeVisible();

    await grid.hideDialog();
    await grid.callDialog('showConfirm', [{ description: 'Usunąć wiersz?' }]);

    await expect(page.getByRole('alertdialog', { name: 'Potwierdzenie', exact: true })).toBeVisible();
  });
});
