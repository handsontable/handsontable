import { test, expect, CROSS_BROWSER_TAG } from '../fixtures/test';
import { FiltersMenuKeyboardPage } from '../fixtures/pages/FiltersMenuKeyboardPage';

/**
 * The filter panel is a section of the column menu: a named `fieldset` drawn below the menu items, outside the
 * element with the `menu` role. Until 20.0 its controls were rows of the menu, so form controls sat inside
 * `role="menu"`, which is invalid markup that assistive technology did not announce. The `filters` option picks
 * the parts of the panel (`panel`) and the number of conditions (`conditions`), for the grid and per column, and
 * the `dropdownMenu` list places the panel with the `filters` key.
 */
test.describe('filter panel as a section of the column menu', { tag: CROSS_BROWSER_TAG }, () => {
  let grid: FiltersMenuKeyboardPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new FiltersMenuKeyboardPage(page, theme, bundle);
    await grid.goto();
  });

  test('exposes the panel as a named group beside a named menu, with no form control inside the menu', async({ page }) => {
    await grid.openMenuWithKeyboard(0, 0);

    const popup = page.getByRole('group', { name: 'Column menu', exact: true });
    const items = popup.getByRole('menu', { name: 'Column actions', exact: true });
    const panel = popup.getByRole('group', { name: 'Filters', exact: true });

    await expect(items).toBeVisible();
    await expect(panel).toBeVisible();
    await expect(panel.getByRole('combobox', { name: 'Filter by condition', exact: true })).toBeVisible();
    await expect(panel.getByRole('button', { name: 'OK', exact: true })).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Cancel', exact: true })).toBeVisible();
    // The defect this closes: a control of a form inside an element with the `menu` role.
    await expect(page.locator('[role="menu"]').locator('input, button, select, textarea, [role="combobox"]'))
      .toHaveCount(0);
    await expect(page.locator('[role="menu"] fieldset')).toHaveCount(0);
  });

  test('applies a condition chosen and typed with the keyboard alone', async({ page }) => {
    await grid.openMenuWithKeyboard(0, 0);
    await page.keyboard.press('Tab');
    await expect(grid.conditionSelect(0)).toBeFocused();

    await grid.chooseConditionWithKeyboard('Contains');
    await expect(grid.conditionInput(0)).toBeFocused();
    await page.keyboard.type('zzz-no-such-value');

    // The And/Or choice, the second select, the search input, "Select all", "Select none", the list, then "OK".
    await grid.pressTab(7);
    await expect(grid.okButton).toBeFocused();
    await page.keyboard.press('Enter');

    await expect(grid.menu).toBeHidden();
    await expect(grid.activeFilterHeaders).toHaveCount(1);
    await expect.poll(() => page.evaluate(() => (window as unknown as { hot: { countRows(): number } }).hot
      .countRows())).toBe(0);
  });

  test('draws the parts the `panel` setting lists, and one condition when `conditions` is 1', async({ page }) => {
    await grid.updateSettings('{ filters: { panel: ["byCondition", "buttons"], conditions: 1 } }');
    await grid.openMenuOnly(0, 0);

    await expect(grid.menu.locator('.htFiltersMenuCondition')).toHaveCount(1);
    await expect(grid.menu.locator('.htFiltersMenuValue')).toHaveCount(0);
    await expect(grid.okButton).toBeVisible();

    await page.keyboard.press('Tab');
    await grid.chooseConditionWithKeyboard('Contains');

    // One condition: choosing it shows no operators and no second select.
    await expect(grid.conditionInput(0)).toBeFocused();
    await expect(grid.menu.locator('.htFiltersMenuOperators')).toHaveCount(0);
    await expect(grid.menu.locator('.htFiltersMenuCondition')).toHaveCount(1);

    await page.keyboard.press('Tab');
    await expect(grid.okButton).toBeFocused();
  });

  test('places the panel by the `filters` key of the list, and shows none without it', async() => {
    await grid.updateSettings('{ dropdownMenu: ["col_left", "filters"] }');
    await grid.openMenuOnly(0, 0);

    await expect(grid.menuRows).toHaveCount(1);
    await expect(grid.menu.locator('.htFiltersMenuSection')).toBeVisible();

    await grid.escapeMenu();
    await grid.updateSettings('{ dropdownMenu: ["col_left", "col_right"] }');
    await grid.openMenuOnly(0, 0);

    await expect(grid.menuRows).toHaveCount(2);
    await expect(grid.menu.locator('.htFiltersMenuSection')).toHaveCount(0);
  });

  test('keeps a 19.x list of the deprecated keys working, and warns once that they are deprecated', async({ page }) => {
    const warnings: string[] = [];

    page.on('console', (message) => {
      if (message.type() === 'warning') {
        warnings.push(message.text());
      }
    });

    await grid.updateSettings('{ dropdownMenu: ["col_left", "filter_by_condition", "filter_action_bar"] }');
    await grid.openMenuOnly(0, 0);

    // The keys place the panel and pick its parts: one condition and the buttons, as in 19.x.
    await expect(grid.menuRows).toHaveCount(1);
    await expect(grid.menu.locator('.htFiltersMenuSection')).toBeVisible();
    await expect(grid.menu.locator('.htFiltersMenuSection > div')).toHaveClass([
      /htFiltersMenuCondition/,
      /htFiltersMenuActionBar/,
    ]);
    await expect.poll(() => warnings.filter(text => text.includes('is deprecated')).length).toBe(1);
    expect(warnings.find(text => text.includes('is deprecated'))).toContain('will be removed in 21.0');
    expect(grid.pageErrors).toEqual([]);
  });
});
