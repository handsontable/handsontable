import { getWindowScrollInlineMetrics } from '../geometry';
import { getFixedContainingBlockRect } from '../../../../../helpers/dom/element';

// The box a fixed element is laid out in is what a case states; the probe that measures it is
// `viewportBox.unit.ts`'s subject.
jest.mock('../../../../../helpers/dom/element', () => ({
  ...jest.requireActual('../../../../../helpers/dom/element'),
  getFixedContainingBlockRect: jest.fn(),
}));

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
 * @param {number} [layout.boxLeft] The left edge of the box a fixed element is laid out in (a gutter's width).
 * @param {number} [layout.scrollX] The page's horizontal scroll.
 * @returns {object} The stand-in instance.
 */
function createHot({ rtl, clientWidth, rootRect, boxLeft = 0, tableOffsetLeft = 600, scrollX = 3770 }) {
  getFixedContainingBlockRect.mockReturnValue({ left: boxLeft, top: 0, width: clientWidth, height: 720 });

  return {
    isRtl: () => rtl,
    // The page origin is read from the root element's own box: a page with nothing between the viewport
    // and the page puts it at `boxLeft - scrollX`.
    rootDocument: { documentElement: { clientWidth, getBoundingClientRect: () => ({ left: boxLeft - scrollX }) } },
    rootElement: { getBoundingClientRect: () => rootRect },
    // What the LTR branch read before it used the root's box: the `offsetLeft` chain and the page's scroll.
    view: { getTableOffset: () => ({ left: tableOffsetLeft, top: 0 }) },
    rootWindow: { scrollX },
  };
}

describe('getWindowScrollInlineMetrics', () => {
  it('measures an RTL grid from the viewport\'s right edge to the grid root\'s right edge', () => {
    // An RTL page scrolled 3770 px toward its inline end, the grid starting 600 px from the page's right
    // edge: the root spans 3770-4450 in viewport coordinates, 680 px wide in a 1280 px viewport. Neither the
    // scroll (-3770) nor the root's width (680) can stand in for the offset or the width here.
    const hot = createHot({
      rtl: true,
      clientWidth: 1280,
      rootRect: { left: 3770, right: 4450, width: 680 },
    });

    expect(getWindowScrollInlineMetrics(hot)).toEqual({ inlineStartOffset: -3170, viewportWidth: 1280 });
  });

  it('measures an LTR grid from the viewport\'s left edge to the grid\'s left edge', () => {
    // The mirror: an LTR page scrolled 3770 px, the grid starting 600 px from the page's left edge.
    const hot = createHot({
      rtl: false,
      clientWidth: 1280,
      rootRect: { left: -3170, right: -2490, width: 680 },
    });

    expect(getWindowScrollInlineMetrics(hot)).toEqual({ inlineStartOffset: -3170, viewportWidth: 1280 });
  });

  it('reads an LTR grid\'s left edge from its box, so a translating ancestor is counted', () => {
    // The same page inside `transform: translateX(40px)`: the root is drawn 40 px to the right of where the
    // `offsetLeft` chain (600) minus the scroll (3770) puts it.
    const hot = createHot({
      rtl: false,
      clientWidth: 1280,
      rootRect: { left: -3130, right: -2450, width: 680 },
    });

    expect(getWindowScrollInlineMetrics(hot)).toEqual({ inlineStartOffset: -3130, viewportWidth: 1280 });
  });

  it('counts a gutter at the left edge as no room: the offset runs from the box, and the width is the box\'s', () => {
    // A 15px gutter on both edges: the box is 1265px wide and starts at 15. In LTR the root's left edge is
    // measured from the box's, in RTL the box's right edge (1280) is where the offset starts.
    const ltr = createHot({
      rtl: false,
      clientWidth: 1265,
      boxLeft: 15,
      rootRect: { left: 115, right: 795, width: 680 },
    });
    const rtl = createHot({
      rtl: true,
      clientWidth: 1265,
      boxLeft: 15,
      rootRect: { left: 300, right: 980, width: 680 },
    });

    expect(getWindowScrollInlineMetrics(ltr)).toEqual({ inlineStartOffset: 100, viewportWidth: 1265 });
    expect(getWindowScrollInlineMetrics(rtl)).toEqual({ inlineStartOffset: 300, viewportWidth: 1265 });
  });
});
