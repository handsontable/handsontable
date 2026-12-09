import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges, UndoRedo } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(PendingChanges);
registerPlugin(UndoRedo);

describe('PendingChanges repaints the cells of dependsOn columns', () => {
  let container;
  let hot;

  const total = {
    data: 'total',
    readOnly: true,
    dependsOn: ['qty', 'price'],
    valueGetter(value, row) {
      return this.getDataAtRowProp(row, 'qty') * this.getDataAtRowProp(row, 'price');
    },
  };

  const createGrid = (pendingChanges = { showImpact: true }) => {
    hot = new Handsontable(container, {
      data: [{ qty: 2, price: 10, total: null }, { qty: 3, price: 5, total: null }],
      columns: [{ data: 'qty' }, { data: 'price' }, total],
      renderMode: 'onChange',
      width: 400,
      height: 200,
      pendingChanges,
      licenseKey: TEST_LICENSE_KEY,
    });

    return hot.getPlugin('pendingChanges');
  };

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    hot.destroy();
    container.remove();
  });

  it('marks the dependents of a written cell for the next paint', () => {
    const plugin = createGrid();
    const markCellChanged = jest.spyOn(hot, 'markCellChanged');

    hot.setDataAtCell(1, 1, 7);

    expect(markCellChanged).toHaveBeenCalledWith(1, 2);
    expect(markCellChanged).not.toHaveBeenCalledWith(0, 2);
    expect(plugin.getChanges().affected).toHaveLength(1);
  });

  it('marks them again on commit and on discard', () => {
    const plugin = createGrid();

    hot.setDataAtCell(1, 1, 7);

    const markCellChanged = jest.spyOn(hot, 'markCellChanged');

    plugin.commit();

    expect(markCellChanged).toHaveBeenCalledWith(1, 2);

    hot.setDataAtCell(0, 0, 9);
    markCellChanged.mockClear();
    plugin.discard();

    expect(markCellChanged).toHaveBeenCalledWith(0, 2);
  });

  it('marks them when an undo takes the change back', () => {
    hot = new Handsontable(container, {
      data: [{ qty: 2, price: 10, total: null }],
      columns: [{ data: 'qty' }, { data: 'price' }, total],
      renderMode: 'onChange',
      undoRedo: true,
      pendingChanges: { showImpact: true },
      licenseKey: TEST_LICENSE_KEY,
    });

    hot.setDataAtCell(0, 0, 9);

    const markCellChanged = jest.spyOn(hot, 'markCellChanged');

    hot.getPlugin('undoRedo').undo();

    expect(markCellChanged).toHaveBeenCalledWith(0, 2);
  });

  it('marks nothing with showImpact off', () => {
    createGrid(true);

    const markCellChanged = jest.spyOn(hot, 'markCellChanged');

    hot.setDataAtCell(1, 1, 7);

    expect(markCellChanged).not.toHaveBeenCalledWith(1, 2);
  });
});
