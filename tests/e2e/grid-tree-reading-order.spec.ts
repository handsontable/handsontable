import { test, expect } from '../fixtures/test';
import { FrozenEdgesPage, type FrozenEdges } from '../fixtures/pages/FrozenEdgesPage';

/**
 * The grid's row groups stand in the DOM in reading order: the column headers, the frozen top rows, the rows
 * between, the frozen bottom rows. The accessibility tree follows the DOM order, so the clones that draw the
 * headers and the frozen top rows stand before the master table. An `aria-owns` on the root cannot do this:
 * with one, WebKit exposes no rows at all (DEV-3652).
 */

// A grid row is a row of one table: the one that draws the columns between the frozen ones. That is the top
// clone for the head row and the frozen top rows, the master for the rows between, and the bottom clone for
// the frozen bottom rows. The row header clones and the corners take part of each row through `aria-owns`.
const HEAD = 'top head';
const TOP = 'top body';
const MIDDLE = 'master body';
const BOTTOM = 'bottom body';

// The row groups of each shape, in DOM order.
const EXPECTED: Record<FrozenEdges, string[]> = {
  none: [HEAD, MIDDLE],
  'top-start': [HEAD, TOP, MIDDLE],
  'bottom-end': [HEAD, MIDDLE, BOTTOM],
  all: [HEAD, TOP, MIDDLE, BOTTOM],
};

test.describe('the reading order of the grid\'s row groups', () => {
  let grid: FrozenEdgesPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new FrozenEdgesPage(page, theme, bundle);
  });

  for (const edges of Object.keys(EXPECTED) as FrozenEdges[]) {
    test(`the row groups stand headers first (frozen edges: ${edges})`, async() => {
      await grid.goto(edges);

      const groups = await grid.rowGroups();

      expect(groups.map(item => item.name)).toEqual(EXPECTED[edges]);
      // Every row group holds rows.
      expect(groups.filter(item => item.rows === 0)).toEqual([]);
      // Nothing reorders the tree from outside.
      expect(await grid.rootOwns()).toBeNull();

      const tree = await grid.accessibilityTree();

      expect(tree.emptyRows).toBe(0);
      // What a screen reader gets: the column headers before any data row. A data row holds grid cells and
      // no column header; the corner clone's own head row, the corner cell alone, is no data row.
      const firstHeaderRow = tree.rows.findIndex(row => row.includes('columnheader'));
      const firstDataRow = tree.rows.findIndex(
        row => !row.includes('columnheader') && row.filter(role => role === 'gridcell').length > 1
      );

      expect(firstHeaderRow).toBeGreaterThan(-1);
      expect(firstDataRow).toBeGreaterThan(firstHeaderRow);
      expect(tree.findings).not.toContain('headers-after-data');
    });
  }

  test('a grid without headers has its body row groups only', async() => {
    await grid.goto('top-start', 'off');

    const groups = await grid.rowGroups();

    expect(groups.map(item => item.name)).toEqual([TOP, MIDDLE]);
    expect(groups.filter(item => item.rows === 0)).toEqual([]);
  });

  test('the order holds when the rows and the frozen rows change', async() => {
    await grid.goto('none');

    await expect.poll(async() => (await grid.rowGroups()).map(item => item.name)).toEqual(EXPECTED.none);

    await grid.updateSettings({ fixedRowsTop: 1 });

    await expect.poll(async() => (await grid.rowGroups()).map(item => item.name)).toEqual([HEAD, TOP, MIDDLE]);

    await grid.loadData([]);

    // No rows, and no columns either: only the head row group is left, and with no column between the frozen
    // ones the start corner, which draws the row header corner, leads it.
    await expect.poll(async() => (await grid.rowGroups()).map(item => item.name))
      .toEqual(['top_inline_start_corner head']);

    await grid.updateSettings({ colHeaders: false, rowHeaders: false });

    // No row group at all.
    await expect.poll(() => grid.rowGroups()).toEqual([]);
  });

  test('a side clone that is turned off is no row group', async() => {
    await grid.goto('all');
    await grid.updateSettings({ rowHeaders: false, fixedColumnsStart: 0, fixedColumnsEnd: 0 });

    // The start and end clones keep their rows, now without cells: the top clone, the master and the bottom
    // clone lead, as they do with the side clones on.
    await expect.poll(async() => (await grid.rowGroups()).map(item => item.name))
      .toEqual([HEAD, TOP, MIDDLE, BOTTOM]);

    const tree = await grid.accessibilityTree();

    expect(tree.emptyRows).toBe(0);
    expect(tree.findings).not.toContain('headers-after-data');
  });

  test('a grid that writes no accessibility attributes has no row groups', async() => {
    await grid.goto('all', 'on', 'off');

    expect(await grid.rowGroups()).toEqual([]);
    // The control: the same shape with the attributes on has them.
    await grid.goto('all');
    expect((await grid.rowGroups()).map(item => item.name)).toEqual(EXPECTED.all);
  });
});
