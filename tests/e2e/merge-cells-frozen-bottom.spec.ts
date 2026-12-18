import { test, expect, THEMES_TAG } from '../fixtures/test';
import { SelectionFeaturesPage } from '../fixtures/pages/SelectionFeaturesPage';

/**
 * A merged cell that crosses the `fixedRowsBottom` line is rendered by the master (its origin) and by
 * the bottom clone (the rows below the line). The bottom clone never holds the origin, so every
 * covered cell in it used to be hidden and the rest of the row slid one column to the inline start,
 * under the wrong header (DEV-176). The clone's first row now carries the span, empty: the master draws
 * the block's content.
 */
test.describe('merged cell across the fixedRowsBottom line', { tag: THEMES_TAG }, () => {
  let grid: SelectionFeaturesPage;

  // The fixture has 10 rows, so `fixedRowsBottom: 2` freezes rows 8 and 9.
  const BLOCK_ACROSS_BOTTOM_LINE = { row: 6, col: 1, rowspan: 4, colspan: 1 };
  const BLOCK_IN_FIRST_COLUMN = { row: 6, col: 0, rowspan: 4, colspan: 1 };
  const FROZEN_ROWS = [8, 9];

  /**
   * The `mergeCells` setting for a block, in the given mode.
   *
   * @param {string} mode The `mergeCells` form: the array of areas or the `virtualized` object.
   * @param {object} block The merged area.
   * @returns {object}
   */
  function mergeCellsFor(mode: string, block: typeof BLOCK_ACROSS_BOTTOM_LINE) {
    return mode === 'virtualized' ? { virtualized: true, cells: [block] } : [block];
  }

  test.beforeEach(async ({ page, theme, bundle }) => {
    grid = new SelectionFeaturesPage(page, theme, bundle);
    await grid.goto();
  });

  for (const mode of ['default', 'virtualized']) {
    test.describe(mode, () => {
      const mergeCells = mergeCellsFor(mode, BLOCK_ACROSS_BOTTOM_LINE);

      // In a 400px grid of ten rows the master renders every row, so the virtualized clamps are the identity
      // and these cases would repeat the default ones.
      if (mode === 'default') {
        test('keeps the frozen bottom rows under their own headers', async () => {
          await grid.initGrid({ fixedRowsBottom: 2, mergeCells });

          for (const row of FROZEN_ROWS) {
            for (const col of [0, 2, 3]) {
              await expect.poll(() => grid.cellOffsetFromColumnHeader('bottom', row, col)).toBe(0);
            }
          }
        });

        test('carries the span on the first frozen row and leaves its content to the master', async () => {
          await grid.initGrid({ fixedRowsBottom: 2, mergeCells });

          await expect.poll(() => grid.overlayCellState('bottom', 8, 1))
            .toEqual({ displayed: true, rowspan: '2', text: '', className: expect.any(String) });
          expect((await grid.overlayCellState('bottom', 9, 1))?.displayed).toBe(false);
          expect((await grid.overlayCellState('master', 6, 1))?.text).toBe('R7C2');
          // Asked outside any draw, the clone's lookup finds the cell that stands for the block.
          expect(await grid.topmostCellResolves(8, 1)).toBe(true);
        });

        test('draws one outline and one fill handle for the selected block', async () => {
          await grid.initGrid({ fixedRowsBottom: 2, mergeCells });
          await grid.selectCells(6, 1, 6, 1);

          const { row, col, rowspan } = BLOCK_ACROSS_BOTTOM_LINE;

          // No edge on the freeze line, an outline on every track of every side, and the fill handle on the
          // block's bottom-end corner, which only the bottom clone renders. One poll over the whole read: on
          // `horizon` the selection scrolls the master a few pixels to reveal the block (`scrollIntoView()`,
          // a microtask after `selectCells()`), and the row headers that give the block's box follow on the
          // next frame. A read in between measures the top side away from its edge.
          await expect.poll(() => grid.mergedBlockSelection(row, col)).toEqual({
            edgesInside: [],
            outline: {
              top: [true],
              bottom: [true],
              left: Array(rowspan).fill(true),
              right: Array(rowspan).fill(true),
            },
            fillHandles: [expect.objectContaining({ overlay: 'ht_clone_bottom' })],
          });
        });

        test('hands a real cell to the mouse hooks when the outline of the clone is pressed', async () => {
          await grid.initGrid({ fixedRowsBottom: 2, mergeCells });
          await grid.selectCells(6, 1, 6, 1);

          await expect(grid.page.locator('.ht_clone_bottom .wtBorder.current:visible').first()).toBeVisible();
          expect(await grid.pressOutlineOf('bottom')).toBe('element');
        });

        test('marks the span cell of the clone as selected when an area covers the whole block', async () => {
          await grid.initGrid({ fixedRowsBottom: 2, mergeCells });
          await grid.selectCells(5, 0, 9, 3);

          await expect.poll(async () => (await grid.overlayCellState('bottom', 8, 1))?.className)
            .toMatch(/fullySelectedMergedCell/);
          expect((await grid.overlayCellState('master', 6, 1))?.className).toMatch(/fullySelectedMergedCell/);
        });

        for (const hiddenRow of [3, 7]) {
          test(`keeps the frozen bottom rows under their own headers with row ${hiddenRow} hidden`, async () => {
            // Row 3 sits above the block and row 7 inside it, so the visual and renderable indexes differ.
            await grid.initGrid({ fixedRowsBottom: 2, mergeCells, hiddenRows: { rows: [hiddenRow], indicators: false } });

            for (const row of FROZEN_ROWS) {
              for (const col of [0, 2, 3]) {
                await expect.poll(() => grid.cellOffsetFromColumnHeader('bottom', row, col)).toBe(0);
              }
            }
          });
        }
      }

      test('does not let a long text in the block grow the rows of the clone', async () => {
        const data = Array.from({ length: 10 }, (_, r) => Array.from({ length: 10 }, (__, c) => `R${r + 1}C${c + 1}`));

        data[6][1] = 'A long text that wraps over many lines in a narrow column '.repeat(8);
        await grid.initGrid({ data, fixedRowsBottom: 2, mergeCells, colWidths: 60 });

        // The span cell of the clone is empty, so the clone's rows keep the height of a plain row. (The
        // master's rows under the block do grow for the text, which the clone covers.)
        const plainRowHeight = await grid.rowHeightInOverlay('master', 0, 0);

        expect(plainRowHeight).not.toBeNull();

        for (const row of FROZEN_ROWS) {
          // One pixel of slack: the first rendered row of a table carries a border its siblings do not.
          await expect.poll(async () => Math.abs((await grid.rowHeightInOverlay('bottom', row, 0))! - plainRowHeight!))
            .toBeLessThanOrEqual(1);
        }
      });

      // The one state where the clamp has work to do: 100 rows, the block far below the rendered band.
      if (mode === 'virtualized') {
        test('finds the span cell of the clone when the master renders none of the block', async () => {
          // 100 rows: the master renders the first screenful, far above the block and the frozen rows.
          const data = Array.from({ length: 100 }, (_, r) => Array.from({ length: 10 }, (__, c) => `R${r + 1}C${c + 1}`));
          const longBlock = { row: 90, col: 1, rowspan: 10, colspan: 1 };

          await grid.initGrid({ data, fixedRowsBottom: 2, mergeCells: mergeCellsFor(mode, longBlock) });

          for (const col of [0, 2, 3]) {
            await expect.poll(() => grid.cellOffsetFromColumnHeader('bottom', 98, col)).toBe(0);
          }

          await expect.poll(() => grid.overlayCellState('bottom', 98, 1))
            .toEqual({ displayed: true, rowspan: '2', text: '', className: expect.any(String) });
          expect(await grid.topmostCellResolves(98, 1)).toBe(true);
        });

        test('exposes the clone\'s slice to screen readers when the master renders none of the block', async () => {
          const data = Array.from({ length: 100 }, (_, r) => Array.from({ length: 10 }, (__, c) => `R${r + 1}C${c + 1}`));
          const longBlock = { row: 90, col: 1, rowspan: 10, colspan: 1 };

          await grid.initGrid({ data, fixedRowsBottom: 2, mergeCells: mergeCellsFor(mode, longBlock) });

          // The table that owns the block's first cell draws no part of it, so no table holds the origin.
          expect(await grid.topmostCellResolves(90, 1)).toBe(false);
          // The slice in the frozen bottom rows is then the only copy on screen: it stays exposed, in a row
          // that carries the row role.
          await expect.poll(() => grid.overlayCellExposure('bottom', 98, 1)).toEqual({ hidden: false, rowRole: 'row' });
        });
      }

      // Same identity argument as above.
      if (mode === 'default') {
        test('carries the span in the corner overlay when the block starts in the frozen column', async () => {
          await grid.initGrid({
            fixedRowsBottom: 2,
            fixedColumnsStart: 1,
            mergeCells: mergeCellsFor(mode, BLOCK_IN_FIRST_COLUMN),
          });

          await expect.poll(() => grid.overlayCellState('bottom_inline_start_corner', 8, 0))
            .toEqual({ displayed: true, rowspan: '2', text: '', className: expect.any(String) });

          for (const row of FROZEN_ROWS) {
            for (const col of [1, 2]) {
              await expect.poll(() => grid.cellOffsetFromColumnHeader('bottom', row, col)).toBe(0);
            }
          }
        });
      }
    });
  }
});
