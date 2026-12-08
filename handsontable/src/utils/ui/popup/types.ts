import type { HotInstance } from '../../../core/types';
import type { UiContext } from '../types';

/**
 * Why a popup closed.
 */
export type PopupCloseReason = 'escape' | 'outside' | 'command' | 'tab' | 'scroll' | 'api';

/**
 * Where the focus goes when a popup closes:
 * - `opener`: the element that had the focus when the popup opened; when it cannot take the focus
 *   (gone, hidden, or the document body, because the press that opened the popup focused
 *   nothing), the anchor element; and when that cannot either, the highlighted cell,
 * - `highlighted-cell`: the grid's highlighted cell, through the focus manager, when that cell is
 *   rendered. For a cell that is not rendered the focus stays where it is: waiting for the next
 *   scroll would take the focus from wherever the user went in the meantime,
 * - a function: the owner moves the focus itself.
 *
 * Whatever is chosen runs only when the focus is still inside the popup or fell to the document
 * body. A command that moved the focus to a real element (the comment editor's field, an input
 * outside the grid) keeps it. Nothing runs after a press outside (reason `outside`): the press
 * decides where the focus goes. Nothing runs either when the popup's document does not have the
 * focus.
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
   * Passed to `registerScope()` as is.
   *
   * Leave it unset for a popup that takes the keyboard over (a menu, the filter panel, a modal
   * one): the grid then answers no key while the popup is open, as it does not while one of
   * today's menus is open. Set `'grid'` only for a surface that wants the grid's commands to keep
   * working under it (undo, redo, select all). Its arrows then move the grid's selection, and a
   * shortcut that moves the focus to a cell closes the popup. Either way the cells are out of the
   * keyboard's reach while the popup is open: no typed key starts an edit, and no content shortcut
   * reaches them.
   */
  fallbackShortcutsContextName?: string;
  /**
   * Moves the focus into the popup when it opens.
   */
  focusOnOpen(): void;
  /**
   * A modal popup blocks the rest of the grid from the focus while it is open. Defaults to `false`.
   */
  modal?: boolean;
  /**
   * Where the focus goes when the popup closes. Defaults to `opener`.
   */
  returnFocus?: PopupFocusReturn;
}

/**
 * What a placement profile gets when the popup is placed.
 */
export interface PopupPlacementContext {
  /**
   * The grid the popup belongs to.
   */
  hot: HotInstance;
  /**
   * The popup element. It is shown already, so its size can be read.
   */
  element: HTMLDivElement;
  /**
   * The element or the rectangle the popup is placed against, as `PopupOptions#getAnchor()` gave it
   * for this placement.
   */
  anchor: HTMLElement | DOMRect;
}

/**
 * How one surface places its popup. A profile reads what its placement needs, calls the pure
 * functions of the placement engine (`popup/placement/`), and writes the result to the popup
 * element. The order of those reads and writes is the profile's: it is part of a placement, and
 * the pure functions cannot hold it (a popup that is shown and not placed yet can make the
 * document overflow, which changes the viewport a later read sees).
 */
export interface PopupPlacementProfile {
  /**
   * The CSS `position` of the popup element: `absolute` for a popup placed in page coordinates (a
   * menu), `fixed` for one placed against the viewport or a containing block (an editor's list).
   */
  position: 'absolute' | 'fixed';
  /**
   * Places the popup. Called when the popup opens and on `Popup#updatePosition()`.
   */
  place(context: PopupPlacementContext): void;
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
   * Extra class names for the popup element.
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
   * The placement profile: which side the popup opens on and when it flips. Each surface has its
   * own profile, so the positions of today are kept.
   */
  profile: PopupPlacementProfile;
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
