import Handsontable from 'handsontable/base';
import { registerPlugin, ColumnSummary, PendingChanges } from 'handsontable/plugins';
import { registerAllCellTypes } from 'handsontable/registry';
import { createMapOverlay } from '../../../../test/helpers/valueOverlay';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerAllCellTypes();
registerPlugin(ColumnSummary);
registerPlugin(PendingChanges);

// A summary is derived from the committed values (AG Grid aggregation shows committed totals until the
// batch is committed), and its result is written into the grid's own data. Written through the pending
// layer, that result would itself become a pending change, and `commit()` would write it as if the user
// had typed it.
describe('ColumnSummary on committed values', () => {
  let container;
  let hot;
  let data;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    data = [[1], [2], [3], [null]];
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    container.remove();
  });

  /**
   * @param {object} [settings] Extra grid settings.
   * @returns {Handsontable}
   */
  function createGrid(settings = {}) {
    return new Handsontable(container, {
      data,
      columnSummary: [{ sourceColumn: 0, destinationRow: 3, destinationColumn: 0, type: 'sum', ranges: [[0, 2]] }],
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    });
  }

  /**
   * Recalculates every summary, as a row move, a settings update or a load does.
   */
  function refreshAll() {
    hot.getPlugin('columnSummary').endpoints.refreshAllEndpoints();
  }

  describe('with PendingChanges', () => {
    it('writes its results to the source, not as pending changes', () => {
      hot = createGrid({ pendingChanges: true });

      expect(hot.getDataAtCell(3, 0)).toBe(6);
      expect(data[3][0]).toBe(6);
      expect(hot.getPlugin('pendingChanges').hasChanges()).toBe(false);
    });

    it('keeps the committed total while a source cell is pending', () => {
      hot = createGrid({ pendingChanges: true });
      hot.setDataAtCell(0, 0, 10);
      refreshAll();

      expect(hot.getDataAtCell(3, 0)).toBe(6);
      expect(hot.getPlugin('pendingChanges').getChanges().cells).toEqual([
        expect.objectContaining({ physicalRow: 0, prop: 0, oldValue: 1, newValue: 10 }),
      ]);
    });

    it('shows the new total after commit and leaves nothing pending', () => {
      hot = createGrid({ pendingChanges: true });
      hot.setDataAtCell(0, 0, 10);

      expect(hot.getPlugin('pendingChanges').commit()).toBe(true);
      expect(hot.getDataAtCell(3, 0)).toBe(15);
      expect(data[3][0]).toBe(15);
      expect(hot.getPlugin('pendingChanges').hasChanges()).toBe(false);
    });

    it('leaves nothing pending after each of several commits', () => {
      hot = createGrid({ pendingChanges: true });

      const pendingChanges = hot.getPlugin('pendingChanges');

      hot.setDataAtCell(0, 0, 10);
      pendingChanges.commit();
      hot.setDataAtCell(1, 0, 20);

      expect(pendingChanges.getChanges().cells).toEqual([
        expect.objectContaining({ physicalRow: 1, prop: 0, oldValue: 2, newValue: 20 }),
      ]);

      pendingChanges.commit();

      expect(data[3][0]).toBe(33);
      expect(pendingChanges.hasChanges()).toBe(false);
    });

    it('keeps the committed total after discard', () => {
      hot = createGrid({ pendingChanges: true });
      hot.setDataAtCell(0, 0, 10);

      expect(hot.getPlugin('pendingChanges').discard()).toBe(true);
      expect(hot.getDataAtCell(3, 0)).toBe(6);
      expect(hot.getDataAtCell(0, 0)).toBe(1);
    });

    it('passes the committed values to a custom summary function', () => {
      const seen = [];

      hot = createGrid({
        pendingChanges: true,
        columnSummary: [{
          sourceColumn: 0,
          destinationRow: 3,
          destinationColumn: 0,
          type: 'custom',
          ranges: [[0, 2]],
          customFunction() {
            seen.push(this.hot.getDataAtCell(0, 0));

            return 0;
          },
        }],
      });
      hot.setDataAtCell(0, 0, 10);
      seen.length = 0;
      refreshAll();

      expect(seen).toEqual([1]);
    });
  });

  describe('with a value overlay', () => {
    it('asks for the summary purpose and sums the pending values when the overlay keeps it on them', () => {
      const overlay = createMapOverlay({ readsCommitted: () => false });

      hot = createGrid();
      hot._setValueOverlay(overlay);
      overlay.set(0, 0, 10);
      refreshAll();

      expect(overlay.readsCommitted).toHaveBeenCalledWith('summary');
      expect(hot.getDataAtCell(3, 0)).toBe(15);
    });

    it('sums the committed values and writes the result to the source when the overlay sends it there', () => {
      // Only the summary purpose reads past the overlay, so the read and the write must both ask for it.
      const overlay = createMapOverlay({ readsCommitted: purpose => purpose === 'summary' });

      hot = createGrid();
      hot._setValueOverlay(overlay);
      overlay.set(0, 0, 10);
      data[1][0] = 5; // committed change the overlay does not hold
      refreshAll();

      expect(data[3][0]).toBe(9);
      expect(overlay.writes).toEqual([]);
    });
  });
});
