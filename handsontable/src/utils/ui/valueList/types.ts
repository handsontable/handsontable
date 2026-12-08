import type { UiContext } from '../types';

/**
 * One value of the list. The list writes `checked` on the object it was given, and the owner reads
 * the selection from the same objects.
 */
export interface ValueListItem {
  checked: boolean;
  value: unknown;
  visualValue?: string;
  [key: string]: unknown;
}

/**
 * The options of the value list.
 */
export interface ValueListOptions extends UiContext {
  /**
   * The block class name of the surface, added after `ht-value-list`. Every value then carries
   * `<className>__item` after `ht-value-list__item`. One class name, with no space.
   */
  className?: string;
  /**
   * Returns the values to list, in order. Read on every `render()`.
   */
  getItems(): ValueListItem[];
  /**
   * The height of the list's visible part in pixels, for a list that is not shown yet.
   */
  viewportHeight: number;
  /**
   * Runs after the user checked or unchecked a value.
   */
  onToggle?(item: ValueListItem, index: number): void;
  /**
   * Runs when the focus enters the list from outside it.
   */
  onFocus?(): void;
  /**
   * Runs for ArrowUp on the first value: the way back to the control above the list.
   */
  onLeaveUp?(): void;
  /**
   * Runs for Escape pressed on a value.
   */
  onEscape?(event: KeyboardEvent): void;
  /**
   * Runs for Tab and Shift+Tab pressed on a value. The list is one stop: the owner moves the focus.
   */
  onTab?(event: KeyboardEvent): void;
}

/**
 * The handle of the value list.
 */
export interface ValueList {
  /**
   * The list element, which is also the scroller.
   */
  element: HTMLUListElement;
  /**
   * Reads the values again and draws them. The current value is dropped when it is past the end.
   */
  render(): void;
  /**
   * Moves the focus to a value, scrolling it into view. Returns `false` when there is no such value.
   */
  focusItem(index: number): boolean;
  /**
   * Returns the index of the current value, or `-1`.
   */
  getActive(): number;
  /**
   * Drops the current value, so a list shown again marks none.
   */
  clearActive(): void;
  /**
   * Whether the browser focus is on a value of the list.
   */
  hasFocus(): boolean;
  /**
   * Removes the listeners and the element.
   */
  destroy(): void;
}
