import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges, MergeCells } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(PendingChanges);
registerPlugin(MergeCells);

// A write made under a pass-through change source reaches the data source during a session, and its
// `afterChange` fires right away. ColumnSummary writes its results that way, and `'pendingChanges.bypass'`
// is the source an application uses for a write that must not become a pending change.
describe('PendingChanges pass-through sources', () => {
  let container;
  let hot;
  let data;
  let afterChange;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    data = [['a', 'b']];
    afterChange = jest.fn();
    hot = new Handsontable(container, { data, pendingChanges: true, afterChange, licenseKey: TEST_LICENSE_KEY });
    afterChange.mockClear();
  });

  afterEach(() => {
    hot.destroy();
    container.remove();
  });

  it('writes a setDataAtCell write with the bypass source to the data source', () => {
    hot.setDataAtCell(0, 0, 'x', 'pendingChanges.bypass');

    expect(data[0][0]).toBe('x');
    expect(hot.getPlugin('pendingChanges').hasChanges()).toBe(false);
    expect(afterChange).toHaveBeenCalledWith([[0, 0, 'a', 'x']], 'pendingChanges.bypass');
  });

  it('writes a setSourceDataAtCell write with the bypass source to the data source', () => {
    hot.setSourceDataAtCell(0, 1, 'y', 'pendingChanges.bypass');

    expect(data[0][1]).toBe('y');
    expect(hot.getPlugin('pendingChanges').hasChanges()).toBe(false);
  });

  it('writes an array-form setSourceDataAtCell write with the bypass source in the second argument to the data source', () => {
    hot.setSourceDataAtCell([[0, 0, 'Z']], 'pendingChanges.bypass');

    expect(data[0][0]).toBe('Z');
    expect(hot.getPlugin('pendingChanges').hasChanges()).toBe(false);
  });

  it('writes an array-form setSourceDataAtCell write with the bypass source in the fourth argument to the data source', () => {
    hot.setSourceDataAtCell([[0, 1, 'Y']], undefined, undefined, 'pendingChanges.bypass');

    expect(data[0][1]).toBe('Y');
    expect(hot.getPlugin('pendingChanges').hasChanges()).toBe(false);
  });

  it('keeps a write with any other source pending', () => {
    hot.setDataAtCell(0, 0, 'x', 'myEdit');

    expect(data[0][0]).toBe('a');
    expect(hot.getDataAtCell(0, 0)).toBe('x');
    expect(hot.getPlugin('pendingChanges').hasChanges()).toBe(true);
    expect(afterChange).not.toHaveBeenCalled();
  });

  it('keeps a pending value of another cell while a bypass write lands', () => {
    hot.setDataAtCell(0, 0, 'x');
    hot.setDataAtCell(0, 1, 'y', 'pendingChanges.bypass');

    expect(data[0]).toEqual(['a', 'y']);
    expect(hot.getPlugin('pendingChanges').getChanges().cells).toEqual([
      expect.objectContaining({ physicalRow: 0, prop: 0, newValue: 'x' }),
    ]);
  });
});

describe('PendingChanges with merged cells at init', () => {
  let container;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
  });

  it('leaves the cells MergeCells clears under a merge out of the session', () => {
    const data = [['a'], ['b'], ['c']];
    const afterStartChanges = jest.fn();
    const hot = new Handsontable(container, {
      data,
      mergeCells: [{ row: 0, col: 0, rowspan: 3, colspan: 1 }],
      pendingChanges: true,
      afterStartChanges,
      licenseKey: TEST_LICENSE_KEY,
    });
    const plugin = hot.getPlugin('pendingChanges');

    expect(plugin.getChanges().cells).toEqual([]);
    expect(plugin.hasChanges()).toBe(false);
    expect(afterStartChanges).not.toHaveBeenCalled();
    expect(data).toEqual([['a'], [null], [null]]);

    expect(plugin.discard()).toBe(false);
    expect(data).toEqual([['a'], [null], [null]]);

    hot.destroy();
  });

  it('drops the pending value of a cell a merge made during the session covers', () => {
    const data = [['a', 'b', 'c']];
    const hot = new Handsontable(container, {
      data,
      mergeCells: true,
      pendingChanges: true,
      licenseKey: TEST_LICENSE_KEY,
    });
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(0, 1, 'x');
    hot.setDataAtCell(0, 2, 'y');
    hot.getPlugin('mergeCells').merge(0, 0, 0, 1);

    expect(plugin.getChanges().cells.map(({ prop, newValue }) => [prop, newValue])).toEqual([[2, 'y']]);

    expect(plugin.commit()).toBe(true);
    expect(data).toEqual([['a', null, 'y']]);

    hot.destroy();
  });
});
