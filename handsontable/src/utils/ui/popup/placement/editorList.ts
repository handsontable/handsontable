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
 * Works out where an editor's list is written for the sides it opens on.
 *
 * The top is the holder's bottom edge, or the holder's top edge less the list's height when it
 * opens above, kept inside the visible part of the containing block; a list taller than that part
 * keeps its top edge, because the first options matter more than the last. The inline position
 * lines the list up with the holder's inline-start edge, or moves it back by what it overhangs the
 * cell by when it opens toward the inline start. An LTR grid writes `left`, an RTL grid `right`,
 * each from the containing block's own edge.
 *
 * The sides come from `decideEditorListBlockSide()` and `decideEditorListInlineSide()`. There is no
 * function that decides both at once, on purpose: the two decisions are made at different moments.
 * The vertical one reads the list before its height is capped, and the cap reads the room that
 * decision measured. The horizontal one reads the list's width after the cap, because a cap can
 * change the width: a list of choices that starts to scroll once it is trimmed gets wider by the
 * scrollbar (`AutocompleteEditor#setDropdownHeight`).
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
  sides: { flipsVertically: boolean; flipsHorizontally: boolean }
): EditorListPosition {
  const inline = computeEditorListInline(toInlineRead(input), sides.flipsHorizontally);

  return {
    top: computeEditorListTop(toBlockRead(input), sides.flipsVertically),
    inlineProperty: inline.property,
    inlineValue: inline.value,
  };
}

/**
 * What the vertical axis of an editor list's placement reads. An owner that places one axis at a
 * time reads only this for the vertical one.
 */
export interface EditorListBlockRead {
  /**
   * The edited cell's top and height in viewport coordinates.
   */
  cell: Pick<PlacementRect, 'top' | 'height'>;
  /**
   * The editor holder's top and height in viewport coordinates.
   */
  holder: Pick<PlacementRect, 'top' | 'height'>;
  /**
   * The top and height of the box the `fixed` list is laid out in, in viewport coordinates.
   */
  block: Pick<PlacementRect, 'top' | 'height'>;
  /**
   * The viewport's height without a horizontal scrollbar.
   */
  viewportHeight: number;
  /**
   * The list's rendered height.
   */
  listHeight: number;
}

/**
 * What the horizontal axis of an editor list's placement reads.
 */
export interface EditorListInlineRead {
  /**
   * The editor holder's left and width in viewport coordinates.
   */
  holder: Pick<PlacementRect, 'left' | 'width'>;
  /**
   * The left and width of the box the `fixed` list is laid out in, in viewport coordinates.
   */
  block: Pick<PlacementRect, 'left' | 'width'>;
  /**
   * The grid's direction.
   */
  direction: PlacementDirection;
  /**
   * The list's rendered width.
   */
  listWidth: number;
  /**
   * The edited cell's inline-start offset and width, the workspace's width, and the viewport when
   * the window scrolls the columns, as `EditorListPlacementInput#inline` holds them.
   */
  inline: EditorListPlacementInput['inline'];
}

/**
 * Picks the vertical axis out of the whole input.
 *
 * @param {EditorListPlacementInput} input The whole input.
 * @returns {EditorListBlockRead}
 */
function toBlockRead(input: EditorListPlacementInput): EditorListBlockRead {
  const { cell, holder, block, viewportHeight, list } = input;

  return { cell, holder, block, viewportHeight, listHeight: list.height };
}

/**
 * Picks the horizontal axis out of the whole input.
 *
 * @param {EditorListPlacementInput} input The whole input.
 * @returns {EditorListInlineRead}
 */
function toInlineRead(input: EditorListPlacementInput): EditorListInlineRead {
  const { holder, block, direction, list, inline } = input;

  return { holder, block, direction, listWidth: list.width, inline };
}

/**
 * Decides whether an editor's list opens above its cell: only when it does not fit below and
 * there is more room above than below plus the cell
 * (`HandsontableEditor#flipDropdownVerticallyIfNeeded`). The room is the cell's distance to the
 * edges of the part of the containing block the viewport shows.
 *
 * The list's height here is the height it has before any cap. An owner that then caps the height
 * to the room of the chosen side (`spaceAbove` or `spaceBelow`) keeps the decision, and asks
 * `computeEditorListTop()` with the height read again from the list: the rendered box is taller
 * than the height the cap writes, by its borders.
 *
 * @param {EditorListBlockRead} read What the vertical axis reads, with the list's current height.
 * @returns {{ flips: boolean, spaceAbove: number, spaceBelow: number }}
 */
export function decideEditorListBlockSide(
  read: EditorListBlockRead
): { flips: boolean, spaceAbove: number, spaceBelow: number } {
  const { cell, block, viewportHeight, listHeight } = read;
  const { spaceAbove, spaceBelow } = getVerticalRoom(
    { top: cell.top, bottom: cell.top + cell.height }, block, viewportHeight
  );

  return {
    flips: listHeight > spaceBelow && spaceAbove > spaceBelow + cell.height,
    spaceAbove,
    spaceBelow,
  };
}

/**
 * Works out the `top` of an editor's list against its containing block
 * (`HandsontableEditor#flipDropdownVertically`, `#unflipDropdownVertically`, and the clamp of
 * the write).
 *
 * @param {EditorListBlockRead} read What the vertical axis reads, with the list's height read
 * after any cap was applied.
 * @param {boolean} flips Whether the list opens above its cell.
 * @returns {number}
 */
export function computeEditorListTop(read: EditorListBlockRead, flips: boolean): number {
  const { holder, block, viewportHeight, listHeight } = read;
  const visible = getVisibleVerticalRange(block, viewportHeight);
  const wantedTop = flips ? holder.top - listHeight : holder.top + holder.height;

  return clampIntoRange(wantedTop, visible.top, visible.bottom - listHeight, true) - block.top;
}

/**
 * Decides whether an editor's list opens toward the inline start: only when it does not fit
 * toward the inline end and the inline start has more room
 * (`HandsontableEditor#flipDropdownHorizontallyIfNeeded`). The room is the grid's workspace, or
 * the viewport when the window scrolls the columns.
 *
 * The width is read after the height cap was applied, never before it: the editors cap first, and
 * a trimmed list of choices that now scrolls is wider by its scrollbar. Decided with the width
 * from before the cap, such a list stays toward the inline end and overhangs by that scrollbar.
 *
 * @param {object} read The list's width, read after any cap of its height, and the room it is
 * measured in. The decision reads no box: the holder and the containing block are for the write
 * only.
 * @returns {{ flips: boolean, spaceInlineStart: number, spaceInlineEnd: number }}
 */
export function decideEditorListInlineSide(
  read: Pick<EditorListInlineRead, 'listWidth' | 'inline'>
): { flips: boolean, spaceInlineStart: number, spaceInlineEnd: number } {
  const { inline, listWidth } = read;
  let spaceInlineStart = inline.cellStart + inline.cellWidth;
  let { workspaceWidth } = inline;

  if (inline.windowScroll) {
    spaceInlineStart = Math.max(spaceInlineStart + inline.windowScroll.inlineStartOffset, 0);
    workspaceWidth = inline.windowScroll.viewportWidth;
  }

  const spaceInlineEnd = workspaceWidth - spaceInlineStart + inline.cellWidth;

  return {
    flips: listWidth > spaceInlineEnd && spaceInlineStart > spaceInlineEnd,
    spaceInlineStart,
    spaceInlineEnd,
  };
}

/**
 * Works out the inline position of an editor's list against its containing block: `left` in an
 * LTR grid, `right` in an RTL one (`HandsontableEditor#flipDropdownHorizontally`,
 * `#unflipDropdownHorizontally`).
 *
 * @param {EditorListInlineRead} read What the horizontal axis reads.
 * @param {boolean} flips Whether the list opens toward the inline start.
 * @returns {{ property: 'left' | 'right', value: number }}
 */
export function computeEditorListInline(
  read: EditorListInlineRead, flips: boolean
): { property: 'left' | 'right', value: number } {
  const { holder, block, direction, listWidth, inline } = read;
  const offset = flips ? -(listWidth - inline.cellWidth) : 0;

  if (direction === 'rtl') {
    return { property: 'right', value: (block.left + block.width) - (holder.left + holder.width) + offset };
  }

  return { property: 'left', value: holder.left + offset - block.left };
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
 * Works out the height of a list of choices that does not fit the room of its side: the trim
 * branch of `AutocompleteEditor#limitDropdownIfNeeded`, which the autocomplete and dropdown
 * editors use in place of `capEditorListHeight()`.
 *
 * A trimmed list shows whole rows only and stops one row short of the room, because the rendered
 * rows carry a border the row height does not count; it never shows less than one row.
 *
 * It answers `null` when there is nothing to trim: the list fits, or there is no row height to
 * count rows with. The engine has no height for a list that fits, because the editor does not write
 * the bare wanted height then. It writes nothing, or it restores the list through
 * `AutocompleteEditor#updateDropdownDimensions()`, which adds the compensation for a fractional
 * device pixel ratio and writes the width again. That stays with the owner.
 *
 * @param {number} wantedHeight The height the list has with every choice it wants to show.
 * @param {number} spaceAvailable The room on the side the list opens on.
 * @param {number} rowHeight The height of one row.
 * @returns {number|null} The height of the trimmed list, or `null` when the list is not trimmed.
 */
export function capEditorListHeightToRows(
  wantedHeight: number, spaceAvailable: number, rowHeight: number
): number | null {
  if (wantedHeight <= spaceAvailable || rowHeight === 0) {
    return null;
  }

  return Math.max(Math.ceil(spaceAvailable / rowHeight) - 1, 1) * rowHeight;
}
