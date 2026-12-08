import type { PlacementDirection } from './types';

/**
 * The room an error popup keeps from the edges of its limit, in pixels.
 */
export const ERROR_POPUP_PADDING = 12;

/**
 * A box in viewport coordinates, by its four edges.
 */
export interface ErrorPopupBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * Where an error popup goes, in viewport coordinates (the popup is `position: fixed`), and the size it is
 * capped to when the limit is smaller than the popup.
 */
export interface ErrorPopupPosition {
  left: number;
  top: number;
  maxWidth?: number;
  maxHeight?: number;
}

/**
 * Works out the box an error popup stays inside: the grid's box cut to the viewport, or the viewport when the
 * grid has no box. The port of hyperformula-ui's `resolveLimit()`.
 *
 * @param {{ width: number, height: number }} viewport The viewport's size (`innerWidth`, `innerHeight`).
 * @param {ErrorPopupBounds} [bounds] The grid's box.
 * @returns {ErrorPopupBounds}
 */
export function resolveErrorPopupLimit(
  viewport: { width: number; height: number },
  bounds?: ErrorPopupBounds,
): ErrorPopupBounds {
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
 * Caps the popup's size to the room inside the limit, and moves a box that leaves the limit back into it.
 *
 * @param {{ left: number, top: number }} start Where the popup would go.
 * @param {{ width: number, height: number }} size The capped size.
 * @param {{ width: number, height: number }} popup The popup's own size.
 * @param {ErrorPopupBounds} limit The limit.
 * @returns {ErrorPopupPosition}
 */
function clampIntoLimit(
  start: { left: number; top: number },
  size: { width: number; height: number },
  popup: { width: number; height: number },
  limit: ErrorPopupBounds,
): ErrorPopupPosition {
  let { left, top } = start;

  if (left + size.width > limit.right) {
    left = limit.right - size.width - ERROR_POPUP_PADDING;
  }

  if (left < limit.left) {
    left = limit.left + ERROR_POPUP_PADDING;
  }

  if (top + size.height > limit.bottom) {
    top = limit.bottom - size.height - ERROR_POPUP_PADDING;
  }

  if (top < limit.top + ERROR_POPUP_PADDING) {
    top = limit.top + ERROR_POPUP_PADDING;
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
 * @param {ErrorPopupBounds} limit The limit.
 * @returns {{ width: number, height: number }}
 */
function capToLimit(popup: { width: number; height: number }, limit: ErrorPopupBounds) {
  return {
    width: Math.min(popup.width, Math.max(0, limit.right - limit.left - (ERROR_POPUP_PADDING * 2))),
    height: Math.min(popup.height, Math.max(0, limit.bottom - limit.top - (ERROR_POPUP_PADDING * 2))),
  };
}

/**
 * Works out where an error popup opens next to its cell: top-aligned with the cell, at the cell's inline end
 * (the right in LTR, the left in RTL), on the other side when it does not fit, then moved back inside the limit.
 * The port of hyperformula-ui's `EndViewportAnchoredStrategy`, so the popup opens where the Formula Builder
 * error popup opens.
 *
 * @param {object} input What the placement reads.
 * @param {{ left: number, top: number, width: number, height: number }} input.cell The cell's box.
 * @param {{ width: number, height: number }} input.popup The popup's own size.
 * @param {{ width: number, height: number }} input.viewport The viewport's size.
 * @param {ErrorPopupBounds} [input.bounds] The grid's box.
 * @param {PlacementDirection} input.direction The grid's direction.
 * @returns {ErrorPopupPosition}
 */
export function computeErrorPopupPosition(input: {
  cell: { left: number; top: number; width: number; height: number };
  popup: { width: number; height: number };
  viewport: { width: number; height: number };
  bounds?: ErrorPopupBounds;
  direction: PlacementDirection;
}): ErrorPopupPosition {
  const { cell, popup, direction } = input;
  const limit = resolveErrorPopupLimit(input.viewport, input.bounds);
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

  return clampIntoLimit({ left, top: cell.top }, size, popup, limit);
}

/**
 * Works out where an error popup opens when another popup of the same cell (a comment box) is shown: flush
 * under that box, on its inline-start edge, or flush above it when there is no room below inside the limit.
 * The box it stacks on is not moved. Then the popup is moved back inside the limit, as at its cell.
 *
 * @param {object} input What the placement reads.
 * @param {ErrorPopupBounds} input.base The box of the popup this one stacks on.
 * @param {{ width: number, height: number }} input.popup The popup's own size.
 * @param {number} input.gap The gap between the two popups.
 * @param {{ width: number, height: number }} input.viewport The viewport's size.
 * @param {ErrorPopupBounds} [input.bounds] The grid's box.
 * @param {PlacementDirection} input.direction The grid's direction.
 * @returns {ErrorPopupPosition}
 */
export function computeStackedErrorPopupPosition(input: {
  base: ErrorPopupBounds;
  popup: { width: number; height: number };
  gap: number;
  viewport: { width: number; height: number };
  bounds?: ErrorPopupBounds;
  direction: PlacementDirection;
}): ErrorPopupPosition {
  const { base, popup, gap, direction } = input;
  const limit = resolveErrorPopupLimit(input.viewport, input.bounds);
  const size = capToLimit(popup, limit);
  const left = direction === 'rtl' ? base.right - size.width : base.left;
  const fitsBelow = base.bottom + gap + size.height <= limit.bottom - ERROR_POPUP_PADDING;
  const top = fitsBelow ? base.bottom + gap : base.top - gap - size.height;

  return clampIntoLimit({ left, top }, size, popup, limit);
}
