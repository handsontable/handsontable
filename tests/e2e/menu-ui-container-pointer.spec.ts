import { test, expect, BUNDLES_TAG } from '../fixtures/test';
import { UiHostPage } from '../fixtures/pages/UiHostPage';

/**
 * A grid in an iframe whose menus render in the parent page (`uiContainer`). Column A is read only, so
 * the context menu opened on A1 draws the check mark of "Read only", and "Alignment" draws the submenu
 * arrow: both are icons the menu builds through the main grid.
 */
const settings = (layoutDirection: 'ltr' | 'rtl') => ({
  data: [['Apple', 'x0'], ['Banana', 'x1'], ['Cherry', 'x2']],
  colHeaders: true,
  rowHeaders: true,
  contextMenu: true,
  layoutDirection,
  columns: [{ readOnly: true }, {}],
});

for (const layoutDirection of ['ltr', 'rtl'] as const) {
  test.describe(`a pointer press on a menu in another document (${layoutDirection})`, { tag: BUNDLES_TAG }, () => {
    let grid: UiHostPage;

    test.beforeEach(async({ page, theme, bundle }) => {
      grid = new UiHostPage(page, 'ui-container', theme, bundle);
      await grid.goto();
      await grid.buildGrid(settings(layoutDirection));
    });

    test.afterEach(async() => {
      await grid.expectNoViolations();
    });

    test('every element of the menu, icons included, belongs to the menu document', async() => {
      const menu = await grid.openContextMenu(0, 0);

      expect(await menu.itemState('Read only')).toMatchObject({ checked: true });
      expect(await menu.elementsFromAnotherRealm()).toBe(0);

      const submenu = await menu.hoverItem('Alignment');

      expect(await submenu.elementsFromAnotherRealm()).toBe(0);
    });

    test('a press on an item runs it and closes the menu', async() => {
      const menu = await grid.openContextMenu(0, 1);

      await menu.clickItem('Insert row above');
      await menu.expectClosed();

      await expect(grid.columnCells(0)).toHaveCount(4);
      await expect(grid.cell(1, 0)).toHaveText('Apple');
    });

    test('a press on a checked item toggles it', async() => {
      const menu = await grid.openContextMenu(0, 0);

      await menu.clickItem('Read only');
      await menu.expectClosed();

      const reopened = await grid.openContextMenu(0, 0);

      expect(await reopened.itemState('Read only')).toMatchObject({ checked: false });
    });

    test('a press on a submenu item runs it', async() => {
      const menu = await grid.openContextMenu(0, 1);
      const submenu = await menu.hoverItem('Alignment');

      await submenu.clickItem('Right');
      await menu.expectClosed();

      await expect(grid.cell(0, 1)).toHaveClass(/htRight/);
    });
  });
}
