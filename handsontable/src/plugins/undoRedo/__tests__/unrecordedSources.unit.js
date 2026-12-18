import { registerPlugin, UndoRedo } from 'handsontable/plugins';
import { setUpUndoGrid } from './grid';

registerPlugin(UndoRedo);

/**
 * Another plugin can name change sources whose writes are not the user's actions (a server push), so they
 * never become an undo step. The source is judged the way `auto` is: by the outermost operation.
 */
describe('UndoRedo sources that record no step', () => {
  const { create } = setUpUndoGrid();
  let hot;
  let data;
  let undoRedo;

  beforeEach(() => {
    data = [['a', 'b'], ['c', 'd']];
    hot = create({ data });
    undoRedo = hot.getPlugin('undoRedo');
  });

  it('records no step for a write whose root source was added', () => {
    undoRedo._addUnrecordedSource('server');
    hot.setDataAtCell(0, 0, 's', 'server');

    expect(undoRedo.isUndoAvailable()).toBe(false);
    expect(data[0][0]).toBe('s');
  });

  it('records a write of another source as before', () => {
    undoRedo._addUnrecordedSource('server');
    hot.setDataAtCell(0, 0, 'x', 'other');

    expect(undoRedo.doneActions).toHaveLength(1);
  });

  it('keeps the steps recorded before such a write, and the redo stack', () => {
    undoRedo._addUnrecordedSource('server');
    hot.setDataAtCell(0, 1, 'y');
    hot.setDataAtCell(1, 1, 'z');
    undoRedo.undo();
    hot.setDataAtCell(0, 0, 's', 'server');

    expect(undoRedo.isRedoAvailable()).toBe(true);

    undoRedo.undo();

    expect(data).toEqual([['s', 'b'], ['c', 'd']]);
  });

  it('starts the next step after such a write, so its undo leaves the write alone', () => {
    undoRedo._addUnrecordedSource('server');
    hot.setDataAtCell(0, 0, 's', 'server');
    hot.setDataAtCell(0, 1, 'y');
    undoRedo.undo();

    expect(data[0]).toEqual(['s', 'b']);
  });

  it('records a write with that source nested in another action as part of it', () => {
    undoRedo._addUnrecordedSource('server');
    hot.batch(() => {
      hot.setDataAtCell(0, 1, 'y');
      hot.setDataAtCell(0, 0, 's', 'server');
    });

    expect(undoRedo.doneActions).toHaveLength(1);

    undoRedo.undo();

    expect(data[0]).toEqual(['a', 'b']);
  });

  it('keeps the history when such a write adds a row at the end, and drops it for one in the middle', () => {
    undoRedo._addUnrecordedSource('server');
    hot.setDataAtCell(0, 1, 'y');
    hot.alter('insert_row_below', 1, 1, 'server');

    expect(undoRedo.doneActions).toHaveLength(1);

    hot.alter('insert_row_above', 0, 1, 'server');

    expect(undoRedo.isUndoAvailable()).toBe(false);
  });

  it('does not stack a legacy done() action of that source', () => {
    undoRedo._addUnrecordedSource('server');
    undoRedo.done(() => ({ actionType: 'custom', undo() {}, redo() {} }), 'server');

    expect(undoRedo.doneActions).toHaveLength(0);

    undoRedo.done(() => ({ actionType: 'custom', undo() {}, redo() {} }), 'other');

    expect(undoRedo.doneActions).toHaveLength(1);
  });

  it('records the source again once it is removed', () => {
    undoRedo._addUnrecordedSource('server');
    undoRedo._removeUnrecordedSource('server');
    hot.setDataAtCell(0, 0, 's', 'server');

    expect(undoRedo.isUndoAvailable()).toBe(true);
  });

  // The plugin that added a source is enabled once, so turning undo off and on must not forget it.
  it('keeps the sources through a settings update, and through undo being turned off and on', () => {
    undoRedo._addUnrecordedSource('server');
    hot.updateSettings({ colHeaders: true });
    hot.setDataAtCell(0, 0, 's', 'server');

    expect(undoRedo.isUndoAvailable()).toBe(false);

    hot.updateSettings({ undo: false });
    hot.updateSettings({ undo: true });
    hot.setDataAtCell(0, 0, 't', 'server');

    expect(undoRedo.isUndoAvailable()).toBe(false);

    hot.setDataAtCell(0, 0, 'u');

    expect(undoRedo.isUndoAvailable()).toBe(true);
  });
});
