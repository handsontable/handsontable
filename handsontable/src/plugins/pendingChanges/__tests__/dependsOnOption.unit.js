import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';
import { DependsOnIndex } from '../impact';

registerPlugin(PendingChanges);

describe('PendingChanges and the dependsOn column option', () => {
  let container;
  let hot;
  let warn;

  const createGrid = (columns, pendingChanges = { showImpact: true }, data = null) => {
    hot = new Handsontable(container, {
      data: data ?? [{ qty: 2, price: 10, total: null }, { qty: 3, price: 5, total: null }],
      columns,
      pendingChanges,
      licenseKey: TEST_LICENSE_KEY,
    });

    return hot.getPlugin('pendingChanges');
  };

  const total = {
    data: 'total',
    readOnly: true,
    dependsOn: ['qty', 'price'],
    valueGetter(value, row) {
      return this.getDataAtRowProp(row, 'qty') * this.getDataAtRowProp(row, 'price');
    },
  };

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    warn.mockRestore();
    hot.destroy();
    container.remove();
  });

  it('reports the cell that follows a changed cell of its row, with its committed value', () => {
    const plugin = createGrid([{ data: 'qty' }, { data: 'price' }, total]);

    hot.setDataAtCell(0, 0, 5);

    expect(plugin.getChanges().affected).toEqual([{ physicalRow: 0, prop: 'total', oldValue: 20, newValue: 50 }]);
    expect(plugin.getChanges().cells).toHaveLength(1);
    expect(warn).not.toHaveBeenCalled();
  });

  it('reports nothing once the change is typed back', () => {
    const plugin = createGrid([{ data: 'qty' }, { data: 'price' }, total]);

    hot.setDataAtCell(0, 0, 5);
    hot.setDataAtCell(0, 0, 2);

    expect(plugin.getChanges().affected).toEqual([]);
  });

  it('reports nothing for a dependent whose value did not change', () => {
    const plugin = createGrid([{ data: 'qty' }, { data: 'price' }, total]);

    // 2 × 10 and 4 × 5 are both 20.
    hot.setDataAtCell(0, 0, 4);
    hot.setDataAtCell(0, 1, 5);

    expect(plugin.getChanges().affected).toEqual([]);
    expect(plugin.getChanges().cells).toHaveLength(2);
  });

  it('reports a column that follows another computed column', () => {
    const tax = {
      data: 'tax',
      readOnly: true,
      dependsOn: ['total'],
      valueGetter(value, row) {
        return this.getDataAtRowProp(row, 'total') / 10;
      },
    };
    const plugin = createGrid([{ data: 'qty' }, { data: 'price' }, total, tax]);

    hot.setDataAtCell(1, 1, 7);

    expect(plugin.getChanges().affected).toEqual([
      { physicalRow: 1, prop: 'total', oldValue: 15, newValue: 21 },
      { physicalRow: 1, prop: 'tax', oldValue: 1.5, newValue: 2.1 },
    ]);
  });

  it('takes a physical column index for a property, with array data', () => {
    const plugin = createGrid([
      {},
      {},
      {
        readOnly: true,
        dependsOn: [0, 1],
        valueGetter(value, row) {
          return this.getDataAtCell(row, 0) + this.getDataAtCell(row, 1);
        },
      },
    ], { showImpact: true }, [[1, 2, null], [3, 4, null]]);

    hot.setDataAtCell(1, 0, 10);

    expect(plugin.getChanges().affected).toEqual([{ physicalRow: 1, prop: 2, oldValue: 7, newValue: 14 }]);
  });

  it('reports nothing with showImpact off, and never reads the option', () => {
    const plugin = createGrid([{ data: 'qty' }, { data: 'price' }, { ...total, dependsOn: 'qty' }], true);

    hot.setDataAtCell(0, 0, 5);

    expect(plugin.getChanges().affected).toEqual([]);
    expect(warn).not.toHaveBeenCalled();
  });

  it('starts reporting when showImpact is turned on, and stops when it is turned off', () => {
    const plugin = createGrid([{ data: 'qty' }, { data: 'price' }, total], true);

    hot.setDataAtCell(0, 0, 5);
    hot.updateSettings({ pendingChanges: { showImpact: true } });

    expect(plugin.getChanges().affected).toHaveLength(1);

    hot.updateSettings({ pendingChanges: { showImpact: false } });

    expect(plugin.getChanges().affected).toEqual([]);
    expect(plugin.getChanges().cells).toHaveLength(1);
  });

  it('warns once about a column it cannot use, and ignores the entry', () => {
    const plugin = createGrid([{ data: 'qty' }, { data: 'price' }, { ...total, dependsOn: ['qty', 'missing'] }]);

    hot.setDataAtCell(0, 0, 5);
    hot.setDataAtCell(1, 0, 6);
    plugin.getChanges();

    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('dependsOn'));
    expect(plugin.getChanges().affected.map(cell => cell.physicalRow)).toEqual([0, 1]);
  });

  it('follows a new `columns` setting', () => {
    const plugin = createGrid([{ data: 'qty' }, { data: 'price' }, { ...total, dependsOn: ['price'] }]);

    hot.setDataAtCell(0, 0, 5);

    expect(plugin.getChanges().affected).toEqual([]);

    hot.updateSettings({ columns: [{ data: 'qty' }, { data: 'price' }, total] });

    expect(plugin.getChanges().affected).toHaveLength(1);
  });

  it('does not report a dependent that is pending itself', () => {
    const plugin = createGrid([{ data: 'qty' }, { data: 'price' }, { data: 'total', dependsOn: ['qty'] }]);

    hot.setDataAtCell(0, 2, 99);
    hot.setDataAtCell(0, 0, 5);

    expect(plugin.getChanges().affected).toEqual([]);
    expect(plugin.getChanges().cells).toHaveLength(2);
  });

  it('reports nothing after a commit or a discard, and never writes a dependent', () => {
    const data = [{ qty: 2, price: 10, total: null }];
    const plugin = createGrid([{ data: 'qty' }, { data: 'price' }, total], { showImpact: true }, data);
    const afterCommitChanges = jest.fn();

    hot.addHook('afterCommitChanges', afterCommitChanges);
    hot.setDataAtCell(0, 0, 5);
    plugin.commit();

    expect(afterCommitChanges.mock.calls[0][0].affected).toEqual([
      { physicalRow: 0, prop: 'total', oldValue: 20, newValue: 50 },
    ]);
    expect(data[0]).toEqual({ qty: 5, price: 10, total: null });
    expect(plugin.getChanges().affected).toEqual([]);

    hot.setDataAtCell(0, 0, 6);
    plugin.discard();

    expect(plugin.getChanges().affected).toEqual([]);
  });

  it('hands the affected cells to the discard hooks', () => {
    const plugin = createGrid([{ data: 'qty' }, { data: 'price' }, total]);
    const beforeDiscardChanges = jest.fn();
    const afterDiscardChanges = jest.fn();

    hot.addHook('beforeDiscardChanges', beforeDiscardChanges);
    hot.addHook('afterDiscardChanges', afterDiscardChanges);
    hot.setDataAtCell(0, 0, 5);
    plugin.discard();

    expect(beforeDiscardChanges.mock.calls[0][0].affected).toHaveLength(1);
    expect(afterDiscardChanges.mock.calls[0][0].affected).toEqual([
      { physicalRow: 0, prop: 'total', oldValue: 20, newValue: 50 },
    ]);
  });

  it('reads a number in dependsOn as a column property, as the AsyncValues dependsOn does', () => {
    const plugin = createGrid([
      { data: 2 },
      { data: 0 },
      {
        data: 1,
        readOnly: true,
        // `2` is the property of the first column, not the third column
        dependsOn: [2],
        valueGetter(value, row) {
          return this.getDataAtCell(row, 0) * 10;
        },
      },
    ], { showImpact: true }, [[0, null, 3], [0, null, 4]]);

    hot.setDataAtCell(0, 0, 5);

    expect(warn).not.toHaveBeenCalled();
    expect(plugin.getChanges().affected).toEqual([{ physicalRow: 0, prop: 1, oldValue: 30, newValue: 50 }]);
  });

  it('warns once about a column it cannot use, however often a wrapper sends the same settings', () => {
    const columns = () => [{ data: 'qty' }, { data: 'price' }, { ...total, dependsOn: ['qty', 'missing'] }];
    const data = [{ qty: 2, price: 10, total: null }];
    const plugin = createGrid(columns(), { showImpact: true }, data);

    hot.setDataAtCell(0, 0, 5);
    plugin.getChanges();

    for (let render = 0; render < 3; render += 1) {
      // A wrapper re-sends `data` and a new `columns` array with the same content on every render.
      hot.updateSettings({ data, columns: columns() });
      plugin.getChanges();
    }

    expect(warn).toHaveBeenCalledTimes(1);
    expect(plugin.getChanges().affected).toHaveLength(1);
  });

  it('builds the index only when the column layout changed', () => {
    const columns = () => [{ data: 'qty' }, { data: 'price' }, { ...total }];
    const data = [{ qty: 2, price: 10, total: null, note: '' }];
    const plugin = createGrid(columns(), { showImpact: true }, data);
    const build = jest.spyOn(DependsOnIndex, 'build');

    hot.setDataAtCell(0, 0, 5);
    plugin.getChanges();
    hot.updateSettings({ data, columns: columns() });
    plugin.getChanges();

    expect(build).toHaveBeenCalledTimes(1);

    hot.updateSettings({ data, columns: [...columns(), { data: 'note' }] });
    plugin.getChanges();

    expect(build).toHaveBeenCalledTimes(2);

    build.mockRestore();
  });

  it('does not warn again about the same entry when the index is built again', () => {
    const columns = [{ data: 'qty' }, { data: 'price' }, { ...total, dependsOn: ['qty', 'missing'] }];
    const data = [{ qty: 2, price: 10, total: null, note: '' }];
    const plugin = createGrid(columns, { showImpact: true }, data);

    hot.setDataAtCell(0, 0, 5);
    plugin.getChanges();
    hot.updateSettings({ data, columns: [...columns, { data: 'note' }] });
    hot.setDataAtCell(0, 0, 6);
    plugin.getChanges();

    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('builds the index again after a column is inserted', () => {
    hot = new Handsontable(container, {
      data: [[1, null], [2, null]],
      pendingChanges: { showImpact: true },
      licenseKey: TEST_LICENSE_KEY,
    });

    const meta = hot.getColumnMeta(1);

    meta.dependsOn = [0];
    meta.valueGetter = (value, row, column, cellMeta) => cellMeta.instance.getDataAtCell(row, 0) * 10;

    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(0, 0, 5);

    expect(plugin.getChanges().affected).toEqual([{ physicalRow: 0, prop: 1, oldValue: 10, newValue: 50 }]);

    // A pending insert: the computed column is the third one now, and `0` names the new first column.
    hot.alter('insert_col_start', 0);
    hot.setDataAtCell(1, 0, 7);

    expect(plugin.getChanges().affected).toEqual([{ physicalRow: 1, prop: 2, oldValue: 0, newValue: 70 }]);
  });
});

