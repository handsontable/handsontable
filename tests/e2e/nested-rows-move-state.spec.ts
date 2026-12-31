import { test, expect, CROSS_BROWSER_TAG, THEMES_TAG } from '../fixtures/test';
import { NestedRowsMoveStatePage } from '../fixtures/pages/NestedRowsMoveStatePage';

test.describe('moved nested rows', { tag: [CROSS_BROWSER_TAG, THEMES_TAG] }, () => {
  let grid: NestedRowsMoveStatePage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new NestedRowsMoveStatePage(page, theme, bundle);
    await grid.goto();
  });

  test.afterEach(() => {
    expect(grid.pageErrors).toEqual([]);
  });

  test('a dragged row does not land under a parent the filter leaves out', async() => {
    await grid.filterBy('x');
    await expect(grid.cells()).toHaveText(['Eng', 'x1', 'x2', 'x3', 'Ops', 'xz']);

    await grid.dragRow('x1', 'Ops');

    await expect(grid.cells()).toHaveText(['Eng', 'x2', 'x3', 'x1', 'Ops', 'xz']);
    expect(await grid.tree()).toBe('Eng(x2 x3 x1) Sales(y1) Ops(xz)');
  });

  test('a listener that returns false stops a drag', async() => {
    await grid.dragRow('x1', 'x3');
    await expect(grid.cells()).toHaveText(['Eng', 'x2', 'x1', 'x3', 'Sales', 'y1', 'Ops', 'xz']);
    expect(await grid.moveCount()).toBe(1);

    await grid.vetoMoves();
    await grid.dragRow('x3', 'x2');

    expect(await grid.tree()).toBe('Eng(x2 x1 x3) Sales(y1) Ops(xz)');
    expect(await grid.moveCount()).toBe(1);
  });

  test('a listener that returns false stops a keyboard move', async({ page }) => {
    await (await grid.rowHeader('x1')).click();
    await page.keyboard.press('ControlOrMeta+Alt+g');
    await page.keyboard.press('ArrowDown');
    await expect(grid.cells()).toHaveText(['Eng', 'x2', 'x1', 'x3', 'Sales', 'y1', 'Ops', 'xz']);
    expect(await grid.moveCount()).toBe(1);

    await grid.vetoMoves();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');

    expect(await grid.tree()).toBe('Eng(x2 x1 x3) Sales(y1) Ops(xz)');
    expect(await grid.moveCount()).toBe(1);
  });

  test('a resized row keeps its height when it is dragged, and through undo and redo', async({ page }) => {
    await grid.resizeRow('x1', 60);
    await expect.poll(() => grid.tallRows()).toEqual(['x1']);

    await grid.dragRow('x1', 'x3');
    await expect(grid.cells()).toHaveText(['Eng', 'x2', 'x1', 'x3', 'Sales', 'y1', 'Ops', 'xz']);
    await expect.poll(() => grid.tallRows()).toEqual(['x1']);

    await page.keyboard.press('ControlOrMeta+z');
    await expect(grid.cells()).toHaveText(['Eng', 'x1', 'x2', 'x3', 'Sales', 'y1', 'Ops', 'xz']);
    await expect.poll(() => grid.tallRows()).toEqual(['x1']);

    await page.keyboard.press('ControlOrMeta+Shift+z');
    await expect(grid.cells()).toHaveText(['Eng', 'x2', 'x1', 'x3', 'Sales', 'y1', 'Ops', 'xz']);
    await expect.poll(() => grid.tallRows()).toEqual(['x1']);
  });

  test('a resized row keeps its height when it is detached, and through undo and redo', async({ page }) => {
    await grid.resizeRow('x1', 60);
    await expect.poll(() => grid.tallRows()).toEqual(['x1']);

    await grid.detachFromParent('x1');
    await expect(grid.cells()).toHaveText(['Eng', 'x2', 'x3', 'Sales', 'y1', 'Ops', 'xz', 'x1']);
    await expect.poll(() => grid.tallRows()).toEqual(['x1']);

    await page.keyboard.press('ControlOrMeta+z');
    await expect(grid.cells()).toHaveText(['Eng', 'x1', 'x2', 'x3', 'Sales', 'y1', 'Ops', 'xz']);
    await expect.poll(() => grid.tallRows()).toEqual(['x1']);

    await page.keyboard.press('ControlOrMeta+Shift+z');
    await expect(grid.cells()).toHaveText(['Eng', 'x2', 'x3', 'Sales', 'y1', 'Ops', 'xz', 'x1']);
    await expect.poll(() => grid.tallRows()).toEqual(['x1']);
  });

  test('a collapsed parent stays collapsed when a row above it is detached', async() => {
    await grid.collapse('Sales');
    await expect(grid.cells()).toHaveText(['Eng', 'x1', 'x2', 'x3', 'Sales', 'Ops', 'xz']);

    await grid.detachFromParent('x1');

    await expect(grid.cells()).toHaveText(['Eng', 'x2', 'x3', 'Sales', 'Ops', 'xz', 'x1']);
    expect(await grid.tree()).toBe('Eng(x2 x3) Sales(y1) Ops(xz) x1');
  });
});
