import { createListView } from './listView';
import { createWindowing } from './windowing';
import type { ListItem, WindowedView, WindowedViewOptions, WindowingRange } from './types';

/**
 * The number of items drawn past `windowAbove` while the row height is not known yet.
 */
const UNMEASURED_EXTRA_ROWS = 5;

/**
 * Writes a length in pixels as an inline style, or removes the property for `0`.
 *
 * @param {HTMLElement} element The element.
 * @param {string} property The CSS property.
 * @param {number} pixels The length.
 */
function setLength(element: HTMLElement, property: string, pixels: number): void {
  if (pixels > 0) {
    element.style.setProperty(property, `${pixels}px`);
  } else {
    element.style.removeProperty(property);
  }
}

/**
 * Creates a list view that draws a long list in a window: the rows near the visible part, plus one
 * pinned item when it lies outside them.
 *
 * The space for the rows not drawn is a margin: above each drawn item for the rows left out before
 * it, and below the last one for the rows after it, which keeps the scroll height of the whole
 * list. It cannot be padding on the list: padding adds to the height of a scroll container's own
 * box, so the list would grow as tall as the rows it leaves out.
 *
 * The row height is measured from the first drawn item, so a list rendered while hidden draws its
 * first rows only, until `render()` or `reveal()` runs with the list shown.
 *
 * @param {WindowedViewOptions} options The view options.
 * @returns {WindowedView}
 */
export function createWindowedView<T extends ListItem>(options: WindowedViewOptions<T>): WindowedView {
  const {
    rootDocument, eventManager, ariaTags, iconHost, role, className, getItems, windowAbove,
    getHiddenViewportHeight, getPinned = () => -1, renderItem, afterDraw, onRowHeight, onActivate,
  } = options;
  let all: T[] = [];
  let range: WindowingRange = { first: 0, last: -1 };
  // The pinned item when it lies outside the drawn range, or `-1`.
  let extra = -1;
  let rowHeight = 0;
  let isRendering = false;

  const isWindowed = () => windowAbove !== undefined && all.length > windowAbove;
  const isOutsideRange = (index: number) =>
    index >= 0 && index < all.length && range.last >= range.first && (index < range.first || index > range.last);
  const countDrawn = () => range.last - range.first + 1 + (extra === -1 ? 0 : 1);

  /**
   * Returns the index, in the whole list, of the item drawn at a position of the list element.
   *
   * @param {number} position The position among the drawn items.
   * @returns {number}
   */
  const toIndex = (position: number): number => {
    if (extra !== -1 && extra < range.first) {
      return position === 0 ? extra : range.first + position - 1;
    }

    return extra !== -1 && position === range.last - range.first + 1 ? extra : range.first + position;
  };

  /**
   * Returns the position, among the drawn items, of an item of the whole list, or `-1` when it is
   * not drawn.
   *
   * @param {number} index The index in the whole list.
   * @returns {number}
   */
  const toPosition = (index: number): number => {
    // No item has a negative index, and `-1` is also how `extra` says that nothing is pinned.
    if (index < 0) {
      return -1;
    }

    if (index === extra) {
      return extra < range.first ? 0 : range.last - range.first + 1;
    }

    if (index < range.first || index > range.last) {
      return -1;
    }

    return index - range.first + (extra !== -1 && extra < range.first ? 1 : 0);
  };

  const view = createListView<T>({
    rootDocument,
    eventManager,
    ariaTags,
    iconHost,
    role,
    className,
    getItems: () => {
      const drawn = all.slice(range.first, range.last + 1);

      if (extra !== -1) {
        drawn.splice(extra < range.first ? 0 : drawn.length, 0, all[extra]);
      }

      return drawn;
    },
    getSetSize: () => (isWindowed() ? all.length : null),
    getPositionInSet: position => toIndex(position) + 1,
    renderItem: (li, item) => renderItem(li, item),
    onActivate: onActivate ? (position, event) => onActivate(toIndex(position), event) : undefined,
  });
  const { element } = view;

  /**
   * Draws the items of a range, and the pinned item when the range leaves it out, and writes the
   * space that stands for the rows not drawn.
   *
   * @param {WindowingRange} next The range to draw.
   */
  const draw = (next: WindowingRange) => {
    const isSpaced = isWindowed() && rowHeight > 0;
    const pinned = getPinned();

    range = next;
    extra = isOutsideRange(pinned) ? pinned : -1;
    view.render();

    for (let position = 0, previous = -1; position < countDrawn(); position += 1) {
      const index = toIndex(position);
      const li = view.getItemElement(position);

      if (li) {
        const isLast = position === countDrawn() - 1;

        setLength(li, 'margin-top', isSpaced ? (index - previous - 1) * rowHeight : 0);
        setLength(li, 'margin-bottom', isSpaced && isLast ? (all.length - 1 - index) * rowHeight : 0);
        afterDraw?.(li, index);
      }

      previous = index;
    }
  };

  const windowing = createWindowing({
    eventManager,
    scroller: element,
    getCount: () => (isWindowed() ? all.length : 0),
    getRowHeight: () => rowHeight,
    // A list that is not shown yet measures 0.
    getViewportHeight: () => element.clientHeight || getHiddenViewportHeight?.() || windowAbove! * rowHeight,
    onRangeChange: (next) => {
      // Only a measured, windowed list follows the scroll. Without the check a scroll event that
      // arrives after the list got short draws the windowing's empty range, and one that arrives
      // before the row height is known draws every item.
      if (!isRendering && isWindowed() && rowHeight > 0) {
        draw(next);
      }
    },
  });

  /**
   * Reads the row height from the first drawn item, in the units of `scrollTop`. A hidden list
   * measures 0 and keeps the height it had.
   *
   * The rectangle keeps the fraction of a pixel that `offsetHeight` rounds away, and that fraction
   * adds up over thousands of rows. But a rectangle is scaled by an ancestor's `transform` or
   * `zoom`, while `scrollTop` is not, so when the two differ by a pixel or more the layout height
   * is the one to use.
   */
  const measureRowHeight = () => {
    const li = view.getItemElement(0);
    const rectHeight = li?.getBoundingClientRect().height ?? 0;
    const layoutHeight = li?.offsetHeight ?? 0;
    const height = Math.abs(rectHeight - layoutHeight) < 1 ? rectHeight : layoutHeight;

    if (height > 0 && height !== rowHeight) {
      rowHeight = height;
      onRowHeight?.(rowHeight);
    }
  };

  /**
   * Draws the items it holds: all of them, or the range the windowing gives once the row height is
   * known.
   */
  const layOut = () => {
    if (!isWindowed()) {
      draw({ first: 0, last: all.length - 1 });
      measureRowHeight();

      return;
    }

    if (rowHeight <= 0) {
      draw({ first: 0, last: Math.min(all.length, windowAbove! + UNMEASURED_EXTRA_ROWS) - 1 });
    }

    measureRowHeight();

    if (rowHeight <= 0) {
      return;
    }

    // The windowing reports a changed range through `onRangeChange`; this draw covers it.
    isRendering = true;
    windowing.refresh();
    isRendering = false;
    draw(windowing.getRange());
  };

  return {
    element,
    render: () => {
      all = getItems();
      layOut();
    },
    redraw: () => draw(range),
    reveal: (index) => {
      // A list rendered while hidden and shown without another `render()` has no row height yet.
      if (isWindowed() && rowHeight <= 0) {
        layOut();
      }

      if (isWindowed() && rowHeight > 0) {
        windowing.reveal(index);
      } else if (toPosition(index) !== -1) {
        view.scrollIntoView(toPosition(index));
      }
    },
    getItemElement: (index) => {
      const position = toPosition(index);

      return position === -1 ? null : view.getItemElement(position);
    },
    getIndexOf: (target) => {
      const position = view.getIndexOf(target);

      return position === -1 ? -1 : toIndex(position);
    },
    getCount: () => all.length,
    getRowHeight: () => rowHeight,
    destroy: () => {
      windowing.destroy();
      view.destroy();
      all = [];
    },
  };
}
