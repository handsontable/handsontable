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
    data = settings.data ?? [['a', 'b'], ['c', 'd']];
    hot = create({ ...settings, data });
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

    it('keeps a legacy done() action recorded before the group', () => {
      createGrid();

      const action = { actionType: 'custom', undo: (instance, done) => done(), redo: (instance, done) => done() };

      undoRedo.done(() => action, 'custom');
      undoRedo._beginStepGroup();
      hot.setDataAtCell(0, 1, 'y');
      undoRedo._dropStepGroup();

      expect(actionTypes()).toEqual(['custom']);
    });

    // The steps of the group under a legacy action cannot be removed without leaving a hole, and left where
    // they are they would be undone against a grid the caller already put back.
    it('drops the whole history when a legacy done() action keeps a group step on the undo stack', () => {
      createGrid();

      const action = { actionType: 'custom', undo: (instance, done) => done(), redo: (instance, done) => done() };

      hot.setDataAtCell(1, 0, 'k');
      undoRedo._beginStepGroup();
      hot.alter('insert_row_above', 0, 1);
      undoRedo.done(() => action, 'custom');
      // What a discard does: the inserted row goes, unrecorded.
      hot._getOperationScope().suppress(() => hot.alter('remove_row', 0, 1));
      undoRedo._dropStepGroup();

      expect(undoRedo.isUndoAvailable()).toBe(false);
      expect(data).toEqual([['a', 'b'], ['k', 'd']]);
    });

    it('drops the whole history when a legacy done() action keeps a group step on the redo stack', () => {
      createGrid();

      const action = { actionType: 'custom', undo: (instance, done) => done(), redo: (instance, done) => done() };

      undoRedo._beginStepGroup();
      hot.setDataAtCell(0, 0, 'x');
      undoRedo.done(() => action, 'custom');
      undoRedo.undo();
      undoRedo.undo();

      // The legacy action was undone first, so it sits under the group's step on the redo stack.
      expect(undoRedo.undoneActions.map(({ actionType }) => actionType)).toEqual(['custom', 'change']);

      undoRedo._dropStepGroup();

      expect(undoRedo.isRedoAvailable()).toBe(false);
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
  // A group can be closed with its steps left on the stacks, tagged: the caller has nothing left to end
  // (a session with nothing pending anymore), so what is recorded next is no part of it. It is opened again
  // from one of its steps when a restore brings that state back.
  describe('_closeStepGroup()', () => {
    it('leaves the steps recorded after it out of the group, and keeps the group steps where they are', () => {
      createGrid();
      undoRedo._beginStepGroup();
      hot.setDataAtCell(0, 0, 'x');
      undoRedo._closeStepGroup();
      hot.setDataAtCell(0, 1, 'y');
      // No group is open, so nothing is dropped.
      undoRedo._dropStepGroup();

      expect(actionTypes()).toEqual(['change', 'change']);

      undoRedo._beginStepGroup();
      hot.setDataAtCell(1, 1, 'z');
      undoRedo._dropStepGroup();

      // A group begun afterwards is another one: the first group's step stays.
      expect(undoRedo.doneActions).toHaveLength(2);
    });

    it('opens the group of a step again when it is begun with that step', () => {
      createGrid();
      hot.setDataAtCell(1, 0, 'k');
      undoRedo._beginStepGroup();
      hot.setDataAtCell(0, 0, 'x');

      const [, groupStep] = undoRedo.doneActions;

      undoRedo.undo();
      undoRedo._closeStepGroup();
      undoRedo.redo();
      undoRedo._beginStepGroup(groupStep);
      hot._getOperationScope().run('closeGroup', 'test.close', () => {
        undoRedo._mergeStepGroup();
        hot.setDataAtCell(0, 1, 'y');
      });

      expect(actionTypes()).toEqual(['change', 'closeGroup']);

      undoRedo.undo();

      expect(data).toEqual([['a', 'b'], ['k', 'd']]);
    });

    it('begins a new group with a step that is in none', () => {
      createGrid();
      hot.setDataAtCell(1, 0, 'k');

      const [plainStep] = undoRedo.doneActions;

      undoRedo._beginStepGroup(plainStep);
      hot.setDataAtCell(0, 0, 'x');
      undoRedo._dropStepGroup();

      expect(undoRedo.doneActions).toEqual([plainStep]);
    });

    it('keeps the step of the operation that closed the group in it', () => {
      createGrid();
      undoRedo._beginStepGroup();
      hot.setDataAtCell(0, 0, 'x');
      hot.batch(() => {
        hot.setDataAtCell(0, 1, 'y');
        undoRedo._closeStepGroup();
      });
      hot.setDataAtCell(1, 1, 'z');

      const [, closingStep] = undoRedo.doneActions;

      undoRedo.undo();
      undoRedo._beginStepGroup(closingStep);
      undoRedo._dropStepGroup();

      // The first step and the closing one were the group's; the undone third one was not.
      expect(undoRedo.doneActions).toHaveLength(0);
      expect(undoRedo.undoneActions).toHaveLength(1);
    });

    it('goes on with the same group when it is begun again inside the operation that closed it', () => {
      createGrid();
      hot.setDataAtCell(1, 0, 'k');
      undoRedo._beginStepGroup();
      hot.setDataAtCell(0, 0, 'x');
      hot.batch(() => {
        undoRedo._closeStepGroup();
        undoRedo._beginStepGroup();
        hot.setDataAtCell(0, 1, 'y');
      });
      undoRedo._dropStepGroup();

      expect(undoRedo.doneActions).toHaveLength(1);
    });

    it('tags the step of an operation that closed the group and settles after another group began', async() => {
      let answer;

      createGrid({
        columns: [{
          validator(value, callback) {
            answer = callback;
          },
        }, {}],
      });
      undoRedo._beginStepGroup();
      hot.setDataAtCell(0, 1, 'y');
      hot.batch(() => {
        // Held with an empty journal: the write waits for its validator.
        hot.setDataAtCell(0, 0, 'x');
        undoRedo._closeStepGroup();
      });
      undoRedo._beginStepGroup();
      await waitUntil(() => answer !== undefined);
      answer(true);
      await waitUntil(() => undoRedo.doneActions.length === 2);
      undoRedo._dropStepGroup();

      // The held step belongs to the group it closed, not to the one that is open when it settles.
      expect(undoRedo.doneActions).toHaveLength(2);
    });

    it('does nothing with no group open', () => {
      createGrid();
      hot.setDataAtCell(0, 0, 'x');
      undoRedo._closeStepGroup();
      undoRedo._beginStepGroup();
      hot.setDataAtCell(0, 1, 'y');
      undoRedo._dropStepGroup();

      expect(undoRedo.doneActions).toHaveLength(1);
    });
  });

  describe('_mergeStepGroup()', () => {
    /**
     * Stands for the operation that ends a group (a commit): it asks for the merge, then writes.
     *
     * @param {Function} [write] The changes the operation makes.
     */
    function closeGroup(write = () => {}) {
      hot._getOperationScope().run('closeGroup', 'test.close', () => {
        undoRedo._mergeStepGroup();
        write();
      });
    }

    /**
     * Registers an overlay that takes every write except the ones of the source `past` and of the replays.
     *
     * @returns {{ held: Map, restoreCell: Function }}
     */
    function registerOverlay() {
      const held = new Map();
      const declined = new Set(['past', 'UndoRedo.undo', 'UndoRedo.redo']);
      const restoreCell = jest.fn();

      hot._setValueOverlay({
        has: (row, prop) => held.has(`${row}:${prop}`),
        get: (row, prop) => held.get(`${row}:${prop}`),
        write(row, prop, value, committed, source) {
          if (declined.has(source)) {
            return false;
          }

          held.set(`${row}:${prop}`, value);

          return true;
        },
        restoreCell,
        holdChanges: () => false,
        readsCommitted: () => true,
      });

      return { held, restoreCell };
    }

    it('replaces the group steps and the closing step with one', () => {
      createGrid();
      undoRedo._beginStepGroup();
      hot.setDataAtCell(0, 0, 'x');
      hot.setDataAtCell(0, 1, 'y');
      closeGroup(() => hot.setDataAtCell(1, 1, 'z'));

      expect(undoRedo.doneActions).toHaveLength(1);
      expect(undoRedo.doneActions[0]).toEqual(expect.objectContaining({
        actionType: 'closeGroup', source: 'test.close',
      }));

      undoRedo.undo();

      expect(data).toEqual([['a', 'b'], ['c', 'd']]);
      expect(undoRedo.isUndoAvailable()).toBe(false);

      undoRedo.redo();

      expect(data).toEqual([['x', 'y'], ['c', 'z']]);
    });

    it('describes the merged step from every change it holds', () => {
      createGrid();
      undoRedo._beginStepGroup();
      hot.setDataAtCell(0, 0, 'x');
      // An edit that ends the group itself, so the merged step is a `change` step.
      hot.addHookOnce('beforeChange', () => undoRedo._mergeStepGroup());
      hot.setDataAtCell(1, 1, 'z');

      expect(undoRedo.doneActions).toHaveLength(1);
      expect(undoRedo.doneActions[0].actionType).toBe('change');
      expect(undoRedo.doneActions[0].changes).toEqual([[0, 0, 'a', 'x'], [1, 1, 'd', 'z']]);
    });

    it('goes back to the first value of a cell the group wrote twice', () => {
      createGrid();
      undoRedo._beginStepGroup();
      hot.setDataAtCell(0, 0, 'x');
      hot.setDataAtCell(0, 0, 'y');
      closeGroup(() => hot.setDataAtCell(0, 0, 'z'));
      undoRedo.undo();

      expect(data[0][0]).toBe('a');

      undoRedo.redo();

      expect(data[0][0]).toBe('z');
    });

    it('keeps the steps recorded before the group', () => {
      createGrid();
      hot.setDataAtCell(1, 0, 'k');
      undoRedo._beginStepGroup();
      hot.setDataAtCell(0, 0, 'x');
      closeGroup(() => hot.setDataAtCell(0, 1, 'y'));

      expect(actionTypes()).toEqual(['change', 'closeGroup']);

      undoRedo.undo();

      expect(data).toEqual([['a', 'b'], ['k', 'd']]);
      expect(undoRedo.doneActions).toHaveLength(1);

      undoRedo.undo();

      expect(data).toEqual([['a', 'b'], ['c', 'd']]);
    });

    it('announces the merge as one change of the undo stack', () => {
      createGrid();
      undoRedo._beginStepGroup();
      hot.setDataAtCell(0, 0, 'x');
      hot.setDataAtCell(0, 1, 'y');

      const before = undoRedo.doneActions.slice();
      const afterUndoStackChange = jest.fn();

      hot.addHook('afterUndoStackChange', afterUndoStackChange);
      closeGroup(() => hot.setDataAtCell(1, 1, 'z'));

      expect(afterUndoStackChange).toHaveBeenCalledTimes(1);
      expect(afterUndoStackChange.mock.calls[0][0]).toEqual(before);
      expect(afterUndoStackChange.mock.calls[0][1]).toEqual(undoRedo.doneActions);
    });

    it('closes the group: a step recorded after the merge is a step of its own', () => {
      createGrid();
      undoRedo._beginStepGroup();
      hot.setDataAtCell(0, 0, 'x');
      closeGroup(() => hot.setDataAtCell(0, 1, 'y'));
      hot.setDataAtCell(1, 0, 'k');
      closeGroup(() => hot.setDataAtCell(1, 1, 'z'));

      expect(actionTypes()).toEqual(['closeGroup', 'change', 'closeGroup']);
    });

    it('does not tag the merged step with a group opened while it ran', () => {
      createGrid();
      undoRedo._beginStepGroup();
      hot.setDataAtCell(0, 0, 'x');
      closeGroup(() => {
        undoRedo._beginStepGroup();
        hot.setDataAtCell(0, 1, 'y');
      });
      hot.setDataAtCell(1, 0, 'k');
      closeGroup(() => hot.setDataAtCell(1, 1, 'z'));

      expect(undoRedo.doneActions).toHaveLength(2);

      undoRedo.undo();

      expect(data).toEqual([['x', 'y'], ['c', 'd']]);
    });

    it('leaves out the group steps that were undone', () => {
      createGrid();
      undoRedo._beginStepGroup();
      hot.setDataAtCell(0, 0, 'x');
      hot.setDataAtCell(0, 1, 'y');
      undoRedo.undo();
      closeGroup(() => hot.setDataAtCell(1, 1, 'z'));

      expect(undoRedo.isRedoAvailable()).toBe(false);

      undoRedo.undo();
      undoRedo.redo();

      expect(data).toEqual([['x', 'b'], ['c', 'z']]);
    });

    // Assumption 3 of the stage 6 plan: journals joined in stack order replay as one journal.
    it('merges an inserted row, an edit of it and a removal into a step that undoes them all', () => {
      createGrid();
      undoRedo._beginStepGroup();
      hot.alter('insert_row_above', 1, 1);
      hot.setDataAtCell(1, 0, 'n');
      closeGroup(() => hot.alter('remove_row', 0, 1));

      expect(undoRedo.doneActions).toHaveLength(1);
      expect(data).toEqual([['n', null], ['c', 'd']]);

      undoRedo.undo();

      expect(data).toEqual([['a', 'b'], ['c', 'd']]);

      undoRedo.redo();

      expect(data).toEqual([['n', null], ['c', 'd']]);

      undoRedo.undo();

      expect(data).toEqual([['a', 'b'], ['c', 'd']]);
    });

    it('merges a removal, an edit below it and an insert, and reports the restored cells where they are', () => {
      createGrid({ data: [['a', 'b'], ['c', 'd'], ['e', 'f']] });

      const afterChange = jest.fn();

      undoRedo._beginStepGroup();
      hot.alter('remove_row', 0, 1);
      hot.setDataAtCell(1, 0, 'E');
      closeGroup(() => hot.alter('insert_row_above', 0, 1));

      expect(data).toEqual([[null, null], ['c', 'd'], ['E', 'f']]);

      hot.addHook('afterChange', afterChange);
      undoRedo.undo();

      expect(data).toEqual([['a', 'b'], ['c', 'd'], ['e', 'f']]);
      // The edit was recorded on row 1 of the grid after the removal: it is row 2 of the restored grid.
      expect(afterChange.mock.calls[0][0]).toEqual(expect.arrayContaining([[2, 0, 'E', 'e']]));
    });

    it('leaves out the changes an overlay took in the group, and keeps the ones the closing step made', () => {
      createGrid();

      const { restoreCell } = registerOverlay();

      undoRedo._beginStepGroup();
      hot.setDataAtCell(0, 0, 'x');
      hot.setDataAtCell(0, 1, 's', 'past');
      closeGroup(() => {
        hot.setDataAtCell(1, 0, 't', 'past');
        hot.setDataAtCell(1, 1, 'p');
      });

      expect(undoRedo.doneActions).toHaveLength(1);

      undoRedo.undo();

      // The write the overlay took in the group is in no step anymore; the one of the closing step is.
      expect(restoreCell).toHaveBeenCalledTimes(1);
      expect(restoreCell).toHaveBeenCalledWith(1, 1, false, 'd');
      expect(data).toEqual([['a', 'b'], ['c', 'd']]);
    });

    it('leaves out what an overlay took in the closing operation before it asked for the merge', () => {
      createGrid();

      const { restoreCell } = registerOverlay();

      undoRedo._beginStepGroup();
      hot.setDataAtCell(0, 0, 'x');
      hot._getOperationScope().run('closeGroup', 'test.close', () => {
        // Still the group's layer: the operation has not ended the group yet.
        hot.setDataAtCell(0, 1, 'before');
        hot.setDataAtCell(1, 0, 's', 'past');
        undoRedo._mergeStepGroup();
        hot.setDataAtCell(1, 1, 'after');
      });
      undoRedo.undo();

      expect(restoreCell).toHaveBeenCalledTimes(1);
      expect(restoreCell).toHaveBeenCalledWith(1, 1, false, 'd');
      expect(data).toEqual([['a', 'b'], ['c', 'd']]);

      undoRedo.redo();

      expect(restoreCell).toHaveBeenCalledTimes(2);
      expect(restoreCell).toHaveBeenLastCalledWith(1, 1, true, 'after');
      expect(data).toEqual([['a', 'b'], ['s', 'd']]);
    });

    it('splits one journal entry at the merge request: the writes before it go, the ones after it stay', () => {
      createGrid();

      const { restoreCell } = registerOverlay();

      undoRedo._beginStepGroup();
      hot.setDataAtCell(0, 0, 'x');
      hot._getOperationScope().run('closeGroup', 'test.close', () => {
        // Source writes without a run of their own merge forward into one `cells` entry.
        hot.setSourceDataAtCell(0, 1, 'before');
        undoRedo._mergeStepGroup();
        hot.setSourceDataAtCell(1, 1, 'after');
      });
      undoRedo.undo();

      expect(restoreCell).toHaveBeenCalledTimes(1);
      expect(restoreCell).toHaveBeenCalledWith(1, 1, false, 'd');
    });

    it('does not change the journals of the group steps it reads', () => {
      createGrid();

      const { restoreCell } = registerOverlay();

      undoRedo._beginStepGroup();
      hot.setDataAtCell(0, 0, 'x');

      // The step the merge takes off the stack. An application may still hold it (a stack hook handed it out).
      const [groupStep] = undoRedo.doneActions;

      closeGroup(() => hot.setDataAtCell(0, 1, 's', 'past'));
      undoRedo.undo();

      expect(restoreCell).not.toHaveBeenCalled();
      expect(groupStep.changes).toEqual([[0, 0, 'a', 'x']]);
    });

    it('drops the group steps when the closing operation records no step', () => {
      createGrid();
      hot.setDataAtCell(1, 0, 'k');
      undoRedo._beginStepGroup();
      hot.setDataAtCell(0, 0, 'x');
      hot.setDataAtCell(0, 1, 'y');
      undoRedo.undo();
      closeGroup();

      expect(actionTypes()).toEqual(['change']);
      expect(undoRedo.isRedoAvailable()).toBe(false);
      expect(data).toEqual([['x', 'b'], ['k', 'd']]);

      undoRedo.undo();

      expect(data).toEqual([['x', 'b'], ['c', 'd']]);
    });

    it('drops the group steps when the closing operation is not recorded', () => {
      createGrid();
      undoRedo._beginStepGroup();
      hot.setDataAtCell(0, 0, 'x');
      hot._getOperationScope().run('closeGroup', 'auto', () => {
        undoRedo._mergeStepGroup();
        hot.setDataAtCell(0, 1, 'y');
      });

      expect(undoRedo.doneActions).toHaveLength(0);
    });

    it('drops the history when the closing operation records no step and the group changed the row count', () => {
      createGrid();
      hot.setDataAtCell(1, 0, 'k');
      undoRedo._beginStepGroup();
      hot.alter('insert_row_above', 0, 1);
      closeGroup();

      expect(undoRedo.isUndoAvailable()).toBe(false);
    });

    it('drops the group steps when it is called outside an operation', () => {
      createGrid();
      hot.setDataAtCell(1, 0, 'k');
      undoRedo._beginStepGroup();
      hot.setDataAtCell(0, 0, 'x');
      undoRedo._mergeStepGroup();

      expect(undoRedo.doneActions).toHaveLength(1);

      hot.setDataAtCell(0, 1, 'y');

      expect(undoRedo.doneActions).toHaveLength(2);
    });

    it('does nothing with no group open', () => {
      createGrid();
      hot.setDataAtCell(0, 0, 'x');
      closeGroup(() => hot.setDataAtCell(0, 1, 'y'));

      expect(actionTypes()).toEqual(['change', 'closeGroup']);
    });

    it('drops the group steps when a stack hook keeps the merged step off the stack', () => {
      createGrid();
      hot.setDataAtCell(1, 0, 'k');
      undoRedo._beginStepGroup();
      hot.setDataAtCell(0, 0, 'x');
      hot.addHook('beforeUndoStackChange', (doneActions, source) => (source === 'test.close' ? false : undefined));
      closeGroup(() => hot.setDataAtCell(0, 1, 'y'));

      expect(actionTypes()).toEqual(['change']);
    });

    it('merges when the closing operation settles after a validator answers', async() => {
      let answer;

      createGrid({
        columns: [{
          validator(value, callback) {
            answer = callback;
          },
        }, {}],
      });
      undoRedo._beginStepGroup();
      hot.setDataAtCell(0, 1, 'y');
      closeGroup(() => hot.setDataAtCell(0, 0, 'x'));

      // Not merged yet: the closing operation has no step before its validator answers.
      expect(actionTypes()).toEqual(['change']);

      await waitUntil(() => answer !== undefined);
      answer(true);
      await waitUntil(() => actionTypes().includes('closeGroup'));

      expect(undoRedo.doneActions).toHaveLength(1);

      undoRedo.undo();

      expect(data[0]).toEqual(['a', 'b']);
    });

    it('merges into the step of the operation the closing one joined', async() => {
      let answer;

      createGrid({
        columns: [{}, {
          validator(value, callback) {
            answer = callback;
          },
        }],
      });
      undoRedo._beginStepGroup();
      hot.setDataAtCell(0, 0, 'x');
      // A host: it changed the grid, then waits for a validator. What settles meanwhile joins its step.
      hot.batch(() => {
        hot.setDataAtCell(1, 0, 'h');
        hot.setDataAtCell(1, 1, 'v');
      });
      closeGroup(() => hot.setCellMeta(0, 0, 'className', 'closed'));
      await waitUntil(() => answer !== undefined);
      answer(true);
      await waitUntil(() => actionTypes().includes('batch'));

      expect(actionTypes()).toEqual(['batch']);

      undoRedo.undo();

      expect(data).toEqual([['a', 'b'], ['c', 'd']]);
      expect(hot.getCellMeta(0, 0).className).toBeUndefined();
    });

    // A step that lands on the stack between the merge request and the closing operation's own step would
    // sit on top of the group's steps, and they would be left behind as steps of their own.
    it('takes in an action that settles while the closing operation waits, before it changed anything', async() => {
      let answer;

      createGrid({
        columns: [{
          validator(value, callback) {
            answer = callback;
          },
        }, {}],
      });
      undoRedo._beginStepGroup();
      hot.setDataAtCell(0, 1, 'y');
      // Held with an empty journal: its only write waits for the validator.
      closeGroup(() => hot.setDataAtCell(0, 0, 'x'));
      hot.setDataAtCell(1, 1, 'z');

      expect(actionTypes()).toEqual(['change']);
      // Undoing now would take a step out from under the merge.
      expect(undoRedo.isUndoAvailable()).toBe(false);

      await waitUntil(() => answer !== undefined);
      answer(true);
      await waitUntil(() => actionTypes().includes('closeGroup'));

      expect(actionTypes()).toEqual(['closeGroup']);

      undoRedo.undo();

      expect(data).toEqual([['a', 'b'], ['c', 'd']]);

      undoRedo.redo();

      expect(data).toEqual([['x', 'y'], ['c', 'z']]);
    });

    it('keeps the first group when two closing operations join one waiting operation', async() => {
      let answer;

      createGrid({
        columns: [{}, {
          validator(value, callback) {
            answer = callback;
          },
        }],
      });
      undoRedo._beginStepGroup();
      hot.setDataAtCell(0, 0, 'x');
      // A host: it changed the grid, then waits for a validator. What settles meanwhile joins its step.
      hot.batch(() => {
        hot.setCellMeta(0, 0, 'className', 'host');
        hot.setDataAtCell(1, 1, 'v');
      });
      closeGroup(() => hot.setCellMeta(0, 1, 'className', 'first'));
      // The second group records nothing on the stack: everything joins the host while it waits.
      undoRedo._beginStepGroup();
      hot.setDataAtCell(1, 0, 'k');
      closeGroup(() => hot.setCellMeta(1, 0, 'className', 'second'));
      await waitUntil(() => answer !== undefined);
      answer(true);
      await waitUntil(() => actionTypes().includes('batch'));

      expect(actionTypes()).toEqual(['batch']);

      undoRedo.undo();

      expect(data).toEqual([['a', 'b'], ['c', 'd']]);
      expect(hot.getCellMeta(0, 1).className).toBeUndefined();
      expect(hot.getCellMeta(1, 0).className).toBeUndefined();
      expect(undoRedo.isUndoAvailable()).toBe(false);
    });

    // Assumption 4 of the stage 6 plan: a change made outside any step after the merge survives its undo.
    it('keeps a row hidden through settings after the merge when the merged step is undone', () => {
      createGrid({ hiddenRows: true });
      undoRedo._beginStepGroup();
      hot.setDataAtCell(0, 0, 'x');
      undoRedo.undo();
      undoRedo.redo();
      closeGroup(() => hot.setDataAtCell(0, 1, 'y'));
      hot.updateSettings({ hiddenRows: { rows: [1] } });
      undoRedo.undo();

      expect(data[0]).toEqual(['a', 'b']);
      expect(hot.rowIndexMapper.isHidden(1)).toBe(true);
    });

    it('restores an index map a group step changed when the merged step is undone', () => {
      createGrid({ hiddenRows: true });
      undoRedo._beginStepGroup();
      hot.getPlugin('hiddenRows').hideRow(1);
      closeGroup(() => hot.setDataAtCell(0, 1, 'y'));
      undoRedo.undo();

      expect(hot.rowIndexMapper.isHidden(1)).toBe(false);

      undoRedo.redo();

      expect(hot.rowIndexMapper.isHidden(1)).toBe(true);
    });
  });
});
