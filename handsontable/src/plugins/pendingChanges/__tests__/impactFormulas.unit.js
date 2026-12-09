import { registerPlugin, UndoRedo } from 'handsontable/plugins';
import { createEngine, createFormulasGrid, SHEET_NAME } from './formulasGrid';

registerPlugin(UndoRedo);

describe('PendingChanges impact on formula cells', () => {
  let grid;

  const createGrid = (pendingChanges = { showImpact: true }, data = [[10, 5, '=A1*B1'], [1, 2, '=SUM(C1:C1)+A2']]) => {
    grid = createFormulasGrid({ data, pendingChanges, undoRedo: true });

    return grid.pending;
  };

  afterEach(() => {
    grid?.destroy();
    grid = null;
  });

  it('lets a beforeChange listener and the overlay write read the committed value of a dependent', () => {
    const seen = [];

    createGrid(true);
    grid.hot.addHook('beforeChange', () => seen.push(grid.hot.getDataAtCell(0, 2)));
    grid.hot.addHook('afterSetDataAtCell', () => seen.push(grid.hot.getDataAtCell(0, 2)));
    grid.hot.setDataAtCell(0, 0, 20);

    // `afterSetDataAtCell` runs after the overlay took the value: the engine still holds the committed one until
    // the Formulas plugin's own listener of that hook writes it.
    expect(seen[0]).toBe(50);
    expect(grid.hot.getDataAtCell(0, 2)).toBe(100);
  });

  it('reports a formula cell that reads a changed cell, and the one that reads that formula', () => {
    const plugin = createGrid();

    grid.hot.setDataAtCell(0, 0, 20);

    expect(plugin.getChanges().affected).toEqual([
      { physicalRow: 0, prop: 2, oldValue: 50, newValue: 100 },
      { physicalRow: 1, prop: 2, oldValue: 51, newValue: 101 },
    ]);
    expect(plugin.getChanges().cells).toHaveLength(1);
  });

  it('keeps the first committed value across later edits', () => {
    const plugin = createGrid();

    grid.hot.setDataAtCell(0, 0, 20);
    grid.hot.setDataAtCell(0, 1, 6);
    grid.hot.setDataAtCell(0, 0, 30);

    expect(plugin.getChanges().affected[0]).toEqual({ physicalRow: 0, prop: 2, oldValue: 50, newValue: 180 });
  });

  it('reports nothing once the change is typed back', () => {
    const plugin = createGrid();

    grid.hot.setDataAtCell(0, 0, 20);
    grid.hot.setDataAtCell(0, 0, 10);

    expect(plugin.getChanges().affected).toEqual([]);
  });

  it('reports nothing after a commit or a discard', () => {
    const plugin = createGrid();

    grid.hot.setDataAtCell(0, 0, 20);
    plugin.commit();

    expect(plugin.getChanges().affected).toEqual([]);
    expect(grid.hot.getDataAtCell(0, 2)).toBe(100);

    grid.hot.setDataAtCell(0, 0, 30);

    expect(plugin.getChanges().affected[0]).toEqual({ physicalRow: 0, prop: 2, oldValue: 100, newValue: 150 });

    plugin.discard();

    expect(plugin.getChanges().affected).toEqual([]);
    expect(grid.hot.getDataAtCell(0, 2)).toBe(100);
  });

  it('never writes a formula dependent, and a discard brings its value back', () => {
    const data = [[10, 5, '=A1*B1']];
    const plugin = createGrid({ showImpact: true }, data);

    grid.hot.setDataAtCell(0, 0, 20);

    expect(plugin.getChanges().cells.map(cell => cell.prop)).toEqual([0]);

    plugin.commit();

    expect(data[0]).toEqual([20, 5, '=A1*B1']);

    grid.hot.setDataAtCell(0, 0, 30);
    plugin.discard();

    expect(grid.hot.getDataAtCell(0, 2)).toBe(100);
    expect(data[0][2]).toBe('=A1*B1');
  });

  it('hands the affected cells to the commit hooks, and never to afterChange', () => {
    const beforeCommitChanges = jest.fn();
    const afterCommitChanges = jest.fn();
    const afterChange = jest.fn();
    const plugin = createGrid();

    grid.hot.addHook('beforeCommitChanges', beforeCommitChanges);
    grid.hot.addHook('afterCommitChanges', afterCommitChanges);
    grid.hot.setDataAtCell(0, 0, 20);
    grid.hot.addHook('afterChange', afterChange);
    plugin.commit();

    expect(beforeCommitChanges.mock.calls[0][0].affected).toHaveLength(2);
    expect(afterCommitChanges.mock.calls[0][0].affected).toHaveLength(2);
    expect(afterChange.mock.calls[0][0]).toEqual([[0, 0, 10, 20]]);
  });

  it('tracks a change that an undo and a redo make', () => {
    const plugin = createGrid();

    grid.hot.setDataAtCell(0, 0, 20);
    grid.hot.getPlugin('undoRedo').undo();

    expect(plugin.getChanges().affected).toEqual([]);

    grid.hot.getPlugin('undoRedo').redo();

    expect(plugin.getChanges().affected[0]).toEqual({ physicalRow: 0, prop: 2, oldValue: 50, newValue: 100 });
  });

  it('tracks a pending value a redo brings back, which no beforeChange precedes', () => {
    const plugin = createGrid(true);

    grid.hot.setDataAtCell(0, 0, 20);
    grid.hot.getPlugin('undoRedo').undo();
    grid.hot.updateSettings({ pendingChanges: { showImpact: true } });
    grid.hot.getPlugin('undoRedo').redo();

    expect(plugin.getChanges().affected[0]).toEqual({ physicalRow: 0, prop: 2, oldValue: 50, newValue: 100 });
  });

  it('tracks a change that setSourceDataAtCell() makes', () => {
    const plugin = createGrid();

    grid.hot.setSourceDataAtCell(0, 0, 20);

    expect(plugin.getChanges().affected[0]).toEqual({ physicalRow: 0, prop: 2, oldValue: 50, newValue: 100 });
  });

  it('does not report a formula cell the user overwrote', () => {
    const plugin = createGrid();

    grid.hot.setDataAtCell(0, 2, 7);
    grid.hot.setDataAtCell(0, 0, 20);

    expect(plugin.getChanges().affected).toEqual([{ physicalRow: 1, prop: 2, oldValue: 51, newValue: 8 }]);
  });

  it('keeps no committed value for a formula cell the user overwrote, also once the formula is typed back', () => {
    const plugin = createGrid();

    // A formula of the user's own: the engine lists the cell as a dependent of A1, with the pending result.
    grid.hot.setDataAtCell(0, 2, '=A1*3');
    grid.hot.setDataAtCell(0, 0, 20);
    // The formula is back: the cell is not pending, and the value it had before the changes is unknown.
    grid.hot.setDataAtCell(0, 2, '=A1*B1');

    expect(plugin.getChanges().affected).toEqual([{ physicalRow: 1, prop: 2, oldValue: 51, newValue: 101 }]);
  });

  it('does not report a formula cell overwritten after its baseline was kept', () => {
    const plugin = createGrid();

    grid.hot.setDataAtCell(0, 0, 20);
    grid.hot.setDataAtCell(0, 2, 7);

    expect(plugin.getChanges().affected.map(cell => cell.physicalRow)).toEqual([1]);
  });

  it('does not track a write that bypasses the session', () => {
    const plugin = createGrid();

    grid.hot.setDataAtCell(0, 0, 20, 'pendingChanges.bypass');

    expect(plugin.getChanges().affected).toEqual([]);
  });

  it('holds nothing with showImpact off, and tracks from the moment it is turned on', () => {
    const plugin = createGrid(true);

    grid.hot.setDataAtCell(0, 0, 20);

    expect(plugin.getChanges().affected).toEqual([]);

    grid.hot.updateSettings({ pendingChanges: { showImpact: true } });

    // The first change was made before: its baseline is gone.
    expect(plugin.getChanges().affected).toEqual([]);

    grid.hot.setDataAtCell(0, 1, 6);

    expect(plugin.getChanges().affected[0]).toEqual({ physicalRow: 0, prop: 2, oldValue: 100, newValue: 120 });
  });

  it('reports a formula cell in a row a filter hides only once the row is shown again', () => {
    const plugin = createGrid();

    grid.hot.setDataAtCell(0, 0, 20);
    grid.hot.rowIndexMapper.createAndRegisterIndexMap('test', 'trimming').setValueAtIndex(1, true);
    grid.hot.render();

    expect(plugin.getChanges().affected.map(cell => cell.physicalRow)).toEqual([0]);

    grid.hot.rowIndexMapper.unregisterMap('test');

    expect(plugin.getChanges().affected.map(cell => cell.physicalRow)).toEqual([0, 1]);
  });

  it('keeps the committed value of a formula cell in a trimmed row', () => {
    const plugin = createGrid();

    grid.hot.rowIndexMapper.createAndRegisterIndexMap('test', 'trimming').setValueAtIndex(1, true);
    grid.hot.setDataAtCell(0, 0, 20);
    grid.hot.rowIndexMapper.unregisterMap('test');

    expect(plugin.getChanges().affected).toEqual([
      { physicalRow: 0, prop: 2, oldValue: 50, newValue: 100 },
      { physicalRow: 1, prop: 2, oldValue: 51, newValue: 101 },
    ]);
  });

  describe('a committed value that no longer describes the committed data', () => {
    const data = () => [[1, 2, '=A1+B1'], [0, 0, 0]];

    it.each([
      ['an undo', () => grid.hot.getPlugin('undoRedo').undo()],
      ['the committed value typed back', () => grid.hot.setDataAtCell(0, 0, 1)],
    ])('is dropped once nothing is pending (%s), so a server write shows no impact', (name, takeBack) => {
      const plugin = createGrid({ showImpact: true }, data());

      grid.hot.setDataAtCell(0, 0, 5);
      takeBack();

      expect(plugin.hasChanges()).toBe(false);

      grid.hot.setDataAtCell(0, 1, 10, 'pendingChanges.bypass');

      expect(grid.hot.getDataAtCell(0, 2)).toBe(11);
      expect(plugin.getChanges().affected).toEqual([]);

      // A new change is measured from the committed data as it is now.
      grid.hot.setDataAtCell(0, 0, 2);

      expect(plugin.getChanges().affected).toEqual([{ physicalRow: 0, prop: 2, oldValue: 11, newValue: 12 }]);
    });

    it('is dropped for the dependents of a cell a server write changes', () => {
      const plugin = createGrid({ showImpact: true }, data());

      grid.hot.setDataAtCell(0, 0, 5);

      expect(plugin.getChanges().affected).toEqual([{ physicalRow: 0, prop: 2, oldValue: 3, newValue: 7 }]);

      grid.hot.setSourceDataAtCell(0, 1, 10, 'pendingChanges.bypass');

      // 1 + 10 is the committed result now, which the engine cannot give while it holds the pending 5.
      expect(plugin.getChanges().affected).toEqual([]);
      expect(plugin.getChanges().cells).toHaveLength(1);
    });
  });

  it('keeps a batchEvaluation hold for a change whose dependents are kept already, and reports them right', () => {
    const engine = createEngine();

    grid = createFormulasGrid({
      data: [[1, '=SUM(A1:A3)'], [2, null], [3, null]],
      formulas: { engine, sheetName: SHEET_NAME, batchEvaluation: true },
      pendingChanges: { showImpact: true },
    }, engine);

    const resume = jest.spyOn(engine, 'resumeEvaluation');

    grid.hot.batch(() => {
      grid.hot.setDataAtCell(0, 0, 10);
      resume.mockClear();
      grid.hot.setDataAtCell(1, 0, 20);

      // The sum was kept at the first change; the second reads no value, so the held write is not recalculated.
      expect(resume).not.toHaveBeenCalled();
      expect(engine.isEvaluationSuspended()).toBe(true);
    });

    resume.mockRestore();

    expect(grid.pending.getChanges().affected).toEqual([{ physicalRow: 0, prop: 1, oldValue: 6, newValue: 33 }]);
  });
});

