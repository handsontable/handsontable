import type { WalkontableInstance } from '../../types';
import type { EngineContext } from '../../wire';
import type Settings from '../../settings';
import {
  getScrollableElement,
  getTrimmingContainer,
  isHTMLElement,
  setAttribute,
} from '../../../../../helpers/dom/element';
import { defineGetter } from '../../../../../helpers/object';
import { warn } from '../../../../../helpers/console';
import {
  CLONE_TYPES,
  CLONE_CLASS_NAMES,
  CLONE_TOP,
  CLONE_TOP_INLINE_START_CORNER,
  CLONE_BOTTOM,
  CLONE_INLINE_START,
  CLONE_INLINE_END,
  INLINE_END_CLONE_TYPES,
  TOP_CLONE_TYPES,
} from '../constants';
import { resolveAxisOwner, type OverflowAxis } from '../axisOwner';
import Clone from '../../core/clone';
import {
  applyOverlayScrollbarClearance,
  type OverlayScrollbarClearanceStrips,
  type ScrollbarBandsOpen,
} from '../scrollbarClearance';
import { A11Y_PRESENTATION } from '../../../../../helpers/a11y';
import { throwWithCause } from '../../../../../helpers/errors';
import { getSpreaderOffset } from '../spreaderOffset';
import { OverlayRail, railCarriesAxis } from '../overlayRail';

/**
 * Assembles the dependency set shared by every overlay (and its corner subclasses) from the engine
 * composition context. Overlays still hold `wot` (the master instance) — the clone they build is a
 * second Walkontable instance that also reaches back to the master, so `wot` is a structural handle,
 * not a reach-through to be thunked away in this pass. The DOM roots are folded in flat.
 *
 * @param {EngineContext} ctx The engine composition context.
 * @returns {object} The overlay dependency set.
 */
export function createOverlayDeps(ctx: EngineContext) {
  return {
    wot: ctx.wot,
    facadeGetter: ctx.getFacade(),
    wtSettings: ctx.wtSettings,
    rootDocument: ctx.rootDocument,
    rootWindow: ctx.rootWindow,
    geometryReader: ctx.geometryReader,
    rowScrollScale: ctx.rowScrollScale,
    // The master table (its DOM elements are mirrored onto the overlay at construction).
    getWtTable: ctx.getWtTable,
    // Resolved when the overlay builds its clone (see `createCloneDeps`). The clone shares the
    // master's viewport and selection manager, and takes the master's event as its Event parent.
    getWtViewport: ctx.getWtViewport,
    getWtOverlays: ctx.getWtOverlays,
    getWtEvent: ctx.getWtEvent,
    getSelectionManager: ctx.getSelectionManager,
  };
}

/**
 * The overlay dependencies, inferred from `createOverlayDeps`.
 */
export type OverlayDeps = ReturnType<typeof createOverlayDeps>;

/**
 * Assembles the dependency set for the clone (a second Walkontable instance the overlay renders).
 * Replaces the former inline `this.wot.wtViewport` / `this.wot.wtEvent` / `this.wot.selectionManager`
 * reach-throughs: the shared master collaborators now come through the overlay's declared deps, and
 * the clone's back-reference to the master (`source`) and its owning `overlay` are passed explicitly.
 *
 * @param {OverlayDeps} deps The owning overlay's dependency set.
 * @param {Overlay} overlay The overlay that renders the clone.
 * @returns {object} The clone dependency set.
 */
export function createCloneDeps(deps: OverlayDeps, overlay: Overlay) {
  return {
    source: deps.wot,
    overlay,
    viewport: deps.getWtViewport(),
    event: deps.getWtEvent(),
    selectionManager: deps.getSelectionManager(),
    // The master's geometry reader, shared into the clone so one reader serves the master and every
    // overlay clone (see `CoreAbstract` constructor).
    geometryReader: deps.geometryReader,
  };
}

/**
 * The clone dependencies, inferred from `createCloneDeps`.
 */
export type CloneDeps = ReturnType<typeof createCloneDeps>;

/**
 * Creates an overlay over the original Walkontable instance. The overlay renders the clone of the original Walkontable
 * and (optionally) implements behavior needed for native horizontal and vertical scrolling.
 *
 * @abstract
 * @class Overlay
 * @property {Walkontable} wot The Walkontable instance.
 */
export abstract class Overlay {
  /**
   *  The Walkontable settings.
   *
   * @private
   * @type {Settings}
   */
  wtSettings!: Settings;

  /**
   * The Walkontable instance.
   *
   * @type {WalkontableInstance}
   */
  declare wot: WalkontableInstance;
  /**
   * The overlay module dependencies (holds the DOM roots and the master instance handle).
   *
   * @type {OverlayDeps}
   */
  #deps: OverlayDeps;

  /**
   * Read-only access to the dependencies, for the overlay subclasses (top/bottom/inline-start and
   * the corner overlays), which are defined outside this class and so cannot reach the private
   * `#deps`.
   *
   * @returns {OverlayDeps}
   */
  get deps(): OverlayDeps {
    return this.#deps;
  }
  /**
   * Function that returns the proper facade.
   *
   * @type {Function}
   */
  declare facadeGetter: Function;
  /**
   * The overlay type name.
   *
   * @type {string}
   */
  declare type: string;
  /**
   * The main table scrollable element.
   *
   * @type {HTMLElement | Window}
   */
  declare mainTableScrollableElement: HTMLElement | Window; // assigned in makeClone() called from constructor
  /**
   * The table element.
   *
   * @type {HTMLTableElement}
   */
  declare TABLE: HTMLTableElement;
  /**
   * The hider element.
   *
   * @type {HTMLElement}
   */
  declare hider: HTMLElement;
  /**
   * The spreader element.
   *
   * @type {HTMLElement}
   */
  declare spreader: HTMLElement;
  /**
   * The holder element.
   *
   * @type {HTMLElement | Window}
   */
  declare holder: HTMLElement | Window;
  /**
   * The Walkontable root element.
   *
   * @type {HTMLElement}
   */
  declare wtRootElement: HTMLElement;
  /**
   * The element that owns scrolling on this overlay's axis, or the window. The top and bottom
   * overlays carry the vertical owner and the inline-start overlay the horizontal one, so the two can
   * differ: a root element with `overflow-x: clip` and no vertical clip owns the horizontal axis
   * while the window owns the vertical one. A decision about the *other* axis must go through the
   * viewport predicates (`isVerticallyScrollableByWindow()` / `isHorizontallyScrollableByWindow()`),
   * never through this field. The corner overlays, which have no axis of their own, hold the
   * single-answer trimming container of `getTrimmingContainer()` resolved at construction only – it
   * is never refreshed – and position themselves from their two neighbors' owners, which
   * `Overlays#beforeDraw` re-resolves on every full draw.
   *
   * @type {HTMLElement | Window}
   */
  declare trimmingContainer: HTMLElement | Window;
  /**
   * The scroll axis this overlay is pinned against: `'y'` for the top and bottom overlays, `'x'` for
   * the inline-start overlay, `null` for the corners.
   *
   * @type {OverflowAxis | null}
   */
  #axis: OverflowAxis | null;
  /**
   * Flag indicating if full render is needed.
   *
   * @type {boolean}
   */
  declare needFullRender: boolean;
  /**
   * The cloned Walkontable instance.
   *
   * @type {WalkontableInstance | null}
   */
  declare clone: WalkontableInstance | null;

  /**
   * The bands this overlay last asked to keep clear, so they can be re-applied when the scrollbar
   * appears or fades without recomputing anything (#10370).
   */
  #clearanceStrips: OverlayScrollbarClearanceStrips | null = null;

  /**
   * The rail that pins this overlay's clone to the viewport's inline-start edge, once asked for.
   */
  #rail: OverlayRail | null = null;

  /**
   * @param {OverlayDeps} deps The overlay module dependencies.
   * @param {CLONE_TYPES_ENUM} type The overlay type name (clone name).
   */
  constructor(deps: OverlayDeps, type: string) {
    defineGetter(this, 'wot', deps.wot, {
      writable: false,
    });
    this.#deps = deps;
    this.facadeGetter = deps.facadeGetter;
    this.wtSettings = deps.wtSettings;

    const {
      TABLE,
      hider,
      spreader,
      holder,
      wtRootElement,
    } = deps.getWtTable();

    this.type = type;
    this.TABLE = TABLE;
    this.hider = hider;
    this.spreader = spreader;
    this.holder = holder;
    this.wtRootElement = wtRootElement;
    this.#axis = Overlay.axisOf(type);
    this.trimmingContainer = this.#resolveTrimmingContainer();
    this.needFullRender = this.shouldBeRendered();
    this.clone = this.makeClone();
  }

  /**
   * The scroll axis an overlay of the given type is pinned against.
   *
   * @param {string} type The overlay type name (clone name).
   * @returns {OverflowAxis | null}
   */
  static axisOf(type: string): OverflowAxis | null {
    if (type === CLONE_TOP || type === CLONE_BOTTOM) {
      return 'y';
    }

    if (type === CLONE_INLINE_START || type === CLONE_INLINE_END) {
      return 'x';
    }

    return null;
  }

  /**
   * Resolves the owner of this overlay's axis (see `trimmingContainer`).
   *
   * @returns {HTMLElement | Window}
   */
  #resolveTrimmingContainer(): HTMLElement | Window {
    const base = (this.hider.parentNode?.parentNode ?? this.hider) as HTMLElement;

    if (this.#axis === null) {
      return getTrimmingContainer(base);
    }

    return resolveAxisOwner(base, this.#axis, this.wtSettings.getSetting('preventOverflow'));
  }

  /**
   * Computes the element that scrolls the table on this overlay's axis: the window when the window
   * owns the axis, the master holder when the root's parent traps that axis, and otherwise the
   * nearest scrollable ancestor of the master table (an owner that is an ancestor further up, or the
   * cross-realm case documented in `AGENTS.md`, where the two helpers disagree).
   *
   * The parent's overflow is read per axis. The shorthand read the engine used to make here compares
   * `overflow` against `'hidden'`/`'clip'`, and a root that clips one axis only computes to
   * `"clip visible"`, which matches neither — the case this whole per-axis resolution exists for.
   *
   * A window-owned axis resolves to the window only while the holder cannot scroll that axis
   * itself, and for the horizontal axis that is not always true — see `#ownsWindowScroll()`.
   *
   * The corners have no axis; they keep the single-answer form (the parent's `overflow` shorthand,
   * then the scrollable ancestor). `preventOverflow` has no say there: it names one axis, and a
   * corner belongs to both.
   *
   * @returns {HTMLElement | Window}
   */
  #computeMainScrollableElement(): HTMLElement | Window {
    const wtTable = this.#deps.getWtTable();
    const { rootWindow, geometryReader } = this.#deps;
    const tableParent = wtTable.wtRootElement.parentNode;
    const parentStyle = tableParent && tableParent.nodeType === 1
      ? geometryReader.getComputedStyle(tableParent as Element)
      : null;
    const traps = (value: string) => value === 'hidden' || value === 'clip';

    if (this.#axis === null) {
      if (parentStyle && traps(parentStyle.getPropertyValue('overflow'))) {
        return wtTable.holder;
      }

      return getScrollableElement(wtTable.TABLE);
    }

    if (this.trimmingContainer === rootWindow && this.#ownsWindowScroll()) {
      return rootWindow;
    }

    if (parentStyle && traps(parentStyle.getPropertyValue(this.#axis === 'x' ? 'overflow-x' : 'overflow-y'))) {
      return wtTable.holder;
    }

    return getScrollableElement(wtTable.TABLE);
  }

  /**
   * Tells whether the window really scrolls this overlay's axis, given that it owns it.
   *
   * It always does on the vertical axis: `alignHolderWithSplitOwners` leaves a window-owned axis to
   * the DOM, which vertically means `height: auto` — a holder whose content is its own height and
   * which therefore has nothing to scroll.
   *
   * Horizontally the same rule leaves a block-fill width, and the holder's stylesheet
   * `overflow: auto` then does scroll it whenever the table is wider. That is the reverse split
   * (`preventOverflow: 'vertical'`, or an ancestor clipping the vertical axis only): the holder
   * takes the vertical owner's pixel height, so it is a real scroll port, and CSS cannot scroll one
   * axis while letting the perpendicular one overflow visibly — `overflow: visible` beside an `auto`
   * axis computes to `auto`. So the columns scroll inside the holder there whatever the owner says.
   * In window mode the holder is unsized on both axes and `MasterTable` clears its overflow, so
   * nothing scrolls inside it and the window is the answer for both axes.
   *
   * Narrowed with `isHTMLElement()`, never `instanceof HTMLElement`: the latter is bound to this
   * module's realm, so for a grid rendered into an iframe it reports `false` for a real element
   * owner, the window shortcut is taken, and the horizontal listener binds to the window while the
   * holder scrolls the columns — the exact failure this method exists to stop.
   *
   * @returns {boolean}
   */
  #ownsWindowScroll(): boolean {
    if (this.#axis === 'y') {
      return true;
    }

    const verticalOwner = resolveAxisOwner(
      this.wtRootElement, 'y', this.wtSettings.getSetting('preventOverflow')
    );

    return !isHTMLElement(verticalOwner);
  }

  /**
   * Whether the window scrolls the columns (and not the holder). It reads the element that really scrolls
   * them (`mainTableScrollableElement`), never the horizontal axis owner (`trimmingContainer`): with
   * `preventOverflow: 'vertical'` (or an ancestor that clips the vertical axis only) the window owns the
   * horizontal axis while the holder scrolls the columns. Anything that is only true while the window
   * scrolls them (the page offset in front of the grid, a clone held at the viewport's edge) asks this.
   *
   * @returns {boolean}
   */
  isScrolledByWindow(): boolean {
    return this.mainTableScrollableElement === this.deps.rootWindow;
  }

  abstract resetFixedPosition(): boolean;
  abstract createTable(...args: unknown[]): unknown;
  abstract setScrollPosition(pos: number): boolean;
  abstract getScrollPosition(): number;
  abstract getTableParentOffset(): number;
  abstract getOverlayOffset(): number;
  abstract onScroll(): void;
  abstract sumCellSizes(from: number, to: number): number;
  abstract adjustElementsSize(): void;
  abstract applyToDOM(): void;
  abstract scrollTo(sourceIndex: number, snapToEdge: boolean): boolean;

  /**
   * The rail that holds this overlay's clone at the viewport's edge while the window scrolls the grid
   * (`overlay/overlayRail.ts`). Used by every overlay that follows the page: the inline-start one and
   * both corners sideways, the top and bottom ones and both corners up and down.
   *
   * @returns {OverlayRail | null} `null` when the overlay has no clone.
   */
  getRail(): OverlayRail | null {
    if (!this.clone) {
      return null;
    }

    if (this.#rail === null) {
      this.#rail = new OverlayRail(
        this.clone.wtTable.holder.parentNode as HTMLElement,
        this.#deps.rootDocument
      );
    }

    return this.#rail;
  }

  /**
   * Tells whether this overlay's clone was moved into or out of its rail since the last call.
   *
   * @returns {boolean}
   */
  takeMovedClone(): boolean {
    return this.#rail !== null && this.#rail.takeMoved();
  }

  /**
   * The axis this overlay follows while the window owns it, which decides whether a rail already
   * carries its offset. The corners follow both, so they name none and keep the default: there is no
   * single axis to answer for, and {@link Overlay#getOverlayTransformOffset} then reports the whole
   * offset rather than the answer for the other axis.
   *
   * @returns {'inline' | 'block' | null}
   */
  get railAxis(): 'inline' | 'block' | null {
    return null;
  }

  /**
   * The part of {@link Overlay#getOverlayOffset} that the layout does not already carry.
   *
   * A reader that places something from a clone element's document position (`offsetLeft`, the
   * `offset()` helper) has to add the overlay offset only when the clone is moved by something that
   * position cannot see – a transform. A clone pinned by its rail is shifted by `position: sticky`,
   * which IS in the layout, so adding the offset again would count the scroll twice.
   *
   * @returns {number}
   */
  getOverlayTransformOffset(): number {
    return railCarriesAxis(this.#rail, this.railAxis) ? 0 : this.getOverlayOffset();
  }

  /**
   * Checks if the overlay rendering state has changed.
   *
   * @returns {boolean}
   */
  hasRenderingStateChanged() {
    return this.needFullRender !== this.shouldBeRendered();
  }

  /**
   * Records the bands this overlay keeps clear for an overlay scrollbar, and applies them (#10370).
   *
   * @param {OverlayScrollbarClearanceStrips} strips The bands to keep clear, in pixels.
   * @param {ScrollbarBandsOpen} open Which bands are currently showing.
   */
  publishScrollbarClearance(strips: OverlayScrollbarClearanceStrips, open: ScrollbarBandsOpen) {
    if (!this.clone) {
      return;
    }

    this.#clearanceStrips = strips;
    applyOverlayScrollbarClearance(
      this.clone.wtTable.holder.parentNode as HTMLElement, strips, open
    );
  }

  /**
   * Whether this overlay is currently keeping a strip clear along one of the scrollbar edges.
   *
   * The track band is drawn only where the answer is yes for at least one overlay. A band with nothing
   * clipped behind it is a gray strip painted over live cells, and it swallows presses there.
   *
   * The strips are the single source of truth here, and an overlay publishes one only while its clone
   * is rendered - so this asks nothing else. Two gates for one decision is how this feature drifted: a
   * band was suppressed while the clip that needed it stayed.
   *
   * @param {'bottom' | 'inlineEnd'} edge The scrollbar edge to ask about.
   * @returns {boolean}
   */
  coversScrollbarEdge(edge: 'bottom' | 'inlineEnd'): boolean {
    // `clone` exists for every overlay type whether or not it is being rendered, so it cannot answer
    // this on its own: a grid with nothing frozen still owns a bottom-corner clone, and asking only
    // whether the object exists drew a band for an overlay that paints nothing.
    if (!this.clone || !this.needFullRender || !this.#clearanceStrips) {
      return false;
    }

    return (this.#clearanceStrips[edge] ?? 0) > 0;
  }

  /**
   * Drops the clearance this overlay was keeping, for when it stops rendering altogether.
   *
   * The record has to go with it. Leaving it behind meant the next scrollbar flip re-applied a stale
   * strip to a stopped overlay, and made it look as though the edge were still covered.
   */
  clearScrollbarClearance() {
    if (!this.clone) {
      return;
    }

    this.#clearanceStrips = null;
    applyOverlayScrollbarClearance(this.clone.wtTable.holder.parentNode as HTMLElement, {});
  }

  /**
   * Re-applies the recorded bands after the scrollbar appears or fades. Paint only - nothing is
   * measured or resized, which is what keeps a fade off the layout path.
   *
   * @param {ScrollbarBandsOpen} open Which bands are currently showing.
   */
  refreshScrollbarClearance(open: ScrollbarBandsOpen) {
    if (!this.clone || !this.#clearanceStrips) {
      return;
    }

    applyOverlayScrollbarClearance(
      this.clone.wtTable.holder.parentNode as HTMLElement, this.#clearanceStrips, open
    );
  }

  /**
   * Updates internal state with an information about the need of full rendering of the overlay in the next draw cycles.
   *
   * If the state is changed to render the overlay, the `needFullRender` property is set to `true` which means that
   * the overlay will be fully rendered in the current draw cycle. If the state is changed to not render the overlay,
   * the `needFullRender` property is set to `false` which means that the overlay will be fully rendered in the
   * current draw cycle but it will not be rendered in the next draw cycles.
   *
   * @param {'before' | 'after'} drawPhase The phase of the rendering process.
   */
  updateStateOfRendering(drawPhase: 'before' | 'after') {
    if (drawPhase === 'before' && this.shouldBeRendered()) {
      this.needFullRender = true;

    } else if (drawPhase === 'after' && !this.shouldBeRendered()) {
      this.needFullRender = false;
    }
  }

  /**
   * Checks if overlay should be fully rendered.
   *
   * @returns {boolean}
   */
  shouldBeRendered(): boolean {
    return true;
  }

  /**
   * Update the trimming container (the owner of this overlay's axis).
   */
  updateTrimmingContainer() {
    this.trimmingContainer = this.#resolveTrimmingContainer();
  }

  /**
   * Update the main scrollable element.
   *
   * The owner is re-resolved first, so the answer never rests on one a previous draw left behind.
   * A draw refreshes the owners on its way in, but this is also reached from
   * `updateSettings` — through `ScrollSync#updateMainScrollableElements()` — and a suspended render
   * has drawn nothing in between.
   */
  updateMainScrollableElement() {
    this.updateTrimmingContainer();
    this.mainTableScrollableElement = this.#computeMainScrollableElement();
  }

  /**
   * Calculates coordinates of the provided element, relative to the root Handsontable element.
   * NOTE: The element needs to be a child of the overlay in order for the method to work correctly.
   *
   * @param {HTMLElement} element The cell element to calculate the position for.
   * @param {number} rowIndex Visual row index.
   * @param {number} columnIndex Visual column index.
   * @returns {{top: number, start: number}|undefined}
   */
  getRelativeCellPosition(element: HTMLElement, rowIndex: number, columnIndex: number) {
    if (!this.clone || this.clone.wtTable.holder.contains(element) === false) {
      warn(`The provided element is not a child of the ${this.type} overlay`);

      return;
    }
    const windowScroll = this.mainTableScrollableElement === this.#deps.rootWindow;
    const fixedColumnStart = columnIndex < this.wtSettings.getSetting<number>('fixedColumnsStart');
    const fixedRowTop = rowIndex < this.wtSettings.getSetting<number>('fixedRowsTop');
    const fixedRowBottom = rowIndex >=
      this.wtSettings.getSetting<number>('totalRows') - this.wtSettings.getSetting<number>('fixedRowsBottom');
    const { geometryReader } = this.#deps;
    // The spreader is placed with a transform (`overlay/spreaderOffset.ts`), which the offset chain
    // does not see, so read the recorded offset. `x` is negative in RTL and the math below wants the
    // distance from the inline start, hence the magnitude.
    const { x: spreaderX, y: spreaderY } = getSpreaderOffset(this.clone.wtTable.spreader);
    const spreaderOffset = {
      start: Math.abs(spreaderX),
      top: spreaderY,
    };
    const elementOffset = {
      start: this.getRelativeStartPosition(element),
      top: geometryReader.offsetTop(element)
    };
    let offsetObject = null;

    if (windowScroll) {
      offsetObject = this.getRelativeCellPositionWithinWindow(
        fixedRowTop, fixedColumnStart, elementOffset, spreaderOffset
      );

    } else {
      offsetObject = this.getRelativeCellPositionWithinHolder(
        fixedRowTop, fixedRowBottom, fixedColumnStart, elementOffset, spreaderOffset
      );
    }

    if (INLINE_END_CLONE_TYPES.includes(this.type)) {
      // The cell lives in a clone that stands at the inline-end edge: its place is the clone's own
      // inline start (read from the rendered boxes, so the window-pinned and the element-positioned
      // clone answer alike) plus the cell's offset inside the clone.
      offsetObject = { ...offsetObject, start: this.#getCloneInlineStart() + elementOffset.start };
    }

    return offsetObject;
  }

  /**
   * The distance from the Walkontable root's inline-start edge to this overlay's clone, in pixels.
   *
   * @returns {number}
   */
  #getCloneInlineStart(): number {
    const { geometryReader } = this.#deps;
    const rootRect = geometryReader.getBoundingClientRect(this.#deps.getWtTable().wtRootElement);
    const cloneRect = geometryReader.getBoundingClientRect(this.clone!.wtTable.holder.parentNode as HTMLElement);

    return this.isRtl() ? rootRect.right - cloneRect.right : cloneRect.left - rootRect.left;
  }

  /**
   * Get inline start value depending of direction.
   *
   * @param {HTMLElement} el Element.
   * @returns {number}
   */
  getRelativeStartPosition(el: HTMLElement) {
    const { geometryReader } = this.#deps;

    if (!this.isRtl()) {
      return geometryReader.offsetLeft(el);
    }

    const offsetParentWidth = geometryReader.offsetWidth(geometryReader.offsetParent(el) as HTMLElement);

    return offsetParentWidth - geometryReader.offsetLeft(el) - geometryReader.offsetWidth(el);
  }

  /**
   * Calculates coordinates of the provided element, relative to the root Handsontable element within a table with window
   * as a scrollable element.
   *
   * @private
   * @param {boolean} onFixedRowTop `true` if the coordinates point to a place within the top fixed rows.
   * @param {boolean} onFixedColumn `true` if the coordinates point to a place within the fixed columns.
   * @param {number} elementOffset Offset position of the cell element.
   * @param {number} spreaderOffset Offset position of the spreader element.
   * @returns {{top: number, left: number}}
   */
  getRelativeCellPositionWithinWindow(
    onFixedRowTop: boolean, onFixedColumn: boolean,
    elementOffset: { start: number; top: number }, spreaderOffset: { start: number; top: number }) {
    const { geometryReader } = this.#deps;
    const wtViewport = this.#deps.getWtViewport();
    const wtOverlays = this.#deps.getWtOverlays();
    const absoluteRootElementPosition =
      geometryReader.getBoundingClientRect(this.#deps.getWtTable().wtRootElement);
    // This overlay scrolls with the window on its own axis, but the master may still scroll its
    // holder on the other one (a definite `width` with no sized `height`, or `preventOverflow`).
    // `wtRootElement` does not move with that scroll, so subtract the master scroll from
    // spreader-based offsets on every holder-owned axis to align with the visible cell (#10403).
    const tableScrollPosition = {
      horizontal: wtViewport.isHorizontallyScrollableByWindow() ? 0 : wtOverlays.inlineStartOverlay.getScrollPosition(),
      vertical: wtViewport.isVerticallyScrollableByWindow() ? 0 : wtOverlays.topOverlay.getNativeScrollPosition(),
    };
    let horizontalOffset = 0;
    let verticalOffset = 0;

    if (!onFixedColumn) {
      horizontalOffset = spreaderOffset.start - tableScrollPosition.horizontal;

    } else {
      let absoluteRootElementStartPosition = absoluteRootElementPosition.left;

      if (this.isRtl()) {
        absoluteRootElementStartPosition = this.#deps.rootWindow.innerWidth -
          (absoluteRootElementPosition.left + absoluteRootElementPosition.width + geometryReader.getScrollbarWidth());
      }

      horizontalOffset = absoluteRootElementStartPosition <= 0 ? (-1) * absoluteRootElementStartPosition : 0;
    }

    if (onFixedRowTop && this.clone) {
      const absoluteOverlayPosition = geometryReader.getBoundingClientRect(this.clone.wtTable.TABLE);

      verticalOffset = absoluteOverlayPosition.top - absoluteRootElementPosition.top;

    } else {
      verticalOffset = spreaderOffset.top - tableScrollPosition.vertical;
    }

    return {
      start: elementOffset.start + horizontalOffset,
      top: elementOffset.top + verticalOffset
    };
  }

  /**
   * Calculates coordinates of the provided element, relative to the root Handsontable element within a table with window
   * as a scrollable element.
   *
   * @private
   * @param {boolean} onFixedRowTop `true` if the coordinates point to a place within the top fixed rows.
   * @param {boolean} onFixedRowBottom `true` if the coordinates point to a place within the bottom fixed rows.
   * @param {boolean} onFixedColumn `true` if the coordinates point to a place within the fixed columns.
   * @param {number} elementOffset Offset position of the cell element.
   * @param {number} spreaderOffset Offset position of the spreader element.
   * @returns {{top: number, left: number}}
   */
  getRelativeCellPositionWithinHolder(
    onFixedRowTop: boolean, onFixedRowBottom: boolean, onFixedColumn: boolean,
    elementOffset: { start: number; top: number }, spreaderOffset: { start: number; top: number }) {
    const wtViewport = this.#deps.getWtViewport();
    const wtOverlays = this.#deps.getWtOverlays();
    // The mirror of the guard in `getRelativeCellPositionWithinWindow`. This path runs whenever ANY
    // axis is holder-owned, which in split mode includes a grid whose other axis scrolls with the
    // window. That axis' `getScrollPosition()` returns the window scroll, and `wtRootElement` moves
    // with the page too, so subtracting it would offset the result by the whole page scroll.
    const tableScrollPosition = {
      horizontal: wtViewport.isHorizontallyScrollableByWindow() ? 0 : wtOverlays.inlineStartOverlay.getScrollPosition(),
      vertical: wtViewport.isVerticallyScrollableByWindow() ? 0 : wtOverlays.topOverlay.getNativeScrollPosition(),
    };
    let horizontalOffset = 0;
    let verticalOffset = 0;

    if (!onFixedColumn) {
      horizontalOffset = tableScrollPosition.horizontal - spreaderOffset.start;
    }

    if (onFixedRowBottom && this.clone) {
      const { geometryReader } = this.#deps;
      const absoluteRootElementPosition =
        geometryReader.getBoundingClientRect(this.#deps.getWtTable().wtRootElement);
      const absoluteOverlayPosition =
        geometryReader.getBoundingClientRect(this.clone.wtTable.TABLE); // todo refactoring: DEMETER

      verticalOffset = (absoluteOverlayPosition.top * (-1)) + absoluteRootElementPosition.top;

    } else if (!onFixedRowTop) {
      verticalOffset = tableScrollPosition.vertical - spreaderOffset.top;
    }

    return {
      start: elementOffset.start - horizontalOffset,
      top: elementOffset.top - verticalOffset,
    };
  }

  /**
   * Puts the clone in its place among the grid's tables. The accessibility tree follows the DOM order, and
   * nothing can reorder it from outside: an `aria-owns` on the grid's root that lists the row groups makes
   * WebKit expose no rows at all (measured in WebKit 18.2). So the clones of the top band, which hold the
   * column headers and the frozen top rows, stand before the master table, from the inline start to the
   * inline end, and every other clone follows it. The paint order does not depend on this: each clone has
   * its own `z-index`.
   *
   * The overlays are built in the order top, start corner, end corner, so the start corner goes before the
   * top clone and the other two go right before the master.
   *
   * @param {HTMLElement} clone The clone's root element.
   * @param {Node} tableParent The parent of the master table's root element.
   * @param {HTMLElement} masterRoot The master table's root element.
   */
  #insertClone(clone: HTMLElement, tableParent: Node, masterRoot: HTMLElement) {
    if (!TOP_CLONE_TYPES.includes(this.type)) {
      tableParent.appendChild(clone);

      return;
    }

    const previous = masterRoot.previousElementSibling;
    const topClone = this.type === CLONE_TOP_INLINE_START_CORNER &&
      previous?.classList.contains(CLONE_CLASS_NAMES.get(CLONE_TOP) as string) ? previous : null;

    tableParent.insertBefore(clone, topClone ?? masterRoot);
  }

  /**
   * Makes the clone's hider as tall as the master's, for the clones that carry every row. They scroll by the
   * same offsets as the master, so a hider shorter by a few pixels holds the master back from the last rows.
   */
  syncHiderHeight() {
    if (!this.clone) {
      return;
    }

    const { rowScrollScale } = this.#deps;
    const elementHeight = rowScrollScale.getElementHeight();
    const hiderStyle = this.clone.wtTable.hider.style;

    hiderStyle.height = elementHeight === null ? '' : `${elementHeight}px`;
    hiderStyle.overflowY = rowScrollScale.isScaled() ? 'clip' : '';
  }

  /**
   * Make a clone of table for overlay.
   *
   * @returns {Clone}
   */
  makeClone() {
    if (CLONE_TYPES.indexOf(this.type) === -1) {
      throwWithCause(`Clone type "${this.type}" is not supported.`);
    }
    const wtTable = this.#deps.getWtTable();
    const { wtSettings } = this;
    const { rootDocument } = this.#deps;
    const clone = rootDocument.createElement('div');
    const clonedTable = rootDocument.createElement('table');
    const tableParent = wtTable.wtRootElement.parentNode;

    if (!tableParent) {
      throwWithCause('The Walkontable root element has no parent node.');
    }

    clone.className = `${CLONE_CLASS_NAMES.get(this.type)} handsontable`;
    clone.setAttribute('dir', this.isRtl() ? 'rtl' : 'ltr');
    clone.style.position = 'absolute';
    clone.style.top = '0';
    clone.style.overflow = 'visible';

    // The clones of the end columns stand at the inline-end edge, every other clone at the inline-start one.
    // Physical sides: the inline start is the left edge in LTR and the right edge in RTL.
    const atInlineEnd = INLINE_END_CLONE_TYPES.includes(this.type);

    if (this.isRtl() !== atInlineEnd) {
      clone.style.right = '0';
    } else {
      clone.style.left = '0';
    }

    if (wtSettings.getSetting('ariaTags')) {
      setAttribute(clone, [
        A11Y_PRESENTATION()
      ]);
    }

    clonedTable.className = wtTable.TABLE.className;

    // Clone the main table's `role` attribute to the cloned table.
    const mainTableRole = wtTable.TABLE.getAttribute('role');

    if (mainTableRole) {
      clonedTable.setAttribute('role', mainTableRole);
    }

    clone.appendChild(clonedTable);

    this.#insertClone(clone, tableParent, wtTable.wtRootElement);

    this.mainTableScrollableElement = this.#computeMainScrollableElement();

    // Create a new instance of the Walkontable class
    return new Clone(clonedTable, this.wtSettings, createCloneDeps(this.#deps, this)) as WalkontableInstance;
  }

  /**
   * Refresh/Redraw overlay.
   *
   * @param {boolean} [fastDraw=false] When `true`, try to refresh only the positions of borders without rerendering
   *                                   the data. It will only work if Table.draw() does not force
   *                                   rendering anyway.
   */
  refresh(fastDraw = false) {
    if (this.needFullRender && this.clone) {
      const cloneSource = this.clone.cloneSource;

      cloneSource.activeOverlayName = this.clone.wtTable.name;
      this.clone.draw(fastDraw);
      cloneSource.activeOverlayName = 'master';
    }
  }

  /**
   * Reset overlay styles to initial values.
   */
  reset() {
    if (!this.clone) {
      return;
    }

    // Back out of the rail too: a clone in normal flow with its width cleared would stretch to the
    // rail's full width, where an absolutely positioned one shrinks to its empty table.
    this.#rail?.release();

    const holder = this.clone.wtTable.holder; // todo refactoring: DEMETER
    const hider = this.clone.wtTable.hider; // todo refactoring: DEMETER
    const holderStyle = holder.style;
    const hiderStyle = hider.style;
    const rootStyle = (holder.parentNode as HTMLElement).style;

    [holderStyle, hiderStyle, rootStyle].forEach((style) => {
      style.width = '';
      style.height = '';
    });
  }

  /**
   * Determine if Walkontable is running in RTL mode.
   *
   * @returns {boolean}
   */
  isRtl() {
    return this.wtSettings.getSetting<boolean>('rtlMode');
  }

  /**
   * Destroy overlay instance.
   */
  destroy() {
    // Every clone owns its own `Event` instance, and only the master's is reached by
    // `CoreAbstract#destroy()`. Destroying it here clears the timers the clone armed - the 200 ms
    // momentum-scroll timer (registered on touch devices), plus the double-click and long-press
    // ones. Left pending, the momentum timer fires after `Core#destroy()` and calls
    // `runHooks('afterMomentumScroll')` on a destroyed instance, which throws (issue #13120).
    if (this.clone instanceof Clone) {
      this.clone.wtEvent.destroy();
    }

    this.clone?.eventManager.destroy(); // todo check if it is good place for that operation
  }
}
