import { type Page } from '@playwright/test';
import { test, expect, THEMES_TAG } from '../fixtures/test';
import { ListEditorGridPage } from '../fixtures/pages/ListEditorGridPage';
import { EditorPlacementPage } from '../fixtures/pages/EditorPlacementPage';

const CHOICES = ['yellow', 'red', 'orange', 'green', 'blue', 'gray', 'black',
  'white', 'purple', 'lime', 'olive', 'cyan'];

/**
 * A dropdown column over the choices, then a plain one.
 */
const COLUMNS = [{ editor: 'dropdown', source: CHOICES }, {}];

/**
 * Waits until the open editor sits on its cell, as one read polled whole: the editor follows the master
 * table at once and the clone that draws a frozen cell catches up a frame later.
 *
 * `top` is how far the editor starts above the cell: 0 for the first row of a table or an overlay, 1 for
 * the others, which draw an extra top border the editor covers. The inline-start side is read with the
 * 1px shift the editor takes on purpose already folded in, unless `rawLeft` asks for the plain offset.
 *
 * @param {EditorPlacementPage} grid The grid.
 * @param {number} row The visual row of the edited cell.
 * @param {number} col The visual column of the edited cell.
 * @param {0|1} top The expected top offset.
 * @param {boolean} [rawLeft] Compare the left offset without the shift.
 */
async function expectEditorOnCell(
  grid: EditorPlacementPage, row: number, col: number, top: 0 | 1, rawLeft = false
): Promise<void> {
  await expect.poll(async() => {
    const offset = await grid.editorOffsetFromCell(row, col);

    return { top: offset.top, left: rawLeft ? offset.left : offset.left - offset.inlineStartShift };
  }, { message: `the editor should sit on cell (${row}, ${col})` }).toEqual({ top, left: 0 });
}

/**
 * Commits the open editor with Enter, which moves the selection to the next row, and opens the editor
 * there with another Enter. Each press waits for what the previous one did, because a commit of a cell
 * with a validator ends a microtask or more after the key.
 *
 * @param {ListEditorGridPage} grid The grid.
 * @param {Page} page The Playwright page.
 * @param {number} row The row the selection moves to.
 */
async function openOnNextRow(grid: ListEditorGridPage, page: Page, row: number): Promise<void> {
  await page.keyboard.press('Enter');
  await expect.poll(() => grid.isEditorOpened()).toBe(false);
  await expect.poll(() => grid.highlightedCell()).toEqual([row, 0]);
  await page.keyboard.press('Enter');
  await expect.poll(() => grid.isEditorOpened()).toBe(true);
}

/**
 * Selects a cell and opens its editor, after the previous editor closed.
 *
 * @param {ListEditorGridPage} grid The grid.
 * @param {Page} page The Playwright page.
 * @param {number} row The visual row.
 * @param {number} col The visual column.
 */
async function reopenAt(grid: ListEditorGridPage, page: Page, row: number, col: number): Promise<void> {
  await grid.selectCell(row, col);
  await expect.poll(() => grid.isEditorOpened()).toBe(false);
  await expect.poll(() => grid.highlightedCell()).toEqual([row, col]);
  await page.keyboard.press('Enter');
  await expect.poll(() => grid.isEditorOpened()).toBe(true);
}

test.describe('dropdown editor: placement on the cell', { tag: THEMES_TAG }, () => {
  let grid: EditorPlacementPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new EditorPlacementPage(page, theme, bundle);
    await grid.goto();
  });

  test('opens on the first cell', async() => {
    await grid.buildGrid({ width: 300, height: 200, columns: [COLUMNS[0]] });
    await grid.openEditor(0, 0);

    await grid.combobox().expectOpen();
    await expectEditorOnCell(grid, 0, 0, 0, true);
  });

  test('opens on the first cell when every header is selected', async({ page }) => {
    await grid.buildGrid({ width: 300, height: 200, rowHeaders: true, colHeaders: true, columns: [COLUMNS[0]] });
    await grid.selectCell(0, 0);
    await grid.selectAll();
    await page.keyboard.press('F2');

    await grid.combobox().expectOpen();
    await expectEditorOnCell(grid, 0, 0, 0);
  });

  test('follows its cell from the top to the bottom through a top and a bottom overlay', async({ page }) => {
    await grid.buildGridFittingRows({
      data: Array.from({ length: 8 }, (_, row) => [`A${row + 1}`, `B${row + 1}`]),
      rowHeaders: true,
      colHeaders: true,
      fixedRowsTop: 3,
      fixedRowsBottom: 3,
      columns: COLUMNS,
    }, 7);
    await grid.openEditor(0, 0);
    await expectEditorOnCell(grid, 0, 0, 0);

    // Rows 1 to 4 draw an extra top border, which the first row of the bottom overlay (row 5) does not.
    const topOffsets: (0 | 1)[] = [1, 1, 1, 1, 0, 1, 1];

    for (const [index, top] of topOffsets.entries()) {
      const row = index + 1;

      await openOnNextRow(grid, page, row);
      await expectEditorOnCell(grid, row, 0, top);
    }
  });

  test('follows its cell from the left to the right through an inline-start overlay', async({ page }) => {
    await grid.buildGrid({
      data: Array.from({ length: 2 }, (_, row) => Array.from({ length: 5 }, (__, col) => `${row}-${col}`)),
      width: 300,
      rowHeaders: true,
      colHeaders: true,
      fixedColumnsStart: 3,
      editor: 'dropdown',
      source: CHOICES,
    }, { row: 0, col: 0 });
    await grid.openEditor(0, 0);
    await expectEditorOnCell(grid, 0, 0, 0);

    for (const col of [1, 2, 3, 4]) {
      await reopenAt(grid, page, 0, col);
      await expectEditorOnCell(grid, 0, col, 0);
    }
  });

  test('follows its cell through a top and a bottom overlay whose first rows are hidden', async({ page }) => {
    await grid.buildGrid({
      data: Array.from({ length: 8 }, (_, row) => [`A${row + 1}`, `B${row + 1}`]),
      rowHeaders: true,
      colHeaders: true,
      fixedRowsTop: 3,
      fixedRowsBottom: 3,
      hiddenRows: { indicators: true, rows: [0, 5] },
      columns: COLUMNS,
    }, { row: 1, col: 0 });
    await grid.openEditor(1, 0);
    await expectEditorOnCell(grid, 1, 0, 0);

    // The first drawn row of each overlay (1 and 6) has no extra top border; hidden rows 0 and 5 are skipped.
    const steps: [number, 0 | 1][] = [[2, 1], [3, 1], [4, 1], [6, 0], [7, 1]];

    for (const [row, top] of steps) {
      await openOnNextRow(grid, page, row);
      await expectEditorOnCell(grid, row, 0, top);
    }
  });

  test('follows its cell through an inline-start overlay whose first column is hidden', async({ page }) => {
    await grid.buildGrid({
      data: Array.from({ length: 2 }, (_, row) => Array.from({ length: 5 }, (__, col) => `${row}-${col}`)),
      width: 300,
      rowHeaders: true,
      colHeaders: true,
      fixedColumnsStart: 3,
      hiddenColumns: { indicators: true, columns: [0] },
      editor: 'dropdown',
      source: CHOICES,
    }, { row: 0, col: 1 });
    await grid.openEditor(0, 1);
    await expectEditorOnCell(grid, 0, 1, 0);

    for (const col of [2, 3, 4]) {
      await reopenAt(grid, page, 0, col);
      await expectEditorOnCell(grid, 0, col, 0);
    }
  });

  test('draws no native outline on its input', async() => {
    await grid.buildGrid({ editor: 'dropdown', source: CHOICES });
    await grid.openEditor(0, 0);

    const list = grid.combobox();

    await list.expectOpen();
    await expect(list.input).toBeFocused();
    await expect(list.input).toHaveCSS('outline-style', 'none');
  });
});

/**
 * How much narrower than the edited cell the list's options are: the editor's input has the cell's width,
 * and the list column is sized off it, less this much.
 */
const LIST_TRIM = 2;

/**
 * Waits until the list is as wide as the column it opens from: its options span the cell's width less
 * `LIST_TRIM`, and the box adds room for the scrollbar it draws, if any. A list wider than its column
 * fails here, which the fit of its options alone does not show. The read is polled whole: the list takes
 * its size a moment after it opens.
 *
 * @param {EditorPlacementPage} grid The grid.
 * @param {number} row The visual row of the edited cell.
 * @param {number} col The visual column of the edited cell.
 */
async function expectListAsWideAsItsColumn(grid: EditorPlacementPage, row: number, col: number): Promise<void> {
  const list = grid.combobox();

  await expect.poll(async() => {
    const [content, scrollbar, cell] = [
      await list.listContentWidth(),
      await list.listScrollbarWidth(),
      await grid.cellWidth(row, col),
    ];

    return content - scrollbar - cell;
  }, { message: 'the list options should be as wide as the cell less the list trim' }).toBe(-LIST_TRIM);
}

test.describe('dropdown editor: the size of the list', { tag: THEMES_TAG }, () => {
  let grid: EditorPlacementPage;

  test.beforeEach(async({ theme, bundle, page }) => {
    grid = new EditorPlacementPage(page, theme, bundle);
    await grid.goto();
  });

  test('a list of as many options as `visibleRows` shows them whole, with no scrollbar to make room for', async() => {
    await grid.buildGrid({
      colWidths: 120,
      columns: [{ editor: 'dropdown', source: CHOICES.slice(0, 5), visibleRows: 5 }],
    });
    await grid.openEditor(0, 0);

    const list = grid.combobox();

    await list.expectOpen();
    await expect.poll(() => list.listFit()).toEqual({
      wholeOptions: 5,
      slack: 0,
      scrollsVertically: false,
      scrollsHorizontally: false,
    });
    await expectListAsWideAsItsColumn(grid, 0, 0);
  });

  test('a longer list shows `visibleRows` options whole and scrolls vertically only', async() => {
    await grid.buildGrid({
      colWidths: 120,
      columns: [{ editor: 'dropdown', source: CHOICES, visibleRows: 3 }],
    });
    await grid.openEditor(0, 0);

    const list = grid.combobox();

    await list.expectOpen();
    await expect.poll(() => list.listFit()).toEqual({
      wholeOptions: 3,
      slack: 0,
      scrollsVertically: true,
      scrollsHorizontally: false,
    });
    await expectListAsWideAsItsColumn(grid, 0, 0);
  });

  test('a longer list keeps that size in a grid that scrolls as well', async() => {
    await grid.buildGrid({
      colWidths: 120,
      height: 100,
      columns: [{ editor: 'dropdown', source: CHOICES, visibleRows: 3 }],
    });
    await grid.openEditor(0, 0);

    const list = grid.combobox();

    await list.expectOpen();
    await expect.poll(() => list.listFit()).toEqual({
      wholeOptions: 3,
      slack: 0,
      scrollsVertically: true,
      scrollsHorizontally: false,
    });
    await expectListAsWideAsItsColumn(grid, 0, 0);
  });
});
