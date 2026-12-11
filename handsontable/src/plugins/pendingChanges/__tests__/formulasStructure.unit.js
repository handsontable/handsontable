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

  it('shifts a pending formula and its committed text in place', () => {
    grid = createFormulasGrid();
    grid.hot.setDataAtCell(0, 2, '=A1*10');

    grid.hot.alter('insert_row_above', 0);

    expect(grid.pending.getChanges().cells).toEqual([
      { physicalRow: 1, prop: 2, oldValue: '=A2+B2', newValue: '=A2*10', valid: true },
    ]);
    // The data source keeps the committed formula of the cell that holds a pending one, rewritten for the row.
    expect(grid.data[1][2]).toBe('=A2+B2');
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

  it('puts the engine back when the plugin is disabled with an inserted column before the pending cells', () => {
    grid = createFormulasGrid();
    grid.hot.alter('insert_col_start', 0);
    grid.hot.setDataAtCell(0, 1, 5);
    grid.hot.setDataAtCell(1, 2, 7);

    expect(grid.hot.getDataAtCell(0, 3)).toBe(7);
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

// A marked row or column stays in the data, and in the engine, until commit. The commit removes it from both,
// and a discard leaves both as they were.
describe('PendingChanges with Formulas: rows and columns marked for removal', () => {
  let grid;

  afterEach(() => {
    grid?.destroy();
    grid = null;
  });

  it('keeps a marked row in the formulas until commit', () => {
    grid = createFormulasGrid();

    grid.hot.alter('remove_row', 0);

    expect(grid.pending.getChanges().removedRows).toEqual([0]);
    // `=SUM(A1:A2)` still counts the marked row.
    expect(grid.hot.getDataAtCell(1, 2)).toBe(11);
    expect(grid.data).toEqual(COMMITTED_DATA);
    expectEngineToMatchGrid(grid);
  });

  it('recalculates from an edit made to a row before it was marked', () => {
    grid = createFormulasGrid();
    grid.hot.setDataAtCell(0, 0, 5);
    grid.hot.alter('remove_row', 0);

    expect(grid.hot.getDataAtCell(1, 2)).toBe(15);
    expectEngineToMatchGrid(grid);
  });

  it('removes a marked row from the engine and the data source on commit, which agree afterwards', () => {
    grid = createFormulasGrid();
    grid.hot.alter('remove_row', 0);

    expect(grid.pending.commit()).toBe(true);

    // `=SUM(A1:A2)` lost its first row; `=A3*2` moved up.
    expect(grid.data).toEqual([[10, 20, '=SUM(A1:A1)'], [100, 200, '=A2*2']]);
    expect(grid.hot.getData()).toEqual([[10, 20, 10], [100, 200, 200]]);
    expect(grid.pending.hasChanges()).toBe(false);
    expectEngineToMatchGrid(grid);
  });

  it('writes a pending formula the commit removal shifted to the data source', () => {
    grid = createFormulasGrid();
    grid.hot.setDataAtCell(2, 1, '=A3+1');
    grid.hot.alter('remove_row', 0);

    grid.pending.commit();

    expect(grid.data[1]).toEqual([100, '=A2+1', '=A2*2']);
    expect(grid.hot.getDataAtRow(1)).toEqual([100, 101, 200]);
    expect(grid.pending.hasChanges()).toBe(false);
    expectEngineToMatchGrid(grid);
  });

  it('writes a pending value and the references around it when the commit removes a column', () => {
    grid = createFormulasGrid();
    grid.hot.setDataAtCell(0, 1, 7);
    grid.hot.alter('remove_col', 0);

    grid.pending.commit();

    // Column A is gone: `=A1+B1` lost one reference, and B1 is A1 now.
    expect(grid.data[0][0]).toBe(7);
    expect(grid.data[0][1]).toBe(grid.engineSheet()[0][1]);
    expect(grid.pending.hasChanges()).toBe(false);
    expectEngineToMatchGrid(grid);
  });

  it('reports the committed cell at its row after the removal, with no formula cell in the list', () => {
    const afterChange = jest.fn();

    grid = createFormulasGrid({ afterChange });
    afterChange.mockClear();
    grid.hot.setDataAtCell(2, 0, 7);
    grid.hot.alter('remove_row', 0);

    grid.pending.commit();

    expect(afterChange).toHaveBeenCalledTimes(1);
    expect(afterChange).toHaveBeenCalledWith([[1, 0, 100, 7]], 'pendingChanges.commit');
  });

  it('brings a marked row back with its committed values on discard', () => {
    grid = createFormulasGrid();
    grid.hot.setDataAtCell(0, 0, 5);
    grid.hot.alter('remove_row', 0);

    grid.pending.discard();

    expect(grid.data).toEqual(COMMITTED_DATA);
    expect(grid.hot.getData()).toEqual(COMMITTED_VALUES);
    expectEngineToMatchGrid(grid);
  });

  it('does not make the next real removal remove the marked row from the engine', () => {
    grid = createFormulasGrid();
    // The mark is a vetoed removal: the Formulas plugin had already noted the row to remove.
    grid.hot.alter('remove_row', 0);
    grid.pending.discard();

    grid.hot.alter('remove_row', 2, 1, 'pendingChanges.bypass');

    expect(grid.engineSheet()).toEqual([[1, 2, '=A1+B1'], [10, 20, '=SUM(A1:A2)']]);
    expect(grid.data).toEqual([[1, 2, '=A1+B1'], [10, 20, '=SUM(A1:A2)']]);
  });

  it('feeds a discarded edit below a discarded inserted row at its row after the removal', () => {
    grid = createFormulasGrid();
    grid.hot.alter('insert_row_above', 0);
    grid.hot.setDataAtCell(1, 0, 5);
    grid.hot.setDataAtCell(3, 1, 999);

    grid.pending.discard();

    expect(grid.data).toEqual(COMMITTED_DATA);
    expect(grid.hot.getData()).toEqual(COMMITTED_VALUES);
    expectEngineToMatchGrid(grid);
  });

  it('commits an inserted row, an edit and a mark in one go, with the engine and the data in step', () => {
    grid = createFormulasGrid();
    grid.hot.alter('insert_row_below', 2);
    grid.hot.setDataAtCell(3, 0, 1000);
    grid.hot.setDataAtCell(3, 2, '=SUM(A1:A3)');
    grid.hot.setDataAtCell(1, 0, 11);
    grid.hot.alter('remove_row', 0);

    grid.pending.commit();

    expect(grid.data.map(row => row[0])).toEqual([11, 100, 1000]);
    expect(grid.hot.getDataAtCol(2)).toEqual([11, 200, 111]);
    expect(grid.pending.hasChanges()).toBe(false);
    expectEngineToMatchGrid(grid);
  });
});
