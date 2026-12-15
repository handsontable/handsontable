import HyperFormula from 'hyperformula';
import Handsontable from '../../../base';
import { registerLanguageDictionary } from '../../../i18n/registry';
import plPL from '../../../i18n/languages/pl-PL';
import enUS from '../../../i18n/languages/en-US';
import * as C from '../../../i18n/constants';
import { registerPlugin } from '../../registry';
import { SheetsBar } from '../sheetsBar';
import { NEW_NESTED_SHEET_ROW_COUNT } from '../sheetModel';
import { syncIcon } from '../../../themes/engine/icons';
import { ManualRowResize } from '../../manualRowResize/manualRowResize';
import { Comments } from '../../comments/comments';
import { AutoColumnSize } from '../../autoColumnSize/autoColumnSize';
import { ColumnSorting } from '../../columnSorting/columnSorting';
import { MultiColumnSorting } from '../../multiColumnSorting/multiColumnSorting';
import { Formulas } from '../../formulas/formulas';
import { HiddenRows } from '../../hiddenRows/hiddenRows';
import { NestedRows } from '../../nestedRows/nestedRows';
import { TrimRows } from '../../trimRows/trimRows';
import { UndoRedo } from '../../undoRedo/undoRedo';
import { Filters } from '../../filters/filters';
import { MergeCells } from '../../mergeCells/mergeCells';
import { DropdownMenu } from '../../dropdownMenu/dropdownMenu';
import { DataProvider } from '../../dataProvider/dataProvider';
import { registerCellType } from '../../../cellTypes/registry';
import { CheckboxCellType } from '../../../cellTypes/checkboxType/checkboxType';
import { SheetsBarMenus } from '../ui/menus';
import { Menu } from '../../../utils/menu/menu';
import { SheetsBarUI } from '../ui/bar';
import { TabStrip } from '../ui/tabStrip';
import { TabDrag } from '../ui/tabDrag';
import EventManager from '../../../eventManager';
import { createDragController } from '../../../dragController';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';
import { createTestContext } from '../../../utils/ui/__tests__/testContext';

const dragControllers = [];

/**
 * Creates a drag controller and records it, so every test ends with its listeners removed.
 *
 * @param {object} host The grid the controller reads.
 * @returns {DragController}
 */
function trackedDragController(host) {
  const controller = createDragController(host);

  dragControllers.push(controller);

  return controller;
}

afterEach(() => {
  dragControllers.splice(0).forEach(controller => controller.destroy());
});

// No `themeManager` on the stub `hot` - `syncIcon()` falls back to plain glyph classes, exactly
// like a grid built without a `theme` config object (the common case).
const stubSyncIcon = (container, slotClass, name, options) =>
  syncIcon({ rootDocument: document, themeManager: null }, container, slotClass, name, options);

/**
 * Intercepts the tab menu's `SheetsBarMenus#openTabMenu` call for the given sheet and returns
 * the actions object the plugin passed in, so remove/duplicate/rename/moveRight/moveLeft can be
 * exercised directly without opening a real `Menu`.
 *
 * Right-click is the one gesture that opens the menu of any tab: the trigger glyph answers on
 * the active tab alone, and on any other tab a left click means "move there" instead.
 * @param hot
 * @param sheetId
 */
function getTabMenuActions(hot, sheetId) {
  let actions = null;

  jest.spyOn(SheetsBarMenus.prototype, 'openTabMenu').mockImplementation((anchor, options) => {
    actions = options.actions;
  });

  hot.rootWrapperElement
    .querySelector(`[data-sheet-id="${sheetId}"]`)
    .dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 }));

  return actions;
}

const renderedTabStrips = [];
const renderTabStrip = TabStrip.prototype.render;

/**
 * Returns the `TabStrip` instance the plugin under test built. Strips register on every
 * render, so the most recent one is the live one.
 */
function liveTabStrip() {
  return renderedTabStrips[renderedTabStrips.length - 1];
}

TabStrip.prototype.render = function(...args) {
  if (!renderedTabStrips.includes(this)) {
    renderedTabStrips.push(this);
  }

  return renderTabStrip.apply(this, args);
};

/**
 * Builds a pointer event of the primary pointer. jsdom has no `PointerEvent`, so it is a mouse event
 * with a `pointerId`, which the drag controller matches the moves and the release of a press by.
 *
 * @param {string} type The event type.
 * @param {object} init The mouse event init.
 * @returns {MouseEvent}
 */
function primaryPointer(type, init) {
  const event = new MouseEvent(type, init);

  Object.defineProperty(event, 'pointerId', { value: 1 });

  return event;
}

/**
 * Builds a standalone `TabStrip` (no `Handsontable` instance) rendered with the given sheet
 * descriptors, so pointer wiring can be exercised in isolation from the plugin.
 * @param sheets
 */
function buildTabStrip(sheets) {
  const host = document.createElement('div');

  document.body.appendChild(host);

  const strip = new TabStrip({
    host,
    dragRoot: host,
    eventManager: new EventManager({}),
    dragController: trackedDragController({ rootDocument: document, rootWindow: window, getPlugin: () => undefined }),
    translate: key => key,
    ariaTags: true,
    isRtl: false,
    syncIcon: stubSyncIcon,
    rootWindow: window,
    labelIdPrefix: 'test-sheet-tab-label',
  });

  strip.render(sheets);

  return { host, strip };
}

describe('SheetsBar plugin', () => {
  let container;
  let hot;

  beforeAll(() => {
    registerPlugin(SheetsBar);
    registerPlugin(ManualRowResize);
    registerPlugin(Comments);
    registerPlugin(AutoColumnSize);
    registerPlugin(ColumnSorting);
    registerPlugin(MultiColumnSorting);
    registerPlugin(Formulas);
    registerPlugin(HiddenRows);
    registerPlugin(NestedRows);
    registerPlugin(TrimRows);
    registerPlugin(UndoRedo);
    registerPlugin(DropdownMenu);
    registerCellType(CheckboxCellType);
    registerPlugin(Filters);
    registerPlugin(MergeCells);
    registerPlugin(DataProvider);
    Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, value: () => {} });
  });

  afterAll(() => {
    delete Element.prototype.scrollIntoView;
    TabStrip.prototype.render = renderTabStrip;
  });

  beforeEach(() => {
    renderedTabStrips.length = 0;
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    container.remove();
    jest.restoreAllMocks();
  });

  it('creates a default sheet from grid data when `sheets` is omitted', () => {
    hot = new Handsontable(container, {
      data: [['a', 'b']],
      sheetsBar: true,
      licenseKey: TEST_LICENSE_KEY,
    });

    const sheets = hot.getPlugin('sheetsBar').getSheets();

    expect(sheets.length).toBe(1);
    expect(sheets[0].name).toBe('Sheet1');
    expect(sheets[0].isActive).toBe(true);
  });

  it('builds the workbook from the `sheets` setting and activates `activeSheet`', () => {
    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          { name: 'One', data: [['1']] },
          { name: 'Two', data: [['2']] },
        ],
        activeSheet: 1,
      },
      licenseKey: TEST_LICENSE_KEY,
    });

    expect(hot.getPlugin('sheetsBar').getSheets().map(s => s.name)).toEqual(['One', 'Two']);
    expect(hot.getPlugin('sheetsBar').getSheets()[1].isActive).toBe(true);
    expect(hot.getDataAtCell(0, 0)).toBe('2');
  });

  it('setActiveSheet loads the target sheet data and fires the change hooks once', () => {
    const before = jasmine.createSpy('before');
    const after = jasmine.createSpy('after');

    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }, { name: 'B', data: [['b']] }] },
      beforeSheetTabChange: before,
      afterSheetTabChange: after,
      licenseKey: TEST_LICENSE_KEY,
    });

    expect(hot.getPlugin('sheetsBar').setActiveSheet('B')).toBe(true);
    expect(hot.getDataAtCell(0, 0)).toBe('b');
    expect(before).toHaveBeenCalledTimes(1);
    expect(after).toHaveBeenCalledTimes(1);
  });

  it('beforeSheetTabChange returning false cancels the switch', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }, { name: 'B', data: [['b']] }] },
      beforeSheetTabChange: () => false,
      licenseKey: TEST_LICENSE_KEY,
    });

    expect(hot.getPlugin('sheetsBar').setActiveSheet('B')).toBe(false);
    expect(hot.getDataAtCell(0, 0)).toBe('a');
  });

  it('addSheet fires add hooks exactly once with the source tag', () => {
    const after = jasmine.createSpy('after');

    hot = new Handsontable(container, {
      data: [['x']],
      sheetsBar: true,
      afterSheetTabAdd: after,
      licenseKey: TEST_LICENSE_KEY,
    });

    hot.getPlugin('sheetsBar').addSheet();

    expect(after).toHaveBeenCalledTimes(1);
    expect(after.calls.mostRecent().args[2]).toBe(null);
    expect(after.calls.mostRecent().args[3]).toBe('SheetsBar.api');
  });

  it('applies per-sheet settings on switch with fallback to grid settings', () => {
    hot = new Handsontable(container, {
      rowHeaders: true,
      sheetsBar: {
        sheets: [
          { name: 'A', data: [['a']] },
          { name: 'B', data: [['b']], settings: { readOnly: true } },
        ],
      },
      licenseKey: TEST_LICENSE_KEY,
    });

    hot.getPlugin('sheetsBar').setActiveSheet('B');

    expect(hot.getSettings().readOnly).toBe(true);
    expect(hot.getSettings().rowHeaders).toBe(true); // inherited, not wiped
  });

  it('does not carry one sheet\'s settings onto a sheet that does not declare them', () => {
    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          { name: 'Narrow', data: [['a', 'b']], settings: { columns: [{ data: 0 }, { data: 1 }] } },
          { name: 'Wide', data: [['a', 'b', 'c', 'd']] },
        ],
      },
      licenseKey: TEST_LICENSE_KEY,
    });

    expect(hot.countCols()).toBe(2);

    hot.getPlugin('sheetsBar').setActiveSheet('Wide');

    // `columns` belongs to the first sheet. The second declares none, so the grid-level value
    // applies — otherwise the four columns of data would render through a two-column
    // description that no longer describes anything.
    expect(hot.countCols()).toBe(4);

    hot.getPlugin('sheetsBar').setActiveSheet('Narrow');

    expect(hot.countCols()).toBe(2);
  });

  it('drops the cell meta another sheet\'s columns declared', () => {
    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          {
            name: 'Typed',
            data: [['a']],
            settings: { columns: [{ data: 0, readOnly: true, className: 'from-typed' }] },
          },
          { name: 'Plain', data: [['b']] },
        ],
      },
      licenseKey: TEST_LICENSE_KEY,
    });

    expect(hot.getCellMeta(0, 0).readOnly).toBe(true);
    expect(hot.getCellMeta(0, 0).className).toBe('from-typed');

    hot.getPlugin('sheetsBar').setActiveSheet('Plain');

    // `updateSettings()` treats `undefined` as "key not provided", so restoring the grid-level
    // value of `columns` has to say `null` — otherwise the previous sheet's column description
    // keeps applying to data it no longer describes.
    expect(hot.getCellMeta(0, 0).readOnly).toBe(false);
    expect(hot.getCellMeta(0, 0).className).toBe(undefined);
  });

  it('toggles a plugin declared on one sheet only, and comes back to it without throwing', () => {
    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          { name: 'Annotated', data: [['a']], settings: { comments: true } },
          { name: 'Plain', data: [['b']] },
        ],
      },
      licenseKey: TEST_LICENSE_KEY,
    });

    const comments = () => hot.getPlugin('comments');

    expect(comments().enabled).toBe(true);

    // The sheet without `comments` restores the grid-level value, which turns the plugin off.
    hot.getPlugin('sheetsBar').setActiveSheet('Plain');

    expect(comments().enabled).toBe(false);

    // Coming back enables it a second time — the path that used to throw on the plugin's own
    // shortcut context, and the reason the round trip is asserted rather than the first switch.
    expect(() => hot.getPlugin('sheetsBar').setActiveSheet('Annotated')).not.toThrow();
    expect(comments().enabled).toBe(true);

    expect(() => {
      hot.getPlugin('sheetsBar').setActiveSheet('Plain');
      hot.getPlugin('sheetsBar').setActiveSheet('Annotated');
    }).not.toThrow();
  });

  it('measures the columns of an arriving sheet once, however many steps restore its view', () => {
    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          { name: 'A', data: [['a', 'b'], ['c', 'd']] },
          { name: 'B', data: [['e', 'f'], ['g', 'h']] },
        ],
      },
      licenseKey: TEST_LICENSE_KEY,
    });

    // Give sheet A a view state worth restoring, so the switch back has a selection and a
    // scroll position to re-apply on top of loading the data.
    hot.selectCell(1, 1);
    hot.getPlugin('sheetsBar').setActiveSheet('B');

    const autoColumnSize = hot.getPlugin('autoColumnSize');
    const fullSweeps = jest.spyOn(autoColumnSize, 'calculateAllColumnsWidth');
    const visibleSweeps = jest.spyOn(autoColumnSize, 'calculateVisibleColumnsWidth');

    hot.getPlugin('sheetsBar').setActiveSheet('A');

    // Loading the data, restoring the view state, re-selecting and scrolling each ask for a
    // render of their own, and a render that arrives with `forceFullRender` throws the column
    // width cache away and samples the whole sheet again. Batched into two renders — the sheet
    // and its view state first, the selection and scroll once the sheet is painted at its own
    // sizes — the arriving sheet is measured once in full, and the visible columns once per
    // render. On a large sheet that is the difference between two sweeps of the data and four.
    expect(fullSweeps).toHaveBeenCalledTimes(1);
    expect(visibleSweeps).toHaveBeenCalledTimes(2);
    expect(hot.getSelectedLast()).toEqual([1, 1, 1, 1]);
  });

  it('keeps a moved row order on a sheet after visiting a sorted one', () => {
    hot = new Handsontable(container, {
      columnSorting: true,
      sheetsBar: {
        sheets: [
          { name: 'Sorted', data: [['b'], ['a'], ['c']] },
          { name: 'Moved', data: [['x'], ['y'], ['z']] },
        ],
      },
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');

    hot.getPlugin('columnSorting').sort({ column: 0, sortOrder: 'asc' });
    sheetsBar.setActiveSheet('Moved');
    hot.rowIndexMapper.moveIndexes([2], 0);

    expect(hot.getDataAtCol(0)).toEqual(['z', 'x', 'y']);

    sheetsBar.setActiveSheet('Sorted');

    expect(hot.getDataAtCol(0)).toEqual(['a', 'b', 'c']);

    sheetsBar.setActiveSheet('Moved');

    expect(hot.getDataAtCol(0)).toEqual(['z', 'x', 'y']);
    expect(hot.getPlugin('columnSorting').getSortConfig()).toEqual([]);
  });

  it('clears a restored sort back to the data order, not to the sorted one', () => {
    hot = new Handsontable(container, {
      columnSorting: true,
      sheetsBar: {
        sheets: [
          { name: 'Sorted', data: [['b'], ['a'], ['c']] },
          { name: 'Other', data: [['x']] },
        ],
      },
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');

    hot.getPlugin('columnSorting').sort({ column: 0, sortOrder: 'asc' });
    sheetsBar.setActiveSheet('Other');
    sheetsBar.setActiveSheet('Sorted');

    expect(hot.getDataAtCol(0)).toEqual(['a', 'b', 'c']);

    hot.getPlugin('columnSorting').clearSort();

    expect(hot.getDataAtCol(0)).toEqual(['b', 'a', 'c']);
  });

  it('keeps the sort on its column after a round trip on a sheet whose columns were moved', () => {
    hot = new Handsontable(container, {
      columnSorting: true,
      sheetsBar: {
        sheets: [
          { name: 'Moved', data: [['b', 3], ['a', 1], ['c', 2]] },
          { name: 'Other', data: [['x', 'y']] },
        ],
      },
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');
    const sorting = hot.getPlugin('columnSorting');

    hot.columnIndexMapper.setIndexesSequence([1, 0]);
    sorting.sort({ column: 0, sortOrder: 'asc' });
    sheetsBar.setActiveSheet('Other');
    sheetsBar.setActiveSheet('Moved');

    expect(sorting.getSortConfig()).toEqual([{ column: 0, sortOrder: 'asc' }]);
    expect(hot.getData()).toEqual([[1, 'a'], [2, 'c'], [3, 'b']]);

    // Sorting again by the restored config leaves the rows where they are.
    sorting.sort(sorting.getSortConfig());

    expect(hot.getData()).toEqual([[1, 'a'], [2, 'c'], [3, 'b']]);
  });

  it('hides the same rows after a round trip when trimming shifts the visual indexes', () => {
    hot = new Handsontable(container, {
      hiddenRows: true,
      trimRows: [0],
      sheetsBar: {
        sheets: [
          { name: 'A', data: [['trimmed'], ['hidden'], ['shown']] },
          { name: 'B', data: [['x']] },
        ],
      },
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');

    hot.getPlugin('hiddenRows').hideRows([0]);

    expect(hot.getDataAtCell(0, 0)).toBe('hidden');

    sheetsBar.setActiveSheet('B');
    sheetsBar.setActiveSheet('A');

    expect(hot.getPlugin('trimRows').getTrimmedRows()).toEqual([0]);
    expect(hot.getPlugin('hiddenRows').getHiddenRows()).toEqual([0]);
    expect(hot.getDataAtCell(0, 0)).toBe('hidden');
    expect(hot.getDataAtCell(1, 0)).toBe('shown');
  });

  it('keeps the in-range trimmed rows when the data of an inactive sheet shrinks', () => {
    const dataA = [['r0'], ['r1'], ['r2'], ['r3'], ['r4']];

    hot = new Handsontable(container, {
      trimRows: true,
      sheetsBar: {
        sheets: [
          { name: 'A', data: dataA },
          { name: 'B', data: [['x']] },
        ],
      },
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');

    hot.getPlugin('trimRows').trimRows([1, 3, 4]);
    sheetsBar.setActiveSheet('B');
    dataA.length = 3;
    sheetsBar.setActiveSheet('A');

    expect(hot.getPlugin('trimRows').getTrimmedRows()).toEqual([1]);
    expect(hot.getDataAtCol(0)).toEqual(['r0', 'r2']);
  });

  it('keeps `nestedRows` enabled when the active sheet supplies the nested data on init', () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

    jest.spyOn(console, 'warn').mockImplementation(() => {});

    hot = new Handsontable(container, {
      data: [['ignored', 'top-level', 'data']],
      nestedRows: true,
      sheetsBar: {
        sheets: [
          {
            name: 'Tree',
            data: [
              { a: 'Group 1', __children: [{ a: 'Line 1' }, { a: 'Line 2' }] },
              { a: 'Group 2', __children: [{ a: 'Line 3' }] },
            ],
          },
        ],
      },
      licenseKey: TEST_LICENSE_KEY,
    });
    const nestedRows = hot.getPlugin('nestedRows');

    expect(nestedRows.isEnabled()).toBe(true);
    expect(hot.getSettings().nestedRows).toBe(true);
    expect(errorSpy).not.toHaveBeenCalledWith(expect.stringContaining('Nested Rows plugin requires'));
    expect(hot.countRows()).toBe(5);
    expect(hot.getData().map(row => row[0])).toEqual(['Group 1', 'Line 1', 'Line 2', 'Group 2', 'Line 3']);
    expect(nestedRows.dataManager.hasChildren(0)).toBe(true);
    expect(nestedRows.dataManager.getRowLevel(1)).toBe(1);

    nestedRows.collapsingUI.collapseChildren(0);

    expect(hot.getData().map(row => row[0])).toEqual(['Group 1', 'Group 2', 'Line 3']);
  });

  it('starts a sheet added with NestedRows on with empty object rows, each its own object', () => {
    hot = new Handsontable(container, {
      nestedRows: true,
      columns: [{ data: 'name' }, { data: 'qty' }],
      sheetsBar: { sheets: [{ name: 'Tree', data: [{ name: 'P', qty: 1, __children: [{ name: 'C', qty: 2 }] }] }] },
      licenseKey: TEST_LICENSE_KEY,
    });

    const sheetsBar = hot.getPlugin('sheetsBar');
    const added = sheetsBar.addSheet('Blank');
    const rows = sheetsBar.getSheetData(added.id);

    expect(rows).toHaveLength(NEW_NESTED_SHEET_ROW_COUNT);
    expect(rows.every(row => Object.keys(row).length === 0 && Object.getPrototypeOf(row) === Object.prototype))
      .toBe(true);
    expect(new Set(rows).size).toBe(rows.length);
  });

  it('gives a sheet added with NestedRows on and no `columns` the columns of the grid\'s rows', () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

    hot = new Handsontable(container, {
      data: [{ name: 'P', qty: 3, __children: [{ name: 'C', qty: 1 }] }],
      nestedRows: true,
      sheetsBar: true,
      licenseKey: TEST_LICENSE_KEY,
    });

    const sheetsBar = hot.getPlugin('sheetsBar');
    const added = sheetsBar.addSheet('Blank');
    const rows = sheetsBar.getSheetData(added.id);

    sheetsBar.setActiveSheet(added.id);

    expect(hot.countCols()).toBe(2);
    expect(rows[0]).toEqual({ name: null, qty: null });
    expect(rows[0]).not.toBe(rows[1]);
    expect(warnSpy).not.toHaveBeenCalledWith(expect.stringContaining('no columns'));
  });

  it('guards the enable-time sheet load: `nestedRows` stays on across a workbook declared without a top-level `data` (passes on develop, pins the load path rather than the fix)', () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

    hot = new Handsontable(container, {
      nestedRows: true,
      sheetsBar: {
        sheets: [
          { name: 'Flat', data: [{ a: 1 }, { a: 2 }] },
          { name: 'Tree', data: [{ a: 'x', __children: [{ a: 'x1' }] }] },
        ],
      },
      licenseKey: TEST_LICENSE_KEY,
    });
    const nestedRows = hot.getPlugin('nestedRows');

    expect(nestedRows.isEnabled()).toBe(true);
    expect(hot.countRows()).toBe(2);

    expect(hot.getPlugin('sheetsBar').setActiveSheet('Tree')).toBe(true);

    expect(nestedRows.isEnabled()).toBe(true);
    expect(hot.getSettings().nestedRows).toBe(true);
    expect(hot.countRows()).toBe(2);
    expect(hot.getData().map(row => row[0])).toEqual(['x', 'x1']);
    expect(nestedRows.dataManager.getRowLevel(1)).toBe(1);
    expect(errorSpy).not.toHaveBeenCalledWith(expect.stringContaining('Nested Rows plugin requires'));
  });

  it('keeps each sheet\'s collapsed `nestedRows` parents across a switch away and back', () => {
    hot = new Handsontable(container, {
      nestedRows: true,
      sheetsBar: {
        sheets: [
          {
            name: 'A',
            data: [
              { a: 'A1', __children: [{ a: 'A1.1', __children: [{ a: 'A1.1.1' }] }, { a: 'A1.2' }] },
              { a: 'A2', __children: [{ a: 'A2.1' }] },
            ],
          },
          {
            name: 'B',
            data: [
              { a: 'B1', __children: [{ a: 'B1.1' }] },
              { a: 'B2', __children: [{ a: 'B2.1' }] },
            ],
          },
        ],
      },
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');
    const nestedRows = hot.getPlugin('nestedRows');
    const collapseSpy = jest.fn();

    nestedRows.collapsingUI.toggleCollapsedRows([1, 4], 'collapse');
    sheetsBar.setActiveSheet('B');
    nestedRows.collapsingUI.toggleCollapsedRows([2], 'collapse');

    expect(hot.getData().map(row => row[0])).toEqual(['B1', 'B1.1', 'B2']);

    hot.addHook('beforeRowCollapse', collapseSpy);
    hot.addHook('afterRowCollapse', collapseSpy);
    sheetsBar.setActiveSheet('A');

    expect(hot.getData().map(row => row[0])).toEqual(['A1', 'A1.1', 'A1.2', 'A2']);
    expect(nestedRows.collapsingUI.getCollapsedParents()).toEqual([1, 4]);

    sheetsBar.setActiveSheet('B');

    expect(hot.getData().map(row => row[0])).toEqual(['B1', 'B1.1', 'B2']);
    expect(nestedRows.collapsingUI.getCollapsedParents()).toEqual([2]);
    expect(collapseSpy).not.toHaveBeenCalled();
  });

  it('keeps a hidden child of a collapsed parent hidden across a switch away and back', () => {
    hot = new Handsontable(container, {
      nestedRows: true,
      hiddenRows: true,
      sheetsBar: {
        sheets: [
          {
            name: 'Tree',
            data: [
              { a: 'P1', __children: [{ a: 'P1.1' }, { a: 'P1.2' }, { a: 'P1.3' }] },
              { a: 'P2', __children: [{ a: 'P2.1' }] },
            ],
          },
          { name: 'Other', data: [{ a: 'x' }] },
        ],
      },
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');
    const nestedRows = hot.getPlugin('nestedRows');
    const hiddenRows = hot.getPlugin('hiddenRows');

    hiddenRows.hideRows([2]);
    nestedRows.collapsingUI.toggleCollapsedRows([0], 'collapse');
    sheetsBar.setActiveSheet('Other');
    sheetsBar.setActiveSheet('Tree');

    expect(nestedRows.getCollapsedParents()).toEqual([0]);

    nestedRows.collapsingUI.toggleCollapsedRows([0], 'expand');

    expect(hiddenRows.getHiddenRows().map(row => hot.toPhysicalRow(row))).toEqual([2]);
    expect(hot.getData().map(row => row[0])).toEqual(['P1', 'P1.1', 'P1.2', 'P1.3', 'P2', 'P2.1']);
    expect(hiddenRows.isHidden(2)).toBe(true);
  });

  it('collapses the same parent again after its sheet gained a child row under an earlier sibling', () => {
    const treeData = [
      { a: 'P1', __children: [{ a: 'P1.1' }] },
      { a: 'P2', __children: [{ a: 'P2.1' }] },
    ];

    hot = new Handsontable(container, {
      nestedRows: true,
      sheetsBar: {
        sheets: [
          { name: 'Tree', data: treeData },
          { name: 'Other', data: [{ a: 'x' }] },
        ],
      },
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');
    const nestedRows = hot.getPlugin('nestedRows');

    nestedRows.collapsingUI.toggleCollapsedRows([2], 'collapse');
    sheetsBar.setActiveSheet('Other');
    treeData[0].__children.push({ a: 'P1.2' });
    sheetsBar.setActiveSheet('Tree');

    expect(hot.getData().map(row => row[0])).toEqual(['P1', 'P1.1', 'P1.2', 'P2']);
    expect(nestedRows.collapsingUI.getCollapsedParents()).toEqual([3]);
  });

  it('leaves the row order alone when the sheet data changed size while it was away', () => {
    const data = [['a'], ['b']];

    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data }, { name: 'B', data: [['x']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');

    hot.rowIndexMapper.moveIndexes([1], 0);
    sheetsBar.setActiveSheet('B');
    data.push(['c']);
    sheetsBar.setActiveSheet('A');

    expect(hot.countRows()).toBe(3);
    expect(hot.getDataAtCol(0)).toEqual(['a', 'b', 'c']);
  });

  it('restores the selection and scroll position only once the arriving sheet has rendered', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a', 'b'], ['c', 'd']] }, { name: 'B', data: [['x']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');
    const rendersBeforeScroll = [];
    let renders = 0;

    hot.selectCell(1, 1);
    sheetsBar.setActiveSheet('B');
    hot.addHook('afterViewRender', () => {
      renders += 1;
    });
    jest.spyOn(hot, 'scrollViewportTo').mockImplementation(() => {
      rendersBeforeScroll.push(renders);

      return true;
    });

    let suspendedDuringHook = null;

    hot.addHook('afterSheetTabStateRestore', () => {
      suspendedDuringHook = hot.isRenderSuspended();
    });
    sheetsBar.setActiveSheet('A');

    expect(rendersBeforeScroll).toEqual([1]);
    expect(suspendedDuringHook).toBe(false);
    expect(hot.getSelected()).toEqual([[1, 1, 1, 1]]);
  });

  it('keeps one entry per cell property however often it is written', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }, { name: 'B', data: [['b']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });
    let captured = null;

    hot.addHook('afterSheetTabStateCapture', (id, viewState) => {
      captured = viewState;
    });

    for (let i = 0; i < 100; i += 1) {
      hot.setCellMeta(0, 0, 'className', i % 2 === 0 ? 'even' : 'odd');
    }

    hot.getPlugin('sheetsBar').setActiveSheet('B');

    expect(captured.cellMeta).toEqual([{ row: 0, col: 0, key: 'className', value: 'odd' }]);
  });

  it('keeps a `valid: false` and drops a `valid: true` the user set', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a', 'b']] }, { name: 'B', data: [['b']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });
    let captured = null;

    hot.addHook('afterSheetTabStateCapture', (id, viewState) => {
      captured = viewState;
    });

    hot.setCellMeta(0, 0, 'valid', false);
    hot.setCellMeta(0, 0, 'readOnly', true);
    hot.setCellMeta(0, 1, 'valid', true);

    const sheetsBar = hot.getPlugin('sheetsBar');

    sheetsBar.setActiveSheet('B');

    expect(captured.cellMeta).toEqual([
      { row: 0, col: 0, key: 'readOnly', value: true },
      { row: 0, col: 0, key: 'valid', value: false },
    ]);

    sheetsBar.setActiveSheet('A');

    expect(hot.getCellMeta(0, 0).readOnly).toBe(true);
    expect(hot.getCellMeta(0, 0).valid).toBe(false);
    expect(hot.getCellMeta(0, 1).valid).toBeUndefined();
  });

  it('does not bring back a property removeCellMeta dropped', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }, { name: 'B', data: [['b']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');

    hot.setCellMeta(0, 0, 'readOnly', true);

    expect(hot.getCellMeta(0, 0).readOnly).toBe(true);

    hot.removeCellMeta(0, 0, 'readOnly');

    expect(hot.getCellMeta(0, 0).readOnly).not.toBe(true);

    sheetsBar.setActiveSheet('B');
    sheetsBar.setActiveSheet('A');

    expect(hot.getCellMeta(0, 0).readOnly).not.toBe(true);
  });

  it('keeps a trimmed row\'s manual height across a switch round trip', () => {
    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          { name: 'A', data: [['a0'], ['a1'], ['a2']] },
          { name: 'B', data: [['b0']] },
        ],
      },
      manualRowResize: true,
      trimRows: true,
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');
    const rowResize = hot.getPlugin('manualRowResize');

    // jsdom computes no styles, so the theme's default row height — the floor `setManualSize`
    // clamps against — resolves to NaN without this.
    jest.spyOn(hot.stylesHandler, 'getDefaultRowHeight').mockReturnValue(23);

    rowResize.setManualSize(1, 80);
    hot.getPlugin('trimRows').trimRows([1]);
    hot.render();

    sheetsBar.setActiveSheet('B');
    sheetsBar.setActiveSheet('A');

    hot.getPlugin('trimRows').untrimAll();
    hot.render();

    expect(rowResize.getManualSize(1)).toBe(80);
  });

  it('does not inherit the previous workbook\'s view state on a rebuild', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a0'], ['a1']] }] },
      hiddenRows: true,
      licenseKey: TEST_LICENSE_KEY,
    });

    hot.getPlugin('hiddenRows').hideRow(0);
    hot.render();

    hot.updateSettings({
      sheetsBar: { sheets: [{ name: 'C', data: [['c0'], ['c1']] }] },
    });

    expect(hot.getPlugin('hiddenRows').getHiddenRows()).toEqual([]);
  });

  it('lands the rename rewrites on cells the grid cannot address, without touching the engine', () => {
    const engine = HyperFormula.buildEmpty({ licenseKey: 'internal-use-in-handsontable' });

    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          {
            name: 'Budget',
            data: [[100, '=A1*Rates!A1'], [200, '=A2*Rates!A1']],
            settings: { formulas: { engine, sheetName: 'Budget' } },
          },
          {
            name: 'Rates',
            data: [[0.23]],
            settings: { formulas: { engine, sheetName: 'Rates' } },
          },
        ],
      },
      trimRows: true,
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');
    const ratesId = sheetsBar.getSheets()[1].id;

    // A trimmed row has no visual position, so its rewrite must take the direct-write path —
    // `setDataAtCell` cannot reach it — while the visible row goes through the change pipeline.
    hot.getPlugin('trimRows').trimRows([1]);
    hot.render();

    expect(sheetsBar.renameSheet(ratesId, 'Fees')).toBe(true);
    expect(hot.getSourceData()[0]).toEqual([100, '=A1*Fees!A1']);
    expect(hot.getSourceData()[1]).toEqual([200, '=A2*Fees!A1']);
    expect(engine.getSheetSerialized(engine.getSheetId('Budget'))).toEqual([
      [100, '=A1*Fees!A1'],
      [200, '=A2*Fees!A1'],
    ]);
  });

  it('brings the kept meta back to every cell after a round trip, far off screen included', () => {
    const data = Array.from({ length: 200 }, (_, r) => [`a${r}`, `b${r}`]);

    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data }, { name: 'B', data: [['x']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');

    hot.setCellMeta(0, 0, 'readOnly', true);
    hot.setCellMeta(150, 1, 'className', 'marked');
    sheetsBar.setActiveSheet('B');
    sheetsBar.setActiveSheet('A');

    expect(hot.getCellMeta(0, 0).readOnly).toBe(true);
    expect(hot.getCellMeta(150, 1).className).toBe('marked');
    expect(hot.getCellMetaTransient(150, 1).className).toBe('marked');
    expect(hot.getCellMeta(1, 0).readOnly).not.toBe(true);
  });

  describe('kept cell meta across structural changes', () => {
    /**
     * Creates a two-sheet grid whose first sheet is `rows` x `cols`, with `readOnly` set on
     * the given visual cells.
     *
     * @param {number} rows The number of rows on the first sheet.
     * @param {number} cols The number of columns on the first sheet.
     * @param {number[][]} cells The `[row, col]` cells to mark read-only.
     * @returns {Handsontable}
     */
    function createGridWithReadOnlyCells(rows, cols, cells) {
      const data = Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (__, c) => `${r}:${c}`));
      const instance = new Handsontable(container, {
        sheetsBar: { sheets: [{ name: 'A', data }, { name: 'B', data: [['x']] }] },
        licenseKey: TEST_LICENSE_KEY,
      });

      cells.forEach(([row, col]) => instance.setCellMeta(row, col, 'readOnly', true));

      return instance;
    }

    /**
     * Returns the data of every cell whose meta reads `readOnly: true`.
     *
     * @param {Handsontable} instance The grid to scan.
     * @returns {string[]}
     */
    function getReadOnlyCellValues(instance) {
      const values = [];

      for (let row = 0; row < instance.countRows(); row += 1) {
        for (let col = 0; col < instance.countCols(); col += 1) {
          if (instance.getCellMeta(row, col).readOnly === true) {
            values.push(instance.getDataAtCell(row, col));
          }
        }
      }

      return values;
    }

    /**
     * Switches away from the first sheet and back, so the meta is kept in the sheet's view state and
     * written back with its rows.
     *
     * @param {Handsontable} instance The grid to switch.
     */
    function roundTrip(instance) {
      instance.getPlugin('sheetsBar').setActiveSheet('B');
      instance.getPlugin('sheetsBar').setActiveSheet('A');
    }

    it('moves a property up with its cell when a row above it is removed', () => {
      hot = createGridWithReadOnlyCells(8, 2, [[5, 0]]);

      hot.alter('remove_row', 0);

      expect(getReadOnlyCellValues(hot)).toEqual(['5:0']);

      roundTrip(hot);

      expect(getReadOnlyCellValues(hot)).toEqual(['5:0']);
    });

    it('drops the properties of a removed row', () => {
      hot = createGridWithReadOnlyCells(8, 2, [[2, 0], [5, 1]]);
      const sheetId = hot.getPlugin('sheetsBar').getSheets()[0].id;
      let captured = null;

      hot.addHook('afterSheetTabStateCapture', (id, viewState) => {
        if (id === sheetId) {
          captured = viewState;
        }
      });

      hot.alter('remove_row', 2);

      expect(getReadOnlyCellValues(hot)).toEqual(['5:1']);

      roundTrip(hot);

      expect(captured.cellMeta).toEqual([{ row: 4, col: 1, key: 'readOnly', value: true }]);
      expect(getReadOnlyCellValues(hot)).toEqual(['5:1']);
    });

    it('keeps properties on their cells across a non-contiguous row removal', () => {
      hot = createGridWithReadOnlyCells(10, 1, [[1, 0], [4, 0], [6, 0], [9, 0]]);

      hot.alter('remove_row', [[0, 1], [3, 2], [7, 1]]);

      expect(getReadOnlyCellValues(hot)).toEqual(['1:0', '6:0', '9:0']);

      roundTrip(hot);

      expect(getReadOnlyCellValues(hot)).toEqual(['1:0', '6:0', '9:0']);
    });

    it('moves a property down with its cell when rows are inserted above it', () => {
      hot = createGridWithReadOnlyCells(8, 2, [[1, 0], [5, 1]]);

      hot.alter('insert_row_above', 3, 2);

      expect(getReadOnlyCellValues(hot)).toEqual(['1:0', '5:1']);
      expect(hot.getCellMeta(7, 1).readOnly).toBe(true);

      roundTrip(hot);

      expect(getReadOnlyCellValues(hot)).toEqual(['1:0', '5:1']);
    });

    it('keeps a property on its cell when a row is inserted below it', () => {
      hot = createGridWithReadOnlyCells(8, 1, [[3, 0]]);

      hot.alter('insert_row_below', 3);

      expect(getReadOnlyCellValues(hot)).toEqual(['3:0']);
      expect(hot.getCellMeta(3, 0).readOnly).toBe(true);
    });

    it('moves a property left with its cell when a column before it is removed', () => {
      hot = createGridWithReadOnlyCells(3, 5, [[1, 3]]);

      hot.alter('remove_col', 0);

      expect(getReadOnlyCellValues(hot)).toEqual(['1:3']);

      roundTrip(hot);

      expect(getReadOnlyCellValues(hot)).toEqual(['1:3']);
    });

    it('drops the properties of a removed column', () => {
      hot = createGridWithReadOnlyCells(3, 5, [[0, 1], [2, 3]]);

      hot.alter('remove_col', 1);

      expect(getReadOnlyCellValues(hot)).toEqual(['2:3']);

      roundTrip(hot);

      expect(getReadOnlyCellValues(hot)).toEqual(['2:3']);
    });

    it('moves a property right with its cell when columns are inserted before it', () => {
      hot = createGridWithReadOnlyCells(3, 5, [[1, 2]]);

      hot.alter('insert_col_start', 0, 2);

      expect(getReadOnlyCellValues(hot)).toEqual(['1:2']);
      expect(hot.getCellMeta(1, 4).readOnly).toBe(true);

      roundTrip(hot);

      expect(getReadOnlyCellValues(hot)).toEqual(['1:2']);
    });

    it('keeps a property on its cell when a column is inserted after it', () => {
      hot = createGridWithReadOnlyCells(3, 5, [[1, 2]]);

      hot.alter('insert_col_end', 2);

      expect(getReadOnlyCellValues(hot)).toEqual(['1:2']);
      expect(hot.getCellMeta(1, 2).readOnly).toBe(true);
    });

    it('does not shift the arriving sheet\'s meta for the `auto` rows the switch creates', () => {
      const tallData = Array.from({ length: 30 }, (_, r) => [`a${r}`]);
      const shortData = Array.from({ length: 5 }, (_, r) => [`b${r}`]);
      const paddedData = Array.from({ length: 8 }, (_, r) => [`c${r}`]);

      hot = new Handsontable(container, {
        sheetsBar: {
          sheets: [
            { name: 'A', data: tallData, settings: { minSpareRows: 1 } },
            { name: 'B', data: shortData },
            { name: 'C', data: paddedData, settings: { minRows: 12 } },
          ],
        },
        licenseKey: TEST_LICENSE_KEY,
      });
      const sheetsBar = hot.getPlugin('sheetsBar');

      hot.setCellMeta(10, 0, 'readOnly', true);
      sheetsBar.setActiveSheet('B');
      sheetsBar.setActiveSheet('A');

      expect(getReadOnlyCellValues(hot)).toEqual(['a10']);

      sheetsBar.setActiveSheet('C');
      hot.setCellMeta(6, 0, 'readOnly', true);
      sheetsBar.setActiveSheet('B');
      sheetsBar.setActiveSheet('C');

      expect(getReadOnlyCellValues(hot)).toEqual(['c6']);
    });

    it('re-keys the arriving sheet for a row the host inserts from `afterSheetTabStateRestore`', () => {
      hot = createGridWithReadOnlyCells(4, 1, [[1, 0]]);
      const sheetsBar = hot.getPlugin('sheetsBar');
      let insertOnRestore = false;

      hot.addHook('afterSheetTabStateRestore', () => {
        if (insertOnRestore) {
          insertOnRestore = false;
          hot.alter('insert_row_above', 0);
        }
      });

      sheetsBar.setActiveSheet('B');
      insertOnRestore = true;
      sheetsBar.setActiveSheet('A');

      expect(getReadOnlyCellValues(hot)).toEqual(['1:0']);
      expect(hot.getCellMeta(2, 0).readOnly).toBe(true);
    });

    it('forgets the properties when the host loads a new dataset', () => {
      hot = createGridWithReadOnlyCells(4, 2, [[1, 0]]);

      hot.loadData([['n0', 'n0'], ['n1', 'n1'], ['n2', 'n2']]);

      expect(getReadOnlyCellValues(hot)).toEqual([]);

      roundTrip(hot);

      expect(getReadOnlyCellValues(hot)).toEqual([]);
    });

    it('keeps the properties when the host updates the dataset in place', () => {
      hot = createGridWithReadOnlyCells(4, 2, [[1, 0]]);

      hot.updateData([['u0', 'u0'], ['u1', 'u1'], ['u2', 'u2']]);

      expect(getReadOnlyCellValues(hot)).toEqual(['u1']);

      roundTrip(hot);

      expect(getReadOnlyCellValues(hot)).toEqual(['u1']);
    });

    it('shifts a key left past the end by an in-place shrink the way core shifts its meta', () => {
      hot = createGridWithReadOnlyCells(4, 1, [[3, 0]]);

      hot.updateData([['u0'], ['u1']]);
      hot.alter('insert_row_below', 1);
      hot.alter('insert_row_below', 2);

      expect(hot.countRows()).toBe(4);
      expect(getReadOnlyCellValues(hot)).toEqual([]);
    });

    it('keeps a key between two removed physical rows that sorting made visually adjacent', () => {
      hot = new Handsontable(container, {
        sheetsBar: {
          sheets: [
            { name: 'A', data: [['b'], ['x'], ['a'], ['y'], ['z']] },
            { name: 'B', data: [['q']] },
          ],
        },
        columnSorting: true,
        licenseKey: TEST_LICENSE_KEY,
      });

      hot.getPlugin('columnSorting').sort({ column: 0, sortOrder: 'asc' });
      hot.setCellMeta(0, 0, 'readOnly', true);
      hot.setCellMeta(4, 0, 'readOnly', true);
      hot.alter('remove_row', 2, 2);

      expect(getReadOnlyCellValues(hot).sort()).toEqual(['a', 'z']);

      roundTrip(hot);
      hot.getPlugin('columnSorting').clearSort();

      expect(getReadOnlyCellValues(hot).sort()).toEqual(['a', 'z']);
    });

    it('re-keys against physical indexes when the rows are sorted', () => {
      hot = new Handsontable(container, {
        sheetsBar: {
          sheets: [
            { name: 'A', data: [['c'], ['a'], ['d'], ['b']] },
            { name: 'B', data: [['x']] },
          ],
        },
        columnSorting: true,
        licenseKey: TEST_LICENSE_KEY,
      });

      hot.getPlugin('columnSorting').sort({ column: 0, sortOrder: 'asc' });
      hot.setCellMeta(3, 0, 'readOnly', true);
      hot.alter('remove_row', 0);

      expect(getReadOnlyCellValues(hot)).toEqual(['d']);

      roundTrip(hot);
      hot.getPlugin('columnSorting').clearSort();

      expect(getReadOnlyCellValues(hot)).toEqual(['d']);
    });
  });

  it('starts a reconfigured workbook from the grid settings, not from the old baseline', () => {
    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          { name: 'Narrow', data: [['a', 'b']], settings: { columns: [{ data: 0 }, { data: 1 }] } },
          { name: 'Wide', data: [['a', 'b', 'c', 'd']] },
        ],
      },
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');

    sheetsBar.setActiveSheet('Wide');
    hot.updateSettings({
      columns: [{ data: 0 }, { data: 1 }, { data: 2 }],
      sheetsBar: { sheets: [{ name: 'X', data: [['x', 'y', 'z']] }, { name: 'Y', data: [['p', 'q', 'r']] }] },
    });

    expect(hot.countCols()).toBe(3);

    sheetsBar.setActiveSheet('Y');

    expect(hot.countCols()).toBe(3);
  });

  it('reports the clamped name to the rename hooks and rejects bad input before them', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');
    const before = jest.fn();
    const after = jest.fn();

    hot.addHook('beforeSheetTabRename', before);
    hot.addHook('afterSheetTabRename', after);

    const id = sheetsBar.getSheets()[0].id;
    const longName = 'x'.repeat(60);

    expect(sheetsBar.renameSheet(id, longName)).toBe(true);
    expect(before).toHaveBeenCalledWith(id, 'A', 'x'.repeat(50), 'SheetsBar.api');
    expect(after).toHaveBeenCalledWith(id, 'A', 'x'.repeat(50), 'SheetsBar.api');
    expect(sheetsBar.getSheets()[0].name).toBe('x'.repeat(50));

    before.mockClear();

    const beforeAdd = jest.fn();
    const beforeRemove = jest.fn();

    hot.addHook('beforeSheetTabAdd', beforeAdd);
    hot.addHook('beforeSheetTabRemove', beforeRemove);

    expect(sheetsBar.renameSheet(id, undefined)).toBe(false);
    expect(sheetsBar.renameSheet(999, 'B')).toBe(false);
    expect(sheetsBar.duplicateSheet(999)).toBe(null);
    expect(sheetsBar.removeSheet(999)).toBe(false);
    expect(before).not.toHaveBeenCalled();
    expect(beforeAdd).not.toHaveBeenCalled();
    expect(beforeRemove).not.toHaveBeenCalled();
  });

  describe('API guards and vetoes', () => {
    /**
     * Builds a grid with sheets 'A', 'B' and 'C' and spies on every workbook hook.
     *
     * @returns {object} The plugin and the spies by hook name.
     */
    function buildWithSpies() {
      hot = new Handsontable(container, {
        sheetsBar: {
          sheets: [{ name: 'A', data: [['a']] }, { name: 'B', data: [['b']] }, { name: 'C', data: [['c']] }],
        },
        licenseKey: TEST_LICENSE_KEY,
      });

      const spies = {};

      [
        'beforeSheetTabChange', 'afterSheetTabChange', 'afterSheetTabStateCapture', 'afterSheetTabStateRestore',
        'beforeSheetTabAdd', 'afterSheetTabAdd', 'beforeSheetTabRemove', 'afterSheetTabRemove',
      ].forEach((hookName) => {
        spies[hookName] = jest.fn();
        hot.addHook(hookName, spies[hookName]);
      });

      return { sheetsBar: hot.getPlugin('sheetsBar'), spies };
    }

    /**
     * Returns the id of the sheet with the given name.
     *
     * @param {object} sheetsBar The plugin.
     * @param {string} name The sheet's name.
     * @returns {number}
     */
    function idOf(sheetsBar, name) {
      return sheetsBar.getSheets().find(sheet => sheet.name === name).id;
    }

    it('refuses to activate the sheet that is already active, firing no change hook', () => {
      const { sheetsBar, spies } = buildWithSpies();

      expect(sheetsBar.setActiveSheet('A')).toBe(false);
      expect(sheetsBar.setActiveSheet(idOf(sheetsBar, 'A'))).toBe(false);
      expect(spies.beforeSheetTabChange).not.toHaveBeenCalled();
      expect(spies.afterSheetTabStateCapture).not.toHaveBeenCalled();
      expect(spies.afterSheetTabStateRestore).not.toHaveBeenCalled();
      expect(spies.afterSheetTabChange).not.toHaveBeenCalled();
    });

    it('answers `null` for an `addSheet()` a `beforeSheetTabAdd` listener cancels, firing no after-hook', () => {
      const { sheetsBar, spies } = buildWithSpies();

      spies.beforeSheetTabAdd.mockReturnValue(false);

      expect(sheetsBar.addSheet('New', [['n']])).toBe(null);
      expect(spies.beforeSheetTabAdd).toHaveBeenCalledWith('New', null, 'SheetsBar.api');
      expect(spies.afterSheetTabAdd).not.toHaveBeenCalled();
      expect(sheetsBar.getSheets().map(sheet => sheet.name)).toEqual(['A', 'B', 'C']);
    });

    it('refuses to remove or duplicate a sheet that does not exist, firing no hook', () => {
      const { sheetsBar, spies } = buildWithSpies();

      expect(sheetsBar.removeSheet(999)).toBe(false);
      expect(sheetsBar.duplicateSheet(999)).toBe(null);
      expect(spies.beforeSheetTabRemove).not.toHaveBeenCalled();
      expect(spies.beforeSheetTabAdd).not.toHaveBeenCalled();
      expect(sheetsBar.getSheets()).toHaveLength(3);
    });

    it('passes the ids and the source to the change hooks', () => {
      const { sheetsBar, spies } = buildWithSpies();
      const a = idOf(sheetsBar, 'A');
      const b = idOf(sheetsBar, 'B');

      expect(sheetsBar.setActiveSheet(b, 'custom')).toBe(true);
      expect(spies.beforeSheetTabChange.mock.calls).toEqual([[a, b, 'custom']]);
      expect(spies.afterSheetTabChange.mock.calls).toEqual([[a, b, 'custom']]);
    });

    it('passes the removed sheet\'s id and the source to the remove hooks', () => {
      const { sheetsBar, spies } = buildWithSpies();
      const c = idOf(sheetsBar, 'C');

      expect(sheetsBar.removeSheet(c, 'custom')).toBe(true);
      expect(spies.beforeSheetTabRemove.mock.calls).toEqual([[c, 'custom']]);
      expect(spies.afterSheetTabRemove.mock.calls).toEqual([[c, 'custom']]);
      expect(spies.beforeSheetTabChange).not.toHaveBeenCalled();
    });

    it('passes the switch to the neighbor and then the removal when the active sheet is removed', () => {
      const { sheetsBar, spies } = buildWithSpies();
      const a = idOf(sheetsBar, 'A');
      const b = idOf(sheetsBar, 'B');

      expect(sheetsBar.removeSheet(a, 'custom')).toBe(true);
      expect(spies.beforeSheetTabRemove.mock.calls).toEqual([[a, 'custom']]);
      expect(spies.afterSheetTabChange.mock.calls).toEqual([[a, b, 'custom']]);
      expect(spies.afterSheetTabRemove.mock.calls).toEqual([[a, 'custom']]);
    });

    it('passes the copy\'s name, the original\'s id and the source to the add hooks of a duplicate', () => {
      const { sheetsBar, spies } = buildWithSpies();
      const b = idOf(sheetsBar, 'B');
      const copy = sheetsBar.duplicateSheet(b, 'custom');

      expect(spies.beforeSheetTabAdd.mock.calls).toEqual([[copy.name, b, 'custom']]);
      expect(spies.afterSheetTabAdd.mock.calls).toEqual([[copy.id, copy.name, b, 'custom']]);
    });
  });

  it('leaves the bar alone when a sheet\'s settings try to reconfigure it', () => {
    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          { name: 'A', data: [['a']] },
          { name: 'B', data: [['b']], settings: { sheetsBar: { sheets: [{ name: 'Z' }] }, readOnly: true } },
        ],
      },
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');

    sheetsBar.setActiveSheet('B');

    expect(sheetsBar.getSheets().map(sheet => sheet.name)).toEqual(['A', 'B']);
    expect(hot.getSettings().readOnly).toBe(true);
  });

  it('builds each menu once and refills it on every opening', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }, { name: 'B', data: [['b']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });
    const filledMenus = new Set();

    jest.spyOn(Menu.prototype, 'setMenuItems').mockImplementation(function() {
      filledMenus.add(this);
    });
    jest.spyOn(Menu.prototype, 'open').mockImplementation(() => {});
    jest.spyOn(Menu.prototype, 'setPosition').mockImplementation(() => {});

    const activeTab = hot.rootWrapperElement.querySelector('.ht-sheets-bar__tab--active');

    activeTab.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 }));
    activeTab.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 }));
    hot.rootWrapperElement.querySelector('.ht-sheets-bar__all').click();
    hot.rootWrapperElement.querySelector('.ht-sheets-bar__all').click();

    expect(filledMenus.size).toBe(2);
    expect(Menu.prototype.setMenuItems).toHaveBeenCalledTimes(4);
  });

  it('opens the tab menu with an item selected when the context menu comes from the keyboard', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });
    const opened = jest.spyOn(SheetsBarMenus.prototype, 'openTabMenu').mockImplementation(() => {});

    hot.rootWrapperElement.querySelector('.ht-sheets-bar__tab--active')
      .dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 0 }));

    expect(opened.mock.calls[0][1].selectFirstItem).toBe(true);
    expect(opened.mock.calls[0][1].sheetName).toBe('A');
  });

  it('closes the hand on pointer-down, before the drag threshold', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }, { name: 'B', data: [['b']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });
    const bar = hot.rootWrapperElement.querySelector('.ht-sheets-bar');
    const tab = bar.querySelector('.ht-sheets-bar__tab--active');

    tab.dispatchEvent(primaryPointer('pointerdown', { bubbles: true, button: 0 }));

    expect(bar.classList.contains('ht-sheets-bar-pressing')).toBe(true);

    document.documentElement.dispatchEvent(primaryPointer('pointerup', { bubbles: true, button: 0 }));

    expect(bar.classList.contains('ht-sheets-bar-pressing')).toBe(false);
  });

  it('marks the bar scrolled once the strip moves away from its start', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }, { name: 'B', data: [['b']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });
    const bar = hot.rootWrapperElement.querySelector('.ht-sheets-bar');
    const strip = bar.querySelector('.ht-sheets-bar__tabs');

    strip.scrollLeft = 40;
    strip.dispatchEvent(new Event('scroll'));

    expect(bar.classList.contains('ht-sheets-bar--strip-scrolled')).toBe(true);

    strip.scrollLeft = 0;
    strip.dispatchEvent(new Event('scroll'));

    expect(bar.classList.contains('ht-sheets-bar--strip-scrolled')).toBe(false);
  });

  it('carries the full sheet name in the label title', () => {
    const name = 'A very long sheet name that the strip cannot show whole';

    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name, data: [['a']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });
    const label = hot.rootWrapperElement.querySelector('.ht-sheets-bar__tab-label');

    expect(label.title).toBe(name.slice(0, 50).trim());
    expect(label.textContent).toBe(label.title);
  });

  it('does not preselect an item when a button-0 context menu follows a pointer press', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });
    const opened = jest.spyOn(SheetsBarMenus.prototype, 'openTabMenu').mockImplementation(() => {});
    const tab = hot.rootWrapperElement.querySelector('.ht-sheets-bar__tab--active');

    // A touch long-press and a macOS Ctrl+click both raise `contextmenu` with `button: 0`,
    // like the keyboard - the pointer press that precedes them is what tells them apart.
    tab.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 }));
    tab.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 0 }));

    expect(opened.mock.calls[0][1].selectFirstItem).toBe(false);
  });

  it('preselects an item when a keyboard context menu follows a press released off the strip', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });
    const opened = jest.spyOn(SheetsBarMenus.prototype, 'openTabMenu').mockImplementation(() => {});
    const tab = hot.rootWrapperElement.querySelector('.ht-sheets-bar__tab--active');

    tab.dispatchEvent(primaryPointer('pointerdown', { bubbles: true, cancelable: true, button: 0 }));
    document.body.dispatchEvent(primaryPointer('pointerup', { bubbles: true, cancelable: true, button: 0 }));
    tab.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 0 }));

    expect(opened.mock.calls[0][1].selectFirstItem).toBe(true);
  });

  it('writes no ARIA state from the bar when ariaTags is off', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }] },
      ariaTags: false,
      licenseKey: TEST_LICENSE_KEY,
    });
    const bar = hot.rootWrapperElement.querySelector('.ht-sheets-bar');

    expect(bar.querySelector('.ht-sheets-bar__page-prev').getAttribute('aria-disabled')).toBe(null);
    expect(bar.querySelector('.ht-sheets-bar__page-next').getAttribute('aria-disabled')).toBe(null);

    // Actually opening both menus is what reaches the menu-side `aria-expanded` writers — the
    // template writes its initial value behind its own guard, so an unopened bar proves nothing.
    jest.spyOn(Menu.prototype, 'open').mockImplementation(() => {});
    jest.spyOn(Menu.prototype, 'setPosition').mockImplementation(() => {});

    bar.querySelector('.ht-sheets-bar__tab--active')
      .dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 }));
    bar.querySelector('.ht-sheets-bar__all').click();

    expect(bar.querySelectorAll('[aria-expanded]').length).toBe(0);
  });

  it('marks the menu anchor expanded on opening when ariaTags is on', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });
    const bar = hot.rootWrapperElement.querySelector('.ht-sheets-bar');

    jest.spyOn(Menu.prototype, 'open').mockImplementation(() => {});
    jest.spyOn(Menu.prototype, 'setPosition').mockImplementation(() => {});

    const allButton = bar.querySelector('.ht-sheets-bar__all');

    allButton.click();

    expect(allButton.getAttribute('aria-expanded')).toBe('true');
  });

  it('registers a focus scope that walks the focus into the bar from either side', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }, { name: 'B', data: [['b']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });
    const bar = hot.rootWrapperElement.querySelector('.ht-sheets-bar');

    hot.getFocusScopeManager().activateScope('sheetsBar', 'tab_from_above');

    expect(document.activeElement).toBe(bar.querySelector('.ht-sheets-bar__add'));

    hot.getFocusScopeManager().deactivateScope('sheetsBar');
    hot.getFocusScopeManager().activateScope('sheetsBar', 'tab_from_below');

    expect(document.activeElement).toBe(bar.querySelector('.ht-sheets-bar__tab--active'));
    expect(hot.getShortcutManager().getActiveContextName()).toBe('plugin:sheetsBar');

    hot.updateSettings({ sheetsBar: false });

    expect(() => hot.getFocusScopeManager().activateScope('sheetsBar')).toThrow();
  });

  it('drives the tabs from the keyboard through the bar\'s shortcut context', () => {
    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [{ name: 'A', data: [['a']] }, { name: 'B', data: [['b']] }, { name: 'C', data: [['c']] }],
      },
      licenseKey: TEST_LICENSE_KEY,
    });
    const opened = jest.spyOn(SheetsBarMenus.prototype, 'openTabMenu').mockImplementation(() => {});
    const press = (key) => {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });

      document.activeElement.dispatchEvent(event);

      return event;
    };
    const tabs = () => hot.rootWrapperElement.querySelectorAll('.ht-sheets-bar__tab');

    hot.listen();
    hot.getFocusScopeManager().activateScope('sheetsBar');
    tabs()[0].focus();

    press('ArrowRight');
    expect(document.activeElement).toBe(tabs()[1]);

    press('End');
    expect(document.activeElement).toBe(tabs()[2]);

    press('ArrowRight');
    expect(document.activeElement).toBe(tabs()[2]);

    press('Home');
    expect(document.activeElement).toBe(tabs()[0]);

    press('ArrowLeft');
    expect(document.activeElement).toBe(tabs()[0]);

    press('ArrowRight');

    const spaceOnInactive = press(' ');

    expect(hot.getDataAtCell(0, 0)).toBe('b');
    expect(spaceOnInactive.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(tabs()[1]);
    expect(opened).not.toHaveBeenCalled();

    press('Enter');

    expect(opened).toHaveBeenCalledTimes(1);
    expect(opened.mock.calls[0][1].selectFirstItem).toBe(true);
  });

  it('mirrors the arrow keys under RTL', () => {
    hot = new Handsontable(container, {
      layoutDirection: 'rtl',
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }, { name: 'B', data: [['b']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });
    const tabs = hot.rootWrapperElement.querySelectorAll('.ht-sheets-bar__tab');

    hot.listen();
    hot.getFocusScopeManager().activateScope('sheetsBar');
    tabs[0].focus();
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));

    expect(document.activeElement).toBe(tabs[1]);
  });

  it('keeps the focus on a paging arrow that has just run out of strip', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }, { name: 'B', data: [['b']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });
    const bar = hot.rootWrapperElement.querySelector('.ht-sheets-bar');
    const strip = bar.querySelector('.ht-sheets-bar__tabs');
    const next = bar.querySelector('.ht-sheets-bar__page-next');

    Object.defineProperty(strip, 'clientWidth', { configurable: true, value: 200 });
    Object.defineProperty(strip, 'scrollWidth', { configurable: true, value: 400 });
    strip.scrollLeft = 0;
    strip.dispatchEvent(new Event('scroll'));
    next.focus();
    next.click();
    strip.dispatchEvent(new Event('scroll'));

    expect(next.getAttribute('aria-disabled')).toBe('true');
    expect(document.activeElement).toBe(next);

    next.click();

    expect(strip.scrollLeft).toBe(200);
  });

  it('hands the focus to the neighbouring tab when the focused sheet is removed', () => {
    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [{ name: 'A', data: [['a']] }, { name: 'B', data: [['b']] }, { name: 'C', data: [['c']] }],
      },
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');
    const tabs = () => hot.rootWrapperElement.querySelectorAll('.ht-sheets-bar__tab');

    tabs()[2].focus();
    sheetsBar.removeSheet(sheetsBar.getSheets()[2].id);

    expect(document.activeElement).toBe(tabs()[1]);

    tabs()[0].focus();
    sheetsBar.removeSheet(sheetsBar.getSheets()[0].id);

    expect(document.activeElement).toBe(tabs()[0]);
    expect(document.activeElement.textContent).toBe('B');
  });

  it('announces a switch made from the bar, not one made through the API', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }, { name: 'B', data: [['b']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });
    const announce = jest.spyOn(SheetsBarUI.prototype, 'announce');

    hot.getPlugin('sheetsBar').setActiveSheet('B');

    expect(announce).not.toHaveBeenCalled();

    hot.rootWrapperElement.querySelectorAll('.ht-sheets-bar__tab')[0].click();

    expect(announce).toHaveBeenCalledWith('Sheet A activated', 'polite');
  });

  it('announces a rename the model refused', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }, { name: 'B', data: [['b']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });
    const announce = jest.spyOn(SheetsBarUI.prototype, 'announce');
    const tab = hot.rootWrapperElement.querySelector('.ht-sheets-bar__tab--active');

    tab.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));

    // An input may not sit inside a button, so the rename swaps the tab for a `div`.
    const renamingTab = hot.rootWrapperElement.querySelector('.ht-sheets-bar__tab--renaming');
    const input = renamingTab.querySelector('.ht-sheets-bar__tab-rename');

    expect(renamingTab.tagName).toBe('DIV');
    expect(renamingTab.getAttribute('role')).toBe(null);
    expect(input.closest('button')).toBe(null);

    input.value = 'B';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

    expect(hot.getPlugin('sheetsBar').getSheets()[0].name).toBe('A');
    expect(announce).toHaveBeenCalledWith('Sheet name not changed: B is already in use', 'polite');
    expect(hot.rootWrapperElement.querySelector('.ht-sheets-bar__tab--active').tagName).toBe('BUTTON');
  });

  /**
   * Renames the active tab through its inline input and presses Enter.
   *
   * @param {string} name The typed name.
   */
  function renameActiveTabTo(name) {
    const tab = hot.rootWrapperElement.querySelector('.ht-sheets-bar__tab--active');

    tab.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));

    const input = hot.rootWrapperElement.querySelector('.ht-sheets-bar__tab-rename');

    input.value = name;
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  }

  it('announces a rename a `beforeSheetTabRename` listener canceled as not changed, not as a taken name', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }, { name: 'B', data: [['b']] }] },
      beforeSheetTabRename: () => false,
      licenseKey: TEST_LICENSE_KEY,
    });
    const announce = jest.spyOn(SheetsBarUI.prototype, 'announce');

    renameActiveTabTo('Fresh');

    expect(hot.getPlugin('sheetsBar').getSheets()[0].name).toBe('A');
    expect(announce.mock.calls).toEqual([['Sheet name not changed', 'polite']]);
  });

  it('announces a rename refused for a frozen `sheets` entry as not changed, not as a taken name', () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [Object.freeze({ name: 'A', data: [['a']] }), { name: 'B', data: [['b']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });
    const announce = jest.spyOn(SheetsBarUI.prototype, 'announce');

    renameActiveTabTo('Fresh');

    expect(hot.getPlugin('sheetsBar').getSheets()[0].name).toBe('A');
    expect(announce.mock.calls).toEqual([['Sheet name not changed', 'polite']]);
  });

  it('fires no rename when a declared name with a line break is confirmed unchanged in the rename input', () => {
    const sheets = [{ name: 'A\nB', data: [['a']] }, { name: 'C', data: [['c']] }];
    const afterRename = jest.fn();

    hot = new Handsontable(container, {
      sheetsBar: { sheets },
      afterSheetTabRename: afterRename,
      licenseKey: TEST_LICENSE_KEY,
    });

    expect(hot.getPlugin('sheetsBar').getSheets()[0].name).toBe('A B');

    const tab = hot.rootWrapperElement.querySelector('.ht-sheets-bar__tab--active');

    tab.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    hot.rootWrapperElement.querySelector('.ht-sheets-bar__tab-rename')
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

    expect(afterRename).not.toHaveBeenCalled();
    expect(hot.getPlugin('sheetsBar').getSheets()[0].name).toBe('A B');
  });

  it('leaves Enter and Escape to the IME while a character is being composed', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });
    const tab = hot.rootWrapperElement.querySelector('.ht-sheets-bar__tab--active');

    tab.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));

    const input = hot.rootWrapperElement.querySelector('.ht-sheets-bar__tab-rename');

    input.value = 'にほ';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true }));

    expect(hot.rootWrapperElement.querySelector('.ht-sheets-bar__tab-rename')).toBe(input);

    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

    expect(hot.getPlugin('sheetsBar').getSheets()[0].name).toBe('にほ');
  });

  it('counts the rename length in characters a reader sees', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });
    const tab = hot.rootWrapperElement.querySelector('.ht-sheets-bar__tab--active');

    tab.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));

    const input = hot.rootWrapperElement.querySelector('.ht-sheets-bar__tab-rename');
    const family = '👨‍👩‍👧‍👦';

    expect(input.hasAttribute('maxlength')).toBe(false);

    input.value = family.repeat(51);
    input.dispatchEvent(new Event('input', { bubbles: true }));

    expect(input.value).toBe(family.repeat(50));
  });

  it('lists the sheets as radio menu items with the active one checked', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }, { name: 'B', data: [['b']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });

    hot.rootWrapperElement.querySelector('.ht-sheets-bar__all').click();

    const rows = document.querySelectorAll('.htSheetsBarMenu .ht-menu__list > li');

    expect(rows.length).toBe(2);
    expect(rows[0].getAttribute('role')).toBe('menuitemradio');
    expect(rows[1].getAttribute('role')).toBe('menuitemradio');
    expect(rows[0].getAttribute('aria-checked')).toBe('true');
    expect(rows[0].getAttribute('aria-label')).toBe('A');
    expect(rows[1].getAttribute('aria-checked')).toBe('false');
    // The row of the active sheet carries the checked modifier the shared menu styles tint.
    expect(rows[0].classList.contains('ht-menu__item--checked')).toBe(true);
    expect(rows[1].classList.contains('ht-menu__item--checked')).toBe(false);
    // The name carries its own `dir="auto"`; the wrapper keeps the menu's direction, so the
    // check mark stays at the menu's inline end whatever script the sheet name uses.
    expect(rows[0].querySelector('.htItemWrapper').dir).toBe('');
    expect(rows[0].querySelector('.htItemWrapper .ht-sheets-bar__menu-item-name').dir).toBe('auto');
  });

  it('advertises the menu on the active tab only, and nothing when ariaTags is off', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }, { name: 'B', data: [['b']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });
    let tabs = hot.rootWrapperElement.querySelectorAll('.ht-sheets-bar__tab');

    expect(tabs[0].getAttribute('aria-haspopup')).toBe('menu');
    expect(tabs[1].getAttribute('aria-haspopup')).toBe(null);
    expect(tabs[1].getAttribute('aria-expanded')).toBe(null);
    expect(tabs[0].querySelector('.ht-sheets-bar__tab-label').dir).toBe('auto');

    hot.destroy();
    hot = new Handsontable(container, {
      ariaTags: false,
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });
    tabs = hot.rootWrapperElement.querySelectorAll('.ht-sheets-bar__tab');

    expect(tabs[0].getAttribute('role')).toBe(null);
    expect(tabs[0].getAttribute('aria-current')).toBe(null);
    expect(tabs[0].tabIndex).toBe(0);
    expect(hot.rootWrapperElement.querySelector('.ht-sheets-bar__tabs').getAttribute('role')).toBe(null);
    expect(hot.rootWrapperElement.querySelector('.ht-sheets-bar__add').getAttribute('aria-label')).toBe('Add sheet');
  });

  it('builds a grid whose opening sheet sets an init-only option, as the grid is still being built', () => {
    expect(() => {
      hot = new Handsontable(container, {
        sheetsBar: {
          sheets: [
            { name: 'A', data: [['a']], settings: { renderAllRows: true } },
            { name: 'B', data: [['b']] },
          ],
        },
        licenseKey: TEST_LICENSE_KEY,
      });
    }).not.toThrow();
    expect(hot.getSettings().renderAllRows).toBe(true);
  });

  it('switches away from and back to an opening sheet that set an init-only option', () => {
    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          { name: 'A', data: [['a']], settings: { renderAllRows: true } },
          { name: 'B', data: [['b']] },
        ],
      },
      licenseKey: TEST_LICENSE_KEY,
    });
    const plugin = hot.getPlugin('sheetsBar');

    expect(() => plugin.setActiveSheet('B')).not.toThrow();
    expect(() => plugin.setActiveSheet('A')).not.toThrow();
    expect(hot.getSettings().renderAllRows).toBe(true);
  });

  it('switches sheets from an `afterInit` listener when the opening sheet set an init-only option', () => {
    expect(() => {
      hot = new Handsontable(container, {
        sheetsBar: {
          sheets: [
            { name: 'A', data: [['a']], settings: { renderAllRows: true } },
            { name: 'B', data: [['b']] },
          ],
        },
        afterInit() {
          this.getPlugin('sheetsBar').setActiveSheet('B');
        },
        licenseKey: TEST_LICENSE_KEY,
      });
    }).not.toThrow();
    expect(hot.getPlugin('sheetsBar').getSheets().find(sheet => sheet.isActive).name).toBe('B');
  });

  it('turns the bar off after an opening sheet set an init-only option, and keeps the option', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']], settings: { renderAllRows: true } }] },
      licenseKey: TEST_LICENSE_KEY,
    });

    expect(() => hot.updateSettings({ sheetsBar: false })).not.toThrow();
    expect(hot.getSettings().renderAllRows).toBe(true);
  });

  it('skips an init-only option in the settings of a sheet that opens after the grid was built, and warns once', () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          { name: 'A', data: [['a']] },
          { name: 'B', data: [['b']], settings: { renderAllRows: true, colHeaders: true } },
        ],
      },
      licenseKey: TEST_LICENSE_KEY,
    });
    const plugin = hot.getPlugin('sheetsBar');

    expect(() => plugin.setActiveSheet('B')).not.toThrow();
    expect(plugin.getSheets().find(sheet => sheet.isActive).name).toBe('B');
    expect(hot.getSettings().renderAllRows).toBe(false);
    expect(hot.getSettings().colHeaders).toBe(true);

    expect(() => plugin.setActiveSheet('A')).not.toThrow();
    expect(() => plugin.setActiveSheet('B')).not.toThrow();

    const initOnlyWarnings = warnSpy.mock.calls
      .filter(([message]) => /`renderAllRows` option can only be set/.test(message));

    expect(initOnlyWarnings).toHaveLength(1);

    warnSpy.mockRestore();
  });

  it('registers every formula-bound sheet in the shared engine before it is visited', () => {
    const engine = HyperFormula.buildEmpty({ licenseKey: 'internal-use-in-handsontable' });

    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          {
            name: 'Budget',
            data: [[100, '=A1*Rates!A1']],
            settings: { formulas: { engine, sheetName: 'Budget' } },
          },
          {
            name: 'Rates',
            data: [[0.23]],
            settings: { formulas: { engine, sheetName: 'Rates' } },
          },
        ],
      },
      licenseKey: TEST_LICENSE_KEY,
    });

    expect(engine.getSheetNames()).toEqual(['Budget', 'Rates']);
    expect(hot.getDataAtCell(0, 1)).toBe(23);
  });

  it('loads the grid once per switch between sheets sharing a formula engine', () => {
    const engine = HyperFormula.buildEmpty({ licenseKey: 'internal-use-in-handsontable' });
    const loadSources = [];

    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          {
            name: 'Budget',
            data: [[100, '=A1*Rates!A1']],
            settings: { formulas: { engine, sheetName: 'Budget' } },
          },
          {
            name: 'Rates',
            data: [[0.23]],
            settings: { formulas: { engine, sheetName: 'Rates' } },
          },
        ],
      },
      afterLoadData(sourceData, initialLoad, source) {
        loadSources.push(source);
      },
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');
    const formulas = hot.getPlugin('formulas');

    loadSources.length = 0;

    expect(sheetsBar.setActiveSheet('Rates')).toBe(true);
    expect(loadSources).toEqual(['SheetsBar.api.switch']);
    expect(formulas.sheetName).toBe('Rates');
    expect(hot.getDataAtCell(0, 0)).toBe(0.23);

    loadSources.length = 0;

    expect(sheetsBar.setActiveSheet('Budget')).toBe(true);
    expect(loadSources).toEqual(['SheetsBar.api.switch']);
    expect(formulas.sheetName).toBe('Budget');
    expect(hot.getSourceDataAtCell(0, 1)).toBe('=A1*Rates!A1');
    expect(hot.getDataAtCell(0, 1)).toBe(23);
    expect(hot._isDataWorkDeferred()).toBe(false);
  });

  it('keeps the formula engine in step with a sheet edited before the switch away', () => {
    const engine = HyperFormula.buildEmpty({ licenseKey: 'internal-use-in-handsontable' });

    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          {
            name: 'Budget',
            data: [[100, '=A1*Rates!A1']],
            settings: { formulas: { engine, sheetName: 'Budget' } },
          },
          {
            name: 'Rates',
            data: [[0.23]],
            settings: { formulas: { engine, sheetName: 'Rates' } },
          },
        ],
      },
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');

    sheetsBar.setActiveSheet('Rates');
    hot.setDataAtCell(0, 0, 0.5);
    sheetsBar.setActiveSheet('Budget');

    expect(hot.getDataAtCell(0, 1)).toBe(50);
    expect(engine.getSheetSerialized(engine.getSheetId('Rates'))).toEqual([[0.5]]);

    sheetsBar.setActiveSheet('Rates');

    expect(hot.getDataAtCell(0, 0)).toBe(0.5);
  });

  it('still loads the engine sheet when the host switches the Formulas sheet itself', () => {
    const engine = HyperFormula.buildEmpty({ licenseKey: 'internal-use-in-handsontable' });

    engine.addSheet('Rates');
    engine.setSheetContent(engine.getSheetId('Rates'), [[0.23]]);

    const loadSources = [];

    hot = new Handsontable(container, {
      data: [[100]],
      formulas: { engine, sheetName: 'Budget' },
      afterLoadData(sourceData, initialLoad, source) {
        loadSources.push(source);
      },
      licenseKey: TEST_LICENSE_KEY,
    });

    loadSources.length = 0;
    hot.updateSettings({ formulas: { engine, sheetName: 'Rates' } });

    expect(loadSources).toEqual(['Formulas.switchSheet']);
    expect(hot.getDataAtCell(0, 0)).toBe(0.23);
  });

  it('does not pad a formula sheet\'s data with the min rows of the sheet it switches to', () => {
    const engine = HyperFormula.buildEmpty({ licenseKey: 'internal-use-in-handsontable' });
    const budgetData = [[1], [2], [3], [4], [5]];
    const loadSources = [];

    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          {
            name: 'Budget',
            data: budgetData,
            settings: { formulas: { engine, sheetName: 'Budget' } },
          },
          {
            name: 'Rates',
            data: [[0.23]],
            settings: { formulas: { engine, sheetName: 'Rates' }, minRows: 20 },
          },
        ],
      },
      afterLoadData(sourceData, initialLoad, source) {
        loadSources.push(source);
      },
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');

    loadSources.length = 0;
    sheetsBar.setActiveSheet('Rates');

    expect(loadSources).toEqual(['SheetsBar.api.switch']);
    expect(hot.countRows()).toBe(20);
    expect(budgetData).toHaveLength(5);

    sheetsBar.setActiveSheet('Budget');

    expect(budgetData).toHaveLength(5);
    expect(hot.countRows()).toBe(5);
    expect(engine.getSheetSerialized(engine.getSheetId('Budget'))).toEqual([[1], [2], [3], [4], [5]]);
  });

  it('does not pad a sheet\'s data with the min rows of the sheet it switches to without formulas', () => {
    const firstData = [['a'], ['b'], ['c']];

    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          { name: 'First', data: firstData },
          { name: 'Second', data: [['x']], settings: { minRows: 10, minSpareCols: 2 } },
        ],
      },
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');

    sheetsBar.setActiveSheet('Second');

    expect(hot.countRows()).toBe(10);
    expect(hot.countCols()).toBe(3);
    expect(firstData).toEqual([['a'], ['b'], ['c']]);

    sheetsBar.setActiveSheet('First');

    expect(hot.countRows()).toBe(3);
    expect(firstData).toEqual([['a'], ['b'], ['c']]);
  });

  it('does not pad a sheet\'s data with the min rows of an empty formula sheet it switches to', () => {
    const engine = HyperFormula.buildEmpty({ licenseKey: 'internal-use-in-handsontable' });
    const budgetData = [[1], [2], [3]];

    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          {
            name: 'Budget',
            data: budgetData,
            settings: { formulas: { engine, sheetName: 'Budget' } },
          },
          {
            name: 'Notes',
            data: [],
            settings: { formulas: { engine, sheetName: 'Notes' }, minRows: 8 },
          },
        ],
      },
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');

    sheetsBar.setActiveSheet('Notes');

    expect(hot.countRows()).toBe(8);
    expect(budgetData).toEqual([[1], [2], [3]]);

    sheetsBar.setActiveSheet('Budget');

    expect(hot.countRows()).toBe(3);
    expect(engine.getSheetSerialized(engine.getSheetId('Budget'))).toEqual([[1], [2], [3]]);
  });

  it('leaves the Formulas switch load and min padding working after a switch threw mid-update', () => {
    const engine = HyperFormula.buildEmpty({ licenseKey: 'internal-use-in-handsontable' });
    const loadSources = [];
    let throwOnUpdate = false;

    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          {
            name: 'Budget',
            data: [[100, '=A1*Rates!A1']],
            settings: { formulas: { engine, sheetName: 'Budget' } },
          },
          {
            name: 'Rates',
            data: [[0.23]],
            settings: { formulas: { engine, sheetName: 'Rates' } },
          },
        ],
      },
      afterUpdateSettings() {
        if (throwOnUpdate) {
          throwOnUpdate = false;
          throw new Error('update failed');
        }
      },
      afterLoadData(sourceData, initialLoad, source) {
        loadSources.push(source);
      },
      licenseKey: TEST_LICENSE_KEY,
    });
    const formulas = hot.getPlugin('formulas');

    throwOnUpdate = true;

    expect(() => hot.getPlugin('sheetsBar').setActiveSheet('Rates')).toThrow('update failed');
    expect(hot._isDataWorkDeferred()).toBe(false);
    expect(formulas.sheetName).toBe('Budget');

    loadSources.length = 0;
    hot.getPlugin('sheetsBar').updateSheetSettings('Budget', { formulas: { engine, sheetName: 'Rates' } });

    expect(loadSources).toEqual(['Formulas.switchSheet']);
    expect(formulas.sheetName).toBe('Rates');

    hot.updateSettings({ minRows: 4 });

    expect(hot.countRows()).toBe(4);
  });

  it('does not pad a sheet\'s data with a grid-level min cols setting its columns hid', () => {
    const engine = HyperFormula.buildEmpty({ licenseKey: 'internal-use-in-handsontable' });
    const budgetData = [[1, 2, 3], [4, 5, 6]];

    hot = new Handsontable(container, {
      minCols: 5,
      sheetsBar: {
        sheets: [
          {
            name: 'Budget',
            data: budgetData,
            settings: { formulas: { engine, sheetName: 'Budget' }, columns: [{}, {}, {}] },
          },
          {
            name: 'Rates',
            data: [[0.23]],
            settings: { formulas: { engine, sheetName: 'Rates' } },
          },
        ],
      },
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');

    sheetsBar.setActiveSheet('Rates');

    expect(hot.countCols()).toBe(5);
    expect(budgetData).toEqual([[1, 2, 3], [4, 5, 6]]);

    sheetsBar.setActiveSheet('Budget');

    expect(hot.countCols()).toBe(3);
    expect(budgetData).toEqual([[1, 2, 3], [4, 5, 6]]);
  });

  it('pads the arriving sheet before its afterLoadData, with one settings update per switch', () => {
    const counts = { afterUpdateSettings: 0 };
    let rowsAtLoad = null;

    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          { name: 'First', data: [['a']] },
          { name: 'Second', data: [['x']], settings: { minRows: 4 } },
        ],
      },
      afterUpdateSettings() {
        counts.afterUpdateSettings += 1;
      },
      afterLoadData(sourceData, initialLoad, source) {
        if (source.endsWith('.switch')) {
          rowsAtLoad = sourceData.length;
        }
      },
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');

    counts.afterUpdateSettings = 0;
    sheetsBar.setActiveSheet('Second');

    expect(counts.afterUpdateSettings).toBe(1);
    expect(rowsAtLoad).toBe(4);

    counts.afterUpdateSettings = 0;
    sheetsBar.setActiveSheet('First');

    expect(counts.afterUpdateSettings).toBe(1);
    expect(rowsAtLoad).toBe(1);
  });

  it('binds a Formulas sheet name the engine lacks to the sheet the load adds and fills, with no error', () => {
    const engine = HyperFormula.buildEmpty({ licenseKey: 'internal-use-in-handsontable' });
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

    hot = new Handsontable(container, {
      data: [[100]],
      formulas: { engine, sheetName: 'Budget' },
      licenseKey: TEST_LICENSE_KEY,
    });
    const formulas = hot.getPlugin('formulas');

    hot._applySettingsAndData({ formulas: { engine, sheetName: 'Missing' } }, [[200]], 'test');

    expect(errorSpy).not.toHaveBeenCalled();
    expect(formulas.sheetName).toBe('Missing');
    expect(engine.getSheetSerialized(engine.getSheetId('Missing'))).toEqual([[200]]);
    expect(engine.getSheetSerialized(engine.getSheetId('Budget'))).toEqual([[100]]);

    errorSpy.mockRestore();
  });

  it('binds a runtime-added sheet to the workbook\'s shared engine under its own name', () => {
    const engine = HyperFormula.buildEmpty({ licenseKey: 'internal-use-in-handsontable' });

    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          {
            name: 'Budget',
            data: [[100]],
            settings: { formulas: { engine, sheetName: 'Budget' } },
          },
        ],
      },
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');

    const added = sheetsBar.addSheet('Fees', [[0.23, '=Budget!A1*A1']]);

    expect(added).not.toBe(null);
    expect(engine.getSheetNames()).toEqual(['Budget', 'Fees']);

    sheetsBar.setActiveSheet('Fees');

    expect(hot.getDataAtCell(0, 1)).toBe(23);
  });

  it('activates a runtime-added sheet again after the workbook switched away from it', () => {
    const engine = HyperFormula.buildEmpty({ licenseKey: 'internal-use-in-handsontable' });

    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          {
            name: 'Budget',
            data: [[100, '=A1*Rates!A1']],
            settings: { formulas: { engine, sheetName: 'Budget' } },
          },
          {
            name: 'Rates',
            data: [[0.23]],
            settings: { formulas: { engine, sheetName: 'Rates' } },
          },
        ],
      },
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');
    const added = sheetsBar.addSheet();

    expect(sheetsBar.setActiveSheet(added.id)).toBe(true);

    hot.setDataAtCell(0, 0, 'typed on the new sheet');

    expect(sheetsBar.setActiveSheet('Budget')).toBe(true);
    expect(hot.getDataAtCell(0, 1)).toBe(23);

    expect(sheetsBar.setActiveSheet(added.id)).toBe(true);
    expect(sheetsBar.getSheets().find(sheet => sheet.isActive).name).toBe(added.name);
    expect(hot.rootWrapperElement.querySelector('.ht-sheets-bar__tab--active').textContent)
      .toBe(added.name);
    expect(hot.getDataAtCell(0, 0)).toBe('typed on the new sheet');
  });

  it('gives a runtime-added sheet a fresh engine sheet when its tab name is taken in the engine', () => {
    const engine = HyperFormula.buildEmpty({ licenseKey: 'internal-use-in-handsontable' });

    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          {
            name: 'Data',
            data: [[0.23]],
            settings: { formulas: { engine, sheetName: 'Rates' } },
          },
        ],
      },
      licenseKey: TEST_LICENSE_KEY,
    });

    hot.getPlugin('sheetsBar').addSheet('Rates', [[1]]);

    expect(engine.getSheetNames()).toEqual(['Rates', 'Rates (2)']);
    expect(engine.getSheetSerialized(engine.getSheetId('Rates'))).toEqual([[0.23]]);
  });

  it('undoes a rename as one step, the tab and its formula rewrites together', () => {
    const engine = HyperFormula.buildEmpty({ licenseKey: 'internal-use-in-handsontable' });

    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          {
            name: 'Budget',
            data: [[100, '=A1*Rates!A1']],
            settings: { formulas: { engine, sheetName: 'Budget' } },
          },
          {
            name: 'Rates',
            data: [[0.23]],
            settings: { formulas: { engine, sheetName: 'Rates' } },
          },
        ],
      },
      undo: true,
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');
    const ratesId = sheetsBar.getSheets()[1].id;

    sheetsBar.renameSheet(ratesId, 'Fees');

    expect(hot.getSourceDataAtCell(0, 1)).toBe('=A1*Fees!A1');

    hot.getPlugin('undoRedo').undo();

    expect(sheetsBar.getSheets()[1].name).toBe('Rates');
    expect(hot.getSourceDataAtCell(0, 1)).toBe('=A1*Rates!A1');
    expect(hot.getDataAtCell(0, 1)).toBe(23);

    hot.getPlugin('undoRedo').redo();

    expect(sheetsBar.getSheets()[1].name).toBe('Fees');
    expect(hot.getSourceDataAtCell(0, 1)).toBe('=A1*Fees!A1');
    expect(hot.getDataAtCell(0, 1)).toBe(23);
  });

  it('keeps the restored sort off the undo stack after a sheet round-trip', () => {
    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          { name: 'Alpha', data: [[3], [1], [2]] },
          { name: 'Beta', data: [['b']] },
        ],
      },
      columnSorting: true,
      undo: true,
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');
    const [alpha, beta] = sheetsBar.getSheets();

    hot.getPlugin('columnSorting').sort({ column: 0, sortOrder: 'asc' });
    sheetsBar.setActiveSheet(beta.id);
    sheetsBar.setActiveSheet(alpha.id);

    expect(hot.getPlugin('undoRedo').isUndoAvailable()).toBe(false);

    hot.getPlugin('undoRedo').undo();

    expect(hot.getDataAtCol(0)).toEqual([1, 2, 3]);
    expect(hot.getPlugin('columnSorting').getSortConfig()).toEqual([{ column: 0, sortOrder: 'asc' }]);
  });

  it('records a cell edit made after a sheet round-trip on the undo stack', () => {
    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          { name: 'Alpha', data: [[3], [1], [2]] },
          { name: 'Beta', data: [['b']] },
        ],
      },
      columnSorting: true,
      undo: true,
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');
    const [alpha, beta] = sheetsBar.getSheets();
    const undoRedo = hot.getPlugin('undoRedo');

    hot.getPlugin('columnSorting').sort({ column: 0, sortOrder: 'asc' });
    sheetsBar.setActiveSheet(beta.id);
    sheetsBar.setActiveSheet(alpha.id);
    hot.setDataAtCell(0, 0, 9);

    expect(undoRedo.ignoreNewActions).toBe(false);
    expect(undoRedo.isUndoAvailable()).toBe(true);

    undoRedo.undo();

    expect(hot.getDataAtCol(0)).toEqual([1, 2, 3]);
    expect(undoRedo.isUndoAvailable()).toBe(false);
  });

  it('keeps the restored filter and merge off the undo stack after a sheet round-trip', () => {
    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          { name: 'Alpha', data: [[1, 'x', 'a'], [2, 'y', 'b'], [3, 'x', 'c']] },
          { name: 'Beta', data: [['b']] },
        ],
      },
      filters: true,
      mergeCells: true,
      undo: true,
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');
    const [alpha, beta] = sheetsBar.getSheets();
    const filters = hot.getPlugin('filters');

    filters.addCondition(1, 'eq', ['x']);
    filters.filter();
    hot.getPlugin('mergeCells').merge(0, 1, 0, 2);
    sheetsBar.setActiveSheet(beta.id);
    sheetsBar.setActiveSheet(alpha.id);

    expect(hot.getPlugin('undoRedo').isUndoAvailable()).toBe(false);

    hot.getPlugin('undoRedo').undo();

    expect(hot.getDataAtCol(0)).toEqual([1, 3]);
    expect(hot.getCellMeta(0, 1).colspan).toBe(2);
  });

  it('switches back to a shorter sheet after restoring a merge below its last row', () => {
    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          { name: 'Big', data: Array.from({ length: 6 }, (_, r) => Array.from({ length: 4 }, (__, c) => `${r}:${c}`)) },
          { name: 'Small', data: [['a']] },
        ],
      },
      mergeCells: true,
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');
    const [big, small] = sheetsBar.getSheets();

    hot.getPlugin('mergeCells').merge(4, 0, 5, 1);
    sheetsBar.setActiveSheet(small.id);
    sheetsBar.setActiveSheet(big.id);

    expect(() => sheetsBar.setActiveSheet(small.id)).not.toThrow();
    expect(sheetsBar.getSheets()[1].isActive).toBe(true);
    expect(hot.getCellMeta(0, 0).rowspan).toBeUndefined();

    sheetsBar.setActiveSheet(big.id);

    expect(hot.getCellMeta(4, 0).rowspan).toBe(2);
    expect(hot.getCellMeta(4, 0).colspan).toBe(2);
  });

  it('drops a stored merge that no longer fits the sheet without a warning', () => {
    const data = Array.from({ length: 6 }, (_, r) => Array.from({ length: 4 }, (__, c) => `${r}:${c}`));

    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          { name: 'Alpha', data },
          { name: 'Beta', data: [['b']] },
        ],
      },
      mergeCells: true,
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');
    const [alpha, beta] = sheetsBar.getSheets();
    const mergeCells = hot.getPlugin('mergeCells');
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

    mergeCells.merge(0, 0, 1, 1);
    mergeCells.merge(2, 2, 2, 3);
    mergeCells.merge(4, 0, 5, 1);
    sheetsBar.setActiveSheet(beta.id);
    data.splice(4);
    data.forEach(row => row.splice(3));
    sheetsBar.setActiveSheet(alpha.id);

    expect(warnSpy).not.toHaveBeenCalled();
    expect(mergeCells.mergedCellsCollection.mergedCells.map(({ row, col, rowspan, colspan }) => (
      [row, col, rowspan, colspan]
    ))).toEqual([[0, 0, 2, 2]]);
    expect(hot.getCellMeta(0, 0).rowspan).toBe(2);
    expect(hot.getCellMeta(0, 0).colspan).toBe(2);
    expect(hot.getCellMeta(2, 2).colspan).toBeUndefined();
  });

  it('restores merges as automatic merges that write no data', () => {
    const data = [['a', 'b', 'c'], [null, null, 'f']];

    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          { name: 'Alpha', data },
          { name: 'Beta', data: [['b']] },
        ],
      },
      mergeCells: true,
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');
    const [alpha, beta] = sheetsBar.getSheets();
    const beforeMergeCells = jest.fn();
    const afterMergeCells = jest.fn();
    const afterChange = jest.fn();

    hot.getPlugin('mergeCells').merge(0, 0, 1, 1);
    sheetsBar.setActiveSheet(beta.id);
    data[1][1] = 'kept';
    hot.addHook('beforeMergeCells', beforeMergeCells);
    hot.addHook('afterMergeCells', afterMergeCells);
    hot.addHook('afterChange', afterChange);
    sheetsBar.setActiveSheet(alpha.id);

    expect(beforeMergeCells).toHaveBeenCalledTimes(1);
    expect(beforeMergeCells.mock.calls[0][1]).toBe(true);
    expect(afterMergeCells).toHaveBeenCalledTimes(1);
    expect(afterMergeCells.mock.calls[0][2]).toBe(true);
    expect(afterChange.mock.calls.filter(([, source]) => source === 'MergeCells')).toEqual([]);
    expect(hot.getSourceDataAtCell(1, 1)).toBe('kept');
    expect(hot.getCellMeta(0, 0).rowspan).toBe(2);
  });

  it('switches to a sheet whose settings trim the rows a departing merge covers', () => {
    const grid = () => Array.from({ length: 6 }, (_, r) => Array.from({ length: 4 }, (__, c) => `${r}:${c}`));

    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          { name: 'Alpha', data: grid() },
          { name: 'Beta', data: grid(), settings: { trimRows: [4, 5] } },
        ],
      },
      mergeCells: true,
      trimRows: true,
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');
    const [alpha, beta] = sheetsBar.getSheets();

    hot.getPlugin('mergeCells').merge(4, 0, 5, 1);
    sheetsBar.setActiveSheet(beta.id);
    sheetsBar.setActiveSheet(alpha.id);

    expect(() => sheetsBar.setActiveSheet(beta.id)).not.toThrow();
    expect(sheetsBar.getSheets()[1].isActive).toBe(true);
    expect(() => sheetsBar.setActiveSheet(alpha.id)).not.toThrow();
    expect(hot.getCellMeta(4, 0).rowspan).toBe(2);
    expect(hot.getCellMeta(4, 0).colspan).toBe(2);
  });

  it('keeps the merges the user changed over the ones a sheet declares in its settings', () => {
    const grid = () => Array.from({ length: 5 }, (_, r) => Array.from({ length: 4 }, (__, c) => `${r}:${c}`));

    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          { name: 'Plain', data: grid() },
          { name: 'Declared', data: grid(), settings: { mergeCells: [{ row: 0, col: 0, rowspan: 2, colspan: 2 }] } },
        ],
      },
      mergeCells: true,
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');
    const [plain, declared] = sheetsBar.getSheets();
    const mergeCells = hot.getPlugin('mergeCells');
    const merges = () => mergeCells.mergedCellsCollection.mergedCells.map(({ row, col, rowspan, colspan }) => (
      [row, col, rowspan, colspan]
    ));

    sheetsBar.setActiveSheet(declared.id);

    expect(merges()).toEqual([[0, 0, 2, 2]]);

    mergeCells.unmerge(0, 0, 1, 1);
    sheetsBar.setActiveSheet(plain.id);
    sheetsBar.setActiveSheet(declared.id);

    expect(merges()).toEqual([]);

    mergeCells.merge(1, 1, 2, 2);
    sheetsBar.setActiveSheet(plain.id);
    sheetsBar.setActiveSheet(declared.id);

    expect(merges()).toEqual([[1, 1, 2, 2]]);
    expect(hot.getCellMeta(0, 0).rowspan).toBeUndefined();
  });

  it('does not write the cells a sheet\'s declared merges cover into the sheet being left', () => {
    const grid = () => Array.from({ length: 5 }, (_, r) => Array.from({ length: 4 }, (__, c) => `${r}:${c}`));
    const plainData = grid();
    const declaredData = grid();

    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          { name: 'Plain', data: plainData },
          {
            name: 'Declared',
            data: declaredData,
            settings: { mergeCells: [{ row: 0, col: 0, rowspan: 2, colspan: 2 }] },
          },
        ],
      },
      mergeCells: true,
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');
    const [plain, declared] = sheetsBar.getSheets();

    sheetsBar.setActiveSheet(declared.id);

    expect(plainData).toEqual(grid());
    expect(declaredData.slice(0, 2)).toEqual([['0:0', null, '0:2', '0:3'], [null, null, '1:2', '1:3']]);
    expect(hot.getCellMeta(0, 0).rowspan).toBe(2);
    expect(hot.getCellMeta(0, 0).colspan).toBe(2);

    sheetsBar.setActiveSheet(plain.id);

    expect(hot.getData()).toEqual(grid());
  });

  it('does not write into the sheet being left when a sheet returns with its declared merges unmerged', () => {
    const grid = () => Array.from({ length: 5 }, (_, r) => Array.from({ length: 4 }, (__, c) => `${r}:${c}`));
    const plainData = grid();
    const declaredData = grid();

    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          { name: 'Plain', data: plainData },
          {
            name: 'Declared',
            data: declaredData,
            settings: { mergeCells: [{ row: 0, col: 0, rowspan: 2, colspan: 2 }] },
          },
        ],
      },
      mergeCells: true,
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');
    const [plain, declared] = sheetsBar.getSheets();

    sheetsBar.setActiveSheet(declared.id);
    hot.getPlugin('mergeCells').unmerge(0, 0, 1, 1);
    hot.setDataAtCell(1, 1, 'typed');
    sheetsBar.setActiveSheet(plain.id);
    plainData[1][1] = 'plain';
    sheetsBar.setActiveSheet(declared.id);

    expect(plainData[1][1]).toBe('plain');
    expect(hot.getDataAtCell(1, 1)).toBe('typed');
    expect(hot.getPlugin('mergeCells').mergedCellsCollection.mergedCells).toEqual([]);
  });

  it('checks a sheet\'s declared merges against its own size, not the size of the sheet being left', () => {
    const grid = rows => Array.from({ length: rows }, (_, r) => Array.from({ length: 4 }, (__, c) => `${r}:${c}`));
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          { name: 'Short', data: grid(5) },
          { name: 'Tall', data: grid(20), settings: { mergeCells: [{ row: 10, col: 1, rowspan: 2, colspan: 2 }] } },
        ],
      },
      mergeCells: true,
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');
    const [, tall] = sheetsBar.getSheets();

    sheetsBar.setActiveSheet(tall.id);

    expect(hot.getCellMeta(10, 1).rowspan).toBe(2);
    expect(hot.getCellMeta(10, 1).colspan).toBe(2);
    expect(hot.getDataAtCell(11, 2)).toBeNull();
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('builds the opening sheet\'s declared merges when it is active at construction', () => {
    const grid = () => Array.from({ length: 5 }, (_, r) => Array.from({ length: 4 }, (__, c) => `${r}:${c}`));

    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          { name: 'Declared', data: grid(), settings: { mergeCells: [{ row: 0, col: 0, rowspan: 2, colspan: 2 }] } },
          { name: 'Plain', data: grid() },
        ],
      },
      licenseKey: TEST_LICENSE_KEY,
    });

    expect(hot.getCellMeta(0, 0).rowspan).toBe(2);
    expect(hot.getCellMeta(0, 0).colspan).toBe(2);
    expect(hot.getDataAtCell(1, 1)).toBeNull();
  });

  it('does not restore a merge whose rows were all trimmed over another merge', () => {
    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          {
            name: 'Alpha',
            data: Array.from({ length: 8 }, (_, r) => Array.from({ length: 4 }, (__, c) => `${r}:${c}`)),
          },
          { name: 'Beta', data: [['b']] },
        ],
      },
      mergeCells: true,
      trimRows: true,
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');
    const [alpha, beta] = sheetsBar.getSheets();
    const mergeCells = hot.getPlugin('mergeCells');
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

    mergeCells.merge(4, 1, 5, 2);
    mergeCells.merge(2, 0, 3, 1);
    hot.getPlugin('trimRows').trimRows([2, 3]);
    sheetsBar.setActiveSheet(beta.id);
    sheetsBar.setActiveSheet(alpha.id);

    const visible = mergeCells.mergedCellsCollection.mergedCells
      .filter(({ row, col }) => mergeCells.mergedCellsCollection.get(row, col) !== false)
      .map(({ row, col, rowspan, colspan }) => [row, col, rowspan, colspan]);

    expect(visible).toEqual([[2, 1, 2, 2]]);
    expect(hot.getCellMeta(2, 0).spanned).toBeFalsy();
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('does not restore a merge whose rows were all trimmed when nothing sits under it', () => {
    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          {
            name: 'Alpha',
            data: Array.from({ length: 8 }, (_, r) => Array.from({ length: 4 }, (__, c) => `${r}:${c}`)),
          },
          { name: 'Beta', data: [['b']] },
        ],
      },
      mergeCells: true,
      trimRows: true,
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');
    const [alpha, beta] = sheetsBar.getSheets();
    const mergeCells = hot.getPlugin('mergeCells');
    const visible = () => mergeCells.mergedCellsCollection.mergedCells
      .filter(({ row, col }) => mergeCells.mergedCellsCollection.get(row, col) !== false)
      .map(({ row, col, rowspan, colspan }) => [row, col, rowspan, colspan]);

    mergeCells.merge(2, 0, 3, 1);
    hot.getPlugin('trimRows').trimRows([2, 3]);

    expect(visible()).toEqual([]);

    sheetsBar.setActiveSheet(beta.id);
    sheetsBar.setActiveSheet(alpha.id);

    expect(visible()).toEqual([]);
    expect(hot.getCellMeta(2, 0).spanned).toBeFalsy();
    expect(hot.getCellMeta(3, 1).hidden).toBeFalsy();
  });

  it('keeps the live merge over a fully trimmed one created before it', () => {
    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          {
            name: 'Alpha',
            data: Array.from({ length: 8 }, (_, r) => Array.from({ length: 4 }, (__, c) => `${r}:${c}`)),
          },
          { name: 'Beta', data: [['b']] },
        ],
      },
      mergeCells: true,
      trimRows: true,
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');
    const [alpha, beta] = sheetsBar.getSheets();
    const mergeCells = hot.getPlugin('mergeCells');

    mergeCells.merge(2, 0, 3, 1);
    mergeCells.merge(4, 1, 5, 2);
    hot.getPlugin('trimRows').trimRows([2, 3]);
    sheetsBar.setActiveSheet(beta.id);
    sheetsBar.setActiveSheet(alpha.id);

    const visible = mergeCells.mergedCellsCollection.mergedCells
      .filter(({ row, col }) => mergeCells.mergedCellsCollection.get(row, col) !== false)
      .map(({ row, col, rowspan, colspan }) => [row, col, rowspan, colspan]);

    expect(visible).toEqual([[2, 1, 2, 2]]);
    expect(hot.getCellMeta(2, 0).spanned).toBeFalsy();
  });

  it('runs no filter pass on a switch between two sheets that were never filtered', () => {
    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          { name: 'Alpha', data: [['a']] },
          { name: 'Beta', data: [['b']] },
        ],
      },
      filters: true,
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');
    const [alpha, beta] = sheetsBar.getSheets();
    const beforeFilter = jest.fn();

    hot.addHook('beforeFilter', beforeFilter);
    sheetsBar.setActiveSheet(beta.id);
    sheetsBar.setActiveSheet(alpha.id);

    expect(beforeFilter).not.toHaveBeenCalled();
  });

  it('still clears a filter when switching to a sheet that has none', () => {
    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          { name: 'Alpha', data: [['x'], ['y'], ['x']] },
          { name: 'Beta', data: [['x'], ['y'], ['x']] },
        ],
      },
      filters: true,
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');
    const [alpha, beta] = sheetsBar.getSheets();
    const filters = hot.getPlugin('filters');

    sheetsBar.setActiveSheet(beta.id);
    sheetsBar.setActiveSheet(alpha.id);
    filters.addCondition(0, 'eq', ['x']);
    filters.filter();

    expect(hot.countRows()).toBe(2);

    sheetsBar.setActiveSheet(beta.id);

    expect(hot.countRows()).toBe(3);
    expect(filters.exportConditions()).toEqual([]);
  });

  it('keeps the arriving sheet\'s own filter conditions when beforeFilter cancels the restore', () => {
    let vetoFilter = false;

    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          { name: 'Alpha', data: [[1], [2], [3], [4]] },
          { name: 'Beta', data: [[1], [2], [3], [4]] },
        ],
      },
      filters: true,
      beforeFilter: () => (vetoFilter ? false : undefined),
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');
    const [alpha, beta] = sheetsBar.getSheets();
    const filters = hot.getPlugin('filters');

    filters.addCondition(0, 'gt', [2]);
    filters.filter();
    sheetsBar.setActiveSheet(beta.id);
    filters.addCondition(0, 'lt', [2]);
    filters.filter();
    vetoFilter = true;
    sheetsBar.setActiveSheet(alpha.id);

    expect(filters.exportConditions()).toEqual([
      { column: 0, operation: 'conjunction', conditions: [{ name: 'gt', args: [2] }] },
    ]);
    expect(hot.countRows()).toBe(4);
  });

  it('falls back to the arriving sheet\'s conditions when a later filter pass is canceled', () => {
    let vetoFilter = false;

    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          { name: 'Alpha', data: [[1], [2], [3], [4]] },
          { name: 'Beta', data: [[1], [2], [3], [4]] },
        ],
      },
      filters: true,
      beforeFilter: () => (vetoFilter ? false : undefined),
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');
    const [alpha, beta] = sheetsBar.getSheets();
    const filters = hot.getPlugin('filters');

    filters.addCondition(0, 'gt', [2]);
    filters.filter();
    sheetsBar.setActiveSheet(beta.id);
    filters.addCondition(0, 'lt', [2]);
    filters.filter();
    vetoFilter = true;
    sheetsBar.setActiveSheet(alpha.id);
    filters.addCondition(0, 'eq', [1]);
    filters.filter();

    expect(filters.exportConditions()).toEqual([
      { column: 0, operation: 'conjunction', conditions: [{ name: 'gt', args: [2] }] },
    ]);
    expect(hot.getDataAtCol(0)).toEqual([1, 2, 3, 4]);
  });

  it('keeps the arriving sheet\'s sort config when beforeColumnSort cancels the restore', () => {
    let vetoSort = false;

    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          { name: 'Alpha', data: [[3], [1], [2]] },
          { name: 'Beta', data: [['a'], ['c'], ['b']] },
        ],
      },
      columnSorting: true,
      beforeColumnSort: () => (vetoSort ? false : undefined),
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');
    const [alpha, beta] = sheetsBar.getSheets();
    const columnSorting = hot.getPlugin('columnSorting');

    columnSorting.sort({ column: 0, sortOrder: 'asc' });
    sheetsBar.setActiveSheet(beta.id);
    columnSorting.sort({ column: 0, sortOrder: 'desc' });
    vetoSort = true;
    sheetsBar.setActiveSheet(alpha.id);

    expect(columnSorting.getSortConfig()).toEqual([{ column: 0, sortOrder: 'asc' }]);
    expect(hot.getDataAtCol(0)).toEqual([1, 2, 3]);
  });

  it('keeps the sort config a canceling beforeColumnSort listener set during the restore', () => {
    let vetoSort = false;

    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          { name: 'Alpha', data: [[3], [1], [2]] },
          { name: 'Beta', data: [['a']] },
        ],
      },
      columnSorting: true,
      beforeColumnSort(currentSortConfig, destinationSortConfigs) {
        if (!vetoSort) {
          return undefined;
        }

        if (destinationSortConfigs.length > 0) {
          this.getPlugin('columnSorting').setSortConfig({ column: 0, sortOrder: 'desc' });
        }

        return false;
      },
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');
    const [alpha, beta] = sheetsBar.getSheets();
    const columnSorting = hot.getPlugin('columnSorting');

    columnSorting.sort({ column: 0, sortOrder: 'asc' });
    sheetsBar.setActiveSheet(beta.id);
    vetoSort = true;
    sheetsBar.setActiveSheet(alpha.id);

    expect(columnSorting.getSortConfig()).toEqual([{ column: 0, sortOrder: 'desc' }]);
  });

  it('sorts without throwing after a canceled restore on a grid whose sorting was re-enabled', () => {
    let vetoSort = false;

    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          { name: 'Alpha', data: [[3], [1], [2]] },
          { name: 'Beta', data: [['a']] },
        ],
      },
      columnSorting: true,
      beforeColumnSort: () => (vetoSort ? false : undefined),
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');
    const [alpha, beta] = sheetsBar.getSheets();
    const columnSorting = hot.getPlugin('columnSorting');

    columnSorting.sort({ column: 0, sortOrder: 'asc' });
    sheetsBar.setActiveSheet(beta.id);
    hot.updateSettings({ columnSorting: false });
    hot.updateSettings({ columnSorting: true });
    vetoSort = true;
    sheetsBar.setActiveSheet(alpha.id);
    vetoSort = false;

    expect(() => columnSorting.sort({ column: 0, sortOrder: 'desc' })).not.toThrow();
    expect(hot.getDataAtCol(0)).toEqual([3, 2, 1]);
  });

  it('keeps an unfiltered arriving sheet unfiltered when a later filter pass on it is canceled', () => {
    let vetoFilter = false;

    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          { name: 'Alpha', data: [[1], [2], [3], [4]] },
          { name: 'Beta', data: [[1], [2], [3], [4]] },
        ],
      },
      filters: true,
      beforeFilter: () => (vetoFilter ? false : undefined),
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');
    const [alpha, beta] = sheetsBar.getSheets();
    const filters = hot.getPlugin('filters');

    sheetsBar.setActiveSheet(beta.id);
    sheetsBar.setActiveSheet(alpha.id);
    filters.addCondition(0, 'gt', [2]);
    filters.filter();
    sheetsBar.setActiveSheet(beta.id);
    vetoFilter = true;
    filters.addCondition(0, 'eq', [1]);
    filters.filter();

    expect(filters.exportConditions()).toEqual([]);
  });

  it('undoes the first filter on an unfiltered arriving sheet back to no filter', () => {
    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          { name: 'Alpha', data: [[1], [2], [3], [4]] },
          { name: 'Beta', data: [[1], [2], [3], [4]] },
        ],
      },
      filters: true,
      undo: true,
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');
    const [alpha, beta] = sheetsBar.getSheets();
    const filters = hot.getPlugin('filters');

    sheetsBar.setActiveSheet(beta.id);
    sheetsBar.setActiveSheet(alpha.id);
    filters.addCondition(0, 'gt', [2]);
    filters.filter();
    sheetsBar.setActiveSheet(beta.id);
    filters.addCondition(0, 'eq', [1]);
    filters.filter();
    hot.getPlugin('undoRedo').undo();

    expect(filters.exportConditions()).toEqual([]);
    expect(hot.countRows()).toBe(4);
  });

  it('keeps the conditions an afterFilter listener changed during the restore', () => {
    let clearOnNextFilter = false;

    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          { name: 'Alpha', data: [[1], [2], [3], [4]] },
          { name: 'Beta', data: [[1], [2], [3], [4]] },
        ],
      },
      filters: true,
      afterFilter() {
        if (clearOnNextFilter) {
          clearOnNextFilter = false;
          this.getPlugin('filters').clearConditions();
        }
      },
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');
    const [alpha, beta] = sheetsBar.getSheets();
    const filters = hot.getPlugin('filters');

    filters.addCondition(0, 'gt', [2]);
    filters.filter();
    sheetsBar.setActiveSheet(beta.id);
    clearOnNextFilter = true;
    sheetsBar.setActiveSheet(alpha.id);

    expect(filters.exportConditions()).toEqual([]);
  });

  it('shows no sort indicator after a canceled restore of a sheet whose row count changed', () => {
    let vetoSort = false;
    const alphaData = [[3], [1], [2]];

    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          { name: 'Alpha', data: alphaData },
          { name: 'Beta', data: [['a']] },
        ],
      },
      columnSorting: true,
      beforeColumnSort: () => (vetoSort ? false : undefined),
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');
    const [alpha, beta] = sheetsBar.getSheets();
    const columnSorting = hot.getPlugin('columnSorting');

    columnSorting.sort({ column: 0, sortOrder: 'asc' });
    sheetsBar.setActiveSheet(beta.id);
    alphaData.push([0]);
    vetoSort = true;
    sheetsBar.setActiveSheet(alpha.id);

    expect(hot.getDataAtCol(0)).toEqual([3, 1, 2, 0]);
    expect(columnSorting.getSortConfig()).toEqual([]);
  });

  it('keeps a multi-column sort config when beforeColumnSort cancels the restore', () => {
    let vetoSort = false;

    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          { name: 'Alpha', data: [[1, 'b'], [0, 'c'], [1, 'a'], [0, 'd']] },
          { name: 'Beta', data: [['x', 'y']] },
        ],
      },
      multiColumnSorting: true,
      beforeColumnSort: () => (vetoSort ? false : undefined),
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');
    const [alpha, beta] = sheetsBar.getSheets();
    const multiColumnSorting = hot.getPlugin('multiColumnSorting');
    const sortConfig = [{ column: 0, sortOrder: 'asc' }, { column: 1, sortOrder: 'desc' }];

    multiColumnSorting.sort(sortConfig);
    sheetsBar.setActiveSheet(beta.id);
    vetoSort = true;
    sheetsBar.setActiveSheet(alpha.id);

    expect(multiColumnSorting.getSortConfig()).toEqual(sortConfig);
    expect(hot.getData()).toEqual([[0, 'd'], [0, 'c'], [1, 'b'], [1, 'a']]);
  });

  it('passes the departing sheet\'s conditions to beforeFilter as the previous stack on a restore', () => {
    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          { name: 'Alpha', data: [[1], [2], [3], [4]] },
          { name: 'Beta', data: [[1], [2], [3], [4]] },
        ],
      },
      filters: true,
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');
    const [alpha, beta] = sheetsBar.getSheets();
    const filters = hot.getPlugin('filters');
    const beforeFilter = jest.fn();

    filters.addCondition(0, 'gt', [2]);
    filters.filter();
    sheetsBar.setActiveSheet(beta.id);
    filters.addCondition(0, 'lt', [2]);
    filters.filter();
    hot.addHook('beforeFilter', beforeFilter);
    sheetsBar.setActiveSheet(alpha.id);

    expect(beforeFilter).toHaveBeenCalledTimes(1);
    expect(beforeFilter.mock.calls[0][0]).toEqual([
      { column: 0, operation: 'conjunction', conditions: [{ name: 'gt', args: [2] }] },
    ]);
    expect(beforeFilter.mock.calls[0][1]).toEqual([
      { column: 0, operation: 'conjunction', conditions: [{ name: 'lt', args: [2] }] },
    ]);
  });

  it('renames the engine sheet with the tab and rewrites the references to it', () => {
    const engine = HyperFormula.buildEmpty({ licenseKey: 'internal-use-in-handsontable' });

    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          {
            name: 'Budget',
            data: [[100, '=A1*Rates!A1']],
            settings: { formulas: { engine, sheetName: 'Budget' } },
          },
          {
            name: 'Rates',
            data: [[0.23]],
            settings: { formulas: { engine, sheetName: 'Rates' } },
          },
        ],
      },
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');
    const ratesId = sheetsBar.getSheets()[1].id;

    expect(sheetsBar.renameSheet(ratesId, 'Fees')).toBe(true);
    expect(engine.getSheetNames()).toEqual(['Budget', 'Fees']);
    expect(hot.getDataAtCell(0, 1)).toBe(23);
    expect(hot.getSourceDataAtCell(0, 1)).toBe('=A1*Fees!A1');

    sheetsBar.setActiveSheet('Fees');
    hot.setDataAtCell(0, 0, 0.5);
    sheetsBar.setActiveSheet('Budget');

    expect(hot.getDataAtCell(0, 1)).toBe(50);
  });

  it('binds a duplicated sheet to an engine sheet of its own', () => {
    const engine = HyperFormula.buildEmpty({ licenseKey: 'internal-use-in-handsontable' });

    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          {
            name: 'Rates',
            data: [[0.23]],
            settings: { formulas: { engine, sheetName: 'Rates' } },
          },
          { name: 'Other', data: [['x']] },
        ],
      },
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');
    const copy = sheetsBar.duplicateSheet(sheetsBar.getSheets()[0].id);

    expect(copy.name).toBe('Rates (2)');
    expect(engine.getSheetNames()).toEqual(['Rates', 'Rates (2)']);

    sheetsBar.setActiveSheet(copy.id);
    hot.setDataAtCell(0, 0, 0.5);

    expect(engine.getSheetSerialized(engine.getSheetId('Rates'))[0][0]).toBe(0.23);
    expect(engine.getSheetSerialized(engine.getSheetId('Rates (2)'))[0][0]).toBe(0.5);
  });

  it('warns when a sheetName rides on the HyperFormula class instead of an instance', () => {
    const warned = jest.spyOn(console, 'warn').mockImplementation(() => {});

    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          {
            name: 'Budget',
            data: [[1]],
            settings: { formulas: { engine: HyperFormula, sheetName: 'Budget' } },
          },
        ],
      },
      licenseKey: TEST_LICENSE_KEY,
    });

    expect(warned.mock.calls.some(call => String(call[0]).includes('shared engine instance'))).toBe(true);
  });

  it('re-feeds the engine when a rebuilt workbook reuses its sheet names', () => {
    const engine = HyperFormula.buildEmpty({ licenseKey: 'internal-use-in-handsontable' });
    const build = rate => new Handsontable(document.body.appendChild(document.createElement('div')), {
      licenseKey: TEST_LICENSE_KEY,
      sheetsBar: {
        sheets: [
          {
            name: 'Budget',
            data: [[100, '=A1*Rates!A1']],
            settings: { formulas: { engine, sheetName: 'Budget' } },
          },
          {
            name: 'Rates',
            data: [[rate]],
            settings: { formulas: { engine, sheetName: 'Rates' } },
          },
        ],
      },
    });
    const first = build(0.23);

    expect(first.getDataAtCell(0, 1)).toBe(23);
    first.destroy();

    const second = build(0.5);

    expect(second.getDataAtCell(0, 1)).toBe(50);
    second.destroy();
  });

  it('removes a deleted sheet from the engine and frees its name', () => {
    const engine = HyperFormula.buildEmpty({ licenseKey: 'internal-use-in-handsontable' });

    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          { name: 'Rates', data: [[0.23]], settings: { formulas: { engine, sheetName: 'Rates' } } },
          { name: 'Old', data: [[1]], settings: { formulas: { engine, sheetName: 'Old' } } },
          { name: 'Other', data: [['x']] },
        ],
      },
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');

    expect(sheetsBar.removeSheet(sheetsBar.getSheets()[1].id)).toBe(true);
    expect(engine.getSheetNames()).toEqual(['Rates']);

    expect(sheetsBar.renameSheet(sheetsBar.getSheets()[0].id, 'Old')).toBe(true);
    expect(engine.getSheetNames()).toEqual(['Old']);
  });

  it('retranslates the control labels when the language changes', () => {
    registerLanguageDictionary(plPL);

    hot = new Handsontable(container, {
      sheetsBar: true,
      licenseKey: TEST_LICENSE_KEY,
    });
    const labels = () => {
      const bar = hot.rootWrapperElement.querySelector('.ht-sheets-bar');

      return {
        add: bar.querySelector('.ht-sheets-bar__add').getAttribute('aria-label'),
        all: bar.querySelector('.ht-sheets-bar__all').getAttribute('aria-label'),
        pagePrev: bar.querySelector('.ht-sheets-bar__page-prev').getAttribute('aria-label'),
        pageNext: bar.querySelector('.ht-sheets-bar__page-next').getAttribute('aria-label'),
        section: bar.querySelector('.ht-sheets-bar__tabs').getAttribute('aria-label'),
      };
    };
    const labelsIn = dictionary => ({
      add: dictionary[C.SHEETS_BAR_ADD_SHEET],
      all: dictionary[C.SHEETS_BAR_ALL_SHEETS],
      pagePrev: dictionary[C.SHEETS_BAR_PAGE_PREV],
      pageNext: dictionary[C.SHEETS_BAR_PAGE_NEXT],
      section: dictionary[C.SHEETS_BAR_SECTION],
    });

    expect(labels()).toEqual(labelsIn(enUS));
    expect(labels().add).toBe('Add sheet');

    hot.updateSettings({ language: 'pl-PL' });

    expect(labels()).toEqual(labelsIn(plPL));
    expect(labels().add).toBe('Dodaj arkusz');
    Object.keys(labels()).forEach((key) => {
      expect(labelsIn(plPL)[key]).not.toBe(labelsIn(enUS)[key]);
    });
  });

  it('does not carry a runtime freeze onto a sheet that was never visited', () => {
    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          { name: 'A', data: [['a', 'b', 'c']] },
          { name: 'B', data: [['x', 'y', 'z']] },
        ],
      },
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');

    hot.updateSettings({ fixedColumnsStart: 2 });
    sheetsBar.setActiveSheet('B');

    expect(hot.getSettings().fixedColumnsStart).toBe(0);

    sheetsBar.setActiveSheet('A');

    expect(hot.getSettings().fixedColumnsStart).toBe(2);
  });

  it('does not carry a runtime end freeze onto a sheet that was never visited, and brings it back to its own sheet', () => {
    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          { name: 'A', data: [['a', 'b', 'c']] },
          { name: 'B', data: [['x', 'y', 'z']] },
        ],
      },
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');

    hot.updateSettings({ fixedColumnsEnd: 2 });
    sheetsBar.setActiveSheet('B');

    expect(hot.getSettings().fixedColumnsEnd).toBe(0);

    sheetsBar.setActiveSheet('A');

    expect(hot.getSettings().fixedColumnsEnd).toBe(2);
  });

  describe('a freeze written on the table meta, as the freeze bar and ManualColumnFreeze write it', () => {
    const createWorkbook = () => {
      hot = new Handsontable(container, {
        sheetsBar: {
          sheets: [
            { name: 'A', data: [['a', 'b', 'c'], ['d', 'e', 'f'], ['g', 'h', 'i']] },
            { name: 'B', data: [['x', 'y', 'z'], ['u', 'v', 'w'], ['p', 'q', 'r']] },
          ],
        },
        licenseKey: TEST_LICENSE_KEY,
      });

      return hot.getPlugin('sheetsBar');
    };

    it('keeps a count restored on its sheet when the app sends its own value again, as a wrapper does on each render', () => {
      hot = new Handsontable(container, {
        fixedRowsTop: 1,
        sheetsBar: {
          sheets: [
            { name: 'A', data: [['a', 'b', 'c'], ['d', 'e', 'f'], ['g', 'h', 'i']] },
            { name: 'B', data: [['x', 'y', 'z'], ['u', 'v', 'w'], ['p', 'q', 'r']] },
          ],
        },
        licenseKey: TEST_LICENSE_KEY,
      });

      const sheetsBar = hot.getPlugin('sheetsBar');

      // a drag on sheet A, then a visit to sheet B and back
      hot.getSettings().fixedRowsTop = 3;
      hot.render();
      sheetsBar.setActiveSheet('B');

      expect(hot.getSettings().fixedRowsTop).toBe(1);

      sheetsBar.setActiveSheet('A');

      expect(hot.getSettings().fixedRowsTop).toBe(3);

      // the app sends the value it was configured with, which equals the grid-level one
      hot.updateSettings({ fixedRowsTop: 1 });

      expect(hot.getSettings().fixedRowsTop).toBe(3);
    });

    it('does not carry a start freeze onto a sheet that was never visited, and brings it back to its own sheet', () => {
      const sheetsBar = createWorkbook();

      hot.getSettings()._fixedColumnsStart = 2;
      hot.render();

      expect(hot.getSettings().fixedColumnsStart).toBe(2);

      sheetsBar.setActiveSheet('B');

      expect(hot.getSettings().fixedColumnsStart).toBe(0);

      sheetsBar.setActiveSheet('A');

      expect(hot.getSettings().fixedColumnsStart).toBe(2);
    });

    it('does not carry an end freeze onto a sheet that was never visited, and brings it back to its own sheet', () => {
      const sheetsBar = createWorkbook();

      hot.getSettings().fixedColumnsEnd = 2;
      hot.render();
      sheetsBar.setActiveSheet('B');

      expect(hot.getSettings().fixedColumnsEnd).toBe(0);

      sheetsBar.setActiveSheet('A');

      expect(hot.getSettings().fixedColumnsEnd).toBe(2);
    });

    it('does not carry frozen top and bottom rows onto a sheet that was never visited, and brings them back', () => {
      const sheetsBar = createWorkbook();

      hot.getSettings().fixedRowsTop = 1;
      hot.getSettings().fixedRowsBottom = 1;
      hot.render();
      sheetsBar.setActiveSheet('B');

      expect(hot.getSettings().fixedRowsTop).toBe(0);
      expect(hot.getSettings().fixedRowsBottom).toBe(0);

      sheetsBar.setActiveSheet('A');

      expect(hot.getSettings().fixedRowsTop).toBe(1);
      expect(hot.getSettings().fixedRowsBottom).toBe(1);
    });

    it('does not carry frozen rows set with updateSettings onto a sheet that was never visited', () => {
      const sheetsBar = createWorkbook();

      hot.updateSettings({ fixedRowsTop: 2, fixedRowsBottom: 1 });
      sheetsBar.setActiveSheet('B');

      expect(hot.getSettings().fixedRowsTop).toBe(0);
      expect(hot.getSettings().fixedRowsBottom).toBe(0);

      sheetsBar.setActiveSheet('A');

      expect(hot.getSettings().fixedRowsTop).toBe(2);
      expect(hot.getSettings().fixedRowsBottom).toBe(1);
    });

    it('keeps the rows a never-visited sheet declares in its own settings', () => {
      hot = new Handsontable(container, {
        sheetsBar: {
          sheets: [
            { name: 'A', data: [['a', 'b'], ['c', 'd'], ['e', 'f']] },
            { name: 'B', data: [['x', 'y'], ['z', 'w'], ['u', 'v']], settings: { fixedRowsTop: 1 } },
          ],
        },
        licenseKey: TEST_LICENSE_KEY,
      });

      const sheetsBar = hot.getPlugin('sheetsBar');

      sheetsBar.setActiveSheet('B');

      expect(hot.getSettings().fixedRowsTop).toBe(1);

      sheetsBar.setActiveSheet('A');

      expect(hot.getSettings().fixedRowsTop).toBe(0);
    });

    it('gives the grid its own frozen counts back when the plugin is turned off', () => {
      hot = new Handsontable(container, {
        fixedRowsTop: 1,
        sheetsBar: {
          sheets: [
            { name: 'A', data: [['a', 'b'], ['c', 'd'], ['e', 'f']] },
            { name: 'B', data: [['x', 'y'], ['z', 'w'], ['u', 'v']] },
          ],
        },
        licenseKey: TEST_LICENSE_KEY,
      });

      hot.getSettings().fixedRowsTop = 2;
      hot.render();
      hot.updateSettings({ sheetsBar: false });

      expect(hot.getSettings().fixedRowsTop).toBe(1);
    });
  });

  it('keeps the freeze a never-visited sheet declares in its own settings', () => {
    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          { name: 'A', data: [['a', 'b', 'c']] },
          { name: 'B', data: [['x', 'y', 'z']], settings: { fixedColumnsStart: 1 } },
        ],
      },
      licenseKey: TEST_LICENSE_KEY,
    });

    hot.getPlugin('sheetsBar').setActiveSheet('B');

    expect(hot.getSettings().fixedColumnsStart).toBe(1);
  });

  it('keeps the end freeze a never-visited sheet declares in its own settings', () => {
    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          { name: 'A', data: [['a', 'b', 'c']] },
          { name: 'B', data: [['x', 'y', 'z']], settings: { fixedColumnsEnd: 1 } },
        ],
      },
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');

    sheetsBar.setActiveSheet('B');

    expect(hot.getSettings().fixedColumnsEnd).toBe(1);

    // Back and forth: the visited sheet restores its own captured state, the other one stays unfrozen.
    sheetsBar.setActiveSheet('A');

    expect(hot.getSettings().fixedColumnsEnd).toBe(0);

    sheetsBar.setActiveSheet('B');

    expect(hot.getSettings().fixedColumnsEnd).toBe(1);
  });

  it('keeps the view collections a never-visited sheet declares in its own settings', () => {
    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          { name: 'A', data: [['a', 'b', 'c']] },
          {
            name: 'B',
            data: [['x', 'y'], ['q', 'w'], ['e', 'r']],
            settings: { hiddenRows: { rows: [1] } },
          },
        ],
      },
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');

    sheetsBar.setActiveSheet('B');

    expect(hot.getPlugin('hiddenRows').getHiddenRows()).toEqual([1]);

    sheetsBar.setActiveSheet('A');

    expect(hot.getPlugin('hiddenRows').getHiddenRows()).toEqual([]);

    sheetsBar.setActiveSheet('B');

    expect(hot.getPlugin('hiddenRows').getHiddenRows()).toEqual([1]);
  });

  it('renders the bar on the edge the position setting names, and moves with it', () => {
    hot = new Handsontable(container, {
      data: [['a']],
      sheetsBar: { position: 'top' },
      licenseKey: TEST_LICENSE_KEY,
    });
    const slotOf = () => hot.rootWrapperElement.querySelector('.ht-sheets-bar').parentElement.className;

    expect(slotOf()).toContain('ht-slot-top');

    hot.updateSettings({ sheetsBar: { position: 'bottom' } });

    expect(slotOf()).toContain('ht-slot-bottom');

    hot.updateSettings({ sheetsBar: true });

    expect(slotOf()).toContain('ht-slot-bottom');
  });

  it('restores a sheet without throwing when manual row resizing is on', () => {
    hot = new Handsontable(container, {
      manualRowResize: true,
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }, { name: 'B', data: [['b']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });

    hot.getPlugin('manualRowResize').setManualSize(0, 60);

    expect(() => hot.getPlugin('sheetsBar').setActiveSheet('B')).not.toThrow();
    expect(() => hot.getPlugin('sheetsBar').setActiveSheet('A')).not.toThrow();
  });

  it('applies the initially active sheet\'s settings during construction, before `activeSheet` is switched', () => {
    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          { name: 'A', data: [['a']], settings: { readOnly: true } },
          { name: 'B', data: [['b']] },
        ],
      },
      licenseKey: TEST_LICENSE_KEY,
    });

    expect(hot.getSettings().readOnly).toBe(true);
    expect(hot.getDataAtCell(0, 0)).toBe('a');
  });

  it('renders the bar into the bottom slot with controls', () => {
    hot = new Handsontable(container, {
      data: [['x']],
      sheetsBar: true,
      licenseKey: TEST_LICENSE_KEY,
    });

    const bar = hot.rootWrapperElement.querySelector('.ht-sheets-bar');

    expect(bar).not.toBe(null);
    expect(bar.closest('.ht-slot-bottom')).not.toBe(null);
    expect(bar.querySelector('.ht-sheets-bar__add')).not.toBe(null);
    expect(bar.querySelector('.ht-sheets-bar__all')).not.toBe(null);
  });

  it('renders into a custom uiContainer and skips the slot', () => {
    const uiHost = document.createElement('div');

    document.body.appendChild(uiHost);
    hot = new Handsontable(container, {
      data: [['x']],
      sheetsBar: { uiContainer: uiHost },
      licenseKey: TEST_LICENSE_KEY,
    });

    expect(uiHost.querySelector('.ht-sheets-bar')).not.toBe(null);
    expect(hot.rootWrapperElement.querySelector('.ht-slot-bottom .ht-sheets-bar')).toBe(null);
    uiHost.remove();
  });

  describe('selection and presses on the bar', () => {
    const twoSheets = () => [
      { name: 'A', data: [['a1', 'a2'], ['a3', 'a4']] },
      { name: 'B', data: [['b1', 'b2'], ['b3', 'b4']] },
    ];
    const press = (element) => {
      element.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, composed: true, button: 0 }));
      element.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, composed: true, button: 0 }));
    };

    it('leaves no selection behind on a sheet that was never visited', () => {
      hot = new Handsontable(container, {
        sheetsBar: { sheets: twoSheets() },
        licenseKey: TEST_LICENSE_KEY,
      });

      hot.selectCell(1, 0);
      hot.getPlugin('sheetsBar').setActiveSheet('B');

      expect(hot.getSelected()).toBeUndefined();

      hot.getPlugin('sheetsBar').setActiveSheet('A');

      expect(hot.getSelected()).toEqual([[1, 0, 1, 0]]);
    });

    it('saves an editor left open by an API switch into the sheet it leaves', () => {
      hot = new Handsontable(container, {
        sheetsBar: { sheets: twoSheets() },
        licenseKey: TEST_LICENSE_KEY,
      });

      const sheetsBar = hot.getPlugin('sheetsBar');

      sheetsBar.setActiveSheet('B');
      hot.selectCell(0, 0);
      sheetsBar.setActiveSheet('A');
      hot.selectCell(0, 0);

      const editor = hot.getActiveEditor();

      editor.beginEditing();
      editor.setValue('typed');
      sheetsBar.setActiveSheet('B');

      expect(hot.getDataAtCell(0, 0)).toBe('b1');

      hot.getPlugin('sheetsBar').setActiveSheet('A');

      expect(hot.getDataAtCell(0, 0)).toBe('typed');
    });

    it('keeps the selection on a press on a bar rendered into a uiContainer', () => {
      const uiHost = document.createElement('div');
      const outside = document.createElement('div');

      document.body.append(uiHost, outside);
      hot = new Handsontable(container, {
        sheetsBar: { sheets: twoSheets(), uiContainer: uiHost },
        licenseKey: TEST_LICENSE_KEY,
      });

      hot.selectCell(1, 1);
      press(uiHost.querySelector('.ht-sheets-bar__tab'));

      expect(hot.getSelected()).toEqual([[1, 1, 1, 1]]);

      press(outside);

      expect(hot.getSelected()).toBeUndefined();
      uiHost.remove();
      outside.remove();
    });

    it('stops exempting the bar from outside clicks once the plugin is disabled', () => {
      hot = new Handsontable(container, {
        sheetsBar: { sheets: twoSheets() },
        licenseKey: TEST_LICENSE_KEY,
      });

      const bar = hot.rootWrapperElement.querySelector('.ht-sheets-bar');

      expect(hot.getFocusManager().isPathOutsideClickExempt([bar])).toBe(true);

      hot.updateSettings({ sheetsBar: false });

      expect(hot.getFocusManager().isPathOutsideClickExempt([bar])).toBe(false);
    });

    it('keeps a key typed in the bar from opening the cell editor', () => {
      hot = new Handsontable(container, {
        sheetsBar: { sheets: twoSheets() },
        licenseKey: TEST_LICENSE_KEY,
      });

      const keyDown = element => element.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'q', keyCode: 81, bubbles: true, composed: true }),
      );

      hot.selectCell(0, 0);
      hot.listen();

      const hostKeys = [];
      const onHostKeyDown = event => hostKeys.push(event.key);

      window.addEventListener('keydown', onHostKeyDown);
      keyDown(hot.rootWrapperElement.querySelector('.ht-sheets-bar__tab'));
      window.removeEventListener('keydown', onHostKeyDown);

      expect(hot.getActiveEditor().isOpened()).toBe(false);
      expect(hostKeys).toEqual(['q']);

      keyDown(document.body);

      expect(hot.getActiveEditor().isOpened()).toBe(true);
    });

    it('keeps the selection on a press on the bar when outsideClickDeselects is a function', () => {
      const outside = document.createElement('div');
      const outsideClickDeselects = jest.fn(() => true);

      document.body.appendChild(outside);
      hot = new Handsontable(container, {
        outsideClickDeselects,
        sheetsBar: { sheets: twoSheets() },
        licenseKey: TEST_LICENSE_KEY,
      });

      hot.selectCell(1, 1);
      press(hot.rootWrapperElement.querySelector('.ht-sheets-bar__tab'));

      expect(hot.getSelected()).toEqual([[1, 1, 1, 1]]);
      expect(outsideClickDeselects).not.toHaveBeenCalled();

      press(outside);

      expect(outsideClickDeselects).toHaveBeenCalled();
      expect(hot.getSelected()).toBeUndefined();
      outside.remove();
    });

    it('leaves no selection behind when the stored one no longer fits the sheet', () => {
      const dataA = [['a1'], ['a2'], ['a3'], ['a4']];

      hot = new Handsontable(container, {
        sheetsBar: {
          sheets: [
            { name: 'A', data: dataA },
            { name: 'B', data: [['b1'], ['b2'], ['b3'], ['b4']] },
          ],
        },
        licenseKey: TEST_LICENSE_KEY,
      });

      const sheetsBar = hot.getPlugin('sheetsBar');

      hot.selectCell(3, 0);
      sheetsBar.setActiveSheet('B');
      hot.selectCell(3, 0);
      dataA.length = 1;
      sheetsBar.setActiveSheet('A');

      expect(hot.getDataAtCol(0)).toEqual(['a1']);
      expect(hot.getSelected()).toBeUndefined();
    });
  });

  it('hides controls when `controls: false`', () => {
    hot = new Handsontable(container, {
      data: [['x']],
      sheetsBar: { controls: false },
      licenseKey: TEST_LICENSE_KEY,
    });

    const bar = hot.rootWrapperElement.querySelector('.ht-sheets-bar');

    expect(bar.querySelector('.ht-sheets-bar__controls').hidden).toBe(true);
  });

  it('renders one tab per sheet, marks the active one, and switches on click', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }, { name: 'B', data: [['b']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });

    const tabs = hot.rootWrapperElement.querySelectorAll('.ht-sheets-bar__tab');

    expect(tabs.length).toBe(2);
    // The tab is the control, so it is the tab that carries the state.
    expect(tabs[0].getAttribute('aria-current')).toBe('true');
    expect(tabs[1].getAttribute('aria-current')).toBe(null);

    tabs[1].querySelector('.ht-sheets-bar__tab-label').click();

    expect(hot.getDataAtCell(0, 0)).toBe('b');
    expect(
      hot.rootWrapperElement
        .querySelectorAll('.ht-sheets-bar__tab')[1]
        .getAttribute('aria-current'),
    ).toBe('true');
  });

  it('activates the sheet when clicking the tab surface outside the label button', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }, { name: 'B', data: [['b']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });

    hot.rootWrapperElement.querySelectorAll('.ht-sheets-bar__tab')[1].click();

    expect(hot.getDataAtCell(0, 0)).toBe('b');
  });

  it('leaves the sheet alone when the menu trigger of the active tab is clicked', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }, { name: 'B', data: [['b']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });

    hot.rootWrapperElement
      .querySelectorAll('.ht-sheets-bar__tab')[0]
      .querySelector('.ht-sheets-bar__tab-chevron')
      .click();

    expect(hot.getDataAtCell(0, 0)).toBe('a');
  });

  it('only moves to the sheet when the menu trigger of another tab is clicked', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }, { name: 'B', data: [['b']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });

    const opened = jest.spyOn(SheetsBarMenus.prototype, 'openTabMenu').mockImplementation(() => {});

    // A menu acts on a sheet, so the first click brings you to it and opens nothing. The
    // second click — by then on the active tab — is the one that opens the menu.
    hot.rootWrapperElement
      .querySelectorAll('.ht-sheets-bar__tab')[1]
      .querySelector('.ht-sheets-bar__tab-chevron')
      .click();

    expect(hot.getDataAtCell(0, 0)).toBe('b');
    expect(opened).not.toHaveBeenCalled();

    hot.rootWrapperElement
      .querySelectorAll('.ht-sheets-bar__tab')[1]
      .querySelector('.ht-sheets-bar__tab-chevron')
      .click();

    expect(opened).toHaveBeenCalledTimes(1);
  });

  it('starts rename when double-clicking the tab surface outside the label button', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });

    hot.rootWrapperElement
      .querySelector('.ht-sheets-bar__tab')
      .dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));

    expect(hot.rootWrapperElement.querySelector('.ht-sheets-bar__tab-rename')).not.toBe(null);
  });

  it('opens the tab menu on right-click, anchored to the tab it belongs to', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }, { name: 'B', data: [['b']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });

    const opened = jest.spyOn(SheetsBarMenus.prototype, 'openTabMenu').mockImplementation(() => {});
    const tab = hot.rootWrapperElement.querySelectorAll('.ht-sheets-bar__tab')[1];
    const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 });

    tab.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(opened).toHaveBeenCalledTimes(1);
    // Right-clicking another sheet moves there first, which repaints the strip — the anchor is
    // the rebuilt tab, not the detached one the gesture started on. The tab is the anchor
    // because it is the control: it takes the focus back when the menu closes.
    expect(hot.getDataAtCell(0, 0)).toBe('b');
    expect(opened.mock.calls[0][0]).toBe(hot.rootWrapperElement.querySelectorAll('.ht-sheets-bar__tab')[1]);
    expect(opened.mock.calls[0][1].positionTarget).toBe(
      hot.rootWrapperElement
        .querySelectorAll('.ht-sheets-bar__tab')[1]
        .querySelector('.ht-sheets-bar__tab-chevron'),
    );
    // Summoned by pointer, so the menu must not preselect an item.
    expect(opened.mock.calls[0][1].selectFirstItem).toBe(false);
  });

  it('writes a sheet name into the menu item wrapper as text, never as markup', () => {
    const hostile = '<img src=x onerror=alert(1)>';

    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: hostile, data: [['a']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });

    let items = null;

    jest.spyOn(Menu.prototype, 'setMenuItems').mockImplementation((menuItems) => {
      items = menuItems;
    });
    jest.spyOn(Menu.prototype, 'open').mockImplementation(() => {});

    hot.rootWrapperElement.querySelector('.ht-sheets-bar__all').click();

    const wrapper = document.createElement('div');
    const returned = items[0].renderer(null, wrapper);

    // The name fills the wrapper the menu already built, as text — a sheet name can carry
    // anything a persisted workbook put there, and the shared Menu would otherwise set it
    // through `innerHTML`.
    expect(returned).toBe(wrapper);
    // The row of the active sheet also carries the mark, whose own character sits before the
    // name — the name itself still arrives as text and builds no elements. The only elements in
    // the wrapper are the mark span, the icon element it carries, and the name span - none of
    // them comes from the sheet name string, so a hostile name still builds nothing.
    expect(wrapper.textContent.endsWith(hostile)).toBe(true);
    expect(wrapper.querySelector('img')).toBe(null);
    expect(wrapper.querySelectorAll('*')).toHaveLength(3);
    expect(wrapper.querySelector('.ht-sheets-bar__menu-item-name').textContent).toBe(hostile);
    expect(wrapper.querySelector('.ht-menu__mark.ht-menu__mark--checked.selected')).not.toBe(null);
    expect(wrapper.querySelector('.selected > .ht-icon')).not.toBe(null);
  });

  it('switches to the sheet the add button just created', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });

    hot.rootWrapperElement.querySelector('.ht-sheets-bar__add').click();

    const sheets = hot.getPlugin('sheetsBar').getSheets();

    expect(sheets).toHaveLength(2);
    expect(sheets[1].isActive).toBe(true);
    expect(hot.rootWrapperElement.querySelector('.ht-sheets-bar__tab--active .ht-sheets-bar__tab-label').textContent)
      .toBe(sheets[1].name);
  });

  it('leaves the active sheet alone when a sheet is added through the API', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });

    // A script building a workbook must not drag the grid through every sheet it creates.
    hot.getPlugin('sheetsBar').addSheet('Added');

    const sheets = hot.getPlugin('sheetsBar').getSheets();

    expect(sheets.map(sheet => sheet.name)).toEqual(['A', 'Added']);
    expect(sheets[0].isActive).toBe(true);
  });

  it('renders a duplicated tab next to its original, not at the end of the strip', () => {
    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [{ name: 'A', data: [['a']] }, { name: 'B', data: [['b']] }, { name: 'C', data: [['c']] }],
      },
      licenseKey: TEST_LICENSE_KEY,
    });

    const middleId = hot.getPlugin('sheetsBar').getSheets()[1].id;

    getTabMenuActions(hot, middleId).duplicate(middleId);

    const names = Array.from(hot.rootWrapperElement.querySelectorAll('.ht-sheets-bar__tab-label'))
      .map(label => label.textContent);

    expect(names).toEqual(['A', 'B', 'B (2)', 'C']);
  });

  it('offers both move items as disabled when a lone sheet has nowhere to go', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'Only', data: [['a']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });

    const opened = jest.spyOn(SheetsBarMenus.prototype, 'openTabMenu').mockImplementation(() => {});

    hot.rootWrapperElement.querySelector('.ht-sheets-bar__tab-chevron').click();

    expect(opened.mock.calls[0][1].canMoveLeft).toBe(false);
    expect(opened.mock.calls[0][1].canMoveRight).toBe(false);
  });

  it('disables only the move that would run off the end of the strip', () => {
    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [{ name: 'A', data: [['a']] }, { name: 'B', data: [['b']] }, { name: 'C', data: [['c']] }],
      },
      licenseKey: TEST_LICENSE_KEY,
    });

    const opened = jest.spyOn(SheetsBarMenus.prototype, 'openTabMenu').mockImplementation(() => {});

    // Right-click: the one gesture that opens the menu of a tab you are not currently on.
    [0, 1, 2].forEach((index) => {
      hot.rootWrapperElement.querySelectorAll('.ht-sheets-bar__tab')[index]
        .dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    });

    expect(opened.mock.calls.map(call => [call[1].canMoveLeft, call[1].canMoveRight])).toEqual([
      [false, true],
      [true, true],
      [true, false],
    ]);
  });

  it('mirrors the move affordances under RTL, so they match the moves themselves', () => {
    hot = new Handsontable(container, {
      layoutDirection: 'rtl',
      sheetsBar: {
        sheets: [{ name: 'A', data: [['a']] }, { name: 'B', data: [['b']] }, { name: 'C', data: [['c']] }],
      },
      licenseKey: TEST_LICENSE_KEY,
    });

    const opened = jest.spyOn(SheetsBarMenus.prototype, 'openTabMenu').mockImplementation(() => {});

    [0, 1, 2].forEach((index) => {
      hot.rootWrapperElement.querySelectorAll('.ht-sheets-bar__tab')[index]
        .dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    });

    // Under RTL the sheet at index 0 is the rightmost tab, so "move right" is the one with
    // nowhere to go — the mirror image of the LTR case, and the direction `#moveSheet()`
    // already mirrors.
    expect(opened.mock.calls.map(call => [call[1].canMoveLeft, call[1].canMoveRight])).toEqual([
      [true, false],
      [true, true],
      [false, true],
    ]);
  });

  it('leaves the rename input its own context menu', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });

    hot.rootWrapperElement
      .querySelector('.ht-sheets-bar__tab')
      .dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));

    const opened = jest.spyOn(SheetsBarMenus.prototype, 'openTabMenu').mockImplementation(() => {});
    const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 });

    hot.rootWrapperElement.querySelector('.ht-sheets-bar__tab-rename').dispatchEvent(event);

    expect(event.defaultPrevented).toBe(false);
    expect(opened).not.toHaveBeenCalled();
  });

  it('hides the tab menu trigger while the tab is being renamed', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });

    const tab = hot.rootWrapperElement.querySelector('.ht-sheets-bar__tab');

    expect(tab.classList.contains('ht-sheets-bar__tab--renaming')).toBe(false);

    tab.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));

    const renamingTab = hot.rootWrapperElement.querySelector('.ht-sheets-bar__tab');

    expect(renamingTab.classList.contains('ht-sheets-bar__tab--renaming')).toBe(true);
    expect(renamingTab.querySelector('.ht-sheets-bar__tab-chevron')).not.toBe(null);
  });

  it('restores the tab menu trigger once the rename ends', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });

    hot.rootWrapperElement
      .querySelector('.ht-sheets-bar__tab')
      .dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));

    const input = hot.rootWrapperElement.querySelector('.ht-sheets-bar__tab-rename');

    input.value = 'Renamed';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

    const tab = hot.rootWrapperElement.querySelector('.ht-sheets-bar__tab');

    expect(tab.classList.contains('ht-sheets-bar__tab--renaming')).toBe(false);
    expect(hot.rootWrapperElement.querySelector('.ht-sheets-bar__tab-rename-mirror')).toBe(null);
  });

  it('sizes the rename input from a mirror that tracks what is typed', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });

    hot.rootWrapperElement
      .querySelector('.ht-sheets-bar__tab')
      .dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));

    const input = hot.rootWrapperElement.querySelector('.ht-sheets-bar__tab-rename');
    const mirror = hot.rootWrapperElement.querySelector('.ht-sheets-bar__tab-rename-mirror');

    // jsdom has no layout, so every measurement reads 0 — the width that a real browser
    // produces is covered by the Playwright spec. What is verifiable here is that the input
    // is sized from the mirror at all, and that the mirror follows the typed value.
    expect(mirror).not.toBe(null);
    expect(mirror.textContent).toBe('A');
    expect(input.style.width).toMatch(/^\d+(\.\d+)?px$/);

    input.value = 'A much longer sheet name';
    input.dispatchEvent(new Event('input', { bubbles: true }));

    expect(mirror.textContent).toBe('A much longer sheet name');
  });

  it('waits with the length cap until an IME composition ends, so the session is not cancelled', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });

    hot.rootWrapperElement
      .querySelector('.ht-sheets-bar__tab')
      .dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));

    const input = hot.rootWrapperElement.querySelector('.ht-sheets-bar__tab-rename');
    const overLimit = 'あ'.repeat(55);

    // Mid-composition the value belongs to the IME — writing `input.value` there cancels the
    // session — so an over-limit candidate must pass through untouched.
    input.value = overLimit;
    input.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true }));

    expect(input.value).toBe(overLimit);

    input.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));

    expect(input.value).toBe('あ'.repeat(50));
  });

  it('keeps the rename input alive when it is clicked or double-clicked', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });

    hot.rootWrapperElement
      .querySelector('.ht-sheets-bar__tab-label')
      .dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));

    const input = hot.rootWrapperElement.querySelector('.ht-sheets-bar__tab-rename');

    input.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    input.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));

    expect(hot.rootWrapperElement.querySelector('.ht-sheets-bar__tab-rename')).toBe(input);
  });

  it('re-renders tabs after addSheet', () => {
    hot = new Handsontable(container, {
      data: [['x']],
      sheetsBar: true,
      licenseKey: TEST_LICENSE_KEY,
    });

    hot.getPlugin('sheetsBar').addSheet();

    expect(hot.rootWrapperElement.querySelectorAll('.ht-sheets-bar__tab').length).toBe(2);
  });

  it('rename through the tab strip commits into the model and fires hooks once', () => {
    const after = jasmine.createSpy('after');

    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }, { name: 'B', data: [['b']] }] },
      afterSheetTabRename: after,
      licenseKey: TEST_LICENSE_KEY,
    });

    const label = hot.rootWrapperElement.querySelector('.ht-sheets-bar__tab-label');

    label.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));

    const input = hot.rootWrapperElement.querySelector('.ht-sheets-bar__tab-rename');

    input.value = 'Budget';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

    expect(after).toHaveBeenCalledTimes(1);
    expect(hot.getPlugin('sheetsBar').getSheets()[0].name).toBe('Budget');
  });

  it('rejecting rename via beforeSheetTabRename keeps the old name', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }] },
      beforeSheetTabRename: () => false,
      licenseKey: TEST_LICENSE_KEY,
    });

    const label = hot.rootWrapperElement.querySelector('.ht-sheets-bar__tab-label');

    label.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));

    const input = hot.rootWrapperElement.querySelector('.ht-sheets-bar__tab-rename');

    input.value = 'X';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

    expect(hot.getPlugin('sheetsBar').getSheets()[0].name).toBe('A');
  });

  it('rename is a no-op when the name is unchanged (no hooks fired)', () => {
    const before = jasmine.createSpy('before');
    const after = jasmine.createSpy('after');

    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }] },
      beforeSheetTabRename: before,
      afterSheetTabRename: after,
      licenseKey: TEST_LICENSE_KEY,
    });

    const label = hot.rootWrapperElement.querySelector('.ht-sheets-bar__tab-label');

    label.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));

    const input = hot.rootWrapperElement.querySelector('.ht-sheets-bar__tab-rename');

    input.value = 'A';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

    expect(before).not.toHaveBeenCalled();
    expect(after).not.toHaveBeenCalled();
    expect(hot.rootWrapperElement.querySelector('.ht-sheets-bar__tab-label').textContent).toBe('A');
  });

  it('rename is rejected when the name collides with another sheet, keeping the old name', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }, { name: 'B', data: [['b']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });

    const label = hot.rootWrapperElement.querySelector('.ht-sheets-bar__tab-label');

    label.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));

    const input = hot.rootWrapperElement.querySelector('.ht-sheets-bar__tab-rename');

    input.value = 'B';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

    expect(hot.getPlugin('sheetsBar').getSheets()[0].name).toBe('A');
  });

  it('#removeSheet refuses to remove the only remaining sheet', () => {
    const after = jasmine.createSpy('after');

    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }] },
      afterSheetTabRemove: after,
      licenseKey: TEST_LICENSE_KEY,
    });

    const id = hot.getPlugin('sheetsBar').getSheets()[0].id;
    const actions = getTabMenuActions(hot, id);

    actions.remove(id);

    expect(after).not.toHaveBeenCalled();
    expect(hot.getPlugin('sheetsBar').getSheets().length).toBe(1);
  });

  it('#removeSheet removes the active sheet and switches the grid to the model-picked neighbor', () => {
    const after = jasmine.createSpy('after');

    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }, { name: 'B', data: [['b']] }] },
      afterSheetTabRemove: after,
      licenseKey: TEST_LICENSE_KEY,
    });

    const activeId = hot.getPlugin('sheetsBar').getSheets()[0].id;
    const actions = getTabMenuActions(hot, activeId);

    actions.remove(activeId);

    expect(after).toHaveBeenCalledTimes(1);
    expect(hot.getPlugin('sheetsBar').getSheets().map(s => s.name)).toEqual(['B']);
    expect(hot.getDataAtCell(0, 0)).toBe('b');
  });

  it('#removeSheet aborts, without touching the model or the grid, when the neighbor switch is cancelled', () => {
    const afterRemoved = jasmine.createSpy('afterRemoved');

    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }, { name: 'B', data: [['b']] }] },
      beforeSheetTabChange: () => false,
      afterSheetTabRemove: afterRemoved,
      licenseKey: TEST_LICENSE_KEY,
    });

    const activeId = hot.getPlugin('sheetsBar').getSheets()[0].id;
    const actions = getTabMenuActions(hot, activeId);

    actions.remove(activeId);

    expect(afterRemoved).not.toHaveBeenCalled();
    expect(hot.getPlugin('sheetsBar').getSheets().map(s => s.name)).toEqual(['A', 'B']);
    expect(hot.getDataAtCell(0, 0)).toBe('a');
  });

  it('a beforeSheetTabRemove listener cancels the removal of a non-active sheet', () => {
    const afterRemoved = jasmine.createSpy('afterRemoved');

    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }, { name: 'B', data: [['b']] }] },
      beforeSheetTabRemove: () => false,
      afterSheetTabRemove: afterRemoved,
      licenseKey: TEST_LICENSE_KEY,
    });

    const targetId = hot.getPlugin('sheetsBar').getSheets()[1].id;
    const actions = getTabMenuActions(hot, targetId);

    actions.remove(targetId);

    expect(afterRemoved).not.toHaveBeenCalled();
    expect(hot.getPlugin('sheetsBar').getSheets().map(s => s.name)).toEqual(['A', 'B']);
  });

  it('moving a tab right reorders the sheets and fires the move hook once', () => {
    const afterMoved = jasmine.createSpy('afterMoved');

    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }, { name: 'B', data: [['b']] }] },
      afterSheetTabMove: afterMoved,
      licenseKey: TEST_LICENSE_KEY,
    });

    const firstId = hot.getPlugin('sheetsBar').getSheets()[0].id;
    const actions = getTabMenuActions(hot, firstId);

    actions.moveRight(firstId);

    expect(afterMoved).toHaveBeenCalledTimes(1);
    expect(hot.getPlugin('sheetsBar').getSheets().map(s => s.name)).toEqual(['B', 'A']);
  });

  it('moving the last tab right is a no-op (out of range, no hook fired)', () => {
    const afterMoved = jasmine.createSpy('afterMoved');

    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }, { name: 'B', data: [['b']] }] },
      afterSheetTabMove: afterMoved,
      licenseKey: TEST_LICENSE_KEY,
    });

    const lastId = hot.getPlugin('sheetsBar').getSheets()[1].id;
    const actions = getTabMenuActions(hot, lastId);

    actions.moveRight(lastId);

    expect(afterMoved).not.toHaveBeenCalled();
    expect(hot.getPlugin('sheetsBar').getSheets().map(s => s.name)).toEqual(['A', 'B']);
  });

  it('moving the first tab left is a no-op (out of range, no hook fired)', () => {
    const afterMoved = jasmine.createSpy('afterMoved');

    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }, { name: 'B', data: [['b']] }] },
      afterSheetTabMove: afterMoved,
      licenseKey: TEST_LICENSE_KEY,
    });

    const firstId = hot.getPlugin('sheetsBar').getSheets()[0].id;
    const actions = getTabMenuActions(hot, firstId);

    actions.moveLeft(firstId);

    expect(afterMoved).not.toHaveBeenCalled();
    expect(hot.getPlugin('sheetsBar').getSheets().map(s => s.name)).toEqual(['A', 'B']);
  });

  it('a beforeSheetTabMove listener cancels the move', () => {
    const afterMoved = jasmine.createSpy('afterMoved');

    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }, { name: 'B', data: [['b']] }] },
      beforeSheetTabMove: () => false,
      afterSheetTabMove: afterMoved,
      licenseKey: TEST_LICENSE_KEY,
    });

    const firstId = hot.getPlugin('sheetsBar').getSheets()[0].id;
    const actions = getTabMenuActions(hot, firstId);

    actions.moveRight(firstId);

    expect(afterMoved).not.toHaveBeenCalled();
    expect(hot.getPlugin('sheetsBar').getSheets().map(s => s.name)).toEqual(['A', 'B']);
  });

  it('moves a sheet to an absolute index and reports it through the hooks', () => {
    const before = jest.fn();
    const after = jest.fn();

    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [{ name: 'A', data: [['a']] }, { name: 'B', data: [['b']] }, { name: 'C', data: [['c']] }],
      },
      beforeSheetTabMove: before,
      afterSheetTabMove: after,
      licenseKey: TEST_LICENSE_KEY,
    });

    const plugin = hot.getPlugin('sheetsBar');
    const movedId = plugin.getSheets()[0].id;

    plugin.moveSheetToIndex(movedId, 2);

    expect(plugin.getSheets().map(sheet => sheet.name)).toEqual(['B', 'C', 'A']);
    // The public entry point reports the API source, matching `addSheet`; the drag passes
    // `SheetsBar.ui` explicitly.
    expect(before).toHaveBeenCalledWith(movedId, 2, 'SheetsBar.api');
    expect(after).toHaveBeenCalledWith(movedId, 2, 'SheetsBar.api');
  });

  it('leaves the order untouched when a beforeSheetTabMove listener cancels', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }, { name: 'B', data: [['b']] }] },
      beforeSheetTabMove: () => false,
      licenseKey: TEST_LICENSE_KEY,
    });

    const plugin = hot.getPlugin('sheetsBar');

    expect(plugin.moveSheetToIndex(plugin.getSheets()[0].id, 1)).toBe(false);
    expect(plugin.getSheets().map(sheet => sheet.name)).toEqual(['A', 'B']);
  });

  it('rejects an index that is out of range or unchanged', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }, { name: 'B', data: [['b']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });

    const plugin = hot.getPlugin('sheetsBar');
    const id = plugin.getSheets()[0].id;

    expect(plugin.moveSheetToIndex(id, 0)).toBe(false);
    expect(plugin.moveSheetToIndex(id, 5)).toBe(false);
    expect(plugin.moveSheetToIndex(id, -1)).toBe(false);
  });

  it('commits a tab drag through the plugin move path', () => {
    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [{ name: 'A', data: [['a']] }, { name: 'B', data: [['b']] }, { name: 'C', data: [['c']] }],
      },
      licenseKey: TEST_LICENSE_KEY,
    });

    const plugin = hot.getPlugin('sheetsBar');
    const movedId = plugin.getSheets()[0].id;
    const tabStrip = liveTabStrip();

    // The controller reports a landing index; this is the wiring under test, not the gesture.
    tabStrip.runLocalHooks('tabDragCommit', movedId, 2);

    expect(plugin.getSheets().map(sheet => sheet.name)).toEqual(['B', 'C', 'A']);
  });

  it('repaints the strip from the model when a beforeSheetTabMove listener cancels a drag', () => {
    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [{ name: 'A', data: [['a']] }, { name: 'B', data: [['b']] }, { name: 'C', data: [['c']] }],
      },
      beforeSheetTabMove: () => false,
      licenseKey: TEST_LICENSE_KEY,
    });

    const plugin = hot.getPlugin('sheetsBar');
    const movedId = plugin.getSheets()[0].id;
    const stripHost = hot.rootWrapperElement.querySelector('.ht-sheets-bar__tabs');
    const tabStrip = liveTabStrip();

    // Reproduces what `TabDrag` leaves behind mid-gesture: the dragged tab's DOM node is
    // already relocated (the same `insertBefore` it uses), while the model is untouched until
    // the commit. The DOM alone would read `['B', 'C', 'A']` at this point.
    stripHost.insertBefore(stripHost.firstElementChild, null);

    tabStrip.runLocalHooks('tabDragCommit', movedId, 2);

    const renderedNames = Array.from(hot.rootWrapperElement.querySelectorAll('.ht-sheets-bar__tab-label'))
      .map(label => label.textContent);

    // The defect this guards was a DOM/model split: the model rejects the move, but without a
    // repaint the DOM tab the drag had already relocated stayed where the gesture left it.
    // Asserting only `getSheets()` would miss that split entirely.
    expect(renderedNames).toEqual(['A', 'B', 'C']);
    expect(plugin.getSheets().map(sheet => sheet.name)).toEqual(['A', 'B', 'C']);
  });

  it('starts a drag on pointerdown on a tab label', () => {
    const startSpy = jest.spyOn(TabDrag.prototype, 'start');
    const { host, strip } = buildTabStrip([{ id: 1, name: 'A', isActive: true }]);
    const tab = host.querySelector('[data-sheet-id="1"]');
    const label = tab.querySelector('.ht-sheets-bar__tab-label');
    const event = new MouseEvent('pointerdown', { bubbles: true, button: 0 });

    label.dispatchEvent(event);

    expect(startSpy).toHaveBeenCalledWith(event, tab, 1);

    strip.destroy();
    host.remove();
  });

  it('focuses a tab a mouse click lands on, which a native button does not do on every engine', () => {
    const { host, strip } = buildTabStrip([
      { id: 1, name: 'A', isActive: true },
      { id: 2, name: 'B', isActive: false },
    ]);
    const tab = host.querySelector('[data-sheet-id="2"]');
    const label = tab.querySelector('.ht-sheets-bar__tab-label');

    label.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));

    expect(document.activeElement).not.toBe(tab);

    label.dispatchEvent(new MouseEvent('click', { bubbles: true, button: 0, detail: 1 }));

    expect(document.activeElement).toBe(tab);

    strip.destroy();
    host.remove();
  });

  // The click carries no `pointerType`, as in Firefox and Safari: the press before it says it was a finger.
  it.each([
    ['a touch tap', { detail: 1, pressPointerType: 'touch' }],
    ['a click with no pointer behind it', { detail: 0, pressPointerType: null }],
  ])('leaves the focus alone on %s', (_, { detail, pressPointerType }) => {
    jest.spyOn(TabDrag.prototype, 'start').mockImplementation(() => {});
    const { host, strip } = buildTabStrip([
      { id: 1, name: 'A', isActive: true },
      { id: 2, name: 'B', isActive: false },
    ]);
    const tab = host.querySelector('[data-sheet-id="2"]');
    const label = tab.querySelector('.ht-sheets-bar__tab-label');

    if (pressPointerType !== null) {
      const press = new MouseEvent('pointerdown', { bubbles: true, button: 0 });

      Object.defineProperty(press, 'pointerType', { value: pressPointerType });
      label.dispatchEvent(press);
    }

    label.dispatchEvent(new MouseEvent('click', { bubbles: true, button: 0, detail }));

    expect(document.activeElement).not.toBe(tab);

    strip.destroy();
    host.remove();
  });

  it('carries the button\'s attributes over to the rename element, without the button-only ones', () => {
    const { host, strip } = buildTabStrip([
      { id: 1, name: 'A', isActive: true },
      { id: 2, name: 'B', isActive: false },
    ]);
    const button = host.querySelector('[data-sheet-id="1"]');

    button.setAttribute('data-testid', 'sheet-tab-1');
    button.style.setProperty('--probe', '1');

    expect(button.tagName).toBe('BUTTON');
    expect(button.getAttribute('aria-haspopup')).not.toBeNull();

    const className = button.className;

    strip.startRename(1);

    const tab = host.querySelector('[data-sheet-id="1"]');

    expect(tab.tagName).toBe('DIV');
    expect(tab.getAttribute('data-testid')).toBe('sheet-tab-1');
    expect(tab.style.getPropertyValue('--probe')).toBe('1');
    expect(tab.className.split(' ')).toEqual(expect.arrayContaining(className.split(' ')));
    expect(tab.hasAttribute('type')).toBe(false);
    expect(tab.hasAttribute('aria-haspopup')).toBe(false);
    expect(tab.hasAttribute('aria-expanded')).toBe(false);

    strip.destroy();
    host.remove();
  });

  it.each(['Enter', 'Escape'])('prevents the default of %s in the rename field', (key) => {
    const { host, strip } = buildTabStrip([{ id: 1, name: 'A', isActive: true }]);

    strip.startRename(1);

    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });

    host.querySelector('.ht-sheets-bar__tab-rename').dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);

    strip.destroy();
    host.remove();
  });

  it('starts a drag on pointerdown on the tab-menu trigger', () => {
    const startSpy = jest.spyOn(TabDrag.prototype, 'start');
    const { host, strip } = buildTabStrip([{ id: 1, name: 'A', isActive: true }]);
    const tab = host.querySelector('[data-sheet-id="1"]');
    const chevron = host.querySelector('.ht-sheets-bar__tab-chevron');
    const event = new MouseEvent('pointerdown', { bubbles: true, button: 0 });

    // The trigger is part of the tab surface rather than a control of its own, so the whole
    // tab is draggable — a press that never passes the threshold still opens the menu.
    chevron.dispatchEvent(event);

    expect(startSpy).toHaveBeenCalledWith(event, tab, 1);

    strip.destroy();
    host.remove();
  });

  it('does not start a drag on pointerdown inside the open rename input', () => {
    const startSpy = jest.spyOn(TabDrag.prototype, 'start');
    const { host, strip } = buildTabStrip([{ id: 1, name: 'A', isActive: true }]);

    strip.startRename(1);

    const input = host.querySelector('.ht-sheets-bar__tab-rename');

    input.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));

    expect(startSpy).not.toHaveBeenCalled();

    strip.destroy();
    host.remove();
  });

  it('does not start a drag on a non-primary pointerdown button', () => {
    const startSpy = jest.spyOn(TabDrag.prototype, 'start');
    const { host, strip } = buildTabStrip([{ id: 1, name: 'A', isActive: true }]);
    const label = host.querySelector('.ht-sheets-bar__tab-label');

    label.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 2 }));

    expect(startSpy).not.toHaveBeenCalled();

    strip.destroy();
    host.remove();
  });

  it('destroys the drag controller when the tab strip is destroyed', () => {
    const destroySpy = jest.spyOn(TabDrag.prototype, 'destroy');
    const { host, strip } = buildTabStrip([{ id: 1, name: 'A', isActive: true }]);

    strip.destroy();

    expect(destroySpy).toHaveBeenCalledTimes(1);

    host.remove();
  });

  it('keeps the Tab stop on a tab when the focus moves to another tab of a strip from another realm', () => {
    const frame = document.createElement('iframe');

    document.body.appendChild(frame);

    const frameDocument = frame.contentDocument;
    const frameWindow = frame.contentWindow;
    const host = frameDocument.createElement('div');

    frameDocument.body.appendChild(host);

    const strip = new TabStrip({
      host,
      dragRoot: host,
      eventManager: new EventManager({}),
      dragController: trackedDragController({
        rootDocument: frameDocument,
        rootWindow: frameWindow,
        getPlugin: () => undefined,
      }),
      translate: key => key,
      ariaTags: true,
      isRtl: false,
      syncIcon: stubSyncIcon,
      rootWindow: frameWindow,
      labelIdPrefix: 'frame-sheet-tab-label',
    });

    strip.render([
      { id: 1, name: 'A', isActive: true },
      { id: 2, name: 'B', isActive: false },
      { id: 3, name: 'C', isActive: false },
    ]);

    const second = host.querySelector('[data-sheet-id="2"]');
    const third = host.querySelector('[data-sheet-id="3"]');

    second.dispatchEvent(new frameWindow.FocusEvent('focusin', { bubbles: true }));
    second.dispatchEvent(new frameWindow.FocusEvent('focusout', { bubbles: true, relatedTarget: third }));

    expect(second.tabIndex).toBe(0);
    expect(host.querySelector('[data-sheet-id="1"]').tabIndex).toBe(-1);

    strip.destroy();
    frame.remove();
  });

  it('opens the menu with no item preselected for a touch long-press whose press a repaint ended', () => {
    const sheets = [
      { id: 1, name: 'A', isActive: true },
      { id: 2, name: 'B', isActive: false },
      { id: 3, name: 'C', isActive: false },
    ];
    const { host, strip } = buildTabStrip(sheets);
    const tab = host.querySelector('[data-sheet-id="1"]');
    const label = tab.querySelector('.ht-sheets-bar__tab-label');
    const menuClicks = [];
    const press = new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 50 });

    strip.addLocalHook('tabMenuClick', (id, element, fromKeyboard) => menuClicks.push(fromKeyboard));
    Object.defineProperty(press, 'pointerType', { value: 'touch' });
    label.dispatchEvent(press);
    strip.render([sheets[1], sheets[0], sheets[2]]);

    const longPress = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 0, buttons: 0 });

    Object.defineProperty(longPress, 'sourceCapabilities', { value: { firesTouchEvents: true } });
    label.dispatchEvent(longPress);

    expect(menuClicks).toEqual([false]);

    strip.destroy();
    host.remove();
  });

  it('moves no tab when a repaint during a rename keeps the order', () => {
    const sheets = [
      { id: 1, name: 'A', isActive: false },
      { id: 2, name: 'B', isActive: false },
      { id: 3, name: 'C', isActive: true },
    ];
    const { host, strip } = buildTabStrip(sheets);

    strip.startRename(3);

    const insertBefore = jest.spyOn(host, 'insertBefore');

    strip.render(sheets);

    expect(insertBefore).not.toHaveBeenCalled();

    strip.destroy();
    host.remove();
  });

  it('keeps a press across a repaint that leaves its tab in place, so a later move drags it', () => {
    const sheets = [
      { id: 1, name: 'A', isActive: true },
      { id: 2, name: 'B', isActive: false },
      { id: 3, name: 'C', isActive: false },
    ];
    const { host, strip } = buildTabStrip(sheets);
    const originalTab = host.querySelector('[data-sheet-id="1"]');
    const label = originalTab.querySelector('.ht-sheets-bar__tab-label');

    originalTab.setPointerCapture = jest.fn();
    originalTab.releasePointerCapture = jest.fn();

    label.dispatchEvent(primaryPointer('pointerdown', { bubbles: true, button: 0, clientX: 50 }));
    strip.render(sheets);

    expect(() => {
      host.ownerDocument.documentElement.dispatchEvent(primaryPointer('pointermove', { bubbles: true, clientX: 90 }));
    }).not.toThrow();

    expect(host.querySelector('[data-sheet-id="1"]')).toBe(originalTab);
    expect(originalTab.classList.contains('ht-sheets-bar__tab--dragging')).toBe(true);

    host.ownerDocument.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    strip.destroy();
    host.remove();
  });

  it('aborts a press when a repaint moves its tab, so a later move drags nothing', () => {
    const sheets = [
      { id: 1, name: 'A', isActive: true },
      { id: 2, name: 'B', isActive: false },
      { id: 3, name: 'C', isActive: false },
    ];
    const { host, strip } = buildTabStrip(sheets);
    const originalTab = host.querySelector('[data-sheet-id="1"]');
    const label = originalTab.querySelector('.ht-sheets-bar__tab-label');

    originalTab.setPointerCapture = jest.fn();

    label.dispatchEvent(primaryPointer('pointerdown', { bubbles: true, button: 0, clientX: 50 }));
    strip.render([sheets[1], sheets[0], sheets[2]]);

    expect(() => {
      host.ownerDocument.documentElement.dispatchEvent(primaryPointer('pointermove', { bubbles: true, clientX: 90 }));
    }).not.toThrow();

    expect(Array.from(host.children).map(tab => tab.dataset.sheetId)).toEqual(['2', '1', '3']);
    expect(originalTab.classList.contains('ht-sheets-bar__tab--dragging')).toBe(false);
    expect(originalTab.style.transform).toBe('');

    strip.destroy();
    host.remove();
  });

  it('aborts a drag in progress when render() repaints the strip, on a later Escape', () => {
    const sheets = [
      { id: 1, name: 'A', isActive: true },
      { id: 2, name: 'B', isActive: false },
      { id: 3, name: 'C', isActive: false },
    ];
    const { host, strip } = buildTabStrip(sheets);
    const originalTab = host.querySelector('[data-sheet-id="1"]');
    const label = originalTab.querySelector('.ht-sheets-bar__tab-label');

    originalTab.setPointerCapture = jest.fn();
    originalTab.releasePointerCapture = jest.fn();

    label.dispatchEvent(primaryPointer('pointerdown', { bubbles: true, button: 0, clientX: 50 }));
    host.ownerDocument.documentElement.dispatchEvent(primaryPointer('pointermove', { bubbles: true, clientX: 90 }));

    expect(originalTab.classList.contains('ht-sheets-bar__tab--dragging')).toBe(true);

    strip.render(sheets);

    expect(() => {
      host.ownerDocument.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    }).not.toThrow();

    expect(Array.from(host.children).map(tab => tab.dataset.sheetId)).toEqual(['1', '2', '3']);
    expect(originalTab.classList.contains('ht-sheets-bar__tab--dragging')).toBe(false);
    expect(originalTab.style.transform).toBe('');

    strip.destroy();
    host.remove();
  });

  it('duplicating a sheet appends a copy with a derived unique name and fires add hooks once', () => {
    const afterAdded = jasmine.createSpy('afterAdded');

    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }] },
      afterSheetTabAdd: afterAdded,
      licenseKey: TEST_LICENSE_KEY,
    });

    const id = hot.getPlugin('sheetsBar').getSheets()[0].id;
    const actions = getTabMenuActions(hot, id);

    actions.duplicate(id);

    expect(afterAdded).toHaveBeenCalledTimes(1);
    expect(hot.getPlugin('sheetsBar').getSheets().map(s => s.name)).toEqual(['A', 'A (2)']);
  });

  it('duplicating the active sheet copies its unsaved edits', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });

    const plugin = hot.getPlugin('sheetsBar');
    const id = plugin.getSheets()[0].id;

    hot.setDataAtCell(0, 0, 'edited');
    getTabMenuActions(hot, id).duplicate(id);
    plugin.setActiveSheet('A (2)');

    expect(hot.getDataAtCell(0, 0)).toBe('edited');
  });

  it('a beforeSheetTabAdd listener cancels the duplicate', () => {
    const afterAdded = jasmine.createSpy('afterAdded');

    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }] },
      beforeSheetTabAdd: () => false,
      afterSheetTabAdd: afterAdded,
      licenseKey: TEST_LICENSE_KEY,
    });

    const id = hot.getPlugin('sheetsBar').getSheets()[0].id;
    const actions = getTabMenuActions(hot, id);

    actions.duplicate(id);

    expect(afterAdded).not.toHaveBeenCalled();
    expect(hot.getPlugin('sheetsBar').getSheets().length).toBe(1);
  });

  it('shows paging arrows only when the strip overflows', () => {
    hot = new Handsontable(container, {
      data: [['x']],
      sheetsBar: true,
      licenseKey: TEST_LICENSE_KEY,
    });

    const bar = hot.rootWrapperElement.querySelector('.ht-sheets-bar');
    const strip = bar.querySelector('.ht-sheets-bar__tabs');
    const paging = bar.querySelector('.ht-sheets-bar__paging');

    Object.defineProperty(strip, 'clientWidth', { configurable: true, value: 500 });
    Object.defineProperty(strip, 'scrollWidth', { configurable: true, value: 400 });
    strip.dispatchEvent(new Event('scroll'));
    expect(paging.hidden).toBe(true);

    Object.defineProperty(strip, 'scrollWidth', { configurable: true, value: 900 });
    strip.dispatchEvent(new Event('scroll'));
    expect(paging.hidden).toBe(false);
  });

  it('never shows arrows when paging is disabled', () => {
    hot = new Handsontable(container, {
      data: [['x']],
      sheetsBar: { paging: false },
      licenseKey: TEST_LICENSE_KEY,
    });

    const bar = hot.rootWrapperElement.querySelector('.ht-sheets-bar');
    const strip = bar.querySelector('.ht-sheets-bar__tabs');

    Object.defineProperty(strip, 'clientWidth', { configurable: true, value: 100 });
    Object.defineProperty(strip, 'scrollWidth', { configurable: true, value: 900 });
    strip.dispatchEvent(new Event('scroll'));

    expect(bar.querySelector('.ht-sheets-bar__paging').hidden).toBe(true);
  });

  it('the paging arrows are labeled for assistive technology', () => {
    hot = new Handsontable(container, {
      data: [['x']],
      sheetsBar: true,
      licenseKey: TEST_LICENSE_KEY,
    });

    const bar = hot.rootWrapperElement.querySelector('.ht-sheets-bar');

    expect(bar.querySelector('.ht-sheets-bar__page-prev').getAttribute('aria-label')).toBe('Scroll sheets backward');
    expect(bar.querySelector('.ht-sheets-bar__page-next').getAttribute('aria-label')).toBe('Scroll sheets forward');
  });

  it('clicking the paging arrows scrolls the strip forward/backward', () => {
    hot = new Handsontable(container, {
      data: [['x']],
      sheetsBar: true,
      licenseKey: TEST_LICENSE_KEY,
    });

    const bar = hot.rootWrapperElement.querySelector('.ht-sheets-bar');
    const strip = bar.querySelector('.ht-sheets-bar__tabs');

    Object.defineProperty(strip, 'clientWidth', { configurable: true, value: 200 });
    Object.defineProperty(strip, 'scrollWidth', { configurable: true, value: 600 });
    strip.scrollLeft = 0;
    strip.dispatchEvent(new Event('scroll'));

    expect(bar.querySelector('.ht-sheets-bar__page-prev').getAttribute('aria-disabled')).toBe('true');
    expect(bar.querySelector('.ht-sheets-bar__page-next').getAttribute('aria-disabled')).toBe('false');

    bar.querySelector('.ht-sheets-bar__page-next').click();
    expect(strip.scrollLeft).toBe(200);

    // jsdom does not fire `scroll` when the offset is assigned, so the arrows are re-evaluated
    // by hand where a browser would do it for us.
    strip.dispatchEvent(new Event('scroll'));

    bar.querySelector('.ht-sheets-bar__page-prev').click();
    expect(strip.scrollLeft).toBe(0);
  });

  it('mirrors the paging arrow scroll direction under RTL', () => {
    hot = new Handsontable(container, {
      data: [['x']],
      sheetsBar: true,
      layoutDirection: 'rtl',
      licenseKey: TEST_LICENSE_KEY,
    });

    const bar = hot.rootWrapperElement.querySelector('.ht-sheets-bar');
    const strip = bar.querySelector('.ht-sheets-bar__tabs');

    Object.defineProperty(strip, 'clientWidth', { configurable: true, value: 200 });
    Object.defineProperty(strip, 'scrollWidth', { configurable: true, value: 600 });
    strip.scrollLeft = 0;
    strip.dispatchEvent(new Event('scroll'));

    bar.querySelector('.ht-sheets-bar__page-next').click();
    expect(strip.scrollLeft).toBe(-200);
  });

  it('mirrors moveRight/moveLeft under RTL so moveRight moves a tab toward index 0', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }, { name: 'B', data: [['b']] }] },
      layoutDirection: 'rtl',
      licenseKey: TEST_LICENSE_KEY,
    });

    const sheets = hot.getPlugin('sheetsBar').getSheets();
    const actions = getTabMenuActions(hot, sheets[1].id);

    actions.moveRight(sheets[1].id);

    expect(hot.getPlugin('sheetsBar').getSheets().map(s => s.name)).toEqual(['B', 'A']);
  });

  it('keeps edits made to the default sheet across a switch round-trip', () => {
    hot = new Handsontable(container, {
      data: [['a', 'b']],
      sheetsBar: true,
      licenseKey: TEST_LICENSE_KEY,
    });

    const plugin = hot.getPlugin('sheetsBar');

    hot.setDataAtCell(0, 0, 'edited');
    plugin.addSheet();

    const [first, second] = plugin.getSheets();

    plugin.setActiveSheet(second.id);

    expect(hot.getDataAtCell(0, 0)).toBe(null);

    plugin.setActiveSheet(first.id);

    expect(hot.getDataAtCell(0, 0)).toBe('edited');
  });

  it('keeps edits made to a declared sheet across a switch round-trip', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }, { name: 'B', data: [['b']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });

    const plugin = hot.getPlugin('sheetsBar');

    hot.setDataAtCell(0, 0, 'edited');
    plugin.setActiveSheet('B');
    plugin.setActiveSheet('A');

    expect(hot.getDataAtCell(0, 0)).toBe('edited');
  });

  it('renders sheet names in the all-sheets menu as text, never as markup', () => {
    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [{ name: '<img src=x onerror="window.sheetsBarXss = true">', data: [['a']] }],
      },
      licenseKey: TEST_LICENSE_KEY,
    });

    hot.rootWrapperElement.querySelector('.ht-sheets-bar__all').click();

    const menu = hot.rootPortalElement.querySelector('.htSheetsBarMenu');

    expect(menu).not.toBe(null);
    expect(menu.querySelector('img')).toBe(null);
    expect(menu.textContent).toContain('<img src=x');
    expect(window.sheetsBarXss).toBe(undefined);
  });

  it('keeps switching usable after a switch threw part-way through', () => {
    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          { name: 'A', data: [['a']] },
          { name: 'B', data: [['b']] },
          { name: 'C', data: [['c']] },
        ],
      },
      licenseKey: TEST_LICENSE_KEY,
    });

    const plugin = hot.getPlugin('sheetsBar');

    let failNextLoad = true;

    hot.addHook('afterLoadData', () => {
      if (failNextLoad) {
        failNextLoad = false;
        throw new Error('switch failed');
      }
    });

    expect(() => plugin.setActiveSheet('B')).toThrow('switch failed');
    expect(plugin.setActiveSheet('C')).toBe(true);
    expect(hot.getDataAtCell(0, 0)).toBe('c');
  });

  it('does not replay cell meta set before a workbook rebuild', () => {
    hot = new Handsontable(container, {
      data: [['a']],
      sheetsBar: true,
      licenseKey: TEST_LICENSE_KEY,
    });

    hot.setCellMeta(0, 0, 'readOnly', true);
    hot.updateSettings({
      sheetsBar: { sheets: [{ name: 'X', data: [['x']] }, { name: 'Y', data: [['y']] }] },
    });

    const plugin = hot.getPlugin('sheetsBar');

    plugin.setActiveSheet('Y');
    plugin.setActiveSheet('X');

    expect(hot.getCellMeta(0, 0).readOnly).not.toBe(true);
  });

  it('renders icon-only control buttons labelled for assistive technology', () => {
    hot = new Handsontable(container, {
      data: [['x']],
      sheetsBar: true,
      licenseKey: TEST_LICENSE_KEY,
    });

    const bar = hot.rootWrapperElement.querySelector('.ht-sheets-bar');
    const iconButtons = {
      add: enUS[C.SHEETS_BAR_ADD_SHEET],
      all: enUS[C.SHEETS_BAR_ALL_SHEETS],
      'page-prev': enUS[C.SHEETS_BAR_PAGE_PREV],
      'page-next': enUS[C.SHEETS_BAR_PAGE_NEXT],
    };

    Object.entries(iconButtons).forEach(([name, label]) => {
      const button = bar.querySelector(`.ht-sheets-bar__${name}`);

      expect(button.textContent).toBe('');
      expect(button.getAttribute('aria-label')).toBe(label);
    });
  });

  it('exposes menu popup semantics on the all-sheets button and on the tab itself', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'Alpha', data: [['a']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });

    const bar = hot.rootWrapperElement.querySelector('.ht-sheets-bar');
    const allButton = bar.querySelector('.ht-sheets-bar__all');
    const tab = bar.querySelector('.ht-sheets-bar__tab');

    expect(allButton.getAttribute('aria-haspopup')).toBe('menu');
    expect(allButton.getAttribute('aria-expanded')).toBe('false');

    // The tab is the control: it takes the focus, carries the popup semantics, and is named by
    // the sheet name it contains. The trigger glyph is decoration hidden from assistive tech.
    expect(tab.tagName).toBe('BUTTON');
    expect(tab.type).toBe('button');
    expect(tab.hasAttribute('role')).toBe(false);
    expect(tab.tabIndex).toBe(0);
    expect(tab.getAttribute('aria-haspopup')).toBe('menu');
    expect(tab.getAttribute('aria-expanded')).toBe('false');
    expect(tab.textContent).toContain('Alpha');
    expect(bar.querySelector('.ht-sheets-bar__tab-chevron').getAttribute('aria-hidden')).toBe('true');
    expect(bar.querySelector('.ht-sheets-bar__tabs').getAttribute('aria-label')).not.toBe(null);

    allButton.click();

    expect(allButton.getAttribute('aria-expanded')).toBe('true');

    hot.getPlugin('sheetsBar').disablePlugin();
  });

  it('sets `aria-expanded` back to `false` on the anchor when its menu closes', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'Alpha', data: [['a']] }, { name: 'Beta', data: [['b']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });

    const openSpy = jest.spyOn(Menu.prototype, 'open');
    const bar = hot.rootWrapperElement.querySelector('.ht-sheets-bar');
    const allButton = bar.querySelector('.ht-sheets-bar__all');
    const tab = bar.querySelector('.ht-sheets-bar__tab[aria-haspopup]');

    allButton.click();

    expect(allButton.getAttribute('aria-expanded')).toBe('true');

    openSpy.mock.instances.at(-1).close();

    expect(allButton.getAttribute('aria-expanded')).toBe('false');

    tab.querySelector('.ht-sheets-bar__tab-chevron').click();

    expect(tab.getAttribute('aria-expanded')).toBe('true');

    openSpy.mock.instances.at(-1).close();

    expect(tab.getAttribute('aria-expanded')).toBe('false');
  });

  it('swaps the theme class of a bar in a uiContainer on a runtime theme change and keeps an open rename', () => {
    const uiHost = document.createElement('div');

    document.body.appendChild(uiHost);
    hot = new Handsontable(container, {
      themeName: 'ht-theme-main',
      sheetsBar: {
        sheets: [{ name: 'Alpha', data: [['a']] }, { name: 'Beta', data: [['b']] }],
        uiContainer: uiHost,
      },
      licenseKey: TEST_LICENSE_KEY,
    });

    const bar = uiHost.querySelector('.ht-sheets-bar');

    expect(bar.classList.contains('ht-theme-main')).toBe(true);

    bar.querySelector('.ht-sheets-bar__tab-label')
      .dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));

    const input = bar.querySelector('.ht-sheets-bar__tab-rename');

    input.focus();
    input.value = 'Alpha renamed';
    hot.useTheme('ht-theme-horizon');

    expect(bar.classList.contains('ht-theme-horizon')).toBe(true);
    expect(bar.classList.contains('ht-theme-main')).toBe(false);
    expect(bar.querySelector('.ht-sheets-bar__tab-rename')).toBe(input);
    expect(input.value).toBe('Alpha renamed');
    expect(hot.rootDocument.activeElement).toBe(input);

    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

    expect(hot.getPlugin('sheetsBar').getSheets()[0].name).toBe('Alpha renamed');
    uiHost.remove();
  });

  it('labels the rename input and restores focus to the tab on Enter and Escape', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'Alpha', data: [['a']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });

    const bar = hot.rootWrapperElement.querySelector('.ht-sheets-bar');

    bar.querySelector('.ht-sheets-bar__tab-label')
      .dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));

    const input = bar.querySelector('.ht-sheets-bar__tab-rename');

    expect(input.getAttribute('aria-label')).toBe('Sheet name');

    input.value = 'Beta';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

    const label = bar.querySelector('.ht-sheets-bar__tab-label');

    expect(label.textContent).toBe('Beta');
    expect(hot.rootDocument.activeElement).toBe(bar.querySelector('.ht-sheets-bar__tab'));

    label.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    bar.querySelector('.ht-sheets-bar__tab-rename')
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

    const labelAfterCancel = bar.querySelector('.ht-sheets-bar__tab-label');

    expect(labelAfterCancel.textContent).toBe('Beta');
    expect(hot.rootDocument.activeElement).toBe(bar.querySelector('.ht-sheets-bar__tab'));
  });

  it('keeps a runtime-added sheet when updateSettings re-emits the same sheetsBar value', () => {
    hot = new Handsontable(container, {
      data: [['a']],
      sheetsBar: true,
      licenseKey: TEST_LICENSE_KEY,
    });

    hot.getPlugin('sheetsBar').addSheet('Extra');
    hot.updateSettings({ sheetsBar: true });

    expect(hot.getPlugin('sheetsBar').getSheets().map(s => s.name)).toEqual(['Sheet1', 'Extra']);
  });

  it('keeps a runtime-added sheet when updateSettings re-emits an equivalent settings object', () => {
    const sheets = [{ name: 'A', data: [['a']] }, { name: 'B', data: [['b']] }];

    hot = new Handsontable(container, {
      sheetsBar: { sheets },
      licenseKey: TEST_LICENSE_KEY,
    });

    hot.getPlugin('sheetsBar').addSheet('Extra');
    hot.updateSettings({ sheetsBar: { sheets: [...sheets] } });

    expect(hot.getPlugin('sheetsBar').getSheets().map(s => s.name)).toEqual(['A', 'B', 'Extra']);
  });

  it('keeps a runtime-added sheet when a re-emit rebuilds the per-sheet settings literals', () => {
    const dataA = [['a']];
    const dataB = [['b']];

    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          { name: 'A', data: dataA, settings: { readOnly: true, colWidths: [120] } },
          { name: 'B', data: dataB },
        ],
      },
      licenseKey: TEST_LICENSE_KEY,
    });

    hot.getPlugin('sheetsBar').addSheet('Extra');

    const extra = hot.getSettings().sheetsBar.sheets[2];

    hot.updateSettings({
      sheetsBar: {
        sheets: [
          { name: 'A', data: dataA, settings: { readOnly: true, colWidths: [120] } },
          { name: 'B', data: dataB },
          { name: 'Extra', data: extra.data },
        ],
      },
    });

    expect(hot.getPlugin('sheetsBar').getSheets().map(s => s.name)).toEqual(['A', 'B', 'Extra']);
  });

  it('rebuilds the workbook when a re-emitted sheet declares different settings', () => {
    const dataA = [['a']];

    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: dataA, settings: { readOnly: true } }] },
      licenseKey: TEST_LICENSE_KEY,
    });

    hot.getPlugin('sheetsBar').addSheet('Extra');
    hot.updateSettings({
      sheetsBar: { sheets: [{ name: 'A', data: dataA, settings: { readOnly: false } }] },
    });

    expect(hot.getPlugin('sheetsBar').getSheets().map(s => s.name)).toEqual(['A']);
  });

  it('loads the declared active sheet when a top-level `data` setting is also present', () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

    hot = new Handsontable(container, {
      data: [[]],
      sheetsBar: {
        sheets: [
          { name: 'Alpha', data: [['A-0-0', 'A-0-1'], ['A-1-0', 'A-1-1']] },
          { name: 'Beta', data: [['B-0-0', 'B-0-1']] },
        ],
        activeSheet: 0,
      },
      licenseKey: TEST_LICENSE_KEY,
    });

    expect(hot.getDataAtCell(0, 0)).toBe('A-0-0');
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('`data` setting is ignored'));

    const sheetsBar = hot.getPlugin('sheetsBar');

    sheetsBar.setActiveSheet('Beta');

    expect(hot.getDataAtCell(0, 0)).toBe('B-0-0');

    sheetsBar.setActiveSheet('Alpha');

    expect(hot.getDataAtCell(0, 0)).toBe('A-0-0');
    expect(hot.getDataAtCell(1, 1)).toBe('A-1-1');
  });

  it('prunes a removed sheet\'s declared entry out of the configured sheets arrays', () => {
    const sheets = [
      { name: 'A', data: [['a']] },
      { name: 'B', data: [['b']] },
    ];

    hot = new Handsontable(container, {
      sheetsBar: { sheets },
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');
    const idB = sheetsBar.getSheets()[1].id;

    expect(sheetsBar.removeSheet(idB)).toBe(true);
    expect(sheets.map(entry => entry.name)).toEqual(['A']);
    expect(hot.getSettings().sheetsBar.sheets.map(entry => entry.name)).toEqual(['A']);
  });

  it('restores the grid\'s own freeze when the plugin is disabled', () => {
    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          { name: 'A', data: [['a', 'b', 'c']], settings: { fixedColumnsStart: 2 } },
          { name: 'B', data: [['x', 'y', 'z']] },
        ],
      },
      licenseKey: TEST_LICENSE_KEY,
    });

    expect(hot.getSettings().fixedColumnsStart).toBe(2);

    hot.updateSettings({ sheetsBar: false });

    expect(hot.getSettings().fixedColumnsStart).toBe(0);
    expect(hot.getPlugin('sheetsBar').enabled).toBe(false);
  });

  it('does not carry a runtime freeze into a rebuilt workbook', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a', 'b', 'c']] }, { name: 'B', data: [['x', 'y', 'z']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });

    hot.updateSettings({ fixedColumnsStart: 2 });
    hot.updateSettings({
      sheetsBar: { sheets: [{ name: 'C', data: [['c1', 'c2', 'c3']] }, { name: 'D', data: [['d1', 'd2', 'd3']] }] },
    });

    expect(hot.getSettings().fixedColumnsStart).toBe(0);

    hot.getPlugin('sheetsBar').setActiveSheet('D');

    expect(hot.getSettings().fixedColumnsStart).toBe(0);
  });

  it('switches back to a previously requested activeSheet through a partial payload', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }, { name: 'B', data: [['b']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');

    sheetsBar.setActiveSheet('B');
    hot.updateSettings({ sheetsBar: { activeSheet: 0 } });

    expect(sheetsBar.getSheets()[0].isActive).toBe(true);
    expect(hot.getDataAtCell(0, 0)).toBe('a');
  });

  it('keeps the workbook when a partial updateSettings payload only touches a UI key', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }, { name: 'B', data: [['b']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });

    hot.getPlugin('sheetsBar').addSheet('Extra');
    hot.updateSettings({ sheetsBar: { paging: false } });

    expect(hot.getPlugin('sheetsBar').getSheets().map(s => s.name)).toEqual(['A', 'B', 'Extra']);
  });

  it('switches the active sheet without a rebuild when a payload only changes activeSheet', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }, { name: 'B', data: [['b']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });

    hot.getPlugin('sheetsBar').addSheet('Extra');
    hot.updateSettings({ sheetsBar: { activeSheet: 1 } });

    const sheets = hot.getPlugin('sheetsBar').getSheets();

    expect(sheets.map(s => s.name)).toEqual(['A', 'B', 'Extra']);
    expect(sheets[1].isActive).toBe(true);
    expect(hot.getDataAtCell(0, 0)).toBe('b');
  });

  it('keeps the active sheet by name across a genuine rebuild', () => {
    hot = new Handsontable(container, {
      sheetsBar: { sheets: [{ name: 'A', data: [['a']] }, { name: 'B', data: [['b']] }] },
      licenseKey: TEST_LICENSE_KEY,
    });

    hot.getPlugin('sheetsBar').setActiveSheet('B');
    hot.updateSettings({
      sheetsBar: { sheets: [{ name: 'A', data: [['a2']] }, { name: 'B', data: [['b2']] }] },
    });

    expect(hot.getPlugin('sheetsBar').getSheets()[1].isActive).toBe(true);
    expect(hot.getDataAtCell(0, 0)).toBe('b2');
  });

  it('does not carry an active sheet\'s settings into a rebuilt workbook', () => {
    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          { name: 'A', data: [['a', 'b', 'c']], settings: { fixedColumnsStart: 2 } },
          { name: 'B', data: [['x', 'y', 'z']] },
        ],
      },
      licenseKey: TEST_LICENSE_KEY,
    });

    expect(hot.getSettings().fixedColumnsStart).toBe(2);

    hot.updateSettings({
      sheetsBar: { sheets: [{ name: 'C', data: [['c1', 'c2', 'c3']] }, { name: 'D', data: [['d1', 'd2', 'd3']] }] },
    });

    expect(hot.getSettings().fixedColumnsStart).toBe(0);

    hot.getPlugin('sheetsBar').setActiveSheet('D');

    expect(hot.getSettings().fixedColumnsStart).toBe(0);
  });

  it('rejects a sheets entry that is not a plain object and keeps the default', () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

    hot = new Handsontable(container, {
      data: [['a']],
      sheetsBar: { sheets: ['Budget', 'Notes'] },
      licenseKey: TEST_LICENSE_KEY,
    });

    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('"sheets" option is not valid'));
    expect(hot.getPlugin('sheetsBar').getSheets().map(s => s.name)).toEqual(['Sheet1']);
    expect(hot.getDataAtCell(0, 0)).toBe('a');
  });

  it('rejects a rename whose new name already identifies another sheet in the engine', () => {
    const engine = HyperFormula.buildEmpty({ licenseKey: 'internal-use-in-handsontable' });

    engine.addSheet('Taken');

    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [{ name: 'Data', data: [[1]], settings: { formulas: { engine, sheetName: 'Data' } } }],
      },
      licenseKey: TEST_LICENSE_KEY,
    });
    const sheetsBar = hot.getPlugin('sheetsBar');
    const id = sheetsBar.getSheets()[0].id;

    expect(sheetsBar.renameSheet(id, 'Taken')).toBe(false);
    expect(sheetsBar.getSheets()[0].name).toBe('Data');
    expect(engine.getSheetNames()).toEqual(['Taken', 'Data']);
  });

  it('rebuilds the workbook when the sheetsBar setting genuinely changes', () => {
    hot = new Handsontable(container, {
      data: [['a']],
      sheetsBar: true,
      licenseKey: TEST_LICENSE_KEY,
    });

    hot.getPlugin('sheetsBar').addSheet('Extra');
    hot.updateSettings({ sheetsBar: { sheets: [{ name: 'Only', data: [['o']] }] } });

    expect(hot.getPlugin('sheetsBar').getSheets().map(s => s.name)).toEqual(['Only']);
  });

  it('warns about a malformed option and keeps the default value', () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

    hot = new Handsontable(container, {
      data: [['a']],
      sheetsBar: { sheets: 'nope', paging: 'yes' },
      licenseKey: TEST_LICENSE_KEY,
    });

    const warnings = warnSpy.mock.calls.map(args => String(args[0]));

    expect(warnings.some(message => message.includes('"sheets" option is not valid'))).toBe(true);
    expect(warnings.some(message => message.includes('"paging" option is not valid'))).toBe(true);
    expect(hot.getPlugin('sheetsBar').getSetting('paging')).toBe(true);
  });

  it('tolerates a second SheetsBarUI destroy call', () => {
    const uiHost = document.createElement('div');

    document.body.appendChild(uiHost);

    const ui = new SheetsBarUI({
      rootDocument: document,
      uiContainer: uiHost,
      isRtl: false,
      themeName: undefined,
      phraseTranslator: () => '',
      a11yAnnouncer: () => {},
      syncIcon: stubSyncIcon,
      uiContext: createTestContext(),
    });

    ui.destroy();

    expect(() => ui.destroy()).not.toThrow();
    uiHost.remove();
  });

  describe('grid-level dataProvider', () => {
    const makeProvider = () => ({
      rowId: 'id',
      fetchRows: async() => ({ rows: [], totalRows: 0 }),
      onRowsCreate: async() => {},
      onRowsUpdate: async() => {},
      onRowsRemove: async() => {},
    });

    it('is replaced by null on a sheet without its own dataProvider, with one warning', () => {
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

      hot = new Handsontable(container, {
        dataProvider: makeProvider(),
        sheetsBar: { sheets: [{ name: 'Notes', data: [[1]] }, { name: 'Other', data: [[2]] }] },
        licenseKey: TEST_LICENSE_KEY,
      });

      const plugin = hot.getPlugin('sheetsBar');

      expect(hot.getSettings().dataProvider).toBeNull();
      plugin.setActiveSheet('Other');
      plugin.setActiveSheet('Notes');
      expect(hot.getSettings().dataProvider).toBeNull();

      const gateWarnings = warnSpy.mock.calls.filter(args => String(args[0]).includes('dataProvider'));

      expect(gateWarnings).toHaveLength(1);
      warnSpy.mockRestore();
    });

    it('keeps a sheet-level dataProvider on its own sheet', () => {
      const own = makeProvider();

      hot = new Handsontable(container, {
        sheetsBar: {
          sheets: [
            { name: 'Orders', data: [], settings: { dataProvider: own } },
            { name: 'Notes', data: [[1]] },
          ],
        },
        licenseKey: TEST_LICENSE_KEY,
      });

      const plugin = hot.getPlugin('sheetsBar');

      expect(hot.getSettings().dataProvider).toBe(own);
      plugin.setActiveSheet('Notes');
      expect(hot.getSettings().dataProvider).toBeNull();
      plugin.setActiveSheet('Orders');
      expect(hot.getSettings().dataProvider).toBe(own);
    });

    it('replaces the visible server sheet\'s dataProvider through updateSheetSettings()', () => {
      const declared = makeProvider();
      const next = makeProvider();

      hot = new Handsontable(container, {
        sheetsBar: {
          sheets: [
            { name: 'Orders', data: [], settings: { dataProvider: declared } },
            { name: 'Notes', data: [[1]] },
          ],
        },
        licenseKey: TEST_LICENSE_KEY,
      });

      const plugin = hot.getPlugin('sheetsBar');

      expect(plugin.updateSheetSettings('Orders', { dataProvider: next })).toBe(true);
      expect(hot.getSettings().dataProvider).toBe(next);
      plugin.setActiveSheet('Notes');
      expect(hot.getSettings().dataProvider).toBeNull();
      plugin.setActiveSheet('Orders');
      expect(hot.getSettings().dataProvider).toBe(next);
    });

    it('turns the visible server sheet local with updateSheetSettings({ dataProvider: null })', () => {
      const declared = makeProvider();

      hot = new Handsontable(container, {
        sheetsBar: {
          sheets: [
            { name: 'Orders', data: [], settings: { dataProvider: declared } },
            { name: 'Notes', data: [[1]] },
          ],
        },
        licenseKey: TEST_LICENSE_KEY,
      });

      const plugin = hot.getPlugin('sheetsBar');

      expect(plugin.updateSheetSettings('Orders', { dataProvider: null })).toBe(true);
      expect(hot.getSettings().dataProvider).toBeNull();
      plugin.setActiveSheet('Notes');
      plugin.setActiveSheet('Orders');
      expect(hot.getSettings().dataProvider).toBeNull();
    });

    it('gives a hidden local sheet a dataProvider through updateSheetSettings()', () => {
      const own = makeProvider();

      hot = new Handsontable(container, {
        sheetsBar: {
          sheets: [
            { name: 'Notes', data: [[1]] },
            { name: 'Orders', data: [] },
          ],
        },
        licenseKey: TEST_LICENSE_KEY,
      });

      const plugin = hot.getPlugin('sheetsBar');

      expect(plugin.updateSheetSettings('Orders', { dataProvider: own })).toBe(true);
      expect(hot.getSettings().dataProvider ?? null).toBeNull();
      plugin.setActiveSheet('Orders');
      expect(hot.getSettings().dataProvider).toBe(own);
      plugin.setActiveSheet('Notes');
      expect(hot.getSettings().dataProvider).toBeNull();
    });

    it('does not adopt the first-visited sheet\'s own dataProvider as the grid-level baseline', () => {
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
      const own = makeProvider();

      hot = new Handsontable(container, {
        sheetsBar: {
          sheets: [
            { name: 'Orders', data: [], settings: { dataProvider: own } },
            { name: 'Notes', data: [[1]] },
          ],
        },
        licenseKey: TEST_LICENSE_KEY,
      });

      const plugin = hot.getPlugin('sheetsBar');

      plugin.setActiveSheet('Notes');
      plugin.setActiveSheet('Orders');

      const gateWarnings = warnSpy.mock.calls.filter(args => String(args[0]).includes('dataProvider'));
      const dataSettingWarnings = warnSpy.mock.calls.filter(args => String(args[0]).includes('`data` setting'));

      expect(gateWarnings).toHaveLength(0);
      expect(dataSettingWarnings).toHaveLength(0);

      hot.updateSettings({ sheetsBar: false });

      expect(hot.getSettings().dataProvider).not.toBe(own);
      expect(hot.getSettings().dataProvider ?? null).toBeNull();
      warnSpy.mockRestore();
    });

    it('leaves `dataProvider` out of a workbook that never declares one', () => {
      const payloads = [];

      hot = new Handsontable(container, {
        sheetsBar: {
          sheets: [
            { name: 'A', data: [[1]], settings: { colHeaders: ['X'] } },
            { name: 'B', data: [[2]] },
          ],
        },
        afterUpdateSettings(settings) {
          payloads.push(Object.keys(settings));
        },
        licenseKey: TEST_LICENSE_KEY,
      });

      const plugin = hot.getPlugin('sheetsBar');

      plugin.setActiveSheet('B');
      plugin.setActiveSheet('A');
      hot.updateSettings({ sheetsBar: false });

      expect(payloads.filter(keys => keys.includes('dataProvider'))).toEqual([]);
      expect(hot.getSettings().dataProvider).toBeUndefined();
    });

    it('gives no server sheet\'s own dataProvider to the grid when turned off after rebuilds', () => {
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
      const declared = [];
      const buildSheets = () => {
        const own = makeProvider();

        declared.push(own);

        return [
          { name: 'Orders', data: [], settings: { dataProvider: own } },
          { name: 'Notes', data: [[1]] },
        ];
      };

      hot = new Handsontable(container, {
        sheetsBar: { sheets: buildSheets() },
        licenseKey: TEST_LICENSE_KEY,
      });

      hot.updateSettings({ sheetsBar: { sheets: buildSheets() } });
      hot.updateSettings({ sheetsBar: { sheets: buildSheets() } });

      expect(hot.getSettings().dataProvider).toBe(declared[2]);

      hot.updateSettings({ sheetsBar: false });

      const gateWarnings = warnSpy.mock.calls.filter(args => String(args[0]).includes('dataProvider'));

      expect(declared).not.toContain(hot.getSettings().dataProvider);
      expect(hot.getSettings().dataProvider ?? null).toBeNull();
      expect(gateWarnings).toEqual([]);
      warnSpy.mockRestore();
    });

    it('sends no `dataProvider` update when a workbook without sheets is turned off', () => {
      const payloads = [];

      hot = new Handsontable(container, {
        data: [[1]],
        sheetsBar: true,
        licenseKey: TEST_LICENSE_KEY,
      });

      hot.addHook('afterUpdateSettings', settings => payloads.push(Object.keys(settings)));
      hot.updateSettings({ sheetsBar: false });

      expect(payloads).toEqual([['sheetsBar']]);
      expect(hot.getSettings().dataProvider).toBeUndefined();
    });
  });

  describe('grid-level dataProvider warning', () => {
    const makeProvider = () => ({
      rowId: 'id',
      fetchRows: async() => ({ rows: [], totalRows: 0 }),
      onRowsCreate: async() => {},
      onRowsUpdate: async() => {},
      onRowsRemove: async() => {},
    });

    it('warns once even when every sheet declares its own dataProvider', () => {
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

      hot = new Handsontable(container, {
        dataProvider: makeProvider(),
        sheetsBar: {
          sheets: [
            { name: 'Orders', data: [], settings: { dataProvider: makeProvider() } },
            { name: 'Customers', data: [], settings: { dataProvider: makeProvider() } },
          ],
        },
        licenseKey: TEST_LICENSE_KEY,
      });

      const plugin = hot.getPlugin('sheetsBar');

      plugin.setActiveSheet('Customers');
      plugin.setActiveSheet('Orders');

      const gateWarnings = warnSpy.mock.calls.filter(args => String(args[0]).includes('grid-level `dataProvider`'));

      expect(gateWarnings).toHaveLength(1);
      warnSpy.mockRestore();
    });

    it('disables a grid-level dataProvider, with one warning, when no `sheets` are declared', () => {
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

      hot = new Handsontable(container, {
        dataProvider: makeProvider(),
        sheetsBar: true,
        licenseKey: TEST_LICENSE_KEY,
      });

      const gateWarnings = warnSpy.mock.calls.filter(args => String(args[0]).includes('grid-level `dataProvider`'));

      expect(hot.getSettings().dataProvider).toBeNull();
      expect(gateWarnings).toHaveLength(1);
      warnSpy.mockRestore();
    });
  });

  describe('DataProvider context', () => {
    const makeProvider = () => ({
      rowId: 'id',
      fetchRows: jest.fn(async() => ({ rows: [], totalRows: 0 })),
      onRowsCreate: async() => [],
      onRowsUpdate: async() => {},
      onRowsRemove: async() => {},
    });

    /**
     * Captures the context owner SheetsBar registers on the DataProvider plugin.
     *
     * @returns {{ current: function(): object }} Reads the owner registered last.
     */
    const captureOwner = () => {
      const spy = jest.spyOn(DataProvider.prototype, '_setContextOwner');

      return {
        current: () => spy.mock.calls.at(-1)?.[0] ?? null,
      };
    };

    it('names each sheet with its own frozen token, never the sheet record', () => {
      const owner = captureOwner();

      hot = new Handsontable(container, {
        sheetsBar: { sheets: [{ name: 'A', data: [[1]] }, { name: 'B', data: [[2]] }] },
        licenseKey: TEST_LICENSE_KEY,
      });

      const plugin = hot.getPlugin('sheetsBar');
      const [first, second] = plugin.getSheets();
      const firstContext = owner.current().getContext();

      plugin.setActiveSheet(second.id);

      const secondContext = owner.current().getContext();

      plugin.setActiveSheet(first.id);

      expect(Object.isFrozen(firstContext)).toBe(true);
      expect(Object.keys(firstContext)).toEqual([]);
      expect(secondContext).not.toBe(firstContext);
      expect(owner.current().getContext()).toBe(firstContext);

      hot.updateSettings({ sheetsBar: false });

      expect(owner.current()).toBeNull();
    });

    it('answers no context while the teardown restores the grid-level settings', () => {
      const owner = captureOwner();
      const contexts = [];

      hot = new Handsontable(container, {
        sheetsBar: { sheets: [{ name: 'A', data: [[1]], settings: { colHeaders: ['X'] } }] },
        afterUpdateSettings(settings) {
          if ('colHeaders' in settings) {
            contexts.push(owner.current()?.getContext() ?? null);
          }
        },
        licenseKey: TEST_LICENSE_KEY,
      });

      contexts.length = 0;
      hot.updateSettings({ sheetsBar: false });

      expect(contexts).toEqual([null]);
    });

    it('releases a removed sheet, and every sheet of a discarded workbook', () => {
      const owner = captureOwner();
      const sheets = [{ name: 'A', data: [[1]] }, { name: 'B', data: [[2]] }];

      hot = new Handsontable(container, {
        sheetsBar: { sheets },
        licenseKey: TEST_LICENSE_KEY,
      });

      const plugin = hot.getPlugin('sheetsBar');
      const releaseSpy = jest.spyOn(hot.getPlugin('dataProvider'), '_releaseContext');
      const [first, second] = plugin.getSheets();

      plugin.setActiveSheet(second.id);

      const secondContext = owner.current().getContext();

      plugin.setActiveSheet(first.id);

      const firstContext = owner.current().getContext();

      plugin.removeSheet(second.id);

      expect(releaseSpy.mock.calls).toEqual([[secondContext]]);

      releaseSpy.mockClear();
      hot.updateSettings({ sheetsBar: { sheets, paging: false } });

      expect(releaseSpy).not.toHaveBeenCalled();

      hot.updateSettings({ sheetsBar: { sheets: [{ name: 'C', data: [[3]] }] } });

      expect(releaseSpy.mock.calls).toEqual([[null], [firstContext], [null]]);
    });

    it('keeps a detached response in its own sheet and drops one for a removed sheet', () => {
      const owner = captureOwner();

      hot = new Handsontable(container, {
        sheetsBar: { sheets: [{ name: 'A', data: [[1]] }, { name: 'B', data: [[2]] }, { name: 'C', data: [[3]] }] },
        licenseKey: TEST_LICENSE_KEY,
      });

      const plugin = hot.getPlugin('sheetsBar');
      const [first, second, third] = plugin.getSheets();
      const firstContext = owner.current().getContext();

      plugin.setActiveSheet(third.id);

      const thirdContext = owner.current().getContext();

      plugin.setActiveSheet(second.id);
      plugin.removeSheet(third.id);
      owner.current().onDetachedRequest('fetch', { result: { rows: [['fresh']], totalRows: 1 } }, firstContext);
      owner.current().onDetachedRequest('fetch', { result: { rows: [['gone']], totalRows: 1 } }, thirdContext);
      plugin.setActiveSheet(first.id);

      expect(hot.getData()).toEqual([['fresh']]);
    });

    it('drops the cell meta a sheet kept when a detached response replaces its rows', () => {
      const owner = captureOwner();

      hot = new Handsontable(container, {
        sheetsBar: { sheets: [{ name: 'A', data: [[1, 2]] }, { name: 'B', data: [[3, 4]] }] },
        licenseKey: TEST_LICENSE_KEY,
      });

      const plugin = hot.getPlugin('sheetsBar');
      const [first, second] = plugin.getSheets();
      const firstContext = owner.current().getContext();

      hot.setCellMeta(0, 1, 'readOnly', true);
      plugin.setActiveSheet(second.id);
      plugin.setActiveSheet(first.id);

      expect(hot.getCellMeta(0, 1).readOnly).toBe(true);

      plugin.setActiveSheet(second.id);
      owner.current().onDetachedRequest('fetch', { result: { rows: [['fresh', 'row']], totalRows: 1 } }, firstContext);
      plugin.setActiveSheet(first.id);

      expect(hot.getData()).toEqual([['fresh', 'row']]);
      expect(hot.getCellMeta(0, 1).readOnly).toBe(false);
    });

    it('drops a detached outcome reported for the sheet the grid shows', async() => {
      const owner = captureOwner();
      const showRequestError = jest.spyOn(DataProvider.prototype, '_showRequestError');

      hot = new Handsontable(container, {
        sheetsBar: {
          sheets: [
            { name: 'Orders', data: [], settings: { dataProvider: makeProvider() } },
            { name: 'Notes', data: [[1]] },
          ],
        },
        licenseKey: TEST_LICENSE_KEY,
      });
      await new Promise(resolve => queueMicrotask(resolve));

      const plugin = hot.getPlugin('sheetsBar');
      const activeContext = owner.current().getContext();

      owner.current().onDetachedRequest('update', { error: new Error('rejected') }, activeContext);
      plugin.setActiveSheet('Notes');
      plugin.setActiveSheet('Orders');

      expect(showRequestError).not.toHaveBeenCalled();
    });

    it('gives a duplicate its own context', () => {
      const owner = captureOwner();

      hot = new Handsontable(container, {
        sheetsBar: { sheets: [{ name: 'Orders', data: [[1]] }] },
        licenseKey: TEST_LICENSE_KEY,
      });

      const plugin = hot.getPlugin('sheetsBar');
      const originalContext = owner.current().getContext();
      const copy = plugin.duplicateSheet(plugin.getSheets()[0].id);

      plugin.setActiveSheet(copy.id);

      expect(owner.current().getContext()).not.toBe(originalContext);
    });

    it('leaves DataProvider fetching again when a switch throws midway', () => {
      const own = makeProvider();

      hot = new Handsontable(container, {
        sheetsBar: {
          sheets: [
            { name: 'Orders', data: [], settings: { dataProvider: own } },
            { name: 'Notes', data: [[1]] },
          ],
        },
        licenseKey: TEST_LICENSE_KEY,
      });

      const plugin = hot.getPlugin('sheetsBar');
      const failSwitch = () => {
        throw new Error('restore failed');
      };

      plugin.setActiveSheet('Notes');
      hot.addHook('afterSheetTabStateRestore', failSwitch);

      expect(() => plugin.setActiveSheet('Orders')).toThrowError('restore failed');

      hot.removeHook('afterSheetTabStateRestore', failSwitch);

      const reconfigured = makeProvider();

      hot.updateSettings({ dataProvider: reconfigured });

      expect(reconfigured.fetchRows).toHaveBeenCalledTimes(1);
    });
  });
});
