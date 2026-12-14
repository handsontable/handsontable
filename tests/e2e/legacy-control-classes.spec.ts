import { test, expect, THEMES_TAG } from '../fixtures/test';
import { FiltersMenuKeyboardPage } from '../fixtures/pages/FiltersMenuKeyboardPage';

/**
 * The form controls of the filter panel take 20.0 class names (`ht-filters-panel__*`) beside their 19.x ones
 * (`htUIInput`, `htUIButton`, `htUIRadio`, `htUISelect`). The 19.x names are deprecated, not removed: the theme
 * styles them until 21.0, also on markup an application builds itself (the radio cell recipe of the docs does).
 * A stylesheet that read the 20.0 names only left such markup unstyled.
 */
test.describe('19.x form control class names keep their styles', { tag: THEMES_TAG }, () => {
  const VARIANTS = [
    {
      name: 'a button',
      legacy: 'htUIInput htUIButton htUIButtonOK',
      current: 'ht-filters-panel__button ht-filters-panel__button--ok',
      type: 'button',
    },
    {
      name: 'a radio',
      legacy: 'htUIRadio',
      current: 'ht-filters-panel__operator-option',
      type: 'radio',
    },
  ];

  for (const variant of VARIANTS) {
    test(`styles ${variant.name} built with the 19.x names as one built with the 20.0 names`, async({
      page, theme, bundle,
    }) => {
      const grid = new FiltersMenuKeyboardPage(page, theme, bundle);

      await grid.goto();
      await grid.openMenuWithKeyboard(0, 0);

      const styles = await page.evaluate(({ legacy, current, type }) => {
        const panel = document.querySelector('.ht-filters-panel')!;
        const read = (className: string) => {
          const wrapper = document.createElement('div');
          const input = document.createElement('input');

          wrapper.className = className;
          input.type = type;
          input.value = 'OK';
          wrapper.appendChild(input);
          panel.appendChild(wrapper);

          const computed = getComputedStyle(input);
          const wrapperStyle = getComputedStyle(wrapper);
          const result = [
            'appearance', 'width', 'height', 'paddingTop', 'paddingLeft', 'borderTopWidth', 'borderTopColor',
            'borderTopLeftRadius', 'backgroundColor', 'color', 'fontSize', 'marginLeft',
          ].map(name => `${name}: ${computed.getPropertyValue(name) || computed[name as 'width']}`)
            .concat(`wrapper position: ${wrapperStyle.position}`, `wrapper display: ${wrapperStyle.display}`);

          wrapper.remove();

          return result;
        };

        return { legacy: read(legacy), current: read(current), bare: read('') };
      }, variant);

      expect(styles.legacy).toEqual(styles.current);
      // The comparison means something only while the classes style the control at all.
      expect(styles.current).not.toEqual(styles.bare);
    });
  }
});
