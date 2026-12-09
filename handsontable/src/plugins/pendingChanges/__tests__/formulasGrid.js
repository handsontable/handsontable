import { HyperFormula } from 'hyperformula';
import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges, Formulas } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(PendingChanges);
registerPlugin(Formulas);

export const SHEET_NAME = 'Data';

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
  return HyperFormula.buildEmpty({ licenseKey: 'internal-use-in-handsontable' });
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

  return {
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
      hot.destroy();
      container.remove();
    },
  };
}

/**
 * The invariant of stage 7: the engine holds what the grid shows, cell for cell. Only for grids without
 * spare rows or trailing empty cells, which the engine leaves out of its serialized sheet.
 *
 * @param {object} grid A grid from `createFormulasGrid()`.
 */
export function expectEngineToMatchGrid(grid) {
  expect(grid.engineSheet()).toEqual(grid.hot.getSourceDataArray());
}
