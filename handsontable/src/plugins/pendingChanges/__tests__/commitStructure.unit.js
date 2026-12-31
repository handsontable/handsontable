import Handsontable from 'handsontable/base';
import {
  registerPlugin, PendingChanges, Filters, ColumnSorting, UndoRedo,
} from 'handsontable/plugins';
import { registerCellType, NumericCellType, CheckboxCellType } from 'handsontable/cellTypes';
import { AutoColumnSize } from 'handsontable/plugins/autoColumnSize';
import { DropdownMenu } from 'handsontable/plugins/dropdownMenu';
import { ManualColumnMove } from 'handsontable/plugins/manualColumnMove';
import { HiddenRows } from 'handsontable/plugins/hiddenRows';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';
import { waitUntil } from '../../../../test/helpers/common';
import { announce } from '../../../utils/a11yAnnouncer';

jest.mock('../../../utils/a11yAnnouncer', () => ({
  ...jest.requireActual('../../../utils/a11yAnnouncer'),
  announce: jest.fn(),
}));

registerCellType(CheckboxCellType);
registerPlugin(AutoColumnSize);
registerPlugin(DropdownMenu);
registerPlugin(ManualColumnMove);
registerPlugin(HiddenRows);
registerPlugin(PendingChanges);
registerPlugin(Filters);
registerPlugin(ColumnSorting);
registerPlugin(UndoRedo);
registerCellType(NumericCellType);

describe('PendingChanges commit of inserted and removed rows and columns', () => {
  const grids = [];
  let container;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    announce.mockClear();
  });

  afterEach(() => {
    grids.forEach(grid => !grid.isDestroyed && grid.destroy());
    grids.length = 0;
    container.remove();
  });

  function createGrid(settings = {}) {
    const grid = new Handsontable(container, {
      data: [['a', 'b'], ['c', 'd'], ['e', 'f']],
      pendingChanges: true,
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    });

    grids.push(grid);

    return grid;
  }

  it('removes marked rows, keeps inserted ones, writes their cells, and fires the hooks in order', () => {
    const data = [['a'], ['b'], ['c']];
    const calls = [];
    const hot = createGrid({
      data,
      afterRemoveRow: (index, amount, physicalRows, source) => calls.push(['afterRemoveRow', physicalRows, source]),
      afterChange: (changes, source) => calls.push(['afterChange', changes, source]),
      afterCommitChanges: changes => calls.push(['afterCommitChanges', changes]),
    });
    const plugin = hot.getPlugin('pendingChanges');

    hot.alter('insert_row_below', 2, 1);
    hot.setDataAtCell(3, 0, 'new');
    hot.alter('remove_row', 0, 1);
    hot.setDataAtCell(1, 0, 'B');
    calls.length = 0;

    expect(plugin.commit()).toBe(true);

    expect(data).toEqual([['B'], ['c'], ['new']]);
    expect(calls).toEqual([
      ['afterRemoveRow', [0], 'pendingChanges.commit'],
      ['afterChange', [[0, 0, 'b', 'B'], [2, 0, null, 'new']], 'pendingChanges.commit'],
      ['afterCommitChanges', {
        cells: [{ physicalRow: 1, prop: 0, oldValue: 'b', newValue: 'B', valid: true }],
        insertedCells: [{ physicalRow: 3, prop: 0, oldValue: null, newValue: 'new', valid: true }],
        insertedRows: [3],
        removedRows: [0],
        insertedColumns: [],
        removedColumns: [],
        affected: [],
      }],
    ]);
    expect(plugin.hasChanges()).toBe(false);
    expect(plugin.getChanges().insertedRows).toEqual([]);
  });

  it('does not write the edits made to a row before it was marked', () => {
    const data = [['a'], ['b']];
    const afterChange = jest.fn();
    const hot = createGrid({ data, afterChange });

    hot.setDataAtCell(0, 0, 'A');
    hot.alter('remove_row', 0, 1);
    afterChange.mockClear();
    hot.getPlugin('pendingChanges').commit();

    expect(data).toEqual([['b']]);
    expect(afterChange).not.toHaveBeenCalled();
  });

  it('removes a row inserted and marked in the session, reporting it in neither list', () => {
    const data = [['a']];
    const afterCommitChanges = jest.fn();
    const hot = createGrid({ data, afterCommitChanges });
    const plugin = hot.getPlugin('pendingChanges');

    hot.alter('insert_row_above', 0, 1);
    hot.setDataAtCell(0, 0, 'gone');
    hot.alter('remove_row', 0, 1);

    expect(plugin.commit()).toBe(true);
    expect(data).toEqual([['a']]);
    expect(afterCommitChanges.mock.calls[0][0]).toEqual({
      cells: [],
      insertedCells: [],
      insertedRows: [],
      removedRows: [],
      insertedColumns: [],
      removedColumns: [],
      affected: [],
    });
    expect(plugin.hasChanges()).toBe(false);
  });

  it('removes marked rows the user sorted apart, by record', () => {
    const data = [['a'], ['b'], ['c'], ['d']];
    const hot = createGrid({ data });

    hot.rowIndexMapper.setIndexesSequence([3, 0, 2, 1]);
    hot.alter('remove_row', 0, 1);
    hot.alter('remove_row', 3, 1);
    hot.getPlugin('pendingChanges').commit();

    expect(data).toEqual([['a'], ['c']]);
    expect(hot.getData()).toEqual([['a'], ['c']]);
  });

  it('removes two non-adjacent marked columns, and renumbers a cell written beside them', () => {
    const data = [['a', 'b', 'c', 'd']];
    const afterChange = jest.fn();
    const hot = createGrid({ data, afterChange });

    hot.alter('remove_col', 0, 1);
    hot.alter('remove_col', 2, 1);
    hot.setDataAtCell(0, 3, 'D');
    afterChange.mockClear();
    hot.getPlugin('pendingChanges').commit();

    expect(data).toEqual([['b', 'D']]);
    expect(afterChange).toHaveBeenCalledWith([[0, 1, 'd', 'D']], 'pendingChanges.commit');
  });

  it('writes the cells of an inserted column', () => {
    const data = [['a', 'b'], ['c', 'd']];
    const afterCommitChanges = jest.fn();
    const hot = createGrid({ data, afterCommitChanges });

    hot.alter('insert_col_start', 1, 1);
    hot.setDataAtCell(1, 1, 'x');
    hot.getPlugin('pendingChanges').commit();

    expect(data).toEqual([['a', null, 'b'], ['c', 'x', 'd']]);
    expect(afterCommitChanges.mock.calls[0][0].insertedColumns).toEqual([1]);
    expect(afterCommitChanges.mock.calls[0][0].insertedCells)
      .toEqual([{ physicalRow: 1, prop: 1, oldValue: null, newValue: 'x', valid: true }]);
    expect(afterCommitChanges.mock.calls[0][0].cells).toEqual([]);
  });

  it('removes a marked row hidden by removed: hide', () => {
    const data = [['a'], ['b'], ['c']];
    const hot = createGrid({ data, pendingChanges: { removed: 'hide' } });

    hot.alter('remove_row', 1, 1);
    hot.getPlugin('pendingChanges').commit();

    expect(data).toEqual([['a'], ['c']]);
    expect(hot.rowIndexMapper.getNotHiddenIndexes()).toEqual([0, 1]);
  });

  it('keeps the selection on its record across a removal above it', () => {
    const hot = createGrid({ data: [['a'], ['b'], ['c']] });

    hot.alter('remove_row', 0, 1);
    hot.selectCell(2, 0);
    hot.getPlugin('pendingChanges').commit();

    expect(hot.getSelectedLast()).toEqual([1, 0, 1, 0]);
    expect(hot.getDataAtCell(1, 0)).toBe('c');
  });

  it('deselects when the active record was removed', () => {
    const hot = createGrid();

    hot.alter('remove_row', 1, 1);
    hot.selectCell(1, 0);
    hot.getPlugin('pendingChanges').commit();

    expect(hot.getSelected()).toBeUndefined();
  });

  it('leaves the selection alone on a commit that only inserted a row', () => {
    const afterSelection = jest.fn();
    const hot = createGrid({ afterSelection });

    hot.alter('insert_row_above', 0, 1);
    hot.selectCell(2, 1);
    afterSelection.mockClear();
    hot.getPlugin('pendingChanges').commit();

    expect(hot.getSelectedLast()).toEqual([2, 1, 2, 1]);
    expect(afterSelection).not.toHaveBeenCalled();
  });

  it('a marked row a filter trims stays marked in the next session, with a warning', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const data = [['a'], ['b'], ['c']];
    const hot = createGrid({ data, filters: true, pendingChanges: { autoStart: false } });
    const plugin = hot.getPlugin('pendingChanges');
    const filters = hot.getPlugin('filters');

    plugin.start();
    hot.alter('remove_row', 1, 1);
    filters.addCondition(0, 'neq', ['b']);
    filters.filter();
    hot.setDataAtCell(0, 0, 'A');

    expect(plugin.commit()).toBe(true);
    expect(data).toEqual([['A'], ['b'], ['c']]);
    expect(plugin.getChanges().removedRows).toEqual([1]);
    expect(plugin.getChanges().cells).toEqual([]);
    // The session stays open while a mark is left, also with `autoStart: false`.
    expect(plugin.isActive()).toBe(true);
    expect(plugin.hasChanges()).toBe(true);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0].join(' ')).toContain('marked for removal');

    filters.clearConditions();
    filters.filter();

    // Still read-only, and removed by the next commit.
    expect(hot.getCellMeta(1, 0).readOnly).toBe(true);
    expect(plugin.commit()).toBe(true);
    expect(data).toEqual([['A'], ['c']]);
    expect(plugin.isActive()).toBe(false);
    warn.mockRestore();
  });

  it('an application veto at commit keeps the row, still marked', () => {
    const data = [['a'], ['b']];
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const hot = createGrid({ data });
    const plugin = hot.getPlugin('pendingChanges');

    hot.alter('remove_row', 0, 1);
    hot.addHook('beforeRemoveRow', (index, amount, rows, source) => {
      return source === 'pendingChanges.commit' ? false : undefined;
    });

    // Nothing was committed.
    expect(plugin.commit()).toBe(false);
    expect(data).toEqual([['a'], ['b']]);
    expect(plugin.getChanges().removedRows).toEqual([0]);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('a commit whose only removal is vetoed announces nothing, and still ends what beforeCommitChanges began', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const calls = [];
    const hot = createGrid({
      ariaTags: true,
      beforeCommitChanges: () => { calls.push('before'); },
      afterCommitChanges: () => { calls.push('after'); },
      afterChange: (changes, source) => { calls.push(source); },
      beforeRemoveRow: (index, amount, rows, source) => (source === 'pendingChanges.commit' ? false : undefined),
    });
    const plugin = hot.getPlugin('pendingChanges');

    hot.alter('remove_row', 0, 1);
    announce.mockClear();
    calls.length = 0;

    expect(plugin.commit()).toBe(false);
    expect(announce).not.toHaveBeenCalled();
    expect(calls).toEqual(['before', 'after']);
    warn.mockRestore();
  });

  it('counts only the removals that went ahead in the saved announcement', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const hot = createGrid({
      ariaTags: true,
      beforeRemoveRow: (index, amount, rows, source) => {
        return source === 'pendingChanges.commit' && rows.includes(0) ? false : undefined;
      },
    });
    const plugin = hot.getPlugin('pendingChanges');

    hot.alter('remove_row', 0, 1);
    hot.alter('remove_row', 2, 1);
    hot.setDataAtCell(1, 0, 'C');
    announce.mockClear();

    expect(plugin.commit()).toBe(true);
    expect(announce).toHaveBeenCalledWith('2 changes saved', 'polite');
    expect(hot.countRows()).toBe(2);
    warn.mockRestore();
  });

  it('a commit with nothing but a filtered-out mark returns false, fires no hook and announces nothing', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const beforeCommitChanges = jest.fn();
    const afterCommitChanges = jest.fn();
    const hot = createGrid({ filters: true, ariaTags: true, beforeCommitChanges, afterCommitChanges });
    const plugin = hot.getPlugin('pendingChanges');
    const filters = hot.getPlugin('filters');

    hot.alter('remove_row', 1, 1);
    filters.addCondition(0, 'neq', ['c']);
    filters.filter();
    announce.mockClear();

    expect(plugin.commit()).toBe(false);
    expect(plugin.commit()).toBe(false);
    expect(beforeCommitChanges).not.toHaveBeenCalled();
    expect(afterCommitChanges).not.toHaveBeenCalled();
    expect(announce).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(plugin.getChanges().removedRows).toEqual([1]);
    expect(plugin.hasChanges()).toBe(true);
    warn.mockRestore();
  });

  it('does not write an edit of a marked row whose removal the application vetoes at commit', () => {
    const data = [['a'], ['b']];
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const hot = createGrid({ data });

    hot.setDataAtCell(0, 0, 'A');
    hot.alter('remove_row', 0, 1);
    hot.addHook('beforeRemoveRow', (index, amount, rows, source) => {
      return source === 'pendingChanges.commit' ? false : undefined;
    });
    hot.getPlugin('pendingChanges').commit();

    expect(data).toEqual([['a'], ['b']]);
    warn.mockRestore();
  });

  it('keeps the selection on its column across a removed column before it', () => {
    const hot = createGrid({ data: [['a', 'b', 'c']] });

    hot.alter('remove_col', 0, 1);
    hot.selectCell(0, 2);
    hot.getPlugin('pendingChanges').commit();

    expect(hot.getSelectedLast()).toEqual([0, 1, 0, 1]);
    expect(hot.getDataAtCell(0, 1)).toBe('c');
  });

  it('sorts an inserted row into place on commit, whichever column was typed into', () => {
    const hot = createGrid({ data: [[3, 'x'], [1, 'y']], columnSorting: true });

    hot.getPlugin('columnSorting').sort({ column: 0, sortOrder: 'asc' });
    hot.alter('insert_row_above', 0, 1);
    hot.setDataAtCell(0, 1, 'new');

    expect(hot.getDataAtCol(1)).toEqual(['new', 'y', 'x']);

    hot.getPlugin('pendingChanges').commit();

    // The empty value of the sorted column goes last.
    expect(hot.getDataAtCol(1)).toEqual(['y', 'x', 'new']);
  });

  it('filters an inserted row on commit, whichever column was typed into', () => {
    const hot = createGrid({ data: [['a', 'x'], ['b', 'y']], filters: true });
    const filters = hot.getPlugin('filters');

    filters.addCondition(0, 'not_empty', []);
    filters.filter();
    hot.alter('insert_row_above', 0, 1);
    hot.setDataAtCell(0, 1, 'new');

    expect(hot.getDataAtCol(1)).toEqual(['new', 'x', 'y']);

    hot.getPlugin('pendingChanges').commit();

    expect(hot.getDataAtCol(1)).toEqual(['x', 'y']);
  });

  it('re-sorts after a commit that inserted a row', () => {
    const hot = createGrid({ data: [[3], [1], [2]], columnSorting: true });
    const plugin = hot.getPlugin('pendingChanges');

    hot.getPlugin('columnSorting').sort({ column: 0, sortOrder: 'asc' });
    hot.alter('insert_row_above', 0, 1);
    hot.setDataAtCell(0, 0, 9);
    plugin.commit();

    expect(hot.getDataAtCol(0)).toEqual([1, 2, 3, 9]);
  });

  it('filters again after a commit that inserted a row', () => {
    const hot = createGrid({ data: [['a'], ['b']], filters: true });
    const filters = hot.getPlugin('filters');

    filters.addCondition(0, 'neq', ['x']);
    filters.filter();
    hot.alter('insert_row_below', 1, 1);
    hot.setDataAtCell(2, 0, 'x');
    hot.getPlugin('pendingChanges').commit();

    expect(hot.getDataAtCol(0)).toEqual(['a', 'b']);
  });

  it('refuses an invalid value in an inserted row, and commits it with blockCommitOnInvalid off', async() => {
    const data = [[1], [2]];
    const hot = createGrid({ data, columns: [{ type: 'numeric' }], ariaTags: true });
    const plugin = hot.getPlugin('pendingChanges');

    hot.alter('insert_row_below', 1, 1);
    hot.setDataAtCell(2, 0, 'not a number');
    await waitUntil(() => plugin.getChanges().insertedCells.length === 1);

    expect(plugin.getChanges().insertedCells)
      .toEqual([{ physicalRow: 2, prop: 0, oldValue: null, newValue: 'not a number', valid: false }]);

    announce.mockClear();

    expect(plugin.commit()).toBe(false);
    expect(announce).toHaveBeenCalledWith('Changes not saved: 1 cell is invalid', 'polite');
    expect(data).toEqual([[1], [2], [null]]);

    hot.updateSettings({ pendingChanges: { blockCommitOnInvalid: false } });

    expect(plugin.commit()).toBe(true);
    expect(data).toEqual([[1], [2], ['not a number']]);
  });

  it('does not check an invalid value in a row marked for removal', async() => {
    const data = [[1], [2]];
    const hot = createGrid({ data, columns: [{ type: 'numeric' }] });
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(1, 0, 'not a number');
    await waitUntil(() => plugin.getChanges().cells.length === 1);

    expect(plugin.getChanges().cells[0].valid).toBe(false);

    hot.alter('remove_row', 1, 1);

    expect(plugin.commit()).toBe(true);
    expect(data).toEqual([[1]]);
  });

  it('announces cells, rows and columns in the saved count, not the cells of an inserted row', () => {
    const hot = createGrid({ ariaTags: true });

    hot.setDataAtCell(0, 0, 'A');
    hot.alter('insert_row_below', 2, 1);
    hot.setDataAtCell(3, 0, 'new');
    hot.alter('remove_row', 1, 1);
    announce.mockClear();
    hot.getPlugin('pendingChanges').commit();

    expect(announce).toHaveBeenCalledWith('3 changes saved', 'polite');
  });

  it('announces one saved change for one inserted row', () => {
    const hot = createGrid({ ariaTags: true });

    hot.alter('insert_row_below', 2, 1);
    announce.mockClear();
    hot.getPlugin('pendingChanges').commit();

    expect(announce).toHaveBeenCalledWith('1 change saved', 'polite');
  });

  it('renders once', () => {
    const afterRender = jest.fn();
    const hot = createGrid({ afterRender });

    hot.alter('remove_row', 0, 1);
    hot.alter('insert_row_below', 2, 1);
    hot.setDataAtCell(1, 0, 'x');
    afterRender.mockClear();
    hot.getPlugin('pendingChanges').commit();

    expect(afterRender).toHaveBeenCalledTimes(1);
  });

  it('is one undo step', () => {
    const data = [['a'], ['b'], ['c']];
    const hot = createGrid({ data, undo: true });
    const undoRedo = hot.getPlugin('undoRedo');

    hot.alter('remove_row', 0, 1);
    hot.setDataAtCell(1, 0, 'B');
    hot.getPlugin('pendingChanges').commit();

    expect(data).toEqual([['B'], ['c']]);

    undoRedo.undo();

    // One step takes the removal and the write back, in the data source, and nothing is pending.
    expect(undoRedo.isUndoAvailable()).toBe(false);
    expect(hot.getData()).toEqual([['a'], ['b'], ['c']]);
    expect(data).toEqual([['a'], ['b'], ['c']]);
    expect(hot.getPlugin('pendingChanges').hasChanges()).toBe(false);
  });

  describe('a mark a vetoed commit carried, restored and brought back by an undo', () => {
    const setUp = () => {
      const data = [['a'], ['b'], ['c']];
      let vetoes = true;
      const hot = createGrid({
        data,
        undoRedo: true,
        beforeRemoveRow: (index, amount, rows, source) => (
          vetoes && source === 'pendingChanges.commit' ? false : undefined
        ),
      });
      const plugin = hot.getPlugin('pendingChanges');

      hot.alter('remove_row', 1, 1);
      plugin.commit();

      expect(plugin.getChanges().removedRows).toEqual([1]);

      plugin.restoreRows([1]);

      expect(plugin.getChanges().removedRows).toEqual([]);
      expect(plugin.hasChanges()).toBe(false);

      hot.getPlugin('undoRedo').undo();

      expect(plugin.getChanges().removedRows).toEqual([1]);
      expect(plugin.hasChanges()).toBe(true);

      return { hot, plugin, data, allowRemoval: () => { vetoes = false; } };
    };

    it('is dropped by a discard', () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
      const { hot, plugin, data } = setUp();

      expect(plugin.discard()).toBe(true);
      expect(plugin.hasChanges()).toBe(false);
      expect(plugin.getChanges().removedRows).toEqual([]);
      expect(hot.getDataAtCol(0)).toEqual(['a', 'b', 'c']);
      expect(data).toEqual([['a'], ['b'], ['c']]);

      // Nothing comes back: no carried flag survives the discard.
      hot.setDataAtCell(0, 0, 'A');

      expect(plugin.getChanges().removedRows).toEqual([]);
      warn.mockRestore();
    });

    it('is removed by a commit the application lets through', () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
      const { hot, plugin, data, allowRemoval } = setUp();

      allowRemoval();

      expect(plugin.commit()).toBe(true);
      expect(plugin.hasChanges()).toBe(false);
      expect(data).toEqual([['a'], ['c']]);
      expect(hot.getDataAtCol(0)).toEqual(['a', 'c']);
      warn.mockRestore();
    });
  });
});

