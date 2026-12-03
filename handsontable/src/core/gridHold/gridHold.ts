import { addClass, removeClass } from '../../helpers/dom/element';
import { stopImmediatePropagation } from '../../helpers/dom/event';
import { A11Y_BUSY } from '../../helpers/a11y';
import { announce } from '../../utils/a11yAnnouncer';
import { getCornerClone, hasCornerCell } from '../../utils/cornerCell';
import { isRootInstance } from '../../utils/rootInstance';
import { LOADING_TITLE } from '../../i18n/constants';
import { InputGuard, shouldPreventDefault } from './inputGuard';
import type { HotInstance } from '../types';

/**
 * The options of one hold.
 */
export interface GridHoldOptions {
  /**
   * `false` freezes the grid without the spinner. The application or a plugin then shows its own loading state.
   */
  indicator?: boolean;
  /**
   * The time in milliseconds the spinner waits before it shows. `0` shows it with the hold.
   */
  indicatorDelay?: number;
}

/**
 * Releases one hold. Calling it again does nothing.
 */
export type GridHoldRelease = () => void;

/**
 * What a caller knows about a user action before it runs.
 */
export interface UserActionOptions {
  /**
   * The number of cells the action writes. An action that writes `HEAVY_WORK_CELL_COUNT` cells or more
   * runs on hold on a grid of any size.
   */
  cellCount?: number;
  /**
   * `true` when the caller measured the action as heavy by other means. It then runs on hold on a grid
   * of any size.
   */
  isHeavy?: boolean;
}

/**
 * The time the spinner of a hold waits before it shows, so short work does not flash it.
 */
export const HOLD_INDICATOR_DELAY = 150;

/**
 * The number of source rows from which a user action that reorders, trims or rewrites rows runs on hold.
 * Below it the action runs at once, as it did before the hold existed.
 */
export const HEAVY_WORK_ROW_COUNT = 10000;

/**
 * The number of cells a user action writes from which it runs on hold, whatever the row count.
 */
export const HEAVY_WORK_CELL_COUNT = 10000;
/**
 * The longest wait for the frame that paints the hold before the work starts. A hidden tab runs no animation
 * frames, so the work must not wait for one there.
 */
const PAINT_WAIT_LIMIT = 100;

const ON_HOLD_CLASS = 'ht-on-hold';
const INDICATOR_CLASS = 'ht-on-hold-indicator';
const CORNER_MARKER_CLASS = 'ht-on-hold-corner';

/**
 * The part of an editor the hold reads.
 */
interface HeldEditor {
  isOpened(): boolean;
  TEXTAREA?: HTMLTextAreaElement | HTMLInputElement;
}

/**
 * The on-hold state of one grid: while at least one holder keeps it, the grid ignores every input except
 * scrolling, and shows a spinner in its corner header cell.
 */
export class GridHold {
  /**
   * The instance the hold belongs to.
   */
  #hot: HotInstance;
  /**
   * Drops the input events.
   */
  #guard: InputGuard;
  /**
   * The active holders, each with the answer whether it asked for the spinner.
   */
  #holders = new Map<object, boolean>();
  /**
   * The timer that shows the spinner, or `null` when none waits.
   */
  #indicatorTimer: ReturnType<typeof setTimeout> | null = null;
  /**
   * Whether the spinner is shown.
   */
  #isIndicatorShown = false;
  /**
   * The editor field made read-only for the hold, with the state to restore.
   */
  #heldEditorField: { element: HTMLTextAreaElement | HTMLInputElement, wasReadOnly: boolean } | null = null;

  /**
   * @param {HotInstance} hot The instance the hold belongs to.
   */
  constructor(hot: HotInstance) {
    this.#hot = hot;
    this.#guard = new InputGuard(() => hot.rootWindow.performance.now());
  }

  /**
   * Puts the grid on hold until the returned function is called. Holds stack: the grid leaves the state
   * when the last holder releases it.
   *
   * @param {GridHoldOptions} [options] The options of this hold.
   * @returns {GridHoldRelease}
   */
  hold(options: GridHoldOptions = {}): GridHoldRelease {
    const holder = {};
    const isFirst = this.#holders.size === 0;
    const wantsIndicator = options.indicator !== false;

    if (isFirst) {
      this.#hot.runHooks('beforeHold');
    }

    this.#holders.set(holder, wantsIndicator);

    if (isFirst) {
      this.#begin();
    }

    if (wantsIndicator) {
      this.#scheduleIndicator(options.indicatorDelay ?? HOLD_INDICATOR_DELAY);
    }

    if (isFirst) {
      this.#hot.runHooks('afterHold');
    }

    return () => this.#release(holder);
  }

  /**
   * Tells whether any holder keeps the grid on hold.
   *
   * @returns {boolean}
   */
  isOnHold(): boolean {
    return this.#holders.size > 0;
  }

  /**
   * Runs the work while the grid is on hold. The hold begins, the browser paints one frame so the user sees
   * it, the work runs, and the hold ends. Input made while the work blocked the browser is dropped.
   *
   * @param {Function} work The work. A returned promise is awaited before the hold ends.
   * @param {GridHoldOptions} [options] The options of the hold. The spinner shows at once by default,
   * because no timer can run while synchronous work blocks the browser.
   * @returns {Promise} Resolves with the result of the work, or rejects with the error it threw.
   */
  runOnHold<T>(work: () => T | Promise<T>, options: GridHoldOptions = {}): Promise<T | undefined> {
    const release = this.hold({ indicatorDelay: 0, ...options });

    return this.#waitForPaint()
      .then(() => (this.#hot.isDestroyed ? undefined : work()))
      .finally(release);
  }

  /**
   * Runs a user action that can block the browser for long. On a grid with many rows, or when the caller
   * reports a large write, it runs on hold; on a small one, inside a batch, or while the grid is on hold
   * already, it runs at once. The hold also covers the writes that wait for their validators.
   *
   * @param {Function} action The synchronous action.
   * @param {UserActionOptions} [options] What the caller knows about the size of the action.
   * @returns {boolean} `true` when the action runs later, on hold; `false` when it ran before this method returned.
   */
  runUserAction(action: () => void, options: UserActionOptions = {}): boolean {
    if (!this.#isHeavyWorkExpected(options)) {
      action();

      return false;
    }

    this.runOnHold(() => {
      action();

      return this.#waitForValidation();
    }).catch((error) => {
      this.#hot._registerTimeout(() => {
        throw error;
      });
    });

    return true;
  }

  /**
   * Adds a holder to a grid that is on hold, for work that continues the action the hold was raised for
   * and ends later than it. The holder asks for the spinner when a present holder does, and runs no hook.
   *
   * @returns {GridHoldRelease|null} The function that releases the holder, or `null` when the grid is not on hold.
   */
  extend(): GridHoldRelease | null {
    if (!this.isOnHold()) {
      return null;
    }

    const holder = {};

    this.#holders.set(holder, Array.from(this.#holders.values()).includes(true));

    return () => this.#release(holder);
  }

  /**
   * Judges a key event that reached the shortcut manager. A blocked one is marked as stopped, so the
   * shortcuts of the global contexts skip it too, and its default action is prevented while the grid
   * listens to the keyboard.
   *
   * @param {KeyboardEvent} event The key event.
   * @returns {boolean} `true` when the event has to be dropped.
   */
  blocksKeyEvent(event: KeyboardEvent): boolean {
    if (!this.#guard.blocks(event)) {
      return false;
    }

    stopImmediatePropagation(event);

    if (this.#hot.isListening() && shouldPreventDefault(event)) {
      event.preventDefault();
    }

    return true;
  }

  /**
   * Tells whether the event was dropped by the hold.
   *
   * @param {Event} event The event to check.
   * @returns {boolean}
   */
  wasBlocked(event: Event): boolean {
    return this.#guard.wasBlocked(event);
  }

  /**
   * Removes the listeners and forgets the holders.
   */
  destroy(): void {
    this.#guard.destroy();
    this.#holders.clear();
    this.#indicatorTimer = null;
    this.#heldEditorField = null;
  }

  /**
   * Tells whether a user action is expected to block the browser for long enough to need the hold.
   *
   * @returns {boolean}
   */
  #isHeavyWorkExpected({ cellCount = 0, isHeavy = false }: UserActionOptions): boolean {
    const hot = this.#hot;

    if (this.isOnHold() || hot.isRenderSuspended() || hot.isExecutionSuspended()) {
      return false;
    }

    return isHeavy || cellCount >= HEAVY_WORK_CELL_COUNT ||
      hot.rowIndexMapper.getNumberOfIndexes() >= HEAVY_WORK_ROW_COUNT;
  }

  /**
   * Waits for the writes of a user action that are held back until their validators answer. A validator
   * runs in a microtask, and the write follows the last answer, so the action returns before the data
   * changes. The core reports the last answer before it writes the change, and the wait continues in a
   * microtask, which runs after that write. A write can start another one from its listeners, so the wait
   * asks again. A validator that answers after a request keeps the grid on hold until it answers.
   *
   * @returns {Promise|undefined} A promise when there is something to wait for.
   */
  #waitForValidation(): Promise<void> | undefined {
    const hot = this.#hot;

    if (hot.isDestroyed || !hot._hasPendingValidation()) {
      return undefined;
    }

    return new Promise<void>((resolve) => {
      hot._whenValidationSettled(resolve);
    }).then(() => this.#waitForValidation());
  }

  /**
   * Resolves after the browser painted a frame, or after a short time when it paints none.
   *
   * @returns {Promise<void>}
   */
  #waitForPaint(): Promise<void> {
    const hot = this.#hot;
    const rootWindow = hot.rootWindow;

    return new Promise((resolve) => {
      rootWindow.requestAnimationFrame(() => {
        rootWindow.requestAnimationFrame(() => resolve());
      });
      hot._registerTimeout(() => resolve(), PAINT_WAIT_LIMIT);
    });
  }

  /**
   * Returns the elements whose subtrees the guard watches: everything the grid renders.
   *
   * @returns {HTMLElement[]}
   */
  #getGuardedElements(): HTMLElement[] {
    const hot = this.#hot;

    return isRootInstance(hot) ? [hot.rootWrapperElement, hot.rootPortalElement] : [hot.rootElement];
  }

  /**
   * Moves the grid into the on-hold state.
   */
  #begin(): void {
    const hot = this.#hot;

    hot._getDragController().cancel('api');
    this.#holdEditorField();
    this.#guard.activate(this.#getGuardedElements());
    this.#getGuardedElements().forEach(element => addClass(element, ON_HOLD_CLASS));

    if (hot.getSettings().ariaTags) {
      hot.rootElement.setAttribute(...A11Y_BUSY());
    }
  }

  /**
   * Releases one holder, and moves the grid out of the on-hold state when it was the last one.
   *
   * @param {object} holder The holder to release.
   */
  #release(holder: object): void {
    if (!this.#holders.delete(holder)) {
      return;
    }

    const hot = this.#hot;

    if (hot.isDestroyed) {
      return;
    }

    if (!Array.from(this.#holders.values()).includes(true)) {
      this.#hideIndicator();
    }

    if (this.#holders.size > 0) {
      return;
    }

    this.#guard.release();
    this.#getGuardedElements().forEach(element => removeClass(element, ON_HOLD_CLASS));
    hot.rootElement.removeAttribute(A11Y_BUSY()[0]);
    this.#releaseEditorField();
    hot.runHooks('afterRelease');
  }

  /**
   * Shows the spinner now, or after the delay.
   *
   * @param {number} delay The time to wait in milliseconds.
   */
  #scheduleIndicator(delay: number): void {
    if (this.#isIndicatorShown) {
      return;
    }

    if (delay <= 0) {
      this.#showIndicator();

      return;
    }

    if (this.#indicatorTimer === null) {
      this.#indicatorTimer = this.#hot._registerTimeout(() => {
        this.#indicatorTimer = null;
        this.#showIndicator();
        this.#announceBusy();
      }, delay);
    }
  }

  /**
   * Shows the spinner in the corner header cell, when the grid has one.
   */
  #showIndicator(): void {
    const hot = this.#hot;

    this.#clearIndicatorTimer();
    this.#isIndicatorShown = true;

    if (!hasCornerCell(hot)) {
      return;
    }

    addClass(hot.rootElement, INDICATOR_CLASS);
    getCornerClone(hot)?.table.classList.add(CORNER_MARKER_CLASS);
  }

  /**
   * Hides the spinner and drops the timer that would show it.
   */
  #hideIndicator(): void {
    const hot = this.#hot;

    this.#clearIndicatorTimer();
    this.#isIndicatorShown = false;
    removeClass(hot.rootElement, INDICATOR_CLASS);
    getCornerClone(hot)?.table.classList.remove(CORNER_MARKER_CLASS);
  }

  /**
   * Drops the timer that would show the spinner.
   */
  #clearIndicatorTimer(): void {
    if (this.#indicatorTimer !== null) {
      this.#hot.rootWindow.clearTimeout(this.#indicatorTimer);
      this.#indicatorTimer = null;
    }
  }

  /**
   * Tells a screen reader that the grid is busy. Called only from the spinner timer, so only for a hold
   * that leaves the browser free to write the message.
   */
  #announceBusy(): void {
    const hot = this.#hot;

    if (hot.getSettings().ariaTags) {
      announce(String(hot.getTranslatedPhrase(LOADING_TITLE) ?? ''), 'polite');
    }
  }

  /**
   * Makes the field of an open editor read-only, so the editor stays open and keeps its text.
   */
  #holdEditorField(): void {
    const editor = this.#hot.getActiveEditor() as HeldEditor | undefined;
    const element = editor?.isOpened() ? editor.TEXTAREA : undefined;

    if (element) {
      this.#heldEditorField = { element, wasReadOnly: element.readOnly };
      element.readOnly = true;
    }
  }

  /**
   * Gives the editor field its state from before the hold.
   */
  #releaseEditorField(): void {
    if (this.#heldEditorField) {
      this.#heldEditorField.element.readOnly = this.#heldEditorField.wasReadOnly;
      this.#heldEditorField = null;
    }
  }
}
