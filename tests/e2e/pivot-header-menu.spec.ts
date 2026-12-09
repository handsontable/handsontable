import { test, expect, THEMES_TAG } from '../fixtures/test';
import { PivotPage } from '../fixtures/pages/PivotPage';
import { MenuPage } from '../fixtures/pages/MenuPage';

/**
 * The header menu of the Pivot plugin (`pivot.headerMenu`) and its "Create pivot table" entry of the
 * context menu. On the source grid the column menu ends with a "Pivot" submenu; in the pivot view each
 * header that has commands gets a menu button. The spec opens the menus with keys and presses, and
 * asserts the outcome through the controller and the roles and names of the menu items.
 *
 * The page object of the fixture measures boxes, so the spec declares the theme axis.
 */
const REVENUE_SUM = { field: 'revenue', aggregation: 'sum' };

test.describe('Pivot header menu: the source grid', { tag: THEMES_TAG }, () => {
  let pivot: PivotPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    pivot = new PivotPage(page, theme, bundle);
  });

  test('the column menu ends with "Pivot", and "Add to Rows" adds the field of the column', async({ page }) => {
    await pivot.goto({ fieldsUi: 'toolbar', dropdownMenu: true });
    // Column 1 is Country.
    await pivot.selectSourceCell(0, 1);
    await page.keyboard.press('Shift+Alt+ArrowDown');

    const menu = new MenuPage(page, 'dropdown');

    await menu.expectOpen();
    expect((await menu.itemLabels()).at(-1)).toBe('Pivot');

    const submenu = await menu.hoverItem('Pivot');

    expect(await submenu.itemLabels()).toEqual(['Add to Rows', 'Add to Columns', 'Add to Values']);
    await submenu.clickItem('Add to Rows');

    await expect.poll(() => pivot.getConfig()).toMatchObject({ rows: ['region', 'country'] });
    await expect(pivot.politeRegion).toHaveText('Country added to Rows');
    expect(await pivot.pillTexts('rows')).toEqual(['Region', 'Country']);
  });

  test('"Add to Values" lists the aggregations, and a used field gets "Remove"', async({ page }) => {
    await pivot.goto({ fieldsUi: 'toolbar', dropdownMenu: true });
    // Column 5 is Units.
    await pivot.selectSourceCell(0, 5);
    await page.keyboard.press('Shift+Alt+ArrowDown');

    const menu = new MenuPage(page, 'dropdown');
    const submenu = await menu.hoverItem('Pivot');
    const aggregations = await submenu.hoverItem('Add to Values');

    expect((await aggregations.itemLabels()).slice(0, 4)).toEqual(['Sum', 'Count', 'Distinct Count', 'Average']);
    await aggregations.clickItem('Count');

    await expect.poll(() => pivot.getConfig())
      .toMatchObject({ values: [REVENUE_SUM, { field: 'units', aggregation: 'count' }] });

    await pivot.showSource();
    await pivot.selectSourceCell(0, 5);
    await page.keyboard.press('Shift+Alt+ArrowDown');
    await menu.expectOpen();

    const again = await menu.hoverItem('Pivot');

    expect(await again.itemLabels()).toContain('Remove');
    await again.clickItem('Remove');
    await expect.poll(() => pivot.getConfig()).toMatchObject({ values: [REVENUE_SUM] });
  });

  test('`headerMenu: false` adds no "Pivot" item and no header button in the pivot view', async({ page }) => {
    await pivot.goto({ fieldsUi: 'toolbar', dropdownMenu: true, headerMenu: false });
    await pivot.selectSourceCell(0, 1);
    await page.keyboard.press('Shift+Alt+ArrowDown');

    const menu = new MenuPage(page, 'dropdown');

    await menu.expectOpen();
    expect(await menu.itemLabels()).not.toContain('Pivot');
    await page.keyboard.press('Escape');

    await pivot.showPivot();
    await expect(pivot.pivotCell(0, 0)).toBeVisible();
    await expect(pivot.pivotView.locator('button.changeType')).toHaveCount(0);
  });
});

test.describe('Pivot header menu: the pivot view', { tag: THEMES_TAG }, () => {
  let pivot: PivotPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    pivot = new PivotPage(page, theme, bundle);
  });

  test('the row labels header lists the row fields, and "Remove" takes one off the rows', async({ page }) => {
    await pivot.goto({ fieldsUi: 'toolbar', enabled: true });
    await pivot.setConfig({ rows: ['region', 'country'] });
    await pivot.pivotHeaderButton('Row labels').click();

    const menu = new MenuPage(page, 'dropdown');

    await menu.expectOpen();
    expect(await menu.itemLabels()).toEqual(['Region', 'Country']);

    const country = await menu.hoverItem('Country');

    expect(await country.itemLabels()).toEqual(expect.arrayContaining(['Filter Country…', 'Remove']));
    await country.clickItem('Remove');

    await expect.poll(() => pivot.getConfig()).toMatchObject({ rows: ['region'] });
    await expect(pivot.politeRegion).toHaveText('Country removed from Rows');
  });

  test('the keyboard opens the menu of a value header: the aggregations are checkable', async({ page }) => {
    await pivot.goto({ fieldsUi: 'toolbar', enabled: true });
    await pivot.selectPivotCell(0, 1);
    await page.keyboard.press('Shift+Alt+ArrowDown');

    const menu = new MenuPage(page, 'dropdown');

    await menu.expectOpen();
    expect(await menu.itemState('Sum')).toMatchObject({ role: 'menuitemcheckbox', checked: true });
    expect(await menu.itemState('Count')).toMatchObject({ role: 'menuitemcheckbox', checked: false });
    // A submenu parent is a plain item: it cannot be checked itself.
    expect(await menu.itemState('Show values as')).toMatchObject({ role: 'menuitem', checked: null });

    await menu.clickItem('Count');
    await expect.poll(() => pivot.getConfig()).toMatchObject({ values: [{ field: 'revenue', aggregation: 'count' }] });

    // Escape closes a reopened menu and the cell keeps the keyboard.
    await pivot.selectPivotCell(0, 1);
    await page.keyboard.press('Shift+Alt+ArrowDown');
    await menu.expectOpen();
    expect(await menu.itemState('Count')).toMatchObject({ checked: true });
    await page.keyboard.press('Escape');
    await menu.expectClosed();
    await page.keyboard.press('ArrowDown');
    expect(await pivot.getPivotSelection()).toEqual([[1, 1, 1, 1]]);
  });

  test('"Show values as" holds every calculation, and a pick is applied and checked', async({ page }) => {
    await pivot.goto({ fieldsUi: 'toolbar', enabled: true });
    await pivot.pivotHeaderButton('Sum of Revenue').click();

    const menu = new MenuPage(page, 'dropdown');
    const showAs = await menu.hoverItem('Show values as');

    expect(await showAs.itemLabels()).toEqual(expect.arrayContaining([
      'No Calculation', '% of Grand Total', '% of Column Total', '% of Row Total', '% Of', 'Difference From',
      'Running Total In',
    ]));
    expect(await showAs.itemState('No Calculation')).toMatchObject({ role: 'menuitemcheckbox', checked: true });
    await showAs.clickItem('% of Grand Total');

    await expect.poll(() => pivot.getConfig())
      .toMatchObject({ values: [{ field: 'revenue', aggregation: 'sum', showAs: { type: 'percentOfGrandTotal' } }] });

    await pivot.pivotHeaderButton('Revenue').click();
    await menu.expectOpen();

    const again = await menu.hoverItem('Show values as');

    expect(await again.itemState('% of Grand Total')).toMatchObject({ checked: true });
    expect(await again.itemState('No Calculation')).toMatchObject({ checked: false });
  });

  test('a header without commands has no menu button', async() => {
    await pivot.goto({ fieldsUi: 'toolbar', enabled: true });
    await expect(pivot.pivotHeaderButton('Row labels')).toHaveCount(1);

    // No row field: the row labels header has nothing to offer.
    await pivot.setConfig({ rows: [] });
    await expect(pivot.pivotHeaderButton('Sum of Revenue')).toHaveCount(1);
    await expect(pivot.pivotView.locator('.ht_clone_top thead tr:last-child th button.changeType')).toHaveCount(1);
  });
});

test.describe('Pivot: the "Create pivot table" entry of the context menu', { tag: THEMES_TAG }, () => {
  let pivot: PivotPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    pivot = new PivotPage(page, theme, bundle);
  });

  test('the entry shows the pivot view, by keyboard', async({ page }) => {
    await pivot.goto({ fieldsUi: 'toolbar', contextMenu: true });
    await pivot.selectSourceCell(1, 1);
    await page.keyboard.press('Shift+F10');

    const menu = new MenuPage(page, 'context');

    await menu.expectOpen();
    expect(await menu.itemState('Create pivot table')).toMatchObject({ role: 'menuitem', disabled: false });
    await menu.clickItem('Create pivot table');

    await expect(pivot.pivotView).toBeVisible();
    expect(await pivot.isPivotShown()).toBe(true);
    expect(await pivot.isPivotOn()).toBe(true);
  });

  test('the entry expands a collapsed field pane', async({ page }) => {
    await pivot.goto({ fieldsUi: 'sidebar', contextMenu: true });
    await pivot.button('Collapse pivot panel').click();
    await expect(pivot.sidebar).toHaveAttribute('data-ht-collapsed', '');

    await pivot.selectSourceCell(1, 1);
    await page.keyboard.press('Shift+F10');

    const menu = new MenuPage(page, 'context');

    await menu.expectOpen();
    await menu.clickItem('Create pivot table');

    await expect(pivot.pivotView).toBeVisible();
    await expect(pivot.sidebar).not.toHaveAttribute('data-ht-collapsed');
  });
});
