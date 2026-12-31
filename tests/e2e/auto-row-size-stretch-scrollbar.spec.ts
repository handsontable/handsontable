import { test, expect, THEMES_TAG } from '../fixtures/test';
import { AutoRowSizeColumnWidthChangePage } from '../fixtures/pages/AutoRowSizeColumnWidthChangePage';

/**
 * With `stretchH`, the widths of the columns decide the heights of the rows, the heights decide whether the
 * grid has a vertical scrollbar, and the scrollbar takes its width from the columns. The last column used to
 * stay short by the width of a scrollbar that the grid did not have.
 *
 * Needs a scrollbar that takes up space. Playwright's headless Chromium starts with `--hide-scrollbars`, so
 * this file drops the flag.
 */
test.use({
  launchOptions: {
    ignoreDefaultArgs: ['--hide-scrollbars'],
  },
});

test.describe('AutoRowSize: stretched columns next to a scrollbar', { tag: THEMES_TAG }, () => {
  const STRETCHED = { colWidths: [60, 60, 60, 40], width: '100%', stretchH: 'last' };
  // The base widths do not fit, so the last column takes its own 40px and wraps.
  const NARROW_HOST = 260;

  let grid: AutoRowSizeColumnWidthChangePage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new AutoRowSizeColumnWidthChangePage(page, theme, bundle);
    await grid.goto();
  });

  test('fills the grid when the rows fit without a scrollbar', async() => {
    // On one line the five rows fit, and wrapped they do not.
    await grid.build({ rows: 5, text: 'ab cd ef gh ij kl mn op', settings: STRETCHED });

    expect(await grid.lastColumnFit()).toEqual({ gap: 0, scrollbar: 0, overflows: false });

    await grid.setHostWidth(NARROW_HOST);

    const { scrollbar, overflows } = await grid.lastColumnFit();

    expect(overflows).toBe(true);
    expect(scrollbar).toBeGreaterThan(0);

    await grid.setHostWidth(1000);

    expect(await grid.lastColumnFit()).toEqual({ gap: 0, scrollbar: 0, overflows: false });
  });

  test('leaves room for the scrollbar when the rows stay tall in the stretched column', async() => {
    // At the default height the five rows fit, so only their measured height tells that a scrollbar comes.
    await grid.build({ rows: 5, text: 'x\ny\nz\nx\ny\nz', settings: STRETCHED });

    const { gap, scrollbar, overflows } = await grid.lastColumnFit();

    expect(overflows).toBe(true);
    expect(scrollbar).toBeGreaterThan(0);
    expect(gap).toBe(0);
  });

  for (const { rows, settings } of [
    { rows: 5, settings: {} },
    { rows: 1000, settings: { pagination: { pageSize: 5 } } },
  ]) {
    test(`stops measuring ${rows} rows that get taller in a wider column`, async() => {
      // Without a scrollbar the last column is wide enough for the tall block, which brings the scrollbar, which
      // makes the column too narrow for it. No width is ever the right one.
      await grid.build({ rows, settings: STRETCHED });

      const widthWithoutScrollbar = await grid.lastColumnWidth();

      await grid.goto();
      await grid.build({
        rows, tallFromWidth: widthWithoutScrollbar - 5, settings: { ...STRETCHED, ...settings },
      });

      const { renders, later } = await grid.countLaterRenders();

      expect(renders).toBeLessThan(15);
      expect(later).toBe(0);
      expect((await grid.state()).headerOffset).toBe(0);
    });
  }
});
