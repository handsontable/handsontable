import { test, expect } from '../fixtures/test';
import { AriaRowCountPage } from '../fixtures/pages/AriaRowCountPage';

/**
 * The grid's `treegrid` element states how many rows the grid has (`aria-rowcount`): the column header rows plus the data
 * rows the grid can show, which is the index space the rows' `aria-rowindex` counts in. A screen reader
 * reads "row N of M" from the two, so the last row's index equals the count, and a row that is hidden,
 * trimmed, filtered out or collapsed is in neither.
 */
test.describe('the row count the grid states', () => {
  let grid: AriaRowCountPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new AriaRowCountPage(page, theme, bundle);
    await grid.goto();
  });

  test('a plain grid counts its data rows', async() => {
    await grid.configure({ colHeaders: false, rowHeaders: false }, 6);

    await grid.expectWholeGrid(6);
  });

  test('a column header row is counted, and row headers are not', async() => {
    await grid.configure({ colHeaders: true, rowHeaders: true }, 6);

    await grid.expectWholeGrid(7);
  });

  test('every row of nested headers is counted', async() => {
    await grid.configure({
      nestedHeaders: [[{ label: 'Group 1', colspan: 2 }, { label: 'Group 2', colspan: 2 }], ['a', 'b', 'c', 'd']],
    }, 6);

    await grid.expectWholeGrid(8);
  });

  test('hidden rows are left out until they are shown', async() => {
    await grid.configure({ hiddenRows: { rows: [1, 4] } }, 6);
    await grid.expectWholeGrid(5);

    await grid.call('hiddenRows', 'showRows', [1, 4]);
    await grid.expectWholeGrid(7);
  });

  test('trimmed rows are left out until they are untrimmed', async() => {
    await grid.configure({ trimRows: [0, 5] }, 6);
    await grid.expectWholeGrid(5);

    await grid.call('trimRows', 'untrimAll');
    await grid.expectWholeGrid(7);
  });

  test('filtered-out rows are left out until the filter is cleared', async() => {
    await grid.configure({ filters: true }, 6);
    await grid.call('filters', 'addCondition', 0, 'by_value', [['A1', 'A2']]);
    await grid.call('filters', 'filter');
    await grid.expectWholeGrid(3);

    await grid.call('filters', 'clearConditions');
    await grid.call('filters', 'filter');
    await grid.expectWholeGrid(7);
  });

  test('the children of a collapsed parent are left out until it is expanded', async() => {
    await grid.configure({
      data: [
        { name: 'parent 1', __children: [{ name: 'child 1' }, { name: 'child 2' }] },
        { name: 'parent 2', __children: [{ name: 'child 3' }] },
      ],
      nestedRows: true,
    });
    await grid.expectWholeGrid(6);

    await grid.setCollapsed(0, true);
    await grid.expectWholeGrid(4);

    await grid.setCollapsed(0, false);
    await grid.expectWholeGrid(6);
  });

  test('inserted and removed rows change the count', async() => {
    await grid.configure({}, 6);

    await grid.call(null, 'alter', 'insert_row_below', 5, 2);
    await grid.expectWholeGrid(9);

    await grid.call(null, 'alter', 'remove_row', 0, 4);
    await grid.expectWholeGrid(5);
  });

  test('the rows of the bottom frozen band are counted once and keep the last indexes', async() => {
    await grid.configure({ fixedRowsBottom: 2, height: 200 }, 1000);

    await expect.poll(async() => (await grid.state()).rowCount).toBe(1001);

    const { rowIndexes } = await grid.state();

    expect(rowIndexes.filter(index => index >= 1000)).toEqual([1000, 1001]);
    expect(new Set(rowIndexes).size).toBe(rowIndexes.length);
    expect(rowIndexes[0]).toBe(1);
  });

  test('a large grid scrolled to its end ends at the count', async() => {
    await grid.configure({ height: 200 }, 1000);
    await expect.poll(async() => (await grid.state()).rowCount).toBe(1001);

    await grid.scrollToRow(999);

    await expect.poll(async() => Math.max(...(await grid.state()).rowIndexes)).toBe(1001);

    const { rowCount, rowIndexes } = await grid.state();

    expect(rowCount).toBe(1001);
    expect(rowIndexes[0]).toBe(1);
    expect(rowIndexes.length).toBeLessThan(100);
    expect(rowIndexes).toEqual([...new Set(rowIndexes)].sort((a, b) => a - b));
  });

  test('a row hold keeps the count, and the rows it keeps without cells keep their indexes', async() => {
    await grid.configure({ height: 200 }, 1000);
    await expect.poll(async() => (await grid.state()).rowCount).toBe(1001);

    const before = await grid.state();

    await expect(async() => {
      await grid.scrollRowsWithoutInput(60);
      expect((await grid.state()).heldRowIndexes.length).toBeGreaterThan(0);
    }).toPass();

    const held = await grid.state();

    expect(held.rowCount).toBe(1001);
    expect(held.rowIndexes).toEqual([...new Set(held.rowIndexes)].sort((a, b) => a - b));
    expect(held.rowIndexes.slice(0, before.rowIndexes.length)).toEqual(before.rowIndexes);
    expect(held.heldRowIndexes[0]).toBe(2);
    expect(Math.max(...held.rowIndexes)).toBeLessThanOrEqual(1001);
  });
});
