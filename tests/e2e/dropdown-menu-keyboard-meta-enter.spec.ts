import { test, expect, THEMES_TAG } from '../fixtures/test';
import { DropdownMenuPositionPage } from '../fixtures/pages/DropdownMenuPositionPage';

/**
 * Ctrl+Enter (Cmd+Enter on macOS) on a column header opens the column menu, when the headers are
 * navigable. The menu hangs from the icon of the header's menu button, or ends on it when there is no
 * room on the right, and it selects the column. The case positions are measured, so the spec runs on
 * every theme.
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

const HEADER_GRID = {
  data: spreadsheetData(3, 8),
  colHeaders: true,
  rowHeaders: true,
  navigableHeaders: true,
  dropdownMenu: true,
};

test.describe('column menu: Ctrl/Cmd+Enter', { tag: THEMES_TAG }, () => {
  let grid: DropdownMenuPositionPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new DropdownMenuPositionPage(page, theme, bundle);
    await grid.goto();
  });

  test('throws no error on a selection in hidden columns', async({ page }) => {
    const errors: string[] = [];

    page.on('pageerror', error => errors.push(error.message));

    await grid.buildGrid({ data: spreadsheetData(5, 5), colHeaders: true, navigableHeaders: true, dropdownMenu: true });
    await grid.hideColumnsWithIndexMap([0, 1, 2]);
    await grid.selectCells(-1, 1);

    expect(await grid.selectedRanges()).toEqual([{ highlight: [-1, 1], from: [-1, 1], to: [-1, 1] }]);

    await page.keyboard.press('ControlOrMeta+Enter');

    await expect(grid.columnMenu().root).toBeHidden();

    await grid.selectCells(-1, 3);
    await page.keyboard.press('ControlOrMeta+Enter');

    await grid.columnMenu().expectOpen();
    expect(errors).toEqual([]);
  });

  test('does not open the menu when the headers are not navigable', async({ page }) => {
    await grid.buildGrid({ ...HEADER_GRID, navigableHeaders: false });
    await grid.selectCells(0, 1);
    await page.keyboard.press('ControlOrMeta+Enter');

    await expect(grid.columnMenu().root).toBeHidden();
    expect(await grid.selectedRanges()).toEqual([{ highlight: [0, 1], from: [0, 1], to: [0, 1] }]);

    await page.keyboard.press('Shift+Alt+ArrowDown');
    await grid.columnMenu().expectOpen();
  });

  test('opens the menu below the header button and selects the column', async({ page }) => {
    await grid.buildGrid(HEADER_GRID);
    await grid.selectCells(-1, 1);
    await page.keyboard.press('ControlOrMeta+Enter');

    await grid.columnMenu().expectOpen();
    await grid.expectMenuBelowIcon(1);
    expect(await grid.selectedRanges()).toEqual([{ highlight: [-1, 1], from: [-1, 1], to: [2, 1] }]);
  });

  test('opens the menu toward the left when there is no room on the right', async({ page }) => {
    const cols = await grid.columnsThatFitTheViewport();
    const lastColumn = cols - 1;

    await grid.buildGrid({ ...HEADER_GRID, data: spreadsheetData(4, cols), colWidths: 50 });
    await grid.selectCells(-1, lastColumn);
    await page.keyboard.press('ControlOrMeta+Enter');

    await grid.columnMenu().expectOpen();
    await grid.expectMenuFlippedToIcon(lastColumn);
    expect(await grid.selectedRanges()).toEqual([
      { highlight: [-1, lastColumn], from: [-1, lastColumn], to: [3, lastColumn] },
    ]);
  });

  test('highlights the first item of the menu', async({ page }) => {
    await grid.buildGrid(HEADER_GRID);
    await grid.selectCells(-1, 1);
    await page.keyboard.press('ControlOrMeta+Enter');

    const menu = grid.columnMenu();

    await menu.expectOpen();

    const [firstLabel] = await menu.itemLabels();

    await expect.poll(() => menu.highlightedItem()).toBe(firstLabel);
  });

  test('keeps the open menu open when pressed again', async({ page }) => {
    await grid.buildGrid(HEADER_GRID);
    await grid.selectCells(-1, 1);
    await page.keyboard.press('ControlOrMeta+Enter');
    await grid.columnMenu().expectOpen();
    await page.keyboard.press('ControlOrMeta+Enter');

    await grid.columnMenu().expectOpen();
    await grid.expectMenuBelowIcon(1);
    expect(await grid.selectedRanges()).toEqual([{ highlight: [-1, 1], from: [-1, 1], to: [2, 1] }]);
  });

  test('opens the menu of the focused column of a column range', async({ page }) => {
    await grid.buildGrid(HEADER_GRID);
    await grid.selectColumns(1, 4, -1);
    await page.keyboard.press('ControlOrMeta+Enter');

    await grid.columnMenu().expectOpen();
    await grid.expectMenuBelowIcon(1);
    expect(await grid.selectedRanges()).toEqual([{ highlight: [-1, 1], from: [-1, 1], to: [2, 1] }]);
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
    }, HEADER_GRID);

    const menu = grid.columnMenu();

    for (const [row, col] of [[-1, -1], [1, -1], [-3, 1], [-2, 1]]) {
      await grid.selectCells(row, col);
      await page.keyboard.press('ControlOrMeta+Enter');

      await expect(menu.root).toBeHidden();
      expect(await grid.selectedRanges()).toEqual([{ highlight: [row, col], from: [row, col], to: [row, col] }]);
    }

    await grid.selectCells(-1, 1);
    await page.keyboard.press('ControlOrMeta+Enter');

    await menu.expectOpen();
    expect(await grid.selectedRanges()).toEqual([{ highlight: [-1, 1], from: [-1, 1], to: [2, 1] }]);
  });

  test('does not open the cell editor', async({ page }) => {
    await grid.buildGrid(HEADER_GRID);
    await grid.selectCells(-1, 1);
    await page.keyboard.press('ControlOrMeta+Enter');

    await grid.columnMenu().expectOpen();
    expect(await grid.hasActiveEditor()).toBe(false);
    expect(await grid.isEditorOpened()).toBe(false);
  });

  test('opens the menu below a nested header spanning the selected column', async({ page }) => {
    await grid.buildGrid({
      ...HEADER_GRID,
      nestedHeaders: [
        ['A', { label: 'B', colspan: 3 }, 'E', 'F', { label: 'G', colspan: 2 }, 'I', 'J'],
      ],
    });
    await grid.selectCells(-1, 2);
    await page.keyboard.press('ControlOrMeta+Enter');

    await grid.columnMenu().expectOpen();
    await grid.expectMenuBelowIcon(1);
    expect(await grid.selectedRanges()).toEqual([{ highlight: [-1, 2], from: [-1, 1], to: [2, 3] }]);
  });
});
