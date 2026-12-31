import { test, expect, THEMES_TAG } from '../fixtures/test';
import { UiLayerStylesPage, type ComparedControl } from '../fixtures/pages/UiLayerStylesPage';

/**
 * The styles of the shared UI layer (`handsontable/src/styles/components/ui/`) must render each
 * control as a control of today does, so a surface that moves onto the layer does not change its
 * look. Each test reads the computed style of today's control and of the layer's markup on one
 * page and expects no difference, in every theme.
 *
 * A guard proves the comparison can fail: today's input against the layer's select differs.
 */
// The select is not compared: today's select (the pagination page size select) is built on the
// layer now, so the comparison would hold by construction. `pagination-select-background.spec.ts`
// pins its look instead.
const CONTROLS: ComparedControl[] = [
  'input', 'checkbox', 'checkbox-checked', 'radio', 'radio-checked', 'radio-first', 'radio-second',
  'list-select',
];
const WITH_BOX_AND_MARK: ComparedControl[] = ['checkbox', 'checkbox-checked', 'radio', 'radio-checked'];
// The controls whose focus and disabled rules are compared with today's, state by state.
const WITH_STATES: ComparedControl[] = ['input', 'checkbox', 'checkbox-checked', 'radio', 'radio-checked'];

test.describe('the shared UI layer styles render as today\'s controls', { tag: THEMES_TAG }, () => {
  let ui: UiLayerStylesPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    ui = new UiLayerStylesPage(page, theme, bundle);
    await ui.goto();
  });

  test('the comparison reports a difference between two controls that differ', async() => {
    // Today's Filters input against the layer's select: another padding and line height in every
    // theme. A helper that found no difference here would make every test below pass for nothing.
    const differences = await ui.styleDifferences('input', undefined, 'select');

    expect(Object.keys(differences).length).toBeGreaterThan(0);
    expect(differences['padding-left']).toBeDefined();
  });

  for (const control of CONTROLS) {
    test(`${control} has the computed style of today's control`, async() => {
      expect(await ui.styleDifferences(control)).toEqual({});
    });
  }

  for (const control of WITH_BOX_AND_MARK) {
    test(`${control} draws its box and its mark as today's control does`, async() => {
      expect(await ui.styleDifferences(control, '::before')).toEqual({});

      const { today, layer } = await ui.iconPlacement(control);

      expect(today.isIcon).toBe(true);
      expect(layer).toEqual(today);
    });
  }

  for (const state of ['focus', 'disabled'] as const) {
    for (const control of WITH_STATES) {
      test(`${control}, in the ${state} state, has the computed style of today's control`, async() => {
        expect(await ui.stateDifferences(control, state)).toEqual({});

        if (WITH_BOX_AND_MARK.includes(control)) {
          expect(await ui.stateDifferences(control, state, '::before'), '::before').toEqual({});
        }
      });
    }
  }

  test('the state comparison reports a difference between a focused input and one at rest', async() => {
    // The same guard for the states: a focused input differs from itself at rest in every theme,
    // so a state that was never applied would show here.
    const rest = await ui.styleOf('input', 'border-top-color');

    await ui.control('input').focus();

    expect(await ui.styleOf('input', 'border-top-color')).not.toBe(rest);
  });

  test('the search icon is centered on its input, also under a visible label', async() => {
    const icon = await ui.iconInBox('search-box-labeled', '.ht-field__icon', 'input');

    // The label makes the field taller than the control's box; the icon follows the input.
    expect((await ui.sizeOf('field-labeled')).height).toBeGreaterThan((await ui.sizeOf('search-box-labeled')).height);
    expect(Math.abs(icon.offCenter)).toBeLessThanOrEqual(0.5);
    // The icon lies over the input's inline start, inside the room the input keeps for it.
    expect(icon.fromLeft).toBeGreaterThan(0);
    expect(icon.fromLeft).toBeLessThan(parseFloat(await ui.styleOf('search-labeled', 'padding-left')));
  });

  test('the search input keeps the room for its icon that the list select keeps for its arrow', async() => {
    const search = await ui.iconInBox('search-box-labeled', '.ht-field__icon', 'input');
    const arrow = await ui.iconInBox('list-select-box', '.ht-select__icon', '.ht-select');

    // Mirrored: the search icon at the inline start, the arrow at the inline end.
    expect(await ui.styleOf('search-labeled', 'padding-left')).toBe(await ui.styleOf('list-select', 'padding-right'));
    expect(search.fromLeft).toBeCloseTo(arrow.fromRight, 1);
    expect((await ui.sizeOf('search-labeled')).height).toBe((await ui.sizeOf('list-select')).height);
  });

  test('the search input and the textarea have the box of the text input', async() => {
    for (const property of [
      'border-top-width', 'border-top-color', 'border-top-left-radius', 'padding-top', 'padding-right', 'font-size',
      'font-family', 'line-height', 'color', 'background-color', 'box-sizing',
    ]) {
      const expected = await ui.styleOf('input', property);

      expect(await ui.styleOf('search', property), `search ${property}`).toBe(expected);
      expect(await ui.styleOf('textarea', property), `textarea ${property}`).toBe(expected);
    }

    // Only the search input keeps room for an icon.
    expect(parseFloat(await ui.styleOf('search', 'padding-left')))
      .toBeGreaterThan(parseFloat(await ui.styleOf('input', 'padding-left')));
    expect(await ui.styleOf('textarea', 'padding-left')).toBe(await ui.styleOf('input', 'padding-left'));
  });

  test('right to left mirrors the search icon, the select\'s arrow and the marks', async() => {
    const read = async() => ({
      search: await ui.iconInBox('search-box-labeled', '.ht-field__icon', 'input'),
      arrow: await ui.iconInBox('select-box', '.ht-icon', 'select'),
      check: await ui.iconInBox('checkbox-row', '.ht-icon', 'input'),
      dot: await ui.iconInBox('radio-second', '.ht-icon', 'input'),
    });
    const ltr = await read();

    // Each of them sits off the middle, so a rule that ignored the direction would show.
    expect(ltr.search.fromLeft).toBeLessThan(ltr.search.fromRight);
    expect(ltr.arrow.fromRight).toBeLessThan(ltr.arrow.fromLeft);
    expect(ltr.check.fromLeft).toBeLessThan(ltr.check.fromRight);
    expect(ltr.dot.fromLeft).not.toBeCloseTo(ltr.dot.fromRight, 0);

    await ui.setDirection('rtl');

    const rtl = await read();

    for (const name of ['search', 'arrow', 'check', 'dot'] as const) {
      expect(rtl[name].fromRight, `${name}, from the right`).toBeCloseTo(ltr[name].fromLeft, 1);
      expect(rtl[name].fromLeft, `${name}, from the left`).toBeCloseTo(ltr[name].fromRight, 1);
      expect(rtl[name].offCenter, `${name}, off the middle`).toBeCloseTo(ltr[name].offCenter, 1);
    }
  });

  test('a disabled option is dimmed and does not answer the pointer', async({ page }) => {
    // Today's controls are not read here, and in the horizon theme the open column menu lies over
    // the list, so the pointer would never reach an option.
    await page.keyboard.press('Escape');
    await expect(page.locator('.htDropdownMenu').first()).toBeHidden();

    const enabled = ui.control('option');
    const disabled = ui.control('option-disabled');
    const fill = (testId: string) => ui.styleOf(testId, 'background-color');

    expect(await ui.styleOf('option-disabled', 'color')).not.toBe(await ui.styleOf('option', 'color'));
    await expect(disabled).toHaveCSS('cursor', 'default');

    const disabledAtRest = await fill('option-disabled');
    const enabledAtRest = await fill('option');

    await disabled.hover();
    expect(await fill('option-disabled')).toBe(disabledAtRest);

    // The pointer does tint an enabled option, so the check above can fail.
    await enabled.hover();
    expect(await fill('option')).not.toBe(enabledAtRest);
  });

  test('forced colors mark a focused text control and gray the mark of a disabled one', async({ page }) => {
    // Without forced colors the focus is the border and the fill, as on today's controls.
    await ui.control('input').focus();
    await expect(ui.control('input')).toHaveCSS('outline-style', 'none');

    await page.emulateMedia({ forcedColors: 'active' });

    for (const testId of ['input', 'textarea', 'select']) {
      await ui.control(testId).focus();
      await expect(ui.control(testId), testId).toHaveCSS('outline-style', 'solid');
      await expect(ui.control(testId), testId).toHaveCSS('outline-width', '2px');
    }

    await ui.control('select').blur();
    await expect(ui.control('select')).toHaveCSS('outline-style', 'none');

    // A disabled mark is not drawn like an enabled one.
    for (const control of ['checkbox-checked', 'radio-checked']) {
      const enabledMark = await ui.styleOf(control, 'color', ' + .ht-icon');

      expect(await ui.styleOf(`${control}-disabled`, 'color', ' + .ht-icon'), control).not.toBe(enabledMark);
    }
  });

  test('the list select\'s arrow sits where the condition select\'s arrow does', async() => {
    const { today, layer } = await ui.iconPlacement('list-select', 'inside');

    expect(today.isIcon).toBe(true);
    // The two selects differ in width, so the arrow is compared from the end it is placed against.
    expect({ ...layer, left: 0 }).toEqual({ ...today, left: 0 });
  });

  test('a button with an icon is as tall as a button without one', async() => {
    const plain = await ui.sizeOf('button');

    expect((await ui.sizeOf('button-with-icon')).height).toBe(plain.height);
    // An icon-only button is a square, and no smaller than a pointer target (WCAG 2.5.8).
    const iconOnly = await ui.sizeOf('button-icon-only');

    expect(iconOnly.width).toBe(iconOnly.height);
    expect(iconOnly.width).toBeGreaterThanOrEqual(24);
  });

  test('the box of a select is as wide as the select, in a field as wide as its container', async() => {
    const { layer } = await ui.selectArrowPlacement();
    const field = await ui.sizeOf('field-select');
    const select = await ui.sizeOf('select');

    // The field fills the 300px container; the select keeps its own width.
    expect(field.width).toBeGreaterThan(select.width + 100);
    expect(layer.boxWiderThanSelect).toBe(0);
  });

  test('a disabled select dims its box, with the fill and the arrow, and does not answer the pointer', async() => {
    const box = ui.control('select-box-disabled');

    await expect(box).toHaveCSS('opacity', '0.4');
    // The select itself is not dimmed a second time.
    await expect(ui.control('select-disabled')).toHaveCSS('opacity', '1');

    const restFill = await box.evaluate(element => getComputedStyle(element).backgroundColor);

    // The fill under the pointer is the fill at rest: the disabled rule outweighs the hover rule.
    await box.hover({ force: true });
    await expect(box).toHaveCSS('background-color', restFill);
  });

  test('a button disabled through data-ht-disabled has the colors of a disabled button', async() => {
    const disabled = ui.control('button-disabled');
    const keptFocusable = ui.control('button-kept-focusable');

    for (const property of ['background-color', 'border-top-color', 'color']) {
      const expected = await disabled.evaluate((element, name) => getComputedStyle(element).getPropertyValue(name), property);

      await expect(keptFocusable).toHaveCSS(property, expected);
    }

    // And not the fill of an enabled one, so the rule under test is what gives the colors.
    const enabledFill = await ui.control('button').evaluate(element => getComputedStyle(element).backgroundColor);

    await expect(keptFocusable).not.toHaveCSS('background-color', enabledFill);
  });

  test('an option of the listbox is as tall as a row of the grid, also with an empty label', async() => {
    const rowHeight = await ui.gridRowHeight();

    expect((await ui.sizeOf('option')).height).toBe(rowHeight);
    expect((await ui.sizeOf('option-empty')).height).toBe(rowHeight);
  });

  test('a hidden label and a hidden legend take no room and stay in the accessibility tree', async() => {
    expect(await ui.sizeOf('legend')).toEqual({ width: 1, height: 1 });
    // The field is as tall as its input: the hidden label adds nothing, and the gap skips it.
    expect((await ui.sizeOf('field-input')).height).toBe((await ui.sizeOf('input')).height);
    await expect(ui.layer.getByRole('textbox', { name: 'Value' })).toBeVisible();
    await expect(ui.layer.getByRole('group', { name: 'Operator', exact: true })).toBeVisible();
  });

  test('forced colors keep every control as today\'s and mark the current option', async({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });

    for (const control of CONTROLS) {
      expect(await ui.styleDifferences(control), control).toEqual({});
    }

    for (const control of WITH_BOX_AND_MARK) {
      expect(await ui.styleDifferences(control, '::before'), `${control}::before`).toEqual({});

      // The mark: forced colors would draw it on every box, so an off box hides it.
      const { today, layer } = await ui.iconPlacement(control);

      expect(layer, `${control} mark`).toEqual(today);
      expect(layer.visibility, `${control} mark`).toBe(control.endsWith('-checked') ? 'visible' : 'hidden');
    }

    const arrow = await ui.selectArrowPlacement();

    expect(arrow.layer.visibility).toBe('visible');

    // A disabled button that stays focusable is gray, as a natively disabled one, with its icon.
    for (const selector of ['', ' .ht-icon']) {
      const read = (testId: string) => ui.layer.locator(`[data-testid="${testId}"]${selector}`)
        .evaluate(element => getComputedStyle(element).color);
      const disabledColor = await read('button-disabled-with-icon');

      expect(await read('button-kept-focusable'), `kept focusable${selector}`).toBe(disabledColor);
      expect(await read('button-with-icon'), `enabled${selector}`).not.toBe(disabledColor);
    }

    // Its border is the gray of its text, which an enabled button's border is not. Compared with
    // its own text, not with a native disabled button: Firefox gives that one another border.
    const grayText = await ui.styleOf('button-kept-focusable', 'color');

    await expect(ui.control('button-kept-focusable')).toHaveCSS('border-top-color', grayText);
    await expect(ui.control('button-with-icon')).not.toHaveCSS('border-top-color', grayText);

    // Forced colors drops the box shadow that marks the current option; an outline stands in.
    await expect(ui.control('option-active')).toHaveCSS('outline-style', 'solid');
    await expect(ui.control('option-active')).toHaveCSS('outline-width', '2px');
    await expect(ui.control('option')).toHaveCSS('outline-style', 'none');
  });
});
