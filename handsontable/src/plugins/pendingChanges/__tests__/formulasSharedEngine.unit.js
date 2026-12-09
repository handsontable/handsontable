import { HyperFormula } from 'hyperformula';
import Handsontable from '../../../index';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';
import { createEngine, createFormulasGrid } from './formulasGrid';

// One engine holds every sheet, so a pending value of one sheet is visible to every formula that reads it.
describe('PendingChanges with Formulas in a workbook (SheetsBar)', () => {
  let container;
  let hot;
  let engine;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    engine = HyperFormula.buildEmpty({ licenseKey: 'internal-use-in-handsontable' });
    hot = new Handsontable(container, {
      pendingChanges: true,
      sheetsBar: {
        sheets: [
          { name: 'Data', data: [[1, '=A1*2']], settings: { formulas: { engine, sheetName: 'Data' } } },
          { name: 'Summary', data: [['=Data!A1', 7]], settings: { formulas: { engine, sheetName: 'Summary' } } },
        ],
      },
      licenseKey: TEST_LICENSE_KEY,
    });
  });

  afterEach(() => {
    hot.destroy();
    container.remove();
  });

  const pending = () => hot.getPlugin('pendingChanges');
  const sheetsBar = () => hot.getPlugin('sheetsBar');
  const engineValue = (sheetName, row, col) => engine.getCellValue({ sheet: engine.getSheetId(sheetName), row, col });

  it('leaves no pending value in the sheet the grid switched away from', () => {
    // On sheet "Data": a pending edit of A1 (committed 1).
    hot.setDataAtCell(0, 0, 5);

    expect(engineValue('Data', 0, 0)).toBe(5);
    expect(sheetsBar().setActiveSheet('Summary')).toBe(true);

    expect(engineValue('Data', 0, 0)).toBe(1);
    expect(engineValue('Data', 0, 1)).toBe(2);
    // `=Data!A1` on the sheet now shown.
    expect(hot.getDataAtCell(0, 0)).toBe(1);
    expect(pending().hasChanges()).toBe(false);
  });

  it('writes the engine once for a switch, and not again in the task after it', async() => {
    hot.setDataAtCell(0, 0, 5);

    const setCellContents = jest.spyOn(engine, 'setCellContents');

    sheetsBar().setActiveSheet('Summary');
    await Promise.resolve();

    expect(setCellContents).toHaveBeenCalledTimes(1);
    expect(engineValue('Data', 0, 0)).toBe(1);
  });

  it('shows the committed values again after a switch away and back', () => {
    hot.setDataAtCell(0, 0, 5);
    sheetsBar().setActiveSheet('Summary');
    sheetsBar().setActiveSheet('Data');

    expect(hot.getData()).toEqual([[1, 2]]);
    expect(engine.getSheetSerialized(engine.getSheetId('Data'))).toEqual([[1, '=A1*2']]);
  });

  it('keeps the pending values, in the grid and in the engine, when a listener cancels the switch', async() => {
    hot.addHook('beforeSheetTabChange', () => false);
    hot.setDataAtCell(0, 0, 5);

    const setCellContents = jest.spyOn(engine, 'setCellContents');

    expect(sheetsBar().setActiveSheet('Summary')).toBe(false);
    await Promise.resolve();

    // A switch that was cancelled before the engine was touched costs no engine write.
    expect(setCellContents).not.toHaveBeenCalled();
    expect(pending().hasChanges()).toBe(true);
    expect(engineValue('Data', 0, 0)).toBe(5);
    expect(hot.getData()).toEqual([[5, 10]]);
  });

  it('keeps the pending values when the switch is refused after its listeners ran', async() => {
    // A listener of the switch starts an edit that waits for its validator: the bar refuses the switch then.
    let release;

    hot.updateSettings({
      columns: [{}, {
        validator(value, callback) {
          release = () => callback(true);
        },
      }],
    });
    hot.setDataAtCell(0, 0, 5);
    hot.addHookOnce('beforeSheetTabChange', () => {
      hot.setDataAtCell(0, 1, 9);
    });

    expect(sheetsBar().setActiveSheet('Summary')).toBe(false);
    await Promise.resolve();

    expect(pending().getChanges().cells.map(({ newValue }) => newValue)).toEqual([5]);
    expect(engineValue('Data', 0, 0)).toBe(5);
    expect(hot.getDataAtCell(0, 0)).toBe(5);

    release?.();
  });

  it('keeps the engine on the committed values when a commit runs before the refused switch is through', async() => {
    // A write that skips the session and waits for its validator: the bar refuses the switch, and nothing pending
    // waits, so the commit goes ahead in the same task.
    let release;

    hot.updateSettings({
      columns: [{}, {
        validator(value, callback) {
          release = () => callback(true);
        },
      }],
    });
    hot.setDataAtCell(0, 0, 5);
    hot.addHookOnce('beforeSheetTabChange', () => {
      hot.setDataAtCell(0, 1, 9, 'pendingChanges.bypass');
    });

    expect(sheetsBar().setActiveSheet('Summary')).toBe(false);
    expect(pending().commit()).toBe(true);

    expect(engineValue('Data', 0, 0)).toBe(5);
    expect(hot.getSourceDataAtCell(0, 0)).toBe(5);

    await Promise.resolve();
    release?.();
    await Promise.resolve();

    expect(engineValue('Data', 0, 0)).toBe(5);
    expect(hot.getDataAtCell(0, 0)).toBe(5);
    expect(pending().hasChanges()).toBe(false);
  });
});

// A second grid and a named expression on the same engine read this grid's sheet. The engine holds one state.
describe('PendingChanges with Formulas on a shared engine', () => {
  let grid;
  let reader;
  let readerContainer;

  beforeEach(() => {
    const engine = createEngine();

    grid = createFormulasGrid({}, engine);
    engine.addNamedExpression('TOTAL', '=SUM(Data!$A$1:$A$3)');
    readerContainer = document.createElement('div');
    document.body.appendChild(readerContainer);
    reader = new Handsontable(readerContainer, {
      data: [['=Data!A1*3', '=TOTAL']],
      formulas: { engine, sheetName: 'Reader' },
      licenseKey: TEST_LICENSE_KEY,
    });
  });

  afterEach(() => {
    reader.destroy();
    readerContainer.remove();
    grid.destroy();
  });

  it('shows the other grid and a named expression the pending values while the session is open', () => {
    expect(reader.getData()).toEqual([[3, 111]]);

    grid.hot.setDataAtCell(0, 0, 5);

    expect(reader.getData()).toEqual([[15, 115]]);
    // Nothing reached the data of either grid.
    expect(grid.data[0][0]).toBe(1);
    expect(reader.getSourceData()).toEqual([['=Data!A1*3', '=TOTAL']]);
  });

  it('gives the other grid the committed values back on discard and paints it once', () => {
    grid.hot.setDataAtCell(0, 0, 5);
    grid.hot.setDataAtCell(1, 0, 50);

    const afterRender = jest.fn();
    const afterFormulasValuesUpdate = jest.fn();

    reader.addHook('afterRender', afterRender);
    reader.addHook('afterFormulasValuesUpdate', afterFormulasValuesUpdate);
    grid.pending.discard();

    expect(reader.getData()).toEqual([[3, 111]]);
    expect(afterRender).toHaveBeenCalledTimes(1);
    expect(afterFormulasValuesUpdate).toHaveBeenCalledTimes(1);
  });

  it('keeps both grids on the committed values after commit, with no engine event', () => {
    grid.hot.setDataAtCell(0, 0, 5);

    const afterFormulasValuesUpdate = jest.fn();

    reader.addHook('afterFormulasValuesUpdate', afterFormulasValuesUpdate);
    grid.pending.commit();

    expect(reader.getData()).toEqual([[15, 115]]);
    expect(grid.data[0][0]).toBe(5);
    expect(afterFormulasValuesUpdate).not.toHaveBeenCalled();
  });

  it('leaves a named expression changed during the session as it is on discard', () => {
    grid.hot.setDataAtCell(0, 0, 5);
    grid.engine.changeNamedExpression('TOTAL', '=SUM(Data!$A$1:$A$2)');

    grid.pending.discard();

    // The expression is engine state, not a cell: only the cell went back.
    expect(reader.getData()).toEqual([[3, 11]]);
  });

  it('gives the engine the committed values back when Formulas is turned off in the same update', () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    grid.hot.setDataAtCell(0, 0, 5);

    grid.hot.updateSettings({ formulas: false, pendingChanges: false });

    expect(grid.engine.getCellValue({ sheet: grid.engine.getSheetId('Data'), row: 0, col: 0 })).toBe(1);
    expect(reader.getData()).toEqual([[3, 111]]);
    expect(grid.data[0][0]).toBe(1);
    jest.restoreAllMocks();
  });

  it('gives the engine the committed values back when Formulas alone is turned off', () => {
    grid.hot.setDataAtCell(0, 0, 5);

    grid.hot.updateSettings({ formulas: false });

    expect(reader.getData()).toEqual([[3, 111]]);
    // The session goes on without the engine.
    expect(grid.pending.getChanges().cells.map(({ newValue }) => newValue)).toEqual([5]);
    expect(grid.hot.getDataAtCell(0, 0)).toBe(5);
  });

  it('gives the other grid the committed values back when the plugin is disabled', () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    grid.hot.setDataAtCell(0, 0, 5);

    grid.pending.disablePlugin();

    expect(reader.getData()).toEqual([[3, 111]]);
    jest.restoreAllMocks();
  });
});

// A row change in one grid makes the engine rewrite the formulas of every other grid that reads its sheet, and the
// Formulas plugin writes that text into the other grid's data. For the other grid that is a structural rewrite,
// whatever it holds: not a pending change of its own.
describe('PendingChanges with Formulas: a row change in another grid on the engine', () => {
  let grid;
  let reader;
  let readerContainer;
  let readerData;

  /**
   * Builds the second grid on the engine, reading the first grid's sheet.
   *
   * @param {object} engine The engine.
   * @param {object} settings Extra settings.
   * @returns {object}
   */
  function createReader(engine, settings = {}) {
    readerContainer = document.createElement('div');
    document.body.appendChild(readerContainer);
    // The array itself: `getSourceData()` reads a formula cell through the engine, which holds the new text.
    readerData = [['=Data!A1*3', '=Data!A2*2', 5]];

    return new Handsontable(readerContainer, {
      data: readerData,
      formulas: { engine, sheetName: 'Reader' },
      undoRedo: true,
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    });
  }

  afterEach(() => {
    reader?.destroy();
    readerContainer?.remove();
    grid?.destroy();
    reader = null;
    grid = null;
    jest.restoreAllMocks();
  });

  it('writes the rewritten formulas to the data of a reader with a session, and keeps its pending changes', () => {
    const engine = createEngine();

    grid = createFormulasGrid({ undoRedo: true }, engine);
    reader = createReader(engine, { pendingChanges: true });
    // A formula and a plain value pending in the reader; A1 is not held.
    reader.setDataAtCell(0, 1, '=Data!A2*4');
    reader.setDataAtCell(0, 2, 6);

    grid.hot.alter('insert_row_above', 0);

    const readerPending = reader.getPlugin('pendingChanges');

    expect(readerPending.getChanges().cells).toEqual([
      { physicalRow: 0, prop: 1, oldValue: '=Data!A3*2', newValue: '=Data!A3*4', valid: true },
      { physicalRow: 0, prop: 2, oldValue: 5, newValue: 6, valid: true },
    ]);
    // The data holds the committed values, rewritten; the grid shows the pending ones.
    expect(readerData).toEqual([['=Data!A2*3', '=Data!A3*2', 5]]);
    expect(reader.getSourceDataArray()).toEqual([['=Data!A2*3', '=Data!A3*4', 6]]);
    expect(reader.getData()).toEqual([[3, 40, 6]]);

    readerPending.discard();

    expect(readerData).toEqual([['=Data!A2*3', '=Data!A3*2', 5]]);
    expect(reader.getData()).toEqual([[3, 20, 5]]);
    expect(engine.getSheetSerialized(engine.getSheetId('Reader'))).toEqual([['=Data!A2*3', '=Data!A3*2', 5]]);

    // The grid's own discard takes the row out, and the reader's data follows it back.
    grid.pending.discard();

    expect(readerData).toEqual([['=Data!A1*3', '=Data!A2*2', 5]]);
    expect(reader.getData()).toEqual([[3, 20, 5]]);
  });

  it('leaves the reader with nothing pending when it held nothing', () => {
    const engine = createEngine();

    grid = createFormulasGrid({ undoRedo: true }, engine);
    reader = createReader(engine, { pendingChanges: true });

    grid.hot.alter('insert_row_above', 0);

    expect(reader.getPlugin('pendingChanges').hasChanges()).toBe(false);
    expect(readerData).toEqual([['=Data!A2*3', '=Data!A3*2', 5]]);
  });

  it('writes the formulas an undo of the insert rewrites back to the data of a reader with a session', () => {
    const engine = createEngine();

    grid = createFormulasGrid({ undoRedo: true }, engine);
    reader = createReader(engine, { pendingChanges: true });

    const afterStartChanges = jest.fn();

    reader.addHook('afterStartChanges', afterStartChanges);
    grid.hot.alter('insert_row_above', 0);
    grid.hot.getPlugin('undoRedo').undo();

    expect(readerData).toEqual([['=Data!A1*3', '=Data!A2*2', 5]]);
    expect(reader.getPlugin('pendingChanges').hasChanges()).toBe(false);
    expect(afterStartChanges).not.toHaveBeenCalled();
    expect(reader.getData()).toEqual([[3, 20, 5]]);
  });

  it('brings the data of a reader without a session back when the grid discards an inserted row', () => {
    const engine = createEngine();

    grid = createFormulasGrid({ undoRedo: true }, engine);
    reader = createReader(engine);
    grid.hot.alter('insert_row_above', 0);

    expect(readerData).toEqual([['=Data!A2*3', '=Data!A3*2', 5]]);

    grid.pending.discard();

    expect(readerData).toEqual([['=Data!A1*3', '=Data!A2*2', 5]]);
    expect(reader.getData()).toEqual([[3, 20, 5]]);

    // A reload from the data shows the same values.
    reader.updateSettings({});

    expect(reader.getData()).toEqual([[3, 20, 5]]);
    expect(engine.getSheetSerialized(engine.getSheetId('Reader'))).toEqual([['=Data!A1*3', '=Data!A2*2', 5]]);
  });

  it('brings the data of a reader back when the plugin is disabled with an inserted row', () => {
    const engine = createEngine();

    grid = createFormulasGrid({ undoRedo: true }, engine);
    reader = createReader(engine);
    grid.hot.alter('insert_row_above', 0);
    jest.spyOn(console, 'warn').mockImplementation(() => {});

    grid.pending.disablePlugin();

    expect(readerData).toEqual([['=Data!A1*3', '=Data!A2*2', 5]]);
    expect(reader.getData()).toEqual([[3, 20, 5]]);
  });
});
