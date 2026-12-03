import { test, expect, BUNDLES_TAG } from '../fixtures/test';
import { UI_HOSTS, type UiHost, UiHostPage } from '../fixtures/pages/UiHostPage';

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
 * The hosts the context menu test runs in. Left out: `ui-container`, where a pointer press on an item of
 * a menu rendered in another document highlights and runs nothing (the keyboard works).
 */
const CONTEXT_MENU_HOSTS: readonly UiHost[] = UI_HOSTS.filter(host => host !== 'ui-container');

for (const host of UI_HOSTS) {
  test.describe(`menus and lists in the ${host} host`, { tag: BUNDLES_TAG }, () => {
    let grid: UiHostPage;

    test.beforeEach(async({ page, theme, bundle }) => {
      grid = new UiHostPage(page, host, theme, bundle);
      await grid.goto();
    });

    if (CONTEXT_MENU_HOSTS.includes(host)) {
      test('the context menu lists its items and inserts a row', async() => {
        await grid.buildGrid({ ...SETTINGS, contextMenu: true });

        const menu = await grid.openContextMenu(0, 0);

        expect(await menu.itemLabels()).toEqual(expect.arrayContaining(['Insert row above', 'Remove row']));

        await menu.clickItem('Insert row above');
        await menu.expectClosed();

        await expect(grid.columnCells(0)).toHaveCount(4);
        await expect(grid.cell(0, 0)).toHaveText('');
        await expect(grid.cell(1, 0)).toHaveText('Apple');
      });
    }

    test('the Filters panel filters the column by value', async() => {
      await grid.buildGrid({ ...SETTINGS, dropdownMenu: true, filters: true });
      await grid.openColumnMenu(0);

      const panel = grid.filterPanel();

      await panel.expectOpen();
      expect(await panel.valueLabels()).toEqual(FRUITS);

      await panel.toggleValue('Banana');
      expect(await panel.isValueChecked('Banana')).toBe(false);
      await panel.ok();

      await expect(grid.columnCells(0)).toHaveText(['Apple', 'Cherry']);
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
