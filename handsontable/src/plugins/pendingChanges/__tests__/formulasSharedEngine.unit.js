import { HyperFormula } from 'hyperformula';
import Handsontable from '../../../index';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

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
});
