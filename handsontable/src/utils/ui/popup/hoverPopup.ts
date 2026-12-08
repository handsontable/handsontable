import { getDeepActiveElement, isShadowRoot } from '../../../helpers/dom/element';
import type EventManager from '../../../eventManager';

/**
 * The rules a popup that a pointer opens over a cell shares with the other popups of its kind: the Comments
 * editor and the ValidationMessages popup. Both follow hyperformula-ui's `ErrorPopup`, and both use these
 * values, so two popups of one cell open together, close together, and give Escape the same meaning.
 */

/**
 * The time a popup waits before it opens for the cell under the pointer, when nothing configures another
 * (the default of the Comments `displayDelay` option).
 */
export const POPUP_HOVER_SHOW_DELAY = 250;

/**
 * The time a popup waits before it closes once the pointer left the cell and the popup. A pointer that comes
 * back in that time (to the cell, the popup, or a popup stacked on it) keeps it, so the pointer can cross the
 * gap between two stacked popups.
 */
export const POPUP_HOVER_HIDE_DELAY = 250;

/**
 * The part of a Handsontable instance the helpers read.
 */
export interface HoverPopupHost {
  /**
   * The window of the grid's own frame.
   */
  rootWindow: Window;
  /**
   * The grid's document.
   */
  rootDocument: Document;
  /**
   * The grid's root element.
   */
  rootElement: HTMLElement;
  /**
   * Returns the active cell editor.
   */
  getActiveEditor(): { isOpened(): boolean } | undefined;
}

/**
 * Checks whether a `keydown` is an Escape the popup may take: not one that ends an IME composition, not one
 * an open cell editor owns, and not one pressed while the focus is on a surface outside the grid's cells (a
 * menu, a dialog, the Comments field, a field of the page). A focus on nothing (the document body) counts as
 * the grid's.
 *
 * @param {HoverPopupHost} hot The Handsontable instance.
 * @param {KeyboardEvent} event The `keydown` event.
 * @returns {boolean}
 */
export function isPopupEscape(hot: HoverPopupHost, event: KeyboardEvent): boolean {
  if (event.key !== 'Escape' || event.isComposing || hot.getActiveEditor()?.isOpened()) {
    return false;
  }

  const { rootDocument, rootElement } = hot;
  const active = getDeepActiveElement(rootDocument);

  return !active || active === rootDocument.body || rootElement.contains(active);
}

/**
 * Runs `onFrame` once per animation frame in which anything scrolled: a capture-phase `scroll` listener on
 * the window, and on the shadow root that holds the grid when there is one, since `scroll` does not cross a
 * shadow boundary. The popup re-reads its cell in `onFrame`, by its coordinates, because the grid reuses its
 * cell elements.
 *
 * @param {object} options The options.
 * @param {HoverPopupHost} options.hot The Handsontable instance.
 * @param {EventManager} options.eventManager The event manager the listeners are added through.
 * @param {Function} options.onFrame The callback.
 * @returns {{ cancel: Function }} `cancel()` drops a frame still pending.
 */
export function followScrollInFrames({ hot, eventManager, onFrame }: {
  hot: HoverPopupHost;
  eventManager: EventManager;
  onFrame: () => void;
}): { cancel: () => void } {
  let frame: number | null = null;
  const onScroll = () => {
    if (frame !== null) {
      return;
    }

    frame = hot.rootWindow.requestAnimationFrame(() => {
      frame = null;
      onFrame();
    });
  };
  const rootNode = hot.rootElement.getRootNode();

  eventManager.addEventListener(hot.rootWindow, 'scroll', onScroll, { capture: true });

  if (isShadowRoot(rootNode)) {
    eventManager.addEventListener(rootNode, 'scroll', onScroll, { capture: true });
  }

  return {
    cancel() {
      if (frame !== null) {
        hot.rootWindow.cancelAnimationFrame(frame);
        frame = null;
      }
    },
  };
}
