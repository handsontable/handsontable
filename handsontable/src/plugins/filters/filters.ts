import {
  PANEL_CLASS,
} from './classNames';
import type { HotInstance } from '../../core/types';
import type { default as MetaManager } from '../../dataMap/metaManager';
import type { IndexesChangeSource } from '../../translations/indexMapper';
import { BasePlugin } from '../base';
import { arrayEach, arrayFilter } from '../../helpers/array';
import { isFunction } from '../../helpers/function';
import { toSingleLine } from '../../helpers/templateLiteralTag';
import { warn } from '../../helpers/console';
import { addClass, isBottomMostColumnHeader, isHTMLElement, removeClass } from '../../helpers/dom/element';
import { isKey } from '../../helpers/unicode';
import { getValueGetterValue } from '../../utils/valueAccessors';
import { getCheckboxCellMeta, isCheckboxMeta } from '../../utils/checkboxColumn';
import type { CheckboxMeta } from '../../utils/checkboxColumn';
import { createObjectPropListener, deepClone, hasOwnProperty, isObject } from '../../helpers/object';
import type { ObjectPropListener } from '../../helpers/object';
import { SEPARATOR } from '../../utils/menu/predefinedItems';
import * as constants from '../../i18n/constants';
import { ConditionComponent } from './component/condition';
import { OperatorsComponent } from './component/operators';
import type { StateInfo } from './component/value';
import { ValueComponent } from './component/value';
import { ActionBarComponent } from './component/actionBar';
import { isPlainObject } from '../../helpers/object';
import ConditionCollection from './conditionCollection';
import { conditions as registeredConditions, getCondition } from './conditionRegisterer';
import { operations as registeredOperations } from './logicalOperationRegisterer';
import DataFilter from './dataFilter';
import ConditionUpdateObserver from './conditionUpdateObserver';
import {
  createArrayAssertion,
  getPinnedPhysicalRows,
  toEmptyString,
  warnAboutInvalidColumnAvailableConditions,
  warnAboutPerColumnFilterSettings,
  warnAboutInvalidColumnPanelSettings,
  warnAboutRemovedMenuKeys,
  warnAboutUnavailableCondition,
  warnAboutUnknownCondition,
  warnAboutUnknownConditionsDataType,
} from './utils';
import type { AvailableConditions } from './availableConditions';
import {
  findAvailableConditionsProblems,
  findOffListNames,
  isAvailableConditionsSetting,
  resolveAvailableConditionsRule,
} from './availableConditions';
import type { Menu } from '../../utils/menu/menu/menu';
import type { DropdownMenu } from '../dropdownMenu/dropdownMenu';
import getOptionsList, {
  CONDITION_NONE,
  CONDITION_BY_VALUE,
  OPERATION_AND,
  OPERATION_OR,
  OPERATION_OR_THEN_VARIABLE,
  TYPES,
  TYPE_CHECKBOX,
  TYPE_TEXT,
  getConditionListType,
  getStockConditionNames,
} from './constants';
import type { TrimmingMap } from '../../translations';
import type { BaseComponent } from './component/_base';
import type { BaseUI } from './ui/_base';
import { ColumnDataMap, stampPhysicalCoordinates } from './columnDataMap';
import { CellsFunctionReader, readsThroughCellsFunction } from '../../dataMap/metaManager/cellsFunctionRead';
import { colToPropOrIndex } from '../../helpers/columnProp';
import type { CellProperties } from '../../settings';
import { LICENSE, PLUGIN_DEPS } from './feature.generated';

export type OperationType = 'conjunction' | 'disjunction' | 'disjunctionWithExtraCondition';

export interface ConditionId {
  name: string;
  args: unknown[];
}

export interface ColumnConditions {
  column: number;
  conditions: ConditionId[];
  operation: OperationType;
}

/**
 * A filter condition a column offers, as {@link Filters#getAvailableConditions} returns it.
 */
export interface AvailableCondition {
  /**
   * The condition name that {@link Filters#addCondition} takes and {@link Filters#exportConditions} returns.
   */
  name: string;
  /**
   * The number of arguments the condition takes.
   */
  inputsCount: number;
}

/**
 * The object form of the grid-level `filters` option.
 *
 * A closed interface on purpose: before 19.0 the option was typed `boolean | object`, so a
 * misspelled key or a wrong value type compiled and was silently ignored at runtime.
 */
export interface FiltersSettings {
  /**
   * `'show'` filters only the values shown in the "Filter by value" list, `'apply'` applies the
   * search term as the filter.
   */
  searchMode?: 'show' | 'apply';
  /**
   * `false` leaves the rows frozen by `fixedRowsTop` and `fixedRowsBottom` out of the filter.
   */
  filterFixedRows?: boolean;
  /**
   * The operators the "Filter by condition" lists offer: an allow-list, `{ exclude }`, or one rule
   * per data type.
   */
  availableConditions?: AvailableConditions;
  /**
   * The parts of the Filters panel the column menu shows, in the order they are drawn and reached with Tab.
   * A list that leaves out `'buttons'` draws no OK and Cancel buttons, and the plugin logs no message.
   * <kbd>Enter</kbd> applies the filter only with `searchMode: 'apply'`. OK changes only the parts the panel draws.
   */
  panel?: FiltersPanelPart[];
  /**
   * How many conditions the "Filter by condition" part offers. With `2`, the And/Or choice sits between them.
   */
  conditions?: 1 | 2;
}

/**
 * A part of the Filters panel: the conditions (with the And/Or choice), the list of values, or the OK and Cancel
 * buttons.
 */
export type FiltersPanelPart = 'byCondition' | 'byValue' | 'buttons';

/**
 * The `filters` object accepted inside `columns`. `availableConditions`, `panel`, and `conditions` are read per
 * column; the other settings are resolved once for the whole grid.
 */
export interface FiltersColumnSettings {
  /**
   * The operators this column's "Filter by condition" lists offer. Replaces the grid-level value.
   */
  availableConditions?: AvailableConditions;
  /**
   * The parts of the Filters panel this column's menu shows. Replaces the grid-level value.
   * A list that leaves out `'buttons'` draws no OK and Cancel buttons.
   */
  panel?: FiltersPanelPart[];
  /**
   * How many conditions this column's "Filter by condition" part offers. Replaces the grid-level value.
   */
  conditions?: 1 | 2;
}

export const PLUGIN_KEY = 'filters';
export const PLUGIN_PRIORITY = 250;
const AVAILABLE_CONDITIONS_KEY = 'availableConditions';
const PANEL_KEY = 'panel';
const CONDITIONS_KEY = 'conditions';
const PANEL_PARTS: FiltersPanelPart[] = ['byCondition', 'byValue', 'buttons'];
const SECTION_KEY = 'filters';
/**
 * The keys the parts of the panel had as items of the column menu, until 20.0.
 */
const REMOVED_MENU_KEYS = [
  'filter_by_condition', 'filter_operators', 'filter_by_condition2', 'filter_by_value', 'filter_action_bar',
];
/**
 * The part of the panel each of those keys stands for. The keys are deprecated: a `dropdownMenu` list that names
 * them still shows these parts, until 21.0.
 */
const DEPRECATED_MENU_KEY_PARTS: Record<string, FiltersPanelPart> = {
  filter_by_condition: 'byCondition',
  filter_operators: 'byCondition',
  filter_by_condition2: 'byCondition',
  filter_by_value: 'byValue',
  filter_action_bar: 'buttons',
};
/**
 * The per-column settings read from a `filters` object inside `columns`.
 */
const COLUMN_SETTING_KEYS = [AVAILABLE_CONDITIONS_KEY, PANEL_KEY, CONDITIONS_KEY];

/**
 * Tells whether a value is a valid `panel` setting: a list of distinct parts.
 *
 * @param {*} value The value to test.
 * @returns {boolean}
 */
function isPanelSetting(value: unknown): value is FiltersPanelPart[] {
  return Array.isArray(value) && value.every(part => PANEL_PARTS.includes(part)) &&
    new Set(value).size === value.length;
}

/**
 * Tells whether a value is a valid `conditions` setting.
 *
 * @param {*} value The value to test.
 * @returns {boolean}
 */
function isConditionsSetting(value: unknown): value is 1 | 2 {
  return value === 1 || value === 2;
}
const DATA_TYPES = Object.keys(TYPES);
const KNOWN_CONDITION_NAMES = new Set(
  [...DATA_TYPES, TYPE_CHECKBOX].flatMap(getStockConditionNames).filter(name => name !== SEPARATOR)
);
const SHORTCUTS_GROUP = PLUGIN_KEY;

/**
 * Default for the `filterFixedRows` option: the rows pinned by `fixedRowsTop` and `fixedRowsBottom`
 * take part in filtering, which is what the plugin has always done. Flipping this constant is a
 * breaking change - a grid whose footer row happens not to match its own filter would start
 * keeping that row on screen.
 *
 * The sibling option on the sorting side, `columnSorting`'s `sortFixedRows`, defaults the other way
 * round, because 18.0.0 had already shipped "pinned rows stay put" for sorting before the option
 * existed. The two defaults therefore disagree on purpose.
 */
const FILTER_FIXED_ROWS_DEFAULT = true;

/**
 * A lazy scan of the condition names a column's menu can offer, see `#createOfferableConditionsScanner()`.
 */
interface OfferableConditionsScanner {
  offers: (name: string) => boolean;
  offered: () => Set<string>;
}

/**
 * The state `Filters#captureState()` returns: the applied conditions array itself (to tell whether it
 * changed) and a detached copy of it (to restore).
 */
interface AppliedConditionsState {
  applied: ColumnConditions[];
  conditions: ColumnConditions[];
}

/**
 * Tells whether a value is a state `Filters#captureState()` returned.
 *
 * @param {*} value The value to test.
 * @returns {boolean}
 */
function isAppliedConditionsState(value: unknown): value is AppliedConditionsState {
  return typeof value === 'object' && value !== null && 'conditions' in value && Array.isArray(value.conditions);
}

/**
 * Tells whether a value a `modifyFiltersMatchedRows` listener returned is a physical row index
 * within `0..countSourceRows - 1`.
 *
 * @param {*} value The value to test.
 * @param {number} countSourceRows The number of source rows.
 * @returns {boolean}
 */
function isPhysicalRowInRange(value: unknown, countSourceRows: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < countSourceRows;
}

/**
 * @plugin Filters
 * @class Filters
 *
 * @description
 * The plugin allows filtering the table data either by the built-in component or with the API.
 *
 * Set the `filters` option to an object to configure the plugin:
 *
 * | Option            | Possible settings                                                                                                                                             |
 * | ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
 * | `searchMode`      | `'show'`: Filter only the values shown in the list<br>`'apply'`: Apply the search term as the filter                                                         |
 * | `filterFixedRows` | `true`: Filter the whole dataset, including the frozen rows<br>`false`: Leave the rows frozen by `fixedRowsTop` and `fixedRowsBottom` out of the filter<br>Grid-level only |
 * | `availableConditions` | The operators the **Filter by condition** lists offer: an array of condition names, `{ exclude: [...] }`, or an object keyed by data type<br>Grid level and column level |
 * | `panel`           | The parts of the filter panel the column menu shows, in drawing order: `'byCondition'`, `'byValue'`, `'buttons'`. Without `'buttons'` the panel has no OK and Cancel<br>Grid level and column level |
 * | `conditions`      | `1` or `2`: how many conditions the **Filter by condition** part offers<br>Grid level and column level |
 *
 * To turn filtering off for a single column, set `filters` to `false` for that column in the
 * `columns` option. That hides the filter controls in the column's dropdown menu; the API is
 * unaffected, so {@link Filters#addCondition} still filters the column.
 *
 * To choose the operators one column offers, set `filters: { availableConditions: [...] }` for that
 * column in the `columns` option. It replaces the grid-level `availableConditions` for that column.
 *
 * @example
 * ::: only-for javascript
 * ```js
 * const container = document.getElementById('example');
 * const hot = new Handsontable(container, {
 *   data: getData(),
 *   colHeaders: true,
 *   rowHeaders: true,
 *   dropdownMenu: true,
 *   filters: true
 * });
 *
 * // keep the frozen rows out of the filter, and turn filtering off for the first column
 * const hot2 = new Handsontable(container2, {
 *   data: getData(),
 *   colHeaders: true,
 *   dropdownMenu: true,
 *   fixedRowsBottom: 1,
 *   filters: {
 *     filterFixedRows: false,
 *   },
 *   columns: [
 *     { filters: false },
 *     {},
 *   ],
 * });
 *
 * // remove "Is not between" from numeric columns, and offer three operators in the first column
 * const hot3 = new Handsontable(container3, {
 *   data: getData(),
 *   colHeaders: true,
 *   dropdownMenu: true,
 *   filters: {
 *     availableConditions: {
 *       numeric: { exclude: ['not_between'] },
 *     },
 *   },
 *   columns: [
 *     { filters: { availableConditions: ['eq', 'contains', 'empty'] } },
 *     { type: 'numeric' },
 *   ],
 * });
 * ```
 * :::
 *
 * ::: only-for react
 * ```jsx
 * <HotTable
 *   data={getData()}
 *   colHeaders={true}
 *   rowHeaders={true}
 *   dropdownMenu={true}
 *   filters={true}
 * />
 * ```
 * :::
 *
 * ::: only-for angular
 * ```ts
 * settings = {
 *   data: getData(),
 *   colHeaders: true,
 *   rowHeaders: true,
 *   dropdownMenu: true,
 *   filters: true,
 * };
 * ```
 *
 * ```html
 * <hot-table [settings]="settings"></hot-table>
 * ```
 * :::
 */
export class Filters extends BasePlugin {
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
   * Returns the default settings applied when the plugin is enabled without explicit configuration.
   */
  static get DEFAULT_SETTINGS() {
    return {
      searchMode: 'show',
      filterFixedRows: FILTER_FIXED_ROWS_DEFAULT,
      availableConditions: undefined,
      panel: [...PANEL_PARTS],
      conditions: 2,
    };
  }

  /**
   * Returns validator functions for each plugin setting to verify their values are valid before applying them.
   */
  static get SETTINGS_VALIDATORS() {
    return {
      searchMode: (value: unknown) => typeof value === 'string' && ['show', 'apply'].includes(value),
      filterFixedRows: (value: unknown) => typeof value === 'boolean',
      availableConditions: (value: unknown) => isAvailableConditionsSetting(value),
      // `undefined` resets the setting to its default, as it does for `availableConditions`: a wrapper prop left
      // unset sends it.
      panel: (value: unknown) => value === undefined || isPanelSetting(value),
      conditions: (value: unknown) => value === undefined || isConditionsSetting(value),
    };
  }

  /**
   * Returns the list of plugin dependencies required before this plugin can be initialized.
   */
  static get PLUGIN_DEPS() {
    return [...PLUGIN_DEPS];
  }

  /**
   * Returns the license token of the plugin, its display name, where it is checked, and the tokens it
   * requires.
   */
  static get LICENSE() {
    return LICENSE;
  }

  /**
   * Instance of {@link DropdownMenu}.
   *
   * @private
   * @type {DropdownMenu}
   */
  dropdownMenuPlugin: DropdownMenu | null = null;
  /**
   * Instance of {@link ConditionCollection}.
   *
   * @private
   * @type {ConditionCollection}
   */
  conditionCollection: ConditionCollection | null = null;
  /**
   * Instance of {@link ConditionUpdateObserver}.
   *
   * @private
   * @type {ConditionUpdateObserver}
   */
  conditionUpdateObserver: ConditionUpdateObserver | null = null;
  /**
   * Map, where key is component identifier and value represent `BaseComponent` element or it derivatives.
   *
   * @private
   * @type {Map}
   */
  components = new Map<string, BaseComponent | null>([
    ['filter_by_condition', null],
    ['filter_operators', null],
    ['filter_by_condition2', null],
    ['filter_by_value', null],
    ['filter_action_bar', null]
  ]);
  /**
   * Map of skipped rows by plugin.
   *
   * @private
   * @type {null|TrimmingMap}
   */
  filtersRowsMap: TrimmingMap | null = null;
  /**
   * Stores the previous state of the condition stack before the latest filter operation.
   * This is used in the `beforeFilter` plugin to allow performing the undo operation.
   *
   * @type {Array}
   */
  #previousConditionStack: ColumnConditions[] = [];

  /**
   * Snapshot of `#previousConditionStack` at the start of `filter()` when the DataProvider plugin is active.
   * Used to restore filter UI after `fetchRows` fails (the fetch request used the in-collection state; this holds the last committed stack).
   *
   * @type {Array}
   */
  #dataProviderFilterRollbackStack: ColumnConditions[] = [];

  /**
   * Memoized result of `#getPinnedRows()`, or `undefined` while nothing is memoized.
   *
   * Resolving the pinned rows walks every physical row against the other plugins' trimming maps,
   * and one `filter()` asks for them once per filtered column plus once for the trimmed-state pass.
   * The memo is only sound for the length of that call, so `filter()` clears it on the way in and
   * on the way out - the row order and the `fixedRows*` options can both change between calls.
   *
   * @type {Set<number>|null|undefined}
   */
  #pinnedRowsCache: Set<number> | null | undefined;
  /**
   * Whether a trimming pass is running, which is the only scope `#pinnedRowsCache` is valid in.
   *
   * @type {boolean}
   */
  #isFilterPassActive = false;
  /**
   * The pinned rows the trimming map currently reflects: the set the last trimming pass exempted,
   * `null` when it exempted nothing, or `undefined` when that is unknown.
   *
   * Lets a sort or a row move skip the re-apply when it left the same physical rows pinned. It
   * names PHYSICAL rows, so anything that renumbers them (an insert, a remove, a data reload) sets
   * it back to `undefined`.
   *
   * @type {Set<number>|null|undefined}
   */
  #appliedPinnedRows: Set<number> | null | undefined;
  /**
   * Whether the rows may have moved since the exemption was last applied, so the next full render
   * has to check it. See `#onBeforeRender`.
   *
   * @type {boolean}
   */
  #isPinnedRowCheckPending = false;

  /**
   * The grid-level panel keys (`panel`, `conditions`) the user set and did not reset to `undefined`. The plugin
   * merges each `filters` object into the previous one, so a key an earlier object set stays set when a later
   * object leaves it out, and the deprecated `dropdownMenu` keys must not override it then.
   *
   * @type {Set<string>}
   */
  #userSetPanelKeys: Set<string> = new Set();

  /**
   * Initializes the plugin and registers the column header hook needed to inject the filter UI.
   */
  constructor(hotInstance: HotInstance) {
    super(hotInstance);
    // One listener for the enable/disable functionality
    this.hot.addHook('afterGetColHeader', this.#onAfterGetColHeader);
  }

  /**
   * @private
   */
  #getConditionComponent(id: 'filter_by_condition' | 'filter_by_condition2'): ConditionComponent | null {
    return (this.components.get(id) as ConditionComponent | null | undefined) ?? null;
  }

  /**
   * @private
   */
  #getOperatorsComponent(): OperatorsComponent | null {
    return (this.components.get('filter_operators') as OperatorsComponent | null | undefined) ?? null;
  }

  /**
   * @private
   */
  #getValueComponent(): ValueComponent | null {
    return (this.components.get('filter_by_value') as ValueComponent | null | undefined) ?? null;
  }

  /**
   * Makes the conditions on screen the ones a failed DataProvider fetch rolls back to. The DataProvider plugin
   * calls it when the view the grid shows changes: the rollback target is otherwise whatever the last server
   * filter action left, possibly in another view. The conditions on screen also become the previous ones the next
   * filter pass starts from, since that pass derives its rollback target from them. Does nothing while this plugin
   * is disabled. Internal; not public API.
   *
   * @private
   */
  _resetDataProviderRollback(): void {
    if (!this.enabled) {
      return;
    }

    this.#previousConditionStack = this.exportConditions();
    this.#dataProviderFilterRollbackStack = this.exportConditions();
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
   * Gets the data type whose stock condition list a column offers. While a DataProvider backs the grid, a
   * `checkbox` column offers the plain `text` list, without "Is checked" and "Is unchecked": the server
   * evaluates the conditions, and a backend written before those two existed would ignore them and return
   * every row under a filter the header shows as active.
   *
   * @param {string} type The column's data type.
   * @returns {string}
   */
  #getStockListType(type: string): string {
    return type === TYPE_CHECKBOX && this.#isDataProviderActive() ? TYPE_TEXT : type;
  }

  /**
   * Whether this grid exempts its frozen rows from filtering at all.
   *
   * Deliberately separate from "how many rows are pinned right now": those counts are zero both
   * when the grid never opted in AND when the last overlay was just cleared. Reading the counts to
   * decide whether to act conflates the two, so clearing `fixedRowsTop` would skip the re-filter
   * and leave a row on screen that nothing pins any more.
   *
   * @private
   */
  #isFixedRowExemptionActive(): boolean {
    // A data provider filters server-side, and the request carries no notion of a pinned row, so
    // exempting rows locally would only make the grid disagree with the server's own result.
    return !this.#isDataProviderActive() && this.getSetting('filterFixedRows') === false;
  }

  /**
   * How many rows each overlay pins, or zeros while `filterFixedRows` keeps them in the filter.
   *
   * Read straight from the grid settings on every call, the same way `fixedRowsTop` and
   * `fixedRowsBottom` themselves are read, so `updateSettings` needs no wiring of its own.
   *
   * @private
   */
  #getPinnedRowCounts(): { top: number, bottom: number } {
    if (!this.#isFixedRowExemptionActive()) {
      return { top: 0, bottom: 0 };
    }

    const { fixedRowsTop, fixedRowsBottom } = this.hot.getSettings();

    // `Number(x) || 0` rather than `?? 0`, to match how `TableView` reads the same two options.
    // `Math.max` alone lets a non-numeric value through as NaN, which silently empties the
    // value-list loop that counts up to it.
    return {
      top: Math.max(0, Number(fixedRowsTop) || 0),
      bottom: Math.max(0, Number(fixedRowsBottom) || 0),
    };
  }

  /**
   * The physical rows the filter must leave alone, or `null` when every row is in scope.
   *
   * `null` rather than an empty set, so the read loops can skip the membership test entirely on a
   * grid that pins nothing - which is every grid that has not opted in.
   *
   * The rows are resolved from the rows the grid SHOWS, minus the ones this plugin's own map is
   * trimming. The raw index sequence cannot answer it: it still holds rows that `trimRows` or a
   * collapsed `nestedRows` parent removed, while the two overlays freeze the first and last
   * VISIBLE rows - so on such a grid the sequence names rows that are not pinned and misses the
   * ones that are. This plugin's own trim is excluded because it is the thing being recomputed;
   * counting it would let the pinned set drift with each pass.
   *
   * Memoized for the duration of one trimming pass, where every column read asks again.
   *
   * @private
   */
  #getPinnedRows(): Set<number> | null {
    if (this.#pinnedRowsCache !== undefined) {
      return this.#pinnedRowsCache;
    }

    const pinnedRows = this.#resolvePinnedRows();

    // Stored ONLY while a trimming pass is running. Every other caller - the value list, which is built
    // on each menu opening - must resolve afresh: nothing clears the memo between those calls, and
    // with no condition applied there is no `filter()` to clear it, so a later `fixedRows*` change
    // or row move would keep being answered from the set this call resolved.
    if (this.#isFilterPassActive) {
      this.#pinnedRowsCache = pinnedRows;
    }

    return pinnedRows;
  }

  /**
   * Resolves the pinned rows from the current row order and `fixedRows*` counts, bypassing the memo.
   */
  #resolvePinnedRows(): Set<number> | null {
    const { top, bottom } = this.#getPinnedRowCounts();

    if (top === 0 && bottom === 0) {
      return null;
    }

    // Visual order, so the two overlays freeze the rows the user actually sees. `getIndexesSequence()`
    // carries the sort permutation, and the rows another plugin trims are dropped from it here.
    const visibleRows = this.#getRowSequenceUntrimmedBy(map => map !== this.filtersRowsMap);
    const resolved = getPinnedPhysicalRows(visibleRows, top, bottom);

    return resolved.size > 0 ? resolved : null;
  }

  /**
   * Returns the physical rows of `getIndexesSequence()` (visual order, sort and row moves included)
   * that none of the selected trimming maps trims. The maps are read once per call, not per row.
   *
   * @param {Function} isCountedMap Decides whether a trimming map's trimmed rows are dropped.
   * @returns {number[]}
   */
  #getRowSequenceUntrimmedBy(isCountedMap: (map: TrimmingMap) => boolean): number[] {
    const countedMaps = (this.hot.rowIndexMapper.trimmingMapsCollection.get() as TrimmingMap[])
      .filter(isCountedMap);

    return this.hot.rowIndexMapper.getIndexesSequence()
      .filter(physicalRow => !countedMaps.some(map => map.getValueAtIndex(physicalRow) === true));
  }

  /**
   * Whether a trimming map flagged `keepsRowsInFilterScope` currently trims at least one row - a
   * collapsed nested parent. Only then can a row in the value list's scope lack a visual index.
   *
   * @returns {boolean}
   */
  #hasRowsFoldedInFilterScope(): boolean {
    return (this.hot.rowIndexMapper.trimmingMapsCollection.get() as TrimmingMap[])
      .some(map => map.keepsRowsInFilterScope && !map.isAllDefault() && map.getValues().includes(true));
  }

  /**
   * Returns the physical rows a column with no conditions of its own lists in its "Filter by value"
   * list, in visual order (`getIndexesSequence()` carries the sort permutation and row moves).
   *
   * A row is left out when any trimming map trims it, except a map that declares
   * `keepsRowsInFilterScope` - a collapsed nested parent only folds its children away, and the
   * filter still evaluates them. This plugin's own map counts as trimming on purpose: it holds the
   * other columns' result, so the rows they filtered out stay off this column's list. The pinned rows
   * stay out too, resolved through the same set `_readColumn()` excludes.
   *
   * @private
   */
  #getRowsInValueListScope(): number[] {
    const scopeRows = this.#getRowSequenceUntrimmedBy(map => !map.keepsRowsInFilterScope);
    const pinnedRows = this.#getPinnedRows();

    if (pinnedRows === null) {
      return scopeRows;
    }

    return scopeRows.filter(physicalRow => !pinnedRows.has(physicalRow));
  }

  /**
   * Tells the plugin that the rows pinned by `fixedRowsTop` and `fixedRowsBottom` changed without an
   * `updateSettings()` call (the freeze bar writes the counts straight on the table meta), so the
   * next full render re-checks which rows `filterFixedRows: false` exempts. Does nothing while this plugin is
   * disabled. Internal; not public API.
   *
   * @private
   */
  _markPinnedRowsStale(): void {
    if (!this.enabled) {
      return;
    }

    this.#markPinnedRowsStale(false);
  }

  /**
   * Marks the exemption as possibly stale, for the next full render to check.
   *
   * The exemption is applied while trimming, so nothing re-applies it on its own when the rows move
   * underneath: changing `fixedRows*`, inserting or removing a row at either end, moving rows or
   * sorting all can change WHICH rows are pinned, and the trimming map still holds the answer from
   * the previous pass. Only marking here, and checking once the operation has finished, is what
   * keeps the check correct: `alter()` lowers `fixedRows*` only after `afterRemoveRow`, the index
   * mapper fires the sequence hook before it updates the trimming maps, and a sort fires it on an
   * intermediate order. A pass run at any of those points works from a state that is about to change.
   *
   * Pass `true` for a change that renumbers the physical rows (an insert, a remove, a reload). The
   * last pass's set then names other rows, so it cannot be compared: after `insert_row_above` at 0
   * it reads `{0}` before and after, while the row behind it changed.
   */
  #markPinnedRowsStale(isRenumbered: boolean) {
    if (isRenumbered) {
      this.#appliedPinnedRows = undefined;
    }

    this.#isPinnedRowCheckPending = true;
  }

  /**
   * Re-applies the exemption when the pinned rows are no longer the ones the last pass exempted.
   *
   * A quiet pass: it rewrites the trimming map from the current conditions and nothing else. It
   * fires no `beforeFilter`/`afterFilter` (so UndoRedo records nothing and DataProvider fetches
   * nothing) and does not move the selection - the conditions did not change, only which rows are
   * frozen. Only grids that opted in and are actually filtering pay for the comparison.
   */
  #reapplyPinnedRowExemption() {
    // Cleared first, so a render started from inside this pass (by a hook the trim's cache update
    // reaches) finds nothing to do instead of re-entering.
    this.#isPinnedRowCheckPending = false;

    // The OPTION, not the current counts: clearing the last `fixedRows*` count makes the counts
    // zero, and gating on them would read that as "this grid never opted in" and skip the pass
    // that puts the no-longer-pinned rows back under the conditions.
    if (!this.#isFixedRowExemptionActive() ||
        !this.conditionCollection ||
        this.conditionCollection.isEmpty() ||
        this.#arePinnedRowsApplied()) {
      return;
    }

    this.#runTrimmingPass(() => this.#writeTrimmedRows());
  }

  /**
   * Runs a trimming pass inside the pinned-rows memo scope, restoring the outer scope afterwards.
   *
   * Restored rather than reset, because `filter()` renders while its own pass is still open, and a
   * quiet pass started from that render must not close the outer one. Released in a `finally`,
   * because the hooks `filter()` fires are host code and may throw, and a memo surviving the call
   * would answer the next read from this pass's row order.
   */
  #runTrimmingPass<T>(pass: () => T): T {
    const outerCache = this.#pinnedRowsCache;
    const wasFilterPassActive = this.#isFilterPassActive;

    this.#pinnedRowsCache = undefined;
    this.#isFilterPassActive = true;

    try {
      return pass();
    } finally {
      this.#isFilterPassActive = wasFilterPassActive;
      this.#pinnedRowsCache = outerCache;
    }
  }

  /**
   * Gets the `filters` value a column declares itself, or `undefined` when it declares none.
   *
   * Only an OWN property of the column meta is a per-column answer. Column meta inherits from the
   * grid meta through the prototype chain, so a plain read would also see the grid-level `filters`
   * value - and report every column as opted out on a grid built with `filters: false` whose plugin
   * was switched on afterwards through `enablePlugin()`.
   */
  #getOwnColumnSettings(visualColumn: number): unknown {
    const columnMeta = this.hot.getColumnMeta(visualColumn) as Record<string, unknown>;

    return hasOwnProperty(columnMeta, PLUGIN_KEY) ? columnMeta[PLUGIN_KEY] : undefined;
  }

  /**
   * Writes the trimming map from the current conditions, with the pinned rows exempt, records the
   * exempted set, and answers whether any row is left visible. Must run inside `#runTrimmingPass()`.
   */
  #writeTrimmedRows(): boolean {
    const dataFilter = this._createDataFilter();
    const rowIndexesToShow = this.#modifyMatchedRows(dataFilter.filter(), this.conditionCollection);
    const rowIndexesToShowAssertion = createArrayAssertion(rowIndexesToShow);
    const countSourceRows = this.hot.countSourceRows();
    // `getDataMapAtColumn()` never handed the pinned rows to the conditions, so they are absent
    // from `rowIndexesToShow` and would be trimmed here as "did not match". Put them back.
    const pinnedRows = this.#getPinnedRows();
    // Build the trimmed-state array in a single pass (`true` marks a row hidden by the filter), then
    // write it to the map in one bulk `setValues` call. The previous approach scanned the dataset
    // twice (a `clear()` that rebuilt the whole array, then a `rangeEach` pass) and fired a map
    // `change` per trimmed row; for large datasets that was a measurable share of `filter()` time.
    const trimmedRowsState = new Array(countSourceRows);

    for (let physicalRow = 0; physicalRow < countSourceRows; physicalRow++) {
      trimmedRowsState[physicalRow] = !rowIndexesToShowAssertion(physicalRow);
    }

    pinnedRows?.forEach((physicalRow) => {
      trimmedRowsState[physicalRow] = false;
    });

    this.hot.batchExecution(() => {
      this.filtersRowsMap?.setValues(trimmedRowsState);
    }, true);

    // This write answers every check queued so far. One queued after it - a row move made from
    // `afterFilter` - stays pending for the render that ends `filter()`.
    this.#appliedPinnedRows = pinnedRows;
    this.#isPinnedRowCheckPending = false;

    // The visible rows are the matches plus the pinned rows, so an empty match list no longer
    // means an empty grid.
    return rowIndexesToShow.length > 0 || pinnedRows !== null;
  }

  /**
   * Gets the matching rows whose every conditioned column reads empty - the rows that match only
   * through blank cells. A value reads empty the way the conditions see it: through `_readColumn()`,
   * so a `valueGetter` and the `modifyData` hook apply, and after `toEmptyString()`.
   *
   * @param {number[]} matchedRows Physical indexes of the matching rows, ascending.
   * @param {ConditionCollection | null | undefined} conditionCollection The conditions the rows were
   * matched with.
   * @returns {number[]} Physical indexes of the blank-only matches, ascending.
   */
  #getBlankMatchedRows(matchedRows: number[], conditionCollection: ConditionCollection | null | undefined): number[] {
    const conditionedColumns = conditionCollection?.getFilteredColumns() ?? [];

    if (conditionedColumns.length === 0) {
      return [];
    }

    let blankRows = matchedRows;

    // Each column narrows the candidates down, so a later column reads only the rows still blank.
    for (let index = 0; index < conditionedColumns.length && blankRows.length > 0; index++) {
      const { rows, values } = this._readColumn(conditionedColumns[index], blankRows);

      blankRows = rows.filter((_, entryIndex) => values[entryIndex] === '');
    }

    return blankRows;
  }

  /**
   * Passes the rows that match every condition through the `modifyFiltersMatchedRows` hook, once per
   * filter pass, and normalizes what the listeners return: only integers within the source row
   * range are kept, ascending and without duplicates, so a listener cannot corrupt the trimming map.
   * A listener that returns no array leaves the matches as they are. A grid with no listener skips
   * the hook and keeps the matches unchanged, and reads no cell for the blank test.
   *
   * @param {number[]} matchedRows Physical indexes of the matching rows, ascending.
   * @param {ConditionCollection | null | undefined} conditionCollection The conditions the rows were
   * matched with - the whole stack, or the subset a value list is built from.
   * @returns {number[]} Physical indexes of the rows to keep, ascending.
   */
  #modifyMatchedRows(matchedRows: number[], conditionCollection: ConditionCollection | null | undefined): number[] {
    if (!this.hot.hasHook('modifyFiltersMatchedRows')) {
      return matchedRows;
    }

    const modifiedRows: unknown = this.hot.runHooks(
      'modifyFiltersMatchedRows',
      matchedRows.slice(),
      this.#getBlankMatchedRows(matchedRows, conditionCollection),
    );

    if (!Array.isArray(modifiedRows)) {
      return matchedRows;
    }

    const countSourceRows = this.hot.countSourceRows();
    const isKept = new Uint8Array(countSourceRows);

    modifiedRows.forEach((physicalRow: unknown) => {
      if (isPhysicalRowInRange(physicalRow, countSourceRows)) {
        isKept[physicalRow] = 1;
      }
    });

    const rowsToKeep: number[] = [];

    for (let physicalRow = 0; physicalRow < countSourceRows; physicalRow++) {
      if (isKept[physicalRow] === 1) {
        rowsToKeep.push(physicalRow);
      }
    }

    return rowsToKeep;
  }

  /**
   * Whether the rows pinned now are exactly the physical rows the last trimming pass exempted.
   *
   * Resolved afresh, never through the memo: `filter()` renders while its pass is open, and the
   * memo there is the very set recorded as applied, so a move made from `afterFilter` would
   * compare equal to itself.
   */
  #arePinnedRowsApplied(): boolean {
    const appliedRows = this.#appliedPinnedRows;

    if (appliedRows === undefined) {
      return false;
    }

    const pinnedRows = this.#resolvePinnedRows();

    if (appliedRows === null || pinnedRows === null) {
      return appliedRows === pinnedRows;
    }

    if (appliedRows.size !== pinnedRows.size) {
      return false;
    }

    for (const physicalRow of pinnedRows) {
      if (!appliedRows.has(physicalRow)) {
        return false;
      }
    }

    return true;
  }

  /**
   * Whether a column takes part in filtering at all.
   *
   * Whether the plugin runs at all is `BasePlugin`'s question, not this one's.
   *
   * @private
   */
  #isColumnFilterable(visualColumn = this.getSelectedColumn()?.visualIndex ?? -1): boolean {
    if (visualColumn < 0) {
      return true;
    }

    return this.#getOwnColumnSettings(visualColumn) !== false;
  }

  /**
   * Warns once per grid about per-column `filters` objects and `availableConditions` values that do
   * not do what they say.
   *
   * Scanned over every column rather than raised from the visibility check or a menu opening, so a
   * grid with no dropdown menu, or a column whose menu is never opened, still gets the message – the
   * docs promise it is logged once per grid, not once per menu opening. A visibility predicate is
   * also the wrong place for a side effect.
   *
   * @private
   */
  #warnAboutPerColumnSettingsObjects = () => {
    const columnCount = this.hot.countCols();

    this.#warnAboutAvailableConditionsProblems(this.getSetting(AVAILABLE_CONDITIONS_KEY));
    this.#warnAboutRemovedMenuKeys();

    for (let visualColumn = 0; visualColumn < columnCount; visualColumn++) {
      const columnSettings = this.#getOwnColumnSettings(visualColumn);

      if (isObject(columnSettings)) {
        this.#warnAboutColumnSettingsObject(columnSettings as Record<string, unknown>);
      }

      this.#warnAboutOffListConditions(visualColumn);
    }
  };

  /**
   * Warns when the `dropdownMenu` setting lists a key the parts of the panel had as menu items until 20.0. Such a
   * key still places the panel and picks its parts (`#getDeprecatedPanelSettings()`); this names what replaces
   * it. A list given as a function is not read here.
   */
  #warnAboutRemovedMenuKeys() {
    if (this.#readDeprecatedMenuKeys().length > 0) {
      warnAboutRemovedMenuKeys(this.hot.rootElement, REMOVED_MENU_KEYS);
    }
  }

  /**
   * Reads the keys the parts of the panel had until 20.0 from the `dropdownMenu` setting, in the order listed: the
   * string entries of the array form, and the keys and string values of the object form of `items`. An object entry
   * of the array form is an item of its own, whatever its `key`. A list given as a function is not read.
   *
   * @returns {string[]}
   */
  #readDeprecatedMenuKeys(): string[] {
    const settings = this.hot.getSettings().dropdownMenu as unknown;
    const list = isObject(settings) ? (settings as Record<string, unknown>).items : settings;
    let keys: unknown[] = [];

    if (Array.isArray(list)) {
      keys = list as unknown[];

    } else if (isObject(list)) {
      keys = [...Object.keys(list as object), ...Object.values(list as Record<string, unknown>)];
    }

    return keys.filter((key): key is string => typeof key === 'string' && REMOVED_MENU_KEYS.includes(key));
  }

  /**
   * Translates the keys the parts of the panel had until 20.0 into the `panel` and `conditions` settings they
   * meant: a part is drawn where its first key is listed, `filter_by_condition`, `filter_operators`, and
   * `filter_by_condition2` make the conditions part, and the second condition comes with `filter_operators` or
   * `filter_by_condition2`. Returns `null` when the setting lists none of the keys.
   *
   * @returns {{ panel: FiltersPanelPart[], conditions: 1 | 2 } | null}
   */
  #getDeprecatedPanelSettings(): { panel: FiltersPanelPart[]; conditions: 1 | 2 } | null {
    const keys = this.#readDeprecatedMenuKeys();

    if (keys.length === 0) {
      return null;
    }

    const panel: FiltersPanelPart[] = [];

    keys.forEach((key) => {
      const part = DEPRECATED_MENU_KEY_PARTS[key];

      if (!panel.includes(part)) {
        panel.push(part);
      }
    });

    return {
      panel,
      conditions: keys.some(key => key === 'filter_operators' || key === 'filter_by_condition2') ? 2 : 1,
    };
  }

  /**
   * Warns about one per-column `filters` object.
   *
   * It is read for `availableConditions` only. An object with any other key, or with no key at all,
   * warns, because it does nothing there. An invalid `availableConditions` value warns too, because
   * the column then falls back to the grid-level one.
   */
  #warnAboutColumnSettingsObject(settings: Record<string, unknown>) {
    const keys = Object.keys(settings);

    if (keys.length === 0 || keys.some(key => !COLUMN_SETTING_KEYS.includes(key))) {
      warnAboutPerColumnFilterSettings(this.hot.rootElement, PLUGIN_KEY);
    }

    // An own `undefined` (a wrapper prop left unset) falls back to the grid-level value without a warning.
    const isInvalidOwn = (key: string, isValid: (value: unknown) => boolean) =>
      settings[key] !== undefined && !isValid(settings[key]);

    if (isInvalidOwn(PANEL_KEY, isPanelSetting) || isInvalidOwn(CONDITIONS_KEY, isConditionsSetting)) {
      warnAboutInvalidColumnPanelSettings(this.hot.rootElement, PLUGIN_KEY);
    }

    if (!hasOwnProperty(settings, AVAILABLE_CONDITIONS_KEY)) {
      return;
    }

    const value = settings[AVAILABLE_CONDITIONS_KEY];

    if (isAvailableConditionsSetting(value)) {
      this.#warnAboutAvailableConditionsProblems(value);
    } else {
      warnAboutInvalidColumnAvailableConditions(this.hot.rootElement, PLUGIN_KEY);
    }
  }

  /**
   * Warns about the condition names no data type offers, and the per-type keys no list exists for,
   * in a valid `availableConditions` value.
   */
  #warnAboutAvailableConditionsProblems(setting: unknown) {
    findAvailableConditionsProblems(setting, TYPES, SEPARATOR, [...KNOWN_CONDITION_NAMES]).forEach((problem) => {
      if (problem.kind === 'unknownName') {
        warnAboutUnknownCondition(this.hot.rootElement, problem.name);
      } else {
        warnAboutUnknownConditionsDataType(this.hot.rootElement, problem.dataType, DATA_TYPES);
      }
    });
  }

  /**
   * Warns about the allow-listed conditions that exist, but not in the list a column uses.
   *
   * The column's type is read from its column meta, not from every cell as the menu does, because
   * this runs for every column on every scan.
   */
  #warnAboutOffListConditions(visualColumn: number) {
    const setting = this._getAvailableConditionsSetting(visualColumn);

    if (setting === undefined) {
      return;
    }

    const { type } = this.hot.getColumnMeta(visualColumn);
    const columnType = typeof type === 'string' ? type : 'text';
    const listType = getConditionListType(columnType);
    const rule = resolveAvailableConditionsRule(setting, listType);

    findOffListNames(rule, getStockConditionNames(this.#getStockListType(columnType)), SEPARATOR)
      .filter(name => KNOWN_CONDITION_NAMES.has(name))
      .forEach(name => warnAboutUnavailableCondition(this.hot.rootElement, name, columnType, listType));
  }

  /**
   * Checks if the plugin is enabled in the handsontable settings. This method is executed in {@link Hooks#beforeInit}
   * hook and if it returns `true` then the {@link Filters#enablePlugin} method is called.
   *
   * @returns {boolean}
   */
  isEnabled(): boolean {
    /* eslint-disable no-unneeded-ternary */
    return this.hot.getSettings()[PLUGIN_KEY] ? true : false;
  }

  /**
   * Enables the plugin functionality for this Handsontable instance.
   */
  enablePlugin() {
    if (this.enabled) {
      return;
    }

    this.filtersRowsMap = this.hot.rowIndexMapper.createAndRegisterIndexMap(this.pluginName ?? '', 'trimming');
    this.dropdownMenuPlugin = this.hot.getPlugin('dropdownMenu');

    const dropdownSettings = this.hot.getSettings().dropdownMenu;
    const uiContainerCandidate = typeof dropdownSettings === 'object'
      ? (dropdownSettings as Record<string, unknown>).uiContainer : null;
    const menuContainer = isHTMLElement(uiContainerCandidate)
      ? uiContainerCandidate
      : this.hot.rootPortalElement;
    const addConfirmationHooks = (component: BaseComponent) => {
      component.addLocalHook('accept', () => this.#onActionBarSubmit('accept'));
      component.addLocalHook('cancel', () => this.#onActionBarSubmit('cancel'));
      component.addLocalHook('change',
        (command: Record<string, unknown>) => this.#onComponentChange(component, command));

      return component;
    };

    const filterByConditionLabel = () => `${this.hot.getTranslatedPhrase(constants.FILTERS_DIVS_FILTER_BY_CONDITION)}:`;
    const filterValueLabel = () => `${this.hot.getTranslatedPhrase(constants.FILTERS_DIVS_FILTER_BY_VALUE)}:`;
    // Re-read on every menu opening, never captured: it answers for the column the menu was opened
    // on, and `updateSettings` can change the answer without the plugin being re-enabled.
    const hiddenForColumn = () => !this.#isColumnFilterable();

    if (!this.components.get('filter_by_condition')) {
      const conditionComponent = new ConditionComponent(this.hot, {
        id: 'filter_by_condition',
        name: filterByConditionLabel,
        addSeparator: false,
        hiddenWhen: hiddenForColumn,
        menuContainer
      });

      conditionComponent.addLocalHook('afterClose', () => this.#onSelectUIClosed());

      this.components.set('filter_by_condition', addConfirmationHooks(conditionComponent));
    }

    if (!this.components.get('filter_operators')) {
      this.components.set('filter_operators', new OperatorsComponent(this.hot, {
        id: 'filter_operators',
        name: 'Operators',
        hiddenWhen: hiddenForColumn,
      }));
    }

    if (!this.components.get('filter_by_condition2')) {
      const conditionComponent = new ConditionComponent(this.hot, {
        id: 'filter_by_condition2',
        name: '',
        addSeparator: true,
        hiddenWhen: hiddenForColumn,
        menuContainer,
        selectLabel: constants.FILTERS_LABELS_SECOND_CONDITION,
      });

      conditionComponent.addLocalHook('afterClose', () => this.#onSelectUIClosed());

      this.components.set('filter_by_condition2', addConfirmationHooks(conditionComponent));
    }

    if (!this.components.get('filter_by_value')) {
      const searchMode = this.getSetting('searchMode');

      this.components.set('filter_by_value', addConfirmationHooks(new ValueComponent(this.hot, {
        id: 'filter_by_value',
        name: filterValueLabel,
        searchMode,
        hiddenWhen: () => this.#isDataProviderActive() || hiddenForColumn(),
      })));
    }

    if (!this.components.get('filter_action_bar')) {
      this.components.set('filter_action_bar', addConfirmationHooks(new ActionBarComponent(this.hot, {
        id: 'filter_action_bar',
        name: 'Action bar',
        hiddenWhen: hiddenForColumn,
      })));
    }

    if (!this.conditionCollection) {
      this.conditionCollection = new ConditionCollection(this.hot);
    }

    if (!this.conditionUpdateObserver) {
      this.conditionUpdateObserver = new ConditionUpdateObserver(
        this.hot,
        this.conditionCollection,
        (physicalColumn: number, physicalRows?: number[]) =>
          this._readColumn(physicalColumn, physicalRows),
        (matchedRows: number[], conditionCollection: ConditionCollection) =>
          this.#modifyMatchedRows(matchedRows, conditionCollection),
      );
      this.conditionUpdateObserver.addLocalHook('update',
        (conditionState: Record<string, unknown>) => this.#updateComponents(conditionState));
    }

    this.components.forEach(component => component?.show());

    this.addHook('afterDropdownMenuDefaultOptions', this.#onAfterDropdownMenuDefaultOptions);
    this.addHook('afterDropdownMenuShow', this.#onAfterDropdownMenuShow);
    this.addHook('afterDropdownMenuHide', this.#onAfterDropdownMenuHide);
    this.addHook('afterChange', this.#onAfterChange);
    this.addHook('afterCreateCol', this.#onAfterCreateCol);
    this.addHook('afterRemoveCol', this.#onAfterRemoveCol);
    this.addHook('afterUpdateData', this.#onAfterUpdateData);
    // The stale exemption: the two change hooks only MARK it (`#markPinnedRowsStale()`), and the
    // next full render re-applies it when the frozen rows differ. The check is a cheap no-op unless
    // the grid opted in AND is actually filtering - see `#reapplyPinnedRowExemption()`.
    this.addHook('afterUpdateSettings', this.#onAfterUpdateSettings);
    this.addHook('afterRowSequenceChange', this.#onAfterRowSequenceChange);
    this.addHook('beforeRender', this.#onBeforeRender);
    this.addHook('afterDataProviderFetch', this.#onAfterDataProviderFetch);
    this.addHook('afterDataProviderFetchError', this.#onAfterDataProviderFetchError);

    // Temp. solution (extending menu items bug in contextMenu/dropdownMenu)
    if (this.hot.getSettings().dropdownMenu && this.dropdownMenuPlugin) {
      this.dropdownMenuPlugin.disablePlugin();
      this.dropdownMenuPlugin.enablePlugin();
    }

    this.registerShortcuts();
    super.enablePlugin();
  }

  /**
   * Update plugin state after Handsontable settings update.
   */
  updatePlugin() {
    this.disablePlugin();
    this.enablePlugin();

    super.updatePlugin();
  }

  /**
   * Updates the plugin settings and records which grid-level panel keys the user set, following the merge of the
   * base class: a valid key of an object sets it, `undefined` resets it, and a value that is not an object
   * (`true`, `false`) replaces the whole setting.
   *
   * @param {*} newSettings New settings.
   * @returns {object} Updated settings object.
   */
  updatePluginSettings(newSettings: unknown) {
    const result = super.updatePluginSettings(newSettings);

    if (!isPlainObject(newSettings)) {
      this.#userSetPanelKeys.clear();

      return result;
    }

    const validators = Filters.SETTINGS_VALIDATORS as Record<string, (value: unknown) => boolean>;

    [PANEL_KEY, CONDITIONS_KEY].forEach((key) => {
      if (!(key in newSettings) || !validators[key](newSettings[key])) {
        return;
      }

      if (newSettings[key] === undefined) {
        this.#userSetPanelKeys.delete(key);
      } else {
        this.#userSetPanelKeys.add(key);
      }
    });

    return result;
  }

  /**
   * Scans the columns for per-column settings that do nothing. Core runs it once after each enable or
   * update, when the column meta is resolvable: the first enable runs before the data loads, where every
   * column reads as carrying nothing.
   *
   * @private
   */
  onGridReady() {
    this.#warnAboutPerColumnSettingsObjects();
  }

  /**
   * Disables the plugin functionality for this Handsontable instance.
   */
  disablePlugin() {
    if (this.enabled) {
      this.components.forEach((component, key) => {
        component?.destroy();
        this.components.set(key, null);
      });
      // Destroy and null the observer alongside the collection, the way `destroy()` tears down
      // both. The observer holds its own reference to the collection, so leaving it bound to a
      // destroyed collection strands it: `enablePlugin()` recreates the collection but skips the
      // observer it still holds, and the next data change reads the destroyed collection and throws
      // (DEV-2889). Order between the two does not matter - neither `destroy()` fires a hook the
      // other listens to.
      this.conditionUpdateObserver?.destroy();
      this.conditionUpdateObserver = null;
      this.conditionCollection?.destroy();
      this.conditionCollection = null;
      this.#appliedPinnedRows = undefined;
      this.#isPinnedRowCheckPending = false;
      this.hot.rowIndexMapper.unregisterMap(this.pluginName ?? '');
    }

    this.unregisterShortcuts();
    super.disablePlugin();
  }

  /**
   * Register shortcuts responsible for clearing the filters.
   *
   * @private
   */
  registerShortcuts() {
    this.hot.getShortcutManager()
      .getContext('grid')
      ?.addShortcut({
        keys: [['Alt', 'A']],
        stopPropagation: true,
        callback: () => {
          const selection = this.hot.getSelected();

          this.clearConditions();
          this.filter();

          if (selection) {
            this.hot.selectCells(selection);
          }
        },
        group: SHORTCUTS_GROUP,
      });
  }

  /**
   * Unregister shortcuts responsible for clearing the filters.
   *
   * @private
   */
  unregisterShortcuts() {
    this.hot.getShortcutManager()
      .getContext('grid')
      ?.removeShortcutsByGroup(SHORTCUTS_GROUP);
  }

  /**
   * @memberof Filters#
   * @function addCondition
   * @description
   * Adds condition to the conditions collection at specified column index.
   *
   * Possible predefined conditions:
   *
   * | Condition | Description | Expected `args` |
   * |---|---|---|
   * | `begins_with` | Begins with | `[value: string]`, e.g. `['de']` |
   * | `between` | Between | `[from: number\|string, to: number\|string]`, e.g. `[10, 50]` |
   * | `by_value` | By value | `[[...values: Array]]`, e.g. `[['ing', 'ed', 'as']]`. The outer array wraps a single inner array that contains all values to **keep** (show) after filtering. |
   * | `checked` | Is checked, for a `checkbox` column: the value matches the cell's `checkedTemplate` (`true` by default), ignoring letter case. With a `dataProvider`, your server must handle this name | `[]` |
   * | `contains` | Contains | `[value: string]`, e.g. `['ing']` |
   * | `date_after` | After a date (exclusive) | `[dateString: string]`, e.g. `['1/1/2023']`. The format must match the column's `dateFormat` option. |
   * | `date_after_or_equal` | After or equal to a date (inclusive) | `[dateString: string]`, e.g. `['1/1/2023']`. The format must match the column's `dateFormat` option. |
   * | `date_before` | Before a date (exclusive) | `[dateString: string]`, e.g. `['1/1/2023']`. The format must match the column's `dateFormat` option. |
   * | `date_before_or_equal` | Before or equal to a date (inclusive) | `[dateString: string]`, e.g. `['1/1/2023']`. The format must match the column's `dateFormat` option. |
   * | `date_today` | Today | `[]` |
   * | `date_tomorrow` | Tomorrow | `[]` |
   * | `date_yesterday` | Yesterday | `[]` |
   * | `empty` | Empty | `[]` |
   * | `ends_with` | Ends with | `[value: string]`, e.g. `['ing']` |
   * | `eq` | Equal | `[value: string\|number]`, e.g. `['John']`. On `date` and `intl-date` columns, pass an ISO 8601 date string, e.g. `['2023-01-01']`. |
   * | `gt` | Greater than | `[value: number]`, e.g. `[95]` |
   * | `gte` | Greater than or equal | `[value: number]`, e.g. `[95]` |
   * | `intl_date_after` | After a date, exclusive (locale-aware) | `[dateString: string]`, e.g. `['2023-01-01']` |
   * | `intl_date_after_or_equal` | After or equal to a date, inclusive (locale-aware) | `[dateString: string]`, e.g. `['2023-01-01']` |
   * | `intl_date_before` | Before a date, exclusive (locale-aware) | `[dateString: string]`, e.g. `['2023-01-01']` |
   * | `intl_date_before_or_equal` | Before or equal to a date, inclusive (locale-aware) | `[dateString: string]`, e.g. `['2023-01-01']` |
   * | `intl_date_between` | Between dates (locale-aware) | `[fromDateString: string, toDateString: string]`, e.g. `['2023-01-01', '2023-12-31']` |
   * | `intl_date_today` | Today (locale-aware) | `[]` |
   * | `intl_date_tomorrow` | Tomorrow (locale-aware) | `[]` |
   * | `intl_date_yesterday` | Yesterday (locale-aware) | `[]` |
   * | `intl_time_after` | After a time (locale-aware) | `[timeString: string]`, e.g. `['12:00']` |
   * | `intl_time_before` | Before a time (locale-aware) | `[timeString: string]`, e.g. `['08:00']` |
   * | `intl_time_between` | Between times (locale-aware) | `[fromTimeString: string, toTimeString: string]`, e.g. `['08:00', '12:00']` |
   * | `lt` | Less than | `[value: number]`, e.g. `[10]` |
   * | `lte` | Less than or equal | `[value: number]`, e.g. `[10]` |
   * | `none` | None (no filter) | `[]`. Matches every row, so it has no filtering effect. To clear a column's filter, use [`removeConditions()`](@/api/filters.md#removeconditions) instead. |
   * | `not_between` | Not between | `[from: number\|string, to: number\|string]`, e.g. `[10, 50]` |
   * | `not_contains` | Not contains | `[value: string]`, e.g. `['ing']` |
   * | `not_empty` | Not empty | `[]` |
   * | `neq` | Not equal | `[value: string\|number]`, e.g. `['John']`. On `date` and `intl-date` columns, pass an ISO 8601 date string, e.g. `['2023-01-01']`. |
   * | `unchecked` | Is unchecked, for a `checkbox` column: the value matches the cell's `uncheckedTemplate` (`false` by default), ignoring letter case. An empty cell does not match unless the template is itself empty; use `empty` for it. With a `dataProvider`, your server must handle this name | `[]` |
   *
   * Possible operations on collection of conditions:
   *  * `conjunction` - [**Conjunction**](https://en.wikipedia.org/wiki/Logical_conjunction) on conditions collection (by default), i.e. for such operation: <br/> c1 AND c2 AND c3 AND c4 ... AND cn === TRUE, where c1 ... cn are conditions.
   *  * `disjunction` - [**Disjunction**](https://en.wikipedia.org/wiki/Logical_disjunction) on conditions collection, i.e. for such operation: <br/> c1 OR c2 OR c3 OR c4 ... OR cn === TRUE, where c1, c2, c3, c4 ... cn are conditions.
   *  * `disjunctionWithExtraCondition` - **Disjunction** on first `n - 1`\* conditions from collection with an extra requirement computed from the last condition, i.e. for such operation: <br/> c1 OR c2 OR c3 OR c4 ... OR cn-1 AND cn === TRUE, where c1, c2, c3, c4 ... cn are conditions.
   *
   * \* when `n` is collection size; it's used i.e. for one operation introduced from UI (when choosing from filter's drop-down menu two conditions with OR operator between them, mixed with choosing values from the multiple choice select)
   *
   * **Note**: Mind that you cannot mix different types of operations (for instance, if you use `conjunction`, use it consequently for a particular column).
   *
   * **Note**: If the number of conditions added programmatically via `addCondition()` exceeds the capacity of the
   * filter's dropdown UI (at most 2 regular conditions and 1 `by_value` condition per column), the extra conditions
   * will be applied to the data but will not be visible or editable in the dropdown menu.
   *
   * @example
   * ::: only-for javascript
   * ```js
   * const container = document.getElementById('example');
   * const hot = new Handsontable(container, {
   *   data: getData(),
   *   filters: true
   * });
   *
   * // access to filters plugin instance
   * const filtersPlugin = hot.getPlugin('filters');
   *
   * // add filter "Begins with" with value "de" to column at index 1
   * filtersPlugin.addCondition(1, 'begins_with', ['de']);
   * filtersPlugin.filter();
   *
   * // add filter "Between" 10 and 50 to column at index 1
   * filtersPlugin.addCondition(1, 'between', [10, 50]);
   * filtersPlugin.filter();
   *
   * // add filter "By value" to column at index 1
   * // in this case all values that don't match will be filtered
   * filtersPlugin.addCondition(1, 'by_value', [['ing', 'ed', 'as', 'on']]);
   * filtersPlugin.filter();
   *
   * // add filter "Contains" with value "ing" to column at index 1
   * filtersPlugin.addCondition(1, 'contains', ['ing']);
   * filtersPlugin.filter();
   *
   * // add filter "After a date" with value "1/1/2023" to column at index 1
   * filtersPlugin.addCondition(1, 'date_after', ['1/1/2023']);
   * filtersPlugin.filter();
   *
   * // add filter "Before a date" with value "1/1/2023" to column at index 1
   * filtersPlugin.addCondition(1, 'date_before', ['1/1/2023']);
   * filtersPlugin.filter();
   *
   * // add filter "Today" with no arguments to column at index 1
   * filtersPlugin.addCondition(1, 'date_today', []);
   * filtersPlugin.filter();
   *
   * // add filter "Tomorrow" with no arguments to column at index 1
   * filtersPlugin.addCondition(1, 'date_tomorrow', []);
   * filtersPlugin.filter();
   *
   * // add filter "Yesterday" with no arguments to column at index 1
   * filtersPlugin.addCondition(1, 'date_yesterday', []);
   * filtersPlugin.filter();
   *
   * // add filter "Empty" with no arguments to column at index 1
   * filtersPlugin.addCondition(1, 'empty', []);
   * filtersPlugin.filter();
   *
   * // add filter "Ends with" with value "ing" to column at index 1
   * filtersPlugin.addCondition(1, 'ends_with', ['ing']);
   * filtersPlugin.filter();
   *
   * // add filter "Equal" with value "John" to column at index 1
   * filtersPlugin.addCondition(1, 'eq', ['John']);
   * filtersPlugin.filter();
   *
   * // add filter "Greater than" 95 to column at index 1
   * filtersPlugin.addCondition(1, 'gt', [95]);
   * filtersPlugin.filter();
   *
   * // add filter "Greater than or equal" 95 to column at index 1
   * filtersPlugin.addCondition(1, 'gte', [95]);
   * filtersPlugin.filter();
   *
   * // add filter "Less than" 10 to column at index 1
   * filtersPlugin.addCondition(1, 'lt', [10]);
   * filtersPlugin.filter();
   *
   * // add filter "Less than or equal" 10 to column at index 1
   * filtersPlugin.addCondition(1, 'lte', [10]);
   * filtersPlugin.filter();
   *
   * // add filter "None" with no arguments to column at index 1
   * filtersPlugin.addCondition(1, 'none', []);
   * filtersPlugin.filter();
   *
   * // add filter "Not between" 10 and 50 to column at index 1
   * filtersPlugin.addCondition(1, 'not_between', [10, 50]);
   * filtersPlugin.filter();
   *
   * // add filter "Not contains" with value "ing" to column at index 1
   * filtersPlugin.addCondition(1, 'not_contains', ['ing']);
   * filtersPlugin.filter();
   *
   * // add filter "Not empty" with no arguments to column at index 1
   * filtersPlugin.addCondition(1, 'not_empty', []);
   * filtersPlugin.filter();
   *
   * // add filter "Not equal" with value "John" to column at index 1
   * filtersPlugin.addCondition(1, 'neq', ['John']);
   * filtersPlugin.filter();
   * ```
   * :::
   *
   * ::: only-for react
   * ```jsx
   * const hotRef = useRef(null);
   *
   * ...
   *
   * <HotTable
   *   ref={hotRef}
   *   data={getData()}
   *   filters={true}
   * />
   *
   * // access to filters plugin instance
   * const hot = hotRef.current.hotInstance;
   * const filtersPlugin = hot.getPlugin('filters');
   *
   * // add filter "Begins with" with value "de" to column at index 1
   * filtersPlugin.addCondition(1, 'begins_with', ['de']);
   * filtersPlugin.filter();
   *
   * // add filter "Between" 10 and 50 to column at index 1
   * filtersPlugin.addCondition(1, 'between', [10, 50]);
   * filtersPlugin.filter();
   *
   * // add filter "By value" to column at index 1
   * // in this case all values that don't match will be filtered
   * filtersPlugin.addCondition(1, 'by_value', [['ing', 'ed', 'as', 'on']]);
   * filtersPlugin.filter();
   *
   * // add filter "Contains" with value "ing" to column at index 1
   * filtersPlugin.addCondition(1, 'contains', ['ing']);
   * filtersPlugin.filter();
   *
   * // add filter "After a date" with value "1/1/2023" to column at index 1
   * filtersPlugin.addCondition(1, 'date_after', ['1/1/2023']);
   * filtersPlugin.filter();
   *
   * // add filter "Before a date" with value "1/1/2023" to column at index 1
   * filtersPlugin.addCondition(1, 'date_before', ['1/1/2023']);
   * filtersPlugin.filter();
   *
   * // add filter "Today" with no arguments to column at index 1
   * filtersPlugin.addCondition(1, 'date_today', []);
   * filtersPlugin.filter();
   *
   * // add filter "Tomorrow" with no arguments to column at index 1
   * filtersPlugin.addCondition(1, 'date_tomorrow', []);
   * filtersPlugin.filter();
   *
   * // add filter "Yesterday" with no arguments to column at index 1
   * filtersPlugin.addCondition(1, 'date_yesterday', []);
   * filtersPlugin.filter();
   *
   * // add filter "Empty" with no arguments to column at index 1
   * filtersPlugin.addCondition(1, 'empty', []);
   * filtersPlugin.filter();
   *
   * // add filter "Ends with" with value "ing" to column at index 1
   * filtersPlugin.addCondition(1, 'ends_with', ['ing']);
   * filtersPlugin.filter();
   *
   * // add filter "Equal" with value "John" to column at index 1
   * filtersPlugin.addCondition(1, 'eq', ['John']);
   * filtersPlugin.filter();
   *
   * // add filter "Greater than" 95 to column at index 1
   * filtersPlugin.addCondition(1, 'gt', [95]);
   * filtersPlugin.filter();
   *
   * // add filter "Greater than or equal" 95 to column at index 1
   * filtersPlugin.addCondition(1, 'gte', [95]);
   * filtersPlugin.filter();
   *
   * // add filter "Less than" 10 to column at index 1
   * filtersPlugin.addCondition(1, 'lt', [10]);
   * filtersPlugin.filter();
   *
   * // add filter "Less than or equal" 10 to column at index 1
   * filtersPlugin.addCondition(1, 'lte', [10]);
   * filtersPlugin.filter();
   *
   * // add filter "None" with no arguments to column at index 1
   * filtersPlugin.addCondition(1, 'none', []);
   * filtersPlugin.filter();
   *
   * // add filter "Not between" 10 and 50 to column at index 1
   * filtersPlugin.addCondition(1, 'not_between', [10, 50]);
   * filtersPlugin.filter();
   *
   * // add filter "Not contains" with value "ing" to column at index 1
   * filtersPlugin.addCondition(1, 'not_contains', ['ing']);
   * filtersPlugin.filter();
   *
   * // add filter "Not empty" with no arguments to column at index 1
   * filtersPlugin.addCondition(1, 'not_empty', []);
   * filtersPlugin.filter();
   *
   * // add filter "Not equal" with value "John" to column at index 1
   * filtersPlugin.addCondition(1, 'neq', ['John']);
   * filtersPlugin.filter();
   * ```
   * :::
   *
   * ::: only-for angular
   * ```ts
   * import { AfterViewInit, Component, ViewChild } from "@angular/core";
   * import {
   *   GridSettings,
   *   HotTableModule,
   *   HotTableComponent,
   * } from "@handsontable/angular-wrapper";
   *
   * `@Component`({
   *   selector: "app-example",
   *   standalone: true,
   *   imports: [HotTableModule],
   *   template: ` <div>
   *     <hot-table [settings]="gridSettings" />
   *   </div>`,
   * })
   * export class ExampleComponent implements AfterViewInit {
   *   `@ViewChild`(HotTableComponent, { static: false })
   *   readonly hotTable!: HotTableComponent;
   *
   *   readonly gridSettings = <GridSettings>{
   *     data: this.getData(),
   *     filters: true,
   *   };
   *
   *   ngAfterViewInit(): void {
   *     // Access to filters plugin instance
   *     const hot = this.hotTable.hotInstance;
   *     const filtersPlugin = hot.getPlugin("filters");
   *
   *     // Add filter "Begins with" with value "de" to column at index 1
   *     filtersPlugin.addCondition(1, "begins_with", ["de"]);
   *     filtersPlugin.filter();
   *
   *     // Add filter "Between" 10 and 50 to column at index 1
   *     filtersPlugin.addCondition(1, "between", [10, 50]);
   *     filtersPlugin.filter();
   *
   *     // Add filter "By value" to column at index 1
   *     // In this case, all values that don't match will be filtered.
   *     filtersPlugin.addCondition(1, "by_value", [["ing", "ed", "as", "on"]]);
   *     filtersPlugin.filter();
   *
   *     // Add filter "Contains" with value "ing" to column at index 1
   *     filtersPlugin.addCondition(1, "contains", ["ing"]);
   *     filtersPlugin.filter();
   *
   *     // Add filter "After a date" with value "1/1/2023" to column at index 1
   *     filtersPlugin.addCondition(1, "date_after", ["1/1/2023"]);
   *     filtersPlugin.filter();
   *
   *     // Add filter "Before a date" with value "1/1/2023" to column at index 1
   *     filtersPlugin.addCondition(1, "date_before", ["1/1/2023"]);
   *     filtersPlugin.filter();
   *
   *     // Add filter "Today" with no arguments to column at index 1
   *     filtersPlugin.addCondition(1, "date_today", []);
   *     filtersPlugin.filter();
   *
   *     // Add filter "Tomorrow" with no arguments to column at index 1
   *     filtersPlugin.addCondition(1, "date_tomorrow", []);
   *     filtersPlugin.filter();
   *
   *     // Add filter "Yesterday" with no arguments to column at index 1
   *     filtersPlugin.addCondition(1, "date_yesterday", []);
   *     filtersPlugin.filter();
   *
   *     // Add filter "Empty" with no arguments to column at index 1
   *     filtersPlugin.addCondition(1, "empty", []);
   *     filtersPlugin.filter();
   *
   *     // Add filter "Ends with" with value "ing" to column at index 1
   *     filtersPlugin.addCondition(1, "ends_with", ["ing"]);
   *     filtersPlugin.filter();
   *
   *     // Add filter "Equal" with value "John" to column at index 1
   *     filtersPlugin.addCondition(1, "eq", ["John"]);
   *     filtersPlugin.filter();
   *
   *     // Add filter "Greater than" 95 to column at index 1
   *     filtersPlugin.addCondition(1, "gt", [95]);
   *     filtersPlugin.filter();
   *
   *     // Add filter "Greater than or equal" 95 to column at index 1
   *     filtersPlugin.addCondition(1, "gte", [95]);
   *     filtersPlugin.filter();
   *
   *     // Add filter "Less than" 10 to column at index 1
   *     filtersPlugin.addCondition(1, "lt", [10]);
   *     filtersPlugin.filter();
   *
   *     // Add filter "Less than or equal" 10 to column at index 1
   *     filtersPlugin.addCondition(1, "lte", [10]);
   *     filtersPlugin.filter();
   *
   *     // Add filter "None" with no arguments to column at index 1
   *     filtersPlugin.addCondition(1, "none", []);
   *     filtersPlugin.filter();
   *
   *     // Add filter "Not between" 10 and 50 to column at index 1
   *     filtersPlugin.addCondition(1, "not_between", [10, 50]);
   *     filtersPlugin.filter();
   *
   *     // Add filter "Not contains" with value "ing" to column at index 1
   *     filtersPlugin.addCondition(1, "not_contains", ["ing"]);
   *     filtersPlugin.filter();
   *
   *     // Add filter "Not empty" with no arguments to column at index 1
   *     filtersPlugin.addCondition(1, "not_empty", []);
   *     filtersPlugin.filter();
   *
   *     // Add filter "Not equal" with value "John" to column at index 1
   *     filtersPlugin.addCondition(1, "neq", ["John"]);
   *     filtersPlugin.filter();
   *   }
   *
   *   private getData(): Array<*> {
   *     // Get some data
   *   }
   * }
   * ```
   * :::
   *
   * @param {number} column Visual column index.
   * @param {string} name Condition short name.
   * @param {Array} args Condition arguments. The expected format depends on the condition - see the table above for details.
   * @param {string} [operationId=conjunction] `id` of operation which is performed on the column.
   */
  addCondition(column: number, name: string, args: unknown[], operationId: string = OPERATION_AND): void {
    if (name === CONDITION_BY_VALUE && this.#isDataProviderActive()) {
      return;
    }

    const physicalColumn = this.hot.toPhysicalColumn(column);

    this.conditionCollection?.addCondition(physicalColumn, { command: { key: name }, args }, operationId);
  }

  /**
   * Removes conditions at specified column index.
   *
   * This is the programmatic equivalent of selecting the `None` operator in the column menu – both
   * clear the column's filter.
   *
   * @param {number} column Visual column index.
   */
  removeConditions(column: number): void {
    const physicalColumn = this.hot.toPhysicalColumn(column);

    this.conditionCollection?.removeConditions(physicalColumn);
  }

  /**
   * Clears all conditions previously added to the collection for the specified column index or, if the column index
   * was not passed, clear the conditions for all columns.
   *
   * @param {number} [column] Visual column index.
   */
  clearConditions(column?: number): void {
    if (column === undefined) {
      this.conditionCollection?.clean();

    } else {
      const physicalColumn = this.hot.toPhysicalColumn(column);

      this.conditionCollection?.removeConditions(physicalColumn);
    }
  }

  /**
   * Imports filter conditions to all columns to the plugin. The method accepts
   * the array of conditions with the same structure as the {@link Filters#exportConditions} method returns.
   * The `column` property in each condition object must be a physical column index.
   * Importing conditions will replace the current conditions. Once replaced, the state of the condition
   * will be reflected in the UI. To apply the changes and filter the table, call
   * the {@link Filters#filter} method eventually.
   *
   * @param {Array} conditions Array of conditions keyed by physical column indexes.
   */
  importConditions(conditions: ColumnConditions[]): void {
    // Group the per-condition `afterAdd`/`afterClean` cascade the same way the action-bar
    // submit does. Without grouping, every imported condition triggers a full component
    // update that re-scans the whole dataset once per earlier filtered column.
    this.conditionUpdateObserver?.groupChanges();
    this.conditionCollection?.importAllConditions(conditions);
    this.conditionUpdateObserver?.flush();
  }

  /**
   * Finds the first entry {@link Filters#importConditions} cannot import on this grid, so that a caller
   * holding input it did not build (a stored view state) can refuse it before the import runs. The
   * import empties the current conditions first and throws on an entry it cannot take, which would
   * leave the grid with none.
   *
   * An entry is refused when its `column` is not a physical column of this grid, its operation or a
   * condition name is not registered, or the arguments of a condition cannot be bound (a condition's
   * own input decorator throws on arguments of the wrong shape). Two entries for one column are
   * refused when they name different operations, which the collection throws on; the same operation
   * twice is imported as one list.
   *
   * @private
   * @param {unknown} conditions The conditions to check.
   * @returns {{ path: string, message: string } | null} Where the first problem is, as a path into the array
   * (`[2].conditions[0].args`), and what is wrong. `null` when every entry can be imported.
   */
  _findInvalidConditions(conditions: unknown): { path: string, message: string } | null {
    if (!Array.isArray(conditions)) {
      return { path: '', message: 'must be an array of filter entries, as `exportConditions()` returns them' };
    }

    const columnCount = this.hot.columnIndexMapper.getNumberOfIndexes();
    const operations = new Map<unknown, unknown>();

    for (let index = 0; index < conditions.length; index++) {
      const entry = conditions[index] as Partial<ColumnConditions> | null;
      const at = `[${index}]`;

      if (!isPlainObject(entry)) {
        return { path: at, message: 'must be an object with `column`, `operation` and `conditions`' };
      }

      if (!Number.isInteger(entry.column) || (entry.column as number) < 0 || (entry.column as number) >= columnCount) {
        return { path: `${at}.column`, message: `must be a physical column index from 0 to ${columnCount - 1}` };
      }

      if (typeof entry.operation !== 'string' || !Object.hasOwn(registeredOperations, entry.operation)) {
        return {
          path: `${at}.operation`,
          message: `must be one of: ${Object.keys(registeredOperations).join(', ')}`,
        };
      }

      if (operations.has(entry.column) && operations.get(entry.column) !== entry.operation) {
        return {
          path: `${at}.operation`,
          message: `column ${entry.column} already has a ${operations.get(entry.column)} entry, ` +
            'and one column cannot mix operations',
        };
      }

      operations.set(entry.column, entry.operation);

      if (!Array.isArray(entry.conditions)) {
        return { path: `${at}.conditions`, message: 'must be an array of conditions' };
      }

      const problem = this.#findInvalidCondition(entry.conditions as unknown[]);

      if (problem) {
        return { path: `${at}.conditions${problem.path}`, message: problem.message };
      }
    }

    return null;
  }

  /**
   * Finds the first condition of one column entry that cannot be imported.
   *
   * @param {Array} conditions The conditions of one column.
   * @returns {{ path: string, message: string } | null}
   */
  #findInvalidCondition(conditions: unknown[]): { path: string, message: string } | null {
    for (let index = 0; index < conditions.length; index++) {
      const condition = conditions[index] as { name?: unknown, args?: unknown } | null;
      const at = `[${index}]`;

      if (!isPlainObject(condition) || typeof condition.name !== 'string' ||
          !Object.hasOwn(registeredConditions, condition.name)) {
        return {
          path: `${at}.name`,
          message: `must be a registered condition name: ${Object.keys(registeredConditions).join(', ')}`,
        };
      }

      if (!Array.isArray(condition.args)) {
        return { path: `${at}.args`, message: `${condition.name} expects an array of arguments` };
      }

      try {
        getCondition(condition.name, condition.args);
      } catch {
        return {
          path: `${at}.args`,
          message: `${condition.name} cannot take these arguments, check their number and type`,
        };
      }
    }

    return null;
  }

  /**
   * Finds the entries of a list that {@link Filters#_findInvalidConditions} accepts but whose column cannot
   * offer one of their conditions, so that a caller restoring a stored state (the `ViewState` plugin) can
   * leave those columns out and restore the rest. Only the names of the stock menu lists are checked:
   * `by_value` and the other conditions no list carries are left alone, so a captured value filter stays
   * valid. {@link Filters#importConditions} itself still takes such conditions.
   *
   * @private
   * @param {Array} conditions The entries to check, already accepted by `_findInvalidConditions()`.
   * @returns {Array<{ index: number, path: string, message: string }>} One problem per entry that names an
   * unavailable condition: the entry's index, the path of its first such condition
   * (`[2].conditions[0].name`), and what is wrong. Empty when every column offers its conditions.
   */
  _findUnavailableConditions(conditions: ColumnConditions[]): Array<{ index: number, path: string, message: string }> {
    const scanners = new Map<number, OfferableConditionsScanner>();
    const problems: Array<{ index: number, path: string, message: string }> = [];

    conditions.forEach((entry, index) => {
      const problem = this.#findUnavailableCondition(entry.conditions, entry.column, scanners);

      if (problem) {
        problems.push({ index, path: `[${index}].conditions${problem.path}`, message: problem.message });
      }
    });

    return problems;
  }

  /**
   * Finds the first condition of one column entry that the column cannot offer.
   *
   * @param {Array} conditions The conditions of one column entry.
   * @param {number} physicalColumn The physical column index of the entry.
   * @param {Map} scanners The column scans of this check, by physical column.
   * @returns {{ path: string, message: string } | null}
   */
  #findUnavailableCondition(
    conditions: ConditionId[],
    physicalColumn: number,
    scanners: Map<number, OfferableConditionsScanner>,
  ): { path: string, message: string } | null {
    const isListed = ({ name }: ConditionId) => name !== CONDITION_NONE && KNOWN_CONDITION_NAMES.has(name);
    const visualColumn = conditions.some(isListed) ? this.hot.toVisualColumn(physicalColumn) : null;

    if (visualColumn === null) {
      return null;
    }

    if (!scanners.has(physicalColumn)) {
      scanners.set(physicalColumn, this.#createOfferableConditionsScanner(physicalColumn, visualColumn));
    }

    const scanner = scanners.get(physicalColumn) as OfferableConditionsScanner;
    const index = conditions.findIndex(condition => isListed(condition) && !scanner.offers(condition.name));

    if (index === -1) {
      return null;
    }

    const offered = [...scanner.offered()];
    const offers = offered.length > 0 ? `which can offer: ${offered.join(', ')}` : 'which offers no conditions';

    return {
      path: `[${index}].name`,
      message: `${conditions[index].name} is not available on column ${physicalColumn}, ${offers}, ` +
        'so the filter of that column is not restored',
    };
  }

  /**
   * Creates a lazy scan of every condition name the column's menu can offer, whatever rows a filter trims
   * at the time.
   *
   * The menu reads the column's type from the rows no filter trims (`_getColumnDataType()`), so a state
   * captured while a filter hid every row of another type names a condition of the remaining type. The
   * scan therefore reads the type of every physical row: one type gives that type's list, several types
   * give the lists of each of them plus the `text` list a mixed column uses. It reads rows only until the
   * asked name is covered, so a uniform column stops after its first row; proving a name unavailable
   * reads the whole column.
   *
   * @param {number} physicalColumn The physical column index.
   * @param {number} visualColumn The visual column index.
   * @returns {object}
   */
  #createOfferableConditionsScanner(physicalColumn: number, visualColumn: number): OfferableConditionsScanner {
    const metaManager = this.hot._getMetaManager();
    const rowsCount = this.hot.rowIndexMapper.getNumberOfIndexes();
    const countRows = this.hot.countRows();
    const setting = this._getAvailableConditionsSetting(visualColumn);
    const types = new Set<string>();
    const names = new Set<string>();
    let nextRow = 0;

    const addType = (type: string) => {
      if (types.has(type)) {
        return;
      }

      types.add(type);
      getOptionsList(this.#getStockListType(type), setting).forEach(({ key }) => {
        if (typeof key === 'string' && key !== CONDITION_NONE) {
          names.add(key);
        }
      });
    };
    const readNextRow = () => {
      const physicalRow = nextRow;

      nextRow += 1;

      // A trimmed row has no visual index. Its own physical index usually names ANOTHER visible row,
      // and the get-meta hooks would then write that row's state (a merge's `hidden`, a sheet's
      // tracked keys) onto this record's stored meta. The index is kept one past the last visual
      // row too, because HiddenRows reads the row before it (`row - 1`).
      const { type } = metaManager.getCellMetaTransient(physicalRow, physicalColumn, {
        visualRow: this.hot.toVisualRow(physicalRow) ?? countRows + 1 + physicalRow,
        visualColumn,
      });

      addType(typeof type === 'string' ? type : 'mixed');

      if (types.size > 1) {
        addType('mixed');
      }
    };

    if (rowsCount === 0) {
      addType(this._getColumnDataType(visualColumn));
    }

    return {
      offers: (name: string) => {
        while (!names.has(name) && nextRow < rowsCount) {
          readNextRow();
        }

        return names.has(name);
      },
      offered: () => {
        while (nextRow < rowsCount) {
          readNextRow();
        }

        return names;
      },
    };
  }

  /**
   * Imports filter conditions and records them as the fallback that a {@link Filters#filter} call
   * canceled by a `beforeFilter` listener restores. Nothing is filtered. {@link Filters#importConditions}
   * leaves that fallback at the conditions of the previous filter pass, which is right for a change
   * to the same dataset, and wrong for a caller that swaps the dataset along with its filter state:
   * a canceled pass would land the other dataset's conditions on it. With the DataProvider plugin
   * active, a canceled pass keeps the imported conditions instead, so the fallback is not used.
   *
   * @private
   * @param {Array} conditions Array of conditions keyed by physical column indexes.
   */
  importBaselineConditions(conditions: ColumnConditions[]): void {
    this.importConditions(conditions);
    this.#previousConditionStack = this.exportConditions();
  }

  /**
   * Exports filter conditions for all columns from the plugin.
   * The array represents the filter state for each column and uses physical column indexes in each `column` property.
   * For example:
   *
   * ```js
   * [
   *   {
   *     column: 1,
   *     operation: 'conjunction',
   *     conditions: [
   *       { name: 'gt', args: [95] },
   *     ]
   *   },
   *   {
   *     column: 7,
   *     operation: 'conjunction',
   *     conditions: [
   *       { name: 'contains', args: ['mike'] },
   *       { name: 'begins_with', args: ['m'] },
   *     ]
   *   },
   * ]
   * ```
   *
   * @returns {Array}
   */
  exportConditions(): ColumnConditions[] {
    return this.conditionCollection?.exportAllConditions() ?? [];
  }

  /**
   * Gets the filter conditions that a column offers, in the order the "Filter by condition" menu lists them.
   *
   * The list follows the column's data type (`text`, `numeric`, `date`, `intl-date`, `intl-time`, or
   * `intl-datetime`, where any other type and a column whose cells have different types use the `text` list; a
   * `checkbox` column adds `checked` and `unchecked` to it, unless a data provider backs the grid)
   * and the [`availableConditions`](@/api/options.md#filters) setting that applies to the column. It is the
   * list the column's menu shows, without the separators and without the "None" entry, which clears a filter
   * rather than adding one. Like the menu, it reads the data type from the rows no filter trims, so in a column
   * whose cells have different types the answer can change when a filter hides rows. A column with
   * `filters: false` still gets its list, because that setting hides the menu but not the filter.
   *
   * Use it to build valid conditions for {@link Filters#addCondition}, for example in a custom filter form.
   * The entries that {@link Filters#importConditions} takes name physical columns, so convert the index
   * with {@link Core#toPhysicalColumn} there. The "Filter by value" condition (`by_value`) is not in the
   * list, because it is not a menu entry.
   *
   * @example
   * ```js
   * const filtersPlugin = hot.getPlugin('filters');
   *
   * filtersPlugin.getAvailableConditions(1);
   * // [
   * //   { name: 'empty', inputsCount: 0 },
   * //   { name: 'not_empty', inputsCount: 0 },
   * //   { name: 'eq', inputsCount: 1 },
   * //   ...
   * //   { name: 'between', inputsCount: 2 },
   * // ]
   * ```
   *
   * @since 19.0.0
   * @param {number} column Visual column index.
   * @returns {Array<{name: string, inputsCount: number}>} The conditions, each with its name and the number of arguments it takes.
   */
  getAvailableConditions(column: number): AvailableCondition[] {
    return this._getConditionOptions(column)
      .filter(({ name, key }) => name !== SEPARATOR && key !== CONDITION_NONE)
      .map(({ key, inputsCount }) => ({ name: key as string, inputsCount: (inputsCount as number) ?? 0 }));
  }

  /**
   * Filters data based on added filter conditions.
   *
   * @fires Hooks#beforeFilter
   * @fires Hooks#afterFilter
   */
  filter(): void {
    this.runOperation('filter', () => this.#filterPass());
  }

  /**
   * Returns the conditions the grid is filtered by – the ones the last `filter()` call applied, not
   * the ones edited since. Undo and redo restore these, so undoing a filter also drops the conditions
   * that were added for it.
   *
   * @private
   * @param {*} previous The value the previous capture returned.
   * @returns {object}
   */
  captureState(previous: unknown): unknown {
    const applied = this.#previousConditionStack;

    if (isAppliedConditionsState(previous) && previous.applied === applied) {
      return previous;
    }

    return { applied, conditions: deepClone(applied) };
  }

  /**
   * Puts back the conditions a `captureState()` call recorded. The rows they trim are restored by
   * UndoRedo with the rest of the index maps, so the grid is not filtered again.
   *
   * @private
   * @param {*} state The recorded state.
   */
  restoreState(state: unknown): void {
    if (!isAppliedConditionsState(state)) {
      return;
    }

    this.#previousConditionStack = deepClone(state.conditions);
    this.importConditions(deepClone(state.conditions));
  }

  /**
   * Returns the physical columns whose applied conditions differ between two recorded states.
   *
   * @private
   * @param {*} state The state on one side of a step.
   * @param {*} other The state on the other side.
   * @returns {number[]|null}
   */
  getStateColumns(state: unknown, other: unknown): readonly number[] | null {
    if (!isAppliedConditionsState(state) || !isAppliedConditionsState(other)) {
      return null;
    }

    const byColumn = new Map<number, string>();
    const columns = new Set<number>();

    state.conditions.forEach((entry) => {
      byColumn.set(entry.column, JSON.stringify(entry));
    });
    other.conditions.forEach((entry) => {
      if (byColumn.get(entry.column) !== JSON.stringify(entry)) {
        columns.add(entry.column);
      }

      byColumn.delete(entry.column);
    });
    byColumn.forEach((_, column) => {
      columns.add(column);
    });

    return Array.from(columns);
  }

  /**
   * The body of `filter()`, run inside its operation.
   */
  #filterPass(): void {
    const { navigableHeaders } = this.hot.getSettings();
    const needToFilter = !this.conditionCollection?.isEmpty();
    const conditions = this.exportConditions();

    // The queued check is answered only where the map is written (`#writeTrimmedRows()`): a pass
    // that `beforeFilter` vetoes leaves the map, and so the check, as they were.
    this.#appliedPinnedRows = undefined;

    this.#runTrimmingPass(() => this.#filterInternal(navigableHeaders, needToFilter, conditions));
  }

  /**
   * The body of `filter()`, run inside the pinned-rows memo scope it sets up.
   *
   * @private
   */
  #filterInternal(
    navigableHeaders: boolean | undefined, needToFilter: boolean, conditions: ColumnConditions[]
  ): void {

    if (this.#isDataProviderActive()) {
      this.#dataProviderFilterRollbackStack = deepClone(this.#previousConditionStack) as ColumnConditions[];
    }

    this.hot._getOperationScope().describe({
      conditionsStack: conditions,
      previousConditionsStack: this.#previousConditionStack,
    });

    const allowFiltering = this.hot.runHooks(
      'beforeFilter',
      conditions,
      this.#previousConditionStack
    );

    // Captured BEFORE the branch chain below, which is where the trimming map is written
    // (`setValues()` on the filtering branch, `clear()` on the nothing-to-filter one). Writing the
    // map fires the index mapper's cache update, and the Core drops a selection that the trim left
    // pointing at a record that is no longer there - so by the time the re-selection at the end of
    // this method runs, there may be no selection left to read the column from. Reading it here
    // also keeps the `beforeFilter` hook able to move the selection, which a consumer may
    // legitimately do.
    const selectedHighlightColumn = this.hot.getSelectedRangeActive()?.highlight.col;
    let isSelectionDropped = false;

    if (allowFiltering !== false && needToFilter) {
      // Deselecting on an empty MATCH list would drop the selection while pinned rows are on screen,
      // so this asks whether any row is left at all.
      const hasVisibleRows = this.#writeTrimmedRows();

      if (!navigableHeaders && !hasVisibleRows) {
        this.hot.deselectCell();
        isSelectionDropped = true;
      }

      this.#previousConditionStack = this.exportConditions();

    } else if (allowFiltering !== false && !needToFilter) {
      this.#previousConditionStack = this.exportConditions();
      this.filtersRowsMap?.clear();

    } else if (this.#isDataProviderActive()) {
      this.#previousConditionStack = this.exportConditions();

    } else {
      this.importConditions(this.#previousConditionStack);
    }

    // The selection is read again here, and the captured value is only a FALLBACK. Both halves
    // earn their place. A selection can arrive during the call - `emptyDataState` restores the one
    // it stashed when the grid emptied, which is why the state at entry cannot be the only source -
    // and a selection can disappear during it, dropped by the Core when the trim strands it, which
    // is why the state at exit cannot be either.
    // The captured column is a FALLBACK, and it deliberately outranks a deselect that happened
    // during the call, because the Core drops a selection this filter's own trim stranded and the
    // re-selection below is what puts the user back on the column they were working in. The cost is
    // that a consumer deselecting from `beforeFilter` or a cache-update hook is overruled; a
    // consumer that wants the grid deselected after filtering should do it from `afterFilter`,
    // which runs last.
    const currentHighlightColumn = this.hot.getSelectedRangeActive()?.highlight.col;
    const columnToSelect = currentHighlightColumn ?? selectedHighlightColumn;

    if (!isSelectionDropped && columnToSelect !== null && columnToSelect !== undefined) {
      this.hot.selectCell(
        navigableHeaders ? -1 : 0,
        columnToSelect,
      );
    }

    if (allowFiltering !== false) {
      this.hot.runHooks('afterFilter', conditions);
      this.hot.render();
    }
  }

  /**
   * Gets the last selected column as an object with visual and physical indexes.
   *
   * @returns {{visualIndex: number, physicalIndex: number} | null} Returns `null` when a column is
   * not selected. Otherwise, returns an object with `visualIndex` and `physicalIndex` properties containing
   * column indexes.
   */
  getSelectedColumn(): { physicalIndex: number, visualIndex: number } | null {
    const highlight = this.hot.getSelectedRangeActive()?.highlight;

    if (!highlight || highlight.col === null) {
      return null;
    }

    return {
      visualIndex: highlight.col,
      physicalIndex: this.hot.toPhysicalColumn(highlight.col),
    };
  }

  /**
   * Returns the full dataset for a column with cell meta for each row. The dataset is independent of
   * any index mapper - no matter if the data is filtered, sorted, or otherwise transformed all rows
   * are included, unless `physicalRows` narrows the read to specific rows, or `filterFixedRows` is
   * `false`, which drops the rows pinned by `fixedRowsTop` and `fixedRowsBottom` from the full read.
   *
   * That single exclusion is what keeps pinned rows out of every consumer at once: `DataFilter`, the
   * `ConditionUpdateObserver` memo, and the has-conditions branch of `_getValueListDataAtColumn()`
   * all read the column through the same read as this method. A caller that passes `physicalRows`
   * has already chosen its rows and is left alone.
   *
   * @param {number} physicalColumn The physical column index.
   * @param {number[]} [physicalRows] When provided, only these physical rows are read (in the given
   * order) instead of every source row.
   * @returns {Array<{row: number, meta: CellProperties, value: *}>} Array of objects with `row` (the physical
   * row index), `meta`, and `value`, one per read row. Consumers correlate rows through the `row` property -
   * the coordinate stamps on `meta` are shared with other readers and may change after this method returns.
   */
  getDataMapAtColumn(physicalColumn: number, physicalRows?: number[]): Record<string, unknown>[] {
    return this._readColumn(physicalColumn, physicalRows).toArray();
  }

  /**
   * Reads a column into the columnar form the filter scan runs on: the physical row indexes and the
   * cell values in two parallel arrays, with each entry's cell meta resolved on demand. Every rule
   * `getDataMapAtColumn()` documents applies here – it is the same read, and that method is this
   * one plus `toArray()`.
   *
   * The read resolves meta only for the rows that store their own and, in a column with a
   * `valueGetter`, for the rows whose value went through it. The filter scan resolves every other
   * row's meta inside its own loop and drops it with the row's entry after the row's condition
   * call, so a filter run never holds a whole column of those objects alive at once. Rows that
   * already store per-cell meta keep their own object, so per-cell overrides stay exact.
   *
   * @private
   * @param {number} physicalColumn The physical column index.
   * @param {number[]} [physicalRows] When provided, only these physical rows are read (in the given
   * order) instead of every source row.
   * @returns {ColumnDataMap} The column read.
   */
  _readColumn(physicalColumn: number, physicalRows?: number[]): ColumnDataMap {
    const rowsCount = physicalRows ? physicalRows.length : this.hot.countSourceRows();

    if (rowsCount === 0) {
      return ColumnDataMap.empty();
    }

    const visualColumn = this.hot.toVisualColumn(physicalColumn);
    const excludedRows = physicalRows ? null : this.#getPinnedRows();
    const metaManager = this.hot._getMetaManager();
    // A `valueGetter` is declared by the cell type, so it resolves through the column layer for
    // every row that carries no per-cell meta. Probing it once keeps the whole meta destructure out
    // of the loop for every column that has none.
    const columnHasValueGetter = isFunction(metaManager.getColumnMeta(physicalColumn).valueGetter);
    const cellsReader = this.#createCellsReader(physicalColumn, visualColumn, columnHasValueGetter);
    const hasModifyDataHook = this.hot.hasHook('modifyData');
    const rows: number[] = [];
    const values: unknown[] = [];
    // Indexed by entry position. Holds the rows that store meta of their own, plus every row whose
    // value went through a `valueGetter` – that getter already got the row's own meta, and the
    // conditions must get the same object. Sparse unless the column has a `valueGetter`.
    const resolvedMetas: Array<CellProperties | undefined> = [];

    for (let rowIndex = 0; rowIndex < rowsCount; rowIndex++) {
      const physicalRow = physicalRows ? physicalRows[rowIndex] : rowIndex;

      if (excludedRows !== null && excludedRows.has(physicalRow)) {
        continue; // eslint-disable-line no-continue
      }

      let value = this.hot.getSourceDataAtCell(physicalRow, visualColumn);
      const readMeta = this.#resolveReadMeta(
        metaManager, physicalRow, physicalColumn, cellsReader, columnHasValueGetter
      );

      if (readMeta !== undefined) {
        resolvedMetas[rows.length] = readMeta;

        value = getValueGetterValue(value, readMeta);
      }

      if (hasModifyDataHook) {
        const valueHolder: ObjectPropListener = createObjectPropListener(value);

        this.hot.runHooks('modifyData', physicalRow, physicalColumn, valueHolder, 'get');

        if (valueHolder.isTouched()) {
          value = valueHolder.value as typeof value;
        }
      }

      rows.push(physicalRow);
      values.push(toEmptyString(value));
    }

    // A checkbox condition decides its whole result from the cell's templates, which a `cells()` function
    // can set per row. The column meta never runs that function, so a checkbox column resolves each row
    // without stored meta through the cell's own transient meta (rows another filter trimmed included).
    const resolveUnstoredMeta = visualColumn !== null &&
      isCheckboxMeta(metaManager.getColumnMeta(physicalColumn) as CheckboxMeta) ?
      (physicalRow: number) => getCheckboxCellMeta(this.hot, physicalRow, visualColumn) as CellProperties :
      () => metaManager.createTransientColumnMeta(physicalColumn);

    return new ColumnDataMap(rows, values, physicalColumn,
      (index: number) => resolvedMetas[index] ?? resolveUnstoredMeta(rows[index]));
  }

  /**
   * Resolves the meta object `_readColumn()` reads one row's value through and hands that row's
   * conditions, or `undefined` for a row whose meta the scan resolves later (`ColumnDataMap`):
   * - the meta the `cells` function gave a `valueGetter`, when the read calls it (`cellsReader`);
   * - otherwise the row's stored meta, so per-cell overrides stay exact;
   * - otherwise, in a column whose meta has a `valueGetter`, a transient column meta, so the getter
   *   and the conditions get the same object.
   *
   * @param {MetaManager} metaManager The meta manager of the grid.
   * @param {number} physicalRow The physical row index.
   * @param {number} physicalColumn The physical column index.
   * @param {CellsFunctionReader|undefined} cellsReader The column's `cells` reader, or `undefined`.
   * @param {boolean} columnHasValueGetter Whether the column meta resolves a function `valueGetter`.
   * @returns {CellProperties|undefined}
   */
  #resolveReadMeta(
    metaManager: MetaManager,
    physicalRow: number,
    physicalColumn: number,
    cellsReader: CellsFunctionReader | undefined,
    columnHasValueGetter: boolean,
  ): CellProperties | undefined {
    const storedMeta = metaManager.getCellMetaIfExists(physicalRow, physicalColumn);

    // A stored row can turn the option off for itself; the column decided it is on.
    if (cellsReader !== undefined && (storedMeta === undefined || readsThroughCellsFunction(storedMeta))) {
      const cellsMeta = cellsReader.read(storedMeta, physicalRow, physicalRow);

      if (cellsMeta !== undefined) {
        return cellsMeta;
      }
    }

    let cellMeta = storedMeta;

    if (cellMeta === undefined) {
      if (!columnHasValueGetter) {
        return undefined;
      }

      cellMeta = metaManager.createTransientColumnMeta(physicalColumn);
    }

    stampPhysicalCoordinates(cellMeta, physicalRow, physicalColumn);

    return cellMeta;
  }

  /**
   * Creates the reader that calls a column's `cells` function for each row `_readColumn()` reads, or
   * returns `undefined` when the read must not call it: the `applyCellsToDataReads` option is off for
   * the column (the default, so the read stays as it has been since 18.1.0), the column has no visual
   * index, or the read runs from inside a `cells` function or a meta hook, where calling it again would
   * not end. The reader is the one `DataMap` reads through, so a value the filter sees is the value
   * `getDataAtCell()` returns, with one exception: the read stamps PHYSICAL indexes as `visualRow` and
   * `visualCol` (`stampPhysicalCoordinates()`), and so does the reader here, so a `cells` function or a
   * `valueGetter` that reads those stamps gets other input than in `getDataAtCell()` once the rows or
   * columns are reordered. The arguments `cells` receives are physical in both reads.
   *
   * @param {number} physicalColumn The physical column index.
   * @param {number|null} visualColumn The visual index of the column, or `null`.
   * @param {boolean} columnHasValueGetter Whether the column meta resolves a function `valueGetter`.
   * @returns {CellsFunctionReader|undefined}
   */
  #createCellsReader(
    physicalColumn: number, visualColumn: number | null, columnHasValueGetter: boolean
  ): CellsFunctionReader | undefined {
    const metaManager = this.hot._getMetaManager();

    if (visualColumn === null || metaManager.isExtendingCellMeta() ||
        !readsThroughCellsFunction(metaManager.getColumnMeta(physicalColumn))) {
      return undefined;
    }

    // The read stamps PHYSICAL indexes as the visual ones (`stampPhysicalCoordinates()`), so the
    // reader stamps the physical column as `visualCol`, and each read passes the physical row.
    return new CellsFunctionReader(metaManager, {
      physicalColumn,
      stampedVisualColumn: physicalColumn,
      prop: colToPropOrIndex(this.hot, visualColumn),
      hasColumnValueGetter: columnHasValueGetter,
    });
  }

  /**
   * `afterChange` listener.
   *
   * @param {Array} changes Array of changes.
   */
  #onAfterChange = (changes: unknown[]) => {
    if (changes) {
      // A single batch (paste, fill, undo) can carry thousands of changes that hit the same
      // column. The value-component refresh reads and sorts the whole column, so run it once
      // per distinct filtered column instead of once per changed cell.
      const changedColumns = new Set<number>();

      arrayEach(changes, (change) => {
        const [, prop] = change as unknown[];
        const visualColumnIndex = this.hot.propToCol(prop as string | number);

        // A change addressed at no existing column cannot be filtered on.
        if (visualColumnIndex === null) {
          return;
        }

        const physicalColumnIndex = this.hot.toPhysicalColumn(visualColumnIndex);

        if (this.conditionCollection?.hasConditions(physicalColumnIndex)) {
          changedColumns.add(physicalColumnIndex);
        }
      });

      changedColumns.forEach((physicalColumnIndex) => {
        this.updateValueComponentCondition(physicalColumnIndex);
      });
    }
  };

  /**
   * Refreshes the "filter by value" list of a column whose data changed, leaving the user's
   * selection alone.
   *
   * A data change must never re-select values on the user's behalf. The list is rebuilt from the
   * rows surviving the *other* columns' conditions, so a value typed into a filtered column appears
   * in the list unchecked instead of being added to the condition (issue #6471).
   *
   * The columns filtered after this one are refreshed too, so their lists follow the new data. Their
   * selections survive that refresh, including the values their lists cannot show.
   *
   * @private
   * @param {number} columnIndex Physical column index of handled ValueComponent condition.
   */
  updateValueComponentCondition(columnIndex: number) {
    this.conditionUpdateObserver?.updateStatesAtColumn(columnIndex);
  }

  /**
   * Restores components to its saved state.
   *
   * @private
   * @param {Array} components List of components.
   */
  restoreComponents(components: BaseComponent[]) {
    const physicalIndex = this.getSelectedColumn()?.physicalIndex ?? -1;

    components.forEach((component: BaseComponent) => {
      if (component.isHidden()) {
        return;
      }

      component.restoreState(physicalIndex);
    });

    this.updateDependentComponentsVisibility();
  }

  /**
   * `afterCreateCol` listener. The applied conditions (`#previousConditionStack`) name physical
   * columns, and nothing else shifts them: the live conditions move with their index map, this copy
   * does not. So the columns at or after the first inserted one move right by the inserted amount.
   *
   * @param {number} visualColumn The visual index of the first inserted column.
   * @param {number} amount The number of inserted columns.
   */
  #onAfterCreateCol = (visualColumn: number, amount: number) => {
    if (amount <= 0 || this.#previousConditionStack.length === 0) {
      return;
    }

    const firstInsertedColumn = this.hot.toPhysicalColumn(visualColumn);

    if (firstInsertedColumn === null) {
      return;
    }

    this.#shiftAppliedColumns(column => (column >= firstInsertedColumn ? column + amount : column));
  };

  /**
   * `afterRemoveCol` listener. Drops the applied conditions of the removed physical columns, and moves
   * the rest left by the number of removed columns before each of them.
   *
   * @param {number} _visualColumn The visual index of the first removed column.
   * @param {number} _amount The number of removed columns.
   * @param {number[]} physicalColumns The physical indexes of the removed columns.
   */
  #onAfterRemoveCol = (_visualColumn: number, _amount: number, physicalColumns: number[]) => {
    if (physicalColumns.length === 0 || this.#previousConditionStack.length === 0) {
      return;
    }

    const removedColumns = new Set(physicalColumns);

    this.#shiftAppliedColumns((column) => {
      if (removedColumns.has(column)) {
        return null;
      }

      return column - physicalColumns.filter(removedColumn => removedColumn < column).length;
    });
  };

  /**
   * Rewrites the physical column of each applied condition. A condition whose column maps to `null`
   * is dropped. When anything changed, the stack becomes a new array, so the next
   * `captureState()` records the change.
   *
   * @param {Function} toNewColumn Maps a physical column to its new index, or to `null`.
   */
  #shiftAppliedColumns(toNewColumn: (column: number) => number | null) {
    const stack: ColumnConditions[] = [];
    let isChanged = false;

    arrayEach(this.#previousConditionStack, (entry: ColumnConditions) => {
      const column = toNewColumn(entry.column);

      if (column === entry.column) {
        stack.push(entry);

        return;
      }

      isChanged = true;

      if (column !== null) {
        stack.push({ ...entry, column });
      }
    });

    if (isChanged) {
      this.#previousConditionStack = stack;
    }
  }

  /**
   * `afterUpdateData` listener. `updateData` replaces the source data but keeps
   * conditions intact. The `filter_by_value` snapshots were computed against the
   * previous dataset, so they need to be rebuilt so newly introduced values appear
   * in the dropdown. When `dataProvider` drives the grid, snapshot refresh is owned
   * by the fetch flow (`afterDataProviderFetch` -> `importConditions`).
   *
   * @param {unknown} _data The new source data.
   * @param {boolean} firstRun `true` for the initial data load.
   */
  #onAfterUpdateData = (_data: unknown, firstRun: boolean) => {
    if (firstRun || this.#isDataProviderActive() || !this.conditionCollection) {
      return;
    }

    const filteredColumns = this.conditionCollection?.getFilteredColumns() ?? [];

    if (filteredColumns.length === 0) {
      return;
    }

    arrayEach(filteredColumns, (physicalColumn: number) => {
      this.conditionUpdateObserver?.updateStatesAtColumn(physicalColumn);
    });
  };

  /**
   * `afterUpdateSettings` listener.
   *
   * Two jobs, both keyed on the payload rather than run unconditionally. `fixedRowsTop` and
   * `fixedRowsBottom` change WHICH rows are exempt, and they are not among this plugin's
   * `SETTING_KEYS`, so nothing else re-applies the exemption for them. And `columns` is where a
   * per-column `filters` value lives, which is the one place the ignored-object warning can be
   * raised for every column rather than only for a column whose menu someone opens.
   */
  #onAfterUpdateSettings = (settings: Record<string, unknown>) => {
    if (hasOwnProperty(settings, 'columns')) {
      this.#warnAboutPerColumnSettingsObjects();

    } else if (hasOwnProperty(settings, 'dropdownMenu')) {
      // An update of the menu alone does not run this plugin's ready step, which scans the list otherwise.
      this.#warnAboutRemovedMenuKeys();
    }

    // A settings change never renumbers the physical rows, so an unchanged value - which the
    // wrappers re-send on every update - compares equal and costs nothing.
    if (hasOwnProperty(settings, 'fixedRowsTop') || hasOwnProperty(settings, 'fixedRowsBottom')) {
      this.#markPinnedRowsStale(false);
    }
  };

  /**
   * `afterRowSequenceChange` listener.
   *
   * `'move'` and `'update'` (a sort) only reorder rows, so the physical row numbers still mean what
   * they meant in the last pass and the check may skip an unchanged set. Every other source - an
   * insert, a remove (`alter()`, `updateData()`, a NestedRows resize), a reload - renumbers them.
   * Typed from the mapper, not from the hook's `ChangeSource` declaration, which lists cell-change
   * sources and none of these.
   */
  #onAfterRowSequenceChange = (source: IndexesChangeSource | undefined) => {
    this.#markPinnedRowsStale(source !== 'move' && source !== 'update');
  };

  /**
   * `beforeRender` listener: runs the check that `#markPinnedRowsStale()` queued.
   *
   * The render that ends an operation is where every piece the check reads has settled -
   * `alter()`, a sort, `updateData()` and `updateSettings()` all end with one, and it is a full
   * render because every index change sets `forceFullRender`. A fast render leaves the check
   * pending: `TableView#render()` reads `forceFullRender` before this hook, so a trim written during
   * a fast draw would not be drawn. Inside a `batch()` the check waits for the render that ends it.
   */
  #onBeforeRender = (isFullRender: boolean) => {
    if (isFullRender && this.#isPinnedRowCheckPending) {
      this.#reapplyPinnedRowExemption();
    }
  };

  /**
   * After dataProvider fetch listener.
   *
   * @param {object} [result] Fetch result (filters match the request that just completed). May include `filtersConditionsStack` (Array).
   */
  #onAfterDataProviderFetch = (result: Record<string, unknown> | null) => {
    this.importConditions((result?.filtersConditionsStack as ColumnConditions[]) ?? []);
  };

  /**
   * After dataProvider fetch error listener. Rolls the conditions back to the state before the failed server
   * filter. A failed fetch made for a view the grid no longer shows (`isVisible` is `false`) changes nothing: the
   * conditions on screen belong to the view the grid shows.
   *
   * @param {Error} error The thrown error.
   * @param {object} queryParameters The query parameters of the failed request.
   * @param {boolean} [isVisible] `false` when the request was made for a view the grid does not show.
   */
  #onAfterDataProviderFetchError = (error: unknown, queryParameters: unknown, isVisible?: boolean) => {
    if (isVisible === false) {
      return;
    }

    this.importConditions(this.#dataProviderFilterRollbackStack);
  };

  /**
   * After dropdown menu show listener.
   */
  #onAfterDropdownMenuShow = () => {
    const menu = this.dropdownMenuPlugin?.menu;

    if (!menu) {
      return;
    }

    // The components were restored when the panel was drawn (`#renderPanel()`). The UI elements live as
    // long as the plugin, so a runtime `icons` remap or theme switch is picked up here rather than only at
    // build time. Each `refreshIcons()` is a no-op unless the
    // theme's icons revision moved.
    this.components.forEach((component) => {
      component?.getElements().forEach(element => (element as BaseUI).refreshIcons());
    });

    menu.updateMenuDimensions();
  };

  /**
   * After dropdown menu hide listener.
   */
  #onAfterDropdownMenuHide = () => {
    (this.components.get('filter_by_condition') as ConditionComponent | null | undefined)
      ?.getSelectElement()?.closeOptions();
    (this.components.get('filter_by_condition2') as ConditionComponent | null | undefined)
      ?.getSelectElement()?.closeOptions();
    // The by-value list is a grid of its own and keeps its selection while the menu is hidden, so a
    // reopened menu would show a focus ring on an item while the focus is elsewhere.
    this.#getValueComponent()?.getMultipleSelectElement().deselect();
  };

  /**
   * Adds the Filters panel to the column menu, as a section. The menu shows it by default, and where its list
   * names `'filters'`. A column with filtering off, or with no part to show, gets none.
   *
   * @param {object} defaultOptions The menu's default options.
   */
  #onAfterDropdownMenuDefaultOptions = (defaultOptions: Record<string, unknown[]>) => {
    defaultOptions.items.push({
      key: SECTION_KEY,
      // The keys the parts of the panel had until 20.0. The menu leaves them out of a list the setting declares
      // without its own warning about an unknown key, one per key: this plugin logs one warning that names what
      // replaces them (`#warnAboutRemovedMenuKeys()`).
      retiredKeys: REMOVED_MENU_KEYS,
      hidden: () => this.#getPanelComponents().length === 0,
      title: () => this.hot.getTranslatedPhrase(constants.FILTERS_LABELS_PANEL),
      isTitleHidden: true,
      className: PANEL_CLASS,
      render: (element: HTMLElement) => this.#renderPanel(element),
    });
  };

  /**
   * Lists the components the panel shows for the column the menu is built for, in drawing order: the parts
   * of the `panel` setting, each with its components.
   *
   * @returns {BaseComponent[]}
   */
  #getPanelComponents(): BaseComponent[] {
    return this.#getPanelComponentIds()
      .map(id => this.components.get(id))
      .filter((component): component is BaseComponent => !!component && !component.isHiddenInMenu());
  }

  /**
   * Lists the ids of the components the `panel` and `conditions` settings pick for the column the menu is built
   * for, in drawing order, whether or not a component is hidden for now (the second condition waits for the
   * first). Only these components take the column's saved state, and only their values are submitted: a part
   * the panel does not draw keeps the conditions the column holds, but the operator it does not draw reads as AND,
   * as in 19.0.0, so `a OR b` becomes `x AND b` once the first condition is edited with `conditions: 1`.
   *
   * @returns {string[]}
   */
  #getPanelComponentIds(): string[] {
    const visualColumn = this.getSelectedColumn()?.visualIndex ?? -1;

    if (!this.#isColumnFilterable(visualColumn)) {
      return [];
    }

    const conditions = this.#getPanelSetting(visualColumn, CONDITIONS_KEY, isConditionsSetting);
    const componentsOfPart: Record<FiltersPanelPart, string[]> = {
      byCondition: conditions === 2
        ? ['filter_by_condition', 'filter_operators', 'filter_by_condition2'] : ['filter_by_condition'],
      byValue: ['filter_by_value'],
      buttons: ['filter_action_bar'],
    };

    return this.#getPanelSetting(visualColumn, PANEL_KEY, isPanelSetting)
      .flatMap(part => componentsOfPart[part]);
  }

  /**
   * Reads a setting of the panel for a column: the column's own valid value, the grid-level one when the grid sets
   * it, the parts a `dropdownMenu` list picks with the deprecated keys of 19.x, or the default.
   *
   * @param {number} visualColumn The visual column index, or `-1` for no column.
   * @param {string} key The setting's key.
   * @param {Function} isValid Tells whether a column's own value is valid.
   * @returns {*}
   */
  #getPanelSetting<T>(visualColumn: number, key: string, isValid: (value: unknown) => value is T): T {
    const columnSettings = visualColumn < 0 ? undefined : this.#getOwnColumnSettings(visualColumn);

    if (isObject(columnSettings) && hasOwnProperty(columnSettings as object, key)) {
      const value = (columnSettings as Record<string, unknown>)[key];

      if (isValid(value)) {
        return value;
      }
    }

    if (!this.#userSetPanelKeys.has(key)) {
      // A `dropdownMenu` list with the keys of 19.x picks the parts, unless the grid-level setting does.
      const deprecated = this.#getDeprecatedPanelSettings();

      if (deprecated) {
        return deprecated[key as 'panel' | 'conditions'] as T;
      }
    }

    return this.getSetting(key) as T;
  }

  /**
   * Draws the panel into its section of the column menu.
   *
   * @param {HTMLElement} element The section's element.
   * @returns {Function} Takes the panel out again; the menu calls it when it closes.
   */
  #renderPanel(element: HTMLElement): () => void {
    const components = this.#getPanelComponents();

    components.forEach(component => component.mount(element));

    // The column's saved state goes into the components here, not in `afterDropdownMenuShow`: a menu with no
    // items puts the focus on the first control of the panel as it opens, before that hook, and the control
    // must already show its value when it is focused.
    this.restoreComponents(this.#getPanelComponentIds()
      .map(id => this.components.get(id))
      .filter((component): component is BaseComponent => !!component));

    return () => components.forEach(component => component.unmount());
  }

  /**
   * Get an operation, based on the number and types of arguments (where arguments are states of components).
   *
   * @param {string} suggestedOperation Operation which was chosen by user from UI.
   * @param {object} byConditionState1 State of first condition component.
   * @param {object} byConditionState2 State of second condition component.
   * @param {object} byValueState State of value component.
   * @private
   * @returns {string}
   */
  getOperationBasedOnArguments(
    suggestedOperation: string,
    byConditionState1: Record<string, unknown>,
    byConditionState2: Record<string, unknown>,
    byValueState: Record<string, unknown>
  ) {
    let operation = suggestedOperation;
    const cmd1 = (byConditionState1.command as Record<string, unknown>)?.key;
    const cmd2 = (byConditionState2.command as Record<string, unknown>)?.key;
    const cmdV = (byValueState.command as Record<string, unknown>)?.key;

    if (operation === OPERATION_OR && cmd1 !== CONDITION_NONE &&
      cmd2 !== CONDITION_NONE && cmdV !== CONDITION_NONE) {
      operation = OPERATION_OR_THEN_VARIABLE;

    } else if (cmdV !== CONDITION_NONE) {
      if (cmd1 === CONDITION_NONE || cmd2 === CONDITION_NONE) {
        operation = OPERATION_AND;
      }
    }

    return operation;
  }

  /**
   * On action bar submit listener.
   *
   * @private
   * @param {string} submitType The submit type.
   */
  #onActionBarSubmit(submitType: string) {
    if (submitType === 'accept') {
      const selectedColumn = this.getSelectedColumn();

      if (selectedColumn === null) {
        this.dropdownMenuPlugin?.close();

        return;
      }

      const { physicalIndex } = selectedColumn;
      const drawnIds = new Set(this.#getPanelComponentIds());
      const isDrawn = (id: string) => drawnIds.has(id);
      const stored = this.#getStoredPartStates(physicalIndex);
      const byConditionState1 = isDrawn('filter_by_condition') ?
        this.#getConditionComponent('filter_by_condition')?.getState() ?? stored.none : stored.condition1;
      const byConditionState2 = isDrawn('filter_by_condition2') ?
        this.#getConditionComponent('filter_by_condition2')?.getState() ?? stored.none : stored.condition2;
      const byValueState = isDrawn('filter_by_value') ?
        this.#getValueComponent()?.getState() ?? stored.none : stored.byValue;
      const activeOperation = isDrawn('filter_operators') ?
        this.#getOperatorsComponent()?.getActiveOperationId() : null;

      const operation = this.getOperationBasedOnArguments(
        activeOperation ?? OPERATION_AND,
        byConditionState1,
        byConditionState2,
        byValueState
      );

      this.conditionUpdateObserver?.groupChanges();

      let columnStackPosition = this.conditionCollection?.getColumnStackPosition(physicalIndex);

      if (columnStackPosition === undefined || columnStackPosition === -1) {
        columnStackPosition = undefined;
      }

      this.conditionCollection?.removeConditions(physicalIndex);

      const cmd1 = (byConditionState1.command as Record<string, unknown>)?.key;
      const cmd2 = (byConditionState2.command as Record<string, unknown>)?.key;
      const cmdV = (byValueState.command as Record<string, unknown>)?.key;

      if (cmd1 !== CONDITION_NONE) {
        this.conditionCollection?.addCondition(physicalIndex, byConditionState1, operation, columnStackPosition);

        if (cmd2 !== CONDITION_NONE) {
          this.conditionCollection?.addCondition(physicalIndex, byConditionState2, operation, columnStackPosition);
        }
      }

      if (cmdV !== CONDITION_NONE && !this.#isDataProviderActive()) {
        this.conditionCollection?.addCondition(physicalIndex, byValueState, operation, columnStackPosition);
      }

      this.conditionUpdateObserver?.flush();
      drawnIds.forEach(id => this.components.get(id)?.saveState(physicalIndex));
      this.filter();
    }

    this.dropdownMenuPlugin?.close();
  }

  /**
   * Reads the column's applied conditions as the states of the panel parts that hold them: the first and the
   * second condition, and the by-value condition. OK submits these for the parts the panel does not draw, so a
   * condition the user cannot see stays on the column. The operator is not read: without the operators drawn, OK
   * joins the conditions with AND, as 19.x does.
   *
   * @param {number} physicalColumn The physical column index.
   * @returns {object}
   */
  #getStoredPartStates(physicalColumn: number) {
    const none: Record<string, unknown> = { command: { key: CONDITION_NONE }, args: [] };
    const toState = (condition: ConditionId | undefined): Record<string, unknown> => (condition ?
      { command: { key: condition.name }, args: condition.args } : none);
    const conditions = this.conditionCollection?.getConditions(physicalColumn) ?? [];
    const byCondition = conditions.filter(({ name }) => name !== CONDITION_BY_VALUE);

    return {
      none,
      condition1: toState(byCondition[0]),
      condition2: toState(byCondition[1]),
      byValue: toState(conditions.find(({ name }) => name === CONDITION_BY_VALUE)),
    };
  }

  /**
   * On component change listener.
   *
   * @param {BaseComponent} component Component inheriting BaseComponent.
   * @param {object} command Menu item object (command).
   */
  #onComponentChange(component: BaseComponent, command: Record<string, unknown>) {
    const menu = this.dropdownMenuPlugin?.menu;

    this.updateDependentComponentsVisibility();

    if (component.constructor === ConditionComponent && !command.inputsCount) {
      this.setListeningDropdownMenu();
    }

    // A condition can be chosen as the menu closes (a press outside it that lands on the open list): a closed
    // menu has no grid to measure.
    if (menu?.isOpened()) {
      menu.updateMenuDimensions();
    }
  }

  /**
   * On component SelectUI closed listener.
   */
  #onSelectUIClosed() {
    this.setListeningDropdownMenu();
  }

  /**
   * Listen to the keyboard input on document body and forward events to instance of Handsontable
   * created by DropdownMenu plugin.
   *
   * @private
   */
  setListeningDropdownMenu() {
    if (this.dropdownMenuPlugin) {
      this.dropdownMenuPlugin.setListening();
    }
  }

  /**
   * Updates visibility of some of the components, based on the state of the parent component.
   *
   * @private
   */
  updateDependentComponentsVisibility() {
    const component = this.#getConditionComponent('filter_by_condition');
    const defaultState: Record<string, unknown> = { command: { key: CONDITION_NONE } };
    const state = component?.getState() ?? defaultState;
    const command = (state as Record<string, unknown>).command as Record<string, unknown> | undefined;
    const componentsToShow = [
      this.components.get('filter_by_condition2'),
      this.components.get('filter_operators')
    ].filter((c): c is BaseComponent => c !== null && c !== undefined);

    if (command?.showOperators) {
      this.showComponents(...componentsToShow);
    } else {
      this.hideComponents(...componentsToShow);
    }
  }

  /**
   * On after get column header listener.
   *
   * @param {number} col Visual column index.
   * @param {HTMLTableCellElement} TH Header's TH element.
   *
   */
  #onAfterGetColHeader = (col: number, TH: HTMLElement) => {
    const physicalColumn = this.hot.toPhysicalColumn(col);

    if (
      this.enabled
      && this.conditionCollection?.hasConditions(physicalColumn)
      && !this.hot.view.isColumnHeaderCorner(TH as HTMLTableCellElement)
      && isBottomMostColumnHeader(TH as HTMLTableCellElement)
    ) {
      addClass(TH, 'htFiltersActive');
    } else {
      removeClass(TH, 'htFiltersActive');
    }
  };

  /**
   * Gets the `availableConditions` setting that applies to a column.
   *
   * A valid value in the column's own `filters` object wins, and replaces the grid-level one for
   * that column. Otherwise the grid-level value applies. An invalid column value is ignored here;
   * the warning comes from the column scan, not from this read.
   *
   * @private
   * @param {number} column Visual column index.
   * @returns {Array|object|undefined}
   */
  _getAvailableConditionsSetting(column: number): unknown {
    const columnSettings = this.#getOwnColumnSettings(column);

    if (isObject(columnSettings) && hasOwnProperty(columnSettings as object, AVAILABLE_CONDITIONS_KEY)) {
      const value = (columnSettings as Record<string, unknown>)[AVAILABLE_CONDITIONS_KEY];

      // An own `undefined` (a wrapper prop left unset) means "not set", so the grid-level value applies.
      if (value !== undefined && isAvailableConditionsSetting(value)) {
        return value;
      }
    }

    return this.getSetting(AVAILABLE_CONDITIONS_KEY);
  }

  /**
   * Gets the data type of the column, read from the cell meta of every row that is not trimmed, so a row
   * a filter hides does not count (a hidden row and a row on another page do). A column whose cells have different types is `'mixed'`.
   *
   * @private
   * @param {number} column Visual column index.
   * @returns {string}
   */
  _getColumnDataType(column: number): string {
    return this.hot.getDataType(0, column, Math.max(this.hot.countRows() - 1, 0), column);
  }

  /**
   * Gets the items of a column's "Filter by condition" list: copies of the condition descriptors, with the
   * separators, "None" first. The menu and {@link Filters#getAvailableConditions} both read this one list,
   * so they cannot disagree.
   *
   * @private
   * @param {number} column Visual column index.
   * @param {string} [dataType] The column's data type, when the caller has already read it.
   * @returns {object[]}
   */
  _getConditionOptions(column: number, dataType = this._getColumnDataType(column)): Record<string, unknown>[] {
    return getOptionsList(this.#getStockListType(dataType), this._getAvailableConditionsSetting(column));
  }

  /**
   * Gets the values the "filter by value" list of a column is built from.
   *
   * A column that carries conditions of its own reads the rows that survive the conditions of the
   * columns defined BEFORE it in the filter stack. Its own conditions are deliberately skipped - a
   * column's filter must not narrow down its own value list, or the values it filters out drop off
   * the list and become impossible to select again (issue #12226). A column with no conditions of
   * its own reads the rows the other columns' filters left, in visual order, including the rows a
   * trimming map flagged `keepsRowsInFilterScope` folds away (a collapsed nested parent's children),
   * because the filter still evaluates those.
   *
   * @private
   * @param {number} column Visual column index.
   * @returns {Array<{value: *, meta: CellProperties}>} Array of objects with `value` and `meta`, one per row.
   */
  _getValueListDataAtColumn(column: number): Record<string, unknown>[] {
    const physicalColumn = this.hot.toPhysicalColumn(column);
    const stackPosition = this.conditionCollection?.getColumnStackPosition(physicalColumn) ?? -1;

    // A data provider filters server-side and the list is hidden anyway, so re-running the
    // conditions locally would filter data that is already filtered.
    if (stackPosition === -1 || this.#isDataProviderActive()) {
      return this.#getUnconditionedValueList(column, physicalColumn);
    }

    const allRows = this.getDataMapAtColumn(physicalColumn);
    const conditionsBefore = (this.conditionCollection?.exportAllConditions() ?? []).slice(0, stackPosition);

    if (conditionsBefore.length === 0) {
      return allRows;
    }

    const splitConditionCollection = new ConditionCollection(this.hot, false);

    splitConditionCollection.importAllConditions(conditionsBefore);

    // Rows are correlated through their physical index, which `DataFilter.filter()` returns
    // directly - the coordinate stamps on `meta` are shared with every other meta reader and may
    // have been overwritten since.
    // Widened the same way as the trimming pass, so the list offers the values of the rows the
    // earlier columns keep - the ancestors of a matching nested row among them (DEV-512).
    const survivingRows = this.#modifyMatchedRows(
      this._createDataFilter(splitConditionCollection).filter(),
      splitConditionCollection,
    );
    const survivingRowsAssertion = createArrayAssertion(survivingRows);

    splitConditionCollection.destroy();

    return arrayFilter(allRows, rowData => survivingRowsAssertion(rowData.row));
  }

  /**
   * Builds the value list of a column with no conditions of its own, from the rows in
   * `#getRowsInValueListScope()`, in visual order.
   *
   * A row the grid shows is read exactly as the list always read it: its value through
   * `getDataAtCol()` and its meta through `getCellMetaTransient()`, so a `cells` function or a
   * get-meta hook still shapes the list's formatter and comparator. Only a row that has no visual
   * index - one a `keepsRowsInFilterScope` map trims, such as a collapsed nested parent's child
   * (DEV-512) - is read physically, through `_readColumn()`. Every entry has the same
   * `{value, meta}` shape.
   *
   * @param {number} column Visual column index.
   * @param {number} physicalColumn Physical column index.
   * @returns {Array<{value: *, meta: CellProperties}>}
   */
  #getUnconditionedValueList(column: number, physicalColumn: number): Record<string, unknown>[] {
    // `getDataAtCol()` reads one `null` from a grid with no rows, which is not a value to list.
    const visibleValues = this.hot.countRows() === 0 ? [] : this.hot.getDataAtCol(column);

    if (!this.#hasRowsFoldedInFilterScope()) {
      return this.#getVisibleValueList(column, visibleValues);
    }

    const scopeRows = this.#getRowsInValueListScope();
    const visualRows = scopeRows.map(physicalRow => this.hot.toVisualRow(physicalRow));
    const foldedRows = scopeRows.filter((physicalRow, index) => visualRows[index] === null);
    const foldedEntries = new Map<number, Record<string, unknown>>();

    if (foldedRows.length > 0) {
      const foldedRead = this._readColumn(physicalColumn, foldedRows);

      for (let index = 0; index < foldedRead.length; index++) {
        foldedEntries.set(foldedRead.rows[index], {
          value: foldedRead.values[index],
          meta: foldedRead.getMeta(index),
        });
      }
    }

    const entries: Record<string, unknown>[] = [];

    scopeRows.forEach((physicalRow, index) => {
      const visualRow = visualRows[index];

      if (visualRow === null) {
        const entry = foldedEntries.get(physicalRow);

        if (entry) {
          entries.push(entry);
        }

        return;
      }

      // `maxRows` trims nothing in the index mapper, so a row past the cap keeps a visual index
      // while `getDataAtCol()` stops at `countRows()`. It is not a row the grid has.
      if (visualRow >= visibleValues.length) {
        return;
      }

      entries.push({
        value: toEmptyString(visibleValues[visualRow]),
        meta: this.hot.getCellMetaTransient(visualRow, column),
      });
    });

    return entries;
  }

  /**
   * Builds the value list from the rows the grid shows, exactly as before DEV-512: the values
   * `getDataAtCol()` read (it stops at `countRows()`, so `maxRows` is respected) with the meta of
   * `getCellMetaTransient()`, minus the pinned rows. Used whenever no `keepsRowsInFilterScope` map
   * folds a row away, because the rows in scope are then exactly the visible ones.
   *
   * @param {number} column Visual column index.
   * @param {Array} visibleValues The column's values from `getDataAtCol()`.
   * @returns {Array<{value: *, meta: CellProperties}>}
   */
  #getVisibleValueList(column: number, visibleValues: unknown[]): Record<string, unknown>[] {
    // The SAME physical set the has-conditions branch uses, translated per row rather than dropped
    // by position, so a column's list does not change the moment it gets a condition of its own.
    const pinnedRows = this.#getPinnedRows();
    const entries: Record<string, unknown>[] = [];

    for (let visualRow = 0; visualRow < visibleValues.length; visualRow++) {
      if (pinnedRows !== null && pinnedRows.has(this.hot.toPhysicalRow(visualRow))) {
        continue; // eslint-disable-line no-continue
      }

      entries.push({
        value: toEmptyString(visibleValues[visualRow]),
        meta: this.hot.getCellMetaTransient(visualRow, column),
      });
    }

    return entries;
  }

  /**
   * Creates DataFilter instance based on condition collection.
   *
   * @private
   * @param {ConditionCollection} conditionCollection Condition collection object.
   * @returns {DataFilter}
   */
  _createDataFilter(conditionCollection: ConditionCollection | null = this.conditionCollection) {
    if (!conditionCollection) {
      conditionCollection = new ConditionCollection(this.hot, false);
    }

    return new DataFilter(conditionCollection,
      (physicalColumn: number, physicalRows?: number[]) => this._readColumn(physicalColumn, physicalRows));
  }

  /**
   * It updates the components state. The state is triggered by ConditionUpdateObserver, which
   * reacts to any condition added to the condition collection. It may be added through the UI
   * components or by API call.
   *
   * @param {object} conditionsState An object with the state generated by UI components.
   */
  #updateComponents(conditionsState: Record<string, unknown>) {
    if (!this.dropdownMenuPlugin?.enabled) {
      return;
    }

    const editedStack = conditionsState.editedConditionStack as Record<string, unknown>;
    const conditions = editedStack.conditions as unknown[];
    const column = editedStack.column as number;

    // `#previousConditionStack` needs no re-sync here: a data change no longer rewrites the live
    // `by_value` args, so the snapshot taken by the last `filter()` still matches the collection.

    const conditionsByValue = conditions.filter(
      condition => (condition as Record<string, unknown>).name === CONDITION_BY_VALUE);
    const conditionsWithoutByValue = conditions.filter(
      condition => (condition as Record<string, unknown>).name !== CONDITION_BY_VALUE);

    if (conditionsByValue.length >= 2 || conditionsWithoutByValue.length >= 3) {
      warn(toSingleLine`The filter conditions have been applied properly, but couldn\u2019t be displayed visually.\x20
        The dropdown menu supports at most 2 regular conditions and 1 'filter by value' condition per column,\x20
        but more were provided. For more details see the documentation.`);

    } else {
      const operationType = this.conditionCollection?.getOperation(column);

      this.#getConditionComponent('filter_by_condition')
        ?.updateState(conditionsWithoutByValue[0] as { name: string; args: unknown[] } | null, column);
      this.#getConditionComponent('filter_by_condition2')
        ?.updateState(conditionsWithoutByValue[1] as { name: string; args: unknown[] } | null, column);
      this.#getOperatorsComponent()?.updateState(operationType ?? OPERATION_AND, column);
      this.#getValueComponent()?.updateState(conditionsState as StateInfo);
    }
  }

  /**
   * Changes visibility of components in the panel of the open column menu.
   *
   * @private
   * @param {boolean} visible Determine if components should be visible.
   * @param {...BaseComponent} components List of components.
   */
  changeComponentsVisibility(visible = true, ...components: BaseComponent[]) {
    components.forEach(component => component.setShownInPanel(visible));
  }

  /**
   * Hides components of filters `dropdownMenu`.
   *
   * @private
   * @param {...BaseComponent} components List of components.
   */
  hideComponents(...components: BaseComponent[]) {
    this.changeComponentsVisibility(false, ...components);
  }

  /**
   * Shows components of filters `dropdownMenu`.
   *
   * @private
   * @param {...BaseComponent} components List of components.
   */
  showComponents(...components: BaseComponent[]) {
    this.changeComponentsVisibility(true, ...components);
  }

  /**
   * Destroys the plugin instance.
   */
  destroy() {
    // Registered in the constructor straight on the grid, so neither `disablePlugin()` nor the base
    // class removes it. A plugin destroyed ahead of the grid would keep answering every header
    // render with its `hot` gone (DEV-775).
    this.hot?.removeHook('afterGetColHeader', this.#onAfterGetColHeader);

    if (this.enabled) {
      this.components.forEach((component, key) => {
        if (component !== null) {
          component.destroy();
          this.components.set(key, null);
        }
      });
      this.conditionCollection?.destroy();
      this.conditionUpdateObserver?.destroy();
      this.hot.rowIndexMapper.unregisterMap(this.pluginName ?? '');
    }

    super.destroy();
  }
}
