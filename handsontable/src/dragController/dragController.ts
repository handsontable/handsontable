import EventManager from '../eventManager';
import { getComposedEventTargetEl } from '../helpers/dom/element';
import type { HotInstance } from '../core/types';
import { Session, getInputKind, isPrimaryPress } from './session';
import { swallowNextClick } from './triggers';
import type { CancelReason, DragEvent, DragInputKind, DragOptions, DragSession } from './types';

/**
 * The parts of the grid the controller reads.
 */
export type DragControllerHost = Pick<
  HotInstance, 'rootDocument' | 'rootWindow' | 'rootElement' | 'rootWrapperElement' | 'rootPortalElement' | 'getPlugin'
>;

/**
 * The cancel reasons after which the button can still be down, so the click of its release must not
 * reach the page. After the others the pointer is gone (`pointercancel`, `lostcapture`), a new press
 * already started (`replaced`), or the grid is going away (`destroy`).
 */
const SWALLOW_CLICK_REASONS: ReadonlySet<CancelReason> = new Set(['escape', 'blur', 'api', 'dataReplace']);

/**
 * The cancel reasons after which the button can still be down, so the rest of that press must do nothing until
 * its release: no range growth under the pointer and no new drag. `contextmenu` is one, unlike for the swallowed
 * click: the left button can still be held under the right one. After the others the pointer is gone
 * (`pointercancel`, `lostcapture`), a new press owns the pointer (`replaced`), or the grid is going away
 * (`destroy`).
 */
const HOLD_CANCEL_REASONS: ReadonlySet<CancelReason> =
  new Set(['escape', 'blur', 'api', 'contextmenu', 'dataReplace']);

/**
 * The events that start a physical press. A primary one ends the hold of a cancelled press.
 */
const PRESS_EVENTS = ['mousedown', 'pointerdown', 'touchstart'];

/**
 * The move and release events the controller listens for on the grid's `documentElement`, with the input
 * kind each belongs to.
 */
const TRACKED_EVENTS: ReadonlyArray<{ name: string; kind: DragInputKind; isRelease: boolean }> = [
  { name: 'mousemove', kind: 'mouse', isRelease: false },
  { name: 'mouseup', kind: 'mouse', isRelease: true },
  { name: 'pointermove', kind: 'pointer', isRelease: false },
  { name: 'pointerup', kind: 'pointer', isRelease: true },
  { name: 'touchmove', kind: 'touch', isRelease: false },
  { name: 'touchend', kind: 'touch', isRelease: true },
];

/**
 * Owns the press, move and release cycle of every pointer drag in one grid, and its one cancel path.
 * Only one drag runs at a time.
 */
export class DragController {
  /**
   * The grid the controller belongs to.
   */
  #hot: DragControllerHost;
  /**
   * The event manager every listener of the controller belongs to.
   */
  #eventManager: EventManager;
  /**
   * The running session, or `null`.
   */
  #session: Session | null = null;
  /**
   * Ends the wait for the click after a cancelled drag, or `null` when nothing waits.
   */
  #stopClickSwallow: (() => void) | null = null;
  /**
   * The session whose press was cancelled while its button can still be down, until the release of that input
   * or the next primary press. `null` when no press is held as cancelled.
   */
  #cancelledPress: Session | null = null;
  /**
   * The running session at the moment a newer primary press arrived. A cancel of it then belongs to the new
   * press (a plugin ends a leftover session from its `mousedown`), so it holds nothing.
   */
  #supersededSession: Session | null = null;
  /**
   * `true` once `destroy()` ran.
   */
  #isDestroyed = false;

  /**
   * @param {object} hot The grid the controller belongs to.
   */
  constructor(hot: DragControllerHost) {
    this.#hot = hot;
    this.#eventManager = new EventManager(this);
    this.#listenTrackedEvents();
    this.#listenPressEvents();
  }

  /**
   * Starts a session for a press. A press of another button than the primary one, or of a pointer that is not
   * the primary one, starts nothing and leaves a running session alone. A primary press while another session
   * runs cancels that session with the `replaced` reason first. When the owner of that session presses again from
   * its `onCancel`, the session it pressed runs and this press starts none.
   *
   * @param {Event} event The `mousedown`, `pointerdown` or `touchstart` event.
   * @param {DragOptions} options The owner and the callbacks of the drag.
   * @returns {DragSession|null} The session, or `null` when the press starts none.
   */
  press(event: DragEvent, options: DragOptions): DragSession | null {
    const kind = getInputKind(event);

    if (this.#isDestroyed || kind === null || !isPrimaryPress(event, kind)) {
      return null;
    }

    this.cancel('replaced');

    if (this.#session !== null) {
      return null;
    }

    this.#dropClickSwallow();
    this.#cancelledPress = null;

    const session = new Session({
      rootDocument: this.#hot.rootDocument,
      rootWindow: this.#hot.rootWindow,
      eventManager: this.#eventManager,
      onSettle: this.#onSettle,
    }, event, kind, options);

    this.#session = session;
    session.listen();

    return session;
  }

  /**
   * Cancels the running session.
   *
   * @param {string} [reason='api'] Why the drag ends.
   * @returns {boolean} `true` when a session was cancelled.
   */
  cancel(reason: CancelReason = 'api'): boolean {
    return this.#session?.cancel(reason) ?? false;
  }

  /**
   * Cancels the running session when it belongs to the given owner.
   *
   * @param {object} owner The owner.
   * @param {string} [reason='api'] Why the drag ends.
   */
  cancelOwner(owner: object, reason: CancelReason = 'api'): void {
    if (this.#session?.owner === owner) {
      this.#session.cancel(reason);
    }
  }

  /**
   * Tells whether a session runs past its threshold.
   *
   * @param {object} [owner] When given, only a session of this owner counts.
   * @returns {boolean}
   */
  isDragging(owner?: object): boolean {
    return this.#isOwnedBy(owner) && this.#session?.started === true;
  }

  /**
   * Tells whether a session runs, before or after its threshold.
   *
   * @param {object} [owner] When given, only a session of this owner counts.
   * @returns {boolean}
   */
  isPressed(owner?: object): boolean {
    return this.#isOwnedBy(owner);
  }

  /**
   * Tells whether the current physical press had its drag cancelled while its button can still be down
   * (`escape`, `blur`, `api`, `contextmenu` or `dataReplace`). It stays `true` until the release of that
   * input or the next primary press. While it is `true`, the rest of the press must do nothing: `TableView`
   * grows no range under the pointer, and no drag starts.
   *
   * @returns {boolean}
   */
  isPressCancelled(): boolean {
    return this.#cancelledPress !== null;
  }

  /**
   * Cancels the running session with the `destroy` reason and removes every listener of the controller.
   */
  destroy(): void {
    this.cancel('destroy');
    this.#isDestroyed = true;
    this.#stopClickSwallow = null;
    this.#cancelledPress = null;
    this.#supersededSession = null;
    this.#eventManager.destroy();
  }

  /**
   * Adds the move and release listeners of every input kind on the grid's `documentElement`, once. Core
   * creates the controller before the plugins are enabled and before `TableView` exists, so these listeners
   * run before every move and release listener a plugin or `TableView` adds there later. They do nothing
   * while no session tracks the moves of their input kind.
   */
  #listenTrackedEvents(): void {
    const root = this.#hot.rootDocument.documentElement;

    TRACKED_EVENTS.forEach(({ name, kind, isRelease }) => {
      this.#eventManager.addEventListener<DragEvent>(root, name, (event) => {
        const cancelledPress = this.#cancelledPress;

        if (isRelease && cancelledPress?.kind === kind && cancelledPress.isOwnRelease(event)) {
          this.#cancelledPress = null;
        }

        const session = this.#session;

        if (session === null || !session.tracksMoves || session.kind !== kind) {
          return;
        }

        if (isRelease) {
          session.handleTrackedRelease(event);
        } else {
          session.handleTrackedMove(event);
        }
      });
    });
  }

  /**
   * Adds a capture listener for every press event on the grid's document, once. A primary press ends the hold
   * of a cancelled press before any listener of the grid sees it, and marks the running session of its input
   * kind as superseded by it. Only the same kind counts: one physical press fires `pointerdown` and then
   * `mousedown`, and the `mousedown` of a press that started a pointer session is not a newer press.
   */
  #listenPressEvents(): void {
    PRESS_EVENTS.forEach((name) => {
      this.#eventManager.addEventListener<DragEvent>(this.#hot.rootDocument, name, (event) => {
        const kind = getInputKind(event);

        if (kind === null || !isPrimaryPress(event, kind)) {
          return;
        }

        this.#cancelledPress = null;

        if (this.#session?.kind === kind) {
          this.#supersededSession = this.#session;
        }
      }, true);
    });
  }

  /**
   * Tells whether a session runs and belongs to the owner, when one is given.
   *
   * @param {object} [owner] The owner.
   * @returns {boolean}
   */
  #isOwnedBy(owner?: object): boolean {
    const session = this.#session;

    return session !== null && (owner === undefined || session.owner === owner);
  }

  /**
   * Ends the wait for the click after a cancelled drag.
   */
  #dropClickSwallow(): void {
    this.#stopClickSwallow?.();
    this.#stopClickSwallow = null;
  }

  /**
   * Tells whether a `focusin` lands outside the grid: outside its root wrapper, its root element and its portal.
   * The grid moves the focus itself after a cancel (the sheets bar focuses a tab once a data load re-renders
   * the strip), and that focus must not end the wait for the click of the held button.
   *
   * @param {FocusEvent} event The `focusin` event.
   * @returns {boolean}
   */
  #isFocusOutsideGrid = (event: FocusEvent): boolean => {
    const target = getComposedEventTargetEl(event);
    const { rootWrapperElement, rootElement, rootPortalElement } = this.#hot;

    return target === null ||
      ![rootWrapperElement, rootElement, rootPortalElement].some(element => element?.contains(target));
  };

  /**
   * Stops the auto-scroll of the DragToScroll plugin, which a drag may have started.
   */
  #stopDragToScroll(): void {
    const dragToScroll = this.#hot.getPlugin('dragToScroll');

    if (dragToScroll?.enabled && dragToScroll.isListening()) {
      dragToScroll.unlisten();
    }
  }

  /**
   * Forgets a session that settled, and after a cancel stops the auto-scroll and, when the button can still
   * be down, swallows the click of its release. A `replaced` cancel leaves the auto-scroll alone: the press
   * that replaced the session may have just armed it. A session a newer primary press superseded swallows
   * nothing: the click that follows belongs to that press. A `focusin` ends the wait only when it lands outside
   * the grid, and never after a `blur` cancel, whose wait the focus coming back to the window would end.
   *
   * @param {Session} session The session.
   * @param {string|null} cancelReason The reason of a cancel, or `null` for a release.
   * @param {boolean} wasDragging Whether the session had passed its threshold.
   */
  #onSettle = (session: Session, cancelReason: CancelReason | null, wasDragging: boolean): void => {
    const isSuperseded = this.#supersededSession === session;

    if (this.#session === session) {
      this.#session = null;
    }

    if (isSuperseded) {
      this.#supersededSession = null;
    }

    if (cancelReason === null) {
      return;
    }

    if (HOLD_CANCEL_REASONS.has(cancelReason) && !isSuperseded) {
      this.#cancelledPress = session;
    }

    if (cancelReason !== 'replaced') {
      this.#stopDragToScroll();
    }

    if (wasDragging && SWALLOW_CLICK_REASONS.has(cancelReason) && !isSuperseded) {
      this.#dropClickSwallow();
      this.#stopClickSwallow = swallowNextClick(
        this.#eventManager,
        this.#hot.rootDocument,
        this.#hot.rootWindow,
        cancelReason === 'blur' ? null : this.#isFocusOutsideGrid,
      );
    }
  };
}

/**
 * Creates the drag controller of a grid.
 *
 * @param {object} hot The grid.
 * @returns {DragController}
 */
export function createDragController(hot: DragControllerHost): DragController {
  return new DragController(hot);
}
