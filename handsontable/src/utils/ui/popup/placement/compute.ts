import { clampLeftToViewport, clampTopToViewport } from './rules/overflow';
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
 * - `free`: below and at the inline end of its point, with no flip and no clamp (a menu whose owner
 *   turns `keepInViewport` off).
 *
 * The owner maps the positioner's two flags with `keepInViewport` first: a menu with it on is `fit`
 * whatever `scrollInViewport` says, as `new Positioner(true, true)` places like `fit`. `below` is
 * for `keepInViewport` off and `scrollInViewport` on only. `Menu` turns `keepInViewport` on by
 * default, so an owner that maps `scrollInViewport` to `below` first writes other pixels.
 */
export type MenuPlacementMode = 'fit' | 'below' | 'free';

/**
 * Everything the menu placement reads.
 */
export interface MenuPlacementInput {
  mode: MenuPlacementMode;
  cursor: PlacementCursor;
  offsets: PlacementOffsets;
  /**
   * The popup's size (`offsetWidth`, `offsetHeight`). `scrollHeight` is read only for a submenu
   * placed above its parent row, as the positioner reads it there; it defaults to `height`, and
   * differs from it by the container's own borders.
   */
  popup: { width: number; height: number; scrollHeight?: number };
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
 * Reads the cursor the way `Cursor` does. A literal holds viewport coordinates: `parseInt()` of
 * each, then the window's scroll offset added. An event holds page coordinates: `parseInt()` of
 * each, and the scroll offset subtracted for the viewport ones. The two differ when the scroll
 * offset has a fraction.
 *
 * @param {PlacementCursor} cursor The point and the size of its anchor.
 * @param {PlacementScroll} scroll The window's scroll offset.
 * @returns {ReadCursor}
 */
function readCursor(cursor: PlacementCursor, scroll: PlacementScroll): ReadCursor {
  const top = Math.trunc(cursor.top);
  const left = Math.trunc(cursor.left);
  const size = { width: cursor.width ?? 0, height: cursor.height ?? 0 };

  if (cursor.coordinates === 'page') {
    return { top, left, topRelative: top - scroll.y, leftRelative: left - scroll.x, ...size };
  }

  return { top: top + scroll.y, left: left + scroll.x, topRelative: top, leftRelative: left, ...size };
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
 * @returns {number}
 */
function topAbove(cursor: ReadCursor, input: MenuPlacementInput): number {
  const { parentInsets, offsets, popup } = input;

  if (parentInsets) {
    return cursor.top + cursor.height - (popup.scrollHeight ?? popup.height) +
      parentInsets.paddingTop + parentInsets.borderTop;
  }

  return offsets.above + cursor.top - popup.height;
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
 * Computes one coordinate of a menu placed on a given side of its point, with no fit test and no
 * clamp: `top` for `above` and `below`, `left` for `left` and `right`. `computeMenuPosition()` picks
 * the sides and clamps; this is for an owner that places a side itself, as the positioner's
 * `setPosition…OfCursor()` methods do.
 *
 * @param {MenuPlacementInput} input The placement input.
 * @param {'above' | 'below' | 'left' | 'right'} side The side of the point.
 * @returns {number} The coordinate in page coordinates.
 */
export function computeMenuSidePosition(
  input: MenuPlacementInput, side: 'above' | 'below' | 'left' | 'right'
): number {
  const cursor = readCursor(input.cursor, input.scroll);

  switch (side) {
    case 'above': return topAbove(cursor, input);
    case 'below': return topBelow(cursor, input);
    case 'left': return leftOnLeft(cursor, input, input.popup.width);
    default: return leftOnRight(cursor, input);
  }
}

/**
 * Computes the `top` of a menu before the clamp into the viewport: below its point, or, in mode
 * `fit`, above it when it fits there and not below.
 *
 * It reads the viewport's `innerHeight` only, which a scrollbar does not change. An owner whose
 * unplaced menu makes the document overflow (and so grow scrollbars) writes this value first, and
 * reads the viewport's client size for the clamp only afterwards.
 *
 * @param {MenuPlacementInput} input The placement input.
 * @returns {number} The top in page coordinates.
 */
export function computeMenuUnclampedTop(input: MenuPlacementInput): number {
  const cursor = readCursor(input.cursor, input.scroll);
  const { height } = input.popup;

  if (input.mode !== 'fit') {
    return topBelow(cursor, input);
  }

  const fitsBelow = cursor.topRelative + height <= input.viewport.innerHeight;
  const fitsAbove = cursor.topRelative >= height;

  return !fitsBelow && fitsAbove ? topAbove(cursor, input) : topBelow(cursor, input);
}

/**
 * Computes the `left` of a menu before the clamp into the viewport: on the right of its point, or,
 * in mode `fit`, on the side its container's direction prefers when it fits there, else the other.
 *
 * The fit test of an LTR container reads the viewport's `clientWidth`, which a vertical scrollbar
 * narrows, so an owner reads it after the menu's `top` is written.
 *
 * @param {MenuPlacementInput} input The placement input.
 * @returns {number} The left in page coordinates.
 */
export function computeMenuUnclampedLeft(input: MenuPlacementInput): number {
  const cursor = readCursor(input.cursor, input.scroll);
  const { width } = input.popup;

  if (input.mode !== 'fit' || pickInlineSide(cursor, input, width) === 'right') {
    return leftOnRight(cursor, input);
  }

  return leftOnLeft(cursor, input, width);
}

/**
 * Computes where a page-absolute menu opens: the side it takes on each axis and its clamp into the
 * viewport, from one set of reads.
 *
 * The menu library's `Positioner` does not call this: it writes in stages and reads the viewport
 * again between them (see `computeMenuUnclampedTop()`), through the same functions this one
 * composes. With one set of reads the stages give this result, which is what the fixture replay
 * and the comparison with the `Positioner` check.
 *
 * @param {MenuPlacementInput} input The placement input.
 * @returns {PageAbsolutePosition} The menu's `top` and `left` in page coordinates.
 */
export function computeMenuPosition(input: MenuPlacementInput): PageAbsolutePosition {
  const { viewport, scroll, mode } = input;
  const { width, height } = input.popup;
  const top = computeMenuUnclampedTop(input);
  const left = computeMenuUnclampedLeft(input);

  return {
    top: mode === 'free' ? top : clampTopToViewport(top, height, scroll.y, viewport.clientHeight),
    left: mode === 'fit' ?
      clampLeftToViewport(left, width, scroll.x, viewport.clientWidth, input.documentDirection === 'rtl') : left,
  };
}
