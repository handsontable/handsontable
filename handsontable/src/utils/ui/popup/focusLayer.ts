import type { HotInstance } from '../../../core/types';
import type EventManager from '../../../eventManager';
import {
  getComposedEventTargetEl,
  getDeepActiveElement,
  getParentWindow,
  getShadowHostChain,
  isHTMLElement,
} from '../../../helpers/dom/element';
import { FOCUS_LAYER_ATTRIBUTE } from './marker';
import type { PopupCloseReason, PopupFocusOptions } from './types';

/**
 * What a focus layer is built from.
 */
export interface FocusLayerOptions {
  /**
   * The grid whose focus scope manager and shortcut manager run the layer.
   */
  hot: HotInstance;
  /**
   * The owner's event manager.
   */
  eventManager: EventManager;
  /**
   * The id of the popup. It is the id of the focus scope.
   */
  id: string;
  /**
   * The popup element.
   */
  element: HTMLElement;
  /**
   * The focus options of the popup.
   */
  focus: PopupFocusOptions;
  /**
   * Tells whether the popup is open.
   */
  isOpened(): boolean;
  /**
   * Tells whether a pressed element belongs to the popup: the popup itself, a popup opened from
   * inside it, or the element that opens it, whose own handler answers the press.
   */
  ownsElement(element: HTMLElement): boolean;
  /**
   * Tells whether an element is inside the popup or inside a popup opened from it.
   */
  containsElement(element: HTMLElement): boolean;
  /**
   * Returns the element or the rectangle the popup is placed against.
   */
  getAnchor(): HTMLElement | DOMRect;
  /**
   * Closes the popup.
   */
  close(reason: PopupCloseReason): void;
}

/**
 * The focus layer of one popup.
 */
export interface FocusLayer {
  /**
   * Takes the keyboard: remembers the element that has the focus, moves the focus into the popup,
   * activates the popup's focus scope, and starts to listen for a press outside.
   */
  activate(): void;
  /**
   * Gives the keyboard back: stops listening, deactivates the scope, and returns the focus where
   * the popup's options say, when nothing else took it.
   */
  deactivate(reason: PopupCloseReason): void;
  /**
   * Removes the focus scope and the layer's shortcut.
   */
  destroy(): void;
}

/**
 * The Escape presses a popup has answered, per shortcuts context. Popups may share a context, and
 * the shortcut manager checks each shortcut's `runOnlyIf` as it reaches it: after one popup closed
 * and gave the focus back to its parent, the parent's Escape passes its own check for the same
 * press. Kept per context, because one native press reaches the shortcut manager of every grid
 * that listens in the window: a popup of another grid answers the same press for itself.
 */
const ANSWERED_ESCAPES = new WeakMap<object, WeakSet<Event>>();

/**
 * The open focus layers of each grid, and whether the grid listened before the first of them
 * opened. A layer makes the grid listen, so a popup opened from another one cannot read the state
 * from before: it is kept once per grid and given back when the last layer closes.
 */
const LISTENING_BEFORE = new WeakMap<HotInstance, { layers: number; wasListening: boolean }>();

/**
 * Tells whether a popup with a focus layer is open over a grid. Such a popup makes the grid listen
 * so its own shortcuts run, with the cells out of the keyboard's reach: a consumer that acts on the
 * cells whenever the grid listens (the clipboard) asks this first.
 *
 * @param {HotInstance} hot The grid.
 * @returns {boolean}
 */
export function hasOpenFocusLayer(hot: HotInstance): boolean {
  return LISTENING_BEFORE.has(hot);
}

/**
 * Creates the focus layer of a popup: a thin adapter over the grid's focus scope manager and
 * shortcut manager. It adds no focus system and no shortcut system of its own.
 *
 * It registers one focus scope under the popup's id, enabled while the popup is open, and two
 * shortcuts in the popup's context: Escape closes the popup that holds the keyboard, and Tab keeps
 * its native move between the popup's controls. Every other key of the popup is the owner's,
 * registered in the same context. While the popup is open, a press outside it closes it.
 *
 * @param {FocusLayerOptions} options The options.
 * @returns {FocusLayer}
 */
export function createFocusLayer(options: FocusLayerOptions): FocusLayer {
  const {
    hot, eventManager, id, element, focus, isOpened, ownsElement, containsElement, getAnchor, close,
  } = options;
  const { shortcutsContextName, fallbackShortcutsContextName, returnFocus = 'opener', modal = false } = focus;
  const scopeManager = hot.getFocusScopeManager();
  const shortcutsGroup = `popup:${id}`;
  const removeListeners: (() => void)[] = [];
  let opener: Element | null = null;
  // Whether `activate()` ran for the open popup. A popup that its profile closed before that is
  // not counted among the grid's open layers.
  let isActive = false;
  // Whether the popup took the scope and made the grid listen. A popup that its `focusOnOpen()`
  // closed is counted, and took no keyboard: its close has no scope, no focus and no listening
  // state to give back.
  let tookKeyboard = false;

  /**
   * Takes the popup out of the grid's open layers.
   *
   * @returns {{ isLastLayer: boolean, wasListening: boolean }} Whether it was the last open layer,
   * and whether the grid listened before the first one opened.
   */
  const leaveOpenLayers = () => {
    const state = LISTENING_BEFORE.get(hot);
    const isLastLayer = !state || state.layers <= 1;

    if (state && !isLastLayer) {
      state.layers -= 1;
    } else {
      LISTENING_BEFORE.delete(hot);
    }

    return { isLastLayer, wasListening: state?.wasListening ?? false };
  };

  /**
   * Tells whether the focus is inside the popup, or inside a popup opened from it.
   *
   * @returns {boolean}
   */
  const holdsFocus = () => {
    const focused = getDeepActiveElement(element.ownerDocument);

    return isHTMLElement(focused) && containsElement(focused);
  };

  /**
   * Closes the popup on a press outside it. The target is read through the composed path, because a
   * press inside a shadow root is retargeted to the host for a listener on the document.
   *
   * @param {Event} event The press.
   */
  const onPress = (event: Event) => {
    const target = getComposedEventTargetEl(event);

    if (isOpened() && target && !ownsElement(target)) {
      close('outside');
    }
  };

  /**
   * Takes the scope back after a click. The scope manager judges a click by its target, on the
   * document element, after the clicked element's own handler: a button in the grid that opened
   * the popup in its `click` handler is inside the grid's scope, so the manager activates that
   * scope and deactivates the popup's, with the focus already inside the popup. This listener sits
   * on the document, so it runs after the manager's: while the focus is in the popup, the popup's
   * scope is the active one.
   */
  const onClick = () => {
    const focused = getDeepActiveElement(element.ownerDocument);

    if (isOpened() && focused !== null && element.contains(focused) && scopeManager.getActiveScopeId() !== id) {
      scopeManager.activateScope(id);
    }
  };

  /**
   * Makes the grid listen again after a press inside the popup. The grid reads a press in a
   * container outside its element, its wrapper and its portal (a `uiContainer` of its own document)
   * as a press outside, and stops listening on the release, whatever `outsideClickDeselects` says.
   * The popup's shortcuts run only while the grid listens, and a right press sends no click for
   * `onClick` to answer. This listener sits on the document, so it runs after the grid's own, on
   * the document element.
   *
   * @param {Event} event The release.
   */
  const onRelease = (event: Event) => {
    const target = getComposedEventTargetEl(event);

    if (isOpened() && tookKeyboard && target && containsElement(target) && !hot.isListening()) {
      hot.listen();
    }
  };

  /**
   * Gives the focus to an element, and tells whether the element took it. The document body takes
   * none: a focus there is a focus nowhere.
   *
   * @param {Element|DOMRect|null} candidate The element.
   * @returns {boolean}
   */
  const takesFocus = (candidate: Element | DOMRect | null) => {
    if (!isHTMLElement(candidate) || !candidate.isConnected || candidate === candidate.ownerDocument.body) {
      return false;
    }

    candidate.focus();

    return getDeepActiveElement(candidate.ownerDocument) === candidate;
  };

  /**
   * Gives the focus to the grid's highlighted cell, when that cell is rendered. A cell that is not
   * rendered would make the focus manager wait for the next scroll and then take the focus, also
   * from a field the user moved to in the meantime; the focus then stays where it is.
   *
   * @returns {boolean} `true` when a rendered cell was asked to take the focus.
   */
  const focusHighlightedCell = () => {
    const highlight = hot.getSelectedRangeActive()?.highlight;
    const cell = highlight && highlight.row !== null && highlight.col !== null ?
      hot.getCell(highlight.row, highlight.col, true) : null;

    if (!cell) {
      return false;
    }

    hot.getFocusManager().focusOnHighlightedCell(cell);

    const focused = getDeepActiveElement(hot.rootDocument);

    // A rendered cell does not always take the focus (a cell editor open on it keeps it out).
    return focused !== null && (focused === cell || cell.contains(focused));
  };

  /**
   * Returns the focus after the popup closed, when it is still inside the popup or fell to the
   * document. An element that took the focus in the meantime keeps it, and so does another
   * document: a frame's active element stays on the popup after the real focus moved to the parent
   * page. A press outside decides where the focus goes by itself, so nothing is returned then.
   *
   * @param {PopupCloseReason} reason Why the popup closed.
   */
  const giveFocusBack = (reason: PopupCloseReason) => {
    const { ownerDocument } = element;
    const focused = getDeepActiveElement(ownerDocument);
    // A popup opened from this one counts as this one: its owner closes it next, and the focus
    // would be left in a hidden popup.
    const isLeftBehind = !focused || focused === ownerDocument.body ||
      (isHTMLElement(focused) && containsElement(focused));

    if (reason === 'outside' || !isLeftBehind || !ownerDocument.hasFocus() || hot.isDestroyed) {
      return;
    }

    if (typeof returnFocus === 'function') {
      returnFocus(reason);

      return;
    }

    // The opener, then the anchor: a press on a button does not focus it in every browser (Safari),
    // and not inside the grid, which keeps the focus where it is on a press. The opener is then
    // the document body, or whatever had the focus before, and the anchor is the control the user
    // opened the popup from.
    if (returnFocus === 'opener' && [opener, getAnchor()].some(takesFocus)) {
      return;
    }

    // The highlighted cell, also when neither can take the focus (gone, hidden, disabled). A popup
    // that returns to the cell and finds none rendered (no selection, or the cell scrolled away)
    // tries the opener and the anchor then: the focus must not stay in a hidden popup.
    if (!focusHighlightedCell() && returnFocus !== 'opener') {
      [opener, getAnchor()].some(takesFocus);
    }
  };

  element.setAttribute(FOCUS_LAYER_ATTRIBUTE, '');

  scopeManager.registerScope(id, element, {
    shortcutsContextName,
    fallbackShortcutsContextName,
    type: modal ? 'modal' : 'inline',
    // A popup is entered through its opener, never by a Tab from the page, and catchers would be
    // two extra children of the popup element.
    enableFocusCatchers: false,
    // While the popup holds the keyboard, the cells are out of the keyboard's reach, as they are
    // under the grid's own overlays. The grid opens a cell editor on any typed key while it
    // listens and a cell is selected, whatever shortcuts context is active: without this, a letter
    // typed on a button of the popup started an edit of the selected cell and closed the popup.
    // It also keeps the content shortcuts of a `grid` fallback context (Delete, Enter) off the
    // cells.
    coversGridBody: true,
    runOnlyIf: () => isOpened(),
    // The scope went to another one while the popup is open. With the focus still in the popup
    // that is the manager judging a click by its target, and `onClick` takes the scope back. With
    // the focus elsewhere, something moved it out (a grid shortcut that ran through the fallback
    // context and focused a cell): the popup can no longer be closed from the keyboard, so it
    // closes now. The focus is where it went, so nothing is returned.
    onDeactivate: () => {
      if (isOpened() && !holdsFocus()) {
        close('outside');
      }
    },
  });

  // After the scope: an id in use throws above, and must leave no shortcuts context behind.
  const shortcutsContext = hot.getShortcutManager().getOrCreateContext(shortcutsContextName);

  shortcutsContext.addShortcut({
    keys: [['Escape']],
    group: shortcutsGroup,
    // Popups may share a context (a menu and its submenu): one Escape closes one popup, the one
    // whose scope is active.
    runOnlyIf: () => isOpened() && scopeManager.getActiveScopeId() === id,
    callback: (event: Event) => {
      const answered = ANSWERED_ESCAPES.get(shortcutsContext) ?? new WeakSet<Event>();

      if (!answered.has(event)) {
        answered.add(event);
        ANSWERED_ESCAPES.set(shortcutsContext, answered);
        close('escape');
      }
    },
  });

  // Tab and Shift+Tab move the focus between the popup's controls, as the browser does. They are
  // claimed here, with the default left alone, because a key no shortcut of the popup's context
  // answers goes on to the fallback context: with `grid` there, Tab moved the grid's selection,
  // focused a cell, and so closed the popup. An owner that wants another Tab (a menu closes on it)
  // registers its own in the same context and returns `false` from it.
  shortcutsContext.addShortcut({
    keys: [['Tab'], ['Shift', 'Tab']],
    group: shortcutsGroup,
    preventDefault: false,
    runOnlyIf: () => isOpened() && scopeManager.getActiveScopeId() === id,
    callback: () => {},
  });

  return {
    activate: () => {
      let frame: Window | null = hot.rootWindow;

      opener = getDeepActiveElement(hot.rootDocument);

      // Every document up the frame chain: a press in the parent page of an iframe is outside too.
      while (frame) {
        removeListeners.push(
          eventManager.addEventListener(frame.document, 'mousedown', onPress),
          eventManager.addEventListener(frame.document, 'touchstart', onPress)
        );
        frame = getParentWindow(frame);
      }

      // The click that opened the popup is dispatched in the grid's document, where the scope manager
      // judges it. A popup rendered into another document (a `uiContainer` in the parent page of a
      // grid in a frame) listens there too, or it would never take its scope back.
      new Set([hot.rootDocument, element.ownerDocument]).forEach((clickDocument) => {
        removeListeners.push(eventManager.addEventListener(clickDocument, 'click', onClick));
      });

      removeListeners.push(eventManager.addEventListener(element.ownerDocument, 'mouseup', onRelease));

      const state = LISTENING_BEFORE.get(hot) ?? { layers: 0, wasListening: hot.isListening() };

      state.layers += 1;
      LISTENING_BEFORE.set(hot, state);
      isActive = true;
      focus.focusOnOpen();

      // `focusOnOpen()` may close the popup (its content turned out empty): `deactivate()` ran
      // then, and a closed popup takes no scope and makes no grid listen.
      if (!isOpened()) {
        return;
      }

      scopeManager.activateScope(id);
      // The shortcut manager runs a context only while the grid listens, and a popup can open while
      // it does not (a page button that calls an API).
      hot.listen();
      tookKeyboard = true;
    },
    deactivate: (reason) => {
      removeListeners.splice(0).forEach(remove => remove());

      // Nothing was taken: the profile closed the popup before `activate()`.
      if (!isActive) {
        return;
      }

      isActive = false;

      const { isLastLayer, wasListening } = leaveOpenLayers();
      const hadKeyboard = tookKeyboard;

      tookKeyboard = false;

      // A destroyed grid has no scope manager to ask and no focus to return to. A popup that its
      // `focusOnOpen()` closed took nothing: the focus and the listening state stay as they are.
      if (hot.isDestroyed || !hadKeyboard) {
        opener = null;

        return;
      }

      scopeManager.deactivateScope(id);
      giveFocusBack(reason);
      opener = null;

      const focused = getDeepActiveElement(hot.rootDocument);
      // The focused element, then the shadow hosts it is rendered behind: `contains()` stops at a
      // shadow root, and a web component in a cell is inside the grid.
      const focusPath = focused ? [focused, ...getShadowHostChain(focused)] : [];
      const isInWrapper = focusPath.some(node => hot.rootWrapperElement.contains(node));
      const isInGrid = isInWrapper || focusPath.some(node => hot.rootPortalElement.contains(node));

      if (isInWrapper) {
        // Back in the grid: its keys must work without a click first.
        hot.listen();

      } else if (isLastLayer && !wasListening && !isInGrid) {
        // The popup made the grid listen, and the focus ended outside it (a page button opened the
        // popup through the API). Nothing else would stop the grid from answering keys pressed there.
        hot.unlisten();
      }
    },
    destroy: () => {
      removeListeners.splice(0).forEach(remove => remove());

      // A destroyed grid has dropped its scopes and its shortcuts with its managers.
      if (!hot.isDestroyed) {
        scopeManager.unregisterScope(id);
        shortcutsContext.removeShortcutsByGroup(shortcutsGroup);
      }

      element.removeAttribute(FOCUS_LAYER_ATTRIBUTE);
    },
  };
}
