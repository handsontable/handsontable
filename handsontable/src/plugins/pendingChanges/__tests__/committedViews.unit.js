import Handsontable from 'handsontable/base';
import {
  registerPlugin, PendingChanges, ColumnSorting, MultiColumnSorting, Filters, ColumnSummary,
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
registerPlugin(ColumnSummary);

// While changes are pending, sorting and filters read the committed values, so an edited row keeps its
// place and stays visible. `commit()` filters and sorts again, once, when a committed cell is in a column
// with an applied condition or in a sorted column (`reapplyViewOnCommit`, on by default).
describe('PendingChanges and the views that read committed values', () => {
  let container;
  let hot;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    container.remove();
  });

  describe('sorting', () => {
    let beforeColumnSort;
    let afterColumnSort;
    let data;

    /**
     * Builds a grid sorted ascending by column 0: visual order a (physical 1), b (0), c (2).
     *
     * @param {object} [settings] Extra grid settings.
     */
    function createSortedGrid(settings = {}) {
      beforeColumnSort = jest.fn();
      afterColumnSort = jest.fn();
      data = [['b', 1], ['a', 2], ['c', 3]];
      hot = new Handsontable(container, {
        data,
        columnSorting: { initialConfig: { column: 0, sortOrder: 'asc' } },
        pendingChanges: true,
        beforeColumnSort,
        afterColumnSort,
        licenseKey: TEST_LICENSE_KEY,
        ...settings,
      });
      beforeColumnSort.mockClear();
      afterColumnSort.mockClear();
    }

    it('keeps the order until commit, then sorts once by the new values', () => {
      createSortedGrid();
      hot.setDataAtCell(1, 0, 'z'); // 'b' → 'z'

      expect(hot.getDataAtCol(0)).toEqual(['a', 'z', 'c']);

      expect(hot.getPlugin('pendingChanges').commit()).toBe(true);
      expect(hot.getDataAtCol(0)).toEqual(['a', 'c', 'z']);
      expect(afterColumnSort).toHaveBeenCalledTimes(1);
      expect(hot.getPlugin('columnSorting').getSortConfig()).toEqual([{ column: 0, sortOrder: 'asc' }]);
    });

    it('sorts nothing on discard', () => {
      createSortedGrid();
      hot.setDataAtCell(1, 0, 'z');

      expect(hot.getPlugin('pendingChanges').discard()).toBe(true);
      expect(hot.getDataAtCol(0)).toEqual(['a', 'b', 'c']);
      expect(beforeColumnSort).not.toHaveBeenCalled();
    });

    it('commits when an application vetoes the re-sort', () => {
      createSortedGrid();
      hot.addHook('beforeColumnSort', () => false);
      hot.setDataAtCell(1, 0, 'z');

      expect(hot.getPlugin('pendingChanges').commit()).toBe(true);
      expect(data[0][0]).toBe('z');
      expect(hot.getDataAtCol(0)).toEqual(['a', 'z', 'c']);
      expect(hot.getPlugin('pendingChanges').hasChanges()).toBe(false);
    });

    it('sorts nothing on commit with reapplyViewOnCommit: false', () => {
      createSortedGrid({ pendingChanges: { reapplyViewOnCommit: false } });
      hot.setDataAtCell(1, 0, 'z');

      expect(hot.getPlugin('pendingChanges').commit()).toBe(true);
      expect(data[0][0]).toBe('z');
      expect(hot.getDataAtCol(0)).toEqual(['a', 'z', 'c']);
      expect(beforeColumnSort).not.toHaveBeenCalled();
    });

    it('sorts nothing on commit when no committed cell is in the sorted column', () => {
      createSortedGrid();
      // Changed behind the grid's back, so a sort by column 0 would now move this row to the end.
      data[1][0] = 'zz';
      hot.setDataAtCell(0, 1, 20); // column 1, not sorted

      expect(hot.getPlugin('pendingChanges').commit()).toBe(true);
      expect(data[1][1]).toBe(20);
      expect(hot.getDataAtCol(0)).toEqual(['zz', 'b', 'c']);
      expect(beforeColumnSort).not.toHaveBeenCalled();
    });

    it('compares physical columns when the columns are moved', () => {
      createSortedGrid({ columnSorting: true, manualColumnMove: true });
      // Visual 0 is now physical column 1 (the numbers), visual 1 physical column 0 (the letters).
      hot.getPlugin('manualColumnMove').moveColumn(1, 0);
      hot.render();
      hot.getPlugin('columnSorting').sort({ column: 0, sortOrder: 'desc' }); // by physical column 1
      beforeColumnSort.mockClear();

      // Physical column 0: its physical index is the sorted visual index, and still it is not sorted.
      hot.setDataAtCell(0, 1, 'x');
      hot.getPlugin('pendingChanges').commit();

      expect(beforeColumnSort).not.toHaveBeenCalled();

      hot.setDataAtCell(0, 0, 0); // physical column 1, the sorted one: 3 → 0
      hot.getPlugin('pendingChanges').commit();

      expect(beforeColumnSort).toHaveBeenCalledTimes(1);
      expect(hot.getDataAtCol(0)).toEqual([2, 1, 0]);
    });

    it('sorts nothing on commit once the sorting plugin is disabled', () => {
      createSortedGrid();
      hot.updateSettings({ columnSorting: false });
      hot.setDataAtCell(1, 0, 'z');

      expect(hot.getPlugin('pendingChanges').commit()).toBe(true);
      expect(beforeColumnSort).not.toHaveBeenCalled();
    });

    it('re-applies nothing while a hasExternalDataSource listener answers true', () => {
      createSortedGrid();
      hot.addHook('hasExternalDataSource', () => true);
      hot.setDataAtCell(1, 0, 'z');

      expect(hot.getPlugin('pendingChanges').commit()).toBe(true);
      expect(beforeColumnSort).not.toHaveBeenCalled();
    });
  });

  it('sorts nothing on commit when no column is sorted', () => {
    const beforeColumnSort = jest.fn();

    hot = new Handsontable(container, {
      data: [['b'], ['a']],
      columnSorting: true,
      pendingChanges: true,
      beforeColumnSort,
      licenseKey: TEST_LICENSE_KEY,
    });
    hot.setDataAtCell(0, 0, 'z');
    hot.getPlugin('pendingChanges').commit();

    expect(beforeColumnSort).not.toHaveBeenCalled();
  });

  it('re-applies a multi-column sort on commit when a committed cell is in any sorted column', () => {
    hot = new Handsontable(container, {
      data: [['b', 1], ['a', 2], ['a', 1]],
      multiColumnSorting: {
        initialConfig: [{ column: 0, sortOrder: 'asc' }, { column: 1, sortOrder: 'asc' }],
      },
      pendingChanges: true,
      licenseKey: TEST_LICENSE_KEY,
    });
    hot.setDataAtCell(0, 1, 9); // visual 0 is ['a', 1] (physical 2), in the second sorted column
    hot.getPlugin('pendingChanges').commit();

    expect(hot.getData()).toEqual([['a', 2], ['a', 9], ['b', 1]]);
    expect(hot.getPlugin('multiColumnSorting').getSortConfig()).toEqual([
      { column: 0, sortOrder: 'asc' }, { column: 1, sortOrder: 'asc' },
    ]);
  });

  describe('filters', () => {
    let beforeFilter;
    let afterFilter;

    /**
     * Builds a grid filtered by `eq a` on column 0: physical rows 0 and 2 show.
     *
     * @param {object} [settings] Extra grid settings.
     */
    function createFilteredGrid(settings = {}) {
      beforeFilter = jest.fn();
      afterFilter = jest.fn();
      hot = new Handsontable(container, {
        data: [['a', 1], ['b', 2], ['a', 3]],
        filters: true,
        pendingChanges: true,
        beforeFilter,
        afterFilter,
        licenseKey: TEST_LICENSE_KEY,
        ...settings,
      });

      const filters = hot.getPlugin('filters');

      filters.addCondition(0, 'eq', ['a']);
      filters.filter();
      beforeFilter.mockClear();
      afterFilter.mockClear();
    }

    it('keeps a failing pending row visible until commit, then hides it', () => {
      createFilteredGrid();
      hot.setDataAtCell(0, 0, 'x');

      expect(hot.getDataAtCol(0)).toEqual(['x', 'a']);

      hot.getPlugin('filters').filter();

      expect(hot.getDataAtCol(0)).toEqual(['x', 'a']);

      afterFilter.mockClear();

      expect(hot.getPlugin('pendingChanges').commit()).toBe(true);
      expect(hot.getDataAtCol(0)).toEqual(['a']);
      expect(afterFilter).toHaveBeenCalledTimes(1);
    });

    it('filters nothing on discard', () => {
      createFilteredGrid();
      hot.setDataAtCell(0, 0, 'x');
      hot.getPlugin('pendingChanges').discard();

      expect(hot.getDataAtCol(0)).toEqual(['a', 'a']);
      expect(beforeFilter).not.toHaveBeenCalled();
    });

    it('filters nothing on commit with reapplyViewOnCommit: false', () => {
      createFilteredGrid({ pendingChanges: { reapplyViewOnCommit: false } });
      hot.setDataAtCell(0, 0, 'x');

      expect(hot.getPlugin('pendingChanges').commit()).toBe(true);
      expect(hot.getDataAtCol(0)).toEqual(['x', 'a']);
      expect(beforeFilter).not.toHaveBeenCalled();
    });

    it('filters nothing on commit when the committed column has only a condition not applied yet', () => {
      createFilteredGrid();

      const filters = hot.getPlugin('filters');

      filters.addCondition(1, 'eq', [1]); // not applied
      hot.setDataAtCell(0, 1, 5);

      expect(hot.getPlugin('pendingChanges').commit()).toBe(true);
      expect(beforeFilter).not.toHaveBeenCalled();
      expect(hot.getDataAtCol(1)).toEqual([5, 3]);
      expect(filters.exportConditions().map(({ column }) => column)).toEqual([0, 1]);
    });

    it('applies only the applied conditions, leaving one not applied yet as it is', () => {
      createFilteredGrid();

      const filters = hot.getPlugin('filters');

      filters.addCondition(1, 'eq', [1]); // not applied: applying it would leave only the row holding 1
      hot.setDataAtCell(1, 0, 'x'); // physical 2: 'a' → 'x'

      expect(hot.getPlugin('pendingChanges').commit()).toBe(true);
      expect(beforeFilter).toHaveBeenCalledTimes(1);
      expect(hot.getDataAtCol(1)).toEqual([1]);
      expect(hot.toPhysicalRow(0)).toBe(0);
      expect(filters.exportConditions().map(({ column }) => column)).toEqual([0, 1]);
    });

    it('filters nothing on commit once the Filters plugin is disabled', () => {
      createFilteredGrid();
      hot.updateSettings({ filters: false });
      hot.setDataAtCell(0, 0, 'x');

      expect(hot.getPlugin('pendingChanges').commit()).toBe(true);
      expect(beforeFilter).not.toHaveBeenCalled();
    });

    it('compares physical columns when the columns are moved', () => {
      createFilteredGrid({ manualColumnMove: true });
      // Visual 0 is now physical column 1 (the numbers), visual 1 physical column 0 (the letters).
      hot.getPlugin('manualColumnMove').moveColumn(1, 0);
      hot.render();

      const filters = hot.getPlugin('filters');

      filters.clearConditions();
      filters.addCondition(0, 'gt', [1]); // physical column 1
      filters.filter(); // physical rows 1 and 2 show
      beforeFilter.mockClear();

      // Physical column 0: its visual index is the filtered physical index, and still it is not filtered.
      hot.setDataAtCell(0, 1, 'x');
      hot.getPlugin('pendingChanges').commit();

      expect(beforeFilter).not.toHaveBeenCalled();

      hot.setDataAtCell(0, 0, 0); // physical column 1, the filtered one: 2 → 0
      hot.getPlugin('pendingChanges').commit();

      expect(beforeFilter).toHaveBeenCalledTimes(1);
      expect(hot.getDataAtCol(0)).toEqual([3]);
    });
  });

  it('reports a cell the commit\'s own re-filter hides in afterChange, by the row it had before it was hidden', () => {
    const data = [['t1', 'open'], ['t2', 'open'], ['t3', 'closed']];
    const changes = [];
    let committedSet;

    hot = new Handsontable(container, {
      data,
      filters: true,
      pendingChanges: true,
      licenseKey: TEST_LICENSE_KEY,
      afterChange(tuples, source) {
        if (source === 'pendingChanges.commit') {
          changes.push(...tuples);
        }
      },
      afterCommitChanges(changeSet) {
        committedSet = changeSet;
      },
    });

    const filters = hot.getPlugin('filters');

    filters.addCondition(1, 'eq', ['open']);
    filters.filter();
    hot.setDataAtCell(0, 1, 'closed');
    hot.setDataAtCell(1, 0, 't2x');

    expect(hot.getPlugin('pendingChanges').commit()).toBe(true);
    expect(data).toEqual([['t1', 'closed'], ['t2x', 'open'], ['t3', 'closed']]);
    // `afterChange` fires before the commit filters again, so `t1` still has its visual row there.
    expect(changes).toEqual([[0, 1, 'open', 'closed'], [1, 0, 't2', 't2x']]);
    expect(hot.getData()).toEqual([['t2x', 'open']]);
    expect(committedSet.cells.map(({ physicalRow, prop, newValue }) => [physicalRow, prop, newValue]))
      .toEqual([[0, 1, 'closed'], [1, 0, 't2x']]);
  });

  it('filters nothing on commit when no condition is set', () => {
    const beforeFilter = jest.fn();

    hot = new Handsontable(container, {
      data: [['a']],
      filters: true,
      pendingChanges: true,
      beforeFilter,
      licenseKey: TEST_LICENSE_KEY,
    });
    hot.setDataAtCell(0, 0, 'x');
    hot.getPlugin('pendingChanges').commit();

    expect(beforeFilter).not.toHaveBeenCalled();
  });

  it('filters before it sorts, so a row the commit shows is sorted into place', () => {
    hot = new Handsontable(container, {
      data: [['x'], ['c'], ['a'], ['b']],
      columnSorting: { initialConfig: { column: 0, sortOrder: 'asc' } },
      filters: true,
      pendingChanges: true,
      licenseKey: TEST_LICENSE_KEY,
    });

    const filters = hot.getPlugin('filters');

    filters.addCondition(0, 'neq', ['x']);
    filters.filter();

    expect(hot.getDataAtCol(0)).toEqual(['a', 'b', 'c']);

    // Physical row 0 is filtered out, so it is edited by its physical index. Sorted before the filter
    // shows it, it would keep its unsorted slot, the first one.
    hot.setSourceDataAtCell(0, 0, 'bb');

    expect(hot.getPlugin('pendingChanges').hasChanges()).toBe(true);

    hot.getPlugin('pendingChanges').commit();

    expect(hot.getDataAtCol(0)).toEqual(['a', 'b', 'bb', 'c']);
  });

  it('shows the committed total until commit, then the new one', () => {
    hot = new Handsontable(container, {
      data: [[1], [2], [null]],
      columnSummary: [{ sourceColumn: 0, destinationRow: 2, destinationColumn: 0, type: 'sum', ranges: [[0, 1]] }],
      pendingChanges: true,
      licenseKey: TEST_LICENSE_KEY,
    });
    hot.setDataAtCell(0, 0, 5);

    expect(hot.getDataAtCell(2, 0)).toBe(3);

    hot.getPlugin('pendingChanges').commit();

    expect(hot.getDataAtCell(2, 0)).toBe(7);
    expect(hot.getPlugin('pendingChanges').hasChanges()).toBe(false);
  });
});
