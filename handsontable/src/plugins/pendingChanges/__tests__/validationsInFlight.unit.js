import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(PendingChanges);

const nextTask = () => new Promise(resolve => setTimeout(resolve, 0));

// Column 0 has a validator that holds its callback until the test answers it, so a change to it stays in
// core's list of change sets waiting for their validators (`_getWaitingChangeSets()`) for as long as the test
// wants. Column 1 has no validator: its change is pending at once.
describe('PendingChanges validations in flight', () => {
  let container;
  let hot;
  let data;
  let held;

  beforeEach(() => {
    held = [];
    container = document.createElement('div');
    document.body.appendChild(container);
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
    });
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    container.remove();
  });

  async function answerAll(valid = true) {
    await nextTask();
    held.splice(0).forEach(({ callback }) => callback(valid));
    await nextTask();
  }

  it('reports a change that waits for its validator', async() => {
    const plugin = hot.getPlugin('pendingChanges');

    expect(plugin.hasPendingValidations()).toBe(false);

    hot.setDataAtCell(0, 0, 5);

    expect(plugin.hasPendingValidations()).toBe(true);

    await answerAll();

    expect(plugin.hasPendingValidations()).toBe(false);
  });

  it('reports nothing in flight from the answer\'s postAfterValidate, with the value already pending', async() => {
    const plugin = hot.getPlugin('pendingChanges');
    const seen = [];

    hot.addHook('postAfterValidate', () => {
      seen.push({ inFlight: plugin.hasPendingValidations(), changes: plugin.getChanges().cells.length });
    });
    hot.setDataAtCell(0, 0, 5);
    await answerAll();

    // The set leaves core's list and is written before the last answer's `postAfterValidate` runs.
    expect(seen).toEqual([{ inFlight: false, changes: 1 }]);
  });

  it('refuses a commit while a change is in flight, and commits it with the rest once it landed', async() => {
    const plugin = hot.getPlugin('pendingChanges');
    const beforeCommitChanges = jest.fn();

    hot.addHook('beforeCommitChanges', beforeCommitChanges);
    hot.setDataAtCell(0, 1, 'x');
    hot.setDataAtCell(0, 0, 5);

    expect(plugin.commit()).toBe(false);
    expect(data[0]).toEqual([1, 'a']);
    expect(plugin.getChanges().cells).toHaveLength(1);
    expect(beforeCommitChanges).not.toHaveBeenCalled();

    await answerAll();

    expect(plugin.commit()).toBe(true);
    expect(data[0]).toEqual([5, 'x']);
  });

  it('refuses a discard while a change is in flight, so the late value cannot come back', async() => {
    const plugin = hot.getPlugin('pendingChanges');
    const beforeDiscardChanges = jest.fn();

    hot.addHook('beforeDiscardChanges', beforeDiscardChanges);
    hot.setDataAtCell(0, 1, 'x');
    hot.setDataAtCell(0, 0, 5);

    expect(plugin.discard()).toBe(false);
    expect(hot.getDataAtCell(0, 1)).toBe('x');
    expect(beforeDiscardChanges).not.toHaveBeenCalled();

    await answerAll();

    expect(plugin.discard()).toBe(true);
    expect(hot.getDataAtRow(0)).toEqual([1, 'a']);
    expect(plugin.hasChanges()).toBe(false);
  });

  it('does not count a pass-through write that waits for its validator', () => {
    hot.setDataAtCell(0, 0, 5, 'pendingChanges.bypass');

    expect(hot._getWaitingChangeSets()).toHaveLength(1);
    expect(hot.getPlugin('pendingChanges').hasPendingValidations()).toBe(false);
  });

  it('counts a pass-through write that waits for its validator on a cell that holds a pending value', async() => {
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(0, 0, 5);
    await answerAll();
    hot.setDataAtCell(0, 0, 7, 'pendingChanges.bypass');

    // Committed now, the user's value would be written first and the server value over it.
    expect(plugin.hasPendingValidations()).toBe(true);
    expect(plugin.commit()).toBe(false);

    // The server value lands and rebases the cell; the pending value is validated again.
    await answerAll();
    await answerAll();

    expect(plugin.hasPendingValidations()).toBe(false);
    expect(plugin.commit()).toBe(true);
    expect(data[0][0]).toBe(5);
  });

  it('ignores the answer of a revalidation a loadData() dropped', async() => {
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(0, 0, 5);
    await answerAll();
    // A server value to a pending cell: the pending value is validated again, and the test holds the answer.
    hot.setSourceDataAtCell(0, 0, 9, 'pendingChanges.bypass');
    await nextTask();

    const [stale] = held.splice(0);

    hot.loadData([[1, 'a'], [2, 'b']]);
    hot.setDataAtCell(0, 0, 6);
    await answerAll();
    hot.setSourceDataAtCell(0, 0, 8, 'pendingChanges.bypass');
    await nextTask();

    expect(plugin.hasPendingValidations()).toBe(true);

    // The answer for the loaded-over data must not count the new revalidation out.
    stale.callback(true);

    expect(plugin.hasPendingValidations()).toBe(true);

    await answerAll();

    expect(plugin.hasPendingValidations()).toBe(false);
  });

  it('does not count validateCells(), which holds no change', async() => {
    hot.validateCells();
    // The validator is called a microtask after `validateCell()`; the test holds its answer.
    await nextTask();

    expect(held.length).toBeGreaterThan(0);
    expect(hot.getPlugin('pendingChanges').hasPendingValidations()).toBe(false);
  });

  it('stops counting a change a loadData() dropped', () => {
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(0, 0, 5);
    hot.loadData([[1, 'a']]);

    expect(plugin.hasPendingValidations()).toBe(false);
  });
});
