import { test, expect, THEMES_TAG, BUNDLES_TAG } from '../fixtures/test';
import { CrossRealmInteractionsPage } from '../fixtures/pages/CrossRealmInteractionsPage';

const FRAME_SIZE = { width: 640, height: 360 };

/**
 * The page's `Handsontable` builds the grid in a same-origin iframe, so every node, event and window the
 * grid works with belongs to another realm, where `instanceof HTMLElement`, `instanceof MouseEvent` and
 * `instanceof Window` are false. Each case runs in the page too: it is the control that says the
 * expected value is what the grid does when the realms are the same.
 */
for (const host of ['plain', 'iframe'] as const) {
  test.describe(`pointer and keyboard interactions in the ${host} host`, { tag: [THEMES_TAG, BUNDLES_TAG] }, () => {
    let grid: CrossRealmInteractionsPage;

    const table = (rows: number, columns: number) => Array.from({ length: rows }, (_, row) =>
      Array.from({ length: columns }, (__, column) => `R${row}C${column}`));

    test.beforeEach(async({ page, theme, bundle }) => {
      grid = new CrossRealmInteractionsPage(page, host, theme, bundle);
      await grid.goto();
    });

    test('a drag of the fill handle that leaves the grid fills the rows it covers', async({ page }) => {
      await grid.buildGrid({ data: table(5, 4), colWidths: 60, width: 260, height: 220 });
      await grid.cell(1, 1).click();
      await grid.pressAndMove(grid.gridScope.locator('.ht_master .wtBorder.current.corner'), [
        await grid.centerOf(grid.cell(3, 1)),
        await grid.pointBeyondGridAtRow(3),
      ]);
      await page.mouse.up();

      await expect.poll(() => grid.valuesInColumn([1, 2, 3, 4], 1)).toEqual(['R1C1', 'R1C1', 'R1C1', 'R4C1']);
    });

    test('a drag selection follows the pointer beyond the edge of the grid', async({ page }) => {
      await grid.buildGrid({ data: table(5, 4), colWidths: 60, width: 240, height: 220, dragToScroll: false });
      await grid.pressAndMove(grid.cell(1, 1), [
        await grid.pointBeyondGridAtRow(1),
        await grid.pointBeyondGridAtRow(3),
      ]);

      await expect.poll(() => grid.selected()).toEqual([[1, 1, 3, 3]]);
      await page.mouse.up();
    });

    test('scrollViewportTo() reaches a cell of a grid that starts away from the edges of its window', async({ page }) => {
      if (host === 'plain') {
        await page.setViewportSize(FRAME_SIZE);
      }

      await grid.buildGrid({ data: table(40, 20), colWidths: 60 });
      await grid.padDocument('0 0 0 400px');
      await expect.poll(() => grid.isCellInWindow(0, 8)).toBe(false);
      await grid.scrollViewportTo({ col: 8 });
      await expect.poll(() => grid.isCellInWindow(0, 8)).toBe(true);

      await grid.scrollGridWindowTo(0, 0);
      await grid.padDocument('250px 0 0');
      await expect.poll(() => grid.isCellInWindow(8, 0)).toBe(false);
      await grid.scrollViewportTo({ row: 8 });
      await expect.poll(() => grid.isCellInWindow(8, 0)).toBe(true);
    });

    test('Shift and a double-click select a range and open no editor', async() => {
      await grid.buildGrid({ data: table(5, 5) });
      await grid.cell(1, 1).click();
      await grid.cell(3, 3).dblclick({ modifiers: ['Shift'] });

      await expect.poll(() => grid.selected()).toEqual([[1, 1, 3, 3]]);
      expect(await grid.isEditorOpen()).toBe(false);
    });

    // A guard for a half fix: with no reading of an iframe's event at all, this passes too.
    // Merged cells answer for themselves when the grid asks whether a mouse may open the editor of a
    // range, so they need the same reading of the event as the case above.
    test('a double-click on a merged cell opens its editor', async() => {
      await grid.buildGrid({ data: table(5, 5), mergeCells: [{ row: 1, col: 1, rowspan: 2, colspan: 2 }] });
      await grid.cell(1, 1).dblclick();

      await expect.poll(() => grid.isEditorOpen()).toBe(true);
    });

    test('contextMenu.open() places the menu at the event it gets', async() => {
      await grid.buildGrid({ data: table(5, 5), contextMenu: ['row_above', 'row_below'] });

      expect(await grid.openContextMenuWithEvent({ x: 120, y: 80 })).toBeLessThanOrEqual(2);
    });

    test('the frozen corner has the header heights of the rest of the grid', async() => {
      await grid.buildGrid({
        data: table(5, 6),
        width: 400,
        height: 300,
        fixedColumnsStart: 1,
        nestedHeaders: [
          ['A', { label: 'B', colspan: 3 }, 'C', 'D'],
          ['1', '2', '3', '4<br>second line', '5', '6'],
        ],
      });

      const master = await grid.headerRowHeights('master');

      expect(master[1]).toBeGreaterThan(master[0]);
      await expect.poll(() => grid.headerRowHeights('corner')).toEqual(master);
    });

    test('a click on the freeze bar and then on a cell freezes the columns up to the cell', async() => {
      await grid.buildGrid({ data: table(5, 6), width: 400, height: 220, fixedColumnsStart: 1, freezeBar: true });
      await grid.startFreezeBar().click();
      await grid.cell(3, 2).click();

      await expect.poll(() => grid.frozenStartCount()).toBe(3);
    });

    // A guard for a half fix: with no reading of an iframe's target at all, no click picks, and this passes too.
    test('a second click on the freeze bar ends the pick and freezes nothing', async() => {
      await grid.buildGrid({ data: table(5, 6), width: 400, height: 220, fixedColumnsStart: 1, freezeBar: true });

      const bar = grid.startFreezeBar();

      await bar.click();
      await expect(bar).toHaveClass(/ht-freeze-bar--armed/);
      await bar.click();

      await expect(bar).not.toHaveClass(/ht-freeze-bar--armed/);
      expect(await grid.frozenStartCount()).toBe(1);
    });

    test('a second click on a selection handle ends the pick and leaves the selection', async() => {
      await grid.buildGrid({ data: table(7, 6), width: 500, height: 300, selectionHandles: true });
      await grid.cell(1, 1).click();
      await grid.cell(3, 3).click({ modifiers: ['Shift'] });
      await grid.cell(2, 2).hover();

      const handle = grid.bottomSelectionHandle();

      await handle.click();
      await expect(grid.selectionPickRoot()).toHaveCount(1);
      await handle.click();

      await expect(grid.selectionPickRoot()).toHaveCount(0);
      expect(await grid.selected()).toEqual([[1, 1, 3, 3]]);
    });

    test('a press in a panel of the editor that the page created keeps the editor open', async() => {
      await grid.buildGridWithPagePanelEditor();
      await grid.cell(0, 0).dblclick();
      await expect.poll(() => grid.isEditorOpen()).toBe(true);

      const option = grid.gridScope.getByTestId('page-panel-option');

      await option.click();

      await expect(option).toBeFocused();
      expect(await grid.isEditorOpen()).toBe(true);
      expect(await grid.selected()).toEqual([[0, 0, 0, 0]]);
    });

    test('the preview of a moved column stays under the pointer when the window is scrolled', async({ page }) => {
      if (host === 'plain') {
        await page.setViewportSize(FRAME_SIZE);
      }

      await grid.buildGrid({ data: table(10, 20), colWidths: 60, colHeaders: true, manualColumnMove: true });
      await grid.scrollGridWindowTo(300, 0);
      await grid.header(7).click();

      const target = await grid.centerOf(grid.header(9));

      await grid.pressAndMove(grid.header(7), [target]);

      await expect.poll(() => grid.pointerDistanceFromMovePreview('column', target)).toBe(0);
      await page.mouse.up();
    });

    test('the preview of a moved row stays under the pointer when a box around the grid is scrolled', async({ page }) => {
      await grid.buildRowMoveGridInScrolledBox();
      await grid.rowHeader(1).click();

      const target = await grid.centerOf(grid.rowHeader(4));

      await grid.pressAndMove(grid.rowHeader(1), [target]);

      await expect.poll(() => grid.pointerDistanceFromMovePreview('row', target)).toBe(0);
      await page.mouse.up();
    });

    test('Enter toggles the focused option of the multi-select editor', async({ page }) => {
      await grid.buildGrid({
        data: [[[]]],
        columns: [{ type: 'multiselect', source: ['Alfa', 'Bravo'], enterCommits: false }],
        width: 300,
        height: 250,
      });
      await grid.openEditor(0, 0);
      await page.keyboard.press('ArrowDown');

      const option = grid.gridScope.locator('input[type="checkbox"]').first();

      await expect(option).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(option).toBeChecked();
    });

    test('a drag of the scrollbar holds the rendered rows in place until the release', async() => {
      await grid.buildGrid({ data: table(200, 4), width: 260, height: 220 });
      await grid.sendScrollbarEvent('mousedown');
      await grid.scrollHolderTo(500);

      await expect.poll(() => grid.spreaderPosition()).toBe('sticky');
      await grid.sendScrollbarEvent('mouseup');
      await expect.poll(() => grid.spreaderPosition()).toBe('relative');
    });

    test.describe('on a touch screen', () => {
      test.use({ hasTouch: true });

      test('a tap on a nested header selects the columns under it', async() => {
        await grid.buildGrid({
          data: table(5, 5),
          width: 400,
          height: 220,
          nestedHeaders: [['A', { label: 'B', colspan: 3 }, 'C']],
        });
        await grid.header(1).tap();

        await expect.poll(async() => (await grid.selected())?.map(([, start, , end]) => [start, end]))
          .toEqual([[1, 3]]);
      });
    });
  });

  test.describe(`armed column resize in the ${host} host`, { tag: [THEMES_TAG, BUNDLES_TAG] }, () => {
    // The clock carries the second click past the time in which it would count as a double-click. It
    // has to be installed before the page loads.
    test('a second click on the handle ends the resize and leaves the width', async({ page, theme, bundle }) => {
      await page.clock.install();

      const grid = new CrossRealmInteractionsPage(page, host, theme, bundle);

      await grid.goto();
      await grid.buildGrid({
        data: [['a', 'b', 'c', 'd']],
        colHeaders: true,
        colWidths: 80,
        manualColumnResize: true,
        width: 400,
        height: 150,
      });
      await grid.header(1).hover();

      const handle = grid.columnResizeHandle();
      const point = await grid.centerOf(handle);

      await page.mouse.click(point.x, point.y);
      await page.clock.runFor(1500);
      await expect(handle).toHaveClass(/ht-resize-handle--armed/);
      // Off the center of the handle, so a click that is read as the pick of a new edge changes the width.
      await page.mouse.click(point.x - 2, point.y);
      await page.clock.runFor(1500);
      await expect(handle).not.toHaveClass(/ht-resize-handle--armed/);

      expect(await grid.columnWidth(1)).toBe(80);
    });
  });
}
