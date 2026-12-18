import Handsontable from '../../../index';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

// `afterUpdateChanges` fires after the operation's undo step is recorded, so a listener that writes or
// commits records its own step after the operation's, and a listener that throws leaves the step in place.
describe('PendingChanges afterUpdateChanges and the undo step of its operation', () => {
  let container;
  let hot;
  let data;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    data = [['a1', 'b1'], ['a2', 'b2']];
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    container.remove();
  });

  const createGrid = (afterUpdateChanges) => {
    hot = new Handsontable(container, {
      data,
      pendingChanges: true,
      undoRedo: true,
      afterUpdateChanges,
      licenseKey: TEST_LICENSE_KEY,
    });

    return hot.getPlugin('pendingChanges');
  };
  const undoRedo = () => hot.getPlugin('undoRedo');

  it('records an edit a listener makes after the edit that fired it', () => {
    let replied = false;
    const plugin = createGrid(() => {
      if (!replied) {
        replied = true;
        hot.setDataAtCell(1, 0, 'reply');
      }
    });

    hot.setDataAtCell(0, 0, 'edit');

    expect(hot.getDataAtCell(1, 0)).toBe('reply');

    undoRedo().undo();

    expect(hot.getDataAtCell(1, 0)).toBe('a2');
    expect(hot.getDataAtCell(0, 0)).toBe('edit');

    undoRedo().undo();

    expect(hot.getDataAtCell(0, 0)).toBe('a1');
    expect(plugin.hasChanges()).toBe(false);

    undoRedo().redo();
    undoRedo().redo();

    expect(hot.getDataAtCell(0, 0)).toBe('edit');
    expect(hot.getDataAtCell(1, 0)).toBe('reply');
    expect(data).toEqual([['a1', 'b1'], ['a2', 'b2']]);
  });

  it('records a commit a listener makes as the last step, and undoes it to before the session', () => {
    let committed = false;
    const plugin = createGrid((summary) => {
      if (summary.hasChanges && !committed) {
        committed = true;
        hot.getPlugin('pendingChanges').commit();
      }
    });

    hot.setDataAtCell(0, 0, 'edit');

    expect(data[0][0]).toBe('edit');
    expect(plugin.hasChanges()).toBe(false);

    undoRedo().undo();

    expect(data[0][0]).toBe('a1');
    expect(hot.getDataAtCell(0, 0)).toBe('a1');
    expect(plugin.hasChanges()).toBe(false);
    expect(undoRedo().isUndoAvailable()).toBe(false);

    undoRedo().redo();

    expect(data[0][0]).toBe('edit');
    expect(plugin.hasChanges()).toBe(false);
  });

  it('keeps the step of the operation when a listener throws', () => {
    const plugin = createGrid(() => {
      throw new Error('listener boom');
    });

    expect(() => hot.setDataAtCell(0, 0, 'edit')).toThrow('listener boom');
    expect(plugin.getChanges().cells.map(cell => cell.newValue)).toEqual(['edit']);
    expect(undoRedo().isUndoAvailable()).toBe(true);

    expect(() => undoRedo().undo()).toThrow('listener boom');
    expect(hot.getDataAtCell(0, 0)).toBe('a1');
    expect(plugin.hasChanges()).toBe(false);
  });

  it('fires after the step whichever plugin was enabled first', () => {
    let replied = false;

    createGrid(() => {
      if (!replied) {
        replied = true;
        hot.setDataAtCell(1, 0, 'reply');
      }
    });
    // Turned off and on again, the plugin registers its listeners after UndoRedo's.
    hot.updateSettings({ pendingChanges: false });
    hot.updateSettings({ pendingChanges: true });
    hot.setDataAtCell(0, 0, 'edit');
    undoRedo().undo();

    expect(hot.getDataAtCell(1, 0)).toBe('a2');
    expect(hot.getDataAtCell(0, 0)).toBe('edit');
  });

  it('reports the dropped changes when the plugin is turned off inside batch()', () => {
    const afterUpdateChanges = jest.fn();

    jest.spyOn(console, 'warn').mockImplementation(() => {});
    createGrid(afterUpdateChanges);
    hot.setDataAtCell(0, 0, 'edit');
    afterUpdateChanges.mockClear();

    hot.batch(() => {
      hot.updateSettings({ pendingChanges: false });

      expect(afterUpdateChanges).not.toHaveBeenCalled();
    });

    expect(afterUpdateChanges).toHaveBeenCalledTimes(1);
    expect(afterUpdateChanges.mock.calls[0][0]).toMatchObject({ hasChanges: false, total: 0, cells: 0 });

    console.warn.mockRestore();
  });
});

