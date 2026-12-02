/**
 * Why a popup closed.
 */
export type PopupCloseReason = 'escape' | 'outside' | 'command' | 'tab' | 'scroll' | 'api';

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
   * Moves the focus into the popup when it opens.
   */
  focusOnOpen(): void;
  /**
   * Returns the element that gets the focus back when the popup closes. Defaults to the element
   * that had the focus when the popup opened; for a popup opened from a cell, the grid's
   * highlighted cell.
   */
  getReturnFocusTarget?(): HTMLElement | null;
}

/**
 * The options of a popup.
 */
export interface PopupOptions {
  /**
   * A name unique in the grid. It is the id of the popup's focus scope.
   */
  id: string;
  /**
   * Extra class names for the popup element. Used for legacy names only.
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
   * Another container for the popup, for a host that sets `uiContainer`. Defaults to the grid's
   * portal element.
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
   * Hides the popup. With a focus layer, the focus returns to the opener.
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
