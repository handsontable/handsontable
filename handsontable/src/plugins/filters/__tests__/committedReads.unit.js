import Handsontable from 'handsontable/base';
import { registerPlugin, Filters, PendingChanges } from 'handsontable/plugins';
import { registerCellType, CheckboxCellType } from 'handsontable/cellTypes';
import { AutoColumnSize } from 'handsontable/plugins/autoColumnSize';
import { DropdownMenu } from 'handsontable/plugins/dropdownMenu';
import { HiddenRows } from 'handsontable/plugins/hiddenRows';
import { createMapOverlay } from '../../../../test/helpers/valueOverlay';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerCellType(CheckboxCellType);
registerPlugin(AutoColumnSize);
registerPlugin(HiddenRows);
registerPlugin(Filters);
registerPlugin(DropdownMenu);
registerPlugin(PendingChanges);

describe('Filters read the committed values', () => {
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

  /**
   * @param {object} [settings] Extra grid settings.
   * @returns {Handsontable}
   */
  function createGrid(settings = {}) {
    return new Handsontable(container, {
      data: [['a'], ['b'], ['c']],
      filters: true,
      dropdownMenu: true,
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    });
  }

  /**
   * @param {number} column Visual column index.
   * @returns {Array} The values the "filter by value" list is built from.
   */
  function valueList(column) {
    return hot.getPlugin('filters')._getValueListDataAtColumn(column).map(({ value }) => value);
  }

  describe('with a value overlay', () => {
    it('keeps a row whose committed value passes the condition', () => {
      const overlay = createMapOverlay();

      hot = createGrid();
      hot._setValueOverlay(overlay);
      overlay.set(0, 0, 'zzz');

      const filters = hot.getPlugin('filters');

      filters.addCondition(0, 'eq', ['a']);
      filters.filter();

      expect(hot.getDataAtCol(0)).toEqual(['zzz']);
      expect(overlay.readsCommitted).toHaveBeenCalledWith('filter');
    });

    it('evaluates pending values when the overlay keeps filters on them', () => {
      const overlay = createMapOverlay({ readsCommitted: () => false });

      hot = createGrid();
      hot._setValueOverlay(overlay);
      overlay.set(0, 0, 'zzz');

      const filters = hot.getPlugin('filters');

      filters.addCondition(0, 'eq', ['a']);
      filters.filter();

      expect(hot.countRows()).toBe(0);
    });

    it('lists the committed values for a column without conditions', () => {
      const overlay = createMapOverlay();

      hot = createGrid();
      hot._setValueOverlay(overlay);
      overlay.set(1, 0, 'zzz');

      expect(valueList(0)).toEqual(['a', 'b', 'c']);
      expect(overlay.readsCommitted).toHaveBeenCalledWith('filter');
    });

    it('lists the committed values for a column with conditions', () => {
      const overlay = createMapOverlay();

      hot = createGrid({ data: [['a', 1], ['b', 2], ['c', 3]] });
      hot._setValueOverlay(overlay);
      overlay.set(1, 0, 'zzz');
      hot.getPlugin('filters').addCondition(0, 'neq', ['c']);

      expect(valueList(0)).toEqual(['a', 'b', 'c']);
    });

    it('lists the committed values the earlier columns\' conditions leave', () => {
      const overlay = createMapOverlay();

      hot = createGrid({ data: [['a', 'x'], ['b', 'y'], ['a', 'w']] });

      const filters = hot.getPlugin('filters');

      hot._setValueOverlay(overlay);
      // Column 0 is filtered first, column 1 second: the column 1 list holds the rows column 0 keeps.
      overlay.set(1, 0, 'a'); // committed 'b' fails `eq a`, pending 'a' would pass
      overlay.set(2, 1, 'z'); // committed 'w' is listed, not the pending 'z'
      filters.addCondition(0, 'eq', ['a']);
      filters.addCondition(1, 'neq', ['q']);

      // Pending values would give ['x', 'y', 'z'].
      expect(valueList(1)).toEqual(['x', 'w']);
    });

    it('asks the overlay once per column read, not once per cell', () => {
      const overlay = createMapOverlay();
      const rows = 50;

      hot = createGrid({ data: Array.from({ length: rows }, (_, row) => [`v${row % 5}`]) });
      hot._setValueOverlay(overlay);

      const filters = hot.getPlugin('filters');
      const readColumn = jest.spyOn(filters, '_readColumn');

      filters.addCondition(0, 'eq', ['v1']);
      filters.filter();

      expect(hot.countRows()).toBe(rows / 5);
      expect(readColumn).toHaveBeenCalled();
      expect(overlay.readsCommitted).toHaveBeenCalledTimes(readColumn.mock.calls.length);
      expect(overlay.readsCommitted.mock.calls.length).toBeLessThan(rows);
    });
  });

  describe('with PendingChanges', () => {
    it('hides a row whose pending value passes and whose committed value fails', () => {
      hot = createGrid({ pendingChanges: true });
      hot.setDataAtCell(1, 0, 'a'); // committed 'b'

      const filters = hot.getPlugin('filters');

      filters.addCondition(0, 'eq', ['a']);
      filters.filter();

      expect(hot.getDataAtCol(0)).toEqual(['a']);
      expect(hot.toPhysicalRow(0)).toBe(0);
      expect(hot.getPlugin('pendingChanges').hasChanges()).toBe(true);
    });

    it('keeps a row visible whose pending value fails and whose committed value passes', () => {
      hot = createGrid({ pendingChanges: true });
      hot.setDataAtCell(0, 0, 'x'); // committed 'a'

      const filters = hot.getPlugin('filters');

      filters.addCondition(0, 'eq', ['a']);
      filters.filter();

      expect(hot.getDataAtCol(0)).toEqual(['x']);
    });

    it('lists the committed value, not the pending one, in the "filter by value" list', () => {
      hot = createGrid({ pendingChanges: true });
      hot.setDataAtCell(2, 0, 'new');

      expect(valueList(0)).toEqual(['a', 'b', 'c']);
    });
  });
});
