import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges, UndoRedo } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';
import { waitUntil } from '../../../../test/helpers/common';

registerPlugin(PendingChanges);
registerPlugin(UndoRedo);

// Inside a session every action is an undo step of its own. Undoing a pending edit changes the session, never
// the data source; undoing a write that reached the data source changes the data source, never the session.
describe('PendingChanges undo and redo inside a session', () => {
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

  const pendingValues = plugin => plugin.getChanges().cells.map(({ oldValue, newValue }) => [oldValue, newValue]);

  it('undoes a pending edit: the cell is not pending and the data source was never written', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    undoRedo.undo();

    expect(plugin.hasChanges()).toBe(false);
    expect(hot.getDataAtCell(0, 0)).toBe('a');
    expect(data[0][0]).toBe('a');
    expect(afterChange).not.toHaveBeenCalled();

    undoRedo.redo();

    expect(plugin.getChanges().cells).toEqual([
      expect.objectContaining({ physicalRow: 0, prop: 0, oldValue: 'a', newValue: 'x' }),
    ]);
    expect(hot.getDataAtCell(0, 0)).toBe('x');
    expect(data[0][0]).toBe('a');
    expect(afterChange).not.toHaveBeenCalled();
  });

  it('undoes the second edit of a cell back to the first', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    hot.setDataAtCell(0, 0, 'y');
    undoRedo.undo();

    expect(pendingValues(plugin)).toEqual([['a', 'x']]);
  });

  it('undoes typing the committed value back', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    hot.setDataAtCell(0, 0, 'a');

    expect(plugin.hasChanges()).toBe(false);

    undoRedo.undo();

    expect(pendingValues(plugin)).toEqual([['a', 'x']]);

    undoRedo.redo();

    expect(plugin.hasChanges()).toBe(false);
    expect(data[0][0]).toBe('a');
  });

  // The undo wrote the value from before the server push as a pending change over it.
  it('undoes an edit under a later bypass write to the value the server wrote', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    hot.setDataAtCell(0, 0, 's', 'pendingChanges.bypass');
    undoRedo.undo();

    expect(plugin.hasChanges()).toBe(false);
    expect(hot.getDataAtCell(0, 0)).toBe('s');
    expect(data[0][0]).toBe('s');

    undoRedo.redo();

    expect(pendingValues(plugin)).toEqual([['s', 'x']]);
    expect(data[0][0]).toBe('s');
  });

  it('records no undo step for a bypass write', () => {
    createGrid();

    hot.setDataAtCell(0, 0, 's', 'pendingChanges.bypass');

    expect(undoRedo.isUndoAvailable()).toBe(false);
    expect(data[0][0]).toBe('s');
  });

  it('records a bypass write again once the plugin is disabled', () => {
    createGrid();

    hot.updateSettings({ pendingChanges: false });
    hot.setDataAtCell(0, 0, 's', 'pendingChanges.bypass');

    expect(undoRedo.isUndoAvailable()).toBe(true);
  });

  // The undo of a pass-through write became a pending change.
  it('undoes a pass-through write on the data source', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 1, 9, 'ColumnSummary.set');

    expect(data[0][1]).toBe(9);

    afterChange.mockClear();
    undoRedo.undo();

    expect(data[0][1]).toBe('b');
    expect(plugin.hasChanges()).toBe(false);
    expect(afterChange).toHaveBeenCalledWith([[0, 1, 9, 'b']], 'UndoRedo.undo');

    undoRedo.redo();

    expect(data[0][1]).toBe(9);
    expect(plugin.hasChanges()).toBe(false);
  });

  it('rebases a pending value when an undo writes the data source under it', () => {
    const plugin = createGrid({ pendingChanges: { autoStart: false } });

    hot.setDataAtCell(0, 0, 'k');
    plugin.start();
    // A pending value no step records.
    hot._getOperationScope().suppress(() => hot.setDataAtCell(0, 0, 'p'));
    afterChange.mockClear();
    undoRedo.undo();

    expect(data[0][0]).toBe('a');
    expect(hot.getDataAtCell(0, 0)).toBe('p');
    expect(pendingValues(plugin)).toEqual([['a', 'p']]);
    expect(afterChange).toHaveBeenCalledWith([[0, 0, 'k', 'a']], 'UndoRedo.undo');
  });

  it('drops a pending value an undo makes equal to the data source', () => {
    const plugin = createGrid({ pendingChanges: { autoStart: false } });

    hot.setDataAtCell(0, 0, 'k');
    plugin.start();
    hot._getOperationScope().suppress(() => hot.setDataAtCell(0, 0, 'a'));
    undoRedo.undo();

    expect(data[0][0]).toBe('a');
    expect(plugin.hasChanges()).toBe(false);
  });

  it('skips the replay of a pending edit once its session is closed', () => {
    let writes = 0;
    const plugin = createGrid({
      afterCommitChanges() {
        writes += 1;

        if (writes === 1) {
          // A pending edit of the next session, recorded in the commit's step.
          this.setDataAtCell(1, 0, 'next');
        }
      },
    });

    hot.setDataAtCell(0, 0, 'x');
    plugin.commit();
    undoRedo.undo();

    expect(plugin.hasChanges()).toBe(false);

    // Nothing is pending, so turning `autoStart` off closes the session.
    hot.updateSettings({ pendingChanges: { autoStart: false } });

    expect(plugin.isActive()).toBe(false);

    undoRedo.redo();

    // The layer the edit was made in is gone: the value reaches neither a session nor the data source.
    expect(data).toEqual([['x', 'b'], ['c', 'd']]);
    expect(plugin.hasChanges()).toBe(false);
    expect(hot.getDataAtCell(1, 0)).toBe('c');
  });

  it('reads the committed value of a restored cell past the pending layer, for an object row too', () => {
    const plugin = createGrid({ data: [{ id: 'a' }], columns: [{ data: 'id' }] });

    hot.setDataAtCell(0, 0, 'x');
    undoRedo.undo();
    undoRedo.redo();

    expect(plugin.getChanges().cells).toEqual([
      expect.objectContaining({ physicalRow: 0, prop: 'id', oldValue: 'a', newValue: 'x' }),
    ]);
  });

  it('repaints a restored cell under renderMode: onChange', () => {
    createGrid({ renderMode: 'onChange' });

    hot.setDataAtCell(0, 0, 'x');

    const markCellChanged = jest.spyOn(hot, 'markCellChanged');

    undoRedo.undo();

    expect(markCellChanged).toHaveBeenCalledWith(0, 0);

    markCellChanged.mockClear();
    undoRedo.redo();

    expect(markCellChanged).toHaveBeenCalledWith(0, 0);
  });

  it('validates the value an undone edit leaves, so the commit gate reads its answer', async() => {
    const validator = jest.fn((value, callback) => callback(value !== 'bad'));
    const plugin = createGrid({ columns: [{ validator }, {}] });

    hot.setDataAtCell(0, 0, 'good');
    await waitUntil(() => undoRedo.doneActions.length === 1);
    hot.setDataAtCell(0, 0, 'bad');
    await waitUntil(() => undoRedo.doneActions.length === 2);

    expect(plugin.getChanges().cells[0].valid).toBe(false);

    validator.mockClear();
    undoRedo.undo();
    await waitUntil(() => validator.mock.calls.length > 0);

    expect(validator.mock.calls[0][0]).toBe('good');
    expect(plugin.getChanges().cells[0]).toEqual(expect.objectContaining({ newValue: 'good', valid: true }));
  });
});
