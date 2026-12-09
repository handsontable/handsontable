import { createFormulasGrid } from './formulasGrid';

const ROWS = 200;

/**
 * A column of inputs and a column that reads it, with a total at the end.
 *
 * @param {number} [rows] The number of input rows.
 * @returns {Array[]}
 */
function createTallData(rows = ROWS) {
  const data = Array.from({ length: rows }, (_, row) => [row, `=A${row + 1}*2`]);

  data.push([null, `=SUM(B1:B${rows})`]);

  return data;
}

// What the formula engine is asked to do, counted: the edit path is the Formulas plugin's own, a commit writes
// nothing, and a discard is one batch.
describe('PendingChanges with Formulas: engine work', () => {
  let grid;

  afterEach(() => {
    grid?.destroy();
    grid = null;
  });

  const editEveryInput = (rows = ROWS) => {
    grid.hot.setDataAtCell(Array.from({ length: rows }, (_, row) => [row, 0, row + 1000]));
  };

  it('writes the engine once per edited cell, as without the plugin', () => {
    grid = createFormulasGrid({ data: createTallData() });

    const setCellContents = jest.spyOn(grid.engine, 'setCellContents');

    editEveryInput();

    expect(setCellContents).toHaveBeenCalledTimes(ROWS);
    expect(grid.hot.getDataAtCell(ROWS, 1)).toBe((ROWS * (ROWS - 1)) + (ROWS * 2000));
  });

  it('recalculates once for a discard of many cells', () => {
    grid = createFormulasGrid({ data: createTallData() });
    editEveryInput();

    const valuesUpdated = jest.fn();
    const setCellContents = jest.spyOn(grid.engine, 'setCellContents');
    const batch = jest.spyOn(grid.engine, 'batch');
    const afterRender = jest.fn();

    grid.engine.on('valuesUpdated', valuesUpdated);
    grid.hot.addHook('afterRender', afterRender);
    grid.pending.discard();

    expect(valuesUpdated).toHaveBeenCalledTimes(1);
    expect(batch).toHaveBeenCalledTimes(1);
    expect(setCellContents).toHaveBeenCalledTimes(ROWS);
    expect(afterRender).toHaveBeenCalledTimes(1);
    expect(grid.hot.getDataAtCell(ROWS, 1)).toBe(ROWS * (ROWS - 1));
  });

  it('does not touch the engine on a commit of many cells', () => {
    grid = createFormulasGrid({ data: createTallData() });
    editEveryInput();

    const valuesUpdated = jest.fn();
    const setCellContents = jest.spyOn(grid.engine, 'setCellContents');
    const setSheetContent = jest.spyOn(grid.engine, 'setSheetContent');
    const getCellDependents = jest.spyOn(grid.engine, 'getCellDependents');

    grid.engine.on('valuesUpdated', valuesUpdated);
    grid.pending.commit();

    expect(setCellContents).not.toHaveBeenCalled();
    expect(setSheetContent).not.toHaveBeenCalled();
    expect(getCellDependents).not.toHaveBeenCalled();
    expect(valuesUpdated).not.toHaveBeenCalled();
    expect(grid.data[0][0]).toBe(1000);
  });

  it('builds nothing for the engine on a discard without the Formulas plugin', () => {
    grid = createFormulasGrid({ data: createTallData(), formulas: false });
    editEveryInput();

    const setCellContents = jest.spyOn(grid.engine, 'setCellContents');

    expect(grid.pending.discard()).toBe(true);
    expect(setCellContents).not.toHaveBeenCalled();
    expect(grid.hot.getDataAtCell(0, 0)).toBe(0);
  });
});
