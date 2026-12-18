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
    test(`"Select all" is a link button in the theme's link color, with a focus outline in that color and a 24px target (${scheme})`, async({
      page, theme, bundle,
    }) => {
      const grid = new FiltersMenuKeyboardPage(page, theme, bundle);

      await grid.goto(scheme === 'dark' ? 'scheme=dark' : '');
      await grid.openMenuWithKeyboard(0, 0);
      // The condition select, the search field, then "Select all".
      await grid.pressTab(3);

      const link = grid.menu.getByRole('button', { name: 'Select all', exact: true });

      await expect(link).toBeFocused();

      // Reads the text and outline colors beside the theme's two link tokens, resolved on a probe element in
      // the button, in one evaluation.
      const measure = () => link.evaluate((element) => {
        const style = getComputedStyle(element);
        const resolveToken = (token: string) => {
          const probe = element.ownerDocument.createElement('span');

          probe.style.color = `var(${token})`;
          element.append(probe);

          const color = getComputedStyle(probe).color;

          probe.remove();

          return color;
        };

        return {
          textColor: style.color,
          linkColor: resolveToken('--ht-link-color'),
          linkHoverColor: resolveToken('--ht-link-hover-color'),
          outlineColor: style.outlineColor,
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

      // The tokens as they are: their contrast is the theme's to set, so nothing here changes them.
      expect(focused.textColor).toBe(focused.linkColor);
      expect(hovered.textColor).toBe(hovered.linkHoverColor);
      expect(focused.outlineStyle).toBe('solid');
      expect(focused.outlineWidth).toBeGreaterThanOrEqual(2);
      // The outline is drawn in the text color, so it follows the same tokens.
      expect(focused.outlineColor).toBe(focused.linkColor);
      expect(hovered.outlineColor).toBe(hovered.linkHoverColor);
      expect(focused.height).toBeGreaterThanOrEqual(24);
      expect(focused.width).toBeGreaterThanOrEqual(24);
    });
  }

  for (const key of ['Enter', 'Space'] as const) {
    test(`"Select none" and "Select all" answer ${key}`, async({ page, theme, bundle }) => {
      const grid = new FiltersMenuKeyboardPage(page, theme, bundle);

      await grid.goto();
      await grid.openMenuWithKeyboard(0, 0);

      const { menu } = grid;
      const checked = menu.locator('.htUIMultipleSelect').getByRole('checkbox', { checked: true });
      const all = await menu.locator('.htUIMultipleSelect').getByRole('checkbox').count();

      expect(all).toBeGreaterThan(0);
      await expect(checked).toHaveCount(all);

      await menu.getByRole('button', { name: 'Select none', exact: true }).focus();
      await page.keyboard.press(key);
      await expect(checked).toHaveCount(0);

      await menu.getByRole('button', { name: 'Select all', exact: true }).focus();
      await page.keyboard.press(key);
      await expect(checked).toHaveCount(all);
    });
  }

  // An application can still build the 19.x button markup itself; the Filters styles draw it, so a rule of the
  // host page for a bare `input` must not reach it. The Filters styles set the padding and the border of that
  // markup themselves, so the proof reads properties only the guard resets.
  test('a host rule for `input` does not reach a 19.x button an application builds', async({ page, theme, bundle }) => {
    const grid = new FiltersMenuKeyboardPage(page, theme, bundle);

    await grid.goto();
    await page.addStyleTag({ content: 'input { margin: 13px; letter-spacing: 9px; }' });
    await grid.openMenuWithKeyboard(0, 0);

    const legacy = await grid.menu.evaluate((menuElement) => {
      const wrapper = document.createElement('div');
      const input = document.createElement('input');
      const outside = document.createElement('input');

      wrapper.className = 'htUIInput htUIButton';
      input.type = 'button';
      input.value = 'Legacy';
      outside.type = 'button';
      wrapper.append(input);
      menuElement.querySelector('.ht-filters-panel')!.append(wrapper);
      document.body.append(outside);

      const read = (element: HTMLElement) => {
        const style = getComputedStyle(element);

        return { margin: style.marginTop, letterSpacing: style.letterSpacing };
      };

      return { guarded: read(input), host: read(outside) };
    });

    // The control outside the grid proves the host rule is live.
    expect(legacy.host).toEqual({ margin: '13px', letterSpacing: '9px' });
    expect(legacy.guarded.margin).not.toBe('13px');
    expect(legacy.guarded.letterSpacing).not.toBe('9px');
  });
});
