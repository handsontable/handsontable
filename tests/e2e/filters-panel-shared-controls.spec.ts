import { test, expect, THEMES_TAG } from '../fixtures/test';
import { FiltersMenuKeyboardPage } from '../fixtures/pages/FiltersMenuKeyboardPage';

/**
 * Every control of the Filters panel is a shared control of the UI layer (`utils/ui/controls/`): OK and Cancel
 * are `createButton()` (`primary`, `secondary`), "Select all" and "Select none" the button's `link` variant, the
 * search field `createSearchInput()`, the condition values `createTextInput()`, and the And/Or operators one
 * `createRadioGroup()`. The elements around them keep the 19.x class names.
 */
test.describe('filter panel – the controls are the shared controls', { tag: THEMES_TAG }, () => {
  test('each control has the shared markup, its role, and its name', async({ page, theme, bundle }) => {
    const grid = new FiltersMenuKeyboardPage(page, theme, bundle);

    await grid.goto();
    await grid.openMenuWithKeyboard(0, 0);

    const { menu } = grid;

    await expect(menu.getByRole('button', { name: 'OK', exact: true })).toHaveClass(/\bht-button--primary\b/);
    await expect(menu.getByRole('button', { name: 'Cancel', exact: true })).toHaveClass(/\bht-button--secondary\b/);
    await expect(menu.locator('.htUIButtonOK')).toHaveCount(1);
    await expect(menu.getByRole('button', { name: 'Select all', exact: true })).toHaveClass(/\bht-button--link\b/);
    await expect(menu.getByRole('button', { name: 'Select none', exact: true })).toHaveClass(/\bht-button--link\b/);
    await expect(menu.locator('.htUISelectAll, .htUIClearAll')).toHaveCount(2);
    await expect(menu.getByRole('searchbox', { name: 'Filter by value:', exact: true }))
      .toHaveClass(/\bht-input--search\b/);

    await page.keyboard.press('Tab');
    await grid.chooseConditionWithKeyboard('Contains');

    await expect(grid.conditionInput(0, 0)).toHaveClass(/\bht-input\b/);
    await expect(menu.getByRole('textbox', { name: 'Value', exact: true })).toBeVisible();

    const operators = menu.getByRole('group', { name: 'Combine conditions', exact: true });

    await expect(operators).toHaveClass(/\bht-radio-group\b/);
    await expect(operators.getByRole('radio', { name: 'And', exact: true })).toBeChecked();
    await expect(operators.locator('label.ht-radio.htUIRadio')).toHaveCount(2);
  });

  // The panel puts its class names on the shared controls themselves: no element is wrapped around a button, a field,
  // the radio group or the condition select, and the value filter holds no empty element.
  test('each control is a child of its part, with no wrapper of its own', async({ page, theme, bundle }) => {
    const grid = new FiltersMenuKeyboardPage(page, theme, bundle);

    await grid.goto();
    await grid.openMenuWithKeyboard(0, 0);
    await page.keyboard.press('Tab');
    await grid.chooseConditionWithKeyboard('Contains');

    const { menu } = grid;

    await expect(menu.locator('.htFiltersMenuActionBar > button.ht-button.htUIButton.htUIButtonOK')).toHaveCount(1);
    await expect(menu.locator('.htFiltersMenuActionBar > button.ht-button.htUIButton.htUIButtonCancel')).toHaveCount(1);
    await expect(menu.locator('.htUIButton.htUIInput')).toHaveCount(0);
    await expect(menu.locator('.htUISelectionControls > button.ht-button--link.htUISelectAll')).toHaveCount(1);
    await expect(menu.locator('.htUISelectionControls > button.ht-button--link.htUIClearAll')).toHaveCount(1);
    await expect(menu.locator('.htFiltersMenuCondition > .ht-field.htUISelect .ht-select').first()).toBeVisible();
    await expect(menu.locator('.htFiltersMenuCondition > .ht-field.htUIInput input.ht-input').first()).toBeVisible();
    await expect(menu.locator('.htFiltersMenuOperators > fieldset.ht-radio-group')).toHaveCount(1);
    await expect(menu.locator('.htUIMultipleSelect > .ht-field.htUIInput.htUIMultipleSelectSearch[role="search"]'))
      .toHaveCount(1);
    await expect(menu.locator('.htUIMultipleSelect > div:empty')).toHaveCount(0);
  });

  test('the And and Or radios are one Tab stop, and the arrow keys move between them', async({
    page, theme, bundle,
  }) => {
    const grid = new FiltersMenuKeyboardPage(page, theme, bundle);

    await grid.goto();
    await grid.openMenuWithKeyboard(0, 0);
    await page.keyboard.press('Tab');
    await grid.chooseConditionWithKeyboard('Contains');

    // Choosing a condition moves the focus to its value input, a moment later; one Tab from there reaches the
    // checked radio.
    await expect(grid.conditionInput(0, 0)).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(grid.operatorRadio('And')).toBeFocused();

    await page.keyboard.press('ArrowRight');
    await expect(grid.operatorRadio('Or')).toBeFocused();
    await expect(grid.operatorRadio('Or')).toBeChecked();

    // The next Tab leaves the group: the second condition's select.
    await page.keyboard.press('Tab');
    await expect(grid.conditionSelect(1)).toBeFocused();
  });

  // The link variant draws no border at all: a transparent one would be painted in the system's text color in
  // forced colors, and "Select all" and "Select none" would turn into boxed buttons there.
  test('"Select all" and "Select none" draw no border in forced colors', async({ page, theme, bundle }) => {
    const grid = new FiltersMenuKeyboardPage(page, theme, bundle);

    await grid.goto();
    await page.emulateMedia({ forcedColors: 'active' });
    await grid.openMenuWithKeyboard(0, 0);

    for (const name of ['Select all', 'Select none']) {
      await expect(grid.menu.getByRole('button', { name, exact: true })).toHaveCSS('border-top-style', 'none');
    }
  });

  for (const scheme of ['light', 'dark'] as const) {
    test(`"Select all" is a link button with 4.5:1 text, a 3:1 focus outline, and a 24px target (${scheme})`, async({
      page, theme, bundle,
    }) => {
      const grid = new FiltersMenuKeyboardPage(page, theme, bundle);

      await grid.goto(scheme === 'dark' ? 'scheme=dark' : '');
      await grid.openMenuWithKeyboard(0, 0);
      // The condition select, the search field, then "Select all".
      await grid.pressTab(3);

      const link = grid.menu.getByRole('button', { name: 'Select all', exact: true });

      await expect(link).toBeFocused();

      // Reads the text and outline colors against the first opaque background behind the button, in one
      // evaluation. The colors come back as `rgb()` or, for a `color-mix()`, as `color(srgb …)` with channels
      // from 0 to 1.
      const measure = () => link.evaluate((element) => {
        const parse = (value: string) => {
          const numbers = (value.match(/-?[\d.]+/g) ?? []).map(Number);

          return value.startsWith('color(srgb') ? numbers.map((n, i) => (i < 3 ? n * 255 : n)) : numbers;
        };
        const luminance = ([r, g, b]: number[]) => {
          const [lr, lg, lb] = [r, g, b].map((channel) => {
            const c = channel / 255;

            return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
          });

          return (0.2126 * lr) + (0.7152 * lg) + (0.0722 * lb);
        };
        const ratio = (a: number[], b: number[]) => {
          const [la, lb] = [luminance(a), luminance(b)];

          return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
        };
        let backgroundElement: Element | null = element;
        let background = [255, 255, 255];

        while (backgroundElement) {
          const color = parse(getComputedStyle(backgroundElement).backgroundColor);

          if (color.length >= 3 && (color.length === 3 || color[3] > 0)) {
            background = color.slice(0, 3);
            break;
          }

          backgroundElement = backgroundElement.parentElement;
        }

        const style = getComputedStyle(element);

        return {
          textContrast: ratio(parse(style.color).slice(0, 3), background),
          outlineContrast: ratio(parse(style.outlineColor).slice(0, 3), background),
          height: element.getBoundingClientRect().height,
          width: element.getBoundingClientRect().width,
          outlineStyle: style.outlineStyle,
          outlineWidth: parseFloat(style.outlineWidth),
        };
      });

      // Focused, then focused and under the pointer: the hover color is a different token.
      const focused = await measure();

      await link.hover();

      const hovered = await measure();

      expect(focused.textContrast).toBeGreaterThanOrEqual(4.5);
      expect(hovered.textContrast).toBeGreaterThanOrEqual(4.5);
      expect(focused.outlineStyle).toBe('solid');
      expect(focused.outlineWidth).toBeGreaterThanOrEqual(2);
      expect(focused.outlineContrast).toBeGreaterThanOrEqual(3);
      expect(hovered.outlineContrast).toBeGreaterThanOrEqual(3);
      expect(focused.height).toBeGreaterThanOrEqual(24);
      expect(focused.width).toBeGreaterThanOrEqual(24);
    });
  }
});
