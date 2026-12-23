import { eventTargetEl } from '../../../helpers/dom/element';
import { getViewportBox, type ViewportBox } from '../../ui/popup/placement/geometry';
import {
  computeMenuSidePosition,
  computeMenuUnclampedLeft,
  computeMenuUnclampedTop,
  type MenuPlacementInput,
  type MenuPlacementMode,
} from '../../ui/popup/placement/compute';
import { clampLeftToViewport, clampTopToViewport } from '../../ui/popup/placement/rules/overflow';
import type {
  ParentMenuInsets, PlacementCursor, PlacementOffsets, PlacementScroll,
} from '../../ui/popup/placement/types';

/**
 * Reads an inline length written in pixels.
 *
 * @param {string} value The inline style value.
 * @returns {number|null} The number of pixels, or `null` for any other value (empty, `auto`, another unit).
 */
function readPixels(value: string): number | null {
  if (!value.endsWith('px')) {
    return null;
  }

  const pixels = Number.parseFloat(value);

  return Number.isFinite(pixels) ? pixels : null;
}

/**
 * Helper class for positioning the menu and submenus in the correct place relative to the
 * cursor position (DOM element or mouse coordinates).
 *
 * The arithmetic lives in the placement engine (`utils/ui/popup/placement/compute.ts`). This class
 * reads what the engine needs from the DOM, calls it, and writes the result to the container, in
 * stages: see `updatePosition()` for why the order of the reads and the writes matters.
 *
 * @private
 * @class Positioner
 */
export class Positioner {
  /**
   * The menu container element the positioning will be applied to.
   *
   * @type {HTMLElement}
   */
  #container: HTMLElement | null = null;
  /**
   * For positioning the submenu, the parent element is used to calculate offsets to ensure that submenu
   * is positioned right next to the parent menu.
   *
   * @type {HTMLElement}
   */
  #parentContainer: HTMLElement | null = null;
  /**
   * The point the menu was last placed against, as the placement engine takes it.
   *
   * @type {PlacementCursor}
   */
  #cursor: PlacementCursor | null = null;
  /**
   * The window's scroll offset when the menu was last placed. It is read once per placement, so
   * every stage, and a side method called afterwards, measures from the same origin.
   *
   * @type {PlacementScroll}
   */
  #scroll: PlacementScroll = { x: 0, y: 0 };
  /**
   * The page coordinates of the point the container's `style.left` and `style.top` are measured from:
   * the padding box of its containing block. It is `0, 0` for a container whose containing block is the
   * initial one (the default portal on the body), and moves with an ancestor that is positioned,
   * transformed or scrolled (a custom `uiContainer`). Measured once per placement, like the scroll.
   *
   * @type {PlacementScroll}
   */
  #origin: PlacementScroll = { x: 0, y: 0 };
  /**
   * The viewport box read since the last write, or `null`. Measuring it takes a probe element and a forced
   * layout, so each stage of a placement shares one read; a write of the menu's `top` or `left` can change what
   * the document overflows by, and with it the box, so every write drops it and the next stage reads again.
   *
   * @type {ViewportBox|null}
   */
  #box: ViewportBox | null = null;
  /**
   * Enabling the option allows changing the position calculation so that the menus (or submenus)
   * are always placed within the visible viewport of the browser.
   *
   * @type {boolean}
   */
  #keepInViewport = false;
  /**
   * Keeps only the vertical edges of the menu inside the viewport: the menu opens below and on the right of the
   * cursor as it does without `keepInViewport`, and is then moved up when its bottom would lie below the viewport.
   * It never flips the menu above the cursor or to the other side of it. It is for a menu that opens under its own
   * anchor, the Filters condition list, where a flip would put the list beside its select instead of over it.
   *
   * @type {boolean}
   */
  #keepVerticallyInViewport = false;
  /**
   * Allows apply the position offset for directions.
   *
   * @type {{above: number, below: number, left: number, right: number}}
   */
  #offset: PlacementOffsets = {
    above: 0,
    below: 0,
    left: 0,
    right: 0,
  };

  /**
   * Initializes the positioner with a flag indicating whether the menu should be kept within the viewport boundaries,
   * and one that keeps its vertical edges alone inside them.
   *
   * @param {boolean} keepInViewport Whether the menu is kept inside the viewport on both axes, flipped above or beside
   * its point when it does not fit.
   * @param {boolean} [keepVerticallyInViewport=false] Whether only the vertical edges are kept inside the viewport.
   */
  constructor(keepInViewport: boolean, keepVerticallyInViewport = false) {
    this.#keepInViewport = keepInViewport;
    this.#keepVerticallyInViewport = keepVerticallyInViewport;
  }

  /**
   * Sets offset position for specified directions (`above`, `below`, `left` or `right`).
   *
   * @param {'above' | 'below' | 'left' | 'right'} direction A direction name.
   * @param {number} [offset=0] Offset value.
   * @returns {Positioner}
   */
  setOffset(direction: string, offset = 0) {
    this.#offset[direction as keyof PlacementOffsets] = offset;

    return this;
  }

  /**
   * Sets the menu element to work with. The element can be owned by the main menu or the submenu.
   *
   * @param {HTMLElement} container The menu container element.
   * @returns {Positioner}
   */
  setElement(container: HTMLElement) {
    this.#container = container;

    return this;
  }

  /**
   * Sets the parent menu element to work with.
   *
   * @param {HTMLElement} container The parent menu container element.
   * @returns {Positioner}
   */
  setParentElement(container: HTMLElement) {
    this.#parentContainer = container;

    return this;
  }

  /**
   * Updates the menu position.
   *
   * The position is written in stages, and the viewport is read again before each one. A menu that
   * was just shown sits at its static position in the portal, below the page's content, where it
   * can make the document overflow: with scrollbars that take space, the viewport's client size
   * is then smaller than it is once the menu is placed. So the top is written first, from values
   * a scrollbar does not change, and the client size is read only after that, for the clamp and
   * for the side the menu takes. Reading everything up front flips the menu to the other side in
   * a band as wide as the scrollbar, and clamps it that far from the edge.
   *
   * @param {object|MouseEvent} coords The literal object with `top`, `left`, `width` and `height` props or a
   * mouse event object.
   */
  updatePosition(coords: Event | DOMRect | Record<string, unknown>) {
    const container = this.#container!;
    const rootWindow = container.ownerDocument.defaultView as Window;
    const mode = this.#getMode();

    this.#scroll = { x: rootWindow.scrollX, y: rootWindow.scrollY };
    this.#box = null;
    this.#origin = this.#readOrigin();
    this.#cursor = this.#readCursor(coords);

    const top = computeMenuUnclampedTop(this.#readInput());

    this.#writeTop(top);

    if (mode !== 'fit') {
      this.#writeLeft(computeMenuUnclampedLeft(this.#readInput()));
    }

    if (mode !== 'free') {
      this.#clampVertically(top);
    }

    if (mode === 'fit') {
      this.updateHorizontalPosition();
    }
  }

  /**
   * Updates the menu horizontal position.
   */
  updateHorizontalPosition() {
    const container = this.#container!;
    const rootWindow = container.ownerDocument.defaultView as Window;
    const { documentElement } = rootWindow.document;
    const left = computeMenuUnclampedLeft(this.#readInput('fit'));

    this.#writeLeft(left);

    // Read again: the write above may have changed what the document overflows by, and dropped the box.
    const box = this.#readBox();
    const clampedLeft = clampLeftToViewport(
      left,
      container.offsetWidth,
      this.#scroll.x,
      box.right - box.left,
      rootWindow.getComputedStyle(documentElement).direction === 'rtl'
    );

    if (clampedLeft !== left) {
      this.#writeLeft(clampedLeft);
    }
  }

  /**
   * Moves the menu back inside the viewport on the vertical axis. The viewport's height is read
   * here, after the menu's top was written.
   *
   * @param {number} top The top that was written, in page coordinates.
   */
  #clampVertically(top: number) {
    const container = this.#container!;
    const { documentElement } = (container.ownerDocument.defaultView as Window).document;
    const clampedTop = clampTopToViewport(top, container.offsetHeight, this.#scroll.y, documentElement.clientHeight);

    if (clampedTop !== top) {
      this.#writeTop(clampedTop);
    }
  }

  /**
   * Sets the menu position above the cursor object.
   */
  setPositionAboveCursor() {
    this.#writeTop(computeMenuSidePosition(this.#readInput(), 'above'));
  }

  /**
   * Sets the menu position below the cursor object.
   */
  setPositionBelowCursor() {
    this.#writeTop(computeMenuSidePosition(this.#readInput(), 'below'));
  }

  /**
   * Sets the menu position on the right of the cursor object.
   */
  setPositionOnRightOfCursor() {
    this.#writeLeft(computeMenuSidePosition(this.#readInput(), 'right'));
  }

  /**
   * Sets the menu position on the left of the cursor object.
   */
  setPositionOnLeftOfCursor() {
    this.#writeLeft(computeMenuSidePosition(this.#readInput(), 'left'));
  }

  /**
   * Writes the menu's top edge, given in page coordinates, as the inline style, which is measured from
   * the container's containing block.
   *
   * @param {number} top The top edge in page coordinates.
   */
  #writeTop(top: number) {
    this.#container!.style.top = `${top - this.#origin.y}px`;
    this.#box = null;
  }

  /**
   * Writes the menu's left edge, given in page coordinates, as the inline style, which is measured from
   * the container's containing block.
   *
   * @param {number} left The left edge in page coordinates.
   */
  #writeLeft(left: number) {
    this.#container!.style.left = `${left - this.#origin.x}px`;
    this.#box = null;
  }

  /**
   * Measures the page coordinates of the point the container's inline `left` and `top` are measured
   * from: its border box, less its own margins and the inline position it holds. A menu placed before
   * holds a pixel position, so its box is read where it is. A menu not placed yet is moved to `0, 0`
   * first. Moving a placed menu there would be wrong: a menu that makes the page scrollable can clamp the
   * window's scroll when it moves, and the scroll was read before.
   *
   * @returns {PlacementScroll} The origin in page coordinates.
   */
  #readOrigin(): PlacementScroll {
    const container = this.#container!;
    const rootWindow = container.ownerDocument.defaultView as Window;
    let inlineLeft = readPixels(container.style.left);
    let inlineTop = readPixels(container.style.top);

    if (inlineLeft === null || inlineTop === null) {
      container.style.left = '0px';
      container.style.top = '0px';
      inlineLeft = 0;
      inlineTop = 0;
    }

    const { left, top } = container.getBoundingClientRect();
    const { marginLeft, marginTop } = rootWindow.getComputedStyle(container);
    // The scroll read when the placement started, not a fresh one: a menu that makes the page scrollable can
    // clamp the window's scroll when it is moved above.
    // Not `ViewportBox#originX`: the placement turns the viewport cursor into page coordinates with this same
    // scroll offset, so this origin must be counted from it too. Under a transformed root element the box's
    // `originX` is the true page origin, and mixing it with the scroll-based cursor moves the menu by the
    // transform's offset (pinned by `tests/e2e/popup-viewport-gutter.spec.ts`, menus under a transformed root).
    const originX = this.#readBox().left - this.#scroll.x;

    return {
      x: left - originX - (Number.parseFloat(marginLeft) || 0) - inlineLeft,
      y: top + this.#scroll.y - (Number.parseFloat(marginTop) || 0) - inlineTop,
    };
  }

  /**
   * Turns what the menu was opened with into the point the placement engine takes. A literal holds
   * viewport coordinates and the size of its anchor; an event is read at its `clientX` and `clientY`, which
   * are viewport coordinates too, and the anchor is the event's target. Not at `pageX` and `pageY`: a page
   * coordinate is the viewport one plus the scroll offset, and a page whose left edge is shifted by a reserved
   * gutter puts page x = 0 at the gutter's edge, so `pageX` is that far from the point the user pressed. An
   * event that carries only `pageX` and `pageY` (a plain `Event` a script gave them) is read at those, less the
   * window's scroll offset.
   *
   * @param {object|Event} coords The literal object or the event.
   * @returns {PlacementCursor}
   */
  #readCursor(coords: Event | DOMRect | Record<string, unknown>): PlacementCursor {
    if (coords instanceof Event) {
      const { clientY, clientX, pageY, pageX } = coords as Partial<MouseEvent>;
      const target = eventTargetEl(coords)!;
      const hasClientPoint = typeof clientX === 'number' && typeof clientY === 'number';

      return {
        top: Number.parseInt(String(hasClientPoint ? clientY : (pageY ?? NaN) - this.#scroll.y), 10),
        left: Number.parseInt(String(hasClientPoint ? clientX : (pageX ?? NaN) - this.#scroll.x), 10),
        width: target.clientWidth,
        height: target.clientHeight,
      };
    }

    const literal = coords as { top: string | number, left: string | number, width?: number, height?: number };

    return {
      top: Number.parseInt(String(literal.top), 10),
      left: Number.parseInt(String(literal.left), 10),
      width: literal.width || 0,
      height: literal.height || 0,
    };
  }

  /**
   * Reads everything the placement engine needs from the DOM.
   *
   * @param {MenuPlacementMode} [mode] The placement mode; by default the one the constructor flags name.
   * @returns {MenuPlacementInput}
   */
  #readInput(mode: MenuPlacementMode = this.#getMode()): MenuPlacementInput {
    const container = this.#container!;
    const rootWindow = container.ownerDocument.defaultView as Window;
    const { documentElement } = rootWindow.document;
    const box = this.#readBox();

    return {
      mode,
      cursor: this.#cursor!,
      offsets: { ...this.#offset },
      popup: { width: container.offsetWidth, height: container.offsetHeight, scrollHeight: container.scrollHeight },
      viewport: {
        innerWidth: rootWindow.innerWidth,
        innerHeight: rootWindow.innerHeight,
        clientWidth: documentElement.clientWidth,
        clientHeight: documentElement.clientHeight,
        boxLeft: box.left,
        boxWidth: box.right - box.left,
      },
      scroll: this.#scroll,
      containerDirection: container.dir === 'rtl' ? 'rtl' : 'ltr',
      documentDirection: rootWindow.getComputedStyle(documentElement).direction === 'rtl' ? 'rtl' : 'ltr',
      parentInsets: this.#readParentInsets(),
    };
  }

  /**
   * Reads the box a `fixed` element is laid out in, once until the next write of the menu's position.
   *
   * @returns {ViewportBox}
   */
  #readBox(): ViewportBox {
    if (this.#box === null) {
      const rootWindow = this.#container!.ownerDocument.defaultView as Window;

      this.#box = getViewportBox(rootWindow.document, rootWindow);
    }

    return this.#box;
  }

  /**
   * Returns the placement mode the constructor flags name.
   *
   * @returns {MenuPlacementMode}
   */
  #getMode(): MenuPlacementMode {
    if (this.#keepInViewport) {
      return 'fit';
    }

    return this.#keepVerticallyInViewport ? 'below' : 'free';
  }

  /**
   * Reads the insets of the parent menu a submenu is moved by, in whole pixels: the top padding and
   * border of its `.ht_master`, and the inline borders of the main table's `.htCore`.
   *
   * @returns {ParentMenuInsets|null} The insets, or `null` for a menu that is not a submenu.
   */
  #readParentInsets(): ParentMenuInsets | null {
    if (!this.#parentContainer) {
      return null;
    }

    const rootWindow = this.#parentContainer.ownerDocument.defaultView as Window;
    const master = rootWindow.getComputedStyle(this.#parentContainer.querySelector('.ht_master') as Element);
    // The main table: the top clones stand before `.ht_master` in the DOM, so the first `.htCore` is a clone's.
    const core = rootWindow.getComputedStyle(this.#parentContainer
      .querySelector('.ht_master > .wtHolder .htCore') as Element);

    return {
      paddingTop: Number.parseInt(master.paddingTop, 10),
      borderTop: Number.parseInt(master.borderTop, 10),
      borderLeft: Number.parseInt(core.borderLeftWidth, 10),
      borderRight: Number.parseInt(core.borderRightWidth, 10),
    };
  }
}
