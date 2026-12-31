import { test, expect } from '../fixtures/test';
import { DropdownMenuGridPage } from '../fixtures/pages/DropdownMenuGridPage';
import {
  type TestItem,
  SEPARATOR,
  testItems,
  openColumnMenuWithoutPointer,
} from '../fixtures/pages/DropdownMenuKeyboardPage';

test.describe('column menu: ArrowDown', () => {
  let grid: DropdownMenuGridPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new DropdownMenuGridPage(page, theme, bundle);
    await grid.goto();
  });

  test('highlights the first item when no item is highlighted', async({ page }) => {
    await grid.buildGrid({ colHeaders: true, dropdownMenu: testItems(200) });

    const menu = await openColumnMenuWithoutPointer(grid, 0);

    await expect.poll(() => menu.highlightedItem()).toBeNull();

    await page.keyboard.press('ArrowDown');

    await expect.poll(() => menu.highlightedItem()).toBe('Test item 1');
  });

  test('highlights the first item and scrolls the window back to it', async({ page }) => {
    await grid.buildGrid({ colHeaders: true, dropdownMenu: testItems(200) });

    const menu = await openColumnMenuWithoutPointer(grid, 0);

    await page.evaluate(() => window.scrollTo(0, 1000));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(1000);

    await page.keyboard.press('ArrowDown');

    await expect.poll(() => menu.highlightedItem()).toBe('Test item 1');
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeLessThan(100);
  });

  for (const [kind, map] of [
    ['disableSelection', (index: number, item: TestItem) => (index % 2 ? { ...item, disableSelection: true } : item)],
    ['separator', (index: number, item: TestItem) => (index % 2 ? { name: SEPARATOR } : item)],
  ] as const) {
    test(`skips ${kind} items and wraps to the first item`, async({ page }) => {
      await grid.buildGrid({ colHeaders: true, dropdownMenu: testItems(5, map) });

      const menu = await openColumnMenuWithoutPointer(grid, 0);

      for (const expected of ['Test item 1', 'Test item 3', 'Test item 5', 'Test item 1']) {
        await page.keyboard.press('ArrowDown');
        await expect.poll(() => menu.highlightedItem()).toBe(expected);
      }
    });
  }

  test('stops on disabled items, which it announces as disabled, and wraps to the first item', async({ page }) => {
    await grid.buildGrid({
      colHeaders: true,
      dropdownMenu: testItems(5, (index, item) => (index % 2 ? { ...item, disabled: true } : item)),
    });

    const menu = await openColumnMenuWithoutPointer(grid, 0);

    // A disabled item is a keyboard stop, as in a native menu: only a separator and an item that sets
    // `disableSelection` are skipped.
    for (const expected of ['Test item 1', 'Test item 2', 'Test item 3', 'Test item 4', 'Test item 5', 'Test item 1']) {
      await page.keyboard.press('ArrowDown');
      await expect.poll(() => menu.highlightedItem()).toBe(expected);
    }

    expect(await menu.itemState('Test item 2')).toMatchObject({ disabled: true });
  });

  test('skips hidden items and wraps to the first item', async({ page }) => {
    await grid.buildGridWith(async(count) => {
      await (window as unknown as { buildGrid(settings: unknown): Promise<void> }).buildGrid({
        colHeaders: true,
        dropdownMenu: Array.from({ length: count }, (_, index) => ({
          name: `Test item ${index + 1}`,
          hidden: () => index % 2 === 1,
        })),
      });
    }, 5);

    const menu = await openColumnMenuWithoutPointer(grid, 0);

    await expect.poll(() => menu.itemLabels()).toEqual(['Test item 1', 'Test item 3', 'Test item 5']);

    for (const expected of ['Test item 1', 'Test item 3', 'Test item 5', 'Test item 1']) {
      await page.keyboard.press('ArrowDown');
      await expect.poll(() => menu.highlightedItem()).toBe(expected);
    }
  });

  test('keeps the highlight on the only item that can be selected', async({ page }) => {
    // A disabled item is a keyboard stop since the menus became lists, so the items that the keys must
    // pass over are the ones that set `disableSelection`.
    await grid.buildGrid({
      colHeaders: true,
      dropdownMenu: testItems(200, (index, item) => (index === 100 ? item : { ...item, disableSelection: true })),
    });

    const menu = await openColumnMenuWithoutPointer(grid, 0);

    await page.keyboard.press('ArrowDown');
    await expect.poll(() => menu.highlightedItem()).toBe('Test item 101');

    await page.keyboard.press('ArrowDown');
    await expect.poll(() => menu.highlightedItem()).toBe('Test item 101');
  });

  test('highlights nothing when no item can be selected', async({ page }) => {
    await grid.buildGrid({
      colHeaders: true,
      dropdownMenu: testItems(5, (_, item) => ({ ...item, disableSelection: true })),
    });

    const menu = await openColumnMenuWithoutPointer(grid, 0);

    await expect.poll(() => menu.hasFocus()).toBe(true);
    await page.keyboard.press('ArrowDown');

    await expect.poll(() => menu.highlightedItem()).toBeNull();
    await menu.expectOpen();

    await page.keyboard.press('Escape');
    await menu.expectClosed();
  });

  test('highlights the first item while an input outside the grid has the focus', async({ page }) => {
    await grid.buildGrid({ colHeaders: true, dropdownMenu: true, height: 100 });

    const menu = await openColumnMenuWithoutPointer(grid, 0);
    const [firstLabel] = await menu.itemLabels();

    await expect.poll(() => menu.highlightedItem()).toBeNull();

    await page.evaluate(() => {
      const input = document.createElement('input');

      input.setAttribute('data-testid', 'outside-input');
      document.body.appendChild(input);
      input.focus();
    });
    await expect(page.getByTestId('outside-input')).toBeFocused();

    await page.keyboard.press('ArrowDown');

    await expect.poll(() => menu.highlightedItem()).toBe(firstLabel);
  });
});
