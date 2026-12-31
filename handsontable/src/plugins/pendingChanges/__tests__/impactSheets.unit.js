import { HyperFormula } from 'hyperformula';
import Handsontable from '../../../index';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

// With the SheetsBar plugin each sheet keeps its own session, and the formula engine holds every sheet as it
// would show it. A formula on another sheet that reads a pending cell shows the impact when its sheet is shown.
describe('PendingChanges impact with SheetsBar', () => {
  let container;
  let hot;
  let engine;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    engine = HyperFormula.buildEmpty({ licenseKey: 'internal-use-in-handsontable' });
    hot = new Handsontable(container, {
      pendingChanges: { showImpact: true },
      sheetsBar: {
        sheets: [
          { name: 'Data',
            data: [[1, '=A1*2'], [2, '=A2*2'], [3, '=A3*2']],
            settings: { formulas: { engine, sheetName: 'Data' } } },
          { name: 'Summary',
            data: [['=Data!A1', 7], ['=SUM(Data!A1:A3)', 8]],
            settings: { formulas: { engine, sheetName: 'Summary' } } },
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
  const affected = () => pending().getChanges().affected;

  it('shows the impact on a formula of another sheet when that sheet is shown', () => {
    hot.setDataAtCell(0, 0, 5);

    expect(affected()).toEqual([{ physicalRow: 0, prop: 1, oldValue: 2, newValue: 10 }]);

    sheetsBar().setActiveSheet('Summary');

    expect(pending().hasChanges()).toBe(false);
    expect(affected()).toEqual([
      { physicalRow: 0, prop: 0, oldValue: 1, newValue: 5 },
      { physicalRow: 1, prop: 0, oldValue: 6, newValue: 10 },
    ]);
  });

  it('shows the committed value of a date cell of another sheet as the grid shows a date', () => {
    hot.destroy();
    hot = new Handsontable(container, {
      pendingChanges: { showImpact: true },
      sheetsBar: {
        sheets: [
          { name: 'Data', data: [[1]], settings: { formulas: { engine, sheetName: 'Data' } } },
          { name: 'Dates',
            data: [['=DATE(2024,1,1)+Data!A1']],
            settings: { formulas: { engine, sheetName: 'Dates' }, columns: [{ type: 'date' }] } },
        ],
      },
      licenseKey: TEST_LICENSE_KEY,
    });
    sheetsBar().setActiveSheet('Dates');

    const committed = hot.getDataAtCell(0, 0);

    sheetsBar().setActiveSheet('Data');
    hot.setDataAtCell(0, 0, 5);
    sheetsBar().setActiveSheet('Dates');

    expect(typeof committed).toBe('string');
    expect(affected()).toEqual([{ physicalRow: 0, prop: 0, oldValue: committed, newValue: hot.getDataAtCell(0, 0) }]);
  });

  it('draws the impact on a sheet that holds nothing pending itself', () => {
    hot.setDataAtCell(0, 0, 5);
    sheetsBar().setActiveSheet('Summary');

    expect(hot.getCell(0, 0).classList.contains('htPendingImpact')).toBe(true);
    expect(hot.getCell(0, 0).querySelector('.htPendingImpactDelta').textContent).toBe('↑ 4');
    expect(hot.getCell(0, 1).classList.contains('htPendingImpact')).toBe(false);
  });

  it('keeps the impact of each sheet through a switch away and back', () => {
    hot.setDataAtCell(0, 0, 5);
    sheetsBar().setActiveSheet('Summary');
    sheetsBar().setActiveSheet('Plain');

    expect(affected()).toEqual([]);

    sheetsBar().setActiveSheet('Data');

    expect(affected()).toEqual([{ physicalRow: 0, prop: 1, oldValue: 2, newValue: 10 }]);

    sheetsBar().setActiveSheet('Summary');

    expect(affected()).toHaveLength(2);
  });

  it('keeps tracking a change made after a switch back', () => {
    hot.setDataAtCell(0, 0, 5);
    sheetsBar().setActiveSheet('Summary');
    sheetsBar().setActiveSheet('Data');
    hot.setDataAtCell(1, 0, 4);

    expect(affected()).toEqual([
      { physicalRow: 0, prop: 1, oldValue: 2, newValue: 10 },
      { physicalRow: 1, prop: 1, oldValue: 4, newValue: 8 },
    ]);

    sheetsBar().setActiveSheet('Summary');

    expect(affected()).toEqual([
      { physicalRow: 0, prop: 0, oldValue: 1, newValue: 5 },
      { physicalRow: 1, prop: 0, oldValue: 6, newValue: 12 },
    ]);
  });

  it('drops the impact of a sheet that commits, on every sheet', () => {
    hot.setDataAtCell(0, 0, 5);
    pending().commit();
    sheetsBar().setActiveSheet('Summary');

    expect(affected()).toEqual([]);
    expect(hot.getDataAtCell(0, 0)).toBe(5);
  });

  it('drops the impact of a sheet that discards, on every sheet', () => {
    hot.setDataAtCell(0, 0, 5);
    sheetsBar().setActiveSheet('Summary');
    sheetsBar().setActiveSheet('Data');
    pending().discard();
    sheetsBar().setActiveSheet('Summary');

    expect(affected()).toEqual([]);
    expect(hot.getDataAtCell(0, 0)).toBe(1);
  });

  it('keeps the impact another sheet made when the sheet shown commits its own changes', () => {
    hot.setDataAtCell(0, 0, 5);
    sheetsBar().setActiveSheet('Summary');
    hot.setDataAtCell(0, 1, 70);

    expect(pending().commit()).toBe(true);
    expect(affected()).toHaveLength(2);
  });

  it('drops the impact a removed sheet made', () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    hot.setDataAtCell(0, 0, 5);
    sheetsBar().setActiveSheet('Summary');
    sheetsBar().removeSheet(sheetsBar().getSheets().find(({ name }) => name === 'Data').id);

    expect(affected()).toEqual([]);
  });

  it.each([
    ['a formula sheet', 'Data'],
    ['a sheet without formulas', 'Plain'],
  ])('does not hand the values kept for a removed sheet to a sheet that takes its engine sheet id (%s shown)', (
    kind, shownSheet,
  ) => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    hot.setDataAtCell(0, 0, 5);
    sheetsBar().setActiveSheet(shownSheet);

    const summaryEngineId = engine.getSheetId('Summary');

    sheetsBar().removeSheet(sheetsBar().getSheets().find(sheet => sheet.name === 'Summary').id);
    sheetsBar().addSheet('Other', [['=Data!A1+100', 7]], { formulas: { engine, sheetName: 'Other' } });

    // The engine reuses the freed sheet id.
    expect(engine.getSheetId('Other')).toBe(summaryEngineId);

    sheetsBar().setActiveSheet('Other');

    expect(hot.getDataAtCell(0, 0)).toBe(105);
    expect(affected()).toEqual([]);
  });

  it('holds nothing for any sheet once showImpact is turned off', () => {
    hot.setDataAtCell(0, 0, 5);
    hot.updateSettings({ pendingChanges: { showImpact: false } });
    hot.updateSettings({ pendingChanges: { showImpact: true } });
    sheetsBar().setActiveSheet('Summary');

    expect(affected()).toEqual([]);
  });
});
