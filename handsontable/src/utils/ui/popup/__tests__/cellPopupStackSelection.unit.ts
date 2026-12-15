import {
  CELL_POPUP_RANK,
  addSelectionCellPopup,
  beginCellPopupEditor,
  syncSelectionCellPopups,
  type SelectionCellPopup,
  type SelectionCellPopupHost,
} from '../cellPopupStack';
import type { PopupCell } from '../cellSources';
import type { ShortcutManager } from '../../../../shortcuts/manager';
import { registerOwnKeyDownState } from '../../../../shortcuts/keyDownState';

const keyboard = { keyDown: false };
const shortcutManager = {} as ShortcutManager;

registerOwnKeyDownState(shortcutManager, () => keyboard.keyDown);

/**
 * The grid state a test sets on the stub grid: the selected cell and the first and last rows the view shows.
 */
interface GridState {
  selected: PopupCell | null;
  firstRow: number;
  lastRow: number;
  hiddenRows?: number[];
  editorOpen?: boolean;
}

/**
 * The stub of a cell editor: whether it is open, and the finish listeners it holds.
 */
interface StubEditor {
  isOpened(): boolean;
  listeners: Array<() => void>;
  _addFinishListener(listener: () => void): void;
  _removeFinishListener(listener: () => void): void;
}

/**
 * Builds a stand-in for the grid the stack controller reads: the selection's highlight and the view's rows. Every
 * column is in view.
 *
 * @param {GridState} state The grid state, read on every call.
 * @returns {SelectionCellPopupHost}
 */
function createHost(state: GridState): SelectionCellPopupHost & { editor: StubEditor,
  getActiveEditor(): StubEditor } {
  const td = document.createElement('td');
  const isHidden = (index: number) => (state.hiddenRows ?? []).includes(index);
  const editor: StubEditor = {
    isOpened: () => !!state.editorOpen,
    listeners: [],
    _addFinishListener(listener) {
      this.listeners.push(listener);
    },
    _removeFinishListener(listener) {
      this.listeners = this.listeners.filter(added => added !== listener);
    },
  };

  return {
    editor,
    getActiveEditor: () => editor,
    getShortcutManager: () => shortcutManager,
    rootDocument: document,
    rowIndexMapper: {
      getRenderableFromVisualIndex: (index: number) => (isHidden(index) ? null : index),
      getNearestNotHiddenIndex: (index: number, direction: 1 | -1) => {
        for (let row = index; row >= 0 && row < 100; row += direction) {
          if (!isHidden(row)) {
            return row;
          }
        }

        return null;
      },
    },
    columnIndexMapper: {
      getRenderableFromVisualIndex: (index: number) => index,
      getNearestNotHiddenIndex: (index: number) => index,
    },
    countRows: () => 100,
    countCols: () => 10,
    getCell: () => td,
    getSelectedRangeActive: () => (state.selected ? { highlight: { ...state.selected } } : undefined),
    view: {
      getFirstPartiallyVisibleRow: () => state.firstRow,
      getLastPartiallyVisibleRow: () => state.lastRow,
      getFirstPartiallyVisibleColumn: () => 0,
      getLastPartiallyVisibleColumn: () => 9,
      countFixedRowsTop: () => 0,
      countFixedRowsBottom: () => 0,
      countFixedColumnsStart: () => 0,
      countFixedColumnsEnd: () => 0,
    },
  };
}

/**
 * Builds a popup of the stack that records every call the controller makes, in one shared log.
 *
 * @param {string} name The name the log uses.
 * @param {string[]} log The shared log.
 * @param {object} [options] What the popup answers.
 * @param {boolean} [options.content=true] Whether it has something to show.
 * @param {boolean} [options.suppressed=false] Whether Escape hid it.
 * @returns {SelectionCellPopup}
 */
function createPopup(
  name: string,
  log: string[],
  { content = true, suppressed = false, onHiddenCell = 'close' as SelectionCellPopup['onHiddenCell'] } = {},
): SelectionCellPopup {
  return {
    hasContent: () => content,
    isSuppressed: () => suppressed,
    onHiddenCell,
    showForSelection: (cell, takeOver) => log.push(`${name} show ${cell.row},${cell.col}${takeOver ? ' take' : ''}`),
    hideForSelection: () => log.push(`${name} hide`),
    hideForEditor: () => log.push(`${name} editor`),
  };
}

describe('syncSelectionCellPopups', () => {
  afterEach(() => {
    keyboard.keyDown = false;
  });

  it('shows every popup of the stack, lowest rank first, when a key moved the selection to a cell in view', () => {
    const state: GridState = { selected: null, firstRow: 0, lastRow: 10 };
    const hot = createHost(state);
    const log: string[] = [];

    addSelectionCellPopup(hot, CELL_POPUP_RANK.comment, createPopup('comment', log));
    addSelectionCellPopup(hot, CELL_POPUP_RANK.validationError, createPopup('error', log));

    state.selected = { row: 2, col: 1 };
    keyboard.keyDown = true;
    syncSelectionCellPopups(hot);
    keyboard.keyDown = false;
    syncSelectionCellPopups(hot);

    expect(log).toEqual(['error show 2,1 take', 'comment show 2,1 take', 'error show 2,1', 'comment show 2,1']);
  });

  it('hides the stack together when the cell leaves the view, and shows it together when it is back', () => {
    const state: GridState = { selected: { row: 2, col: 1 }, firstRow: 0, lastRow: 10 };
    const hot = createHost(state);
    const log: string[] = [];

    addSelectionCellPopup(hot, CELL_POPUP_RANK.validationError, createPopup('error', log));
    addSelectionCellPopup(hot, CELL_POPUP_RANK.comment, createPopup('comment', log));
    keyboard.keyDown = true;
    syncSelectionCellPopups(hot);
    keyboard.keyDown = false;
    log.length = 0;

    state.firstRow = 5;
    state.lastRow = 15;
    syncSelectionCellPopups(hot);
    state.firstRow = 1;
    state.lastRow = 11;
    syncSelectionCellPopups(hot);

    expect(log).toEqual(['error hide', 'comment hide', 'error show 2,1', 'comment show 2,1']);
  });

  it('hides the stack for a selection the pointer or the API moved', () => {
    const state: GridState = { selected: { row: 2, col: 1 }, firstRow: 0, lastRow: 10 };
    const hot = createHost(state);
    const log: string[] = [];

    addSelectionCellPopup(hot, CELL_POPUP_RANK.validationError, createPopup('error', log));
    syncSelectionCellPopups(hot);

    expect(log).toEqual(['error hide']);
  });

  it('closes no pointer-opened popup on a move the pointer or the API made, and shows the stack for a key', () => {
    const state: GridState = { selected: { row: 2, col: 1 }, firstRow: 0, lastRow: 10 };
    const hot = createHost(state);
    const log: string[] = [];

    addSelectionCellPopup(hot, CELL_POPUP_RANK.validationError, createPopup('error', log));
    addSelectionCellPopup(hot, CELL_POPUP_RANK.comment, createPopup('comment', log));
    syncSelectionCellPopups(hot);
    syncSelectionCellPopups(hot);
    state.selected = { row: 4, col: 1 };
    keyboard.keyDown = true;
    syncSelectionCellPopups(hot);

    expect(log).toEqual([
      'error hide', 'comment hide',
      'error hide', 'comment hide',
      'error show 4,1 take', 'comment show 4,1 take',
    ]);
  });

  it('closes a popup on a hidden cell and keeps one that anchors to the nearest visible cell before it', () => {
    const state: GridState = { selected: { row: 2, col: 1 }, firstRow: 0, lastRow: 10 };
    const hot = createHost(state);
    const log: string[] = [];

    addSelectionCellPopup(hot, CELL_POPUP_RANK.validationError, createPopup('error', log));
    addSelectionCellPopup(hot, CELL_POPUP_RANK.comment, createPopup('comment', log, { onHiddenCell: 'anchor' }));
    keyboard.keyDown = true;
    syncSelectionCellPopups(hot);
    log.length = 0;

    state.hiddenRows = [2];
    syncSelectionCellPopups(hot);
    state.hiddenRows = [0, 1, 2];
    syncSelectionCellPopups(hot);
    state.hiddenRows = [];
    syncSelectionCellPopups(hot);

    expect(log).toEqual([
      'error hide', 'comment show 2,1',
      'error hide', 'comment hide',
      'error show 2,1', 'comment show 2,1',
    ]);
  });

  it('hides every popup while a cell editor is open, and shows the stack again once the edit ends', () => {
    const state: GridState = { selected: { row: 2, col: 1 }, firstRow: 0, lastRow: 10 };
    const hot = createHost(state);
    const log: string[] = [];

    addSelectionCellPopup(hot, CELL_POPUP_RANK.validationError, createPopup('error', log));
    addSelectionCellPopup(hot, CELL_POPUP_RANK.comment, createPopup('comment', log));
    keyboard.keyDown = true;
    syncSelectionCellPopups(hot);
    keyboard.keyDown = false;
    log.length = 0;

    state.editorOpen = true;
    beginCellPopupEditor(hot);
    beginCellPopupEditor(hot);
    syncSelectionCellPopups(hot);

    expect(hot.editor.listeners).toHaveLength(1);

    state.editorOpen = false;
    hot.editor.listeners.forEach(listener => listener());

    expect(log).toEqual([
      'error editor', 'comment editor',
      'error editor', 'comment editor',
      'error editor', 'comment editor',
      'error show 2,1', 'comment show 2,1',
    ]);
  });

  it('removes its editor listener once the last popup is removed', () => {
    const state: GridState = { selected: { row: 2, col: 1 }, firstRow: 0, lastRow: 10, editorOpen: true };
    const hot = createHost(state);
    const remove = addSelectionCellPopup(hot, CELL_POPUP_RANK.comment, createPopup('comment', []));

    beginCellPopupEditor(hot);

    expect(hot.editor.listeners).toHaveLength(1);

    remove();

    expect(hot.editor.listeners).toHaveLength(0);
  });

  it('keeps a popup hidden at a cell where it has nothing to show or Escape hid it', () => {
    const state: GridState = { selected: { row: 2, col: 1 }, firstRow: 0, lastRow: 10 };
    const hot = createHost(state);
    const log: string[] = [];

    addSelectionCellPopup(hot, CELL_POPUP_RANK.validationError, createPopup('error', log, { content: false }));
    addSelectionCellPopup(hot, CELL_POPUP_RANK.comment, createPopup('comment', log, { suppressed: true }));
    keyboard.keyDown = true;
    syncSelectionCellPopups(hot);

    expect(log).toEqual(['error hide', 'comment hide']);
  });

  it('stops driving a popup once it is removed', () => {
    const state: GridState = { selected: { row: 2, col: 1 }, firstRow: 0, lastRow: 10 };
    const hot = createHost(state);
    const log: string[] = [];
    const remove = addSelectionCellPopup(hot, CELL_POPUP_RANK.comment, createPopup('comment', log));

    remove();
    keyboard.keyDown = true;
    syncSelectionCellPopups(hot);

    expect(log).toEqual([]);
  });

  it('ignores a call made while it shows or hides the stack', () => {
    const state: GridState = { selected: { row: 2, col: 1 }, firstRow: 0, lastRow: 10 };
    const hot = createHost(state);
    const log: string[] = [];
    const popup = createPopup('error', log);

    addSelectionCellPopup(hot, CELL_POPUP_RANK.validationError, {
      ...popup,
      showForSelection: (cell, takeOver) => {
        popup.showForSelection(cell, takeOver);
        syncSelectionCellPopups(hot);
      },
    });
    keyboard.keyDown = true;
    syncSelectionCellPopups(hot);

    expect(log).toEqual(['error show 2,1 take']);
  });
});
