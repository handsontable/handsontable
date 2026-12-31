import { test, expect, THEMES_TAG, CROSS_BROWSER_TAG } from '../fixtures/test';
import { FiltersAvailableConditionsPage } from '../fixtures/pages/FiltersAvailableConditionsPage';

/**
 * The "Filter by condition" select of the column menu: a list select of the shared UI layer, a
 * `button` that names its listbox popup. These specs cover what a keyboard and a screen reader user
 * get from it: the names, the roles, and the keys of the control itself.
 *
 * Which conditions a column offers is covered by `filters-available-conditions.spec.ts`; where the list
 * opens by `popup-placement.spec.ts` and `filters-condition-list-viewport.spec.ts`; that it follows its
 * select by `menu-scroll.spec.ts`.
 */
test.describe('filters: the condition select', { tag: [THEMES_TAG, CROSS_BROWSER_TAG] }, () => {
  let grid: FiltersAvailableConditionsPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new FiltersAvailableConditionsPage(page, theme, bundle);
    await grid.goto();
  });

  test('is a combobox named by its section, and its list is a listbox of options', async() => {
    await grid.openMenu('Product');

    const select = grid.menu.getByRole('combobox', { name: 'Filter by condition', exact: true });

    await expect(select).toHaveAttribute('aria-expanded', 'false');
    await expect(select).toHaveText('None');
    // The visible text of the section is for the eye: the select carries the name itself.
    await expect(grid.menu.locator('.htFiltersMenuCondition .htFiltersMenuLabel').first())
      .toHaveAttribute('aria-hidden', 'true');

    await select.click();

    const list = grid.page.getByRole('listbox', { name: 'Filter by condition', exact: true });

    await expect(select).toHaveAttribute('aria-expanded', 'true');
    await expect(select).toHaveAttribute('aria-controls', await list.getAttribute('id') ?? '');
    await expect(list.getByRole('option', { name: 'None', exact: true })).toHaveAttribute('aria-selected', 'true');
    await expect(list.getByRole('option', { name: 'Begins with', exact: true })).toHaveAttribute('aria-selected', 'false');
    // A line between two groups is drawn on an option: the list holds options only.
    await expect(list.locator('> *')).toHaveCount(await list.getByRole('option').count());
    expect(grid.pageErrors).toEqual([]);
  });

  test('names the second select, which has no visible text of its own', async() => {
    await grid.openMenu('Product');
    await grid.openConditionSelect();
    await grid.pickCondition('Begins with');

    await expect(grid.menu.getByRole('combobox', { name: 'Second condition', exact: true })).toBeVisible();
    await expect(grid.menu.getByRole('combobox')).toHaveCount(2);
  });

  test('opens, moves, and chooses with the keys of the control, and keeps the focus on its button', async() => {
    await grid.openMenuWithKeyboard(0);
    await grid.focusConditionSelectWithKeyboard();

    const select = grid.menu.getByRole('combobox', { name: 'Filter by condition', exact: true });
    const list = grid.page.getByRole('listbox', { name: 'Filter by condition', exact: true });
    // The button names the current option a moment after the list opened, so the read is polled.
    const expectCurrent = (label: string) => expect.poll(async() => {
      const id = await select.getAttribute('aria-activedescendant');

      return id === null ? null : grid.page.locator(`[id="${id}"]`).innerText();
    }).toBe(label);

    await grid.page.keyboard.press('ArrowDown');

    await expect(list).toBeVisible();
    await expect(select).toBeFocused();
    await expectCurrent('None');

    await grid.page.keyboard.press('ArrowDown');

    await expectCurrent('Is empty');

    await grid.page.keyboard.press('End');

    await expectCurrent('Does not contain');

    // A typed character moves to the next condition that starts with it.
    await grid.page.keyboard.press('b');

    await expectCurrent('Begins with');

    await grid.page.keyboard.press('Enter');

    await expect(list).toBeHidden();
    await expect(select).toHaveText('Begins with');
    // The value input of the chosen condition takes the focus, and the menu stays open.
    await expect(grid.conditionInputs().first()).toBeFocused();
    await expect(grid.menu).toBeVisible();
    expect(grid.pageErrors).toEqual([]);
  });

  test('moves the focus to the value input when the chosen condition is chosen again, as 19.x did', async() => {
    await grid.openMenuWithKeyboard(0);
    await grid.focusConditionSelectWithKeyboard();

    const select = grid.menu.getByRole('combobox', { name: 'Filter by condition', exact: true });

    await grid.page.keyboard.press('ArrowDown');
    await grid.page.keyboard.press('b');
    await grid.page.keyboard.press('Enter');
    await expect(grid.conditionInputs().first()).toBeFocused();

    // Back to the select, and the same condition again.
    await select.focus();
    await grid.page.keyboard.press('Enter');
    await expect(select).toHaveAttribute('aria-expanded', 'true');
    await grid.page.keyboard.press('Enter');

    await expect(select).toHaveAttribute('aria-expanded', 'false');
    await expect(select).toHaveText('Begins with');
    await expect(grid.conditionInputs().first()).toBeFocused();
    expect(grid.pageErrors).toEqual([]);
  });

  test('closes its list on Escape and leaves the column menu open; a second Escape closes the menu', async() => {
    await grid.openMenuWithKeyboard(0);
    await grid.focusConditionSelectWithKeyboard();

    const select = grid.menu.getByRole('combobox', { name: 'Filter by condition', exact: true });

    await grid.page.keyboard.press('Enter');
    await expect(select).toHaveAttribute('aria-expanded', 'true');

    await grid.page.keyboard.press('ArrowDown');
    await grid.page.keyboard.press('Escape');

    await expect(select).toHaveAttribute('aria-expanded', 'false');
    await expect(select).toHaveText('None');
    await expect(select).toBeFocused();
    await expect(grid.menu).toBeVisible();

    await grid.page.keyboard.press('Escape');

    await expect(grid.menu).toBeHidden();
  });

  test('keeps the arrow keys of an open list away from the grid and the column menu', async() => {
    await grid.openMenuWithKeyboard(0);

    const selectionBefore = await grid.page.evaluate(() => JSON.stringify(window.hot.getSelected()));

    await grid.focusConditionSelectWithKeyboard();
    await grid.page.keyboard.press('Enter');
    await grid.page.keyboard.press('ArrowDown');
    await grid.page.keyboard.press('ArrowDown');
    await grid.page.keyboard.press('ArrowUp');

    expect(await grid.page.evaluate(() => JSON.stringify(window.hot.getSelected()))).toBe(selectionBefore);
    await expect(grid.menu.getByRole('combobox', { name: 'Filter by condition', exact: true })).toBeFocused();
  });

  test('a press on the select of a menu opened by keyboard runs no command of the highlighted item', async() => {
    await grid.openMenuWithKeyboard(0);

    const dataBefore = await grid.page.evaluate(() => JSON.stringify(window.hot.getSourceData()));
    const highlighted = await grid.page.evaluate(() => {
      const menu = (window.hot.getPlugin('dropdownMenu') as unknown as {
        menu: { getSelectedItem(): { key?: string } | null }
      }).menu;

      return menu.getSelectedItem()?.key ?? null;
    });

    // The precondition: the keyboard left a command highlighted, which a release over the menu would run.
    expect(highlighted).not.toBeNull();

    const select = grid.menu.getByRole('combobox', { name: 'Filter by condition', exact: true });

    await select.click();

    await expect(grid.menu).toBeVisible();
    await expect(select).toHaveAttribute('aria-expanded', 'true');
    await expect(select).toBeFocused();
    expect(await grid.page.evaluate(() => JSON.stringify(window.hot.getSourceData()))).toBe(dataBefore);

    // The list works from there: a choice lands in the select, and the menu is still open.
    await grid.pickCondition('Begins with');

    await expect(select).toHaveText('Begins with');
    await expect(grid.menu).toBeVisible();
    expect(await grid.page.evaluate(() => JSON.stringify(window.hot.getSourceData()))).toBe(dataBefore);
    expect(grid.pageErrors).toEqual([]);
  });

  test('a press on an input a custom item renders runs that item\'s command, as in 19.x', async() => {
    // The guard above is for the controls the grid built (`data-hot-input`); an input a customer's item
    // renders keeps the behavior it had: its press runs the item's command and closes the menu.
    await grid.page.evaluate(() => {
      (window as unknown as { customItemRuns: number }).customItemRuns = 0;
      window.hot.updateSettings({
        dropdownMenu: {
          items: {
            custom_input: {
              name: '<input type="text" data-testid="custom-item-input">',
              callback() {
                (window as unknown as { customItemRuns: number }).customItemRuns += 1;
              },
            },
          },
        },
      });
    });
    await grid.openMenuWithKeyboard(0);

    const input = grid.page.getByTestId('custom-item-input');

    await input.click();

    await expect.poll(() => grid.page.evaluate(() => (window as unknown as { customItemRuns: number }).customItemRuns))
      .toBe(1);
    await expect(grid.menu).toBeHidden();
    expect(grid.pageErrors).toEqual([]);
  });

  test('writes no role and no ARIA state with `ariaTags` off, and keeps the name and the keys', async() => {
    await grid.rebuild({ ariaTags: false });
    await grid.openMenu('Product');

    const button = grid.menu.locator('.htFiltersMenuCondition .htUISelect .ht-select').first();

    await expect(button).not.toHaveAttribute('role');
    await expect(button).not.toHaveAttribute('aria-expanded');
    await expect(button).not.toHaveAttribute('aria-haspopup');
    // A native label names the button with or without ARIA.
    await expect(grid.menu.getByLabel('Filter by condition', { exact: true })).toHaveCount(1);
    await expect(grid.menu.locator('.htFiltersMenuCondition .htFiltersMenuLabel').first())
      .not.toHaveAttribute('aria-hidden');

    await button.focus();
    await grid.page.keyboard.press('ArrowDown');

    const list = grid.conditionsMenu;

    await expect(list).toBeVisible();
    await expect(list.locator('li').first()).not.toHaveAttribute('role');
    await expect(list.locator('li').first()).not.toHaveAttribute('aria-selected');

    await grid.page.keyboard.press('ArrowDown');
    await grid.page.keyboard.press('Enter');

    await expect(button).toHaveText('Is empty');
    expect(grid.pageErrors).toEqual([]);
  });
});
