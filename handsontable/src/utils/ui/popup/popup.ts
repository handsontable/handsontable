import { getShadowHostChain } from '../../../helpers/dom/element';
import { injectCoreStyles } from '../../stylesHandler';
import { createFocusLayer, type FocusLayer } from './focusLayer';
import { setPopupAnchor } from './marker';
import type { Popup, PopupCloseReason, PopupOptions } from './types';

const BLOCK = 'ht-popup';
const OPEN_ATTRIBUTE = 'data-ht-open';
/**
 * The popup each open popup was opened from, when its anchor sits inside one. Kept by reference: an
 * id lookup does not reach into a shadow root, and two grids on one page may use one popup id.
 */
const OWNER_POPUPS = new WeakMap<HTMLElement, HTMLElement>();

/**
 * Tells an anchor element from an anchor rectangle. It reads the node type and never tests the
 * class: with a `uiContainer` in another document, an anchor built by the grid's document sits in
 * the container's document and is no instance of that document's `Element`.
 *
 * @param {HTMLElement|DOMRect} anchor The popup's anchor.
 * @returns {boolean}
 */
function isElementAnchor(anchor: unknown): anchor is HTMLElement {
  return typeof anchor === 'object' && anchor !== null && (anchor as Partial<Node>).nodeType === 1;
}

/**
 * Tells whether an element is inside a popup, or inside a popup opened from it, however deep. A
 * popup opened from inside another one records it in `OWNER_POPUPS`, so a press in a submenu, or in
 * the list of a select of a panel, counts as a press in the popup it was opened from.
 *
 * @param {HTMLElement} popupElement The popup.
 * @param {HTMLElement} pressed The pressed element.
 * @returns {boolean}
 */
function isInsidePopupOrItsChildren(popupElement: HTMLElement, pressed: HTMLElement): boolean {
  let current = pressed.closest<HTMLElement>(`.${BLOCK}`);
  const seen = new Set<HTMLElement>();

  while (current && !seen.has(current)) {
    if (current === popupElement) {
      return true;
    }

    seen.add(current);

    current = OWNER_POPUPS.get(current) ?? null;
  }

  return false;
}

/**
 * Creates a popup: an element that opens over the grid, in the grid's portal or in a container the
 * caller names. The popup is closed until `open()`.
 *
 * The element carries what a popup needs to look right wherever it is put:
 * - the `handsontable` class, which the layer's styles are scoped to;
 * - the grid's theme class, when the container is not the portal (the portal has it already), kept
 *   in step with `afterSetTheme`;
 * - the grid's direction, as `dir`;
 * - the core stylesheet, injected into the container's document when that is not the grid's own
 *   (a `uiContainer` in the parent page of an iframe), exactly when the grid injects its own.
 *
 * Placement is the profile's (`PopupOptions#profile`). With `focus`, the popup has a focus layer
 * (`focusLayer.ts`); without it the popup never takes the keyboard and its owner closes it.
 *
 * @param {PopupOptions} options The options.
 * @returns {Popup}
 */
export function createPopup(options: PopupOptions): Popup {
  const { hot, eventManager, id, className, content, profile, focus, onClose } = options;
  const container = options.container ?? hot.rootPortalElement;
  const { ownerDocument } = container;
  const element = ownerDocument.createElement('div');
  const followsTheme = container !== hot.rootPortalElement;
  let themeName: string | null = null;
  let isOpen = false;
  let focusLayer: FocusLayer | null = null;

  /**
   * Puts the grid's theme class on the popup, in place of the one it had.
   *
   * @param {string|null|undefined} name The theme's class name.
   */
  const applyTheme = (name: string | null | undefined) => {
    if (themeName) {
      element.classList.remove(themeName);
    }

    themeName = name || null;

    if (themeName) {
      element.classList.add(themeName);
    }
  };

  /**
   * Follows a theme change of the grid.
   *
   * @param {string} name The new theme's class name.
   */
  const onAfterSetTheme = (name: string) => applyTheme(name);

  /**
   * Places the popup through its profile.
   */
  const place = () => {
    profile.place({ hot, element, anchor: options.getAnchor() });
  };

  /**
   * Hides the popup and tells the owner.
   *
   * @param {PopupCloseReason} reason Why the popup closes.
   */
  const close = (reason: PopupCloseReason = 'api') => {
    if (!isOpen) {
      return;
    }

    isOpen = false;
    element.removeAttribute(OPEN_ATTRIBUTE);
    focusLayer?.deactivate(reason);
    onClose?.(reason);
  };

  /**
   * Tells whether a pressed element belongs to the popup: the popup, a popup opened from inside it,
   * or the anchor element. With a shadow root in between, a press may be reported on the host (a
   * sandboxed host cuts the composed path down to the host chain), so the hosts around the popup
   * and around the anchor count too: such a press cannot be told from one inside them.
   *
   * @param {HTMLElement} pressed The pressed element.
   * @returns {boolean}
   */
  const ownsElement = (pressed: HTMLElement) => {
    const anchor = options.getAnchor();

    if (isInsidePopupOrItsChildren(element, pressed) || getShadowHostChain(element).includes(pressed)) {
      return true;
    }

    return isElementAnchor(anchor) && (anchor.contains(pressed) || getShadowHostChain(anchor).includes(pressed));
  };

  element.className = className ? `${BLOCK} handsontable ${className}` : `${BLOCK} handsontable`;
  // The popup's id names its focus scope, inside one grid. The DOM id is page-wide, so it carries
  // the grid's id too: two grids may each have a popup of one id.
  element.id = `${hot.guid}-${id}`;
  element.dir = hot.isRtl() ? 'rtl' : 'ltr';
  element.style.position = profile.position;

  // Before anything is attached, and before the content moves in: a scope that cannot be registered
  // (an id in use) throws here, and then leaves no element, no hook and no moved content behind.
  if (focus) {
    focusLayer = createFocusLayer({
      hot,
      eventManager,
      id,
      element,
      focus,
      isOpened: () => isOpen,
      ownsElement,
      containsElement: candidate => isInsidePopupOrItsChildren(element, candidate),
      getAnchor: () => options.getAnchor(),
      close,
    });
  }

  element.appendChild(content);
  container.appendChild(element);

  if (followsTheme) {
    applyTheme(hot.getCurrentThemeName());
    hot.addHook('afterSetTheme', onAfterSetTheme);
  }

  if (ownerDocument !== hot.rootDocument && hot.stylesHandler.isCoreCssInjectionEnabled()) {
    injectCoreStyles(ownerDocument);
  }

  return {
    element,
    open: () => {
      if (isOpen) {
        place();

        return;
      }

      const anchor = options.getAnchor();
      const ownerPopup = isElementAnchor(anchor) ? anchor.closest<HTMLElement>(`.${BLOCK}`) : null;

      if (ownerPopup && ownerPopup !== element) {
        OWNER_POPUPS.set(element, ownerPopup);
      } else {
        OWNER_POPUPS.delete(element);
      }

      setPopupAnchor(element, isElementAnchor(anchor) ? anchor : null);

      // The popup opened last is drawn on top: popups share one stacking level, so the order in the
      // container decides, and a list opened from a panel was built before the panel's popup.
      // Moved while closed, so no focused element is taken out of the document.
      if (element.nextSibling) {
        container.appendChild(element);
      }

      isOpen = true;
      // Shown first: a profile reads the popup's size.
      element.setAttribute(OPEN_ATTRIBUTE, '');
      place();

      // A profile may close the popup (an anchor that is gone): a closed popup takes no keyboard.
      if (isOpen) {
        focusLayer?.activate();
      }
    },
    close,
    isOpened: () => isOpen,
    updatePosition: () => {
      if (isOpen) {
        place();
      }
    },
    destroy: () => {
      close('api');
      focusLayer?.destroy();
      focusLayer = null;
      OWNER_POPUPS.delete(element);

      // A destroyed grid has dropped its hooks, and its hook methods with them.
      if (followsTheme && !hot.isDestroyed) {
        hot.removeHook('afterSetTheme', onAfterSetTheme);
      }

      element.remove();
    },
  };
}
