import Handsontable from 'handsontable/base';
import { registerPlugin, UndoRedo } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../test/helpers/licenseKey';

registerPlugin(UndoRedo);

/**
 * Creates a cell value overlay backed by a `Map`, keyed by `physicalRow|prop`.
 *
 * @param {object} [options] The options.
 * @param {boolean} [options.holdChanges=false] Whether the overlay holds `afterChange` back.
 * @returns {object}
 */
function createMapOverlay({ holdChanges = false } = {}) {
  const values = new Map();
  const key = (physicalRow, prop) => `${physicalRow}|${String(prop)}`;
  const held = [];

  return {
    values,
    held,
    has: (physicalRow, prop) => values.has(key(physicalRow, prop)),
    get: (physicalRow, prop) => values.get(key(physicalRow, prop)),
    write(physicalRow, prop, value) {
      values.set(key(physicalRow, prop), value);

      return true;
    },
    holdChanges(changes, source) {
      if (holdChanges) {
        held.push([changes, source]);
      }

      return holdChanges;
    },
  };
}

describe('Core value overlay', () => {
  let container;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
  });

  it('sends setDataAtCell writes to the overlay and leaves the source untouched', () => {
    const data = [['a', 'b'], ['c', 'd']];
    const hot = new Handsontable(container, { data, licenseKey: TEST_LICENSE_KEY });
    const overlay = createMapOverlay();

    hot._setValueOverlay(overlay);
    hot.setDataAtCell(1, 0, 'X');

    expect(data[1][0]).toBe('c');
    expect(hot.getDataAtCell(1, 0)).toBe('X');
    expect(hot.getSourceDataAtCell(1, 0)).toBe('X');

    hot.destroy();
  });

  it('reads through the overlay by PHYSICAL row', () => {
    const data = [['a'], ['b'], ['c']];
    const hot = new Handsontable(container, { data, licenseKey: TEST_LICENSE_KEY });
    const overlay = createMapOverlay();

    hot._setValueOverlay(overlay);
    overlay.values.set('2|0', 'Z');
    hot.rowIndexMapper.setIndexesSequence([2, 1, 0]);

    expect(hot.getDataAtCell(0, 0)).toBe('Z');

    hot.destroy();
  });

  it('reads a column for physical rows (the sort gather loop) through the overlay', () => {
    const hot = new Handsontable(container, { data: [['a'], ['b']], licenseKey: TEST_LICENSE_KEY });
    const overlay = createMapOverlay();

    hot._setValueOverlay(overlay);
    overlay.values.set('1|0', 'Z');

    expect(hot._getDataAtColumnForRows(0, [0, 1])).toEqual(['a', 'Z']);

    hot.destroy();
  });

  it('writes to the source while the overlay is suspended', () => {
    const data = [['a']];
    const hot = new Handsontable(container, { data, licenseKey: TEST_LICENSE_KEY });

    hot._setValueOverlay(createMapOverlay());
    hot._runWithoutValueOverlay(() => hot.setDataAtCell(0, 0, 'direct'));

    expect(data[0][0]).toBe('direct');

    hot.destroy();
  });

  it('skips afterChange when the overlay holds it back', () => {
    const afterChange = jest.fn();
    const hot = new Handsontable(container, {
      data: [['a']],
      afterChange,
      licenseKey: TEST_LICENSE_KEY,
    });
    const overlay = createMapOverlay({ holdChanges: true });

    afterChange.mockClear();
    hot._setValueOverlay(overlay);
    hot.setDataAtCell(0, 0, 'X', 'edit');

    expect(afterChange).not.toHaveBeenCalled();
    expect(overlay.held).toEqual([[[[0, 0, 'a', 'X']], 'edit']]);

    hot.destroy();
  });

  it('fires afterChange when the overlay does not hold it back', () => {
    const afterChange = jest.fn();
    const hot = new Handsontable(container, {
      data: [['a']],
      afterChange,
      licenseKey: TEST_LICENSE_KEY,
    });

    afterChange.mockClear();
    hot._setValueOverlay(createMapOverlay());
    hot.setDataAtCell(0, 0, 'X', 'edit');

    expect(afterChange).toHaveBeenCalledWith([[0, 0, 'a', 'X']], 'edit');

    hot.destroy();
  });

  it('behaves as before once the overlay is removed', () => {
    const data = [['a']];
    const hot = new Handsontable(container, { data, licenseKey: TEST_LICENSE_KEY });

    hot._setValueOverlay(createMapOverlay());
    hot._setValueOverlay(null);
    hot.setDataAtCell(0, 0, 'X');

    expect(data[0][0]).toBe('X');

    hot.destroy();
  });

  it('sends setSourceDataAtCell writes to the overlay under the same key as setDataAtCell', () => {
    const data = [['a', 'b'], ['c', 'd']];
    const hot = new Handsontable(container, { data, licenseKey: TEST_LICENSE_KEY });
    const overlay = createMapOverlay();

    hot._setValueOverlay(overlay);
    hot.setSourceDataAtCell(1, 0, 'S');

    expect(data[1][0]).toBe('c');
    expect(hot.getSourceDataAtCell(1, 0)).toBe('S');
    expect(hot.getDataAtCell(1, 0)).toBe('S');

    hot.setDataAtCell(1, 0, 'D');

    expect(overlay.values.size).toBe(1);
    expect(overlay.values.get('1|0')).toBe('D');
    expect(data[1][0]).toBe('c');

    hot.destroy();
  });

  it('keys object data by the column property', () => {
    const data = [{ name: 'a' }];
    const hot = new Handsontable(container, {
      data,
      columns: [{ data: 'name' }],
      licenseKey: TEST_LICENSE_KEY,
    });
    const overlay = createMapOverlay();

    hot._setValueOverlay(overlay);
    hot.setDataAtCell(0, 0, 'N');

    expect([...overlay.values.keys()]).toEqual(['0|name']);
    expect(data[0].name).toBe('a');
    expect(hot.getDataAtCell(0, 0)).toBe('N');
    expect(hot.getSourceDataAtCell(0, 0)).toBe('N');

    hot.destroy();
  });

  it('undoes an overlay write through the overlay', () => {
    const data = [['a']];
    const hot = new Handsontable(container, {
      data,
      undoRedo: true,
      licenseKey: TEST_LICENSE_KEY,
    });

    hot._setValueOverlay(createMapOverlay());
    hot.setDataAtCell(0, 0, 'X');

    expect(hot.getDataAtCell(0, 0)).toBe('X');

    hot.getPlugin('undoRedo').undo();

    expect(hot.getDataAtCell(0, 0)).toBe('a');
    expect(data[0][0]).toBe('a');

    hot.destroy();
  });
});
