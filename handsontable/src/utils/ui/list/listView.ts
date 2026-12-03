import { getDeepActiveElement } from '../../../helpers/dom/element';
import type { ListItem, ListView, ListViewOptions } from './types';

const BLOCK = 'ht-list';
const ITEM_CLASS = `${BLOCK}__item`;
const SEPARATOR_CLASS = `${BLOCK}__separator`;
const POSINSET = 'aria-posinset';
const SETSIZE = 'aria-setsize';

/**
 * What the view remembers about a drawn element.
 */
interface DrawnItem<T> {
  item: T;
  index: number;
}

/**
 * Tells whether an item is a separator.
 *
 * @param {ListItem} item The item.
 * @returns {boolean}
 */
function isSeparator(item: ListItem): boolean {
  return item.kind === 'separator';
}

/**
 * Creates a list drawn as `ul` and `li` elements.
 *
 * `render()` matches elements by `ListItem#key` and moves them into place, so an item whose key
 * stays keeps its element, and the focus on it, across a re-render. `renderItem` is called for a new
 * element and again when its item object or its index changed; the view owns the element and its
 * class, the callback owns its content and attributes.
 *
 * One `click`, one `mouseover`, and one `mouseleave` listener on the `ul` serve every item. A tap on
 * a touch screen reaches the `click` listener, so there is no separate touch path. The owner's Enter
 * and Space shortcuts call `activate()`, which runs the same `onActivate`.
 *
 * @param {ListViewOptions} options The view options.
 * @returns {ListView}
 */
export function createListView<T extends ListItem>(options: ListViewOptions<T>): ListView {
  const {
    rootDocument, eventManager, ariaTags, role, className, getItems, getSetSize, getPositionInSet,
    renderItem, onActivate, onPointerEnter,
  } = options;
  const element = rootDocument.createElement('ul');
  const elementsByKey = new Map<string, HTMLLIElement>();
  const drawn = new WeakMap<HTMLLIElement, DrawnItem<T>>();
  const removers: (() => void)[] = [];
  let items: T[] = [];
  let pointerItem: HTMLLIElement | null = null;

  element.className = className ? `${BLOCK} ${className}` : BLOCK;

  if (ariaTags && role) {
    element.setAttribute('role', role);
  }

  /**
   * Returns the drawn `li` that holds an element of the list, or `null`.
   *
   * @param {EventTarget|null} target The element.
   * @returns {HTMLLIElement|null}
   */
  const itemElementOf = (target: EventTarget | null): HTMLLIElement | null => {
    const li = (target as Element | null)?.closest?.('li') ?? null;

    return li && li.parentElement === element && drawn.has(li as HTMLLIElement) ? li as HTMLLIElement : null;
  };

  const activate = (index: number, event: Event) => {
    const item = items[index];

    if (item && !isSeparator(item)) {
      onActivate?.(index, event);
    }
  };

  /**
   * Writes `aria-setsize` and `aria-posinset` on a drawn item, or removes them.
   *
   * @param {HTMLLIElement} li The element.
   * @param {T} item The item.
   * @param {number} position The item's position among the items that are not separators.
   * @param {number} index The item's index.
   */
  const writePosition = (li: HTMLLIElement, item: T, position: number, index: number) => {
    if (!ariaTags || !getSetSize || isSeparator(item)) {
      li.removeAttribute(SETSIZE);
      li.removeAttribute(POSINSET);

      return;
    }

    li.setAttribute(SETSIZE, String(getSetSize()));
    li.setAttribute(POSINSET, String(getPositionInSet ? getPositionInSet(index) : position));
  };

  /**
   * Puts the elements in the order of `ordered`. The element that holds the focus is never moved,
   * because moving a focused element out of the DOM and back drops its focus: the others are
   * placed around it.
   *
   * @param {HTMLLIElement[]} ordered The elements in their new order.
   */
  const placeInOrder = (ordered: HTMLLIElement[]) => {
    const focused = getDeepActiveElement(rootDocument);
    const anchor = ordered.findIndex(li => li.parentElement === element && li.contains(focused));

    if (anchor === -1) {
      ordered.forEach((li, index) => {
        if (element.children[index] !== li) {
          element.insertBefore(li, element.children[index] ?? null);
        }
      });

      return;
    }

    for (let index = anchor - 1; index >= 0; index -= 1) {
      if (ordered[index].nextElementSibling !== ordered[index + 1]) {
        element.insertBefore(ordered[index], ordered[index + 1]);
      }
    }

    for (let index = anchor + 1; index < ordered.length; index += 1) {
      if (ordered[index - 1].nextElementSibling !== ordered[index]) {
        element.insertBefore(ordered[index], ordered[index - 1].nextElementSibling);
      }
    }
  };

  const render = () => {
    const keep = new Set<string>();
    const ordered: HTMLLIElement[] = [];
    let position = 0;

    items = getItems();
    items.forEach((item, index) => {
      let li = elementsByKey.get(item.key);
      const last = li ? drawn.get(li) : undefined;

      if (!li) {
        li = rootDocument.createElement('li');
        elementsByKey.set(item.key, li);
      }

      li.className = isSeparator(item) ? SEPARATOR_CLASS : ITEM_CLASS;
      keep.add(item.key);
      ordered.push(li);

      if (!last || last.item !== item || last.index !== index) {
        drawn.set(li, { item, index });
        renderItem(li, item, index);
      }

      if (!isSeparator(item)) {
        position += 1;
      }

      writePosition(li, item, position, index);
    });

    elementsByKey.forEach((li, key) => {
      if (!keep.has(key)) {
        li.remove();
        elementsByKey.delete(key);
      }
    });

    placeInOrder(ordered);
  };

  removers.push(eventManager.addEventListener(element, 'click', (event: Event) => {
    const li = itemElementOf(event.target);

    if (li) {
      activate(drawn.get(li)!.index, event);
    }
  }));
  removers.push(eventManager.addEventListener(element, 'mouseover', (event: Event) => {
    const li = itemElementOf(event.target);

    if (li && li !== pointerItem) {
      pointerItem = li;
      onPointerEnter?.(drawn.get(li)!.index, event as MouseEvent);
    }
  }));
  removers.push(eventManager.addEventListener(element, 'mouseleave', () => {
    pointerItem = null;
  }));

  return {
    element,
    render,
    activate,
    getItemElement: (index) => {
      const item = items[index];

      return item ? elementsByKey.get(item.key) ?? null : null;
    },
    getIndexOf: (target) => {
      const li = itemElementOf(target);

      return li ? drawn.get(li)!.index : -1;
    },
    scrollIntoView: (index) => {
      const item = items[index];
      const li = item ? elementsByKey.get(item.key) : undefined;

      if (!li) {
        return;
      }

      // The list element is the scroller. Only its own scroll moves: `Element#scrollIntoView()`
      // would scroll every scrollable ancestor too, the window included.
      const top = li.getBoundingClientRect().top - element.getBoundingClientRect().top + element.scrollTop;
      const bottom = top + li.offsetHeight;

      if (top < element.scrollTop) {
        element.scrollTop = top;
      } else if (bottom > element.scrollTop + element.clientHeight) {
        element.scrollTop = bottom - element.clientHeight;
      }
    },
    destroy: () => {
      removers.splice(0).forEach(remove => remove());
      elementsByKey.clear();
      items = [];
      pointerItem = null;
      element.remove();
    },
  };
}
