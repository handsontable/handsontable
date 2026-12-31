import { registerPlugin, ColumnSummary, UndoRedo } from 'handsontable/plugins';
import { createFormulasGrid, expectEngineToMatchGrid } from './formulasGrid';
import { waitUntil } from '../../../../test/helpers/common';

registerPlugin(ColumnSummary);
registerPlugin(UndoRedo);

// With the Formulas plugin, the engine holds what the grid shows: formulas are calculated from the pending
// values while a session is open, and from the committed ones once it is discarded.
describe('PendingChanges with Formulas', () => {
  let grid;

  afterEach(() => {
    grid?.destroy();
    grid = null;
    jest.restoreAllMocks();
  });

  describe('a pending edit', () => {
    it('recalculates the dependents at once and leaves the data source alone', () => {
      grid = createFormulasGrid();

      grid.hot.setDataAtCell(0, 0, 5);

      expect(grid.hot.getDataAtCell(0, 2)).toBe(7);
      expect(grid.hot.getDataAtCell(1, 2)).toBe(15);
      expect(grid.data[0]).toEqual([1, 2, '=A1+B1']);
      expectEngineToMatchGrid(grid);
    });

    it('lists the edited cell only, never a dependent', () => {
      grid = createFormulasGrid();

      grid.hot.setDataAtCell(0, 0, 5);

      expect(grid.pending.getChanges().cells).toEqual([
        { physicalRow: 0, prop: 0, oldValue: 1, newValue: 5, valid: true },
      ]);
      expect(grid.pending.isCellChanged(0, 2)).toBe(false);
      expect(grid.pending.isCellChanged(1, 2)).toBe(false);
    });

    it('commits without writing the engine, and reports the edited cell only', () => {
      grid = createFormulasGrid();

      const afterChange = jest.fn();

      grid.hot.addHook('afterChange', afterChange);
      grid.hot.setDataAtCell(0, 0, 5);

      const setCellContents = jest.spyOn(grid.engine, 'setCellContents');
      const setSheetContent = jest.spyOn(grid.engine, 'setSheetContent');

      expect(grid.pending.commit()).toBe(true);

      expect(setCellContents).not.toHaveBeenCalled();
      expect(setSheetContent).not.toHaveBeenCalled();
      expect(afterChange).toHaveBeenCalledTimes(1);
      expect(afterChange).toHaveBeenCalledWith([[0, 0, 1, 5]], 'pendingChanges.commit');
      expect(grid.data[0]).toEqual([5, 2, '=A1+B1']);
      expect(grid.hot.getDataAtCell(0, 2)).toBe(7);
      expectEngineToMatchGrid(grid);
    });
  });

  describe('a formula as a pending value', () => {
    it('keeps the text pending and shows the result when typed into a plain cell', () => {
      grid = createFormulasGrid();

      grid.hot.setDataAtCell(0, 1, '=A1*20');

      expect(grid.hot.getDataAtCell(0, 1)).toBe(20);
      expect(grid.hot.getSourceDataAtCell(0, 1)).toBe('=A1*20');
      expect(grid.hot.getDataAtCell(0, 2)).toBe(21);
      expect(grid.data[0][1]).toBe(2);
      expect(grid.pending.getChanges().cells).toEqual([
        { physicalRow: 0, prop: 1, oldValue: 2, newValue: '=A1*20', valid: true },
      ]);
    });

    it('keeps an edited formula pending and commits its text', () => {
      grid = createFormulasGrid();

      grid.hot.setDataAtCell(0, 2, '=A1*10');

      expect(grid.hot.getDataAtCell(0, 2)).toBe(10);
      expect(grid.data[0][2]).toBe('=A1+B1');

      grid.pending.commit();

      expect(grid.data[0][2]).toBe('=A1*10');
      expectEngineToMatchGrid(grid);
    });
  });

  describe('discard()', () => {
    it('puts the engine back on the committed values', () => {
      grid = createFormulasGrid();
      grid.hot.setDataAtCell(0, 0, 5);
      grid.hot.setDataAtCell(2, 1, 999);

      expect(grid.pending.discard()).toBe(true);

      expect(grid.hot.getData()).toEqual([[1, 2, 3], [10, 20, 11], [100, 200, 200]]);
      expect(grid.engineSheet()).toEqual([[1, 2, '=A1+B1'], [10, 20, '=SUM(A1:A2)'], [100, 200, '=A3*2']]);
      expectEngineToMatchGrid(grid);
    });

    it('takes a typed formula out of the engine and puts an edited one back', () => {
      grid = createFormulasGrid();
      grid.hot.setDataAtCell(0, 1, '=A1*20');
      grid.hot.setDataAtCell(0, 2, '=A1*10');

      grid.pending.discard();

      expect(grid.engineSheet()[0]).toEqual([1, 2, '=A1+B1']);
      expect(grid.hot.getDataAtCell(0, 2)).toBe(3);
    });

    it('leaves the engine alone when beforeDiscardChanges vetoes', () => {
      grid = createFormulasGrid({ beforeDiscardChanges: () => false });
      grid.hot.setDataAtCell(0, 0, 5);

      expect(grid.pending.discard()).toBe(false);

      expect(grid.engineValue(0, 0)).toBe(5);
      expect(grid.hot.getDataAtCell(0, 2)).toBe(7);
    });

    it('keeps a later commit of another cell from writing a discarded value', () => {
      grid = createFormulasGrid();
      grid.hot.setDataAtCell(0, 0, 5);
      grid.pending.discard();
      grid.hot.setDataAtCell(1, 1, 21);
      grid.pending.commit();

      expect(grid.hot.getDataAtCell(0, 2)).toBe(3);
      expectEngineToMatchGrid(grid);
    });

    it('shows the listeners of afterDiscardChanges the values calculated from the committed ones', () => {
      const seen = [];

      grid = createFormulasGrid({
        afterDiscardChanges() {
          seen.push(this.getDataAtCell(0, 2), this.getDataAtCell(1, 2));
        },
      });
      grid.hot.setDataAtCell(0, 0, 5);
      grid.pending.discard();

      expect(seen).toEqual([3, 11]);
    });

    it('recalculates after the session is closed, so a listener of the recalculation reads one state', () => {
      const seen = [];

      grid = createFormulasGrid();
      grid.hot.setDataAtCell(0, 0, 5);
      grid.hot.addHook('afterFormulasValuesUpdate', () => {
        seen.push([grid.hot.getDataAtCell(0, 0), grid.hot.getDataAtCell(0, 2), grid.pending.hasChanges()]);
      });
      grid.pending.discard();

      expect(seen).toEqual([[1, 3, false]]);
    });

    it('validates a formula cell again by the value calculated from the committed ones', async() => {
      const validator = jest.fn((value, callback) => callback(value < 5));

      grid = createFormulasGrid({ columns: [{}, {}, { validator }] });
      grid.hot.setDataAtCell(0, 0, 5);
      await waitUntil(() => grid.hot.getCellMeta(0, 2).valid === false);
      validator.mockClear();

      grid.pending.discard();
      await waitUntil(() => grid.hot.getCellMeta(0, 2).valid === true);

      // C1 went from 7 back to 3.
      expect(validator.mock.calls.map(([value]) => value)).toContain(3);
    });

    it('works without the Formulas plugin', () => {
      grid = createFormulasGrid({ formulas: false });
      grid.hot.setDataAtCell(0, 0, 5);

      expect(grid.pending.discard()).toBe(true);
      expect(grid.hot.getDataAtCell(0, 0)).toBe(1);
    });
  });

  describe('a session that ends without discard()', () => {
    it('puts the engine back when the plugin is turned off in the settings with pending changes', () => {
      grid = createFormulasGrid();
      grid.hot.setDataAtCell(0, 0, 5);

      // One warning tells that the pending changes were dropped.
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

      grid.hot.updateSettings({ pendingChanges: false });

      expect(warn).toHaveBeenCalledTimes(1);
      expect(grid.hot.getDataAtCell(0, 0)).toBe(1);
      expect(grid.hot.getDataAtCell(0, 2)).toBe(3);
      expectEngineToMatchGrid(grid);
    });

    it('puts the engine back when disablePlugin() is called with pending changes', () => {
      grid = createFormulasGrid();
      grid.hot.setDataAtCell(0, 0, 5);
      grid.hot.setDataAtCell(0, 2, '=A1*10');

      // One warning tells that the pending changes were dropped.
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

      grid.pending.disablePlugin();

      expect(warn).toHaveBeenCalledTimes(1);
      expect(grid.engineSheet()).toEqual([[1, 2, '=A1+B1'], [10, 20, '=SUM(A1:A2)'], [100, 200, '=A3*2']]);
      expect(grid.hot.getDataAtCell(1, 2)).toBe(11);
      expectEngineToMatchGrid(grid);
    });

    it('holds the loaded data after loadData()', () => {
      grid = createFormulasGrid();
      grid.hot.setDataAtCell(0, 0, 5);

      grid.hot.loadData([[7, 8, '=A1+B1']]);

      expect(grid.hot.getDataAtCell(0, 2)).toBe(15);
      expect(grid.pending.hasChanges()).toBe(false);
      expectEngineToMatchGrid(grid);
    });

    it('holds the new data after updateData() with another array', () => {
      grid = createFormulasGrid();
      grid.hot.setDataAtCell(0, 0, 5);

      // One warning tells that the pending changes were dropped.
      jest.spyOn(console, 'warn').mockImplementation(() => {});
      grid.hot.updateData([[7, 8, '=A1+B1'], [1, 1, '=A2+B2'], [2, 2, '=A3+B3']]);

      expect(grid.hot.getDataAtCol(2)).toEqual([15, 2, 4]);
      expect(grid.pending.hasChanges()).toBe(false);
      expectEngineToMatchGrid(grid);
    });

    it('holds the new data after updateSettings() with another array', () => {
      grid = createFormulasGrid();
      grid.hot.setDataAtCell(0, 0, 5);

      // One warning tells that the pending changes were dropped.
      jest.spyOn(console, 'warn').mockImplementation(() => {});
      grid.hot.updateSettings({ data: [[7, 8, '=A1+B1'], [1, 1, '=A2+B2'], [2, 2, '=A3+B3']] });

      expect(grid.hot.getDataAtCol(2)).toEqual([15, 2, 4]);
      expectEngineToMatchGrid(grid);
    });

    it('keeps the pending values in the engine through a settings update that keeps the session', () => {
      grid = createFormulasGrid();
      grid.hot.setDataAtCell(0, 0, 5);

      grid.hot.updateSettings({});

      expect(grid.pending.hasChanges()).toBe(true);
      expect(grid.hot.getDataAtCell(0, 2)).toBe(7);
      expectEngineToMatchGrid(grid);
    });

    it('holds the committed values when a column layout change ends a session with an inserted column', () => {
      grid = createFormulasGrid({
        data: [{ a: 1, b: 2, c: '=A1+B1' }],
        columns: [{ data: 'a' }, { data: 'b' }, { data: 'c' }],
      });
      grid.hot.setDataAtCell(0, 0, 5);
      grid.hot.alter('insert_row_below', 0);

      // Another number of columns restarts the index mapper, and the rows flagged as inserted stay; a session
      // that cannot keep its flags ends. Either way the engine must hold what the grid shows.
      grid.hot.updateSettings({ columns: [{ data: 'a' }, { data: 'c' }] });

      const a1 = grid.hot.getDataAtCell(0, 0);

      expect(grid.engineValue(0, 0)).toBe(a1);
    });
  });

  describe('a bypass write to a cell that holds a pending value', () => {
    it('keeps the engine on the pending value (setDataAtCell)', () => {
      grid = createFormulasGrid();
      grid.hot.setDataAtCell(0, 0, 5);

      grid.hot.setDataAtCell(0, 0, 50, 'pendingChanges.bypass');

      expect(grid.data[0][0]).toBe(50);
      expect(grid.hot.getDataAtCell(0, 0)).toBe(5);
      expect(grid.hot.getDataAtCell(0, 2)).toBe(7);
      expectEngineToMatchGrid(grid);
    });

    it('shows an afterChange listener of the bypass write the results of the pending value', () => {
      const seen = [];

      grid = createFormulasGrid();
      grid.hot.setDataAtCell(0, 0, 5);
      grid.hot.addHook('afterChange', (changes, source) => {
        seen.push([source, grid.hot.getDataAtCell(0, 2)]);
      });
      grid.hot.setDataAtCell(0, 0, 50, 'pendingChanges.bypass');

      expect(seen).toEqual([['pendingChanges.bypass', 7]]);
    });

    it('shows a listener added before the plugin was enabled the results of the pending value', () => {
      const seen = [];

      grid = createFormulasGrid({ pendingChanges: false });
      grid.hot.addHook('afterChange', (changes, source) => {
        if (source === 'pendingChanges.bypass') {
          seen.push(grid.hot.getDataAtCell(0, 2));
        }
      });
      grid.hot.updateSettings({ pendingChanges: true });

      const pending = grid.hot.getPlugin('pendingChanges');

      grid.hot.setDataAtCell(0, 0, 5);
      grid.hot.setDataAtCell(0, 0, 50, 'pendingChanges.bypass');

      expect(pending.hasChanges()).toBe(true);
      expect(seen).toEqual([7]);
    });

    it('writes the pending value back once for a cell the bypass call writes twice', () => {
      grid = createFormulasGrid();
      grid.hot.setDataAtCell(0, 0, 5);

      const setCellContents = jest.spyOn(grid.engine, 'setCellContents');

      grid.hot.setDataAtCell([[0, 0, 50], [0, 0, 60]], 'pendingChanges.bypass');

      // The two writes of the call, then the pending value once.
      expect(setCellContents).toHaveBeenCalledTimes(3);
      expect(grid.hot.getDataAtCell(0, 2)).toBe(7);
      expectEngineToMatchGrid(grid);
    });

    it('keeps the engine on the pending value (setSourceDataAtCell)', () => {
      grid = createFormulasGrid();
      grid.hot.setDataAtCell(0, 0, 5);

      grid.hot.setSourceDataAtCell(0, 0, 50, 'pendingChanges.bypass');

      expect(grid.data[0][0]).toBe(50);
      expect(grid.hot.getDataAtCell(0, 2)).toBe(7);
      expectEngineToMatchGrid(grid);
    });

    it('keeps the engine on the pending value of the record when the rows are sorted', () => {
      grid = createFormulasGrid({ data: [[1, '=A1*10'], [2, '=A2*10'], [3, '=A3*10']] });
      grid.hot.rowIndexMapper.setIndexesSequence([2, 1, 0]);
      // Visual row 0 is physical row 2.
      grid.hot.setDataAtCell(0, 0, 5);

      grid.hot.setDataAtCell(0, 0, 50, 'pendingChanges.bypass');

      expect(grid.data[2][0]).toBe(50);
      expect(grid.hot.getDataAtCell(0, 0)).toBe(5);
      expect(grid.hot.getDataAtCell(0, 1)).toBe(50);
    });

    it('keeps the engine on the pending value after a bypass write that waited for a validator', async() => {
      const answers = [];

      grid = createFormulasGrid({
        // The validator answers when the test says so.
        columns: [{ validator: (value, callback) => answers.push(() => callback(true)) }, {}, {}],
      });
      grid.hot.setDataAtCell(0, 0, 5);
      await waitUntil(() => answers.length === 1);
      answers.shift()();
      await waitUntil(() => grid.pending.getChanges().cells.length === 1);

      grid.hot.setDataAtCell(0, 0, 50, 'pendingChanges.bypass');
      await waitUntil(() => answers.length === 1);

      // The server value waits for its answer: nothing reached the data source or the engine yet.
      expect(grid.data[0][0]).toBe(1);

      answers.shift()();
      await waitUntil(() => grid.data[0][0] === 50);
      // The pending value is validated again after the bypass write.
      await waitUntil(() => answers.length === 1);
      answers.shift()();
      await waitUntil(() => !grid.pending.hasPendingValidations());

      expect(grid.hot.getDataAtCell(0, 0)).toBe(5);
      expect(grid.hot.getDataAtCell(0, 2)).toBe(7);
      expectEngineToMatchGrid(grid);
    });

    it('returns to the bypassed value on discard', () => {
      grid = createFormulasGrid();
      grid.hot.setDataAtCell(0, 0, 5);
      grid.hot.setDataAtCell(0, 0, 50, 'pendingChanges.bypass');

      grid.pending.discard();

      expect(grid.hot.getDataAtCell(0, 2)).toBe(52);
      expectEngineToMatchGrid(grid);
    });

    it('leaves the engine on the written value when it equals the pending one', () => {
      grid = createFormulasGrid();
      grid.hot.setDataAtCell(0, 0, 5);

      const setCellContents = jest.spyOn(grid.engine, 'setCellContents');

      grid.hot.setDataAtCell(0, 0, 5, 'pendingChanges.bypass');

      expect(grid.pending.hasChanges()).toBe(false);
      // The write itself, and nothing after it.
      expect(setCellContents).toHaveBeenCalledTimes(1);
      expect(grid.hot.getDataAtCell(0, 2)).toBe(7);
      expectEngineToMatchGrid(grid);
    });

    it('lets a bypass write to a cell with no pending value reach the engine, written once', () => {
      grid = createFormulasGrid();
      grid.hot.setDataAtCell(1, 1, 21);

      const setCellContents = jest.spyOn(grid.engine, 'setCellContents');

      grid.hot.setDataAtCell(0, 0, 50, 'pendingChanges.bypass');

      expect(setCellContents).toHaveBeenCalledTimes(1);
      expect(grid.hot.getDataAtCell(0, 2)).toBe(52);
      expectEngineToMatchGrid(grid);
    });

    it('keeps the engine on the pending value for object rows', () => {
      grid = createFormulasGrid({
        data: [{ a: 1, b: 2, c: '=A1+B1' }],
        columns: [{ data: 'a' }, { data: 'b' }, { data: 'c' }],
      });
      grid.hot.setDataAtCell(0, 0, 5);

      grid.hot.setDataAtCell(0, 0, 50, 'pendingChanges.bypass');

      expect(grid.data[0].a).toBe(50);
      expect(grid.hot.getDataAtCell(0, 2)).toBe(7);
    });

    it('keeps a pending formula in the engine over a bypassed plain value', () => {
      grid = createFormulasGrid();
      grid.hot.setDataAtCell(0, 1, '=A1*20');

      grid.hot.setSourceDataAtCell(0, 1, 9, 'pendingChanges.bypass');

      expect(grid.hot.getDataAtCell(0, 1)).toBe(20);
      expect(grid.hot.getDataAtCell(0, 2)).toBe(21);
      expectEngineToMatchGrid(grid);
    });
  });

  describe('getCommittedDataAtCell()', () => {
    it('returns the plain value a typed formula replaced', () => {
      grid = createFormulasGrid();
      grid.hot.setDataAtCell(0, 1, '=A1*20');

      expect(grid.pending.getCommittedDataAtCell(0, 1)).toBe(2);
    });

    it('returns the formula text an edited formula cell held', () => {
      grid = createFormulasGrid();
      grid.hot.setDataAtCell(0, 2, '=A1*10');

      expect(grid.pending.getCommittedDataAtCell(0, 2)).toBe('=A1+B1');
    });

    it('returns the formula text a plain value replaced', () => {
      grid = createFormulasGrid();
      grid.hot.setDataAtCell(0, 2, 42);

      expect(grid.pending.getCommittedDataAtCell(0, 2)).toBe('=A1+B1');
    });

    it('returns the formula text of the record when the rows are reordered', () => {
      grid = createFormulasGrid({ data: [[1, '=A1*10'], [2, '=A2*20']] });
      grid.hot.setDataAtCell(1, 1, 42);
      grid.hot.rowIndexMapper.setIndexesSequence([1, 0]);

      expect(grid.pending.getCommittedDataAtCell(0, 1)).toBe('=A2*20');
    });

    it('reads a plain cell with a plain pending value as before', () => {
      grid = createFormulasGrid({ columns: [{ valueGetter: value => `<${value}>` }, {}, {}] });
      grid.hot.setDataAtCell(0, 0, 5);

      // Through the column's value getter, as any read of the cell.
      expect(grid.pending.getCommittedDataAtCell(0, 0)).toBe('<1>');
    });

    it('treats an escaped formula as a plain value, and a lone equals sign as a formula', () => {
      grid = createFormulasGrid({ columns: [{ valueGetter: value => `<${value}>` }, {}, {}] });
      // The engine reads `=` as a formula (an invalid one), and `'=A1` as the text `=A1`.
      grid.hot.setDataAtCell(0, 0, '=');
      grid.hot.setDataAtCell(1, 0, '\'=A1');

      expect(grid.pending.getCommittedDataAtCell(0, 0)).toBe(1);
      expect(grid.pending.getCommittedDataAtCell(1, 0)).toBe('<10>');
    });

    it('reads the cell as before while the Formulas plugin is off', () => {
      grid = createFormulasGrid({ formulas: false, columns: [{ valueGetter: value => `<${value}>` }, {}, {}] });
      grid.hot.setDataAtCell(0, 0, '=B1*2');

      expect(grid.pending.getCommittedDataAtCell(0, 0)).toBe('<1>');
    });

    it('returns the value calculated from the pending inputs for an unchanged formula cell', () => {
      grid = createFormulasGrid();
      grid.hot.setDataAtCell(0, 0, 5);

      // Documented: the engine holds one state, so a dependent has no committed result unless `showImpact` captures it.
      expect(grid.pending.getCommittedDataAtCell(0, 2)).toBe(7);
    });

    it('crosses out the old formula text and shows the new result with showPrevious', async() => {
      // jsdom renders the first columns only, so the formulas are in column A.
      grid = createFormulasGrid({ data: [['=B1*2', 4], [7, 8]], pendingChanges: { showPrevious: true } });
      grid.hot.setDataAtCell(0, 0, '=B1*10');
      grid.hot.setDataAtCell(1, 0, '=B2*2');
      await waitUntil(() => grid.hot.getCell(1, 0)?.querySelector('del.htPendingPrevious'));

      const edited = grid.hot.getCell(0, 0);
      const typed = grid.hot.getCell(1, 0);

      expect(edited.querySelector('del.htPendingPrevious').textContent).toBe('=B1*2');
      expect(edited.querySelector('.htPendingNew').textContent).toBe('40');
      expect(typed.querySelector('del.htPendingPrevious').textContent).toBe('7');
      expect(typed.querySelector('.htPendingNew').textContent).toBe('16');
    });
  });
});

// A write that skips the session reaches the data source under a cell that keeps its pending value, and the
// Formulas plugin hands the written value to the engine: the engine must get the pending value back.
describe('PendingChanges with Formulas: a pass-through write under a pending value', () => {
  let grid;

  afterEach(() => {
    grid?.destroy();
    grid = null;
  });

  it('keeps the engine on the pending value when a ColumnSummary result is written under it', () => {
    grid = createFormulasGrid({
      data: [[1, null, null], [2, null, null], [null, null, '=A3*2']],
      columnSummary: [{
        sourceColumn: 0, type: 'sum', destinationRow: 2, destinationColumn: 0, ranges: [[0, 1]], readOnly: false,
      }],
    });

    expect(grid.hot.getDataAtCell(2, 2)).toBe(6);

    // A pending value in the summary's cell. Written past the editor: an edit of the cell makes the summary write
    // its result there in the same call, before the edit is applied (the known limits of "Formulas" in AGENTS.md).
    grid.hot.setSourceDataAtCell(2, 0, 99);

    expect(grid.hot.getDataAtCell(2, 2)).toBe(198);

    // A server push into the summed column: the summary writes its new result under the pending 99.
    grid.hot.setDataAtCell(0, 0, 10, 'pendingChanges.bypass');

    expect(grid.data[2][0]).toBe(12);
    expect(grid.hot.getDataAtCell(2, 0)).toBe(99);
    expect(grid.hot.getDataAtCell(2, 2)).toBe(198);
    expectEngineToMatchGrid(grid);
  });

  it('keeps the engine on the pending value after a bypass write in the task of a vetoed undo', () => {
    grid = createFormulasGrid({ undoRedo: true });
    grid.hot.setDataAtCell(0, 0, 5);
    grid.hot.addHook('beforeUndo', () => false);

    grid.hot.getPlugin('undoRedo').undo();
    grid.hot.setDataAtCell(0, 0, 50, 'pendingChanges.bypass');

    expect(grid.data[0][0]).toBe(50);
    expect(grid.hot.getDataAtCell(0, 0)).toBe(5);
    expect(grid.hot.getDataAtCell(0, 2)).toBe(7);
    expectEngineToMatchGrid(grid);
  });
});
