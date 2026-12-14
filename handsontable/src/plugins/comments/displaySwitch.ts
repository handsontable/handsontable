import { mixin } from '../../helpers/object';
import localHooks from '../../mixins/localHooks';
import {
  cancelCellPopupHover,
  isCellPopupHoverPending,
  scheduleCellPopupHover,
} from '../../utils/ui/popup/cellPopupHover';
import { CELL_POPUP_RANK } from '../../utils/ui/popup/cellPopupStack';

const DEFAULT_DISPLAY_DELAY = 250;

/**
 * Display switch for the Comments plugin. Manages the time of delayed displaying / hiding comments.
 *
 * The timers are not its own: the comment is one member of its cell's popup stack, and the stack's hover clock
 * (`utils/ui/popup/cellPopupHover.ts`) runs one timer per step for every popup of the cell. The comment's
 * `displayDelay` is the pace of the open step, so a cell with a comment and an error popup opens both after
 * `displayDelay`, in one task. The close step keeps the clock's default delay.
 *
 * @private
 * @class DisplaySwitch
 */
class DisplaySwitch {
  /**
   * Flag to determine if comment can be showed or hidden. State `true` mean that last performed action
   * was an attempt to show comment element. State `false` mean that it was attempt to hide comment element.
   *
   * @type {boolean}
   */
  wasLastActionShow = true;
  /**
   * Registers a local hook listener scoped to this instance. Provided by the `localHooks` mixin.
   */
  declare addLocalHook: (key: string, callback: Function) => void;
  /**
   * Executes all local hook listeners registered under the given name. Provided by the `localHooks` mixin.
   */
  declare runLocalHooks: Function;
  /**
   * Removes all local hook listeners. Provided by the `localHooks` mixin.
   */
  declare clearLocalHooks: Function;
  /**
   * The owner of the hover clock: the grid instance, whose other cell popups share the comment's timers.
   *
   * @type {object}
   */
  #owner: object;
  /**
   * The range a show is waiting on, or `null` when none is pending.
   *
   * @type {object|null}
   */
  #pendingShowRange: object | null = null;
  /**
   * The delay a hover waits before the comment opens (the `displayDelay` option), or `null` before the first
   * `updateDelay()`.
   *
   * @type {number|null}
   */
  #displayDelay: number | null = null;

  /**
   * Initializes the display switch.
   *
   * @param {number} displayDelay Delay of showing the comments (in milliseconds).
   * @param {object} [owner] The grid instance. Without one the switch keeps a clock of its own.
   */
  constructor(displayDelay: number, owner?: object) {
    this.#owner = owner ?? this;
    this.updateDelay(displayDelay);
  }

  /**
   * Responsible for hiding comment after proper delay.
   */
  hide() {
    this.wasLastActionShow = false;
    this.#pendingShowRange = null;

    scheduleCellPopupHover(this.#owner, 'close', CELL_POPUP_RANK.comment, null, () => {
      if (this.wasLastActionShow === false) {
        this.runLocalHooks('hide');
      }
    });
  }

  /**
   * Responsible for showing comment after proper delay.
   *
   * @param {object} range Coordinates of selected cell.
   */
  show(range: object) {
    this.wasLastActionShow = true;
    this.#pendingShowRange = range;
    this.#scheduleShow(range);
  }

  /**
   * Cancel hiding comment.
   */
  cancelHiding() {
    this.wasLastActionShow = true;

    cancelCellPopupHover(this.#owner, 'close', CELL_POPUP_RANK.comment);
  }

  /**
   * Keeps the comment as it is: cancels a pending show and a pending hide. Used while the pointer is over the
   * editor, so neither a show for a cell the pointer only passed over nor a hide armed on the way in can change
   * the editor.
   */
  keepVisible() {
    this.cancelShow();
    this.cancelHiding();
  }

  /**
   * Gets the cell a pending show waits on.
   *
   * @returns {{row: number, col: number}|null}
   */
  getPendingShowCell(): { row: number; col: number } | null {
    const range = this.#pendingShowRange as { from?: { row: number; col: number } } | null;

    return range?.from ? { row: range.from.row, col: range.from.col } : null;
  }

  /**
   * Cancels a pending show, and leaves a pending hide as it is.
   */
  cancelShow() {
    cancelCellPopupHover(this.#owner, 'open', CELL_POPUP_RANK.comment);
    this.#pendingShowRange = null;
  }

  /**
   * Cancels a pending show and a pending hide, and resets the flag.
   */
  cancel() {
    this.cancelShow();
    this.cancelHiding();
  }

  /**
   * Updates the delay a hover waits before the comment opens. A pending show waits the new delay; one a hide
   * already overruled is dropped, so a later `cancelHiding()` cannot bring it back.
   *
   * @param {number} [displayDelay=250] Delay of showing the comments (in milliseconds).
   */
  updateDelay(displayDelay = DEFAULT_DISPLAY_DELAY) {
    if (this.#displayDelay === displayDelay) {
      return;
    }

    this.#displayDelay = displayDelay;

    if (this.#pendingShowRange) {
      this.#scheduleShow(this.#pendingShowRange);
    } else if (isCellPopupHoverPending(this.#owner, 'open', CELL_POPUP_RANK.comment)) {
      cancelCellPopupHover(this.#owner, 'open', CELL_POPUP_RANK.comment);
    }
  }

  /**
   * Destroys the switch: cancels what is pending and clears the local hooks.
   */
  destroy() {
    this.cancel();
    this.clearLocalHooks();
  }

  /**
   * Joins the comment to the open step of its cell's popups, at the comment's own pace.
   *
   * @param {object} range Coordinates of the cell.
   */
  #scheduleShow(range: object) {
    const { from } = range as { from: { row: number; col: number } };
    const { row, col } = from;

    scheduleCellPopupHover(this.#owner, 'open', CELL_POPUP_RANK.comment, { row, col }, () => {
      this.#pendingShowRange = null;

      if (this.wasLastActionShow) {
        this.runLocalHooks('show', row, col);
      }
    }, this.#displayDelay ?? DEFAULT_DISPLAY_DELAY);
  }
}

mixin(DisplaySwitch, localHooks);

export default DisplaySwitch;
