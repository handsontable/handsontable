import type { WalkontableInstance } from '../types';
import type { EngineContext } from '../wire';
import type Settings from '../settings';
import type Table from '../table/baseTable';
import type { Overlay } from './regions/_base';
import type { RowsCalculationType } from '../calculator/viewportBase';
import type { AxisVisibleRange } from '../selection/border/adjustHandlesOwnership';
import type { AriaTreeLayout } from './ariaCells';
import type EventManager from '../../../../eventManager';
import { debounce } from '../../../../helpers/function';
import { arrayEach } from '../../../../helpers/array';
import { isHTMLElement } from '../../../../helpers/dom/element';
import { resolveGridRootElement } from './axisOwner';
import {
  InlineStartOverlay,
  InlineEndOverlay,
  TopOverlay,
  TopInlineStartCornerOverlay,
  TopInlineEndCornerOverlay,
  BottomOverlay,
  BottomInlineStartCornerOverlay,
  BottomInlineEndCornerOverlay,
} from './index';
import { createOverlayDeps } from './regions/_base';
import { INLINE_END_FREEZE_LINE_SHARED_CLASS } from './constants';
import { StickyScrollStrategy, createStickyScrollStrategyDeps } from './strategies/stickyScrollStrategy';
import { ResizeMonitor, createResizeMonitorDeps } from './resizeMonitor';
import { ScrollbarVisibility, createScrollbarVisibilityDeps } from './scrollbarVisibility';
import {
  ScrollbarProxies,
  createScrollbarProxiesDeps,
  type ScrollbarProxyCandidates,
  type ScrollbarProxyInput,
} from './scrollbarProxies';
import {
  BAND_SWALLOWED_EVENTS,
  canGrabScrollbar,
  isPointInScrollbarBand,
  axisScrollbarClearance,
  syncScrollbarTrackBands,
  type ScrollbarBandsOpen,
} from './scrollbarClearance';
import { SpreaderSize, createSpreaderSizeDeps } from './spreaderSize';
import { ScrollSync, createScrollSyncDeps } from './scroll/scrollSync';
import { NativeScrollInput, createNativeScrollInputDeps } from './scroll/nativeScrollInput';
import { ScrollAttribution, bindScrollAttribution } from './scroll/scrollAttribution';
import { RowBandHold } from '../viewport/rowBandHold';
import {
  adjustColumnHeaderHeights,
  syncOversizedColumnHeadersWithFrozenOverlays,
} from '../axisSizing/oversizedRows';

/**
 * Assembles the Overlays module's dependencies from the engine composition context. Overlays is the
 * sub-composition point for the individual overlays, so it carries `makeOverlayDeps` — a factory that
 * mints a fresh overlay dependency set (via `createOverlayDeps`) for each overlay it builds.
 *
 * @param {EngineContext} ctx The engine composition context.
 * @returns {object} The Overlays dependency set.
 */
export function createOverlaysDeps(ctx: EngineContext) {
  return {
    wot: ctx.wot,
    wtSettings: ctx.wtSettings,
    rootDocument: ctx.rootDocument,
    rootWindow: ctx.rootWindow,
    geometryReader: ctx.geometryReader,
    eventManager: ctx.makeEventManager(),
    wtTable: ctx.getWtTable(),
    makeOverlayDeps: () => createOverlayDeps(ctx),
    // Sub-composition for the sticky-scroll strategy: mirrors `makeOverlayDeps`, but also needs the
    // owning Overlays instance (for `refreshAll`/`applyToDOM`/`scrollableElement`/`eventManager`).
    makeStickyScrollDeps: (overlays: Overlays) => createStickyScrollStrategyDeps(ctx, overlays),
    makeResizeMonitorDeps: () => createResizeMonitorDeps(ctx),
    makeScrollbarVisibilityDeps: () => createScrollbarVisibilityDeps(ctx),
    makeScrollbarProxiesDeps: (
      getCandidates: () => ScrollbarProxyCandidates,
      getInsets: () => ScrollbarProxyInput['insets'],
      noteVerticalWrite: () => void,
    ) => createScrollbarProxiesDeps(ctx, getCandidates, getInsets, noteVerticalWrite),
    makeSpreaderSizeDeps: () => createSpreaderSizeDeps(ctx),
    makeScrollSyncDeps: (overlays: Overlays, stickyScroll: StickyScrollStrategy) =>
      createScrollSyncDeps(ctx, overlays, stickyScroll),
    makeNativeScrollInputDeps: (overlays: Overlays, stickyScroll: StickyScrollStrategy, resizeMonitor: ResizeMonitor) =>
      createNativeScrollInputDeps(ctx, overlays, stickyScroll, resizeMonitor),
  };
}

/**
 * The Overlays module dependencies, inferred from `createOverlaysDeps`.
 */
export type OverlaysDeps = ReturnType<typeof createOverlaysDeps>;

/**
 * Whether the table of a clone holds the element.
 *
 * @param {Table} wtTable The table of a clone.
 * @param {HTMLElement} element The element to look for.
 * @returns {boolean}
 */
const tableHolds = (wtTable: Table, element: HTMLElement): boolean => wtTable.TABLE.contains(element);

/**
 * Whether the spreader of a clone holds the element (the selection borders live there too).
 *
 * @param {Table} wtTable The table of a clone.
 * @param {HTMLElement} element The element to look for.
 * @returns {boolean}
 */
const spreaderHolds = (wtTable: Table, element: HTMLElement): boolean => wtTable.spreader.contains(element);

/**
 * @class Overlays
 */
class Overlays {
  /**
   * The Overlays module dependencies (holds the DOM roots and the overlay-deps factory).
   *
   * @type {OverlaysDeps}
   */
  #deps: OverlaysDeps;

  /**
   * Reference to the master table instance.
   *
   * @protected
   * @type {MasterTable}
   */
  declare wtTable: Table;

  /**
   * The walkontable event manager instance.
   *
   * @protected
   * @type {EventManager}
   */
  declare eventManager: EventManager;

  /**
   * The width of the scrollbar.
   *
   * @protected
   * @type {number}
   */
  scrollbarSize: number = 0;

  /**
   * Flag indicating whether the overlay has been destroyed.
   *
   * @protected
   * @type {boolean}
   */
  destroyed: boolean = false;

  /**
   * `true` while the in-progress master draw was entered as a fast/scroll draw (`draw(true)`), and
   * `false` for a full render (`draw(false)`, e.g. a `forceFullRender` from `hot.render()`). Set once
   * per master draw before the cells are rendered, and read by the draw cycle (master and its clones,
   * which reach it through the clone source) to gate the column-header render skip. It exists because
   * the `verticalScrolling`/`horizontalScrolling` flags can still be set when an `afterScroll` hook
   * synchronously triggers a `forceFullRender`, and a full render must always rebuild the headers.
   *
   * @type {boolean}
   */
  isScrollDrivenDraw: boolean = false;
  /**
   * `true` while the in-progress master draw allows row recycling (`Viewport#allowsRowRecycling`),
   * resolved once per master draw after `beforeDraw()` refreshed the axis owners. Read by the draw
   * cycle for the row recycling and the stable cell identity handed to `shouldPaintCell`, on the
   * master and on its clones (through the clone source), so the two never disagree within a draw.
   *
   * @type {boolean}
   */
  rowRecyclingAllowed: boolean = false;
  /**
   * The layout the grid's single accessibility tree is built from (`overlay/ariaCells.ts`), read once per
   * master draw that renders the cells, or `null` for a grid that keeps its tables apart. The row renderers
   * of the master and of every clone (through the clone source) and the pass that joins the rows afterwards
   * all read this copy: the settings behind it run hooks and walk the index mappers in core.
   *
   * @type {AriaTreeLayout | null}
   */
  ariaTreeLayout: AriaTreeLayout | null = null;
  /**
   * Tells a scroll the grid can explain (an input state, or a position the engine wrote) from one the
   * browser made on its own. The master draw cycle asks it when the vertical scroll position moved.
   *
   * @type {ScrollAttribution}
   */
  readonly scrollAttribution: ScrollAttribution;
  /**
   * Keeps the rendered row band from moving while the grid is scrolled by something it cannot see
   * (a screen reader's reading cursor). Driven by the master draw cycle.
   *
   * @type {RowBandHold}
   */
  readonly rowBandHold = new RowBandHold();
  /**
   * Whether the master's cell render of the in-progress draw holds the rows of its TBODY: the rows
   * outside the band it fills stay as husks (`RowsRenderer`).
   *
   * @type {boolean}
   */
  holdsRowsOnDraw: boolean = false;
  /**
   * Whether the master's cell render of the in-progress draw may leave the rows that stay filled
   * untouched (`TableRenderer#setRowHold`).
   *
   * @type {boolean}
   */
  keepsFilledRowsOnDraw: boolean = false;
  /**
   * The row band the last holding draw computed, before the hold added the rows behind it; `null`
   * outside a hold. The next draw compares its band with this one, as a grid that never held would.
   *
   * @type {RowsCalculationType | null}
   */
  plainRowBand: RowsCalculationType | null = null;
  /**
   * The host's render epoch the master's last cell render ran in, `-1` before the first one. A row
   * that stays filled during a hold is left untouched only while it is unchanged, because a renderable
   * index names the same row only within one index-mapper state.
   *
   * @type {number}
   */
  lastRenderedEpoch: number = -1;
  /**
   * The master's visible rows and columns, snapshotted by the master draw cycle right before the
   * overlays render (`snapshotSelectionVisibleRange` in `table/drawCycle.ts`). The selection handles
   * decide which overlay draws each handle from it (`selection/border/adjustHandlesOwnership.ts`),
   * and the clones render their selections before the master does, with a possible
   * `createVisibleCalculators()` in between. Reading the live range there would let the clones and the
   * master decide on different ranges, drawing a handle twice or not at all. `null` until the first
   * snapshot. `bottomCloneCoversLinedUpRow` belongs to the same draw, and is `null` until the first ask
   * (see {@link Overlays#bottomCloneCoversLinedUpRow}).
   *
   * @type {{row: AxisVisibleRange, column: AxisVisibleRange, bottomCloneCoversLinedUpRow: boolean|null}|null}
   */
  selectionVisibleRange: {
    row: AxisVisibleRange, column: AxisVisibleRange, bottomCloneCoversLinedUpRow: boolean | null,
  } | null = null;

  /**
   * Binds the native DOM input listeners (scroll, wheel, key, resize) and translates them into the
   * engine's scroll actions. Extracted as a separate class to isolate the native-input lifecycle
   * from the overlay coordinator; the coordinator keeps a thin public `registerListeners` delegate.
   *
   * @type {NativeScrollInput}
   */
  #nativeScrollInput!: NativeScrollInput;

  /**
   * Owns the master hider/spreader sizing math. Extracted as a separate class to isolate the sizing
   * lifecycle from the overlay coordinator; the coordinator keeps thin public delegates.
   *
   * @type {SpreaderSize}
   */
  #spreaderSize!: SpreaderSize;

  /**
   * Owns the shared scroll state and the master<->clone scroll synchronization. Extracted as a
   * separate class to isolate the scroll-position lifecycle from the overlay coordinator; the
   * coordinator keeps thin public delegates and get/set accessors for the state it and the tests use.
   *
   * @type {ScrollSync}
   */
  #scrollSync!: ScrollSync;

  /**
   * Flag indicating whether the table is being scrolled vertically.
   *
   * @returns {boolean}
   */
  get verticalScrolling() {
    return this.#scrollSync.verticalScrolling;
  }

  /**
   * @param {boolean} value Whether the table is being scrolled vertically.
   */
  set verticalScrolling(value: boolean) {
    this.#scrollSync.verticalScrolling = value;
  }

  /**
   * Flag indicating whether the table is being scrolled horizontally.
   *
   * @returns {boolean}
   */
  get horizontalScrolling() {
    return this.#scrollSync.horizontalScrolling;
  }

  /**
   * @param {boolean} value Whether the table is being scrolled horizontally.
   */
  set horizontalScrolling(value: boolean) {
    this.#scrollSync.horizontalScrolling = value;
  }

  /**
   * The element that scrolls the table (the trimming container or the window).
   *
   * @returns {HTMLElement | Window}
   */
  get scrollableElement() {
    return this.#scrollSync.scrollableElement;
  }

  /**
   * Whether the scrolling element was resolved while the table generated no boxes, so the answer was
   * taken against nothing and a later draw still has to settle it.
   *
   * Covers that answer only, not the sizes measured in the same state. Goes false once a pass settles
   * it, or once a pass gives up because the answer stopped changing.
   *
   * @returns {boolean}
   */
  get isScrollableElementProvisional() {
    return this.#scrollSync.isScrollableElementProvisional;
  }

  /**
   * Walkontable instance's reference.
   *
   * @protected
   * @type {Walkontable}
   */
  declare wot: WalkontableInstance;

  /**
   * An array of the all overlays.
   *
   * @type {Overlay[]}
   */
  #overlays: Overlay[] = [];

  /**
   * Refer to the TopOverlay instance.
   *
   * @protected
   * @type {TopOverlay}
   */
  declare topOverlay: Overlay;

  /**
   * Refer to the BottomOverlay instance.
   *
   * @protected
   * @type {BottomOverlay}
   */
  declare bottomOverlay: BottomOverlay;

  /**
   * Refer to the InlineStartOverlay or instance.
   *
   * @protected
   * @type {InlineStartOverlay}
   */
  declare inlineStartOverlay: Overlay;

  /**
   * Refer to the InlineEndOverlay instance.
   *
   * @protected
   * @type {InlineEndOverlay}
   */
  declare inlineEndOverlay: InlineEndOverlay;

  /**
   * Refer to the TopInlineStartCornerOverlay instance.
   *
   * @protected
   * @type {TopInlineStartCornerOverlay}
   */
  declare topInlineStartCornerOverlay: Overlay;

  /**
   * Refer to the TopInlineEndCornerOverlay instance.
   *
   * @protected
   * @type {TopInlineEndCornerOverlay}
   */
  declare topInlineEndCornerOverlay: TopInlineEndCornerOverlay;

  /**
   * Refer to the BottomInlineEndCornerOverlay instance.
   *
   * @protected
   * @type {BottomInlineEndCornerOverlay}
   */
  declare bottomInlineEndCornerOverlay: BottomInlineEndCornerOverlay;

  /**
   * Refer to the BottomInlineStartCornerOverlay instance.
   *
   * @protected
   * @type {BottomInlineStartCornerOverlay}
   */
  declare bottomInlineStartCornerOverlay: Overlay;

  /**
   * The walkontable settings.
   *
   * @protected
   * @type {Settings}
   */
  declare wtSettings: Settings;

  /**
   * Debounced `adjustElementsSize` used during scroll so rapid `refresh` calls do not repeat
   * layout work every frame.
   *
   * @type {Function}
   */
  #postponedAdjustElementsSize = debounce(this.adjustElementsSizeIfNeeded.bind(this), 200);

  /**
   * The layout signature in force when {@link Overlays#adjustElementsSize} last ran, or `null`
   * before the first run. See {@link Overlays#currentLayoutSignature}.
   *
   * @type {string|null}
   */
  #lastAppliedSignature: string | null = null;

  /**
   * Strategy that manages the sticky-scroll optimization during native
   * scrollbar drag. Extracted as a separate class to isolate the sticky
   * positioning lifecycle from the overlay coordinator.
   *
   * @type {StickyScrollStrategy}
   */
  #stickyScroll!: StickyScrollStrategy;

  /**
   * Watches the Walkontable wrapper's parent element for size changes (with an endless-loop guard)
   * and fires the `onContainerElementResize` setting. Extracted as a separate class to isolate the
   * ResizeObserver lifecycle from the overlay coordinator.
   *
   * @type {ResizeMonitor}
   */
  #resizeMonitor!: ResizeMonitor;

  /**
   * Tracks whether an overlay scrollbar is on screen, so the clearance strip the frozen overlays leave
   * for it opens with it and closes again when it fades (#10370).
   */
  #scrollbarVisibility!: ScrollbarVisibility;

  /**
   * Shows the classic scrollbars along the scrolling part of each edge only, beside the headers and the
   * frozen bands rather than across them.
   */
  #scrollbarProxies!: ScrollbarProxies;

  /**
   * Whether a master draw is between `beforeDraw` and `afterDraw`. A resize inside a draw only marks
   * the scrollbar proxies stale, so they are measured once, after the clones have their final sizes.
   */
  #drawing = false;

  /**
   * Whether a resize inside the current draw changed what the scrollbar proxies are placed from.
   */
  #scrollbarProxiesStale = false;

  /**
   * The band sizes currently drawn, so a press landing in one can be swallowed (#10370).
   */
  #bandSizes = { bottom: 0, inlineEnd: 0 };

  /**
   * The master's column band the `bottom` clone rendered last (`null` before its first render, or while it
   * renders nothing), so a fast draw is taken only over the cells the clone holds.
   */
  #bottomColumnsBand: { start: number, count: number } | null = null;

  /**
   * Whether the press being handled started as a touch, so the compatibility `mousedown`/`click`/
   * `contextmenu` that follow the same tap can be recognized and let through - only `pointerdown`
   * carries a `pointerType`.
   */
  #pressIsTouch = false;

  /**
   * @param {OverlaysDeps} deps The Overlays module dependencies.
   */
  constructor(deps: OverlaysDeps) {
    this.#deps = deps;
    this.wot = deps.wot;
    this.wtSettings = deps.wtSettings;
    this.wtTable = deps.wtTable;
    const { rootDocument } = deps;

    // legacy support
    this.eventManager = deps.eventManager;

    // TODO refactoring: probably invalid place to this logic
    this.scrollbarSize = this.#deps.geometryReader.getScrollbarWidth(rootDocument);

    // Built here (not as field initializers) so `eventManager` is set and each collaborator can be
    // wired via the composition context. ScrollSync is built after the sticky strategy because it
    // drives sticky activation on scroll; it owns the scrollable element and the scroll state.
    this.#stickyScroll = new StickyScrollStrategy(this.#deps.makeStickyScrollDeps(this));
    this.#resizeMonitor = new ResizeMonitor(this.#deps.makeResizeMonitorDeps());
    // Re-applies the clearance when the scrollbar comes or goes. Only clip-path and a filler's
    // visibility change, so this costs paint, never layout.
    this.#scrollbarVisibility = new ScrollbarVisibility(
      this.#deps.makeScrollbarVisibilityDeps(),
      () => this.#refreshScrollbarClearance()
    );
    this.#spreaderSize = new SpreaderSize(this.#deps.makeSpreaderSizeDeps());
    // Before NativeScrollInput, so its holder scroll listener runs ahead of the engine's.
    this.#scrollbarProxies = new ScrollbarProxies(this.#deps.makeScrollbarProxiesDeps(
      () => this.#scrollbarProxyCandidates(),
      () => this.#scrollbarProxyInsets(),
      () => this.noteOwnVerticalScroll(),
    ));
    this.#scrollSync = new ScrollSync(this.#deps.makeScrollSyncDeps(this, this.#stickyScroll));
    this.scrollAttribution = new ScrollAttribution();
    this.#nativeScrollInput = new NativeScrollInput(
      this.#deps.makeNativeScrollInputDeps(this, this.#stickyScroll, this.#resizeMonitor)
    );

    this.initOverlays();
    this.#scrollSync.cacheScrollCallbackPositions();

    this.destroyed = false;

    this.registerListeners();
  }

  /**
   * Tells whether an overlay moved its clone into or out of its rail since the last call. Every overlay is
   * asked, so each starts over.
   *
   * @returns {boolean}
   */
  takeMovedClones(): boolean {
    let moved = false;

    this.#overlays.forEach((overlay) => {
      moved = overlay.takeMovedClone() || moved;
    });

    return moved;
  }

  /**
   * Returns the tables the grid draws: the overlay clones' tables, then the master table. The engine builds
   * the accessibility tree over this list (`overlay/ariaCells.ts`).
   *
   * @returns {Table[]}
   */
  getTables(): Table[] {
    const tables: Table[] = [];

    this.getOverlays(true).forEach((overlay) => {
      const wtTable = 'clone' in overlay ? overlay.clone?.wtTable : overlay;

      if (wtTable) {
        tables.push(wtTable);
      }
    });

    return tables;
  }

  /**
   * Get the list of references to all overlays.
   *
   * @param {boolean} [includeMaster = false] If set to `true`, the list will contain the master table as the last
   * element.
   * @returns {(TopOverlay|BottomOverlay|InlineStartOverlay|InlineEndOverlay|TopInlineStartCornerOverlay|
   * BottomInlineStartCornerOverlay|TopInlineEndCornerOverlay|BottomInlineEndCornerOverlay)[]}
   */
  getOverlays(includeMaster = false) {
    const overlays: Array<Overlay | Table> = [...this.#overlays];

    if (includeMaster) {
      overlays.push(this.wtTable);
    }

    return overlays;
  }

  /**
   * Prepare overlays based on user settings.
   *
   * @private
   */
  initOverlays() {
    // Each overlay gets a fresh dependency set from the shared factory (all fields are stable refs,
    // so the objects are independent but equivalent).
    const makeDeps = this.#deps.makeOverlayDeps;

    // TODO refactoring, conceive about using generic collection of overlays.
    this.topOverlay = new TopOverlay(makeDeps());
    this.bottomOverlay = new BottomOverlay(makeDeps());
    this.inlineStartOverlay = new InlineStartOverlay(makeDeps());

    // TODO discuss, the controversial here would be removing the lazy creation mechanism for corners.
    // TODO cond. Has no any visual impact. They're initially hidden in same way like left, top, and bottom overlays.
    this.topInlineStartCornerOverlay = new TopInlineStartCornerOverlay(makeDeps(),
      this.topOverlay, this.inlineStartOverlay);
    this.bottomInlineStartCornerOverlay = new BottomInlineStartCornerOverlay(makeDeps(),
      this.bottomOverlay, this.inlineStartOverlay);
    // Each constructor puts its clone in the wrapper (`Overlay#insertClone`): a clone of the top band before
    // the master table, any other after the clones already there. The end overlays are built after the
    // start ones, so the clones that follow the master keep the order they had before `fixedColumnsEnd`.
    this.inlineEndOverlay = new InlineEndOverlay(makeDeps());
    this.topInlineEndCornerOverlay = new TopInlineEndCornerOverlay(makeDeps(),
      this.topOverlay, this.inlineEndOverlay);
    this.bottomInlineEndCornerOverlay = new BottomInlineEndCornerOverlay(makeDeps(),
      this.bottomOverlay, this.inlineEndOverlay);

    // The list follows the construction order, not the DOM order: the three clones of the top band stand
    // before the master table in the wrapper. The overlays that existed before the end ones keep their
    // places in the list, so a caller that reads it by position still finds them where it always did.
    this.#overlays = [
      this.topOverlay,
      this.bottomOverlay,
      this.inlineStartOverlay,
      this.topInlineStartCornerOverlay,
      this.bottomInlineStartCornerOverlay,
      this.inlineEndOverlay,
      this.topInlineEndCornerOverlay,
      this.bottomInlineEndCornerOverlay,
    ];
  }

  /**
   * Runs logic for the overlays before the table is drawn.
   */
  beforeDraw() {
    this.#drawing = true;

    // Before anything measures: drops the sizes a previous draw took while the table had no settled
    // layout, so this draw re-measures them and resizes from the results. Not on a fast draw – it
    // re-renders nothing, so it cannot re-measure the row heights this drops, and taking the reset
    // there would leave them dropped. The mark stays pending until `afterDraw` sees a draw that
    // actually rendered the band (a `skipRender` hook cancels one that got this far), so the drop is
    // simply retaken on the next draw that can re-measure.
    if (!this.isScrollDrivenDraw) {
      // An axis owner can move without a settings change (a page rule that clips the root, a
      // `width` that becomes definite). `adjustElementsSize` re-resolves the owners too, but only on
      // a draw that moved the overlays or resized the spreader, and a removed clip changes neither –
      // the overlay then keeps the element while `MasterTable#alignOverlaysWithTrimmingContainer`
      // resolves the window for the same draw. Before `beginDrawLayout`, which reads the owners
      // through the viewport predicates.
      this.#refreshAxisOwners();
      // Re-pick the scrolling elements against the owners just resolved, BEFORE this draw builds its
      // calculators. `Overlays#afterDraw` runs this too, and has to: only there is a provisional
      // layout settled, and this call skips a provisional answer. But a rebind that happens only
      // there is one draw late — the calculators have already read the offset off the element the
      // owner moved AWAY from, so the band drawn is the one the old scroller was scrolled to and it
      // stays on screen until something else redraws (measured: an owner moved from the holder to
      // the window left the master on the scrolled band with every input already reporting 0).
      // Idempotent: it compares the owners against the bound ones and returns when they agree.
      this.#scrollSync.resyncScrollableElementsWithOwners();
      this.#scrollSync.resetSizesMeasuredBeforeLayoutSettled();
    }

    this.#scrollSync.setRenderingStateChanged(this.#overlays.reduce((acc, overlay) => {
      return overlay.hasRenderingStateChanged() || acc;
    }, false));

    this.#overlays.forEach(overlay => overlay.updateStateOfRendering('before'));
  }

  /**
   * Re-resolves the axis owners held by the region overlays (the corners read those).
   */
  #refreshAxisOwners() {
    this.topOverlay.updateTrimmingContainer();
    this.inlineStartOverlay.updateTrimmingContainer();

    // Idle until `fixedColumnsEnd` is set: the owner is re-resolved before the first draw that renders it
    // (`InlineEndOverlay#adjustElementsSize`), so a grid without end columns pays no style read for it.
    if (this.inlineEndOverlay.shouldBeRendered()) {
      this.inlineEndOverlay.updateTrimmingContainer();
    }

    this.bottomOverlay.updateTrimmingContainer();
  }

  /**
   * Runs logic for the overlays after the table is drawn.
   *
   * A fast draw never runs `alignOverlaysWithTrimmingContainer`, so the holder still carries the
   * `overflow: visible` it was born with and the trimming container is whatever the last full draw
   * left – a layout resolution taken from it would read a table that nothing has aligned yet. No such
   * draw can currently precede the first full one (`refreshAll()` returns while `drawn` is false, and
   * a table built outside the layout stays undrawn until it joins it), so the gate protects the
   * settle test in `ScrollSync#resolveProvisionalLayout` from a state it never has to judge.
   *
   * @param {boolean} cellsRendered Whether this draw rendered the cell band. `false` for a fast
   *                                (scroll) draw and for a draw whose `beforeDraw` hook set
   *                                `skipRender`. Only a draw that rendered the band re-measured the
   *                                sizes the reset on the way in dropped, so only it may spend the
   *                                mark – otherwise the drop is retaken on the next draw.
   */
  afterDraw(cellsRendered: boolean) {
    this.syncScrollWithMaster();
    this.#overlays.forEach((overlay) => {
      const hasRenderingStateChanged = overlay.hasRenderingStateChanged();

      overlay.updateStateOfRendering('after');

      if (hasRenderingStateChanged && !overlay.needFullRender) {
        overlay.reset();
      }
    });

    if (cellsRendered) {
      this.#scrollSync.confirmSizesRemeasured();
    }

    this.syncInlineEndFreezeLine();

    // Runs after the overlays refreshed their trimming containers and the holder got its final
    // overflow, so a table born outside the layout can settle on the scrollable element and the sizes
    // it would have had if it had been rendered from the start. It cannot run in `beforeDraw`: both
    // are still stale there, so the scrollable element would settle on the window again. A fast draw
    // is stale in the same way – it never aligns the overlays – so it must not resolve anything
    // either; the flag survives to the next full draw.
    if (!this.isScrollDrivenDraw) {
      this.#scrollSync.resolveProvisionalLayout();
      // After the provisional pass, so a table that just settled is not rebound twice and keeps the
      // size drop that pass schedules.
      this.#scrollSync.resyncScrollableElementsWithOwners();
    }

    this.#drawing = false;

    // The clones have their final sizes now. A scroll draw changes none of the sizes the proxies read,
    // unless it resized the overlays (the postponed resize after a scroll), which marks them stale.
    if (!this.isScrollDrivenDraw || this.#scrollbarProxiesStale) {
      this.#scrollbarProxiesStale = false;
      this.#scrollbarProxies.update();
    }
  }

  /**
   * Whether the element is a scrollbar proxy, so a press on it counts as a press on the scrollbar.
   *
   * @param {EventTarget | null} element The element to test.
   * @returns {boolean}
   */
  isScrollbarProxy(element: EventTarget | null): boolean {
    return this.#scrollbarProxies.isProxy(element);
  }

  /**
   * Which axes could take a scrollbar proxy: the master holder scrolls the axis and a header or a frozen
   * band is rendered along it. Reads flags only, so a grid that needs no proxy pays no measurement.
   *
   * @returns {ScrollbarProxyCandidates}
   */
  #scrollbarProxyCandidates(): ScrollbarProxyCandidates {
    const holder = this.wtTable.holder;
    const renders = (overlay: Overlay) => !!overlay.clone && overlay.needFullRender;

    const ownsVertical = this.topOverlay.mainTableScrollableElement === holder;
    const ownsHorizontal = this.inlineStartOverlay.mainTableScrollableElement === holder;

    return {
      vertical: ownsVertical && (renders(this.topOverlay) || renders(this.bottomOverlay)),
      horizontal: ownsHorizontal && (renders(this.inlineStartOverlay) || renders(this.inlineEndOverlay)),
      framed: ownsVertical || ownsHorizontal,
    };
  }

  /**
   * The non-scrolling bands along each edge of the master holder, measured on the clone tables (not on
   * their holders: the top clone's holder grows by half a fill handle when a frozen cell is selected).
   *
   * @returns {ScrollbarProxyInput['insets']}
   */
  #scrollbarProxyInsets(): ScrollbarProxyInput['insets'] {
    const { geometryReader } = this.#deps;
    const measure = (overlay: Overlay, size: 'outerHeight' | 'outerWidth') => (
      overlay.clone && overlay.needFullRender ? geometryReader[size](overlay.clone.wtTable.TABLE) : 0
    );

    return {
      top: measure(this.topOverlay, 'outerHeight'),
      bottom: measure(this.bottomOverlay, 'outerHeight'),
      start: measure(this.inlineStartOverlay, 'outerWidth'),
      end: measure(this.inlineEndOverlay, 'outerWidth'),
    };
  }

  /**
   * Refresh and redraw table.
   */
  refreshAll() {
    if (!this.wot.drawn) {
      return;
    }
    if (!this.wtTable.holder.parentNode) {
      // Walkontable was detached from DOM, but this handler was not removed
      this.destroy();

      return;
    }
    this.wot.draw(true);

    this.#scrollSync.fireScrollCallbacksAndReset();
  }

  /**
   * Re-binds the listeners that depend on the scrollable elements, leaving the ones on the document
   * and the window bound.
   */
  registerScrollableElementListeners() {
    this.#nativeScrollInput.registerScrollableElementListeners();
  }

  /**
   * Register all necessary event listeners.
   */
  registerListeners() {
    this.#nativeScrollInput.registerListeners();

    const { wtRootElement } = this.#deps.wtTable;
    const gridRootElement = resolveGridRootElement(wtRootElement, this.wtSettings.getSetting('gridRootElement'));

    bindScrollAttribution(this.scrollAttribution, {
      eventManager: this.eventManager,
      rootDocument: this.#deps.rootDocument,
      rootElement: isHTMLElement(gridRootElement) ? gridRootElement : wtRootElement,
      getVerticalScrollOwner: () => this.topOverlay.mainTableScrollableElement,
    });

    // An overlay scrollbar comes on screen when the pointer nears it, so the strip it needs has to be
    // driven by pointer position. Passive, and the handler reads no DOM - the scrollport rect it
    // compares against is cached and only re-read on scroll or resize.
    this.eventManager.addEventListener(this.#deps.rootWindow as unknown as HTMLElement, 'pointermove', ((
      event: PointerEvent
    ) => {
      this.#scrollbarVisibility.notifyPointerMoved(
        event.clientX, event.clientY, this.wtSettings.getSetting<boolean>('rtlMode')
      );
    }) as EventListener, { passive: true });

    // Nothing can hold a band open once the pointer is gone. Releasing a pin needs a move that says
    // "no longer near", and once the pointer leaves the window no more moves arrive - so without this
    // the strip stayed painted for as long as the page was open.
    this.eventManager.addEventListener(
      this.#deps.rootDocument.documentElement,
      'pointerleave',
      (() => this.#scrollbarVisibility.notifyPointerLeft()) as EventListener,
      { passive: true }
    );

    // The cached scrollport rect is in viewport coordinates, so scrolling the PAGE moves the grid
    // without any of the grid's own scroll offsets changing. Left alone, a pointer beside the real
    // scrollbar then read as "not near" and the band closed under a drawn thumb, or one sitting
    // mid-grid fell inside the stale edge zone and pinned it open. Only drops the cache; no reads.
    this.eventManager.addEventListener(
      this.#deps.rootWindow as unknown as HTMLElement,
      'scroll',
      (() => this.#scrollbarVisibility.notifyResized()) as EventListener,
      { passive: true, capture: true }
    );

    // A press inside an open band must do nothing: no selection, no deselect, no menu. It is caught by
    // coordinate on the way down rather than by target, because the band does not hit-test - the point
    // is answered by whatever the band is painted over, which is a different element in every part of
    // the strip.
    BAND_SWALLOWED_EVENTS.forEach((eventName) => {
      this.eventManager.addEventListener(
        this.wtTable.holder,
        eventName,
        ((event: MouseEvent) => this.#swallowBandPress(event)) as EventListener,
        { capture: true }
      );
    });
  }

  /**
   * Stops a pointer event that landed inside an open scrollbar band (#10370).
   *
   * @param {MouseEvent} event The pointer event on its way down to the grid.
   */
  #swallowBandPress(event: MouseEvent) {
    const { bottom, inlineEnd } = this.#bandSizes;

    // A tap is how you scroll on a touchscreen, not how you grab a thumb. `canGrabScrollbar` answers
    // "does this machine have a mouse *somewhere*", which is the right question for drawing the band
    // and the wrong one for swallowing a press: on a hybrid device (touchscreen laptop, tablet with a
    // trackpad) it is true, so without this the band ate finger taps in the bottom strip - the exact
    // "scroll, then tap a cell near the edge" failure the touch-only exclusion was written to prevent.
    //
    // Only `pointerdown` carries a `pointerType`; the `mousedown`/`click`/`dblclick` that follow a tap
    // are compatibility events indistinguishable from real mouse ones. So the answer is recorded at the
    // press that starts the gesture and read by the rest of it.
    //
    // Every press re-records it, which is what keeps it from going stale: a mouse press sets it back to
    // false before anything downstream reads it. Clearing it on `click` instead - to bound the same
    // staleness - broke the double-tap, because `dblclick` arrives AFTER the `click` that would have
    // cleared it and is the event that opens the editor: the tap selected the cell and nothing opened.
    if (event.type === 'pointerdown') {
      this.#pressIsTouch = (event as PointerEvent).pointerType === 'touch';
    }

    if (this.#pressIsTouch) {
      return;
    }

    if (bottom === 0 && inlineEnd === 0) {
      return;
    }

    // The selection's own controls are drawn in this strip too - the autofill corner most of all, on
    // any selection that reaches the grid's edge. The band is painted over them so the track reads as
    // one clean line, but painting over a control must not disarm it: swallowing here left the fill
    // handle dead for as long as the track showed. A press that really landed on one is the user
    // reaching for that control, not for the scrollbar, so it goes through.
    const target = event.target as HTMLElement | null;

    if (target && typeof target.closest === 'function' && target.closest('.wtBorder')) {
      return;
    }

    const rect = this.#deps.geometryReader.getBoundingClientRect(this.wtTable.holder);

    const rtl = this.wtSettings.getSetting<boolean>('rtlMode');

    if (isPointInScrollbarBand(rect, bottom, inlineEnd, rtl, event.clientX, event.clientY)) {
      event.stopPropagation();
      event.preventDefault();
    }
  }

  /**
   * Whether an overlay scrollbar is currently on screen, and so whether the frozen overlays should be
   * leaving a clearance strip for it (#10370).
   *
   * @returns {ScrollbarBandsOpen}
   */
  isScrollbarVisible(): ScrollbarBandsOpen {
    // The clip and the band switch on the same flag, so the two can never disagree - either half-
    // switched state is visible (a seam down the strip, or a column header cut short). See
    // `ScrollbarVisibility`.
    const visible = this.#scrollbarVisibility.visible;

    return { bottom: visible.horizontal, inlineEnd: visible.vertical };
  }

  /**
   * Reports a scroll to the scrollbar-visibility tracker: scrolling is what puts an overlay scrollbar
   * on screen, alongside the pointer nearing it.
   */
  notifyScrolledForScrollbarVisibility(): void {
    // Nothing downstream can produce a band on a classic-scrollbar system, so a scroll there should not
    // flip state, schedule a timer per axis and run two no-op refresh passes. `getScrollbarWidth`
    // caches after its first call, so this costs a lookup on a path that fires on every scroll.
    if (this.#deps.geometryReader.getScrollbarWidth(this.#deps.rootDocument) !== 0) {
      return;
    }

    this.#scrollbarVisibility.notifyScrolled();
  }

  /**
   * Scrolls the vertical axis by a delta, on whatever owns that axis: the top overlay's scrolling
   * element — the holder (or a scrollable ancestor) when an element owns the axis, the window when
   * the page does. Reports whether the position moved, which is what the wheel listener uses to
   * decide whether it consumed the event.
   *
   * Driving the axis owner rather than the single `scrollableElement` matters in split mode, where
   * that element is the holder while the window owns the vertical axis: a wheel that moved the
   * holder's `scrollLeft` was canceled, and the window-owned vertical part went with it — the
   * columns moved, the page did not. Scrolling the window from here consumes both axes at once.
   *
   * @param {number} delta Relative value to scroll.
   * @returns {boolean}
   */
  scrollVertically(delta: number) {
    return this.#scrollAxisOwnerBy(this.topOverlay.mainTableScrollableElement, 'y', delta);
  }

  /**
   * Scrolls the vertical axis by the distance another scroll container (a frozen overlay's holder) was
   * scrolled, on whatever owns that axis. Unlike `scrollVertically`, the engine did not decide this
   * movement, so it is recorded with the attribution of the scroll it forwards: forwarded from a scroll
   * no input explains, it moves the rows as an unexplained scroll.
   *
   * @param {number} delta Relative value to scroll.
   * @param {boolean} originAttributed The verdict `ScrollAttribution#classifySourceScroll` gave the
   * forwarded scroll.
   * @returns {boolean}
   */
  forwardVerticalScroll(delta: number, originAttributed: boolean) {
    const moved = this.#moveAxisOwnerBy(this.topOverlay.mainTableScrollableElement, 'y', delta);

    if (moved) {
      this.scrollAttribution.noteForwardedWrite(this.topOverlay.getScrollPosition(), originAttributed);
    }

    return moved;
  }

  /**
   * Scrolls the horizontal axis by a delta, on whatever owns that axis (the inline-start overlay's
   * scrolling element). See `scrollVertically`.
   *
   * @param {number} delta Relative value to scroll.
   * @returns {boolean}
   */
  scrollHorizontally(delta: number) {
    return this.#scrollAxisOwnerBy(this.inlineStartOverlay.mainTableScrollableElement, 'x', delta);
  }

  /**
   * Moves one axis of its owner by a delta and reports whether the position changed.
   *
   * The element test is `isHTMLElement`, never `instanceof`: an owner from an iframe's realm fails
   * `instanceof HTMLElement` against this realm's constructor, and the old guard then reported "not
   * scrolled", so a wheel over a clone could not reach the columns at all. A window owner is scrolled
   * with `behavior: 'instant'` so the offset is readable on the next line whatever `scroll-behavior`
   * the page sets — a smooth scroll would read as unmoved, the event would not be consumed, and the
   * browser's own scroll would land on top of it.
   *
   * @param {HTMLElement | Window} owner The element (or window) that scrolls the axis.
   * @param {'x' | 'y'} axis The axis to move.
   * @param {number} delta Relative value to scroll.
   * @returns {boolean}
   */
  #scrollAxisOwnerBy(owner: HTMLElement | Window, axis: 'x' | 'y', delta: number): boolean {
    return this.#noteOwnScroll(axis, this.#moveAxisOwnerBy(owner, axis, delta));
  }

  /**
   * Moves one axis of its owner by a delta and reports whether the position changed. Records nothing:
   * the caller knows whose scroll it is.
   *
   * @param {HTMLElement | Window} owner The element (or window) that scrolls the axis.
   * @param {'x' | 'y'} axis The axis to move.
   * @param {number} delta Relative value to scroll.
   * @returns {boolean}
   */
  #moveAxisOwnerBy(owner: HTMLElement | Window, axis: 'x' | 'y', delta: number): boolean {
    if (isHTMLElement(owner)) {
      const property = axis === 'x' ? 'scrollLeft' : 'scrollTop';
      const previous = owner[property];

      owner[property] += delta;

      return previous !== owner[property];
    }

    const { rootWindow } = this.#deps;
    const read = () => (axis === 'x' ? rootWindow.scrollX : rootWindow.scrollY);
    const previous = read();

    rootWindow.scrollBy({
      left: axis === 'x' ? delta : 0,
      top: axis === 'y' ? delta : 0,
      behavior: 'instant',
    });

    return previous !== read();
  }

  /**
   * Records the vertical scroll position as one the engine or core wrote itself. Call it right after a
   * write that moved the grid, so the scroll that follows is not taken for the browser's own. A write
   * that moved a frozen overlay's holder in place of the rows (a cell of that overlay scrolled into
   * view) is recorded for that holder, and the scroll the engine forwards from it is the grid's own too.
   */
  noteOwnVerticalScroll() {
    this.scrollAttribution.noteEngineWrite(this.topOverlay.getScrollPosition());
    this.#nativeScrollInput.noteOwnCloneScrolls();
  }

  /**
   * Records a vertical scroll the engine made itself.
   *
   * @param {'x' | 'y'} axis The axis that was written.
   * @param {boolean} moved Whether the position changed.
   * @returns {boolean} The `moved` argument, unchanged.
   */
  #noteOwnScroll(axis: 'x' | 'y', moved: boolean): boolean {
    if (moved && axis === 'y') {
      this.noteOwnVerticalScroll();
    }

    return moved;
  }

  /**
   * Synchronize scroll position between master table and overlay table.
   *
   * @private
   */
  syncScrollPositions() {
    this.#scrollSync.syncScrollPositions();
  }

  /**
   * Whether each end clone root last got the freeze-line state class, so the DOM is written only when the
   * state changes (this runs after every draw).
   */
  #freezeLineShared = new Map<Overlay, boolean>();

  /**
   * Toggles `INLINE_END_FREEZE_LINE_SHARED_CLASS` on the three inline-end clone roots: set while the row
   * header draws the freeze line, cleared while the clones' own first-cell border does. The state depends
   * on the settings only, never on the scroll position, so it runs after every draw; a root is written
   * only on a change.
   */
  syncInlineEndFreezeLine() {
    const { inlineEndOverlay } = this;

    if (!inlineEndOverlay.needFullRender || !inlineEndOverlay.clone) {
      return;
    }

    const shared = inlineEndOverlay.isFreezeLineShared();

    [inlineEndOverlay, this.topInlineEndCornerOverlay, this.bottomInlineEndCornerOverlay].forEach((overlay) => {
      if (!overlay.needFullRender || !overlay.clone || this.#freezeLineShared.get(overlay) === shared) {
        return;
      }

      const root = overlay.clone.wtTable.holder.parentNode;

      if (isHTMLElement(root)) {
        root.classList.toggle(INLINE_END_FREEZE_LINE_SHARED_CLASS, shared);
        this.#freezeLineShared.set(overlay, shared);
      }
    });
  }

  /**
   * Returns the offset the engine last wrote to a clone holder (see `ScrollSync#getCloneScrollTarget`).
   *
   * @param {HTMLElement} holder A clone's `.wtHolder` element.
   * @returns {object}
   */
  getCloneScrollTarget(holder: HTMLElement) {
    return this.#scrollSync.getCloneScrollTarget(holder);
  }

  /**
   * Records what a clone holder holds after the browser clamped the engine's write (see
   * `ScrollSync#recordClampedCloneScrollTarget`).
   *
   * @param {HTMLElement} holder A clone's `.wtHolder` element.
   * @param {object} offset The offset the holder holds.
   */
  recordClampedCloneScrollTarget(holder: HTMLElement, offset: { top: number, left: number }) {
    this.#scrollSync.recordClampedCloneScrollTarget(holder, offset);
  }

  /**
   * Synchronize overlay scrollbars with the master scrollbar.
   */
  syncScrollWithMaster() {
    this.#scrollSync.syncScrollWithMaster();
  }

  /**
   * Update the main scrollable elements for all the overlays.
   */
  updateMainScrollableElements() {
    this.#scrollSync.updateMainScrollableElements();
  }

  /**
   *
   */
  destroy() {
    this.#postponedAdjustElementsSize.cancel();
    this.#resizeMonitor.destroy();
    this.#scrollbarVisibility.destroy();
    this.#scrollbarProxies.destroy();
    this.#stickyScroll.destroy();
    this.eventManager.destroy();
    // todo, probably all below `destroy` calls has no sense. To analyze
    this.topOverlay.destroy();

    if (this.bottomOverlay.clone) {
      this.bottomOverlay.destroy();
    }
    this.inlineStartOverlay.destroy();
    this.inlineEndOverlay.destroy();

    if (this.topInlineStartCornerOverlay) {
      this.topInlineStartCornerOverlay.destroy();
    }

    if (this.bottomInlineStartCornerOverlay && this.bottomInlineStartCornerOverlay.clone) {
      this.bottomInlineStartCornerOverlay.destroy();
    }

    this.topInlineEndCornerOverlay.destroy();
    this.bottomInlineEndCornerOverlay.destroy();

    this.destroyed = true;
  }

  /**
   * Tells whether the bottom clone is taller than the height the row calculators count for the frozen bottom
   * rows. Its first row draws its own top border, the freeze line, one pixel on top of the counted height, so
   * the clone covers the bottom border of a row that scrolling lined up with it. With border-box cells that
   * holds for every first row, whether it has a height of its own (`rowHeights`, `minRowHeights`, a resized
   * row, a recorded content height) or not: such a row is drawn one pixel above its height
   * (`firstRowTopBorderOutsideHeight()`). With content-box cells a first row with a height of its own holds
   * the border inside that height: the clone is as tall as counted, and a lined-up row ends at its top edge
   * with its own border in view.
   *
   * The answer is read once per draw and kept in the draw's snapshot, so every overlay decides on the same
   * one. It is read on the first ask and not with the snapshot, because the snapshot is taken before
   * `refresh()` and the clone's height is only current after the bottom overlay rendered. That overlay is
   * the first one `refresh()` renders, and it asks while it draws its own selections, so no overlay reads a
   * height from the previous draw (a `minRowHeights` or `fixedRowsBottom` change would otherwise be one
   * draw late).
   *
   * @returns {boolean}
   */
  bottomCloneCoversLinedUpRow(): boolean {
    const snapshot = this.selectionVisibleRange;

    if (snapshot === null) {
      return false;
    }

    if (snapshot.bottomCloneCoversLinedUpRow === null) {
      snapshot.bottomCloneCoversLinedUpRow = this.#isBottomCloneTallerThanCountedRows();
    }

    return snapshot.bottomCloneCoversLinedUpRow;
  }

  /**
   * Compares the bottom clone's drawn height with the summed heights of the frozen bottom rows.
   *
   * @returns {boolean}
   */
  #isBottomCloneTallerThanCountedRows(): boolean {
    const fixedRowsBottom = this.wtSettings.getSetting('fixedRowsBottom');
    const cloneTable = this.bottomOverlay?.clone?.wtTable.TABLE;

    if (fixedRowsBottom === 0 || !cloneTable) {
      return false;
    }

    const totalRows = this.wtSettings.getSetting('totalRows') ?? 0;
    const countedHeight = this.wot.wtViewport.sumRowHeights(totalRows - fixedRowsBottom, totalRows);

    // Half a pixel, not zero: below 100% zoom the two heights differ by a fraction of a pixel anyway.
    return this.#deps.geometryReader.outerHeight(cloneTable) - countedHeight > 0.5;
  }

  /**
   * @param {boolean} [fastDraw=false] When `true`, try to refresh only the positions of borders without rerendering
   *                                   the data. It will only work if Table.draw() does not force
   *                                   rendering anyway.
   */
  refresh(fastDraw = false) {
    // `isScrollDrivenDraw` guards both decisions below: the scroll-direction flags can still be set
    // during a `forceFullRender` (an `afterScroll` hook may trigger `hot.render()` before the flags are
    // reset), and a full render enters as `draw(false)` (so `isScrollDrivenDraw` is `false`), which must
    // fully re-render and size the overlays rather than treat this as a scroll.
    const isScrollTriggered = this.isScrollDrivenDraw &&
      (this.verticalScrolling || this.horizontalScrolling);
    // On a pure vertical scroll the bottom overlay (and its corners) render the same fixed rows, so a full
    // re-render is wasted work and forces an expensive style/layout/paint of the clone subtree on every
    // scroll frame. Reposition them (fast draw) instead. Any horizontal scroll changes the visible columns,
    // and a non-scroll redraw (data, settings, resize) is not scroll-driven, so those paths still trigger a
    // full re-render. The corners render the frozen columns only, which no scroll moves.
    const bottomCornersFastDraw = fastDraw ||
      (this.isScrollDrivenDraw && this.verticalScrolling && !this.horizontalScrolling);
    const columnsBand = this.#readMasterColumnsBand();
    const bottomFastDraw = bottomCornersFastDraw && this.#bottomColumnsBand !== null &&
      this.#bottomColumnsBand.start === columnsBand.start && this.#bottomColumnsBand.count === columnsBand.count;

    if (isScrollTriggered) {
      this.#postponedAdjustElementsSize();
    } else {
      this.adjustElementsSizeIfNeeded();
    }

    if (this.bottomOverlay.clone) {
      this.bottomOverlay.refresh(bottomFastDraw);
      this.#bottomColumnsBand = this.bottomOverlay.needFullRender ? columnsBand : null;
    }

    this.inlineStartOverlay.refresh(fastDraw);
    this.inlineEndOverlay.refresh(fastDraw);
    this.topOverlay.refresh(fastDraw);

    if (this.topInlineStartCornerOverlay) {
      this.topInlineStartCornerOverlay.refresh(fastDraw);
    }

    if (this.bottomInlineStartCornerOverlay && this.bottomInlineStartCornerOverlay.clone) {
      this.bottomInlineStartCornerOverlay.refresh(bottomCornersFastDraw);
    }

    // The end corners render the same fixed rows over the same fixed end columns, like their start twins.
    this.topInlineEndCornerOverlay.refresh(fastDraw);
    this.bottomInlineEndCornerOverlay.refresh(bottomCornersFastDraw);
  }

  /**
   * Reads the column band the master renders in the current draw: its first rendered column and how many
   * columns it renders.
   *
   * @returns {{ start: number, count: number }}
   */
  #readMasterColumnsBand(): { start: number, count: number } {
    return {
      start: this.wtTable.getFirstRenderedColumn(),
      count: this.wtTable.getRenderedColumnsCount(),
    };
  }

  /**
   * Re-applies the column-header heights to the master and every header-bearing overlay after the
   * Handsontable-side render-size probe has measured content-driven header heights. The probe runs
   * after the draw completes (once the DOM is final), so the overlays first render at the provided
   * height and are corrected here to match the master - a synchronous, hook-free reconcile that
   * replaces the old mid-draw `markOversizedColumnHeaders` measurement. The frozen-overlay sync runs
   * last so a wrapped header inside the frozen region still wins, and the sizes are flushed to the DOM.
   */
  refreshColumnHeaderHeights() {
    const headerBearingTables = [
      this.wot.wtTable,
      this.topOverlay.clone?.wtTable,
      this.inlineStartOverlay.clone?.wtTable,
      this.topInlineStartCornerOverlay?.clone?.wtTable,
      this.inlineEndOverlay.clone?.wtTable,
      this.topInlineEndCornerOverlay.clone?.wtTable,
    ];

    headerBearingTables.forEach((table) => {
      if (table) {
        adjustColumnHeaderHeights(table);
      }
    });
    syncOversizedColumnHeadersWithFrozenOverlays(this.wot.wtTable);
    // Through the gate, not straight to the writer. `TableView#afterRender` calls this on every draw
    // of any grid whose column header is taller than a row - which is most grids with headers - and
    // the writes above are idempotent, so on a steady grid there is nothing for a resize to do. Going
    // direct cost one full resize per draw on exactly the common case the gate exists to protect.
    this.adjustElementsSizeIfNeeded();
  }

  /**
   * Adjust overlays elements size and master table size.
   */
  adjustElementsSize() {
    const written = this.#spreaderSize.adjustElementsSize();

    // The scrollport may have just moved or changed size, so the rect the pointer is compared against
    // has to be re-read on next use. Dropping a field, no measurement.
    this.#scrollbarVisibility.notifyResized();
    this.#syncScrollbarTrackBands();
    // Captured here rather than in the gate, for two reasons. Several paths reach this writer directly
    // and bypass the gate entirely - `markOversizedRows`, the `skipRender` path of the draw cycle (the
    // one master draw that never reaches `refresh()`), the bottom clone's draw, and
    // `refreshColumnHeaderHeights` - so recording it in the gate would leave the stored value stale
    // after any of them and cost one redundant resize on the next draw. And capturing AFTER the write
    // records the state the DOM is now in, so a write that changes a term of its own signature does
    // not re-fire on the next draw. `written` is the size just applied; passing it keeps a resizing
    // draw at two column walks rather than three.
    //
    // The layout terms still come from the draw's snapshot, which the write does not invalidate. That
    // is deliberate: refreshing it here would force a measurement inside every resize, and the terms
    // it would correct are re-resolved by `beginDrawLayout` on the next draw anyway.
    this.#lastAppliedSignature = this.#currentLayoutSignature(written);

    // A resize can change the holder's scroll range outside a full draw (the postponed resize after a
    // scroll), and the proxies' spacers must follow it. Several paths resize in the middle of a draw,
    // before the clones have their final sizes, so there the proxies are placed once, in `afterDraw`.
    if (this.#drawing) {
      this.#scrollbarProxiesStale = true;
    } else {
      this.#scrollbarProxies.update();
    }
  }

  /**
   * Re-applies the clearance after the scrollbar appears or fades, and nothing else (#10370).
   *
   * Opening and closing the band is a paint change - a `clip-path` and an opacity - so it must not drag
   * a full `adjustElementsSize` behind it: that walks every column, resizes three overlays, and (being
   * an extra pass no other input triggers) changes what the render-offset specs count.
   */
  #refreshScrollbarClearance() {
    const open = this.isScrollbarVisible();

    // The bands have to come and go on this signal, not wait for the next draw - a scroll may not
    // trigger one, and the scrollbar is already on screen by then.
    this.#syncScrollbarTrackBands();

    this.#overlays.forEach((overlay) => {
      overlay.refreshScrollbarClearance(open);
    });
  }

  /**
   * Draws the band each overlay scrollbar is painted in, across the whole scrollport (#10370).
   *
   * Owned here rather than per overlay: the band has to span the master too, or the frozen part reads as
   * an opaque patch next to a transparent gap. Skipped entirely unless the grid is in the
   * overlay-scrollbar regime, so a classic-scrollbar grid pays nothing - not even the two reads.
   */
  #syncScrollbarTrackBands() {
    const { geometryReader, rootDocument } = this.#deps;
    const wtViewport = this.wot.wtViewport;
    const holder = this.wtTable.holder;
    // Only when the holder is the scroller. With page-level scrolling the scrollbar belongs to the
    // window, nowhere near this holder, so a band in here would carve a strip out of nothing.
    // Also off on a touch-only device: nothing there can grab a thumb, and the band would swallow the
    // press that becomes a tap - see `canGrabScrollbar`.
    const holderScrolls = this.scrollableElement === holder
      && canGrabScrollbar(this.#deps.rootWindow);
    const scrollbarWidth = geometryReader.getScrollbarWidth(rootDocument);
    // Only where an overlay is actually clipped out of the strip. The band exists to fill in for the
    // frozen content that stops short of the scrollbar; along an edge no overlay reaches, there is
    // nothing to fill in for, and drawing one paints a gray strip over live cells and swallows the
    // presses there - which is what a grid with no frozen rows or columns used to get.
    const covers = (edge: 'bottom' | 'inlineEnd') =>
      this.#overlays.some(overlay => overlay.coversScrollbarEdge(edge));
    const bottom = holderScrolls && covers('bottom')
      ? axisScrollbarClearance(
        geometryReader, holder, scrollbarWidth, wtViewport.hasHorizontalScroll(), 'horizontal'
      ) : 0;
    const inlineEnd = holderScrolls && covers('inlineEnd')
      ? axisScrollbarClearance(
        geometryReader, holder, scrollbarWidth, wtViewport.hasVerticalScroll(), 'vertical'
      ) : 0;

    const open = this.isScrollbarVisible();

    // Only an open band can swallow a press; a closed edge is ordinary grid again.
    this.#bandSizes = {
      bottom: open.bottom ? bottom : 0,
      inlineEnd: open.inlineEnd ? inlineEnd : 0,
    };

    if (bottom === 0 && inlineEnd === 0) {
      syncScrollbarTrackBands(
        holder,
        { bottom: 0, inlineEnd: 0, scrollportWidth: 0, scrollportHeight: 0 },
        { bottom: false, inlineEnd: false }
      );

      return;
    }

    syncScrollbarTrackBands(holder, {
      bottom,
      inlineEnd,
      scrollportWidth: geometryReader.clientWidth(holder),
      scrollportHeight: geometryReader.clientHeight(holder),
    }, open);
  }

  /**
   *
   */
  applyToDOM() {
    if (!this.wtTable.isVisible()) {
      return;
    }

    this.topOverlay.applyToDOM();

    if (this.bottomOverlay.clone) {
      this.bottomOverlay.applyToDOM();
    }

    this.inlineStartOverlay.applyToDOM();
    this.inlineEndOverlay.applyToDOM();
    this.#stickyScroll.syncOffsets();
  }

  /**
   * Finds the overlay clone that holds the provided element, by the given containment test.
   *
   * Shared by the two public lookups below so the overlay list stays in one place: adding an overlay
   * type to one list and forgetting the other would silently leave the two answering differently.
   *
   * It runs once per header cell of every draw, so it walks the list the overlays were stored in (no list
   * and no closure are built per call) and skips the overlays that are not rendered: an idle clone (for
   * example the three end clones of a grid without `fixedColumnsEnd`) holds none of the cells being drawn.
   * The clones never overlap, so the first one that holds the element is the answer.
   *
   * @param {HTMLElement} element An element to process.
   * @param {Function} isHeldBy Decides whether a clone's table holds the element.
   * @returns {WalkontableInstance|null}
   */
  #findParentOverlay(
    element: HTMLElement, isHeldBy: (wtTable: Table, el: HTMLElement) => boolean
  ): WalkontableInstance | null {
    if (!element) {
      return null;
    }

    const overlays = this.#overlays;

    for (let index = 0; index < overlays.length; index++) {
      const overlay = overlays[index];

      if (overlay.needFullRender && overlay.clone && isHeldBy(overlay.clone.wtTable, element)) { // todo demeter
        return overlay.clone;
      }
    }

    return null;
  }

  /**
   * Whether the sticky-scroll strategy currently owns the spreaders' position (a native scrollbar
   * drag is in progress). The overlays then leave the spreader transform alone.
   *
   * @returns {boolean}
   */
  isStickyScrollActive(): boolean {
    return this.#stickyScroll.isActive();
  }

  /**
   * Whether the sticky-scroll strategy currently owns the overlay clones' spreaders too. It does not
   * in window-scroll mode, and the clone transform writes must then keep running during a drag.
   *
   * @returns {boolean}
   */
  isStickyScrollOwningClones(): boolean {
    return this.#stickyScroll.ownsCloneSpreaders();
  }

  /**
   * Get the overlay whose rendered area contains the provided element.
   *
   * This matches against each clone's spreader rather than its `TABLE`, so it also resolves the
   * elements an overlay renders beside its table — the selection borders, which are appended to the
   * spreader. `getParentOverlay` misses those and reports them as the master's.
   *
   * @param {HTMLElement} element An element to process.
   * @returns {WalkontableInstance|null}
   */
  getParentOverlayByRenderedArea(element: HTMLElement): WalkontableInstance | null {
    return this.#findParentOverlay(element, spreaderHolds);
  }

  /**
   * Get the parent overlay of the provided element.
   *
   * @param {HTMLElement} element An element to process.
   * @returns {WalkontableInstance|null}
   */
  getParentOverlay(element: HTMLElement): WalkontableInstance | null {
    return this.#findParentOverlay(element, tableHolds);
  }

  /**
   * Synchronize the class names between the main overlay table and the tables on the other overlays.
   *
   */
  syncOverlayTableClassNames() {
    const masterTable = this.wtTable.TABLE;
    const overlays = [
      this.topOverlay,
      this.inlineStartOverlay,
      this.inlineEndOverlay,
      this.bottomOverlay,
      this.topInlineStartCornerOverlay,
      this.bottomInlineStartCornerOverlay,
      this.topInlineEndCornerOverlay,
      this.bottomInlineEndCornerOverlay,
    ];

    arrayEach(overlays, (elem) => {
      if (!elem) {
        return;
      }

      if (elem.clone) {
        elem.clone.wtTable.TABLE.className = masterTable.className; // todo demeter
      }
    });
  }

  /**
   * Everything that decides the hider size and the overlay root geometry, as one comparable
   * string. Compared against the signature captured by the last {@link Overlays#adjustElementsSize}
   * so the resize runs only when its result would actually differ.
   *
   * The first two terms are the numbers the write itself uses (`SpreaderSize#getProposedHiderSize`),
   * so the gate can never disagree with the writer. The rest are NOT there for the overlay roots -
   * those re-size themselves on every master draw, because `placeFixedOverlays` calls each region's
   * `resetFixedPosition()` outside the render gate and each of those ends in its own
   * `adjustElementsSize()`. They are there for the other two things this writer does, which nothing
   * else repeats: `ScrollbarVisibility#notifyResized()` and `Overlays#syncScrollbarTrackBands()`.
   * Both are decided by the scrollport box, the scrollbar state, which clones render at all, and how
   * deep the frozen regions reach - exactly the terms below. Drop them and the scrollbar bands stop
   * following a container resize.
   *
   * Cost: no forced layout read at all, against the two the old gate did on every draw (the
   * spreader's `clientWidth` and `clientHeight` — `LiveGeometryReader` caches nothing). `getLayout()`
   * returns the snapshot `Viewport#beginDrawLayout` already resolved for this draw,
   * `getRowHeaderWidth()` is memoized on the viewport, and every row sum is O(1) off the prefix-sum
   * cache. The one non-constant part is the column walk inside `getProposedHiderSize()`, and that is
   * what the write itself does — matching the write is the point, because a gate built on a cheaper
   * approximation drifts from the writer and every drift is a missed or wasted resize. The walk must
   * also stay live: `stretchH` derives from the workspace width, which derives from the column sum,
   * so caching that sum freezes the cycle (see the Performance section of `walkontable/AGENTS.md`).
   *
   * @param {{ width: number, height: number }} [hider] The hider size, when the caller has just
   *                                                     computed it. Saves one column walk.
   * @returns {string}
   */
  #currentLayoutSignature(hider = this.#spreaderSize.getProposedHiderSize()): string {
    const wtViewport = this.wot.wtViewport;
    const layout = wtViewport.getLayout();
    const { wtSettings } = this.#deps;
    const fixedRowsTop = wtSettings.getSetting<number>('fixedRowsTop');
    const fixedRowsBottom = wtSettings.getSetting<number>('fixedRowsBottom');
    const fixedColumnsStart = wtSettings.getSetting<number>('fixedColumnsStart');
    const fixedColumnsEnd = wtSettings.getSetting<number>('fixedColumnsEnd');
    const totalRows = wtSettings.getSetting<number>('totalRows');
    const totalColumns = wtSettings.getSetting<number>('totalColumns');

    return [
      // What the write would produce.
      hider.width,
      hider.height,
      // The box the overlays are sized against, and the scrollbars that box implies.
      layout.workspaceWidth,
      layout.workspaceHeight,
      layout.hasVerticalScroll,
      layout.hasHorizontalScroll,
      layout.scrollbarWidth,
      layout.scrollbarHeight,
      layout.rowHeaderWidth,
      layout.columnHeaderHeight,
      layout.scrollMode,
      layout.isRtl,
      // Which clones render. Read from the settings rather than each overlay's `needFullRender`,
      // which `updateStateOfRendering('before')` has already half-advanced by the time a draw
      // reaches here.
      wtSettings.getSetting('shouldRenderTopOverlay'),
      wtSettings.getSetting('shouldRenderInlineStartOverlay'),
      wtSettings.getSetting('shouldRenderBottomOverlay'),
      wtSettings.getSetting('shouldRenderInlineEndOverlay'),
      // How deep the frozen regions reach. A move can change these while both totals stay equal,
      // because a sum does not care about order.
      fixedRowsTop,
      fixedRowsBottom,
      fixedColumnsStart,
      fixedColumnsEnd,
      this.topOverlay.sumCellSizes(0, fixedRowsTop),
      this.bottomOverlay.sumCellSizes(totalRows - fixedRowsBottom, totalRows),
      this.inlineStartOverlay.sumCellSizes(0, fixedColumnsStart),
      this.inlineEndOverlay.sumCellSizes(totalColumns - fixedColumnsEnd, totalColumns),
    ].join('|');
  }

  /**
   * Resize the overlay elements, but only when the geometry the engine would write differs from the
   * geometry it last wrote.
   *
   * This is the engine's own gate and the engine calls it for itself on every draw — nothing outside
   * Walkontable needs to. It is public only so `TableView#adjustElementsSize()`, which is reachable
   * as `hot.view.adjustElementsSize()` and cannot be removed, has something safe to forward to: an
   * integrator who moved the grid gets a resize if the geometry really moved, and pays nothing if it
   * did not.
   */
  adjustElementsSizeIfNeeded() {
    if (this.destroyed) {
      return;
    }

    if (this.#currentLayoutSignature() !== this.#lastAppliedSignature) {
      this.adjustElementsSize();
    }
  }
}

export default Overlays;
