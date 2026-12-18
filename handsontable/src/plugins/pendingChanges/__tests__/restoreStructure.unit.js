import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges, ContextMenu, UndoRedo, AutoColumnSize } from 'handsontable/plugins';
import { isItemHidden } from '../../../utils/menu/menu/utils';
import plPL from '../../../i18n/languages/pl-PL';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(PendingChanges);
registerPlugin(ContextMenu);
registerPlugin(UndoRedo);
registerPlugin(AutoColumnSize);

const ROW_KEY = 'pending_changes_restore_row';
const COLUMN_KEY = 'pending_changes_restore_column';

describe('PendingChanges restoreRows() and restoreColumns()', () => {
  let container;
  let hot;

  const createGrid = (pendingChanges = true, settings = {}) => {
    hot = new Handsontable(container, {
      data: [['a', 'b', 'c'], ['d', 'e', 'f'], ['g', 'h', 'i']],
      contextMenu: true,
      undoRedo: true,
      pendingChanges,
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    });

    return hot.getPlugin('pendingChanges');
  };

  /**
   * Builds the context menu's items the way it does on open and returns the one with the key.
   *
   * @param {string} key The item key.
   * @returns {object|undefined}
   */
  const getMenuItem = (key) => {
    const contextMenu = hot.getPlugin('contextMenu');

    contextMenu.prepareMenuItems();

    return contextMenu.menu.menuItems.find(item => item.key === key);
  };

  /**
   * Answers whether the context menu shows the item for the current selection, through the predicate `Menu` uses.
   *
   * @param {string} key The item key.
   * @returns {boolean}
   */
  const isShown = key => isItemHidden(getMenuItem(key), hot);

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    container.remove();
  });

  describe('the API', () => {
    it('unmarks a row marked for removal', () => {
      const plugin = createGrid();

      hot.alter('remove_row', 1);

      expect(plugin.getChanges().removedRows).toEqual([1]);
      expect(hot.getCellMeta(1, 0).readOnly).toBe(true);

      expect(plugin.restoreRows([1])).toBe(true);

      expect(plugin.getChanges().removedRows).toEqual([]);
      expect(hot.getCellMeta(1, 0).readOnly).toBe(false);
      expect(plugin.hasChanges()).toBe(false);
      expect(hot.getCell(1, 0).classList.contains('htPendingRemoved')).toBe(false);
    });

    it('returns `false` and changes nothing for a row that is not marked', () => {
      const plugin = createGrid();

      hot.alter('remove_row', 1);

      expect(plugin.restoreRows([0, 7, -1])).toBe(false);
      expect(plugin.restoreRows([])).toBe(false);
      expect(plugin.getChanges().removedRows).toEqual([1]);
    });

    it('takes physical indexes, as `getChanges().removedRows` lists them', () => {
      const plugin = createGrid();

      hot.rowIndexMapper.setIndexesSequence([2, 1, 0]);
      // Visual row 0 is physical row 2.
      hot.alter('remove_row', 0);
      hot.alter('remove_row', 2);

      expect(plugin.getChanges().removedRows).toEqual([0, 2]);
      expect(plugin.restoreRows([2])).toBe(true);
      expect(plugin.getChanges().removedRows).toEqual([0]);
    });

    it('restores everything with `restoreRows(getChanges().removedRows)`', () => {
      const plugin = createGrid();

      hot.alter('remove_row', 0);
      hot.alter('remove_row', 2);

      expect(plugin.restoreRows(plugin.getChanges().removedRows)).toBe(true);
      expect(plugin.hasChanges()).toBe(false);
    });

    it('brings back the edits the row held before it was marked', () => {
      const plugin = createGrid();

      hot.setDataAtCell(1, 0, 'x');
      hot.alter('remove_row', 1);

      expect(plugin.getChanges().cells).toEqual([]);

      plugin.restoreRows([1]);

      expect(plugin.getChanges().cells.map(cell => cell.newValue)).toEqual(['x']);
      expect(hot.getDataAtCell(1, 0)).toBe('x');
    });

    it('shows a row again that `removed: "hide"` hid', () => {
      const plugin = createGrid({ removed: 'hide' });

      hot.alter('remove_row', 1);

      expect(hot.rowIndexMapper.isHidden(1)).toBe(true);

      plugin.restoreRows(plugin.getChanges().removedRows);

      expect(hot.rowIndexMapper.isHidden(1)).toBe(false);
      expect(plugin.hasChanges()).toBe(false);
    });

    it('makes a row both inserted and marked an inserted row again', () => {
      const plugin = createGrid();

      hot.alter('insert_row_below', 2);
      hot.alter('remove_row', 3);

      expect(plugin.getChanges().insertedRows).toEqual([]);

      expect(plugin.restoreRows([3])).toBe(true);

      expect(plugin.getChanges().insertedRows).toEqual([3]);
      expect(plugin.getChanges().removedRows).toEqual([]);
    });

    it('unmarks a column marked for removal', () => {
      const plugin = createGrid();

      hot.alter('remove_col', 1);

      expect(plugin.restoreColumns([1])).toBe(true);
      expect(plugin.getChanges().removedColumns).toEqual([]);
      expect(hot.getCellMeta(0, 1).readOnly).toBe(false);
      expect(plugin.hasChanges()).toBe(false);
    });

    it('does not take a row index for a column, nor the other way round', () => {
      const plugin = createGrid();

      hot.alter('remove_col', 1);

      expect(plugin.restoreRows([1])).toBe(false);
      expect(plugin.getChanges().removedColumns).toEqual([1]);
    });

    it('returns `false` while the plugin is disabled', () => {
      const plugin = createGrid(false);

      expect(plugin.restoreRows([0])).toBe(false);
      expect(plugin.restoreColumns([0])).toBe(false);
    });

    it('keeps the edits of a marked row a commit carried over, and restoring the row makes them pending again', () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
      const data = [['a', 'b', 'c'], ['d', 'e', 'f'], ['g', 'h', 'i']];
      const plugin = createGrid(true, {
        data,
        beforeRemoveRow: (index, amount, rows, source) => (source === 'pendingChanges.commit' ? false : undefined),
      });

      hot.setDataAtCell(0, 0, 'A');
      hot.setDataAtCell(1, 0, 'D');
      hot.alter('remove_row', 0);

      expect(plugin.commit()).toBe(true);
      expect(data[1][0]).toBe('D');
      expect(data[0][0]).toBe('a');
      expect(plugin.getChanges().removedRows).toEqual([0]);

      expect(plugin.restoreRows([0])).toBe(true);
      expect(hot.getDataAtCell(0, 0)).toBe('A');
      expect(plugin.getChanges().cells).toEqual([
        expect.objectContaining({ physicalRow: 0, prop: 0, oldValue: 'a', newValue: 'A' }),
      ]);

      expect(plugin.commit()).toBe(true);
      expect(data[0][0]).toBe('A');
      warn.mockRestore();
    });

    it('unmarks a mark a commit carried over', () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
      const plugin = createGrid(true, {
        beforeRemoveRow: (index, amount, rows, source) => (source === 'pendingChanges.commit' ? false : undefined),
      });

      hot.alter('remove_row', 1);
      plugin.commit();

      expect(plugin.getChanges().removedRows).toEqual([1]);
      expect(plugin.restoreRows([1])).toBe(true);
      expect(plugin.hasChanges()).toBe(false);

      // The carried list forgets it: an undo does not put the mark back as a carried one.
      hot.setDataAtCell(0, 0, 'x');
      hot.getPlugin('undoRedo').undo();

      expect(plugin.getChanges().removedRows).toEqual([]);
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('were not removed'));
      warn.mockRestore();
    });
  });

  describe('undo', () => {
    it('is one undo step, and redo restores again', () => {
      const plugin = createGrid();
      const undoRedo = hot.getPlugin('undoRedo');

      hot.alter('remove_row', 0);
      hot.alter('remove_row', 1);
      plugin.restoreRows([0, 1]);

      undoRedo.undo();

      expect(plugin.getChanges().removedRows).toEqual([0, 1]);
      expect(hot.getCellMeta(1, 0).readOnly).toBe(true);

      undoRedo.redo();

      expect(plugin.getChanges().removedRows).toEqual([]);
      expect(hot.getCellMeta(1, 0).readOnly).toBe(false);
    });

    it('joins the session step group: one commit step takes it in', () => {
      const data = [['a'], ['b'], ['c']];
      const plugin = createGrid(true, { data });
      const undoRedo = hot.getPlugin('undoRedo');

      hot.setDataAtCell(0, 0, 'x');
      hot.alter('remove_row', 1);
      hot.alter('remove_row', 2);
      plugin.restoreRows([2]);
      plugin.commit();

      expect(data).toEqual([['x'], ['c']]);

      undoRedo.undo();

      expect(data).toEqual([['a'], ['b'], ['c']]);
      expect(plugin.hasChanges()).toBe(false);
      expect(undoRedo.isUndoAvailable()).toBe(false);
    });

    it('is removed with the session steps by a discard', () => {
      const plugin = createGrid();
      const undoRedo = hot.getPlugin('undoRedo');

      hot.setDataAtCell(0, 0, 'x');
      hot.alter('remove_row', 1);
      plugin.restoreRows([1]);
      plugin.discard();

      expect(undoRedo.isUndoAvailable()).toBe(false);
      expect(undoRedo.isRedoAvailable()).toBe(false);
    });

    it('closes the step group when nothing is pending anymore', () => {
      const plugin = createGrid();
      const undoRedo = hot.getPlugin('undoRedo');

      hot.alter('remove_row', 1);
      plugin.restoreRows([1]);
      // Not pending, so an ordinary step no later discard removes.
      hot.setCellMeta(0, 0, 'className', 'x');
      hot.setDataAtCell(2, 0, 'y');
      plugin.discard();

      expect(undoRedo.isUndoAvailable()).toBe(true);

      undoRedo.undo();

      expect(hot.getCellMeta(0, 0).className).toBeUndefined();
    });
  });

  describe('the context menu', () => {
    it('offers "Restore row" only while the selection touches a marked row', () => {
      createGrid();
      hot.alter('remove_row', 1);

      hot.selectCell(1, 0);
      expect(isShown(ROW_KEY)).toBe(true);

      hot.selectCell(0, 0);
      expect(isShown(ROW_KEY)).toBe(false);

      hot.selectCell(0, 0, 2, 0);
      expect(isShown(ROW_KEY)).toBe(true);
    });

    it('is hidden with nothing marked, and absent while the plugin is disabled', () => {
      createGrid();
      hot.selectCell(0, 0);

      expect(isShown(ROW_KEY)).toBe(false);
      expect(isShown(COLUMN_KEY)).toBe(false);

      hot.updateSettings({ pendingChanges: false });

      expect(getMenuItem(ROW_KEY)).toBeUndefined();
      expect(getMenuItem(COLUMN_KEY)).toBeUndefined();
    });

    it('restores the marked rows of the selection, in one step', () => {
      const plugin = createGrid();

      hot.alter('remove_row', 0);
      hot.alter('remove_row', 2);
      hot.selectCell(0, 0, 1, 0);
      hot.getPlugin('contextMenu').executeCommand(ROW_KEY);

      expect(plugin.getChanges().removedRows).toEqual([2]);

      hot.getPlugin('undoRedo').undo();

      expect(plugin.getChanges().removedRows).toEqual([0, 2]);
    });

    it('names one row and several rows', () => {
      createGrid();
      hot.alter('remove_row', 0);
      hot.alter('remove_row', 1);

      hot.selectCell(0, 0);
      expect(getMenuItem(ROW_KEY).name.call(hot)).toBe('Restore row');

      hot.selectCell(0, 0, 2, 0);
      expect(getMenuItem(ROW_KEY).name.call(hot)).toBe('Restore rows');
    });

    it('offers "Restore column" for a marked column and restores it', () => {
      const plugin = createGrid();

      hot.alter('remove_col', 2);

      hot.selectCell(0, 0);
      expect(isShown(COLUMN_KEY)).toBe(false);

      hot.selectCell(0, 1, 0, 2);
      expect(isShown(COLUMN_KEY)).toBe(true);
      expect(isShown(ROW_KEY)).toBe(false);
      expect(getMenuItem(COLUMN_KEY).name.call(hot)).toBe('Restore column');

      hot.getPlugin('contextMenu').executeCommand(COLUMN_KEY);

      expect(plugin.getChanges().removedColumns).toEqual([]);
    });

    it('reads a whole-column selection without walking past the marked rows it touches', () => {
      createGrid();
      hot.alter('remove_row', 2);

      hot.selectColumns(0);

      expect(isShown(ROW_KEY)).toBe(true);
    });

    it('offers a row inserted and then marked, which no list of the change set names', () => {
      const plugin = createGrid();

      hot.alter('insert_row_below', 2);
      hot.alter('remove_row', 3);
      hot.selectCell(3, 0);

      expect(isShown(ROW_KEY)).toBe(true);

      hot.getPlugin('contextMenu').executeCommand(ROW_KEY);

      expect(plugin.getChanges().insertedRows).toEqual([3]);
    });

    it('is never offered in `removed: "hide"`, also for a selection around a hidden mark', () => {
      createGrid({ removed: 'hide' });
      hot.alter('remove_row', 1);

      hot.selectCell(0, 0, 2, 2);

      expect(isShown(ROW_KEY)).toBe(false);
    });

    it('uses the language of the grid', () => {
      Handsontable.languages.registerLanguageDictionary(plPL);
      createGrid(true, { language: 'pl-PL' });
      hot.alter('remove_row', 0);
      hot.selectCell(0, 0);

      expect(getMenuItem(ROW_KEY).name.call(hot)).toBe('Przywróć wiersz');
    });
  });
});
