import type { HotInstance } from '../../../core/types';
import type { UiContext } from '../types';

/**
 * Why a popup closed.
 */
export type PopupCloseReason = 'escape' | 'outside' | 'command' | 'tab' | 'scroll' | 'api';

/**
 * Where the focus goes when a popup closes:
 * - `opener`: the element that had the focus when the popup opened,
 * - `highlighted-cell`: the grid's highlighted cell, through the focus manager, which waits for the
 *   cell to be rendered when it is not,
 * - a function: the owner moves the focus itself.
 *
 * Whatever is chosen runs only when the focus is still inside the popup or fell to the document
 * body. A command that moved the focus to a real element (the comment editor's field, an input
 * outside the grid) keeps it.
 */
export type PopupFocusReturn = 'opener' | 'highlighted-cell' | ((reason: PopupCloseReason) => void);

/**
 * The focus layer of a popup: the part that takes the keyboard while the popup is open and gives
 * it back when the popup closes. A popup that never holds the keyboard (a list under a combobox)
 * has no focus layer.
 */
export interface PopupFocusOptions {
  /**
   * The shortcuts context, on the host grid's shortcut manager, that is active while the popup
   * holds the keyboard.
   */
  shortcutsContextName: string;
  /**
   * The context the shortcut manager falls back to for a key the popup's context does not handle.
   * A popup that sits over the grid (a menu, the filter panel) sets `'grid'`, so undo, redo, and
   * select all keep working while it is open. A modal popup leaves it unset. Passed to
   * `registerScope()` as is.
   */
  fallbackShortcutsContextName?: string;
  /**
   * Moves the focus into the popup when it opens.
   */
  focusOnOpen(): void;
  /**
   * Where the focus goes when the popup closes. Defaults to `opener`.
   */
  returnFocus?: PopupFocusReturn;
}

/**
 * The options of a popup.
 */
export interface PopupOptions extends UiContext {
  /**
   * The grid the popup belongs to: its portal element is the default container, and its focus
   * scope manager and shortcut manager run the focus layer.
   */
  hot: HotInstance;
  /**
   * A name unique in the grid. It is the id of the popup's focus scope.
   */
  id: string;
  /**
   * Extra class names for the popup element. A popup that takes the focus keeps `htMenu` here
   * until the two core checks that read that class move to a marker this layer owns (see
   * `utils/ui/AGENTS.md`).
   */
  className?: string;
  /**
   * The element shown inside the popup.
   */
  content: HTMLElement;
  /**
   * Returns the element or the rectangle the popup is placed against.
   */
  getAnchor(): HTMLElement | DOMRect;
  /**
   * The name of the placement profile: which side the popup opens on, when it flips, and what a
   * scroll or a resize does to it. Each surface has its own profile, so the positions of today
   * are kept.
   */
  profile: string;
  /**
   * The element the popup is appended to. Defaults to the grid's portal element. A host that sets
   * `uiContainer` passes it here, and a surface that renders inside the grid today (the editor
   * lists, in `hot.rootElement`) passes that element, so its stacking and DOM order stay as they are.
   */
  container?: HTMLElement;
  /**
   * The focus layer. Omit it for a popup that never holds the keyboard.
   */
  focus?: PopupFocusOptions;
  /**
   * Called after the popup closed.
   */
  onClose?(reason: PopupCloseReason): void;
}

/**
 * An element that opens over the grid: a menu, a list of options, the filter panel.
 */
export interface Popup {
  /**
   * The popup element.
   */
  element: HTMLDivElement;
  /**
   * Shows the popup and places it.
   */
  open(): void;
  /**
   * Hides the popup. With a focus layer, the focus goes where `returnFocus` says, but only when it
   * is still inside the popup or fell to the document body.
   */
  close(reason?: PopupCloseReason): void;
  /**
   * Tells whether the popup is open.
   */
  isOpened(): boolean;
  /**
   * Places the popup again, after its content changed size.
   */
  updatePosition(): void;
  /**
   * Closes the popup and removes the element, the focus scope, and the listeners.
   */
  destroy(): void;
}
