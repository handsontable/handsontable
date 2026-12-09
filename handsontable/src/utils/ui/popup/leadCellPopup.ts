import type { PopupCell } from './cellSources';
import { isSamePopupCell } from './cellSources';

/**
 * The gap between two stacked popups of one cell, resolved through `StylesHandler#getResolvedLength()`.
 */
export const STACKED_POPUP_GAP_EXPRESSION = 'var(--ht-gap-size)';

/**
 * The popup that keeps the cell position when two hover popups of one cell are shown: the ValidationMessages
 * popup. The other one (the Comments editor) stacks on it.
 */
export interface LeadCellPopup {
  /**
   * The popup element.
   */
  element: HTMLElement;
  /**
   * The cell it is shown for, by visual coordinates.
   */
  cell: PopupCell;
}

/**
 * What one grid has: the lead popup, what it looked like at the last report, and who listens.
 */
interface LeadState {
  popup: LeadCellPopup | null;
  snapshot: string;
  listeners: Set<() => void>;
}

const STATES = new WeakMap<object, LeadState>();

/**
 * Returns the state of a grid, made on first use.
 *
 * @param {object} owner The grid instance.
 * @returns {LeadState}
 */
function getState(owner: object): LeadState {
  let state = STATES.get(owner);

  if (!state) {
    state = { popup: null, snapshot: '', listeners: new Set() };
    STATES.set(owner, state);
  }

  return state;
}

/**
 * Describes a lead popup by its cell and its box, so a report that changes nothing tells no one.
 *
 * @param {LeadCellPopup|null} popup The popup.
 * @returns {string}
 */
function describe(popup: LeadCellPopup | null): string {
  if (!popup) {
    return '';
  }

  const { left, top, width, height } = popup.element.getBoundingClientRect();

  return [popup.cell.row, popup.cell.col, left, top, width, height].join(',');
}

/**
 * Reports the lead popup of a grid after it opened or was placed again, or `null` after it closed. The
 * listeners run only when the cell or the box changed, so a listener that places another popup in reply (and
 * makes the lead's owner place its popup again) does not loop.
 *
 * @param {object} owner The grid instance.
 * @param {LeadCellPopup|null} popup The shown popup, or `null`.
 */
export function setLeadCellPopup(owner: object, popup: LeadCellPopup | null): void {
  const state = getState(owner);
  const snapshot = describe(popup);

  state.popup = popup;

  if (snapshot === state.snapshot) {
    return;
  }

  state.snapshot = snapshot;
  Array.from(state.listeners).forEach(listener => listener());
}

/**
 * Returns the lead popup of a grid when it is shown for a cell, or `null`.
 *
 * @param {object} owner The grid instance.
 * @param {PopupCell} [cell] Only a popup shown for this cell.
 * @returns {LeadCellPopup|null}
 */
export function getLeadCellPopup(owner: object, cell?: PopupCell): LeadCellPopup | null {
  const popup = STATES.get(owner)?.popup ?? null;

  if (!popup || (cell && !isSamePopupCell(popup.cell, cell))) {
    return null;
  }

  return popup;
}

/**
 * Calls a listener each time the lead popup of a grid opens, moves, or closes.
 *
 * @param {object} owner The grid instance.
 * @param {Function} listener The listener.
 * @returns {Function} Removes the listener.
 */
export function onLeadCellPopupChange(owner: object, listener: () => void): () => void {
  const state = getState(owner);

  state.listeners.add(listener);

  return () => {
    state.listeners.delete(listener);
  };
}
