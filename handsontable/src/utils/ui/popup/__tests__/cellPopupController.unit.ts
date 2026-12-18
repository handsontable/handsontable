import Handsontable from '../../../../index';
import type { HotInstance } from '../../../../core/types';
import { TEST_LICENSE_KEY } from '../../../../../test/helpers/licenseKey';
import {
  addCellPopup,
  CELL_POPUP_RANK,
  CELL_POPUP_STACK_GAP,
  type CellPopupHandle,
  type CellPopupMeasure,
  type CellPopupMember,
} from '../cellPopupController';
import { CELL_POPUP_HOVER_DELAY } from '../cellPopupHover';
import type { PopupCell } from '../cellSources';
import type { PopupHiddenCellRule } from '../cellInView';

/**
 * The part of the grid the stubbed view reports as visible. jsdom lays nothing out, so the grid's own view
 * reports one cell; the tests set the band they need.
 */
interface ViewState {
  firstRow: number;
  lastRow: number;
  firstCol: number;
  lastCol: number;
}

/**
 * A member whose every call the test can read.
 */
interface TestMember extends CellPopupMember {
  element: HTMLElement;
  content: Set<string>;
  open: jest.Mock<boolean, [PopupCell, string]>;
  close: jest.Mock<void, []>;
  measure: jest.Mock<CellPopupMeasure | null, [PopupCell]>;
  write: jest.Mock;
  refresh: jest.Mock<boolean, [PopupCell, string, string]>;
}

/**
 * The options of a test member.
 */
interface MemberOptions {
  cells?: string[];
  onHiddenCell?: PopupHiddenCellRule;
  keepsMinHeight?: boolean;
  anchor?: { left: number, top: number, width: number, height: number };
  size?: { width: number, height: number, minHeight: number };
  box?: { left: number, top: number, width: number, height: number };
}

/**
 * Builds a member that logs its open and close calls in a shared log, has content for the listed cells
 * (`"row,col"`), measures a fixed box, and owns an element whose box is fixed too.
 *
 * @param {string} name The name the log uses.
 * @param {string[]} log The shared log.
 * @param {MemberOptions} [options] What the member answers.
 * @returns {TestMember}
 */
function createMember(name: string, log: string[], options: MemberOptions = {}): TestMember {
  const {
    cells = ['0,0'],
    onHiddenCell = 'close',
    keepsMinHeight = true,
    anchor = { left: 100, top: 100, width: 50, height: 20 },
    size = { width: 200, height: 60, minHeight: 30 },
    box = { left: 150, top: 100, width: 200, height: 60 },
  } = options;
  const element = document.createElement('div');
  const content = new Set(cells);

  element.getBoundingClientRect = () => ({
    left: box.left,
    top: box.top,
    right: box.left + box.width,
    bottom: box.top + box.height,
    width: box.width,
    height: box.height,
    x: box.left,
    y: box.top,
    toJSON: () => ({}),
  });
  document.body.appendChild(element);

  return {
    element,
    content,
    onHiddenCell,
    keepsMinHeight,
    hasContent: (cell: PopupCell) => content.has(`${cell.row},${cell.col}`),
    getElement: () => element,
    open: jest.fn((cell: PopupCell, shownBy: string) => {
      log.push(`${name} open ${cell.row},${cell.col} ${shownBy}`);

      return true;
    }),
    close: jest.fn(() => {
      log.push(`${name} close`);
    }),
    measure: jest.fn(() => ({
      cell: {
        left: anchor.left,
        top: anchor.top,
        right: anchor.left + anchor.width,
        bottom: anchor.top + anchor.height,
      },
      anchor,
      ...size,
    })),
    write: jest.fn(),
    refresh: jest.fn(() => true),
  };
}

/**
 * Presses a key with the focus outside any input, as the grid's shortcut manager and the controller hear it.
 *
 * @param {string} key The key.
 */
function pressKey(key: string): void {
  document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
}

/**
 * Moves the pointer onto an element.
 *
 * @param {Element} element The element under the pointer.
 */
function pointAt(element: Element): void {
  element.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, composed: true }));
}

describe('addCellPopup', () => {
  let container: HTMLElement;
  let hot: Handsontable | null;
  let log: string[];
  let viewState: ViewState;

  /**
   * Builds the grid the controller drives, with a view that reports the band in `viewState`.
   *
   * @param {object} [settings] Settings on top of a 5x5 dataset and the license key.
   * @returns {Handsontable}
   */
  function buildGrid(settings: Record<string, unknown> = {}): Handsontable {
    hot = new Handsontable(container, {
      data: Handsontable.helper.createSpreadsheetData(5, 5),
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    });

    Object.assign(hot.view, {
      getFirstPartiallyVisibleRow: () => viewState.firstRow,
      getLastPartiallyVisibleRow: () => viewState.lastRow,
      getFirstPartiallyVisibleColumn: () => viewState.firstCol,
      getLastPartiallyVisibleColumn: () => viewState.lastCol,
    });

    return hot;
  }

  /**
   * Adds a member to the grid's controller.
   *
   * @param {number} rank The member's rank.
   * @param {TestMember} member The member.
   * @returns {CellPopupHandle}
   */
  function add(rank: number, member: TestMember): CellPopupHandle {
    return addCellPopup(hot as unknown as HotInstance, rank, member);
  }

  /**
   * Moves the selection to a cell with a key: the API selects the cell before it, and the key moves on.
   *
   * @param {[number, number]} from The cell the API selects.
   * @param {string} key The arrow key that moves to the target cell.
   */
  function moveByKey(from: [number, number], key: string): void {
    hot!.selectCell(from[0], from[1]);
    pressKey(key);
  }

  beforeAll(() => {
    Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => null });
  });

  afterAll(() => {
    delete (document as { elementFromPoint?: unknown }).elementFromPoint;
  });

  beforeEach(() => {
    jest.useFakeTimers();
    container = document.createElement('div');
    document.body.appendChild(container);
    log = [];
    viewState = { firstRow: 0, lastRow: 1, firstCol: 0, lastCol: 1 };
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    document.body.innerHTML = '';
    jest.useRealTimers();
  });

  describe('selection', () => {
    it('shows the stack lowest rank first when a key moves the selection to a cell in view', () => {
      buildGrid();
      add(CELL_POPUP_RANK.comment, createMember('comment', log));
      add(CELL_POPUP_RANK.validationError, createMember('error', log));

      moveByKey([1, 0], 'ArrowUp');

      expect(hot!.getSelectedRangeActive()?.highlight.row).toBe(0);
      expect(log).toEqual(['error open 0,0 selection', 'comment open 0,0 selection']);

      hot!.render();

      expect(log).toEqual(['error open 0,0 selection', 'comment open 0,0 selection']);
    });

    it('hides the stack together when its cell leaves the view, and shows it together when the cell is back', () => {
      buildGrid();
      add(CELL_POPUP_RANK.validationError, createMember('error', log));
      add(CELL_POPUP_RANK.comment, createMember('comment', log));
      moveByKey([1, 0], 'ArrowUp');
      log.length = 0;

      viewState.firstRow = 1;
      hot!.render();

      expect(log).toEqual(['error close', 'comment close']);

      viewState.firstRow = 0;
      hot!.render();

      expect(log).toEqual([
        'error close', 'comment close',
        'error open 0,0 selection', 'comment open 0,0 selection',
      ]);
    });

    it('lets the pointer take over a key-opened stack, keeps it on an API move, and gives it back to a key', () => {
      buildGrid();
      add(CELL_POPUP_RANK.validationError, createMember('error', log, { cells: ['0,0'] }));

      const comment = add(CELL_POPUP_RANK.comment, createMember('comment', log, { cells: ['1,1'] }));

      moveByKey([1, 0], 'ArrowUp');
      pointAt(hot!.getCell(1, 1)!);
      jest.advanceTimersByTime(CELL_POPUP_HOVER_DELAY - 1);

      expect(log).toEqual(['error open 0,0 selection']);

      jest.advanceTimersByTime(1);

      expect(log).toEqual(['error open 0,0 selection', 'error close', 'comment open 1,1 hover']);

      hot!.render();
      hot!.selectCell(1, 0);

      expect(log).toEqual(['error open 0,0 selection', 'error close', 'comment open 1,1 hover']);
      expect(comment.getShownBy()).toBe('hover');
      expect(comment.getCell()).toEqual({ row: 1, col: 1 });

      pressKey('ArrowUp');

      expect(log).toEqual([
        'error open 0,0 selection', 'error close', 'comment open 1,1 hover', 'comment close',
        'error open 0,0 selection',
      ]);
    });

    it('closes a key-opened popup of another cell when the pointer rests on a cell whose stack the API showed', () => {
      buildGrid();
      add(CELL_POPUP_RANK.validationError, createMember('error', log, { cells: ['0,0'] }));

      const comment = add(CELL_POPUP_RANK.comment, createMember('comment', log, { cells: ['0,0', '1,1'] }));

      moveByKey([1, 0], 'ArrowUp');
      comment.show({ row: 1, col: 1 }, 'api');
      log.length = 0;

      pointAt(hot!.getCell(1, 1)!);
      jest.advanceTimersByTime(CELL_POPUP_HOVER_DELAY);

      expect(log).toEqual(['error close', 'comment open 1,1 hover']);
      expect(comment.getCell()).toEqual({ row: 1, col: 1 });
    });

    it('shows the key-opened stack again once the pointer left the cell that took it over', () => {
      buildGrid();
      add(CELL_POPUP_RANK.validationError, createMember('error', log, { cells: ['0,0'] }));
      add(CELL_POPUP_RANK.comment, createMember('comment', log, { cells: ['1,1'] }));
      moveByKey([1, 0], 'ArrowUp');
      pointAt(hot!.getCell(1, 1)!);
      jest.advanceTimersByTime(CELL_POPUP_HOVER_DELAY);
      log.length = 0;

      pointAt(document.body);
      hot!.render();
      jest.advanceTimersByTime(CELL_POPUP_HOVER_DELAY - 1);

      expect(log).toEqual([]);

      jest.advanceTimersByTime(1);

      expect(log).toEqual(['comment close', 'error open 0,0 selection']);
    });

    it('closes a popup whose row is hidden and keeps one that anchors to the nearest visible cell before it', () => {
      buildGrid({ hiddenRows: true });
      add(CELL_POPUP_RANK.validationError, createMember('error', log, { cells: ['1,0'] }));
      add(CELL_POPUP_RANK.comment, createMember('comment', log, { cells: ['1,0'], onHiddenCell: 'anchor' }));
      moveByKey([0, 0], 'ArrowDown');

      expect(log).toEqual(['error open 1,0 selection', 'comment open 1,0 selection']);

      log.length = 0;

      const hiddenRows = hot!.getPlugin('hiddenRows');

      hiddenRows.hideRow(1);
      hot!.render();

      expect(log).toEqual(['error close']);

      hiddenRows.showRows([1]);
      hot!.render();

      expect(log).toEqual(['error close', 'error open 1,0 selection']);
    });

    it('keeps a popup that anchors to a hidden first row or column at the grid\'s first visible cell', () => {
      buildGrid({ hiddenRows: true, hiddenColumns: true });
      add(CELL_POPUP_RANK.validationError, createMember('error', log, { cells: ['0,0'] }));

      const comment = add(CELL_POPUP_RANK.comment, createMember('comment', log, {
        cells: ['0,0'],
        onHiddenCell: 'anchor',
      }));

      moveByKey([1, 0], 'ArrowUp');

      expect(log).toEqual(['error open 0,0 selection', 'comment open 0,0 selection']);

      log.length = 0;
      viewState = { firstRow: 0, lastRow: 1, firstCol: 1, lastCol: 2 };
      hot!.getPlugin('hiddenColumns').hideColumn(0);
      hot!.render();

      expect(log).toEqual(['error close']);
      expect(comment.getCell()).toEqual({ row: 0, col: 0 });

      viewState = { firstRow: 1, lastRow: 2, firstCol: 1, lastCol: 2 };
      hot!.getPlugin('hiddenRows').hideRow(0);
      hot!.render();

      expect(log).toEqual(['error close']);
      expect(comment.getCell()).toEqual({ row: 0, col: 0 });
    });

    it('keeps a member hidden at a cell where it has no content', () => {
      buildGrid();

      const error = createMember('error', log, { cells: ['1,1'] });

      add(CELL_POPUP_RANK.validationError, error);
      add(CELL_POPUP_RANK.comment, createMember('comment', log));
      moveByKey([1, 0], 'ArrowUp');

      expect(log).toEqual(['comment open 0,0 selection']);
      expect(error.open).not.toHaveBeenCalled();
    });

    it('stops driving a member once it is removed', () => {
      buildGrid();

      const error = createMember('error', log);

      add(CELL_POPUP_RANK.validationError, error).remove();
      add(CELL_POPUP_RANK.comment, createMember('comment', log));
      moveByKey([1, 0], 'ArrowUp');

      expect(log).toEqual(['comment open 0,0 selection']);
      expect(error.open).not.toHaveBeenCalled();
      expect(error.measure).not.toHaveBeenCalled();
    });

    it('ignores a selection change a member makes while the stack opens', () => {
      buildGrid();

      const error = createMember('error', log);
      const nestedSelection = jest.fn();

      error.open.mockImplementation((cell: PopupCell, shownBy: string) => {
        log.push(`error open ${cell.row},${cell.col} ${shownBy}`);
        hot!.addHook('afterSelectionEnd', nestedSelection);
        hot!.selectCell(cell.row, cell.col);
        hot!.removeHook('afterSelectionEnd', nestedSelection);

        return true;
      });
      add(CELL_POPUP_RANK.validationError, error);
      moveByKey([1, 0], 'ArrowUp');

      expect(nestedSelection).toHaveBeenCalled();
      expect(error.open).toHaveBeenCalledTimes(1);
      expect(log).toEqual(['error open 0,0 selection']);
    });
  });

  describe('cell editor', () => {
    it('hides every popup while the cell editor is open, and shows the stack again once the edit ends', () => {
      buildGrid();
      add(CELL_POPUP_RANK.validationError, createMember('error', log));
      add(CELL_POPUP_RANK.comment, createMember('comment', log));
      moveByKey([1, 0], 'ArrowUp');
      log.length = 0;

      pressKey('Enter');

      expect(hot!.getActiveEditor()?.isOpened()).toBe(true);
      expect(log).toEqual(['error close', 'comment close']);

      pressKey('Escape');

      expect(hot!.getActiveEditor()?.isOpened()).toBe(false);
      expect(log).toEqual([
        'error close', 'comment close',
        'error open 0,0 selection', 'comment open 0,0 selection',
      ]);
    });

    it('adds one finish listener to the editor and removes it when the last popup is removed', () => {
      buildGrid();

      const error = add(CELL_POPUP_RANK.validationError, createMember('error', log));
      const comment = add(CELL_POPUP_RANK.comment, createMember('comment', log));

      hot!.selectCell(0, 0);

      const editor = hot!.getActiveEditor()!;
      const addListener = jest.spyOn(editor, '_addFinishListener');
      const removeListener = jest.spyOn(editor, '_removeFinishListener');

      pressKey('Enter');
      pressKey('Escape');
      pressKey('Enter');
      pressKey('Escape');

      expect(addListener).toHaveBeenCalledTimes(1);

      error.remove();

      expect(removeListener).not.toHaveBeenCalled();

      comment.remove();

      expect(removeListener).toHaveBeenCalledTimes(1);
      expect(removeListener).toHaveBeenCalledWith(addListener.mock.calls[0][0]);
    });
  });

  describe('placement', () => {
    beforeEach(() => {
      Object.defineProperty(document.documentElement, 'clientWidth', { configurable: true, value: 1000 });
      Object.defineProperty(document.documentElement, 'clientHeight', { configurable: true, value: 800 });
    });

    afterEach(() => {
      delete (document.documentElement as { clientWidth?: number }).clientWidth;
      delete (document.documentElement as { clientHeight?: number }).clientHeight;
    });

    /**
     * Makes the grid resolve the stack gap to 4 pixels.
     */
    function stubGap(): void {
      jest.spyOn(hot!.stylesHandler, 'getResolvedLength')
        .mockImplementation(value => (value === CELL_POPUP_STACK_GAP ? 4 : null));
    }

    it('places the next popup of a cell under the first one, a gap apart', () => {
      buildGrid();
      stubGap();

      const error = createMember('error', log, { box: { left: 150, top: 100, width: 200, height: 60 } });
      const comment = createMember('comment', log);

      add(CELL_POPUP_RANK.validationError, error).show({ row: 0, col: 0 }, 'api');
      add(CELL_POPUP_RANK.comment, comment).show({ row: 0, col: 0 }, 'api');

      expect(error.write).toHaveBeenLastCalledWith({ left: 150, top: 100 });
      expect(comment.write).toHaveBeenLastCalledWith({ left: 150, top: 164 });
    });

    it('caps the first popup so the next one fits at its minimum height under it', () => {
      Object.defineProperty(document.documentElement, 'clientHeight', { configurable: true, value: 200 });
      buildGrid();
      stubGap();

      const error = createMember('error', log, { size: { width: 200, height: 150, minHeight: 30 } });
      const comment = createMember('comment', log, { size: { width: 200, height: 80, minHeight: 50 } });

      add(CELL_POPUP_RANK.validationError, error).show({ row: 0, col: 0 }, 'api');

      expect(error.write).toHaveBeenLastCalledWith({ left: 150, top: 38 });

      add(CELL_POPUP_RANK.comment, comment).show({ row: 0, col: 0 }, 'api');

      expect(error.write).toHaveBeenLastCalledWith({ left: 150, top: 12, maxHeight: 200 - (2 * 12) - (50 + 4) });
    });

    it('keeps the stack 12px below the top of the window, the error popup and the comment under it alike', () => {
      buildGrid();
      stubGap();

      const anchor = { left: 100, top: 4, width: 50, height: 20 };
      const error = createMember('error', log, { anchor, box: { left: 150, top: 12, width: 200, height: 60 } });
      const comment = createMember('comment', log, { anchor, cells: ['1,1'] });

      add(CELL_POPUP_RANK.validationError, error).show({ row: 0, col: 0 }, 'api');

      expect(error.write).toHaveBeenLastCalledWith({ left: 150, top: 12 });

      add(CELL_POPUP_RANK.comment, comment).show({ row: 1, col: 1 }, 'api');

      expect(comment.write).toHaveBeenLastCalledWith({ left: 150, top: 12 });
    });

    it('shrinks a popup alone to the room only when it does not keep its minimum height', () => {
      Object.defineProperty(document.documentElement, 'clientHeight', { configurable: true, value: 60 });
      buildGrid();
      stubGap();

      const size = { width: 200, height: 150, minHeight: 50 };
      const error = createMember('error', log, { size });
      const comment = createMember('comment', log, { size, keepsMinHeight: false, cells: ['1,1'] });

      add(CELL_POPUP_RANK.validationError, error).show({ row: 0, col: 0 }, 'api');
      add(CELL_POPUP_RANK.comment, comment).show({ row: 1, col: 1 }, 'api');

      expect(error.write).toHaveBeenLastCalledWith(expect.objectContaining({ maxHeight: 50 }));
      expect(comment.write).toHaveBeenLastCalledWith(expect.objectContaining({ maxHeight: 60 - (2 * 12) }));
    });
  });

  describe('grid changes', () => {
    it('closes the popups a key and the pointer opened on a theme switch, and opens none again until a move', () => {
      buildGrid();
      add(CELL_POPUP_RANK.validationError, createMember('error', log, { cells: ['0,0'] }));
      add(CELL_POPUP_RANK.comment, createMember('comment', log, { cells: ['0,0', '1,1'] }));
      moveByKey([1, 0], 'ArrowUp');
      log.length = 0;

      hot!.useTheme('ht-theme-horizon');

      expect(log).toEqual(['error close', 'comment close']);

      pointAt(hot!.getCell(1, 1)!);
      jest.advanceTimersByTime(CELL_POPUP_HOVER_DELAY);
      log.length = 0;

      hot!.useTheme('ht-theme-main');
      hot!.render();
      jest.advanceTimersByTime(CELL_POPUP_HOVER_DELAY);

      expect(log).toEqual(['comment close']);
    });

    it('closes a popup whose cell has no content after loadData() and refreshes one that still has content', () => {
      buildGrid();

      const error = createMember('error', log, { cells: [] });
      const comment = createMember('comment', log, { cells: ['1,1'] });

      error.hasContent = cell => hot!.getDataAtCell(cell.row, cell.col) === 'err';
      add(CELL_POPUP_RANK.validationError, error);
      add(CELL_POPUP_RANK.comment, comment);
      hot!.setDataAtCell(1, 1, 'err');
      pointAt(hot!.getCell(1, 1)!);
      jest.advanceTimersByTime(CELL_POPUP_HOVER_DELAY);

      expect(log).toEqual(['error open 1,1 hover', 'comment open 1,1 hover']);

      hot!.loadData(Handsontable.helper.createSpreadsheetData(5, 5));

      expect(log).toEqual(['error open 1,1 hover', 'comment open 1,1 hover', 'error close']);
      expect(comment.refresh).toHaveBeenCalledWith({ row: 1, col: 1 }, 'hover', 'load');
      expect(comment.close).not.toHaveBeenCalled();
    });

    it('asks a shown popup to refresh after an undo and closes it when the refresh fails', () => {
      buildGrid({ undo: true });

      const comment = createMember('comment', log);

      comment.refresh.mockImplementation((cell, shownBy, reason) => reason !== 'undo');

      const handle = add(CELL_POPUP_RANK.comment, comment);

      hot!.setDataAtCell(1, 1, 'changed');
      handle.show({ row: 0, col: 0 }, 'api');
      hot!.getPlugin('undoRedo').undo();

      expect(hot!.getDataAtCell(1, 1)).toBe('B2');
      expect(comment.refresh).toHaveBeenCalledWith({ row: 0, col: 0 }, 'api', 'undo');
      expect(log).toEqual(['comment open 0,0 api', 'comment close']);
      expect(handle.getCell()).toBeNull();
    });
  });

  describe('Escape', () => {
    it('hides the popups the pointer and a key opened', () => {
      buildGrid();
      add(CELL_POPUP_RANK.validationError, createMember('error', log, { cells: ['0,0', '1,1'] }));
      add(CELL_POPUP_RANK.comment, createMember('comment', log, { cells: ['0,0'] }));
      moveByKey([1, 0], 'ArrowUp');
      log.length = 0;

      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

      expect(log).toEqual(['error close', 'comment close']);

      pointAt(hot!.getCell(1, 1)!);
      jest.advanceTimersByTime(CELL_POPUP_HOVER_DELAY);
      log.length = 0;

      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

      expect(log).toEqual(['error close']);
    });

    it('keeps the key-opened stack hidden while the pointer rests on the cell whose popups Escape hid', () => {
      buildGrid();
      add(CELL_POPUP_RANK.validationError, createMember('error', log, { cells: ['0,0'] }));
      add(CELL_POPUP_RANK.comment, createMember('comment', log, { cells: ['1,1'] }));
      moveByKey([1, 0], 'ArrowUp');
      pointAt(hot!.getCell(1, 1)!);
      jest.advanceTimersByTime(CELL_POPUP_HOVER_DELAY);
      log.length = 0;

      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      hot!.render();
      jest.advanceTimersByTime(CELL_POPUP_HOVER_DELAY);

      expect(log).toEqual(['comment close']);

      pointAt(document.body);
      hot!.render();

      expect(log).toEqual(['comment close', 'error open 0,0 selection']);
    });

    it('keeps the cell Escape hid closed until the selection and the pointer leave it', () => {
      buildGrid();
      add(CELL_POPUP_RANK.validationError, createMember('error', log, { cells: ['0,0'] }));
      moveByKey([1, 0], 'ArrowUp');
      pressKey('Escape');

      expect(log).toEqual(['error open 0,0 selection', 'error close']);

      hot!.render();
      pointAt(hot!.getCell(0, 0)!);
      jest.advanceTimersByTime(CELL_POPUP_HOVER_DELAY);
      pointAt(document.body);
      jest.advanceTimersByTime(CELL_POPUP_HOVER_DELAY);
      pointAt(hot!.getCell(0, 0)!);
      jest.advanceTimersByTime(CELL_POPUP_HOVER_DELAY);

      expect(log).toEqual(['error open 0,0 selection', 'error close']);

      pointAt(document.body);
      hot!.selectCell(1, 1);
      pointAt(hot!.getCell(0, 0)!);
      jest.advanceTimersByTime(CELL_POPUP_HOVER_DELAY);

      expect(log).toEqual(['error open 0,0 selection', 'error close', 'error open 0,0 hover']);
    });
  });

  describe('listeners', () => {
    it('handles a mouseover that reaches the shadow root and the document once', () => {
      const host = document.createElement('div');
      const shadowRoot = host.attachShadow({ mode: 'open' });

      document.body.appendChild(host);
      shadowRoot.appendChild(container);
      buildGrid();
      add(CELL_POPUP_RANK.comment, createMember('comment', log));

      const documentListener = jest.fn();

      document.addEventListener('mouseover', documentListener);
      pointAt(hot!.getCell(0, 0)!);
      document.removeEventListener('mouseover', documentListener);
      jest.advanceTimersByTime(CELL_POPUP_HOVER_DELAY);

      expect(documentListener).toHaveBeenCalledTimes(1);
      expect(documentListener.mock.calls[0][0].target).toBe(host);
      expect(log).toEqual(['comment open 0,0 hover']);
    });

    it('ignores a mouseover on the document after the grid is destroyed', () => {
      buildGrid();

      const comment = createMember('comment', log);
      const hasContent = jest.spyOn(comment, 'hasContent');

      add(CELL_POPUP_RANK.comment, comment);

      const cell = hot!.getCell(0, 0)!;

      hot!.destroy();
      hot = null;
      hasContent.mockClear();

      expect(() => {
        pointAt(cell);
        pointAt(document.body);
        jest.advanceTimersByTime(CELL_POPUP_HOVER_DELAY);
      }).not.toThrow();
      expect(hasContent).not.toHaveBeenCalled();
      expect(log).toEqual([]);
    });
  });
});
