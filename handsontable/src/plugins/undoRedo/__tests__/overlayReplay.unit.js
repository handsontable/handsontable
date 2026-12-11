import { registerPlugin, UndoRedo } from 'handsontable/plugins';
import { waitUntil } from '../../../../test/helpers/common';
import { setUpUndoGrid } from './grid';

registerPlugin(UndoRedo);

/**
 * A step recorded over a cell value overlay holds two kinds of cell changes: the ones the overlay took, which
 * never reached the data source, and the ones that did. An undo and a redo put each one back on the layer it
 * was written to. No PendingChanges plugin here: the overlay is a fake, which is the whole seam.
 */
describe('UndoRedo replay over a cell value overlay', () => {
  const { create } = setUpUndoGrid();
  let hot;
  let data;
  let held;
  let restoreCell;
  let afterChange;
  let undoRedo;

  /**
   * Creates the overlay: it takes every write except the ones of the source `past` and of the two replay
   * sources, and holds `afterChange` back for what it took.
   *
   * @param {boolean} [restores=true] Whether the overlay implements `restoreCell()`.
   * @returns {object}
   */
  function createOverlay(restores = true) {
    const declined = new Set(['past', 'UndoRedo.undo', 'UndoRedo.redo']);

    restoreCell = jest.fn((row, prop, isHeld, value) => {
      if (isHeld) {
        held.set(`${row}:${prop}`, value);
      } else {
        held.delete(`${row}:${prop}`);
      }
    });

    return {
      has: (row, prop) => held.has(`${row}:${prop}`),
      get: (row, prop) => held.get(`${row}:${prop}`),
      write(row, prop, value, committed, source) {
        if (declined.has(source)) {
          return false;
        }

        if (value === committed) {
          held.delete(`${row}:${prop}`);
        } else {
          held.set(`${row}:${prop}`, value);
        }

        return true;
      },
      holdChanges: (changes, source) => !declined.has(source),
      readsCommitted: () => true,
      ...(restores ? { restoreCell } : {}),
    };
  }

  /**
   * Creates the grid with the overlay registered and the `afterChange` spy cleared.
   *
   * @param {object} [settings] The grid settings.
   * @param {boolean} [restores=true] Whether the overlay implements `restoreCell()`.
   */
  function createGrid(settings = {}, restores = true) {
    data = [['a', 'b'], ['c', 'd']];
    held = new Map();
    afterChange = jest.fn();
    hot = create({ data, afterChange, ...settings });
    hot._setValueOverlay(createOverlay(restores));
    undoRedo = hot.getPlugin('undoRedo');
    afterChange.mockClear();
  }

  it('undoes a write the overlay took through restoreCell(), not through the data source', () => {
    createGrid();
    hot.setDataAtCell(0, 0, 'x');
    undoRedo.undo();

    expect(restoreCell).toHaveBeenCalledTimes(1);
    expect(restoreCell).toHaveBeenCalledWith(0, 0, false, 'a');
    expect(held.size).toBe(0);
    expect(data[0][0]).toBe('a');
    expect(hot.getDataAtCell(0, 0)).toBe('a');
    expect(afterChange).not.toHaveBeenCalled();
  });

  it('redoes it through restoreCell()', () => {
    createGrid();
    hot.setDataAtCell(0, 0, 'x');
    undoRedo.undo();
    undoRedo.redo();

    expect(restoreCell).toHaveBeenCalledTimes(2);
    expect(restoreCell).toHaveBeenLastCalledWith(0, 0, true, 'x');
    expect(hot.getDataAtCell(0, 0)).toBe('x');
    expect(data[0][0]).toBe('a');
    expect(afterChange).not.toHaveBeenCalled();
  });

  it('undoes the second write of a held cell back to the first', () => {
    createGrid();
    hot.setDataAtCell(0, 0, 'x');
    hot.setDataAtCell(0, 0, 'y');
    undoRedo.undo();

    expect(restoreCell).toHaveBeenLastCalledWith(0, 0, true, 'x');
    expect(hot.getDataAtCell(0, 0)).toBe('x');
  });

  it('undoes a write that took the cell out of the overlay by holding its value again', () => {
    createGrid();
    hot.setDataAtCell(0, 0, 'x');
    hot.setDataAtCell(0, 0, 'a');
    undoRedo.undo();

    expect(restoreCell).toHaveBeenLastCalledWith(0, 0, true, 'x');

    undoRedo.redo();

    expect(restoreCell).toHaveBeenLastCalledWith(0, 0, false, 'a');
    expect(held.size).toBe(0);
  });

  it('hands restoreCell() a copy of an object value, never the recorded one', () => {
    createGrid();

    const value = { id: 1 };

    hot.setDataAtCell(0, 0, value);
    undoRedo.undo();
    undoRedo.redo();

    const restored = restoreCell.mock.calls[1][3];

    expect(restored).toEqual({ id: 1 });

    restored.id = 2;
    undoRedo.undo();
    undoRedo.redo();

    expect(restoreCell.mock.calls[3][3]).toEqual({ id: 1 });
  });

  it('undoes a write the overlay declined on the data source and reports it', () => {
    createGrid();
    hot.setDataAtCell(0, 0, 's', 'past');
    afterChange.mockClear();
    undoRedo.undo();

    expect(data[0][0]).toBe('a');
    expect(restoreCell).not.toHaveBeenCalled();
    expect(afterChange).toHaveBeenCalledTimes(1);
    expect(afterChange).toHaveBeenCalledWith([[0, 0, 's', 'a']], 'UndoRedo.undo');
  });

  it('puts each write of one step back on its own layer and reports the source one only', () => {
    createGrid();
    hot.batch(() => {
      hot.setDataAtCell(0, 0, 'x');
      hot.setDataAtCell(0, 1, 's', 'past');
    });
    afterChange.mockClear();
    undoRedo.undo();

    expect(restoreCell).toHaveBeenCalledTimes(1);
    expect(restoreCell).toHaveBeenCalledWith(0, 0, false, 'a');
    expect(data[0]).toEqual(['a', 'b']);
    expect(afterChange).toHaveBeenCalledTimes(1);
    expect(afterChange).toHaveBeenCalledWith([[0, 1, 's', 'b']], 'UndoRedo.undo');

    afterChange.mockClear();
    undoRedo.redo();

    expect(restoreCell).toHaveBeenLastCalledWith(0, 0, true, 'x');
    expect(data[0]).toEqual(['a', 's']);
    expect(afterChange).toHaveBeenCalledWith([[0, 1, 'b', 's']], 'UndoRedo.redo');
  });

  it('validates a cell an overlay replay changed, with the value the cell shows', async() => {
    const validator = jest.fn((value, callback) => callback(true));

    createGrid({ columns: [{ validator }, {}] });
    hot.setDataAtCell(0, 0, 'x');
    // The edit is written, and its step recorded, once its validator answered.
    await waitUntil(() => undoRedo.isUndoAvailable());

    expect(held.get('0:0')).toBe('x');

    validator.mockClear();
    undoRedo.undo();
    // The validator is called a task after the restore asked for it.
    await waitUntil(() => validator.mock.calls.length > 0);

    expect(validator).toHaveBeenCalledTimes(1);
    expect(validator.mock.calls[0][0]).toBe('a');
  });

  it('skips an overlay entry when no overlay is registered anymore', () => {
    createGrid();
    hot.setDataAtCell(0, 0, 'x');
    hot._setValueOverlay(null);
    afterChange.mockClear();

    expect(() => undoRedo.undo()).not.toThrow();
    expect(data[0][0]).toBe('a');
    expect(afterChange).not.toHaveBeenCalled();

    undoRedo.redo();

    // The layer the write was made in is gone, so the value must not land in the data source.
    expect(data[0][0]).toBe('a');
  });

  it('validates no cell whose overlay entry was skipped, with the overlay gone', async() => {
    const validator = jest.fn((value, callback) => callback(true));

    createGrid({ columns: [{ validator }, { validator }] });
    hot.batch(() => {
      hot.setDataAtCell(0, 0, 'x');
      hot.setDataAtCell(0, 1, 's', 'past');
    });
    await waitUntil(() => undoRedo.isUndoAvailable());
    hot._setValueOverlay(null);
    validator.mockClear();
    undoRedo.undo();
    // The cell the restore did write is validated, which also tells that the validations ran.
    await waitUntil(() => validator.mock.calls.length > 0);
    await new Promise(resolve => setTimeout(resolve, 0));

    expect(validator.mock.calls.map(([value]) => value)).toEqual(['b']);
  });

  it('offers the replay as a write to an overlay that has no restoreCell()', () => {
    createGrid({}, false);
    hot.setDataAtCell(0, 0, 'x');
    undoRedo.undo();

    // This overlay declines the replay sources, so the write reaches the data source, as before.
    expect(restoreCell).not.toHaveBeenCalled();
    expect(afterChange).toHaveBeenCalledWith([[0, 0, 'x', 'a']], 'UndoRedo.undo');
  });
});
