import { isKey } from '../../../../../helpers/unicode';
import { eventTargetEl, isHTMLElement } from '../../../../../helpers/dom/element';
import { requestAnimationFrame } from '../../../../../helpers/feature';
import { isMacOS } from '../../../../../helpers/browser';
import { matchesCloneScrollTarget, measureCloneScrollDrift } from './cloneScrollDrift';
import type { EngineContext } from '../../wire';
import type { default as Overlays } from '../overlays';
import type { StickyScrollStrategy } from '../strategies/stickyScrollStrategy';
import type { ResizeMonitor } from '../resizeMonitor';

/**
 * The pause, in milliseconds, after which a wheel event no longer belongs to the swipe before it. A slow
 * touchpad swipe leaves long gaps between its events.
 *
 * @type {number}
 */
const SWIPE_MAX_PAUSE = 500;

/**
 * The vertical distance, in pixels, a sideways swipe may drift before it counts as a vertical scroll.
 * Sideways movement makes up for as much drift as its own length. A scroll that starts within a swipe
 * loses at most this much, and a usual notch of a mouse wheel, which is longer, loses nothing.
 *
 * @type {number}
 */
const SWIPE_MAX_DRIFT = 30;

/**
 * Extends WheelEvent with legacy (non-standard) delta properties used by older browsers.
 */
interface WheelEventWithLegacyDelta extends WheelEvent {
  wheelDeltaY?: number;
  wheelDeltaX?: number;
}

/**
 * Type predicate that checks whether a WheelEvent carries the legacy
 * non-standard `wheelDeltaX`/`wheelDeltaY` properties emitted by older browsers.
 *
 * @param {WheelEvent} event The wheel event to test.
 * @returns {boolean}
 */
function isWheelEventWithLegacyDelta(event: WheelEvent): event is WheelEventWithLegacyDelta {
  return 'wheelDeltaY' in event || 'wheelDeltaX' in event;
}

/**
 * Reads the scroll distance a wheel event asks for, in pixels on both axes.
 *
 * A free function so the scroll and the decision whether the grid may swallow the event read the
 * same numbers - including the legacy and line-mode conversions, which `event.deltaX`/`deltaY`
 * alone do not give. With `shiftToHorizontal` on, a vertical delta with Shift held and no horizontal
 * delta is returned on the horizontal axis, the way the browser would scroll it.
 *
 * @param {WheelEvent} event The wheel event.
 * @param {number} browserLineHeight The line height used to convert a line-mode delta.
 * @param {boolean} [shiftToHorizontal] Whether to turn a Shift + vertical delta into a horizontal one.
 * @returns {{ deltaX: number, deltaY: number }}
 */
export function resolveWheelDeltas(
  event: WheelEvent,
  browserLineHeight: number,
  shiftToHorizontal = true
): { deltaX: number, deltaY: number } {
  let deltaY: number;
  let deltaX: number;

  if (isWheelEventWithLegacyDelta(event)) {
    deltaY = isNaN(event.deltaY) ? (-1) * (event.wheelDeltaY ?? 0) : event.deltaY;
    deltaX = isNaN(event.deltaX) ? (-1) * (event.wheelDeltaX ?? 0) : event.deltaX;
  } else {
    deltaY = event.deltaY;
    deltaX = event.deltaX;
  }

  if (event.deltaMode === 1) {
    deltaX += deltaX * browserLineHeight;
    deltaY += deltaY * browserLineHeight;
  }

  // Some browsers turn a Shift + wheel gesture into a horizontal scroll only as the default action
  // of the event, and leave `deltaX` at 0 on the event itself. The grid consumes the event after it
  // scrolls, so that default action never runs. A browser that already moved the delta to `deltaX`
  // is left alone.
  if (shiftToHorizontal && event.shiftKey && deltaX === 0 && deltaY !== 0) {
    return { deltaX: deltaY, deltaY: 0 };
  }

  return { deltaX, deltaY };
}

/**
 * Assembles the NativeScrollInput's dependencies. The overlays are resolved off the owning
 * coordinator (its own fields set by `initOverlays`), and the sticky-scroll strategy + resize monitor
 * are passed as the already-built instances so their listener hooks can be re-registered from here.
 * ScrollSync's `syncScrollPositions` and the coordinator's scrollable element are reached via
 * callbacks, so this module type-imports Overlays/StickyScrollStrategy/ResizeMonitor only.
 *
 * @param {EngineContext} ctx The engine composition context.
 * @param {Overlays} overlays The owning Overlays coordinator.
 * @param {StickyScrollStrategy} stickyScroll The overlays' sticky-scroll strategy.
 * @param {ResizeMonitor} resizeMonitor The overlays' container-resize monitor.
 * @returns {object} The NativeScrollInput dependency set.
 */
export function createNativeScrollInputDeps(
  ctx: EngineContext,
  overlays: Overlays,
  stickyScroll: StickyScrollStrategy,
  resizeMonitor: ResizeMonitor
) {
  return {
    wtSettings: ctx.wtSettings,
    rootDocument: ctx.rootDocument,
    rootWindow: ctx.rootWindow,
    geometryReader: ctx.geometryReader,
    wtTable: ctx.getWtTable(),
    eventManager: overlays.eventManager,
    notifyScrolledForScrollbarVisibility: () => overlays.notifyScrolledForScrollbarVisibility(),
    getTopOverlay: () => overlays.topOverlay,
    getInlineStartOverlay: () => overlays.inlineStartOverlay,
    getCloneableOverlays: () => [
      overlays.topOverlay,
      overlays.bottomOverlay,
      overlays.inlineStartOverlay,
      overlays.inlineEndOverlay,
      overlays.topInlineStartCornerOverlay,
      overlays.bottomInlineStartCornerOverlay,
      overlays.topInlineEndCornerOverlay,
      overlays.bottomInlineEndCornerOverlay,
    ],
    // The clones `ScrollSync` mirrors the master's offset onto, and so the ones whose holders are
    // scroll containers (the clone-holder rule in `src/styles/base/_base.scss`).
    getScrollMirroredOverlays: () => [
      overlays.topOverlay,
      overlays.bottomOverlay,
      overlays.inlineStartOverlay,
      overlays.inlineEndOverlay,
    ],
    getScrollableElement: () => overlays.scrollableElement,
    syncScrollPositions: () => overlays.syncScrollPositions(),
    getCloneScrollTarget: (holder: HTMLElement) => overlays.getCloneScrollTarget(holder),
    recordClampedCloneScrollTarget: (holder: HTMLElement, offset: { top: number, left: number }) =>
      overlays.recordClampedCloneScrollTarget(holder, offset),
    scrollVertically: (delta: number) => overlays.scrollVertically(delta),
    scrollHorizontally: (delta: number) => overlays.scrollHorizontally(delta),
    registerStickyScrollListeners: () => stickyScroll.registerListeners(),
    resetStickyScroll: () => stickyScroll.resetForScrollableElementChange(),
    resetResizeCount: () => resizeMonitor.resetResizeCount(),
    observeResize: () => resizeMonitor.observe(),
  };
}

/**
 * The NativeScrollInput dependencies, inferred from `createNativeScrollInputDeps`.
 */
export type NativeScrollInputDeps = ReturnType<typeof createNativeScrollInputDeps>;

/**
 * Binds the native DOM input listeners (scroll, wheel, keydown/keyup, window resize) and translates
 * them into the engine's scroll actions: a scroll event syncs the master/clone positions, a wheel
 * event over a clone is turned into a scroll of the master scrollable element, and arrow-key presses
 * flip a flag so a keyboard-driven render only syncs master -> overlay.
 *
 * Extracted from the Overlays coordinator so the native-input lifecycle is self-contained. The
 * listeners on the document and the window are registered once; ScrollSync re-binds only the ones
 * on the scrollable elements, through `registerScrollableElementListeners()`, when those change.
 *
 * @class NativeScrollInput
 */
export class NativeScrollInput {
  /**
   * The NativeScrollInput dependencies.
   *
   * @type {NativeScrollInputDeps}
   */
  readonly #deps: NativeScrollInputDeps;

  /**
   * Whether an arrow key is currently pressed.
   *
   * @type {boolean}
   */
  #keyPressed = false;

  /**
   * The gesture that began as a sideways swipe the grid consumed: the time stamp of its last event, and how
   * far it drifted vertically. `null` when there is none.
   *
   * @type {{ time: number, drift: number } | null}
   */
  #sidewaysSwipe: { time: number, drift: number } | null = null;

  /**
   * The removers of the listeners bound to the scrollable elements, called on the next rebind.
   *
   * @type {Array<Function>}
   */
  #scrollableElementListenerRemovers: Array<() => void> = [];

  /**
   * The browser's line height, used to convert line-based wheel deltas into pixels.
   *
   * @type {number}
   */
  #browserLineHeight: number;

  /**
   * @param {NativeScrollInputDeps} deps The NativeScrollInput dependencies.
   */
  constructor(deps: NativeScrollInputDeps) {
    this.#deps = deps;
    this.#browserLineHeight = this.#computeBrowserLineHeight();
  }

  /**
   * Register all necessary event listeners.
   */
  registerListeners() {
    this.#registerPageListeners();
    this.registerScrollableElementListeners();
  }

  /**
   * Re-binds the listeners that depend on the scrollable elements, and only those. The listeners on
   * the document and the window stay bound from construction: a rebind runs inside whatever called
   * `updateSettings()`, and a listener added there belongs to that caller's context (an Angular zone
   * would run change detection on every pointer move and click on the page).
   */
  registerScrollableElementListeners() {
    this.#scrollableElementListenerRemovers.forEach(remove => remove());
    this.#scrollableElementListenerRemovers = [];
    this.#deps.resetStickyScroll();

    const { rootWindow, wtTable, wtSettings } = this.#deps;
    const topOverlayScrollableElement = this.#deps.getTopOverlay().mainTableScrollableElement;
    const inlineStartOverlayScrollableElement = this.#deps.getInlineStartOverlay().mainTableScrollableElement;
    const onTableScroll = (event: Event) => this.#onTableScroll(event);

    this.#addScrollableElementListener(topOverlayScrollableElement, 'scroll', onTableScroll, { passive: true });

    if (topOverlayScrollableElement !== inlineStartOverlayScrollableElement) {
      this.#addScrollableElementListener(inlineStartOverlayScrollableElement, 'scroll', onTableScroll, {
        passive: true,
      });
    }

    const isScrollOnWindow = this.#deps.getScrollableElement() === rootWindow;
    const preventWheel = wtSettings.getSetting<boolean>('preventWheel');
    const wheelEventOptions = { passive: isScrollOnWindow };
    const onCloneWheel = (event: Event) => this.#onCloneWheel(event as WheelEvent, preventWheel);

    this.#addScrollableElementListener(wtTable.wtRootElement, 'wheel', onCloneWheel, wheelEventOptions);

    this.#deps.getCloneableOverlays().forEach((overlay) => {
      if (overlay.clone) {
        this.#addScrollableElementListener(overlay.clone.wtTable.holder, 'wheel', onCloneWheel, wheelEventOptions);
      }
    });

    this.#deps.getScrollMirroredOverlays().forEach((overlay) => {
      if (overlay.clone) {
        this.#addScrollableElementListener(
          overlay.clone.wtTable.holder,
          'scroll',
          (event: Event) => this.#onCloneScroll(event),
          { passive: true }
        );
      }
    });

    if (!isScrollOnWindow) {
      this.#deps.observeResize();
    }
  }

  /**
   * Registers the listeners bound to the document and the window. They do not depend on the
   * scrollable elements, so they are registered once.
   */
  #registerPageListeners() {
    const { rootDocument, rootWindow, wtSettings, eventManager } = this.#deps;

    eventManager.addEventListener(rootDocument.documentElement, 'keydown',
      (event: KeyboardEvent) => this.#onKeyDown(event));
    eventManager.addEventListener(rootDocument.documentElement, 'keyup', () => this.#onKeyUp());
    eventManager.addEventListener(rootDocument, 'visibilitychange', () => this.#onKeyUp());

    this.#deps.registerStickyScrollListeners();

    let resizeTimeout: ReturnType<typeof setTimeout>;

    eventManager.addEventListener(rootWindow, 'resize', () => {
      requestAnimationFrame(() => {
        clearTimeout(resizeTimeout);
        wtSettings.getSetting('onWindowResize');

        resizeTimeout = setTimeout(() => {
          // Remove resizing the window from the ResizeObserver's endless-loop-blocking logic.
          this.#deps.resetResizeCount();
        }, 200);
      });
    });
  }

  /**
   * Adds a listener that the next `registerScrollableElementListeners()` call removes.
   *
   * @param {Element|Window} element The event target.
   * @param {string} eventName The event name.
   * @param {Function} callback The listener.
   * @param {AddEventListenerOptions} options The listener options.
   */
  #addScrollableElementListener(
    element: HTMLElement | Window,
    eventName: string,
    callback: (event: Event) => void,
    options: AddEventListenerOptions
  ) {
    this.#scrollableElementListenerRemovers.push(
      this.#deps.eventManager.addEventListener(element, eventName, callback, options)
    );
  }

  /**
   * Scroll listener.
   *
   * @param {Event} event The mouse event object.
   */
  #onTableScroll(event: Event) {
    // There was if statement which controlled flow of this function. It avoided the execution of the next lines
    // on mobile devices. It was changed. Broader description of this case is included within issue #4856.
    const { rootWindow } = this.#deps;
    const masterHorizontal = this.#deps.getInlineStartOverlay().mainTableScrollableElement;
    const masterVertical = this.#deps.getTopOverlay().mainTableScrollableElement;
    const target = event.target;

    // Scrolling is what brings an overlay scrollbar on screen, so the clearance strip the frozen
    // overlays leave for it has to open now and fade with it (#10370). Deliberately below the
    // key-press branch: keyboard navigation moves the viewport without the browser drawing a
    // scrollbar, and notifying from there carved out a strip nothing was painted in.
    if (!this.#keyPressed) {
      this.#deps.notifyScrolledForScrollbarVisibility();
    }

    // For key press, sync only master -> overlay position because while pressing Walkontable.render is triggered
    // by hot.refreshBorder
    if (this.#keyPressed &&
        (this.#isOutsideAxisOwner(event, masterVertical) || this.#isOutsideAxisOwner(event, masterHorizontal))) {
      return;
    }

    this.#deps.syncScrollPositions();
  }

  /**
   * Whether an event fired away from the element that owns an axis: the owner is an element (not
   * the window), the event's target is not the window, and the target does not hold the owner.
   * The key-press branches of the scroll and wheel listeners skip their work in that case.
   *
   * `isHTMLElement`, never `instanceof`: an owner from another realm (an iframe driven from the
   * parent page) failed the realm-bound test, which made every key-press holder scroll look
   * foreign, so `syncScrollPositions` was skipped for the whole key press and the clones kept the
   * band they had before it.
   *
   * @param {Event} event The scroll or wheel event.
   * @param {HTMLElement | Window} owner The element (or window) that scrolls one axis.
   * @returns {boolean}
   */
  #isOutsideAxisOwner(event: Event, owner: HTMLElement | Window): boolean {
    const { rootWindow } = this.#deps;
    const target = eventTargetEl(event);

    return owner !== rootWindow && (event.target as unknown) !== rootWindow &&
      !(isHTMLElement(owner) && target !== null && target.contains(owner));
  }

  /**
   * Wheel listener for cloned overlays.
   *
   * @param {Event} event The mouse event object.
   * @param {boolean} preventDefault If `true`, the `preventDefault` will be called on event object.
   */
  #onCloneWheel(event: WheelEvent, preventDefault: boolean) {
    // Fix for Windows OS, where the ctrl key is used to zoom the page (issue #dev-2405).
    if (event.ctrlKey) {
      return;
    }

    const { rootWindow } = this.#deps;

    // There was if statement which controlled flow of this function. It avoided the execution of the next lines
    // on mobile devices. It was changed. Broader description of this case is included within issue #4856.

    const masterHorizontal = this.#deps.getInlineStartOverlay().mainTableScrollableElement;
    const masterVertical = this.#deps.getTopOverlay().mainTableScrollableElement;

    // For key press, sync only master -> overlay position because while pressing Walkontable.render is triggered
    // by hot.refreshBorder
    if (
      (this.#keyPressed &&
        (this.#isOutsideAxisOwner(event, masterVertical) || this.#isOutsideAxisOwner(event, masterHorizontal)))
       ||
      this.#deps.getScrollableElement() === rootWindow
    ) {
      return;
    }

    const isScrollPossible = this.#translateMouseWheelToScroll(event);

    const isConsumed = isScrollPossible || this.#isSidewaysWheelPastEdge(event, masterHorizontal);
    const isPartOfSwipe = this.#followSidewaysSwipe(event, masterHorizontal, isConsumed);

    if (preventDefault || isConsumed || isPartOfSwipe) {
      event.preventDefault();
    }
  }

  /**
   * Follows a sideways swipe the grid consumes, and tells whether an event that moved nothing is still a
   * part of it. A slow swipe is uneven: between its sideways events come some that are as vertical as they
   * are sideways, or purely vertical. Chrome goes Back when the grid lets a single one of them through.
   *
   * The swipe ends after a pause, or once it drifts vertically further than a finger does by accident. The
   * event that ends it is not a part of it, so a vertical scroll after a swipe moves the page. The drift is
   * kept past that point, so the odd sideways step of a vertical scroll does not start the swipe again.
   *
   * @param {WheelEvent} event The wheel event.
   * @param {HTMLElement | Window} owner The element (or window) that scrolls the columns.
   * @param {boolean} isConsumed Whether the grid consumes the event on its own account.
   * @returns {boolean}
   */
  #followSidewaysSwipe(event: WheelEvent, owner: HTMLElement | Window, isConsumed: boolean): boolean {
    const { deltaX, deltaY } = resolveWheelDeltas(event, this.#browserLineHeight, false);
    const { timeStamp: time } = event;
    const swipe = this.#sidewaysSwipe;
    const isSameGesture = swipe !== null && time - swipe.time <= SWIPE_MAX_PAUSE;
    const isStart = isConsumed && Math.abs(deltaX) > Math.abs(deltaY);

    if (
      (!isSameGesture && !isStart) ||
      !isHTMLElement(owner) ||
      this.#deps.geometryReader.getMaximumScrollLeft(owner) <= 0
    ) {
      this.#sidewaysSwipe = null;

      return false;
    }

    const drift = isSameGesture ? swipe.drift + Math.abs(deltaY) - Math.abs(deltaX) : 0;

    // Capped, so a gesture that turns back to sideways is soon a swipe again.
    this.#sidewaysSwipe = { time, drift: Math.min(Math.max(drift, 0), SWIPE_MAX_DRIFT * 2) };

    return !isConsumed && drift <= SWIPE_MAX_DRIFT && !this.#canInnerElementScroll(event, deltaX, deltaY);
  }

  /**
   * Whether a wheel that moved nothing pushes sideways past the edge of the grid's own columns. Left
   * to the browser, such a gesture reaches the page, and on a touchpad the browser reads it as Back
   * or Forward. `overscroll-behavior-x: contain` on the holders is no substitute: Safari goes Back in
   * spite of it, and Chromium then drops the vertical part of a slightly diagonal wheel as well.
   *
   * The deltas are read without the Shift conversion on purpose: a Shift + vertical wheel is no Back
   * gesture, and past the edge it stays with the browser. An element inside a cell that can still
   * scroll keeps the wheel as well.
   *
   * @param {WheelEvent} event The wheel event.
   * @param {HTMLElement | Window} owner The element (or window) that scrolls the columns.
   * @returns {boolean}
   */
  #isSidewaysWheelPastEdge(event: WheelEvent, owner: HTMLElement | Window): boolean {
    const { deltaX, deltaY } = resolveWheelDeltas(event, this.#browserLineHeight, false);

    if (Math.abs(deltaX) <= Math.abs(deltaY) || !isHTMLElement(owner)) {
      return false;
    }

    const { geometryReader } = this.#deps;

    if (geometryReader.getMaximumScrollLeft(owner) <= 0 || this.#hasRoomSideways(owner, deltaX)) {
      return false;
    }

    return !this.#canInnerElementScroll(event, deltaX, 0);
  }

  /**
   * Whether an element between the event's target and the grid can still scroll by the given deltas.
   *
   * @param {WheelEvent} event The wheel event.
   * @param {number} deltaX The horizontal delta.
   * @param {number} deltaY The vertical delta.
   * @returns {boolean}
   */
  #canInnerElementScroll(event: WheelEvent, deltaX: number, deltaY: number): boolean {
    // The composed path, not a walk up from the target, which stops at the host of a web component. A
    // sandboxed host can filter the grid out of the path, and what is left then is not inside the grid.
    const path = event.composedPath();
    const innerElements = path.slice(0, Math.max(path.indexOf(event.currentTarget as EventTarget), 0));

    return innerElements.some(element => isHTMLElement(element) &&
      ((deltaX !== 0 && this.#canScrollSideways(element, deltaX)) ||
        (deltaY !== 0 && this.#canScrollVertically(element, deltaY))));
  }

  /**
   * Whether an element inside a cell scrolls sideways and has room left in the direction of a delta.
   *
   * @param {HTMLElement} element The element.
   * @param {number} deltaX The horizontal delta.
   * @returns {boolean}
   */
  #canScrollSideways(element: HTMLElement, deltaX: number): boolean {
    const { geometryReader } = this.#deps;

    return geometryReader.getMaximumScrollLeft(element) > 0 &&
      // Chromium scrolls the text of an input by wheel, and reports its overflow as `clip`.
      (element.tagName === 'INPUT' ||
        ['auto', 'scroll'].includes(geometryReader.getComputedStyle(element).overflowX)) &&
      this.#hasRoomSideways(element, deltaX);
  }

  /**
   * Whether an element inside a cell scrolls vertically and has room left in the direction of a delta.
   *
   * @param {HTMLElement} element The element.
   * @param {number} deltaY The vertical delta.
   * @returns {boolean}
   */
  #canScrollVertically(element: HTMLElement, deltaY: number): boolean {
    const { geometryReader } = this.#deps;
    const range = geometryReader.getMaximumScrollTop(element);

    return range > 0 &&
      ['auto', 'scroll'].includes(geometryReader.getComputedStyle(element).overflowY) &&
      (deltaY < 0 ? element.scrollTop : range - element.scrollTop) > 1;
  }

  /**
   * Whether an element has more than a pixel left to scroll in the direction of a horizontal delta. The
   * range comes from two rounded widths, so on a zoomed page it can be a whole pixel longer than the
   * browser lets the element go. An RTL element scrolls from 0 at its right edge into negative offsets.
   *
   * @param {HTMLElement} element The scroll container.
   * @param {number} deltaX The horizontal delta.
   * @returns {boolean}
   */
  #hasRoomSideways(element: HTMLElement, deltaX: number): boolean {
    const { geometryReader } = this.#deps;
    const range = geometryReader.getMaximumScrollLeft(element);
    const isRtl = geometryReader.getComputedStyle(element).direction === 'rtl';
    const distanceFromLeft = isRtl ? range + element.scrollLeft : element.scrollLeft;

    return (deltaX < 0 ? distanceFromLeft : range - distanceFromLeft) > 1;
  }

  /**
   * Scroll listener for the clone holders.
   *
   * The frozen overlays' clone holders are composited scroll containers (the clone-holder rule in
   * `src/styles/base/_base.scss`), so the browser can scroll one on its own - a touch pan over a
   * frozen header, a wheel the clone listener did not cancel - and the clone then sits out of step
   * with the master. The engine's own writes fire this listener too and read as no drift, through
   * the ledger `ScrollSync` keeps of what it wrote. A real drift is undone on the holder and handed
   * to the axis owner as a relative scroll; the owner's own scroll event then re-syncs every clone
   * the ordinary way, so a pan over a frozen header scrolls the grid like a wheel over it does.
   *
   * The ledger, not the owner's current offset, is the reference on purpose. Scroll events are
   * dispatched a frame after the offset changed, and a clone's pending event can run BEFORE the
   * master's in the same frame: the clone still holds last frame's offset while the master already
   * moved on, and a comparison against the master would read that as a user scroll backwards.
   *
   * The engine's own writes are the common case - three per scroll frame - and an in-range write
   * lands on the ledger, so it returns before any geometry read. Two things can put the holder a
   * little off the ledger without a user touching it, and both are resolved to no drift: a zoomed
   * page stores a fraction of a pixel for an integer write, which the tolerance absorbs, and a write
   * made while the master sat past the clone's momentary range is clamped by the browser, which the
   * range measure absorbs. The clamped offset is handed back to the ledger so the next event on that
   * holder returns early instead of measuring the range again. A corrective write below re-applies
   * the ledger's own value, so the ledger stays true through it.
   *
   * @param {Event} event The scroll event object.
   */
  #onCloneScroll(event: Event) {
    const holder = event.currentTarget;

    if (!isHTMLElement(holder)) {
      return;
    }

    const current = { top: holder.scrollTop, left: holder.scrollLeft };
    const target = this.#deps.getCloneScrollTarget(holder);

    if (matchesCloneScrollTarget(current, target)) {
      return;
    }

    const { geometryReader } = this.#deps;
    const drift = measureCloneScrollDrift(
      current,
      { maxTop: geometryReader.getMaximumScrollTop(holder), maxLeft: geometryReader.getMaximumScrollLeft(holder) },
      target,
    );

    if (drift.driftTop === 0 && drift.driftLeft === 0) {
      this.#deps.recordClampedCloneScrollTarget(holder, { top: drift.expectedTop, left: drift.expectedLeft });

      return;
    }

    if (drift.driftTop !== 0) {
      holder.scrollTop = drift.expectedTop;
      this.#deps.scrollVertically(drift.driftTop);
    }
    if (drift.driftLeft !== 0) {
      holder.scrollLeft = drift.expectedLeft;
      this.#deps.scrollHorizontally(drift.driftLeft);
    }
  }

  /**
   * Key down listener.
   *
   * @param {KeyboardEvent} event The keyboard event object.
   */
  #onKeyDown(event: KeyboardEvent) {
    this.#keyPressed = isKey(event.keyCode, 'ARROW_UP|ARROW_RIGHT|ARROW_DOWN|ARROW_LEFT');
  }

  /**
   * Key up listener.
   */
  #onKeyUp() {
    this.#keyPressed = false;
  }

  /**
   * Translate wheel event into scroll event and sync scroll overlays position.
   *
   * @param {WheelEvent} event The mouse event object.
   * @returns {boolean}
   */
  #translateMouseWheelToScroll(event: WheelEvent) {
    // Chromium and Safari never convert Shift + wheel on macOS (the OS converts a mouse wheel before the
    // event, a trackpad swipe stays vertical), so there the gesture keeps scrolling the rows.
    const { deltaX, deltaY } = resolveWheelDeltas(event, this.#browserLineHeight, !isMacOS());

    const isScrollVerticallyPossible = this.#deps.scrollVertically(deltaY);
    const isScrollHorizontallyPossible = this.#deps.scrollHorizontally(deltaX);

    return isScrollVerticallyPossible || isScrollHorizontallyPossible;
  }

  /**
   * Retrieve the browser line height, used to convert line-based wheel deltas into pixels.
   *
   * @returns {number}
   */
  #computeBrowserLineHeight(): number {
    const { rootDocument, geometryReader } = this.#deps;
    const computedStyle = geometryReader.getComputedStyle(rootDocument.body);
    /**
     * Sometimes `line-height` might be set to 'normal'. In that case, a default `font-size` should be multiplied by roughly 1.2.
     * Https://developer.mozilla.org/pl/docs/Web/CSS/line-height#Values.
     */
    const lineHeight = parseInt(computedStyle.lineHeight, 10);
    const lineHeightFalback = parseInt(computedStyle.fontSize, 10) * 1.2;

    return lineHeight || lineHeightFalback;
  }
}
