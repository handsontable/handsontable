import type { PlacementDirection, PlacementRect } from './types';

/**
 * The placement of the multi-select editor's list. The editor has no field around which a list
 * opens, so the list's wrapper is anchored at the edited cell: `position: fixed`, its top on the
 * cell's bottom edge, and its inline side at the cell's inline start, or moved back by what it
 * overhangs the cell by when it opens toward the inline start. A list that opens above its cell is
 * moved up inside the wrapper by its own `bottom`.
 *
 * The sides are decided by the rules the other editor lists use (`opensAboveCell()` and
 * `decideEditorListInlineSide()` in `editorList.ts`), and the inline position is written by
 * `computeEditorListInline()` with the anchor box as the holder. Unlike the other lists, neither
 * axis is clamped into the viewport: a list near an edge runs past it.
 */

/**
 * The edited cell as `getEditedCellRect()` gives it: `top` from the grid root's top edge, `start`
 * from the root's inline-start edge (its right edge in RTL), and the cell's size. The offsets carry
 * the compensations for the cell's borders that the cell's own box does not.
 */
export interface EditedCellRect {
  top: number;
  start: number;
  width: number;
  height: number;
}

/**
 * Builds the box the multi-select list is anchored at, in viewport coordinates: the grid root's box
 * plus the edited cell's offsets.
 *
 * @param {PlacementRect} root The grid root's box in viewport coordinates.
 * @param {EditedCellRect} cell The edited cell as `getEditedCellRect()` gives it.
 * @param {PlacementDirection} direction The grid's direction.
 * @returns {PlacementRect}
 */
export function getCellAnchorRect(
  root: PlacementRect, cell: EditedCellRect, direction: PlacementDirection
): PlacementRect {
  const left = direction === 'rtl' ?
    (root.left + root.width) - cell.start - cell.width :
    root.left + cell.start;

  return { top: root.top + cell.top, left, width: cell.width, height: cell.height };
}

/**
 * Works out the `top` of the multi-select list's wrapper against its containing block: the anchor's
 * bottom edge, on either side the list opens on, with no clamp.
 *
 * @param {Pick<PlacementRect, 'top' | 'height'>} anchor The anchor box (`getCellAnchorRect()`).
 * @param {Pick<PlacementRect, 'top'>} block The box the `fixed` wrapper is laid out in.
 * @returns {number}
 */
export function computeCellAnchoredListTop(
  anchor: Pick<PlacementRect, 'top' | 'height'>, block: Pick<PlacementRect, 'top'>
): number {
  return (anchor.top + anchor.height) - block.top;
}

/**
 * Works out the `bottom` of a multi-select list that opens above its cell, inside its wrapper,
 * which sits on the cell's bottom edge: the cell's height and 1px, so the list's bottom border sits
 * on the cell's top border.
 *
 * @param {number} cellHeight The edited cell's height (its `getBoundingClientRect()`).
 * @returns {number}
 */
export function computeFlippedListBottom(cellHeight: number): number {
  return cellHeight + 1;
}

/**
 * What the row cap of the multi-select list reads.
 */
export interface MultiSelectListRowsRead {
  /**
   * The room on the side the list opens on.
   */
  availableHeight: number;
  /**
   * The height of one entry.
   */
  entryHeight: number;
  /**
   * The list container's own padding and borders.
   */
  chromeHeight: number;
  /**
   * The height of the search field and the separator under it, or 0 without the search field.
   */
  searchHeight: number;
  /**
   * The number of entries the list holds.
   */
  entriesCount: number;
  /**
   * The `visibleRows` setting, as the editor stores it.
   */
  visibleRows: number | null | undefined;
  /**
   * The height of the list's content when nothing caps it (`visibleRows` entries, or all), with the
   * search field and the no-results text (`DropdownController#getHeight(true)`). The fit test compares
   * it, with the chrome, against the room.
   */
  naturalHeight: number;
}

/**
 * Counts the entries the multi-select list shows. A list that does not fit the room of its side
 * shows whole entries only, one fewer than fit: the row of slack absorbs the container's padding and
 * borders up to one entry, and padding and borders beyond that come off the room. A trimmed list shows
 * at least one entry, and no more than a non-zero `visibleRows`. A list that fits shows every entry,
 * or `visibleRows` of them when that is set, whatever its value (0 included).
 *
 * @param {MultiSelectListRowsRead} read What the cap reads.
 * @returns {number}
 */
export function countMultiSelectListRows(read: MultiSelectListRowsRead): number {
  const {
    availableHeight, entryHeight, chromeHeight, searchHeight, entriesCount, visibleRows, naturalHeight,
  } = read;

  if (entriesCount > 0 && availableHeight < naturalHeight + chromeHeight) {
    const chromeBeyondSlack = Math.max(chromeHeight - entryHeight, 0);
    const fittingRows = Math.max(
      Math.floor((availableHeight - chromeBeyondSlack - searchHeight) / entryHeight) - 1,
      1
    );

    return visibleRows ? Math.min(fittingRows, visibleRows) : fittingRows;
  }

  return Math.min(entriesCount, visibleRows ?? entriesCount);
}
