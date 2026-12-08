import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(PendingChanges);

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
