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
 * Checks whether a popup of this size fits inside a limit with the padding on every side.
 *
 * @param {{ width: number, height: number }} popup The popup's size.
 * @param {ErrorPopupBounds} limit The limit.
 * @returns {boolean}
 */
function fitsInLimit(popup: { width: number; height: number }, limit: ErrorPopupBounds): boolean {
  return popup.width <= limit.right - limit.left - (ERROR_POPUP_PADDING * 2) &&
    popup.height <= limit.bottom - limit.top - (ERROR_POPUP_PADDING * 2);
}

/**
 * Works out where an error popup opens next to its cell: top-aligned with the cell, at the cell's inline end
 * (the right in LTR, the left in RTL), on the other side when it does not fit, then moved back inside the limit.
 * The port of hyperformula-ui's `EndViewportAnchoredStrategy`, so the popup opens where the Formula Builder
 * error popup opens.
 *
 * The limit is the grid's box cut to the viewport. A popup larger than that box (a grid of a few rows) takes the
 * viewport as its limit instead, so it is not capped and clamped over the column headers while the page has room
 * for it. That is not in `ErrorPopup`, whose limit is always the grid's box.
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
  const gridLimit = resolveErrorPopupLimit(input.viewport, input.bounds);
  const limit = fitsInLimit(popup, gridLimit) ? gridLimit : resolveErrorPopupLimit(input.viewport);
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
 * Works out the top of a popup stacked under or over a base box inside a limit: under it when there is room,
 * otherwise over it, or `null` when neither fits.
 *
 * @param {ErrorPopupBounds} base The box the popup stacks on.
 * @param {number} height The popup's height.
 * @param {number} gap The gap between the two.
 * @param {ErrorPopupBounds} limit The limit.
 * @returns {number|null}
 */
function stackTop(base: ErrorPopupBounds, height: number, gap: number, limit: ErrorPopupBounds): number | null {
  if (base.bottom + gap + height <= limit.bottom - ERROR_POPUP_PADDING) {
    return base.bottom + gap;
  }

  if (base.top - gap - height >= limit.top + ERROR_POPUP_PADDING) {
    return base.top - gap - height;
  }

  return null;
}

/**
 * Works out the left edge of a popup put beside a base box inside a limit: on its inline-end side when there is
 * room, otherwise on its inline-start side, or `null` when neither fits.
 *
 * @param {ErrorPopupBounds} base The box the popup goes beside.
 * @param {number} width The popup's width.
 * @param {number} gap The gap between the two.
 * @param {ErrorPopupBounds} limit The limit.
 * @param {PlacementDirection} direction The grid's direction.
 * @returns {number|null}
 */
function besideLeft(
  base: ErrorPopupBounds,
  width: number,
  gap: number,
  limit: ErrorPopupBounds,
  direction: PlacementDirection,
): number | null {
  const right = base.right + gap;
  const left = base.left - gap - width;
  const fitsRight = right + width <= limit.right - ERROR_POPUP_PADDING;
  const fitsLeft = left >= limit.left + ERROR_POPUP_PADDING;

  if (direction === 'rtl') {
    if (fitsLeft) {
      return left;
    }

    return fitsRight ? right : null;
  }

  if (fitsRight) {
    return right;
  }

  return fitsLeft ? left : null;
}

/**
 * Works out where an error popup opens when another popup of the same cell (a comment box) is shown. The two
 * never overlap while the viewport has room for both. The box it stacks on is not moved. In order:
 *
 * 1. Under the box, on its inline-start edge, `gap` apart, then over it, inside the grid's box cut to the
 * viewport.
 * 2. The same two inside the viewport: the grid's box is the limit the popup prefers, not one it must keep to.
 * 3. Beside the box, top-aligned with it, `gap` apart: on its inline-end side, then on its inline-start side,
 * inside the viewport.
 * 4. When nothing fits, on the inline-end side, moved back inside the viewport (the one case that overlaps).
 *
 * `ErrorPopup` never stacks on another popup, so this order is Handsontable's own.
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
  const viewportLimit = resolveErrorPopupLimit(input.viewport);
  const limits = [resolveErrorPopupLimit(input.viewport, input.bounds), viewportLimit];

  for (let index = 0; index < limits.length; index++) {
    const limit = limits[index];
    const size = capToLimit(popup, limit);
    const top = stackTop(base, size.height, gap, limit);

    if (top !== null) {
      const left = direction === 'rtl' ? base.right - size.width : base.left;

      return clampIntoLimit({ left, top }, size, popup, limit);
    }
  }

  const size = capToLimit(popup, viewportLimit);
  const inlineEnd = direction === 'rtl' ? base.left - gap - size.width : base.right + gap;
  const left = besideLeft(base, size.width, gap, viewportLimit, direction) ?? inlineEnd;

  return clampIntoLimit({ left, top: base.top }, size, popup, viewportLimit);
}
