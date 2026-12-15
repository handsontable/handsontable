import Handsontable from '../../../index';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

// During a session `afterChange` is held back until the commit. The plugins that keep their own state in step
// with the values the grid shows learn about them from `afterChange`, so core tells them about a held change
// set through `_addHeldChangesListener()`, and the plugin tells them when it gives pending values up.
describe('PendingChanges and the listeners of the held changes', () => {
  let container;
  let hot;

  const nextTask = () => new Promise(resolve => setTimeout(resolve, 0));
  const pending = () => hot.getPlugin('pendingChanges');
  const createGrid = (settings) => {
    hot = new Handsontable(container, { pendingChanges: true, licenseKey: TEST_LICENSE_KEY, ...settings });

    return hot;
  };

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    container.remove();
  });

  describe('core', () => {
    it('tells a held change set to the listeners, in the order of their index, and not to afterChange', () => {
      const afterChange = jest.fn();
      const calls = [];

      createGrid({ data: [['a', 'b']], afterChange });
      afterChange.mockClear();
      hot._addHeldChangesListener((changes, source) => calls.push(['second', changes, source]));
      hot._addHeldChangesListener((changes, source) => calls.push(['first', changes, source]), -1);

      hot.setDataAtCell(0, 0, 'x', 'custom');

      expect(afterChange).not.toHaveBeenCalled();
      expect(calls).toEqual([
        ['first', [[0, 0, 'a', 'x']], 'custom'],
        ['second', [[0, 0, 'a', 'x']], 'custom'],
      ]);
    });

    it('tells nothing for a change set that is not held: afterChange reports it', () => {
      const listener = jest.fn();

      createGrid({ data: [['a', 'b']] });
      hot._addHeldChangesListener(listener);

      hot.setDataAtCell(0, 0, 'x', 'pendingChanges.bypass');

      expect(listener).not.toHaveBeenCalled();
    });

    it('stops telling a removed listener', () => {
      const listener = jest.fn();

      createGrid({ data: [['a', 'b']] });
      hot._addHeldChangesListener(listener);
      hot._removeHeldChangesListener(listener);

      hot.setDataAtCell(0, 0, 'x');

      expect(listener).not.toHaveBeenCalled();
    });

    it('keeps a correction a validator writes before it answers', async() => {
      const answers = [];

      createGrid({
        data: [['a', 'b']],
        columns: [{}, {
          validator(value, callback) {
            if (value === 'typed') {
              this.instance.setDataAtCell(this.visualRow, this.visualCol, 'FIXED', 'myValidator');
              answers.push(callback);

            } else {
              callback(true);
            }
          },
        }],
      });

      hot.setDataAtCell(0, 1, 'typed');
      await nextTask();
      answers.forEach(answer => answer(true));
      await nextTask();

      expect(hot.getDataAtCell(0, 1)).toBe('FIXED');
      expect(pending().getChanges().cells.map(({ newValue }) => newValue)).toEqual(['FIXED']);
    });
  });

  describe('core, the edges', () => {
    it('takes the correction fold off the list when a validation throws', () => {
      let throws = true;

      createGrid({
        data: [['a', 'b']],
        beforeValidate() {
          if (throws) {
            throw new Error('beforeValidate failed');
          }
        },
        columns: [{}, { validator: (value, callback) => callback(true) }],
      });

      const toPhysicalRow = jest.spyOn(hot, 'toPhysicalRow');

      const write = () => hot.setDataAtCell(0, 1, 'typed');

      expect(write).toThrow('beforeValidate failed');
      expect(write).toThrow('beforeValidate failed');
      expect(write).toThrow('beforeValidate failed');

      throws = false;
      toPhysicalRow.mockClear();
      // Each fold left behind would map this correction's row once more.
      hot._notifyHeldChanges([[0, 0, 'a', 'x']], 'customValidator');

      expect(toPhysicalRow).not.toHaveBeenCalled();
    });

    it('answers `false` to `_isReportingHeldChanges()` for a change made inside the commit\'s afterChange', () => {
      const seen = [];

      createGrid({ data: [['a', 'b'], ['c', 'd']] });
      hot._addHeldChangesListener(() => seen.push(['held', hot._isReportingHeldChanges()]));
      hot.addHook('afterChange', (changes, source) => {
        seen.push([source, hot._isReportingHeldChanges()]);

        if (source === 'pendingChanges.commit') {
          hot.setDataAtCell(1, 1, 'nested');
        }
      });
      hot.setDataAtCell(0, 0, 'x');
      seen.length = 0;

      pending().commit();

      expect(seen).toEqual([['pendingChanges.commit', true], ['held', false]]);
      expect(hot._isReportingHeldChanges()).toBe(false);
    });

    it('stops telling a plugin\'s listener once the plugin is disabled', () => {
      createGrid({
        data: [{ a: false }, { a: false }],
        colHeaders: true,
        columns: [{ data: 'a', type: 'checkbox', headerCheckbox: true }],
        mergeCells: true,
      });

      const mergeCells = hot.getPlugin('mergeCells');
      const recreate = jest.spyOn(mergeCells.autofillCalculations, 'recreateAfterDataPopulation');

      hot.updateSettings({ mergeCells: false });
      hot.setDataAtCell(0, 0, true, 'Autofill.fill');

      expect(recreate).not.toHaveBeenCalled();
    });
  });

  describe('the values the session gives up', () => {
    it('tells the listeners about the cells of a discard, from the pending value to the committed one', () => {
      const listener = jest.fn();

      createGrid({ data: [['a', 'b'], ['c', 'd']] });
      hot.setDataAtCell(0, 0, 'x');
      hot.setDataAtCell(1, 1, 'y');
      hot._addHeldChangesListener(listener);

      pending().discard();

      expect(listener).toHaveBeenCalledTimes(1);
      expect(listener).toHaveBeenCalledWith([[0, 0, 'x', 'a'], [1, 1, 'y', 'd']], 'pendingChanges.discard');
    });

    it('tells the listeners about reverted cells', () => {
      const listener = jest.fn();

      createGrid({ data: [['a', 'b'], ['c', 'd']] });
      hot.setDataAtCell(0, 0, 'x');
      hot.setDataAtCell(1, 1, 'y');
      hot._addHeldChangesListener(listener);

      pending().discardCells([{ physicalRow: 1, prop: 1 }]);

      expect(listener).toHaveBeenCalledTimes(1);
      expect(listener).toHaveBeenCalledWith([[1, 1, 'y', 'd']], 'pendingChanges.discard');
    });

    it('tells the listeners the row a restored value is in after the restore, not during it', () => {
      const listener = jest.fn();

      createGrid({ data: [['a'], ['b'], ['c']], undoRedo: true });
      hot.batch(() => {
        hot.alter('insert_row_above', 0);
        hot.setDataAtCell(3, 0, 'X');
      });
      hot._addHeldChangesListener(listener);

      hot.getPlugin('undoRedo').undo();

      // The inserted row is gone, so the record `c` is back in row 2.
      expect(hot.getDataAtCell(2, 0)).toBe('c');
      expect(listener).toHaveBeenLastCalledWith([[2, 0, 'X', 'c']], 'pendingChanges.restore');
    });

    it('tells the listeners about a pending value an undo and a redo put back', () => {
      const listener = jest.fn();

      createGrid({ data: [['a', 'b']], undoRedo: true });
      hot.setDataAtCell(0, 0, 'x');
      hot._addHeldChangesListener(listener);

      hot.getPlugin('undoRedo').undo();

      expect(listener).toHaveBeenLastCalledWith([[0, 0, 'x', 'a']], 'pendingChanges.restore');

      hot.getPlugin('undoRedo').redo();

      expect(listener).toHaveBeenLastCalledWith([[0, 0, 'a', 'x']], 'pendingChanges.restore');
    });
  });

  describe('a column with no property', () => {
    it('fires afterChange at once for a cell of a `data: null` column: its write reached the data source', () => {
      const afterChange = jest.fn();

      createGrid({ data: [{ a: 1 }], columns: [{ data: 'a' }, { data: null }], afterChange });
      afterChange.mockClear();

      hot.setDataAtCell(0, 1, 'zz');

      expect(afterChange).toHaveBeenCalledTimes(1);
      expect(afterChange.mock.calls[0][0].map(([row, prop, , value]) => [row, prop, value]))
        .toEqual([[0, null, 'zz']]);
      expect(pending().hasChanges()).toBe(false);
    });

    it('fires afterChange for that cell only when the set also holds a pending cell', () => {
      const afterChange = jest.fn();

      createGrid({ data: [{ a: 1 }], columns: [{ data: 'a' }, { data: null }], afterChange });
      afterChange.mockClear();

      const held = jest.fn();

      hot._addHeldChangesListener(held);
      hot.setDataAtCell([[0, 0, 3], [0, 1, 'yy']]);

      // `afterChange` reports the written cell, and the listeners of the held changes hear the held one only.
      expect(afterChange).toHaveBeenCalledTimes(1);
      expect(afterChange.mock.calls[0][0].map(([row, prop, , value]) => [row, prop, value]))
        .toEqual([[0, null, 'yy']]);
      expect(held).toHaveBeenCalledTimes(1);
      expect(held.mock.calls[0][0].map(([row, prop, , value]) => [row, prop, value])).toEqual([[0, 'a', 3]]);
      expect(pending().getChanges().cells.map(({ prop, newValue }) => [prop, newValue])).toEqual([['a', 3]]);
    });
  });

  describe('MergeCells', () => {
    it('drops the merge a paste overwrote, as without a session', () => {
      createGrid({
        data: [[1, 2, 3], [4, 5, 6], [7, 8, 9]],
        mergeCells: [{ row: 0, col: 0, rowspan: 2, colspan: 2 }],
      });
      hot.selectCell(0, 0);

      hot.getPlugin('copyPaste').paste('p1\tp2\np3\tp4');

      expect(hot.getPlugin('mergeCells').mergedCellsCollection.mergedCells).toHaveLength(0);
      expect(hot.getData()).toEqual([['p1', 'p2', 3], ['p3', 'p4', 6], [7, 8, 9]]);
      expect(pending().getChanges().cells).toHaveLength(4);
    });
  });

  describe('CopyPaste', () => {
    it('selects the whole pasted range when a validator answers later', async() => {
      const answers = [];

      createGrid({
        data: [[1, 2], [3, 4]],
        columns: [{ validator(value, callback) { answers.push(callback); } }, {}],
      });
      hot.selectCell(1, 0);

      hot.getPlugin('copyPaste').paste('a\tb\nc\td\ne\tf');
      await nextTask();
      answers.forEach(answer => answer(true));
      await nextTask();

      expect(hot.getSelected()).toEqual([[1, 0, 3, 1]]);
    });
  });

  describe('RowSelection with a bound checkbox column', () => {
    const createBoundGrid = (afterRowSelectionChange) => {
      createGrid({
        data: [{ id: 0, selected: false }, { id: 1, selected: false }, { id: 2, selected: false }],
        columns: [{ data: 'id' }, { data: 'selected', type: 'checkbox' }],
        rowSelection: { checkboxLocation: { column: 'selected' } },
        afterRowSelectionChange,
      });
    };

    it('selects rows through the API and reports them with the "api" source, once', () => {
      const afterRowSelectionChange = jest.fn();

      createBoundGrid(afterRowSelectionChange);

      const rowSelection = hot.getPlugin('rowSelection');

      expect(rowSelection.selectRows([0, 1])).toBe(true);
      expect(rowSelection.getSelectedRows()).toEqual([0, 1]);
      expect(afterRowSelectionChange).toHaveBeenCalledTimes(1);
      expect(afterRowSelectionChange).toHaveBeenCalledWith([0, 1], [], 'api');

      pending().commit();

      expect(afterRowSelectionChange).toHaveBeenCalledTimes(1);
      expect(hot.getSourceData().map(row => row.selected)).toEqual([true, true, false]);
    });

    it('reports an edit of the column at once, and its discard', () => {
      const afterRowSelectionChange = jest.fn();

      createBoundGrid(afterRowSelectionChange);

      hot.setDataAtCell(2, 1, true);

      expect(hot.getPlugin('rowSelection').getSelectedRows()).toEqual([2]);
      expect(afterRowSelectionChange).toHaveBeenCalledTimes(1);

      pending().discard();

      expect(hot.getPlugin('rowSelection').getSelectedRows()).toEqual([]);
      expect(afterRowSelectionChange).toHaveBeenCalledTimes(2);
    });
  });

  describe('the multiselect editor', () => {
    it('follows a chip the renderer removes while the editor is open, with the plugin off', async() => {
      createGrid({
        pendingChanges: false,
        data: [[['Red', 'Green']]],
        columns: [{ type: 'multiselect', source: ['Red', 'Green', 'Blue'] }],
      });
      hot.selectCell(0, 0);

      const editor = hot.getActiveEditor();

      editor.beginEditing();

      expect(editor.isOpened()).toBe(true);
      expect(editor.getValue()).toEqual(['Red', 'Green']);

      hot.setDataAtCell(0, 0, ['Red'], 'multiselect-renderer');
      await nextTask();

      expect(editor.isOpened()).toBe(true);
      expect(editor.getValue()).toEqual(['Red']);
    });

    it('follows a chip the renderer removes while the editor is open', async() => {
      createGrid({
        data: [[['Red', 'Green']]],
        columns: [{ type: 'multiselect', source: ['Red', 'Green', 'Blue'] }],
      });
      hot.selectCell(0, 0);

      const editor = hot.getActiveEditor();

      editor.beginEditing();
      // What a click on the chip's remove button writes.
      hot.setDataAtCell(0, 0, ['Red'], 'multiselect-renderer');
      await nextTask();

      expect(editor.getValue()).toEqual(['Red']);

      editor.finishEditing();
      pending().commit();

      expect(hot.getSourceDataAtCell(0, 0)).toEqual(['Red']);
    });
  });

  describe('CheckboxHeader', () => {
    const headerCheckbox = () => hot.rootElement.querySelector('thead input[type=checkbox]');

    it('keeps the header checkbox in step with pending values, and with their discard', () => {
      createGrid({
        data: [{ a: false }, { a: false }],
        colHeaders: true,
        columns: [{ data: 'a', type: 'checkbox', headerCheckbox: true }],
      });

      hot.setDataAtCell([[0, 0, true], [1, 0, true]]);
      hot.render();

      expect(headerCheckbox().checked).toBe(true);

      pending().discard();
      hot.render();

      expect(headerCheckbox().checked).toBe(false);
    });

    it('keeps the header checkbox in step with the undo of a pending value', () => {
      createGrid({
        data: [{ a: false }, { a: false }],
        colHeaders: true,
        undoRedo: true,
        columns: [{ data: 'a', type: 'checkbox', headerCheckbox: true }],
      });

      hot.setDataAtCell([[0, 0, true], [1, 0, true]]);
      hot.render();
      hot.getPlugin('undoRedo').undo();
      hot.render();

      expect(headerCheckbox().checked).toBe(false);
    });
  });
});
