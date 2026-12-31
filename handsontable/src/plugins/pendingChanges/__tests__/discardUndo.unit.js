import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges, UndoRedo } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(PendingChanges);
registerPlugin(UndoRedo);

// A discard is final: it removes the session's steps from both undo stacks and records no step of its own,
// so nothing can bring a discarded change back. So does every other way a session ends without a commit.
describe('PendingChanges discard and the undo history', () => {
  let container;
  let hot;
  let data;
  let undoRedo;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    container.remove();
  });

  function createGrid(settings = {}) {
    data = settings.data ?? [['a', 'b'], ['c', 'd']];
    hot = new Handsontable(container, {
      pendingChanges: true,
      undo: true,
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
      data,
    });
    undoRedo = hot.getPlugin('undoRedo');

    return hot.getPlugin('pendingChanges');
  }

  const actionTypes = () => undoRedo.doneActions.map(({ actionType }) => actionType);

  it('removes the session steps from the undo stack', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    hot.setDataAtCell(0, 1, 'y');

    expect(plugin.discard()).toBe(true);
    expect(undoRedo.isUndoAvailable()).toBe(false);

    undoRedo.undo();

    expect(plugin.hasChanges()).toBe(false);
    expect(hot.getData()[0]).toEqual(['a', 'b']);
  });

  it('removes the session steps from the redo stack', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    hot.setDataAtCell(0, 1, 'y');
    undoRedo.undo();
    plugin.discard();

    expect(undoRedo.isRedoAvailable()).toBe(false);

    undoRedo.redo();

    expect(plugin.hasChanges()).toBe(false);
    expect(hot.getData()[0]).toEqual(['a', 'b']);
  });

  it('keeps the steps recorded before the session, on both stacks', () => {
    const plugin = createGrid({ pendingChanges: { autoStart: false } });

    hot.setDataAtCell(1, 0, 'k');
    hot.setDataAtCell(1, 1, 'm');
    plugin.start();
    hot.setDataAtCell(0, 0, 'x');
    hot.setDataAtCell(0, 1, 'y');
    undoRedo.undo();
    plugin.discard();

    // Both edits of the session are gone, the undone one too.
    expect(undoRedo.doneActions).toHaveLength(2);
    expect(undoRedo.isRedoAvailable()).toBe(false);

    undoRedo.undo();

    expect(data).toEqual([['a', 'b'], ['k', 'd']]);
    expect(undoRedo.undoneActions).toHaveLength(1);

    undoRedo.redo();

    expect(data[1]).toEqual(['k', 'm']);
  });

  // An edit that was undone left nothing pending, so its step is in no open session anymore. A pending value
  // made afterwards with no step, and discarded, is another matter: the undone edit can still be redone.
  it('keeps an undone edit redoable when a later pending value that no step records is discarded', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    undoRedo.undo();
    hot._getOperationScope().suppress(() => hot.setDataAtCell(0, 1, 'p'));
    plugin.discard();

    expect(undoRedo.isRedoAvailable()).toBe(true);

    undoRedo.redo();

    expect(plugin.getChanges().cells.map(({ newValue }) => newValue)).toEqual(['x']);
    expect(plugin.discard()).toBe(true);
    expect(undoRedo.isUndoAvailable()).toBe(false);
  });

  it('keeps a commit step under the discarded session', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    plugin.commit();
    hot.setDataAtCell(0, 1, 'y');
    plugin.discard();

    expect(actionTypes()).toEqual(['commitChanges']);

    undoRedo.undo();

    expect(data[0]).toEqual(['a', 'b']);
    expect(plugin.hasChanges()).toBe(false);
  });

  it('records no step of its own', () => {
    const plugin = createGrid();
    const afterUndoStackChange = jest.fn();

    hot.setDataAtCell(0, 0, 'x');
    hot.addHook('afterUndoStackChange', afterUndoStackChange);
    plugin.discard();

    expect(afterUndoStackChange).toHaveBeenCalledTimes(1);
    expect(afterUndoStackChange.mock.calls[0][1]).toEqual([]);
  });

  it('starts the next session with a group of its own', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    plugin.discard();
    hot.setCellMeta(1, 1, 'className', 'between');
    hot.setDataAtCell(0, 1, 'y');
    plugin.commit();

    // The step made between the two sessions is in neither.
    expect(actionTypes()).toEqual(['set_cell_meta', 'commitChanges']);
  });

  it('removes the insert step with the inserted row, and keeps the older steps', () => {
    const plugin = createGrid({ data: [['a'], ['b']], pendingChanges: { autoStart: false } });

    hot.setDataAtCell(1, 0, 'k');
    plugin.start();
    hot.alter('insert_row_above', 0, 1);
    hot.setDataAtCell(0, 0, 'new');
    plugin.discard();

    expect(hot.countRows()).toBe(2);
    expect(actionTypes()).toEqual(['change']);

    undoRedo.undo();

    expect(data).toEqual([['a'], ['b']]);
  });

  it('records no removal of an inserted row when UndoRedo forgot the session group', () => {
    const plugin = createGrid();

    hot.alter('insert_row_above', 0, 1);
    // Turning undo off and on drops the history and the group with it.
    hot.updateSettings({ undo: false });
    hot.updateSettings({ undo: true });
    plugin.discard();

    expect(hot.countRows()).toBe(2);
    expect(undoRedo.isUndoAvailable()).toBe(false);
  });

  // The insert's step sits under the legacy action, so the discard cannot take it out. Left there, its undo
  // would remove another row: the inserted one is gone.
  it('drops the whole history when a legacy done() action sits on the step of an inserted row', () => {
    const plugin = createGrid({ data: [['a'], ['b']] });
    const action = { actionType: 'custom', undo: (instance, done) => done(), redo: (instance, done) => done() };

    hot.alter('insert_row_above', 0, 1);
    undoRedo.done(() => action, 'custom');
    plugin.discard();

    expect(data).toEqual([['a'], ['b']]);
    expect(undoRedo.isUndoAvailable()).toBe(false);

    undoRedo.undo();
    undoRedo.undo();

    expect(data).toEqual([['a'], ['b']]);
  });

  it('keeps the vetoed discard out of the history: the session steps stay', () => {
    const plugin = createGrid({ beforeDiscardChanges: () => false });

    hot.setDataAtCell(0, 0, 'x');

    expect(plugin.discard()).toBe(false);
    expect(actionTypes()).toEqual(['change']);
  });

  // Inside an operation the rows a discard removes would be missing from the operation's own record.
  it('refuses a discard made inside a batch(), with a warning, and changes nothing', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const plugin = createGrid();
    let result;

    hot.alter('insert_row_above', 0, 1);
    hot.batch(() => {
      hot.setDataAtCell(1, 0, 'x');
      result = plugin.discard();
    });

    expect(result).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toMatch(/discard\(\).*batch\(\)/);
    expect(hot.countRows()).toBe(3);
    expect(plugin.getChanges().insertedRows).toEqual([0]);
    expect(plugin.getChanges().cells.map(({ newValue }) => newValue)).toEqual(['x']);
    expect(actionTypes()).toEqual(['insert_row', 'batch']);

    // Outside the operation it goes ahead.
    expect(plugin.discard()).toBe(true);
    expect(hot.countRows()).toBe(2);
    expect(undoRedo.isUndoAvailable()).toBe(false);

    warn.mockRestore();
  });

  it('refuses a discard made from a listener that runs inside an edit', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const results = [];
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    hot.addHook('beforeChange', () => {
      results.push(plugin.discard());
    });
    hot.setDataAtCell(0, 1, 'y');

    expect(results).toEqual([false]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(plugin.getChanges().cells.map(({ newValue }) => newValue)).toEqual(['x', 'y']);

    warn.mockRestore();
  });

  // A restore runs with recording suppressed, and its listeners run inside it.
  it('refuses a discard made from an afterChange listener of an undo', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const results = [];
    const plugin = createGrid({
      afterChange(changes, source) {
        if (source === 'UndoRedo.undo') {
          results.push(this.getPlugin('pendingChanges').discard());
        }
      },
    });

    // A step that writes the data source, then a pending value no step records.
    hot.setDataAtCell(1, 1, 9, 'ColumnSummary.set');
    hot._getOperationScope().suppress(() => hot.setDataAtCell(0, 0, 'p'));
    undoRedo.undo();

    expect(data[1][1]).toBe('d');
    expect(results).toEqual([false]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toMatch(/discard\(\)/);
    expect(plugin.getChanges().cells.map(({ newValue }) => newValue)).toEqual(['p']);

    warn.mockRestore();
  });

  it('refuses a discard made from afterCommitChanges while a mark is carried over', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const results = [];
    const plugin = createGrid({
      data: [['a'], ['b'], ['c']],
      beforeRemoveRow: (index, amount, physicalRows, source) => (
        source === 'pendingChanges.commit' ? false : undefined),
      afterCommitChanges() {
        results.push(this.getPlugin('pendingChanges').discard());
      },
    });

    hot.alter('remove_row', 1, 1);
    hot.setDataAtCell(0, 0, 'A');
    plugin.commit();

    expect(results).toEqual([false]);
    expect(warn.mock.calls.map(([message]) => message)).toEqual(expect.arrayContaining([
      expect.stringMatching(/discard\(\) was called inside/),
    ]));
    // The carried mark is still there, and the commit is one step.
    expect(plugin.getChanges().removedRows).toEqual([1]);
    expect(actionTypes()).toEqual(['commitChanges']);

    warn.mockRestore();
  });

  it('still removes the inserted rows when the plugin is disabled inside a settings update', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    createGrid();
    hot.alter('insert_row_above', 0, 1);
    hot.updateSettings({ pendingChanges: false });

    // Disabling runs with recording suppressed too, and is not a `discard()` call.
    expect(hot.countRows()).toBe(2);
    expect(warn.mock.calls.map(([message]) => message)).not.toEqual(expect.arrayContaining([
      expect.stringMatching(/discard\(\) was called inside/),
    ]));

    warn.mockRestore();
  });

  it('answers false without a warning inside an operation when nothing is pending', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const plugin = createGrid();
    let result;

    hot.batch(() => {
      result = plugin.discard();
    });

    expect(result).toBe(false);
    expect(warn).not.toHaveBeenCalled();

    warn.mockRestore();
  });

  it('drops the session group when the plugin is disabled with pending changes', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    createGrid();
    hot.setDataAtCell(0, 0, 'x');
    hot.updateSettings({ pendingChanges: false });

    expect(undoRedo.isUndoAvailable()).toBe(false);

    hot.updateSettings({ pendingChanges: true });
    hot.setCellMeta(1, 1, 'className', 'between');
    hot.setDataAtCell(0, 1, 'y');
    hot.getPlugin('pendingChanges').commit();

    // The step made before the new session's first pending change is not in its group.
    expect(actionTypes()).toEqual(['set_cell_meta', 'commitChanges']);

    warn.mockRestore();
  });

  it('drops the session group when a load ends the session', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    hot.loadData([['e', 'f'], ['g', 'h']]);
    hot.setCellMeta(1, 1, 'className', 'after');
    hot.setDataAtCell(0, 1, 'y');
    plugin.commit();

    // The step made after the load and before the next pending change is in no session.
    expect(actionTypes()).toEqual(['set_cell_meta', 'commitChanges']);
  });

  it('drops the session steps when other data ends the session', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    createGrid();
    hot.setDataAtCell(0, 0, 'x');
    hot.updateData([['e', 'f'], ['g', 'h']]);
    hot.setCellMeta(1, 1, 'className', 'after');

    expect(actionTypes()).toEqual(['set_cell_meta']);

    warn.mockRestore();
  });
});
