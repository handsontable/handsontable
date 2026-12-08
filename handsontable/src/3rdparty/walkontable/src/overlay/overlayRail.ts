import {
  getDeepActiveElement,
  getShadowHostChain,
  isHTMLElement,
} from '../../../../helpers/dom/element';
import { OVERLAY_RAIL_CLASS_NAME } from './constants';
import { noteAttachedRows } from '../utils/attachedRows';

/**
 * Where a clone sits on the block (vertical) axis inside its rail.
 *
 * `pinned` means the window owns that axis, so the clone travels it and the rail spans the table's
 * height. Otherwise the rail has no height and hangs where the clone stood.
 */
export type RailBlockPlacement =
  | { pinned: true, edge: 'top' | 'bottom' }
  | { pinned: false, edge: 'top' }
  | { pinned: false, edge: 'bottom', offset: number, height: number };

/**
 * What a clone's rail must span, and which axes the clone travels inside it.
 */
export type RailPlacement = {
  /** Whether the grid is right-to-left, so the inline-start edge is the right one. */
  isRtl: boolean;
  /** The master table's total width – the inline span a pinned clone may travel. */
  width: number;
  /** The master table's total height – the block span a pinned clone may travel. */
  height: number;
  /** Whether the clone travels the inline axis (the window owns it). */
  inline: boolean;
  /** Where the clone sits on the block axis. */
  block: RailBlockPlacement;
  /**
   * Which edge of the rail the clone stands against on the inline axis: the inline-start edge (the
   * default) or the inline-end one. While the clone travels the inline axis (`inline`), the browser
   * holds it against that edge of the viewport. While it does not, the rail spans the box the clone
   * lives in (`width`), and the clone stands at that box's edge.
   */
  inlineEdge?: 'start' | 'end';
};

/**
 * Whether a rail already carries the offset of the axis an overlay names.
 *
 * An overlay that names NO axis gets `false`: the question is about one axis, and there is none to
 * answer for, so the caller keeps the whole offset rather than the answer for some other axis. The
 * corners are that case – their clone travels both axes, and a rail may hold either one.
 *
 * @param {OverlayRail | null} rail The overlay's rail, if it has one.
 * @param {'inline' | 'block' | null} axis The axis the overlay follows.
 * @returns {boolean}
 */
export function railCarriesAxis(rail: OverlayRail | null, axis: 'inline' | 'block' | null): boolean {
  if (rail === null || axis === null) {
    return false;
  }

  return axis === 'inline' ? rail.pinsInline() : rail.pinsBlock();
}

/**
 * Sets one margin to `auto`, or removes it, in a single write. Removing a margin that is not set
 * changes nothing, so the layout is not dirtied on a draw that keeps the placement.
 *
 * @param {CSSStyleDeclaration} style The style to write.
 * @param {'margin-top' | 'margin-left' | 'margin-right'} property The margin.
 * @param {boolean} auto Whether the margin is `auto`.
 */
function setAutoMargin(
  style: CSSStyleDeclaration,
  property: 'margin-top' | 'margin-left' | 'margin-right',
  auto: boolean
): void {
  if (auto) {
    style.setProperty(property, 'auto');
  } else {
    style.removeProperty(property);
  }
}

/**
 * Keeps an overlay clone at the viewport's edge with CSS while the WINDOW scrolls the grid
 * (DEV-127 for the inline axis, DEV-126 for the block axis).
 *
 * The browser scrolls the page on its compositor, without waiting for JavaScript. A clone moved
 * from a `scroll` listener – a transform or an inset written after the event – is therefore painted
 * one step behind the page: on about every other frame of a wheel scroll the row headers were torn
 * away from the edge, or the column headers were missing altogether, in every engine.
 * `position: sticky` is resolved by the browser on the scroll's own frame, so a sticky clone cannot
 * fall behind.
 *
 * A sticky box only travels inside its parent's box, and every ancestor of the clones is as large as
 * the viewport, not as the table. Pinned where it stands, a clone would stop after one viewport
 * width or height. So the clone is moved into a "rail": an absolutely positioned box that spans the
 * table on each axis the clone travels, holding only that clone, at the clone's old slot among the
 * master's siblings. A rail takes no pointer events; the clone inside it takes its own again.
 *
 * Two consequences for readers of a clone's position, both measured on Chromium, Firefox and WebKit:
 * - a sticky shift IS part of the layout, so `offsetLeft`/`offsetTop` and the `offset()` helper see
 *   it, where they never saw the transform. A reader that walks that chain and then adds the overlay
 *   offset on top counts the scroll twice – see `Overlay#getOverlayTransformOffset`;
 * - the clone is no longer a sibling of the master while pinned, so a stylesheet rule that reaches the
 *   clones through `.ht_master ~` must also reach them through the rail.
 */
export class OverlayRail {
  /**
   * The clone root element this rail pins.
   *
   * @type {HTMLElement}
   */
  readonly #clone: HTMLElement;
  /**
   * The document the rail is created in.
   *
   * @type {Document}
   */
  readonly #rootDocument: Document;
  /**
   * The rail element, while the clone is pinned.
   *
   * @type {HTMLElement | null}
   */
  #rail: HTMLElement | null = null;
  /**
   * Whether the clone travels the inline axis inside the rail.
   *
   * @type {boolean}
   */
  #pinsInline = false;
  /**
   * Whether the clone travels the block axis inside the rail.
   *
   * @type {boolean}
   */
  #pinsBlock = false;
  /**
   * Whether the clone was moved into or out of the rail since `takeMoved()` was last called.
   *
   * @type {boolean}
   */
  #moved = false;

  /**
   * @param {HTMLElement} clone The clone root element.
   * @param {Document} rootDocument The document the grid lives in.
   */
  constructor(clone: HTMLElement, rootDocument: Document) {
    this.#clone = clone;
    this.#rootDocument = rootDocument;
  }

  /**
   * Whether the clone currently sits in this rail.
   *
   * @returns {boolean}
   */
  isPinned(): boolean {
    return this.#rail !== null;
  }

  /**
   * Whether the browser, not the scroll listener, holds the clone on the inline axis.
   *
   * @returns {boolean}
   */
  pinsInline(): boolean {
    return this.#pinsInline;
  }

  /**
   * Whether the browser, not the scroll listener, holds the clone on the block axis.
   *
   * @returns {boolean}
   */
  pinsBlock(): boolean {
    return this.#pinsBlock;
  }

  /**
   * Tells whether the clone was moved into or out of the rail since the last call, and starts over. A
   * re-pin moves nothing. The draw cycle asks after it placed the overlays, which is after the
   * accessibility pass of the draw: a moved clone needs that pass once more.
   *
   * @returns {boolean}
   */
  takeMoved(): boolean {
    const moved = this.#moved;

    this.#moved = false;

    return moved;
  }

  /**
   * Puts the clone in its rail, or updates the rail of a clone already in one.
   *
   * @param {RailPlacement} placement What the rail spans and which axes the clone travels.
   */
  pin(placement: RailPlacement): void {
    const { isRtl, width, height, inline, block, inlineEdge = 'start' } = placement;

    if (!inline && !block.pinned) {
      // Nothing to hold the clone with; it belongs back where the clone factory put it.
      this.release();

      return;
    }

    const clone = this.#clone;
    let rail = this.#rail;

    if (rail === null) {
      if (!clone.parentNode) {
        return;
      }

      rail = this.#createRail();
    }

    const [start, end] = isRtl ? ['right', 'left'] as const : ['left', 'right'] as const;
    const railStyle = rail.style;
    const cloneStyle = clone.style;
    const atInlineEnd = inlineEdge === 'end';

    railStyle.width = `${width}px`;
    railStyle[start] = '0';
    railStyle[end] = '';
    // An inset on the axis the clone travels is its sticky constraint; on the other axis it would be
    // one too, so the rail carries that axis's place itself.
    cloneStyle[start] = inline && !atInlineEnd ? '0' : '';
    cloneStyle[end] = inline && atInlineEnd ? '0' : '';
    // Each property is written once, with its final value: the clone is re-pinned on every draw, and
    // a value cleared and then set back marks the layout dirty although nothing changed, so the next
    // geometry read of the draw forces a synchronous reflow.
    cloneStyle.top = block.pinned && block.edge === 'top' ? '0' : '';
    cloneStyle.bottom = block.pinned && block.edge === 'bottom' ? '0' : '';

    if (block.pinned) {
      railStyle.top = '0';
      railStyle.bottom = '';
      railStyle.height = `${height}px`;

    } else if (block.edge === 'top') {
      railStyle.top = '0';
      railStyle.bottom = '';
      railStyle.height = '0';

    } else {
      // The rail has no height, so its bottom edge is also the line the clone's top hangs from.
      railStyle.top = '';
      railStyle.bottom = `${block.offset + block.height}px`;
      railStyle.height = '0';
    }

    this.#applyFlow(railStyle, cloneStyle, {
      atBottom: block.pinned && block.edge === 'bottom',
      atInlineEnd,
      start,
    });

    this.#pinsInline = inline;
    this.#pinsBlock = block.pinned;
  }

  /**
   * Puts the clone back where the rail stands, positioned as the clone factory created it.
   */
  release(): void {
    const rail = this.#rail;

    if (rail === null) {
      return;
    }

    const cloneStyle = this.#clone.style;

    this.#moveClone(() => rail.replaceWith(this.#clone));
    this.#rail = null;
    this.#pinsInline = false;
    this.#pinsBlock = false;
    cloneStyle.position = 'absolute';
    cloneStyle.top = '0';
    // The clone factory leaves the bottom edge to the content, and a released clone gets its `top`
    // back: an absolutely positioned box carrying BOTH insets is stretched to its container instead
    // of shrinking to its table, so a bottom overlay that stops rendering would still measure the
    // whole grid (`core/batch.spec.js` catches it). The bottom overlays write their own inset again
    // on the next draw that needs one.
    cloneStyle.bottom = '';
    cloneStyle.pointerEvents = '';
    cloneStyle.marginTop = '';
    cloneStyle.removeProperty('margin-left');
    cloneStyle.removeProperty('margin-right');
  }

  /**
   * Decides where the clone STANDS inside the rail, which is where a sticky inset engages from.
   *
   * A sticky box only shifts from where it would otherwise stand, and inside the rail that is the
   * rail's top-start corner. An inset on the far side engages only once the clone's own place is
   * that far side, so the rail pushes it there: a `bottom` inset needs the clone at the rail's BOTTOM
   * (`margin-top: auto` in a column flex box), an inline-end inset needs it at the rail's inline END
   * (an auto margin on the clone's physical start side). `flex-start` keeps the clone at its own
   * size: a stretched clone would take the rail's full table width or height. A clone that stands at
   * the top-start corner needs none of it, so the rail goes back into ordinary flow.
   *
   * @param {CSSStyleDeclaration} railStyle The rail's style.
   * @param {CSSStyleDeclaration} cloneStyle The clone's style.
   * @param {object} where Where the clone stands.
   * @param {boolean} where.atBottom Whether the clone stands at the rail's bottom.
   * @param {boolean} where.atInlineEnd Whether the clone stands at the rail's inline end.
   * @param {'left' | 'right'} where.start The physical side of the inline start.
   */
  #applyFlow(
    railStyle: CSSStyleDeclaration,
    cloneStyle: CSSStyleDeclaration,
    { atBottom, atInlineEnd, start }: { atBottom: boolean, atInlineEnd: boolean, start: 'left' | 'right' }
  ): void {
    const flows = atBottom || atInlineEnd;

    railStyle.display = flows ? 'flex' : '';
    railStyle.flexDirection = atBottom ? 'column' : '';
    railStyle.alignItems = flows ? 'flex-start' : '';
    // One write per margin, with its final value, for the reason given in `pin()`.
    setAutoMargin(cloneStyle, 'margin-top', atBottom);
    setAutoMargin(cloneStyle, 'margin-left', atInlineEnd && start === 'left');
    setAutoMargin(cloneStyle, 'margin-right', atInlineEnd && start === 'right');
  }

  /**
   * Creates the rail in the clone's slot and moves the clone into it.
   *
   * @returns {HTMLElement} The rail element.
   */
  #createRail(): HTMLElement {
    const clone = this.#clone;
    const rail = this.#rootDocument.createElement('div');

    rail.className = OVERLAY_RAIL_CLASS_NAME;
    rail.style.position = 'absolute';
    rail.style.height = '0';
    // A rail that spans the table covers the cells under the clone; it must not take their clicks,
    // and the clone must keep taking its own.
    rail.style.pointerEvents = 'none';
    clone.before(rail);
    this.#moveClone(() => rail.appendChild(clone));
    clone.style.position = 'sticky';
    clone.style.pointerEvents = 'auto';
    this.#rail = rail;

    return rail;
  }

  /**
   * Moves the clone into or out of the rail, keeping the focus on an element inside it. The move
   * detaches the clone for a moment, and an engine that blurs a detached element at once would drop
   * the focus to the body – the focus manager focuses the topmost copy of a cell, which for a
   * frozen-column, header or corner cell is in this clone. Only while the document has the focus, as
   * in `render/rows.ts`.
   *
   * The move also takes every row of the clone out of the accessibility tree and puts it back, so the rows
   * are recorded as attached (`noteAttachedRows`) and the next accessibility pass writes again the
   * `aria-owns` of each grid row that has a row here. A re-pin moves nothing and records nothing.
   *
   * @param {Function} move The DOM move.
   */
  #moveClone(move: () => void): void {
    const clone = this.#clone;
    const rootDocument = this.#rootDocument;
    const focused = rootDocument.hasFocus() ? getDeepActiveElement(rootDocument) : null;
    const focusedInClone = isHTMLElement(focused) && (
      clone.contains(focused) ||
      getShadowHostChain(focused).some(host => clone.contains(host))
    ) ? focused : null;

    move();
    noteAttachedRows(clone);
    this.#moved = true;

    if (focusedInClone !== null && getDeepActiveElement(rootDocument) !== focusedInClone) {
      focusedInClone.focus({ preventScroll: true });
    }
  }
}
