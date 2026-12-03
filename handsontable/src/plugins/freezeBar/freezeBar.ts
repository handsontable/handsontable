import { BasePlugin } from '../base';
import { A11Y_LABEL } from '../../helpers/a11y';
import * as C from '../../i18n/constants';
import { getDeepActiveElement, getTrimmingContainer, setAttribute } from '../../helpers/dom/element';
import { clampFixedColumnsEnd } from '../../3rdparty/walkontable/src/settings/fixedColumnsEnd';
import { getMaxFittingFrozenCount, MIN_SCROLLABLE_SIZE } from '../../utils/frozenAreaFit';
import { getElementScaleFactor, normalizeVisualDelta } from '../../utils/manualResize/utils';
import { armPick, type ArmedPick } from '../../utils/armedPick';
import { announce } from '../../utils/a11yAnnouncer';
import { resolveFreezeCount } from './snapResolver';
import type { FreezeBarSettings, FreezeEdge, FreezeSource } from './types';
import { LICENSE } from './feature.generated';

export const PLUGIN_KEY = 'freezeBar';
export const PLUGIN_PRIORITY = 380;

const SHORTCUTS_GROUP = PLUGIN_KEY;

/**
 * The shortest handle on a header corner, in pixels. A grid without headers has no corner to size it by.
 */
const MIN_HANDLE_LENGTH = 24;

/**
 * How far the pointer must move before a press becomes a drag, in pixels. A press that does not move is a click
 * that focuses the bar, and a wobble of a finger must not scroll the grid or change the count.
 */
const DRAG_THRESHOLD = 3;

/**
 * The distance a handle on the end or the bottom edge keeps from the edge of the last column or row when the grid
 * has the column or row resizer there, in pixels. The resizer is as wide as that.
 */
const RESIZER_CLEARANCE = 12;

/**
 * The corner overlays a freeze line crosses. The bar of an edge also runs through them, so it is as long as the
 * viewport and does not stop at the other frozen rows and columns.
 */
const CORNER_OVERLAYS: Record<FreezeEdge, string[]> = {
  top: ['topInlineStartCornerOverlay', 'topInlineEndCornerOverlay'],
  bottom: ['bottomInlineStartCornerOverlay', 'bottomInlineEndCornerOverlay'],
  start: ['topInlineStartCornerOverlay', 'bottomInlineStartCornerOverlay'],
  end: ['topInlineEndCornerOverlay', 'bottomInlineEndCornerOverlay'],
};

const EDGES: readonly FreezeEdge[] = ['start', 'top', 'end', 'bottom'];

interface Rect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/**
 * What a drag, or a pick, works from.
 */
interface FreezeSession {
  scale: number;
  rootRect: DOMRect;
  visibleRect: Rect;
  maxCount: number;
  trackSizes: number[];
  headerSize: number;
  fromLeft: boolean;
}

interface OverlayLike {
  clone?: { wtTable?: { holder?: { parentNode?: HTMLElement | null } } };
}

interface Frame {
  rootRect: DOMRect;
  /**
   * The part of the root element in view, without the scrollbars.
   */
  viewport: Rect;
  /**
   * The whole content of the grid, as if nothing were clipped.
   */
  content: Rect;
  /**
   * The viewport cut down to the content: where the frozen bands really are.
   */
  rendered: Rect;
}

const isEdge = (edge: unknown): edge is FreezeEdge => EDGES.includes(edge as FreezeEdge);
const isColumnEdge = (edge: FreezeEdge) => edge === 'start' || edge === 'end';
const growsFromStart = (edge: FreezeEdge) => edge === 'start' || edge === 'top';

/**
 * @plugin FreezeBar
 * @class FreezeBar
 * @since 19.0.0
 *
 * @description
 * The plugin draws a bar on each edge of the frozen area. Drag the bar, or focus it and press the arrow keys, to
 * change the number of frozen rows or columns. The bar never reorders columns.
 *
 * The count is changed on the grid only. The plugin does not write it back to the settings you passed in, so an
 * application that keeps the counts in its own state copies them in the {@link Hooks#afterFreezeChange} hook.
 *
 * To configure this plugin see {@link Options#freezeBar}.
 *
 * @example
 * ```js
 * const hot = new Handsontable(document.getElementById('example'), {
 *   data: getData(),
 *   freezeBar: true,
 *   fixedColumnsStart: 1,
 * });
 * ```
 */
export class FreezeBar extends BasePlugin {
  /**
   * The key of the plugin, which is also the name of its option.
   *
   * @returns {string}
   */
  static get PLUGIN_KEY() {
    return PLUGIN_KEY;
  }

  /**
   * The enable order of the plugin. It enables after the plugins that hide or trim the tracks it measures.
   *
   * @returns {number}
   */
  static get PLUGIN_PRIORITY() {
    return PLUGIN_PRIORITY;
  }

  /**
   * Returns the license token of the plugin, its display name, where it is checked, and the tokens it
   * requires.
   */
  static get LICENSE() {
    return LICENSE;
  }

  /**
   * The bar elements. A bar for an edge with frozen tracks lives in the overlay of that edge, so it stays on the
   * freeze line while the grid scrolls. An empty edge has no overlay to hold a bar, so its handle lives in the
   * root element.
   */
  #bars: Partial<Record<FreezeEdge, HTMLElement>> = {};
  /**
   * The pieces of a bar that lie in the corner overlays. They only draw and start a drag.
   */
  #segments: Partial<Record<FreezeEdge, Map<string, HTMLElement>>> = {};
  /**
   * The focusable separators, one per edge. They carry the role, the value and the keyboard, and sit next to the
   * grid and not in it: the grid is a `treegrid`, which may own only rows, so a separator inside it is an
   * accessibility error. The bars in the overlays only draw and take the pointer.
   */
  #separators: Partial<Record<FreezeEdge, HTMLElement>> = {};
  /**
   * The guide that shows, while a bar is dragged, where it lands: a shadow of the bar at the snapped position.
   */
  #guide: HTMLElement | null = null;
  /**
   * The shadow of the bar that follows the pointer while a bar is dragged.
   */
  #ghost: HTMLElement | null = null;

  /**
   * The edge whose bar the pointer is over, so a render can place the hovered part over the headers again.
   */
  #hoveredEdge: FreezeEdge | null = null;
  /**
   * The state of the drag in progress. `started` turns `true` once the pointer has moved past the threshold and the
   * grid has been scrolled to the edge of the axis.
   */
  #drag: { edge: FreezeEdge, count: number, startCount: number, started: boolean } | null = null;
  /**
   * Ends the drag in progress without storing anything.
   */
  #abortDrag: (() => void) | null = null;
  /**
   * The "click, then click" gesture in progress: a click on a bar armed it, and the next click on the grid picks where
   * the freeze line goes.
   */
  #pick: ArmedPick | null = null;
  /**
   * The edge whose bar armed the pick in progress.
   */
  #pickEdge: FreezeEdge | null = null;
  /**
   * Whether the press that is being released came while a pick was armed, which makes its click end the pick instead
   * of arming it again.
   */
  #pressedWhileArmed = false;
  /**
   * Whether the press that is being released became a drag, which makes its click arm nothing.
   */
  #pressBecameDrag = false;
  /**
   * The measurements of the render being synchronized.
   */
  #frame: Frame | null = null;
  /**
   * The scrolling ancestors whose scroll the plugin listens to.
   */
  #scrollAncestors = new Set<HTMLElement>();
  /**
   * The styles last written to each bar, so a style is written only when its value changed.
   */
  #appliedStyles = new WeakMap<HTMLElement, Record<string, string>>();

  /**
   * Checks if the plugin is enabled in the settings.
   *
   * @returns {boolean}
   */
  isEnabled(): boolean {
    return !!this.hot.getSettings()[PLUGIN_KEY];
  }

  /**
   * Enables the plugin functionality for this Handsontable instance.
   */
  enablePlugin() {
    if (this.enabled) {
      return;
    }

    this.addHook('afterRender', this.#onAfterRender);
    this.addHook('afterScrollVertically', this.#onScroll);
    this.addHook('afterLanguageChange', this.#onAfterLanguageChange);
    this.addHook('afterScrollHorizontally', this.#onScroll);
    this.addHook('beforeLoadData', this.#onBeforeDataReplace);
    this.#registerShortcuts();

    super.enablePlugin();
  }

  /**
   * Updates the plugin's state. This method is executed when {@link Core#updateSettings} is invoked.
   */
  updatePlugin() {
    // The bars stay, so a wrapper that re-sends its props on every commit neither drops the focus from a bar
    // nor cancels a drag. A bar of an axis that was switched off is removed by the sync.
    super.updatePlugin();
  }

  /**
   * Disables the plugin functionality for this Handsontable instance.
   */
  disablePlugin() {
    super.disablePlugin();
    this.#unregisterShortcuts();
    this.#teardown();
  }

  /**
   * Gets the number of frozen rows or columns on the given edge, as configured. It is the count an app saves and the
   * count the hooks report. The start band has priority over the end band, so the end band is the part of it that
   * remains. With `limitFixedToViewport` the grid may draw fewer tracks than this: the bar and its ARIA value follow
   * the drawn count, and there is no public method that returns it.
   *
   * @param {string} edge The edge: `top`, `bottom`, `start` or `end`.
   * @returns {number}
   */
  getFreezeCount(edge: FreezeEdge): number {
    if (!isEdge(edge)) {
      return 0;
    }

    const settings = this.hot.getSettings();

    if (edge === 'end') {
      return clampFixedColumnsEnd(settings.fixedColumnsEnd, settings.fixedColumnsStart, this.hot.countCols());
    }

    const count = {
      top: settings.fixedRowsTop,
      bottom: settings.fixedRowsBottom,
      start: settings.fixedColumnsStart,
    }[edge];

    return Math.max(0, Math.floor(Number(count) || 0));
  }

  /**
   * Gets the number of frozen rows or columns the grid draws on the given edge. It equals the configured count
   * unless `limitFixedToViewport` cut the band down to what fits.
   *
   * @param {string} edge The edge.
   * @returns {number}
   */
  #getDrawnCount(edge: FreezeEdge): number {
    const view = this.hot.view;
    const count = {
      top: view.countFixedRowsTop(),
      bottom: view.countFixedRowsBottom(),
      start: view.countFixedColumnsStart(),
      end: view.countFixedColumnsEnd(),
    }[edge];

    return Math.max(0, Math.floor(count));
  }

  /**
   * Sets the number of frozen rows or columns on the given edge. A count that grows is cut down to what fits the
   * viewport; a count that stays or shrinks is taken as it is, even when more than that no longer fits.
   * The change can be canceled in the {@link Hooks#beforeFreezeChange} hook.
   *
   * @param {string} edge The edge: `top`, `bottom`, `start` or `end`.
   * @param {number} count The new count.
   * @returns {boolean} `true` when the count changed.
   */
  setFreezeCount(edge: FreezeEdge, count: number): boolean {
    return this.#applyCount(edge, count, 'api');
  }

  /**
   * Destroys the plugin instance.
   */
  destroy() {
    this.#teardown();

    super.destroy();
  }

  /**
   * Writes the count and runs the hooks. The count is written on the table meta, not through `updateSettings()`:
   * a wrapper that re-sends its props would revert a count written to the global settings, and `fixedRowsTop`
   * would silently disable Pagination.
   *
   * @param {string} edge The edge.
   * @param {number} requested The requested count.
   * @param {string} source What requested the change.
   * @returns {boolean} `true` when the count changed.
   */
  #applyCount(edge: FreezeEdge, requested: number, source: FreezeSource): boolean {
    if (!isEdge(edge) || !this.#isEdgeAvailable(edge)) {
      return false;
    }

    const oldCount = this.getFreezeCount(edge);
    const target = Math.floor(requested);
    // Only a count that grows is cut down to what fits. A count the user did not touch stays, even when the grid
    // got smaller since, so a click on a bar or a step down never changes more than it was asked to.
    const grown = Math.max(oldCount, Math.min(target, this.#getMaxCount(edge)));
    const newCount = Math.max(0, target > oldCount ? grown : target);

    if (!Number.isFinite(newCount) || newCount === oldCount) {
      return false;
    }

    if (this.hot.runHooks('beforeFreezeChange', edge, newCount, oldCount, source) === false) {
      return false;
    }

    this.runOperation('freeze_change', () => {
      const settings = this.hot.getSettings() as Record<string, unknown>;

      if (edge === 'start') {
        // the shared backing field of `fixedColumnsStart` and the legacy `fixedColumnsLeft`
        settings._fixedColumnsStart = newCount;
      } else {
        settings[{ top: 'fixedRowsTop', bottom: 'fixedRowsBottom', end: 'fixedColumnsEnd' }[edge]] = newCount;
      }

      // Filters decides which rows `filterFixedRows: false` exempts. A write on the table meta is not an update, so the
      // plugin is told directly instead of through `afterUpdateSettings`.
      if (edge === 'top' || edge === 'bottom') {
        this.hot.getPlugin('filters')?._markPinnedRowsStale();
      }

      // The render runs inside the operation: Filters re-applies the exemption in it, and a change of its trimming map
      // outside the operation would be an undo step of its own.
      this.hot.render();
    });

    this.hot.runHooks('afterFreezeChange', edge, newCount, oldCount, source);

    return true;
  }

  /**
   * Checks if the bar of the edge is available: the axis is enabled, and the rows are not paginated.
   *
   * @param {string} edge The edge.
   * @returns {boolean}
   */
  #isEdgeAvailable(edge: FreezeEdge): boolean {
    const settings = this.hot.getSettings()[PLUGIN_KEY] as boolean | FreezeBarSettings | undefined;

    if (!settings) {
      return false;
    }

    const axisSetting = typeof settings === 'object' ? settings[isColumnEdge(edge) ? 'columns' : 'rows'] : true;

    if (axisSetting === false) {
      return false;
    }

    // A change on the table meta never reaches the conflict registry, so Pagination would stay enabled
    // next to fixed rows, a combination it does not support.
    return isColumnEdge(edge) || !this.hot.getPlugin('pagination')?.enabled;
  }

  /**
   * Gets the sizes of the tracks of an axis, in the visual order from the given edge. A hidden track has size 0.
   *
   * @param {string} edge The edge the tracks are counted from.
   * @returns {number[]}
   */
  #getTrackSizes(edge: FreezeEdge, limits: { maxTracks?: number, sizeBudget?: number } = {}): number[] {
    const columns = isColumnEdge(edge);
    const total = columns ? this.hot.countCols() : this.hot.countRows();
    const { maxTracks = total, sizeBudget = Infinity } = limits;
    const sizes: number[] = [];
    let used = 0;

    // The walk stops when the tracks are used up or fill the budget: on a grid of a million rows, only the few
    // that can fit in the viewport matter.
    for (let index = 0; index < Math.min(total, maxTracks) && used < sizeBudget; index++) {
      const size = this.#getEdgeTrackSize(edge, index);

      sizes.push(size);
      used += size;
    }

    return sizes;
  }

  /**
   * Gets the size of one track, counted from the edge the band grows from.
   *
   * @param {string} edge The edge.
   * @param {number} indexFromEdge The position of the track, 0 for the one next to the edge.
   * @returns {number}
   */
  #getEdgeTrackSize(edge: FreezeEdge, indexFromEdge: number): number {
    const columns = isColumnEdge(edge);
    const total = columns ? this.hot.countCols() : this.hot.countRows();
    const visual = growsFromStart(edge) ? indexFromEdge : total - 1 - indexFromEdge;

    return this.hot.view.getFrozenTrackSize(columns, visual, true);
  }

  /**
   * Gets the largest count the edge may take: what fits the viewport, and no more than the tracks that remain
   * after the opposite band. The start band has priority over the end band, and the top band over the bottom one.
   *
   * @param {string} edge The edge.
   * @returns {number}
   */
  #getMaxCount(edge: FreezeEdge): number {
    const columns = isColumnEdge(edge);
    const opposite: FreezeEdge = { start: 'end', end: 'start', top: 'bottom', bottom: 'top' }[edge] as FreezeEdge;
    const view = this.hot.view;
    const total = columns ? this.hot.countCols() : this.hot.countRows();
    const viewportSize = view.getFrozenViewportSize(columns);
    const oppositeDrawn = Math.min(this.#getDrawnCount(opposite), total);
    // The band on the other edge takes its room first, so the two bands together never fill the viewport.
    const oppositeBandSize = this.#getTrackSizes(opposite, { maxTracks: oppositeDrawn })
      .reduce((sum, size) => sum + size, 0);
    // The tracks that remain are counted after the CONFIGURED opposite band, as `resolveFittingFrozenCounts` does:
    // a count the bar commits above that is cut by the grid, and the hook would report more than is drawn.
    const oppositeConfigured = Math.min(this.getFreezeCount(opposite), total);
    // tracks past the viewport can not fit, so the walk stops there
    const trackSizes = this.#getTrackSizes(edge, { sizeBudget: viewportSize });
    const fit = getMaxFittingFrozenCount({
      viewportSize,
      trackSizes,
      oppositeBandSize,
      minScrollableSize: MIN_SCROLLABLE_SIZE,
    });

    let max = Math.min(fit, total - oppositeConfigured);

    // the cap can end on a hidden track just before the opposite band, which would freeze nothing more on screen
    while (max > 0 && trackSizes[max - 1] === 0) {
      max -= 1;
    }

    return max;
  }

  /**
   * Brings the bars in line with the current frozen counts.
   */
  #onAfterRender = () => {
    if (!this.hot.view?._wt) {
      return;
    }

    this.#syncScrollAncestors();
    // one measurement per render: a read after a write would force a layout for every bar
    this.#frame = EDGES.some(edge => this.#isEdgeAvailable(edge)) ? this.#measureFrame() : null;
    EDGES.forEach(edge => this.#syncBar(edge));
    this.#frame = null;
    // one Tab stop for the four bars: F6 is the way to move between them
    EDGES.filter(edge => this.#separators[edge]).forEach((edge, index) => {
      this.#separators[edge]!.tabIndex = index === 0 ? 0 : -1;
    });
    // the stylesheet keeps the resize handles clear of the bars on the axes that have them
    this.hot.rootElement.classList.toggle('ht-freeze-bar-columns', this.#isEdgeAvailable('start'));
    this.hot.rootElement.classList.toggle('ht-freeze-bar-rows', this.#isEdgeAvailable('top'));

    // the headers may have changed size under a pointer that did not move, and the pointer events do not fire again
    if (this.#hoveredEdge) {
      this.#setHover(this.#hoveredEdge, true);
    }
  };

  /**
   * Cancels a drag held while the grid's data is replaced (`loadData()`, a sheet switch). The drag
   * measured the tracks of the data it started on, and with the sheets bar the count it would write belongs to the
   * sheet that was left.
   */
  #onBeforeDataReplace = () => {
    this.#abortDrag?.();
    this.#pick?.cancel();
  };

  /**
   * Translates the accessible names of the bars again, because the language changed after they were built.
   */
  #onAfterLanguageChange = () => {
    EDGES.forEach((edge) => {
      const separator = this.#separators[edge];

      if (separator && this.hot.getSettings().ariaTags) {
        separator.setAttribute('aria-label', this.hot.getTranslatedPhrase(this.#getLabelKey(edge)));
      }
    });
  };

  /**
   * Gets the translation key of the accessible name of a bar.
   *
   * @param {string} edge The edge.
   * @returns {string}
   */
  #getLabelKey(edge: FreezeEdge): string {
    return {
      top: C.FREEZE_BAR_ROWS_TOP,
      bottom: C.FREEZE_BAR_ROWS_BOTTOM,
      start: C.FREEZE_BAR_COLUMNS_START,
      end: C.FREEZE_BAR_COLUMNS_END,
    }[edge];
  }

  /**
   * Forwards a wheel over a bar to the grid. The grid listens for the wheel on its holders only, so a wheel over a bar
   * would scroll the page instead, and the grid would stay where it is. An axis the root element does not clip is
   * scrolled by the page or an ancestor, which gets the wheel as it is.
   *
   * @param {WheelEvent} event The event.
   */
  #onWheel = (event: WheelEvent) => {
    const holder = this.hot.view?._wt?.wtTable?.holder;

    if (!holder) {
      return;
    }

    const unit = event.deltaMode === 1 ? 16 : 1;
    // the root clips the axis, so the grid scrolls inside it
    const scrollsY = this.#getClipRange('y') === null && event.deltaY !== 0;
    const scrollsX = this.#getClipRange('x') === null && event.deltaX !== 0;

    if (!scrollsY && !scrollsX) {
      return;
    }

    event.preventDefault();

    if (scrollsY) {
      holder.scrollTop += event.deltaY * unit;
      this.hot.view.noteOwnVerticalScroll();
    }

    if (scrollsX) {
      holder.scrollLeft += event.deltaX * unit;
    }
  };

  /**
   * Keeps the handles of the empty edges on the header corners as the page scrolls. A bar inside an overlay needs
   * nothing: the overlay keeps it on the freeze line.
   */
  #onScroll = () => {
    this.#pinDragToEdge();

    const empty = EDGES.filter(edge => this.#bars[edge]?.classList.contains('ht-freeze-bar--empty'));

    if (empty.length === 0 || !this.hot.view?._wt) {
      return;
    }

    // The handles sit in the root element. When the root clips both axes the grid scrolls inside it, the handles do
    // not move, and `afterRender` has just placed them. Otherwise the page or an ancestor scrolls, and the header
    // corner they belong to moves with it.
    if (!this.#getClipRange('x') && !this.#getClipRange('y')) {
      return;
    }

    const frame = this.#measureFrame();

    // in window scroll mode the header corner is pinned to the viewport while the root element scrolls away
    empty.forEach(edge => this.#positionEmptyHandle(this.#bars[edge]!, edge, true, frame));
  };

  /**
   * Scrolls the grid back to the edge of the axis when it moves while a bar is held. The guide is placed from the
   * sizes of the first (or last) tracks, so it names the right boundary only while those tracks are the ones in view.
   * Only an axis the grid's own holder scrolls is pinned: a page or an ancestor that owns the axis keeps its scroll.
   * The holder, not the root element, is the test, because a grid of an automatic height in a scrolling `div` has an
   * unclipped root and still scrolls inside its holder.
   */
  #pinDragToEdge() {
    const drag = this.#drag;

    if (!drag?.started) {
      return;
    }

    const wt = this.hot.view._wt;
    const overlay = isColumnEdge(drag.edge) ? wt.wtOverlays.inlineStartOverlay : wt.wtOverlays.topOverlay;

    if (overlay.mainTableScrollableElement === wt.wtTable.holder) {
      this.#scrollToEdge(drag.edge);
    }
  }

  /**
   * Creates the bar of an edge, or removes it when the edge is not available.
   *
   * @param {string} edge The edge.
   */
  #syncBar(edge: FreezeEdge) {
    const available = this.#isEdgeAvailable(edge);
    const count = available ? this.#getDrawnCount(edge) : 0;
    // A bar sits in the overlay that holds the frozen tracks. With nothing frozen there is no overlay to
    // hold it, so the handle of an empty edge sits in the root element, on a header corner.
    const host = available ? this.#getHost(edge, count) : null;
    let bar = this.#bars[edge];

    if (!host) {
      this.#clearHover(edge);
      bar?.remove();
      delete this.#bars[edge];
      this.#removeSeparator(edge);
      this.#syncSegments(edge, false);

      return;
    }

    if (!bar) {
      bar = this.#createBar(edge);
      this.#bars[edge] = bar;
    }

    if (bar.parentNode !== host) {
      // moving the bar between the overlay and the root element fires no `pointerleave`
      this.#clearHover(edge);
      host.appendChild(bar);
    }

    const empty = count === 0;

    const frame = this.#frame ?? this.#measureFrame();

    bar.classList.toggle('ht-freeze-bar--empty', empty);
    this.#positionEmptyHandle(bar, edge, empty, frame);
    this.#syncSegments(edge, !empty);
    this.#syncSeparator(edge, count);
  }

  /**
   * Removes the separator of an edge. A separator that holds the focus hands it back to the grid first, because the
   * focus would drop to the page otherwise.
   *
   * @param {string} edge The edge.
   */
  #removeSeparator(edge: FreezeEdge) {
    const separator = this.#separators[edge];

    if (!separator) {
      return;
    }

    if (!this.hot.isDestroyed && getDeepActiveElement(this.hot.rootDocument) === separator) {
      this.hot.getFocusManager().focusOnHighlightedCell();
    }

    separator.remove();
    delete this.#separators[edge];
  }

  /**
   * Gets the scale a CSS transform puts on the root element, per axis. The distances measured with
   * `getBoundingClientRect()` are scaled, and the inline styles written inside the root element are not.
   *
   * @returns {{x: number, y: number}}
   */
  #getScale(): { x: number, y: number } {
    return {
      x: getElementScaleFactor(this.hot.rootElement, 'horizontal'),
      y: getElementScaleFactor(this.hot.rootElement, 'vertical'),
    };
  }

  /**
   * Clears the hover of an edge when its bar moves or goes away, because no `pointerleave` follows then.
   *
   * @param {string} edge The edge.
   */
  #clearHover(edge: FreezeEdge) {
    if (this.#hoveredEdge === edge) {
      this.#setHover(edge, false);
    }
  }

  /**
   * Creates the separator of an edge next to the grid when it is missing, and brings its value up to date.
   *
   * @param {string} edge The edge.
   * @param {number} count The number of frozen rows or columns on the edge.
   */
  #syncSeparator(edge: FreezeEdge, count: number) {
    let separator = this.#separators[edge];

    if (!separator) {
      separator = this.#createSeparator(edge);
      this.#separators[edge] = separator;
    }

    const parent = this.hot.rootElement.parentNode;

    if (parent && separator.parentNode !== parent) {
      parent.appendChild(separator);
    }

    if (this.hot.getSettings().ariaTags) {
      // VoiceOver reads `aria-valuenow` of a separator as a percentage of its range, so the count is also the value text.
      // Digits need no plural form in any language, and the bar's name says what the count is of.
      setAttribute(separator, [
        ['aria-valuenow', count],
        ['aria-valuetext', count],
      ]);
    }
  }

  /**
   * Sets the largest value on the bar. The maximum walks the sizes of every track on the axis, so it is
   * resolved when the bar gets the focus or a drag starts, not on every render.
   *
   * @param {HTMLElement} bar The bar element.
   * @param {string} edge The edge.
   */
  #updateValueMax(bar: HTMLElement, edge: FreezeEdge) {
    if (this.hot.getSettings().ariaTags) {
      // a count above what fits stays as it is, so the range must include it
      bar.setAttribute('aria-valuemax', String(Math.max(this.getFreezeCount(edge), this.#getMaxCount(edge))));
    }
  }

  /**
   * Adds the pieces of a bar that lie in the corner overlays, or removes them. A freeze line crosses the overlays of
   * the other frozen rows and columns, and the bar is as long as the viewport.
   *
   * @param {string} edge The edge.
   * @param {boolean} show `true` to have the pieces, `false` to remove them.
   */
  #syncSegments(edge: FreezeEdge, show: boolean) {
    const overlays = this.hot.view?._wt?.wtOverlays as unknown as Record<string, OverlayLike | undefined> | undefined;
    // keyed by the overlay, so a corner overlay that has no clone does not shift the pieces of the others
    const pieces = this.#segments[edge] ?? new Map<string, HTMLElement>();

    this.#segments[edge] = pieces;

    if (!show || !overlays) {
      pieces.forEach(piece => piece.remove());
      pieces.clear();

      return;
    }

    CORNER_OVERLAYS[edge].forEach((name) => {
      const root = overlays[name]?.clone?.wtTable?.holder?.parentNode;
      let segment = pieces.get(name);

      if (!root) {
        segment?.remove();
        pieces.delete(name);

        return;
      }

      if (!segment) {
        segment = this.hot.rootDocument.createElement('div');
        // a piece created while a pick waits (a clone that appeared on scroll) is drawn as the rest of the bar is
        segment.className = `ht-freeze-bar ht-freeze-bar--${edge} ht-freeze-bar--segment${
          this.#pickEdge === edge ? ' ht-freeze-bar--armed' : ''
        }`;
        segment.setAttribute('aria-hidden', 'true');
        segment.addEventListener('wheel', this.#onWheel, { passive: false });
        segment.addEventListener('pointerdown', event => this.#onPointerDown(edge, event));
        segment.addEventListener('click', () => this.#onBarClick(edge));
        segment.addEventListener('pointerenter', () => this.#setHover(edge, true));
        segment.addEventListener('pointerleave', () => this.#setHover(edge, false));
        pieces.set(name, segment);
      }

      if (segment.parentNode !== root) {
        root.appendChild(segment);
      }
    });
  }

  /**
   * Gets the element that holds the bar of an edge.
   *
   * @param {string} edge The edge.
   * @param {number} count The number of frozen tracks on the edge.
   * @returns {HTMLElement|null}
   */
  #getHost(edge: FreezeEdge, count: number): HTMLElement | null {
    return count > 0 ? this.#getOverlayRoot(edge) : this.hot.rootElement;
  }

  /**
   * Places the handle of an empty edge on the edge of the data area, or clears the placement of a bar.
   *
   * @param {HTMLElement} bar The bar element.
   * @param {string} edge The edge.
   * @param {boolean} empty `true` when the edge has no frozen tracks.
   * @param {object} frame The measurements of the render.
   */
  #positionEmptyHandle(bar: HTMLElement, edge: FreezeEdge, empty: boolean, frame: Frame) {
    const { rootRect, content } = frame;
    const columns = isColumnEdge(edge);
    const styles: Record<string, string> = {};

    // A bar is as long as the rendered table, not as the container: a grid whose content is narrower or shorter
    // than its container would otherwise show a bar that reaches past the last column or row. The overlay that holds
    // a bar is as large as the container, so it only needs a limit when the table is smaller.
    if (columns && content.bottom - content.top < rootRect.height) {
      styles.height = `${content.bottom - content.top}px`;
    } else if (!columns && content.right - content.left < rootRect.width) {
      styles.width = `${content.right - content.left}px`;
    }

    bar.classList.remove('ht-freeze-bar--wide');

    if (empty) {
      this.#placeEmptyHandle(bar, edge, frame, styles);
    }

    this.#applyStyles(bar, styles);
  }

  /**
   * Computes where the handle of an empty edge sits in the root element. The start and top handles take the whole
   * width or height of the grid to be grabbed on, but draw only a short piece on the header
   * corner (the corner stays in view while the grid scrolls). The end and bottom handles have no such edge to start
   * from, so they are the short piece. A grid without headers gets a piece of a fixed length.
   *
   * @param {HTMLElement} bar The handle.
   * @param {string} edge The edge.
   * @param {object} frame The measurements of the render.
   * @param {object} styles The styles to apply, filled in here.
   */
  #placeEmptyHandle(bar: HTMLElement, edge: FreezeEdge, frame: Frame, styles: Record<string, string>) {
    const view = this.hot.view;
    const rtl = this.hot.isRtl();
    const { rootRect, rendered } = frame;
    const columns = isColumnEdge(edge);
    const rowHeaderWidth = Math.max(view.getRowHeaderWidth(), MIN_HANDLE_LENGTH);
    const columnHeaderHeight = Math.max(view.getColumnHeaderHeight(), MIN_HANDLE_LENGTH);
    const wide = edge === 'start' || edge === 'top';
    const scale = this.#getScale();
    const fromLeft = (rendered.left - rootRect.left) / scale.x;
    const fromRight = (rootRect.right - rendered.right) / scale.x;
    const fromTop = (rendered.top - rootRect.top) / scale.y;
    const fromBottom = (rootRect.bottom - rendered.bottom) / scale.y;
    // The column and row resizers sit on the last column and row of the headers. A handle on the end or bottom edge
    // would lie on top of them and take the grab, so it keeps its distance from the edge when they are there.
    const clearance = (columns ? this.hot.getPlugin('manualColumnResize') : this.hot.getPlugin('manualRowResize'))
      ?.enabled ? RESIZER_CLEARANCE : 0;

    bar.classList.toggle('ht-freeze-bar--wide', wide);
    styles['--ht-freeze-bar-corner'] = `${columns ? columnHeaderHeight : rowHeaderWidth}px`;
    styles.left = 'auto';
    styles.right = 'auto';
    styles.top = 'auto';
    styles.bottom = 'auto';

    if (columns) {
      styles.top = `${fromTop}px`;
      styles.height = `${wide ? (rendered.bottom - rendered.top) / scale.y : columnHeaderHeight}px`;
    } else {
      styles.width = `${wide ? (rendered.right - rendered.left) / scale.x : rowHeaderWidth}px`;
    }

    if (edge === 'start') {
      // on the line between the row headers and the first column, inside the corner;
      // `max()` keeps the handle inside the root element when there are no row headers
      styles[rtl ? 'right' : 'left'] =
        `max(0px, calc(${(rtl ? fromRight : fromLeft) + view.getRowHeaderWidth()}px - var(--ht-sizing-size-1)))`;
    } else if (edge === 'end') {
      // inside the end edge of the rendered area, not past it
      styles.left = rtl ?
        `${fromLeft + clearance}px` :
        `calc(${((rendered.right - rootRect.left) / scale.x) - clearance}px - var(--ht-sizing-size-1))`;
    } else if (edge === 'top') {
      // on the line between the column headers and the first row, inside the corner
      styles.top = `max(0px, calc(${fromTop + view.getColumnHeaderHeight()}px - var(--ht-sizing-size-1)))`;
      styles[rtl ? 'right' : 'left'] = `${rtl ? fromRight : fromLeft}px`;
    } else {
      // on the bottom edge of the rendered area, over the row headers
      styles.bottom = `${fromBottom + clearance}px`;
      styles[rtl ? 'right' : 'left'] = `${rtl ? fromRight : fromLeft}px`;
    }
  }

  /**
   * Writes the styles of a bar, only the ones whose value changed since the last write. The placement runs on every
   * render, and a scroll renders on every frame.
   *
   * @param {HTMLElement} bar The bar.
   * @param {object} styles The styles it should have. A style that is missing is cleared.
   */
  #applyStyles(bar: HTMLElement, styles: Record<string, string>) {
    const applied = this.#appliedStyles.get(bar) ?? {};

    Object.keys({ ...applied, ...styles }).forEach((name) => {
      const next = styles[name] ?? '';

      if ((applied[name] ?? '') !== next) {
        bar.style.setProperty(name.startsWith('--') ? name : name.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`), next);
      }
    });
    this.#appliedStyles.set(bar, styles);
  }

  /**
   * Gets the thickness of the scrollbar of the grid on an axis. The bands of the end edges sit before it.
   *
   * @param {boolean} vertical `true` for the vertical scrollbar, which takes width.
   * @returns {number}
   */
  #getScrollbarSize(vertical: boolean): number {
    const holder = this.hot.view._wt.wtTable.holder;

    return vertical ? holder.offsetWidth - holder.clientWidth : holder.offsetHeight - holder.clientHeight;
  }

  /**
   * Gets the root element of the overlay that holds the frozen tracks of an edge.
   *
   * @param {string} edge The edge.
   * @returns {HTMLElement|null}
   */
  #getOverlayRoot(edge: FreezeEdge): HTMLElement | null {
    const overlays = this.hot.view._wt.wtOverlays;
    const overlay = {
      start: overlays.inlineStartOverlay,
      top: overlays.topOverlay,
      end: overlays.inlineEndOverlay,
      bottom: overlays.bottomOverlay,
    }[edge];

    return (overlay?.clone?.wtTable?.holder?.parentNode as HTMLElement | undefined) ?? null;
  }

  /**
   * Builds the bar element of an edge.
   *
   * @param {string} edge The edge.
   * @returns {HTMLElement}
   */
  #createBar(edge: FreezeEdge): HTMLElement {
    const bar = this.hot.rootDocument.createElement('div');

    bar.className = `ht-freeze-bar ht-freeze-bar--${edge}`;
    // the bar only draws and takes the pointer, the separator next to the grid is what assistive technology meets
    bar.setAttribute('aria-hidden', 'true');
    bar.addEventListener('pointerdown', event => this.#onPointerDown(edge, event));
    bar.addEventListener('click', () => this.#onBarClick(edge));
    bar.addEventListener('wheel', this.#onWheel, { passive: false });
    bar.addEventListener('pointerenter', () => this.#setHover(edge, true));
    bar.addEventListener('pointerleave', () => this.#setHover(edge, false));

    return bar;
  }

  /**
   * Builds the focusable separator of an edge. It is visually hidden: the focus is shown on the bar.
   *
   * @param {string} edge The edge.
   * @returns {HTMLElement}
   */
  #createSeparator(edge: FreezeEdge): HTMLElement {
    const separator = this.hot.rootDocument.createElement('div');
    const columns = isColumnEdge(edge);

    separator.className = 'ht-freeze-bar-separator';
    separator.setAttribute('data-ht-freeze-separator', edge);
    separator.tabIndex = 0;
    separator.style.cssText = 'position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; border: 0; ' +
      'overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap;';

    if (this.hot.getSettings().ariaTags) {
      setAttribute(separator, [
        ['role', 'separator'],
        ['aria-orientation', columns ? 'vertical' : 'horizontal'],
        ['aria-valuemin', 0],
        A11Y_LABEL(this.hot.getTranslatedPhrase(this.#getLabelKey(edge))),
      ]);
    }

    separator.addEventListener('focus', () => {
      this.#updateValueMax(separator, edge);
      // the ring is shown for the keyboard only, as `:focus-visible` is
      this.#bars[edge]?.classList.toggle('ht-freeze-bar--focused', separator.matches(':focus-visible'));
    });
    separator.addEventListener('blur', () => this.#bars[edge]?.classList.remove('ht-freeze-bar--focused'));
    separator.addEventListener('keydown', event => this.#onKeyDown(edge, event));
    // the keys are stopped, and so are the clipboard events they start: a cut or a paste must not reach the grid
    separator.addEventListener('cut', event => event.stopPropagation());
    separator.addEventListener('paste', event => event.stopPropagation());

    return separator;
  }

  /**
   * Starts a drag.
   *
   * @param {string} edge The edge.
   * @param {PointerEvent} event The event.
   */
  #onPointerDown(edge: FreezeEdge, event: PointerEvent) {
    if (event.button !== 0 || !event.isPrimary || this.#drag) {
      return;
    }

    // a press on a bar while a pick is armed ends the pick. On the bar that armed it, its release must not arm it again;
    // on another bar it arms that one.
    this.#pressedWhileArmed = this.#pick !== null && this.#pickEdge === edge;
    this.#pressBecameDrag = false;
    this.#pick?.cancel();

    event.preventDefault();
    event.stopPropagation();

    // The press does not reach the grid (`preventDefault()` also drops the compatibility `mousedown`), so an open
    // editor is saved here, the way a press outside the grid saves it. Otherwise the focus would move to the bar and
    // `Escape` would cancel what was typed.
    this.hot.getActiveEditor()?.finishEditing(false);

    const doc = this.hot.rootDocument;
    const { pointerId, clientX: startX, clientY: startY } = event;
    // what the drag works from, measured when the pointer first moves (see `begin`)
    let session: FreezeSession | null = null;

    const startCount = this.#getDrawnCount(edge);

    this.#drag = { edge, count: startCount, startCount, started: false };
    this.#setActive(edge, true);

    const separator = this.#separators[edge];

    if (separator) {
      this.#updateValueMax(separator, edge);
      // the keyboard goes on from the bar that was pressed; the page is not scrolled to bring the separator into view
      separator.focus({ preventScroll: true });
      // a press is not the keyboard, so no ring, whatever the last key was
      this.#bars[edge]?.classList.remove('ht-freeze-bar--focused');
    }

    try {
      // keeps the touch and pen stream on the bar when the finger leaves it; it throws for a pointer that is not
      // active, such as the synthetic one of a test tool, and the drag then goes on without it
      (event.currentTarget as HTMLElement | null)?.setPointerCapture?.(pointerId);
    } catch {
      // no capture, the document listeners below still receive the pointer
    }

    // The rows or columns that get frozen are the first (or last) ones, so they must be in view for the guide to
    // show what the drag will freeze. The grid scrolls to that edge when the pointer starts to move, not when it
    // is pressed: a click that only focuses the bar, or a drag cancelled at once, leaves the grid where it was.
    const begin = () => {
      // the drag shows its own indicators, and the bar goes back to its plain color until it is released
      this.#setHover(edge, false);
      this.#drag!.started = true;
      session = this.#measureSession(edge);
    };
    const onMove = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== pointerId) {
        return;
      }

      if (!session) {
        if (Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) < DRAG_THRESHOLD) {
          return;
        }

        begin();
      }

      const { scale, rootRect, visibleRect, maxCount, trackSizes, headerSize, fromLeft } = session!;
      const pointer = this.#getPointerOffset(moveEvent, visibleRect, edge, fromLeft);
      const distance = normalizeVisualDelta(pointer, scale) - headerSize;

      this.#drag!.count = resolveFreezeCount({ distance, trackSizes, maxCount });
      this.#showGuide(edge, {
        trackSizes,
        count: this.#drag!.count,
        pointer: normalizeVisualDelta(pointer, scale),
        headerSize,
        rootRect,
        visibleRect,
      });
    };
    const finish = (commit: boolean) => {
      const drag = this.#drag;

      doc.removeEventListener('pointermove', onMove);
      doc.removeEventListener('pointerup', onUp);
      doc.removeEventListener('pointercancel', onCancel);
      doc.removeEventListener('keydown', onKey, true);
      this.#hideGuide();
      this.#setActive(edge, false);
      this.#drag = null;
      this.#abortDrag = null;
      this.#pressBecameDrag = session !== null;

      // a release that never passed the threshold is a click, and writes nothing (the count may have changed since
      // the press, by an undo for example). A gesture that ends where it began changes nothing either, so it must not
      // replace a configured count the grid draws fewer tracks of.
      if (commit && drag && session && drag.count !== drag.startCount) {
        this.#applyCount(edge, drag.count, 'drag');
      }
    };
    const onUp = (upEvent: PointerEvent) => {
      if (upEvent.pointerId === pointerId) {
        finish(true);
      }
    };
    const onCancel = (cancelEvent: PointerEvent) => {
      // the browser took the gesture over, so nothing is stored
      if (cancelEvent.pointerId === pointerId) {
        finish(false);
      }
    };
    const onKey = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key === 'Escape') {
        keyEvent.stopPropagation();
        finish(false);
      }
    };

    doc.addEventListener('pointermove', onMove);
    doc.addEventListener('pointerup', onUp);
    doc.addEventListener('pointercancel', onCancel);
    doc.addEventListener('keydown', onKey, true);
    this.#abortDrag = () => finish(false);
  }

  /**
   * Measures what a drag or a pick works from: the root, the part of it in view, the tracks a count can take, and
   * where the pointer distance starts.
   *
   * @param {string} edge The edge.
   * @returns {FreezeSession}
   */
  #measureSession(edge: FreezeEdge): FreezeSession {
    const columns = isColumnEdge(edge);

    this.#scrollToEdge(edge);

    const rootRect = this.hot.rootElement.getBoundingClientRect();
    // A count above what fits keeps its room, so a wobble of the pointer cannot lower a count the user did not touch.
    const maxCount = Math.max(this.#getMaxCount(edge), this.#getDrawnCount(edge));

    return {
      scale: getElementScaleFactor(this.hot.rootElement, columns ? 'horizontal' : 'vertical'),
      rootRect,
      visibleRect: this.#measureFrame(rootRect).rendered,
      maxCount,
      trackSizes: this.#getTrackSizes(edge, { maxTracks: maxCount }),
      // the pointer distance is measured from the edge of the data area, past the headers
      headerSize: this.#getBandOrigin(edge),
      fromLeft: columns && growsFromStart(edge) !== this.hot.isRtl(),
    };
  }

  /**
   * Arms the "click, then click" gesture, the single-pointer way to do what a drag of the bar does. A click on the bar
   * that did not drag it arms the gesture, and a second click on the bar, a press on a bar, `Escape` or the next click
   * on the grid ends it. That click names the last track of the band (`#getPickedCount()`), where the release of a drag
   * names the boundary after it.
   *
   * @param {string} edge The edge.
   */
  #onBarClick(edge: FreezeEdge) {
    const wasArmed = this.#pressedWhileArmed;
    const wasDragged = this.#pressBecameDrag;

    this.#pressedWhileArmed = false;
    this.#pressBecameDrag = false;

    if (wasArmed || wasDragged || this.#pick || !this.#isEdgeAvailable(edge)) {
      return;
    }

    this.#startPick(edge);
  }

  /**
   * Starts waiting for the click that picks the freeze line of an edge.
   *
   * @param {string} edge The edge.
   */
  #startPick(edge: FreezeEdge) {
    // a press on any bar is left to the bar: it ends the pick, and on another bar it starts that one
    const isAnchor = (target: EventTarget | null) => target instanceof Node && EDGES.some(
      other => [this.#bars[other], ...(this.#segments[other]?.values() ?? [])].some(piece => piece?.contains(target))
    );

    this.#pickEdge = edge;
    this.#setPickArmed(edge, true);
    this.#setHover(edge, true);
    this.#pick = armPick({
      doc: this.hot.rootDocument,
      root: this.hot.rootElement,
      isAnchor,
      onPick: (event) => {
        const count = this.#getPickedCount(edge, event);

        // a pick that ends where it began changes nothing, as a drag that ends where it began
        if (count !== null && count !== this.#getDrawnCount(edge)) {
          this.#applyCount(edge, count, 'drag');
        }
      },
      onEnd: (reason) => {
        this.#pick = null;
        this.#pickEdge = null;
        this.#setPickArmed(edge, false);
        this.#setHover(edge, false);

        if (reason === 'escape') {
          announce(String(this.hot.getTranslatedPhrase(C.ARMED_PICK_CANCELED) ?? ''), 'polite');
        }
      },
    });

    announce(String(this.hot.getTranslatedPhrase(C.ARMED_PICK_STARTED) ?? ''), 'polite');
  }

  /**
   * Reads the count a pick names from the click: the band ends with the clicked row or column, counted from the edge
   * the band grows from. The cell is read from the click, not from where the pointer is, so the grid does not have to
   * scroll to bring the first or the last tracks into view, and a hidden track before the clicked one is frozen with it.
   * A click that is not on a cell or a header of the grid, or is on a header across the axis (a row header for a column
   * band), names nothing.
   *
   * @param {string} edge The edge.
   * @param {MouseEvent} event The click.
   * @returns {number | null} The count, or `null` when the click names none.
   */
  #getPickedCount(edge: FreezeEdge, event: MouseEvent): number | null {
    const origin = event.composedPath?.()[0] ?? event.target;
    const cell = origin instanceof Element ? origin.closest<HTMLElement>('td, th') : null;

    if (!cell || !this.hot.rootElement.contains(cell)) {
      return null;
    }

    const coords = this.hot.getCoords(cell);
    const columns = isColumnEdge(edge);
    const index = columns ? coords?.col : coords?.row;

    if (index === undefined || index === null || index < 0) {
      return null;
    }

    const count = growsFromStart(edge) ? index + 1 : (columns ? this.hot.countCols() : this.hot.countRows()) - index;

    // A track past what fits can not end the band, and a drag can not reach it either: it scrolls to the edge first, so
    // the tracks it can name are the first (or last) ones. The pick names nothing, and the count stays as the user left
    // it, instead of becoming a smaller count than the one that was clicked.
    return count > Math.max(this.#getMaxCount(edge), this.#getDrawnCount(edge)) ? null : count;
  }

  /**
   * Marks the bar of an edge, and its pieces, as waiting for the click that picks the freeze line.
   *
   * @param {string} edge The edge.
   * @param {boolean} armed Whether the pick is armed.
   */
  #setPickArmed(edge: FreezeEdge, armed: boolean) {
    [this.#bars[edge], ...(this.#segments[edge]?.values() ?? [])].forEach((piece) => {
      piece?.classList.toggle('ht-freeze-bar--armed', armed);
    });
  }

  /**
   * Scrolls the grid along the axis of the edge, so the first or last tracks that a drag can freeze are in view.
   * The first or last scrollable track is the target, because the scroll never goes to a frozen one.
   *
   * @param {string} edge The edge.
   */
  #scrollToEdge(edge: FreezeEdge) {
    const columns = isColumnEdge(edge);
    const total = columns ? this.hot.countCols() : this.hot.countRows();
    const opposite: FreezeEdge = { start: 'end', end: 'start', top: 'bottom', bottom: 'top' }[edge] as FreezeEdge;
    const frozenHere = this.#getDrawnCount(edge);

    // every track is frozen, so nothing scrolls
    if (total <= frozenHere + this.#getDrawnCount(opposite)) {
      return;
    }

    const toStart = growsFromStart(edge);
    const index = toStart ? frozenHere : total - 1 - frozenHere;

    if (columns) {
      this.hot.scrollViewportTo({ col: index, horizontalSnap: toStart ? 'start' : 'end' });
    } else {
      this.hot.scrollViewportTo({ row: index, verticalSnap: toStart ? 'top' : 'bottom' });
    }
  }

  /**
   * Gets the distance of the pointer from the edge of the root element that the band grows from.
   *
   * @param {MouseEvent} event The event.
   * @param {object} visible The part of the root element the bands are pinned to.
   * @param {string} edge The edge.
   * @param {boolean} fromLeft `true` when the columns grow from the left edge.
   * @returns {number}
   */
  #getPointerOffset(event: MouseEvent, visible: Rect, edge: FreezeEdge, fromLeft: boolean): number {
    if (!isColumnEdge(edge)) {
      return growsFromStart(edge) ? event.clientY - visible.top : visible.bottom - event.clientY;
    }

    return fromLeft ? event.clientX - visible.left : visible.right - event.clientX;
  }

  /**
   * Measures the root element, the part of it in view, the content and the area the frozen bands are pinned to.
   * When the page scrolls an axis, the overlays stick to the viewport, so the root element's own edge may be
   * scrolled out of view. A grid whose content is narrower or shorter than its container ends before the container
   * does, and the end and bottom bands sit at the edge of the content.
   *
   * @param {DOMRect} [rootRect] The bounding rectangle of the root element, when it was just measured.
   * @returns {object}
   */
  #measureFrame(rootRect: DOMRect = this.hot.rootElement.getBoundingClientRect()): Frame {
    const content = this.#getContentRect(rootRect);
    const rtl = this.hot.isRtl();
    const scrollbarX = this.#getScrollbarSize(true);
    const scrollbarY = this.#getScrollbarSize(false);
    // An axis the root element does not clip is scrolled by the page or by an ancestor, and the overlays stick to
    // that scroller, so the part of the root in view is cut down to it.
    const clipX = this.#getClipRange('x');
    const clipY = this.#getClipRange('y');
    const viewport: Rect = {
      left: (clipX ? Math.max(rootRect.left, clipX[0]) : rootRect.left) + (rtl ? scrollbarX : 0),
      right: (clipX ? Math.min(rootRect.right, clipX[1]) : rootRect.right) - (rtl ? 0 : scrollbarX),
      top: clipY ? Math.max(rootRect.top, clipY[0]) : rootRect.top,
      bottom: (clipY ? Math.min(rootRect.bottom, clipY[1]) : rootRect.bottom) - scrollbarY,
    };

    return {
      rootRect,
      viewport,
      content,
      rendered: {
        left: Math.max(viewport.left, content.left),
        right: Math.min(viewport.right, content.right),
        top: Math.max(viewport.top, content.top),
        bottom: Math.min(viewport.bottom, content.bottom),
      },
    };
  }

  /**
   * Gets the band of the page, in client coordinates, that the scroller of an axis shows. It is `null` when the root
   * element clips that axis itself, because the grid then scrolls inside it and nothing outside matters.
   *
   * @param {string} axis `x` or `y`.
   * @returns {number[]|null}
   */
  #getClipRange(axis: 'x' | 'y'): [number, number] | null {
    const { rootElement, rootWindow } = this.hot;
    const overflow = rootWindow.getComputedStyle(rootElement)[axis === 'x' ? 'overflowX' : 'overflowY'];

    if (overflow !== 'visible') {
      return null;
    }

    const container = getTrimmingContainer(rootElement, axis);

    if (container === rootWindow) {
      const viewportElement = rootWindow.document.documentElement;

      return axis === 'x' ? [0, viewportElement.clientWidth] : [0, viewportElement.clientHeight];
    }

    const rect = (container as HTMLElement).getBoundingClientRect();
    const element = container as HTMLElement;

    return axis === 'x' ?
      [rect.left + element.clientLeft, rect.left + element.clientLeft + element.clientWidth] :
      [rect.top + element.clientTop, rect.top + element.clientTop + element.clientHeight];
  }

  /**
   * Listens to the scroll of the ancestors that scroll the grid, because a scrolling `div` around a grid of an
   * automatic height does not run the grid's own scroll hooks. A scrolling page is covered by those hooks.
   */
  #syncScrollAncestors() {
    const { rootElement, rootWindow } = this.hot;
    const found = new Set<HTMLElement>();

    (['x', 'y'] as const).forEach((axis) => {
      const container = this.#getClipRange(axis) ? getTrimmingContainer(rootElement, axis) : null;

      if (container && container !== rootWindow) {
        found.add(container as HTMLElement);
      }
    });

    this.#scrollAncestors.forEach((element) => {
      if (!found.has(element)) {
        element.removeEventListener('scroll', this.#onScroll);
        this.#scrollAncestors.delete(element);
      }
    });
    found.forEach((element) => {
      if (!this.#scrollAncestors.has(element)) {
        element.addEventListener('scroll', this.#onScroll, { passive: true });
        this.#scrollAncestors.add(element);
      }
    });
  }

  /**
   * Gets the rectangle the whole grid content takes, headers included, as if nothing were clipped. Its far edges are
   * where the last column and the last row end.
   *
   * @param {DOMRect} rootRect The bounding rectangle of the root element.
   * @returns {object}
   */
  #getContentRect(rootRect: DOMRect): Rect {
    const { view } = this.hot;
    const holder = view._wt.wtTable.holder;
    const width = view.getTotalTableWidth();
    const top = rootRect.top - holder.scrollTop;

    // in RTL the content starts at the right edge and a scrolled holder has a negative `scrollLeft`
    if (this.hot.isRtl()) {
      const right = rootRect.right - holder.scrollLeft;

      return { left: right - width, right, top, bottom: top + view.getTotalTableHeight() };
    }

    const left = rootRect.left - holder.scrollLeft;

    return { left, right: left + width, top, bottom: top + view.getTotalTableHeight() };
  }

  /**
   * Gets the distance between the edge of the rendered area and the first track of the band: the headers for the
   * start and top bands, nothing for the end and bottom bands.
   *
   * @param {string} edge The edge.
   * @returns {number}
   */
  #getBandOrigin(edge: FreezeEdge): number {
    const view = this.hot.view;

    return {
      start: view.getRowHeaderWidth(),
      top: view.getColumnHeaderHeight(),
      end: 0,
      bottom: 0,
    }[edge];
  }

  /**
   * Shows where a dragged bar lands, the way a spreadsheet does: a shadow of the bar at the snapped position (the
   * guide) and a shadow that follows the pointer (the ghost). Both are drawn in the accent color over the headers.
   *
   * @param {string} edge The edge.
   * @param {object} drag The state of the drag.
   * @param {number[]} drag.trackSizes The track sizes.
   * @param {number} drag.count The snapped count.
   * @param {number} drag.pointer The distance of the pointer from the visible edge, headers included.
   * @param {number} drag.headerSize The size of the headers before the first track.
   * @param {DOMRect} drag.rootRect The bounding rectangle of the root element.
   * @param {object} drag.visibleRect The part of the root element the bands are pinned to.
   */
  #showGuide(edge: FreezeEdge, drag: {
    trackSizes: number[],
    count: number,
    pointer: number,
    headerSize: number,
    rootRect: DOMRect,
    visibleRect: Rect,
  }) {
    const { trackSizes, count, pointer, headerSize, rootRect, visibleRect } = drag;
    const offset = headerSize + trackSizes.slice(0, count).reduce((sum, size) => sum + size, 0);
    const length = isColumnEdge(edge) ? visibleRect.right - visibleRect.left : visibleRect.bottom - visibleRect.top;

    this.#guide = this.#placeIndicator(this.#guide, 'ht-freeze-bar-guide', edge, rootRect, visibleRect, offset);
    // the pointer is kept inside the tracks, so the shadow never lies over the headers before them
    this.#ghost = this.#placeIndicator(this.#ghost, 'ht-freeze-bar-ghost', edge, rootRect, visibleRect,
      Math.min(Math.max(pointer, headerSize), length));
  }

  /**
   * Creates an indicator of a drag, or reuses it, and places it along the axis of the edge: a line as thick as the
   * bar, centered on the position. The size of the header strip it crosses (the column headers for the column edges,
   * the row headers for the row edges) is passed to the stylesheet, which draws that part in the accent color.
   *
   * @param {HTMLElement | null} element The indicator, or `null` to create it.
   * @param {string} className The class of the indicator.
   * @param {string} edge The edge.
   * @param {DOMRect} rootRect The bounding rectangle of the root element.
   * @param {object} visibleRect The part of the root element the bands are pinned to.
   * @param {number} position The position along the axis, measured from the visible edge the band grows from.
   * @returns {HTMLElement}
   */
  #placeIndicator(
    element: HTMLElement | null,
    className: string,
    edge: FreezeEdge,
    rootRect: DOMRect,
    visibleRect: Rect,
    position: number,
  ): HTMLElement {
    const columns = isColumnEdge(edge);
    const view = this.hot.view;
    const indicator = element ?? this.hot.rootDocument.createElement('div');

    if (!element) {
      indicator.className = `${className} ${className}--${columns ? 'columns' : 'rows'}`;
      this.hot.rootElement.appendChild(indicator);
    }

    const style = indicator.style;
    const headerStrip = columns ? view.getColumnHeaderHeight() : view.getRowHeaderWidth();
    // the offset is measured from the visible edge, the indicator is placed from the root element's edge
    const scale = this.#getScale();
    const shift = {
      left: (visibleRect.left - rootRect.left) / scale.x,
      right: (rootRect.right - visibleRect.right) / scale.x,
      top: (visibleRect.top - rootRect.top) / scale.y,
      bottom: (rootRect.bottom - visibleRect.bottom) / scale.y,
    };
    let along: 'left' | 'right' | 'top' | 'bottom';
    let across: 'left' | 'right' | 'top';

    if (columns) {
      along = growsFromStart(edge) !== this.hot.isRtl() ? 'left' : 'right';
      across = 'top';
    } else {
      along = growsFromStart(edge) ? 'top' : 'bottom';
      across = this.hot.isRtl() ? 'right' : 'left';
    }

    const thickness = columns ? 'width' : 'height';
    const crossSize = columns ? 'height' : 'width';

    style.position = 'absolute';
    style.pointerEvents = 'none';
    style.left = 'auto';
    style.right = 'auto';
    style.top = 'auto';
    style.bottom = 'auto';
    style.margin = '0';
    style[along] = `${position + shift[along]}px`;
    style[across] = `${shift[across]}px`;
    style.setProperty('--ht-freeze-bar-header', `${headerStrip}px`);

    style[thickness] = 'var(--ht-sizing-size-1)';
    // centered on the position
    style[`margin${along[0].toUpperCase()}${along.slice(1)}` as 'marginLeft'] = 'calc(var(--ht-sizing-size-1) / -2)';
    style[crossSize] = `${columns ? (visibleRect.bottom - visibleRect.top) / scale.y :
      (visibleRect.right - visibleRect.left) / scale.x}px`;

    return indicator;
  }

  /**
   * Marks the bar of an edge as hovered, which draws the part of the bar and its pieces that lies over the headers
   * in the hover color (in the highlight color while the bar is pressed, `ht-freeze-bar--active`), or clears the
   * mark. The part is given to each piece in its own coordinates (`--ht-freeze-bar-header-from` and
   * `--ht-freeze-bar-header-to`), because the pieces start in different overlays. A drag clears the mark once the
   * pointer moves, and its indicators take over, so a hover that starts during one is ignored.
   *
   * @param {string} edge The edge.
   * @param {boolean} hovered `true` while the pointer is over the bar.
   */
  #setHover(edge: FreezeEdge, hovered: boolean) {
    const pieces = [this.#bars[edge], ...(this.#segments[edge]?.values() ?? [])]
      .filter((piece): piece is HTMLElement => !!piece);

    // the bar that waits for a pick keeps its mark while the pointer is on the grid
    const shown = hovered || this.#pickEdge === edge;

    this.#hoveredEdge = shown ? edge : null;

    if (!shown || this.#drag) {
      pieces.forEach(piece => piece.classList.remove('ht-freeze-bar--hover'));

      return;
    }

    const columns = isColumnEdge(edge);
    const view = this.hot.view;
    const visible = this.#measureFrame(this.hot.rootElement.getBoundingClientRect()).rendered;
    const scale = this.#getScale();
    const rtl = this.hot.isRtl();
    const rowHeaderWidth = view.getRowHeaderWidth();
    const columnHeaderHeight = view.getColumnHeaderHeight();

    pieces.forEach((piece) => {
      const rect = piece.getBoundingClientRect();
      // The header strip the bar crosses (the column headers for a column bar, the row headers for a row bar), in
      // the coordinates of the piece: the distance to its edge is scaled, the size of the headers is not.
      let from: number;
      let to: number;

      if (columns) {
        from = (visible.top - rect.top) / scale.y;
        to = from + columnHeaderHeight;
      } else if (rtl) {
        to = (visible.right - rect.left) / scale.x;
        from = to - rowHeaderWidth;
      } else {
        from = (visible.left - rect.left) / scale.x;
        to = from + rowHeaderWidth;
      }

      piece.style.setProperty('--ht-freeze-bar-header-from', `${from}px`);
      piece.style.setProperty('--ht-freeze-bar-header-to', `${to}px`);
      piece.classList.add('ht-freeze-bar--hover');
    });
  }

  /**
   * Marks the bar of an edge as held, which closes the hand of the cursor, or clears the mark. The root element is
   * marked too, so the closed hand stays over the cells: the pointer capture is not guaranteed to hold for the
   * whole drag, and without it the cursor is the one of the element under the pointer.
   *
   * @param {string} edge The edge.
   * @param {boolean} active `true` while the bar is held.
   */
  #setActive(edge: FreezeEdge, active: boolean) {
    [this.#bars[edge], ...(this.#segments[edge]?.values() ?? [])].forEach((piece) => {
      piece?.classList.toggle('ht-freeze-bar--active', active);
    });
    this.hot.rootElement.classList.toggle('ht-freeze-bar-dragging', active);
  }

  /**
   * Removes the guide and the ghost of a drag.
   */
  #hideGuide() {
    this.#guide?.remove();
    this.#ghost?.remove();
    this.#guide = null;
    this.#ghost = null;
  }

  /**
   * Changes the count with the keyboard.
   *
   * @param {string} edge The edge.
   * @param {KeyboardEvent} event The event.
   */
  #onKeyDown(edge: FreezeEdge, event: KeyboardEvent) {
    // Escape gives the focus back to the grid and goes on to the page, so a modal around the grid still closes on it
    if (event.key === 'Escape') {
      // a bar reached with Tab has an unknown focus source, so the grid does not listen yet
      this.hot.listen();
      this.hot.getFocusManager().focusOnHighlightedCell();

      return;
    }

    // Undo and redo go through: they put the frozen counts back, and a bar that holds the focus must not take them away.
    const key = event.key.toLowerCase();

    if ((event.ctrlKey || event.metaKey) && !event.altKey && (key === 'z' || key === 'y')) {
      return;
    }

    // The grid keeps listening while a bar has the focus, so a key the bar does not use must not reach it: Delete
    // would clear the selected cell, and Enter or a letter would open its editor. Chords are stopped too, because
    // `Ctrl+X` or `Ctrl+Enter` would reach a grid shortcut that writes to the selected cell. Nothing calls
    // `preventDefault`, so Tab and the browser's own chords keep their default.
    event.stopPropagation();

    if (event.key === 'F6') {
      event.preventDefault();
      this.#focusBar(event.shiftKey ? -1 : 1);

      return;
    }

    if (event.ctrlKey || event.altKey || event.metaKey) {
      return;
    }

    const columns = isColumnEdge(edge);
    // The bar of a start or top band grows towards the end of the grid. The bar of an end or bottom band
    // grows towards the start, so its arrows point the other way. In RTL the horizontal arrows swap again.
    const rtl = columns && this.hot.isRtl();
    const forwardKey = columns ? 'ArrowRight' : 'ArrowDown';
    const backwardKey = columns ? 'ArrowLeft' : 'ArrowUp';
    const forward = growsFromStart(edge) ? forwardKey : backwardKey;
    const backward = growsFromStart(edge) ? backwardKey : forwardKey;
    const current = this.#getDrawnCount(edge);
    const flip = columns && rtl ? -1 : 1;
    let target: number | null = null;

    if (event.key === forward) {
      target = current + flip;
    } else if (event.key === backward) {
      target = current - flip;
    } else if (event.key === 'Home') {
      target = 0;
    } else if (event.key === 'End') {
      // as many as fit, but never fewer than there are
      target = Math.max(current, this.#getMaxCount(edge));
    }

    if (target === null) {
      return;
    }

    event.preventDefault();

    // hidden tracks have no size, so a step over them would change nothing visible
    const steppedOverHidden = this.#stepOverHidden(edge, current, target);
    // A grow is cut down to what fits, as `End` is. Without it a step from the drawn count would ask for one more
    // track that does not fit, and below a larger configured count that reads as a shrink.
    const stepped = steppedOverHidden > current ?
      Math.min(steppedOverHidden, Math.max(this.#getMaxCount(edge), current)) :
      steppedOverHidden;

    // a step that lands on the drawn count (`End` when the band already fills the viewport, a grow that cannot
    // fit) changes nothing visible, so it must not replace a configured count that is larger than what is drawn
    if (stepped !== current) {
      this.#applyCount(edge, stepped, 'keyboard');
    }
  }

  /**
   * Moves a keyboard step past the hidden tracks next to the line.
   *
   * @param {string} edge The edge.
   * @param {number} current The current count.
   * @param {number} target The requested count.
   * @returns {number}
   */
  #stepOverHidden(edge: FreezeEdge, current: number, target: number): number {
    const total = isColumnEdge(edge) ? this.hot.countCols() : this.hot.countRows();
    const step = Math.sign(target - current);

    // no change was asked for, so nothing is moved or cut down
    if (step === 0) {
      return current;
    }

    // A step up stops at the last track and never lowers the count, even when the count is above the number of
    // tracks (the data is still loading). A step down is one step from where the count is.
    let next = step > 0 ? Math.min(target, total) : target;

    // A step changes what is on screen only when the track it freezes (up) or unfreezes (down) is shown. Going up
    // that is the track before the new count, going down it is the track at the new count.
    const changedTrack = () => (step > 0 ? next - 1 : next);

    while (changedTrack() >= 0 && changedTrack() < total && this.#getEdgeTrackSize(edge, changedTrack()) === 0) {
      next += step;
    }

    return step > 0 ? Math.max(current, Math.min(next, total)) : Math.max(0, next);
  }

  /**
   * Registers the shortcut that moves the focus to the first bar. While the grid listens, Tab moves the cell
   * selection, so without it the bars could not be reached with the keyboard. F6 is the usual key for moving
   * between the panes of a page.
   */
  #registerShortcuts() {
    const context = this.hot.getShortcutManager().getContext('grid');

    // F6 only claims the key when there is a bar to focus, so it stays the browser's key otherwise
    const options = {
      runOnlyIf: () => this.enabled && this.#getFocusableBars().length > 0,
      group: SHORTCUTS_GROUP,
    };

    context?.addShortcut({ keys: [['F6']], callback: () => this.#focusBar(1), ...options });
    context?.addShortcut({ keys: [['Shift', 'F6']], callback: () => this.#focusBar(-1), ...options });
  }

  /**
   * Gets the separators the keyboard can reach: the ones that are in the document.
   *
   * @returns {HTMLElement[]}
   */
  #getFocusableBars(): HTMLElement[] {
    return EDGES.map(edge => this.#separators[edge])
      .filter((separator): separator is HTMLElement => !!separator?.isConnected);
  }

  /**
   * Moves the focus to the next or the previous bar, or to the first or the last one when no bar has it.
   *
   * @param {number} direction `1` for the next bar, `-1` for the previous one.
   * @returns {boolean} `true` when a bar got the focus.
   */
  #focusBar(direction: 1 | -1): boolean {
    const bars = this.#getFocusableBars();

    if (bars.length === 0) {
      return false;
    }

    const current = bars.indexOf(getDeepActiveElement(this.hot.rootDocument) as HTMLElement);
    const fallback = direction === 1 ? 0 : bars.length - 1;
    const next = current === -1 ? fallback : (current + direction + bars.length) % bars.length;

    // the separator is a hidden node next to the grid, so the page must not scroll to it
    bars[next].focus({ preventScroll: true });

    return true;
  }

  /**
   * Unregisters the plugin's shortcut group.
   */
  #unregisterShortcuts() {
    this.hot.getShortcutManager().getContext('grid')?.removeShortcutsByGroup(SHORTCUTS_GROUP);
  }

  /**
   * Removes everything the plugin added to the DOM.
   */
  #teardown() {
    this.#abortDrag?.();
    this.#pick?.cancel();
    this.#hideGuide();
    this.#drag = null;
    this.#hoveredEdge = null;
    Object.values(this.#bars).forEach(bar => bar?.remove());
    EDGES.forEach(edge => this.#removeSeparator(edge));
    Object.values(this.#segments).forEach(pieces => pieces?.forEach(piece => piece.remove()));
    this.#scrollAncestors.forEach(element => element.removeEventListener('scroll', this.#onScroll));
    this.#scrollAncestors.clear();
    this.#bars = {};
    this.#separators = {};
    this.#segments = {};
    this.hot.rootElement?.classList.remove('ht-freeze-bar-columns', 'ht-freeze-bar-rows');
  }
}
