/**
 * @description
 *
 * ::: only-for javascript
 * Handsontable DataGrid events are the common interface that function in 2 ways: as __callbacks__ and as __hooks__.
 * :::
 *
 * ::: only-for react
 * This page lists all the **Handsontable DataGrid hooks** – callbacks that let you react before or after an action occurs.
 * :::
 *
 * @example
 *
 * ::: only-for javascript
 * ```js
 * // using events as callbacks
 * ...
 * const hot1 = new Handsontable(document.getElementById('example1'), {
 *   afterChange: function(changes, source) {
 *     $.ajax({
 *       url: "save.php',
 *       data: change
 *     });
 *   }
 * });
 * ...
 * ```
 * :::
 *
 * ::: only-for react
 * ```jsx
 * <HotTable
 *   afterChange={(changes, source) => {
 *     fetch('save.php', {
 *       method: 'POST',
 *       headers: {
 *         'Accept': 'application/json',
 *         'Content-Type': 'application/json'
 *       },
 *       body: JSON.stringify(changes)
 *     });
 *   }}
 * />
 * ```
 * :::
 *
 * ::: only-for angular
 * ```ts
 * settings = {
 *   afterChange: (changes, source) => {
 *     changes?.forEach(([row, prop, oldValue, newValue]) => {
 *       // Some logic...
 *     });
 *   },
 * };
 * ```
 *
 * ```html
 * <hot-table [settings]="settings" />
 * ```
 * :::
 *
 * ::: only-for javascript
 * ```js
 * // using events as plugin hooks
 * ...
 * const hot1 = new Handsontable(document.getElementById('example1'), {
 *   myPlugin: true
 * });
 *
 * const hot2 = new Handsontable(document.getElementById('example2'), {
 *   myPlugin: false
 * });
 *
 * // global hook
 * Handsontable.hooks.add('afterChange', function() {
 *   // Fired twice - for hot1 and hot2
 *   if (this.getSettings().myPlugin) {
 *     // function body - will only run for hot1
 *   }
 * });
 *
 * // local hook (has same effect as a callback)
 * hot2.addHook('afterChange', function() {
 *   // function body - will only run in #example2
 * });
 * ```
 * :::
 *
 * ::: only-for react
 * ```jsx
 * const hotRef1 = useRef(null);
 * const hotRef2 = useRef(null);
 *
 * // Using events as plugin hooks:
 * ...
 *
 * <HotTable
 *   ref={hotRef1}
 *   myPlugin={true}
 * });
 *
 * <HotTable
 *   ref={hotRef2}
 *   myPlugin={false}
 * });
 *
 * ...
 *
 * const hot2 = hotRef2.current.hotInstance;
 * // local hook (has same effect as a callback)
 * hot2.addHook('afterChange', function() {
 *   // function body - will only run in #example2
 * });
 *
 * // global hook
 * Handsontable.hooks.add('afterChange', function() {
 *   // Fired twice - for hot1 and hot2
 *   if (this.getSettings().myPlugin) {
 *     // function body - will only run for first instance
 *   }
 * });
 * ```
 * :::
 * ...
 */

export const REGISTERED_HOOKS = [
  /**
   * Fired after resetting a cell's meta. This happens when the {@link Core#updateSettings} method is called.
   *
   * @event Hooks#afterCellMetaReset
   */
  'afterCellMetaReset',

  /**
   * Fired after one or more cells has been changed. The changes are triggered in any situation when the
   * value is entered using an editor or changed using API (e.q [`setDataAtCell`](@/api/core.md#setdataatcell) method).
   *
   * For performance reasons, the `changes` array is `null` when the `source` is `"loadData"` or `"updateData"`.
   *
   * Calling [`updateSettings()`](@/api/core.md#updatesettings) with the `data` option inside this hook
   * triggers another `afterChange` call with the `"updateData"` source. Check the `source` argument
   * to prevent an infinite loop.
   *
   * A change to a cell with a [`validator`](@/api/options.md#validator) is written when the validator answers,
   * which is always at least one microtask after the change was made. The change is written to the record it was
   * made on, even when a sort, a row move, a filter, or a row insert or removal moved that record in the meantime,
   * and `row` is the visual row the record has when the value lands. When a filter or another trimming feature
   * took the record out of the visual space in the meantime, `row` is `null`; to find that record, pass the change
   * to [`getPhysicalRowOfChange()`](@/api/core.md#getphysicalrowofchange) inside this hook. When the record was
   * removed in the meantime, the change is not written, and this hook does not report it.
   *
   * **Breaking change (19.0):** `row` can be `null`, and the type of `changes` is `AppliedCellChange[] | null`
   * instead of `CellChange[] | null`. See the migration guide.
   *
   * @event Hooks#afterChange
   * @param {Array[]|null} changes 2D array containing information about each of the edited cells
   *                               `[[row, prop, oldVal, newVal], ...]`, or `null` for the `"loadData"`
   *                               and `"updateData"` sources. `row` is a visual row index, or `null` for a record
   *                               trimmed out of the visual space. `prop` is a property name,
   *                               a column index, or – when [`columns[].data`](@/api/options.md#columns) is a function –
   *                               the column accessor function. To resolve a visual column index from `prop`, call
   *                               [`propToCol()`](@/api/core.md#proptocol). Unlike
   *                               [`beforeValidate`](@/api/hooks.md#beforevalidate) and
   *                               [`afterValidate`](@/api/hooks.md#aftervalidate), this hook passes the accessor function
   *                               as `prop` so the grid can write data back. Read more:
   *                               [Binding to data: Identify changed columns in hooks](@/guides/getting-started/binding-to-data/binding-to-data.md#identify-changed-columns-in-hooks).
   * @param {string} [source] String that identifies source of hook call ([list of all available sources](@/guides/getting-started/events-and-hooks/events-and-hooks.md#definition-for-source-argument)).
   * @example
   * ::: only-for javascript
   * ```js
   * new Handsontable(element, {
   *   afterChange: (changes) => {
   *     changes?.forEach(([row, prop, oldValue, newValue]) => {
   *       // Some logic...
   *     });
   *   }
   * })
   * ```
   * :::
   *
   * ::: only-for react
   * ```jsx
   * <HotTable
   *   afterChange={(changes, source) => {
   *     changes?.forEach(([row, prop, oldValue, newValue]) => {
   *       // Some logic...
   *     });
   *   }}
   * />
   * ```
   * :::
   *
   * ::: only-for angular
   * ```ts
   * settings = {
   *   afterChange: (changes, source) => {
   *     changes?.forEach(([row, prop, oldValue, newValue]) => {
   *       // Some logic...
   *     });
   *   },
   * };
   * ```
   *
   * ```html
   * <hot-table [settings]="settings"></hot-table>
   * ```
   * :::
   */
  'afterChange',

  /**
   * Fired each time user opens {@link ContextMenu} and after setting up the context menu's default options. These options are a collection
   * which user can select by setting an array of keys or an array of objects in {@link Options#contextMenu} option.
   *
   * @event Hooks#afterContextMenuDefaultOptions
   * @param {Array} predefinedItems An array of objects containing information about the pre-defined context menu items.
   */
  'afterContextMenuDefaultOptions',

  /**
   * Fired each time user opens {@link ContextMenu} plugin before setting up the context menu's items but after filtering these options by
   * user ([`contextMenu`](@/api/options.md#contextmenu) option). This hook can by helpful to determine if user use specified menu item or to set up
   * one of the menu item to by always visible.
   *
   * @event Hooks#beforeContextMenuSetItems
   * @param {object[]} menuItems An array of objects containing information about to generated context menu items.
   */
  'beforeContextMenuSetItems',

  /**
   * Fired by {@link DropdownMenu} plugin after setting up the dropdown menu's default options. These options are a
   * collection which user can select by setting an array of keys or an array of objects in {@link Options#dropdownMenu}
   * option.
   *
   * @event Hooks#afterDropdownMenuDefaultOptions
   * @param {object[]} predefinedItems An array of objects containing information about the pre-defined dropdown menu items.
   */
  'afterDropdownMenuDefaultOptions',

  /**
   * Fired by {@link DropdownMenu} plugin before setting up the dropdown menu's items but after filtering these options
   * by user ([`dropdownMenu`](@/api/options.md#dropdownmenu) option). This hook can by helpful to determine if user use specified menu item or to set
   * up one of the menu item to by always visible.
   *
   * @event Hooks#beforeDropdownMenuSetItems
   * @param {object[]} menuItems An array of objects containing information about to generated dropdown menu items.
   */
  'beforeDropdownMenuSetItems',

  /**
   * Fired by {@link ContextMenu} plugin after hiding the context menu. This hook is fired when {@link Options#contextMenu}
   * option is enabled.
   *
   * @event Hooks#afterContextMenuHide
   * @param {object} context The {@link ContextMenu} plugin instance.
   */
  'afterContextMenuHide',

  /**
   * Fired by {@link ContextMenu} plugin before opening the context menu. This hook is fired when {@link Options#contextMenu}
   * option is enabled.
   *
   * @event Hooks#beforeContextMenuShow
   * @param {object} context The {@link ContextMenu} instance.
   */
  'beforeContextMenuShow',

  /**
   * Fired by {@link ContextMenu} plugin after opening the context menu. This hook is fired when {@link Options#contextMenu}
   * option is enabled.
   *
   * @event Hooks#afterContextMenuShow
   * @param {object} context The {@link ContextMenu} plugin instance.
   */
  'afterContextMenuShow',

  /**
   * Fired by {@link CopyPaste} plugin after reaching the copy limit while copying data. This hook is fired when
   * {@link Options#copyPaste} option is enabled.
   *
   * @event Hooks#afterCopyLimit
   * @param {number} selectedRows Count of selected copyable rows.
   * @param {number} selectedColumns Count of selected copyable columns.
   * @param {number} copyRowsLimit Current copy rows limit.
   * @param {number} copyColumnsLimit Current copy columns limit.
   */
  'afterCopyLimit',

  /**
   * Fired before created a new column.
   *
   * @event Hooks#beforeCreateCol
   * @param {number} index Represents the visual index of first newly created column in the data source array.
   * @param {number} amount Number of newly created columns in the data source array.
   * @param {string} [source] String that identifies source of hook call
   *                          ([list of all available sources](@/guides/getting-started/events-and-hooks/events-and-hooks.md#definition-for-source-argument)).
   *                          For example, `'ContextMenu.columnLeft'` or `'ContextMenu.columnRight'` when the user
   *                          inserts a column from the context menu, and `'auto'` when the `minCols` or
   *                          `minSpareCols` option adds columns. These are not the context menu item keys
   *                          (`col_left`, `col_right`).
   * @returns {*} If `false` then creating columns is canceled.
   * @example
   * ::: only-for javascript
   * ```js
   * // Return `false` to cancel column inserting.
   * new Handsontable(element, {
   *   beforeCreateCol: function(data, coords) {
   *     return false;
   *   }
   * });
   * ```
   * :::
   *
   * ::: only-for react
   * ```jsx
   * // Return `false` to cancel column inserting.
   * <HotTable
   *   beforeCreateCol={(data, coords) => {
   *     return false;
   *   }}
   * />
   * ```
   * :::
   *
   * ::: only-for angular
   * ```ts
   * settings = {
   *   beforeCreateCol: (data, coords) => {
   *     // Return `false` to cancel column inserting.
   *     return false;
   *   },
   * };
   * ```
   *
   * ```html
   * <hot-table [settings]="settings"></hot-table>
   * ```
   * :::
   */
  'beforeCreateCol',

  /**
   * Fired after the cache of the column sequence has been updated.
   *
   * @since 16.2.0
   * @event Hooks#afterColumnSequenceCacheUpdate
   * @param {object} indexesChangesState Object containing information about the changes to the column sequence.
   * @param {boolean} indexesChangesState.indexesSequenceChanged Indicates if the sequence of indexes has changed.
   * @param {boolean} indexesChangesState.trimmedIndexesChanged Indicates if the trimmed indexes have changed.
   * @param {boolean} indexesChangesState.hiddenIndexesChanged Indicates if the hidden indexes have changed.
   * @param {'init'|'remove'|'insert'|'move'|'update'} [indexesChangesState.indexesChangeSource] Indicates what caused a sequence change.
   */
  'afterColumnSequenceCacheUpdate',

  /**
   * Fired after the order of columns has changed.
   * This hook is fired by changing column indexes of any type supported by the {@link IndexMapper}.
   *
   * @event Hooks#afterColumnSequenceChange
   * @param {'init'|'remove'|'insert'|'move'|'update'} [source] A string that indicates what caused the change to the order of columns.
   */
  'afterColumnSequenceChange',

  /**
   * Fired after created a new column.
   *
   * @event Hooks#afterCreateCol
   * @param {number} index Represents the visual index of first newly created column in the data source.
   * @param {number} amount Number of newly created columns in the data source.
   * @param {string} [source] String that identifies source of hook call
   *                          ([list of all available sources](@/guides/getting-started/events-and-hooks/events-and-hooks.md#definition-for-source-argument)).
   *                          For example, `'ContextMenu.columnLeft'` or `'ContextMenu.columnRight'` when the user
   *                          inserts a column from the context menu, and `'auto'` when the `minCols` or
   *                          `minSpareCols` option adds columns. These are not the context menu item keys
   *                          (`col_left`, `col_right`).
   */
  'afterCreateCol',

  /**
   * Fired before a new row is created.
   *
   * @event Hooks#beforeCreateRow
   * @param {number} index Represents the visual index at which new row(s) are about to be inserted.
   *                       Note that the actual visual index of the inserted row(s) may differ - use the
   *                       `afterCreateRow` hook to get the final position.
   * @param {number} amount Number of rows to be created.
   * @param {string} [source] String that identifies source of hook call
   *                          ([list of all available sources](@/guides/getting-started/events-and-hooks/events-and-hooks.md#definition-for-source-argument)).
   *                          For example, `'ContextMenu.rowAbove'` or `'ContextMenu.rowBelow'` when the user inserts
   *                          a row from the context menu, and `'auto'` when the `minRows` or `minSpareRows` option
   *                          adds rows. These are not the context menu item keys (`row_above`, `row_below`).
   * @returns {*|boolean} If false is returned the action is canceled.
   */
  'beforeCreateRow',

  /**
   * Fired after created a new row.
   *
   * @event Hooks#afterCreateRow
   * @param {number} index Represents the visual index of first newly created row in the data source array.
   * @param {number} amount Number of newly created rows in the data source array.
   * @param {string} [source] String that identifies source of hook call
   *                          ([list of all available sources](@/guides/getting-started/events-and-hooks/events-and-hooks.md#definition-for-source-argument)).
   *                          For example, `'ContextMenu.rowAbove'` or `'ContextMenu.rowBelow'` when the user inserts
   *                          a row from the context menu, and `'auto'` when the `minRows` or `minSpareRows` option
   *                          adds rows. These are not the context menu item keys (`row_above`, `row_below`).
   */
  'afterCreateRow',

  /**
   * Fired before an alter action is applied (e.g. `insert_row_above`, `insert_row_below`, `remove_row`).
   * Return `false` to cancel the default alter behavior (e.g. so a plugin can handle it via server-side CRUD).
   *
   * @event Hooks#beforeAlter
   * @since 17.1.0
   * @param {string} action The alter action: `'insert_row_above'`, `'insert_row_below'`, `'remove_row'`,
   *                        `'insert_col_start'`, `'insert_col_end'`, `'remove_col'`.
   * @param {number|Array} index Visual row/column index, or for remove actions an array of `[[index, amount], ...]`.
   * @param {number} amount Number of rows/columns to insert or remove (default 1).
   * @param {string} [source] Source of the alter call (e.g. `'ContextMenu.rowAbove'`).
   * @param {boolean} [keepEmptyRows] Whether to keep empty rows (remove_row only).
   * @returns {*|boolean} Return `false` to cancel the alter; the table will not be modified locally.
   */
  'beforeAlter',

  /**
   * Fired after all selected cells are deselected.
   *
   * @event Hooks#afterDeselect
   */
  'afterDeselect',

  /**
   * Fired after destroying the Handsontable instance.
   *
   * @event Hooks#afterDestroy
   */
  'afterDestroy',

  /**
   * Hook fired after `keydown` event is handled.
   *
   * @event Hooks#afterDocumentKeyDown
   * @param {Event} event A native `keydown` event object.
   */
  'afterDocumentKeyDown',

  /**
   * Fired inside the Walkontable's selection `draw` method. Can be used to add additional class names to cells, depending on the current selection.
   *
   * @event Hooks#afterDrawSelection
   * @param {number} currentRow Row index of the currently processed cell.
   * @param {number} currentColumn Column index of the currently cell.
   * @param {number[]} cornersOfSelection Array of the current selection in a form of `[startRow, startColumn, endRow, endColumn]`.
   * @param {number|undefined} layerLevel Number indicating which layer of selection is currently processed.
   * @since 0.38.1
   * @returns {string|undefined} Can return a `String`, which will act as an additional `className` to be added to the currently processed cell.
   */
  'afterDrawSelection',

  /**
   * Fired inside the Walkontable's `refreshSelections` method. Can be used to remove additional class names from all cells in the table.
   *
   * @event Hooks#beforeRemoveCellClassNames
   * @since 0.38.1
   * @returns {string[]|undefined} Can return an `Array` of `String`s. Each of these strings will act like class names to be removed from all the cells in the table.
   */
  'beforeRemoveCellClassNames',

  /**
   * Hook fired after `compositionstart` event is handled.
   *
   * @event Hooks#beforeCompositionStart
   * @since 15.3.0
   * @param {Event} event A native `composition` event object.
   */
  'beforeCompositionStart',

  /**
   * Fired after the document finishes loading a web font, before Handsontable renders the grid again. A font
   * that loads after the grid renders changes the size of the text without changing the size of the
   * container, so a plugin that caches sizes measured from text drops or re-measures them here. The sizing
   * plugins that ship with Handsontable re-measure on this hook too, after the listeners you add with the
   * default order (including a listener in the settings object), so a listener that drops a custom
   * renderer's cached sizes runs before they measure.
   *
   * The hook fires for every font the document loads, whether or not the grid uses it. On a hidden grid
   * (for example, `display: none`), it fires once the grid is shown and comes into view.
   *
   * @event Hooks#afterFontsLoad
   * @since 19.0.0
   */
  'afterFontsLoad',

  /**
   * Fired after getting the cell settings.
   *
   * @event Hooks#afterGetCellMeta
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @param {object} cellProperties Object containing the cell properties.
   */
  'afterGetCellMeta',

  /**
   * Fired after retrieving information about a column header and appending it to the table header.
   *
   * @event Hooks#afterGetColHeader
   * @param {number} column Visual column index. In a grid scrolled horizontally, the corner of the main
   *                        table and of the top overlay gets the index of the column before the first
   *                        rendered one, not a negative index.
   * @param {HTMLTableCellElement} TH Header's TH element.
   * @param {number} [headerLevel=0] (Since 12.2.0) Header level index. Accepts positive (0 to n)
   *                                 and negative (-1 to -n) values. For positive values, 0 points to the
   *                                 topmost header. For negative values, -1 points to the bottom-most
   *                                 header (the header closest to the cells).
   */
  'afterGetColHeader',

  /**
   * Fired after retrieving information about a row header and appending it to the table header.
   *
   * @event Hooks#afterGetRowHeader
   * @param {number} row Visual row index.
   * @param {HTMLTableCellElement} TH Header's TH element.
   */
  'afterGetRowHeader',

  /**
   * Fired by the {@link ImportFile} plugin after the imported result was applied to the grid. Not
   * fired for an import with `apply: false`, for one that a newer import replaced, or for one the
   * plugin was disabled during (`importFile: false` while the file was being read).
   *
   * @event Hooks#afterImport
   * @since 19.0.0
   * @param {ImportResult} result The applied {@link ImportFile} result.
   * @param {string} format The import format, e.g. `'xlsx'`.
   */
  'afterImport',

  /**
   * Fired after the Handsontable instance is initiated.
   *
   * @event Hooks#afterInit
   */
  'afterInit',

  /**
   * Fired after Handsontable's [`data`](@/api/options.md#data)
   * gets modified by the [`loadData()`](@/api/core.md#loaddata) method
   * or the [`updateSettings()`](@/api/core.md#updatesettings) method.
   *
   * The hook also fires once while Handsontable initializes (`initialLoad` is `true`), before the grid has a view.
   * The data getters, such as {@link Core#getDataAtCol}, and the writes, such as {@link Core#setDataAtCell}, work there. The viewport getters, such as
   * {@link Core#getFirstFullyVisibleColumn}, and {@link Core#getCell} return `null`. Methods that need the rendered grid,
   * such as {@link Core#selectCell} and {@link Core#scrollViewportTo}, select or scroll nothing and return `false`.
   *
   * Read more:
   * - [Binding to data](@/guides/getting-started/binding-to-data/binding-to-data.md)
   * - [Saving data](@/guides/getting-started/saving-data/saving-data.md)
   *
   * @event Hooks#afterLoadData
   * @param {Array} sourceData An [array of arrays](@/guides/getting-started/binding-to-data/binding-to-data.md#array-of-arrays), or an [array of objects](@/guides/getting-started/binding-to-data/binding-to-data.md#array-of-objects), that contains Handsontable's data
   * @param {boolean} initialLoad A flag that indicates whether the data was loaded at Handsontable's initialization (`true`) or later (`false`)
   * @param {string} source The source of the call
   */
  'afterLoadData',

  /**
   * Fired after the [`updateData()`](@/api/core.md#updatedata) method
   * modifies Handsontable's [`data`](@/api/options.md#data).
   *
   * Read more:
   * - [Binding to data](@/guides/getting-started/binding-to-data/binding-to-data.md)
   * - [Saving data](@/guides/getting-started/saving-data/saving-data.md)
   *
   * @event Hooks#afterUpdateData
   * @since 11.1.0
   * @param {Array} sourceData An [array of arrays](@/guides/getting-started/binding-to-data/binding-to-data.md#array-of-arrays), or an [array of objects](@/guides/getting-started/binding-to-data/binding-to-data.md#array-of-objects), that contains Handsontable's data
   * @param {boolean} initialLoad A flag that indicates whether the data was loaded at Handsontable's initialization (`true`) or later (`false`)
   * @param {string} source The source of the call
   */
  'afterUpdateData',

  /**
   * Fired after the dataProvider has fetched and loaded data.
   *
   * With the {@link SheetsBar} plugin, it also fires when you switch back to a sheet whose rows were fetched
   * earlier, with that sheet's saved response. Such a payload carries `isRestored: true`, so you can tell it apart
   * from a new `fetchRows` response.
   *
   * @event Hooks#afterDataProviderFetch
   * @since 17.1.0
   * @param {object} result Result object: `{ rows, totalRows, queryParameters, columnSortConfig, filtersConditionsStack }`,
   * plus `isRestored: true` when the payload replays a saved response instead of a new `fetchRows` response.
   */
  'afterDataProviderFetch',

  /**
   * Fired when the dataProvider fetch throws an error (e.g. network error).
   *
   * With the {@link SheetsBar} plugin, it also fires for a sheet you have switched away from, right when its
   * fetch fails; `isVisible` is then passed as `false`, and the error notification waits until you switch back to
   * that sheet.
   *
   * @event Hooks#afterDataProviderFetchError
   * @since 17.1.0
   * @param {Error} error The thrown error.
   * @param {object} queryParameters The query parameters that were used for the request.
   * @param {boolean} [isVisible] Passed as `false` when the request was made for a {@link SheetsBar} sheet other
   * than the one the grid shows; omitted otherwise, so a grid without SheetsBar gets the same two arguments as
   * before.
   */
  'afterDataProviderFetchError',

  /**
   * Fired after a dataProvider `fetchRows` request ends without loading data because it was aborted
   * (superseded by a newer fetch, `AbortSignal`, or plugin disable/destroy).
   *
   * A newer fetch supersedes the running one only once it starts: when a {@link Hooks#beforeDataProviderFetch}
   * listener cancels the newer fetch, the running one keeps going and this hook does not fire for it.
   *
   * @event Hooks#afterDataProviderFetchAbort
   * @since 17.1.0
   * @param {object} queryParameters The query parameters that were used for the aborted request.
   * @param {Error|undefined} reason Abort reason when available (e.g. `AbortError`).
   */
  'afterDataProviderFetchAbort',

  /**
   * Queried to determine if the instance uses an external data source (complete {@link Options#dataProvider} configuration).
   * When the DataProvider plugin is enabled, it adds an instance handler in `enablePlugin()`. Callbacks may return
   * `true`, `false`, or `undefined`; the value propagates through the hook chain as in any other hook.
   *
   * @event Hooks#hasExternalDataSource
   * @since 17.1.0
   * @returns {boolean|void}
   */
  'hasExternalDataSource',

  /**
   * Fired before rows mutation (create, update, remove) is sent to the server. Return `false` to cancel.
   *
   * @event Hooks#beforeRowsMutation
   * @since 17.1.0
   * @param {string} operation One of `'create'`, `'update'`, `'remove'`.
   * @param {object} payload Operation-specific payload (`{ rowsCreate }`, `{ rows: [...] }`, or `{ rowsRemove: [...] }`).
   */
  'beforeRowsMutation',

  /**
   * Fired after rows mutation (create, update, remove) succeeds on the server.
   *
   * @event Hooks#afterRowsMutation
   * @since 17.1.0
   * @param {string} operation One of `'create'`, `'update'`, `'remove'`.
   * @param {object} payload Operation-specific payload.
   */
  'afterRowsMutation',

  /**
   * Fired when rows mutation (create, update, remove) fails on the server.
   *
   * @event Hooks#afterRowsMutationError
   * @since 17.1.0
   * @param {string} operation One of `'create'`, `'update'`, `'remove'`.
   * @param {Error} error The thrown error.
   * @param {object} payload Operation-specific payload.
   */
  'afterRowsMutationError',

  /**
   * Fired after a scroll event, which is identified as a momentum scroll (e.g. on an iPad).
   *
   * @event Hooks#afterMomentumScroll
   */
  'afterMomentumScroll',

  /**
   * Fired after a `mousedown` event is triggered on the cell corner (the drag handle).
   *
   * @event Hooks#afterOnCellCornerMouseDown
   * @param {Event} event `mousedown` event object.
   */
  'afterOnCellCornerMouseDown',

  /**
   * Fired after the user presses a selection-adjustment handle (see [`selectionHandles`](@/api/options.md#selectionhandles)).
   *
   * @event Hooks#afterOnSelectionHandleMouseDown
   * @since 18.1.0
   * @param {Event} event The `mousedown` event.
   * @param {'top' | 'bottom' | 'start' | 'end'} edge The pressed handle's edge.
   */
  'afterOnSelectionHandleMouseDown',

  /**
   * Fired after the user presses a selection edge move zone.
   *
   * @event Hooks#afterOnSelectionEdgeMouseDown
   * @since 18.1.0
   * @param {Event} event The `mousedown` event.
   * @param {'top' | 'bottom' | 'start' | 'end'} edge The pressed edge.
   */
  'afterOnSelectionEdgeMouseDown',

  /**
   * Fired before a `moveCells` drag relocates a selection. Return `false` to cancel the move. To let
   * the move through, return nothing, or the `sourceRange` the listener received. Any other value,
   * `true` included, cancels the move too.
   *
   * @event Hooks#beforeMoveCells
   * @since 18.1.0
   * @param {CellRange} sourceRange The range being moved.
   * @param {CellCoords} targetTopLeft The top-left target cell.
   * @param {boolean} isCopy `true` when copying (Ctrl held) instead of moving.
   * @returns {void|boolean}
   */
  'beforeMoveCells',

  /**
   * Fired after a `moveCells` drag has relocated a selection.
   *
   * @event Hooks#afterMoveCells
   * @since 18.1.0
   * @param {CellRange} sourceRange The original range.
   * @param {CellRange} targetRange The range the data was moved to.
   * @param {boolean} isCopy `true` when the operation was a copy.
   */
  'afterMoveCells',

  /**
   * Fired after a `dblclick` event is triggered on the cell corner (the drag handle).
   *
   * @event Hooks#afterOnCellCornerDblClick
   * @param {Event} event `dblclick` event object.
   */
  'afterOnCellCornerDblClick',

  /**
   * Fired after clicking on a cell or row/column header. In case the row/column header was clicked, the coordinate
   * indexes are negative.
   *
   * For example clicking on the row header of cell (0, 0) results with `afterOnCellMouseDown` called
   * with coordinates `{row: 0, col: -1}`.
   *
   * @event Hooks#afterOnCellMouseDown
   * @param {Event} event `mousedown` event object.
   * @param {CellCoords} coords Coordinates object containing the visual row and visual column indexes of the clicked cell.
   * @param {HTMLTableCellElement} TD Cell's TD (or TH) element.
   */
  'afterOnCellMouseDown',

  /**
   * Fired after clicking on a cell or row/column header. In case the row/column header was clicked, the coordinate
   * indexes are negative.
   *
   * For example clicking on the row header of cell (0, 0) results with `afterOnCellMouseUp` called
   * with coordinates `{row: 0, col: -1}`.
   *
   * @event Hooks#afterOnCellMouseUp
   * @param {Event} event `mouseup` event object.
   * @param {CellCoords} coords Coordinates object containing the visual row and visual column indexes of the clicked cell.
   * @param {HTMLTableCellElement} TD Cell's TD (or TH) element.
   */
  'afterOnCellMouseUp',

  /**
   * Fired after clicking right mouse button on a cell or row/column header.
   *
   * For example clicking on the row header of cell (0, 0) results with `afterOnCellContextMenu` called
   * with coordinates `{row: 0, col: -1}`.
   *
   * @event Hooks#afterOnCellContextMenu
   * @since 4.1.0
   * @param {Event} event `contextmenu` event object.
   * @param {CellCoords} coords Coordinates object containing the visual row and visual column indexes of the clicked cell.
   * @param {HTMLTableCellElement} TD Cell's TD (or TH) element.
   */
  'afterOnCellContextMenu',

  /**
   * Fired after hovering a cell or row/column header with the mouse cursor. In case the row/column header was
   * hovered, the index is negative.
   *
   * For example, hovering over the row header of cell (0, 0) results with `afterOnCellMouseOver` called
   * with coords `{row: 0, col: -1}`.
   *
   * @event Hooks#afterOnCellMouseOver
   * @param {Event} event `mouseover` event object.
   * @param {CellCoords} coords Hovered cell's visual coordinate object.
   * @param {HTMLTableCellElement} TD Cell's TD (or TH) element.
   */
  'afterOnCellMouseOver',

  /**
   * Fired after leaving a cell or row/column header with the mouse cursor.
   *
   * @event Hooks#afterOnCellMouseOut
   * @param {Event} event `mouseout` event object.
   * @param {CellCoords} coords Leaved cell's visual coordinate object.
   * @param {HTMLTableCellElement} TD Cell's TD (or TH) element.
   */
  'afterOnCellMouseOut',

  /**
   * Fired after the mouse cursor moves outside the visible viewport while a mouse button is held down
   * (e.g. during a drag-to-scroll operation). The event fires once per mousemove tick for as long as
   * the cursor remains outside the viewport.
   *
   * @event Hooks#afterOnCellMouseOverOutside
   * @since 17.2.0
   * @param {Event} event `mousemove` event object.
   * @param {CellCoords} coords Visual coordinates of the nearest viewport-edge cell.
   * @param {HTMLTableCellElement} TD Cell's TD (or TH) element.
   */
  'afterOnCellMouseOverOutside',

  /**
   * Fired after one or more columns are removed.
   *
   * Columns are removed in runs of neighboring columns, and this hook fires once per run. This
   * is by design. Removing columns 1, 2, and 3 fires the hook once. Removing columns 0, 1,
   * and 3 (for example, by selecting columns with Ctrl/Cmd held) fires it twice: once for the
   * `0, 1` run, then once for `3`.
   *
   * Two columns count as neighbors by their **visual** index, so sorting or moving columns
   * changes how one selection is grouped into runs.
   *
   * `amount` is the number of columns the call asked to remove, which is not always the number
   * it removed. A request that runs past the last column is cut short, but `amount` is not:
   * `alter('remove_col', 4, 5)` on a six-column grid reports `amount` as `5` and removes two.
   * Read `physicalColumns.length` for the count that was really removed.
   *
   * Every call describes the data source as it stands at that moment, so the `index` and
   * `physicalColumns` of a later call already account for the columns that the earlier calls
   * removed.
   *
   * This hook fires on every non-canceled removal call, including a no-op that removed nothing
   * (for example `alter('remove_col')` on a grid with no columns, where `physicalColumns` is
   * empty). It is therefore **not** paired one-to-one with an undo-stack entry: a no-op removal
   * does not stack an undo action, so do not treat "`afterRemoveCol` fired" as proof that an undo
   * entry now exists.
   *
   * @event Hooks#afterRemoveCol
   * @param {number} index Visual index of starter column.
   * @param {number} amount The number of columns the call requested to remove, which may exceed the
   *                        number actually removed - read `physicalColumns.length` for the removed count.
   * @param {number[]} physicalColumns An array of physical columns removed from the data source.
   * @param {string} [source] String that identifies source of hook call
   *                          ([list of all available sources](@/guides/getting-started/events-and-hooks/events-and-hooks.md#definition-for-source-argument)).
   */
  'afterRemoveCol',

  /**
   * Fired after one or more rows are removed.
   *
   * Rows are removed in runs of neighboring rows, and this hook fires once per run. This is by
   * design. Removing rows 1, 2, and 3 fires the hook once, with `amount` set to `3`. Removing
   * rows 0, 1, and 3 (for example, by selecting rows with Ctrl/Cmd held) fires it twice: first
   * with `amount` set to `2`, then with `amount` set to `1`.
   *
   * Two rows count as neighbors by their **visual** index, so sorting, moving, or hiding rows
   * changes how one selection is grouped into runs. Two rows that sit next to each other on
   * screen with a hidden row between them are not neighbors, and they fire two calls.
   *
   * `amount` is the number of rows this call really removed, which is always
   * `physicalRows.length`. A [`beforeRemoveRow`](#beforeremoverow) handler that edits that
   * array changes both, which is how the [`NestedRows`](@/api/nestedRows.md) plugin adds the
   * descendants of a removed parent.
   *
   * `physicalRows` holds **physical** indexes, so on a sorted or reordered grid it is neither
   * ascending nor contiguous even for a single run. Every call also describes the data source
   * as it stands at that moment, so the `index` and `physicalRows` of a later call already
   * account for the rows that the earlier calls removed.
   *
   * This hook fires on every non-canceled removal call, including a no-op that removed nothing
   * (for example `alter('remove_row')` on a grid with no rows, where `physicalRows` is empty and
   * `amount` is `0`). It is therefore **not** paired one-to-one with an undo-stack entry: a no-op
   * removal does not stack an undo action, so do not treat "`afterRemoveRow` fired" as proof that
   * an undo entry now exists.
   *
   * @event Hooks#afterRemoveRow
   * @param {number} index Visual index of starter row.
   * @param {number} amount An amount of removed rows.
   * @param {number[]} physicalRows An array of physical rows removed from the data source.
   * @param {string} [source] String that identifies source of hook call
   *                          ([list of all available sources](@/guides/getting-started/events-and-hooks/events-and-hooks.md#definition-for-source-argument)).
   */
  'afterRemoveRow',

  /**
   * Fired before starting rendering the cell.
   *
   * @event Hooks#beforeRenderer
   * @param {HTMLTableCellElement} TD Currently rendered cell's TD element.
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @param {string|number} prop Column property name or a column index, if datasource is an array of arrays.
   * @param {*} value Value of the rendered cell.
   * @param {object} cellProperties Object containing the cell's properties.
   */
  'beforeRenderer',

  /**
   * Fired after finishing rendering the cell (after the renderer finishes).
   *
   * @event Hooks#afterRenderer
   * @param {HTMLTableCellElement} TD Currently rendered cell's TD element.
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @param {string|number} prop Column property name or a column index, if datasource is an array of arrays.
   * @param {*} value Value of the rendered cell.
   * @param {object} cellProperties Object containing the cell's properties.
   */
  'afterRenderer',

  /**
   * Fired after rows that had ids (see the [`rowId`](@/api/options.md#rowid) option) stopped existing: after a row
   * removal (an undo or a redo included), and after [`loadData()`](@/api/core.md#loaddata) or
   * [`updateData()`](@/api/core.md#updatedata) replaced the data with data that no longer holds those ids.
   *
   * Use it to cancel pending work, such as an asynchronous request, made for those rows. A row that is trimmed
   * or filtered out still exists, so it is not reported.
   *
   * The hook fires in a microtask once the call that removed the rows has finished, with every id that call
   * removed. So the rows a call takes away and puts back, like a [`NestedRows`](@/api/nestedRows.md) detach or
   * row move, are not reported.
   *
   * A grid backed by an external data source (the [`DataProvider`](@/api/dataProvider.md) plugin) loads every
   * page, sort, and filter with `loadData()`, and the rows it drops still exist on the server, so a data load
   * there reports nothing. A removal the server confirms (`afterRowsMutation` with `'remove'`) is reported with
   * the `'dataProvider'` source.
   *
   * The hook reads the ids only while it has listeners, so a grid that does not listen to it pays nothing.
   *
   * @since 19.0.0
   * @event Hooks#afterRowIdsRemoved
   * @param {Array} rowIds The ids of the rows that no longer exist.
   * @param {string} [source] String that identifies the source of the change
   *                          ([list of all available sources](@/guides/getting-started/events-and-hooks/events-and-hooks.md#definition-for-source-argument)).
   */
  'afterRowIdsRemoved',

  /**
   * Fired after a settings update changed how rows get their ids (the [`rowId`](@/api/options.md#rowid)
   * option, or `dataProvider.rowId`), while the rows had ids before it. Every id read before the update may now
   * name another row or none, so look the rows up again or cancel the pending work made for them.
   *
   * A function passed as `rowId` is compared by reference: pass the same function on every settings update, or
   * the hook fires each time.
   *
   * @since 19.0.0
   * @event Hooks#afterRowIdsReset
   */
  'afterRowIdsReset',

  /**
   * Fired after the cache of the row sequence has been updated.
   *
   * @since 16.2.0
   * @event Hooks#afterRowSequenceCacheUpdate
   * @param {object} indexesChangesState Object containing information about the changes to the row sequence.
   * @param {boolean} indexesChangesState.indexesSequenceChanged Indicates if the sequence of indexes has changed.
   * @param {boolean} indexesChangesState.trimmedIndexesChanged Indicates if the trimmed indexes have changed.
   * @param {boolean} indexesChangesState.hiddenIndexesChanged Indicates if the hidden indexes have changed.
   * @param {'init'|'remove'|'insert'|'move'|'update'} [indexesChangesState.indexesChangeSource] Indicates what caused a sequence change.
   */
  'afterRowSequenceCacheUpdate',

  /**
   * Fired after the order of rows has changed.
   * This hook is fired by changing row indexes of any type supported by the {@link IndexMapper}.
   *
   * @event Hooks#afterRowSequenceChange
   * @param {'init'|'remove'|'insert'|'move'|'update'} [source] A string that indicates what caused the change to the order of rows.
   */
  'afterRowSequenceChange',

  /**
   * Fired before the vertical viewport scroll. Triggered by the [`scrollViewportTo()`](@/api/core.md#scrollviewportto)
   * method or table internals.
   *
   * @since 14.0.0
   * @event Hooks#beforeViewportScrollVertically
   * @param {number} visualRow Visual row index.
   * @param {'auto' | 'top' | 'bottom'} [snapping='auto'] If `'top'`, viewport is scrolled to show
   * the cell on the top of the table. If `'bottom'`, viewport is scrolled to show the cell on
   * the bottom of the table. When `'auto'`, the viewport is scrolled only when the row is outside of
   * the viewport.
   * @returns {number | boolean} Returns modified row index (or the same as passed in the method argument) to which
   * the viewport will be scrolled. If the returned value is `false`, the scrolling will be canceled.
   */
  'beforeViewportScrollVertically',

  /**
   * Fired before the horizontal viewport scroll. Triggered by the [`scrollViewportTo()`](@/api/core.md#scrollviewportto)
   * method or table internals.
   *
   * @since 14.0.0
   * @event Hooks#beforeViewportScrollHorizontally
   * @param {number} visualColumn Visual column index.
   * @param {'auto' | 'start' | 'end'} [snapping='auto'] If `'start'`, viewport is scrolled to show
   * the cell on the left of the table. If `'end'`, viewport is scrolled to show the cell on the right of
   * the table. When `'auto'`, the viewport is scrolled only when the column is outside of the viewport.
   * @returns {number | boolean} Returns modified column index (or the same as passed in the method argument) to which
   * the viewport will be scrolled. If the returned value is `false`, the scrolling will be canceled.
   */
  'beforeViewportScrollHorizontally',

  /**
   * Fired before the vertical or horizontal viewport scroll. Triggered by the [`scrollViewportTo()`](@/api/core.md#scrollviewportto)
   * method or table internals.
   *
   * @since 14.0.0
   * @event Hooks#beforeViewportScroll
   */
  'beforeViewportScroll',

  /**
   * Fired after the horizontal scroll event.
   *
   * @event Hooks#afterScrollHorizontally
   */
  'afterScrollHorizontally',

  /**
   * Fired after the vertical scroll event.
   *
   * @event Hooks#afterScrollVertically
   */
  'afterScrollVertically',

  /**
   * Fired after the vertical or horizontal scroll event.
   *
   * @since 14.0.0
   * @event Hooks#afterScroll
   */
  'afterScroll',

  /**
   * Fired after one or more cells are selected (e.g. during mouse move).
   *
   * @event Hooks#afterSelection
   * @param {number} row Selection start visual row index.
   * @param {number} column Selection start visual column index.
   * @param {number} row2 Selection end visual row index.
   * @param {number} column2 Selection end visual column index.
   * @param {object} preventScrolling A reference to the observable object with the `value` property.
   *                                  Property `preventScrolling.value` expects a boolean value that
   *                                  Handsontable uses to control scroll behavior after selection.
   * @param {number} selectionLayerLevel The number which indicates what selection layer is currently modified.
   * @example
   * ::: only-for javascript
   * ```js
   * new Handsontable(element, {
   *   afterSelection: (row, column, row2, column2, preventScrolling, selectionLayerLevel) => {
   *     // If set to `false` (default): when cell selection is outside the viewport,
   *     // Handsontable scrolls the viewport to cell selection's end corner.
   *     // If set to `true`: when cell selection is outside the viewport,
   *     // Handsontable doesn't scroll to cell selection's end corner.
   *     preventScrolling.value = true;
   *   }
   * })
   * ```
   * :::
   *
   * ::: only-for react
   * ```jsx
   * <HotTable
   *   afterSelection={(row, column, row2, column2, preventScrolling, selectionLayerLevel) => {
   *     // If set to `false` (default): when cell selection is outside the viewport,
   *     // Handsontable scrolls the viewport to cell selection's end corner.
   *     // If set to `true`: when cell selection is outside the viewport,
   *     // Handsontable doesn't scroll to cell selection's end corner.
   *     preventScrolling.value = true;
   *   }}
   * />
   * ```
   * :::
   *
   * ::: only-for angular
   * ```ts
   * settings = {
   *   afterSelection: (
   *     row,
   *     column,
   *     row2,
   *     column2,
   *     preventScrolling,
   *     selectionLayerLevel
   *   ) => {
   *     // If set to `false` (default): when cell selection is outside the viewport,
   *     // Handsontable scrolls the viewport to cell selection's end corner.
   *     // If set to `true`: when cell selection is outside the viewport,
   *     // Handsontable doesn't scroll to cell selection's end corner.
   *     preventScrolling.value = true;
   *   },
   * };
   * ```
   *
   * ```html
   * <hot-table [settings]="settings"></hot-table>
   * ```
   * :::
   */
  'afterSelection',

  /**
   * Fired after one or more cells are selected.
   *
   * The `prop` and `prop2` arguments represent the source object property name instead of the column number.
   *
   * @event Hooks#afterSelectionByProp
   * @param {number} row Selection start visual row index.
   * @param {string} prop Selection start data source object property name.
   * @param {number} row2 Selection end visual row index.
   * @param {string} prop2 Selection end data source object property name.
   * @param {object} preventScrolling A reference to the observable object with the `value` property.
   *                                  Property `preventScrolling.value` expects a boolean value that
   *                                  Handsontable uses to control scroll behavior after selection.
   * @param {number} selectionLayerLevel The number which indicates what selection layer is currently modified.
   * @example
   * ::: only-for javascript
   * ```js
   * new Handsontable(element, {
   *   afterSelectionByProp: (row, column, row2, column2, preventScrolling, selectionLayerLevel) => {
   *     // setting if prevent scrolling after selection
   *     preventScrolling.value = true;
   *   }
   * })
   * ```
   * :::
   *
   * ::: only-for react
   * ```jsx
   * <HotTable
   *   afterSelectionByProp={(row, column, row2, column2, preventScrolling, selectionLayerLevel) => {
   *     // setting if prevent scrolling after selection
   *     preventScrolling.value = true;
   *   }}
   * />
   * ```
   * :::
   *
   * ::: only-for angular
   * ```ts
   * settings = {
   *   afterSelectionByProp: (
   *     row,
   *     column,
   *     row2,
   *     column2,
   *     preventScrolling,
   *     selectionLayerLevel
   *   ) => {
   *     // Setting if prevent scrolling after selection
   *     preventScrolling.value = true;
   *   },
   * };
   * ```
   *
   * ```html
   * <hot-table [settings]="settings"></hot-table>
   * ```
   * :::
   */
  'afterSelectionByProp',

  /**
   * Fired after one or more cells are selected (e.g. on mouse up).
   *
   * @event Hooks#afterSelectionEnd
   * @param {number} row Selection start visual row index.
   * @param {number} column Selection start visual column index.
   * @param {number} row2 Selection end visual row index.
   * @param {number} column2 Selection end visual column index.
   * @param {number} selectionLayerLevel The number which indicates what selection layer is currently modified.
   */
  'afterSelectionEnd',

  /**
   * Fired after one or more cells are selected (e.g. on mouse up).
   *
   * The `prop` and `prop2` arguments represent the source object property name instead of the column number.
   *
   * @event Hooks#afterSelectionEndByProp
   * @param {number} row Selection start visual row index.
   * @param {string} prop Selection start data source object property index.
   * @param {number} row2 Selection end visual row index.
   * @param {string} prop2 Selection end data source object property index.
   * @param {number} selectionLayerLevel The number which indicates what selection layer is currently modified.
   */
  'afterSelectionEndByProp',

  /**
   * Fired after the focus position within a selected range is changed.
   *
   * With merged cells, `row` and `column` name the cell the focus lands on: Enter and Tab stop once on
   * a merged cell and skip the cells it covers.
   *
   * @since 14.3.0
   * @event Hooks#afterSelectionFocusSet
   * @param {number} row The focus visual row index position.
   * @param {number} column The focus visual column index position.
   * @param {object} preventScrolling A reference to the observable object with the `value` property.
   *                                  Property `preventScrolling.value` expects a boolean value that
   *                                  Handsontable uses to control scroll behavior after selection.
   * @example
   * ::: only-for javascript
   * ```js
   * new Handsontable(element, {
   *   afterSelectionFocusSet: (row, column, preventScrolling) => {
   *     // If set to `false` (default): when focused cell selection is outside the viewport,
   *     // Handsontable scrolls the viewport to that cell.
   *     // If set to `true`: when focused cell selection is outside the viewport,
   *     // Handsontable doesn't scroll the viewport.
   *     preventScrolling.value = true;
   *   }
   * })
   * ```
   * :::
   *
   * ::: only-for react
   * ```jsx
   * <HotTable
   *   afterSelectionFocusSet={(row, column, preventScrolling) => {
   *     // If set to `false` (default): when focused cell selection is outside the viewport,
   *     // Handsontable scrolls the viewport to that cell.
   *     // If set to `true`: when focused cell selection is outside the viewport,
   *     // Handsontable doesn't scroll the viewport.
   *     preventScrolling.value = true;
   *   }}
   * />
   * ```
   * :::
   *
   * ::: only-for angular
   * ```ts
   * settings = {
   *   afterSelectionFocusSet: (row, column, preventScrolling) => {
   *     // If set to `false` (default): when focused cell selection is outside the viewport,
   *     // Handsontable scrolls the viewport to that cell.
   *     // If set to `true`: when focused cell selection is outside the viewport,
   *     // Handsontable doesn't scroll the viewport.
   *     preventScrolling.value = true;
   *   },
   * };
   * ```
   *
   * ```html
   * <hot-table [settings]="settings"></hot-table>
   * ```
   * :::
   */
  'afterSelectionFocusSet',

  /**
   * Fired before one or more columns are selected (e.g. during mouse header click or {@link Core#selectColumns} API call).
   *
   * @since 14.0.0
   * @event Hooks#beforeSelectColumns
   * @param {CellCoords} from Selection start coords object.
   * @param {CellCoords} to Selection end coords object.
   * @param {CellCoords} highlight Selection cell focus coords object.
   * @example
   * ::: only-for javascript
   * ```js
   * new Handsontable(element, {
   *   beforeSelectColumns: (from, to, highlight) => {
   *     // Extend the column selection by one column left and one column right.
   *     from.col = Math.max(from.col - 1, 0);
   *     to.col = Math.min(to.col + 1, this.countCols() - 1);
   *   }
   * })
   * ```
   * :::
   *
   * ::: only-for react
   * ```jsx
   * <HotTable
   *   beforeSelectColumns={(from, to, highlight) => {
   *     // Extend the column selection by one column left and one column right.
   *     from.col = Math.max(from.col - 1, 0);
   *     to.col = Math.min(to.col + 1, this.countCols() - 1);
   *   }}
   * />
   * ```
   * :::
   *
   * ::: only-for angular
   * ```ts
   * settings = {
   *   beforeSelectColumns: (from, to, highlight) => {
   *     // Extend the column selection by one column left and one column right.
   *     from.col = Math.max(from.col - 1, 0);
   *     to.col = Math.min(to.col + 1, this.countCols() - 1);
   *   },
   * };
   * ```
   *
   * ```html
   * <hot-table [settings]="settings"></hot-table>
   * ```
   * :::
   */
  'beforeSelectColumns',

  /**
   * Fired after one or more columns are selected (e.g. during mouse header click or {@link Core#selectColumns} API call).
   *
   * @since 14.0.0
   * @event Hooks#afterSelectColumns
   * @param {CellCoords} from Selection start coords object.
   * @param {CellCoords} to Selection end coords object.
   * @param {CellCoords} highlight Selection cell focus coords object.
   */
  'afterSelectColumns',

  /**
   * Fired before one or more rows are selected (e.g. during mouse header click or {@link Core#selectRows} API call).
   *
   * @since 14.0.0
   * @event Hooks#beforeSelectRows
   * @param {CellCoords} from Selection start coords object.
   * @param {CellCoords} to Selection end coords object.
   * @param {CellCoords} highlight Selection cell focus coords object.
   * @example
   * ::: only-for javascript
   * ```js
   * new Handsontable(element, {
   *   beforeSelectRows: (from, to, highlight) => {
   *     // Extend the row selection by one row up and one row bottom more.
   *     from.row = Math.max(from.row - 1, 0);
   *     to.row = Math.min(to.row + 1, this.countRows() - 1);
   *   }
   * })
   * ```
   * :::
   *
   * ::: only-for react
   * ```jsx
   * <HotTable
   *   beforeSelectRows={(from, to, highlight) => {
   *     // Extend the row selection by one row up and one row bottom more.
   *     from.row = Math.max(from.row - 1, 0);
   *     to.row = Math.min(to.row + 1, this.countRows() - 1);
   *   }}
   * />
   * ```
   * :::
   *
   * ::: only-for angular
   * ```ts
   * settings = {
   *   beforeSelectRows: (from, to, highlight) => {
   *     // Extend the row selection by one row up and one row down.
   *     from.row = Math.max(from.row - 1, 0);
   *     to.row = Math.min(to.row + 1, this.countRows() - 1);
   *   },
   * };
   * ```
   *
   * ```html
   * <hot-table [settings]="settings"></hot-table>
   * ```
   * :::
   */
  'beforeSelectRows',

  /**
   * Fired after one or more rows are selected (e.g. during mouse header click or {@link Core#selectRows} API call).
   *
   * @since 14.0.0
   * @event Hooks#afterSelectRows
   * @param {CellCoords} from Selection start coords object.
   * @param {CellCoords} to Selection end coords object.
   * @param {CellCoords} highlight Selection cell focus coords object.
   */
  'afterSelectRows',

  /**
   * Fired before all cells are selected (e.g. during mouse corner click or {@link Core#selectAll} API call).
   *
   * @since 16.1.0
   * @event Hooks#beforeSelectAll
   * @param {CellCoords} from Selection start coords object.
   * @param {CellCoords} to Selection end coords object.
   * @param {CellCoords} [highlight] Selection cell focus coords object.
   * @example
   * ::: only-for javascript
   * ```js
   * new Handsontable(element, {
   *   beforeSelectAll: (from, to, highlight) => {
   *     // moves the focus to a new position
   *     if (highlight) {
   *       highlight.row = 3;
   *       highlight.col = 3;
   *     }
   *   }
   * })
   * ```
   * :::
   *
   * ::: only-for react
   * ```jsx
   * <HotTable
   *   beforeSelectAll={(from, to, highlight) => {
   *     // moves the focus to a new position
   *     if (highlight) {
   *       highlight.row = 3;
   *       highlight.col = 3;
   *     }
   *   }}
   * />
   * ```
   * :::
   *
   * ::: only-for angular
   *```ts
   * settings = {
   *   beforeSelectAll: (from, to, highlight) => {
   *     // moves the focus to a new position
   *     if (highlight) {
   *       highlight.row = 3;
   *       highlight.col = 3;
   *     }
   *   },
   * };
   * ```
   * :::
   */
  'beforeSelectAll',

  /**
   * Fired after all cells are selected (e.g. during mouse corner click or {@link Core#selectAll} API call).
   *
   * @since 16.1.0
   * @event Hooks#afterSelectAll
   * @param {CellCoords} from Selection start coords object.
   * @param {CellCoords} to Selection end coords object.
   * @param {CellCoords} [highlight] Selection cell focus coords object.
   */
  'afterSelectAll',

  /**
   * Fired after cell meta is changed.
   *
   * @event Hooks#afterSetCellMeta
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @param {string} key The updated meta key.
   * @param {*} value The updated meta value.
   */
  'afterSetCellMeta',

  /**
   * Fired after cell meta is removed.
   *
   * @event Hooks#afterRemoveCellMeta
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @param {string} key The removed meta key.
   * @param {*} value Value which was under removed key of cell meta.
   */
  'afterRemoveCellMeta',

  /**
   * Fired after [`setDataAtCell`](@/api/core.md#setdataatcell) is called and changes are processed,
   * before they are validated and applied to the data source.
   * Use [`afterChange`](@/api/hooks.md#afterchange) if you need to react after the data has been written.
   *
   * This hook fires for every `setDataAtCell()` call – not only when you call it directly, but also
   * for regular cell edits, paste, cut, Delete/Backspace, the fill handle, Ctrl+Enter, a checkbox
   * click, and undo/redo, since those are applied internally via `setDataAtCell()` too. It also fires
   * when a `beforeChange` handler cancels the change, with an empty `changes` array. Changes made
   * through `setDataAtRowProp()` fire [`afterSetDataAtRowProp`](@/api/hooks.md#aftersetdataatrowprop)
   * instead – never both for the same change.
   *
   * @event Hooks#afterSetDataAtCell
   * @param {Array} changes An array of changes in format `[[row, prop, oldValue, value], ...]`.
   * @param {string} [source] String that identifies source of hook call
   *                          ([list of all available sources](@/guides/getting-started/events-and-hooks/events-and-hooks.md#definition-for-source-argument)).
   */
  'afterSetDataAtCell',

  /**
   * Fired after [`setDataAtRowProp`](@/api/core.md#setdataatrowprop) is called and changes are processed,
   * before they are validated and applied to the data source.
   * Use [`afterChange`](@/api/hooks.md#afterchange) if you need to react after the data has been written.
   *
   * This hook fires for every `setDataAtRowProp()` call, yours or a plugin's – for example, the
   * DataProvider plugin calls it internally (with `source` set to `'DataProvider.revert'`) to roll
   * back an optimistic edit after a failed server update. Changes made through `setDataAtCell()` –
   * including regular cell edits, paste, cut, Delete/Backspace, the fill handle, Ctrl+Enter, a
   * checkbox click, and undo/redo, which apply internally via `setDataAtCell()` – fire
   * [`afterSetDataAtCell`](@/api/hooks.md#aftersetdataatcell) instead – never both for the same change.
   *
   * @event Hooks#afterSetDataAtRowProp
   * @param {Array} changes An array of changes in format `[[row, prop, oldValue, value], ...]`.
   * @param {string} [source] String that identifies source of hook call
   *                          ([list of all available sources](@/guides/getting-started/events-and-hooks/events-and-hooks.md#definition-for-source-argument)).
   */
  'afterSetDataAtRowProp',

  /**
   * Fired after cell source data was changed.
   *
   * @event Hooks#afterSetSourceDataAtCell
   * @since 8.0.0
   * @param {Array} changes An array of changes in format `[[row, column, oldValue, value], ...]`.
   * @param {string} [source] String that identifies source of hook call.
   */
  'afterSetSourceDataAtCell',

  /**
   * Fired after a theme is enabled, changed, or disabled.
   *
   * @since 15.0.0
   * @event Hooks#afterSetTheme
   * @param {string|boolean|undefined} themeName The theme name.
   * @param {boolean} firstRun `true` if it's the initial setting of the theme, `false` otherwise.
   */
  'afterSetTheme',

  /**
   * Fired after calling the [`updateSettings`](@/api/core.md#updatesettings) method.
   *
   * A legacy [`fixedColumnsLeft`](@/api/options.md#fixedcolumnsleft) passed to `updateSettings()` stays
   * `fixedColumnsLeft` in `newSettings`, though the grid applies it as
   * [`fixedColumnsStart`](@/api/options.md#fixedcolumnsstart).
   *
   * @event Hooks#afterUpdateSettings
   * @param {object} newSettings New settings object.
   */
  'afterUpdateSettings',

  /**
   * @description
   * A plugin hook executed after validator function, only if validator function is defined.
   * Validation result is the first parameter. This can be used to determinate if validation passed successfully or not.
   *
   * __Returning false from the callback will mark the cell as invalid__.
   *
   * @event Hooks#afterValidate
   * @param {boolean} isValid `true` if valid, `false` if not.
   * @param {*} value The value in question.
   * @param {number|null} row Visual row index. For a change, the row the edited record has when the validator
   *                          answers, not the row the change was made at: a sort, a move, a filter, or a row
   *                          insert or removal can land while the validator runs. `null` when a filter or a trim
   *                          took the record out of the visual rows, or a removal took it, in the meantime.
   * @param {string|number} prop Property name or column index. For array-based data, this is the physical column
   *                            index. When `columns[i].data` is a function, this is the visual column index.
   * @param {string} [source] String that identifies source of hook call
   *                          ([list of all available sources](@/guides/getting-started/events-and-hooks/events-and-hooks.md#definition-for-source-argument)).
   * @returns {undefined | boolean} If `false` the cell will be marked as invalid, `true` otherwise.
   */
  'afterValidate',

  /**
   * Fired before successful change of language (when proper language code was set).
   *
   * @event Hooks#beforeLanguageChange
   * @since 0.35.0
   * @param {string} languageCode New language code.
   */
  'beforeLanguageChange',

  /**
   * Fired after successful change of language (when proper language code was set).
   *
   * @event Hooks#afterLanguageChange
   * @since 0.35.0
   * @param {string} languageCode New language code.
   */
  'afterLanguageChange',

  /**
   * Fired by {@link Autofill} plugin before populating the data in the autofill feature. This hook is fired when
   * {@link Options#fillHandle} option is enabled.
   *
   * Several callbacks can return a result for this hook, and the last callback that returns a value decides
   * the outcome. Global hooks (added with `Handsontable.hooks.add()`) run first, then the hooks of the
   * instance (the `beforeAutofill` option and `addHook()`). Within each group, callbacks run in ascending
   * `orderIndex` order, and callbacks with the same `orderIndex` run in the order they were registered. Each
   * callback receives the previous result as its first argument. A callback that returns a value replaces
   * the earlier results. A callback that returns `undefined` keeps them. Returning `false` doesn't stop the
   * callbacks that run later, so a later callback can still return data and the autofill goes ahead.
   *
   * When the {@link Formulas} plugin is enabled, it registers its own `beforeAutofill` callback with the
   * default `orderIndex` of 0. That callback ignores the results of earlier callbacks. It returns `false` when
   * the engine can't set the target cells, or the filled data with the formulas adjusted. Your callback
   * overrides the plugin's only if it runs after it. The `beforeAutofill` option set at initialization and a
   * callback added with `addHook()` after the plugin is enabled run after it. A global hook, a callback added
   * with `addHook()` before the plugin is enabled, and the `beforeAutofill` option when you enable the plugin
   * later with `updateSettings()` run before it and are overridden. Disabling and re-enabling the plugin
   * registers its callback again, after your callbacks that have an `orderIndex` of 0. To always override the
   * plugin, add your callback with `addHook('beforeAutofill', callback, 1)`: an `orderIndex` greater than 0
   * runs after the plugin's callback, whenever you add it.
   *
   * @event Hooks#beforeAutofill
   * @param {Array[]|boolean} selectionData Data the autofill operation will start from. A callback that
   *                                        runs after another callback that returned a value receives that
   *                                        value instead (for example, `false`).
   * @param {CellRange} sourceRange The range values will be filled from.
   * @param {CellRange} targetRange The range new values will be filled into.
   * @param {string} direction Declares the direction of the autofill. Possible values: `up`, `down`, `left`, `right`.
   *
   * @returns {boolean|Array[]} If the final result is false, the operation is canceled. If the final result is
   *                              an array of arrays, the returned data
   *                              will be passed into [`populateFromArray`](@/api/core.md#populatefromarray) instead of the default autofill
   *                              algorithm's result.
   */
  'beforeAutofill',

  /**
   * Fired by {@link Autofill} plugin after populating the data in the autofill feature. This hook is fired when
   * {@link Options#fillHandle} option is enabled.
   *
   * @event Hooks#afterAutofill
   * @since 8.0.0
   * @param {Array[]} fillData The data that was used to fill the `targetRange`. If `beforeAutofill` was used
   *                            and returned `[[]]`, this will be the same object that was returned from `beforeAutofill`.
   * @param {CellRange} sourceRange The range values will be filled from.
   * @param {CellRange} targetRange The range new values will be filled into.
   * @param {string} direction Declares the direction of the autofill. Possible values: `up`, `down`, `left`, `right`.
   */
  'afterAutofill',

  /**
   * Fired by the {@link AsyncValues} plugin after it starts an asynchronous computation of a cell's
   * value. The cell is in the pending state.
   *
   * @event Hooks#afterAsyncValueStart
   * @since 19.0.0
   * @param {number} physicalRow Physical row index of the cell.
   * @param {string|number} prop The property of the cell's column.
   * @param {*} rowId The id of the cell's row (see the [`rowId`](@/api/options.md#rowid) option), or `null`.
   */
  'afterAsyncValueStart',

  /**
   * Fired by the {@link AsyncValues} plugin before it starts an asynchronous computation of a cell's
   * value. Return `false` to skip the request: the cell does not become pending, its source is not
   * called, and the request's promise resolves as canceled with the `'vetoed'` reason. No
   * `afterAsyncValueCancel` hook fires for a skipped request, because nothing was pending.
   *
   * The callbacks run one after another, and each one receives the previous callback's result as its first
   * argument instead of the row index when that result is not `undefined`. So a callback that only allows a
   * request returns `undefined`, never `true`, and a callback that checks the decision of an earlier one
   * compares its first argument with `false`. A callback that throws skips its cell's request, and the error
   * is thrown again once the call has started its other cells.
   *
   * @event Hooks#beforeAsyncValueStart
   * @since 19.0.0
   * @param {number} physicalRow Physical row index of the cell.
   * @param {string|number} prop The property of the cell's column.
   * @param {*} rowId The id of the cell's row (see the [`rowId`](@/api/options.md#rowid) option), or `null`.
   * @returns {boolean|undefined} Return `false` to skip the request.
   */
  'beforeAsyncValueStart',

  /**
   * Fired by the {@link AsyncValues} plugin before it passes a resolved value to the grid. Return a value
   * to write it instead, or `false` to discard the value: the cell keeps its previous value, and the
   * request ends as canceled with the `'vetoed'` reason. Because `false` discards, a listener cannot
   * replace a value with a literal `false`; a resolved `false` that no listener changes is written.
   *
   * The callbacks run one after another, and each one receives the previous callback's result as its first
   * argument when that result is not `undefined`. So a callback that keeps the value returns `undefined`, and
   * a callback that checks for an earlier discard compares its first argument with `false`. Every callback of
   * a flush runs before any value is written. A callback that throws fails its own cell with the error it
   * threw. The other cells are written, and then the error is reported as an uncaught error.
   *
   * @event Hooks#beforeAsyncValueResolve
   * @since 19.0.0
   * @param {*} value The resolved value.
   * @param {number} physicalRow Physical row index of the cell.
   * @param {string|number} prop The property of the cell's column.
   * @param {*} rowId The id of the cell's row (see the [`rowId`](@/api/options.md#rowid) option), or `null`.
   * @returns {*} The value to write, `false` to discard it, or `undefined` to keep it.
   */
  'beforeAsyncValueResolve',

  /**
   * Fired by the {@link AsyncValues} plugin after it passes a resolved value to the grid. A `beforeChange`
   * listener or the cell's validator can still change or reject the value, and an asynchronous validator
   * delays the write.
   *
   * @event Hooks#afterAsyncValueResolve
   * @since 19.0.0
   * @param {number} physicalRow Physical row index of the cell.
   * @param {string|number} prop The property of the cell's column.
   * @param {*} value The resolved value.
   * @param {*} rowId The id of the cell's row (see the [`rowId`](@/api/options.md#rowid) option), or `null`.
   */
  'afterAsyncValueResolve',

  /**
   * Fired by the {@link AsyncValues} plugin after a cell's request rejects. The cell keeps its
   * previous value and is in the error state.
   *
   * @event Hooks#afterAsyncValueReject
   * @since 19.0.0
   * @param {number} physicalRow Physical row index of the cell.
   * @param {string|number} prop The property of the cell's column.
   * @param {*} error The rejection reason.
   * @param {string} message The error message shown on the cell.
   * @param {*} rowId The id of the cell's row (see the [`rowId`](@/api/options.md#rowid) option), or `null`.
   */
  'afterAsyncValueReject',

  /**
   * Fired by the {@link AsyncValues} plugin after it cancels a cell's pending request. A late result
   * of the request is ignored.
   *
   * @event Hooks#afterAsyncValueCancel
   * @since 19.0.0
   * @param {number} physicalRow Physical row index of the cell, at the time of the cancellation. For a
   * removal of several non-contiguous groups of rows, it is the index just before that row's own group is removed.
   * @param {string|number} prop The property of the cell's column.
   * @param {string} reason Why the request was canceled: `'edit'`, `'dependency'`, `'restart'`,
   * `'rowRemoved'`, `'columnsChanged'`, `'dataReplaced'`, `'manual'`, `'disabled'`, or `'vetoed'`.
   * @param {*} rowId The id of the cell's row (see the [`rowId`](@/api/options.md#rowid) option), or `null`.
   * For a row that was removed or replaced, it is the id the row held before.
   */
  'afterAsyncValueCancel',

  /**
   * Fired by the {@link AsyncValues} plugin when the last pending request settles (resolves, rejects, or is
   * canceled), so no cell is pending any more.
   *
   * @event Hooks#afterAsyncValuesIdle
   * @since 19.0.0
   */
  'afterAsyncValuesIdle',

  /**
   * Fired by the {@link PendingChanges} plugin when the first edit of a session becomes pending. It fires
   * once per session: again only after a commit or a discard ends the session.
   *
   * @event Hooks#afterStartChanges
   * @since 20.0.0
   */
  'afterStartChanges',

  /**
   * Fired by the {@link PendingChanges} plugin before it writes the pending changes to the data source.
   * Return `false` to cancel the commit: the changes stay pending.
   *
   * Use the hook to decide, not to change what is pending. A `commit()` or a `discard()` called from a listener
   * does nothing, logs a warning and returns `false`. When a listener changes the pending changes another way
   * (a write, `discardCells()`, `restoreRows()`), the commit is checked again and carries what is pending
   * after the listeners: it returns `false` when nothing is left, when a change waits for its validator, or
   * when a pending cell is invalid, and `afterCommitChanges` then gets the changes as they are after the
   * listeners.
   *
   * @event Hooks#beforeCommitChanges
   * @since 20.0.0
   * @param {object} changes The pending changes, as {@link PendingChanges#getChanges} returns them.
   * @returns {boolean|undefined} Return `false` to cancel the commit.
   * @example
   * ```js
   * new Handsontable(element, {
   *   pendingChanges: true,
   *   // refuse a commit that changes more than 100 cells
   *   beforeCommitChanges: (changes) => changes.cells.length <= 100,
   * });
   * ```
   */
  'beforeCommitChanges',

  /**
   * Fired by the {@link PendingChanges} plugin after it wrote the pending changes to the data source and
   * fired `afterChange` with them.
   *
   * @event Hooks#afterCommitChanges
   * @since 20.0.0
   * @param {object} changes The changes that were committed, as {@link PendingChanges#getChanges} returned them.
   */
  'afterCommitChanges',

  /**
   * Fired by the {@link PendingChanges} plugin before it throws the pending changes away. Return `false`
   * to cancel the discard: the changes stay pending.
   *
   * @event Hooks#beforeDiscardChanges
   * @since 20.0.0
   * @param {object} changes The pending changes, as {@link PendingChanges#getChanges} returns them.
   * @returns {boolean|undefined} Return `false` to cancel the discard.
   * @example
   * ```js
   * new Handsontable(element, {
   *   pendingChanges: true,
   *   // ask before throwing the changes away
   *   beforeDiscardChanges: () => window.confirm('Discard your changes?'),
   * });
   * ```
   */
  'beforeDiscardChanges',

  /**
   * Fired by the {@link PendingChanges} plugin after it threw the pending changes away.
   *
   * @event Hooks#afterDiscardChanges
   * @since 20.0.0
   * @param {object} changes The changes that were discarded, as {@link PendingChanges#getChanges} returned them.
   */
  'afterDiscardChanges',

  /**
   * Fired by the {@link PendingChanges} plugin once per operation that changed what is pending: an edit, a
   * value typed back to its committed value, an undo or a redo, an inserted row or column, a row or column
   * marked for removal or restored, a `'pendingChanges.bypass'` write to a pending cell, a commit, a discard,
   * and a session that ends on a data load, a data replacement or when the plugin is turned off. With the
   * SheetsBar plugin a sheet switch that shows another session fires it too. A paste of many cells, or the
   * edits of one `batch()`, fire it once, after the values that wait for a validator have landed. It never
   * fires while the pending changes stay as they were.
   *
   * It fires synchronously, after the operation was recorded for undo, so an edit or a `commit()` made in the
   * listener is an undo step of its own, after the operation's.
   *
   * It carries counts, not the changes: building the change set copies every pending cell and reads its
   * validity, so it grows with the session. Call {@link PendingChanges#getChanges} for the changes themselves. A change of the validity of a
   * pending value alone does not fire it.
   *
   * @event Hooks#afterUpdateChanges
   * @since 20.0.0
   * @param {object} summary The counts of what is pending now.
   * @param {boolean} summary.hasChanges What {@link PendingChanges#hasChanges} answers.
   * @param {number} summary.total The changes a commit would save: `cells` plus the inserted and removed rows
   * and columns.
   * @param {number} summary.cells The length of `getChanges().cells`.
   * @param {number} summary.insertedCells The length of `getChanges().insertedCells`.
   * @param {number} summary.insertedRows The length of `getChanges().insertedRows`.
   * @param {number} summary.removedRows The length of `getChanges().removedRows`.
   * @param {number} summary.insertedColumns The length of `getChanges().insertedColumns`.
   * @param {number} summary.removedColumns The length of `getChanges().removedColumns`.
   * @example
   * ```js
   * new Handsontable(element, {
   *   pendingChanges: true,
   *   afterUpdateChanges({ hasChanges, total }) {
   *     saveButton.disabled = !hasChanges;
   *     status.textContent = `${total} unsaved changes`;
   *   },
   * });
   * ```
   */
  'afterUpdateChanges',

  /**
   * Fired before aligning the cell contents.
   *
   * @event Hooks#beforeCellAlignment
   * @param {object} stateBefore An object where each key is a visual row index and each value is an array
   *                             indexed by visual column. Each entry holds the alignment class names set in the
   *                             cell's `className` (`htLeft`, `htCenter`, `htRight`, `htJustify`, `htTop`,
   *                             `htMiddle`, `htBottom`), separated by a space. Other class names are left out,
   *                             and so are the class names a renderer adds, such as the `htRight` of a numeric
   *                             cell. The entry is `undefined` when the `className` holds no alignment class name.
   * @param {CellRange[]} range An array of `CellRange` coordinates where the alignment will be applied.
   * @param {string} type Type of the alignment - either `horizontal` or `vertical`.
   * @param {string} alignmentClass String defining the alignment class added to the cell.
   * Possible values: `htLeft` , `htCenter`, `htRight`, `htJustify`, `htTop`, `htMiddle`, `htBottom`.
   */
  'beforeCellAlignment',

  /**
   * Fired before toggling the read-only state of the selected cells, from the context menu or column
   * menu "Read only" item.
   *
   * @event Hooks#beforeReadOnlyToggle
   * @since 19.0.0
   * @param {object} stateBefore An object where each key is a visual row index and each value is an array
   *                             of booleans (the previous `readOnly` state) indexed by visual column.
   * @param {CellRange[]} ranges An array of `CellRange` coordinates where the read-only state will be applied.
   * @param {boolean} readOnly The new read-only state being applied to every affected cell.
   */
  'beforeReadOnlyToggle',

  /**
   * Fired before one or more cells are changed.
   *
   * Use this hook to silently alter the user's changes before Handsontable re-renders.
   *
   * To ignore the user's changes, use a nullified array or return `false`.
   *
   * This hook doesn't run when the entire data source is replaced through
   * [`loadData()`](@/api/core.md#loaddata), [`updateData()`](@/api/core.md#updatedata), or
   * [`updateSettings()`](@/api/core.md#updatesettings) with the `data` option. To intercept these
   * replacements, use [`beforeLoadData`](@/api/hooks.md#beforeloaddata) or
   * [`beforeUpdateData`](@/api/hooks.md#beforeupdatedata).
   *
   * @event Hooks#beforeChange
   * @param {Array[]} changes 2D array containing information about each of the edited cells `[[row, prop, oldVal, newVal], ...]`.
   *                          `row` is a visual row index. `prop` is a property name, a column index, or – when
   *                          [`columns[].data`](@/api/options.md#columns) is a function – the column accessor function.
   *                          To resolve a visual column index from `prop`, call [`propToCol()`](@/api/core.md#proptocol).
   *                          Unlike [`beforeValidate`](@/api/hooks.md#beforevalidate) and
   *                          [`afterValidate`](@/api/hooks.md#aftervalidate), this hook passes the accessor function
   *                          as `prop` so the grid can write data back. Read more:
   *                          [Binding to data: Identify changed columns in hooks](@/guides/getting-started/binding-to-data/binding-to-data.md#identify-changed-columns-in-hooks).
   * @param {string} [source] String that identifies source of hook call
   *                          ([list of all available sources](@/guides/getting-started/events-and-hooks/events-and-hooks.md#definition-for-source-argument)).
   * @returns {undefined | boolean} If `false` all changes were canceled, `true` otherwise.
   * @example
   * ::: only-for javascript
   * ```js
   * // to alter a single change, overwrite the value with `changes[i][3]`
   * new Handsontable(element, {
   *   beforeChange: (changes, source) => {
   *     // [[row, prop, oldVal, newVal], ...]
   *     changes[0][3] = 10;
   *   }
   * });
   *
   * // to ignore a single change, set `changes[i]` to `null`
   * // or remove `changes[i]` from the array, by using `changes.splice(i, 1)`
   * new Handsontable(element, {
   *   beforeChange: (changes, source) => {
   *     // [[row, prop, oldVal, newVal], ...]
   *     changes[0] = null;
   *   }
   * });
   *
   * // to ignore all changes, return `false`
   * // or set the array's length to 0, by using `changes.length = 0`
   * new Handsontable(element, {
   *   beforeChange: (changes, source) => {
   *     // [[row, prop, oldVal, newVal], ...]
   *     return false;
   *   }
   * });
   * ```
   * :::
   *
   * ::: only-for react
   * ```jsx
   * // to alter a single change, overwrite the desired value with `changes[i][3]`
   * <HotTable
   *   beforeChange={(changes, source) => {
   *     // [[row, prop, oldVal, newVal], ...]
   *     changes[0][3] = 10;
   *   }}
   * />
   *
   * // to ignore a single change, set `changes[i]` to `null`
   * // or remove `changes[i]` from the array, by using changes.splice(i, 1).
   * <HotTable
   *   beforeChange={(changes, source) => {
   *     // [[row, prop, oldVal, newVal], ...]
   *     changes[0] = null;
   *   }}
   * />
   *
   * // to ignore all changes, return `false`
   * // or set the array's length to 0 (`changes.length = 0`)
   * <HotTable
   *   beforeChange={(changes, source) => {
   *     // [[row, prop, oldVal, newVal], ...]
   *     return false;
   *   }}
   * />
   * ```
   * :::
   *
   * ::: only-for angular
   *```ts
   * // To alter a single change, overwrite the desired value with `changes[i][3]`
   * settings1 = {
   *   beforeChange: (changes, source) => {
   *     // [[row, prop, oldVal, newVal], ...]
   *     changes[0][3] = 10;
   *   },
   * };
   *
   * // To ignore a single change, set `changes[i]` to `null`
   * // or remove `changes[i]` from the array, by using changes.splice(i, 1).
   * settings2 = {
   *   beforeChange: (changes, source) => {
   *     // [[row, prop, oldVal, newVal], ...]
   *     changes[0] = null;
   *   },
   * };
   *
   * // To ignore all changes, return `false`
   * // or set the array's length to 0 (`changes.length = 0`)
   * settings3 = {
   *   beforeChange: (changes, source) => {
   *     // [[row, prop, oldVal, newVal], ...]
   *     return false;
   *   },
   * };
   * ```
   *
   * ```html
   * <hot-table [settings]="settings1"></hot-table>
   * <hot-table [settings]="settings2"></hot-table>
   * <hot-table [settings]="settings3"></hot-table>
   * ```
   *
   * :::
   */
  'beforeChange',

  /**
   * Fired right before rendering the changes.
   *
   * `row` is a visual row index. For a change that waited for a [`validator`](@/api/options.md#validator), it is
   * the visual row the changed record has when the value lands, or `null` when a filter or another trimming feature
   * took the record out of the visual space while the change waited (see {@link Hooks#afterChange}). To find that
   * record, pass the change to [`getPhysicalRowOfChange()`](@/api/core.md#getphysicalrowofchange).
   *
   * **Breaking change (19.0):** `row` can be `null`, and the type of `changes` is `AppliedCellChange[]` instead of
   * `CellChange[]`.
   *
   * @event Hooks#beforeChangeRender
   * @param {Array[]} changes Array in form of `[row, prop, oldValue, newValue]`.
   * @param {string} [source] String that identifies source of hook call
   *                          ([list of all available sources](@/guides/getting-started/events-and-hooks/events-and-hooks.md#definition-for-source-argument)).
   */
  'beforeChangeRender',

  /**
   * Fired before the height of the table is changed.
   *
   * @since 16.1.0
   * @event Hooks#beforeHeightChange
   * @param {number | string} height Table height.
   * @returns {number | string} Modified table height.
   */
  'beforeHeightChange',

  /**
   * Fired before the width of the table is changed.
   *
   * With side panels docked in the `start` and `end` layout slots and the `width` option set,
   * the hook runs again whenever a side panel mounts, unmounts, or changes its width.
   *
   * @since 16.1.0
   * @event Hooks#beforeWidthChange
   * @param {number | string} width Table width.
   * @returns {number | string} Modified table width.
   */
  'beforeWidthChange',

  /**
   * Fired before drawing the borders.
   *
   * @event Hooks#beforeDrawBorders
   * @param {Array} corners Array specifying the current selection borders.
   * @param {string} borderClassName Specifies the border class name.
   */
  'beforeDrawBorders',

  /**
   * Fired before getting cell settings.
   *
   * @event Hooks#beforeGetCellMeta
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @param {object} cellProperties Object containing the cell's properties.
   */
  'beforeGetCellMeta',

  /**
   * Fired before cell meta is removed.
   *
   * @event Hooks#beforeRemoveCellMeta
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @param {string} key The removed meta key.
   * @param {*} value Value which is under removed key of cell meta.
   * @returns {*|boolean} If false is returned the action is canceled.
   */
  'beforeRemoveCellMeta',

  /**
   * Fired by the {@link ImportFile} plugin after a workbook was read and mapped, and before the
   * result is applied to the grid. Mutating `result` changes what gets applied. Not fired for an
   * import with `apply: false`, for one that a newer import replaced, or for one the plugin was
   * disabled during. The dropped-features warning is already printed by then.
   *
   * @event Hooks#beforeImport
   * @since 19.0.0
   * @param {ImportResult} result The {@link ImportFile} result about to be applied.
   * @param {string} format The import format, e.g. `'xlsx'`.
   * @returns {boolean|undefined} If `false`, the result is not applied. The import promise still resolves with it.
   */
  'beforeImport',

  /**
   * Fired before the Handsontable instance is initiated.
   *
   * At this point the grid is only partly built. Your settings are already readable through
   * [`getSettings()`](@/api/core.md#getsettings), but the data is not loaded and the table is not
   * rendered. Calling a method that reads the data, such as
   * [`countRows()`](@/api/core.md#countrows) or [`getData()`](@/api/core.md#getdata), throws.
   * `hot.view` is still `undefined`, so reading it gives `undefined` and calling a method on it
   * throws. Use this hook to prepare your own state, and use
   * [`afterInit`](@/api/hooks.md#afterinit) to work with the grid.
   *
   * Where the callback runs depends on how you register it. A callback passed in the settings object
   * runs after the plugins are initialized. A callback registered globally with
   * `Handsontable.hooks.add('beforeInit', callback)`, or with a negative `orderIndex`, runs before
   * them.
   *
   * The hook fires once per instance creation. React's `StrictMode` mounts a component twice in
   * development, so a grid created there fires it twice.
   *
   * @event Hooks#beforeInit
   */
  'beforeInit',

  /**
   * Fired before the Walkontable instance is initiated.
   *
   * @event Hooks#beforeInitWalkontable
   * @param {object} walkontableConfig Walkontable configuration object.
   */
  'beforeInitWalkontable',

  /**
   * Fired before Handsontable's [`data`](@/api/options.md#data)
   * gets modified by the [`loadData()`](@/api/core.md#loaddata) method
   * or the [`updateSettings()`](@/api/core.md#updatesettings) method.
   *
   * Read more:
   * - [Binding to data](@/guides/getting-started/binding-to-data/binding-to-data.md)
   * - [Saving data](@/guides/getting-started/saving-data/saving-data.md)
   *
   * @event Hooks#beforeLoadData
   * @since 8.0.0
   * @param {Array} sourceData An [array of arrays](@/guides/getting-started/binding-to-data/binding-to-data.md#array-of-arrays), or an [array of objects](@/guides/getting-started/binding-to-data/binding-to-data.md#array-of-objects), that contains Handsontable's data
   * @param {boolean} initialLoad A flag that indicates whether the data was loaded at Handsontable's initialization (`true`) or later (`false`)
   * @param {string} source The source of the call
   * @returns {Array} The returned array will be used as Handsontable's new dataset.
   */
  'beforeLoadData',

  /**
   * Fired before the [`updateData()`](@/api/core.md#updatedata) method
   * modifies Handsontable's [`data`](@/api/options.md#data).
   *
   * Read more:
   * - [Binding to data](@/guides/getting-started/binding-to-data/binding-to-data.md)
   * - [Saving data](@/guides/getting-started/saving-data/saving-data.md)
   *
   * @event Hooks#beforeUpdateData
   * @since 11.1.0
   * @param {Array} sourceData An [array of arrays](@/guides/getting-started/binding-to-data/binding-to-data.md#array-of-arrays), or an [array of objects](@/guides/getting-started/binding-to-data/binding-to-data.md#array-of-objects), that contains Handsontable's data
   * @param {boolean} initialLoad A flag that indicates whether the data was loaded at Handsontable's initialization (`true`) or later (`false`)
   * @param {string} source The source of the call
   * @returns {Array} The returned array will be used as Handsontable's new dataset.
   */
  'beforeUpdateData',

  /**
   * Fired before the dataProvider fetches data. Return `false` to cancel the fetch.
   *
   * A canceled fetch leaves a fetch that is already running alone: that fetch still loads its rows. The
   * loading state of the [`emptyDataState`](@/api/options.md#emptydatastate) overlay is updated after a
   * cancel, so the overlay shows loading only while a fetch still runs. The fetch starts only after every
   * listener returns, so a fetch a listener starts with `fetchData()` from inside this hook starts first, and the
   * fetch the hook was fired for then replaces it, unless the listener returns `false`.
   *
   * @event Hooks#beforeDataProviderFetch
   * @since 17.1.0
   * @param {object} queryParameters Current query parameters: `{ page, pageSize, sort, filters }`. May include
   * `skipLoading` when the fetch was triggered internally (for example after column sort or CRUD); not sent to `fetchRows`.
   * @returns {*|boolean} Return `false` to cancel the fetch; otherwise the fetch proceeds.
   */
  'beforeDataProviderFetch',

  /**
   * Hook fired before `keydown` event is handled. It can be used to stop default key bindings.
   *
   * __Note__: To prevent default behavior you need to call `false` in your `beforeKeyDown` handler.
   *
   * @event Hooks#beforeKeyDown
   * @param {Event} event Original DOM event.
   */
  'beforeKeyDown',

  /**
   * Fired after the user clicked a cell, but before all the calculations related with it.
   *
   * @event Hooks#beforeOnCellMouseDown
   * @param {Event} event The `mousedown` event object.
   * @param {CellCoords} coords Cell coords object containing the visual coordinates of the clicked cell.
   * @param {HTMLTableCellElement} TD Cell's TD (or TH) element.
   * @param {object} controller An object with properties `row`, `column` and `cell`. Each property contains
   *                            a boolean value that allows or disallows changing the selection for that particular area.
   */
  'beforeOnCellMouseDown',

  /**
   * Fired after the user clicked a cell.
   *
   * @event Hooks#beforeOnCellMouseUp
   * @param {Event} event The `mouseup` event object.
   * @param {CellCoords} coords Cell coords object containing the visual coordinates of the clicked cell.
   * @param {HTMLTableCellElement} TD Cell's TD (or TH) element.
   */
  'beforeOnCellMouseUp',

  /**
   * Fired after the user clicked a cell, but before all the calculations related with it.
   *
   * @event Hooks#beforeOnCellContextMenu
   * @since 4.1.0
   * @param {Event} event The `contextmenu` event object.
   * @param {CellCoords} coords Cell coords object containing the visual coordinates of the clicked cell.
   * @param {HTMLTableCellElement} TD Cell's TD (or TH) element.
   */
  'beforeOnCellContextMenu',

  /**
   * Fired after the user moved cursor over a cell, but before all the calculations related with it.
   *
   * @event Hooks#beforeOnCellMouseOver
   * @param {Event} event The `mouseover` event object.
   * @param {CellCoords} coords CellCoords object containing the visual coordinates of the clicked cell.
   * @param {HTMLTableCellElement} TD Cell's TD (or TH) element.
   * @param {object} controller An object with properties `row`, `column` and `cell`. Each property contains
   *                            a boolean value that allows or disallows changing the selection for that particular area.
   */
  'beforeOnCellMouseOver',

  /**
   * Fired after the user moved cursor out from a cell, but before all the calculations related with it.
   *
   * @event Hooks#beforeOnCellMouseOut
   * @param {Event} event The `mouseout` event object.
   * @param {CellCoords} coords CellCoords object containing the visual coordinates of the leaved cell.
   * @param {HTMLTableCellElement} TD Cell's TD (or TH) element.
   */
  'beforeOnCellMouseOut',

  /**
   * Fired when the mouse cursor moves outside the visible viewport while a mouse button is held down
   * (e.g. during a drag-to-scroll operation), before selection changes are applied. Use the `controller`
   * object to suppress row, column, or cell selection changes for this tick.
   *
   * @event Hooks#beforeOnCellMouseOverOutside
   * @since 17.2.0
   * @param {Event} event `mousemove` event object.
   * @param {CellCoords} coords Visual coordinates of the nearest viewport-edge cell.
   * @param {HTMLTableCellElement} TD Cell's TD (or TH) element.
   * @param {object} controller An object with properties `row`, `column` and `cell`. Each property contains
   *                            a boolean value that allows or disallows changing the selection for that particular area.
   */
  'beforeOnCellMouseOverOutside',

  /**
   * Fired before one or more columns are about to be removed.
   *
   * Columns are removed in runs of neighboring columns, and this hook fires once per run. This
   * is by design. Removing columns 1, 2, and 3 fires the hook once. Removing columns 0, 1,
   * and 3 (for example, by selecting columns with Ctrl/Cmd held) fires it twice: once for the
   * `0, 1` run, then once for `3`.
   *
   * Two columns count as neighbors by their **visual** index, so sorting or moving columns
   * changes how one selection is grouped into runs.
   *
   * `amount` is the number of columns the call asked to remove, which is not always the number
   * it removes. A request that runs past the last column is cut short, but `amount` is not, so
   * read `physicalColumns.length` for the count that is really going.
   *
   * Returning `false` cancels **only the run this call describes**. Any later run of the same
   * removal still fires and still removes its columns, so blocking the first run of a
   * multi-run removal does not block the rest. Use [`beforeAlter`](#beforealter) to stop the
   * whole operation.
   *
   * Editing `physicalColumns` in place is not supported. The splice order and `amount` are
   * fixed before this hook runs while the index mapper reads the edited array, so the change
   * only half-applies and leaves the two disagreeing. Cancel and re-issue
   * [`alter()`](@/api/core.md#alter) instead.
   *
   * Every call describes the data source as it stands at that moment, so the `index` and
   * `physicalColumns` of a later call already account for the columns that the earlier calls
   * removed.
   *
   * @event Hooks#beforeRemoveCol
   * @param {number} index Visual index of starter column.
   * @param {number} amount Amount of columns to be removed.
   * @param {number[]} physicalColumns An array of physical columns removed from the data source.
   * @param {string} [source] String that identifies source of hook call
   *                          ([list of all available sources](@/guides/getting-started/events-and-hooks/events-and-hooks.md#definition-for-source-argument)).
   * @returns {*|boolean} If false is returned the action is canceled.
   */
  'beforeRemoveCol',

  /**
   * Fired when one or more rows are about to be removed.
   *
   * Rows are removed in runs of neighboring rows, and this hook fires once per run. This is by
   * design. Removing rows 1, 2, and 3 fires the hook once, with `amount` set to `3`. Removing
   * rows 0, 1, and 3 (for example, by selecting rows with Ctrl/Cmd held) fires it twice: first
   * with `amount` set to `2`, then with `amount` set to `1`.
   *
   * Two rows count as neighbors by their **visual** index, so sorting, moving, or hiding rows
   * changes how one selection is grouped into runs. Two rows that sit next to each other on
   * screen with a hidden row between them are not neighbors, and they fire two calls.
   *
   * Returning `false` cancels **only the run this call describes**. Any later run of the same
   * removal still fires and still removes its rows, so blocking the first run of a multi-run
   * removal does not block the rest. Use [`beforeAlter`](#beforealter) to stop the whole
   * operation.
   *
   * On the [`alter()`](@/api/core.md#alter) path, `physicalRows` can be edited in place to
   * change which rows are removed; the [`NestedRows`](@/api/nestedRows.md) plugin uses this to
   * add the descendants of a removed parent. `amount` is counted before any such edit, so read
   * `physicalRows.length` for the current list, and read `amount` from
   * [`afterRemoveRow`](#afterremoverow) for the count that was really removed. Plugins that
   * fire this hook outside `alter()`, such as `NestedRows` when a child is detached, may
   * ignore both the edited array and the returned value.
   *
   * `physicalRows` holds **physical** indexes, so on a sorted or reordered grid it is neither
   * ascending nor contiguous even for a single run. Every call also describes the data source
   * as it stands at that moment, so the `index` and `physicalRows` of a later call already
   * account for the rows that the earlier calls removed.
   *
   * @event Hooks#beforeRemoveRow
   * @param {number} index Visual index of starter row.
   * @param {number} amount Amount of rows to be removed.
   * @param {number[]} physicalRows An array of physical rows removed from the data source.
   * @param {string} [source] String that identifies source of hook call
   *                          ([list of all available sources](@/guides/getting-started/events-and-hooks/events-and-hooks.md#definition-for-source-argument)).
   * @returns {*|boolean} If false is returned the action is canceled.
   */
  'beforeRemoveRow',

  /**
   * Fired before Handsontable's view-rendering engine is rendered.
   *
   * __Note:__ In Handsontable 9.x and earlier, the `beforeViewRender` hook was named `beforeRender`.
   *
   * @event Hooks#beforeViewRender
   * @since 10.0.0
   * @param {boolean} isForced If set to `true`, the rendering gets triggered by a change of settings, a change of
   *                           data, or a logic that needs a full Handsontable render cycle.
   *                           If set to `false`, the rendering gets triggered by scrolling or moving the selection.
   * @param {object} skipRender Object with `skipRender` property, if it is set to `true ` the next rendering cycle will be skipped.
   */
  'beforeViewRender',

  /**
   * Fired after Handsontable's view-rendering engine is rendered,
   * but before redrawing the selection borders and before scroll syncing.
   *
   * __Note:__ In Handsontable 9.x and earlier, the `afterViewRender` hook was named `afterRender`.
   *
   * @event Hooks#afterViewRender
   * @since 10.0.0
   * @param {boolean} isForced If set to `true`, the rendering gets triggered by a change of settings, a change of
   *                           data, or a logic that needs a full Handsontable render cycle.
   *                           If set to `false`, the rendering gets triggered by scrolling or moving the selection.
   */
  'afterViewRender',

  /**
   * Fired before Handsontable's view-rendering engine updates the view.
   *
   * The `beforeRender` event is fired right after the Handsontable
   * business logic is executed and right before the rendering engine starts calling
   * the Core logic, renderers, cell meta objects etc. to update the view.
   *
   * @event Hooks#beforeRender
   * @param {boolean} isForced If set to `true`, the rendering gets triggered by a change of settings, a change of
   *                           data, or a logic that needs a full Handsontable render cycle.
   *                           If set to `false`, the rendering gets triggered by something lighter, such as moving
   *                           the selection. The flag describes what triggered the render, not how much was
   *                           redrawn: a `false` render still redraws cells when it brings a new row or column
   *                           band into view. Scrolling does not fire this hook at all.
   */
  'beforeRender',

  /**
   * Fired after Handsontable's view-rendering engine updates the view.
   *
   * @event Hooks#afterRender
   * @param {boolean} isForced If set to `true`, the rendering gets triggered by a change of settings, a change of
   *                           data, or a logic that needs a full Handsontable render cycle.
   *                           If set to `false`, the rendering gets triggered by something lighter, such as moving
   *                           the selection. The flag describes what triggered the render, not how much was
   *                           redrawn: a `false` render still redraws cells when it brings a new row or column
   *                           band into view. Scrolling does not fire this hook at all.
   */
  'afterRender',

  /**
   * Fired by {@link Core#suspendExecution} before it suspends the execution (the index cache updates).
   * [`batch()`](@/api/core.md#batch) and [`batchExecution()`](@/api/core.md#batchexecution) suspend the
   * execution the same way. The hook does not fire when Handsontable stores or clears the column widths and
   * row heights it measures, or recomputes the rows of a page with the `'auto'` page size on a render (for
   * example, after the container is resized).
   *
   * The hook fires only when the execution changes from resumed to suspended: a nested call fires nothing.
   * Its return value cannot cancel the suspension, but a listener that throws stops it, and the error
   * reaches the caller. The hook does not fire while the instance is being destroyed.
   *
   * A listener can suspend and resume the execution of the same instance (for example, with
   * [`batch()`](@/api/core.md#batch)). Those calls belong to the suspension in progress, so they fire no
   * execution hooks.
   *
   * @event Hooks#beforeSuspendExecution
   * @since 19.0.0
   * @example
   * ::: only-for javascript
   * ```js
   * new Handsontable(element, {
   *   beforeSuspendExecution() {
   *     console.log(this.isExecutionSuspended()); // false
   *   },
   * });
   * ```
   * :::
   *
   * ::: only-for react
   * ```jsx
   * <HotTable
   *   beforeSuspendExecution={() => {
   *     console.log('The execution is about to be suspended');
   *   }}
   * />
   * ```
   * :::
   *
   * ::: only-for angular
   * ```ts
   * settings = {
   *   beforeSuspendExecution: () => {
   *     console.log('The execution is about to be suspended');
   *   },
   * };
   * ```
   *
   * ```html
   * <hot-table [settings]="settings"></hot-table>
   * ```
   * :::
   */
  'beforeSuspendExecution',

  /**
   * Fired by {@link Core#suspendExecution} after it suspends the execution (the index cache updates).
   * [`batch()`](@/api/core.md#batch) and [`batchExecution()`](@/api/core.md#batchexecution) suspend the
   * execution the same way. The hook does not fire when Handsontable stores or clears the column widths and
   * row heights it measures, or recomputes the rows of a page with the `'auto'` page size on a render (for
   * example, after the container is resized).
   *
   * The hook fires only when the execution changes from resumed to suspended: a nested call fires nothing.
   * When a listener throws, the execution is resumed (the `beforeResumeExecution` and
   * `afterResumeExecution` hooks fire) and the error reaches the caller. The hook does not fire while the
   * instance is being destroyed.
   *
   * @event Hooks#afterSuspendExecution
   * @since 19.0.0
   * @example
   * ::: only-for javascript
   * ```js
   * new Handsontable(element, {
   *   afterSuspendExecution() {
   *     console.log(this.isExecutionSuspended()); // true
   *   },
   * });
   * ```
   * :::
   *
   * ::: only-for react
   * ```jsx
   * <HotTable
   *   afterSuspendExecution={() => {
   *     console.log('The execution is suspended');
   *   }}
   * />
   * ```
   * :::
   *
   * ::: only-for angular
   * ```ts
   * settings = {
   *   afterSuspendExecution: () => {
   *     console.log('The execution is suspended');
   *   },
   * };
   * ```
   *
   * ```html
   * <hot-table [settings]="settings"></hot-table>
   * ```
   * :::
   */
  'afterSuspendExecution',

  /**
   * Fired by {@link Core#resumeExecution} before it resumes the execution and updates the index cache.
   * [`batch()`](@/api/core.md#batch) and [`batchExecution()`](@/api/core.md#batchexecution) resume the
   * execution the same way. The hook does not fire when Handsontable stores or clears the column widths and
   * row heights it measures, or recomputes the rows of a page with the `'auto'` page size on a render (for
   * example, after the container is resized).
   *
   * The hook fires only when the execution changes from suspended to resumed: a nested call, a forced
   * nested call, and a call while the execution is not suspended fire nothing. It cannot cancel the resume.
   * When a listener throws, the execution still resumes, `afterResumeExecution` still fires, and the error
   * reaches the caller. The hook does not fire while the instance is being destroyed.
   *
   * A listener can suspend and resume the execution of the same instance. Those calls belong to the resume in
   * progress, so they fire no execution hooks. A listener that leaves the execution suspended keeps it
   * suspended. `beforeResumeExecution` then fires again, and `afterResumeExecution` fires, with the call that
   * ends it.
   *
   * @event Hooks#beforeResumeExecution
   * @since 19.0.0
   * @example
   * ::: only-for javascript
   * ```js
   * new Handsontable(element, {
   *   beforeResumeExecution() {
   *     console.log(this.isExecutionSuspended()); // true
   *   },
   * });
   * ```
   * :::
   *
   * ::: only-for react
   * ```jsx
   * <HotTable
   *   beforeResumeExecution={() => {
   *     console.log('The execution is about to be resumed');
   *   }}
   * />
   * ```
   * :::
   *
   * ::: only-for angular
   * ```ts
   * settings = {
   *   beforeResumeExecution: () => {
   *     console.log('The execution is about to be resumed');
   *   },
   * };
   * ```
   *
   * ```html
   * <hot-table [settings]="settings"></hot-table>
   * ```
   * :::
   */
  'beforeResumeExecution',

  /**
   * Fired by {@link Core#resumeExecution} after it resumes the execution and updates the index cache, so
   * the index changes made while the execution was suspended are already applied.
   * [`batch()`](@/api/core.md#batch) and [`batchExecution()`](@/api/core.md#batchexecution) resume the
   * execution the same way. The hook does not fire when Handsontable stores or clears the column widths and
   * row heights it measures, or recomputes the rows of a page with the `'auto'` page size on a render (for
   * example, after the container is resized).
   * `batch()` resumes rendering after this hook.
   *
   * The hook fires only when the execution changes from suspended to resumed: a nested call, a forced
   * nested call, and a call while the execution is not suspended fire nothing. It fires even when a
   * `beforeResumeExecution` listener or the index cache update throws. The hook does not fire while the
   * instance is being destroyed. A listener that suspends the execution again starts a new cycle, which fires all four hooks again, this one included.
   *
   * @event Hooks#afterResumeExecution
   * @since 19.0.0
   * @example
   * ::: only-for javascript
   * ```js
   * new Handsontable(element, {
   *   afterResumeExecution() {
   *     console.log(this.isExecutionSuspended()); // false
   *   },
   * });
   * ```
   * :::
   *
   * ::: only-for react
   * ```jsx
   * <HotTable
   *   afterResumeExecution={() => {
   *     console.log('The execution is resumed');
   *   }}
   * />
   * ```
   * :::
   *
   * ::: only-for angular
   * ```ts
   * settings = {
   *   afterResumeExecution: () => {
   *     console.log('The execution is resumed');
   *   },
   * };
   * ```
   *
   * ```html
   * <hot-table [settings]="settings"></hot-table>
   * ```
   * :::
   */
  'afterResumeExecution',

  /**
   * When the focus position is moved to the next or previous row caused by the {@link Options#autoWrapRow} option
   * the hook is triggered.
   *
   * @since 14.0.0
   * @event Hooks#beforeRowWrap
   * @param {boolean} isWrapEnabled Tells whether the row wrapping is going to happen.
   * There may be situations where the option does not work even though it is enabled.
   * This is due to the priority of other options that may block the feature.
   * For example, when the {@link Options#minSpareCols} is defined, the {@link Options#autoWrapRow} option is not checked.
   * Thus, row wrapping is off.
   * @param {CellCoords} newCoords The new focus position. It is an object with keys `row` and `col`, where a value of `-1` indicates a header.
   * @param {boolean} isFlipped `true` if the row index was flipped, `false` otherwise.
   * Flipped index means that the user reached the last row and the focus is moved to the first row or vice versa.
   */
  'beforeRowWrap',

  /**
   * When the focus position is moved to the next or previous column caused by the {@link Options#autoWrapCol} option
   * the hook is triggered.
   *
   * @since 14.0.0
   * @event Hooks#beforeColumnWrap
   * @param {boolean} isWrapEnabled Tells whether the column wrapping is going to happen.
   * There may be situations where the option does not work even though it is enabled.
   * This is due to the priority of other options that may block the feature.
   * For example, when the {@link Options#minSpareRows} is defined, the {@link Options#autoWrapCol} option is not checked.
   * Thus, column wrapping is off.
   * @param {CellCoords} newCoords The new focus position. It is an object with keys `row` and `col`, where a value of `-1` indicates a header.
   * @param {boolean} isFlipped `true` if the column index was flipped, `false` otherwise.
   * Flipped index means that the user reached the last column and the focus is moved to the first column or vice versa.
   */
  'beforeColumnWrap',

  /**
   * Fired before cell meta is changed.
   *
   * @event Hooks#beforeSetCellMeta
   * @since 8.0.0
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @param {string} key The updated meta key.
   * @param {*} value The updated meta value.
   * @returns {boolean|undefined} If false is returned the action is canceled.
   */
  'beforeSetCellMeta',

  /**
   * Fired before setting focus selection.
   *
   * With merged cells, the coordinates name the cell the focus moves to: Enter and Tab stop once on a
   * merged cell and skip the cells it covers.
   *
   * @since 14.3.0
   * @event Hooks#beforeSelectionFocusSet
   * @param {CellCoords} coords CellCoords instance.
   */
  'beforeSelectionFocusSet',

  /**
   * Fired before setting range is started but not finished yet.
   *
   * @event Hooks#beforeSetRangeStartOnly
   * @param {CellCoords} coords `CellCoords` instance.
   */
  'beforeSetRangeStartOnly',

  /**
   * Fired before setting range is started.
   *
   * @event Hooks#beforeSetRangeStart
   * @param {CellCoords} coords `CellCoords` instance.
   */
  'beforeSetRangeStart',

  /**
   * Fired before setting range is ended.
   *
   * @event Hooks#beforeSetRangeEnd
   * @param {CellCoords} coords `CellCoords` instance.
   */
  'beforeSetRangeEnd',

  /**
   * Fired before applying selection coordinates to the renderable coordinates for Walkontable (rendering engine).
   * It occurs even when cell coordinates remain unchanged and activates during cell selection and drag selection.
   * The behavior of <kbd>**Shift**</kbd>+<kbd>**Tab**</kbd> differs from <kbd>**←**</kbd> when there's no further movement possible.
   *
   * With merged cells, the selected range already covers every merged cell it touches, and its focus
   * sits on a merged cell's top-left visible cell. A range selected through a header keeps its own extent.
   *
   * @since 14.0.0
   * @event Hooks#beforeSelectionHighlightSet
   */
  'beforeSelectionHighlightSet',

  /**
   * Fired before the logic of handling a touch scroll, when user started scrolling on a touch-enabled device.
   *
   * @event Hooks#beforeTouchScroll
   */
  'beforeTouchScroll',

  /**
   * Fired before cell validation, only if validator function is defined. This can be used to manipulate the value
   * of changed cell before it is applied to the validator function.
   *
   * __Note:__ this will not affect values of changes. This will change value *ONLY* for validation.
   *
   * @event Hooks#beforeValidate
   * @param {*} value Value of the cell.
   * @param {number} row Visual row index.
   * @param {string|number} prop Property name or column index. For array-based data, this is the physical column
   *                            index. When `columns[i].data` is a function, this is the visual column index.
   * @param {string} [source] String that identifies source of hook call
   *                          ([list of all available sources](@/guides/getting-started/events-and-hooks/events-and-hooks.md#definition-for-source-argument)).
   */
  'beforeValidate',

  /**
   * Fired before cell value is rendered into the DOM (through renderer function). This can be used to manipulate the
   * value which is passed to the renderer without modifying the renderer itself.
   *
   * @event Hooks#beforeValueRender
   * @param {*} value Cell value to render.
   * @param {object} cellProperties An object containing the cell properties.
   */
  'beforeValueRender',

  /**
   * Fired after Handsontable instance is constructed (using `new` operator).
   *
   * This hook runs inside the constructor, before Handsontable reads the callbacks from the settings
   * object. A `construct` callback passed in the settings object is registered too late, so it never
   * runs. To listen to this hook, register it globally with
   * `Handsontable.hooks.add('construct', callback)`. To run your code from the settings object as early
   * as possible, use [`beforeInit`](@/api/hooks.md#beforeinit) instead.
   *
   * @event Hooks#construct
   */
  'construct',

  /**
   * Fired after Handsontable instance is initiated but before table is rendered.
   *
   * @event Hooks#init
   */
  'init',

  /**
   * Fired when a column header index is about to be modified by a callback function.
   *
   * @event Hooks#modifyColHeader
   * @param {number} column Visual column header index.
   */
  'modifyColHeader',

  /**
   * Fired when a column width is about to be modified by a callback function.
   *
   * @event Hooks#modifyColWidth
   * @param {number} width Current column width.
   * @param {number} column Visual column index.
   * @param {string} [source] String that identifies source of hook call.
   * @see [Column width](@/guides/columns/column-width/column-width.md)
   * @example
   * ```js
   * // Cap the Product column at 100px when content would exceed 150px.
   * modifyColWidth(width, column) {
   *   if (column === 1 && width > 150) {
   *     return 100;
   *   }
   * }
   * ```
   */
  'modifyColWidth',

  /**
   * Fired when rendering the list of values in the multiple-selection component of the Filters dropdown.
   * The hook allows modifying the displayed values in that component.
   *
   * @since 14.2.0
   * @event Hooks#modifyFiltersMultiSelectValue
   * @param {object} item The item in the list of values.
   * @param {object} meta The cell properties object.
   */
  'modifyFiltersMultiSelectValue',

  /**
   * Fired by the Filters plugin after it finds the rows that match every condition, before it trims
   * the rows that did not match. It fires once per filter pass, never per column. It also fires when
   * the "Filter by value" list of a column reads the rows the earlier columns' conditions leave.
   * A listener can return a replacement list of rows to keep, for example to keep the parents of a
   * matching nested row. The plugin keeps only the integers within the source row range, in
   * ascending order, without duplicates.
   *
   * The second argument lists the matching rows whose every column that the conditions of this pass
   * read holds an empty cell.
   * Such a row matches only because a condition accepts empty cells, so a listener can keep the row
   * without keeping the rows that depend on it - for example, the children of a nested parent.
   * Several listeners run in a chain: each one gets the rows the previous one returned, and the
   * same list of blank matches.
   *
   * @since 19.0.0
   * @event Hooks#modifyFiltersMatchedRows
   * @param {number[]} matchedRows Physical indexes of the rows that match every condition, ascending.
   * @param {number[]} blankMatchedRows Physical indexes of the rows from `matchedRows` whose every
   * column that the conditions of this pass read holds an empty cell, ascending. For a "Filter by
   * value" list, those are the columns filtered before it.
   * @returns {number[]|undefined} The physical rows to keep, or `undefined` to keep `matchedRows`.
   * @example
   * ```js
   * // Hide the rows that match only through empty cells.
   * modifyFiltersMatchedRows(matchedRows, blankMatchedRows) {
   *   const blank = new Set(blankMatchedRows);
   *
   *   return matchedRows.filter(row => !blank.has(row));
   * }
   * ```
   */
  'modifyFiltersMatchedRows',

  /**
   * Fired when focusing a cell or a header element. Allows replacing the element to be focused by returning a
   * different HTML element.
   *
   * @since 14.0.0
   * @event Hooks#modifyFocusedElement
   * @param {number} row Row index.
   * @param {number} column Column index.
   * @param {HTMLElement|undefined} focusedElement The element to be focused. `null` for focusedElement is intended when focused cell is hidden.
   */
  'modifyFocusedElement',

  /**
   * Fired when a row header index is about to be modified by a callback function.
   *
   * @event Hooks#modifyRowHeader
   * @param {number} row Visual row header index.
   */
  'modifyRowHeader',

  /**
   * Fired when a row height is about to be modified by a callback function.
   *
   * @event Hooks#modifyRowHeight
   * @param {number} height Row height.
   * @param {number} row Visual row index.
   * @param {string} [source] String that identifies source of hook call.
   */
  'modifyRowHeight',

  /**
   * Fired when a row height is about to be modified by a callback function. The hook allows to change the row height
   * for the specified overlay type.
   *
   * The first row of the frozen bottom rows is drawn one pixel taller than the height the hook returns for it,
   * because that pixel is the freeze line above the row.
   *
   * @since 14.5.0
   * @event Hooks#modifyRowHeightByOverlayName
   * @param {number} height Row height.
   * @param {number} row Visual row index.
   * @param {'inline_start'|'inline_end'|'top'|'top_inline_start_corner'|'top_inline_end_corner'|'bottom'|'bottom_inline_start_corner'|'bottom_inline_end_corner'|'master'} overlayName Overlay name.
   */
  'modifyRowHeightByOverlayName',

  /**
   * Fired when a data was retrieved or modified.
   *
   * **Breaking change (19.0):** a change that waited for its validator and landed on a record a filter or another
   * trimming feature took out of the visual space is written with `row` set to `null` (`ioMode` `set`).
   *
   * @event Hooks#modifyData
   * @param {number|null} row Visual row index, or `null` for a write to a record with no visual row.
   * @param {number|string|Function|null} column Visual column index. `null` when the property is a
   *   numeric index that names no column that exists and is visible. A property name the data set
   *   does not use, or a `columns[].data` accessor function, arrives unchanged.
   * @param {object} valueHolder Object which contains original value which can be modified by overwriting `.value` property.
   * @param {string} ioMode String which indicates for what operation hook is fired (`get` or `set`).
   */
  'modifyData',

  /**
   * Fired when a data was retrieved or modified from the source data set.
   *
   * @event Hooks#modifySourceData
   * @since 8.0.0
   * @param {number} row Physical row index.
   * @param {number|string|Function} column Physical column index, property name, or a
   *   `columns[].data` accessor function (see {@link Options#data}).
   * @param {object} valueHolder Object which contains original value which can be modified by overwriting `.value` property.
   * @param {string} ioMode String which indicates for what operation hook is fired (`get` or `set`).
   */
  'modifySourceData',

  /**
   * Fired when a data was retrieved or modified.
   *
   * @event Hooks#modifyRowData
   * @param {number} row Physical row index.
   */
  'modifyRowData',

  /**
   * Used to modify the cell coordinates when using the [`getCell`](@/api/core.md#getcell) method, opening editor, getting value from the editor
   * and saving values from the closed editor.
   *
   * @event Hooks#modifyGetCellCoords
   * @since 0.36.0
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @param {boolean} topmost If set to `true`, it returns the TD element from the topmost overlay. For example,
   *                          if the wanted cell is in the range of fixed rows, it will return a TD element
   *                          from the `top` overlay.
   * @param {string} source String that identifies how this coords change will be processed. Possible values:
   *                        `meta` the change will affect the cell meta and data; `render` the change will affect the
   *                        DOM element that will be returned by the `getCell` method.
   * @returns {undefined|number[]}
   */
  'modifyGetCellCoords',

  /**
   * Used to modify the returned cell coordinates of clicked cells (TD or TH elements).
   *
   * @event Hooks#modifyGetCoordsElement
   * @since 14.6.0
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @returns {undefined|number[]}
   */
  'modifyGetCoordsElement',

  /**
   * Used to modify the cell coordinates when the table is activated (going into the listen mode).
   *
   * @event Hooks#modifyFocusOnTabNavigation
   * @since 14.0.0
   * @param {'from_above' | 'from_below'} tabActivationDir The browsers Tab navigation direction. Depending on
   * whether the user activated the table from the element above or below, another cell can be selected.
   * @param {CellCoords} visualCoords The coords that will be used to select a cell.
   * @returns {undefined|boolean} If `false` is returned, the table will not be focused.
   */
  'modifyFocusOnTabNavigation',

  /**
   * Allows modify the visual row index that is used to retrieve the row header element (TH) before it's
   * highlighted (proper CSS class names are added). Modifying the visual row index allows building a custom
   * implementation of the nested headers feature or other features that require highlighting other DOM
   * elements than that the rendering engine, by default, would have highlighted.
   *
   * @event Hooks#beforeHighlightingRowHeader
   * @since 8.4.0
   * @param {number} row Visual row index.
   * @param {number} headerLevel Column header level (0 = most distant to the table).
   * @param {object} highlightMeta An object that contains additional information about processed selection.
   * @returns {number|undefined}
   */
  'beforeHighlightingRowHeader',

  /**
   * Allows modify the visual column index that is used to retrieve the column header element (TH) before it's
   * highlighted (proper CSS class names are added). Modifying the visual column index allows building a custom
   * implementation of the nested headers feature or other features that require highlighting other DOM
   * elements than that the rendering engine, by default, would have highlighted.
   *
   * @event Hooks#beforeHighlightingColumnHeader
   * @since 8.4.0
   * @param {number} column Visual column index.
   * @param {number} headerLevel Row header level (0 = most distant to the table).
   * @param {object} highlightMeta An object that contains additional information about processed selection.
   * @returns {number|undefined}
   */
  'beforeHighlightingColumnHeader',

  /**
   * Fired by {@link ColumnSorting} and {@link MultiColumnSorting} plugins before sorting the column. If you return `false` value inside callback for hook, then sorting
   * will be not applied by the Handsontable (useful for server-side sorting).
   *
   * This hook is fired when {@link Options#columnSorting} or {@link Options#multiColumnSorting} option is enabled.
   *
   * Each sort configuration is an array with one `{ column, sortOrder }` object for each sorted column, where
   * `column` is a visual column index and `sortOrder` is `'asc'` or `'desc'`. An empty array means that no
   * column is sorted. With {@link Options#multiColumnSorting}, the objects follow the sort priority.
   *
   * @event Hooks#beforeColumnSort
   * @param {Array} currentSortConfig Sort configuration from before the sort (for all sorted columns).
   * @param {Array} destinationSortConfigs Sort configuration that the sort is about to apply
   *                                       (for all sorted columns).
   * @param {boolean} sortPossible Indicates if it's possible to sort the table with the provided configuration.
   * @returns {boolean | undefined} If `false` the column will not be sorted, `true` otherwise.
   * @example
   * ```js
   * // the grid is sorted by the first column, and the user clicks the header of the third column
   * new Handsontable(element, {
   *   columnSorting: true,
   *   beforeColumnSort: (currentSortConfig, destinationSortConfigs) => {
   *     // currentSortConfig: [{ column: 0, sortOrder: 'asc' }]
   *     // destinationSortConfigs: [{ column: 2, sortOrder: 'asc' }]
   *   }
   * });
   * ```
   */
  'beforeColumnSort',

  /**
   * Fired by {@link ColumnSorting} and {@link MultiColumnSorting} plugins after sorting the column. This hook is fired when {@link Options#columnSorting}
   * or {@link Options#multiColumnSorting} option is enabled.
   *
   * The hook receives the same arguments as {@link Hooks#beforeColumnSort}, in the same format.
   *
   * @event Hooks#afterColumnSort
   * @param {Array} currentSortConfig Sort configuration from before the sort (for all sorted columns),
   *                                  not the one the grid is sorted by now.
   * @param {Array} destinationSortConfigs Sort configuration that the sort applied (for all sorted columns).
   *                                       It repeats `currentSortConfig` when `sortPossible` is `false`.
   * @param {boolean} sortPossible Indicates if it was possible to sort the table with the provided configuration.
   */
  'afterColumnSort',

  /**
   * Fired by {@link Autofill} plugin to allow modifying the autofill range. This hook is fired when {@link Options#fillHandle}
   * option is enabled.
   *
   * @event Hooks#modifyAutofillRange
   * @param {number[]} entireArea Visual coordinates of the entire area of the drag-down operation (`[startRow, startColumn, endRow, endColumn]`).
   * @param {number[]} startArea Visual coordinates of the starting point for the drag-down operation (`[startRow, startColumn, endRow, endColumn]`).
   * @returns {number[]} The modified autofill range (`[startRow, startColumn, endRow, endColumn]`).
   */
  'modifyAutofillRange',

  /**
   * Fired by {@link CopyPaste} plugin to allow modifying the range that is about to be copied or cut. It's
   * recalculated whenever the selection changes, and again right before the values are copied or cut to the
   * clipboard. This hook is fired when {@link Options#copyPaste} option is enabled. It's also fired by the
   * {@link Autofill} plugin while a fill-handle drag is in progress, to determine the range that would be
   * copied if the drag ended at the current position.
   *
   * @event Hooks#modifyCopyableRange
   * @param {object[]} copyableRanges An array of objects with ranges of the visual indexes (`startRow`, `startCol`,
   *                                  `endRow`, `endCol`) that are copyable.
   * @returns {object[]|undefined} The modified array of copyable ranges. If nothing is returned, the ranges
   *                                passed to the callback are used unchanged.
   * @example
   * ::: only-for javascript
   * ```js
   * new Handsontable(element, {
   *   // Copy only the last column of each selected range, regardless of the selection width.
   *   modifyCopyableRange(copyableRanges) {
   *     return copyableRanges.map(({ startRow, endRow, endCol }) => ({
   *       startRow,
   *       endRow,
   *       startCol: endCol,
   *       endCol,
   *     }));
   *   }
   * });
   * ```
   * :::
   *
   * ::: only-for react
   * ```jsx
   * <HotTable
   *   // Copy only the last column of each selected range, regardless of the selection width.
   *   modifyCopyableRange={(copyableRanges) => {
   *     return copyableRanges.map(({ startRow, endRow, endCol }) => ({
   *       startRow,
   *       endRow,
   *       startCol: endCol,
   *       endCol,
   *     }));
   *   }}
   * />
   * ```
   * :::
   *
   * ::: only-for angular
   *```ts
   * settings = {
   *   // Copy only the last column of each selected range, regardless of the selection width.
   *   modifyCopyableRange: (copyableRanges) => {
   *     return copyableRanges.map(({ startRow, endRow, endCol }) => ({
   *       startRow,
   *       endRow,
   *       startCol: endCol,
   *       endCol,
   *     }));
   *   },
   * };
   * ```
   *
   * ```html
   * <hot-table [settings]="settings"></hot-table>
   * ```
   * :::
   */
  'modifyCopyableRange',

  /**
   * Fired by {@link CopyPaste} plugin before copying the values to the clipboard and before clearing values of
   * the selected cells. This hook is fired when {@link Options#copyPaste} option is enabled.
   *
   * Changes the callback makes to `data` also apply to the data that a paste into another Handsontable grid reads.
   *
   * @event Hooks#beforeCut
   * @param {Array[]} data An array of arrays which contains data to cut.
   * @param {object[]} coords An array of objects with ranges of the visual indexes (`startRow`, `startCol`, `endRow`, `endCol`)
   *                       which will be cut out.
   * @returns {*} If returns `false` then operation of the cutting out is canceled.
   * @example
   * ::: only-for javascript
   * ```js
   * // To disregard a single row, remove it from the array using data.splice(i, 1).
   * new Handsontable(element, {
   *   beforeCut: function(data, coords) {
   *     // data -> [[1, 2, 3], [4, 5, 6]]
   *     data.splice(0, 1);
   *     // data -> [[4, 5, 6]]
   *     // coords -> [{startRow: 0, startCol: 0, endRow: 1, endCol: 2}]
   *   }
   * });
   * // To cancel a cutting action, just return `false`.
   * new Handsontable(element, {
   *   beforeCut: function(data, coords) {
   *     return false;
   *   }
   * });
   * ```
   * :::
   *
   * ::: only-for react
   * ```jsx
   * // To disregard a single row, remove it from the array using data.splice(i, 1).
   * <HotTable
   *   beforeCut={(data, coords) => {
   *     // data -> [[1, 2, 3], [4, 5, 6]]
   *     data.splice(0, 1);
   *     // data -> [[4, 5, 6]]
   *     // coords -> [{startRow: 0, startCol: 0, endRow: 1, endCol: 2}]
   *   }}
   * />
   * // To cancel a cutting action, just return `false`.
   * <HotTable
   *   beforeCut={(data, coords) => {
   *     return false;
   *   }}
   * />
   * ```
   * :::
   *
   * ::: only-for angular
   *```ts
   * // To disregard a single row, remove it from the array using data.splice(i, 1).
   * settings1 = {
   *   beforeCut: (data, coords) => {
   *     // data -> [[1, 2, 3], [4, 5, 6]]
   *     data.splice(0, 1);
   *     // data -> [[4, 5, 6]]
   *     // coords -> [{startRow: 0, startCol: 0, endRow: 1, endCol: 2}]
   *   },
   * };
   *
   * // To cancel a cutting action, just return `false`.
   * settings2 = {
   *   beforeCut: (data, coords) => {
   *     return false;
   *   },
   * };
   * ```
   *
   * ```html
   * <hot-table [settings]="settings1"></hot-table>
   * <hot-table [settings]="settings2"></hot-table>
   * ```
   * :::
   */
  'beforeCut',

  /**
   * Fired by {@link CopyPaste} plugin after data was cut out from the table. This hook is fired when
   * {@link Options#copyPaste} option is enabled.
   *
   * @event Hooks#afterCut
   * @param {Array[]} data An array of arrays with the cut data.
   * @param {object[]} coords An array of objects with ranges of the visual indexes (`startRow`, `startCol`, `endRow`, `endCol`)
   *                       which was cut out.
   */
  'afterCut',

  /**
   * Fired before values are copied to the clipboard.
   *
   * Changes the callback makes to `data` also apply to the data that a paste into another Handsontable grid reads.
   *
   * @event Hooks#beforeCopy
   * @param {Array[]} data An array of arrays which contains data to copied.
   * @param {object[]} coords An array of objects with ranges of the visual indexes (`startRow`, `startCol`, `endRow`, `endCol`)
   *                         which will copied.
   * @param {{ columnHeadersCount: number }} copiedHeadersCount (Since 12.3.0) The number of copied column headers.
   * @returns {*} If returns `false` then copying is canceled.
   *
   * @example
   * ::: only-for javascript
   * ```js
   * // To disregard a single row, remove it from array using data.splice(i, 1).
   * ...
   * new Handsontable(document.getElementById('example'), {
   *   beforeCopy: (data, coords) => {
   *     // data -> [[1, 2, 3], [4, 5, 6]]
   *     data.splice(0, 1);
   *     // data -> [[4, 5, 6]]
   *     // coords -> [{startRow: 0, startCol: 0, endRow: 1, endCol: 2}]
   *   }
   * });
   * ...
   *
   * // To cancel copying, return false from the callback.
   * ...
   * new Handsontable(document.getElementById('example'), {
   *   beforeCopy: (data, coords) => {
   *     return false;
   *   }
   * });
   * ...
   * ```
   * :::
   *
   * ::: only-for react
   * ```jsx
   * // To disregard a single row, remove it from array using data.splice(i, 1).
   * ...
   * <HotTable
   *   beforeCopy={(data, coords) => {
   *     // data -> [[1, 2, 3], [4, 5, 6]]
   *     data.splice(0, 1);
   *     // data -> [[4, 5, 6]]
   *     // coords -> [{startRow: 0, startCol: 0, endRow: 1, endCol: 2}]
   *   }}
   * />
   * ...
   *
   * // To cancel copying, return false from the callback.
   * ...
   * <HotTable
   *   beforeCopy={(data, coords) => {
   *     return false;
   *   }}
   * />
   * ...
   * ```
   * :::
   *
   * ::: only-for angular
   * ```ts
   * // To disregard a single row, remove it from the array using data.splice(i, 1).
   * settings1 = {
   *   beforeCopy: (data, coords) => {
   *     // data -> [[1, 2, 3], [4, 5, 6]]
   *     data.splice(0, 1);
   *     // data -> [[4, 5, 6]]
   *     // coords -> [{startRow: 0, startCol: 0, endRow: 1, endCol: 2}]
   *   },
   * };
   *
   * // To cancel copying, return false from the callback.
   * settings2 = {
   *   beforeCopy: (data, coords) => {
   *     return false;
   *   },
   * };
   * ```
   *
   * ```html
   * <hot-table [settings]="settings1"></hot-table>
   * <hot-table [settings]="settings2"></hot-table>
   * ```
   * :::
   */
  'beforeCopy',

  /**
   * Fired by {@link CopyPaste} plugin after data are pasted into table. This hook is fired when {@link Options#copyPaste}
   * option is enabled.
   *
   * @event Hooks#afterCopy
   * @param {Array[]} data An array of arrays which contains the copied data.
   * @param {object[]} coords An array of objects with ranges of the visual indexes (`startRow`, `startCol`, `endRow`, `endCol`)
   *                         which was copied.
   * @param {{ columnHeadersCount: number }} copiedHeadersCount (Since 12.3.0) The number of copied column headers.
   */
  'afterCopy',

  /**
   * Fired by the {@link CopyPaste} plugin on every paste the grid is about to handle, before the
   * clipboard content is sanitized and parsed. This hook is fired when the {@link Options#copyPaste}
   * option is enabled.
   *
   * Use it to clean the clipboard content that arrives from another application, for example the
   * `text/html` that a spreadsheet puts on the clipboard. After the hook, the plugin goes on as usual:
   * it sanitizes and parses the content, runs [`beforePaste`](#beforepaste), hands the values to the
   * grid, and runs [`afterPaste`](#afterpaste).
   *
   * The hook doesn't fire when the plugin is disabled, when the grid isn't listening (on a page with
   * more than one grid, only the active grid's callbacks run), when nothing is selected, when a cell
   * editor is open, or when the paste targets an element outside the grid.
   *
   * The hook is synchronous. A callback can read the clipboard only while the browser dispatches the
   * event, so a returned `Promise` isn't awaited. When more than one callback is registered, they all
   * receive the same `clipboardData` object, so each one sees the edits of the previous one.
   *
   * The hook gets a writable copy of the clipboard, because the `clipboardData` of a native paste
   * event is read-only. Editing the copy doesn't change the system clipboard.
   *
   * Keep these rules in mind:
   * - If `text/html` contains a `<table>`, it wins over `text/plain`. A spreadsheet paste always
   *   carries such HTML. To make your changes to `text/plain` count, also call
   *   `clipboardData.clearData('text/html')`.
   * - If you change `text/plain` or `text/html` and leave the `application/ht-source-data-json-html`
   *   flavor (the one Handsontable writes on copy) untouched, the plugin drops that flavor. Otherwise,
   *   a cell with the [`parsePastedValue`](@/api/options.md#parsepastedvalue) option would bring back
   *   the values you've just cleaned.
   * - The `text/html` and `application/ht-source-data-json-html` flavors still go through the
   *   [`sanitizer`](@/api/options.md#sanitizer) after your callback.
   * - Don't call [`paste()`](@/api/copyPaste.md#paste) from the callback. Edit `clipboardData`
   *   instead. A call to `paste()` runs the hook again, with `event` set to `null`.
   * - Return `false` to cancel the paste, or return nothing. `Hooks#run` passes a returned value (`false`
   *   included) to the next callback as its `clipboardData`. Return `false` only from the last callback,
   *   or the only one, and never return any other value.
   *
   * @event Hooks#beforePasteParse
   * @since 19.0.0
   * @param {object} clipboardData A writable copy of the clipboard. It holds every string flavor of the
   * paste event: `text/plain`, `text/html`, the private `application/ht-source-data-json-html`, and any
   * other listed type. Its `types` property lists the flavors. The `getData(type)` method returns `''`
   * for an absent flavor, like `DataTransfer` does. The `setData(type, value)` method sets a flavor.
   * The `clearData(type)` method removes a flavor, or every flavor when you skip the argument. Files
   * aren't copied: read them from `event.clipboardData.files`.
   * @param {ClipboardEvent | null} event The native `ClipboardEvent` of a user paste. It's `null` when
   * the paste comes from the `paste()` method of the plugin.
   * @returns {*} If returns `false` then pasting is canceled. Nothing is written, and the `beforePaste`
   * and `afterPaste` hooks don't fire.
   * @example
   * ::: only-for javascript
   * ```js
   * // Clean the regional number format of the plain text, and let it win over the HTML.
   * new Handsontable(example, {
   *   beforePasteParse: (clipboardData, event) => {
   *     const text = clipboardData.getData('text/plain');
   *
   *     clipboardData.setData('text/plain', text.replace(/[\u00a0\u202f]/g, '').replace(/(\d),(\d)/g, '$1.$2'));
   *     clipboardData.clearData('text/html');
   *   }
   * });
   * // To cancel pasting, return false from the callback.
   * new Handsontable(example, {
   *   beforePasteParse: (clipboardData, event) => {
   *     return false;
   *   }
   * });
   * ```
   * :::
   *
   * ::: only-for react
   * ```jsx
   * // Clean the regional number format of the plain text, and let it win over the HTML.
   * <HotTable
   *   beforePasteParse={(clipboardData, event) => {
   *     const text = clipboardData.getData('text/plain');
   *
   *     clipboardData.setData('text/plain', text.replace(/[\u00a0\u202f]/g, '').replace(/(\d),(\d)/g, '$1.$2'));
   *     clipboardData.clearData('text/html');
   *   }}
   * />
   * // To cancel pasting, return false from the callback.
   * <HotTable
   *   beforePasteParse={(clipboardData, event) => {
   *     return false;
   *   }}
   * />
   * ```
   * :::
   *
   * ::: only-for angular
   * ```ts
   * // Clean the regional number format of the plain text, and let it win over the HTML.
   * settings1 = {
   *   beforePasteParse: (clipboardData, event) => {
   *     const text = clipboardData.getData('text/plain');
   *
   *     clipboardData.setData('text/plain', text.replace(/[\u00a0\u202f]/g, '').replace(/(\d),(\d)/g, '$1.$2'));
   *     clipboardData.clearData('text/html');
   *   },
   * };
   *
   * // To cancel pasting, return false from the callback.
   * settings2 = {
   *   beforePasteParse: (clipboardData, event) => {
   *     return false;
   *   },
   * };
   * ```
   *
   * ```html
   * <hot-table [settings]="settings1"></hot-table>
   * <hot-table [settings]="settings2"></hot-table>
   * ```
   * :::
   */
  'beforePasteParse',

  /**
   * Fired by {@link CopyPaste} plugin before values are pasted into table. This hook is fired when
   * {@link Options#copyPaste} option is enabled.
   *
   * @event Hooks#beforePaste
   * @param {Array[]} data An array of arrays which contains data to paste.
   * @param {object[]} coords An array of objects with ranges of the visual indexes (`startRow`, `startCol`, `endRow`, `endCol`)
   *                       that correspond to the previously selected area.
   * @returns {*} If returns `false` then pasting is canceled.
   * @example
   * ::: only-for javascript
   * ```js
   * // To disregard a single row, remove it from array using data.splice(i, 1).
   * new Handsontable(example, {
   *   beforePaste: (data, coords) => {
   *     // data -> [[1, 2, 3], [4, 5, 6]]
   *     data.splice(0, 1);
   *     // data -> [[4, 5, 6]]
   *     // coords -> [{startRow: 0, startCol: 0, endRow: 1, endCol: 2}]
   *   }
   * });
   * // To cancel pasting, return false from the callback.
   * new Handsontable(example, {
   *   beforePaste: (data, coords) => {
   *     return false;
   *   }
   * });
   * ```
   * :::
   *
   * ::: only-for react
   * ```jsx
   * // To disregard a single row, remove it from array using data.splice(i, 1).
   * <HotTable
   *   beforePaste={(data, coords) => {
   *     // data -> [[1, 2, 3], [4, 5, 6]]
   *     data.splice(0, 1);
   *     // data -> [[4, 5, 6]]
   *     // coords -> [{startRow: 0, startCol: 0, endRow: 1, endCol: 2}]
   *   }}
   * />
   * // To cancel pasting, return false from the callback.
   * <HotTable
   *   beforePaste={(data, coords) => {
   *     return false;
   *   }}
   * />
   * ```
   * :::
   *
   * ::: only-for angular
   * ```ts
   * // To disregard a single row, remove it from the array using data.splice(i, 1).
   * settings1 = {
   *   beforePaste: (data, coords) => {
   *     // data -> [[1, 2, 3], [4, 5, 6]]
   *     data.splice(0, 1);
   *     // data -> [[4, 5, 6]]
   *     // coords -> [{startRow: 0, startCol: 0, endRow: 1, endCol: 2}]
   *   },
   * };
   *
   * // To cancel pasting, return false from the callback.
   * settings2 = {
   *   beforePaste: (data, coords) => {
   *     return false;
   *   },
   * };
   * ```
   *
   * ```html
   * <hot-table [settings]="settings1"></hot-table>
   * <hot-table [settings]="settings2"></hot-table>
   * ```
   * :::
   */
  'beforePaste',

  /**
   * Fired by {@link CopyPaste} plugin after the plugin hands the pasted values to the grid. This hook is fired when
   * {@link Options#copyPaste} option is enabled.
   *
   * `afterPaste` doesn't wait for the values to be written. The order depends on whether any pasted
   * cell has a [validator](@/guides/cell-functions/cell-validator/cell-validator.md):
   *
   * - With a validator, `afterPaste` runs before Handsontable writes any pasted value, including the
   *   cells without a validator. The validator runs after `afterPaste`, so a cell still holds its
   *   previous value and `valid` flag. If the paste adds rows, `afterPaste` also runs before those
   *   rows exist. The order is then `afterPaste`, [`afterCreateRow`](#aftercreaterow), and
   *   [`afterChange`](#afterchange).
   * - Without a validator, [`afterChange`](#afterchange) runs first and `afterPaste` follows. A paste
   *   that adds rows runs [`afterCreateRow`](#aftercreaterow) before `afterChange`.
   *
   * A cell has a validator when you set one, when its cell type provides one (for example `numeric`,
   * `date`, `dropdown`, or `autocomplete`), or when you set a [`maxLength`](@/api/options.md#maxlength)
   * that is a finite number of 0 or more.
   *
   * To change or cancel the pasted values, use [`beforePaste`](#beforepaste). To react once the cells hold
   * the new values, use [`afterChange`](#afterchange) and check for the `'CopyPaste.paste'` source.
   * When [`copyPaste`](@/api/options.md#copypaste) sets `pasteMode` to `'shift_down'` or `'shift_right'`,
   * the source is `'populateFromArray'`.
   *
   * @event Hooks#afterPaste
   * @param {Array[]} data An array of arrays with the pasted data.
   * @param {object[]} coords An array of objects with ranges of the visual indexes (`startRow`, `startCol`, `endRow`, `endCol`)
   *                       that correspond to the previously selected area.
   */
  'afterPaste',

  /**
   * Fired by the {@link EditableHeaders} plugin before a column or row header is renamed.
   *
   * @event Hooks#beforeHeaderChange
   * @since 19.0.0
   * @param {string} axis `'column'` for a column header, `'row'` for a row header.
   * @param {number} visualIndex The visual index of the column or row.
   * @param {string} newValue The header value about to be set.
   * @param {*} oldValue The header value shown before the change.
   * @returns {boolean|undefined} If `false`: the header is not renamed, and the `afterHeaderChange` hook won't fire.
   */
  'beforeHeaderChange',

  /**
   * Fired by the {@link EditableHeaders} plugin after a column or row header is renamed, and for every header an
   * undo, a redo or {@link EditableHeaders#clearHeaders} changes. Use it to save the new value in your application.
   *
   * @event Hooks#afterHeaderChange
   * @since 19.0.0
   * @param {string} axis `'column'` for a column header, `'row'` for a row header.
   * @param {number} visualIndex The visual index of the column or row.
   * @param {string} newValue The new header value.
   * @param {*} oldValue The header value shown before the change.
   */
  'afterHeaderChange',

  /**
   * Fired by the {@link ManualColumnFreeze} plugin, before freezing a column.
   *
   * @event Hooks#beforeColumnFreeze
   * @since 12.1.0
   * @param {number} column The visual index of the column that is going to freeze.
   * @param {boolean} freezePerformed If `true`: the column is going to freeze. If `false`: the column is not going to freeze (which might happen if the column is already frozen).
   * @returns {boolean|undefined} If `false`: the column is not going to freeze, and the `afterColumnFreeze` hook won't fire.
   */
  'beforeColumnFreeze',

  /**
   * Fired by the {@link ManualColumnFreeze} plugin, right after freezing a column.
   *
   * @event Hooks#afterColumnFreeze
   * @since 12.1.0
   * @param {number} column The visual index of the frozen column.
   * @param {boolean} freezePerformed If `true`: the column got successfully frozen. If `false`: the column didn't get frozen.
   */
  'afterColumnFreeze',

  /**
   * Fired by {@link ManualColumnMove} plugin before change order of the visual indexes. This hook is fired when
   * {@link Options#manualColumnMove} option is enabled.
   *
   * The hook also fires when the move leaves the order unchanged, for example when you drop a column back where it
   * was. To tell such a move apart, use the `afterColumnMove` hook and check its `orderChanged` parameter.
   *
   * @event Hooks#beforeColumnMove
   * @param {Array} movedColumns Array of visual column indexes to be moved.
   * @param {number} finalIndex Visual column index, being a start index for the moved columns.
   *                            Points to where the elements will be placed after the moving action.
   *                            To check visualization of final index please take a look at
   *                            [documentation](@/guides/columns/column-moving/column-moving.md).
   * @param {number|undefined} dropIndex Visual column index, being a drop index for the moved columns.
   *                                     Points to where we are going to drop the moved elements. To check
   *                                     visualization of drop index please take a look at
   *                                     [documentation](@/guides/columns/column-moving/column-moving.md).
   *                                     It's `undefined` when `dragColumns` function wasn't called.
   * @param {boolean} movePossible Indicates if it's possible to move rows to the desired position.
   * @returns {undefined | boolean} If `false` the column will not be moved, `true` otherwise.
   */
  'beforeColumnMove',

  /**
   * Fired by {@link ManualColumnMove} plugin after changing order of the visual indexes.
   * This hook is fired when {@link Options#manualColumnMove} option is enabled.
   *
   * The hook also fires when the move leaves the order unchanged, for example when you drop a column back where it
   * was. In that case, `orderChanged` is `false`.
   *
   * @event Hooks#afterColumnMove
   * @param {Array} movedColumns Array of visual column indexes to be moved.
   * @param {number} finalIndex Visual column index, being a start index for the moved columns.
   *                            Points to where the elements will be placed after the moving action.
   *                            To check visualization of final index please take a look at
   *                            [documentation](@/guides/columns/column-moving/column-moving.md).
   * @param {number|undefined} dropIndex Visual column index, being a drop index for the moved columns.
   *                                     Points to where we are going to drop the moved elements.
   *                                     To check visualization of drop index please take a look at
   *                                     [documentation](@/guides/columns/column-moving/column-moving.md).
   *                                     It's `undefined` when `dragColumns` function wasn't called.
   * @param {boolean} movePossible Indicates if it was possible to move columns to the desired position.
   * @param {boolean} orderChanged Indicates if order of columns was changed by move.
   */
  'afterColumnMove',

  /**
   * Fired by the {@link CustomBorders} plugin after all custom borders from the configuration have
   * been applied. With [`customBordersProgressive`](@/api/options.md#custombordersprogressive)
   * disabled it fires once, synchronously, right after the borders are built. With progressive
   * application enabled it fires when the last background batch has been applied, signaling that
   * `getBorders()` and the borders' cell meta are now complete.
   *
   * @since 18.1.0
   * @event Hooks#afterCustomBordersUpdate
   */
  'afterCustomBordersUpdate',

  /**
   * Fired by the {@link ManualColumnFreeze} plugin, before unfreezing a column.
   *
   * @event Hooks#beforeColumnUnfreeze
   * @since 12.1.0
   * @param {number} column The visual index of the column that is going to unfreeze.
   * @param {boolean} unfreezePerformed If `true`: the column is going to unfreeze. If `false`: the column is not going to unfreeze (which might happen if the column is already unfrozen).
   * @param {number} finalIndex The visual index the column is going to be moved to (available since 19.0.0). It depends on the `restoreColumnPosition` setting of the [`manualColumnFreeze`](@/api/options.md#manualcolumnfreeze) option. Equal to `column` when `unfreezePerformed` is `false`.
   * @returns {boolean|undefined} If `false`: the column is not going to unfreeze, and the `afterColumnUnfreeze` hook won't fire.
   */
  'beforeColumnUnfreeze',

  /**
   * Fired by the {@link ManualColumnFreeze} plugin, right after unfreezing a column.
   *
   * @event Hooks#afterColumnUnfreeze
   * @since 12.1.0
   * @param {number} column The visual index of the unfrozen column.
   * @param {boolean} unfreezePerformed If `true`: the column got successfully unfrozen. If `false`: the column didn't get unfrozen.
   * @param {number} finalIndex The visual index the column was moved to (available since 19.0.0). Equal to `column` when `unfreezePerformed` is `false`.
   */
  'afterColumnUnfreeze',

  /**
   * Fired by the {@link NestedRows} plugin before parent rows are collapsed. This hook is fired when the
   * {@link Options#nestedRows} option is enabled.
   *
   * Returning `false` in the callback will prevent the collapsing action from completing.
   *
   * @event Hooks#beforeRowCollapse
   * @since 18.1.0
   * @param {Array} currentCollapsedRows A list of the physical indexes of the currently collapsed parent rows.
   * @param {Array} destinationCollapsedRows A list of the physical indexes of the parent rows that will be collapsed.
   * @param {boolean} collapsePossible `true`, if every provided index points at a row that has children, `false` otherwise.
   * @returns {undefined|boolean} If the callback returns `false`, the collapsing action will not be completed.
   */
  'beforeRowCollapse',

  /**
   * Fired by the {@link NestedRows} plugin after parent rows are collapsed. This hook is fired when the
   * {@link Options#nestedRows} option is enabled.
   *
   * @event Hooks#afterRowCollapse
   * @since 18.1.0
   * @param {Array} currentCollapsedRows A list of the physical indexes of the parent rows that were collapsed before the action.
   * @param {Array} destinationCollapsedRows A list of the physical indexes of the parent rows collapsed after the action.
   * @param {boolean} collapsePossible `true`, if every provided index points at a row that has children, `false` otherwise.
   * @param {boolean} successfullyCollapsed `true`, if the action changed the collapsed state, `false` otherwise.
   */
  'afterRowCollapse',

  /**
   * Fired by the {@link NestedRows} plugin before parent rows are expanded. This hook is fired when the
   * {@link Options#nestedRows} option is enabled.
   *
   * Returning `false` in the callback will prevent the expanding action from completing.
   *
   * @event Hooks#beforeRowExpand
   * @since 18.1.0
   * @param {Array} currentCollapsedRows A list of the physical indexes of the currently collapsed parent rows.
   * @param {Array} destinationCollapsedRows A list of the physical indexes of the parent rows that will stay collapsed.
   * @param {boolean} expandPossible `true`, if every provided index points at a row that has children, `false` otherwise.
   * @returns {undefined|boolean} If the callback returns `false`, the expanding action will not be completed.
   */
  'beforeRowExpand',

  /**
   * Fired by the {@link NestedRows} plugin after parent rows are expanded. This hook is fired when the
   * {@link Options#nestedRows} option is enabled.
   *
   * @event Hooks#afterRowExpand
   * @since 18.1.0
   * @param {Array} currentCollapsedRows A list of the physical indexes of the parent rows that were collapsed before the action.
   * @param {Array} destinationCollapsedRows A list of the physical indexes of the parent rows collapsed after the action.
   * @param {boolean} expandPossible `true`, if every provided index points at a row that has children, `false` otherwise.
   * @param {boolean} successfullyExpanded `true`, if the action changed the collapsed state, `false` otherwise.
   */
  'afterRowExpand',

  /**
   * Fired by {@link ManualRowMove} plugin before changing the order of the visual indexes. This hook is fired when
   * {@link Options#manualRowMove} option is enabled. It doesn't fire when the user presses a row header and releases it
   * without moving the pointer more than a few pixels.
   *
   * The hook also fires when the move leaves the order unchanged, for example when you drop a row back where it
   * was. To tell such a move apart, use the `afterRowMove` hook and check its `orderChanged` parameter.
   *
   * @event Hooks#beforeRowMove
   * @param {Array} movedRows Array of visual row indexes to be moved.
   * @param {number} finalIndex Visual row index, being a start index for the moved rows.
   *                            Points to where the elements will be placed after the moving action.
   *                            To check visualization of final index please take a look at
   *                            [documentation](@/guides/rows/row-moving/row-moving.md).
   * @param {number|undefined} dropIndex Visual row index, being a drop index for the moved rows.
   *                                     Points to where we are going to drop the moved elements.
   *                                     To check visualization of drop index please take a look at
   *                                     [documentation](@/guides/rows/row-moving/row-moving.md).
   *                                     It's `undefined` when `dragRows` function wasn't called.
   * @param {boolean} movePossible Indicates if it's possible to move rows to the desired position.
   * @returns {*|boolean} If false is returned the action is canceled.
   */
  'beforeRowMove',

  /**
   * Fired by {@link ManualRowMove} plugin after changing the order of the visual indexes.
   * This hook is fired when {@link Options#manualRowMove} option is enabled. It doesn't fire when the user presses
   * a row header and releases it without moving the pointer more than a few pixels.
   *
   * The hook also fires when the move leaves the order unchanged, for example when you drop a row back where it
   * was. In that case, `orderChanged` is `false`.
   *
   * @event Hooks#afterRowMove
   * @param {Array} movedRows Array of visual row indexes to be moved.
   * @param {number} finalIndex Visual row index, being a start index for the moved rows.
   *                            Points to where the elements will be placed after the moving action.
   *                            To check visualization of final index please take a look at
   *                            [documentation](@/guides/rows/row-moving/row-moving.md).
   * @param {number|undefined} dropIndex Visual row index, being a drop index for the moved rows.
   *                                     Points to where we are going to drop the moved elements.
   *                                     To check visualization of drop index please take a look at
   *                                     [documentation](@/guides/rows/row-moving/row-moving.md).
   *                                     It's `undefined` when `dragRows` function wasn't called.
   * @param {boolean} movePossible Indicates if it was possible to move rows to the desired position.
   * @param {boolean} orderChanged Indicates if order of rows was changed by move.
   */
  'afterRowMove',

  /**
   * Fired by {@link FreezeBar} plugin before the number of frozen rows or columns changes. Return `false` to cancel
   * the change. This hook is fired when the {@link Options#freezeBar} option is enabled.
   *
   * @since 19.0.0
   * @event Hooks#beforeFreezeChange
   * @param {'top'|'bottom'|'start'|'end'} edge The edge of the frozen area. `start` and `end` follow the layout direction.
   * @param {number} newCount The new number of frozen rows or columns on that edge.
   * @param {number} oldCount The current number of frozen rows or columns on that edge.
   * @param {'drag'|'keyboard'|'api'} source What requested the change. A drag of a bar, and a click on a bar followed
   * by a click on the grid, both report `drag`.
   * @returns {boolean|undefined} If `false` is returned, the change is canceled.
   */
  'beforeFreezeChange',

  /**
   * Fired by {@link FreezeBar} plugin after the number of frozen rows or columns changed. The plugin changes the
   * count on the grid only, and does not write it back to the settings you passed in. Copy the new count into your
   * own state here. This hook is fired when the {@link Options#freezeBar} option is enabled.
   *
   * @since 19.0.0
   * @event Hooks#afterFreezeChange
   * @param {'top'|'bottom'|'start'|'end'} edge The edge of the frozen area. `start` and `end` follow the layout direction.
   * @param {number} newCount The new number of frozen rows or columns on that edge.
   * @param {number} oldCount The previous number of frozen rows or columns on that edge.
   * @param {'drag'|'keyboard'|'api'} source What requested the change.
   */
  'afterFreezeChange',

  /**
   * Fired by {@link ManualColumnResize} plugin before rendering the table with modified column sizes. This hook is
   * fired when {@link Options#manualColumnResize} option is enabled.
   *
   * @event Hooks#beforeColumnResize
   * @param {number} newSize Calculated new column width. It excludes the room that the hidden-column
   *                         indicator adds to a column next to a hidden column, as the width taken by
   *                         [`setManualSize()`](@/api/manualColumnResize.md#setmanualsize) does.
   * @param {number} column Visual index of the resized column.
   * @param {boolean} isDoubleClick Flag that determines whether there was a double-click.
   * @returns {number|false|undefined} Returns a new column size, `false` to cancel the resize, or `undefined` to keep the size set by the drag or auto-calculation.
   */
  'beforeColumnResize',

  /**
   * Fired by {@link ManualColumnResize} plugin after rendering the table with modified column sizes. This hook is
   * fired when {@link Options#manualColumnResize} option is enabled.
   *
   * @event Hooks#afterColumnResize
   * @param {number} newSize Calculated new column width. It excludes the room that the hidden-column
   *                         indicator adds to a column next to a hidden column, as the width taken by
   *                         [`setManualSize()`](@/api/manualColumnResize.md#setmanualsize) does.
   * @param {number} column Visual index of the resized column.
   * @param {boolean} isDoubleClick Flag that determines whether there was a double-click.
   */
  'afterColumnResize',

  /**
   * Fired by {@link ManualRowResize} plugin before rendering the table with modified row sizes. This hook is
   * fired when {@link Options#manualRowResize} option is enabled.
   *
   * @event Hooks#beforeRowResize
   * @param {number} newSize Calculated new row height.
   * @param {number} row Visual index of the resized row.
   * @param {boolean} isDoubleClick Flag that determines whether there was a double-click.
   * @returns {number|false|undefined} Returns a new row size, `false` to cancel the resize, or `undefined` to keep the size set by the drag or auto-calculation.
   */
  'beforeRowResize',

  /**
   * Fired by {@link ManualRowResize} plugin after rendering the table with modified row sizes. This hook is
   * fired when {@link Options#manualRowResize} option is enabled.
   *
   * @event Hooks#afterRowResize
   * @param {number} newSize Calculated new row height.
   * @param {number} row Visual index of the resized row.
   * @param {boolean} isDoubleClick Flag that determines whether there was a double-click.
   */
  'afterRowResize',

  /**
   * Fired after getting the column header renderers.
   *
   * The `renderers` array initially contains one renderer function when [`colHeaders`](@/api/options.md#colheaders)
   * is enabled, or zero functions when it is disabled. Each function in the array renders one layer of
   * column headers above the grid. By pushing additional renderer functions to the array, you can display
   * more than one layer of column headers simultaneously.
   *
   * Each renderer function receives the following arguments:
   *
   * | Argument               | Type                    | Description                                |
   * | ---------------------- | ----------------------- | ------------------------------------------ |
   * | `renderedColumnIndex`  | `number`                | The renderable index of the column.        |
   * | `TH`                   | `HTMLTableCellElement`  | The `<th>` element to modify.              |
   *
   * Handsontable also calls the first renderer in the array on the `<th>` elements of an off-screen table,
   * to measure the height of the column headers. Such a `<th>` is not in the grid's overlays.
   *
   * ```js
   * new Handsontable(container, {
   *   colHeaders: true,
   *   afterGetColumnHeaderRenderers(renderers) {
   *     // Add a second layer of column headers above the default one.
   *     renderers.push((renderedColumnIndex, TH) => {
   *       TH.innerText = `Extra: ${renderedColumnIndex}`;
   *     });
   *   },
   * });
   * ```
   *
   * Read more:
   * - [Options: `colHeaders`](@/api/options.md#colheaders)
   * - [Guides: Column header](@/guides/columns/column-header/column-header.md)
   *
   * @event Hooks#afterGetColumnHeaderRenderers
   * @param {Function[]} renderers An array of the column header renderers.
   */
  'afterGetColumnHeaderRenderers',

  /**
   * Fired after getting the row header renderers.
   *
   * The `renderers` array initially contains one renderer function when [`rowHeaders`](@/api/options.md#rowheaders)
   * is enabled, or zero functions when it is disabled. Each function in the array renders one layer of
   * row headers to the left of the grid. By pushing additional renderer functions to the array, you can display
   * more than one layer of row headers simultaneously.
   *
   * Each renderer function receives the following arguments:
   *
   * | Argument              | Type                    | Description                             |
   * | --------------------- | ----------------------- | --------------------------------------- |
   * | `renderableRowIndex`  | `number`                | The renderable index of the row.        |
   * | `TH`                  | `HTMLTableCellElement`  | The `<th>` element to modify.           |
   *
   * ```js
   * new Handsontable(container, {
   *   rowHeaders: true,
   *   afterGetRowHeaderRenderers(renderers) {
   *     // Add a second layer of row headers next to the default one.
   *     renderers.push((renderableRowIndex, TH) => {
   *       TH.innerText = `Extra: ${renderableRowIndex}`;
   *     });
   *   },
   * });
   * ```
   *
   * Read more:
   * - [Options: `rowHeaders`](@/api/options.md#rowheaders)
   * - [Guides: Row header](@/guides/rows/row-header/row-header.md)
   *
   * @event Hooks#afterGetRowHeaderRenderers
   * @param {Function[]} renderers An array of the row header renderers.
   */
  'afterGetRowHeaderRenderers',

  /**
   * Fired before applying stretched column width to column.
   *
   * @event Hooks#beforeStretchingColumnWidth
   * @param {number} stretchedWidth Calculated width.
   * @param {number} column Visual column index.
   * @returns {number|undefined} Returns new width which will be applied to the column element.
   */
  'beforeStretchingColumnWidth',

  /**
   * Fired by the [`Filters`](@/api/filters.md) plugin,
   * before a [column filter](@/guides/columns/column-filter/column-filter.md) gets applied.
   *
   * [`beforeFilter`](#beforefilter) takes two arguments: `conditionsStack` and `previousConditionsStack`, both are
   * arrays of objects.
   *
   * Each object represents one of your [column filters](@/api/filters.md#addcondition),
   * and consists of the following properties:
   *
   * | Property     | Possible values                                                         | Description                                                                                                              |
   * | ------------ | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
   * | `column`     | Number                                                                  | A physical index of the column to which the filter will be applied.                                                      |
   * | `conditions` | Array of objects                                                        | Each object represents one condition. For details, see [`addCondition()`](@/api/filters.md#addcondition).                |
   * | `operation`  | `'conjunction'` \| `'disjunction'` \| `'disjunctionWithExtraCondition'` | An operation to perform on your set of `conditions`. For details, see [`addCondition()`](@/api/filters.md#addcondition). |
   *
   * An example of the format of the `conditionsStack` argument:
   *
   * ```js
   * [
   *   {
   *     column: 2,
   *     conditions: [
   *       {name: 'begins_with', args: [['S']]}
   *     ],
   *     operation: 'conjunction'
   *   },
   *   {
   *     column: 4,
   *     conditions: [
   *       {name: 'not_empty', args: []}
   *     ],
   *     operation: 'conjunction'
   *   },
   * ]
   * ```
   *
   * To perform server-side filtering (i.e., to not apply filtering to Handsontable's UI),
   * set [`beforeFilter`](#beforefilter) to return `false`:
   *
   * ```js
   * new Handsontable(document.getElementById('example'), {
   *   beforeFilter: (conditionsStack) => {
   *     return false;
   *   }
   * });
   *```
   *
   * Read more:
   * - [Guides: Column filter](@/guides/columns/column-filter/column-filter.md)
   * - [Hooks: `afterFilter`](#afterfilter)
   * - [Options: `filters`](@/api/options.md#filters)
   * - [Plugins: `Filters`](@/api/filters.md)
   * – [Plugin methods: `addCondition()`](@/api/filters.md#addcondition)
   *
   * @event Hooks#beforeFilter
   * @param {object[]} conditionsStack An array of objects with your [column filters](@/api/filters.md#addcondition).
   * @param {object[]|null} previousConditionsStack An array of objects with your previous [column filters](@/api/filters.md#addcondition). It can also be `null` if there was no previous filters applied or the conditions did not change between performing the `filter` action.
   * @returns {boolean} To perform server-side filtering (i.e., to not apply filtering to Handsontable's UI), return `false`.
   */
  'beforeFilter',

  /**
   * Fired by the [`Filters`](@/api/filters.md) plugin,
   * after a [column filter](@/guides/columns/column-filter/column-filter.md) gets applied.
   *
   * [`afterFilter`](#afterfilter) takes one argument (`conditionsStack`), which is an array of objects.
   * Each object represents one of your [column filters](@/api/filters.md#addcondition),
   * and consists of the following properties:
   *
   * | Property     | Possible values                                                         | Description                                                                                                              |
   * | ------------ | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
   * | `column`     | Number                                                                  | A physical index of the column to which the filter was applied.                                                          |
   * | `conditions` | Array of objects                                                        | Each object represents one condition. For details, see [`addCondition()`](@/api/filters.md#addcondition).                |
   * | `operation`  | `'conjunction'` \| `'disjunction'` \| `'disjunctionWithExtraCondition'` | An operation to perform on your set of `conditions`. For details, see [`addCondition()`](@/api/filters.md#addcondition). |
   *
   * An example of the format of the `conditionsStack` argument:
   *
   * ```js
   * [
   *   {
   *     column: 2,
   *     conditions: [
   *       {name: 'begins_with', args: [['S']]}
   *     ],
   *     operation: 'conjunction'
   *   },
   *   {
   *     column: 4,
   *     conditions: [
   *       {name: 'not_empty', args: []}
   *     ],
   *     operation: 'conjunction'
   *   },
   * ]
   * ```
   *
   * Read more:
   * - [Guides: Column filter](@/guides/columns/column-filter/column-filter.md)
   * - [Hooks: `beforeFilter`](#beforefilter)
   * - [Options: `filters`](@/api/options.md#filters)
   * - [Plugins: `Filters`](@/api/filters.md)
   * – [Plugin methods: `addCondition()`](@/api/filters.md#addcondition)
   *
   * @event Hooks#afterFilter
   * @param {object[]} conditionsStack An array of objects with your [column filters](@/api/filters.md#addcondition).
   */
  'afterFilter',

  /**
   * Fired by {@link Pagination} plugin before changing the page. This hook is fired when
   * {@link Options#pagination} option is enabled.
   *
   * @since 16.1.0
   * @event Hooks#beforePageChange
   * @param {number} oldPage The old page number.
   * @param {number} newPage The new page number.
   * @returns {*|boolean} If `false` is returned the action is canceled.
   */
  'beforePageChange',

  /**
   * Fired by {@link Pagination} plugin after changing the page. This hook is fired when
   * {@link Options#pagination} option is enabled. When a complete {@link Options#dataProvider} configuration
   * handles paging, {@link DataProvider} loads the requested page via `fetchRows`. {@link Pagination} then aligns its
   * UI from {@link Hooks#afterDataProviderFetch}.
   *
   * @since 16.1.0
   * @event Hooks#afterPageChange
   * @param {number} oldPage The old page number.
   * @param {number} newPage The new page number.
   */
  'afterPageChange',

  /**
   * Fired by {@link Pagination} plugin before changing the page size. This hook is fired when
   * {@link Options#pagination} option is enabled.
   *
   * @since 16.1.0
   * @event Hooks#beforePageSizeChange
   * @param {number | 'auto'} oldPageSize The old page size.
   * @param {number | 'auto'} newPageSize The new page size.
   * @returns {*|boolean} If `false` is returned the action is canceled.
   */
  'beforePageSizeChange',

  /**
   * Fired by {@link Pagination} plugin after changing the page size. This hook is fired when
   * {@link Options#pagination} option is enabled. When a complete {@link Options#dataProvider} configuration
   * handles paging, {@link DataProvider} loads page 1 for the new size via `fetchRows`. {@link Pagination} then aligns
   * its UI from {@link Hooks#afterDataProviderFetch}.
   *
   * @since 16.1.0
   * @event Hooks#afterPageSizeChange
   * @param {number | 'auto'} oldPageSize The old page size.
   * @param {number | 'auto'} newPageSize The new page size.
   */
  'afterPageSizeChange',

  /**
   * Fired by {@link Pagination} plugin after changing the visibility state of the page size section.
   * This hook is fired when {@link Options#pagination} option is enabled.
   *
   * @since 16.1.0
   * @event Hooks#afterPageSizeVisibilityChange
   * @param {boolean} isVisible The visibility state of the page size section.
   */
  'afterPageSizeVisibilityChange',

  /**
   * Fired by {@link Pagination} plugin after changing the visibility state of the page counter section.
   * This hook is fired when {@link Options#pagination} option is enabled.
   *
   * @since 16.1.0
   * @event Hooks#afterPageCounterVisibilityChange
   * @param {boolean} isVisible The visibility state of the page size section.
   */
  'afterPageCounterVisibilityChange',

  /**
   * Fired by {@link Pagination} plugin after changing the visibility state of the page navigation section.
   * This hook is fired when {@link Options#pagination} option is enabled.
   *
   * @since 16.1.0
   * @event Hooks#afterPageNavigationVisibilityChange
   * @param {boolean} isVisible The visibility state of the page size section.
   */
  'afterPageNavigationVisibilityChange',

  /**
   * Fired by {@link SheetsBar} plugin before changing the active sheet. This hook is fired when
   * {@link Options#sheetsBar} option is enabled.
   *
   * By the time it fires, the cell editor and the comment editor have saved and closed, so the
   * edit stays saved even when a listener cancels the switch. It does not fire when the switch is
   * refused because a cell value is still waiting for its validator, or because the editor holds a
   * value its validator rejected. A listener cannot switch, add, remove, rename, duplicate, or move
   * a sheet: those calls return `false` (`null` for an add or a duplicate). A change it makes to a cell
   * with a validator refuses the switch, because the change would otherwise be written into the
   * arriving sheet.
   *
   * @since 19.0.0
   * @event Hooks#beforeSheetTabChange
   * @param {number} oldSheetId The id of the sheet being left.
   * @param {number} newSheetId The id of the sheet being activated.
   * @param {string} source String that identifies source of hook call.
   * @returns {*|boolean} If `false` is returned the action is canceled.
   */
  'beforeSheetTabChange',

  /**
   * Fired by {@link SheetsBar} plugin after changing the active sheet. This hook is fired when
   * {@link Options#sheetsBar} option is enabled.
   *
   * @since 19.0.0
   * @event Hooks#afterSheetTabChange
   * @param {number} oldSheetId The id of the sheet being left.
   * @param {number} newSheetId The id of the sheet being activated.
   * @param {string} source String that identifies source of hook call.
   */
  'afterSheetTabChange',

  /**
   * Fired by {@link SheetsBar} plugin before adding a new sheet. This hook is fired when
   * {@link Options#sheetsBar} option is enabled.
   *
   * It fires for an added sheet and for a duplicate.
   *
   * A listener cannot switch, add, remove, rename, duplicate, or move a sheet: those calls return
   * `false` (`null` for an add or a duplicate).
   *
   * @since 19.0.0
   * @event Hooks#beforeSheetTabAdd
   * @param {string|null} name The requested sheet name, or `null` when it was omitted. For a duplicate,
   * the name the copy gets.
   * @param {number|null} duplicateOfId The id of the sheet being copied, or `null` for an added sheet.
   * @param {string} source String that identifies source of hook call.
   * @returns {*|boolean} If `false` is returned the action is canceled.
   */
  'beforeSheetTabAdd',

  /**
   * Fired by {@link SheetsBar} plugin after adding a new sheet. This hook is fired when
   * {@link Options#sheetsBar} option is enabled.
   *
   * It fires for an added sheet and for a duplicate.
   *
   * @since 19.0.0
   * @event Hooks#afterSheetTabAdd
   * @param {number} sheetId The id of the added sheet.
   * @param {string} name The name of the added sheet.
   * @param {number|null} duplicateOfId The id of the sheet that was copied, or `null` for an added sheet.
   * @param {string} source String that identifies source of hook call.
   */
  'afterSheetTabAdd',

  /**
   * Fired by {@link SheetsBar} plugin before removing a sheet. This hook is fired when
   * {@link Options#sheetsBar} option is enabled.
   *
   * A listener cannot switch, add, remove, rename, duplicate, or move a sheet: those calls return
   * `false` (`null` for an add or a duplicate).
   *
   * @since 19.0.0
   * @event Hooks#beforeSheetTabRemove
   * @param {number} sheetId The id of the sheet to be removed.
   * @param {string} source String that identifies source of hook call.
   * @returns {*|boolean} If `false` is returned the action is canceled.
   */
  'beforeSheetTabRemove',

  /**
   * Fired by {@link SheetsBar} plugin after removing a sheet. This hook is fired when
   * {@link Options#sheetsBar} option is enabled.
   *
   * @since 19.0.0
   * @event Hooks#afterSheetTabRemove
   * @param {number} sheetId The id of the removed sheet.
   * @param {string} source String that identifies source of hook call.
   */
  'afterSheetTabRemove',

  /**
   * Fired by {@link SheetsBar} plugin before renaming a sheet. This hook is fired when
   * {@link Options#sheetsBar} option is enabled.
   *
   * A listener cannot switch, add, remove, rename, duplicate, or move a sheet: those calls return
   * `false` (`null` for an add or a duplicate).
   *
   * @since 19.0.0
   * @event Hooks#beforeSheetTabRename
   * @param {number} sheetId The id of the sheet being renamed.
   * @param {string} oldName The current name of the sheet.
   * @param {string} newName The requested new name of the sheet.
   * @param {string} source String that identifies source of hook call.
   * @returns {*|boolean} If `false` is returned the action is canceled.
   */
  'beforeSheetTabRename',

  /**
   * Fired by {@link SheetsBar} plugin after renaming a sheet. This hook is fired when
   * {@link Options#sheetsBar} option is enabled.
   *
   * @since 19.0.0
   * @event Hooks#afterSheetTabRename
   * @param {number} sheetId The id of the renamed sheet.
   * @param {string} oldName The previous name of the sheet.
   * @param {string} newName The new name of the sheet.
   * @param {string} source String that identifies source of hook call.
   */
  'afterSheetTabRename',

  /**
   * Fired by {@link SheetsBar} plugin before moving a sheet to a new tab position. This hook is fired when
   * {@link Options#sheetsBar} option is enabled.
   *
   * A listener cannot switch, add, remove, rename, duplicate, or move a sheet: those calls return
   * `false` (`null` for an add or a duplicate).
   *
   * @since 19.0.0
   * @event Hooks#beforeSheetTabMove
   * @param {number} sheetId The id of the sheet being moved.
   * @param {number} finalIndex The requested tab index.
   * @param {string} source String that identifies source of hook call.
   * @returns {*|boolean} If `false` is returned the action is canceled.
   */
  'beforeSheetTabMove',

  /**
   * Fired by {@link SheetsBar} plugin after moving a sheet to a new tab position. This hook is fired when
   * {@link Options#sheetsBar} option is enabled.
   *
   * @since 19.0.0
   * @event Hooks#afterSheetTabMove
   * @param {number} sheetId The id of the moved sheet.
   * @param {number} finalIndex The tab index the sheet was moved to.
   * @param {string} source String that identifies source of hook call.
   */
  'afterSheetTabMove',

  /**
   * Fired by {@link SheetsBar} plugin after capturing a sheet's runtime view state (e.g. scroll position,
   * selection) before switching away from it. This hook is fired when {@link Options#sheetsBar} option is enabled.
   *
   * A listener cannot switch, add, remove, rename, duplicate, or move a sheet: those calls return
   * `false` (`null` for an add or a duplicate). A change it makes to a cell with a validator refuses
   * the switch, because the change would otherwise be written into the arriving sheet.
   *
   * @since 19.0.0
   * @event Hooks#afterSheetTabStateCapture
   * @param {number} sheetId The id of the sheet the view state was captured from.
   * @param {object} viewState The captured view state. Its `sortConfig` names each column by its physical index.
   * Its `cellMeta` lists the cell meta the sheet keeps, one `{ row, col, key, value }` entry per key, where `row`
   * and `col` are physical indexes: every key set through `setCellMeta()` except `hidden`, `spanned` and `valid`,
   * internal keys starting with `_` included, and a `valid: false` entry for each cell marked invalid. Its
   * `customBorders` lists the borders on screen for reading only: the sheet's borders come back with `cellMeta`,
   * so a change made to that list is not applied.
   * @param {string} source String that identifies source of hook call.
   */
  'afterSheetTabStateCapture',

  /**
   * Fired by {@link SheetsBar} plugin after restoring a sheet's runtime view state (e.g. scroll position,
   * selection) when switching to it. This hook is fired when {@link Options#sheetsBar} option is enabled.
   *
   * It fires before the switch has finished, so a listener cannot switch, add, remove, rename, duplicate,
   * or move a sheet: those calls return `false` (`null` for an add or a duplicate).
   *
   * @since 19.0.0
   * @event Hooks#afterSheetTabStateRestore
   * @param {number} sheetId The id of the sheet the view state was restored to.
   * @param {object} viewState The restored view state. Its `sortConfig` names each column by its physical index.
   * @param {string} source String that identifies source of hook call.
   */
  'afterSheetTabStateRestore',

  /**
   * Fired by the {@link Formulas} plugin, when any cell value changes.
   *
   * Returns an array of objects that contains:
   * - The addresses (`sheet`, `row`, `col`) and new values (`newValue`) of the changed cells.
   * - The addresses and new values of any cells that had to be recalculated (because their formulas depend on the cells that changed).
   *
   * This hook gets also fired on Handsontable's initialization, returning the addresses and values of all cells.
   *
   * The `row` and `col` of each address are HyperFormula engine indexes, not Handsontable visual indexes.
   * They match Handsontable's physical and visual indexes only when no rows or columns are moved, trimmed, or hidden.
   * Once you reorder, trim, or hide rows or columns, the engine indexes diverge from the visual ones.
   *
   * Read more:
   * - [Guides: Formula calculation](@/guides/formulas/formula-calculation/formula-calculation.md)
   * - [HyperFormula documentation: `valuesUpdated`](https://handsontable.com/docs/hyperformula/api/interfaces/listeners.html#valuesupdated)
   *
   * @since 9.0.0
   * @event Hooks#afterFormulasValuesUpdate
   * @param {Array} changes The addresses and new values of all the changed and recalculated cells.
   */
  'afterFormulasValuesUpdate',

  /**
   * Fired by the {@link Formulas} plugin when a named expression is added to the engine instance.
   *
   * This hook fires after the HyperFormula engine's `addNamedExpression()` method runs, either
   * because you called it directly or because you defined the `namedExpressions` configuration option.
   *
   * Read more:
   * - [HyperFormula documentation: `addNamedExpression`](https://handsontable.com/docs/hyperformula/api/classes/hyperformula.html#addnamedexpression)
   *
   * @since 9.0.0
   * @event Hooks#afterNamedExpressionAdded
   * @param {string} namedExpressionName The name of the added expression.
   * @param {Array} changes The values and location of applied changes.
   */
  'afterNamedExpressionAdded',

  /**
   * Fired by the {@link Formulas} plugin when a named expression is removed from the engine instance.
   *
   * This hook fires after the HyperFormula engine's `removeNamedExpression()` method runs.
   *
   * Read more:
   * - [HyperFormula documentation: `removeNamedExpression`](https://handsontable.com/docs/hyperformula/api/classes/hyperformula.html#removenamedexpression)
   *
   * @since 9.0.0
   * @event Hooks#afterNamedExpressionRemoved
   * @param {string} namedExpressionName The name of the removed expression.
   * @param {Array} changes The values and location of applied changes.
   */
  'afterNamedExpressionRemoved',

  /**
   * Fired by the {@link Formulas} plugin when a new sheet is added to the engine instance.
   *
   * The {@link Formulas} plugin creates a sheet on Handsontable's initialization (using the sheet name from
   * {@link Options#formulas}, or a name auto-generated by HyperFormula, e.g. `Sheet1`, if none was provided), so
   * this hook also fires once during initialization, before any user-triggered sheet additions.
   *
   * Read more:
   * - [Guides: Formula calculation](@/guides/formulas/formula-calculation/formula-calculation.md)
   * - [HyperFormula documentation: `sheetAdded`](https://handsontable.com/docs/hyperformula/api/interfaces/listeners.html#sheetadded)
   *
   * @since 9.0.0
   * @event Hooks#afterSheetAdded
   * @param {string} addedSheetDisplayName The name of the added sheet.
   */
  'afterSheetAdded',

  /**
   * Fired by the {@link Formulas} plugin when a sheet in the engine instance is renamed.
   *
   * Read more:
   * - [Guides: Formula calculation](@/guides/formulas/formula-calculation/formula-calculation.md)
   * - [HyperFormula documentation: `sheetRenamed`](https://handsontable.com/docs/hyperformula/api/interfaces/listeners.html#sheetrenamed)
   *
   * @since 9.0.0
   * @event Hooks#afterSheetRenamed
   * @param {string} oldDisplayName The old name of the sheet.
   * @param {string} newDisplayName The new name of the sheet.
   */
  'afterSheetRenamed',

  /**
   * Fired by the {@link Formulas} plugin when a sheet is removed from the engine instance.
   *
   * Read more:
   * - [Guides: Formula calculation](@/guides/formulas/formula-calculation/formula-calculation.md)
   * - [HyperFormula documentation: `sheetRemoved`](https://handsontable.com/docs/hyperformula/api/interfaces/listeners.html#sheetremoved)
   *
   * @since 9.0.0
   * @event Hooks#afterSheetRemoved
   * @param {string} removedSheetDisplayName The removed sheet name.
   * @param {Array} changes The values and location of applied changes.
   */
  'afterSheetRemoved',

  /**
   * Fired while retrieving the column header height.
   *
   * @event Hooks#modifyColumnHeaderHeight
   */
  'modifyColumnHeaderHeight',

  /**
   * Fired while resolving whether the table renders in a single pass.
   *
   * Single-pass rendering predicts, from the row/column sizes and the container box, whether
   * scrollbars will appear and then renders once — instead of rendering, measuring the result, and
   * re-rendering. Return `false` to force the legacy measure-then-render path for the table. A feature
   * whose content size depends on the viewport that is being computed (for example, merged cells) opts
   * out this way; user code can also return `false` to disable single-pass rendering.
   *
   * @since 18.1.0
   * @event Hooks#modifySinglePassLayout
   * @param {boolean} singlePassLayout `true` when single-pass rendering is currently enabled.
   * @returns {boolean|void} Return `false` to force the legacy measure-then-render path.
   */
  'modifySinglePassLayout',

  /**
   * Fired while retrieving a column header's value.
   *
   * @since 12.3.0
   * @event Hooks#modifyColumnHeaderValue
   * @param {string} value A column header value.
   * @param {number} visualColumnIndex A visual column index.
   * @param {number} [headerLevel=0] Header level index. Accepts positive (`0` to `n`)
   *                                 and negative (`-1` to `-n`) values. For positive values, `0` points to the
   *                                 topmost header. For negative values, `-1` points to the bottom-most
   *                                 header (the header closest to the cells).
   * @returns {string} The column header value to be updated.
   */
  'modifyColumnHeaderValue',

  /**
   * Fired while retrieving a row header's value.
   *
   * @since 19.0.0
   * @event Hooks#modifyRowHeaderValue
   * @param {string|number} value A row header value.
   * @param {number} visualRowIndex A visual row index.
   * @returns {string|number} The row header value to be used.
   */
  'modifyRowHeaderValue',

  /**
   * Fired by {@link UndoRedo} plugin before the undo action. Contains information about the action that is being undone.
   * This hook is fired when {@link Options#undo} option is enabled.
   *
   * @event Hooks#beforeUndo
   * @param {object} action The action object. Contains information about the action being undone. The `actionType`
   *                        property of the object specifies the type of the action in a String format. (e.g. `'remove_row'`).
   * @returns {*|boolean} If false is returned the action is canceled.
   */
  'beforeUndo',

  /**
   * Fired by {@link UndoRedo} plugin before changing undo stack.
   *
   * @event Hooks#beforeUndoStackChange
   * @since 8.4.0
   * @param {Array} doneActions Stack of actions which may be undone.
   * @param {string} [source] String that identifies source of action
   *                          ([list of all available sources](@/guides/getting-started/events-and-hooks/events-and-hooks.md#definition-for-source-argument)).
   * @returns {*|boolean} If false is returned the action of changing undo stack is canceled.
   */
  'beforeUndoStackChange',

  /**
   * Fired by {@link UndoRedo} plugin after the undo action. Contains information about the action that is being undone.
   * This hook is fired when {@link Options#undo} option is enabled.
   *
   * @event Hooks#afterUndo
   * @param {object} action The action object. Contains information about the action being undone. The `actionType`
   *                        property of the object specifies the type of the action in a String format. (e.g. `'remove_row'`).
   */
  'afterUndo',

  /**
   * Fired by {@link UndoRedo} plugin after changing undo stack.
   *
   * @event Hooks#afterUndoStackChange
   * @since 8.4.0
   * @param {Array} doneActionsBefore Stack of actions which could be undone before performing new action.
   * @param {Array} doneActionsAfter Stack of actions which can be undone after performing new action.
   */
  'afterUndoStackChange',

  /**
   * Fired by {@link UndoRedo} plugin before the redo action. Contains information about the action that is being redone.
   * This hook is fired when {@link Options#undo} option is enabled.
   *
   * @event Hooks#beforeRedo
   * @param {object} action The action object. Contains information about the action being redone. The `actionType`
   *                        property of the object specifies the type of the action in a String format (e.g. `'remove_row'`).
   * @returns {*|boolean} If false is returned the action is canceled.
   */
  'beforeRedo',

  /**
   * Fired by {@link UndoRedo} plugin before changing redo stack.
   *
   * @event Hooks#beforeRedoStackChange
   * @since 8.4.0
   * @param {Array} undoneActions Stack of actions which may be redone.
   */
  'beforeRedoStackChange',

  /**
   * Fired by {@link UndoRedo} plugin after the redo action. Contains information about the action that is being redone.
   * This hook is fired when {@link Options#undo} option is enabled.
   *
   * @event Hooks#afterRedo
   * @param {object} action The action object. Contains information about the action being redone. The `actionType`
   *                        property of the object specifies the type of the action in a String format (e.g. `'remove_row'`).
   */
  'afterRedo',

  /**
   * Fired by {@link UndoRedo} plugin after changing redo stack.
   *
   * @event Hooks#afterRedoStackChange
   * @since 8.4.0
   * @param {Array} undoneActionsBefore Stack of actions which could be redone before performing new action.
   * @param {Array} undoneActionsAfter Stack of actions which can be redone after performing new action.
   */
  'afterRedoStackChange',

  /**
   * Fired while retrieving the row header width.
   *
   * A grid can render more than one row header. Return a single number to give every level the same
   * width, or an array with one entry per level - starting at the grid's edge - to size each on its
   * own. The value passed in follows the same rule, so a handler that widens the incoming width
   * should check for an array before doing arithmetic on it.
   *
   * @event Hooks#modifyRowHeaderWidth
   * @param {number|number[]} rowHeaderWidth Row header width, or one width per row header level.
   */
  'modifyRowHeaderWidth',

  /**
   * Fired when the focus of the selection is being modified (e.g. Moving the focus with the enter/tab keys).
   *
   * With merged cells, `delta` is the plain step. Handsontable then moves the focus in the direction the
   * step leaves, from one merged cell or cell to the next.
   *
   * @since 14.3.0
   * @event Hooks#modifyTransformFocus
   * @param {CellCoords} delta Cell coords object declaring the delta of the new selection relative to the previous one.
   */
  'modifyTransformFocus',

  /**
   * Fired when the start of the selection is being modified (e.g. Moving the selection with the arrow keys).
   *
   * With merged cells, `delta` already steps past the merged cell the selection starts in.
   *
   * @event Hooks#modifyTransformStart
   * @param {CellCoords} delta Cell coords object declaring the delta of the new selection relative to the previous one.
   */
  'modifyTransformStart',

  /**
   * Fired when the end of the selection is being modified (e.g. Moving the selection with the arrow keys).
   *
   * With merged cells, `delta` already moves the end past every merged cell it would stop inside.
   *
   * @event Hooks#modifyTransformEnd
   * @param {CellCoords} delta Cell coords object declaring the delta of the new selection relative to the previous one.
   */
  'modifyTransformEnd',

  /**
   * Fired after the focus of the selection is being modified (e.g. Moving the focus with the enter/tab keys).
   *
   * @since 14.3.0
   * @event Hooks#afterModifyTransformFocus
   * @param {CellCoords} coords Coords of the freshly focused cell.
   * @param {number} rowTransformDir `-1` if trying to focus a cell with a negative row index. `0` otherwise.
   * @param {number} colTransformDir `-1` if trying to focus a cell with a negative column index. `0` otherwise.
   */
  'afterModifyTransformFocus',

  /**
   * Fired after the start of the selection is being modified (e.g. Moving the selection with the arrow keys).
   *
   * @event Hooks#afterModifyTransformStart
   * @param {CellCoords} coords Coords of the freshly selected cell.
   * @param {number} rowTransformDir `-1` if trying to select a cell with a negative row index. `0` otherwise.
   * @param {number} colTransformDir `-1` if trying to select a cell with a negative column index. `0` otherwise.
   */
  'afterModifyTransformStart',

  /**
   * Fired after the end of the selection is being modified (e.g. Moving the selection with the arrow keys).
   *
   * @event Hooks#afterModifyTransformEnd
   * @param {CellCoords} coords Visual coords of the freshly selected cell.
   * @param {number} rowTransformDir `-1` if trying to select a cell with a negative row index. `0` otherwise.
   * @param {number} colTransformDir `-1` if trying to select a cell with a negative column index. `0` otherwise.
   */
  'afterModifyTransformEnd',

  /**
   * Fired inside the `viewportRowCalculatorOverride` method. Allows modifying the row calculator parameters.
   *
   * @event Hooks#afterViewportRowCalculatorOverride
   * @param {object} calc The row calculator.
   */
  'afterViewportRowCalculatorOverride',

  /**
   * Fired inside the `viewportColumnCalculatorOverride` method. Allows modifying the row calculator parameters.
   *
   * @event Hooks#afterViewportColumnCalculatorOverride
   * @param {object} calc The row calculator.
   */
  'afterViewportColumnCalculatorOverride',

  /**
   * Fired after initializing all the plugins.
   * This hook should be added before Handsontable is initialized.
   *
   * This hook runs while `beforeInit` is being dispatched, before Handsontable reads the callbacks
   * from the settings object. An `afterPluginsInitialized` callback passed in the settings object is
   * registered too late, so it never runs. To listen to this hook, register it globally with
   * `Handsontable.hooks.add('afterPluginsInitialized', callback)`.
   *
   * @event Hooks#afterPluginsInitialized
   *
   * @example
   * ```js
   * Handsontable.hooks.add('afterPluginsInitialized', myCallback);
   * ```
   */
  'afterPluginsInitialized',

  /**
   * Fired by {@link HiddenRows} plugin before marking the rows as hidden. Fired only if the {@link Options#hiddenRows} option is enabled.
   * Returning `false` in the callback will prevent the hiding action from completing.
   *
   * @event Hooks#beforeHideRows
   * @param {Array} currentHideConfig Current hide configuration - a list of hidden physical row indexes.
   * @param {Array} destinationHideConfig Destination hide configuration - a list of hidden physical row indexes.
   * @param {boolean} actionPossible `true`, if provided row indexes are valid, `false` otherwise.
   * @returns {undefined|boolean} If the callback returns `false`, the hiding action will not be completed.
   */
  'beforeHideRows',

  /**
   * Fired by {@link HiddenRows} plugin after marking the rows as hidden. Fired only if the {@link Options#hiddenRows} option is enabled.
   *
   * The hook also fires once while Handsontable initializes, before the grid has a view. At that point,
   * {@link Core#getFirstFullyVisibleRow} and the other viewport getters of `Core` return `null`, and
   * {@link AutoRowSize#getFirstVisibleRow} and {@link AutoRowSize#getLastVisibleRow} return `-1`.
   * Methods that need the rendered grid, such as {@link Core#selectCell}, are not available yet.
   *
   * @event Hooks#afterHideRows
   * @param {Array} currentHideConfig Current hide configuration - a list of hidden physical row indexes.
   * @param {Array} destinationHideConfig Destination hide configuration - a list of hidden physical row indexes.
   * @param {boolean} actionPossible `true`, if provided row indexes are valid, `false` otherwise.
   * @param {boolean} stateChanged `true`, if the action affected any non-hidden rows, `false` otherwise.
   */
  'afterHideRows',

  /**
   * Fired by {@link HiddenRows} plugin before marking the rows as not hidden. Fired only if the {@link Options#hiddenRows} option is enabled.
   * Returning `false` in the callback will prevent the row revealing action from completing.
   *
   * @event Hooks#beforeUnhideRows
   * @param {Array} currentHideConfig Current hide configuration - a list of hidden physical row indexes.
   * @param {Array} destinationHideConfig Destination hide configuration - a list of hidden physical row indexes.
   * @param {boolean} actionPossible `true`, if provided row indexes are valid, `false` otherwise.
   * @returns {undefined|boolean} If the callback returns `false`, the revealing action will not be completed.
   */
  'beforeUnhideRows',

  /**
   * Fired by {@link HiddenRows} plugin after marking the rows as not hidden. Fired only if the {@link Options#hiddenRows} option is enabled.
   *
   * @event Hooks#afterUnhideRows
   * @param {Array} currentHideConfig Current hide configuration - a list of hidden physical row indexes.
   * @param {Array} destinationHideConfig Destination hide configuration - a list of hidden physical row indexes.
   * @param {boolean} actionPossible `true`, if provided row indexes are valid, `false` otherwise.
   * @param {boolean} stateChanged `true`, if the action affected any hidden rows, `false` otherwise.
   */
  'afterUnhideRows',

  /**
   * Fired by the {@link RowSelection} plugin before the row selection changes. Fired only if the
   * {@link Options#rowSelection} option is enabled. Returning `false` in the callback cancels the change.
   *
   * The lists hold only the rows whose state really changes. With a server-backed grid (the
   * {@link DataProvider} plugin), the lists hold only the loaded rows: a change that affects only rows
   * on other pages (for example, "select all" while the loaded page is already selected) runs the hook
   * with two empty lists. To read the full selection, call `getServerSelection()`.
   *
   * @since 19.0.0
   * @event Hooks#beforeRowSelectionChange
   * @param {number[]} rowsToSelect Physical indexes of the rows about to be selected.
   * @param {number[]} rowsToDeselect Physical indexes of the rows about to be deselected.
   * @param {string} source What changed the selection: `'checkbox'`, `'headerCheckbox'`, `'click'`,
   * `'keyboard'`, `'api'`, or `'dataChange'`. `'dataChange'` means a write to the bound checkbox column
   * (see {@link Options#rowSelection}) that did not come from editing the cell – for example a paste,
   * an autofill, or a `setDataAtCell()` call.
   * @returns {undefined|boolean} If the callback returns `false`, the selection does not change.
   */
  'beforeRowSelectionChange',

  /**
   * Fired by the {@link RowSelection} plugin after the row selection changes. Fired only if the
   * {@link Options#rowSelection} option is enabled.
   *
   * With a server-backed grid (the {@link DataProvider} plugin), the lists hold only the loaded rows: a
   * change that affects only rows on other pages runs the hook with two empty lists. To read the full
   * selection, call `getServerSelection()`.
   *
   * @since 19.0.0
   * @event Hooks#afterRowSelectionChange
   * @param {number[]} selectedRows Physical indexes of the rows that were selected.
   * @param {number[]} deselectedRows Physical indexes of the rows that were deselected.
   * @param {string} source What changed the selection: `'checkbox'`, `'headerCheckbox'`, `'click'`,
   * `'keyboard'`, `'api'`, or `'dataChange'`. `'dataChange'` means a write to the bound checkbox column
   * (see {@link Options#rowSelection}) that did not come from editing the cell – for example a paste,
   * an autofill, or a `setDataAtCell()` call.
   */
  'afterRowSelectionChange',

  /**
   * Fired by {@link HiddenColumns} plugin before marking the columns as hidden. Fired only if the {@link Options#hiddenColumns} option is enabled.
   * Returning `false` in the callback will prevent the hiding action from completing.
   *
   * @event Hooks#beforeHideColumns
   * @param {Array} currentHideConfig Current hide configuration - a list of hidden physical column indexes.
   * @param {Array} destinationHideConfig Destination hide configuration - a list of hidden physical column indexes.
   * @param {boolean} actionPossible `true`, if the provided column indexes are valid, `false` otherwise.
   * @returns {undefined|boolean} If the callback returns `false`, the hiding action will not be completed.
   */
  'beforeHideColumns',

  /**
   * Fired by {@link HiddenColumns} plugin after marking the columns as hidden. Fired only if the {@link Options#hiddenColumns} option is enabled.
   *
   * The hook also fires once while Handsontable initializes, before the grid has a view. At that point,
   * {@link Core#getFirstFullyVisibleColumn} and the other viewport getters of `Core` return `null`, and
   * {@link AutoColumnSize#getFirstVisibleColumn} and {@link AutoColumnSize#getLastVisibleColumn} return `-1`.
   * Methods that need the rendered grid, such as {@link Core#selectCell}, are not available yet.
   *
   * @event Hooks#afterHideColumns
   * @param {Array} currentHideConfig Current hide configuration - a list of hidden physical column indexes.
   * @param {Array} destinationHideConfig Destination hide configuration - a list of hidden physical column indexes.
   * @param {boolean} actionPossible `true`, if the provided column indexes are valid, `false` otherwise.
   * @param {boolean} stateChanged `true`, if the action affected any non-hidden columns, `false` otherwise.
   */
  'afterHideColumns',

  /**
   * Fired by {@link HiddenColumns} plugin before marking the columns as not hidden. Fired only if the {@link Options#hiddenColumns} option is enabled.
   * Returning `false` in the callback will prevent the column revealing action from completing.
   *
   * @event Hooks#beforeUnhideColumns
   * @param {Array} currentHideConfig Current hide configuration - a list of hidden physical column indexes.
   * @param {Array} destinationHideConfig Destination hide configuration - a list of hidden physical column indexes.
   * @param {boolean} actionPossible `true`, if the provided column indexes are valid, `false` otherwise.
   * @returns {undefined|boolean} If the callback returns `false`, the hiding action will not be completed.
   */
  'beforeUnhideColumns',

  /**
   * Fired by {@link HiddenColumns} plugin after marking the columns as not hidden. Fired only if the {@link Options#hiddenColumns} option is enabled.
   *
   * @event Hooks#afterUnhideColumns
   * @param {Array} currentHideConfig Current hide configuration - a list of hidden physical column indexes.
   * @param {Array} destinationHideConfig Destination hide configuration - a list of hidden physical column indexes.
   * @param {boolean} actionPossible `true`, if the provided column indexes are valid, `false` otherwise.
   * @param {boolean} stateChanged `true`, if the action affected any hidden columns, `false` otherwise.
   */
  'afterUnhideColumns',

  /**
   * Fired by {@link TrimRows} plugin before trimming rows. This hook is fired when {@link Options#trimRows} option is enabled.
   *
   * @event Hooks#beforeTrimRow
   * @param {Array} currentTrimConfig Current trim configuration - a list of trimmed physical row indexes.
   * @param {Array} destinationTrimConfig Destination trim configuration - a list of trimmed physical row indexes.
   * @param {boolean} actionPossible `true`, if all of the row indexes are withing the bounds of the table, `false` otherwise.
   * @returns {undefined|boolean} If the callback returns `false`, the trimming action will not be completed.
   */
  'beforeTrimRow',

  /**
   * Fired by {@link TrimRows} plugin after trimming rows. This hook is fired when {@link Options#trimRows} option is enabled.
   *
   * @event Hooks#afterTrimRow
   * @param {Array} currentTrimConfig Current trim configuration - a list of trimmed physical row indexes.
   * @param {Array} destinationTrimConfig Destination trim configuration - a list of trimmed physical row indexes.
   * @param {boolean} actionPossible `true`, if all of the row indexes are withing the bounds of the table, `false` otherwise.
   * @param {boolean} stateChanged `true`, if the action affected any non-trimmed rows, `false` otherwise.
   * @returns {undefined|boolean} If the callback returns `false`, the trimming action will not be completed.
   */
  'afterTrimRow',

  /**
   * Fired by {@link TrimRows} plugin before untrimming rows. This hook is fired when {@link Options#trimRows} option is enabled.
   *
   * @event Hooks#beforeUntrimRow
   * @param {Array} currentTrimConfig Current trim configuration - a list of trimmed physical row indexes.
   * @param {Array} destinationTrimConfig Destination trim configuration - a list of trimmed physical row indexes.
   * @param {boolean} actionPossible `true`, if all of the row indexes are withing the bounds of the table, `false` otherwise.
   * @returns {undefined|boolean} If the callback returns `false`, the untrimming action will not be completed.
   */
  'beforeUntrimRow',

  /**
   * Fired by {@link TrimRows} plugin after untrimming rows. This hook is fired when {@link Options#trimRows} option is enabled.
   *
   * @event Hooks#afterUntrimRow
   * @param {Array} currentTrimConfig Current trim configuration - a list of trimmed physical row indexes.
   * @param {Array} destinationTrimConfig Destination trim configuration - a list of trimmed physical row indexes.
   * @param {boolean} actionPossible `true`, if all of the row indexes are withing the bounds of the table, `false` otherwise.
   * @param {boolean} stateChanged `true`, if the action affected any trimmed rows, `false` otherwise.
   * @returns {undefined|boolean} If the callback returns `false`, the untrimming action will not be completed.
   */
  'afterUntrimRow',

  /**
   * Fired by {@link DropdownMenu} plugin before opening the dropdown menu. This hook is fired when {@link Options#dropdownMenu}
   * option is enabled.
   *
   * @event Hooks#beforeDropdownMenuShow
   * @param {DropdownMenu} dropdownMenu The `DropdownMenu` instance.
   */
  'beforeDropdownMenuShow',

  /**
   * Fired by {@link DropdownMenu} plugin after opening the dropdown menu. This hook is fired when {@link Options#dropdownMenu}
   * option is enabled.
   *
   * @event Hooks#afterDropdownMenuShow
   * @param {DropdownMenu} dropdownMenu The `DropdownMenu` instance.
   */
  'afterDropdownMenuShow',

  /**
   * Fired by {@link DropdownMenu} plugin after hiding the dropdown menu. This hook is fired when {@link Options#dropdownMenu}
   * option is enabled.
   *
   * @event Hooks#afterDropdownMenuHide
   * @param {DropdownMenu} instance The `DropdownMenu` instance.
   */
  'afterDropdownMenuHide',

  /**
   * Fired by {@link NestedRows} plugin before adding a children to the `NestedRows` structure. This hook is fired when
   * {@link Options#nestedRows} option is enabled.
   *
   * @event Hooks#beforeAddChild
   * @param {object} parent The parent object.
   * @param {object|undefined} element The element added as a child. If `undefined`, a blank child was added.
   * @param {number|undefined} index The index within the parent where the new child was added. If `undefined`, the element was added as the last child.
   */
  'beforeAddChild',

  /**
   * Fired by {@link NestedRows} plugin after adding a children to the `NestedRows` structure. This hook is fired when
   * {@link Options#nestedRows} option is enabled.
   *
   * @event Hooks#afterAddChild
   * @param {object} parent The parent object.
   * @param {object|undefined} element The element added as a child. If `undefined`, a blank child was added.
   * @param {number|undefined} index The index within the parent where the new child was added. If `undefined`, the element was added as the last child.
   */
  'afterAddChild',

  /**
   * Fired by {@link NestedRows} plugin before detaching a child from its parent. This hook is fired when
   * {@link Options#nestedRows} option is enabled.
   *
   * @event Hooks#beforeDetachChild
   * @param {object} parent An object representing the parent from which the element is to be detached.
   * @param {object} element The detached element.
   * @param {string} [source] String that identifies source of hook call. It is `'NestedRows'` for a detach made
   *                          through the plugin, and `'UndoRedo.redo'` when the {@link UndoRedo} plugin replays one
   *                          ([list of all available sources](@/guides/getting-started/events-and-hooks/events-and-hooks.md#definition-for-source-argument)).
   */
  'beforeDetachChild',

  /**
   * Fired by {@link NestedRows} plugin after detaching a child from its parent. This hook is fired when
   * {@link Options#nestedRows} option is enabled.
   *
   * @event Hooks#afterDetachChild
   * @param {object} parent An object representing the parent from which the element was detached.
   * @param {object} element The detached element.
   * @param {number} finalElementPosition The final row index of the detached element.
   * @param {string} [source] String that identifies source of hook call. It is `'NestedRows'` for a detach made
   *                          through the plugin, and `'UndoRedo.redo'` when the {@link UndoRedo} plugin replays one
   *                          ([list of all available sources](@/guides/getting-started/events-and-hooks/events-and-hooks.md#definition-for-source-argument)).
   */
  'afterDetachChild',

  /**
   * Fired before the editor is opened and rendered.
   *
   * @since 14.2.0
   * @event Hooks#beforeBeginEditing
   * @param {number} row Visual row index of the edited cell.
   * @param {number} column Visual column index of the edited cell.
   * @param {*} initialValue The initial editor value.
   * @param {MouseEvent | KeyboardEvent} event The event which was responsible for opening the editor.
   * @param {boolean} fullEditMode `true` if the editor is opened in full edit mode, `false` otherwise.
   * Editor opened in full edit mode does not close after pressing Arrow keys.
   * @returns {boolean | undefined} If the callback returns `false,` the editor won't be opened after
   * the mouse double click or after pressing the <kbd>**Enter**</kbd> key. Returning `undefined` (or other value
   * than boolean) will result in default behavior, which disallows opening an editor for non-contiguous
   * selection (while pressing <kbd>**Ctrl**</kbd>/<kbd>**Cmd**</kbd>) and for multiple selected cells (while pressing <kbd>**Shift**</kbd>).
   * Returning `true` removes those restrictions.
   */
  'beforeBeginEditing',

  /**
   * Fired by {@link Dialog} plugin after hiding the dialog. This hook is fired when {@link Options#dialog}
   * option is enabled.
   *
   * @since 16.1.0
   * @event Hooks#afterDialogHide
   */
  'afterDialogHide',

  /**
   * Fired by {@link Dialog} plugin after showing the dialog. This hook is fired when {@link Options#dialog}
   * option is enabled.
   *
   * @since 16.1.0
   * @event Hooks#afterDialogShow
   */
  'afterDialogShow',

  /**
   * Fired by {@link Dialog} plugin before hiding the dialog. This hook is fired when {@link Options#dialog}
   * option is enabled.
   *
   * @since 16.1.0
   * @event Hooks#beforeDialogHide
   */
  'beforeDialogHide',

  /**
   * Fired by {@link Dialog} plugin before showing the dialog. This hook is fired when {@link Options#dialog}
   * option is enabled.
   *
   * @since 16.1.0
   * @event Hooks#beforeDialogShow
   */
  'beforeDialogShow',

  /**
   * Fired by {@link Dialog} plugin when the user presses <kbd>**Shift**</kbd>+<kbd>**Tab**</kbd> while focus is
   * inside the open dialog. This hook is fired when {@link Options#dialog} option is enabled.
   *
   * The hook runs once per key press, after the focus moved. It receives no arguments.
   * To find out which element has the focus, read `document.activeElement` in the callback.
   *
   * While the dialog offers a keyboard exit (it has a focusable element, or its `closable` setting is `true`),
   * the focus stays inside it. A press on the first element moves the focus to the last element,
   * and the hook sees the focus at that other end.
   *
   * @since 16.1.0
   * @event Hooks#dialogFocusPreviousElement
   */
  'dialogFocusPreviousElement',

  /**
   * Fired by {@link Dialog} plugin when the user presses <kbd>**Tab**</kbd> while focus is inside the open dialog.
   * This hook is fired when {@link Options#dialog} option is enabled.
   *
   * The hook runs once per key press, after the focus moved. It receives no arguments.
   * To find out which element has the focus, read `document.activeElement` in the callback.
   *
   * While the dialog offers a keyboard exit (it has a focusable element, or its `closable` setting is `true`),
   * the focus stays inside it. A press on the last element moves the focus to the first element,
   * and the hook sees the focus at that other end.
   *
   * @since 16.1.0
   * @event Hooks#dialogFocusNextElement
   */
  'dialogFocusNextElement',

  /**
   * Fired by {@link Dialog} plugin when the focus is set. This hook is fired when {@link Options#dialog}
   * option is enabled.
   *
   * @since 16.1.0
   * @event Hooks#afterDialogFocus
   * @param {'tab_from_above' | 'tab_from_below' | 'click' | 'show'} focusSource The source of the focus.
   */
  'afterDialogFocus',

  /**
   * Fired by {@link Loading} plugin before showing the loading indicator. This hook is fired when {@link Options#loading}
   * option is enabled. The callback can return `false` to prevent the loading indicator from being shown.
   *
   * @since 16.1.0
   * @event Hooks#beforeLoadingShow
   * @returns {boolean | undefined} If returns `false`, the action will be skipped.
   */
  'beforeLoadingShow',

  /**
   * Fired by {@link Loading} plugin after showing the loading indicator. This hook is fired when {@link Options#loading}
   * option is enabled.
   *
   * @since 16.1.0
   * @event Hooks#afterLoadingShow
   */
  'afterLoadingShow',

  /**
   * Fired by {@link Loading} plugin before hiding the loading indicator. This hook is fired when {@link Options#loading}
   * option is enabled.
   *
   * It fires only for a hide that {@link Loading#hide} makes. A hide made through the {@link Dialog} plugin
   * ({@link Dialog#hide}, the **Escape** key on a closable dialog, or a dialog shown over the loading indicator) cannot
   * be skipped, so this hook does not fire for it, while {@link Hooks#afterLoadingHide} does.
   *
   * @since 16.1.0
   * @event Hooks#beforeLoadingHide
   * @returns {boolean | undefined} If returns `false`, the action will be skipped.
   */
  'beforeLoadingHide',

  /**
   * Fired by {@link Loading} plugin after hiding the loading indicator. This hook is fired when {@link Options#loading}
   * option is enabled.
   *
   * It also fires when the loading indicator goes away through the {@link Dialog} plugin: {@link Dialog#hide}, the
   * **Escape** key on a closable dialog, or a dialog shown over the loading indicator. {@link Hooks#beforeLoadingHide}
   * does not fire in those cases.
   *
   * @since 16.1.0
   * @event Hooks#afterLoadingHide
   */
  'afterLoadingHide',

  /**
   * Fired by {@link EmptyDataState} plugin before showing the empty data state overlay. This hook is fired when {@link Options#emptyDataState}
   * option is enabled.
   *
   * @since 16.2.0
   * @event Hooks#beforeEmptyDataStateShow
   */
  'beforeEmptyDataStateShow',

  /**
   * Fired by {@link EmptyDataState} plugin after showing the empty data state overlay. This hook is fired when {@link Options#emptyDataState}
   * option is enabled.
   *
   * @since 16.2.0
   * @event Hooks#afterEmptyDataStateShow
   */
  'afterEmptyDataStateShow',

  /**
   * Fired by {@link EmptyDataState} plugin before hiding the empty data state overlay. This hook is fired when {@link Options#emptyDataState}
   * option is enabled.
   *
   * @since 16.2.0
   * @event Hooks#beforeEmptyDataStateHide
   */
  'beforeEmptyDataStateHide',

  /**
   * Fired by {@link EmptyDataState} plugin after hiding the empty data state overlay. This hook is fired when {@link Options#emptyDataState}
   * option is enabled.
   *
   * @since 16.2.0
   * @event Hooks#afterEmptyDataStateHide
   */
  'afterEmptyDataStateHide',

  /**
   * Fired by {@link Notification} plugin before a toast is shown or enqueued. This hook is fired when {@link Options#notification}
   * option is enabled. Return `false` to cancel {@link Notification#showMessage} (no id returned, nothing enqueued).
   * Queued toasts already passed this hook once when {@link Notification#showMessage} ran; it is not fired again when a slot opens.
   *
   * @since 17.1.0
   * @event Hooks#beforeNotificationShow
   * @param {object} options Normalized toast options including `id`, `variant`, `message`, `duration`, `position`, `closable`, and `actions`.
   * @returns {boolean | undefined} If returns `false`, the toast is not shown and not queued.
   */
  'beforeNotificationShow',

  /**
   * Fired by {@link Notification} plugin after a toast is shown.
   *
   * @since 17.1.0
   * @event Hooks#afterNotificationShow
   * @param {string} id Toast id.
   * @param {object} options Normalized toast options.
   */
  'afterNotificationShow',

  /**
   * Fired by {@link Notification} plugin before a toast is hidden. Return `false` to keep it visible.
   * Timed toasts keep their auto-dismiss countdown; if the hide was triggered because the countdown
   * reached zero, the countdown restarts from the configured duration.
   *
   * @since 17.1.0
   * @event Hooks#beforeNotificationHide
   * @param {string} id Toast id.
   * @returns {boolean | undefined} If returns `false`, the toast stays visible.
   */
  'beforeNotificationHide',

  /**
   * Fired by {@link Notification} plugin after a toast is hidden.
   *
   * @since 17.1.0
   * @event Hooks#afterNotificationHide
   * @param {string} id Toast id.
   */
  'afterNotificationHide',

  /**
   * Fired after the editor is opened and rendered.
   *
   * @event Hooks#afterBeginEditing
   * @param {number} row Visual row index of the edited cell.
   * @param {number} column Visual column index of the edited cell.
   */
  'afterBeginEditing',

  /**
   * Fired by {@link MergeCells} plugin before cell merging. This hook is fired when {@link Options#mergeCells}
   * option is enabled.
   *
   * The hook is fired only for a merge that the plugin applies. A merge that the plugin refuses – for example,
   * one that overlaps an existing merged cell – doesn't fire it. The plugin checks for the overlap before it
   * fires the hook, so a listener can't make room for a merge by unmerging the merged cell it overlaps.
   *
   * @event Hooks#beforeMergeCells
   * @param {CellRange} cellRange Selection cell range.
   * @param {boolean} [auto=false] `true` if called automatically by the plugin.
   */
  'beforeMergeCells',

  /**
   * Fired by {@link MergeCells} plugin after cell merging. This hook is fired when {@link Options#mergeCells}
   * option is enabled.
   *
   * @event Hooks#afterMergeCells
   * @param {CellRange} cellRange Selection cell range.
   * @param {object} mergeParent The parent collection of the provided cell range.
   * @param {boolean} [auto=false] `true` if called automatically by the plugin.
   */
  'afterMergeCells',

  /**
   * Fired by {@link MergeCells} plugin before unmerging the cells. This hook is fired when {@link Options#mergeCells}
   * option is enabled.
   *
   * @event Hooks#beforeUnmergeCells
   * @param {CellRange} cellRange Selection cell range.
   * @param {boolean} [auto=false] `true` if called automatically by the plugin.
   */
  'beforeUnmergeCells',

  /**
   * Fired by {@link MergeCells} plugin after unmerging the cells. This hook is fired when {@link Options#mergeCells}
   * option is enabled.
   *
   * @event Hooks#afterUnmergeCells
   * @param {CellRange} cellRange Selection cell range.
   * @param {boolean} [auto=false] `true` if called automatically by the plugin.
   */
  'afterUnmergeCells',

  /**
   * Fired after the table was switched into listening mode. This allows Handsontable to capture keyboard events and
   * respond in the right way.
   *
   * @event Hooks#afterListen
   */
  'afterListen',

  /**
   * Fired after the table was switched off from the listening mode. This makes the Handsontable inert for any
   * keyboard events.
   *
   * @event Hooks#afterUnlisten
   */
  'afterUnlisten',

  /**
   * Fired after the window was resized or the size of the Handsontable root element was changed. A
   * re-measure after a web font loads does not fire it (see [`afterFontsLoad`](#afterfontsload)).
   *
   * @event Hooks#afterRefreshDimensions
   * @param {{ width: number, height: number }} previousDimensions Previous dimensions of the container.
   * @param {{ width: number, height: number }} currentDimensions Current dimensions of the container.
   * @param {boolean} stateChanged `true`, if the container was re-render, `false` otherwise.
   */
  'afterRefreshDimensions',

  /**
   * Cancellable hook, called after resizing a window or after detecting size change of the
   * Handsontable root element, but before redrawing a table. A re-measure after a web font loads does not
   * fire it (see [`afterFontsLoad`](#afterfontsload)), so returning `false` does not stop that re-measure.
   *
   * @event Hooks#beforeRefreshDimensions
   * @param {{ width: number, height: number }} previousDimensions Previous dimensions of the container.
   * @param {{ width: number, height: number }} currentDimensions Current dimensions of the container.
   * @param {boolean} actionPossible `true`, if current and previous dimensions are different, `false` otherwise.
   * @returns {undefined|boolean} If the callback returns `false`, the refresh action will not be completed.
   */
  'beforeRefreshDimensions',

  /**
   * Fired by {@link CollapsibleColumns} plugin before columns collapse. This hook is fired when {@link Options#collapsibleColumns} option is enabled.
   *
   * @event Hooks#beforeColumnCollapse
   * @since 8.0.0
   * @param {Array} currentCollapsedColumns Current collapsible configuration - a list of collapsible physical column indexes.
   * @param {Array} destinationCollapsedColumns Destination collapsible configuration - a list of collapsible physical column indexes.
   * @param {boolean} collapsePossible `true`, if all of the column indexes are withing the bounds of the collapsed sections, `false` otherwise.
   * @returns {undefined|boolean} If the callback returns `false`, the collapsing action will not be completed.
   */
  'beforeColumnCollapse',

  /**
   * Fired by {@link CollapsibleColumns} plugin before columns collapse. This hook is fired when {@link Options#collapsibleColumns} option is enabled.
   *
   * @event Hooks#afterColumnCollapse
   * @since 8.0.0
   * @param {Array} currentCollapsedColumns Current collapsible configuration - a list of collapsible physical column indexes.
   * @param {Array} destinationCollapsedColumns Destination collapsible configuration - a list of collapsible physical column indexes.
   * @param {boolean} collapsePossible `true`, if all of the column indexes are withing the bounds of the collapsed sections, `false` otherwise.
   * @param {boolean} successfullyCollapsed `true`, if the action affected any non-collapsible column, `false` otherwise.
   */
  'afterColumnCollapse',

  /**
   * Fired by {@link CollapsibleColumns} plugin before columns expand. This hook is fired when {@link Options#collapsibleColumns} option is enabled.
   *
   * @event Hooks#beforeColumnExpand
   * @since 8.0.0
   * @param {Array} currentCollapsedColumns Current collapsible configuration - a list of collapsible physical column indexes.
   * @param {Array} destinationCollapsedColumns Destination collapsible configuration - a list of collapsible physical column indexes.
   * @param {boolean} expandPossible `true`, if all of the column indexes are withing the bounds of the collapsed sections, `false` otherwise.
   * @returns {undefined|boolean} If the callback returns `false`, the expanding action will not be completed.
   */
  'beforeColumnExpand',

  /**
   * Fired by {@link CollapsibleColumns} plugin before columns expand. This hook is fired when {@link Options#collapsibleColumns} option is enabled.
   *
   * @event Hooks#afterColumnExpand
   * @since 8.0.0
   * @param {Array} currentCollapsedColumns Current collapsible configuration - a list of collapsible physical column indexes.
   * @param {Array} destinationCollapsedColumns Destination collapsible configuration - a list of collapsible physical column indexes.
   * @param {boolean} expandPossible `true`, if all of the column indexes are withing the bounds of the collapsed sections, `false` otherwise.
   * @param {boolean} successfullyExpanded `true`, if the action affected any non-collapsible column, `false` otherwise.
   */
  'afterColumnExpand',

  /**
   * Fired by {@link AutoColumnSize} plugin within SampleGenerator utility.
   *
   * @event Hooks#modifyAutoColumnSizeSeed
   * @since 8.4.0
   * @param {string|undefined} seed Seed ID, unique name to categorize samples.
   * @param {object} cellProperties Object containing the cell properties.
   * @param {*} cellValue Value of the cell.
   */
  'modifyAutoColumnSizeSeed',
];

/**
 * The list of the hooks which are removed from the API. The warning message is printed out in
 * the developer console when the hook is used.
 *
 * The Map key is represented by hook name and its value points to the Handsontable version
 * in which it was removed.
 *
 * @type {Map<string, string>}
 */
export const REMOVED_HOOKS = new Map([
  ['modifyRow', '8.0.0'],
  ['modifyCol', '8.0.0'],
  ['unmodifyRow', '8.0.0'],
  ['unmodifyCol', '8.0.0'],
  ['skipLengthCache', '8.0.0'],
  ['hiddenColumn', '8.0.0'],
  ['hiddenRow', '8.0.0'],
  ['persistentStateSave', '17.0.0'],
  ['persistentStateLoad', '17.0.0'],
  ['persistentStateReset', '17.0.0'],
]);

/**
 * The list of the hooks which are deprecated. The warning message is printed out in
 * the developer console when the hook is used.
 *
 * The Map key is represented by hook name and its value keeps message which whould be
 * printed out when the hook is used.
 *
 * Usage:
 * ```js
 * ...
 * New Map([
 *   ['beforeColumnExpand', 'The plugin hook "beforeColumnExpand" is deprecated. Use "beforeColumnExpand2" instead.'],
 * ])
 * ...
 * ```
 *
 *
 * @type {Map<string, string>}
 */
export const DEPRECATED_HOOKS = new Map<string, string>([
]);
