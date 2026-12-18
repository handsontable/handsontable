/**
 * A box in viewport coordinates.
 */
export interface ClipBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * The inner edges of the bands that cover the grid's scrolled part, in viewport coordinates: the column header
 * with the frozen top rows (`top`), the frozen bottom rows (`bottom`), and the row header with the frozen columns
 * on each side (`left` and `right`, whichever side the layout direction puts them on). `null` marks a side with
 * no band.
 */
export interface CellPopupBandEdges {
  top: number | null;
  bottom: number | null;
  left: number | null;
  right: number | null;
}

/**
 * How far in from each edge of a popup's box its visible part starts, in pixels. A negative inset lets the
 * popup's shadow reach the band's edge. `null` marks a side the clip leaves free.
 */
export interface CellPopupClipInsets {
  top: number | null;
  right: number | null;
  bottom: number | null;
  left: number | null;
}

/**
 * The inset of a side the clip leaves free: far enough out that the popup and its shadow are never cut there.
 */
const FREE_SIDE = '-100vmax';

/**
 * The grid's elements that draw each band: the clones of the overlays.
 */
const BAND_CLONES = {
  top: 'ht_clone_top',
  bottom: 'ht_clone_bottom',
  inlineStart: 'ht_clone_inline_start',
  inlineEnd: 'ht_clone_inline_end',
} as const;

/**
 * Checks whether a cell crosses an edge: part of it lies on each side.
 *
 * @param {number} start The cell's start on the axis.
 * @param {number} end The cell's end on the axis.
 * @param {number|null} edge The band's edge, or `null` when there is no band.
 * @returns {boolean}
 */
function crosses(start: number, end: number, edge: number | null): edge is number {
  return edge !== null && start < edge && end > edge;
}

/**
 * Computes where a popup of a cell is cut, so it slides under the headers and the frozen bands together with its
 * cell. A popup is cut only at a band edge its cell crosses: a cell whole in the scrolled part, or one drawn in a
 * frozen band itself, leaves its popup whole, and so does a side with no band (a popup past the grid's free bottom
 * or end keeps showing there). Returns `null` when nothing is cut.
 *
 * @param {ClipBox} cell The cell's box.
 * @param {ClipBox} popup The popup's box.
 * @param {CellPopupBandEdges} edges The band edges.
 * @returns {CellPopupClipInsets|null}
 */
export function computeCellPopupClip(
  cell: ClipBox,
  popup: ClipBox,
  edges: CellPopupBandEdges,
): CellPopupClipInsets | null {
  const insets: CellPopupClipInsets = {
    top: crosses(cell.top, cell.bottom, edges.top) ? edges.top - popup.top : null,
    right: crosses(cell.left, cell.right, edges.right) ? popup.right - edges.right : null,
    bottom: crosses(cell.top, cell.bottom, edges.bottom) ? popup.bottom - edges.bottom : null,
    left: crosses(cell.left, cell.right, edges.left) ? edges.left - popup.left : null,
  };

  if (insets.top === null && insets.right === null && insets.bottom === null && insets.left === null) {
    return null;
  }

  return insets;
}

/**
 * Reads which band edges a cell crosses on the block axis: the edge under the column header and the frozen top
 * rows, and the edge over the frozen bottom rows. Its popup is not clamped at those sides, so it slides under the
 * band with the cell (`computeCellPopupPosition()`).
 *
 * @param {ClipBox} cell The cell's box.
 * @param {CellPopupBandEdges} edges The band edges.
 * @returns {{ top: boolean, bottom: boolean }}
 */
export function crossesCellPopupBlockBand(cell: ClipBox, edges: CellPopupBandEdges): { top: boolean, bottom: boolean } {
  return {
    top: crosses(cell.top, cell.bottom, edges.top),
    bottom: crosses(cell.top, cell.bottom, edges.bottom),
  };
}

/**
 * Writes clip insets as a `clip-path` value, or an empty string when nothing is cut. `clip-path` also stops the
 * cut part from catching the pointer.
 *
 * @param {CellPopupClipInsets|null} insets The insets.
 * @returns {string}
 */
export function formatCellPopupClip(insets: CellPopupClipInsets | null): string {
  if (insets === null) {
    return '';
  }

  const side = (value: number | null): string => (value === null ? FREE_SIDE : `${value}px`);

  return `inset(${side(insets.top)} ${side(insets.right)} ${side(insets.bottom)} ${side(insets.left)})`;
}

/**
 * Measures the band edges of a grid from the boxes its overlay clones draw now. A clone the grid does not use
 * has no size, and its side reads `null`.
 *
 * @param {{ rootElement: HTMLElement, isRtl(): boolean }} hot The grid.
 * @returns {CellPopupBandEdges}
 */
export function measureCellPopupBandEdges(hot: { rootElement: HTMLElement, isRtl(): boolean }): CellPopupBandEdges {
  const box = (className: string): DOMRect | null => {
    const clone = hot.rootElement.querySelector(`:scope > .${className}`);
    const rect = clone ? clone.getBoundingClientRect() : null;

    return rect && rect.width > 0 && rect.height > 0 ? rect : null;
  };
  const top = box(BAND_CLONES.top);
  const bottom = box(BAND_CLONES.bottom);
  const inlineStart = box(BAND_CLONES.inlineStart);
  const inlineEnd = box(BAND_CLONES.inlineEnd);
  const rtl = hot.isRtl();
  let startEdge: number | null = null;
  let endEdge: number | null = null;

  if (inlineStart) {
    startEdge = rtl ? inlineStart.left : inlineStart.right;
  }

  if (inlineEnd) {
    endEdge = rtl ? inlineEnd.right : inlineEnd.left;
  }

  return {
    top: top ? top.bottom : null,
    bottom: bottom ? bottom.top : null,
    left: rtl ? endEdge : startEdge,
    right: rtl ? startEdge : endEdge,
  };
}

/**
 * Cuts a placed popup at the band edges its cell crosses (`computeCellPopupClip()`), or clears the cut when the cell
 * crosses none. Call it after every placement of the popup, with the edges measured for that placement
 * (`measureCellPopupBandEdges()`).
 *
 * @param {HTMLElement} popup The popup element.
 * @param {ClipBox} cell The cell's box.
 * @param {CellPopupBandEdges} edges The band edges.
 */
export function clipCellPopup(popup: HTMLElement, cell: ClipBox, edges: CellPopupBandEdges): void {
  const { left, top, right, bottom } = popup.getBoundingClientRect();
  const clip = formatCellPopupClip(computeCellPopupClip(cell, { left, top, right, bottom }, edges));

  if (popup.style.clipPath !== clip) {
    popup.style.clipPath = clip;
  }
}
