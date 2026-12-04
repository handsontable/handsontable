import { test, expect, THEMES_TAG, CROSS_BROWSER_TAG } from '../fixtures/test';
import { RowHoldPage, movedBoxes } from '../fixtures/pages/RowHoldPage';

/**
 * The row hold and what the rows carry: a selection, a merged cell, rows of their own heights, and an
 * open editor. A held row loses its cells and gets them back when the viewport returns, so each test
 * takes rows out through a hold and reads what comes back, or reads the viewport during the hold against
 * the same viewport reached with a wheel.
 */
test.describe('Row hold: what the rows carry', { tag: [THEMES_TAG, CROSS_BROWSER_TAG] }, () => {
  let grid: RowHoldPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new RowHoldPage(page, theme, bundle);
  });

  test('a selection is drawn again on the rows a hold emptied', async() => {
    await grid.goto('row-headers');
    await grid.cell(2, 1).click();
    await grid.cell(4, 3).click({ modifiers: ['Shift'] });

    const selected = await grid.selectionState();

    expect(selected.selectedCells.length, 'the range marks its cells as selected').toBe(9);

    await grid.scrollByScript('scrollTop', 10);
    await expect.poll(() => grid.holdActive()).toBe(true);
    await expect.poll(async() => (await grid.selectionState()).selectedCells, {
      message: 'rows 3 and 4 to be held without cells, and the row of the focused cell to keep its own',
    }).toEqual(['cell-2-1', 'cell-2-2', 'cell-2-3']);
    expect((await grid.selectionState()).highlight, 'the selection itself did not move').toEqual(selected.highlight);

    await grid.scrollBackByScript();

    await expect.poll(() => grid.selectionState()).toEqual(selected);
    await expect(grid.cell(2, 1)).toHaveClass(/current/);
    await expect(grid.cell(4, 3)).toHaveClass(/area/);
  });

  test('a merged cell keeps its spans and its place through a hold', async() => {
    await grid.goto('merged');

    await grid.scrollByScript('scrollTop', 3);
    await expect.poll(() => grid.holdActive()).toBe(true);

    const held = await grid.snapshot();
    const mergedInHold = await grid.cellInfo(12, 1);

    expect(Object.keys(held.cells), 'the merged cell is in the viewport during the hold').toContain('cell-12-1');

    await grid.wheelToTop();
    await grid.wheelTo(held.scrollTop);
    await expect.poll(() => grid.holdActive()).toBe(false);

    const plain = await grid.snapshot();

    expect(movedBoxes(plain.cells, held.cells), 'the viewport is laid out as it is without a hold').toEqual([]);
    expect(movedBoxes(plain.rowHeaders, held.rowHeaders)).toEqual([]);

    const merged = await grid.cellInfo(12, 1);

    expect(merged, 'the merged cell is drawn whole').toMatchObject({ rowSpan: 3, colSpan: 2, text: 'r12c1' });
    expect(mergedInHold, 'the merged cell is the same during the hold').toEqual(merged);
    expect(held.scrollHeight).toBe(plain.scrollHeight);

    await grid.wheelToTop();
    await grid.scrollByScript('scrollTop', 30);
    await expect.poll(() => grid.holdActive()).toBe(true);
    await expect.poll(() => grid.cellInfo(12, 1), { message: 'the merged rows to be held, without cells' })
      .toBeNull();
    await grid.scrollBackByScript(held.scrollTop);

    await expect.poll(() => grid.cellInfo(12, 1), { message: 'the merged cell to be drawn again where it was' })
      .toEqual(merged);
    expect(await grid.holdActive(), 'the hold lasted through the walk back').toBe(true);
  });

  test('rows of their own heights keep them while held, and the viewport does not shift', async() => {
    await grid.goto('variable-heights');

    const start = await grid.snapshot();
    const startHeights = new Map(start.treeRows.map(row => [row.index, row.height]));

    await grid.scrollByScript('scrollTop', 8);
    await expect.poll(() => grid.holdActive()).toBe(true);

    const held = await grid.snapshot();
    const heldRows = held.treeRows.filter(row => row.held && startHeights.has(row.index));

    expect(heldRows.length, 'rows the grid drew at the start are held').toBeGreaterThan(3);
    expect(new Set(heldRows.map(row => row.height)).size, 'the held rows differ in height').toBeGreaterThan(1);
    expect(heldRows.slice(1).map(row => [row.index, row.height]), 'a held row keeps the height it had with cells')
      .toEqual(heldRows.slice(1).map(row => [row.index, startHeights.get(row.index)]));

    await grid.wheelToTop();
    await grid.wheelTo(held.scrollTop);
    await expect.poll(() => grid.holdActive()).toBe(false);

    const plain = await grid.snapshot();

    expect(Object.keys(plain.cells).length).toBeGreaterThan(0);
    expect(movedBoxes(plain.cells, held.cells), 'every cell of the viewport sits where it does without a hold')
      .toEqual([]);
    expect(movedBoxes(plain.rowHeaders, held.rowHeaders)).toEqual([]);
    expect(held.hits).toEqual(plain.hits);
    expect(held.scrollHeight).toBe(plain.scrollHeight);
  });

  test('an editor opened during a hold covers its cell', async() => {
    await grid.goto('row-headers');
    await grid.scrollByScript('scrollTop', 8);
    await expect.poll(() => grid.holdActive()).toBe(true);

    const { scrollTop } = await grid.snapshot();
    const row = (await grid.visibleRows()).first + 3;

    await grid.cell(row, 2).dblclick();
    await expect.poll(async() => (await grid.editorAndCell(row, 2)).opened).toBe(true);
    expect(await grid.holdActive(), 'opening the editor scrolled nothing, so the hold is still on').toBe(true);

    const held = await grid.editorAndCell(row, 2);

    await grid.page.keyboard.press('Escape');
    await grid.wheelToTop();
    await grid.wheelTo(scrollTop);
    await expect.poll(() => grid.holdActive()).toBe(false);
    await grid.cell(row, 2).dblclick();
    await expect.poll(async() => (await grid.editorAndCell(row, 2)).opened).toBe(true);

    const plain = await grid.editorAndCell(row, 2);

    expect(held.cell, 'the cell is where it is without a hold').toEqual(plain.cell);
    expect(held.editor, 'the editor is where it opens without a hold').toEqual(plain.editor);
    expect(Math.abs(held.editor[0] - held.cell[0]), 'the editor starts on its cell').toBeLessThanOrEqual(1);
    expect(Math.abs(held.editor[1] - held.cell[1])).toBeLessThanOrEqual(1);
  });
});
