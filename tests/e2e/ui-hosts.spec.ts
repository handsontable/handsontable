import { test, expect, BUNDLES_TAG } from '../fixtures/test';
import { UI_HOSTS, UiHostPage } from '../fixtures/pages/UiHostPage';

const FRUITS = ['Apple', 'Banana', 'Cherry'];
const CODES = ['Alpha', 'Alfa', 'Alto'];

/**
 * The grid every test builds: a text column, a second text column, and an autocomplete column whose
 * first cell is empty, so its list opens with every choice.
 */
const SETTINGS = {
  data: FRUITS.map((fruit, row) => [fruit, `x${row}`, row === 0 ? '' : CODES[row]]),
  colHeaders: ['Fruit', 'Letter', 'Code'],
  rowHeaders: true,
  columns: [{}, {}, { type: 'autocomplete', source: CODES, strict: false }],
};

/**
 * Why the tests that click a menu item are parked in the `ui-container` host: a pointer press on an
 * item of a menu rendered in another document highlights and runs nothing. The keyboard test below
 * runs there.
 */
const POINTER_PRESS_DEFECT = 'A pointer press on a menu item rendered in another document runs nothing.';

for (const host of UI_HOSTS) {
  test.describe(`menus and lists in the ${host} host`, { tag: BUNDLES_TAG }, () => {
    let grid: UiHostPage;

    test.beforeEach(async({ page, theme, bundle }) => {
      grid = new UiHostPage(page, host, theme, bundle);
      await grid.goto();
    });

    test.afterEach(async() => {
      await grid.expectNoViolations();
    });

    test('the context menu lists its items and inserts a row', async() => {
      // eslint-disable-next-line no-restricted-syntax -- DEV-4281: pointer press on a menu item in another document
      test.fixme(host === 'ui-container', POINTER_PRESS_DEFECT);
      await grid.buildGrid({ ...SETTINGS, contextMenu: true });

      const menu = await grid.openContextMenu(0, 0);

      await expect.poll(() => menu.itemLabels()).toEqual(expect.arrayContaining(['Insert row above', 'Remove row']));

      await menu.clickItem('Insert row above');
      await menu.expectClosed();

      await expect(grid.columnCells(0)).toHaveCount(4);
      await expect(grid.cell(0, 0)).toHaveText('');
      await expect(grid.cell(1, 0)).toHaveText('Apple');
    });

    test('the context menu runs an item from the keyboard', async({ page }) => {
      await grid.buildGrid({ ...SETTINGS, contextMenu: true });

      const menu = await grid.openContextMenu(0, 0);

      await page.keyboard.press('ArrowDown');
      await expect.poll(() => menu.highlightedItem()).toBe('Insert row above');
      await page.keyboard.press('Enter');
      await menu.expectClosed();

      await expect(grid.columnCells(0)).toHaveCount(4);
      await expect(grid.cell(1, 0)).toHaveText('Apple');
    });

    test('the Filters panel filters the column by value', async() => {
      await grid.buildGrid({ ...SETTINGS, dropdownMenu: true, filters: true });
      await grid.openColumnMenu(0);

      const panel = grid.filterPanel();

      await panel.expectOpen();
      await expect.poll(() => panel.valueLabels()).toEqual(FRUITS);

      await panel.toggleValue('Banana');
      await expect(panel.valueCheckbox('Banana')).not.toBeChecked();
      await panel.ok();

      await expect(grid.columnCells(0)).toHaveText(['Apple', 'Cherry']);
    });

    test('the Filters panel picks a condition in its own select, never in the other open list', async({ page }) => {
      // eslint-disable-next-line no-restricted-syntax -- DEV-4281: pointer press on a menu item in another document
      test.fixme(host === 'ui-container', POINTER_PRESS_DEFECT);
      await grid.buildGrid({ ...SETTINGS, dropdownMenu: true, filters: true });
      await grid.openColumnMenu(0);

      const panel = grid.filterPanel();

      await panel.expectOpen();
      await panel.chooseCondition(1, 'Is empty');
      expect(await panel.conditionOptions(2)).toContain('Is not empty');

      await expect(panel.chooseCondition(1, 'Is not empty')).rejects.toThrow('The list of condition 2 is open');

      await page.keyboard.press('Escape');
      await expect(panel.conditionList(2)).toBeHidden();
      await panel.chooseCondition(1, 'Is not empty');

      await expect(panel.conditionSelect(1)).toHaveText('Is not empty');
      await expect(panel.conditionSelect(2)).toHaveText('None');
    });

    test('the autocomplete list writes the picked option into the cell', async() => {
      await grid.buildGrid(SETTINGS);
      await grid.openEditor(0, 2);

      const list = grid.combobox();

      await list.expectOpen();
      await expect.poll(() => list.optionLabels()).toEqual(CODES);

      await list.pickOption('Alto');

      await expect.poll(() => grid.cellText(0, 2)).toBe('Alto');
    });
  });
}
