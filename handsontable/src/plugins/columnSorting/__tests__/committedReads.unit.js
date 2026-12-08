import Handsontable from 'handsontable/base';
import { registerPlugin, ColumnSorting, PendingChanges } from 'handsontable/plugins';
import DataMap from '../../../dataMap/dataMap';
import { createMapOverlay } from '../../../../test/helpers/valueOverlay';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(ColumnSorting);
registerPlugin(PendingChanges);

describe('ColumnSorting reads the committed values', () => {
  let container;
  let hot;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    hot?.destroy();
    hot = null;
    container.remove();
  });

  describe('with a value overlay', () => {
    beforeEach(() => {
      hot = new Handsontable(container, {
        data: [['b'], ['a'], ['c']],
        columnSorting: true,
        licenseKey: TEST_LICENSE_KEY,
      });
    });

    it('sorts by the committed value of a cell the overlay holds', () => {
      const overlay = createMapOverlay();

      hot._setValueOverlay(overlay);
      overlay.set(0, 0, 'z');
      hot.getPlugin('columnSorting').sort({ column: 0, sortOrder: 'asc' });

      // Committed: a (1), b (0), c (2). The record that holds 'b' shows its pending 'z' in place.
      expect(hot.getDataAtCol(0)).toEqual(['a', 'z', 'c']);
      // Asked once per sort, not once per cell.
      expect(overlay.readsCommitted.mock.calls).toEqual([['sort']]);
    });

    it('sorts by the pending value when the overlay keeps sorting on it', () => {
      const overlay = createMapOverlay({ readsCommitted: () => false });

      hot._setValueOverlay(overlay);
      overlay.set(0, 0, 'z');
      hot.getPlugin('columnSorting').sort({ column: 0, sortOrder: 'asc' });

      expect(hot.getDataAtCol(0)).toEqual(['a', 'c', 'z']);
    });
  });

  describe('with PendingChanges', () => {
    it('keeps an edited row at its committed place when the column is sorted again', () => {
      hot = new Handsontable(container, {
        data: [['b'], ['a'], ['c']],
        columnSorting: { initialConfig: { column: 0, sortOrder: 'asc' } },
        pendingChanges: true,
        licenseKey: TEST_LICENSE_KEY,
      });

      hot.setDataAtCell(1, 0, 'z'); // visual 1 is 'b'
      hot.getPlugin('columnSorting').sort({ column: 0, sortOrder: 'asc' });

      expect(hot.getDataAtCol(0)).toEqual(['a', 'z', 'c']);
      expect(hot.getPlugin('pendingChanges').hasChanges()).toBe(true);
    });

    it('sorts descending by the committed values', () => {
      hot = new Handsontable(container, {
        data: [['b'], ['a'], ['c']],
        columnSorting: true,
        pendingChanges: true,
        licenseKey: TEST_LICENSE_KEY,
      });

      hot.setDataAtCell(1, 0, 'd'); // 'a' → 'd', would sort first descending
      hot.getPlugin('columnSorting').sort({ column: 0, sortOrder: 'desc' });

      // Committed: c (2), b (0), a (1). Pending values would give d, c, b.
      expect(hot.getDataAtCol(0)).toEqual(['c', 'b', 'd']);
    });

    it('gathers through the bulk fast loop, not the per-cell path', () => {
      const rows = 100;
      const data = Array.from({ length: rows }, (_, row) => [`v${String((row * 37) % rows).padStart(2, '0')}`]);

      hot = new Handsontable(container, {
        data,
        columnSorting: true,
        pendingChanges: true,
        licenseKey: TEST_LICENSE_KEY,
      });
      hot.setDataAtCell(5, 0, 'pending');

      // The per-cell path calls `DataMap#get()` for every row; the fast loop only for a row whose cell
      // carries stored meta (in jsdom, the rendered ones). Count the calls made inside the gather only,
      // so the render after the sort does not count.
      const getSpy = jest.spyOn(DataMap.prototype, 'get');
      const bulkRead = DataMap.prototype.getAtColumnForRows;
      let getCallsInGather = 0;

      jest.spyOn(DataMap.prototype, 'getAtColumnForRows').mockImplementation(function(...args) {
        const callsBefore = getSpy.mock.calls.length;
        const values = bulkRead.apply(this, args);

        getCallsInGather += getSpy.mock.calls.length - callsBefore;

        return values;
      });

      const storedMetaCount = hot.getCellsMeta().length;

      hot.getPlugin('columnSorting').sort({ column: 0, sortOrder: 'asc' });

      expect(DataMap.prototype.getAtColumnForRows).toHaveBeenCalledTimes(1);
      expect(storedMetaCount).toBeLessThan(rows);
      expect(getCallsInGather).toBeLessThanOrEqual(storedMetaCount);
      // The sort itself still used the committed value of the edited record (v85 at physical 5).
      expect(hot.getDataAtCell(85, 0)).toBe('pending');
    });
  });
});
