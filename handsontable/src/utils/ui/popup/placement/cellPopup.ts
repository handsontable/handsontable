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
 * the cell crosses (`crossing`) does not move the box: it keeps its block position on that side.
 *
 * @param {{ left: number, top: number }} start Where the popup would go.
 * @param {{ width: number, height: number }} size The capped size.
 * @param {{ width: number, height: number }} popup The popup's own size.
 * @param {CellPopupBounds} limit The limit.
 * @param {CellPopupBandCrossing} [crossing] The band edges the cell crosses.
 * @returns {CellPopupPosition}
 */
function clampIntoLimit(
  start: { left: number; top: number },
  size: { width: number; height: number },
  popup: { width: number; height: number },
  limit: CellPopupBounds,
  crossing?: CellPopupBandCrossing,
): CellPopupPosition {
  let { left, top } = start;

  if (left + size.width > limit.right) {
    left = limit.right - size.width - CELL_POPUP_PADDING;
  }

  if (left < limit.left) {
    left = limit.left + CELL_POPUP_PADDING;
  }

  if (!crossing?.bottom && top + size.height > limit.bottom) {
    top = limit.bottom - size.height - CELL_POPUP_PADDING;
  }

  if (!crossing?.top && top < limit.top + CELL_POPUP_PADDING) {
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
 * Caps the popup's size to the room inside the limit, less the padding on both sides.
 *
 * @param {{ width: number, height: number }} popup The popup's own size.
 * @param {CellPopupBounds} limit The limit.
 * @returns {{ width: number, height: number }}
 */
function capToLimit(popup: { width: number; height: number }, limit: CellPopupBounds) {
  return {
    width: Math.min(popup.width, Math.max(0, limit.right - limit.left - (CELL_POPUP_PADDING * 2))),
    height: Math.min(popup.height, Math.max(0, limit.bottom - limit.top - (CELL_POPUP_PADDING * 2))),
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
 * for it. A cell wholly above or below the window keeps the popup at its own top, with no block-axis clamp, while
 * the cell is still inside the grid's box (the page scrolled the grid away). A cell the grid's own scroll took out of
 * its box is clamped as usual, so the popup stays in the window. A cell partly under the column header or a frozen
 * row band (`slidesUnderBand`) is not clamped at that band's side, so the popup slides under the band with the cell
 * and its owner cuts it at the band's edge. The other side keeps its clamp.
 *
 * @param {object} input What the placement reads.
 * @param {{ left: number, top: number, width: number, height: number }} input.cell The cell's box.
 * @param {{ width: number, height: number }} input.popup The popup's own size.
 * @param {{ width: number, height: number }} input.viewport The viewport's size.
 * @param {CellPopupBounds} [input.bounds] The grid's box.
 * @param {PlacementDirection} input.direction The grid's direction.
 * @param {CellPopupBandCrossing} [input.slidesUnderBand] The band edges the cell crosses on the block axis.
 * @returns {CellPopupPosition}
 */
export function computeCellPopupPosition(input: {
  cell: { left: number; top: number; width: number; height: number };
  popup: { width: number; height: number };
  viewport: { width: number; height: number };
  bounds?: CellPopupBounds;
  direction: PlacementDirection;
  slidesUnderBand?: CellPopupBandCrossing;
}): CellPopupPosition {
  const { cell, popup, direction } = input;
  const gridLimit = resolveCellPopupLimit(input.viewport, input.bounds);
  const limit = fitsInLimit(popup, gridLimit) ? gridLimit : resolveCellPopupLimit(input.viewport);
  const size = capToLimit(popup, limit);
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

  const position = clampIntoLimit({ left, top: cell.top }, size, popup, limit, input.slidesUnderBand);

  if (isOutsideWindowBlockAxis(cell, input.viewport) && overlapsGridBlockAxis(cell, input.bounds)) {
    position.top = cell.top;
  }

  return position;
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
 * Works out where a popup goes that stacks on another popup of the same cell (a comment under the cell's error
 * popup): under the base popup, a gap apart, with the same inline-start edge, or above it when there is no room
 * below, then moved back inside the limit. The limit is chosen as for `computeCellPopupPosition()`. While the cell
 * slides under a band (`slidesUnderBand`), the popup is not clamped at that band's side, as the base popup is not.
 *
 * @param {object} input What the placement reads.
 * @param {CellPopupBounds} input.base The box of the popup this one stacks on.
 * @param {{ width: number, height: number }} input.popup The popup's own size.
 * @param {{ width: number, height: number }} input.viewport The viewport's size.
 * @param {CellPopupBounds} [input.bounds] The grid's box.
 * @param {number} input.gap The gap between the two popups.
 * @param {PlacementDirection} input.direction The grid's direction.
 * @param {CellPopupBandCrossing} [input.slidesUnderBand] The band edges the cell crosses on the block axis.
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
}): CellPopupPosition {
  const { base, popup, gap, direction } = input;
  const gridLimit = resolveCellPopupLimit(input.viewport, input.bounds);
  const limit = fitsInLimit(popup, gridLimit) ? gridLimit : resolveCellPopupLimit(input.viewport);
  const size = capToLimit(popup, limit);
  const left = direction === 'rtl' ? base.right - size.width : base.left;
  const below = base.bottom + gap;
  const above = base.top - gap - size.height;
  const fitsBelow = below + size.height <= limit.bottom - CELL_POPUP_PADDING;
  const fitsAbove = above >= limit.top + CELL_POPUP_PADDING;
  const top = !fitsBelow && fitsAbove ? above : below;

  return clampIntoLimit({ left, top }, size, popup, limit, input.slidesUnderBand);
}
