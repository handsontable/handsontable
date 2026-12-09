import Handsontable from '../../../index';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';
import { createEngine, createFormulasGrid } from './formulasGrid';

const nextTask = () => new Promise(resolve => setTimeout(resolve, 0));

/**
 * The summary of an empty session.
 */
const NOTHING = {
  hasChanges: false,
  total: 0,
  cells: 0,
  insertedCells: 0,
  insertedRows: 0,
  removedRows: 0,
  insertedColumns: 0,
  removedColumns: 0,
};

// `afterUpdateChanges` fires once per operation that changed what is pending, so an application can keep an
// "N unsaved changes" count and a Save button in step without polling.
describe('PendingChanges afterUpdateChanges', () => {
  let container;
  let hot;
  let afterUpdateChanges;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    afterUpdateChanges = jest.fn();
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    container.remove();
    jest.restoreAllMocks();
  });

  function createGrid(settings = {}) {
    hot = new Handsontable(container, {
      data: Handsontable.helper.createSpreadsheetData(20, 30),
      pendingChanges: true,
      undoRedo: true,
      afterUpdateChanges,
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    });

    return hot.getPlugin('pendingChanges');
  }

  const lastSummary = () => afterUpdateChanges.mock.calls.at(-1)[0];

  describe('the payload', () => {
    it('is a summary of counts, not the change set', () => {
      createGrid();

      hot.setDataAtCell(0, 0, 'x');

      expect(afterUpdateChanges).toHaveBeenCalledTimes(1);
      expect(afterUpdateChanges).toHaveBeenCalledWith({ ...NOTHING, hasChanges: true, total: 1, cells: 1 });
    });

    it('counts every part of the change set, and `total` as a commit would count it', () => {
      const plugin = createGrid();

      hot.setDataAtCell(0, 0, 'x');
      hot.setDataAtCell(1, 0, 'y');
      hot.alter('insert_row_below', 19);
      hot.setDataAtCell(20, 0, 'new');
      hot.alter('remove_row', 5);
      hot.alter('insert_col_end', 29);
      hot.alter('remove_col', 3);

      const changeSet = plugin.getChanges();

      expect(lastSummary()).toEqual({
        hasChanges: true,
        total: 6,
        cells: changeSet.cells.length,
        insertedCells: changeSet.insertedCells.length,
        insertedRows: 1,
        removedRows: 1,
        insertedColumns: 1,
        removedColumns: 1,
      });
      expect(lastSummary().cells).toBe(2);
      expect(lastSummary().insertedCells).toBe(1);
    });

    it('says something is pending for a row inserted and then marked, which no list names', () => {
      const plugin = createGrid();

      hot.alter('insert_row_below', 19);
      hot.alter('remove_row', 20);

      expect(plugin.hasChanges()).toBe(true);
      expect(lastSummary()).toEqual({ ...NOTHING, hasChanges: true });
    });

    it('fires when only rows or columns inserted and then marked change, which no list names', () => {
      createGrid();

      hot.batch(() => {
        hot.alter('insert_col_end', 29);
        hot.alter('remove_col', 30);
      });

      expect(afterUpdateChanges).toHaveBeenCalledTimes(1);
      expect(lastSummary()).toEqual({ ...NOTHING, hasChanges: true });

      hot.batch(() => {
        hot.alter('insert_col_end', 30);
        hot.alter('remove_col', 31);
      });

      expect(afterUpdateChanges).toHaveBeenCalledTimes(2);
    });

    it('is not called with nobody listening, and a listener added later gets the next change', () => {
      createGrid({ afterUpdateChanges: undefined });

      hot.setDataAtCell(0, 0, 'x');
      hot.addHook('afterUpdateChanges', afterUpdateChanges);
      hot.setDataAtCell(1, 0, 'y');

      expect(afterUpdateChanges).toHaveBeenCalledTimes(1);
      expect(lastSummary().cells).toBe(2);
    });
  });

  describe('edits', () => {
    it('fires for every edit that changes what is pending', () => {
      createGrid();

      hot.setDataAtCell(0, 0, 'x');
      hot.setDataAtCell(0, 0, 'y');
      hot.setDataAtCell(1, 1, 'z');

      expect(afterUpdateChanges).toHaveBeenCalledTimes(3);
      expect(lastSummary().cells).toBe(2);
    });

    it('fires when the committed value is typed back, with nothing pending', () => {
      createGrid();

      hot.setDataAtCell(0, 0, 'x');
      hot.setDataAtCell(0, 0, 'A1');

      expect(afterUpdateChanges).toHaveBeenCalledTimes(2);
      expect(lastSummary()).toEqual(NOTHING);
    });

    it('does not fire for a write that leaves the change set as it is', () => {
      createGrid();

      hot.setDataAtCell(0, 0, 'x');
      afterUpdateChanges.mockClear();

      hot.setDataAtCell(0, 0, 'x');
      hot.setDataAtCell(2, 2, 'C3');
      hot.selectCell(1, 1);
      hot.setCellMeta(1, 1, 'className', 'marked');
      hot.getPlugin('pendingChanges').start();

      expect(afterUpdateChanges).not.toHaveBeenCalled();
    });

    it('does not fire for a change made and taken back inside one operation', () => {
      createGrid();

      hot.batch(() => {
        hot.setDataAtCell(0, 0, 'x');
        hot.setDataAtCell(0, 0, 'A1');
      });

      expect(afterUpdateChanges).not.toHaveBeenCalled();
    });

    it('fires once for a 500-cell paste', () => {
      createGrid();

      const changes = [];

      for (let row = 0; row < 20; row += 1) {
        for (let column = 0; column < 25; column += 1) {
          changes.push([row, column, `p${row}-${column}`]);
        }
      }

      hot.setDataAtCell(changes, 'CopyPaste.paste');

      expect(changes.length).toBe(500);
      expect(afterUpdateChanges).toHaveBeenCalledTimes(1);
      expect(lastSummary().cells).toBe(500);
    });

    it('fires once for a 500-cell paste into cells that wait for a validator, once every value landed', async() => {
      const held = [];
      const plugin = createGrid({
        validator(value, callback) {
          held.push(callback);
        },
      });
      const changes = [];

      for (let row = 0; row < 20; row += 1) {
        for (let column = 0; column < 25; column += 1) {
          changes.push([row, column, `p${row}-${column}`]);
        }
      }

      hot.setDataAtCell(changes, 'CopyPaste.paste');
      await nextTask();

      expect(held.length).toBe(500);
      expect(afterUpdateChanges).not.toHaveBeenCalled();

      held.forEach(callback => callback(true));
      await nextTask();

      expect(plugin.hasPendingValidations()).toBe(false);
      expect(afterUpdateChanges).toHaveBeenCalledTimes(1);
      expect(lastSummary().cells).toBe(500);
    });

    it('fires once for a batch() that also loads data, at its end', () => {
      createGrid();

      hot.setDataAtCell(0, 0, 'x');
      afterUpdateChanges.mockClear();

      hot.batch(() => {
        hot.loadData(Handsontable.helper.createSpreadsheetData(5, 5));
        hot.setDataAtCell(1, 1, 'y');
      });

      expect(afterUpdateChanges).toHaveBeenCalledTimes(1);
      expect(lastSummary().cells).toBe(1);
    });

    it('fires once for the edits of one batch()', () => {
      createGrid();

      hot.batch(() => {
        hot.setDataAtCell(0, 0, 'x');
        hot.setDataAtCell(1, 0, 'y');
        hot.alter('remove_row', 3);
      });

      expect(afterUpdateChanges).toHaveBeenCalledTimes(1);
      expect(lastSummary()).toEqual(expect.objectContaining({ cells: 2, removedRows: 1, total: 3 }));
    });
  });

  describe('undo and redo', () => {
    it('fires once for an undo and once for a redo of an edit', () => {
      createGrid();

      hot.setDataAtCell(0, 0, 'x');
      afterUpdateChanges.mockClear();

      hot.getPlugin('undoRedo').undo();

      expect(afterUpdateChanges).toHaveBeenCalledTimes(1);
      expect(lastSummary()).toEqual(NOTHING);

      hot.getPlugin('undoRedo').redo();

      expect(afterUpdateChanges).toHaveBeenCalledTimes(2);
      expect(lastSummary().cells).toBe(1);
    });

    it('fires for an undo of a mark and of an insert', () => {
      createGrid();

      hot.alter('remove_row', 1);
      hot.alter('insert_row_above', 0);
      afterUpdateChanges.mockClear();

      hot.getPlugin('undoRedo').undo();

      expect(afterUpdateChanges).toHaveBeenCalledTimes(1);
      expect(lastSummary()).toEqual(expect.objectContaining({ insertedRows: 0, removedRows: 1 }));

      hot.getPlugin('undoRedo').undo();

      expect(afterUpdateChanges).toHaveBeenCalledTimes(2);
      expect(lastSummary()).toEqual(NOTHING);
    });

    it('does not fire for an undo of a commit, which leaves nothing pending', () => {
      const plugin = createGrid();

      hot.setDataAtCell(0, 0, 'x');
      plugin.commit();
      afterUpdateChanges.mockClear();

      hot.getPlugin('undoRedo').undo();

      expect(afterUpdateChanges).not.toHaveBeenCalled();
    });
  });

  describe('rows and columns', () => {
    it('fires once for an insert, a mark and a restore', () => {
      const plugin = createGrid();

      hot.alter('insert_row_above', 0, 2);

      expect(afterUpdateChanges).toHaveBeenCalledTimes(1);
      expect(lastSummary().insertedRows).toBe(2);

      hot.alter('remove_col', 1);

      expect(afterUpdateChanges).toHaveBeenCalledTimes(2);
      expect(lastSummary().removedColumns).toBe(1);

      plugin.restoreColumns([1]);

      expect(afterUpdateChanges).toHaveBeenCalledTimes(3);
      expect(lastSummary().removedColumns).toBe(0);
    });

    it('does not fire for an insert of the filler rows `minSpareRows` adds', () => {
      createGrid({ minSpareRows: 1 });

      // Row 20 is the filler; an edit there makes the grid add the next one.
      hot.setDataAtCell(20, 0, 'x');

      expect(hot.countRows()).toBe(22);
      expect(afterUpdateChanges).toHaveBeenCalledTimes(1);
      expect(lastSummary()).toEqual(expect.objectContaining({ cells: 1, insertedRows: 0 }));
    });
  });

  describe('the bypass source', () => {
    it('fires when a server value becomes the baseline of a pending cell', () => {
      createGrid();

      hot.setDataAtCell(0, 0, 'x');
      afterUpdateChanges.mockClear();

      hot.setDataAtCell(0, 0, 'server', 'pendingChanges.bypass');

      expect(afterUpdateChanges).toHaveBeenCalledTimes(1);
      expect(lastSummary().cells).toBe(1);
    });

    it('fires when a server value equal to the pending one leaves nothing pending', () => {
      createGrid();

      hot.setDataAtCell(0, 0, 'x');
      afterUpdateChanges.mockClear();

      hot.setSourceDataAtCell(0, 0, 'x', 'pendingChanges.bypass');

      expect(afterUpdateChanges).toHaveBeenCalledTimes(1);
      expect(lastSummary()).toEqual(NOTHING);
    });

    it('fires when a server insert moves the pending cells to other physical rows', () => {
      const plugin = createGrid();

      hot.setDataAtCell(5, 0, 'x');
      afterUpdateChanges.mockClear();

      hot.alter('insert_row_above', 0, 1, 'pendingChanges.bypass');

      expect(plugin.getChanges().cells[0].physicalRow).toBe(6);
      expect(afterUpdateChanges).toHaveBeenCalledTimes(1);
      expect(lastSummary().insertedRows).toBe(0);
    });

    it('does not fire for a server insert below every pending cell', () => {
      createGrid();

      hot.setDataAtCell(0, 0, 'x');
      afterUpdateChanges.mockClear();

      hot.alter('insert_row_below', 19, 1, 'pendingChanges.bypass');

      expect(afterUpdateChanges).not.toHaveBeenCalled();
    });

    it('does not fire for a server value written to a cell with nothing pending', () => {
      createGrid();

      hot.setDataAtCell(0, 0, 'x');
      afterUpdateChanges.mockClear();

      hot.setDataAtCell(5, 5, 'server', 'pendingChanges.bypass');

      expect(afterUpdateChanges).not.toHaveBeenCalled();
    });
  });

  describe('commit and discard', () => {
    it('fires once after a commit, after afterCommitChanges', () => {
      const order = [];
      const plugin = createGrid({
        afterCommitChanges: () => order.push('afterCommitChanges'),
        afterChange: (changes, source) => (source === 'pendingChanges.commit' ? order.push('afterChange') : null),
      });

      hot.setDataAtCell(0, 0, 'x');
      hot.alter('remove_row', 1);
      afterUpdateChanges.mockClear();
      afterUpdateChanges.mockImplementation(() => order.push('afterUpdateChanges'));

      plugin.commit();

      expect(afterUpdateChanges).toHaveBeenCalledTimes(1);
      expect(lastSummary()).toEqual(NOTHING);
      expect(order).toEqual(['afterChange', 'afterCommitChanges', 'afterUpdateChanges']);
    });

    it('fires once for a commitAsync() that waited for a validator', async() => {
      const plugin = createGrid({ type: 'numeric' });

      hot.setDataAtCell(0, 0, 5);

      await plugin.commitAsync();

      expect(afterUpdateChanges).toHaveBeenCalledTimes(2);
      expect(lastSummary()).toEqual(NOTHING);
    });

    it('does not fire for a commit that was refused', () => {
      const plugin = createGrid({ beforeCommitChanges: () => false });

      hot.setDataAtCell(0, 0, 'x');
      afterUpdateChanges.mockClear();

      expect(plugin.commit()).toBe(false);
      expect(afterUpdateChanges).not.toHaveBeenCalled();
    });

    it('fires once after a discard', () => {
      // No size sampler: its measuring batch is an operation of its own, whose settle would report too.
      const plugin = createGrid({ autoColumnSize: false, autoRowSize: false });

      hot.setDataAtCell(0, 0, 'x');
      hot.alter('insert_row_above', 0);
      afterUpdateChanges.mockClear();

      plugin.discard();

      expect(afterUpdateChanges).toHaveBeenCalledTimes(1);
      expect(lastSummary()).toEqual(NOTHING);
    });

    it('does not fire for a discard that was refused', () => {
      const plugin = createGrid({ beforeDiscardChanges: () => false });

      hot.setDataAtCell(0, 0, 'x');
      afterUpdateChanges.mockClear();

      plugin.discard();

      expect(afterUpdateChanges).not.toHaveBeenCalled();
    });
  });

  describe('a session that ends another way', () => {
    it('fires when a load ends the session', () => {
      createGrid();

      hot.setDataAtCell(0, 0, 'x');
      afterUpdateChanges.mockClear();

      hot.loadData(Handsontable.helper.createSpreadsheetData(5, 5));

      expect(afterUpdateChanges).toHaveBeenCalledTimes(1);
      expect(lastSummary()).toEqual(NOTHING);
    });

    it('does not fire for a load with nothing pending', () => {
      createGrid();

      hot.loadData(Handsontable.helper.createSpreadsheetData(5, 5));

      expect(afterUpdateChanges).not.toHaveBeenCalled();
    });

    it('fires when the plugin is turned off with something pending', () => {
      jest.spyOn(console, 'warn').mockImplementation(() => {});
      createGrid();

      hot.setDataAtCell(0, 0, 'x');
      afterUpdateChanges.mockClear();

      hot.updateSettings({ pendingChanges: false });

      expect(afterUpdateChanges).toHaveBeenCalledTimes(1);
      expect(lastSummary()).toEqual(NOTHING);
    });

    it('fires when another data array ends the session', () => {
      jest.spyOn(console, 'warn').mockImplementation(() => {});
      createGrid();

      hot.setDataAtCell(0, 0, 'x');
      afterUpdateChanges.mockClear();

      hot.updateData(Handsontable.helper.createSpreadsheetData(5, 5));

      expect(afterUpdateChanges).toHaveBeenCalledTimes(1);
      expect(lastSummary()).toEqual(NOTHING);
    });
  });

  describe('a change no operation covers', () => {
    it('fires once, at the end of the task, when a settings update ends the session', async() => {
      jest.spyOn(console, 'warn').mockImplementation(() => {});
      createGrid({ data: [['a', 'b', 'c'], ['d', 'e', 'f']] });

      hot.alter('remove_col', 1);
      afterUpdateChanges.mockClear();

      // `columns` now shows two of the three columns, so the column mark cannot be put back.
      hot.updateSettings({ columns: [{ data: 0 }, { data: 2 }] });
      await Promise.resolve();

      expect(hot.getPlugin('pendingChanges').hasChanges()).toBe(false);
      expect(afterUpdateChanges).toHaveBeenCalledTimes(1);
      expect(lastSummary()).toEqual(NOTHING);
    });

    it('fires once, at the end of the task, when another grid on the engine rewrites a committed formula', async() => {
      const engine = createEngine();
      const grid = createFormulasGrid({}, engine);
      const readerContainer = document.createElement('div');

      document.body.appendChild(readerContainer);
      hot = new Handsontable(readerContainer, {
        data: [['=Data!A1*3', '=Data!A2*2']],
        formulas: { engine, sheetName: 'Reader' },
        pendingChanges: true,
        afterUpdateChanges,
        licenseKey: TEST_LICENSE_KEY,
      });
      hot.setDataAtCell(0, 1, '=Data!A2*4');
      afterUpdateChanges.mockClear();

      // The engine rewrites the reader's formulas; the committed text of its held cell follows, outside any
      // operation of the reader.
      grid.hot.alter('insert_row_above', 0);
      await Promise.resolve();

      expect(hot.getPlugin('pendingChanges').getChanges().cells[0].oldValue).toBe('=Data!A3*2');
      expect(afterUpdateChanges).toHaveBeenCalledTimes(1);
      expect(lastSummary().cells).toBe(1);

      hot.destroy();
      hot = null;
      readerContainer.remove();
      grid.hot.destroy();
    });
  });

  describe('the sheets bar', () => {
    function createWorkbook() {
      hot = new Handsontable(container, {
        pendingChanges: true,
        afterUpdateChanges,
        sheetsBar: {
          sheets: [
            { name: 'One', data: [['a', 'b'], ['c', 'd']] },
            { name: 'Two', data: [['e', 'f'], ['g', 'h']] },
            { name: 'Three', data: [['i', 'j']] },
          ],
        },
        licenseKey: TEST_LICENSE_KEY,
      });

      return hot.getPlugin('sheetsBar');
    }

    it('fires once for a switch that shows another session, and not between two empty ones', () => {
      const sheetsBar = createWorkbook();

      hot.setDataAtCell(0, 0, 'x');
      afterUpdateChanges.mockClear();

      sheetsBar.setActiveSheet('Two');

      expect(afterUpdateChanges).toHaveBeenCalledTimes(1);
      expect(lastSummary()).toEqual(NOTHING);

      sheetsBar.setActiveSheet('Three');

      expect(afterUpdateChanges).toHaveBeenCalledTimes(1);

      sheetsBar.setActiveSheet('One');

      expect(afterUpdateChanges).toHaveBeenCalledTimes(2);
      expect(lastSummary().cells).toBe(1);
    });
  });

  describe('a listener added during a session', () => {
    it('gets a first report with the whole session, and none for an operation that changed nothing', () => {
      const grid = new Handsontable(container, {
        data: [['a1', 'b1'], ['a2', 'b2']],
        pendingChanges: true,
        licenseKey: TEST_LICENSE_KEY,
      });
      const listener = jest.fn();

      grid.setDataAtCell(0, 0, 'edit');
      grid.addHook('afterUpdateChanges', listener);
      grid.setDataAtCell(0, 0, 'edit');

      expect(listener).not.toHaveBeenCalled();

      grid.setDataAtCell(1, 1, 'second');

      expect(listener).toHaveBeenCalledTimes(1);
      expect(listener.mock.calls[0][0]).toMatchObject({ hasChanges: true, total: 2, cells: 2 });

      grid.destroy();
    });
  });
});

