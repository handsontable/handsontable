import { isHTMLElement } from '../../../../../helpers/dom/element';
import type EventManager from '../../../../../eventManager';

/**
 * How long after an input event (a key press, a wheel step, a released pointer or touch) a scroll
 * still counts as its consequence, in milliseconds. A browser dispatches the `scroll` event on the
 * frame after the input, so the window only has to cover a few slow frames.
 */
export const INPUT_ATTRIBUTION_WINDOW = 200;

/**
 * How long after an attributed scroll the next scroll still counts as part of the same gesture, in
 * milliseconds. It carries a smooth scroll and a touch momentum, whose frames follow each other
 * without a new input event. A `scrollend` event ends the gesture earlier where the browser has it.
 */
export const SCROLL_CHAIN_WINDOW = 150;

/**
 * How long a scroll position the engine wrote stays attributed while no draw has consumed it, in
 * milliseconds.
 */
export const ENGINE_WRITE_WINDOW = 500;

/**
 * Tells a scroll the grid can explain (an input event or a scroll position the engine wrote) from
 * one it cannot (the browser scrolled the grid on its own, which is what a screen reader's reading
 * cursor does). Holds no DOM reference: the listeners that feed it are bound by
 * {@link bindScrollAttribution}, so the rule can be replaced or tested with a clock alone.
 *
 * The rule, in order:
 * - a pointer or a touch held down on the grid attributes every scroll until it is released;
 * - a scroll position the engine wrote since the last consumed scroll attributes the next one;
 * - an input event attributes a scroll that follows it within {@link INPUT_ATTRIBUTION_WINDOW};
 * - an attributed scroll attributes the scrolls that follow it within {@link SCROLL_CHAIN_WINDOW},
 *   until a `scrollend` event.
 *
 * @class ScrollAttribution
 */
export class ScrollAttribution {
  /**
   * The clock, in milliseconds.
   *
   * @type {Function}
   */
  readonly #now: () => number;

  /**
   * The time of the last input event.
   *
   * @type {number}
   */
  #lastInputAt = -Infinity;

  /**
   * The time of the last scroll position the engine wrote and no scroll has consumed yet.
   *
   * @type {number}
   */
  #engineWriteAt = -Infinity;

  /**
   * The time of the last scroll that was attributed, while its gesture is still open.
   *
   * @type {number}
   */
  #gestureScrollAt = -Infinity;

  /**
   * Whether a pointer is held down on the grid.
   *
   * @type {boolean}
   */
  #pointerHeld = false;

  /**
   * Whether a touch is held down on the grid.
   *
   * @type {boolean}
   */
  #touchHeld = false;

  /**
   * @param {Function} now The clock, in milliseconds.
   */
  constructor(now: () => number) {
    this.#now = now;
  }

  /**
   * Records an input event that can scroll the grid: a key press or a wheel step.
   */
  noteInput() {
    this.#lastInputAt = this.#now();
  }

  /**
   * Records a pointer pressed on the grid (a native scrollbar drag starts this way).
   */
  notePointerDown() {
    this.#pointerHeld = true;
  }

  /**
   * Records the pointer's release. The release counts as an input, so the scroll it leaves behind
   * is still attributed.
   */
  notePointerUp() {
    if (this.#pointerHeld) {
      this.#pointerHeld = false;
      this.noteInput();
    }
  }

  /**
   * Records a touch placed on, or moved over, the grid.
   */
  noteTouchStart() {
    this.#touchHeld = true;
  }

  /**
   * Records the last touch leaving the grid. The momentum that follows is carried by the scroll
   * chain.
   */
  noteTouchEnd() {
    if (this.#touchHeld) {
      this.#touchHeld = false;
      this.noteInput();
    }
  }

  /**
   * Records a scroll position the engine or core wrote itself, and that moved the grid.
   */
  noteEngineWrite() {
    this.#engineWriteAt = this.#now();
  }

  /**
   * Records the browser's `scrollend`: the gesture is over, so the next scroll needs its own cause.
   */
  noteScrollEnd() {
    this.#gestureScrollAt = -Infinity;
  }

  /**
   * Tells whether a scroll observed now would be attributed to an input the grid can see. Changes
   * no state.
   *
   * @returns {boolean}
   */
  isScrollAttributedToInput(): boolean {
    const now = this.#now();

    return this.#pointerHeld ||
      this.#touchHeld ||
      now - this.#engineWriteAt <= ENGINE_WRITE_WINDOW ||
      now - this.#lastInputAt <= INPUT_ATTRIBUTION_WINDOW ||
      now - this.#gestureScrollAt <= SCROLL_CHAIN_WINDOW;
  }

  /**
   * Classifies a scroll that was just observed, and consumes what explained it: the engine's write
   * is spent, and an attributed scroll opens (or extends) the gesture the following scrolls chain to.
   *
   * @returns {boolean} `true` when the scroll is attributed to an input the grid can see.
   */
  consumeScroll(): boolean {
    const attributed = this.isScrollAttributedToInput();

    this.#engineWriteAt = -Infinity;
    this.#gestureScrollAt = attributed ? this.#now() : -Infinity;

    return attributed;
  }
}

/**
 * What {@link bindScrollAttribution} needs from the engine.
 */
export interface ScrollAttributionBinding {
  eventManager: EventManager;
  rootDocument: Document;
  rootElement: HTMLElement;
  getVerticalScrollOwner: () => HTMLElement | Window;
}

/**
 * Binds the DOM listeners that feed a {@link ScrollAttribution}. All of them are passive and none
 * reads layout. The key and release listeners sit on the document, because a key press is
 * dispatched to the focused element and a pointer can be released outside the grid.
 *
 * @param {ScrollAttribution} attribution The attribution to feed.
 * @param {ScrollAttributionBinding} binding The event manager and the elements to listen on.
 */
export function bindScrollAttribution(attribution: ScrollAttribution, binding: ScrollAttributionBinding) {
  const { eventManager, rootDocument, rootElement, getVerticalScrollOwner } = binding;
  const passive = { passive: true, capture: true };
  const onTouchEnd = (event: TouchEvent) => {
    if (event.touches.length === 0) {
      attribution.noteTouchEnd();
    }
  };

  eventManager.addEventListener(rootElement, 'wheel', () => attribution.noteInput(), passive);
  eventManager.addEventListener(rootElement, 'touchstart', () => attribution.noteTouchStart(), passive);
  eventManager.addEventListener(rootElement, 'touchmove', () => attribution.noteTouchStart(), passive);
  eventManager.addEventListener(rootDocument, 'touchend', onTouchEnd, passive);
  eventManager.addEventListener(rootDocument, 'touchcancel', onTouchEnd, passive);
  eventManager.addEventListener(rootElement, 'pointerdown', (event: PointerEvent) => {
    if (event.pointerType !== 'touch') {
      attribution.notePointerDown();
    }
  }, passive);
  eventManager.addEventListener(rootElement, 'pointermove', (event: PointerEvent) => {
    if (event.buttons === 0) {
      attribution.notePointerUp();
    }
  }, passive);
  eventManager.addEventListener(rootDocument, 'pointerup', () => attribution.notePointerUp(), passive);
  eventManager.addEventListener(rootDocument, 'pointercancel', () => attribution.notePointerUp(), passive);
  eventManager.addEventListener(rootDocument, 'keydown', () => attribution.noteInput(), passive);
  eventManager.addEventListener(rootDocument, 'scrollend', (event: Event) => {
    const owner = getVerticalScrollOwner();
    const target = event.target;

    if (target === owner || (!isHTMLElement(owner) && target === rootDocument)) {
      attribution.noteScrollEnd();
    }
  }, passive);
}
