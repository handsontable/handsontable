import { test, expect, THEMES_TAG, CROSS_BROWSER_TAG } from '../fixtures/test';
import { FocusedRowKeptPage, type FocusedRowKeptVariant } from '../fixtures/pages/FocusedRowKeptPage';

/**
 * The row of the focused cell is never given to another row.
 *
 * The browser focus is on a cell element, and a reader's cursor is on it with the focus. When the
 * viewport scrolls away, a virtualized grid reuses row elements for the rows that come into view; the
 * row that holds the focused cell is left out of that. It stays in the DOM with its cells, outside the
 * rendered rows and out of sight, so `document.activeElement` is the same element after any scroll, and
 * the row is drawn in its place again, in that element, when the viewport comes back.
 */

const LAYOUTS: { variant: FocusedRowKeptVariant; title: string; rowHeader: boolean }[] = [
  { variant: 'row-headers', title: 'with row headers', rowHeader: true },
  { variant: 'no-row-headers', title: 'without row headers', rowHeader: false },
  { variant: 'fixed-columns-start', title: 'with frozen columns', rowHeader: true },
];

test.describe('The row of the focused cell is kept', { tag: [THEMES_TAG, CROSS_BROWSER_TAG] }, () => {
  let grid: FocusedRowKeptPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new FocusedRowKeptPage(page, theme, bundle);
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
      expect(away.cellsInView.filter(id => id.startsWith('cell-2-')),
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
    await expect.poll(() => grid.highlight()).toEqual([3, 3]);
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

  for (const { variant, title } of LAYOUTS) {
    test(`every drawn cell maps to its own row while the focused row is kept out of sight (${title})`, async() => {
      await grid.goto(variant);
      await grid.cell(2, 3).click();
      await grid.markFocusedCell();
      await grid.wheel(3000);
      await expect.poll(async() => (await grid.focusState()).persisted).toBe(true);

      const coords = await grid.misplacedCoords();

      expect(coords.checked).toBeGreaterThan(0);
      expect(coords).toMatchObject({ rowHeaders: 0, cells: 0 });
    });
  }

  test('a row insert above the kept row leaves the focused cell with the row the grid gives it', async() => {
    await grid.goto('row-headers');
    await grid.cell(2, 3).click();
    await grid.markFocusedCell();
    await grid.wheel(3000);
    await expect.poll(async() => (await grid.focusState()).persisted).toBe(true);

    await grid.callGrid('alter', 'insert_row_above', 0, 3);

    await expect.poll(() => grid.highlight()).toEqual([5, 3]);
    await expect.poll(async() => {
      const focused = await grid.focusedCell();

      return {
        persisted: focused.persisted,
        ownRowIndex: focused.coordsRow !== null && focused.ariaRowIndex === focused.coordsRow + 2,
        ownText: focused.text === `r${focused.coordsRow! - 3}c3`,
      };
    }, { message: 'the focused cell to show the row its element stands for' })
      .toEqual({ persisted: false, ownRowIndex: true, ownText: true });
    expect(await grid.misplacedCoords()).toMatchObject({ rowHeaders: 0 });
  });

  const REMAPS: { title: string; shift: number | null; run: (page: FocusedRowKeptPage) => Promise<void> }[] = [
    { title: 'a row insert above it', shift: 3, run: page => page.callGrid('alter', 'insert_row_above', 0, 3) },
    { title: 'a row removal above it', shift: -1, run: page => page.callGrid('alter', 'remove_row', 0, 1) },
    { title: 'a settings update', shift: 0, run: page => page.callGrid('updateSettings', {}) },
    { title: 'a sort', shift: null, run: page => page.sort(0, 'desc') },
    {
      title: 'a data load',
      shift: 0,
      run: page => page.callGrid('loadData', Array.from({ length: 300 },
        (_, row) => Array.from({ length: 12 }, (__, column) => `r${row}c${column}`))),
    },
  ];
  const SIDES: { side: 'first' | 'last'; title: string }[] = [
    { side: 'first', title: 'before' },
    { side: 'last', title: 'after' },
  ];

  for (const { side, title: sideTitle } of SIDES) {
    for (const { title, shift, run } of REMAPS) {
      test(`${title} leaves the focus on the cell element of the row kept ${sideTitle} the rendered rows`, async() => {
        await grid.goto('row-headers');
        await grid.enableSorting();

        if (side === 'last') {
          await grid.wheelToBottom();
        }

        const { first } = await grid.visibleRows();
        const row = first + 2;

        await grid.cell(row, 1).click();
        await expect(grid.cell(row, 1)).toBeFocused();
        await grid.markFocusedCell();
        await grid.wheel(side === 'last' ? -5000 : 5000);
        await expect.poll(() => grid.keptRowPlace()).toBe(side);

        await run(grid);

        await expect.poll(() => grid.focusState(), {
          message: 'the focus to stay on the same cell element, in a rendered row',
        }).toMatchObject({ sameElement: true, sameRow: true, persisted: false, persistedRows: 0 });
        await expect.poll(async() => {
          const focused = await grid.focusedCell();

          return {
            ownRowIndex: focused.coordsRow !== null && focused.ariaRowIndex === focused.coordsRow + 2,
            ownText: focused.text === focused.gridValue,
          };
        }, { message: 'the focused cell to show the row its element stands for' })
          .toEqual({ ownRowIndex: true, ownText: true });
        expect(await grid.isListening()).toBe(true);
        expect(await grid.highlight()).toEqual(shift === null ? expect.any(Array) : [row + shift, 1]);
        expect(await grid.misplacedCoords()).toMatchObject({ rowHeaders: 0, cells: 0 });
      });
    }
  }

  for (const { side, title: sideTitle } of SIDES) {
    for (const height of [200, 480]) {
      test(`a viewport resized to ${height}px keeps the row kept ${sideTitle} the rendered rows`, async() => {
        await grid.goto('row-headers');

        if (side === 'last') {
          await grid.wheelToBottom();
        }

        const { first } = await grid.visibleRows();
        const row = first + 2;

        await grid.cell(row, 1).click();
        await grid.markFocusedCell();
        await grid.wheel(side === 'last' ? -5000 : 5000);
        await expect.poll(() => grid.keptRowPlace()).toBe(side);

        const rowsBefore = await grid.bodyRowsCount();

        await grid.resizeViewport(height);

        await expect.poll(() => grid.bodyRowsCount(), { message: 'the resize to change the rendered rows' })
          .not.toBe(rowsBefore);
        expect(await grid.focusState()).toMatchObject({
          focused: `cell-${row}-1`, sameElement: true, sameRow: true, persisted: true,
        });
        expect(await grid.keptRowPlace()).toBe(side);
        expect(await grid.focusedCell()).toMatchObject({ text: `r${row}c1`, ariaRowIndex: row + 2, coordsRow: row });
      });
    }
  }

  test('a settings update that leaves fewer rendered rows keeps the focus on the same cell element', async() => {
    await grid.goto('row-headers');
    await grid.wheel(3000);

    const { last } = await grid.visibleRows();

    await grid.cell(last, 1).click();
    await expect(grid.cell(last, 1)).toBeFocused();
    await grid.markFocusedCell();

    const rowsBefore = await grid.bodyRowsCount();

    await grid.callGrid('updateSettings', { height: 150 });

    await expect.poll(() => grid.bodyRowsCount(), { message: 'the update to leave fewer rendered rows' })
      .toBeLessThan(rowsBefore);
    expect(await grid.focusState()).toMatchObject({ sameElement: true, sameRow: true, persisted: false });

    const focused = await grid.focusedCell();

    expect(focused.coordsRow).not.toBeNull();
    expect(focused.ariaRowIndex).toBe(focused.coordsRow! + 2);
    expect(focused.text).toBe(focused.gridValue);
    expect(await grid.isListening()).toBe(true);
  });

  test('a script scroll keeps the focused row out of the rendered rows, with its cells', async() => {
    await grid.goto('row-headers');
    await grid.cell(2, 3).click();
    await expect(grid.cell(2, 3)).toBeFocused();
    await grid.markFocusedCell();
    await grid.scrollByScript(3000);

    await expect.poll(() => grid.focusState()).toMatchObject({
      focused: 'cell-2-3', sameElement: true, sameRow: true, persisted: true, inViewport: false,
    });

    const snapshot = await grid.snapshot();

    expect(snapshot.treeRows.filter(row => row.index === 4).map(row => row.cells > 0)).toEqual([true]);
    await expect(grid.grid.getByRole('gridcell', { name: 'r2c3', exact: true })).toHaveCount(1);
  });
});
