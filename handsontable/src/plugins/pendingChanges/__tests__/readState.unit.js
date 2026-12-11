import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(PendingChanges);

describe('PendingChanges read state', () => {
  let container;
  let hot;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    hot = new Handsontable(container, {
      data: [{ id: 1, name: 'Ann' }, { id: 2, name: 'Bob' }],
      columns: [{ data: 'id' }, { data: 'name' }],
      pendingChanges: true,
      licenseKey: TEST_LICENSE_KEY,
    });
  });

  afterEach(() => {
    hot.destroy();
    container.remove();
  });

  it('hasChanges() and isCellChanged() follow the edits', () => {
    const plugin = hot.getPlugin('pendingChanges');

    expect(plugin.hasChanges()).toBe(false);

    hot.setDataAtCell(1, 1, 'Bobby');

    expect(plugin.hasChanges()).toBe(true);
    expect(plugin.isCellChanged(1, 1)).toBe(true);
    expect(plugin.isCellChanged(0, 1)).toBe(false);
    expect(plugin.isCellChanged(1, 0)).toBe(false);
  });

  it('isCellChanged() and getCommittedDataAtCell() take visual indexes', () => {
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(1, 1, 'Bobby');
    hot.rowIndexMapper.setIndexesSequence([1, 0]);

    expect(plugin.isCellChanged(0, 1)).toBe(true);
    expect(plugin.isCellChanged(1, 1)).toBe(false);
    expect(plugin.getCommittedDataAtCell(0, 1)).toBe('Bob');
    expect(hot.getDataAtCell(0, 1)).toBe('Bobby');
  });

  it('getCommittedDataAtCell() returns the value of a cell that is not pending', () => {
    expect(hot.getPlugin('pendingChanges').getCommittedDataAtCell(0, 1)).toBe('Ann');
  });

  it('isCellChanged() answers false for an index that names no cell', () => {
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(0, 0, 10);

    expect(plugin.isCellChanged(5, 0)).toBe(false);
    expect(plugin.isCellChanged(0, 5)).toBe(false);
  });

  it('getChanges() lists cells by physical row and prop, detached', () => {
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(1, 1, 'Bobby');
    hot.setDataAtCell(0, 0, 10);

    const changes = plugin.getChanges();

    expect(changes).toEqual({
      cells: [
        { physicalRow: 0, prop: 'id', oldValue: 1, newValue: 10, valid: true },
        { physicalRow: 1, prop: 'name', oldValue: 'Bob', newValue: 'Bobby', valid: true },
      ],
      insertedCells: [],
      insertedRows: [],
      removedRows: [],
      insertedColumns: [],
      removedColumns: [],
      affected: [],
    });

    changes.cells.length = 0;
    plugin.getChanges().cells[0].newValue = 'changed';

    expect(plugin.getChanges().cells.length).toBe(2);
    expect(plugin.getChanges().cells[0].newValue).toBe(10);
  });

  it('getChanges() reports a pending cell its validator rejected as not valid', async() => {
    hot.updateSettings({
      columns: [{ data: 'id', validator: (value, callback) => callback(typeof value === 'number') }, { data: 'name' }],
    });

    const plugin = hot.getPlugin('pendingChanges');

    const validated = new Promise(resolve => hot.addHookOnce('afterValidate', () => resolve()));

    hot.setDataAtCell(0, 0, 'not a number');
    await validated;
    // `afterValidate` runs before the write, which follows in a microtask.
    await Promise.resolve();

    expect(plugin.getChanges().cells).toEqual([
      { physicalRow: 0, prop: 'id', oldValue: 1, newValue: 'not a number', valid: false },
    ]);
  });

  it('typing the old value back removes the change', () => {
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(0, 1, 'Annie');
    hot.setDataAtCell(0, 1, 'Ann');

    expect(plugin.hasChanges()).toBe(false);
    expect(plugin.isCellChanged(0, 1)).toBe(false);
  });

  it('nothing is pending after a commit or a discard', () => {
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(0, 1, 'Annie');
    plugin.commit();

    expect(plugin.hasChanges()).toBe(false);
    expect(plugin.getCommittedDataAtCell(0, 1)).toBe('Annie');

    hot.setDataAtCell(0, 1, 'Anna');
    plugin.discard();

    expect(plugin.hasChanges()).toBe(false);
    expect(hot.getDataAtCell(0, 1)).toBe('Annie');
  });
  it('getSourceData() returns the rows as a grid without the plugin does while nothing is pending', () => {
    const data = [{ 'a.b': 1, name: 'Ann' }];
    const other = new Handsontable(document.createElement('div'), {
      data,
      pendingChanges: true,
      licenseKey: TEST_LICENSE_KEY,
    });
    const plugin = other.getPlugin('pendingChanges');

    // A literal dotted key survives only when the rows are cloned as they are.
    expect(other.getSourceData()).toEqual([{ 'a.b': 1, name: 'Ann' }]);

    other.setDataAtRowProp(0, 'name', 'Anna');

    expect(other.getSourceData()[0].name).toBe('Anna');

    plugin.discard();

    expect(other.getSourceData()).toEqual([{ 'a.b': 1, name: 'Ann' }]);

    other.destroy();
  });
});
