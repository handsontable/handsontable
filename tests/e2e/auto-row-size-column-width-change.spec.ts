import { test, expect, THEMES_TAG } from '../fixtures/test';
import { AutoRowSizeColumnWidthChangePage } from '../fixtures/pages/AutoRowSizeColumnWidthChangePage';

/**
 * AutoRowSize measures the rows at the widths of the columns, so a new width makes every row taller or
 * shorter. Two things went wrong then. The rows above the view grew under an unchanged scroll position, so
 * the grid moved to rows far above the ones the user was on. And with `stretchH` the rows were measured
 * before the columns were stretched, so the row headers stood off their rows after the grid got narrower,
 * and the rows off the screen kept a wrong height after the first render and after a data load.
 */
test.describe('AutoRowSize: columns that change width', { tag: THEMES_TAG }, () => {
  const STRETCHED = { colWidths: [60, 60, 60, 40], width: '100%' };
  // The base widths and the row header fit, and nothing is left to stretch the last column with.
  const NARROW_HOST = 280;

  let grid: AutoRowSizeColumnWidthChangePage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new AutoRowSizeColumnWidthChangePage(page, theme, bundle);
    await grid.goto();
  });

  /**
   * Asserts that every row wraps, is stored at the height it is drawn at, and is level with its header.
   */
  async function expectWrappedRows(): Promise<void> {
    const oneLine = await grid.oneLineHeight();
    const { headerOffset, storedHeights, drawnHeights } = await grid.state();

    expect(headerOffset).toBe(0);
    expect(drawnHeights).toHaveLength(1);
    expect(drawnHeights[0]).toBeGreaterThan(oneLine);
    expect(storedHeights).toEqual(drawnHeights);
  }

  /**
   * Asserts that every row holds one line and is level with its header.
   */
  async function expectOneLineRows(): Promise<void> {
    const { headerOffset, storedHeights } = await grid.state();

    expect(headerOffset).toBe(0);
    expect(storedHeights).toEqual([await grid.oneLineHeight()]);
  }

  test('keeps the first row in view when a column is dragged narrower', async() => {
    await grid.build({
      rows: 5000,
      text: 'some words that can wrap when narrow',
      settings: { colWidths: [50, 50, 50, 300], width: 550, manualColumnResize: true },
    });
    await grid.scrollToRow(3000);

    await grid.dragLastColumnEdge(-240);

    expect((await grid.state()).firstRow).toBe(3000);

    await grid.waitUntilMeasured();
    await expect.poll(async() => (await grid.state()).firstRow).toBe(3000);
    await expectWrappedRows();

    // The first draw after the resize used to be the one that lost the row.
    await grid.wheel(10);

    expect((await grid.state()).firstRow).toBe(3000);
  });

  for (const { rows, firstRow } of [{ rows: 5000, firstRow: 3000 }, { rows: 400, firstRow: 300 }]) {
    test(`keeps the first row in view when an application measures ${rows} rows again`, async() => {
      await grid.build({
        rows,
        text: 'some words that can wrap when narrow',
        settings: { colWidths: [50, 50, 50, 300], width: 550 },
      });
      await grid.scrollToRow(firstRow);
      await grid.setColumnWidths([50, 50, 50, 60]);
      await grid.scrollToRow(firstRow);

      await grid.measureAllRows();

      await expect.poll(async() => (await grid.state()).firstRow).toBe(firstRow);
      await expectWrappedRows();
    });
  }

  test('keeps the first row in view when a column is dragged narrower under frozen rows', async() => {
    await grid.build({
      rows: 5000,
      text: 'some words that can wrap when narrow',
      settings: { colWidths: [50, 50, 50, 300], width: 550, manualColumnResize: true, fixedRowsTop: 2 },
    });
    await grid.scrollToRow(3000);

    await grid.dragLastColumnEdge(-240);

    expect((await grid.state()).firstRow).toBe(3000);
    expect((await grid.state()).headerOffset).toBe(0);

    await grid.waitUntilMeasured();
    await expect.poll(async() => (await grid.state()).firstRow).toBe(3000);
    await expectWrappedRows();
  });

  test('keeps the first row in view when an application measures rows that a stylesheet made taller', async() => {
    await grid.build({ rows: 5000, settings: { colWidths: 100, width: 550 } });
    await grid.scrollToRow(3000);

    await grid.makeLinesTaller();
    await grid.measureAllRows();

    await expect.poll(async() => (await grid.state()).firstRow).toBe(3000);
    await expectWrappedRows();
  });

  for (const stretchH of ['last', 'all'] as const) {
    test(`stretchH "${stretchH}": measures the rows again when the grid changes width`, async() => {
      await grid.build({ rows: 300, settings: { ...STRETCHED, stretchH } });

      await grid.setHostWidth(NARROW_HOST);
      await expectWrappedRows();

      await grid.setHostWidth(1000);
      await expectOneLineRows();
    });

    test(`stretchH "${stretchH}": measures the first data and the loaded data at the stretched widths`, async() => {
      await grid.build({ rows: 700, settings: { ...STRETCHED, stretchH } });
      await expectOneLineRows();

      await grid.loadData(800);
      await expectOneLineRows();
    });
  }

  for (const fixedRowsTop of [0, 2]) {
    test(`keeps the first row in view when a stretched grid gets narrower (${fixedRowsTop} frozen rows)`, async() => {
      await grid.build({ rows: 3000, settings: { ...STRETCHED, stretchH: 'last', fixedRowsTop } });
      await grid.scrollToRow(2000);

      await grid.setHostWidth(NARROW_HOST);

      expect((await grid.state()).firstRow).toBe(2000);
      await expectWrappedRows();

      await grid.setHostWidth(1000);

      expect((await grid.state()).firstRow).toBe(2000);
      await expectOneLineRows();
    });
  }

  test('measures rows that were trimmed while a column changed its width', async() => {
    await grid.build({
      rows: 1500,
      text: 'some words that can wrap when narrow',
      settings: { colWidths: [50, 50, 50, 300], width: 550, manualColumnResize: true, trimRows: true },
    });
    await grid.trimFirstRows(1200);
    await grid.dragLastColumnEdge(-240);
    await grid.waitUntilMeasured();

    await grid.untrimRows();

    await expectWrappedRows();
  });

  test('scrolls to the row an application asks for in the same batch as the data', async() => {
    await grid.build({ rows: 450, text: 'x\ny\nz', settings: { ...STRETCHED, stretchH: 'last' } });

    await grid.loadDataAndScrollInBatch(450, 300);

    expect((await grid.state()).firstRow).toBe(300);
    await expectWrappedRows();
  });

  test('keeps the first row in view when an application loads data and measures it in one batch', async() => {
    await grid.build({ rows: 700, settings: { ...STRETCHED, stretchH: 'last' } });
    await grid.scrollToRow(300);

    await grid.loadDataAndMeasureInBatch(700);

    expect((await grid.state()).firstRow).toBe(300);
    await expectOneLineRows();
  });

  test('measures every row at the last of many widths that follow each other', async() => {
    await grid.build({ rows: 5000, settings: { ...STRETCHED, stretchH: 'last' } });

    // The row header, the other columns and the text leave room for one line only in the last step.
    await grid.setFirstColumnWidthsWhileMeasuring([760, 770, 780, 790, 60]);

    await expectOneLineRows();
  });

  test('keeps the first row in view when the grid is hidden while its rows are measured', async() => {
    await grid.build({ rows: 3000, settings: { ...STRETCHED, stretchH: 'last' } });
    await grid.scrollToRow(2000);

    await grid.setHostWidthAndHideWhileMeasuring(NARROW_HOST);

    await expect.poll(async() => (await grid.state()).firstRow).toBe(2000);
    await expectWrappedRows();
  });

  test('measures the rows again when the grid gets narrower while the columns are measured', async() => {
    // AutoColumnSize measures 50 columns at once at least, and leaves the rest to idle tasks.
    const columns = 120;
    const baseWidth = 5 * (columns - 1);

    await grid.build({
      rows: 700,
      columns,
      settings: {
        width: '100%',
        stretchH: 'last',
        colWidths: [...Array(columns - 1).fill(5), 40],
        autoColumnSize: { syncLimit: 0 },
      },
    });

    await grid.setHostWidthWhileMeasuringColumns(baseWidth + 100);

    await expectWrappedRows();
  });

  test('does not measure the rows again in a render that changes no width', async() => {
    await grid.build({ rows: 700, settings: { ...STRETCHED, stretchH: 'last' } });

    expect(await grid.renderUnchanged()).toEqual({ measuring: false, renders: 1 });
  });
});
