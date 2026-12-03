import type EventManager from '../eventManager';
import { getComposedEventTargetEl, getParentWindow } from '../helpers/dom/element';
import { bindCancelTriggers } from './triggers';
import type { CancelReason, DragEvent, DragInputKind, DragOptions, DragSession } from './types';

/**
 * What a session needs from the controller that created it.
 */
export interface SessionEnvironment {
  /**
   * The document of the grid.
   */
  rootDocument: Document;
  /**
   * The window of the grid.
   */
  rootWindow: Window;
  /**
   * The event manager the session's listeners belong to.
   */
  eventManager: EventManager;
  /**
   * Called once when the session settles, before the owner's callback runs.
   */
  onSettle(session: Session, cancelReason: CancelReason | null, wasDragging: boolean): void;
}

type SessionState = 'pressed' | 'dragging' | 'settled';

/**
 * Tells which kind of input started a press, or `null` for an event that cannot start one. The event type
 * decides, so an event from another realm (an iframe) is read the same way.
 *
 * @param {Event} event The press event.
 * @returns {string|null}
 */
export function getInputKind(event: DragEvent): DragInputKind | null {
  switch (event.type) {
    case 'mousedown':
      return 'mouse';
    case 'pointerdown':
      return 'pointer';
    case 'touchstart':
      return 'touch';
    default:
      return null;
  }
}

/**
 * Tells whether a press event comes from the primary button of the primary pointer.
 *
 * @param {Event} event The press event.
 * @param {string} kind The input kind of the event.
 * @returns {boolean}
 */
export function isPrimaryPress(event: DragEvent, kind: DragInputKind): boolean {
  if ('changedTouches' in event) {
    return kind === 'touch' && event.changedTouches.length > 0;
  }

  if (kind === 'pointer' && 'isPrimary' in event && !event.isPrimary) {
    return false;
  }

  return event.button === 0;
}

/**
 * The state of one press, from `press()` to its settle. It owns every listener of the press and
 * removes them all when it settles.
 */
export class Session implements DragSession {
  /**
   * The owner of the drag.
   */
  readonly owner: object;
  /**
   * What the owner passed to `press()`.
   */
  #options: DragOptions;
  /**
   * What the session needs from the controller.
   */
  #env: SessionEnvironment;
  /**
   * The kind of input that started the press.
   */
  #kind: DragInputKind;
  /**
   * The `pointerId` of a pointer press, or the `Touch.identifier` of a touch press. `null` for a mouse press.
   */
  #inputId: number | null;
  /**
   * The press point, in client coordinates.
   */
  #startX: number;
  /**
   * The press point, in client coordinates.
   */
  #startY: number;
  /**
   * The element the press landed on, resolved through the shadow tree. The pointer is captured on it.
   */
  #pressTarget: HTMLElement | null;
  /**
   * The element that holds the pointer capture, or `null`.
   */
  #captureElement: HTMLElement | null = null;
  /**
   * Whether a mouse made the press: a mouse session, or a pointer session of a mouse pointer.
   */
  #isMouseInput: boolean;
  /**
   * Where the session is in its cycle.
   */
  #state: SessionState = 'pressed';
  /**
   * Functions that remove the listeners of the session.
   */
  #removers: Array<() => void> = [];

  /**
   * @param {SessionEnvironment} env What the session needs from the controller.
   * @param {Event} pressEvent The event that started the press.
   * @param {string} kind The input kind of the press.
   * @param {DragOptions} options What the owner passed to `press()`.
   */
  constructor(env: SessionEnvironment, pressEvent: DragEvent, kind: DragInputKind, options: DragOptions) {
    this.owner = options.owner;
    this.#env = env;
    this.#kind = kind;
    this.#options = options;
    this.#pressTarget = getComposedEventTargetEl(pressEvent);
    this.#inputId = readInputId(pressEvent);
    this.#isMouseInput = kind === 'mouse' ||
      (kind === 'pointer' && (pressEvent as PointerEvent).pointerType === 'mouse');

    const point = this.#readPoint(pressEvent) ?? { x: 0, y: 0 };

    this.#startX = point.x;
    this.#startY = point.y;
  }

  /**
   * `true` once the pointer has passed the threshold.
   *
   * @returns {boolean}
   */
  get started(): boolean {
    return this.#state === 'dragging';
  }

  /**
   * `true` until the session settles.
   *
   * @returns {boolean}
   */
  get isActive(): boolean {
    return this.#state !== 'settled';
  }

  /**
   * The kind of input that started the press.
   *
   * @returns {string}
   */
  get kind(): DragInputKind {
    return this.#kind;
  }

  /**
   * `true` when the controller delivers the moves and the release (`trackMove` is not `false`).
   *
   * @returns {boolean}
   */
  get tracksMoves(): boolean {
    return this.#options.trackMove !== false;
  }

  /**
   * Adds the listeners of the session: the release on every reachable parent frame document, and the
   * cancel triggers. The moves and the release in the grid's own document reach the session through the
   * controller's permanent listeners.
   */
  listen(): void {
    const { rootDocument, eventManager } = this.#env;
    const kind = this.#kind;

    if (this.tracksMoves && kind !== 'touch') {
      this.#listenParentFrames(`${kind}up`);
    }

    this.#removers.push(...bindCancelTriggers({
      rootDocument,
      rootWindow: this.#env.rootWindow,
      eventManager,
      kind,
      inputId: this.#inputId,
      isMouseInput: this.#isMouseInput,
      escapeCancelsPress: this.#options.escapeCancelsPress === true,
      stopEscapePropagation: this.#options.stopEscapePropagation === true,
      isDragging: () => this.#state === 'dragging',
      cancel: reason => this.cancel(reason),
    }));
  }

  /**
   * Feeds a move to the session.
   *
   * @param {Event} event The move event.
   */
  move(event: DragEvent): void {
    if (this.#state === 'settled') {
      return;
    }

    if (this.#state === 'pressed') {
      if (!this.#hasPassedThreshold(event)) {
        if (this.isActive) {
          this.#options.onPressMove?.(event);
        }

        return;
      }

      if (!this.isActive) {
        return;
      }

      this.#state = 'dragging';
      this.#capture();
      this.#options.onStart?.(event);

      if (this.#state !== 'dragging') {
        return;
      }
    }

    this.#options.onMove?.(event);
  }

  /**
   * Feeds the release to the session.
   *
   * @param {Event} event The release event.
   */
  release(event: DragEvent): void {
    if (this.#state === 'settled') {
      return;
    }

    const wasDragging = this.#state === 'dragging';

    this.#settle(null);

    if (wasDragging) {
      this.#options.onRelease(event);
    } else {
      this.#options.onClick?.(event);
    }
  }

  /**
   * Ends the session without a release.
   *
   * @param {string} reason Why the drag ends.
   * @returns {boolean} `true` when the session was still active.
   */
  cancel(reason: CancelReason): boolean {
    if (this.#state === 'settled') {
      return false;
    }

    this.#settle(reason);
    this.#releaseCapture();
    this.#options.onCancel(reason);

    return true;
  }

  /**
   * Marks the session settled, removes its listeners and tells the controller.
   *
   * @param {string|null} cancelReason The reason of a cancel, or `null` for a release.
   */
  #settle(cancelReason: CancelReason | null): void {
    const wasDragging = this.#state === 'dragging';

    this.#state = 'settled';
    this.#removers.splice(0).forEach(remove => remove());
    this.#env.onSettle(this, cancelReason, wasDragging);
  }

  /**
   * Adds a release listener to the document of every parent frame the grid can reach, so a release
   * outside the grid's own frame still ends the drag.
   *
   * @param {string} releaseName The release event name.
   */
  #listenParentFrames(releaseName: string): void {
    let frame = getParentWindow(this.#env.rootWindow);

    while (frame) {
      try {
        this.#removers.push(
          this.#env.eventManager.addEventListener<DragEvent>(frame.document, releaseName, this.handleTrackedRelease)
        );
        frame = getParentWindow(frame);

      } catch {
        frame = null;
      }
    }
  }

  /**
   * Captures the pointer on the pressed element, when the owner asked for it.
   */
  #capture(): void {
    const target = this.#pressTarget;

    if (!this.#options.capture || this.#kind !== 'pointer' || this.#inputId === null || !target) {
      return;
    }

    try {
      target.setPointerCapture(this.#inputId);

    } catch {
      return;
    }

    this.#captureElement = target;
    this.#removers.push(
      this.#env.eventManager.addEventListener<PointerEvent>(target, 'lostpointercapture', this.#onLostCapture)
    );
  }

  /**
   * Gives the pointer capture back, so the events after a cancel reach the elements under the pointer.
   * Runs after the settle removed the `lostpointercapture` listener, so the release does not cancel twice.
   */
  #releaseCapture(): void {
    const element = this.#captureElement;
    const pointerId = this.#inputId;

    this.#captureElement = null;

    if (element && pointerId !== null && element.hasPointerCapture?.(pointerId)) {
      element.releasePointerCapture(pointerId);
    }
  }

  /**
   * Tells whether the pointer is far enough from the press point to start the drag. A threshold function
   * gets the distance from the press point on each axis, in client pixels.
   *
   * @param {Event} event The move event.
   * @returns {boolean}
   */
  #hasPassedThreshold(event: DragEvent): boolean {
    const threshold = this.#options.threshold ?? 0;

    if (typeof threshold !== 'function' && threshold <= 0) {
      return true;
    }

    const point = this.#readPoint(event);

    if (point === null) {
      return false;
    }

    const dx = point.x - this.#startX;
    const dy = point.y - this.#startY;

    if (typeof threshold === 'function') {
      return threshold(dx, dy);
    }

    return Math.hypot(dx, dy) >= threshold;
  }

  /**
   * Reads the client coordinates of the session's input from an event.
   *
   * @param {Event} event The event.
   * @returns {{x: number, y: number}|null}
   */
  #readPoint(event: DragEvent): { x: number; y: number } | null {
    if ('changedTouches' in event) {
      const touch = this.#findTouch(event);

      return touch ? { x: touch.clientX, y: touch.clientY } : null;
    }

    return { x: event.clientX, y: event.clientY };
  }

  /**
   * Finds the session's touch among the changed touches of an event.
   *
   * @param {TouchEvent} event The touch event.
   * @returns {Touch|null}
   */
  #findTouch(event: TouchEvent): Touch | null {
    const touches = event.changedTouches;

    for (let index = 0; index < touches.length; index += 1) {
      const touch = touches[index];

      if (this.#inputId === null || touch.identifier === this.#inputId) {
        return touch;
      }
    }

    return null;
  }

  /**
   * Tells whether an event belongs to the session's input.
   *
   * @param {Event} event The event.
   * @returns {boolean}
   */
  #isOwnInput(event: DragEvent): boolean {
    if ('changedTouches' in event) {
      return this.#findTouch(event) !== null;
    }

    if (this.#kind === 'pointer') {
      return 'pointerId' in event && event.pointerId === this.#inputId;
    }

    return true;
  }

  /**
   * Passes a tracked move of the session's input on. The controller calls it from its permanent move
   * listener.
   *
   * @param {Event} event The move event.
   */
  handleTrackedMove = (event: DragEvent): void => {
    if (this.#isOwnInput(event)) {
      this.move(event);
    }
  };

  /**
   * Passes a tracked release of the session's input on. A mouse release of another button is not one.
   * The controller calls it from its permanent release listener, and the session from its parent frame
   * listeners.
   *
   * @param {Event} event The release event.
   */
  handleTrackedRelease = (event: DragEvent): void => {
    if (!this.#isOwnInput(event)) {
      return;
    }

    if (this.#kind === 'mouse' && 'button' in event && event.button !== 0) {
      return;
    }

    this.release(event);
  };

  /**
   * Tells whether a release event ends the physical press of the session's input. A pointer or a touch
   * release must be of the session's own pointer or touch. A mouse release ends it only when it leaves the
   * primary button up, so the release of another button pressed on top of the held one does not.
   *
   * @param {Event} event The release event.
   * @returns {boolean}
   */
  isOwnRelease(event: DragEvent): boolean {
    if (!this.#isOwnInput(event)) {
      return false;
    }

    if (this.#kind === 'mouse' && 'buttons' in event) {
      return event.buttons % 2 === 0;
    }

    return true;
  }

  /**
   * Cancels the drag when the browser takes the captured pointer away from the captured element. The event
   * bubbles, so a `lostpointercapture` of a child of that element is not one.
   *
   * @param {PointerEvent} event The `lostpointercapture` event.
   */
  #onLostCapture = (event: PointerEvent): void => {
    if (event.pointerId === this.#inputId && event.target === this.#captureElement) {
      this.#captureElement = null;
      this.cancel('lostcapture');
    }
  };
}

/**
 * Reads the `pointerId` of a pointer event or the identifier of the first changed touch.
 *
 * @param {Event} event The press event.
 * @returns {number|null}
 */
function readInputId(event: DragEvent): number | null {
  if ('changedTouches' in event) {
    return event.changedTouches.length > 0 ? event.changedTouches[0].identifier : null;
  }

  return 'pointerId' in event && event.type === 'pointerdown' ? event.pointerId : null;
}
