import { test, expect } from '../fixtures/test';
import { AutocompleteEditorListPage } from '../fixtures/pages/AutocompleteEditorListPage';

const CHOICES = ['yellow', 'red', 'orange', 'green', 'blue', 'gray', 'black',
  'white', 'purple', 'lime', 'olive', 'cyan'];

/**
 * How an `autocomplete` editor opens: Enter, F2 and a double click, each with the editor shut before and its
 * input and list shown after, and an Enter-through-the-column walk that raises no page error.
 */
test.describe('autocomplete editor opening', () => {
  let grid: AutocompleteEditorListPage;
  let pageErrors: string[];

  test.beforeEach(async({ page, theme, bundle }) => {
    pageErrors = [];
    page.on('pageerror', error => pageErrors.push(error.message));
    grid = new AutocompleteEditorListPage(page, theme, bundle);
    await grid.goto();
    await grid.buildGrid({ columns: [{ editor: 'autocomplete', source: CHOICES }] });
  });

  /**
   * Asserts the editor is shut, with no input and no list on screen.
   */
  async function expectShut(): Promise<void> {
    expect(await grid.isEditorOpened()).toBe(false);
    await expect(grid.combobox().input).toHaveCount(0);
  }

  /**
   * Asserts the editor is open, with its input and its list on screen.
   */
  async function expectOpen(): Promise<void> {
    await expect.poll(() => grid.isEditorOpened()).toBe(true);
    await expect(grid.combobox().input).toBeVisible();
    await grid.combobox().expectOpen();
  }

  test('opens on Enter', async({ page }) => {
    await grid.selectCell(0, 0);
    await expectShut();

    await page.keyboard.press('Enter');

    await expectOpen();
  });

  test('opens on F2', async({ page }) => {
    await grid.selectCell(0, 0);
    await expectShut();

    await page.keyboard.press('F2');

    await expectOpen();
  });

  test('opens on a double click', async() => {
    await grid.selectCell(0, 0);
    await expectShut();

    await grid.doubleClickCell(0, 0);

    await expectOpen();
  });

  test('raises no page error when Enter opens, commits and opens again on the next cell', async({ page }) => {
    await grid.selectCell(0, 0);

    await page.keyboard.press('Enter');
    await expect.poll(() => grid.isEditorOpened()).toBe(true);
    await page.keyboard.press('Enter');
    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    await page.keyboard.press('Enter');

    await expectOpen();
    expect(pageErrors).toEqual([]);
  });
});
