import Handsontable from 'handsontable/base';
import { registerPlugin, Filters } from 'handsontable/plugins';
import { registerCellType, CheckboxCellType } from 'handsontable/cellTypes';
import { AutoColumnSize } from 'handsontable/plugins/autoColumnSize';
import { DropdownMenu } from 'handsontable/plugins/dropdownMenu';
import { HiddenRows } from 'handsontable/plugins/hiddenRows';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerCellType(CheckboxCellType);
registerPlugin(AutoColumnSize);
registerPlugin(DropdownMenu);
registerPlugin(HiddenRows);
registerPlugin(Filters);

// `_reapplyAppliedConditions()` runs the conditions the last `filter()` applied again, on the data as
// it is now. PendingChanges calls it after a commit. A condition added with `addCondition()` and not
// applied yet must stay unapplied: `filter()` would apply it.
describe('Filters#_reapplyAppliedConditions', () => {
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

  /**
   * Builds a grid filtered by `eq a` on column 0: physical rows 0 and 2 show.
   *
   * @param {object} [settings] Extra grid settings.
   * @returns {Handsontable}
   */
  function createFilteredGrid(settings = {}) {
    hot = new Handsontable(container, {
      data: [['a', 1], ['b', 2], ['a', 3]],
      filters: true,
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    });

    const filters = hot.getPlugin('filters');

    filters.addCondition(0, 'eq', ['a']);
    filters.filter();

    return hot;
  }

  it('re-evaluates the applied conditions on the data as it is now', () => {
    createFilteredGrid();
    hot.setSourceDataAtCell(1, 0, 'a'); // physical row 1 now passes

    expect(hot.getDataAtCol(1)).toEqual([1, 3]); // an edit alone does not re-filter

    hot.getPlugin('filters')._reapplyAppliedConditions();

    expect(hot.getDataAtCol(1)).toEqual([1, 2, 3]);
  });

  it('leaves a condition added with addCondition() and not applied yet unapplied', () => {
    createFilteredGrid();

    const filters = hot.getPlugin('filters');

    filters.addCondition(1, 'eq', [1]); // not applied
    hot.setSourceDataAtCell(1, 0, 'a');
    filters._reapplyAppliedConditions();

    // Applying the column 1 condition too would leave only the row holding 1.
    expect(hot.getDataAtCol(1)).toEqual([1, 2, 3]);
    // The unapplied condition is still there, still unapplied: the applied set is column 0 only.
    expect(filters.exportConditions().map(({ column }) => column)).toEqual([0, 1]);
    expect(filters.captureState(null).conditions.map(({ column }) => column)).toEqual([0]);

    filters.filter();

    expect(hot.getDataAtCol(1)).toEqual([1]);
  });

  it('applies the conditions that were applied, not the ones edited since', () => {
    createFilteredGrid();

    const filters = hot.getPlugin('filters');

    filters.removeConditions(0); // not applied
    filters._reapplyAppliedConditions();

    expect(hot.getDataAtCol(1)).toEqual([1, 3]);
    expect(filters.exportConditions()).toEqual([]);
  });

  it('imports nothing when the live conditions are the applied ones', () => {
    createFilteredGrid();

    const filters = hot.getPlugin('filters');
    const importConditions = jest.spyOn(filters, 'importConditions');

    hot.setSourceDataAtCell(1, 0, 'a');
    filters._reapplyAppliedConditions();

    expect(importConditions).not.toHaveBeenCalled();
    expect(hot.getDataAtCol(1)).toEqual([1, 2, 3]);

    importConditions.mockRestore();
  });

  it('keeps the applied set by reference after a pass that applied the same conditions', () => {
    createFilteredGrid();

    const filters = hot.getPlugin('filters');
    const before = filters.captureState(null);

    filters.addCondition(1, 'eq', [1]); // not applied
    filters._reapplyAppliedConditions();

    // An unchanged reference is what tells UndoRedo the applied set did not change.
    expect(filters.captureState(before)).toBe(before);
  });

  it('does not select a cell after the pass', () => {
    createFilteredGrid();
    hot.selectCell(1, 1);

    const selectCell = jest.spyOn(hot, 'selectCell');

    hot.setSourceDataAtCell(1, 0, 'a');
    hot.getPlugin('filters')._reapplyAppliedConditions();

    expect(selectCell).not.toHaveBeenCalled();

    selectCell.mockRestore();
  });

  it('fires the filter hooks once', () => {
    const beforeFilter = jest.fn();
    const afterFilter = jest.fn();

    createFilteredGrid({ beforeFilter, afterFilter });
    beforeFilter.mockClear();
    afterFilter.mockClear();

    hot.getPlugin('filters').addCondition(1, 'eq', [1]); // not applied
    hot.getPlugin('filters')._reapplyAppliedConditions();

    expect(beforeFilter).toHaveBeenCalledTimes(1);
    expect(beforeFilter.mock.calls[0][0].map(({ column }) => column)).toEqual([0]);
    expect(afterFilter).toHaveBeenCalledTimes(1);
  });

  it('does nothing when no condition is applied', () => {
    const beforeFilter = jest.fn();

    hot = new Handsontable(container, {
      data: [['a', 1], ['b', 2], ['a', 3]],
      filters: true,
      beforeFilter,
      licenseKey: TEST_LICENSE_KEY,
    });

    const filters = hot.getPlugin('filters');

    filters.addCondition(0, 'eq', ['a']); // not applied
    filters._reapplyAppliedConditions();

    expect(beforeFilter).not.toHaveBeenCalled();
    expect(hot.countRows()).toBe(3);
    expect(filters.exportConditions().map(({ column }) => column)).toEqual([0]);
  });
});
