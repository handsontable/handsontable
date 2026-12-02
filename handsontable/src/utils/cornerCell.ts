import { CLONE_TOP_INLINE_START_CORNER } from '../3rdparty/walkontable/src/overlay/constants';
import type { HotInstance } from '../core/types';
import type { Overlay } from '../3rdparty/walkontable/src/overlay/regions/_base';

/**
 * Tells whether the grid renders a corner header cell, the cell where the row headers and the column
 * headers meet. It exists only while both kinds of headers are on. Reads settings only, never layout.
 *
 * @param {HotInstance} hotInstance The Handsontable instance.
 * @returns {boolean}
 */
export function hasCornerCell(hotInstance: HotInstance): boolean {
  return hotInstance.hasRowHeaders() && hotInstance.hasColHeaders();
}

/**
 * The corner-header clone's table and its header section, read through the TableView's public overlay
 * accessor (`getOverlayByName`, the same entry the MergeCells plugin uses) rather than reaching into
 * `_wt.wtOverlays`. This is THIS grid's own corner, never a nested grid's: a grid rendered inside a
 * cell (the `handsontable` cell type) has its own corner clone earlier in document order, so a CSS
 * selector on the root subtree could match the inner one. The overlay reference sidesteps that
 * entirely. `getOverlayByName` is typed as a broad union (any overlay or the master table), so it is
 * narrowed to `Overlay` here - a corner name never resolves to the master instance. Returns `null`
 * before the first render (the overlay/clone is not built yet) or when there is no corner.
 *
 * @param {HotInstance} hotInstance The Handsontable instance.
 * @returns {{ table: HTMLElement, thead: HTMLElement|null }|null}
 */
export function getCornerClone(hotInstance: HotInstance): { table: HTMLElement; thead: HTMLElement | null } | null {
  const cornerOverlay =
    hotInstance.view?.getOverlayByName(CLONE_TOP_INLINE_START_CORNER) as unknown as Overlay | null;
  const wtTable = cornerOverlay?.clone?.wtTable;

  if (!wtTable?.TABLE) {
    return null;
  }

  return { table: wtTable.TABLE, thead: wtTable.THEAD ?? null };
}
