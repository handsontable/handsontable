/**
 * The attribute of a popup that holds the keyboard while it is open: a popup with a focus layer.
 * The popup has a focus scope of its own, so the grid's scope must not count it as part of the
 * grid, and the focus catchers stand down while the focus is inside it.
 *
 * @type {string}
 */
export const FOCUS_LAYER_ATTRIBUTE = 'data-ht-focus-layer';

/**
 * Matches an element that manages its own focus over the grid: a popup with a focus layer, or a
 * menu of the menu library (`ht-menu`), which still builds its own container. The focus manager asks
 * with it; nothing else should.
 *
 * @type {string}
 */
export const FOCUS_OWNER_SELECTOR = `.ht-menu, [${FOCUS_LAYER_ATTRIBUTE}]`;

/**
 * Tells whether an element sits inside a focus owner that itself sits inside a container: a popup
 * with a focus layer rendered in the grid's own element, as the editor lists are. Such a popup has a
 * focus scope of its own, so the scope of the container around it must not claim its elements.
 *
 * @param {HTMLElement} container The container of the outer scope.
 * @param {HTMLElement} target The element to place.
 * @returns {boolean}
 */
export function isInsideFocusOwnerOf(container: HTMLElement, target: HTMLElement): boolean {
  const owner = target.closest<HTMLElement>(FOCUS_OWNER_SELECTOR);

  return owner !== null && owner !== container && container.contains(owner);
}

const POPUP_SELECTOR = '.ht-popup';
// The element each open popup is placed against. An anchor that is a rectangle records nothing.
const POPUP_ANCHORS = new WeakMap<HTMLElement, HTMLElement>();

/**
 * Records the element a popup is placed against, or forgets it.
 *
 * @param {HTMLElement} popup The popup's element.
 * @param {HTMLElement|null} anchor The anchor, or `null` for a popup with no anchor element.
 */
export function setPopupAnchor(popup: HTMLElement, anchor: HTMLElement | null): void {
  if (anchor) {
    POPUP_ANCHORS.set(popup, anchor);
  } else {
    POPUP_ANCHORS.delete(popup);
  }
}

/**
 * Tells whether an element sits in a popup that was opened from inside an element the selector
 * matches: the popup's anchor, or the anchor of the popup that one was opened from, is inside it.
 * A popup is appended to the grid's portal, so the DOM alone does not say where it belongs. A
 * surface that closes on a press outside itself (a menu of the menu library) asks with it, so a
 * press in the list of a select that sits in the surface is not a press outside.
 *
 * @param {HTMLElement} target The element to place.
 * @param {string} selector The selector of the surface.
 * @returns {boolean}
 */
export function isInsidePopupAnchoredIn(target: HTMLElement, selector: string): boolean {
  // A press can be dispatched on the document itself, which is no element and sits in no popup.
  if (typeof target?.closest !== 'function') {
    return false;
  }

  let popup = target.closest<HTMLElement>(POPUP_SELECTOR);

  while (popup) {
    const anchor = POPUP_ANCHORS.get(popup);

    if (!anchor) {
      return false;
    }

    if (anchor.closest(selector)) {
      return true;
    }

    popup = anchor.closest<HTMLElement>(POPUP_SELECTOR);
  }

  return false;
}
