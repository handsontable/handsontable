/**
 * A box in viewport coordinates.
 */
export interface PlacementRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

/**
 * The viewport a placement measures against. `inner*` count the scrollbars, `client*` leave them out.
 */
export interface PlacementViewport {
  innerWidth: number;
  innerHeight: number;
  clientWidth: number;
  clientHeight: number;
  /**
   * The left edge of the box a `fixed` popup is laid out in (`getViewportBox()`). Defaults to 0, which is
   * right for a page with nothing reserved on its left edge, as in every recorded placement.
   */
  boxLeft?: number;
  /**
   * The width of that box. Defaults to `clientWidth`, which is right for a page with no scrollbar gutter on
   * the left.
   */
  boxWidth?: number;
}

/**
 * The window's scroll offset. In an RTL document `x` is 0 at rest and negative once the window
 * scrolls toward the inline end.
 */
export interface PlacementScroll {
  x: number;
  y: number;
}

/**
 * The text direction of a box.
 */
export type PlacementDirection = 'ltr' | 'rtl';

/**
 * The point a page-absolute popup is placed against, as its owner hands it over, and the size of
 * the anchor the point stands for. The coordinates are truncated to whole pixels first, as `Cursor`
 * does with `parseInt()`.
 */
export interface PlacementCursor {
  top: number;
  left: number;
  /**
   * What `top` and `left` are measured in. `viewport` (the default) is a literal the owner built
   * from a box, and it is what the menu library passes. `page` is a pointer event's `pageY` and
   * `pageX`, with `width` and `height` the `clientWidth` and `clientHeight` of the event's target.
   * It stays for other callers of `computeMenuPosition()`, and its unit test covers it.
   */
  coordinates?: 'viewport' | 'page';
  /**
   * The width the fit test adds to the room the popup needs on the inline end, and the width a
   * submenu moves past.
   */
  width?: number;
  /**
   * The height a submenu flipped above its parent row lines its bottom up with.
   */
  height?: number;
}

/**
 * The offsets a menu owner sets on the positioner, in pixels. `left` is subtracted from the room on
 * the inline start only when the menu is placed there; the fit test does not read it. The owner
 * passes all four on every call: the positioner keeps an offset between two opens, so an owner that
 * sets only two of them for one way of opening still places with the other two it set before.
 */
export interface PlacementOffsets {
  above: number;
  below: number;
  left: number;
  right: number;
}

/**
 * The insets of a parent menu that a submenu is moved by: the top padding and border of the parent
 * menu's `.ht_master`, and the inline borders of its `.htCore`. Whole pixels: the owner reads each
 * computed value through `parseInt()`, as the positioner does.
 */
export interface ParentMenuInsets {
  paddingTop: number;
  borderTop: number;
  borderLeft: number;
  borderRight: number;
}

/**
 * Where a page-absolute popup is written: `top` and `left` in page coordinates (the viewport
 * coordinate plus the window's scroll offset), as `position: absolute` in the initial containing
 * block reads them.
 */
export interface PageAbsolutePosition {
  top: number;
  left: number;
}
