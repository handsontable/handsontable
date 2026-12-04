import { test, expect, THEMES_TAG } from '../fixtures/test';
import { DropdownMenuPositionPage, type SelectedRange } from '../fixtures/pages/DropdownMenuPositionPage';

/**
 * Shift+Alt+ArrowDown (Shift+Option+ArrowDown on macOS) opens the column menu of the focused
 * column, from a cell or from the column header. The menu hangs from the icon of that header's menu
 * button, or ends on it when there is no room on the right; it selects the column and highlights its
 * first item. The positions are measured, so the spec runs on every theme.
 */

/**
 * A grid of `rows` by `cols` cells holding their spreadsheet names (`A1`, `B1`, ...).
 *
 * @param {number} rows The row count.
 * @param {number} cols The column count.
 * @returns {string[][]} The data.
 */
function spreadsheetData(rows: number, cols: number): string[][] {
  return Array.from({ length: rows }, (_, row) => Array.from({ length: cols }, (__, col) => `${String.fromCharCode(65 + col)}${row + 1}`));
}

/**
 * One selection layer from its focused cell and its two corners.
 *
 * @param {number[]} highlight The focused cell.
 * @param {number[]} from The start corner.
 * @param {number[]} to The end corner.
 * @returns {SelectedRange} The layer.
 */
function layer(highlight: [number, number], from: [number, number], to: [number, number]): SelectedRange {
  return { highlight, from, to };
}

const GRID = {
  data: spreadsheetData(3, 8),
  colHeaders: true,
  rowHeaders: true,
  dropdownMenu: true,
};

/**
 * Selections the menu opens from, with the column whose menu opens and the selection it leaves.
 */
const OPENERS: { title: string, navigableHeaders: boolean, ranges: number[][], col: number, selected: SelectedRange }[] = [
  {
    title: 'from a cell',
    navigableHeaders: false,
    ranges: [[1, 1, 1, 1]],
    col: 1,
    selected: layer([0, 1], [-1, 1], [2, 1]),
  },
  {
    title: 'from a range, on its focused column',
    navigableHeaders: false,
    ranges: [[2, 4, 0, 0]],
    col: 4,
    selected: layer([0, 4], [-1, 4], [2, 4]),
  },
  {
    title: 'from non-contiguous ranges, on the last focused column',
    navigableHeaders: false,
    ranges: [[2, 4, 0, 0], [2, 3, 2, 2]],
    col: 3,
    selected: layer([0, 3], [-1, 3], [2, 3]),
  },
  {
    title: 'from a cell, with navigable headers',
    navigableHeaders: true,
    ranges: [[1, 1, 1, 1]],
    col: 1,
    selected: layer([-1, 1], [-1, 1], [2, 1]),
  },
  {
    title: 'from a range, with navigable headers',
    navigableHeaders: true,
    ranges: [[2, 4, 0, 0]],
    col: 4,
    selected: layer([-1, 4], [-1, 4], [2, 4]),
  },
  {
    title: 'from non-contiguous ranges, with navigable headers',
    navigableHeaders: true,
    ranges: [[2, 4, 0, 0], [2, 3, 2, 2]],
    col: 3,
    selected: layer([-1, 3], [-1, 3], [2, 3]),
  },
];

test.describe('column menu: Shift+Alt+ArrowDown', { tag: THEMES_TAG }, () => {
  let grid: DropdownMenuPositionPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new DropdownMenuPositionPage(page, theme, bundle);
    await grid.goto();
  });

  test('throws no error on a selection in hidden columns', async({ page }) => {
    const errors: string[] = [];

    page.on('pageerror', error => errors.push(error.message));

    await grid.buildGrid({ data: spreadsheetData(5, 5), colHeaders: true, dropdownMenu: true });
    await grid.hideColumnsWithIndexMap([0, 1, 2]);
    await grid.selectCells(1, 1);

    expect(await grid.selectedRanges()).toEqual([layer([1, 1], [1, 1], [1, 1])]);

    await page.keyboard.press('Shift+Alt+ArrowDown');

    await expect(grid.columnMenu().root).toBeHidden();

    await grid.selectCells(1, 3);
    await page.keyboard.press('Shift+Alt+ArrowDown');

    await grid.columnMenu().expectOpen();
    expect(errors).toEqual([]);
  });

  test('opens the menu after an updateSettings() call turns the plugin on', async({ page }) => {
    await grid.buildGrid({ ...GRID, dropdownMenu: false });
    await grid.selectCells(1, 1);
    await grid.updateSettings({ dropdownMenu: true });
    await page.keyboard.press('Shift+Alt+ArrowDown');

    await grid.columnMenu().expectOpen();
  });

  test('moves the focus to the first item and highlights it', async() => {
    await grid.buildGrid(GRID);

    const menu = await grid.openColumnMenuWithKeyboard(1, 1);
    const [firstLabel] = await menu.itemLabels();

    await expect(menu.item(firstLabel)).toBeFocused();
    await expect.poll(() => menu.highlightedItem()).toBe(firstLabel);
  });

  for (const { title, navigableHeaders, ranges, col, selected } of OPENERS) {
    test(`opens the menu below the header button ${title}`, async({ page }) => {
      await grid.buildGrid({ ...GRID, navigableHeaders });
      await grid.selectRanges(ranges);
      await page.keyboard.press('Shift+Alt+ArrowDown');

      await grid.columnMenu().expectOpen();
      await grid.expectMenuBelowIcon(col);
      expect(await grid.selectedRanges()).toEqual([selected]);
    });
  }

  test('opens the menu of the focused cell of the second selection layer', async({ page }) => {
    await grid.buildGrid({ ...GRID, data: spreadsheetData(5, 8), navigableHeaders: false });
    await grid.selectRanges([
      [0, 0, 2, 2],
      [2, 1, 2, 3],
      [1, 4, 3, 4],
    ]);
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Shift+Alt+ArrowDown');

    await grid.columnMenu().expectOpen();
    await grid.expectMenuBelowIcon(2);
    expect(await grid.selectedRanges()).toEqual([layer([0, 2], [-1, 2], [4, 2])]);
  });

  test('opens the menu toward the left when there is no room on the right', async({ page }) => {
    const cols = await grid.columnsThatFitTheViewport();
    const lastColumn = cols - 1;

    await grid.buildGrid({ ...GRID, data: spreadsheetData(4, cols), colWidths: 50, navigableHeaders: true });
    await grid.selectCells(-1, lastColumn);
    await page.keyboard.press('Shift+Alt+ArrowDown');

    await grid.columnMenu().expectOpen();
    await grid.expectMenuFlippedToIcon(lastColumn);
    expect(await grid.selectedRanges()).toEqual([layer([-1, lastColumn], [-1, lastColumn], [3, lastColumn])]);
  });

  test('opens the menu of the focused column of a column range', async({ page }) => {
    await grid.buildGrid({ ...GRID, navigableHeaders: true });
    await grid.selectColumns(1, 4, -1);
    await page.keyboard.press('Shift+Alt+ArrowDown');

    await grid.columnMenu().expectOpen();
    await grid.expectMenuBelowIcon(1);
    expect(await grid.selectedRanges()).toEqual([layer([-1, 1], [-1, 1], [2, 1])]);
  });

  test('opens the menu from the lowest column header only', async({ page }) => {
    await grid.buildGridWith(async(settings) => {
      type Renderer = (renderedColumn: number, th: HTMLTableCellElement) => void;
      type HotLike = {
        columnIndexMapper: { getVisualFromRenderableIndex(index: number): number };
        view: { appendColHeader(visualColumn: number, th: HTMLTableCellElement): void };
      };

      await (window as unknown as { buildGrid(s: unknown): Promise<void> }).buildGrid({
        ...settings,
        afterGetColumnHeaderRenderers(this: HotLike, renderers: Renderer[]) {
          const columnHeader: Renderer = (renderedColumn, th) => {
            const visualColumn = renderedColumn >= 0
              ? this.columnIndexMapper.getVisualFromRenderableIndex(renderedColumn)
              : renderedColumn;

            this.view.appendColHeader(visualColumn, th);
          };

          renderers.push(columnHeader, columnHeader);
        },
      });
    }, { ...GRID, navigableHeaders: true });

    const menu = grid.columnMenu();

    for (const [row, col] of [[-1, -1], [1, -1], [-3, 1], [-2, 1]]) {
      await grid.selectCells(row, col);
      await page.keyboard.press('Shift+Alt+ArrowDown');

      await expect(menu.root).toBeHidden();
      expect(await grid.selectedRanges()).toEqual([layer([row, col], [row, col], [row, col])]);
    }

    await grid.selectCells(-1, 1);
    await page.keyboard.press('Shift+Alt+ArrowDown');

    await menu.expectOpen();
    expect(await grid.selectedRanges()).toEqual([layer([-1, 1], [-1, 1], [2, 1])]);
  });

  test('does not open the cell editor', async({ page }) => {
    await grid.buildGrid({ ...GRID, navigableHeaders: true });
    await grid.selectCells(-1, 1);
    await page.keyboard.press('Shift+Alt+ArrowDown');

    await grid.columnMenu().expectOpen();
    expect(await grid.hasActiveEditor()).toBe(false);
    expect(await grid.isEditorOpened()).toBe(false);

    await page.keyboard.press('Escape');
    await grid.columnMenu().expectClosed();
    await grid.selectCells(1, 1);
    await page.keyboard.press('Shift+Alt+ArrowDown');

    await grid.columnMenu().expectOpen();
    expect(await grid.isEditorOpened()).toBe(false);
  });

  test('opens the menu below a nested header spanning the focused column', async({ page }) => {
    await grid.buildGrid({
      ...GRID,
      navigableHeaders: true,
      nestedHeaders: [
        ['A', { label: 'B', colspan: 3 }, 'E', 'F', { label: 'G', colspan: 2 }, 'I', 'J'],
      ],
    });
    await grid.selectCells(1, 3);
    await page.keyboard.press('Shift+Alt+ArrowDown');

    await grid.columnMenu().expectOpen();
    await grid.expectMenuBelowIcon(1);
    expect(await grid.selectedRanges()).toEqual([layer([-1, 3], [-1, 1], [2, 3])]);
  });

  test('opens the menu below the visible cell of a header spanning two rows', async({ page }) => {
    await grid.buildGrid({
      ...GRID,
      data: spreadsheetData(3, 2),
      navigableHeaders: true,
      nestedHeaders: [
        [{ label: 'A', rowspan: 2 }, 'B'],
        ['B2'],
      ],
    });
    await grid.selectCells(1, 0);
    await page.keyboard.press('Shift+Alt+ArrowDown');

    await grid.columnMenu().expectOpen();
    expect(await grid.menuButtonCount(0)).toBe(1);
    await grid.expectMenuBelowIcon(0, { pinned: false });

    const { menu, header } = await grid.menuAnchorBoxes(0);

    expect(Math.abs(menu.top - header.bottom), JSON.stringify({ menu, header })).toBeLessThanOrEqual(2);
  });
});
