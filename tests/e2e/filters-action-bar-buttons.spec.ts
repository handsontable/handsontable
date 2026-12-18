import { test, expect, THEMES_TAG } from '../fixtures/test';
import { FiltersMenuKeyboardPage } from '../fixtures/pages/FiltersMenuKeyboardPage';

/**
 * OK and Cancel share the action bar of the Filters panel, half of it each, as they did in the menu row of 19.x.
 * The rule that sizes them reached a `td` of the menu only, so once the panel became a section of `div` elements
 * the buttons shrank to their labels.
 */
test.describe('filter panel – OK and Cancel share the action bar', { tag: THEMES_TAG }, () => {
  test('each button takes half of the bar, less the gap', async({ page, theme, bundle }) => {
    const grid = new FiltersMenuKeyboardPage(page, theme, bundle);

    await grid.goto();
    await grid.openMenuWithKeyboard(0, 0);

    const widths = await grid.menu.locator('.htFiltersMenuActionBar').evaluate((bar) => {
      const style = getComputedStyle(bar);
      const content = bar.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      const [ok, cancel] = Array.from(bar.querySelectorAll('.htUIButton'))
        .map(button => button.getBoundingClientRect().width);
      const gap = parseFloat(getComputedStyle(bar).getPropertyValue('--ht-gap-size'));

      return { content, ok, cancel, gap };
    });

    // `calc(50% - gap)`, so the two buttons and the space between them fill the bar.
    expect(widths.ok).toBeCloseTo((widths.content / 2) - widths.gap, 0);
    expect(widths.cancel).toBeCloseTo((widths.content / 2) - widths.gap, 0);
  });
});
