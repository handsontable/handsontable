import { test, expect } from '../fixtures/test';
import { GridPage } from '../fixtures/pages/GridPage';

/**
 * A focus scope an application registers keeps the grid's shortcuts context by default, and the grid
 * keeps its selection while it holds the keyboard (with `outsideClickDeselects: false`). A printable
 * key typed there belongs to the application's control: it must not open the selected cell's editor.
 */
test.describe('a focus scope an application registers', () => {
  test('keeps the letters typed into its field out of the selected cell', async({ page, theme, bundle }) => {
    const grid = new GridPage(page, theme, bundle);

    await grid.goto();
    await grid.updateSettings({ outsideClickDeselects: false });

    const field = await grid.addToolbarScopeWithField();

    await grid.selectCell(0, 0);
    await field.click();

    // The scope holds the keyboard while the grid still listens and keeps its selection, the state in
    // which the editor manager used to take the key.
    expect(await grid.keyboardState()).toEqual({ scope: 'app-toolbar', listening: true, editorOpened: false });
    expect(await grid.selected()).toEqual([[0, 0, 0, 0]]);

    await page.keyboard.type('abc');

    await expect(field).toHaveValue('abc');
    await expect(field).toBeFocused();
    expect(await grid.keyboardState()).toEqual({ scope: 'app-toolbar', listening: true, editorOpened: false });
    await grid.expectCell(0, 0, 'A1');

    // Positive control: back in the grid, the same kind of key opens the selected cell's editor.
    await grid.selectCell(1, 1);
    await page.keyboard.press('x');

    await expect.poll(() => grid.keyboardState()).toEqual({ scope: 'grid', listening: true, editorOpened: true });
  });
});
