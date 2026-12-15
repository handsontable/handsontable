import { test, expect, THEMES_TAG } from '../fixtures/test';
import { PivotPage } from '../fixtures/pages/PivotPage';
import type { PivotFieldsUi } from '../fixtures/pages/PivotPage';
import { MenuPage } from '../fixtures/pages/MenuPage';

/**
 * The Pivot plugin with the SheetsBar plugin: a pivot table in place of the rows of the active sheet
 * tab, or in a sheet tab of its own beside its source. The spec drives the tabs, the context menu,
 * and the fields UI with real presses and keys, and asserts the outcome through the data of the
 * sheets and of the pivot view, and through the roles and names of the controls.
 *
 * The page object of the fixture measures boxes, so the spec declares the theme axis.
 */
interface SheetInfo { id: number; name: string; isActive: boolean }
interface PivotInfo {
  sheetId: number; sourceSheetId: number; destination: string; isShown: boolean; rows: string[]; columns: string[];
}

const REVENUE = [{ field: 'revenue', aggregation: 'sum' }];
const BY_REGION = { rows: ['region'], columns: [], values: REVENUE };
const BY_CATEGORY = { rows: ['category', 'product'], columns: [], values: REVENUE };

test.describe('Pivot with sheet tabs', { tag: THEMES_TAG }, () => {
  let pivot: PivotPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    pivot = new PivotPage(page, theme, bundle);
  });

  /**
   * Returns the sheets of the workbook.
   */
  const sheets = (): Promise<SheetInfo[]> => pivot.page.evaluate(
    () => (window as never as { hot: any }).hot.getPlugin('sheetsBar').getSheets());

  /**
   * Returns the pivot tables of the workbook (`getPivots()`), with the fields of the two axes.
   */
  const pivots = (): Promise<PivotInfo[]> => pivot.page.evaluate(
    () => (window as never as { hot: any }).hot.getPlugin('pivot').getPivots().map((entry: any) => ({
      sheetId: entry.sheetId,
      sourceSheetId: entry.sourceSheetId,
      destination: entry.destination,
      isShown: entry.isShown,
      rows: entry.config.rows,
      columns: entry.config.columns,
    })));

  /**
   * Calls a method of the SheetsBar plugin.
   */
  const sheetsBar = (method: string, ...args: unknown[]): Promise<any> => pivot.page.evaluate(
    ([name, params]) => (window as never as { hot: any }).hot.getPlugin('sheetsBar')[name as string](
      ...(params as unknown[])), [method, args] as const);

  /**
   * Shows a pivot table through `showPivot()` and waits for its view.
   */
  async function showPivot(destination: 'current' | 'newSheet', config?: object): Promise<void> {
    await pivot.page.evaluate(
      ([target, layout]) => (window as never as { hot: any }).hot.getPlugin('pivot').showPivot({
        destination: target, ...(layout ? { config: layout } : {}),
      }), [destination, config] as const);
    await expect(pivot.pivotView).toBeVisible();
  }

  /** The sheet tab with the given name. */
  const tab = (name: string) => pivot.page.locator('.ht-sheets-bar').getByRole('button', { name, exact: true });

  /** The id of the active sheet. */
  const activeSheet = async() => (await sheets()).find(sheet => sheet.isActive) as SheetInfo;

  /** The table of the source grid. */
  const sourceTable = () => pivot.gridArea.locator(':scope > .ht-grid-content .ht_master table.htCore').first();

  /** A cell of the source grid, by its rendered row and column. */
  const sourceCell = (row: number, column: number) => sourceTable().locator('tbody tr').nth(row).locator('td').nth(column);

  /** The row labels of the pivot view. */
  const rowLabels = async() => (await pivot.getPivotData()).map(row => row[0]);

  for (const fieldsUi of ['sidebar', 'toolbar'] as PivotFieldsUi[]) {
    test.describe(`with the ${fieldsUi}`, () => {
      test('"In this sheet" replaces the rows of the active tab, and the switch gives them back', async({ page }) => {
        await pivot.goto({ fieldsUi, contextMenu: true, sheetsBar: true });

        const [first] = await sheets();
        const barBox = await pivot.boxOf(page.locator('.ht-sheets-bar'));

        await sourceCell(1, 1).click({ button: 'right' });

        const menu = new MenuPage(page, 'context');

        await menu.expectOpen();

        const destinations = await menu.hoverItem('Create pivot table');

        expect(await destinations.itemLabels()).toEqual(['In this sheet', 'In a new sheet']);
        await destinations.clickItem('In this sheet');

        await expect(pivot.pivotView).toBeVisible();
        await expect(sourceTable()).toBeHidden();
        await expect(pivot.pivotSwitch).toHaveAttribute('aria-checked', 'true');
        // No tab was added, and the tab bar stays where it was.
        expect((await sheets()).map(sheet => sheet.name)).toEqual([first.name]);
        expect(await pivots()).toEqual([expect.objectContaining({
          sheetId: first.id, sourceSheetId: first.id, destination: 'current', isShown: true,
        })]);
        await expect(tab(first.name)).toBeVisible();
        expect((await pivot.boxOf(page.locator('.ht-sheets-bar'))).width).toBeCloseTo(barBox.width, 0);

        await pivot.pivotSwitch.click();

        await expect(pivot.pivotView).toBeHidden();
        await expect(sourceTable()).toBeVisible();
        await expect(pivot.politeRegion).toHaveText('Source rows shown');
        expect(await pivot.isPivotShown()).toBe(false);
      });

      test('"In a new sheet" adds a tab with the pivot, and the source tab keeps its rows', async({ page }) => {
        await pivot.goto({ fieldsUi, contextMenu: true, sheetsBar: true });

        const [source] = await sheets();
        const sourceRows = (await pivot.getSourceData()).length;

        await sourceCell(1, 1).click({ button: 'right' });

        const destinations = await new MenuPage(page, 'context').hoverItem('Create pivot table');

        await destinations.clickItem('In a new sheet');

        await expect(pivot.pivotView).toBeVisible();
        await expect(pivot.politeRegion).toHaveText('Pivot table created in sheet Pivot 1');
        expect((await sheets()).map(sheet => [sheet.name, sheet.isActive])).toEqual([
          [source.name, false], ['Pivot 1', true],
        ]);
        expect((await pivot.getPivotData()).length).toBeGreaterThan(1);
        // A pivot in its own tab has no source rows to switch back to.
        await expect(pivot.fieldsUi).toBeVisible();
        await expect(pivot.pivotSwitch).toHaveCount(0);
        await expect(pivot.pills('values')).not.toHaveCount(0);

        // The fields UI still works while the view is shown: removing the row field changes the view.
        const before = await pivot.getPivotData();
        const rows = (await pivot.getConfig()).rows as string[];

        await pivot.pillRemove('rows', rows[0] as string).click();
        await expect.poll(() => pivot.getPivotData()).not.toEqual(before);

        await tab(source.name).click();

        await expect(pivot.pivotView).toBeHidden();
        await expect(sourceTable()).toBeVisible();
        expect((await pivot.getSourceData()).length).toBe(sourceRows);
        await expect(pivot.pivotSwitch).toHaveAttribute('aria-checked', 'false');

        await tab('Pivot 1').click();

        await expect(pivot.pivotView).toBeVisible();
        await expect(sourceTable()).toBeHidden();
        expect((await pivot.getConfig()).rows).toEqual(rows.slice(1));
      });
    });
  }

  test('two pivots of one source keep their own layouts and collapsed groups across tab switches', async() => {
    await pivot.goto({ fieldsUi: 'sidebar', sheetsBar: true });

    const [source] = await sheets();

    await showPivot('newSheet', BY_REGION);
    await tab(source.name).click();
    await showPivot('newSheet', BY_CATEGORY);

    expect((await sheets()).map(sheet => sheet.name)).toEqual([source.name, 'Pivot 1', 'Pivot 2']);
    expect((await pivots()).filter(entry => entry.destination === 'newSheet').map(entry => entry.rows))
      .toEqual([['region'], ['category', 'product']]);

    // Collapse the first category group of the second pivot with its button.
    const expanded = (await pivot.getPivotData()).length;

    await pivot.pivotView.locator('.ht_clone_inline_start .ht_nestingButton.ht_nestingCollapse').first().click();

    const collapsed = (await pivot.getPivotData()).length;

    expect(collapsed).toBeLessThan(expanded);

    await tab('Pivot 1').click();
    await expect(pivot.pills('rows')).toHaveCount(1);
    expect((await pivot.getConfig()).rows).toEqual(['region']);

    const regions = await rowLabels();

    await tab('Pivot 2').click();
    await expect(pivot.pills('rows')).toHaveCount(2);
    expect((await pivot.getConfig()).rows).toEqual(['category', 'product']);
    expect((await pivot.getPivotData()).length).toBe(collapsed);

    await tab('Pivot 1').click();
    expect(await rowLabels()).toEqual(regions);
  });

  test('an edit of the source sheet shows in the pivot tab the next time it opens', async({ page }) => {
    await pivot.goto({ fieldsUi: 'toolbar', sheetsBar: true });

    const [source] = await sheets();

    await showPivot('newSheet', BY_REGION);

    const before = await pivot.getPivotData();

    await tab(source.name).click();
    await expect(sourceTable()).toBeVisible();
    // The revenue of the first source row, typed into its cell.
    await sourceCell(0, 6).click();
    await page.keyboard.type('987654321');
    await page.keyboard.press('Enter');
    await expect.poll(async() => (await pivot.getSourceField('revenue'))[0]).toBe(987654321);

    await tab('Pivot 1').click();
    await expect(pivot.pivotView).toBeVisible();

    const after = await pivot.getPivotData();

    expect(after).not.toEqual(before);
    expect(Math.max(...after.map(row => row[1] as number))).toBeGreaterThan(987654321 - 1);
  });

  test('a drill-through from a pivot tab writes to its source sheet and stays on the pivot tab', async({ page }) => {
    await pivot.goto({ fieldsUi: 'toolbar', dialog: true, sheetsBar: true });

    const [source] = await sheets();
    const regions = await pivot.getSourceField('region');

    await showPivot('newSheet', BY_REGION);

    const label = (await rowLabels())[0] as string;
    const firstOfRegion = regions.indexOf(label);
    const before = await pivot.getPivotData();

    await pivot.selectPivotCell(0, 1);
    await page.keyboard.press('Enter');
    await expect(pivot.drillDialog).toBeVisible();
    await expect(pivot.drillCell(0, 0)).toBeFocused();
    await expect(pivot.drillCell(0, 0)).toHaveText(label);

    // The revenue column of the draft: the seventh field.
    for (let step = 0; step < 6; step += 1) {
      await page.keyboard.press('ArrowRight');
    }

    await page.keyboard.type('123456');
    await page.keyboard.press('Enter');

    const save = pivot.drillDialog.getByRole('button', { name: 'Save', exact: true });

    await expect(save).toBeEnabled();
    await save.click();

    await expect(pivot.drillDialog).toBeHidden();
    await expect(pivot.politeRegion).toHaveText('Changes saved to the source data');
    // The pivot tab is still the one on screen, with fresh values and the keyboard.
    expect((await activeSheet()).name).toBe('Pivot 1');
    await expect(pivot.pivotView).toBeVisible();
    await expect.poll(() => pivot.getPivotData()).not.toEqual(before);
    await expect(pivot.pivotCell(0, 1)).toBeFocused();

    const sourceData = await sheetsBar('getSheetData', source.id) as { revenue: number }[];

    expect(sourceData[firstOfRegion]?.revenue).toBe(123456);

    await tab(source.name).click();
    await expect(sourceTable()).toBeVisible();
    expect((await pivot.getSourceField('revenue'))[firstOfRegion]).toBe(123456);
  });

  test('a pivot tab is duplicated with its layout, renamed, and removed', async() => {
    await pivot.goto({ fieldsUi: 'sidebar', sheetsBar: true });

    const [source] = await sheets();

    await showPivot('newSheet', BY_CATEGORY);

    const original = await activeSheet();
    const copy = await sheetsBar('duplicateSheet', original.id) as SheetInfo;

    await sheetsBar('setActiveSheet', copy.id);
    await expect(pivot.pivotView).toBeVisible();
    await expect(pivot.pills('rows')).toHaveCount(2);
    expect((await pivots()).find(entry => entry.sheetId === copy.id)).toEqual(expect.objectContaining({
      sourceSheetId: source.id, destination: 'newSheet', isShown: true, rows: ['category', 'product'],
    }));

    // The copy changes alone.
    await pivot.pillRemove('rows', 'product').click();
    await expect(pivot.pills('rows')).toHaveCount(1);
    expect((await pivots()).find(entry => entry.sheetId === original.id)?.rows).toEqual(['category', 'product']);

    await sheetsBar('renameSheet', copy.id, 'By category');
    await expect(tab('By category')).toBeVisible();
    await expect(pivot.pivotView).toBeVisible();
    expect((await pivot.getConfig()).rows).toEqual(['category']);

    await sheetsBar('removeSheet', copy.id);
    await expect(tab('By category')).toHaveCount(0);
    expect((await pivots()).some(entry => entry.sheetId === copy.id)).toBe(false);

    // The original pivot tab still works.
    await tab(original.name).click();
    await expect(pivot.pivotView).toBeVisible();
    expect((await pivot.getConfig()).rows).toEqual(['category', 'product']);
  });

  test('the tab of a pivot table shows the pivot icon before its name, and a data tab stays plain', async() => {
    await pivot.goto({ fieldsUi: 'sidebar', sheetsBar: true });

    const [source] = await sheets();

    await showPivot('newSheet', BY_REGION);

    const created = await activeSheet();
    const icon = (name: string) => tab(name).locator('.ht-sheets-bar__tab-mark');
    const label = (name: string) => tab(name).locator('.ht-sheets-bar__tab-label');

    await expect(icon(created.name)).toBeVisible();
    await expect(icon(source.name)).toHaveCount(0);

    // The icon is decoration: the name stays the sheet name, and the description says what the tab is.
    await expect(icon(created.name)).toHaveAttribute('aria-hidden', 'true');
    await expect(tab(created.name)).toHaveAccessibleDescription('Pivot');
    await expect(tab(source.name)).toHaveAccessibleDescription('');

    // The icon is painted (a mask over the text color), sits before the name, and is inside the tab.
    const paint = await icon(created.name).evaluate((element) => {
      const style = getComputedStyle(element);
      const tabStyle = getComputedStyle(element.parentElement as HTMLElement);

      return {
        mask: style.maskImage || style.webkitMaskImage, color: style.backgroundColor, tabColor: tabStyle.color,
      };
    });

    expect(paint.mask).toContain('url(');
    expect(paint.color).toBe(paint.tabColor);

    const iconBox = await icon(created.name).boundingBox();
    const labelBox = await label(created.name).boundingBox();
    const tabBox = await tab(created.name).boundingBox();

    expect(iconBox!.width).toBeGreaterThan(0);
    expect(iconBox!.x).toBeGreaterThanOrEqual(tabBox!.x);
    expect(iconBox!.x + iconBox!.width).toBeLessThanOrEqual(labelBox!.x);
    expect(iconBox!.y).toBeGreaterThanOrEqual(tabBox!.y);
    expect(iconBox!.y + iconBox!.height).toBeLessThanOrEqual(tabBox!.y + tabBox!.height);

    // It stays after a rename and a tab switch.
    await sheetsBar('renameSheet', created.id, 'By region');
    await expect(icon('By region')).toBeVisible();

    await tab(source.name).click();
    await expect(pivot.pivotView).toBeHidden();
    await expect(icon('By region')).toBeVisible();
    await expect(icon(source.name)).toHaveCount(0);

    await tab('By region').click();
    await expect(pivot.pivotView).toBeVisible();
    await expect(icon('By region')).toBeVisible();
  });

  test('removing the source tab keeps the pivot tab, with a message in place of its rows', async() => {
    await pivot.goto({ fieldsUi: 'sidebar', sheetsBar: true });

    const [source] = await sheets();

    await showPivot('newSheet', BY_REGION);
    await sheetsBar('removeSheet', source.id);

    expect((await sheets()).map(sheet => sheet.name)).toEqual(['Pivot 1']);
    await expect(pivot.emptyMessage).toBeVisible();
    await expect(pivot.emptyMessage).toHaveText('The source sheet of this pivot table was removed');
    // The layout is kept, and the fields UI stays usable.
    expect((await pivot.getConfig()).rows).toEqual(['region']);
    await expect(pivot.fieldsUi).toBeVisible();
  });

  test('a tab without a pivot shows the fields UI with the switch off, for its own columns', async() => {
    await pivot.goto({ fieldsUi: 'sidebar', sheetsBar: true });

    const [first] = await sheets();

    await showPivot('current', BY_REGION);

    const fieldsBox = await pivot.boxOf(pivot.fieldsUi);
    const other = await sheetsBar('addSheet', 'Other', [
      { region: 'North', revenue: 1 }, { region: 'South', revenue: 2 },
    ]) as SheetInfo;

    await sheetsBar('setActiveSheet', other.id);

    await expect(pivot.pivotView).toBeHidden();
    await expect(sourceTable()).toBeVisible();
    await expect(pivot.fieldsUi).toBeVisible();
    await expect(pivot.pivotSwitch).toHaveAttribute('aria-checked', 'false');
    // The pane keeps its place and its width.
    expect((await pivot.boxOf(pivot.fieldsUi)).width).toBeCloseTo(fieldsBox.width, 0);
    // Only the tab the user gave a pivot has one.
    expect((await pivots()).map(entry => entry.sheetId)).toEqual([first.id]);

    await tab(first.name).click();
    await expect(pivot.pivotView).toBeVisible();
    await expect(pivot.pivotSwitch).toHaveAttribute('aria-checked', 'true');
    expect((await pivot.getConfig()).rows).toEqual(['region']);
  });

  test('by keyboard: the context menu, the destination, then the fields UI', async({ page }) => {
    await pivot.goto({ fieldsUi: 'sidebar', contextMenu: true, sheetsBar: true });
    await pivot.selectSourceCell(1, 1);
    await page.keyboard.press('Shift+F10');

    const menu = new MenuPage(page, 'context');

    await menu.expectOpen();
    expect(await menu.itemState('Create pivot table')).toMatchObject({ role: 'menuitem', disabled: false });

    // Walk down to the entry, open its submenu, and pick the second destination.
    for (let step = 0; step < 40 && await menu.highlightedItem() !== 'Create pivot table'; step += 1) {
      await page.keyboard.press('ArrowDown');
    }

    expect(await menu.highlightedItem()).toBe('Create pivot table');
    await page.keyboard.press('ArrowRight');

    const destinations = new MenuPage(page, 'context', 'Create pivot table');

    await destinations.expectOpen();
    expect(await destinations.itemState('In this sheet')).toMatchObject({ role: 'menuitem', disabled: false });
    expect(await destinations.itemState('In a new sheet')).toMatchObject({ role: 'menuitem', disabled: false });
    expect(await destinations.highlightedItem()).toBe('In this sheet');
    await page.keyboard.press('ArrowDown');
    expect(await destinations.highlightedItem()).toBe('In a new sheet');
    await page.keyboard.press('Enter');

    await expect(pivot.pivotView).toBeVisible();
    expect((await activeSheet()).name).toBe('Pivot 1');
    // The focus lands in the field pane, on a named control.
    await expect.poll(() => pivot.isFocusInside(pivot.sidebar)).toBe(true);
    expect((await pivot.focused()).name).not.toBe('');

    // The tab bar comes before the pane in the Tab order: Shift+Tab reaches the active tab, Tab comes back.
    await page.keyboard.press('Shift+Tab');
    expect(await pivot.focused()).toEqual({ role: 'button', name: 'Pivot 1' });
    await page.keyboard.press('Tab');
    await expect.poll(() => pivot.isFocusInside(pivot.sidebar)).toBe(true);
  });

  test('the wizard starts from a pivot tab and lays out the pivot of that tab', async() => {
    await pivot.goto({ fieldsUi: 'sidebar', layout: 'empty', dialog: true, sheetsBar: true });

    const [source] = await sheets();

    await pivot.page.evaluate(
      () => (window as never as { hot: any }).hot.getPlugin('pivot').showPivot({ destination: 'newSheet' }));
    expect((await activeSheet()).name).toBe('Pivot 1');
    // An empty layout shows the start prompt, also in a pivot tab.
    await expect(pivot.startPrompt).toBeVisible();

    await pivot.guideButton.click();
    await pivot.expectWizardScreen('welcome');
    await pivot.wizardButton('Start →').click();
    await pivot.expectWizardScreen('rows');
    await pivot.wizardCard('region', '[data-level="0"]').click();
    await pivot.wizardButton('Next →').click();
    await pivot.expectWizardScreen('columns');
    await pivot.wizardButton('Next →').click();
    await pivot.expectWizardScreen('values');
    await pivot.wizardCard('revenue').first().click();
    await pivot.wizardButton('Finish').click();

    await expect(pivot.wizardDialog).toBeHidden();
    await expect(pivot.pivotView).toBeVisible();
    expect((await pivot.getConfig()).rows).toEqual(['region']);
    expect((await pivot.getPivotData()).length).toBeGreaterThan(1);
    expect((await activeSheet()).name).toBe('Pivot 1');

    // The source tab got no layout from the wizard of the pivot tab.
    await tab(source.name).click();
    await expect(sourceTable()).toBeVisible();
    expect((await pivot.getConfig()).rows).toEqual([]);
  });

  test('right to left: the pivot tab and the tab bar keep the layout', async({ page }) => {
    await pivot.goto({ fieldsUi: 'sidebar', rtl: true, sheetsBar: true });
    await showPivot('newSheet', BY_REGION);

    const view = await pivot.boxOf(pivot.pivotView);
    const pane = await pivot.boxOf(pivot.sidebar);
    const bar = await pivot.boxOf(page.locator('.ht-sheets-bar'));

    // The pane sits on the inline-end side (the left), the view beside it, and the bar under the view.
    expect(pane.right).toBeLessThanOrEqual(view.left + 1);
    expect(bar.top).toBeGreaterThanOrEqual(view.bottom - 1);
    await expect(tab('Pivot 1')).toBeVisible();
  });
});
