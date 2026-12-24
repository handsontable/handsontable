import { registerPlugin, UndoRedo } from 'handsontable/plugins';
import { createFormulasGrid, expectEngineToMatchGrid } from './formulasGrid';

registerPlugin(UndoRedo);

// Undo and redo restore the grid on the layer each write went to. Whatever they restore, the formula engine
// must end up holding what the grid shows.
describe('PendingChanges with Formulas and UndoRedo', () => {
  let grid;

  afterEach(() => {
    grid?.destroy();
    grid = null;
  });

  const undoRedo = () => grid.hot.getPlugin('undoRedo');

  describe('inside a session', () => {
    it('keeps the engine on what the grid shows through an undo and a redo of pending edits', () => {
      grid = createFormulasGrid({ undoRedo: true });

      grid.hot.setDataAtCell(0, 0, 5);
      grid.hot.setDataAtCell(0, 0, 6);

      undoRedo().undo();
      expect(grid.hot.getDataAtCell(0, 2)).toBe(7);
      expectEngineToMatchGrid(grid);

      undoRedo().undo();
      expect(grid.hot.getDataAtCell(0, 2)).toBe(3);
      expect(grid.pending.hasChanges()).toBe(false);
      expectEngineToMatchGrid(grid);

      undoRedo().redo();
      expect(grid.hot.getDataAtCell(0, 2)).toBe(7);
      expectEngineToMatchGrid(grid);

      undoRedo().redo();
      expect(grid.hot.getDataAtCell(0, 2)).toBe(8);
      expectEngineToMatchGrid(grid);
    });

    it('keeps the engine on what the grid shows through an undo and a redo of a pending formula', () => {
      grid = createFormulasGrid({ undoRedo: true });

      grid.hot.setDataAtCell(0, 2, '=A1*10');

      undoRedo().undo();
      expect(grid.hot.getDataAtCell(0, 2)).toBe(3);
      expectEngineToMatchGrid(grid);

      undoRedo().redo();
      expect(grid.hot.getDataAtCell(0, 2)).toBe(10);
      expectEngineToMatchGrid(grid);
    });

    it('follows a pending edit and the write made before the session under it, undone one after the other', () => {
      grid = createFormulasGrid({ undoRedo: true, pendingChanges: { autoStart: false } });

      // Written to the data source: no session is open yet.
      grid.hot.setDataAtCell(0, 0, 50);
      grid.pending.start();
      grid.hot.setDataAtCell(0, 0, 5);

      undoRedo().undo();
      expect(grid.hot.getDataAtCell(0, 2)).toBe(52);
      expectEngineToMatchGrid(grid);

      undoRedo().undo();
      expect(grid.data[0][0]).toBe(1);
      expect(grid.hot.getDataAtCell(0, 2)).toBe(3);
      expectEngineToMatchGrid(grid);

      undoRedo().redo();
      undoRedo().redo();
      expect(grid.data[0][0]).toBe(50);
      expect(grid.hot.getDataAtCell(0, 2)).toBe(7);
      expectEngineToMatchGrid(grid);
    });

    it('keeps the engine on the pending value when an undo writes the data source under it', () => {
      grid = createFormulasGrid({ undoRedo: true });
      grid.hot.setDataAtCell(0, 0, 5);
      // One step: a pending edit of B1, and a server value written under the pending A1.
      grid.hot.batch(() => {
        grid.hot.setDataAtCell(0, 1, 7);
        grid.hot.setSourceDataAtCell(0, 0, 50, 'pendingChanges.bypass');
      });

      expect(grid.data[0][0]).toBe(50);
      expect(grid.hot.getDataAtCell(0, 2)).toBe(12);
      expectEngineToMatchGrid(grid);

      undoRedo().undo();

      // The data source went back to 1 under A1, which still shows 5; B1 shows its committed 2 again.
      expect(grid.data[0][0]).toBe(1);
      expect(grid.hot.getDataAtCell(0, 0)).toBe(5);
      expect(grid.hot.getDataAtCell(0, 2)).toBe(7);
      expectEngineToMatchGrid(grid);

      undoRedo().redo();

      expect(grid.data[0][0]).toBe(50);
      expect(grid.hot.getDataAtCell(0, 2)).toBe(12);
      expectEngineToMatchGrid(grid);
    });

    it('keeps the engine on the pending value when a listener of the undo makes a bypass write', () => {
      grid = createFormulasGrid({ undoRedo: true });
      grid.hot.setDataAtCell(0, 0, 5);
      grid.hot.batch(() => {
        grid.hot.setDataAtCell(0, 1, 7);
        grid.hot.setSourceDataAtCell(0, 0, 50, 'pendingChanges.bypass');
      });
      // A server value arrives while the undo runs.
      grid.hot.addHook('afterSetSourceDataAtCell', (changes, source) => {
        if (source === 'UndoRedo.undo') {
          grid.hot.setSourceDataAtCell(2, 1, 201, 'pendingChanges.bypass');
        }
      });

      undoRedo().undo();

      expect(grid.data[2][1]).toBe(201);
      expect(grid.hot.getDataAtCell(0, 0)).toBe(5);
      expect(grid.hot.getDataAtCell(0, 2)).toBe(7);
      expectEngineToMatchGrid(grid);
    });

    it('writes the engine once for an undone pending edit', () => {
      grid = createFormulasGrid({ undoRedo: true });
      grid.hot.setDataAtCell(0, 0, 5);

      const valuesUpdated = jest.fn();

      grid.engine.on('valuesUpdated', valuesUpdated);
      undoRedo().undo();

      expect(valuesUpdated).toHaveBeenCalledTimes(1);
    });

    it('keeps the redo of an undone pending edit available after the engine followed it', () => {
      grid = createFormulasGrid({ undoRedo: true });
      grid.hot.setDataAtCell(0, 0, 5);
      undoRedo().undo();

      // A selection or a render is no step, and must not become one because the engine was written.
      grid.hot.selectCell(1, 1);
      grid.hot.render();

      expect(undoRedo().isRedoAvailable()).toBe(true);
      expect(undoRedo().isUndoAvailable()).toBe(false);

      undoRedo().redo();

      expect(grid.hot.getDataAtCell(0, 2)).toBe(7);
      expect(undoRedo().isUndoAvailable()).toBe(true);
      expectEngineToMatchGrid(grid);
    });

    it('validates the dependents of an undone pending edit by the value they have then', async() => {
      const validator = jest.fn((value, callback) => callback(true));

      grid = createFormulasGrid({ undoRedo: true, columns: [{}, {}, { validator }] });
      grid.hot.setDataAtCell(0, 0, 5);
      await new Promise(resolve => setTimeout(resolve, 0));
      validator.mockClear();

      undoRedo().undo();
      await new Promise(resolve => setTimeout(resolve, 0));

      // C1 and C2 read A1.
      expect(validator.mock.calls.map(([value]) => value).sort()).toEqual([11, 3]);
    });
  });

  describe('a commit', () => {
    it('keeps the engine on what the grid shows after its undo and its redo', () => {
      grid = createFormulasGrid({ undoRedo: true });

      grid.hot.setDataAtCell(0, 0, 5);
      grid.hot.setDataAtCell(0, 2, '=A1*10');
      grid.pending.commit();

      undoRedo().undo();
      expect(grid.data[0]).toEqual([1, 2, '=A1+B1']);
      expect(grid.hot.getData()).toEqual([[1, 2, 3], [10, 20, 11], [100, 200, 200]]);
      expect(grid.pending.hasChanges()).toBe(false);
      expectEngineToMatchGrid(grid);

      undoRedo().redo();
      expect(grid.data[0]).toEqual([5, 2, '=A1*10']);
      expect(grid.hot.getData()).toEqual([[5, 2, 50], [10, 20, 15], [100, 200, 200]]);
      expectEngineToMatchGrid(grid);
    });

    it('keeps the engine on what the grid shows after an undo of a commit under a new pending edit', () => {
      grid = createFormulasGrid({ undoRedo: true });

      grid.hot.setDataAtCell(0, 0, 5);
      grid.pending.commit();
      // A new session holds the same cell.
      grid.hot.setDataAtCell(0, 0, 9);

      undoRedo().undo();
      undoRedo().undo();

      expect(grid.hot.getDataAtCell(0, 2)).toBe(grid.hot.getDataAtCell(0, 0) + 2);
      expectEngineToMatchGrid(grid);
    });

    it('keeps the engine on what the grid shows after an undo and a redo of a commit that removed a row', () => {
      grid = createFormulasGrid({ undoRedo: true });

      grid.hot.setDataAtCell(2, 0, 7);
      grid.hot.alter('remove_row', 0);
      grid.pending.commit();
      expectEngineToMatchGrid(grid);

      undoRedo().undo();
      expect(grid.data).toEqual([[1, 2, '=A1+B1'], [10, 20, '=SUM(A1:A2)'], [100, 200, '=A3*2']]);
      expect(grid.hot.getData()).toEqual([[1, 2, 3], [10, 20, 11], [100, 200, 200]]);
      expectEngineToMatchGrid(grid);

      undoRedo().redo();
      expect(grid.hot.getDataAtCol(0)).toEqual([10, 7]);
      expectEngineToMatchGrid(grid);
    });
  });

  describe('rows and columns', () => {
    it('follows the undo and the redo of an inserted row, in the engine and in the formula text', () => {
      grid = createFormulasGrid({ undoRedo: true });

      grid.hot.alter('insert_row_above', 0);
      expect(grid.data[1][2]).toBe('=A2+B2');

      undoRedo().undo();
      expect(grid.data).toEqual([[1, 2, '=A1+B1'], [10, 20, '=SUM(A1:A2)'], [100, 200, '=A3*2']]);
      expect(grid.pending.hasChanges()).toBe(false);
      expectEngineToMatchGrid(grid);

      undoRedo().redo();
      expect(grid.data[1][2]).toBe('=A2+B2');
      expect(grid.pending.getChanges().insertedRows).toEqual([0]);
      expect(grid.pending.getChanges().cells).toEqual([]);
      expect(grid.hot.getDataAtCol(2)).toEqual([null, 3, 11, 200]);
      expectEngineToMatchGrid(grid);
    });

    it('follows the undo of an inserted row below a pending edit', () => {
      grid = createFormulasGrid({ undoRedo: true });
      grid.hot.setDataAtCell(2, 0, 7);
      grid.hot.alter('insert_row_above', 0);

      undoRedo().undo();

      expect(grid.pending.getChanges().cells).toEqual([
        { physicalRow: 2, prop: 0, oldValue: 100, newValue: 7, valid: true },
      ]);
      expect(grid.hot.getDataAtCol(2)).toEqual([3, 11, 14]);
      expectEngineToMatchGrid(grid);
    });

    it('follows the undo and the redo of a mark', () => {
      grid = createFormulasGrid({ undoRedo: true });
      grid.hot.setDataAtCell(0, 0, 5);
      grid.hot.alter('remove_row', 0);

      undoRedo().undo();
      expect(grid.pending.getChanges().removedRows).toEqual([]);
      expect(grid.hot.getDataAtCol(2)).toEqual([7, 15, 200]);
      expectEngineToMatchGrid(grid);

      undoRedo().redo();
      expect(grid.pending.getChanges().removedRows).toEqual([0]);
      expectEngineToMatchGrid(grid);
    });
  });

  describe('a discard', () => {
    it('keeps the engine on what the grid shows when undo is pressed after it', () => {
      grid = createFormulasGrid({ undoRedo: true });
      grid.hot.setDataAtCell(0, 0, 5);
      grid.pending.discard();

      undoRedo().undo();

      expectEngineToMatchGrid(grid);
      expect(grid.hot.getDataAtCell(0, 2)).toBe(3);
    });

    it('keeps the engine on what the grid shows when an edit made before the session is undone after it', () => {
      grid = createFormulasGrid({ undoRedo: true, pendingChanges: { autoStart: false } });
      grid.hot.setDataAtCell(0, 0, 50);
      grid.pending.start();
      grid.hot.setDataAtCell(0, 1, 5);
      grid.pending.discard();

      undoRedo().undo();

      expect(grid.data[0][0]).toBe(1);
      expect(grid.hot.getDataAtCell(0, 2)).toBe(3);
      expectEngineToMatchGrid(grid);

      undoRedo().redo();

      expect(grid.hot.getDataAtCell(0, 2)).toBe(52);
      expectEngineToMatchGrid(grid);
    });
  });
});
