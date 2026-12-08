import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(PendingChanges);

describe('PendingChanges commit writes the stored values as they are', () => {
  let container;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
  });

  it('does not run the column valueSetter a second time', () => {
    const data = [['a']];
    const valueSetter = jest.fn(value => `${value}!`);
    const hot = new Handsontable(container, {
      data,
      columns: [{ valueSetter }],
      pendingChanges: true,
      licenseKey: TEST_LICENSE_KEY,
    });

    hot.setDataAtCell(0, 0, 'x');

    expect(hot.getDataAtCell(0, 0)).toBe('x!');

    valueSetter.mockClear();
    hot.getPlugin('pendingChanges').commit();

    expect(valueSetter).not.toHaveBeenCalled();
    expect(data[0][0]).toBe('x!');

    hot.destroy();
  });

  it('does not run the column sourceDataValidator, which an edit through setDataAtCell never runs either', () => {
    const data = [['a']];
    const settings = {
      columns: [{ sourceDataValidator: value => value !== 'x', allowInvalid: false }],
      licenseKey: TEST_LICENSE_KEY,
    };
    const plainData = [['a']];
    const plain = new Handsontable(container, { ...settings, data: plainData });

    plain.setDataAtCell(0, 0, 'x');
    plain.destroy();

    // Without the plugin the edit is stored: `setDataAtCell()` does not consult `sourceDataValidator`.
    expect(plainData[0][0]).toBe('x');

    const hot = new Handsontable(container, { ...settings, data, pendingChanges: true });

    hot.setDataAtCell(0, 0, 'x');
    hot.getPlugin('pendingChanges').commit();

    expect(data[0][0]).toBe('x');

    hot.destroy();
  });

  it('still runs modifySourceData for each written cell', () => {
    const data = [['a', 'b']];
    const modifySourceData = jest.fn();
    const hot = new Handsontable(container, {
      data,
      pendingChanges: true,
      licenseKey: TEST_LICENSE_KEY,
    });

    hot.setDataAtCell(0, 1, 'y');
    hot.addHook('modifySourceData', modifySourceData);
    hot.getPlugin('pendingChanges').commit();

    expect(modifySourceData).toHaveBeenCalledWith(0, 1, expect.anything(), 'set');
    expect(data).toEqual([['a', 'y']]);

    hot.destroy();
  });

  it('fires afterChange, but not afterSetSourceDataAtCell', () => {
    const afterChange = jest.fn();
    const afterSetSourceDataAtCell = jest.fn();
    const hot = new Handsontable(container, {
      data: [['a']],
      pendingChanges: true,
      afterChange,
      afterSetSourceDataAtCell,
      licenseKey: TEST_LICENSE_KEY,
    });

    hot.setDataAtCell(0, 0, 'x');
    afterChange.mockClear();
    afterSetSourceDataAtCell.mockClear();
    hot.getPlugin('pendingChanges').commit();

    expect(afterChange).toHaveBeenCalledWith([[0, 0, 'a', 'x']], 'pendingChanges.commit');
    expect(afterSetSourceDataAtCell).not.toHaveBeenCalled();

    hot.destroy();
  });
});
