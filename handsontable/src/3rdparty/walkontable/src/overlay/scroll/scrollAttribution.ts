import { isHTMLElement } from '../../../../../helpers/dom/element';
import type EventManager from '../../../../../eventManager';

/**
 * The keys a browser scrolls a focused scroll container with when no listener cancels them.
 */
const NATIVE_SCROLL_KEYS = new Set([
  'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ', 'Spacebar',
]);

/**
 * What a pointer press tells the attribution.
 */
export interface PointerPress {
  /**
   * The press landed on the scroll container itself and not on its content: a native scrollbar.
   */
  onScroller: boolean;
  /**
   * The press can start the browser's autoscroll mode (the middle button).
   */
  startsAutoscroll: boolean;
}

/**
 * Tells a scroll the grid can explain from one it cannot (the browser scrolled the grid on its own,
 * which is what a screen reader's reading cursor does). It reads no clock: the verdict comes from the
 * scroll position, from input states that have a start and an end event, and from the order of events.
 * It holds no DOM reference either; the listeners that feed it are bound by {@link bindScrollAttribution}.
 *
 * A scroll is attributed when one of these holds:
 * - the position equals the last position the engine or core wrote (the ledger). A wheel step in a grid
 *   an element scrolls is such a write, and so is every keyboard and API scroll, and every step of a
 *   scrollbar proxy, which the engine copies into the holder. One kind of write is not the engine's own
 *   decision: the engine forwards the scroll of another scroll container (a frozen overlay's holder) to
 *   the element that scrolls the rows. That entry carries the verdict of the scroll it forwards (see
 *   `classifySourceScroll()`), so a forwarded scroll that no input explains stays unexplained;
 * - a pointer is held down on the grid, or a touch is on it;
 * - the browser's autoscroll mode was started on the grid and no input has ended it;
 * - a gesture is open: the scroll follows a released scrollbar, a lifted touch that had moved, a pointer
 *   the browser took over for a pan, or a key the browser scrolls with itself. The gesture closes on
 *   `scrollend`, and at the start of the next input. A browser without `scrollend` closes it only at the
 *   start of the next input, so the scrolls in between count as the user's.
 *
 * @class ScrollAttribution
 */
export class ScrollAttribution {
  /**
   * The last vertical scroll position the engine or core wrote, `null` once a scroll moved off it, with
   * the verdict a scroll to it gets: `true` for a write the engine or core decided, the verdict of the
   * origin for a write that forwards another container's scroll.
   *
   * @type {{ position: number, attributed: boolean } | null}
   */
  #written: { position: number, attributed: boolean } | null = null;

  /**
   * The vertical positions the engine or core wrote on the scroll containers whose scroll the engine
   * forwards, by container. An entry lasts until the container's next classified scroll.
   *
   * @type {WeakMap<object, number>}
   */
  #sourceWrites = new WeakMap<object, number>();

  /**
   * Whether a pointer is held down on the grid.
   *
   * @type {boolean}
   */
  #pointerHeld = false;

  /**
   * Whether the held pointer was pressed on the scroll container itself (a native scrollbar).
   *
   * @type {boolean}
   */
  #pointerOnScroller = false;

  /**
   * Whether a touch is on the grid.
   *
   * @type {boolean}
   */
  #touchActive = false;

  /**
   * Whether the touch on the grid has moved.
   *
   * @type {boolean}
   */
  #touchMoved = false;

  /**
   * Whether the browser's autoscroll mode may be running.
   *
   * @type {boolean}
   */
  #autoscroll = false;

  /**
   * Whether the scrolls that follow still belong to an input that has ended.
   *
   * @type {boolean}
   */
  #gestureOpen = false;

  /**
   * The verdict the last `scroll` event got when it was dispatched, with the position it was for. A draw
   * can run after the `scrollend` that closed the gesture the scroll belonged to, so the verdict is taken
   * when the event arrives and kept for the draw.
   *
   * @type {{ position: number, attributed: boolean } | null}
   */
  #observedScroll: { position: number, attributed: boolean } | null = null;

  /**
   * Records a vertical scroll position the engine or core wrote and that moved the grid.
   *
   * @param {number} position The position, read back after the write, so a clamped write is recorded as
   * the browser stored it.
   */
  noteEngineWrite(position: number) {
    this.#written = { position, attributed: true };
  }

  /**
   * Records a vertical scroll position the engine wrote to forward the scroll of another scroll
   * container. A scroll to it gets the verdict of the scroll it forwards.
   *
   * @param {number} position The position, read back after the write.
   * @param {boolean} originAttributed The verdict `classifySourceScroll()` gave the forwarded scroll.
   */
  noteForwardedWrite(position: number, originAttributed: boolean) {
    this.#written = { position, attributed: originAttributed };
  }

  /**
   * Records a vertical scroll position the engine or core wrote on a scroll container whose scroll the
   * engine forwards (core scrolls a frozen cell into view), so the scroll event that follows is not
   * taken for the browser's own.
   *
   * @param {object} source The scroll container.
   * @param {number} position The position, read back after the write.
   */
  noteSourceWrite(source: object, position: number) {
    this.#sourceWrites.set(source, position);
  }

  /**
   * Drops the position recorded for a scroll container: it sits where its scroll events are measured
   * from, so no write of the engine or core is waiting for its scroll event.
   *
   * @param {object} source The scroll container.
   */
  forgetSourceWrite(source: object) {
    this.#sourceWrites.delete(source);
  }

  /**
   * Classifies a scroll of a container whose scroll the engine forwards, by the rules a scroll of the
   * rows gets: the position the engine or core wrote on that container, or an input state. The
   * container's recorded position is spent.
   *
   * @param {object} source The scroll container that was scrolled.
   * @param {number} position The vertical scroll position it was scrolled to.
   * @returns {boolean} `true` when the scroll is attributed to a write or an input the grid can see.
   */
  classifySourceScroll(source: object, position: number): boolean {
    const written = this.#sourceWrites.get(source);

    this.#sourceWrites.delete(source);

    return (written !== undefined && Math.abs(position - written) < 1) || this.#isInputOpen();
  }

  /**
   * Records a pointer pressed on the grid.
   *
   * @param {PointerPress} press Where the press landed and what it can start.
   */
  notePointerDown(press: PointerPress) {
    this.#startInput();
    this.#pointerHeld = true;
    this.#pointerOnScroller = press.onScroller;
    this.#autoscroll = press.startsAutoscroll;
  }

  /**
   * Records the pointer's release. A released scrollbar leaves a gesture open: the track animates after
   * the release.
   */
  notePointerUp() {
    if (this.#pointerHeld) {
      this.#gestureOpen = this.#gestureOpen || this.#pointerOnScroller;
      this.#pointerHeld = false;
      this.#pointerOnScroller = false;
    }
  }

  /**
   * Records a pointer the browser took away from the page, which is how a pan starts.
   */
  notePointerCancel() {
    if (this.#pointerHeld) {
      this.#gestureOpen = true;
      this.#pointerHeld = false;
      this.#pointerOnScroller = false;
    }
  }

  /**
   * Records a touch placed on the grid.
   */
  noteTouchStart() {
    if (!this.#touchActive) {
      this.#startInput();
      this.#touchActive = true;
      this.#touchMoved = false;
    }
  }

  /**
   * Records a touch moving over the grid.
   */
  noteTouchMove() {
    if (this.#touchActive) {
      this.#touchMoved = true;
    }
  }

  /**
   * Records the last touch leaving the grid. A touch that moved leaves a gesture open: the momentum
   * follows it.
   */
  noteTouchEnd() {
    if (this.#touchActive) {
      this.#gestureOpen = this.#gestureOpen || this.#touchMoved;
      this.#touchActive = false;
      this.#touchMoved = false;
    }
  }

  /**
   * Records a key press.
   *
   * @param {boolean} scrollsNatively Whether the browser scrolls the grid with this key itself: a scroll
   * key that no listener canceled, pressed outside an editable element.
   */
  noteKeyDown(scrollsNatively: boolean) {
    this.#startInput();
    this.#gestureOpen = scrollsNatively;
  }

  /**
   * Records the browser's `scrollend`: the gesture is over, so the next scroll needs its own cause.
   */
  noteScrollEnd() {
    this.#gestureOpen = false;
  }

  /**
   * Records a `scroll` event of the element that scrolls the rows, and classifies it at once.
   *
   * @param {number} position The vertical scroll position the event reports.
   */
  noteScroll(position: number) {
    this.#observedScroll = { position, attributed: this.isScrollAttributedToInput(position) };
  }

  /**
   * Tells whether a scroll to the given position would be attributed to an input the grid can see.
   * Changes no state.
   *
   * @param {number} position The vertical scroll position.
   * @returns {boolean}
   */
  isScrollAttributedToInput(position: number): boolean {
    if (this.#written !== null && this.#matchesWrittenPosition(position)) {
      return this.#written.attributed;
    }

    return this.#isInputOpen();
  }

  /**
   * Classifies the scroll a draw found. It takes the verdict the `scroll` event for that position got,
   * and classifies the position itself when the draw runs before the event (a draw in the task of the
   * engine's own write). A scroll that left the position the engine wrote spends that entry, so a later
   * scroll that happens to land on it again is not taken for the engine's.
   *
   * @param {number} position The vertical scroll position.
   * @returns {boolean} `true` when the scroll is attributed to an input the grid can see.
   */
  consumeScroll(position: number): boolean {
    const observed = this.#observedScroll;
    const attributed = observed !== null && Math.abs(observed.position - position) < 1 ?
      observed.attributed : this.isScrollAttributedToInput(position);

    this.#observedScroll = null;

    if (!this.#matchesWrittenPosition(position)) {
      this.#written = null;
    }

    return attributed;
  }

  /**
   * Whether the position is the one the engine wrote. A zoomed page stores a fraction of a pixel for an
   * integer write, so a difference below one pixel is no difference.
   *
   * @param {number} position The vertical scroll position.
   * @returns {boolean}
   */
  #matchesWrittenPosition(position: number): boolean {
    return this.#written !== null && Math.abs(position - this.#written.position) < 1;
  }

  /**
   * Whether an input state explains a scroll that arrives now: a held pointer, a touch, the autoscroll
   * mode, or an open gesture.
   *
   * @returns {boolean}
   */
  #isInputOpen(): boolean {
    return this.#pointerHeld || this.#touchActive || this.#autoscroll || this.#gestureOpen;
  }

  /**
   * Ends what the previous input left behind: a new input starts.
   */
  #startInput() {
    this.#gestureOpen = false;
    this.#autoscroll = false;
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
 * Whether the element takes text input, so a scroll key pressed in it edits or moves a caret.
 *
 * @param {EventTarget | null} target The event target.
 * @returns {boolean}
 */
function isEditableTarget(target: EventTarget | null): boolean {
  return isHTMLElement(target) &&
    (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.nodeName));
}

/**
 * Binds the DOM listeners that feed a {@link ScrollAttribution}. All of them are passive and none reads
 * layout. They sit on the document: a pointer can be released outside the grid, a key press is dispatched
 * to the focused element, and the element that scrolls the rows can be an ancestor of the grid.
 *
 * @param {ScrollAttribution} attribution The attribution to feed.
 * @param {ScrollAttributionBinding} binding The event manager and the elements to listen on.
 */
export function bindScrollAttribution(attribution: ScrollAttribution, binding: ScrollAttributionBinding) {
  const { eventManager, rootDocument, rootElement, getVerticalScrollOwner } = binding;
  const capture = { passive: true, capture: true };
  const isOnGrid = (target: EventTarget | null) => {
    const owner = getVerticalScrollOwner();

    return isHTMLElement(target) &&
      (rootElement.contains(target) || (isHTMLElement(owner) && owner.contains(target)));
  };
  const onTouchEnd = (event: TouchEvent) => {
    if (event.touches.length === 0) {
      attribution.noteTouchEnd();
    }
  };

  eventManager.addEventListener(rootDocument, 'touchstart', (event: TouchEvent) => {
    if (isOnGrid(event.target)) {
      attribution.noteTouchStart();
    }
  }, capture);
  eventManager.addEventListener(rootDocument, 'touchmove', () => attribution.noteTouchMove(), capture);
  eventManager.addEventListener(rootDocument, 'touchend', onTouchEnd, capture);
  eventManager.addEventListener(rootDocument, 'touchcancel', onTouchEnd, capture);
  eventManager.addEventListener(rootDocument, 'pointerdown', (event: PointerEvent) => {
    if (event.pointerType !== 'touch' && isOnGrid(event.target)) {
      attribution.notePointerDown({
        onScroller: event.target === getVerticalScrollOwner(),
        startsAutoscroll: event.button === 1,
      });
    }
  }, capture);
  eventManager.addEventListener(rootDocument, 'pointermove', (event: PointerEvent) => {
    if (event.buttons === 0 && event.pointerType !== 'touch') {
      attribution.notePointerUp();
    }
  }, capture);
  eventManager.addEventListener(rootDocument, 'pointerup', (event: PointerEvent) => {
    if (event.pointerType !== 'touch') {
      attribution.notePointerUp();
    }
  }, capture);
  eventManager.addEventListener(rootDocument, 'pointercancel', (event: PointerEvent) => {
    if (event.pointerType !== 'touch') {
      attribution.notePointerCancel();
    }
  }, capture);
  eventManager.addEventListener(rootDocument, 'keydown', (event: KeyboardEvent) => {
    attribution.noteKeyDown(
      !event.defaultPrevented &&
      NATIVE_SCROLL_KEYS.has(event.key) &&
      isOnGrid(event.target) &&
      !isEditableTarget(event.target)
    );
  }, { passive: true });
  eventManager.addEventListener(rootDocument, 'scroll', (event: Event) => {
    const owner = getVerticalScrollOwner();

    if (event.target === owner && isHTMLElement(owner)) {
      attribution.noteScroll(owner.scrollTop);
    }
  }, capture);
  eventManager.addEventListener(rootDocument, 'scrollend', (event: Event) => {
    if (event.target === getVerticalScrollOwner()) {
      attribution.noteScrollEnd();
    }
  }, capture);
}
