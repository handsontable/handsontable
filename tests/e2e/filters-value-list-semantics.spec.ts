import { test, expect, CROSS_BROWSER_TAG } from '../fixtures/test';
import { FiltersMenuKeyboardPage } from '../fixtures/pages/FiltersMenuKeyboardPage';

/**
 * The "Filter by value" list as a screen reader and a keyboard user reach it.
 *
 * The list is a `ul` of native checkboxes inside the column menu, not a grid: the "Filter by value"
 * section is a group named by its heading, the search field sits in a search region, each checkbox
 * is named by its value, the focus lands on the checkbox, and ArrowUp on the first value goes back to
 * the search input it was entered from.
 */
test.describe('filters value list – a named group of checkboxes', { tag: CROSS_BROWSER_TAG }, () => {
  let grid: FiltersMenuKeyboardPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new FiltersMenuKeyboardPage(page, theme, bundle);
  });

  test('each value is a checkbox named by its value, inside the "Filter by value" group', async() => {
    await grid.goto();
    await grid.openMenuWithKeyboard(0, 0);

    const group = grid.menu.getByRole('group', { name: 'Filter by value:', exact: true });

    for (const value of ['Alice', 'Bob', 'Charlie', 'Dave', 'Eve']) {
      await expect(group.getByRole('checkbox', { name: value, exact: true })).toBeChecked();
    }

    // The field that narrows the list sits in a search region, the values in a list, and the two
    // controls above the list are buttons.
    await expect(group.getByRole('search').getByRole('searchbox', { name: 'Filter by value:', exact: true }))
      .toBeVisible();
    await expect(group.getByRole('list').getByRole('listitem')).toHaveCount(5);
    await expect(group.getByRole('button', { name: 'Select all', exact: true })).toBeVisible();
    await expect(group.getByRole('button', { name: 'Select none', exact: true })).toBeVisible();

    // No grid semantics inside the section: no grid, row or cell a reader would enter as a table.
    for (const role of ['treegrid', 'grid', 'row', 'gridcell', 'table', 'cell'] as const) {
      await expect(group.getByRole(role), `no ${role} in the value list`).toHaveCount(0);
    }
  });

  test('the arrows move between the values, and ArrowUp on the first returns to the search input', async({ page }) => {
    await grid.goto();
    await grid.openMenuWithKeyboard(0, 0);
    await grid.pressTab(2);
    await expect(grid.searchInput).toBeFocused();

    await page.keyboard.press('ArrowDown');
    await expect(grid.listItem('Alice')).toBeFocused();

    for (const value of ['Bob', 'Charlie', 'Dave', 'Eve']) {
      await page.keyboard.press('ArrowDown');
      await expect(grid.listItem(value)).toBeFocused();
    }

    // The last value is the end of the list: ArrowDown does not wrap to the first one.
    await page.keyboard.press('ArrowDown');
    await expect(grid.listItem('Eve')).toBeFocused();

    for (const value of ['Dave', 'Charlie', 'Bob', 'Alice']) {
      await page.keyboard.press('ArrowUp');
      await expect(grid.listItem(value)).toBeFocused();
    }

    // ArrowUp on the first value goes back where the list was entered from, and the list drops its
    // highlight, as it does when Tab leaves it.
    await page.keyboard.press('ArrowUp');
    await expect(grid.searchInput).toBeFocused();
    await expect(grid.focusedListItems()).toHaveCount(0);

    // From there Tab and Shift+Tab walk the menu as from any search input focus...
    await page.keyboard.press('Tab');
    await expect(grid.selectAllLink).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(grid.searchInput).toBeFocused();

    // ...and the way in still works.
    await page.keyboard.press('ArrowDown');
    await expect(grid.listItem('Alice')).toBeFocused();
  });

  test('leaving the list with Tab, Shift+Tab or a click on the search input drops its highlight', async({ page }) => {
    await grid.goto();
    await grid.openMenuWithKeyboard(0, 0);
    await grid.pressTab(2);

    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect(grid.listItem('Bob')).toBeFocused();
    await expect(grid.focusedListItems()).toHaveCount(1);

    await grid.searchInput.click();
    await expect(grid.searchInput).toBeFocused();
    await expect(grid.focusedListItems()).toHaveCount(0);

    for (const key of ['Tab', 'Shift+Tab']) {
      await page.keyboard.press('ArrowDown');
      // The highlight starts again from the first value, not from the one it left.
      await expect(grid.listItem('Alice')).toBeFocused();

      await page.keyboard.press(key);
      await expect(grid.listItem('Alice')).not.toBeFocused();
      await expect(grid.focusedListItems()).toHaveCount(0);

      await grid.searchInput.click();
      await expect(grid.searchInput).toBeFocused();
    }
  });

  test('with the search hiding the first values, the arrows enter and leave on the first value shown', async({ page }) => {
    await grid.goto();
    // In the `'apply'` mode the search hides the values it does not match instead of reloading the list.
    await grid.updateSettings('{ filters: { searchMode: \'apply\' } }');
    await grid.openMenuWithKeyboard(0, 0);
    await grid.pressTab(2);
    await expect(grid.searchInput).toBeFocused();

    // "v" matches Dave and Eve only, so Alice, Bob and Charlie are hidden above them.
    await page.keyboard.type('v');
    await expect(grid.listItem('Alice')).toBeHidden();

    await page.keyboard.press('ArrowDown');
    await expect(grid.listItem('Dave')).toBeFocused();

    await page.keyboard.press('ArrowUp');
    await expect(grid.searchInput).toBeFocused();
    await expect(grid.focusedListItems()).toHaveCount(0);
  });

  test('a scroll that redraws the list keeps the focus on its value', async({ page }) => {
    await grid.goto();
    // Two hundred values, so a scroll takes the focused value out of the rows the list draws around
    // its viewport.
    await grid.replaceData(Array.from({ length: 200 },
      (_, index) => [`Name ${String(index + 1).padStart(3, '0')}`, 'Blue']));
    await expect(grid.cell(0, 0)).toHaveText('Name 001');
    await grid.openMenuWithKeyboard(0, 0);
    await grid.pressTab(2);
    await page.keyboard.press('ArrowDown');
    await expect(grid.listItem('Name 001')).toBeFocused();
    await expect(grid.listItem('Name 004')).toBeAttached();

    await grid.valueListHolder.hover();
    // The list redraws its rows on the `scroll` event, a frame or more after `scrollTop` moved. A key
    // pressed in between acts on the rows drawn before the scroll, so the wait is for the redraw: a
    // value drawn before the scroll is out of the drawn rows. Firefox scrolls one page of the list per
    // wheel event at most, so the wheel turns until the list is that far.
    await expect(async() => {
      await page.mouse.wheel(0, 2000);
      await expect(grid.listItem('Name 004')).toHaveCount(0, { timeout: 500 });
    }).toPass();

    // The focused value stays drawn, out of view, and keeps the focus.
    await expect(grid.listItem('Name 001')).toBeFocused();
    await expect(grid.listItem('Name 001')).not.toBeInViewport();

    // And the next key goes on from the value it was on, and brings it into view.
    await page.keyboard.press('ArrowDown');
    await expect(grid.listItem('Name 002')).toBeFocused();
    await expect(grid.valueLabels.filter({ hasText: /^Name 002$/ })).toBeInViewport();
  });

  for (const { key, next } of [
    { key: 'Tab', next: 'OK' },
    { key: 'Shift+Tab', next: 'Select none' },
  ] as const) {
    test(`${key} on a value scrolled out of view goes to the control ${next === 'OK' ? 'after' : 'before'} the list`,
      async({ page }) => {
        await grid.goto();
        await grid.replaceData(Array.from({ length: 200 },
          (_, index) => [`Name ${String(index + 1).padStart(3, '0')}`, 'Blue']));
        await expect(grid.cell(0, 0)).toHaveText('Name 001');
        await grid.openMenuWithKeyboard(0, 0);
        await grid.pressTab(2);
        await page.keyboard.press('ArrowDown');
        await expect(grid.listItem('Name 001')).toBeFocused();

        await grid.valueListHolder.hover();
        await expect(async() => {
          await page.mouse.wheel(0, 2000);
          await expect(grid.listItem('Name 004')).toHaveCount(0, { timeout: 500 });
        }).toPass();
        await expect(grid.listItem('Name 001')).toBeFocused();

        // The list drops its current value only once the focus has moved: dropped first, the redraw took the
        // focused value out of the document, and the menu moved the focus from the body.
        await page.keyboard.press(key);
        await expect(next === 'OK' ? grid.okButton : grid.clearLink).toBeFocused();
        await expect(grid.focusedListItems()).toHaveCount(0);
      });
  }

  test('Space and a click toggle the value once, and OK filters by what is checked', async({ page }) => {
    await grid.goto();
    await grid.openMenuWithKeyboard(0, 0);
    await grid.pressTab(2);
    await page.keyboard.press('ArrowDown');
    await expect(grid.listItem('Alice')).toBeFocused();

    await page.keyboard.press('Space');
    await expect(grid.listItem('Alice')).not.toBeChecked();
    await expect(grid.listItem('Alice')).toBeFocused();

    // The native box is hidden under the theme's icon, so the pointer presses the value's label.
    await grid.valueLabels.filter({ hasText: /^Bob$/ }).click();
    await expect(grid.listItem('Bob')).not.toBeChecked();

    await grid.confirmMenu();

    expect(await grid.columnValues(0)).toEqual(['Charlie', 'Dave', 'Eve']);
  });

  test('with ariaTags off, the list writes no role and no name of its own', async() => {
    await grid.goto('aria=off');
    await grid.openMenuWithKeyboard(0, 0);

    const list = grid.menu.locator('.ht-filters-value-list');

    await expect(list).not.toHaveAttribute('role');
    await expect(grid.menu.locator('.htUIMultipleSelectSearch')).not.toHaveAttribute('role');
    await expect(list.locator('[role]')).toHaveCount(0);
    await expect(list.locator('[aria-label]')).toHaveCount(0);
    // The native checkbox is still named by its label.
    await expect(grid.listItem('Alice')).toBeChecked();
  });
});
