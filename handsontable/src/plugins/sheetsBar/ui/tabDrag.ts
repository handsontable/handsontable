import { addClass, isHTMLElement, removeClass } from '../../../helpers/dom/element';
import type EventManager from '../../../eventManager';
import type { CancelReason, DragController, DragEvent } from '../../../dragController';
import { LongPressDetector, type LongPressTimers } from '../../../helpers/dom/longPress';
import { computeDropIndex } from './dropIndex';

/**
 * The class the bar wears for the length of a drag. The stylesheet keys the grab cursor and the
 * muted hover states off it.
 *
 * @type {string}
 */
export const DRAGGING_CLASS = 'ht-sheets-bar-dragging';

/**
 * The class the bar wears from the moment a tab is pressed, before the drag threshold. The
 * stylesheet keys the grab cursor off it, so the hand closes on press-down rather than on the
 * first move — the UX review asked for the cursor a beat earlier than the drag itself.
 *
 * @type {string}
 */
export const PRESSING_CLASS = 'ht-sheets-bar-pressing';

/**
 * The class a tab wears once a touch press has held it long enough to drag it.
 *
 * @type {string}
 */
export const LIFTED_CLASS = 'ht-sheets-bar__tab--lifted';

/**
 * Horizontal pointer travel, in pixels, before a press on a tab becomes a drag. Below it the
 * gesture stays a click, so activating a sheet and opening the rename editor keep working with an
 * unsteady hand or a finger. Only the x axis counts. The drag controller asks
 * `#isPastDragThreshold`, so its dragging state is the strip's.
 *
 * @type {number}
 */
const DRAG_THRESHOLD = 4;

/**
 * Width, in pixels, of the band at each end of the strip that scrolls it while a tab is held
 * there. It is what lets a drag reach a tab that overflow has pushed out of sight.
 *
 * @type {number}
 */
const AUTO_SCROLL_ZONE = 48;

/**
 * The fastest the strip scrolls itself, in pixels per frame, reached at the very edge. Closer to
 * the middle of the band the speed tapers off, so a tab parked just inside it creeps rather than
 * bolts.
 *
 * @type {number}
 */
const AUTO_SCROLL_SPEED = 14;

/**
 * Reads how far a transform currently shifts an element along the x axis, in pixels.
 *
 * During the reorder animation the transition drives the transform, so the offset lives in the
 * computed style rather than in the inline one.
 *
 * @param {HTMLElement} element The element to read.
 * @returns {number} The current x translation, `0` for an untransformed element.
 */
export function translationOf(element: HTMLElement): number {
  const view = element.ownerDocument.defaultView;
  const transform = view?.getComputedStyle(element).transform;

  if (!transform || transform === 'none') {
    return 0;
  }

  const matrix = transform.match(/matrix(3d)?\(([^)]+)\)/);

  if (!matrix) {
    return 0;
  }

  const values = matrix[2].split(',').map(parseFloat);

  return (matrix[1] === '3d' ? values[12] : values[4]) || 0;
}

/**
 * Drags a sheet tab along the strip, reordering the tabs under the pointer as it goes.
 *
 * The controller is presentation only: it shuffles DOM nodes so the strip always shows the
 * result, and on release reports the index the tab landed on. Committing that to the workbook —
 * and repainting from it — belongs to the plugin.
 */
export class TabDrag {
  /**
   * The tab strip element the tabs live in.
   */
  readonly #host: HTMLElement;
  /**
   * The element that wears the dragging class — the bar, so the cursor and the muted hover
   * states cover the whole of it and nothing outside it.
   */
  readonly #dragRoot: HTMLElement;
  /**
   * The plugin's event manager, which owns the touch listeners of a gesture the way it owns every
   * other listener the plugin installs: they go when the plugin does.
   */
  readonly #eventManager: EventManager;
  /**
   * The grid's drag controller. It tracks the moves and the release of a press, captures the
   * pointer, and ends the press on Escape, `pointercancel`, a lost capture, a lost window focus
   * and a data load.
   */
  readonly #dragController: DragController;
  /**
   * Reports a finished drag: the sheet that moved and the index it landed on.
   */
  readonly #onCommit: (id: number, toIndex: number) => void;
  /**
   * Called once when a press passes the threshold and becomes a drag.
   */
  readonly #onDragStart: () => void;
  /**
   * Called with the sheet id when a touch press was held long enough to lift the tab and then let
   * go without moving: the strip opens the tab's menu.
   */
  readonly #onHoldRelease: (id: number) => void;
  /**
   * Times a touch press, the way the grid's cells time theirs: a swipe before the hold runs out
   * is a scroll of the strip, a hold lifts the tab for a drag.
   */
  readonly #longPress: LongPressDetector;
  /**
   * Whether the press in progress comes from a finger or a pen, which must hold the tab before it
   * drags, rather than from a mouse, which drags at once.
   */
  #isTouchPress = false;
  /**
   * Whether the touch press in progress was held long enough to lift the tab.
   */
  #isLifted = false;
  /**
   * Where a touch press is while it times its hold, horizontally. The hold allows the finger to
   * drift, and the drag measures its threshold from this point once the tab lifts.
   */
  #holdX = 0;
  /**
   * The tab being dragged, or `null` when no gesture is in progress.
   */
  #tab: HTMLElement | null = null;
  /**
   * The dragged sheet's id.
   */
  #id = -1;
  /**
   * Pointer coordinate the gesture started at, used for the threshold and the offset.
   */
  #originX = 0;
  /**
   * Where the press landed, in client coordinates. The drag controller's threshold gets the distance
   * from this point.
   */
  #pressX = 0;
  /**
   * Where the press landed, in client coordinates.
   */
  #pressY = 0;
  /**
   * Distance between the pointer and the tab's leading edge when the gesture started. Keeping it
   * constant is what makes the tab stay under the point it was grabbed by. The edge is the tab's
   * resting one: a tab still sliding (a FLIP, or a new tab's entrance) is measured without its
   * in-flight translation, because the drag stops the slide and the tab then jumps to rest.
   */
  #grabOffset = 0;
  /**
   * The dragged tab's index when the gesture started, restored when the drag is canceled.
   */
  #originIndex = 0;
  /**
   * Whether the gesture has passed the horizontal threshold and become a drag. It is set in the
   * drag controller's `onStart`, so it equals the controller's dragging state for this press.
   */
  #isDragging = false;
  /**
   * The pointer coordinate the last move reported. The auto-scroll frames replay the drag from
   * it, because the content moves under a pointer that is standing still.
   */
  #lastClientX = 0;
  /**
   * Pixels per frame the strip is scrolling itself by, negative toward the start. Zero when the
   * pointer is away from both ends.
   */
  #scrollSpeed = 0;
  /**
   * Handle of the pending auto-scroll frame, or `0` when none is scheduled.
   */
  #frame = 0;
  /**
   * Whether the `click` the browser sends after the release in progress must be ignored. A drag
   * holds the pointer capture, so the `click` of its release goes to the tab wherever the pointer
   * was let go. A release outside the strip is a cancel, not a click on the tab. The click after a
   * drag that was canceled while the pointer was down is swallowed by the drag controller.
   */
  #suppressClick = false;

  /**
   * Binds the controller to a strip.
   *
   * @param {object} options The strip, the element that wears the dragging class, the event
   *   manager the touch listeners register with, the grid's drag controller, and an optional
   *   drag-start callback.
   * @param {Function} onCommit Called with the sheet id and the index it landed on.
   */
  constructor(
    options: {
      host: HTMLElement,
      dragRoot: HTMLElement,
      eventManager: EventManager,
      dragController: DragController,
      onDragStart?: () => void,
      timers?: LongPressTimers,
      onHoldRelease?: (id: number) => void,
    },
    onCommit: (id: number, toIndex: number) => void,
  ) {
    this.#host = options.host;
    this.#dragRoot = options.dragRoot;
    this.#eventManager = options.eventManager;
    this.#dragController = options.dragController;
    this.#onDragStart = options.onDragStart ?? (() => {});
    this.#onHoldRelease = options.onHoldRelease ?? (() => {});
    this.#onCommit = onCommit;
    this.#longPress = new LongPressDetector({
      timers: options.timers ?? (options.host.ownerDocument.defaultView as unknown as LongPressTimers),
      onLongPress: () => this.#lift(),
    });
  }

  /**
   * Begins tracking a press on a tab. The gesture only becomes a drag once the pointer travels
   * past the threshold, so this is safe to call on every `pointerdown`.
   *
   * @param {PointerEvent} event The originating pointer event.
   * @param {HTMLElement} tab The tab element under the pointer.
   * @param {number} id The sheet id the tab represents.
   */
  start(event: PointerEvent, tab: HTMLElement, id: number): void {
    if (this.#tab) {
      return;
    }

    this.#suppressClick = false;

    const session = this.#dragController.press(event, {
      owner: this,
      capture: true,
      threshold: this.#isPastDragThreshold,
      onStart: this.#onPointerDragStart,
      onMove: this.#onPointerMove,
      onRelease: this.#onPointerUp,
      onClick: this.#onPointerUp,
      onCancel: this.#onCancel,
    });

    if (session === null) {
      return;
    }

    this.#tab = tab;
    this.#id = id;
    this.#originX = event.clientX;
    this.#pressX = event.clientX;
    this.#pressY = event.clientY;
    this.#grabOffset = event.clientX - (tab.getBoundingClientRect().left - translationOf(tab));
    this.#originIndex = this.#indexOf(tab);
    this.#isDragging = false;

    addClass(this.#dragRoot, PRESSING_CLASS);

    this.#detachTouch();
    this.#isTouchPress = event.pointerType === 'touch' || event.pointerType === 'pen';

    if (this.#isTouchPress) {
      this.#eventManager.addEventListener(this.#host, 'touchmove', this.#onTouchMove, { passive: false });
      this.#eventManager.addEventListener(this.#host, 'touchend', this.#onTouchEnd, { passive: false });
      this.#eventManager.addEventListener(this.#host, 'touchcancel', this.#onTouchCancel);
      this.#holdX = event.clientX;
      this.#longPress.start(event.clientX, event.clientY);
    }
  }

  /**
   * Whether a primary-button press on a tab is held: from `start()` until the pointer is lifted
   * or the press is canceled, wherever that happens on the page.
   *
   * @returns {boolean} `true` while a press is tracked.
   */
  isPressing(): boolean {
    return this.#tab !== null;
  }

  /**
   * Whether the press in progress is a finger or a pen on a tab. Such a press decides what it is by
   * how long it is held: a `contextmenu` the browser raises during it is not the menu's opener.
   *
   * @returns {boolean} `true` while a touch press is tracked.
   */
  isTouchPressing(): boolean {
    return this.#tab !== null && this.#isTouchPress;
  }

  /**
   * The tab a press holds before it became a drag: a mouse press under the drag threshold, or a
   * touch press timing its hold or lifted. A repaint that keeps this tab where it was can leave
   * the press alone.
   *
   * @returns {HTMLElement | null} The pressed tab, or `null` with no press or mid-drag.
   */
  heldTab(): HTMLElement | null {
    return this.#isDragging ? null : this.#tab;
  }

  /**
   * Whether the `click` that follows the release of a drag must be ignored, and clears the flag.
   * Set by a drag released outside the strip, so the pointer capture does not turn that release
   * into a click on the tab.
   *
   * @param {boolean} isKeyboardClick Whether the click comes from the keyboard (Enter or Space on a focused
   * tab), which is never the click of a pointer capture and must not be swallowed.
   * @returns {boolean} `true` once per such release.
   */
  consumeSuppressedClick(isKeyboardClick = false): boolean {
    const suppressed = this.#suppressClick;

    this.#suppressClick = false;

    return suppressed && !isKeyboardClick;
  }

  /**
   * Whether a gesture has passed the threshold and is reordering the strip.
   *
   * @returns {boolean} `true` mid-drag.
   */
  isDragging(): boolean {
    return this.#isDragging;
  }

  /**
   * Stops any gesture in progress, restoring the original tab order. Safe to call whenever the
   * host is about to be rebuilt out from under the gesture. It cancels the press on the drag
   * controller, whose `onCancel` puts the strip back.
   */
  abort(): void {
    this.#dragController.cancelOwner(this);
  }

  /**
   * Stops any gesture in progress and detaches every listener.
   */
  destroy(): void {
    this.abort();
    this.#detachTouch();
  }

  /**
   * The drag controller's threshold for a press on a tab. It runs for every move while the press is not
   * a drag yet. A touch press timing its hold reads the move for the long press (a drift past the
   * detector's slop ends the press) and is never a drag; once lifted, or for a mouse press, the press
   * becomes a drag when the pointer moved `DRAG_THRESHOLD` px on the x axis from the drag origin. A tab
   * that left the strip ends the press.
   *
   * @param {number} dx The distance from the press on the x axis, in client pixels.
   * @param {number} dy The distance from the press on the y axis, in client pixels.
   * @returns {boolean} `true` once the press is a drag.
   */
  #isPastDragThreshold = (dx: number, dy: number): boolean => {
    const tab = this.#tab;

    if (!tab) {
      return false;
    }

    if (tab.parentNode !== this.#host) {
      this.abort();

      return false;
    }

    const clientX = this.#pressX + dx;

    if (this.#isTouchPress && !this.#isLifted) {
      if (this.#longPress.move(clientX, this.#pressY + dy)) {
        this.abort();
      } else {
        this.#holdX = clientX;
      }

      return false;
    }

    return Math.abs(clientX - this.#originX) >= DRAG_THRESHOLD;
  };

  /**
   * Turns the press into a drag. The drag controller calls it once, when the threshold passed.
   */
  #onPointerDragStart = (): void => {
    const tab = this.#tab;

    if (!tab) {
      return;
    }

    this.#isDragging = true;
    this.#onDragStart();
    addClass(tab, 'ht-sheets-bar__tab--dragging');
    addClass(this.#dragRoot, DRAGGING_CLASS);
  };

  /**
   * Follows the pointer: keeps the tab under the pointer and the strip reordered around it. The drag
   * controller calls it for every move once the press is a drag, and has taken the pointer capture on
   * the pressed element by then.
   *
   * @param {Event} dragEvent The pointermove event.
   */
  #onPointerMove = (dragEvent: DragEvent): void => {
    const event = dragEvent as PointerEvent;
    const tab = this.#tab;

    if (!tab) {
      return;
    }

    if (tab.parentNode !== this.#host) {
      this.abort();

      return;
    }

    this.#lastClientX = event.clientX;

    this.#reorder(tab);
    this.#syncAutoScroll();
  };

  /**
   * Puts the tab in the slot the pointer is over and repaints it under the pointer.
   *
   * @param {HTMLElement} tab The dragged tab.
   */
  #reorder(tab: HTMLElement): void {
    // Measured with the follow offset off, so the slot the tab currently occupies is what the
    // drop index is computed from — not the position it was painted at.
    tab.style.transform = '';

    const tabs = this.#tabs();
    const lefts = new Map<HTMLElement, number>();
    const centers = tabs.map((element) => {
      const rect = element.getBoundingClientRect();

      lefts.set(element, rect.left);

      // The drop decision reads the slot a tab has settled in, not the point its slide
      // animation happens to be passing through. Right after a swap the displaced neighbor is
      // still traveling, its center still near the pointer, and a pointer that wobbles a pixel
      // would swap it straight back — the strip then flickers between the two orders for as
      // long as the hand is unsteady. The in-flight translation is subtracted, so the swap
      // boundary stands still while the tabs animate around it.
      return (rect.left - translationOf(element)) + (rect.width / 2);
    });
    const from = tabs.indexOf(tab);
    const target = computeDropIndex(centers, this.#lastClientX, from);

    if (target !== from) {
      this.#moveAround(tab, tabs, from, target);
      this.#slideIntoPlace(lefts);
    }

    this.#follow(tab, this.#lastClientX);
  }

  /**
   * Brings the dragged tab to `target` by moving the tabs it passes, never the tab itself.
   *
   * A re-inserted element loses its pointer capture, and taking the capture back from the
   * `lostpointercapture` handler crashes the desktop WebKit content process. Moving the
   * neighbors keeps the dragged tab in place in the DOM, so its capture is never lost.
   *
   * @param {HTMLElement} tab The dragged tab.
   * @param {HTMLElement[]} tabs The tabs in DOM order.
   * @param {number} from The dragged tab's current index.
   * @param {number} target The index the dragged tab moves to.
   */
  #moveAround(tab: HTMLElement, tabs: HTMLElement[], from: number, target: number): void {
    if (target > from) {
      tabs.slice(from + 1, target + 1).forEach(element => this.#host.insertBefore(element, tab));

      return;
    }

    const reference = tab.nextSibling;

    tabs.slice(target, from).forEach(element => this.#host.insertBefore(element, reference));
  }

  /**
   * Scrolls the strip while the pointer is held near either end, so a drag can reach the tabs
   * overflow has pushed out of sight. The speed tapers off with the distance from the edge, and
   * each frame replays the drag, because the slots move under a pointer that is standing still.
   */
  #syncAutoScroll(): void {
    const rect = this.#host.getBoundingClientRect();
    const fromStart = this.#lastClientX - rect.left;
    const fromEnd = rect.right - this.#lastClientX;
    let speed = 0;

    if (fromStart < AUTO_SCROLL_ZONE) {
      speed = -this.#speedAt(fromStart);
    } else if (fromEnd < AUTO_SCROLL_ZONE) {
      speed = this.#speedAt(fromEnd);
    }

    this.#scrollSpeed = speed;

    if (speed !== 0 && this.#frame === 0) {
      this.#frame = this.#host.ownerDocument.defaultView?.requestAnimationFrame(this.#onFrame) ?? 0;
    }
  }

  /**
   * Returns how fast the strip scrolls for a pointer this far from the edge.
   *
   * @param {number} distance Distance from the edge, in pixels.
   * @returns {number} Pixels per frame, at least 1 anywhere inside the band.
   */
  #speedAt(distance: number): number {
    const depth = (AUTO_SCROLL_ZONE - Math.max(distance, 0)) / AUTO_SCROLL_ZONE;

    return Math.max(Math.round(depth * AUTO_SCROLL_SPEED), 1);
  }

  /**
   * Scrolls one frame's worth and replays the drag against the content's new position.
   */
  #onFrame = (): void => {
    this.#frame = 0;

    const tab = this.#tab;

    if (!tab || this.#scrollSpeed === 0 || tab.parentNode !== this.#host) {
      return;
    }

    const before = this.#host.scrollLeft;

    this.#host.scrollLeft = before + this.#scrollSpeed;

    if (this.#host.scrollLeft !== before) {
      this.#reorder(tab);
    }

    this.#frame = this.#host.ownerDocument.defaultView?.requestAnimationFrame(this.#onFrame) ?? 0;
  };

  /**
   * Stops the strip scrolling itself and drops any frame still pending.
   */
  #stopAutoScroll(): void {
    if (this.#frame !== 0) {
      this.#host.ownerDocument.defaultView?.cancelAnimationFrame(this.#frame);
    }

    this.#frame = 0;
    this.#scrollSpeed = 0;
  }

  /**
   * Slides the tabs the reorder displaced from where they were to where they now are.
   *
   * The reorder itself is a DOM move, which paints in one jump. Each displaced tab is put back
   * at its previous position with an untransitioned offset, then released — the browser animates
   * the way back, so the strip reads as tabs making room rather than snapping.
   *
   * @param {Map} previous The tabs' leading edges as they were before the reorder.
   */
  #slideIntoPlace(previous: Map<HTMLElement, number>): void {
    previous.forEach((left, element) => {
      if (element === this.#tab) {
        return;
      }

      const delta = left - element.getBoundingClientRect().left;

      if (delta === 0) {
        return;
      }

      element.style.transition = 'none';
      element.style.transform = `translateX(${delta}px)`;

      // Reading the geometry back flushes the offset above into the rendered frame. Without it
      // the two writes collapse into one and there is nothing to animate from.
      element.getBoundingClientRect();

      element.style.transition = '';
      element.style.transform = '';
    });
  }

  /**
   * Offsets the tab so it stays under the point it was grabbed by, clamped to the strip.
   *
   * @param {HTMLElement} tab The dragged tab.
   * @param {number} clientX The current pointer coordinate.
   */
  #follow(tab: HTMLElement, clientX: number): void {
    const rect = tab.getBoundingClientRect();
    const hostRect = this.#host.getBoundingClientRect();
    const wanted = clientX - this.#grabOffset;
    const left = Math.min(Math.max(wanted, hostRect.left), hostRect.right - rect.width);

    tab.style.transform = `translateX(${left - rect.left}px)`;
  }

  /**
   * Ends the gesture, reporting the move when the tab changed slot. The drag controller calls it
   * for the release of the press, moved or not.
   *
   * @param {Event} dragEvent The pointerup event.
   */
  #onPointerUp = (dragEvent: DragEvent): void => {
    const event = dragEvent as PointerEvent;
    const tab = this.#tab;
    const wasDragging = this.#isDragging;
    const wasHeld = this.#isLifted && !wasDragging;
    const landed = tab ? this.#indexOf(tab) : this.#originIndex;
    const id = this.#id;

    this.#finish();

    if (wasDragging && this.#isOutsideHost(event)) {
      this.#suppressClick = true;
    }

    if (wasDragging && landed !== this.#originIndex) {
      this.#onCommit(id, landed);
    } else if (wasHeld) {
      this.#onHoldRelease(id);
    }
  };

  /**
   * Lifts the tab a touch press has held long enough: from now on the finger drags it. The drag
   * threshold and the grab offset start from where the finger rests now, not where it landed, so
   * the drift the hold allowed does not count as the start of a drag.
   */
  #lift(): void {
    if (this.#tab === null) {
      return;
    }

    this.#originX = this.#holdX;
    this.#grabOffset = this.#holdX - (this.#tab.getBoundingClientRect().left - translationOf(this.#tab));
    this.#isLifted = true;
    addClass(this.#tab, LIFTED_CLASS);
  }

  /**
   * Keeps the browser from panning the strip under a lifted tab. The strip lets the browser pan it
   * before the hold runs out, which is how a swipe scrolls the tabs; once the tab is lifted, the
   * finger's moves are the drag's.
   *
   * @param {TouchEvent} event The `touchmove` event.
   */
  #onTouchMove = (event: TouchEvent): void => {
    if (this.#tab !== null && this.#isLifted && event.cancelable) {
      event.preventDefault();
    }
  };

  /**
   * Ends a held touch press without the mouse events the browser would send for it, so a `click`
   * does not land on the tab after its menu opened or its drag ended. The listeners stay until no
   * finger is left on the screen: a second finger lifting first is not the end of the press.
   *
   * @param {TouchEvent} event The `touchend` event.
   */
  #onTouchEnd = (event: TouchEvent): void => {
    if (this.#isLifted && event.cancelable) {
      event.preventDefault();
    }

    if (event.touches.length === 0) {
      this.#detachTouch();
    }
  };

  /**
   * Drops the touch state when the browser cancels the touches, which sends no `touchend`.
   *
   * @param {TouchEvent} event The `touchcancel` event.
   */
  #onTouchCancel = (event: TouchEvent): void => {
    if (event.touches.length === 0) {
      this.#detachTouch();
    }
  };

  /**
   * Whether the pointer of the event is outside the strip's box.
   *
   * @param {PointerEvent} event The pointer event.
   * @returns {boolean} `true` when the point is outside the strip.
   */
  #isOutsideHost(event: PointerEvent): boolean {
    const rect = this.#host.getBoundingClientRect();

    return event.clientX < rect.left || event.clientX > rect.right ||
      event.clientY < rect.top || event.clientY > rect.bottom;
  }

  /**
   * Restores the original order and ends the gesture without reporting anything. The drag
   * controller calls it for every way a press ends without a release: Escape after the first move,
   * `pointercancel`, a lost pointer capture, the window losing focus, a data load, another press
   * that replaces this one, `abort()` and the grid's destroy. After the reasons that leave the
   * button down (Escape, `abort()`, the lost focus, a data load) the controller swallows the
   * `click` of the release of a drag, so a canceled drag cannot switch the sheet. A data load
   * also ends a press that never became a drag: the strip then ignores the `click` of its release
   * itself, so the release cannot switch away from the sheet the load showed.
   *
   * @param {CancelReason} reason Why the press ended.
   */
  #onCancel = (reason: CancelReason): void => {
    const tab = this.#tab;
    const wasDragging = this.#isDragging;

    if (tab && wasDragging && tab.parentNode === this.#host) {
      const tabs = this.#tabs().filter(element => element !== tab);

      this.#host.insertBefore(tab, tabs[this.#originIndex] ?? null);
    }

    this.#finish();

    if (reason === 'dataReplace' && !wasDragging) {
      this.#suppressClick = true;
    }
  };

  /**
   * Clears the drag state and its visual marker.
   */
  #finish(): void {
    this.#stopAutoScroll();

    this.#longPress.reset();

    if (!this.#isLifted) {
      this.#detachTouch();
    }

    if (this.#tab) {
      removeClass(this.#tab, ['ht-sheets-bar__tab--dragging', LIFTED_CLASS]);
      this.#tab.style.transform = '';
    }

    removeClass(this.#dragRoot, DRAGGING_CLASS);
    removeClass(this.#dragRoot, PRESSING_CLASS);

    this.#tab = null;
    this.#isDragging = false;
  }

  /**
   * Detaches the listeners a touch press installed on the strip, once the browser has dispatched
   * the `touchend` that ends it (a `pointerup` comes first, and the `touchend` still has to be
   * canceled after a held press).
   */
  #detachTouch(): void {
    this.#isTouchPress = false;
    this.#isLifted = false;
    this.#eventManager.removeEventListener(this.#host, 'touchmove', this.#onTouchMove as EventListener);
    this.#eventManager.removeEventListener(this.#host, 'touchend', this.#onTouchEnd as EventListener);
    this.#eventManager.removeEventListener(this.#host, 'touchcancel', this.#onTouchCancel as EventListener);
  }

  /**
   * Returns the tabs currently in the strip, in DOM order.
   *
   * @returns {HTMLElement[]} The tab elements.
   */
  #tabs(): HTMLElement[] {
    return Array.from(this.#host.children)
      .filter(isHTMLElement)
      .filter(element => element.classList.contains('ht-sheets-bar__tab'));
  }

  /**
   * Returns a tab's index in the strip.
   *
   * @param {HTMLElement} tab The tab to locate.
   * @returns {number} Its index in DOM order.
   */
  #indexOf(tab: HTMLElement): number {
    return this.#tabs().indexOf(tab);
  }
}
