import { test, expect, THEMES_TAG, CROSS_BROWSER_TAG } from '../fixtures/test';
import {
  CANCEL_PATHS, DragCancelPage, cancelDrag, gridSelection, isDragging, sweepHeldPointerOverCells,
} from '../fixtures/pages/DragCancelPage';
import { FreezeBarPage } from '../fixtures/pages/FreezeBarPage';
import { SheetsBarPage } from '../fixtures/pages/SheetsBarPage';

/**
 * Every pointer drag of the grid runs on one drag controller, which owns one cancel path: Escape, the window
 * losing the focus, the browser's context menu, and `hot._getDragController().cancel()`. Each drag here passes its threshold with the real
 * mouse, is cancelled with the button still down, and is then released further on. A cancelled drag commits
 * nothing, leaves none of its UI behind, and the next press works as usual. The rest of the press does nothing:
 * the held pointer sweeps across the cells before the release, and the selection stays as the cancel left it.
 */
for (const path of CANCEL_PATHS) {
  test.describe(`a drag cancelled by ${path}`, { tag: [THEMES_TAG, CROSS_BROWSER_TAG] }, () => {
    test('range selection stops growing at the range it had', async({ page, theme, bundle }) => {
      const grid = new DragCancelPage(page, theme, bundle);

      await grid.goto();
      await grid.hoverCell(1, 1);
      await page.mouse.down();
      await grid.dragPointerToCell(2, 2);
      await grid.dragPointerToCell(3, 3);

      await expect.poll(() => grid.selectedBounds()).toEqual({ top: 1, start: 1, bottom: 3, end: 3 });
      expect(await isDragging(page)).toBe(true);

      await cancelDrag(page, path);

      expect(await isDragging(page)).toBe(false);

      const atCancel = await gridSelection(page);

      await sweepHeldPointerOverCells(page);

      expect(await gridSelection(page)).toEqual(atCancel);
      expect(await isDragging(page)).toBe(false);

      await grid.dragPointerToCell(5, 5);
      await page.mouse.up();

      expect(await gridSelection(page)).toEqual(atCancel);

      expect(await grid.selectedBounds()).toEqual({ top: 1, start: 1, bottom: 3, end: 3 });
      expect(await grid.isDragToScrollListening()).toBe(false);

      await grid.clickCell(6, 0);

      await expect.poll(() => grid.selectedBounds()).toEqual({ top: 6, start: 0, bottom: 6, end: 0 });
    });

    test('fill handle fills nothing', async({ page, theme, bundle }) => {
      const grid = new DragCancelPage(page, theme, bundle);

      await grid.goto();

      const before = await grid.data();

      await grid.selectCells(1, 1, 1, 1);
      await grid.pressFillHandle();
      await grid.dragPointerToCell(2, 1);
      await grid.dragPointerToCell(4, 1);

      await expect(grid.visibleFillBorders()).not.toHaveCount(0);
      expect(await isDragging(page)).toBe(true);

      await cancelDrag(page, path);

      expect(await isDragging(page)).toBe(false);

      const atCancel = await gridSelection(page);

      await sweepHeldPointerOverCells(page);

      expect(await gridSelection(page)).toEqual(atCancel);
      expect(await isDragging(page)).toBe(false);

      await grid.dragPointerToCell(5, 1);
      await page.mouse.up();

      expect(await gridSelection(page)).toEqual(atCancel);

      expect(await grid.data()).toEqual(before);
      await expect(grid.visibleFillBorders()).toHaveCount(0);
      expect(await grid.isFillHandlePressed()).toBe(false);

      await grid.clickCell(6, 0);

      await expect.poll(() => grid.selectedBounds()).toEqual({ top: 6, start: 0, bottom: 6, end: 0 });
    });

    test('column resize keeps the width', async({ page, theme, bundle }) => {
      const grid = new DragCancelPage(page, theme, bundle);

      await grid.goto();
      await grid.initGrid({ manualColumnResize: true });

      const before = await grid.trackSizes();

      await grid.startColumnResize(1, 60);

      await expect(grid.activeResizeGuides()).toHaveCount(1);
      expect(await isDragging(page)).toBe(true);

      await cancelDrag(page, path);

      expect(await isDragging(page)).toBe(false);

      const atCancel = await gridSelection(page);

      await sweepHeldPointerOverCells(page);

      expect(await gridSelection(page)).toEqual(atCancel);
      expect(await isDragging(page)).toBe(false);
      await expect(grid.activeResizeGuides()).toHaveCount(0);

      await page.mouse.move(400, 300, { steps: 3 });
      await page.mouse.up();

      expect(await gridSelection(page)).toEqual(atCancel);

      expect(await grid.trackSizes()).toEqual(before);
      await expect(grid.activeResizeGuides()).toHaveCount(0);

      await grid.clickCell(6, 0);

      await expect.poll(() => grid.selectedBounds()).toEqual({ top: 6, start: 0, bottom: 6, end: 0 });
    });

    test('row resize keeps the height', async({ page, theme, bundle }) => {
      const grid = new DragCancelPage(page, theme, bundle);

      await grid.goto();
      await grid.initGrid({ manualRowResize: true });

      const before = await grid.trackSizes();

      await grid.startRowResize(1, 40);

      await expect(grid.activeResizeGuides()).toHaveCount(1);
      expect(await isDragging(page)).toBe(true);

      await cancelDrag(page, path);

      expect(await isDragging(page)).toBe(false);

      const atCancel = await gridSelection(page);

      await sweepHeldPointerOverCells(page);

      expect(await gridSelection(page)).toEqual(atCancel);
      expect(await isDragging(page)).toBe(false);
      await expect(grid.activeResizeGuides()).toHaveCount(0);

      await page.mouse.move(400, 300, { steps: 3 });
      await page.mouse.up();

      expect(await gridSelection(page)).toEqual(atCancel);

      expect(await grid.trackSizes()).toEqual(before);
      await expect(grid.activeResizeGuides()).toHaveCount(0);

      await grid.clickCell(6, 0);

      await expect.poll(() => grid.selectedBounds()).toEqual({ top: 6, start: 0, bottom: 6, end: 0 });
    });

    test('column move keeps the column order', async({ page, theme, bundle }) => {
      const grid = new DragCancelPage(page, theme, bundle);

      await grid.goto();
      await grid.initGrid({ manualColumnMove: true });

      const before = await grid.data();

      await grid.startColumnMove(1, 4);

      await expect(grid.headerMovingRoot()).toHaveCount(1);
      await expect(grid.visibleMoveIndicators()).not.toHaveCount(0);
      expect(await isDragging(page)).toBe(true);

      await cancelDrag(page, path);

      expect(await isDragging(page)).toBe(false);

      const atCancel = await gridSelection(page);

      await sweepHeldPointerOverCells(page);

      expect(await gridSelection(page)).toEqual(atCancel);
      expect(await isDragging(page)).toBe(false);

      await page.mouse.up();

      expect(await gridSelection(page)).toEqual(atCancel);

      expect(await grid.columnOrder()).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
      expect(await grid.data()).toEqual(before);
      await expect(grid.headerMovingRoot()).toHaveCount(0);
      await expect(grid.visibleMoveIndicators()).toHaveCount(0);

      await grid.clickCell(6, 0);

      await expect.poll(() => grid.selectedBounds()).toEqual({ top: 6, start: 0, bottom: 6, end: 0 });
    });

    test('row move keeps the row order', async({ page, theme, bundle }) => {
      const grid = new DragCancelPage(page, theme, bundle);

      await grid.goto();
      await grid.initGrid({ manualRowMove: true });

      const before = await grid.data();

      await grid.startRowMove(1, 4);

      await expect(grid.headerMovingRoot()).toHaveCount(1);
      await expect(grid.visibleMoveIndicators()).not.toHaveCount(0);
      expect(await isDragging(page)).toBe(true);

      await cancelDrag(page, path);

      expect(await isDragging(page)).toBe(false);

      const atCancel = await gridSelection(page);

      await sweepHeldPointerOverCells(page);

      expect(await gridSelection(page)).toEqual(atCancel);
      expect(await isDragging(page)).toBe(false);

      await page.mouse.up();

      expect(await gridSelection(page)).toEqual(atCancel);

      expect(await grid.rowOrder()).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
      expect(await grid.data()).toEqual(before);
      await expect(grid.headerMovingRoot()).toHaveCount(0);
      await expect(grid.visibleMoveIndicators()).toHaveCount(0);

      await grid.clickCell(6, 0);

      await expect.poll(() => grid.selectedBounds()).toEqual({ top: 6, start: 0, bottom: 6, end: 0 });
    });

    test('move cells moves nothing', async({ page, theme, bundle }) => {
      const grid = new DragCancelPage(page, theme, bundle);

      await grid.goto();

      const before = await grid.data();

      await grid.selectCells(2, 2, 3, 3);
      await grid.startMoveZoneDragOverCell(5, 5);

      await expect(grid.moveGhost()).toBeVisible();
      expect(await grid.isMoveDragActive()).toBe(true);
      expect(await isDragging(page)).toBe(true);

      await cancelDrag(page, path);

      expect(await isDragging(page)).toBe(false);

      const atCancel = await gridSelection(page);

      await sweepHeldPointerOverCells(page);

      expect(await gridSelection(page)).toEqual(atCancel);
      expect(await isDragging(page)).toBe(false);

      await grid.dragPointerToCell(6, 6);
      await page.mouse.up();

      expect(await gridSelection(page)).toEqual(atCancel);

      expect(await grid.data()).toEqual(before);
      expect(await grid.hookLog()).toEqual([]);
      expect(await grid.isMoveDragActive()).toBe(false);
      await expect(grid.moveGhost()).toBeHidden();
      await expect(grid.movingRoot()).toHaveCount(0);

      await grid.clickCell(6, 0);

      await expect.poll(() => grid.selectedBounds()).toEqual({ top: 6, start: 0, bottom: 6, end: 0 });
    });

    test('selection handle keeps the range it had', async({ page, theme, bundle }) => {
      const grid = new DragCancelPage(page, theme, bundle);

      await grid.goto();
      await grid.selectCells(1, 1, 2, 2);
      await grid.hoverCell(1, 1);
      await expect(grid.handle('bottom')).toBeVisible();
      await grid.startHandleDragOverCell('bottom', 5, 1);

      await expect.poll(() => grid.selectedBounds()).toEqual({ top: 1, start: 1, bottom: 5, end: 2 });
      await expect(grid.resizingRoot()).toHaveCount(1);
      expect(await isDragging(page)).toBe(true);

      await cancelDrag(page, path);

      expect(await isDragging(page)).toBe(false);

      const atCancel = await gridSelection(page);

      await sweepHeldPointerOverCells(page);

      expect(await gridSelection(page)).toEqual(atCancel);
      expect(await isDragging(page)).toBe(false);

      await grid.dragPointerToCell(7, 1);
      await page.mouse.up();

      expect(await gridSelection(page)).toEqual(atCancel);

      expect(await grid.selectedBounds()).toEqual({ top: 1, start: 1, bottom: 5, end: 2 });
      expect(await grid.isHandleDragActive()).toBe(false);
      await expect(grid.resizingRoot()).toHaveCount(0);

      await grid.clickCell(6, 0);

      await expect.poll(() => grid.selectedBounds()).toEqual({ top: 6, start: 0, bottom: 6, end: 0 });
    });

    test('freeze bar keeps the frozen count', async({ page, theme, bundle }) => {
      const freeze = new FreezeBarPage(page, theme, bundle);

      await freeze.goto();
      await freeze.dragTo('start', 4);

      await expect(page.locator('.ht-freeze-bar-guide:visible, .ht-freeze-bar-ghost:visible')).not.toHaveCount(0);
      expect(await isDragging(page)).toBe(true);

      await cancelDrag(page, path);

      expect(await isDragging(page)).toBe(false);

      const atCancel = await gridSelection(page);

      await sweepHeldPointerOverCells(page);

      expect(await gridSelection(page)).toEqual(atCancel);
      expect(await isDragging(page)).toBe(false);

      await freeze.release();

      expect(await gridSelection(page)).toEqual(atCancel);

      expect(await freeze.count('start')).toBe(2);
      expect(await freeze.log()).toEqual([]);
      await expect(page.locator('.ht-freeze-bar-guide:visible, .ht-freeze-bar-ghost:visible')).toHaveCount(0);

      await freeze.clickCell(5, 5);
    });

    test('sheet tab reorder keeps the tab order', async({ page, theme, bundle }) => {
      const bar = new SheetsBarPage(page, theme, bundle);

      await bar.goto();
      await bar.dragTabPast('Alpha', 'Gamma');

      await expect.poll(() => bar.tabNames()).toEqual(['Beta', 'Gamma', 'Alpha']);
      await expect(page.locator('.ht-sheets-bar-dragging')).toHaveCount(1);
      expect(await isDragging(page)).toBe(true);

      await cancelDrag(page, path);

      expect(await isDragging(page)).toBe(false);

      const atCancel = await gridSelection(page);

      await sweepHeldPointerOverCells(page);

      expect(await gridSelection(page)).toEqual(atCancel);
      expect(await isDragging(page)).toBe(false);

      await page.mouse.up();

      expect(await gridSelection(page)).toEqual(atCancel);

      if (path === 'the context menu') {
        await expect(bar.allSheetsMenu).toHaveCount(1);
        await page.keyboard.press('Escape');
        await expect(bar.allSheetsMenu).toHaveCount(0);
      }

      expect(await bar.tabNames()).toEqual(['Alpha', 'Beta', 'Gamma']);
      expect(await bar.sheetOrder()).toEqual(['Alpha', 'Beta', 'Gamma']);
      await expect(page.locator('.ht-sheets-bar-dragging')).toHaveCount(0);

      await bar.clickTab(1);

      await bar.expectActiveTab(1);
    });
  });
}
