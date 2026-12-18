import { getComposedEventTargetEl, getDeepActiveElement, getParentWindow } from '../helpers/dom/element';

/**
 * An event listener, used for tracking focus-related and click events necessary for focus management.
 *
 * It also attributes each `focusin` to what caused it. A focus is a keyboard entry while a Tab or Shift+Tab
 * key is down (its `keydown` was the last key event, with no pointer press or window `blur` since), or when
 * it is the first focus after the owner window was without the focus, with no key or pointer press in the
 * page since, and it lands on another element than the one that held the focus then (a Tab from the
 * browser UI or from a frame sends no `keydown` here). Any
 * other focus was moved by something else: a script calling `focus()`, or assistive technology that moves
 * the keyboard focus with its own cursor.
 *
 * @param {Window} ownerWindow Current window object.
 * @param {object} hooks A callback functions.
 * @param {function(Event, boolean)} hooks.onFocus A callback function for focusin events. The second argument
 * says whether the focus is a keyboard entry.
 * @param {function(Event)} hooks.onClick A callback function for click events.
 * @param {function(Event)} hooks.onClickCapture A callback function for click events, run in the capture phase
 * on the window, before the clicked element's own handlers.
 * @param {function(Event)} hooks.onTabKeyDown A callback function for tab key down events.
 * @returns {{mount: function(), unmount: function()}}
 */
export function useEventListener(ownerWindow: Window, hooks: {
  onFocus?: (event: Event, isKeyboardEntry: boolean) => void;
  onClick?: (event: Event) => void;
  onClickCapture?: (event: Event) => void;
  onTabKeyDown?: (event: Event) => void;
} = {}) {
  let mouseDown = false;
  /**
   * Whether the last key event was a Tab or Shift+Tab `keydown`, so that key is still down. It stays set
   * through every focus the press causes: a control may move the focus itself in its own `keydown` or
   * `blur` handler before the browser moves it on (the formula bar's editor closes that way).
   */
  let isTabKeyDown = false;
  /**
   * Whether the owner window was without the focus since the last `focusin`, with no key or pointer
   * press in the page since. A Tab from the browser UI sends the page no press before the focus it
   * brings, so a press that reached the page means the user is back in it, and a later focus is not
   * an entry from outside. A window that got the focus back with no press in the page (the active
   * element was the body) keeps the flag: no event tells that return from a Tab out of the browser UI.
   */
  let wasWindowBlurred = !ownerWindow.document.hasFocus();
  /**
   * The element that held the focus when the owner window lost it. The browser gives the focus back to it
   * when the window is active again, and that is not an entry.
   */
  let focusedAtWindowBlur: Element | null = null;

  /**
   * A callback function for focusin events. The focused element is read through the event's composed
   * path: at this listener the target of a focus inside a shadow root is the shadow host, while the
   * element remembered at the window `blur` is the one inside the shadow tree.
   *
   * @param {Event} event The event object.
   */
  function handleFocus(event: Event) {
    const isKeyboardEntry = isTabKeyDown ||
      (wasWindowBlurred && getComposedEventTargetEl(event) !== focusedAtWindowBlur);

    wasWindowBlurred = false;
    focusedAtWindowBlur = null;

    if (!mouseDown) {
      hooks.onFocus?.(event, isKeyboardEntry);
    }
  }

  /**
   * A callback function for keydown events in the capture phase on the window. A Tab or Shift+Tab press
   * is remembered until the key is released or another event ends it.
   *
   * @param {KeyboardEvent} event The event object.
   */
  function handleKeyDownCapture(event: KeyboardEvent) {
    isTabKeyDown = event.key === 'Tab' && !event.ctrlKey && !event.altKey && !event.metaKey;
    wasWindowBlurred = false;
    focusedAtWindowBlur = null;
  }

  /**
   * A callback function for keyup events in the capture phase on the window.
   */
  function handleKeyUpCapture() {
    isTabKeyDown = false;
  }

  /**
   * A callback function for the owner window's blur event.
   *
   * @param {Event} event The event object.
   */
  function handleWindowBlur(event: Event) {
    if (event.target !== ownerWindow) {
      return;
    }

    isTabKeyDown = false;
    wasWindowBlurred = true;
    focusedAtWindowBlur = getDeepActiveElement(ownerWindow.document);
  }

  /**
   * A callback function for click events.
   *
   * @param {Event} event The event object.
   */
  function handleClick(event: Event) {
    hooks.onClick?.(event);
  }

  /**
   * A callback function for click events in the capture phase on the window.
   *
   * @param {Event} event The event object.
   */
  function handleClickCapture(event: Event) {
    hooks.onClickCapture?.(event);
  }

  /**
   * A callback function for tab key down events.
   *
   * @param {Event} event The event object.
   */
  function handleKeyDown(event: KeyboardEvent) {
    if (event.key === 'Tab') {
      hooks.onTabKeyDown?.(event);
    }
  }

  /**
   * A callback function for mouse down events.
   */
  function handleMouseDown() {
    mouseDown = true;
    isTabKeyDown = false;
    wasWindowBlurred = false;
    focusedAtWindowBlur = null;
  }

  /**
   * A callback function for mouse up events.
   */
  function handleMouseUp() {
    mouseDown = false;
  }

  /**
   * The windows `mount()` reached, kept so that `unmount()` removes the listeners from exactly those.
   * A parent page that removes the grid's frame before the grid is destroyed detaches the frame, and a
   * walk up from it then stops at its own window.
   */
  let mountedWindows: Window[] = [];

  /**
   * Adds event listeners to the starting window and its parents' windows.
   */
  const mount = () => {
    let frameWindow: Window | null = ownerWindow;

    while (frameWindow) {
      const { documentElement } = frameWindow.document;

      documentElement.addEventListener('focusin', handleFocus);
      documentElement.addEventListener('click', handleClick);
      documentElement.addEventListener('keydown', handleKeyDown);
      documentElement.addEventListener('mousedown', handleMouseDown);
      documentElement.addEventListener('mouseup', handleMouseUp);
      frameWindow.addEventListener('click', handleClickCapture, true);
      frameWindow.addEventListener('keydown', handleKeyDownCapture, true);
      frameWindow.addEventListener('keyup', handleKeyUpCapture, true);
      mountedWindows.push(frameWindow);
      frameWindow = getParentWindow(frameWindow);
    }

    ownerWindow.addEventListener('blur', handleWindowBlur);
  };

  /**
   * Removes event listeners from the windows `mount()` added them to.
   */
  const unmount = () => {
    const windows = mountedWindows;

    mountedWindows = [];
    windows.forEach((frameWindow) => {
      const documentElement = frameWindow.document?.documentElement;

      documentElement?.removeEventListener('focusin', handleFocus);
      documentElement?.removeEventListener('click', handleClick);
      documentElement?.removeEventListener('keydown', handleKeyDown);
      documentElement?.removeEventListener('mousedown', handleMouseDown);
      documentElement?.removeEventListener('mouseup', handleMouseUp);
      frameWindow.removeEventListener('click', handleClickCapture, true);
      frameWindow.removeEventListener('keydown', handleKeyDownCapture, true);
      frameWindow.removeEventListener('keyup', handleKeyUpCapture, true);
    });

    ownerWindow.removeEventListener('blur', handleWindowBlur);
  };

  return {
    mount,
    unmount,
  };
}
