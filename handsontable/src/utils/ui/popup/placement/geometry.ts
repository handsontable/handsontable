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
export { getFixedContainingBlockRect } from '../../../../helpers/dom/element';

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
  // `offsetWidth`.
  return computeWindowScrollInlineMetrics(
    hot.rootElement.getBoundingClientRect(),
    hot.rootDocument.documentElement.clientWidth,
    hot.isRtl()
  );
}

/**
 * The arithmetic of `getWindowScrollInlineMetrics()`, on values already read, so the placement engine
 * and its fixture replay share it with the editors.
 *
 * @param {{ left: number, right: number }} rootRect The grid root's box in viewport coordinates.
 * @param {number} viewportWidth The viewport's width (`documentElement.clientWidth`).
 * @param {boolean} isRtl Whether the grid's layout direction is RTL.
 * @returns {WindowScrollInlineMetrics}
 */
export function computeWindowScrollInlineMetrics(
  rootRect: { left: number, right: number },
  viewportWidth: number,
  isRtl: boolean
): WindowScrollInlineMetrics {
  return {
    inlineStartOffset: isRtl ? viewportWidth - rootRect.right : rootRect.left,
    viewportWidth,
  };
}
