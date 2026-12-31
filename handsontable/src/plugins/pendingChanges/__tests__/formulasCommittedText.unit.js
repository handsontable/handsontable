import { registerPlugin, TrimRows, UndoRedo } from 'handsontable/plugins';
import { createFormulasGrid, expectEngineToMatchGrid } from './formulasGrid';

registerPlugin(TrimRows);
registerPlugin(UndoRedo);

// A cell that holds a pending value keeps its committed value in the data source. When the engine rewrites
// formula references for a row or column change, that committed formula text must follow the change too: a
// discard after a change it does not take back puts the committed text into the engine and leaves it in the
// data, so text written for the old layout pointed at the wrong row.
describe('PendingChanges with Formulas: the committed formula text of a held cell', () => {
  let grid;

  afterEach(() => {
    grid?.destroy();
    grid = null;
    jest.restoreAllMocks();
  });

  it('rewrites the committed formula of a cell with a pending formula on a bypass insert', () => {
    grid = createFormulasGrid();
    grid.hot.setDataAtCell(0, 2, '=A1*10');

    grid.hot.alter('insert_row_above', 0, 1, 'pendingChanges.bypass');

    expect(grid.pending.getChanges().cells).toEqual([
      { physicalRow: 1, prop: 2, oldValue: '=A2+B2', newValue: '=A2*10', valid: true },
    ]);
    expect(grid.data[1][2]).toBe('=A2+B2');
    expect(grid.hot.getDataAtCell(1, 2)).toBe(10);
    expectEngineToMatchGrid(grid);

    grid.pending.discard();

    expect(grid.data[1][2]).toBe('=A2+B2');
    expect(grid.hot.getDataAtCell(1, 2)).toBe(3);
    expect(grid.hot.getSourceDataAtCell(1, 2)).toBe('=A2+B2');
    expectEngineToMatchGrid(grid);
  });

  it('rewrites the committed formula of a cell with a pending plain value on a bypass insert', () => {
    grid = createFormulasGrid();
    grid.hot.setDataAtCell(0, 2, 5);

    grid.hot.alter('insert_row_above', 0, 1, 'pendingChanges.bypass');

    expect(grid.pending.getChanges().cells).toEqual([
      { physicalRow: 1, prop: 2, oldValue: '=A2+B2', newValue: 5, valid: true },
    ]);
    expect(grid.data[1][2]).toBe('=A2+B2');
    expect(grid.hot.getDataAtCell(1, 2)).toBe(5);
    expectEngineToMatchGrid(grid);

    grid.pending.discard();

    expect(grid.data[1][2]).toBe('=A2+B2');
    expect(grid.hot.getDataAtCell(1, 2)).toBe(3);
    expectEngineToMatchGrid(grid);
  });

  it('rewrites the committed formula of a held cell on a bypass removal', () => {
    grid = createFormulasGrid();
    grid.hot.setDataAtCell(2, 2, '=A3*3');

    grid.hot.alter('remove_row', 0, 1, 'pendingChanges.bypass');

    expect(grid.pending.getChanges().cells).toEqual([
      { physicalRow: 1, prop: 2, oldValue: '=A2*2', newValue: '=A2*3', valid: true },
    ]);
    expect(grid.data).toEqual([[10, 20, '=SUM(A1:A1)'], [100, 200, '=A2*2']]);
    expectEngineToMatchGrid(grid);

    grid.pending.discard();

    expect(grid.data).toEqual([[10, 20, '=SUM(A1:A1)'], [100, 200, '=A2*2']]);
    expect(grid.hot.getData()).toEqual([[10, 20, 10], [100, 200, 200]]);
    expectEngineToMatchGrid(grid);
  });

  it('rewrites the committed formula of a held cell on a bypass column insert', () => {
    grid = createFormulasGrid();
    grid.hot.setDataAtCell(0, 2, '=A1*10');

    grid.hot.alter('insert_col_start', 0, 1, 'pendingChanges.bypass');

    expect(grid.data[0]).toEqual([null, 1, 2, '=B1+C1']);

    grid.pending.discard();

    expect(grid.data[0]).toEqual([null, 1, 2, '=B1+C1']);
    expect(grid.hot.getDataAtCell(0, 3)).toBe(3);
    expectEngineToMatchGrid(grid);
  });

  it('takes the committed text back with a discard that removes the inserted row', () => {
    grid = createFormulasGrid();
    grid.hot.setDataAtCell(0, 2, '=A1*10');
    grid.hot.alter('insert_row_above', 0);

    expect(grid.data[1][2]).toBe('=A2+B2');
    expect(grid.pending.getChanges().cells).toEqual([
      { physicalRow: 1, prop: 2, oldValue: '=A2+B2', newValue: '=A2*10', valid: true },
    ]);

    grid.pending.discard();

    expect(grid.data).toEqual([[1, 2, '=A1+B1'], [10, 20, '=SUM(A1:A2)'], [100, 200, '=A3*2']]);
    expect(grid.hot.getData()).toEqual([[1, 2, 3], [10, 20, 11], [100, 200, 200]]);
    expectEngineToMatchGrid(grid);
  });

  it('keeps the committed text right for an inserted row the discard cannot remove', () => {
    grid = createFormulasGrid({ trimRows: true });
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    grid.hot.setDataAtCell(0, 2, '=A1*10');
    grid.hot.alter('insert_row_above', 0);
    // A trimmed row has no visual index, so the discard carries it over.
    grid.hot.getPlugin('trimRows').trimRow(0);

    grid.pending.discard();

    expect(grid.pending.getChanges().insertedRows).toEqual([0]);
    expect(grid.data[1][2]).toBe('=A2+B2');
    expect(grid.hot.getDataAtCell(0, 2)).toBe(3);
    expectEngineToMatchGrid(grid);
  });

  it('keeps the committed text right when the plugin is disabled after a bypass insert', () => {
    grid = createFormulasGrid();
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    grid.hot.setDataAtCell(0, 2, '=A1*10');
    grid.hot.alter('insert_row_above', 0, 1, 'pendingChanges.bypass');

    grid.pending.disablePlugin();

    expect(grid.data[1][2]).toBe('=A2+B2');
    expect(grid.hot.getDataAtCell(1, 2)).toBe(3);
    expectEngineToMatchGrid(grid);
  });

  it('puts the committed text back when the insert is undone', () => {
    grid = createFormulasGrid({ undoRedo: true });
    grid.hot.setDataAtCell(0, 2, '=A1*10');
    grid.hot.alter('insert_row_above', 0);

    grid.hot.getPlugin('undoRedo').undo();

    expect(grid.data).toEqual([[1, 2, '=A1+B1'], [10, 20, '=SUM(A1:A2)'], [100, 200, '=A3*2']]);
    expect(grid.pending.getChanges().cells).toEqual([
      { physicalRow: 0, prop: 2, oldValue: '=A1+B1', newValue: '=A1*10', valid: true },
    ]);
    expectEngineToMatchGrid(grid);

    grid.pending.discard();

    expect(grid.hot.getData()).toEqual([[1, 2, 3], [10, 20, 11], [100, 200, 200]]);
    expectEngineToMatchGrid(grid);
  });

  it('commits a pending formula over a committed one, rewritten for a marked row the commit removes', () => {
    grid = createFormulasGrid();
    grid.hot.setDataAtCell(2, 2, '=SUM(A1:A3)+1');
    grid.hot.alter('remove_row', 0);

    expect(grid.pending.commit()).toBe(true);

    // The committed text of the flushed cell is not the one written back for the removal: the pending one is.
    expect(grid.data).toEqual([[10, 20, '=SUM(A1:A1)'], [100, 200, '=SUM(A1:A2)+1']]);
    expect(grid.hot.getDataAtCell(1, 2)).toBe(111);
    expectEngineToMatchGrid(grid);
  });

  it('feeds an error formula back on discard', () => {
    grid = createFormulasGrid({ data: [[1, 0, '=A1/B1'], [2, null, '=A2*3']] });
    grid.hot.setDataAtCell(0, 2, '=A1+B1');

    expect(grid.hot.getDataAtCell(0, 2)).toBe(1);

    grid.pending.discard();

    expect(grid.data[0][2]).toBe('=A1/B1');
    expect(grid.hot.getDataAtCell(0, 2)).toBe('#DIV/0!');
    expectEngineToMatchGrid(grid);
  });

  it('turns the committed formula of a held cell into #REF! when the row it reads is removed', () => {
    grid = createFormulasGrid({ data: [[1, '=A2*2'], [5, null]] });
    grid.hot.setDataAtCell(0, 1, 9);

    grid.hot.alter('remove_row', 1, 1, 'pendingChanges.bypass');

    expect(grid.data[0][1]).toBe('=#REF!*2');
    expect(grid.hot.getDataAtCell(0, 1)).toBe(9);

    grid.pending.discard();

    expect(grid.data).toEqual([[1, '=#REF!*2']]);
    expect(grid.hot.getDataAtCell(0, 1)).toBe('#REF!');
    expectEngineToMatchGrid(grid);
  });
});
