import type EventManager from '../eventManager';
import type { CancelReason, DragInputKind } from './types';

/**
 * What `bindCancelTriggers` needs.
 */
export interface CancelTriggerOptions {
  /**
   * The document of the grid.
   */
  rootDocument: Document;
  /**
   * The window of the grid.
   */
  rootWindow: Window;
  /**
   * The event manager the listeners belong to.
   */
  eventManager: EventManager;
  /**
   * The input kind of the session.
   */
  kind: DragInputKind;
  /**
   * The `pointerId` or `Touch.identifier` of the session, `null` for a mouse press.
   */
  inputId: number | null;
  /**
   * Whether a mouse made the press. Only a mouse session ends on `contextmenu`: a finger or a pen raises it
   * for a long press, which is still part of the gesture.
   */
  isMouseInput: boolean;
  /**
   * Whether Escape also cancels the session before the threshold.
   */
  escapeCancelsPress: boolean;
  /**
   * Whether the Escape that cancels the session is also stopped.
   */
  stopEscapePropagation: boolean;
  /**
   * Tells whether the session has passed its threshold.
   */
  isDragging(): boolean;
  /**
   * Cancels the session.
   */
  cancel(reason: CancelReason): void;
}

/**
 * Adds the listeners that cancel a session: Escape (after the threshold, or also before it with
 * `escapeCancelsPress`), the browser's context menu (a mouse session only, pressed and dragging), the window
 * losing the focus, and the loss of the session's input: `pointercancel` of its own `pointerId` for a pointer
 * session, `pointercancel` of a mouse pointer for a mouse session, and `touchcancel` of its own touch for
 * a touch session. Escape is read in the capture phase of the window, before any listener on the document, so a
 * page listener that stops the key cannot keep a drag running, and not through the shortcut manager, which runs
 * only while the grid listens. The cancelling Escape is prevented, and stopped too with
 * `stopEscapePropagation`. The `contextmenu` event is
 * neither prevented nor stopped, so the native menu and the grid's own context menu still open: the native menu
 * takes the Escape and the release that would otherwise end the session.
 *
 * @param {CancelTriggerOptions} options What the triggers need.
 * @returns {Array<Function>} The functions that remove the listeners.
 */
export function bindCancelTriggers(options: CancelTriggerOptions): Array<() => void> {
  const { rootDocument, rootWindow, eventManager, kind, inputId } = options;

  const removers = [
    eventManager.addEventListener<KeyboardEvent>(rootWindow, 'keydown', (event) => {
      if (event.key !== 'Escape' || (!options.escapeCancelsPress && !options.isDragging())) {
        return;
      }

      event.preventDefault();

      if (options.stopEscapePropagation) {
        event.stopPropagation();
      }

      options.cancel('escape');
    }, true),
    eventManager.addEventListener(rootWindow, 'blur', (event) => {
      if (event.target === rootWindow) {
        options.cancel('blur');
      }
    }),
  ];

  if (options.isMouseInput) {
    removers.push(
      eventManager.addEventListener(rootDocument, 'contextmenu', () => {
        options.cancel('contextmenu');
      }, true),
    );
  }

  if (kind !== 'touch') {
    removers.push(
      eventManager.addEventListener<PointerEvent>(rootDocument, 'pointercancel', (event) => {
        const isOwnPointer = kind === 'pointer' ? event.pointerId === inputId : event.pointerType === 'mouse';

        if (isOwnPointer) {
          options.cancel('pointercancel');
        }
      }, true),
    );
  } else {
    removers.push(
      eventManager.addEventListener<TouchEvent>(rootDocument, 'touchcancel', (event) => {
        if (Array.from(event.changedTouches).some(touch => touch.identifier === inputId)) {
          options.cancel('pointercancel');
        }
      }, true),
    );
  }

  return removers;
}

/**
 * The keys that, pressed alone, do not end the wait for the release click.
 */
const MODIFIER_KEYS = new Set(['Shift', 'Control', 'Alt', 'AltGraph', 'Meta']);

/**
 * Swallows the next `click` on the document, so a drag cancelled while the button is still down cannot
 * finish on the click of its release. The wait ends without swallowing anything on the next press or key press
 * (not an autorepeat, and not a modifier key alone, which the hand still holding the button can press),
 * on a `focusin` that `endsOnFocusIn` accepts, and on the first `mousemove` or `pointermove` with no button down
 * (the button was released where the document did not see it), so a later click, also one the keyboard or an
 * assistive technology makes, is left alone. The key press is read on the window, where the Escape cancel is
 * read, so the Escape that armed the wait does not end it.
 *
 * @param {EventManager} eventManager The event manager the listeners belong to.
 * @param {Document} rootDocument The document of the grid.
 * @param {Window} rootWindow The window of the grid.
 * @param {Function|null} endsOnFocusIn Tells whether a `focusin` ends the wait, or `null` when none does.
 * @returns {Function} A function that ends the wait.
 */
export function swallowNextClick(
  eventManager: EventManager,
  rootDocument: Document,
  rootWindow: Window,
  endsOnFocusIn: ((event: FocusEvent) => boolean) | null,
): () => void {
  const removers: Array<() => void> = [];
  const stop = () => removers.splice(0).forEach(remove => remove());
  const stopWhenNoButton = (event: MouseEvent) => {
    if (event.buttons === 0) {
      stop();
    }
  };
  const stopOnKey = (event: KeyboardEvent) => {
    if (!event.repeat && !MODIFIER_KEYS.has(event.key)) {
      stop();
    }
  };
  const stopOnFocusIn = (event: FocusEvent) => {
    if (endsOnFocusIn?.(event)) {
      stop();
    }
  };

  removers.push(
    eventManager.addEventListener<MouseEvent>(rootDocument, 'click', (event) => {
      stop();
      event.stopImmediatePropagation();
      event.preventDefault();
    }, true),
    eventManager.addEventListener(rootDocument, 'pointerdown', stop, true),
    eventManager.addEventListener(rootDocument, 'mousedown', stop, true),
    eventManager.addEventListener(rootDocument, 'touchstart', stop, true),
    eventManager.addEventListener<KeyboardEvent>(rootWindow, 'keydown', stopOnKey, true),
    eventManager.addEventListener<FocusEvent>(rootDocument, 'focusin', stopOnFocusIn, true),
    eventManager.addEventListener<MouseEvent>(rootDocument, 'mousemove', stopWhenNoButton, true),
    eventManager.addEventListener<MouseEvent>(rootDocument, 'pointermove', stopWhenNoButton, true),
  );

  return stop;
}
