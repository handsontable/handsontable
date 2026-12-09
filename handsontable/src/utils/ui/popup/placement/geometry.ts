import type { HotInstance } from '../../../../core/types';

/**
 * The readers every popup placement measures with: the box a `fixed` popup is laid out in, the part of
 * it the viewport shows, and the viewport an editor's list measures its horizontal room against when
 * the window scrolls the grid's columns. One module, so two surfaces that measure the same thing cannot
 * drift apart. The placement engine builds on it; until then the editors read it directly.
 *
 * `getFixedContainingBlockRect()` stays declared in `helpers/dom/element.ts`, because the full build
 * exposes every helper of that module as `Handsontable.dom`, and is re-exported here.
 */
import { getFixedContainingBlockRect } from '../../../../helpers/dom/element';
import { establishesFixedContainingBlock } from '../../../../helpers/dom/fixedContainingBlock';

export { getFixedContainingBlockRect };

/**
 * The box a `position: fixed` element is laid out in, in viewport coordinates, and where the page's
 * own x origin sits in it.
 */
export type ViewportBox = {
  left: number;
  top: number;
  right: number;
  bottom: number;
  /**
   * Where page x = 0 sits in the viewport: the box's left edge less the window's horizontal scroll
   * offset. A page coordinate is a viewport one less this value. It is not the negated scroll offset
   * when a scrollbar gutter pushes the box's left edge away from the window's, and not the box's left
   * edge less the scroll offset when the root element is transformed (it is measured then).
   */
  originX: number;
};

/**
 * Reads where page x = 0 sits in the viewport: the left edge of the box a page-absolute element is laid out in,
 * which is the initial containing block, or the root element when that one is transformed or positioned.
 *
 * Without a transform the box's left edge less the window's scroll is that place, and no probe is needed. A
 * transformed root element is the containing block of the box and of every absolute descendant, and its
 * rectangle already moves with the window's scroll, so the same subtraction takes the scroll off twice. The
 * root element's own rectangle tells the two apart: on a page with nothing between the viewport and the page,
 * its left edge less the scroll offset (`rect.left + scrollX`) is the box's left edge. When it is not, an empty
 * `position: absolute; left: 0` probe reads the place the engine laid out.
 *
 * @param {Document} rootDocument The document of the grid.
 * @param {Window} rootWindow The window of the grid.
 * @param {number} boxLeft The left edge of the box a `fixed` element is laid out in.
 * @returns {number}
 */
function readPageOriginX(rootDocument: Document, rootWindow: Window, boxLeft: number): number {
  const { documentElement } = rootDocument;
  const { scrollX } = rootWindow;
  const origin = boxLeft - scrollX;

  if (Math.abs(documentElement.getBoundingClientRect().left + scrollX - boxLeft) < 1) {
    return origin;
  }

  const probe = rootDocument.createElement('div');

  probe.style.cssText = 'position: absolute; top: 0; left: 0; width: 1px; height: 0; visibility: hidden; '
    + 'pointer-events: none; margin: 0; padding: 0; border: 0;';
  documentElement.appendChild(probe);

  const { left, width } = probe.getBoundingClientRect();

  probe.remove();

  return width > 0 ? left : origin;
}

/**
 * Measures the box every popup places itself in: the part of the viewport a `position: fixed` element
 * covers. A popup reads its edges from here and never from `scrollX`, `innerWidth` or `clientWidth` on
 * its own, because a reserved scrollbar gutter (`scrollbar-gutter: stable both-edges`), a vertical
 * scrollbar and a scrollbar drawn on the left each move the box away from them in a different way.
 *
 * The box is measured on every call, with an empty `left: 0; right: 0` probe that runs only when the page
 * can have a gutter (see `getFixedContainingBlockRect()`). The vertical edges are the viewport's: `top` is
 * 0 and `bottom` is `clientHeight`. A menu that is not placed yet can make the document overflow, so an
 * owner that must read the box after it wrote the menu's top reads it again then.
 *
 * `getFixedContainingBlockRect()` of the root element is the box of the viewport itself: no ancestor can
 * make a containing block for the root's fixed children.
 *
 * `originX` is read apart from the box (`readPageOriginX()`), because a transformed root element makes
 * the box scroll with the page.
 *
 * @param {Document} rootDocument The document of the grid.
 * @param {Window} rootWindow The window of the grid.
 * @returns {ViewportBox}
 */
export function getViewportBox(rootDocument: Document, rootWindow: Window): ViewportBox {
  const block = getFixedContainingBlockRect(rootDocument.documentElement);

  return {
    left: block.left,
    top: block.top,
    right: block.left + block.width,
    bottom: block.top + block.height,
    originX: readPageOriginX(rootDocument, rootWindow, block.left),
  };
}

/**
 * The rectangle an `IntersectionObserver` with the document as its root intersects against, in viewport
 * coordinates: the part of the viewport box (`getViewportBox()`) the viewport shows.
 *
 * The two are the same box until a transformed root element makes the root element itself the box a `fixed`
 * element is laid out in. That box moves with the window's scroll and spans the whole document, while the
 * observer's root stays the viewport: counting `rootMargin` insets against the box then shrinks the root past
 * the anchor (the box's right edge lies beyond the viewport's, its left edge goes negative when the page is
 * scrolled), the anchor reads as clipped and nothing is armed. Each edge is therefore the one that is nearer to
 * the middle: the box's, or the viewport's. The left edge also keeps the width of a reserved gutter on both
 * edges, which the viewport's own left edge is moved by and a box that lost the gutter to the scroll is not.
 * Where the page is not transformed the box lies inside the viewport already, and nothing changes.
 *
 * Measured against `IntersectionObserverEntry#rootBounds` in Chromium and WebKit, with and without a gutter, a
 * transformed root element, and the window scrolled on either axis.
 *
 * @param {Document} rootDocument The document of the observer's root.
 * @param {Window} rootWindow The window of that document.
 * @returns {{ left: number, top: number, right: number, bottom: number }} The root rectangle.
 */
export function getObserverRootBox(
  rootDocument: Document,
  rootWindow: Window
): { left: number, top: number, right: number, bottom: number } {
  const box = getViewportBox(rootDocument, rootWindow);
  const { documentElement } = rootDocument;
  const { scrollbarGutter } = rootWindow.getComputedStyle(documentElement);
  const gutter = typeof scrollbarGutter === 'string' && scrollbarGutter.includes('both-edges')
    ? Math.max(rootWindow.innerWidth - documentElement.clientWidth, 0)
    : 0;

  return {
    left: Math.max(box.left, gutter, 0),
    top: Math.max(box.top, 0),
    right: Math.min(box.right, documentElement.clientWidth),
    bottom: Math.min(box.bottom, documentElement.clientHeight),
  };
}

/**
 * Reads the horizontal stretch of the viewport the window shows, in viewport coordinates: from 0, or from
 * the width of what is reserved at the left (a gutter on both edges, a scrollbar drawn on the left), to the
 * root element's client width.
 *
 * Where nothing makes the root element the box a `fixed` element is laid out in, that box is the stretch.
 * A transformed root element is the box instead, and its edges move with the transform and the window's
 * scroll, so the stretch is read from what the page reserves: the width of a gutter on both edges, or 0, to
 * `clientWidth`. A scrollbar drawn on the left of a transformed page is not told apart from the shift, and
 * reads as 0.
 *
 * @param {Document} rootDocument The document of the grid.
 * @param {Window} rootWindow The window of the grid.
 * @param {{ left: number, right: number }} box The box a `fixed` element is laid out in (`getViewportBox()`).
 * @returns {{ left: number, right: number }} The edges, the left one never below 0.
 */
export function getVisibleRangeX(
  rootDocument: Document,
  rootWindow: Window,
  box: { left: number, right: number }
): { left: number, right: number } {
  const { documentElement } = rootDocument;
  const style = rootWindow.getComputedStyle(documentElement);

  if (!establishesFixedContainingBlock(style)) {
    return { left: Math.max(box.left, 0), right: box.right };
  }

  const { scrollbarGutter } = style;
  const reservesGutter = typeof scrollbarGutter === 'string' && scrollbarGutter.includes('both-edges');

  return {
    left: reservesGutter ? Math.max(rootWindow.innerWidth - documentElement.clientWidth, 0) : 0,
    right: documentElement.clientWidth,
  };
}

/**
 * The vertical stretch of the viewport an editor's `fixed` list can be seen in, in viewport coordinates.
 */
export type VisibleVerticalRange = {
  top: number;
  bottom: number;
};

/**
 * Intersects the box a `fixed` list is laid out in with the viewport.
 *
 * Without a transformed ancestor that box is the viewport, so the result is the viewport. With one, the box
 * is that ancestor, which scrolls with the page: on a page the window scrolls, its bottom can lie far below
 * the viewport's, and room measured to it opens a list into space nobody can see. The room the editors
 * measure is what is both inside the box (an ancestor that clips its content cuts the list there) and
 * inside the viewport.
 *
 * A box wholly above the viewport collapses to a zero-height range at the viewport's top, so no list flips there.
 * A box wholly below it collapses at its own top, so a cell inside it still measures room above.
 *
 * @param {{ top: number, height: number }} block The box the `fixed` list is laid out in
 * (`getFixedContainingBlockRect()`).
 * @param {number} viewportHeight The viewport's height (`documentElement.clientHeight`).
 * @returns {VisibleVerticalRange} The top and bottom edges of the visible part of the box.
 */
export function getVisibleVerticalRange(
  block: { top: number, height: number },
  viewportHeight: number
): VisibleVerticalRange {
  const top = Math.max(block.top, 0);

  return {
    top,
    bottom: Math.max(Math.min(block.top + block.height, viewportHeight), top),
  };
}

/**
 * Measures the room above and below an edited cell for the editor's `fixed` list: the cell's distance to
 * the top and bottom edges of `getVisibleVerticalRange()`. Both editors that flip their list vertically
 * read it here, so the two cannot drift apart.
 *
 * @param {{ top: number, bottom: number }} cellRect The edited cell's box in viewport coordinates.
 * @param {{ top: number, height: number }} block The box the `fixed` list is laid out in
 * (`getFixedContainingBlockRect()`).
 * @param {number} viewportHeight The viewport's height (`documentElement.clientHeight`).
 * @returns {{ spaceAbove: number, spaceBelow: number }} The room above and below the cell, never negative.
 */
export function getVerticalRoom(
  cellRect: { top: number, bottom: number },
  block: { top: number, height: number },
  viewportHeight: number
): { spaceAbove: number, spaceBelow: number } {
  const visible = getVisibleVerticalRange(block, viewportHeight);

  return {
    spaceAbove: Math.max(cellRect.top - visible.top, 0),
    spaceBelow: Math.max(visible.bottom - cellRect.bottom, 0),
  };
}

/**
 * The viewport an editor's list measures its horizontal room against when the window scrolls the grid's
 * columns.
 *
 * `inlineStartOffset` is the distance from the viewport's inline-start edge to the grid's: the grid's left
 * edge in LTR, and in RTL the distance from the viewport's right edge to the grid root's right edge.
 * Added to `getEditedCellRect()`'s `start + width`, which counts from that same edge of the grid, it gives
 * the room from the viewport's inline-start edge to the cell's inline end. `viewportWidth` is the inline-end
 * boundary that room is measured up to.
 */
export type WindowScrollInlineMetrics = {
  inlineStartOffset: number;
  viewportWidth: number;
};

/**
 * Measures the viewport the horizontal flip of an editor's list uses when the window scrolls the grid's
 * columns (`view.isHorizontallyScrollableByWindow()`). `HandsontableEditor#flipDropdownHorizontallyIfNeeded()`
 * (and so the `autocomplete` and `dropdown` editors) and `MultiSelectEditor` both read it here, so the two
 * cannot drift apart: the multiselect once copied the old formula, bug included.
 *
 * `getEditedCellRect()` measures the cell from the grid root's inline-start edge, which is its RIGHT edge in
 * RTL, so under RTL the offset runs from the viewport's right edge to the root's right edge. The left-based
 * offset LTR once used (`getTableOffset().left - scrollX`), applied under RTL, was off by the page's horizontal
 * scroll, so once the page was scrolled toward its inline end every list flipped. LTR reads the root's left
 * edge as well: `getTableOffset()` follows the `offsetLeft` chain, which ignores the `translate` of an
 * ancestor, so a grid inside one was placed by the wrong amount and its list overflowed the viewport.
 *
 * The room is the viewport's, never the containing block's that the lists write `right` against
 * (`getFixedContainingBlockRect()`): a transformed ancestor makes that block a box that scrolls with the
 * page, and the list is not clipped to it, so a decision measured against it flips every list again once
 * the page scrolls.
 *
 * @param {HotInstance} hot The grid whose editor opens the list.
 * @returns {WindowScrollInlineMetrics} The offset of the grid's inline-start edge and the viewport's width.
 */
export function getWindowScrollInlineMetrics(hot: HotInstance): WindowScrollInlineMetrics {
  // The space is viewport-relative, so the inline-end boundary is the viewport's too, not the holder's
  // `offsetWidth`. Both edges are the box's, so a reserved gutter is not counted as room.
  const box = getViewportBox(hot.rootDocument, hot.rootWindow);

  return computeWindowScrollInlineMetrics(
    hot.rootElement.getBoundingClientRect(),
    box.right - box.left,
    hot.isRtl(),
    box.left
  );
}

/**
 * The arithmetic of `getWindowScrollInlineMetrics()`, on values already read, so the placement engine
 * and its fixture replay share it with the editors.
 *
 * @param {{ left: number, right: number }} rootRect The grid root's box in viewport coordinates.
 * @param {number} viewportWidth The width of the box the popup is laid out in (`getViewportBox()`).
 * @param {boolean} isRtl Whether the grid's layout direction is RTL.
 * @param {number} [boxLeft] The left edge of that box. 0 for a page with no gutter on the left.
 * @returns {WindowScrollInlineMetrics}
 */
export function computeWindowScrollInlineMetrics(
  rootRect: { left: number, right: number },
  viewportWidth: number,
  isRtl: boolean,
  boxLeft = 0
): WindowScrollInlineMetrics {
  return {
    inlineStartOffset: isRtl ? boxLeft + viewportWidth - rootRect.right : rootRect.left - boxLeft,
    viewportWidth,
  };
}
