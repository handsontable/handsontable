import { isEmpty } from '../../helpers/mixed';
import { hasOwnProperty, isObjectEqual } from '../../helpers/object';
import type { HotInstance } from '../../core/types';

/**
 * Reads a column's default value out of the data schema.
 *
 * A column bound to a nested property (`{ data: 'meta.active' }`) has a dot-separated
 * `colToProp()`, and the cell behind it is read by walking that path. The schema default has to
 * be read the same way, or the two are not comparable: a flat `schema[prop]` lookup resolves to
 * `undefined`, so a spare row holding nothing but schema defaults never counts as empty and
 * `minSpareRows` appends a fresh batch of rows on every change (GH #5069).
 *
 * The value under comparison comes from `Core#getDataAtCell` -> `DataMap#get`, so this mirrors
 * that reader's precedence exactly: **an own key wins over the walk**, even a literal dotted one,
 * and even while `dataDotNotation` is on. Reading a dotted prop as a path unconditionally breaks
 * `dataSchema: { 'meta.active': false }`, where the value side resolves the literal key and only
 * the default side would walk — reintroducing the very growth this helper exists to stop.
 *
 * The walk is confined to an explicit `dataSchema`. Without one, `Core#getSchema` returns the
 * duck-schema, and resolving a dotted path inside it would newly report a row whose nested object
 * holds only `null` leaves as empty — a behavior change for grids that never set `dataSchema`,
 * and outside this fix's scope.
 *
 * Unlike `getProperty()`, a path that runs into `null` resolves to `undefined` rather than
 * throwing, because a schema may stop short of the depth a column asks for.
 *
 * A function `columns[].data` accessor is read flat, so it resolves to `undefined` — the schema
 * is a plain template and no accessor is applied to it. That matches the behavior before this
 * helper existed; such a column is never treated as holding its default.
 *
 * @param {object|Array} schema The data schema, as returned by `Core#getSchema`.
 * @param {string|number} prop Column property, or a physical column index.
 * @param {boolean|undefined} dataDotNotation Whether a dotted property is a path or a literal
 *   key. Read for truthiness, matching how `DataMap#get` reads the same setting.
 * @param {boolean} hasExplicitSchema Whether a `dataSchema` was configured.
 * @returns {*} The schema default, or `undefined` when the path resolves to nothing.
 */
function getSchemaDefault(
  schema: Record<string | number, unknown>,
  prop: string | number,
  dataDotNotation: boolean | undefined,
  hasExplicitSchema: boolean
): unknown {
  // An own key wins, exactly as in `DataMap#get`, so a literal dotted key resolves here too.
  if (hasOwnProperty(schema, prop)) {
    return schema[prop];
  }

  if (!hasExplicitSchema || !dataDotNotation || typeof prop !== 'string' || prop.indexOf('.') === -1) {
    return schema[prop];
  }

  let result: unknown = schema;

  for (const name of prop.split('.')) {
    if (result === null || result === undefined) {
      return undefined;
    }

    // The nullish check above is the narrowing; `isObject()` is not a type guard, so there is no
    // predicate to narrow `unknown` to something indexable. Same shape as `getProperty()`.
    result = (result as Record<string, unknown>)[name];
  }

  return result;
}

/**
 * Tells whether a non-empty cell value is the default its column has in the data schema.
 *
 * An object value is compared structurally. Any other value counts only when a `dataSchema` was
 * configured, because the duck-typed schema holds no defaults to compare against.
 *
 * @param {*} value The cell value.
 * @param {*} schemaDefault The schema default of the column.
 * @param {boolean} hasExplicitSchema Whether a `dataSchema` was configured.
 * @returns {boolean}
 */
function isSchemaDefault(value: unknown, schemaDefault: unknown, hasExplicitSchema: boolean): boolean {
  if (typeof value === 'object') {
    return isObjectEqual(schemaDefault, value);
  }

  return hasExplicitSchema && schemaDefault === value;
}

/**
 * Reads the schema that a row was created from. A `dataSchema` function builds each new row from
 * the row's index, so the defaults of one row can differ from another's and from the no-argument
 * call `getSchema()` makes. A row that moved since it was created reads as holding no defaults.
 *
 * @param {Handsontable} hot The Handsontable instance.
 * @param {Function|object} dataSchema The `dataSchema` setting.
 * @param {number} visualRow Visual row index.
 * @returns {object|undefined} The row's schema, or `undefined` for a `dataSchema` that is not a function.
 */
function getRowSchema(
  hot: HotInstance,
  dataSchema: unknown,
  visualRow: number
): Record<string | number, unknown> | undefined {
  if (typeof dataSchema !== 'function') {
    return undefined;
  }

  return dataSchema(hot.toPhysicalRow(visualRow)) as Record<string | number, unknown>;
}

/**
 * @alias Options
 * @class Options
 * @description
 *
 * [Setting options](@/guides/configuration/configuration-options/configuration-options.md) let you heavily customize your Handsontable instance. For example, you can:
 *
 * - Enable and disable built-in features
 * - Enable and configure additional [plugins](@/api/plugins.md)
 * - Personalize Handsontable DataGrid's look
 * - Adjust Handsontable's behavior
 * - Implement your own custom features
 *
 * ::: only-for javascript
 *
 * To apply [configuration options](@/guides/configuration/configuration-options/configuration-options.md), pass them as
 * a second argument of the [Handsontable constructor](@/guides/getting-started/installation/installation.md#initialize-handsontable),
 * using the [object literal notation](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Object_initializer):
 *
 * Read more on the [Setting options](@/guides/configuration/configuration-options/configuration-options.md) page.
 *
 * ```js
 * const container = document.getElementById('example');
 *
 * const hot = new Handsontable(container, {
 *   // configuration options, in the object literal notation
 *   // licenseKey: 'your-license-key', // get a key at https://handsontable.com/pricing/
 *   data: [
 *     ['A1', 'B1', 'C1', 'D1', 'E1'],
 *     ['A2', 'B2', 'C2', 'D2', 'E2'],
 *     ['A3', 'B3', 'C3', 'D3', 'E3'],
 *     ['A4', 'B4', 'C4', 'D4', 'E4'],
 *     ['A5', 'B5', 'C5', 'D5', 'E5'],
 *   ],
 *   width: 400,
 *   height: 300,
 *   colHeaders: true,
 *   rowHeaders: true,
 *   customBorders: true,
 *   dropdownMenu: true,
 *   multiColumnSorting: true,
 *   filters: true,
 *   manualRowMove: true,
 * });
 * ```
 * :::
 *
 * ::: only-for react
 *
 * To apply configuration options, pass them as individual props
 * of the [`HotTable`](@/guides/getting-started/installation/installation.md#_4-use-the-hottable-component)
 * or [`HotColumn`](@/guides/columns/react-hot-column/react-hot-column.md) components.
 *
 * Read more on the [Setting options](@/guides/configuration/configuration-options/configuration-options.md) page.
 *
 * ```jsx
 * <HotTable
 *   // configuration options, in the object literal notation
 *   // licenseKey="your-license-key" // get a key at https://handsontable.com/pricing/
 *   data={[
 *     ['A1', 'B1', 'C1', 'D1', 'E1'],
 *     ['A2', 'B2', 'C2', 'D2', 'E2'],
 *     ['A3', 'B3', 'C3', 'D3', 'E3'],
 *     ['A4', 'B4', 'C4', 'D4', 'E4'],
 *     ['A5', 'B5', 'C5', 'D5', 'E5'],
 *   ]}
 *   width={400}
 *   height={300}
 *   colHeaders={true}
 *   rowHeaders={true}
 *   customBorders={true}
 *   dropdownMenu={true}
 *   multiColumnSorting={true}
 *   filters={true}
 *   manualRowMove={true}
 * />
 * ```
 * :::
 *
 * ::: only-for angular
 * ```ts
 * settings = {
 *   data: [
 *     ["A1", "B1", "C1", "D1", "E1"],
 *     ["A2", "B2", "C2", "D2", "E2"],
 *     ["A3", "B3", "C3", "D3", "E3"],
 *     ["A4", "B4", "C4", "D4", "E4"],
 *     ["A5", "B5", "C5", "D5", "E5"],
 *   ],
 *   width: 400,
 *   height: 300,
 *   colHeaders: true,
 *   rowHeaders: true,
 *   customBorders: true,
 *   dropdownMenu: true,
 *   multiColumnSorting: true,
 *   filters: true,
 *   manualRowMove: true,
 * };
 * ```
 *
 * ```html
 * <hot-table [settings]="settings" />
 * ```
 * :::
 *
 * Depending on your needs, you can apply [configuration options](@/api/options.md) to different elements of your grid:
 * - [The entire grid](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options)
 * - [Individual columns](@/guides/configuration/configuration-options/configuration-options.md#set-column-options)
 * - [Individual rows](@/guides/configuration/configuration-options/configuration-options.md#set-row-options)
 * - [Individual cells](@/guides/configuration/configuration-options/configuration-options.md#set-cell-options)
 * - [Individual grid elements, based on any logic you implement](@/guides/configuration/configuration-options/configuration-options.md#implement-custom-logic)
 *
 * Read more:
 * - [Setting options](@/guides/configuration/configuration-options/configuration-options.md)
 */
export default (): Record<string, unknown> => {
  return {

    /**
     * Information on which of the meta properties were added automatically.
     * For example: setting the `renderer` property directly won't extend the `_automaticallyAssignedMetaProps`
     * entry, but setting a `type` will modify it to `Set(3) {'renderer', 'editor', 'validator', ...}`.
     *
     * @private
     * @type {Set}
     * @default undefined
     */
    _automaticallyAssignedMetaProps: undefined,

    /**
     * Information on which of the cell meta properties were set imperatively through `setCellMeta`
     * (for example, by the user or by the context menu). These properties are preserved across
     * `updateSettings` calls. Such a write wins over a `cell` option value the same key carried before -
     * unless the call restates `cell`, which is applied last and wins over everything.
     *
     * @private
     * @type {Set}
     * @default undefined
     */
    _userDefinedMetaProps: undefined,

    /**
     * Information on which of the cell meta properties were applied from the declarative `cell` option.
     * These properties are replayed across the cache reset that `updateSettings` performs, unless the call
     * restates `cell` – restating it replaces every previously declared entry.
     *
     * Declarative writes a plugin makes through `Core#_setCellMetaDeclarative` are deliberately not tracked
     * here: those plugins re-apply their meta from their own configuration after every update and rely on
     * the reset dropping it.
     *
     * @private
     * @type {Set}
     * @default undefined
     */
    _cellOptionMetaProps: undefined,

    /**
     * Information on which cell meta properties were set through `setCellMeta` – imperatively (user,
     * context menu) and declaratively alike, whatever the origin bucket. Unlike values derived on demand by
     * `getCellMeta` (the cascade, the `cells` function, `type` expansion), these are not rebuilt on
     * access, so the viewport-eviction pass keeps any cell whose set is non-empty.
     *
     * @private
     * @type {Set}
     * @default undefined
     */
    _persistedMetaProps: undefined,

    /**
     * The `activeHeaderClassName` option lets you add a CSS class name
     * to every currently-active, currently-selected header (when a whole column or row is selected).
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * Read more:
     * - [`currentRowClassName`](#currentRowClassName)
     * - [`currentColClassName`](#currentColClassName)
     * - [`currentHeaderClassName`](#currentHeaderClassName)
     * - [`invalidCellClassName`](#invalidCellClassName)
     * - [`readOnlyCellClassName`](#readOnlyCellClassName)
     * - [`commentedCellClassName`](#commentedCellClassName)
     * - [`noWordWrapClassName`](#noWordWrapClassName)
     * - [`TableClassName`](#TableClassName)
     * - [`className`](#className)
     *
     * @memberof Options#
     * @type {string}
     * @since 0.38.2
     * @default 'ht__active_highlight'
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // add an `ht__active_highlight` CSS class name
     * // to every currently-active, currently-selected header
     * activeHeaderClassName: 'ht__active_highlight',
     * ```
     */
    activeHeaderClassName: 'ht__active_highlight',

    /**
     * The `allowEmpty` option determines whether Handsontable accepts the following values:
     * - `null`
     * - `undefined`
     * - `''`
     *
     * You can set the `allowEmpty` option to one of the following:
     *
     * | Setting          | Description                                                                                                                          |
     * | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
     * | `true` (default) | - Accept `null`, `undefined` and `''` values<br>- Mark cells that contain `null`, `undefined` or `''` values as `valid`              |
     * | `false`          | - Don't accept `null`, `undefined` and `''` values<br>- Mark cells that contain `null`, `undefined` or `''` values with as `invalid` |
     *
     * ::: tip
     * The [`allowEmpty`](#allowempty) option only takes effect when the cell has a [`validator`](#validator).
     * You can set a validator directly, or use a [`type`](#type) that comes with a built-in validator,
     * such as `numeric`, `date`, `time`, `autocomplete`, `dropdown`, or `multiSelect`.
     * Types without a built-in validator, such as `text`, `checkbox`, `password`, and `handsontable`,
     * ignore the `allowEmpty` option unless you also set a `validator`.
     * :::
     *
     * This option can be set at any level of the [cascading configuration](@/guides/configuration/configuration-options/configuration-options.md#cascading-configuration):
     * the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options), the [`columns`](#columns) level, the [`cells`](#cells) level, and the [`cell`](#cell) level.
     *
     * @memberof Options#
     * @type {boolean}
     * @default true
     * @category Core
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * // allow empty values in each cell of the entire grid
     * allowEmpty: true,
     *
     * // or
     * columns: [
     *   {
     *     type: 'date',
     *     dateFormat: { day: '2-digit', month: '2-digit', year: 'numeric' },
     *     // allow empty values in each cell of the 'date' column
     *     allowEmpty: true
     *   }
     * ],
     *
     * // or, using the `cells` option
     * cells(row, col) {
     *   if (col === 2) {
     *     return { allowEmpty: false };
     *   }
     * },
     * ```
     */
    allowEmpty: true,

    /**
     * The `allowHtml` option configures whether [`autocomplete`](@/guides/cell-types/autocomplete-cell-type/autocomplete-cell-type.md)
     * and [`dropdown`](@/guides/cell-types/dropdown-cell-type/dropdown-cell-type.md) cells' [`source`](#source) data
     * is treated as HTML.
     *
     * You can set the `allowHtml` option to one of the following:
     *
     * | Setting           | Description                                         |
     * | ----------------- | --------------------------------------------------- |
     * | `false` (default) | The [`source`](#source) data is not treated as HTML |
     * | `true`            | The [`source`](#source) data is treated as HTML     |
     *
     * __Warning:__ Setting the `allowHtml` option to `true` can cause serious XSS vulnerabilities.
     * The [`sanitizer`](#sanitizer) option does not apply to this content: `allowHtml` exists to render
     * the markup you supply, so sanitize the [`source`](#source) items yourself before passing them in.
     *
     * Read more:
     * - [Autocomplete cell type](@/guides/cell-types/autocomplete-cell-type/autocomplete-cell-type.md)
     * - [Dropdown cell type](@/guides/cell-types/dropdown-cell-type/dropdown-cell-type.md)
     * - [`source`](#source)
     * - [`sanitizer`](#sanitizer)
     *
     * @memberof Options#
     * @type {boolean}
     * @default false
     * @category Core
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * columns: [
     *   {
     *   // set the `type` of each cell in this column to `autocomplete`
     *   type: 'autocomplete',
     *   // set options available in every `autocomplete` cell of this column
     *   source: ['<strong>foo</strong>', '<strong>bar</strong>']
     *   // use HTML in the `source` list
     *   allowHtml: true,
     *   },
     * ],
     * ```
     */
    allowHtml: false,

    /**
     * The `allowInsertColumn` option controls two things: the insert items in the menus, and whether
     * the grid may add columns on its own.
     *
     * If set to `true`, the option adds the following menu items to the [context menu](@/guides/accessories-and-menus/context-menu/context-menu.md)
     * and to the [column menu](@/guides/accessories-and-menus/column-menu/column-menu.md):
     * - **Insert column left**
     * - **Insert column right**
     *
     * If set to `false`, the option also stops the grid from adding columns on its own:
     * - A [paste](@/guides/cell-features/clipboard/clipboard.md) that is wider than the columns left to the right of the
     *   selection stops at the last column. Handsontable drops the extra values, and reports no error. In the
     *   `shift_right` [`pasteMode`](@/api/copyPaste.md) the values pushed past the last column are **lost**, because no
     *   column is created to receive them.
     * - An [autofill](@/guides/cell-features/autofill-values/autofill-values.md) that reaches past the last column stops
     *   at the last column.
     * - [`setDataAtCell()`](@/api/core.md#setdataatcell) and [`setDataAtRowProp()`](@/api/core.md#setdataatrowprop) no
     *   longer create the missing columns when you write past the last column. The write still reaches the source
     *   data, so [`getSourceData()`](@/api/core.md#getsourcedata) returns the value while the grid never displays it.
     *   This bullet applies only when your [`data`](#data) is an array of arrays and you do not set the
     *   [`columns`](#columns) option – in any other configuration these methods never add columns anyway, whatever
     *   this option is set to.
     *
     * This option does not decide whether the value reaches the source data – the write path does. A paste or an
     * autofill stops at the last column, so nothing is written there at all. A direct
     * [`setDataAtCell()`](@/api/core.md#setdataatcell) or [`setDataAtRowProp()`](@/api/core.md#setdataatrowprop) call
     * writes the value whatever this option is set to. On an object [`data`](#data) source that direct write is
     * deprecated as of 19.0.0 and will be ignored from 20.0.0 on. See [`setDataAtCell()`](@/api/core.md#setdataatcell),
     * which owns that rule; `setDataAtRowProp()` is not affected, because the property you pass names the field to
     * write.
     *
     * The option does not stop these ways of adding columns:
     * - The [`alter()`](@/api/core.md#alter) method, including its `insert_col_start` and `insert_col_end` actions.
     * - The [`minCols`](#minCols) and [`minSpareCols`](#minSpareCols) options. Both are themselves skipped when the
     *   [`columns`](#columns) option is set, and `minSpareCols` also requires [`data`](#data) to be an array of arrays.
     * - Undo and redo.
     * - Pressing <kbd>**Enter**</kbd> at the last column, when [`minSpareCols`](#minSpareCols) is above `0` and
     *   [`enterMoves`](#enterMoves) is set to move the column. The default `enterMoves` moves the row only, so this
     *   does not happen out of the box.
     *
     * To cap the number of columns whatever the source, use [`maxCols`](#maxCols) as well.
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {boolean}
     * @default true
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // hide the 'Insert column left' and 'Insert column right' menu items,
     * // and stop the grid from adding columns during paste, autofill, and `setDataAtCell()`
     * allowInsertColumn: false,
     * ```
     */
    allowInsertColumn: true,

    /**
     * The `allowInsertRow` option controls two things: the insert items in the context menu, and whether
     * the grid may add rows on its own.
     *
     * If set to `true`, the option adds the following menu items to the [context menu](@/guides/accessories-and-menus/context-menu/context-menu.md):
     * - **Insert row above**
     * - **Insert row below**
     *
     * If set to `false`, the option also stops the grid from adding rows on its own:
     * - A [paste](@/guides/cell-features/clipboard/clipboard.md) that is taller than the rows left below the selection
     *   stops at the last row. Handsontable drops the extra values, and reports no error. In the
     *   `shift_down` [`pasteMode`](@/api/copyPaste.md) the rows pushed past the last row are **lost**, because no row is
     *   created to receive them.
     * - An [autofill](@/guides/cell-features/autofill-values/autofill-values.md) whose fill reaches past the last row
     *   stops at the last row, unless the [`fillHandle`](#fillHandle) option's `autoInsertRow` setting has already
     *   appended rows to take it – see the next list.
     * - [`setDataAtCell()`](@/api/core.md#setdataatcell) and [`setDataAtRowProp()`](@/api/core.md#setdataatrowprop) do
     *   not create the missing rows when you write below the last row. Both currently **throw a `TypeError`** in that
     *   case, so guard the call, or keep the row index within [`countRows()`](@/api/core.md#countrows).
     *
     * The option does not stop these ways of adding rows:
     * - The [`alter()`](@/api/core.md#alter) method, including its `insert_row_above` and `insert_row_below` actions.
     * - The [`minRows`](#minRows) and [`minSpareRows`](#minSpareRows) options.
     * - Undo and redo.
     * - The fill handle appending rows when you drag it below the last row. That is governed solely by the
     *   [`fillHandle`](#fillHandle) option's `autoInsertRow` setting, which ignores `allowInsertRow`. It applies only
     *   when you set [`fillHandle`](#fillHandle) explicitly – left unset, the grid does not append rows this way.
     * - Pressing <kbd>**Enter**</kbd> at the last row, when [`minSpareRows`](#minSpareRows) is above `0`. Only
     *   <kbd>**Enter**</kbd> does this – the arrow keys and <kbd>**Tab**</kbd> never create a row.
     *
     * To cap the number of rows whatever the source, use [`maxRows`](#maxRows) as well.
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {boolean}
     * @default true
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // hide the 'Insert row above' and 'Insert row below' menu items from the context menu,
     * // and stop the grid from adding rows during paste, autofill, and `setDataAtCell()`
     * allowInsertRow: false,
     * ```
     */
    allowInsertRow: true,

    /**
     * The `allowInvalid` option determines whether Handsontable accepts values
     * that were marked as `invalid` by the [cell validator](@/guides/cell-functions/cell-validator/cell-validator.md).
     *
     * You can set the `allowInvalid` option to one of the following:
     *
     * | Setting          | Description                                                                                                                                                                        |
     * | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
     * | `true` (default) | - Accept `invalid` values<br>- Allow the user to close the [cell editor](@/guides/cell-functions/cell-editor/cell-editor.md) with `invalid` values<br>- Save `invalid` values into the data source                   |
     * | `false`          | - Don't accept `invalid` values<br>- Don't allow the user to close the [cell editor](@/guides/cell-functions/cell-editor/cell-editor.md) with `invalid` values<br>- Don't save `invalid` values into the data source<br>- Announce each rejected value to screen readers and mark the editor's field with `aria-invalid="true"` (with [`ariaTags`](#ariatags) on) |
     *
     * With `allowInvalid: false`, Handsontable also checks the source data of columns that have
     * a [`sourceDataValidator`](#sourcedatavalidator), such as `date`, `time`, and `intl-datetime` columns.
     * On initialization, `loadData()`, and `updateData()`, it replaces each value that fails the check with `null`
     * in your data source. Convert dates and times to the format the cell type expects before you set this option
     * to `false`.
     *
     * This check doesn't run the [`cells`](#cells) function or
     * the [`beforeGetCellMeta`](@/api/hooks.md#beforegetcellmeta) and [`afterGetCellMeta`](@/api/hooks.md#aftergetcellmeta)
     * hooks, so it ignores a `type` or an `allowInvalid` value that comes only from them. To check the data on every load,
     * set both options in the global settings or in [`columns`](#columns).
     *
     * Setting the `allowInvalid` option to `false` can be useful when used with the [Autocomplete strict mode](@/guides/cell-types/autocomplete-cell-type/autocomplete-cell-type.md#autocomplete-strict-mode).
     *
     * Read more:
     * - [Cell validator](@/guides/cell-functions/cell-validator/cell-validator.md)
     * - [Cell editor](@/guides/cell-functions/cell-editor/cell-editor.md)
     * - [Autocomplete strict mode](@/guides/cell-types/autocomplete-cell-type/autocomplete-cell-type.md#autocomplete-strict-mode)
     * - [`sourceDataValidator`](#sourcedatavalidator)
     *
     * @memberof Options#
     * @type {boolean}
     * @default true
     * @category Core
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * // don't accept `invalid` values
     * // don't allow the user to close the cell editor
     * // don't save `invalid` values into the data source
     * allowInvalid: false,
     * ```
     */
    allowInvalid: true,

    /**
     * If set to `true`, the `allowRemoveColumn` option adds the following menu item to the [context menu](@/guides/accessories-and-menus/context-menu/context-menu.md)
     * and to the [column menu](@/guides/accessories-and-menus/column-menu/column-menu.md):
     * - **Remove column**
     *
     * The option hides that menu item only. It does not stop the [`alter()`](@/api/core.md#alter) method's
     * `remove_col` action, and it does not stop undo or redo. To block a removal, return `false` from the
     * [`beforeRemoveCol`](@/api/hooks.md#beforeremovecol) hook – that is the only lever that stops one.
     * [`minCols`](#minCols) does not: it appends an empty column afterwards to restore the count, and the removed data
     * is already gone.
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * Read more:
     * - [Context menu](@/guides/accessories-and-menus/context-menu/context-menu.md)
     *
     * @memberof Options#
     * @type {boolean}
     * @default true
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // hide the 'Remove column' menu item from the context menu and the column menu
     * allowRemoveColumn: false,
     * ```
     */
    allowRemoveColumn: true,

    /**
     * If set to `true`, the `allowRemoveRow` option adds the following menu item to the [context menu](@/guides/accessories-and-menus/context-menu/context-menu.md):
     * - **Remove row**
     *
     * The option hides that menu item only. It does not stop the [`alter()`](@/api/core.md#alter) method's
     * `remove_row` action, and it does not stop undo or redo. To block a removal, return `false` from the
     * [`beforeRemoveRow`](@/api/hooks.md#beforeremoverow) hook – that is the only lever that stops one.
     * [`minRows`](#minRows) does not: it appends an empty row afterwards to restore the count, and the removed data
     * is already gone.
     *
     * Read more:
     * - [Context menu](@/guides/accessories-and-menus/context-menu/context-menu.md)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {boolean}
     * @default true
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // hide the 'Remove row' menu item from the context menu
     * allowRemoveRow: false,
     * ```
     */
    allowRemoveRow: true,

    /**
     * The `ariaDescribedby` option gives the grid an accessible description. Set it to the `id` of an element
     * on the page, or to several `id`s separated by spaces. Handsontable writes the value to the `aria-describedby`
     * attribute of the grid's root element, and a screen reader reads the text of those elements after the grid's name.
     *
     * The option needs [`ariaTags`](#ariatags) set to `true`, which is its default. With `ariaTags: false`,
     * the grid has no role, so it writes no `aria-describedby` either.
     *
     * You can change the option with the [`updateSettings()`](@/api/core.md#updatesettings) method. An empty
     * string, `null`, or `undefined` removes the `aria-describedby` attribute that the grid wrote. An
     * `aria-describedby` attribute that your own code wrote on the grid's root element stays.
     *
     * Read more:
     * - [Accessibility](@/guides/accessibility/accessibility/accessibility.md#name-and-describe-the-grid)
     *
     * @memberof Options#
     * @type {string|null}
     * @default undefined
     * @category Core
     * @configScope grid
     * @since 19.1.0
     *
     * @example
     * ```js
     * // describe the grid with the text of the element with the `sales-help` id
     * ariaDescribedby: 'sales-help',
     * ```
     */
    ariaDescribedby: undefined,

    /**
     * The `ariaLabel` option gives the grid an accessible name. Handsontable writes the value to the `aria-label`
     * attribute of the grid's root element, and a screen reader reads it when the focus enters the grid.
     *
     * When a heading or another element on the page already names the grid, use [`ariaLabelledby`](#arialabelledby)
     * instead, so the visible text and the accessible name stay the same.
     *
     * The option needs [`ariaTags`](#ariatags) set to `true`, which is its default. With `ariaTags: false`,
     * the grid has no role, so it writes no `aria-label` either.
     *
     * You can change the option with the [`updateSettings()`](@/api/core.md#updatesettings) method. An empty
     * string, `null`, or `undefined` removes the `aria-label` attribute that the grid wrote. An
     * `aria-label` attribute that your own code wrote on the grid's root element stays.
     *
     * Read more:
     * - [Accessibility](@/guides/accessibility/accessibility/accessibility.md#name-and-describe-the-grid)
     *
     * @memberof Options#
     * @type {string|null}
     * @default undefined
     * @category Core
     * @configScope grid
     * @since 19.1.0
     *
     * @example
     * ```js
     * // name the grid
     * ariaLabel: 'Quarterly sales',
     * ```
     */
    ariaLabel: undefined,

    /**
     * The `ariaLabelledby` option names the grid with the text of other elements on the page. Set it to the `id`
     * of an element, or to several `id`s separated by spaces. Handsontable writes the value to the `aria-labelledby`
     * attribute of the grid's root element.
     *
     * A screen reader uses `aria-labelledby` before [`ariaLabel`](#arialabel) when you set both.
     *
     * The option needs [`ariaTags`](#ariatags) set to `true`, which is its default. With `ariaTags: false`,
     * the grid has no role, so it writes no `aria-labelledby` either.
     *
     * You can change the option with the [`updateSettings()`](@/api/core.md#updatesettings) method. An empty
     * string, `null`, or `undefined` removes the `aria-labelledby` attribute that the grid wrote. An
     * `aria-labelledby` attribute that your own code wrote on the grid's root element stays.
     *
     * Read more:
     * - [Accessibility](@/guides/accessibility/accessibility/accessibility.md#name-and-describe-the-grid)
     *
     * @memberof Options#
     * @type {string|null}
     * @default undefined
     * @category Core
     * @configScope grid
     * @since 19.1.0
     *
     * @example
     * ```js
     * // name the grid with the text of the element with the `sales-title` id
     * ariaLabelledby: 'sales-title',
     * ```
     */
    ariaLabelledby: undefined,

    /**
     * The `ariaTags` option decides whether Handsontable adds the ARIA roles and attributes that describe
     * the grid to assistive technologies: `role="treegrid"` on the grid, `role="row"` on each row,
     * `role="gridcell"` on each cell, the header roles, `aria-sort`, `aria-expanded`, and the rest.
     * It defaults to `true`. Set it to `false` only when you add your own ARIA markup. The option also
     * removes the `tabindex` the grid puts on cells, headers, and menu items, so browser focus no longer
     * moves onto them. The menu styles read `aria-expanded` too, so a menu item keeps its focus outline
     * while its submenu is open. With the option off, a value the validator rejects under
     * [`allowInvalid: false`](#allowinvalid) is neither announced nor marked with `aria-invalid` either.
     *
     * You can set the `ariaTags` option only at Handsontable's [initialization](@/guides/getting-started/installation/installation.md#initialize-handsontable). Any change of it after the initialization (e.g. using the [`updateSettings()`](@/api/core.md#updatesettings) method) throws an error, even when you didn't set the option at initialization.
     *
     * Read more:
     * - [Accessibility](@/guides/accessibility/accessibility/accessibility.md)
     * - [Accessibility conformance report](@/guides/accessibility/accessibility-conformance-report/accessibility-conformance-report.md)
     *
     * @memberof Options#
     * @type {boolean}
     * @default true
     * @category Core
     * @configScope grid columns cells cell
     * @since 14.0.0
     *
     * @example
     * ```js
     * // turn the ARIA roles and attributes off (default: true)
     * ariaTags: false,
     * ```
     */
    ariaTags: true,

    /**
     * @description
     * The `asyncValues` option configures the [`AsyncValues`](@/api/asyncValues.md) plugin, which
     * computes cell values asynchronously, from promises, and shows a pending and an error state per
     * cell.
     *
     * You can set the `asyncValues` option to one of the following:
     *
     * | Setting           | Description                                                                  |
     * | ----------------- | ---------------------------------------------------------------------------- |
     * | `false` (default) | Disable the [`AsyncValues`](@/api/asyncValues.md) plugin                     |
     * | `true`            | Enable the [`AsyncValues`](@/api/asyncValues.md) plugin with the defaults    |
     * | An object         | Enable the [`AsyncValues`](@/api/asyncValues.md) plugin and configure it     |
     *
     * If you set the `asyncValues` option to an object, you can configure the following settings:
     *
     * | Setting         | Possible values                                  | Description                                                                                       |
     * | --------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
     * | `flush`         | `'microtask'` (default), `'frame'`, or a number  | When settled requests are written: right after the task they settled in, once per animation frame, or after a number of milliseconds that collects results |
     * | `concurrency`   | A number (default: `6`), or `Infinity`           | The maximum number of sources running at once (a batch counts as one); further requests stay pending until a slot frees |
     * | `copyPendingAs` | `'previous'` (default) or `'empty'`              | What copying a pending cell puts on the clipboard                                                 |
     * | `saveToDataProvider` | `false` (default) or `true`                 | Saves each resolved value through the [`dataProvider`](#dataprovider) `onRowsUpdate` callback, one `updateRows()` call per flush |
     *
     * The plugin can't be enabled together with the [`nestedRows`](#nestedrows) option, because NestedRows
     * moves rows without keeping their physical indexes.
     *
     * Read more:
     * - [Async values](@/guides/cell-features/async-values/async-values.md)
     * - [Plugins: `AsyncValues`](@/api/asyncValues.md)
     *
     * @memberof Options#
     * @type {boolean|object}
     * @default false
     * @since 19.0.0
     * @category AsyncValues
     * @configScope grid
     *
     * @example
     * ```js
     * // enable the `AsyncValues` plugin
     * asyncValues: true,
     *
     * // write results once per animation frame, and run at most four requests at once
     * asyncValues: {
     *   flush: 'frame',
     *   concurrency: 4,
     * },
     * ```
     */
    asyncValues: false,

    /**
     * @description
     * The `autoLink` option configures the [`AutoLink`](@/api/autoLink.md) plugin, which renders the
     * URLs found in cell values as clickable links.
     *
     * You can set the `autoLink` option to one of the following:
     *
     * | Setting           | Description                                                                              |
     * | ----------------- | ---------------------------------------------------------------------------------------- |
     * | `false` (default) | Disable the [`AutoLink`](@/api/autoLink.md) plugin                                       |
     * | `true`            | Enable the [`AutoLink`](@/api/autoLink.md) plugin with the default settings               |
     * | An object         | Enable the [`AutoLink`](@/api/autoLink.md) plugin and configure its settings              |
     *
     * If you set the `autoLink` option to an object, you can configure the following settings:
     *
     * | Option      | Possible settings                                                       | Description                                                                 |
     * | ----------- | ----------------------------------------------------------------------- | --------------------------------------------------------------------------- |
     * | `target`    | `'_blank'` (default) \| `'_self'`                                       | Where the links open                                                         |
     * | `schemes`   | An array of `'http'`, `'https'`, `'mailto'`, `'tel'` (default: all four) | The URL schemes to link. Narrows the fixed four-scheme allowlist, never widens it. A column or cell `schemes` replaces the grid-level list for those cells. |
     * | `inline`    | `true` (default) \| `false`                                             | `true`: link URLs inside longer text<br>`false`: link only a cell whose whole value is one URL |
     * | `strict`    | `true` (default) \| `false`                                             | `true`: link only URLs that carry a scheme<br>`false`: also link bare domains (`example.com`) as `https` and bare email addresses as `mailto`, validated against the IANA top-level domain list bundled with Handsontable |
     * | `className` | A string (default: `''`)                                                | Extra class name(s) added to every link                                      |
     *
     * The full IANA top-level domain list is used, so a file name whose extension is also a
     * top-level domain, such as `report.zip` or `README.md`, links too. Keep the default unless your
     * data holds bare domains or email addresses, and keep `strict: true` or set `autoLink: false` on
     * columns that hold file names. The bundled list is fixed at build time - Handsontable makes no
     * network request to validate a bare domain, which keeps `strict: false` usable in an
     * air-gapped environment. Punycode top-level domains (`xn--...`) are skipped, since nobody types
     * those into a cell.
     *
     * The cell keeps its own renderer and its value stays unchanged, so copying, autofill, sorting,
     * and export are unaffected. Every link element gets the `ht-link` and `ht-auto-link` classes,
     * and always carries `rel="noopener noreferrer"`. Press <kbd>**Alt**</kbd>+<kbd>**Enter**</kbd>
     * to open the first link of the selected cell.
     *
     * For `mailto:` and `tel:` links, the scheme prefix is wrapped in a `ht-link-scheme` element and
     * hidden, so the cell shows only the address or the number. The cell value and the link target
     * keep the prefix.
     *
     * Only the `http`, `https`, `mailto`, and `tel` schemes are ever linked. A cell that already
     * contains a link element, such as a `HYPERLINK` cell rendered through
     * [`formulas.hyperlinks`](#formulas) or an `html` cell holding an anchor, is left as it is.
     *
     * The plugin is enabled at the grid level. Set `autoLink: false` for a column or a cell to opt it
     * out, or set an object to override the grid-level settings for that column or cell.
     *
     * Read more:
     * - [Clickable links](@/guides/cell-features/clickable-links/clickable-links.md)
     * - [Plugins: `AutoLink`](@/api/autoLink.md)
     *
     * @memberof Options#
     * @type {boolean|object}
     * @default false
     * @since 19.0.0
     * @category AutoLink
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * // link every URL, email address and phone number found in cell values
     * autoLink: true,
     *
     * // open links in the same tab, link web URLs only, and add a class to every link
     * autoLink: {
     *   target: '_self',
     *   schemes: ['http', 'https'],
     *   className: 'company-link',
     * },
     *
     * // also link bare domains (as `https`) and bare email addresses (as `mailto`)
     * autoLink: {
     *   strict: false,
     * },
     *
     * // enable the plugin, but keep one column as plain text
     * autoLink: true,
     * columns: [
     *   { data: 'website' },
     *   { data: 'notes', autoLink: false },
     * ],
     * ```
     */
    autoLink: false,

    /**
     * The `autoColumnSize` option configures the [`AutoColumnSize`](@/api/autoColumnSize.md) plugin.
     *
     * You can set the `autoColumnSize` option to one of the following:
     *
     * | Setting   | Description                                                                                  |
     * | --------- | -------------------------------------------------------------------------------------------- |
     * | `false`   | Disable the [`AutoColumnSize`](@/api/autoColumnSize.md) plugin                               |
     * | `true`    | Enable the [`AutoColumnSize`](@/api/autoColumnSize.md) plugin with the default configuration |
     * | An object | Enable the [`AutoColumnSize`](@/api/autoColumnSize.md) plugin and modify the plugin options  |
     *
     * If you set the `autoColumnSize` option to an object, you can set the following [`AutoColumnSize`](@/api/autoColumnSize.md) plugin options:
     *
     * | Property                | Possible values                 | Description                                                                                                    |
     * | ----------------------- | ------------------------------- | -------------------------------------------------------------------------------------------------------------- |
     * | `syncLimit`             | A number \| A percentage string | The number/percentage of columns to keep in sync<br>(default: `50`)                                            |
     * | `useHeaders`            | `true` \| `false`               | When calculating column widths:<br>`true`: use column headers<br>`false`: don't use column headers          |
     * | `samplingRatio`         | A number                        | The number of samples of the same length to be used in column width calculations                               |
     * | `allowSampleDuplicates` | `true` \| `false`               | When calculating column widths:<br>`true`: Allow duplicate samples<br>`false`: Don't allow duplicate samples |
     *
     * By default, the `autoColumnSize` option is set to `undefined`,
     * but the [`AutoColumnSize`](@/api/autoColumnSize.md) plugin acts as enabled.
     * To disable the [`AutoColumnSize`](@/api/autoColumnSize.md) plugin completely,
     * set the `autoColumnSize` option to `false`.
     *
     * Using the [`colWidths`](#colWidths) option forcibly disables the [`AutoColumnSize`](@/api/autoColumnSize.md) plugin.
     *
     * On a tall grid, the first measure measures only the columns on screen (and the columns their merged cells
     * span) before the first paint, and the other columns in the background. That happens at initialization and
     * on [`loadData()`](@/api/core.md#loaddata), when all of these are true:
     * - You don't set `syncLimit` in an object (with `autoColumnSize: true`, or unset, the plugin measures 51 columns).
     * - [`autoRowSize`](#autorowsize) is off.
     * - The measured columns times the rows exceed 1,000,000 cells (with 51 columns, from 19,608 rows).
     *
     * Until the background work ends, [`getColWidth()`](@/api/core.md#getcolwidth) returns the default width for
     * an off-screen column. A [`selectCell()`](@/api/core.md#selectcell) or
     * [`scrollViewportTo()`](@/api/core.md#scrollviewportto) call made then measures the columns up to its
     * target first, so it scrolls by the real widths. Set `syncLimit` to keep its columns measured before the
     * first paint, whatever the number of rows.
     *
     * Read more:
     * - [Plugins: `AutoColumnSize`](@/api/autoColumnSize.md)
     * - [Performance](@/guides/optimization/performance/performance.md)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {object|boolean}
     * @default undefined
     * @category AutoColumnSize
     * @configScope grid
     *
     * @example
     * ```js
     * autoColumnSize: {
     *   // keep 40% of columns in sync (the rest of columns: async)
     *   syncLimit: '40%',
     *   // when calculating column widths, use column headers
     *   useHeaders: true,
     *   // when calculating column widths, use 10 samples of the same length
     *   samplingRatio: 10,
     *   // when calculating column widths, allow duplicate samples
     *   allowSampleDuplicates: true
     * },
     * ```
     */
    autoColumnSize: undefined,

    /**
     * The `autoRowSize` option configures the [`AutoRowSize`](@/api/autoRowSize.md) plugin.
     *
     * You can set the `autoRowSize` option to one of the following:
     *
     * | Setting   | Description                                                                            |
     * | --------- | -------------------------------------------------------------------------------------- |
     * | `false`   | Disable the [`AutoRowSize`](@/api/autoRowSize.md) plugin                               |
     * | `true`    | Enable the [`AutoRowSize`](@/api/autoRowSize.md) plugin with the default configuration |
     * | An object | Enable the [`AutoRowSize`](@/api/autoRowSize.md) plugin and modify the plugin options  |
     *
     * To give Handsontable's scrollbar a proper size, set the `autoRowSize` option to `true`.
     *
     * If you set the `autoRowSize` option to an object, you can set the following [`AutoRowSize`](@/api/autoRowSize.md) plugin options:
     *
     * | Property                | Possible values                 | Description                                                                                                |
     * | ----------------------- | ------------------------------- | ---------------------------------------------------------------------------------------------------------- |
     * | `syncLimit`             | A number \| A percentage string | The number/percentage of rows to keep in sync<br>(default: `500`)                                          |
     * | `samplingRatio`         | A number                        | The number of samples of the same length to be used in row height calculations                             |
     * | `allowSampleDuplicates` | `true` \| `false`               | When calculating row heights:<br>`true`: Allow duplicate samples<br>`false`: Don't allow duplicate samples |
     *
     * To calculate the height of a row, the plugin measures a few cells of each text length (`samplingRatio`, default: `3`),
     * and up to as many of the narrowest cells of that length, because the same text can wrap into more lines in a narrower column.
     * The narrowest cells are not added when [`stretchH`](#stretchH) is on.
     *
     * The rows past `syncLimit` are measured after the grid is rendered, and their heights are applied
     * together, when the last row is measured. Until then, a row that has not been on the screen keeps its previous
     * height, which is the default height in a new grid.
     *
     * Unlike [`colWidths`](#colWidths), which switches [`AutoColumnSize`](@/api/autoColumnSize.md)
     * off, the [`rowHeights`](#rowHeights) option does **not** disable this plugin. A height set
     * through `rowHeights` acts as a minimum: the plugin still measures the row, and a row whose
     * content is taller than that keeps its measured height. A column can be narrower than its
     * content and clip it, but a row that is shorter than its content would hide the content, so
     * rows only ever grow.
     *
     * Read more:
     * - [Plugins: `AutoRowSize`](@/api/autoRowSize.md)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {object|boolean}
     * @default undefined
     * @category AutoRowSize
     * @configScope grid
     *
     * @example
     * ```js
     * autoRowSize: {
     *   // keep 40% of rows in sync (the rest of rows: async)
     *   syncLimit: '40%',
     *   // when calculating row heights, use 10 samples of the same length
     *   samplingRatio: 10,
     *   // when calculating row heights, allow duplicate samples
     *   allowSampleDuplicates: true
     * },
     * ```
     */
    autoRowSize: undefined,

    /**
     * | Setting           | Description                                                                                                                                                                                                                                  |
     * | ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
     * | `false` (default) | When you select a bottom-most cell, pressing <kbd>**↓**</kbd> doesn't do anything.<br><br>When you select a top-most cell, pressing <kbd>**↑**</kbd> doesn't do anything.                                                                    |
     * | `true`            | When you select a bottom-most cell, pressing <kbd>**↓**</kbd> takes you to the top-most cell of the next column.<br><br>When you select a top-most cell, pressing <kbd>**↑**</kbd> takes you to the bottom-most cell of the previous column. |
     *
     * With a [`tabMoves`](#tabmoves) that moves down (`{ row: 1, col: 0 }`), <kbd>**Tab**</kbd> follows the same rule,
     * except at the grid's edge: with `false`, <kbd>**Tab**</kbd> on a bottom-most cell moves the focus out of the grid; with
     * `true`, <kbd>**Tab**</kbd> on the last cell of the grid moves the focus out of the grid.
     * <kbd>**Shift**</kbd>+<kbd>**Tab**</kbd> mirrors it at the top.
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {boolean}
     * @default false
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // when you select a bottom-most cell, pressing ⬇ doesn't do anything
     * // when you select a top-most cell, pressing ⬆ doesn't do anything
     * autoWrapCol: false, // default setting
     *
     * // when you select a bottom-most cell, pressing ⬇ takes you to the top-most cell of the next column
     * // when you select a top-most cell, pressing ⬆ takes you to the bottom-most cell of the previous column
     * autoWrapCol: true,
     * ```
     */
    autoWrapCol: false,

    /**
     * | Setting           | Description                                                                                                                                                                                                                                                                                                        |
     * | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
     * | `false` (default) | When you select the first cell of a row, pressing <kbd>**←**</kbd>* doesn't do anything, and <kbd>**Shift**</kbd>+<kbd>**Tab**</kbd>\*\* moves the focus out of the grid.<br><br>When you select the last cell of a row, pressing <kbd>**→**</kbd>* doesn't do anything, and <kbd>**Tab**</kbd>** moves the focus out of the grid. |
     * | `true`            | When you select the first cell of a row, pressing <kbd>**←**</kbd>* (or <kbd>**Shift**</kbd>+<kbd>**Tab**</kbd>\*\*) takes you to the last cell of the row above.<br><br>When you select the last cell of a row, pressing <kbd>**→**</kbd>* (or <kbd>**Tab**</kbd>**) takes you to the first cell of the row below.<br><br>From the last cell of the grid, <kbd>**Tab**</kbd>** moves the focus out of the grid (<kbd>**Shift**</kbd>+<kbd>**Tab**</kbd>\*\*: from the first cell). |
     *
     * \* The exact key depends on your [`layoutDirection`](#layoutdirection) configuration.<br>
     * \*\* Unless [`tabNavigation`](#tabnavigation) is set to `false`.
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {boolean}
     * @default false
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // when you select the first cell of a row, pressing ⬅ doesn't do anything, and Shift+Tab moves the focus out of the grid
     * // when you select the last cell of a row, pressing ➡ doesn't do anything, and Tab moves the focus out of the grid
     * autoWrapRow: false, // default setting
     *
     * // when you select the first cell of a row, pressing ⬅ (or Shift+Tab) takes you to the last cell of the row above
     * // when you select the last cell of a row, pressing ➡ (or Tab) takes you to the first cell of the row below
     * autoWrapRow: true,
     * ```
     */
    autoWrapRow: false,

    /**
     * @description
     * The `bindRowsWithHeaders` option configures the [`BindRowsWithHeaders`](@/api/bindRowsWithHeaders.md) plugin.
     *
     * When enabled, each row stays permanently linked to its row header label, regardless of row sorting or row moving.
     * Normally, row headers display the visual row index and update as rows are reordered; with this plugin enabled,
     * the header travels with the data row it was originally assigned to.
     *
     * You can set the `bindRowsWithHeaders` option to one of the following:
     *
     * | Setting | Description                                                                  |
     * | ------- | ---------------------------------------------------------------------------- |
     * | `false` | Disable the the [`BindRowsWithHeaders`](@/api/bindRowsWithHeaders.md) plugin |
     * | `true`  | Enable the the [`BindRowsWithHeaders`](@/api/bindRowsWithHeaders.md) plugin  |
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * Read more:
     * - [Plugins: `BindRowsWithHeaders`](@/api/bindRowsWithHeaders.md)
     *
     * @memberof Options#
     * @type {boolean|string}
     * @default undefined
     * @category BindRowsWithHeaders
     * @configScope grid
     *
     * @example
     * ```js
     * // enable the `BindRowsWithHeaders` plugin
     * bindRowsWithHeaders: true
     * ```
     */
    bindRowsWithHeaders: undefined,

    /**
     * The `cell` option lets you apply [configuration options](@/guides/configuration/configuration-options/configuration-options.md) to individual cells.
     *
     * The `cell` option overwrites the [top-level grid options](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options),
     * and the [`columns`](#columns) options.
     *
     * Each entry's `row` and `col` are **visual** indexes. This differs from the [`cells`](#cells)
     * option, whose `row` and `column` are physical indexes.
     *
     * The `cell` option persists across [`updateSettings()`](@/api/core.md#updatesettings) calls that do not
     * mention it. Passing `cell` again replaces every previously declared entry, so `cell: []` removes them
     * all. An entry follows its row through sorting and row moves, and a later
     * [`setCellMeta()`](@/api/core.md#setCellMeta) call on the same property wins over the declared value -
     * until the next call restates `cell`, which wins over everything.
     *
     * A value that is not an array is ignored, and reported in the console. It does not reach
     * [`getSettings()`](@/api/core.md#getsettings) either, so the previously declared entries stay in place.
     * Wrap a single entry in an array.
     *
     * Read more:
     * - [Setting options: Setting cell options](@/guides/configuration/configuration-options/configuration-options.md#set-cell-options)
     * - [`columns`](#columns)
     * - [`cells`](#cells)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {Array[]}
     * @default []
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // set the `cell` option to an array of objects
     * cell: [
     *   // make the cell with coordinates (0, 0) read-only
     *   {
     *     row: 0,
     *     col: 0,
     *     readOnly: true
     *   }
     * ],
     * ```
     */
    cell: [],

    /**
     * @description
     * The `cells` option lets you apply any other [configuration options](@/guides/configuration/configuration-options/configuration-options.md) to
     * individual grid elements (columns, rows, cells), based on any logic you implement.
     *
     * The `cells` option overwrites all other options (including options set by [`columns`](#columns) and [`cell`](#cell)).
     *
     * Handsontable merges the object that `cells` returns into the cell's meta. It doesn't replace the meta.
     * A key that the function returned before and doesn't return now keeps its last value.
     * For example, a cell stays `readOnly: true` after `cells` returns `{}`.
     * To avoid this, return the value for every key on every call (for example, `readOnly: false`).
     * Or, outside the `cells` function, call [`removeCellMeta()`](@/api/core.md#removecellmeta)
     * with the cell's visual coordinates to remove the key. The key comes back if `cells` returns it again.
     * The meta resets in three cases:
     * - Any [`updateSettings()`](@/api/core.md#updatesettings) call that carries `cells`, `cell`, or `columns`.
     * In React, that happens when you pass `cells` as a new function.
     * - A [`loadData()`](@/api/core.md#loaddata) call. [`updateData()`](@/api/core.md#updatedata) and
     * `updateSettings({ data })` don't reset it.
     * - A row that scrolls more than one viewport out of view and back, unless it is the row of the selected cell.
     * Cells with meta you set with `setCellMeta()` or the `cell` option, and cells marked invalid, keep their meta.
     * Horizontal scrolling doesn't reset it.
     *
     * `cells` takes the following parameters:
     *
     * | Parameter | Required | Type             | Description                                                                                                                                                                                                                                                                                                                             |
     * | --------- | -------- | ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
     * | `row`     | Yes      | Number           | A physical row index                                                                                                                                                                                                                                                                                                                    |
     * | `column`  | Yes      | Number           | A physical column index                                                                                                                                                                                                                                                                                                                 |
     * | `prop`    | No       | String \| Number | If [`data`](#data) is set to an [array of arrays](@/guides/getting-started/binding-to-data/binding-to-data.md#array-of-arrays), `prop` is the same number as `column`.<br><br>If [`data`](#data) is set to an [array of objects](@/guides/getting-started/binding-to-data/binding-to-data.md#array-of-objects), `prop` is a property name for the column's data object. |
     *
     * Inside a regular (non-arrow) `cells` function, `this` is the cell meta object. Its
     * `this.instance` property is the Handsontable instance, so you can call core API methods
     * such as `this.instance.toVisualRow(row)` or `this.instance.toVisualColumn(column)` (as in
     * the example below). Arrow functions (`cells: () => {}`) do not bind `this`, so
     * `this.instance` is not available inside them – use a regular or shorthand function instead.
     *
     * Read more:
     * - [Setting options: Implementing custom logic](@/guides/configuration/configuration-options/configuration-options.md#implement-custom-logic)
     * - [Setting options: Setting row options](@/guides/configuration/configuration-options/configuration-options.md#set-row-options)
     * - [`columns`](#columns)
     * - [`cell`](#cell)
     *
     * @memberof Options#
     * @type {Function}
     * @default undefined
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // set the `cells` option to your custom function
     * cells(row, column, prop) {
     *   const cellProperties = { readOnly: false };
     *   const visualRowIndex = this.instance.toVisualRow(row);
     *   const visualColIndex = this.instance.toVisualColumn(column);
     *
     *   if (visualRowIndex === 0 && visualColIndex === 0) {
     *     cellProperties.readOnly = true;
     *   } else {
     *     cellProperties.readOnly = false;
     *   }
     *
     *   return cellProperties;
     * },
     * ```
     */
    cells: undefined,

    /**
     * The `applyCellsToDataReads` option makes data reads call the [`cells`](#cells) function for
     * every cell they read, so a [`valueGetter`](#valuegetter) or a key/value cell type that `cells`
     * sets applies to every row, rendered or not.
     *
     * By default, a data read applies such a `valueGetter` only to the cells the grid has rendered.
     * The grid keeps the cell meta of the rows around the viewport and drops it when they scroll away,
     * so without this option, [`getData()`](@/api/core.md#getdata) and the other `getDataAt*()` methods,
     * copying, column sorting, and filtering read the raw value for the other rows.
     *
     * With this option on, those reads call `cells` once for every cell they read. A read runs no
     * `beforeGetCellMeta` or `afterGetCellMeta` hook and stores no cell meta. The cost grows with what
     * `cells` does: a `cells` function that reads grid data (for example, `this.instance.getDataAtRow(row)`)
     * pays that read for every cell, so a full `getData()` of a large grid can take seconds. Turn the
     * option on only for the columns whose `cells` function sets a `valueGetter` or a cell type.
     *
     * Filtering passes physical row and column indexes to the `valueGetter`, as described in
     * [`valueGetter`](#valuegetter).
     *
     * Read more:
     * - [`cells`](#cells)
     * - [`valueGetter`](#valuegetter)
     * - [Performance: Avoid the `cells` option when possible](@/guides/optimization/performance/performance.md#avoid-the-cells-option-when-possible)
     *
     * @since 19.0.0
     * @memberof Options#
     * @type {boolean}
     * @default false
     * @category Core
     * @configScope grid columns
     *
     * @example
     * ```js
     * columns: [
     *   {
     *     // apply the `valueGetter` that `cells` sets to every row a data read returns
     *     applyCellsToDataReads: true,
     *   },
     *   {},
     * ],
     * cells(row, column) {
     *   return column === 0 ? { valueGetter: value => String(value).toUpperCase() } : {};
     * },
     * ```
     */
    applyCellsToDataReads: false,

    /**
     * The `checkedTemplate` option lets you configure what value
     * a checked [`checkbox`](@/guides/cell-types/checkbox-cell-type/checkbox-cell-type.md) cell has.
     *
     * You can set the `checkedTemplate` option to one of the following:
     *
     * | Setting          | Description                                                                                                                                                                              |
     * | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
     * | `true` (default) | If a [`checkbox`](@/guides/cell-types/checkbox-cell-type/checkbox-cell-type.md) cell is checked,<br>the [`getDataAtCell`](@/api/core.md#getDataAtCell) method for this cell returns `true`                  |
     * | A string         | If a [`checkbox`](@/guides/cell-types/checkbox-cell-type/checkbox-cell-type.md) cell is checked,<br>the [`getDataAtCell`](@/api/core.md#getDataAtCell) method for this cell returns a string of your choice |
     *
     * ::: warning
     * When you set `checkedTemplate` to a custom string value (e.g. `'Yes'`), using `true` in your data source to
     * represent a checked state is no longer valid. A value matches a checked checkbox when it equals the template
     * or reads the same ignoring letter case (`'yes'` and `'YES'` both match `'Yes'`).
     * Pair `checkedTemplate` with [`uncheckedTemplate`](#uncheckedTemplate) to define both states explicitly.
     * :::
     *
     * This option can be set at any level of the [cascading configuration](@/guides/configuration/configuration-options/configuration-options.md#cascading-configuration):
     * the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options), the [`columns`](#columns) level, the [`cells`](#cells) level, and the [`cell`](#cell) level.
     *
     * Read more:
     * - [Checkbox cell type: Checkbox template](@/guides/cell-types/checkbox-cell-type/checkbox-cell-type.md#checkbox-template)
     * - [`getDataAtCell()`](@/api/core.md#getDataAtCell)
     * - [`uncheckedTemplate`](#uncheckedTemplate)
     *
     * @memberof Options#
     * @type {boolean|string|number}
     * @default true
     * @category Core
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * columns: [
     *   {
     *     // set the `type` of each cell in this column to `checkbox`
     *     // when checked, the cell's value is `true`
     *     // when unchecked, the cell's value is `false`
     *     type: 'checkbox',
     *   },
     *   {
     *     // set the `type` of each cell in this column to `checkbox`
     *     type: 'checkbox',
     *     // when checked, the cell's value is `'Yes'`
     *     checkedTemplate: 'Yes',
     *     // when unchecked, the cell's value is `'No'`
     *     uncheckedTemplate: 'No'
     *  }
     * ],
     * ```
     */
    checkedTemplate: undefined,

    /**
     * The `className` option lets you add CSS class names to every cell that has this option set.
     *
     * You can set the `className` option to one of the following:
     *
     * | Setting             | Description                                         |
     * | ------------------- | --------------------------------------------------- |
     * | A string            | Add a single CSS class name to every matching cell  |
     * | An array of strings | Add multiple CSS class names to every matching cell |
     *
     * ::: tip
     * Don't change the `className` metadata of the [column summary](@/guides/columns/column-summary/column-summary.md) row.
     * To style the summary row, use the class name assigned automatically by the [`ColumnSummary`](@/api/columnSummary.md) plugin: `columnSummaryResult`.
     * :::
     *
     * #### Where Handsontable adds the class names
     *
     * The target depends on the level at which you set the option:
     *
     * | Level                                | Container element | Cells                |
     * | ------------------------------------ | ----------------- | -------------------- |
     * | Grid                                 | Yes               | Every cell           |
     * | [`columns`](#columns)                | No                | Cells of that column |
     * | [`cells`](#cells) or [`cell`](#cell) | No                | The matching cells   |
     *
     * At the grid level, Handsontable adds the class names to two places. It adds them to the
     * container element – the element that holds the grid – and, through
     * [cascading configuration](@/guides/configuration/configuration-options/configuration-options.md#cascading-configuration),
     * to every cell. To add class names to the `<table>` element instead, use [`tableClassName`](#tableClassName).
     *
     * To style the container element alone, set `className` at the grid level and clear it at the
     * cell level:
     *
     * ```js
     * const hot = new Handsontable(container, {
     *   className: 'your-class-name',
     *   // the container element keeps `your-class-name`, the cells don't receive it
     *   cells() {
     *     return { className: '' };
     *   },
     * });
     * ```
     *
     * A `className` set at a lower level replaces the value from a higher level. It doesn't merge
     * with it. To keep a class name from a higher level, repeat it at the lower level.
     *
     * #### Custom renderers
     *
     * Handsontable adds these class names to a cell even when the cell uses a custom
     * [renderer](@/guides/cell-functions/cell-renderer/cell-renderer.md) that calls no built-in
     * renderer. Handsontable runs `baseRenderer` after your renderer whenever your renderer didn't
     * run it. Before version 17.0.0, such a cell received no class names.
     *
     * To apply different CSS class names on different levels, use Handsontable's [cascading configuration](@/guides/configuration/configuration-options/configuration-options.md#cascading-configuration).
     *
     * Read more:
     * - [Setting options: Cascading configuration](@/guides/configuration/configuration-options/configuration-options.md#cascading-configuration)
     * - [`currentRowClassName`](#currentRowClassName)
     * - [`currentColClassName`](#currentColClassName)
     * - [`currentHeaderClassName`](#currentHeaderClassName)
     * - [`activeHeaderClassName`](#activeHeaderClassName)
     * - [`invalidCellClassName`](#invalidCellClassName)
     * - [`placeholderCellClassName`](#placeholderCellClassName)
     * - [`commentedCellClassName`](#commentedCellClassName)
     * - [`noWordWrapClassName`](#noWordWrapClassName)
     * - [`readOnlyCellClassName`](#readOnlyCellClassName)
     * - [`TableClassName`](#TableClassName)
     *
     * @memberof Options#
     * @type {string|string[]}
     * @default undefined
     * @category Core
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * // add a `your-class-name` CSS class name to every cell
     * className: 'your-class-name',
     *
     * // add `first-class-name` and `second-class-name` CSS class names to every cell
     * className: ['first-class-name', 'second-class-name'],
     * ```
     */
    className: undefined,

    /**
     * The `colHeaders` option configures your grid's column headers.
     *
     * You can set the `colHeaders` option to one of the following:
     *
     * | Setting  | Description                                                          |
     * | -------- | -------------------------------------------------------------------- |
     * | `true`   | Enable the default column headers ('A', 'B', 'C', ...)               |
     * | `false`  | Disable column headers                                               |
     * | An array | Define your own column headers (e.g. `['One', 'Two', 'Three', ...]`) |
     * | A function | Define your own column headers, using a function                     |
     *
     * To set the header label of an individual column, use that column's [`title`](#title) option.
     *
     * Read more:
     * - [Column header](@/guides/columns/column-header/column-header.md)
     * - [`title`](#title)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {boolean|string[]|Function}
     * @default null
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // enable the default column headers
     * colHeaders: true,
     *
     * // set your own column headers
     * colHeaders: ['One', 'Two', 'Three'],
     *
     * // set your own column headers, using a function
     * colHeaders: function(physicalColumnIndex) {
     *   return `${physicalColumnIndex} + : AB`;
     * },
     * ```
     */
    colHeaders: null,

    /**
     * @description
     * The `collapsibleColumns` option configures the [`CollapsibleColumns`](@/api/collapsibleColumns.md) plugin.
     *
     * You can set the `collapsibleColumns` option to one of the following:
     *
     * | Setting              | Description                                                                                       |
     * | -------------------- | ------------------------------------------------------------------------------------------------- |
     * | `false`              | Disable the [`CollapsibleColumns`](@/api/collapsibleColumns.md) plugin                            |
     * | `true`               | Enable the [`CollapsibleColumns`](@/api/collapsibleColumns.md) plugin                             |
     * | An array of objects  | Enable the [`CollapsibleColumns`](@/api/collapsibleColumns.md) plugin for selected column headers |
     *
     * When using an array of objects, specify the header to make collapsible using `row` and `col`.
     * The `row` value is a negative integer that counts header levels from the bottom of the header area:
     * `-1` is the header row closest to the data, `-2` is one level above, and so on.
     * This option requires the [`nestedHeaders`](#nestedHeaders) plugin to be configured.
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * Read more:
     * - [Plugins: `CollapsibleColumns`](@/api/collapsibleColumns.md)
     * - [Column groups: Collapsible headers](@/guides/columns/column-groups/column-groups.md#collapsible-headers)
     * - [`nestedHeaders`](#nestedHeaders)
     *
     * @memberof Options#
     * @type {boolean|object[]}
     * @default undefined
     * @category CollapsibleColumns
     * @configScope grid
     *
     * @example
     * ```js
     * // enable column collapsing for all headers
     * collapsibleColumns: true,
     *
     * // enable column collapsing for selected headers
     * collapsibleColumns: [
     *   {row: -4, col: 1, collapsible: true},
     *   {row: -3, col: 5, collapsible: true}
     * ],
     * ```
     */
    collapsibleColumns: undefined,

    /**
     * @description
     * The `columnHeaderHeight` option configures the height of column headers.
     *
     * You can set the `columnHeaderHeight` option to one of the following:
     *
     * | Setting  | Description                                                     |
     * | -------- | --------------------------------------------------------------- |
     * | A number | Set the same height for every column header                     |
     * | A string | Set the same height, written as a pixel size (`'25'`, `'25px'`)  |
     * | An array | Set different heights for individual column headers             |
     *
     * The height is a number of pixels. A string that states a pixel size works too, either as a bare
     * number (`'25'`) or with the unit (`'25px'`), so a value coming from an attribute or a JSON
     * config still applies. Both forms may be mixed inside the array. A value that is not a pixel
     * size, such as `'50%'` or `'20em'`, is ignored and the default height is used instead.
     *
     * A negative number is kept as it is, because numbers keep the behavior they had before this
     * option read strings at all. A negative string is rejected instead, so a typo cannot collapse
     * the header.
     *
     * The height is the header's **border-box** height, so it includes the header's own top and
     * bottom borders. A column header carries a 1px border on each side, which makes
     * `columnHeaderHeight: 40` leave a 38px content box for the label. Before Handsontable 19.0 the
     * bottom border was dropped while the grid sat at the top of its scroll range and added back as
     * soon as it scrolled, so the same setting produced a 39px content box unscrolled and 38px
     * scrolled. The header keeps that border at every scroll position now, so the option resolves to
     * the same height wherever the grid is scrolled to.
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {number|number[]|string|string[]|Array<number|string>}
     * @default undefined
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // set the same height for every column header
     * columnHeaderHeight: 25,
     *
     * // set the same height, written as a pixel size
     * columnHeaderHeight: '25px',
     *
     * // set different heights for individual column headers
     * columnHeaderHeight: [25, 30, 55],
     * ```
     */
    columnHeaderHeight: undefined,

    /**
     * @description
     * The `columns` option lets you apply any other [configuration options](@/guides/configuration/configuration-options/configuration-options.md) to individual columns (or ranges of columns).
     *
     * You can set the `columns` option to one of the following:
     * - An array of objects (each object represents one column)
     * - A function that returns an array of objects
     *
     * The `columns` option overwrites the [top-level grid options](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     *
     * When you use `columns`, the [`startCols`](#startCols), [`minCols`](#minCols), and [`maxCols`](#maxCols) options are ignored.
     *
     * Read more:
     * - [Setting options: Setting column options](@/guides/configuration/configuration-options/configuration-options.md#set-column-options)
     * - [`startCols`](#startCols)
     * - [`minCols`](#minCols)
     * - [`maxCols`](#maxCols)
     * - [`data`](#data)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {object[]|Function}
     * @default undefined
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // set the `columns` option to an array of objects
     * // each object represents one column
     * columns: [
     *   {
     *     // column options for the first (by physical index) column
     *     type: 'numeric',
     *     numericFormat: {
     *       style: 'currency',
     *       currency: 'USD',
     *       minimumFractionDigits: 2,
     *       maximumFractionDigits: 2
     *     }
     *   },
     *   {
     *     // column options for the second (by physical index) column
     *     type: 'text',
     *     readOnly: true
     *   }
     * ],
     *
     * // or set the `columns` option to a function, based on physical indexes
     * columns(index) {
     *   return {
     *     type: index > 0 ? 'numeric' : 'text',
     *     readOnly: index < 1
     *   }
     * }
     * ```
     */
    columns: undefined,

    /**
     * @description
     * The `columnSorting` option configures the [`ColumnSorting`](@/api/columnSorting.md) plugin.
     *
     * You can set the `columnSorting` option to one of the following:
     *
     * | Setting    | Description                                                                                                                            |
     * | ---------- | -------------------------------------------------------------------------------------------------------------------------------------- |
     * | `true`     | Enable the [`ColumnSorting`](@/api/columnSorting.md) plugin with the default configuration                                             |
     * | `false`    | Disable the [`ColumnSorting`](@/api/columnSorting.md) plugin                                                                           |
     * | An object  | - Enable the [`ColumnSorting`](@/api/columnSorting.md) plugin<br>- Modify the [`ColumnSorting`](@/api/columnSorting.md) plugin options |
     *
     * If you set the `columnSorting` option to an object,
     * you can set the following [`ColumnSorting`](@/api/columnSorting.md) plugin options:
     *
     * | Option                   | Possible settings                                                                                                                                |
     * | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
     * | `indicator`              | `true`: Display the arrow icon in the column header, to indicate a sortable column<br>`false`: Don't display the arrow icon in the column header  |
     * | `headerAction`           | `true`: Enable clicking on the column header to sort the column<br>`false`: Disable clicking on the column header to sort the column             |
     * | `sortEmptyCells`         | `true`: Sort empty cells as well<br>`false`: Place empty cells at the end                                                                        |
     * | `sortFixedRows`          | `true`: Sort the whole dataset, including the rows pinned by [`fixedRowsTop`](#fixedrowstop) and [`fixedRowsBottom`](#fixedrowsbottom)<br>`false`: Keep the pinned rows in place<br>Not available per column |
     * | `compareFunctionFactory` | A [custom compare function](@/guides/rows/rows-sorting/rows-sorting.md#add-a-custom-comparator)                                                                |
     *
     * If you set the `columnSorting` option to an object,
     * you can also sort individual columns at Handsontable's initialization.
     * In the `columnSorting` object, add an object named `initialConfig`,
     * with the following properties:
     *
     * | Option      | Possible settings   | Description                                                      |
     * | ----------- | ------------------- | ---------------------------------------------------------------- |
     * | `column`    | A number            | The index of the column that you want to sort at initialization  |
     * | `sortOrder` | `'asc'` \| `'desc'` | The sorting order:<br>`'asc'`: ascending<br>`'desc'`: descending |
     *
     * Read more:
     * - [Rows sorting](@/guides/rows/rows-sorting/rows-sorting.md)
     * - [Rows sorting: Custom compare functions](@/guides/rows/rows-sorting/rows-sorting.md#add-a-custom-comparator)
     * - [`multiColumnSorting`](#multiColumnSorting)
     *
     * @memberof Options#
     * @type {boolean|object}
     * @default undefined
     * @category ColumnSorting
     * @configScope grid columns
     *
     * @example
     * ```js
     * // enable the `ColumnSorting` plugin
     * columnSorting: true
     *
     * // enable the `ColumnSorting` plugin with custom configuration
     * columnSorting: {
     *   // sort empty cells as well
     *   sortEmptyCells: true,
     *   // display the arrow icon in the column header
     *   indicator: true,
     *   // disable clicking on the column header to sort the column
     *   headerAction: false,
     *   // sort the pinned rows along with the rest of the dataset
     *   sortFixedRows: true,
     *   // add a custom compare function
     *   compareFunctionFactory(sortOrder, columnMeta) {
     *     return function(value, nextValue) {
     *       // some value comparisons which will return -1, 0 or 1...
     *     }
     *   }
     * }
     *
     * // enable the `ColumnSorting` plugin with an initial sort order:
     * // sort column 1 in ascending order at initialization
     * columnSorting: {
     *   initialConfig: {
     *     column: 1,
     *     sortOrder: 'asc'
     *   }
     * }
     * ```
     */
    columnSorting: undefined,

    /**
     * @description
     * The `columnSummary` option configures the [`ColumnSummary`](@/api/columnSummary.md) plugin.
     *
     * You can set the `columnSummary` option to an array of objects.
     * Each object configures a single column summary, using the following properties:
     *
     * | Property                 | Possible values                                                         | Description                                                                                                                  |
     * | ------------------------ | ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
     * | `sourceColumn`           | A number                                                                | [Column to summarize](@/guides/columns/column-summary/column-summary.md#step-2-select-cells-that-you-want-to-summarize)                     |
     * | `ranges`                 | An array                                                                | [Ranges of rows to summarize](@/guides/columns/column-summary/column-summary.md#step-2-select-cells-that-you-want-to-summarize)             |
     * | `type`                   | `'sum'` \| `'min'` \| `'max'` \| `'count'` \| `'average'` \| `'custom'` | [Summary function](@/guides/columns/column-summary/column-summary.md#step-3-calculate-your-summary)                                         |
     * | `destinationRow`         | A number                                                                | [Destination cell's row coordinate](@/guides/columns/column-summary/column-summary.md#step-4-provide-the-destination-cell-s-coordinates)    |
     * | `destinationColumn`      | A number                                                                | [Destination cell's column coordinate](@/guides/columns/column-summary/column-summary.md#step-4-provide-the-destination-cell-s-coordinates) |
     * | `forceNumeric`           | `true`  \| `false`                                                      | [Treat non-numerics as numerics](@/guides/columns/column-summary/column-summary.md#force-numeric-values)                                  |
     * | `reversedRowCoords`      | `true`  \| `false`                                                      | [Reverse row coordinates](@/guides/columns/column-summary/column-summary.md#step-5-make-room-for-the-destination-cell)                      |
     * | `suppressDataTypeErrors` | `true`  \| `false`                                                      | [Suppress data type errors](@/guides/columns/column-summary/column-summary.md#throw-data-type-errors)                                    |
     * | `readOnly`               | `true`  \| `false`                                                      | Make summary cell [read-only](@/api/options.md#readonly)                                                                                           |
     * | `roundFloat`             | `true`  \| `false`  \| A number                                         | [Round summary result](@/guides/columns/column-summary/column-summary.md#round-a-column-summary-result)                                  |
     * | `includeSummaryResults`  | `true`  \| `false`                                                      | [Include other summary results](@/guides/columns/column-summary/column-summary.md#include-nested-summary-results)                        |
     * | `customFunction`         | A function                                                              | [Custom summary function](@/guides/columns/column-summary/column-summary.md#implement-a-custom-summary-function)                         |
     *
     * Read more:
     * - [Column summary](@/guides/columns/column-summary/column-summary.md)
     * - [Plugins: `ColumnSummary`](@/api/columnSummary.md)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {object[]|Function}
     * @default undefined
     * @category ColumnSummary
     * @configScope grid
     *
     * @example
     * ```js
     * columnSummary: [
     *   {
     *     sourceColumn: 0,
     *     ranges: [
     *       [0, 2], [4], [6, 8]
     *     ],
     *     type: 'custom',
     *     destinationRow: 4,
     *     destinationColumn: 1,
     *     forceNumeric: true,
     *     reversedRowCoords: true,
     *     suppressDataTypeErrors: false,
     *     readOnly: true,
     *     roundFloat: false,
     *     customFunction(endpoint) {
     *        return 100;
     *     }
     *   }
     * ],
     * ```
     */
    columnSummary: undefined,

    /**
     * The `colWidths` option sets columns' widths, in pixels.
     *
     * The default column width is 50px. To change it, set the `colWidths` option to one of the following:
     *
     * | Setting     | Description                                                                                          | Example                                                           |
     * | ----------- | ---------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
     * | A number    | Set the same width for every column                                                                  | `colWidths: 100`                                                  |
     * | A string    | Set the same width for every column                                                                  | `colWidths: '100px'`                                              |
     * | An array    | Set widths separately for each column,<br>by physical column index                                   | `colWidths: [100, 120, undefined]`                                |
     * | A function  | Set column widths dynamically,<br>on each render, by physical column index                           | `colWidths(physicalColumnIndex) { return physicalColumnIndex * 10; }` |
     * | `undefined` | Used by the [modifyColWidth](@/api/hooks.md#modifyColWidth) hook,<br>to detect column width changes. | `colWidths: undefined`                                            |
     * | `null`      | Same as `undefined`: no width is set,<br>so the {@link AutoColumnSize} plugin sizes the columns        | `colWidths: null`                                                 |
     *
     * A `null` entry in the array and a `null` returned by the function also set no width: the
     * [modifyColWidth](@/api/hooks.md#modifyColWidth) hook receives `undefined` for that column. The
     * {@link AutoColumnSize} plugin stays off there, because any other `colWidths` value turns it off, so such a
     * column gets the default 50px width. A column `width: null` behaves like `undefined` and falls back to
     * `colWidths`.
     *
     * The array and the function address a column by its physical index, so a width stays with its column
     * when the user moves the column. The physical index doesn't change when columns are moved
     * or hidden. When you insert or remove a column with [`alter()`](@/api/core.md#alter), each width of an array
     * `colWidths` stays with its column. A column added after the last one takes the next width in the array.
     * A column inserted between others has no width of its own, and neither has a column inserted after a column
     * the user moved to the end. The array itself is never changed:
     * [`getSettings()`](@/api/core.md#getsettings) returns the array you passed. A function is called with the
     * physical index the column has now. Switching `colWidths` to or from an array, or passing a new array to
     * [`updateSettings()`](@/api/core.md#updatesettings), clears the undo history, the way enabling a plugin does.
     * The [`rowHeights`](#rowHeights) option addresses rows by their physical index in the same way.
     *
     * Setting `colWidths` even for a single column disables the {@link AutoColumnSize} plugin
     * for all columns. For this reason, if you use `colWidths`, we recommend you set a width for each one
     * of your columns. Otherwise, every column with an undefined width defaults back to 50px,
     * which may cut longer columns names.
     *
     * A column resized by dragging keeps its width until the width is re-declared. Passing
     * `colWidths` to [`updateSettings()`](@/api/core.md#updatesettings) re-declares the widths and
     * discards the ones stored by the {@link ManualColumnResize} plugin. To keep the stored widths,
     * leave `colWidths` out of the call.
     *
     * Passing [`manualColumnResize`](#manualColumnResize) as an array in the same call **replaces**
     * the stored widths with that array rather than keeping them.
     *
     * These cases never discard the stored widths:
     *
     * - A `colWidths` **function**. It states no fixed width, so it is left alone.
     * - A grid whose `manualColumnResize` option is already a non-empty array. The plugin replays
     *   that array, so the stored widths stay.
     * - The React, Angular and Vue wrappers, when the `colWidths` prop did not change. An unchanged
     *   prop is not forwarded, so re-applying the same value resets nothing.
     *
     * In each case, call
     * [`ManualColumnResize#clearManualSizes()`](@/api/manualColumnResize.md#clearmanualsizes)
     * followed by `render()`.
     *
     * Read more:
     * - [Column width](@/guides/columns/column-width/column-width.md)
     * - [Hooks: `modifyColWidth`](@/api/hooks.md#modifyColWidth)
     * - [`autoColumnSize`](#autoColumnSize)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {number|number[]|string|string[]|Array<undefined>|Function}
     * @default undefined
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // set every column's width to 100px
     * colWidths: 100,
     *
     * // set every column's width to 100px
     * colWidths: '100px',
     *
     * // set the first (by physical index) column's width to 100
     * // set the second (by physical index) column's width to 120
     * // set the third (by physical index) column's width to `undefined`, so that it defaults to 50px
     * // set any other column's width to the default 50px (note that longer cell values and column names can get cut)
     * colWidths: [100, 120, undefined],
     *
     * // set each column's width individually, using a function
     * colWidths(physicalColumnIndex) {
     *   return physicalColumnIndex * 10;
     * },
     * ```
     */
    colWidths: undefined,

    /**
     * The `commentedCellClassName` option lets you add a CSS class name to cells
     * that have comments.
     *
     * Read more:
     * - [Comments](@/guides/cell-features/comments/comments.md)
     * - [`comments`](#comments)
     * - [`readOnlyCellClassName`](#readOnlyCellClassName)
     * - [`currentRowClassName`](#currentRowClassName)
     * - [`currentHeaderClassName`](#currentHeaderClassName)
     * - [`activeHeaderClassName`](#activeHeaderClassName)
     * - [`invalidCellClassName`](#invalidCellClassName)
     * - [`placeholderCellClassName`](#placeholderCellClassName)
     * - [`readOnlyCellClassName`](#readOnlyCellClassName)
     * - [`noWordWrapClassName`](#noWordWrapClassName)
     * - [`TableClassName`](#TableClassName)
     * - [`className`](#className)
     *
     * @memberof Options#
     * @type {string}
     * @default 'htCommentCell'
     * @category Core
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * // add a `has-comment` CSS class name
     * // to each cell that has a comment
     * commentedCellClassName: 'has-comment',
     * ```
     */
    commentedCellClassName: 'htCommentCell',

    /**
     * @description
     * The `comments` option configures the [`Comments`](@/api/comments.md) plugin.
     *
     * You can set the `comments` option to one of the following:
     *
     * | Setting   | Description                                                                                                                                                                           |
     * | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
     * | `true`    | - Enable the [`Comments`](@/api/comments.md) plugin<br>- Add comment menu items to the [context menu](@/guides/accessories-and-menus/context-menu/context-menu.md)                                 |
     * | `false`   | Disable the [`Comments`](@/api/comments.md) plugin                                                                                                                                    |
     * | An object | - Enable the [`Comments`](@/api/comments.md) plugin<br>- Add comment menu items to the [context menu](@/guides/accessories-and-menus/context-menu/context-menu.md)<br>- Configure comment settings |
     *
     * If you set the `comments` option to an object, you can configure the following comment options:
     *
     * | Option         | Possible settings           | Description                                         |
     * | -------------- | --------------------------- | --------------------------------------------------- |
     * | `displayDelay` | A number (default: `250`)   | Display comments after a delay (in milliseconds)    |
     * | `readOnly`     | `true` \| `false` (default) | `true`: Make comments read-only                     |
     * | `style`        | An object                   | Set comment boxes' `width` and `height` (in pixels) |
     *
     * When a cell has both a comment and a validation error message ([`validationMessages`](#validationmessages)),
     * the comment and the error message open and close together, and on hover both open after `displayDelay`.
     *
     * Read more:
     * - [Comments](@/guides/cell-features/comments/comments.md)
     * - [Context menu](@/guides/accessories-and-menus/context-menu/context-menu.md)
     * - [`width`](#width)
     * - [`height`](#height)
     * - [`readOnly`](#readOnly)
     * - [`commentedCellClassName`](#commentedCellClassName)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {boolean|object[]}
     * @default false
     * @category Comments
     * @configScope grid
     *
     * @example
     * ```js
     * // enable the `Comments` plugin
     * comments: true,
     *
     * // enable the `Comments` plugin
     * // and configure its settings
     * comments: {
     *   // display all comments with a 1-second delay
     *   displayDelay: 1000,
     *   // make all comments read-only
     *   readOnly: true,
     *   // set the default size of all comment boxes
     *   style: {
     *     width: 300,
     *     height: 100
     *   }
     * }
     * ```
     */
    comments: false,

    /**
     * @description
     * The `validationMessages` option shows the message of an invalid cell in a popup next to the cell.
     * The popup opens when the user hovers over the cell, or at once when the user moves to the cell
     * with the keyboard. A click opens it after the hover delay, and an API selection opens nothing.
     * The message comes from the validator's callback or from the
     * [`validationMessage`](#validationmessage) option. The popup's title is the message's own `title`
     * when it has one, and "Error" otherwise.
     *
     * You can set the `validationMessages` option to one of the following:
     *
     * | Setting   | Description           |
     * | --------- | --------------------- |
     * | `false`   | Do not show the popup |
     * | `true`    | Show the popup        |
     *
     * @memberof Options#
     * @type {boolean}
     * @default false
     * @since 20.0.0
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * validationMessages: true,
     * ```
     */
    validationMessages: false,

    /**
     * @description
     * The `contextMenu` option configures the [`ContextMenu`](@/api/contextMenu.md) plugin.
     *
     * You can set the `contextMenu` option to one of the following:
     *
     * | Setting   | Description                                                                                                                                                                                             |
     * | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
     * | `false`   | Disable the [`ContextMenu`](@/api/contextMenu.md) plugin                                                                                                                                                |
     * | `true`    | - Enable the [`ContextMenu`](@/api/contextMenu.md) plugin<br>- Use the [default context menu options](@/guides/accessories-and-menus/context-menu/context-menu.md#context-menu-with-default-options)                 |
     * | An array  | - Enable the [`ContextMenu`](@/api/contextMenu.md) plugin<br>- Modify [individual context menu options](@/guides/accessories-and-menus/context-menu/context-menu.md#context-menu-with-specific-options)              |
     * | An object | - Enable the [`ContextMenu`](@/api/contextMenu.md) plugin<br>- Apply a [custom context menu configuration](@/guides/accessories-and-menus/context-menu/context-menu.md#context-menu-with-a-fully-custom-configuration) |
     *
     * An entry of the array is one of the following:
     *
     * | Entry                   | Description                                                                                                           |
     * | ----------------------- | --------------------------------------------------------------------------------------------------------------------- |
     * | A string                | The key of a predefined item, or `'---------'` for a separator                                                        |
     * | An object with a `name` | An item of your own. With the `key` of a predefined item, it changes that item and keeps the properties it leaves out |
     *
     * Read more:
     * - [Context menu](@/guides/accessories-and-menus/context-menu/context-menu.md)
     * - [Context menu: Context menu with default options](@/guides/accessories-and-menus/context-menu/context-menu.md#context-menu-with-default-options)
     * - [Context menu: Context menu with specific options](@/guides/accessories-and-menus/context-menu/context-menu.md#context-menu-with-specific-options)
     * - [Context menu: Context menu with fully custom configuration options](@/guides/accessories-and-menus/context-menu/context-menu.md#context-menu-with-a-fully-custom-configuration)
     * - [Plugins: `ContextMenu`](@/api/contextMenu.md)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {boolean|string[]|object}
     * @default undefined
     * @category ContextMenu
     * @configScope grid
     *
     * @example
     * ```js
     * // enable the `ContextMenu` plugin
     * // use the default context menu options
     * contextMenu: true,
     *
     * // enable the `ContextMenu` plugin
     * // and modify individual context menu options
     * contextMenu: ['row_above', 'row_below', '---------', 'undo', 'redo'],
     *
     * // enable the `ContextMenu` plugin
     * // and apply a custom context menu configuration
     * contextMenu: {
     *   items: {
     *     'option1': {
     *       name: 'Option 1'
     *     },
     *     'option2': {
     *       name: 'Option 2',
     *       submenu: {
     *         items: [
     *           {
     *             key: 'option2:suboption1',
     *             name: 'Suboption 1',
     *             callback: function(key, options) {
     *               ...
     *             }
     *           },
     *           ...
     *         ]
     *       }
     *     }
     *   }
     * },
     * ```
     */
    contextMenu: undefined,

    /**
     * @description
     * The `copyable` option determines whether a cell's value can be copied to the clipboard or not.
     *
     * You can set the `copyable` option to one of the following:
     *
     * | Setting                                                                                                        | Description                                                                                                            |
     * | -------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
     * | `true` (default)                                                                                               | - On pressing <kbd>**Ctrl**</kbd>/<kbd>**Cmd**</kbd>+<kbd>**C**</kbd>, add the cell's value to the clipboard         |
     * | `false`<br>(default for the [`password`](@/guides/cell-types/password-cell-type/password-cell-type.md) [cell type](#type))        | - On pressing <kbd>**Ctrl**</kbd>/<kbd>**Cmd**</kbd>+<kbd>**C**</kbd>, add an empty string (`""`) to the clipboard   |
     *
     * With `copyable: false`, the cell's value doesn't move through other user actions either: cutting the cell
     * clears it and adds an empty string to the clipboard, and dragging the fill handle from it fills the target
     * cells with empty strings. Data access methods, such as [`getDataAtCell()`](@/api/core.md#getdataatcell), still return
     * the real value, while copy-related methods, such as [`getCopyableData()`](@/api/core.md#getcopyabledata), return an empty string.
     * The `copyable` option is not a security measure: formulas and the [`ExportFile`](@/api/exportFile.md) plugin still read the real value.
     * See [Password cell type: Copy, cut, paste, and autofill](@/guides/cell-types/password-cell-type/password-cell-type.md#copy-cut-paste-and-autofill).
     *
     * Read more:
     * - [Clipboard](@/guides/cell-features/clipboard/clipboard.md)
     * - [Setting options: Cascading configuration](@/guides/configuration/configuration-options/configuration-options.md#cascading-configuration)
     * - [Password cell type](@/guides/cell-types/password-cell-type/password-cell-type.md)
     *
     * @memberof Options#
     * @type {boolean}
     * @default true
     * @category Core
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * // enable copying for each cell of the entire grid
     * copyable: true,
     *
     * // enable copying for individual columns
     * columns: [
     *   {
     *     // enable copying for each cell of this column
     *     copyable: true
     *   },
     *   {
     *     // disable copying for each cell of this column
     *     copyable: false
     *   }
     * ]
     *
     * // enable copying for specific cells
     * cell: [
     *   {
     *     col: 0,
     *     row: 0,
     *     // disable copying for cell (0, 0)
     *     copyable: false,
     *   }
     * ],
     * ```
     */
    copyable: true,

    /**
     * The `copyPaste` option configures the [`CopyPaste`](@/api/copyPaste.md) plugin.
     *
     * You can set the `copyPaste` option to one of the following:
     *
     * | Setting           | Description                                                                                                            |
     * | ----------------- | ---------------------------------------------------------------------------------------------------------------------- |
     * | `true` (default)  | Enable the [`CopyPaste`](@/api/copyPaste.md) plugin with the default configuration                                     |
     * | `false`           | Disable the [`CopyPaste`](@/api/copyPaste.md) plugin                                                                   |
     * | An object         | - Enable the [`CopyPaste`](@/api/copyPaste.md) plugin<br>- Modify the [`CopyPaste`](@/api/copyPaste.md) plugin options |
     *
     * ##### copyPaste: Additional options
     *
     * If you set the `copyPaste` option to an object, you can set the following `CopyPaste` plugin options:
     *
     * | Option                   | Possible settings                                  | Description                                                                                                                                                                                         |
     * | ------------------------ | -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
     * | `columnsLimit`           | A number (default: `Infinity`)                     | The maximum number of columns that can be copied                                                                                                                                                    |
     * | `rowsLimit`              | A number (default: `Infinity`)                     | The maximum number of columns that can be copied                                                                                                                                                    |
     * | `pasteMode`              | `'overwrite'` \| `'shift_down'` \| `'shift_right'` | When pasting:<br>`'overwrite'`: overwrite the currently-selected cells<br>`'shift_down'`: move the currently-selected cells down<br>`'shift_right'`: move the currently-selected cells to the right |
     * | `populateData`           | Boolean (default: `true`)                          | `true`: repeat the pasted data to fill a larger selection<br>`false`: paste the data once, starting at the top-left cell of the selection (top-right in a right-to-left layout) |
     * | `copyColumnHeaders`      | Boolean (default: `false`)                         | `true`: add a context menu option for copying cells along with their nearest column headers                                                                                                         |
     * | `copyColumnGroupHeaders` | Boolean (default: `false`)                         | `true`: add a context menu option for copying cells along with all their related columns headers                                                                                                    |
     * | `copyColumnHeadersOnly`  | Boolean (default: `false`)                         | `true`: add a context menu option for copying column headers nearest to the selected cells (without copying cells)                                                                    |
     * | `uiContainer`            | An HTML element                                    | The UI container for the secondary focusable element                                                                                                                                                |
     *
     * Read more:
     * - [Plugins: `CopyPaste`](@/api/copyPaste.md)
     * - [Guides: Clipboard](@/guides/cell-features/clipboard/clipboard.md)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {object|boolean}
     * @default true
     * @category CopyPaste
     * @configScope grid
     *
     * @example
     * ```js
     * // enable the plugin with the default configuration
     * copyPaste: true // set by default
     *
     * // disable the plugin
     * copyPaste: false,
     *
     * // enable the plugin with a custom configuration
     * copyPaste: {
     *   // set a maximum number of columns that can be copied
     *   columnsLimit: 25,
     *
     *   // set a maximum number of rows that can be copied
     *   rowsLimit: 50,
     *
     *   // set the paste behavior
     *   pasteMode: 'shift_down',
     *
     *   // paste the copied data once, without repeating it over a larger selection
     *   populateData: false,
     *
     *   // add the option to copy cells along with their nearest column headers
     *   copyColumnHeaders: true,
     *
     *   // add the option to copy cells along with all their related columns headers
     *   copyColumnGroupHeaders: true,
     *
     *   // add the option to copy just column headers (without copying cells)
     *   copyColumnHeadersOnly: true,
     *
     *   // set a UI container
     *   uiContainer: document.body,
     * },
     * ```
     */
    copyPaste: true,

    /**
     * The `currentColClassName` option lets you add a CSS class name
     * to each cell of the currently-visible, currently-selected columns.
     *
     * With nested or grouped column headers (the `nestedHeaders` plugin), the class name reaches
     * every header level above the selected column, not only the leaf level.
     *
     * Read more:
     * - [`currentRowClassName`](#currentRowClassName)
     * - [`currentHeaderClassName`](#currentHeaderClassName)
     * - [`activeHeaderClassName`](#activeHeaderClassName)
     * - [`invalidCellClassName`](#invalidCellClassName)
     * - [`placeholderCellClassName`](#placeholderCellClassName)
     * - [`readOnlyCellClassName`](#readOnlyCellClassName)
     * - [`commentedCellClassName`](#commentedCellClassName)
     * - [`noWordWrapClassName`](#noWordWrapClassName)
     * - [`TableClassName`](#TableClassName)
     * - [`className`](#className)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {string}
     * @default undefined
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // add a `your-class-name` CSS class name
     * // to each cell of the currently-visible, currently-selected columns
     * currentColClassName: 'your-class-name',
     * ```
     */
    currentColClassName: undefined,

    /**
     * The `currentHeaderClassName` option lets you add a CSS class name
     * to every currently-visible, currently-selected header.
     *
     * Read more:
     * - [`currentRowClassName`](#currentRowClassName)
     * - [`currentColClassName`](#currentColClassName)
     * - [`activeHeaderClassName`](#activeHeaderClassName)
     * - [`invalidCellClassName`](#invalidCellClassName)
     * - [`readOnlyCellClassName`](#readOnlyCellClassName)
     * - [`commentedCellClassName`](#commentedCellClassName)
     * - [`noWordWrapClassName`](#noWordWrapClassName)
     * - [`TableClassName`](#TableClassName)
     * - [`className`](#className)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {string}
     * @default 'ht__highlight'
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // add an `ht__highlight` CSS class name
     * // to every currently-visible, currently-selected header
     * currentHeaderClassName: 'ht__highlight',
     * ```
     */
    currentHeaderClassName: 'ht__highlight',

    /**
     * The `currentRowClassName` option lets you add a CSS class name
     * to each cell of the currently-visible, currently-selected rows.
     *
     * With multiple row-header columns (added through the `afterGetRowHeaderRenderers` hook), the
     * class name reaches every row-header column, not only the first one.
     *
     * Read more:
     * - [`currentColClassName`](#currentColClassName)
     * - [`currentHeaderClassName`](#currentHeaderClassName)
     * - [`activeHeaderClassName`](#activeHeaderClassName)
     * - [`invalidCellClassName`](#invalidCellClassName)
     * - [`placeholderCellClassName`](#placeholderCellClassName)
     * - [`readOnlyCellClassName`](#readOnlyCellClassName)
     * - [`commentedCellClassName`](#commentedCellClassName)
     * - [`noWordWrapClassName`](#noWordWrapClassName)
     * - [`TableClassName`](#TableClassName)
     * - [`className`](#className)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {string}
     * @default undefined
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // add a `your-class-name` CSS class name
     * // to each cell of the currently-visible, currently-selected rows
     * currentRowClassName: 'your-class-name',
     * ```
     */
    currentRowClassName: undefined,

    /**
     * @description
     * The `customBorders` option configures the [`CustomBorders`](@/api/customBorders.md) plugin.
     *
     * To enable the [`CustomBorders`](@/api/customBorders.md) plugin
     * (and add its menu items to the [context menu](@/guides/accessories-and-menus/context-menu/context-menu.md)),
     * set the `customBorders` option to `true`.
     *
     * To enable the [`CustomBorders`](@/api/customBorders.md) plugin
     * and add a predefined border around a particular cell,
     * set the `customBorders` option to an array of objects.
     * Each object represents a border configuration for one cell, and has the following properties:
     *
     * | Property | Sub-properties                | Types                                                 | Description                                                       |
     * | -------- | ----------------------------- | ----------------------------------------------------- | ----------------------------------------------------------------- |
     * | `row`    | -                             | `row`: Number                                         | The cell's row coordinate.                                        |
     * | `col`    | -                             | `col`: Number                                         | The cell's column coordinate.                                     |
     * | `start`  | `width`<br>`color`<br>`style` | `width`: Number<br>`color`: String<br>`style`: String | If the [layout direction](@/guides/internationalization/layout-direction/layout-direction.md) is LTR (default): `start` sets the width (`width`), color (`color`) and style (`style`) of the left-hand border.<br><br>If the [layout direction](@/guides/internationalization/layout-direction/layout-direction.md) is RTL: `start` sets the width (`width`), color (`color`) and style (`style`) of the right-hand border. |
     * | `end`    | `width`<br>`color`<br>`style` | `width`: Number<br>`color`: String<br>`style`: String | If the [layout direction](@/guides/internationalization/layout-direction/layout-direction.md) is LTR (default): `end` sets the width (`width`), color (`color`) and style (`style`) of the right-hand border.<br><br>If the [layout direction](@/guides/internationalization/layout-direction/layout-direction.md) is RTL: `end` sets the width (`width`), color (`color`) and style (`style`) of the left-hand border. |
     * | `top`    | `width`<br>`color`<br>`style` | `width`: Number<br>`color`: String<br>`style`: String | Sets the width (`width`), color (`color`) and style (`style`) of the top border. |
     * | `bottom` | `width`<br>`color`<br>`style` | `width`: Number<br>`color`: String<br>`style`: String | Sets the width (`width`), color (`color`) and style (`style`) of the bottom border. |
     *
     * To enable the [`CustomBorders`](@/api/customBorders.md) plugin
     * and add a predefined border around a range of cells,
     * set the `customBorders` option to an array of objects.
     * Each object represents a border configuration for a single range of cells, and has the following properties:
     *
     * | Property | Sub-properties                               | Types                                                            | Description                                                                                  |
     * | -------- | -------------------------------------------- | ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
     * | `range`  | `from` {`row`, `col`}<br>`to` {`row`, `col`} | `from`: Object<br>`to`: Object<br>`row`: Number<br>`col`: Number | If the [layout direction](@/guides/internationalization/layout-direction/layout-direction.md) is LTR (default):<br>- `from` selects the range's top-left corner.<br>- `to` selects the range's bottom-right corner.<br><br>If the [layout direction](@/guides/internationalization/layout-direction/layout-direction.md) is RTL: <br>- `from` selects the range's top-right corner.<br>- `to` selects the range's bottom-left corner. |
     * | `start`  | `width`<br>`color`<br>`style` | `width`: Number<br>`color`: String<br>`style`: String | If the [layout direction](@/guides/internationalization/layout-direction/layout-direction.md) is LTR (default): `start` sets the width (`width`), color (`color`) and style (`style`) of the left-hand border.<br><br>If the [layout direction](@/guides/internationalization/layout-direction/layout-direction.md) is RTL: `start` sets the width (`width`), color (`color`) and style (`style`) of the right-hand border. |
     * | `end`    | `width`<br>`color`<br>`style` | `width`: Number<br>`color`: String<br>`style`: String | If the [layout direction](@/guides/internationalization/layout-direction/layout-direction.md) is LTR (default): `end` sets the width (`width`), color (`color`) and style (`style`) of the right-hand border.<br><br>If the [layout direction](@/guides/internationalization/layout-direction/layout-direction.md) is RTL: `end` sets the width (`width`), color (`color`) and style (`style`) of the left-hand border. |
     * | `top`    | `width`<br>`color`<br>`style` | `width`: Number<br>`color`: String<br>`style`: String | Sets the width (`width`), color (`color`) and style (`style`) of the top border. |
     * | `bottom` | `width`<br>`color`<br>`style` | `width`: Number<br>`color`: String<br>`style`: String | Sets the width (`width`), color (`color`) and style (`style`) of the bottom border. |
     *
     * Read more:
     * - [Formatting cells: Custom cell borders](@/guides/cell-features/formatting-cells/formatting-cells.md#custom-cell-borders)
     * - [Context menu](@/guides/accessories-and-menus/context-menu/context-menu.md)
     * - [Plugins: `CustomBorders`](@/api/customBorders.md)
     * - [Layout direction](@/guides/internationalization/layout-direction/layout-direction.md)
     * - [`layoutDirection`](#layoutDirection)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {boolean|object[]}
     * @default false
     * @category CustomBorders
     * @configScope grid
     *
     * @example
     * ```js
     * // enable the `CustomBorders` plugin
     * customBorders: true,
     *
     * // enable the `CustomBorders` plugin
     * // and add a predefined border for a particular cell
     * customBorders: [
     *   // add an object with a border configuration for one cell
     *   {
     *     // set the cell's row coordinate
     *     row: 2,
     *     // set the cell's column coordinate
     *     col: 2,
     *     // set the left/right border's width and color
     *     start: {
     *       width: 2,
     *       color: 'red'
     *     },
     *     // set the right/left border's width, color and style
     *     end: {
     *       width: 1,
     *       color: 'green',
     *       style: 'dashed'
     *     },
     *     // add the default top border (1px solid black)
     *     top: true,
     *     // hide the bottom border
     *     bottom: false
     *   }
     * ],
     *
     * // enable the `CustomBorders` plugin
     * // and add a predefined border for a range of cells
     * customBorders: [
     *   // add an object with a border configuration for one range of cells
     *   {
     *     // select a range of cells
     *     range: {
     *       // set the range's top-left corner
     *       from: {
     *         row: 1,
     *         col: 1
     *       },
     *       // set the range's bottom-right corner
     *       to: {
     *         row: 3,
     *         col: 4
     *       }
     *     },
     *     // set the left/right border's width, color and style
     *     start: {
     *       width: 2,
     *       color: 'red',
     *       style: 'dashed'
     *     },
     *     // set the right/left border's width and color
     *     end: {},
     *     // set the top border's width and color
     *     top: {},
     *     // set the bottom border's width and color
     *     bottom: {}
     *   }
     * ],
     * ```
     */
    customBorders: false,

    /**
     * @description
     * The `customBordersProgressive` option controls how a large [`customBorders`](#customborders)
     * configuration is applied at initialization.
     *
     * By default (`false`), all custom borders are built synchronously before the first render, which
     * can block the initial paint when the configuration contains a very large number of borders.
     *
     * Set it to `true` to apply the borders in background batches after the grid has rendered: the
     * grid becomes interactive immediately and the borders fill in progressively. Pass an object to
     * tune the batch size, for example `{ chunkSize: 5000 }`.
     *
     * When enabled, [`getBorders()`](@/api/customBorders.md#getborders) and the borders' cell meta
     * are populated incrementally, so they may be incomplete until the
     * [`afterCustomBordersUpdate`](@/api/hooks.md#aftercustombordersupdate) hook fires.
     *
     * When you replace [`customBorders`](#customborders) with `updateSettings()`, the borders that are
     * already drawn stay visible until the new ones are applied. A border missing from the new
     * configuration disappears when the load ends.
     *
     * @since 18.1.0
     * @memberof Options#
     * @type {boolean|object}
     * @default false
     * @category CustomBorders
     * @configScope grid
     *
     * @example
     * ```js
     * // apply a large custom-borders config in background batches
     * customBorders: [ / * ...many borders... * / ],
     * customBordersProgressive: true,
     *
     * // tune the batch size
     * customBordersProgressive: { chunkSize: 5000 },
     * ```
     */
    customBordersProgressive: false,

    /**
     * @description
     * The `data` option sets the initial [data](@/guides/getting-started/binding-to-data/binding-to-data.md) of your Handsontable instance.
     *
     * Handsontable's data is bound to your source data by reference (i.e. when you edit Handsontable's data, your source data alters as well).
     *
     * You can set the `data` option:
     * - Either to an [array of arrays](@/guides/getting-started/binding-to-data/binding-to-data.md#array-of-arrays).
     * - Or to an [array of objects](@/guides/getting-started/binding-to-data/binding-to-data.md#array-of-objects).
     *
     * If you don't set the `data` option (or set it to `null`), Handsontable renders as an empty 5x5 grid by default.
     *
     * Unless you set the [`columns`](#columns) or [`dataSchema`](#dataSchema) option, Handsontable reads the number
     * of columns from the first row of `data`. If that row has no fields (for example, `[{}]`, `[null]`, or
     * `[[], [1, 2]]`), the grid displays rows with no cells, and values in later rows are not displayed. For such data,
     * Handsontable logs a console warning. Two cases log no warning: an empty `data: []`, and an array of empty arrays
     * (`[[]]`) while [`allowInsertColumn`](#allowInsertColumn) is on, because writing to it creates the columns. The check
     * runs when the data loads, so set `columns` together with `data`. A `columns` option that arrives in a later
     * update (for example, from a column component rendered after the grid) can come too late to stop the warning.
     *
     * When used inside the [`columns`](#columns) option, `data` has a different meaning: it acts as a property name
     * (or a dot-separated path) pointing to the field in each data row object that this column reads from and writes to.
     * In this context, `data` is not the full dataset but a column accessor string.
     *
     * Read more:
     * - [Binding to data](@/guides/getting-started/binding-to-data/binding-to-data.md)
     * - [`dataSchema`](#dataSchema)
     * - [`startRows`](#startRows)
     * - [`startCols`](#startCols)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {Array[]|object[]}
     * @default undefined
     * @category Core
     * @configScope grid columns
     *
     * @example
     * ```js
     * // as an array of arrays
     * data: [
     *   ['A', 'B', 'C'],
     *   ['D', 'E', 'F'],
     *   ['G', 'H', 'J']
     * ]
     *
     * // as an array of objects
     * data: [
     *   {id: 1, name: 'Ted Right'},
     *   {id: 2, name: 'Frank Honest'},
     *   {id: 3, name: 'Joan Well'},
     *   {id: 4, name: 'Gail Polite'},
     *   {id: 5, name: 'Michael Fair'},
     * ]
     *
     * // as a column accessor inside `columns`
     * columns: [
     *   { data: 'id' },
     *   { data: 'name' }
     * ]
     * ```
     */
    data: undefined,

    /**
     * @description
     * When set, the table loads data from an async provider (e.g. a REST API) instead of a static `data` array.
     * Use the **object** form with every key defined: **`rowId`**, **`fetchRows`**, **`onRowsCreate`**, **`onRowsUpdate`**,
     * and **`onRowsRemove`**. All five are required on that object so paging, row identity, and create, update, and remove
     * map cleanly to your backend. Pair with **`pagination`** for server-side paging.
     * The optional **`refetchAfterCreate`** key (default `true`) controls whether a successful **`onRowsCreate`** is followed by a
     * `fetchRows` refetch of the current query. Set it to `false` when your `onRowsCreate` applies the server response to the
     * grid itself, for example to keep a new row on the current page while the grid is sorted. With **`pagination`** enabled,
     * a skipped refetch leaves the row total and the page count stale until the next `fetchRows` call, so reconcile them yourself.
     * Valid cell edits apply at once; if **`onRowsUpdate`** fails or **`beforeRowsMutation`** blocks the update, affected cells roll back.
     *
     * A string **`rowId`** is read the same way as the [`rowId`](#rowid) option: a property named exactly as the string
     * wins, dots included, and otherwise the dots read a nested property. **`rowId`** can also be a function that
     * receives the source row and returns its id. Keep that function as a stable reference: a new function passed
     * on each [`updateSettings()`](@/api/core.md#updatesettings) call counts as a new key and fires
     * [`afterRowIdsReset`](@/api/hooks.md#afterrowidsreset).
     *
     * Set it to `null` to turn server-backed loading off again, for example through
     * [`updateSettings()`](@/api/core.md#updatesettings).
     *
     * Passing another `dataProvider` object through [`updateSettings()`](@/api/core.md#updatesettings) reloads the
     * rows. Passing the same object again keeps the rows and sends no request, unless the same call also passes
     * [`pagination`](#pagination), [`columnSorting`](#columnsorting), [`filters`](#filters), or
     * [`columns`](#columns): those reset the page, sort, or filters, so the rows are fetched again. The React and
     * Angular wrappers pass only the settings that changed, so in React keep the object stable (create it with
     * `useMemo`). A change made inside the same object is used by the next request; to load the rows right away,
     * call [`fetchData()`](@/api/dataProvider.md#fetchdata).
     *
     * While the [`sheetsBar`](#sheetsbar) option is enabled, a grid-level `dataProvider` is ignored (with one console
     * warning), and the grid gets it back when you turn the sheets bar off. Declare `dataProvider` in the `settings` of
     * each sheet that loads from a server instead, and change it with
     * [`updateSheetSettings()`](@/api/sheetsBar.md#updatesheetsettings). If you keep a grid-level `dataProvider`
     * anyway, pass the same object every time: a framework wrapper that builds a new object on every render
     * re-configures the sheet you see.
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @since 17.1.0
     * @memberof Options#
     * @type {object|null}
     * @default undefined
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * dataProvider: {
     *   rowId: 'id',
     *   fetchRows: async (queryParameters, { signal }) => {
     *     const { page, pageSize, sort, filters } = queryParameters;
     *     const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
     *
     *     if (sort) {
     *       params.set('sortBy', sort.prop);
     *       params.set('sortDir', sort.order);
     *     }
     *
     *     const res = await fetch(`/api/products?${params}`, { signal });
     *     const json = await res.json();
     *
     *     return { rows: json.data, totalRows: json.total };
     *   },
     *   onRowsCreate: async ({ position, referenceRowId, rowsAmount }) => { ... },
     *   onRowsUpdate: async (rows) => { ... },
     *   onRowsRemove: async (rowIds) => { ... },
     *   // Optional: set to `false` to skip the automatic refetch after a successful create (default `true`).
     *   // refetchAfterCreate: false,
     * },
     * ```
     */
    dataProvider: undefined,

    /**
     * @description
     * If `true`, Handsontable will interpret the dots in the columns mapping as a nested object path. If your dataset contains
     * the dots in the object keys and you don't want Handsontable to interpret them as a nested object path, set this option to `false`.
     *
     * The option only works when defined in the global table settings.
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @since 14.4.0
     * @memberof Options#
     * @type {boolean}
     * @default true
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // All dots are interpreted as nested object paths
     * dataDotNotation: true,
     * data: [
     *   { id: 1, name: { first: 'Ted', last: 'Right' }, user: { address: '1234 Any Street' } },
     * ],
     * columns={[
     *   { data: 'name.first' },
     *   { data: 'user.address' },
     * ]},
     * ```
     * ```js
     * // All dots are interpreted as simple object keys
     * dataDotNotation: false,
     * data: [
     *   { id: 1, 'name.first': 'Ted', 'user.address': '1234 Any Street' },
     * ],
     * columns={[
     *   { data: 'name.first' },
     *   { data: 'user.address' },
     * ]},
     * ```
     */
    dataDotNotation: true,

    /**
     * @description
     * When the [`data`](#data) option is set to an [array of objects](@/guides/getting-started/binding-to-data/binding-to-data.md#array-of-objects)
     * (or is empty), the `dataSchema` option defines the structure of new rows.
     *
     * Using the `dataSchema` option, you can start out with an empty grid.
     *
     * You can set the `dataSchema` option to one of the following:
     * - An object
     * - A function
     *
     * If you don't set the [`columns`](#columns) option, `dataSchema` also defines the columns of the grid.
     * When you change it with [`updateSettings()`](@/api/core.md#updatesettings) and the columns it defines change,
     * Handsontable resets the column and row index state, as it does for a new [`columns`](#columns) value.
     * Sorting, filtering, and columns that users moved, hid, or resized start over. Options you declare in your
     * settings apply again. A change that only affects the default values of new rows resets nothing.
     * A new [`data`](#data) value alone doesn't reset the index state.
     *
     * Read more:
     * - [Binding to data: Array of objects with custom data schema](@/guides/getting-started/binding-to-data/binding-to-data.md#array-of-objects-with-custom-data-schema)
     * - [Binding to data: Function data source and schema](@/guides/getting-started/binding-to-data/binding-to-data.md#function-data-source-and-schema)
     * - [`data`](#data)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {object|Function}
     * @default undefined
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // with `dataSchema`, you can start with an empty grid
     * data: null,
     * dataSchema: {id: null, name: {first: null, last: null}, address: null},
     * colHeaders: ['ID', 'First Name', 'Last Name', 'Address'],
     * columns: [
     *   {data: 'id'},
     *   {data: 'name.first'},
     *   {data: 'name.last'},
     *   {data: 'address'}
     * ],
     * startRows: 5,
     * minSpareRows: 1
     * ```
     */
    dataSchema: undefined,

    /**
     * The `rowId` option gives each row an id that stays with the row's record when you sort, filter, move,
     * trim, insert, or remove rows, and when you undo or redo any of those actions.
     *
     * Read a row's id with [`getRowId()`](@/api/core.md#getrowid), and find a row by its id with
     * [`getVisualRowById()`](@/api/core.md#getvisualrowbyid) or [`getPhysicalRowById()`](@/api/core.md#getphysicalrowbyid).
     *
     * You can set the `rowId` option to one of the following:
     *
     * | Setting    | Description                                                                              |
     * | ---------- | ---------------------------------------------------------------------------------------- |
     * | A string   | The property that holds the id in each row object (for example, `'id'` or `'meta.id'`), or the index of that value in each row array |
     * | A function | A function that receives the source row and returns its id                               |
     * | `true`     | Handsontable generates the ids: a number for each row, never reused within the instance   |
     * | `false`    | No row ids                                                                               |
     *
     * For a string with a dot, a property named exactly as the string wins (`{ 'meta.id': 'SKU-4821' }`), as it does
     * for a column's `data` property. Otherwise, the dots read a nested property (`{ meta: { id: 'SKU-4821' } }`), even
     * when [`dataDotNotation`](#datadotnotation) is `false` and a column with the same `data` shows nothing.
     *
     * Keep the ids unique. If two rows share an id, the lookups return the row with the lower physical index.
     *
     * Generated ids follow the physical rows. [`loadData()`](@/api/core.md#loaddata) gives every row a new id,
     * and [`updateData()`](@/api/core.md#updatedata) keeps the ids of the rows that stay, by position. To keep
     * ids across data loads, store them in the data and use a string or a function.
     *
     * When the [`dataProvider`](#dataprovider) option sets its own `rowId`, Handsontable reads row ids with
     * `dataProvider.rowId`, and ignores the `rowId` option.
     *
     * Read more:
     * - [Row identity](@/guides/rows/row-identity/row-identity.md)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @since 19.0.0
     * @memberof Options#
     * @type {string|Function|boolean}
     * @default undefined
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // read the id from the `id` property of each row object
     * rowId: 'id',
     *
     * // read the id with a function (return `null` while a row lacks the values, as an empty row does)
     * rowId: (row) => (row.country == null || row.code == null ? null : `${row.country}-${row.code}`),
     *
     * // let Handsontable generate the ids
     * rowId: true,
     * ```
     */
    rowId: undefined,

    /**
     * Configures the date format for date cells using an
     * [`Intl.DateTimeFormat`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/DateTimeFormat/DateTimeFormat)
     * options object.
     *
     * The locale is controlled separately via the [`locale`](@/api/options.md#locale) option.
     *
     * ::: tip Source data format
     * Source data must be in ISO 8601 date format (`YYYY-MM-DD`). Otherwise operations such
     * as sorting and filtering can be unstable or unpredictable. The `dateFormat` object affects only how dates are
     * displayed; the underlying value should remain ISO.
     *
     * Time-related options (`hour`, `minute`, `second`, `timeStyle`, `hour12`, `hourCycle`,
     * `fractionalSecondDigits`) only affect display and always render midnight (`00:00:00`) for
     * `date`/`intl-date` cells, because their source data is date-only. For editable date *and*
     * time values, use the [`intl-datetime` cell type](@/guides/cell-types/datetime-cell-type/datetime-cell-type.md).
     * :::
     *
     * **Style shortcuts:**
     *
     * | Property     | Possible values                                    | Description                                              |
     * | ------------ | -------------------------------------------------- | -------------------------------------------------------- |
     * | `dateStyle`  | `'full'`, `'long'`, `'medium'`, `'short'`          | Date formatting style (expands to weekday, day, month, year, era) |
     *
     * **Date-time component options:**
     *
     * | Property                 | Possible values                                                                 | Description                          |
     * | ------------------------ | ------------------------------------------------------------------------------- | ------------------------------------ |
     * | `weekday`                | `'long'`, `'short'`, `'narrow'`                                                 | Representation of the weekday        |
     * | `era`                    | `'long'`, `'short'`, `'narrow'`                                                 | Representation of the era            |
     * | `year`                   | `'numeric'`, `'2-digit'`                                                        | Representation of the year           |
     * | `month`                  | `'numeric'`, `'2-digit'`, `'long'`, `'short'`, `'narrow'`                       | Representation of the month          |
     * | `day`                    | `'numeric'`, `'2-digit'`                                                        | Representation of the day            |
     * | `dayPeriod`              | `'narrow'`, `'short'`, `'long'`                                                 | Day period (e.g. "am", "noon")       |
     * | `hour`                   | `'numeric'`, `'2-digit'`                                                        | Representation of the hour           |
     * | `minute`                 | `'numeric'`, `'2-digit'`                                                        | Representation of the minute         |
     * | `second`                 | `'numeric'`, `'2-digit'`                                                        | Representation of the second         |
     * | `fractionalSecondDigits` | `1`, `2`, `3`                                                                   | Fraction-of-second digits            |
     * | `timeZoneName`           | `'long'`, `'short'`, `'shortOffset'`, `'longOffset'`, `'shortGeneric'`, `'longGeneric'` | Time zone display                 |
     *
     * **Locale and other options:**
     *
     * | Property          | Possible values                                    | Description                    |
     * | ----------------- | -------------------------------------------------- | ------------------------------ |
     * | `localeMatcher`   | `'best fit'` (default), `'lookup'`                  | Locale matching algorithm      |
     * | `calendar`        | `'chinese'`, `'gregory'`, `'persian'`, etc.        | Calendar to use                |
     * | `numberingSystem` | `'latn'`, `'arab'`, `'hans'`, etc.                 | Numbering system               |
     * | `timeZone`        | IANA time zone (e.g. `'UTC'`, `'America/New_York'`) | Time zone for formatting       |
     * | `hour12`          | `true`, `false`                                    | Use 12-hour vs 24-hour time   |
     * | `hourCycle`       | `'h11'`, `'h12'`, `'h23'`, `'h24'`                 | Hour cycle                     |
     * | `formatMatcher`   | `'basic'`, `'best fit'` (default)                  | Format matching algorithm      |
     *
     * For complete reference, see [MDN: Intl.DateTimeFormat](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/DateTimeFormat/DateTimeFormat).
     *
     * Read more:
     * - [Date cell type](@/guides/cell-types/date-cell-type/date-cell-type.md)
     * - [`locale`](@/api/options.md#locale)
     *
     * @memberof Options#
     * @type {Intl.DateTimeFormatOptions}
     * @default { year: 'numeric', month: '2-digit', day: '2-digit' }
     * @category Core
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * columns: [
     *   {
     *     type: 'date',
     *     locale: 'en-US',
     *     dateFormat: {
     *       dateStyle: 'short'
     *     }
     *   }
     * ]
     * ```
     */
    dateFormat: { year: 'numeric', month: '2-digit', day: '2-digit' },

    /**
     * Configures the time format for `intl-time` cells using an
     * [`Intl.DateTimeFormat`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/DateTimeFormat/DateTimeFormat)
     * options object. The locale is controlled separately via the [`locale`](@/api/options.md#locale) option.
     *
     * ::: tip Source data format
     * Source data must be in 24-hour time format (`HH:mm`, `HH:mm:ss`, or `HH:mm:ss.SSS`), matching
     * the HTML `input type="time"` value. Otherwise operations such as sorting and filtering can be unstable or unpredictable.
     * The `timeFormat` object affects only how times are displayed; the underlying value should remain in that format.
     * :::
     *
     * **Style shortcuts:**
     *
     * | Property     | Possible values                                    | Description                                              |
     * | ------------ | -------------------------------------------------- | -------------------------------------------------------- |
     * | `timeStyle`  | `'full'`, `'long'`, `'medium'`, `'short'`          | Time formatting style (expands to hour, minute, second, timeZoneName) |
     *
     * **Time component options:**
     *
     * | Property                 | Possible values                                                                 | Description                          |
     * | ------------------------ | ------------------------------------------------------------------------------- | ------------------------------------ |
     * | `hour`                   | `'numeric'`, `'2-digit'`                                                        | Representation of the hour           |
     * | `minute`                 | `'numeric'`, `'2-digit'`                                                        | Representation of the minute         |
     * | `second`                 | `'numeric'`, `'2-digit'`                                                        | Representation of the second         |
     * | `fractionalSecondDigits` | `1`, `2`, `3`                                                                   | Fraction-of-second digits            |
     * | `dayPeriod`              | `'narrow'`, `'short'`, `'long'`                                                 | Day period (e.g. "am", "noon")       |
     * | `timeZoneName`           | `'long'`, `'short'`, `'shortOffset'`, `'longOffset'`, `'shortGeneric'`, `'longGeneric'` | Time zone display                 |
     *
     * **Locale and other options:**
     *
     * | Property          | Possible values                                    | Description                    |
     * | ----------------- | -------------------------------------------------- | ------------------------------ |
     * | `localeMatcher`   | `'best fit'` (default), `'lookup'`                  | Locale matching algorithm      |
     * | `timeZone`        | IANA time zone (e.g. `'UTC'`, `'America/New_York'`) | Time zone for formatting       |
     * | `hour12`          | `true`, `false`                                    | Use 12-hour vs 24-hour time   |
     * | `hourCycle`       | `'h11'`, `'h12'`, `'h23'`, `'h24'`                 | Hour cycle                     |
     * | `formatMatcher`   | `'basic'`, `'best fit'` (default)                  | Format matching algorithm      |
     *
     * For complete reference, see [MDN: Intl.DateTimeFormat](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/DateTimeFormat/DateTimeFormat).
     *
     * Read more:
     * - [Time cell type](@/guides/cell-types/time-cell-type/time-cell-type.md)
     * - [`locale`](@/api/options.md#locale)
     *
     * @memberof Options#
     * @type {object}
     * @default { hour: '2-digit', minute: '2-digit' }
     * @category Core
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * columns: [
     *   {
     *     type: 'intl-time',
     *     locale: 'en-US',
     *     timeFormat: {
     *       timeStyle: 'medium'
     *     }
     *   }
     * ]
     * ```
     */
    timeFormat: { hour: '2-digit', minute: '2-digit' },

    /**
     * Configures the date-time format for `intl-datetime` cells using an
     * [`Intl.DateTimeFormat`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/DateTimeFormat/DateTimeFormat)
     * options object. The locale is controlled separately via the [`locale`](@/api/options.md#locale) option.
     *
     * ::: tip Source data format
     * Source data must be in ISO 8601 date-time format (`YYYY-MM-DDTHH:mm:ss`; a date-only
     * `YYYY-MM-DD` value is treated as midnight). Otherwise operations such as sorting and filtering
     * can be unstable or unpredictable. The `dateTimeFormat` object affects only how values are
     * displayed; the underlying value should remain ISO.
     * :::
     *
     * For the full list of supported properties, see
     * [MDN: Intl.DateTimeFormat](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/DateTimeFormat/DateTimeFormat).
     *
     * Read more:
     * - [Date-time cell type](@/guides/cell-types/datetime-cell-type/datetime-cell-type.md)
     * - [`locale`](@/api/options.md#locale)
     *
     * @since 18.1.0
     * @memberof Options#
     * @type {object}
     * @default { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }
     * @category Core
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * columns: [
     *   {
     *     type: 'intl-datetime',
     *     locale: 'en-US',
     *     dateTimeFormat: {
     *       dateStyle: 'medium',
     *       timeStyle: 'short'
     *     }
     *   }
     * ]
     * ```
     */
    dateTimeFormat: {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    },

    /**
     * The `defaultDate` option configures the date pre-selected in the date picker editor
     * when opening an empty [`date`](@/guides/cell-types/date-cell-type/date-cell-type.md) cell for editing.
     *
     * The option accepts a string in ISO 8601 format (`YYYY-MM-DD`).
     *
     * ::: tip
     * `defaultDate` affects only the date picker's initial selection when the cell is empty.
     * It does not automatically populate empty cells with this date - the cell's value remains empty
     * until the user confirms a selection.
     * :::
     *
     * This option can be set at any level of the [cascading configuration](@/guides/configuration/configuration-options/configuration-options.md#cascading-configuration):
     * the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options), the [`columns`](#columns) level, the [`cells`](#cells) level, and the [`cell`](#cell) level.
     *
     * Read more:
     * - [Date cell type](@/guides/cell-types/date-cell-type/date-cell-type.md)
     * - [`dateFormat`](#dateFormat)
     *
     * @memberof Options#
     * @type {string}
     * @default undefined
     * @category Core
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * columns: [
     *   {
     *     type: 'date',
     *     defaultDate: '2015-02-02'
     *   }
     * ],
     * ```
     */
    defaultDate: undefined,

    /**
     * @description
     * The `dependsOn` option lists the columns a column's values are computed from, in the same row. Set it
     * on a column whose values come from a [`valueGetter`](#valuegetter) or a renderer, so the
     * [`PendingChanges`](@/api/pendingChanges.md) plugin can show what a pending change does to it (the
     * `showImpact` setting of the [`pendingChanges`](#pendingchanges) option).
     *
     * Each entry is a column's [`data`](#data) property, a string or a number, as in the `dependsOn` of the
     * AsyncValues calls. A number names the column whose `data` is that number (`columns: [{ data: 2 }]`); with
     * array rows and no [`columns`](#columns) option, a column's property is its physical index, so there a
     * number names the column at that index. A column that follows another computed column follows that
     * column's columns too. An entry that names no column, or the column itself, is ignored with one warning.
     * Without `pendingChanges.showImpact` the option is not read.
     *
     * Set it per column. Like any column option it cascades, so a `dependsOn` set at the grid level applies to
     * every column, and every column then follows the columns it names.
     *
     * Read more:
     * - [Pending changes](@/guides/data-management/pending-changes/pending-changes.md)
     *
     * @memberof Options#
     * @type {Array<string|number>}
     * @default undefined
     * @since 20.0.0
     * @category PendingChanges
     * @configScope columns
     *
     * @example
     * ```js
     * columns: [
     *   { data: 'quantity', type: 'numeric' },
     *   { data: 'price', type: 'numeric' },
     *   {
     *     data: 'total',
     *     type: 'numeric',
     *     readOnly: true,
     *     // the total follows the quantity and the price of its row
     *     dependsOn: ['quantity', 'price'],
     *     valueGetter(value, row) {
     *       return this.getDataAtRowProp(row, 'quantity') * this.getDataAtRowProp(row, 'price');
     *     },
     *   },
     * ],
     * ```
     */
    dependsOn: undefined,

    /**
     * @description
     * The `disableVisualSelection` option configures how
     * [selection](@/guides/cell-features/selection/selection.md) is shown.
     *
     * You can set the `disableVisualSelection` option to one of the following:
     *
     * | Setting           | Description                                                                                         |
     * | ----------------- | --------------------------------------------------------------------------------------------------- |
     * | `false` (default) | - Show single-cell selection<br>- Show range selection<br>- Show header selection                   |
     * | `true`            | - Don't show single-cell selection<br>- Don't show range selection<br>- Don't show header selection |
     * | `'current'`       | - Don't show single-cell selection<br>- Show range selection<br>- Show header selection             |
     * | `'area'`          | - Show single-cell selection<br>- Don't show range selection<br>- Show header selection             |
     * | `'header'`        | - Show single-cell selection<br>- Show range selection<br>- Don't show header selection             |
     * | An array          | A combination of `'current'`, `'area'`, and/or `'header'`                                           |
     *
     * The current-row and current-column indicators
     * ([`currentRowClassName`](#currentRowClassName) and [`currentColClassName`](#currentColClassName))
     * are selection feedback rather than header selection, so `'header'` does not remove them. They are
     * hidden only when every selection type is off – `true`, or an array holding all of `'current'`,
     * `'area'`, and `'header'`. The classes also mark the current row's and column's header cell, as
     * they do with `false`, so `'header'` still leaves your `currentRowClassName` and
     * `currentColClassName` on those header cells.
     *
     * When set to any non-`false` value, the second-click deselect behavior
     * (Ctrl/Cmd+click on an already-selected cell removing it from a multi-cell selection)
     * is also skipped. Without visible feedback, toggling layers off can cause unexpected
     * highlight jumps.
     *
     * Read more:
     * - [Selection](@/guides/cell-features/selection/selection.md)
     *
     * @memberof Options#
     * @type {boolean|string|string[]}
     * @default false
     * @category Core
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * // don't show single-cell selection
     * // don't show range selection
     * // don't show header selection
     * disableVisualSelection: true,
     *
     * // don't show single-cell selection
     * // show range selection
     * // show header selection
     * disableVisualSelection: 'current',
     *
     * // don't show single-cell selection
     * // don't show range selection
     * // show header selection
     * disableVisualSelection: ['current', 'area'],
     * ```
     */
    disableVisualSelection: false,

    /**
     * @description
     * The `dialog` option configures the [`Dialog`](@/api/dialog.md) plugin.
     *
     * You can set the `dialog` option to one of the following:
     *
     * | Setting   | Description                                                                 |
     * | --------- | --------------------------------------------------------------------------- |
     * | `false`   | Disable the [`Dialog`](@/api/dialog.md) plugin                              |
     * | `true`    | Enable the [`Dialog`](@/api/dialog.md) plugin with default options          |
     *
     * ##### dialog: Additional options
     *
     * | Option                   | Possible settings                                                                                                               | Description                             |
     * | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------|
     * | `template`               | Object with the template configuration (default: `null`).                                                                       | The template of the dialog allows to use prebuild templates |
     * | `template.type`          | The type of the template ('confirm')                                                                                            | The type of the template                |
     * | `template.title`         | The title of the template                                                                                                       | The title of the template               |
     * | `template.description`   | The description of the template                                                                                                 | The description of the template         |
     * | `template.buttons`       | Array of objects with the buttons configuration (default: `[]`)                                                                 | The buttons of the template             |
     * | `template.buttons.text`  | The text of the button                                                                                                          | The text of the button                  |
     * | `template.buttons.type`  | The type of the button (`'primary'` \| `'secondary'`)                                                                           | The type of the button                  |
     * | `template.buttons.callback` | The callback function to trigger when the button is clicked                                                                  | The callback function to trigger when the button is clicked |
     * | `content`                | A string, HTMLElement or DocumentFragment (default: `''`)                                                                       | The content of the dialog               |
     * | `customClassName`        | A string (default: `''`)                                                                                                        | The custom class name of the dialog     |
     * | `background`             | One of the options: `'solid'` or `'semi-transparent'` (default: `'solid'`)                                                      | The background of the dialog            |
     * | `contentBackground`      | Boolean (default: `false`)                                                                                                      | Whether to show the content background  |
     * | `animation`              | Boolean (default: `true`)                                                                                                       | Whether to show the animation           |
     * | `closable`               | Boolean (default: `false`)                                                                                                      | Whether to make the dialog closable     |
     * | `a11y`                   | Object with accessibility options (default: `{ role: 'dialog', ariaLabel: 'Dialog', ariaLabelledby: '', ariaDescribedby: '' }`) | Accessibility options for the dialog    |
     * | `a11y.role`              | The role of the dialog (`'dialog'` \| `'alertdialog'`)                                                                          | The role of the dialog                  |
     * | `a11y.ariaLabel`         | The label of the dialog. The default `'Dialog'` is translated to the grid's [`language`](#language)                             | The label of the dialog                 |
     * | `a11y.ariaLabelledby`    | The ID of the element that labels the dialog                                                                                    | The ID of the element that labels the dialog |
     * | `a11y.ariaDescribedby`   | The ID of the element that describes the dialog                                                                                 | The ID of the element that describes the dialog |
     *
     * Read more:
     * - [Plugins: `Dialog`](@/api/dialog.md)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * The dialog is available on the main grid only. In a grid nested in a cell, that is a cell of the
     * [`handsontable`](@/guides/cell-types/handsontable-cell-type/handsontable-cell-type.md) cell type, this
     * option has no effect.
     *
     * @since 16.1.0
     * @memberof Options#
     * @type {boolean|object}
     * @default false
     * @category Dialog
     * @configScope grid
     *
     * @example
     * ::: only-for javascript
     * ```js
     * // enable the Dialog plugin with default option
     * dialog: true,
     *
     * // enable the Dialog plugin with custom configuration
     * dialog: {
     *   content: 'Dialog content',
     *   customClassName: 'custom-dialog',
     *   background: 'semi-transparent',
     *   contentBackground: false,
     *   animation: false,
     *   closable: true,
     *   a11y: {
     *     role: 'dialog',
     *     ariaLabel: 'Dialog',
     *     ariaLabelledby: 'titleID',
     *     ariaDescribedby: 'descriptionID',
     *   }
     * }
     *
     * // enable the Dialog plugin using a template
     * dialog: {
     *   template: {
     *     type: 'confirm',
     *     title: 'Confirm',
     *     description: 'Do you want change the value?',
     *     buttons: [
     *       {
     *         text: 'Ok',
     *         type: 'primary',
     *         callback: () => {
     *           console.log('Ok');
     *         }
     *       },
     *     ],
     *   },
     * }
     * ```
     * :::
     *
     * ::: only-for react
     * ```jsx
     * // enable the Dialog plugin with default option
     * <HotTable
     *   dialog={true}
     * />
     *
     * // enable the Dialog plugin with custom configuration
     * <HotTable
     *   dialog={{
     *     content: 'Dialog content',
     *     customClassName: 'custom-dialog',
     *     background: 'semi-transparent',
     *     contentBackground: false,
     *     animation: false,
     *     closable: true,
     *     a11y: {
     *       role: 'dialog',
     *       ariaLabel: 'Dialog',
     *       ariaLabelledby: 'titleID',
     *       ariaDescribedby: 'descriptionID',
     *     }
     *   }
     *   }}
     * />
     *
     * // enable the Dialog plugin using a template
     * <HotTable
     *   dialog={{
     *     template: {
     *       type: 'confirm',
     *       title: 'Confirm',
     *       description: 'Do you want change the value?',
     *     }
     *   }}
     * />
     * ```
     * :::
     *
     * ::: only-for angular
     * ```ts
     * settings = {
     *   dialog: {
     *     content: 'Dialog content',
     *     customClassName: 'custom-dialog',
     *     background: 'semi-transparent',
     *     contentBackground: false,
     *     animation: false,
     *     closable: true,
     *     a11y: {
     *       role: 'dialog',
     *       ariaLabel: 'Dialog',
     *       ariaLabelledby: 'titleID',
     *       ariaDescribedby: 'descriptionID',
     *     }
     *   }
     * };
     *
     * // enable the Dialog plugin using a template
     * settings = {
     *   dialog: {
     *     template: {
     *       type: 'confirm',
     *       title: 'Confirm',
     *       description: 'Do you want change the value?',
     *     }
     *   }
     * };
     * ```
     *
     * ```html
     * <hot-table [settings]="settings" />
     * ```
     * :::
     *
     */
    dialog: false,

    /**
     * @description
     * The `dragToScroll` option configures the [`DragToScroll`](@/api/dragToScroll.md) plugin.
     *
     * You can set the `dragToScroll` option to one of the following:
     *
     * | Setting          | Description                                                                                                                                 |
     * | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
     * | `true` (default) | Enable with default auto-scroll settings                                                                                                    |
     * | `false`          | Disable the plugin entirely                                                                                                                 |
     * | Object           | Enable with custom auto-scroll settings (see below)                                                                                        |
     *
     * When passing an object, the following properties control the auto-scroll speed:
     *
     * ```js
     * dragToScroll: {
     *   interval: {
     *     min: 20,   // Fastest scroll interval in ms (reached at rampDistance)
     *     max: 500,  // Slowest scroll interval in ms (applied at the viewport edge)
     *   },
     *   rampDistance: 120,  // Pixels outside the edge over which speed ramps up
     * },
     * ```
     *
     * The viewport scrolls periodically while the mouse pointer stays outside the
     * viewport edge. Speed follows a logarithmic curve: slow at the edge, fast when
     * far outside. The active selection (regular drag-select or autofill drag)
     * extends to follow the scroll.
     *
     * Read more:
     * - [Plugins: `DragToScroll`](@/api/dragToScroll.md)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {boolean|object}
     * @default true
     * @category DragToScroll
     * @configScope grid
     *
     * @example
     * ```js
     * // Enable with default settings
     * dragToScroll: true,
     *
     * // Enable with custom scroll speed
     * dragToScroll: {
     *   interval: { min: 60, max: 300 },
     *   rampDistance: 60,
     * },
     *
     * // Disable
     * dragToScroll: false,
     * ```
     */
    dragToScroll: true,

    /**
     * The `dropdownMenu` option configures the [`DropdownMenu`](@/api/dropdownMenu.md) plugin.
     *
     * You can set the `dropdownMenu` option to one of the following:
     *
     * | Setting   | Description                                                                                                                                                                                  |
     * | --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
     * | `false`   | Disable the [`DropdownMenu`](@/api/dropdownMenu.md) plugin                                                                                                                                   |
     * | `true`    | - Enable the [`DropdownMenu`](@/api/dropdownMenu.md) plugin<br>- Use the [default context menu options](@/guides/accessories-and-menus/context-menu/context-menu.md#context-menu-with-default-options)    |
     * | An array  | - Enable the [`DropdownMenu`](@/api/dropdownMenu.md) plugin<br>- Modify [individual context menu options](@/guides/accessories-and-menus/context-menu/context-menu.md#context-menu-with-specific-options) |
     * | An object | - Enable the [`DropdownMenu`](@/api/dropdownMenu.md) plugin<br>- Apply a custom dropdown menu configuration                                                                                  |
     * | A function | - Enable the [`DropdownMenu`](@/api/dropdownMenu.md) plugin<br>- Build the list each time the menu opens: the function gets `{ hot, column }` and returns an array                              |
     *
     * An entry of the array is one of the following:
     *
     * | Entry                                   | Description                                                                                                                    |
     * | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
     * | A string                                | The key of a predefined item, or `'---------'` for a separator                                                                 |
     * | An object with a `name`                 | An item of your own. With the `key` of a predefined item, it changes that item and keeps the properties it leaves out          |
     * | An object with a `render` function      | A section: a group of your own controls, drawn below the items in the same popup (see the table below)                        |
     *
     * A section takes these keys:
     *
     * | Key      | Description                                                                                                                                              |
     * | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
     * | `key`    | A string that identifies the section. Required.                                                                                                          |
     * | `title`  | The section's title (a string, or a function returning one), drawn as the `legend` that names the group. Required.                                       |
     * | `render` | A function `(element, { hot, column, close })` that draws the section's controls into `element` on each open. A function it returns runs on close. Required. |
     *
     * The object form takes these keys:
     *
     * | Key           | Description                                                                                         |
     * | ------------- | --------------------------------------------------------------------------------------------------- |
     * | `items`       | The list: an array of entries, a function returning one, or an object that maps keys to items       |
     * | `callback`    | A function called after any menu item runs                                                          |
     * | `uiContainer` | The element the menu renders in                                                                     |
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It is not possible to show or hide the dropdown menu icon for individual columns using this option.
     *
     * Read more:
     * - [Context menu](@/guides/accessories-and-menus/context-menu/context-menu.md)
     * - [Column menu: Add your own controls to the column menu](@/guides/accessories-and-menus/column-menu/column-menu.md#add-your-own-controls-to-the-column-menu)
     * - [Plugins: `DropdownMenu`](@/api/dropdownMenu.md)
     *
     * @memberof Options#
     * @type {boolean|object|string[]|Function}
     * @default undefined
     * @category DropdownMenu
     * @configScope grid
     *
     * @example
     * ```js
     * // enable the `DropdownMenu` plugin
     * // use the default context menu options
     * dropdownMenu: true,
     *
     * // enable the `DropdownMenu` plugin
     * // and modify individual context menu options
     * dropdownMenu: ['---------', 'undo', 'redo'],
     *
     * // enable the `DropdownMenu` plugin
     * // and apply a custom dropdown menu configuration
     * dropdownMenu: {
     *   items: {
     *     'option1': {
     *       name: 'Option 1'
     *     },
     *     'option2': {
     *       name: 'Option 2',
     *       submenu: {
     *         items: [
     *           {
     *             key: 'option2:suboption1',
     *             name: 'Suboption 1',
     *             callback(key, options) {
     *               ...
     *             }
     *           },
     *           ...
     *         ]
     *       }
     *     }
     *   }
     * },
     *
     * // enable the `DropdownMenu` plugin
     * // and add a section of your own controls below the items
     * dropdownMenu: [
     *   'make_read_only',
     *   '---------',
     *   'alignment',
     *   {
     *     key: 'renameColumn',
     *     title: 'Rename column',
     *     render(element, { hot, column, close }) {
     *       const label = element.ownerDocument.createElement('label');
     *       const input = element.ownerDocument.createElement('input');
     *
     *       input.value = String(hot.getColHeader(column));
     *       input.addEventListener('change', close);
     *       label.append('Header', input);
     *       element.append(label);
     *     },
     *   },
     * ],
     *
     * // enable the `DropdownMenu` plugin
     * // and build the list for each column
     * dropdownMenu: ({ column }) => (column === 0 ? ['col_right'] : ['col_left', 'col_right', 'remove_col']),
     * ```
     */
    dropdownMenu: undefined,

    /**
     * The `editor` option sets a [cell editor](@/guides/cell-functions/cell-editor/cell-editor.md) for a cell.
     *
     * You can set the `editor` option to one of the following [cell editor aliases](@/guides/cell-functions/cell-editor/cell-editor.md):
     *
     * | Alias               | Cell editor function                                                       |
     * | ------------------- | -------------------------------------------------------------------------- |
     * | A custom alias      | Your [custom cell editor](@/guides/cell-functions/cell-editor/cell-editor.md) function |
     * | `'autocomplete'`    | `AutocompleteEditor`                                                       |
     * | `'base'`            | `BaseEditor`                                                               |
     * | `'checkbox'`        | `CheckboxEditor`                                                           |
     * | `'date'`            | `DateEditor`                                                               |
     * | `'intl-date'`       | `IntlDateEditor`                                                           |
     * | `'dropdown'`        | `DropdownEditor`                                                           |
     * | `'formula'`         | The [`FormulaBuilder`](@/api/formulaBuilder.md) formula editor (a bare textarea while that plugin is off) |
     * | `'handsontable'`    | `HandsontableEditor`                                                       |
     * | `'numeric'`         | `NumericEditor`                                                            |
     * | `'password'`        | `PasswordEditor`                                                           |
     * | `'select'`          | `SelectEditor`                                                             |
     * | `'text'`            | `TextEditor`                                                               |
     * | `'time'`            | `TimeEditor`                                                               |
     * | `'intl-time'`       | `IntlTimeEditor`                                                           |
     *
     * To disable editing cells through cell editors,
     * set the `editor` option to `false`.
     * You'll still be able to change cells' content through Handsontable's API
     * or through plugins (e.g. [`CopyPaste`](@/api/copyPaste.md)), though.
     *
     * When the `editor` option is set to `false`, you can still use these keyboard shortcuts:
     *
     * | Shortcut                                | Action                                                      |
     * | --------------------------------------- | ----------------------------------------------------------- |
     * | `Delete` / `Backspace`                  | Clear the contents of the selected cells                    |
     * | `Ctrl` + `Enter` / `Cmd` + `Enter`      | Fill selected cells with the value of the active cell       |
     *
     * A [`checkbox`](@/guides/cell-types/checkbox-cell-type/checkbox-cell-type.md) cell with no editor
     * is the exception: `Delete` and `Backspace` leave it unchanged.
     *
     * Setting the `editor` option to `true` names no editor. It keeps the editor that the cell's
     * [`type`](#type) provides, or the editor inherited from a higher configuration level. Unlike leaving
     * the option out, it also asks for the [`type`](#type)'s editor when `editor: false` is set at a
     * higher configuration level, so the cell stays editable (see below).
     *
     * An `editor` of `false` is not overridden by a [`type`](#type) set at a lower configuration
     * level. A [`type`](#type) normally supplies its own editor, but it never re-enables editing
     * that you disabled higher up, so `editor: false` for the whole grid keeps a typed column
     * non-editable. Everything else the [`type`](#type) provides still applies, so such a column
     * keeps its renderer and its validator:
     *
     * ```js
     * // no cell in this grid can be edited, and the second column still
     * // renders and validates as numeric
     * editor: false,
     * columns: [
     *   { type: 'text' },
     *   { type: 'numeric' }
     * ]
     * ```
     *
     * To let one column opt back in, give it an `editor` of its own, at the same configuration
     * level as its [`type`](#type):
     *
     * ```js
     * editor: false,
     * columns: [
     *   { type: 'text' },
     *   // editable, despite the grid-level `editor: false`
     *   { type: 'numeric', editor: 'numeric' }
     * ]
     * ```
     *
     * To keep the editor that the column's [`type`](#type) provides, without naming it, set
     * `editor: true` instead, for example `{ type: 'numeric', editor: true }`. A single cell opts back in
     * the same way, through the [`cell`](#cell) option or
     * [`setCellMeta()`](@/api/core.md#setCellMeta), also when its [`type`](#type) comes from its column.
     *
     * A custom cell type that declares `editor: false` supplies a default, not a setting of yours.
     * If you set such a [`type`](#type) on the whole grid, a column with a `type` of its own still
     * gets that type's editor.
     *
     * A named editor behaves differently: a [`type`](#type) set at a lower configuration level
     * does override it, because both name an editor and the more specific level wins.
     *
     * Only `false` is kept this way. An `editor` of `null` set at a higher configuration level is
     * replaced by the editor of a lower-level [`type`](#type), like a named editor.
     *
     * One limitation applies when you switch editing off at runtime. A column's [`type`](#type)
     * writes its editor onto that column when the column is built, so an
     * [`updateSettings()`](@/api/core.md#updatesettings) call that passes `editor: false` without
     * also passing [`columns`](#columns) does not reach a column that declares a
     * [`type`](#type). Pass [`columns`](#columns) in the same call to rebuild those columns:
     *
     * ```js
     * // the numeric column stays editable
     * hot.updateSettings({ editor: false });
     *
     * // the numeric column becomes non-editable too
     * hot.updateSettings({ editor: false, columns: [{ type: 'text' }, { type: 'numeric' }] });
     * ```
     *
     * To set the [`editor`](#editor), [`renderer`](#renderer), and [`validator`](#validator)
     * options all at once, use the [`type`](#type) option.
     *
     * Read more:
     * - [Keyboard shortcuts](@/guides/navigation/keyboard-shortcuts/keyboard-shortcuts.md)
     * - [Cell editor](@/guides/cell-functions/cell-editor/cell-editor.md)
     * - [Cell type](@/guides/cell-types/cell-type/cell-type.md)
     * - [Setting options: Cascading configuration](@/guides/configuration/configuration-options/configuration-options.md#cascading-configuration)
     * - [`type`](#type)
     *
     * @memberof Options#
     * @type {string|Function|boolean}
     * @default undefined
     * @category Core
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * // use the `numeric` editor for each cell of the entire grid
     * editor: 'numeric',
     *
     * // apply the `editor` option to individual columns
     * columns: [
     *   {
     *     // use the `autocomplete` editor for each cell of this column
     *     editor: 'autocomplete'
     *   },
     *   {
     *     // disable editing cells through cell editors for each cell of this column
     *     editor: false
     *   }
     * ]
     * ```
     */
    editor: undefined,

    /**
     * The `editableHeaders` option configures the [`EditableHeaders`](@/api/editableHeaders.md) plugin, which lets
     * users rename column headers, and optionally row headers, the way they edit cells.
     *
     * You can set the `editableHeaders` option to one of the following:
     *
     * | Setting   | Description                                                                                      |
     * | --------- | ------------------------------------------------------------------------------------------------ |
     * | `true`    | Enable the [`EditableHeaders`](@/api/editableHeaders.md) plugin for column headers               |
     * | `false`   | Disable the [`EditableHeaders`](@/api/editableHeaders.md) plugin                                 |
     * | An object | Enable the [`EditableHeaders`](@/api/editableHeaders.md) plugin and choose the header axes      |
     *
     * The object form accepts the following properties:
     *
     * | Property        | Type      | Default | Description                          |
     * | --------------- | --------- | ------- | ------------------------------------ |
     * | `columnHeaders` | `boolean` | `true`  | Whether users can rename column headers |
     * | `rowHeaders`    | `boolean` | `false` | Whether users can rename row headers    |
     *
     * To keep one column's header from being renamed, set `editableHeaders: false` for that column in the
     * [`columns`](#columns) option.
     *
     * Read more:
     * - [Column header](@/guides/columns/column-header/column-header.md#rename-headers-in-the-grid)
     * - [Plugins: `EditableHeaders`](@/api/editableHeaders.md)
     *
     * @memberof Options#
     * @type {boolean|object}
     * @default undefined
     * @category EditableHeaders
     * @configScope grid columns
     * @since 19.0.0
     *
     * @example
     * ```js
     * // let users rename column headers
     * editableHeaders: true,
     *
     * // let users rename column headers and row headers
     * editableHeaders: {
     *   columnHeaders: true,
     *   rowHeaders: true,
     * },
     *
     * // keep the first column's header from being renamed
     * columns: [
     *   { editableHeaders: false },
     *   {},
     * ],
     * ```
     */
    editableHeaders: undefined,

    /**
     * @description
     * The `emptyDataState` option configures the [`EmptyDataState`](@/api/emptyDataState.md) plugin.
     *
     * You can set the `emptyDataState` option to one of the following:
     *
     * | Setting   | Description                                                                        |
     * | --------- | ---------------------------------------------------------------------------------- |
     * | `false`   | Disable the [`EmptyDataState`](@/api/emptyDataState.md) plugin                     |
     * | `true`    | Enable the [`EmptyDataState`](@/api/emptyDataState.md) plugin                      |
     * | An object | Enable the [`EmptyDataState`](@/api/emptyDataState.md) plugin with custom settings |
     *
     * If you set the `emptyDataState` option to an object, you can configure the following settings:
     *
     * | Property  | Possible values                    | Description                                         |
     * | --------  | ---------------------------------- | --------------------------------------------------- |
     * | `message` | `string` \| `object` \| `function` | Message to display in the empty data state overlay. |
     *
     * If you set the `message` option to an object, it have following properties:
     *
     * | Property      | Possible values | Description                                             |
     * | ------------- | --------------- | ------------------------------------------------------- |
     * | `title`       | `string`        | Title to display in the empty data state overlay.       |
     * | `description` | `string`        | Description to display in the empty data state overlay. |
     * | `buttons`     | `array`         | Buttons to display in the empty data state overlay.     |
     * | `loading`     | `boolean`       | When `true`, shows a loading spinner (used for server fetch state). |
     *
     * If you set the `message` option to a function, the `source` argument can be `"unknown"`, `"filters"`, or `"loading"`.
     * With {@link Options#dataProvider}, the `"loading"` branch follows DataProvider fetch hooks (`beforeDataProviderFetch`,
     * `afterDataProviderFetch`, and related hooks) using the same rules as server-backed loading in the DataProvider plugin.
     * Internal refetches (for example after column sort or CRUD) set `skipLoading` on {@link Hooks#beforeDataProviderFetch} so the
     * EmptyDataState plugin can omit the loading overlay for those requests.
     *
     * If you set the `buttons` option to an array, each item requires following properties:
     *
     * | Property   | Possible values          | Description                                                  |
     * | ---------- | ------------------------ | ------------------------------------------------------------ |
     * | `text`     | `string`                 | Text to display in the button.                        |
     * | `type`     | 'primary' \| 'secondary' | Type of the button.                                   |
     * | `callback` | `function`               | Callback function to call when the button is clicked. |
     *
     * Read more:
     * - [Plugins: `EmptyDataState`](@/api/emptyDataState.md)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * The empty data state is available on the main grid only. In a grid nested in a cell, that is a
     * cell of the
     * [`handsontable`](@/guides/cell-types/handsontable-cell-type/handsontable-cell-type.md) cell type, this
     * option has no effect.
     *
     * @since 16.2.0
     * @memberof Options#
     * @type {boolean|object}
     * @default false
     * @category EmptyDataState
     * @configScope grid
     *
     * @example
     * ```js
     * // Enable empty data state plugin with default messages
     * emptyDataState: true,
     *
     * // Enable empty data state plugin with custom message
     * emptyDataState: {
     *   message: 'No data available',
     * },
     *
     * // Enable empty data state plugin with custom message and buttons for any source
     * emptyDataState: {
     *   message: {
     *     title: 'No data available',
     *     description: 'There’s nothing to display yet.',
     *     buttons: [{ text: 'Reset filters', type: 'secondary', callback: () => {} }],
     *   },
     * },
     *
     * // Enable empty data state plugin with custom message and buttons for specific source
     * emptyDataState: {
     *   message: (source) => {
     *     switch (source) {
     *       case "filters":
     *         return {
     *           title: 'No data available',
     *           description: 'There’s nothing to display yet.',
     *           buttons: [{ text: 'Reset filters', type: 'secondary', callback: () => {} }],
     *         };
     *       case "loading":
     *         return {
     *           title: 'Loading data',
     *           description: 'Please wait.',
     *         };
     *       default:
     *         return {
     *           title: 'No data available',
     *           description: 'There’s nothing to display yet.',
     *         };
     *     }
     *   },
     * },
     * ```
     */
    emptyDataState: false,

    /**
     * The `enterBeginsEditing` option configures the action of the <kbd>**Enter**</kbd> key.
     *
     * You can set the `enterBeginsEditing` option to one of the following:
     *
     * | Setting          | Description                                                                                                                                                                                               |
     * | ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
     * | `true` (default) | - On pressing <kbd>**Enter**</kbd> once, enter the editing mode of the active cell<br>- On pressing <kbd>**Enter**</kbd> twice, move to another cell,<br>as configured by the [`enterMoves`](#enterMoves) setting |
     * | `false`          | - On pressing <kbd>**Enter**</kbd> once, move to another cell,<br>as configured by the [`enterMoves`](#enterMoves) setting                                                                                    |
     *
     * Read more:
     * - [`enterMoves`](#enterMoves)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {boolean}
     * @default true
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // press Enter once to start editing
     * // press Enter twice to move to another cell
     * enterBeginsEditing: true,
     *
     * // press Enter once to move to another cell
     * enterBeginsEditing: false,
     * ```
     */
    enterBeginsEditing: true,

    /**
     * The `enterCommits` option configures whether the <kbd>**Enter**</kbd> key closes the [`multiSelect`](@/guides/cell-types/multiselect-cell-type/multiselect-cell-type.md) editor.
     *
     * @memberof Options#
     * @type {boolean}
     * @default true
     * @since 17.0.0
     * @category Core
     * @configScope grid columns cells cell
     * @example
     * ```js
     * columns: [{
     *   type: 'multiselect',
     *   // press Enter to close the `multiSelect` editor and Space to select an option
     *   enterCommits: true,
     * }, {
     *   type: 'multiselect',
     *   // press Enter to select an option
     *   enterCommits: false,
     * }],
     * ],
     * ```
     */
    enterCommits: true,

    /**
     * The `enterMoves` option configures the action of the <kbd>**Enter**</kbd> key.
     *
     * If the [`enterBeginsEditing`](#enterBeginsEditing) option is set to `true`,
     * the `enterMoves` setting applies to the **second** pressing of the <kbd>**Enter**</kbd> key.
     *
     * If the [`enterBeginsEditing`](#enterBeginsEditing) option is set to `false`,
     * the `enterMoves` setting applies to the **first** pressing of the <kbd>**Enter**</kbd> key.
     *
     * You can set the `enterMoves` option to an object with the following properties
     * (or to a function that returns such an object):
     *
     * | Property | Type   | Description                                                                                                                                              |
     * | -------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
     * | `col`    | Number | - On pressing <kbd>**Enter**</kbd>, move selection `col` columns right<br>- On pressing <kbd>**Shift**</kbd>+<kbd>**Enter**</kbd>, move selection `col` columns left |
     * | `row`    | Number | - On pressing <kbd>**Enter**</kbd>, move selection `row` rows down<br>- On pressing <kbd>**Shift**</kbd>+<kbd>**Enter**</kbd>, move selection `row` rows up          |
     *
     * Read more:
     * - [`enterBeginsEditing`](#enterBeginsEditing)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {object|Function}
     * @default {col: 0, row: 1}
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // on pressing Enter, move selection 1 column right and 1 row down
     * // on pressing Shift+Enter, move selection 1 column left and 1 row up
     * enterMoves: {col: 1, row: 1},
     *
     * // the same setting, as a function
     * // `event` is a DOM Event object received on pressing Enter
     * // you can use it to check whether the user pressed Enter or Shift+Enter
     * enterMoves(event) {
     *   return {col: 1, row: 1};
     * },
     * ```
     */
    enterMoves: { col: 0, row: 1 },

    /**
     * The `exportFile` option configures the [`ExportFile`](@/api/exportFile.md) plugin.
     *
     * You can set the `exportFile` option to one of the following:
     *
     * | Setting     | Description                                                                                |
     * | ----------- | ------------------------------------------------------------------------------------------ |
     * | `undefined` | Use the [`ExportFile`](@/api/exportFile.md) plugin with the default configuration, with the context-menu entry hidden |
     * | `true`      | Use the plugin with the default configuration (built-in xlsx engine), with the context-menu entry shown |
     * | `false`     | The same as `true`: the plugin stays enabled, its API keeps working, and the context-menu entry is shown. To hide the entry, leave the option `undefined` |
     * | An object   | Enable the [`ExportFile`](@/api/exportFile.md) plugin and modify the plugin options        |
     *
     * If you set the `exportFile` option to an object, you can configure the following options:
     *
     * | Option    | Type     | Default | Description                                                                         |
     * | --------- | -------- | ------- | ----------------------------------------------------------------------------------- |
     * | `engines` | `Object` | –       | Optional. A map of format keys to engine modules. Pass `{ xlsx: ExcelJS }` to export through ExcelJS instead of the built-in engine. |
     *
     * Read more:
     * - [Export to Excel](@/guides/accessories-and-menus/export-to-excel/export-to-excel.md)
     * - [Export to CSV](@/guides/accessories-and-menus/export-to-csv/export-to-csv.md)
     * - [XLSX engines](@/guides/accessories-and-menus/xlsx-engine/xlsx-engine.md)
     * - [Plugins: `ExportFile`](@/api/exportFile.md)
     *
     * @memberof Options#
     * @type {boolean|object}
     * @default undefined
     * @since 17.1.0
     * @category ExportFile
     * @configScope grid
     *
     * @example
     * ```js
     * // XLSX and CSV export with the built-in engine
     * exportFile: true,
     *
     * // or export XLSX through ExcelJS
     * import ExcelJS from 'exceljs';
     *
     * exportFile: {
     *   engines: { xlsx: ExcelJS },
     * },
     * ```
     */
    exportFile: undefined,

    /**
     * The `importFile` option configures the [`ImportFile`](@/api/importFile.md) plugin.
     *
     * You can set the `importFile` option to one of the following:
     *
     * | Setting     | Description                                                                                |
     * | ----------- | ------------------------------------------------------------------------------------------ |
     * | `undefined` | Use the [`ImportFile`](@/api/importFile.md) plugin with the default configuration          |
     * | `true`      | Use the [`ImportFile`](@/api/importFile.md) plugin with the default configuration          |
     * | `false`     | Disable the [`ImportFile`](@/api/importFile.md) plugin                                     |
     * | An object   | Enable the [`ImportFile`](@/api/importFile.md) plugin and modify the plugin options        |
     *
     * If you set the `importFile` option to an object, you can configure the following options:
     *
     * | Option    | Type     | Default | Description                                                                         |
     * | --------- | -------- | ------- | ----------------------------------------------------------------------------------- |
     * | `engines` | `Object` | –       | Optional. A map of format keys to engine modules. Pass `{ xlsx: ExcelJS }` to import through ExcelJS instead of the built-in engine. |
     *
     * `false` disables the plugin. Any other value, including leaving the option out, enables it.
     *
     * Read more:
     * - [Import from Excel](@/guides/accessories-and-menus/import-from-excel/import-from-excel.md)
     * - [XLSX engines](@/guides/accessories-and-menus/xlsx-engine/xlsx-engine.md)
     * - [Plugins: `ImportFile`](@/api/importFile.md)
     *
     * @memberof Options#
     * @type {boolean|object}
     * @default undefined
     * @since 19.0.0
     * @category ImportFile
     * @configScope grid
     *
     * @example
     * ```js
     * // XLSX import with the built-in engine
     * importFile: true,
     *
     * // or import XLSX through ExcelJS
     * import ExcelJS from 'exceljs';
     *
     * importFile: {
     *   engines: { xlsx: ExcelJS },
     * },
     * ```
     */
    importFile: undefined,

    /**
     * The `fillHandle` option configures the [Autofill](@/api/autofill.md) plugin.
     *
     * You can set the `fillHandle` option to one the following:
     *
     * | Setting        | Description                                                                |
     * | -------------- | -------------------------------------------------------------------------- |
     * | `true`         | - Enable autofill in all directions<br>- Add the fill handle               |
     * | `false`        | Disable autofill                                                           |
     * | `'vertical'`   | - Enable vertical autofill<br>- Add the fill handle                        |
     * | `'horizontal'` | - Enable horizontal autofill<br>- Add the fill handle                      |
     * | An object      | - Enable autofill<br>- Add the fill handle<br>- Configure autofill options |
     *
     * If you set the `fillHandle` option to an object, you can configure the following autofill options:
     *
     * | Option          | Possible settings              | Description                                                                                               |
     * | --------------- | ------------------------------ | --------------------------------------------------------------------------------------------------------- |
     * | `autoInsertRow` | `true` (default) \| `false`    | `true`: When you reach the grid's bottom, add new rows<br>`false`: When you reach the grid's bottom, stop |
     * | `direction`     | `'vertical'` \| `'horizontal'` | `'vertical'`: Enable vertical autofill<br>`'horizontal'`: Enable horizontal autofill                      |
     *
     * The `autoInsertRow` default above applies once you set `fillHandle` yourself, to any of the values in the first
     * table. Leave `fillHandle` unset and the grid does not append rows when you drag the fill handle below the last
     * row. Setting `direction` to `'horizontal'` also turns `autoInsertRow` off.
     *
     * Rows appended this way bypass [`allowInsertRow`](#allowInsertRow): only `autoInsertRow` governs them.
     *
     * The fill handle is shown only when the selection is a single range. A selection of several separate ranges
     * (for example, made with <kbd>**Ctrl**</kbd>/<kbd>**Cmd**</kbd>+click) has no fill handle.
     *
     * Read more:
     * - [AutoFill values](@/guides/cell-features/autofill-values/autofill-values.md)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {boolean|string|object}
     * @default { autoInsertRow: false }
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // enable autofill in all directions
     * // with `autoInsertRow` enabled
     * fillHandle: true,
     *
     * // enable vertical autofill
     * // with `autoInsertRow` enabled
     * fillHandle: 'vertical',
     *
     * // enable horizontal autofill
     * // with `autoInsertRow` enabled
     * fillHandle: 'horizontal',
     *
     * // enable autofill in all directions
     * // with `autoInsertRow` disabled
     * fillHandle: {
     *   autoInsertRow: false,
     * },
     *
     * // enable vertical autofill
     * // with `autoInsertRow` disabled
     * fillHandle: {
     *   autoInsertRow: false,
     *   direction: 'vertical'
     * },
     * ```
     */
    fillHandle: {
      autoInsertRow: false,
    },

    /**
     * The `filter` option configures whether [`autocomplete`](@/guides/cell-types/autocomplete-cell-type/autocomplete-cell-type.md) cells'
     * lists are updated by the end user's input.
     *
     * You can set the `filter` option to one of the following:
     *
     * | Setting          | Description                                                                                                           |
     * | ---------------- | --------------------------------------------------------------------------------------------------------------------- |
     * | `true` (default) | When the end user types into the input area, only options matching the input are displayed                            |
     * | `false`          | When the end user types into the input area, all options are displayed<br>(options matching the input are put in bold |
     *
     * Read more:
     * - [Autocomplete cell type](@/guides/cell-types/autocomplete-cell-type/autocomplete-cell-type.md)
     * - [`source`](#source)
     * - [`filteringCaseSensitive`](#filteringCaseSensitive)
     *
     * @memberof Options#
     * @type {boolean}
     * @default true
     * @category Core
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * columns: [{
     *   // set the `type` of each cell in this column to `autocomplete`
     *   type: 'autocomplete',
     *   // set options available in every `autocomplete` cell of this column
     *   source: ['Apple', 'Apricot', 'Avocado', 'Banana', 'Blueberry'],
     *   // when the end user types in `a`, display options that contain `a`
     *   // when the end user types in `ap`, display only `Apple` and `Apricot`
     *   filter: true
     * }],
     * ```
     */
    filter: true,

    /**
     * The `filterValueComparator` option sets the order of the values in the **Filter by value**
     * list of the [`Filters`](@/api/filters.md) dropdown.
     *
     * By default the list places blank cells first and then sorts the values with a built-in
     * comparator: numbers by value, text by character code, and `date`, `intl-date`, and
     * `intl-datetime` cells chronologically. Set `filterValueComparator` to a function to replace
     * that order. The function takes two cell values and returns a negative number, zero, or a
     * positive number, like the callback of `Array.prototype.sort()`.
     *
     * The option cascades: set it at the grid level to order every column's list the same way,
     * or inside [`columns`](#columns) to order one column. A column value overrides the grid value.
     * A custom comparator also overrides the cell type's own comparator.
     *
     * Two details to know when you write the function:
     * - A blank cell (`null`, `undefined`, or `''`) reaches the comparator as an empty string `''`.
     * - The comparator only orders the list. It cannot add, hide, or remove a value, so it never
     *   changes which rows the filter keeps.
     *
     * A value that is not a function is ignored, and the built-in order applies.
     *
     * The list is built once per column, and the comparator is read from the cell meta of the
     * first row the list is built from. A per-cell value set through [`cells`](#cells) or
     * [`cell`](#cell) is therefore not a reliable way to configure it. Set it at the grid level or
     * inside `columns`.
     *
     * Read more:
     * - [Column filter: Change the order of values in the filter list](@/guides/columns/column-filter/column-filter.md#change-the-order-of-values-in-the-filter-list)
     * - [Plugins: `Filters`](@/api/filters.md)
     * - [`filters`](#filters)
     *
     * @since 19.0.0
     * @memberof Options#
     * @type {Function}
     * @default undefined
     * @category Filters
     * @configScope grid columns
     *
     * @example
     * ```js
     * // order the "Priority" column by severity rather than alphabetically
     * const priority = ['Critical', 'High', 'Medium', 'Low'];
     *
     * filters: true,
     * columns: [
     *   {
     *     data: 'priority',
     *     filterValueComparator: (a, b) => priority.indexOf(a) - priority.indexOf(b),
     *   },
     * ],
     *
     * // order every column's list with a locale-aware text comparison
     * filters: true,
     * filterValueComparator: (a, b) => String(a).localeCompare(String(b), 'de'),
     * ```
     */
    filterValueComparator: undefined,

    /**
     * The `filteringCaseSensitive` option configures whether [`autocomplete`](@/guides/cell-types/autocomplete-cell-type/autocomplete-cell-type.md) and [`multiSelect`](@/guides/cell-types/multiselect-cell-type/multiselect-cell-type.md)-typed cells'
     * search inputs are case-sensitive.
     *
     * You can set the `filteringCaseSensitive` option to one of the following:
     *
     * | Setting           | Description                                                                                        |
     * | ----------------- | -------------------------------------------------------------------------------------------------- |
     * | `false` (default) | [`autocomplete`](@/guides/cell-types/autocomplete-cell-type/autocomplete-cell-type.md) cells' input is not case-sensitive |
     * | `true`            | [`autocomplete`](@/guides/cell-types/autocomplete-cell-type/autocomplete-cell-type.md) cells' input is case-sensitive     |
     *
     * Read more:
     * - [Autocomplete cell type](@/guides/cell-types/autocomplete-cell-type/autocomplete-cell-type.md)
     * - [`source`](#source)
     * - [`filter`](#filter)
     *
     * @memberof Options#
     * @type {boolean}
     * @default false
     * @category Core
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * columns: [
     *   {
     *     type: 'autocomplete',
     *     source: [ ... ],
     *     // match case while searching autocomplete options
     *     filteringCaseSensitive: true
     *   },
     *   {
     *     type: 'multiselect',
     *     source: [ ... ],
     *     // match case while searching multiSelect options
     *     filteringCaseSensitive: true
     *   }
     * ],
     * ```
     */
    filteringCaseSensitive: false,

    /**
     * The `filters` option configures the [`Filters`](@/api/filters.md) plugin.
     *
     * The option takes different values at the two levels it works at, so they are listed
     * separately below. At the grid level it switches the plugin on and carries its settings. Inside
     * [`columns`](#columns), `false` takes that column out of filtering, and an object can set the
     * column's own `availableConditions`.
     *
     * **At the grid level:**
     *
     * | Setting   | Description                                                          |
     * | --------- | -------------------------------------------------------------------- |
     * | `false`   | Disable the [`Filters`](@/api/filters.md) plugin                     |
     * | `true`    | Enable the [`Filters`](@/api/filters.md) plugin                      |
     * | An object | Enable the [`Filters`](@/api/filters.md) plugin with custom settings |
     *
     * If you set the `filters` option to an object, you can configure the following settings.
     * `searchMode` and `filterFixedRows` are read once, for the whole grid, so they cannot be set per
     * column. `availableConditions` can be set at both levels:
     *
     * | Property              | Possible values                         | Default     | Description                                                                                                                                                         |
     * | --------------------- | --------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
     * | `searchMode`          | `'show'` \| `'apply'`                   | `'show'`    | Enable filtering only visible elements                                                                                                                              |
     * | `filterFixedRows`     | `true` \| `false`                       | `true`      | `true`: Filter the whole dataset, including the rows pinned by [`fixedRowsTop`](#fixedrowstop) and [`fixedRowsBottom`](#fixedrowsbottom)<br>`false`: Leave the pinned rows out of the filter |
     * | `availableConditions` | An array \| An object                   | `undefined` | The operators the **Filter by condition** lists offer. See below.                                                                                                  |
     *
     * `availableConditions` takes one of three shapes:
     *
     * | Shape                               | Description                                                                                                  |
     * | ----------------------------------- | ------------------------------------------------------------------------------------------------------------ |
     * | An array of condition names         | Offer only these conditions, in this order. `'---------'` adds a separator.                                   |
     * | `{ exclude: [...] }`                | Offer the default list for the column's data type, minus these conditions.                                    |
     * | An object keyed by data type        | One of the two shapes above per data type: `text`, `numeric`, `date`, `intl-date`, `intl-time`, `intl-datetime`. |
     *
     * The condition names are the ones [`addCondition()`](@/api/filters.md#addcondition) takes, for
     * example `'eq'`, `'gt'`, `'between'`, or `'not_between'`. A column whose type has no list of its
     * own (for example `dropdown`) uses the `text` list. A `checkbox` column uses the `text` list with
     * `'checked'` and `'unchecked'` added (unless a data provider backs the grid), and follows the
     * `text` key of a per-type object. There is no `checkbox` key: to offer a checkbox column only
     * `'empty'`, `'not_empty'`, `'checked'`, and `'unchecked'`, set `availableConditions` on that column.
     * **None** always stays first. A name the column's data type does not offer is left out. The
     * setting changes the lists only: a condition added through [`addCondition()`](@/api/filters.md#addcondition) still filters, and its select
     * still shows it.
     *
     * When the grid is created, and when the setting changes, a console warning names each condition
     * that no data type offers, each listed condition a column's data type does not offer, and each
     * data type key without a list of its own. Such a key is ignored; the other entries still apply.
     *
     * A column's own `availableConditions` replaces the grid-level one for that column. The two are
     * not merged. A column whose own value is `undefined` uses the grid-level value.
     *
     * Updating the `filters` option through [`updateSettings()`](@/api/core.md#updatesettings)
     * clears the filters that are applied. A `filters` object that leaves out `availableConditions`
     * keeps the previous value, and setting `filters` to `false` does not clear it either. Pass
     * `availableConditions: undefined` or `filters: true` to go back to the default lists.
     *
     * `availableConditions` changes what the condition lists contain, not which parts the menu
     * shows. The [`dropdownMenu`](#dropdownmenu) option decides that, so if its configuration leaves
     * out or hides `filter_by_condition`, the setting has nothing to act on.
     *
     * Set `filterFixedRows` to `false` when the pinned rows hold totals or headings rather than data.
     * Those rows are then never hidden by a filter, and their values are not offered in the
     * **Filter by value** list.
     *
     * `filterFixedRows` has no effect while the [`DataProvider`](@/api/dataProvider.md) plugin is
     * active: filtering then happens on the server, which knows nothing about frozen rows.
     *
     * With `filterFixedRows: false` and a filter applied, the grid works out again which rows are
     * exempt when the rows change, on the next render. Inserting or removing a row (including through
     * [`updateData()`](@/api/core.md#updatedata)) always does it. Moving a row, sorting, or changing
     * `fixedRowsTop` or `fixedRowsBottom` does it only when a different row ends up frozen, so a sort
     * that keeps the frozen rows in place (the [`columnSorting`](#columnsorting) default) costs
     * nothing. This is not a new filter: the conditions stay the same, the
     * [`beforeFilter`](@/api/hooks.md#beforefilter) and [`afterFilter`](@/api/hooks.md#afterfilter)
     * hooks do not fire, the selection does not move, and no undo step is recorded. Inside a
     * [`batch()`](@/api/core.md#batch), data read before the batch ends still reflects the previous
     * frozen rows.
     *
     * **Inside `columns`:**
     *
     * | Setting                             | Description                                                                          |
     * | ----------------------------------- | ------------------------------------------------------------------------------------ |
     * | `false`                             | Hide the filter controls in this column's dropdown menu                              |
     * | `{ availableConditions: ... }`      | Choose the operators this column's **Filter by condition** lists offer               |
     * | Anything else                       | No effect – the column keeps whatever the grid-level setting gave it                  |
     *
     * The column's dropdown menu still opens, so entries such as **Clear column** stay available.
     * The plugin's API is not affected either: [`addCondition()`](@/api/filters.md#addcondition)
     * still filters such a column, the same way [`columnSorting`](#columnsorting)'s `headerAction`
     * leaves sorting through the API working.
     *
     * Inside `columns`, an object is read for `availableConditions` only. Any other key in it, such
     * as `searchMode` or `filterFixedRows`, is **ignored**, and logs a warning once per grid. Since
     * 19.0, TypeScript rejects it too: a column's `filters` is typed `boolean` or
     * `{ availableConditions }`, and the grid-level object accepts only `searchMode`,
     * `filterFixedRows`, and `availableConditions`.
     *
     * The switch is read from the column meta, which the [`cells`](#cells) and [`cell`](#cell)
     * options do not reach, so filtering cannot be turned off for a single cell. Filtering works on
     * whole columns, so there would be nothing for a per-cell value to mean.
     *
     * Read more:
     * - [Column filter](@/guides/columns/column-filter/column-filter.md)
     * - [Plugins: `Filters`](@/api/filters.md)
     * - [`dropdownMenu`](#dropdownMenu)
     * - [`filterValueComparator`](#filtervaluecomparator) – order the values in the **Filter by value** list
     *
     * @memberof Options#
     * @type {boolean|object}
     * @default undefined
     * @category Filters
     * @configScope grid columns
     *
     * @example
     * ```js
     * // enable the `Filters` plugin
     * filters: true,
     *
     * // enable it, and keep the frozen rows out of the filter
     * filters: {
     *   filterFixedRows: false,
     * },
     *
     * // turn filtering off for the second column only
     * filters: true,
     * columns: [
     *   {},
     *   { filters: false },
     * ],
     *
     * // remove "Is not between" from every numeric column
     * filters: {
     *   availableConditions: {
     *     numeric: { exclude: ['not_between'] },
     *   },
     * },
     *
     * // offer only a few operators in one column, in this order
     * filters: true,
     * columns: [
     *   { filters: { availableConditions: ['eq', 'neq', '---------', 'empty', 'not_empty'] } },
     *   {},
     * ],
     *
     * // WRONG: `filterFixedRows` is grid-level, so it is ignored here, warns, and does not compile
     * columns: [
     *   { filters: { filterFixedRows: false } },
     * ],
     * ```
     */
    filters: undefined,

    /**
     * The `filterSelectedItems` option configures whether the selected items are filtered out of the dropdown, when using the search input of the [`multiSelect`](@/guides/cell-types/multiselect-cell-type/multiselect-cell-type.md) editor.
     *
     * @memberof Options#
     * @type {boolean}
     * @default true
     * @category Core
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * // filter out the selected items from the dropdown
     * filterSelectedItems: true,
     *
     * // keep the selected items in the dropdown
     * filterSelectedItems: false,
     * ```
     */
    filterSelectedItems: true,

    /**
     * The `fixedColumnsEnd` option sets the number of [frozen columns](@/guides/columns/column-freezing/column-freezing.md) at the end edge of the grid.
     *
     * If your grid's [layout direction](@/guides/internationalization/layout-direction/layout-direction.md) is LTR (default), the end edge is the right-hand edge.
     * If your layout direction is RTL, the end edge is the left-hand edge.
     *
     * The frozen columns are the last columns of the grid. They stay in place while the rest of the grid scrolls horizontally.
     *
     * Hidden columns count toward `fixedColumnsEnd`. The frozen area is always the last `fixedColumnsEnd` columns,
     * hidden ones included. A trimmed column gives up its slot.
     * See [Hidden columns](@/guides/columns/column-freezing/column-freezing.md#hidden-columns).
     *
     * Use `fixedColumnsEnd` together with [`fixedColumnsStart`](#fixedcolumnsstart), [`fixedRowsTop`](#fixedrowstop),
     * and [`fixedRowsBottom`](#fixedrowsbottom) to freeze all four edges.
     *
     * ::: tip
     * Freeze only as many columns as fit within the grid's width. By default, Handsontable draws frozen columns in full. To draw only the ones that fit, use [`limitFixedToViewport`](#limitfixedtoviewport).
     * If they need more space than the grid has, they cover the whole grid. You can then no longer scroll
     * the remaining columns into view.
     * :::
     *
     * ::: tip
     * While `fixedColumnsEnd` is above `0`, Handsontable doesn't add empty columns for [`minSpareCols`](#minSpareCols)
     * or [`minCols`](#minCols). A column added after the last end column would take over the frozen position
     * and unfreeze the column that holds your data.
     * :::
     *
     * ::: tip
     * If [`fixedColumnsStart`](#fixedcolumnsstart) and `fixedColumnsEnd` together exceed the number of columns,
     * `fixedColumnsStart` takes priority and Handsontable reduces the end columns to the columns that remain.
     * :::
     *
     * Read more:
     * - [Column freezing](@/guides/columns/column-freezing/column-freezing.md)
     * - [Layout direction](@/guides/internationalization/layout-direction/layout-direction.md)
     * - [`fixedColumnsStart`](#fixedcolumnsstart)
     * - [`fixedRowsBottom`](#fixedrowsbottom)
     * - [`layoutDirection`](#layoutDirection)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @since 19.0.0
     * @memberof Options#
     * @type {number}
     * @default 0
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // freeze the last 2 columns at the end edge of the grid
     * // (the right-hand edge in LTR, the left-hand edge in RTL)
     * fixedColumnsEnd: 2,
     * ```
     */
    fixedColumnsEnd: 0,

    /**
     * `fixedColumnsLeft` is a legacy option.
     *
     * If your grid's [layout direction](@/guides/internationalization/layout-direction/layout-direction.md) is LTR (default), `fixedColumnsLeft` acts like the [`fixedColumnsStart`](#fixedColumnsStart) option.
     *
     * If your grid's [layout direction](@/guides/internationalization/layout-direction/layout-direction.md) is RTL, using `fixedColumnsLeft` throws an error.
     *
     * Don't set `fixedColumnsLeft` and [`fixedColumnsStart`](#fixedColumnsStart) in one settings object: that throws an error. When you set them in separate [`updateSettings()`](@/api/core.md#updatesettings) calls, the later value applies.
     *
     * Use [`fixedColumnsStart`](#fixedColumnsStart), which works in any layout direction.
     *
     * Read more:
     * - [`fixedColumnsStart`](#fixedcolumnsstart)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {number}
     * @default 0
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // freeze the first 3 columns from the left
     * fixedColumnsLeft: 3,
     * ```
     */
    fixedColumnsLeft: 0,

    /**
     * If your grid's [layout direction](@/guides/internationalization/layout-direction/layout-direction.md) is LTR (default), the `fixedColumnsStart` option sets the number of [frozen columns](@/guides/columns/column-freezing/column-freezing.md) at the left-hand edge of the grid.
     *
     * If your grid's [layout direction](@/guides/internationalization/layout-direction/layout-direction.md) is RTL, the `fixedColumnsStart` option sets the number of [frozen columns](@/guides/columns/column-freezing/column-freezing.md) at the right-hand edge of the grid.
     *
     * Hidden columns count toward `fixedColumnsStart`. With `fixedColumnsStart: 3` and column 1 hidden by
     * [`HiddenColumns`](@/api/hiddenColumns.md), the grid freezes 2 visible columns.
     * See [Hidden columns](@/guides/columns/column-freezing/column-freezing.md#hidden-columns).
     *
     * ::: tip
     * Freeze only as many columns as fit within the grid's width. By default, Handsontable draws frozen columns in full. To draw only the ones that fit, use [`limitFixedToViewport`](#limitfixedtoviewport).
     * If they need more space than the grid has, they cover the whole grid. You can then no longer scroll
     * the remaining columns into view.
     * :::
     *
     * Read more:
     * - [Column freezing](@/guides/columns/column-freezing/column-freezing.md)
     * - [Layout direction](@/guides/internationalization/layout-direction/layout-direction.md)
     * - [`fixedColumnsLeft`](#fixedcolumnsleft)
     * - [`fixedColumnsEnd`](#fixedcolumnsend)
     * - [`layoutDirection`](#layoutDirection)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {number}
     * @default 0
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // when `layoutDirection` is set to `inherit` (default)
     * // freeze the first 3 columns from the left or from the right
     * // depending on your HTML document's `dir` attribute
     * layoutDirection: 'inherit',
     * fixedColumnsStart: 3,
     *
     * // when `layoutDirection` is set to `rtl`
     * // freeze the first 3 columns from the right
     * // regardless of your HTML document's `dir` attribute
     * layoutDirection: 'rtl',
     * fixedColumnsStart: 3,
     *
     * // when `layoutDirection` is set to `ltr`
     * // freeze the first 3 columns from the left
     * // regardless of your HTML document's `dir` attribute
     * layoutDirection: 'ltr',
     * fixedColumnsStart: 3,
     * ```
     */
    fixedColumnsStart: 0,

    /**
     * The `fixedRowsBottom` option sets the number of [frozen rows](@/guides/rows/row-freezing/row-freezing.md)
     * at the bottom of the grid.
     *
     * Rows hidden with [`HiddenRows`](@/api/hiddenRows.md) count toward `fixedRowsBottom`. The frozen area is
     * always the last `fixedRowsBottom` rows, hidden ones included. A trimmed or filtered row gives up its slot.
     * See [Hidden rows](@/guides/rows/row-freezing/row-freezing.md#hidden-rows).
     *
     * ::: tip
     * For the bottom frozen rows area to appear with a scroll separator, you must also set the [`height`](#height) option
     * in Handsontable's configuration. If the grid expands to fill its parent container without a defined height,
     * no vertical scrollbar is created and the fixed bottom rows area is not displayed.
     * :::
     *
     * ::: tip
     * Freeze only as many rows as fit within the grid's height. By default, Handsontable draws frozen rows in full. To draw only the ones that fit, use [`limitFixedToViewport`](#limitfixedtoviewport).
     * If they need more space than the grid has, they cover the whole grid. You can then no longer scroll
     * the remaining rows into view.
     * :::
     *
     * Read more:
     * - [Row freezing](@/guides/rows/row-freezing/row-freezing.md)
     * - [`height`](#height)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {number}
     * @default 0
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // freeze the bottom 3 rows
     * fixedRowsBottom: 3,
     * ```
     */
    fixedRowsBottom: 0,

    /**
     * The `fixedRowsTop` option sets the number of [frozen rows](@/guides/rows/row-freezing/row-freezing.md) at the top of the grid.
     *
     * Hidden rows count toward `fixedRowsTop`. With `fixedRowsTop: 3` and row 1 hidden by
     * [`HiddenRows`](@/api/hiddenRows.md), the grid freezes 2 visible rows.
     * See [Hidden rows](@/guides/rows/row-freezing/row-freezing.md#hidden-rows).
     *
     * ::: tip
     * For the top frozen rows area to be visually separated from the scrollable body, you must also set the [`height`](#height) option
     * in Handsontable's configuration. If the grid expands to fill its parent container without a defined height,
     * no vertical scrollbar is created and the fixed top rows area is not displayed.
     * :::
     *
     * ::: tip
     * Freeze only as many rows as fit within the grid's height. By default, Handsontable draws frozen rows in full. To draw only the ones that fit, use [`limitFixedToViewport`](#limitfixedtoviewport).
     * If they need more space than the grid has, they cover the whole grid. You can then no longer scroll
     * the remaining rows into view.
     * :::
     *
     * Read more:
     * - [Row freezing](@/guides/rows/row-freezing/row-freezing.md)
     * - [`height`](#height)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {number}
     * @default 0
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // freeze the top 3 rows
     * fixedRowsTop: 3,
     * ```
     */
    fixedRowsTop: 0,

    /**
     * The `formulaBuilder` option configures the [`FormulaBuilder`](@/api/formulaBuilder.md) plugin.
     *
     * The [`FormulaBuilder`](@/api/formulaBuilder.md) plugin adds spreadsheet-style formula
     * editing (a formula bar, an inline formula editor with colored references, reference
     * picking, and formula error indicators) on top of the [`Formulas`](@/api/formulas.md) plugin,
     * which must be enabled with a configured engine.
     *
     * You can set the `formulaBuilder` option to `false` (the plugin is off) or to an object with the
     * following properties. There is no `true`: the plugin needs the `builder` module to run. The plugin
     * logs a warning and stays disabled for `true`, for `{}`, and for an object without `builder`,
     * although `validateSettings()` accepts all three.
     *
     * | Property         | Possible values                                                 |
     * | ---------------- | --------------------------------------------------------------- |
     * | `builder`        | The `hyperformula-ui` module namespace (`import * as FormulaBuilderModule from 'hyperformula-ui'`). Required. |
     * | `showFormulaBar` | A boolean. Renders the formula bar above the grid when `true`. Default: `false`. |
     * | `popups`         | An object with the popup options: `showClose`, `suggestions`, `fnHelp`, and `error`. |
     * | `direction`      | `'ltr'` or `'rtl'`. The layout direction of the editor and its popups. Default: the grid's layout direction. |
     *
     * Formula editing is opt-in per cell: set [`editor`](#editor) to `'formula'` on the cells,
     * columns, or grid that use the formula editor.
     *
     * Read more:
     * - [Formula builder](@/guides/formulas/formula-builder/formula-builder.md)
     * - [Plugins: `Formulas`](@/api/formulas.md)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @since 19.0.0
     * @memberof Options#
     * @type {object|boolean}
     * @default undefined
     * @category FormulaBuilder
     * @configScope grid
     *
     * @example
     * ```js
     * import * as FormulaBuilderModule from 'hyperformula-ui';
     * import { HyperFormula } from 'hyperformula';
     *
     * // the formula editor on every cell
     * editor: 'formula',
     * formulas: {
     *   engine: HyperFormula,
     * },
     * formulaBuilder: {
     *   builder: FormulaBuilderModule,
     *   showFormulaBar: true,
     * },
     * ```
     */
    formulaBuilder: undefined,

    /**
     * The `formulas` option configures the [`Formulas`](@/api/formulas.md) plugin.
     *
     * The [`Formulas`](@/api/formulas.md) plugin uses the [HyperFormula](https://handsontable.github.io/hyperformula/) calculation engine.
     * To install [HyperFormula](https://handsontable.github.io/hyperformula/), read the following:
     * - [Formula calculation: Initialization methods](@/guides/formulas/formula-calculation/formula-calculation.md#initialization-methods)
     *
     * You can set the `formulas` option to an object with the following properties:
     *
     * | Property    | Possible values                                                                                                                                                                                                        |
     * | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
     * | `engine`    | `HyperFormula` \|<br>A [HyperFormula](https://handsontable.github.io/hyperformula/) instance \|<br>A [HyperFormula configuration](https://handsontable.github.io/hyperformula/api/interfaces/configparams.html) object |
     * | `sheetId`   | A number                                                                                                                                                                                                               |
     * | `sheetName` | A string                                                                                                                                                                                                               |
     * | `language`  | A [HyperFormula language pack](https://handsontable.github.io/hyperformula/guide/localizing-functions.html), imported from `hyperformula/es/i18n/languages`                                                          |
     * | `hyperlinks` | `true` \|<br>`false` (default) \|<br>An object with `target` and `schemes`                                                                                                                                                   |
     * | `batchEvaluation` | `true` \|<br>`false` (default)                                                                                                                                                                                  |
     *
     * Set `batchEvaluation` to `true` to make HyperFormula recalculate once for the writes the grid makes while
     * its execution is suspended. [`batch()`](@/api/core.md#batch) is the way to get that saving, because it
     * suspends rendering too. Without the setting, every write recalculates.
     *
     * A read of a formula cell through the grid, such as `getDataAtCell()`, recalculates first, so it never
     * returns a stale value. Each render recalculates too. For that reason
     * [`batchExecution()`](@/api/core.md#batchexecution), or a
     * [`suspendExecution()`](@/api/core.md#suspendexecution) and
     * [`resumeExecution()`](@/api/core.md#resumeexecution) pair, saves nothing when each write renders.
     *
     * After a write, and until the next grid read or the end of the batch, a direct HyperFormula read
     * (`engine.getCellValue()`) throws "Computations are suspended". That includes another grid that shares the
     * engine. Read through the grid inside the batch, or read the engine after it.
     *
     * Set `hyperlinks` to `true` to render a cell whose formula is `HYPERLINK()` as a link. The cell
     * keeps its own renderer, and the link label is the value the formula returns. Only a cell whose
     * root expression is `HYPERLINK()` becomes a link, so a nested call such as
     * `=CONCATENATE("see ", HYPERLINK("https://example.com"))` renders as plain text.
     *
     * Set `hyperlinks` to an object to configure the links: `target` is `'_blank'` (default) or
     * `'_self'`, and `schemes` narrows the allowed URL schemes to a subset of `'http'`, `'https'`,
     * `'mailto'`, and `'tel'`.
     *
     * A link is created only for the `http`, `https`, `mailto` and `tel` schemes. Any other scheme,
     * `javascript:` included, renders the label as plain text instead. Press
     * <kbd>**Alt**</kbd>+<kbd>**Enter**</kbd> to open the link of the selected cell. Each link
     * element gets the `ht-link` and `ht-hyperlink` classes. To link plain URLs in cell values, see
     * [`autoLink`](#autoLink).
     *
     * Read more:
     * - [Plugins: `Formulas`](@/api/formulas.md)
     * - [Formula calculation](@/guides/formulas/formula-calculation/formula-calculation.md)
     * - [HyperFormula documentation: Client-side installation](https://handsontable.github.io/hyperformula/guide/client-side-installation)
     * - [HyperFormula documentation: Configuration options](https://handsontable.github.io/hyperformula/api/interfaces/configparams.html)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {object}
     * @default undefined
     * @category Formulas
     * @configScope grid
     *
     * @example
     * ```js
     * // either add the `HyperFormula` class
     * formulas: {
     *   // set `engine` to `HyperFormula`
     *   engine: HyperFormula,
     *   sheetId: 1,
     *   sheetName: 'Sheet 1'
     * }
     *
     * // or, render `HYPERLINK()` formulas as links
     * formulas: {
     *   engine: HyperFormula,
     *   hyperlinks: true
     * }
     *
     * // or, recalculate once for all writes made inside `batch()`
     * formulas: {
     *   engine: HyperFormula,
     *   batchEvaluation: true
     * }
     *
     * // or, open `HYPERLINK()` links in the same tab and link only web URLs
     * formulas: {
     *   engine: HyperFormula,
     *   hyperlinks: {
     *     target: '_self',
     *     schemes: ['http', 'https']
     *   }
     * }
     *
     * // or, add a HyperFormula instance
     * // initialized with the `'internal-use-in-handsontable'` license key
     * const hyperformulaInstance = HyperFormula.buildEmpty({
     *   licenseKey: 'internal-use-in-handsontable',
     * });
     *
     * formulas: {
     *   // set `engine` to a HyperFormula instance
     *   engine: hyperformulaInstance,
     *   sheetId: 1,
     *   sheetName: 'Sheet 1'
     * }
     *
     * // or, add a HyperFormula configuration object
     * formulas: {
     *   // set `engine` to a HyperFormula configuration object
     *   engine: {
     *     hyperformula: HyperFormula // or `engine: hyperformulaInstance`
     *     leapYear1900: false,       // this option comes from HyperFormula
     *     // add more HyperFormula configuration options
     *   },
     *   sheetId: 1,
     *   sheetName: 'Sheet 1'
     * }
     *
     * // use the same HyperFormula instance in multiple Handsontable instances
     *
     * // a Handsontable instance `hot1`
     * formulas: {
     *   engine: HyperFormula,
     *   sheetId: 1,
     *   sheetName: 'Sheet 1'
     * }
     *
     * // a Handsontable instance `hot2`
     * formulas: {
     *   engine: hot1.getPlugin('formulas').engine,
     *   sheetId: 1,
     *   sheetName: 'Sheet 1'
     * }
     *
     * // set a language pack for the built-in function names and formula syntax
     * import plPL from 'hyperformula/es/i18n/languages/plPL';
     *
     * formulas: {
     *   engine: HyperFormula,
     *   sheetName: 'Sheet 1',
     *   language: plPL
     * }
     *
     * // update the language at runtime
     * hot.updateSettings({
     *   formulas: {
     *     language: plPL
     *   }
     * });
     * ```
     */
    formulas: undefined,

    /**
     * The `fragmentSelection` option configures text selection settings.
     *
     * You can set the `fragmentSelection` option to one of the following:
     *
     * | Setting           | Description                                        |
     * | ----------------- | ------------------------------------------------- |
     * | `false` (default) | Disable text selection                            |
     * | `true`            | Enable text selection in multiple cells at a time |
     * | `'cell'`          | Enable text selection in one cell at a time       |
     *
     * With `fragmentSelection: true`, copying text across multiple cells requires a
     * [`selectionMode`](@/api/options.md#selectionmode) that allows selecting more than one cell.
     * When [`selectionMode`](@/api/options.md#selectionmode) is set to `'single'`, copying is
     * limited to a single cell.
     *
     * A text selection cannot span a frozen area and the rest of the grid, because the two are
     * rendered as separate tables. Selecting text inside a frozen row or column works, but as soon
     * as you drag the pointer out of the area you started in, the selection is cleared.
     *
     * Headers are not selectable, whether or not they are frozen.
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {boolean|string}
     * @default false
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // enable text selection in multiple cells at a time
     * fragmentSelection: true,
     *
     * // enable text selection in one cell a time
     * fragmentSelection: 'cell',
     * ```
     */
    fragmentSelection: false,

    /**
     * The `hashLength` option sets a fixed display length for the hash mask used by the
     * [`password`](@/guides/cell-types/password-cell-type/password-cell-type.md) cell type.
     *
     * By default, the hash length equals the actual value length. Set `hashLength` to a positive
     * integer to always display that many hash symbols regardless of the real value length.
     *
     * @memberof Options#
     * @type {number}
     * @default undefined
     * @category Core
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * columns: [
     *   {
     *     type: 'password',
     *     hashLength: 10,
     *   },
     * ],
     * ```
     */
    hashLength: undefined,

    /**
     * The `hashRevealDelay` option enables a brief character-reveal on each keystroke in the
     * [`password`](@/guides/cell-types/password-cell-type/password-cell-type.md) cell type editor.
     *
     * When set to a positive number (milliseconds), each typed character stays visible for that
     * duration and is then replaced by the `hashSymbol`. This lets the user confirm what they
     * typed without permanently exposing the value. Requires `type: 'password'`.
     *
     * @since 17.2.0
     * @memberof Options#
     * @type {number}
     * @default undefined
     * @category Core
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * columns: [
     *   {
     *     type: 'password',
     *     hashRevealDelay: 1000,
     *   },
     * ],
     * ```
     */
    hashRevealDelay: undefined,

    /**
     * The `hashSymbol` option sets the character used as the hash mask in the
     * [`password`](@/guides/cell-types/password-cell-type/password-cell-type.md) cell type renderer.
     *
     * Defaults to `'*'`. You can use any character, HTML entity, or string.
     *
     * @memberof Options#
     * @type {string}
     * @default '*'
     * @category Core
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * columns: [
     *   {
     *     type: 'password',
     *     hashSymbol: '•',
     *   },
     * ],
     * ```
     */
    hashSymbol: '*',

    /**
     * The `headerClassName` option allows adding one or more class names to the column headers' inner `div` element.
     * It can be used to align the labels in the column headers to left, center or right by setting this option to
     * `htLeft`, `htCenter`, or `htRight` respectively.
     *
     * @since 14.5.0
     * @memberof Options#
     * @type {string}
     * @default undefined
     * @category Core
     * @configScope grid columns
     *
     * @example
     * ```js
     * // Adding class names to all column headers
     * headerClassName: 'htRight my-class',
     *
     * columns: [
     *  {
     *    // Adding class names to the column header of a single column
     *    headerClassName: 'htRight my-class',
     *  }
     * ]
     * ```
     */
    headerClassName: undefined,

    /**
     * @description
     * The `headerCheckbox` option adds a "check all" checkbox to the header of a
     * [checkbox](@/guides/cell-types/checkbox-cell-type/checkbox-cell-type.md) column. A click on it checks every
     * checkbox in the column, or unchecks them when all of them are checked, and writes the values into
     * the data in one undo step. When only some cells are checked, the header checkbox shows the mixed
     * state. Read-only cells are skipped.
     *
     * You can set the `headerCheckbox` option to one of the following:
     *
     * | Setting                  | Description                                                                    |
     * | ------------------------ | ------------------------------------------------------------------------------ |
     * | `false` or unset (default) | No header checkbox                                                           |
     * | `true`                   | A header checkbox that writes to the rows that pass the filters (all pages)    |
     * | `{ scope: 'filtered' }`  | The same as `true`                                                             |
     * | `{ scope: 'all' }`       | Also writes to the rows the filters hide                                       |
     * | `{ scope: 'currentPage' }` | Writes only to the rows on the current page of the [`Pagination`](@/api/pagination.md) plugin |
     *
     * The option works only on columns whose [`type`](#type) is `'checkbox'`. Rows hidden with the
     * [`HiddenRows`](@/api/hiddenRows.md) plugin and rows trimmed with the [`TrimRows`](@/api/trimRows.md)
     * plugin are never written.
     *
     * Read more:
     * - [Checkbox cell type: Check all in the column header](@/guides/cell-types/checkbox-cell-type/checkbox-cell-type.md#check-all-in-the-column-header)
     * - [Plugins: `CheckboxHeader`](@/api/checkboxHeader.md)
     *
     * @memberof Options#
     * @type {boolean|object}
     * @default undefined
     * @category CheckboxHeader
     * @since 19.0.0
     * @configScope grid columns
     *
     * @example
     * ```js
     * columns: [
     *   { data: 'name' },
     *   // a "check all" checkbox in the header of the `active` column
     *   { data: 'active', type: 'checkbox', headerCheckbox: true },
     * ],
     * ```
     */
    headerCheckbox: undefined,

    /**
     * The `height` option configures the height of your grid.
     *
     * You can set the `height` option to one of the following:
     *
     * | Setting                                                                    | Example                              |
     * | -------------------------------------------------------------------------- | ------------------------------------ |
     * | A number of pixels                                                         | `height: 500`                        |
     * | A string with a number of pixels                                           | `height: '500'`, `height: '500px'`   |
     * | A string with a [CSS unit](https://www.w3schools.com/cssref/css_units.asp) | `height: '50%'`, `height: '75vh'`    |
     * | `'auto'`                                                                   | `height: 'auto'`                     |
     * | A function that returns a valid number or string                           | `height() { return 500; }`           |
     *
     * Any other value the browser can read as a CSS length or expression (`'20em'`,
     * `'calc(100% - 40px)'`, `'var(--grid-height)'`) is passed through as written. A value the
     * browser cannot read as a size (`'abc'`, `-100`, `true`) is ignored, and so are these CSS
     * keywords: `'inherit'`, `'initial'`, `'unset'`, `'revert'`, `'revert-layer'`, `'none'`, and
     * `'normal'`, which do not set a size; `'min-content'`, `'max-content'`, and `'fit-content'`,
     * which size the grid to its full content, so it cannot scroll inside its box; and `'stretch'`,
     * `'-webkit-fill-available'`, and `'-moz-available'`, which fill the container but read as a
     * fixed size. An ignored value leaves the grid's height as it was, and a warning is printed once
     * per grid and value.
     *
     * A number or a CSS length sizes the grid's box. Handsontable writes
     * `height: <value>; overflow: clip;` as inline styles on the root element, and the grid
     * scrolls its rows inside that box. An `overflow-x` or `overflow-y` you set yourself on the
     * root element is left alone, on that axis, and clips the grid in its place.
     *
     * #### How `'auto'` differs from leaving `height` unset
     *
     * When you set `height: 'auto'`, Handsontable writes `height: auto` as an inline style on the
     * root element, and nothing else. The grid behaves like a plain block element: it grows to fit
     * its rows, the nearest scrolling ancestor or the page scrolls it, and off-screen rows stay
     * virtualized. The inline value overrides a `height` a stylesheet sets on the root element.
     *
     * When you leave `height` unset, Handsontable does not touch the root element's inline
     * styles. Sizing is governed by your CSS, and the nearest ancestor with `overflow: auto`
     * or `overflow: hidden` becomes the scroll parent. If no such ancestor exists, the window
     * scrolls. See the [Grid size](@/guides/getting-started/grid-size/grid-size.md) guide for
     * details.
     *
     * Passing `null` through [`updateSettings()`](@/api/core.md#updatesettings) restores the root
     * element's initial inline height and the overflow that came with it. A `width` set through
     * the option is left in place.
     *
     * ::: tip
     * Inside a parent with a fixed height and `overflow: auto`, a grid with `height: 'auto'` fills
     * the parent and scrolls inside it rather than growing past it.
     * :::
     *
     * Read more:
     * - [Grid size](@/guides/getting-started/grid-size/grid-size.md)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {number|'auto'|string|Function}
     * @default undefined
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // set the grid's height to 500px
     * height: 500,
     *
     * // set the grid's height to 75vh
     * height: '75vh',
     *
     * // let the grid grow to fit all its rows (no internal vertical scroll)
     * height: 'auto',
     *
     * // set the grid's height to 500px, using a function
     * height() {
     *   return 500;
     * },
     * ```
     */
    height: undefined,

    /**
     * The `hiddenColumns` option configures the [`HiddenColumns`](@/api/hiddenColumns.md) plugin.
     *
     * You can set the `hiddenColumns` option to one of the following:
     *
     * | Setting   | Description                                                                                  |
     * | --------- | -------------------------------------------------------------------------------------------- |
     * | `false`   | Disable the [`HiddenColumns`](@/api/hiddenColumns.md) plugin                                 |
     * | `true`    | Enable the [`HiddenColumns`](@/api/hiddenColumns.md) plugin with the default plugin options  |
     * | An object | - Enable the [`HiddenColumns`](@/api/hiddenColumns.md) plugin<br>- Modify the plugin options |
     *
     * If you set the `hiddenColumns` to an object, you can set the following [`HiddenColumns`](@/api/hiddenColumns.md) plugin options:
     *
     * | Property           | Possible values     | Description                                                                                                                                             |
     * | ------------------ | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
     * | `columns`          | An array of indexes | An array of indexes of columns that are hidden at initialization                                                                                        |
     * | `copyPasteEnabled` | `true` \| `false`   | `true`: when copying or pasting data, take hidden columns into account<br>`false`: when copying or pasting data, don't take hidden columns into account |
     * | `indicators`       | `true` \| `false`   | `true`: display UI markers to indicate the presence of hidden columns<br>`false`: display UI markers                                                    |
     *
     * Read more:
     * - [Plugins: `HiddenColumns`](@/api/hiddenColumns.md)
     * - [Column hiding](@/guides/columns/column-hiding/column-hiding.md)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {boolean|object}
     * @default undefined
     * @category HiddenColumns
     * @configScope grid
     *
     * @example
     * ```js
     * // enable the `HiddenColumns` plugin
     * hiddenColumns: true,
     *
     * // enable `HiddenColumns` plugin, and modify the plugin options
     * hiddenColumns: {
     *   // set columns that are hidden by default
     *   columns: [5, 10, 15],
     *   // when copying or pasting data, take hidden columns into account
     *   copyPasteEnabled: true,
     *   // show where hidden columns are
     *   indicators: true
     * }
     * ```
     */
    hiddenColumns: undefined,

    /**
     * The `hiddenRows` option configures the [`HiddenRows`](@/api/hiddenRows.md) plugin.
     *
     * You can set the `hiddenRows` option to one of the following:
     *
     * | Setting   | Description                                                                            |
     * | --------- | -------------------------------------------------------------------------------------- |
     * | `false`   | Disable the [`HiddenRows`](@/api/hiddenRows.md) plugin                                 |
     * | `true`    | Enable the [`HiddenRows`](@/api/hiddenRows.md) plugin with the default plugin options  |
     * | An object | - Enable the [`HiddenRows`](@/api/hiddenRows.md) plugin<br>- Modify the plugin options |
     *
     * If you set the `hiddenRows` to an object, you can set the following [`HiddenRows`](@/api/hiddenRows.md) plugin options:
     *
     * | Property           | Possible values     | Description                                                                                                                                       |
     * | ------------------ | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
     * | `rows   `          | An array of indexes | An array of indexes of rows that are hidden at initialization                                                                                     |
     * | `copyPasteEnabled` | `true` \| `false`   | `true`: when copying or pasting data, take hidden rows into account<br>`false`: when copying or pasting data, don't take hidden rows into account |
     * | `indicators`       | `true` \| `false`   | `true`: display UI markers to indicate the presence of hidden rows<br>`false`: display UI markers                                                 |
     *
     * Read more:
     * - [Plugins: `HiddenRows`](@/api/hiddenRows.md)
     * - [Row hiding](@/guides/rows/row-hiding/row-hiding.md)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {boolean|object}
     * @default undefined
     * @category HiddenRows
     * @configScope grid
     *
     * @example
     * ```js
     * // enable the `HiddenRows` plugin
     * hiddenRows: true,
     *
     * // enable `HiddenRows` plugin, and modify the plugin options
     * hiddenRows: {
     *   // set rows that are hidden by default
     *   rows: [5, 10, 15],
     *   // when copying or pasting data, take hidden rows into account
     *   copyPasteEnabled: true,
     *   // show where hidden rows are
     *   indicators: true
     * }
     * ```
     */
    hiddenRows: undefined,

    /**
     * The `initialState` option configures the grid's initial state.
     * This object accepts any grid configuration option. In case of conflicts between
     * `initialState` and table settings, the table settings take precedence.
     * Note: The `initialState` option is ignored when passed to the
     * [`updateSettings()`](@/api/core.md#updatesettings) method.
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @since 16.1.0
     * @memberof Options#
     * @type {object | undefined}
     * @default undefined
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * initialState: {
     *   // configure initial column order
     *   manualColumnMove: [1, 0],
     * },
     * ```
     */
    initialState: undefined,

    /**
     * The `invalidCellClassName` option lets you add a CSS class name to cells
     * that were marked as `invalid` by the [cell validator](@/guides/cell-functions/cell-validator/cell-validator.md).
     *
     * Read more:
     * - [Cell validator](@/guides/cell-functions/cell-validator/cell-validator.md)
     * - [`currentRowClassName`](#currentRowClassName)
     * - [`currentHeaderClassName`](#currentHeaderClassName)
     * - [`activeHeaderClassName`](#activeHeaderClassName)
     * - [`currentColClassName`](#currentColClassName)
     * - [`readOnlyCellClassName`](#readOnlyCellClassName)
     * - [`commentedCellClassName`](#commentedCellClassName)
     * - [`noWordWrapClassName`](#noWordWrapClassName)
     * - [`TableClassName`](#TableClassName)
     * - [`className`](#className)
     *
     * @memberof Options#
     * @type {string}
     * @default 'htInvalid'
     * @category Core
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * // add a `highlight-error` CSS class name
     * // to every `invalid` cell`
     * invalidCellClassName: 'highlight-error',
     * ```
     */
    invalidCellClassName: 'htInvalid',

    /**
     * The `imeFastEdit` option allows using the "fast edit" feature for the IME users. It's disabled by default
     * because of its incompatibility with some of the accessibility features.
     *
     * Enabling this option can make a negative impact on how some screen readers handle reading the table cells.
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @since 14.0.0
     * @memberof Options#
     * @type {boolean}
     * @category Core
     * @configScope grid
     */
    imeFastEdit: false,

    /**
     * The `isEmptyCol` option lets you define your own custom method
     * for checking if a column at a given visual index is empty.
     *
     * The `isEmptyCol` setting overwrites the built-in [`isEmptyCol`](@/api/core.md#isEmptyCol) method.
     * The function receives a visual column index and must return a `boolean`.
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {Function}
     * @param {number} col Visual column index.
     * @returns {boolean}
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // overwrite the built-in `isEmptyCol` method
     * isEmptyCol(visualColumnIndex) {
     *    // your custom method
     *    ...
     * },
     * ```
     */
    isEmptyCol(this: HotInstance, col: number) {
      let row;
      let value;
      const { dataSchema, dataDotNotation } = this.getSettings();
      const hasExplicitSchema = !!dataSchema;
      const schema = this.getSchema() as Record<string | number, unknown>;
      const prop = this.colToProp(col);
      const rowLen = this.countRows();
      const isSchemaFunction = typeof dataSchema === 'function';
      // A column index that names no column has no schema entry to compare against. Every value
      // read from it is empty anyway, so the comparisons below are never reached in that case.
      let schemaDefault = prop === null ?
        undefined : getSchemaDefault(schema, prop, dataDotNotation, hasExplicitSchema);

      for (row = 0; row < rowLen; row++) {
        value = this.getDataAtCell(row, col);

        if (isEmpty(value) === false) {
          if (isSchemaFunction && prop !== null) {
            schemaDefault = getSchemaDefault(
              getRowSchema(this, dataSchema, row)!, prop, dataDotNotation, hasExplicitSchema);
          }

          if (!isSchemaDefault(value, schemaDefault, hasExplicitSchema)) {
            return false;
          }
        }
      }

      return true;
    },

    /**
     * The `isEmptyRow` option lets you define your own custom method
     * for checking if a row at a given visual index is empty.
     *
     * The `isEmptyRow` setting overwrites the built-in [`isEmptyRow`](@/api/core.md#isEmptyRow) method.
     * The function receives a visual row index and must return a `boolean`.
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {Function}
     * @param {number} row Visual row index.
     * @returns {boolean}
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // overwrite the built-in `isEmptyRow` method
     * isEmptyRow(visualRowIndex) {
     *    // your custom method
     *    ...
     * },
     * ```
     */
    isEmptyRow(this: HotInstance, row: number) {
      let col;
      let value;
      const { dataSchema, dataDotNotation } = this.getSettings();
      const hasExplicitSchema = !!dataSchema;
      const schema = (getRowSchema(this, dataSchema, row) ?? this.getSchema()) as Record<string | number, unknown>;
      const colLen = this.countCols();

      for (col = 0; col < colLen; col++) {
        value = this.getDataAtCell(row, col);

        if (isEmpty(value) === false) {
          const prop = this.colToProp(col);
          // See `isEmptyCol()` — a column index that names no column has no schema entry.
          const schemaDefault = prop === null ?
            undefined : getSchemaDefault(schema, prop, dataDotNotation, hasExplicitSchema);

          if (!isSchemaDefault(value, schemaDefault, hasExplicitSchema)) {
            return false;
          }
        }
      }

      return true;
    },

    /**
     * @description
     * The `label` option configures [`checkbox`](@/guides/cell-types/checkbox-cell-type/checkbox-cell-type.md) cells` labels.
     *
     * You can set the `label` option to an object with the following properties:
     *
     * | Property    | Possible values                   | Description                                                                                                                                                                                                             |
     * | ----------- | --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
     * | `position`  | `'after'` (default) \| `'before'` | `'after'`: place the label to the right of the checkbox<br>`'before'`: place the label to the left of the checkbox                                                                                                      |
     * | `value`     | A string \| A function            | The label's text                                                                                                                                                                                                        |
     * | `separated` | `false` (default) \| `true`       | `false`: don't separate the label from the checkbox<br>`true`: separate the label from the checkbox                                                                                                                     |
     * | `property`  | A string                          | - A [`data`](#data) object property name that's used as the label's text <br>- Works only when the [`data`](#data) option is set to an [array of objects](@/guides/getting-started/binding-to-data/binding-to-data.md#array-of-objects) |
     *
     * Read more:
     * - [Checkbox cell type: Checkbox labels](@/guides/cell-types/checkbox-cell-type/checkbox-cell-type.md#checkbox-labels)
     *
     * @memberof Options#
     * @type {object}
     * @default undefined
     * @category Core
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * columns: [{
     *   type: 'checkbox',
     *   // add 'My label:' after the checkbox
     *   label: { position: 'before', value: 'My label: ', separated: true }
     * }],
     * ```
     */
    label: undefined,

    /**
     * The `language` option configures Handsontable's [language](@/guides/internationalization/language/language.md) settings.
     *
     * This option controls the language used for all built-in UI strings, including context menu labels,
     * column sorting labels, validation messages, and other user-visible text. It does not affect the locale
     * used for number or date formatting - use the [`locale`](#locale) option for that.
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * You can set the `language` option to one of the following:
     *
     * | Setting             | Description                 |
     * | ------------------- | --------------------------- |
     * | `'en-US'` (default) | English - United States     |
     * | `'ar-AR'`           | Arabic - Global<br><br>To properly render this language, set the [layout direction](@/guides/internationalization/layout-direction/layout-direction.md) to RTL. |
     * | `'bn-BD'`           | Bangla - Bangladesh         |
     * | `'cs-CZ'`           | Czech - Czech Republic      |
     * | `'de-CH'`           | German - Switzerland        |
     * | `'de-DE'`           | German - Germany            |
     * | `'es-MX'`           | Spanish - Mexico            |
     * | `'fa-IR'`           | Persian - Iran              |
     * | `'fr-FR'`           | French - France             |
     * | `'hr-HR'`           | Croatian - Croatia          |
     * | `'it-IT'`           | Italian - Italy             |
     * | `'ja-JP'`           | Japanese - Japan            |
     * | `'ko-KR'`           | Korean - Korea              |
     * | `'lv-LV'`           | Latvian - Latvia            |
     * | `'nb-NO'`           | Norwegian (Bokmål) - Norway |
     * | `'nl-NL'`           | Dutch - Netherlands         |
     * | `'pl-PL'`           | Polish - Poland             |
     * | `'pt-BR'`           | Portuguese - Brazil         |
     * | `'ru-RU'`           | Russian - Russia            |
     * | `'sr-Latn-RS'`      | Serbian (Latin) - Serbia    |
     * | `'sr-SP'`           | Serbian (Latin) - Serbia (deprecated alias of `'sr-Latn-RS'`) |
     * | `'zh-CN'`           | Chinese - China             |
     * | `'zh-TW'`           | Chinese - Taiwan            |
     *
     * Read more:
     * - [Language](@/guides/internationalization/language/language.md)
     * - [`locale`](#locale)
     * - [`layoutDirection`](#layoutdirection)
     *
     * @memberof Options#
     * @type {string}
     * @default 'en-US'
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // set Handsontable's language to Polish
     * language: 'pl-PL',
     * ```
     */
    language: 'en-US',

    /**
     * The `layoutDirection` option configures whether Handsontable renders from the left to the right, or from the right to the left.
     *
     * You can set the layout direction only at Handsontable's [initialization](@/guides/getting-started/installation/installation.md#initialize-handsontable). Any change of the `layoutDirection` option after the initialization (e.g. using the [`updateSettings()`](@/api/core.md#updatesettings) method) throws an error, even when you didn't set the option at initialization.
     *
     * You can set the `layoutDirection` option only [for the entire grid](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * You can't set it for individual columns, rows, or cells.
     *
     * You can set the `layoutDirection` option to one of the following strings:
     *
     * | Setting             | Description                                                                                                                                                                                  |
     * | ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
     * | `inherit` (default) | Set Handsontable's layout direction automatically,<br>based on the value of your HTML document's [`dir`](https://developer.mozilla.org/en-US/docs/Web/HTML/Global_attributes/dir) attribute  |
     * | `rtl`               | Render Handsontable from the right to the left,<br>even when your HTML document's [`dir`](https://developer.mozilla.org/en-US/docs/Web/HTML/Global_attributes/dir) attribute is set to `ltr` |
     * | `ltr`               | Render Handsontable from the left to the right,<br>even when your HTML document's [`dir`](https://developer.mozilla.org/en-US/docs/Web/HTML/Global_attributes/dir) attribute is set to `rtl` |
     *
     * Read more:
     * - [Layout direction](@/guides/internationalization/layout-direction/layout-direction.md)
     * - [Language](@/guides/internationalization/language/language.md)
     * - [`language`](#language)
     * - [`locale`](#locale)
     * - [`fixedColumnsStart`](#fixedcolumnsstart)
     * - [`fixedColumnsEnd`](#fixedcolumnsend)
     * - [`customBorders`](#customBorders)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {string}
     * @default 'inherit'
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // inherit Handsontable's layout direction
     * // from the value of your HTML document's `dir` attribute
     * layoutDirection: 'inherit',
     *
     * // render Handsontable from the right to the left
     * // regardless of your HTML document's `dir`
     * layoutDirection: 'rtl',
     *
     * // render Handsontable from the left to the right
     * // regardless of your HTML document's `dir`
     * layoutDirection: 'ltr',
     * ```
     */
    layoutDirection: 'inherit',

    /**
     * The `layout` option configures the order of plugin UI elements within the user-orderable
     * wrapper slots rendered around the grid: `top`, `bottom`, `start`, and `end`. The `top` and
     * `bottom` slots sit above and below the grid. The `start` and `end` slots sit at the grid's
     * inline-start and inline-end edges (with [`layoutDirection: 'rtl'`](#layoutdirection), `start`
     * is on the right). Each slot takes an ordered array of element keys (for example
     * `'pagination'`). Keys you list are placed first in that order; any remaining elements follow
     * by their default weight. The grid and the overlays layer (the
     * modal layer, such as the dialog) are not orderable through this option. The license
     * notification is not orderable either; it always renders last in the `bottom` slot.
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @since 18.0.0
     * @memberof Options#
     * @type {object}
     * @default undefined
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // render pagination above a custom 'summary' element registered in the bottom slot
     * layout: {
     *   bottom: ['pagination', 'summary'],
     * },
     *
     * // in the start side slot, render a custom 'filters' panel at the outer edge, before a custom 'notes' panel
     * layout: {
     *   start: ['filters', 'notes'],
     * },
     * ```
     */
    layout: undefined,

    /**
     * The `licenseKey` option sets your Handsontable license key.
     *
     * You can set the `licenseKey` option to one of the following:
     *
     * | Setting                                                                                                 | Description                                                                                       |
     * | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
     * | A string with your [commercial license key](@/guides/getting-started/license-key/license-key.md#commercial-license) | For [commercial use](@/guides/technical-specification/software-license/software-license.md#commercial-use)         |
     * | A string with your [license key](@/guides/getting-started/license-key/license-key.md#license-key-format) (plain-English text ending with a `[...]` block) | For trial, subscription, or perpetual use |
     *
     * Since Handsontable 19.0, the `'non-commercial-and-evaluation'` key is not a valid key: it locks the
     * grid, as any invalid key does.
     *
     * To get a key, start a [free trial](https://handsontable.com/evaluation/) or, for a non-commercial
     * project, apply for a [sponsored license](https://handsontable.com/sponsorship/).
     * See [Get a license key](@/guides/getting-started/license-key/license-key.md#get-a-license-key).
     *
     * Read more:
     * - [License key](@/guides/getting-started/license-key/license-key.md)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {string}
     * @default undefined
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // for commercial use (legacy 25-character format)
     * licenseKey: 'xxxxx-xxxxx-xxxxx-xxxxx-xxxxx', // your commercial license key
     *
     * // for an entitlement license key (trial, subscription, or perpetual),
     * // pass the whole key string exactly as you received it – the key
     * // protects its text too, so the `[...]` block on its own is not a valid key;
     * // the text contains quotes, so use a template literal
     * licenseKey: `This is a Handsontable license key for Acme Corp, ... for the "Acme Portal" project. ... [eyJwcm9kdWN0cyI6...3a4f8361]`,
     * ```
     */
    licenseKey: undefined,

    /**
     * The `limitFixedToViewport` option keeps the [frozen rows and columns](@/guides/columns/column-freezing/column-freezing.md)
     * from growing larger than the space the grid has.
     *
     * By default, Handsontable draws the frozen area in full. If the frozen rows and columns need more space than
     * the grid has, they cover the whole grid, and you can no longer scroll the rest of it into view.
     *
     * When you set `limitFixedToViewport` to `true`, Handsontable draws only as many frozen columns and rows as fit,
     * and keeps a strip of the grid scrollable. The option changes what is drawn, not what you configured:
     * - [`getSettings()`](@/api/core.md#getsettings) still returns the values of [`fixedColumnsStart`](#fixedcolumnsstart),
     * [`fixedColumnsEnd`](#fixedcolumnsend), [`fixedRowsTop`](#fixedrowstop), and [`fixedRowsBottom`](#fixedrowsbottom).
     * - The count is measured again when the grid is resized, so the frozen area returns when the grid grows.
     * - A strip of at least 40 px stays scrollable on each axis.
     * - The start columns have priority over the end columns, and the top rows have priority over the bottom rows.
     * When the start columns or top rows fill the grid, the end columns or bottom rows are not drawn as frozen at all.
     * - When a user changes the frozen area with the [`FreezeBar`](@/api/freezeBar.md) plugin, the new count replaces the
     * configured one, and the frozen area no longer returns when the grid grows.
     * - When one more frozen column would not fit, [`freezeColumn()`](@/api/manualColumnFreeze.md#freezecolumn) does
     * nothing, and its `afterColumnFreeze` hook reports that the freeze was not performed.
     *
     * Handsontable measures the frozen area while it renders. When the first measurement was off (a row that was never
     * drawn, or a scrollbar that appeared), it draws once more, so [`beforeViewRender`](@/api/hooks.md#beforeviewrender) and
     * [`afterViewRender`](@/api/hooks.md#afterviewrender) can run twice for one render. A change that makes a frozen row
     * taller can cost that extra draw each time.
     *
     * Read more:
     * - [Column freezing](@/guides/columns/column-freezing/column-freezing.md#frozen-area-size-limit)
     * - [Row freezing](@/guides/rows/row-freezing/row-freezing.md#frozen-area-size-limit)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {boolean}
     * @default false
     * @since 19.0.0
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // draw only the frozen columns and rows that fit the grid
     * limitFixedToViewport: true,
     * ```
     */
    limitFixedToViewport: false,

    /**
     * The `locale` option configures Handsontable's [locale](@/guides/internationalization/locale/locale.md) settings.
     *
     * You can set the `locale` option to any valid and canonicalized Unicode BCP 47 locale tag,
     * both for the [entire grid](@/guides/internationalization/locale/locale.md#set-the-grid-s-locale),
     * and for [individual columns](@/guides/internationalization/locale/locale.md#set-a-column-s-locale).
     *
     * Read more:
     * - [Locale](@/guides/internationalization/locale/locale.md)
     * - [`language`](#language)
     * - [`layoutDirection`](#layoutdirection)
     *
     * @memberof Options#
     * @type {string}
     * @default 'en-US'
     * @category Core
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * // set the entire grid's locale to Polish
     * locale: 'pl-PL',
     *
     * // set individual columns' locales
     * columns: [
     *   {
     *     // set the first column's locale to Polish
     *     locale: 'pl-PL',
     *   },
     *   {
     *     // set the second column's locale to German
     *     locale: 'de-DE',
     *   },
     * ],
     * ```
     */
    locale: 'en-US',

    /**
     * @description
     * The `loading` option configures the [`Loading`](@/api/loading.md) plugin.
     *
     * The [`Loading`](@/api/loading.md) plugin depends on the [`Dialog`](@/api/dialog.md) plugin and turns it
     * on while `loading` is enabled, so you don't need to set [`dialog: true`](#dialog). The `dialog`
     * option itself keeps its value. When you turn `loading` off, the Dialog plugin turns off too, unless
     * the `dialog` option is set.
     *
     * You can set the `loading` option to one of the following:
     *
     * | Setting   | Description                                                                 |
     * | --------- | --------------------------------------------------------------------------- |
     * | `false`   | Disable the [`Loading`](@/api/loading.md) plugin                           |
     * | `true`    | Enable the [`Loading`](@/api/loading.md) plugin with default configuration |
     * | An object | - Enable the [`Loading`](@/api/loading.md) plugin<br>- Apply custom configuration |
     *
     * If you set the `loading` option to an object, you can configure the following loading options:
     *
     * | Option        | Possible settings | Description                                               |
     * | ------------- | ----------------- | --------------------------------------------------------- |
     * | `icon`        | A string          | Custom loading icon to display (default: `<svg />`)       |
     * | `title`       | A string          | Custom loading title to display (default: `'Loading...'`) |
     * | `description` | A string          | Custom loading description to display (default: `''`)     |
     *
     * `title` and `description` render as text. Markup passed in them shows up literally rather
     * than being interpreted, so use `icon` for the one slot that takes markup.
     *
     * Read more:
     * - [Plugins: `Loading`](@/api/loading.md)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * The loading indicator is available on the main grid only. In a grid nested in a cell, that is a
     * cell of the
     * [`handsontable`](@/guides/cell-types/handsontable-cell-type/handsontable-cell-type.md) cell type, this
     * option has no effect.
     *
     * @since 16.1.0
     * @memberof Options#
     * @type {boolean|object}
     * @default false
     * @category Loading
     * @configScope grid
     *
     * @example
     * ```js
     * // enable the `Loading` plugin with default configuration
     * loading: true,
     *
     * // enable the `Loading` plugin with custom configuration
     * loading: {
     *   icon: 'A custom loading icon in SVG format',
     *   title: 'Custom loading title',
     *   description: 'Custom loading description',
     * }
     * ```
     */
    loading: false,

    /**
     * @description
     * The `notification` option configures the [`Notification`](@/api/notification.md) plugin.
     *
     * You can set the `notification` option to one of the following:
     *
     * | Setting   | Description                                                                 |
     * | --------- | --------------------------------------------------------------------------- |
     * | `false`   | Disable the [`Notification`](@/api/notification.md) plugin                |
     * | `true`    | Enable the plugin with default options                                      |
     * | An object | Enable the plugin and set `stackLimit` and `animation`                      |
     *
     * ##### notification: Additional options
     *
     * | Option        | Type      | Default | Description |
     * | ------------- | --------- | ------- | ----------- |
     * | `stackLimit`  | `number`  | `10`    | Maximum visible toasts per corner. Extra requests are queued. |
     * | `animation`   | `boolean` | `true`  | Fade and slide animation when toasts appear. |
     *
     * Read more:
     * - [Plugins: `Notification`](@/api/notification.md)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * Notifications are available on the main grid only. In a grid nested in a cell, that is a cell of
     * the [`handsontable`](@/guides/cell-types/handsontable-cell-type/handsontable-cell-type.md) cell type, this
     * option has no effect.
     *
     * @since 17.1.0
     * @memberof Options#
     * @type {boolean|object}
     * @default false
     * @category Notification
     * @configScope grid
     *
     * @example
     * ```js
     * notification: true,
     * ```
     */
    notification: false,

    /**
     * The `freezeBar` option configures the [`FreezeBar`](@/api/freezeBar.md) plugin.
     *
     * The plugin draws a bar on each edge of the frozen area. You drag the bar, or focus it and press the arrow keys,
     * to change how many rows or columns are frozen. An edge with nothing frozen has a short handle on a corner of
     * the headers, so users can start freezing from there.
     *
     * You can set the `freezeBar` option to one of the following:
     *
     * | Setting   | Description                                                                              |
     * | --------- | ---------------------------------------------------------------------------------------- |
     * | `true`    | Enable the [`FreezeBar`](@/api/freezeBar.md) plugin for rows and columns                  |
     * | `false`   | Disable the [`FreezeBar`](@/api/freezeBar.md) plugin                                      |
     * | An object | Enable the [`FreezeBar`](@/api/freezeBar.md) plugin and choose the axes                   |
     *
     * The object form accepts the following properties:
     *
     * | Property  | Type      | Default | Description                           |
     * | --------- | --------- | ------- | ------------------------------------- |
     * | `rows`    | `boolean` | `true`  | Show the bar for frozen rows          |
     * | `columns` | `boolean` | `true`  | Show the bar for frozen columns       |
     *
     * The plugin changes the frozen counts on the grid only. It does not write them back to the settings you passed
     * in, so an application that keeps the counts in its own state copies them in the
     * [`afterFreezeChange`](@/api/hooks.md#afterfreezechange) hook.
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {boolean|object}
     * @default undefined
     * @category FreezeBar
     * @configScope grid
     * @since 19.0.0
     *
     * @example
     * ```js
     * // enable the `FreezeBar` plugin
     * freezeBar: true,
     *
     * // enable the `FreezeBar` plugin for columns only
     * freezeBar: {
     *   rows: false,
     * },
     * ```
     */
    freezeBar: undefined,

    /**
     * The `manualColumnFreeze` option configures the [`ManualColumnFreeze`](@/api/manualColumnFreeze.md) plugin.
     *
     * You can set the `manualColumnFreeze` option to one of the following:
     *
     * | Setting  | Description                                                            |
     * | -------- | ---------------------------------------------------------------------- |
     * | `true`   | Enable the [`ManualColumnFreeze`](@/api/manualColumnFreeze.md) plugin  |
     * | `false`  | Disable the [`ManualColumnFreeze`](@/api/manualColumnFreeze.md) plugin |
     * | An object | Enable the [`ManualColumnFreeze`](@/api/manualColumnFreeze.md) plugin and configure it |
     *
     * The object form accepts the following property:
     *
     * | Property                | Type      | Default | Description                                                                                                                                                                  |
     * | ----------------------- | --------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
     * | `restoreColumnPosition` | `boolean` | `false` | When `true`, an unfrozen column goes back among the scrollable columns by its data source order: right after the last scrollable column that comes before it in the data source. When `false`, it stays right after the frozen columns. Available since 19.0.0. |
     *
     * Read more:
     * - [Column freezing](@/guides/columns/column-freezing/column-freezing.md#user-triggered-freeze)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {boolean|object}
     * @default undefined
     * @category ManualColumnFreeze
     * @configScope grid
     *
     * @example
     * ```js
     * // enable the `ManualColumnFreeze` plugin
     * manualColumnFreeze: true,
     *
     * // enable the `ManualColumnFreeze` plugin, and move an unfrozen column back by its data source order
     * manualColumnFreeze: {
     *   restoreColumnPosition: true,
     * },
     * ```
     */
    manualColumnFreeze: undefined,

    /**
     * The `manualColumnMove` option configures the [`ManualColumnMove`](@/api/manualColumnMove.md) plugin.
     *
     * You can set the `manualColumnMove` option to one of the following:
     *
     * | Setting  | Description                                                                                                        |
     * | -------- | ------------------------------------------------------------------------------------------------------------------ |
     * | `true`   | Enable the [`ManualColumnMove`](@/api/manualColumnMove.md) plugin                                                  |
     * | `false`  | Disable the [`ManualColumnMove`](@/api/manualColumnMove.md) plugin                                                 |
     * | An array | - Enable the [`ManualColumnMove`](@/api/manualColumnMove.md) plugin<br>- Move individual columns at initialization |
     *
     * Read more:
     * - [Column moving](@/guides/columns/column-moving/column-moving.md)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {boolean|number[]}
     * @default undefined
     * @category ManualColumnMove
     * @configScope grid
     *
     * @example
     * ```js
     * // enable the `ManualColumnMove` plugin
     * manualColumnMove: true,
     *
     * // enable the `ManualColumnMove` plugin
     * // at initialization, move column 0 to 1
     * // at initialization, move column 1 to 4
     * // at initialization, move column 2 to 6
     * manualColumnMove: [1, 4, 6],
     * ```
     */
    manualColumnMove: undefined,

    /**
     * @description
     * The `manualColumnResize` option configures the [`ManualColumnResize`](@/api/manualColumnResize.md) plugin.
     *
     * You can set the `manualColumnResize` option to one of the following:
     *
     * | Setting  | Description                                                                                                           |
     * | -------- | --------------------------------------------------------------------------------------------------------------------- |
     * | `true`   | Enable the [`ManualColumnResize`](@/api/manualColumnResize.md) plugin                                                 |
     * | `false`  | Disable the [`ManualColumnResize`](@/api/manualColumnResize.md) plugin                                                |
     * | An array | - Enable the [`ManualColumnResize`](@/api/manualColumnResize.md) plugin<br>- Set initial widths of individual columns |
     *
     * Read more:
     * - [Column width: Column stretching](@/guides/columns/column-width/column-width.md#column-stretching)
     * - [Column width: Column stretching and manual resizing](@/guides/columns/column-width/column-width.md#column-stretching-and-manual-resizing)
     *
     * When you set initial widths through the array form, those columns are excluded from
     * [`stretchH`](#stretchh) redistribution. Only the columns without a pre-defined width are stretched.
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {boolean|number[]}
     * @default undefined
     * @category ManualColumnResize
     * @configScope grid
     *
     * @example
     * ```js
     * // enable the `manualColumnResize` plugin
     * manualColumnResize: true,
     *
     * // enable the `manualColumnResize` plugin
     * // set the initial width of column 0 to 40 pixels
     * // set the initial width of column 1 to 50 pixels
     * // set the initial width of column 2 to 60 pixels
     * manualColumnResize: [40, 50, 60],
     * ```
     */
    manualColumnResize: undefined,

    /**
     * @description
     * The `manualRowMove` option configures the [`ManualRowMove`](@/api/manualRowMove.md) plugin.
     *
     * You can set the `manualRowMove` option to one of the following:
     *
     * | Setting  | Description                                                                                               |
     * | -------- | --------------------------------------------------------------------------------------------------------- |
     * | `true`   | Enable the [`ManualRowMove`](@/api/manualRowMove.md) plugin                                               |
     * | `false`  | Disable the [`ManualRowMove`](@/api/manualRowMove.md) plugin                                              |
     * | An array | - Enable the [`ManualRowMove`](@/api/manualRowMove.md) plugin<br>- Move individual rows at initialization |
     *
     * Read more:
     * - [Row moving](@/guides/rows/row-moving/row-moving.md)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {boolean|number[]}
     * @default undefined
     * @category ManualRowMove
     * @configScope grid
     *
     * @example
     * ```js
     * // enable the `ManualRowMove` plugin
     * manualRowMove: true,
     *
     * // enable the `ManualRowMove` plugin
     * // at initialization, move row 1 to 0
     * // at initialization, move row 4 to 1
     * // at initialization, move row 6 to 2
     * manualRowMove: [1, 4, 6],
     * ```
     */
    manualRowMove: undefined,

    /**
     * @description
     * The `manualRowResize` option configures the [`ManualRowResize`](@/api/manualRowResize.md) plugin.
     *
     * You can set the `manualRowResize` option to one of the following:
     *
     * | Setting  | Description                                                                                                   |
     * | -------- | ------------------------------------------------------------------------------------------------------------- |
     * | `true`   | Enable the [`ManualRowResize`](@/api/manualRowResize.md) plugin                                               |
     * | `false`  | Disable the [`ManualRowResize`](@/api/manualRowResize.md) plugin                                              |
     * | An array | - Enable the [`ManualRowResize`](@/api/manualRowResize.md) plugin<br>- Set initial heights of individual rows |
     *
     * Read more:
     * - [Row height: Adjust the row height manually](@/guides/rows/row-height/row-height.md#adjust-the-row-height-manually)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {boolean|number[]}
     * @default undefined
     * @category ManualRowResize
     * @configScope grid
     *
     * @example
     * ```js
     * // enable the `ManualRowResize` plugin
     * manualRowResize: true,
     *
     * // enable the `ManualRowResize` plugin
     * // set the initial height of row 0 to 40 pixels
     * // set the initial height of row 1 to 50 pixels
     * // set the initial height of row 2 to 60 pixels
     * manualRowResize: [40, 50, 60],
     * ```
     */
    manualRowResize: undefined,

    /**
     * The `maxCols` option sets a maximum number of columns.
     *
     * The `maxCols` option is used:
     * - At initialization: if the `maxCols` value is lower than the initial number of columns,
     * Handsontable trims columns from the right.
     * - At runtime: for example, when inserting columns.
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {number}
     * @default Infinity
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // set the maximum number of columns to 300
     * maxCols: 300,
     * ```
     */
    maxCols: Infinity,

    /**
     * The `maxLength` option sets the maximum number of characters that a cell can hold.
     *
     * The limit counts the characters a reader sees, in the same way as the length limit of a sheet name
     * in the [`SheetsBar`](@/api/sheetsBar.md) plugin. A flag, an emoji with a skin tone, and a letter
     * with a combining accent each count as one character.
     *
     * Handsontable enforces the limit in two places:
     * - In the cell editor. The [`text`](@/guides/cell-types/text-cell-type/text-cell-type.md) editor, and any custom
     * editor that extends it, stops the user from typing or pasting more characters than the limit allows.
     * The `autocomplete`, `dropdown`, and `handsontable` editors cap what the user types in the same way, but
     * the user can still pick an option that is longer than the limit, and the validator then marks it
     * as invalid. The built-in editors of the other cell types, such as `numeric`, `date`, and `password`,
     * don't limit input.
     * - In the [cell validator](@/guides/cell-functions/cell-validator/cell-validator.md), which marks a
     * value that is too long as invalid. Use [`allowInvalid`](#allowinvalid) to decide whether the grid keeps
     * such a value. The validator checks the values that you type, paste into the grid, or write with
     * [`setDataAtCell()`](@/api/core.md#setdataatcell), and the values that
     * [`validateCells()`](@/api/core.md#validatecells) checks. It doesn't check the values that you load with
     * [`loadData()`](@/api/core.md#loaddata), [`updateData()`](@/api/core.md#updatedata), or
     * [`setSourceDataAtCell()`](@/api/core.md#setsourcedataatcell), or that a data provider fetches. Such a value
     * stays unmarked until you call `validateCells()`.
     *
     * If a cell also has a [`validator`](#validator), a value must pass both checks. The length check
     * runs first. Setting `validator` to `false` turns off the validator, but not the length check.
     *
     * Keep these points in mind:
     * - Handsontable checks string values only. It doesn't check a value that is stored as a number, such as
     * the digits typed into a `numeric` cell, or as any other non-string type.
     * - The validator checks every string value in a cell that has a limit, whatever the cell type is. If you
     * set `maxLength` at the grid level, it also applies to the text of `date`, `time`, `dropdown`, and
     * `autocomplete` cells, so a date such as `'2026-10-02'` is invalid with `maxLength: 8`. Set the option on
     * the columns that hold free text instead.
     * - A cell that has a limit validates every write, as any cell with a validator does. Validation is
     * asynchronous, so [`setDataAtCell()`](@/api/core.md#setdataatcell) applies a value after the validation
     * finishes, and [`getDataAtCell()`](@/api/core.md#getdataatcell) returns the previous value until then. Use the
     * [`afterChange`](@/api/hooks.md#afterchange) hook to react to the new value.
     * - The editor and the validator both count the value after [`trimWhitespace`](#trimwhitespace) is
     * applied, so the leading and trailing spaces of a pasted text don't count.
     * - With the [`Formulas`](@/api/formulas.md) plugin, the editor counts the formula that the user types,
     * but the validator counts the calculated result. With `maxLength: 5`, the editor cuts `=SUM(A1:A10)`
     * to `=SUM(`, although the result `55` fits.
     * - If your app already uses `maxLength` as a custom cell meta key, for example to feed your own validator
     * or editor, the built-in check and the editor limit now apply to those cells too.
     *
     * By default, the number of characters is not limited.
     *
     * Read more:
     * - [Text cell type](@/guides/cell-types/text-cell-type/text-cell-type.md)
     * - [Cell validator](@/guides/cell-functions/cell-validator/cell-validator.md)
     * - [`allowInvalid`](#allowinvalid)
     * - [`validator`](#validator)
     *
     * @memberof Options#
     * @since 19.0.0
     * @type {number}
     * @default Infinity
     * @category Core
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * // limit the free-text columns, and leave the others unlimited
     * columns: [
     *   { data: 'code', maxLength: 10 },
     *   { data: 'comment', maxLength: 140, allowInvalid: false },
     *   { data: 'quantity', type: 'numeric' },
     * ],
     *
     * // let a single cell hold more than its column allows
     * cell: [
     *   { row: 0, col: 0, maxLength: 20 },
     * ],
     * ```
     */
    maxLength: Infinity,

    /**
     * The `maxRows` option sets a maximum number of rows.
     *
     * The `maxRows` option is used:
     * - At initialization: if the `maxRows` value is lower than the initial number of rows,
     * Handsontable trims rows from the bottom.
     * - At runtime: for example, when inserting rows.
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {number}
     * @default Infinity
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // set the maximum number of rows to 300
     * maxRows: 300,
     * ```
     */
    maxRows: Infinity,

    /**
     * The `maxSelections` option sets a maximum number of selections for the [`multiSelect`](@/guides/cell-types/multiselect-cell-type/multiselect-cell-type.md)-typed cells.
     *
     * Once the editor holds that many items, the other items stay in the list, but they look dimmed and can't
     * be selected, and a screen reader reads them as unavailable.
     *
     * @since 17.0.0
     * @memberof Options#
     * @type {number}
     * @default undefined
     * @category Core
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * columns: [{
     *   // set the `type` of each cell in this column to `multiSelect`
     *   type: 'multiselect',
     *   // set the maximum number of selections to 3
     *   maxSelections: 3,
     * }],
     * ```
     */
    maxSelections: undefined,

    /**
     * @description
     * The `mergeCells` option configures the [`MergeCells`](@/api/mergeCells.md) plugin.
     *
     * You can set the `mergeCells` option to one of the following:
     *
     * | Setting               | Description                                                                                         |
     * | --------------------- | --------------------------------------------------------------------------------------------------- |
     * | `true`                | Enable the [`MergeCells`](@/api/mergeCells.md) plugin                                               |
     * | `false`               | Disable the [`MergeCells`](@/api/mergeCells.md) plugin                                              |
     * | An array of objects   | - Enable the [`MergeCells`](@/api/mergeCells.md) plugin<br>- Merge specific cells at initialization |
     * | { virtualized: true } | Enable the [`MergeCells`](@/api/mergeCells.md) plugin with enabled virtualization mode              |
     *
     *
     * To merge specific cells at Handsontable's initialization,
     * set the `mergeCells` option to an array of objects, with the following properties:
     *
     * | Property  | Description                                                |
     * | --------- | ---------------------------------------------------------- |
     * | `row`     | The visual row index of the merged section's beginning     |
     * | `col`     | The visual column index of the merged section's beginning  |
     * | `rowspan` | The width (as a number of rows) of the merged section      |
     * | `colspan` | The height (as a number of columns ) of the merged section |
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * A merged range clears the cells it covers. Re-applying the same value through
     * [`updateSettings()`](@/api/core.md#updatesettings) clears only the cells that still hold a
     * value, so a range that is already empty fires no `beforeChange` or `afterChange` event. Values
     * that come back into a covered range — through new `data`, a sort, a filter, or a row move — are
     * cleared on the next re-apply, as before. This assumes the clearing write reaches the data:
     * cancel it (a `beforeChange` returning `false`, or a validator rejecting `null`) and every
     * re-apply tries again.
     *
     * While a filter hides rows, a re-applied range that fits the rows on screen is applied to those
     * rows. A range that reaches past them can't be applied, so if it was applied before and its
     * merged cell still covers the rows it was merged on, that merged cell is kept, with its values,
     * until the filter is cleared.
     *
     * Read more:
     * - [Merge cells](@/guides/cell-features/merge-cells/merge-cells.md)
     *
     * @memberof Options#
     * @type {boolean|object[]}
     * @default false
     * @category MergeCells
     * @configScope grid
     *
     * @example
     * ```js
     * // enable the `MergeCells` plugin
     * mergeCells: true,
     *
     * // enable the `MergeCells` plugin
     * // and merge specific cells at initialization
     * mergeCells: [
     *   // merge cells from cell (1,1) to cell (3,3)
     *   {row: 1, col: 1, rowspan: 3, colspan: 3},
     *   // merge cells from cell (3,4) to cell (2,2)
     *   {row: 3, col: 4, rowspan: 2, colspan: 2},
     *   // merge cells from cell (5,6) to cell (3,3)
     *   {row: 5, col: 6, rowspan: 3, colspan: 3}
     * ],
     *
     * // enable the `MergeCells` plugin with enabled virtualization mode
     * // and merge specific cells at initialization
     * mergeCells: {
     *   virtualized: true,
     *   cells: [
     *     // merge cells from cell (1,1) to cell (3,3)
     *     {row: 1, col: 1, rowspan: 3, colspan: 3},
     *     // merge cells from cell (3,4) to cell (2,2)
     *     {row: 3, col: 4, rowspan: 2, colspan: 2},
     *     // merge cells from cell (5,6) to cell (3,3)
     *     {row: 5, col: 6, rowspan: 3, colspan: 3}
     *   ],
     * },
     * ```
     */
    mergeCells: false,

    /**
     * The `minCols` option sets a minimum number of columns.
     *
     * The `minCols` option is used:
     * - At initialization: if the `minCols` value is higher than the initial number of columns,
     * Handsontable adds empty columns to the right.
     * - At runtime: for example, when removing columns.
     *
     * While [`fixedColumnsEnd`](#fixedColumnsEnd) is above `0`, Handsontable doesn't add empty columns for `minCols`,
     * because a column added after the last end column would take over the frozen position at the grid's end.
     *
     * When you lower the `minCols` value with [`updateSettings()`](@/api/core.md#updatesettings),
     * Handsontable removes the empty columns it added that the new value no longer requires.
     * It never removes a column that holds data, a column that came with your [`data`](#data), or a column you added
     * yourself. Nothing is removed while [`maxCols`](#maxCols) hides part of the grid.
     * The removal fires the [`beforeRemoveCol`](@/api/hooks.md#beforeremovecol) and
     * [`afterRemoveCol`](@/api/hooks.md#afterremovecol) hooks with the `auto` source,
     * and returning `false` from `beforeRemoveCol` keeps the columns.
     *
     * The `minCols` option works only when your [`data`](#data) is an [array of arrays](@/guides/getting-started/binding-to-data/binding-to-data.md#array-of-arrays).
     * When your [`data`](#data) is an [array of objects](@/guides/getting-started/binding-to-data/binding-to-data.md#array-of-objects),
     * you can only have as many columns as defined in:
     * - The first data row
     * - The [`dataSchema`](#dataSchema) option
     * - The [`columns`](#columns) option
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {number}
     * @default 0
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // set the minimum number of columns to 10
     * minCols: 10,
     * ```
     */
    minCols: 0,

    /**
     * The `minRowHeights` option sets the minimum height of rows, in pixels.
     *
     * A row is never shorter than this value, but it grows to fit taller content. A value smaller than
     * the default row height has no effect, because a row is never shorter than the default. To set a row
     * to an exact height and clip content that does not fit, use [`rowHeights`](#rowHeights) instead.
     * You can set both options: `rowHeights` sets the rows it gives a height, and `minRowHeights` applies to the others.
     *
     * Take the accepted forms (a number, a string, an array, or a function) from the
     * [`rowHeights`](#rowHeights) option description. Like `rowHeights`, the array and the function
     * address a row by its physical index, so a minimum height stays with its row.
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @since 16.2.0
     * @memberof Options#
     * @type {number|number[]|string|string[]|Array<undefined>|Function}
     * @default undefined
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // set every row's minimum height to 100px
     * minRowHeights: 100,
     *
     * // set every row's minimum height to 100px
     * minRowHeights: '100px',
     *
     * // set the first (by physical index) row's minimum height to 100
     * // set the second (by physical index) row's minimum height to 120
     * // set any other row's minimum height to the default height value
     * minRowHeights: [100, 120],
     *
     * // set each row's minimum height individually, using a function
     * minRowHeights(physicalRowIndex) {
     *   return physicalRowIndex * 10;
     * },
     * ```
     */
    minRowHeights: undefined,

    /**
     * The `minRows` option sets a minimum number of rows.
     *
     * The `minRows` option is used:
     * - At initialization: if the `minRows` value is higher than the initial number of rows,
     * Handsontable adds empty rows at the bottom.
     * - At runtime: for example, when removing rows.
     *
     * When you lower the `minRows` value with [`updateSettings()`](@/api/core.md#updatesettings),
     * Handsontable removes the empty rows it added that the new value no longer requires.
     * It never removes a row that holds data, a row that came with your [`data`](#data), or a row you added
     * yourself. Nothing is removed while [`maxRows`](#maxRows) hides part of the grid.
     * The removal fires the [`beforeRemoveRow`](@/api/hooks.md#beforeremoverow) and
     * [`afterRemoveRow`](@/api/hooks.md#afterremoverow) hooks with the `auto` source,
     * and returning `false` from `beforeRemoveRow` keeps the rows.
     * The value counts only the rows on screen, so while [`filters`](#filters) or [`trimRows`](#trimRows)
     * hides rows, lowering it can leave some of the added empty rows in place.
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {number}
     * @default 0
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // set the minimum number of rows to 10
     * minRows: 10,
     * ```
     */
    minRows: 0,

    /**
     * The `minSpareCols` option sets a minimum number of empty columns
     * at the grid's right-hand end.
     *
     * If there already are other empty columns at the grid's right-hand end,
     * they are counted into the `minSpareCols` value.
     *
     * When you lower the `minSpareCols` value with [`updateSettings()`](@/api/core.md#updatesettings),
     * Handsontable removes the empty columns it added that the new value no longer requires.
     * It never removes a column that holds data, a column that came with your [`data`](#data), or a column you added
     * yourself. Nothing is removed while [`maxCols`](#maxCols) hides part of the grid.
     * The removal fires the [`beforeRemoveCol`](@/api/hooks.md#beforeremovecol) and
     * [`afterRemoveCol`](@/api/hooks.md#afterremovecol) hooks with the `auto` source,
     * and returning `false` from `beforeRemoveCol` keeps the columns.
     *
     * The total number of columns can't exceed the [`maxCols`](#maxCols) value.
     *
     * While [`fixedColumnsEnd`](#fixedColumnsEnd) is above `0`, Handsontable doesn't add spare columns,
     * because a spare column would take over the frozen position at the grid's end.
     *
     * The `minSpareCols` option works only when your [`data`](#data) is an [array of arrays](@/guides/getting-started/binding-to-data/binding-to-data.md#array-of-arrays).
     * When your [`data`](#data) is an [array of objects](@/guides/getting-started/binding-to-data/binding-to-data.md#array-of-objects),
     * you can only have as many columns as defined in:
     * - The first data row
     * - The [`dataSchema`](#dataSchema) option
     * - The [`columns`](#columns) option
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {number}
     * @default 0
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // at Handsontable's initialization, add at least 3 empty columns on the right
     * minSpareCols: 3,
     * ```
     */
    minSpareCols: 0,

    /**
     * The `minSpareRows` option sets a minimum number of empty rows
     * at the bottom of the grid.
     *
     * If there already are other empty rows at the bottom,
     * they are counted into the `minSpareRows` value.
     *
     * When you lower the `minSpareRows` value with [`updateSettings()`](@/api/core.md#updatesettings),
     * Handsontable removes the empty rows it added that the new value no longer requires.
     * It never removes a row that holds data, a row that came with your [`data`](#data), or a row you added
     * yourself. Nothing is removed while [`maxRows`](#maxRows) hides part of the grid.
     * The removal fires the [`beforeRemoveRow`](@/api/hooks.md#beforeremoverow) and
     * [`afterRemoveRow`](@/api/hooks.md#afterremoverow) hooks with the `auto` source,
     * and returning `false` from `beforeRemoveRow` keeps the rows.
     * The value counts only the rows on screen, so while [`filters`](#filters) or [`trimRows`](#trimRows)
     * hides rows, lowering it can leave some of the added empty rows in place.
     *
     * The total number of rows can't exceed the [`maxRows`](#maxRows) value.
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {number}
     * @default 0
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // at Handsontable's initialization, add at least 3 empty rows at the bottom
     * minSpareRows: 3,
     * ```
     */
    minSpareRows: 0,

    /**
     * @description
     * The `multiColumnSorting` option configures the [`MultiColumnSorting`](@/api/multiColumnSorting.md) plugin.
     *
     * You can set the `multiColumnSorting` option to one of the following:
     *
     * | Setting    | Description                                                                                                                                                |
     * | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
     * | `true`     | Enable the [`MultiColumnSorting`](@/api/multiColumnSorting.md) plugin with the default configuration                                                       |
     * | `false`    | Disable the [`MultiColumnSorting`](@/api/multiColumnSorting.md) plugin                                                                                     |
     * | An object  | - Enable the [`MultiColumnSorting`](@/api/multiColumnSorting.md) plugin<br>- Modify the [`MultiColumnSorting`](@/api/multiColumnSorting.md) plugin options |
     *
     * If you set the `multiColumnSorting` option to an object,
     * you can set the following [`MultiColumnSorting`](@/api/multiColumnSorting.md) plugin options:
     *
     * | Option                   | Possible settings                                                                                                                                |
     * | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
     * | `indicator`              | `true`: Display the arrow icon in the column header, to indicate a sortable column<br>`false`: Don't display the arrow icon in the column header |
     * | `headerAction`           | `true`: Enable clicking on the column header to sort the column<br>`false`: Disable clicking on the column header to sort the column             |
     * | `sortEmptyCells`         | `true`: Sort empty cells as well<br>`false`: Place empty cells at the end                                                                        |
     * | `sortFixedRows`          | `true`: Sort the whole dataset, including the rows pinned by [`fixedRowsTop`](#fixedrowstop) and [`fixedRowsBottom`](#fixedrowsbottom)<br>`false`: Keep the pinned rows in place<br>Not available per column |
     * | `compareFunctionFactory` | A [custom compare function](@/guides/rows/rows-sorting/rows-sorting.md#add-a-custom-comparator)                                                               |
     *
     * If you set the `multiColumnSorting` option to an object,
     * you can also sort individual columns at Handsontable's initialization.
     * In the `multiColumnSorting` object, add an object named `initialConfig`,
     * with the following properties:
     *
     * | Option      | Possible settings   | Description                                                      |
     * | ----------- | ------------------- | ---------------------------------------------------------------- |
     * | `column`    | A number            | The index of the column that you want to sort at initialization  |
     * | `sortOrder` | `'asc'` \| `'desc'` | The sorting order:<br>`'asc'`: ascending<br>`'desc'`: descending |
     *
     * Read more:
     * - [Rows sorting](@/guides/rows/rows-sorting/rows-sorting.md)
     * - [`columnSorting`](#columnSorting)
     *
     * @memberof Options#
     * @type {boolean|object}
     * @default undefined
     * @category MultiColumnSorting
     * @configScope grid columns
     *
     * @example
     * ```js
     * // enable the `MultiColumnSorting` plugin
     * multiColumnSorting: true
     *
     * // enable the `MultiColumnSorting` plugin with custom configuration
     * multiColumnSorting: {
     *   // sort empty cells as well
     *   sortEmptyCells: true,
     *   // display the arrow icon in the column header
     *   indicator: true,
     *   // disable clicking on the column header to sort the column
     *   headerAction: false,
     *   // sort the pinned rows along with the rest of the dataset
     *   sortFixedRows: true,
     *   // add a custom compare function
     *   compareFunctionFactory(sortOrder, columnMeta) {
     *     return function(value, nextValue) {
     *       // some value comparisons which will return -1, 0 or 1...
     *     }
     *   }
     * }
     *
     * // enable the `MultiColumnSorting` plugin with a multi-column initial sort order:
     * // sort column 1 ascending first, then column 2 descending
     * multiColumnSorting: {
     *   initialConfig: [
     *     { column: 1, sortOrder: 'asc' },
     *     { column: 2, sortOrder: 'desc' }
     *   ]
     * }
     * ```
     */
    multiColumnSorting: undefined,

    /**
     * When set to `true`, the `navigableHeaders` option lets you navigate [row headers](@/guides/rows/row-header/row-header.md) and [column headers](@/guides/columns/column-header/column-header.md), using the arrow keys or the <kbd>**Tab**</kbd> key (if the [`tabNavigation`](#tabNavigation) option is set to `true`).
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @since 14.0.0
     * @memberof Options#
     * @type {boolean}
     * @default false
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // you can navigate row and column headers with the keyboard
     * navigableHeaders: true,
     *
     * // default behavior: you can't navigate row and column headers with the keyboard
     * navigableHeaders: false,
     * ```
     */
    navigableHeaders: false,

    /**
     * The `tabNavigation` option decides what the <kbd>Tab</kbd> and <kbd>Shift</kbd>+<kbd>Tab</kbd>
     * keys do while the grid has the focus.
     *
     * | Setting          | Description                                                                                                                                                     |
     * | ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
     * | `true` (default) | The grid captures <kbd>Tab</kbd> and <kbd>Shift</kbd>+<kbd>Tab</kbd> and moves the selection between cells, so the grid is a set of tab stops (the spreadsheet mode). |
     * | `false`          | The grid returns both keys to the browser, so <kbd>Tab</kbd> leaves the grid and the grid is one tab stop in the page's tab sequence (the data grid mode).          |
     *
     * Pair `tabNavigation: false` with [`navigableHeaders: true`](#navigableHeaders) for the data grid mode
     * described in the [Accessibility](@/guides/accessibility/accessibility/accessibility.md#keyboard-navigation) guide.
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @since 14.0.0
     * @memberof Options#
     * @type {boolean}
     * @default true
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // Tab leaves the grid: one tab stop, the arrow keys move between cells
     * tabNavigation: false,
     *
     * // default behavior: Tab and Shift+Tab move between cells
     * tabNavigation: true,
     * ```
     */
    tabNavigation: true,

    /**
     * @description
     * The `nestedHeaders` option configures the [`NestedHeaders`](@/api/nestedHeaders.md) plugin.
     *
     * You can set the `nestedHeaders` option to one of the following:
     *
     * | Setting           | Description                                                                                                                           |
     * | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
     * | `false` (default) | Disable the [`NestedHeaders`](@/api/nestedHeaders.md) plugin                                                                          |
     * | `true`            | - Enable the [`NestedHeaders`](@/api/nestedHeaders.md) plugin<br>- Don't configure any nested headers                                 |
     * | Array of arrays   | - Enable the [`NestedHeaders`](@/api/nestedHeaders.md) plugin<br>- Configure headers that are nested on Handsontable's initialization |
     *
     * If you set the `nestedHeaders` option to an array of arrays, each array configures one row of
     * nested headers (top row first). Within a row, headers are listed left to right.
     *
     * Each array element configures one header, and can be one of the following:
     *
     * | Array element | Description                                               |
     * | ------------- | --------------------------------------------------------- |
     * | A string      | The header's label                                        |
     * | An object     | A header configuration object (see the properties below) |
     *
     * A header configuration object accepts the following properties:
     *
     * | Property          | Type      | Description                                                                                                                                                                                                                                                                                          |
     * | ----------------- | --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
     * | `label`           | `string`  | The header's label.                                                                                                                                                                                                                                                                                  |
     * | `colspan`         | `number`  | The number of data columns the header spans (an integer greater than `1`). Groups the columns it covers.                                                                                                                                                                                             |
     * | `rowspan`         | `number`  | The number of header rows the header spans (an integer greater than `1`).                                                                                                                                                                                                                            |
     * | `headerClassName` | `string`  | One or more space-separated CSS class names added to the header element (for example, `'htRight'`).                                                                                                                                                                                                  |
     * | `visibleWhen`     | `string`  | For a header inside a collapsible group, sets in which collapse state the header (and its columns) stays visible: `'collapsed'` (visible only while the group is collapsed), `'expanded'` (visible only while the group is expanded), or `'always'` (visible in both states). When omitted, a header in such a group defaults to `'expanded'` - it is hidden when the group collapses. At least one column of a group always stays visible. |
     * | `columnDropMode`  | `string`  | Controls what a group does when a column move (with the [`ManualColumnMove`](#manualcolumnmove) plugin) drops a foreign column (one belonging to another group) into its span. With `'adopt'` (default), the group adopts that column as a child and stays one banner. With `'split'`, the group keeps its identity and renders as several same-label banners around the foreign column (it splits). A group always reclaims its own columns when they move back into its span, regardless of this setting. Meaningful only on a header that spans columns. |
     *
     * ::: tip
     * A header group is made collapsible through the [`collapsibleColumns`](#collapsibleColumns) option, not through
     * `nestedHeaders`. Once a group is collapsible, mark the column(s) you want to keep visible when it collapses
     * with `visibleWhen: 'always'` (or `'collapsed'`); the remaining columns are hidden on collapse by default.
     * :::
     *
     * ::: tip
     * When `nestedHeaders` is configured, the `label` defined in the [`columns`](#columns) option for the same
     * column is replaced by the `label` from `nestedHeaders`. The `nestedHeaders` label takes precedence.
     * :::
     *
     * ::: warning
     * A `label` is written to the DOM as HTML, so a label built from user input or an external system can
     * inject markup. Handsontable does not sanitize it by default. Set the [`sanitizer`](#sanitizer) option,
     * which receives nested header labels under the `'header'` source. The `sanitizer` option is grid-level,
     * so it cannot be narrowed to one header or one column.
     * :::
     *
     * Read more:
     * - [Plugins: `NestedHeaders`](@/api/nestedHeaders.md)
     * - [Security: Content sanitizing](@/guides/security/security/security.md#content-sanitizing)
     * - [Column groups: Nested headers](@/guides/columns/column-groups/column-groups.md#nested-headers)
     * - [Column groups: Choose which columns stay visible when collapsed](@/guides/columns/column-groups/column-groups.md#choose-which-columns-stay-visible-when-collapsed)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {boolean|Array[]}
     * @default undefined
     * @category NestedHeaders
     * @configScope grid
     *
     * @example
     * ```js
     * // group headers with `label` and `colspan`
     * nestedHeaders: [
     *   ['A', {label: 'B', colspan: 8}, 'C'],
     *   ['D', {label: 'E', colspan: 4}, {label: 'F', colspan: 4}, 'G'],
     *   ['H', 'I', 'J', 'K', 'L', 'M', 'N', 'R', 'S', 'T']
     * ],
     *
     * // choose which columns stay visible when a collapsible group is collapsed:
     * // unmarked headers (Jan, Feb, Mar) are hidden on collapse; `Total` appears only when collapsed
     * nestedHeaders: [
     *   ['Region', {label: 'Q1 2025', colspan: 4}],
     *   ['Region', 'Jan', 'Feb', 'Mar', {label: 'Total', visibleWhen: 'collapsed'}]
     * ],
     * collapsibleColumns: true,
     * ```
     */
    nestedHeaders: undefined,

    /**
     * @description
     * The `nestedRows` option configures the [`NestedRows`](@/api/nestedRows.md) plugin.
     *
     * You can set the `nestedRows` option to one of the following:
     *
     * | Setting           | Description                                            |
     * | ----------------- | ------------------------------------------------------ |
     * | `false` (default) | Disable the [`NestedRows`](@/api/nestedRows.md) plugin |
     * | `true`            | Enable the [`NestedRows`](@/api/nestedRows.md) plugin  |
     *
     * Read more:
     * - [Plugins: `NestedRows`](@/guides/rows/row-parent-child/row-parent-child.md)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @example
     * ```js
     * // enable the `NestedRows` plugin
     * nestedRows: true,
     * ```
     *
     * @memberof Options#
     * @type {boolean}
     * @default false
     * @category NestedRows
     * @configScope grid
     */
    nestedRows: undefined,

    /**
     * The `noWordWrapClassName` option lets you add a CSS class name
     * to each cell that has the [`wordWrap`](#wordWrap) option set to `false`.
     *
     * Handsontable always adds the built-in `htNoWrap` class, which keeps the content on one line,
     * and then adds your class too. You can use your class for styling without a `white-space` rule.
     * To set a different `white-space` value, use a selector stronger than `.handsontable .htNoWrap`,
     * for example `.handsontable td.yourClass`.
     *
     * If you set `noWordWrapClassName` to an empty string, Handsontable adds no class at all.
     *
     * Read more:
     * - [`wordWrap`](#wordWrap)
     * - [`currentRowClassName`](#currentRowClassName)
     * - [`currentColClassName`](#currentColClassName)
     * - [`currentHeaderClassName`](#currentHeaderClassName)
     * - [`invalidCellClassName`](#invalidCellClassName)
     * - [`readOnlyCellClassName`](#readOnlyCellClassName)
     * - [`commentedCellClassName`](#commentedCellClassName)
     * - [`noWordWrapClassName`](#noWordWrapClassName)
     * - [`TableClassName`](#TableClassName)
     * - [`className`](#className)
     *
     * @memberof Options#
     * @type {string}
     * @default 'htNoWrap'
     * @category Core
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * // add an `is-noWrapCell` CSS class name
     * // to each cell that doesn't wrap content
     * noWordWrapClassName: 'is-noWrapCell',
     * ```
     */
    noWordWrapClassName: 'htNoWrap',

    /**
     * Configures the number format for [`numeric`](@/guides/cell-types/numeric-cell-type/numeric-cell-type.md)
     * cells, including currency, units, precision, and other display options.
     *
     * Since v17.0.0, this option accepts all properties of the
     * [`Intl.NumberFormatOptions`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/NumberFormat/NumberFormat)
     * object. The locale is controlled separately via the [`locale`](@/api/options.md#locale) option.
     *
     * **Style options:**
     *
     * | Property          | Possible values                                           | Description                                                    |
     * | ----------------- | --------------------------------------------------------- | -------------------------------------------------------------- |
     * | `style`           | `'decimal'` (default), `'currency'`, `'percent'`, `'unit'`| The formatting style to use                                    |
     * | `currency`        | ISO 4217 currency codes (e.g., `'USD'`, `'EUR'`, `'PLN'`) | Required when `style` is `'currency'`                          |
     * | `currencyDisplay` | `'symbol'` (default), `'narrowSymbol'`, `'code'`, `'name'`| How to display the currency                                    |
     * | `currencySign`    | `'standard'` (default), `'accounting'`                    | Use parentheses for negative values in accounting format       |
     * | `unit`            | Unit identifiers (e.g., `'kilometer'`, `'liter'`)         | Required when `style` is `'unit'`                              |
     * | `unitDisplay`     | `'short'` (default), `'narrow'`, `'long'`                 | How to display the unit                                        |
     *
     * **Notation options:**
     *
     * | Property          | Possible values                                               | Description                                              |
     * | ----------------- | ------------------------------------------------------------- | -------------------------------------------------------- |
     * | `notation`        | `'standard'` (default), `'scientific'`, `'engineering'`, `'compact'` | The formatting notation                           |
     * | `compactDisplay`  | `'short'` (default), `'long'`                                 | Display style for compact notation (e.g., `1.5M` vs `1.5 million`) |
     *
     * **Sign and grouping options:**
     *
     * | Property          | Possible values                                                     | Description                                        |
     * | ----------------- | ------------------------------------------------------------------- | -------------------------------------------------- |
     * | `signDisplay`     | `'auto'` (default), `'never'`, `'always'`, `'exceptZero'`, `'negative'` | When to display the sign                       |
     * | `useGrouping`     | `true`, `false` (default), `'always'`, `'auto'`, `'min2'`           | Whether to use grouping separators (e.g., `1,000`) |
     *
     * **Digit options:**
     *
     * | Property                  | Possible values | Description                                                   |
     * | ------------------------- | --------------- | ------------------------------------------------------------- |
     * | `minimumIntegerDigits`    | `1` to `21`     | Minimum number of integer digits (pads with zeros)            |
     * | `minimumFractionDigits`   | `0` to `100`    | Minimum number of fraction digits                             |
     * | `maximumFractionDigits`   | `0` to `100`    | Maximum number of fraction digits                             |
     * | `minimumSignificantDigits`| `1` to `21`     | Minimum number of significant digits                          |
     * | `maximumSignificantDigits`| `1` to `21`     | Maximum number of significant digits                          |
     *
     * **Rounding options:**
     *
     * | Property              | Possible values                                                                                     | Description                          |
     * | --------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------ |
     * | `roundingMode`        | `'halfExpand'` (default), `'ceil'`, `'floor'`, `'expand'`, `'trunc'`, `'halfCeil'`, `'halfFloor'`, `'halfTrunc'`, `'halfEven'` | Rounding algorithm |
     * | `roundingPriority`    | `'auto'` (default), `'morePrecision'`, `'lessPrecision'`                                            | Priority between fraction and significant digits |
     * | `roundingIncrement`   | `1`, `2`, `5`, `10`, `20`, `25`, `50`, `100`, `200`, `250`, `500`, `1000`, `2000`, `2500`, `5000`    | Increment for rounding (e.g., nickel rounding) |
     * | `trailingZeroDisplay` | `'auto'` (default), `'stripIfInteger'`                                                              | Whether to strip trailing zeros for integers |
     *
     * **Locale options:**
     *
     * | Property          | Possible values                                           | Description                                        |
     * | ----------------- | --------------------------------------------------------- | -------------------------------------------------- |
     * | `localeMatcher`   | `'best fit'` (default), `'lookup'`                        | Locale matching algorithm                          |
     * | `numberingSystem` | `'latn'`, `'arab'`, `'hans'`, `'deva'`, `'thai'`, etc.    | Numbering system to use                            |
     *
     * For complete reference, see [MDN: Intl.NumberFormat](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/NumberFormat/NumberFormat#options).
     *
     * This option affects only the displayed output in the cell renderer.
     * It has no effect on the numeric cell editor. In the source data, numeric values
     * are stored as JavaScript numbers, so a value beyond the safe-integer limit
     * (`9007199254740991`) loses precision before the formatter ever sees it. To store and display
     * such a value exactly, set [`preserveNumericLiteral`](@/api/options.md#preservenumericliteral)
     * to `true` and provide the value as a string.
     *
     * Read more:
     * - [`locale`](@/api/options.md#locale)
     * - [`preserveNumericLiteral`](@/api/options.md#preservenumericliteral)
     * - [Numeric cell type](@/guides/cell-types/numeric-cell-type/numeric-cell-type.md)
     * - [Cell renderer](@/guides/cell-functions/cell-renderer/cell-renderer.md)
     * - [Third-party licenses](@/guides/technical-specification/third-party-licenses/third-party-licenses.md)
     *
     * @memberof Options#
     * @since 0.35.0
     * @type {object}
     * @default undefined
     * @category Core
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * columns: [
     *   {
     *     type: 'numeric',
     *     locale: 'en-US',
     *     numericFormat: {
     *       style: 'currency',
     *       currency: 'USD',
     *     }
     *   }
     * ],
     * ```
     */
    numericFormat: undefined,

    /**
     * Controls whether a [`numeric`](@/guides/cell-types/numeric-cell-type/numeric-cell-type.md)
     * cell keeps the exact text you typed when converting it to a JavaScript number would lose
     * information.
     *
     * By default (`false`), a numeric cell always stores the parsed JavaScript number, so a value
     * like `9.0` is stored as `9` and the editor shows `9` the next time you open it. Numbers whose
     * magnitude exceeds the safe-integer limit (`9007199254740991`) also lose precision.
     *
     * When set to `true`, and only when parsing would be lossy, the cell keeps the original literal
     * string instead of the number. This preserves trailing decimal zeros (`9.0`, `9.50`) and the
     * full precision of large numbers in the cell editor, matching spreadsheet software. Values
     * that convert without loss (for example `9`, `9.5`, `1000`) are still stored as numbers, so
     * sorting, filtering, and formula calculations are unaffected. A preserved literal also keeps
     * behaving like a number in those features: column sorting and filter conditions compare it
     * numerically, and the [`Formulas`](@/api/formulas.md) engine parses the literal as a number,
     * so functions such as `SUM` still include the cell. The cell renderer still formats
     * the value according to [`numericFormat`](@/api/options.md#numericformat), and it keeps every
     * digit of the literal: `Intl.NumberFormat` reads a string operand as an exact decimal instead
     * of converting it to a JavaScript number. That makes `preserveNumericLiteral` the supported
     * way to display a value beyond the safe-integer limit: the literal `'9007199254740993'`
     * renders with every digit intact, while the same value held as a number renders as
     * `9007199254740992`. Grouping and decimals still follow
     * [`numericFormat`](@/api/options.md#numericformat). One exception: the filter menu's
     * "Filter by value" checkbox
     * list compares values strictly, so a preserved literal (`'9.0'`) and its plain number (`9`)
     * appear as two separate entries.
     *
     * The default is `false` so existing configurations keep their current behavior.
     *
     * @memberof Options#
     * @since 18.1.0
     * @type {boolean}
     * @default false
     * @category Core
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * columns: [
     *   {
     *     type: 'numeric',
     *     // keep `9.0` and very large numbers as typed in the editor
     *     preserveNumericLiteral: true,
     *   }
     * ],
     * ```
     */
    preserveNumericLiteral: false,

    /**
     * If the `observeDOMVisibility` option is set to `true`,
     * Handsontable rerenders every time it detects that the grid was made visible in the DOM.
     *
     * Handsontable uses a `MutationObserver` to watch for CSS changes (such as `display: none` being removed)
     * on the container element and its ancestors. When visibility is restored after being hidden,
     * Handsontable automatically triggers a rerender to ensure correct layout and dimensions.
     * Set this option to `false` if you want to control rendering manually (e.g. by calling `render()` yourself).
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {boolean}
     * @default true
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // don't rerender the grid on visibility changes
     * observeDOMVisibility: false,
     * ```
     */
    observeDOMVisibility: true,

    /**
     * The `outsideClickDeselects` option determines what happens to the current [selection](@/guides/cell-features/selection/selection.md)
     * when you click outside of the grid.
     *
     * You can set the `outsideClickDeselects` option to one of the following:
     *
     * | Setting          | Description                                                                                              |
     * | ---------------- | -------------------------------------------------------------------------------------------------------- |
     * | `true` (default) | On a mouse click outside of the grid, clear the current [selection](@/guides/cell-features/selection/selection.md) |
     * | `false`          | On a mouse click outside of the grid, keep the current [selection](@/guides/cell-features/selection/selection.md)  |
     * | A function       | A function that takes the click event target and returns a boolean                                       |
     *
     * A click on the [sheets bar](@/guides/accessories-and-menus/sheets-bar/sheets-bar.md) doesn't count as a click
     * outside of the grid: it keeps the current selection and saves a cell you are editing, whatever this option is set to.
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {boolean|Function}
     * @default true
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // on a mouse click outside of the grid, clear the current selection
     * outsideClickDeselects: true,
     *
     * // on a mouse click outside of the grid, keep the current selection
     * outsideClickDeselects: false,
     *
     * // take the click event target and return `false`
     * outsideClickDeselects(event) {
     *   return false;
     * }
     *
     * // take the click event target and return `true`
     * outsideClickDeselects(event) {
     *   return false;
     * }
     * ```
     */
    outsideClickDeselects: true,

    /**
     * @description
     * The `pagination` option configures the [`Pagination`](@/api/pagination.md) plugin.
     *
     * You can set the `pagination` option to one of the following:
     *
     * | Setting                          | Description                                                                                   |
     * | -------------------------------- | --------------------------------------------------------------------------------------------- |
     * | `false`                          | Disable the [`Pagination`](@/api/pagination.md) plugin                                            |
     * | `true`                           | Enable the [`Pagination`](@/api/pagination.md) plugin                                             |
     *
     * ##### pagination: Additional options
     *
     * If you set the `pagination` option to an object, you can set the following `Pagination` plugin options:
     *
     * | Option                   | Possible settings                                  | Description                                                                                                                                                      |
     * | ------------------------ | -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
     * | `pageSize`               | A number or `auto` (default: `10`)                 | Sets the number of rows displayed per page. If `'auto'` is set, the page size will be calculated to match all rows to the currently set table's viewport height  |
     * | `pageSizeList`           | An array (default: `['auto', 5, 10, 20, 50, 100]`) | Defines the selectable values for page size in the UI                                                                                                            |
     * | `initialPage`            | A number (default: `1`)                            | Specifies which page to display on initial load. The plugin applies the value when it first enables and when you change it. Passing the same number again does not reset the current page. |
     * | `showPageSize`           | Boolean (default: `true`)                          | Controls visibility of the "page size" section                                                                                                                   |
     * | `showCounter`            | Boolean (default: `true`)                          | Controls visibility of the "page counter" section (e.g., "1 - 10 of 50");                                                                                        |
     * | `showNavigation`         | Boolean (default: `true`)                          | Controls visibility of the "page navigation" section                                                                                                             |
     * | `uiContainer`            | An HTML element (default: `null`)                  | The container element where the pagination UI will be installed. If not provided, the pagination container will be injected below the root table element.        |
     *
     * Read more:
     * - [Rows pagination](@/guides/rows/rows-pagination/rows-pagination.md)
     * - [Plugins: `Pagination`](@/api/pagination.md)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * Pagination is available on the main grid only. In a grid nested in a cell, that is a cell of the
     * [`handsontable`](@/guides/cell-types/handsontable-cell-type/handsontable-cell-type.md) cell type, this
     * option has no effect.
     *
     * @since 16.1.0
     * @memberof Options#
     * @type {boolean}
     * @default undefined
     * @category Pagination
     * @configScope grid
     *
     * @example
     * ```js
     * // enable the `Pagination` plugin
     * pagination: true,
     * ```
     */
    pagination: undefined,

    /**
     * @description
     * The `pendingChanges` option configures the [`PendingChanges`](@/api/pendingChanges.md) plugin, which
     * holds the user's edits as pending changes. The grid shows them right away, but your data changes only
     * when you commit them, and you can discard them all at once.
     *
     * You can set the `pendingChanges` option to one of the following:
     *
     * | Setting           | Description                                                                      |
     * | ----------------- | -------------------------------------------------------------------------------- |
     * | `false` (default) | Disable the [`PendingChanges`](@/api/pendingChanges.md) plugin                   |
     * | `true`            | Enable the [`PendingChanges`](@/api/pendingChanges.md) plugin with the defaults  |
     * | An object         | Enable the [`PendingChanges`](@/api/pendingChanges.md) plugin and configure it   |
     *
     * If you set the `pendingChanges` option to an object, you can configure the following settings:
     *
     * | Setting                | Possible values                     | Description                                                                 |
     * | ---------------------- | ----------------------------------- | --------------------------------------------------------------------------- |
     * | `autoStart`            | `true` (default) or `false`         | `true`: every edit is pending until a commit. `false`: only edits made after `start()` |
     * | `removed`              | `'strike'` (default) or `'hide'`    | How a row or column removed while changes are pending looks: struck through, or hidden (see below) |
     * | `blockCommitOnInvalid` | `true` (default) or `false`         | Refuses a commit while a pending cell is invalid (see below)                |
     * | `showPrevious`         | `false` (default) or `true`         | Shows a changed cell's committed value, crossed out, before its new value, in text-like cells only (see below) |
     * | `reapplyViewOnCommit`  | `true` (default) or `false`         | Filters and sorts the rows again on commit, by the committed values (see below) |
     * | `showImpact`           | `false` (default) or `true`         | Shows what the pending changes do to formula cells and to columns that declare [`dependsOn`](#dependson) (see below) |
     *
     * `showPrevious` applies to cells drawn by the `text`, `numeric`, `date`, `time`, `intl-date`, `intl-time`
     * and `intl-datetime` renderers. Every other cell (a checkbox, a dropdown, a password, an `html` cell, a
     * custom renderer) gets the highlight and the description only, without the old value.
     *
     * `showImpact` marks every cell whose value follows from a pending change: a formula cell that depends,
     * directly or not, on a changed cell, and a cell of a column that lists a changed cell's column in its
     * [`dependsOn`](#dependson) option. A number in a text-like cell shows the difference next to its new value
     * (`↑ 40,122`, in the cell's own number format); any other value in a text-like cell shows its committed
     * value crossed out. `getChanges().affected` lists those cells. They are reported, never written: they
     * recalculate by themselves. A formula cell is tracked from the first change that reaches it after
     * `showImpact` is on.
     *
     * With `blockCommitOnInvalid: true`, `commit()` returns `false` and changes nothing while a pending cell
     * is invalid, and the session stays open: fix the cell, then commit again. `beforeCommitChanges` does not
     * fire for such a commit, and `getChanges()` reports which cells are invalid. With `false`, invalid values
     * are committed like any other. The option is read on each commit. A cell with a validator (every
     * `numeric` cell) reaches the pending changes a moment after the edit, when its validator answers. Until
     * then `commit()` and `discard()` return `false` whatever this option says, and `commitAsync()` waits for
     * the validator, then commits. Both `commit()` and `commitAsync()` save an open editor first.
     *
     * Rows and columns inserted or removed while changes are pending are pending too:
     * - An inserted row or column is added to your data right away, and marked as new. A discard removes it.
     *   `afterCreateRow` and `afterCreateCol` fire when it is inserted, not on commit, so save new rows from
     *   `afterCommitChanges`, not from `afterCreateRow`.
     * - A removed row or column stays in your data, read-only, until you commit: it is struck through
     *   (`removed: 'strike'`) or hidden (`removed: 'hide'`). A commit removes it, and only then do
     *   `afterRemoveRow` and `afterRemoveCol` fire, with the source `'pendingChanges.commit'`. A discard brings
     *   it back. `beforeRemoveRow` and `beforeRemoveCol` fire when the user removes it and again on commit.
     *   `restoreRows()` and `restoreColumns()`, and the "Restore row" and "Restore column" items of the context
     *   menu, take the mark off before the commit.
     * - `getChanges()` and the commit and discard hooks list them as `insertedRows`, `removedRows`,
     *   `insertedColumns` and `removedColumns`, by the physical index each has before the commit. The values
     *   entered into an inserted row or column are in `insertedCells`, not in `cells`, and an invalid one
     *   blocks a commit like any other pending cell. The cells of a removed row or column are not committed
     *   and not checked.
     * - A sort or a filter applied during a session leaves an inserted row where it is. A commit then filters
     *   and sorts the rows again (with `reapplyViewOnCommit: true`).
     * - A removed row that a filter hides when you commit, or whose removal a `beforeRemoveRow` listener
     *   refuses then, stays in your data, still marked for removal, and a warning is logged: clear the filter
     *   and commit again. The same goes for an inserted row a discard cannot remove: it stays, still new. The
     *   edits made to a row before it was removed are never saved, and they are dropped by that commit even
     *   when the row stays. A commit that could save nothing returns `false`.
     * - The plugin does not work with `nestedRows` or `dataProvider`: it stays disabled, with a warning, while
     *   either option is set.
     * - `updateData()` or `updateSettings({ data })` with another array drops the pending changes, with a
     *   warning. The same array passed again keeps them.
     * - An insert or a removal made with the change source `'pendingChanges.bypass'` changes your data right
     *   away.
     *
     * A write made with the change source `'pendingChanges.bypass'` (for example, a value your server pushes)
     * goes to your data even while changes are pending. When the user changed that cell, the grid keeps
     * showing the user's value, and the written value becomes the value the cell is changed from: a discard
     * goes back to it, and a commit replaces it with the user's value.
     *
     * Undo and redo work with pending changes:
     * - While changes are pending, each action is its own undo step. Undoing a pending edit takes the pending
     *   value back; your data was never written, so `afterChange` does not fire.
     * - A commit is one undo step, which takes the place of the steps recorded since the first pending
     *   change (a sort or a resize made while changes were pending included). Undoing it puts your data
     *   back as it was before that change, with nothing pending: changed cells get their old values, removed
     *   rows and columns come back, inserted ones go, and the rows are filtered and sorted as before.
     *   Redoing it writes everything again. Neither fires `beforeCommitChanges` or `afterCommitChanges`:
     *   `afterChange` fires with the source `UndoRedo.undo` or `UndoRedo.redo`, and `afterUndo` and
     *   `afterRedo` get the step, whose `changeSet` is the committed change set. To keep a server in step,
     *   save there too.
     * - A discard cannot be undone: the steps recorded since the first pending change are removed.
     * - A write made with the change source `'pendingChanges.bypass'` is never an undo step. Undoing the
     *   user's edit of a cell your server wrote to afterward shows the server's value.
     * - A removed row or column that a commit could not remove stays marked for removal when that commit is
     *   undone or redone.
     * - Call `discard()` after an action has finished, not inside `batch()` or from a listener that runs
     *   inside another action, an undo or a redo: there it does nothing, logs a warning and returns `false`.
     *   A `commit()` inside `batch()` is part of the batch's undo step.
     *
     * While changes are pending, sorting, filters and column summaries use the committed values, so an edited
     * row keeps its place and stays visible until you commit. This applies to a sort or a filter you apply
     * during a session too: it hides and orders rows by their committed values, and the "filter by value"
     * list shows the committed values. With `reapplyViewOnCommit: true`, a commit then filters and sorts the
     * rows again, once: it re-filters only when a committed cell is in a column with an applied filter
     * condition, and re-sorts when a committed cell is in a sorted column or when it re-filtered (so a row
     * the filter shows again is sorted into place). The selection stays on the same records, and the
     * viewport and the focus stay where they are. With `false`, the rows stay where they are after a commit,
     * as after a plain edit.
     *
     * With the [`Formulas`](@/api/formulas.md) plugin, formulas are calculated from the pending values: a
     * total follows an edit right away, `discard()` puts the results back, and `commit()` keeps them. A
     * calculated value is not a pending change: `getChanges()` lists the cells the user changed, and a commit
     * writes the values typed into them (a formula as its text), never a calculated result. A formula typed
     * into a cell is a pending change like any other value. Sorting, filters and column summaries of a column
     * of formulas use the values calculated from the pending values, while those of other columns use the
     * saved values until `commit()`. A row or column removed while changes are pending still counts in every
     * formula until you commit. Other grids, sheets and named expressions that share the formula engine also
     * see the pending values until you commit or discard them.
     *
     * When you change the option with `updateSettings()`:
     * - An object merges into the current settings: a key the object leaves out keeps its current value.
     *   Pass `pendingChanges: true` to bring every key back to its default.
     * - An invalid value logs a warning and is ignored: the key keeps its current value.
     * - A key set to `undefined` takes its default, without a warning (a framework wrapper sends a prop you
     *   left unset that way).
     *
     * Read more:
     * - [Pending changes](@/guides/data-management/pending-changes/pending-changes.md)
     * - [Plugins: `PendingChanges`](@/api/pendingChanges.md)
     *
     * @memberof Options#
     * @type {boolean|object}
     * @default false
     * @since 20.0.0
     * @category PendingChanges
     * @configScope grid
     *
     * @example
     * ```js
     * // enable the `PendingChanges` plugin
     * pendingChanges: true,
     *
     * // hold edits only after `start()` is called
     * pendingChanges: {
     *   autoStart: false,
     * },
     *
     * // show the committed value, crossed out, in every changed text-like cell
     * // (`text`, `numeric`, `date`, `time`, `intl-date`, `intl-time`, `intl-datetime`);
     * // other cells get the highlight and the description only
     * pendingChanges: {
     *   showPrevious: true,
     * },
     *
     * // keep the rows where they are after a commit
     * pendingChanges: {
     *   reapplyViewOnCommit: false,
     * },
     *
     * // show the difference in every cell that follows from a pending change
     * pendingChanges: {
     *   showImpact: true,
     * },
     * ```
     */
    pendingChanges: false,

    /**
     * The `placeholder` option lets you display placeholder text in every empty cell.
     *
     * You can set the `placeholder` option to one of the following:
     *
     * | Setting            | Example        | Description                                                           |
     * | ------------------ | -------------- | --------------------------------------------------------------------- |
     * | A non-empty string | `'Empty cell'` | Display `Empty cell` text in empty cells                              |
     * | A non-string value | `000`          | Display `000` text in empty cells (non-string values get stringified) |
     *
     * Read more:
     * - [`placeholderCellClassName`](#placeholderCellClassName)
     *
     * @memberof Options#
     * @type {string}
     * @default undefined
     * @category Core
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * // display 'Empty cell' text
     * // in every empty cell of the entire grid
     * placeholder: 'Empty cell',
     *
     * // or
     * columns: [
     *   {
     *     data: 'date',
     *     dateFormat: { day: '2-digit', month: '2-digit', year: 'numeric' },
     *     // display 'Empty date cell' text
     *     // in every empty cell of the `date` column
     *     placeholder: 'Empty date cell'
     *   }
     * ],
     * ```
     */
    placeholder: undefined,

    /**
     * The `placeholderCellClassName` option lets you add a CSS class name to cells
     * that contain [`placeholder`](#placeholder) text.
     *
     * Read more:
     * - [Cell validator](@/guides/cell-functions/cell-validator/cell-validator.md)
     * - [`placeholder`](#placeholder)
     * - [`currentRowClassName`](#currentRowClassName)
     * - [`currentHeaderClassName`](#currentHeaderClassName)
     * - [`activeHeaderClassName`](#activeHeaderClassName)
     * - [`currentColClassName`](#currentColClassName)
     * - [`readOnlyCellClassName`](#readOnlyCellClassName)
     * - [`commentedCellClassName`](#commentedCellClassName)
     * - [`noWordWrapClassName`](#noWordWrapClassName)
     * - [`TableClassName`](#TableClassName)
     * - [`className`](#className)
     *
     * @memberof Options#
     * @type {string}
     * @default 'htPlaceholder'
     * @category Core
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * // add a `has-placeholder` CSS class name
     * // to each cell that contains `placeholder` text
     * placeholderCellClassName: 'has-placeholder',
     * ```
     */
    placeholderCellClassName: 'htPlaceholder',

    /**
     * The `preserveTextValue` option configures whether the [`Formulas`](@/api/formulas.md)
     * plugin passes values of [`text`](@/guides/cell-types/cell-type/cell-type.md)-type cells
     * to the calculation engine as strings. This protects them from number coercion.
     *
     * By default, the engine parses number-like strings into numbers. A `text` cell that
     * holds `0123456` reaches formulas as `123456` – the leading zero is lost. With
     * `preserveTextValue` enabled, the value stays a string: `=LEN(A1)` returns `7`, and
     * concatenation keeps the leading zero.
     *
     * You can set the `preserveTextValue` option to one of the following:
     *
     * | Setting           | Description                                                 |
     * | ----------------- | ----------------------------------------------------------- |
     * | `false` (default) | The engine parses values of `text` cells (number coercion)  |
     * | `true`            | Values of `text` cells reach the engine as strings          |
     *
     * The option takes effect only for cells of the [`text`](#type) type – the default cell
     * type, so setting `preserveTextValue` at the grid level affects every cell that doesn't
     * declare another type – and only when the [`Formulas`](@/api/formulas.md) plugin is
     * enabled. Custom cell types aren't supported, even when they reuse the text editor or
     * renderer.
     *
     * Set the option globally, per column, or per cell (through the [`cell`](#cell) option or
     * the [`cells`](#cells) function).
     *
     * Read more:
     * - [Formula calculation](@/guides/formulas/formula-calculation/formula-calculation.md)
     *
     * @memberof Options#
     * @since 18.1.0
     * @type {boolean}
     * @default false
     * @category Formulas
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * columns: [
     *   {
     *     type: 'text',
     *     // keep leading zeros of number-like strings in formula results
     *     preserveTextValue: true,
     *   },
     * ],
     * ```
     */
    preserveTextValue: false,

    /**
     * The `preventOverflow` option configures preventing Handsontable
     * from overflowing outside of its parent element.
     *
     * When enabled, Handsontable caps its own dimensions to match the parent container's size in the specified direction,
     * preventing the grid from extending beyond the visible bounds of its parent.
     * This is useful when the parent element has `overflow: hidden` or a fixed size and you want the grid to fit within it.
     *
     * You can set the `preventOverflow` option to one of the following:
     *
     * | Setting           | Description                      |
     * | ----------------- | -------------------------------- |
     * | `false` (default) | Don't prevent overflowing        |
     * | `'horizontal'`      | Prevent horizontal overflowing |
     * | `'vertical'`        | Prevent vertical overflowing   |
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {string|boolean}
     * @default false
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // prevent horizontal overflowing
     * preventOverflow: 'horizontal',
     * ```
     */
    preventOverflow: false,

    /**
     * The `preventWheel` option configures preventing the `wheel` event's default action
     * on overlays.
     *
     * You can set the `preventWheel` option to one of the following:
     *
     * | Setting           | Description                                      |
     * | ----------------- | ------------------------------------------------ |
     * | `false` (default) | Don't prevent the `wheel` event's default action |
     * | `true`            | Prevent the `wheel` event's default action       |
     *
     * @memberof Options#
     * @private
     * @type {boolean}
     * @default false
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // don't prevent the `wheel` event's default action
     * preventWheel: false,
     * ```
     */
    preventWheel: false,

    /**
     * @description
     * The `readOnly` option determines whether a [cell](@/guides/cell-features/read-only-cells/read-only-cells.md#make-specific-cells-read-only),
     * [comment](@/guides/cell-features/comments/comments.md#make-a-comment-read-only), [column](@/guides/cell-features/read-only-cells/read-only-cells.md#make-a-column-read-only)
     * or the [entire grid](@/guides/cell-features/read-only-cells/read-only-cells.md#make-the-grid-read-only) is editable or not. You can configure it as follows:
     *
     * | Setting           | Description                                                                                                                |
     * | ----------------- | ------------------------------------------------------------------------------------------------------------------------- |
     * | `false` (default) | Set as editable                                                                                                           |
     * | `true`            | - Set as read-only<br>- Add the [`readOnlyCellClassName`](#readOnlyCellClassName) CSS class name (by default: `htDimmed`) |
     *
     * `readOnly` cells can't be changed by the [`populateFromArray()`](@/api/core.md#populatefromarray) method.
     *
     * Read more:
     * - [Read-only cells](@/guides/cell-features/read-only-cells/read-only-cells.md)
     * - [Setting options: Cascading configuration](@/guides/configuration/configuration-options/configuration-options.md#cascading-configuration)
     *
     * @memberof Options#
     * @type {boolean}
     * @default false
     * @category Core
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * // make the entire grid read-only
     * const configurationOptions = {
     *   columnSorting: true,
     * };
     *
     * // make the third column read-only
     * const configurationOptions = {
     *   columns: [
     *     {},
     *     {},
     *     {
     *       readOnly: true,
     *     },
     *   ],
     * };
     *
     * // make a specific cell read-only
     * const configurationOptions = {
     *   cell: [
     *     {
     *       row: 0,
     *       col: 0,
     *       readOnly: true,
     *     },
     * };
     * ```
     */
    readOnly: false,

    /**
     * The `readOnlyCellClassName` option lets you add a CSS class name to [read-only](#readOnly) cells.
     *
     * Read more:
     * - [`currentRowClassName`](#currentRowClassName)
     * - [`currentColClassName`](#currentColClassName)
     * - [`currentHeaderClassName`](#currentHeaderClassName)
     * - [`activeHeaderClassName`](#activeHeaderClassName)
     * - [`invalidCellClassName`](#invalidCellClassName)
     * - [`placeholderCellClassName`](#placeholderCellClassName)
     * - [`commentedCellClassName`](#commentedCellClassName)
     * - [`noWordWrapClassName`](#noWordWrapClassName)
     * - [`readOnlyCellClassName`](#readOnlyCellClassName)
     * - [`TableClassName`](#TableClassName)
     *
     * @memberof Options#
     * @type {string}
     * @default 'htDimmed'
     * @category Core
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * // add a `is-readOnly` CSS class name
     * // to every read-only cell
     * readOnlyCellClassName: 'is-readOnly',
     * ```
     */
    readOnlyCellClassName: 'htDimmed',

    /**
     * The `readOnlyStyling` option controls whether [read-only](#readOnly) cells look different from
     * editable ones.
     *
     * You can set the `readOnlyStyling` option to one of the following:
     *
     * | Setting          | Description                                                                                      |
     * | ---------------- | ------------------------------------------------------------------------------------------------ |
     * | `true` (default) | Read-only cells are dimmed, through the [`readOnlyCellClassName`](#readOnlyCellClassName) CSS class |
     * | `false`          | Read-only cells look exactly like editable ones                                                    |
     *
     * Set `readOnlyStyling` to `false` to make a grid non-editable without the cells looking
     * different. Only the appearance changes: read-only cells still reject edits, pasting, and
     * autofill, and are still announced as read-only by screen readers.
     *
     * When `readOnlyStyling` is `false`, no [`readOnlyCellClassName`](#readOnlyCellClassName) class
     * is added at all, so setting both options means `readOnlyStyling` wins.
     *
     * The same applies to a [`checkbox`](@/guides/cell-types/checkbox-cell-type/checkbox-cell-type.md)
     * cell with no [`editor`](#editor): when `readOnlyStyling` is `false`, its checkbox is not rendered
     * disabled, but a click still doesn't change its value.
     *
     * A [`multiselect`](@/guides/cell-types/multiselect-cell-type/multiselect-cell-type.md) cell
     * works the same way: a read-only cell, or one with no [`editor`](#editor), normally draws its
     * chips without the remove button, but when `readOnlyStyling` is `false` the button stays, and a
     * click on it doesn't change the value.
     *
     * Read more:
     * - [`readOnly`](#readOnly)
     * - [`readOnlyCellClassName`](#readOnlyCellClassName)
     *
     * @memberof Options#
     * @type {boolean}
     * @default true
     * @since 19.0.0
     * @category Core
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * // make the whole grid read-only, but keep it looking like a normal table
     * readOnly: true,
     * readOnlyStyling: false,
     *
     * // apply the option to individual columns
     * columns: [
     *   {
     *     readOnly: true,
     *     // this column is read-only, and is not dimmed
     *     readOnlyStyling: false
     *   }
     * ]
     * ```
     */
    readOnlyStyling: true,

    /**
     * The `renderAllRows` option controls Handsontable's [row virtualization](@/guides/rows/row-virtualization/row-virtualization.md).
     * You can configure it as follows:
     *
     * | Setting           | Description                                                                                                                                                                                     |
     * | ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
     * | `false` (default) | Enable [row virtualization](@/guides/rows/row-virtualization/row-virtualization.md), rendering only the visible rows for optimal performance with large datasets.                                                  |
     * | `true`            | Disable [row virtualization](@/guides/rows/row-virtualization/row-virtualization.md)<br>(render all rows of the grid), rendering all rows in the dataset for consistent rendering and screen reader accessibility. |
     *
     * Setting `renderAllRows` to `true` overwrites the [`viewportRowRenderingOffset`](#viewportRowRenderingOffset) setting.
     *
     * You can set the `renderAllRows` option only at Handsontable's [initialization](@/guides/getting-started/installation/installation.md#initialize-handsontable). Any change of it after the initialization (e.g. using the [`updateSettings()`](@/api/core.md#updatesettings) method) throws an error, even when you didn't set the option at initialization.
     *
     * Read more:
     * - [Row virtualization](@/guides/rows/row-virtualization/row-virtualization.md)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {boolean}
     * @default false
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // disable row virtualization
     * renderAllRows: true,
     * ```
     */
    renderAllRows: false,

    /**
     * @description
     * The `renderMode` option decides when a cell is painted during a render.
     *
     * You can set the `renderMode` option to one of the following:
     *
     * | Setting              | Description                                                                                                                                                                                                   |
     * | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
     * | `'always'` (default) | The cell is painted on every render.                                                                                                                                                                          |
     * | `'onChange'`         | The cell is painted only when the element it lands in showed something else after its last paint: another cell, another value, another renderer, a changed cell meta (through [`setCellMeta()`](@/api/core.md#setCellMeta) or the [`cells`](#cells) function), or a structural change of the grid. |
     *
     * Under `'onChange'`, a render skips the cells whose paint would produce the same result as their
     * last paint. A vertical scroll keeps the elements of the rows that stay rendered, so it paints
     * only the rows that enter the rendered area, plus the cells of merged blocks, whose span depends
     * on that area. A horizontal scroll repaints the rendered cells, and so does any scroll in a grid
     * that scrolls with the page. Some changes are not detected, because nothing in the grid sees
     * them:
     * - a meta object mutated directly (`getCellMeta(row, col).x = y`, including inside the
     * [`beforeGetCellMeta`](@/api/hooks.md#beforegetcellmeta) and [`afterGetCellMeta`](@/api/hooks.md#aftergetcellmeta) hooks),
     * - a value object mutated in place (the grid compares values by identity),
     * - state outside the grid that a renderer reads,
     * - a renderer that reads the data of other cells, such as the checkbox renderer with
     * [`label.property`](#label),
     * - a renderer that reads where the rendered area starts or ends, through
     * [`getFirstRenderedVisibleRow()`](@/api/core.md#getfirstrenderedvisiblerow) or its siblings: a
     * vertical scroll keeps such a cell as it is.
     *
     * Set `renderMode: 'always'` on such cells, or mark them with
     * [`markCellChanged()`](@/api/core.md#markcellchanged) before rendering. A [`cells`](#cells)
     * function result is compared value by value, so return the same references for an unchanged
     * result: a renderer function created on every call counts as a change on every render.
     *
     * The option cascades, so a single column of slow renderers can use `'onChange'` while the rest of
     * the grid keeps the default.
     *
     * Read more:
     * - [Understanding rendering](@/guides/optimization/rendering/rendering.md)
     * - [`markCellChanged()`](@/api/core.md#markcellchanged)
     * - [`markAllCellsChanged()`](@/api/core.md#markallcellschanged)
     *
     * @memberof Options#
     * @type {string}
     * @default 'always'
     * @category Core
     * @configScope grid columns cells cell
     * @since 19.0.0
     *
     * @example
     * ```js
     * // paint every cell on every render (default)
     * renderMode: 'always',
     *
     * // paint only the cells that changed
     * renderMode: 'onChange',
     *
     * // skip unchanged cells in one slow column only
     * columns: [
     *   { data: 'chart', renderer: chartRenderer, renderMode: 'onChange' },
     *   { data: 'name' },
     * ],
     * ```
     */
    renderMode: 'always',

    /**
     * The `renderAllColumns` option configures Handsontable's [column virtualization](@/guides/columns/column-virtualization/column-virtualization.md).
     *
     * You can set the `renderAllColumns` option to one of the following:
     *
     * | Setting           | Description                                                                                                                                                                                                                      |
     * | ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
     * | `false` (default) | Enable [column virtualization](@/guides/columns/column-virtualization/column-virtualization.md), rendering only visible columns for better performance with many columns.                                                                              |
     * | `true`            | Disable [column virtualization](@/guides/columns/column-virtualization/column-virtualization.md)<br>(render all columns of the grid), rendering all columns in the dataset, and ensuring all columns are available regardless of horizontal scrolling. |
     *
     * Setting `renderAllColumns` to `true` overwrites the [`viewportColumnRenderingOffset`](#viewportColumnRenderingOffset) setting.
     *
     * You can set the `renderAllColumns` option only at Handsontable's [initialization](@/guides/getting-started/installation/installation.md#initialize-handsontable). Any change of it after the initialization (e.g. using the [`updateSettings()`](@/api/core.md#updatesettings) method) throws an error, even when you didn't set the option at initialization.
     *
     * Read more:
     * - [Column virtualization](@/guides/columns/column-virtualization/column-virtualization.md)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @since 14.1.0
     * @memberof Options#
     * @type {boolean}
     * @default false
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // disable column virtualization
     * renderAllColumns: true,
     * ```
     */
    renderAllColumns: false,

    /**
     * @description
     * The `renderer` option sets a [cell renderer](@/guides/cell-functions/cell-renderer/cell-renderer.md) for a cell.
     *
     * You can set the `renderer` option to one of the following:
     * - A custom renderer function
     * - One of the following [cell renderer aliases](@/guides/cell-functions/cell-renderer/cell-renderer.md):
     *
     * | Alias               | Cell renderer function                                                         |
     * | ------------------- | ------------------------------------------------------------------------------ |
     * | A custom alias      | Your [custom cell renderer](@/guides/cell-functions/cell-renderer/cell-renderer.md) function |
     * | `'autocomplete'`    | `AutocompleteRenderer`                                                         |
     * | `'base'`            | `BaseRenderer`                                                                 |
     * | `'checkbox'`        | `CheckboxRenderer`                                                             |
     * | `'date'`            | `DateRenderer`                                                                 |
     * | `'intl-date'`       | `IntlDateRenderer`                                                             |
     * | `'dropdown'`        | `DropdownRenderer`                                                             |
     * | `'html'`            | `HtmlRenderer`                                                                 |
     * | `'numeric'`         | `NumericRenderer`                                                              |
     * | `'password'`        | `PasswordRenderer`                                                             |
     * | `'text'`            | `TextRenderer`                                                                 |
     * | `'time'`            | `TimeRenderer`                                                                 |
     * | `'intl-time'`       | `IntlTimeRenderer`                                                             |
     *
     * To set the [`renderer`](#renderer), [`editor`](#editor), and [`validator`](#validator)
     * options all at once, use the [`type`](#type) option.
     *
     * Read more:
     * - [Cell renderer](@/guides/cell-functions/cell-renderer/cell-renderer.md)
     * - [Cell type](@/guides/cell-types/cell-type/cell-type.md)
     * - [Setting options: Cascading configuration](@/guides/configuration/configuration-options/configuration-options.md#cascading-configuration)
     * - [`type`](#type)
     *
     * @memberof Options#
     * @type {string|Function}
     * @default undefined
     * @category Core
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * // use the `numeric` renderer for each cell of the entire grid
     * renderer: `'numeric'`,
     *
     * // add a custom renderer function
     * renderer(hotInstance, td, row, column, prop, value, cellProperties) {
     *   // your custom renderer's logic
     *   ...
     * }
     *
     * // apply the `renderer` option to individual columns
     * columns: [
     *   {
     *     // use the `autocomplete` renderer for each cell of this column
     *     renderer: 'autocomplete'
     *   },
     *   {
     *     // use the `myCustomRenderer` renderer for each cell of this column
     *     renderer: 'myCustomRenderer'
     *   }
     * ]
     * ```
     */
    renderer: undefined,

    /**
     * @description
     * The `valueFormatter` option sets a custom function for formatting cell values before display.
     *
     * Unlike the [`renderer`](#renderer) option, which is responsible for the complete cell rendering process
     * (DOM structure, performance-optimized content insertion via `innerText`/`innerHTML`, a11y attributes, applying
     * styles from `className`, `readOnlyCellClassName`, `textEllipsis`, and other options), the `valueFormatter`
     * focuses solely on transforming the cell's value.
     *
     * The `valueFormatter` function is called by the rendering engine right before the actual renderer function is
     * called. Separating the value formatting from the renderer logic allows for more flexibility and reuse.
     * This simplifies common formatting use cases where you only need to transform
     * the displayed value (e.g., adding units, formatting dates, or applying custom text transformations).
     *
     * **When to use `valueFormatter` vs `renderer`:**
     *
     * | Use case                                          | Recommended option   |
     * | ------------------------------------------------- | -------------------- |
     * | Transform displayed value (add prefix, units)     | `valueFormatter`     |
     * | Custom date/number/text formatting                | `valueFormatter`     |
     * | Modify DOM structure (add icons, custom elements) | `renderer`           |
     *
     * The function receives the raw value and cell properties, and should return the formatted value
     * to be displayed. The formatting can be applied to a single cell, column, or the entire grid.
     *
     * **Function signature:**
     * ```js
     * valueFormatter(value, cellProperties) => formattedValue
     * ```
     *
     * | Parameter        | Type       | Description                                    |
     * | ---------------- | ---------- | ---------------------------------------------- |
     * | `value`          | `*`        | The raw cell value                             |
     * | `cellProperties` | `object`   | The cell's meta object (see {@link Core#getCellMeta}) |
     * | Returns          | `*`        | The formatted value to display                 |
     *
     * Read more:
     * - [Cell renderer](@/guides/cell-functions/cell-renderer/cell-renderer.md)
     * - [Setting options: Cascading configuration](@/guides/configuration/configuration-options/configuration-options.md#cascading-configuration)
     *
     * @memberof Options#
     * @since 17.0.0
     * @type {Function}
     * @default undefined
     * @category Core
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * // add a currency symbol to numeric values
     * valueFormatter(value, cellProperties) {
     *   if (value === null || value === undefined) {
     *     return '';
     *   }
     *
     *   return `$${value}`;
     * }
     *
     * // format dates in a custom format
     * valueFormatter(value, cellProperties) {
     *   if (!value) {
     *     return '';
     *   }
     *
     *   const date = new Date(value);
     *
     *   return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
     * }
     *
     * // apply valueFormatter to individual columns
     * columns: [
     *   {
     *     // add "kg" suffix to weight values
     *     valueFormatter(value) {
     *       return value ? `${value} kg` : '';
     *     }
     *   },
     *   {
     *     // format percentages
     *     valueFormatter(value) {
     *       return value !== null ? `${(value * 100).toFixed(1)}%` : '';
     *     }
     *   }
     * ]
     * ```
     */
    valueFormatter: undefined,

    /**
     * @description
     * The `valueParser` option sets a custom function for converting editor output into the source data format.
     *
     * Unlike [`valueFormatter`](#valueformatter), which formats values for display, `valueParser` runs only when a
     * value comes from the [cell editor](@/guides/cell-functions/cell-editor/cell-editor.md) - after the user finishes
     * editing. It maps whatever the editor returns (e.g. a localized date string, a formatted number) into the
     * canonical shape stored in the data source (e.g. ISO date string, raw number).
     *
     * **When to use `valueParser` vs `valueFormatter`:**
     *
     * | Use case                               | Option           |
     * | -------------------------------------- | ---------------- |
     * | Display: raw value -> shown text       | `valueFormatter` |
     * | Edit: editor value -> source data      | `valueParser`    |
     *
     * **Function signature:**
     * ```js
     * valueParser(value, cellProperties) => sourceValue
     * ```
     *
     * | Parameter        | Type     | Description                                    |
     * | ---------------- | -------- | ---------------------------------------------- |
     * | `value`          | `*`      | The value produced by the editor               |
     * | `cellProperties` | `object` | The cell's meta object (see {@link Core#getCellMeta}) |
     * | Returns          | `*`      | The value to store in the source data          |
     *
     * Read more:
     * - [Cell editor](@/guides/cell-functions/cell-editor/cell-editor.md)
     * - [`editor`](#editor)
     * - [`renderer`](#renderer)
     * - [`valueFormatter`](#valueformatter)
     * - [`sourceDataValidator`](#sourcedatavalidator)
     * - [Setting options: Cascading configuration](@/guides/configuration/configuration-options/configuration-options.md#cascading-configuration)
     *
     * @memberof Options#
     * @since 17.0.0
     * @type {Function}
     * @default undefined
     * @category Core
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * // parse editor string to ISO date (e.g. intl-date: display format => source format)
     * valueParser(value, cellProperties) {
     *   if (value == null || value === '') {
     *     return null;
     *   }
     *
     *   const date = new Date(value);
     *
     *   return Number.isNaN(date.getTime()) ? value : date.toISOString().slice(0, 10);
     * }
     *
     * // parse formatted number string to number
     * valueParser(value, cellProperties) {
     *   if (value == null || value === '') {
     *     return null;
     *   }
     *
     *   const num = Number(value.replace(/[^\d.-]/g, ''));
     *
     *   return Number.isNaN(num) ? value : num;
     * }
     *
     * // apply valueParser per column
     * columns: [
     *   { data: 'date', valueParser: (value) => value ? new Date(value).toISOString().slice(0, 10) : null },
     *   { data: 'amount', valueParser: (value) => value != null ? Number(value) : null }
     * ]
     * ```
     */
    valueParser: undefined,

    /**
     * The `rowHeaders` option configures your grid's row headers.
     *
     * You can set the `rowHeaders` option to one of the following:
     *
     * | Setting    | Description                                                       |
     * | ---------- | ----------------------------------------------------------------- |
     * | `true`     | Enable the default row headers ('1', '2', '3', ...)               |
     * | `false`    | Disable row headers                                               |
     * | An array   | Define your own row headers (e.g. `['One', 'Two', 'Three', ...]`) |
     * | A function | Define your own row headers, using a function                     |
     *
     * Read more:
     * - [Row header](@/guides/rows/row-header/row-header.md)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {boolean|string[]|Function}
     * @default undefined
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // enable the default row headers
     * rowHeaders: true,
     *
     * // set your own row headers
     * rowHeaders: ['One', 'Two', 'Three'],
     *
     * // set your own row headers, using a function
     * rowHeaders: function(visualRowIndex) {
     *   return `${visualRowIndex}: AB`;
     * },
     * ```
     */
    rowHeaders: undefined,

    /**
     * @description
     * The `rowHeaderWidth` option configures the width of row headers.
     *
     * You can set the `rowHeaderWidth` option to one of the following:
     *
     * | Setting  | Description                                                    |
     * | -------- | -------------------------------------------------------------- |
     * | A number | Set the same width for every row header                        |
     * | A string | Set the same width, written as a pixel size (`'25'`, `'25px'`) |
     * | An array | Set different widths for individual row headers                |
     *
     * The width is a number of pixels. A string that states a pixel size works too, either as a bare
     * number (`'25'`) or with the unit (`'25px'`), so a value coming from an attribute or a JSON
     * config still applies. Both forms may be mixed inside the array.
     *
     * A value that is not a pixel size, such as `'50%'` or `'20em'`, is ignored and the default width
     * is used instead. Inside an array, that applies per level, so one unreadable entry does not
     * disturb the levels around it.
     *
     * A negative number is kept as it is, because numbers keep the behavior they had before this
     * option read strings at all. A negative string is rejected instead, so a typo cannot collapse
     * the header.
     *
     * Row headers have a fixed width. A label longer than that width is clipped, and unlike column
     * headers, the header does not grow to fit it. To size the header to its content instead, turn
     * on the [`autoRowHeaderSize`](#autoRowHeaderSize) plugin - it takes the width over, and this
     * option is then ignored.
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {number|number[]|string|string[]|Array<number|string>}
     * @default undefined
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // set the same width for every row header
     * rowHeaderWidth: 25,
     *
     * // set the same width, written as a pixel size
     * rowHeaderWidth: '25px',
     *
     * // set different widths for individual row headers
     * rowHeaderWidth: [25, 30, 55],
     * ```
     */
    rowHeaderWidth: undefined,

    /**
     * The `autoRowHeaderSize` option configures the [`AutoRowHeaderSize`](@/api/autoRowHeaderSize.md) plugin.
     *
     * The plugin sizes the row header column to its widest label, the way
     * [`AutoColumnSize`](@/api/autoColumnSize.md) sizes a data column to its widest cell. Turning it
     * on is all you need: it takes the row header's width over, so any
     * [`rowHeaderWidth`](#rowHeaderWidth) already set is ignored while the plugin is enabled.
     *
     * You can set the `autoRowHeaderSize` option to one of the following:
     *
     * | Setting   | Description                                                                  |
     * | --------- | ---------------------------------------------------------------------------- |
     * | `false`   | Disable the [`AutoRowHeaderSize`](@/api/autoRowHeaderSize.md) plugin          |
     * | `true`    | Enable the plugin with the default configuration                             |
     * | An object | Enable the plugin and modify its options                                     |
     *
     * If you set the `autoRowHeaderSize` option to an object, you can set the following options:
     *
     * | Property                | Possible values   | Description                                                                                                   |
     * | ----------------------- | ----------------- | --------------------------------------------------------------------------------------------------------------- |
     * | `samplingRatio`         | A number          | The number of samples of the same label length used in the measurement<br>(default: `3`)                      |
     * | `allowSampleDuplicates` | `true` \| `false` | When two rows carry the same label:<br>`true`: measure both<br>`false`: measure it once<br>(default: `false`) |
     * | `syncLimit`             | A number \| a percent string | How many rows are read before the first paint; the rest are read in idle time<br>(default: `500`) |
     *
     * By default, the `autoRowHeaderSize` option is set to `undefined`, which disables the plugin.
     *
     * Finding the longest label means reading every row header once. On a large grid that work is
     * split: the first `syncLimit` rows are read before the first paint, and the rest are read in
     * the browser's idle time, so a header can widen a moment after the grid appears. While that is
     * running a header only ever widens, so its width never jumps back and forth. The result is
     * cached, so later draws cost nothing.
     *
     * Editing a cell does not re-read the whole grid. Only the rows that changed are read, because
     * a row header label can be built from cell values, and that reading waits for an idle moment
     * too. It can make a header wider, but never narrower: a header shrinks again on the next full
     * pass, which is started by loading or replacing the data, adding or removing a row, sorting,
     * hiding or showing a row, switching the theme, or a recalculation by the
     * [`Formulas`](@/api/formulas.md) plugin.
     *
     * A grid can render more than one row header, by pushing a renderer through the
     * [`afterGetRowHeaderRenderers`](@/api/hooks.md#afterGetRowHeaderRenderers) hook. Every one of
     * them is measured on its own, so each gets exactly the width its own labels need.
     *
     * The measured width leaves a little room around the longest label, so the text never sits flush
     * against the cell border. The grid's own row header renderer wraps its label in a padded
     * element, but a renderer pushed through
     * [`afterGetRowHeaderRenderers`](@/api/hooks.md#afterGetRowHeaderRenderers) writes straight into
     * the cell and has none of its own.
     *
     * Two rows carrying the same label are measured once, since the same text renders to the same
     * width. Set `allowSampleDuplicates` to `true` when that is not true of your grid - a row header
     * that is indented per row, as [`nestedRows`](#nestedRows) does, renders the same label at a
     * different width depending on its depth. Raise `samplingRatio` along with it: labels are
     * grouped by length and only `samplingRatio` of each group are measured, so with the default of
     * `3` a fourth copy of the same label is still left out, however deep it sits.
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @since 19.0.0
     * @memberof Options#
     * @type {object|boolean}
     * @default undefined
     * @category AutoRowHeaderSize
     * @configScope grid
     *
     * @example
     * ```js
     * // size the row header column to its longest label
     * autoRowHeaderSize: true,
     *
     * // the same, with the measurement tuned
     * autoRowHeaderSize: {
     *   // measure repeated labels too, for headers that render differently per row
     *   allowSampleDuplicates: true,
     * },
     * ```
     */
    autoRowHeaderSize: undefined,

    /**
     * The `rowHeights` option sets rows' heights, in pixels.
     *
     * A row renders at exactly the height you set. Content taller than the row is clipped, as in Excel,
     * instead of stretching the row. A row can be shorter than the default row height, which is
     * `classic: 26px`, `main: 29px`, `horizon: 37px` or whatever the used theme defines (based on the line
     * height, vertical padding and cell borders). A row with no height of its own, or with a height of `0`,
     * keeps the default.
     *
     * To set a minimum that content can grow past, use [`minRowHeights`](#minRowHeights) instead.
     * You can set both options: `rowHeights` sets the rows it gives a height, and `minRowHeights` applies to the others.
     *
     * You can set the `rowHeights` option to one of the following:
     *
     * | Setting     | Description                                                                                         | Example                                                      |
     * | ----------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
     * | A number    | Set the same height for every row                                                                   | `rowHeights: 100`                                            |
     * | A string    | Set the same height for every row                                                                   | `rowHeights: '100px'`                                        |
     * | An array    | Set heights separately for each row,<br>by physical row index                                       | `rowHeights: [100, 120, undefined]`                              |
     * | A function  | Set row heights dynamically,<br>on each render, by physical row index                               | `rowHeights(physicalRowIndex) { return physicalRowIndex * 10; }` |
     * | `undefined` | Used by the [modifyRowHeight](@/api/hooks.md#modifyRowHeight) hook,<br>to detect row height changes | `rowHeights: undefined`                                      |
     *
     * The array and the function address a row by its physical index, so a height stays with its row
     * when rows are moved with the {@link ManualRowMove} plugin, sorted, filtered, trimmed, or collapsed
     * (for example, by the {@link NestedRows} plugin). The physical index doesn't change in any of those
     * cases. A row that the {@link NestedRows} plugin moves by dragging or detaching takes a new physical
     * index: an array entry follows the row, but a function is called with the new index. An array entry
     * also stays with the row it was declared for when you insert or remove rows: a row inserted between
     * others has no height of its own, a row added after the last one takes the next entry, and the array
     * you passed is never changed. A function is called with the physical index the row has now. To declare
     * the heights again, pass a new array to [`updateSettings()`](@/api/core.md#updatesettings). Switching the
     * option to or from an array, or passing a new array, clears the undo history, the way enabling a plugin does. [`colWidths`](#colWidths) addresses columns by
     * the physical index too.
     *
     * When the {@link AutoRowSize} plugin is enabled, `rowHeights` sets the minimum row height, so a
     * row still grows to fit its content, and the clipping described above does not apply. The
     * [`autoRowSize`](#autoRowSize) option alone decides this, not the state of the plugin: with
     * `autoRowSize` set, `rowHeights` stays a minimum even when the plugin is not registered, or after
     * you call `disablePlugin()` on it.
     *
     * When {@link AutoRowSize} is disabled, a row resized by dragging keeps its height until the
     * height is re-declared. Passing `rowHeights` or [`minRowHeights`](#minRowHeights) to
     * [`updateSettings()`](@/api/core.md#updatesettings) re-declares the heights and discards the
     * ones stored by the {@link ManualRowResize} plugin. To keep the stored heights, leave both
     * options out of the call.
     *
     * Passing [`manualRowResize`](#manualRowResize) as an array in the same call **replaces** the
     * stored heights with that array rather than keeping them.
     *
     * These cases never discard the stored heights:
     *
     * - A `rowHeights` **function**. It states no fixed height, so it is left alone.
     * - A grid whose `manualRowResize` option is already a non-empty array. The plugin replays that
     *   array, so the stored heights stay.
     * - The React, Angular and Vue wrappers, when the `rowHeights` prop did not change. An unchanged
     *   prop is not forwarded, so re-applying the same value resets nothing.
     *
     * In each case, call
     * [`ManualRowResize#clearManualSizes()`](@/api/manualRowResize.md#clearmanualsizes) followed by
     * `render()`.
     *
     * Read more:
     * - [Row height](@/guides/rows/row-height/row-height.md)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {number|number[]|string|string[]|Array<undefined>|Function}
     * @default undefined
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // set every row's height to 100px
     * rowHeights: 100,
     *
     * // set every row's height to 100px
     * rowHeights: '100px',
     *
     * // set the first (by physical index) row's height to 100
     * // set the second (by physical index) row's height to 120
     * // set the third (by physical index) row's height to `undefined`
     * // set any other row's height to the default height value
     * rowHeights: [100, 120, undefined],
     *
     * // set each row's height individually, using a function
     * rowHeights(physicalRowIndex) {
     *   return physicalRowIndex * 10;
     * },
     * ```
     */
    rowHeights: undefined,

    /**
     * @description
     * The `rowSelection` option configures the [`RowSelection`](@/api/rowSelection.md) plugin, which
     * lets the user select rows with checkboxes, including a "select all" checkbox.
     *
     * The row selection is a state of its own. It is not the cell selection, and the plugin never
     * writes it into the data.
     *
     * You can set the `rowSelection` option to one of the following:
     *
     * | Setting   | Description                                                                 |
     * | --------- | --------------------------------------------------------------------------- |
     * | `false`   | Disable the [`RowSelection`](@/api/rowSelection.md) plugin                  |
     * | `true`    | Enable the [`RowSelection`](@/api/rowSelection.md) plugin with its defaults |
     * | An object | Enable the plugin and configure it                                          |
     *
     * If you set the `rowSelection` option to an object, you can configure the following options:
     *
     * | Option                   | Possible settings                                             | Default       |
     * | ------------------------ | ------------------------------------------------------------- | ------------- |
     * | `mode`                   | `'multiRow'` \| `'singleRow'`                                  | `'multiRow'`  |
     * | `checkboxes`             | A boolean, or a function `(rowData, physicalRow) => boolean`  | `true`        |
     * | `headerCheckbox`         | A boolean                                                     | `true`        |
     * | `selectAll`              | `'all'` \| `'filtered'` \| `'currentPage'`                     | `'all'`       |
     * | `enableClickSelection`   | `true` \| `false` \| `'enableSelection'` \| `'enableDeselection'` | `false`  |
     * | `isRowSelectable`        | A function `(rowData, physicalRow) => boolean`                | -             |
     * | `hideDisabledCheckboxes` | A boolean                                                     | `false`       |
     * | `checkboxLocation`       | `'rowHeader'` \| `'firstColumn'` \| `{ column }`                | `'rowHeader'` |
     * | `groupSelects`           | `'descendants'` \| `'self'` \| `'topLevel'`                    | `'descendants'` |
     *
     * With the [`NestedRows`](@/api/nestedRows.md) plugin, `groupSelects` sets how the rows of the tree are
     * selected. With `'descendants'`, selecting a parent row selects every row under it, and a parent shows a
     * mixed state while only some of the rows under it are selected. With `'self'`, every row is selected on its
     * own. With `'topLevel'`, only the top-level rows can be selected. The `'singleRow'` mode and a bound
     * checkbox column (`checkboxLocation: { column }`) use `'self'` in place of `'descendants'`.
     *
     * With `checkboxLocation: { column: 'selected' }`, the values of a checkbox column (its `data` property,
     * or its physical index) are the selection: selecting a row checks its cell, and checking a cell
     * selects its row.
     *
     * Read more:
     * - [Row selection](@/guides/rows/row-selection/row-selection.md)
     * - [Server-side row selection](@/guides/getting-started/server-side-data-row-selection/server-side-data-row-selection.md)
     * - [Plugins: `RowSelection`](@/api/rowSelection.md)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {boolean|object}
     * @default undefined
     * @category RowSelection
     * @since 19.0.0
     * @configScope grid
     *
     * @example
     * ```js
     * // enable the `RowSelection` plugin with its defaults
     * rowSelection: true,
     *
     * // "select all" acts on the filtered rows, and archived rows cannot be selected
     * rowSelection: {
     *   selectAll: 'filtered',
     *   isRowSelectable: (rowData) => rowData.status !== 'archived',
     * },
     * ```
     */
    rowSelection: undefined,

    /**
     * @description
     * The `search` option enables and configures the [`Search`](@/api/search.md) plugin.
     *
     * | Setting           | Description                                                                    |
     * | ----------------- | ------------------------------------------------------------------------------ |
     * | `false` (default) | Disable the [`Search`](@/api/search.md) plugin                                 |
     * | `true`            | Enable the [`Search`](@/api/search.md) plugin with the default configuration   |
     * | An object         | Enable the [`Search`](@/api/search.md) plugin and apply a custom configuration |
     *
     * When set to an object, the following properties are supported:
     *
     * | Property            | Type       | Default                          | Description                                                                                                                                                        |
     * | ------------------- | ---------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
     * | `searchResultClass` | `string`   | `'htSearchResult'`               | CSS class name applied to every cell where `isSearchResult === true`.                                                                                              |
     * | `queryMethod`       | `Function` | Case-insensitive substring match | Tests whether the query string matches a cell value. Signature: `(queryStr: string, value: string\|number\|null, cellProperties: object) => boolean`.              |
     * | `callback`          | `Function` | Sets `isSearchResult` on cell metadata | Called for every cell after each test. Signature: `(instance: Handsontable, row: number, col: number, data: string\|number\|null, testResult: boolean) => void`. |
     *
     * Default `queryMethod` behavior: case-insensitive, locale-aware substring match using `toLocaleLowerCase()` with `cellProperties.locale`.
     *
     * Default `callback` behavior: sets `isSearchResult` to `true` on the cell metadata of every match, and to `false`
     * on every other cell that already has stored metadata. A non-matching cell without stored metadata is left as it
     * is, so a query does not store metadata for every cell it scans, and its `isSearchResult` reads `undefined`.
     * A custom `callback` that calls `getCellMeta()` for every cell stores metadata for every cell; to keep the default
     * behavior, call the callback that `getCallback()` returns from yours.
     *
     * The `cellProperties` object passed to `queryMethod` can be a temporary object that is not stored, so
     * read from it, but do not write to it.
     *
     * **Per-cell overrides:** `queryMethod` and `callback` can also be set on individual cells, columns, or rows
     * using the cascading configuration model. A cell-level `search.queryMethod` or `search.callback` takes
     * precedence over the plugin-level setting for that cell. `searchResultClass` does not support per-cell overrides.
     *
     * Read more:
     * - [Searching values](@/guides/navigation/searching-values/searching-values.md)
     * - [Custom query method](@/guides/navigation/searching-values/searching-values.md#custom-query-method)
     * - [Custom callback](@/guides/navigation/searching-values/searching-values.md#custom-callback)
     * - [Per-cell overrides](@/guides/navigation/searching-values/searching-values.md#per-cell-querymethod-and-callback)
     *
     * @memberof Options#
     * @type {boolean|object}
     * @default false
     * @category Search
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * // Enable with the default configuration
     * search: true,
     *
     * // Enable with a custom configuration
     * search: {
     *   // Apply a custom CSS class to matching cells instead of 'htSearchResult'
     *   searchResultClass: 'customClass',
     *   // Replace the built-in substring match with exact matching
     *   queryMethod(queryStr, value, cellProperties) {
     *     if (!queryStr || queryStr.length === 0) return false;
     *     if (value === undefined || value === null) return false;
     *
     *     return queryStr.toString() === value.toString();
     *   },
     * },
     *
     * // Override queryMethod for a specific column only (per-cell via cascading config)
     * columns: [
     *   {},
     *   {
     *     search: {
     *       queryMethod(queryStr, value) {
     *         return queryStr.toString() === value.toString(); // exact match for column 1
     *       }
     *     }
     *   }
     * ],
     * ```
     *
     * ```js
     * // Count results while preserving the default highlighting: get the default callback
     * // before you pass your own, and call it from yours
     * const searchPlugin = hot.getPlugin('search');
     * const defaultCallback = searchPlugin.getCallback();
     * let resultCount = 0;
     *
     * searchPlugin.query('He', (instance, row, col, data, testResult) => {
     *   defaultCallback(instance, row, col, data, testResult);
     *
     *   if (testResult) {
     *     resultCount += 1;
     *   }
     * });
     * ```
     */
    search: false,

    /**
     * The `searchInput` option configures whether the [`multiSelect`](@/guides/cell-types/multiselect-cell-type/multiselect-cell-type.md) editor's search input is visible.
     *
     * @since 17.0.0
     * @memberof Options#
     * @type {boolean}
     * @default true
     * @category Core
     * @configScope grid columns cells cell
     * @example
     * ```js
     * columns: [{
     *   type: 'multiselect',
     *   // hide the `multiSelect` editor's search input
     *   searchInput: false,
     * }],
     * ```
     */
    searchInput: true,

    /**
     * @description
     * The `selectionMode` option configures how [selection](@/guides/cell-features/selection/selection.md) works.
     *
     * You can set the `selectionMode` option to one of the following:
     *
     * | Setting      | Description                                                  |
     * | ------------ | ------------------------------------------------------------ |
     * | `'single'`   | Allow the user to select only one cell at a time.            |
     * | `'range'`    | Allow the user to select one range of cells at a time.       |
     * | `'multiple'` | Allow the user to select multiple ranges of cells at a time. |
     *
     * When `selectionMode` is set to `'single'`, copying with
     * [`fragmentSelection`](@/api/options.md#fragmentselection) enabled is limited to a single cell.
     *
     * Read more:
     * - [Selection: Selecting ranges](@/guides/cell-features/selection/selection.md#select-ranges)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {string}
     * @default 'multiple'
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // you can only select one cell at at a time
     * selectionMode: 'single',
     *
     * // you can select one range of cells at a time
     * selectionMode: 'range',
     *
     * // you can select multiple ranges of cells at a time
     * selectionMode: 'multiple',
     * ```
     */
    selectionMode: 'multiple',

    /**
     * The `selectionHandles` option enables draggable handles on the edges of a
     * [selection](@/guides/cell-features/selection/selection.md). When enabled, hovering over a
     * selected range shows a pill-shaped handle at the midpoint of each edge; dragging a handle
     * resizes that edge of the selection. This adjusts the selected area only – it does not move,
     * fill, or change any cell data.
     *
     * Handles are shown on desktop only and are hidden on any edge that is flush with the grid
     * boundary -- or that lands on a frozen-pane line ([`fixedRowsTop`](#fixedrowstop),
     * [`fixedRowsBottom`](#fixedrowsbottom), [`fixedColumnsStart`](#fixedcolumnsstart),
     * [`fixedColumnsEnd`](#fixedcolumnsend)). The option
     * has no effect when [`selectionMode`](#selectionmode) is `'single'`.
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     *
     * @since 18.1.0
     * @memberof Options#
     * @type {boolean}
     * @default false
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // enable draggable selection-edge handles
     * selectionHandles: true,
     * ```
     */
    selectionHandles: false,

    /**
     * The `sheetsBar` option configures the [`SheetsBar`](@/api/sheetsBar.md) plugin, which renders a tab bar
     * below the grid — or above it, with the `position` option — and lets the user
     * switch between the sheets of a multi-sheet workbook.
     *
     * You can set the `sheetsBar` option to one of the following:
     *
     * | Setting                          | Description                                                       |
     * | -------------------------------- | ------------------------------------------------------------------|
     * | `undefined` (default)            | Disable the `SheetsBar` plugin                                    |
     * | `false`                          | Disable the `SheetsBar` plugin                                    |
     * | `true`                           | Enable the [`SheetsBar`](@/api/sheetsBar.md) plugin                |
     *
     * ##### sheetsBar: Additional options
     *
     * If you set the `sheetsBar` option to an object, you can set the following `SheetsBar` plugin options:
     *
     * | Option        | Possible settings                                  | Description                                                                                 |
     * | ------------- | --------------------------------------------------- | --------------------------------------------------------------------------------------------- |
     * | `sheets`      | An array of `{ name, data, settings, tabMenu }` objects, or `null` | Defines the workbook. When omitted, the grid's own data becomes a single `Sheet1`. When omitted and the [`formulas`](#formulas) option's `engine` is a HyperFormula instance that holds sheets, the bar shows one tab per engine sheet instead, plus one tab for the grid's `data` when it is set. Like the [`data`](#data) option, the plugin writes into the array: renames, added and duplicated sheets, and removals. Tab order and [`updateSheetSettings()`](@/api/sheetsBar.md#updatesheetsettings) changes aren't written. Keep the array, its entries, and their `data` mutable and stable: the same array passed again keeps the workbook, while an array that describes other sheets rebuilds it. On a frozen array or entry, those changes are refused with a console warning |
     * | `activeSheet` | A number (default: `0`)                              | The position, within `sheets` (not in the tab order), of the sheet to activate on initialization. To switch sheets later, call [`setActiveSheet()`](@/api/sheetsBar.md#setactivesheet). With `sheetsBar: true`, which declares no `sheets`, it counts in the tab order |
     * | `controls`    | Boolean, or an object of booleans (default: `true`) | Shows or hides the bar's buttons. `false` hides both the **+** (add sheet) button and the all-sheets menu button. An object hides single buttons: `addSheet` (the **+** button) and `allSheets` (the all-sheets menu button). A key you leave out or set to `undefined` stays shown. A hidden button is also left out of the <kbd>**Tab**</kbd> order. The API methods, such as [`addSheet()`](@/api/sheetsBar.md#addsheet), still work. An invalid value is ignored with a console warning, and the previous value stays in force |
     * | `tabMenu`     | Boolean (default: `true`)                            | Controls the sheet menu on each tab (Rename, Duplicate, Delete, Move left, Move right) and the gestures that do the same: rename on double-click and reorder by drag. `false` removes the menu chevron and turns off the menu, the double-click rename, and the drag, so the tabs only switch sheets. To set it for one sheet, add `tabMenu` to that sheet's entry in `sheets`: the entry's value wins over this one. A copy of a sheet keeps its `tabMenu`. The [`readOnly`](#readonly) option doesn't change it. The API methods, such as [`renameSheet()`](@/api/sheetsBar.md#renamesheet), still work |
     * | `paging`      | Boolean (default: `true`)                            | Controls visibility of the tab-scrolling controls, shown when tabs overflow the bar's width    |
     * | `position`    | `'top'` \| `'bottom'` (default: `'bottom'`)          | The edge of the grid the bar renders on                                                        |
     * | `uiContainer` | An HTML element (default: `null`)                    | An element of your page to render the bar in, instead of the grid's edge. `position` and the [`layout`](#layout) option then don't apply to the bar. If not provided, the bar renders on the edge of the grid that `position` names |
     * | `animation`   | Boolean, or an object of booleans (default: `true`) | Turns the tab animations on or off. `false` makes every tab change instant. An object turns single animations off: `switch` (the active tab marker's slide), `add` (a new or duplicated tab's entrance), `remove` (a removed tab's exit and the tabs closing the gap), and `move` (the tabs sliding to new places after a move, and the tabs a drag pushes aside). A key you leave out or set to `undefined` stays on. Reduced motion and a theme with `--ht-table-transition: 0s` make every tab change instant whatever this option says. The hover color fade is CSS only and is not affected. An invalid value is ignored with a console warning, and the previous value stays in force |
     *
     * Read more:
     * - [Plugins: `SheetsBar`](@/api/sheetsBar.md)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @since 19.0.0
     * @memberof Options#
     * @type {boolean|object}
     * @default undefined
     * @category SheetsBar
     * @configScope grid
     *
     * @example
     * ```js
     * // enable the `SheetsBar` plugin
     * sheetsBar: true,
     *
     * // or, with a predefined workbook
     * sheetsBar: {
     *   sheets: [
     *     { name: 'Budget', data: [['Item', 'Cost'], ['Rent', 1200]] },
     *     { name: 'Notes', data: [['Draft']] },
     *   ],
     *   activeSheet: 0,
     * },
     *
     * // hide the add-sheet button, keep the all-sheets menu button
     * sheetsBar: {
     *   controls: { addSheet: false },
     * },
     *
     * // animate every tab change (the default)
     * sheetsBar: {
     *   animation: true,
     * },
     *
     * // make every tab change instant
     * sheetsBar: {
     *   animation: false,
     * },
     *
     * // a read-only workbook: tabs switch sheets, with no menu, rename, or reorder
     * sheetsBar: {
     *   controls: false,
     *   tabMenu: false,
     * },
     *
     * // lock one sheet's tab only
     * sheetsBar: {
     *   sheets: [
     *     { name: 'Summary', data: summaryData, tabMenu: false },
     *     { name: 'Draft', data: draftData },
     *   ],
     * },
     *
     * // keep the tab animations, except the slide after a move
     * sheetsBar: {
     *   animation: { switch: true, add: true, remove: true, move: false },
     * },
     * ```
     */
    sheetsBar: undefined,

    /**
     * The `moveCells` option lets you move a [selection](@/guides/cell-features/selection/selection.md) by
     * dragging its edge. When enabled, hovering the border of a selected cell range shows a grab cursor;
     * dragging the border moves the block's data (values, the [`className`](#classname) cell meta, and – with the
     * [`formulas`](@/api/options.md#formulas) plugin – adjusted formula references) to the new location.
     * Other cell meta (for example [`numericFormat`](#numericformat) or [`readOnly`](#readonly)) stays at the
     * source cells.
     * Hold <kbd>Ctrl</kbd>/<kbd>Cmd</kbd> during the drag to copy instead of move.
     *
     * The move applies to a single contiguous cell range only. It has no effect on full-row, full-column,
     * select-all, or multiple selections, the range may span at most 100,000 cells, and the source and
     * target must stay within the grid. Neither the target nor
     * the source may overlap read-only cells, because a move has to clear the source — a copy leaves the
     * source in place, so a read-only source cell blocks a move but not a copy.
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     *
     * @since 18.1.0
     * @memberof Options#
     * @type {boolean}
     * @default false
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // enable drag-to-move for selections
     * moveCells: true,
     * ```
     */
    moveCells: false,

    /**
     * The `selectOptions` option configures options that the end user can choose from in [`select`](@/guides/cell-types/select-cell-type/select-cell-type.md) cells.
     *
     * You can set the `selectOptions` option to one of the following:
     *
     * | Setting                         | Description                                                                   |
     * | ------------------------------- | ----------------------------------------------------------------------------- |
     * | An array of strings             | Each string is one option's value and label                                   |
     * | An object with key-string pairs | - Each key is one option's value<br>- The key's string is that option's label |
     * | A function                      | A function that returns an object with key-string pairs                       |
     *
     * Read more:
     * - [Select cell type](@/guides/cell-types/select-cell-type/select-cell-type.md)
     *
     * @memberof Options#
     * @type {string[]|object|Function}
     * @default undefined
     * @category Core
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * columns: [
     *   {
     *     // set the `type` of each cell in this column to `select`
     *     type: 'select',
     *     // set the first option's value and label to `A`
     *     // set the second option's value and label to `B`
     *     // set the third option's value and label to `C`
     *     selectOptions: ['A', 'B', 'C'],
     *   },
     *   {
     *     // set the `type` of each cell in this column to `select`
     *     type: 'select',
     *     selectOptions: {
     *       // set the first option's value to `value1` and label to `Label 1`
     *       value1: 'Label 1',
     *       // set the second option's value to `value2` and label to `Label 2`
     *       value2: 'Label 2',
     *       // set the third option's value to `value3` and label to `Label 3`
     *       value3: 'Label 3',
     *     },
     *   },
     *   {
     *     // set the `type` of each cell in this column to `select`
     *     type: 'select',
     *     // set `selectOption` to a function that returns available options as an object
     *     selectOptions(visualRow, visualColumn, prop) {
     *       return {
     *         value1: 'Label 1',
     *         value2: 'Label 2',
     *         value3: 'Label 3',
     *       };
     *   },
     * ],
     * ```
     */
    selectOptions: undefined,

    /**
     * @description
     * The `skipColumnOnPaste` option determines whether you can paste data into a given column.
     *
     * You can only apply the `skipColumnOnPaste` option to an entire column, using the [`columns`](#columns) option. This option is not supported for the global table level settings.
     *
     * You can set the `skipColumnOnPaste` option to one of the following:
     *
     * | Setting           | Description                                                                                           |
     * | ----------------- | ----------------------------------------------------------------------------------------------------- |
     * | `false` (default) | Enable pasting data into this column                                                                  |
     * | `true`            | - Disable pasting data into this column<br>- On pasting, paste data into the next column to the right |
     *
     * Read more:
     * - [Setting options: Setting column options](@/guides/configuration/configuration-options/configuration-options.md#set-column-options)
     *
     * @memberof Options#
     * @type {boolean}
     * @default false
     * @category Core
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * columns: [
     *   {
     *     // disable pasting data into this column
     *     skipColumnOnPaste: true
     *   }
     * ],
     * ```
     */
    skipColumnOnPaste: false,

    /**
     * @description
     *
     * The `skipRowOnPaste` option determines whether you can paste data into a given row.
     *
     * You can only apply the `skipRowOnPaste` option to an entire row, using the [`cells`](#cells) option. This option is not supported for the global table level settings.
     *
     * You can set the `skipRowOnPaste` option to one of the following:
     *
     * | Setting           | Description                                                                         |
     * | ----------------- | ----------------------------------------------------------------------------------- |
     * | `false` (default) | Enable pasting data into this row                                                   |
     * | `true`            | - Disable pasting data into this row<br>- On pasting, paste data into the row below |
     *
     * Read more:
     * - [Setting options: Setting row options](@/guides/configuration/configuration-options/configuration-options.md#set-row-options)
     *
     * @memberof Options#
     * @type {boolean}
     * @default false
     * @category Core
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * cells(row, column) {
     *  const cellProperties = {};
     *
     *  // disable pasting data into row 1
     *  if (row === 1) {
     *    cellProperties.skipRowOnPaste = true;
     *  }
     *
     *  return cellProperties;
     * }
     * ```
     */
    skipRowOnPaste: false,

    /**
     * The `sortByRelevance` option configures whether [`autocomplete`](@/guides/cell-types/autocomplete-cell-type/autocomplete-cell-type.md) cells'
     * lists are sorted in the same order as provided in the [`source`](#source) option.
     *
     * You can set the `sortByRelevance` option to one of the following:
     *
     * | Setting          | Description                                                                  |
     * | ---------------- | ---------------------------------------------------------------------------- |
     * | `true` (default) | Sort options in the same order as provided in the [`source`](#source) option |
     * | `false`          | Sort options alphabetically                                                  |
     *
     * Read more:
     * - [`source`](#source)
     * - [Autocomplete cell type](@/guides/cell-types/autocomplete-cell-type/autocomplete-cell-type.md)
     *
     * @memberof Options#
     * @type {boolean}
     * @default true
     * @category Core
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * columns: [{
     *   // set the `type` of each cell in this column to `autocomplete`
     *   type: 'autocomplete',
     *   // set options available in every `autocomplete` cell of this column
     *   source: ['D', 'C', 'B', 'A'],
     *   // sort the `autocomplete` option in this order: D, C, B, A
     *   sortByRelevance: true
     * }],
     * ```
     */
    sortByRelevance: true,

    /**
     * The `sourceSortFunction` option sets a function to sort the options available in [`multiSelect`](@/guides/cell-types/multiselect-cell-type/multiselect-cell-type.md)-typed cells.
     *
     * @since 17.0.0
     * @memberof Options#
     * @type {Function}
     * @default undefined
     * @category Core
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * columns: [{
     *   // set the `type` of each cell in this column to `multiSelect`
     *   type: 'multiselect',
     *   // set options available in every `multiSelect` cell of this column
     *   source: ['A', 'B', 'C', 'D'],
     *   // sort the `multiSelect` options in this order: D, C, B, A
     *   sourceSortFunction: (entries) => {
     *     return entries.sort((a, b) => b.localeCompare(a));
     *   }
     * }],
     * ```
     */
    sourceSortFunction: undefined,

    /**
     * The `source` option sets options available in [`autocomplete`](@/guides/cell-types/autocomplete-cell-type/autocomplete-cell-type.md)
     * and [`dropdown`](@/guides/cell-types/dropdown-cell-type/dropdown-cell-type.md) cells.
     *
     * You can set the `source` option to one of the following:
     *
     * - An array of string values
     * - An array of objects with `key` and `value` properties
     * - A function
     *
     * Handsontable calls a `source` function with the cell properties object as `this`, so the function
     * can read `this.row` and `this.col` (physical indexes), `this.visualRow` and `this.visualCol` (visual
     * indexes), and `this.instance`. To read them, use a regular function or a method: an arrow function
     * has no `this` of its own.
     *
     * Note: When defining the `source` option as an array of objects with `key` and `value` properties, the data format for that cell
     * needs to be an object with `key` and `value` properties as well.
     *
     * Note: The `value` property can be an object. Use the [`sourceLabel`](#sourceLabel) option to tell the cell which text to display
     * for it. The cell then stores the whole `source` entry, so the object reaches your data unchanged.
     *
     * Note: When `source` is a function, Handsontable ignores a response that arrives after the editor closed - including
     * a close you may not notice, such as scrolling the edited cell out of view - and it ignores a response that a newer
     * query has superseded, which happens as you type. Call the callback whenever the request completes, even late.
     *
     * Read more:
     * - [Autocomplete cell type](@/guides/cell-types/autocomplete-cell-type/autocomplete-cell-type.md)
     * - [Dropdown cell type](@/guides/cell-types/dropdown-cell-type/dropdown-cell-type.md)
     * - [`strict`](#strict)
     * - [`allowHtml`](#allowHtml)
     * - [`filter`](#filter)
     * - [`sortByRelevance`](#sortByRelevance)
     * - [`sourceLabel`](#sourceLabel)
     *
     * @memberof Options#
     * @type {Array|Function}
     * @default undefined
     * @category Core
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * // set `source` to an array of string values
     * columns: [{
     *   // set the `type` of each cell in this column to `autocomplete`
     *   type: 'autocomplete',
     *   // set options available in every `autocomplete` cell of this column
     *   source: ['A', 'B', 'C', 'D']
     * }],
     *
     * // set `source` to an array of objects with `key` and `value` properties
     * columns: [{
     *   // set the `type` of each cell in this column to `autocomplete`
     *   type: 'autocomplete',
     *   // set options available in every `autocomplete` cell of this column
     *   source: [{
     *     key: 'A',
     *     value: 'Label A'
     *   }, {
     *     key: 'B',
     *     value: 'Label B'
     *   }]
     * }],
     *
     * // set `source` to a function
     * columns: [{
     *   // set the `type` of each cell in this column to `autocomplete`
     *   type: 'autocomplete',
     *   // for every `autocomplete` cell in this column, fetch data from an external source
     *   source(query, callback) {
     *     fetch('https://example.com/query?q=' + query, function(response) {
     *       callback(response.items);
     *     })
     *   }
     * }],
     * ```
     */
    source: undefined,

    /**
     * The `sourceLabel` option sets the text that [`autocomplete`](@/guides/cell-types/autocomplete-cell-type/autocomplete-cell-type.md)
     * and [`dropdown`](@/guides/cell-types/dropdown-cell-type/dropdown-cell-type.md) cells display for a [`source`](#source) entry
     * whose `value` is an object.
     *
     * You can set the `sourceLabel` option to one of the following:
     *
     * | Setting            | Description                                                                         |
     * | ------------------ | ----------------------------------------------------------------------------------- |
     * | `undefined`        | (Default) Display the `value` as it is                                              |
     * | A string           | Display the property of the `value` object at that path, for example `'name'`, `'address.city'`, or `'aliases.0'` |
     * | A function         | Display what the function returns. The function receives the `value` object         |
     *
     * The label is used everywhere the cell shows text: in the cell, in the list of options, when you type to filter
     * the options, and when you paste. The cell itself stores the whole `source` entry, including the `value` object.
     * To change an entry, replace it in `source` and in the cells that hold it, instead of changing the object in place:
     * depending on how the value was written, a cell holds either the `source` entry itself or a plain-object copy of it.
     *
     * Each entry needs a unique label: if two entries display the same label, picking or pasting that label stores the first of them.
     * An entry whose label resolves to nothing, for example a missing property, isn't listed as an option.
     *
     * The `sourceLabel` option affects only a `value` that is an object. A string or number `value` is displayed as it is.
     * With [`sortByRelevance`](#sortByRelevance) set to `false`, a `source` that holds an object `value` is sorted by the labels.
     *
     * Read more:
     * - [Autocomplete cell type](@/guides/cell-types/autocomplete-cell-type/autocomplete-cell-type.md)
     * - [Dropdown cell type](@/guides/cell-types/dropdown-cell-type/dropdown-cell-type.md)
     * - [`source`](#source)
     *
     * @memberof Options#
     * @type {string|Function}
     * @default undefined
     * @category Core
     * @since 19.0.0
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * columns: [{
     *   type: 'dropdown',
     *   source: [
     *     { key: 'US', value: { name: 'United States', currency: 'USD' } },
     *     { key: 'PL', value: { name: 'Poland', currency: 'PLN' } },
     *   ],
     *   // display the `name` property of each `value` object
     *   sourceLabel: 'name',
     * }],
     *
     * columns: [{
     *   type: 'dropdown',
     *   source: [
     *     { key: 'US', value: { name: 'United States', currency: 'USD' } },
     *     { key: 'PL', value: { name: 'Poland', currency: 'PLN' } },
     *   ],
     *   // build the label from several properties
     *   sourceLabel: value => `${value.name} (${value.currency})`,
     * }],
     * ```
     */
    sourceLabel: undefined,

    /**
     * @description
     * If the [`data`](#data) option is not set, the `startCols` option sets the initial number of empty columns.
     *
     * The `startCols` option works only in Handsontable's constructor and only when [`data`](#data) is not provided.
     *
     * ::: tip
     * When [`minSpareCols`](#minSpareCols) is set alongside `startCols`, the `startCols` columns count toward the
     * minimum number of spare columns. As a result, the total initial column count will be the maximum of
     * `startCols` and `minSpareCols`.
     * :::
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {number}
     * @default 5
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // start with 15 empty columns
     * startCols: 15,
     * ```
     */
    startCols: 5,

    /**
     * @description
     * If the [`data`](#data) option is not set, the `startRows` option sets the initial number of empty rows.
     *
     * The `startRows` option works only in Handsontable's constructor and only when [`data`](#data) is not provided.
     *
     * ::: tip
     * When [`minSpareRows`](#minSpareRows) is set alongside `startRows`, the `startRows` rows count toward the
     * minimum number of spare rows. As a result, the total initial row count will be the maximum of
     * `startRows` and `minSpareRows`.
     * :::
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {number}
     * @default 5
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // start with 15 empty rows
     * startRows: 15,
     * ```
     */
    startRows: 5,

    /**
     * @description
     * The `stretchH` option determines what happens when the declared grid width
     * is different from the calculated sum of all column widths.
     *
     * You can set the `stretchH` option to one of the following:
     *
     * | Setting            | Description                                                       |
     * | ------------------ | ----------------------------------------------------------------- |
     * | `'none'` (default) | Don't fit the grid to the container (disable column stretching)   |
     * | `'last'`           | Fit the grid to the container, by stretching only the last column |
     * | `'all'`            | Fit the grid to the container, by stretching all columns evenly   |
     *
     * Read more:
     * - [Column width: Column stretching](@/guides/columns/column-width/column-width.md#column-stretching)
     * - [Column width: Column stretching and manual resizing](@/guides/columns/column-width/column-width.md#column-stretching-and-manual-resizing)
     *
     * When used with [`manualColumnResize`](#manualcolumnresize), columns that have a width set
     * through pre-defined manual sizes are excluded from stretching. Only the remaining columns
     * are stretched to fill the container.
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {string}
     * @default 'none'
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // fit the grid to the container
     * // by stretching all columns evenly
     * stretchH: 'all',
     * ```
     */
    stretchH: 'none',

    /**
     * The `strict` option configures the behavior of [`autocomplete`](@/guides/cell-types/autocomplete-cell-type/autocomplete-cell-type.md) cells.
     *
     * You can set the `strict` option to one of the following:
     *
     * | Setting | Mode                                                                                          | Description                                                                                |
     * | ------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
     * | `true`  | [Strict mode](@/guides/cell-types/autocomplete-cell-type/autocomplete-cell-type.md#autocomplete-strict-mode)         | The end user:<br>- Can only choose one of suggested values<br>- Can't enter a custom value |
     * | `false` | [Flexible mode](@/guides/cell-types/autocomplete-cell-type/autocomplete-cell-type.md#autocomplete-flexible-mode)     | The end user:<br>- Can choose one of suggested values<br>- Can enter a custom value        |
     *
     * The [`dropdown`](@/guides/cell-types/dropdown-cell-type/dropdown-cell-type.md) cell type always runs in strict mode, so it ignores `strict: false`.
     *
     * This option can be set at any level of the [cascading configuration](@/guides/configuration/configuration-options/configuration-options.md#cascading-configuration):
     * the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options), the [`columns`](#columns) level, the [`cells`](#cells) level, and the [`cell`](#cell) level.
     *
     * Read more:
     * - [Autocomplete cell type](@/guides/cell-types/autocomplete-cell-type/autocomplete-cell-type.md)
     * - [`source`](#source)
     *
     * @memberof Options#
     * @type {boolean}
     * @default undefined
     * @category Core
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * columns: [
     *   {
     *   // set the `type` of each cell in this column to `autocomplete`
     *   type: 'autocomplete',
     *   // set options available in every `autocomplete` cell of this column
     *   source: ['A', 'B', 'C'],
     *   // values entered must match `A`, `B`, or `C`
     *   strict: true
     *   },
     * ],
     * ```
     */
    strict: undefined,

    /**
     * The `tableClassName` option lets you add CSS class names
     * to every Handsontable instance inside the `container` element.
     *
     * You can set the `tableClassName` option to one of the following:
     *
     * | Setting             | Description                                                                                |
     * | ------------------- | ------------------------------------------------------------------------------------------ |
     * | A string            | Add a single CSS class name to every Handsontable instance inside the `container` element  |
     * | An array of strings | Add multiple CSS class names to every Handsontable instance inside the `container` element |
     *
     * Read more:
     * - [`currentRowClassName`](#currentRowClassName)
     * - [`currentColClassName`](#currentColClassName)
     * - [`currentHeaderClassName`](#currentHeaderClassName)
     * - [`activeHeaderClassName`](#activeHeaderClassName)
     * - [`invalidCellClassName`](#invalidCellClassName)
     * - [`placeholderCellClassName`](#placeholderCellClassName)
     * - [`readOnlyCellClassName`](#readOnlyCellClassName)
     * - [`noWordWrapClassName`](#noWordWrapClassName)
     * - [`commentedCellClassName`](#commentedCellClassName)
     * - [`className`](#className)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {string|string[]}
     * @default undefined
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // add a `your-class-name` CSS class name
     * // to every Handsontable instance inside the `container` element
     * tableClassName: 'your-class-name',
     *
     * // add `first-class-name` and `second-class-name` CSS class names
     * // to every Handsontable instance inside the `container` element
     * tableClassName: ['first-class-name', 'second-class-name'],
     * ```
     */
    tableClassName: undefined,

    /**
     * The `textEllipsis` option configures whether the text content in the cells should be truncated with an ellipsis (three dots), either on one line or after a number of lines. Support for a number was added in 19.0.0.
     *
     * You can set the `textEllipsis` option to one of the following:
     *
     * | Setting                    | Description                                                                |
     * | -------------------------- | -------------------------------------------------------------------------- |
     * | `false` (default)          | Don't truncate text content with an ellipsis                               |
     * | `true`                     | Keep text content on one line and truncate it with an ellipsis             |
     * | A number, `2` or greater   | Wrap text content and truncate it with an ellipsis after that many lines  |
     *
     * A number of `1` works like `true`. A number that is not a positive integer (such as `0`, `-1`, or `2.5`)
     * works like `false`.
     *
     * A number works in cells whose renderer writes plain text through the built-in `textRenderer`.
     * That covers the `text`, `numeric`, `date`, `time`, `intl-date`, `intl-datetime`, `intl-time`, `select`,
     * `autocomplete`, `dropdown`, and `handsontable` cell types, and any custom renderer that calls
     * `textRenderer`. Renderers that draw their own markup, such as the `html` and `password` renderers (and
     * the `autocomplete` renderer with `allowHtml: true`), can't clamp: for them a number works like `true`,
     * and the text stays on one line with an ellipsis.
     *
     * Truncation only changes how the text looks. The full text stays in the cell's DOM, in
     * [`getData()`](@/api/core.md#getdata), and in copied data. The grid shows no tooltip with the full text.
     *
     * The [`wordWrap`](#wordwrap) option set to `false` takes precedence over a number: the text stays on
     * one line and ends with an ellipsis.
     *
     * A row grows up to the given number of lines, so the clamped text stays readable.
     *
     * ::: tip
     * The `autocomplete`, `dropdown`, and `handsontable` cell types default this option to `true`, so a
     * long value stays on one line and truncates with an ellipsis, clear of the dropdown arrow. To
     * restore wrapping, set `textEllipsis: false` on the column that declares the type (or in `cells` /
     * `setCellMeta`). To show a number of lines in them, set the number there too. A grid-level `textEllipsis`
     * does not reach these columns, because the cell type's own value wins over the grid level. This changed in
     * 19.0.0.
     * :::
     *
     * @since 16.0.0
     * @memberof Options#
     * @type {boolean|number}
     * @default false
     * @category Core
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * columns: [
     *   {
     *     // truncate text content with an ellipsis
     *     textEllipsis: true,
     *   },
     *   {
     *     // wrap text content and truncate it with an ellipsis after 3 lines
     *     textEllipsis: 3,
     *   },
     *   {
     *     // don't truncate text content with an ellipsis
     *     textEllipsis: false,
     *   }
     * ],
     * ```
     */
    textEllipsis: false,

    /**
     * The `themeName` option allows enabling a theme by that name.
     *
     * Read more:
     * - [Themes](@/guides/styling/themes/themes.md)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {string|undefined}
     * @default undefined
     * @category Core
     * @configScope grid
     * @since 15.0.0
     *
     * @example
     * ```js
     * themeName: 'ht-theme-name',
     * ```
     */
    themeName: undefined,

    /**
     * The `theme` option configures the visual theme for your Handsontable instance.
     *
     * You can set the `theme` option to one of the following:
     *
     * | Setting                               | Description                                                                           |
     * | ------------------------------------- | ------------------------------------------------------------------------------------- |
     * | `undefined` (default)                 | Don't apply any theme and use the default main theme                                  |
     * | A string (e.g., `'ht-theme-horizon'`) | Apply a registered theme by name (required to import CSS file)                        |
     * | A plain theme config object           | Apply a theme with default settings (import and pass the config, e.g. `horizonTheme`) |
     * | A `ThemeBuilder` object               | Apply a theme with runtime configuration (recommended)                                |
     *
     * When using a `ThemeBuilder` object, you can configure the theme at runtime using these methods:
     *
     * | Method                           | Description                                                                                |
     * | -------------------------------- | ------------------------------------------------------------------------------------------ |
     * | `setColorScheme(mode)`           | Sets the color scheme: `'light'`, `'dark'`, or `'auto'` (default: `'auto'`)                |
     * | `setDensityType(type)`           | Sets the row density: `'compact'`, `'default'`, or `'comfortable'` (default: `'default'`)  |
     * | `params(paramsObject)`           | Sets custom theme parameters e.g. `icons`, `colors`, `tokens`                              |
     *
     * Read more:
     * - [Themes](@/guides/styling/themes/themes.md)
     * - [`themeName`](#themeName)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {ThemeBuilder|object|string|undefined}
     * @default undefined
     * @category Core
     * @configScope grid
     * @since 17.0.0
     *
     * @example
     * ```js
     * // Enable a theme by class name (requires loading the theme CSS)
     * theme: 'ht-theme-horizon',
     * ```
     * @example
     * ```js
     * // Pass a plain theme config object
     * import { horizonTheme } from 'handsontable/themes';
     *
     * const hot = new Handsontable(container, {
     *   theme: horizonTheme,
     * });
     * ```
     *
     * @example
     * ```js
     * // Pass a ThemeBuilder object (for customization before initialization)
     * import { horizonTheme, registerTheme } from 'handsontable/themes';
     *
     * const theme = registerTheme(horizonTheme)
     *   .setColorScheme('dark')
     *   .setDensityType('compact')
     *   .params({
     *     tokens: {
     *       fontSize: '14px',
     *       iconSize: 'size_5',
     *       borderColor: ['colors.palette.100', 'colors.palette.800'],
     *     },
     *   });
     *
     * const hot = new Handsontable(container, {
     *   theme,
     * });
     * ```
     */
    theme: undefined,

    /**
     * The `colorScheme` option sets the color scheme of the grid without declaring a theme.
     *
     * You can set it to one of the following:
     *
     * | Setting               | Description                                                     |
     * | --------------------- | --------------------------------------------------------------- |
     * | `undefined` (default) | Use the color scheme of the current theme                        |
     * | `'light'`             | Always render the light color scheme                             |
     * | `'dark'`              | Always render the dark color scheme                              |
     * | `'auto'`              | Follow the color scheme of the operating system                  |
     *
     * The option is a per-instance override. It applies on top of the current theme, so the theme
     * itself stays unchanged and other grids that use the same theme keep their own color scheme.
     * You can change it at runtime with [`updateSettings()`](@/api/core.md#updatesettings).
     *
     * The option requires the theme engine, so it has no effect when the theme comes from a CSS
     * class name (the [`theme`](#theme) option set to a string, or an `ht-theme-*` class on the
     * container element). In that case, use the theme's dark class name instead.
     *
     * An unsupported value is ignored with a console warning rather than throwing.
     *
     * Read more:
     * - [Themes](@/guides/styling/themes/themes.md)
     * - [`density`](#density)
     * - [`theme`](#theme)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {string|undefined}
     * @default undefined
     * @category Core
     * @configScope grid
     * @since 18.1.0
     *
     * @example
     * ```js
     * // Render the grid in dark mode, without declaring a theme
     * const hot = new Handsontable(container, {
     *   colorScheme: 'dark',
     * });
     * ```
     * @example
     * ```js
     * // Switch the color scheme at runtime
     * hot.updateSettings({
     *   colorScheme: 'auto',
     * });
     * ```
     */
    colorScheme: undefined,

    /**
     * The `density` option sets the amount of white space inside the grid without declaring a theme.
     *
     * You can set it to one of the following:
     *
     * | Setting               | Description                                              |
     * | --------------------- | -------------------------------------------------------- |
     * | `undefined` (default) | Use the density of the current theme                     |
     * | `'default'`           | Standard spacing                                         |
     * | `'compact'`           | Tighter spacing, fits more rows on the screen            |
     * | `'comfortable'`       | Looser spacing, easier to read and to tap                |
     *
     * The option is a per-instance override. It applies on top of the current theme, so the theme
     * itself stays unchanged and other grids that use the same theme keep their own density.
     * You can change it at runtime with [`updateSettings()`](@/api/core.md#updatesettings).
     *
     * The option requires the theme engine, so it has no effect when the theme comes from a CSS
     * class name (the [`theme`](#theme) option set to a string, or an `ht-theme-*` class on the
     * container element).
     *
     * An unsupported value is ignored with a console warning rather than throwing.
     *
     * Read more:
     * - [Themes](@/guides/styling/themes/themes.md)
     * - [`colorScheme`](#colorScheme)
     * - [`theme`](#theme)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {string|undefined}
     * @default undefined
     * @category Core
     * @configScope grid
     * @since 18.1.0
     *
     * @example
     * ```js
     * // Render the grid with tighter spacing, without declaring a theme
     * const hot = new Handsontable(container, {
     *   density: 'compact',
     * });
     * ```
     * @example
     * ```js
     * // Change the density at runtime
     * hot.updateSettings({
     *   density: 'comfortable',
     * });
     * ```
     */
    density: undefined,

    /**
     * The `injectCoreCss` option controls whether Handsontable injects its core CSS into the document.
     *
     * You can set the `injectCoreCss` option to one of the following:
     *
     * | Setting            | Description                                                                                                      |
     * | ------------------ | ---------------------------------------------------------------------------------------------------------------- |
     * | `true` (default)   | Inject core styles into the document head                                                                        |
     * | `false`            | Do not inject core styles (use when you load CSS yourself, e.g. `import 'handsontable/styles/handsontable.css'`) |
     *
     * Handsontable reads this option once, when it creates the grid. Changing it with
     * [`updateSettings()`](@/api/core.md#updatesettings) has no effect.
     *
     * Grids that Handsontable builds inside a grid follow the grid's setting. These include the lists of the
     * `autocomplete`, `dropdown`, and `handsontable` editors, the context menu, the dropdown menu, and the
     * [`Filters`](@/api/filters.md) menus. With `false`, none of them injects the core styles. A menu that renders
     * into another document through the `uiContainer` option injects them there only when the grid injects them.
     *
     * Read more:
     * - [Themes](@/guides/styling/themes/themes.md)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {boolean}
     * @default true
     * @category Core
     * @configScope grid
     * @since 17.0.0
     *
     * @example
     * ```js
     * // inject core CSS (default)
     * injectCoreCss: true,
     *
     * // skip injection when you load Handsontable CSS yourself
     * injectCoreCss: false,
     * ```
     */
    injectCoreCss: true,

    /**
     * The `tabMoves` option configures the action of the <kbd>**Tab**</kbd> key.
     *
     * You can set the `tabMoves` option to an object with the following properties
     * (or to a function that returns such an object):
     *
     * | Property | Type   | Description                                                                                                                                              |
     * | -------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
     * | `row`    | Number | - On pressing <kbd>**Tab**</kbd>, move selection `row` rows down<br>- On pressing <kbd>**Shift**</kbd>+<kbd>**Tab**</kbd>, move selection `row` rows up              |
     * | `col`    | Number | - On pressing <kbd>**Tab**</kbd>, move selection `col` columns right<br>- On pressing <kbd>**Shift**</kbd>+<kbd>**Tab**</kbd>, move selection `col` columns left     |
     *
     * When <kbd>**Tab**</kbd> moves the selection past the grid's edge, the focus leaves the grid. This works
     * for a move across columns and for a move down or up only (`{ row: 1, col: 0 }`). With
     * [`autoWrapRow`](#autowraprow) or [`autoWrapCol`](#autowrapcol) on, the selection wraps instead, and
     * <kbd>**Tab**</kbd> leaves the grid from the last cell (<kbd>**Shift**</kbd>+<kbd>**Tab**</kbd>: from the first cell).
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {object|Function}
     * @default {row: 0, col: 1}
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // on pressing Tab, move selection 2 rows down and 2 columns right
     * // on pressing Shift+Tab, move selection 2 rows up and 2 columns left
     * tabMoves: {row: 2, col: 2},
     *
     * // the same setting, as a function
     * // `event` is a DOM Event object received on pressing Tab
     * // you can use it to check whether the user pressed Tab or Shift+Tab
     * tabMoves(event) {
     *   return {row: 2, col: 2};
     * },
     * ```
     */
    tabMoves: { row: 0, col: 1 },

    /**
     * @description
     * The `title` option configures [column header](@/guides/columns/column-header/column-header.md) names.
     *
     * You can set the `title` option to a string.
     *
     * To set the labels of all column headers at once, use the [`colHeaders`](#colheaders) option.
     *
     * Read more:
     * - [Column header](@/guides/columns/column-header/column-header.md)
     * - [`colHeaders`](#colheaders)
     * - [`columns`](#columns)
     *
     * This option can only be set at the [`columns`](#columns) level.
     * It has no effect when set at the grid level, or in the [`cells`](#cells) or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {string}
     * @default undefined
     * @category Core
     * @configScope columns
     *
     * @example
     * ```js
     * columns: [
     *   {
     *     // set the first column header name to `First name`
     *     title: 'First name',
     *     type: 'text',
     *   },
     *   {
     *     // set the second column header name to `Last name`
     *     title: 'Last name',
     *     type: 'text',
     *   }
     * ],
     * ```
     */
    title: undefined,

    /**
     * The `trimDropdown` option configures the width of the [`autocomplete`](@/guides/cell-types/autocomplete-cell-type/autocomplete-cell-type.md)
     * and [`dropdown`](@/guides/cell-types/dropdown-cell-type/dropdown-cell-type.md) lists.
     *
     * When set to `true` (default), the list is trimmed to match the width of the edited cell,
     * which can truncate long option labels. When set to `false`, the list expands to fit its
     * longest option – it can grow wider than the cell, but never narrower.
     *
     * You can set the `trimDropdown` option to one of the following:
     *
     * | Setting          | Description                                                                     |
     * | ---------------- | ------------------------------------------------------------------------------- |
     * | `true` (default) | Make the dropdown/autocomplete list's width the same as the edited cell's width |
     * | `false`          | Expand the list to its content, but keep it at least as wide as the edited cell |
     *
     * This option can be set at any level of the [cascading configuration](@/guides/configuration/configuration-options/configuration-options.md#cascading-configuration):
     * the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options), the [`columns`](#columns) level, the [`cells`](#cells) level, and the [`cell`](#cell) level.
     *
     * Read more:
     * - [Autocomplete cell type](@/guides/cell-types/autocomplete-cell-type/autocomplete-cell-type.md)
     * - [Dropdown cell type](@/guides/cell-types/dropdown-cell-type/dropdown-cell-type.md)
     *
     * @memberof Options#
     * @type {boolean}
     * @default true
     * @category Core
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * columns: [
     *   {
     *     type: 'autocomplete',
     *     // for each cell of this column
     *     // make the `autocomplete` list's width the same as the edited cell's width
     *     trimDropdown: true,
     *   },
     *   {
     *     type: 'dropdown',
     *     // for each cell of this column
     *     // scale the `dropdown` list's width to the list's content
     *     trimDropdown: false,
     *   }
     * ],
     * ```
     */
    trimDropdown: true,

    /**
     * @description
     * The `trimRows` option configures the [`TrimRows`](@/api/trimRows.md) plugin.
     *
     * You can set the `trimRows` option to one of the following:
     *
     * | Setting                          | Description                                                                                   |
     * | -------------------------------- | --------------------------------------------------------------------------------------------- |
     * | `false`                          | Disable the [`TrimRows`](@/api/trimRows.md) plugin                                            |
     * | `true`                           | Enable the [`TrimRows`](@/api/trimRows.md) plugin                                             |
     * | An array of physical row indexes | - Enable the [`TrimRows`](@/api/trimRows.md) plugin<br>- Trim selected rows at initialization |
     *
     * Read more:
     * - [Plugins: `TrimRows`](@/api/trimRows.md)
     * - [Row trimming](@/guides/rows/row-trimming/row-trimming.md)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {boolean|number[]}
     * @default undefined
     * @category TrimRows
     * @configScope grid
     *
     * @example
     * ```js
     * // enable the `TrimRows` plugin
     * trimRows: true,
     *
     * // enable the `TrimRows` plugin
     * // at Handsontable's initialization, trim rows 5, 10, and 15
     * trimRows: [5, 10, 15],
     * ```
     */
    trimRows: undefined,

    /**
     * The `trimWhitespace` option configures automatic whitespace removal. This option
     * affects the cell renderer and the cell editor.
     *
     * You can set the `trimWhitespace` option to one of the following:
     *
     * | Setting          | Description                                                     |
     * | ---------------- | --------------------------------------------------------------- |
     * | `true` (default) | Remove whitespace at the beginning and at the end of each cell |
     * | `false`          | Don't remove whitespace                                         |
     *
     * @memberof Options#
     * @type {boolean}
     * @default true
     * @category Core
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * columns: [
     *   {
     *     // don't remove whitespace
     *     // from any cell of this column
     *     trimWhitespace: false
     *   }
     * ]
     * ```
     */
    trimWhitespace: true,

    /**
     * @description
     * The `type` option lets you set the [`renderer`](#renderer), [`editor`](#editor), and [`validator`](#validator)
     * options all at once, by selecting a [cell type](@/guides/cell-types/cell-type/cell-type.md).
     *
     * You can set the `type` option to one of the following:
     *
     * | Cell type                                                         | Renderer, editor & validator                                                                                                                                                                                                                       |
     * | ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
     * | A [custom cell type](@/guides/cell-types/cell-type/cell-type.md)            | Renderer: your [custom cell renderer](@/guides/cell-functions/cell-renderer/cell-renderer.md)<br>Editor: your [custom cell editor](@/guides/cell-functions/cell-editor/cell-editor.md)<br>Validator: your [custom cell validator](@/guides/cell-functions/cell-validator/cell-validator.md) |
     * | [`'autocomplete'`](@/guides/cell-types/autocomplete-cell-type/autocomplete-cell-type.md) | Renderer: `AutocompleteRenderer`<br>Editor: `AutocompleteEditor`<br>Validator: `AutocompleteValidator`                                                                         |
     * | [`'checkbox'`](@/guides/cell-types/checkbox-cell-type/checkbox-cell-type.md)         | Renderer: `CheckboxRenderer`<br>Editor: `CheckboxEditor`<br>Validator: -                                                                                                                               |
     * | [`'date'`](@/guides/cell-types/date-cell-type/date-cell-type.md)                 | Renderer: `DateRenderer`<br>Editor: `DateEditor`<br>Validator: `DateValidator`                                                                                                 |
     * | [`'intl-date'`](@/guides/cell-types/date-cell-type/date-cell-type.md)                 | Renderer: `IntlDateRenderer`<br>Editor: `IntlDateEditor`<br>Validator: `IntlDateValidator`                                                                                                 |
     * | [`'dropdown'`](@/guides/cell-types/dropdown-cell-type/dropdown-cell-type.md)         | Renderer: `DropdownRenderer`<br>Editor: `DropdownEditor`<br>Validator: `DropdownValidator`                                                                                     |
     * | [`'handsontable'`](@/guides/cell-types/handsontable-cell-type/handsontable-cell-type.md) | Renderer: `AutocompleteRenderer`<br>Editor: `HandsontableEditor`<br>Validator: -                                                                                                                       |
     * | [`'numeric'`](@/guides/cell-types/numeric-cell-type/numeric-cell-type.md)           | Renderer: `NumericRenderer`<br>Editor: `NumericEditor`<br>Validator: `NumericValidator`                                                                                        |
     * | [`'password'`](@/guides/cell-types/password-cell-type/password-cell-type.md)         | Renderer: `PasswordRenderer`<br>Editor: `PasswordEditor`<br>Validator: -                                                                                                                               |
     * | `'text'`                                                          | Renderer: `TextRenderer`<br>Editor: `TextEditor`<br>Validator: -                                                                                                                                       |
     * | [`'time`'](@/guides/cell-types/time-cell-type/time-cell-type.md)                 | Renderer: `TimeRenderer`<br>Editor: `TimeEditor`<br>Validator: `TimeValidator`                                                                                                 |
     * | [`'intl-time'`](@/guides/cell-types/time-cell-type/time-cell-type.md)                 | Renderer: `IntlTimeRenderer`<br>Editor: `IntlTimeEditor`<br>Validator: `IntlTimeValidator`                                                                                                 |
     * | [`'intl-datetime'`](@/guides/cell-types/datetime-cell-type/datetime-cell-type.md)                 | Renderer: `IntlDatetimeRenderer`<br>Editor: `IntlDatetimeEditor`<br>Validator: `IntlDatetimeValidator`                                                                                                 |
     *
     * A grid-level `type` changed with `updateSettings()` applies the new type's editor, renderer,
     * and validator. A grid-level `editor`, `renderer`, or `validator` set earlier, or in the same call,
     * keeps winning over the type.
     *
     * A `type` set on a column or a cell replaces the type set at a higher level. The options the higher-level
     * type supplies and the new type doesn't declare (for example, the `valueFormatter` and `validator` of a
     * `date` column) don't reach the column or the cell. For example, a `text` cell in a `date` column renders
     * its value as text. An option set next to the higher-level `type` (for example, a column's own
     * `valueFormatter`) still applies. A custom cell type that declares no `editor` or `renderer` keeps the ones
     * it inherits. An option set next to the higher-level `type` to the same value that type declares (the same
     * function, for example) counts as supplied by the type, so it doesn't reach the column or the cell either.
     * To keep such an option, set it next to the lower-level `type`.
     *
     * Read more:
     * - [Cell type](@/guides/cell-types/cell-type/cell-type.md)
     * - [Cell renderer](@/guides/cell-functions/cell-renderer/cell-renderer.md)
     * - [Cell editor](@/guides/cell-functions/cell-editor/cell-editor.md)
     * - [Cell validator](@/guides/cell-functions/cell-validator/cell-validator.md)
     * - [Setting options: Cascading configuration](@/guides/configuration/configuration-options/configuration-options.md#cascading-configuration)
     * - [`renderer`](#renderer)
     * - [`editor`](#editor)
     * - [`validator`](#validator)
     * - [`valueParser`](#valueparser)
     * - [`valueFormatter`](#valueformatter)
     *
     * @memberof Options#
     * @type {string}
     * @default 'text'
     * @category Core
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * // set the `numeric` cell type for each cell of the entire grid
     * type: `'numeric'`,
     *
     * // apply the `type` option to individual columns
     * columns: [
     *   {
     *     // set the `autocomplete` cell type for each cell of this column
     *     type: 'autocomplete'
     *   },
     *   {
     *     // set the `myCustomCellType` cell type for each cell of this column
     *     type: 'myCustomCellType'
     *   }
     * ]
     * ```
     */
    type: 'text',

    /**
     * The `uncheckedTemplate` option lets you configure what value
     * an unchecked [`checkbox`](@/guides/cell-types/checkbox-cell-type/checkbox-cell-type.md) cell has.
     *
     * You can set the `uncheckedTemplate` option to one of the following:
     *
     * | Setting           | Description                                                                                                                                                                                |
     * | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
     * | `false` (default) | If a [`checkbox`](@/guides/cell-types/checkbox-cell-type/checkbox-cell-type.md) cell is unchecked,<br>the [`getDataAtCell`](@/api/core.md#getDataAtCell) method for this cell returns `false`                 |
     * | A string          | If a [`checkbox`](@/guides/cell-types/checkbox-cell-type/checkbox-cell-type.md) cell is unchecked,<br>the [`getDataAtCell`](@/api/core.md#getDataAtCell) method for this cell returns a string of your choice |
     *
     * ::: warning
     * When you set `uncheckedTemplate` to a custom string value (e.g. `'No'`), using `false` in your data source to
     * represent an unchecked state is no longer valid. A value matches an unchecked checkbox when it equals the
     * template or reads the same ignoring letter case (`'no'` and `'NO'` both match `'No'`).
     * Pair `uncheckedTemplate` with [`checkedTemplate`](#checkedTemplate) to define both states explicitly.
     * :::
     *
     * This option can be set at any level of the [cascading configuration](@/guides/configuration/configuration-options/configuration-options.md#cascading-configuration):
     * the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options), the [`columns`](#columns) level, the [`cells`](#cells) level, and the [`cell`](#cell) level.
     *
     * Read more:
     * - [Checkbox cell type: Checkbox template](@/guides/cell-types/checkbox-cell-type/checkbox-cell-type.md#checkbox-template)
     * - [`getDataAtCell()`](@/api/core.md#getDataAtCell)
     * - [`checkedTemplate`](#checkedTemplate)
     *
     * @memberof Options#
     * @type {boolean|string|number}
     * @default false
     * @category Core
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * columns: [
     *   {
     *     // set the `type` of each cell in this column to `checkbox`
     *     // when unchecked, the cell's value is `false`
     *     // when checked, the cell's value is `true`
     *     type: 'checkbox',
     *   },
     *   {
     *     // set the `type` of each cell in this column to `checkbox`
     *     // when unchecked, the cell's value is `'No'`
     *     // when checked, the cell's value is `'Yes'`
     *     type: 'checkbox',
     *     uncheckedTemplate: 'No'
     *     checkedTemplate: 'Yes',
     *  }
     * ],
     * ```
     */
    uncheckedTemplate: undefined,

    /**
     * The `undo` option configures the [`UndoRedo`](@/api/undoRedo.md) plugin.
     *
     * You can set the `undo` option to one of the following:
     *
     * | Setting                    | Description                                                                 |
     * | -------------------------- | --------------------------------------------------------------------------- |
     * | `true`                     | Enable the [`UndoRedo`](@/api/undoRedo.md) plugin                           |
     * | `false`                    | Disable the [`UndoRedo`](@/api/undoRedo.md) plugin                          |
     * | `{ maxHistory: <number> }` | Enable the plugin, and keep at most `maxHistory` steps on the undo stack    |
     *
     * By default, the `undo` option is set to `true`, and the undo stack has no size limit.
     * To disable the [`UndoRedo`](@/api/undoRedo.md) plugin completely,
     * set the `undo` option to `false`. With `false`, nothing is recorded, so calling `undo()` through the
     * API undoes nothing either.
     *
     * With `maxHistory`, the oldest step is dropped once the stack grows past the limit. `maxHistory` takes
     * a whole number from `0` up, or `Infinity` (no limit, the default); `0` keeps no steps. Lowering it
     * with `updateSettings()` drops the oldest steps at once. Any other value is ignored with a warning,
     * and the previous limit stays. The object form is available since 19.0.0.
     *
     * Read more:
     * - [Undo and redo](@/guides/accessories-and-menus/undo-redo/undo-redo.md)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {boolean|object}
     * @default true
     * @category UndoRedo
     * @configScope grid
     *
     * @example
     * ```js
     * // enable the `UndoRedo` plugin
     * undo: true,
     *
     * // enable the `UndoRedo` plugin, and keep the last 100 steps
     * undo: {
     *   maxHistory: 100,
     * },
     * ```
     */
    undo: true,

    /**
     * @description
     * The `validator` option sets a [cell validator](@/guides/cell-functions/cell-validator/cell-validator.md) for a cell.
     *
     * You can set the `validator` option to one of the following:
     *
     * | Setting              | Description                                                                      |
     * | -------------------- | -------------------------------------------------------------------------------- |
     * | A string             | A [cell validator alias](@/guides/cell-functions/cell-validator/cell-validator.md)              |
     * | A function           | Your [custom cell validator function](@/guides/cell-functions/cell-validator/cell-validator.md) |
     * | A regular expression | A regular expression used for cell validation                                    |
     *
     * This option can be set at any level of the [cascading configuration](@/guides/configuration/configuration-options/configuration-options.md#cascading-configuration):
     * the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options), the [`columns`](#columns) level, the [`cells`](#cells) level, and the [`cell`](#cell) level.
     *
     * By setting the `validator` option to a string,
     * you can use one of the following [cell validator aliases](@/guides/cell-functions/cell-validator/cell-validator.md):
     *
     * | Alias               | Cell validator function                                                 |
     * | ------------------- | ----------------------------------------------------------------------- |
     * | A custom alias      | Your [custom cell validator](@/guides/cell-functions/cell-validator/cell-validator.md) |
     * | `'autocomplete'`    | `AutocompleteValidator`                                                 |
     * | `'checkbox'`        | `CheckboxValidator` (opt-in; the `checkbox` cell type doesn't apply it) |
     * | `'date'`            | `DateValidator`                                                         |
     * | `'intl-date'`       | `IntlDateValidator`                                                     |
     * | `'dropdown'`        | `DropdownValidator`                                                     |
     * | `'numeric'`         | `NumericValidator`                                                      |
     * | `'time'`            | `TimeValidator`                                                         |
     * | `'intl-time'`       | `IntlTimeValidator`                                                     |
     *
     * Handsontable calls a validator function with the cell properties object as `this`, so the function
     * can read `this.row`, `this.col`, `this.visualRow`, `this.visualCol`, and `this.instance`. To read
     * them, use a regular function or a method: an arrow function has no `this` of its own.
     *
     * To set the [`editor`](#editor), [`renderer`](#renderer), and [`validator`](#validator)
     * options all at once, use the [`type`](#type) option.
     *
     * Read more:
     * - [Cell validator](@/guides/cell-functions/cell-validator/cell-validator.md)
     * - [Cell type](@/guides/cell-types/cell-type/cell-type.md)
     * - [Setting options: Cascading configuration](@/guides/configuration/configuration-options/configuration-options.md#cascading-configuration)
     * - [`type`](#type)
     *
     * @memberof Options#
     * @type {Function|RegExp|string}
     * @default undefined
     * @category Core
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * columns: [
     *    {
     *      // use a built-in `numeric` cell validator
     *      validator: 'numeric'
     *    },
     *    {
     *      // validate against a regular expression
     *      validator: /^[0-9]$/
     *    },
     *    {
     *      // add a custom cell validator function
     *      validator(value, callback) {
     *        callback(value >= 0 && value <= 100);
     *      }
     *    },
     * ],
     * ```
     */
    validator: undefined,

    /**
     * @description
     * The `validationMessage` option sets the text that tells why a cell's value is invalid.
     *
     * A validator can pass its own message as the second argument of its callback
     * (`callback(false, 'Enter a number from 1 to 100')`). That message wins over this option.
     * The [`validationMessages`](#validationmessages) option shows the message in a popup.
     *
     * You can set the `validationMessage` option to one of the following:
     *
     * | Setting    | Description                                                                        |
     * | ---------- | ---------------------------------------------------------------------------------- |
     * | A string   | The message                                                                        |
     * | An object  | `{ title?: string, description: string }`: the message and the title of its popup  |
     * | A function | Gets the value and the cell meta, and returns a string or an object                |
     *
     * The validator's callback takes the same string or object.
     *
     * The object's `description` is the message. Its `title` replaces the "Error" title of the popup.
     * Without a `title`, the popup shows "Error". An object with an empty or missing `description` counts
     * as no message.
     *
     * @memberof Options#
     * @type {string|object|Function}
     * @default undefined
     * @since 20.0.0
     * @category Core
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * columns: [
     *   {
     *     validator: 'numeric',
     *     validationMessage: 'Enter a number',
     *   },
     *   {
     *     validator(value, callback) {
     *       callback(value >= 1 && value <= 100, 'Enter a number from 1 to 100');
     *     },
     *   },
     *   {
     *     validator: 'numeric',
     *     validationMessage: { title: 'Quantity', description: 'Enter a whole number' },
     *   },
     *   {
     *     validator(value, callback) {
     *       callback(value >= 1 && value <= 100, { title: 'Quantity', description: 'Qty must be 1 to 100' });
     *     },
     *   },
     * ],
     * ```
     */
    validationMessage: undefined,

    /**
     * @description
     * The [`sourceDataValidator`](@/api/options.md#sourcedatavalidator) option sets a function that validates values
     * when they are written to the source data layer. Validation runs on table initialization and when calling
     * [`loadData`](@/api/core.md#loaddata), [`updateData`](@/api/core.md#updatedata), or
     * [`setSourceDataAtCell`](@/api/core.md#setsourcedataatcell). It does not run for the `setData*` family of methods.
     *
     * Return `true` from the function to mark the value as valid, or `false` to mark it invalid. When a value is
     * invalid and [`allowInvalid`](@/api/options.md#allowinvalid) is `false`, it is replaced with `null` in the
     * source (on initialization and when calling `loadData` or `updateData`). When `allowInvalid` is `true`, invalid
     * values are kept; a warning is still logged when the validator returns `false`. An exception:
     * [`setSourceDataAtCell`](@/api/core.md#setsourcedataatcell) - when the validator returns `false`, the write is
     * skipped and the cell is not nullified; the previous value in the source remains unchanged. Use
     * [`allowEmpty`](@/api/options.md#allowempty) to treat `null`, `undefined`, or `''` as valid when appropriate.
     *
     * Optionally set [`sourceDataWarningMessage`](@/api/options.md#sourcedatawarningmessage) to customize the
     * message logged for invalid values.
     *
     * __Limitation:__ source-data validation only sees a `sourceDataValidator` (and a validating cell
     * [`type`](@/api/options.md#type)) that you define in the global settings, the
     * [`columns`](@/api/options.md#columns) option, the [`cell`](@/api/options.md#cell) option, or with
     * [`setCellMeta()`](@/api/core.md#setCellMeta). It does __not__ run the [`cells`](@/api/options.md#cells)
     * function or the [`beforeGetCellMeta`](@/api/hooks.md#beforegetcellmeta) /
     * [`afterGetCellMeta`](@/api/hooks.md#aftergetcellmeta) hooks, so a validator that you add only through those
     * is skipped. Define the validator in one of the supported places to validate the source data.
     *
     * @example
     * ```js
     * sourceDataWarningMessage: 'The source data is invalid.',
     * sourceDataValidator: (value, cellMeta) => {
     *   if (cellMeta.allowEmpty && value == null) {
     *     return true;
     *   }
     *
     *   if (typeof value === 'string') {
     *     return true;
     *   }
     *
     *   return false;
     * }
     * ```
     *
     * @memberof Options#
     * @since 17.0.0
     * @type {function(*, CellMeta): (boolean)}
     * @default undefined
     * @category Core
     * @configScope grid columns cells cell
     */
    sourceDataValidator: undefined,

    /**
     * @description
     * The [`sourceDataWarningMessage`](@/api/options.md#sourcedatawarningmessage) option sets the message used when
     * a value fails [`sourceDataValidator`](@/api/options.md#sourcedatavalidator). When not set, no message is logged.
     *
     * @example
     * ```js
     * sourceDataWarningMessage: 'The source data is invalid.',
     * ```
     *
     * @memberof Options#
     * @since 17.0.0
     * @type {string}
     * @default undefined
     * @category Core
     * @configScope grid columns cells cell
     */
    sourceDataWarningMessage: undefined,

    /**
     * @description
     * The `valueGetter` option configures a function that defines what value will be used when displaying the cell content.
     * It can be used to modify the value of a cell before it is displayed (for example, for object-based data).
     *
     * When the [`Filters`](@/api/filters.md) plugin filters a column, it passes the physical row and column
     * indexes as `row` and `column`. After you sort, move, or filter rows, a `valueGetter` that reads other
     * cells by these indexes can read different cells while filtering than in
     * [`getDataAtCell()`](@/api/core.md#getdataatcell).
     *
     * @example
     * ```js
     * // use the `label` property of the value object with a fallback to the value itself
     * valueGetter: (value, row, column, cellMeta) => {
     *   return value?.label ?? value;
     * }
     * ```
     *
     * @memberof Options#
     * @type {function(*, number, number): *}
     * @param {*} value The value to be displayed in the cell.
     * @param {number} row The visual row index of the cell.
     * @param {number} column The visual column index of the cell.
     * @param {object} cellMeta The cell meta object.
     * @since 16.1.0
     * @default undefined
     * @category Core
     * @configScope grid columns cells cell
     */
    valueGetter: undefined,

    /**
     * @description
     * The `valueSetter` option configures a function that defines what value will be used when setting the cell content.
     * It can be used to modify the value of a cell before it is saved (for example, for object-based data).
     *
     * [`setSourceDataAtCell()`](@/api/core.md#setsourcedataatcell) runs the `valueSetter` too. When you address the
     * cell by a property name, the grid reads the option from the global settings, the [`columns`](#columns)
     * option, or the [`cell`](#cell) option. It does not run the [`cells`](#cells) function or the
     * [`beforeGetCellMeta`](@/api/hooks.md#beforegetcellmeta) and
     * [`afterGetCellMeta`](@/api/hooks.md#aftergetcellmeta) hooks.
     *
     * @example
     * ```js
     * // Modify the value of a cell before it is saved
     * valueSetter: (value, row, column, cellMeta) => {
     *   return { id: value?.id ?? value, value: `${value?.value ?? value} at ${row}, ${column}` }
     * },
     * ```
     *
     * @memberof Options#
     * @type {function(*, number, number): *}
     * @param {*} value The value to be set to a cell.
     * @param {number} row The visual row index of the cell.
     * @param {number} column The visual column index of the cell.
     * @param {object} cellMeta The cell meta object.
     * @since 16.1.0
     * @default undefined
     * @category Core
     * @configScope grid columns cells cell
     */
    valueSetter: undefined,

    /**
     * @description
     * The `emptyValue` option sets the value stored when a cell ends up empty.
     *
     * A cell can be emptied in several ways, and by default they do not agree on what to store. The
     * <kbd>**Delete**</kbd> key, the [`setDataAtCell()`](@/api/core.md#setdataatcell) method, filling
     * a blank cell across a range, and merging cells over data all store `null`. Clearing the
     * [cell editor](@/guides/cell-functions/cell-editor/cell-editor.md) and confirming, or pasting a
     * blank cell, store an empty string (`''`). Set `emptyValue` to `null` to make every one of those
     * paths agree on `null`.
     *
     * The mapping is one-way: it rewrites an empty string to the value you set, and never the other
     * way round. Paths that already store `null` are untouched.
     *
     * | Setting                 | Description                                                     |
     * | ----------------------- | --------------------------------------------------------------- |
     * | `''` (default)          | Leave an emptied cell as the empty string the write produced    |
     * | `null`                  | Store `null` instead                                            |
     * | `undefined`             | Same as the default — the option counts as unset                |
     * | Any other value         | Store that value instead                                        |
     *
     * Set `emptyValue: null` when the cell's value leaves the grid — saved to a server, written to a
     * database, or read by a formula. An empty string in a `numeric`, `date` or `time` column is a
     * string where a number, a date or nothing at all is expected, and `''` is not the same value as
     * `NULL` to a database. It also matches how spreadsheets tell a blank cell from an empty string:
     * `ISBLANK()` is `true` for `null` and `false` for `''`.
     *
     * The option applies to every **write** path: the editor, a paste, a fill,
     * [`setDataAtCell()`](@/api/core.md#setdataatcell) and
     * [`setSourceDataAtCell()`](@/api/core.md#setsourcedataatcell). Writing `''` through either API
     * with `emptyValue: null` set stores `null`.
     *
     * ::: tip
     * Loading data is not a write. [`loadData()`](@/api/core.md#loaddata),
     * [`updateData()`](@/api/core.md#updatedata), the initial [`data`](#data) and
     * `updateSettings({ data })` all bypass this option, so an `''` already present in the data you
     * load stays an `''`. A grid can therefore hold both `''` and `null` at once. Normalize the data
     * before you load it if that matters to you.
     *
     * Undo and redo are exempt too: they restore what the cell held before, verbatim.
     * :::
     *
     * A [`valueSetter`](#valuesetter) runs first, so a custom setter that returns `''` still means
     * "empty" and is mapped as well.
     *
     * A column whose configuration already gives `''` a meaning keeps it. In a `checkbox` column, an
     * `''` used as [`checkedTemplate`](#checkedtemplate) or [`uncheckedTemplate`](#uncheckedtemplate)
     * is one of the two states the column defines, not an empty cell. In an `autocomplete` or
     * `dropdown` column, an `''` listed in [`source`](#source) is an option you can pick. Both keep
     * storing `''`.
     *
     * ::: tip
     * Only an array [`source`](#source) is checked this way. A function `source` answers through a
     * callback, and the value is stored before that callback runs, so a blank option it returns goes
     * unnoticed and `emptyValue` applies to the column like any other.
     * :::
     *
     * ::: tip
     * Pasting from outside the grid cannot preserve this distinction. A clipboard holding text or HTML
     * has no way to mark a cell as `null`, so an empty pasted cell follows the `emptyValue` setting
     * like any other emptied cell.
     * :::
     *
     * This option can be set at any level of the [cascading configuration](@/guides/configuration/configuration-options/configuration-options.md#cascading-configuration):
     * the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options), the [`columns`](#columns) level, the [`cells`](#cells) level, and the [`cell`](#cell) level.
     *
     * @memberof Options#
     * @since 18.3.0
     * @type {*}
     * @default ''
     * @category Core
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * // store `null` in every emptied cell of the grid
     * emptyValue: null,
     *
     * // or per column: keep text columns storing `''`, and store `null` in the typed ones
     * columns: [
     *   { data: 'name' },
     *   { data: 'amount', type: 'numeric', emptyValue: null },
     *   { data: 'due', type: 'date', emptyValue: null }
     * ]
     * ```
     */
    emptyValue: '',

    /**
     * @description
     * The `viewportColumnRenderingOffset` option configures the number of columns
     * to be rendered outside of the grid's viewport.
     *
     * You can set the `viewportColumnRenderingOffset` option to one of the following:
     *
     * | Setting            | Description                                             |
     * | ------------------ | ------------------------------------------------------- |
     * | `auto` (default)   | Use the offset calculated automatically by Handsontable |
     * | A number           | Set the offset manually                                 |
     *
     * With `auto`, the option works in a dynamic overscan mode: Handsontable renders 1 extra
     * column on each side of the viewport and, while you scroll horizontally, extends the
     * rendered area by up to 8 extra columns in the scroll direction, so consecutive scroll
     * steps reuse the already-rendered columns instead of re-rendering them.
     *
     * The scroll-direction overscan works only when Handsontable knows every column's width up
     * front and all columns share the same width: set [`colWidths`](#colWidths) to a single
     * number. Features that measure or change individual column widths turn the overscan off for
     * the column axis – for example, [`autoColumnSize`](#autoColumnSize) (enabled by default),
     * [`manualColumnResize`](#manualColumnResize), or [`hiddenColumns`](#hiddenColumns). The grid
     * then keeps the static offset of 1 column on each side.
     *
     * An explicit number switches the option to a manual mode: exactly that many extra columns
     * render on both sides, with no scroll-direction overscan.
     *
     * The `viewportColumnRenderingOffset` setting is ignored when [`renderAllColumns`](#renderAllColumns) is set to `true`.
     *
     * Read more:
     * - [Performance: Define the number of pre-rendered rows and columns](@/guides/optimization/performance/performance.md#define-the-number-of-pre-rendered-rows-and-columns)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {number|'auto'}
     * @default 'auto'
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // render 70 columns outside of the grid's viewport
     * viewportColumnRenderingOffset: 70,
     * ```
     */
    viewportColumnRenderingOffset: 'auto',

    /**
     * @description
     * The `viewportRowRenderingOffset` option configures the number of rows
     * to be rendered outside of the grid's viewport.
     *
     * You can set the `viewportRowRenderingOffset` option to one of the following:
     *
     * | Setting            | Description                                             |
     * | ------------------ | ------------------------------------------------------- |
     * | `auto` (default)   | Use the offset calculated automatically by Handsontable |
     * | A number           | Set the offset manually                                 |
     *
     * With `auto`, the option works in a dynamic overscan mode: Handsontable renders 1 extra row
     * on each side of the viewport and, while you scroll vertically, extends the rendered area by
     * up to 4 extra rows in the scroll direction, so consecutive scroll steps reuse the
     * already-rendered rows instead of re-rendering them.
     *
     * The scroll-direction overscan works only when Handsontable knows every row's height up
     * front and all rows share the same height: keep the default [`rowHeights`](#rowHeights) or
     * set it to a single number. Features that measure or change individual row heights turn the
     * overscan off for the row axis – for example, [`autoRowSize`](#autoRowSize),
     * [`manualRowResize`](#manualRowResize), or [`hiddenRows`](#hiddenRows). The grid then keeps
     * the static offset of 1 row on each side.
     *
     * An explicit number switches the option to a manual mode: exactly that many extra rows
     * render on both sides, with no scroll-direction overscan.
     *
     * The `viewportRowRenderingOffset` setting is ignored when [`renderAllRows`](#renderAllRows) is set to `true`.
     *
     * Read more:
     * - [Performance: Define the number of pre-rendered rows and columns](@/guides/optimization/performance/performance.md#define-the-number-of-pre-rendered-rows-and-columns)
     * - [Column virtualization](@/guides/columns/column-virtualization/column-virtualization.md)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @type {number|'auto'}
     * @default 'auto'
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // render 70 rows outside of the grid's viewport
     * viewportRowRenderingOffset: 70,
     * ```
     */
    viewportRowRenderingOffset: 'auto',

    /**
     * @description
     * The `viewportColumnRenderingThreshold` option configures what column number starting from the left or right
     * (depends on the scroll direction) should trigger the rendering of columns outside of the grid's viewport.
     *
     * You can set the `viewportColumnRenderingThreshold` option to one of the following:
     *
     * | Setting            | Description                                             |
     * | ------------------ | ------------------------------------------------------- |
     * | `auto`             | Triggers rendering at half the offset defined by [`viewportColumnRenderingOffset`](#viewportColumnRenderingOffset) option |
     * | A number           | Sets the offset manually (`0` is a default)             |
     *
     * The `viewportColumnRenderingThreshold` setting is ignored when [`renderAllColumn`](#renderAllColumn) is set to `true`.
     *
     * Read more:
     * - [Performance: Define the number of pre-rendered rows and columns](@/guides/optimization/performance/performance.md#define-the-number-of-pre-rendered-rows-and-columns)
     * - [Column virtualization](@/guides/columns/column-virtualization/column-virtualization.md)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @since 1.14.7
     * @type {number|'auto'}
     * @default 0
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // render 12 columns outside of the grid's viewport
     * viewportColumnRenderingOffset: 12,
     * // the columns outside of the viewport will be rendered when the user scrolls to the 8th column from/to
     * viewportColumnRenderingThreshold: 8,
     * ```
     */
    viewportColumnRenderingThreshold: 0,

    /**
     * @description
     * The `viewportRowRenderingThreshold` option configures what row number starting from the top or bottom
     * (depends on the scroll direction) should trigger the rendering of rows outside of the grid's viewport.
     *
     * You can set the `viewportRowRenderingThreshold` option to one of the following:
     *
     * | Setting            | Description                                             |
     * | ------------------ | ------------------------------------------------------- |
     * | `auto`             | Triggers rendering at half the offset defined by [`viewportRowRenderingOffset`](#viewportRowRenderingOffset) option |
     * | A number           | Sets the offset manually (`0` is a default)             |
     *
     * The `viewportRowRenderingThreshold` setting is ignored when [`renderAllRows`](#renderAllRows) is set to `true`.
     *
     * Read more:
     * - [Performance: Define the number of pre-rendered rows and columns](@/guides/optimization/performance/performance.md#define-the-number-of-pre-rendered-rows-and-columns)
     * - [Row virtualization](@/guides/rows/row-virtualization/row-virtualization.md)
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @memberof Options#
     * @since 1.14.7
     * @type {number|'auto'}
     * @default 0
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // render 12 rows outside of the grid's viewport
     * viewportRowRenderingOffset: 12,
     * // the rows outside of the viewport will be rendered when the user scrolls to the 8th row from/to
     * viewportRowRenderingThreshold: 8,
     * ```
     */
    viewportRowRenderingThreshold: 0,

    /**
     * The `visibleRows` option sets the height of the [`autocomplete`](@/guides/cell-types/autocomplete-cell-type/autocomplete-cell-type.md)
     * , [`dropdown`](@/guides/cell-types/dropdown-cell-type/dropdown-cell-type.md) and [`multiSelect`](@/guides/cell-types/multiselect-cell-type/multiselect-cell-type.md)-typed cells' lists.
     *
     * When the number of list options exceeds the `visibleRows` number, a scrollbar appears.
     *
     * ::: tip
     * If the grid has a fixed [`height`](#height) set, the dropdown list may be visually constrained by the available
     * space and show fewer rows than the `visibleRows` value. In such cases, the list is clipped to fit within the grid.
     * :::
     *
     * This option can be set at any level of the [cascading configuration](@/guides/configuration/configuration-options/configuration-options.md#cascading-configuration):
     * the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options), the [`columns`](#columns) level, the [`cells`](#cells) level, and the [`cell`](#cell) level.
     *
     * Read more:
     * - [Autocomplete cell type](@/guides/cell-types/autocomplete-cell-type/autocomplete-cell-type.md)
     * - [Dropdown cell type](@/guides/cell-types/dropdown-cell-type/dropdown-cell-type.md)
     * - [MultiSelect cell type](@/guides/cell-types/multiselect-cell-type/multiselect-cell-type.md)
     *
     * @memberof Options#
     * @type {number}
     * @default 10
     * @category Core
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * columns: [
     *   {
     *     type: 'autocomplete',
     *     // set the `autocomplete` list's height to 15 options
     *     // for each cell of this column
     *     visibleRows: 15,
     *   },
     *   {
     *     type: 'dropdown',
     *     // set the `dropdown` list's height to 5 options
     *     // for each cell of this column
     *     visibleRows: 5,
     *   },
     *   {
     *     type: 'multiselect',
     *     // set the `multiSelect` list's height to 5 options
     *     // for each cell of this column
     *     visibleRows: 5,
     *   }
     * ],
     * ```
     */
    visibleRows: 10,

    /**
     * The `width` option configures the width of your grid.
     *
     * You can set the `width` option to one of the following:
     *
     * | Setting                                                                    | Example                            |
     * | -------------------------------------------------------------------------- | ---------------------------------- |
     * | A number of pixels                                                         | `width: 500`                       |
     * | A string with a number of pixels                                           | `width: '500'`, `width: '500px'`   |
     * | A string with a [CSS unit](https://www.w3schools.com/cssref/css_units.asp) | `width: '50%'`, `width: '75vw'`    |
     * | `'auto'`                                                                   | `width: 'auto'`                    |
     * | A function that returns a valid number or string                           | `width() { return 500; }`          |
     *
     * Any other value the browser can read as a CSS length or expression (`'20em'`,
     * `'calc(100% - 40px)'`, `'var(--grid-width)'`) is passed through as written. A value the
     * browser cannot read as a size (`'abc'`, `-100`, `true`) is ignored, and so are these CSS
     * keywords: `'inherit'`, `'initial'`, `'unset'`, `'revert'`, `'revert-layer'`, `'none'`, and
     * `'normal'`, which do not set a size; `'min-content'`, `'max-content'`, and `'fit-content'`,
     * which size the grid to its full content, so it cannot scroll inside its box; and `'stretch'`,
     * `'-webkit-fill-available'`, and `'-moz-available'`, which fill the container but read as a
     * fixed size. An ignored value leaves the grid's width as it was, and a warning is printed once
     * per grid and value.
     *
     * With side panels docked in the
     * [`start` and `end` layout slots](@/guides/accessories-and-menus/layout-slots/layout-slots.md),
     * the width includes them, and the grid fills the rest. When `width` is set, a function `width`
     * runs again whenever a side panel mounts, unmounts, or changes its width.
     *
     * With `width: 'auto'`, Handsontable writes `width: auto` as an inline style on the root
     * element. The grid then follows the width of its parent container, like a plain block
     * element. Use this value when you want the grid to stay flexible horizontally while still
     * setting an explicit [`height`](#height).
     *
     * Passing `null` through [`updateSettings()`](@/api/core.md#updatesettings) restores the root
     * element's initial inline width. A `height` set through the option is left in place.
     *
     * ::: tip
     * A definite `width` (a number, `'500'`, `'500px'`, `'20em'`) clips the grid horizontally and the grid
     * scrolls its columns inside that width on its own, with or without a [`height`](#height). A relative
     * width (`'100%'`, `'80vw'`, `'var(--grid-width)'`) leaves the horizontal overflow to the page. Setting
     * the height via inline CSS on the container element is not supported - use the `height` configuration
     * option instead.
     * :::
     *
     * Read more:
     * - [Grid size](@/guides/getting-started/grid-size/grid-size.md)
     *
     * @memberof Options#
     * @type {number|'auto'|string|Function}
     * @default undefined
     * @category Core
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * // set the grid's width to 500px
     * width: 500,
     *
     * // set the grid's width to 75vw
     * width: '75vw',
     *
     * // let the grid follow its parent container's width
     * width: 'auto',
     *
     * // set the grid's width to 500px, using a function
     * width() {
     *   return 500;
     * },
     * ```
     */
    width: undefined,

    /**
     * The `wordWrap` option configures whether content that exceeds a column's width is wrapped or not.
     *
     * You can set the `wordWrap` option to one of the following:
     *
     * | Setting          | Description                                             |
     * | ---------------- | ------------------------------------------------------- |
     * | `true` (default) | If content exceeds the column's width, wrap the content |
     * | `false`          | Don't wrap content                                      |
     *
     * To style cells that don't wrap content, use the [`noWordWrapClassName`](#noWordWrapClassName) option.
     *
     * ::: tip
     * Word wrapping only applies to content that contains spaces or other soft-wrap opportunities.
     * A long unbroken string without spaces (e.g. a URL or a continuous number sequence) does not wrap
     * regardless of this setting.
     * :::
     *
     * ::: tip
     * The `autocomplete`, `dropdown`, and `handsontable` cell types default
     * [`textEllipsis`](#textellipsis) to `true`, and its styling also keeps the value on a single line,
     * so `wordWrap` has no visible effect on them until you set `textEllipsis: false` on the column that
     * declares the type (or in `cells` / `setCellMeta`). This changed in 19.0.0.
     * :::
     *
     * This option can be set at any level of the [cascading configuration](@/guides/configuration/configuration-options/configuration-options.md#cascading-configuration):
     * the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options), the [`columns`](#columns) level, the [`cells`](#cells) level, and the [`cell`](#cell) level.
     *
     * Read more:
     * - [`noWordWrapClassName`](#noWordWrapClassName)
     *
     * @memberof Options#
     * @type {boolean}
     * @default true
     * @category Core
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * // set column width for every column of the entire grid
     * colWidths: 100,
     *
     * columns: [
     *   {
     *     // don't wrap content in this column
     *     wordWrap: false,
     *   },
     *   {
     *     // if content exceeds this column's width, wrap the content
     *     wordWrap: true,
     *   }
     * ],
     * ```
     */
    wordWrap: true,

    /**
     * The `sanitizer` option configures the function used to sanitize HTML before it is written to the DOM.
     * Sanitization is important when content comes from users or external sources to prevent XSS
     * (e.g. script injection, event handlers).
     *
     * By default (when no sanitizer is set), HTML is applied as-is (pass-through). You are responsible for
     * XSS protection. Set a sanitizer when you need to allow rich content while stripping or neutralizing
     * dangerous markup.
     *
     * The sanitizer covers the HTML that Handsontable writes on your behalf:
     *
     * - cells rendered by the [`password`](@/guides/cell-types/password-cell-type/password-cell-type.md) cell type
     * - column and row headers, including [`nestedHeaders`](#nestedheaders) labels
     * - [context menu](#contextmenu) and [dropdown menu](#dropdownmenu) item labels
     * - [`select`](@/api/options.md#selectoptions) editor options
     * - [dialog](#dialog) and [notification](#notification) content
     * - HTML pasted from the clipboard, and Handsontable's own clipboard payload carrying the source
     *   data behind copied cells
     *
     * Two surfaces are deliberately excluded, because both exist to render raw markup you supply:
     * the [`html`](@/guides/cell-types/cell-type/cell-type.md) cell type, and
     * [`allowHtml`](#allowhtml) sources in `autocomplete` and `dropdown` cells. Sanitize that content
     * yourself before passing it to the grid.
     *
     * The function receives the raw HTML string and a second argument (source) naming the write surface
     * (`'header'`, `'password'`, `'contextMenu'`, `'selectEditor'`, `'dialog'`, `'notification'`,
     * `'CopyPaste.paste'`, `'CopyPaste.paste.sourceData'`), so you can apply different rules per source.
     * It must return a string that is safe to assign to `innerHTML`, or a `TrustedHTML` when the page
     * enforces [Trusted Types](@/guides/security/security/security.md#trusted-types-and-csp). Handsontable
     * passes the returned value to the DOM unchanged, so a `TrustedHTML` keeps its trust.
     *
     * In TypeScript, annotate that parameter with the exported `SanitizerContext` type
     * (see [TypeScript types](@/guides/tools-and-building/typescript-types/typescript-types.md))
     * to get editor completion on the values above.
     *
     * `'CopyPaste.paste.sourceData'` carries Handsontable's own clipboard payload, the one that lets an
     * object-valued cell survive a copy between grids. It is parsed into an inert document, so returning it
     * unchanged does not expose you to a crafted clipboard, and doing so is what keeps
     * [`parsePastedValue`](#parsepastedvalue) working under a sanitizer that escapes HTML rather than
     * stripping it.
     *
     * This option is only respected when set in the table settings. It does not work when defined per column
     * or per cell (e.g. in `columns` or cell meta).
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @since 17.0.0
     * @memberof Options#
     * @type {function(string, SanitizerContext): string}
     * @default undefined
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // Allowlist-based sanitization using a custom library
     * sanitizer: (content, source) => myLibrary.sanitize(content),
     * ```
     *
     * @example
     * ```js
     * // Maximum safety: strip all tags and escape output (no rich HTML)
     * sanitizer: (content, source) => {
     *   const tpl = document.createElement('template');
     *
     *   tpl.innerHTML = content;
     *
     *   const text = tpl.content.textContent ?? '';
     *
     *   return text
     *     .replace(/&/g, '&amp;')
     *     .replace(/</g, '&lt;')
     *     .replace(/>/g, '&gt;')
     *     .replace(/"/g, '&quot;')
     *     .replace(/'/g, '&#39;');
     * },
     * ```
     *
     * @example
     * ```js
     * // Trusted Types: wrap sanitization in a policy so the sink accepts the result. Handsontable
     * // needs no policy of its own - it builds its own markup as DOM nodes - so the directive only
     * // has to name yours (e.g. trusted-types my-app-sanitizer). Name it after your application:
     * // `createPolicy` throws when the same name is created twice.
     * const policy = window.trustedTypes?.createPolicy('my-app-sanitizer', {
     *   createHTML: (input) => myLibrary.sanitize(input),
     * });
     *
     * sanitizer: (content, source) =>
     *   policy ? policy.createHTML(content) : myLibrary.sanitize(content),
     * ```
     */
    sanitizer: undefined,

    /**
     * The `textExtractor` option configures how grid content is turned into plain text for consumers
     * that do not write to the DOM, such as an exported file.
     *
     * It is the counterpart to [`sanitizer`](#sanitizer). Read the pair as one idea:
     *
     * - `sanitizer` decides how content is written **to the screen** (HTML in, HTML out).
     * - `textExtractor` decides how the same content becomes **text everywhere else** (HTML in, text out).
     *
     * The option exists because a header setting is also its display string. A header of
     * `'<b>Total</b>'` renders as **Total** in the grid, and without this option the same header
     * reaches a CSV file as the literal `<b>Total</b>`, so the file disagrees with the screen.
     * Copying a header row to the clipboard carries the same markup.
     *
     * By default (when no extractor is set) content is exported exactly as it is stored, which is the
     * behavior of every earlier version.
     *
     * Set `true` to use the built-in extraction, which returns the text the grid displays:
     *
     * ```js
     * textExtractor: true,
     * ```
     *
     * `false` behaves the same as leaving the option out, so you can pass a flag straight through
     * without a ternary.
     *
     * Set a function for full control. It receives the content and the consumer surface, so you can
     * apply different rules per surface. In TypeScript, annotate the second parameter with the
     * exported `TextExtractorContext` type
     * (see [TypeScript types](@/guides/tools-and-building/typescript-types/typescript-types.md))
     * to get editor completion on the values below.
     *
     * The surfaces that pass a context today are `'ExportFile.columnHeader'`, `'ExportFile.rowHeader'`,
     * `'CopyPaste.columnHeader'`, `'A11y.columnLabel'` (a column header read for a cell editor's accessible
     * name or a sort announcement, when the header is not rendered), and `'A11y.rowLabel'` (a custom row
     * header read for a cell editor's accessible name). A plugin may pass a surface of its own, so treat the
     * list as open.
     *
     * The built-in extraction runs a configured [`sanitizer`](#sanitizer) first, under the `'header'`
     * surface, then reduces the result to text. That order matters: a sanitizer may remove content
     * rather than only unwrap it, so extracting text from the unsanitized value would put content in
     * a file that the grid never displayed. Parsing is also what turns entities back into the
     * characters they stand for, so a header shown as `Tom & Jerry` is written to a file as
     * `Tom & Jerry` rather than `Tom &amp; Jerry`.
     *
     * Values that are not strings are never passed to the extractor. A numeric header stays a number,
     * so a spreadsheet still reads it as one.
     *
     * This option can only be set at the [grid level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options).
     * It has no effect when set in the [`columns`](#columns), [`cells`](#cells), or [`cell`](#cell) options.
     *
     * @since 19.0.0
     * @memberof Options#
     * @type {boolean|function(string, TextExtractorContext): string}
     * @default undefined
     * @category Core
     * @configScope grid
     *
     * @example
     * ```js
     * // Export headers as the text the grid displays
     * textExtractor: true,
     * ```
     *
     * @example
     * ```js
     * // Keep row headers as they are, reduce column headers to text
     * textExtractor: (content, source) => {
     *   if (source === 'ExportFile.rowHeader') {
     *     return content;
     *   }
     *
     *   const tpl = document.createElement('template');
     *
     *   tpl.innerHTML = content;
     *
     *   return tpl.content.textContent ?? '';
     * },
     * ```
     */
    textExtractor: undefined,

    /**
     * The `parsePastedValue` option determines how pasted content is written to cells when the user pastes
     * from the clipboard into Handsontable (e.g. from another Handsontable instance or between cells in the same table).
     * It does not affect how other applications read or process the clipboard.
     *
     * When set to `false`, pasted content is written as plain strings. Non-scalar values (e.g. objects) are coerced
     * to string, so an object becomes `"[object Object]"`.
     *
     * When set to `true`, pasted text is parsed so that JSON-like (or other supported) values are converted to
     * JavaScript values and written to the data source. This allows copying and pasting more sophisticated JavaScript
     * structures (e.g. objects, arrays) between cells and between Handsontable instances. Cells then store the resulting
     * object (e.g. `{ id: 1, value: 'A1' }`). Schema validation is relaxed so object-based values can be pasted into
     * cells that would normally expect a scalar.
     *
     * You can set the `parsePastedValue` option to one of the following:
     *
     * | Setting           | Description                                      |
     * | ----------------- | ------------------------------------------------ |
     * | `false` (default) | Write pasted content as plain strings            |
     * | `true`            | Parse pasted text and write JavaScript values    |
     *
     * @since 17.0.0
     * @memberof Options#
     * @type {boolean}
     * @default false
     * @category CopyPaste
     * @configScope grid columns cells cell
     *
     * @example
     * ```js
     * // write pasted content as strings (objects become "[object Object]")
     * parsePastedValue: false,
     * ```
     *
     * @example
     * ```js
     * // parse pasted text so cells receive JavaScript objects when pasted content is object-like
     * parsePastedValue: true,
     * ```
     */
    parsePastedValue: false,

  };
};
