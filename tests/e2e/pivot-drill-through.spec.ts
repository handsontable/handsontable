import { test, expect, THEMES_TAG } from '../fixtures/test';
import { PivotPage } from '../fixtures/pages/PivotPage';
import { MenuPage } from '../fixtures/pages/MenuPage';

/**
 * The drill-through of the Pivot plugin (`pivot.drillThrough`): a double-click or Enter on a value cell
 * of the pivot view opens the source rows of the cell in a dialog of the source grid (the Dialog plugin),
 * as an editable draft. The spec drives it with real presses and keys, and asserts the outcome through
 * the source data, the pivot data, and the roles and names a user of assistive technology gets.
 *
 * The page object of the fixture measures boxes, so the spec declares the theme axis.
 */
const SAVED = 'Changes saved to the source data';

test.describe('Pivot drill-through', { tag: THEMES_TAG }, () => {
  let pivot: PivotPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    pivot = new PivotPage(page, theme, bundle);
  });

  test('a double-click on a value cell opens the source rows in a named dialog', async({ page }) => {
    await pivot.goto({ fieldsUi: 'toolbar', enabled: true, dialog: true });

    const americas = (await pivot.getSourceField('region')).filter(region => region === 'Americas').length;

    await pivot.pivotCell(0, 1).dblclick();

    const dialog = page.getByRole('dialog', { name: 'Sum of Revenue · Americas' });

    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading', { name: 'Sum of Revenue · Americas' })).toBeVisible();
    await expect(pivot.drillCount).toHaveText(`Source rows: ${americas}`);
    await expect(dialog.getByRole('button', { name: 'Close', exact: true })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Cancel', exact: true })).toBeEnabled();
    // Nothing changed yet, so there is nothing to save.
    await expect(dialog.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
    // The draft grid has the keyboard: its first cell holds the focus.
    await expect(pivot.drillCell(0, 0)).toBeFocused();
    await expect(pivot.drillCell(0, 0)).toHaveText('Americas');
  });

  test('Enter opens the dialog, Tab stays inside it, and Escape closes it and returns the focus', async({ page }) => {
    await pivot.goto({ fieldsUi: 'sidebar', enabled: true, dialog: true });

    const before = await pivot.getSourceField('revenue');

    await pivot.pivotCell(1, 1).click();
    await page.keyboard.press('Enter');
    await expect(pivot.drillDialog).toBeVisible();
    await expect(pivot.drillCell(0, 0)).toBeFocused();

    // Save is disabled, so the stops are: the grid, Cancel, Close, and the grid again.
    await page.keyboard.press('Tab');
    expect(await pivot.focused()).toEqual({ role: 'button', name: 'Cancel' });
    await page.keyboard.press('Tab');
    expect(await pivot.focused()).toEqual({ role: 'button', name: 'Close' });
    await page.keyboard.press('Tab');
    expect(await pivot.isFocusInside(pivot.drillGrid)).toBe(true);
    await page.keyboard.press('Shift+Tab');
    expect(await pivot.focused()).toEqual({ role: 'button', name: 'Close' });
    expect(await pivot.isFocusInside(pivot.drillDialog)).toBe(true);

    await page.keyboard.press('Escape');
    await expect(pivot.drillDialog).toBeHidden();
    await expect(pivot.pivotCell(1, 1)).toBeFocused();
    expect(await pivot.getSourceField('revenue')).toEqual(before);
  });

  test('Save writes the edited rows to the source data, announces it, and returns to the cell', async({ page }) => {
    await pivot.goto({ fieldsUi: 'toolbar', enabled: true, dialog: true });

    const regions = await pivot.getSourceField('region');
    const firstAmericas = regions.indexOf('Americas');
    const dataBefore = await pivot.getPivotData();

    await pivot.selectPivotCell(0, 1);
    await page.keyboard.press('Enter');
    await expect(pivot.drillCell(0, 0)).toBeFocused();

    await page.keyboard.press('ArrowRight');
    await page.keyboard.type('123456');
    await page.keyboard.press('Enter');

    const save = pivot.drillDialog.getByRole('button', { name: 'Save', exact: true });

    await expect(save).toBeEnabled();
    await save.click();

    await expect(pivot.drillDialog).toBeHidden();
    await expect.poll(async() => (await pivot.getSourceField('revenue'))[firstAmericas]).toBe(123456);
    await expect.poll(() => pivot.getPivotData()).not.toEqual(dataBefore);
    await expect(pivot.politeRegion).toHaveText(SAVED);
    await expect(pivot.pivotCell(0, 1)).toBeFocused();

    // The pivot grid has the keyboard again: Enter opens the dialog of the same cell.
    await page.keyboard.press('Enter');
    await expect(pivot.drillDialog).toBeVisible();
    await expect(pivot.drillCell(0, 1)).toHaveText('123,456.00');
  });

  test('Cancel and Escape drop an edited draft', async({ page }) => {
    await pivot.goto({ fieldsUi: 'toolbar', enabled: true, dialog: true });

    const before = await pivot.getSourceField('revenue');

    await pivot.pivotCell(0, 1).dblclick();
    await expect(pivot.drillCell(0, 0)).toBeFocused();
    await pivot.drillCell(1, 1).click();
    await page.keyboard.type('5');
    // The first Escape closes the cell editor and keeps the dialog.
    await page.keyboard.press('Escape');
    await expect(pivot.drillDialog).toBeVisible();
    await page.keyboard.type('7');
    await page.keyboard.press('Enter');
    await expect(pivot.drillDialog.getByRole('button', { name: 'Save', exact: true })).toBeEnabled();

    await pivot.drillDialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(pivot.drillDialog).toBeHidden();
    expect(await pivot.getSourceField('revenue')).toEqual(before);

    await pivot.pivotCell(0, 1).dblclick();
    await expect(pivot.drillCell(0, 0)).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.type('9');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');
    await expect(pivot.drillDialog).toBeHidden();
    expect(await pivot.getSourceField('revenue')).toEqual(before);
  });

  test('the menu of the draft grid removes a row, and Save removes it from the source', async({ page }) => {
    await pivot.goto({ fieldsUi: 'toolbar', enabled: true, dialog: true });

    const rowsBefore = (await pivot.getSourceField('region')).length;

    await pivot.pivotCell(0, 1).dblclick();
    await expect(pivot.drillCell(0, 0)).toBeFocused();
    await page.keyboard.press('Shift+F10');

    const menu = new MenuPage(page, 'context');

    await menu.expectOpen();
    expect(await menu.itemLabels()).toEqual(['Insert row above', 'Insert row below', 'Remove row']);
    await menu.clickItem('Remove row');
    await expect(pivot.drillDialog).toBeVisible();

    await pivot.drillDialog.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(pivot.drillDialog).toBeHidden();
    await expect.poll(async() => (await pivot.getSourceField('region')).length).toBe(rowsBefore - 1);
  });

  test('a column menu left open does not stay over the dialog', async({ page }) => {
    await pivot.goto({ fieldsUi: 'toolbar', enabled: true, dialog: true });
    await pivot.selectPivotCell(0, 1);
    await page.keyboard.press('Shift+Alt+ArrowDown');

    const menu = new MenuPage(page, 'dropdown');

    await menu.expectOpen();
    await menu.hoverItem('Show values as');
    // Escape closes the submenu only; core then keeps the menu open on a press outside it.
    await page.keyboard.press('Escape');
    await menu.expectOpen();

    await pivot.pivotCell(1, 1).dblclick();
    await expect(pivot.drillDialog).toBeVisible();
    await menu.expectClosed();
    await expect(pivot.drillCell(0, 0)).toBeFocused();
  });

  [false, true].forEach((rtl) => {
    test(`the draft grid stays inside the dialog, also after the container changes width${rtl ? ' (RTL)' : ''}`, async() => {
      await pivot.goto({ fieldsUi: 'sidebar', enabled: true, dialog: true, rtl });
      await pivot.pivotCell(0, 1).dblclick();
      await expect(pivot.drillCell(0, 0)).toBeFocused();

      const content = pivot.drillDialog.locator('.ht-dialog__content');
      const header = pivot.drillDialog.locator('.ht-pivot-drill__header');
      const holder = pivot.drillGrid.locator('.ht_master .wtHolder');
      /**
       * The draft grid and its scrolling holder are inset on both sides by the padding of the header
       * above them, so the last column is never under the edge of the dialog.
       */
      const expectGridInside = async() => {
        const [dialogBox, contentBox, gridBox, holderBox, wrapperBox] = await Promise.all(
          [pivot.drillDialog, content, pivot.drillGrid, holder, pivot.wrapper].map(locator => pivot.boxOf(locator)));
        const inset = await header.evaluate(element => parseFloat(getComputedStyle(element).paddingLeft));

        expect(inset).toBeGreaterThan(0);
        expect(Math.abs(dialogBox.left - wrapperBox.left), 'dialog: left').toBeLessThanOrEqual(1);
        expect(Math.abs(dialogBox.right - wrapperBox.right), 'dialog: right').toBeLessThanOrEqual(1);
        expect(contentBox.left).toBeGreaterThan(dialogBox.left);
        expect(contentBox.right).toBeLessThan(dialogBox.right);
        expect(Math.abs(gridBox.left - (contentBox.left + inset)), 'grid: left inset').toBeLessThanOrEqual(1);
        expect(Math.abs(gridBox.right - (contentBox.right - inset)), 'grid: right inset').toBeLessThanOrEqual(1);
        expect(Math.abs(holderBox.left - gridBox.left), 'holder: left').toBeLessThanOrEqual(1);
        expect(Math.abs(holderBox.right - gridBox.right), 'holder: right').toBeLessThanOrEqual(1);
      };

      await expectGridInside();

      // The dialog is open while the container gets narrower, then wider.
      await pivot.resizeContainer(720);
      await expect(expectGridInside).toPass();
      await pivot.resizeContainer(1000);
      await expect(expectGridInside).toPass();
    });
  });

  test('`drillThrough: false` and a grid without the Dialog plugin open nothing', async({ page }) => {
    await pivot.goto({ fieldsUi: 'toolbar', enabled: true, dialog: true, drillThrough: false });
    await pivot.pivotCell(0, 1).dblclick();
    await page.keyboard.press('Enter');
    // The positive control: the same presses open the dialog once the option is on.
    await expect(pivot.drillDialog).toBeHidden();
    await pivot.updateSettings({ pivot: { drillThrough: true } });
    await pivot.pivotCell(0, 1).dblclick();
    await expect(pivot.drillDialog).toBeVisible();

    await pivot.goto({ fieldsUi: 'toolbar', enabled: true });
    await pivot.pivotCell(0, 1).dblclick();
    await expect(pivot.pivotCell(0, 1)).toBeFocused();
    await expect(pivot.drillDialog).toHaveCount(0);
  });
});
