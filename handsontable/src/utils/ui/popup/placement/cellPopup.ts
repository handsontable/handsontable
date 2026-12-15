import type { PlacementDirection } from './types';

/**
 * The room a popup anchored at a cell keeps from the edges of its limit, in pixels.
 */
export const CELL_POPUP_PADDING = 12;

/**
 * A box in viewport coordinates, by its four edges.
 */
export interface CellPopupBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * Where a popup anchored at a cell goes, in viewport coordinates (the popup is `position: fixed`), and the size it is
 * capped to when the limit is smaller than the popup.
 */
/**
 * The band edges a cell crosses on the block axis: the edge under the column header and the frozen top rows
 * (`top`), and the edge over the frozen bottom rows (`bottom`).
 */
export interface CellPopupBandCrossing {
  top: boolean;
  bottom: boolean;
}

export interface CellPopupPosition {
  left: number;
  top: number;
  maxWidth?: number;
  maxHeight?: number;
}

/**
 * Works out the box a popup anchored at a cell stays inside: the grid's box cut to the viewport, or the viewport when the
 * grid has no box.
 *
 * @param {{ width: number, height: number }} viewport The viewport's size (`innerWidth`, `innerHeight`).
 * @param {CellPopupBounds} [bounds] The grid's box.
 * @returns {CellPopupBounds}
 */
export function resolveCellPopupLimit(
  viewport: { width: number; height: number },
  bounds?: CellPopupBounds,
): CellPopupBounds {
  if (!bounds || bounds.right - bounds.left <= 0 || bounds.bottom - bounds.top <= 0) {
    return { left: 0, top: 0, right: viewport.width, bottom: viewport.height };
  }

  return {
    left: Math.max(0, bounds.left),
    top: Math.max(0, bounds.top),
    right: Math.min(viewport.width, bounds.right),
    bottom: Math.min(viewport.height, bounds.bottom),
  };
}

/**
 * Caps the popup's size to the room inside the limit, and moves a box that leaves the limit back into it. An edge
 * the cell crosses (`crossing`) does not move the box: it keeps its block position on that side. A `reserve` keeps
 * that much room, and the padding, free under the box for the popups stacked under it. A box the bottom edge
 * moved up keeps the padding at the top too; a box that only starts near the top stays at its cell.
 *
 * @param {{ left: number, top: number }} start Where the popup would go.
 * @param {{ width: number, height: number }} size The capped size.
 * @param {{ width: number, height: number }} popup The popup's own size.
 * @param {CellPopupBounds} limit The limit.
 * @param {CellPopupBandCrossing} [crossing] The band edges the cell crosses.
 * @param {number} [reserve] The room kept under the box.
 * @param {boolean} [padsTop] Whether a box that starts less than the padding below the limit's top moves down to
 * the padding, as the comment always did.
 * @returns {CellPopupPosition}
 */
function clampIntoLimit(
  start: { left: number; top: number },
  size: { width: number; height: number },
  popup: { width: number; height: number },
  limit: CellPopupBounds,
  crossing?: CellPopupBandCrossing,
  reserve = 0,
  padsTop = false,
): CellPopupPosition {
  let { left, top } = start;

  if (left + size.width > limit.right) {
    left = limit.right - size.width - CELL_POPUP_PADDING;
  }

  if (left < limit.left) {
    left = limit.left + CELL_POPUP_PADDING;
  }

  const stackBottom = top + size.height + reserve;
  const bottomEdge = reserve > 0 ? limit.bottom - CELL_POPUP_PADDING : limit.bottom;

  const movedUp = !crossing?.bottom && stackBottom > bottomEdge;

  if (movedUp) {
    top = limit.bottom - size.height - reserve - CELL_POPUP_PADDING;
  }

  if (!crossing?.top && (top < limit.top || ((movedUp || padsTop) && top < limit.top + CELL_POPUP_PADDING))) {
    top = limit.top + CELL_POPUP_PADDING;
  }

  return {
    left,
    top,
    ...(size.width < popup.width ? { maxWidth: size.width } : {}),
    ...(size.height < popup.height ? { maxHeight: size.height } : {}),
  };
}

/**
 * Caps the popup's size to the room inside the limit, less the padding on both sides and the room kept for the
 * popups stacked under it, never under `minHeight`.
 *
 * @param {{ width: number, height: number }} popup The popup's own size.
 * @param {CellPopupBounds} limit The limit.
 * @param {number} [reserve] The room kept for the popups stacked under it.
 * @param {number} [minHeight] The height the popup does not shrink under.
 * @returns {{ width: number, height: number }}
 */
function capToLimit(popup: { width: number; height: number }, limit: CellPopupBounds, reserve = 0, minHeight = 0) {
  const room = Math.max(0, limit.bottom - limit.top - (CELL_POPUP_PADDING * 2) - reserve);

  return {
    width: Math.min(popup.width, Math.max(0, limit.right - limit.left - (CELL_POPUP_PADDING * 2))),
    height: Math.min(popup.height, Math.max(minHeight, room)),
  };
}

/**
 * Checks whether a popup of this size fits inside a limit with the padding on every side.
 *
 * @param {{ width: number, height: number }} popup The popup's size.
 * @param {CellPopupBounds} limit The limit.
 * @returns {boolean}
 */
function fitsInLimit(popup: { width: number; height: number }, limit: CellPopupBounds): boolean {
  return popup.width <= limit.right - limit.left - (CELL_POPUP_PADDING * 2) &&
    popup.height <= limit.bottom - limit.top - (CELL_POPUP_PADDING * 2);
}

/**
 * Works out where a popup anchored at a cell opens next to its cell: top-aligned with the cell, at the cell's inline end
 * (the right in LTR, the left in RTL), on the other side when it does not fit, then moved back inside the limit.
 * It opens where the formula error popup of the Formula Builder opens.
 *
 * The limit is the grid's box cut to the viewport. A popup larger than that box (a grid of a few rows) takes the
 * viewport as its limit instead, so it is not capped and clamped over the column headers while the page has room
 * for it. A popup that is already shown and follows its cell (`followsCell`) goes with a cell wholly above or below
 * the window, at the cell's own top with no block-axis clamp, while the cell is still inside the grid's box (the page
 * scrolled the grid away), and with a cell wholly before or after the window, beside it with no inline-axis clamp,
 * on the same terms. A popup that opens is always moved inside the window, so a popup opened for a cell outside it
 * can be read. A cell the grid's own scroll took out of its box is clamped as usual, so the popup stays in the
 * window. A cell partly under the column header or a frozen
 * row band (`slidesUnderBand`) is not clamped at that band's side, so the popup slides under the band with the cell
 * and its owner cuts it at the band's edge. The other side keeps its clamp.
 *
 * A `reserve` is the room the popups stacked under this one need at their smallest (the cell popup controller's
 * stack placement, `#placeStack()` in `popup/cellPopupController.ts`).
 * The popup and that room are placed as one block that never leaves the limit: the popup is moved up and capped,
 * so the popups under it fit without covering it. The cap stops at `minHeight`: when the limit holds less than the
 * popup's minimum and the reserve, the popup keeps its minimum at the limit's top edge, and the block runs past the
 * limit's bottom edge, where the window cuts it.
 *
 * @param {object} input What the placement reads.
 * @param {{ left: number, top: number, width: number, height: number }} input.cell The cell's box.
 * @param {{ width: number, height: number }} input.popup The popup's own size.
 * @param {{ width: number, height: number }} input.viewport The viewport's size.
 * @param {CellPopupBounds} [input.bounds] The grid's box.
 * @param {PlacementDirection} input.direction The grid's direction.
 * @param {CellPopupBandCrossing} [input.slidesUnderBand] The band edges the cell crosses on the block axis.
 * @param {number} [input.reserve] The room kept under the popup for the popups stacked under it.
 * @param {number} [input.minHeight] The height the popup does not shrink under. Without it, the popup shrinks to
 * the room.
 * @param {boolean} [input.followsCell] `true` when the popup is already shown and goes with its cell
 * (`resolveCellPopupFollow()`).
 * @param {boolean} [input.padsTop] Moves a popup that starts less than the padding below the limit's top down to
 * the padding (the comment's placement). Otherwise it moves only past the limit's top.
 * @returns {CellPopupPosition}
 */
export function computeCellPopupPosition(input: {
  cell: { left: number; top: number; width: number; height: number };
  popup: { width: number; height: number };
  viewport: { width: number; height: number };
  bounds?: CellPopupBounds;
  direction: PlacementDirection;
  slidesUnderBand?: CellPopupBandCrossing;
  reserve?: number;
  minHeight?: number;
  followsCell?: boolean;
  padsTop?: boolean;
}): CellPopupPosition {
  const { cell, popup, direction } = input;
  const reserve = Math.max(0, input.reserve ?? 0);
  const minHeight = Math.min(popup.height, Math.max(0, input.minHeight ?? 0));
  const gridLimit = resolveCellPopupLimit(input.viewport, input.bounds);
  const stack = { width: popup.width, height: popup.height + reserve };
  const limit = fitsInLimit(stack, gridLimit) ? gridLimit : resolveCellPopupLimit(input.viewport);
  const size = capToLimit(popup, limit, reserve, minHeight);
  let left;

  if (direction === 'rtl') {
    left = cell.left - size.width;

    if (left < limit.left) {
      left = cell.left + cell.width;
    }
  } else {
    left = cell.left + cell.width;

    if (left + size.width > limit.right) {
      left = cell.left - size.width;
    }
  }

  const position = clampIntoLimit(
    { left, top: cell.top }, size, popup, limit, input.slidesUnderBand, reserve, input.padsTop,
  );

  if (!input.followsCell) {
    return position;
  }

  if (isOutsideWindowBlockAxis(cell, input.viewport) && overlapsGridBlockAxis(cell, input.bounds)) {
    position.top = cell.top;
  }

  if (isOutsideWindowInlineAxis(cell, input.viewport) && overlapsGridInlineAxis(cell, input.bounds)) {
    position.left = direction === 'rtl' ? cell.left - size.width : cell.left + cell.width;
  }

  return position;
}

/**
 * Checks whether the cell lies wholly before or after the window on the inline axis (the page scrolled it away
 * sideways). The popup of such a cell stays beside it and leaves the window with it, as on the block axis.
 *
 * @param {{ left: number, width: number }} cell The cell's box.
 * @param {{ width: number }} viewport The viewport's size.
 * @returns {boolean}
 */
function isOutsideWindowInlineAxis(cell: { left: number; width: number }, viewport: { width: number }): boolean {
  return cell.left + cell.width <= 0 || cell.left >= viewport.width;
}

/**
 * Checks whether the cell overlaps the grid's box on the inline axis.
 *
 * @param {{ left: number, width: number }} cell The cell's box.
 * @param {CellPopupBounds} [bounds] The grid's box.
 * @returns {boolean}
 */
function overlapsGridInlineAxis(cell: { left: number; width: number }, bounds?: CellPopupBounds): boolean {
  if (!bounds) {
    return true;
  }

  return cell.left + cell.width > bounds.left && cell.left < bounds.right;
}

/**
 * Works out whether a popup placed at its cell goes with the cell when the cell is outside the window
 * (`followsCell` of `computeCellPopupPosition()`), and what its owner keeps for the next placement. A popup goes with
 * its cell only after it was placed beside it while the cell was in the window, and only while it stays open: a
 * scroll outside the grid then takes the two away together. A popup that opens for a cell outside the window is
 * moved inside the window, and stays there on later placements until its cell comes into the window.
 *
 * @param {boolean} wasBesideCell What the owner kept from the previous placement (`besideCell`).
 * @param {boolean} opening `true` when the popup opens, or opens at another cell.
 * @param {{ left: number, top: number, width: number, height: number }} cell The cell's box.
 * @param {{ width: number, height: number }} viewport The viewport's size.
 * @returns {{ followsCell: boolean, besideCell: boolean }}
 */
export function resolveCellPopupFollow(
  wasBesideCell: boolean,
  opening: boolean,
  cell: { left: number; top: number; width: number; height: number },
  viewport: { width: number; height: number },
): { followsCell: boolean; besideCell: boolean } {
  const followsCell = !opening && wasBesideCell;
  const inWindow = !isOutsideWindowBlockAxis(cell, viewport) && !isOutsideWindowInlineAxis(cell, viewport);

  return { followsCell, besideCell: inWindow || followsCell };
}

/**
 * Checks whether the cell lies wholly above or below the window. A popup of such a cell (one the pointer opened and
 * the page scrolled away) stays at its cell and leaves the window with it, as a comment does, instead of being held
 * at the window's edge over other rows.
 *
 * @param {{ top: number, height: number }} cell The cell's box.
 * @param {{ height: number }} viewport The viewport's size.
 * @returns {boolean}
 */
function isOutsideWindowBlockAxis(cell: { top: number; height: number }, viewport: { height: number }): boolean {
  return cell.top + cell.height <= 0 || cell.top >= viewport.height;
}

/**
 * Checks whether the cell overlaps the grid's box on the block axis. A cell the grid's own scroll moved out of the box
 * is clipped by the grid, so a popup kept at it would open where nothing shows its cell.
 *
 * @param {{ top: number, height: number }} cell The cell's box.
 * @param {CellPopupBounds} [bounds] The grid's box.
 * @returns {boolean}
 */
function overlapsGridBlockAxis(cell: { top: number; height: number }, bounds?: CellPopupBounds): boolean {
  if (!bounds) {
    return true;
  }

  return cell.top + cell.height > bounds.top && cell.top < bounds.bottom;
}

/**
 * Checks whether the popup a stacked popup sits on lies wholly outside the window: its cell left the window with
 * a scroll outside the grid, and the base went with it (`computeCellPopupPosition()`). The stacked popup then
 * stays under its base, at full size, and leaves the window with it.
 *
 * @param {CellPopupBounds} base The box of the popup it stacks on.
 * @param {{ width: number, height: number }} viewport The viewport's size.
 * @returns {boolean}
 */
function isBaseOutsideWindow(base: CellPopupBounds, viewport: { width: number; height: number }): boolean {
  return base.bottom <= 0 || base.top >= viewport.height || base.right <= 0 || base.left >= viewport.width;
}

/**
 * The room a stacked popup has under its base and above it, inside a limit.
 *
 * @param {CellPopupBounds} base The box of the popup it stacks on.
 * @param {CellPopupBounds} limit The limit.
 * @param {number} gap The gap between the two popups.
 * @returns {{ below: number, above: number }}
 */
function measureStackRoom(base: CellPopupBounds, limit: CellPopupBounds, gap: number) {
  return {
    below: limit.bottom - CELL_POPUP_PADDING - (base.bottom + gap),
    above: base.top - gap - (limit.top + CELL_POPUP_PADDING),
  };
}

/**
 * Works out where a popup goes that stacks on another popup of the same cell (a comment under the cell's error
 * popup): under the base popup, a gap apart, with the same inline-start edge, or above it when there is no room
 * below. The two never overlap. The limit is the grid's box cut to the viewport, or the viewport when the grid's box
 * has no room for the popup beside its base. When neither has room for the whole popup, it shrinks to the room on
 * the roomier side, down to `minHeight` (the base popup keeps that much room free, see `computeCellPopupPosition()`).
 * When even `minHeight` fits on no side (a window smaller than both minimums), it stays under its base at
 * `minHeight`, with no block-axis clamp, so the two never overlap and the window cuts the stack at its edge; only the
 * width is capped and moved back inside the limit. While the cell slides under a band (`slidesUnderBand`), the popup is not clamped at
 * that band's side, as the base popup is not. A base wholly outside the window (a scroll outside the grid took its cell
 * away) keeps the popup under it at full size, with no clamp, so the two leave the window together.
 *
 * @param {object} input What the placement reads.
 * @param {CellPopupBounds} input.base The box of the popup this one stacks on.
 * @param {{ width: number, height: number }} input.popup The popup's own size.
 * @param {{ width: number, height: number }} input.viewport The viewport's size.
 * @param {CellPopupBounds} [input.bounds] The grid's box.
 * @param {number} input.gap The gap between the two popups.
 * @param {PlacementDirection} input.direction The grid's direction.
 * @param {CellPopupBandCrossing} [input.slidesUnderBand] The band edges the cell crosses on the block axis.
 * @param {number} [input.minHeight] The height the popup can shrink to. Without it, the popup does not shrink.
 * @returns {CellPopupPosition}
 */
export function computeStackedCellPopupPosition(input: {
  base: CellPopupBounds;
  popup: { width: number; height: number };
  viewport: { width: number; height: number };
  bounds?: CellPopupBounds;
  gap: number;
  direction: PlacementDirection;
  slidesUnderBand?: CellPopupBandCrossing;
  minHeight?: number;
}): CellPopupPosition {
  const { base, popup, gap, direction } = input;

  if (isBaseOutsideWindow(base, input.viewport)) {
    return {
      left: direction === 'rtl' ? base.right - popup.width : base.left,
      top: base.bottom + gap,
    };
  }

  const minHeight = Math.min(popup.height, input.minHeight ?? popup.height);
  const gridLimit = resolveCellPopupLimit(input.viewport, input.bounds);
  const viewportLimit = resolveCellPopupLimit(input.viewport);
  const roomFor = (limit: CellPopupBounds) => {
    const room = measureStackRoom(base, limit, gap);

    return Math.max(room.below, room.above);
  };
  const limit = [
    { limit: gridLimit, need: popup.height },
    { limit: viewportLimit, need: popup.height },
    { limit: gridLimit, need: minHeight },
    { limit: viewportLimit, need: minHeight },
  ].find(({ limit: candidate, need }) => roomFor(candidate) >= need)?.limit;

  if (!limit) {
    const fallbackLimit = fitsInLimit(popup, gridLimit) ? gridLimit : viewportLimit;
    const size = { width: capToLimit(popup, fallbackLimit).width, height: minHeight };
    const left = direction === 'rtl' ? base.right - size.width : base.left;

    return clampIntoLimit({ left, top: base.bottom + gap }, size, popup, fallbackLimit, { top: true, bottom: true });
  }

  const room = measureStackRoom(base, limit, gap);
  const width = capToLimit(popup, limit).width;
  const left = direction === 'rtl' ? base.right - width : base.left;

  let height = popup.height;
  let below = true;

  if (popup.height > room.below) {
    if (popup.height <= room.above) {
      below = false;
    } else {
      below = room.below >= room.above;
      height = Math.max(minHeight, below ? room.below : room.above);
    }
  }

  const top = below ? base.bottom + gap : base.top - gap - height;

  return clampIntoLimit({ left, top }, { width, height }, popup, limit, input.slidesUnderBand);
}
