import { test, expect } from '../fixtures/test';
import { DropdownMenuGridPage } from '../fixtures/pages/DropdownMenuGridPage';
import { openColumnMenuWithoutPointer } from '../fixtures/pages/DropdownMenuKeyboardPage';

for (const key of ['Enter', 'Space']) {
  test.describe(`column menu: ${key}`, () => {
    let grid: DropdownMenuGridPage;

    test.beforeEach(async({ page, theme, bundle }) => {
      grid = new DropdownMenuGridPage(page, theme, bundle);
      await grid.goto();
    });

    test('runs the highlighted item and closes the menu', async({ page }) => {
      await grid.buildGridWith(async() => {
        const win = window as unknown as {
          buildGrid(settings: unknown): Promise<void>;
          itemCalls: number;
        };

        win.itemCalls = 0;

        await win.buildGrid({
          colHeaders: true,
          height: 100,
          dropdownMenu: {
            items: {
              item1: {
                name: 'Item1',
                callback() {
                  win.itemCalls += 1;
                },
              },
              item2: 'Item2',
            },
          },
        });
      });

      const itemCalls = () => page.evaluate(() => (window as unknown as { itemCalls: number }).itemCalls);
      const menu = await openColumnMenuWithoutPointer(grid, 0);

      await page.keyboard.press('ArrowDown');
      await expect.poll(() => menu.highlightedItem()).toBe('Item1');
      expect(await itemCalls()).toBe(0);

      await page.keyboard.press(key);

      await expect.poll(itemCalls).toBe(1);
      await menu.expectClosed();
    });

    test('throws no error and keeps the menu open when no item is highlighted', async({ page }) => {
      const pageErrors: string[] = [];

      page.on('pageerror', error => pageErrors.push(error.message));

      await grid.buildGrid({ colHeaders: true, dropdownMenu: true });

      const menu = await openColumnMenuWithoutPointer(grid, 0);

      await expect.poll(() => menu.highlightedItem()).toBeNull();

      await page.keyboard.press(key);
      await page.keyboard.press('ArrowDown');

      await expect.poll(() => menu.highlightedItem()).not.toBeNull();
      await expect(menu.root).toBeVisible();
      expect(pageErrors).toEqual([]);
    });

    test('opens the submenu and highlights its first item', async({ page }) => {
      await grid.buildGrid({ colHeaders: true, dropdownMenu: ['alignment'] });

      const menu = await openColumnMenuWithoutPointer(grid, 0);

      await page.keyboard.press('ArrowDown');
      await expect.poll(() => menu.highlightedItem()).toBe('Alignment');

      await page.keyboard.press(key);

      const submenu = await menu.submenu('Alignment');

      await expect.poll(() => submenu.highlightedItem()).toBe('Left');
    });
  });
}
