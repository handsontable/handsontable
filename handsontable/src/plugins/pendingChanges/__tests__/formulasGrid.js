import { HyperFormula } from 'hyperformula';
import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges, Formulas } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(PendingChanges);
registerPlugin(Formulas);

export const SHEET_NAME = 'Data';

const engines = [];
const grids = [];

// Registered in every suite that imports this file, and run after the suite's own `afterEach`: the grids a
// test left behind (an assertion that failed before its `destroy()`), then the engines, which a grid does
// not destroy when the test handed them in.
afterEach(() => {
  grids.forEach(grid => grid.destroy());
  grids.length = 0;
  engines.forEach(engine => engine.destroy());
  engines.length = 0;
});

/**
 * The default data: two inputs, a formula per row and a range formula.
 *
 * @returns {Array[]}
 */
export function createData() {
  return [
    [1, 2, '=A1+B1'],
    [10, 20, '=SUM(A1:A2)'],
    [100, 200, '=A3*2'],
  ];
}

/**
 * Builds an empty engine a test can share between grids.
 *
 * @returns {object}
 */
export function createEngine() {
  const engine = HyperFormula.buildEmpty({ licenseKey: 'internal-use-in-handsontable' });

  engines.push(engine);

  return engine;
}

/**
 * Builds a grid with PendingChanges and Formulas on an engine the test can read.
 *
 * @param {object} [settings] Extra grid settings.
 * @param {object} [engine] An engine to share with another grid.
 * @returns {object}
 */
export function createFormulasGrid(settings = {}, engine = createEngine()) {
  const container = document.createElement('div');

  document.body.appendChild(container);

  const data = settings.data ?? createData();
  const hot = new Handsontable(container, {
    pendingChanges: true,
    formulas: { engine, sheetName: SHEET_NAME },
    licenseKey: TEST_LICENSE_KEY,
    ...settings,
    data,
  });
  const sheetId = () => engine.getSheetId(hot.getPlugin('formulas').sheetName);
  const grid = {
    hot,
    engine,
    data,
    pending: hot.getPlugin('pendingChanges'),
    engineSheet: () => engine.getSheetSerialized(sheetId()),
    engineValue(row, col) {
      const value = engine.getCellValue({ sheet: sheetId(), row, col });

      return value !== null && typeof value === 'object' ? value.value : value;
    },
    destroy() {
      if (!hot.isDestroyed) {
        hot.destroy();
      }

      container.remove();
    },
  };

  grids.push(grid);

  return grid;
}

/**
 * Drops what the engine leaves out of a serialized sheet: the empty cells a row ends with, and the empty rows
 * the sheet ends with.
 *
 * @param {Array[]} rows The rows.
 * @returns {Array[]}
 */
function trimEmptyTail(rows) {
  const isEmpty = value => value === null || value === undefined || value === '';
  const trimmed = rows.map((row) => {
    let length = row.length;

    while (length > 0 && isEmpty(row[length - 1])) {
      length -= 1;
    }

    return row.slice(0, length).map(value => (isEmpty(value) ? null : value));
  });

  while (trimmed.length > 0 && trimmed[trimmed.length - 1].length === 0) {
    trimmed.pop();
  }

  return trimmed;
}

/**
 * The invariant of the formulas support: the engine holds what the grid shows, cell for cell (raw values, a formula as its
 * text). The data is read through the pending layer.
 *
 * @param {object} grid A grid from `createFormulasGrid()`.
 */
export function expectEngineToMatchGrid(grid) {
  expect(trimEmptyTail(grid.engineSheet())).toEqual(trimEmptyTail(grid.hot.getSourceDataArray()));
}
