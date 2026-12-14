import { isSamePopupCell, type PopupCell } from './cellSources';

/**
 * The delay of a hover step no member sets the pace of: the pointer rests this long on a cell before its
 * popups open, and is away this long before they close.
 */
export const CELL_POPUP_HOVER_DELAY = 250;

/**
 * A hover step of a cell's popups: they open for the cell under the pointer, or close after the pointer left.
 */
export type CellPopupHoverStep = 'open' | 'close';

/**
 * A step one or more popups wait on: the cell it is for (`null` for a close, which is about the pointer leaving
 * whatever shows), what each member runs when it is due, the pace a member set, and the one timer.
 */
interface PendingStep {
  cell: PopupCell | null;
  runs: Map<number, () => void>;
  paces: Map<number, number>;
  delay: number;
  timer: ReturnType<typeof setTimeout> | null;
}

const CLOCKS = new WeakMap<object, Map<CellPopupHoverStep, PendingStep>>();

/**
 * An owner that registers its timers, so they are cleared when it is destroyed: the grid instance.
 */
interface TimerHost {
  _registerTimeout?: (callback: () => void, delay?: number) => ReturnType<typeof setTimeout>;
}

/**
 * Starts a timer through the owner, so the grid clears it on `destroy()`. An owner that registers no timers (a
 * popup's own switch built without a grid) gets a plain timer.
 *
 * @param {object} owner The grid instance.
 * @param {Function} callback What runs when the timer is due.
 * @param {number} delay The delay.
 * @returns {number}
 */
function startTimer(owner: object, callback: () => void, delay: number): ReturnType<typeof setTimeout> {
  const host = owner as TimerHost;

  return typeof host._registerTimeout === 'function'
    ? host._registerTimeout(callback, delay)
    : setTimeout(callback, delay);
}

/**
 * Returns the steps a grid waits on, made on first use.
 *
 * @param {object} owner The grid instance.
 * @returns {Map<CellPopupHoverStep, PendingStep>}
 */
function getClock(owner: object): Map<CellPopupHoverStep, PendingStep> {
  let clock = CLOCKS.get(owner);

  if (!clock) {
    clock = new Map();
    CLOCKS.set(owner, clock);
  }

  return clock;
}

/**
 * Returns the delay of a step: the longest pace a member set, or the default when none did.
 *
 * @param {PendingStep} step The step.
 * @returns {number}
 */
function delayOf(step: PendingStep): number {
  return step.paces.size > 0 ? Math.max(...step.paces.values()) : CELL_POPUP_HOVER_DELAY;
}

/**
 * Drops a step and its timer.
 *
 * @param {Map<CellPopupHoverStep, PendingStep>} clock The grid's steps.
 * @param {CellPopupHoverStep} kind The step.
 */
function drop(clock: Map<CellPopupHoverStep, PendingStep>, kind: CellPopupHoverStep): void {
  const step = clock.get(kind);

  if (step?.timer !== null && step?.timer !== undefined) {
    clearTimeout(step.timer);
  }

  clock.delete(kind);
}

/**
 * Starts the step's timer again with its current delay. When it is due, every member runs, in rank order and
 * in one task, so the popups of the cell change in the same frame.
 *
 * @param {object} owner The grid instance.
 * @param {Map<CellPopupHoverStep, PendingStep>} clock The grid's steps.
 * @param {CellPopupHoverStep} kind The step.
 * @param {PendingStep} step The step.
 */
function arm(
  owner: object,
  clock: Map<CellPopupHoverStep, PendingStep>,
  kind: CellPopupHoverStep,
  step: PendingStep,
): void {
  if (step.timer !== null) {
    clearTimeout(step.timer);
  }

  step.delay = delayOf(step);
  step.timer = startTimer(owner, () => {
    step.timer = null;

    if (clock.get(kind) !== step) {
      return;
    }

    clock.delete(kind);
    [...step.runs.keys()].sort((a, b) => a - b).forEach(rank => step.runs.get(rank)!());
  }, step.delay);
}

/**
 * Joins a popup to a hover step of its grid. The popups of one cell share one timer per step, so they open
 * together and close together: a popup that asks for the step another popup already waits on joins it, and the
 * timer is not started again. An `open` step for another cell replaces the pending one, as the pointer moved
 * on. A member can set the step's pace (`delay`); the step waits the longest pace set, or
 * `CELL_POPUP_HOVER_DELAY` when no member sets one, and starts again when the pace changes.
 *
 * @param {object} owner The grid instance.
 * @param {CellPopupHoverStep} kind The step.
 * @param {number} rank The popup's rank (`CELL_POPUP_RANK`).
 * @param {PopupCell|null} cell The cell under the pointer, for an `open` step.
 * @param {Function} run What the popup does when the step is due.
 * @param {number} [delay] The pace the popup sets.
 */
export function scheduleCellPopupHover(
  owner: object,
  kind: CellPopupHoverStep,
  rank: number,
  cell: PopupCell | null,
  run: () => void,
  delay?: number,
): void {
  const clock = getClock(owner);
  let step = clock.get(kind);
  const stepCell = kind === 'open' ? cell : null;

  if (step && kind === 'open' && !isSamePopupCell(step.cell, stepCell)) {
    drop(clock, kind);
    step = undefined;
  }

  if (!step) {
    step = { cell: stepCell, runs: new Map(), paces: new Map(), delay: CELL_POPUP_HOVER_DELAY, timer: null };
    clock.set(kind, step);
  }

  step.runs.set(rank, run);

  if (delay === undefined) {
    step.paces.delete(rank);
  } else {
    step.paces.set(rank, delay);
  }

  if (step.timer === null || step.delay !== delayOf(step)) {
    arm(owner, clock, kind, step);
  }
}

/**
 * Takes a popup out of a hover step. A step with no member left is dropped with its timer.
 *
 * @param {object} owner The grid instance.
 * @param {CellPopupHoverStep} kind The step.
 * @param {number} rank The popup's rank (`CELL_POPUP_RANK`).
 */
export function cancelCellPopupHover(owner: object, kind: CellPopupHoverStep, rank: number): void {
  const clock = getClock(owner);
  const step = clock.get(kind);

  if (!step) {
    return;
  }

  step.runs.delete(rank);
  step.paces.delete(rank);

  if (step.runs.size === 0) {
    drop(clock, kind);
  } else if (step.delay !== delayOf(step)) {
    arm(owner, clock, kind, step);
  }
}

/**
 * Checks whether a popup waits on a hover step.
 *
 * @param {object} owner The grid instance.
 * @param {CellPopupHoverStep} kind The step.
 * @param {number} rank The popup's rank (`CELL_POPUP_RANK`).
 * @returns {boolean}
 */
export function isCellPopupHoverPending(owner: object, kind: CellPopupHoverStep, rank: number): boolean {
  return getClock(owner).get(kind)?.runs.has(rank) ?? false;
}
