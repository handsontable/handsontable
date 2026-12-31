import { test, expect, THEMES_TAG } from '../fixtures/test';
import { FiltersMenuKeyboardPage } from '../fixtures/pages/FiltersMenuKeyboardPage';

test.use({ hasTouch: true });

/**
 * A touch tap on a separator row of the filters dropdown menu.
 *
 * The separator row is 1px tall, so a mouse click or the arrow keys never select it, but the touch
 * hit-adjustment of a phone used to, while the menu was a grid. A list menu selects no separator at all. `dropdownMenu: true` builds its items as an array, which gives the
 * keyless separator its array index as the `key`, and the filters focus controller then called
 * `String#startsWith` on that number: `selectedItem.key.startsWith is not a function`, thrown from
 * the menu's `afterSelectionChange` hook before the controller cleared its focus state.
 */
test.describe('filters menu — touch tap on a separator', { tag: THEMES_TAG }, () => {
  let grid: FiltersMenuKeyboardPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new FiltersMenuKeyboardPage(page, theme, bundle);

    await grid.goto();
  });

  test('tapping a separator selects nothing and raises no error', async({ page }) => {
    await grid.openMenu('Name');
    await expect(grid.separatorRows.first()).toBeAttached();

    // The tap has to land on the separator, or the path that threw never runs and the test passes
    // without exercising it: the separator records the touch it receives.
    await grid.separatorRows.first().evaluate((separator) => {
      separator.addEventListener('touchstart', () => separator.setAttribute('data-test-touched', ''), { once: true });
    });

    await grid.tapSeparator();

    await expect(grid.separatorRows.first()).toHaveAttribute('data-test-touched', '');
    // A list menu never selects a separator, by the pointer or the keys, so no item is current.
    await expect(grid.highlightedItem).toHaveCount(0);
    await expect(page.locator('.htDropdownMenu:visible').first()).toBeVisible();
    expect(grid.pageErrors).toEqual([]);
  });
});
