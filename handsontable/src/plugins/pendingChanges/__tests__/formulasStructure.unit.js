import { registerPlugin, MoveCells } from 'handsontable/plugins';
import { createFormulasGrid, expectEngineToMatchGrid } from './formulasGrid';

registerPlugin(MoveCells);

const COMMITTED_DATA = [[1, 2, '=A1+B1'], [10, 20, '=SUM(A1:A2)'], [100, 200, '=A3*2']];
const COMMITTED_VALUES = [[1, 2, 3], [10, 20, 11], [100, 200, 200]];

// The engine rewrites formula references when rows, columns or cells move, and the Formulas plugin writes the
// rewritten text back into the data. Where that text belongs depends on what moved.
describe('PendingChanges with Formulas: rewritten formula text', () => {
  let grid;

  afterEach(() => {
    grid?.destroy();
    grid = null;
    jest.restoreAllMocks();
  });

  it('writes the references an inserted row shifted to the data source, not to the pending changes', () => {
    grid = createFormulasGrid();

    grid.hot.alter('insert_row_above', 0);

    expect(grid.pending.getChanges().cells).toEqual([]);
    expect(grid.pending.getChanges().insertedCells).toEqual([]);
    expect(grid.pending.getChanges().insertedRows).toEqual([0]);
    expect(grid.data[1][2]).toBe('=A2+B2');
    expect(grid.data[2][2]).toBe('=SUM(A2:A3)');
    expect(grid.data[3][2]).toBe('=A4*2');
    expect(grid.hot.getDataAtCol(2)).toEqual([null, 3, 11, 200]);
    expectEngineToMatchGrid(grid);
  });

  it('writes the references an inserted column shifted to the data source', () => {
    grid = createFormulasGrid();

    grid.hot.alter('insert_col_start', 0);

    expect(grid.pending.getChanges().cells).toEqual([]);
    expect(grid.pending.getChanges().insertedColumns).toEqual([0]);
    expect(grid.data[0]).toEqual([null, 1, 2, '=B1+C1']);
    expectEngineToMatchGrid(grid);
  });

  it('restores the references when the inserted row is discarded', () => {
    grid = createFormulasGrid();
    grid.hot.alter('insert_row_above', 0);

    grid.pending.discard();

    expect(grid.data).toEqual(COMMITTED_DATA);
    expect(grid.hot.getData()).toEqual(COMMITTED_VALUES);
    expect(grid.pending.hasChanges()).toBe(false);
    expectEngineToMatchGrid(grid);
  });

  it('keeps the shifted references in the data source when the inserted row is committed', () => {
    grid = createFormulasGrid();
    grid.hot.alter('insert_row_above', 0);
    grid.hot.setDataAtCell(0, 0, 1000);

    grid.pending.commit();

    expect(grid.data).toEqual([[1000, null, null], [1, 2, '=A2+B2'], [10, 20, '=SUM(A2:A3)'], [100, 200, '=A4*2']]);
    expect(grid.pending.hasChanges()).toBe(false);
    expectEngineToMatchGrid(grid);
  });

  it('shifts a pending formula in place and keeps its committed text', () => {
    grid = createFormulasGrid();
    grid.hot.setDataAtCell(0, 2, '=A1*10');

    grid.hot.alter('insert_row_above', 0);

    expect(grid.pending.getChanges().cells).toEqual([
      { physicalRow: 1, prop: 2, oldValue: '=A1+B1', newValue: '=A2*10', valid: true },
    ]);
    // The data source keeps the committed formula of the cell that holds a pending one.
    expect(grid.data[1][2]).toBe('=A1+B1');
    expect(grid.hot.getDataAtCell(1, 2)).toBe(10);
    expectEngineToMatchGrid(grid);

    grid.pending.discard();

    expect(grid.data[0][2]).toBe('=A1+B1');
    expect(grid.hot.getDataAtCell(0, 2)).toBe(3);
    expectEngineToMatchGrid(grid);
  });

  it('commits a pending formula with the references the inserted row shifted', () => {
    grid = createFormulasGrid();
    grid.hot.setDataAtCell(0, 2, '=A1*10');
    grid.hot.alter('insert_row_above', 0);

    grid.pending.commit();

    expect(grid.data[1]).toEqual([1, 2, '=A2*10']);
    expectEngineToMatchGrid(grid);
  });

  it('writes the references a bypass insert shifted to the data source', () => {
    grid = createFormulasGrid();
    grid.hot.setDataAtCell(2, 0, 7);

    grid.hot.alter('insert_row_above', 0, 1, 'pendingChanges.bypass');

    expect(grid.pending.getChanges().insertedRows).toEqual([]);
    expect(grid.pending.getChanges().cells).toEqual([
      { physicalRow: 3, prop: 0, oldValue: 100, newValue: 7, valid: true },
    ]);
    expect(grid.data[1][2]).toBe('=A2+B2');
    expectEngineToMatchGrid(grid);

    grid.pending.discard();

    // The row stays: it was never part of the session.
    expect(grid.data).toEqual([[null, null, null], [1, 2, '=A2+B2'], [10, 20, '=SUM(A2:A3)'], [100, 200, '=A4*2']]);
    expectEngineToMatchGrid(grid);
  });

  it('puts the engine back when the plugin is disabled with an inserted row above the pending cells', () => {
    grid = createFormulasGrid();
    grid.hot.alter('insert_row_above', 0);
    grid.hot.setDataAtCell(1, 0, 5);
    jest.spyOn(console, 'warn').mockImplementation(() => {});

    grid.pending.disablePlugin();

    expect(grid.data).toEqual(COMMITTED_DATA);
    expect(grid.hot.getData()).toEqual(COMMITTED_VALUES);
    expectEngineToMatchGrid(grid);
  });

  it('keeps the references a cell move rewrote pending, and restores them on discard', () => {
    grid = createFormulasGrid({ data: [[1, null, '=A1*2'], [null, null, null]], moveCells: true });

    const from = grid.hot._createCellCoords(0, 0);

    // The move a cut and paste or a dragged selection makes: A1 goes to B2, and C1 follows it.
    grid.hot.getPlugin('moveCells').moveCellRange(
      grid.hot._createCellRange(from, from, from), grid.hot._createCellCoords(1, 1),
    );

    expect(grid.hot.getSourceDataAtCell(0, 2)).toBe('=B2*2');
    expect(grid.hot.getDataAtCell(1, 1)).toBe(1);
    expect(grid.hot.getDataAtCell(0, 2)).toBe(2);
    // Nothing reached the data source.
    expect(grid.data).toEqual([[1, null, '=A1*2'], [null, null, null]]);
    expectEngineToMatchGrid(grid);

    grid.pending.discard();

    expect(grid.hot.getSourceDataAtCell(0, 2)).toBe('=A1*2');
    expect(grid.hot.getDataAtCell(0, 0)).toBe(1);
    expect(grid.hot.getDataAtCell(0, 2)).toBe(2);
    expectEngineToMatchGrid(grid);
  });

  it('keeps the references of a cell move pending after a row was inserted in the same session', () => {
    grid = createFormulasGrid({ data: [[1, null, '=A1*2'], [null, null, null]], moveCells: true });
    grid.hot.alter('insert_row_below', 1);

    const from = grid.hot._createCellCoords(0, 0);

    grid.hot.getPlugin('moveCells').moveCellRange(
      grid.hot._createCellRange(from, from, from), grid.hot._createCellCoords(1, 1),
    );

    // The insert is over: this rewrite follows moved VALUES, which are pending.
    expect(grid.hot.getSourceDataAtCell(0, 2)).toBe('=B2*2');
    expect(grid.data[0]).toEqual([1, null, '=A1*2']);
    expect(grid.pending.isCellChanged(0, 2)).toBe(true);
  });
});
