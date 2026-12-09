import { type Page } from '@playwright/test';
import { test, expect, THEMES_TAG, CROSS_BROWSER_TAG } from '../fixtures/test';
import {
  CANCEL_PATHS, CLICK_SWALLOWING_PATHS, type CancelPath, DragCancelPage, cancelDrag, countPageClicks, gridSelection,
  pageClicks, recordPointerIds, sweepHeldPointerAfterCancel,
} from '../fixtures/pages/DragCancelPage';
import { FreezeBarPage } from '../fixtures/pages/FreezeBarPage';
import { SheetsBarPage } from '../fixtures/pages/SheetsBarPage';

/**
 * Releases the held button, and checks what the page saw of it: after a cancel that swallows the release click,
 * no `click` reaches the page.
 *
 * @param {Page} page The page under test.
 * @param {CancelPath} path The cancel path the drag ended by.
 * @param {Function} release Moves the pointer where it is released and releases it.
 * @returns {Promise<number>} The clicks the page saw.
 */
async function releaseHeldButton(page: Page, path: CancelPath, release: () => Promise<void>): Promise<number> {
  await countPageClicks(page);
  await release();

  const clicks = await pageClicks(page);

  if (CLICK_SWALLOWING_PATHS.has(path)) {
    expect(clicks).toBe(0);
  }

  return clicks;
}

/**
 * The selection the rest of the press must leave as it is. The context menu path presses the right button, which
 * is a press of its own and selects what is under the pointer, so on that path it is the selection after the
 * cancel; on every other path it is the selection the drag had before the cancel.
 *
 * @param {Page} page The page under test.
 * @param {CancelPath} path The cancel path the drag ended by.
 * @param {number[][] | null} atDrag The selection read before the cancel.
 * @returns {Promise<number[][] | null>}
 */
async function selectionToKeep(
  page: Page,
  path: CancelPath,
  atDrag: number[][] | null,
): Promise<number[][] | null> {
  return path === 'the context menu' ? gridSelection(page) : atDrag;
}

/**
 * Every pointer drag of the grid ends without a release in the ways a user or a host page can trigger: Escape,
 * the window losing the focus, the browser's context menu, a `pointercancel`, and a data load. Each drag here
 * passes its threshold with the real mouse, shows its drag UI, is cancelled with the button still down, and is
 * then released further on. A cancelled drag removes its drag UI at once, commits nothing, and the next press
 * works as usual. The rest of the press does nothing: the held pointer sweeps across the cells before the
 * release, a drag that pressed a cell or a header leaves the selection it had, and after the paths that swallow
 * it the release makes no click.
 */
for (const path of CANCEL_PATHS) {
  test.describe(`a drag cancelled by ${path}`, { tag: [THEMES_TAG, CROSS_BROWSER_TAG] }, () => {
    test.beforeEach(async({ page }) => {
      await recordPointerIds(page);
    });

    test('range selection stops growing at the range it had', async({ page, theme, bundle }) => {
      const grid = new DragCancelPage(page, theme, bundle);

      await grid.goto();
      await grid.hoverCell(1, 1);
      await page.mouse.down();
      await grid.dragPointerToCell(2, 2);
      await grid.dragPointerToCell(3, 3);

      await expect.poll(() => grid.selectedBounds()).toEqual({ top: 1, start: 1, bottom: 3, end: 3 });
      expect(await grid.isDragToScrollListening()).toBe(true);

      const atDrag = await gridSelection(page);

      await cancelDrag(page, path);

      expect(await grid.isDragToScrollListening()).toBe(false);

      const kept = await selectionToKeep(page, path, atDrag);

      await sweepHeldPointerAfterCancel(page, path);

      expect(await gridSelection(page)).toEqual(kept);

      const clicks = await releaseHeldButton(page, path, async() => {
        await grid.dragPointerToCell(5, 5);
        await page.mouse.up();
      });

      expect(await gridSelection(page)).toEqual(kept);
      expect(await grid.isDragToScrollListening()).toBe(false);

      await grid.clickCell(6, 0);

      await expect.poll(() => grid.selectedBounds()).toEqual({ top: 6, start: 0, bottom: 6, end: 0 });
      expect(await pageClicks(page)).toBe(clicks + 1);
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

      await cancelDrag(page, path);

      await expect(grid.visibleFillBorders()).toHaveCount(0);

      await sweepHeldPointerAfterCancel(page, path);

      await expect(grid.visibleFillBorders()).toHaveCount(0);

      const clicks = await releaseHeldButton(page, path, async() => {
        await grid.dragPointerToCell(5, 1);
        await page.mouse.up();
      });

      expect(await grid.data()).toEqual(before);
      await expect(grid.visibleFillBorders()).toHaveCount(0);
      expect(await grid.isFillHandlePressed()).toBe(false);

      await grid.clickCell(6, 0);

      await expect.poll(() => grid.selectedBounds()).toEqual({ top: 6, start: 0, bottom: 6, end: 0 });
      expect(await pageClicks(page)).toBe(clicks + 1);
    });

    test('column resize keeps the width', async({ page, theme, bundle }) => {
      const grid = new DragCancelPage(page, theme, bundle);

      await grid.goto();
      await grid.initGrid({ manualColumnResize: true });

      const before = await grid.trackSizes();

      await grid.startColumnResize(1, 60);

      await expect(grid.activeResizeGuides()).toHaveCount(1);

      await cancelDrag(page, path);

      await expect(grid.activeResizeGuides()).toHaveCount(0);

      await sweepHeldPointerAfterCancel(page, path);

      await expect(grid.activeResizeGuides()).toHaveCount(0);

      const clicks = await releaseHeldButton(page, path, async() => {
        await page.mouse.move(400, 300, { steps: 3 });
        await page.mouse.up();
      });

      expect(await grid.trackSizes()).toEqual(before);
      await expect(grid.activeResizeGuides()).toHaveCount(0);

      await grid.clickCell(6, 0);

      await expect.poll(() => grid.selectedBounds()).toEqual({ top: 6, start: 0, bottom: 6, end: 0 });
      expect(await pageClicks(page)).toBe(clicks + 1);
    });

    test('row resize keeps the height', async({ page, theme, bundle }) => {
      const grid = new DragCancelPage(page, theme, bundle);

      await grid.goto();
      await grid.initGrid({ manualRowResize: true });

      const before = await grid.trackSizes();

      await grid.startRowResize(1, 40);

      await expect(grid.activeResizeGuides()).toHaveCount(1);

      await cancelDrag(page, path);

      await expect(grid.activeResizeGuides()).toHaveCount(0);

      await sweepHeldPointerAfterCancel(page, path);

      await expect(grid.activeResizeGuides()).toHaveCount(0);

      const clicks = await releaseHeldButton(page, path, async() => {
        await page.mouse.move(400, 300, { steps: 3 });
        await page.mouse.up();
      });

      expect(await grid.trackSizes()).toEqual(before);
      await expect(grid.activeResizeGuides()).toHaveCount(0);

      await grid.clickCell(6, 0);

      await expect.poll(() => grid.selectedBounds()).toEqual({ top: 6, start: 0, bottom: 6, end: 0 });
      expect(await pageClicks(page)).toBe(clicks + 1);
    });

    test('column move keeps the column order', async({ page, theme, bundle }) => {
      const grid = new DragCancelPage(page, theme, bundle);

      await grid.goto();
      await grid.initGrid({ manualColumnMove: true });

      const before = await grid.data();

      await grid.startColumnMove(1, 4);

      await expect(grid.headerMovingRoot()).toHaveCount(1);
      await expect(grid.visibleMoveIndicators()).not.toHaveCount(0);

      const atDrag = await gridSelection(page);

      await cancelDrag(page, path);

      await expect(grid.headerMovingRoot()).toHaveCount(0);
      await expect(grid.visibleMoveIndicators()).toHaveCount(0);

      const kept = await selectionToKeep(page, path, atDrag);

      await sweepHeldPointerAfterCancel(page, path);

      expect(await gridSelection(page)).toEqual(kept);

      const clicks = await releaseHeldButton(page, path, () => page.mouse.up());

      expect(await gridSelection(page)).toEqual(kept);
      expect(await grid.columnOrder()).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
      expect(await grid.data()).toEqual(before);
      await expect(grid.headerMovingRoot()).toHaveCount(0);
      await expect(grid.visibleMoveIndicators()).toHaveCount(0);

      await grid.clickCell(6, 0);

      await expect.poll(() => grid.selectedBounds()).toEqual({ top: 6, start: 0, bottom: 6, end: 0 });
      expect(await pageClicks(page)).toBe(clicks + 1);
    });

    test('row move keeps the row order', async({ page, theme, bundle }) => {
      const grid = new DragCancelPage(page, theme, bundle);

      await grid.goto();
      await grid.initGrid({ manualRowMove: true });

      const before = await grid.data();

      await grid.startRowMove(1, 4);

      await expect(grid.headerMovingRoot()).toHaveCount(1);
      await expect(grid.visibleMoveIndicators()).not.toHaveCount(0);

      const atDrag = await gridSelection(page);

      await cancelDrag(page, path);

      await expect(grid.headerMovingRoot()).toHaveCount(0);
      await expect(grid.visibleMoveIndicators()).toHaveCount(0);

      const kept = await selectionToKeep(page, path, atDrag);

      await sweepHeldPointerAfterCancel(page, path);

      expect(await gridSelection(page)).toEqual(kept);

      const clicks = await releaseHeldButton(page, path, () => page.mouse.up());

      expect(await gridSelection(page)).toEqual(kept);
      expect(await grid.rowOrder()).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
      expect(await grid.data()).toEqual(before);
      await expect(grid.headerMovingRoot()).toHaveCount(0);
      await expect(grid.visibleMoveIndicators()).toHaveCount(0);

      await grid.clickCell(6, 0);

      await expect.poll(() => grid.selectedBounds()).toEqual({ top: 6, start: 0, bottom: 6, end: 0 });
      expect(await pageClicks(page)).toBe(clicks + 1);
    });

    test('move cells moves nothing', async({ page, theme, bundle }) => {
      const grid = new DragCancelPage(page, theme, bundle);

      await grid.goto();

      const before = await grid.data();

      await grid.selectCells(2, 2, 3, 3);
      await grid.startMoveZoneDragOverCell(5, 5);

      await expect(grid.moveGhost()).toBeVisible();

      const atDrag = await gridSelection(page);

      await cancelDrag(page, path);

      await expect(grid.moveGhost()).toBeHidden();
      await expect(grid.movingRoot()).toHaveCount(0);

      const kept = await selectionToKeep(page, path, atDrag);

      await sweepHeldPointerAfterCancel(page, path);

      await expect(grid.moveGhost()).toBeHidden();

      const clicks = await releaseHeldButton(page, path, async() => {
        await grid.dragPointerToCell(6, 6);
        await page.mouse.up();
      });

      expect(await grid.data()).toEqual(before);
      expect(await grid.hookLog()).toEqual([]);
      expect(await gridSelection(page)).toEqual(kept);
      await expect(grid.moveGhost()).toBeHidden();
      await expect(grid.movingRoot()).toHaveCount(0);

      await grid.clickCell(6, 0);

      await expect.poll(() => grid.selectedBounds()).toEqual({ top: 6, start: 0, bottom: 6, end: 0 });
      expect(await pageClicks(page)).toBe(clicks + 1);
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

      await cancelDrag(page, path);

      await expect(grid.resizingRoot()).toHaveCount(0);

      await sweepHeldPointerAfterCancel(page, path);

      expect(await grid.selectedBounds()).toEqual({ top: 1, start: 1, bottom: 5, end: 2 });

      const clicks = await releaseHeldButton(page, path, async() => {
        await grid.dragPointerToCell(7, 1);
        await page.mouse.up();
      });

      expect(await grid.selectedBounds()).toEqual({ top: 1, start: 1, bottom: 5, end: 2 });
      await expect(grid.resizingRoot()).toHaveCount(0);

      await grid.clickCell(6, 0);

      await expect.poll(() => grid.selectedBounds()).toEqual({ top: 6, start: 0, bottom: 6, end: 0 });
      expect(await pageClicks(page)).toBe(clicks + 1);
    });

    test('freeze bar keeps the frozen count', async({ page, theme, bundle }) => {
      const freeze = new FreezeBarPage(page, theme, bundle);
      const dragUi = page.locator('.ht-freeze-bar-guide:visible, .ht-freeze-bar-ghost:visible');

      await freeze.goto();
      await freeze.dragTo('start', 4);

      await expect(dragUi).not.toHaveCount(0);

      await cancelDrag(page, path);

      await expect(dragUi).toHaveCount(0);

      await sweepHeldPointerAfterCancel(page, path);

      await expect(dragUi).toHaveCount(0);

      await releaseHeldButton(page, path, () => freeze.release());

      expect(await freeze.count('start')).toBe(2);
      expect(await freeze.log()).toEqual([]);
      await expect(dragUi).toHaveCount(0);

      await freeze.clickCell(5, 5);
    });

    test('sheet tab reorder keeps the tab order and the active tab', async({ page, theme, bundle }) => {
      const bar = new SheetsBarPage(page, theme, bundle);
      const dragUi = page.locator('.ht-sheets-bar-dragging');

      await bar.goto();
      await bar.clickTab(1);
      await bar.expectActiveTab(1);
      await bar.dragTabPast('Alpha', 'Gamma');

      await expect.poll(() => bar.tabNames()).toEqual(['Beta', 'Gamma', 'Alpha']);
      await expect(dragUi).toHaveCount(1);

      await cancelDrag(page, path);

      await expect(dragUi).toHaveCount(0);
      await expect.poll(() => bar.tabNames()).toEqual(['Alpha', 'Beta', 'Gamma']);

      await sweepHeldPointerAfterCancel(page, path);

      await releaseHeldButton(page, path, async() => {
        if (path !== 'the context menu') {
          await bar.tabByName('Alpha').locator('.ht-sheets-bar__tab-label').hover();
        }

        await page.mouse.up();
      });

      if (path === 'the context menu') {
        await expect(bar.allSheetsMenu).toHaveCount(1);
        await page.keyboard.press('Escape');
        await expect(bar.allSheetsMenu).toHaveCount(0);
      } else if (CLICK_SWALLOWING_PATHS.has(path)) {
        await bar.expectActiveTab(1);
      }

      expect(await bar.tabNames()).toEqual(['Alpha', 'Beta', 'Gamma']);
      expect(await bar.sheetOrder()).toEqual(['Alpha', 'Beta', 'Gamma']);
      await expect(dragUi).toHaveCount(0);

      await bar.clickTab(2);

      await bar.expectActiveTab(2);
    });
  });
}
