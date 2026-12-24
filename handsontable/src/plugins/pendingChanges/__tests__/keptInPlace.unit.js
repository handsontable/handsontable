import Handsontable from 'handsontable/base';
import {
  registerPlugin, PendingChanges, ColumnSorting, MultiColumnSorting, Filters,
} from 'handsontable/plugins';
import { registerCellType, CheckboxCellType } from 'handsontable/cellTypes';
import { AutoColumnSize } from 'handsontable/plugins/autoColumnSize';
import { DropdownMenu } from 'handsontable/plugins/dropdownMenu';
import { HiddenRows } from 'handsontable/plugins/hiddenRows';
import { ManualColumnMove } from 'handsontable/plugins/manualColumnMove';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerCellType(CheckboxCellType);
registerPlugin(AutoColumnSize);
registerPlugin(DropdownMenu);
registerPlugin(HiddenRows);
registerPlugin(ManualColumnMove);
registerPlugin(PendingChanges);
registerPlugin(ColumnSorting);
registerPlugin(MultiColumnSorting);
registerPlugin(Filters);

describe('PendingChanges inserted rows in a sort and a filter', () => {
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

  function createGrid(settings = {}) {
    return track(new Handsontable(container, {
      pendingChanges: true,
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    }));
  }

  it('a sort applied during the session leaves an inserted row where it is', () => {
    const hot = createGrid({ data: [[3], [1], [2]], columnSorting: true });

    hot.alter('insert_row_above', 1, 1);
    hot.setDataAtCell(1, 0, 0);
    hot.getPlugin('columnSorting').sort({ column: 0, sortOrder: 'asc' });

    expect(hot.getDataAtCol(0)).toEqual([1, 0, 2, 3]);

    hot.getPlugin('columnSorting').sort({ column: 0, sortOrder: 'desc' });

    expect(hot.getDataAtCol(0)).toEqual([3, 0, 2, 1]);
  });

  it('an empty inserted row is not sorted to the end', () => {
    const hot = createGrid({ data: [[3], [1], [2]], columnSorting: true });

    hot.alter('insert_row_above', 0, 1);
    hot.getPlugin('columnSorting').sort({ column: 0, sortOrder: 'asc' });

    expect(hot.getDataAtCol(0)).toEqual([null, 1, 2, 3]);
  });

  it('clearing the sort leaves an inserted row where it is', () => {
    const hot = createGrid({ data: [[3], [1], [2]], columnSorting: true });
    const columnSorting = hot.getPlugin('columnSorting');

    columnSorting.sort({ column: 0, sortOrder: 'asc' });
    // Between 1 and 2 on screen.
    hot.alter('insert_row_above', 1, 1);

    expect(hot.getDataAtCol(0)).toEqual([1, null, 2, 3]);

    columnSorting.clearSort();

    expect(hot.getDataAtCol(0)).toEqual([3, null, 1, 2]);
  });

  it('a multi-column sort does the same', () => {
    const hot = createGrid({ data: [[3, 'a'], [1, 'b']], multiColumnSorting: true });

    hot.alter('insert_row_above', 0, 1);
    hot.getPlugin('multiColumnSorting').sort([{ column: 0, sortOrder: 'asc' }]);

    expect(hot.getDataAtCol(0)).toEqual([null, 1, 3]);
  });

  it('a filter applied during the session never hides an inserted row', () => {
    const hot = createGrid({ data: [['a'], ['b']], filters: true });
    const filters = hot.getPlugin('filters');

    hot.alter('insert_row_above', 0, 1);
    filters.addCondition(0, 'eq', ['b']);
    filters.filter();

    expect(hot.countRows()).toBe(2);
    expect(hot.getDataAtCol(0)).toEqual([null, 'b']);
  });

  it('a row inserted and then marked is kept in place too', () => {
    const hot = createGrid({ data: [[3], [1]], columnSorting: true });

    hot.alter('insert_row_above', 0, 1);
    hot.alter('remove_row', 0, 1);
    hot.getPlugin('columnSorting').sort({ column: 0, sortOrder: 'asc' });

    expect(hot.getDataAtCol(0)).toEqual([null, 1, 3]);
  });

  it('a marked row sorts and filters by its committed value', () => {
    const hot = createGrid({ data: [[3], [1]], columnSorting: true, filters: true });
    const filters = hot.getPlugin('filters');

    hot.alter('remove_row', 0, 1);
    hot.getPlugin('columnSorting').sort({ column: 0, sortOrder: 'asc' });

    expect(hot.getDataAtCol(0)).toEqual([1, 3]);

    filters.addCondition(0, 'eq', [1]);
    filters.filter();

    expect(hot.getDataAtCol(0)).toEqual([1]);
  });

  it('nothing is kept with no session', () => {
    const hot = createGrid({ data: [[3], [1]], columnSorting: true, pendingChanges: { autoStart: false } });

    hot.alter('insert_row_above', 0, 1);
    hot.getPlugin('columnSorting').sort({ column: 0, sortOrder: 'asc' });

    expect(hot.getDataAtCol(0)).toEqual([1, 3, null]);
  });

  it('nothing is kept after a commit', () => {
    const hot = createGrid({ data: [[3], [1]], columnSorting: true });

    hot.alter('insert_row_above', 0, 1);
    hot.setDataAtCell(0, 0, 2);
    hot.getPlugin('pendingChanges').commit();
    hot.getPlugin('columnSorting').sort({ column: 0, sortOrder: 'asc' });

    expect(hot.getDataAtCol(0)).toEqual([1, 2, 3]);
  });

  it('the commit sorts and filters the rows the session kept in place', () => {
    const hot = createGrid({ data: [[3], [1], [2]], columnSorting: true, filters: true });
    const filters = hot.getPlugin('filters');
    const plugin = hot.getPlugin('pendingChanges');

    hot.getPlugin('columnSorting').sort({ column: 0, sortOrder: 'asc' });
    filters.addCondition(0, 'neq', [7]);
    filters.filter();
    hot.alter('insert_row_above', 0, 2);
    hot.setDataAtCell(0, 0, 9);
    hot.setDataAtCell(1, 0, 7);

    expect(hot.getDataAtCol(0)).toEqual([9, 7, 1, 2, 3]);

    plugin.commit();

    expect(hot.getDataAtCol(0)).toEqual([1, 2, 3, 9]);
  });
});
