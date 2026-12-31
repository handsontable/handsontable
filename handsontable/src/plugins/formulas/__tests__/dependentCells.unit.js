import { HyperFormula } from 'hyperformula';
import Handsontable from 'handsontable/base';
import { ColumnSorting, Filters, Formulas, registerPlugin } from 'handsontable/plugins';
import { registerCellType, CheckboxCellType, DateCellType } from 'handsontable/cellTypes';
import { AutoColumnSize } from 'handsontable/plugins/autoColumnSize';
import { DropdownMenu } from 'handsontable/plugins/dropdownMenu';
import { HiddenRows } from 'handsontable/plugins/hiddenRows';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(Formulas);
registerPlugin(ColumnSorting);
registerCellType(DateCellType);
registerCellType(CheckboxCellType);
registerPlugin(Filters);
registerPlugin(AutoColumnSize);
registerPlugin(DropdownMenu);
registerPlugin(HiddenRows);

// The private seams PendingChanges uses to show what a pending change does to formula cells
// (`pendingChanges.showImpact`): the dependents of a cell with their values, and their engine addresses.
describe('Formulas#_getDependentCells', () => {
  const grids = [];
  let containers;
  let engine;

  const createGrid = (data, settings = {}, sheetName = 'Data') => {
    const container = document.createElement('div');

    document.body.appendChild(container);
    containers.push(container);

    const grid = new Handsontable(container, {
      data,
      formulas: { engine, sheetName },
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    });

    grids.push(grid);

    return grid;
  };
  const byPlace = cells => cells.slice().sort((a, b) => (
    a.address.sheet - b.address.sheet || a.address.row - b.address.row || a.address.col - b.address.col
  ));

  beforeEach(() => {
    containers = [];
    engine = HyperFormula.buildEmpty({ licenseKey: 'internal-use-in-handsontable' });
  });

  afterEach(() => {
    grids.forEach(grid => !grid.isDestroyed && grid.destroy());
    grids.length = 0;
    containers.forEach(container => container.remove());
    engine.destroy();
  });

  it('returns the cells that read a cell, directly, through a formula and through a range, with their values', () => {
    const hot = createGrid([
      [1, '=A1+1', '=B1*2'],
      [2, '=SUM(A1:A2)', 'text'],
    ]);
    const { cells, isComplete } = hot.getPlugin('formulas')._getDependentCells([[0, 0]], 100);
    const sheet = engine.getSheetId('Data');

    expect(isComplete).toBe(true);
    expect(byPlace(cells)).toEqual([
      { address: { sheet, row: 0, col: 1 }, physicalRow: 0, physicalColumn: 1, value: 2 },
      { address: { sheet, row: 0, col: 2 }, physicalRow: 0, physicalColumn: 2, value: 4 },
      { address: { sheet, row: 1, col: 1 }, physicalRow: 1, physicalColumn: 1, value: 3 },
    ]);

    hot.destroy();
  });

  it('takes several cells, by physical row and property', () => {
    const hot = createGrid([
      { a: 1, b: 2, sum: '=A1+B1' },
    ], { columns: [{ data: 'a' }, { data: 'b' }, { data: 'sum' }] });
    const { cells } = hot.getPlugin('formulas')._getDependentCells([[0, 'a'], [0, 'b'], [0, 'missing']], 100);

    expect(cells.map(({ physicalRow, physicalColumn, value }) => [physicalRow, physicalColumn, value]))
      .toEqual([[0, 2, 3]]);

    hot.destroy();
  });

  it('returns nothing for a cell no formula reads', () => {
    const hot = createGrid([[1, '=A1+1'], [2, 3]]);

    expect(hot.getPlugin('formulas')._getDependentCells([[1, 0]], 100)).toEqual({ cells: [], isComplete: true });

    hot.destroy();
  });

  it('stops at the limit and says so', () => {
    const hot = createGrid([[1, '=A1', '=A1', '=A1', '=A1']]);
    const { cells, isComplete } = hot.getPlugin('formulas')._getDependentCells([[0, 0]], 2);

    expect(isComplete).toBe(false);
    expect(cells.length).toBeLessThan(4);

    hot.destroy();
  });

  it('gives the error text of an error, and a date for a date cell, as the grid shows them', () => {
    const hot = createGrid([[0, '=1/A1', '=DATE(2024,1,2)+A1']], {
      columns: [{}, {}, { type: 'date' }],
    });
    const { cells } = hot.getPlugin('formulas')._getDependentCells([[0, 0]], 100);

    expect(byPlace(cells).map(({ value }) => value)).toEqual([hot.getDataAtCell(0, 1), hot.getDataAtCell(0, 2)]);
    expect(hot.getDataAtCell(0, 1)).toBe('#DIV/0!');

    hot.destroy();
  });

  it('names the physical cell of a dependent while the rows are sorted', () => {
    const hot = createGrid([[2, '=A1+1'], [1, 5]], {
      columnSorting: { initialConfig: { column: 0, sortOrder: 'asc' } },
    });
    // The record `[2, '=A1+1']` is the second visual row now.
    const { cells } = hot.getPlugin('formulas')._getDependentCells([[hot.toPhysicalRow(1), 0]], 100);

    expect(cells.map(({ physicalRow, physicalColumn, value }) => [physicalRow, physicalColumn, value]))
      .toEqual([[0, 1, 3]]);

    hot.destroy();
  });

  it('returns a dependent on another sheet by its engine address, with the raw engine value', () => {
    const data = createGrid([[1, 2]]);

    engine.addSheet('Summary');
    engine.setSheetContent(engine.getSheetId('Summary'), [['=Data!A1*10']]);

    const { cells } = data.getPlugin('formulas')._getDependentCells([[0, 0]], 100);

    expect(cells).toEqual([
      { address: { sheet: engine.getSheetId('Summary'), row: 0, col: 0 },
        physicalRow: null,
        physicalColumn: null,
        value: 10 },
    ]);

    data.destroy();
  });

  it('returns nothing while the plugin is disabled', () => {
    const hot = createGrid([[1, '=A1+1']]);

    hot.updateSettings({ formulas: false });

    expect(hot.getPlugin('formulas')._getDependentCells([[0, 0]], 100)).toEqual({ cells: [], isComplete: true });

    hot.destroy();
  });

  it('leaves out the cells the caller knows, and keeps a batchEvaluation hold when nothing else is reached', () => {
    const hot = createGrid([[1, '=A1*2'], [2, '=SUM(A1:A2)']], {
      formulas: { engine, sheetName: 'Data', batchEvaluation: true },
    });
    const plugin = hot.getPlugin('formulas');
    const seen = [];

    hot.batch(() => {
      hot.setDataAtCell(0, 0, 5);

      expect(engine.isEvaluationSuspended()).toBe(true);

      const known = plugin._getDependentCells([[0, 0]], Infinity, (address, physicalRow, physicalColumn) => {
        seen.push([physicalRow, physicalColumn]);

        return true;
      });

      expect(known).toEqual({ cells: [], isComplete: true });
      expect(byPlace(seen.map(([row, col]) => ({ address: { sheet: 0, row, col } })))
        .map(({ address }) => [address.row, address.col])).toEqual([[0, 1], [1, 1]]);
      expect(engine.isEvaluationSuspended()).toBe(true);

      const rest = plugin._getDependentCells([[0, 0]], Infinity, (address, row) => row === 1);

      expect(rest.cells.map(({ physicalRow, physicalColumn, value }) => [physicalRow, physicalColumn, value]))
        .toEqual([[0, 1, 10]]);
    });
  });

  it('reads a date dependent of a row a filter hides by its physical meta, and leaves the stored meta alone', () => {
    const hot = createGrid([[1, '=DATE(2024,1,A1)'], [2, null], [3, '=DATE(2024,1,A1+2)']], {
      columns: [{}, { type: 'date', dateFormat: 'YYYY-MM-DD' }],
      filters: true,
    });
    const filters = hot.getPlugin('filters');
    const shown = hot.getDataAtCell(2, 1);

    // Physical row 2 is drawn at visual row 1, so its stored meta says so.
    filters.addCondition(0, 'neq', [1]);
    filters.filter();

    const meta = hot._getMetaManager().getCellMetaIfExists(2, 1);

    expect(meta.visualRow).toBe(1);

    filters.clearConditions();
    filters.addCondition(0, 'neq', [3]);
    filters.filter();

    expect(hot.toVisualRow(2)).toBeNull();

    const { cells } = hot.getPlugin('formulas')._getDependentCells([[0, 0]], Infinity);
    const hidden = cells.find(({ physicalRow }) => physicalRow === 2);

    expect(hidden.value).toBe(shown);
    expect(meta.visualRow).toBe(1);
  });
});

describe('Formulas#_toEngineAddresses and Formulas#_fromEngineCells', () => {
  let container;
  let engine;
  let hot;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    engine = HyperFormula.buildEmpty({ licenseKey: 'internal-use-in-handsontable' });
    hot = new Handsontable(container, {
      data: [[2, '=A1+1', '=DATE(2024,1,2)'], [1, 5, null]],
      columns: [{}, {}, { type: 'date' }],
      formulas: { engine, sheetName: 'Data' },
      columnSorting: { initialConfig: { column: 0, sortOrder: 'asc' } },
      licenseKey: TEST_LICENSE_KEY,
    });
  });

  afterEach(() => {
    hot.destroy();
    container.remove();
    engine.destroy();
  });

  it('turns physical cells into engine addresses and back, while the engine holds them sorted', () => {
    const formulas = hot.getPlugin('formulas');
    const sheet = engine.getSheetId('Data');
    const addresses = formulas._toEngineAddresses([[0, 1], [1, 0], [7, 0]]);

    // The engine holds the rows in the grid's sorted order: physical row 0 (A = 2) is its second row.
    expect(addresses).toEqual([{ sheet, row: 1, col: 1 }, { sheet, row: 0, col: 0 }, null]);
    expect(engine.getCellFormula(addresses[0])).toBe('=A2+1');
    expect(formulas._fromEngineCells([
      { address: addresses[0], value: 3, raw: false },
      { address: { sheet, row: 9, col: 0 }, value: 1, raw: false },
      { address: { sheet: sheet + 1, row: 0, col: 0 }, value: 1, raw: false },
    ])).toEqual([{ physicalRow: 0, physicalColumn: 1, value: 3 }, null, null]);
  });

  it('turns a raw engine value into the value the grid shows', () => {
    const formulas = hot.getPlugin('formulas');
    const [address] = formulas._toEngineAddresses([[0, 2]]);
    const raw = engine.getCellValue(address);
    const shown = hot.getDataAtCell(hot.toVisualRow(0), 2);

    expect(typeof raw).toBe('number');
    expect(typeof shown).toBe('string');
    expect(formulas._fromEngineCells([{ address, value: raw, raw: true }]))
      .toEqual([{ physicalRow: 0, physicalColumn: 2, value: shown }]);
  });

});

