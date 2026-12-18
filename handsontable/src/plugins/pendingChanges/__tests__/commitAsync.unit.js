import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges, UndoRedo } from 'handsontable/plugins';
import { registerAllCellTypes } from 'handsontable/cellTypes';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(PendingChanges);
registerPlugin(UndoRedo);
registerAllCellTypes();

const nextTask = () => new Promise(resolve => setTimeout(resolve, 0));

// `commitAsync()` waits for every change that waits for its validator, then commits. Column 0 holds its
// validator's callback until the test answers it.
describe('PendingChanges commitAsync()', () => {
  let container;
  let hot;
  let data;
  let held;

  beforeEach(() => {
    held = [];
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    container.remove();
  });

  function createGrid(settings = {}) {
    data = [[1, 'a'], [2, 'b']];
    hot = new Handsontable(container, {
      data,
      columns: [{
        validator(value, callback) {
          held.push({ value, callback });
        },
      }, {}],
      pendingChanges: true,
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    });

    return hot.getPlugin('pendingChanges');
  }

  async function answerAll(valid = true) {
    await nextTask();
    held.splice(0).forEach(({ callback }) => callback(valid));
    await nextTask();
  }

  it('commits at once when nothing waits', async() => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 1, 'x');

    const result = plugin.commitAsync();

    // Committed in the call: the promise only reports it.
    expect(data[0][1]).toBe('x');
    await expect(result).resolves.toBe(true);
  });

  it('resolves false at once when nothing is pending', async() => {
    await expect(createGrid().commitAsync()).resolves.toBe(false);
  });

  it('waits for a change in flight, then commits it with the rest', async() => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 1, 'x');
    hot.setDataAtCell(0, 0, 5);

    const result = plugin.commitAsync();

    await nextTask();
    expect(data[0]).toEqual([1, 'a']);

    await answerAll();

    await expect(result).resolves.toBe(true);
    expect(data[0]).toEqual([5, 'x']);
    expect(plugin.hasChanges()).toBe(false);
  });

  it('commits after the last postAfterValidate listener, outside the validator answer', async() => {
    const order = [];
    const plugin = createGrid({
      postAfterValidate: () => order.push('postAfterValidate'),
      afterCommitChanges: () => order.push('commit'),
    });

    hot.setDataAtCell(0, 0, 5);

    const result = plugin.commitAsync();

    await answerAll();
    await result;

    expect(order).toEqual(['postAfterValidate', 'commit']);
  });

  it('commits as one undo step, which takes in the step of the edit it waited for', async() => {
    const plugin = createGrid({ undoRedo: true });

    hot.setDataAtCell(0, 0, 5);

    const result = plugin.commitAsync();

    await answerAll();
    await expect(result).resolves.toBe(true);

    const { doneActions } = hot.getPlugin('undoRedo');

    // One step: the edit's step is merged into the commit's. A commit started inside the validator answer
    // would have joined the edit's transaction, and the step would read `change`.
    expect(doneActions).toHaveLength(1);
    expect(doneActions[0].actionType).toBe('commitChanges');

    hot.getPlugin('undoRedo').undo();

    expect(data[0][0]).toBe(1);
    expect(plugin.hasChanges()).toBe(false);
  });

  it('returns the same promise to a call made while it waits', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 5);

    expect(plugin.commitAsync()).toBe(plugin.commitAsync());
  });

  it('resolves false when the change it waited for is invalid, and commits nothing', async() => {
    const afterCommitChanges = jest.fn();
    const plugin = createGrid({ afterCommitChanges });

    hot.setDataAtCell(0, 0, 'x');

    const result = plugin.commitAsync();

    await answerAll(false);

    await expect(result).resolves.toBe(false);
    expect(data[0][0]).toBe(1);
    expect(afterCommitChanges).not.toHaveBeenCalled();
    expect(plugin.getChanges().cells).toEqual([expect.objectContaining({ newValue: 'x', valid: false })]);
  });

  it('resolves false when loadData() drops the change it waited for', async() => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 5);

    const result = plugin.commitAsync();

    hot.loadData([[9, 'z']]);

    await expect(result).resolves.toBe(false);
  });

  it('resolves false when the plugin is disabled while it waits', async() => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 5);

    const result = plugin.commitAsync();

    hot.updateSettings({ pendingChanges: false });

    await expect(result).resolves.toBe(false);
  });

  it('resolves false when the grid is destroyed while it waits', async() => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 5);

    const result = plugin.commitAsync();

    hot.destroy();
    hot = null;

    await expect(result).resolves.toBe(false);
  });

  it('resolves false at once while the plugin is disabled', async() => {
    const plugin = createGrid();

    hot.updateSettings({ pendingChanges: false });
    // A change waiting for its validator would otherwise make the call wait for good.
    hot.setDataAtCell(0, 0, 5);

    await expect(plugin.commitAsync()).resolves.toBe(false);
  });

  it('saves the open editor, waits for its validator, then commits it', async() => {
    const plugin = createGrid();

    hot.selectCell(0, 0);

    const editor = hot.getActiveEditor();

    editor.beginEditing();
    editor.setValue('5');

    const result = plugin.commitAsync();

    // The save started: core keeps a validated editor open in its waiting state until the validator answers.
    expect(editor.isWaiting()).toBe(true);

    await answerAll();

    await expect(result).resolves.toBe(true);
    expect(editor.isOpened()).toBe(false);
    expect(data[0][0]).toBe('5');
  });

  it('resolves false when the validator refused the editor value and reopened the editor', async() => {
    const plugin = createGrid({ allowInvalid: false });

    hot.setDataAtCell(1, 1, 'y');
    hot.selectCell(0, 0);

    const editor = hot.getActiveEditor();

    editor.beginEditing();
    editor.setValue('bad');

    const result = plugin.commitAsync();

    await answerAll(false);

    await expect(result).resolves.toBe(false);
    expect(editor.isOpened()).toBe(true);
    expect(data[1][1]).toBe('b');
  });

  describe('a listener that throws', () => {
    let consoleError;

    beforeEach(() => {
      consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
      consoleError.mockRestore();
    });

    it('rejects the promise of a waiting call with the error, and reports it', async() => {
      const failure = new Error('afterCommitChanges failed');
      const plugin = createGrid({
        afterCommitChanges: () => {
          throw failure;
        },
      });

      hot.setDataAtCell(0, 0, 5);

      // The handler goes on before the answer: the rejection happens inside it.
      const rejected = expect(plugin.commitAsync()).rejects.toBe(failure);

      await answerAll();
      await rejected;

      expect(consoleError).toHaveBeenCalledWith(expect.any(String), failure);
    });

    it('lets core run the validator-answer callbacks queued after the commit', async() => {
      const queuedLater = jest.fn();
      const plugin = createGrid({
        afterCommitChanges: () => {
          throw new Error('afterCommitChanges failed');
        },
      });

      // The same order as the plugin's listener, registered later, so its callback is queued after the commit.
      hot.addHook('postAfterValidate', () => hot._runAfterValidatorAnswer(queuedLater), Number.MAX_SAFE_INTEGER);
      hot.setDataAtCell(0, 0, 5);

      const rejected = expect(plugin.commitAsync()).rejects.toThrow('afterCommitChanges failed');

      await answerAll();
      await rejected;

      expect(queuedLater).toHaveBeenCalledTimes(1);
    });

    it('rejects the promise of a call that commits at once, instead of throwing', async() => {
      const failure = new Error('beforeCommitChanges failed');
      const plugin = createGrid({
        beforeCommitChanges: () => {
          throw failure;
        },
      });

      hot.setDataAtCell(0, 1, 'x');

      let result;

      expect(() => {
        result = plugin.commitAsync();
      }).not.toThrow();
      await expect(result).rejects.toBe(failure);
    });
  });
});
