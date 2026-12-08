import { getComposedEventTargetEl, getDeepActiveElement } from '../../../helpers/dom/element';
import { createCheckbox } from '../controls/checkbox';
import type { CheckboxHandle } from '../controls/types';
import { createWindowedView } from '../list/windowedView';
import type { ListItem } from '../list/types';
import type { ValueList, ValueListItem, ValueListOptions } from './types';

/**
 * The class of every value list. Its values carry `ht-value-list__item`.
 */
export const VALUE_LIST_CLASS_NAME = 'ht-value-list';
const ACTIVE_ATTRIBUTE = 'data-ht-active';
/**
 * The number of values above which the list draws only the rows near its visible part.
 */
const WINDOW_ABOVE = 20;
/**
 * The number of values a Page Up or a Page Down moves while the row height is not known.
 */
const DEFAULT_PAGE_SIZE = 5;

interface Row extends ListItem {
  item: ValueListItem;
}

/**
 * Creates a list of values to check: a `ul` of native checkboxes, each named by its value through
 * its `label`. The "Filter by value" section of the Filters menu is its first user.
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
    rootDocument, eventManager, ariaTags, iconHost, className, getItems, viewportHeight,
    onToggle, onFocus, onLeaveUp, onEscape, onTab,
  } = options;
  // The layer's own names come first; a surface's block name adds its own pair after them.
  const blockClassNames = className ? [VALUE_LIST_CLASS_NAME, className] : [VALUE_LIST_CLASS_NAME];
  const itemClassNames = blockClassNames.map(name => `${name}__item`);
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
    className: blockClassNames.join(' '),
    getItems: () => rows,
    getPinned: () => active,
    windowAbove: WINDOW_ABOVE,
    getHiddenViewportHeight: () => viewportHeight,
    renderItem: (li, row) => {
      const label = row.item.visualValue ?? '';
      let checkbox = checkboxes.get(li);

      if (!checkbox) {
        checkbox = createCheckbox({ rootDocument, eventManager, ariaTags, iconHost, label });
        // The arrow keys move between the values; Tab leaves the list.
        checkbox.control.tabIndex = -1;
        checkboxes.set(li, checkbox);
        li.classList.add(...itemClassNames);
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
      checkboxes.get(li)?.setChecked(rows[index].item.checked === true);
      li.toggleAttribute(ACTIVE_ATTRIBUTE, index === active);
    },
  });
  const { element } = view;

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
      event.stopPropagation();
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
