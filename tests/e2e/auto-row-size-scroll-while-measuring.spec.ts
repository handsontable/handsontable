import { test, expect, THEMES_TAG } from '../fixtures/test';
import { AutoRowSizeScrollWhileMeasuringPage } from '../fixtures/pages/AutoRowSizeScrollWhileMeasuringPage';

/**
 * AutoRowSize measures the rows past `syncLimit` in idle tasks. A grid that moved far ahead during that time
 * drew rows nobody had measured: their headers took the default height while the rows grew to their text, so
 * the two drifted apart and stayed so. And the heights measured above the viewport moved every row below
 * them under an unchanged scroll position, so the next draw showed rows far above the ones the user was on.
 *
 * The fixture holds the idle tasks, so each test moves the grid while the plugin is measuring and decides
 * when it goes on. Every third row is three lines tall.
 */
test.describe('AutoRowSize: scrolling while the rows are measured', { tag: THEMES_TAG }, () => {
  const ROWS = 3000;
  const LAST_ROW = ROWS - 1;
  // The row above it is three lines tall, so a target placed from the default heights lands below the top.
  const TARGET_ROW = 2002;

  let grid: AutoRowSizeScrollWhileMeasuringPage;

  /**
   * Waits until every row in view is level with its header and the given row is the first one.
   *
   * @param {number} row The row, as the index of its data.
   * @param {boolean} measuring Whether the plugin is expected to be measuring still.
   */
  async function expectFirstRow(row: number, measuring: boolean): Promise<void> {
    await expect.poll(async() => {
      const { headerOffset, firstRow, measuring: isMeasuring } = await grid.drawnState();

      return { headerOffset, firstRow, measuring: isMeasuring };
    }).toEqual({ headerOffset: 0, firstRow: row, measuring });
  }

  /**
   * Waits until every row in view is level with its header and the given row is the last whole one, while the
   * plugin is measuring.
   *
   * @param {number} row The row, as the index of its data.
   */
  async function expectLastWholeRow(row: number): Promise<void> {
    await expect.poll(() => grid.drawnState())
      .toMatchObject({ headerOffset: 0, lastWholeRow: row, measuring: true });
  }

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new AutoRowSizeScrollWhileMeasuringPage(page, theme, bundle);
    await grid.goto();
  });

  test('draws the target of scrollViewportTo() level with its header while measuring', async() => {
    await grid.build({ rows: ROWS }, { scrollToRow: TARGET_ROW });

    await expectFirstRow(TARGET_ROW, true);
  });

  test('keeps the target of scrollViewportTo() in place once the rows are measured', async() => {
    await grid.build({ rows: ROWS }, { scrollToRow: TARGET_ROW });
    await grid.finishMeasuring();

    await expectFirstRow(TARGET_ROW, false);

    // The next draw used to be the one that lost the row.
    await grid.wheel(100);

    const { headerOffset, firstRow } = await grid.drawnState();

    expect(headerOffset).toBe(0);
    expect(firstRow).toBeGreaterThan(TARGET_ROW);
    expect(firstRow).toBeLessThan(TARGET_ROW + 10);
  });

  test('keeps the rows level with their headers after the scrollbar jumps ahead', async() => {
    await grid.build({ rows: ROWS }, { scrollTop: 50000 });

    const { scrollTop, row: firstRow } = await grid.rowAtScrollPosition();

    expect(scrollTop).toBe(50000);
    await expectFirstRow(firstRow, true);

    const { lastWholeRow } = await grid.drawnState();

    expect(await grid.reportedLastWholeRow()).toBe(lastWholeRow);

    await grid.finishMeasuring();
    await expectFirstRow(firstRow, false);
  });

  test('shows the last row whole when it is selected while measuring', async() => {
    await grid.build({ rows: ROWS }, { selectRow: LAST_ROW });

    await expect.poll(() => grid.drawnState())
      .toMatchObject({ headerOffset: 0, lastWholeRow: LAST_ROW, measuring: true });

    await grid.finishMeasuring();
    await expect.poll(() => grid.drawnState())
      .toMatchObject({ headerOffset: 0, lastWholeRow: LAST_ROW, measuring: false });
  });

  test('keeps the selected row in view when ArrowDown is pressed while measuring', async({ page }) => {
    await grid.build({ rows: ROWS }, { selectRow: TARGET_ROW });

    for (let step = 1; step <= 15; step++) {
      await grid.runIdleTasks(2);
      await page.keyboard.press('ArrowDown');

      // The row under the selection is whole, and every row is level with its header.
      await expect.poll(async() => {
        const { headerOffset, firstRow, lastWholeRow } = await grid.drawnState();
        const row = await grid.selectedRow();

        return { headerOffset, row, inView: row >= firstRow && row <= lastWholeRow };
      }).toEqual({ headerOffset: 0, row: TARGET_ROW + step, inView: true });
    }

    expect((await grid.drawnState()).measuring).toBe(true);
  });

  test('keeps the rows the user wheeled to while measuring', async() => {
    await grid.build({ rows: ROWS }, { scrollToRow: TARGET_ROW });
    await grid.runIdleTasks(10);
    await grid.wheel(400);

    const { firstRow } = await grid.drawnState();

    expect(firstRow).toBeGreaterThan(TARGET_ROW);
    await expectFirstRow(firstRow, true);

    await grid.finishMeasuring();
    await expectFirstRow(firstRow, false);
  });

  test('draws the frozen bottom rows level with their headers while measuring', async() => {
    await grid.build({ rows: ROWS, settings: { fixedRowsBottom: 3 } }, { scrollToRow: TARGET_ROW });

    await expect.poll(() => grid.drawnState())
      .toMatchObject({ headerOffset: 0, bottomHeaderOffset: 0, measuring: true });
  });

  test('moves nothing while the renders are held, and keeps the row once they resume', async() => {
    await grid.build({ rows: ROWS }, { scrollToRow: TARGET_ROW });
    await expectFirstRow(TARGET_ROW, true);

    await grid.suspendRender();
    await grid.finishMeasuring();
    await expectFirstRow(TARGET_ROW, false);

    await grid.resumeRender();
    await expectFirstRow(TARGET_ROW, false);
    // The heights measured meanwhile are in use: a three-line row far from the viewport has its own.
    expect(await grid.rowHeight(1500)).toBeGreaterThan(await grid.rowHeight(1501));
  });

  test('keeps the row when a row is inserted after the measuring ended while the renders are held', async() => {
    await grid.build({ rows: ROWS }, { scrollToRow: TARGET_ROW });
    await expectFirstRow(TARGET_ROW, true);

    await grid.suspendRender();
    await grid.finishMeasuring();
    // Below the rows in view, so none of them moves. The sums of the row heights are out of date from here on.
    await grid.insertRowAbove(LAST_ROW);
    await grid.resumeRender();

    await expectFirstRow(TARGET_ROW, false);
  });

  test('keeps the target of a scroll made right before the renders resume', async() => {
    await grid.build({ rows: ROWS });
    await grid.suspendRender();
    await grid.finishMeasuring();
    await grid.scrollToRowAndResumeRender(TARGET_ROW);

    await expectFirstRow(TARGET_ROW, false);
  });

  test('keeps the target below the frozen top rows once the rows are measured', async() => {
    await grid.build({ rows: ROWS, settings: { fixedRowsTop: 4 } }, { scrollToRow: TARGET_ROW });
    await expectFirstRow(TARGET_ROW, true);

    await grid.finishMeasuring();
    await expectFirstRow(TARGET_ROW, false);
  });

  test('shows the target whole when its screen holds more rows than the one it left', async() => {
    // Rows of eight lines at the top, so few of them are drawn, and rows of two lines around the target.
    const data = Array.from({ length: ROWS }, (_, row) => [row, Array(row < 100 ? 8 : 2).fill('x').join('\n'), 'c']);

    await grid.build({ rows: ROWS, settings: { data } }, { scrollToRowAtBottom: TARGET_ROW });

    await expectLastWholeRow(TARGET_ROW);
  });

  test('shows the target whole when the rows right above it are hidden', async() => {
    const rows = Array.from({ length: 60 }, (_, index) => TARGET_ROW - 1 - index);

    await grid.build({ rows: ROWS, settings: { hiddenRows: { rows } } }, { scrollToRowAtBottom: TARGET_ROW });

    await expectLastWholeRow(TARGET_ROW);
  });

  test('draws a row edited after it was measured level with its header', async() => {
    await grid.build({ rows: ROWS });
    // Enough to measure past the row, and not all of them.
    await grid.runIdleTasks(45);
    await grid.writeLines(TARGET_ROW, 6);
    await grid.scrollToRowAtBottom(TARGET_ROW);

    await expectLastWholeRow(TARGET_ROW);
  });

  test('keeps the row in place and the measured heights when measuring starts again', async() => {
    await grid.build({ rows: ROWS }, { scrollToRow: TARGET_ROW });

    for (let restart = 0; restart < 3; restart++) {
      await grid.runIdleTasks(20);
      await grid.measureAgain();
      await expectFirstRow(TARGET_ROW, true);
    }

    // Reached by the idle tasks alone, and never on the screen.
    expect(await grid.rowHeight(900)).toBeGreaterThan(await grid.rowHeight(901));

    await grid.finishMeasuring();
    await expectFirstRow(TARGET_ROW, false);
  });

  test('keeps each measured height on its row when a row is inserted while measuring', async() => {
    await grid.build({ rows: ROWS }, { scrollToRow: TARGET_ROW });
    await grid.runIdleTasks(20);
    await grid.insertRowAbove(5);
    await grid.finishMeasuring();

    await expect.poll(async() => {
      const { headerOffset, measuring } = await grid.drawnState();

      return { headerOffset, measuring };
    }).toEqual({ headerOffset: 0, measuring: false });

    // The row with three lines moved from 900 to 901.
    const tall = await grid.rowHeight(901);

    expect(tall).toBeGreaterThan(await grid.rowHeight(900));
    expect(await grid.rowHeight(902)).toBe(await grid.rowHeight(900));
  });

  test('sizes the scroll range from the measured rows, with one render', async() => {
    await grid.build({ rows: ROWS });

    const before = await grid.renderCount();
    const rangeBefore = await grid.scrollRange();

    await grid.finishMeasuring();
    await expectFirstRow(0, false);

    // Every third row gained what the first one has over the second. The first 100 rows were measured at once.
    const gain = await grid.rowHeight(ROWS - 3) - await grid.rowHeight(ROWS - 2);
    const range = await grid.scrollRange();

    expect(gain).toBeGreaterThan(0);
    expect(range - rangeBefore).toBeGreaterThan(gain * 900);
    expect(range - rangeBefore).toBeLessThanOrEqual(gain * 1000);
    expect(await grid.renderCount()).toBe(before + 1);
  });

  test('renders nothing more when every row has the default height', async() => {
    await grid.build({ rows: ROWS, equalRows: true }, { scrollToRow: TARGET_ROW });
    await expectFirstRow(TARGET_ROW, true);

    const before = await grid.renderCount();

    await grid.finishMeasuring();
    await expectFirstRow(TARGET_ROW, false);
    expect(await grid.renderCount()).toBe(before);
  });
});
