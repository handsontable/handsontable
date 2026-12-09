import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges, UndoRedo, HiddenRows } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(HiddenRows);
registerPlugin(PendingChanges);
registerPlugin(UndoRedo);

// The undo steps of a session are grouped only while something is pending. Once nothing is (the last pending
// edit was undone, or the old value was typed back), the next steps are ordinary ones: a later discard does
// not remove them and a later commit does not take them in. A redo that makes something pending again goes on
// with the group its step was recorded in.
describe('PendingChanges: how long the step group of a session lives', () => {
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
      hiddenRows: true,
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
      data,
    });
    undoRedo = hot.getPlugin('undoRedo');

    return hot.getPlugin('pendingChanges');
  }

  const actionTypes = () => undoRedo.doneActions.map(({ actionType }) => actionType);
  const hideRow = row => hot.getPlugin('hiddenRows').hideRow(row);

  // (a)
  it('keeps a step made after the last pending edit was undone, when a later session is discarded', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    undoRedo.undo();
    hideRow(1);
    hot.setDataAtCell(0, 1, 'y');
    plugin.discard();

    expect(actionTypes()).toEqual(['hide_rows']);

    undoRedo.undo();

    expect(hot.rowIndexMapper.isHidden(1)).toBe(false);
  });

  it('keeps a step made after the last pending edit was undone out of the next commit step', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    undoRedo.undo();
    hideRow(1);
    hot.setDataAtCell(0, 1, 'y');
    plugin.commit();

    expect(actionTypes()).toEqual(['hide_rows', 'commitChanges']);

    undoRedo.undo();

    expect(data[0]).toEqual(['a', 'b']);
    expect(hot.rowIndexMapper.isHidden(1)).toBe(true);
  });

  // (b)
  it('commits an edit that was undone and redone as one step that goes back to before the session', () => {
    const plugin = createGrid();

    hot.setDataAtCell(1, 0, 'k', 'pendingChanges.bypass');
    hot.setDataAtCell(0, 0, 'x');
    undoRedo.undo();
    undoRedo.redo();

    expect(plugin.getChanges().cells.map(({ newValue }) => newValue)).toEqual(['x']);

    hot.setDataAtCell(0, 1, 'y');
    plugin.commit();

    expect(actionTypes()).toEqual(['commitChanges']);

    undoRedo.undo();

    expect(data).toEqual([['a', 'b'], ['k', 'd']]);
    expect(plugin.hasChanges()).toBe(false);
    expect(undoRedo.isUndoAvailable()).toBe(false);
  });

  it('discards an edit that was undone and redone, with its step', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    undoRedo.undo();
    undoRedo.redo();
    plugin.discard();

    expect(undoRedo.isUndoAvailable()).toBe(false);
    expect(undoRedo.isRedoAvailable()).toBe(false);
  });

  // (c)
  it('keeps the group open while another edit is still pending', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    hot.setDataAtCell(0, 1, 'y');
    undoRedo.undo();
    hideRow(1);
    plugin.discard();

    // The hide was made with an edit pending, so it was the session's and goes with it.
    expect(actionTypes()).toEqual([]);
    expect(undoRedo.isRedoAvailable()).toBe(false);
  });

  // (d)
  describe('after the old value was typed back', () => {
    it('keeps the later steps out of the next session, and the two edit steps on the stack', () => {
      const plugin = createGrid();

      hot.setDataAtCell(0, 0, 'x');
      hot.setDataAtCell(0, 0, 'a');

      expect(plugin.hasChanges()).toBe(false);

      hideRow(1);
      hot.setDataAtCell(0, 1, 'y');
      plugin.discard();

      expect(actionTypes()).toEqual(['change', 'change', 'hide_rows']);
    });

    it('makes the value pending again on undo, in the group the edits were recorded in', () => {
      const plugin = createGrid();

      hot.setDataAtCell(0, 0, 'x');
      hot.setDataAtCell(0, 0, 'a');
      undoRedo.undo();

      expect(plugin.getChanges().cells.map(({ newValue }) => newValue)).toEqual(['x']);

      plugin.commit();

      // The first edit's step went into the commit step; the undone second one is gone with the redo stack.
      expect(actionTypes()).toEqual(['commitChanges']);
      expect(data[0][0]).toBe('x');

      undoRedo.undo();

      expect(data[0][0]).toBe('a');
      expect(plugin.hasChanges()).toBe(false);
    });

    it('undoes both edits to a session with nothing pending', () => {
      const plugin = createGrid();

      hot.setDataAtCell(0, 0, 'x');
      hot.setDataAtCell(0, 0, 'a');
      undoRedo.undo();
      undoRedo.undo();

      expect(plugin.hasChanges()).toBe(false);
      expect(data[0][0]).toBe('a');

      hideRow(1);
      hot.setDataAtCell(0, 1, 'y');
      plugin.discard();

      expect(actionTypes()).toEqual(['hide_rows']);
    });
  });

  it('closes the group when a bypass write makes the only pending value equal to the data source', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    hot.setDataAtCell(0, 0, 'x', 'pendingChanges.bypass');

    expect(plugin.hasChanges()).toBe(false);

    hideRow(1);
    hot.setDataAtCell(0, 1, 'y');
    plugin.discard();

    expect(actionTypes()).toEqual(['change', 'hide_rows']);
  });

  it('goes on with the group when a redo brings an inserted row back', () => {
    const plugin = createGrid();

    hot.alter('insert_row_above', 0, 1);
    undoRedo.undo();

    expect(plugin.hasChanges()).toBe(false);

    undoRedo.redo();

    expect(plugin.getChanges().insertedRows).toEqual([0]);

    hot.setDataAtCell(0, 0, 'n');
    plugin.commit();

    expect(actionTypes()).toEqual(['commitChanges']);

    undoRedo.undo();

    expect(data).toEqual([['a', 'b'], ['c', 'd']]);
    expect(plugin.hasChanges()).toBe(false);
  });

  it('keeps a step made after a mark was undone, when a later session is discarded', () => {
    const plugin = createGrid();

    hot.alter('remove_row', 0, 1);
    undoRedo.undo();
    hideRow(1);
    hot.setDataAtCell(0, 1, 'y');
    plugin.discard();

    expect(actionTypes()).toEqual(['hide_rows']);
  });

  it('does not group the steps made while only a carried mark is left', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const plugin = createGrid({
      beforeRemoveRow: (index, amount, physicalRows, source) => (
        source === 'pendingChanges.commit' ? false : undefined),
    });

    hot.alter('remove_row', 1, 1);
    hot.setDataAtCell(0, 0, 'x');
    plugin.commit();

    expect(plugin.getChanges().removedRows).toEqual([1]);

    hot.setCellMeta(0, 1, 'className', 'later');
    hot.setDataAtCell(0, 1, 'y');
    undoRedo.undo();
    hot.setCellMeta(0, 0, 'className', 'last');
    plugin.discard();

    // Neither meta step was made with something of this session pending: the mark is carried, in no group.
    expect(actionTypes()).toEqual(['commitChanges', 'set_cell_meta', 'set_cell_meta']);

    warn.mockRestore();
  });

  it('fires afterStartChanges when an undo makes the first pending change of a session', () => {
    const afterStartChanges = jest.fn();
    const plugin = createGrid({ afterStartChanges });

    // Two edit steps that leave nothing pending, then a session that is committed.
    hot.setDataAtCell(0, 0, 'x');
    hot.setDataAtCell(0, 0, 'a');
    hot.setDataAtCell(0, 1, 'y');
    plugin.commit();
    undoRedo.undo();

    expect(plugin.hasChanges()).toBe(false);

    afterStartChanges.mockClear();
    // Takes back "typed the old value back": the first edit's value is pending again, in a new session.
    undoRedo.undo();

    expect(plugin.getChanges().cells.map(({ newValue }) => newValue)).toEqual(['x']);
    expect(afterStartChanges).toHaveBeenCalledTimes(1);
  });
});
