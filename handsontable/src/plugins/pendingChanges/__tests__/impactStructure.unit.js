import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';
import { createFormulasGrid } from './formulasGrid';

registerPlugin(PendingChanges);

describe('PendingChanges impact through row and column changes', () => {
  let grid;

  const createGrid = (data, pendingChanges = { showImpact: true }) => {
    grid = createFormulasGrid({ data, pendingChanges });

    return grid.pending;
  };

  afterEach(() => {
    grid?.destroy();
    grid = null;
  });

  it('keeps a committed value on its record when a row is inserted above it', () => {
    const plugin = createGrid([[10, 5, '=A1*B1'], [1, 2, 3]]);

    grid.hot.setDataAtCell(0, 0, 20);
    grid.hot.alter('insert_row_above', 0);

    expect(plugin.getChanges().affected).toEqual([
      expect.objectContaining({ physicalRow: 1, oldValue: 50, newValue: 100 }),
    ]);
  });

  it('keeps a committed value on its record when a row above it is removed past the session', () => {
    const plugin = createGrid([[1, 2, 3], [10, 5, '=A2*B2']]);

    grid.hot.setDataAtCell(1, 0, 20);
    grid.hot.alter('remove_row', 0, 1, 'pendingChanges.bypass');

    expect(plugin.getChanges().affected).toEqual([{ physicalRow: 0, prop: 2, oldValue: 50, newValue: 100 }]);
  });

  it('drops the committed value of a removed column, and moves the ones after it', () => {
    const plugin = createGrid([[10, 5, '=A1+1', '=A1*B1']]);

    grid.hot.setDataAtCell(0, 0, 20);
    grid.hot.alter('remove_col', 2, 1, 'pendingChanges.bypass');

    expect(plugin.getChanges().affected).toEqual([{ physicalRow: 0, prop: 2, oldValue: 50, newValue: 100 }]);
  });

  it('moves the committed values with a column inserted before them', () => {
    const plugin = createGrid([[10, 5, '=A1*B1']]);

    grid.hot.setDataAtCell(0, 0, 20);
    grid.hot.alter('insert_col_start', 1);

    expect(plugin.getChanges().affected).toEqual([{ physicalRow: 0, prop: 3, oldValue: 50, newValue: 100 }]);
  });

  it('shows no impact for a row marked for removal until the commit', () => {
    const plugin = createGrid([[10, 5, 1], [1, 2, '=SUM(A1:A2)']]);

    grid.hot.alter('remove_row', 0);

    // The marked row still counts in the formula: nothing changed.
    expect(plugin.getChanges().removedRows).toEqual([0]);
    expect(plugin.getChanges().affected).toEqual([]);
  });

  it('leaves out a formula cell of an inserted row', () => {
    const plugin = createGrid([[10, 5, '=A1*B1']]);

    grid.hot.alter('insert_row_below', 0);
    grid.hot.setDataAtCell(1, 2, '=A1*2');
    grid.hot.setDataAtCell(0, 0, 20);

    expect(plugin.getChanges().affected).toEqual([{ physicalRow: 0, prop: 2, oldValue: 50, newValue: 100 }]);
  });
});

describe('PendingChanges dependsOn index through column changes', () => {
  let container;
  let hot;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    hot.destroy();
    container.remove();
  });

  it('follows a columns update that moves the computed column', () => {
    hot = new Handsontable(container, {
      data: [[1, 2, null]],
      columns: [
        {},
        {},
        {
          dependsOn: [0],
          valueGetter(value, row) {
            return this.getDataAtCell(row, 0) * 10;
          },
        },
      ],
      pendingChanges: { showImpact: true },
      licenseKey: TEST_LICENSE_KEY,
    });

    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(0, 0, 5);

    expect(plugin.getChanges().affected).toEqual([{ physicalRow: 0, prop: 2, oldValue: 10, newValue: 50 }]);

    // A grid with `columns` cannot insert a column: the layout comes from the settings.
    hot.updateSettings({
      columns: [
        {},
        {
          dependsOn: [0],
          valueGetter(value, row) {
            return this.getDataAtCell(row, 0) * 100;
          },
        },
        {},
      ],
    });

    expect(plugin.getChanges().affected).toEqual([{ physicalRow: 0, prop: 1, oldValue: 100, newValue: 500 }]);
  });
});
