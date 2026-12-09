import Handsontable from 'handsontable/base';
import { registerPlugin, HiddenRows, UndoRedo } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';
import { waitUntil } from '../../../../test/helpers/common';
import { setUpUndoGrid } from './grid';

registerPlugin(HiddenRows);
registerPlugin(UndoRedo);

/**
 * A step group is a run of steps another plugin asks UndoRedo to treat as one unit: every step recorded while
 * the group is open belongs to it, and the whole run can be removed from the stacks or replaced by one step.
 * PendingChanges uses it for a session. No PendingChanges plugin here.
 */
describe('UndoRedo step groups', () => {
  const { create } = setUpUndoGrid();
  let hot;
  let data;
  let undoRedo;

  /**
   * Creates the grid.
   *
   * @param {object} [settings] The grid settings.
   */
  function createGrid(settings = {}) {
    data = [['a', 'b'], ['c', 'd']];
    hot = create({ data, ...settings });
    undoRedo = hot.getPlugin('undoRedo');
  }

  const actionTypes = () => undoRedo.doneActions.map(({ actionType }) => actionType);

  describe('_dropStepGroup()', () => {
    it('removes the steps recorded since the group began and keeps the older ones', () => {
      createGrid();
      hot.setDataAtCell(0, 0, 'k');
      undoRedo._beginStepGroup();
      hot.setDataAtCell(0, 1, 'x');
      hot.setDataAtCell(1, 1, 'y');
      undoRedo._dropStepGroup();

      expect(undoRedo.doneActions).toHaveLength(1);
      // A drop changes the history, not the data.
      expect(data).toEqual([['k', 'x'], ['c', 'y']]);

      undoRedo.undo();

      expect(data).toEqual([['a', 'x'], ['c', 'y']]);
      expect(undoRedo.isUndoAvailable()).toBe(false);
    });

    it('closes the group: a step recorded after the drop is not part of it', () => {
      createGrid();
      undoRedo._beginStepGroup();
      hot.setDataAtCell(0, 1, 'x');
      undoRedo._dropStepGroup();
      hot.setDataAtCell(1, 1, 'y');
      undoRedo._dropStepGroup();

      expect(undoRedo.doneActions).toHaveLength(1);
    });

    it('keeps one group open when it is begun twice', () => {
      createGrid();
      undoRedo._beginStepGroup();
      hot.setDataAtCell(0, 1, 'x');
      undoRedo._beginStepGroup();
      hot.setDataAtCell(1, 1, 'y');
      undoRedo._dropStepGroup();

      expect(undoRedo.doneActions).toHaveLength(0);
    });

    it('removes the group steps from the redo stack and keeps an older undone step', () => {
      createGrid();
      hot.setDataAtCell(0, 0, 'k');
      undoRedo._beginStepGroup();
      hot.setDataAtCell(0, 1, 'x');
      undoRedo.undo();
      undoRedo.undo();
      undoRedo._dropStepGroup();

      expect(undoRedo.undoneActions).toHaveLength(1);

      undoRedo.redo();

      expect(data[0]).toEqual(['k', 'b']);
      expect(undoRedo.isRedoAvailable()).toBe(false);
    });

    it('removes the group steps from both stacks at once', () => {
      createGrid();
      hot.setDataAtCell(0, 0, 'k');
      undoRedo._beginStepGroup();
      hot.setDataAtCell(0, 1, 'x');
      hot.setDataAtCell(1, 1, 'y');
      undoRedo.undo();
      undoRedo._dropStepGroup();

      expect(undoRedo.doneActions).toHaveLength(1);
      expect(undoRedo.undoneActions).toHaveLength(0);
    });

    it('keeps a step tagged when it moves between the stacks', () => {
      createGrid();
      undoRedo._beginStepGroup();
      hot.setDataAtCell(0, 1, 'x');
      undoRedo.undo();
      undoRedo.redo();
      undoRedo._dropStepGroup();

      expect(undoRedo.doneActions).toHaveLength(0);
    });

    it('announces the drop through the stack hooks of each stack that changes', () => {
      createGrid();
      hot.setDataAtCell(0, 0, 'k');
      undoRedo._beginStepGroup();
      hot.setDataAtCell(0, 1, 'x');

      const [kept, dropped] = undoRedo.doneActions;
      const beforeUndoStackChange = jest.fn();
      const afterUndoStackChange = jest.fn();
      const afterRedoStackChange = jest.fn();

      hot.addHook('beforeUndoStackChange', beforeUndoStackChange);
      hot.addHook('afterUndoStackChange', afterUndoStackChange);
      hot.addHook('afterRedoStackChange', afterRedoStackChange);
      undoRedo._dropStepGroup();

      expect(beforeUndoStackChange).toHaveBeenCalledTimes(1);
      expect(afterUndoStackChange).toHaveBeenCalledTimes(1);
      expect(afterUndoStackChange.mock.calls[0][0]).toEqual([kept, dropped]);
      expect(afterUndoStackChange.mock.calls[0][1]).toEqual([kept]);
      // The redo stack held no step of the group.
      expect(afterRedoStackChange).not.toHaveBeenCalled();
    });

    it('cannot be vetoed by a stack hook', () => {
      createGrid();
      undoRedo._beginStepGroup();
      hot.setDataAtCell(0, 1, 'x');
      hot.addHook('beforeUndoStackChange', () => false);
      undoRedo._dropStepGroup();

      expect(undoRedo.doneActions).toHaveLength(0);
    });

    it('keeps the older steps when the group left the row count as it found it', () => {
      createGrid();
      hot.setDataAtCell(0, 0, 'k');
      undoRedo._beginStepGroup();
      hot.alter('insert_row_above', 0, 1);
      hot._getOperationScope().suppress(() => hot.alter('remove_row', 0, 1));
      undoRedo._dropStepGroup();
      hot.setDataAtCell(1, 1, 'z');

      expect(undoRedo.doneActions).toHaveLength(2);

      undoRedo.undo();
      undoRedo.undo();

      expect(data).toEqual([['a', 'b'], ['c', 'd']]);
    });

    it('makes what stays of the group a change made outside any step', () => {
      createGrid({ hiddenRows: true });
      hot.setDataAtCell(0, 0, 'k');
      undoRedo._beginStepGroup();
      hot.getPlugin('hiddenRows').hideRow(1);
      undoRedo._dropStepGroup();
      hot.setDataAtCell(0, 1, 'z');
      undoRedo.undo();

      // The next step starts after the hide, so its undo does not show the row again.
      expect(hot.rowIndexMapper.isHidden(1)).toBe(true);
      expect(data[0]).toEqual(['k', 'b']);
    });

    it('leaves the state a pending step starts from where it was', async() => {
      let answer;

      createGrid({
        hiddenRows: true,
        columns: [{
          validator(value, callback) {
            answer = callback;
          },
        }, {}],
      });
      undoRedo._beginStepGroup();
      hot.setDataAtCell(0, 1, 'x');
      // One action that hides a row and then waits for a validator: its step starts before the hide.
      hot.batch(() => {
        hot.getPlugin('hiddenRows').hideRow(1);
        hot.setDataAtCell(0, 0, 'y');
      });
      await waitUntil(() => answer !== undefined);
      undoRedo._dropStepGroup();
      answer(true);
      await waitUntil(() => undoRedo.doneActions.length === 1);
      undoRedo.undo();

      expect(hot.rowIndexMapper.isHidden(1)).toBe(false);
      expect(data[0][0]).toBe('a');
    });

    it('records the next step on the fields a settings update set after the drop left no step', () => {
      createGrid({ data: [{ a: 1, b: 2 }], columns: [{ data: 'a' }, { data: 'b' }] });
      undoRedo._beginStepGroup();
      hot.setCellMeta(0, 0, 'className', 'first');
      undoRedo._dropStepGroup();
      // No step is left, so nothing is checked, and the next step is recorded on the new fields.
      hot.updateSettings({ columns: [{ data: 'b' }, { data: 'a' }] });
      hot.setCellMeta(0, 0, 'className', 'second');
      hot.updateSettings({ columns: [{ data: 'b' }, { data: 'a' }] });

      expect(undoRedo.doneActions).toHaveLength(1);
    });

    it('drops the whole history when the group left another row count', () => {
      createGrid();
      hot.setDataAtCell(0, 0, 'k');
      undoRedo._beginStepGroup();
      hot.alter('insert_row_above', 0, 1);
      undoRedo._dropStepGroup();

      expect(undoRedo.isUndoAvailable()).toBe(false);
      expect(undoRedo.isRedoAvailable()).toBe(false);
    });

    it('does nothing with no group open', () => {
      createGrid();
      hot.setDataAtCell(0, 0, 'k');
      undoRedo._dropStepGroup();

      expect(undoRedo.doneActions).toHaveLength(1);
    });

    it('does not tag a legacy done() action, which ends the run', () => {
      createGrid();

      const action = { actionType: 'custom', undo: (instance, done) => done(), redo: (instance, done) => done() };

      undoRedo._beginStepGroup();
      hot.setDataAtCell(0, 0, 'x');
      undoRedo.done(() => action, 'custom');
      hot.setDataAtCell(0, 1, 'y');
      undoRedo._dropStepGroup();

      expect(actionTypes()).toEqual(['change', 'custom']);
    });

    it('opens no group while the plugin is disabled, and forgets an open one when it is disabled', () => {
      createGrid();
      undoRedo._beginStepGroup();
      hot.updateSettings({ undo: false });
      undoRedo._beginStepGroup();
      hot.updateSettings({ undo: true });
      hot.setDataAtCell(0, 0, 'x');
      undoRedo._dropStepGroup();

      expect(undoRedo.doneActions).toHaveLength(1);
    });

    it('keeps the group open through a history reset', () => {
      createGrid();
      undoRedo._beginStepGroup();
      hot.setDataAtCell(0, 0, 'x');
      // A row inserted outside any step drops the history.
      hot._getOperationScope().suppress(() => hot.alter('insert_row_below', 1, 1));
      hot.setDataAtCell(0, 1, 'y');

      expect(undoRedo.doneActions).toHaveLength(1);

      undoRedo._dropStepGroup();

      expect(undoRedo.doneActions).toHaveLength(0);
    });

    // Each `if (!this.hot)` of the drop is pinned here: a stack hook listener can destroy the grid, which
    // clears `this.hot` and both stacks. The grid is built by hand, because it does not outlive the test.
    ['beforeUndoStackChange', 'afterUndoStackChange', 'beforeRedoStackChange', 'afterRedoStackChange']
      .forEach((hookName) => {
        it(`ends quietly when a ${hookName} listener destroys the grid`, () => {
          const container = document.createElement('div');

          document.body.appendChild(container);

          const grid = new Handsontable(container, {
            data: [['a', 'b'], ['c', 'd']], undo: true, licenseKey: TEST_LICENSE_KEY,
          });
          const plugin = grid.getPlugin('undoRedo');

          grid.setDataAtCell(0, 0, 'k');
          plugin._beginStepGroup();
          grid.setDataAtCell(0, 1, 'x');
          grid.setDataAtCell(1, 1, 'y');
          plugin.undo();
          grid.addHook(hookName, () => grid.destroy());

          expect(() => plugin._dropStepGroup()).not.toThrow();
          expect(grid.isDestroyed).toBe(true);

          container.remove();
        });
      });
  });
});
