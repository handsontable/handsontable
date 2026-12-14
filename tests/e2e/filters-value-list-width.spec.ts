import { test, expect, THEMES_TAG } from '../fixtures/test';
import { FiltersValueListPage } from '../fixtures/pages/FiltersValueListPage';

const WIDTH_FIXTURE = 'filters-value-list-width.html';
const LONG_VALUE = 'Zz a value far too long to fit in the box of the filter by value list';
const LONG_LABEL = 'Rr a label far longer than the value it stands for in the list';

/**
 * The "filter by value" list is as wide as its box, whatever it lists. A label too long for the box
 * is cut with an ellipsis and its title holds the whole of it; the list never scrolls sideways.
 *
 * How much room a label has is theme-dependent (the checkbox, the gap and the row padding), so the
 * spec runs on every theme and compares the label with the list's box, never with a number.
 */
test.describe('Filters — "filter by value" list width', { tag: THEMES_TAG }, () => {
  test('does not scroll sideways and cuts no label when every label fits', async({ page, theme, bundle }) => {
    const grid = new FiltersValueListPage(page, theme, bundle, WIDTH_FIXTURE);

    await grid.goto();
    await grid.openMenu('Name');

    const { box, scroll } = await grid.listWidth();

    expect(scroll).toBe(box);

    const label = await grid.labelClip('Value 0000', 'start');

    expect(label.hidden).toBe(0);
    expect(label.outside).toBe(0);
  });

  for (const dir of ['ltr', 'rtl'] as const) {
    test(`cuts a long label with an ellipsis and keeps the list as wide as its box (${dir})`,
      async({ page, theme, bundle }) => {
        const grid = new FiltersValueListPage(page, theme, bundle, WIDTH_FIXTURE);

        await grid.goto(`long=last&dir=${dir}`);
        await grid.openMenu('Name');

        const label = await grid.labelClip('Zz', 'end');

        // The positive control: the text does not fit, so the ellipsis has something to cut.
        expect(label.hidden).toBeGreaterThan(0);
        await expect(grid.valueLabels.filter({ hasText: /^Zz/ }).locator('.ht-checkbox__label'))
          .toHaveCSS('text-overflow', 'ellipsis');
        expect(label.outside).toBe(0);
        expect(label.title).toBe(LONG_VALUE);

        const { box, scroll } = await grid.listWidth();

        expect(scroll).toBe(box);
      });
  }

  test('titles a value with its label, not with its value', async({ page, theme, bundle }) => {
    const grid = new FiltersValueListPage(page, theme, bundle, WIDTH_FIXTURE);

    // `modifyFiltersMultiSelectValue` gives one short value a long label.
    await grid.goto('relabel=long');
    await grid.openMenu('Name');

    const label = await grid.labelClip('Rr', 'start');

    expect(label.text).toBe(LONG_LABEL);
    expect(label.title).toBe(LONG_LABEL);
    expect(label.hidden).toBeGreaterThan(0);
    expect(label.outside).toBe(0);
  });

  test('draws a window of a long list, not every value', async({ page, theme, bundle }) => {
    const grid = new FiltersValueListPage(page, theme, bundle, WIDTH_FIXTURE);

    await grid.goto('rows=2000');
    await grid.openMenu('Name');

    const drawn = await grid.valueList.count();

    expect(drawn).toBeGreaterThan(0);
    expect(drawn).toBeLessThan(100);
    // And the whole list is still reachable.
    expect((await grid.labelClip('Value 1999', 'end')).text).toBe('Value 1999');
  });
});
