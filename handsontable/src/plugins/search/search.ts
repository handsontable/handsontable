import type { HotInstance } from '../../core/types';
import type { CellProperties } from '../../settings';
import { BasePlugin } from '../base';
import { normalizeClassNames } from '../../helpers/dom/element';
import { hasOwnProperty, isObject } from '../../helpers/object';
import { isUndefined } from '../../helpers/mixed';
import { localeLowerCase } from '../../helpers/string';
import { LICENSE } from './feature.generated';

/**
 * Local type-guard narrowing `unknown` to `Record<string, unknown>`.
 * `isObject` is intentionally non-narrowing in the public API.
 *
 * @param {unknown} v The value to check.
 * @returns {boolean}
 */
function isPlainRecord(v: unknown): v is Record<string, unknown> {
  return isObject(v);
}

export const PLUGIN_KEY = 'search';
export const PLUGIN_PRIORITY = 190;
const DEFAULT_SEARCH_RESULT_CLASS = 'htSearchResult';

/**
 * How many rows `query()` reads at once. Each block is read one column at a time, which resolves the
 * column once per block instead of once per cell, and keeps the values held at a time bounded.
 */
const QUERY_ROW_BLOCK_SIZE = 1000;

/**
 * Clears the search mark of a cell and lets the viewport meta eviction drop the cell again.
 *
 * @param {object} cellMeta The cell meta to clear.
 */
function unmarkSearchResult(cellMeta: Record<string, unknown>) {
  cellMeta.isSearchResult = false;

  if (hasOwnProperty(cellMeta, '_persistedMetaProps')) {
    (cellMeta._persistedMetaProps as Set<string>).delete('isSearchResult');
  }
}

/**
 * The grids whose running query wrote its results to the cells, so `query()` can tell that run from one
 * whose callbacks never call the default one (they only count, for example) and must leave the marks alone.
 */
const gridsMarkedByQuery = new WeakSet<HotInstance>();

/**
 * Writes the test result of a cell to its meta, as the default callback does.
 *
 * Only a match stores a meta object. A non-match is written to the meta the cell already has: a
 * stored one gets `false`, and a cell with no stored meta is left without one, so a query does not
 * store a meta object for every cell it scans. Such a cell reads `isSearchResult` as `undefined`, the
 * same as a non-match whose meta was evicted.
 *
 * @param {Core} instance The Handsontable instance.
 * @param {number} row Visual row index.
 * @param {number} col Visual column index.
 * @param {boolean} testResult Whether the cell matched the query.
 * @param {object} [testedMeta] The meta `query()` already read for the cell. A non-match writes to it instead
 * of reading the meta again; a match ignores it and reads the stored meta.
 */
function markSearchResult(
  instance: HotInstance, row: number, col: number, testResult: boolean, testedMeta?: CellProperties
) {
  gridsMarkedByQuery.add(instance);

  // `isSearchResult` is written directly here, not through `setMeta`, so on its own it would be dropped
  // when the cell is evicted from the viewport (and the highlight lost after scrolling away and back).
  // Record it in `_persistedMetaProps` for matches so the viewport meta eviction keeps the cell; it
  // then also shifts with the data on row/column insert/remove, exactly like the meta object itself.
  // Non-matches are removed from the set so they stay evictable. It is intentionally NOT recorded as
  // user-defined, so an `updateSettings` cache reset clears it - the next `query()` re-applies it.
  // The set is read as an own property only: an inherited one belongs to the column or grid layer.
  if (testResult) {
    const cellMeta = instance.getCellMeta(row, col);

    cellMeta.isSearchResult = true;

    if (!hasOwnProperty(cellMeta, '_persistedMetaProps')) {
      cellMeta._persistedMetaProps = new Set<string>();
    }

    (cellMeta._persistedMetaProps as Set<string>).add('isSearchResult');

    return;
  }

  // For a cell with no stored meta this is a temporary object, so the write is dropped with it.
  unmarkSearchResult(testedMeta ?? instance.getCellMetaTransient(row, col));
}

const DEFAULT_CALLBACK = function(instance: HotInstance, row: number, col: number, data: unknown, testResult: boolean) {
  markSearchResult(instance, row, col, testResult);
};

const DEFAULT_QUERY_METHOD = function(query: string, value: unknown, cellProperties: Record<string, unknown>) {
  if (isUndefined(query) || query === null || !query.toLocaleLowerCase || query.length === 0) {
    return false;
  }
  if (isUndefined(value) || value === null) {
    return false;
  }

  const locale = cellProperties.locale as string | undefined;

  return localeLowerCase(String(value), locale).indexOf(localeLowerCase(query, locale)) !== -1;
};

/**
 * Per-cell overrides stored in the `search` meta property.
 */
interface CellSearchMeta {
  callback?: typeof DEFAULT_CALLBACK;
  queryMethod?: typeof DEFAULT_QUERY_METHOD;
}

/**
 * One `query()` call: its arguments and the results it collects.
 */
interface QueryRun {
  queryStr: string;
  callback: typeof DEFAULT_CALLBACK;
  queryMethod: typeof DEFAULT_QUERY_METHOD;
  results: { row: number; col: number; data: unknown }[];
}

/**
 * `HotInstance` augmented with the internal `_getDataAtColumnForRows` method, the bulk form of
 * `getDataAtCell()`. It exists on the Core runtime object but is intentionally NOT part of the public
 * `HotInstance` type; this plugin is an internal consumer and reaches it through this local type.
 */
type HotInstanceInternal = HotInstance & {
  _getDataAtColumnForRows(column: number, physicalRows: (number | null)[]): unknown[];
};

/**
 * @plugin Search
 * @class Search
 *
 * @description
 * The search plugin provides an interface to search data across the grid.
 *
 * In order to enable search mechanism, {@link Options#search} option must be set to `true`.
 *
 * @example
 * ```js
 * // as boolean
 * search: true
 * // as a object with one or more options
 * search: {
 *   callback: myNewCallbackFunction,
 *   queryMethod: myNewQueryMethod,
 *   searchResultClass: 'customClass'
 * }
 *
 * // Access to search plugin instance:
 * const searchPlugin = hot.getPlugin('search');
 *
 * // Set callback programmatically:
 * searchPlugin.setCallback(myNewCallbackFunction);
 * // Set query method programmatically:
 * searchPlugin.setQueryMethod(myNewQueryMethod);
 * // Set search result cells class programmatically:
 * searchPlugin.setSearchResultClass(customClass);
 * ```
 */
export class Search extends BasePlugin {
  /**
   * Returns the plugin key used to identify and access this plugin within Handsontable.
   */
  static get PLUGIN_KEY() {
    return PLUGIN_KEY;
  }

  /**
   * Returns the priority value that determines the plugin's initialization order relative to other plugins.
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
   * Function called during querying for each cell from the {@link DataMap}.
   *
   * @private
   * @type {Function}
   */
  callback = DEFAULT_CALLBACK;
  /**
   * Query function is responsible for determining whether a query matches the value stored in a cell.
   *
   * @private
   * @type {Function}
   */
  queryMethod = DEFAULT_QUERY_METHOD;
  /**
   * Class name added to each cell that belongs to the searched query.
   *
   * @private
   * @type {string}
   */
  searchResultClass = DEFAULT_SEARCH_RESULT_CLASS;
  /**
   * The last enabling value applied from the `search` setting, so that `true` replacing an object can
   * be told apart from `true` sent again. Cleared when the `search` setting turns the plugin off.
   */
  #appliedSettings: unknown = null;

  /**
   * Returns the value each option an object setting sets takes when the object leaves it out: an object
   * sets the options it names and keeps the others (see `BasePlugin`). Internal; not public API.
   *
   * @private
   * @returns {object}
   */
  _getObjectSettingDefaults(): Record<string, unknown> {
    return {
      searchResultClass: DEFAULT_SEARCH_RESULT_CLASS,
      queryMethod: DEFAULT_QUERY_METHOD,
      callback: DEFAULT_CALLBACK,
    };
  }

  /**
   * Checks if the plugin is enabled in the handsontable settings. This method is executed in {@link Hooks#beforeInit}
   * hook and if it returns `true` then the {@link AutoRowSize#enablePlugin} method is called.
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

    const searchSettings = this.hot.getSettings()[PLUGIN_KEY];

    this.updatePluginSettings(searchSettings as Record<string, unknown>);

    this.addHook('beforeRenderer', this.#onBeforeRenderer);

    super.enablePlugin();
  }

  /**
   * Disables the plugin functionality for this Handsontable instance.
   */
  disablePlugin() {
    // The class lives in the stored meta of every cell that was painted while it matched, on screen
    // or scrolled away since. Strip it there, not through a render: a render reaches only the
    // rendered band, and a match scrolled back into view later would still carry the class. The
    // `isSearchResult` flag stays, so `updatePlugin()` (disable + enable) keeps the results, as it
    // always did. Every cell then repaints from the stripped meta, under any `renderMode`.
    this.#removeResultClassFromStoredMeta();
    this.hot.markAllCellsChanged();

    if (!this.isEnabled()) {
      this.#appliedSettings = null;
    }

    super.disablePlugin();
  }

  /**
   * Updates the plugin's state.
   *
   * This method is executed when [`updateSettings()`](@/api/core.md#updatesettings) is invoked with any of the following configuration options:
   *  - [`search`](@/api/options.md#search)
   */
  updatePlugin() {
    this.disablePlugin();
    this.enablePlugin();

    super.updatePlugin();
  }

  /**
   * Makes the query.
   *
   * @param {string} queryStr Value to be search.
   * @param {Function} [callback] Callback function performed on cells with values which matches to the searched query.
   * @param {Function} [queryMethod] Query function responsible for determining whether a query matches the value stored in a cell.
   * @returns {object[]} Return an array of objects with `row`, `col`, `data` properties or empty array.
   */
  query(queryStr: string, callback = this.getCallback(), queryMethod = this.getQueryMethod()): unknown[] {
    const rowCount = this.hot.countRows();
    const colCount = this.hot.countCols();
    const run: QueryRun = { queryStr, callback, queryMethod, results: [] };

    gridsMarkedByQuery.delete(this.hot);

    // The cells are tested and the callbacks called in row order, as before; only the reads are
    // batched. A callback that changes data sees the values read at the start of its row block.
    for (let blockStart = 0; blockStart < rowCount; blockStart += QUERY_ROW_BLOCK_SIZE) {
      const blockEnd = Math.min(rowCount, blockStart + QUERY_ROW_BLOCK_SIZE);
      const columnsData = this.#readRowBlock(blockStart, blockEnd, colCount);

      for (let row = blockStart; row < blockEnd; row++) {
        for (let col = 0; col < colCount; col++) {
          this.#testCell(run, row, col, columnsData[col][row - blockStart]);
        }
      }
    }

    // With no visible rows no callback runs, so nothing tells a counting callback from a marking one.
    if (rowCount === 0 || gridsMarkedByQuery.has(this.hot)) {
      this.#unmarkTrimmedRows();
    }

    // The result class is applied inside `beforeRenderer`, from state only this plugin holds, so a
    // `renderMode: 'onChange'` cell would keep the previous query's class. Every cell has to paint.
    this.hot.markAllCellsChanged();

    return run.results;
  }

  /**
   * Gets the callback function.
   *
   * @returns {Function} Return the callback function.
   */
  getCallback(): typeof DEFAULT_CALLBACK {
    return this.callback;
  }

  /**
   * Sets the callback function. This function will be called during querying for each cell.
   *
   * @param {Function} newCallback A callback function.
   */
  setCallback(newCallback: typeof DEFAULT_CALLBACK): void {
    this.callback = newCallback;
  }

  /**
   * Gets the query method function.
   *
   * @returns {Function} Return the query method.
   */
  getQueryMethod(): typeof DEFAULT_QUERY_METHOD {
    return this.queryMethod;
  }

  /**
   * Sets the query method function. The function is responsible for determining whether a query matches the value stored in a cell.
   *
   * @param {Function} newQueryMethod A function with specific match logic.
   */
  setQueryMethod(newQueryMethod: typeof DEFAULT_QUERY_METHOD): void {
    this.queryMethod = newQueryMethod;
  }

  /**
   * Gets search result cells class name.
   *
   * @returns {string} Return the cell class name.
   */
  getSearchResultClass(): string {
    return this.searchResultClass;
  }

  /**
   * Sets search result cells class name. This class name will be added to each cell that belongs to the searched query.
   *
   * @param {string} newElementClass CSS class name.
   */
  setSearchResultClass(newElementClass: string): void {
    this.searchResultClass = newElementClass;
  }

  /**
   * Updates the settings of the plugin.
   *
   * An object sets the options it names and keeps the others. A value that is not an object (`true`)
   * replacing an object puts the three options back to their defaults, the way a grid built with that
   * value starts, including the values set at runtime through `setQueryMethod()`, `setCallback()` and
   * `setSearchResultClass()`. The same value sent again changes nothing, so the values set through those
   * setters survive it. A `search: false` forgets the object, so the `true` that turns the plugin back on
   * keeps the options as they were.
   *
   * @param {object} searchSettings The plugin settings, taken from Handsontable configuration.
   * @private
   */
  updatePluginSettings(searchSettings: Record<string, unknown>) {
    if (!searchSettings) {
      return;
    }

    const previousSettings = this.#appliedSettings;

    this.#appliedSettings = searchSettings;

    if (!isObject(searchSettings)) {
      if (isObject(previousSettings)) {
        this.setSearchResultClass(DEFAULT_SEARCH_RESULT_CLASS);
        this.setQueryMethod(DEFAULT_QUERY_METHOD);
        this.setCallback(DEFAULT_CALLBACK);
      }

      return;
    }

    if (searchSettings.searchResultClass) {
      this.setSearchResultClass(String(searchSettings.searchResultClass));
    }

    if (searchSettings.queryMethod) {
      this.setQueryMethod(searchSettings.queryMethod as typeof DEFAULT_QUERY_METHOD);
    }

    if (searchSettings.callback) {
      this.setCallback(searchSettings.callback as typeof DEFAULT_CALLBACK);
    }
  }

  /**
   * The `beforeRenderer` hook callback.
   *
   * @param {HTMLTableCellElement} TD The rendered `TD` element.
   * @param {number} row Visual row index.
   * @param {number} col Visual column index.
   * @param {string|number} prop Column property name or a column index, if datasource is an array of arrays.
   * @param {string} value Value of the rendered cell.
   * @param {object} cellProperties Object containing the cell's properties.
   */
  #onBeforeRenderer = (
    TD: HTMLTableCellElement, row: number, col: number, prop: string | number,
    value: string, cellProperties: CellProperties
  ) => {
    // TODO: #4972
    // `className` is publicly typed `string | string[]`. `normalizeClassNames()` returns a fresh
    // array, so the push and splice below never reach a grid-level or column-level array - that is
    // one instance shared by every cell through the cell meta prototype chain.
    const classArray = normalizeClassNames(cellProperties.className);

    // `isSearchResult` is recorded in `_persistedMetaProps` for matches (see the default callback), so
    // it survives viewport meta eviction and shifts with the cell on row/column changes - reading it
    // here is enough; no separate match-coordinate set is needed.
    const isSearchResult = cellProperties.isSearchResult;

    // The plugin's runtime state, not the `search` setting: a direct `disablePlugin()` leaves the
    // setting as it was, and its one-shot pass through this hook exists to strip the class.
    if (this.enabled && isSearchResult) {
      if (!classArray.includes(this.searchResultClass)) {
        classArray.push(`${this.searchResultClass}`);
      }

    } else if (classArray.includes(this.searchResultClass)) {
      classArray.splice(classArray.indexOf(this.searchResultClass), 1);
    }

    cellProperties.className = classArray.join(' ');
  };

  /**
   * Reads the values of a block of visual rows, one column at a time. Returns the same values as
   * `getDataAtCell()` for each cell.
   *
   * @param {number} blockStart The first visual row of the block.
   * @param {number} blockEnd The visual row after the last one of the block.
   * @param {number} colCount The number of columns to read.
   * @returns {Array[]} The values of each column, in the order of the rows.
   */
  #readRowBlock(blockStart: number, blockEnd: number, colCount: number): unknown[][] {
    const hot = this.hot as HotInstanceInternal;
    const physicalRows: (number | null)[] = [];
    const columnsData: unknown[][] = [];

    for (let row = blockStart; row < blockEnd; row++) {
      physicalRows.push(hot.toPhysicalRow(row));
    }

    for (let col = 0; col < colCount; col++) {
      columnsData.push(hot._getDataAtColumnForRows(col, physicalRows));
    }

    return columnsData;
  }

  /**
   * Tests one cell against the query, collects it when it matches, and calls the cell's callback.
   *
   * The meta is read without storing it: a stored meta is returned as it is, and a cell without one
   * gets a temporary object, so a query over the whole grid does not store a meta object per cell.
   *
   * @param {QueryRun} run The query call.
   * @param {number} row Visual row index.
   * @param {number} col Visual column index.
   * @param {*} cellData The value of the cell.
   */
  #testCell(run: QueryRun, row: number, col: number, cellData: unknown) {
    const cellProperties = this.hot.getCellMetaTransient(row, col);
    // cellProperties.search is unknown in CellMeta; assert once to the known shape
    const cellSearch = cellProperties.search as CellSearchMeta | undefined;
    const cellCallback = cellSearch?.callback ?? run.callback;
    const cellQueryMethod = cellSearch?.queryMethod ?? run.queryMethod;
    const testResult = cellQueryMethod(run.queryStr, cellData, cellProperties);

    if (testResult) {
      run.results.push({ row, col, data: cellData });
    }

    if (cellCallback === DEFAULT_CALLBACK) {
      markSearchResult(this.hot, row, col, testResult, cellProperties);

    } else if (cellCallback) {
      cellCallback(this.hot, row, col, cellData, testResult);
    }
  }

  /**
   * Clears the marks an earlier query left in the trimmed rows (filtered out, or under a collapsed
   * parent). A query does not test those rows, so the marks would show again once the rows are back.
   */
  #unmarkTrimmedRows() {
    const { rowIndexMapper } = this.hot;
    const rowCount = rowIndexMapper.getNumberOfIndexes();

    if (rowIndexMapper.getNotTrimmedIndexesLength() === rowCount) {
      return;
    }

    for (let physicalRow = 0; physicalRow < rowCount; physicalRow++) {
      if (this.hot.toVisualRow(physicalRow) === null) {
        this.hot.getCellMetaAtRow(physicalRow)
          .filter(cellMeta => cellMeta.isSearchResult)
          .forEach(unmarkSearchResult);
      }
    }
  }

  /**
   * Removes the result class from the `className` of every stored cell meta that carries it.
   */
  #removeResultClassFromStoredMeta() {
    this.hot.getCellsMeta().forEach((cellMeta: Record<string, unknown>) => {
      const classNames = normalizeClassNames(cellMeta.className as string | string[] | undefined);

      if (classNames.includes(this.searchResultClass)) {
        cellMeta.className = classNames.filter(className => className !== this.searchResultClass).join(' ');
      }
    });
  }

  /**
   * Destroys the plugin instance.
   */
  destroy() {
    super.destroy();
  }
}
