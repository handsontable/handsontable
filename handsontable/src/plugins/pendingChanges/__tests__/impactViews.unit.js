import Handsontable from 'handsontable/base';
import {
  registerPlugin, PendingChanges, ColumnSorting, Filters, ColumnSummary,
} from 'handsontable/plugins';
import { registerCellType, CheckboxCellType } from 'handsontable/cellTypes';
import { AutoColumnSize } from 'handsontable/plugins/autoColumnSize';
import { DropdownMenu } from 'handsontable/plugins/dropdownMenu';
import { HiddenRows } from 'handsontable/plugins/hiddenRows';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerCellType(CheckboxCellType);
registerPlugin(AutoColumnSize);
registerPlugin(DropdownMenu);
registerPlugin(HiddenRows);
registerPlugin(PendingChanges);
registerPlugin(ColumnSorting);
registerPlugin(Filters);
registerPlugin(ColumnSummary);

// The impact is kept by physical row, so a sort or a filter never moves it to another record. A column
// summary shows none: it is calculated from committed values. A commit does not sort or filter again for a
// cell that only follows from a committed one.
describe('PendingChanges impact under sorting, filters and summaries', () => {
  let container;
  let hot;

  const total = {
    data: 'total',
    readOnly: true,
    dependsOn: ['qty'],
    valueGetter(value, row) {
      return this.getDataAtRowProp(row, 'qty') * 10;
    },
  };

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    container.remove();
  });

  const createGrid = settings => new Handsontable(container, {
    data: [{ qty: 3, total: null }, { qty: 1, total: null }, { qty: 2, total: null }],
    columns: [total, { data: 'qty' }],
    pendingChanges: { showImpact: true },
    licenseKey: TEST_LICENSE_KEY,
    ...settings,
  });

  it('keeps the impact on its record through a sort', () => {
    hot = createGrid({ columnSorting: true });
    hot.setDataAtCell(2, 1, 4);
    hot.getPlugin('columnSorting').sort({ column: 1, sortOrder: 'desc' });

    // Sorted by the committed quantities 3, 2, 1: the edited record (physical 2) is the second row.
    expect(hot.toVisualRow(2)).toBe(1);
    expect(hot.getPlugin('pendingChanges').getChanges().affected).toEqual([
      { physicalRow: 2, prop: 'total', oldValue: 20, newValue: 40 },
    ]);
    // jsdom renders the first rows only.
    expect(hot.getCell(1, 0).classList.contains('htPendingImpact')).toBe(true);
    expect(hot.getCell(0, 0).classList.contains('htPendingImpact')).toBe(false);
  });

  it('leaves out a dependent whose row a filter hides, and reports it again once the row is shown', () => {
    hot = createGrid({ filters: true });

    const filters = hot.getPlugin('filters');
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(0, 1, 4);
    filters.addCondition(1, 'lt', [3]);
    filters.filter();

    expect(hot.toVisualRow(0)).toBeNull();
    expect(plugin.getChanges().affected).toEqual([]);

    filters.clearConditions();
    filters.filter();

    expect(plugin.getChanges().affected).toEqual([{ physicalRow: 0, prop: 'total', oldValue: 30, newValue: 40 }]);
  });

  it('shows no impact on a ColumnSummary cell', () => {
    hot = new Handsontable(container, {
      // The total in the first row: jsdom renders the first rows only.
      data: [[null], [1], [2]],
      columnSummary: [{ sourceColumn: 0, destinationRow: 0, destinationColumn: 0, type: 'sum', ranges: [[1, 2]] }],
      pendingChanges: { showImpact: true },
      licenseKey: TEST_LICENSE_KEY,
    });
    hot.setDataAtCell(1, 0, 5);

    expect(hot.getDataAtCell(0, 0)).toBe(3);
    expect(hot.getCell(0, 0).classList.contains('htPendingImpact')).toBe(false);
    expect(hot.getPlugin('pendingChanges').getChanges().affected).toEqual([]);
  });

  it('does not sort again for a dependent on commit (known limit)', () => {
    const beforeColumnSort = jest.fn();

    hot = createGrid({ columnSorting: { initialConfig: { column: 0, sortOrder: 'asc' } }, beforeColumnSort });
    beforeColumnSort.mockClear();
    // The total of the first record goes from 30 to 0, which would move it to the top.
    hot.setDataAtCell(hot.toVisualRow(0), 1, 0);
    hot.getPlugin('pendingChanges').commit();

    expect(beforeColumnSort).not.toHaveBeenCalled();
    expect(hot.toVisualRow(0)).toBe(2);
  });
});
