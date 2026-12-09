import Handsontable from 'handsontable/base';
import {
  registerPlugin, PendingChanges, MergeCells, NestedRows, HiddenRows, HiddenColumns, ManualRowMove, ColumnSummary,
  TrimRows,
} from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

[PendingChanges, MergeCells, NestedRows, HiddenRows, HiddenColumns, ManualRowMove, ColumnSummary, TrimRows]
  .forEach(plugin => registerPlugin(plugin));

describe('PendingChanges inserted and marked rows and columns with other features', () => {
  let container;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
  });

  function createGrid(settings = {}) {
    return new Handsontable(container, {
      data: [['a', 'b'], ['c', 'd'], ['e', 'f']],
      pendingChanges: true,
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    });
  }

  describe('MergeCells', () => {
    it('a merge over a marked row stays until the commit, which shrinks it as a real removal does', () => {
      const hot = createGrid({ data: [['a'], ['b'], ['c']], mergeCells: [{ row: 0, col: 0, rowspan: 3, colspan: 1 }] });

      hot.alter('remove_row', 1, 1);

      expect(hot.getCellMeta(0, 0).rowspan).toBe(3);

      hot.getPlugin('pendingChanges').commit();

      expect(hot.getCellMeta(0, 0).rowspan).toBe(2);
    });

    it('a merge over a marked row is whole again after a discard', () => {
      const hot = createGrid({ data: [['a'], ['b'], ['c']], mergeCells: [{ row: 0, col: 0, rowspan: 3, colspan: 1 }] });

      hot.alter('remove_row', 1, 1);
      hot.getPlugin('pendingChanges').discard();

      expect(hot.getCellMeta(0, 0).rowspan).toBe(3);
      expect(hot.countRows()).toBe(3);
    });

    it('an insert inside a merge grows it at once, and a discard shrinks it back', () => {
      const hot = createGrid({ data: [['a'], ['b']], mergeCells: [{ row: 0, col: 0, rowspan: 2, colspan: 1 }] });

      hot.alter('insert_row_below', 0, 1);

      expect(hot.getCellMeta(0, 0).rowspan).toBe(3);

      hot.getPlugin('pendingChanges').discard();

      expect(hot.getCellMeta(0, 0).rowspan).toBe(2);
    });
  });

  describe('NestedRows', () => {
    function nested(settings = {}) {
      return createGrid({
        data: [{ name: 'p', __children: [{ name: 'c1' }, { name: 'c2' }] }, { name: 'q' }],
        columns: [{ data: 'name' }],
        nestedRows: true,
        rowHeaders: true,
        ...settings,
      });
    }

    it('removing a parent marks its children too, and the commit removes them all', () => {
      const hot = nested();
      const plugin = hot.getPlugin('pendingChanges');

      hot.alter('remove_row', 0, 1);

      expect(plugin.getChanges().removedRows).toEqual([0, 1, 2]);
      expect(hot.getDataAtCol(0)).toEqual(['p', 'c1', 'c2', 'q']);

      plugin.commit();

      expect(hot.getDataAtCol(0)).toEqual(['q']);
      expect(plugin.hasChanges()).toBe(false);
    });

    it('a pending value stays on its record when NestedRows adds a child above it', () => {
      const hot = nested();

      hot.setDataAtCell(3, 0, 'Q');
      hot.getPlugin('nestedRows').dataManager.addChild(hot.getSourceDataAtRow(0));

      expect(hot.getDataAtCol(0)).toEqual(['p', 'c1', 'c2', null, 'Q']);
    });
  });

  describe('HiddenRows and HiddenColumns', () => {
    it('a user-hidden row stays hidden after its mark is discarded in hide mode', () => {
      const hot = createGrid({ hiddenRows: { rows: [1] }, pendingChanges: { removed: 'hide' } });

      hot.alter('remove_row', 1, 1);
      hot.getPlugin('pendingChanges').discard();

      expect(hot.rowIndexMapper.isHidden(1)).toBe(true);
      expect(hot.rowIndexMapper.isHidden(0)).toBe(false);
    });

    it('a row the user shows again stays hidden while it is marked in hide mode', () => {
      const hot = createGrid({ hiddenRows: { rows: [1] }, pendingChanges: { removed: 'hide' } });

      hot.alter('remove_row', 1, 1);
      hot.getPlugin('hiddenRows').showRows([1]);

      expect(hot.rowIndexMapper.isHidden(1)).toBe(true);
    });

    it('a marked row the user hid is removed by the commit', () => {
      const data = [['a'], ['b'], ['c']];
      const hot = createGrid({ data, hiddenRows: { rows: [1] } });

      hot.alter('remove_row', 1, 1);
      hot.getPlugin('pendingChanges').commit();

      expect(data).toEqual([['a'], ['c']]);
    });

    it('a marked column the user hid is removed by the commit', () => {
      const data = [['a', 'b', 'c']];
      const hot = createGrid({ data, hiddenColumns: { columns: [1] } });

      hot.alter('remove_col', 1, 1);
      hot.getPlugin('pendingChanges').commit();

      expect(data).toEqual([['a', 'c']]);
    });
  });

  describe('TrimRows', () => {
    it('a marked row that is trimmed at commit stays in the data, marked', () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
      const data = [['a'], ['b'], ['c']];
      const hot = createGrid({ data, trimRows: true });
      const plugin = hot.getPlugin('pendingChanges');

      hot.alter('remove_row', 1, 1);
      hot.getPlugin('trimRows').trimRow(1);
      plugin.commit();

      expect(data).toEqual([['a'], ['b'], ['c']]);
      expect(plugin.getChanges().removedRows).toEqual([1]);
      expect(warn).toHaveBeenCalledTimes(1);
      warn.mockRestore();
    });
  });

  describe('ManualRowMove', () => {
    it('a moved inserted row keeps its flag and is drawn where it was moved to', () => {
      const hot = createGrid({ manualRowMove: true });

      hot.alter('insert_row_above', 0, 1);
      hot.getPlugin('manualRowMove').moveRow(0, 1);
      hot.render();

      expect(hot.getPlugin('pendingChanges').getChanges().insertedRows).toEqual([0]);
      expect(hot.getCell(1, 0).classList.contains('htPendingRow')).toBe(true);
      expect(hot.getCell(0, 0).classList.contains('htPendingRow')).toBe(false);
    });
  });

  describe('minSpareRows', () => {
    it('typing into the filler row is a cell change, and the filler added after it is no new row', () => {
      const data = [['a']];
      const hot = createGrid({ data, minSpareRows: 1 });
      const plugin = hot.getPlugin('pendingChanges');

      hot.setDataAtCell(1, 0, 'b');

      expect(hot.countRows()).toBe(3);
      expect(plugin.getChanges().insertedRows).toEqual([]);
      expect(plugin.getChanges().cells.map(({ physicalRow, newValue }) => [physicalRow, newValue])).toEqual([[1, 'b']]);

      plugin.discard();

      expect(hot.getDataAtCell(1, 0)).toBe(null);
    });
  });

  describe('dataSchema', () => {
    it('an inserted row starts from the schema and commits the user values over it', () => {
      const data = [{ name: 'a', qty: 1 }];
      const hot = createGrid({
        data,
        dataSchema: { name: null, qty: 0 },
        columns: [{ data: 'name' }, { data: 'qty' }],
      });
      const plugin = hot.getPlugin('pendingChanges');

      hot.alter('insert_row_below', 0, 1);
      hot.setDataAtCell(1, 0, 'b');

      expect(plugin.getChanges().insertedCells)
        .toEqual([{ physicalRow: 1, prop: 'name', oldValue: null, newValue: 'b', valid: true }]);

      plugin.commit();

      expect(data[1]).toEqual({ name: 'b', qty: 0 });
    });
  });

  describe('ColumnSummary', () => {
    function summed(settings = {}) {
      return createGrid({
        data: [[1], [2], [3], [null]],
        columnSummary() {
          return [{
            sourceColumn: 0,
            destinationRow: this.hot.countRows() - 1,
            destinationColumn: 0,
            type: 'sum',
            forceNumeric: true,
          }];
        },
        ...settings,
      });
    }

    it('a mark leaves the total as it is, and the commit takes the removed row out of it', () => {
      const hot = summed();

      hot.alter('remove_row', 1, 1);

      expect(hot.getDataAtCol(0)).toEqual([1, 2, 3, 6]);

      hot.getPlugin('pendingChanges').commit();

      expect(hot.getDataAtCol(0)).toEqual([1, 3, 4]);
    });

    it('an inserted row counts once it is committed', () => {
      const hot = summed();

      hot.alter('insert_row_above', 0, 1);
      hot.setDataAtCell(0, 0, 5);

      expect(hot.getDataAtCol(0)).toEqual([5, 1, 2, 3, 6]);

      hot.getPlugin('pendingChanges').commit();

      expect(hot.getDataAtCol(0)).toEqual([5, 1, 2, 3, 11]);
    });

    it('a discarded mark leaves the total as it is', () => {
      const hot = summed();

      hot.alter('remove_row', 1, 1);
      hot.getPlugin('pendingChanges').discard();

      expect(hot.getDataAtCol(0)).toEqual([1, 2, 3, 6]);
    });
  });
});
