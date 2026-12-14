import type { PlacementDirection, PlacementRect, PlacementScroll } from './types';

/**
 * Everything the placement of the Comments editor reads. The editor is page-absolute (`position:
 * absolute` against the initial containing block), so its position is in page coordinates: the
 * viewport coordinate plus the window's scroll offset.
 */
export interface CommentEditorPlacementInput {
  /**
   * The box of the cell the editor is anchored at (`getBoundingClientRect()`), in viewport
   * coordinates. For a comment on a hidden row or column it is a neighbor's cell.
   */
  cell: PlacementRect;
  /**
   * The width the editor moves past toward the inline end: the anchor's width, which for a merged
   * block spans its columns, or 0 when the anchor column comes before the rendered ones.
   */
  anchorWidth: number;
  /**
   * The height the editor moves down by when it is anchored at the row above a hidden one, else 0.
   */
  anchorRowOffset: number;
  /**
   * Whether the anchor spans more than one column. The editor then moves 1px to the left, which in
   * an LTR grid puts it onto the merged block's last border. An RTL grid keeps the same 1px.
   */
  spansColumns: boolean;
  /**
   * The height of the merged block the editor takes, or `undefined` when it keeps its own height. A
   * flipped editor lines its bottom up with the block's instead of the cell's.
   */
  blockHeight: number | undefined;
  /**
   * The editor's size as the editor reports it (`CommentEditor#getSize()`, the field's size).
   */
  editor: { width: number; height: number };
  /**
   * The viewport's size with its scrollbars (`innerWidth`, `innerHeight`), and the box a `fixed` element
   * is laid out in (`getViewportBox()`): its left edge and right edge, and where page x = 0 sits in it
   * (`originX`). A page with nothing reserved at its edges has the box from 0 to `innerWidth` less the
   * vertical scrollbar, which is what the two edges default to, and the origin defaults to the box's left
   * edge less the scroll offset. The two edges are the part of the viewport the window shows
   * (`getVisibleRangeX()`), which is the box itself unless the root element is transformed.
   */
  viewport: { innerWidth: number; innerHeight: number; boxLeft?: number; boxRight?: number; originX?: number };
  /**
   * The widths of the window's scrollbars that take space, 0 for a scrollbar that is not shown.
   */
  scrollbars: { vertical: number; horizontal: number };
  /**
   * The window's scroll offset.
   */
  scroll: PlacementScroll;
  /**
   * The grid's direction.
   */
  direction: PlacementDirection;
}

/**
 * Where the Comments editor opens, before it is shrunk and clamped into the viewport.
 */
export interface CommentEditorPosition {
  /**
   * The left edge in page coordinates.
   */
  x: number;
  /**
   * The top edge in page coordinates.
   */
  y: number;
  /**
   * Whether the editor opens above its anchor's bottom edge because it does not fit below.
   */
  flipsUp: boolean;
}

/**
 * Works out where the Comments editor opens: top-aligned with its cell and at the cell's inline end,
 * or flipped.
 *
 * - In an LTR grid it flips to the left of the cell when it does not fit before the box's right
 *   edge (the viewport's less the vertical scrollbar); it then ends 1px before the cell.
 * - In an RTL grid it opens on the left of the cell, and flips to the right of it only when it would
 *   start before the visible left edge of the viewport (the window's scroll offset in page coordinates on a
 *   page nothing moves, and not under a transformed root element); it then starts 1px past the anchor. The
 *   RTL test reads no viewport width.
 * - It flips up when it does not fit above the viewport's bottom edge less the horizontal scrollbar;
 *   its bottom then sits 1px above the bottom of the merged block, or of the cell.
 *
 * Neither flip checks that the other side fits. The owner shrinks the editor and clamps it into the
 * viewport afterwards (`shrinkSizeToViewport()`, `clampPositionToViewport()` in `rules/overflow.ts`).
 *
 * @param {CommentEditorPlacementInput} input What the placement reads.
 * @returns {CommentEditorPosition}
 */
export function computeCommentEditorPosition(input: CommentEditorPlacementInput): CommentEditorPosition {
  const { cell, anchorWidth, editor, viewport, scrollbars, scroll } = input;
  // Where page x = 0 sits in the viewport. With nothing reserved at the left edge it is the negated scroll.
  const originX = viewport.originX ?? (viewport.boxLeft ?? 0) - scroll.x;
  const boxRight = viewport.boxRight ?? viewport.innerWidth - scrollbars.vertical;
  let x = cell.left - originX + anchorWidth - (input.spansColumns ? 1 : 0);
  let y = cell.top + scroll.y + input.anchorRowOffset;
  let flipsUp = false;

  if (input.direction === 'rtl') {
    x -= (editor.width + anchorWidth);

    // The visible left edge in page coordinates: where the shown part of the viewport starts, less where page
    // x = 0 sits. It is the scroll offset on a page nothing moves, and not that under a transformed root element.
    if (x < Math.max(viewport.boxLeft ?? 0, 0) - originX) {
      x = cell.left - originX + anchorWidth + 1;
    }

  } else if (cell.left + cell.width + editor.width > boxRight) {
    x = cell.left - originX - editor.width - 1;
  }

  if (cell.top + editor.height > viewport.innerHeight - scrollbars.horizontal) {
    y -= (editor.height - (input.blockHeight ?? cell.height) + 1);
    flipsUp = true;
  }

  return { x, y, flipsUp };
}

/**
 * Works out how far the Comments editor moves up so its top edge reaches the top edge of the cell's
 * selection border, which is drawn above the cell's box. It never moves above the window's top edge.
 * The owner asks only for an editor that sits on its own cell: not flipped, not clamped, and not
 * anchored at a neighbor of a hidden row or column.
 *
 * @param {number} overhang How far the selection border reaches above the cell's box.
 * @param {number} y The editor's top edge in page coordinates.
 * @param {number} scrollY The window's vertical scroll offset.
 * @returns {number}
 */
export function computeSelectionBorderReach(overhang: number, y: number, scrollY: number): number {
  return Math.min(overhang, y - scrollY);
}
