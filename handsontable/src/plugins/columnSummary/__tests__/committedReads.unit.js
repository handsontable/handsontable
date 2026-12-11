import Handsontable from 'handsontable/base';
import { registerPlugin, ColumnSummary, PendingChanges } from 'handsontable/plugins';
import { registerAllCellTypes } from 'handsontable/registry';
import { createMapOverlay } from '../../../../test/helpers/valueOverlay';
import { waitUntil } from '../../../../test/helpers/common';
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

    it('keeps a write an afterChange listener makes in reply to a summary write pending', () => {
      data = [[1, 'a'], [2, 'b'], [3, 'c'], [null, null]];
      hot = createGrid({ pendingChanges: true });

      let replied = false;

      hot.addHook('afterChange', (changes, source) => {
        if (source === 'ColumnSummary.reset' && !replied) {
          replied = true;
          hot.setDataAtCell(0, 1, 'reply');
        }
      });
      hot.setDataAtCell(0, 0, 10);
      hot.getPlugin('pendingChanges').commit(); // the refresh after the commit writes 15

      expect(replied).toBe(true);
      expect(data[3][0]).toBe(15);
      expect(data[0][1]).toBe('a');
      expect(hot.getPlugin('pendingChanges').getChanges().cells).toEqual([
        expect.objectContaining({ physicalRow: 0, prop: 1, oldValue: 'a', newValue: 'reply' }),
      ]);
    });

    it('writes a result whose destination has an asynchronous validator to the source', async() => {
      const answers = [];

      hot = createGrid({
        pendingChanges: true,
        columns: [{
          validator(value, callback) {
            answers.push(callback);
          },
        }],
      });

      expect(data[3][0]).toBe(null);

      // The validator answers after the summary write returned, as an asynchronous one does.
      await waitUntil(() => answers.length > 0);
      answers.forEach(answer => answer(true));
      await waitUntil(() => hot.getDataAtCell(3, 0) === 6);

      expect(data[3][0]).toBe(6);
      expect(hot.getPlugin('pendingChanges').hasChanges()).toBe(false);
    });

    it('never leaves a numeric destination pending: at init, after a commit, after a discard', async() => {
      const summaryWrites = [];

      data = [[1, 'a'], [2, 'b'], [3, 'c'], [null, null]];
      hot = createGrid({
        pendingChanges: true,
        columns: [{ type: 'numeric' }, {}],
        afterChange(changes, source) {
          if (source === 'ColumnSummary.reset') {
            summaryWrites.push(changes);
          }
        },
      });

      const pendingChanges = hot.getPlugin('pendingChanges');

      // The numeric validator lets the write land after the call returned. Held as a pending change, its
      // `afterChange` would never fire.
      await waitUntil(() => summaryWrites.length > 0);

      expect(data[3][0]).toBe(6);
      expect(pendingChanges.getChanges().cells).toEqual([]);

      hot.setDataAtCell(0, 1, 'x'); // an unrelated column
      pendingChanges.commit();

      expect(pendingChanges.getChanges().cells).toEqual([]);
      expect(data[0][1]).toBe('x');

      hot.setDataAtCell(0, 0, 10);
      pendingChanges.discard();

      expect(pendingChanges.getChanges().cells).toEqual([]);
      expect(hot.getDataAtCell(3, 0)).toBe(6);
      expect(data[3][0]).toBe(6);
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

    it('re-anchors a reversed summary by the committed emptiness of the target row', async() => {
      // `destinationRow: 1` from the bottom: the anchor is row 2. Removing the last row re-derives it onto
      // row 1, which is empty in the source and holds a value only in the overlay.
      data = [[10], [null], [30], [40]];
      hot = createGrid({
        columnSummary: [{
          destinationColumn: 0, destinationRow: 1, reversedRowCoords: true, ranges: [[0, 0]], type: 'sum',
        }],
      });

      const overlay = createMapOverlay();

      hot._setValueOverlay(overlay);
      overlay.set(1, 0, 'pending');
      await hot.alter('remove_row', 3);

      // The anchor moved onto row 1, and the total (row 0 = 10) was written there.
      expect(hot.getCellMeta(1, 0).className).toContain('columnSummaryResult');
      expect(hot.getCellMeta(2, 0).className ?? '').not.toContain('columnSummaryResult');
      expect(hot.getDataAtCell(1, 0)).toBe(10);
      expect(overlay.readsCommitted).toHaveBeenCalledWith('summary');
    });

    it('sums the committed values when the overlay sends the summary purpose to them', () => {
      // Only the summary purpose reads past the overlay.
      const overlay = createMapOverlay({ readsCommitted: purpose => purpose === 'summary' });

      hot = createGrid();
      hot._setValueOverlay(overlay);
      overlay.set(0, 0, 10);
      data[1][0] = 5; // committed change the overlay does not hold
      refreshAll();

      // This test overlay takes every write; PendingChanges lets the summary sources through.
      expect(overlay.writes).toEqual([[3, 0, 9, 6]]);
      expect(overlay.sources).toEqual(['ColumnSummary.reset']);
    });
  });
});
