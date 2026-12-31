import Handsontable from 'handsontable/base';
import {
  registerPlugin, PendingChanges, ContextMenu, DropdownMenu, UndoRedo, ColumnSorting, HiddenColumns, AutoColumnSize,
} from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';
import { CELL_DESCRIPTION_ID_PREFIX } from '../../../helpers/a11y';
import { announce } from '../../../utils/a11yAnnouncer';
import { isItemHidden } from '../../../utils/menu/menu/utils';
import plPL from '../../../i18n/languages/pl-PL';
import { createFormulasGrid, expectEngineToMatchGrid } from './formulasGrid';

jest.mock('../../../utils/a11yAnnouncer', () => {
  const actual = jest.requireActual('../../../utils/a11yAnnouncer');

  return { ...actual, announce: jest.fn(actual.announce) };
});

registerPlugin(PendingChanges);
registerPlugin(ContextMenu);
registerPlugin(DropdownMenu);
registerPlugin(AutoColumnSize);
registerPlugin(UndoRedo);
registerPlugin(ColumnSorting);
registerPlugin(HiddenColumns);

const REVERT_KEY = 'pending_changes_revert_cell';
const nextTask = () => new Promise(resolve => setTimeout(resolve, 0));

describe('PendingChanges discardCells() and the "Revert change" menu item', () => {
  let container;
  let hot;
  let data;

  const createGrid = (settings = {}) => {
    data = settings.data ?? [['a', 'b', 'c'], ['d', 'e', 'f'], ['g', 'h', 'i']];
    hot = new Handsontable(container, {
      contextMenu: true,
      undoRedo: true,
      pendingChanges: true,
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
      data,
    });

    return hot.getPlugin('pendingChanges');
  };

  const getMenuItem = (key) => {
    const contextMenu = hot.getPlugin('contextMenu');

    contextMenu.prepareMenuItems();

    return contextMenu.menu.menuItems.find(item => item.key === key);
  };

  // `isItemHidden()` answers `true` when the menu SHOWS the item (it is the filter `Menu` keeps items with).
  const isShown = () => isItemHidden(getMenuItem(REVERT_KEY), hot);

  const descriptionOf = (row, column) => (hot.getCell(row, column).getAttribute('aria-describedby') ?? '')
    .split(' ')
    .filter(id => id.startsWith(CELL_DESCRIPTION_ID_PREFIX))
    .map(id => hot.rootElement.querySelector(`[id="${id}"]`)?.textContent ?? '');

  const isDecorated = (row, column) => hot.getCell(row, column).classList.contains('htPendingCell');

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    announce.mockClear();
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    container.remove();
  });

  describe('the API', () => {
    it('reverts one cell and keeps the rest of the session pending', () => {
      const plugin = createGrid();

      hot.setDataAtCell(0, 0, 'x');
      hot.setDataAtCell(1, 1, 'y');

      expect(plugin.discardCells([{ physicalRow: 0, prop: 0 }])).toBe(true);

      expect(hot.getDataAtCell(0, 0)).toBe('a');
      expect(plugin.isCellChanged(0, 0)).toBe(false);
      expect(plugin.isCellChanged(1, 1)).toBe(true);
      expect(plugin.getChanges().cells.map(({ physicalRow, prop }) => [physicalRow, prop])).toEqual([[1, 1]]);
      // Nothing was written to the data.
      expect(data[0][0]).toBe('a');
      expect(data[1][1]).toBe('e');
    });

    it('takes the entries of `getChanges().cells` as they are', () => {
      const plugin = createGrid();

      hot.setDataAtCell([[0, 0, 'x'], [2, 2, 'z']]);

      expect(plugin.discardCells(plugin.getChanges().cells)).toBe(true);
      expect(plugin.hasChanges()).toBe(false);
      expect(hot.getData()).toEqual([['a', 'b', 'c'], ['d', 'e', 'f'], ['g', 'h', 'i']]);
    });

    it('names a cell by its physical row, so a sort does not make it revert another record', () => {
      const plugin = createGrid({
        data: [[3, 'c'], [1, 'a'], [2, 'b']],
        columnSorting: { initialConfig: { column: 0, sortOrder: 'asc' } },
      });

      // Visual row 0 is physical row 1 (value 1).
      hot.setDataAtCell(0, 1, 'A');
      hot.setDataAtCell(2, 1, 'C');

      expect(plugin.discardCells([{ physicalRow: 1, prop: 1 }])).toBe(true);
      expect(hot.getDataAtCell(0, 1)).toBe('a');
      expect(hot.getDataAtCell(2, 1)).toBe('C');
    });

    it('works with object data and string props', () => {
      const plugin = createGrid({
        data: [{ name: 'Ann', age: 30 }, { name: 'Bob', age: 40 }],
        columns: [{ data: 'name' }, { data: 'age' }],
      });

      hot.setDataAtCell(1, 0, 'Bobby');

      expect(plugin.discardCells([{ physicalRow: 1, prop: 'name' }])).toBe(true);
      expect(hot.getDataAtCell(1, 0)).toBe('Bob');
    });

    it('returns `false` and changes nothing for a cell that holds no pending value', () => {
      const plugin = createGrid();

      hot.setDataAtCell(0, 0, 'x');

      expect(plugin.discardCells([{ physicalRow: 1, prop: 1 }])).toBe(false);
      expect(plugin.isCellChanged(0, 0)).toBe(true);
    });

    it('skips cells out of range and malformed entries', () => {
      const plugin = createGrid();

      hot.setDataAtCell(0, 0, 'x');

      expect(plugin.discardCells([
        { physicalRow: 99, prop: 0 },
        { physicalRow: -1, prop: 0 },
        { physicalRow: 0.5, prop: 0 },
        { physicalRow: 0, prop: 42 },
        null,
        'cell',
      ])).toBe(false);
      expect(plugin.discardCells(null)).toBe(false);
      expect(plugin.isCellChanged(0, 0)).toBe(true);
    });

    it('skips a cell of an inserted row: the row is reverted as a whole', () => {
      const plugin = createGrid();

      hot.alter('insert_row_below', 2);
      hot.setDataAtCell(3, 0, 'new');

      expect(plugin.discardCells([{ physicalRow: 3, prop: 0 }])).toBe(false);
      expect(plugin.getChanges().insertedCells).toHaveLength(1);
      expect(hot.getDataAtCell(3, 0)).toBe('new');
    });

    it('skips a cell of a row marked for removal', () => {
      const plugin = createGrid();

      hot.setDataAtCell(1, 0, 'x');
      hot.alter('remove_row', 1);

      expect(plugin.discardCells([{ physicalRow: 1, prop: 0 }])).toBe(false);

      // The edit made before the mark is still there when the mark goes.
      plugin.restoreRows([1]);

      expect(plugin.isCellChanged(1, 0)).toBe(true);
    });

    it('skips a cell of an inserted column', () => {
      const plugin = createGrid();

      hot.alter('insert_col_end', 2);
      hot.setDataAtCell(0, 3, 'new');

      expect(plugin.discardCells([{ physicalRow: 0, prop: 3 }])).toBe(false);
      expect(hot.getDataAtCell(0, 3)).toBe('new');
    });

    it('reverts what it can when the list mixes revertible and skipped cells', () => {
      const plugin = createGrid();

      hot.setDataAtCell([[0, 0, 'x'], [0, 1, 'y']]);

      const cells = [{ physicalRow: 0, prop: 0 }, { physicalRow: 2, prop: 2 }, { physicalRow: 0, prop: 0 }];

      expect(plugin.discardCells(cells)).toBe(true);
      expect(plugin.getChanges().cells.map(({ prop }) => prop)).toEqual([1]);
    });

    it('returns `false` while the plugin is disabled', () => {
      const plugin = createGrid({ pendingChanges: false });

      expect(plugin.discardCells([{ physicalRow: 0, prop: 0 }])).toBe(false);
    });

    it('returns `false` while a change waits for its validator', async() => {
      const plugin = createGrid({
        columns: [{ validator: (value, callback) => setTimeout(() => callback(true), 0) }, {}, {}],
      });

      hot.setDataAtCell(0, 1, 'y');
      hot.setDataAtCell(0, 0, 'x');

      expect(plugin.hasPendingValidations()).toBe(true);
      expect(plugin.discardCells([{ physicalRow: 0, prop: 1 }])).toBe(false);

      await nextTask();
      await nextTask();

      expect(plugin.discardCells([{ physicalRow: 0, prop: 1 }])).toBe(true);
    });

    it('fires no `afterChange`, and does not run the column\'s `valueSetter` or `beforeChange`', () => {
      const valueSetter = jest.fn(value => `${value}!`);
      const plugin = createGrid({ columns: [{ valueSetter }, {}, {}] });

      hot.setDataAtCell(0, 0, 'x');
      expect(hot.getDataAtCell(0, 0)).toBe('x!');

      const afterChange = jest.fn();
      const beforeChange = jest.fn();

      hot.addHook('afterChange', afterChange);
      hot.addHook('beforeChange', beforeChange);
      valueSetter.mockClear();

      plugin.discardCells([{ physicalRow: 0, prop: 0 }]);

      expect(hot.getDataAtCell(0, 0)).toBe('a');
      expect(data[0][0]).toBe('a');
      expect(valueSetter).not.toHaveBeenCalled();
      expect(beforeChange).not.toHaveBeenCalled();
      expect(afterChange).not.toHaveBeenCalled();
    });

    it('fires `afterUpdateChanges` once, with the new counts', () => {
      const plugin = createGrid();
      const afterUpdateChanges = jest.fn();

      hot.setDataAtCell([[0, 0, 'x'], [1, 0, 'y'], [2, 0, 'z']]);
      hot.addHook('afterUpdateChanges', afterUpdateChanges);

      plugin.discardCells([{ physicalRow: 0, prop: 0 }, { physicalRow: 1, prop: 0 }]);

      expect(afterUpdateChanges).toHaveBeenCalledTimes(1);
      expect(afterUpdateChanges.mock.calls[0][0]).toEqual(expect.objectContaining({ hasChanges: true, cells: 1 }));
    });

    it('announces the revert politely, one and many', () => {
      const plugin = createGrid({ ariaTags: true });

      hot.setDataAtCell([[0, 0, 'x'], [1, 0, 'y'], [2, 0, 'z']]);
      announce.mockClear();

      plugin.discardCells([{ physicalRow: 0, prop: 0 }]);
      expect(announce).toHaveBeenCalledWith('1 change reverted', 'polite');

      plugin.discardCells([{ physicalRow: 1, prop: 0 }, { physicalRow: 2, prop: 0 }]);
      expect(announce).toHaveBeenCalledWith('2 changes reverted', 'polite');
      expect(announce).toHaveBeenCalledTimes(2);
    });

    it('announces nothing when nothing was reverted', () => {
      const plugin = createGrid({ ariaTags: true });

      hot.setDataAtCell(0, 0, 'x');
      announce.mockClear();
      plugin.discardCells([{ physicalRow: 1, prop: 1 }]);

      expect(announce).not.toHaveBeenCalled();
    });

    it('keeps the session open, so a later commit writes the other cells only', () => {
      const plugin = createGrid();

      hot.setDataAtCell([[0, 0, 'x'], [1, 1, 'y']]);
      plugin.discardCells([{ physicalRow: 0, prop: 0 }]);
      plugin.commit();

      expect(data).toEqual([['a', 'b', 'c'], ['d', 'y', 'f'], ['g', 'h', 'i']]);
    });

    it('reverts to the value a bypass write made the committed one', () => {
      const plugin = createGrid();

      hot.setDataAtCell(0, 0, 'x');
      hot.setDataAtCell(0, 0, 'server', 'pendingChanges.bypass');
      plugin.discardCells([{ physicalRow: 0, prop: 0 }]);

      expect(hot.getDataAtCell(0, 0)).toBe('server');
      expect(plugin.hasChanges()).toBe(false);
    });
  });

  describe('undo and redo', () => {
    it('is one undo step: undo makes the values pending again, redo reverts again', () => {
      const plugin = createGrid();
      const undoRedo = hot.getPlugin('undoRedo');

      hot.setDataAtCell([[0, 0, 'x'], [1, 1, 'y']]);
      plugin.discardCells([{ physicalRow: 0, prop: 0 }, { physicalRow: 1, prop: 1 }]);

      expect(plugin.hasChanges()).toBe(false);

      undoRedo.undo();

      expect(hot.getDataAtCell(0, 0)).toBe('x');
      expect(hot.getDataAtCell(1, 1)).toBe('y');
      expect(plugin.isCellChanged(0, 0)).toBe(true);
      expect(plugin.isCellChanged(1, 1)).toBe(true);
      expect(data[0][0]).toBe('a');

      undoRedo.redo();

      expect(hot.getDataAtCell(0, 0)).toBe('a');
      expect(hot.getDataAtCell(1, 1)).toBe('e');
      expect(plugin.hasChanges()).toBe(false);
      expect(data[1][1]).toBe('e');
    });

    it('records no step when nothing was reverted', () => {
      const plugin = createGrid();
      const undoRedo = hot.getPlugin('undoRedo');

      hot.setDataAtCell(0, 0, 'x');
      plugin.discardCells([{ physicalRow: 1, prop: 1 }]);
      undoRedo.undo();

      // The one undo took the edit back.
      expect(plugin.hasChanges()).toBe(false);
      expect(undoRedo.isUndoAvailable()).toBe(false);
    });

    it('joins the session step group while something stays pending: one commit step takes it in', () => {
      const plugin = createGrid();
      const undoRedo = hot.getPlugin('undoRedo');

      hot.setDataAtCell(0, 0, 'x');
      hot.setDataAtCell(1, 1, 'y');
      plugin.discardCells([{ physicalRow: 0, prop: 0 }]);
      plugin.commit();

      expect(data[1][1]).toBe('y');

      undoRedo.undo();

      expect(data[1][1]).toBe('e');
      expect(plugin.hasChanges()).toBe(false);
      expect(undoRedo.isUndoAvailable()).toBe(false);
    });

    it('is removed with the session steps by a discard', () => {
      const plugin = createGrid();
      const undoRedo = hot.getPlugin('undoRedo');

      hot.setDataAtCell(0, 0, 'x');
      hot.setDataAtCell(1, 1, 'y');
      plugin.discardCells([{ physicalRow: 0, prop: 0 }]);
      plugin.discard();

      expect(undoRedo.isUndoAvailable()).toBe(false);
      expect(undoRedo.isRedoAvailable()).toBe(false);
    });

    it('closes the step group when it leaves nothing pending, as typing the committed value back does', () => {
      const plugin = createGrid();
      const undoRedo = hot.getPlugin('undoRedo');

      hot.setDataAtCell(0, 0, 'x');
      plugin.discardCells([{ physicalRow: 0, prop: 0 }]);
      // Not pending, so an ordinary step no later discard removes.
      hot.setCellMeta(0, 0, 'className', 'kept');
      hot.setDataAtCell(2, 0, 'z');
      plugin.discard();

      expect(undoRedo.isUndoAvailable()).toBe(true);

      undoRedo.undo();

      expect(hot.getCellMeta(0, 0).className).toBeUndefined();

      // The revert step and the edit step stay below it: undoing them brings the edit back.
      undoRedo.undo();

      expect(hot.getDataAtCell(0, 0)).toBe('x');
      expect(plugin.isCellChanged(0, 0)).toBe(true);
    });

    it('reopens the group on undo, so a commit after it is one step back to before the session', () => {
      const plugin = createGrid();
      const undoRedo = hot.getPlugin('undoRedo');

      hot.setDataAtCell(0, 0, 'x');
      plugin.discardCells([{ physicalRow: 0, prop: 0 }]);
      undoRedo.undo();
      plugin.commit();

      expect(data[0][0]).toBe('x');

      undoRedo.undo();

      expect(data[0][0]).toBe('a');
      expect(undoRedo.isUndoAvailable()).toBe(false);
    });
  });

  describe('validation', () => {
    it('takes the invalid mark off a cell whose invalid pending value it reverted', async() => {
      const validator = jest.fn((value, callback) => callback(value !== 'bad'));
      const plugin = createGrid({ columns: [{ validator }, {}, {}] });

      hot.setDataAtCell(0, 0, 'bad');
      await nextTask();

      expect(hot.getCellMeta(0, 0).valid).toBe(false);
      expect(hot.getCell(0, 0).classList.contains('htInvalid')).toBe(true);

      validator.mockClear();
      plugin.discardCells([{ physicalRow: 0, prop: 0 }]);
      await nextTask();

      expect(validator).toHaveBeenCalledTimes(1);
      expect(validator.mock.calls[0][0]).toBe('a');
      expect(hot.getCellMeta(0, 0).valid).toBe(true);
      expect(hot.getCell(0, 0).classList.contains('htInvalid')).toBe(false);
      expect(hot.getCell(0, 0).hasAttribute('aria-invalid')).toBe(false);
    });

    it('does not validate a cell whose pending value was valid', async() => {
      const validator = jest.fn((value, callback) => callback(true));
      const plugin = createGrid({ columns: [{ validator }, {}, {}] });

      hot.setDataAtCell(0, 0, 'ok');
      await nextTask();
      validator.mockClear();

      plugin.discardCells([{ physicalRow: 0, prop: 0 }]);
      await nextTask();

      expect(validator).not.toHaveBeenCalled();
    });
  });

  describe('the decoration', () => {
    it.each([['viewport'], ['onChange']])('takes the decoration and the description off (renderMode %s)', (renderMode) => {
      const plugin = createGrid({ renderMode, pendingChanges: { showPrevious: true } });

      hot.setDataAtCell([[0, 0, 'x'], [0, 1, 'y']]);

      expect(isDecorated(0, 0)).toBe(true);
      expect(descriptionOf(0, 0)).toEqual(['unsaved change']);

      plugin.discardCells([{ physicalRow: 0, prop: 0 }]);

      expect(isDecorated(0, 0)).toBe(false);
      expect(descriptionOf(0, 0)).toEqual([]);
      expect(hot.getCell(0, 0).querySelector('del')).toBeNull();
      expect(hot.getCell(0, 0).textContent).toBe('a');
      expect(isDecorated(0, 1)).toBe(true);
    });

    it('repaints a declared dependent under renderMode onChange', () => {
      const plugin = createGrid({
        renderMode: 'onChange',
        data: [{ qty: 2, price: 10, total: null }, { qty: 3, price: 5, total: null }],
        columns: [{ data: 'qty' }, { data: 'price' }, {
          data: 'total',
          readOnly: true,
          dependsOn: ['qty', 'price'],
          valueGetter(value, row) {
            return this.getDataAtRowProp(row, 'qty') * this.getDataAtRowProp(row, 'price');
          },
        }],
        pendingChanges: { showImpact: true },
      });

      hot.setDataAtCell(1, 1, 7);
      expect(plugin.getChanges().affected).toHaveLength(1);

      const markCellChanged = jest.spyOn(hot, 'markCellChanged');

      plugin.discardCells([{ physicalRow: 1, prop: 'price' }]);

      // The dependent's value changes with no write of its own, which `renderMode: 'onChange'` cannot see.
      expect(markCellChanged).toHaveBeenCalledWith(1, 2);
      expect(hot.getDataAtCell(1, 2)).toBe(15);
      expect(plugin.getChanges().affected).toEqual([]);
    });
  });

  describe('formulas', () => {
    let grid;

    afterEach(() => {
      grid?.destroy();
      grid = null;
    });

    it('puts the committed values back into the engine, so the dependents read them', () => {
      grid = createFormulasGrid();

      grid.hot.setDataAtCell(0, 0, 5);
      grid.hot.setDataAtCell(1, 0, 50);

      expect(grid.hot.getDataAtCell(0, 2)).toBe(7);
      expect(grid.hot.getDataAtCell(1, 2)).toBe(55);

      expect(grid.pending.discardCells([{ physicalRow: 0, prop: 0 }])).toBe(true);

      expect(grid.hot.getDataAtCell(0, 0)).toBe(1);
      expect(grid.hot.getDataAtCell(0, 2)).toBe(3);
      expect(grid.hot.getDataAtCell(1, 2)).toBe(51);
      expect(grid.pending.isCellChanged(1, 0)).toBe(true);
      expectEngineToMatchGrid(grid);
    });

    it('reverts a pending formula to the committed formula text', () => {
      grid = createFormulasGrid();

      grid.hot.setDataAtCell(0, 2, '=A1*100');
      expect(grid.hot.getDataAtCell(0, 2)).toBe(100);

      grid.pending.discardCells([{ physicalRow: 0, prop: 2 }]);

      expect(grid.hot.getSourceDataAtCell(0, 2)).toBe('=A1+B1');
      expect(grid.hot.getDataAtCell(0, 2)).toBe(3);
      expectEngineToMatchGrid(grid);
    });

    it('keeps the engine in step through undo and redo of the revert', () => {
      grid = createFormulasGrid({ undoRedo: true });

      grid.hot.setDataAtCell(0, 0, 5);
      grid.pending.discardCells([{ physicalRow: 0, prop: 0 }]);
      expectEngineToMatchGrid(grid);

      grid.hot.getPlugin('undoRedo').undo();

      expect(grid.hot.getDataAtCell(0, 2)).toBe(7);
      expectEngineToMatchGrid(grid);

      grid.hot.getPlugin('undoRedo').redo();

      expect(grid.hot.getDataAtCell(0, 2)).toBe(3);
      expectEngineToMatchGrid(grid);
    });

    it('drops the impact of the reverted cell on its formula dependents', () => {
      grid = createFormulasGrid({ pendingChanges: { showImpact: true } });

      grid.hot.setDataAtCell(0, 0, 5);
      grid.hot.setDataAtCell(0, 1, 6);

      expect(grid.pending.getChanges().affected.map(({ physicalRow, prop }) => [physicalRow, prop]))
        .toEqual([[0, 2], [1, 2]]);

      grid.pending.discardCells([{ physicalRow: 0, prop: 0 }]);

      expect(grid.pending.getChanges().affected.map(({ physicalRow, prop, oldValue, newValue }) => (
        [physicalRow, prop, oldValue, newValue]
      ))).toEqual([[0, 2, 3, 7]]);
      expectEngineToMatchGrid(grid);
    });
  });

  describe('the context menu', () => {
    it('offers "Revert change" only while the selection touches a changed cell', () => {
      createGrid();
      hot.setDataAtCell(1, 1, 'x');

      hot.selectCell(1, 1);
      expect(isShown()).toBe(true);

      hot.selectCell(0, 0);
      expect(isShown()).toBe(false);

      hot.selectCell(0, 0, 2, 2);
      expect(isShown()).toBe(true);
    });

    it('is hidden with nothing pending, and absent while the plugin is disabled', () => {
      createGrid();
      hot.selectCell(0, 0);

      expect(isShown()).toBe(false);

      hot.updateSettings({ pendingChanges: false });

      expect(getMenuItem(REVERT_KEY)).toBeUndefined();
    });

    it('is not in the dropdown menu defaults', () => {
      createGrid({ colHeaders: true, dropdownMenu: true });

      const dropdownMenu = hot.getPlugin('dropdownMenu');

      dropdownMenu.open({ left: 0, top: 0, width: 0, height: 0 });

      expect(dropdownMenu.menu.menuItems.map(item => item.key)).not.toContain(REVERT_KEY);
      expect(getMenuItem(REVERT_KEY)).toBeDefined();
    });

    it('sits next to the restore items', () => {
      createGrid();

      const contextMenu = hot.getPlugin('contextMenu');

      contextMenu.prepareMenuItems();

      const keys = contextMenu.menu.menuItems.map(item => item.key);

      expect(keys.indexOf(REVERT_KEY)).toBe(keys.indexOf('pending_changes_restore_column') + 1);
    });

    it('reverts the changed cells of the selection, in one step', () => {
      const plugin = createGrid();

      hot.setDataAtCell([[0, 0, 'x'], [1, 1, 'y'], [2, 2, 'z']]);
      hot.selectCell(0, 0, 1, 1);
      hot.getPlugin('contextMenu').executeCommand(REVERT_KEY);

      expect(hot.getDataAtCell(0, 0)).toBe('a');
      expect(hot.getDataAtCell(1, 1)).toBe('e');
      expect(plugin.isCellChanged(2, 2)).toBe(true);

      hot.getPlugin('undoRedo').undo();

      expect(hot.getDataAtCell(0, 0)).toBe('x');
      expect(hot.getDataAtCell(1, 1)).toBe('y');
    });

    it('reverts every layer of a multi-range selection', () => {
      const plugin = createGrid();

      hot.setDataAtCell([[0, 0, 'x'], [2, 2, 'z'], [1, 1, 'y']]);
      hot.selectCells([[0, 0], [2, 2]]);
      hot.getPlugin('contextMenu').executeCommand(REVERT_KEY);

      expect(plugin.getChanges().cells.map(({ physicalRow, prop }) => [physicalRow, prop])).toEqual([[1, 1]]);
    });

    it('names one change and several changes', () => {
      createGrid();
      hot.setDataAtCell([[0, 0, 'x'], [1, 0, 'y']]);

      hot.selectCell(0, 0);
      expect(getMenuItem(REVERT_KEY).name.call(hot)).toBe('Revert change');

      hot.selectCell(0, 0, 2, 0);
      expect(getMenuItem(REVERT_KEY).name.call(hot)).toBe('Revert changes');
    });

    it('offers the item and reverts a cell of a column named by a numeric string on array rows', () => {
      const plugin = createGrid({ columns: [{ data: '0' }, { data: '1' }, { data: '2' }] });

      hot.setDataAtCell(0, 1, 'X');

      // The store keys the cell by the index `1`, and `colToProp()` answers `'1'`.
      expect(plugin.getChanges().cells[0].prop).toBe(1);
      expect(plugin.isCellChanged(0, 1)).toBe(true);
      expect(plugin.getCommittedDataAtCell(0, 1)).toBe('b');
      expect(isDecorated(0, 1)).toBe(true);

      hot.selectCell(0, 1);

      expect(isShown()).toBe(true);

      getMenuItem(REVERT_KEY).callback.call(hot);

      expect(hot.getDataAtCell(0, 1)).toBe('b');
      expect(plugin.hasChanges()).toBe(false);
    });

    it('takes a numeric string prop of an array row in discardCells()', () => {
      const plugin = createGrid();

      hot.setDataAtCell(0, 1, 'X');

      expect(plugin.discardCells([{ physicalRow: 0, prop: '1' }])).toBe(true);
      expect(hot.getDataAtCell(0, 1)).toBe('b');
    });

    it('offers the item for a cell of an accessor column inside a selection larger than the store', () => {
      const rows = [{ a: 'a0', b: 'b0' }, { a: 'a1', b: 'b1' }, { a: 'a2', b: 'b2' }];
      const accessor = key => (row, value) => {
        if (value === undefined) {
          return row[key];
        }
        row[key] = value;

        return undefined;
      };
      const plugin = createGrid({ data: rows, columns: [{ data: accessor('a') }, { data: accessor('b') }] });

      hot.setDataAtCell(0, 1, 'X');
      hot.selectAll();

      expect(isShown()).toBe(true);

      getMenuItem(REVERT_KEY).callback.call(hot);

      expect(hot.getDataAtCell(0, 1)).toBe('b0');
      expect(plugin.hasChanges()).toBe(false);
    });

    it('reverts both pending cells of a row whose columns read through accessors of one factory', () => {
      const rows = [{ a: 'a0', b: 'b0' }, { a: 'a1', b: 'b1' }];
      // Both functions have the same source text: only the captured key differs.
      const accessor = key => (row, value) => {
        if (value === undefined) {
          return row[key];
        }
        row[key] = value;

        return undefined;
      };
      const plugin = createGrid({ data: rows, columns: [{ data: accessor('a') }, { data: accessor('b') }] });

      hot.setDataAtCell(0, 0, 'X');
      hot.setDataAtCell(0, 1, 'Y');
      hot.selectCell(0, 0, 0, 1);

      expect(getMenuItem(REVERT_KEY).name.call(hot)).toBe('Revert changes');

      getMenuItem(REVERT_KEY).callback.call(hot);

      expect(hot.getData()).toEqual([['a0', 'b0'], ['a1', 'b1']]);
      expect(plugin.hasChanges()).toBe(false);
    });

    it('reads a whole-column selection through the pending cells, not the rows', () => {
      const plugin = createGrid({ data: Array.from({ length: 1000 }, (_, row) => [row, `r${row}`]) });

      hot.setDataAtCell([[5, 1, 'x'], [900, 1, 'y'], [7, 0, 'z']]);

      const colToProp = jest.spyOn(hot, 'colToProp');

      hot.selectColumns(1);

      expect(isShown()).toBe(true);
      expect(getMenuItem(REVERT_KEY).name.call(hot)).toBe('Revert changes');
      // The store holds three cells: the walk goes over them, never over the thousand rows of the column.
      expect(colToProp.mock.calls.length).toBeLessThan(50);
      colToProp.mockRestore();

      hot.getPlugin('contextMenu').executeCommand(REVERT_KEY);

      expect(plugin.getChanges().cells.map(({ physicalRow, prop }) => [physicalRow, prop])).toEqual([[7, 0]]);
    });

    it('is not offered for a cell of an inserted or a marked row', () => {
      createGrid();

      hot.alter('insert_row_below', 2);
      hot.setDataAtCell(3, 0, 'new');
      hot.setDataAtCell(1, 0, 'x');
      hot.alter('remove_row', 1);

      hot.selectCell(3, 0);
      expect(isShown()).toBe(false);

      hot.selectCell(1, 0);
      expect(isShown()).toBe(false);
    });

    it('leaves out a changed cell of a hidden column, also for a selection around it', () => {
      const plugin = createGrid({ hiddenColumns: { columns: [1] } });

      hot.setDataAtCell(0, 1, 'x');
      hot.selectCell(0, 0, 0, 2);

      expect(isShown()).toBe(false);
      expect(plugin.isCellChanged(0, 1)).toBe(true);
    });

    it('follows the visual order of a sorted grid', () => {
      const plugin = createGrid({
        data: [[3, 'c'], [1, 'a'], [2, 'b']],
        columnSorting: { initialConfig: { column: 0, sortOrder: 'asc' } },
      });

      hot.setDataAtCell(0, 1, 'A');
      hot.setDataAtCell(1, 1, 'B');
      hot.selectCell(0, 1);
      hot.getPlugin('contextMenu').executeCommand(REVERT_KEY);

      expect(hot.getDataAtCell(0, 1)).toBe('a');
      expect(plugin.getChanges().cells.map(({ physicalRow }) => physicalRow)).toEqual([2]);
    });

    it('uses the language of the grid', () => {
      Handsontable.languages.registerLanguageDictionary(plPL);
      createGrid({ language: 'pl-PL' });
      hot.setDataAtCell(0, 0, 'x');
      hot.selectCell(0, 0);

      expect(getMenuItem(REVERT_KEY).name.call(hot)).toBe('Cofnij zmianę');
    });
  });
});
