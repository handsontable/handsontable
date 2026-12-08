import { debounce } from '../../helpers/function';
import { mixin } from '../../helpers/object';
import localHooks from '../../mixins/localHooks';
import { POPUP_HOVER_HIDE_DELAY, POPUP_HOVER_SHOW_DELAY } from '../../utils/ui/popup/hoverPopup';

const DEFAULT_DISPLAY_DELAY = POPUP_HOVER_SHOW_DELAY;
const DEFAULT_HIDE_DELAY = POPUP_HOVER_HIDE_DELAY;

/**
 * Display switch for the Comments plugin. Manages the time of delayed displaying / hiding comments.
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
   * Show comment after predefined delay. It keeps reference to immutable `debounce` function.
   *
   * @type {Function}
   */
  showDebounced: (((...args: unknown[]) => unknown) & { cancel: () => void }) | null = null;
  /**
   * Reference to timer, run by `setTimeout`, which is hiding comment.
   *
   * @type {number}
   */
  hidingTimer: ReturnType<typeof setTimeout> | null = null;
  /**
   * The range a show is waiting on, or `null` when none is pending. The debounced function keeps
   * its timer in its own closure, so this is the only thing that survives a rebuild and lets a
   * pending show be carried over to the replacement.
   *
   * @type {object|null}
   */
  #pendingShowRange: object | null = null;
  /**
   * The delay the current debounced function was built with, so a rebuild can be skipped when it
   * would produce the same function.
   *
   * @type {number|null}
   */
  #displayDelay: number | null = null;

  /**
   * Initializes the display switch and configures the debounced show delay.
   */
  constructor(displayDelay: number) {
    this.updateDelay(displayDelay);
  }

  /**
   * Responsible for hiding comment after proper delay.
   */
  hide() {
    this.wasLastActionShow = false;
    // A hide overrules the pending show, so it must not survive as something a later rebuild can
    // re-arm. The armed timer itself is deliberately left alone - the flag is what gates it, and
    // `cancelHiding()` reviving it is long-standing behavior - but a re-armed copy would outlive
    // that flag and replace whatever comment was opened next.
    this.#pendingShowRange = null;

    this.hidingTimer = setTimeout(() => {
      if (this.wasLastActionShow === false) {
        this.runLocalHooks('hide');
      }
    }, DEFAULT_HIDE_DELAY);
  }

  /**
   * Responsible for showing comment after proper delay.
   *
   * @param {object} range Coordinates of selected cell.
   */
  show(range: object) {
    this.wasLastActionShow = true;
    this.#pendingShowRange = range;
    this.showDebounced?.(range);
  }

  /**
   * Cancel hiding comment.
   */
  cancelHiding() {
    this.wasLastActionShow = true;

    clearTimeout(this.hidingTimer ?? undefined);
    this.hidingTimer = null;
  }

  /**
   * Keeps the comment that is on screen on screen: cancels a pending hide, and drops a pending
   * show as well.
   *
   * Dropping the show is what separates this from `cancelHiding()`, and it is required rather than
   * tidy. `cancelHiding()` also sets `wasLastActionShow` back to `true`, which is the only thing
   * suppressing a show that a `hide()` had already overruled - so canceling a hide on its own
   * revives that show, and the comment on screen is replaced by another cell's a moment later.
   * The caller here is reacting to the pointer resting ON the editor, where the comment already
   * displayed is the one that belongs there.
   */
  keepVisible() {
    this.showDebounced?.cancel();
    this.#pendingShowRange = null;
    this.cancelHiding();
  }

  /**
   * Returns the cell a delayed show waits to open (`row`, `col`), or `null` when no show is pending.
   *
   * @returns {object|null}
   */
  getPendingShowCell(): { row: number; col: number } | null {
    const range = this.#pendingShowRange as { from?: { row: number; col: number } } | null;

    return range?.from ? { row: range.from.row, col: range.from.col } : null;
  }

  /**
   * Drops the delayed show only, and the range it waits on. A pending hide and the last-action flag
   * stay as they are, so a comment on screen still hides when its hide was already armed.
   */
  cancelShow() {
    this.showDebounced?.cancel();
    this.#pendingShowRange = null;
  }

  /**
   * Drops every pending action: the delayed show, the delayed hide, and the show a rebuild would carry
   * over. The plugin calls it when it is turned off, because a show armed by a hover before that ran
   * later and opened the editor over a grid with the plugin off, where nothing could close it. The
   * last-action flag goes back to its initial `true`, which also silences an older hide timer that
   * `hide()` left running beside the one it tracks.
   */
  cancel() {
    this.showDebounced?.cancel();
    this.#pendingShowRange = null;
    this.wasLastActionShow = true;

    clearTimeout(this.hidingTimer ?? undefined);
    this.hidingTimer = null;
  }

  /**
   * Update the switch settings.
   *
   * @param {number} displayDelay Delay of showing the comments (in milliseconds).
   */
  updateDelay(displayDelay = DEFAULT_DISPLAY_DELAY) {
    // Nothing to rebuild when the delay is the same, and this is the common call by a distance:
    // `updatePlugin()` reaches here on every `updateSettings()`, and the wrappers re-send unchanged
    // keys on ordinary commits. Returning leaves a pending show on its original schedule, so an
    // unrelated settings update cannot disturb the hover the user already started.
    if (this.showDebounced && this.#displayDelay === displayDelay) {
      return;
    }

    // A rebuild has to both cancel and carry over. The replaced function keeps its timer in its own
    // closure, and that timer closes over this instance, so leaving it running would show a comment
    // with nothing holding a reference to stop it - `keepVisible()` can only reach the CURRENT
    // function, so one orphan defeats it. Canceling alone is not enough either: it would drop a
    // hover the user already started, and the comment would never appear until the pointer moved.
    const pendingRange = this.#pendingShowRange;

    this.showDebounced?.cancel();
    this.#displayDelay = displayDelay;

    this.showDebounced = debounce((range) => {
      this.#pendingShowRange = null;

      if (this.wasLastActionShow) {
        const r = range as { from: { row: number; col: number } };

        this.runLocalHooks('show', r.from.row, r.from.col);
      }
    }, displayDelay);

    if (pendingRange) {
      this.showDebounced(pendingRange);
    }
  }

  /**
   * Destroy the switcher.
   */
  destroy() {
    this.cancel();
    this.clearLocalHooks();
  }
}

mixin(DisplaySwitch, localHooks);

export default DisplaySwitch;
