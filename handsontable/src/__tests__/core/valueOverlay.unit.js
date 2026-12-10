import Handsontable from 'handsontable/base';
import { registerPlugin, UndoRedo } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../test/helpers/licenseKey';
import { createMapOverlay } from '../../../test/helpers/valueOverlay';
import { waitUntil } from '../../../test/helpers/common';

registerPlugin(UndoRedo);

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
    overlay.set(2, 0, 'Z');
    hot.rowIndexMapper.setIndexesSequence([2, 1, 0]);

    expect(hot.getDataAtCell(0, 0)).toBe('Z');

    hot.destroy();
  });

  it('reads a column for physical rows (the sort gather loop) through the overlay', () => {
    const hot = new Handsontable(container, { data: [['a'], ['b']], licenseKey: TEST_LICENSE_KEY });
    const overlay = createMapOverlay();

    hot._setValueOverlay(overlay);
    overlay.set(1, 0, 'Z');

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

    expect(overlay.entries()).toEqual([[1, 0, 'D']]);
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

    expect(overlay.entries()).toEqual([[0, 'name', 'N']]);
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

    const overlay = createMapOverlay();

    hot._setValueOverlay(overlay);
    hot.setDataAtCell(0, 0, 'X');

    expect(hot.getDataAtCell(0, 0)).toBe('X');

    hot.getPlugin('undoRedo').undo();

    expect(hot.getDataAtCell(0, 0)).toBe('a');
    // The undo wrote the committed value back through the overlay, which dropped the cell.
    expect(overlay.writes).toEqual([[0, 0, 'X', 'a'], [0, 0, 'a', 'a']]);
    expect(overlay.has(0, 0)).toBe(false);

    hot.destroy();
  });

  it('passes the SOURCE value as committed on a second write to a pending cell', () => {
    const data = [['a', 'b']];
    const hot = new Handsontable(container, { data, licenseKey: TEST_LICENSE_KEY });
    const overlay = createMapOverlay();

    hot._setValueOverlay(overlay);
    hot.setDataAtCell(0, 0, 'X');
    hot.setDataAtCell(0, 0, 'Y');
    hot.setSourceDataAtCell(0, 1, 'S');
    hot.setSourceDataAtCell(0, 1, 'T');

    expect(overlay.writes).toEqual([
      [0, 0, 'X', 'a'],
      [0, 0, 'Y', 'a'],
      [0, 1, 'S', 'b'],
      [0, 1, 'T', 'b'],
    ]);
    expect(data).toEqual([['a', 'b']]);

    hot.destroy();
  });

  it('keys a numeric-string column of array data by its index, so undo reaches the pending value', () => {
    const data = [['a', 'b']];
    const hot = new Handsontable(container, { data, undoRedo: true, licenseKey: TEST_LICENSE_KEY });
    const overlay = createMapOverlay();

    hot._setValueOverlay(overlay);
    hot.setSourceDataAtCell(0, '1', 'x');

    expect(overlay.entries()).toEqual([[0, 1, 'x']]);
    expect(hot.getDataAtCell(0, 1)).toBe('x');
    expect(hot.getSourceDataAtCell(0, 1)).toBe('x');

    hot.getPlugin('undoRedo').undo();

    expect(overlay.entries()).toEqual([]);
    expect(hot.getDataAtCell(0, 1)).toBe('b');
    expect(data).toEqual([['a', 'b']]);

    hot.destroy();
  });

  it('keys an accessor column by the accessor function', () => {
    const data = [{ name: 'a' }];
    const accessor = (row, value) => {
      if (value === undefined) {
        return row.name;
      }

      row.name = value;
    };
    const hot = new Handsontable(container, {
      data,
      columns: [{ data: accessor }],
      licenseKey: TEST_LICENSE_KEY,
    });
    const overlay = createMapOverlay();

    hot._setValueOverlay(overlay);
    hot.setDataAtCell(0, 0, 'N');

    expect(overlay.entries()).toEqual([[0, accessor, 'N']]);
    expect(overlay.writes).toEqual([[0, accessor, 'N', 'a']]);
    expect(hot.getDataAtCell(0, 0)).toBe('N');
    expect(hot.getSourceDataAtCell(0, 0)).toBe('N');

    hot.setSourceDataAtCell(0, accessor, 'S');

    expect(overlay.entries()).toEqual([[0, accessor, 'S']]);
    expect(data).toEqual([{ name: 'a' }]);

    hot.destroy();
  });

  it('keys a dotted property with dataDotNotation on by the whole path', () => {
    const data = [{ a: { b: 'x' } }];
    const hot = new Handsontable(container, {
      data,
      columns: [{ data: 'a.b' }],
      licenseKey: TEST_LICENSE_KEY,
    });
    const overlay = createMapOverlay();

    hot._setValueOverlay(overlay);
    hot.setDataAtCell(0, 0, 'N');

    expect(overlay.writes).toEqual([[0, 'a.b', 'N', 'x']]);
    expect(hot.getDataAtCell(0, 0)).toBe('N');
    expect(hot.getSourceDataAtCell(0, 0)).toBe('N');

    hot.setSourceDataAtCell(0, 'a.b', 'S');

    expect(overlay.entries()).toEqual([[0, 'a.b', 'S']]);
    expect(overlay.writes[1]).toEqual([0, 'a.b', 'S', 'x']);
    expect(data).toEqual([{ a: { b: 'x' } }]);

    hot.destroy();
  });

  it('keys a dotted property with dataDotNotation off by the literal key', () => {
    const data = [{ 'a.b': 'x' }];
    const hot = new Handsontable(container, {
      data,
      dataDotNotation: false,
      columns: [{ data: 'a.b' }],
      licenseKey: TEST_LICENSE_KEY,
    });
    const overlay = createMapOverlay();

    hot._setValueOverlay(overlay);
    hot.setDataAtCell(0, 0, 'N');

    expect(overlay.writes).toEqual([[0, 'a.b', 'N', 'x']]);
    expect(hot.getDataAtCell(0, 0)).toBe('N');
    expect(data).toEqual([{ 'a.b': 'x' }]);

    hot.destroy();
  });

  it('keys by the physical index while modifyRowData swaps the row objects', () => {
    const data = [['a'], ['b']];
    const hot = new Handsontable(container, {
      data,
      modifyRowData: physicalRow => data[1 - physicalRow],
      licenseKey: TEST_LICENSE_KEY,
    });
    const overlay = createMapOverlay();

    hot._setValueOverlay(overlay);
    hot.setDataAtCell(0, 0, 'X');

    // The committed value is read from the row object the hook names for physical row 0.
    expect(overlay.writes).toEqual([[0, 0, 'X', 'b']]);
    expect(hot.getDataAtCell(0, 0)).toBe('X');
    expect(hot.getSourceDataAtCell(0, 0)).toBe('X');
    expect(hot.getDataAtCell(1, 0)).toBe('a');
    expect(data).toEqual([['a'], ['b']]);

    hot.destroy();
  });

  it('reads the committed value inside _runWithoutValueOverlay', () => {
    const hot = new Handsontable(container, { data: [['a']], licenseKey: TEST_LICENSE_KEY });

    hot._setValueOverlay(createMapOverlay());
    hot.setDataAtCell(0, 0, 'X');

    expect(hot._runWithoutValueOverlay(() => hot.getDataAtCell(0, 0))).toBe('a');
    expect(hot._runWithoutValueOverlay(() => hot.getSourceDataAtCell(0, 0))).toBe('a');
    expect(hot._runWithoutValueOverlay(() => hot.getSourceData())).toEqual([['a']]);
    expect(hot.getDataAtCell(0, 0)).toBe('X');

    hot.destroy();
  });

  it('does not offer a write the source would not take', () => {
    const data = [{ name: 'a' }];
    const hot = new Handsontable(container, {
      data,
      columns: [{ data: 'name' }],
      licenseKey: TEST_LICENSE_KEY,
    });
    const overlay = createMapOverlay();

    hot._setValueOverlay(overlay);
    hot.setDataAtRowProp(0, '__proto__', 'x');
    hot.setDataAtRowProp(0, 'constructor.prototype', 'x');

    expect(overlay.writes).toEqual([]);
    expect(Object.getPrototypeOf(data[0])).toBe(Object.prototype);

    hot.destroy();
  });

  it('returns pending values from getSourceData()', () => {
    const data = [['a', 'b'], ['c', 'd']];
    const hot = new Handsontable(container, { data, licenseKey: TEST_LICENSE_KEY });

    hot._setValueOverlay(createMapOverlay());
    hot.setDataAtCell(1, 1, 'X');

    expect(hot.getSourceData()).toEqual([['a', 'b'], ['c', 'X']]);
    expect(data).toEqual([['a', 'b'], ['c', 'd']]);

    hot.destroy();
  });

  it('returns the rows of getSourceData() as they are while the overlay reports that it holds no cell', () => {
    // A literal dotted key is what the per-cell path cannot return: with `dataDotNotation` on it reads and
    // writes the key as a path. With nothing held, the rows are cloned as they are with no overlay.
    const data = [{ 'a.b': 1, c: 2 }];
    const hot = new Handsontable(container, { data, licenseKey: TEST_LICENSE_KEY });
    const overlay = createMapOverlay({ reportsEmpty: true });

    hot._setValueOverlay(overlay);

    const rows = hot.getSourceData();

    expect(rows).toEqual([{ 'a.b': 1, c: 2 }]);
    expect(rows[0]).not.toBe(data[0]);

    hot.destroy();
  });

  it('reads through the overlay in getSourceData() once it holds a cell, also when it reports emptiness', () => {
    const hot = new Handsontable(container, { data: [{ c: 2 }], licenseKey: TEST_LICENSE_KEY });
    const overlay = createMapOverlay({ reportsEmpty: true });

    hot._setValueOverlay(overlay);
    hot.setDataAtCell(0, 0, 9);

    expect(hot.getSourceData()).toEqual([{ c: 9 }]);
    expect(hot._getDataAtColumnForRows(0, [0])).toEqual([9]);

    hot.destroy();
  });
});

describe('Core#_runOnCommittedValues', () => {
  let container;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
  });

  it('runs the work and returns its result when no overlay is registered', () => {
    const hot = new Handsontable(container, { data: [['a']], licenseKey: TEST_LICENSE_KEY });

    expect(hot._runOnCommittedValues('sort', () => hot.getDataAtCell(0, 0))).toBe('a');

    hot.destroy();
  });

  it('reads the committed value for a purpose the overlay sends to the committed layer', () => {
    const hot = new Handsontable(container, { data: [['a']], licenseKey: TEST_LICENSE_KEY });
    const overlay = createMapOverlay();

    hot._setValueOverlay(overlay);
    overlay.set(0, 0, 'pending');

    expect(hot._runOnCommittedValues('filter', () => hot.getDataAtCell(0, 0))).toBe('a');
    expect(hot.getDataAtCell(0, 0)).toBe('pending');
    expect(overlay.readsCommitted).toHaveBeenCalledWith('filter');

    hot.destroy();
  });

  it('reads the pending value for a purpose the overlay keeps on the pending layer', () => {
    const hot = new Handsontable(container, { data: [['a']], licenseKey: TEST_LICENSE_KEY });
    const overlay = createMapOverlay({ readsCommitted: purpose => purpose !== 'sort' });

    hot._setValueOverlay(overlay);
    overlay.set(0, 0, 'pending');

    expect(hot._runOnCommittedValues('sort', () => hot.getDataAtCell(0, 0))).toBe('pending');
    expect(hot._runOnCommittedValues('summary', () => hot.getDataAtCell(0, 0))).toBe('a');

    hot.destroy();
  });

  it('asks the overlay once per call, not once per read inside the work', () => {
    const hot = new Handsontable(container, { data: [['a'], ['b'], ['c']], licenseKey: TEST_LICENSE_KEY });
    const overlay = createMapOverlay();

    hot._setValueOverlay(overlay);
    hot._runOnCommittedValues('sort', () => hot.getDataAtCol(0));

    expect(overlay.readsCommitted).toHaveBeenCalledTimes(1);

    hot.destroy();
  });

  it('writes to the source inside the work and fires afterChange', () => {
    const data = [['a']];
    const afterChange = jest.fn();
    const hot = new Handsontable(container, { data, afterChange, licenseKey: TEST_LICENSE_KEY });
    const overlay = createMapOverlay({ holdChanges: true });

    hot._setValueOverlay(overlay);
    afterChange.mockClear();
    hot._runOnCommittedValues('summary', () => hot.setDataAtCell(0, 0, 'total'));

    expect(data[0][0]).toBe('total');
    expect(overlay.writes).toEqual([]);
    expect(afterChange).toHaveBeenCalledTimes(1);

    hot.destroy();
  });

  it('turns the column fast path back on inside the work', () => {
    const hot = new Handsontable(container, { data: [['a'], ['b']], licenseKey: TEST_LICENSE_KEY });
    const overlay = createMapOverlay();

    hot._setValueOverlay(overlay);

    // The fast loops of `DataMap#getAtColumnForRows` and `DataSource#getData` run only while this is `null`.
    expect(hot._runOnCommittedValues('sort', () => hot._getValueOverlay())).toBeNull();
    expect(hot._getValueOverlay()).toBe(overlay);

    hot.destroy();
  });

  it('runs a nested call as plain work, without asking the overlay again', () => {
    const hot = new Handsontable(container, { data: [['a']], licenseKey: TEST_LICENSE_KEY });
    const overlay = createMapOverlay();

    hot._setValueOverlay(overlay);
    overlay.set(0, 0, 'pending');

    const value = hot._runOnCommittedValues('sort', () => hot._runOnCommittedValues('filter', () => {
      return hot.getDataAtCell(0, 0);
    }));

    expect(value).toBe('a');
    expect(overlay.readsCommitted).toHaveBeenCalledTimes(1);
    expect(hot._getValueOverlay()).toBe(overlay);

    hot.destroy();
  });

  it('puts the overlay back when the work throws', () => {
    const hot = new Handsontable(container, { data: [['a']], licenseKey: TEST_LICENSE_KEY });
    const overlay = createMapOverlay();

    hot._setValueOverlay(overlay);

    expect(() => hot._runOnCommittedValues('sort', () => {
      throw new Error('boom');
    })).toThrow('boom');
    expect(hot._getValueOverlay()).toBe(overlay);

    hot.destroy();
  });
});

describe('Core value overlay write source', () => {
  let container;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
  });

  it('offers a setDataAtCell write with its change source', () => {
    const hot = new Handsontable(container, { data: [['a', 'b']], licenseKey: TEST_LICENSE_KEY });
    const overlay = createMapOverlay();

    hot._setValueOverlay(overlay);
    hot.setDataAtCell(0, 1, 'x', 'mySource');
    hot.setDataAtCell([[0, 0, 'y']], 'myBatch');

    expect(overlay.sources).toEqual(['mySource', 'myBatch']);

    hot.destroy();
  });

  it('offers a setSourceDataAtCell write with its change source', () => {
    const hot = new Handsontable(container, { data: [['a', 'b']], licenseKey: TEST_LICENSE_KEY });
    const overlay = createMapOverlay();

    hot._setValueOverlay(overlay);
    hot.setSourceDataAtCell(0, 1, 'x', 'mySource');

    expect(overlay.writes).toEqual([[0, 1, 'x', 'b']]);
    expect(overlay.sources).toEqual(['mySource']);

    hot.destroy();
  });

  it('offers a write that waited for an asynchronous validator with its change source', async() => {
    const answers = [];
    const hot = new Handsontable(container, {
      data: [['a', 'b']],
      columns: [{}, {
        validator(value, callback) {
          answers.push(callback);
        },
      }],
      licenseKey: TEST_LICENSE_KEY,
    });
    const overlay = createMapOverlay();

    hot._setValueOverlay(overlay);
    hot.setDataAtCell(0, 1, 'x', 'mySource');

    expect(overlay.sources).toEqual([]);

    await waitUntil(() => answers.length > 0);
    answers.forEach(answer => answer(true));
    await waitUntil(() => overlay.sources.length > 0);

    expect(overlay.writes).toEqual([[0, 1, 'x', 'b']]);
    expect(overlay.sources).toEqual(['mySource']);

    hot.destroy();
  });
});

describe('Core structure seams of the value overlay', () => {
  let container;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
  });

  function createGrid(settings = {}) {
    return new Handsontable(container, { data: [['a'], ['b'], ['c']], licenseKey: TEST_LICENSE_KEY, ...settings });
  }

  function noopOverlay() {
    return {
      has: () => false,
      get: () => undefined,
      write: () => false,
      holdChanges: () => false,
      readsCommitted: () => false,
    };
  }

  describe('_getRowsKeptInPlace()', () => {
    it('answers null with no overlay', () => {
      const hot = createGrid();

      expect(hot._getRowsKeptInPlace('sort')).toBe(null);
      expect(hot._getRowsKeptInPlace('filter')).toBe(null);

      hot.destroy();
    });

    it('answers null for an overlay that keeps no rows, answers null, or answers an empty set', () => {
      const hot = createGrid();

      hot._setValueOverlay(noopOverlay());
      expect(hot._getRowsKeptInPlace('filter')).toBe(null);

      hot._setValueOverlay({ ...noopOverlay(), rowsKeptInPlace: () => null });
      expect(hot._getRowsKeptInPlace('filter')).toBe(null);

      hot._setValueOverlay({ ...noopOverlay(), rowsKeptInPlace: () => new Set() });
      expect(hot._getRowsKeptInPlace('filter')).toBe(null);

      hot.destroy();
    });

    it('returns the rows the registered overlay keeps, asked with the purpose', () => {
      const hot = createGrid();
      const rowsKeptInPlace = jest.fn(purpose => new Set(purpose === 'sort' ? [2] : [0, 1]));

      hot._setValueOverlay({ ...noopOverlay(), rowsKeptInPlace });

      expect(hot._getRowsKeptInPlace('sort')).toEqual(new Set([2]));
      expect(hot._getRowsKeptInPlace('filter')).toEqual(new Set([0, 1]));
      expect(rowsKeptInPlace.mock.calls).toEqual([['sort'], ['filter']]);

      hot.destroy();
    });

    it('asks the registered overlay also while it is suspended', () => {
      const hot = createGrid();
      const rowsKeptInPlace = jest.fn(() => new Set([2]));

      hot._setValueOverlay({ ...noopOverlay(), rowsKeptInPlace });

      expect(hot._runWithoutValueOverlay(() => {
        // The value reads are suspended, the kept rows are not a value read.
        expect(hot._getValueOverlay()).toBe(null);

        return hot._getRowsKeptInPlace('sort');
      })).toEqual(new Set([2]));
      expect(rowsKeptInPlace).toHaveBeenCalledWith('sort');

      hot.destroy();
    });

    it('answers null again once the overlay is unregistered', () => {
      const hot = createGrid();

      hot._setValueOverlay({ ...noopOverlay(), rowsKeptInPlace: () => new Set([1]) });
      hot._setValueOverlay(null);

      expect(hot._getRowsKeptInPlace('sort')).toBe(null);

      hot.destroy();
    });
  });

  describe('_isTrailingFillerRow()', () => {
    it('answers true for a row minSpareRows appended, false for a data row and a pasted one', () => {
      const hot = createGrid({ data: [['a'], ['b']], minSpareRows: 1 });

      expect(hot._isTrailingFillerRow(2)).toBe(true);
      expect(hot._isTrailingFillerRow(1)).toBe(false);

      hot.populateFromArray(3, 0, [['x']]);

      expect(hot.countSourceRows()).toBe(5);
      expect(hot._isTrailingFillerRow(2)).toBe(false);
      expect(hot._isTrailingFillerRow(3)).toBe(false);
      expect(hot._isTrailingFillerRow(4)).toBe(true);

      hot.destroy();
    });

    it('answers false for every row of a grid with no filler rows', () => {
      const hot = createGrid();

      expect(hot._isTrailingFillerRow(2)).toBe(false);

      hot.alter('insert_row_below', 2, 1);

      expect(hot._isTrailingFillerRow(3)).toBe(false);

      hot.destroy();
    });
  });

  describe('_isTrailingFillerColumn()', () => {
    it('answers true for a column minSpareCols appended, false for a data column and an inserted one', () => {
      const hot = createGrid({ data: [['a', 'b']], minSpareCols: 1 });

      expect(hot._isTrailingFillerColumn(2)).toBe(true);
      expect(hot._isTrailingFillerColumn(1)).toBe(false);

      hot.alter('insert_col_start', 0, 1);

      expect(hot._isTrailingFillerColumn(0)).toBe(false);
      expect(hot._isTrailingFillerColumn(3)).toBe(true);

      hot.destroy();
    });
  });
});
