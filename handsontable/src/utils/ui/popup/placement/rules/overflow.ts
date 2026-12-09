/**
 * Limits a position to the range a popup may start in. A range whose maximum is below its minimum
 * is a popup larger than the viewport: the bound listed last wins, so `preferMin` keeps the popup's
 * leading edge at the minimum, and its absence keeps the popup's trailing edge at the maximum.
 *
 * @param {number} value The position to limit.
 * @param {number} min The lowest position that keeps the popup's start edge in the viewport.
 * @param {number} max The highest position that keeps the popup's end edge in the viewport.
 * @param {boolean} preferMin Whether the minimum wins when the range is empty.
 * @returns {number} The position inside the range, or the preferred bound when there is none.
 */
export function clampIntoRange(value: number, min: number, max: number, preferMin: boolean): number {
  return preferMin ?
    Math.max(min, Math.min(value, max)) :
    Math.min(max, Math.max(value, min));
}

/**
 * Moves a page-absolute popup back inside the viewport on the vertical axis, after its side was
 * chosen (DEV-3623). The edges are the window's scroll offset and that offset plus the viewport's
 * height without a horizontal scrollbar. A popup taller than the viewport keeps its top edge.
 *
 * @param {number} top The popup's top, in page coordinates.
 * @param {number} height The popup's height.
 * @param {number} scrollY The window's vertical scroll offset.
 * @param {number} clientHeight The viewport's height without a horizontal scrollbar.
 * @returns {number} The clamped top.
 */
export function clampTopToViewport(top: number, height: number, scrollY: number, clientHeight: number): number {
  return clampIntoRange(top, scrollY, scrollY + clientHeight - height, true);
}

/**
 * Moves a page-absolute popup back inside the viewport on the horizontal axis, after its side was
 * chosen (DEV-3623). A popup wider than the viewport keeps the edge the window cannot scroll to: the
 * left edge in an LTR document, the right edge in an RTL one. The document's direction decides, not
 * the popup's, because the document is what scrolls.
 *
 * The box's left edge is `scrollX` in page coordinates whatever sits at the viewport's edges: a gutter moves
 * the page's origin with the box. Only its width differs from the viewport's.
 *
 * @param {number} left The popup's left, in page coordinates.
 * @param {number} width The popup's width.
 * @param {number} scrollX The window's horizontal scroll offset.
 * @param {number} boxWidth The width of the box a `fixed` element is laid out in (`getViewportBox()`).
 * @param {boolean} isDocumentRtl Whether the document is right-to-left.
 * @returns {number} The clamped left.
 */
export function clampLeftToViewport(
  left: number, width: number, scrollX: number, boxWidth: number, isDocumentRtl: boolean
): number {
  return clampIntoRange(left, scrollX, scrollX + boxWidth - width, !isDocumentRtl);
}

/**
 * The distance the comment editor keeps from the viewport's edges when it is shrunk or clamped into
 * the viewport.
 */
export const VIEWPORT_MARGIN = 8;

/**
 * Caps the given size so it never exceeds the viewport (minus any reserved
 * scrollbar widths and 2 * margin) on each axis. The comment editor shrinks to
 * it so it never renders larger than the visible viewport (most common on mobile portrait
 * screens).
 *
 * @param {{ width: number, height: number }} size The desired size.
 * @param {object} viewport Viewport dimensions.
 * @param {number} viewport.innerWidth Viewport inner width in pixels.
 * @param {number} viewport.innerHeight Viewport inner height in pixels.
 * @param {number} [viewport.verticalScrollbarWidth] Width of the vertical scrollbar, if any.
 * @param {number} [viewport.horizontalScrollbarWidth] Height of the horizontal scrollbar, if any.
 * @param {number} [margin] Distance to keep from the viewport edges. Defaults to `VIEWPORT_MARGIN`.
 * @returns {{ width: number, height: number }} The capped size.
 */
export function shrinkSizeToViewport(
  size: { width: number; height: number },
  viewport: {
    innerWidth: number;
    innerHeight: number;
    verticalScrollbarWidth?: number;
    horizontalScrollbarWidth?: number;
  },
  margin = VIEWPORT_MARGIN
): { width: number; height: number } {
  const {
    innerWidth,
    innerHeight,
    verticalScrollbarWidth = 0,
    horizontalScrollbarWidth = 0,
  } = viewport;
  const maxWidth = Math.max(0, innerWidth - verticalScrollbarWidth - (2 * margin));
  const maxHeight = Math.max(0, innerHeight - horizontalScrollbarWidth - (2 * margin));

  return {
    width: Math.min(size.width, maxWidth),
    height: Math.min(size.height, maxHeight),
  };
}

/**
 * Clamps a rectangle's document-space x/y so it remains fully inside the
 * viewport, accounting for page scroll and reserved scrollbar widths.
 *
 * When the rect is wider/taller than the available viewport area (which can
 * happen if `shrinkSizeToViewport` was not applied first), the function
 * prefers the top/left edge so the rect stays anchored to the visible area
 * rather than wrapping into negative coordinates.
 *
 * @param {{ x: number, y: number, width: number, height: number }} rect The target rectangle.
 * @param {object} viewport Viewport dimensions and scroll offsets.
 * @param {number} viewport.innerWidth Viewport inner width in pixels.
 * @param {number} viewport.innerHeight Viewport inner height in pixels.
 * @param {number} viewport.scrollX Horizontal page scroll offset.
 * @param {number} viewport.scrollY Vertical page scroll offset.
 * @param {number} [viewport.verticalScrollbarWidth] Width of the vertical scrollbar, if any.
 * @param {number} [viewport.horizontalScrollbarWidth] Height of the horizontal scrollbar, if any.
 * @param {number} [margin] Distance to keep from the viewport edges. Defaults to `VIEWPORT_MARGIN`.
 * @returns {{ x: number, y: number }} The clamped x/y.
 */
export function clampPositionToViewport(
  rect: { x: number; y: number; width: number; height: number },
  viewport: {
    innerWidth: number;
    innerHeight: number;
    scrollX: number;
    scrollY: number;
    verticalScrollbarWidth?: number;
    horizontalScrollbarWidth?: number;
  },
  margin = VIEWPORT_MARGIN
): { x: number; y: number } {
  const {
    innerWidth,
    innerHeight,
    scrollX,
    scrollY,
    verticalScrollbarWidth = 0,
    horizontalScrollbarWidth = 0,
  } = viewport;
  const leftEdge = scrollX;
  const topEdge = scrollY;
  const rightEdge = scrollX + innerWidth - verticalScrollbarWidth;
  const bottomEdge = scrollY + innerHeight - horizontalScrollbarWidth;
  let { x, y } = rect;

  if (x < leftEdge) {
    x = leftEdge + margin;
  } else if (x + rect.width > rightEdge) {
    x = Math.max(leftEdge + margin, rightEdge - rect.width - margin);
  }

  if (y < topEdge) {
    y = topEdge + margin;
  } else if (y + rect.height > bottomEdge) {
    y = Math.max(topEdge + margin, bottomEdge - rect.height - margin);
  }

  return { x, y };
}
