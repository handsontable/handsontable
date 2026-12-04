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
    await expect(ui.control('button')).toBeVisible();

    const input = await ui.control('input').evaluate(element => getComputedStyle(element).paddingLeft);
    const select = await ui.control('select').evaluate(element => getComputedStyle(element).paddingLeft);

    // The page size select and the Filters input have different paddings in every theme.
    expect(input).not.toBe(select);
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
    // An icon-only button is a square.
    const iconOnly = await ui.sizeOf('button-icon-only');

    expect(iconOnly.width).toBe(iconOnly.height);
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
    }

    // Forced colors drops the box shadow that marks the current option; an outline stands in.
    await expect(ui.control('option-active')).toHaveCSS('outline-style', 'solid');
    await expect(ui.control('option-active')).toHaveCSS('outline-width', '2px');
    await expect(ui.control('option')).toHaveCSS('outline-style', 'none');
  });
});
