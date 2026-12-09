import type { UiContext } from '../types';

/**
 * One item of a list.
 */
export interface ListItem {
  /**
   * A stable key, unique in the list. The view reuses the element of an item whose key did not
   * change, so a re-render keeps the focus on it. A duplicate key logs a warning, and the later
   * item takes the element.
   */
  key: string;
  /**
   * A `separator` item is drawn and is skipped by the active item model.
   */
  kind?: 'item' | 'separator';
}

/**
 * The options of the active item model.
 */
export interface ActiveItemModelOptions {
  /**
   * Returns the number of items in the list.
   */
  getCount(): number;
  /**
   * Tells whether the item can become current. A separator cannot. A disabled menu item can: it
   * stays reachable and says it is disabled.
   */
  isReachable(index: number): boolean;
  /**
   * Move from the last item to the first and back. A menu wraps; a listbox does not.
   */
  wrap?: boolean;
  /**
   * Returns how many items a Page Up or a Page Down moves.
   */
  getPageSize?(): number;
  /**
   * Called after the current item changed. `-1` stands for no current item.
   */
  onChange?(index: number, previousIndex: number): void;
}

/**
 * The model that tracks which item of a list is current. It holds no DOM: the owner draws the
 * current item and moves the focus, or sets `aria-activedescendant`.
 *
 * Every move returns `true` when the current item changed.
 */
export interface ActiveItemModel {
  /**
   * Returns the index of the current item, or `-1` when there is none. The model does not watch
   * the items: after they change, the owner calls `setActive()` or `clear()`. Until then this
   * returns the old index, and a move treats an index past the end as no current item.
   */
  getActive(): number;
  /**
   * Makes the item current when it is reachable.
   */
  setActive(index: number): boolean;
  /**
   * Leaves the list with no current item.
   */
  clear(): void;
  /**
   * Moves to the next reachable item.
   */
  toNext(): boolean;
  /**
   * Moves to the previous reachable item.
   */
  toPrevious(): boolean;
  /**
   * Moves to the first reachable item.
   */
  toFirst(): boolean;
  /**
   * Moves to the last reachable item.
   */
  toLast(): boolean;
  /**
   * Moves one page down.
   */
  toNextPage(): boolean;
  /**
   * Moves one page up.
   */
  toPreviousPage(): boolean;
}

/**
 * The options of a list view.
 */
export interface ListViewOptions<T extends ListItem> extends UiContext {
  /**
   * The role of the list element. Omit it for a plain list of native controls. Written only while
   * `ariaTags` is on.
   */
  role?: 'menu' | 'listbox';
  /**
   * Extra class names for the list element.
   */
  className?: string;
  /**
   * Returns the items to draw.
   */
  getItems(): T[];
  /**
   * Returns the number of items in the whole list when only a range of it is drawn (windowing),
   * or `null` while the whole list is drawn. With a number the view writes `aria-setsize` and
   * `aria-posinset` on every drawn item, while `ariaTags` is on, so a screen reader counts the
   * whole list and not the drawn part. With `null` it writes neither.
   */
  getSetSize?(): number | null;
  /**
   * Returns the 1-based position of the item in the whole list, for `aria-posinset`. Defaults to the
   * item's position among the drawn items that are not separators. A windowed list passes the
   * position in the whole list.
   */
  getPositionInSet?(index: number): number;
  /**
   * Fills one `li`. Called for a new element, and again when its item object or its index
   * changed. The view owns the element and its `ht-list__item` and `ht-list__separator` classes;
   * the callback owns its content, its other classes, and its attributes. Update the content in
   * place: replacing the control that holds the focus drops the focus.
   */
  renderItem(element: HTMLLIElement, item: T, index: number): void;
  /**
   * Called when an item is activated. A click or a tap reaches it through the view's own
   * delegated listener; Enter and Space reach it through `ListView#activate()`, which the owner's
   * shortcuts call. Every input method therefore runs this one callback.
   */
  onActivate?(index: number, event: Event): void;
  /**
   * Called when the pointer moves onto an item.
   */
  onPointerEnter?(index: number, event: MouseEvent): void;
}

/**
 * A list drawn as `ul` and `li` elements.
 */
export interface ListView {
  /**
   * The list element.
   */
  element: HTMLUListElement;
  /**
   * Reconciles the DOM with the items. Elements are matched by key and updated in place.
   */
  render(): void;
  /**
   * Activates the item: runs `onActivate` the way a click does. The owner's Enter and Space
   * shortcuts call it. A separator is never activated.
   */
  activate(index: number, event: Event): void;
  /**
   * Returns the element of the item, or `null` when the item is not drawn.
   */
  getItemElement(index: number): HTMLLIElement | null;
  /**
   * Returns the index of the item that holds the element, or `-1`.
   */
  getIndexOf(element: Element): number;
  /**
   * Scrolls the list so the item is visible.
   */
  scrollIntoView(index: number): void;
  /**
   * Removes the listeners and the element.
   */
  destroy(): void;
}

/**
 * The options of the typeahead of a list.
 */
export interface TypeaheadOptions {
  /**
   * Returns the number of items in the list.
   */
  getCount(): number;
  /**
   * Returns the text an item is found by: its visible label.
   */
  getLabel(index: number): string;
  /**
   * Tells whether the item can become current, as `ActiveItemModelOptions#isReachable` does.
   */
  isReachable(index: number): boolean;
  /**
   * How long, in milliseconds, typed characters keep adding to one search. Defaults to 500.
   */
  timeout?: number;
  /**
   * Returns the current time in milliseconds. Defaults to `Date.now`; tests pass their own clock.
   */
  now?(): number;
}

/**
 * Finds a list item by the characters the user types.
 */
export interface Typeahead {
  /**
   * Adds a typed character to the search and returns the index of the item to move to, or `-1`
   * when none matches. `from` is the current item (`-1` for none).
   */
  search(character: string, from: number): number;
  /**
   * Forgets the typed characters.
   */
  reset(): void;
}

/**
 * A range of list rows, both ends included.
 */
export interface WindowingRange {
  /**
   * The index of the first drawn row.
   */
  first: number;
  /**
   * The index of the last drawn row.
   */
  last: number;
}

/**
 * The options of the windowing of a long list.
 */
export interface WindowingOptions extends Pick<UiContext, 'eventManager'> {
  /**
   * The scrolling element. Its `scroll` listener goes through the event manager.
   */
  scroller: HTMLElement;
  /**
   * Returns the number of rows in the list.
   */
  getCount(): number;
  /**
   * Returns the height of one row in pixels, from the theme.
   */
  getRowHeight(): number;
  /**
   * Returns the height of the part of the scroller that shows rows, in the units of `scrollTop`.
   * Defaults to the scroller's `clientHeight`. An owner that knows the height it is going to have
   * passes it, because a scroller that is not shown yet measures 0.
   */
  getViewportHeight?(): number;
  /**
   * The number of rows drawn above and below the visible ones.
   */
  overscan?: number;
  /**
   * Called when the drawn range must change.
   */
  onRangeChange(range: WindowingRange): void;
}

/**
 * Draws only the visible part of a long list.
 */
export interface Windowing {
  /**
   * Returns the drawn range.
   */
  getRange(): WindowingRange;
  /**
   * Scrolls so the row is visible, and reports the new range so the row is drawn before the call
   * returns. Anything that points at the row (the focus, or an owner's `aria-activedescendant`)
   * is written after `reveal()`, never before, or it names an element that is not in the DOM.
   */
  reveal(index: number): void;
  /**
   * Recomputes the range, after the row count or the row height changed.
   */
  refresh(): void;
  /**
   * Removes the listeners.
   */
  destroy(): void;
}

/**
 * Options of a windowed view: a list view that draws only the rows near the visible part of a long
 * list and keeps the scroll height of the whole list.
 */
export interface WindowedViewOptions<T extends ListItem> extends UiContext {
  /**
   * The role of the list element, as in `ListViewOptions#role`.
   */
  role?: 'menu' | 'listbox';
  /**
   * Extra class names for the list element.
   */
  className?: string;
  /**
   * Returns the whole list. Read on every `render()`.
   */
  getItems(): T[];
  /**
   * The number of items above which the list is windowed. A shorter list, and a list with this left
   * out, draws every item.
   */
  windowAbove?: number;
  /**
   * Returns the height of the visible part, in pixels, for a list that is not shown yet and measures
   * 0. Defaults to `windowAbove` rows.
   */
  getHiddenViewportHeight?(): number;
  /**
   * Returns the index of an item that stays drawn also outside the visible range, or `-1`. It is the
   * item that holds the focus, or that an owner's `aria-activedescendant` names: a wheel moves the
   * range without telling the owner, and that element must not leave the document.
   */
  getPinned?(): number;
  /**
   * Fills the element of an item. It runs for a new element and again when the item object changed,
   * and it updates the content in place (see `ListViewOptions#renderItem`).
   */
  renderItem(element: HTMLLIElement, item: T): void;
  /**
   * Runs for every drawn item after each draw, with the item's index in the whole list. An item
   * keeps its element while its index changes, so what depends on the index (an id, the current
   * state) is written here, not in `renderItem`.
   */
  afterDraw?(element: HTMLLIElement, index: number): void;
  /**
   * Runs once the row height is measured, and again when it changes.
   */
  onRowHeight?(rowHeight: number): void;
  /**
   * Runs for a click on an item, with the item's index in the whole list.
   */
  onActivate?(index: number, event: Event): void;
}

/**
 * The handle of a windowed view.
 */
export interface WindowedView {
  /**
   * The list element, which is also the scroller.
   */
  element: HTMLUListElement;
  /**
   * Reads the items again and draws them.
   */
  render(): void;
  /**
   * Draws the same items again, after the pinned item changed.
   */
  redraw(): void;
  /**
   * Scrolls an item into view and draws it before it returns.
   */
  reveal(index: number): void;
  /**
   * Returns the element of an item of the whole list, or `null` when it is not drawn.
   */
  getItemElement(index: number): HTMLLIElement | null;
  /**
   * Returns the index, in the whole list, of the item an element belongs to, or `-1`.
   */
  getIndexOf(element: Element): number;
  /**
   * Returns the number of items of the whole list, as of the last `render()`.
   */
  getCount(): number;
  /**
   * Returns the measured row height, or `0` before the first measurement.
   */
  getRowHeight(): number;
  /**
   * Removes the listeners and the element.
   */
  destroy(): void;
}
