import { getWindowScrollInlineMetrics } from '../../../utils/ui/popup/placement/geometry';
import {
  getDropdownInlineSpace,
  shouldFlipDropdownHorizontally,
} from '../controllers/positioning';

/**
 * A grid instance reduced to the DOM measurements the helper reads, so each case can state the layout it
 * measures: the viewport's width and the grid root's box. The `offsetLeft` chain and the scroll are there
 * too, so a helper that reads them gives a wrong value instead of throwing.
 *
 * @param {object} layout The measurements.
 * @param {boolean} layout.rtl Whether the grid's layout direction is RTL.
 * @param {number} layout.clientWidth The viewport's width (`documentElement.clientWidth`).
 * @param {object} layout.rootRect The grid root's box in viewport coordinates.
 * @param {number} [layout.tableOffsetLeft] The holder's left edge in document coordinates.
 * @param {number} [layout.scrollX] The page's horizontal scroll.
 * @returns {object} The stand-in instance.
 */
function createHot({ rtl, clientWidth, rootRect, tableOffsetLeft = 600, scrollX = 3770 }) {
  // The viewport box reads the root element's owner document and window: a page with nothing reserved at its
  // edges, where the window is as wide as the root element.
  const rootDocument = {
    documentElement: { clientWidth, clientHeight: 800, getBoundingClientRect: () => ({ left: -scrollX }) },
  };

  rootDocument.documentElement.ownerDocument = rootDocument;
  rootDocument.defaultView = { innerWidth: clientWidth, getComputedStyle: () => ({ scrollbarGutter: 'auto' }) };

  return {
    isRtl: () => rtl,
    rootDocument,
    rootElement: { getBoundingClientRect: () => rootRect },
    // What the LTR branch read before it used the root's box: the `offsetLeft` chain and the page's scroll.
    view: { getTableOffset: () => ({ left: tableOffsetLeft, top: 0 }) },
    rootWindow: { scrollX },
  };
}

describe('MultiSelectEditor positioning on a page the window scrolls', () => {
  it('keeps a list near the viewport\'s right edge on an RTL page from flipping off screen (the reported case)', () => {
    // A 1280 px viewport, the page scrolled to its inline end (scrollX -3770), the root as wide as the page
    // (3770-5050). `getEditedCellRect()` counts `start` from the root's right edge, so `start + width` is
    // `root.right - cell.left`.
    const hot = createHot({
      rtl: true,
      clientWidth: 1280,
      rootRect: { left: 3770, right: 5050, width: 1280 },
    });
    const metrics = getWindowScrollInlineMetrics(hot);
    const listWidth = 366;
    const nearRightEdge = getDropdownInlineSpace({ start: 5050 - 1200 - 1, width: 101 }, 1000, metrics);
    const nearLeftEdge = getDropdownInlineSpace({ start: 5050 - 200 - 1, width: 101 }, 1000, metrics);

    // Cell 1100-1200: 180 px from the viewport's right edge to the cell's left edge, 1201 px of room to the
    // left. The list fits there, so it opens from the cell's right edge toward the left.
    expect(nearRightEdge).toEqual({ spaceInlineStart: 180, spaceInlineEnd: 1201 });
    expect(shouldFlipDropdownHorizontally(listWidth, nearRightEdge.spaceInlineStart, nearRightEdge.spaceInlineEnd))
      .toBe(false);
    // Cell 100-200: only 201 px to the left, so the list flips toward the right.
    expect(nearLeftEdge).toEqual({ spaceInlineStart: 1180, spaceInlineEnd: 201 });
    expect(shouldFlipDropdownHorizontally(listWidth, nearLeftEdge.spaceInlineStart, nearLeftEdge.spaceInlineEnd))
      .toBe(true);
  });
});
