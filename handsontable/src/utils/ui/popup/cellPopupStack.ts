import { isSamePopupCell, type PopupCell } from './cellSources';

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
