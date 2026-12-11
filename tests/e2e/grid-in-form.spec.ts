import { test, expect, CROSS_BROWSER_TAG } from '../fixtures/test';
import { GridInFormPage } from '../fixtures/pages/GridInFormPage';

/**
 * A grid placed inside an application's `<form>` must never submit that form. A `<button>` without
 * a `type` is a submit button, so the pagination, empty data state, and dialog buttons carry
 * `type="button"`. The fixture's form has its own submit button, as an application's form does.
 */
test.describe('grid inside a form', { tag: CROSS_BROWSER_TAG }, () => {
  let grid: GridInFormPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new GridInFormPage(page, theme, bundle);
    await grid.goto();
  });

  test('pagination buttons do not submit the form', async({ page }) => {
    await grid.build({
      data: Array.from({ length: 10 }, (_, row) => [`A${row + 1}`, `B${row + 1}`]),
      colHeaders: true,
      pagination: { pageSize: 2 },
    });
    await expect(grid.pageButton('next')).toBeVisible();

    await grid.pageButton('next').click();
    await expect(grid.cellWithText('A3')).toBeVisible();
    await grid.pageButton('last').click();
    await expect(grid.cellWithText('A9')).toBeVisible();

    await grid.pageButton('first').focus();
    await page.keyboard.press('Enter');
    await expect(grid.cellWithText('A1')).toBeVisible();

    expect(await grid.submitCount()).toBe(0);

    for (const name of ['first', 'prev', 'next', 'last'] as const) {
      await expect(grid.pageButton(name)).toHaveAttribute('type', 'button');
    }
  });

  test('empty data state buttons do not submit the form', async() => {
    await grid.build({ data: [], colHeaders: ['Name'], emptyDataState: true }, { emptyDataStateButton: 'Reset' });

    const button = grid.grid().getByRole('button', { name: 'Reset', exact: true });

    await expect(button).toBeVisible();
    await button.click();

    await expect.poll(() => grid.buttonPresses()).toBe(1);
    expect(await grid.submitCount()).toBe(0);
    await expect(button).toHaveAttribute('type', 'button');
  });

  test('dialog confirm buttons do not submit the form', async() => {
    await grid.build({ data: [['A1']], colHeaders: true, dialog: true });
    await expect(grid.cell(0, 0)).toBeVisible();
    await grid.showConfirmDialog('Proceed');

    const button = grid.grid().getByRole('button', { name: 'Proceed', exact: true });

    await expect(button).toBeVisible();
    await button.click();

    await expect.poll(() => grid.buttonPresses()).toBe(1);
    expect(await grid.submitCount()).toBe(0);
    await expect(button).toHaveAttribute('type', 'button');
  });

  // Guards the editor's own handling of Enter, not the button types: the editor cancels the keydown,
  // so the form's implicit submission never starts. The pager is on so the form holds grid buttons
  // in front of its own submit button, which is where a typeless grid button would become the
  // form's default button.
  test('Enter in the multi-select search input is kept from the form', async({ page }) => {
    await grid.build({
      data: [[['Apple']]],
      colHeaders: true,
      pagination: { pageSize: 5 },
      columns: [{ type: 'multiselect', source: ['Apple', 'Banana', 'Cherry'] }],
    });
    await grid.openMultiSelect(0, 0);

    await grid.multiSelectSearch().focus();
    await page.keyboard.type('Ban');
    await page.keyboard.press('Enter');

    expect(await grid.submitCount()).toBe(0);
  });
});

/**
 * The multi-select editor's group and search field are named in the grid's language, and each
 * grid's search field has its own `id`. The group role and its name are ARIA the editor writes only
 * with `ariaTags` on; the search field's name comes from its hidden label either way.
 */
test.describe('multi-select editor names and ids', () => {
  let grid: GridInFormPage;

  const columns = [{ type: 'multiselect', source: ['Apple', 'Banana', 'Cherry'] }];

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new GridInFormPage(page, theme, bundle);
    await grid.goto();
  });

  test('keeps the English names and placeholder', async({ page }) => {
    await grid.build({ data: [[[]]], columns });
    await grid.openMultiSelect(0, 0);

    await expect(page.getByRole('group', { name: 'Select options for A, row 1', exact: true })).toBeVisible();
    await expect(page.getByRole('searchbox', { name: 'Search options for A, row 1', exact: true })).toBeVisible();
    await expect(grid.multiSelectSearch()).toHaveAttribute('placeholder', 'Search...');
  });

  test('names the group and the search field in the grid language', async({ page }) => {
    await grid.build({ data: [[[]]], columns, language: 'pl-PL' });
    await grid.openMultiSelect(0, 0);

    await expect(page.getByRole('group', { name: 'Wybierz opcje dla A, wiersz 1', exact: true })).toBeVisible();
    await expect(page.getByRole('searchbox', { name: 'Szukaj opcji dla A, wiersz 1', exact: true })).toBeVisible();
    await expect(grid.multiSelectSearch()).toHaveAttribute('placeholder', 'Szukaj...');
  });

  test('follows a language changed after the editor was built', async({ page }) => {
    await grid.build({ data: [[[]], [[]]], columns });
    await grid.openMultiSelect(0, 0);
    await expect(page.getByRole('group', { name: 'Select options for A, row 1', exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(grid.multiSelect()).toBeHidden();

    await grid.updateSettings({ language: 'pl-PL' });
    await grid.openMultiSelect(1, 0);

    await expect(page.getByRole('group', { name: 'Wybierz opcje dla A, wiersz 2', exact: true })).toBeVisible();
    await expect(page.getByRole('searchbox', { name: 'Szukaj opcji dla A, wiersz 2', exact: true })).toBeVisible();
    await expect(grid.multiSelectSearch()).toHaveAttribute('placeholder', 'Szukaj...');
  });

  test('writes no group role with ariaTags disabled', async({ page }) => {
    await grid.build({ data: [[[]]], columns, ariaTags: false });
    await grid.build({ data: [[[]]], columns }, { testId: 'grid-2' });

    // The grid with ariaTags on is the positive control of the empty group query.
    await grid.openMultiSelect(0, 0, 'grid-2');
    await expect(grid.grid('grid-2').getByRole('group', { name: 'Select options for A, row 1', exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(grid.multiSelect('grid-2')).toBeHidden();

    await grid.openMultiSelect(0, 0);
    await expect(page.getByRole('searchbox', { name: 'Search options for A, row 1', exact: true })).toBeVisible();
    await expect(grid.grid().getByRole('group')).toHaveCount(0);
  });

  test('gives each grid its own search field id', async({ page }) => {
    await grid.build({ data: [[[]]], columns });
    await grid.build({ data: [[[]]], columns }, { testId: 'grid-2' });

    await grid.openMultiSelect(0, 0);
    await page.keyboard.press('Escape');
    await grid.openMultiSelect(0, 0, 'grid-2');

    const firstId = await grid.multiSelectSearch().getAttribute('id');
    const secondId = await grid.multiSelectSearch('grid-2').getAttribute('id');

    expect(firstId).toBeTruthy();
    expect(secondId).toBeTruthy();
    expect(firstId).not.toBe(secondId);
    expect(await page.locator(`[id="${firstId}"]`).count()).toBe(1);
  });
});
