import { test, expect, THEMES_TAG, CROSS_BROWSER_TAG } from '../../fixtures/test';
import {
  RowsPastMaxElementHeightPage,
  type ScrollOwner,
} from '../../fixtures/pages/walkontable/RowsPastMaxElementHeightPage';

const { ROWS, ROW_HEIGHT } = RowsPastMaxElementHeightPage;
const LAST_ROW = ROWS - 1;
// Past the limit of every engine, so no test that aims at it can pass on a hider cut at the limit.
const DEEP_ROW = ROWS - 20000;

/**
 * Every browser caps the height of one element, and the cap shrinks as the device pixel ratio grows. A
 * grid whose rows add up to more than that used to lose every row past the cap: no scrollbar, key or API
 * call could bring them into view.
 */
for (const scroll of ['holder', 'window'] as ScrollOwner[]) {
  for (const frozen of [false, true]) {
    test.describe(`rows past the maximum element height, scrolled by the ${scroll}${frozen ? ', with frozen rows and columns' : ''}`,
      { tag: ['@walkontable', THEMES_TAG, CROSS_BROWSER_TAG] }, () => {
        // The first row outside a frozen pane at each end.
        const firstRow = frozen ? 1 : 0;
        const lastRow = frozen ? LAST_ROW - 1 : LAST_ROW;
        let grid: RowsPastMaxElementHeightPage;

        test.beforeEach(async({ page, theme, bundle }) => {
          grid = new RowsPastMaxElementHeightPage(page, theme, bundle);
          await grid.goto({ scroll, frozen });
        });

        test('a native scroll reaches the last row and comes back to the first', async() => {
          await grid.scrollNativelyTo('end');
          await grid.expectRowInView(lastRow);

          await grid.scrollNativelyTo('start');
          await grid.expectRowInView(firstRow);
        });

        test('selecting a cell brings its row into view, wherever the row is', async() => {
          for (const row of [lastRow, DEEP_ROW, firstRow]) {
            await grid.selectCell(row, 1);
            await grid.expectRowInView(row);
          }
        });

        test('scrollViewportTo() puts the row at the top of the visible area', async() => {
          await grid.scrollRowToTop(DEEP_ROW);

          // A frozen top row covers what it stands over, so the row starts right below it.
          await expect.poll(async() => (await grid.view()).firstWholeRow).toBe(DEEP_ROW);
          await grid.expectRowInView(DEEP_ROW);
        });

        test('the keyboard moves to the last row and through the rows before it', async({ page }) => {
          await grid.selectCell(DEEP_ROW, 1);
          await grid.expectRowInView(DEEP_ROW);

          await page.keyboard.press('ControlOrMeta+ArrowDown');
          await expect.poll(() => grid.selectedRow()).toBe(LAST_ROW);

          // A frozen last row is on screen already, so only the step off it scrolls.
          if (!frozen) {
            await grid.expectRowInView(LAST_ROW);
          }

          for (let row = LAST_ROW - 1; row >= LAST_ROW - 8; row--) {
            await page.keyboard.press('ArrowUp');
            await expect.poll(() => grid.selectedRow()).toBe(row);
            await grid.expectRowInView(row);
          }
        });

        test('every wheel step moves the rows on and leaves no blank area', async() => {
          await grid.scrollRowToTop(DEEP_ROW);
          await expect.poll(async() => (await grid.view()).firstWholeRow).toBe(DEEP_ROW);

          const start = (await grid.view()).rowOffset;
          let rowOffset = start;

          for (let step = 0; step < 8; step++) {
            const before = rowOffset;

            await grid.wheel(60);
            await expect.poll(async() => {
              const view = await grid.view();

              rowOffset = view.rowOffset;

              return {
                moved: view.rowOffset > before,
                blank: view.blank > 1,
                headersLevel: view.headerDrift >= 0 && view.headerDrift <= 1,
              };
            }).toEqual({ moved: true, blank: false, headersLevel: true });
          }

          // The rows go by as much faster than the wheel as they are taller than the scroll range, no more. Only
          // the whole way is compared: the wheel can scroll smoothly, so a step can end during the next one.
          expect(rowOffset - start).toBeLessThanOrEqual(((8 * 60) + 2) * await grid.rowPixelsPerScrolledPixel(ROWS));
        });

        test('a dragged scrollbar shows the rows on the way and leaves them in place when released', async() => {
          await grid.pressScrollbar();
          await grid.scrollNativelyBy(0.95);
          await expect.poll(async() => (await grid.view()).firstWholeRow).toBeGreaterThan(DEEP_ROW - 10000);
          await grid.expectRowInView((await grid.view()).firstWholeRow);

          const { rowOffset } = await grid.view();

          await grid.releaseScrollbar();

          await expect.poll(async() => Math.abs((await grid.view()).rowOffset - rowOffset)).toBeLessThanOrEqual(1);
          await grid.expectRowInView((await grid.view()).firstWholeRow);
        });

        test('rows added above keep the visible area where it is', async() => {
          await grid.scrollRowToTop(DEEP_ROW);
          await expect.poll(async() => (await grid.view()).firstWholeRow).toBe(DEEP_ROW);

          const { rowOffset } = await grid.view();

          await grid.insertRowsAtTop(3);

          await expect.poll(async() => Math.abs((await grid.view()).rowOffset - rowOffset)).toBeLessThanOrEqual(1);
          // The grid is three rows longer, and the end moved with it.
          await grid.scrollNativelyTo('end');
          await grid.expectRowInView(lastRow + 3);
        });

        test('the editor opens on its cell', async({ page }) => {
          await grid.selectCell(lastRow, 1);
          await grid.expectRowInView(lastRow);
          await page.keyboard.press('Enter');

          await expect.poll(async() => {
            const offset = await grid.editorOffsetFromCell(lastRow, 1);

            return offset && Math.max(Math.abs(offset.top), Math.abs(offset.left)) <= 2;
          }).toBe(true);
        });
      });
  }
}

test.describe('rows past the maximum element height', { tag: ['@walkontable', THEMES_TAG, CROSS_BROWSER_TAG] }, () => {
  let grid: RowsPastMaxElementHeightPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new RowsPastMaxElementHeightPage(page, theme, bundle);
  });

  test('the row move guideline stands under the row the pointer is over', async() => {
    await grid.goto();
    await grid.scrollRowToTop(DEEP_ROW);
    await expect.poll(async() => (await grid.view()).firstWholeRow).toBe(DEEP_ROW);

    await grid.dragRowOnto(DEEP_ROW, DEEP_ROW + 2);

    await expect.poll(() => grid.guidelineDistanceFromBottomOf(DEEP_ROW + 2)).toBeLessThanOrEqual(3);
  });

  test('rows added at the end keep the rows in view and the pace of the wheel', async() => {
    await grid.goto();
    await grid.scrollRowToTop(LAST_ROW - 10);
    await expect.poll(async() => (await grid.view()).firstWholeRow).toBe(LAST_ROW - 10);

    for (let count = 0; count < 20; count++) {
      await grid.insertRowsAtBottom(1000);
    }

    // The rows in view stay, whatever comes after them.
    await expect.poll(async() => (await grid.view()).firstWholeRow).toBe(LAST_ROW - 10);

    const { rowOffset } = await grid.view();

    await grid.wheel(60);
    await expect.poll(async() => (await grid.view()).rowOffset).toBeGreaterThan(rowOffset);
    // Rows added below a position squeeze the rest of the range, to no more than twice the even pace.
    expect((await grid.view()).rowOffset - rowOffset)
      .toBeLessThan(2 * 60 * await grid.rowPixelsPerScrolledPixel(ROWS + 20000));
  });

  test('a row change leaves the page where it is while it shows what is below the grid', async() => {
    await grid.goto({ scroll: 'window', below: 3000 });
    await grid.scrollNativelyTo('end');
    await expect.poll(() => grid.isGridAboveWindow()).toBe(true);

    const nativeOffset = await grid.nativeScrollTop();

    await grid.insertRowsAtBottom(1);
    await grid.insertRowsAtTop(1);
    await grid.removeFirstRow();

    expect(await grid.isGridAboveWindow()).toBe(true);
    expect(Math.abs(await grid.nativeScrollTop() - nativeOffset)).toBeLessThanOrEqual(1);
  });

  test('a grid at its end stays there when it gets taller', async() => {
    await grid.goto();
    await grid.setHeight(200);
    await grid.scrollNativelyTo('end');
    await grid.expectRowInView(LAST_ROW);

    await grid.setHeight(600);
    await grid.expectRowInView(LAST_ROW);
  });

  test('a page at the end of the grid stays there when the window gets taller', async({ page }) => {
    await page.setViewportSize({ width: 900, height: 300 });
    await grid.goto({ scroll: 'window', below: 0 });
    await grid.scrollNativelyTo('end');
    await grid.expectRowInView(LAST_ROW);

    await page.setViewportSize({ width: 900, height: 800 });
    await grid.expectRowInView(LAST_ROW);
  });

  test('a zoomed grid, which the browser lets grow less, still reaches the last row', async() => {
    // At a zoom of 2 the browser takes half the height it takes at 1, with the same pixel ratio. In Chromium and
    // WebKit these rows fit at 1.
    await grid.goto({ rows: 250000, zoom: 2 });
    await grid.selectCell(249999, 1);

    await expect.poll(() => grid.isRowWholeInHolder(249999)).toBe(true);
  });

  (['holder', 'window'] as const).forEach((scroll) => {
    test(`the headers and the rows stay in view under a dragged scrollbar, scrolled by the ${scroll}`, async() => {
      // 12,000,000px: Firefox can lay it out, but what is `position: sticky` in it stops following the scroll
      // two thirds of the way down.
      await grid.goto({ rows: 120000, scroll });
      await grid.pressScrollbar();
      await grid.scrollNativelyBy(0.9);

      await expect.poll(async() => (await grid.view()).firstWholeRow).toBeGreaterThan(100000);
      await grid.expectRowInView((await grid.view()).firstWholeRow);

      await grid.releaseScrollbar();
      await grid.expectRowInView((await grid.view()).firstWholeRow);
    });
  });

  test('a grid that shrinks back under the limit scrolls by its rows again', async() => {
    await grid.goto();
    await grid.scrollNativelyTo('end');
    await grid.expectRowInView(LAST_ROW);

    await grid.keepFirstRows(1000);
    await grid.expectRowInView(999);

    await grid.scrollRowToTop(500);
    await expect.poll(async() => (await grid.view()).firstWholeRow).toBe(500);

    expect(Math.abs(await grid.nativeScrollTop() - (await grid.view()).rowOffset)).toBeLessThanOrEqual(1);
  });

  test('a grid under the limit scrolls by its rows (control)', async() => {
    await grid.goto({ rows: 1000 });
    await grid.scrollRowToTop(500);
    await expect.poll(async() => (await grid.view()).firstWholeRow).toBe(500);

    expect(Math.abs(await grid.nativeScrollTop() - (await grid.view()).rowOffset)).toBeLessThanOrEqual(1);

    await grid.scrollNativelyTo('end');
    await grid.expectRowInView(999);
  });
});
