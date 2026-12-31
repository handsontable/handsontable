import { getComposedEventTargetEl, getDeepActiveElement } from '../../../helpers/dom/element';
import { createCheckbox } from '../../../utils/ui/controls/checkbox';
import type { CheckboxHandle } from '../../../utils/ui/controls/types';
import { createWindowedView } from '../../../utils/ui/list/windowedView';
import type { ListItem } from '../../../utils/ui/list/types';
import type { UiContext } from '../../../utils/ui/types';

const BLOCK = 'ht-filters-value-list';
const ITEM_CLASS = `${BLOCK}__item`;
const ACTIVE_ATTRIBUTE = 'data-ht-active';
/**
 * The number of values above which the list draws only the rows near its visible part.
 */
const WINDOW_ABOVE = 20;
/**
 * The number of values a Page Up or a Page Down moves while the row height is not known.
 */
const DEFAULT_PAGE_SIZE = 5;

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

interface Row extends ListItem {
  item: ValueListItem;
}

/**
 * Creates the list of the "Filter by value" section: a `ul` of native checkboxes, each named by its
 * value through its `label`.
 *
 * The list is one Tab stop at most, and the owner decides whether it is one at all: no checkbox is
 * in the Tab order, the arrow keys move the focus between the values, and Tab is handed to the
 * owner. A long list draws only the rows near its visible part, and the value that holds the focus
 * stays drawn while the list scrolls away from it.
 *
 * @param {ValueListOptions} options The list options.
 * @returns {ValueList}
 */
export function createValueList(options: ValueListOptions): ValueList {
  const {
    rootDocument, eventManager, ariaTags, iconHost, getItems, viewportHeight,
    onToggle, onFocus, onLeaveUp, onEscape, onTab,
  } = options;
  // A value can be a number, an empty string, or equal to another once it is written as text, so
  // the key of a row comes from its object, not from its value.
  const rowsByItem = new WeakMap<ValueListItem, Row>();
  const checkboxes = new WeakMap<HTMLLIElement, CheckboxHandle>();
  let rows: Row[] = [];
  let active = -1;
  let nextKey = 0;

  /**
   * Returns the row of a value, the same object on every call, so the view fills its element once.
   *
   * @param {ValueListItem} item The value.
   * @returns {Row}
   */
  const toRow = (item: ValueListItem): Row => {
    let row = rowsByItem.get(item);

    if (!row) {
      row = { key: `value-${nextKey}`, item };
      nextKey += 1;
      rowsByItem.set(item, row);
    }

    return row;
  };

  const view = createWindowedView<Row>({
    rootDocument,
    eventManager,
    ariaTags,
    iconHost,
    className: BLOCK,
    getItems: () => rows,
    getPinned: () => active,
    windowAbove: WINDOW_ABOVE,
    getHiddenViewportHeight: () => viewportHeight,
    renderItem: (li, row) => {
      const label = row.item.visualValue ?? '';
      let checkbox = checkboxes.get(li);

      if (!checkbox) {
        checkbox = createCheckbox({ rootDocument, eventManager, ariaTags, iconHost, label });
        // The arrow keys move between the values; Tab leaves the list. One value is the list's Tab stop
        // (`afterDraw`), the others are not.
        checkbox.control.tabIndex = -1;
        checkboxes.set(li, checkbox);
        li.classList.add(ITEM_CLASS);
        li.appendChild(checkbox.element);
      } else {
        checkbox.setLabel(label);
      }

      // A label wider than the list is cut with an ellipsis; the title holds the whole of it. It is
      // on the text, not on the row: a title names a list item, and the row would be read twice.
      (checkbox.element.lastElementChild as HTMLElement).title = label;
    },
    // The checked state is written after every draw, not when an element is filled: "Select all"
    // changes it on the objects the rows already hold.
    afterDraw: (li, index) => {
      const checkbox = checkboxes.get(li);

      checkbox?.setChecked(rows[index].item.checked === true);
      li.toggleAttribute(ACTIVE_ATTRIBUTE, index === active);

      if (checkbox) {
        checkbox.control.tabIndex = index === getTabStopIndex() ? 0 : -1;
      }
    },
  });
  const { element } = view;

  /**
   * Returns the value that is the list's one Tab stop (a roving stop, as in a listbox): the current value, or,
   * with none, the first value the list shows. A Tab from the control before the list, or a Shift+Tab from the
   * one after it, lands there.
   *
   * @returns {number}
   */
  function getTabStopIndex() {
    if (active !== -1) {
      return active;
    }

    const rowHeight = view.getRowHeight();
    const firstShown = rowHeight > 0 ? Math.floor(element.scrollTop / rowHeight) : 0;

    return Math.min(firstShown, rows.length - 1);
  }

  const hasFocus = () => {
    const focused = getDeepActiveElement(rootDocument);

    return focused !== null && element.contains(focused);
  };

  /**
   * Makes a value the current one and gives its checkbox the focus.
   *
   * @param {number} index The index of the value.
   * @returns {boolean} `false` when there is no such value.
   */
  const focusItem = (index: number) => {
    if (index < 0 || index >= rows.length) {
      return false;
    }

    active = index;
    // The current value is pinned, so it is drawn before it is revealed and focused.
    view.redraw();
    view.reveal(index);

    const li = view.getItemElement(index);

    if (li) {
      checkboxes.get(li)?.control.focus({ preventScroll: true });
    }

    return true;
  };

  /**
   * Returns the number of values a page move covers: the rows the list shows.
   *
   * @returns {number}
   */
  const getPageSize = () => {
    const rowHeight = view.getRowHeight();

    return rowHeight > 0 ? Math.max(Math.floor((element.clientHeight || viewportHeight) / rowHeight), 1) :
      DEFAULT_PAGE_SIZE;
  };

  /**
   * Returns the index a key moves the focus to, or `null` for a key that moves nothing.
   *
   * @param {string} key The pressed key.
   * @returns {number|null}
   */
  const getMoveTarget = (key: string): number | null => {
    const last = rows.length - 1;

    switch (key) {
      case 'ArrowDown': return Math.min(active + 1, last);
      case 'ArrowUp': return Math.max(active - 1, 0);
      case 'Home': return 0;
      case 'End': return last;
      case 'PageDown': return Math.min(active + getPageSize(), last);
      case 'PageUp': return Math.max(active - getPageSize(), 0);
      default: return null;
    }
  };

  /**
   * Answers a key pressed on a value. A key the list uses does not travel on: the menu around the
   * list answers the same keys for its own items.
   *
   * @param {KeyboardEvent} event The keydown event.
   */
  const onKeyDown = (event: KeyboardEvent) => {
    const { key } = event;

    if (key === 'Escape') {
      event.stopPropagation();
      onEscape?.(event);

    } else if (key === 'Tab') {
      // Tab travels on: the column menu moves the focus between the controls of the panel.
      onTab?.(event);

    } else if (key === 'ArrowUp' && active <= 0) {
      event.preventDefault();
      event.stopPropagation();
      onLeaveUp?.();

    } else if (key === 'Enter') {
      // Enter toggles the value, as Space does natively.
      event.preventDefault();
      event.stopPropagation();
      view.getItemElement(active)?.querySelector('input')?.click();

    } else if (key === ' ') {
      // The browser toggles the checkbox itself.
      event.stopPropagation();

    } else {
      const target = getMoveTarget(key);

      if (target !== null) {
        event.preventDefault();
        event.stopPropagation();
        focusItem(target);
      }
    }
  };

  const clearActive = () => {
    if (active !== -1) {
      active = -1;
      view.redraw();
    }
  };

  const removeListeners = [
    eventManager.addEventListener(element, 'keydown', (event: Event) => onKeyDown(event as KeyboardEvent)),
    eventManager.addEventListener(element, 'change', (event: Event) => {
      const input = event.target as HTMLInputElement;
      const index = view.getIndexOf(input);

      if (index !== -1) {
        rows[index].item.checked = input.checked;
        onToggle?.(rows[index].item, index);
      }
    }),
    eventManager.addEventListener(element, 'focusin', (event: Event) => {
      const index = view.getIndexOf(event.target as Element);
      const cameFromOutside = !element.contains((event as FocusEvent).relatedTarget as Node | null);

      if (index !== -1 && index !== active) {
        const previous = view.getItemElement(active);

        active = index;
        previous?.removeAttribute(ACTIVE_ATTRIBUTE);
        view.getItemElement(index)?.setAttribute(ACTIVE_ATTRIBUTE, '');

        // The Tab stop moves with the current value.
        view.redraw();

        if (cameFromOutside) {
          // Tab lands on the first value the list shows, which can be cut by the list's edge.
          view.reveal(index);
        }
      }

      if (cameFromOutside) {
        onFocus?.();
      }
    }),
    // The focus that lands on another element takes the current value with it: the list shows it
    // only while the keyboard is on a value. A `focusout` cannot tell: a press on a field of the
    // menu reports no element the focus goes to, as a window that loses the focus does, and that
    // one must keep the value.
    eventManager.addEventListener(element.ownerDocument, 'focusin', (event: Event) => {
      // The composed target: with the menu in a shadow root, the document hears the host as the
      // target of a focus that moved inside the list.
      if (!element.contains(getComposedEventTargetEl(event))) {
        clearActive();
      }
    }),
  ];

  return {
    element,
    render: () => {
      rows = getItems().map(toRow);

      if (active >= rows.length) {
        active = -1;
      }

      view.render();
    },
    focusItem,
    getActive: () => active,
    clearActive,
    hasFocus,
    destroy: () => {
      removeListeners.forEach(remove => remove());
      view.destroy();
      rows = [];
      active = -1;
    },
  };
}
