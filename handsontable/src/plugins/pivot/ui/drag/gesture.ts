import type EventManager from '../../../../eventManager';
import type { HotInstance } from '../../../../core/types';
import type { DragEvent } from '../../../../dragController';

/**
 * What the drag helpers need from the plugin: the source grid and the plugin's event manager. A
 * `PivotUiContext` is one.
 */
export interface DragEnvironment {
  /**
   * The source grid. Its drag controller runs the gesture; its window, document, portal and timers serve
   * the visuals.
   */
  readonly hot: HotInstance;
  /**
   * The plugin's event manager. Every listener the helpers add themselves goes through it.
   */
  readonly eventManager: EventManager;
}

/**
 * What the host of a drag does with the gesture. Gesture only: no visuals.
 */
export interface PointerDragHandlers<T> {
  /**
   * Returns the drag subject for a `pointerdown` on `target`, or `null` (no drag, the click goes through).
   * It runs before the press reaches the drag controller, for a primary button press only.
   *
   * @param {Element} target The element the press landed on.
   * @param {PointerEvent} event The `pointerdown` event.
   * @returns {*} The subject, or `null`.
   */
  start(target: Element, event: PointerEvent): T | null;
  /**
   * Runs for the first move past the threshold. That move is also handed to `move` on the next animation
   * frame, unless a later one replaces it.
   *
   * @param {*} subject The drag subject.
   * @param {PointerEvent} event The move that passed the threshold.
   */
  begin(subject: T, event: PointerEvent): void;
  /**
   * Runs for every later move, at most once per animation frame (the latest event wins). A release
   * handles a move still pending before `drop`.
   *
   * @param {*} subject The drag subject.
   * @param {PointerEvent} event The move event.
   */
  move(subject: T, event: PointerEvent): void;
  /**
   * Runs for a release after `begin`. `dragging` is already `false` here, so a re-render it causes does
   * not cancel.
   *
   * @param {*} subject The drag subject.
   * @param {PointerEvent} event The release event.
   */
  drop(subject: T, event: PointerEvent): void;
  /**
   * Runs when the drag ends without a release: Escape, `pointercancel`, a window blur, a lost pointer
   * capture, the context menu of a mouse, a data load, another press in the grid, the grid's destroy,
   * or `cancel()`. Called only after `begin`; before it, these just end the press. It can run while the
   * grid has no data (a data load), so it must not read rows.
   *
   * @param {*} subject The drag subject.
   */
  cancel(subject: T): void;
}

/**
 * A pointer drag gesture bound to a root element.
 */
export interface PointerDrag {
  /**
   * `true` between `begin` and the drop or the cancel.
   */
  readonly dragging: boolean;
  /**
   * Ends the gesture in progress, calling the handlers' `cancel` when it had begun.
   */
  cancel(): void;
  /**
   * Cancels any gesture and removes every listener.
   */
  destroy(): void;
}

/**
 * Options of `createPointerDrag`.
 */
export interface PointerDragOptions {
  /**
   * Pointer travel in pixels before a press becomes a drag. Default 4.
   */
  threshold?: number;
}

const DEFAULT_THRESHOLD = 4;

/**
 * One press, from the `pointerdown` to its drop, click or cancel.
 */
interface Press<T> {
  /**
   * What the host drags.
   */
  subject: T;
  /**
   * The pointer that pressed.
   */
  pointerId: number;
  /**
   * `true` once the pointer passed the threshold.
   */
  begun: boolean;
}

/**
 * The pointer drag of one root element. The grid's shared drag controller owns the press, the threshold,
 * the pointer capture, the tracking of moves and the release, and every cancel trigger. This class adds
 * what the pivot hosts need on top: the subject lookup, one move per animation frame, the pending move
 * flushed before the drop, and the swallowed click after a drop.
 */
class PointerDragGesture<T> implements PointerDrag {
  /**
   * The source grid.
   */
  readonly #hot: HotInstance;
  /**
   * The plugin's event manager.
   */
  readonly #eventManager: EventManager;
  /**
   * The host's callbacks.
   */
  readonly #handlers: PointerDragHandlers<T>;
  /**
   * Pointer travel in pixels before a press becomes a drag.
   */
  readonly #threshold: number;
  /**
   * Removes the `pointerdown` listener of the root element.
   */
  readonly #removePressListener: () => void;
  /**
   * The press in progress, or `null`.
   */
  #press: Press<T> | null = null;
  /**
   * The latest move not handed to the host yet, or `null`.
   */
  #pendingMove: PointerEvent | null = null;
  /**
   * The animation frame that hands the pending move over, or `null`.
   */
  #frame: number | null = null;
  /**
   * Removes the click listener that swallows the click after a drop, or `null` when none waits.
   */
  #removeClickGuard: (() => void) | null = null;

  /**
   * @param {DragEnvironment} env The grid and the plugin's event manager.
   * @param {HTMLElement} root The element whose presses start drags.
   * @param {PointerDragHandlers} handlers The host's callbacks.
   * @param {PointerDragOptions} options The options.
   */
  constructor(env: DragEnvironment, root: HTMLElement, handlers: PointerDragHandlers<T>, options: PointerDragOptions) {
    this.#hot = env.hot;
    this.#eventManager = env.eventManager;
    this.#handlers = handlers;
    this.#threshold = options.threshold ?? DEFAULT_THRESHOLD;
    this.#removePressListener = this.#eventManager.addEventListener<PointerEvent>(root, 'pointerdown', this.#onDown);
  }

  /**
   * `true` between `begin` and the drop or the cancel.
   *
   * @returns {boolean}
   */
  get dragging(): boolean {
    return this.#press?.begun === true;
  }

  /**
   * Ends the gesture in progress, calling the handlers' `cancel` when it had begun.
   */
  cancel(): void {
    if (this.#press) {
      this.#hot._getDragController().cancelOwner(this);
    }
  }

  /**
   * Cancels any gesture and removes every listener.
   */
  destroy(): void {
    this.cancel();
    this.#stopSwallowingClick();
    this.#removePressListener();
  }

  /**
   * Starts a press when the host has a subject for it. A press of another pointer while one is tracked
   * does nothing; the same pointer pressing again means its release was missed, so the gesture starts
   * over.
   *
   * @param {PointerEvent} event The `pointerdown` event.
   */
  #onDown = (event: PointerEvent): void => {
    const target = event.target as Element | null;
    const pointerId = event.pointerId;

    if (this.#press) {
      if (pointerId !== this.#press.pointerId) {
        return;
      }

      this.cancel();
    }

    this.#stopSwallowingClick();

    // The controller refuses a non-primary press too; the check here keeps `start` from running for one.
    if (event.button !== 0 || !target) {
      return;
    }

    const subject = this.#handlers.start(target, event);

    if (subject === null) {
      return;
    }

    const session = this.#hot._getDragController().press(event, {
      owner: this,
      threshold: this.#threshold,
      capture: true,
      escapeCancelsPress: true,
      stopEscapePropagation: true,
      onStart: this.#onStart,
      onMove: this.#onMove,
      onRelease: this.#onRelease,
      onClick: this.#onClick,
      onCancel: this.#onCancel,
    });

    if (session !== null) {
      this.#press = { subject, pointerId, begun: false };
    }
  };

  /**
   * The first move past the threshold: the drag begins.
   *
   * @param {Event} event The move event.
   */
  #onStart = (event: DragEvent): void => {
    const press = this.#press;

    if (press) {
      press.begun = true;
      this.#handlers.begin(press.subject, event as PointerEvent);
    }
  };

  /**
   * A move of the drag: kept for the next animation frame.
   *
   * @param {Event} event The move event.
   */
  #onMove = (event: DragEvent): void => {
    if (!this.#press?.begun) {
      return;
    }

    event.preventDefault();
    this.#pendingMove = event as PointerEvent;

    if (this.#frame === null) {
      this.#frame = this.#hot.rootWindow.requestAnimationFrame(this.#flush);
    }
  };

  /**
   * Hands the pending move to the host.
   */
  #flush = (): void => {
    const event = this.#pendingMove;

    this.#frame = null;
    this.#pendingMove = null;

    if (event && this.#press?.begun) {
      this.#handlers.move(this.#press.subject, event);
    }
  };

  /**
   * The release of a drag: a move not handled yet still decides the drop, then the drop runs with
   * `dragging` already `false`.
   *
   * @param {Event} event The release event.
   */
  #onRelease = (event: DragEvent): void => {
    const press = this.#press;

    if (!press) {
      return;
    }

    const last = this.#pendingMove;

    if (last) {
      this.#cancelFrame();
      this.#handlers.move(press.subject, last);
    }

    this.#clear();
    this.#swallowNextClick();
    this.#handlers.drop(press.subject, event as PointerEvent);
  };

  /**
   * The release of a press that never became a drag: it stays a click.
   */
  #onClick = (): void => {
    this.#clear();
  };

  /**
   * The drag controller cancelled the press. The host hears of it only when the drag had begun.
   */
  #onCancel = (): void => {
    const press = this.#clear();

    if (press?.begun) {
      this.#handlers.cancel(press.subject);
    }
  };

  /**
   * Forgets the press and its pending move.
   *
   * @returns {Press|null} The press that ran.
   */
  #clear(): Press<T> | null {
    const press = this.#press;

    this.#press = null;
    this.#cancelFrame();

    return press;
  }

  /**
   * Drops the pending move and its animation frame.
   */
  #cancelFrame(): void {
    if (this.#frame !== null) {
      this.#hot.rootWindow.cancelAnimationFrame(this.#frame);
      this.#frame = null;
    }

    this.#pendingMove = null;
  }

  /**
   * A drag ends with a click on the element it started from (the pointer capture sends the release
   * there); that click must not act. A drop elsewhere fires no click, so the guard also goes after the
   * current task. The drag controller swallows the click only after a cancel, not after a release.
   */
  #swallowNextClick(): void {
    this.#stopSwallowingClick();

    const remove = this.#eventManager.addEventListener(this.#hot.rootDocument, 'click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.#stopSwallowingClick();
    }, true);

    this.#removeClickGuard = remove;
    this.#hot._registerTimeout(() => {
      if (this.#removeClickGuard === remove) {
        this.#stopSwallowingClick();
      }
    }, 0);
  }

  /**
   * Ends the wait for the click after a drop.
   */
  #stopSwallowingClick(): void {
    this.#removeClickGuard?.();
    this.#removeClickGuard = null;
  }
}

/**
 * Turns pointer presses on `root` into drags, through the grid's shared drag controller: primary button
 * only, one pointer per gesture, a drag only after `threshold` px of travel (below it the press stays a
 * click), pointer capture from `begin` on, moves coalesced to one per animation frame, and the click that
 * ends a drag swallowed. The only listener that lives outside a gesture is the `pointerdown` on `root`.
 *
 * @param {DragEnvironment} env The grid and the plugin's event manager (a `PivotUiContext` fits).
 * @param {HTMLElement} root The element whose presses start drags.
 * @param {PointerDragHandlers} handlers The host's callbacks.
 * @param {PointerDragOptions} [options] The options.
 * @returns {PointerDrag}
 */
export function createPointerDrag<T>(
  env: DragEnvironment, root: HTMLElement, handlers: PointerDragHandlers<T>, options: PointerDragOptions = {},
): PointerDrag {
  return new PointerDragGesture(env, root, handlers, options);
}
