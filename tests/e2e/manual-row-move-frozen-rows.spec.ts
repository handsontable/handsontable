import { test, expect, CROSS_BROWSER_TAG, THEMES_TAG } from '../fixtures/test';
import { ManualRowMoveFrozenRowsPage } from '../fixtures/pages/ManualRowMoveFrozenRowsPage';

const ON_THE_LINE = { onEdge: true, visible: true };
const LAST_ROW = 59;

/**
 * A row dragged over frozen rows. A frozen row is drawn in an overlay, away from its place among the scrolled
 * rows, so the guideline and the half of the row under the pointer have to come from where the row is drawn.
 */
test.describe('dragging a row over frozen rows', { tag: [CROSS_BROWSER_TAG, THEMES_TAG] }, () => {
  let grid: ManualRowMoveFrozenRowsPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new ManualRowMoveFrozenRowsPage(page, theme, bundle);
  });

  for (const scroll of ['grid', 'window'] as const) {
    for (const scrolled of [false, true]) {
      const title = `the ${scroll} scrolls the rows, ${scrolled ? 'scrolled to the middle' : 'not scrolled'}`;

      test.describe(title, () => {
        test('the upper half of a frozen bottom row drops before it', async() => {
          await grid.goto({ bottom: 2, scroll });

          if (scrolled) {
            await grid.scrollToMiddle();
          }

          const source = await grid.firstVisibleRow() + 2;

          await grid.grabRow(source);
          await grid.hoverRow(LAST_ROW - 1, 'upper');
          await expect.poll(() => grid.guidelineAt(LAST_ROW - 1, 'upper')).toEqual(ON_THE_LINE);

          await grid.hoverRow(LAST_ROW, 'upper');
          await expect.poll(() => grid.guidelineAt(LAST_ROW, 'upper')).toEqual(ON_THE_LINE);

          await grid.drop();
          expect(await grid.neighborsOf(source)).toEqual([LAST_ROW - 1, LAST_ROW]);
        });

        test('the lower half of a frozen bottom row drops after it', async() => {
          await grid.goto({ bottom: 2, scroll });

          if (scrolled) {
            await grid.scrollToMiddle();
          }

          const source = await grid.firstVisibleRow() + 2;

          await grid.grabRow(source);
          await grid.hoverRow(LAST_ROW - 1, 'lower');
          await expect.poll(() => grid.guidelineAt(LAST_ROW - 1, 'lower')).toEqual(ON_THE_LINE);

          await grid.hoverRow(LAST_ROW, 'lower');
          await expect.poll(() => grid.guidelineAt(LAST_ROW, 'lower')).toEqual(ON_THE_LINE);

          await grid.drop();
          expect(await grid.neighborsOf(source)).toEqual([LAST_ROW, null]);
        });

        test('the upper half of a frozen top row drops before it', async() => {
          await grid.goto({ top: 2, scroll });

          if (scrolled) {
            await grid.scrollToMiddle();
          }

          const source = await grid.firstVisibleRow() + 5;

          await grid.grabRow(source);
          await grid.hoverRow(1, 'upper');
          await expect.poll(() => grid.guidelineAt(1, 'upper')).toEqual(ON_THE_LINE);

          await grid.hoverRow(0, 'upper');
          await expect.poll(() => grid.guidelineAt(0, 'upper')).toEqual(ON_THE_LINE);

          await grid.drop();
          expect(await grid.neighborsOf(source)).toEqual([null, 0]);
        });

        test('the lower half of a frozen top row drops after it', async() => {
          await grid.goto({ top: 2, scroll });

          if (scrolled) {
            await grid.scrollToMiddle();
          }

          const source = await grid.firstVisibleRow() + 5;

          await grid.grabRow(source);
          await grid.hoverRow(1, 'lower');
          await expect.poll(() => grid.guidelineAt(1, 'lower')).toEqual(ON_THE_LINE);

          await grid.hoverRow(0, 'lower');
          await expect.poll(() => grid.guidelineAt(0, 'lower')).toEqual(ON_THE_LINE);

          await grid.drop();
          expect(await grid.neighborsOf(source)).toEqual([0, 1]);
        });
      });
    }
  }

  test.describe('a gap at the edge of an overlay, hovered from the scrolling side', () => {
    test('the line under the last scrolling row is not covered by the frozen bottom rows', async() => {
      await grid.goto({ bottom: 2 });
      await grid.scrollToEndAt(LAST_ROW - 2);

      await grid.grabRow(LAST_ROW - 6);
      await grid.hoverRow(LAST_ROW - 2, 'lower');
      await expect.poll(() => grid.guidelineAt(LAST_ROW - 2, 'lower')).toEqual(ON_THE_LINE);

      await grid.drop();
      expect(await grid.neighborsOf(LAST_ROW - 6)).toEqual([LAST_ROW - 2, LAST_ROW - 1]);
    });

    test('the line above the first scrolling row is not covered by the frozen top rows', async() => {
      await grid.goto({ top: 2 });

      await grid.grabRow(6);
      await grid.hoverRow(2, 'upper');
      await expect.poll(() => grid.guidelineAt(2, 'upper')).toEqual(ON_THE_LINE);

      await grid.drop();
      expect(await grid.neighborsOf(6)).toEqual([1, 2]);
    });

    test('the line above the first row is not covered by the column headers', async() => {
      await grid.goto();

      await grid.grabRow(4);
      await grid.hoverRow(0, 'upper');
      await expect.poll(() => grid.guidelineAt(0, 'upper')).toEqual(ON_THE_LINE);

      await grid.drop();
      expect(await grid.neighborsOf(4)).toEqual([null, 0]);
    });
  });

  test.describe('a row partly covered by an overlay shows the line at the edge of the overlay', () => {
    test('under a row the frozen bottom rows cover', async() => {
      await grid.goto({ bottom: 2 });

      const row = await grid.lastVisibleRow() + 2;

      await grid.scrollPartlyUnder('bottom', row);
      await grid.grabRow(row - 4);
      await grid.hoverRow(row, 0.62);
      await expect.poll(() => grid.guidelineAtOverlay('bottom')).toEqual(ON_THE_LINE);

      await grid.drop();
      expect(await grid.neighborsOf(row - 4)).toEqual([row, row + 1]);
    });

    test('above a row the frozen top rows cover', async() => {
      await grid.goto({ top: 2 });
      await grid.scrollPartlyUnder('top', 4);
      await grid.grabRow(8);
      await grid.hoverRow(4, 0.38);
      await expect.poll(() => grid.guidelineAtOverlay('top')).toEqual(ON_THE_LINE);

      await grid.drop();
      expect(await grid.neighborsOf(8)).toEqual([3, 4]);
    });

    test('above a row the column headers cover', async() => {
      await grid.goto();
      await grid.scrollPartlyUnder('top', 2);
      await grid.grabRow(6);
      await grid.hoverRow(2, 0.38);
      await expect.poll(() => grid.guidelineAtOverlay('top')).toEqual(ON_THE_LINE);

      await grid.drop();
      expect(await grid.neighborsOf(6)).toEqual([1, 2]);
    });
  });

  test.describe('frozen rows that are all hidden do not take the line', () => {
    test('under the last scrolling row', async() => {
      await grid.goto({ bottom: 1, hidden: LAST_ROW });
      await grid.scrollToEndAt(LAST_ROW - 1);
      await grid.grabRow(LAST_ROW - 5);
      await grid.hoverRow(LAST_ROW - 1, 'lower');
      await expect.poll(() => grid.guidelineAt(LAST_ROW - 1, 'lower')).toEqual(ON_THE_LINE);
      await grid.drop();
    });

    test('above the first scrolling row of a grid without column headers', async() => {
      await grid.goto({ top: 1, hidden: 0, headers: 'off' });
      await grid.grabRow(5);
      await grid.hoverRow(1, 'upper');
      await expect.poll(() => grid.guidelineAt(1, 'upper')).toEqual(ON_THE_LINE);
      await grid.drop();
    });
  });

  test('the line under a row next to a hidden one is not covered by the frozen bottom rows', async() => {
    const hidden = LAST_ROW - 2;

    await grid.goto({ bottom: 2, hidden });
    await grid.scrollToEndAt(hidden - 1);
    await grid.grabRow(hidden - 5);
    await grid.hoverRow(hidden - 1, 'lower');
    await expect.poll(() => grid.guidelineAt(hidden - 1, 'lower')).toEqual(ON_THE_LINE);

    await grid.drop();
    // A drop does not step over hidden rows into a frozen band, so the row stays before the hidden one.
    expect(await grid.neighborsOf(hidden - 5)).toEqual([hidden - 1, hidden]);
  });

  test('a drag that leaves the frozen rows draws the line among the scrolling rows again', async() => {
    const source = LAST_ROW - 8;
    const row = LAST_ROW - 4;

    await grid.goto({ bottom: 2 });
    // At the end of the rows, a pointer over the frozen rows has nothing left to scroll, so the rows stay put.
    await grid.scrollToEndAt(LAST_ROW - 2);
    await grid.grabRow(source);
    await grid.hoverRow(LAST_ROW, 'lower');
    await expect.poll(() => grid.guidelineAt(LAST_ROW, 'lower')).toEqual(ON_THE_LINE);
    await expect(grid.guidelineInMaster).toHaveCount(0);

    await grid.hoverRow(row, 'lower');
    await expect.poll(() => grid.guidelineAt(row, 'lower')).toEqual(ON_THE_LINE);
    await expect(grid.guidelineInMaster).toHaveCount(1);

    await grid.drop();
    expect(await grid.neighborsOf(source)).toEqual([row, row + 1]);
  });

  for (const end of ['a drop', 'Escape'] as const) {
    test(`after ${end} over a frozen row, the next drag draws the backlight and the line as before`, async() => {
      await grid.goto({ bottom: 2 });
      await grid.grabRow(2);
      await grid.hoverRow(LAST_ROW, 'lower');
      await expect.poll(() => grid.guidelineAt(LAST_ROW, 'lower')).toEqual(ON_THE_LINE);

      if (end === 'Escape') {
        await grid.page.keyboard.press('Escape');
      }

      await grid.drop();
      await expect(grid.backlight).toBeHidden();
      await expect(grid.guidelineInMaster, 'the line is back among the scrolling rows').toHaveCount(1);
      expect(await grid.neighborsOf(2)).toEqual(end === 'Escape' ? [1, 3] : [LAST_ROW, null]);

      await grid.page.evaluate(() => (window as any).hot.scrollViewportTo({ row: 0, verticalSnap: 'top' }));
      await expect.poll(() => grid.firstVisibleRow()).toBe(0);

      await grid.grabRow(6);
      await grid.hoverRow(3, 'lower');
      await expect(grid.backlight).toBeVisible();
      await expect.poll(() => grid.guidelineAt(3, 'lower')).toEqual(ON_THE_LINE);
      await grid.drop();
    });
  }
});

/**
 * Not cross-browser: Chromium draws the borders thicker under CSS `zoom`, as it does under its page zoom, and WebKit
 * does not.
 */
test.describe('dragging a row over frozen rows in a zoomed out page', { tag: THEMES_TAG }, () => {
  let grid: ManualRowMoveFrozenRowsPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new ManualRowMoveFrozenRowsPage(page, theme, bundle);
  });

  for (const zoom of [0.5, 0.67, 0.8]) {
    test.describe(`zoomed out to ${zoom * 100}%`, () => {
      test('the line under the last frozen bottom row is drawn in full', async() => {
        await grid.goto({ bottom: 2 });
        await grid.zoomPage(zoom);
        await grid.grabRow(3);
        await grid.hoverRow(LAST_ROW, 'lower');
        await expect.poll(() => grid.guidelineAt(LAST_ROW, 'lower')).toEqual(ON_THE_LINE);
        await grid.drop();
      });

      test('the line above the first row is drawn in full', async() => {
        await grid.goto();
        await grid.zoomPage(zoom);
        await grid.grabRow(4);
        await grid.hoverRow(0, 'upper');
        await expect.poll(() => grid.guidelineAt(0, 'upper')).toEqual(ON_THE_LINE);
        await grid.drop();
      });
    });
  }
});
