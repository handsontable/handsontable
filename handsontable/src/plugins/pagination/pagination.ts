import { BasePlugin } from '../base';
import { clamp } from '../../helpers/number';
import { getScrollbarWidth } from '../../helpers/dom/element';
import { PaginationUI } from './ui';
import { announce } from '../../utils/a11yAnnouncer';
import { syncIcon } from '../../themes/engine/icons';
import { createPaginatorStrategy } from './strategies';
import { isRootInstance } from '../../utils/rootInstance';
import { toSingleLine } from '../../helpers/templateLiteralTag';
import { warn } from '../../helpers/console';
import { isPlainObject } from '../../helpers/object';
import { registerConflict } from '../base/conflictRegistry';
import { LICENSE } from './feature.generated';
import { createUiContext } from '../../utils/ui/context';
import { createControlId } from '../../utils/ui/controls/ids';

// Hard conflicts: Pagination stays off while any of these top-level settings is truthy.
registerConflict('pagination', [
  'nestedRows',
  'mergeCells',
  'fixedRowsTop',
  'fixedRowsBottom',
]);

export const PLUGIN_KEY = 'pagination';
export const PLUGIN_PRIORITY = 900;
const SHORTCUTS_CONTEXT_NAME = `plugin:${PLUGIN_KEY}`;
const LAYOUT_WEIGHT = 100;
/**
 * How long, in milliseconds, the first page state after enable stays open to layout recounts. It matches the
 * accessibility announcer's delay: a recount that lands within it corrects a count nobody has heard yet.
 */
const FIRST_STATE_SETTLE_DELAY = 100;

const AUTO_PAGE_SIZE_WARNING = toSingleLine`The \`auto\` page size setting requires the \`autoRowSize\`\x20
  plugin to be enabled. Set the \`autoRowSize: true\` in the configuration to ensure correct behavior.`;

/**
 * The keys the plugin reads from the `pagination` object. `settingsSchema` lists them as the only keys
 * `validateSettings()` accepts there, so a key the plugin starts to read belongs here and in
 * `DEFAULT_SETTINGS`.
 */
export interface PaginationSettings {
  pageSize?: number | 'auto';
  pageSizeList?: Array<number | 'auto'>;
  initialPage?: number;
  showPageSize?: boolean;
  showCounter?: boolean;
  showNavigation?: boolean;
  uiContainer?: HTMLElement | null;
}

/**
 * The page state `Pagination#captureState()` records.
 */
interface PageState {
  readonly currentPage: number;
  readonly pageSize: number | 'auto';
}

/**
 * Tells whether a value is a state `Pagination#captureState()` recorded.
 *
 * @param {*} value The value to test.
 * @returns {boolean}
 */
function isPageState(value: unknown): value is PageState {
  return isPlainObject(value) && typeof value.currentPage === 'number' &&
    (typeof value.pageSize === 'number' || value.pageSize === 'auto');
}

/**
 * Reads a declared `initialPage` from the raw `pagination` setting.
 *
 * `pagination: true`, objects that omit the key, and non-number values return
 * `undefined`.
 *
 * @param {*} settings The raw `pagination` setting (`true` or a settings object).
 * @returns {number|undefined} The declared `initialPage`, or `undefined` when the
 * key is absent or not a number.
 */
function readDeclaredInitialPage(settings: unknown): number | undefined {
  if (!isPlainObject(settings) || !('initialPage' in settings)) {
    return undefined;
  }

  const value = settings.initialPage;

  return typeof value === 'number' ? value : undefined;
}

/**
 * @plugin Pagination
 * @class Pagination
 *
 * @description
 * The plugin adds full-featured pagination capabilities to a table component.
 * It manages splitting rows into pages, rendering navigation controls, and exposing
 * methods and configuration for initializing and updating pagination state.
 *
 * Core responsibilities:
 *  - Calculate which rows should be visible based on current `page` and `pageSize`.
 *  - Render a toolbar area containing:
 *    - a page size dropdown section (if `showPageSize` = `true`)
 *    - a row counter section ("1 - 10 of 50", if `showCounter` = `true`)
 *    - page navigation section (if `showNavigation` = `true`)
 *  - Emit hooks when:
 *    - the user navigates to a different page
 *    - the user changes the number of rows per page
 *    - the user changes the visibility of any sections
 *  - Allow external code to programmatically:
 *    - jump to a specific page
 *    - change the page size
 *    - change the visibility of UI sections
 *
 * @example
 *
 * ::: only-for javascript
 * ```js
 * const hot = new Handsontable(document.getElementById('example'), {
 *   data: getData(),
 *   pagination: {
 *     pageSize: 10,
 *     pageSizeList: ['auto', 5, 10, 20, 50, 100],
 *     initialPage: 1,
 *     showPageSize: true,
 *     showCounter: true,
 *     showNavigation: true,
 *  },
 * });
 * ```
 * :::
 *
 * ::: only-for react
 * ```jsx
 * <HotTable
 *   data={getData()}
 *   pagination={{
 *     pageSize: 10,
 *     pageSizeList: ['auto', 5, 10, 20, 50, 100],
 *     initialPage: 1,
 *     showPageSize: true,
 *     showCounter: true,
 *     showNavigation: true,
 *   }}
 * />
 * ```
 * :::
 *
 * ::: only-for angular
 * ```ts
 * settings = {
 *   pagination: {
 *     pageSize: 10,
 *     pageSizeList: ['auto', 5, 10, 20, 50, 100],
 *     initialPage: 1,
 *     showPageSize: true,
 *     showCounter: true,
 *     showNavigation: true,
 *   },
 * };
 * ```
 * :::
 */
export class Pagination extends BasePlugin {
  /**
   * Returns the plugin key used to identify this plugin in Handsontable settings.
   */
  static get PLUGIN_KEY() {
    return PLUGIN_KEY;
  }

  /**
   * Returns the priority order used to determine the order in which plugins are initialized.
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
   * Returns the default settings applied when the plugin is enabled without explicit configuration.
   */
  static get DEFAULT_SETTINGS() {
    return {
      pageSize: 10,
      pageSizeList: ['auto', 5, 10, 20, 50, 100],
      initialPage: 1,
      showPageSize: true,
      showCounter: true,
      showNavigation: true,
      uiContainer: null as unknown,
    };
  }

  /**
   * Map of hidden rows controlled by the pagination plugin.
   *
   * @type {HiddenMap | null}
   */
  #pagedRowsMap: {
    getValueAtIndex(index: number): unknown;
    setValues(values: boolean[]): void;
    getLength(): number;
    clear(): void;
  } | null = null;
  /**
   * Current page number.
   *
   * @type {number}
   */
  #currentPage = 1;
  /**
   * How many times a page was chosen (`setPage()`, `resetPage()`, an undo, a DataProvider fetch). The clamp in
   * `#computeAndApplyState()` does not count: a filter that leaves fewer pages is not a navigation.
   *
   * @type {number}
   */
  #pageNavigations = 0;
  /**
   * The last `initialPage` value copied onto `#currentPage`.
   *
   * Re-enabling with the same declared value (the React wrapper re-sends the full
   * `pagination` object on every render) must not reset the page after the user
   * has navigated. Cleared on a real disable, and when an `updateSettings` payload
   * omits `initialPage` (or declares a non-number), so a later re-declaration of
   * the same number is applied again. Kept across `updatePlugin()` (DEV-1140).
   *
   * @type {number | undefined}
   */
  #appliedInitialPage: number | undefined;
  /**
   * True while `updatePlugin()` is running its disable/enable cycle. Lets
   * `disablePlugin()` keep `#appliedInitialPage` so a React re-render does not
   * look like a fresh enable.
   *
   * @type {boolean}
   */
  #isUpdatingPlugin = false;
  /**
   * `true` from an `enablePlugin()` until the page state is computed. `updatePlugin()` and `onDataReady()`
   * compute it themselves; otherwise the ready step does (at init, and after a direct `enablePlugin()` call).
   *
   * @type {boolean}
   */
  #stateOwed = false;
  /**
   * Page size setup by the user. It can be a number or 'auto' (in which case the plugin will
   * calculate the page size based on the viewport size and row heights).
   *
   * @type {number | 'auto'}
   */
  #pageSize: number | 'auto' = 10;
  /**
   * UI instance of the pagination plugin.
   *
   * @type {PaginationUI}
   */
  #ui: PaginationUI | null = null;
  /**
   * Pagination calculation strategy instance. It is used to calculate the pagination state
   * based on the user-defined settings. The result of the state is used to update the
   * pagination index mapper.
   *
   * @type {AutoPageSizeStrategy | FixedPageSizeStrategy | null}
   */
  #calcStrategy: ReturnType<typeof createPaginatorStrategy> | null = null;
  /**
   * Flag indicating if the plugin is in the process of updating the index cache (execution operation).
   * Prevents circular calls when the index cache is updated.
   *
   * @type {boolean}
   */
  #internalExecutionCall = false;
  /**
   * Flag indicating if the plugin is in the process of updating the internal state (render operation).
   * Prevents circular calls when the render call is triggered by the pagination plugin itself.
   *
   * @type {boolean}
   */
  #internalRenderCall = false;
  /**
   * Total row count from the last successful `afterDataProviderFetch` when `#isDataProviderActive()` is true.
   * Dropped whenever the state is computed with no DataProvider backing the grid.
   *
   * @type {number|null}
   */
  #serverSideTotalCount: number | null = null;
  /**
   * The page and page count the pager last showed, or `null` before the first state is known. A recompute
   * announces the page only when it moves either of them. Kept here, not in the UI, because `updatePlugin()`
   * builds a new UI each time. Kept across `updatePlugin()`, cleared on a real disable.
   *
   * @type {{ currentPage: number, totalPages: number } | null}
   */
  #announcedPageState: { currentPage: number; totalPages: number } | null = null;
  /**
   * Set while the first page state after enable is still settling, `null` otherwise. For
   * `FIRST_STATE_SETTLE_DELAY` milliseconds after that state is recorded, a recompute that only follows the layout
   * (the render-driven recount of an `'auto'` page size, an index cache update that changed no index) replaces it
   * silently: that is the grid settling after it was built or shown, not something the user did. The timer that
   * ends the window compares this token, so a timer left by an earlier enable cannot end a later window early.
   * Cleared by a recompute with a cause of its own, on a real disable, and in `destroy()`.
   *
   * @type {object | null}
   */
  #firstStateSettling: object | null = null;
  /**
   * Checks if the plugin is enabled in the handsontable settings. This method is executed in {@link Hooks#beforeInit}
   * hook and if it returns `true` than the {@link Pagination#enablePlugin} method is called.
   *
   * The pagination bar renders into the bottom slot and registers a focus scope, and the
   * `LayoutManager`, the `FocusScopeManager` and the root grid element all belong to the main
   * Handsontable instance. In a nested grid (the one the `handsontable`, `autocomplete`, and
   * `dropdown` cell types create) none of them exists, so the plugin stays disabled there. A custom
   * `uiContainer` does not change that:
   * it replaces the bottom-slot placement only, while the focus scope and the root grid element are
   * still required.
   *
   * @returns {boolean}
   */
  isEnabled(): boolean {
    return isRootInstance(this.hot) && !!this.hot.getSettings()[PLUGIN_KEY];
  }

  /**
   * Enables the plugin functionality for this Handsontable instance.
   */
  enablePlugin() {
    if (this.enabled) {
      return;
    }

    const settings = this.hot.getSettings()[PLUGIN_KEY];
    const declaredInitialPage = readDeclaredInitialPage(settings);

    // Use the raw grid value, which core has already merged when this runs. `getSetting()`
    // reads the plugin's own copy, which `onUpdateSettings` now refreshes before an enable too,
    // but the raw value does not depend on that order.
    if (typeof declaredInitialPage !== 'number') {
      this.#appliedInitialPage = undefined;
    } else if (declaredInitialPage !== this.#appliedInitialPage) {
      this.#setCurrentPage(declaredInitialPage);
      this.#appliedInitialPage = declaredInitialPage;
    }

    if ((settings as Record<string, unknown>)?.pageSize !== undefined) {
      this.#pageSize = this.getSetting<number | 'auto'>('pageSize')!;
    }

    this.#serverSideTotalCount = null;

    this.#pagedRowsMap = this.hot.rowIndexMapper.createAndRegisterIndexMap(this.pluginName!, 'hiding', false);
    this.hot._addRowRevealer(this.#prepareRowReveal);

    if (this.#pageSize === 'auto' && !this.hot.getPlugin('autoRowSize')?.enabled) {
      warn(AUTO_PAGE_SIZE_WARNING);
    }

    this.#calcStrategy = createPaginatorStrategy(this.#pageSize === 'auto' ? 'auto' : 'fixed');

    if (!this.#ui) {
      this.#ui = new PaginationUI({
        rootElement: this.hot.rootGridElement,
        uiContainer: this.getSetting('uiContainer'),
        isRtl: this.hot.isRtl(),
        themeName: this.hot.getCurrentThemeName(),
        themeScopeClassName: this.hot.themeManager?.scopeClassName,
        phraseTranslator: (key: string, extraArguments?: unknown) => this.hot.getTranslatedPhrase(key, extraArguments),
        a11yAnnouncer: (message: unknown) => announce(String(message ?? ''), 'polite'),
        syncIcon: (
          container: HTMLElement,
          slotClass: string,
          name: Parameters<typeof syncIcon>[3],
          options?: Parameters<typeof syncIcon>[4],
        ) => syncIcon(this.hot, container, slotClass, name, options),
        uiContext: createUiContext(this.hot, this.eventManager),
        pageSizeSelectId: createControlId(this.hot, 'page-size'),
      });

      this.#updateSectionsVisibilityState();
      this.#ui
        .addLocalHook('firstPageClick', () => this.firstPage())
        .addLocalHook('prevPageClick', () => this.prevPage())
        .addLocalHook('nextPageClick', () => this.nextPage())
        .addLocalHook('lastPageClick', () => this.lastPage())
        .addLocalHook('pageSizeChange', (pageSize: number | 'auto') => this.setPageSize(pageSize));
    }

    // The layout manager owns the bottom-slot placement and ordering. With a custom `uiContainer`
    // the UI installs itself there instead, so the slot registration is skipped. The manager only
    // exists on the root instance. With `isEnabled()` gated on `isRootInstance` that half is always
    // false in practice, and it stays only as a statement of the requirement, not as support for a
    // nested grid: a direct `enablePlugin()` call on a non-root instance dies earlier, in the UI,
    // which reads `rootGridElement`.
    if (isRootInstance(this.hot) && !this.getSetting('uiContainer')) {
      this.hot.getLayoutManager()
        .register(PLUGIN_KEY, this.#ui.getContainer(), { side: 'bottom', weight: LAYOUT_WEIGHT });
    }

    this.addHook('beforeSelectAll', this.#onBeforeSelectAllRows);
    this.addHook('beforeSelectColumns', this.#onBeforeSelectAllRows);
    this.addHook('beforeSetRangeEnd', this.#onBeforeSetRangeEnd);
    this.addHook('beforeSelectionHighlightSet', this.#onBeforeSelectionHighlightSet);
    this.addHook('beforePaste', this.#onBeforePaste);
    this.addHook('afterViewRender', this.#onAfterViewRender);
    this.addHook('afterRender', this.#onAfterRender);
    this.addHook('afterLanguageChange', this.#onAfterLanguageChange);
    this.addHook('afterSetTheme', this.#onAfterSetTheme);
    this.addHook('afterDataProviderFetch', this.#onAfterDataProviderFetch, -1);

    this.hot.rowIndexMapper.addLocalHook('cacheUpdated', this.#onIndexCacheUpdate);

    this.#registerFocusScope();

    this.#stateOwed = true;

    super.enablePlugin();
  }

  /**
   * @param {object} result {@link Hooks#afterDataProviderFetch} payload.
   * @param {{ page: number, pageSize: number, sort: *, filters: * }} result.queryParameters Query parameters for the completed fetch.
   * @param {number} result.totalRows Total row count from the provider response.
   * @returns {void}
   */
  #onAfterDataProviderFetch = ({ queryParameters, totalRows }: {
    queryParameters: { page?: number; pageSize?: number | 'auto'; [key: string]: unknown };
    totalRows?: number;
  }) => {
    if (!this.#isDataProviderActive()) {
      return;
    }

    const oldPage = this.#currentPage;
    const oldPageSize = this.#pageSize;
    const { page, pageSize } = queryParameters;

    if (typeof page === 'number' && page >= 1) {
      this.#setCurrentPage(page);
    }
    if (pageSize === 'auto') {
      this.#setPageSizeValue('auto');
    } else if (typeof pageSize === 'number' && pageSize >= 1) {
      this.#setPageSizeValue(pageSize);
    }

    if (this.#isDataProviderActive() && typeof totalRows === 'number' && totalRows >= 0) {
      this.#serverSideTotalCount = totalRows;
    }

    this.#refreshUI();

    if (oldPage !== this.#currentPage) {
      this.hot.runHooks('afterPageChange', oldPage, this.#currentPage);
    }
    if (oldPageSize !== this.#pageSize) {
      this.hot.runHooks('afterPageSizeChange', oldPageSize, this.#pageSize);
    }
  };

  /**
   * Sets the current page (internal state only). Use before #refreshUI when changing page.
   *
   * @param {number} page Page number (1-based).
   */
  #setCurrentPage(page: number) {
    if (page !== this.#currentPage) {
      this.#pageNavigations += 1;
    }

    this.#currentPage = page;
  }

  /**
   * Sets the page size and strategy (internal state only). Use before #refreshUI when changing page size.
   *
   * @param {number|'auto'} pageSize Page size or 'auto'.
   */
  #setPageSizeValue(pageSize: number | 'auto') {
    this.#calcStrategy = createPaginatorStrategy(pageSize === 'auto' ? 'auto' : 'fixed');
    this.#pageSize = pageSize;
  }

  /**
   * Forgets the row total the last DataProvider response reported. The DataProvider plugin calls it when the view
   * the grid shows is about to change, because that total described the view being left: a view that is shown
   * again brings its own total back through {@link Hooks#afterDataProviderFetch}, and one fetching for the first
   * time counts its own rows until its response lands. Does nothing while this plugin is disabled. Internal; not
   * public API.
   *
   * @private
   */
  _resetDataProviderTotal(): void {
    if (!this.enabled) {
      return;
    }

    this.#serverSideTotalCount = null;
  }

  /**
   * Computes the pages again from the rows the grid holds. The DataProvider plugin calls it once it stopped backing
   * the grid: the rows a removed `dataProvider` fetched stay, but the server's row total no longer describes them,
   * and nothing else recomputes the pages when only `dataProvider` leaves the settings. A page past the last one
   * is put back on the last one. Updates the pager at once and leaves the rows to the next render. While core
   * applies settings ahead of a load that has not run yet it does nothing: the load recomputes the pages against
   * the new rows, as `updateSettings()` with `data` does, so the page is not clamped against the rows being
   * replaced. Does nothing while this plugin is disabled or before the grid is built (no rows to count yet).
   * Internal; not public API.
   *
   * @private
   */
  _syncDataProviderRemoval(): void {
    if (!this.enabled || !this.hot.view || this.isDataLoadPending()) {
      return;
    }

    this.#computeAndApplyState();
  }

  /**
   * Puts the page and page size back to the configured `initialPage` and `pageSize` without firing the page hooks,
   * and returns the configured `initialPage`. The DataProvider plugin calls it when the grid has just changed to a
   * view that has no response yet: the page and page size the previous view left describe that view, and the new
   * view's first fetch asks for the configured ones, as the grid's own first fetch does. Until that response gives a
   * row total, the pages are counted from the rows the grid holds, so the page shown may be clamped below the one
   * returned; the response brings the page, page size, and total in through {@link Hooks#afterDataProviderFetch}.
   * Does nothing and returns `undefined` while this plugin is disabled. Internal; not public API.
   *
   * @private
   * @returns {number|undefined} The configured initial page.
   */
  _resetDataProviderPage(): number | undefined {
    if (!this.enabled) {
      return;
    }

    const initialPage = this.getSetting<number>('initialPage')!;

    this.#setCurrentPage(initialPage);
    this.#setPageSizeValue(this.getSetting<number | 'auto'>('pageSize')!);
    this.#computeAndApplyState();

    return initialPage;
  }

  /**
   * Tells whether a DataProvider currently backs the grid. Read on demand, because the answer
   * changes whenever `updateSettings()` adds or removes a `dataProvider`, and this plugin is not
   * updated then.
   *
   * @returns {boolean}
   */
  #isDataProviderActive(): boolean {
    return this.hot.runHooks('hasExternalDataSource') === true;
  }

  /**
   * Recomputes pagination state, adjusts viewport elements, and re-renders the table.
   * Use this single entry point for all UI refresh after changing currentPage or pageSize.
   *
   */
  #refreshUI() {
    this.#computeAndApplyState();
    this.hot.render();
  }

  /**
   * Restores the page after a failed external load.
   *
   * @param {number} previousPage Page to restore (1-based).
   * @category Pagination
   */
  revertPageTo(previousPage: number) {
    const attemptedPage = this.#currentPage;

    this.#setCurrentPage(previousPage);
    this.hot.scrollViewportTo({ row: 0 });
    this.#refreshUI();
    this.hot.runHooks('afterPageChange', attemptedPage, previousPage);
  }

  /**
   * Restores the page size after a failed external load.
   *
   * @param {number | 'auto'} previousPageSize Previous page size.
   * @param {number} [previousPage] The page to restore (1-based). The attempted page size may have moved the
   * current page to the last page it allowed; this page is put back without firing {@link Hooks#afterPageChange},
   * as that move fired none either.
   * @category Pagination
   */
  revertPageSizeTo(previousPageSize: number | 'auto', previousPage?: number) {
    const attemptedPageSize = this.#pageSize;

    this.#setPageSizeValue(previousPageSize);

    if (typeof previousPage === 'number' && previousPage >= 1) {
      // Set directly, not through `#setCurrentPage()`: this undoes the clamp of the attempted page size, which
      // counted no page choice either.
      this.#currentPage = previousPage;
    }

    this.#refreshUI();
    this.hot.runHooks('afterPageSizeChange', attemptedPageSize, previousPageSize);
  }

  /**
   * Computes the page state once the data the settings describe is loaded. Core's
   * `_applySettingsAndData()` applies settings ahead of their data, and `updatePlugin()` leaves the
   * computation for this step then: run against the rows the grid still held, it clamped the declared
   * `initialPage` to their page count and rendered them under the new configuration.
   *
   * @private
   */
  onDataReady() {
    if (!this.takeDeferredDataWork()) {
      return;
    }

    this.#stateOwed = false;
    this.#refreshUI();
  }

  /**
   * Computes the page state when no `updatePlugin()` or `onDataReady()` computed it: at init, and after a
   * direct `enablePlugin()` call. Core runs it once after each enable or update, when the data is loaded and
   * the view exists.
   *
   * At init it runs before the `init` hook and the first render, so the page is applied to the index mapper
   * before AutoColumnSize and AutoRowSize measure from their `init` listeners. It does not render then, and
   * leaves an `'auto'` page size to the render, which measures the rows it needs. On a grid already drawn it
   * computes and renders.
   *
   * @private
   */
  onGridReady() {
    if (!this.#stateOwed) {
      return;
    }

    this.#stateOwed = false;

    // Whether the grid can measure, not whether this is the init pass: a grid that never drew (at init, or
    // built hidden) cannot size an `'auto'` page and shows nothing a render would change. Its first render
    // measures the `'auto'` page, as every render does.
    if (this.hot.view._wt.drawn) {
      this.#refreshUI();
    } else if (this.#pageSize !== 'auto') {
      this.#computeAndApplyState();
    }
  }

  /**
   * Updates the plugin state. This method is executed when {@link Core#updateSettings} is invoked.
   */
  updatePlugin() {
    this.#isUpdatingPlugin = true;

    try {
      this.disablePlugin();
      this.enablePlugin();
    } finally {
      this.#isUpdatingPlugin = false;
    }

    if (this.isDataWorkDeferred()) {
      this.deferDataWork();
    } else {
      this.#stateOwed = false;
      this.#refreshUI();
    }

    super.updatePlugin();
  }

  /**
   * Disables the plugin functionality for this Handsontable instance.
   */
  disablePlugin() {
    this.hot._removeRowRevealer(this.#prepareRowReveal);
    this.hot.rowIndexMapper
      .removeLocalHook('cacheUpdated', this.#onIndexCacheUpdate)
      .unregisterMap(this.pluginName!);

    this.#unregisterFocusScope();

    // Mirrors the guard in `enablePlugin()`: always false in practice, see the comment there.
    if (isRootInstance(this.hot)) {
      this.hot.getLayoutManager().unregister(PLUGIN_KEY, 'bottom');
    }

    this.#ui?.destroy();
    this.#ui = null;

    if (!this.#isUpdatingPlugin) {
      this.#appliedInitialPage = undefined;
      this.#announcedPageState = null;
      this.#firstStateSettling = null;
    }

    super.disablePlugin();
  }

  /**
   * Gets the pagination current state. Returns an object with the following properties:
   *  - `currentPage`: The current page number.
   *  - `totalPages`: The total number of pages.
   *  - `pageSize`: The page size.
   *  - `pageSizeList`: The list of page sizes.
   *  - `autoPageSize`: Whether the page size is calculated automatically.
   *  - `numberOfRenderedRows`: The number of rendered rows.
   *  - `firstVisibleRowIndex`: The index of the first visible row.
   *  - `lastVisibleRowIndex`: The index of the last visible row.
   *
   * @returns {{
   *   currentPage: number,
   *   totalPages: number,
   *   pageSize: number,
   *   pageSizeList: Array<number | 'auto'>,
   *   autoPageSize: boolean,
   *   numberOfRenderedRows: number,
   *   firstVisibleRowIndex: number,
   *   lastVisibleRowIndex: number
   * }}
   */
  getPaginationData() {
    const totalPages = this.#calcStrategy?.getTotalPages() ?? 0;
    let firstVisibleRowIndex = -1;
    let lastVisibleRowIndex = -1;

    if (this.#isDataProviderActive()) {
      const countRows = this.hot.countRows();

      if (countRows > 0) {
        firstVisibleRowIndex = 0;
        lastVisibleRowIndex = countRows - 1;
      }
    } else {
      const state = this.#calcStrategy?.getState(this.#currentPage);

      if (!state) {
        return {
          currentPage: this.#currentPage,
          totalPages: 0,
          pageSize: 0,
          pageSizeList: [],
          autoPageSize: false,
          numberOfRenderedRows: 0,
          firstVisibleRowIndex,
          lastVisibleRowIndex,
        };
      }

      const {
        pageSize,
        startIndex,
      } = state;

      const countRows = this.hot.countRows();
      let visibleCount = 0;

      let rowIndex = startIndex;

      while (visibleCount < pageSize) {
        if (rowIndex >= countRows) {
          break;
        }

        if (this.hot.rowIndexMapper.isHidden(this.hot.toPhysicalRow(rowIndex))) {
          rowIndex += 1;
          // eslint-disable-next-line no-continue
          continue;
        }

        if (firstVisibleRowIndex === -1) {
          firstVisibleRowIndex = rowIndex;
        }

        lastVisibleRowIndex = rowIndex;
        visibleCount += 1;
        rowIndex += 1;
      }
    }

    const stateForReturn = this.#calcStrategy?.getState(this.#currentPage);

    return {
      currentPage: this.#currentPage,
      totalPages,
      pageSize: stateForReturn?.pageSize ?? this.#pageSize,
      pageSizeList: [...(this.getSetting<unknown[]>('pageSizeList') ?? [])],
      autoPageSize: this.#pageSize === 'auto',
      numberOfRenderedRows: this.hot.rowIndexMapper.getRenderableIndexesLength(),
      firstVisibleRowIndex,
      lastVisibleRowIndex,
    };
  }

  /**
   * Returns the current 1-based page index from internal pagination state.
   *
   * @returns {number} Current page (at least 1).
   */
  getCurrentPage() {
    return this.#currentPage;
  }

  /**
   * Returns the current page size from internal pagination state. May be `'auto'`.
   *
   * @returns {number | 'auto'} Current page size or `'auto'`.
   */
  getCurrentPageSize() {
    return this.#pageSize;
  }

  /**
   * Allows changing the page for specified page number.
   *
   * @param {number} pageNumber The page number to set (from 1 to N). If `0` is passed, it
   * will be transformed to `1`.
   * @fires Hooks#beforePageChange
   * @fires Hooks#afterPageChange
   */
  setPage(pageNumber: number): void {
    if (!this.enabled) {
      return;
    }

    this.runOperation('set_page', () => this.#setPage(pageNumber));
  }

  /**
   * The body of `setPage()`, run inside its operation.
   *
   * @param {number} pageNumber The page number to set.
   */
  #setPage(pageNumber: number): void {
    const oldPage = this.#currentPage;
    const shouldProceed = this.hot.runHooks('beforePageChange', oldPage, pageNumber);

    if (shouldProceed === false) {
      return;
    }

    this.#setCurrentPage(pageNumber);
    this.#refreshUI();
    this.hot.scrollViewportTo({ row: 0 });
    this.hot.runHooks('afterPageChange', oldPage, this.#currentPage);
  }

  /**
   * Resets the current page to the initial page (`initialValue`) defined in the settings.
   */
  resetPage(): void {
    this.setPage(this.getSetting<number>('initialPage')!);
  }

  /**
   * Changes the page size for the pagination. The method recalculates the state based
   * on the new page size and re-renders the table. If `'auto'` is passed, the plugin will
   * calculate the page size based on the viewport size and row heights to make sure
   * that there will be no vertical scrollbar in the table.
   *
   * @param {number | 'auto'} pageSize The page size to set.
   * @fires Hooks#beforePageSizeChange
   * @fires Hooks#afterPageSizeChange
   */
  setPageSize(pageSize: number | 'auto'): void {
    if (!this.enabled) {
      return;
    }

    this.runOperation('set_page_size', () => this.#setPageSize(pageSize));
  }

  /**
   * The body of `setPageSize()`, run inside its operation.
   *
   * @param {number | 'auto'} pageSize The page size to set.
   */
  #setPageSize(pageSize: number | 'auto'): void {
    const oldPageSize = this.#pageSize;
    const shouldProceed = this.hot.runHooks('beforePageSizeChange', oldPageSize, pageSize);

    if (shouldProceed === false) {
      return;
    }

    if (pageSize === 'auto' && !this.hot.getPlugin('autoRowSize')?.enabled) {
      warn(AUTO_PAGE_SIZE_WARNING);
    }

    this.#setPageSizeValue(pageSize);
    this.#refreshUI();
    this.hot.runHooks('afterPageSizeChange', oldPageSize, this.#pageSize);
  }

  /**
   * Resets the page size to the initial value (`pageSize`) defined in the settings.
   */
  resetPageSize(): void {
    this.setPageSize(this.getSetting<number | 'auto'>('pageSize')!);
  }

  /**
   * Resets the pagination state to the initial values defined in the settings.
   */
  resetPagination(): void {
    this.runOperation('reset_pagination', () => {
      this.resetPage();
      this.resetPageSize();
    });
    this.#updateSectionsVisibilityState();
  }

  /**
   * Returns the current page and page size, for UndoRedo. The rows a page hides are not recorded:
   * the plugin rebuilds them from the restored page. A grid paged by a data provider records
   * nothing – its pages come from the server.
   *
   * @private
   * @param {*} previous The value the previous capture returned.
   * @returns {object|undefined}
   */
  captureState(previous: unknown): unknown {
    if (this.#isDataProviderActive()) {
      return undefined;
    }

    if (isPageState(previous) && previous.currentPage === this.#currentPage &&
        previous.pageSize === this.#pageSize) {
      return previous;
    }

    return { currentPage: this.#currentPage, pageSize: this.#pageSize };
  }

  /**
   * Puts back the page and the page size a `captureState()` call recorded, and rebuilds the rows
   * the page hides. Hook-silent: the page hooks fired when the user acted.
   *
   * @private
   * @param {*} state The recorded state.
   */
  restoreState(state: unknown): void {
    if (this.#isDataProviderActive() || !isPageState(state)) {
      return;
    }

    if (state.pageSize !== this.#pageSize) {
      this.#setPageSizeValue(state.pageSize);
    }

    this.#setCurrentPage(state.currentPage);
    this.#computeAndApplyState();
  }

  /**
   * The page and the page size name no column, so a `columns` settings update never makes a page
   * change unsafe to undo.
   *
   * @private
   * @returns {number[]}
   */
  getStateColumns(): readonly number[] {
    return [];
  }

  /**
   * Switches the page to the next one.
   */
  nextPage(): void {
    this.setPage(this.#currentPage + 1);
  }

  /**
   * Switches the page to the previous one.
   */
  prevPage(): void {
    this.setPage(this.#currentPage - 1);
  }

  /**
   * Switches the page to the first one.
   */
  firstPage(): void {
    this.setPage(1);
  }

  /**
   * Switches the page to the last one.
   */
  lastPage(): void {
    this.setPage(this.#calcStrategy?.getTotalPages() ?? 1);
  }

  /**
   * Checks, based on the current internal state, if there is a previous page.
   *
   * @returns {boolean}
   */
  hasPreviousPage(): boolean {
    return this.#currentPage > 1;
  }

  /**
   * Checks, based on the current internal state, if there is a next page.
   *
   * @returns {boolean}
   */
  hasNextPage(): boolean {
    return this.#currentPage < (this.#calcStrategy?.getTotalPages() ?? 0);
  }

  /**
   * Gets the visual data for the current page. The returned data may be longer than the defined
   * page size as the data may contain hidden rows (rows that are not rendered in the table).
   *
   * @returns {Array<Array>} Returns the data for the current page.
   */
  getCurrentPageData(): unknown[] {
    const {
      firstVisibleRowIndex,
      lastVisibleRowIndex,
    } = this.getPaginationData();

    if (firstVisibleRowIndex === -1 || lastVisibleRowIndex === -1) {
      return [];
    }

    return this.hot.getData(firstVisibleRowIndex, 0, lastVisibleRowIndex, this.hot.countCols() - 1);
  }

  /**
   * Shows the page size section in the pagination UI.
   *
   * @fires Hooks#afterPageSizeVisibilityChange
   */
  showPageSizeSection(): void {
    this.#ui?.setPageSizeSectionVisibility(true);
    this.hot.runHooks('afterPageSizeVisibilityChange', true);
  }

  /**
   * Hides the page size section in the pagination UI.
   *
   * @fires Hooks#afterPageSizeVisibilityChange
   */
  hidePageSizeSection(): void {
    this.#ui?.setPageSizeSectionVisibility(false);
    this.hot.runHooks('afterPageSizeVisibilityChange', false);
  }

  /**
   * Shows the page counter section in the pagination UI.
   *
   * @fires Hooks#afterPageCounterVisibilityChange
   */
  showPageCounterSection(): void {
    this.#ui?.setCounterSectionVisibility(true);
    this.hot.runHooks('afterPageCounterVisibilityChange', true);
  }

  /**
   * Hides the page counter section in the pagination UI.
   *
   * @fires Hooks#afterPageCounterVisibilityChange
   */
  hidePageCounterSection(): void {
    this.#ui?.setCounterSectionVisibility(false);
    this.hot.runHooks('afterPageCounterVisibilityChange', false);
  }

  /**
   * Shows the page navigation section in the pagination UI.
   *
   * @fires Hooks#afterPageNavigationVisibilityChange
   */
  showPageNavigationSection(): void {
    this.#ui?.setNavigationSectionVisibility(true);
    this.hot.runHooks('afterPageNavigationVisibilityChange', true);
  }

  /**
   * Hides the page navigation section in the pagination UI.
   *
   * @fires Hooks#afterPageNavigationVisibilityChange
   */
  hidePageNavigationSection(): void {
    this.#ui?.setNavigationSectionVisibility(false);
    this.hot.runHooks('afterPageNavigationVisibilityChange', false);
  }

  /**
   * Updates the visibility state of the pagination sections based on the current settings.
   */
  #updateSectionsVisibilityState() {
    if (this.getSetting('showPageSize')) {
      this.showPageSizeSection();
    } else {
      this.hidePageSizeSection();
    }

    if (this.getSetting('showCounter')) {
      this.showPageCounterSection();
    } else {
      this.hidePageCounterSection();
    }

    if (this.getSetting('showNavigation')) {
      this.showPageNavigationSection();
    } else {
      this.hidePageNavigationSection();
    }
  }

  /**
   * Builds the values of the hiding map for the current page: `true` for every renderable row outside the
   * page. The map is written with one `setValues()` call, because a write per row fires a `change` hook
   * per row, which costs time proportional to the total row count on every page change.
   *
   * The renderable indexes array is the index mapper's own cache, so it is read and never modified.
   *
   * @param {number[]} renderableIndexes Physical indexes of the renderable rows, in visual order.
   * @returns {boolean[] | null} The map values, or `null` when there is nothing to hide: no map, no renderable
   * row, or no row outside the current page.
   */
  #buildPagedRowsValues(renderableIndexes: number[]): boolean[] | null {
    if (!this.#pagedRowsMap || renderableIndexes.length === 0) {
      return null;
    }

    const rowsCount = renderableIndexes.length;
    const pageState = this.#calcStrategy?.getState(this.#currentPage);
    // A fractional page size gives a fractional window. Cut it at whole rows, as `Array#splice` did.
    const pageStart = Math.trunc(pageState?.startIndex ?? 0) || 0;
    const pageSize = Math.trunc(pageState?.pageSize ?? 0) || 0;
    const rowsBeforePage = Math.min(pageStart, rowsCount);
    const firstRowAfterPage = Math.max(pageStart + pageSize, rowsBeforePage);

    if (rowsBeforePage === 0 && firstRowAfterPage >= rowsCount) {
      return null;
    }

    const mapLength = this.#pagedRowsMap.getLength();
    const values = new Array<boolean>(mapLength).fill(false);

    // `setValues()` resizes the map to the array, so a row index past the map's end must not extend it.
    for (let index = 0; index < rowsBeforePage; index += 1) {
      const physicalRow = renderableIndexes[index];

      if (physicalRow < mapLength) {
        values[physicalRow] = true;
      }
    }

    for (let index = firstRowAfterPage; index < rowsCount; index += 1) {
      const physicalRow = renderableIndexes[index];

      if (physicalRow < mapLength) {
        values[physicalRow] = true;
      }
    }

    return values;
  }

  /**
   * Applies the current pagination state to the internal index mapper and updates the UI.
   *
   * @param {boolean} [firesExecutionHooks=true] `false` for the recompute an `'auto'` page size does on each
   * render, which stores the paged rows with no execution hooks fired.
   * @param {boolean} [followsLayout=false] `true` for a recompute that only follows the layout, with no cause
   * of its own (see `#firstStateSettling`).
   */
  #computeAndApplyState(firesExecutionHooks = true, followsLayout = false) {
    this.#internalExecutionCall = true;
    this.#pagedRowsMap?.clear();

    const renderableIndexes = this.hot.rowIndexMapper.getRenderableIndexes();
    const renderableRowsLength = renderableIndexes.length;
    const { stylesHandler } = this.hot;

    const externalPagedMode = this.#isDataProviderActive();

    if (!externalPagedMode) {
      this.#serverSideTotalCount = null;
    }

    const totalItems = externalPagedMode
      ? (this.#serverSideTotalCount ?? renderableRowsLength)
      : renderableRowsLength;

    this.#calcStrategy?.calculate({
      pageSize: this.#pageSize,
      totalItems,
      viewportSizeProvider: () => {
        const view = this.hot.view;

        if (view.isVerticallyScrollableByWindow()) {
          const bodyStyle = getComputedStyle(this.hot.rootDocument.body);
          const margin = Number.parseInt(bodyStyle.marginTop, 10) + Number.parseInt(bodyStyle.marginBottom, 10);
          const columnHeaderHeight = this.hot.hasColHeaders()
            ? view._wt.wtViewport.getColumnHeaderHeight() : 0;
          const paginationContainerHeight = this.#ui?.getHeight();
          const workspaceHeight = view.getWorkspaceHeight();

          return workspaceHeight - (paginationContainerHeight ?? 0) - columnHeaderHeight - margin;
        }

        const scrollbarWidth = view.hasHorizontalScroll() ? getScrollbarWidth() : 0;

        return view.getViewportHeight() - scrollbarWidth;
      },
      itemsSizeProvider: () => {
        const rowHeights = this.hot.rowIndexMapper
          .getRenderableIndexes()
          .map((physicalIndex: number) => {
            const visualRowIndex = this.hot.toVisualRow(physicalIndex);

            return this.hot
              .getRowHeight(visualRowIndex) ?? stylesHandler.getDefaultRowHeight(visualRowIndex);
          });

        return rowHeights;
      },
    });

    const totalPages = this.#calcStrategy?.getTotalPages();

    this.#currentPage = clamp(this.#currentPage, 1, totalPages ?? 1);

    const pagedRowsValues = externalPagedMode ? null : this.#buildPagedRowsValues(renderableIndexes);

    if (pagedRowsValues !== null) {
      const storePagedRows = () => {
        this.#pagedRowsMap?.setValues(pagedRowsValues);
      };

      // The recompute an `'auto'` page size does on each render is bookkeeping, like the sizes the auto-size
      // plugins store there, so it fires no execution hooks. A page change a caller asks for still does.
      if (firesExecutionHooks) {
        this.hot.batchExecution(storePagedRows, true);
      } else {
        this.hot._batchExecutionWithoutHooks(storePagedRows, true);
      }
    } else if (!externalPagedMode) {
      this.hot.rowIndexMapper.updateCache(true);
    }

    this.#internalExecutionCall = false;

    const paginationData = this.getPaginationData();

    const uiState: Record<string, unknown> = {
      ...paginationData,
      totalRenderedRows: externalPagedMode ? totalItems : renderableRowsLength,
      announcePage: this.#recordPageState(this.#currentPage, totalPages ?? 1, externalPagedMode, followsLayout),
    };

    if (externalPagedMode) {
      const totalRows = totalItems;
      const pageSize = this.#calcStrategy?.getState(this.#currentPage)?.pageSize ?? this.#pageSize;

      uiState.counterStartRow = ((this.#currentPage - 1) * (pageSize as number)) + 1;
      uiState.counterEndRow = Math.min((this.#currentPage * (pageSize as number)), totalRows);
    }

    this.#ui?.updateState(uiState);
  }

  /**
   * Records the page and page count the pager shows, and returns whether they differ from the ones recorded
   * before. Call it once per recompute: a second call compares the state with itself. The first state after the plugin is enabled is recorded without being reported, so loading the
   * grid announces nothing. While a DataProvider backs the grid and no response has given the row total, the
   * count comes from the rows the grid holds, not from the server, so that state is neither recorded nor
   * reported: the response brings the real one. The same holds for an `'auto'` page size before the grid has
   * drawn: an index cache update at init (an initial sort) counts the pages against a viewport nobody measured,
   * and the first render counts them again. That first count runs from `afterViewRender`, which Walkontable
   * fires before it marks the grid drawn, so the recompute `#onAfterViewRender` makes counts as measured.
   *
   * A measured first count can still move before anyone acts: a grid built hidden is shown, and its first render
   * counts against a root height written while the bar measured nothing, which core corrects in the same frame. So
   * the first state stays open for `FIRST_STATE_SETTLE_DELAY` milliseconds (`#firstStateSettling`), and a recompute
   * that only follows the layout within that time replaces it silently. After it, or after a recompute with a cause
   * of its own, every recompute compares, so a recount that moves the page or the count (a height change, a window
   * resize, an edit that makes a row taller) announces.
   *
   * @param {number} currentPage The page shown.
   * @param {number} totalPages The number of pages.
   * @param {boolean} externalPagedMode Whether a DataProvider backs the grid.
   * @param {boolean} followsLayout Whether the recompute only follows the layout.
   * @returns {boolean} `true` when the page or the page count changed.
   */
  #recordPageState(
    currentPage: number,
    totalPages: number,
    externalPagedMode: boolean,
    followsLayout: boolean,
  ): boolean {
    const isProvisional = externalPagedMode
      ? this.#serverSideTotalCount === null
      : this.#pageSize === 'auto' && !this.hot.view._wt.drawn && !this.#internalRenderCall;

    if (isProvisional) {
      return false;
    }

    const previous = this.#announcedPageState;

    this.#announcedPageState = { currentPage, totalPages };

    if (previous === null) {
      this.#openFirstStateSettling();

      return false;
    }

    if (followsLayout && this.#firstStateSettling !== null) {
      return false;
    }

    if (!followsLayout) {
      this.#firstStateSettling = null;
    }

    return (previous.currentPage !== currentPage || previous.totalPages !== totalPages);
  }

  /**
   * Opens the settle window of the first page state (see `#firstStateSettling`).
   */
  #openFirstStateSettling() {
    const token = {};

    this.#firstStateSettling = token;
    this.hot._registerTimeout(() => {
      if (this.#firstStateSettling === token) {
        this.#firstStateSettling = null;
      }
    }, FIRST_STATE_SETTLE_DELAY);
  }

  /**
   * Registers the focus scope for the pagination plugin.
   */
  #registerFocusScope() {
    const container = this.#ui?.getContainer();

    if (!container) {
      return;
    }

    this.hot.getFocusScopeManager()
      .registerScope(PLUGIN_KEY, container, {
        shortcutsContextName: SHORTCUTS_CONTEXT_NAME,
        runOnlyIf: () => Boolean(this.getSetting('showPageSize')) || Boolean(this.getSetting('showNavigation')),
        onActivate: (focusSource: unknown) => {
          const focusableElements = this.#ui?.getFocusableElements();

          if (focusableElements && focusableElements.length > 0) {
            if (focusSource === 'tab_from_above') {
              focusableElements[0]?.focus();

            } else if (focusSource === 'tab_from_below') {
              focusableElements[focusableElements.length - 1]?.focus();
            }
          }
        },
      });
  }

  /**
   * Unregisters the focus scope for the pagination plugin.
   *
   * Nothing was registered on a non-root instance, where the plugin never enables and the
   * `FocusScopeManager` does not exist, so a direct `disablePlugin()` call there must not reach it.
   */
  #unregisterFocusScope() {
    if (!isRootInstance(this.hot)) {
      return;
    }

    this.hot.getFocusScopeManager().unregisterScope(PLUGIN_KEY);
  }

  /**
   * Called before the selection of columns or all table is made. It modifies the selection rows range
   * to the range of the current page.
   *
   * @param {CellCoords} from Starting cell coordinates.
   * @param {CellCoords} to Ending cell coordinates.
   */
  #onBeforeSelectAllRows = (from: { row: number; [key: string]: unknown },
                            to: { row: number; [key: string]: unknown }) => {
    const { firstVisibleRowIndex, lastVisibleRowIndex } = this.getPaginationData();

    if (this.#currentPage > 1 || from.row >= 0) {
      from.row = firstVisibleRowIndex;
    }

    to.row = lastVisibleRowIndex;
  };

  /**
   * Called before the selection end is fired. It modifies the selection to the range of
   * the current page.
   *
   * @param {CellCoords} coords Ending cell coordinates.
   */
  #onBeforeSetRangeEnd = (coords: { row: number }) => {
    if (this.hot.selection.isSelectedByColumnHeader()) {
      const { lastVisibleRowIndex } = this.getPaginationData();

      coords.row = lastVisibleRowIndex;
    }
  };

  /**
   * Returns the page that shows a visual row, or `null` when no page does: the row is hidden by another feature
   * too, the rows come from a `dataProvider` (one page at a time), or no page state exists.
   *
   * @param {number} visualRow The visual row.
   * @returns {number|null}
   */
  #getPageOfRow(visualRow: number): number | null {
    if (this.#isDataProviderActive() || !this.#calcStrategy || !this.#pagedRowsMap) {
      return null;
    }

    const { rowIndexMapper } = this.hot;
    const isHiddenElsewhere = (physicalRow: number) => rowIndexMapper.isHidden(physicalRow)
      && this.#pagedRowsMap!.getValueAtIndex(physicalRow) !== true;
    const targetPhysicalRow = this.hot.toPhysicalRow(visualRow);

    if (targetPhysicalRow === null || isHiddenElsewhere(targetPhysicalRow)) {
      return null;
    }

    let position = 0;

    for (let row = 0; row < visualRow; row++) {
      const physicalRow = this.hot.toPhysicalRow(row);

      if (physicalRow !== null && !isHiddenElsewhere(physicalRow)) {
        position += 1;
      }
    }

    const totalPages = this.#calcStrategy.getTotalPages();

    for (let page = 1; page <= totalPages; page++) {
      const state = this.#calcStrategy.getState(page);

      if (state && position >= state.startIndex && position < state.startIndex + state.pageSize) {
        return page;
      }
    }

    return null;
  }

  /**
   * Prepares a reveal of a row the plugin keeps on another page. Core calls it through `_prepareRowReveal()` when
   * an editor starts to wait for its validator, and the editor uses the returned function when a rejected value
   * reopens it on its record after a sort moved the record to another page. The returned function shows the
   * record's page only while no page was chosen since the wait started: a page the user moved to meanwhile is kept,
   * and the editor closes. A page the clamp changed (a filter left fewer pages) is not a choice, so the record's page
   * is still shown then. A plain selection of a row on another page does not ask, and keeps working as before.
   *
   * @returns {Function} Takes a visual row and returns whether the page changed.
   */
  #prepareRowReveal = (): ((visualRow: number) => boolean) => {
    const navigationsAtStart = this.#pageNavigations;

    return (visualRow: number): boolean => {
      if (!this.enabled || this.#pageNavigations !== navigationsAtStart) {
        return false;
      }

      const page = this.#getPageOfRow(visualRow);

      if (page === null || page === this.#currentPage) {
        return false;
      }

      this.setPage(page);

      return this.#currentPage === page;
    };
  };

  /**
   * The hook corrects the focus position (before drawing it) after the selection was made
   * (the visual coordinates was collected).
   */
  #onBeforeSelectionHighlightSet = () => {
    if (!this.hot.getSettings().navigableHeaders) {
      return;
    }

    const selectedRange = this.hot.getSelectedRangeLast();

    if (!selectedRange) {
      return;
    }

    if (!selectedRange.isSingle()) {
      const { highlight } = selectedRange;
      const topRow = selectedRange.getTopStartCorner().row;
      const bottomRow = selectedRange.getBottomEndCorner().row;

      if (highlight.row !== null && topRow !== null && bottomRow !== null) {
        highlight.row = clamp(highlight.row, topRow, bottomRow);
      }
    }
  };

  /**
   * Called before the paste operation is performed. It truncates the clipboard so the paste
   * cannot overflow past the last visible row of the current page. The leading rows of the
   * clipboard are kept; the overflow tail is dropped.
   *
   * The paste start row is the top row of the active selection, the same cell the CopyPaste plugin
   * writes at. The copy-source ranges (`copyableRanges`) are not used: with `fragmentSelection: true`
   * the plugin does not refresh them when the selection moves, so they can point at the copy source.
   *
   * @param {Array} pastedData The data that was pasted.
   * @returns {boolean} Returns `false` to prevent the paste operation.
   */
  #onBeforePaste = (pastedData: unknown[][]) => {
    const {
      firstVisibleRowIndex,
      lastVisibleRowIndex,
    } = this.getPaginationData();

    if (firstVisibleRowIndex === -1 || lastVisibleRowIndex === -1) {
      return false;
    }

    const startRow = this.hot.getSelectedRangeActive()?.getTopStartCorner().row;

    if (pastedData.length === 0 || startRow === null || startRow === undefined) {
      return;
    }

    const remainingRowCount = Math.max(0, lastVisibleRowIndex - startRow + 1);

    if (pastedData.length > remainingRowCount) {
      pastedData.length = remainingRowCount;
    }
  };

  /**
   * Called after the view is rendered. It recalculates the pagination state only when
   * the `pageSize` is set to `'auto'`. In this case, the plugin will compute the
   * page size based on the viewport size and row heights for each render cycle to make sure
   * that each row resize, multiline cell value, or other factors that may affect the
   * rows height will be taken into account.
   */
  #onAfterViewRender = () => {
    if (this.#pageSize !== 'auto' || this.#internalRenderCall) {
      this.#internalRenderCall = false;

      return;
    }

    this.#internalRenderCall = true;
    // Only the recompute is silent. The render that follows runs listeners, and a page change one of them
    // asks for fires the execution hooks.
    this.#computeAndApplyState(false, true);
    this.hot.render();
  };

  /**
   * Called after the grid is rendered. It holds the body of a grid with no rows open, so a root with a free
   * height does not collapse to its column headers and leave the pager touching them.
   */
  #onAfterRender = () => {
    const holder = this.hot.view._wt.wtTable.holder;

    this.#ui?.syncEmptyBodyReserve(holder, this.#shouldReserveEmptyBody(holder));
  };

  /**
   * Tells whether the body should keep its own height now: nothing is drawn, the holder follows its content
   * (the engine gave it no pixel height, as it does for a free root height and not inside a sized scroll
   * parent), the pager sits under the grid, and `emptyDataState` is not already holding the same space open.
   *
   * @param {HTMLElement} holder The table holder.
   * @returns {boolean}
   */
  #shouldReserveEmptyBody(holder: HTMLElement): boolean {
    const holderHeight = holder.style.height;

    return this.hot.view.countRenderableRows() === 0 &&
      (holderHeight === '' || holderHeight === 'auto') &&
      !this.getSetting('uiContainer') &&
      !this.hot.getPlugin('emptyDataState')?.enabled;
  }

  /**
   * Called after the language change. It recomputes the pagination state which updates the UI.
   */
  #onAfterLanguageChange = () => {
    this.#refreshUI();
  };

  /**
   * Called after the theme is set. It updates the theme of the pagination container.
   *
   * @param {string | undefined} themeName The name of the theme to use.
   */
  #onAfterSetTheme = (themeName: unknown) => {
    this.#ui?.updateTheme(themeName as string | undefined, this.hot.themeManager?.scopeClassName);
    this.#ui?.refreshIcons();
  };

  /**
   * IndexMapper cache update listener. Once the cache is updated, we need to recompute
   * the pagination state.
   *
   * The method uses arrow function to keep the reference to the class method. Necessary for
   * the `removeLocalHook` method of the row index mapper.
   *
   * @param {object} state Which indexes the update changed.
   * @param {boolean} state.indexesSequenceChanged Whether the order of the indexes changed.
   * @param {boolean} state.trimmedIndexesChanged Whether the trimmed indexes changed.
   * @param {boolean} state.hiddenIndexesChanged Whether the hidden indexes changed.
   */
  #onIndexCacheUpdate = ({ indexesSequenceChanged, trimmedIndexesChanged, hiddenIndexesChanged }: {
    indexesSequenceChanged: boolean;
    trimmedIndexesChanged: boolean;
    hiddenIndexesChanged: boolean;
  }) => {
    if (!this.#internalExecutionCall && this.hot?.view) {
      // An update that changed no index (a forced flush) only follows the layout.
      this.#computeAndApplyState(true, !indexesSequenceChanged && !trimmedIndexesChanged && !hiddenIndexesChanged);
    }
  };

  /**
   * Destroys the plugin instance.
   */
  destroy() {
    this.#pagedRowsMap = null;
    this.#announcedPageState = null;
    this.#firstStateSettling = null;
    this.#calcStrategy = null;
    this.#ui?.destroy();
    this.#ui = null;

    super.destroy();
  }
}
