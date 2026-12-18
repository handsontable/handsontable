import Handsontable from 'handsontable/base';
import {
  registerPlugin, PendingChanges, Filters, DropdownMenu, HiddenRows, AutoColumnSize,
} from 'handsontable/plugins';
import { registerAllCellTypes } from 'handsontable/cellTypes';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(PendingChanges);
registerPlugin(Filters);
registerPlugin(DropdownMenu);
registerPlugin(HiddenRows);
registerPlugin(AutoColumnSize);
registerAllCellTypes();

// The validator answers in a microtask; one task later the value is in the store.
const nextTask = () => new Promise(resolve => setTimeout(resolve, 0));

function isNumber(value, callback) {
  callback(typeof value === 'number');
}

// `blockCommitOnInvalid` (default `true`): `commit()` refuses while any pending cell is invalid. The gate
// runs before `beforeCommitChanges`, so a refused commit fires nothing.
describe('PendingChanges commit gate', () => {
  let container;
  let hot;
  let data;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    container.remove();
  });

  function createGrid(pendingChanges = true, settings = {}) {
    data = [[1, 'a'], [2, 'b']];
    hot = new Handsontable(container, {
      data,
      columns: [{ validator: isNumber }, {}],
      pendingChanges,
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    });

    return hot.getPlugin('pendingChanges');
  }

  it('refuses a commit while a pending cell is invalid, and changes and fires nothing', async() => {
    const beforeCommitChanges = jest.fn();
    const afterCommitChanges = jest.fn();
    const afterChange = jest.fn();
    const plugin = createGrid(true, { beforeCommitChanges, afterCommitChanges, afterChange });

    hot.setDataAtCell(0, 0, 'x');
    hot.setDataAtCell(1, 1, 'y');
    await nextTask();
    afterChange.mockClear();

    expect(plugin.commit()).toBe(false);
    expect(data).toEqual([[1, 'a'], [2, 'b']]);
    expect(plugin.isActive()).toBe(true);
    expect(plugin.getChanges().cells).toEqual([
      { physicalRow: 0, prop: 0, oldValue: 1, newValue: 'x', valid: false },
      { physicalRow: 1, prop: 1, oldValue: 'b', newValue: 'y', valid: true },
    ]);
    expect(beforeCommitChanges).not.toHaveBeenCalled();
    expect(afterCommitChanges).not.toHaveBeenCalled();
    expect(afterChange).not.toHaveBeenCalled();
  });

  it('commits once the invalid value is fixed', async() => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    await nextTask();
    hot.setDataAtCell(0, 0, 5);
    await nextTask();

    expect(plugin.commit()).toBe(true);
    expect(data[0][0]).toBe(5);
  });

  it('commits invalid values with blockCommitOnInvalid: false', async() => {
    const plugin = createGrid({ blockCommitOnInvalid: false });

    hot.setDataAtCell(0, 0, 'x');
    await nextTask();

    expect(plugin.commit()).toBe(true);
    expect(data[0][0]).toBe('x');
  });

  it('reads the option at commit time', async() => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    await nextTask();

    expect(plugin.commit()).toBe(false);

    hot.updateSettings({ pendingChanges: { blockCommitOnInvalid: false } });

    expect(plugin.commit()).toBe(true);
    expect(data[0][0]).toBe('x');
  });

  it('validates a pending value a setSourceDataAtCell() write put in, so the gate reads its own answer', async() => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'abc');
    await nextTask();
    // `setSourceDataAtCell()` runs no validator: the meta still holds the answer for 'abc'.
    hot.setSourceDataAtCell(0, 0, 5);

    expect(plugin.hasPendingValidations()).toBe(true);
    expect(plugin.commit()).toBe(false);

    await nextTask();

    expect(plugin.hasPendingValidations()).toBe(false);
    expect(plugin.getChanges().cells).toEqual([
      { physicalRow: 0, prop: 0, oldValue: 1, newValue: 5, valid: true },
    ]);
    expect(plugin.commit()).toBe(true);
    expect(data[0][0]).toBe(5);
  });

  it('refuses a commit of an invalid value a setSourceDataAtCell() write put in', async() => {
    const plugin = createGrid();

    hot.setSourceDataAtCell(0, 0, 'x');
    await nextTask();

    expect(plugin.getChanges().cells[0].valid).toBe(false);
    expect(plugin.commit()).toBe(false);
    expect(data[0][0]).toBe(1);
  });

  it('does not validate again a value an edit already validated, on a later setSourceDataAtCell() call', async() => {
    const validator = jest.fn(isNumber);
    const plugin = createGrid(true, { columns: [{ validator }, {}] });

    hot.setDataAtCell(0, 0, 5);
    await nextTask();
    validator.mockClear();
    hot.setSourceDataAtCell(1, 1, 'x');

    expect(plugin.hasPendingValidations()).toBe(false);

    await nextTask();

    expect(validator).not.toHaveBeenCalled();
    expect(plugin.commit()).toBe(true);
  });

  it('counts a pending cell of a column with no validator as valid', () => {
    const plugin = createGrid();

    hot.setSourceDataAtCell(0, 1, 'x');

    expect(plugin.hasPendingValidations()).toBe(false);
    expect(plugin.getChanges().cells[0].valid).toBe(true);
    expect(plugin.commit()).toBe(true);
  });

  it('refuses a commit while an invalid pending value sits in a row a filter hides', async() => {
    const plugin = createGrid(true, { filters: true });

    hot.setDataAtCell(0, 0, 'x');
    await nextTask();

    const filters = hot.getPlugin('filters');

    // The filter reads the committed values: row 0 holds 'a' in column 1, so it is trimmed.
    filters.addCondition(1, 'eq', ['b']);
    filters.filter();

    expect(hot.countRows()).toBe(1);
    expect(plugin.getChanges().cells).toEqual([
      { physicalRow: 0, prop: 0, oldValue: 1, newValue: 'x', valid: false },
    ]);
    expect(plugin.commit()).toBe(false);
    expect(data[0][0]).toBe(1);
  });
});
