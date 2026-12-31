import Handsontable from 'handsontable/base';
import {
  registerPlugin, PendingChanges, ColumnSorting, Filters, UndoRedo,
} from 'handsontable/plugins';
import { registerCellType, CheckboxCellType } from 'handsontable/cellTypes';
import { AutoColumnSize } from 'handsontable/plugins/autoColumnSize';
import { DropdownMenu } from 'handsontable/plugins/dropdownMenu';
import { HiddenRows } from 'handsontable/plugins/hiddenRows';
import { HiddenColumns } from 'handsontable/plugins/hiddenColumns';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerCellType(CheckboxCellType);
registerPlugin(AutoColumnSize);
registerPlugin(DropdownMenu);
registerPlugin(HiddenRows);
registerPlugin(HiddenColumns);
registerPlugin(PendingChanges);
registerPlugin(ColumnSorting);
registerPlugin(Filters);
registerPlugin(UndoRedo);

// What a commit that filters or sorts again does around the rows it moves: the selection follows its
// records, nothing scrolls or takes the focus, a listener's write lands in the next session, and the grid
// renders the written values before `afterChange` and the new view after it.
describe('PendingChanges commit side effects', () => {
  let container;
  let hot;
  let data;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    hot?.destroy();
    hot = null;
    container.remove();
  });

  /**
   * Builds a grid filtered by `eq a` on column 0: physical rows 0, 2, 4 and 5 show, as visual 0 to 3.
   *
   * @param {object} [settings] Extra grid settings.
   */
  function createFilteredGrid(settings = {}) {
    data = [['a', 1], ['b', 2], ['a', 3], ['b', 4], ['a', 5], ['a', 6]];
    hot = new Handsontable(container, {
      data,
      filters: true,
      pendingChanges: true,
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    });

    const filters = hot.getPlugin('filters');

    filters.addCondition(0, 'eq', ['a']);
    filters.filter();
  }

  /**
   * @returns {Array} The selected ranges with physical rows and columns.
   */
  function getPhysicalSelection() {
    return hot.getSelected()?.map(([row, column, endRow, endColumn]) => [
      hot.toPhysicalRow(row), hot.toPhysicalColumn(column), hot.toPhysicalRow(endRow), hot.toPhysicalColumn(endColumn),
    ]);
  }

  describe('the selection', () => {
    it('follows its record through a re-filter, without a scroll or a listen()', () => {
      createFilteredGrid();
      hot.selectCell(2, 1); // physical row 4

      const before = getPhysicalSelection();
      const listen = jest.spyOn(hot, 'listen');
      const scrollViewportTo = jest.spyOn(hot, 'scrollViewportTo');

      hot.setDataAtCell(0, 0, 'x'); // physical 0 fails the condition on commit
      hot.getPlugin('pendingChanges').commit();

      expect(hot.getDataAtCol(0)).toEqual(['a', 'a', 'a']);
      expect(getPhysicalSelection()).toEqual(before);
      expect(hot.getSelected()).toEqual([[1, 1, 1, 1]]);
      expect(listen).not.toHaveBeenCalled();
      expect(scrollViewportTo).not.toHaveBeenCalled();
    });

    it('keeps a range of several cells', () => {
      createFilteredGrid();
      hot.selectCell(1, 0, 3, 1); // physical rows 2 to 5

      hot.setDataAtCell(0, 0, 'x');
      hot.getPlugin('pendingChanges').commit();

      expect(hot.getSelected()).toEqual([[0, 0, 2, 1]]);
      expect(getPhysicalSelection()).toEqual([[2, 0, 5, 1]]);
    });

    it('keeps a whole-column selection spanning every row', () => {
      createFilteredGrid();
      hot.selectColumns(1); // visual rows 0 to 3; the first one hides on commit

      const selectedBefore = hot.getSelected();

      hot.setDataAtCell(0, 0, 'x');
      hot.getPlugin('pendingChanges').commit();

      expect(selectedBefore).toEqual([[0, 1, 3, 1]]);
      expect(hot.getSelected()).toEqual([[0, 1, 2, 1]]);
    });

    it('shrinks a range whose last record hides to its first cell', () => {
      createFilteredGrid();
      hot.selectCell(1, 0, 2, 1); // physical rows 2 and 4

      hot.setDataAtCell(2, 0, 'x'); // physical 4 fails the condition on commit
      hot.getPlugin('pendingChanges').commit();

      expect(getPhysicalSelection()).toEqual([[2, 0, 2, 0]]);
    });

    it('follows its record through a re-sort', () => {
      hot = new Handsontable(container, {
        data: [['b'], ['a'], ['c']],
        columnSorting: { initialConfig: { column: 0, sortOrder: 'asc' } },
        pendingChanges: true,
        licenseKey: TEST_LICENSE_KEY,
      });
      hot.selectCell(1, 0); // physical row 0, 'b'

      const scrollViewportTo = jest.spyOn(hot, 'scrollViewportTo');

      hot.setDataAtCell(0, 0, 'z'); // physical 1: 'a' → 'z', sorted last on commit
      hot.getPlugin('pendingChanges').commit();

      expect(hot.getDataAtCol(0)).toEqual(['b', 'c', 'z']);
      expect(hot.getSelected()).toEqual([[0, 0, 0, 0]]);
      expect(scrollViewportTo).not.toHaveBeenCalled();
    });

    it('is dropped when the re-filter hides the record of the active cell', () => {
      createFilteredGrid();
      hot.selectCell(0, 1); // physical row 0

      hot.setDataAtCell(0, 0, 'x');
      hot.getPlugin('pendingChanges').commit();

      expect(hot.getSelected()).toBeUndefined();
    });

    it('is dropped when the record of the active cell hides, though another layer stays visible', () => {
      createFilteredGrid();
      hot.selectCells([[3, 0, 3, 0], [0, 1, 0, 1]]); // the active layer is the last one, physical row 0

      hot.setDataAtCell(0, 0, 'x');
      hot.getPlugin('pendingChanges').commit();

      expect(hot.getSelected()).toBeUndefined();
    });

    it('is left alone by a commit that neither filters nor sorts again', () => {
      createFilteredGrid();
      hot.selectCell(2, 1);

      const selectCells = jest.spyOn(hot, 'selectCells');

      hot.setDataAtCell(0, 1, 100); // column 1 has no condition
      hot.getPlugin('pendingChanges').commit();

      expect(selectCells).not.toHaveBeenCalled();
      expect(hot.getSelected()).toEqual([[2, 1, 2, 1]]);
    });

    it('leaves the focus on an input outside the grid that commits from its handler', () => {
      createFilteredGrid();

      const input = document.createElement('input');

      document.body.appendChild(input);
      hot.selectCell(2, 1);
      hot.setDataAtCell(0, 0, 'x');
      input.addEventListener('click', () => hot.getPlugin('pendingChanges').commit());
      input.focus();
      hot.unlisten();
      input.click();

      expect(hot.getDataAtCol(0)).toEqual(['a', 'a', 'a']);
      expect(document.activeElement).toBe(input);
      expect(hot.isListening()).toBe(false);

      input.remove();
    });
  });

  it('keeps a write a re-filter listener makes as a pending change of the next session', () => {
    createFilteredGrid();

    let wrote = false;

    hot.addHook('afterFilter', () => {
      if (!wrote) {
        wrote = true;
        hot.setDataAtCell(0, 1, 100);
      }
    });
    hot.setDataAtCell(0, 0, 'x');
    hot.getPlugin('pendingChanges').commit();

    expect(wrote).toBe(true);
    expect(data[2][1]).toBe(3); // visual 0 after the re-filter is physical 2
    expect(hot.getPlugin('pendingChanges').getChanges().cells).toEqual([
      expect.objectContaining({ physicalRow: 2, prop: 1, oldValue: 3, newValue: 100 }),
    ]);
  });

  it('renders twice for a commit that filters and sorts again: the written values, then the new view', () => {
    createFilteredGrid({ columnSorting: { initialConfig: { column: 1, sortOrder: 'desc' } } });

    const calls = [];

    hot.addHook('afterRender', () => calls.push('afterRender'));
    hot.addHook('afterChange', (changes, source) => source === 'pendingChanges.commit' && calls.push('afterChange'));
    hot.addHook('afterFilter', () => calls.push('afterFilter'));
    hot.addHook('afterColumnSort', () => calls.push('afterColumnSort'));
    hot.addHook('afterCommitChanges', () => calls.push('afterCommitChanges'));
    hot.setDataAtCell(0, 0, 'x');
    hot.setDataAtCell(1, 1, 0);
    calls.length = 0;
    hot.getPlugin('pendingChanges').commit();

    // `afterChange` fires on a rendered grid, before the rows move, so it names every written row.
    expect(calls).toEqual([
      'afterRender', 'afterChange', 'afterFilter', 'afterColumnSort', 'afterRender', 'afterCommitChanges',
    ]);
  });

  it('renders once for a commit that has nothing to filter or sort again', () => {
    createFilteredGrid({ pendingChanges: { reapplyViewOnCommit: false } });

    const afterRender = jest.fn();

    hot.addHook('afterRender', afterRender);
    hot.setDataAtCell(0, 0, 'x');
    afterRender.mockClear();
    hot.getPlugin('pendingChanges').commit();

    expect(afterRender).toHaveBeenCalledTimes(1);
  });

  it('filters and sorts again when an afterChange listener throws, and rethrows', () => {
    createFilteredGrid({ columnSorting: { initialConfig: { column: 1, sortOrder: 'desc' } } });

    const afterFilter = jest.fn();

    hot.addHook('afterFilter', afterFilter);
    hot.addHook('afterChange', (changes, source) => {
      if (source === 'pendingChanges.commit') {
        throw new Error('listener failed');
      }
    });
    hot.setDataAtCell(0, 0, 'x');

    expect(() => hot.getPlugin('pendingChanges').commit()).toThrow('listener failed');
    expect(afterFilter).toHaveBeenCalledTimes(1);
    expect(hot.isRenderSuspended()).toBe(false);
    expect(hot.getPlugin('pendingChanges').hasChanges()).toBe(false);
  });

  it('sorts a row the re-filter shows into place, though no committed cell is in the sorted column', () => {
    data = [['x', 3], ['a', 1], ['a', 2], ['a', 4]];
    hot = new Handsontable(container, {
      data,
      columnSorting: true,
      filters: true,
      pendingChanges: true,
      licenseKey: TEST_LICENSE_KEY,
    });

    hot.setDataAtCell(0, 0, 'a'); // physical 0 (B = 3): 'x' → 'a', pending

    const filters = hot.getPlugin('filters');

    // Applied during the session: the committed 'x' fails, so physical 0 is hidden.
    filters.addCondition(0, 'eq', ['a']);
    filters.filter();
    // Sorted while physical 0 is hidden, so it keeps its unsorted slot, the first one.
    hot.getPlugin('columnSorting').sort({ column: 1, sortOrder: 'asc' });

    expect(hot.getDataAtCol(1)).toEqual([1, 2, 4]);

    hot.getPlugin('pendingChanges').commit();

    expect(hot.getDataAtCol(1)).toEqual([1, 2, 3, 4]);
  });

  it('keeps a condition added and not applied yet when the commit is undone', () => {
    createFilteredGrid({ undoRedo: true });

    const filters = hot.getPlugin('filters');

    filters.addCondition(1, 'gt', [1]); // not applied
    hot.setDataAtCell(0, 0, 'x');
    hot.getPlugin('pendingChanges').commit();
    hot.getPlugin('undoRedo').undo();

    expect(filters.exportConditions().map(({ column }) => column)).toEqual([0, 1]);
  });

  it('commits when a beforeFilter listener vetoes the re-filter, and keeps a condition not applied yet', () => {
    createFilteredGrid();

    const filters = hot.getPlugin('filters');

    filters.addCondition(1, 'gt', [1]); // not applied
    hot.addHook('beforeFilter', () => false);
    hot.setDataAtCell(0, 0, 'x');

    expect(hot.getPlugin('pendingChanges').commit()).toBe(true);
    expect(data[0][0]).toBe('x');
    expect(hot.getDataAtCol(0)).toEqual(['x', 'a', 'a', 'a']);
    expect(filters.exportConditions().map(({ column }) => column)).toEqual([0, 1]);
    expect(filters._getAppliedConditionColumns()).toEqual([0]);
  });

  it('sorts again when a committed cell is in a hidden sorted column', () => {
    hot = new Handsontable(container, {
      data: [['b', 1], ['a', 2], ['c', 3]],
      columnSorting: { initialConfig: { column: 0, sortOrder: 'asc' } },
      hiddenColumns: { columns: [0] },
      pendingChanges: true,
      licenseKey: TEST_LICENSE_KEY,
    });
    hot.setDataAtCell(0, 0, 'z'); // physical 1, in the hidden column
    hot.getPlugin('pendingChanges').commit();

    expect(hot.getDataAtCol(1)).toEqual([1, 3, 2]);
  });

  it('sorts again when a committed cell is in a column read through an accessor function', () => {
    const name = (row, value) => {
      if (value === undefined) {
        return row.name;
      }

      row.name = value;
    };

    hot = new Handsontable(container, {
      data: [{ name: 'b', id: 1 }, { name: 'a', id: 2 }, { name: 'c', id: 3 }],
      columns: [{ data: name }, { data: 'id' }],
      columnSorting: { initialConfig: { column: 0, sortOrder: 'asc' } },
      pendingChanges: true,
      licenseKey: TEST_LICENSE_KEY,
    });
    hot.setDataAtCell(0, 0, 'z'); // id 2
    hot.getPlugin('pendingChanges').commit();

    expect(hot.getDataAtCol(1)).toEqual([1, 3, 2]);
  });
});
