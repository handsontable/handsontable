import { isSamePopupCell, type PopupCell } from './cellSources';
import {
  isPopupCellInGridView,
  resolvePopupAnchorCell,
  type CellInViewHost,
  type PopupHiddenCellRule,
} from './cellInView';
import { isKeyDownInProgress } from '../../../shortcuts/recorder';

/**
 * The order popups of one cell stack in, from the one that keeps the cell position down. A popup stacks under
 * every shown popup of the same cell with a lower rank.
 */
export const CELL_POPUP_RANK = {
  formulaError: 0,
  validationError: 1,
  comment: 2,
} as const;

/**
 * The gap between two stacked popups of one cell, resolved through `StylesHandler#getResolvedLength()`.
 */
export const CELL_POPUP_STACK_GAP = 'var(--ht-gap-size)';

/**
 * A popup shown for a cell: its element and the cell, by visual coordinates.
 */
export interface StackedCellPopup {
  /**
   * The element the popup draws, the one whose box the popups above it stack on.
   */
  element: HTMLElement;
  /**
   * The cell the popup is shown for.
   */
  cell: PopupCell;
  /**
   * The height the popup can shrink to when the stack runs out of room. Without it, the popup does not shrink.
   */
  minHeight?: number;
}

/**
 * The box of a popup in viewport coordinates, by its four edges.
 */
export interface StackedPopupBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * What one grid keeps: the shown popup of each rank, the last reported cell and box of each, and the
 * listeners.
 */
interface StackState {
  popups: Map<number, StackedCellPopup>;
  snapshots: Map<number, string>;
  listeners: Set<() => void>;
}

const STATES = new WeakMap<object, StackState>();

/**
 * Returns the state of a grid, made on first use.
 *
 * @param {object} owner The grid instance.
 * @returns {StackState}
 */
function getState(owner: object): StackState {
  let state = STATES.get(owner);

  if (!state) {
    state = { popups: new Map(), snapshots: new Map(), listeners: new Set() };
    STATES.set(owner, state);
  }

  return state;
}

/**
 * Describes a popup by its cell and its box, so a report that changes neither tells no one.
 *
 * @param {StackedCellPopup|null} popup The popup.
 * @returns {string}
 */
function describe(popup: StackedCellPopup | null): string {
  if (!popup) {
    return '';
  }

  const { left, top, width, height } = popup.element.getBoundingClientRect();

  return [popup.cell.row, popup.cell.col, left, top, width, height, popup.minHeight ?? ''].join(',');
}

/**
 * Reports the popup of a rank after it opened or was placed again, or `null` after it closed. The listeners
 * run only when its cell or its box changed, so a listener that places another popup in reply does not loop.
 *
 * @param {object} owner The grid instance.
 * @param {number} rank The popup's rank (`CELL_POPUP_RANK`).
 * @param {StackedCellPopup|null} popup The shown popup, or `null`.
 */
export function reportCellPopup(owner: object, rank: number, popup: StackedCellPopup | null): void {
  const state = getState(owner);
  const snapshot = describe(popup);

  if (popup) {
    state.popups.set(rank, popup);
  } else {
    state.popups.delete(rank);
  }

  if (snapshot === (state.snapshots.get(rank) ?? '')) {
    return;
  }

  state.snapshots.set(rank, snapshot);
  Array.from(state.listeners).forEach(listener => listener());
}

/**
 * Returns the box a popup of a rank stacks on: the lowest box among the shown popups of the same cell with a
 * lower rank, or `null` when there is none.
 *
 * @param {object} owner The grid instance.
 * @param {number} rank The rank of the popup that stacks.
 * @param {PopupCell} cell The cell it is shown for.
 * @returns {StackedPopupBox|null}
 */
export function getCellPopupStackBase(owner: object, rank: number, cell: PopupCell): StackedPopupBox | null {
  const state = STATES.get(owner);
  let base: StackedPopupBox | null = null;

  state?.popups.forEach((popup, popupRank) => {
    if (popupRank >= rank || !isSamePopupCell(popup.cell, cell) || popup.element.hidden) {
      return;
    }

    const { left, top, right, bottom } = popup.element.getBoundingClientRect();

    if (base === null || bottom > base.bottom) {
      base = { left, top, right, bottom };
    }
  });

  return base;
}

/**
 * Returns the room a popup of a rank keeps free under it for the shown popups of the same cell with a higher rank:
 * the height each can shrink to (its `minHeight`, or its height), plus the gap above each.
 *
 * @param {object} owner The grid instance.
 * @param {number} rank The rank of the popup that asks.
 * @param {PopupCell} cell The cell it is shown for.
 * @param {number} gap The gap between two stacked popups.
 * @returns {number}
 */
export function getCellPopupStackReserve(owner: object, rank: number, cell: PopupCell, gap: number): number {
  const state = STATES.get(owner);
  let reserve = 0;

  state?.popups.forEach((popup, popupRank) => {
    if (popupRank <= rank || !isSamePopupCell(popup.cell, cell) || popup.element.hidden) {
      return;
    }

    reserve += (popup.minHeight ?? popup.element.getBoundingClientRect().height) + gap;
  });

  return reserve;
}

/**
 * Checks whether an element sits inside a shown popup of the grid other than the one of the given rank, shown
 * for the same cell as that one. The popups of one cell are one place for the pointer: a move from one into
 * another keeps both.
 *
 * @param {object} owner The grid instance.
 * @param {number} rank The rank of the popup that asks.
 * @param {PopupCell|null} cell The cell that popup is shown for.
 * @param {EventTarget|null} target The element.
 * @returns {boolean}
 */
export function isInOtherCellPopup(
  owner: object,
  rank: number,
  cell: PopupCell | null,
  target: EventTarget | null,
): boolean {
  const state = STATES.get(owner);

  if (!state || !cell || !target || typeof (target as Node).nodeType !== 'number') {
    return false;
  }

  return Array.from(state.popups.entries()).some(([popupRank, popup]) =>
    popupRank !== rank && !popup.element.hidden && isSamePopupCell(popup.cell, cell) &&
    popup.element.contains(target as Node));
}

/**
 * Calls a listener each time a popup of the grid opens, moves, or closes.
 *
 * @param {object} owner The grid instance.
 * @param {Function} listener The listener.
 * @returns {Function} Removes the listener.
 */
export function onCellPopupStackChange(owner: object, listener: () => void): () => void {
  const state = getState(owner);

  state.listeners.add(listener);

  return () => {
    state.listeners.delete(listener);
  };
}

/**
 * A popup of the selected cell's stack, as the stack controller drives it (`addSelectionCellPopup()`). The
 * popup says whether it has something to show for a cell and whether Escape hid it there; the controller decides
 * when it shows for the selection and when it hides.
 */
export interface SelectionCellPopup {
  /**
   * Checks whether the popup has something to show for a cell (an error message, a comment).
   */
  hasContent(cell: PopupCell): boolean;
  /**
   * Checks whether Escape hid the popup at a cell, so the selection does not show it there again.
   */
  isSuppressed(cell: PopupCell): boolean;
  /**
   * What the popup does when the row or the column of its cell is hidden: the error popup closes, the comment
   * stands at the nearest visible cell before it (`resolvePopupAnchorCell()`). The selected cell is in view
   * for the popup when the cell it stands at is.
   */
  onHiddenCell: PopupHiddenCellRule;
  /**
   * Shows the popup for the selected cell, as one the selection opened. `takeOver` is `true` when the selection
   * has just moved to the cell: the popup then leaves the cell the pointer or the API showed it at. Otherwise a
   * popup shown for another reason keeps where it is.
   */
  showForSelection(cell: PopupCell, takeOver: boolean): void;
  /**
   * Hides the popup when the selection opened it. A popup the pointer, an edit, or the API opened stays.
   */
  hideForSelection(): void;
  /**
   * Closes the popup when the selection moved to another cell without a key (a press, the API), whatever opened
   * it, unless it shows at that cell or the user is editing it. It opens nothing at the pointer.
   */
  closeForSelectionMove(cell: PopupCell): void;
  /**
   * Hides the popup while a cell editor is open. The error popup of a rejected edit stays at its editor.
   */
  hideForEditor(): void;
}

/**
 * The cell editor, as the stack controller listens to it.
 */
interface CellPopupEditor {
  isOpened(): boolean;
  _addFinishListener(listener: () => void): void;
  _removeFinishListener(listener: () => void): void;
}

/**
 * What the stack controller reads from the grid.
 */
export interface SelectionCellPopupHost extends CellInViewHost {
  getSelectedRangeActive(): { highlight: { row: number | null, col: number | null } } | undefined;
  getActiveEditor?(): CellPopupEditor | undefined | null;
}

/**
 * What the stack controller reads from the grid when a cell editor opens.
 */
export interface EditorCellPopupHost extends SelectionCellPopupHost {
  getActiveEditor(): CellPopupEditor | undefined | null;
}

/**
 * What the stack controller keeps for one grid: its popups by rank, the selected cell it last saw, and whether
 * a key moved the selection there.
 */
interface SelectionState {
  popups: Map<number, SelectionCellPopup>;
  cell: PopupCell | null;
  byKey: boolean;
  syncing: boolean;
  editor: CellPopupEditor | null;
  onEditorFinish: (() => void) | null;
}

const SELECTION_STATES = new WeakMap<object, SelectionState>();

/**
 * Adds a popup to the selected cell's stack of a grid. From then on `syncSelectionCellPopups()` shows and hides
 * it with the other popups of the stack.
 *
 * @param {object} owner The grid instance.
 * @param {number} rank The popup's rank (`CELL_POPUP_RANK`).
 * @param {SelectionCellPopup} popup The popup.
 * @returns {Function} Removes the popup from the stack.
 */
export function addSelectionCellPopup(owner: object, rank: number, popup: SelectionCellPopup): () => void {
  let state = SELECTION_STATES.get(owner);

  if (!state) {
    state = { popups: new Map(), cell: null, byKey: false, syncing: false, editor: null, onEditorFinish: null };
    SELECTION_STATES.set(owner, state);
  }

  state.popups.set(rank, popup);

  return () => {
    if (state.popups.get(rank) === popup) {
      state.popups.delete(rank);
    }

    if (state.popups.size === 0 && state.editor && state.onEditorFinish) {
      state.editor._removeFinishListener(state.onEditorFinish);
      state.editor = null;
    }
  };
}

/**
 * Reads the data cell the selection highlights, or `null` for no selection or a header.
 *
 * @param {SelectionCellPopupHost} hot The grid instance.
 * @returns {PopupCell|null}
 */
function readSelectedCell(hot: SelectionCellPopupHost): PopupCell | null {
  const highlight = hot.getSelectedRangeActive()?.highlight;

  return highlight && highlight.row !== null && highlight.col !== null && highlight.row >= 0 && highlight.col >= 0 ?
    { row: highlight.row, col: highlight.col } : null;
}

/**
 * Shows or hides the popups of the selected cell's stack, all in one task, the one place that decides it. While a
 * cell editor is open, every popup hides (`hideForEditor()`, which keeps a rejected edit's error popup). The
 * stack shows while a key moved the selection to the cell (`isKeyDownInProgress()` when the selection moved) and
 * the cell is in the grid's view; each popup shows when it has something for the cell and Escape did not hide it
 * there. Otherwise each hides, when the selection opened it. A popup that the pointer moved to another cell keeps
 * it until the selection moves.
 *
 * Every popup of the stack calls it after a render, the grid's own scroll and a selection change, and once its
 * pointer popup closed. A call that changes nothing does nothing, so the order of the calls does not matter: the
 * stack follows the state of the grid, not the events on the way. A scroll that takes the cell out of the grid's
 * view hides the stack, and the one that brings it back shows it again, whatever the pointer did meanwhile.
 *
 * @param {SelectionCellPopupHost} hot The grid instance.
 */
export function syncSelectionCellPopups(hot: SelectionCellPopupHost): void {
  const state = SELECTION_STATES.get(hot);

  if (!state || state.syncing) {
    return;
  }

  const selected = readSelectedCell(hot);
  const moved = !isSamePopupCell(selected, state.cell) && !(selected === null && state.cell === null);

  if (moved) {
    state.cell = selected;
    state.byKey = selected !== null && isKeyDownInProgress();
  }

  const cell = state.cell;
  const popups = Array.from(state.popups.entries()).sort(([a], [b]) => a - b).map(([, popup]) => popup);
  const isInView = (popup: SelectionCellPopup) => {
    const anchor = cell && resolvePopupAnchorCell(hot, cell, popup.onHiddenCell);

    return anchor !== null && isPopupCellInGridView(hot, anchor);
  };

  state.syncing = true;

  try {
    if (hot.getActiveEditor?.()?.isOpened()) {
      popups.forEach(popup => popup.hideForEditor());

      return;
    }

    if (moved && selected !== null && !state.byKey) {
      popups.forEach(popup => popup.closeForSelectionMove(selected));
    }

    popups
      .forEach((popup) => {
        if (cell && state.byKey && isInView(popup) && popup.hasContent(cell) && !popup.isSuppressed(cell)) {
          popup.showForSelection(cell, moved);
        } else {
          popup.hideForSelection();
        }
      });
  } finally {
    state.syncing = false;
  }
}

/**
 * Hides every popup of the grid while a cell editor is open (`hideForEditor()`), and listens for the end of the
 * edit, once per editor, to show the selected cell's popups again (`syncSelectionCellPopups()`). An editor that
 * reopened on a rejected value keeps them hidden. Each popup calls it from its `afterBeginEditing` hook; the calls
 * after the first change nothing.
 *
 * @param {EditorCellPopupHost} hot The grid instance.
 */
export function beginCellPopupEditor(hot: EditorCellPopupHost): void {
  const state = SELECTION_STATES.get(hot);

  if (!state) {
    return;
  }

  state.popups.forEach(popup => popup.hideForEditor());

  const editor = hot.getActiveEditor();

  if (!editor || state.editor === editor) {
    return;
  }

  if (!state.onEditorFinish) {
    state.onEditorFinish = () => {
      if (!hot.getActiveEditor()?.isOpened()) {
        syncSelectionCellPopups(hot);
      }
    };
  }

  state.editor?._removeFinishListener(state.onEditorFinish);
  editor._addFinishListener(state.onEditorFinish);
  state.editor = editor;
}
