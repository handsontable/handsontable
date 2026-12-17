import { test, expect, THEMES_TAG } from '../fixtures/test';
import { AutoRowSizeNarrowedColumnPage } from '../fixtures/pages/AutoRowSizeNarrowedColumnPage';

/**
 * A width at which the texts of row 1 wrap into several lines, on every theme.
 */
const NARROW_WIDTH = 53;

/**
 * Making a column narrower with AutoRowSize on keeps the row headers next to their rows.
 *
 * The plugin measures a few cells of each text length in a row. It used to pick them by position only,
 * so the one cell whose text wrapped, in the one narrow column, could be left out. The row then grew
 * with its content, its row header did not, and every row header below was out of line.
 */
test.describe('AutoRowSize after a column is made narrower', { tag: THEMES_TAG }, () => {
  let grid: AutoRowSizeNarrowedColumnPage;

  test.beforeEach(({ page, theme, bundle }) => {
    grid = new AutoRowSizeNarrowedColumnPage(page, theme, bundle);
  });

  test('keeps the row headers in line when the fourth text of one length wraps', async() => {
    await grid.goto('distinct');

    const before = await grid.rowsGeometry();

    await grid.narrowColumn(4, NARROW_WIDTH);

    await expect.poll(async() => (await grid.rowsGeometry()).worstHeaderDrift).toBeLessThanOrEqual(1);

    const after = await grid.rowsGeometry();

    expect(after.heights[1]).toBeGreaterThan(before.heights[1] * 1.5);
    expect(after.heights[2]).toBeCloseTo(before.heights[2], 0);
  });

  test('keeps the row headers in line when a repeated text wraps in a later column', async() => {
    await grid.goto('identical');

    const before = await grid.rowsGeometry();

    await grid.narrowColumn(2, NARROW_WIDTH);

    await expect.poll(async() => (await grid.rowsGeometry()).worstHeaderDrift).toBeLessThanOrEqual(1);

    const after = await grid.rowsGeometry();

    expect(after.heights[1]).toBeGreaterThan(before.heights[1] * 1.5);
  });

  test('keeps the row headers in line when the wrapping text repeats the one of a merged cell', async() => {
    await grid.goto('beside-merged');

    const before = await grid.rowsGeometry();

    await grid.narrowColumn(2, NARROW_WIDTH);

    await expect.poll(async() => (await grid.rowsGeometry()).worstHeaderDrift).toBeLessThanOrEqual(1);

    const after = await grid.rowsGeometry();

    expect(after.heights[1]).toBeGreaterThan(before.heights[1] * 1.5);
  });

  test('leaves the rows of a narrow merged cell at one line when its text fits in them', async() => {
    await grid.goto('merged');

    const before = await grid.rowsGeometry();

    await grid.narrowColumn(4, NARROW_WIDTH);

    const after = await grid.rowsGeometry();

    expect(after.heights[1]).toBeCloseTo(before.heights[1], 0);
    expect(after.worstHeaderDrift).toBeLessThanOrEqual(1);
  });

  test('leaves a row at one line when its text fits in the column that stretching widens', async() => {
    await grid.goto('stretched');

    expect(await grid.columnWidth(5)).toBeGreaterThan(NARROW_WIDTH * 2);

    const { heights, worstHeaderDrift } = await grid.rowsGeometry();

    expect(heights[1]).toBeCloseTo(heights[2], 0);
    expect(worstHeaderDrift).toBeLessThanOrEqual(1);
  });
});
