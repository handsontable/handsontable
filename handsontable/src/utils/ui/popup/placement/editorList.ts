import { getVerticalRoom, getVisibleVerticalRange, type WindowScrollInlineMetrics } from './geometry';
import { clampIntoRange } from './rules/overflow';
import type { PlacementDirection, PlacementRect } from './types';

/**
 * Everything the placement of an editor's list reads. The list is `position: fixed` and anchored at
 * the editor's holder (the element around the editor's field), below it and on its inline-start
 * edge unless a side has no room.
 */
export interface EditorListPlacementInput {
  /**
   * The edited cell's box in viewport coordinates. The vertical room is measured from it.
   */
  cell: PlacementRect;
  /**
   * The editor holder's box in viewport coordinates. The list is written against it, not against
   * the cell, which keeps the 1px the holder is moved by for the cell's border.
   */
  holder: PlacementRect;
  /**
   * The box the `fixed` list is laid out in (`getFixedContainingBlockRect()`), in viewport
   * coordinates: the viewport, or an ancestor with a `transform`, a `filter`, or containment.
   */
  block: PlacementRect;
  /**
   * The viewport's height without a horizontal scrollbar (`documentElement.clientHeight`).
   */
  viewportHeight: number;
  /**
   * The grid's direction. It decides the physical property the inline position is written to.
   */
  direction: PlacementDirection;
  /**
   * The list's rendered size.
   */
  list: { width: number; height: number };
  /**
   * What the horizontal decision reads. It is measured in the grid, from the grid's inline-start
   * edge, unlike the vertical one.
   */
  inline: {
    /**
     * The edited cell's inline-start offset and width, as `getEditedCellRect()` gives them.
     */
    cellStart: number;
    cellWidth: number;
    /**
     * The width of the grid's workspace (`view.getWorkspaceWidth()`).
     */
    workspaceWidth: number;
    /**
     * Set when the window scrolls the grid's columns: the room is then the viewport's
     * (`getWindowScrollInlineMetrics()`), not the workspace's.
     */
    windowScroll?: WindowScrollInlineMetrics | null;
  };
}

/**
 * Which side of the cell the list opens on, on each axis, and the room it measured.
 */
export interface EditorListSides {
  flipsVertically: boolean;
  spaceAbove: number;
  spaceBelow: number;
  flipsHorizontally: boolean;
  spaceInlineStart: number;
  spaceInlineEnd: number;
}

/**
 * Where an editor's list is written: `top`, and `left` or `right`, against its containing block.
 * Only one inline property is ever set; the owner clears the other, or a value left from the other
 * direction fights the new one.
 */
export interface EditorListPosition {
  top: number;
  inlineProperty: 'left' | 'right';
  inlineValue: number;
}

/**
 * Decides the side an editor's list opens on, on both axes.
 *
 * Vertically it opens above the cell only when it does not fit below and there is more room above
 * than below plus the cell. The room is the cell's distance to the edges of the part of the
 * containing block the viewport shows. Horizontally it opens toward the inline start only when it
 * does not fit toward the inline end and there is more room on the inline start; that room is the
 * grid's workspace, or the viewport when the window scrolls the columns.
 *
 * The list's height here is the height it has when the decision is made. An owner that then caps
 * the height to the room of the chosen side (`spaceAbove` or `spaceBelow`) keeps the decision and
 * asks `computeEditorListPosition()` with the height the list has after the cap is applied, read
 * again from the list: the rendered box is taller than the height the cap writes, by its borders.
 *
 * @param {EditorListPlacementInput} input What the placement reads.
 * @returns {EditorListSides}
 */
export function decideEditorListSides(input: EditorListPlacementInput): EditorListSides {
  const { cell, block, viewportHeight, list, inline } = input;
  const { spaceAbove, spaceBelow } = getVerticalRoom(
    { top: cell.top, bottom: cell.top + cell.height }, block, viewportHeight
  );
  let spaceInlineStart = inline.cellStart + inline.cellWidth;
  let { workspaceWidth } = inline;

  if (inline.windowScroll) {
    spaceInlineStart = Math.max(spaceInlineStart + inline.windowScroll.inlineStartOffset, 0);
    workspaceWidth = inline.windowScroll.viewportWidth;
  }

  const spaceInlineEnd = workspaceWidth - spaceInlineStart + inline.cellWidth;

  return {
    flipsVertically: list.height > spaceBelow && spaceAbove > spaceBelow + cell.height,
    spaceAbove,
    spaceBelow,
    flipsHorizontally: list.width > spaceInlineEnd && spaceInlineStart > spaceInlineEnd,
    spaceInlineStart,
    spaceInlineEnd,
  };
}

/**
 * Works out where an editor's list is written for the sides it opens on.
 *
 * The top is the holder's bottom edge, or the holder's top edge less the list's height when it
 * opens above, kept inside the visible part of the containing block; a list taller than that part
 * keeps its top edge, because the first options matter more than the last. The inline position
 * lines the list up with the holder's inline-start edge, or moves it back by what it overhangs the
 * cell by when it opens toward the inline start. An LTR grid writes `left`, an RTL grid `right`,
 * each from the containing block's own edge.
 *
 * @param {EditorListPlacementInput} input What the placement reads, with the list's rendered size
 * read after any cap of its height was applied.
 * @param {object} sides The sides the list opens on.
 * @param {boolean} sides.flipsVertically Whether it opens above the cell.
 * @param {boolean} sides.flipsHorizontally Whether it opens toward the inline start.
 * @returns {EditorListPosition}
 */
export function computeEditorListPosition(
  input: EditorListPlacementInput,
  sides: Pick<EditorListSides, 'flipsVertically' | 'flipsHorizontally'>
): EditorListPosition {
  const { holder, block, viewportHeight, direction, list, inline } = input;
  const visible = getVisibleVerticalRange(block, viewportHeight);
  const wantedTop = sides.flipsVertically ? holder.top - list.height : holder.top + holder.height;
  const top = clampIntoRange(wantedTop, visible.top, visible.bottom - list.height, true) - block.top;
  const offset = sides.flipsHorizontally ? -(list.width - inline.cellWidth) : 0;

  if (direction === 'rtl') {
    return {
      top,
      inlineProperty: 'right',
      inlineValue: (block.left + block.width) - (holder.left + holder.width) + offset,
    };
  }

  return { top, inlineProperty: 'left', inlineValue: holder.left + offset - block.left };
}

/**
 * Caps the height of an editor's list at the room of the side it opens on
 * (`HandsontableEditor#limitDropdownIfNeeded`).
 *
 * A `fixed` box adds no scrollable overflow, so what hangs past its containing block cannot be
 * reached by scrolling the page: an uncapped list keeps its last rows off screen. The list never
 * gets shorter than one row, so it cannot collapse to a sliver that hides every choice;
 * `computeEditorListPosition()` then lifts it until its bottom meets the viewport's.
 *
 * @param {number} wantedHeight The height the list has with every row it wants to show.
 * @param {number} spaceAvailable The room on the side the list opens on.
 * @param {number} rowHeight The height of one row; `0` counts as 1px.
 * @returns {number} The height to give the list.
 */
export function capEditorListHeight(wantedHeight: number, spaceAvailable: number, rowHeight: number): number {
  return Math.max(Math.min(wantedHeight, spaceAvailable), rowHeight || 1);
}

/**
 * Caps the height of a list of choices to whole rows (`AutocompleteEditor#limitDropdownIfNeeded`,
 * which the autocomplete and dropdown editors use in place of `capEditorListHeight()`).
 *
 * A list that fits keeps the height it wants. One that does not shows whole rows only and stops one
 * row short of the room, because the rendered rows carry a border the row height does not count;
 * it never shows less than one row. Without a row height nothing can be worked out, and the list
 * keeps the height it has.
 *
 * @param {number} wantedHeight The height the list has with every choice it wants to show.
 * @param {number} spaceAvailable The room on the side the list opens on.
 * @param {number} rowHeight The height of one row.
 * @returns {number|null} The height to give the list, or `null` to leave it as it is.
 */
export function capEditorListHeightToRows(
  wantedHeight: number, spaceAvailable: number, rowHeight: number
): number | null {
  if (wantedHeight <= spaceAvailable) {
    return wantedHeight;
  }

  if (rowHeight === 0) {
    return null;
  }

  return Math.max(Math.ceil(spaceAvailable / rowHeight) - 1, 1) * rowHeight;
}
