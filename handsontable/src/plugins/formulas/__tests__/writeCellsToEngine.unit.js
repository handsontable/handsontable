import { HyperFormula } from 'hyperformula';
import Handsontable from 'handsontable/base';
import { Formulas, registerPlugin } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';
import { waitUntil } from '../../../../test/helpers/common';

registerPlugin(Formulas);

// The private seam another plugin uses when what the grid shows for a cell changed without a data write
// (PendingChanges dropping its pending values): the cells reach the engine, the data source is left alone.
const others = [];

describe('Formulas#_writeCellsToEngine', () => {
  let container;
  let hot;
  let engine;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    engine = HyperFormula.buildEmpty({ licenseKey: 'internal-use-in-handsontable' });
    hot = new Handsontable(container, {
      data: [[1, 2, '=A1+B1'], [10, 20, '=SUM(A1:A2)']],
      formulas: { engine, sheetName: 'Data' },
      licenseKey: TEST_LICENSE_KEY,
    });
  });

  afterEach(() => {
    others.forEach(grid => !grid.isDestroyed && grid.destroy());
    others.length = 0;
    hot.destroy();
    container.remove();
    engine.destroy();
  });

  const sheet = () => engine.getSheetSerialized(engine.getSheetId('Data'));

  it('writes the cells in one engine batch and leaves the data source alone', () => {
    const valuesUpdated = jest.fn();

    engine.on('valuesUpdated', valuesUpdated);

    hot.getPlugin('formulas')._writeCellsToEngine([[0, 0, 1, 5], [1, 0, 10, 50]]);

    expect(valuesUpdated).toHaveBeenCalledTimes(1);
    expect(sheet()).toEqual([[5, 2, '=A1+B1'], [50, 20, '=SUM(A1:A2)']]);
    expect(hot.getDataAtCell(0, 2)).toBe(7);
    expect(hot.getDataAtCell(1, 2)).toBe(55);
    expect(hot.getSourceData()).toEqual([[1, 2, '=A1+B1'], [10, 20, '=SUM(A1:A2)']]);
  });

  it('addresses a cell by its physical row when the rows are reordered', () => {
    hot.rowIndexMapper.setIndexesSequence([1, 0]);

    hot.getPlugin('formulas')._writeCellsToEngine([[1, 1, 20, 99]]);

    // The engine holds the rows in the grid's order: physical row 1 is its first row now. A plain cell is
    // read from the data source, so the engine is asked.
    const sheetId = engine.getSheetId('Data');

    expect(engine.getCellValue({ sheet: sheetId, row: 0, col: 1 })).toBe(99);
    expect(engine.getCellValue({ sheet: sheetId, row: 1, col: 1 })).toBe(2);
  });

  it('writes a formula text as a formula', () => {
    hot.getPlugin('formulas')._writeCellsToEngine([[0, 1, 2, '=A1*20']]);

    expect(hot.getDataAtCell(0, 1)).toBe(20);
    expect(hot.getDataAtCell(0, 2)).toBe(21);
  });

  it('validates the formulas the write recalculated, once each', async() => {
    const validator = jest.fn((value, callback) => callback(true));

    hot.updateSettings({ columns: [{}, {}, { validator }] });
    validator.mockClear();

    hot.getPlugin('formulas')._writeCellsToEngine([[0, 0, 1, 5]]);

    // C1 and C2 both read A1. Core calls a validator a microtask after it is asked.
    await waitUntil(() => validator.mock.calls.length >= 2);

    expect(validator.mock.calls.map(([value]) => value).sort()).toEqual([15, 7]);
  });

  it('draws a new data version, so an undo step around the write restores the engine', () => {
    const formulas = hot.getPlugin('formulas');
    const before = formulas.captureState(null);

    formulas._writeCellsToEngine([[0, 0, 1, 5]]);

    expect(formulas.captureState(before)).not.toBe(before);
  });

  it('does nothing for an empty list', () => {
    const batch = jest.spyOn(engine, 'batch');
    const formulas = hot.getPlugin('formulas');
    const before = formulas.captureState(null);

    formulas._writeCellsToEngine([]);

    expect(batch).not.toHaveBeenCalled();
    expect(formulas.captureState(before)).toBe(before);
  });

  it('does nothing while the plugin is disabled', () => {
    const formulas = hot.getPlugin('formulas');

    hot.updateSettings({ formulas: false });

    expect(() => formulas._writeCellsToEngine([[0, 0, 1, 5]])).not.toThrow();
    expect(sheet()).toEqual([[1, 2, '=A1+B1'], [10, 20, '=SUM(A1:A2)']]);
  });
});

// The second private seam: which columns of the grid hold a formula that reads the given cells.
describe('Formulas#_getDependentColumns', () => {
  let container;
  let hot;
  let engine;

  const build = (settings) => {
    container = document.createElement('div');
    document.body.appendChild(container);
    engine = HyperFormula.buildEmpty({ licenseKey: 'internal-use-in-handsontable' });
    hot = new Handsontable(container, {
      formulas: { engine, sheetName: 'Data' },
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    });

    return hot.getPlugin('formulas');
  };

  afterEach(() => {
    others.forEach(grid => !grid.isDestroyed && grid.destroy());
    others.length = 0;
    hot.destroy();
    container.remove();
    engine.destroy();
  });

  it('returns the physical columns of the formulas that read the cells, directly or not', () => {
    const formulas = build({ data: [[1, 2, '=A1+B1', '=C1*2', 5], [1, 2, 3, 4, '=SUM(A1:A2)']] });

    expect(formulas._getDependentColumns([[0, 0]]).sort()).toEqual([2, 3, 4]);
    expect(formulas._getDependentColumns([[0, 1]]).sort()).toEqual([2, 3]);
    expect(formulas._getDependentColumns([[0, 4]])).toEqual([]);
    expect(formulas._getDependentColumns([])).toEqual([]);
  });

  it('names each column once for many cells', () => {
    const formulas = build({ data: [[1, '=A1*2'], [2, '=A2*2'], [3, '=A3*2']] });

    expect(formulas._getDependentColumns([[0, 0], [1, 0], [2, 0]])).toEqual([1]);
  });

  it('addresses the cells by their physical row when the rows are reordered', () => {
    const formulas = build({ data: [[1, 2, '=A1*2', null], [3, 4, null, '=B2*2']] });

    hot.rowIndexMapper.setIndexesSequence([1, 0]);

    expect(formulas._getDependentColumns([[0, 0]])).toEqual([2]);
    expect(formulas._getDependentColumns([[0, 1]])).toEqual([]);
    expect(formulas._getDependentColumns([[1, 1]])).toEqual([3]);
  });

  it('reports the column of the grid, not the place in the data, when `columns` reorders the data', () => {
    // The sheet holds the columns in the grid's order: A is data index 2, B is data index 0.
    const formulas = build({ data: [['=A1*2', 'unused', 5]], columns: [{ data: 2 }, { data: 0 }] });

    expect(hot.getDataAtCell(0, 1)).toBe(10);
    expect(formulas._getDependentColumns([[0, 2]])).toEqual([1]);
    expect(formulas._getDependentColumns([[0, 0]])).toEqual([]);
  });

  it('resolves a cell by its property with object rows', () => {
    const formulas = build({
      data: [{ a: 1, b: 2, total: '=A1+B1' }],
      columns: [{ data: 'a' }, { data: 'b' }, { data: 'total' }],
    });

    expect(formulas._getDependentColumns([[0, 'b']])).toEqual([2]);
    expect(formulas._getDependentColumns([[0, 'unknown']])).toEqual([]);
  });

  it('leaves out the formulas of another sheet', () => {
    const formulas = build({ data: [[1, 2]] });
    const otherContainer = document.createElement('div');

    document.body.appendChild(otherContainer);

    const other = new Handsontable(otherContainer, {
      // In column B, which this grid has too.
      data: [[null, '=Data!A1*2']],
      formulas: { engine, sheetName: 'Other' },
      licenseKey: TEST_LICENSE_KEY,
    });

    others.push(other);

    expect(formulas._getDependentColumns([[0, 0]])).toEqual([]);

    other.destroy();
    otherContainer.remove();
  });

  it('returns nothing while the plugin is disabled', () => {
    const formulas = build({ data: [[1, '=A1*2']] });

    hot.updateSettings({ formulas: false });

    expect(formulas._getDependentColumns([[0, 0]])).toEqual([]);
  });
});
