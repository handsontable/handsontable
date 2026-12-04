import { test, expect, THEMES_TAG, CROSS_BROWSER_TAG } from '../fixtures/test';
import { RowHoldPage, type RowHoldVariant } from '../fixtures/pages/RowHoldPage';

/**
 * The row of the focused cell is never given to another row.
 *
 * The browser focus is on a cell element, and a reader's cursor is on it with the focus. When the
 * viewport scrolls away, a virtualized grid reuses row elements for the rows that come into view; the
 * row that holds the focused cell is left out of that. It stays in the DOM with its cells, outside the
 * rendered rows and out of sight, so `document.activeElement` is the same element after any scroll, and
 * the row is drawn in its place again, in that element, when the viewport comes back.
 */

const LAYOUTS: { variant: RowHoldVariant; title: string; rowHeader: boolean }[] = [
  { variant: 'row-headers', title: 'with row headers', rowHeader: true },
  { variant: 'no-row-headers', title: 'without row headers', rowHeader: false },
  { variant: 'fixed-columns-start', title: 'with frozen columns', rowHeader: true },
];

test.describe('The row of the focused cell is kept', { tag: [THEMES_TAG, CROSS_BROWSER_TAG] }, () => {
  let grid: RowHoldPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new RowHoldPage(page, theme, bundle);
  });

  for (const { variant, title, rowHeader } of LAYOUTS) {
    test(`a wheel far away and back leaves the focus on the same cell element (${title})`, async() => {
      await grid.goto(variant);
      await grid.cell(2, 3).click();
      await expect(grid.cell(2, 3)).toBeFocused();
      await grid.markFocusedCell();

      const before = await grid.cellInfo(2, 3);

      await grid.wheel(3000);

      await expect.poll(() => grid.focusState(), {
        message: 'the focused cell to stay the same element in the same row, kept out of sight',
      }).toEqual({
        focused: 'cell-2-3',
        sameElement: true,
        sameRow: true,
        persisted: true,
        persistedRows: expect.any(Number),
        hittable: false,
        inViewport: false,
      });
      expect(await grid.holdActive(), 'a wheel starts no hold').toBe(false);

      await expect(grid.grid.getByRole('gridcell', { name: 'r2c3', exact: true }),
        'the kept cell is in the accessibility tree once').toHaveCount(1);
      await expect(grid.grid.getByRole('gridcell', { name: 'r2c0', exact: true })).toHaveCount(1);

      if (rowHeader) {
        await expect(grid.grid.getByRole('rowheader', { name: '3', exact: true }),
          'the kept row has one row header in the accessibility tree').toHaveCount(1);
      }

      const away = await grid.snapshot();

      expect(new Set(away.treeRows.map(row => row.index)).size, 'no row index is exposed by two rows')
        .toBe(away.treeRows.length);
      expect(away.treeRows.filter(row => row.index === 4).map(row => row.cells > 0),
        'the kept row is one row of the tree, with its cells').toEqual([true]);
      expect(Object.keys(away.cells).filter(id => id.startsWith('cell-2-')),
        'no cell of the kept row reaches into the viewport').toEqual([]);

      await grid.wheelToTop();

      await expect.poll(() => grid.focusState(), {
        message: 'the row to be drawn in its place again, in the same element, still focused',
      }).toEqual({
        focused: 'cell-2-3',
        sameElement: true,
        sameRow: true,
        persisted: false,
        persistedRows: 0,
        hittable: true,
        inViewport: true,
      });
      await expect.poll(() => grid.cellInfo(2, 3), { message: 'the cell to be back in its box' }).toEqual(before);
      await expect(grid.cell(2, 3)).toBeFocused();
    });
  }

  test('a key pressed while the focused row is out of sight still moves from that cell', async() => {
    await grid.goto('row-headers');
    await grid.cell(2, 3).click();
    await expect(grid.cell(2, 3)).toBeFocused();
    await grid.wheel(3000);
    await expect(grid.cell(2, 3)).toBeFocused();

    await grid.page.keyboard.press('ArrowDown');

    await expect(grid.cell(3, 3)).toBeFocused();
    await expect(grid.cell(3, 3)).toBeInViewport();
    await expect.poll(async() => (await grid.selectionState()).highlight).toEqual([3, 3]);
    await expect.poll(async() => (await grid.snapshot()).persistedRows, {
      message: 'the row the focus left to go back to the rendered rows',
    }).toBe(0);
  });

  test('the kept row is let go on the first draw of the rows after the focus moved to another cell', async() => {
    await grid.goto('row-headers');
    await grid.cell(2, 3).click();
    await grid.markFocusedCell();
    await grid.wheel(3000);
    await expect.poll(async() => (await grid.focusState()).persisted).toBe(true);

    const { first } = await grid.visibleRows();

    await grid.cell(first + 2, 1).click();
    await expect(grid.cell(first + 2, 1)).toBeFocused();
    await grid.callGrid('render');

    await expect.poll(async() => {
      const snapshot = await grid.snapshot();

      return {
        persistedRows: snapshot.persistedRows,
        rowTwoInTree: snapshot.treeRows.filter(row => row.index === 4).length,
      };
    }, { message: 'the row the focus left to leave the DOM' }).toEqual({ persistedRows: 0, rowTwoInTree: 0 });
  });

  test('a script scroll keeps the focused row in its place among the held rows, with its cells', async() => {
    await grid.goto('row-headers');
    await grid.cell(2, 3).click();
    await expect(grid.cell(2, 3)).toBeFocused();
    await grid.markFocusedCell();
    await grid.scrollByScript('scrollTop', 10);
    await expect.poll(() => grid.holdActive()).toBe(true);

    const snapshot = await grid.snapshot();
    const state = await grid.focusState();
    const held = snapshot.treeRows.filter(row => row.held);

    expect(state).toMatchObject({ focused: 'cell-2-3', sameElement: true, sameRow: true, inViewport: false });
    expect(held.map(row => row.index), 'the focused row is one of the held rows, in index order')
      .toEqual(held.map((_, position) => held[0].index + position));
    expect(held.filter(row => row.cells > 0).map(row => row.index), 'only the focused row keeps its cells')
      .toEqual([4]);
    await expect(grid.grid.getByRole('gridcell', { name: 'r2c3', exact: true })).toHaveCount(1);
  });
});
