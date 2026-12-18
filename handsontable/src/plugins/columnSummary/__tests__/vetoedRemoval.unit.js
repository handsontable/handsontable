import Handsontable from 'handsontable/base';
import { registerPlugin, ColumnSummary } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(ColumnSummary);

describe('ColumnSummary after a vetoed removal', () => {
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

  function createGrid(settings) {
    const element = document.createElement('div');

    container.appendChild(element);

    return track(new Handsontable(element, { licenseKey: TEST_LICENSE_KEY, ...settings }));
  }

  it('keeps the result of a function endpoint when a row removal is vetoed', () => {
    const hot = createGrid({
      data: [[1], [2], [3], [null]],
      columnSummary() {
        return [{ sourceColumn: 0, destinationRow: 3, destinationColumn: 0, type: 'sum', forceNumeric: true }];
      },
      beforeRemoveRow: () => false,
    });

    hot.alter('remove_row', 0, 1);

    expect(hot.getData()).toEqual([[1], [2], [3], [6]]);
  });

  it('keeps the result of a function endpoint when a column removal is vetoed', () => {
    const hot = createGrid({
      data: [[1, 2, null], [3, 4, null]],
      columnSummary() {
        return [{ sourceColumn: 1, destinationRow: 0, destinationColumn: 2, type: 'sum', forceNumeric: true }];
      },
      beforeRemoveCol: () => false,
    });

    hot.alter('remove_col', 0, 1);

    expect(hot.getData()).toEqual([[1, 2, 6], [3, 4, null]]);
  });

  it('a structural change after a vetoed row removal leaves what it leaves with no veto before it', () => {
    const settings = veto => ({
      data: [[1], [2], [3], [null]],
      columnSummary() {
        return [{
          sourceColumn: 0,
          destinationRow: this.hot.countRows() - 1,
          destinationColumn: 0,
          type: 'sum',
          forceNumeric: true,
        }];
      },
      beforeRemoveRow: (index, amount, rows, source) => (veto && source === 'vetoed' ? false : undefined),
    });
    const plain = createGrid(settings(false));
    const vetoed = createGrid(settings(true));

    vetoed.alter('remove_row', 0, 1, 'vetoed');
    [plain, vetoed].forEach(hot => hot.alter('insert_row_above', 0, 1));

    expect(plain.getData()).toEqual([[null], [1], [2], [3], [6]]);
    expect(vetoed.getData()).toEqual(plain.getData());

    [plain, vetoed].forEach(hot => hot.alter('remove_row', 0, 1));

    expect(plain.getData()).toEqual([[1], [2], [3], [6]]);
    expect(vetoed.getData()).toEqual(plain.getData());
  });

  it('still moves a function endpoint on a removal that goes ahead', () => {
    const hot = createGrid({
      data: [[1], [2], [3], [null]],
      columnSummary() {
        return [{
          sourceColumn: 0,
          destinationRow: this.hot.countRows() - 1,
          destinationColumn: 0,
          type: 'sum',
          forceNumeric: true,
        }];
      },
    });

    hot.alter('remove_row', 0, 1);

    expect(hot.getData()).toEqual([[2], [3], [5]]);
  });
});
