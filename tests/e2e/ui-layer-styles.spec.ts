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
const CONTROLS: ComparedControl[] = [
  'input', 'checkbox', 'checkbox-checked', 'radio', 'radio-checked', 'radio-first', 'radio-second',
  'select', 'select-box',
];
const WITH_BOX_AND_MARK: ComparedControl[] = ['checkbox', 'checkbox-checked', 'radio', 'radio-checked'];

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

  test('the select\'s arrow sits where the page size select\'s arrow does', async() => {
    const { today, layer } = await ui.selectArrowPlacement();

    expect(layer).toEqual(today);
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
    await expect(ui.layer.getByRole('group', { name: 'Operator' })).toBeVisible();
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
    expect(arrow.layer.color).toBe(arrow.today.color);

    // A disabled button that stays focusable is gray, as a natively disabled one, with its icon.
    for (const selector of ['', ' .ht-icon']) {
      const read = (testId: string) => ui.layer.locator(`[data-testid="${testId}"]${selector}`)
        .evaluate(element => getComputedStyle(element).color);
      const disabledColor = await read('button-disabled-with-icon');

      expect(await read('button-kept-focusable'), `kept focusable${selector}`).toBe(disabledColor);
      expect(await read('button-with-icon'), `enabled${selector}`).not.toBe(disabledColor);
    }

    // Forced colors drops the box shadow that marks the current option; an outline stands in.
    await expect(ui.control('option-active')).toHaveCSS('outline-style', 'solid');
    await expect(ui.control('option-active')).toHaveCSS('outline-width', '2px');
    await expect(ui.control('option')).toHaveCSS('outline-style', 'none');
  });
});
