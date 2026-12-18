import { test, expect, THEMES_TAG } from '../fixtures/test';
import { FiltersMenuKeyboardPage } from '../fixtures/pages/FiltersMenuKeyboardPage';

/**
 * The form controls of the filter panel take 20.0 class names (`ht-filters-panel__*`) beside their 19.x ones
 * (`htUIInput`, `htUIButton`, `htUIRadio`, `htUISelect`). The 19.x names are legacy names, kept for good: the theme
 * styles them, also on markup an application builds itself. A stylesheet that read the 20.0 names only left such
 * markup unstyled.
 */
test.describe('19.x form control class names keep their styles', { tag: THEMES_TAG }, () => {
  const VARIANTS = [
    {
      name: 'a button',
      // The 19.x button markup: an `input` in a `div` named as a field and as a button. Its 20.0 names, one for one.
      // (The panel's own OK button is the shared `button.ht-button` with the button names, and no field name.)
      legacy: 'htUIInput htUIButton htUIButtonOK',
      current: 'ht-filters-panel__input ht-filters-panel__button ht-filters-panel__button--ok',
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

/**
 * The parts of the filter panel keep their 19.x names beside the 20.0 ones too, and the theme lays out a part built
 * with either name the same way.
 */
test.describe('19.x filter panel part class names keep their layout', { tag: THEMES_TAG }, () => {
  const PARTS = [
    { legacy: 'htFiltersMenuLabel', current: 'ht-filters-panel__label' },
    { legacy: 'htFiltersMenuOperators', current: 'ht-filters-panel__operators' },
    { legacy: 'htFiltersMenuActionBar', current: 'ht-filters-panel__actions' },
    { legacy: 'htUISelectionControls', current: 'ht-filters-panel__selection' },
    { legacy: 'htUISelectAll', current: 'ht-filters-panel__select-all' },
    { legacy: 'htUIClearAll', current: 'ht-filters-panel__select-none' },
  ];

  test('lays out each part built with the 19.x name as one built with the 20.0 name', async({
    page, theme, bundle,
  }) => {
    const grid = new FiltersMenuKeyboardPage(page, theme, bundle);

    await grid.goto();
    await grid.openMenuWithKeyboard(0, 0);

    const styles = await page.evaluate((parts) => {
      const panel = document.querySelector('.ht-filters-panel')!;
      const read = (className: string) => {
        const part = document.createElement('div');

        part.className = className;
        part.textContent = 'Part';
        panel.appendChild(part);

        const computed = getComputedStyle(part);
        const result = [
          'display', 'whiteSpace', 'fontSize', 'lineHeight', 'paddingTop', 'paddingBottom', 'marginTop',
          'marginBottom', 'marginLeft', 'marginRight',
        ].map(name => `${name}: ${computed[name as 'display']}`);

        part.remove();

        return result;
      };
      const bare = read('');

      return parts.map(({ legacy, current }) => ({
        name: legacy,
        legacy: read(legacy),
        current: read(current),
        styled: read(current).join() !== bare.join(),
      }));
    }, PARTS);

    for (const part of styles) {
      expect(part.legacy, part.name).toEqual(part.current);
      // The comparison means something only while the 20.0 name styles the part at all.
      expect(part.styled, part.name).toBe(true);
    }
  });

  test('keeps the padding and the line of a part built with the 19.x name above a stronger page rule', async({
    page, theme, bundle,
  }) => {
    const grid = new FiltersMenuKeyboardPage(page, theme, bundle);

    await grid.goto();
    await grid.openMenuWithKeyboard(0, 0);

    const styles = await page.evaluate((legacyNames) => {
      const panel = document.querySelector('.ht-filters-panel')!;
      const read = (className: string) => {
        const part = document.createElement('div');

        part.className = className;
        part.textContent = 'Part';
        panel.appendChild(part);

        const computed = getComputedStyle(part);
        const result = {
          paddingTop: computed.paddingTop,
          paddingBottom: computed.paddingBottom,
          borderBottomWidth: computed.borderBottomWidth,
        };

        part.remove();

        return result;
      };
      const before = legacyNames.map(read);
      const override = document.createElement('style');

      override.textContent = legacyNames
        .map(name => `.handsontable .ht-filters-panel .${name} {
          padding-top: 41px; padding-bottom: 43px; border-bottom: 7px solid red;
        }`)
        .join('\n');
      document.head.appendChild(override);

      const after = legacyNames.map(read);

      override.remove();

      return legacyNames.map((name, index) => ({ name, before: before[index], after: after[index] }));
    }, ['htFiltersMenuCondition', 'htFiltersMenuValue', 'htFiltersMenuOperators', 'htUISelectionControls']);

    for (const part of styles) {
      expect(part.after.paddingTop, part.name).toBe(part.before.paddingTop);
      expect(part.after.paddingBottom, part.name).toBe(part.before.paddingBottom);
    }

    const value = styles.find(part => part.name === 'htFiltersMenuValue')!;
    const condition = styles.find(part => part.name === 'htFiltersMenuCondition')!;

    expect(value.after.borderBottomWidth).toBe('1px');
    expect(condition.after.borderBottomWidth).toBe('7px');
  });
});
