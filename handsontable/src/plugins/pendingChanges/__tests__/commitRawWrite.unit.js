import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(PendingChanges);

describe('PendingChanges commit writes the stored values as they are', () => {
  const grids = [];
  const track = (grid) => {
    grids.push(grid);

    return grid;
  };
  let container;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    grids.forEach(grid => !grid.isDestroyed && grid.destroy());
    grids.length = 0;
    container.remove();
  });

  it('does not run the column valueSetter a second time', () => {
    const data = [['a']];
    const valueSetter = jest.fn(value => `${value}!`);
    const hot = track(new Handsontable(container, {
      data,
      columns: [{ valueSetter }],
      pendingChanges: true,
      licenseKey: TEST_LICENSE_KEY,
    }));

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
    const plain = track(new Handsontable(container, { ...settings, data: plainData }));

    plain.setDataAtCell(0, 0, 'x');
    plain.destroy();

    // Without the plugin the edit is stored: `setDataAtCell()` does not consult `sourceDataValidator`.
    expect(plainData[0][0]).toBe('x');

    const hot = track(new Handsontable(container, { ...settings, data, pendingChanges: true }));

    hot.setDataAtCell(0, 0, 'x');
    hot.getPlugin('pendingChanges').commit();

    expect(data[0][0]).toBe('x');

    hot.destroy();
  });

  it.each([
    ['setDataAtCell()', hot => hot.setDataAtCell(0, 1, 'y')],
    ['setSourceDataAtCell()', hot => hot.setSourceDataAtCell(0, 1, 'y')],
  ])('runs modifySourceData("set") for a %s edit as often as a grid without the plugin', (name, edit) => {
    const countSetCalls = (pendingChanges) => {
      const data = [['a', 'b']];
      let calls = 0;
      const hot = track(new Handsontable(container, {
        data,
        pendingChanges,
        modifySourceData: (row, column, valueHolder, ioMode) => {
          if (ioMode === 'set') {
            calls += 1;
          }
        },
        licenseKey: TEST_LICENSE_KEY,
      }));

      edit(hot);

      if (pendingChanges) {
        hot.getPlugin('pendingChanges').commit();
      }

      expect(data).toEqual([['a', 'y']]);
      hot.destroy();

      return calls;
    };

    expect(countSetCalls(true)).toBe(countSetCalls(false));
  });

  it('applies a value modifySourceData changes once', () => {
    const data = [['a']];
    const hot = track(new Handsontable(container, {
      data,
      pendingChanges: true,
      modifySourceData: (row, column, valueHolder, ioMode) => {
        if (ioMode === 'set') {
          valueHolder.value = `${valueHolder.value}!`;
        }
      },
      licenseKey: TEST_LICENSE_KEY,
    }));

    hot.setSourceDataAtCell(0, 0, 'x');
    hot.getPlugin('pendingChanges').commit();

    expect(data[0][0]).toBe('x!');

    hot.destroy();
  });

  it('fires afterChange, but not afterSetSourceDataAtCell', () => {
    const afterChange = jest.fn();
    const afterSetSourceDataAtCell = jest.fn();
    const hot = track(new Handsontable(container, {
      data: [['a']],
      pendingChanges: true,
      afterChange,
      afterSetSourceDataAtCell,
      licenseKey: TEST_LICENSE_KEY,
    }));

    hot.setDataAtCell(0, 0, 'x');
    afterChange.mockClear();
    afterSetSourceDataAtCell.mockClear();
    hot.getPlugin('pendingChanges').commit();

    expect(afterChange).toHaveBeenCalledWith([[0, 0, 'a', 'x']], 'pendingChanges.commit');
    expect(afterSetSourceDataAtCell).not.toHaveBeenCalled();

    hot.destroy();
  });
});
