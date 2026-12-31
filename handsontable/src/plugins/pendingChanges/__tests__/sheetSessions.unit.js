import { HyperFormula } from 'hyperformula';
import Handsontable from '../../../index';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

// The SheetsBar plugin shows one sheet at a time. Each sheet keeps its own PendingChanges session: a switch
// keeps the departing sheet's session and brings the arriving sheet's back. The formula engine holds every
// sheet as that sheet would show it.
describe('PendingChanges with SheetsBar: one session per sheet', () => {
  let container;
  let hot;
  let engine;
  let dataSheet;
  let summarySheet;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    engine = HyperFormula.buildEmpty({ licenseKey: 'internal-use-in-handsontable' });
    dataSheet = [[1, '=A1*2'], [2, '=A2*2'], [3, '=A3*2']];
    summarySheet = [['=Data!A1', 7], ['=SUM(Data!A1:A3)', 8]];
    hot = new Handsontable(container, {
      pendingChanges: true,
      undoRedo: true,
      sheetsBar: {
        sheets: [
          { name: 'Data', data: dataSheet, settings: { formulas: { engine, sheetName: 'Data' } } },
          { name: 'Summary', data: summarySheet, settings: { formulas: { engine, sheetName: 'Summary' } } },
          { name: 'Plain', data: [[1, 2]] },
        ],
      },
      licenseKey: TEST_LICENSE_KEY,
    });
  });

  afterEach(() => {
    hot?.destroy();
    container.remove();
    engine.destroy();
    jest.restoreAllMocks();
  });

  const pending = () => hot.getPlugin('pendingChanges');
  const sheetsBar = () => hot.getPlugin('sheetsBar');
  const sheetId = name => sheetsBar().getSheets().find(sheet => sheet.name === name).id;
  const engineValue = (sheetName, row, col) => engine.getCellValue({ sheet: engine.getSheetId(sheetName), row, col });
  const engineSheet = sheetName => engine.getSheetSerialized(engine.getSheetId(sheetName));
  const newValues = () => pending().getChanges().cells
    .map(({ physicalRow, prop, newValue }) => [physicalRow, prop, newValue]);

  it('keeps the session of each sheet through a switch away and back', () => {
    hot.setDataAtCell(0, 0, 5);
    sheetsBar().setActiveSheet('Summary');

    // The arriving sheet starts with a session of its own.
    expect(pending().hasChanges()).toBe(false);

    hot.setDataAtCell(0, 1, 70);

    expect(newValues()).toEqual([[0, 1, 70]]);

    sheetsBar().setActiveSheet('Data');

    expect(newValues()).toEqual([[0, 0, 5]]);
    expect(hot.getDataAtCell(0, 0)).toBe(5);
    expect(hot.getDataAtCell(0, 1)).toBe(10);
    expect(pending().isCellChanged(0, 0)).toBe(true);
    expect(hot.getCell(0, 0).classList.contains('htPendingCell')).toBe(true);
    // The data source holds the committed values.
    expect(dataSheet[0][0]).toBe(1);

    sheetsBar().setActiveSheet('Summary');

    expect(newValues()).toEqual([[0, 1, 70]]);
    expect(hot.getDataAtCell(0, 1)).toBe(70);
    expect(summarySheet[0][1]).toBe(7);
  });

  it('keeps the pending values of a sheet that is not shown in its engine sheet', () => {
    hot.setDataAtCell(0, 0, 5);

    sheetsBar().setActiveSheet('Summary');

    expect(engineValue('Data', 0, 0)).toBe(5);
    // A formula of the shown sheet reads them.
    expect(hot.getDataAtCell(0, 0)).toBe(5);
    expect(hot.getDataAtCell(1, 0)).toBe(10);
  });

  it('commits the shown sheet only', () => {
    hot.setDataAtCell(0, 0, 5);
    sheetsBar().setActiveSheet('Summary');
    hot.setDataAtCell(0, 1, 70);

    expect(pending().commit()).toBe(true);

    expect(summarySheet[0][1]).toBe(70);
    expect(dataSheet[0][0]).toBe(1);
    expect(pending().hasChanges()).toBe(false);
    expect(pending().hasChangesOnAnySheet()).toBe(true);

    sheetsBar().setActiveSheet('Data');

    expect(newValues()).toEqual([[0, 0, 5]]);
  });

  it('discards the shown sheet only, and its engine sheet only', () => {
    hot.setDataAtCell(0, 0, 5);
    sheetsBar().setActiveSheet('Summary');
    hot.setDataAtCell(0, 1, 70);
    sheetsBar().setActiveSheet('Data');

    expect(pending().discard()).toBe(true);

    expect(hot.getDataAtCell(0, 0)).toBe(1);
    expect(engineValue('Data', 0, 0)).toBe(1);
    // The other sheet keeps its pending value, in its session and in the engine.
    expect(engineValue('Summary', 0, 1)).toBe(70);
    expect(engineValue('Summary', 0, 0)).toBe(1);

    sheetsBar().setActiveSheet('Summary');

    expect(newValues()).toEqual([[0, 1, 70]]);
    expect(hot.getData()).toEqual([[1, 70], [6, 8]]);
  });

  it('follows a pending cell of another sheet before and after it is committed or discarded', () => {
    hot.setDataAtCell(0, 0, 5);
    sheetsBar().setActiveSheet('Summary');

    expect(hot.getData()).toEqual([[5, 7], [10, 8]]);

    sheetsBar().setActiveSheet('Data');
    pending().commit();
    sheetsBar().setActiveSheet('Summary');

    expect(hot.getData()).toEqual([[5, 7], [10, 8]]);

    sheetsBar().setActiveSheet('Data');
    hot.setDataAtCell(1, 0, 20);
    sheetsBar().setActiveSheet('Summary');

    expect(hot.getData()).toEqual([[5, 7], [28, 8]]);

    sheetsBar().setActiveSheet('Data');
    pending().discard();
    sheetsBar().setActiveSheet('Summary');

    expect(hot.getData()).toEqual([[5, 7], [10, 8]]);
    expect(dataSheet).toEqual([[5, '=A1*2'], [2, '=A2*2'], [3, '=A3*2']]);
  });

  it('keeps inserted and marked rows of a sheet that is not shown, and commits them on return', () => {
    hot.alter('insert_row_above', 0);
    hot.setDataAtCell(0, 0, 100);
    hot.alter('remove_row', 3);

    expect(pending().getChanges().insertedRows).toEqual([0]);
    expect(pending().getChanges().removedRows).toEqual([3]);

    sheetsBar().setActiveSheet('Summary');
    sheetsBar().setActiveSheet('Data');

    expect(pending().getChanges().insertedRows).toEqual([0]);
    expect(pending().getChanges().removedRows).toEqual([3]);
    // jsdom renders the first rows only.
    expect(hot.getCell(0, 0).classList.contains('htPendingRow')).toBe(true);
    expect(hot.getCellMeta(3, 0).readOnly).toBe(true);

    expect(pending().commit()).toBe(true);

    expect(dataSheet).toEqual([[100, null], [1, '=A2*2'], [2, '=A3*2']]);
    expect(hot.getDataAtCol(1)).toEqual([null, 2, 4]);
    expect(engineSheet('Data')).toEqual([[100], [1, '=A2*2'], [2, '=A3*2']]);
  });

  it('hides a marked row again on return with removed: \'hide\'', () => {
    hot.updateSettings({ pendingChanges: { removed: 'hide' } });
    hot.alter('remove_row', 1);

    expect(hot.rowIndexMapper.isHidden(1)).toBe(true);

    sheetsBar().setActiveSheet('Summary');
    sheetsBar().setActiveSheet('Data');

    expect(pending().getChanges().removedRows).toEqual([1]);
    expect(hot.rowIndexMapper.isHidden(1)).toBe(true);
    expect(hot.countRenderedRows()).toBe(2);
  });

  it('keeps the pending values in the engine through a sheet without formulas', () => {
    hot.setDataAtCell(0, 0, 5);
    sheetsBar().setActiveSheet('Plain');

    // Formulas is off on this sheet: the engine is not bound to the grid, and still holds the pending value.
    expect(engineValue('Data', 0, 0)).toBe(5);

    sheetsBar().setActiveSheet('Summary');

    expect(hot.getDataAtCell(0, 0)).toBe(5);

    sheetsBar().setActiveSheet('Data');

    expect(newValues()).toEqual([[0, 0, 5]]);
    expect(hot.getDataAtCell(0, 1)).toBe(10);
  });

  it('drops the session of a removed sheet with a warning', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    hot.setDataAtCell(0, 0, 5);
    sheetsBar().setActiveSheet('Summary');

    expect(pending().hasChangesOnAnySheet()).toBe(true);

    sheetsBar().removeSheet(sheetId('Data'));

    expect(pending().hasChangesOnAnySheet()).toBe(false);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('removed'));
  });

  it('keeps the session of a sheet that is renamed or moved', () => {
    hot.setDataAtCell(0, 0, 5);
    sheetsBar().setActiveSheet('Summary');

    sheetsBar().renameSheet(sheetId('Data'), 'Inputs');
    sheetsBar().moveSheetToIndex(sheetId('Inputs'), 1);
    sheetsBar().setActiveSheet('Inputs');

    expect(newValues()).toEqual([[0, 0, 5]]);
    expect(hot.getDataAtCell(0, 1)).toBe(10);
  });

  it('writes the committed formula text of a rename to the data source, and holds nothing pending for it', () => {
    const afterChange = jest.fn();

    sheetsBar().setActiveSheet('Summary');
    hot.addHook('afterChange', afterChange);

    sheetsBar().renameSheet(sheetId('Data'), 'Inputs');

    expect(pending().hasChanges()).toBe(false);
    expect(summarySheet[0][0]).toBe('=Inputs!A1');
    expect(summarySheet[1][0]).toBe('=SUM(Inputs!A1:A3)');
    expect(hot.getDataAtCell(0, 0)).toBe(1);
    // The rename's changes reached the data source, so they are reported at once.
    expect(afterChange).toHaveBeenCalledTimes(1);
    expect(afterChange.mock.calls[0][0].map(([row, column, , value]) => [row, column, value]))
      .toEqual([[0, 0, '=Inputs!A1'], [1, 0, '=SUM(Inputs!A1:A3)']]);
    expect(afterChange.mock.calls[0][1]).toBe('SheetsBar.api.rename');
  });

  it('keeps a pending value over a formula whose sheet is renamed, and discards to the renamed text', () => {
    sheetsBar().setActiveSheet('Summary');
    hot.setDataAtCell(0, 0, 50);

    sheetsBar().renameSheet(sheetId('Data'), 'Inputs');

    expect(newValues()).toEqual([[0, 0, 50]]);
    expect(pending().getChanges().cells[0].oldValue).toBe('=Inputs!A1');
    // The grid and the engine keep the pending value: the rename wrote the saved formula into the engine.
    expect(hot.getDataAtCell(0, 0)).toBe(50);
    expect(engineValue('Summary', 0, 0)).toBe(50);

    pending().discard();

    expect(hot.getDataAtCell(0, 0)).toBe(1);
    expect(summarySheet[0][0]).toBe('=Inputs!A1');
  });

  it('renames the sheet in the pending formula text of the sheet shown', () => {
    sheetsBar().setActiveSheet('Summary');
    hot.setDataAtCell(0, 1, '=Data!A2+1');

    sheetsBar().renameSheet(sheetId('Data'), 'Inputs');

    expect(newValues()).toEqual([[0, 1, '=Inputs!A2+1']]);
    expect(hot.getDataAtCell(0, 1)).toBe(3);

    pending().commit();

    expect(summarySheet[0][1]).toBe('=Inputs!A2+1');
    expect(hot.getDataAtCell(0, 1)).toBe(3);
  });

  it('renames the sheet in the pending formula text of a sheet that is not shown', () => {
    sheetsBar().setActiveSheet('Summary');
    hot.setDataAtCell(0, 1, '=Data!A2+1');
    sheetsBar().setActiveSheet('Plain');

    sheetsBar().renameSheet(sheetId('Data'), 'Inputs');
    sheetsBar().setActiveSheet('Summary');

    expect(newValues()).toEqual([[0, 1, '=Inputs!A2+1']]);
    expect(pending().getChanges().cells[0].oldValue).toBe(7);

    pending().commit();

    expect(summarySheet[0][1]).toBe('=Inputs!A2+1');
    expect(hot.getDataAtCell(0, 1)).toBe(3);
  });

  it('quotes the new name in pending formula text when a formula cannot read it without quotes', () => {
    sheetsBar().setActiveSheet('Summary');
    hot.setDataAtCell(0, 1, '=Data!A2+1');

    sheetsBar().renameSheet(sheetId('Data'), 'My Inputs');

    expect(newValues()).toEqual([[0, 1, '=\'My Inputs\'!A2+1']]);
  });

  it('lets only the sheets bar\'s own rename sources through', () => {
    sheetsBar().setActiveSheet('Summary');

    hot.setDataAtCell(0, 1, 70, 'SheetsBar.custom.rename');

    expect(newValues()).toEqual([[0, 1, 70]]);
    expect(summarySheet[0][1]).toBe(7);
  });

  it('drops the sessions of the sheets a new workbook replaces', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    hot.setDataAtCell(0, 0, 5);
    sheetsBar().setActiveSheet('Summary');
    hot.setDataAtCell(0, 1, 70);
    sheetsBar().setActiveSheet('Plain');

    hot.updateSettings({ sheetsBar: { sheets: [{ name: 'X', data: [[1]] }, { name: 'Y', data: [[2]] }] } });

    expect(pending().hasChangesOnAnySheet()).toBe(false);
    // One warning for the whole workbook, and it names what happened.
    expect(warn.mock.calls.filter(([message]) => String(message).includes('PendingChanges'))).toEqual([
      [expect.stringContaining('The sheets of the sheets bar were replaced')],
    ]);
  });

  it('drops the sessions of the sheets a new workbook replaces, hasChangesOnAnySheet() included', () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    hot.setDataAtCell(0, 0, 5);
    sheetsBar().setActiveSheet('Plain');

    expect(pending().hasChangesOnAnySheet()).toBe(true);

    hot.updateSettings({ sheetsBar: { sheets: [{ name: 'X', data: [[1]] }, { name: 'Y', data: [[2]] }] } });

    expect(pending().hasChangesOnAnySheet()).toBe(false);
  });

  it('drops the sessions of the sheets that are not shown when the sheets bar is turned off', () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    hot.setDataAtCell(0, 0, 5);
    sheetsBar().setActiveSheet('Plain');

    hot.updateSettings({ sheetsBar: false });

    expect(pending().hasChangesOnAnySheet()).toBe(false);
  });

  it('gives a duplicate a copy of the session, committed on its own', () => {
    hot.setDataAtCell(0, 0, 5);

    const copy = sheetsBar().duplicateSheet(sheetId('Data'));

    sheetsBar().setActiveSheet(copy.id);

    expect(newValues()).toEqual([[0, 0, 5]]);
    expect(hot.getDataAtCell(0, 1)).toBe(10);

    pending().commit();

    expect(sheetsBar().getSheetData(copy.id)[0][0]).toBe(5);
    expect(dataSheet[0][0]).toBe(1);

    sheetsBar().setActiveSheet('Data');

    expect(newValues()).toEqual([[0, 0, 5]]);
  });

  it('starts the undo history over on a switch and keeps the pending values', () => {
    const undoRedo = hot.getPlugin('undoRedo');

    hot.setDataAtCell(0, 0, 5);
    sheetsBar().setActiveSheet('Summary');
    sheetsBar().setActiveSheet('Data');

    expect(undoRedo.isUndoAvailable()).toBe(false);

    hot.setDataAtCell(1, 0, 20);
    undoRedo.undo();

    expect(newValues()).toEqual([[0, 0, 5]]);

    // A commit after the return is one step, which un-commits what it committed.
    pending().commit();
    undoRedo.undo();

    expect(dataSheet[0][0]).toBe(1);
    expect(pending().hasChanges()).toBe(false);
  });

  it('ends every session when the plugin is turned off', () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    hot.setDataAtCell(0, 0, 5);
    sheetsBar().setActiveSheet('Summary');
    hot.setDataAtCell(0, 1, 70);

    hot.updateSettings({ pendingChanges: false });

    expect(summarySheet[0][1]).toBe(7);
    expect(hot.getDataAtCell(0, 1)).toBe(7);
    // The sheet that is not shown gets its committed values back in the engine too.
    expect(engineValue('Data', 0, 0)).toBe(1);
    expect(hot.getDataAtCell(0, 0)).toBe(1);

    hot.updateSettings({ pendingChanges: true });

    expect(pending().hasChangesOnAnySheet()).toBe(false);

    sheetsBar().setActiveSheet('Data');

    expect(pending().hasChanges()).toBe(false);
    expect(hot.getDataAtCell(0, 0)).toBe(1);
  });

  it('ends only the shown sheet\'s session on loadData()', () => {
    hot.setDataAtCell(0, 0, 5);
    sheetsBar().setActiveSheet('Summary');
    hot.setDataAtCell(0, 1, 70);

    hot.loadData([['=Data!A1', 9], [null, null]]);

    expect(pending().hasChanges()).toBe(false);
    expect(pending().hasChangesOnAnySheet()).toBe(true);

    sheetsBar().setActiveSheet('Data');

    expect(newValues()).toEqual([[0, 0, 5]]);
  });

  it('tells whether any sheet holds pending changes', () => {
    expect(pending().hasChangesOnAnySheet()).toBe(false);

    hot.setDataAtCell(0, 0, 5);

    expect(pending().hasChangesOnAnySheet()).toBe(true);

    sheetsBar().setActiveSheet('Summary');

    expect(pending().hasChanges()).toBe(false);
    expect(pending().hasChangesOnAnySheet()).toBe(true);

    sheetsBar().setActiveSheet('Data');
    pending().discard();

    expect(pending().hasChangesOnAnySheet()).toBe(false);
  });
});

// Without Formulas the sessions are kept the same way.
describe('PendingChanges with SheetsBar and no formulas', () => {
  let container;
  let hot;

  afterEach(() => {
    hot?.destroy();
    container.remove();
  });

  it('drops the kept session of a sheet whose data the host replaced while it was not shown', () => {
    container = document.createElement('div');
    document.body.appendChild(container);

    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    hot = new Handsontable(container, {
      data: [[1, 2], [3, 4]],
      pendingChanges: true,
      sheetsBar: true,
      licenseKey: TEST_LICENSE_KEY,
    });

    const sheetsBar = hot.getPlugin('sheetsBar');
    const first = sheetsBar.getSheets()[0].id;

    hot.setDataAtCell(0, 0, 10);
    sheetsBar.addSheet();
    sheetsBar.setActiveSheet(sheetsBar.getSheets()[1].id);
    // The grid's own data goes to the sheet it was built from, which is not shown.
    hot.updateSettings({ data: [[7, 8], [9, 0]] });
    sheetsBar.setActiveSheet(first);

    expect(hot.getDataAtCell(0, 0)).toBe(7);
    expect(hot.getPlugin('pendingChanges').hasChanges()).toBe(false);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('was replaced while the sheet was not shown'));
    warn.mockRestore();
  });

  it('keeps a pending edit across a switch', () => {
    container = document.createElement('div');
    document.body.appendChild(container);

    const first = [[1, 2], [3, 4]];

    hot = new Handsontable(container, {
      pendingChanges: true,
      sheetsBar: { sheets: [{ name: 'A', data: first }, { name: 'B', data: [[9]] }] },
      licenseKey: TEST_LICENSE_KEY,
    });
    hot.setDataAtCell(1, 1, 40);
    hot.getPlugin('sheetsBar').setActiveSheet('B');
    hot.getPlugin('sheetsBar').setActiveSheet('A');

    expect(hot.getDataAtCell(1, 1)).toBe(40);
    expect(first[1][1]).toBe(4);

    hot.getPlugin('pendingChanges').commit();

    expect(first[1][1]).toBe(40);
  });
});
