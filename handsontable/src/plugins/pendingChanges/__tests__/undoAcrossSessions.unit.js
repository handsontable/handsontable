import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges, UndoRedo } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(PendingChanges);
registerPlugin(UndoRedo);

// Undo is not blocked at a session boundary: the steps of the open session are undone first, then the commit
// before it, then what was done before that. This suite pins the sequences and the edges of the step group.
describe('PendingChanges undo across sessions', () => {
  let container;
  let hot;
  let data;
  let afterChange;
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
    data = [['a', 'b'], ['c', 'd']];
    afterChange = jest.fn();
    hot = new Handsontable(container, {
      data,
      pendingChanges: true,
      undo: true,
      afterChange,
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    });
    undoRedo = hot.getPlugin('undoRedo');
    afterChange.mockClear();

    return hot.getPlugin('pendingChanges');
  }

  const actionTypes = () => undoRedo.doneActions.map(({ actionType }) => actionType);
  const pendingValues = plugin => plugin.getChanges().cells.map(({ newValue }) => newValue);

  it('undoes an earlier commit while a new session is open and empty', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    plugin.commit();
    hot.setDataAtCell(0, 1, 'y');
    undoRedo.undo();
    afterChange.mockClear();
    undoRedo.undo();

    expect(data[0]).toEqual(['a', 'b']);
    expect(plugin.isActive()).toBe(true);
    expect(plugin.hasChanges()).toBe(false);
    // The committed data changed, so the call is not held back.
    expect(afterChange).toHaveBeenCalledTimes(1);
    expect(afterChange).toHaveBeenCalledWith([[0, 0, 'x', 'a']], 'UndoRedo.undo');
  });

  it('undoes a commit under a pending value no step records, which stays pending over the restored value', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    plugin.commit();
    hot._getOperationScope().suppress(() => hot.setDataAtCell(0, 0, 'p'));
    afterChange.mockClear();
    undoRedo.undo();

    expect(data[0][0]).toBe('a');
    expect(hot.getDataAtCell(0, 0)).toBe('p');
    expect(plugin.getChanges().cells).toEqual([expect.objectContaining({ oldValue: 'a', newValue: 'p' })]);
    expect(afterChange).toHaveBeenCalledWith([[0, 0, 'x', 'a']], 'UndoRedo.undo');
  });

  it('undoes and redoes two commits in order', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    plugin.commit();
    hot.setDataAtCell(0, 0, 'y');
    plugin.commit();

    expect(actionTypes()).toEqual(['commitChanges', 'commitChanges']);

    undoRedo.undo();

    expect(data[0][0]).toBe('x');

    undoRedo.undo();

    expect(data[0][0]).toBe('a');

    undoRedo.redo();

    expect(data[0][0]).toBe('x');

    undoRedo.redo();

    expect(data[0][0]).toBe('y');
    expect(plugin.hasChanges()).toBe(false);
  });

  it('redoes a pending edit made after a commit that was undone and redone', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    plugin.commit();
    hot.setDataAtCell(0, 1, 'y');
    undoRedo.undo();
    undoRedo.undo();
    undoRedo.redo();
    undoRedo.redo();

    expect(data[0]).toEqual(['x', 'b']);
    expect(pendingValues(plugin)).toEqual(['y']);

    plugin.commit();

    expect(actionTypes()).toEqual(['commitChanges', 'commitChanges']);
    expect(data[0]).toEqual(['x', 'y']);

    undoRedo.undo();

    expect(data[0]).toEqual(['x', 'b']);
    expect(plugin.hasChanges()).toBe(false);
  });

  it('starts a new group with an edit made after a commit was undone', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    plugin.commit();
    undoRedo.undo();
    hot.setDataAtCell(0, 1, 'y');

    expect(undoRedo.isRedoAvailable()).toBe(false);

    plugin.commit();

    expect(actionTypes()).toEqual(['commitChanges']);
    expect(data[0]).toEqual(['a', 'y']);

    undoRedo.undo();

    expect(data[0]).toEqual(['a', 'b']);
  });

  it('discards a session opened after a commit was undone, and keeps nothing of the commit to redo', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    plugin.commit();
    undoRedo.undo();
    hot.setDataAtCell(0, 1, 'y');
    plugin.discard();

    expect(data[0]).toEqual(['a', 'b']);
    expect(undoRedo.isUndoAvailable()).toBe(false);
    expect(undoRedo.isRedoAvailable()).toBe(false);
  });

  it('keeps an undone commit redoable when a session with nothing recorded is discarded', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    plugin.commit();
    undoRedo.undo();
    // A pending value no step records, so no step clears the redo stack.
    hot._getOperationScope().suppress(() => hot.setDataAtCell(0, 1, 'p'));
    plugin.discard();

    expect(undoRedo.isRedoAvailable()).toBe(true);

    undoRedo.redo();

    expect(data[0]).toEqual(['x', 'b']);
    expect(plugin.hasChanges()).toBe(false);
  });

  // Known limit: the group is cut, the commit's own flush still puts every cell back.
  it('puts every cell back when maxHistory cut the session steps', () => {
    const plugin = createGrid({ undo: { maxHistory: 2 } });

    hot.setDataAtCell(0, 0, 'x');
    hot.setDataAtCell(0, 1, 'y');
    hot.setDataAtCell(1, 0, 'z');
    plugin.commit();

    expect(actionTypes()).toEqual(['commitChanges']);

    undoRedo.undo();

    expect(data).toEqual([['a', 'b'], ['c', 'd']]);
    expect(plugin.hasChanges()).toBe(false);

    undoRedo.redo();

    expect(data).toEqual([['x', 'y'], ['z', 'd']]);
  });

  // Known limit: a legacy done() action ends the run, and the steps under it are not merged.
  it('merges only the steps above a legacy done() action', () => {
    const plugin = createGrid();
    const action = { actionType: 'custom', undo: (instance, done) => done(), redo: (instance, done) => done() };

    hot.setDataAtCell(0, 0, 'x');
    undoRedo.done(() => action, 'custom');
    hot.setDataAtCell(0, 1, 'y');
    plugin.commit();

    expect(actionTypes()).toEqual(['change', 'custom', 'commitChanges']);

    undoRedo.undo();

    // The commit's own flush holds both cells.
    expect(data[0]).toEqual(['a', 'b']);
    expect(plugin.hasChanges()).toBe(false);
  });

  it('keeps undo available for the commit step when beforeUndo vetoes it', () => {
    const plugin = createGrid({ beforeUndo: () => false });

    hot.setDataAtCell(0, 0, 'x');
    plugin.commit();
    undoRedo.undo();

    expect(data[0][0]).toBe('x');
    expect(undoRedo.isUndoAvailable()).toBe(true);
    expect(plugin.hasChanges()).toBe(false);
  });

  it('keeps a pending edit of the open session when a bypass write lands between two undos', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    plugin.commit();
    hot.setDataAtCell(0, 1, 'y');
    hot.setDataAtCell(1, 1, 's', 'pendingChanges.bypass');

    // The server push is no step.
    expect(actionTypes()).toEqual(['commitChanges', 'change']);

    undoRedo.undo();
    undoRedo.undo();

    expect(data).toEqual([['a', 'b'], ['c', 's']]);
    expect(plugin.hasChanges()).toBe(false);
  });

  it('fires no commit, start or discard hook when a commit is undone and redone', () => {
    const hooks = [];
    const plugin = createGrid({
      beforeCommitChanges: () => { hooks.push('beforeCommitChanges'); },
      afterCommitChanges: () => { hooks.push('afterCommitChanges'); },
      afterStartChanges: () => { hooks.push('afterStartChanges'); },
      afterDiscardChanges: () => { hooks.push('afterDiscardChanges'); },
      beforeUndo: () => { hooks.push('beforeUndo'); },
      afterUndo: () => { hooks.push('afterUndo'); },
      beforeRedo: () => { hooks.push('beforeRedo'); },
      afterRedo: () => { hooks.push('afterRedo'); },
    });

    hot.setDataAtCell(0, 0, 'x');
    plugin.commit();
    hooks.length = 0;
    undoRedo.undo();
    undoRedo.redo();

    expect(hooks).toEqual(['beforeUndo', 'afterUndo', 'beforeRedo', 'afterRedo']);
  });
});
