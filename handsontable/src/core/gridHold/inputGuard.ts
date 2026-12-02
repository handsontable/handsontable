import { stopImmediatePropagation } from '../../helpers/dom/event';

/**
 * The events the guard stops on the elements it watches. Scrolling stays possible on purpose: `wheel`,
 * `scroll`, `touchmove` and the pointer moves are not on the list. `keyup` is not on it either: the shortcut
 * manager tracks the pressed keys with it, and a dropped `keyup` would leave a key recorded as held.
 */
export const GUARDED_EVENTS = [
  'mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu', 'pointerdown', 'pointerup',
  'touchstart', 'touchend', 'keydown', 'keypress', 'beforeinput', 'compositionstart',
  'copy', 'cut', 'paste', 'dragstart', 'drop',
] as const;

/**
 * The events that begin a physical press. The first one after a release of the guard ends the wait for it.
 */
const PRESS_EVENTS = new Set(['mousedown', 'pointerdown', 'touchstart', 'keydown']);

/**
 * The events that end a physical press. One that arrives before a press began after the release of the guard
 * belongs to a press made while the guard was active, so it is dropped.
 */
const PRESS_END_EVENTS = new Set(['mouseup', 'pointerup', 'touchend', 'click', 'dblclick', 'contextmenu']);

/**
 * The touch events. Their default action is never prevented, because that would block scrolling by touch.
 */
const TOUCH_EVENTS = new Set(['touchstart', 'touchend']);

/**
 * The keyboard events.
 */
const KEY_EVENTS = new Set(['keydown', 'keypress']);

/**
 * Tells whether the default action of a blocked event has to be prevented too. Touch events never are, so a
 * touch scroll keeps working. `Tab` keeps its default so the focus can leave the grid, and a key pressed with
 * `Ctrl`, `Meta` or `Alt` keeps it so the browser's own shortcuts (reload, close the tab) keep working.
 *
 * @param {Event} event The blocked event.
 * @returns {boolean}
 */
export function shouldPreventDefault(event: Event): boolean {
  if (!event.cancelable || TOUCH_EVENTS.has(event.type)) {
    return false;
  }

  if (KEY_EVENTS.has(event.type)) {
    const { key, ctrlKey, metaKey, altKey } = event as KeyboardEvent;

    return key !== 'Tab' && !ctrlKey && !metaKey && !altKey;
  }

  return true;
}

/**
 * Decides which input events are dropped while the grid is on hold, and right after it.
 *
 * Three rules, in this order:
 * - While the guard is active every event is blocked.
 * - An event created before the guard was released is blocked. The browser queues the input made while
 * the main thread is busy and delivers it afterwards, with the time it was made at as its `timeStamp`.
 * - After a release, a trusted event that ends a press is blocked until a new press begins, because that
 * press began while the guard was active.
 */
export class InputGuard {
  /**
   * Whether the guard blocks every event.
   */
  #active = false;
  /**
   * The moment of the last release. Events created at or before it are blocked.
   */
  #cutOff = -Infinity;
  /**
   * Whether no press began yet after the last release.
   */
  #awaitsPress = false;
  /**
   * The events already judged as blocked.
   */
  #blockedEvents = new WeakSet<Event>();
  /**
   * The elements the capture listeners are bound to.
   */
  #targets: EventTarget[] = [];
  /**
   * Returns the current time on the clock the events are stamped with.
   */
  #now: () => number;

  /**
   * @param {Function} now Returns the current time on the clock the events are stamped with.
   */
  constructor(now: () => number) {
    this.#now = now;
  }

  /**
   * Starts blocking every event and binds the capture listeners to the targets on the first call.
   *
   * @param {EventTarget[]} targets The elements whose subtrees are guarded.
   */
  activate(targets: EventTarget[]): void {
    this.#active = true;

    if (this.#targets.length > 0) {
      return;
    }

    this.#targets = targets;
    targets.forEach((target) => {
      GUARDED_EVENTS.forEach((eventName) => {
        target.addEventListener(eventName, this.#onGuardedEvent, {
          capture: true,
          passive: TOUCH_EVENTS.has(eventName),
        });
      });
    });
  }

  /**
   * Stops blocking every event. Input created up to this moment stays blocked.
   */
  release(): void {
    this.#active = false;
    this.#cutOff = this.#now();
    this.#awaitsPress = true;
  }

  /**
   * Tells whether the event has to be dropped.
   *
   * @param {Event} event The event to judge.
   * @returns {boolean}
   */
  blocks(event: Event): boolean {
    if (this.#blockedEvents.has(event)) {
      return true;
    }

    const isBlocked = this.#judge(event);

    if (isBlocked) {
      this.#blockedEvents.add(event);
    }

    return isBlocked;
  }

  /**
   * Tells whether the event was judged as blocked before.
   *
   * @param {Event} event The event to check.
   * @returns {boolean}
   */
  wasBlocked(event: Event): boolean {
    return this.#blockedEvents.has(event);
  }

  /**
   * Removes the capture listeners.
   */
  destroy(): void {
    this.#targets.forEach((target) => {
      GUARDED_EVENTS.forEach((eventName) => {
        target.removeEventListener(eventName, this.#onGuardedEvent, { capture: true });
      });
    });
    this.#targets = [];
    this.#active = false;
  }

  /**
   * Applies the three rules to an event that was not judged before.
   *
   * @param {Event} event The event to judge.
   * @returns {boolean}
   */
  #judge(event: Event): boolean {
    if (this.#active || event.timeStamp <= this.#cutOff) {
      return true;
    }

    if (!this.#awaitsPress || !event.isTrusted) {
      return false;
    }

    if (PRESS_EVENTS.has(event.type)) {
      this.#awaitsPress = false;

      return false;
    }

    return PRESS_END_EVENTS.has(event.type);
  }

  /**
   * Stops a blocked event before any listener of the grid sees it.
   *
   * @param {Event} event The event that reached a guarded element.
   */
  #onGuardedEvent = (event: Event) => {
    if (!this.blocks(event)) {
      return;
    }

    stopImmediatePropagation(event);
    event.stopImmediatePropagation();

    if (shouldPreventDefault(event)) {
      event.preventDefault();
    }
  };
}
