import { test, expect } from '../fixtures/test';
import { DropdownMenuGridPage } from '../fixtures/pages/DropdownMenuGridPage';
import { openColumnMenuWithoutPointer } from '../fixtures/pages/DropdownMenuKeyboardPage';

test.describe('column menu: ArrowRight', () => {
  let grid: DropdownMenuGridPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new DropdownMenuGridPage(page, theme, bundle);
    await grid.goto();
  });

  test('opens the submenu and highlights its first item', async({ page }) => {
    await grid.buildGrid({
      colHeaders: true,
      data: [['A1', 'B1'], ['A2', 'B2'], ['A3', 'B3'], ['A4', 'B4']],
      dropdownMenu: ['alignment'],
      height: 100,
    });

    const menu = await openColumnMenuWithoutPointer(grid, 0);

    await page.keyboard.press('ArrowDown');
    await expect.poll(() => menu.highlightedItem()).toBe('Alignment');

    await page.keyboard.press('ArrowRight');

    const submenu = await menu.submenu('Alignment');

    await expect.poll(() => submenu.highlightedItem()).toBe('Left');
  });
});
