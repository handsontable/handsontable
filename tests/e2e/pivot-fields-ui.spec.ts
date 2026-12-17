import { test, expect, THEMES_TAG } from '../fixtures/test';
import {
  PivotPage,
  type PivotBox,
  type PivotFieldsUi,
  type PivotGeometry,
  type PivotPageOptions,
  type PivotZone,
} from '../fixtures/pages/PivotPage';

/**
 * The fields UI of the Pivot plugin (`pivot.fieldsUi`): the sidebar, a field pane in the `end` layout slot,
 * and the toolbar, zone columns in the `top` slot. The spec drives both through real presses, drags, and keys,
 * and asserts the outcome through the controller (`getConfig()`, the data of the pivot grid) and through the
 * roles and accessible names a user of assistive technology gets.
 *
 * Drags aim at points inside boxes and the layout cases compare boxes, so the spec declares the theme axis.
 */
const DEFAULT_VALUES = [{ field: 'revenue', aggregation: 'sum' }];
const REGIONS = ['Americas', 'Asia', 'Europe'];
// A grid tall enough for the sidebar to show its four zones without scrolling the pane.
const TALL = { height: 660 };
const FIELDS_UIS: PivotFieldsUi[] = ['sidebar', 'toolbar'];
const ZONES: PivotZone[] = ['filters', 'columns', 'rows', 'values'];
const ZONE_NAMES: Record<PivotZone, string> = { filters: 'Filters', columns: 'Columns', rows: 'Rows', values: 'Values' };

/**
 * Asserts two boxes are the same box, within a pixel.
 */
function expectSameBox(actual: PivotBox | null, expected: PivotBox, what: string): void {
  expect(actual, what).not.toBeNull();

  (['top', 'left', 'width', 'height'] as const).forEach((edge) => {
    expect(Math.abs((actual as PivotBox)[edge] - expected[edge]), `${what}: ${edge}`).toBeLessThanOrEqual(1);
  });
}

/**
 * Asserts the pivot view takes the grid area exactly while the source table is not laid out.
 */
function expectViewFillsGridArea(geometry: PivotGeometry): void {
  expect(geometry.pivotVisible).toBe(true);
  expect(geometry.sourceVisible).toBe(false);
  expect(geometry.gridArea.width).toBeGreaterThan(0);
  expect(geometry.gridArea.height).toBeGreaterThan(0);
  expectSameBox(geometry.replacement, geometry.gridArea, 'the replacement element');
  expectSameBox(geometry.nestedRoot, geometry.gridArea, 'the root of the nested grid');
  expectSameBox(geometry.nestedHolder, geometry.gridArea, 'the holder of the nested grid');
}

/**
 * Returns the first column of the pivot grid's data: the row labels.
 */
async function rowLabels(pivot: PivotPage): Promise<unknown[]> {
  return (await pivot.getPivotData()).map(row => row[0]);
}

/**
 * Presses Tab until the focus is outside the element, at most `limit` times, and tells whether it left.
 */
async function tabOutOf(pivot: PivotPage, element: 'sidebar' | 'toolbar', limit: number): Promise<boolean> {
  for (let i = 0; i < limit; i += 1) {
    await pivot.page.keyboard.press('Tab');

    if (await pivot[element].locator(':focus').count() === 0) {
      return true;
    }
  }

  return false;
}

test.describe('Pivot fields UI: the sidebar', { tag: THEMES_TAG }, () => {
  let pivot: PivotPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    pivot = new PivotPage(page, theme, bundle);
  });

  /**
   * Opens the fixture with the sidebar in a tall grid.
   */
  async function openTall(options: PivotPageOptions = {}): Promise<void> {
    await pivot.goto({ fieldsUi: 'sidebar', ...options });
    await pivot.rebuild(TALL);
    await expect(pivot.sidebar).toBeVisible();
  }

  test('builds a pivot from checked fields, and the first edit turns the pivot on', async() => {
    await pivot.goto({ fieldsUi: 'sidebar', layout: 'empty', wizard: false });

    await expect(pivot.sidebar).toHaveAttribute('aria-label', 'Pivot fields');
    await expect(pivot.pivotSwitch).toHaveAttribute('aria-checked', 'false');
    expect(await pivot.isPivotOn()).toBe(false);

    await pivot.fieldCheckbox('Region').check();

    await expect(pivot.pivotView).toBeVisible();
    await expect(pivot.pivotSwitch).toHaveAttribute('aria-checked', 'true');
    expect(await pivot.isPivotOn()).toBe(true);

    await pivot.fieldCheckbox('Revenue').check();

    await expect.poll(() => pivot.getConfig()).toMatchObject({ rows: ['region'], columns: [], values: DEFAULT_VALUES });
    expect(await pivot.pillTexts('rows')).toEqual(['Region']);
    expect(await pivot.pillTexts('values')).toEqual(['Sum of Revenue']);

    const data = await pivot.getPivotData();

    expect(data.map(row => row[0])).toEqual([...REGIONS, 'Grand total']);
    data.forEach(row => expect(typeof row[1]).toBe('number'));

    await pivot.fieldCheckbox('Region').uncheck();

    await expect.poll(async() => (await pivot.getConfig()).rows).toEqual([]);
    await expect(pivot.pills('rows')).toHaveCount(0);
  });

  test('drags a field from the list into a zone', async() => {
    await openTall({ enabled: true });

    await pivot.drag(pivot.fieldRow('category'), pivot.zone('columns'),
      box => ({ x: box.left + (box.width / 2), y: box.top + (box.height / 2) }), { release: false });

    await expect(pivot.dragGhost).toHaveText(/Category/);
    await pivot.page.mouse.up();

    await expect(pivot.dragGhost).toHaveCount(0);
    await expect.poll(async() => (await pivot.getConfig()).columns).toEqual(['category']);
    expect(await pivot.pillTexts('columns')).toEqual(['Category']);
    await expect(pivot.fieldCheckbox('Category')).toBeChecked();
  });

  test('reorders two pills of a zone with a drag, both ways, with the insertion line shown', async() => {
    await openTall({ enabled: true });
    await pivot.setConfig({ rows: ['region', 'country'], columns: [], values: DEFAULT_VALUES });
    await expect(pivot.pills('rows')).toHaveCount(2);

    // Country before Region: the inline-start edge of the Region pill.
    await pivot.drag(pivot.pillLabel('rows', 'country'), pivot.pills('rows').first(),
      box => ({ x: box.left + 3, y: box.top + (box.height / 2) }), { release: false });
    await expect(pivot.dropLine).toHaveCount(1);
    await pivot.page.mouse.up();

    await expect.poll(async() => (await pivot.getConfig()).rows).toEqual(['country', 'region']);
    await expect(pivot.dropLine).toHaveCount(0);
    await expect(pivot.dragGhost).toHaveCount(0);

    // And back: Country after Region, the inline-end edge of the Region pill.
    await pivot.drag(pivot.pillLabel('rows', 'country'), pivot.pills('rows').last(),
      box => ({ x: box.right - 3, y: box.top + (box.height / 2) }));

    await expect.poll(async() => (await pivot.getConfig()).rows).toEqual(['region', 'country']);
    expect(await pivot.pillTexts('rows')).toEqual(['Region', 'Country']);
  });

  test('changes the aggregation from the menu of a Values pill', async() => {
    await openTall({ enabled: true });

    await pivot.pillLabel('values', 0).click();
    await expect(pivot.menuItem('Sum', 'menuitemcheckbox')).toHaveAttribute('aria-checked', 'true');
    await pivot.menuItem('Average', 'menuitemcheckbox').click();

    await expect(pivot.menus).toHaveCount(0);
    await expect.poll(async() => (await pivot.getConfig()).values).toEqual([{ field: 'revenue', aggregation: 'avg' }]);
    expect(await pivot.pillTexts('values')).toEqual(['Average of Revenue']);
  });

  test('follows a menu path three submenus deep: Show values as, Difference From, the base field, the item', async() => {
    await openTall({ enabled: true });

    await pivot.pillLabel('values', 0).click();
    await pivot.openSubmenu('Show values as');
    await pivot.openSubmenu('Difference From');
    await pivot.openSubmenu('Region');

    expect(await pivot.menuLabels()).toEqual(['(previous)', '(next)', ...REGIONS]);

    await pivot.menuItem('(previous)', 'menuitemcheckbox').click();

    await expect(pivot.menus).toHaveCount(0);
    await expect.poll(async() => (await pivot.getConfig()).values).toEqual([{
      field: 'revenue',
      aggregation: 'sum',
      showAs: { type: 'differenceFrom', field: 'region', item: { kind: 'previous' } },
    }]);
    expect(await pivot.pillTexts('values')).toEqual(['Sum of Revenue (Difference From)']);

    // The first region has no previous one, so its cell is empty; the next ones hold a difference.
    const data = await pivot.getPivotData();

    expect(data[0][1] ?? null).toBeNull();
    expect(typeof data[1][1]).toBe('number');
  });

  test('closes a menu with an open submenu on a press outside, and on Escape level by level', async() => {
    await openTall({ enabled: true });

    await pivot.pillLabel('values', 0).click();
    await pivot.openSubmenu('Show values as');
    await pivot.page.keyboard.press('Escape');
    await expect(pivot.menus).toHaveCount(1);
    await pivot.page.keyboard.press('Escape');
    await expect(pivot.menus).toHaveCount(0);
    await expect(pivot.pillLabel('values', 0)).toBeFocused();

    await pivot.pillLabel('values', 0).click();
    await pivot.openSubmenu('Show values as');
    await pivot.pivotView.click({ position: { x: 20, y: 200 } });

    await expect(pivot.menus).toHaveCount(0);
    expect((await pivot.getConfig()).values).toEqual(DEFAULT_VALUES);
  });

  test('keeps the pane in place, as the same node, when switching between the source and the pivot', async() => {
    await pivot.goto({ fieldsUi: 'sidebar', pagination: true });
    await pivot.markFieldsUi();

    const before = await pivot.boxOf(pivot.sidebar);

    await pivot.pivotSwitch.click();
    await expect(pivot.pivotView).toBeVisible();
    await expect(pivot.pivotSwitch).toHaveAttribute('aria-checked', 'true');
    expect(await pivot.isMarkedFieldsUi()).toBe(true);
    expectSameBox(await pivot.boxOf(pivot.sidebar), before, 'the pane with the pivot shown');

    await pivot.pivotSwitch.click();
    await expect(pivot.pivotView).toBeHidden();
    await expect(pivot.pivotSwitch).toHaveAttribute('aria-checked', 'false');
    expect(await pivot.isMarkedFieldsUi()).toBe(true);
    expectSameBox(await pivot.boxOf(pivot.sidebar), before, 'the pane with the source shown');
    await expect(pivot.sidebar).toHaveCount(1);
  });

  test('fills the table area beside the pane, on a container resize, and when the pane collapses', async() => {
    await pivot.goto({ fieldsUi: 'sidebar', enabled: true, pagination: true });
    await expect(pivot.pivotView).toBeVisible();

    let geometry = await pivot.geometry();
    const paneWidth = geometry.slots.end.width;

    expectViewFillsGridArea(geometry);
    expect(paneWidth).toBeGreaterThan(100);
    expect(geometry.slots.bottom.height).toBeGreaterThan(0);
    expect(Math.abs(geometry.slots.end.right - geometry.wrapper.right)).toBeLessThanOrEqual(1);
    expect(Math.abs(geometry.slots.end.left - geometry.gridArea.right)).toBeLessThanOrEqual(1);
    expect(Math.abs(geometry.slots.bottom.top - geometry.gridArea.bottom)).toBeLessThanOrEqual(1);
    expectSameBox(await pivot.boxOf(pivot.sidebar), geometry.slots.end, 'the pane in the end slot');

    await pivot.resizeContainer(760);

    await expect.poll(async() => (await pivot.geometry()).wrapper.width).toBeCloseTo(760, 0);
    await expect.poll(async() => {
      const { gridArea, nestedHolder } = await pivot.geometry();

      return Math.abs(gridArea.width - (nestedHolder?.width ?? 0));
    }).toBeLessThanOrEqual(1);
    geometry = await pivot.geometry();
    expectViewFillsGridArea(geometry);
    expect(Math.abs(geometry.slots.end.width - paneWidth)).toBeLessThanOrEqual(1);
    expect(Math.abs(geometry.gridArea.width - (760 - paneWidth))).toBeLessThanOrEqual(1);

    await pivot.button('Collapse pivot panel').click();

    await expect(pivot.sidebar).toHaveAttribute('data-ht-collapsed', '');
    await expect.poll(async() => (await pivot.geometry()).slots.end.width).toBeLessThan(paneWidth);
    await expect.poll(async() => {
      const { gridArea, nestedHolder } = await pivot.geometry();

      return Math.abs(gridArea.width - (nestedHolder?.width ?? 0));
    }).toBeLessThanOrEqual(1);
    geometry = await pivot.geometry();
    expectViewFillsGridArea(geometry);
    expect(geometry.gridArea.width).toBeGreaterThan(760 - paneWidth);
    // The collapsed strip keeps the switch.
    await expect(pivot.pivotSwitch).toBeVisible();

    await pivot.button('Expand pivot panel').click();

    await expect(pivot.sidebar).not.toHaveAttribute('data-ht-collapsed');
    await expect.poll(async() => {
      const { gridArea, nestedHolder } = await pivot.geometry();

      return Math.abs(gridArea.width - (760 - paneWidth)) + Math.abs(gridArea.width - (nestedHolder?.width ?? 0));
    }).toBeLessThanOrEqual(2);
    expectViewFillsGridArea(await pivot.geometry());
  });

  test('works by keyboard alone: every stop has a role and a name', async() => {
    await openTall({ enabled: true });
    await pivot.setConfig({ rows: ['region', 'country'], columns: [], values: DEFAULT_VALUES });
    await expect(pivot.pills('rows')).toHaveCount(2);

    const { keyboard } = pivot.page;

    // From the page: the pivot grid comes first (its row of two cells), then the pane's header controls.
    await keyboard.press('Tab');
    await expect(pivot.pivotCell(0, 0)).toBeFocused();
    await keyboard.press('Tab');
    await expect(pivot.pivotCell(0, 1)).toBeFocused();
    await keyboard.press('Tab');
    await expect(pivot.pivotSwitch).toBeFocused();
    expect(await pivot.focused()).toEqual({ role: 'switch', name: 'Pivot' });
    await keyboard.press('Tab');
    expect(await pivot.focused()).toEqual({ role: 'button', name: 'Reset' });
    await keyboard.press('Tab');
    expect(await pivot.focused()).toEqual({ role: 'button', name: 'More options' });
    await keyboard.press('Tab');
    expect(await pivot.focused()).toEqual({ role: 'button', name: 'Collapse pivot panel' });

    // The search narrows the list; ArrowDown goes to the list, Space checks the field.
    await keyboard.press('Tab');
    await expect(pivot.fieldSearch).toBeFocused();
    expect(await pivot.focused()).toEqual({ role: 'searchbox', name: 'Search fields' });
    await keyboard.type('categ');
    await expect(pivot.sidebar.getByRole('checkbox')).toHaveCount(1);
    await keyboard.press('ArrowDown');
    await expect(pivot.fieldCheckbox('Category')).toBeFocused();
    expect(await pivot.focused()).toEqual({ role: 'checkbox', name: 'Category' });
    await keyboard.press('Space');
    await expect(pivot.fieldCheckbox('Category')).toBeChecked();
    await expect.poll(async() => (await pivot.getConfig()).rows).toEqual(['region', 'country', 'category']);

    // Past the list: the swap button, then the pills, each a label button and a remove button.
    await keyboard.press('Tab');
    expect(await pivot.focused()).toEqual({ role: 'button', name: 'Swap rows and columns' });
    await keyboard.press('Tab');
    await expect(pivot.pillLabel('rows', 'region')).toBeFocused();
    expect(await pivot.focused()).toEqual({ role: 'button', name: 'Region' });

    // Enter opens the pill's menu; arrows and Enter pick "Move ▸ Move down"; the focus returns to the pill.
    await keyboard.press('Enter');
    await expect(pivot.menus).toHaveCount(1);
    await expect(pivot.menuItem('Subtotals')).toBeFocused();
    await keyboard.press('ArrowDown');
    await expect(pivot.menuItem('Move')).toBeFocused();
    await keyboard.press('ArrowRight');
    await expect(pivot.menus).toHaveCount(2);
    await expect(pivot.menuItem('Move down')).toBeFocused();
    await keyboard.press('Enter');

    await expect(pivot.menus).toHaveCount(0);
    await expect.poll(async() => (await pivot.getConfig()).rows).toEqual(['country', 'region', 'category']);
    await expect(pivot.pillLabel('rows', 'region')).toBeFocused();

    // The remove button of the pill.
    await keyboard.press('Tab');
    expect(await pivot.focused()).toEqual({ role: 'button', name: 'Remove Region' });
    await keyboard.press('Enter');
    await expect.poll(async() => (await pivot.getConfig()).rows).toEqual(['country', 'category']);
    await expect(pivot.sidebar.locator(':focus')).toHaveCount(1);

    // Tab leaves the pane.
    expect(await tabOutOf(pivot, 'sidebar', 12)).toBe(true);
  });

  test('resets the layout, and the More menu changes the totals', async() => {
    await openTall({ enabled: true });

    await pivot.button('More options').click();
    await pivot.openSubmenu('Grand total row');
    await expect(pivot.menuItem('Bottom', 'menuitemradio')).toHaveAttribute('aria-checked', 'true');
    await pivot.menuItem('Off', 'menuitemradio').click();

    await expect(pivot.menus).toHaveCount(0);
    await expect.poll(async() => (await pivot.getConfig()).totals).toMatchObject({ grandRow: 'off' });
    await expect.poll(() => rowLabels(pivot)).toEqual(REGIONS);
    await expect(pivot.button('More options')).toBeFocused();

    await pivot.fieldCheckbox('Country').check();
    await expect.poll(async() => (await pivot.getConfig()).rows).toEqual(['region', 'country']);

    await pivot.button('Reset').click();

    await expect.poll(async() => (await pivot.getConfig()).rows).toEqual([]);
    expect(await pivot.getConfig()).toMatchObject({ rows: [], columns: [], values: [] });
    await expect(pivot.zone('rows').locator('.ht-pivot-pill')).toHaveCount(0);
  });

  test('opens the pivot value filter for a field of a grouped date, from the list and from its Filters pill', async() => {
    await openTall({ enabled: true, filters: true, dropdownMenu: true });

    // Checking a date groups it into years, quarters, and months.
    await pivot.fieldCheckbox('Order date').check();
    await expect.poll(async() => (await pivot.getConfig()).rows)
      .toEqual(['region', 'orderDate#years', 'orderDate#quarters', 'orderDate']);

    await pivot.fieldCheckbox('Years (Order date)').focus();
    await pivot.page.keyboard.press('Enter');
    await pivot.menuItem('Filter Years (Order date)…').click();

    await expect(pivot.valueFilter).toBeVisible();
    await expect(pivot.valueFilter).toHaveAttribute('role', 'dialog');
    await expect(pivot.valueFilter).toHaveAttribute('aria-label', 'Filter Years (Order date)');
    await expect(pivot.valueFilter.getByRole('checkbox', { name: '2022' })).toBeChecked();

    await pivot.valueFilter.getByText('2022', { exact: true }).click();
    await pivot.valueFilter.getByRole('button', { name: 'OK' }).click();

    await expect(pivot.valueFilter).toBeHidden();
    await expect(pivot.pills('filters')).toHaveCount(1);
    await expect.poll(() => rowLabels(pivot)).not.toContain('2022');
    expect(await rowLabels(pivot)).toContain('2023');

    await pivot.pills('filters').first().locator('.ht-pivot-pill__label').click();

    await expect(pivot.valueFilter).toBeVisible();
    await expect(pivot.valueFilter.getByRole('checkbox', { name: '2022' })).not.toBeChecked();
    await expect(pivot.valueFilter.getByRole('checkbox', { name: '2023' })).toBeChecked();
  });

  test('swaps rows and columns from the Rows header, and a second press restores them', async() => {
    await openTall({ enabled: true });
    await pivot.setConfig({ rows: ['region'], columns: ['category'], values: DEFAULT_VALUES });
    await expect(pivot.pills('columns')).toHaveCount(1);

    await pivot.button('Swap rows and columns').click();

    await expect.poll(() => pivot.getConfig()).toMatchObject({ rows: ['category'], columns: ['region'] });
    expect(await pivot.pillTexts('rows')).toEqual(['Category']);
    expect(await pivot.pillTexts('columns')).toEqual(['Region']);

    await pivot.button('Swap rows and columns').click();

    await expect.poll(() => pivot.getConfig()).toMatchObject({ rows: ['region'], columns: ['category'] });
  });

  test('removes a pill with its remove button and with a drag out of the pane', async() => {
    await openTall({ enabled: true });
    await pivot.setConfig({ rows: ['region', 'country'], columns: [], values: DEFAULT_VALUES });
    await expect(pivot.pills('rows')).toHaveCount(2);

    await pivot.pillRemove('rows', 'region').click();

    await expect.poll(async() => (await pivot.getConfig()).rows).toEqual(['country']);
    await expect(pivot.fieldCheckbox('Region')).not.toBeChecked();

    await pivot.drag(pivot.pillLabel('rows', 'country'), pivot.gridArea,
      box => ({ x: box.left + (box.width / 2), y: box.top + (box.height / 2) }));

    await expect.poll(async() => (await pivot.getConfig()).rows).toEqual([]);
    await expect(pivot.pills('rows')).toHaveCount(0);
    await expect(pivot.pills('values')).toHaveCount(1);
  });

  test('blocks a field over the zone that already holds it, and the drop changes nothing', async() => {
    await openTall({ enabled: true });

    await pivot.drag(pivot.fieldRow('region'), pivot.zone('rows'),
      box => ({ x: box.right - 20, y: box.top + (box.height / 2) }), { release: false });

    await expect(pivot.zone('rows')).toHaveAttribute('data-ht-pivot-drop-state', 'blocked');
    await expect(pivot.dropLine).toHaveCount(0);
    await pivot.page.mouse.up();

    await expect(pivot.dragGhost).toHaveCount(0);
    expect((await pivot.getConfig()).rows).toEqual(['region']);
  });

  test('turns the subtotals of one field off from the menu of its Rows pill', async() => {
    await openTall({ enabled: true });
    await pivot.setConfig({ rows: ['region', 'country'], columns: [], values: DEFAULT_VALUES });
    await expect(pivot.pills('rows')).toHaveCount(2);

    await pivot.pillLabel('rows', 'region').click();
    await pivot.openSubmenu('Subtotals');
    await expect(pivot.menuItem('Automatic', 'menuitemcheckbox')).toHaveAttribute('aria-checked', 'true');
    await pivot.menuItem('None', 'menuitemcheckbox').click();

    await expect.poll(async() => (await pivot.getConfig()).totals).toMatchObject({ fieldSubtotals: { region: 'none' } });
  });

  test('announces an added field in the polite live region', async() => {
    await openTall({ enabled: true });

    await pivot.fieldCheckbox('Country').check();

    await expect(pivot.politeRegion).toHaveText(/Country/);
    await expect(pivot.politeRegion).toHaveText(/Rows/);
  });
});

test.describe('Pivot fields UI: the toolbar', { tag: THEMES_TAG }, () => {
  let pivot: PivotPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    pivot = new PivotPage(page, theme, bundle);
  });

  test('builds a pivot through the add menus, and the first edit turns the pivot on', async() => {
    await pivot.goto({ fieldsUi: 'toolbar', layout: 'empty', wizard: false });

    await expect(pivot.toolbar).toHaveAttribute('aria-label', 'Pivot fields');
    expect(await pivot.isPivotOn()).toBe(false);

    await pivot.addButton('rows').click();
    await pivot.menuItem('Region').click();

    await expect(pivot.pivotView).toBeVisible();
    await expect(pivot.pivotSwitch).toHaveAttribute('aria-checked', 'true');

    await pivot.addButton('columns').click();
    await pivot.menuItem('Category').click();
    await pivot.addButton('values').click();
    await pivot.openSubmenu('Revenue');
    await pivot.menuItem('Sum', 'menuitemcheckbox').click();

    await expect(pivot.menus).toHaveCount(0);
    await expect.poll(() => pivot.getConfig())
      .toMatchObject({ rows: ['region'], columns: ['category'], values: DEFAULT_VALUES });
    expect(await pivot.pillTexts('rows')).toEqual(['Region']);
    expect(await pivot.pillTexts('columns')).toEqual(['Category']);
    expect(await pivot.pillTexts('values')).toEqual(['Sum of Revenue']);
    expect(await rowLabels(pivot)).toEqual([...REGIONS, 'Grand total']);
    // A field a zone holds is no longer offered there.
    await pivot.addButton('rows').click();
    expect(await pivot.menuLabels()).not.toContain('Region');
  });

  test('shows "Drag fields here" in each empty zone, hides it when a field lands, and takes a drop on it', async() => {
    await pivot.goto({ fieldsUi: 'toolbar', layout: 'empty', wizard: false });

    const hint = (zone: PivotZone) => pivot.zone(zone).locator('.ht-pivot-toolbar__hint');
    const emptyBar = await pivot.boxOf(pivot.toolbar);

    for (const zone of ZONES) {
      await expect(hint(zone)).toBeVisible();
      await expect(hint(zone)).toHaveText('Drag fields here');
      // The hint is no part of a name: the zone and its add button keep theirs.
      await expect(pivot.zone(zone)).toHaveAccessibleName(ZONE_NAMES[zone]);
      await expect(pivot.addButton(zone)).toHaveAccessibleName(`Add ${zone} field`);
    }

    await pivot.addButton('rows').click();
    await pivot.menuItem('Region').click();

    await expect(pivot.pills('rows')).toHaveCount(1);
    await expect(hint('rows')).toHaveCount(0);
    await expect(hint('columns')).toBeVisible();
    await expect(pivot.toolbar.locator('.ht-pivot-toolbar__hint')).toHaveCount(3);
    // The hint is as tall as a pill: the bar keeps its height when the first field lands.
    expect((await pivot.boxOf(pivot.toolbar)).height).toBeCloseTo(emptyBar.height, 0);

    // A drop right on the hint text lands in that zone: the hint takes no pointer event.
    await pivot.drag(pivot.pillLabel('rows', 'region'), hint('columns'),
      box => ({ x: box.left + 12, y: box.top + (box.height / 2) }));

    await expect.poll(() => pivot.getConfig()).toMatchObject({ rows: [], columns: ['region'] });
    expect(await pivot.pillTexts('columns')).toEqual(['Region']);
    await expect(hint('columns')).toHaveCount(0);
    await expect(hint('rows')).toHaveText('Drag fields here');
  });

  test('drags a pill to another zone, and a drag out of the bar removes it', async() => {
    await pivot.goto({ fieldsUi: 'toolbar', enabled: true });

    await pivot.drag(pivot.pillLabel('rows', 'region'), pivot.zone('columns'),
      box => ({ x: box.left + (box.width / 2), y: box.bottom - 8 }));

    await expect.poll(() => pivot.getConfig()).toMatchObject({ rows: [], columns: ['region'] });
    expect(await pivot.pillTexts('columns')).toEqual(['Region']);

    await pivot.drag(pivot.pillLabel('columns', 'region'), pivot.gridArea,
      box => ({ x: box.left + (box.width / 2), y: box.top + (box.height / 2) }));

    await expect.poll(() => pivot.getConfig()).toMatchObject({ rows: [], columns: [] });
    await expect(pivot.pills('columns')).toHaveCount(0);
    await expect(pivot.pills('values')).toHaveCount(1);
  });

  test('reorders two pills of a zone with a drag', async() => {
    await pivot.goto({ fieldsUi: 'toolbar', enabled: true });
    await pivot.setConfig({ rows: ['region', 'country'], columns: [], values: DEFAULT_VALUES });
    await expect(pivot.pills('rows')).toHaveCount(2);

    // The pills of a toolbar zone stack: the top edge of the first pill is the slot before it.
    await pivot.drag(pivot.pillLabel('rows', 'country'), pivot.pills('rows').first(),
      box => ({ x: box.left + (box.width / 2), y: box.top + 2 }), { release: false });
    await expect(pivot.dropLine).toHaveCount(1);
    await pivot.page.mouse.up();

    await expect.poll(async() => (await pivot.getConfig()).rows).toEqual(['country', 'region']);
    expect(await pivot.pillTexts('rows')).toEqual(['Country', 'Region']);
  });

  test('changes how a value is shown from the menu of its pill', async() => {
    await pivot.goto({ fieldsUi: 'toolbar', enabled: true });

    await pivot.pillLabel('values', 0).click();
    await pivot.openSubmenu('Show values as');
    await pivot.menuItem('% of Grand Total', 'menuitemcheckbox').click();

    await expect(pivot.menus).toHaveCount(0);
    await expect.poll(async() => (await pivot.getConfig()).values)
      .toEqual([{ field: 'revenue', aggregation: 'sum', showAs: { type: 'percentOfGrandTotal' } }]);
    await expect.poll(async() => Number((await pivot.getPivotData()).at(-1)?.at(-1))).toBeCloseTo(1, 6);
  });

  test('keeps the bar in place, as the same node, when switching between the source and the pivot', async() => {
    await pivot.goto({ fieldsUi: 'toolbar', pagination: true });
    await pivot.markFieldsUi();

    const before = await pivot.boxOf(pivot.toolbar);

    await pivot.pivotSwitch.click();
    await expect(pivot.pivotView).toBeVisible();
    expect(await pivot.isMarkedFieldsUi()).toBe(true);
    expectSameBox(await pivot.boxOf(pivot.toolbar), before, 'the bar with the pivot shown');

    await pivot.pivotSwitch.click();
    await expect(pivot.pivotView).toBeHidden();
    expect(await pivot.isMarkedFieldsUi()).toBe(true);
    expectSameBox(await pivot.boxOf(pivot.toolbar), before, 'the bar with the source shown');
    await expect(pivot.toolbar).toHaveCount(1);
  });

  test('fills the table area under the bar, and on a container resize', async() => {
    await pivot.goto({ fieldsUi: 'toolbar', enabled: true, pagination: true });
    await expect(pivot.pivotView).toBeVisible();

    let geometry = await pivot.geometry();

    expectViewFillsGridArea(geometry);
    expect(geometry.slots.top.height).toBeGreaterThan(20);
    expect(geometry.slots.bottom.height).toBeGreaterThan(0);
    expect(Math.abs(geometry.slots.top.bottom - geometry.gridArea.top)).toBeLessThanOrEqual(1);
    expect(Math.abs(geometry.slots.bottom.top - geometry.gridArea.bottom)).toBeLessThanOrEqual(1);
    expect(Math.abs(geometry.gridArea.width - geometry.wrapper.width)).toBeLessThanOrEqual(1);
    expectSameBox(await pivot.boxOf(pivot.toolbar), geometry.slots.top, 'the bar in the top slot');

    await pivot.resizeContainer(700);

    await expect.poll(async() => {
      const { gridArea, nestedHolder } = await pivot.geometry();

      return Math.abs(gridArea.width - 700) + Math.abs(gridArea.width - (nestedHolder?.width ?? 0));
    }).toBeLessThanOrEqual(2);
    geometry = await pivot.geometry();
    expectViewFillsGridArea(geometry);
    expect(Math.abs(geometry.slots.top.bottom - geometry.gridArea.top)).toBeLessThanOrEqual(1);
    expect(Math.abs(geometry.slots.bottom.bottom - geometry.wrapper.bottom)).toBeLessThanOrEqual(1);
  });

  test('works by keyboard alone: every stop has a role and a name', async() => {
    await pivot.goto({ fieldsUi: 'toolbar', enabled: true });

    const { keyboard } = pivot.page;
    const stops = [];

    for (let i = 0; i < 5; i += 1) {
      await keyboard.press('Tab');
      stops.push(await pivot.focused());
    }

    expect(stops).toEqual([
      { role: 'switch', name: 'Pivot' },
      { role: 'button', name: 'Add filters field' },
      { role: 'button', name: 'Add columns field' },
      { role: 'button', name: 'Swap rows and columns' },
      { role: 'button', name: 'Add rows field' },
    ]);

    // Enter opens the add menu on its first item; Enter adds it, and the focus returns to the [+].
    await keyboard.press('Enter');
    await expect(pivot.menuItem('Country')).toBeFocused();
    await keyboard.press('Enter');

    await expect(pivot.menus).toHaveCount(0);
    await expect.poll(async() => (await pivot.getConfig()).rows).toEqual(['region', 'country']);
    await expect(pivot.addButton('rows')).toBeFocused();

    // The pill: its label button, then its remove button; Delete on the label removes the pill.
    await keyboard.press('Tab');
    expect(await pivot.focused()).toEqual({ role: 'button', name: 'Region' });
    await keyboard.press('Tab');
    expect(await pivot.focused()).toEqual({ role: 'button', name: 'Remove Region' });
    await keyboard.press('Shift+Tab');
    await keyboard.press('Delete');

    await expect.poll(async() => (await pivot.getConfig()).rows).toEqual(['country']);
    await expect(pivot.toolbar.locator(':focus')).toHaveCount(1);
    expect(await tabOutOf(pivot, 'toolbar', 12)).toBe(true);
  });

  test('swaps rows and columns, and a double-click on a remove button removes one pill', async() => {
    await pivot.goto({ fieldsUi: 'toolbar', enabled: true });
    await pivot.setConfig({ rows: ['region', 'country'], columns: ['category'], values: DEFAULT_VALUES });
    await expect(pivot.pills('rows')).toHaveCount(2);

    await pivot.button('Swap rows and columns').click();

    await expect.poll(() => pivot.getConfig()).toMatchObject({ rows: ['category'], columns: ['region', 'country'] });
    expect(await rowLabels(pivot)).toEqual(['Accessories', 'Bikes', 'Parts', 'Grand total']);

    // The second press of a double-click must not remove the pill that slides under the pointer.
    await pivot.pillRemove('columns', 'region').dblclick();

    await expect.poll(async() => (await pivot.getConfig()).columns).toEqual(['country']);
    expect(await pivot.pillTexts('columns')).toEqual(['Country']);
  });

  test('resets the layout, and the More menu changes the totals', async() => {
    await pivot.goto({ fieldsUi: 'toolbar', enabled: true });

    await pivot.button('More options').click();
    await pivot.openSubmenu('Grand total row');
    await pivot.menuItem('Off', 'menuitemradio').click();

    await expect.poll(async() => (await pivot.getConfig()).totals).toMatchObject({ grandRow: 'off' });
    await expect.poll(() => rowLabels(pivot)).toEqual(REGIONS);
    await expect(pivot.button('More options')).toBeFocused();

    await pivot.button('Reset').click();

    await expect.poll(() => pivot.getConfig()).toMatchObject({ rows: [], columns: [], values: [] });
    await expect(pivot.toolbar.locator('.ht-pivot-pill')).toHaveCount(0);
  });

  test('opens the source grid filter for a plain field, from the add menu and from its Filters pill', async() => {
    await pivot.goto({ fieldsUi: 'toolbar', enabled: true, filters: true, dropdownMenu: true });

    await pivot.addButton('filters').click();
    await pivot.menuItem('Category').click();

    await expect(pivot.sourceFilterMenu).toBeVisible();
    await expect(pivot.valueFilter).toHaveCount(0);

    const values = pivot.sourceFilterMenu.locator('.ht-filters-value-list li');

    await expect(values).toHaveText(['Accessories', 'Bikes', 'Parts']);
    await values.filter({ hasText: 'Parts' }).locator('label').click();
    await pivot.sourceFilterMenu.getByRole('button', { name: 'OK' }).click();

    await expect(pivot.sourceFilterMenu).toBeHidden();
    await expect(pivot.pills('filters')).toHaveCount(1);
    expect(await pivot.pillTexts('filters')).toEqual(['Category: 2 of 3']);
    await expect(pivot.addButton('filters')).toBeFocused();
    expect(new Set((await pivot.getSourceData()).map(row => row[2]))).toEqual(new Set(['Accessories', 'Bikes']));

    await pivot.pills('filters').first().locator('.ht-pivot-pill__label').click();

    await expect(pivot.sourceFilterMenu).toBeVisible();
  });
});

test.describe('Pivot fields UI: right to left', { tag: THEMES_TAG }, () => {
  let pivot: PivotPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    pivot = new PivotPage(page, theme, bundle);
  });

  test('puts the pane on the left, opens a menu on the inline-start side, and reorders pills with a drag', async() => {
    await pivot.goto({ fieldsUi: 'sidebar', enabled: true, rtl: true });
    await pivot.rebuild(TALL);
    await pivot.setConfig({ rows: ['region', 'country'], columns: [], values: DEFAULT_VALUES });
    await expect(pivot.pills('rows')).toHaveCount(2);

    const geometry = await pivot.geometry();

    expectViewFillsGridArea(geometry);
    expect(Math.abs(geometry.slots.end.left - geometry.wrapper.left)).toBeLessThanOrEqual(1);
    expect(Math.abs(geometry.slots.end.right - geometry.gridArea.left)).toBeLessThanOrEqual(1);

    // The first pill is on the right.
    const [first, second] = [
      await pivot.boxOf(pivot.pills('rows').first()),
      await pivot.boxOf(pivot.pills('rows').last()),
    ];

    expect(first.top === second.top ? first.left > second.left : first.top < second.top).toBe(true);

    // A menu lines up with the inline-start (right) edge of its pill.
    await pivot.pillLabel('values', 0).click();
    await expect(pivot.menus).toHaveCount(1);

    const menu = await pivot.boxOf(pivot.menus.first());
    const anchor = await pivot.boxOf(pivot.pillLabel('values', 0));

    expect(Math.abs(menu.right - anchor.right)).toBeLessThan(Math.abs(menu.left - anchor.left));
    await expect(pivot.menus.first()).toHaveAttribute('dir', 'rtl');
    await pivot.page.keyboard.press('Escape');
    await expect(pivot.menus).toHaveCount(0);

    // Country before Region: in a right-to-left zone the slot before a pill is at its right edge.
    await pivot.drag(pivot.pillLabel('rows', 'country'), pivot.pills('rows').first(),
      box => ({ x: box.right - 3, y: box.top + (box.height / 2) }));

    await expect.poll(async() => (await pivot.getConfig()).rows).toEqual(['country', 'region']);
    expect(await pivot.pillTexts('rows')).toEqual(['Country', 'Region']);
  });

  test('lays the bar out from the right, opens a submenu toward the left, and moves a pill with a drag', async() => {
    await pivot.goto({ fieldsUi: 'toolbar', enabled: true, rtl: true });

    const [filters, columns, bar, pivotSwitch] = [
      await pivot.boxOf(pivot.zone('filters')),
      await pivot.boxOf(pivot.zone('columns')),
      await pivot.boxOf(pivot.toolbar),
      await pivot.boxOf(pivot.pivotSwitch),
    ];

    expect(filters.left).toBeGreaterThan(columns.left);
    expect(pivotSwitch.left).toBeGreaterThan(filters.left);
    expect(bar.right - pivotSwitch.right).toBeLessThan(pivotSwitch.left - bar.left);

    // The Rows zone has room on both sides: the menu lines up with the right edge of its pill, and its
    // submenu opens toward the left.
    await pivot.pillLabel('rows', 'region').click();
    await expect(pivot.menus).toHaveCount(1);
    await pivot.openSubmenu('Move');

    const anchor = await pivot.boxOf(pivot.pillLabel('rows', 'region'));
    const parent = await pivot.boxOf(pivot.menus.first());
    const submenu = await pivot.boxOf(pivot.menus.last());

    expect(Math.abs(parent.right - anchor.right)).toBeLessThan(Math.abs(parent.left - anchor.left));
    expect(submenu.right).toBeLessThanOrEqual(parent.left + 8);
    await pivot.page.keyboard.press('Escape');
    await pivot.page.keyboard.press('Escape');
    await expect(pivot.menus).toHaveCount(0);

    await pivot.drag(pivot.pillLabel('rows', 'region'), pivot.zone('columns'),
      box => ({ x: box.left + (box.width / 2), y: box.bottom - 8 }));

    await expect.poll(() => pivot.getConfig()).toMatchObject({ rows: [], columns: ['region'] });
    expect(await pivot.pillTexts('columns')).toEqual(['Region']);
  });
});

test.describe('Pivot fields UI: the `fieldsUi` option and the start prompt', { tag: THEMES_TAG }, () => {
  let pivot: PivotPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    pivot = new PivotPage(page, theme, bundle);
  });

  test('swaps the mounted UI on `updateSettings()`: one is mounted at a time', async() => {
    await pivot.goto({ fieldsUi: 'sidebar', enabled: true });

    await expect(pivot.sidebar).toBeVisible();
    await expect(pivot.toolbar).toHaveCount(0);

    // `fieldsUi` alone: the shown view and the layout stay.
    await pivot.updateSettings({ pivot: { fieldsUi: 'toolbar' } });

    await expect(pivot.toolbar).toBeVisible();
    await expect(pivot.sidebar).toHaveCount(0);
    await expect(pivot.fieldsUi).toHaveCount(1);
    await expect(pivot.pivotView).toBeVisible();
    expect(await pivot.pillTexts('rows')).toEqual(['Region']);
    await expect.poll(async() => (await pivot.geometry()).slots.end.width).toBe(0);
    expectViewFillsGridArea(await pivot.geometry());

    // The new UI is live: an edit through it reaches the controller.
    await pivot.addButton('rows').click();
    await pivot.menuItem('Country').click();
    await expect.poll(async() => (await pivot.getConfig()).rows).toEqual(['region', 'country']);

    await pivot.updateSettings({ pivot: { fieldsUi: 'sidebar', enabled: true } });

    await expect(pivot.sidebar).toBeVisible();
    await expect(pivot.toolbar).toHaveCount(0);
    await expect(pivot.fieldsUi).toHaveCount(1);
    await expect.poll(async() => (await pivot.geometry()).slots.top.height).toBe(0);
    expectViewFillsGridArea(await pivot.geometry());
    await expect(pivot.fieldCheckbox('Region')).toBeChecked();
  });

  FIELDS_UIS.forEach((fieldsUi) => {
    test(`shows the start prompt in the ${fieldsUi} for an empty layout, and "Start from scratch" shows the UI`, async() => {
      await pivot.goto({ fieldsUi, layout: 'empty', wizard: true });

      await expect(pivot.startPrompt).toBeVisible();
      await expect(pivot.startPrompt).toHaveAccessibleName('Create a pivot table');
      await expect(pivot.fieldsUi).toHaveAttribute('data-ht-start', '');
      // "Guide me" waits for the wizard: it is in the DOM and hidden.
      await expect(pivot.startPrompt.locator('.ht-pivot-start__guide')).toHaveCount(1);
      await expect(pivot.startPrompt.locator('.ht-pivot-start__guide')).toBeHidden();
      await expect(pivot.fieldsUi.locator('[data-zone]:visible')).toHaveCount(0);

      await pivot.startPrompt.getByRole('button', { name: 'Start from scratch' }).click();

      await expect(pivot.startPrompt).toBeHidden();
      await expect(pivot.fieldsUi).not.toHaveAttribute('data-ht-start');
      await expect(pivot.fieldsUi.locator('[data-zone]:visible')).toHaveCount(4);
      await expect(pivot.fieldsUi.locator(':focus')).toHaveCount(1);
      expect(await pivot.isPivotOn()).toBe(false);
    });

    test(`opens the ${fieldsUi} directly when the wizard is off`, async() => {
      await pivot.goto({ fieldsUi, layout: 'empty', wizard: false });

      await expect(pivot.fieldsUi).toBeVisible();
      await expect(pivot.startPrompt).toBeHidden();
      await expect(pivot.fieldsUi).not.toHaveAttribute('data-ht-start');
      await expect(pivot.fieldsUi.locator('[data-zone]:visible')).toHaveCount(4);
    });
  });
});

test.describe('Pivot fields UI: settings updates, the Tab order, and the focus after a menu', { tag: THEMES_TAG }, () => {
  let pivot: PivotPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    pivot = new PivotPage(page, theme, bundle);
  });

  for (const [from, to] of [['sidebar', 'toolbar'], ['toolbar', 'sidebar']] as [PivotFieldsUi, PivotFieldsUi][]) {
    test(`\`updateSettings({ pivot: { fieldsUi: '${to}' } })\` keeps the layout and the shown view (from ${from})`, async() => {
      await pivot.goto({ fieldsUi: from, enabled: true });
      await pivot.setConfig({ rows: ['country'], columns: ['category'], values: [{ field: 'units', aggregation: 'count' }] });

      const config = await pivot.getConfig();
      const data = await pivot.getPivotData();

      await pivot.updateSettings({ pivot: { fieldsUi: to } });

      await expect(to === 'toolbar' ? pivot.toolbar : pivot.sidebar).toBeVisible();
      await expect(pivot.fieldsUi).toHaveCount(1);
      await expect(pivot.pivotView).toBeVisible();
      expect(await pivot.isPivotOn()).toBe(true);
      expect(await pivot.getConfig()).toEqual(config);
      expect(await pivot.getPivotData()).toEqual(data);
      expect(await pivot.pillTexts('rows')).toEqual(['Country']);
    });
  }

  test('a hidden view stays hidden when only `fieldsUi` changes', async() => {
    await pivot.goto({ fieldsUi: 'sidebar' });
    await pivot.setConfig({ rows: ['country'] });
    await pivot.showSource();
    await pivot.updateSettings({ pivot: { fieldsUi: 'toolbar' } });

    await expect(pivot.toolbar).toBeVisible();
    expect(await pivot.isPivotOn()).toBe(false);
    expect(await pivot.getConfig()).toMatchObject({ rows: ['country'] });
  });

  test('Tab reaches the pivot grid before the field pane, and Shift+Tab goes back to it', async({ page }) => {
    await pivot.goto({ fieldsUi: 'sidebar', enabled: true });

    // From the start of the page: the first stop is the pivot grid, which takes the keyboard.
    await page.keyboard.press('Tab');
    await expect(pivot.pivotCell(0, 0)).toBeFocused();
    expect(await pivot.getPivotSelection()).toEqual([[0, 0, 0, 0]]);
    await page.keyboard.press('ArrowDown');
    expect(await pivot.getPivotSelection()).toEqual([[1, 0, 1, 0]]);

    // Tab walks the row, then leaves the grid for the pane.
    await page.keyboard.press('Tab');
    expect(await pivot.getPivotSelection()).toEqual([[1, 1, 1, 1]]);
    await page.keyboard.press('Tab');
    expect(await pivot.isFocusInside(pivot.sidebar)).toBe(true);
    expect(await pivot.focused()).toEqual({ role: 'switch', name: 'Pivot' });

    // The grid dropped its selection on the way out, as the source grid does, and keys pressed in the
    // pane do not reach it.
    await page.keyboard.press('ArrowDown');
    expect(await pivot.getPivotSelection()).toBeUndefined();

    // Shift+Tab comes back in from below: the last cell (the grand total of the last column).
    await page.keyboard.press('Shift+Tab');
    expect(await pivot.isFocusInside(pivot.pivotView)).toBe(true);
    expect(await pivot.getPivotSelection()).toEqual([[3, 1, 3, 1]]);
    await page.keyboard.press('ArrowUp');
    expect(await pivot.getPivotSelection()).toEqual([[2, 1, 2, 1]]);
  });

  test('a click on a pivot cell keeps the keyboard in the pivot grid', async({ page }) => {
    await pivot.goto({ fieldsUi: 'sidebar', enabled: true });
    await pivot.pivotCell(0, 1).click();
    await pivot.pivotCell(1, 1).click();
    await page.keyboard.press('ArrowDown');
    expect(await pivot.getPivotSelection()).toEqual([[2, 1, 2, 1]]);
  });

  test('a press on a cell while a pill menu is open leaves the focus on that cell', async({ page }) => {
    await pivot.goto({ fieldsUi: 'toolbar' });
    await pivot.pillLabel('rows', 'region').click();
    await expect(pivot.menus).toHaveCount(1);

    // The press closes the menu; the menu must not hand the focus back to the pill.
    await pivot.grid.locator('.ht_master tbody tr').nth(2).locator('td').nth(1).click();
    await expect(pivot.menus).toHaveCount(0);
    expect(await pivot.getSourceSelection()).toEqual([[2, 1, 2, 1]]);
    expect(await pivot.isFocusInside(pivot.toolbar)).toBe(false);
    await page.keyboard.press('ArrowDown');
    expect(await pivot.getSourceSelection()).toEqual([[3, 1, 3, 1]]);
  });
});
