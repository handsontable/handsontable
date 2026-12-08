import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges, Filters } from 'handsontable/plugins';
import { registerCellType, CheckboxCellType } from 'handsontable/cellTypes';
import { AutoColumnSize } from 'handsontable/plugins/autoColumnSize';
import { DropdownMenu } from 'handsontable/plugins/dropdownMenu';
import { HiddenRows } from 'handsontable/plugins/hiddenRows';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

// Filters and the modules it requires, and no sorting plugin: `getPlugin('columnSorting')` and
// `getPlugin('multiColumnSorting')` answer `undefined`, and the commit must not call into them.
registerCellType(CheckboxCellType);
registerPlugin(AutoColumnSize);
registerPlugin(DropdownMenu);
registerPlugin(HiddenRows);
registerPlugin(PendingChanges);
registerPlugin(Filters);

describe('PendingChanges commit without a sorting plugin', () => {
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

  it('filters again on commit and skips the sorting plugins that are not registered', () => {
    hot = new Handsontable(container, {
      data: [['a'], ['b'], ['a']],
      filters: true,
      pendingChanges: true,
      licenseKey: TEST_LICENSE_KEY,
    });

    expect(hot.getPlugin('columnSorting')).toBeUndefined();

    const filters = hot.getPlugin('filters');

    filters.addCondition(0, 'eq', ['a']);
    filters.filter();
    hot.setDataAtCell(0, 0, 'x');

    expect(() => hot.getPlugin('pendingChanges').commit()).not.toThrow();
    expect(hot.getDataAtCol(0)).toEqual(['a']);
  });
});
