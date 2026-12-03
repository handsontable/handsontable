import type { Windowing, WindowingOptions, WindowingRange } from './types';

/**
 * The number of rows drawn above and below the visible ones when the owner gives no `overscan`.
 */
const DEFAULT_OVERSCAN = 5;

/**
 * Creates the windowing of a long list: it works out which rows the scroller shows and reports
 * the range to draw. It draws nothing itself and adds no spacer: the owner draws the range and
 * keeps the scroll height of the whole list.
 *
 * `onRangeChange` runs only when the range changed. The first range is computed at creation
 * without a call; read it with `getRange()`.
 *
 * An empty list has the range `{ first: 0, last: -1 }`. A row height that is not a positive number
 * (a hidden list measures 0) cannot be windowed: the range then covers every row, so an owner that
 * may be hidden checks the height before it asks.
 *
 * @param {WindowingOptions} options The windowing options.
 * @returns {Windowing}
 */
export function createWindowing(options: WindowingOptions): Windowing {
  const {
    eventManager, scroller, getCount, getRowHeight, overscan = DEFAULT_OVERSCAN, onRangeChange,
    getViewportHeight = () => scroller.clientHeight,
  } = options;

  /**
   * Works out the range for the scroller's current scroll position.
   *
   * @returns {WindowingRange}
   */
  const compute = (): WindowingRange => {
    const count = getCount();
    const rowHeight = getRowHeight();

    if (count <= 0) {
      return { first: 0, last: -1 };
    }

    if (!(rowHeight > 0)) {
      return { first: 0, last: count - 1 };
    }

    // A list that got shorter while it was scrolled deep still has its old scroll position until
    // the browser clamps it and reports a scroll. The range is worked out from where the clamp is
    // going to land, so the rows the viewport then shows are drawn already.
    const viewportHeight = getViewportHeight();
    const scrollTop = Math.min(scroller.scrollTop, Math.max(0, (count * rowHeight) - viewportHeight));
    const firstVisible = Math.min(count - 1, Math.max(0, Math.floor(scrollTop / rowHeight)));
    const lastVisible = Math.max(
      firstVisible,
      Math.ceil((scrollTop + viewportHeight) / rowHeight) - 1
    );

    return {
      first: Math.max(0, firstVisible - overscan),
      last: Math.min(count - 1, lastVisible + overscan),
    };
  };

  let range = compute();

  const update = () => {
    const next = compute();

    if (next.first !== range.first || next.last !== range.last) {
      range = next;
      onRangeChange(range);
    }
  };

  const removeScrollListener = eventManager.addEventListener(scroller, 'scroll', update);

  return {
    getRange: () => range,
    reveal: (index) => {
      const count = getCount();
      const rowHeight = getRowHeight();

      if (index < 0 || index >= count) {
        return;
      }

      if (rowHeight > 0) {
        const top = index * rowHeight;
        const bottom = top + rowHeight;

        if (top < scroller.scrollTop) {
          scroller.scrollTop = top;
        } else if (bottom > scroller.scrollTop + getViewportHeight()) {
          scroller.scrollTop = bottom - getViewportHeight();
        }
      }

      // The scroll event comes later; the row has to be drawn before this returns.
      update();
    },
    refresh: update,
    destroy: removeScrollListener,
  };
}
