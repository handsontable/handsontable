import { test, expect } from '../fixtures/test';
import { type MenuPage } from '../fixtures/pages/MenuPage';
import { DropdownMenuGridPage } from '../fixtures/pages/DropdownMenuGridPage';
import { openColumnMenuWithoutPointer } from '../fixtures/pages/DropdownMenuKeyboardPage';

/**
 * The labels of the menu's items whose submenu is collapsed.
 *
 * @param {MenuPage} menu The menu.
 * @returns {Promise<string[]>} The labels.
 */
async function collapsedItems(menu: MenuPage): Promise<string[]> {
  const labels = await menu.itemLabels();
  const collapsed: string[] = [];

  for (const label of labels) {
    if ((await menu.itemAttributes(label)).expanded === false) {
      collapsed.push(label);
    }
  }

  return collapsed;
}

test.describe('column menu: ARIA attributes', () => {
  let grid: DropdownMenuGridPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new DropdownMenuGridPage(page, theme, bundle);
    await grid.goto();
  });

  test('the menu has the menu role', async() => {
    await grid.buildGrid({ dropdownMenu: true, colHeaders: true });

    const menu = await grid.openColumnMenu(0);

    expect(await menu.menuRole()).toBe('menu');
  });

  test('every item is a menuitem, and "Read only" a menuitemcheckbox', async() => {
    await grid.buildGrid({ dropdownMenu: true, colHeaders: true });

    const menu = await grid.openColumnMenu(0);
    const labels = await menu.itemLabels();
    const roles = await Promise.all(labels.map(async label => [label, (await menu.itemState(label)).role]));

    expect(await menu.separatorCount()).toBeGreaterThan(0);
    expect(roles).toEqual([
      ['Insert column left', 'menuitem'],
      ['Insert column right', 'menuitem'],
      ['Remove column', 'menuitem'],
      ['Clear column', 'menuitem'],
      ['Read only', 'menuitemcheckbox'],
      ['Alignment', 'menuitem'],
    ]);
    expect((await menu.itemState('Read only')).ariaLabel).toBe('Read only');
  });

  test('separators have the separator role, no name and no tab stop', async() => {
    await grid.buildGrid({ dropdownMenu: true, colHeaders: true });

    const menu = await grid.openColumnMenu(0);
    const separators = await menu.separatorStates();

    expect(separators.length).toBeGreaterThan(0);
    expect(separators).toEqual(separators.map(() => ({ role: 'separator', ariaLabel: null, focusable: false })));
  });

  test('every item is named by its label', async() => {
    await grid.buildGrid({ dropdownMenu: true, colHeaders: true });

    const menu = await grid.openColumnMenu(0);
    const labels = await menu.itemLabels();
    const names = await Promise.all(labels.map(async label => (await menu.itemState(label)).ariaLabel));

    expect(labels.length).toBeGreaterThan(0);
    expect(names).toEqual(labels);
  });

  test('every item can take the focus and is out of the tab sequence', async() => {
    await grid.buildGrid({ dropdownMenu: true, colHeaders: true });

    const menu = await grid.openColumnMenu(0);
    const labels = await menu.itemLabels();
    const tabIndexes = await Promise.all(labels.map(async label => (await menu.itemAttributes(label)).tabIndex));

    expect(labels).toHaveLength(6);
    expect(tabIndexes).toEqual(labels.map(() => -1));
  });

  test('disabled items are marked aria-disabled', async() => {
    await grid.buildGrid({ data: [{ a: 1 }], dropdownMenu: true, colHeaders: true });

    const menu = await grid.openColumnMenu(0);

    expect((await menu.itemAttributes('Insert column left')).ariaDisabled).toBe(true);
    expect((await menu.itemAttributes('Insert column right')).ariaDisabled).toBe(true);
    expect((await menu.itemAttributes('Clear column')).ariaDisabled).toBe(false);
  });

  test('aria-expanded follows the submenu opened and closed by the pointer', async() => {
    await grid.buildGrid({ dropdownMenu: true, colHeaders: true });

    const menu = await grid.openColumnMenu(0);

    expect(await collapsedItems(menu)).toEqual(['Alignment']);

    await menu.hoverItem('Alignment');

    await expect.poll(async() => (await menu.itemAttributes('Alignment')).expanded).toBe(true);

    await menu.item('Read only').hover();

    await expect.poll(async() => (await menu.itemAttributes('Alignment')).expanded).toBe(false);
  });

  test('aria-expanded follows the submenu opened and closed by the keyboard', async({ page }) => {
    await grid.buildGrid({ colHeaders: true, dropdownMenu: ['remove_col', 'alignment'] });

    const menu = await openColumnMenuWithoutPointer(grid, 0);

    expect(await collapsedItems(menu)).toEqual(['Alignment']);

    await page.keyboard.press('ArrowDown');
    await expect.poll(() => menu.highlightedItem()).toBe('Remove column');
    await page.keyboard.press('ArrowRight');

    expect((await menu.itemAttributes('Remove column')).expanded).toBeNull();

    await page.keyboard.press('ArrowDown');
    await expect.poll(() => menu.highlightedItem()).toBe('Alignment');

    expect((await menu.itemAttributes('Alignment')).expanded).toBe(false);

    await page.keyboard.press('ArrowRight');

    await expect.poll(async() => (await menu.itemAttributes('Alignment')).expanded).toBe(true);

    await page.keyboard.press('ArrowLeft');

    await expect.poll(async() => (await menu.itemAttributes('Alignment')).expanded).toBe(false);
  });
});
