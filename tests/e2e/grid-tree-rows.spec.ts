import { test, expect } from '../fixtures/test';
import { FrozenEdgesPage, type FrozenEdges } from '../fixtures/pages/FrozenEdgesPage';

/**
 * The grid is one tree of rows for assistive technology (DEV-3652). The headers and the frozen panes are
 * drawn by overlay clones, separate tables over the master table, so a cell can be drawn up to four times
 * and a grid row is spread over up to three tables. Exactly one copy of each cell is exposed (the one the
 * user sees, which takes the focus), and each grid row is one row that holds its row header and every
 * cell, in column order.
 */

const EDGES: FrozenEdges[] = ['none', 'top-start', 'bottom-end', 'all'];
// An empty corner is a plain cell with no name: its text is the non-breaking space the header renderer leaves.
const CORNER = '\u00a0';
const COLUMNS = ['A', 'B', 'C', 'D', 'E'];
// The fixture's grid as a screen reader should meet it: the head row, then each row with its row header.
const FULL_GRID = [
  [CORNER, ...COLUMNS],
  ...[1, 2, 3, 4, 5, 6].map(row => [String(row), ...COLUMNS.map(column => `${column}${row}`)]),
];

test.describe('the grid as one tree of rows', () => {
  let grid: FrozenEdgesPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new FrozenEdgesPage(page, theme, bundle);
  });

  for (const edges of EDGES) {
    test(`reads as the grid it shows: every row whole, every cell once (frozen edges: ${edges})`, async() => {
      await grid.goto(edges);

      const tree = await grid.accessibilityTree();

      expect(tree.names).toEqual(FULL_GRID);
      expect(tree.rows[0]).toEqual(['gridcell', ...COLUMNS.map(() => 'columnheader')]);
      expect(tree.rows[1]).toEqual(['rowheader', ...COLUMNS.map(() => 'gridcell')]);
      expect(tree.emptyRows).toBe(0);
      expect(tree.orphanCells).toBe(0);
      expect(tree.findings).toEqual([]);
    });
  }

  for (const [layout, settings] of [
    ['row headers', {}],
    ['row headers and frozen start columns', { fixedColumnsStart: 2 }],
  ] as const) {
    test(`a focused cell between the frozen columns is a child of its grid row (${layout})`, async() => {
      await grid.goto('none');
      await grid.updateSettings(settings);
      await grid.selectCell(2, 3);

      await expect.poll(() => grid.focused()).toEqual({ text: 'D3', hidden: false });
      expect(await grid.focusedTable()).toBe('ht_master');
      expect(await grid.focusedCellRow())
        .toEqual({ parentRole: 'row', sectionRole: 'rowgroup', ownerRole: 'row', ownerIsParent: true });

      const tree = await grid.accessibilityTree();

      expect(tree.names).toEqual(FULL_GRID);
      expect(tree.names.length + tree.emptyRows).toBe(1 + 6);
    });
  }

  test('a focused frozen start cell belongs to the grid row of the master through aria-owns', async() => {
    await grid.goto('none');
    await grid.updateSettings({ fixedColumnsStart: 2 });
    await grid.selectCell(2, 0);

    await expect.poll(() => grid.focused()).toEqual({ text: 'A3', hidden: false });
    expect(await grid.focusedTable()).toBe('ht_clone_inline_start');
    expect(await grid.focusedCellRow())
      .toEqual({ parentRole: 'presentation', sectionRole: null, ownerRole: 'row', ownerIsParent: false });
  });

  // The columns each preset freezes: a frozen column's cell is drawn by an inline overlay and taken into the
  // grid row through `aria-owns`.
  const FROZEN_COLUMNS: Record<FrozenEdges, string[]> = {
    none: [],
    'top-start': ['A'],
    'bottom-end': ['E'],
    all: ['A', 'E'],
  };

  // The column header each exposed cell points at, when every cell keeps the reference, or only a frozen one.
  const expectedReferences = (frozenOnly: string[] | null) => Object.fromEntries(
    FULL_GRID.slice(1).flatMap(row => row.slice(1)).map(cell => [
      cell,
      frozenOnly === null || frozenOnly.includes(cell[0]) ? cell[0] : null,
    ]),
  );

  for (const edges of EDGES) {
    test(`every cell points at its column header outside Windows (frozen edges: ${edges})`, async() => {
      await grid.goto(edges);

      // VoiceOver reads a cell's column header from the reference only, so every cell keeps it.
      expect(await grid.columnHeaderReferences()).toEqual(expectedReferences(null));
    });

    test(`on Windows only a cell another table's row takes points at its column header (frozen edges: ${edges})`,
      async() => {
        await grid.emulateWindows();
        await grid.goto(edges);

        // NVDA reads the header of a cell of the grid row's own table from the table, and the reference made it
        // read the header twice. Firefox ignores `aria-owns` on a row, so a taken cell keeps the reference.
        expect(await grid.columnHeaderReferences()).toEqual(expectedReferences(FROZEN_COLUMNS[edges]));
      });
  }

  test('a grid without headers reads as its rows of cells', async() => {
    await grid.goto('all', 'off');

    const tree = await grid.accessibilityTree();

    expect(tree.names).toEqual(FULL_GRID.slice(1).map(row => row.slice(1)));
    expect(tree.emptyRows).toBe(0);
    expect(tree.orphanCells).toBe(0);
    expect(tree.findings).toEqual([]);
  });

  test('stays one tree when the frozen edges and the headers change', async() => {
    await grid.goto('none');
    await grid.updateSettings({ fixedColumnsStart: 2, fixedRowsBottom: 2 });

    await expect.poll(async() => (await grid.accessibilityTree()).names).toEqual(FULL_GRID);

    await grid.updateSettings({ fixedColumnsStart: 0, fixedRowsBottom: 0, fixedRowsTop: 1, fixedColumnsEnd: 2 });

    await expect.poll(async() => (await grid.accessibilityTree()).names).toEqual(FULL_GRID);

    // The row headers go: the master's rows lead, and take the frozen end columns.
    await grid.updateSettings({ rowHeaders: false });

    await expect.poll(async() => (await grid.accessibilityTree()).names).toEqual(FULL_GRID.map(row => row.slice(1)));

    const tree = await grid.accessibilityTree();

    expect(tree.emptyRows).toBe(0);
    expect(tree.orphanCells).toBe(0);
    expect(tree.findings).toEqual([]);
  });

  test('a cell that keeps its content still changes its owner (renderMode: onChange)', async() => {
    await grid.goto('bottom-end');
    await grid.updateSettings({ renderMode: 'onChange' });
    // Rows 5 and 6 are frozen at the bottom now; row 6 was the only one before the change of the count.
    await grid.updateSettings({ fixedRowsBottom: 2 });

    await expect.poll(async() => (await grid.accessibilityTree()).names).toEqual(FULL_GRID);

    await grid.updateSettings({ fixedRowsBottom: 0, fixedColumnsStart: 2 });

    await expect.poll(async() => (await grid.accessibilityTree()).names).toEqual(FULL_GRID);

    const tree = await grid.accessibilityTree();

    expect(tree.emptyRows).toBe(0);
    expect(tree.orphanCells).toBe(0);
    expect(tree.findings).toEqual([]);
  });

  test('a scrolled grid reads the rendered rows whole, in order, with the frozen cells', async() => {
    await grid.goto('all');
    await grid.makeScrollableAndScrollTo(200, 30, { row: 120, col: 18 });

    // The scroll ends when the master renders the cell; the frozen clones follow a frame later.
    await expect(async() => {
      const tree = await grid.accessibilityTree();
      const [head, ...body] = tree.names;

      expect(tree.emptyRows).toBe(0);
      expect(tree.orphanCells).toBe(0);
      expect(tree.findings).toEqual([]);
      // The head row: the corner, the frozen first column, the rendered columns, the frozen last column.
      expect(head[0]).toBe(CORNER);
      expect(head[1]).toBe('A');
      expect(head.at(-1)).toBe('AD');
      // Every row is as long as the head row and holds its own row's cells under the head row's columns.
      expect(body.length).toBeGreaterThan(3);
      for (const row of body) {
        expect(row).toEqual([row[0], ...head.slice(1).map(column => `${column}${row[0]}`)]);
      }
      // The frozen top row first, the frozen bottom row last, the scrolled rows between in order.
      expect(body[0][0]).toBe('1');
      expect(body.at(-1)![0]).toBe('200');
      expect(body.map(row => Number(row[0]))).toEqual([...body.map(row => Number(row[0]))].sort((a, b) => a - b));
      expect(body.map(row => row[0])).toContain('121');
    }).toPass();
  });

  test('a merged block that crosses a freeze line is one cell, in the row it starts in', async() => {
    await grid.goto('all');
    await grid.updateSettings({
      mergeCells: [{ row: 0, col: 0, rowspan: 2, colspan: 2 }, { row: 3, col: 3, rowspan: 3, colspan: 2 }],
    });

    await expect.poll(async() => (await grid.accessibilityTree()).names).toEqual([
      [CORNER, ...COLUMNS],
      ['1', 'A1', 'C1', 'D1', 'E1'],
      ['2', 'C2', 'D2', 'E2'],
      ['3', 'A3', 'B3', 'C3', 'D3', 'E3'],
      ['4', 'A4', 'B4', 'C4', 'D4'],
      ['5', 'A5', 'B5', 'C5'],
      ['6', 'A6', 'B6', 'C6'],
    ]);

    const tree = await grid.accessibilityTree();

    expect(tree.emptyRows).toBe(0);
    expect(tree.orphanCells).toBe(0);
    // The names say which cells a row holds, not where they sit. The block over A1:B2 starts in the frozen top
    // row and ends below it, so C2 sits in column 4 (after the row header and the two columns the block spans
    // from row 1); the block over D4:E6 crosses the frozen bottom row and the frozen end column.
    expect(await grid.misplacedCells()).toEqual([]);
  });

  test('a nested header that crosses the frozen end columns is one header', async({ page }) => {
    await grid.goto('none');
    // Columns G and H are frozen at the end, and the header `NH3` spans F to H: the top table draws it from
    // column F, and the end corner draws its last two columns as a header of its own.
    await page.evaluate(() => {
      const scope = window as unknown as {
        hot: { updateSettings(settings: object): void },
        Handsontable: { helper: { createSpreadsheetData(rows: number, columns: number): unknown[][] } },
      };

      scope.hot.updateSettings({
        data: scope.Handsontable.helper.createSpreadsheetData(3, 8),
        nestedHeaders: [
          ['NH0', 'NH1', 'NH2', 'NH2b', 'NH2c', { label: 'NH3', colspan: 3 }],
          ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'],
        ],
        fixedColumnsEnd: 2,
      });
    });

    await expect.poll(async() => (await grid.accessibilityTree()).names.slice(0, 2)).toEqual([
      [CORNER, 'NH0', 'NH1', 'NH2', 'NH2b', 'NH2c', 'NH3'],
      [CORNER, 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'],
    ]);

    const tree = await grid.accessibilityTree();

    expect(tree.emptyRows).toBe(0);
    expect(tree.orphanCells).toBe(0);
    expect(tree.names[2]).toEqual(['1', 'A1', 'B1', 'C1', 'D1', 'E1', 'F1', 'G1', 'H1']);
  });

  test('a nested header that crosses both freeze lines is one header, over all of its columns', async({ page }) => {
    await grid.goto('none');
    // Columns A and B are frozen at the start, G and H at the end. `ALL` spans every column, so each of the
    // three top tables draws a part of it, and the start corner draws its part over A and B only. `MID`
    // spans B to G: the start corner and the end corner each draw one column of it, a part with no colspan.
    await page.evaluate(() => {
      const scope = window as unknown as {
        hot: { updateSettings(settings: object): void },
        Handsontable: { helper: { createSpreadsheetData(rows: number, columns: number): unknown[][] } },
      };

      scope.hot.updateSettings({
        data: scope.Handsontable.helper.createSpreadsheetData(3, 8),
        nestedHeaders: [
          [{ label: 'ALL', colspan: 8 }],
          ['NH0', { label: 'MID', colspan: 6 }, 'NH7'],
          ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'],
        ],
        fixedColumnsStart: 2,
        fixedColumnsEnd: 2,
      });
    });

    await expect.poll(async() => (await grid.accessibilityTree()).names.slice(0, 3)).toEqual([
      [CORNER, 'ALL'],
      [CORNER, 'NH0', 'MID', 'NH7'],
      [CORNER, 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'],
    ]);

    const tree = await grid.accessibilityTree();

    expect(tree.emptyRows).toBe(0);
    expect(tree.orphanCells).toBe(0);
    expect(tree.names[3]).toEqual(['1', 'A1', 'B1', 'C1', 'D1', 'E1', 'F1', 'G1', 'H1']);
    // Each header covers its own columns, so `NH7` heads column H and not column D.
    expect(await grid.misplacedCells()).toEqual([]);
  });

  test('the focus on a nested header that crosses a freeze line lands on the copy the tree exposes', async({ page }) => {
    await grid.goto('none');
    await page.evaluate(() => {
      const scope = window as unknown as {
        hot: { updateSettings(settings: object): void, selectCell(row: number, col: number): void },
        Handsontable: { helper: { createSpreadsheetData(rows: number, columns: number): unknown[][] } },
      };

      scope.hot.updateSettings({
        data: scope.Handsontable.helper.createSpreadsheetData(3, 8),
        nestedHeaders: [
          ['NH0', { label: 'MID', colspan: 6 }, 'NH7'],
          ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'],
        ],
        navigableHeaders: true,
        fixedColumnsStart: 2,
        fixedColumnsEnd: 2,
      });
      scope.hot.selectCell(-2, 1);
    });

    await expect.poll(() => grid.focused()).toEqual({ text: 'MID', hidden: false });
  });

  test('the keyboard never puts the focus on a hidden copy of a cell', async({ page }) => {
    await grid.goto('all');
    await grid.selectCell(0, 0);

    const visited: string[] = [];

    // Along the top row across both freeze lines, down the last column across both, and back.
    for (const key of [
      'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight',
      'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown',
      'ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowUp',
    ]) {
      await page.keyboard.press(key);

      const focused = await grid.focused();

      expect(focused.hidden, `after ${key} the focus is on ${focused.text}`).toBe(false);
      visited.push(focused.text);
    }

    expect(visited).toEqual(['B1', 'C1', 'D1', 'E1', 'E2', 'E3', 'E4', 'E5', 'E6', 'D6', 'C6', 'B6', 'A6', 'A5']);
  });

  test('a focused cell that another table takes over moves the focus to its exposed copy', async() => {
    await grid.goto('none');
    await grid.selectCell(1, 1);

    await expect.poll(() => grid.focused()).toEqual({ text: 'B2', hidden: false });

    // Row 2 becomes a frozen row: the top clone owns it, and the master's copy that holds the focus is hidden.
    await grid.updateSettings({ fixedRowsTop: 2 });

    await expect.poll(() => grid.focused()).toEqual({ text: 'B2', hidden: false });
    expect(await grid.focusedTable()).toBe('ht_clone_top');
  });

  test('a focused cell with no selection does not keep the focus once another table takes it over', async({ page }) => {
    await grid.goto('none');
    await grid.selectCell(1, 1);

    await expect.poll(() => grid.focused()).toEqual({ text: 'B2', hidden: false });

    // The selection goes and the cell keeps the browser focus: no selection names a copy to move to.
    await page.evaluate(() => (window as unknown as { hot: { deselectCell(): void } }).hot.deselectCell());

    expect(await grid.focusedTag()).toBe('TD');

    await grid.updateSettings({ fixedRowsTop: 2 });

    await expect.poll(async() => (await grid.focused()).hidden).toBe(false);
    expect(await grid.focusedTable()).toBeNull();
  });

  test('a focused cell that its renderer hides keeps the focus on a render', async({ page }) => {
    await grid.goto('none');
    // The renderer writes `aria-hidden` on B2 itself; the tree's pass did not hide it.
    await page.evaluate(() => {
      const hot = (window as unknown as { hot: {
        updateSettings(settings: object): void,
      } }).hot;

      hot.updateSettings({
        cells(row: number, col: number) {
          return row === 1 && col === 1 ? {
            renderer(_hot: unknown, TD: HTMLTableCellElement, _row: number, _col: number, _prop: unknown, value: unknown) {
              TD.textContent = String(value);
              TD.setAttribute('aria-hidden', 'true');
            },
          } : {};
        },
      });
    });
    await grid.selectCell(1, 1);

    await expect.poll(() => grid.focusedTag()).toBe('TD');

    await page.evaluate(() => (window as unknown as { hot: { deselectCell(): void } }).hot.deselectCell());
    await grid.updateSettings({ fixedColumnsEnd: 1 });

    expect(await grid.focusedTag()).toBe('TD');
    expect(await grid.focusedTable()).toBe('ht_master');
  });

  test('a focus inside a cell that another table takes over moves to the exposed copy too', async({ page }) => {
    await grid.goto('none');
    // Each cell holds a button, and the grid focuses the button, not the cell (`modifyFocusedElement`).
    await page.evaluate(() => {
      const hot = (window as unknown as { hot: {
        updateSettings(settings: object): void,
        addHook(name: string, callback: (...args: never[]) => unknown): void,
      } }).hot;

      hot.updateSettings({
        renderer(_hot: unknown, TD: HTMLTableCellElement, _row: number, _col: number, _prop: unknown, value: unknown) {
          // The button is kept across renders: a new one on each render would drop the focus by itself.
          const button = TD.querySelector('button') ?? document.createElement('button');

          button.type = 'button';
          button.textContent = String(value);

          if (button.parentElement !== TD) {
            TD.replaceChildren(button);
          }
        },
      });
      hot.addHook('modifyFocusedElement', ((_row: number, _col: number, cell: HTMLElement | null) => (
        cell?.querySelector('button') ?? cell
      )) as never);
    });
    await grid.selectCell(1, 1);

    await expect.poll(() => grid.focused()).toEqual({ text: 'B2', hidden: false });
    expect(await grid.focusedTag()).toBe('BUTTON');

    // Row 2 becomes a frozen row: the master's cell that holds the focused button is hidden.
    await grid.updateSettings({ fixedRowsTop: 2 });

    await expect.poll(() => grid.focused()).toEqual({ text: 'B2', hidden: false });
    expect(await grid.focusedTag()).toBe('BUTTON');
    expect(await grid.focusedTable()).toBe('ht_clone_top');
  });
});
