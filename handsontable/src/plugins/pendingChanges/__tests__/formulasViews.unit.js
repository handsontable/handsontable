import {
  registerPlugin, ColumnSorting, MultiColumnSorting, Filters, ColumnSummary,
} from 'handsontable/plugins';
import { registerCellType, CheckboxCellType } from 'handsontable/cellTypes';
import { AutoColumnSize } from 'handsontable/plugins/autoColumnSize';
import { DropdownMenu } from 'handsontable/plugins/dropdownMenu';
import { HiddenRows } from 'handsontable/plugins/hiddenRows';
import { createFormulasGrid } from './formulasGrid';

registerCellType(CheckboxCellType);
registerPlugin(AutoColumnSize);
registerPlugin(DropdownMenu);
registerPlugin(HiddenRows);
registerPlugin(ColumnSorting);
registerPlugin(MultiColumnSorting);
registerPlugin(Filters);
registerPlugin(ColumnSummary);

/**
 * Three records whose second column is ten times the first. The references stay in their own row, so a sort
 * does not change what a formula reads.
 *
 * @returns {Array[]}
 */
const createRows = () => [[1, '=A1*10', 'x'], [2, '=A2*10', 'y'], [3, '=A3*10', 'z']];

// A committed cell also changes every formula that reads it, so a commit re-applies a sort or a filter on a
// formula column the committed cells feed.
describe('PendingChanges with Formulas: the views on commit', () => {
  let grid;

  afterEach(() => {
    grid?.destroy();
    grid = null;
  });

  it('sorts again on commit when a committed cell feeds the sorted formula column', () => {
    grid = createFormulasGrid({
      data: createRows(),
      columnSorting: { initialConfig: { column: 1, sortOrder: 'asc' } },
    });

    grid.hot.setDataAtCell(0, 0, 9);

    // The row keeps its place while the edit is pending.
    expect(grid.hot.getDataAtCol(0)).toEqual([9, 2, 3]);

    grid.pending.commit();

    expect(grid.hot.getDataAtCol(0)).toEqual([2, 3, 9]);
    expect(grid.hot.getDataAtCol(1)).toEqual([20, 30, 90]);
  });

  // A filter, not a sort: a sort hands the engine the rows in another order, and a running total across rows then
  // reads other rows (the Formulas sort limitation, DEV-917). The re-apply is the same for both.
  it('filters again on a commit that only removes a row a filtered running total reads', () => {
    grid = createFormulasGrid({
      data: [[5, '=SUM($A$1:A1)'], [-10, '=SUM($A$1:A2)'], [1, '=SUM($A$1:A3)'], [2, '=SUM($A$1:A4)']],
      filters: true,
    });

    const filters = grid.hot.getPlugin('filters');

    filters.addCondition(1, 'lt', [0]);
    filters.filter();

    expect(grid.hot.getDataAtCol(1)).toEqual([-5, -4, -2]);

    // The row of -10: the removal is a mark until commit.
    grid.hot.alter('remove_row', 0);
    grid.pending.commit();

    expect(grid.data).toEqual([[5, '=SUM($A$1:A1)'], [1, '=SUM($A$1:A2)'], [2, '=SUM($A$1:A3)']]);
    // Every total is positive now, so the condition hides every row.
    expect(grid.hot.countRows()).toBe(0);
    expect(grid.hot.countSourceRows()).toBe(3);
  });

  it('sorts again on a commit that only removes a row a sorted formula column reads', () => {
    grid = createFormulasGrid({
      data: [
        [1, '=A1*SUM($C$1:$C$4)', -0.5],
        [2, '=A2*SUM($C$1:$C$4)', 0],
        [3, '=A3*SUM($C$1:$C$4)', 0],
        [null, null, 1],
      ],
      columnSorting: { initialConfig: { column: 1, sortOrder: 'asc' } },
    });

    expect(grid.hot.getDataAtCol(1)).toEqual([0.5, 1, 1.5, null]);

    // The row whose 1 makes the factor positive: without it the factor is -0.5, so the order flips.
    grid.hot.alter('remove_row', 3);
    grid.pending.commit();

    expect(grid.data).toEqual([
      [1, '=A1*SUM($C$1:$C$3)', -0.5],
      [2, '=A2*SUM($C$1:$C$3)', 0],
      [3, '=A3*SUM($C$1:$C$3)', 0],
    ]);
    expect(grid.hot.getDataAtCol(0)).toEqual([3, 2, 1]);
    expect(grid.hot.getDataAtCol(1)).toEqual([-1.5, -1, -0.5]);
  });

  it('sorts again when the sorted formula column reads the committed cell through another formula', () => {
    grid = createFormulasGrid({
      data: [[1, '=A1*10', '=B1+1'], [2, '=A2*10', '=B2+1'], [3, '=A3*10', '=B3+1']],
      columnSorting: { initialConfig: { column: 2, sortOrder: 'asc' } },
    });

    grid.hot.setDataAtCell(0, 0, 9);
    grid.pending.commit();

    expect(grid.hot.getDataAtCol(2)).toEqual([21, 31, 91]);
  });

  it('sorts again with MultiColumnSorting when a committed cell feeds one of the sorted columns', () => {
    grid = createFormulasGrid({
      data: [[1, '=A1*10', 'x'], [2, '=A2*10', 'x'], [3, '=A3*10', 'x']],
      multiColumnSorting: { initialConfig: [{ column: 2, sortOrder: 'asc' }, { column: 1, sortOrder: 'desc' }] },
    });

    expect(grid.hot.getDataAtCol(0)).toEqual([3, 2, 1]);

    grid.hot.setDataAtCell(2, 0, 9);
    grid.pending.commit();

    expect(grid.hot.getDataAtCol(0)).toEqual([9, 3, 2]);
  });

  it('does not sort again when no committed cell feeds the sorted column', () => {
    grid = createFormulasGrid({
      data: createRows(),
      columnSorting: { initialConfig: { column: 1, sortOrder: 'asc' } },
    });

    const afterColumnSort = jest.fn();

    grid.hot.addHook('afterColumnSort', afterColumnSort);
    grid.hot.setDataAtCell(0, 2, 'q');
    grid.pending.commit();

    expect(afterColumnSort).not.toHaveBeenCalled();
  });

  it('filters again on commit when a committed cell feeds the filtered formula column', () => {
    grid = createFormulasGrid({ data: createRows(), filters: true });

    const filters = grid.hot.getPlugin('filters');
    const afterFilter = jest.fn();

    filters.addCondition(1, 'gt', [15]);
    filters.filter();

    expect(grid.hot.getDataAtCol(0)).toEqual([2, 3]);

    grid.hot.addHook('afterFilter', afterFilter);
    grid.hot.setDataAtCell(0, 0, 1);

    // The row stays while the edit is pending, and no filter runs.
    expect(grid.hot.getDataAtCol(0)).toEqual([1, 3]);
    expect(afterFilter).not.toHaveBeenCalled();

    grid.pending.commit();

    // The filter ran again with the applied condition. Which rows it keeps is the Filters plugin's own read
    // of a formula column, the same as after a plain `filter()` call.
    expect(afterFilter).toHaveBeenCalledTimes(1);
    expect(afterFilter.mock.calls[0][0]).toEqual([
      expect.objectContaining({ column: 1, conditions: [expect.objectContaining({ name: 'gt', args: [15] })] }),
    ]);
  });

  it('does not filter again when no committed cell feeds the filtered column', () => {
    grid = createFormulasGrid({ data: createRows(), filters: true });

    const filters = grid.hot.getPlugin('filters');
    const afterFilter = jest.fn();

    filters.addCondition(1, 'gt', [15]);
    filters.filter();
    grid.hot.addHook('afterFilter', afterFilter);
    grid.hot.setDataAtCell(0, 2, 'q');
    grid.pending.commit();

    expect(afterFilter).not.toHaveBeenCalled();
  });

  it('does not ask the engine for dependents when nothing is sorted or filtered', () => {
    grid = createFormulasGrid({ data: createRows(), columnSorting: true, filters: true });

    const getCellDependents = jest.spyOn(grid.engine, 'getCellDependents');

    grid.hot.setDataAtCell(0, 0, 9);
    getCellDependents.mockClear();
    grid.pending.commit();

    expect(getCellDependents).not.toHaveBeenCalled();
  });

  it('does not ask the engine for dependents when an inserted row re-applies the sort anyway', () => {
    grid = createFormulasGrid({
      data: createRows(),
      columnSorting: { initialConfig: { column: 1, sortOrder: 'desc' } },
    });
    grid.hot.alter('insert_row_below', 2);
    grid.hot.setDataAtCell(3, 0, 9);
    grid.hot.setDataAtCell(3, 1, '=A4*10');

    const getCellDependents = jest.spyOn(grid.engine, 'getCellDependents');
    const afterColumnSort = jest.fn();

    grid.hot.addHook('afterColumnSort', afterColumnSort);
    grid.pending.commit();

    expect(afterColumnSort).toHaveBeenCalledTimes(1);
    expect(getCellDependents).not.toHaveBeenCalled();
    expect(grid.hot.getDataAtCol(0)).toEqual([9, 3, 2, 1]);
  });

  it('leaves the rows where they are with reapplyViewOnCommit off', () => {
    grid = createFormulasGrid({
      data: createRows(),
      columnSorting: { initialConfig: { column: 1, sortOrder: 'asc' } },
      pendingChanges: { reapplyViewOnCommit: false },
    });

    const getCellDependents = jest.spyOn(grid.engine, 'getCellDependents');

    grid.hot.setDataAtCell(0, 0, 9);
    getCellDependents.mockClear();
    grid.pending.commit();

    expect(grid.hot.getDataAtCol(0)).toEqual([9, 2, 3]);
    expect(getCellDependents).not.toHaveBeenCalled();
  });
});

// Accepted and documented: a formula cell has one value, the engine's, which is calculated from the pending
// values while a session is open. A plain cell next to it is read by its committed value.
describe('PendingChanges with Formulas: the views over a formula column during a session', () => {
  let grid;

  afterEach(() => {
    grid?.destroy();
    grid = null;
  });

  it('sorts a formula column by the values calculated from the pending ones', () => {
    grid = createFormulasGrid({ data: createRows(), columnSorting: true });
    grid.hot.setDataAtCell(0, 0, 9);

    grid.hot.getPlugin('columnSorting').sort({ column: 1, sortOrder: 'asc' });

    expect(grid.hot.getDataAtCol(0)).toEqual([2, 3, 9]);
    expect(grid.hot.getDataAtCol(1)).toEqual([20, 30, 90]);
  });

  it('sorts a plain column by its committed values next to a formula column', () => {
    grid = createFormulasGrid({ data: createRows(), columnSorting: true });
    grid.hot.setDataAtCell(0, 0, 9);

    grid.hot.getPlugin('columnSorting').sort({ column: 0, sortOrder: 'asc' });

    // The record keeps the place of its committed 1.
    expect(grid.hot.getDataAtCol(0)).toEqual([9, 2, 3]);
    expect(grid.hot.getDataAtCol(1)).toEqual([90, 20, 30]);
  });

  it('filters a formula column by the values calculated from the pending ones', () => {
    grid = createFormulasGrid({ data: createRows(), filters: true });
    grid.hot.setDataAtCell(0, 0, 9);

    const filters = grid.hot.getPlugin('filters');

    filters.addCondition(1, 'gt', [25]);
    filters.filter();

    // 90 and 30 pass. With the committed 1 the first record would be hidden.
    expect(grid.hot.getDataAtCol(0)).toEqual([9, 3]);
  });

  it('lets a summary of a formula column follow the pending values and return on discard', () => {
    grid = createFormulasGrid({
      data: [[1, '=A1*10'], [2, '=A2*10'], [null, null]],
      columnSummary: [{ sourceColumn: 1, type: 'sum', destinationRow: 2, destinationColumn: 1, ranges: [[0, 1]] }],
    });

    expect(grid.hot.getDataAtCell(2, 1)).toBe(30);

    grid.hot.setDataAtCell(0, 0, 9);

    expect(grid.hot.getDataAtCell(2, 1)).toBe(110);
    // The total is committed data, written by the summary: only the edit is pending.
    expect(grid.pending.getChanges().cells).toHaveLength(1);
    expect(grid.data[2][1]).toBe(110);

    grid.pending.discard();

    expect(grid.hot.getDataAtCell(2, 1)).toBe(30);
    expect(grid.data[2][1]).toBe(30);
  });

  it('keeps a summary of a formula column on the committed result after commit', () => {
    grid = createFormulasGrid({
      data: [[1, '=A1*10'], [2, '=A2*10'], [null, null]],
      columnSummary: [{ sourceColumn: 1, type: 'sum', destinationRow: 2, destinationColumn: 1, ranges: [[0, 1]] }],
    });
    grid.hot.setDataAtCell(0, 0, 9);

    grid.pending.commit();

    expect(grid.hot.getDataAtCell(2, 1)).toBe(110);
    expect(grid.data[2][1]).toBe(110);
    expect(grid.pending.hasChanges()).toBe(false);
  });

  it('keeps a summary of a plain column on the committed values', () => {
    grid = createFormulasGrid({
      data: [[1, '=A1*10'], [2, '=A2*10'], [null, null]],
      columnSummary: [{ sourceColumn: 0, type: 'sum', destinationRow: 2, destinationColumn: 0, ranges: [[0, 1]] }],
    });

    grid.hot.setDataAtCell(0, 0, 9);

    expect(grid.hot.getDataAtCell(2, 0)).toBe(3);

    grid.pending.commit();

    expect(grid.hot.getDataAtCell(2, 0)).toBe(11);
  });
});
