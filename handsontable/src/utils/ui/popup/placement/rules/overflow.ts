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
 * @param {number} left The popup's left, in page coordinates.
 * @param {number} width The popup's width.
 * @param {number} scrollX The window's horizontal scroll offset.
 * @param {number} clientWidth The viewport's width without a vertical scrollbar.
 * @param {boolean} isDocumentRtl Whether the document is right-to-left.
 * @returns {number} The clamped left.
 */
export function clampLeftToViewport(
  left: number, width: number, scrollX: number, clientWidth: number, isDocumentRtl: boolean
): number {
  return clampIntoRange(left, scrollX, scrollX + clientWidth - width, !isDocumentRtl);
}

/**
 * The height of a popup whose holder is capped to the viewport (`Menu#capHeightToViewport`): its
 * natural height, or the viewport's height when it is taller. The cap subtracts the popup's own
 * chrome from the holder, so the capped box is exactly as tall as the viewport.
 *
 * @param {number} naturalHeight The popup's height without the cap.
 * @param {number} clientHeight The viewport's height without a horizontal scrollbar.
 * @returns {number} The height the popup is placed with.
 */
export function capHeightToViewport(naturalHeight: number, clientHeight: number): number {
  return clientHeight > 0 ? Math.min(naturalHeight, clientHeight) : naturalHeight;
}
