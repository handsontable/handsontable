import { test, expect } from '../fixtures/test';
import { ListEditorGridPage } from '../fixtures/pages/ListEditorGridPage';

const CHOICES = ['Alpha', 'Alfa', 'Alto'];

interface DialogWindow {
  hot: {
    getPlugin(name: 'dialog'): { show(options: { content: string }): void };
  };
}

/**
 * A `handsontable` cell passes its `handsontable` settings on to the nested grid it opens as its list. A
 * `dialog` setting there must not break the list or the root grid's dialog: the dialog belongs to the root
 * instance only, so the nested grid declines it. Were the nested grid to enable it, registering its focus scope
 * would throw while the list opens, so the page errors are the guard. (The `autocomplete` and `dropdown` lists
 * are no nested grid and ignore the `handsontable` option, so only this cell type can carry the setting.)
 */
test.describe('handsontable cell with a dialog setting for its list', () => {
  let grid: ListEditorGridPage;
  let pageErrors: string[];

  test.beforeEach(async({ page, theme, bundle }) => {
    pageErrors = [];
    page.on('pageerror', error => pageErrors.push(error.message));
    grid = new ListEditorGridPage(page, theme, bundle);
    await grid.goto();
    await grid.buildGrid({
      data: [[''], ['']],
      columns: [{
        type: 'handsontable',
        handsontable: { data: CHOICES.map(choice => [choice]), colHeaders: false, dialog: true },
      }],
      dialog: { animation: false },
    });
  });

  test('opens its list, commits a picked option and leaves the root dialog working', async({ page }) => {
    await grid.openEditor(0, 0);

    const list = grid.combobox();

    await list.expectOpen();
    await expect.poll(() => list.optionLabels()).toEqual(CHOICES);
    expect(pageErrors).toEqual([]);

    // The root grid builds its own dialog, hidden until it is shown.
    const dialog = page.locator('.ht-dialog');

    await expect(dialog).toHaveCount(1);
    await expect(dialog).toBeHidden();

    await list.pickOption('Alto');

    await expect.poll(() => grid.dataAtCell(0, 0)).toBe('Alto');

    await page.evaluate(() => (window as unknown as DialogWindow).hot.getPlugin('dialog').show({
      content: 'Root content',
    }));

    await expect(dialog).toHaveCount(1);
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('Root content');
    expect(pageErrors).toEqual([]);
  });
});
