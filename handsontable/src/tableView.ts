import type { HotInstance } from './core/types';
import type { CancelReason, DragSession } from './dragController/types';
import type { IndexMapper } from './translations';
import type { WalkontableInstance } from './3rdparty/walkontable/src/types';
import type { RowsCalculationType, ColumnsCalculationType } from './3rdparty/walkontable/src/calculator/viewportBase';
import type { RowHeightMode } from './3rdparty/walkontable/src/axisSizing/axisSizeSource';
import {
  addClass,
  removeClass,
  clearTextSelection,
  closest,
  isChildOf,
  empty,
  eventTargetEl,
  fastInnerHTML,
  fastInnerText,
  getScrollbarWidth,
  hasClass,
  getDeepActiveElement,
  getShadowHostChain,
  isHTMLElement,
  isInput,
  isOutsideInput,
  isShadowRoot,
  isVisible,
  removeAttribute,
  setAttribute,
  getParentWindow,
} from './helpers/dom/element';
import EventManager from './eventManager';
import { CellPainter } from './core/incrementalRender/cellPainter';
import { isAutoRowSizeOn } from './core/rowHeightSetting';
import { RenderSizeProbe } from './renderSizeProbe';
import GhostTable from './utils/ghostTable';
import { getRenderedRowHeight } from './core/viewportScroll/scrollStrategies/singleScroll';
import {
  isImmediatePropagationStopped,
  isRightClick,
  isLeftClick,
  isMiddleClick,
} from './helpers/dom/event';
import { getMouseEventTouchOrigin, TOUCH_SYNTHESIZED_MOUSE_WINDOW } from './helpers/dom/inputOrigin';
import Walkontable from './3rdparty/walkontable/src';
import { clampFixedColumnsEnd } from './3rdparty/walkontable/src/settings/fixedColumnsEnd';
import { measureWorkspaceHeight, measureWorkspaceWidth } from './3rdparty/walkontable/src/viewport/workspaceSize';
import { MIN_SCROLLABLE_SIZE, fitsFrozenBand, resolveFittingFrozenCounts } from './utils/frozenAreaFit';
import { handleMouseEvent } from './selection/mouseEventHandler';
import { isRootInstance } from './utils/rootInstance';
import { getSanitizer } from './utils/sanitizer';
import { resolveWithInstance } from './utils/staticRegister';
import {
  A11Y_COLCOUNT,
  A11Y_DESCRIBED_BY,
  A11Y_LABEL,
  A11Y_LABELED_BY,
  A11Y_MULTISELECTABLE,
  A11Y_PRESENTATION,
  A11Y_ROWCOUNT,
  A11Y_TREEGRID
} from './helpers/a11y';
import { parsePixelSize } from './utils/pixelSize';
import { describeValue } from './utils/describeValue';
import { isPageTextSelectionKept } from './utils/pageTextSelection';
import { warnOnce } from './helpers/console';
import { getSideSlotsWidth } from './core/rootSize';

/**
 * Class mirrored onto the root wrapper while the window scrolls the grid's columns, a side slot is
 * filled, and the table is wider than the space the side panels leave. The stylesheet then sizes the
 * grid track to the table, so the table never paints over an `end` panel and the panel follows the
 * table's last column instead. A table that fits keeps the flexible track, so `stretchH` still fills
 * the space between the panels and follows the container when it resizes.
 */
const GRID_WIDTH_FOLLOWS_CONTENT_CLASS_NAME = 'ht-grid-width-follows-content';

/**
 * The grid options that name and describe the grid, each with the helper that builds its ARIA
 * attribute on the root element.
 */
const ROOT_ACCESSIBLE_NAME_OPTIONS: ReadonlyArray<[
  'ariaLabel' | 'ariaLabelledby' | 'ariaDescribedby',
  (value: string) => [string, string],
]> = [
  ['ariaLabel', A11Y_LABEL],
  ['ariaLabelledby', A11Y_LABELED_BY],
  ['ariaDescribedby', A11Y_DESCRIBED_BY],
];

/**
 * The most redraws `TableView#onCellContentSettled` requests for one row inside one window.
 */
const CONTENT_SETTLED_MAX_REDRAWS = 5;

/**
 * The window, in milliseconds, that `CONTENT_SETTLED_MAX_REDRAWS` is counted over.
 */
const CONTENT_SETTLED_WINDOW_MS = 5000;

/**
 * The frozen counts the grid draws, as visual counts (hidden tracks included).
 */
interface EffectiveFixedCounts {
  start: number;
  end: number;
  top: number;
  bottom: number;
}

/**
 * Checks whether two sets of effective frozen counts describe the same drawn area.
 *
 * @param {EffectiveFixedCounts | null} a The first counts.
 * @param {EffectiveFixedCounts | null} b The second counts.
 * @returns {boolean}
 */
function isSameEffectiveFixed(a: EffectiveFixedCounts | null, b: EffectiveFixedCounts | null): boolean {
  return a?.start === b?.start && a?.end === b?.end && a?.top === b?.top && a?.bottom === b?.bottom;
}

/**
 * Checks whether a size setting (`rowHeights`, `minRowHeights`, or `colWidths`) guarantees a uniform
 * size for every item. Only a plain number (or unset) is uniform; an array or function defines
 * per-item sizes, and a string is treated conservatively as non-uniform.
 *
 * @param {unknown} value The size setting value.
 * @returns {boolean}
 */
function isUniformSizeSetting(value: unknown): boolean {
  return value === undefined || value === null || typeof value === 'number';
}

/**
 * Resolves one entry of a header size setting into a number of pixels.
 *
 * Warns once per grid instance when the value cannot be read as a pixel size, then returns `null` so
 * the caller falls back to its own default rather than rendering a broken size.
 *
 * @param {*} value The configured value.
 * @param {object} scope The object the one-time warning is bound to.
 * @param {string} optionName The option's name, used in the warning message.
 * @returns {number|null}
 */
function resolveHeaderSizeEntry(value: unknown, scope: object, optionName: string): number | null {
  if (value === null || value === undefined) {
    return null;
  }

  const size = parsePixelSize(value);

  if (size === null) {
    const described = describeValue(value);

    warnOnce(
      // The value is part of the key, not just the message. Keyed on the option name alone, a later
      // `updateSettings` with a different bad value would print nothing and the console would only
      // ever name the first one.
      scope,
      `invalid-header-size-${optionName}-${described}`,
      `Handsontable: the \`${optionName}\` option expects a number of pixels, such as \`100\`, ` +
      `\`'100'\`, or \`'100px'\`. The value ${described} cannot be read as a pixel size, ` +
      'so it is ignored and the default size is used instead. A negative number is kept as it is, ' +
      'but a negative string is rejected the same way this value was.'
    );

    return null;
  }

  return size;
}

/**
 * Checks whether a header size entry is already a number, or is empty and therefore stands for
 * "use the default size for this level".
 *
 * @param {*} entry The array entry to check.
 * @returns {boolean}
 */
function isResolvedHeaderSizeEntry(entry: unknown): entry is number | null | undefined {
  return typeof entry === 'number' || entry === null || entry === undefined;
}

/**
 * Resolves the `rowHeaderWidth` and `columnHeaderHeight` settings into the numbers the rendering
 * engine needs.
 *
 * Both options are documented as pixel numbers, and the sizing code downstream requires real
 * numbers: the row header width guard replaces a non-number with the default column width, and the
 * column header height merge skips anything that is not a number. Resolving the value here – the one
 * place each option crosses from the grid settings into Walkontable – satisfies that requirement
 * without adding a branch to the per-cell sizing code that runs on every draw.
 *
 * The `'100'` and `'100px'` string forms are accepted alongside a plain number, so a value arriving
 * from an attribute, a JSON config, or a framework template still resolves.
 *
 * A value that is already a number, or an array already made of numbers, is returned by reference,
 * so the common path allocates nothing. An array holding a string is re-resolved on every read, and
 * the setting is read a few times per draw. That is left as it is on purpose: a cache keyed on the
 * array's identity would answer stale after an in-place edit of the caller's own array, which costs
 * more than the handful of regex matches it would save on a configuration almost nobody writes.
 *
 * @param {*} value The configured setting value.
 * @param {object} scope The object the one-time warning is bound to.
 * @param {string} optionName The option's name, used in the warning message.
 * @returns {number|Array|undefined}
 */
function resolveHeaderSizeSetting(
  value: unknown,
  scope: object,
  optionName: string
): number | Array<number | null | undefined> | undefined {
  if (value === undefined || typeof value === 'number') {
    return value;
  }

  if (Array.isArray(value)) {
    const entries: unknown[] = value;

    // Returning the same array keeps the already-numeric case allocation-free on every draw.
    if (entries.every(isResolvedHeaderSizeEntry)) {
      return entries;
    }

    return entries.map(entry => resolveHeaderSizeEntry(entry, scope, optionName));
  }

  return resolveHeaderSizeEntry(value, scope, optionName) ?? undefined;
}

/**
 * Whether the winning `modifyColumnHeaderHeight` number is AutoRowSize's ghost height.
 *
 * That measurement omits the bottom gridline. Any other listener returns the border box the
 * header row is given. The hook chain keeps only the winning return, so the ghost is recognized
 * by equality with the enabled plugin's measured height.
 *
 * @param {Handsontable} hot The instance whose AutoRowSize plugin measured the header.
 * @param {*} hookHeight The winning `modifyColumnHeaderHeight` return.
 * @returns {boolean}
 */
function hookHeightOmitsBottomBorder(hot: HotInstance, hookHeight: unknown): boolean {
  if (typeof hookHeight !== 'number') {
    return false;
  }

  const autoRowSize = hot.getPlugin('autoRowSize');

  return autoRowSize?.enabled === true && hookHeight === autoRowSize.getColumnHeaderHeight();
}

/**
 * @class TableView
 * @private
 */
class TableView {
  /**
   * Instance of {@link Handsontable}.
   *
   * @private
   * @type {Handsontable}
   */
  declare hot: HotInstance;
  /**
   * Instance of {@link EventManager}.
   *
   * @private
   * @type {EventManager}
   */
  eventManager;
  /**
   * Current Handsontable's GridSettings object.
   *
   * @private
   * @type {GridSettings}
   */
  settings;
  /**
   * Main <THEAD> element.
   *
   * @private
   * @type {HTMLTableSectionElement}
   */
  declare THEAD: HTMLTableSectionElement;
  /**
   * Main <TBODY> element.
   *
   * @private
   * @type {HTMLTableSectionElement}
   */
  declare TBODY: HTMLTableSectionElement;
  /**
   * Main Walkontable instance.
   *
   * @private
   * @type {Walkontable}
   */
  declare _wt: WalkontableInstance;
  /**
   * Main Walkontable instance.
   *
   * @type {Walkontable}
   */
  declare activeWt: WalkontableInstance;
  /**
   * The total number of the column header renderers applied to the table through the
   * `afterGetColumnHeaderRenderers` hook.
   *
   * @type {number}
   */
  #columnHeadersCount = 0;
  /**
   * The total number of the row header renderers applied to the table through the
   * `afterGetRowHeaderRenderers` hook.
   *
   * @type {number}
   */
  #rowHeadersCount = 0;
  /**
   * The measurement-only probe of the rendered grid. Runs after each full master draw to record
   * content-driven row and column-header heights. It does not yet feed those values back into
   * rendering (see {@link RenderSizeProbe}).
   *
   * @type {RenderSizeProbe}
   */
  renderSizeProbe = new RenderSizeProbe();
  /**
   * Whether the sizes measured from theme values cached against unresolved styles still have to be
   * dropped. Set by the first render that finds the styles resolvable again, and kept until a render
   * has actually reached the cells and re-measured them (see `#discardSizesMeasuredWithoutStyles`).
   *
   * @type {boolean}
   */
  #sizesMeasuredWithoutStylesPending = false;
  /**
   * Whether the last `_wt.draw()` of `render()` reached the cells. The engine reports it through `onDraw`, which a draw
   * that a `beforeViewRender` listener cancelled (`skipRender`) never fires.
   *
   * @type {boolean}
   */
  #drawRenderedCells = false;
  /**
   * The content-header probe is not a displayed column. `appendColHeader` must not emit
   * `afterGetColHeader` for those cells, or a listener sees an extra pass on the first render.
   *
   * @type {boolean}
   */
  #measuringContentColumnHeader = false;

  /**
   * Answers whether a header's label holds text a user typed (an `EditableHeaders` rename), which must be
   * written as text and never parsed as HTML. `null` while no plugin registered one.
   */
  #plainTextHeaderResolver: ((axis: 'column' | 'row', visualIndex: number) => boolean) | null = null;
  /**
   * Answers which visual column the header over a visual column starts in, on one header level (a NestedHeaders
   * group). `null` while no plugin registered one.
   */
  #columnHeaderStartResolver: ((headerLevel: number, visualColumn: number) => number) | null = null;
  /**
   * Whether a check of the frozen counts is queued after a column width change that did not render.
   *
   * @type {boolean}
   */
  #fixedCountsRecheckQueued = false;

  /**
   * Counts how many times the column widths were invalidated. Every producer of column widths (the
   * `manualColumnResize`, `autoColumnSize` and `stretchColumns` plugins, an index mapper change) drops the
   * widths cache when a width changes, so a plugin that keeps something derived from the widths can compare
   * this number between renders to know when to refresh it.
   *
   * @type {number}
   */
  #columnWidthEpoch = 0;
  /**
   * Defines if the text should be selected during mousemove.
   *
   * @type {boolean}
   */
  #selectionMouseDown = false;
  /**
   * Name of the overlay the current mouse drag started in, or `null` when no drag is in progress.
   * Used to keep a text selection from spreading past the overlay it began in.
   *
   * @type {string|null}
   */
  #textSelectionOverlay: string | null = null;
  /**
   * @type {boolean}
   */
  #mouseDown: boolean = false;
  /**
   * The drag controller session of the press that started a range selection on a cell or a header, or
   * `null` when none runs. The controller owns its cancel; the `TableView` listeners feed its moves and
   * its release.
   *
   * @type {DragSession|null}
   */
  #rangeDrag: DragSession | null = null;
  /**
   * `true` after the range selection drag was cancelled (Escape, the window losing the focus, a data load)
   * while the button can still be down. The pointer moves outside the table then no longer grow the range.
   * The next cell press clears it.
   *
   * @type {boolean}
   */
  #rangeDragCancelled = false;
  /**
   * Tracks whether the document-level mousedown handler already classified the current click
   * cycle as an outside click and consulted the `outsideClickDeselects` setting. The mouseup
   * handler skips its own deselect pass then, so the setting's callback fires once per click.
   *
   * @type {boolean}
   */
  #outsideClickHandled: boolean = false;
  /**
   * Main <TABLE> element.
   *
   * @type {HTMLTableElement}
   */
  #table: HTMLTableElement = null as unknown as HTMLTableElement;
  /**
   * Cached width of the rootElement.
   *
   * @type {number}
   */
  #lastWidth = 0;
  /**
   * Cached height of the rootElement.
   *
   * @type {number}
   */
  #lastHeight = 0;
  /**
   * The animation frame of the redraw requested by `#onCellContentSettled`, or `null` when none is queued.
   */
  #contentSettledFrame: number | null = null;
  /**
   * The redraws `#onCellContentSettled` requested per physical row inside the current time window.
   */
  #contentSettledRedraws = new Map<number, { since: number, count: number }>();

  /**
   * The layout-slot height reserved inside the vertical axis owner, memoized for one render (see
   * `#getReservedSlotHeight`).
   */
  #reservedSlotHeight: { owner: HTMLElement, height: number } | null = null;

  /**
   * The frozen counts the grid draws while `limitFixedToViewport` is on, as visual counts (hidden tracks included).
   * `null` when the option is off, so every reader falls back to the configured counts. It is refreshed on each
   * full render, before the draw, and kept through scroll-only draws. It is not a `#` field on purpose: the unit tests
   * of the count accessors run them on `Object.create(TableView.prototype)`, which has no private fields.
   */
  _effectiveFixed: EffectiveFixedCounts | null = null;

  /**
   * The rendered height of the frozen rows by physical index, as the last draw measured them. The engine does not
   * know the height of a content-tall frozen row, so the next measurement starts from these instead of the default.
   */
  #drawnRowHeights = new Map<number, number>();
  /**
   * The last mouse position of the mousedown event.
   *
   * @type {{ x: number, y: number } | null}
   */
  #mouseDownLastPos: {row: number, col: number} | null = null;
  /**
   * Flag indicating that a touch interaction just ended. Set to `true` on
   * `touchend` and reset asynchronously via `_registerTimeout` after
   * `TOUCH_SYNTHESIZED_MOUSE_WINDOW`, shared with Walkontable's mouse listeners so both layers
   * use the same fallback window. Used together with `sourceCapabilities.firesTouchEvents`
   * (Chrome/Blink) to detect synthetic mouse events that Android fires after touch interactions.
   * These synthetic events can falsely trigger the outside-click handler, closing editors or
   * popups that just opened via double-tap.
   *
   * @type {boolean}
   */
  #recentTouchEnd = false;
  /**
   * Timeout ID for the `#recentTouchEnd` flag reset. Stored so it can be
   * cleared on rapid successive touches, preventing an earlier timeout
   * from prematurely resetting the flag while a later touch's synthetic
   * mouse events haven't arrived yet.
   *
   * @type {number|null}
   */
  #recentTouchEndTimeout: ReturnType<typeof setTimeout> | null = null;
  /**
   * Paints cells for the rendering engine and decides which of them need painting.
   *
   * @type {CellPainter}
   */
  #cellPainter: CellPainter;
  /**
   * The names of the ARIA attributes the grid wrote on the root element from the `ariaLabel`,
   * `ariaLabelledby`, and `ariaDescribedby` options. The grid removes only these, so an attribute
   * that other code wrote on the root element stays.
   *
   * @type {Set<string>}
   */
  #rootAccessibleNameAttributes = new Set<string>();

  /**
   * @param {Hanstontable} hotInstance Instance of {@link Handsontable}.
   */
  constructor(hotInstance: HotInstance) {
    this.hot = hotInstance;
    this.eventManager = new EventManager(this.hot);
    this.settings = this.hot.getSettings();
    this.#cellPainter = new CellPainter(
      this.hot,
      this.hot.renderChangeTracker,
      (renderedRow, renderedColumn) => this.translateFromRenderableToVisualIndex(renderedRow, renderedColumn),
    );

    this.createElements();
    this.registerEvents();
    this.initializeWalkontable();
  }

  /**
   * Renders WalkontableUI.
   */
  render() {
    if (!this.hot.isRenderSuspended()) {
      const isFullRender = this.hot.forceFullRender;

      this.hot.runHooks('beforeRender', isFullRender);

      this.#discardSizesMeasuredWithoutStyles();
      this.#reservedSlotHeight = null;
      // Before the frozen counts are measured: they sum row heights, and those depend on the mode.
      this.syncRowHeightMode();
      this.syncExternalRowCalculator();
      this.#refreshEffectiveFixed(isFullRender);

      this.#drawRenderedCells = false;

      if (isFullRender) {
        this.#dropRaisedColumnHeaderHeights();
      }

      this.#measureContentColumnHeader();
      this._wt.draw(!isFullRender);
      this.#redrawOnceWhenEffectiveFixedMoved(isFullRender);
      this.#updateScrollbarClassNames();

      this.hot.runHooks('afterRender', isFullRender);
      this.hot.forceFullRender = false;
    }
  }

  /**
   * Drops the column-header heights the render-size probe measured on the previous draw when one of them
   * is taller than the default, so a full draw measures the headers it is about to paint. A full draw can
   * change the header content (`colHeaders`, `nestedHeaders`, a sheet switch), and the stored height feeds
   * the `columnHeaderHeight` funnel, which writes it on the header cells, where the probe then measured it
   * back: a header row that once held multi-line labels stayed tall after they went back to one line. With
   * the heights gone, the ghost-table pre-measure (`#measureContentColumnHeader`) takes the new content
   * before the draw, and the probe measures the drawn headers after it. Grids whose headers are all at the
   * default height keep their stored heights and pay nothing.
   */
  #dropRaisedColumnHeaderHeights(): void {
    if (this.#hasRaisedColumnHeader()) {
      this.renderSizeProbe.columnHeaderHeights.clear();
    }
  }

  /**
   * Tells whether the render-size probe measured a column header taller than one line. The probe reads a
   * header as a border-box height, so a one-line header measures the default row height PLUS its own
   * bottom gridline, and comparing against the default row height alone read every one-line header as
   * raised: each full render then dropped and re-measured the heights and re-synced the overlays.
   *
   * @returns {boolean}
   */
  #hasRaisedColumnHeader(): boolean {
    const defaultRowHeight = this.hot.stylesHandler.getDefaultRowHeight() ?? 0;
    const borderBottomWidth = Number.parseFloat(String(this.hot.stylesHandler.getStyleForTD('border-bottom-width')));

    return this.renderSizeProbe.hasColumnHeaderTallerThan(
      defaultRowHeight + (Number.isFinite(borderBottomWidth) ? borderBottomWidth : 0)
    );
  }

  /**
   * Measures a content-sized column header before the head rows exist.
   *
   * The first layout read happens while the head section is empty, so a header taller than the
   * default row is still unknown and the visible rows are chosen without it. AutoRowSize and an
   * explicit `columnHeaderHeight` already supply that number, through the same callback the engine
   * reads. Otherwise the ghost table renders the columns this draw will paint, and the probe keeps
   * the border-box height, gridline included. The shared ghost stylesheet still drops that
   * border, so the probe puts it back on its own cells.
   */
  #measureContentColumnHeader(): void {
    if (this.renderSizeProbe.columnHeaderHeights.size > 0 || !this.hot.hasColHeaders()) {
      return;
    }

    const provided: unknown = this._wt.wtSettings.getSetting<unknown>('columnHeaderHeight');

    if (typeof provided === 'number' || (Array.isArray(provided) && provided.length > 0)) {
      return;
    }

    const columns = this.#columnsRenderedOnFirstDraw();

    if (columns.length === 0) {
      return;
    }

    const strings: { col: number, value: string }[] = [];

    for (let index = 0; index < columns.length; index++) {
      strings.push({ col: columns[index], value: '' });
    }

    const ghostTable = new GhostTable(this.hot);

    this.#measuringContentColumnHeader = true;

    try {
      ghostTable.addColumnHeadersRow(new Map([[0, { strings }]]));

      if (!ghostTable.rows.length) {
        return;
      }

      ghostTable.injectTable();
      const table = ghostTable.rows[0].table as HTMLTableElement;
      const cells = table.tHead?.rows[0]?.cells;
      const readBorder = this.hot.stylesHandler.getStyleForTD('border-bottom-width');
      const borderBottomWidth = typeof readBorder === 'number' ? `${readBorder}px` : (readBorder || '1px');
      let measured = 0;

      if (cells) {
        const measurable: HTMLTableCellElement[] = [];

        for (let index = 0; index < cells.length; index++) {
          const cell = cells[index];

          if (cell.rowSpan <= 1) {
            cell.style.borderBottomWidth = borderBottomWidth;
            measurable.push(cell);
          }
        }

        for (let index = 0; index < measurable.length; index++) {
          if (measurable[index].offsetHeight > measured) {
            measured = measurable[index].offsetHeight;
          }
        }
      }

      if (measured > 0) {
        this.renderSizeProbe.columnHeaderHeights.set(0, measured);
      }
    } finally {
      this.#measuringContentColumnHeader = false;
      ghostTable.clean();
    }
  }

  /**
   * Visual columns the first draw will paint: the rendered scroll band, plus the frozen columns
   * the calculator leaves out of that band.
   *
   * The propose-only calculator still reads the header height, and that caches the pre-probe
   * value. The memos are cleared before this returns.
   *
   * @returns {number[]}
   */
  #columnsRenderedOnFirstDraw(): number[] {
    const viewport = this._wt.wtViewport;

    viewport.columnWidthCache.ensureBuilt();

    const rendered = viewport
      .createColumnsCalculator(['rendered'], 'render', { proposeOnly: true })
      .getResultsFor('rendered');

    viewport.columnHeaderHeight = NaN;
    viewport.columnHeaderHeightFraction = NaN;
    viewport.invalidateLayout();

    const total = this.countRenderableColumns();
    const fixedStart = this._wt.wtSettings.getSetting<number>('fixedColumnsStart') || 0;
    const fixedEnd = this._wt.wtSettings.getSetting<number>('fixedColumnsEnd') || 0;
    const renderable = new Set<number>();
    const addRange = (from: number, to: number) => {
      for (let column = from; column <= to; column++) {
        renderable.add(column);
      }
    };

    if (fixedStart > 0) {
      addRange(0, Math.min(fixedStart, total) - 1);
    }

    const start = rendered?.startColumn ?? null;
    const end = rendered?.endColumn ?? null;

    if (start !== null && end !== null && end >= start) {
      addRange(Math.max(0, start), Math.min(total - 1, end));
    }

    if (fixedEnd > 0) {
      addRange(Math.max(total - fixedEnd, 0), total - 1);
    }

    const visual: number[] = [];

    renderable.forEach((column) => {
      const visualIndex = this.hot.columnIndexMapper.getVisualFromRenderableIndex(column);

      if (visualIndex !== null && visualIndex !== undefined) {
        visual.push(visualIndex);
      }
    });

    return visual;
  }

  /**
   * Adjust overlays elements size and master table size.
   *
   * Legacy. Nothing in the codebase needs to call this any more: Walkontable compares the geometry
   * it is about to write against the geometry it last wrote, and resizes itself on the draw where
   * those differ (`Overlays#currentLayoutSignature`).
   *
   * Kept because it is reachable as `hot.view.adjustElementsSize()`, and still useful to an
   * integrator who moved or resized the grid outside anything the engine observes and wants the new
   * sizes in the same tick, before the next draw. Its contract has changed: it used to schedule a
   * resize for the next render, and it now resizes straight away — but only if the geometry really
   * differs, so calling it on a steady grid costs nothing. `flush` skips that check and resizes
   * unconditionally.
   *
   * @param {boolean} [flush=false] If `true`, resize unconditionally instead of only when the
   *                                geometry changed.
   */
  adjustElementsSize(flush = false) {
    if (flush) {
      this._wt.wtOverlays.adjustElementsSize();
    } else {
      this._wt.wtOverlays.adjustElementsSizeIfNeeded();
    }
  }

  /**
   * Runs a callback that changes row heights, and scrolls by what the rows above the first one in view gained or
   * lost, so that row stays where it is. Call it right before a draw: the cells drawn now have the old heights.
   *
   * The first row in view is asked for the current scroll position, not read from the last draw: a scroll made in
   * this task is drawn only once the browser reports it.
   *
   * The heights are summed from the first row that scrolls, because the frozen top rows push the rows below them
   * without changing the scroll position. The scroll range is resized before the scroll, or the browser would stop
   * it at the old range.
   *
   * @param {Function} changeRowHeights The callback.
   */
  keepFirstVisibleRowInPlace(changeRowHeights: () => void): void {
    const { wtOverlays: { topOverlay }, wtViewport } = this._wt;
    const firstScrolledRow = this._wt.wtSettings.getSetting<number>('fixedRowsTop');

    // The calculator reads the row offsets as they are, and answers the first row when a change since the last draw
    // dropped them.
    wtViewport.rowHeightCache.ensureBuilt();

    const firstVisibleRow = wtViewport.createRowsCalculator(['partiallyVisible'], 'visible', { proposeOnly: true })
      .getResultsFor('partiallyVisible')?.startRow ?? -1;
    const getHeightAbove = () => (firstVisibleRow > firstScrolledRow ?
      topOverlay.sumCellSizes(firstScrolledRow, firstVisibleRow) : 0);
    const heightAbove = getHeightAbove();

    changeRowHeights();

    const heightChange = getHeightAbove() - heightAbove;

    if (heightChange !== 0) {
      const scrollPosition = topOverlay.getScrollPosition();

      this.adjustElementsSize(true);
      topOverlay.setScrollPosition(scrollPosition + heightChange);
    }
  }

  /**
   * Returns td object given coordinates.
   *
   * @param {CellCoords} coords Renderable cell coordinates.
   * @param {boolean} topmost Indicates whether the cell should be calculated from the topmost.
   * @returns {HTMLTableCellElement|null}
   */
  getCellAtCoords(coords: {row: number, col: number}, topmost: boolean) {
    const td = this._wt.getCell(coords, topmost);

    if (typeof td === 'number' && td < 0) { // there was an exit code (cell is out of bounds)
      return null;
    }

    return td;
  }

  /**
   * Scroll viewport to a cell.
   *
   * @param {CellCoords} coords Renderable cell coordinates.
   * @param {'auto' | 'start' | 'end'} [horizontalSnap] If `'start'`, viewport is scrolled to show
   * the cell on the left of the table. If `'end'`, viewport is scrolled to show the cell on the right of
   * the table. When `'auto'`, the viewport is scrolled only when the column is outside of the viewport.
   * @param {'auto' | 'top' | 'bottom'} [verticalSnap] If `'top'`, viewport is scrolled to show
   * the cell on the top of the table. If `'bottom'`, viewport is scrolled to show the cell on the bottom of
   * the table. When `'auto'`, the viewport is scrolled only when the row is outside of the viewport.
   * @returns {boolean}
   */
  scrollViewport(coords: {row: number, col: number}, horizontalSnap?: string, verticalSnap?: string) {
    return this._wt.scrollViewport(coords, horizontalSnap, verticalSnap);
  }

  /**
   * Scroll viewport to a column.
   *
   * @param {number} column Renderable column index.
   * @param {'auto' | 'start' | 'end'} [snap] If `'start'`, viewport is scrolled to show
   * the cell on the left of the table. If `'end'`, viewport is scrolled to show the cell on the right of
   * the table. When `'auto'`, the viewport is scrolled only when the column is outside of the viewport.
   * @returns {boolean}
   */
  scrollViewportHorizontally(column: number, snap: string) {
    return this._wt.scrollViewportHorizontally(column, snap);
  }

  /**
   * Scroll viewport to a row.
   *
   * @param {number} row Renderable row index.
   * @param {'auto' | 'top' | 'bottom'} [snap] If `'top'`, viewport is scrolled to show
   * the cell on the top of the table. If `'bottom'`, viewport is scrolled to show the cell on
   * the bottom of the table. When `'auto'`, the viewport is scrolled only when the row is outside of
   * the viewport.
   * @returns {boolean}
   */
  scrollViewportVertically(row: number, snap: string) {
    return this._wt.scrollViewportVertically(row, snap);
  }

  /**
   * Writes the `ariaLabel`, `ariaLabelledby`, and `ariaDescribedby` options onto the root element as
   * `aria-label`, `aria-labelledby`, and `aria-describedby`. A non-empty string sets the attribute.
   * Any other value removes it, but only when the grid wrote it. With `ariaTags` off, the grid writes
   * none of them.
   */
  updateRootAccessibleName(): void {
    const settings = this.hot.getSettings();

    if (!settings.ariaTags) {
      return;
    }

    const { rootElement } = this.hot;

    ROOT_ACCESSIBLE_NAME_OPTIONS.forEach(([optionName, toAttribute]) => {
      const value = settings[optionName];
      const [attributeName] = toAttribute('');

      if (typeof value === 'string' && value !== '') {
        setAttribute(rootElement, [toAttribute(value)]);
        this.#rootAccessibleNameAttributes.add(attributeName);

      } else if (this.#rootAccessibleNameAttributes.has(attributeName)) {
        removeAttribute(rootElement, attributeName);
        this.#rootAccessibleNameAttributes.delete(attributeName);
      }
    });
  }

  /**
   * Prepares DOMElements and adds correct className to the root element.
   *
   * @private
   */
  createElements() {
    const { rootElement, rootDocument } = this.hot;
    const originalStyle = rootElement.getAttribute('style');

    if (originalStyle) {
      rootElement.dataset.originalstyle = originalStyle; // needed to retrieve original style in jsFiddle link generator in HT examples. may be removed in future versions
    }

    addClass(rootElement, 'handsontable');

    this.#table = rootDocument.createElement('table');
    addClass(this.#table, 'htCore');

    if (this.hot.getSettings().tableClassName) {
      addClass(this.#table, this.hot.getSettings().tableClassName!);
    }

    if (this.settings.ariaTags) {
      setAttribute(this.#table, [
        A11Y_PRESENTATION()
      ]);

      setAttribute(rootElement, [
        A11Y_TREEGRID(),
        A11Y_ROWCOUNT(-1),
        A11Y_COLCOUNT(this.hot.countCols()),
        A11Y_MULTISELECTABLE(),
      ]);

      this.updateRootAccessibleName();
    }

    this.THEAD = rootDocument.createElement('thead');
    this.#table.appendChild(this.THEAD);

    this.TBODY = rootDocument.createElement('tbody');
    this.#table.appendChild(this.TBODY);

    this.hot.table = this.#table;

    this.hot.container.insertBefore(this.#table, this.hot.container.firstChild);
  }

  /**
   * Attaches necessary listeners.
   *
   * @private
   */
  registerEvents() {
    const { rootWrapperElement, rootElement, rootDocument, selection, rootWindow } = this.hot;
    const documentElement = rootDocument.documentElement;

    this.eventManager.addEventListener(rootElement, 'mousedown', (event) => {
      // Ignore synthetic mousedown events from Android touch interactions.
      if (this.#isSyntheticMouseEvent(event)) {
        return;
      }

      // Leave the middle mouse button (the scroll wheel) untouched so the browser can start its
      // native autoscroll. Calling `preventDefault()` on a middle-button mousedown cancels that
      // panning behavior, which is available on Windows and Linux (https://github.com/handsontable/handsontable/issues/2722).
      if (isMiddleClick(event)) {
        return;
      }

      this.#selectionMouseDown = true;

      const mouseDownTarget = eventTargetEl(event)!;

      // Only `fragmentSelection` reads this, so a grid using the default pays no overlay lookup.
      this.#textSelectionOverlay = this.settings.fragmentSelection
        ? this.#getRenderingOverlayName(mouseDownTarget)
        : null;

      if (!this.isTextSelectionAllowed(mouseDownTarget)) {
        // A press marked by `keepPageTextSelection()` (the FormulaBuilder reference pick) keeps the page
        // selection: WebKit ties a focused text field's caret to it, so clearing it moved the formula
        // editor's caret. Other claimed presses (`isImmediatePropagationStopped()`) still clear it.
        if (!isPageTextSelectionKept(event)) {
          clearTextSelection(rootWindow);
        }
        event.preventDefault();
        rootWindow.focus(); // make sure that window that contains HOT is active. Important when HOT is in iframe.
      }
    });

    this.eventManager.addEventListener(rootElement, 'mouseup', (event) => {
      // Ignore synthetic mouseup events from Android touch interactions.
      if (this.#isSyntheticMouseEvent(event)) {
        return;
      }

      this.#selectionMouseDown = false;
      this.#textSelectionOverlay = null;
    });
    this.eventManager.addEventListener(rootElement, 'mousemove', (event) => {
      if (!this.#selectionMouseDown) {
        return;
      }

      const target = eventTargetEl(event)!;
      // Confinement applies to `fragmentSelection` only, and never to an input: the editor's
      // textarea lives outside every clone, so a drag reaching it would otherwise count as leaving
      // the starting overlay and cancel a gesture `isTextSelectionAllowed` explicitly permits.
      const leftItsOverlay = this.#textSelectionOverlay !== null &&
        !isInput(target) &&
        this.#hasLeftTextSelectionOverlay(target);

      if (!this.isTextSelectionAllowed(target) || leftItsOverlay) {
        // Clear selection only when fragmentSelection is enabled, otherwise clearing selection breaks the IME editor.
        if (this.settings.fragmentSelection) {
          clearTextSelection(rootWindow);
        }
        event.preventDefault();
      }
    });

    this.eventManager.addEventListener(documentElement, 'keyup', (event) => {
      // TODO: is it the best place and way to finish cell selection?
      if (selection.isInProgress() && !(event as KeyboardEvent).shiftKey) {
        selection.finish();
      }
    });

    this.eventManager.addEventListener<MouseEvent>(documentElement, 'mouseup', (event) => {
      if (isLeftClick(event)) {
        this.#rangeDrag?.release(event);
      }

      if (selection.isInProgress() && isLeftClick(event)) {
        selection.finish();
      }

      // A resize handle press sets `#selectionMouseDown` and never `#mouseDown`.
      // Count that press as a grid click, or a release outside the grid unlistens the drag.
      const wasInsideGridClick = this.#mouseDown || this.#selectionMouseDown;
      const wasOutsideClickHandled = this.#outsideClickHandled;

      this.#mouseDown = false;
      this.#outsideClickHandled = false;

      // Ignore synthetic mouseup events from Android touch interactions.
      if (this.#isSyntheticMouseEvent(event)) {
        return;
      }

      // The listener on `rootElement` never sees a release outside the grid, so clear the drag state
      // here too. Left set, a later hover over the grid would look like a drag still in progress and
      // wipe whatever the user has selected on the host page.
      this.#selectionMouseDown = false;
      this.#textSelectionOverlay = null;

      const activeElement = getDeepActiveElement(rootDocument);
      const activeHTMLElement = isHTMLElement(activeElement) ? activeElement : null;
      // Both resolved once and handed to the verdicts below. Each is needed twice, and this
      // listener runs for every `mouseup` on the document: the surface test walks the focused
      // element's ancestors up to the open editor's `preventCloseElement`, and the roots are an
      // array that would otherwise be rebuilt per call.
      const isFocusInEditorSurface = this.#isFocusWithinEditorSurface(activeHTMLElement);
      const gridUiRoots = this.#getGridUiRoots();
      const isForeignInputElement = this.#isForeignInput(
        activeHTMLElement, isFocusInEditorSurface, gridUiRoots
      );

      if (activeHTMLElement !== null && isInput(activeHTMLElement) && !isForeignInputElement) {
        return;
      }

      const eventPath = event.composedPath();
      const isPathThroughGridUi = gridUiRoots.some(root => eventPath.includes(root));
      const isFocusLostToOutside = !isFocusInEditorSurface &&
        (this.hot.getFocusManager().isForeignFocusTarget(activeHTMLElement) ||
        (!wasInsideGridClick && !this.hot.getFocusManager().hasBrowserFocus() && !isPathThroughGridUi));

      if (isForeignInputElement || isFocusLostToOutside ||
          (!wasInsideGridClick &&
          !selection.isSelected() && !selection.isSelectedByAnyHeader() &&
          !this.#isPathWithinGrid(eventPath) && !isRightClick(event))) {
        this.hot.unlisten();
      }

      if (!wasOutsideClickHandled && activeHTMLElement !== null &&
          isFocusLostToOutside && selection.isSelected() &&
          !this.#isPathWithinGrid(eventPath) && !isRightClick(event)) {
        const clickTarget = eventPath.length > 0 ? eventPath[0] : event.target;
        const clickTargetElement = isHTMLElement(clickTarget) ? clickTarget : activeHTMLElement;
        const outsideClickDeselects = typeof this.settings.outsideClickDeselects === 'function' ?
          this.settings.outsideClickDeselects(clickTargetElement) :
          this.settings.outsideClickDeselects;

        if (outsideClickDeselects) {
          this.hot.deselectCell();
        }
      }
    });

    this.eventManager.addEventListener(documentElement, 'contextmenu', (event) => {
      if (selection.isInProgress() && isRightClick(event)) {
        selection.finish();

        this.#mouseDown = false;
      }
    });

    this.eventManager.addEventListener<TouchEvent>(documentElement, 'touchend', (event) => {
      this.#rangeDrag?.release(event);

      if (selection.isInProgress()) {
        selection.finish();
      }

      this.#mouseDown = false;
      this.#recentTouchEnd = true;

      // Cancel any pending reset from a previous touch so rapid successive
      // touches don't prematurely clear the flag while the latest touch's
      // synthetic mouse events are still in flight.
      if (this.#recentTouchEndTimeout !== null) {
        clearTimeout(this.#recentTouchEndTimeout);
      }

      // Clear the flag after the browser's synthetic mouse event sequence completes.
      // Android dispatches mousedown/mouseup/click asynchronously after touchend,
      // so the flag must survive across multiple event loop ticks. The window is shared
      // with Walkontable's mouse listeners (`TOUCH_SYNTHESIZED_MOUSE_WINDOW`), so both
      // layers use the same fallback window.
      // The policies deliberately differ: Walkontable drops only the first pending pair
      // (veto → pending → ceiling), while this layer keeps
      // `getMouseEventTouchOrigin(event) ?? #recentTouchEnd` — a Blink-flagged pair must never
      // run the outside-click handling that closes editors.
      this.#recentTouchEndTimeout = this.hot._registerTimeout(() => {
        this.#recentTouchEnd = false;
        this.#recentTouchEndTimeout = null;
      }, TOUCH_SYNTHESIZED_MOUSE_WINDOW);
    });

    this.eventManager.addEventListener(documentElement, 'mousedown', (event) => {
      const eventPath = event.composedPath();
      const originalTarget = eventPath.length > 0 ? eventPath[0] : event.target;
      const eventX = (event as MouseEvent).clientX;
      const eventY = (event as MouseEvent).clientY;

      this.#outsideClickHandled = false;

      if (this.#mouseDown || !rootElement || !this.hot.view) {
        return; // it must have been started in a cell
      }

      // Ignore synthetic mousedown events that Android fires after touchend.
      if (this.#isSyntheticMouseEvent(event)) {
        return;
      }

      // immediate click on "holder" means click on the right side of vertical scrollbar
      const { holder } = this._wt.wtTable;

      if (originalTarget === holder) {
        const scrollbarWidth = getScrollbarWidth(rootDocument);
        const rootNode = rootElement.getRootNode();
        const pointReader = isShadowRoot(rootNode) ? rootNode : rootDocument;

        if (pointReader.elementFromPoint(eventX + scrollbarWidth, eventY) !== holder ||
          pointReader.elementFromPoint(eventX, eventY + scrollbarWidth) !== holder) {
          return;
        }
      } else if (this.#isPathWithinGrid(eventPath)) {
        // click inside container, portal, or a shadow host the grid is rendered within
        return;
      }

      // function did not return until here, we have an outside click!
      this.#outsideClickHandled = true;

      if (this.hot.getFocusManager().isPathOutsideClickExempt(eventPath)) {
        this.hot.destroyEditor(false, false);

        return;
      }

      const outsideClickDeselects = typeof this.settings.outsideClickDeselects === 'function' ?
        this.settings.outsideClickDeselects(originalTarget as HTMLElement) :
        this.settings.outsideClickDeselects;

      if (outsideClickDeselects) {
        this.hot.deselectCell();
      } else {
        this.hot.destroyEditor(false, false);
      }
    });

    let parentWindow = getParentWindow(rootWindow);

    while (parentWindow !== null) {
      this.eventManager.addEventListener(parentWindow.document.documentElement, 'click', () => {
        // A click in a parent page takes the keyboard from the grid, unless the click's own handler gave the
        // focus back to it (a button that calls `selectCell()` or opens a dialog): the press moved the focus
        // to the parent page, so the grid's document holds it again only when the handler put it there.
        if (!this.hot.rootDocument.hasFocus() || !this.hot.getFocusManager().hasBrowserFocus()) {
          this.hot.unlisten();
        }
      });

      parentWindow = getParentWindow(parentWindow);
    }

    this.eventManager.addEventListener(this.#table, 'selectstart', (event) => {
      if (this.settings.fragmentSelection || isInput(eventTargetEl(event)!)) {
        return;
      }
      // https://github.com/handsontable/handsontable/issues/160
      // Prevent text from being selected when performing drag down.
      event.preventDefault();
    });

    // `load` and `error` do not bubble, so they are caught on the capture phase.
    this.eventManager.addEventListener(rootElement, 'load', this.#onCellContentSettled, true);
    this.eventManager.addEventListener(rootElement, 'error', this.#onCellContentSettled, true);
  }

  /**
   * Redraws when asynchronously loading cell content (such as an `<img>` written by a renderer) changes
   * the height of its row after the draw measured it. Without the redraw, the frozen overlays keep the row
   * height from the draw while the master has already grown, and they stay misaligned until the next
   * render. A row whose live height matches the height of the last draw is left alone, which stops a
   * renderer that recreates its content on every render from redrawing in a loop. That check cannot see a
   * height that never settles (an image that fails to load again on every render, say), so a row is also
   * redrawn at most `CONTENT_SETTLED_MAX_REDRAWS` times per `CONTENT_SETTLED_WINDOW_MS`. Loads that settle
   * within one frame share a single redraw.
   *
   * @param {Event} event The `load` or `error` event of a descendant element.
   */
  #onCellContentSettled = (event: Event): void => {
    const { target } = event;

    if (!isHTMLElement(target) || this.#contentSettledFrame !== null) {
      return;
    }

    const found = this.#findGridCell(target);

    if (found === null) {
      return;
    }

    const { cell, row: visualRow } = found;
    const rowElement = cell.parentElement;

    // A row with no provided or recorded height was drawn at the default height.
    const drawnHeight = getRenderedRowHeight(this.hot, visualRow) ??
      this.hot.stylesHandler.getDefaultRowHeight(visualRow);

    // `offsetHeight` is a layout height, so a CSS transform or zoom on an ancestor does not skew it
    // against the layout heights Walkontable recorded.
    if (
      !rowElement ||
      drawnHeight === undefined ||
      drawnHeight === null ||
      Math.abs(rowElement.offsetHeight - drawnHeight) < 1 ||
      !this.#takeContentSettledRedraw(visualRow)
    ) {
      return;
    }

    this.#contentSettledFrame = this.hot.rootWindow.requestAnimationFrame(() => {
      this.#contentSettledFrame = null;
      this.hot.render();
    });
  };

  /**
   * Registers the press on a cell or a header with the drag controller, as the range selection drag. It runs
   * after `afterOnCellMouseDown` and only while no session runs, so a plugin that started its own drag from
   * `beforeOnCellMouseDown` or `afterOnCellMouseDown` keeps the gesture. Pressing first and being replaced
   * would stop the DragToScroll auto-scroll that the same press armed for that plugin's drag. A press of
   * another button than the primary one starts no session.
   *
   * @param {MouseEvent|TouchEvent} event The `mousedown` event, or the `touchstart` of a tap.
   */
  #pressRangeDrag(event: MouseEvent | TouchEvent): void {
    const dragController = this.hot._getDragController();

    if (this.hot.isDestroyed || dragController.isPressed()) {
      return;
    }

    this.#rangeDrag = dragController.press(event, {
      owner: this,
      trackMove: false,
      threshold: 0,
      onRelease: this.#onRangeDragSettle,
      onClick: this.#onRangeDragSettle,
      onCancel: this.#onRangeDragCancel,
    });
  }

  /**
   * Forgets the range selection drag after its release. The document `mouseup` and `touchend` listeners
   * finish the selection themselves.
   */
  #onRangeDragSettle = (): void => {
    this.#rangeDrag = null;
  };

  /**
   * Stops growing the range when the drag controller cancels the range selection drag. The range keeps the
   * cells it covers. A `replaced` session leaves everything alone, because a newer press owns the pointer
   * now (a session left over from a release the grid's document never saw ends that way on the next cell
   * press), and so does `destroy`, because the grid is going away. A `dataReplace` cancel leaves the selection
   * in progress: it runs inside `beforeLoadData`, after `replaceData()` destroyed the data map, so an
   * `afterSelectionEnd` listener that reads the rows (CopyPaste does) would throw. The release or the next
   * `keyup` finishes it once the new data is in.
   *
   * @param {string} reason Why the drag ended.
   */
  #onRangeDragCancel = (reason: CancelReason): void => {
    this.#rangeDrag = null;

    if (reason === 'replaced' || reason === 'destroy') {
      return;
    }

    this.#rangeDragCancelled = true;

    if (reason !== 'dataReplace' && this.hot.selection.isInProgress()) {
      this.hot.selection.finish();
    }

    this.#mouseDown = false;
    this.#selectionMouseDown = false;
    this.#textSelectionOverlay = null;
  };

  /**
   * Resolves the cell of this grid that holds a loaded element, in the master or in any overlay. Walks up
   * the cells that contain the element, because a renderer may nest a table in a cell and the innermost
   * cell then belongs to no grid.
   *
   * @param {HTMLElement} element The element that fired `load` or `error`.
   * @returns {{ cell: HTMLTableCellElement, row: number } | null} The cell and its visual row, or `null`.
   */
  #findGridCell(element: HTMLElement): { cell: HTMLTableCellElement, row: number } | null {
    let candidate = element.closest('td');

    while (candidate) {
      const coords = this.hot.getCoords(candidate);
      const row = coords?.row ?? -1;
      const column = coords?.col ?? -1;

      if (row >= 0 && column >= 0 && this.hot.getCell(row, column, true) === candidate) {
        return { cell: candidate, row };
      }

      candidate = candidate.parentElement?.closest('td') ?? null;
    }

    return null;
  }

  /**
   * Spends one redraw of the per-row budget that bounds `#onCellContentSettled`. The budget belongs to the
   * physical row, so a sort or a row move does not charge it to another record.
   *
   * @param {number} visualRow The visual row that asks for a redraw.
   * @returns {boolean} `false` when the row used up its budget for the current window.
   */
  #takeContentSettledRedraw(visualRow: number): boolean {
    const now = this.hot.rootWindow.performance.now();
    const row = this.hot.toPhysicalRow(visualRow) ?? visualRow;
    const entry = this.#contentSettledRedraws.get(row);

    if (entry === undefined || now - entry.since > CONTENT_SETTLED_WINDOW_MS) {
      // A new window starts: this is the moment to drop the windows that have expired, so the map only
      // holds the rows that redrew recently.
      this.#contentSettledRedraws.forEach((other, key) => {
        if (now - other.since > CONTENT_SETTLED_WINDOW_MS) {
          this.#contentSettledRedraws.delete(key);
        }
      });
      this.#contentSettledRedraws.set(row, { since: now, count: 1 });

      return true;
    }

    if (entry.count >= CONTENT_SETTLED_MAX_REDRAWS) {
      return false;
    }

    entry.count += 1;

    return true;
  }

  /**
   * Returns the number of times the column widths were invalidated (see `#columnWidthEpoch`).
   *
   * @returns {number}
   */
  getColumnWidthEpoch() {
    return this.#columnWidthEpoch;
  }

  /**
   * Invalidates Walkontable viewport caches for row heights and column widths (per-index axis sizes).
   */
  invalidateIndexSizesCache() {
    this._wt.wtViewport.invalidateRowHeightCache();
    this._wt.wtViewport.invalidateColumnWidthCache();
    this.#drawnRowHeights.clear();
    this.#columnWidthEpoch += 1;
  }

  /**
   * Invalidates Walkontable viewport cache for column widths.
   */
  invalidateColumnWidthCache() {
    this._wt.wtViewport.invalidateColumnWidthCache();
    this.#columnWidthEpoch += 1;
    this.#scheduleFixedCountsRecheck();
  }

  /**
   * Checks the frozen counts once more after a column width changed without a render (`AutoColumnSize` measures the
   * columns past `syncLimit` in idle tasks and renders nothing afterwards), and renders when they moved. One check is
   * queued for any number of width changes. It reads engine sizes only, and `render()` resolves the counts again.
   */
  #scheduleFixedCountsRecheck() {
    if (!this.settings.limitFixedToViewport || this.#fixedCountsRecheckQueued || !this.hot) {
      return;
    }

    this.#fixedCountsRecheckQueued = true;
    this.hot._registerTimeout(() => {
      this.#fixedCountsRecheckQueued = false;

      if (this.hot.isDestroyed || !this.hot.view || this._effectiveFixed === null) {
        return;
      }

      if (!isSameEffectiveFixed(this._effectiveFixed, this.#resolveEffectiveFixed(false))) {
        this.hot.render();
      }
    }, 0);
  }

  /**
   * Invalidates Walkontable viewport cache for row heights.
   */
  invalidateRowHeightCache() {
    this._wt.wtViewport.invalidateRowHeightCache();
    // the heights are keyed by physical row, and a move, a trim or a removal hands an index to another row
    this.#drawnRowHeights.clear();
  }

  /**
   * Translate renderable cell coordinates to visual coordinates.
   *
   * @param {CellCoords} coords The cell coordinates.
   * @returns {CellCoords}
   */
  translateFromRenderableToVisualCoords({ row, col }: {row: number, col: number}) {
    // TODO: To consider an idea to reusing the CellCoords instance instead creating new one.
    return this.hot._createCellCoords(...this.translateFromRenderableToVisualIndex(row, col));
  }

  /**
   * Translate renderable row and column indexes to visual row and column indexes.
   *
   * @param {number} renderableRow Renderable row index.
   * @param {number} renderableColumn Renderable columnIndex.
   * @returns {number[]}
   */
  translateFromRenderableToVisualIndex(renderableRow: number, renderableColumn: number): [number, number] {
    // TODO: Some helper may be needed.
    // We perform translation for indexes (without headers).
    const mappedRow = renderableRow >= 0 ?
      this.hot.rowIndexMapper.getVisualFromRenderableIndex(renderableRow) : renderableRow;
    const mappedColumn = renderableColumn >= 0 ?
      this.hot.columnIndexMapper.getVisualFromRenderableIndex(renderableColumn) : renderableColumn;
    const visualRow = mappedRow === null ? renderableRow : mappedRow;
    const visualColumn = mappedColumn === null ? renderableColumn : mappedColumn;

    return [visualRow, visualColumn];
  }

  /**
   * Returns the number of renderable indexes.
   *
   * @private
   * @param {IndexMapper} indexMapper The IndexMapper instance for specific axis.
   * @param {number} maxElements Maximum number of elements (rows or columns).
   *
   * @returns {number|*}
   */
  countRenderableIndexes(indexMapper: IndexMapper, maxElements: number) {
    const consideredElements = Math.min(indexMapper.getNotTrimmedIndexesLength(), maxElements);
    // Don't take hidden indexes into account. We are looking just for renderable indexes.
    const firstNotHiddenIndex = indexMapper.getNearestNotHiddenIndex(consideredElements - 1, -1);

    // There are no renderable indexes.
    if (firstNotHiddenIndex === null) {
      return 0;
    }

    return (indexMapper.getRenderableFromVisualIndex(firstNotHiddenIndex) ?? 0) + 1;
  }

  /**
   * Returns the number of renderable columns.
   *
   * @returns {number}
   */
  countRenderableColumns() {
    return this.countRenderableIndexes(this.hot.columnIndexMapper, this.settings.maxCols!);
  }

  /**
   * Returns the number of renderable rows.
   *
   * @returns {number}
   */
  countRenderableRows() {
    return this.countRenderableIndexes(this.hot.rowIndexMapper, this.settings.maxRows!);
  }

  /**
   * Returns number of not hidden row indexes counting from the passed starting index.
   * The counting direction can be controlled by `incrementBy` argument.
   *
   * @param {number} visualIndex The visual index from which the counting begins.
   * @param {number} incrementBy If `-1` then counting is backwards or forward when `1`.
   * @returns {number}
   */
  countNotHiddenRowIndexes(visualIndex: number, incrementBy: number) {
    return this.countNotHiddenIndexes(
      visualIndex, incrementBy, this.hot.rowIndexMapper, this.countRenderableRows());
  }

  /**
   * Returns number of not hidden column indexes counting from the passed starting index.
   * The counting direction can be controlled by `incrementBy` argument.
   *
   * @param {number} visualIndex The visual index from which the counting begins.
   * @param {number} incrementBy If `-1` then counting is backwards or forward when `1`.
   * @returns {number}
   */
  countNotHiddenColumnIndexes(visualIndex: number, incrementBy: number) {
    return this.countNotHiddenIndexes(
      visualIndex, incrementBy, this.hot.columnIndexMapper, this.countRenderableColumns());
  }

  /**
   * Returns number of not hidden indexes counting from the passed starting index.
   * The counting direction can be controlled by `incrementBy` argument.
   *
   * @param {number} visualIndex The visual index from which the counting begins.
   * @param {number} incrementBy If `-1` then counting is backwards or forward when `1`.
   * @param {IndexMapper} indexMapper The IndexMapper instance for specific axis.
   * @param {number} renderableIndexesCount Total count of renderable indexes for specific axis.
   * @returns {number}
   */
  countNotHiddenIndexes(
    visualIndex: number, incrementBy: number,
    indexMapper: IndexMapper, renderableIndexesCount: number
  ) {
    if (isNaN(visualIndex) || visualIndex < 0) {
      return 0;
    }

    const searchDirection: 1 | -1 = incrementBy < 0 ? -1 : 1;
    const firstVisibleIndex = indexMapper.getNearestNotHiddenIndex(visualIndex, searchDirection);
    const renderableIndex = indexMapper.getRenderableFromVisualIndex(firstVisibleIndex!);

    if (renderableIndex === null || !Number.isInteger(renderableIndex)) {
      return 0;
    }

    let notHiddenIndexes = 0;

    if (incrementBy < 0) {
      // Zero-based numbering for renderable indexes corresponds to a number of not hidden indexes.
      notHiddenIndexes = renderableIndex + 1;
    } else if (incrementBy > 0) {
      notHiddenIndexes = renderableIndexesCount - renderableIndex;
    }

    return notHiddenIndexes;
  }

  /**
   * The function returns the number of not hidden column indexes that fit between the first and
   * last fixed column in the left (or right in RTL mode) overlay.
   *
   * @returns {number}
   */
  countNotHiddenFixedColumnsStart() {
    const countCols = this.hot.countCols();
    const visualFixedColumnsStart = Math.min(this.countFixedColumnsStart(), countCols) - 1;

    return this.countNotHiddenColumnIndexes(visualFixedColumnsStart, -1);
  }

  /**
   * The function returns the number of not hidden column indexes that fit between the first and
   * last fixed column in the right (or left in RTL mode) overlay.
   *
   * The count is the one the grid draws: the requested one, or with `limitFixedToViewport` the count the last
   * render resolved (`countFixedColumnsEnd()`). Walkontable cuts it down against `fixedColumnsStart`
   * (`Settings#getSetting('fixedColumnsEnd')`), so the two bands never overlap.
   *
   * @returns {number}
   */
  countNotHiddenFixedColumnsEnd() {
    // Walkontable reads this setting many times per draw and per mouse move. Most grids freeze no end
    // columns, so answer before `countCols()` and the not-hidden lookup run.
    const useDrawnCount = this._effectiveFixed && this.settings.limitFixedToViewport;
    const requested = useDrawnCount ? this.countFixedColumnsEnd() : this.settings.fixedColumnsEnd;

    if (!requested) {
      return 0;
    }

    // Floor the requested count the way `countFixedColumnsEnd()` does (through `clampFixedColumnsEnd`).
    // A fractional count would give a fractional visual index below and no band would be drawn, while
    // the rest of the grid (End, Ctrl+End, editors) would still treat the floored count as frozen.
    const requestedColumnsEnd = Math.floor(Number(requested));

    if (!(requestedColumnsEnd > 0)) {
      return 0;
    }

    const countCols = this.hot.countCols();
    const visualFixedColumnsEnd = Math.max(countCols - requestedColumnsEnd, 0);

    return this.countNotHiddenColumnIndexes(visualFixedColumnsEnd, 1);
  }

  /**
   * Returns how many of the LAST visual columns form the inline-end band, hidden columns included.
   *
   * It is the single source of the band size for everything outside Walkontable (editors, scrolling,
   * shortcuts, plugins). The total is `hot.countCols()`: the same one `countNotHiddenFixedColumnsEnd()` and so
   * the renderer count the band from, which is the not trimmed columns capped by `maxCols`. Reading any other
   * total (for example the uncapped source column count) puts the band on columns the grid never draws.
   * The band is cut down by `fixedColumnsStart`, which has priority.
   *
   * The difference from `countNotHiddenFixedColumnsEnd()`: this count is visual and keeps hidden columns
   * in the band, so `hot.countCols() - this` is the first band column. The not-hidden variant is the number of
   * columns Walkontable draws in the end overlay.
   *
   * @returns {number} A non-negative integer; `0` when the option is not set.
   */
  countFixedColumnsEnd() {
    // Walkontable reads this many times per draw and per mouse move, and most grids freeze no end columns.
    if (!this.settings.fixedColumnsEnd) {
      return 0;
    }

    if (this._effectiveFixed && this.settings.limitFixedToViewport) {
      // The memo is from the last render. A count lowered or a column removed since then must not be exceeded.
      const configuredEnd = Math.floor(Number(this.settings.fixedColumnsEnd)) || 0;

      return clampFixedColumnsEnd(
        Math.min(this._effectiveFixed.end, configuredEnd),
        this.countFixedColumnsStart(),
        this.hot.countCols()
      );
    }

    return clampFixedColumnsEnd(this.settings.fixedColumnsEnd, this.settings.fixedColumnsStart, this.hot.countCols());
  }

  /**
   * Returns how many of the FIRST visual columns form the inline-start band, hidden columns included.
   *
   * With `limitFixedToViewport` on, it is the count the grid draws: the configured count cut down to the columns
   * that leave a scrollable strip. Otherwise it is the configured count. Everything outside Walkontable that
   * compares a column against the frozen band (scrolling, editors, shortcuts, plugins) reads this, never the
   * option. The code that describes what the data means (`alter()`, sorting, export) keeps reading the option.
   *
   * @returns {number} A non-negative number; `0` when the option is not set.
   */
  countFixedColumnsStart() {
    const configured = Number(this.settings.fixedColumnsStart) || 0;

    if (this._effectiveFixed && this.settings.limitFixedToViewport) {
      return Math.min(this._effectiveFixed.start, configured, this.hot.countCols());
    }

    return configured;
  }

  /**
   * Returns how many of the FIRST visual rows form the top band, hidden rows included. Follows the same rule as
   * `countFixedColumnsStart()`.
   *
   * @returns {number} A non-negative number; `0` when the option is not set.
   */
  countFixedRowsTop() {
    const configured = Number(this.settings.fixedRowsTop) || 0;

    if (this._effectiveFixed && this.settings.limitFixedToViewport) {
      return Math.min(this._effectiveFixed.top, configured, this.hot.countRows());
    }

    return configured;
  }

  /**
   * Returns how many of the LAST visual rows form the bottom band, hidden rows included. Follows the same rule as
   * `countFixedColumnsStart()`.
   *
   * @returns {number} A non-negative number; `0` when the option is not set.
   */
  countFixedRowsBottom() {
    const configured = Number(this.settings.fixedRowsBottom) || 0;

    if (this._effectiveFixed && this.settings.limitFixedToViewport) {
      const rowsLeftBelowTop = Math.max(this.hot.countRows() - this.countFixedRowsTop(), 0);

      return Math.min(this._effectiveFixed.bottom, configured, rowsLeftBelowTop);
    }

    return configured;
  }

  /**
   * Returns the size of one track as the frozen area counts it: a hidden track takes no room, a column has its
   * width, and a row has the height it is drawn at (the larger of the engine's value and its rendered height), or the
   * default height when it was never drawn.
   *
   * @param {boolean} isColumn `true` for a column, `false` for a row.
   * @param {number} visualIndex The visual index.
   * @param {boolean} [measureDom=false] `true` to also read the rendered height of a row. Only valid after a draw:
   * before one, the engine's row filter can be stale and the lookup of a cell throws.
   * @returns {number}
   */
  getFrozenTrackSize(isColumn: boolean, visualIndex: number, measureDom = false) {
    const mapper = isColumn ? this.hot.columnIndexMapper : this.hot.rowIndexMapper;
    const physical = isColumn ? this.hot.toPhysicalColumn(visualIndex) : this.hot.toPhysicalRow(visualIndex);

    if (physical === null || mapper.isHidden(physical)) {
      return 0;
    }

    if (isColumn) {
      return this.hot.getColWidth(visualIndex);
    }

    const rowHeight = getRenderedRowHeight(this.hot, visualIndex) ??
      this.hot.stylesHandler.getDefaultRowHeight(visualIndex) ?? 0;

    // Before a draw, and while rendering is suspended (`batch()`, `suspendRender()`), the row filter of the engine can
    // be from an earlier state and a cell lookup throws. The engine knows nothing of a content-tall row it never
    // rendered, so use the height the last draw measured, which also saves a second draw on every render while the
    // content stays the same.
    if (!measureDom || this.hot.isRenderSuspended()) {
      return Math.max(rowHeight, this.#drawnRowHeights.get(physical) ?? 0);
    }

    // The engine records the height of a content-tall row only for the rows the master table renders, so a tall
    // frozen row still reads as the default height there. A row that is on screen has its real height in the DOM.
    // The first column the master renders is in every rendered row, whatever the horizontal scroll position. The
    // row header is not a substitute: its row in the header clone is not always as tall as the content row.
    const cell = this.hot.getCell(visualIndex, this.#getFirstRenderedVisualColumn(), true);
    // A cell covered by a vertical merge resolves to the origin of the block, whose row is another row.
    const isOwnRow = cell !== null && this.hot.getCoords(cell)?.row === visualIndex;
    const drawnHeight = isOwnRow ? cell.parentElement?.offsetHeight ?? 0 : 0;

    if (drawnHeight > 0) {
      this.#drawnRowHeights.set(physical, drawnHeight);
    }

    return Math.max(rowHeight, drawnHeight, this.#drawnRowHeights.get(physical) ?? 0);
  }

  /**
   * Returns the visual index of the first column the master table renders, `0` before a draw.
   *
   * @returns {number}
   */
  #getFirstRenderedVisualColumn() {
    const renderable = this._wt.wtTable.getFirstRenderedColumn();

    return renderable >= 0 ? this.hot.columnIndexMapper.getVisualFromRenderableIndex(renderable) ?? 0 : 0;
  }

  /**
   * Returns the room the frozen bands of an axis share: the workspace without the headers. It measures the DOM live
   * through the free functions, not through `Viewport#getWorkspaceWidth()`: in the single-pass layout that goes
   * through a snapshot whose calculators read the frozen counts, so asking it here would freeze this draw on the
   * counts of the previous one.
   *
   * @param {boolean} isColumn `true` for the width, `false` for the height.
   * @returns {number}
   */
  getFrozenViewportSize(isColumn: boolean) {
    const viewport = this._wt.wtViewport;
    const holder = this._wt.wtTable.holder;
    // The workspace measure is the client size of the root, which still contains the scrollbars of the holder, and
    // the strip that stays scrollable is what is left inside them. Classic scrollbars are 15 to 17 px, so without
    // this the strip would be that much narrower than promised. Overlay scrollbars take no room and measure 0.
    const scrollbar = isColumn ?
      Math.max(holder.offsetWidth - holder.clientWidth, 0) :
      Math.max(holder.offsetHeight - holder.clientHeight, 0);

    if (isColumn) {
      return measureWorkspaceWidth(viewport) - viewport.getRowHeaderWidth() - scrollbar;
    }

    return measureWorkspaceHeight(viewport) - viewport.getColumnHeaderHeight() - scrollbar;
  }

  /**
   * Checks whether the grid can draw the column as one more frozen start column next to the CONFIGURED start band.
   * Always `true` without `limitFixedToViewport`.
   *
   * It measures the tracks and never reads the memo of the last render, so a second freeze before the next render
   * counts from the band the first one wrote. A band that was cut, or is the most that fits, answers `false`: the
   * column would be moved to the freeze line, and the next render would cut it out of the band again.
   *
   * @param {number} visualColumn The visual column that would be frozen.
   * @returns {boolean}
   */
  canFreezeStartColumn(visualColumn: number) {
    if (!this.settings.limitFixedToViewport) {
      return true;
    }

    const holder = this._wt.wtTable.holder;
    const viewportSize = holder.clientWidth > 0 ? this.getFrozenViewportSize(true) : 0;

    // A grid that is not laid out draws nothing to cut, as `#resolveAxisCounts()` treats it.
    if (viewportSize <= 0) {
      return true;
    }

    const configured = Math.min(
      Math.max(Math.floor(Number(this.settings.fixedColumnsStart)) || 0, 0),
      this.hot.countCols()
    );
    const trackSizes: number[] = [];
    let sum = 0;

    for (let column = 0; column < configured && sum <= viewportSize; column++) {
      const size = this.getFrozenTrackSize(true, column);

      trackSizes.push(size);
      sum += size;
    }

    trackSizes.push(this.getFrozenTrackSize(true, visualColumn));

    return fitsFrozenBand({
      viewportSize,
      trackSizes,
      oppositeBandSize: 0,
      minScrollableSize: MIN_SCROLLABLE_SIZE,
    });
  }

  /**
   * The function returns the number of not hidden row indexes that fit between the first and
   * last fixed row in the top overlay.
   *
   * @returns {number}
   */
  countNotHiddenFixedRowsTop() {
    const countRows = this.hot.countRows();
    const visualFixedRowsTop = Math.min(this.countFixedRowsTop(), countRows) - 1;

    return this.countNotHiddenRowIndexes(visualFixedRowsTop, -1);
  }

  /**
   * SPIKE: checks whether the headers are sticky cells of the master table (no clones). Only a grid
   * with no frozen row or column qualifies for now.
   *
   * @returns {boolean}
   */
  isStickyPanesActive(): boolean {
    const settings = this.settings as unknown as Record<string, unknown>;

    // Frozen panes are allowed only on an axis that renders everything: the band is not piecewise yet.
    // Frozen start columns have a real piecewise band; the other sides are still proxies.
    const frozenColumns = !!settings.fixedColumnsEnd;
    const frozenRows = !!settings.fixedRowsTop || !!settings.fixedRowsBottom;

    // SPIKE: a page-level switch turns the mode on for every grid without a frozen pane, to run the
    // existing suites against it.
    if ((globalThis as Record<string, unknown>).__HT_SPIKE_STICKY__ === true && settings.stickyPanes !== false) {
      return !frozenColumns && !frozenRows;
    }

    return settings.stickyPanes === true &&
      (!frozenColumns || settings.renderAllColumns === true) &&
      (!frozenRows || settings.renderAllRows === true);
  }

  /**
   * The function returns the number of not hidden row indexes that fit between the first and
   * last fixed row in the bottom overlay.
   *
   * @returns {number}
   */
  countNotHiddenFixedRowsBottom() {
    const countRows = this.hot.countRows();
    const visualFixedRowsBottom = Math.max(countRows - this.countFixedRowsBottom(), 0);

    return this.countNotHiddenRowIndexes(visualFixedRowsBottom, 1);
  }

  /**
   * The function returns the number of renderable column indexes within the passed range of the visual indexes.
   *
   * @param {number} columnStart The column visual start index.
   * @param {number} columnEnd The column visual end index.
   * @returns {number}
   */
  countRenderableColumnsInRange(columnStart: number, columnEnd: number) {
    let count = 0;

    for (let column = columnStart; column <= columnEnd; column++) {
      if (this.hot.columnIndexMapper.getRenderableFromVisualIndex(column) !== null) {
        count += 1;
      }
    }

    return count;
  }

  /**
   * The function returns the number of renderable row indexes within the passed range of the visual indexes.
   *
   * @param {number} rowStart The row visual start index.
   * @param {number} rowEnd The row visual end index.
   * @returns {number}
   */
  countRenderableRowsInRange(rowStart: number, rowEnd: number) {
    let count = 0;

    for (let row = rowStart; row <= rowEnd; row++) {
      if (this.hot.rowIndexMapper.getRenderableFromVisualIndex(row) !== null) {
        count += 1;
      }
    }

    return count;
  }

  /**
   * Checks if at least one cell than belongs to the main table is not covered by the top, bottom,
   * inline-start or inline-end overlay.
   *
   * The inline-end band is counted the way Walkontable renders it: cut down by the inline-start band,
   * which has priority, so the two never count the same column twice.
   *
   * Unlike the start band, the end columns are not always among the columns the main table renders: it
   * draws them (under the inline-end overlay) only once the grid is scrolled close enough to its end. So
   * the end columns are taken off the rendered count only when they are in it. Adding the end band to the
   * fixed columns unconditionally reports a grid as covered while a column still scrolls beside the bands.
   *
   * @returns {boolean}
   */
  isMainTableNotFullyCoveredByOverlays() {
    const fixedAllRows = this.countNotHiddenFixedRowsTop() + this.countNotHiddenFixedRowsBottom();
    const fixedColumnsStart = this.countNotHiddenFixedColumnsStart();
    const totalColumns = this.countRenderableColumns();
    const fixedColumnsEnd = clampFixedColumnsEnd(
      this.countNotHiddenFixedColumnsEnd(),
      fixedColumnsStart,
      totalColumns
    );
    const lastRenderedColumn = fixedColumnsEnd > 0 ? this._wt.wtTable.getLastRenderedColumn() : -1;
    const renderedFixedColumnsEnd = Math.max(lastRenderedColumn - (totalColumns - fixedColumnsEnd) + 1, 0);
    const renderedMainColumns = this.hot.countRenderedCols() - renderedFixedColumnsEnd;

    return this.hot.countRenderedRows() > fixedAllRows && renderedMainColumns > fixedColumnsStart;
  }

  /**
   * Defines default configuration and initializes WalkOnTable instance.
   *
   * @private
   */
  initializeWalkontable() {
    const walkontableConfig = {
      ariaTags: this.settings.ariaTags,
      // The instance's unique id. Walkontable stamps it into the `id` on each column header so a data
      // cell can point at its header through `aria-describedby`; the id must be unique per grid so
      // several grids on one page never cross-reference each other's headers.
      guid: this.hot.guid,
      rtlMode: this.hot.isRtl(),
      // `enabled`, not `isEnabled()`: a plugin the license key leaves out keeps its setting but measures nothing,
      // and the engine must then measure the rows itself. Plugins are enabled before the view is built.
      // `syncExternalRowCalculator()` keeps it in step when `updateSettings()` turns the plugin on or off.
      externalRowCalculator: (this.#externalRowCalculator = this.#isAutoRowSizeMeasuring()),
      // Single-pass rendering is on by default; the `modifySinglePassLayout` hook lets a plugin or
      // user code force the legacy measure-then-render path by returning `false` (e.g. `mergeCells`,
      // whose virtualized row heights depend on the viewport the layout is computing). Evaluated per
      // read so toggling a plugin via `updateSettings` takes effect without re-initializing Walkontable.
      singlePassLayout: () => this.hot.runHooks('modifySinglePassLayout', true),
      table: this.#table,
      isDataViewInstance: () => isRootInstance(this.hot),
      preventOverflow: () => this.settings.preventOverflow,
      layoutReservedHeight: (trimmingContainer: HTMLElement) => this.#getReservedSlotHeight(trimmingContainer),
      heightFollowsContent: () => this.#isHeightContentDriven(),
      // The same `height: 'auto'` makes the grid a plain block whose width is its root element's. Before
      // #13381 it also clipped the root, so the root sized the holder on both axes; now an ancestor that
      // owns the horizontal axis sizes it, and the engine keeps it inside the root's own box.
      widthFollowsRoot: () => this.#isHeightContentDriven(),
      preventWheel: () => this.settings.preventWheel,
      viewportColumnRenderingThreshold: () => this.settings.viewportColumnRenderingThreshold,
      viewportRowRenderingThreshold: () => this.settings.viewportRowRenderingThreshold,
      // 'auto' is the dynamic-overscan mode; an explicit number is an exact manual offset, which
      // also opts the axis out of the engine's directional scroll-overscan.
      viewportColumnRenderingOffsetIsAuto: () => this.settings.viewportColumnRenderingOffset === 'auto',
      viewportRowRenderingOffsetIsAuto: () => this.settings.viewportRowRenderingOffset === 'auto',
      data: (renderableRow: number, renderableColumn: number) => {
        const [visualRow, visualCol] = this.translateFromRenderableToVisualIndex(renderableRow, renderableColumn);

        return this.hot.getDataAtCell(visualRow, visualCol);
      },
      totalRows: () => this.countRenderableRows(),
      totalColumns: () => this.countRenderableColumns(),
      // Number of renderable columns for the left overlay.
      fixedColumnsStart: () => this.countNotHiddenFixedColumnsStart(),
      // Number of renderable columns for the right (or left in RTL mode) overlay. The engine cuts it down
      // against `fixedColumnsStart`, and enables the inline end overlay from that clamped number
      // (its default `shouldRenderInlineEndOverlay`), so an end band the start band fully covers renders nothing.
      fixedColumnsEnd: () => this.countNotHiddenFixedColumnsEnd(),
      // Number of renderable rows for the top overlay.
      fixedRowsTop: () => this.countNotHiddenFixedRowsTop(),
      // Number of renderable rows for the bottom overlay.
      fixedRowsBottom: () => this.countNotHiddenFixedRowsBottom(),
      // Enable the inline start overlay when conditions are met.
      // SPIKE: sticky headers, only for a grid with no frozen row or column.
      stickyHeaders: () => this.isStickyPanesActive(),
      shouldRenderInlineStartOverlay: () => {
        if (this.isStickyPanesActive()) {
          return false;
        }

        return (this.settings.fixedColumnsStart ?? 0) > 0 || walkontableConfig.rowHeaders().length > 0;
      },
      // Enable the top overlay when conditions are met.
      shouldRenderTopOverlay: () => {
        if (this.isStickyPanesActive()) {
          return false;
        }

        return (this.settings.fixedRowsTop ?? 0) > 0 || walkontableConfig.columnHeaders().length > 0;
      },
      // Enable the bottom overlay when conditions are met.
      shouldRenderBottomOverlay: () => {
        return !this.isStickyPanesActive() && (this.settings.fixedRowsBottom ?? 0) > 0;
      },
      minSpareRows: () => this.settings.minSpareRows,
      renderAllRows: this.settings.renderAllRows,
      renderAllColumns: this.settings.renderAllColumns,
      rowHeaders: () => {
        const headerRenderers = [];

        if (this.hot.hasRowHeaders()) {
          headerRenderers.push((renderableRowIndex: number, TH: HTMLTableCellElement) => {
            // TODO: Some helper may be needed.
            // We perform translation for row indexes (without row headers).
            const visualRowIndex = renderableRowIndex >= 0 ?
              this.hot.rowIndexMapper.getVisualFromRenderableIndex(renderableRowIndex) : renderableRowIndex;

            this.appendRowHeader(visualRowIndex!, TH);
          });
        }

        this.hot.runHooks('afterGetRowHeaderRenderers', headerRenderers);
        this.#rowHeadersCount = headerRenderers.length;

        if (this.hot.getSettings().ariaTags) {
          this.#syncAriaColcount();
        }

        return headerRenderers;
      },
      columnHeaders: () => {
        const headerRenderers = [];

        if (this.hot.hasColHeaders()) {
          headerRenderers.push((renderedColumnIndex: number, TH: HTMLTableCellElement) => {
            // TODO: Some helper may be needed.
            // We perform translation for columns indexes (without column headers).
            const visualColumnsIndex = renderedColumnIndex >= 0 ?
              this.hot.columnIndexMapper.getVisualFromRenderableIndex(renderedColumnIndex) : renderedColumnIndex;

            this.appendColHeader(visualColumnsIndex!, TH);
          });
        }

        this.hot.runHooks('afterGetColumnHeaderRenderers', headerRenderers);
        this.#columnHeadersCount = headerRenderers.length;

        return headerRenderers;
      },
      columnWidth: (renderedColumnIndex: number) => {
        const visualIndex = this.hot.columnIndexMapper.getVisualFromRenderableIndex(renderedColumnIndex);

        // It's not a bug that we can't find visual index for some handled by method indexes. The function is called also
        // for indexes that are not displayed (indexes that are beyond the grid's boundaries), i.e. when `fixedColumnsStart` > `startCols` (wrong config?) or
        // scrolling and dataset is empty (scroll should handle that?).
        return this.hot.getColWidth(visualIndex === null ? renderedColumnIndex : visualIndex);
      },
      rowHeight: (renderedRowIndex: number) => {
        const visualIndex = this.hot.rowIndexMapper.getVisualFromRenderableIndex(renderedRowIndex);

        return this.hot.getRowHeight(visualIndex === null ? renderedRowIndex : visualIndex);
      },
      rowHeightByOverlayName: (renderedRowIndex: number, overlayType: string) => {
        const visualIndex = this.hot.rowIndexMapper.getVisualFromRenderableIndex(renderedRowIndex);
        const visualRowIndex = visualIndex === null ? renderedRowIndex : visualIndex;

        return this.hot.runHooks('modifyRowHeightByOverlayName',
          this.hot.getRowHeight(visualRowIndex), visualRowIndex, overlayType);
      },
      rowHeightsUniform: () => {
        const { rowHeights, minRowHeights } = this.hot.getSettings();

        return isUniformSizeSetting(rowHeights) && isUniformSizeSetting(minRowHeights) &&
          !this.hot.hasHook('modifyRowHeight');
      },
      rowHeightMode: (this.#resolvedRowHeightMode = this.#resolveRowHeightMode()),
      columnWidthsUniform: () => {
        return isUniformSizeSetting(this.hot.getSettings().colWidths) &&
          !this.hot.hasHook('modifyColWidth');
      },
      shouldPaintCell: (
        renderedRowIndex: number, renderedColumnIndex: number, TD: HTMLTableCellElement, band: string,
        stableBand: string | null,
      ) => this.#cellPainter.shouldPaint(renderedRowIndex, renderedColumnIndex, TD, band, stableBand),
      cellRenderer: (renderedRowIndex: number, renderedColumnIndex: number, TD: HTMLTableCellElement) => {
        this.#cellPainter.paint(renderedRowIndex, renderedColumnIndex, TD);
      },
      renderEpoch: () => this.hot.renderChangeTracker.epoch,
      selections: this.hot.selection.highlight,
      hideBorderOnMouseDownOver: () => this.settings.fragmentSelection,
      onWindowResize: () => {
        if (this.hot && !this.hot.isDestroyed) {
          this.hot.refreshDimensions();
        }
      },
      onContainerElementResize: () => {
        if (this.hot && !this.hot.isDestroyed && isVisible(this.hot.rootElement)) {
          this.hot.refreshDimensions();
        }
      },
      onCellMouseDown: (
        event: MouseEvent, coords: {row: number, col: number}, TD: HTMLTableCellElement, wt: WalkontableInstance
      ) => {
        const visualCoords = this.translateFromRenderableToVisualCoords(coords);
        const controller = {
          row: false,
          column: false,
          cell: false
        };

        this.hot.listen();

        this.activeWt = wt;
        this.#mouseDown = true;
        this.#mouseDownLastPos = { row: event.clientX, col: event.clientY };
        this.#rangeDragCancelled = false;
        this.hot._getDragController().cancelOwner(this, 'replaced');

        this.hot.runHooks('beforeOnCellMouseDown', event, visualCoords, TD, controller);

        if (isImmediatePropagationStopped(event)) {
          return;
        }

        handleMouseEvent(event, {
          coords: visualCoords,
          selection: this.hot.selection,
          controller,
          cellCoordsFactory: (row: number, column: number) => this.hot._createCellCoords(row, column),
        });

        // The click closed the editor, and a listener of that save destroyed the grid.
        if (this.hot.isDestroyed) {
          return;
        }

        this.hot.runHooks('afterOnCellMouseDown', event, visualCoords, TD);
        this.activeWt = this._wt;
        this.#pressRangeDrag(event);
      },
      onCellContextMenu: (
        event: MouseEvent, coords: {row: number, col: number}, TD: HTMLTableCellElement, wt: WalkontableInstance
      ) => {
        const visualCoords = this.translateFromRenderableToVisualCoords(coords);

        this.activeWt = wt;
        this.#mouseDown = false;

        if (this.hot.selection.isInProgress()) {
          this.hot.selection.finish();
        }

        this.hot.runHooks('beforeOnCellContextMenu', event, visualCoords, TD);

        if (isImmediatePropagationStopped(event)) {
          return;
        }

        this.hot.runHooks('afterOnCellContextMenu', event, visualCoords, TD);

        this.activeWt = this._wt;
      },
      onCellMouseOut: (
        event: MouseEvent, coords: {row: number, col: number}, TD: HTMLTableCellElement, wt: WalkontableInstance
      ) => {
        const visualCoords = this.translateFromRenderableToVisualCoords(coords);

        this.activeWt = wt;
        this.hot.runHooks('beforeOnCellMouseOut', event, visualCoords, TD);

        if (isImmediatePropagationStopped(event)) {
          return;
        }

        this.hot.runHooks('afterOnCellMouseOut', event, visualCoords, TD);
        this.activeWt = this._wt;
      },
      onCellMouseOver: (
        event: MouseEvent, coords: {row: number, col: number}, TD: HTMLTableCellElement, wt: WalkontableInstance
      ) => {
        const visualCoords = this.translateFromRenderableToVisualCoords(coords);
        const controller = {
          row: false,
          column: false,
          cell: false
        };

        this.activeWt = wt;
        this.hot.runHooks('beforeOnCellMouseOver', event, visualCoords, TD, controller);

        if (isImmediatePropagationStopped(event)) {
          return;
        }

        // Ignore mouseover events when the mouse has not moved. This solves an issue (#dev-1479) where
        // column resizing triggered by the long text in the cell causes the mouseover event to be fired,
        // thus selecting multiple cells with no user intention.
        if (
          this.#mouseDown &&
          !this.hot._getDragController().isPressCancelled() &&
          (
            !this.#mouseDownLastPos ||
            this.#mouseDownLastPos.row !== event.clientX ||
            this.#mouseDownLastPos.col !== event.clientY
          )
        ) {
          this.#rangeDrag?.move(event);
          handleMouseEvent(event, {
            coords: visualCoords,
            selection: this.hot.selection,
            controller,
            cellCoordsFactory: (row: number, column: number) => this.hot._createCellCoords(row, column),
          });
        }

        this.hot.runHooks('afterOnCellMouseOver', event, visualCoords, TD);
        this.activeWt = this._wt;
        this.#mouseDownLastPos = null;
      },
      onCellMouseOverOutside: (
        event: MouseEvent, coords: {row: number, col: number}, TD: HTMLTableCellElement, wt: WalkontableInstance
      ) => {
        const visualCoords = this.translateFromRenderableToVisualCoords(coords);
        const controller = {
          row: false,
          column: false,
          cell: false
        };

        this.activeWt = wt;
        this.hot.runHooks('beforeOnCellMouseOverOutside', event, visualCoords, TD, controller);

        if (isImmediatePropagationStopped(event)) {
          return;
        }

        this.#rangeDrag?.move(event);

        if (!this.#rangeDragCancelled && !this.hot._getDragController().isPressCancelled()) {
          handleMouseEvent(event, {
            coords: visualCoords,
            selection: this.hot.selection,
            controller,
            cellCoordsFactory: (row: number, column: number) => this.hot._createCellCoords(row, column),
          });
        }

        this.hot.runHooks('afterOnCellMouseOverOutside', event, visualCoords, TD);
        this.activeWt = this._wt;
        this.#mouseDownLastPos = null;
      },
      onCellMouseUp: (
        event: MouseEvent, coords: {row: number, col: number}, TD: HTMLTableCellElement, wt: WalkontableInstance
      ) => {
        const visualCoords = this.translateFromRenderableToVisualCoords(coords);

        this.activeWt = wt;
        this.hot.runHooks('beforeOnCellMouseUp', event, visualCoords, TD);

        // TODO: The second condition check is a workaround. Callback corresponding the method `updateSettings`
        // disable plugin and enable it again. Disabling plugin closes the menu. Thus, calling the
        // `updateSettings` in a body of any callback executed right after some context-menu action
        // breaks the table (#7231).
        if (isImmediatePropagationStopped(event) || this.hot.isDestroyed) {
          return;
        }

        handleMouseEvent(event, {
          coords: visualCoords,
          selection: this.hot.selection,
          cellRangeMapper: resolveWithInstance(this.hot, 'cellRangeMapper'),
        });

        this.hot.runHooks('afterOnCellMouseUp', event, visualCoords, TD);
        this.activeWt = this._wt;
      },
      onCellCornerMouseDown: (event: MouseEvent) => {
        event.preventDefault();
        this.hot.runHooks('afterOnCellCornerMouseDown', event);
      },
      onCellCornerDblClick: (event: MouseEvent) => {
        event.preventDefault();
        this.hot.runHooks('afterOnCellCornerDblClick', event);
      },
      onSelectionHandleMouseDown: (event: MouseEvent, edge: 'top' | 'bottom' | 'start' | 'end') => {
        this.hot.runHooks('afterOnSelectionHandleMouseDown', event, edge);
      },
      onSelectionEdgeMouseDown: (event: MouseEvent, edge: 'top' | 'bottom' | 'start' | 'end') => {
        this.hot.runHooks('afterOnSelectionEdgeMouseDown', event, edge);
      },
      beforeDraw: (force: boolean, skipRender: boolean) => this.beforeRender(force, skipRender),
      onDraw: (force: boolean) => this.afterRender(force),
      onBeforeViewportScrollVertically: (renderableRow: number, snapping: string) => {
        const rowMapper = this.hot.rowIndexMapper;
        const areColumnHeadersSelected = renderableRow < 0;
        let visualRow = renderableRow;

        if (!areColumnHeadersSelected) {
          const mappedRow = rowMapper.getVisualFromRenderableIndex(renderableRow);

          // for an empty data return index as is
          if (mappedRow === null) {
            return renderableRow;
          }
          visualRow = mappedRow;
        }

        visualRow = this.hot.runHooks<number>('beforeViewportScrollVertically', visualRow, snapping);
        this.hot.runHooks('beforeViewportScroll');

        if (!areColumnHeadersSelected) {
          return rowMapper.getRenderableFromVisualIndex(visualRow);
        }

        return visualRow;
      },
      onBeforeViewportScrollHorizontally: (renderableColumn: number, snapping: string) => {
        const columnMapper = this.hot.columnIndexMapper;
        const areRowHeadersSelected = renderableColumn < 0;
        let visualColumn = renderableColumn;

        if (!areRowHeadersSelected) {
          const mappedColumn = columnMapper.getVisualFromRenderableIndex(renderableColumn);

          // for an empty data return index as is
          if (mappedColumn === null) {
            return renderableColumn;
          }
          visualColumn = mappedColumn;
        }

        visualColumn = this.hot.runHooks<number>('beforeViewportScrollHorizontally', visualColumn, snapping);
        this.hot.runHooks('beforeViewportScroll');

        if (!areRowHeadersSelected) {
          return columnMapper.getRenderableFromVisualIndex(visualColumn);
        }

        return visualColumn;
      },
      onScrollVertically: () => {
        this.hot.runHooks('afterScrollVertically');
        this.hot.runHooks('afterScroll');
      },
      onScrollHorizontally: () => {
        this.hot.runHooks('afterScrollHorizontally');
        this.hot.runHooks('afterScroll');
      },
      onBeforeRemoveCellClassNames: () => this.hot.runHooks('beforeRemoveCellClassNames'),
      onBeforeHighlightingRowHeader: (
        renderableRow: number, headerLevel: number, highlightMeta: Record<string, unknown>
      ) => {
        const rowMapper = this.hot.rowIndexMapper;
        const areColumnHeadersSelected = renderableRow < 0;
        let visualRow = renderableRow;

        if (!areColumnHeadersSelected) {
          visualRow = rowMapper.getVisualFromRenderableIndex(renderableRow) ?? renderableRow;
        }

        const newVisualRow = this.hot
          .runHooks<number>('beforeHighlightingRowHeader', visualRow, headerLevel, highlightMeta);

        if (!areColumnHeadersSelected) {
          return rowMapper.getRenderableFromVisualIndex(rowMapper.getNearestNotHiddenIndex(newVisualRow, 1)!);
        }

        return newVisualRow;
      },
      hasColumnHeaderStarts: () => this.#columnHeaderStartResolver !== null,
      columnHeaderStart: (headerLevel: number, renderableColumn: number) =>
        this.#resolveColumnHeaderStart(headerLevel, renderableColumn),
      onBeforeHighlightingColumnHeader: (
        renderableColumn: number, headerLevel: number, highlightMeta: Record<string, unknown>
      ) => {
        const columnMapper = this.hot.columnIndexMapper;
        const areRowHeadersSelected = renderableColumn < 0;
        let visualColumn = renderableColumn;

        if (!areRowHeadersSelected) {
          visualColumn = columnMapper.getVisualFromRenderableIndex(renderableColumn) ?? renderableColumn;
        }

        const newVisualColumn = this.hot
          .runHooks<number>('beforeHighlightingColumnHeader', visualColumn, headerLevel, highlightMeta);

        if (!areRowHeadersSelected) {
          return columnMapper.getRenderableFromVisualIndex(columnMapper.getNearestNotHiddenIndex(newVisualColumn, 1)!);
        }

        return newVisualColumn;
      },
      onAfterDrawSelection: (currentRow: number, currentColumn: number, layerLevel: number) => {
        // Asked once per selected cell per draw, so the hook system is entered only when it has to be.
        if (!this.hot.hasHook('afterDrawSelection')) {
          return undefined;
        }

        let cornersOfSelection;
        const [visualRowIndex, visualColumnIndex] =
          this.translateFromRenderableToVisualIndex(currentRow, currentColumn);
        const selectedRange = this.hot.selection.getSelectedRange();
        const selectionRangeSize = selectedRange.size();

        if (selectionRangeSize > 0) {
          const selectionForLayer = selectedRange.peekByIndex(layerLevel ?? 0);

          cornersOfSelection = [
            selectionForLayer!.from.row, selectionForLayer!.from.col,
            selectionForLayer!.to.row, selectionForLayer!.to.col
          ];
        }

        return this.hot.runHooks('afterDrawSelection',
          visualRowIndex, visualColumnIndex, cornersOfSelection, layerLevel);
      },
      onBeforeDrawBorders: (corners: number[], borderClassName: string) => {
        const [startRenderableRow, startRenderableColumn, endRenderableRow, endRenderableColumn] = corners;
        const visualCorners = [
          this.hot.rowIndexMapper.getVisualFromRenderableIndex(startRenderableRow),
          this.hot.columnIndexMapper.getVisualFromRenderableIndex(startRenderableColumn),
          this.hot.rowIndexMapper.getVisualFromRenderableIndex(endRenderableRow),
          this.hot.columnIndexMapper.getVisualFromRenderableIndex(endRenderableColumn),
        ];

        return this.hot.runHooks('beforeDrawBorders', visualCorners, borderClassName);
      },
      onBeforeTouchScroll: () => this.hot.runHooks('beforeTouchScroll'),
      onAfterMomentumScroll: () => this.hot.runHooks('afterMomentumScroll'),
      onModifyRowHeaderWidth: (rowHeaderWidth: number | number[]) =>
        this.hot.runHooks('modifyRowHeaderWidth', rowHeaderWidth),
      onModifyGetCellCoords: (
        renderableRowIndex: number, renderableColumnIndex: number, topmost: boolean, source: string
      ): (number | null)[] | undefined => {
        const rowMapper = this.hot.rowIndexMapper;
        const columnMapper = this.hot.columnIndexMapper;

        // Callback handle also headers. We shouldn't translate them.
        const visualColumnIndex = renderableColumnIndex >= 0 ?
          columnMapper.getVisualFromRenderableIndex(renderableColumnIndex) : renderableColumnIndex;
        const visualRowIndex = renderableRowIndex >= 0 ?
          rowMapper.getVisualFromRenderableIndex(renderableRowIndex) : renderableRowIndex;

        const visualIndexes = this.hot
          .runHooks('modifyGetCellCoords', visualRowIndex, visualColumnIndex, topmost, source);

        if (Array.isArray(visualIndexes)) {
          const [visualRowFrom, visualColumnFrom, visualRowTo, visualColumnTo] =
            visualIndexes as number[];

          // Result of the hook is handled by the Walkontable (renderable indexes).
          return [
            visualRowFrom >= 0 ? rowMapper.getRenderableFromVisualIndex(
              rowMapper.getNearestNotHiddenIndex(visualRowFrom, 1)!) : visualRowFrom,
            visualColumnFrom >= 0 ? columnMapper.getRenderableFromVisualIndex(
              columnMapper.getNearestNotHiddenIndex(visualColumnFrom, 1)!) : visualColumnFrom,
            visualRowTo >= 0 ? rowMapper.getRenderableFromVisualIndex(
              rowMapper.getNearestNotHiddenIndex(visualRowTo, -1)!) : visualRowTo,
            visualColumnTo >= 0 ? columnMapper.getRenderableFromVisualIndex(
              columnMapper.getNearestNotHiddenIndex(visualColumnTo, -1)!) : visualColumnTo
          ];
        }
      },
      onModifyGetCoordsElement: (
        renderableRowIndex: number, renderableColumnIndex: number
      ): (number | null)[] | undefined => {
        const rowMapper = this.hot.rowIndexMapper;
        const columnMapper = this.hot.columnIndexMapper;

        const visualColumnIndex = renderableColumnIndex >= 0 ?
          columnMapper.getVisualFromRenderableIndex(renderableColumnIndex) : renderableColumnIndex;
        const visualRowIndex = renderableRowIndex >= 0 ?
          rowMapper.getVisualFromRenderableIndex(renderableRowIndex) : renderableRowIndex;

        const visualIndexes = this.hot.runHooks('modifyGetCoordsElement', visualRowIndex, visualColumnIndex);

        if (Array.isArray(visualIndexes)) {
          const [visualRow, visualColumn] = visualIndexes as number[];

          return [
            visualRow >= 0 ? rowMapper.getRenderableFromVisualIndex(
              rowMapper.getNearestNotHiddenIndex(visualRow, 1)!) : visualRow,
            visualColumn >= 0 ? columnMapper.getRenderableFromVisualIndex(
              columnMapper.getNearestNotHiddenIndex(visualColumn, 1)!) : visualColumn,
          ];
        }
      },
      viewportRowCalculatorOverride: (calc: RowsCalculationType) => {
        const viewportOffset: number | undefined = this.settings.viewportRowRenderingOffset === 'auto'
          ? 1
          : this.settings.viewportRowRenderingOffset;

        if ((viewportOffset ?? 0) > 0) {
          const renderableRows = this.countRenderableRows();
          const firstRenderedRow = calc.startRow!;
          const lastRenderedRow = calc.endRow!;

          calc.startRow = Math.max(firstRenderedRow - (viewportOffset ?? 0), 0);
          calc.endRow = Math.min(lastRenderedRow + (viewportOffset ?? 0), renderableRows - 1);
        }
        this.hot.runHooks('afterViewportRowCalculatorOverride', calc);
      },
      viewportColumnCalculatorOverride: (calc: ColumnsCalculationType) => {
        const viewportOffset: number | undefined = this.settings.viewportColumnRenderingOffset === 'auto'
          ? 1
          : this.settings.viewportColumnRenderingOffset;

        if ((viewportOffset ?? 0) > 0) {
          const renderableColumns = this.countRenderableColumns();
          const firstRenderedColumn = calc.startColumn!;
          const lastRenderedColumn = calc.endColumn!;

          calc.startColumn = Math.max(firstRenderedColumn - (viewportOffset ?? 0), 0);
          calc.endColumn = Math.min(lastRenderedColumn + (viewportOffset ?? 0), renderableColumns - 1);
        }
        this.hot.runHooks('afterViewportColumnCalculatorOverride', calc);
      },
      // Scoped to this `TableView`, not to `hot.rootElement`: the container outlives `destroy()`, so
      // a component that remounts on the same node would inherit the old instance's warned-keys set
      // and stay silent for the rest of the page.
      rowHeaderWidth: () => resolveHeaderSizeSetting(
        this.settings.rowHeaderWidth, this, 'rowHeaderWidth'
      ),
      columnHeaderHeight: () => {
        const hookHeight = this.hot.runHooks('modifyColumnHeaderHeight');
        // Resolved before the merge below reads it, because that merge only accepts numbers – and
        // before the `levels === 0` shortcut, which returns the value without going through it.
        const configured = resolveHeaderSizeSetting(
          this.settings.columnHeaderHeight, this, 'columnHeaderHeight'
        );
        const hookOmitsBottomBorder = hookHeightOmitsBottomBorder(this.hot, hookHeight);
        const probe = this.renderSizeProbe.columnHeaderHeights;
        // Merge the three provided-height sources per header level: the `columnHeaderHeight` option
        // (scalar or per-level array), the `modifyColumnHeaderHeight` hook (AutoRowSize), and the
        // render-size probe (content-driven headers with no plugin). The engine reads this per level.
        const levels = Math.max(
          Array.isArray(configured) ? configured.length : 0,
          probe.size ? Math.max(...probe.keys()) + 1 : 0,
        );
        // Only AutoRowSize's ghost height omits the bottom gridline. An explicit option, a winning
        // probe, and any other `modifyColumnHeaderHeight` number already include it. Recorded for
        // the band, not added to the value returned here.
        let omitsBottomBorder = false;

        if (levels === 0) {
          omitsBottomBorder = hookOmitsBottomBorder &&
            !(typeof configured === 'number' && configured > 0);

          if (this._wt) {
            this._wt.wtViewport.columnHeaderHeightOmitsBottomBorder = omitsBottomBorder;
          }

          return configured || hookHeight;
        }

        const perLevel: (number | undefined)[] = [];

        for (let level = 0; level < levels; level++) {
          const configuredAtLevel = Array.isArray(configured) ? configured[level] : configured;
          // The explicit `columnHeaderHeight` option takes precedence over the
          // `modifyColumnHeaderHeight` hook (the legacy `option || hook` semantics — an explicit
          // option caps the header and the hook must not override it). The render-size probe may
          // still grow the header past that when the actual header content is taller, replacing the
          // old oversized-header DOM measurement.
          let base;
          let fromHook = false;

          if (typeof configuredAtLevel === 'number') {
            base = configuredAtLevel;
          } else if (typeof hookHeight === 'number') {
            base = hookHeight;
            fromHook = hookOmitsBottomBorder;
          }

          const probeAtLevel = probe.get(level);

          if (typeof probeAtLevel === 'number' && !(typeof base === 'number' && base >= probeAtLevel)) {
            fromHook = false;
          }

          if (level === 0) {
            omitsBottomBorder = fromHook;
          }

          const candidates: number[] = [];

          if (typeof base === 'number') {
            candidates.push(base);
          }
          if (typeof probeAtLevel === 'number') {
            candidates.push(probeAtLevel);
          }

          perLevel[level] = candidates.length ? Math.max(...candidates) : undefined;
        }

        if (this._wt) {
          this._wt.wtViewport.columnHeaderHeightOmitsBottomBorder = omitsBottomBorder;
        }

        return perLevel;
      },
      stylesHandler: () => {
        return this.hot.stylesHandler;
      }
    };

    this.hot.runHooks('beforeInitWalkontable', walkontableConfig);

    this._wt = new Walkontable(walkontableConfig) as unknown as WalkontableInstance;
    this.activeWt = this._wt;

    const spreader = this._wt.wtTable.spreader;

    if (this.isStickyPanesActive()) {
      // SPIKE
      (spreader as HTMLElement).dataset.htSticky =
        `${(this.settings as unknown as Record<string, unknown>).stickyPanesLayout ?? 3}`;
      this.hot.rootElement.classList.add('htStickyPanes');
    }
    // We have to cache width and height after Walkontable initialization.
    const { width, height } = this.hot.rootElement.getBoundingClientRect();

    this.setLastSize(width, height);

    this.eventManager.addEventListener(spreader, 'mousedown', (event) => {
      // right mouse button exactly on spreader means right click on the right hand side of vertical scrollbar
      if (event.target === spreader && (event as MouseEvent).which === 3) {
        event.stopPropagation();
      }
    });

    this.eventManager.addEventListener(spreader, 'contextmenu', (event) => {
      // right mouse button exactly on spreader means right click on the right hand side of vertical scrollbar
      if (event.target === spreader && (event as MouseEvent).which === 3) {
        event.stopPropagation();
      }
    });

    this.eventManager.addEventListener(this.hot.rootDocument.documentElement, 'click', () => {
      if (this.settings.observeDOMVisibility) {
        if (this._wt.drawInterrupted) {
          this.hot.render();
        }
      }
    });
  }

  /**
   * Checks if it's possible to create text selection in element.
   *
   * @private
   * @param {HTMLElement} el The element to check.
   * @returns {boolean}
   */
  isTextSelectionAllowed(el: HTMLElement) {
    if (isInput(el)) {
      return true;
    }

    const isSelectableArea = this.#isSelectableTableArea(el);

    if (this.settings.fragmentSelection === true && isSelectableArea) {
      return true;
    }

    const isSingleCell = this.hot.getSelectedRangeActive()?.isSingleCell() ?? false;

    if (this.settings.fragmentSelection === 'cell' && isSingleCell && isSelectableArea) {
      return true;
    }

    if (!this.settings.fragmentSelection && this.isCellEdited() && isSingleCell) {
      return true;
    }

    return false;
  }

  /**
   * Turns a position among the scrolled rows, given as a sum of row heights, into the position where the browser
   * draws it, measured from the top of the table. The two differ only in a grid taller than the tallest element
   * the browser allows.
   *
   * @param {number} rowPosition The sum of the heights above the position, the column headers included.
   * @returns {number}
   */
  getDrawnRowPosition(rowPosition: number): number {
    return this._wt.wtOverlays.topOverlay.getPositionInHider(rowPosition);
  }

  /**
   * Resolves the Walkontable instance that renders the given element: the overlay clone that owns
   * it, or the master instance when the element sits outside every clone.
   *
   * @param {HTMLElement} el The element to resolve.
   * @returns {Walkontable}
   */
  #getOwningWt(el: HTMLElement) {
    return this._wt.wtOverlays.getParentOverlay(el) ?? this._wt;
  }

  /**
   * Resolves the table whose rendered area holds the given element, or `null` when the element sits
   * outside every table — the grid's own scrollbars and padding, or the page around it.
   *
   * A frozen cell lives in an overlay clone, which is a sibling of the master table rather than its
   * descendant, so the owning table has to be resolved before anything can be asked about the
   * element — testing against the master alone rejects every cell in a frozen row, frozen column, or
   * corner (#4980).
   *
   * Matching is by rendered area rather than by `TABLE`, because a table renders more than its
   * cells: the selection borders are appended to the spreader beside it. `getParentOverlay` misses
   * those and reports a frozen area's borders as the master's, which is wrong in both directions —
   * the border reads as unselectable, and as a different overlay from the cells it sits between.
   *
   * @param {HTMLElement} el The element to resolve.
   * @returns {Walkontable|null}
   */
  #getRenderingWt(el: HTMLElement) {
    const overlay = this._wt.wtOverlays.getParentOverlayByRenderedArea(el);

    if (overlay !== null) {
      return overlay;
    }

    return isChildOf(el, this._wt.wtTable.spreader) ? this._wt : null;
  }

  /**
   * Checks whether the element belongs to the selectable area of the table that renders it.
   *
   * Everything that table renders counts, not just the cells. A multi-cell drag passes over the
   * selection borders, and rejecting one cancels a selection that is still inside the same area —
   * which is exactly what `fragmentSelection: true` exists to allow. Headers are the one exception:
   * column headers sit in the THEAD and row headers are `TH` elements inside the TBODY's own rows,
   * and every grid with headers renders them into a clone, so allowing them here would make header
   * labels selectable on any grid that has headers at all, frozen or not.
   *
   * @param {HTMLElement} el The element to check.
   * @returns {boolean}
   */
  #isSelectableTableArea(el: HTMLElement) {
    const wt = this.#getRenderingWt(el);

    if (wt === null) {
      return false;
    }

    // The spreader bounds the walk. `closest` runs past an `until` that is not an ancestor, and
    // would then leave the grid entirely and match a `TH` on the host page.
    return closest(el, ['TH'], wt.wtTable.spreader) === null;
  }

  /**
   * Checks whether the pointer has moved out of the overlay the current text selection started in.
   *
   * Each frozen area is rendered as a separate table, and those tables sit next to the master table
   * in the DOM in an order that does not follow the visual layout. A native selection range that
   * spans two of them therefore picks up cells the pointer never crossed, so a selection is confined
   * to the overlay it began in.
   *
   * @param {HTMLElement} el The element currently under the pointer.
   * @returns {boolean}
   */
  #hasLeftTextSelectionOverlay(el: HTMLElement) {
    return this.#getRenderingOverlayName(el) !== this.#textSelectionOverlay;
  }

  /**
   * Names the overlay whose rendered area holds the given element, or `null` when it sits outside
   * every table.
   *
   * This is not `getElementOverlayName`, which resolves by `TABLE` and so reports a frozen area's
   * selection borders as the master's. Naming a border differently from the cells it sits between
   * would read as leaving the overlay and cancel a drag that never left it.
   *
   * @param {HTMLElement} el The element to name.
   * @returns {string|null}
   */
  #getRenderingOverlayName(el: HTMLElement) {
    return this.#getRenderingWt(el)?.wtTable.name ?? null;
  }

  /**
   * Checks if user's been called mousedown.
   *
   * @private
   * @returns {boolean}
   */
  isMouseDown() {
    return this.#mouseDown;
  }

  /**
   * Checks if a mouse event is a synthetic event generated by the browser
   * after a touch interaction. On Android, the browser fires mousedown,
   * mouseup, and click events after every touchend. These must be ignored
   * to prevent the outside-click handler from closing editors.
   *
   * Uses `sourceCapabilities.firesTouchEvents` (Chrome/Blink) when available,
   * falls back to the `#recentTouchEnd` flag for other browsers (Firefox, Safari).
   *
   * @param {Event} event The mouse event to check.
   * @returns {boolean}
   */
  #isSyntheticMouseEvent(event: Event): boolean {
    return getMouseEventTouchOrigin(event) ?? this.#recentTouchEnd;
  }

  /**
   * Checks whether the event path points into the grid. The path counts as internal when it
   * contains the grid's root element, its portal element, or the open editor's
   * `preventCloseElement` – the element an editor renders outside its own container, which the
   * grid counts as a part of the editor (see `#getActiveEditorSurface()`). A complete path (one
   * that crosses shadow boundaries and therefore contains ShadowRoot entries) is trusted as-is
   * – a miss means a genuine outside click, even when the path shares the grid's shadow hosts.
   * Only a filtered path (no ShadowRoot entries) falls back to the shadow host chain check, which
   * matters for sandboxed hosts (e.g. Salesforce Lightning Web Security) that collapse paths
   * observed at the document level to the visible host chain, hiding the grid internals.
   *
   * The editor-surface test is NOT redundant with `editorFactory`'s own `mousedown`
   * `stopPropagation` listener, which never reaches this handler for the shapes it covers. That
   * listener is wired exactly once, immediately after the editor's `init`/`afterInit` returns, so
   * it does not exist at all for a `preventCloseElement` assigned later in `beforeOpen`/`afterOpen`
   * (both documented hooks), nor for an editor that rebuilds its picker element on every open –
   * the listener then stays bound to a detached node. This branch is the only mousedown-side
   * protection in both cases, so do not remove it as duplicated work.
   *
   * Known limitation: the shadow-host fallback below is keyed on the ROOT element's host chain, so
   * it covers a surface living in the grid's own shadow tree but not one in a different shadow tree
   * under a path-filtering host. Unverified and unreachable without such a host, so no guard is
   * written for it – the focus-side test (`#isFocusWithinEditorSurface()`) is what carries the
   * reported case.
   *
   * @param {EventTarget[]} eventPath The event propagation path (`event.composedPath()`).
   * @private
   * @returns {boolean}
   */
  #isPathWithinGrid(eventPath: EventTarget[]): boolean {
    const { rootElement, rootPortalElement } = this.hot;

    if (eventPath.includes(rootElement) ||
        (!!rootPortalElement && eventPath.includes(rootPortalElement))) {
      return true;
    }

    // Resolved only after the two checks above have failed, so the common path (a press inside the
    // grid) still costs two `includes` and nothing else. Must stay ABOVE the ShadowRoot bail-out: a
    // complete path that crosses shadow boundaries can carry the surface, and bailing first would
    // read that as an outside click.
    const editorSurface = this.#getActiveEditorSurface();

    if (editorSurface !== null && eventPath.includes(editorSurface)) {
      return true;
    }

    if (eventPath.some(entry => isShadowRoot(entry))) {
      return false;
    }

    return getShadowHostChain(rootElement).some(host => eventPath.includes(host));
  }

  /**
   * Reads the OPEN editor's `preventCloseElement` - the element it renders outside its own
   * container (a dropdown, popover or third-party picker appended to the document body). The grid
   * counts that element and its subtree as a part of the editor.
   *
   * Gated on `isOpened()` on purpose. `getActiveEditor()` also answers for an editor that is merely
   * PREPARED (`prepareEditor()` runs on every cell selection), and editor instances are cached per
   * class per grid – so a picker parked in the document body by an earlier edit would otherwise
   * suppress genuine outside clicks for the rest of the instance's life.
   *
   * @private
   * @returns {HTMLElement|null}
   */
  #getActiveEditorSurface(): HTMLElement | null {
    const editor = this.hot.getActiveEditor();

    if (!editor?.isOpened() || !isHTMLElement(editor.preventCloseElement)) {
      return null;
    }

    // A surface that CONTAINS the grid is refused rather than honored. A picker library that hands
    // back its root instead of its popup makes `document.body` an easy value to assign, and taking
    // it at face value would make every click on the page count as a click inside the grid – the
    // outside-click deselect would stop working for as long as that editor is open, with nothing
    // visible to blame it on. The option names an element the editor renders OUTSIDE its container,
    // so an ancestor of the grid can never be a legitimate answer.
    //
    // Refusing it here does NOT unbind `editorFactory`'s own `mousedown` `stopPropagation`, which
    // is already attached to whatever the editor named. On an ancestor of the grid that listener
    // swallows every `mousedown` on the page before this handler sees it (measured: the document
    // listener does not fire at all while such a surface is set), so the edit ends on the `mouseup`
    // path instead - the press blurs the editor's input, `hasBrowserFocus()` goes false, and the
    // second clause of `isFocusLostToOutside` carries it. Outside clicks therefore keep closing the
    // editor, one event later than usual.
    //
    // Walked from the ROOT upwards with `closest()`, not `surface.contains(rootElement)`, for the
    // same reason `#isFocusWithinEditorSurface()` does: `contains()` stops at a shadow boundary. A
    // grid rendered inside a shadow root is not a `contains()` descendant of anything outside that
    // root, so `document.body.contains(rootElement)` reads `false` there and the ancestor would be
    // honored – while `composedPath()` still carries it on every click, which is precisely the
    // failure this guard exists to prevent.
    if (closest(this.hot.rootElement, [editor.preventCloseElement]) !== null) {
      warnOnce(
        this.hot.rootElement,
        'TableView.preventCloseElementContainsGrid',
        'The editor\'s `preventCloseElement` contains the grid, so it cannot be told apart from ' +
        'the page. Assign the picker\'s own popup element instead of an ancestor of the grid. The ' +
        'element is ignored, and clicks outside the grid keep closing the editor.'
      );

      return null;
    }

    return editor.preventCloseElement;
  }

  /**
   * Decides whether the focused input belongs to the page rather than to the grid.
   *
   * `isOutsideInput()` answers that question from the `data-hot-input` stamp alone, which the grid
   * puts on the inputs it builds itself (the text editor's textarea, the select editor's `select`,
   * the filters and pagination controls). An editor supplied by a user - the React and Angular
   * component editors, and every hand-written native one (which is how a Vue editor is written,
   * that wrapper having no component-editor API) - renders a plain `<input>` with no stamp, and
   * the raw helper then reads it as a page input while it holds the focus. On the
   * document's `mouseup` that verdict is what unlistens the grid, and `unlisten()` blocks EVERY
   * `table`-scoped shortcut context (see the `handleEvent` callback in `core.ts`), the `editor`
   * one included - so the editor loses its own Enter, Escape and Tab (DEV-2787). A LEFT press
   * hides how bad that is: the focus scope manager re-listens on the `click` that closes the
   * gesture, so the grid is deaf only between the two events. A RIGHT press ends in `contextmenu`
   * and no `click`, and the grid then stays deaf for the rest of the edit.
   *
   * The stamp is therefore treated as one of two ways to prove ownership, containment being the
   * other, and `isOutsideInput()` itself is left alone: it has four other call sites, and
   * `FocusGridManager#focusCell()` BLURS the element it answers `true` for, so widening the helper
   * would blur a component editor's field on every selection change.
   *
   * Answering `false` also takes the early return above, which skips the `outsideClickDeselects`
   * block further down - the same treatment the guard has always given the grid's own stamped
   * textarea. The deselect is unchanged rather than newly suppressed, and the reason is the two
   * guards that block already carries, neither of which depends on where the focus sits: a press
   * OUTSIDE the grid has set `#outsideClickHandled` on the `mousedown` (that path does its own
   * deselect or `destroyEditor()`), which this handler reads as `wasOutsideClickHandled`; and a
   * press INSIDE the grid fails the block's `!#isPathWithinGrid(eventPath)` test. Unlisten, not
   * the deselect, is what this predicate is written for.
   *
   * @private
   * @param {HTMLElement|null} element The deepest reachable focused element.
   * @param {boolean} isFocusInEditorSurface Whether that element sits inside the open editor's
   *                                         `preventCloseElement` subtree. Passed in rather than
   *                                         resolved here because the caller needs the same answer
   *                                         for its own focus verdict.
   * @param {HTMLElement[]} gridUiRoots The grid's own UI roots, from `#getGridUiRoots()`. Passed
   *                                    in for the same reason: the caller tests the event path
   *                                    against the same list.
   * @returns {boolean}
   */
  #isForeignInput(
    element: HTMLElement | null, isFocusInEditorSurface: boolean, gridUiRoots: HTMLElement[]
  ): boolean {
    if (element === null || !isOutsideInput(element)) {
      return false;
    }

    return !this.#isWithinOpenEditorDom(element, gridUiRoots) && !isFocusInEditorSurface;
  }

  /**
   * Checks whether the given element sits in the grid's own DOM while an editor is OPEN.
   *
   * Gated on the open editor on purpose, and that gate is what keeps the change narrow: an input
   * the grid renders INSIDE a cell must keep counting as the page's. A custom renderer that puts
   * an `<input>` in its TD relies on the grid unlistening while that field holds the focus -
   * otherwise the arrow keys would move the selection while they move the caret - and the
   * checkbox renderer's own `setTimeout(instance.listen)` exists to re-listen after exactly that.
   * With no editor open, none of that changes. With one open, an input inside the grid's own DOM
   * is the grid's, and the grid must keep listening for the editor's sake - whichever root the
   * editor mounted into: `editorFactory` appends the container to `rootPortalElement` for
   * `position: 'portal'` and to `rootElement` otherwise, the React wrapper's editor portal host
   * lives in `rootPortalElement`, and the Angular adapter appends its placeholder to
   * `rootElement`. The test is deliberately not per-cell: it does not try to prove the field
   * belongs to the edited cell, only that it is not the page's.
   *
   * On paper that widens the answer to an unstamped input the grid renders in some OTHER cell - a
   * checkbox renderer's `<input>`, say - while an editor is open elsewhere. Measured, that shape
   * does not occur for a pointer gesture: a press which moves the focus onto another cell's input
   * also changes the selection, and the selection change closes the editor in the same local hook
   * that runs `afterSelection`. That hook skips the close for five selection sources - `'shift'`
   * (the row/column SHIFT an insert or a remove performs), `'refresh'`, `'loadData'`,
   * `'updateData'` and `'deselect'` - and every one of them is data-driven, so none coincides with
   * the press that would have to move the focus. By the time the `mouseup` verdict runs,
   * `isCellEdited()` is already false and this test is never consulted for that input.
   * `tests/e2e/editor-open-checkbox-focus.spec.ts` pins that, and goes red if an editor ever
   * survives the selection change - which is when the widening would start to matter.
   *
   * Walks with `closest()`, not `Node#contains()`, mirroring `#isFocusWithinEditorSurface()`:
   * the element comes from `getDeepActiveElement()`, which reaches into shadow roots, while
   * `contains()` stops at a shadow boundary - so an editor rendering its field inside a web
   * component would read as outside the grid. No spec discriminates the two (the fixture's
   * `host=shadow` variant puts the GRID in a shadow root, which a plain parent walk still
   * covers), so treat the choice as convention rather than as pinned behavior.
   *
   * @private
   * @param {HTMLElement} element The deepest reachable focused element.
   * @param {HTMLElement[]} gridUiRoots The grid's own UI roots, from `#getGridUiRoots()`.
   * @returns {boolean}
   */
  #isWithinOpenEditorDom(element: HTMLElement, gridUiRoots: HTMLElement[]): boolean {
    if (!this.isCellEdited()) {
      return false;
    }

    return closest(element, gridUiRoots) !== null;
  }

  /**
   * The elements that hold the grid's own UI: the root wrapper (the grid, plus whatever a plugin
   * renders into its layout slots and overlay layer) and the portal layer (menus, dialogs, every
   * `position: 'portal'` editor container, the React wrapper's editor portal host).
   *
   * Shared by the two `mouseup` tests that ask "is this the grid's own UI" of an element or an
   * event path. It is NOT the only copy: `FocusGridManager` builds the same pair, with the same
   * `rootWrapperElement ?? rootElement` fallback and the same `isHTMLElement` filter, to bind its
   * `focusin`/`focusout` listeners - and `isForeignFocusTarget()`/`hasBrowserFocus()`, which
   * answer the other half of this same verdict, read from that copy. A new mount root has to be
   * added in both places, and the two drifting apart would split the verdict against itself.
   *
   * Deliberately NOT shared with `#isPathWithinGrid()`, which tests a different list -
   * `rootElement` rather than the wrapper, plus the open editor's surface - and folding the two
   * together would change what that method accepts.
   *
   * @private
   * @returns {HTMLElement[]}
   */
  #getGridUiRoots(): HTMLElement[] {
    const { rootElement, rootWrapperElement, rootPortalElement } = this.hot;

    return [rootWrapperElement ?? rootElement, rootPortalElement].filter(root => isHTMLElement(root));
  }

  /**
   * Checks whether the browser focus sits inside the open editor's `preventCloseElement` subtree.
   *
   * `FocusGridManager#isForeignFocusTarget()` answers `true` for anything outside the grid's root,
   * which such an element is by definition – so without this test, opening a picker that takes the
   * focus (flatpickr moves it into its calendar) makes the next `mouseup` anywhere read as a focus
   * loss to the outside and deselect the cell, committing the editor's pre-edit value.
   *
   * Walks with `closest()`, not `Node#contains()`. The element comes from `getDeepActiveElement()`,
   * which reaches into shadow roots, while `contains()` stops at a shadow boundary – so a picker
   * built as a web component would put the focus on a node inside its own shadow root and read as
   * outside the surface, reproducing this defect with a different picker library. `closest()`
   * follows `.host` across those boundaries.
   *
   * @private
   * @param {HTMLElement|null} element The deepest reachable focused element.
   * @returns {boolean}
   */
  #isFocusWithinEditorSurface(element: HTMLElement | null): boolean {
    const surface = this.#getActiveEditorSurface();

    return surface !== null && element !== null && closest(element, [surface]) !== null;
  }

  /**
   * Checks if active cell is editing.
   *
   * @private
   * @returns {boolean}
   */
  isCellEdited() {
    const activeEditor = this.hot.getActiveEditor();

    return activeEditor?.isOpened();
  }

  /**
   * `beforeDraw` callback.
   *
   * @private
   * @param {boolean} force If `true` rendering was triggered by a change of settings or data or `false` if
   *                        rendering was triggered by scrolling or moving selection.
   * @param {object} skipRender Object with `skipRender` property, if it is set to `true ` the next rendering
   *                            cycle will be skipped.
   */
  beforeRender(force: boolean, skipRender: boolean) {
    if (force) {
      this.hot.runHooks('beforeViewRender', this.hot.forceFullRender, skipRender);
    }
  }

  /**
   * Resolves the frozen counts the grid can draw while `limitFixedToViewport` is on. The columns come first: a
   * horizontal scrollbar that appears after them takes room from the rows, and the next full render sees it.
   * Nothing is measured for an axis with no frozen track.
   *
   * @param {boolean} measureDom `true` after a draw, when the rendered height of a row can be read.
   * @returns {EffectiveFixedCounts | null} `null` when the option is off.
   */
  #resolveEffectiveFixed(measureDom: boolean): EffectiveFixedCounts | null {
    if (!this.settings.limitFixedToViewport) {
      return null;
    }

    const columns = this.#resolveAxisCounts(
      true,
      Number(this.settings.fixedColumnsStart) || 0,
      Math.floor(Number(this.settings.fixedColumnsEnd)) || 0,
      measureDom
    );
    const rows = this.#resolveAxisCounts(
      false,
      Number(this.settings.fixedRowsTop) || 0,
      Number(this.settings.fixedRowsBottom) || 0,
      measureDom
    );

    return { start: columns.leading, end: columns.trailing, top: rows.leading, bottom: rows.trailing };
  }

  /**
   * Resolves the counts of one axis. Nothing is measured for an axis with no frozen track. An axis that is not laid
   * out (a hidden grid, a closed tab, a grid that was never drawn) keeps the configured counts: clamping against a
   * size of 0 would collapse every band, and nothing redraws when the grid is shown. The check is per axis, on the
   * holder, because the workspace measurement falls back to the window size for a hidden grid.
   *
   * @param {boolean} isColumn `true` for the columns, `false` for the rows.
   * @param {number} requestedLeading The configured start columns or top rows.
   * @param {number} requestedTrailing The configured end columns or bottom rows.
   * @param {boolean} measureDom `true` after a draw, when the rendered height of a row can be read.
   * @returns {{ leading: number, trailing: number }}
   */
  #resolveAxisCounts(isColumn: boolean, requestedLeading: number, requestedTrailing: number, measureDom: boolean) {
    const total = isColumn ? this.hot.countCols() : this.hot.countRows();

    if (requestedLeading <= 0 && requestedTrailing <= 0) {
      return { leading: 0, trailing: 0 };
    }

    const holder = this._wt.wtTable.holder;
    const isLaidOut = (isColumn ? holder.clientWidth : holder.clientHeight) > 0;
    const viewportSize = isLaidOut ? this.getFrozenViewportSize(isColumn) : 0;

    if (viewportSize <= 0) {
      const leading = Math.min(Math.max(Math.floor(requestedLeading), 0), total);

      return { leading, trailing: clampFixedColumnsEnd(requestedTrailing, leading, total) };
    }

    return resolveFittingFrozenCounts({
      viewportSize,
      requestedLeading,
      requestedTrailing,
      total,
      getTrackSize: visualIndex => this.getFrozenTrackSize(isColumn, visualIndex, measureDom),
      minScrollableSize: MIN_SCROLLABLE_SIZE,
    });
  }

  /**
   * Stores new effective counts. When they differ from the stored ones, the freeze lines moved, and a cell that sits
   * on one (a merged block that crosses it) must be painted again even where `renderMode` skips unchanged cells.
   *
   * @param {EffectiveFixedCounts | null} next The new counts.
   */
  #setEffectiveFixed(next: EffectiveFixedCounts | null) {
    const moved = !isSameEffectiveFixed(this._effectiveFixed, next);

    this._effectiveFixed = next;

    if (moved) {
      this.hot.markAllCellsChanged();
    }
  }

  /**
   * Brings the memo of the effective frozen counts up to date before a draw. A full render measures again, a
   * scroll-only draw keeps the memo (the viewport did not change size).
   *
   * @param {boolean} isFullRender `true` for a full render.
   */
  #refreshEffectiveFixed(isFullRender: boolean) {
    if (!this.settings.limitFixedToViewport) {
      this._effectiveFixed = null;
      this.#drawnRowHeights.clear();

    } else if (isFullRender || this._effectiveFixed === null) {
      this.#setEffectiveFixed(this.#resolveEffectiveFixed(false));
    }
  }

  /**
   * Drops the row heights that were measured before the browser zoom changed, when it did.
   *
   * Below 100% the cells' border renders wider than the 1px the theme declares, so every row renders taller, and
   * the styles handler sizes rows from that only when the border it cached was already inflated. A grid built at
   * 100% and zoomed out afterwards kept the declared height and every sum of row heights fell short per row: the
   * guideline of `ManualRowMove`, the scroll range, the row-header clone (GitHub #14330). The handler re-reads the
   * border and the root's CSS zoom (WebKit reads the border as 1px at every CSS zoom level) and, when either
   * moved, the row-height cache is dropped here, so the next render measures the rows again.
   * The oversized-row records stay: without `AutoRowSize` nothing else knows the height of a tall row outside the
   * rendered band, and a render measures the rows it draws. The column width cache is left alone too, because a
   * measured width (`AutoColumnSize`) does not depend on the border.
   *
   * A grid nobody can see is skipped. The browser reports the inflated border of a hidden grid, but a row of
   * it renders at no height, so the grid would measure the declared one against the new border and keep it once
   * shown. The next `Core#refreshDimensions()` after the reveal then finds the border moved and refreshes. A grid
   * with a `height` gets that call from the container observer. A grid the window scrolls gets it from the next
   * window resize or from the application.
   *
   * `Core#refreshDimensions()` calls it after the `beforeRefreshDimensions` hook let the resize through and
   * renders when it returns `true`, so a resize that a listener blocked stays blocked.
   *
   * @returns {boolean} `true` when the zoom changed what a row measures, and the caller has to render.
   */
  refreshZoomDependentSizes(): boolean {
    if (!isVisible(this.hot.rootElement) || !this.hot.stylesHandler.refreshZoomDependentValues()) {
      return false;
    }

    this.invalidateRowHeightCache();

    return true;
  }

  /**
   * Renders when a resize of the window changed the counts that fit. A grid that the window scrolls keeps the size of
   * its root when the window is resized (its height follows its content), so `refreshDimensions()` finds no change
   * and does not render, while the room the frozen bands share is the size of the window.
   *
   * `Core#refreshDimensions()` calls it after the `beforeRefreshDimensions` hook let the resize through and when it
   * did not render itself, so a resize that a listener blocked stays blocked.
   */
  renderWhenWindowResizeMovedFixed() {
    if (!this.settings.limitFixedToViewport || !this.hot.view) {
      return;
    }

    const viewport = this._wt.wtViewport;

    if (!viewport.isVerticallyScrollableByWindow() && !viewport.isHorizontallyScrollableByWindow()) {
      return;
    }

    // Outside a render the rendered height of a row must not be read from the DOM: the row filter can be stale
    // (`hideRow()` without a render), and `render()` resolves the counts again anyway.
    if (!isSameEffectiveFixed(this._effectiveFixed, this.#resolveEffectiveFixed(false))) {
      this.hot.render();
    }
  }

  /**
   * Draws once more when the counts measured after a full draw differ from the ones it was drawn with. The first
   * measurement runs before the draw, so it used the default height of a row that was never drawn and the
   * scrollbars of the previous draw. One more pass is enough, and there is never a third: a layout that keeps
   * flipping between two answers stays on the last one.
   *
   * @param {boolean} isFullRender `true` for a full render.
   */
  #redrawOnceWhenEffectiveFixedMoved(isFullRender: boolean) {
    // A draw that a `beforeViewRender` listener cancelled (`skipRender`) rendered nothing, so there is nothing to
    // measure, and drawing again would render what the listener cancelled.
    if (!isFullRender || !this.settings.limitFixedToViewport || !this.#drawRenderedCells) {
      return;
    }

    const next = this.#resolveEffectiveFixed(true);

    if (!isSameEffectiveFixed(this._effectiveFixed, next)) {
      this.#setEffectiveFixed(next);
      this._wt.draw(false);
    }
  }

  /**
   * The row-height mode the options last asked for, as handed to the engine. `syncRowHeightMode()`
   * compares the options' answer with this, not with what the engine holds, so a caller that sets the
   * engine's mode directly (the E2E fixtures do) keeps it until the options ask for a different one.
   *
   * @type {RowHeightMode|Function|null}
   */
  #resolvedRowHeightMode: RowHeightMode | ((renderedRowIndex: number) => RowHeightMode) | null = null;

  /**
   * The row-height mode of one row, by the rendered index the engine asks with. Used when the mode can
   * differ per row, which is the `rowHeights` array and function forms.
   *
   * @param {number} renderedRowIndex The rendered row index.
   * @returns {RowHeightMode}
   */
  #rowHeightModeOfRow = (renderedRowIndex: number): RowHeightMode => {
    const visualIndex = this.hot.rowIndexMapper.getVisualFromRenderableIndex(renderedRowIndex);

    return this.hot._isRowHeightExact(visualIndex === null ? renderedRowIndex : visualIndex) ? 'exact' : 'min';
  };

  /**
   * Resolves the engine's `rowHeightMode` setting from the grid's options. The engine takes a literal
   * when every row shares one mode, which keeps its uniform fast paths (and costs a default grid
   * nothing), and a function of the row only when the mode can differ per row.
   *
   * A row is exact when `rowHeights` gives it a positive height and the AutoRowSize plugin is off; see
   * `Core#_isRowHeightExact`. `minRowHeights` alone is always the floor.
   *
   * @returns {RowHeightMode|Function}
   */
  #resolveRowHeightMode(): RowHeightMode | ((renderedRowIndex: number) => RowHeightMode) {
    const { rowHeights, autoRowSize } = this.hot.getSettings();

    if (isAutoRowSizeOn(autoRowSize) || rowHeights === undefined || rowHeights === null) {
      return 'min';
    }

    // A number and a numeric string give every row the same height, so they give every row the same mode.
    if (typeof rowHeights === 'number' || typeof rowHeights === 'string') {
      return this.hot._isRowHeightExact(0) ? 'exact' : 'min';
    }

    return this.#rowHeightModeOfRow;
  }

  /**
   * Hands the engine the row-height mode the current options ask for, before a draw. A mode that
   * changed drops the row-height cache, because the heights it holds were summed under the old one.
   *
   * `render()` runs it, and so does `updateSettings()` right after the merge: with rendering suspended
   * a scroll still draws, and that draw has to read the new mode next to the new heights.
   */
  syncRowHeightMode() {
    const mode = this.#resolveRowHeightMode();

    if (this.#resolvedRowHeightMode !== mode) {
      this.#resolvedRowHeightMode = mode;
      this._wt.wtSettings.update('rowHeightMode', mode);
      this.invalidateRowHeightCache();
    }
  }

  /**
   * Whether the engine was last told that the AutoRowSize plugin measures the rows (its
   * `externalRowCalculator` setting).
   *
   * @type {boolean}
   */
  #externalRowCalculator = false;

  /**
   * Whether the AutoRowSize plugin measures the rows, so the engine must not measure them itself.
   *
   * @returns {boolean}
   */
  #isAutoRowSizeMeasuring(): boolean {
    const autoRowSize = this.hot.getPlugin('autoRowSize');

    return Boolean(autoRowSize) && autoRowSize.enabled;
  }

  /**
   * Tells the engine who measures the rows, before a draw. `updateSettings()` can turn the AutoRowSize
   * plugin on or off, and the engine read the answer only when it was built: a plugin turned on later left
   * the engine measuring next to it, and a plugin turned off later left nobody measuring, so a row taller
   * than the default no longer grew the scroll range.
   *
   * A change drops every height the engine recorded. The plugin's heights replace them, or the engine
   * starts measuring from nothing.
   *
   * `render()` runs it, and so does `updateSettings()` after its `afterUpdateSettings` hook: with rendering
   * suspended a scroll still draws, and that draw has to know who measures the rows.
   */
  syncExternalRowCalculator() {
    const isExternal = this.#isAutoRowSizeMeasuring();

    if (this.#externalRowCalculator !== isExternal) {
      this.#externalRowCalculator = isExternal;
      this._wt.wtSettings.update('externalRowCalculator', isExternal);
      this._wt.wtViewport.resetAllOversizedRows();
    }
  }

  /**
   * Discards the row heights measured from theme values that were cached while the grid's root
   * element resolved no computed styles, on the first draw that finds them resolvable again.
   *
   * A grid whose theme variables were cached against unresolved styles has an unknown default row
   * height, so every rendered row is recorded oversized at a height it never had, and nothing
   * re-measures those records on its own (DEV-2515 – the theme half of the unrendered-table problem
   * described in `walkontable/AGENTS.md`).
   *
   * The styles handler answers both halves, because it is what cached the values: whether an earlier
   * pass read them against unresolved styles, and whether they resolve now. Gating on the unknown row
   * height instead would wipe the caches on every draw of a page that loads no grid stylesheet at
   * all, where that value never resolves.
   *
   * Runs before `_wt.draw()`, not from the engine's `beforeDraw` setting: that setting fires after
   * `createCalculators()`, so the rendered row band of that very draw would still be built from the
   * heights this drops – the grid renders short for one frame and nothing schedules another draw. The
   * drop stays pending (`#sizesMeasuredWithoutStylesPending`) until a draw has actually rendered the
   * cells and re-measured them, which is what `afterRender` reports; a `beforeViewRender` listener
   * that sets `skipRender` cancels the render, and then nothing takes the row heights again.
   */
  #discardSizesMeasuredWithoutStyles() {
    if (this.hot.stylesHandler.recacheValuesMeasuredWithoutStyles()) {
      this.#sizesMeasuredWithoutStylesPending = true;
    }

    if (!this.#sizesMeasuredWithoutStylesPending) {
      return;
    }

    // `resetAllOversizedRows` already invalidates the row-height cache, so only the width cache is
    // left to drop. `invalidateIndexSizesCache()` would invalidate the row heights a second time, and
    // this is the same pair the engine-side reset performs. Dropping the width cache re-asks
    // `modifyColWidth`, so a width `AutoColumnSize` measured against no layout comes straight back –
    // that is the narrow-container follow-up, not this pass.
    this._wt.wtViewport.resetAllOversizedRows();
    this.invalidateColumnWidthCache();
  }

  /**
   * `afterRender` callback.
   *
   * The engine fires `onDraw` only from a draw that rendered the cell band, which is what spends the
   * pending theme-measurement drop: the sizes it invalidated have just been taken again against the
   * resolved styles (see `#discardSizesMeasuredWithoutStyles`).
   *
   * @private
   * @param {boolean} force If `true` rendering was triggered by a change of settings or data or `false` if
   *                        rendering was triggered by scrolling or moving selection.
   */
  afterRender(force: boolean) {
    this.#sizesMeasuredWithoutStylesPending = false;
    this.#drawRenderedCells = true;

    if (force) {
      // Measure the rendered grid while the DOM is final, before external `afterViewRender` listeners
      // may mutate it.
      this.renderSizeProbe.measure(this._wt);

      // Single-pass header reconcile: the probe has just measured content-driven column-header
      // heights (which the engine no longer measures mid-draw). If a header is taller than one
      // line, re-apply the heights so the overlays match the master. This is a synchronous,
      // hook-free reconcile - it never calls `hot.render()`, so the render-hook counts are unchanged.
      if (this.#hasRaisedColumnHeader()) {
        this._wt.wtOverlays.refreshColumnHeaderHeights();
      }

      this.hot.runHooks('afterViewRender', this.hot.forceFullRender);
    }
  }

  /**
   * Append row header to a TH element.
   *
   * @private
   * @param {number} visualRowIndex The visual row index.
   * @param {HTMLTableHeaderCellElement} TH The table header element.
   */
  appendRowHeader(visualRowIndex: number, TH: HTMLTableCellElement) {
    const container = TH.firstChild as HTMLElement | null;
    const rowHeader = container && hasClass(container, 'relative') ?
      container.querySelector<HTMLElement>('.rowHeader') : null;

    // A wrapper that is not ours, or lost its label element, is emptied so the branch below rebuilds it.
    if (container && !rowHeader) {
      empty(TH);
    }

    if (rowHeader) {
      this.updateCellHeader(rowHeader, visualRowIndex, this.hot.getRowHeader);

    } else {
      const { rootDocument, getRowHeader } = this.hot;
      const div = rootDocument.createElement('div');
      const span = rootDocument.createElement('span');

      div.className = 'relative';
      span.className = 'rowHeader';
      this.updateCellHeader(span, visualRowIndex, getRowHeader);

      div.appendChild(span);
      TH.appendChild(div);
    }

    this.hot.runHooks('afterGetRowHeader', visualRowIndex, TH);
  }

  /**
   * Gets the position of a column header element among the corners of its table: the index of the row
   * header column it sits in, or `-1` when it is not a corner. A corner is one of the row header columns
   * its table draws first in every header row. The rendering engine offsets a corner's negative index by
   * the first rendered column, so in a table scrolled horizontally `afterGetColHeader` gets the corner
   * with the index of the column before the first rendered one. A hook that draws into column headers
   * tells the corner by this position, not by a negative index alone.
   *
   * @private
   * @param {HTMLTableCellElement} TH The table header element.
   * @returns {number}
   */
  getColumnHeaderCornerIndex(TH: HTMLTableCellElement): number {
    const headerRow = TH.parentNode;

    if (!headerRow) {
      return -1;
    }

    for (let index = 0; index < this.#rowHeadersCount; index++) {
      if (headerRow.childNodes[index] === TH) {
        const { wtTable } = this.#getOwningWt(TH);
        const isCorner = headerRow.parentNode === wtTable.THEAD && index < (wtTable.columnFilter?.countTH ?? 0);

        return isCorner ? index : -1;
      }
    }

    return -1;
  }

  /**
   * Checks whether a column header element is a corner. See {@link TableView#getColumnHeaderCornerIndex}.
   *
   * @private
   * @param {HTMLTableCellElement} TH The table header element.
   * @returns {boolean}
   */
  isColumnHeaderCorner(TH: HTMLTableCellElement): boolean {
    return this.getColumnHeaderCornerIndex(TH) >= 0;
  }

  /**
   * Append column header to a TH element.
   *
   * @private
   * @param {number} visualColumnIndex Visual column index.
   * @param {HTMLTableCellElement} TH The table header element.
   * @param {Function} [label] The function that returns the header label.
   * @param {number} [headerLevel=0] The index of header level counting from the top (positive
   *                                 values counting from 0 to N).
   */
  appendColHeader(
    visualColumnIndex: number,
    TH: HTMLTableCellElement,
    label = this.hot.getColHeader,
    headerLevel = 0
  ) {
    const getColumnHeaderClassNames = (): string[] => {
      const metaHeaderClassNames =
        visualColumnIndex >= 0 ?
          this.hot.getColumnMeta(visualColumnIndex).headerClassName :
          null;

      if (!metaHeaderClassNames) {
        return [];
      }

      const classes: string[] = Array.isArray(metaHeaderClassNames)
        ? (metaHeaderClassNames as string[])
        : (metaHeaderClassNames as string).split(' ');

      return classes.flatMap(cls => cls.split(' ')).filter(cls => cls.length > 0);
    };

    const container = TH.firstChild as HTMLElement | null;
    const colHeader = container && hasClass(container, 'relative') ?
      container.querySelector<HTMLElement>('.colHeader') : null;

    // A wrapper that is not ours, or lost its label element, is emptied so the branch below rebuilds it.
    if (container && !colHeader) {
      empty(TH);
    }

    if (container && colHeader) {
      this.updateCellHeader(colHeader, visualColumnIndex, label, headerLevel);

      container.className = '';
      addClass(container, ['relative', ...getColumnHeaderClassNames()]);

    } else {
      const { rootDocument } = this.hot;
      const div = rootDocument.createElement('div');
      const span = rootDocument.createElement('span');
      const classNames = getColumnHeaderClassNames();

      div.classList.add('relative', ...classNames);
      span.className = 'colHeader';

      if (this.settings.ariaTags) {
        setAttribute(div, [A11Y_PRESENTATION()]);
        setAttribute(span, [A11Y_PRESENTATION()]);
      }

      this.updateCellHeader(span, visualColumnIndex, label, headerLevel);

      div.appendChild(span);
      TH.appendChild(div);
    }

    if (!this.#measuringContentColumnHeader) {
      this.hot.runHooks('afterGetColHeader', visualColumnIndex, TH, headerLevel);
    }
  }

  /**
   * Registers the function that answers whether a header's label must be written as text, or removes it
   * with `null`. A label a user typed reaches the header through the value hooks, and the default write
   * parses a label that looks like markup as HTML.
   *
   * @private
   * @param {Function|null} resolver Called with the axis (`'column'` or `'row'`) and the visual index.
   */
  setPlainTextHeaderResolver(resolver: ((axis: 'column' | 'row', visualIndex: number) => boolean) | null) {
    this.#plainTextHeaderResolver = resolver;
  }

  /**
   * Registers the function that answers which visual column the header over a visual column starts in, or
   * removes it with `null`. The accessibility tree reads it to expose a header that spans columns across a
   * freeze line once (`walkontable/overlay/ariaCells.ts`, `readHeaderSpans`). It is not a hook, so no listener
   * of a public hook runs for every header cell on every render.
   *
   * @private
   * @param {Function|null} resolver Called with the header level (`0` is the farthest from the cells) and the
   * visual column.
   */
  setColumnHeaderStartResolver(resolver: ((headerLevel: number, visualColumn: number) => number) | null) {
    this.#columnHeaderStartResolver = resolver;
  }

  /**
   * Answers which renderable column the header over a renderable column starts in, through the registered
   * resolver. A start column that is hidden resolves to the first column of the header that is not.
   *
   * @param {number} headerLevel The header level (`0` is the farthest from the cells).
   * @param {number} renderableColumn The renderable column.
   * @returns {number}
   */
  #resolveColumnHeaderStart(headerLevel: number, renderableColumn: number): number {
    const columnMapper = this.hot.columnIndexMapper;
    const visualColumn = columnMapper.getVisualFromRenderableIndex(renderableColumn);

    if (this.#columnHeaderStartResolver === null || visualColumn === null) {
      return renderableColumn;
    }

    const visualStart = this.#columnHeaderStartResolver(headerLevel, visualColumn);

    if (visualStart === visualColumn) {
      return renderableColumn;
    }

    const nearestShown = columnMapper.getNearestNotHiddenIndex(visualStart, 1);

    return (nearestShown === null ? null : columnMapper.getRenderableFromVisualIndex(nearestShown)) ?? renderableColumn;
  }

  /**
   * Checks whether a header's label must be written as text: a user typed it, so it is never parsed as HTML.
   * Every place that writes a header label into the DOM asks it (the grid, the GhostTable, the copied HTML table).
   *
   * @private
   * @param {string} axis `'column'` or `'row'`.
   * @param {number} visualIndex The visual index of the column or row.
   * @returns {boolean}
   */
  isPlainTextHeader(axis: 'column' | 'row', visualIndex: number): boolean {
    return this.#plainTextHeaderResolver?.(axis, visualIndex) ?? false;
  }

  /**
   * Updates header cell content.
   *
   * @private
   * @param {HTMLElement} element Element to update.
   * @param {number} index Row index or column index.
   * @param {Function} content Function which should be returns content for this cell.
   * @param {number} [headerLevel=0] The index of header level counting from the top (positive
   *                                 values counting from 0 to N).
   */
  updateCellHeader(
    element: HTMLElement, index: number, content: (index: number, headerLevel?: number) => unknown, headerLevel = 0
  ) {
    let renderedIndex = index;
    const parentOverlay = this.#getOwningWt(element);

    // prevent wrong calculations from SampleGenerator
    if (element.parentNode) {
      if (hasClass(element, 'colHeader')) {
        renderedIndex = parentOverlay.wtTable.columnFilter!.sourceToRendered(index);

      } else if (hasClass(element, 'rowHeader')) {
        renderedIndex = parentOverlay.wtTable.rowFilter!.sourceToRendered(index);
      }
    }

    if (renderedIndex > -1) {
      removeClass(element, 'cornerHeader');

      const label = String(content(index, headerLevel));
      const axis = hasClass(element, 'rowHeader') ? 'row' : 'column';
      // Only the default label can hold a rename. A header row a plugin draws with a label function of its own
      // keeps its markup.
      const isDefaultLabel = content === this.hot.getColHeader || content === this.hot.getRowHeader;

      if (isDefaultLabel && this.isPlainTextHeader(axis, index)) {
        fastInnerText(element, label);
      } else {
        fastInnerHTML(element, label, getSanitizer(this.hot), 'header', this.hot.rootElement);
      }

    } else {
      // workaround for https://github.com/handsontable/handsontable/issues/1946
      fastInnerText(element, String.fromCharCode(160));
      addClass(element, 'cornerHeader');
    }
  }

  /**
   * Given a element's left (or right in RTL mode) position relative to the viewport, returns maximum
   * element width until the right (or left) edge of the viewport (before scrollbar).
   *
   * @private
   * @param {number} inlineOffset The left (or right in RTL mode) offset.
   * @returns {number}
   */
  maximumVisibleElementWidth(inlineOffset: number) {
    const workspaceWidth = this._wt.wtViewport.getWorkspaceWidth();
    const maxWidth = workspaceWidth - inlineOffset;

    return maxWidth > 0 ? maxWidth : 0;
  }

  /**
   * Given a element's top position relative to the viewport, returns maximum element height until the bottom
   * edge of the viewport (before scrollbar).
   *
   * @private
   * @param {number} topOffset The top offset.
   * @returns {number}
   */
  maximumVisibleElementHeight(topOffset: number) {
    const workspaceHeight = this._wt.wtViewport.getWorkspaceHeight();
    const maxHeight = workspaceHeight - topOffset;

    return maxHeight > 0 ? maxHeight : 0;
  }

  /**
   * Sets new dimensions of the container.
   *
   * @param {number} width The table width.
   * @param {number} height The table height.
   */
  setLastSize(width: number, height: number) {
    this.#lastWidth = width;
    this.#lastHeight = height;
  }

  /**
   * Returns cached dimensions.
   *
   * @returns {object}
   */
  getLastSize() {
    return {
      width: this.#lastWidth,
      height: this.#lastHeight,
    };
  }

  /**
   * Returns the first rendered row in the DOM (usually is not visible in the table's viewport).
   *
   * @returns {number | null}
   */
  getFirstRenderedVisibleRow() {
    if (!this._wt.wtViewport.rowsRenderCalculator) {
      return null;
    }

    const indexMapper = this.hot.rowIndexMapper;
    const visualRowIndex = indexMapper
      .getVisualFromRenderableIndex(this._wt.wtTable.getFirstRenderedRow());

    return indexMapper.getNearestNotHiddenIndex(visualRowIndex ?? 0, 1);
  }

  /**
   * Returns the last rendered row in the DOM (usually is not visible in the table's viewport).
   *
   * @returns {number | null}
   */
  getLastRenderedVisibleRow() {
    if (!this._wt.wtViewport.rowsRenderCalculator) {
      return null;
    }

    const indexMapper = this.hot.rowIndexMapper;
    const visualRowIndex = indexMapper
      .getVisualFromRenderableIndex(this._wt.wtTable.getLastRenderedRow());

    return indexMapper.getNearestNotHiddenIndex(visualRowIndex ?? this.hot.countRows() - 1, -1);
  }

  /**
   * Returns the first rendered column in the DOM (usually is not visible in the table's viewport).
   *
   * @returns {number | null}
   */
  getFirstRenderedVisibleColumn() {
    if (!this._wt.wtViewport.columnsRenderCalculator) {
      return null;
    }

    const indexMapper = this.hot.columnIndexMapper;
    const visualColumnIndex = indexMapper
      .getVisualFromRenderableIndex(this._wt.wtTable.getFirstRenderedColumn());

    return indexMapper.getNearestNotHiddenIndex(visualColumnIndex ?? 0, 1);
  }

  /**
   * Returns the last rendered column in the DOM (usually is not visible in the table's viewport).
   *
   * @returns {number | null}
   */
  getLastRenderedVisibleColumn() {
    if (!this._wt.wtViewport.columnsRenderCalculator) {
      return null;
    }

    const indexMapper = this.hot.columnIndexMapper;
    const visualColumnIndex = indexMapper
      .getVisualFromRenderableIndex(this._wt.wtTable.getLastRenderedColumn());

    return indexMapper.getNearestNotHiddenIndex(visualColumnIndex ?? this.hot.countCols() - 1, -1);
  }

  /**
   * Returns the first fully visible row in the table viewport. When the table has overlays the method returns
   * the first row of the master table that is not overlapped by overlay.
   *
   * @returns {number}
   */
  getFirstFullyVisibleRow() {
    return this.hot.rowIndexMapper
      .getVisualFromRenderableIndex(this._wt.wtScroll.getFirstVisibleRow());
  }

  /**
   * Returns the last fully visible row in the table viewport. When the table has overlays the method returns
   * the first row of the master table that is not overlapped by overlay.
   *
   * @returns {number}
   */
  getLastFullyVisibleRow() {
    return this.hot.rowIndexMapper
      .getVisualFromRenderableIndex(this._wt.wtScroll.getLastVisibleRow());
  }

  /**
   * Returns the first fully visible column in the table viewport. When the table has overlays the method returns
   * the first row of the master table that is not overlapped by overlay.
   *
   * @returns {number}
   */
  getFirstFullyVisibleColumn() {
    return this.hot.columnIndexMapper
      .getVisualFromRenderableIndex(this._wt.wtScroll.getFirstVisibleColumn());
  }

  /**
   * Returns the last fully visible column in the table viewport. When the table has overlays the method returns
   * the first row of the master table that is not overlapped by overlay.
   *
   * @returns {number}
   */
  getLastFullyVisibleColumn() {
    return this.hot.columnIndexMapper
      .getVisualFromRenderableIndex(this._wt.wtScroll.getLastVisibleColumn());
  }

  /**
   * Returns the first partially visible row in the table viewport. When the table has overlays the method returns
   * the first row of the master table that is not overlapped by overlay.
   *
   * @returns {number}
   */
  getFirstPartiallyVisibleRow() {
    return this.hot.rowIndexMapper
      .getVisualFromRenderableIndex(this._wt.wtScroll.getFirstPartiallyVisibleRow());
  }

  /**
   * Returns the last partially visible row in the table viewport. When the table has overlays the method returns
   * the first row of the master table that is not overlapped by overlay.
   *
   * @returns {number}
   */
  getLastPartiallyVisibleRow() {
    return this.hot.rowIndexMapper
      .getVisualFromRenderableIndex(this._wt.wtScroll.getLastPartiallyVisibleRow());
  }

  /**
   * Returns the first partially visible column in the table viewport. When the table has overlays the method returns
   * the first row of the master table that is not overlapped by overlay.
   *
   * @returns {number}
   */
  getFirstPartiallyVisibleColumn() {
    return this.hot.columnIndexMapper
      .getVisualFromRenderableIndex(this._wt.wtScroll.getFirstPartiallyVisibleColumn());
  }

  /**
   * Returns the last partially visible column in the table viewport. When the table has overlays the method returns
   * the first row of the master table that is not overlapped by overlay.
   *
   * @returns {number}
   */
  getLastPartiallyVisibleColumn() {
    return this.hot.columnIndexMapper
      .getVisualFromRenderableIndex(this._wt.wtScroll.getLastPartiallyVisibleColumn());
  }

  /**
   * Returns the total count of the rendered column headers.
   *
   * @returns {number}
   */
  getColumnHeadersCount() {
    return this.#columnHeadersCount;
  }

  /**
   * Returns the total count of the rendered row headers.
   *
   * @returns {number}
   */
  getRowHeadersCount() {
    return this.#rowHeadersCount;
  }

  /**
   * Returns the table's viewport width. When the table has defined the size of the container,
   * and the columns do not fill the entire viewport, the viewport width is equal to the sum of
   * the columns' widths.
   *
   * @returns {number}
   */
  getViewportWidth() {
    return this._wt.wtViewport.getViewportWidth();
  }

  /**
   * Returns the table's total width including the scrollbar width.
   *
   * @returns {number}
   */
  getWorkspaceWidth() {
    return this._wt.wtViewport.getWorkspaceWidth();
  }

  /**
   * Returns the table's viewport height. When the table has defined the size of the container,
   * and the rows do not fill the entire viewport, the viewport height is equal to the sum of
   * the rows' heights.
   *
   * @returns {number}
   */
  getViewportHeight() {
    return this._wt.wtViewport.getViewportHeight();
  }

  /**
   * Returns the table's total height including the scrollbar height.
   *
   * @returns {number}
   */
  getWorkspaceHeight() {
    return this._wt.wtViewport.getWorkspaceHeight();
  }

  /**
   * Checks to what overlay the provided element belongs.
   *
   * @param {HTMLElement} element The DOM element to check.
   * @returns {'master'|'inline_start'|'inline_end'|'top'|'top_inline_start_corner'|'top_inline_end_corner'|'bottom'|'bottom_inline_start_corner'|'bottom_inline_end_corner'}
   */
  getElementOverlayName(element: HTMLElement) {
    return this.#getOwningWt(element).wtTable.name;
  }

  /**
   * Gets the overlay instance by its name.
   *
   * @param {'inline_start'|'inline_end'|'top'|'top_inline_start_corner'|'top_inline_end_corner'|'bottom'|'bottom_inline_start_corner'|'bottom_inline_end_corner'} overlayName The overlay name.
   * @returns {Overlay | null}
   */
  getOverlayByName(overlayName: string) {
    return this._wt.getOverlayByName(overlayName);
  }

  /**
   * Gets the name of the overlay that currently renders the table. If the method is called out of the render cycle
   * the 'master' name is returned.
   *
   * @returns {string}
   */
  getActiveOverlayName() {
    return this._wt.activeOverlayName;
  }

  /**
   * Checks if the table is visible or not.
   *
   * @returns {boolean}
   */
  isVisible() {
    return this._wt.wtTable.isVisible();
  }

  /**
   * Checks if the table has a horizontal scrollbar.
   *
   * @returns {boolean}
   */
  hasVerticalScroll() {
    return this._wt.wtViewport.hasVerticalScroll();
  }

  /**
   * Checks if the table has a vertical scrollbar.
   *
   * @returns {boolean}
   */
  hasHorizontalScroll() {
    return this._wt.wtViewport.hasHorizontalScroll();
  }

  /**
   * Gets table's width. The returned width is the width of the rendered cells that fit in the
   * current viewport. The value may change depends on the viewport position (scroll position).
   *
   * @returns {boolean}
   */
  getTableWidth() {
    return this._wt.wtTable.getWidth();
  }

  /**
   * Gets table's height. The returned height is the height of the rendered cells that fit in the
   * current viewport. The value may change depends on the viewport position (scroll position).
   *
   * @returns {boolean}
   */
  getTableHeight() {
    return this._wt.wtTable.getHeight();
  }

  /**
   * Gets table's total width. The returned width is the width of all rendered cells (including headers)
   * that can be displayed in the table.
   *
   * @returns {boolean}
   */
  getTotalTableWidth() {
    return this._wt.wtTable.getTotalWidth();
  }

  /**
   * Gets table's total height. The returned height is the height of all rendered cells (including headers)
   * that can be displayed in the table.
   *
   * @returns {boolean}
   */
  getTotalTableHeight() {
    return this._wt.wtTable.getTotalHeight();
  }

  /**
   * Gets the table's offset.
   *
   * @returns {{ left: number, top: number }}
   */
  getTableOffset() {
    return this._wt.wtViewport.getWorkspaceOffset();
  }

  /**
   * Gets the current scroll position of the table.
   *
   * @returns {{ left: number, top: number }} The current scroll position.
   */
  getTableScrollPosition() {
    return {
      left: this._wt.wtTable.holder.scrollLeft,
      top: this._wt.wtTable.holder.scrollTop,
    };
  }

  /**
   * Sets the table's scroll position.
   *
   * @param {{ left: number, top: number }} position The scroll position.
   */
  setTableScrollPosition(position: Record<string, number>) {
    this._wt.wtTable.holder.scrollLeft = position.left;
    this._wt.wtTable.holder.scrollTop = position.top;
  }

  /**
   * Gets the row header width. If there are multiple row headers, the width of
   * the sum of all of them is returned.
   *
   * @returns {number}
   */
  getRowHeaderWidth() {
    return this._wt.wtViewport.getRowHeaderWidth();
  }

  /**
   * Gets the column header height. If there are multiple column headers, the height
   * of the sum of all of them is returned.
   *
   * @returns {number}
   */
  getColumnHeaderHeight() {
    return this._wt.wtViewport.getColumnHeaderHeight();
  }

  /**
   * Checks if the table uses the window as a viewport and if there is a vertical scrollbar.
   *
   * @returns {boolean}
   */
  isVerticallyScrollableByWindow() {
    return this._wt.wtViewport.isVerticallyScrollableByWindow();
  }

  /**
   * Checks if the table uses the window as a viewport and if there is a horizontal scrollbar.
   *
   * @returns {boolean}
   */
  isHorizontallyScrollableByWindow() {
    return this._wt.wtViewport.isHorizontallyScrollableByWindow();
  }

  /**
   * Return the value of the `aria-colcount` attribute.
   *
   * @returns {number} The value of the `aria-colcount` attribute.
   */
  #getAriaColcount() {
    return parseInt(this.hot.rootElement.getAttribute('aria-colcount') ?? '0', 10);
  }

  /**
   * Sets the `aria-colcount` attribute to the number of data columns plus the number of row-header
   * columns. The attribute is written only when the value changed, because the row headers are
   * resolved on every draw.
   */
  #syncAriaColcount() {
    const colCount = this.hot.countCols() + this.#rowHeadersCount;

    if (this.#getAriaColcount() !== colCount) {
      setAttribute(this.hot.rootElement, [A11Y_COLCOUNT(colCount)]);
    }
  }

  /**
   * Tells whether the grid's height follows its content: `height: 'auto'`, which `core/rootSize.ts`
   * writes on the root as inline `height: auto`. The engine reads it to keep the holder at `auto`
   * inside an ancestor that clips or scrolls but has no height of its own, where sizing the holder
   * to that ancestor collapses the grid to 0px (DEV-3062).
   *
   * It is also the answer to the engine's `widthFollowsRoot`. Without a definite `width`, such a root
   * clips neither axis, so the nearest ancestor that clips or scrolls owns the horizontal axis, with or
   * without a height of its own. That ancestor can be wider than the grid (its padding, a padded
   * wrapper, a relative `width`), and a holder as wide as the ancestor was cut at the grid's
   * inline-end edge (DEV-3107).
   *
   * @returns {boolean}
   */
  #isHeightContentDriven(): boolean {
    return this.hot.rootElement.style.height === 'auto';
  }

  /**
   * Sums the height of the root wrapper's edge slots (top and bottom) that live INSIDE the given
   * vertical axis owner. Those slots share the owner's box with the grid, so the engine has to leave
   * room for them – otherwise the holder takes the whole box and pushes the slot content past the
   * owner's edge, which is how a pagination or sheets bar ended up clipped out of reach inside a
   * scrollable ancestor (DEV-2848). A root element that owns the axis itself (an explicit `height`
   * option) contains no slot and reserves nothing here; core subtracts the slots from the pixel
   * `height` it writes on the root instead. Non-root instances have no slots.
   *
   * Memoized per render: the engine asks several times per draw off the single-pass path (every
   * `getWorkspaceHeight()` measures the live DOM there), and each ask is two layout-forcing
   * `offsetHeight` reads. `render()` drops the memo before the draw; the slot `ResizeObserver` in
   * core renders when a slot changes height, so a value cached across draws cannot go stale.
   *
   * @param {HTMLElement} trimmingContainer The resolved vertical axis owner.
   * @returns {number}
   */
  #getReservedSlotHeight(trimmingContainer: HTMLElement): number {
    const cached = this.#reservedSlotHeight;

    if (cached && cached.owner === trimmingContainer) {
      return cached.height;
    }

    const { rootSlotTopElement, rootSlotBottomElement } = this.hot;
    const height = [rootSlotTopElement, rootSlotBottomElement]
      .filter((slot): slot is HTMLElement => !!slot && trimmingContainer.contains(slot))
      .reduce((sum, slot) => sum + slot.offsetHeight, 0);

    this.#reservedSlotHeight = { owner: trimmingContainer, height };

    return height;
  }

  /**
   * Updates the class names on the root element based on the presence of scrollbars.
   *
   * This method checks if the table has vertical and/or horizontal scrollbars and
   * adds or removes the corresponding class names (`htHasScrollY`, `htHasScrollX` and more)
   * to/from the root element.
   */
  #updateScrollbarClassNames() {
    const { rootElement, rootWrapperElement } = this.hot;

    if (this.hasVerticalScroll()) {
      addClass(rootElement, 'htHasScrollY');
    } else {
      removeClass(rootElement, 'htHasScrollY');
    }

    const isVerticallyScrollableByWindow = this.isVerticallyScrollableByWindow();

    if (isVerticallyScrollableByWindow) {
      addClass(rootElement, 'htVerticallyScrollableByWindow');
    } else {
      removeClass(rootElement, 'htVerticallyScrollableByWindow');
    }

    if (rootWrapperElement) {
      // The grid's height follows its content when the page scrolls the rows, and with
      // `height: 'auto'` (core writes `overflow: clip` for it, so the root owns the axis, yet the
      // root grows to its content). The stylesheet then keeps the grid box from shrinking to a
      // CSS-sized container (`styles/base/_base.scss`), which placed the bottom slot over a data
      // row (DEV-2848).
      const followsContent = isVerticallyScrollableByWindow || this.#isHeightContentDriven();

      if (followsContent) {
        addClass(rootWrapperElement, 'ht-grid-follows-content');
      } else {
        removeClass(rootWrapperElement, 'ht-grid-follows-content');
      }
    }

    if (this.hasHorizontalScroll()) {
      addClass(rootElement, 'htHasScrollX');
    } else {
      removeClass(rootElement, 'htHasScrollX');
    }

    const isHorizontallyScrollableByWindow = this.isHorizontallyScrollableByWindow();

    if (isHorizontallyScrollableByWindow) {
      addClass(rootElement, 'htHorizontallyScrollableByWindow');
    } else {
      removeClass(rootElement, 'htHorizontallyScrollableByWindow');
    }

    if (rootWrapperElement) {
      this.#updateGridWidthFollowsContent(rootWrapperElement, isHorizontallyScrollableByWindow);
    }

    if (getScrollbarWidth() === 0) {
      addClass(rootElement, 'htScrollbarHidden');
    } else {
      removeClass(rootElement, 'htScrollbarHidden');
    }
  }

  /**
   * Toggles `GRID_WIDTH_FOLLOWS_CONTENT_CLASS_NAME` on the root wrapper. The class changes the grid
   * track's width after the engine has measured it, so a change schedules one follow-up render.
   *
   * @param {HTMLElement} rootWrapperElement The root wrapper element.
   * @param {boolean} isHorizontallyScrollableByWindow Whether the window scrolls the grid's columns.
   */
  #updateGridWidthFollowsContent(rootWrapperElement: HTMLElement, isHorizontallyScrollableByWindow: boolean) {
    const isFollowingContent = hasClass(rootWrapperElement, GRID_WIDTH_FOLLOWS_CONTENT_CLASS_NAME);
    const followsContent = isHorizontallyScrollableByWindow &&
      this.#isTableWiderThanSideSlotTrack(rootWrapperElement, isFollowingContent);

    if (isFollowingContent === followsContent) {
      return;
    }

    if (followsContent) {
      addClass(rootWrapperElement, GRID_WIDTH_FOLLOWS_CONTENT_CLASS_NAME);
    } else {
      removeClass(rootWrapperElement, GRID_WIDTH_FOLLOWS_CONTENT_CLASS_NAME);
    }

    this.hot._registerTimeout(() => {
      if (!this.hot.isDestroyed) {
        this.hot.render();
      }
    });
  }

  /**
   * Checks whether a side slot is filled and the table is wider than the space the side panels
   * leave in the root wrapper. The class itself changes that space in a shrink-to-fit host (an
   * `inline-block` or `flex: 1` container sizes to the table while the class is on), so a grid that
   * already follows its content keeps doing so while the table still fills the space exactly.
   * Without that hysteresis the class would flip on every render.
   *
   * @param {HTMLElement} rootWrapperElement The root wrapper element.
   * @param {boolean} isFollowingContent Whether the class is currently on.
   * @returns {boolean}
   */
  #isTableWiderThanSideSlotTrack(rootWrapperElement: HTMLElement, isFollowingContent: boolean): boolean {
    if (!hasClass(rootWrapperElement, 'ht-slot-start-filled') && !hasClass(rootWrapperElement, 'ht-slot-end-filled')) {
      return false;
    }

    const tableWidth = this.getTotalTableWidth();
    const trackWidth = rootWrapperElement.clientWidth - getSideSlotsWidth(this.hot);

    return isFollowingContent ? tableWidth >= trackWidth - 1 : tableWidth > trackWidth;
  }

  /**
   * Destroys internal WalkOnTable's instance. Detaches all of the bonded listeners.
   *
   * @private
   */
  destroy() {
    if (this.#contentSettledFrame !== null) {
      this.hot.rootWindow.cancelAnimationFrame(this.#contentSettledFrame);
      this.#contentSettledFrame = null;
    }

    this._wt.destroy();
    this.eventManager.destroy();
  }
}

export default TableView;
