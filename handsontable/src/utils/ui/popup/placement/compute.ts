import { capHeightToViewport, clampLeftToViewport, clampTopToViewport } from './rules/overflow';
import type {
  PageAbsolutePosition,
  ParentMenuInsets,
  PlacementCursor,
  PlacementDirection,
  PlacementOffsets,
  PlacementScroll,
  PlacementViewport,
} from './types';

/**
 * How a menu decides where it opens.
 * - `fit`: below its point when it fits under `innerHeight`, else above when it fits, else below;
 *   on the inline axis the side its container's direction prefers when it fits, else the other
 *   one; then clamped to the viewport on both axes (`keepInViewport`).
 * - `below`: below and at the inline end of its point, with no flip; then clamped to the viewport
 *   on the vertical axis only (`scrollInViewport`, the Filters condition list).
 */
export type MenuPlacementMode = 'fit' | 'below';

/**
 * Everything the menu placement reads.
 */
export interface MenuPlacementInput {
  mode: MenuPlacementMode;
  cursor: PlacementCursor;
  offsets: PlacementOffsets;
  /**
   * The popup's natural size (`offsetWidth`, `offsetHeight`).
   */
  popup: { width: number; height: number };
  viewport: PlacementViewport;
  scroll: PlacementScroll;
  /**
   * The direction of the menu's container, which follows the grid's.
   */
  containerDirection: PlacementDirection;
  /**
   * The direction of the document, which decides the edge a wide menu keeps.
   */
  documentDirection: PlacementDirection;
  /**
   * Set for a submenu: it is moved by these insets of its parent menu and ignores `offsets`.
   */
  parentInsets?: ParentMenuInsets | null;
  /**
   * Whether the popup's holder is capped to the viewport's height and scrolls in itself.
   */
  capsHeight?: boolean;
}

/**
 * The cursor as `Cursor` reads a literal: whole pixels in viewport coordinates (`relative`), and the
 * same point in page coordinates.
 */
interface ReadCursor {
  top: number;
  left: number;
  topRelative: number;
  leftRelative: number;
  width: number;
  height: number;
}

/**
 * Reads the cursor the way `Cursor` reads a literal: `parseInt()` of each coordinate, then the
 * window's scroll offset added.
 *
 * @param {PlacementCursor} cursor The point and the size of its anchor.
 * @param {PlacementScroll} scroll The window's scroll offset.
 * @returns {ReadCursor}
 */
function readCursor(cursor: PlacementCursor, scroll: PlacementScroll): ReadCursor {
  const topRelative = Math.trunc(cursor.top);
  const leftRelative = Math.trunc(cursor.left);

  return {
    top: topRelative + scroll.y,
    left: leftRelative + scroll.x,
    topRelative,
    leftRelative,
    width: cursor.width ?? 0,
    height: cursor.height ?? 0,
  };
}

/**
 * The top of a menu placed below its point (`Positioner#setPositionBelowCursor`): one pixel below it
 * plus the `below` offset, or, for a submenu, level with its parent row's first item.
 *
 * @param {ReadCursor} cursor The read cursor.
 * @param {MenuPlacementInput} input The placement input.
 * @returns {number}
 */
function topBelow(cursor: ReadCursor, input: MenuPlacementInput): number {
  const { parentInsets, offsets } = input;

  if (parentInsets) {
    return cursor.top - parentInsets.paddingTop - parentInsets.borderTop;
  }

  return offsets.below + cursor.top + 1;
}

/**
 * The top of a menu placed above its point (`Positioner#setPositionAboveCursor`).
 *
 * @param {ReadCursor} cursor The read cursor.
 * @param {MenuPlacementInput} input The placement input.
 * @param {number} height The menu's height.
 * @returns {number}
 */
function topAbove(cursor: ReadCursor, input: MenuPlacementInput, height: number): number {
  const { parentInsets, offsets } = input;

  if (parentInsets) {
    return cursor.top + cursor.height - height + parentInsets.paddingTop + parentInsets.borderTop;
  }

  return offsets.above + cursor.top - height;
}

/**
 * The left of a menu placed at the inline end of its point in LTR terms, on its right
 * (`Positioner#setPositionOnRightOfCursor`).
 *
 * @param {ReadCursor} cursor The read cursor.
 * @param {MenuPlacementInput} input The placement input.
 * @returns {number}
 */
function leftOnRight(cursor: ReadCursor, input: MenuPlacementInput): number {
  const { parentInsets, offsets } = input;

  if (parentInsets) {
    return cursor.left + cursor.width + parentInsets.borderRight;
  }

  return cursor.left + offsets.right;
}

/**
 * The left of a menu placed on the left of its point (`Positioner#setPositionOnLeftOfCursor`).
 *
 * @param {ReadCursor} cursor The read cursor.
 * @param {MenuPlacementInput} input The placement input.
 * @param {number} width The menu's width.
 * @returns {number}
 */
function leftOnLeft(cursor: ReadCursor, input: MenuPlacementInput, width: number): number {
  const { parentInsets, offsets } = input;
  const left = offsets.left + cursor.left - width;

  return parentInsets ? left - parentInsets.borderLeft : left;
}

/**
 * Picks the inline side of a `fit` menu (`Positioner#updateHorizontalPosition`). An RTL container
 * prefers the left of its point and needs only the room there; an LTR one prefers the right and
 * counts the anchor's width in the room it needs. Neither test reads the `left` offset.
 *
 * @param {ReadCursor} cursor The read cursor.
 * @param {MenuPlacementInput} input The placement input.
 * @param {number} width The menu's width.
 * @returns {'left' | 'right'}
 */
function pickInlineSide(cursor: ReadCursor, input: MenuPlacementInput, width: number): 'left' | 'right' {
  if (input.containerDirection === 'rtl') {
    return cursor.leftRelative >= width ? 'left' : 'right';
  }

  return cursor.leftRelative + cursor.width + width <= input.viewport.clientWidth ? 'right' : 'left';
}

/**
 * Computes where a page-absolute menu opens: the side it takes on each axis and its clamp into the
 * viewport. A pure port of `Positioner#updatePosition` and `Cursor`, so the same inputs give the
 * same pixels.
 *
 * @param {MenuPlacementInput} input The placement input.
 * @returns {PageAbsolutePosition} The menu's `top` and `left` in page coordinates.
 */
export function computeMenuPosition(input: MenuPlacementInput): PageAbsolutePosition {
  const { viewport, scroll } = input;
  const cursor = readCursor(input.cursor, scroll);
  const width = input.popup.width;
  const height = input.capsHeight ? capHeightToViewport(input.popup.height, viewport.clientHeight) : input.popup.height;

  if (input.mode === 'below') {
    return {
      top: clampTopToViewport(topBelow(cursor, input), height, scroll.y, viewport.clientHeight),
      left: leftOnRight(cursor, input),
    };
  }

  const fitsBelow = cursor.topRelative + height <= viewport.innerHeight;
  const fitsAbove = cursor.topRelative >= height;
  const top = !fitsBelow && fitsAbove ? topAbove(cursor, input, height) : topBelow(cursor, input);
  const left = pickInlineSide(cursor, input, width) === 'right' ?
    leftOnRight(cursor, input) : leftOnLeft(cursor, input, width);

  return {
    top: clampTopToViewport(top, height, scroll.y, viewport.clientHeight),
    left: clampLeftToViewport(left, width, scroll.x, viewport.clientWidth, input.documentDirection === 'rtl'),
  };
}
