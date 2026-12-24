import {
  addClass,
  empty,
  hasClass,
  isShadowRoot,
  observeVisibilityChangeOnce,
  removeClass,
} from './helpers/dom/element';
import { RenderChangeTracker, markCellMetaChanged } from './core/incrementalRender/renderChangeTracker';
import { isFunction } from './helpers/function';
import { isDefined, isUndefined, isRegExp, isEmpty, stringify } from './helpers/mixed';
import { isMobileOrIpadOS } from './helpers/browser';
import EditorManager from './editorManager';
import EventManager from './eventManager';
import {
  deepClone,
  duckSchema,
  isObjectEqual,
  isObject,
  deepObjectSize,
  hasOwnProperty,
  createObjectPropListener,
  objectEach
} from './helpers/object';
import { arrayMap, arrayEach, arrayReduce, getDifferenceOfArrays, stringToArray, pivot } from './helpers/array';
import { instanceToHTML, instanceToTableElement } from './utils/parseTable';
import { staticRegister } from './utils/staticRegister';
import { getPlugin, getPluginsNames } from './plugins/registry';
import { initializePlugins, type BasePlugin } from './plugins/base/base';
import { getRenderer } from './renderers/registry';
import type { BaseRenderer } from './renderers/baseRenderer';
import { getEditor } from './editors/registry';
import { getValidator } from './validators/registry';
import { regExpValidator } from './validators/regExpValidator';
import { isMaxLengthActive, withMaxLength } from './validators/maxLengthValidator';
import { randomString, toUpperCaseFirst } from './helpers/string';
import { rangeEach, rangeEachReverse } from './helpers/number';
import TableView from './tableView';
import { spreadsheetColumnLabel, hasChangeForCell } from './helpers/data';
import { IndexMapper } from './translations';
import { registerAsRootInstance, hasValidParameter, isRootInstance } from './utils/rootInstance';
import { DEFAULT_COLUMN_WIDTH } from './3rdparty/walkontable/src';
import {
  hasLanguageDictionary,
  getValidLanguageCode,
  getTranslatedPhrase,
  warnAboutDeprecatedLanguageCode,
} from './i18n/registry';
import { warnUserAboutLanguageRegistration, normalizeLanguageCode } from './i18n/utils';
import { Selection } from './selection';
import {
  DataSource,
  MetaManager,
  DynamicCellMetaMod,
  ExtendMetaPropertiesMod,
  replaceData,
  runSourceDataValidator,
  runSourceDataValidators,
} from './dataMap';
import {
  createViewportScroller,
  Hooks,
  CellRangeToRenderableMapper,
} from './core/index';
import { installSelectionAnnouncer } from './core/selectionAnnouncer';
import {
  getValidationMessages,
  installValidationMessages,
  uninstallValidationMessages,
} from './core/validationMessages';
import {
  readInvalidReason,
  resolveValidationMessage,
  writeInvalidReason,
  type InvalidReason,
} from './core/validationMessages/message';
import {
  countSurplusTrailingItems,
  countTrailingItems,
  isSizeLowered,
  type MinimumSizes,
} from './core/minimumSizes';
import { ColumnSizeSettings } from './core/columnSizeSettings';
import { RowSizeSettings, type RowSizeOption } from './core/rowSizeSettings';
import { isAutoRowSizeOn, isExactRowHeight, resolveRowHeightSetting } from './core/rowHeightSetting';
import { isColumnLayoutKept, isSameColumnLayout, type ColumnLayout } from './core/columnLayout';
import type { HookCallback } from './core/hooks/bucket';
import type { GridSettings, ValidationMessage } from './core/settings';
import {
  FocusGridManager,
  createFocusScopeManager,
  registerAllFocusScopes
} from './focusManager';
import { createUniqueMap } from './utils/dataStructures/uniqueMap';
import { createShortcutManager } from './shortcuts';
import { createDragController } from './dragController';
import type { ShortcutManager } from './shortcuts';
import { registerAllShortcutContexts } from './shortcuts/contexts';
import { getThemeClassName } from './helpers/themes';
import { StylesHandler, isValidThemeName } from './utils/stylesHandler';
import { warn, warnOnce, removedWarnOnce, deprecatedWarnOnce } from './helpers/console';
import { throwWithCause } from './helpers/errors';
import { isSkippedPastLastColumn } from './utils/pastLastColumn';
import {
  install as installAccessibilityAnnouncer,
  uninstall as uninstallAccessibilityAnnouncer,
} from './utils/a11yAnnouncer';
import { initLicenseNotification } from './utils/licenseNotification';
import { initLicenseBranding } from './utils/licenseBranding';
import { getValueSetterValue } from './utils/valueAccessors';
import { getCellType, hasCellType } from './cellTypes/registry';
import { clipRemovalRange } from './utils/removalRange';
import { createThemeManager, isThemeOverrideEmpty } from './themes/engine';
import { LayoutManager, LAYOUT_SLOTS, refreshSlotFilledState, type LayoutConfig } from './core/layout';
import { getTheme, hasTheme, registerTheme, mainTheme } from './themes';
import type { ThemeBuilder } from './themes/engine/builder';
import type { ThemeOverridesInput } from './themes/engine/manager';
import CellCoords from './3rdparty/walkontable/src/cell/coords';
import CellRange from './3rdparty/walkontable/src/cell/range';
import type { CellChange, CellProperties, ColumnDataGetterSetterFunction, SettingsUpdate } from './settings';
import type {
  CellOptionMetaEntry, GridHelperInstance, HotInstance, KeptCellMetas, SelectAllOptions, ViewportScrollerInstance,
} from './core/types';
import { applyRootSize, getSideSlotsWidth, reapplyPixelRootHeight, reapplyRootWidth } from './core/rootSize';
import type { FocusScopeManager } from './focusManager/scopeManager';
import type { SelectionTableProps } from './selection/types';
import type { default as DataMapInstance } from './dataMap/dataMap';
import type { default as DataSourceInstance } from './dataMap/dataSource';
import type { CellValueOverlay, CommittedReadPurpose, KeptInPlacePurpose } from './dataMap/valueOverlay';
import type { default as EditorManagerInstance } from './editorManager';
import type { BaseEditor } from './editors/baseEditor';
import type { default as MetaManagerInstance } from './dataMap/metaManager';
import { OperationScope } from './core/operationScope';
import { PluginRequirements } from './core/pluginRequirements';
import { normalizeFixedColumnsAlias, withCallerFixedColumnsName } from './core/fixedColumnsAlias';
import { watchFontLoads } from './core/fontLoad';
import {
  detachValue,
  getOverlayCellState,
  recordCellChange,
  recordMetaRowsShift,
  UNJOURNALED_META_KEYS,
  type CellDelta,
  type ReversedCellRun,
} from './dataMap/dataJournal';
import DataMap from './dataMap/dataMap';
import { RowIdentity } from './core/rowIdentity/rowIdentity';
import { createWriteLedger, getCellWriteKey, isValidatorCorrection } from './core/writeLedger';
import type { LedgerCellMeta, WriteLedgerCall } from './core/writeLedger';
import { createRecordTracker } from './core/recordTracker';
import type { TrackedRecord } from './core/recordTracker';
import {
  captureRecord, createWaitingChangeRecords, followReplacedRecords, resolveRecord,
} from './core/waitingRecords';
import { createWaitingMetaStamps } from './core/waitingMetaStamps';
import { createColumnTracker } from './core/columnTracker';
import type { ColumnTracking, TrackedColumn } from './core/columnTracker';
import type { StampedMeta } from './core/waitingMetaStamps';
import type {
  RecordAnchor, RecordReader, RowShiftObserver, TrackedRecordHandle, WaitingChangeRecords,
} from './core/waitingRecords';
import { TYPE_EDITOR_REQUESTED_KEY } from './dataMap/metaManager/utils';
import { colToPropOrIndex } from './helpers/columnProp';

/**
 * The `TableView` getters behind the Core viewport getters that answer `null` while the view does not exist.
 */
type ViewportGetterName =
  | 'getFirstRenderedVisibleRow' | 'getLastRenderedVisibleRow'
  | 'getFirstRenderedVisibleColumn' | 'getLastRenderedVisibleColumn'
  | 'getFirstFullyVisibleRow' | 'getLastFullyVisibleRow'
  | 'getFirstFullyVisibleColumn' | 'getLastFullyVisibleColumn'
  | 'getFirstPartiallyVisibleRow' | 'getLastPartiallyVisibleRow'
  | 'getFirstPartiallyVisibleColumn' | 'getLastPartiallyVisibleColumn';

/**
 * The part of a sorting plugin that core reads and calls.
 */
interface SortingPluginLike {
  isSorted(): boolean;
  clearSort(): void;
}

/**
 * The part of the Filters plugin that core reads and calls.
 */
interface FiltersPluginLike {
  enabled: boolean;
  exportConditions(): unknown[];
  clearConditions(): void;
  filter(): void;
}

let activeGuid: string | null = null;

/**
 * Renumbers physical rows after a removal: a removed row is dropped, and every other row moves up by
 * the number of removed rows above it, the way the index mapper renumbers them.
 *
 * @param {number[]} rows The physical rows to renumber.
 * @param {number[]} removedRows The physical rows the removal took, in the numbering before it.
 * @returns {number[]} The rows that are left, in the numbering after the removal.
 */
function renumberAfterRemoval(rows: number[], removedRows: number[]): number[] {
  if (removedRows.length === 0) {
    return rows;
  }

  const sortedRemovedRows = removedRows.slice().sort((a, b) => a - b);
  const removedRowsSet = new Set(sortedRemovedRows);
  const renumberedRows: number[] = [];

  rows.forEach((row) => {
    if (removedRowsSet.has(row)) {
      return;
    }

    let low = 0;
    let high = sortedRemovedRows.length;

    // Counts the removed rows above `row`.
    while (low < high) {
      const middle = Math.floor((low + high) / 2);

      if (sortedRemovedRows[middle] < row) {
        low = middle + 1;
      } else {
        high = middle;
      }
    }

    renumberedRows.push(row - low);
  });

  return renumberedRows;
}

/**
 * Returns the first run of consecutive indexes in a list sorted in ascending order.
 *
 * @param {number[]} sortedIndexes The indexes, sorted in ascending order. Must not be empty.
 * @returns {number[]} The run as an `[index, amount]` pair.
 */
function getFirstConsecutiveRun(sortedIndexes: number[]): [number, number] {
  let amount = 1;

  while (amount < sortedIndexes.length && sortedIndexes[amount] === sortedIndexes[0] + amount) {
    amount += 1;
  }

  return [sortedIndexes[0], amount];
}

/**
 * Normalizes an array of `[index, amount]` pairs by merging overlapping or adjacent groups
 * into the smallest set of non-overlapping groups, sorted in ascending order.
 *
 * @param {number[][]} indexes Array of `[index, amount]` pairs to normalize.
 * @returns {number[][]} Normalized array of `[index, amount]` pairs.
 */
function normalizeIndexesGroup(indexes: number[][]): number[][] {
  if (indexes.length === 0) {
    return [];
  }

  const sortedIndexes = [...indexes];

  // Sort the indexes in ascending order.
  sortedIndexes.sort(([indexA], [indexB]) => {
    if (indexA === indexB) {
      return 0;
    }

    return indexA > indexB ? 1 : -1;
  });

  // Normalize the {index, amount} groups into bigger groups.
  const normalizedIndexes = arrayReduce(sortedIndexes, (acc: number[][], [groupIndex, groupAmount]: number[]) => {
    const previousItem = acc[acc.length - 1];
    const [prevIndex, prevAmount] = previousItem;
    const prevLastIndex = prevIndex + prevAmount;

    if (groupIndex <= prevLastIndex) {
      const amountToAdd = Math.max(groupAmount - (prevLastIndex - groupIndex), 0);

      previousItem[1] += amountToAdd;
    } else {
      acc.push([groupIndex, groupAmount]);
    }

    return acc;
  }, [sortedIndexes[0]]);

  return normalizedIndexes;
}

/**
 * Keeps the collection of the all Handsontable instances created on the same page. The
 * list is then used to trigger the "afterUnlisten" hook when the "listen()" method was
 * called on another instance.
 *
 * @type {Map<string, Core>}
 */
const foreignHotInstances = new Map();

/**
 * Tells whether a change source is an undo or redo replay.
 *
 * @param {string} [source] The change source.
 * @returns {boolean}
 */
function isUndoRedoSource(source: string | undefined): boolean {
  return source === 'UndoRedo.undo' || source === 'UndoRedo.redo';
}

/**
 * The operation name each `alter()` action runs under. The names are the `actionType` values the
 * UndoRedo hooks have always reported for these actions, so they must not change.
 */
const ALTER_OPERATION_NAMES: Readonly<Record<string, string>> = Object.freeze({
  insert_row_above: 'insert_row',
  insert_row_below: 'insert_row',
  insert_col_start: 'insert_col',
  insert_col_end: 'insert_col',
  remove_row: 'remove_row',
  remove_col: 'remove_col',
});

/**
 * A cell as it was before a write that is to be journaled.
 */
interface CellBeforeWrite {
  /**
   * Whether the value overlay held a value for the cell.
   */
  held: boolean;
  /**
   * The raw value the cell showed, by reference.
   */
  rawShown: unknown;
  /**
   * A detached copy of the value the cell showed.
   */
  shown: unknown;
  /**
   * The raw value the data source held, by reference. The shown value, unless the overlay held the cell.
   */
  rawCommitted: unknown;
  /**
   * A detached copy of the value the data source held.
   */
  committed: unknown;
}

/**
 * The external data source a settings update starts from, read before the payload merges.
 */
interface PreviousDataSource {
  /**
   * The `dataProvider` value before the payload merged.
   */
  dataProvider: unknown;
  /**
   * Whether `hasExternalDataSource` answered `true` at the end of the last settings update. Always `false` at init.
   */
  isExternal: boolean;
}

/**
 * A configuration option removed from the public API.
 */
interface RemovedOption {
  /**
   * The option name as it appears in the settings object.
   */
  name: string;
  /**
   * The release that removed the option.
   */
  version: string;
  /**
   * Documentation page that describes the migration path. Points at the release that removed the
   * option, so each entry carries its own URL rather than a shared one.
   */
  migrationUrl: string;
}

/**
 * Configuration options removed from the public API, with the version that removed them.
 * Configuring one prints a one-time warning; the value is ignored.
 *
 * `persistentState` says 17.0.0, not 18.0.0: #12015 removed the plugin, its option, and its hooks
 * in 17.0.0, and no published 17.x or 18.x package carries them. The 18.0.0 changelog entry for
 * #12727 describes deleting a copy that the TypeScript conversion re-created on `develop` after
 * 17.1.0 and that never shipped.
 *
 * `datePickerConfig` is deliberately absent: `DateEditor#prepare` already warns about it, and it
 * also sees the per-cell forms that `warnAboutRemovedOptions` cannot.
 *
 * @type {ReadonlyArray<RemovedOption>}
 */
const REMOVED_OPTIONS: ReadonlyArray<RemovedOption> = [
  {
    name: 'persistentState',
    version: '17.0.0',
    migrationUrl: 'https://handsontable.com/docs/javascript-data-grid/changelog-17/',
  },
  {
    name: 'correctFormat',
    version: '18.0.0',
    migrationUrl: 'https://handsontable.com/docs/javascript-data-grid/migration-from-17.1-to-18.0/',
  },
];

/**
 * Warns once per removed option found anywhere in the passed settings.
 *
 * Scans the top level, every entry of an array-form `columns`, and every entry of the declarative
 * `cell` array, because the removed options are not all global: `correctFormat` is a cell option,
 * so `columns: [{ correctFormat: true }]` and `cell: [{ row, col, correctFormat: true }]` are its
 * common forms, and a top-level-only check would leave those callers with a clean console and
 * silently dropped date auto-correction.
 *
 * The remaining per-cell forms - a `cells` function, or meta set through `setCellMeta` - stay
 * uncovered. Reaching them means inspecting resolved meta for every cell on every render, which
 * costs more than the warning is worth.
 *
 * @param {object} settings Settings object passed to `updateSettings`.
 */
function warnAboutRemovedOptions(settings: Record<string, unknown>): void {
  const columns: unknown[] = Array.isArray(settings.columns) ? settings.columns as unknown[] : [];
  const cells: unknown[] = Array.isArray(settings.cell) ? settings.cell as unknown[] : [];
  const scopes: unknown[] = [settings, ...columns, ...cells];

  REMOVED_OPTIONS.forEach(({ name, version, migrationUrl }) => {
    const isUsed = scopes.some(
      scope => isObject(scope) && isDefined((scope as Record<string, unknown>)[name])
    );

    if (isUsed) {
      removedWarnOnce(`Core.removedOption.${name}`,
        `The "${name}" setting was removed in Handsontable ${version} and is ignored. ` +
        `See ${migrationUrl} for the migration path.`);
    }
  });
}

/**
 * Validates a single `setDataAtCell` change and returns the visual column index it addresses.
 *
 * Kept out of `setDataAtCell` so that method stays within the cognitive complexity limit.
 *
 * @param {Array} change A single change in format `[row, column, value]`.
 * @returns {number} The visual column index the change addresses.
 */
function getSetDataAtCellColumn(change: [number, string | number, unknown]): number {
  if (typeof change !== 'object') {
    throwWithCause('Method `setDataAtCell` accepts row number or changes array of arrays as its first parameter');
  }

  const visualColumn = change[1];

  if (typeof visualColumn !== 'number') {
    // eslint-disable-next-line max-len
    throwWithCause('Method `setDataAtCell` accepts row and column number as its parameters. If you want to use object property name, use method `setDataAtRowProp`');
  }

  return visualColumn;
}

/**
 * Internal Core properties not exposed in HotInstance but accessed by constructor-assigned
 * function expressions. These are implementation details of the Core constructor that
 * cannot be part of the public HotInstance interface.
 *
 * @private
 */
interface CoreInternals {
  renderSuspendedCounter: number;
  executionSuspendedCounter: number;
  isExecutionSuspended(): boolean;
  timeouts: ReturnType<typeof setTimeout>[];
  microtasks: Set<{ cancelled: boolean }>;
  _validateCells(callback?: (valid: boolean) => void, rows?: number[], columns?: number[]): void;
  selectAll(
    includeRowHeaders?: boolean,
    includeColumnHeaders?: boolean,
    options?: SelectAllOptions,
    changeListener?: boolean
  ): void;
}

/**
 * Options holding a frozen row or column count. `alter()` and some plugins lower them directly on the
 * table meta, which `updateSettings()` has to be able to override afterwards.
 */
const FROZEN_COUNT_OPTIONS = new Set([
  'fixedRowsTop',
  'fixedRowsBottom',
  'fixedColumnsStart',
  'fixedColumnsLeft',
  'fixedColumnsEnd',
]);

/**
 * Handsontable constructor.
 *
 * @core
 * @class Core
 * @description
 *
 * The `Handsontable` class (known as the `Core`) lets you modify the grid's behavior by using Handsontable DataGrid's public API methods.
 *
 * ::: only-for react
 * To use these methods, associate a Handsontable instance with your instance
 * of the [`HotTable` component](@/guides/getting-started/installation/installation.md#_4-use-the-hottable-component),
 * by using React's `ref` feature (read more on the [Instance methods](@/guides/getting-started/react-methods/react-methods.md) page).
 * :::
 *
 * ::: only-for angular
 * To use these methods, associate a Handsontable instance with your instance
 * of the [`HotTable` component](@/guides/getting-started/installation/installation.md#5-use-the-hottable-component),
 * by using `@ViewChild` decorator (read more on the [Instance access](@/guides/getting-started/angular-hot-instance/angular-hot-instance.md) page).
 * :::
 *
 * ## How to call a method
 *
 * ::: only-for javascript
 * ```js
 * // create a Handsontable instance
 * const hot = new Handsontable(document.getElementById('example'), options);
 *
 * // call a method
 * hot.setDataAtCell(0, 0, 'new value');
 * ```
 * :::
 *
 * ::: only-for react
 * ```jsx
 * import { useRef } from 'react';
 *
 * const hotTableComponent = useRef(null);
 *
 * <HotTable
 *   // associate your `HotTable` component with a Handsontable instance
 *   ref={hotTableComponent}
 *   settings={options}
 * />
 *
 * // access the Handsontable instance, under the `.current.hotInstance` property
 * // call a method
 * hotTableComponent.current.hotInstance.setDataAtCell(0, 0, 'new value');
 * ```
 * :::
 *
 * ::: only-for angular
 * ```ts
 * import { Component, ViewChild, AfterViewInit } from "@angular/core";
 * import {
 *   GridSettings,
 *   HotTableComponent,
 *   HotTableModule,
 * } from "@handsontable/angular-wrapper";
 *
 * `@Component`({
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
 *     columns: [{}],
 *   };
 *
 *   ngAfterViewInit(): void {
 *     // Access the Handsontable instance
 *     // Call a method
 *     this.hotTable?.hotInstance?.setDataAtCell(0, 0, "new value");
 *   }
 * }
 * ```
 * :::
 *
 * @param {HTMLElement} rootContainer The element to which the Handsontable instance is injected.
 * @param {object} userSettings The user defined options.
 * @param {boolean} [rootInstanceSymbol=false] Indicates if the instance is root of all later instances created.
 */
export default function Core(
  this: HotInstance,
  rootContainer: HTMLElement,
  userSettings: Record<string, unknown> & { initialState?: Record<string, unknown> },
  rootInstanceSymbol: symbol | boolean = false
) {
  let instance: HotInstance = this;

  const eventManager = new EventManager(instance);
  const openWriteLedger = createWriteLedger();
  /**
   * Follows the records that something waits on (a change that waits for its validator, an editor that waits
   * for the answer) by their physical rows, see `core/recordTracker.ts`.
   */
  const recordTracker = createRecordTracker(() => instance.rowIndexMapper);
  /**
   * Follows the physical columns a change that waits for its validator is made at, see `core/columnTracker.ts`.
   */
  const columnTracking: ColumnTracking = {
    tracker: createColumnTracker(() => instance.columnIndexMapper),
    toTrackedPhysicalColumn: prop => getTrackedPhysicalColumn(prop),
    toProp: physicalColumn => physicalColumn,
  };
  /**
   * Keeps the `row` and `visualRow` of the stored cell meta of every validator call made for a change on the
   * rows its record has, so `this.visualRow` in a validator and the row of `afterValidate` name the record
   * whatever moved it while the validator ran, see `core/waitingMetaStamps.ts`.
   */
  const waitingMetaStamps = createWaitingMetaStamps<Record<string, unknown> & StampedMeta>(
    () => instance.rowIndexMapper,
    physicalRow => instance.toVisualRow(physicalRow),
    {
      getIndexMapper: () => instance.columnIndexMapper,
      toVisualColumn: physicalColumn => instance.toVisualColumn(physicalColumn),
      toProp: physicalColumn => physicalColumn,
    },
  );
  /**
   * The stored cell metas of waiting validator calls whose record `updateData()` moved to another physical row
   * while the meta stays stored at the row it was read from (`updateData()` keeps cell meta by physical row). The
   * meta there belongs to the record now at that row, so the answer of such a call is written only to the meta at
   * the record's row (`persistValidationResult()`), never on the call's own meta object. Each maps to the tracked
   * record of its call. A meta leaves the map when the next validator call starts on it.
   */
  const displacedMetas = new WeakMap<object, TrackedRecord>();
  /**
   * What the record resolution reads from the grid, see `core/waitingRecords.ts`.
   */
  const recordReader: RecordReader = {
    countPhysicalRows: () => instance.rowIndexMapper.getNumberOfIndexes(),
    countVisualRows: () => instance.countRows(),
    readRowObject: physicalRow => dataSource.modifyRowData(physicalRow),
    getStoredMeta: (physicalRow, physicalColumn) => metaManager.getCellMetaIfExists(physicalRow, physicalColumn),
    readKeyedRowId: physicalRow => rowIdentity.getKeyedRowIdAtPhysicalRow(physicalRow),
    findPhysicalRowById: (id) => {
      try {
        return rowIdentity.getPhysicalRowById(id);

      } catch {
        return null;
      }
    },
  };
  /**
   * Tells a waiting change of a row past the last one about the rows `alter()`, a write past the last row or
   * a spare-row option inserts or removes, by their visual rows, and about a change of the number of trimmed rows
   * (read on every `cacheUpdated` of the row index mapper), see `core/waitingRecords.ts`.
   *
   * @param {object} listener The listener.
   * @returns {Function} Stops telling the listener.
   */
  const observeRowShifts: RowShiftObserver = (listener) => {
    const rowIndexMapper = instance.rowIndexMapper;
    const countTrimmedRows = () => rowIndexMapper.getNumberOfIndexes() - rowIndexMapper.getNotTrimmedIndexesLength();
    let trimmedRows = countTrimmedRows();
    const onAfterCreateRow = (visualRow: number, amount: number) => listener.rowsInserted(visualRow, amount);
    const onAfterRemoveRow = (visualRow: number, amount: number) => listener.rowsRemoved(visualRow, amount);
    const onCacheUpdated = () => {
      const previousTrimmedRows = trimmedRows;

      trimmedRows = countTrimmedRows();

      if (trimmedRows !== previousTrimmedRows) {
        listener.trimmedRowsChanged(trimmedRows - previousTrimmedRows);
      }
    };

    instance.addHook('afterCreateRow', onAfterCreateRow);
    instance.addHook('afterRemoveRow', onAfterRemoveRow);
    rowIndexMapper.addLocalHook('cacheUpdated', onCacheUpdated);

    return () => {
      rowIndexMapper.removeLocalHook('cacheUpdated', onCacheUpdated);

      if (instance) {
        instance.removeHook('afterCreateRow', onAfterCreateRow);
        instance.removeHook('afterRemoveRow', onAfterRemoveRow);
      }
    };
  };
  let datamap: DataMapInstance;
  let dataSource: DataSourceInstance;
  /**
   * The cell value layer the PendingChanges plugin registers over the data source, or `null`.
   */
  let valueOverlay: CellValueOverlay | null = null;
  /**
   * How many `_runWithoutValueOverlay()` calls are open.
   */
  let valueOverlaySuspendDepth = 0;
  let grid: GridHelperInstance;
  let editorManager: EditorManagerInstance;
  let focusGridManager: FocusGridManager;
  let viewportScroller: ViewportScrollerInstance;
  let firstRun: boolean | [null, string] = true;
  /**
   * The step `_applySettingsAndData()` is in: `'configure'` while it applies its settings, `'data'`
   * while it loads the data, `'meta'` while it runs the meta phases it held back, and `null` outside the
   * call.
   */
  let dataWorkPhase: 'configure' | 'data' | 'meta' | null = null;
  /**
   * The meta phases of the settings updates made while `_applySettingsAndData()` configures, run
   * after its load in the order the updates were made.
   */
  let heldMetaPhases: (() => void)[] = [];
  /**
   * How many lifecycle passes are open: `updateSettings()` and `_applySettingsAndData()` calls, plugin
   * lifecycle calls (`enablePlugin()`, `updatePlugin()`, `disablePlugin()`), and runs of the ready steps.
   * The ready steps the plugins owe (`BasePlugin#onGridReady()`) wait while a pass is open, so a pass
   * enables or updates every plugin before any of them runs its step.
   */
  let lifecyclePassDepth = 0;
  /**
   * Whether a plugin may owe a ready step: set by every plugin lifecycle call (the only way a plugin comes
   * to owe one), cleared once a run of the steps leaves none owed. A pass that ran no plugin call then
   * skips the steps without looking at any plugin.
   */
  let readyStepsMayBeOwed = false;
  /**
   * `true` while the grid's init pass runs the ready steps: before the `init` hook and the first render, with
   * the renders they ask for held.
   */
  let initReadyStepsRunning = false;
  /**
   * The column layout a data replacement made by `updateSettings()` must compare with the one it builds: the layout
   * read before the payload merged, and whether columns added after the existing ones leave it as it was. `null`
   * outside such a replacement.
   */
  let pendingColumnLayoutCheck: { previousLayout: ColumnLayout, columnsPath: boolean } | null = null;

  /**
   * Set while an `updateData()` call starts the column state over beside a sort or a filter, so they are cleared once
   * the call has finished. Both name columns and change the rows, so the rows would keep a result the column state no
   * longer describes.
   */
  let rowStateToClearAfterDataUpdate: { sorting: SortingPluginLike | null, filters: FiltersPluginLike | null } | null =
    null;
  /**
   * Set when `destroy()` starts, so no ready step runs against a grid being torn down.
   */
  let isBeingDestroyed = false;
  /**
   * Set while a `beforeSuspendExecution` or `beforeResumeExecution` listener runs. A suspend or resume the
   * listener makes on this grid is part of the call that fired it, so it fires no execution hooks (see
   * `suspendExecution()`).
   */
  let isRunningBeforeExecutionHook = false;
  /**
   * The settings core's own init settings pass applies, while `beforeInit` runs, or `null` outside that
   * window (see `_replaceInitPassSettings()`).
   */
  let initPassSettings: Record<string, unknown> | null = null;
  /**
   * The functions that read every `updateSettings()` and `_applySettingsAndData()` payload, and the values
   * `_replaceInitPassSettings()` hands the init pass, before they are applied, in the order they were added
   * (see `_addSettingsFilter()`).
   */
  const settingsFilters: Array<(settings: SettingsUpdate) => SettingsUpdate> = [];
  /**
   * Runs a settings payload through every filter `_addSettingsFilter()` added, in order.
   *
   * @param {object} settings The payload.
   * @returns {object} The payload to apply.
   */
  const filterSettings = (settings: SettingsUpdate) => settingsFilters
    .reduce((payload, filter) => filter(payload), settings);
  /**
   * The plugins other plugins need running (see `_requirePlugin()`).
   */
  const pluginRequirements = new PluginRequirements();
  /**
   * The functions told about a change set whose `afterChange` call the cell value layer holds back, and
   * about the values the layer gives up without a write (see `_addHeldChangesListener()`).
   */
  const heldChangesListeners: Array<{
    listener: (changes: CellChange[], source: string) => void,
    orderIndex: number,
  }> = [];
  /**
   * Whether the `afterChange` call that runs now reports changes the listeners of the held changes have
   * heard already (see `_reportHeldChanges()`).
   */
  let isReportingHeldChanges = false;
  /**
   * Whether the cell value layer tells the held changes listeners about values it discarded (`_notifyHeldChanges()`
   * with `discarded`), see `_isNotifyingDiscardedChanges()`.
   */
  let isNotifyingDiscardedChanges = false;
  /**
   * Adds a function to `heldChangesListeners`, after the ones of the same or a lower order index.
   *
   * @param {Function} listener The function to add.
   * @param {number} orderIndex Its place among the listeners, as the order index of `addHook()`.
   */
  const addHeldChangesListener = (listener: (changes: CellChange[], source: string) => void, orderIndex: number) => {
    if (heldChangesListeners.some(entry => entry.listener === listener)) {
      return;
    }

    const next = heldChangesListeners.findIndex(entry => entry.orderIndex > orderIndex);

    heldChangesListeners.splice(next === -1 ? heldChangesListeners.length : next, 0, { listener, orderIndex });
  };
  /**
   * Takes a function out of `heldChangesListeners`.
   *
   * @param {Function} listener The function to remove.
   */
  const removeHeldChangesListener = (listener: (changes: CellChange[], source: string) => void) => {
    const index = heldChangesListeners.findIndex(entry => entry.listener === listener);

    if (index !== -1) {
      heldChangesListeners.splice(index, 1);
    }
  };
  /**
   * The functions told about a change set that waited for its validators while `loadData()` replaced the
   * data, and that is therefore never applied (see `_addDroppedChangesListener()`).
   */
  const droppedChangesListeners: Array<
    (changes: CellChange[], source: string | undefined, rejectedChanges: CellChange[]) => void
  > = [];
  /**
   * The change sets made on the data the grid holds that wait for their validators, with their source (see
   * `_getWaitingChangeSets()`). A set leaves when its validators have answered, written or dropped, and every
   * set leaves on `loadData()`, which drops them all; a set whose validator never answers leaves then too.
   */
  /**
   * The functions that can bring a row a hiding feature of their own keeps off screen into view (see
   * `_addRowRevealer()`).
   */
  const rowRevealers: Array<() => (visualRow: number) => boolean> = [];
  const waitingChangeSets: Map<CellChange[], { source: string | undefined, records: WaitingChangeRecords }> =
    new Map();
  /**
   * The record bookkeeping of every change a waiting set captured a record for, read by `getPhysicalRowOfChange()`
   * in O(1). An entry lives from the capture until the set has dispatched its `afterChange` (or was dropped), when
   * `WaitingChangeRecords#release()` takes it out, so a listener of `beforeChangeRender` or `afterChange` can still
   * find the record of a change whose row reads `null`. Weak, so it holds no change alive.
   */
  const waitingChangeRecords: WeakMap<object, WaitingChangeRecords> = new WeakMap();
  /**
   * How many validator answers run right now, nested: the microtask that calls a validator, and the callback the
   * validator answers with (which runs inside that microtask when the validator answers synchronously).
   */
  let validatorAnswerDepth = 0;
  /**
   * The functions `_runAfterValidatorAnswer()` queued while a validator answer ran. They run when the outermost
   * answer has released its hold on the transaction of the change it answers (see `leaveValidatorAnswer()`).
   */
  const afterValidatorAnswer: Array<() => void> = [];
  // Guards `init()` so it runs once per instance. Set at the very top of `init()`, before any work, so
  // that a second call is a no-op regardless of how the first one ended (see the `init` method).
  let initialized = false;
  // Guards the "colorScheme/density need the theme engine" warning so it is logged once per
  // instance instead of on every `updateSettings()` call that carries the options.
  let themeOverridesWarningShown = false;
  // Set only when the table is initialized while invisible (see the `init` method). Kept in the closure, not on
  // the instance, because `destroy` nulls every instance property before it could be read there.
  let visibilityObserver: IntersectionObserver | null = null;
  // Groups the mutating calls into one transaction per user action (see `runOperation`). Kept in the
  // closure, not on the instance, because `destroy` nulls every instance property before it runs.
  const operationScope = new OperationScope();
  /**
   * The number of validator calls made for a change (`validateChanges`) on the data the grid holds that
   * have not answered yet. A call that throws, or answers more than once, is counted out once. A validator
   * that never answers stays counted until the next `loadData()`, which starts a new count. Calls made by
   * `validateCells()` and its siblings are not counted: they hold no change waiting to be written.
   */
  let pendingValidatorAnswers = 0;
  /**
   * Whether `validateChanges` is calling `validateCell` right now, so the call counts as a change that
   * waits for its validator. `validateCell` reads and clears it first, before any hook runs: a
   * `beforeValidate` listener can make a validated change of its own, and its nested `validateChanges`
   * would otherwise set or clear the flag the outer call reads.
   */
  let isValidatingChange = false;
  /**
   * Advances on every `loadData()`. A validator call remembers the load it started on, and its answer is
   * counted out only while that load is still the current one.
   */
  let validationLoadGeneration = 0;
  /**
   * Whether the `postAfterValidate` hook that runs now reports the answer of a validator call made before
   * the last `loadData()`. Such an answer belongs to a change the load dropped, so a listener waiting for
   * the answer to a later call (an editor's wait) must not take it (see `_isAnsweringStaleValidation()`).
   */
  let isAnsweringStaleValidation = false;
  /**
   * Advances on every `validateCell()` call that runs a validator function, so each call has an id of its own.
   */
  let validationCallCounter = 0;
  /**
   * The id of the `validateCell()` call whose `beforeValidate` or `postAfterValidate` hook runs now, or `null`
   * outside both (see `_getValidationCallId()`).
   */
  let currentValidationCallId: number | null = null;
  /**
   * The `validationLoadGeneration` of the validator call whose validator runs now, or `null` outside one. A
   * validator writes a correction through a nested `setDataAtCell(..., 'xValidator')`, and that correction
   * belongs to the change the validator checks, so it takes this generation instead of the current one: when
   * the change was dropped, its correction is dropped with it.
   */
  let runningValidatorLoadGeneration: number | null = null;
  /**
   * The cell meta of the validator call whose validator runs now, or `null` outside one. A correction the validator
   * writes to a `null` row (its record has no visual row) belongs to the change this call validates first.
   */
  let runningValidatorMeta: (Record<string, unknown> & StampedMeta) | null = null;
  /**
   * The `validationLoadGeneration` of every validator call made for a change that has not answered yet, counted
   * in `_hasPendingValidation()` or not (a call a `beforeValidate` load overtook is not counted, but its validator
   * still runs and can still correct), by the cell it validates (property, then the tracked record of its row),
   * oldest first. The record is tracked (`recordTracker`), so a sort, a move or an insert made while the call
   * waits leaves the entry on the record the call validates. A validator that writes its correction later than
   * its own synchronous run (after a timer or a request) is no longer inside `runningValidatorLoadGeneration`, so
   * the correction finds the call it corrects here, by the record its row holds when it is written. An entry
   * leaves when its call answers or throws; a load leaves the entries in place, because the calls they stand for
   * are still out and their corrections still belong to the data they were made on.
   */
  const unansweredValidatorGenerations: Map<unknown, Map<TrackedRecord, number[]>> = new Map();

  /**
   * Records an unanswered validator call made for a change, until `releaseValidatorGeneration()`.
   *
   * @param {object} record The tracked record of the row the validator checks.
   * @param {*} prop The property the validator checks.
   * @param {number} generation The `validationLoadGeneration` of the call.
   */
  const recordValidatorGeneration = (record: TrackedRecord, prop: unknown, generation: number) => {
    if (!unansweredValidatorGenerations.has(prop)) {
      unansweredValidatorGenerations.set(prop, new Map());
    }

    const records = unansweredValidatorGenerations.get(prop)!;

    records.set(record, [...(records.get(record) ?? []), generation]);
  };

  /**
   * Forgets one unanswered validator call `recordValidatorGeneration()` recorded.
   *
   * @param {object} record The tracked record of the row the validator checks.
   * @param {*} prop The property the validator checks.
   * @param {number} generation The `validationLoadGeneration` of the call.
   */
  const releaseValidatorGeneration = (record: TrackedRecord, prop: unknown, generation: number) => {
    const records = unansweredValidatorGenerations.get(prop);
    const generations = records?.get(record);
    const index = generations?.indexOf(generation) ?? -1;

    if (!records || !generations || index === -1) {
      return;
    }

    generations.splice(index, 1);

    if (generations.length === 0) {
      records.delete(record);
    }

    if (records.size === 0) {
      unansweredValidatorGenerations.delete(prop);
    }
  };

  /**
   * Returns the `validationLoadGeneration` a change set made now addresses: the current one, or, for a
   * validator's correction (`isValidatorCorrection()`), the one of the validator call that writes it. A
   * correction written while its validator runs takes `runningValidatorLoadGeneration`. One written later takes
   * the oldest unanswered call on the cells it writes, found by the record the correction's row holds now: when
   * calls from before and after a load wait on one cell, the older one's correction must not land in the loaded
   * rows, and a newer call's correction dropped by mistake loses a correction, which is the lesser harm. A
   * correction for a cell no call waits on takes the current one.
   *
   * @param {string} [source] The change source.
   * @param {Array} [changes] The changes, in the form `[row, prop, ...]`.
   * @returns {number}
   */
  const getChangeLoadGeneration = (source: string | undefined, changes: CellChange[] = []) => {
    if (!isValidatorCorrection(source)) {
      return validationLoadGeneration;
    }

    if (runningValidatorLoadGeneration !== null) {
      return runningValidatorLoadGeneration;
    }

    let generation = validationLoadGeneration;

    changes.forEach(([row, prop]) => {
      const physicalRow = Number.isInteger(row) ? getPhysicalRowOfExistingRow(row) : null;
      const record = physicalRow === null ? undefined : recordTracker.find(physicalRow);
      const oldest = record === undefined ? undefined : unansweredValidatorGenerations.get(prop)?.get(record)?.[0];

      if (oldest !== undefined && oldest < generation) {
        generation = oldest;
      }
    });

    return generation;
  };
  /**
   * Watches the root wrapper's edge slots for a height change (a bar that mounts after init, wraps
   * after a locale switch, or grows a horizontal scrollbar once its width is clamped). A slot's
   * height feeds two things nothing else observes: the pixel `height` core writes on the root, and
   * the height the engine reserves inside a scrollable ancestor (`layoutReservedHeight`).
   */
  let slotsResizeObserver: ResizeObserver | null = null;
  let reserveSlotsChangedAtInit: (() => boolean) | null = null;
  /**
   * Stops watching the document's web font loads (see `refreshAfterFontsLoad()`), or `null` before
   * `init` started watching.
   */
  let stopWatchingFontLoads: (() => void) | null = null;
  /**
   * Waits for a grid that was hidden when a web font loaded to be shown, so the re-measure skipped then
   * runs (see `refreshAfterFontsLoad()`), or `null` when no re-measure is owed.
   */
  let fontRefreshVisibilityObserver: IntersectionObserver | null = null;

  /**
   * Watches the elements registered in the `start`/`end` side slots (never the slots themselves:
   * they span the full wrapper height at the same DOM depth as the top/bottom slots, so a render in
   * `slotsResizeObserver`'s callback would resize them in the same frame and the browser would report
   * a ResizeObserver loop). A panel that changes its width re-applies the `width` option, which
   * includes the side panels.
   */
  let sideSlotsResizeObserver: ResizeObserver | null = null;

  const mergedUserSettings: GridSettings = {
    ...userSettings.initialState,
    ...userSettings,
  } as GridSettings;

  if (hasValidParameter(rootInstanceSymbol)) {
    registerAsRootInstance(this);
  }

  /**
   * Reference to the root container.
   *
   * @private
   * @type {HTMLElement}
   */
  this.rootContainer = rootContainer;

  /**
   * Reference to the wrapper element.
   *
   * @private
   * @type {HTMLElement}
   */
  this.rootWrapperElement = null!;

  /**
   * Reference to the grid element.
   *
   * @private
   * @type {HTMLElement}
   */
  this.rootGridElement = null!;

  /**
   * Reference to the grid content element. Wraps the grid (table) together with the grid focus-scope
   * tab-catchers, so siblings of this element inside `ht-grid` (e.g. the empty-data-state) stay
   * outside the grid focus scope.
   *
   * @private
   * @type {HTMLElement}
   */
  this.rootGridContentElement = null!;

  /**
   * Reference to the top slot element. A wrapper slot rendered above the grid for plugin UI
   * (for example toolbars). Ordered through the layout manager.
   *
   * @private
   * @type {HTMLElement}
   */
  this.rootSlotTopElement = null!;

  /**
   * Reference to the bottom slot element (pagination, license notification).
   *
   * @private
   * @type {HTMLElement}
   */
  this.rootSlotBottomElement = null!;

  /**
   * Reference to the start slot element. A wrapper slot rendered at the inline-start edge of the
   * grid, spanning the full wrapper height (for example a side panel). Ordered through the layout
   * manager. It is inserted into the root wrapper only while it holds an element, so a grid without
   * side panels keeps the wrapper's original children.
   *
   * @private
   * @type {HTMLElement}
   */
  this.rootSlotStartElement = null!;

  /**
   * Reference to the end slot element. A wrapper slot rendered at the inline-end edge of the grid,
   * spanning the full wrapper height. Ordered through the layout manager. Like the start slot, it is
   * inserted into the root wrapper only while it holds an element.
   *
   * @private
   * @type {HTMLElement}
   */
  this.rootSlotEndElement = null!;

  /**
   * Reference to the overlays element (dialog). Note: the empty-data-state lives inside the grid
   * element (`ht-grid`), not here.
   *
   * @private
   * @type {HTMLElement}
   */
  this.rootOverlaysElement = null!;

  /**
   * Reference to the portal element.
   *
   * @private
   * @type {HTMLElement}
   */
  this.rootPortalElement = null!;

  // TODO: check if references to DOM elements should be move to UI layer (Walkontable)
  /**
   * Reference to the container element.
   *
   * @private
   * @type {HTMLElement}
   */
  this.rootElement = isRootInstance(this) ? rootContainer.ownerDocument.createElement('div') : rootContainer;

  /**
   * The nearest document over container.
   *
   * @private
   * @type {Document}
   */
  this.rootDocument = rootContainer.ownerDocument;

  /**
   * Window object over container's document.
   *
   * @private
   * @type {Window}
   */
  this.rootWindow = this.rootDocument.defaultView!;

  if (isRootInstance(this)) {
    this.rootWrapperElement = this.rootDocument.createElement('div');

    this.rootSlotTopElement = this.rootDocument.createElement('div');
    this.rootGridElement = this.rootDocument.createElement('div');
    this.rootGridContentElement = this.rootDocument.createElement('div');
    this.rootOverlaysElement = this.rootDocument.createElement('div');
    this.rootSlotBottomElement = this.rootDocument.createElement('div');
    this.rootSlotStartElement = this.rootDocument.createElement('div');
    this.rootSlotEndElement = this.rootDocument.createElement('div');
    this.rootPortalElement = this.rootDocument.createElement('div');

    addClass(this.rootElement, ['ht-wrapper', 'handsontable']);
    addClass(this.rootWrapperElement, 'ht-root-wrapper');

    if (isShadowRoot(this.rootContainer.getRootNode())) {
      addClass(this.rootWrapperElement, 'ht-shadow-dom');
    }
    addClass(this.rootSlotTopElement, 'ht-slot-top');
    addClass(this.rootGridElement, 'ht-grid');
    addClass(this.rootGridContentElement, 'ht-grid-content');
    addClass(this.rootOverlaysElement, 'ht-overlay');
    addClass(this.rootSlotBottomElement, 'ht-slot-bottom');
    addClass(this.rootSlotStartElement, 'ht-slot-start');
    addClass(this.rootSlotEndElement, 'ht-slot-end');

    this.rootGridContentElement.appendChild(this.rootElement);
    this.rootGridElement.appendChild(this.rootGridContentElement);
    this.rootWrapperElement.appendChild(this.rootSlotTopElement);
    this.rootWrapperElement.appendChild(this.rootGridElement);
    this.rootWrapperElement.appendChild(this.rootSlotBottomElement);
    this.rootWrapperElement.appendChild(this.rootOverlaysElement);
    this.rootContainer.appendChild(this.rootWrapperElement);
    (this.rootWrapperElement as HTMLElement & { __hotInstance: HotInstance }).__hotInstance = this;

    addClass(this.rootPortalElement, 'ht-portal');

    this.rootDocument.body.appendChild(this.rootPortalElement);
  }

  /**
   * A boolean to tell if the Handsontable has been fully destroyed. This is set to `true`
   * after `afterDestroy` hook is called.
   *
   * @memberof Core#
   * @member isDestroyed
   * @type {boolean}
   */
  this.isDestroyed = false;

  /**
   * The counter determines how many times the render suspending was called. It allows
   * tracking the nested suspending calls. For each render suspend resuming call the
   * counter is decremented. The value equal to 0 means the render suspending feature
   * is disabled.
   *
   * @private
   * @type {number}
   */
  this.renderSuspendedCounter = 0;

  /**
   * The counter determines how many times the execution suspending was called. It allows
   * tracking the nested suspending calls. For each execution suspend resuming call the
   * counter is decremented. The value equal to 0 means the execution suspending feature
   * is disabled.
   *
   * @private
   * @type {number}
   */
  this.executionSuspendedCounter = 0;

  const layoutDirection = mergedUserSettings?.layoutDirection ?? 'inherit';

  const rootElementDirection = ['rtl', 'ltr'].includes(layoutDirection) ?
    layoutDirection : this.rootWindow.getComputedStyle(this.rootElement).direction;

  this.rootElement.setAttribute('dir', rootElementDirection);
  this.rootWrapperElement?.setAttribute('dir', rootElementDirection);

  /**
   * Checks if the grid is rendered using the right-to-left layout direction.
   *
   * @since 12.0.0
   * @memberof Core#
   * @function isRtl
   * @returns {boolean} True if RTL.
   */
  this.isRtl = function() {
    return rootElementDirection === 'rtl';
  };

  /**
   * Checks if the grid is rendered using the left-to-right layout direction.
   *
   * @since 12.0.0
   * @memberof Core#
   * @function isLtr
   * @returns {boolean} True if LTR.
   */
  this.isLtr = function() {
    return !instance.isRtl();
  };

  /**
   * Returns 1 for LTR; -1 for RTL. Useful for calculations.
   *
   * @since 12.0.0
   * @memberof Core#
   * @function getDirectionFactor
   * @returns {number} Returns 1 for LTR; -1 for RTL.
   */
  this.getDirectionFactor = function() {
    return instance.isLtr() ? 1 : -1;
  };

  /**
   * Styles handler instance.
   *
   * @private
   * @type {StylesHandler}
   */
  this.stylesHandler = new StylesHandler({
    hot: instance,

    rootElement: instance.rootElement,

    rootDocument: instance.rootDocument,
    onThemeChange: (themeName: string) => {
      if (isRootInstance(this)) {
        removeClass(this.rootWrapperElement, /ht-theme-.*/g);
        removeClass(this.rootPortalElement, /ht-theme-.*/g);

        if (themeName) {
          addClass(this.rootWrapperElement, themeName);
          addClass(this.rootPortalElement, themeName);

          if (!getComputedStyle(this.rootWrapperElement).getPropertyValue('--ht-line-height')) {
            warn(`The "${themeName}" theme is enabled, but its stylesheets are missing` +
              ' or not imported correctly. Import the correct CSS files in order to use that theme.');
          }
        }

        this.view?._wt?.selectionManager?.refreshAllBorderHandleStyles();
      }
    },
    // A grid Handsontable builds internally (an editor list, a menu, the Filters value list) is never a root
    // instance. It injects only when its builder asks for it explicitly: `Menu` does, with its host's value,
    // because a `uiContainer` can put the menu in another document, which the host's injection never reached.
    injectCoreCss: isRootInstance(this)
      ? userSettings?.injectCoreCss !== false
      : userSettings?.injectCoreCss === true,
  });

  /**
   * ThemeManager instance.
   *
   * @private
   * @type {ThemeManager|null}
   */
  this.themeManager = null;

  mergedUserSettings.language = getValidLanguageCode(mergedUserSettings.language as string);

  const settingsWithoutHooks = Object.fromEntries(
    Object.entries(mergedUserSettings).filter(([key, value]) => {
      // A `cell` that is not an array cannot be applied as cell meta, and `updateSettings` says so. Keep
      // it out of the global meta as well, or `getSettings().cell` would report a value the grid never
      // used. Dropping it here leaves the schema default (`[]`) in place. The same rule is applied to
      // every later call, in the settings loop inside `updateSettings`.
      if (key === 'cell' && !Array.isArray(value)) {
        return false;
      }

      return !(Hooks.getSingleton().isRegistered(key) || Hooks.getSingleton().isDeprecated(key));
    })
  );

  const metaManager = new MetaManager(instance, settingsWithoutHooks, [
    DynamicCellMetaMod,
    ExtendMetaPropertiesMod,
  ]);

  this.renderChangeTracker = new RenderChangeTracker();
  const tableMeta = metaManager.getTableMeta() as Record<string, unknown> & {
    fixedRowsTop: number;
    fixedRowsBottom: number;
    fixedColumnsStart: number;
    fixedColumnsEnd: number;
    maxRows: number;
    maxCols: number;
    minRows: number;
    minSpareRows: number;
    minCols: number;
    minSpareCols: number;
    minRowHeights: number;
    allowInsertRow: boolean;
    allowInsertColumn: boolean;
    columns: (Function & ((...args: unknown[]) => Record<string, unknown>)) | Record<string, unknown>[] | null;
    colHeaders: boolean | unknown[] | Function | null;
    rowHeaders: boolean | unknown[] | Function | null;
    data: unknown[];
    dataSchema: unknown;
    getValue: Function | string | null;
    language: string;
    colWidths: unknown;
    rowHeights: unknown;
    width: unknown;
    themeName: string | undefined;
    isEmptyRow: Function;
    isEmptyCol: Function;
  };

  const globalMeta = metaManager.getGlobalMeta();
  const pluginsRegistry = createUniqueMap();

  this.container = this.rootDocument.createElement('div');

  this.rootElement.insertBefore(this.container, this.rootElement.firstChild);

  this.guid = `ht_${randomString()}`; // this is the namespace for global events

  foreignHotInstances.set(this.guid, this);

  /**
   * Instance of index mapper which is responsible for managing the column indexes.
   *
   * @memberof Core#
   * @member columnIndexMapper
   * @type {IndexMapper}
   */
  this.columnIndexMapper = new IndexMapper();

  /**
   * Instance of index mapper which is responsible for managing the row indexes.
   *
   * @memberof Core#
   * @member rowIndexMapper
   * @type {IndexMapper}
   */
  this.rowIndexMapper = new IndexMapper();

  this.columnIndexMapper.addLocalHook('indexesSequenceChange', (source: string) => {
    instance.runHooks('afterColumnSequenceChange', source);
  });

  this.rowIndexMapper.addLocalHook('indexesSequenceChange', (source: string) => {
    instance.runHooks('afterRowSequenceChange', source);
  });

  eventManager.addEventListener(this.rootDocument.documentElement, 'compositionstart', (event) => {
    instance.runHooks('beforeCompositionStart', event);
  });

  dataSource = new DataSource(instance);

  const moduleRegisterer = staticRegister(this.guid);

  moduleRegisterer.register('cellRangeMapper', new CellRangeToRenderableMapper({
    rowIndexMapper: this.rowIndexMapper,

    columnIndexMapper: this.columnIndexMapper,
  }));

  if (!this.rootElement.id || this.rootElement.id.substring(0, 3) === 'ht_') {
    this.rootElement.id = this.guid; // if root element does not have an id, assign a random id
  }

  const visualToRenderableCoords = (coords: {row: number, col: number}): CellCoords => {
    const { row: visualRow, col: visualColumn } = coords;

    return instance._createCellCoords(
      // We just store indexes for rows and columns without headers.
      visualRow >= 0 ? instance.rowIndexMapper.getRenderableFromVisualIndex(visualRow) : visualRow,
      visualColumn >= 0 ? instance.columnIndexMapper.getRenderableFromVisualIndex(visualColumn) : visualColumn
    ) as CellCoords;
  };

  const renderableToVisualCoords = (coords: {row: number, col: number}): CellCoords => {
    const { row: renderableRow, col: renderableColumn } = coords;

    return instance._createCellCoords(
      // We just store indexes for rows and columns without headers.
      renderableRow >= 0 ? instance.rowIndexMapper.getVisualFromRenderableIndex(renderableRow) : renderableRow,
      renderableColumn >= 0 ? instance.columnIndexMapper.getVisualFromRenderableIndex(renderableColumn) : renderableColumn // eslint-disable-line max-len
    ) as CellCoords;
  };

  const findFirstNonHiddenRenderableRow = (visualRowFrom: number, visualRowTo: number): number | null => {
    const dir = visualRowTo > visualRowFrom ? 1 : -1;
    const minIndex = Math.min(visualRowFrom, visualRowTo);
    const maxIndex = Math.max(visualRowFrom, visualRowTo);

    const rowIndex = instance.rowIndexMapper.getNearestNotHiddenIndex(visualRowFrom, dir);

    if (rowIndex === null || dir === 1 && rowIndex > maxIndex || dir === -1 && rowIndex < minIndex) {
      return null;
    }

    return (rowIndex >= 0 ?
      instance.rowIndexMapper.getRenderableFromVisualIndex(rowIndex) : rowIndex) as number | null;
  };

  const findFirstNonHiddenRenderableColumn = (visualColumnFrom: number, visualColumnTo: number): number | null => {
    const dir = visualColumnTo > visualColumnFrom ? 1 : -1;
    const minIndex = Math.min(visualColumnFrom, visualColumnTo);
    const maxIndex = Math.max(visualColumnFrom, visualColumnTo);

    const columnIndex = instance.columnIndexMapper.getNearestNotHiddenIndex(visualColumnFrom, dir);

    if (columnIndex === null || dir === 1 && columnIndex > maxIndex || dir === -1 && columnIndex < minIndex) {
      return null;
    }

    return (columnIndex >= 0 ?
      instance.columnIndexMapper.getRenderableFromVisualIndex(columnIndex) : columnIndex) as number | null;
  };

  let selection = new Selection(tableMeta, ({
    rowIndexMapper: instance.rowIndexMapper,

    columnIndexMapper: instance.columnIndexMapper,
    countCols: () => instance.countCols() as number,
    countRows: () => instance.countRows() as number,
    // Falls back to the prop: the selection module's contract is non-nullable, and `Math.min()`
    // would silently coerce a `null` to column 0.
    propToCol: (prop: string | number) => (datamap.propToCol(prop) ?? prop) as number,
    isEditorOpened: () => {
      const editor = instance.getActiveEditor();

      return editor ? (editor.isOpened() as boolean) : false;
    },
    isPluginEnabled: (pluginName: string) => instance.getPlugin(pluginName)?.enabled === true,
    isPluginRegistered: (pluginName: string) => instance.getPlugin(pluginName) !== undefined,
    countRenderableColumns: () => instance.view.countRenderableColumns() as number,
    countRenderableRows: () => instance.view.countRenderableRows() as number,
    countRowHeaders: () => instance.countRowHeaders() as number,
    countColHeaders: () => instance.countColHeaders() as number,
    countRenderableRowsInRange: (rowStart: number, rowEnd: number) =>
      instance.view.countRenderableRowsInRange(rowStart, rowEnd) as number,
    countRenderableColumnsInRange: (columnStart: number, columnEnd: number) =>
      instance.view.countRenderableColumnsInRange(columnStart, columnEnd) as number,
    getShortcutManager: () => instance.getShortcutManager() as ShortcutManager,
    createCellCoords: (row: number, column: number) => instance._createCellCoords(row, column) as CellCoords,
    createCellRange: (
      highlight: {row: number, col: number}, from: {row: number, col: number}, to: {row: number, col: number}
    ) => instance._createCellRange(highlight, from, to) as CellRange,
    visualToRenderableCoords,
    renderableToVisualCoords,
    findFirstNonHiddenRenderableRow,
    findFirstNonHiddenRenderableColumn,
    isDisabledCellSelection: (visualRow: number, visualColumn: number) => {
      if (visualRow < 0 || visualColumn < 0) {
        return (instance.getSettings() as Record<string, unknown>).disableVisualSelection;
      }

      return (instance.getCellMeta(visualRow, visualColumn) as Record<string, unknown>).disableVisualSelection;
    }
  }) as unknown as SelectionTableProps);

  this.selection = selection;

  /**
   * The state object an index mapper sends with every `cacheUpdated`. All three flags are always
   * present - `IndexMapper#updateCache()` builds the object literal - so none of them is optional.
   * Declared once because four sites read it, and a partial payload at any of them would
   * destructure to `undefined` and silently skip a repair.
   */
  type IndexesChangesState = {
    indexesSequenceChanged: boolean;
    trimmedIndexesChanged: boolean;
    hiddenIndexesChanged: boolean;
  };
  type IndexAxis = 'row' | 'column';

  /**
   * Tells whether an update is a PURE TRIM, which is the only shape the physical selection snapshot
   * can be restored across. Trimming only removes records, so the survivors of a rectangular range
   * stay contiguous and a `CellRange` still describes them; a permutation can scatter them.
   *
   * @param {object} indexesChangesState The state object of the index mapper's cache update.
   * @param {boolean} indexesChangesState.indexesSequenceChanged Whether the indexes sequence changed.
   * @param {boolean} indexesChangesState.trimmedIndexesChanged Whether the trimmed indexes changed.
   * @returns {boolean}
   */
  const shouldRestoreSelection = (
    { indexesSequenceChanged, trimmedIndexesChanged }: IndexesChangesState
  ): boolean => trimmedIndexesChanged && !indexesSequenceChanged;

  /**
   * Snapshots the selection in PHYSICAL coordinates before an index mapper rebuilds its caches.
   *
   * It has to happen here: `IndexMapper#updateCache()` rebuilds every cache before it fires
   * `cacheUpdated`, so by then the pre-update visual space is gone and the records the selection
   * was laid on cannot be recovered. `Selection` takes the physical snapshot only while an editor is
   * open - a selection with no editor is repaired by `repairSelection()` below, on a different rule.
   * The grid-tracking coverage the DEV-152 grow reads is recorded on every trimming update, editor or
   * not, because that grow belongs to the no-editor repair.
   *
   * @param {object} indexesChangesState The state object of the index mapper's cache update.
   * @param {'row'|'column'} axis The mapper axis that is about to be updated.
   */
  const onBeforeIndexMapperCacheUpdate = (
    indexesChangesState: IndexesChangesState,
    axis: IndexAxis,
  ): void => {
    // Called for EVERY update, restorable or not, because the capture pushes onto a per-axis stack
    // that `afterCacheUpdate` pops. `updateCache()` can nest - a `hidingChangesObservable` consumer
    // that writes a trimming map runs a whole inner update inside this one's window - and only a
    // balanced push/pop keeps the inner update from discarding the entry this one will read.
    this.selection.capturePhysicalSelection(
      axis, shouldRestoreSelection(indexesChangesState), indexesChangesState.trimmedIndexesChanged);
  };

  /**
   * Reacts to an index-map cache update, and reports whether an editor was open when it landed.
   *
   * That answer is RETURNED rather than stored, because both axes share this function: a column
   * update nested inside the row hooks would overwrite a shared flag, and by then `EditorManager`
   * has discarded the stranded editor, so it would write `false` and the outer row repair would run
   * the full record test instead of the narrower one - dropping a selection the editor deliberately
   * kept. Returning it gives each axis its own value.
   *
   * @param {object} indexesChangesState The state object of the index mapper's cache update.
   * @param {boolean} indexesChangesState.hiddenIndexesChanged Whether the hidden indexes changed.
   * @param {boolean} indexesChangesState.trimmedIndexesChanged Whether the trimmed indexes changed.
   * @param {'row'|'column'} axis The mapper axis that was updated.
   * @returns {boolean}
   */
  const onIndexMapperCacheUpdate = (
    indexesChangesState: IndexesChangesState,
    axis: IndexAxis,
  ): boolean => {
    const { hiddenIndexesChanged, trimmedIndexesChanged } = indexesChangesState;

    this.forceFullRender = true;

    // Both axis size caches (`Viewport#rowHeightCache` / `#columnWidthCache`) are prefix sums keyed
    // by RENDER index, while the sizes behind them resolve per PHYSICAL index - `modifyRowHeight`
    // (AutoRowSize, ManualRowResize) and the per-column `width`. `PositionCache#isCurrent()` only
    // re-checks the item COUNT, so it cannot see an update that rearranges which physical index
    // each render index points at while the count stays the same. Two shapes do exactly that: a
    // pure permutation (sorting, a row or column move), and a trim/hide update that swaps which
    // indexes are excluded without changing how many. Both leave the cached offsets describing the
    // previous layout, so the viewport calculator picks the wrong band and the grid renders short,
    // leaving blank space past the last rendered row or column.
    //
    // The gate is "did the mapping actually change", NOT `indexesSequenceChanged` - gating on the
    // sequence alone was the first version of this fix and it left the same-count trim/hide swap
    // broken. All three flags have to invalidate; where the count also changed the cache would
    // rebuild on its own anyway, so those cost nothing.
    //
    // It is a gate rather than an unconditional call only because `updateCache(force = true)`
    // reaches here with every flag false and nothing rearranged - two call sites do that today,
    // `pagination.ts` when there is nothing to page and the DataProvider. Skipping those saves a
    // cache drop and a layout drop that cannot change anything. No measured slowdown justifies it:
    // an earlier version of this comment blamed a unit-test timeout on the unconditional call, and
    // that did not hold up - the full suite passes either way, and the timeout was machine load
    // from a concurrent Playwright run.
    //
    // This does not touch the per-render caching #13078 added - that is about renders, edits and
    // scroll steps, none of which come through here.
    const mappingChanged = indexesChangesState.indexesSequenceChanged ||
      trimmedIndexesChanged || hiddenIndexesChanged;

    if (mappingChanged) {
      if (axis === 'row') {
        this.view?.invalidateRowHeightCache();
      } else {
        this.view?.invalidateColumnWidthCache();
      }
    }

    // Sampled HERE, before the public cache-update hooks run, because `EditorManager` discards a
    // stranded editor inside those hooks - by the time the selection repair reads this, an editor
    // that was open when the trim landed is already gone.
    const hadOpenEditor = editorManager?.isEditorOpened() === true;

    // Restored BEFORE `commit()`, which is the only order that works: the restore puts every layer
    // back on its surviving records, and `commit()` then walks the highlight off whatever the same
    // update hid. Reversed, `commit()` would move the highlight before the snapshot lands and the
    // restore would overwrite its answer.
    // The snapshot is only CONSUMED here; the pop belongs to `afterCacheUpdate`, so this stays
    // correct when a nested update pushed and popped its own entry in between.
    if (shouldRestoreSelection(indexesChangesState)) {
      this.selection.restorePhysicalSelection(axis);
    }

    if (hiddenIndexesChanged) {
      this.selection.commit();

      // `commit()` can move the highlight onto the nearest visible cell, so the record it points at
      // has to be re-read - but NOT when the same update also trimmed something. The repair below
      // is about to compare the captured record against the post-trim state, and re-reading here
      // would rebase it onto whichever record now sits at the stale coordinate, which is the very
      // thing that comparison exists to detect.
      if (!trimmedIndexesChanged) {
        this.selection.recaptureHighlightRecord();
      }
    }

    return hadOpenEditor;
  };

  let lastRowIndexCount = this.rowIndexMapper.getNumberOfIndexes();
  let lastColumnIndexCount = this.columnIndexMapper.getNumberOfIndexes();

  /**
   * Drops a selection that a TRIMMING index map has left pointing at something other than the
   * record it was put on.
   *
   * A hidden row keeps its place in the visual space, so `selection.commit()` above is enough for
   * it. A trimmed row leaves that space, so the highlight's visual coordinate can outlive its
   * record - and a write through such a coordinate makes `applyChanges()` APPEND records to the
   * data set. `Selection#deselectIfHighlightStranded()` holds the rule and the reasoning.
   *
   * TWO changes invalidate the captured record instead of stranding the selection, and both are
   * answered by re-reading it from the visual coordinate, which came through them intact:
   *
   *   - a STRUCTURAL change (a row or column insert or remove) renumbers the physical space. It
   *     raises `trimmedIndexesChanged` exactly as a filter does, so the flag cannot tell them apart
   *     - but the SIZE of that space can, since only an insert or a remove changes it. This is the
   *     same discrimination `EditorManager` makes for an open editor.
   *   - a PERMUTATION (a sort, a row move) rewrites which physical index each visual index maps to
   *     while trimming nothing. Left unhandled it does not merely blur the record test, it INVERTS
   *     it: after a sort the captured index names a different record, so a healthy selection is
   *     dropped and a genuinely stranded one is kept.
   *
   * An editor changes what this may do, and WHICH editor state matters is the whole subtlety. Two
   * readings are taken, because `EditorManager` acts between them inside the public hooks:
   *
   *   - An editor STILL open afterwards was rebound onto its record, and it owns the selection -
   *     the pending commit goes through the editor's own coordinates, and `CopyPaste` refuses to
   *     paste while an editor is open. Nothing here may interfere; moving the selection to follow
   *     that editor is a separate change.
   *   - An editor that was open BEFORE and is gone now was discarded, because the trim took its
   *     record away. Nothing owns the selection any more, and the corruption is live again: the
   *     highlight outlives the editor and the next paste appends records. So the repair runs - but
   *     only against a coordinate that addresses NOTHING. `EditorManager` deliberately leaves a
   *     still-addressable coordinate alone so the next keystroke re-prepares against the record now
   *     under the cursor, and a write there lands on a real record rather than appending.
   *
   * @param {boolean} isStructuralChange Whether that axis's physical index count just changed.
   * @param {object} indexesChangesState The state object of the index mapper's cache update.
   * @param {boolean} indexesChangesState.trimmedIndexesChanged Whether the trimmed indexes changed.
   * @param {boolean} indexesChangesState.indexesSequenceChanged Whether the indexes sequence changed.
   * @param {boolean} hadOpenEditor Whether an editor was open when the update landed.
   * @param {'row'|'column'} axis The mapper axis that was updated.
   */
  const repairSelection = (
    isStructuralChange: boolean,
    { trimmedIndexesChanged, indexesSequenceChanged }: IndexesChangesState,
    hadOpenEditor: boolean,
    axis: IndexAxis,
  ) => {
    if (!this.selection.isSelected()) {
      return;
    }

    if (isStructuralChange) {
      this.selection.recaptureHighlightRecord();

      return;
    }

    // A permutation is repaired FIRST and does not return, because one cache update can carry both
    // it and a trim - `hot.batch()` around a sort and a filter collapses them into one. Recapturing
    // here leaves the trim below testing a record that is current, which is what the selection is
    // actually sitting on; skipping it would run that test against the pre-permutation index and
    // invert it, dropping a healthy selection and keeping a stranded one.
    if (indexesSequenceChanged) {
      this.selection.recaptureHighlightRecord();
    }

    if (!trimmedIndexesChanged) {
      return;
    }

    // EVERY path that leaves the selection in place re-reads the record under it, because a trim
    // this repair tolerates still moves the record the highlight addresses - trimming a row above
    // it is the documented gap. Leaving the old capture in place would make it drift: the next trim
    // would judge the selection against a record it no longer sits on, dropping a healthy selection
    // when that record goes and keeping a stranded one when it stays.
    if (editorManager?.isEditorOpened()) {
      this.selection.recaptureHighlightRecord();

      // The editor-open restore re-pins a grid-tracking layer itself, but it accepts a pure trim
      // only. An untrim batched with a sort skips it, and a whole column is still a whole column
      // after a sort, so the grow runs here for that shape (it commits without the selection hooks
      // while the editor is open).
      if (indexesSequenceChanged) {
        this.selection.fitGridTrackingExtents(axis);
      }

      return;
    }

    if (!this.selection.deselectIfHighlightStranded({ unresolvableOnly: hadOpenEditor })) {
      this.selection.recaptureHighlightRecord();
      // A restore that followed records (a NestedRows collapse or expand, DEV-509) committed the
      // moved ranges without the selection hooks, which must not run before the public hooks above.
      this.selection.notifyFollowedRecords(axis);
      // The test above repairs a SHRINK only - it fires on a corner left past the last index. An
      // untrim leaves every corner in range, so a full-column selection or a select-all is grown
      // back to the whole axis here instead (DEV-152).
      this.selection.fitGridTrackingExtents(axis);
    }
    // When the selection was dropped, a restore that followed records owes nothing: its debt entry
    // is popped by `discardPhysicalSelectionSnapshot()` on the mapper's `afterCacheUpdate`.
  };

  this.columnIndexMapper.addLocalHook(
    'beforeCacheUpdate',
    (indexesChangesState: IndexesChangesState) =>
      onBeforeIndexMapperCacheUpdate(indexesChangesState, 'column'),
  );
  this.rowIndexMapper.addLocalHook(
    'beforeCacheUpdate',
    (indexesChangesState: IndexesChangesState) =>
      onBeforeIndexMapperCacheUpdate(indexesChangesState, 'row'),
  );
  this.columnIndexMapper.addLocalHook(
    'afterCacheUpdate',
    () => this.selection.discardPhysicalSelectionSnapshot('column'),
  );
  this.rowIndexMapper.addLocalHook(
    'afterCacheUpdate',
    () => this.selection.discardPhysicalSelectionSnapshot('row'),
  );

  this.columnIndexMapper.addLocalHook('cacheUpdated', (indexesChangesState: IndexesChangesState) => {
    this.renderChangeTracker.markAllChanged();

    const hadOpenEditor = onIndexMapperCacheUpdate(indexesChangesState, 'column');
    // Read and RECORDED before the public hook, both for the same reason: what a consumer does must
    // not rewrite this update's answer, and must not be undone by it either. A consumer calling
    // `alter()` from the hook nests a cache update that advances the counter itself, so writing a
    // pre-hook snapshot back afterwards would rewind it - and the next update would then look
    // structural and skip the stranded-selection test. The count is already final when
    // `cacheUpdated` fires, so reading it early costs nothing.
    const indexCount = this.columnIndexMapper.getNumberOfIndexes();
    const isStructuralChange = indexCount !== lastColumnIndexCount;

    lastColumnIndexCount = indexCount;

    // Stamped BEFORE the public hook, so an `alter()` a consumer of it fires sees this change as
    // already landed and lets its own selection repair wait for ours. One fired from a `before*`
    // hook runs before this line and correctly does not wait (DEV-2755 review).

    if (isStructuralChange) {
      this.selection.markStructuralIndexChange();
    }

    // Deferred to HERE, not sent from the restore: `afterDeselect` closes the editor, and closing it
    // saves - so it must not run until `EditorManager` has discarded the editor whose record the
    // trim removed, which it does inside the hook above. In a `finally` because a consumer of that
    // public hook may throw, and a debt left unpaid would fire on the next unrelated cache update.
    try {
      this.runHooks('afterColumnSequenceCacheUpdate', indexesChangesState);
    } finally {
      this.selection.notifyDeferredDeselect('column');
    }

    repairSelection(isStructuralChange, indexesChangesState, hadOpenEditor, 'column');
  });

  this.rowIndexMapper.addLocalHook('cacheUpdated', (indexesChangesState: IndexesChangesState) => {
    this.renderChangeTracker.markAllChanged();

    const hadOpenEditor = onIndexMapperCacheUpdate(indexesChangesState, 'row');
    const indexCount = this.rowIndexMapper.getNumberOfIndexes();
    const isStructuralChange = indexCount !== lastRowIndexCount;

    lastRowIndexCount = indexCount;

    // Stamped BEFORE the public hook, so an `alter()` a consumer of it fires sees this change as
    // already landed and lets its own selection repair wait for ours. One fired from a `before*`
    // hook runs before this line and correctly does not wait (DEV-2755 review).

    if (isStructuralChange) {
      this.selection.markStructuralIndexChange();
    }

    try {
      this.runHooks('afterRowSequenceCacheUpdate', indexesChangesState);
    } finally {
      this.selection.notifyDeferredDeselect('row');
    }

    repairSelection(isStructuralChange, indexesChangesState, hadOpenEditor, 'row');
  });

  /**
   * Translates a selection's column index for the `*ByProp` hooks.
   *
   * A selection range uses negative columns as header sentinels – `-1` for a row selection, and
   * further negative values for the nested-header levels above it – so they are not out-of-range
   * indexes and must reach the hook unchanged. `colToProp()` cannot tell the two apart and now
   * answers `null` for both, which would silently replace the sentinel every consumer of these
   * hooks already handles.
   *
   * @param {number} column Visual column index, or a negative header sentinel.
   * @returns {string|number|null} The column property, or the sentinel unchanged.
   */
  function columnToPropForSelection(column: number): string | number | null {
    return column < 0 ? column : instance.colToProp(column);
  }

  this.selection.addLocalHook('afterSetRangeEnd', (
    cellCoords: {row: number, col: number}, isLastSelectionLayer: boolean, layerIndex: number
  ) => {
    const preventScrolling = createObjectPropListener(false);
    // The layer that was just ended, which is not always the last one: `Selection#refresh()` ends the
    // active layer last, so the hook reports the range and the level the focus is in (DEV-509).
    const { from, to } = this.selection.getSelectedRange().peekByIndex(layerIndex)!;
    const selectionLayerLevel = layerIndex;

    this.runHooks('afterSelection',
      from.row,
      from.col,
      to.row,
      to.col,
      preventScrolling,
      selectionLayerLevel
    );
    this.runHooks('afterSelectionByProp',
      from.row,
      columnToPropForSelection(from.col!),
      to.row,
      columnToPropForSelection(to.col!),
      preventScrolling,
      selectionLayerLevel
    );

    const selectionSource = selection.getSelectionSource();
    const ignoreScrollSources = ['loadData', 'updateData', 'deselect', 'shift'];

    if (
      isLastSelectionLayer &&
      !ignoreScrollSources.includes(selectionSource) &&
      (!preventScrolling.isTouched() || preventScrolling.isTouched() && !preventScrolling.value)
    ) {
      viewportScroller.scrollTo(cellCoords as CellCoords);
    }

    const isSelectedByRowHeader = selection.isSelectedByRowHeader();
    const isSelectedByColumnHeader = selection.isSelectedByColumnHeader();

    // @TODO: These CSS classes are no longer needed anymore. They are used only as a indicator of the selected
    // rows/columns in the MergedCells plugin (via border.js#L520 in the walkontable module). After fixing
    // the Border class this should be removed.
    if (isSelectedByRowHeader && isSelectedByColumnHeader) {
      addClass(this.rootElement, ['ht__selection--rows', 'ht__selection--columns']);

    } else if (isSelectedByRowHeader) {
      removeClass(this.rootElement, 'ht__selection--columns');
      addClass(this.rootElement, 'ht__selection--rows');

    } else if (isSelectedByColumnHeader) {
      removeClass(this.rootElement, 'ht__selection--rows');
      addClass(this.rootElement, 'ht__selection--columns');

    } else {
      removeClass(this.rootElement, ['ht__selection--rows', 'ht__selection--columns']);
    }

    if (!['shift', 'refresh', 'loadData', 'updateData', 'deselect'].includes(selectionSource)) {
      editorManager.closeEditor();

      // Closing the editor saves it, and a listener of the save can destroy the grid.
      if (!instance) {
        return;
      }
    }

    // A `shift` re-lay (`alter()`'s shifts, the trim clamp and the DEV-152 grow) replays every layer
    // through `setRangeEnd()`, so it renders once, on the last layer, instead of once per layer.
    const isIntermediateShiftLayer = selectionSource === 'shift' && !isLastSelectionLayer;

    if (!['refresh', 'loadData', 'updateData', 'deselect'].includes(selectionSource) && !isIntermediateShiftLayer) {
      instance.view.render();

      // An `afterRender` listener can destroy the grid.
      if (!instance) {
        return;
      }

      editorManager.prepareEditor();
    }
  });

  this.selection.addLocalHook('beforeSetFocus', (cellCoords: {row: number, col: number}) => {
    this.runHooks('beforeSelectionFocusSet', cellCoords.row, cellCoords.col);
  });

  this.selection.addLocalHook('afterSetFocus', (cellCoords: {row: number, col: number}) => {
    const preventScrolling = createObjectPropListener(false);

    this.runHooks('afterSelectionFocusSet', cellCoords.row, cellCoords.col, preventScrolling);

    if (!preventScrolling.isTouched() || preventScrolling.isTouched() && !preventScrolling.value) {
      viewportScroller.scrollTo(cellCoords as CellCoords);
    }

    editorManager.closeEditor();

    // Closing the editor saves it, and a listener of the save can destroy the grid.
    if (!instance) {
      return;
    }

    instance.view.render();

    // An `afterRender` listener can destroy the grid.
    if (!instance) {
      return;
    }

    editorManager.prepareEditor();
  });

  this.selection.addLocalHook('afterSelectionFinished',
    (cellRanges: Array<{from: {row: number, col: number}, to: {row: number, col: number}}>) => {
      // A listener of the save the selection made (it closed the editor) destroyed the grid.
      if (!instance) {
        return;
      }

      const selectionLayerLevel = cellRanges.length - 1;
      const { from, to } = cellRanges[selectionLayerLevel];

      this.runHooks('afterSelectionEnd',
        from.row, from.col, to.row, to.col, selectionLayerLevel);
      this.runHooks('afterSelectionEndByProp',
        from.row, columnToPropForSelection(from.col), to.row,
        columnToPropForSelection(to.col), selectionLayerLevel);

      if (['refresh', 'deselect'].includes(selection.getSelectionSource())) {
        instance.view.render();
        editorManager.prepareEditor();
      }
    });

  this.selection.addLocalHook('afterIsMultipleSelection', (isMultiple: Record<string, boolean>) => {
    const changedIsMultiple = this.runHooks('afterIsMultipleSelection', isMultiple.value);

    if (isMultiple.value) {
      isMultiple.value = changedIsMultiple as boolean;
    }
  });

  this.selection.addLocalHook('afterDeselect', () => {
    editorManager.closeEditor();

    // Closing the editor saves it, and a listener of the save can destroy the grid.
    if (!instance) {
      return;
    }

    instance.view.render();

    // An `afterRender` listener can destroy the grid.
    if (!instance) {
      return;
    }

    removeClass(this.rootElement, ['ht__selection--rows', 'ht__selection--columns']);

    this.runHooks('afterDeselect');
  });

  // The hovered layer is read when the borders are drawn, so a view render repaints the handles.
  // Not `instance.render()`: that forces a full draw, which a hover during a scroll must not pay.
  this.selection.addLocalHook('afterSetHandlesHoveredLayer', () => {
    instance.view.render();
  });

  this.selection
    .addLocalHook('beforeHighlightSet', () => instance.runHooks('beforeSelectionHighlightSet'))
    .addLocalHook('beforeSetRangeStart',
      (...args: unknown[]) => instance.runHooks('beforeSetRangeStart', ...args))
    .addLocalHook('beforeSetRangeStartOnly',
      (...args: unknown[]) => instance.runHooks('beforeSetRangeStartOnly', ...args))
    .addLocalHook('beforeSetRangeEnd',
      (...args: unknown[]) => instance.runHooks('beforeSetRangeEnd', ...args))
    .addLocalHook('beforeSelectColumns',
      (...args: unknown[]) => instance.runHooks('beforeSelectColumns', ...args))
    .addLocalHook('afterSelectColumns',
      (...args: unknown[]) => instance.runHooks('afterSelectColumns', ...args))
    .addLocalHook('beforeSelectRows',
      (...args: unknown[]) => instance.runHooks('beforeSelectRows', ...args))
    .addLocalHook('afterSelectRows',
      (...args: unknown[]) => instance.runHooks('afterSelectRows', ...args))
    .addLocalHook('beforeSelectAll',
      (...args: unknown[]) => instance.runHooks('beforeSelectAll', ...args))
    .addLocalHook('afterSelectAll',
      (...args: unknown[]) => instance.runHooks('afterSelectAll', ...args))
    .addLocalHook('beforeModifyTransformStart',
      (...args: unknown[]) => instance.runHooks('modifyTransformStart', ...args))
    .addLocalHook('afterModifyTransformStart',
      (...args: unknown[]) => instance.runHooks('afterModifyTransformStart', ...args))
    .addLocalHook('beforeModifyTransformFocus',
      (...args: unknown[]) => instance.runHooks('modifyTransformFocus', ...args))
    .addLocalHook('afterModifyTransformFocus',
      (...args: unknown[]) => instance.runHooks('afterModifyTransformFocus', ...args))
    .addLocalHook('beforeModifyTransformEnd',
      (...args: unknown[]) => instance.runHooks('modifyTransformEnd', ...args))
    .addLocalHook('afterModifyTransformEnd',
      (...args: unknown[]) => instance.runHooks('afterModifyTransformEnd', ...args))
    .addLocalHook('beforeRowWrap',
      (...args: unknown[]) => instance.runHooks('beforeRowWrap', ...args))
    .addLocalHook('beforeColumnWrap',
      (...args: unknown[]) => instance.runHooks('beforeColumnWrap', ...args))
    .addLocalHook('insertRowRequire',
      (totalRows: number) => instance.alter('insert_row_above', totalRows, 1, 'auto'))
    .addLocalHook('insertColRequire',
      (totalCols: number) => instance.alter('insert_col_start', totalCols, 1, 'auto'));

  /**
   * Removes the last rows or columns of the grid with the `auto` source, and keeps the editor and the selection
   * on what is left.
   *
   * It is not `alter()`: the rows and columns it removes were created without it (`adjustRowsAndCols()` calls
   * the data map directly), so `alter()`'s bookkeeping would be one-sided here - it lowers `fixedRowsBottom` and
   * splices `colHeaders`, neither of which the creation raised or extended.
   *
   * @param {string} axis The axis to remove from, `'row'` or `'column'`.
   * @param {number} index The visual index of the first removed row or column.
   * @param {number} amount The number of rows or columns to remove.
   */
  const removeTrailingItems = (axis: 'row' | 'column', index: number, amount: number) => {
    const activeRange = selection.isSelected() ? instance.getSelectedRangeActive() : undefined;
    const highlightIndex = axis === 'row' ? activeRange?.highlight.row : activeRange?.highlight.col;

    const wasRemoved = axis === 'row'
      ? datamap.removeRow(index, amount, 'auto')
      : datamap.removeCol(index, amount, 'auto');

    // Discarded only once the removal has happened, the way `alter()` does it: a `beforeRemoveRow`/
    // `beforeRemoveCol` listener can veto it, and throwing away what the user is typing into a row that then
    // stays would lose the text with no hook and no way back.
    if (wasRemoved && typeof highlightIndex === 'number' && highlightIndex >= index) {
      editorManager.closeEditor(true);
    }

    // `refresh()` clamps every layer to the new size and leaves the ones that did not reach the removed part as
    // they were. `shiftRows()`/`shiftColumns()`, which `alter()` uses, move a layer by the removed amount, which
    // is right for a removal in the middle and wrong at the end. It re-lays every layer and fires the selection
    // hooks, so it runs only when a layer reached the removed part.
    const reachesRemovedPart = wasRemoved && selection.isSelected() &&
      selection.getSelectedRange().ranges.some((range) => {
        const bottomEnd = range.getOuterBottomEndCorner();

        return ((axis === 'row' ? bottomEnd.row : bottomEnd.col) ?? -1) >= index;
      });

    // Marked `shift`, the source `alter()`'s removals re-lay the selection with: a settings update must not
    // scroll the viewport to the clamped selection. Ended in `finally`, because `refresh()` clears the source on
    // its normal path only, and a source stuck at `shift` would stop every later selection from scrolling.
    if (reachesRemovedPart) {
      selection.markSource('shift');

      try {
        selection.refresh();
      } finally {
        selection.markEndSource();
      }
    }
  };

  /**
   * Gives back the filler rows or columns at the end of one axis that its lowered minimum sizes no longer
   * require. Does nothing when neither of that axis's two options was lowered.
   *
   * @param {object} axisState The axis, its current state, and its minimum sizes before and after the update.
   * @param {string} axisState.axis The axis to shrink, `'row'` or `'column'`.
   * @param {Function} axisState.getCount Gives the number of rows or columns on the axis.
   * @param {Function} axisState.getNotTrimmedCount Gives the number of rows or columns left by the trimming maps.
   * @param {Function} axisState.isEmpty Answers whether the row or column at a visual index is empty.
   * @param {Function} axisState.isRemovable Answers whether the row or column at a visual index is a filler.
   * @param {number} axisState.previousMinimum The `minRows`/`minCols` value before the update.
   * @param {number} axisState.previousSpare The `minSpareRows`/`minSpareCols` value before the update.
   * @param {number} axisState.minimum The `minRows`/`minCols` value after the update.
   * @param {number} axisState.spare The `minSpareRows`/`minSpareCols` value after the update.
   */
  const shrinkAxis = ({ axis, getCount, getNotTrimmedCount, isEmpty, isRemovable, previousMinimum, previousSpare,
    minimum, spare }: {
      axis: 'row' | 'column';
      getCount: () => number;
      getNotTrimmedCount: () => number;
      isEmpty: (visualIndex: number) => boolean;
      isRemovable: (visualIndex: number) => boolean;
      previousMinimum: number;
      previousSpare: number;
      minimum: number;
      spare: number;
    }) => {
    const wasLowered = isSizeLowered(previousMinimum, minimum) || isSizeLowered(previousSpare, spare);

    // Read before the grid is, the way `adjustRowsAndCols()` reads its own options first: `updateSettings()`
    // also runs from a plugin's `enablePlugin()`, which happens before the first data load, and the counts
    // reach for a data map that does not exist yet.
    if (!wasLowered) {
      return;
    }

    const count = getCount();

    // `countRows()` is capped by `maxRows`, and so is the removal, which cannot address a row the cap hides.
    // Under a cap the two disagree, and acting on the capped count removes a row out of the MIDDLE of the data
    // set, so the axis is left alone until the cap is lifted.
    if (count < getNotTrimmedCount()) {
      return;
    }

    const surplus = countSurplusTrailingItems({
      count,
      trailingEmpty: countTrailingItems(count, count, isEmpty),
      minimum,
      spare,
    });
    const removable = countTrailingItems(count, surplus, isRemovable);

    if (removable > 0) {
      removeTrailingItems(axis, count - removable, removable);
    }
  };

  grid = {
    /**
     * Inserts or removes rows and columns.
     *
     * @private
     * @param {string} action Possible values: "insert_row_above", "insert_row_below", "insert_col_start", "insert_col_end",
     *                        "remove_row", "remove_col".
     * @param {number|Array} index Row or column visual index which from the alter action will be triggered.
     *                             Alter actions such as "remove_row" and "remove_col" support array indexes in the
     *                             format `[[index, amount], [index, amount]...]` this can be used to remove
     *                             non-consecutive columns or rows in one call.
     * @param {number} [amount=1] Amount of rows or columns to remove.
     * @param {string} [source] Optional. Source indicator passed to related hooks.
     * @param {boolean} [keepEmptyRows] Optional. Flag for skipping the post-alter empty row and column adjustment.
     */
    alter(action: string, index: number | number[][] | undefined, amount = 1, source: string, keepEmptyRows: boolean) {
      // The index space is renumbered before the selection is repaired, so an `alter()` a hook
      // fires from inside that window works on a selection that is stale for THIS call too. Its own
      // repair would then clamp the range back into the grid - doing this call's job - and the
      // shift below would land one row further than the records moved (DEV-2755). The scope lets
      // `Selection` hold the nested repair back and compose it with this one.
      //
      // The action itself is split out so this closes on every exit, the action's own early returns
      // and a throwing hook included. A scope left open stops the selection repairing at all.
      // It is also a lifecycle pass, so a ready step one of its hooks makes a plugin owe runs after it.
      runInLifecyclePass(() => runInShiftScope(() => grid.runAlter(action, index, amount, source, keepEmptyRows)));
    },

    /**
     * Performs one `alter()` action. Never call this directly - `alter()` owns the scope that keeps
     * a nested call's selection repair from being applied twice.
     *
     * @private
     * @param {string} action Possible values: "insert_row_above", "insert_row_below", "insert_col_start", "insert_col_end",
     *                        "remove_row", "remove_col".
     * @param {number|Array} index Row or column visual index which from the alter action will be triggered.
     * @param {number} [amount=1] Amount of rows or columns to remove.
     * @param {string} [source] Optional. Source indicator passed to related hooks.
     * @param {boolean} [keepEmptyRows] Optional. Flag for skipping the post-alter empty row and column adjustment.
     */
    runAlter(action: string, index: number | number[][] | undefined, amount = 1, source: string,
             keepEmptyRows: boolean) {
      // A structural change strands an open editor between its cache update and its selection
      // repair (`shiftRows()`/`shiftColumns()` below); until this call's own tail, a reconcile
      // must tolerate the stranded editor rather than discard the pending edit. Depth-counted,
      // so an `alter()` a hook fires from inside this one cannot lift this call's protection.
      editorManager.suspendStrandDiscards();

      // Everything down to the `finally` runs inside the scope, and the `finally` is what closes
      // it. A resume written at each exit by hand is not enough here: besides the `beforeAlter`
      // veto and the `maxRows` guard below, the switch's default `throwWithCause()` and any hook
      // that throws leave the same window open, and the self-heal timeout does not stand in for
      // them – it runs in the NEXT task, while the `Filters#filter()` that skips the discard and
      // appends records runs in THIS one (DEV-2831).
      try {
        const skipAlter = instance.runHooks('beforeAlter', action, index, amount, source, keepEmptyRows);

        if (skipAlter === false) {
          return;
        }

        /* eslint-disable no-case-declarations */
        switch (action) {
          case 'insert_row_below':
          case 'insert_row_above':

            const numberOfSourceRows = instance.countSourceRows();

            // The rows a cell value layer keeps only until their removal do not count against the cap.
            if (tableMeta.maxRows === numberOfSourceRows - instance._countRowsPendingRemoval()) {
              return;
            }

            // `above` is the default behavior for creating new rows

            const insertRowMode = action === 'insert_row_below' ? 'below' : 'above';

            // Calling the `insert_row_above` action adds a new row at the beginning of the data set.

            const defaultRowIndex = insertRowMode === 'below' ? numberOfSourceRows : 0;

            const rowIndex = typeof index === 'number' ? index : defaultRowIndex;

            const {
              delta: rowDelta,
              startPhysicalIndex: startRowPhysicalIndex,
            } = datamap.createRow(rowIndex, amount, { source, mode: insertRowMode });

            selection.shiftRows(instance.toVisualRow(startRowPhysicalIndex!), rowDelta as number);
            break;

          case 'insert_col_start':
          case 'insert_col_end':
            // "start" is a default behavior for creating new columns

            // Unlike `remove_col`, an insert does not touch `fixedColumnsEnd`. A column inserted inside the end band
            // or after it takes a band slot (the band is always the LAST `fixedColumnsEnd` columns), the same as a
            // row inserted with `fixedRowsBottom`, which `insert_row_*` does not move either. A caller that wants the
            // same columns to stay frozen raises `fixedColumnsEnd` in `afterCreateCol`. Only the spare and the minimum
            // columns are guarded (see `adjustRowsAndCols`).
            const insertColumnMode = action === 'insert_col_end' ? 'end' : 'start';

            // Calling the `insert_col_start` action adds a new column to the left of the data set.

            const defaultColIndex = insertColumnMode === 'end' ? instance.countSourceCols() : 0;

            const colIndex = typeof index === 'number' ? index : defaultColIndex;

            const {
              delta: colDelta,
              startPhysicalIndex: startColumnPhysicalIndex,
            } = datamap.createCol(colIndex, amount, { source, mode: insertColumnMode });

            if (colDelta) {
              // `getColHeader()` reads the array by the physical index, so the empty entries go in at the
              // physical index the created column takes. The array is changed in place, because the user holds
              // it and UndoRedo refills it in place.
              if (Array.isArray(tableMeta.colHeaders)) {
                const spliceArray = [startColumnPhysicalIndex!, 0];

                spliceArray.length += colDelta as number; // inserts empty (undefined) elements at the end of an array
                Array.prototype.splice.apply(tableMeta.colHeaders, spliceArray as [number, number]); // inserts empty (undefined) elements into the colHeader array
              }

              selection.shiftColumns(instance.toVisualColumn(startColumnPhysicalIndex!), colDelta as number);
            }
            break;

          case 'remove_row':

            // The physical rows the last `datamap.removeRow()` of this call took. Written by its
            // callback, so a nested `alter()` from a hook does not overwrite it.
            let lastRemovedPhysicalRows: number[] = [];

            const removeRow = (indexes: number[][]) => {
              let offset = 0;

              // Normalize the {index, amount} groups into bigger groups.
              arrayEach(indexes, ([groupIndex, groupAmount]) => {
                // Rows the group names above the first one or past the last one do not exist, so they
                // are dropped from it rather than translated into rows the caller never named (DEV-117).
                // The part that does exist is still removed - `normalizeIndexesGroup` above may have
                // merged a valid group into one that starts above the table. An empty index keeps its
                // own meaning, "take the rows from the end", so it is left to `datamap.removeRow`. The
                // rule lives in `clipRemovalRange()` because UndoRedo reads it too.
                if (Number.isInteger(groupIndex)) {
                  const clippedRange = clipRemovalRange(groupIndex - offset, groupAmount, instance.countRows());

                  if (clippedRange === null) {
                    return;
                  }

                  groupAmount = clippedRange.amount;
                }

                const calcIndex = isEmpty(groupIndex) ? instance.countRows() - 1 : Math.max(groupIndex - offset, 0);

                // If the 'index' is an integer decrease it by 'offset' otherwise pass it through to make the value
                // compatible with datamap.removeCol method.
                if (Number.isInteger(groupIndex)) {
                  groupIndex = Math.max(groupIndex - offset, 0);
                }

                const totalRowsBefore = instance.countRows();

                // TODO: for datamap.removeRow index should be passed as it is (with undefined and null values). If not, the logic
                // inside the datamap.removeRow breaks the removing functionality.
                const wasRemoved = datamap.removeRow(groupIndex, groupAmount, source, (physicalRows) => {
                  lastRemovedPhysicalRows = physicalRows;
                });

                if (!wasRemoved) {
                  return;
                }

                if (selection.isSelected()) {
                  const { row } = instance.getSelectedRangeActive()!.highlight;

                  if (row! >= groupIndex && row! <= groupIndex + groupAmount - 1) {
                    editorManager.closeEditor(true);
                  }
                }

                const totalRows = instance.countRows();
                const fixedRowsTop = tableMeta.fixedRowsTop;

                // `calcIndex` is -1 on a grid with no rows left: the removal took nothing, and a
                // frozen count of 0 must not drop to -1.
                if (calcIndex >= 0 && fixedRowsTop >= calcIndex + 1) {
                  tableMeta.fixedRowsTop -= Math.min(groupAmount, fixedRowsTop - calcIndex);
                }

                const fixedRowsBottom = tableMeta.fixedRowsBottom;

                if (fixedRowsBottom) {
                  // Count how many of the removed rows belonged to the bottom fixed rows. Those rows occupied
                  // the `[totalRowsBefore - fixedRowsBottom, totalRowsBefore - 1]` range, so the boundary has
                  // to be compared with the row count from *before* the removal. Rows removed above that
                  // range keep the setting untouched (DEV-2551).
                  const removedRowsCount = totalRowsBefore - totalRows;
                  // With no index passed, `datamap.removeRow` takes the rows from the end, so the removal
                  // starts that many rows before the last one. `calcIndex` points at the last row then, not
                  // at the first removed one.
                  const firstRemovedRowIndex = Number.isInteger(groupIndex)
                    ? calcIndex
                    : Math.max(totalRowsBefore - removedRowsCount, 0);
                  const firstFixedRowIndex = totalRowsBefore - fixedRowsBottom;
                  const lastRemovedRowIndex =
                    Math.min(firstRemovedRowIndex + removedRowsCount - 1, totalRowsBefore - 1);
                  const removedFixedRowsCount =
                    lastRemovedRowIndex - Math.max(firstRemovedRowIndex, firstFixedRowIndex) + 1;

                  if (removedFixedRowsCount > 0) {
                    tableMeta.fixedRowsBottom -= Math.min(removedFixedRowsCount, fixedRowsBottom);
                  }
                }

                if (totalRows === 0) {
                  selection.deselect();

                } else if (source === 'ContextMenu.removeRow') {
                  const selectionRange = selection.getSelectedRange()!;
                  const lastSelection = selectionRange.pop()!;

                  selectionRange
                    .clear()
                    .set(lastSelection.from)
                    .current()!
                    .setTo(lastSelection.to);

                  // Before the refresh, which clamps against the grid every nested removal left.
                  selection.flushHeldShifts();
                  selection.refresh();

                } else {
                  selection.shiftRows(groupIndex, -groupAmount);
                }

                offset += groupAmount;
              });
            };

            // Several groups are resolved to their physical rows before any of them is removed, and each
            // removal renumbers the rows still to go from the list it really took. Counting by the amounts
            // the groups name breaks as soon as a removal takes more rows than it was asked for, or shows
            // rows it did not take: NestedRows widens a parent to its whole subtree and expands the
            // collapsed parents while it removes, so the next group's index pointed at other rows, or past
            // the last one, and a row the caller never named was removed or a named one survived. On a grid
            // where a removal takes exactly what it names, this removes the same rows as counting does.
            const removeRowsByRecord = (groups: number[][]) => {
              const countRowsBefore = instance.countRows();
              let pendingGroups = groups.map(([groupIndex, groupAmount]) => {
                const clippedRange = clipRemovalRange(groupIndex, groupAmount, countRowsBefore);

                return clippedRange === null ?
                  [] : datamap.visualRowsToPhysical(clippedRange.start, clippedRange.amount);
              });

              // Removes the first run of visually consecutive rows left in the group, and answers whether
              // anything is left to try.
              const removeNextRun = (groupPosition: number): boolean => {
                const visualRows = pendingGroups[groupPosition]
                  .map(physicalRow => instance.toVisualRow(physicalRow))
                  .filter((visualRow): visualRow is number => visualRow !== null)
                  .sort((a, b) => a - b);

                // A row another plugin trimmed meanwhile has no visual index and cannot be removed.
                if (visualRows.length === 0) {
                  return false;
                }

                const [runIndex, runAmount] = getFirstConsecutiveRun(visualRows);
                const runPhysicalRows = new Set(datamap.visualRowsToPhysical(runIndex, runAmount));

                lastRemovedPhysicalRows = [];
                removeRow([[runIndex, runAmount]]);

                // The run is done whatever the removal took (a veto takes nothing), so the loop always moves on.
                pendingGroups[groupPosition] = pendingGroups[groupPosition].filter(row => !runPhysicalRows.has(row));

                const removedRows = lastRemovedPhysicalRows;

                pendingGroups = pendingGroups.map(rows => renumberAfterRemoval(rows, removedRows));

                return pendingGroups[groupPosition].length > 0;
              };

              for (let groupPosition = 0; groupPosition < pendingGroups.length; groupPosition++) {
                let hasRowsLeft = pendingGroups[groupPosition].length > 0;

                while (hasRowsLeft) {
                  hasRowsLeft = removeNextRun(groupPosition);
                }
              }
            };

            if (Array.isArray(index)) {
              const groups = normalizeIndexesGroup(index);

              if (groups.length > 1) {
                removeRowsByRecord(groups);
              } else {
                removeRow(groups);
              }
            } else {
              removeRow([[index as number, amount]]);
            }
            break;

          case 'remove_col':

            const removeCol = (indexes: number[][]) => {
              let offset = 0;

              // Normalize the {index, amount} groups into bigger groups.
              arrayEach(indexes, ([groupIndex, groupAmount]) => {
                // Columns the group names before the first one or past the last one do not exist, so
                // they are dropped from it rather than translated into columns the caller never named
                // (DEV-117). The part that does exist is still removed - `normalizeIndexesGroup` above
                // may have merged a valid group into one that starts before the table. An empty index
                // keeps its own meaning, "take the columns from the end". The rule lives in
                // `clipRemovalRange()` because UndoRedo reads it too.
                if (Number.isInteger(groupIndex)) {
                  const clippedRange = clipRemovalRange(groupIndex - offset, groupAmount, instance.countCols());

                  if (clippedRange === null) {
                    return;
                  }

                  groupAmount = clippedRange.amount;
                }

                const calcIndex = isEmpty(groupIndex) ? instance.countCols() - 1 : Math.max(groupIndex - offset, 0);

                // If the 'index' is an integer decrease it by 'offset' otherwise pass it through to make the value
                // compatible with datamap.removeCol method.
                if (Number.isInteger(groupIndex)) {
                  groupIndex = Math.max(groupIndex - offset, 0);
                }

                const totalColumnsBefore = instance.countCols();

                // The physical indexes of the columns the removal takes, read before it renumbers them.
                const removedPhysicalColumns: number[] = [];

                if (Array.isArray(tableMeta.colHeaders)) {
                  const firstRemovedVisualColumn = isEmpty(groupIndex) ?
                    Math.max(totalColumnsBefore - groupAmount, 0) : calcIndex;

                  rangeEach(firstRemovedVisualColumn, firstRemovedVisualColumn + groupAmount - 1, (visualColumn) => {
                    const removedPhysicalColumn = instance.toPhysicalColumn(visualColumn);

                    if (removedPhysicalColumn !== null) {
                      removedPhysicalColumns.push(removedPhysicalColumn);
                    }
                  });
                }

                // TODO: for datamap.removeCol index should be passed as it is (with undefined and null values). If not, the logic
                // inside the datamap.removeCol breaks the removing functionality.
                const wasRemoved = datamap.removeCol(groupIndex, groupAmount, source);

                if (!wasRemoved) {
                  return;
                }

                if (selection.isSelected()) {
                  const { col } = instance.getSelectedRangeActive()!.highlight;

                  if (col! >= groupIndex && col! <= groupIndex + groupAmount - 1) {
                    editorManager.closeEditor(true);
                  }
                }

                const totalColumns = instance.countCols();

                if (totalColumns === 0) {
                  selection.deselect();

                } else if (source === 'ContextMenu.removeColumn') {
                  const selectionRange = selection.getSelectedRange()!;
                  const lastSelection = selectionRange.pop()!;

                  selectionRange
                    .clear()
                    .set(lastSelection.from)
                    .current()!
                    .setTo(lastSelection.to);

                  // The column half of the flush in the `remove_row` branch above.
                  selection.flushHeldShifts();
                  selection.refresh();

                } else {
                  selection.shiftColumns(groupIndex, -groupAmount);
                }

                const fixedColumnsStart = tableMeta.fixedColumnsStart;

                // `calcIndex` is -1 on a grid with no columns left: the removal took nothing, and a
                // frozen count of 0 must not drop to -1.
                if (calcIndex >= 0 && fixedColumnsStart >= calcIndex + 1) {
                  (tableMeta as unknown as { _fixedColumnsStart: number })._fixedColumnsStart -=
                    Math.min(groupAmount, fixedColumnsStart - calcIndex);
                }

                const fixedColumnsEnd = tableMeta.fixedColumnsEnd;

                if (fixedColumnsEnd) {
                  // Count how many of the removed columns belonged to the end fixed columns. Those columns
                  // occupied the `[totalColumnsBefore - fixedColumnsEnd, totalColumnsBefore - 1]` range, so the
                  // boundary has to be compared with the column count from *before* the removal. Columns
                  // removed before that range keep the setting untouched.
                  const removedColumnsCount = totalColumnsBefore - totalColumns;
                  // With no index passed, `datamap.removeCol` takes the columns from the end, so the removal
                  // starts that many columns before the last one. `calcIndex` points at the last column then,
                  // not at the first removed one.
                  const firstRemovedColumnIndex = Number.isInteger(groupIndex)
                    ? calcIndex
                    : Math.max(totalColumnsBefore - removedColumnsCount, 0);
                  const firstFixedColumnIndex = totalColumnsBefore - fixedColumnsEnd;
                  const lastRemovedColumnIndex =
                    Math.min(firstRemovedColumnIndex + removedColumnsCount - 1, totalColumnsBefore - 1);
                  const removedFixedColumnsCount =
                    lastRemovedColumnIndex - Math.max(firstRemovedColumnIndex, firstFixedColumnIndex) + 1;

                  if (removedFixedColumnsCount > 0) {
                    tableMeta.fixedColumnsEnd -= Math.min(removedFixedColumnsCount, fixedColumnsEnd);
                  }
                }

                if (Array.isArray(tableMeta.colHeaders)) {
                  const colHeaders = tableMeta.colHeaders;

                  // The removed columns are not always next to each other physically, so each entry goes on its
                  // own, from the last one, which keeps the lower indexes valid.
                  [...removedPhysicalColumns].sort((a, b) => b - a).forEach((removedPhysicalColumn) => {
                    colHeaders.splice(removedPhysicalColumn, 1);
                  });
                }

                offset += groupAmount;
              });
            };

            if (Array.isArray(index)) {
              removeCol(normalizeIndexesGroup(index));
            } else {
              removeCol([[index as number, amount]]);
            }
            break;
          default:
            throwWithCause(`There is no such action "${action}"`);
        }

        if (!keepEmptyRows) {
          grid.adjustRowsAndCols(); // makes sure that we did not add rows that will be removed in next refresh
        }
      } finally {
        // The alter's synchronous work is done: `selection.shiftRows()` (or `shiftColumns()`, for
        // the column actions - `#recaptureEditedRecord()` opens the scope on either axis) has had
        // its chance to re-prepare an editor the change stranded. Closing the scope here rather
        // than on a deferred timeout is what lets a trimming change that follows in the SAME task -
        // `alter('remove_row', ...)` and then `Filters#filter()` - discard the stranded edit
        // instead of committing through it and appending records (DEV-2739).
        editorManager.resumeStrandDiscards();

        // The index mapper update already asked for a full render and dropped the size caches, but a
        // `hot.render()` a hook made from inside this call consumed that request and rebuilt the caches from
        // state this call had not finished writing, such as the `colHeaders` array and the fixed counts. The
        // closing render must repaint the headers and re-measure the widths. It sits in the `finally`, so a
        // hook that throws after the state was written does not leave the next fast draw with that paint.
        instance.forceFullRender = true;
        instance.view.invalidateColumnWidthCache();
      }

      // The ready steps a hook of this call made the plugins owe, run before its render. The call holds one pass.
      runOwedReadySteps(1);
      instance.view.render();
    },

    /**
     * Makes sure there are empty rows at the bottom of the table.
     *
     * @private
     */
    adjustRowsAndCols() {
      // The rows and columns appended here are not an `alter()`'s own change - see `runInShiftScope()`.
      runInShiftScope(() => {
        const minRows = tableMeta.minRows;

        const minSpareRows = tableMeta.minSpareRows;

        const minCols = tableMeta.minCols;

        const minSpareCols = tableMeta.minSpareCols;

        if (minRows) {
          // should I add empty rows to data source to meet minRows?

          const nrOfRows = instance.countRows();

          if (nrOfRows < minRows) {
            // The synchronization with cell meta is not desired here. For `minRows` option,
            // we don't want to touch/shift cell meta objects.
            datamap.createRow(nrOfRows, minRows - nrOfRows, { source: 'auto', fillsMinimumSize: true });
          }
        }
        if (minSpareRows) {
          const emptyRows = instance.countEmptyRows(true);

          // should I add empty rows to meet minSpareRows?
          if (emptyRows < minSpareRows) {
            const emptyRowsMissing = minSpareRows - emptyRows;
            const rowsToCreate = Math.min(emptyRowsMissing, tableMeta.maxRows - instance.countSourceRows());

            // The synchronization with cell meta is not desired here. For `minSpareRows` option,
            // we don't want to touch/shift cell meta objects.
            datamap.createRow(instance.countRows(), rowsToCreate, { source: 'auto', fillsMinimumSize: true });
          }
        }
        {
          let emptyCols = 0;
          // Appending a column after the last end column would move the frozen band onto the new column
          // and silently unfreeze the column that held the data, so no spare column is created while
          // `fixedColumnsEnd` is set. The same holds for the `minCols` filler columns below. Creating them before
          // the band instead is not safe: the filler bookkeeping (`DataMap#isTrailingFillerColumn`) tracks a
          // trailing run only, and an `auto` insert skips the cell meta shift, so the meta of the end columns
          // would stay behind. The keyboard navigation guard (`transformation/_base.ts`) follows the same rule.
          // Floored like the band the renderer draws: a fraction below 1 or a negative number freezes no column.
          const hasEndColumns = Math.floor(Number(tableMeta.fixedColumnsEnd)) > 0;
          const canCreateSpareCols = minSpareCols > 0 && !tableMeta.columns && instance.dataType === 'array' &&
            !hasEndColumns;

          // Count trailing empty columns, but only when the `minSpareCols` branch below can consume
          // the result, and never beyond `minSpareCols` itself. Verifying that a column is empty
          // scans every row of that column, and this method runs after every change batch - an
          // uncapped count (the previous `countEmptyCols(true)` call) paid O(empty columns * rows)
          // per edit and also ran when only `minCols` was set, where the result was never used.
          if (canCreateSpareCols) {
            for (let visualIndex = instance.countCols() - 1; visualIndex >= 0; visualIndex--) {
              if (!instance.isEmptyCol(visualIndex)) {
                break;
              }

              emptyCols += 1;

              if (emptyCols >= minSpareCols) {
                break;
              }
            }
          }

          let nrOfColumns = instance.countCols();

          // should I add empty cols to meet minCols?
          if (minCols && !tableMeta.columns && !hasEndColumns && nrOfColumns < minCols) {
            // The synchronization with cell meta is not desired here. For `minCols` option,
            // we don't want to touch/shift cell meta objects.
            const colsToCreate = minCols - nrOfColumns;

            emptyCols += colsToCreate;

            datamap.createCol(nrOfColumns, colsToCreate, { source: 'auto', fillsMinimumSize: true });
          }
          // should I add empty cols to meet minSpareCols?
          if (canCreateSpareCols && emptyCols < minSpareCols) {
            nrOfColumns = instance.countCols();
            const emptyColsMissing = minSpareCols - emptyCols;
            const colsToCreate = Math.min(emptyColsMissing, tableMeta.maxCols - nrOfColumns);

            // The synchronization with cell meta is not desired here. For `minSpareCols` option,
            // we don't want to touch/shift cell meta objects.
            datamap.createCol(nrOfColumns, colsToCreate, { source: 'auto', fillsMinimumSize: true });
          }
        }
      }, false);
    },

    /**
     * Removes the empty rows and columns at the end of the grid that a lowered `minRows`, `minSpareRows`,
     * `minCols` or `minSpareCols` no longer requires. `adjustRowsAndCols()` only ever adds them, so without this
     * a lowered value changes nothing.
     *
     * It gives back only the rows and columns those options appended themselves
     * (`DataMap#isTrailingFillerRow`, `DataMap#isTrailingFillerColumn`), and only down to what the new values
     * require. An empty row or column that came with the data set, that the user inserted, or that a write past
     * the last one created, stays - so the grid ends up the way it would have been built with the lower value.
     * A row or column that holds data is never removed: the surplus can never exceed the number of empty items
     * at the end, because the requirement is never below the filled part.
     *
     * The removal is an ordinary one, so the cell meta follows it. It has to: the rows it takes are the last
     * ones ON SCREEN, and a sort or a row move can leave a surviving row physically after them, whose meta
     * would otherwise be left behind at an index the removal has renumbered.
     *
     * @private
     * @param {object} previous The four options as they were before the settings update.
     */
    removeSurplusRowsAndCols(previous: MinimumSizes) {
      shrinkAxis({
        axis: 'row',
        getCount: () => instance.countRows(),
        getNotTrimmedCount: () => instance.rowIndexMapper.getNotTrimmedIndexesLength(),
        isEmpty: visualRow => instance.isEmptyRow(visualRow),
        isRemovable: visualRow => datamap.isTrailingFillerRow(instance.toPhysicalRow(visualRow)),
        previousMinimum: previous.minRows,
        previousSpare: previous.minSpareRows,
        minimum: tableMeta.minRows,
        spare: tableMeta.minSpareRows,
      });

      // The same guards `adjustRowsAndCols()` creates columns under, and `DataMap#removeCol` throws outside them.
      if (tableMeta.columns || instance.dataType !== 'array') {
        return;
      }

      shrinkAxis({
        axis: 'column',
        getCount: () => instance.countCols(),
        getNotTrimmedCount: () => instance.columnIndexMapper.getNotTrimmedIndexesLength(),
        isEmpty: visualColumn => instance.isEmptyCol(visualColumn),
        isRemovable: visualColumn => datamap.isTrailingFillerColumn(instance.toPhysicalColumn(visualColumn)),
        previousMinimum: previous.minCols,
        previousSpare: previous.minSpareCols,
        minimum: tableMeta.minCols,
        spare: tableMeta.minSpareCols,
      });
    },

    /**
     * Populate the data from the provided 2d array from the given cell coordinates.
     *
     * @private
     * @param {object} start Start selection position. Visual indexes.
     * @param {Array} input 2d data array.
     * @param {object} [end] End selection position (only for drag-down mode). Visual indexes.
     * @param {string} [source="populateFromArray"] Source information string.
     * @param {string} [method="overwrite"] Populate method. Possible options: `shift_down`, `shift_right`, `overwrite`.
     * @returns {object|undefined} Ending td in pasted area (only if any cell was changed).
     */
    populateFromArray(
      start: CellCoords, input: Array<Array<unknown>>, end?: CellCoords, source?: string, method?: string
    ): object | false | undefined {
      let r;
      let rlen;
      let c;
      let clen;
      const setData = [];
      const current: Record<string, number> = {};
      const newDataByColumns: unknown[][] = [];
      const startRow = start.row;
      const startColumn = start.col;

      rlen = input.length;

      if (rlen === 0) {
        return false;
      }

      let columnsPopulationEnd = 0;
      let rowsPopulationEnd = 0;

      if (isObject(end)) {
        columnsPopulationEnd = end!.col! - startColumn! + 1;
        rowsPopulationEnd = end!.row! - startRow! + 1;
      }

      // insert data with specified pasteMode method
      switch (method) {
        case 'shift_down':
          // translate data from a list of rows to a list of columns
          const populatedDataByColumns: unknown[][] = pivot(input);
          const numberOfDataColumns = populatedDataByColumns.length;

          // Every input row is empty, so there is nothing to populate. Bailing out here also keeps
          // the `c % numberOfDataColumns` lookup below from dividing by zero and reading `NaN`.
          if (numberOfDataColumns === 0) {
            return false;
          }

          // method's argument can extend the range of data population (data would be repeated)

          const numberOfColumnsToPopulate = Math.max(numberOfDataColumns, columnsPopulationEnd);
          const pushedDownDataByRows = instance.getData().slice(startRow!);

          // translate data from a list of rows to a list of columns
          const pushedDownDataByColumns: unknown[][] = pivot(pushedDownDataByRows)
            .slice(startColumn!, startColumn! + numberOfColumnsToPopulate);

          for (c = 0; c < numberOfColumnsToPopulate; c += 1) {
            if (c < numberOfDataColumns) {
              for (r = 0, rlen = populatedDataByColumns[c].length; r < rowsPopulationEnd - rlen; r += 1) {
                // repeating data for rows
                populatedDataByColumns[c].push(populatedDataByColumns[c][r % rlen]);
              }

              if (c < pushedDownDataByColumns.length) {
                newDataByColumns.push(populatedDataByColumns[c].concat(pushedDownDataByColumns[c]));

              } else {
                // if before data population, there was no data in the column
                // we fill the required rows' newly-created cells with `null` values
                newDataByColumns.push(populatedDataByColumns[c].concat(
                  new Array(pushedDownDataByRows.length).fill(null)));
              }

            } else {
              // Repeating data for columns.
              newDataByColumns.push(populatedDataByColumns[c % numberOfDataColumns].concat(pushedDownDataByColumns[c]));
            }
          }

          instance.populateFromArray(startRow!, startColumn!, pivot(newDataByColumns));

          break;

        case 'shift_right':
          const numberOfDataRows = input.length;
          // method's argument can extend the range of data population (data would be repeated)

          const numberOfRowsToPopulate = Math.max(numberOfDataRows, rowsPopulationEnd);
          const pushedRightDataByRows = instance.getData().slice(startRow!)
            .map((rowData: Array<unknown>) => rowData.slice(startColumn!));

          for (r = 0; r < numberOfRowsToPopulate; r += 1) {
            if (r < numberOfDataRows) {
              for (c = 0, clen = input[r].length; c < columnsPopulationEnd - clen; c += 1) {
                // repeating data for rows
                input[r].push(input[r][c % clen]);
              }

              if (r < pushedRightDataByRows.length) {
                for (let i = 0; i < pushedRightDataByRows[r].length; i += 1) {
                  input[r].push(pushedRightDataByRows[r][i]);
                }

              } else {
                // if before data population, there was no data in the row
                // we fill the required columns' newly-created cells with `null` values
                input[r].push(...new Array(pushedRightDataByRows[0].length).fill(null));
              }

            } else {
              // Repeating data for columns.
              input.push(input[r % rlen].slice(0, numberOfRowsToPopulate).concat(pushedRightDataByRows[r]));
            }
          }

          instance.populateFromArray(startRow!, startColumn!, input);

          break;

        case 'overwrite':
        default:
          // overwrite and other not specified options
          current.row = start.row!;
          current.col = start.col!;

          let skippedRow = 0;
          let skippedColumn = 0;
          let pushData = true;
          let cellMeta;
          const isAutofillSource = source === 'Autofill.fill' || source === 'autofill.fill';

          const getInputValue = function getInputValue(row: number, col: number | null = null) {
            const rowValue = input[row % input.length];

            if (col !== null) {
              return rowValue[col % rowValue.length];
            }

            return rowValue;
          };
          const rowInputLength = input.length;
          const rowSelectionLength = end ? end.row! - start.row! + 1 : 0;

          if (end) {
            rlen = rowSelectionLength;
          } else {
            rlen = Math.max(rowInputLength, rowSelectionLength);
          }
          for (r = 0; r < rlen; r++) {
            if ((end && current.row > end.row! && rowSelectionLength > rowInputLength) ||
                (!tableMeta.allowInsertRow && current.row > instance.countRows() - 1) ||
                (current.row >= tableMeta.maxRows)) {
              break;
            }
            const visualRow = r - skippedRow;
            const sourceRow = isAutofillSource ? r : visualRow;
            const colInputLength = (getInputValue(sourceRow) as unknown[]).length;
            const colSelectionLength = end ? end.col! - start.col! + 1 : 0;

            if (end) {
              clen = colSelectionLength;
            } else {
              clen = Math.max(colInputLength, colSelectionLength);
            }
            current.col = start.col!;

            // The transient read keeps a bulk paste/fill from permanently materializing one meta
            // object per target cell - this loop only reads (`skipRowOnPaste`, `skipColumnOnPaste`,
            // `readOnly`, `valueSetter`, `parsePastedValue`); the write itself goes through the
            // data layer.
            cellMeta = getCellMetaOfChange(current.row, current.col);

            if ((source === 'CopyPaste.paste' || source === 'Autofill.fill' || source === 'autofill.fill') &&
                cellMeta.skipRowOnPaste) {
              skippedRow += 1;
              current.row += 1;

              if (source === 'CopyPaste.paste') {
                rlen += 1;
              }

              continue;
            }
            skippedColumn = 0;

            for (c = 0; c < clen; c++) {
              if ((end && current.col > end.col! && colSelectionLength > colInputLength) ||
                  (!tableMeta.allowInsertColumn && current.col > instance.countCols() - 1) ||
                  (current.col >= tableMeta.maxCols)) {
                break;
              }

              cellMeta = getCellMetaOfChange(current.row, current.col);

              if ((source === 'CopyPaste.paste' || source === 'Autofill.fill' || source === 'autofill.fill') &&
                  cellMeta.skipColumnOnPaste) {
                skippedColumn += 1;
                current.col += 1;

                if (source === 'CopyPaste.paste') {
                  clen += 1;
                }

                continue;
              }

              if (cellMeta.readOnly && source !== 'UndoRedo.undo') {
                current.col += 1;

                continue;
              }

              const visualColumn = c - skippedColumn;

              const sourceColumn = isAutofillSource ? c : visualColumn;
              const hasValueSetter = !!cellMeta.valueSetter;

              let value = getInputValue(sourceRow, sourceColumn);

              let orgValue = instance.getSourceDataAtCell(current.row, current.col) ?? null;

              if (value !== null && typeof value === 'object') {
                // when 'value' is array and 'orgValue' is null, set 'orgValue' to
                // an empty array so that the null value can be compared to 'value'
                // as an empty value for the array context
                if (Array.isArray(value) && orgValue === null) {
                  orgValue = [];
                }

                if (!hasValueSetter && (typeof orgValue !== 'object' || orgValue === null)) {
                  pushData = false;

                  // Enabling `parsePastedValue` relaxes schema validation, so object-based values can be pasted
                  // into non-object-based cells
                  if (cellMeta.parsePastedValue && source === 'CopyPaste.paste') {
                    pushData = true;
                  }

                  // Editor saves always accept the new value regardless of the original cell type (#3234)
                  if (source === 'edit') {
                    pushData = true;
                    value = deepClone(value);
                  }

                } else if (orgValue !== null) {
                  const orgValueSchema = duckSchema(
                    Array.isArray(orgValue) ? orgValue : ((orgValue as Record<string, unknown>)[0] || orgValue));
                  const valueSchema = duckSchema(
                    Array.isArray(value) ? value : (((value as Record<string, unknown>)[0] || value) as object));

                  // Allow overwriting values with the same object-based schema or any array-based schema.
                  if (
                    hasValueSetter || // If the cell has a value setter, we don't know the value schema (it's dynamic)
                    source === 'edit' || // Editor saves always accept the new value regardless of schema (#3234)
                    (
                      isObjectEqual(orgValueSchema as object, valueSchema as object) ||
                      (Array.isArray(orgValueSchema) && Array.isArray(valueSchema))
                    )
                  ) {
                    value = deepClone(value);

                  } else {
                    pushData = false;
                  }
                }

              } else if (!hasValueSetter && orgValue !== null && typeof orgValue === 'object') {
                pushData = false;
              }

              if (pushData) {
                setData.push([current.row, current.col, value]);
              }

              pushData = true;
              current.col += 1;
            }

            current.row += 1;
          }
          instance.setDataAtCell(setData, null, null, source || 'populateFromArray');
          break;
      }
    },
  };

  /**
   * Internal function to set `language` key of settings.
   *
   * @private
   * @param {string} languageCode Language code for specific language i.e. 'en-US', 'pt-BR', 'de-DE'.
   * @fires Hooks#afterLanguageChange
   */
  function setLanguage(languageCode: string) {
    const normalizedLanguageCode = normalizeLanguageCode(languageCode);

    if (hasLanguageDictionary(normalizedLanguageCode)) {
      warnAboutDeprecatedLanguageCode(normalizedLanguageCode);

      instance.runHooks('beforeLanguageChange', normalizedLanguageCode);

      globalMeta.language = normalizedLanguageCode;

      instance.runHooks('afterLanguageChange', normalizedLanguageCode);

    } else {
      warnUserAboutLanguageRegistration(languageCode);
    }
  }

  /**
   * Internal function to set `className` or `tableClassName`, depending on the key from the settings object.
   *
   * @private
   * @param {string} className `className` or `tableClassName` from the key in the settings object.
   * @param {string|string[]} classSettings String or array of strings. Contains class name(s) from settings object.
   */
  function setClassName(className: string, classSettings: string | string[] | undefined) {
    const element = className === 'className' ? instance.rootElement : instance.table;

    if (firstRun) {
      if (classSettings !== undefined) {
        addClass(element, classSettings);
      }

    } else {
      let globalMetaSettingsArray: string[] = [];
      let settingsArray: string[] = [];

      if (globalMeta[className]) {
        const globalMetaValue = globalMeta[className];

        globalMetaSettingsArray = Array.isArray(globalMetaValue) ?
          globalMetaValue as string[] : stringToArray(String(globalMetaValue));
      }

      if (classSettings) {
        settingsArray = Array.isArray(classSettings) ? classSettings : stringToArray(classSettings);
      }

      const classNameToRemove = getDifferenceOfArrays(globalMetaSettingsArray, settingsArray);
      const classNameToAdd = getDifferenceOfArrays(settingsArray, globalMetaSettingsArray);

      if (classNameToRemove.length) {
        removeClass(element, classNameToRemove);
      }

      if (classNameToAdd.length) {
        addClass(element, classNameToAdd);
      }
    }

    globalMeta[className] = classSettings;
  }

  /**
   * Registers a hook callback declared in a settings object as a local hook of this instance.
   *
   * The callback is also written to the table meta, so that `getSettings()` returns it back.
   *
   * `null` removes every callback settings objects registered for the hook (the callback the latest one
   * passed, and the callbacks of every array passed before it, which run beside it) and writes `null` to the
   * table meta. Without it a settings hook could only be replaced, never
   * removed, so a sheets bar sheet's own hook kept running on every other sheet. `undefined` still means
   * "not passed" and changes nothing. The bucket marks the entries the settings registered, and the removal
   * takes only those: a listener added with `addHook()` stays, even when it is the same function.
   *
   * @private
   * @param {string} key A hook name.
   * @param {Function|Function[]|null} hook A callback, or an array of callbacks, to register, or `null`.
   */
  function registerSettingsHook(key: string, hook: HookCallback | HookCallback[] | null | undefined) {
    if (isFunction(hook) || Array.isArray(hook)) {
      Hooks.getSingleton()._addFromSettings(key, hook, instance);

    } else if (hook === null) {
      Hooks.getSingleton()._removeFromSettings(key, instance);

    } else {
      return;
    }

    tableMeta[key] = hook;
  }

  this.init = function() {
    // Loading the grid is not a user action: nothing it does may open an operation or be journaled.
    operationScope.suppress(() => applyInit());
  };

  /**
   * Runs a callback as one lifecycle pass (see `lifecyclePassDepth`), then the ready steps the plugins
   * owe, when it closed the outermost pass. A pass that throws leaves the steps owed: each step reads the
   * grid as it is when it runs, so the next pass runs it.
   *
   * @private
   * @param {Function} callback The pass.
   * @returns {*} What the callback returns.
   */
  function runInLifecyclePass<T>(callback: () => T): T {
    lifecyclePassDepth += 1;

    let result: T;

    try {
      result = callback();
    } finally {
      lifecyclePassDepth -= 1;
    }

    runOwedReadySteps();

    return result;
  }

  /**
   * Runs the ready step (`BasePlugin#onGridReady()`) of every plugin that owes one, in `PLUGIN_PRIORITY`
   * order. It runs only once the data is loaded and the view exists, and only when no pass is open other
   * than the ones the caller holds itself. A step that makes a plugin owe another one (it enables or
   * updates a plugin) gets a further round, up to one round per plugin. Applying settings is not a user
   * action, so nothing a step does is journaled.
   *
   * @private
   * @param {number} [ownPasses=0] The passes the caller holds itself.
   */
  function runOwedReadySteps(ownPasses = 0): void {
    if (
      !readyStepsMayBeOwed || isBeingDestroyed || lifecyclePassDepth > ownPasses || dataWorkPhase !== null ||
      !instance.view
    ) {
      return;
    }

    const plugins = pluginsRegistry.getItems().map(([, plugin]) => plugin as BasePlugin);
    const runRound = () => plugins.reduce((ranAny, plugin) => plugin.runOwedReadyStep() || ranAny, false);

    lifecyclePassDepth += 1;

    try {
      operationScope.suppress(() => {
        let round = 0;

        // Each round runs the steps the previous one made the plugins owe.
        while (round < plugins.length && runRound()) {
          round += 1;
        }
      });
    } finally {
      lifecyclePassDepth -= 1;
    }

    readyStepsMayBeOwed = plugins.some(plugin => plugin.isReadyStepOwed());

    if (readyStepsMayBeOwed) {
      warn('A plugin ready step (`onGridReady()`) kept enabling or updating plugins. The steps still owed ' +
        'run when the next settings update, data load, or plugin call ends.');
    }
  }

  /**
   * Runs a plugin lifecycle call (`enablePlugin()`, `updatePlugin()`, `disablePlugin()`) as a lifecycle
   * pass, so the ready steps it makes the plugins owe run once it returns, after every plugin call it made.
   * BasePlugin routes its lifecycle methods through it.
   *
   * @private
   * @param {Function} callback The lifecycle call.
   * @returns {*} What the callback returns.
   */
  this._runInPluginLifecyclePass = function<T>(callback: () => T): T {
    readyStepsMayBeOwed = true;

    return runInLifecyclePass(callback);
  };

  /**
   * The body of `init()`, run with recording suppressed. It is called directly, not through the
   * instance, so code that wraps or spies on `init()` sees each call once.
   *
   * @private
   */
  function applyInit() {
    // `init()` is idempotent: it builds the view and Walkontable overlays once. A second call on the same
    // instance would create a duplicate overlays DOM structure without tearing down the first, so guard it.
    // Use `updateSettings()` to reconfigure a live instance.
    if (initialized) {
      if (instance.view) {
        warn('Handsontable instance has already been initialized. Calling `init()` again is a no-op; ' +
          'use `updateSettings()` to reconfigure a live instance.');
      } else {
        // The first `init()` set the flag but threw before building the view, so the instance is unusable
        // and `updateSettings()` cannot recover it. Point the caller at a fresh instance instead.
        warn('Handsontable `init()` was already called but did not finish - the first call threw before ' +
          'the grid was built. Calling `init()` again is a no-op; create a new instance instead.');
      }

      return;
    }

    initialized = true;

    const theme = tableMeta.theme;
    const themeName = tableMeta.themeName;
    const rootContainerThemeClassName = getThemeClassName(instance.rootContainer);

    if (
      isRootInstance(instance) &&
      !rootContainerThemeClassName &&
      (isObject(theme) || (!theme && !themeName))
    ) {
      initializeThemeManager(theme as ThemeBuilder | undefined, readStoredThemeOverrides());
    }

    dataSource.setData(tableMeta.data);

    // `updateSettings()` below registers the callbacks declared in the settings object, which is too
    // late for `beforeInit` — hence registering that one here. Re-adding the same reference is a no-op.
    // Only `beforeInit` is pulled forward: doing it for the rest would order settings-declared
    // callbacks ahead of the plugin callbacks registered while `beforeInit` runs.
    // Note for whoever deprecates this hook: it passes through the helper twice. The function form
    // stays silent, but `Hooks#add` (the array form) warns on every attach without deduping, so an
    // array-form `beforeInit` would then warn twice per instance.
    registerSettingsHook('beforeInit', mergedUserSettings.beforeInit as HookCallback | HookCallback[] | undefined);

    initPassSettings = mergedUserSettings as Record<string, unknown>;

    try {
      instance.runHooks('beforeInit');
    } finally {
      initPassSettings = null;
    }

    if (isMobileOrIpadOS()) {
      addClass(instance.rootElement, 'mobile');
    }

    instance.updateSettings(mergedUserSettings, true);

    instance.view = new TableView(instance);

    editorManager = (EditorManager as unknown as Record<string, (...args: unknown[]) => EditorManagerInstance>)
      .getInstance(instance, tableMeta, selection);
    viewportScroller = createViewportScroller(instance);

    focusGridManager.init();

    if (isRootInstance(instance)) {
      const slots = [instance.rootSlotTopElement, instance.rootSlotBottomElement];
      const measureSlotsHeight = () => slots.reduce((sum, slot) => sum + slot.offsetHeight, 0);
      const slotsHeightBeforeLicense = measureSlotsHeight();

      installAccessibilityAnnouncer(instance.rootPortalElement);
      installSelectionAnnouncer(instance);
      installValidationMessages(instance);
      initLicenseNotification(instance);
      initLicenseBranding(instance);

      // The license bars (the warning bar, the "Powered by" bar) mount after `updateSettings()` wrote a
      // pixel height, which reserved only the slots filled then. The slot observer below is seeded with
      // the height they leave, so it would never count them: re-apply the height once, before the first
      // render, or the grid grows past its declared height by the bars.
      if (measureSlotsHeight() !== slotsHeightBeforeLicense) {
        reapplyPixelRootHeight(instance, tableMeta.height);
      }

      // Keep the edge slots (top, bottom) as wide as the table so their content
      // (toolbars, pagination, license notification) aligns with the grid.
      const lastEdgeWidths = { top: -1, bottom: -1 };
      const syncEdgeSlotsWidth = () => {
        // A listener from the settings runs before this one, and the hook run keeps walking its
        // listeners after such a listener destroyed the grid, which nulls `instance`.
        if (!instance || instance.isDestroyed) {
          return;
        }

        const { view } = instance;

        if (!view) {
          return;
        }

        const isWindowAxis = view.isHorizontallyScrollableByWindow();
        let width = isWindowAxis ? view.getTotalTableWidth() : view.getWorkspaceWidth();

        const isZeroWithoutSidePanels = width === 0 && getSideSlotsWidth(instance) === 0;
        const hasNoRenderedColumns = isWindowAxis && instance.countRenderedCols() <= 0;

        if ((isZeroWithoutSidePanels || hasNoRenderedColumns) && instance.rootWrapperElement) {
          width = instance.rootWrapperElement.offsetWidth;
        }

        // The slot aligns with the TABLE (a narrow table gets a narrow bar), but never past the
        // wrapper when the WINDOW owns the horizontal axis: the table can then be wider than its
        // CSS-sized container, and a slot sized to the table ran out of that container – up to the
        // full page width (DEV-2848). Only that mode is clamped: with a definite `width` option the
        // root owns the axis and `getWorkspaceWidth()` is the grid's own box, which the slot keeps
        // following even inside a narrower container (the user sized the grid explicitly).
        // `clientWidth` is the wrapper's own box. In a block parent the slot's previous inline width
        // cannot inflate it. In a shrink-to-fit parent (`inline-block`, a float, a widthless flex
        // item) the wrapper sizes to its widest child, but the table is one of those children and
        // the slot was written no wider than the table, so `min(table, wrapper)` still tracks the
        // table downwards – pinned by the `inline-block-host` case of `bottom-slot-sizing.spec.ts`.
        const wrapper = instance.rootWrapperElement;
        const wrapperWidth = wrapper ? wrapper.clientWidth - getSideSlotsWidth(instance) : 0;

        if (isWindowAxis && wrapperWidth > 0 && !hasClass(wrapper, 'ht-grid-width-follows-content')) {
          width = Math.min(width, wrapperWidth);
        }

        // Only write when the value actually changes — avoids a reflow → dimension-refresh
        // → re-sync feedback loop, and needless layout writes during volatile renders.
        if (instance.rootSlotBottomElement && width !== lastEdgeWidths.bottom) {
          lastEdgeWidths.bottom = width;
          instance.rootSlotBottomElement.style.width = `${width}px`;
        }

        if (instance.rootSlotTopElement && width !== lastEdgeWidths.top) {
          lastEdgeWidths.top = width;
          instance.rootSlotTopElement.style.width = `${width}px`;
        }
      };

      instance.addHook('afterRender', syncEdgeSlotsWidth);

      const gridArea = { start: '', size: '', blockStart: '' };

      /**
       * Writes where the grid area sits inside the root wrapper as custom properties: the
       * distance from the wrapper's inline-start edge to the grid, the grid's inline size, and the
       * distance from the wrapper's top edge to the grid (the height of the top slot). The inline
       * values do not depend on the free space past the `end` panel of a fixed-width component,
       * which changes with the container without a render; the stylesheet derives the inline-end
       * inset from them.
       */
      const syncGridInsets = () => {
        if (!instance || instance.isDestroyed) {
          return;
        }

        const { rootWrapperElement: wrapper, rootGridElement: grid } = instance;
        const hasSideSlots = getSideSlotsWidth(instance) > 0;
        const startOffset = instance.isRtl()
          ? wrapper.clientWidth - grid.offsetLeft - grid.offsetWidth
          : grid.offsetLeft;
        const start = hasSideSlots ? `${Math.max(0, startOffset)}px` : '';
        const size = hasSideSlots ? `${grid.offsetWidth}px` : '';

        if (start !== gridArea.start) {
          gridArea.start = start;
          wrapper.style.setProperty('--ht-grid-inset-inline-start', start);
        }

        if (size !== gridArea.size) {
          gridArea.size = size;
          wrapper.style.setProperty('--ht-grid-inline-size', size);
        }

        const blockStart = grid.offsetTop > 0 ? `${grid.offsetTop}px` : '';

        if (blockStart !== gridArea.blockStart) {
          gridArea.blockStart = blockStart;
          wrapper.style.setProperty('--ht-grid-inset-block-start', blockStart);
        }
      };

      instance.addHook('afterRender', syncGridInsets);

      // Seeded with the current value: an observer delivers once on `observe()`, and that first
      // delivery must not cost a render.
      let lastSlotsHeight = measureSlotsHeight();
      const reserveChangedSlots = () => {
        const slotsHeight = measureSlotsHeight();

        if (slotsHeight === lastSlotsHeight) {
          return false;
        }

        lastSlotsHeight = slotsHeight;
        reapplyPixelRootHeight(instance, tableMeta.height);

        return true;
      };

      reserveSlotsChangedAtInit = reserveChangedSlots;

      // Neither engine observer (the trimming container, the hider) resizes when a slot does, so a
      // bar that mounts late or changes height would keep a stale reservation until an unrelated
      // draw. The loop cannot feed itself: a render re-syncs the slot WIDTH, which can toggle the
      // slot's horizontal scrollbar exactly once, and the next delivery then reads an unchanged
      // height and stops here. `refreshDimensions()` is not enough – inside a scrollable ancestor the
      // root's box does not change until the engine re-measures, so it would skip the render.
      slotsResizeObserver = new instance.rootWindow.ResizeObserver(() => {
        if (!instance || instance.isDestroyed || !instance.view) {
          return;
        }

        if (reserveChangedSlots()) {
          instance.render();
        }
      });
      slots.forEach(slot => slotsResizeObserver?.observe(slot));
    }

    // The data is loaded and the view, the editor manager and the focus manager exist: the plugins enabled
    // while the grid was built run their ready steps before the `init` hook and the first render. Rendering
    // is held while they run, so a step that renders (a sort, a cell write) cannot draw the grid before a
    // later step builds its state; the counter is put back without a render, because the first one follows.
    initReadyStepsRunning = true;

    try {
      holdRenderWhile(runOwedReadySteps, true);
    } finally {
      initReadyStepsRunning = false;
    }

    // A held render also skipped the start of a full render, which makes each stored cell meta run its
    // dynamic extension again. Without it the `init` listeners (the AutoColumnSize sweep) read the meta of
    // a cell as it was before a step changed it: a merge's first cell without its `colspan`. Only here, not
    // on every held `render()`: inside `batch()` that doubled the cost of reading meta after each `render()`.
    metaManager.invalidateMetaExtensions();

    instance.runHooks('init');

    // An `init` listener can fill a slot: the license notification writes the missing-features bar there,
    // once every plugin's ready step has reported what the key leaves out. The slot observer would reserve
    // its height a frame later, so the first render would size the grid as if the bar took no room. Reserve
    // it now, and once more after the first render, which sets the slot's width to the table's and can wrap
    // the bar onto more lines. Both run before `afterInit`, so its listeners read the final viewport.
    const reserveSlots = reserveSlotsChangedAtInit;

    reserveSlotsChangedAtInit = null;
    reserveSlots?.();

    instance.render();

    // A listener of the first render can destroy the grid, which sets `instance` to `null`.
    if (reserveSlots !== null && instance && !instance.isDestroyed && reserveSlots()) {
      instance.render();
    }

    if (stopWatchingFontLoads === null) {
      stopWatchingFontLoads = watchFontLoads(
        instance.rootDocument,
        refreshAfterFontsLoad,
        (callback, delay) => instance._registerTimeout(callback, delay),
      );
    }

    // Run the logic only if it's the table's initialization and the root element is not visible.
    if (!!firstRun && instance.rootElement.offsetParent === null) {
      visibilityObserver = observeVisibilityChangeOnce(instance.rootElement, () => {
        // A delivery carries the state from the moment its snapshot was taken, so it can arrive after the
        // instance is gone even though `destroy` disconnects the observer.
        if (!instance || instance.isDestroyed || !instance.view) {
          return;
        }

        instance.render();
      });
    }

    if (typeof firstRun === 'object') {
      instance.runHooks('afterChange', firstRun[0], firstRun[1]);

      firstRun = false;
    }

    instance.runHooks('afterInit');

    // From here on an init-only option can no longer be written. The grid's own initialization steps above
    // (the column meta pass, the `cell` option, a `beforeInit` listener) still could.
    metaManager.finishInitialization();
  }

  /**
   * Re-measures the grid after the document finished loading a web font (DEV-199). The rows and columns
   * were measured with the fallback font, and the new font changes the size of the text without changing
   * the size of the container, so no resize observer sees it. Without this, the cells that grew stay out
   * of line with their row headers and frozen columns, the grid keeps its old height, and columns sized
   * from their content clip the wider text.
   *
   * The handler fires `afterFontsLoad`, on which the sizing plugins re-measure, then drops the engine's
   * size caches and renders. `refreshDimensions()` is not enough: it skips the render when the container
   * keeps its size, which is the case for a grid with a fixed `height`. On a hidden grid the re-measure
   * waits until the grid is shown, and so does the render after a listener that hid the grid.
   */
  function refreshAfterFontsLoad() {
    if (!instance || instance.isDestroyed || !instance.view) {
      return;
    }

    // The auto-size plugins skip measuring a hidden grid, and a scroll draw after the grid is shown
    // measures only the columns that have no width yet. So the re-measure waits until the grid is shown.
    if (!instance.view.isVisible()) {
      refreshAfterFontsLoadOnceShown();

      return;
    }

    fontRefreshVisibilityObserver?.disconnect();
    fontRefreshVisibilityObserver = null;

    // The sizing plugins re-measure what they measured from text (AutoColumnSize, AutoRowSize,
    // AutoRowHeaderSize, NestedHeaders). Core does not name them, so a plugin added later only needs a hook.
    instance.runHooks('afterFontsLoad');

    // A listener can destroy the grid (a framework teardown), and `destroy()` drops the instance. This runs
    // from a promise, so a throw here surfaced only as an unhandled rejection.
    if (!instance || instance.isDestroyed || !instance.view) {
      return;
    }

    // A listener can hide the grid too (a tab switch). The forced render would then measure the columns on
    // screen inside the hidden root and write the minimum width for each, and a draw after the grid is shown
    // measures only the columns that have no width. The whole re-measure runs again once it is shown.
    if (!instance.view.isVisible()) {
      refreshAfterFontsLoadOnceShown();

      return;
    }

    // Walkontable's records of rows taller than the default stay: without AutoRowSize nothing else knows
    // the height of a row outside the rendered band, and dropping them would draw every such row above the
    // viewport at the default height, which moves a grid scrolled far down to other rows. The band is
    // measured again on this render, and every other row when it is drawn.
    instance.view.invalidateIndexSizesCache();
    // `render()` is not a full repaint under `renderMode: 'onChange'`, and a cell whose renderer reads a
    // size (a merged block's height) would keep the stale one.
    instance.renderChangeTracker.markAllChanged();
    instance.render();
  }

  /**
   * Runs `refreshAfterFontsLoad()` again once the hidden grid is shown.
   */
  function refreshAfterFontsLoadOnceShown() {
    if (fontRefreshVisibilityObserver !== null) {
      return;
    }

    // The observer watches the table `isVisible()` reads, not the root element. The two can disagree:
    // a root element with `content-visibility: hidden` has a box and intersects the viewport, while
    // the table inside it has no box. An observer on the root would then fire at once, see the grid
    // still hidden, and arm again on every frame for as long as the grid stays hidden.
    fontRefreshVisibilityObserver = observeVisibilityChangeOnce(instance.view._wt.wtTable.TABLE, () => {
      fontRefreshVisibilityObserver = null;
      refreshAfterFontsLoad();
    });
  }

  /**
   * Reads the per-instance color scheme and density overrides from a settings object.
   *
   * Only the keys actually present are returned, so a missing key keeps the value already applied
   * instead of resetting it to the theme default.
   *
   * @param {object} settings - The settings object to read the overrides from.
   * @returns {object} The theme overrides object.
   */
  function readThemeOverrides(settings: Record<string, unknown>): ThemeOverridesInput {
    const overrides: ThemeOverridesInput = {};

    if (hasOwnProperty(settings, 'colorScheme')) {
      overrides.colorScheme = settings.colorScheme;
    }

    if (hasOwnProperty(settings, 'density')) {
      overrides.density = settings.density;
    }

    return overrides;
  }

  /**
   * Reads the color scheme and density currently configured on this instance.
   *
   * Unlike `readThemeOverrides()`, this reads the effective values rather than only the keys that
   * one payload carries. `updateSettings()` stores grid options on the global meta, which the table
   * meta inherits through its prototype, so an own-property check would miss them. Use this when
   * rebuilding a ThemeManager, which has to pick up options set by an earlier call.
   *
   * @returns {object} The theme overrides object.
   */
  function readStoredThemeOverrides(): ThemeOverridesInput {
    return {
      colorScheme: tableMeta.colorScheme,
      density: tableMeta.density,
    };
  }

  /**
   * Applies the `colorScheme` and `density` options to the ThemeManager of this instance.
   *
   * The options are per-instance overrides, so the shared theme object stays untouched and other
   * grids using the same theme keep their own look.
   *
   * @param {object} settings - The settings object that may carry the overrides.
   * @param {boolean} init - `true` when called during initialization. The initial styles are
   * injected by the ThemeManager constructor, so nothing has to be refreshed in that case.
   * @returns {boolean} `true` when the overrides changed and `afterSetTheme` still has to run.
   */
  function applyThemeOverrides(settings: SettingsUpdate, init: boolean): boolean {
    const overrides = readThemeOverrides(settings);

    if (!hasOwnProperty(overrides, 'colorScheme') && !hasOwnProperty(overrides, 'density')) {
      return false;
    }

    if (!instance.themeManager) {
      // Only complain when a value is actually asked for. Clearing the options is documented, and a
      // framework wrapper re-sends every prop on each render, so warning on key presence alone
      // would fill the console for grids that never used these options.
      const isValueRequested = !isThemeOverrideEmpty(overrides.colorScheme) ||
        !isThemeOverrideEmpty(overrides.density);

      if (isValueRequested && !themeOverridesWarningShown) {
        themeOverridesWarningShown = true;

        warn('The `colorScheme` and `density` options require the theme engine, so they have no ' +
          'effect when the theme is enabled by a CSS class name. Pass a theme config object or a ' +
          '`ThemeBuilder` instance to the `theme` option, or remove the `ht-theme-*` class from ' +
          'the container element to use the default theme.');
      }

      return false;
    }

    const hasChanged = instance.themeManager.setOverrides(overrides);

    if (!hasChanged || init) {
      return false;
    }

    // Clear the cache here so the render at the end of `updateSettings` measures the new sizes.
    // Rendering here as well would paint once with stale meta and then immediately paint again.
    instance.stylesHandler.clearCache();

    return true;
  }

  /**
   * Initializes the ThemeManager with the given theme configuration.
   *
   * @param {object|boolean} theme - The theme configuration object or `true` to use the default theme.
   * @param {object} [overrides] - The per-instance color scheme and density overrides.
   */
  function initializeThemeManager(theme?: ThemeBuilder, overrides?: ThemeOverridesInput) {
    let themeObject;

    // Tear the previous manager down first. Without this its `<style>` node stays in the wrapper,
    // and because a new manager prepends its own node the orphan ends up LATER in source order —
    // so at the same specificity the orphan's override rules win and the grid can never change or
    // reset a `colorScheme` or `density` that was set at construction time.
    instance.themeManager?.destroy();

    if (typeof theme === 'undefined') {
      if (hasTheme('main')) {
        themeObject = getTheme('main');
      } else {
        themeObject = registerTheme(mainTheme);
      }

      themeObject = getTheme('main')!;
    } else if (typeof theme.getThemeConfig !== 'function') {
      themeObject = registerTheme(theme as Parameters<typeof registerTheme>[0]);
    } else {
      themeObject = theme;
    }

    instance.themeManager = createThemeManager({
      hot: instance,
      themeObject,
      overrides
    });
  }

  /**
   * @ignore
   * @returns {object}
   */
  function ValidatorsQueue() { // moved this one level up so it can be used in any function here. Probably this should be moved to a separate file
    let resolved = false;

    return {
      validatorsInQueue: 0,
      valid: true,
      addValidatorToQueue() {
        this.validatorsInQueue += 1;
        resolved = false;
      },
      removeValidatorFormQueue() {
        this.validatorsInQueue = this.validatorsInQueue - 1 < 0 ? 0 : this.validatorsInQueue - 1;
        this.checkIfQueueIsEmpty();
      },
      onQueueEmpty(_valid: boolean) { },
      checkIfQueueIsEmpty() {
        if (this.validatorsInQueue === 0 && resolved === false) {
          resolved = true;
          this.onQueueEmpty(this.valid);
        }
      }
    };
  }

  /**
   * @ignore
   * @param {Array} changes List of changes in format `[visualRow, prop, oldValue, newValue]`.
   * @param {BaseEditor|undefined} activeEditor Current editor instance.
   * @returns {boolean} `true` when the active, opened editor points to a changed cell.
   */
  function doesChangeAffectOpenedEditor(changes: CellChange[], activeEditor: BaseEditor | undefined) {
    if (!activeEditor?.isOpened()) {
      return false;
    }

    return hasChangeForCell(changes, activeEditor.row!, activeEditor.prop!);
  }

  /**
   * Tells whether a `setSourceDataAtCell()` call writes the cell an opened editor edits. The changes name
   * physical rows, and a column as its property or its physical index.
   *
   * @private
   * @param {Array} changes The changes, in the form `[physicalRow, prop, value]`.
   * @param {BaseEditor} activeEditor The opened editor.
   * @returns {boolean}
   */
  function doesSourceChangeAffectOpenedEditor(
    changes: Array<[number, string | number | ColumnDataGetterSetterFunction, unknown]>,
    activeEditor: BaseEditor,
  ) {
    const physicalRow = instance.toPhysicalRow(activeEditor.row!);
    const editedProp = activeEditor.prop;

    // `setAtCell()` writes a numeric column as the raw index (`dataRow[n]`), so it is compared as a prop.
    return changes.some(([changeRow, changeProp]) => changeRow === physicalRow && changeProp === editedProp);
  }

  /**
   * Reads the cell meta of a cell that a WRITE addresses, which may sit in a row that does not exist yet.
   *
   * A write can address a row past the last one, and `applyChanges()` creates it only after the
   * validation settles. Such a row has no physical index to translate. It is appended after the last
   * source record, so it takes the next free physical index - not its visual one, which is smaller as
   * soon as a trimming map removes records from the visual space. The meta stored for the row before
   * it exists (its validation result, the `readOnly` or `skipRowOnPaste` a paste reads) is keyed by
   * that index, so the created row has to find it there (DEV-155).
   *
   * This is NOT the fallback of `Core#getCellMeta`. There a row index past the last visual row is
   * also how a caller names a TRIMMED record by its physical index (ColumnSummary relies on it), so
   * that fallback has to keep reading the index as physical. Only a coordinate that is known to be a
   * pending visual row, a write, can be resolved this way. Both counts come from the index mapper, so
   * the call stays O(1) in a long paste (`countSourceRows()` walks the tree under NestedRows).
   *
   * @private
   * @param {number} row The visual row index of the change.
   * @param {number} column The visual column index of the change.
   * @param {boolean} [stored=false] Whether the meta object has to be stored (validation writes on it).
   * @returns {object} The cell properties object.
   */
  function getCellMetaOfChange(row: number, column: number, stored = false) {
    const physicalRow = getPhysicalRowOfChange(row);
    const physicalColumn = instance.toPhysicalColumn(column) ?? column;
    const options = { visualRow: row, visualColumn: column };

    return stored ?
      metaManager.getCellMeta(physicalRow, physicalColumn, options) :
      metaManager.getCellMetaTransient(physicalRow, physicalColumn, options);
  }

  /**
   * Returns the physical row a change's visual row addresses: the row's own, or, for a row past the last one,
   * the physical index the row WILL take when the write creates it (see `getCellMetaOfChange()`).
   *
   * @private
   * @param {number} row The visual row index of the change.
   * @returns {number}
   */
  function getPhysicalRowOfChange(row: number): number {
    const physicalRow = instance.toPhysicalRow(row);

    if (physicalRow !== null) {
      return physicalRow;
    }

    const visibleRowsCount = instance.rowIndexMapper.getNotTrimmedIndexesLength();

    return row >= visibleRowsCount ? instance.rowIndexMapper.getNumberOfIndexes() + row - visibleRowsCount : row;
  }

  /**
   * Drops the validation result of every row that was validated before its creation and never got
   * created (a `maxRows` clamp, `allowInsertRow: false`). The result is stored for a row that does not
   * exist, so a row appended later - `minSpareRows`, a raised `maxRows` - would otherwise start with a
   * mark nothing validated.
   *
   * @private
   * @param {Array<object>} pendingRowMetas The cell meta of the cells validated in not-yet-existing rows.
   */
  function discardResultsOfUncreatedRows(pendingRowMetas: Array<{ row?: number, valid?: boolean }>) {
    // An `afterChange` listener of the applied set can destroy the grid, and its meta is gone with it.
    if (pendingRowMetas.length === 0 || !instance) {
      return;
    }

    const sourceRowsCount = instance.countSourceRows();

    pendingRowMetas.forEach((cellProperties) => {
      if ((cellProperties.row as number) >= sourceRowsCount) {
        delete cellProperties.valid;
        writeInvalidReason(cellProperties, undefined);
      }
    });
  }

  /**
   * Gives a cell the validity of the write that lands on it, after a validator that answered later
   * wrote its own on the shared cell meta.
   *
   * @private
   * @param {object} cellMeta The cell meta the validators wrote on.
   * @param {boolean} valid The validity of the write that lands on the cell.
   * @param {number} structureVersion The structure version captured when validation started.
   * @param {object} [reason] The validation message of the write that lands on the cell, when it is invalid.
   */
  function restoreValidity(
    cellMeta: LedgerCellMeta, valid: boolean, structureVersion: number, reason?: InvalidReason,
  ) {
    const answerMeta = readAnswerMeta(
      cellMeta as Parameters<typeof persistValidationResult>[0], displacedMetas.get(cellMeta) ?? null,
    );
    const landingReason = valid ? undefined : reason;

    if (answerMeta === cellMeta) {
      const currentReason = readInvalidReason(cellMeta);

      if (
        cellMeta.valid === valid &&
        currentReason?.description === landingReason?.description &&
        currentReason?.title === landingReason?.title
      ) {
        return;
      }

      cellMeta.valid = valid;
      writeInvalidReason(cellMeta, landingReason);
    }

    persistValidationResult(answerMeta, valid, structureVersion, landingReason);
  }

  /**
   * Returns the physical column a change property names when the property is that column's physical index, which
   * is what an array data source without a `columns` option addresses its columns by. A column inserted or removed
   * before it while the change waits for its validator moves it, so such a change follows its column. Any other
   * property (a field name, a `columns[].data` entry, an accessor) names its column on its own, and a property of a
   * column that does not exist yet has nothing to follow.
   *
   * @private
   * @param {*} prop The property of a change.
   * @returns {number|null} The physical column, or `null` for a property that is not followed.
   */
  function getTrackedPhysicalColumn(prop: unknown): number | null {
    if (
      !Number.isInteger(prop) ||
      instance.dataType !== 'array' ||
      (tableMeta.columns && (tableMeta.columns as unknown[]).length !== 0)
    ) {
      return null;
    }

    const visualColumn = datamap.propToCol(prop as number);

    if (typeof visualColumn !== 'number') {
      return null;
    }

    return instance.toPhysicalColumn(visualColumn) === prop ? prop as number : null;
  }

  /**
   * Writes a validator's correction into the change of a waiting set it corrects: the change of the same property
   * whose record holds the corrected physical row, or, for a change no record was captured for, the change made at
   * the corrected visual row.
   *
   * @param {Array} changes The changes of the waiting set.
   * @param {object} records The records of the set's changes.
   * @param {string|number|Function} prop The property of the corrected cell.
   * @param {number|null} physicalRow The physical row of the corrected cell, or `null` when it has none.
   * @param {number|null} visualRow The visual row of the corrected cell, or `null` when it has none.
   * @param {*} value The corrected value.
   */
  function foldValidatorCorrection(
    changes: CellChange[],
    records: WaitingChangeRecords,
    prop: CellChange[1],
    physicalRow: number | null,
    visualRow: number | null,
    value: unknown,
  ) {
    const idx = changes.findIndex((change) => {
      if (records.getProp(change) !== prop) {
        return false;
      }

      const record = records.getRecord(change);

      return record === undefined ? visualRow !== null && (records.getPastEndRow(change) ?? change[0]) === visualRow :
        record.physicalRow !== null && record.physicalRow === physicalRow;
    });

    if (idx !== -1) {
      changes[idx][3] = value;
    }
  }

  /**
   * Tells whether a write of a change to a `null` row is a validator's correction for a record a filter or a trim
   * took out of the visual space while its validator call waits. The validator writes it through `this.visualRow`,
   * which is `null` then. It does not depend on a waiting validator call: a correction written after its own call
   * answered has no change left to fold into, and is dropped the same way.
   *
   * @param {number|null} visualRow The visual row of the change.
   * @param {string} [source] The change source.
   * @returns {boolean}
   */
  function isUnplacedCorrection(visualRow: number | null, source: string | undefined) {
    return visualRow === null && isValidatorCorrection(source);
  }

  /**
   * Tells whether a write of a change to a `null` property is a validator's correction for a column a removal took
   * while its validator call waits. The validator writes it through `this.prop`, which is `null` then. A grid with a
   * column declared `{ data: null }` writes through that property, so it never counts there.
   *
   * @param {*} prop The property of the change.
   * @param {string} [source] The change source.
   * @returns {boolean}
   */
  function isRemovedColumnCorrection(prop: unknown, source: string | undefined) {
    return prop === null && isValidatorCorrection(source) && !(datamap.colToPropCache as unknown[]).includes(null);
  }

  /**
   * Folds a validator's correction written to a `null` row into the waiting change of the record it corrects, which
   * has no visual row to write it through. The record is the one of the validator call that runs now, or, for a
   * correction written later (after a timer or a request), the only record whose waiting validator call has a `null`
   * row for the property. A correction no record can be told for is dropped, and the change it corrects lands as it
   * was.
   *
   * @param {string|number} prop The property of the corrected cell.
   * @param {*} value The corrected value.
   * @param {string} [source] The change source.
   */
  function foldUnplacedCorrection(prop: string | number, value: unknown, source: string | undefined) {
    const target = waitingMetaStamps.findUnplaced(prop, runningValidatorMeta);
    const physicalRow = target?.record.physicalRow ?? null;

    if (target === null || physicalRow === null) {
      return;
    }

    const correctedValue = getValueSetterValue(value, target.meta, source);

    waitingChangeSets.forEach(({ records }, changes) => {
      foldValidatorCorrection(changes, records, prop, physicalRow, null, correctedValue);
    });
  }

  /**
   * @ignore
   * @param {Array} changes The 2D array containing information about each of the edited cells.
   * @param {string} source The string that identifies source of validation.
   * @param {number} loadGeneration The `validationLoadGeneration` the changes were made against. A set a
   *   later `loadData()` dropped does not cancel the active editor: editors are reused, so the editor open
   *   now can be one the user opened on the loaded data.
   * @param {object} records The records of the set's changes, captured before the first validator is called
   *   and resolved when the queue drains (`core/waitingRecords.ts`).
   * @param {Function} callback The callback function fot async validation. It receives the changes a validator
   *   rejected under `allowInvalid: false` and the changes whose record was removed while the set waited.
   */
  function validateChanges(
    changes: CellChange[],
    source: string | undefined,
    loadGeneration: number,
    records: WaitingChangeRecords,
    callback: (rejectedChanges: CellChange[], removedChanges: CellChange[]) => void,
  ) {
    if (!changes.length) {
      callback([], []);

      return;
    }

    const activeEditor = instance.getActiveEditor();
    const waitingForValidator = ValidatorsQueue();
    const pendingRowMetas: Array<{ row?: number, valid?: boolean }> = [];
    const rejectedChanges: CellChange[] = [];
    // A correction a validator writes through a nested `setDataAtCell()` is part of the write it
    // corrects, so it takes no place in the order of the writes to the cell.
    const ledger = isValidatorCorrection(source) ? null : openWriteLedger();
    let shouldBeCanceled = true;

    // Track value corrections applied by validators via setDataAtCell during the validation window.
    // Without this, a corrected value written by a nested setDataAtCell call gets overwritten when
    // applyChanges() runs on the original changes array. The hook is removed before applyChanges()
    // runs (in onQueueEmpty), so it does not capture the parent apply itself.
    //
    // Source filtering is structurally required: each nested validateChanges() call registers its
    // own onAfterChange hook. Without filtering, when the parent applyChanges() fires afterChange,
    // the nested hook would intercept it and corrupt the nested changes array. Filtering to sources
    // that end with 'Validator' ensures only corrections emitted by validators are captured, never
    // values applied by applyChanges(). Custom validators that correct values must follow this
    // convention by passing a source ending in 'Validator' to their setDataAtCell call.
    const applyValidatorCorrection = ([changedRow, changedProp, , correctedValue]: CellChange) => {
      const changedPhysicalRow = changedRow === null ? null : instance.toPhysicalRow(changedRow);

      foldValidatorCorrection(changes, records, changedProp, changedPhysicalRow, changedRow, correctedValue);
    };
    const onAfterChange = (afterChanges: CellChange[] | null | undefined, afterSource: unknown) => {
      if (!isValidatorCorrection(afterSource)) {
        return;
      }

      afterChanges?.forEach(applyValidatorCorrection);
    };

    instance.addHook('afterChange', onAfterChange);
    // A cell value layer holds the correction's `afterChange` back, and the correction still has to be folded.
    addHeldChangesListener(onAfterChange, 0);

    waitingForValidator.onQueueEmpty = () => {
      instance.removeHook('afterChange', onAfterChange);
      removeHeldChangesListener(onAfterChange);

      let removedChanges: CellChange[] = [];

      try {
        if (loadGeneration === validationLoadGeneration) {
          removedChanges = records.settle(changes, physicalRow => instance.toVisualRow(physicalRow));
        }

        ledger?.claim(changes, restoreValidity);

        if (
          activeEditor &&
          shouldBeCanceled &&
          loadGeneration === validationLoadGeneration &&
          activeEditor._closeAfterDataChange &&
          doesChangeAffectOpenedEditor(changes, activeEditor)
        ) {
          activeEditor.cancelChanges();
        }

        callback(rejectedChanges, removedChanges);
        ledger?.settle(changes);
      } finally {
        ledger?.release();
        discardResultsOfUncreatedRows(pendingRowMetas);
      }
    };

    try {
      queueValidators(changes, source, loadGeneration, waitingForValidator, pendingRowMetas, ledger, records, (
        change,
      ) => {
        shouldBeCanceled = false;
        rejectedChanges.push(change);
      });
    } catch (error) {
      // A cell that threw before its validator answered never leaves the queue, so the queue never
      // drains and the call applies nothing. Take the correction hook off now, or it outlives the call.
      waitingForValidator.onQueueEmpty = () => {};
      instance.removeHook('afterChange', onAfterChange);
      removeHeldChangesListener(onAfterChange);
      ledger?.release();
      throw error;
    }

    waitingForValidator.checkIfQueueIsEmpty();
  }

  /**
   * Starts the validator of every change that has one, and queues each until it answers. A change the
   * validator rejects under `allowInvalid: false` is taken out of the list. Nothing is validated once the
   * set's load generation is not the current one: a `loadData()` landed in the loop (a `beforeValidate`
   * listener can run one), or the set is a validator's correction made after a load overtook the change it
   * corrects. The set is dropped then, and validating it would read the loaded records' meta, mark them
   * for values never written, and count the call in `_hasPendingValidation()` under the new load.
   *
   * @param {Array} changes The changes, in the form `[row, prop, oldValue, newValue]`.
   * @param {string} [source] The change source.
   * @param {number} loadGeneration The load generation the set was made on.
   * @param {object} waitingForValidator The queue.
   * @param {Array<object>} pendingRowMetas Collects the cell meta of the cells validated in rows that do
   *   not exist yet.
   * @param {object|null} ledger Orders the writes to one cell, or `null` for a validator's correction.
   * @param {object} records The records of the set's changes. Captured right before the first validator is
   *   called, so a set no validator waits on captures nothing.
   * @param {Function} onRejected Called with each rejected change, before it is taken out of the list.
   */
  function queueValidators(
    changes: CellChange[],
    source: string | undefined,
    loadGeneration: number,
    waitingForValidator: ReturnType<typeof ValidatorsQueue>,
    pendingRowMetas: Array<{ row?: number, valid?: boolean }>,
    ledger: WriteLedgerCall | null,
    records: WaitingChangeRecords,
    onRejected: (change: CellChange) => void,
  ) {
    const visibleRowsCount = instance.countRows();

    for (let i = changes.length - 1; i >= 0 && loadGeneration === validationLoadGeneration; i--) {
      const [row, prop,, newValue] = changes[i];
      // A change can address a column that auto column growth is about to create, and `propToCol()`
      // answers `null` for one that does not exist yet. Falling back to the prop keeps such a cell
      // validated against its own column meta, the way it was before `null` became an answer.
      const visualCol = datamap.propToCol(prop as string | number) ?? prop;
      let cellProperties;

      if (Number.isInteger(visualCol)) {
        // The transient read keeps a bulk change set from permanently materializing one meta
        // object per changed cell while the validator is looked up. Cells that DO have a
        // validator switch to the eagerly stored meta object below - validation writes its
        // `valid` result on the meta, and that result must survive on the stored object.
        cellProperties = getCellMetaOfChange(row, visualCol as number);

        if (instance.getCellValidator(cellProperties)) {
          cellProperties = getCellMetaOfChange(row, visualCol as number, true);
        }

      } else {
        // If there's no requested visual column, we can use the table meta as the cell properties when retrieving
        // the cell validator.
        cellProperties = { ...Object.getPrototypeOf(tableMeta) as Record<string, unknown>, ...tableMeta };
      }

      if (instance.getCellValidator(cellProperties)) {
        /* eslint-disable no-loop-func */
        waitingForValidator.addValidatorToQueue();
        records.capture(changes);

        if (row >= visibleRowsCount) {
          pendingRowMetas.push(cellProperties as { row?: number, valid?: boolean });
          records.notePastEndMeta(changes[i], cellProperties);

        } else if (Number.isInteger(cellProperties.col)) {
          records.noteMeta(changes[i], cellProperties, cellProperties.col as number);
        }

        const structureVersion = metaManager.getStructureVersion();
        const record = records.getRecord(changes[i]);
        const trackedColumn = records.getColumn(changes[i]);

        ledger?.register(
          changes[i],
          getCellWriteKey(
            record === undefined ? `v${row}` : `r${record.id}`,
            trackedColumn === undefined ? prop : `t${trackedColumn.id}`,
            visualCol,
          ),
          cellProperties as LedgerCellMeta,
          structureVersion,
        );

        isValidatingChange = true;

        try {
          instance.validateCell(newValue, cellProperties, (function(index, cellPropertiesReference, change) {
            return function(result: boolean) {
              if (typeof result !== 'boolean') {
                throwWithCause('Validation error: result is not boolean');
              }

              if (result === false && cellPropertiesReference.allowInvalid === false) {
                onRejected(change);
                // cancel the change, found by identity because a rejection at a lower index shifts the list.
                // The change only moves left, so the search runs backwards from where it was registered
                const position = changes.lastIndexOf(change, index);

                if (position !== -1) {
                  changes.splice(position, 1);
                }

                // we canceled the change, so cell value is still valid
                if (!displacedMetas.has(cellPropertiesReference)) {
                  cellPropertiesReference.valid = true;
                  writeInvalidReason(cellPropertiesReference, undefined);
                }

                // ...and the stored meta has to hear about it too, or a cache clear that landed while
                // the validator was running leaves the kept value wearing the rejected edit's mark.
                persistValidationResult(
                  readAnswerMeta(cellPropertiesReference, displacedMetas.get(cellPropertiesReference) ?? null),
                  true,
                  structureVersion,
                );
              }

              ledger?.answered(change, result, result ? undefined : readInvalidReason(cellPropertiesReference));
              waitingForValidator.removeValidatorFormQueue();
            };
          }(i, cellProperties, changes[i])), source);
        } finally {
          isValidatingChange = false;
        }

        // A `beforeValidate` listener destroyed the grid, so no other change is validated.
        if (!instance) {
          return;
        }
      }
    }
  }

  /**
   * Writes one change into the data set, and journals it when a transaction records.
   *
   * @param {number} visualRow The visual row index.
   * @param {string|number} prop The column property.
   * @param {*} value The value to write.
   * @param {ReversedCellRun} run The `writeChangesToData()` call the write belongs to.
   * @param {number} [recordRow] The physical row of the record a change that waited for its validator was
   *   resolved to. The write goes to that row, whatever visual row (or none, for a trimmed record) it has.
   * @param {string} [source] The change source, handed to the value overlay.
   */
  function writeChange(
    visualRow: number, prop: string | number, value: unknown, run: ReversedCellRun, recordRow?: number,
    source?: string,
  ) {
    let physicalRow: number | null = null;

    if (operationScope.getRecordingTransaction() !== null) {
      physicalRow = recordRow ?? instance.toPhysicalRow(visualRow);
    }

    if (physicalRow === null || !Number.isInteger(physicalRow)) {
      writeValue(visualRow, prop, value, recordRow, source);

      return;
    }

    // With no value overlay every write goes to the data source, and the journal keeps what the source
    // held before and after it, read raw – see `CellDelta` for why neither the change tuple nor a hooked
    // read would do. Kept apart from the overlay path below: this one allocates nothing but the entry, and
    // a bulk write journals one per cell.
    if (instance._getValueOverlay() === null) {
      const oldValue = detachValue(dataSource.getRawAtCellByProp(physicalRow, prop));

      writeValue(visualRow, prop, value, recordRow, source);
      // `writeChangesToData()` writes its changes from the last one to the first. A write of the value
      // the cell already held is journaled too: an edit is a step even when it changed nothing, as it
      // always was (`UndoRedo.spec.js`).
      recordCellChange(operationScope, {
        physicalRow,
        prop,
        oldValue,
        newValue: detachValue(dataSource.getRawAtCellByProp(physicalRow, prop)),
      }, run);

      return;
    }

    // With an overlay the entry is made on the layer the write went to.
    const before = readCellBeforeWrite(physicalRow, prop);
    const takenByOverlay = writeValue(visualRow, prop, value, recordRow, source);

    recordCellChange(operationScope, buildCellDelta(physicalRow, prop, takenByOverlay, before).delta, run);
  }

  /**
   * Reads what the data source holds for a cell, past the value overlay.
   *
   * @param {number} physicalRow The physical row index.
   * @param {string|number|Function} prop The column property.
   * @returns {*}
   */
  function readCommittedRaw(physicalRow: number, prop: string | number | ColumnDataGetterSetterFunction): unknown {
    return instance._runWithoutValueOverlay(() => dataSource.getRawAtCellByProp(physicalRow, prop));
  }

  /**
   * Reads a cell before a write that is to be journaled: whether the value overlay holds it, the raw value
   * it shows, and the raw value the data source holds. The two values differ only under a held cell, so the
   * second read is made only there. Each value comes with a detached copy, taken now: the write can change
   * an object value in place.
   *
   * @param {number} physicalRow The physical row index.
   * @param {string|number|Function} prop The column property.
   * @returns {object}
   */
  function readCellBeforeWrite(
    physicalRow: number, prop: string | number | ColumnDataGetterSetterFunction,
  ): CellBeforeWrite {
    const held = dataSource.isHeldByOverlay(physicalRow, prop);
    const rawShown = dataSource.getRawAtCellByProp(physicalRow, prop);
    const shown = detachValue(rawShown);

    if (!held) {
      return { held, rawShown, shown, rawCommitted: rawShown, committed: shown };
    }

    const rawCommitted = readCommittedRaw(physicalRow, prop);

    return { held, rawShown, shown, rawCommitted, committed: detachValue(rawCommitted) };
  }

  /**
   * Builds the journal entry of one cell write, on the layer the write went to. A write the value overlay
   * took is described by what the cell showed around it and by whether the overlay held the cell. Any other
   * write is described by what the data source held, also under a cell the overlay holds: the cell goes on
   * showing the overlay's value, and reading it would journal a change that says nothing.
   *
   * @param {number} physicalRow The physical row index.
   * @param {string|number|Function} prop The column property.
   * @param {boolean} takenByOverlay Whether the value overlay took the write.
   * @param {object} before The cell before the write (`readCellBeforeWrite()`).
   * @returns {{delta: object, changed: boolean}} The entry, and whether the write changed the raw value of
   *   its layer.
   */
  function buildCellDelta(
    physicalRow: number, prop: string | number | ColumnDataGetterSetterFunction, takenByOverlay: boolean,
    before: CellBeforeWrite,
  ): { delta: CellDelta, changed: boolean } {
    if (takenByOverlay) {
      const shownAfter = dataSource.getRawAtCellByProp(physicalRow, prop);

      return {
        changed: shownAfter !== before.rawShown,
        delta: {
          physicalRow,
          prop,
          oldValue: before.shown,
          newValue: detachValue(shownAfter),
          overlay: getOverlayCellState(before.held, dataSource.isHeldByOverlay(physicalRow, prop)),
        },
      };
    }

    const committedAfter = before.held ?
      readCommittedRaw(physicalRow, prop) : dataSource.getRawAtCellByProp(physicalRow, prop);

    return {
      changed: committedAfter !== before.rawCommitted,
      delta: { physicalRow, prop, oldValue: before.committed, newValue: detachValue(committedAfter) },
    };
  }

  /**
   * Writes one value into the data set: by the visual row, or by the physical row of the record a change that
   * waited for its validator was resolved to.
   *
   * @param {number} visualRow The visual row index.
   * @param {string|number} prop The column property.
   * @param {*} value The value to write.
   * @param {number} [recordRow] The physical row of the record, for a change that waited for its validator.
   * @param {string} [source] The change source, handed to the value overlay.
   * @returns {boolean} `true` when the value overlay took the write.
   */
  function writeValue(
    visualRow: number, prop: string | number, value: unknown, recordRow?: number, source?: string,
  ): boolean {
    if (recordRow === undefined) {
      return datamap.set(visualRow, prop, value, source);
    }

    return datamap.setAtPhysicalRow(recordRow, prop, value, visualRow, source);
  }

  /**
   * Runs `action` inside a structural-change scope that closes on every exit. On a throw the held
   * shifts are dropped rather than written: writing them runs the selection hooks, and one that
   * throws there would replace the error already on its way out.
   *
   * A scope that does not own its count changes (`ownsIndexChange: false`) is for the rows and
   * columns Handsontable appends by itself. It is never stamped, so such an append is not read as an
   * enclosing `alter()`'s own change landing - which, from a `before*` hook, it may land before.
   *
   * @private
   * @param {Function} action The work to run inside the scope.
   * @param {boolean} [ownsIndexChange=true] Whether the count changes `action` makes are its own.
   */
  function runInShiftScope(action: () => void, ownsIndexChange = true) {
    selection.suspendShifts(ownsIndexChange);

    let isCompleted = false;

    try {
      action();
      isCompleted = true;
    } finally {
      selection.resumeShifts(isCompleted);
    }
  }

  /**
   * Writes the changes into the data source, creating the rows and columns a change needs first.
   *
   * @private
   * @param {Array} changes Array in form of [row, prop, oldValue, newValue].
   * @param {Function} [getRecordRow] Returns the physical row of the record a change that waited for its
   *   validator was resolved to, or `undefined` for a change that is written by its visual row. Left out for a
   *   set that captured no record, so a set no validator waited on pays no lookup per change.
   * @param {string} [source] The change source, handed to the value overlay.
   */
  function writeChangesToData(
    changes: CellChange[], getRecordRow?: (change: CellChange) => number | undefined, source?: string,
  ) {
    const run: ReversedCellRun = { op: null };

    for (let i = changes.length - 1; i >= 0; i--) {
      let skipThisChange = false;

      if (changes[i] === null) {
        changes.splice(i, 1);

        continue;
      }

      if ((changes[i][2] === null || changes[i][2] === undefined)
        && (changes[i][3] === null || changes[i][3] === undefined)) {
        continue;
      }

      const recordRow = getRecordRow === undefined ? undefined : getRecordRow(changes[i]);

      if (tableMeta.allowInsertRow && recordRow === undefined) {
        // Create the whole missing range in one call - one index-mapper insert and one hook
        // round instead of one per row. Creating row by row made a paste reaching far below
        // the last row quadratic in the gap size. The loop re-checks the count so a partial
        // creation (e.g. a `maxRows` clamp) is detected and the change is skipped.
        while (changes[i][0] > instance.countRows() - 1) {
          const missingRows = changes[i][0] - (instance.countRows() - 1);
          const {
            delta: numberOfCreatedRows
          } = datamap.createRow(undefined, missingRows, { source: 'auto' });

          if (numberOfCreatedRows === 0) {
            skipThisChange = true;
            break;
          }
        }
      }

      if (instance.dataType === 'array' && (!tableMeta.columns || tableMeta.columns.length === 0) &&
          tableMeta.allowInsertColumn) {
        // `propToCol()` answers `null` for an index that names no column — exactly the case this
        // loop exists to handle — so the prop is the fallback. That reproduces the resolution this
        // loop used before, which fell back the same way. The translation itself must stay: with a
        // trimmed column the prop is a physical index drawn from a wider space than `countCols()`,
        // and comparing it raw would grow columns nobody asked for. Re-read on every pass so a
        // partial creation (a `maxCols` clamp) is seen.
        const targetColumn = () =>
          Number(datamap.propToCol(changes[i][1] as string | number) ?? changes[i][1]);

        while (targetColumn() > instance.countCols() - 1) {
          const missingColumns = targetColumn() - (instance.countCols() - 1);
          const {
            delta: numberOfCreatedColumns
          } = datamap.createCol(undefined, missingColumns, { source: 'auto' });

          if (numberOfCreatedColumns === 0) {
            skipThisChange = true;
            break;
          }
        }
      }

      if (skipThisChange) {
        continue;
      }

      writeChange(changes[i][0], changes[i][1] as string | number, changes[i][3], run, recordRow, source);
    }
  }

  /**
   * Fires `afterChange` for an applied change set, unless the registered cell value layer holds the
   * call back (the PendingChanges plugin fires it on commit instead). A held set goes to the functions
   * `_addHeldChangesListener()` added instead.
   *
   * @param {Array} changes The applied changes.
   * @param {string} source The change source.
   * @fires Hooks#afterChange
   */
  function runAfterChangeUnlessHeld(changes: CellChange[], source: string) {
    const overlay = instance._getValueOverlay();

    // A change set applied while held changes are reported (a listener of the commit's `afterChange` wrote
    // a cell), or while discarded values are told, is a new one, which nobody has heard yet.
    const wasReportingHeldChanges = isReportingHeldChanges;
    const wasNotifyingDiscardedChanges = isNotifyingDiscardedChanges;

    isReportingHeldChanges = false;
    isNotifyingDiscardedChanges = false;

    try {
      if (overlay === null || !overlay.holdChanges(changes, source)) {
        instance.runHooks('afterChange', changes, source);

        return;
      }

      // A cell of a `{ data: null }` column has no property and never reaches the layer: its write is in the
      // data source, and the layer fired its `afterChange` (see `CellValueOverlay#holdChanges()`).
      notifyHeldChanges(changes.filter(change => change[1] !== null && change[1] !== undefined), source);
    } finally {
      isReportingHeldChanges = wasReportingHeldChanges;
      isNotifyingDiscardedChanges = wasNotifyingDiscardedChanges;
    }
  }

  /**
   * Tells the functions `_addHeldChangesListener()` added about changes no `afterChange` call reports, in
   * the order they were added.
   *
   * @param {Array} changes The changes, in the `afterChange` format.
   * @param {string} source The change source.
   */
  function notifyHeldChanges(changes: CellChange[], source: string) {
    if (changes.length > 0) {
      heldChangesListeners.slice().forEach(({ listener }) => listener(changes, source));
    }
  }

  /**
   * Internal function to apply changes. Called after validateChanges.
   *
   * @private
   * @param {Array} changes Array in form of [row, prop, oldValue, newValue].
   * @param {string} source String that identifies how this change will be described in changes array (useful in {@link Hooks#afterChange} or {@link Hooks#beforeChange} callbacks).
   * @param {Function} [getRecordRow] Returns the physical row of the record a waiting change was resolved to.
   * @fires Hooks#beforeChangeRender
   * @fires Hooks#afterChange
   */
  function applyChanges(
    changes: CellChange[], source: string | undefined, getRecordRow?: (change: CellChange) => number | undefined,
  ) {
    // The rows and columns created to fit the changes are not an `alter()`'s own change - see
    // `runInShiftScope()`.
    runInShiftScope(() => writeChangesToData(changes, getRecordRow, source), false);

    const hasChanges = changes.length > 0;
    // The editor manager does not exist yet inside a hook that fires while the grid is being built.
    const activeEditor = editorManager?.getActiveEditor();
    const closeEditorAfterDataChange = activeEditor?._closeAfterDataChange;
    const isOpenedEditorAffectedByChanges = doesChangeAffectOpenedEditor(changes, activeEditor);

    if (hasChanges) {
      grid.adjustRowsAndCols();
      instance.runHooks('beforeChangeRender', changes, source);

      // A listener of `beforeChangeRender`, of the render (`afterRender`), or of `afterChange` can
      // destroy the grid, and nothing after it may read the destroyed instance or its editor.
      if (!instance) {
        return;
      }

      if (activeEditor?.isOpened() && closeEditorAfterDataChange && isOpenedEditorAffectedByChanges) {
        editorManager.closeEditor();
      }

      instance.render();

      if (!instance) {
        return;
      }

      if (
        (activeEditor?.isOpened() && closeEditorAfterDataChange && isOpenedEditorAffectedByChanges) ||
        !activeEditor?.isOpened()
      ) {
        editorManager?.prepareEditor();
      }

      runAfterChangeUnlessHeld(changes, source || 'edit');

      if (!instance) {
        return;
      }

      if (
        activeEditor &&
        activeEditor.refreshValue !== undefined &&
        (!activeEditor.isOpened() || isOpenedEditorAffectedByChanges)
      ) {
        activeEditor.refreshValue();
      }

    } else {
      instance.render();
    }
  }

  /**
   * Creates and returns the CellCoords object.
   *
   * @private
   * @memberof Core#
   * @function _createCellCoords
   * @param {number} row The row index.
   * @param {number} column The column index.
   * @returns {CellCoords}
   */
  this._createCellCoords = function(row: number, column: number): CellCoords {
    const view = instance.view as TableView | undefined;

    // A hook that fires during initialization (`afterLoadData`, `afterHideColumns`) runs before the view
    // exists. The object is the same one the engine builds, so no view is needed to create it.
    if (!view) {
      return new CellCoords(row, column, instance.isRtl());
    }

    return view._wt.createCellCoords(row, column) as CellCoords;
  };

  /**
   * Creates and returns the CellRange object.
   *
   * @private
   * @memberof Core#
   * @function _createCellRange
   * @param {CellCoords} highlight Defines the border around a cell where selection was started and to edit the cell
   *                               when you press Enter. The highlight cannot point to headers (negative values).
   * @param {CellCoords} from Initial coordinates.
   * @param {CellCoords} to Final coordinates.
   * @returns {CellRange}
   */
  this._createCellRange = function(
    highlight: {row: number, col: number}, from: {row: number, col: number}, to: {row: number, col: number}
  ): CellRange {
    const view = instance.view as TableView | undefined;

    const coords = [
      highlight as unknown as CellCoords,
      from as unknown as CellCoords,
      to as unknown as CellCoords,
    ] as const;

    // Same as `_createCellCoords`: no view exists yet inside a hook fired during initialization.
    if (!view) {
      return new CellRange(...coords, instance.isRtl());
    }

    return view._wt.createCellRange(...coords) as CellRange;
  };

  /**
   * Writes a validation result onto the cell's CURRENT stored meta object.
   *
   * The object a validator is given is captured before it runs, and an `updateSettings` clearing the
   * meta cache in that window detaches it - a write on it then reaches nothing. Both directions
   * matter. A failure that never reaches the stored meta leaves the cell unmarked, which is the
   * async half of GitHub issue #7553. A pass that never reaches it leaves behind the `false` that
   * `restoreInvalidCellMetas` re-applied for a cell that was invalid when the clear happened, so a
   * corrected value keeps its red mark - and the same holds for the `allowInvalid: false` cancel
   * path, where the rejected edit is dropped but the cell would stay flagged.
   *
   * The lookup is a peek, so a passing result never materializes a meta object on its own and
   * `_validateCells` keeps its O(invalid cells) retention bound. A failure does materialize, because
   * it has to be rendered. Physical coordinates come off the meta object itself rather than being
   * re-derived from the visual ones, which a row insert or move in the same window would shift.
   *
   * The coordinates are only usable while the grid's structure has not moved. `LazyFactoryMap`
   * re-keys stored meta objects when rows or columns are inserted or removed, but the `row`/`col`
   * fields stamped on those objects are not rewritten - so a pair captured before such a change can
   * name a different cell after it, and writing through would flag a cell the user never touched.
   * `structureVersion` is captured when validation starts; when it has moved, the result is dropped
   * rather than written somewhere it does not belong. The direct write on the captured object still
   * happened, and that object follows the shift on its own.
   *
   * @param {object} cellProperties The cell meta object the validator was handed.
   * @param {boolean} valid The validation result to persist.
   * @param {number} structureVersion The structure version captured when validation started.
   */
  function persistValidationResult(
    cellProperties: Record<string, unknown> & { row?: number, col?: number, visualRow?: number, visualCol?: number },
    valid: boolean,
    structureVersion: number,
    reason?: InvalidReason,
  ) {
    if (metaManager.getStructureVersion() !== structureVersion) {
      return;
    }

    const physicalRow = cellProperties.row;
    const physicalColumn = cellProperties.col;

    // `validateChanges` builds a synthetic object out of the table meta for a change that names no
    // visual column. It has no stored counterpart, so there is nothing to write through to.
    if (!Number.isInteger(physicalRow) || !Number.isInteger(physicalColumn)) {
      return;
    }

    const storedCellProperties = metaManager
      .getCellMetaIfExists(physicalRow as number, physicalColumn as number);

    // Still attached - the caller's direct write already landed on the stored object.
    if (storedCellProperties === cellProperties) {
      return;
    }

    if (storedCellProperties !== undefined) {
      (storedCellProperties as { valid?: boolean }).valid = valid;
      writeInvalidReason(storedCellProperties, reason);
      markCellMetaChanged(storedCellProperties);

    } else if (valid === false) {
      const materializedCellProperties = metaManager.getCellMeta(physicalRow as number, physicalColumn as number, {
        visualRow: cellProperties.visualRow as number,
        visualColumn: cellProperties.visualCol as number,
        skipMetaExtension: true,
      }) as { valid?: boolean };

      materializedCellProperties.valid = valid;
      writeInvalidReason(materializedCellProperties, reason);
      markCellMetaChanged(materializedCellProperties);
    }
  }

  /**
   * Returns the coordinates the answer of a validator call is written and reported at: the call's own cell meta,
   * or, for a meta displaced by `updateData()` (`displacedMetas`), the cell of the call's record, whose row the
   * meta no longer names.
   *
   * @private
   * @param {object} cellProperties The cell meta the validator was handed.
   * @param {object|null} record The tracked record of the call, or `null`.
   * @returns {object}
   */
  function readAnswerMeta<M extends Record<string, unknown> & { visualRow?: number, visualCol?: number }>(
    cellProperties: M,
    record: TrackedRecord | null,
  ): M {
    if (record === null || !displacedMetas.has(cellProperties)) {
      return cellProperties;
    }

    const { physicalRow } = record;

    return {
      ...cellProperties,
      row: physicalRow ?? undefined,
      col: cellProperties.col,
      visualRow: physicalRow === null ? null : instance.toVisualRow(physicalRow),
      visualCol: cellProperties.visualCol,
      hidden: cellProperties.hidden,
    };
  }

  /**
   * Validate a single cell.
   *
   * @memberof Core#
   * @function validateCell
   * @param {string|number} value The value to validate.
   * @param {object} cellProperties The cell meta which corresponds with the value.
   * @param {Function} callback The callback function.
   * @param {string} source The string that identifies source of the validation.
   */
  this.validateCell = function(
    value: unknown,
    cellProperties: Record<string, unknown> & {
      hidden?: boolean, visualCol?: number, visualRow?: number, prop?: string, valid?: boolean, allowInvalid?: boolean
    },
    callback: (valid: boolean) => void,
    source: string
  ) {
    const isChangeCall = isValidatingChange;

    isValidatingChange = false;

    let validator = instance.getCellValidator(cellProperties);

    // the `canBeValidated = false` argument suggests, that the cell passes validation by default.
    /**
     * @private
     * @function done
     * @param {boolean} valid Indicates if the validation was successful.
     * @param {boolean} [canBeValidated=true] Flag which controls the validation process.
     * @param {object} [answerMeta] The coordinates of the cell the answer is for.
     */
    function done(valid: boolean, canBeValidated = true, answerMeta: typeof cellProperties = cellProperties) {
      // Fixes GH#3903
      if (!canBeValidated || cellProperties.hidden === true) {
        callback(valid);

        return;
      }

      const col = answerMeta.visualCol as number;
      const row = answerMeta.visualRow as number;
      const td = instance.getCell(row, col, true);

      if (td && td.nodeName !== 'TH') {
        const renderableRow = instance.rowIndexMapper.getRenderableFromVisualIndex(row)!;
        const renderableColumn = instance.columnIndexMapper.getRenderableFromVisualIndex(col)!;

        instance.view._wt.getSetting('cellRenderer', renderableRow, renderableColumn, td);
      }

      callback(valid);
    }

    if (isRegExp(validator)) {
      validator = regExpValidator(validator as RegExp);
    }

    if (isFunction(validator)) {
      // When the column data accessor is a function, cellProperties.prop holds the accessor
      // function itself — not a usable column reference. Fall back to the visual column index
      // so hook listeners always receive a number or a property string, never a function.
      const getColArg = () => (isFunction(cellProperties.prop) ? cellProperties.visualCol : cellProperties.prop);
      const colArg = getColArg();
      // All captured before `beforeValidate`: a listener of that hook can load other data, and then the
      // answer must neither mark a loaded record nor be taken for the answer to a later call; and it can sort,
      // move or insert rows, and the call then follows the record it was made for, not the one on its row.
      const structureVersion = metaManager.getStructureVersion();
      const loadGeneration = validationLoadGeneration;
      const validatedPhysicalRow = isChangeCall ?
        getPhysicalRowOfExistingRow(cellProperties.visualRow as number) : null;
      const validatedRecord = validatedPhysicalRow === null ? null : recordTracker.track(validatedPhysicalRow);
      const validatedPhysicalColumn = validatedRecord === null ? null : getTrackedPhysicalColumn(cellProperties.prop);
      const validatedColumn: TrackedColumn | null = validatedPhysicalColumn === null ? null :
        columnTracking.tracker.track(validatedPhysicalColumn);

      displacedMetas.delete(cellProperties);

      const releaseMetaStamp = validatedRecord === null ? () => {} :
        waitingMetaStamps.add(validatedRecord, cellProperties, validatedColumn ?? undefined);

      validationCallCounter += 1;

      const validationCallId = validationCallCounter;
      const outerValidationCallId = currentValidationCallId;

      currentValidationCallId = validationCallId;

      try {
        value = instance.runHooks('beforeValidate', value, cellProperties.visualRow, colArg, source);
      } finally {
        currentValidationCallId = outerValidationCallId;
      }

      // A `beforeValidate` listener destroyed the grid. Nothing is recorded yet, so validation ends here.
      if (!instance) {
        return;
      }

      // The validator answers after the call that asked for it has returned. What it and the
      // `afterValidate` listeners write belongs to that call's undo step – or to none, when the call
      // was not recorded – so the answer runs inside the call's operation.
      const hold = operationScope.hold();
      // A call a load already overtook is not counted: the load reset the count, and it would block the
      // sheets bar until a validator of the dropped set answers.
      const isCountedCall = isChangeCall && loadGeneration === validationLoadGeneration;
      let answered = !isCountedCall;
      let isGenerationReleased = !isChangeCall;
      const validatedProp = cellProperties.prop;
      const countAnswer = () => {
        if (!isGenerationReleased) {
          isGenerationReleased = true;

          if (validatedRecord !== null) {
            releaseMetaStamp();
            releaseValidatorGeneration(validatedRecord, validatedProp, loadGeneration);
            recordTracker.release(validatedRecord);

            if (validatedColumn !== null) {
              columnTracking.tracker.release(validatedColumn);
            }
          }
        }

        if (!answered) {
          answered = true;

          if (loadGeneration === validationLoadGeneration) {
            pendingValidatorAnswers -= 1;
          }
        }
      };

      if (validatedRecord !== null) {
        recordValidatorGeneration(validatedRecord, validatedProp, loadGeneration);
      }

      if (isCountedCall) {
        pendingValidatorAnswers += 1;
      }

      // To provide consistent behavior, validation should be always asynchronous
      instance._registerMicrotask(() => {
        const previousRunningGeneration = runningValidatorLoadGeneration;
        const previousRunningMeta = runningValidatorMeta;

        runningValidatorLoadGeneration = loadGeneration;
        runningValidatorMeta = cellProperties;
        validatorAnswerDepth += 1;

        try {
          hold.resume(() => validator.call(cellProperties, value, (valid: boolean, message?: ValidationMessage) => {
            if (!instance) {
              countAnswer();
              hold.release();

              return;
            }

            validatorAnswerDepth += 1;

            try {
              hold.resume(() => {
                const answerMeta = readAnswerMeta(cellProperties, validatedRecord);

                valid = instance
                  .runHooks('afterValidate', valid, value, answerMeta.visualRow, getColArg(), source);

                // Every call into user code can destroy the grid (an `afterValidate` listener here, the
                // callback in `done()` below), and nothing after it may read the destroyed instance.
                if (!instance) {
                  return;
                }

                const reason = valid ? undefined : resolveValidationMessage(message, value, cellProperties);

                if (answerMeta === cellProperties) {
                  cellProperties.valid = valid;
                  writeInvalidReason(cellProperties, reason);
                  markCellMetaChanged(cellProperties);
                }

                persistValidationResult(answerMeta, valid, structureVersion, reason);
                countAnswer();

                done(valid, true, answerMeta);

                if (!instance) {
                  return;
                }

                const wasAnsweringStaleValidation = isAnsweringStaleValidation;
                const answeringOuterCallId = currentValidationCallId;

                isAnsweringStaleValidation = loadGeneration !== validationLoadGeneration;
                currentValidationCallId = validationCallId;

                try {
                  instance.runHooks(
                    'postAfterValidate', valid, value, answerMeta.visualRow, getColArg(), source, reason
                  );
                } finally {
                  isAnsweringStaleValidation = wasAnsweringStaleValidation;
                  currentValidationCallId = answeringOuterCallId;
                }
              });
            } finally {
              countAnswer();
              hold.release();
              leaveValidatorAnswer();
            }
          }));
        } catch (error) {
          countAnswer();
          hold.release();
          throw error;
        } finally {
          runningValidatorLoadGeneration = previousRunningGeneration;
          runningValidatorMeta = previousRunningMeta;
          leaveValidatorAnswer();
        }
      });

    } else {
      // resolve callback even if validator function was not found. Nothing here is recorded (the `valid`
      // flag is never journaled), so the call's step is not held for it: a Formulas grid validates the
      // dependents of every edit, and a hold would record each edit a tick late.
      instance._registerMicrotask(() => {
        cellProperties.valid = true;
        writeInvalidReason(cellProperties, undefined);
        markCellMetaChanged(cellProperties);
        done(cellProperties.valid, false);
      });
    }
  };

  /**
   * @ignore
   * @param {number} row The visual row index.
   * @param {string|number|Function} propOrCol The visual prop, the column index, or a `columns[].data`
   *   accessor function.
   * @param {*} value The cell value.
   * @returns {Array}
   */
  function setDataInputToArray<TProp extends string | number | ColumnDataGetterSetterFunction = string | number>(
    row: number | Array<[number, TProp, unknown]>, propOrCol: TProp, value: unknown
  ): Array<[number, TProp, unknown]> {
    if (Array.isArray(row)) { // it's an array of changes
      return row;
    }

    return [[row, propOrCol, value]];
  }

  /**
   * Returns the source the operation of a data setter records. The array form takes its source as
   * the second argument, where the single-cell form takes the column. A call with no source records
   * `fallback` – `'edit'` for the setters whose `beforeChange` reports it.
   *
   * @ignore
   * @param {number|Array} row The row index, or the array of changes.
   * @param {*} propOrCol The column or the prop, or the source in the array form.
   * @param {string} [source] The source the call passed.
   * @param {string} [fallback] The source of a call that passed none.
   * @returns {string|undefined}
   */
  function readOperationSource(
    row: unknown, propOrCol: unknown, source: string | undefined, fallback?: string,
  ): string | undefined {
    const passedSource = !source && typeof row === 'object' && typeof propOrCol === 'string' ? propOrCol : source;

    return passedSource || fallback;
  }

  /**
   * Process changes prepared for applying to the dataset (unifying list of changes, closing an editor - when needed,
   * calling a hook).
   *
   * @private
   * @param {Array} changes Array of changes in format `[[row, col, value],...]`.
   * @param {string} [source] String that identifies how this change will be described in the changes array (useful in afterChange or beforeChange callback). Set to 'edit' if left empty.
   * @returns {Array} List of changes finally applied to the dataset.
   */
  function processChanges(changes: Array<CellChange | null>, source: string | undefined): CellChange[] {
    const openedEditor = instance.getActiveEditor();
    // Read before the hook, which can replace a change with `null`, and only while an editor is open: a
    // paste or a fill writes with none, and must not pay for a copy of its changes.
    const writesEditedCell = openedEditor?.isOpened()
      ? hasChangeForCell(changes.filter((change): change is CellChange => change !== null), openedEditor.row!,
        openedEditor.prop!)
      : true;
    const beforeChangeResult = instance.runHooks('beforeChange', changes, source || 'edit');

    // A `beforeChange` listener destroyed the grid, so nothing is left to apply the changes to.
    if (!instance) {
      return [];
    }

    // The `beforeChange` hook could add a `null` for purpose of canceling some dataset's change.
    const filteredChanges = changes.filter((change): change is CellChange => change !== null);

    if (beforeChangeResult === false || filteredChanges.length === 0) {
      // An open editor is canceled only when the vetoed call wrote its own cell: a vetoed write to another
      // cell (an application's background update) must not throw away what the user is typing.
      if (writesEditedCell) {
        instance.getActiveEditor()?.cancelChanges();
      }

      return [];
    }

    for (let i = filteredChanges.length - 1; i >= 0; i--) {
      const [row, prop, , newValue] = filteredChanges[i];
      // Falls back to the prop for a column auto column growth has not created yet — see the same
      // resolution in `validateChanges()`.
      const visualColumn = datamap.propToCol(prop as string | number) ?? prop;
      let cellProperties;

      if (Number.isInteger(visualColumn)) {
        // The transient read keeps a bulk change set (paste, fill, checkbox toggle over a large
        // selection) from permanently materializing one meta object per changed cell - the meta
        // is only read here (`valueSetter`).
        cellProperties = getCellMetaOfChange(row, visualColumn as number);
      } else {
        // If there's no requested visual column, we can use the table meta as the cell properties
        cellProperties = { ...Object.getPrototypeOf(tableMeta) as Record<string, unknown>, ...tableMeta };
      }

      filteredChanges[i][3] = getValueSetterValue(newValue, cellProperties, source);
    }

    return filteredChanges;
  }

  /**
   * @description
   * Set new value to a cell. To change many cells at once (recommended way), pass an array of `changes` in format
   * `[[row, col, value],...]` as the first argument.
   *
   * Writing past the last column creates the missing columns only where the grid can create them: an
   * array-of-arrays [`data`](@/api/options.md#data) source with no [`columns`](@/api/options.md#columns) option and
   * [`allowInsertColumn`](@/api/options.md#allowinsertcolumn) left on. With an array data source that cannot grow,
   * the value is still written to the matching array index, so
   * [`getSourceData()`](@/api/core.md#getsourcedata) returns it while the grid never displays it.
   *
   * On an **object** data source – including one whose [`dataSchema`](@/api/options.md#dataschema) is a function –
   * that write is **deprecated as of 19.0.0** and will be ignored from 20.0.0 on: the value cannot become a column
   * there, so it only adds a property the schema never declared. A one-time console warning says so. To write a
   * field the grid shows no column for, address it by property name with
   * [`setDataAtRowProp()`](@/api/core.md#setdataatrowprop) instead. A grid that declares no columns at all is
   * exempt – there every index is past the last column, and writing is how an empty dataset gets bootstrapped.
   *
   * Avoid calling this method unconditionally from inside a [`renderer`](@/api/options.md#renderer) function.
   * Changing a cell's data triggers Handsontable to re-render, which can re-invoke the same renderer and create an
   * infinite loop. If you need to update data from within a renderer, guard the call (for example, skip it when the
   * new value already equals the current one), or, preferably, perform the update in a data-change hook such as
   * {@link Hooks#afterChange} and keep the renderer display-only.
   *
   * @memberof Core#
   * @function setDataAtCell
   * @param {number|Array} row Visual row index or array of changes in format `[[row, col, value],...]`.
   * @param {number} [column] Visual column index.
   * @param {string} [value] New value.
   * @param {string} [source] String that identifies how this change will be described in the changes array (useful in {@link Hooks#afterChange} or {@link Hooks#beforeChange} callbacks). Set to 'edit' if left empty.
   * @fires Hooks#beforeChange
   * @fires Hooks#afterChange
   */
  this.setDataAtCell = function(
    row: number | Array<[number, string | number, unknown]>, column: number | string, value: string, source?: string
  ) {
    const operationSource = readOperationSource(row, column, source, 'edit');

    operationScope.run('change', operationSource, () => setDataAtCell.call(this, row, column, value, source));
  };

  /**
   * Tells whether a write by visual coordinates has no row to land on yet, and warns when it has not.
   *
   * Inside `afterHideColumns` and `afterHideRows` at init the source data is loaded but the grid has no
   * visual row yet, so a write would see every row as past the end and append a record.
   *
   * @param {string} methodName The public method that was called.
   * @returns {boolean} `true` when the write must be skipped.
   */
  const isWriteBeforeRowsExist = (methodName: string): boolean => {
    if (instance.view || instance.countRows() > 0 || instance.countSourceRows() === 0) {
      return false;
    }

    warn(`\`${methodName}()\` writes nothing while Handsontable initializes and the grid has no rows yet, ` +
      'as inside `afterHideColumns`. Write in `afterInit`, or use `setSourceDataAtCell()`.');

    return true;
  };

  /**
   * The body of `setDataAtCell`, run inside its operation.
   *
   * @param {number|Array} row Visual row index or array of changes in format `[[row, col, value],...]`.
   * @param {number} [column] Visual column index.
   * @param {string} [value] New value.
   * @param {string} [source] String that identifies how this change will be described in the changes array.
   */
  function setDataAtCell(
    this: HotInstance,
    row: number | Array<[number, string | number, unknown]>, column: number | string, value: string, source?: string
  ) {
    if (isWriteBeforeRowsExist('setDataAtCell')) {
      return;
    }

    const input = setDataInputToArray(row, column, value);
    const changes: CellChange[] = [];
    const changeSource = !source && typeof row === 'object' ? column as string : source;
    let i;
    let ilen;
    let prop;
    let writesPastLastColumn = false;

    for (i = 0, ilen = input.length; i < ilen; i++) {
      const [visualRow, visualColumn, newValue] = input[i];

      if (visualColumn === null && isValidatorCorrection(changeSource)) {
        continue;
      }

      const visualColumnIndex = getSetDataAtCellColumn(input[i]);

      if (visualColumnIndex >= this.countCols()) {
        // No column exists at this index, and on an object-rowed data source none ever can -
        // `applyChanges()` creates one only when `dataType === 'array'`, no `columns` option is set
        // and `allowInsertColumn` is on, so `createCol()` is never reached here. (Not to be read as
        // `isColumnModificationAllowed()`: that tests `'object'` only, so it returns `true` for a
        // function `dataSchema`.) The index then travels on as the property name, so
        // `dataMap.set()` mints a positional key on a row whose other fields are named:
        // `{ 2: 'x', id: 1 }` (#5409). No column renders it, yet it reaches every consumer that
        // serializes the row. Deprecated in 19.0.0; the write is skipped from 20.0.0 on. The rule, and why it
        // reads `!== 'array'` and exempts a grid with no columns, is in `utils/pastLastColumn.ts`.
        // The warning waits for `beforeChange`, see below.
        writesPastLastColumn ||= isSkippedPastLastColumn(instance.dataType, this.countCols(), visualColumnIndex);
        prop = visualColumnIndex;

      } else {
        // A negative index names no column and keeps travelling on as the index, the way it
        // always has. An unbound column keeps its `null` property, so the write does not land on
        // a neighbour's source field.
        prop = colToPropOrIndex(instance, visualColumnIndex) as string | number;
      }

      if (isUnplacedCorrection(visualRow, changeSource)) {
        foldUnplacedCorrection(prop, newValue, changeSource);

        continue;
      }

      changes.push([
        visualRow,
        prop,
        dataSource.getAtCell(this.toPhysicalRow(visualRow), visualColumn),
        newValue,
      ]);
    }

    // Every requested change was skipped above, so there is nothing left to report or apply.
    // Falling through would run `processChanges([])`, which cancels the active editor - discarding
    // a value the user is still typing in an unrelated cell - and then render for no work. An
    // empty `input` keeps its previous path, so `setDataAtCell([])` behaves as it always has.
    // `afterSetDataAtCell` still fires, because it is documented to fire for every call.
    if (input.length > 0 && changes.length === 0) {
      instance.runHooks('afterSetDataAtCell', [], changeSource);

      return;
    }

    const loadGeneration = getChangeLoadGeneration(changeSource, changes);
    const processedChanges = processChanges(changes, changeSource);

    // The deprecation warning says the value lands on a property named after the column index, so it
    // is decided by what `beforeChange` left: a listener that drops such a change, vetoes the call
    // or redirects it to a named field (the #5409 workarounds) is told nothing, and one that
    // replaces the entry with another past the last column still is. A numeric property that a
    // column declares (`columns: [{ data: 5 }]`) resolves to that column and does not count.
    if (writesPastLastColumn && processedChanges.some(([, changeProp]) => Number.isInteger(changeProp) &&
        isSkippedPastLastColumn(instance.dataType, this.countCols(), changeProp as number) &&
        datamap.propToCol(changeProp as number) === null)) {
      deprecatedWarnOnce('Core.setDataAtCell.pastLastColumnOnObjectData',
        'Writing past the last column of an object data source is deprecated and will be ' +
        'ignored in Handsontable 20.0.0. The value currently lands on a property named after ' +
        'the column index, which no column can display. Use `setDataAtRowProp()` to write a ' +
        'field the grid shows no column for.');
    }

    // `beforeChange` and `afterSetDataAtCell` listeners can destroy the grid, and nothing after them
    // may read the destroyed instance.
    if (!instance) {
      return;
    }

    instance.runHooks('afterSetDataAtCell', processedChanges, changeSource);

    if (!instance) {
      return;
    }

    validateAndApplyChanges(processedChanges, changeSource, loadGeneration);
  }

  /**
   * Validates the changes and applies the ones that pass. An asynchronous validator answers after the
   * operation that made the change has returned, so the operation's transaction is held until the
   * changes land – they are part of the same user action. `validateChanges` calls back once every
   * validator has answered, including when every change is rejected; when it throws before that (a
   * `beforeValidate` listener that throws), it never calls back and the hold is released here.
   *
   * The changes address the data the grid held when they were made. When a `loadData()` replaces that
   * data before the last validator answers, the changes are dropped: written now, they would land in
   * the loaded rows at the same coordinates, which usually hold other records. The generation is read
   * by the caller before `beforeChange`, so a load from a listener of the write's own hooks drops the
   * set too, and a validator's correction carries the generation of the validation that wrote it
   * (`getChangeLoadGeneration()`). The validation hooks still fire for them, `afterChange` does not. `updateData()` does not count as a replacement,
   * because the wrappers call it with the same records in a new array, often while an edit is waiting.
   * The functions `_addDroppedChangesListener()` added are told about a dropped set, in the order they
   * were added, with the same array the other change hooks received and the changes a validator rejected
   * under `allowInvalid: false`, which were taken out of that array.
   *
   * @param {Array} changes The processed changes.
   * @param {string} [source] The change source.
   * @param {number} loadGeneration The `validationLoadGeneration` the changes were made against.
   */
  function validateAndApplyChanges(changes: CellChange[], source: string | undefined, loadGeneration: number) {
    const hold = operationScope.hold();
    const records = createWaitingChangeRecords(
      recordTracker, recordReader, getPhysicalRowOfExistingRow, waitingChangeRecords, observeRowShifts,
      columnTracking,
    );

    if (loadGeneration === validationLoadGeneration) {
      waitingChangeSets.set(changes, { source, records });
    }

    try {
      validateChanges(changes, source, loadGeneration, records, (rejectedChanges, removedChanges) => {
        waitingChangeSets.delete(changes);

        try {
          if (loadGeneration === validationLoadGeneration) {
            const getRecordRow = records.hasRecords() ?
              (change: CellChange) => records.getSettledPhysicalRow(change) : undefined;

            hold.resume(() => applyChanges(changes, source, getRecordRow));

            if (removedChanges.length > 0 && instance) {
              droppedChangesListeners.slice().forEach(listener => listener(removedChanges, source, []));
            }
          } else {
            droppedChangesListeners.slice().forEach(listener => listener(changes, source, rejectedChanges));
          }
        } finally {
          records.release();
          hold.release();
        }
      });
    } catch (error) {
      waitingChangeSets.delete(changes);
      records.release();
      hold.release();
      throw error;
    }
  }

  /**
   * Returns the physical row of a visual row that exists, or `null` for a row past the last one, which a write
   * creates and which therefore has no record to follow.
   *
   * @param {number} visualRow The visual row index.
   * @returns {number|null}
   */
  function getPhysicalRowOfExistingRow(visualRow: number): number | null {
    return visualRow >= 0 && visualRow < instance.countRows() ? instance.toPhysicalRow(visualRow) : null;
  }

  /**
   * @description
   * Set new value to a cell. To change many cells at once (recommended way), pass an array of `changes` in format
   * `[[row, prop, value],...]` as the first argument.
   *
   * @memberof Core#
   * @function setDataAtRowProp
   * @param {number|Array} row Visual row index or array of changes in format `[[row, prop, value], ...]`.
   * @param {string} prop Property name or the source string (e.g. `'first.name'` or `'0'`).
   * @param {string} value Value to be set.
   * @param {string} [source] String that identifies how this change will be described in changes array (useful in {@link Hooks#afterChange} or {@link Hooks#beforeChange} callbacks).
   * @fires Hooks#beforeChange
   * @fires Hooks#afterChange
   */
  this.setDataAtRowProp = function(
    row: number | Array<[number, string | number, unknown]>, prop: string | number, value: string, source?: string
  ) {
    const operationSource = readOperationSource(row, prop, source, 'edit');

    operationScope.run('change', operationSource, () => setDataAtRowProp.call(this, row, prop, value, source));
  };

  /**
   * The body of `setDataAtRowProp`, run inside its operation.
   *
   * @param {number|Array} row Visual row index or array of changes in format `[[row, prop, value], ...]`.
   * @param {string} prop Property name or the source string.
   * @param {string} value Value to be set.
   * @param {string} [source] String that identifies how this change will be described in changes array.
   */
  function setDataAtRowProp(
    this: HotInstance,
    row: number | Array<[number, string | number, unknown]>, prop: string | number, value: string, source?: string
  ) {
    if (isWriteBeforeRowsExist('setDataAtRowProp')) {
      return;
    }

    const input = setDataInputToArray(row, prop, value);
    const changes: CellChange[] = [];
    // TODO: I don't think `prop` should be used as `changeSource` here, but removing it would be a breaking change.
    // We should remove it with the next major release.
    const changeSource = !source && typeof row === 'object' ? prop as string : source;
    let i;
    let ilen;

    for (i = 0, ilen = input.length; i < ilen; i++) {
      const [visualRow, inputProp, newValue] = input[i];

      if (isRemovedColumnCorrection(inputProp, changeSource)) {
        continue;
      }

      if (isUnplacedCorrection(visualRow, changeSource)) {
        foldUnplacedCorrection(inputProp, newValue, changeSource);

        continue;
      }

      changes.push([
        visualRow,
        inputProp,
        // The input is a prop, so it is read back as one. Routing it through `getAtCell()` would
        // resolve it as a visual column index and read another column whenever the two differ.
        dataSource.getAtCellByProp(this.toPhysicalRow(visualRow), inputProp as string | number),
        newValue,
      ]);
    }

    // Every requested change was a correction folded above, so there is nothing left to report or apply, the same
    // as for `setDataAtCell()`.
    if (input.length > 0 && changes.length === 0) {
      instance.runHooks('afterSetDataAtRowProp', [], changeSource);

      return;
    }

    const loadGeneration = getChangeLoadGeneration(changeSource, changes);
    const processedChanges = processChanges(changes, changeSource);

    // `beforeChange` and `afterSetDataAtRowProp` listeners can destroy the grid, and nothing after
    // them may read the destroyed instance.
    if (!instance) {
      return;
    }

    instance.runHooks('afterSetDataAtRowProp', processedChanges, changeSource);

    if (!instance) {
      return;
    }

    validateAndApplyChanges(processedChanges, changeSource, loadGeneration);
  }

  /**
   * Listen to the keyboard input on document body. This allows Handsontable to capture keyboard events and respond
   * in the right way.
   *
   * @memberof Core#
   * @function listen
   * @fires Hooks#afterListen
   */
  this.listen = function() {
    // `destroy()` takes the instance out of the registry before it destroys the plugins, and a plugin
    // that hands the keyboard back while it tears down must not take it from another grid.
    if (instance && !instance.isListening() && foreignHotInstances.has(instance.guid)) {
      foreignHotInstances.forEach((foreignHot) => {
        if (instance !== foreignHot) {
          foreignHot.unlisten();
        }
      });

      activeGuid = instance.guid;
      instance.runHooks('afterListen');
    }
  };

  /**
   * Stop listening to keyboard input on the document body. Calling this method makes the Handsontable inactive for
   * any keyboard events.
   *
   * @memberof Core#
   * @function unlisten
   */
  this.unlisten = function() {
    if (this.isListening()) {
      activeGuid = null;
      instance.runHooks('afterUnlisten');
    }
  };

  /**
   * Returns `true` if the current Handsontable instance is listening to keyboard input on document body.
   *
   * @memberof Core#
   * @function isListening
   * @returns {boolean} `true` if the instance is listening, `false` otherwise.
   */
  this.isListening = function() {
    return activeGuid === instance.guid;
  };

  /**
   * Destroys the current editor, render the table and prepares the editor of the newly selected cell.
   *
   * @memberof Core#
   * @function destroyEditor
   * @param {boolean} [revertOriginal=false] If `true`, the previous value will be restored. Otherwise, the edited value will be saved.
   * @param {boolean} [prepareEditorIfNeeded=true] If `true`, the editor under the selected cell will be prepared to open.
   */
  this.destroyEditor = function(revertOriginal = false, prepareEditorIfNeeded = true) {
    editorManager.closeEditor(revertOriginal);

    // Closing the editor saves it, and a listener of the save can destroy the grid.
    if (!instance) {
      return;
    }

    instance.view.render();

    // An `afterRender` listener can destroy the grid.
    if (!instance) {
      return;
    }

    if (prepareEditorIfNeeded && selection.isSelected()) {
      editorManager.prepareEditor();
    }
  };

  /**
   * Populates cells at position with 2D input array (e.g. `[[1, 2], [3, 4]]`). Use `endRow`, `endCol` when you
   * want to cut input when a certain row is reached.
   *
   * The `populateFromArray()` method can't change [`readOnly`](@/api/options.md#readonly) cells.
   *
   * Optional `method` argument has the same effect as pasteMode option (see {@link Options#pasteMode}).
   *
   * @memberof Core#
   * @function populateFromArray
   * @param {number} row Start visual row index.
   * @param {number} column Start visual column index.
   * @param {Array} input 2d array.
   * @param {number} [endRow] End visual row index (use when you want to cut input when certain row is reached).
   * @param {number} [endCol] End visual column index (use when you want to cut input when certain column is reached).
   * @param {string} [source=populateFromArray] Used to identify this call in the resulting events (beforeChange, afterChange).
   * @param {string} [method=overwrite] Populate method, possible values: `'shift_down'`, `'shift_right'`, `'overwrite'`.
   * The `input` rows may differ in length. The widest row sets the width of the populated area, and
   * a shorter row fills the positions it does not reach with the empty-cell value (`null`).
   * @returns {object|undefined} Ending td in pasted area (only if any cell was changed).
   */
  this.populateFromArray = function(
    row: number, column: number, input: Array<Array<unknown>>, endRow: number | null | undefined,
    endCol: number | null | undefined, source?: string, method?: string
  ) {
    if (!(typeof input === 'object' && typeof input[0] === 'object')) {
      throwWithCause('populateFromArray parameter `input` must be an array of arrays'); // API changed in 0.9-beta2, let's check if you use it correctly
    }

    const c = typeof endRow === 'number' ? instance._createCellCoords(endRow, endCol as number | null) : undefined;

    return operationScope.run('change', source ?? 'populateFromArray', () => {
      return grid.populateFromArray(instance._createCellCoords(row, column), input, c, source, method);
    });
  };

  /**
   * Deprecated. Adds/removes data from the column. This method works the same as Array.splice for arrays.
   *
   * @memberof Core#
   * @function spliceCol
   * @deprecated Since 19.0.0. Handsontable no longer uses this method internally and it duplicates
   * `populateFromArray()`, so it will be removed in 20.0.0. Change the data yourself and write it
   * back with {@link Core#populateFromArray}, or use {@link Core#alter} with `insert_col` and
   * `remove_col` to add or remove columns.
   * @param {number} column Index of the column in which do you want to do splice.
   * @param {number} index Index at which to start changing the array. If negative, will begin that many elements from the end.
   * @param {number} amount An integer indicating the number of old array elements to remove. If amount is 0, no elements are removed.
   * @param {...number} [elements] The elements to add to the array. If you don't specify any elements, spliceCol simply removes elements from the array.
   * @returns {Array} Returns removed portion of columns.
   */
  this.spliceCol = function(column: number, index: number, amount: number, ...elements: unknown[]) {
    deprecatedWarnOnce('Core.spliceCol',
      'The `spliceCol()` method is deprecated and will be removed in Handsontable 20.0.0. ' +
      'Change the data yourself and write it back with `populateFromArray()`, or use `alter()` ' +
      'with `insert_col`/`remove_col`.');

    return datamap.spliceCol(column, index, amount, ...elements);
  };

  /**
   * Deprecated. Adds/removes data from the row. This method works the same as Array.splice for arrays.
   *
   * @memberof Core#
   * @function spliceRow
   * @deprecated Since 19.0.0. Handsontable no longer uses this method internally and it duplicates
   * `populateFromArray()`, so it will be removed in 20.0.0. Change the data yourself and write it
   * back with {@link Core#populateFromArray}, or use {@link Core#alter} with `insert_row` and
   * `remove_row` to add or remove rows.
   * @param {number} row Index of column in which do you want to do splice.
   * @param {number} index Index at which to start changing the array. If negative, will begin that many elements from the end.
   * @param {number} amount An integer indicating the number of old array elements to remove. If amount is 0, no elements are removed.
   * @param {...number} [elements] The elements to add to the array. If you don't specify any elements, spliceCol simply removes elements from the array.
   * @returns {Array} Returns removed portion of rows.
   */
  this.spliceRow = function(row: number, index: number, amount: number, ...elements: unknown[]) {
    deprecatedWarnOnce('Core.spliceRow',
      'The `spliceRow()` method is deprecated and will be removed in Handsontable 20.0.0. ' +
      'Change the data yourself and write it back with `populateFromArray()`, or use `alter()` ' +
      'with `insert_row`/`remove_row`.');

    return datamap.spliceRow(row, index, amount, ...elements);
  };

  /**
   * Returns indexes of the currently selected cells as an array of arrays `[[startRow, startCol, endRow, endCol],...]`.
   *
   * Start row and start column are the coordinates of the active cell (where the selection was started).
   *
   * The version 0.36.0 adds a non-consecutive selection feature. Since this version, the method returns an array of arrays.
   * Additionally to collect the coordinates of the currently selected area (as it was previously done by the method)
   * you need to use `getSelectedLast` method.
   *
   * @memberof Core#
   * @function getSelected
   * @returns {Array[]|undefined} An array of arrays of the selection's coordinates.
   */
  this.getSelected = function() { // https://github.com/handsontable/handsontable/issues/44  //cjl
    if (selection.isSelected()) {
      return arrayMap(
        selection.getSelectedRange().ranges,
        ({ from, to }) => [from.row as number, from.col as number, to.row as number, to.col as number]
      );
    }
  };

  /**
   * Returns the last coordinates applied to the table as a an array `[startRow, startCol, endRow, endCol]`.
   *
   * @since 0.36.0
   * @memberof Core#
   * @function getSelectedLast
   * @returns {Array|undefined} An array of the selection's coordinates.
   */
  this.getSelectedLast = function() {
    const selected = instance.getSelected() as number[][] | undefined;
    let result: number[] | undefined;

    if (selected && selected.length > 0) {
      result = selected[selected.length - 1];
    }

    return result;
  };

  /**
   * Returns the range coordinates of the active selection layer as an array. Active selection layer is the layer that
   * has visible focus highlight.
   *
   * @memberof Core#
   * @function getSelectedActive
   * @since 16.1.0
   * @returns {number[]|undefined} Selected range as an array of coordinates or `undefined` if there is no selection.
   */
  this.getSelectedActive = function() {
    const activeRange = instance.getSelectedRangeActive();

    if (!activeRange) {
      return;
    }

    const { from, to } = activeRange as CellRange;

    return [from.row as number, from.col as number, to.row as number, to.col as number];
  };

  /**
   * Returns the current selection as an array of CellRange objects.
   *
   * The version 0.36.0 adds a non-consecutive selection feature. Since this version, the method returns an array of arrays.
   * Additionally to collect the coordinates of the active selected area (as it was previously done by the method)
   * you need to use `getSelectedRangeActive()` method.
   *
   * @memberof Core#
   * @function getSelectedRange
   * @returns {CellRange[]|undefined} Selected range object or `undefined` if there is no selection.
   */
  this.getSelectedRange = function() { // https://github.com/handsontable/handsontable/issues/44  //cjl
    if (selection.isSelected()) {
      return Array.from(selection.getSelectedRange());
    }
  };

  /**
   * Returns the last coordinates applied to the table as a CellRange object.
   *
   * @memberof Core#
   * @function getSelectedRangeLast
   * @since 0.36.0
   * @returns {CellRange|undefined} Selected range object or `undefined` if there is no selection.
   */
  this.getSelectedRangeLast = function() {
    const selectedRange = instance.getSelectedRange() as CellRange[] | undefined;
    let result: CellRange | undefined;

    if (selectedRange && selectedRange.length > 0) {
      result = selectedRange[selectedRange.length - 1];
    }

    return result;
  };

  /**
   * Returns the range coordinates of the active selection layer. Active selection layer is the layer that
   * has visible focus highlight.
   *
   * @memberof Core#
   * @function getSelectedRangeActive
   * @since 16.1.0
   * @returns {CellRange|undefined} Selected range object or `undefined` if there is no selection.
   */
  this.getSelectedRangeActive = function() {
    return selection.getActiveSelectedRange();
  };

  /**
   * Returns the index of the active selection layer. Active selection layer is the layer that
   * has visible focus highlight.
   *
   * @memberof Core#
   * @function getActiveSelectionLayerIndex
   * @since 16.1.0
   * @returns {number} The index of the active selection layer. `0` to `N` where `0` is the last (oldest) layer and `N` is the first (newest) layer.
   */
  this.getActiveSelectionLayerIndex = function() {
    return selection.getActiveSelectionLayerIndex();
  };

  /**
   * Collects "empty this cell" changes for a rectangular range of cells, skipping read-only ones.
   * The passed coordinates are clamped to the grid, so header coordinates (negative values) and
   * corners that reach past the last row or column are safe to pass.
   *
   * @param {Array[]} changes The array that the collected changes are pushed into.
   * @param {number} startRow The visual row index the range starts at.
   * @param {number} endRow The visual row index the range ends at.
   * @param {number} startColumn The visual column index the range starts at.
   * @param {number} endColumn The visual column index the range ends at.
   * @returns {void}
   */
  const collectEmptyCellChanges = (
    changes: Array<[number, number, unknown]>,
    startRow: number,
    endRow: number,
    startColumn: number,
    endColumn: number,
  ) => {
    const fromRow = Math.max(startRow, 0);
    const toRow = Math.min(endRow, instance.countRows() - 1);
    const fromColumn = Math.max(startColumn, 0);
    const toColumn = Math.min(endColumn, instance.countCols() - 1);

    if (fromRow > toRow || fromColumn > toColumn) {
      return;
    }

    rangeEach(fromRow, toRow, (row) => {
      rangeEach(fromColumn, toColumn, (column) => {
        // The transient read keeps clearing a large range from permanently materializing
        // one meta object per cell - only `readOnly` is read here.
        if (!instance.getCellMetaTransient(row, column).readOnly) {
          changes.push([row, column, null]);
        }
      });
    });
  };

  /**
   * Erases content from cells that have been selected in the table.
   *
   * @memberof Core#
   * @function emptySelectedCells
   * @param {string} [source] String that identifies how this change will be described in the changes array (useful in {@link Hooks#afterChange} or {@link Hooks#beforeChange} callbacks). Set to 'edit' if left empty.
   * @since 0.36.0
   * @fires Hooks#beforeChange
   * @fires Hooks#afterChange
   */
  this.emptySelectedCells = function(source: string) {
    if (!selection.isSelected() || this.countRows() === 0 || this.countCols() === 0) {
      return;
    }

    const changes: Array<[number, number, unknown]> = [];

    arrayEach(selection.getSelectedRange(), (cellRange: CellRange) => {
      if (cellRange.isSingleHeader()) {
        return;
      }

      const topStart = cellRange.getTopStartCorner();
      const bottomEnd = cellRange.getBottomEndCorner();

      collectEmptyCellChanges(changes, topStart.row!, bottomEnd.row!, topStart.col!, bottomEnd.col!);
    });

    if (changes.length > 0) {
      this.setDataAtCell(changes, source);
    }
  };

  /**
   * Checks if the table rendering process was suspended. See explanation in {@link Core#suspendRender}.
   *
   * @memberof Core#
   * @function isRenderSuspended
   * @since 8.3.0
   * @returns {boolean}
   */
  this.isRenderSuspended = function(this: HotInstance & CoreInternals) {
    return this.renderSuspendedCounter > 0;
  };

  /**
   * Suspends the rendering process. It's helpful to wrap the table render
   * cycles triggered by API calls or UI actions (or both) and call the "render"
   * once in the end. As a result, it improves the performance of wrapped operations.
   * When the table is in the suspend state, most operations will have no visual
   * effect until the rendering state is resumed. Resuming the state automatically
   * invokes the table rendering. To make sure that after executing all operations,
   * the table will be rendered, it's highly recommended to use the {@link Core#batchRender}
   * method or {@link Core#batch}, which additionally aggregates the logic execution
   * that happens behind the table.
   *
   * The method is intended to be used by advanced users. Suspending the rendering
   * process could cause visual glitches when wrongly implemented.
   *
   * Every [`suspendRender()`](@/api/core.md#suspendrender) call needs to correspond with one [`resumeRender()`](@/api/core.md#resumerender) call.
   * For example, if you call [`suspendRender()`](@/api/core.md#suspendrender) 5 times, you need to call [`resumeRender()`](@/api/core.md#resumerender) 5 times as well.
   *
   * @memberof Core#
   * @function suspendRender
   * @since 8.3.0
   * @example
   * ```js
   * hot.suspendRender();
   * hot.alter('insert_row_above', 5, 45);
   * hot.alter('insert_col_start', 10, 40);
   * hot.setDataAtCell(1, 1, 'John');
   * hot.setDataAtCell(2, 2, 'Mark');
   * hot.setDataAtCell(3, 3, 'Ann');
   * hot.setDataAtCell(4, 4, 'Sophia');
   * hot.setDataAtCell(5, 5, 'Mia');
   * hot.selectCell(0, 0);
   * hot.resumeRender(); // It re-renders the table internally
   * ```
   */
  this.suspendRender = function(this: HotInstance & CoreInternals) {
    this.renderSuspendedCounter += 1;
  };

  /**
   * Resumes the rendering process. In combination with the {@link Core#suspendRender}
   * method it allows aggregating the table render cycles triggered by API calls or UI
   * actions (or both) and calls the "render" once in the end. When the table is in
   * the suspend state, most operations will have no visual effect until the rendering
   * state is resumed. Resuming the state automatically invokes the table rendering.
   *
   * The method is intended to be used by advanced users. Suspending the rendering
   * process could cause visual glitches when wrongly implemented.
   *
   * Every [`suspendRender()`](@/api/core.md#suspendrender) call needs to correspond with one [`resumeRender()`](@/api/core.md#resumerender) call.
   * For example, if you call [`suspendRender()`](@/api/core.md#suspendrender) 5 times, you need to call [`resumeRender()`](@/api/core.md#resumerender) 5 times as well.
   *
   * @memberof Core#
   * @function resumeRender
   * @since 8.3.0
   * @example
   * ```js
   * hot.suspendRender();
   * hot.alter('insert_row_above', 5, 45);
   * hot.alter('insert_col_start', 10, 40);
   * hot.setDataAtCell(1, 1, 'John');
   * hot.setDataAtCell(2, 2, 'Mark');
   * hot.setDataAtCell(3, 3, 'Ann');
   * hot.setDataAtCell(4, 4, 'Sophia');
   * hot.setDataAtCell(5, 5, 'Mia');
   * hot.selectCell(0, 0);
   * hot.resumeRender(); // It re-renders the table internally
   * ```
   */
  this.resumeRender = function(this: HotInstance & CoreInternals) {
    const nextValue = this.renderSuspendedCounter - 1;

    this.renderSuspendedCounter = Math.max(nextValue, 0);

    if (!this.isRenderSuspended() && nextValue === this.renderSuspendedCounter) {
      instance.view.render();
    }
  };

  /**
   * Rerenders the table. Calling this method recalculates the layout, redraws the cells, and applies the changes
   * to the DOM. Every redrawn cell runs its cell renderer and the [cells](@/api/options.md#cells) function again.
   * The data, the selection, and the scroll position are left as they are.
   *
   * The render covers the cells that are currently rendered: the viewport plus the buffer set by
   * [viewportRowRenderingOffset](@/api/options.md#viewportrowrenderingoffset) and
   * [viewportColumnRenderingOffset](@/api/options.md#viewportcolumnrenderingoffset). It does not cover the whole
   * data set, unless you turn virtualization off with [renderAllRows](@/api/options.md#renderallrows) or
   * [renderAllColumns](@/api/options.md#renderallcolumns). The cost therefore scales with the number of rendered
   * cells and with the work those functions do. The number of records you hold is not what drives it.
   *
   * You rarely need to call this method. Handsontable renders itself after every CRUD operation and at other
   * points in its lifecycle. Call it yourself when you change something Handsontable cannot detect on its own.
   * The common case is [setCellMeta()](@/api/core.md#setcellmeta), which updates cell metadata without
   * repainting the grid. Because that method never renders, a sequence of such calls followed by one
   * `render()` already costs exactly one render.
   *
   * When you mix metadata changes with CRUD operations, wrap the whole sequence in
   * [batch()](@/api/core.md#batch) and call `render()` **inside** the callback. `batch()` on its own only
   * suppresses the renders the CRUD operations would have triggered; it does not add one, so a callback
   * holding nothing but [setCellMeta()](@/api/core.md#setcellmeta) calls leaves the grid unpainted.
   *
   * There is no API for rendering a single cell or a single row.
   *
   * To apply new configuration options, use [updateSettings()](@/api/core.md#updatesettings). To react to a
   * container that changed size, use [refreshDimensions()](@/api/core.md#refreshdimensions).
   *
   * For the full rendering model, see the [Understanding rendering](@/guides/optimization/rendering/rendering.md)
   * guide.
   *
   * @memberof Core#
   * @function render
   * @example
   * ```js
   * hot.setCellMeta(0, 0, 'className', 'my-highlight');
   * hot.render(); // without this, the class is stored but not visible
   *
   * // several metadata changes, still a single render
   * hot.setCellMeta(0, 0, 'className', 'my-highlight');
   * hot.setCellMeta(1, 0, 'readOnly', true);
   * hot.render();
   *
   * // mixed with CRUD operations: batch them, and render inside the callback
   * hot.batch(() => {
   *   hot.alter('insert_row_above', 5, 45);
   *   hot.setCellMeta(0, 0, 'className', 'my-highlight');
   *   hot.render();
   * });
   * ```
   */
  this.render = function() {
    if (this.view) {
      // used when data was changed or when all cells need to be re-rendered (slow render)
      this.forceFullRender = true;

      if (!this.isRenderSuspended()) {
        instance.view.render();
      }
    }
  };

  /**
   * Marks one cell as changed, so the next render paints it even when its
   * [`renderMode`](@/api/options.md#rendermode) is `'onChange'` and neither its value nor its meta
   * changed. Use it for a renderer that reads state outside the grid, after that state changes. The
   * method does not render; call [`render()`](#render) afterwards.
   *
   * Under the default `renderMode: 'always'` every render paints every cell, so the call is a no-op.
   *
   * @memberof Core#
   * @function markCellChanged
   * @since 19.0.0
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @example
   * ```js
   * theme = 'dark'; // state the renderer of cell (0, 0) reads
   * hot.markCellChanged(0, 0);
   * hot.render();
   * ```
   */
  this.markCellChanged = function(row: number, column: number) {
    const physicalRow = instance.toPhysicalRow(row);
    const physicalColumn = instance.toPhysicalColumn(column);

    if (physicalRow === null || physicalColumn === null) {
      return;
    }

    // Only a stored meta object can back a painted element: the render path stores the meta of every
    // cell it paints, eviction sweeps rows outside the rendered band only, and a fresh element carries
    // no stamp. A cell without stored meta is painted nowhere, so marking it would only materialize
    // its meta (and run the `cells` function and the meta hooks) for nothing.
    const cellMeta = metaManager.getCellMetaIfExists(physicalRow, physicalColumn);

    if (cellMeta) {
      markCellMetaChanged(cellMeta);
    }
  };

  /**
   * Marks every cell as changed, so the next render paints all of them regardless of their
   * [`renderMode`](@/api/options.md#rendermode). The method does not render; call
   * [`render()`](#render) afterwards.
   *
   * @memberof Core#
   * @function markAllCellsChanged
   * @since 19.0.0
   * @example
   * ```js
   * hot.markAllCellsChanged();
   * hot.render(); // repaints every rendered cell, as a render does under `renderMode: 'always'`
   * ```
   */
  this.markAllCellsChanged = function() {
    instance.renderChangeTracker.markAllChanged();
  };

  /**
   * The method aggregates multi-line API calls into a callback and postpones the
   * table rendering process. After the execution of the operations, the table is
   * rendered once. As a result, it improves the performance of wrapped operations.
   * Without batching, a similar case could trigger multiple table render calls.
   *
   * Rendering resumes even when the callback throws; the error is rethrown.
   *
   * @memberof Core#
   * @function batchRender
   * @param {Function} wrappedOperations Batched operations wrapped in a function.
   * @returns {*} Returns result from the wrappedOperations callback.
   * @since 8.3.0
   * @example
   * ```js
   * hot.batchRender(() => {
   *   hot.alter('insert_row_above', 5, 45);
   *   hot.alter('insert_col_start', 10, 40);
   *   hot.setDataAtCell(1, 1, 'John');
   *   hot.setDataAtCell(2, 2, 'Mark');
   *   hot.setDataAtCell(3, 3, 'Ann');
   *   hot.setDataAtCell(4, 4, 'Sophia');
   *   hot.setDataAtCell(5, 5, 'Mia');
   *   hot.selectCell(0, 0);
   *   // The table will be rendered once after executing the callback
   * });
   * ```
   */
  this.batchRender = function<T>(wrappedOperations: () => T): T {
    instance.suspendRender();

    try {
      return wrappedOperations();
    } finally {
      instance.resumeRender();
    }
  };

  /**
   * Checks if the table indexes recalculation process was suspended. See explanation
   * in {@link Core#suspendExecution}.
   *
   * @memberof Core#
   * @function isExecutionSuspended
   * @since 8.3.0
   * @returns {boolean}
   */
  this.isExecutionSuspended = function(this: HotInstance & CoreInternals) {
    return this.executionSuspendedCounter > 0;
  };

  /**
   * Suspends the execution process. It's helpful to wrap the table logic changes
   * such as index changes into one call after which the cache is updated. As a result,
   * it improves the performance of wrapped operations.
   *
   * The method is intended to be used by advanced users. Suspending the execution
   * process could cause visual glitches caused by not updated the internal table cache.
   *
   * Calls nest. Only the outermost call suspends the execution and fires the
   * [`beforeSuspendExecution`](@/api/hooks.md#beforesuspendexecution) and
   * [`afterSuspendExecution`](@/api/hooks.md#aftersuspendexecution) hooks. When an `afterSuspendExecution`
   * listener throws, the method resumes the execution (firing the resume hooks) and rethrows the error.
   * A call a `beforeSuspendExecution` or `beforeResumeExecution` listener makes on the same instance fires no
   * hooks.
   *
   * With the `batchEvaluation` setting of the [`formulas`](@/api/options.md#formulas) option, the
   * [`Formulas`](@/api/formulas.md) plugin can batch HyperFormula's recalculation too, but a render in between
   * still recalculates.
   *
   * @memberof Core#
   * @function suspendExecution
   * @since 8.3.0
   * @fires Hooks#beforeSuspendExecution
   * @fires Hooks#afterSuspendExecution
   * @example
   * ```js
   * hot.suspendExecution();
   * const filters = hot.getPlugin('filters');
   *
   * filters.addCondition(2, 'contains', ['3']);
   * filters.filter();
   * hot.getPlugin('columnSorting').sort({ column: 1, sortOrder: 'desc' });
   * hot.resumeExecution(); // It updates the cache internally
   * ```
   */
  this.suspendExecution = function(this: HotInstance & CoreInternals) {
    suspendExecution.call(this, true);
  };

  /**
   * Suspends the execution, the way {@link Core#suspendExecution} does.
   *
   * @private
   * @param {boolean} firesHooks `false` for a suspension Handsontable makes for its own bookkeeping (see
   * `_batchExecutionWithoutHooks()`), which fires no execution hooks.
   */
  function suspendExecution(this: HotInstance & CoreInternals, firesHooks: boolean) {
    // The hooks report the state change, so a nested call fires nothing. A grid being destroyed fires
    // nothing either: its teardown runs in a `batchExecution()` whose resume comes after `afterDestroy`.
    // A call a `before*` listener makes fires nothing: the counter is still 0 while that listener runs, so
    // it would fire the hook again and recurse.
    const changesState = firesHooks && this.executionSuspendedCounter === 0 && !isBeingDestroyed &&
      !isRunningBeforeExecutionHook;

    if (changesState) {
      isRunningBeforeExecutionHook = true;

      try {
        this.runHooks('beforeSuspendExecution');
      } finally {
        isRunningBeforeExecutionHook = false;
      }
    }

    this.executionSuspendedCounter += 1;
    this.columnIndexMapper.suspendOperations();
    this.rowIndexMapper.suspendOperations();

    if (changesState) {
      try {
        this.runHooks('afterSuspendExecution');
      } catch (error) {
        // The caller gets no suspension to resume, so take it back here, through the resume hooks: a
        // listener that ran before the throw may hold something it releases on resume. The listener's
        // error is the one the caller gets, also when a resume listener throws as well.
        try {
          this.resumeExecution();
        } catch {
          // The rollback's own error would replace the cause.
        }

        throw error;
      }
    }
  }

  /**
   * Resumes the execution process. In combination with the {@link Core#suspendExecution}
   * method it allows aggregating the table logic changes after which the cache is
   * updated. Resuming the state automatically invokes the table cache updating process.
   *
   * The method is intended to be used by advanced users. Suspending the execution
   * process could cause visual glitches caused by not updated the internal table cache.
   *
   * Only the call that ends the outermost {@link Core#suspendExecution} call resumes the execution and fires
   * the [`beforeResumeExecution`](@/api/hooks.md#beforeresumeexecution) and
   * [`afterResumeExecution`](@/api/hooks.md#afterresumeexecution) hooks. A forced nested call
   * (`forceFlushChanges`) updates the index cache too, and the execution stays suspended. A nested call, a
   * forced nested call, and a call while the execution is not suspended fire nothing. The execution resumes,
   * and `afterResumeExecution` fires, even when a `beforeResumeExecution` listener throws. A
   * `beforeResumeExecution` listener that leaves the execution suspended keeps it suspended: the hook fires again,
   * with `afterResumeExecution`, on the call that ends it.
   *
   * With the `batchEvaluation` setting of the [`formulas`](@/api/options.md#formulas) option, the
   * [`Formulas`](@/api/formulas.md) plugin can batch HyperFormula's recalculation too, until the execution
   * resumes.
   *
   * @memberof Core#
   * @function resumeExecution
   * @param {boolean} [forceFlushChanges=false] If `true`, the table internal data cache
   * is recalculated after the execution of the batched operations. For nested
   * {@link Core#batchExecution} calls, it can be desire to recalculate the table
   * after each batch.
   * @since 8.3.0
   * @fires Hooks#beforeResumeExecution
   * @fires Hooks#afterResumeExecution
   * @example
   * ```js
   * hot.suspendExecution();
   * const filters = hot.getPlugin('filters');
   *
   * filters.addCondition(2, 'contains', ['3']);
   * filters.filter();
   * hot.getPlugin('columnSorting').sort({ column: 1, sortOrder: 'desc' });
   * hot.resumeExecution(); // It updates the cache internally
   * ```
   */
  this.resumeExecution = function(this: HotInstance & CoreInternals, forceFlushChanges = false) {
    resumeExecution.call(this, forceFlushChanges, true);
  };

  /**
   * Resumes the execution, the way {@link Core#resumeExecution} does.
   *
   * @private
   * @param {boolean} forceFlushChanges If `true`, the index cache is updated also by a nested call.
   * @param {boolean} firesHooks `false` for the resume of a suspension that fired no execution hooks.
   */
  function resumeExecution(this: HotInstance & CoreInternals, forceFlushChanges: boolean, firesHooks: boolean) {
    const nextValue = this.executionSuspendedCounter - 1;
    // Only the resume that brings the counter back to 0 changes the state (see `suspendExecution`).
    const changesState = firesHooks && nextValue === 0 && !isBeingDestroyed && !isRunningBeforeExecutionHook;

    // Each step runs in a `finally`, so a throwing listener (of these hooks or of a cache update) cannot
    // keep the grid or a mapper suspended, and `afterResumeExecution` (where a plugin releases what it held
    // on the suspension) still fires.
    try {
      if (changesState) {
        isRunningBeforeExecutionHook = true;

        try {
          this.runHooks('beforeResumeExecution');
        } finally {
          isRunningBeforeExecutionHook = false;
        }
      }
    } finally {
      // The counter is read again: a balanced suspend and resume the `beforeResumeExecution` listener made
      // leaves it where it was, and one it left open keeps the execution suspended (the hook then fires
      // with the call that ends it).
      this.executionSuspendedCounter = Math.max(this.executionSuspendedCounter - 1, 0);

      try {
        if ((!this.isExecutionSuspended() && nextValue >= 0) || forceFlushChanges) {
          try {
            this.columnIndexMapper.resumeOperations();
          } finally {
            this.rowIndexMapper.resumeOperations();
          }
        }
      } finally {
        if (changesState && !this.isExecutionSuspended()) {
          this.runHooks('afterResumeExecution');
        }
      }
    }
  }

  /**
   * The method aggregates multi-line API calls into a callback and postpones the
   * table execution process. After the execution of the operations, the internal table
   * cache is recalculated once. As a result, it improves the performance of wrapped
   * operations. Without batching, a similar case could trigger multiple table cache rebuilds.
   *
   * Execution resumes even when the callback throws; the error is rethrown, and `forceFlushChanges`
   * is not applied on that path.
   *
   * Like [`batch()`](@/api/core.md#batch), the callback is one operation: every change it makes is one
   * undo step of the [`UndoRedo`](@/api/undoRedo.md) plugin, with the `'batch'` action type.
   *
   * The method suspends and resumes the execution through {@link Core#suspendExecution} and
   * {@link Core#resumeExecution}, so the outermost call fires the four execution hooks around the callback.
   *
   * With the `batchEvaluation` setting of the [`formulas`](@/api/options.md#formulas) option, the
   * [`Formulas`](@/api/formulas.md) plugin can batch HyperFormula's recalculation too, but `batchExecution()`
   * does not suspend rendering, so each render inside the callback still recalculates. For fewer
   * recalculations, use [`batch()`](@/api/core.md#batch).
   *
   * @memberof Core#
   * @function batchExecution
   * @param {Function} wrappedOperations Batched operations wrapped in a function.
   * @param {boolean} [forceFlushChanges=false] If `true`, the table internal data cache
   * is recalculated after the execution of the batched operations. For nested calls,
   * it can be a desire to recalculate the table after each batch.
   * @returns {*} Returns result from the wrappedOperations callback.
   * @since 8.3.0
   * @fires Hooks#beforeSuspendExecution
   * @fires Hooks#afterSuspendExecution
   * @fires Hooks#beforeResumeExecution
   * @fires Hooks#afterResumeExecution
   * @example
   * ```js
   * hot.batchExecution(() => {
   *   const filters = hot.getPlugin('filters');
   *
   *   filters.addCondition(2, 'contains', ['3']);
   *   filters.filter();
   *   hot.getPlugin('columnSorting').sort({ column: 1, sortOrder: 'desc' });
   *   // The table cache will be recalculated once after executing the callback
   * });
   * ```
   */
  this.batchExecution = function<T>(wrappedOperations: () => T, forceFlushChanges = false): T {
    // The operation wraps the resume too: the cache rebuild it triggers belongs to this batch.
    return operationScope.run('batch', undefined, () => {
      // Outside the `try`: a throw from `suspendExecution` leaves nothing suspended, because a throwing
      // `afterSuspendExecution` listener makes the method resume on its own.
      instance.suspendExecution();

      let completed = false;

      try {
        const result = wrappedOperations();

        completed = true;

        return result;
      } finally {
        // A forced flush rebuilds the index mappers from whatever the callback left behind, which
        // after a throw is a half-applied change, so the flag is honored only on the happy path.
        instance.resumeExecution(completed && forceFlushChanges);
      }
    });
  };

  /**
   * Runs the callback with the execution suspended, as {@link Core#batchExecution} does, and fires no
   * execution hooks. It is for the bookkeeping Handsontable does on its own, such as storing the sizes
   * AutoColumnSize and AutoRowSize measure on a render: the execution hooks report the batches an
   * application or a feature makes, so a `batch()` that writes a cell fires them once, not once more for
   * each size the render that follows stores.
   *
   * A suspension made inside the callback is nested, so it fires nothing. One a listener of the index cache
   * update makes while this call resumes is a suspension of its own and fires the hooks.
   *
   * @private
   * @param {Function} wrappedOperations Batched operations wrapped in a function.
   * @param {boolean} [forceFlushChanges=false] If `true`, the index cache is updated also by a nested call.
   * @returns {*} Returns result from the wrappedOperations callback.
   */
  this._batchExecutionWithoutHooks = function<T>(wrappedOperations: () => T, forceFlushChanges = false): T {
    const executionState = instance as HotInstance & CoreInternals;

    // An operation, like `batchExecution()`: UndoRedo reads the batch as one `'batch'` entry. A keyboard move
    // that waits for its next key takes it in: a measurement after a step scrolled the grid must not end the move.
    return operationScope.runBookkeeping('batch', () => {
      suspendExecution.call(executionState, false);

      let completed = false;

      try {
        const result = wrappedOperations();

        completed = true;

        return result;
      } finally {
        resumeExecution.call(executionState, completed && forceFlushChanges, false);
      }
    });
  };

  /**
   * It batches the rendering process and index recalculations. The method aggregates
   * multi-line API calls into a callback and postpones the table rendering process
   * as well aggregates the table logic changes such as index changes into one call
   * after which the cache is updated. After the execution of the operations, the
   * table is rendered, and the cache is updated once. As a result, it improves the
   * performance of wrapped operations. Rendering and execution resume even when the
   * callback throws; the error is rethrown.
   *
   * The method suspends and resumes the execution through {@link Core#suspendExecution} and
   * {@link Core#resumeExecution}, so the outermost call fires the four execution hooks around the callback.
   *
   * With the `batchEvaluation` setting of the [`formulas`](@/api/options.md#formulas) option, the
   * [`Formulas`](@/api/formulas.md) plugin can batch HyperFormula's recalculation too.
   *
   * @memberof Core#
   * @function batch
   * @param {Function} wrappedOperations Batched operations wrapped in a function.
   * @returns {*} Returns result from the wrappedOperations callback.
   * @since 8.3.0
   * @fires Hooks#beforeSuspendExecution
   * @fires Hooks#afterSuspendExecution
   * @fires Hooks#beforeResumeExecution
   * @fires Hooks#afterResumeExecution
   * @example
   * ```js
   * hot.batch(() => {
   *   hot.alter('insert_row_above', 5, 45);
   *   hot.alter('insert_col_start', 10, 40);
   *   hot.setDataAtCell(1, 1, 'x');
   *   hot.setDataAtCell(2, 2, 'c');
   *   hot.setDataAtCell(3, 3, 'v');
   *   hot.setDataAtCell(4, 4, 'b');
   *   hot.setDataAtCell(5, 5, 'n');
   *   hot.selectCell(0, 0);
   *
   *   const filters = hot.getPlugin('filters');
   *
   *   filters.addCondition(2, 'contains', ['3']);
   *   filters.filter();
   *   hot.getPlugin('columnSorting').sort({ column: 1, sortOrder: 'desc' });
   *   // The table will be re-rendered and cache will be recalculated once after executing the callback
   * });
   * ```
   */
  this.batch = function<T>(wrappedOperations: () => T): T {
    // The operation wraps the resumes too: the cache rebuild and the render they trigger belong to
    // this batch, so the transaction settles only after them.
    return operationScope.run('batch', undefined, () => {
      instance.suspendRender();

      // Resume in `finally`: the callback runs host hooks, and a throw there used to leave the
      // instance suspended for the rest of its life, so it never painted again. The calls are
      // nested so that a throw from `suspendExecution` or `resumeExecution` (a listener of the execution
      // hooks, or an `afterUpdateSettings`-style hook firing on the flush) still lets `resumeRender` run.
      try {
        instance.suspendExecution();

        try {
          return wrappedOperations();
        } finally {
          instance.resumeExecution();
        }
      } finally {
        instance.resumeRender();
      }
    });
  };

  /**
   * Runs the callback as one operation, so every change it makes is recorded as a single user action –
   * for example, one undo step of the [`UndoRedo`](@/api/undoRedo.md) plugin. Operations nest: called
   * inside another operation (a [`batch()`](@/api/core.md#batch), another `runOperation()`, or a
   * change a hook makes while an edit is applied), the callback joins the outer operation instead of
   * starting its own.
   *
   * `runOperation()` neither suspends rendering nor batches the index recalculations. To do that as well,
   * call [`batch()`](@/api/core.md#batch), which is one operation too.
   *
   * @memberof Core#
   * @function runOperation
   * @since 19.0.0
   * @param {string} name The operation name. It becomes the `actionType` of the undo step when the
   * operation is the outermost one.
   * @param {Function} callback The operation.
   * @param {string} [source] The operation source, passed to the undo stack hooks.
   * @returns {*} The value the callback returns.
   * @example
   * ```js
   * // Undoing restores both cells and the removed row in one step
   * hot.runOperation('import', () => {
   *   hot.setDataAtCell(0, 0, 'A');
   *   hot.setDataAtCell(1, 0, 'B');
   *   hot.alter('remove_row', 5);
   * }, 'myImport');
   * ```
   */
  this.runOperation = function<T>(name: string, callback: () => T, source?: string): T {
    return operationScope.run(name, source, callback);
  };

  /**
   * Returns the operation scope that groups the grid's mutating calls into transactions.
   *
   * @private
   * @memberof Core#
   * @function _getOperationScope
   * @returns {OperationScope}
   */
  this._getOperationScope = function() {
    return operationScope;
  };

  /**
   * Tells whether a validator call made for a change is still waiting for its answer. A change made through
   * {@link Core#setDataAtCell} or an editor is dropped when a `loadData()` replaces the data before its last
   * validator answers, so code that must keep the edit (the sheets bar) asks first and does not replace the
   * data in the meantime. `updateData()` drops nothing: the change is written at its coordinates in the
   * updated data. A validator that throws counts as answered. A `loadData()` call starts a new count, so a validator that never answers
   * stops counting once the grid loads other data. `validateCells()` and its siblings hold no change, so
   * their calls are not counted. The answer is counted out before its change is written, so an
   * `afterChange` listener of the last answer already reads `false`.
   *
   * @private
   * @memberof Core#
   * @function _hasPendingValidation
   * @returns {boolean}
   */
  this._hasPendingValidation = function() {
    return pendingValidatorAnswers > 0;
  };

  /**
   * Returns the value validation outside an edit checks for a cell.
   *
   * A cell type that brings its own `valueGetter` pairs it with a validator that checks the stored form:
   * the choice types store a key/value entry or a multiselect array, which their getter turns into a
   * label or a joined string, and an edit validates the stored form too. Such a cell is validated on its
   * stored value. A `valueGetter` the cell configures itself only changes what the cell shows, and the
   * validator was written against that, so the cell is validated on its {@link Core#getDataAtCell} value,
   * the getter's output included. The `modifyRowData` and `modifyData` hooks apply either way.
   *
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @param {object} [cellMeta] The cell meta, when the caller already holds it.
   * @returns {*}
   */
  const getValueToValidate = (row: number, column: number, cellMeta?: CellProperties): unknown => {
    const meta = cellMeta ?? instance.getCellMetaTransient(row, column);
    const { type, valueGetter } = meta;
    // `type` is a registered name or the cell type object itself, as `extendByMetaType()` reads it.
    let cellType: unknown = isObject(type) ? type : null;

    if (typeof type === 'string' && hasCellType(type)) {
      cellType = getCellType(type);
    }

    const isCellTypeGetter = typeof valueGetter === 'function' && isObject(cellType) &&
      (cellType as { valueGetter?: unknown }).valueGetter === valueGetter;

    return datamap.get(row, colToPropOrIndex(instance, column), { skipValueGetter: isCellTypeGetter });
  };

  /**
   * Returns the value validation outside an edit checks for a cell (bulk validation, UndoRedo's
   * re-validation of restored cells): the stored value when the cell's `valueGetter` is its cell type's
   * own, otherwise the value {@link Core#getDataAtCell} returns.
   *
   * Internal API: deliberately NOT declared on the public `HotInstance` type (`core/types.ts`), so it is
   * not exposed in the published `.d.ts`. UndoRedo reaches it through a local internal type.
   *
   * @private
   * @memberof Core#
   * @function _getValueToValidate
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @returns {*}
   */
  this._getValueToValidate = function(row: number, column: number) {
    return getValueToValidate(row, column);
  };

  /**
   * Tells a `postAfterValidate` listener whether the answer it receives comes from a validator call made
   * before the last `loadData()`. The change that call validated was dropped, so a listener waiting for the
   * answer to a later call (an editor waiting for its own value) must not take it as its own.
   *
   * @private
   * @memberof Core#
   * @function _isAnsweringStaleValidation
   * @returns {boolean}
   */
  this._isAnsweringStaleValidation = function() {
    return isAnsweringStaleValidation;
  };

  /**
   * Returns the id of the `validateCell()` call whose `beforeValidate` or `postAfterValidate` hook runs now, or
   * `null` outside both. The two hooks of one call report the same id, and every call gets a new one, so a
   * listener that recorded the id of a call it made on `beforeValidate` can tell that call's answer from the
   * answer to another call for the same cell, value, and source (an editor waiting for its own answer).
   *
   * @private
   * @memberof Core#
   * @function _getValidationCallId
   * @returns {number|null}
   */
  this._getValidationCallId = function() {
    return currentValidationCallId;
  };

  /**
   * Updates dimensions of the table. The method compares previous dimensions with the current ones and updates accordingly.
   *
   * You rarely need to call this method. Handsontable already calls it for you on a window resize and through a
   * `ResizeObserver` on the container. The case it does not cover is a container resized while the grid is
   * hidden (for example inside a `display: none` tab or accordion): the observer callback is skipped, so call
   * this method yourself once the grid becomes visible again. A web font that loads after the grid renders needs no
   * call: Handsontable re-measures its rows and columns when the document finishes loading a font.
   *
   * The method renders when the measured size changed. It also renders unconditionally when the grid scrolls
   * with the window (no fixed `height`), so on such a grid it is not free even at an unchanged size. And it
   * renders when a change of the browser zoom moved the border of the cells, which changes the height of every
   * row even though the container kept its size: the [afterRefreshDimensions](@/api/hooks.md#afterrefreshdimensions)
   * hook then receives `false` for its `stateChanged` argument. To repaint the cells without re-measuring the
   * container, use [render()](@/api/core.md#render) instead.
   *
   * When the size changed while a cell editor is open, the editor moves onto its cell. If the cell was not fully
   * in view, the grid first scrolls it into view and renders once more, which fires
   * [afterScroll](@/api/hooks.md#afterscroll). An editor that waits for an asynchronous validator moves after the
   * validator answers, and with rendering suspended it moves after the next render.
   *
   * @memberof Core#
   * @function refreshDimensions
   * @fires Hooks#beforeRefreshDimensions
   * @fires Hooks#afterRefreshDimensions
   */
  this.refreshDimensions = function() {
    if (!instance.view) {
      return;
    }

    const view = instance.view;

    const { width: lastWidth, height: lastHeight } = view.getLastSize();

    const { width, height } = instance.rootElement.getBoundingClientRect();
    const isSizeChanged = width !== lastWidth || height !== lastHeight;
    const isResizeBlocked = instance.runHooks(
      'beforeRefreshDimensions',

      { width: lastWidth, height: lastHeight },

      { width, height },
      isSizeChanged
    ) === false;

    if (isResizeBlocked) {
      return;
    }

    // A browser zoom change fires the window `resize` this runs on, and it moves what a row measures even
    // when the root keeps its size (a pixel `width` and `height`), so it renders on its own.
    const isZoomChanged = view.refreshZoomDependentSizes();

    if (isZoomChanged || isSizeChanged || view._wt.wtOverlays.scrollableElement === instance.rootWindow) {
      view.setLastSize(width, height);
      instance.render();
    } else {
      view.renderWhenWindowResizeMovedFixed();
    }

    instance.runHooks(
      'afterRefreshDimensions',

      { width: lastWidth, height: lastHeight },

      { width, height },
      isSizeChanged
    );
  };

  /**
   * The `updateData()` method replaces Handsontable's [`data`](@/api/options.md#data) with a new dataset.
   *
   * The `updateData()` method:
   * - Keeps cells' states (e.g. cells' [formatting](@/guides/cell-features/formatting-cells/formatting-cells.md) and cells' [`readOnly`](@/api/options.md#readonly) states)
   * - Keeps rows' states (e.g. row order)
   * - Keeps columns' states (e.g. column order)
   *   (`updateSettings({ data, columns })` is the exception: it resets them when the columns changed, see {@link Core#updateSettings})
   * - Keeps the sorted row order and the trimmed rows. It does not sort or filter the new values again. To apply them, call `sort(getSortConfig())` of the `ColumnSorting` or `MultiColumnSorting` plugin, or `filter()` of the `Filters` plugin.
   * - Clears the undo and redo history of the `UndoRedo` plugin, unless `data` is what the grid shows
   *   already: the same array, a copy of it, or rows that hold the same values. Cells are compared with `===`, so a
   *   nested object that was copied counts as another value, and a copy of the array clears the history when the
   *   `NestedRows` plugin is on.
   *
   * To replace Handsontable's [`data`](@/api/options.md#data) and reset states, use the [`loadData()`](#loaddata) method.
   *
   * A change that still waits for its cell's [`validator`](@/api/options.md#validator) is written at its row and
   * column of the new data when the validator answers, so pass the same records the grid shows. A `data` update
   * through [`updateSettings()`](#updatesettings) runs `updateData()` too. To replace the records and drop such a
   * change, use `loadData()`.
   *
   * Read more:
   * - [Binding to data](@/guides/getting-started/binding-to-data/binding-to-data.md)
   * - [Saving data](@/guides/getting-started/saving-data/saving-data.md)
   *
   * @memberof Core#
   * @function updateData
   * @since 11.1.0
   * @param {Array} data An [array of arrays](@/guides/getting-started/binding-to-data/binding-to-data.md#array-of-arrays), or an [array of objects](@/guides/getting-started/binding-to-data/binding-to-data.md#array-of-objects), that contains Handsontable's data.
   * @param {string} [source] The source of the `updateData()` call.
   * @fires Hooks#beforeUpdateData
   * @fires Hooks#afterUpdateData
   * @fires Hooks#afterChange
   */
  this.updateData = function(data: unknown[][][] | object[], source: string) {
    // Replacing the data is not a user action: nothing it does may open an operation or be journaled.
    // It is a lifecycle pass, so a ready step a load hook makes a plugin owe reads the new rows.
    runInLifecyclePass(() => operationScope.suppress(() => applyUpdateData(data, source)));
  };

  /**
   * The body of `updateData()`, run with recording suppressed. It is called directly, not through
   * the instance, so code that wraps or spies on `updateData()` sees each call once.
   *
   * @private
   * @param {Array} data The new data.
   * @param {string} source The source of the call.
   */
  function applyUpdateData(data: unknown[][][] | object[], source: string) {
    runWithGridTrackingFitsSuspended(() => replaceData(
      data,
      (newDataMap: DataMapInstance) => {
        datamap = newDataMap;
      },
      (newDataMap: DataMapInstance) => {
        datamap = newDataMap;

        // The whole dataset is replaced, so every cell repaints, as after `loadData()`. A same-size
        // update changes no index-mapper cache, which is what would otherwise advance the epoch.
        instance.renderChangeTracker.markAllChanged();

        // `fitToLength()` strands an open editor the same way `alter()`'s removal does (a
        // shrinking dataset renumbers the physical space under it), and `selection.refresh()`
        // below is this operation's re-prepare chance - so the same structural-change scope
        // applies, or a trimming change in the same task commits through the stranded editor
        // and appends records (DEV-2739 review).
        editorManager?.suspendStrandDiscards();

        // `finally`, for the same reason `alter()` uses one: `adjustRowsAndCols()` runs the row
        // creation hooks and `selection.refresh()` the selection hooks, so a hook that throws
        // would otherwise leave the scope open for the rest of the task (DEV-2831).
        try {
          const layoutCheck = pendingColumnLayoutCheck;

          if (layoutCheck && hasColumnLayoutChanged(layoutCheck.previousLayout, layoutCheck.columnsPath)) {
            // The index state would now apply to the columns of a new schema or `columns` option. Starting it over
            // here replaces `fitToLength()`, so each mapper updates its cache once.
            if (layoutCheck.columnsPath) {
              // A `columns` change speaks of columns, so the rows keep their order, hiding and trimming, and
              // their generated ids. A sort lives in both axes: it names columns and orders rows, so it is cleared
              // after this call, once the grid is consistent again.
              rowStateToClearAfterDataUpdate = readRowStateOfColumns();
              instance.columnIndexMapper.initToLength(instance.getInitialColumnCount());
              instance.rowIndexMapper.fitToLength(instance.countSourceRows());
            } else {
              instance.initIndexMappers();
            }
          } else {
            instance.columnIndexMapper.fitToLength(instance.getInitialColumnCount());
            instance.rowIndexMapper.fitToLength(instance.countSourceRows());
          }

          followWaitingRecordsAfterUpdate();
          grid.adjustRowsAndCols();
          selection.markSource('updateData');

          // Paired with the `markSource()` above, so it ends only what it began. `refresh()` clears
          // the source itself on its normal path but not when it throws, and a source stuck at
          // `updateData` makes every later selection skip its scroll, its editor close and its
          // `prepareEditor()` for the rest of the instance's life (DEV-2831 review).
          //
          // The selection is laid again, not moved by the user, so an element outside the grid that holds the
          // focus (an option of an example, a button) keeps it.
          try {
            focusGridManager.keepForeignFocusWhile(() => selection.refresh());
          } finally {
            selection.markEndSource();
          }
        } finally {
          editorManager?.resumeStrandDiscards();
        }
      }, {
        hotInstance: instance,
        dataMap: datamap,
        dataSource,
        internalSource: 'updateData',
        source,
        metaManager,
        firstRun,
        beforeRender: () => runOwedReadySteps(1),
      }));
  }

  /**
   * Moves the records of the waiting change sets to the rows that hold them after `updateData()` replaced the data
   * (`followReplacedRecords()`), so the stamps of their validator calls (`this.visualRow`, the row of
   * `afterValidate`) and the answers follow them, and marks a call's meta that stays stored at the row it was read
   * from as displaced (`displacedMetas`).
   *
   * @private
   */
  function followWaitingRecordsAfterUpdate() {
    if (waitingChangeSets.size === 0) {
      return;
    }

    const sets = Array.from(waitingChangeSets.values(), ({ records }) => records);
    const moved = followReplacedRecords(recordTracker, recordReader, sets);

    if (moved.size === 0) {
      return;
    }

    waitingMetaStamps.followRelocated(moved, (meta, physicalRow) => (
      !Number.isInteger(meta.col) || metaManager.getCellMetaIfExists(physicalRow, meta.col as number) === meta
    )).forEach(({ record, meta }) => displacedMetas.set(meta, record));
  }

  /**
   * Runs a data replacement with the selection's grid-tracking grow postponed until it ends.
   * `replaceData()` destroys the `DataMap` before `beforeLoadData`/`beforeUpdateData`, and a trimming
   * map changed from those hooks (a NestedRows parent expanded) would otherwise grow the selection
   * and commit its highlights through the destroyed `DataMap` (DEV-152 review). A replacement that
   * throws drops the postponed grows, because applying them runs the selection hooks.
   *
   * @private
   * @param {Function} action The data replacement to run.
   */
  function runWithGridTrackingFitsSuspended(action: () => void) {
    let isCompleted = false;

    selection.suspendGridTrackingFits();

    try {
      action();
      isCompleted = true;
    } finally {
      selection.resumeGridTrackingFits(isCompleted);
    }
  }

  /**
   * The `loadData()` method replaces Handsontable's [`data`](@/api/options.md#data) with a new dataset.
   *
   * Additionally, the `loadData()` method:
   * - Resets cells' states (e.g. cells' [formatting](@/guides/cell-features/formatting-cells/formatting-cells.md) and cells' [`readOnly`](@/api/options.md#readonly) states)
   * - Resets rows' states (e.g. row order)
   * - Resets columns' states (e.g. column order)
   * - Resets sorting, filters, the rows you trimmed, and the rows and columns you moved, hid, or resized at runtime.
   * - Applies again the state that these options declare: `hiddenRows`, `hiddenColumns`, `trimRows`, `manualRowMove`, `manualColumnMove`, `manualRowResize`, and `manualColumnResize` (for example `hiddenRows: { rows: [2] }`). Sorting that `initialConfig` of `columnSorting` or `multiColumnSorting` declares is not applied again.
   * - Drops the cell metadata from the `cell` option, although `getSettings().cell` still lists it. Metadata from `columns` stays.
   * - Clears the undo and redo history of the `UndoRedo` plugin.
   * - Keeps the settings, the selection (limited to the size of the new data), and merged cells.
   *
   * To replace Handsontable's [`data`](@/api/options.md#data) without resetting states, use the [`updateData()`](#updatedata) method.
   *
   * A change that still waits for its cell's [`validator`](@/api/options.md#validator) when you call `loadData()` is dropped:
   * it isn't written into the new data, also when the new data holds the same records, and
   * [`afterChange`](@/api/hooks.md#afterchange) never fires for it. A correction the validator writes for it is dropped too.
   * Validators always answer after the call that made the change returns, so this includes a synchronous validator and a
   * change made in the same function right before `loadData()`. An open editor that waits for that validator closes without
   * saving.
   * [`updateData()`](#updatedata) drops nothing.
   *
   * Read more:
   * - [Binding to data](@/guides/getting-started/binding-to-data/binding-to-data.md)
   * - [Saving data](@/guides/getting-started/saving-data/saving-data.md)
   *
   * @memberof Core#
   * @function loadData
   * @param {Array} data An [array of arrays](@/guides/getting-started/binding-to-data/binding-to-data.md#array-of-arrays), or an [array of objects](@/guides/getting-started/binding-to-data/binding-to-data.md#array-of-objects), that contains Handsontable's data.
   * @param {string} [source] The source of the `loadData()` call.
   * @fires Hooks#beforeLoadData
   * @fires Hooks#afterLoadData
   * @fires Hooks#afterChange
   */
  this.loadData = function(data: unknown[][][] | object[], source: string) {
    // Loading data is not a user action: nothing it does may open an operation or be journaled.
    // It is a lifecycle pass, so a ready step a load hook makes a plugin owe reads the new rows.
    runInLifecyclePass(() => operationScope.suppress(() => applyLoadData(data, source)));
  };

  /**
   * The body of `loadData()`, run with recording suppressed. It is called directly, not through
   * the instance, so code that wraps or spies on `loadData()` sees each call once.
   *
   * A load drops every change still waiting for its validator (`validateAndApplyChanges()`), so an
   * editor waiting for one is closed here: the value it saved will not be written, and its validator's
   * answer must not reopen it on a record of the loaded data. The editor's close callbacks run with
   * `false` (nothing saved) after the load, so one that prepares the editor again reads the loaded data.
   * The first load runs before the editor manager exists.
   *
   * @private
   * @param {Array} data The new data.
   * @param {string} source The source of the call.
   */
  function applyLoadData(data: unknown[][][] | object[], source: string) {
    pendingValidatorAnswers = 0;
    validationLoadGeneration += 1;
    waitingChangeSets.forEach(({ records }) => records.release());
    waitingChangeSets.clear();

    const finishEndedValidationWait = editorManager?.getActiveEditor()?._endValidationWait() ?? null;

    runWithGridTrackingFitsSuspended(() => replaceData(
      data,
      (newDataMap: DataMapInstance) => {
        datamap = newDataMap;
      },
      () => {
        instance.renderChangeTracker.markAllChanged();
        metaManager.clearCellsCache();
        instance.initIndexMappers();
        grid.adjustRowsAndCols();
        selection.markSource('loadData');

        // Paired, for the reason `updateData()` gives above. The selection is laid again, not moved by the
        // user, so an element outside the grid that holds the focus keeps it.
        try {
          focusGridManager.keepForeignFocusWhile(() => selection.refresh());
        } finally {
          selection.markEndSource();
        }

        if (firstRun) {
          firstRun = [null, 'loadData'];
        }
      }, {
        hotInstance: instance,
        dataMap: datamap,
        dataSource,
        internalSource: 'loadData',
        source,
        metaManager,
        firstRun,
        beforeRender: () => runOwedReadySteps(1),
      }));

    finishEndedValidationWait?.();
  }

  /**
   * Gets the initial column count, calculated based on the `columns` setting.
   *
   * @private
   * @returns {number} The calculated number of columns.
   */
  this.getInitialColumnCount = function() {
    const columnsSettings = tableMeta.columns;
    let finalNrOfColumns = 0;

    // We will check number of columns when the `columns` property was defined as an array. Columns option may
    // narrow down or expand displayed dataset in that case.
    if (Array.isArray(columnsSettings)) {
      finalNrOfColumns = columnsSettings.length;

    } else if (isFunction(columnsSettings)) {
      if (instance.dataType === 'array') {
        const nrOfSourceColumns = instance.countSourceCols();

        for (let columnIndex = 0; columnIndex < nrOfSourceColumns; columnIndex += 1) {
          if (columnsSettings(columnIndex)) {
            finalNrOfColumns += 1;
          }
        }

        // Extended dataset by the `columns` property? Moved code right from the refactored `countCols` method.
      } else if (instance.dataType === 'object' || instance.dataType === 'function') {
        finalNrOfColumns = datamap.colToPropCache.length;
      }

      // In some cases we need to check columns length from the schema, i.e. `data` may be empty.
    } else if (isDefined(tableMeta.dataSchema)) {
      const schema = datamap.getSchema();

      // Schema may be defined as an array of objects. Each object will define column.
      finalNrOfColumns = Array.isArray(schema) ? schema.length : deepObjectSize(schema);

    } else {
      // We init index mappers by length of source data to provide indexes also for skipped indexes.
      finalNrOfColumns = instance.countSourceCols();
    }

    return finalNrOfColumns;
  };

  /**
   * Init index mapper which manage indexes assigned to the data.
   *
   * @private
   */
  this.initIndexMappers = function() {
    this.columnIndexMapper.initToLength(this.getInitialColumnCount());
    this.rowIndexMapper.initToLength(this.countSourceRows());
  };

  /**
   * Returns the current visual data as a 2D array.
   *
   * Unlike the source data (which may be an array of objects), `getData()` always
   * returns an array of arrays regardless of the original data format. The returned
   * data reflects the current visual state of the grid: rows and columns are in their
   * current visual order, after any sorting, filtering, or reordering.
   *
   * To retrieve the data in its original source format, use the {@link Core#getSourceData} method instead.
   *
   * Optionally you can provide a cell range by defining `row`, `column`, `row2`, `column2`
   * to get only a fragment of the data.
   *
   * @memberof Core#
   * @function getData
   * @param {number} [row] From visual row index.
   * @param {number} [column] From visual column index.
   * @param {number} [row2] To visual row index.
   * @param {number} [column2] To visual column index.
   * @returns {Array[]} A 2D array of cell values in the current visual order.
   * @example
   * ```js
   * // Get all data (in order how it is rendered in the table).
   * hot.getData();
   * // Get data fragment (from top-left 0, 0 to bottom-right 3, 3).
   * hot.getData(3, 3);
   * // Get data fragment (from top-left 2, 1 to bottom-right 3, 3).
   * hot.getData(2, 1, 3, 3);
   * ```
   */
  this.getData = function(row: number, column: number, row2: number, column2: number) {
    if (isUndefined(row)) {
      return datamap.getAll();
    }

    return datamap.getRange(
      instance._createCellCoords(row, column) as { row: number; col: number },
      instance._createCellCoords(row2, column2) as { row: number; col: number },
      DataMap.DESTINATION_RENDERER
    );
  };

  /**
   * Returns a string value of the selected range. Each column is separated by tab, each row is separated by a new
   * line character.
   *
   * @memberof Core#
   * @function getCopyableText
   * @param {number} startRow From visual row index.
   * @param {number} startCol From visual column index.
   * @param {number} endRow To visual row index.
   * @param {number} endCol To visual column index.
   * @returns {string}
   */
  this.getCopyableText = function(startRow: number, startCol: number, endRow: number, endCol: number) {
    return datamap.getCopyableText(
      instance._createCellCoords(startRow, startCol) as { row: number; col: number },
      instance._createCellCoords(endRow, endCol) as { row: number; col: number }
    );
  };

  /**
   * Returns the data's copyable value at specified `row` and `column` index, as a string.
   *
   * A value that is not already a string is converted: numbers and booleans to their text form,
   * `null` and `undefined` to an empty string, and everything else through its `toString()`.
   * A cell with `copyable` disabled returns an empty string.
   *
   * The text copied to the clipboard can differ for an object with its own `valueOf()`, because the
   * clipboard reads such an object through `valueOf()` first.
   *
   * @memberof Core#
   * @function getCopyableData
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @returns {string}
   */
  this.getCopyableData = function(row: number, column: number) {
    return stringify(datamap.getCopyable(row, colToPropOrIndex(instance, column)));
  };

  /**
   * Returns the data's copyable value at specified `row` and `column` index, without converting it
   * to a string.
   *
   * The clipboard and Autofill need the value as it is stored. Autofill writes it back into the grid,
   * the `beforeCopy`, `afterCopy`, `beforeCut`, `afterCut`, and `beforeAutofill` hooks hand it to
   * consumers, and the clipboard text reads an object through `valueOf()` rather than `toString()`.
   *
   * Internal API: deliberately NOT declared on the public `HotInstance` type (`core/types.ts`), so it
   * is not exposed to third-party code or the published `.d.ts`. The Autofill and CopyPaste plugins
   * reach it through a local internal type. Do not add it to `HotInstance`.
   *
   * @private
   * @memberof Core#
   * @function _getCopyableData
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @returns {*}
   */
  this._getCopyableData = function(row: number, column: number) {
    return datamap.getCopyable(row, colToPropOrIndex(instance, column));
  };

  /**
   * Returns the source data's copyable value at specified `row` and `column` index.
   *
   * The value is returned as it is stored, so it can be a nested object or an array. The CopyPaste
   * plugin serializes those to JSON when copying with source data. A cell with `copyable` disabled
   * returns an empty string.
   *
   * @memberof Core#
   * @function getCopyableSourceData
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @since 16.1.0
   * @returns {*}
   */
  this.getCopyableSourceData = function(row: number, column: number) {
    return dataSource.getCopyable(row, colToPropOrIndex(instance, column));
  };

  /**
   * Returns schema provided by constructor settings. If it doesn't exist then it returns the schema based on the data
   * structure in the first row.
   *
   * @memberof Core#
   * @function getSchema
   * @returns {object} Schema object.
   */
  this.getSchema = function() {
    return datamap.getSchema();
  };

  /**
   * Use it if you need to change configuration after initialization. The `settings` argument is an object containing the changed
   * settings, declared the same way as in the initial settings object.
   *
   * __Note__, that although the `updateSettings` method doesn't overwrite the previously declared settings, it might reset
   * the settings made post-initialization. (for example - ignore changes made using the columnResize feature).
   *
   * Passing `columns` inside the `settings` object resets the states corresponding to rows and columns
   * (for example, row/column sequence, column width, row height, frozen columns etc.). Passing `data` does not reset these states, with one exception: when the same call changes the column layout through `columns`, the column states (width, hiding, order, sort) start over. Adding columns to the end, or removing them from the end, keeps the states of the other columns. Rows keep theirs.
   *
   * After initialization, passing `data` calls [`updateData()`](@/api/core.md#updatedata) internally.
   * The resulting [`beforeUpdateData`](@/api/hooks.md#beforeupdatedata) and
   * [`afterUpdateData`](@/api/hooks.md#afterupdatedata) hooks receive `"updateSettings"` as their
   * `source`, while [`afterChange`](@/api/hooks.md#afterchange) receives `null` as its `changes`
   * argument and `"updateData"` as its `source`. If you call `updateSettings` with `data` inside
   * `afterChange`, check the hook's `source` to prevent an infinite loop.
   *
   * Cell meta is preserved across `updateSettings`, even when `settings` includes `cell`, `cells`, or `columns`. This
   * covers both meta set imperatively through {@link Core#setCellMeta} (for example, by the user or the context menu)
   * and meta applied from the declarative [`cell`](@/api/options.md#cell) option on an earlier call. Preserved meta
   * stays with its row, so it follows sorting and row moves.
   *
   * Passing `cell` restates the option: it replaces every previously declared entry, so `cell: []` removes them all. On
   * a direct conflict, a value re-stated through `cell` takes precedence over the preserved value. Where `cell` is not
   * passed, an imperative {@link Core#setCellMeta} made after the declaration wins.
   *
   * A failed validation result is preserved as well, so a cell marked invalid keeps its `htInvalid` class across
   * `updateSettings`. To reset the validation state, use [loadData()](@/api/core.md#loaddata) or validate the cells again.
   *
   * A hook function passed in `settings` replaces the function that earlier settings passed for the same hook. An
   * array of callbacks is added beside the callbacks earlier settings passed. A hook set to `null` removes every
   * callback that settings passed for it and leaves `null` in {@link Core#getSettings}. A hook set to `undefined` is
   * left as it is. Listeners added with {@link Core#addHook} are not affected by either.
   *
   * The legacy [`fixedColumnsLeft`](@/api/options.md#fixedcolumnsleft) option is applied as
   * [`fixedColumnsStart`](@/api/options.md#fixedcolumnsstart), while the settings object that
   * [`afterUpdateSettings`](@/api/hooks.md#afterupdatesettings) receives keeps the name you passed. Passing both
   * names in one call throws an error. When you pass them in separate calls, the later value applies.
   *
   * Four options can only be set at initialization: [`ariaTags`](@/api/options.md#ariatags),
   * [`layoutDirection`](@/api/options.md#layoutdirection), [`renderAllColumns`](@/api/options.md#renderallcolumns),
   * and [`renderAllRows`](@/api/options.md#renderallrows). A call whose `settings` names any of them throws an
   * error, even when you didn't set the option at initialization. The call is refused as a whole: it applies
   * none of its other options. The check looks at the top-level keys only, so one of these options inside
   * [`columns`](@/api/options.md#columns) or [`cell`](@/api/options.md#cell) throws only once it is written,
   * after the options in front of it were applied.
   *
   * This method reinitializes the affected plugins and then renders, so it does more work than a plain
   * [render()](@/api/core.md#render). When only cell metadata changed, call [render()](@/api/core.md#render)
   * instead. See the [Understanding rendering](@/guides/optimization/rendering/rendering.md) guide.
   *
   * When `settings` includes [`data`](@/api/options.md#data), loading the data does not paint the grid on its own.
   * Rendering is held while the data loads, so [`afterUpdateData`](@/api/hooks.md#afterupdatedata) and
   * [`afterChange`](@/api/hooks.md#afterchange) run with [`isRenderSuspended()`](@/api/core.md#isrendersuspended)
   * returning `true`. The grid paints after the settings are applied, so
   * [`afterUpdateSettings`](@/api/hooks.md#afterupdatesettings) also runs before that paint. Use
   * [`afterRender`](@/api/hooks.md#afterrender) to read the new cells.
   *
   * When {@link Hooks#hasExternalDataSource} is true, Handsontable clears and rebinds the placeholder dataset only during
   * initialization or when `settings` replaces `dataProvider` with another value. A `data` value is ignored with a
   * warning and keeps the loaded rows, and so does the same `dataProvider` object passed again; to reload the rows,
   * call [`fetchData()`](@/api/dataProvider.md#fetchdata). Other keys alone (for example `height`) keep the loaded
   * rows and send no request. `pagination`, `columnSorting`, `filters`, or `columns`, with or without
   * `dataProvider`, reset the page, sort, or filters they hold, so the rows are fetched again; a `columns` value
   * sent without `dataProvider` also clears the sort.
   *
   * @memberof Core#
   * @function updateSettings
   * @param {object} settings A settings object (see {@link Options}). Only provide the settings that are changed, not the whole settings object that was used for initialization.
   * @param {boolean} [init=false] Internally used during initialization.
   * @example
   * ```js
   * hot.updateSettings({
   *    contextMenu: true,
   *    colHeaders: true,
   *    fixedRowsTop: 2
   * });
   * ```
   * @fires Hooks#afterCellMetaReset
   * @fires Hooks#afterUpdateSettings
   */
  this.updateSettings = function(settings: SettingsUpdate, init = false) {
    const normalized = normalizeFixedColumnsAlias(settings, instance.isRtl());
    const applied = init ? normalized : filterSettings(normalized);

    if (applied !== normalized && Object.keys(applied).length === 0) {
      return;
    }

    const notified = withCallerFixedColumnsName(applied, settings);

    // Applying settings is not a user action: a plugin that updates its state from the new
    // settings, or the `cell` option writing meta, must not open an operation or be journaled.
    runInLifecyclePass(() => operationScope.suppress(() => {
      if (dataWorkPhase !== 'configure' || init) {
        const outerPhase = dataWorkPhase;

        if (outerPhase === 'meta') {
          dataWorkPhase = 'data';
        }

        try {
          applySettings(applied, init, false, null, null, notified);
        } catch (error) {
          repaintAfterFailedDataCall(applied, init);

          throw error;
        } finally {
          dataWorkPhase = outerPhase;
        }

        return;
      }

      if (hasOwnProperty(applied, 'data')) {
        warn('The "data" setting passed to updateSettings() while another settings and data change is being ' +
          'applied is ignored: the data that change loads replaces it. Call loadData() once it has finished.');
      }

      const metaPhase = applySettings(applied, init, true, null, null, notified);

      if (metaPhase) {
        heldMetaPhases.push(metaPhase);
      }
    }));
  };

  /**
   * Applies new settings together with the data they describe, in the order the grid's own
   * initialization uses. A plain `updateSettings()` followed by `loadData()` lets every plugin
   * reconfigure against the data the grid still holds, and lets core size that data to the new
   * `min*` values; this call does neither.
   *
   * 1. The settings are merged and their hooks registered, and every plugin enables, disables or
   *    updates through `afterUpdateSettings`, while `_isDataWorkDeferred()` answers `true`. Core
   *    skips everything that reads or writes the loaded rows: the data phase, the late `columns`
   *    pass, the `cell` option, `afterCellMetaReset`, the `min*` padding and surplus removal, and
   *    the render. A grid being built has no data map until step 2, so a plugin must not count rows
   *    while the flag is up.
   * 2. `loadData(data, source)` runs with the new configuration in force, so the load hooks reach
   *    the plugins enabled in step 1 and the load sizes the new data to the new `min*` values.
   * 3. The held-back meta phase runs against the new data, its `afterCellMetaReset` still inside the
   *    deferred window (a listener can tell it follows this call's own load), then the source-data
   *    validators run once, against the column meta of the new settings (the load skips them, because
   *    a `columns` function reaches the column meta only in the meta phase), then every plugin's optional
   *    `onDataReady()` in plugin priority order. A grid that is still being built (no view yet) skips
   *    that step: its plugins do the same work from their own `afterInit`. Rendering is suspended for the whole call and resumed
   *    in a `finally`, so the grid renders once, after step 3, and a throwing listener cannot leave it
   *    suspended.
   *
   * Recording is suppressed for the whole call, as for `updateSettings()` and `loadData()`. Used by
   * the SheetsBar plugin, which switches the grid between sheets.
   *
   * A public `updateSettings()` made during step 1 (a plugin turning a conflicting plugin off from its
   * `enablePlugin()`) is deferred the same way: its data phase and padding are left to the load, and its
   * meta phase runs after this call's own, in the order the updates were made. One made later (an
   * `afterLoadData` listener) applies in full. In both, plugins still see `_isDataWorkDeferred()` answer
   * `true`, so their data work waits for the `onDataReady()` pass of this call. A nested
   * `_applySettingsAndData()` restores the outer call's step when it ends and leaves that pass to the
   * outer call. A nested call made after this call's load (a listener switching sheets from
   * `afterLoadData`) is not supported: this call's meta phase then applies its `cell` entries and
   * `columns` function to the nested call's data. When the call throws before the `onDataReady()` pass ends, every plugin drops the work
   * it recorded for that pass (`BasePlugin#dropDeferredDataWork()`), so a later call cannot run it
   * against other data; a grid whose init settings pass has not run yet (no view) skips the validators
   * here, because that pass runs them. An `updateSettings()` made during step 1 that carries `data` warns:
   * the data this call loads replaces it. The data is loaded as given: the caller decides what a sheet backed by an external data
   * source shows until its fetch lands.
   *
   * @private
   * @param {object} settings The settings to apply.
   * @param {Array} data The data the settings describe.
   * @param {string} source The source of the data load.
   * @param {Array} [cellOptionMetas] Meta the `cell` option wrote earlier, by physical indexes, to put back
   * in place of applying `settings.cell` by its coordinates. The `cell` setting is stored as given either
   * way. A caller that brings rows back (the sheets bar, on a return to a sheet) passes what it kept when
   * it took them away: the meta follows its records through inserts, removals and moves, while the entries
   * of the setting name visual positions, which a reordering or trimming plugin of the new settings (a
   * `manualRowMove` or `trimRows` array) changes during the load.
   * @param {object} [keptCellMetas] The meta set through `setCellMeta()` and the invalid marks the rows carried
   * when the caller took them away, by physical indexes, to put back in the meta phase. They are written
   * before the cell types expand, before the `cell` option (which wins on a key both set) and before
   * `afterCellMetaReset`, so a `type` comes back with its renderer and validator, and they go into core's
   * cell meta, so undo, row and column changes and a later data load treat them as they treat any other
   * meta. An entry past the loaded data, or on a row or column the load appended for a `min*` setting, is
   * dropped.
   */
  this._applySettingsAndData = function(
    settings: SettingsUpdate,
    data: unknown[],
    source: string,
    cellOptionMetas: CellOptionMetaEntry[] | null = null,
    keptCellMetas: KeptCellMetas | null = null,
  ) {
    const normalized = normalizeFixedColumnsAlias(settings, instance.isRtl());
    const suspendsRender = !!instance.view;

    if (suspendsRender) {
      instance.suspendRender();
    }

    try {
      runInLifecyclePass(() => operationScope.suppress(() => {
        const outerPhase = dataWorkPhase;
        const outerHeldMetaPhases = heldMetaPhases;
        const isNested = outerPhase !== null;

        dataWorkPhase = 'configure';
        heldMetaPhases = [];

        try {
          try {
            const filtered = filterSettings(normalized);
            const metaPhase = applySettings(
              filtered, false, true, cellOptionMetas, keptCellMetas, withCallerFixedColumnsName(filtered, settings)
            );

            if (!instance || instance.isDestroyed) {
              return;
            }

            const nestedMetaPhases = heldMetaPhases;

            dataWorkPhase = 'data';
            applyLoadData(data as unknown[][][], source);
            dataWorkPhase = 'meta';
            metaPhase?.();
            nestedMetaPhases.forEach(nestedMetaPhase => nestedMetaPhase());

            if (instance.view) {
              runSourceDataValidators(instance, 'loadData');
            }
          } finally {
            dataWorkPhase = outerPhase;
            heldMetaPhases = outerHeldMetaPhases;
          }

          if (instance.view && !isNested) {
            pluginsRegistry.getItems().forEach(([, plugin]) => {
              const readyPlugin = plugin as BasePlugin;

              if (readyPlugin.enabled && typeof readyPlugin.onDataReady === 'function') {
                readyPlugin.onDataReady();
              }
            });
          }

          // The ready steps the call made the plugins owe, run before its render. The call holds one pass.
          runOwedReadySteps(1);
        } catch (error) {
          if (!isNested) {
            pluginsRegistry.getItems().forEach(([, plugin]) => {
              (plugin as BasePlugin).dropDeferredDataWork();
            });
          }

          throw error;
        }
      }));
    } finally {
      if (suspendsRender && instance && !instance.isDestroyed) {
        instance.resumeRender();
      }
    }
  };

  /**
   * Tells a plugin whether the settings it is applying describe data that is not loaded yet, which
   * is the case while `_applySettingsAndData()` applies them. Work that reads or writes the loaded
   * rows waits for the plugin's `onDataReady()` then.
   *
   * @private
   * @returns {boolean}
   */
  this._isDataWorkDeferred = function() {
    return dataWorkPhase !== null;
  };

  /**
   * Replaces values the init settings pass is about to apply, and returns the values it replaced. Callable
   * from `beforeInit` only; anywhere else it changes nothing and returns `null`. The pass registers every
   * hook callback of the settings and applies their `cell` option after the first load, so a plugin that
   * applied settings of its own in `beforeInit` (the SheetsBar plugin, its opening sheet) would see the pass
   * replace its hook callbacks and its `cell` entries with the grid-level ones. Replaced here, they are
   * applied once, by the pass itself, with no settings update of their own. The values go through the
   * settings filters (`_addSettingsFilter()`) first: unlike the rest of the pass, they are not the settings
   * the grid was created with.
   *
   * @private
   * @param {object} settings The values to apply in the init settings pass instead.
   * @returns {object|null} The values the pass held for those keys before, or `null` outside `beforeInit`.
   */
  this._replaceInitPassSettings = function(settings: Record<string, unknown>) {
    if (initPassSettings === null) {
      return null;
    }

    const passSettings = initPassSettings;
    const filtered: Record<string, unknown> = filterSettings(settings);
    const replaced: Record<string, unknown> = {};

    Object.keys(filtered).forEach((key) => {
      replaced[key] = passSettings[key];
      passSettings[key] = filtered[key];
    });

    return replaced;
  };

  /**
   * Adds a function that reads every later `updateSettings()` and `_applySettingsAndData()` payload, and
   * the values `_replaceInitPassSettings()` hands the init settings pass, before core applies them, and
   * returns the payload to apply instead. The filters run in the order they were added, each one reading
   * what the one before returned. The SheetsBar plugin uses one to keep the visible sheet's own settings
   * when a grid-level value for the same key arrives (a framework wrapper sends every prop again on each
   * render), and the Angular wrapper one to turn the components a sheet's settings declare into what core
   * reads and to run in Angular's zone the hook functions its `settings` input declares. A filter returns the payload it was given when it has nothing to change, or a new object; it never
   * changes the one it was given, which belongs to the caller. A payload a filter empties is not applied at
   * all by `updateSettings()`: no settings cycle runs and `afterUpdateSettings` does not fire, so the Vue
   * wrapper, which sends a key again whenever it differs from the grid's live value, does not pay one empty
   * cycle per edit. `afterUpdateSettings` listeners receive the filtered payload. The settings the grid is
   * created with are never filtered. Adding a filter that is already there changes nothing.
   *
   * @private
   * @param {Function} filter The function to add.
   */
  this._addSettingsFilter = function(filter: (settings: SettingsUpdate) => SettingsUpdate) {
    if (!settingsFilters.includes(filter)) {
      settingsFilters.push(filter);
    }
  };

  /**
   * Marks a plugin as needed by another object, usually another plugin, so the required plugin's
   * `isEnabled()` answers `true` while its own option is off. The rules are in `PluginRequirements`
   * (`core/pluginRequirements.ts`).
   *
   * @private
   * @param {string} pluginKey The key of the required plugin, as in its `PLUGIN_KEY`.
   * @param {object} requirer The object that needs the plugin running.
   */
  this._requirePlugin = function(pluginKey: string, requirer: object) {
    pluginRequirements.require(pluginKey, requirer);
  };

  /**
   * Drops the requirement `_requirePlugin()` recorded for a plugin. The rules are in `PluginRequirements`
   * (`core/pluginRequirements.ts`).
   *
   * @private
   * @param {string} pluginKey The key of the required plugin, as in its `PLUGIN_KEY`.
   * @param {object} requirer The object that no longer needs the plugin running.
   */
  this._releasePlugin = function(pluginKey: string, requirer: object) {
    pluginRequirements.release(pluginKey, requirer);
  };

  /**
   * Checks whether any object requires the plugin through `_requirePlugin()`. The rules are in
   * `PluginRequirements` (`core/pluginRequirements.ts`).
   *
   * @private
   * @param {string} pluginKey The key of the plugin, as in its `PLUGIN_KEY`.
   * @returns {boolean}
   */
  this._isPluginRequired = function(pluginKey: string): boolean {
    return pluginRequirements.isRequired(pluginKey);
  };

  /**
   * Removes a function `_addSettingsFilter()` added. Removing one that is not there changes nothing.
   *
   * @private
   * @param {Function} filter The function to remove.
   */
  this._removeSettingsFilter = function(filter: (settings: SettingsUpdate) => SettingsUpdate) {
    const index = settingsFilters.indexOf(filter);

    if (index !== -1) {
      settingsFilters.splice(index, 1);
    }
  };

  /**
   * Returns the change sets made on the data the grid holds that still wait for their validators, each with its
   * source, as the arrays the change hooks received. A `loadData()` made now would drop every one of them. A set
   * whose changes all got rejected, or were all overtaken by a newer write, is not listed once its validators have
   * answered, even though it fired no `afterChange`. It is for a plugin that replaces the data and writes the
   * dropped sets again: DataProvider reads them right before the refetch that follows a save loads its rows.
   *
   * @private
   * @returns {Array<{ changes: Array, source: string|undefined }>}
   */
  this._getWaitingChangeSets = function() {
    return [...waitingChangeSets].map(([changes, { source }]) => ({ changes, source }));
  };

  /**
   * Returns the physical index of the row a change was written to.
   *
   * Use it in the [`afterChange`](@/api/hooks.md#afterchange) and
   * [`beforeChangeRender`](@/api/hooks.md#beforechangerender) hooks to find the record of a change whose `row` is
   * `null`. A change to a cell with a [`validator`](@/api/options.md#validator) is written to the record it was
   * made on when the validator answers. When a filter or another trimming feature took that record out of the
   * visual space in the meantime, the record has no visual index, so the hooks report `row` as `null`, and only
   * the physical index still names the record. Pass the physical index to
   * [`getSourceDataAtRow()`](@/api/core.md#getsourcedataatrow) to read the record, or to
   * [`getRowIdAtPhysicalRow()`](@/api/core.md#getrowidatphysicalrow) to read its id.
   *
   * The method answers for a change that waited for its validator until the `afterChange` hook that reports it
   * has run: while the change waits, it returns the physical row of its record now (`null` once the record was
   * removed), and in `beforeChangeRender` and `afterChange` it returns the physical row the change was written
   * to. After the `afterChange` hook, the grid no longer follows the record, so read the physical index (or the
   * row's id) inside the hook, and keep it if you need it later. For any other change, and for a change after its
   * `afterChange` hook, the method returns the physical index of the change's visual `row` now, or `null` when
   * `row` is `null`.
   *
   * @memberof Core#
   * @function getPhysicalRowOfChange
   * @since 19.0.0
   * @param {Array} change A change, as the [`afterChange`](@/api/hooks.md#afterchange) or
   * [`beforeChangeRender`](@/api/hooks.md#beforechangerender) hook passes it: `[row, prop, oldValue, newValue]`.
   * Pass the array the hook passes, not a copy.
   * @returns {number|null} The physical row index, or `null` when the change addresses no row.
   * @example
   * ```js
   * hot.addHook('afterChange', (changes, source) => {
   *   changes?.forEach((change) => {
   *     const physicalRow = hot.getPhysicalRowOfChange(change);
   *
   *     if (physicalRow !== null) {
   *       save(hot.getSourceDataAtRow(physicalRow));
   *     }
   *   });
   * });
   * ```
   */
  this.getPhysicalRowOfChange = function(change: readonly unknown[]): number | null {
    const recordRow = waitingChangeRecords.get(change)?.getPhysicalRow(change);

    if (recordRow !== undefined) {
      return recordRow;
    }

    return typeof change[0] === 'number' ? instance.toPhysicalRow(change[0]) : null;
  };

  /**
   * Leaves a validator answer. When the outermost one ends, its hold on the transaction of the change it answers
   * is released, so the functions `_runAfterValidatorAnswer()` queued run as operations of their own. A grid a
   * listener destroyed meanwhile runs none of them.
   */
  function leaveValidatorAnswer(): void {
    validatorAnswerDepth -= 1;

    if (validatorAnswerDepth > 0) {
      return;
    }

    while (afterValidatorAnswer.length > 0) {
      const callback = afterValidatorAnswer.shift()!;

      if (instance) {
        callback();
      }
    }
  }

  /**
   * Runs a function once the validator answer that runs now has released its hold on the transaction of the
   * change it answers, in the same task, or at once when no answer runs. An answer runs inside that transaction
   * (`operationScope.hold()`), so an operation started there (a Pagination page change) joins the change's undo
   * step. The editor uses it to show the page of a record a rejected value reopens it on.
   *
   * @private
   * @param {Function} callback The function to run.
   */
  this._runAfterValidatorAnswer = function(callback: () => void): void {
    if (validatorAnswerDepth === 0) {
      callback();

      return;
    }

    afterValidatorAnswer.push(callback);
  };

  /**
   * Starts to follow the record at a visual row while something waits on it, the way core follows a change that
   * waits for its validator: by its physical row, kept current on row inserts and removals, verified by its stored
   * cell meta or its source row object, and found again by its row id or its row object when that fails. The
   * editor uses it to reopen on the record a rejected value was typed into.
   *
   * @private
   * @param {number} visualRow The visual row of the record.
   * @returns {object|null} The handle, or `null` for a visual row that holds no record.
   */
  this._trackRecord = function(visualRow: number, visualColumn?: number): TrackedRecordHandle | null {
    const physicalRow = getPhysicalRowOfExistingRow(visualRow);

    if (physicalRow === null) {
      return null;
    }

    let anchor: RecordAnchor | null = captureRecord(recordTracker, recordReader, physicalRow);
    const prop = visualColumn === undefined ? null : datamap.colToProp(visualColumn);
    const physicalColumn = prop === null ? null : getTrackedPhysicalColumn(prop);
    let column: TrackedColumn | null = physicalColumn === null ? null : columnTracking.tracker.track(physicalColumn);
    const getPhysicalRow = () => (anchor === null ? null : resolveRecord(recordReader, anchor));

    return {
      getPhysicalRow,
      getVisualRow() {
        const row = getPhysicalRow();

        return row === null ? null : instance.toVisualRow(row);
      },
      getVisualColumn() {
        if (visualColumn === undefined) {
          return undefined;
        }

        if (prop === null) {
          return visualColumn;
        }

        if (column !== null) {
          return column.physicalColumn === null ? null : instance.toVisualColumn(column.physicalColumn);
        }

        const followedColumn = datamap.propToCol(prop as string | number);

        if (typeof followedColumn === 'number') {
          return followedColumn;
        }

        return followedColumn === null ? null : visualColumn;
      },
      release() {
        if (anchor !== null) {
          recordTracker.release(anchor.record);
          anchor = null;
        }

        if (column !== null) {
          columnTracking.tracker.release(column);
          column = null;
        }
      },
    };
  };

  /**
   * Adds a function that is told about the cell changes `afterChange` does not report while a cell value
   * layer is registered (`_setValueOverlay()`): a change set the layer holds back (PendingChanges fires its
   * `afterChange` on commit), told as soon as the set is applied, and the values the layer gives up
   * without a write (a discard, a reverted cell, an undo of a pending edit), told by the layer through
   * `_notifyHeldChanges()`. The function receives what `afterChange` would: the changes with visual rows
   * and the change source. It is for a plugin that keeps state in step with the values the grid shows and
   * learns about them from `afterChange`: add the same function here. The commit's `afterChange` reports the
   * held changes again, under the layer's own source; a listener that must not hear a change twice skips
   * that call (`_isReportingHeldChanges()`). Adding a function that is already there changes nothing.
   *
   * @private
   * @param {Function} listener The function to add.
   * @param {number} [orderIndex=0] Its place among the listeners, as the order index of `addHook()`: pass
   * the one the function has as an `afterChange` listener.
   */
  this._addHeldChangesListener = function(
    listener: (changes: CellChange[], source: string) => void, orderIndex: number = 0
  ) {
    addHeldChangesListener(listener, orderIndex);
  };

  /**
   * Removes a function `_addHeldChangesListener()` added. Removing one that is not there changes nothing.
   *
   * @private
   * @param {Function} listener The function to remove.
   */
  this._removeHeldChangesListener = function(listener: (changes: CellChange[], source: string) => void) {
    removeHeldChangesListener(listener);
  };

  /**
   * Tells the functions `_addHeldChangesListener()` added about cells whose shown value changed with no
   * write: the cell value layer calls it when it gives values up.
   *
   * @private
   * @param {Array} changes The changes, in the `afterChange` format.
   * @param {string} source The change source.
   * @param {boolean} [discarded=false] `true` when the user threw the values away (a discard), not when a
   * restore put others back (an undo): `_isNotifyingDiscardedChanges()` answers it while the call runs.
   */
  this._notifyHeldChanges = function(changes: CellChange[], source: string, discarded: boolean = false) {
    const wasNotifyingDiscarded = isNotifyingDiscardedChanges;

    isNotifyingDiscardedChanges = discarded;

    try {
      notifyHeldChanges(changes, source);
    } finally {
      isNotifyingDiscardedChanges = wasNotifyingDiscarded;
    }
  };

  /**
   * Tells whether the held changes listeners hear values the cell value layer discarded now. AsyncValues
   * keeps a request running then: a discard neither waits for a request nor cancels it.
   *
   * @private
   * @returns {boolean}
   */
  this._isNotifyingDiscardedChanges = function(): boolean {
    return isNotifyingDiscardedChanges;
  };

  /**
   * Fires `afterChange` for changes that were held back: the cell value layer calls it when it writes them
   * to the data source. The functions `_addHeldChangesListener()` added heard these changes when they were
   * made, and `_isReportingHeldChanges()` answers `true` while the call runs.
   *
   * @private
   * @param {Array} changes The changes, in the `afterChange` format.
   * @param {string} source The change source.
   * @fires Hooks#afterChange
   */
  this._reportHeldChanges = function(changes: CellChange[], source: string) {
    const wasReporting = isReportingHeldChanges;

    isReportingHeldChanges = true;

    try {
      instance.runHooks('afterChange', changes, source);
    } finally {
      isReportingHeldChanges = wasReporting;
    }
  };

  /**
   * Tells whether the `afterChange` call that runs now reports changes that were held back, which the
   * functions `_addHeldChangesListener()` added have heard already.
   *
   * @private
   * @returns {boolean}
   */
  this._isReportingHeldChanges = function(): boolean {
    return isReportingHeldChanges;
  };

  /**
   * Adds a function that is told when a change set is dropped: the set waited for its validators while
   * `loadData()` replaced the data, so it is never applied and fires no `beforeChangeRender` and no
   * `afterChange` (see `validateAndApplyChanges()`). The function receives the change array the other
   * change hooks received, the change source, and the changes of the set a validator rejected under
   * `allowInvalid: false` (taken out of that array before the drop, so a listener that writes the set again
   * can still tell what the user asked for). It is for a plugin that acted on a change before
   * validation and has to take that back: the Formulas plugin writes a change into the engine from
   * `afterSetDataAtCell`. Adding a function that is already there changes nothing.
   *
   * @private
   * @param {Function} listener The function to add.
   */
  this._addDroppedChangesListener = function(
    listener: (changes: CellChange[], source: string | undefined, rejectedChanges: CellChange[]) => void
  ) {
    if (!droppedChangesListeners.includes(listener)) {
      droppedChangesListeners.push(listener);
    }
  };

  /**
   * Removes a function `_addDroppedChangesListener()` added. Removing one that is not there changes
   * nothing.
   *
   * @private
   * @param {Function} listener The function to remove.
   */
  this._removeDroppedChangesListener = function(
    listener: (changes: CellChange[], source: string | undefined, rejectedChanges: CellChange[]) => void
  ) {
    const index = droppedChangesListeners.indexOf(listener);

    if (index !== -1) {
      droppedChangesListeners.splice(index, 1);
    }
  };

  /**
   * Adds a function that can bring a row a hiding feature of its own keeps off screen back into view, the
   * Pagination plugin's page change. Core calls it when a reveal is prepared (`_prepareRowReveal()`), and it
   * returns the function that does the reveal later: that one receives a visual row and returns `true` when it
   * changed what is shown so the row can be rendered. The feature decides there whether the reveal still applies
   * to what it showed when the reveal was prepared. Adding a function that is already there changes nothing.
   *
   * @private
   * @param {Function} revealer The function to add.
   */
  this._addRowRevealer = function(revealer: () => (visualRow: number) => boolean) {
    if (!rowRevealers.includes(revealer)) {
      rowRevealers.push(revealer);
    }
  };

  /**
   * Removes a function `_addRowRevealer()` added. Removing one that is not there changes nothing.
   *
   * @private
   * @param {Function} revealer The function to remove.
   */
  this._removeRowRevealer = function(revealer: () => (visualRow: number) => boolean) {
    const index = rowRevealers.indexOf(revealer);

    if (index !== -1) {
      rowRevealers.splice(index, 1);
    }
  };

  /**
   * Prepares a reveal of a row with the functions `_addRowRevealer()` added, each told what is shown now. The
   * returned function asks them, in the order they were added, to bring a visual row into view until the row can
   * be rendered. Only an editor that waits for its validator prepares one (`BaseEditor`), when the wait starts, and
   * uses it when a rejected value reopens the editor on its record: a plain `selectCell()` on a row off screen keeps
   * doing what it did.
   *
   * @private
   * @returns {Function} Takes a visual row and returns whether that row can be rendered now.
   */
  this._prepareRowReveal = function(): (visualRow: number) => boolean {
    const reveals = rowRevealers.map(revealer => revealer());

    return (visualRow: number): boolean => {
      const isRenderable = () => instance.rowIndexMapper.getRenderableFromVisualIndex(visualRow) !== null;

      if (isRenderable()) {
        return true;
      }

      for (const reveal of reveals) {
        if (reveal(visualRow) && isRenderable()) {
          return true;
        }
      }

      return false;
    };
  };

  /**
   * Tells a plugin whether the data the settings describe is still to be loaded, which is the case only
   * while `_applySettingsAndData()` applies its settings, before its load. Work that needs that load (a
   * check of the incoming data, a sheet the load fills) waits for it then; once the load has run, it does
   * the work at once.
   *
   * @private
   * @returns {boolean}
   */
  this._isDataLoadPending = function() {
    return dataWorkPhase === 'configure';
  };

  /**
   * Tells a plugin whether the meta phase running now is one `_applySettingsAndData()` held back for its own
   * load, which is the case only between that load and the `onDataReady()` pass. A full settings update made
   * from a listener in the same call (an `afterLoadData` listener) runs its meta phase outside this window,
   * so a plugin that skips work already done by the load skips it for the call's own meta phase only.
   *
   * @private
   * @returns {boolean}
   */
  this._isHeldMetaPhaseRunning = function() {
    return dataWorkPhase === 'meta';
  };

  /**
   * Tells a plugin whether its ready step runs in the grid's init pass: before the `init` hook and the first
   * render, with the renders the steps ask for held. A step that needs a drawn grid leaves that work to the
   * first render then.
   *
   * @private
   * @returns {boolean}
   */
  this._isRunningInitReadySteps = function() {
    return initReadyStepsRunning;
  };

  /**
   * Reads what decides the columns of a grid: the number of columns the `columns` option, the schema, or the data
   * resolves to, and the property each one reads.
   *
   * @private
   * @param {boolean} [cappedByMapper] `true` to read the layout the index mappers were built for: the count never
   * exceeds their length. A wrapper may append to the array it passed as `columns` before it calls
   * `updateSettings()`, so the grid already counts the new column while its mappers and property cache do not. The
   * mappers can only be longer than the layout (the `min*` options append columns), never shorter, so the cap
   * leaves every other read as it was.
   * @param {boolean} [fillIndexHoles] `true` to name a column without `data` by its own index when the rows are
   * arrays, as the `columns` path compares layouts.
   * @returns {ColumnLayout}
   */
  function readColumnLayout(cappedByMapper = false, fillIndexHoles = false): ColumnLayout {
    const initialCount = instance.getInitialColumnCount();
    const count = cappedByMapper ?
      Math.min(initialCount, instance.columnIndexMapper.getNumberOfIndexes()) :
      initialCount;
    const props = datamap.colToPropCache.slice();

    if (fillIndexHoles && instance.dataType === 'array') {
      // On rows that are arrays, a column without `data` reads the source column at its own index, so it names the
      // same property as `data: <index>` does.
      for (let index = 0; index < count; index += 1) {
        if (props[index] === undefined) {
          props[index] = index;
        }
      }
    }

    return { count, props };
  }

  /**
   * Reads the sort and the filter conditions the grid holds, as they stand before the column state starts over.
   *
   * @private
   * @returns {object} The sorting plugin that holds a sort and the Filters plugin that holds conditions, `null` for
   * each one that does not.
   */
  function readRowStateOfColumns() {
    const sortingPlugins = [instance.getPlugin('columnSorting'), instance.getPlugin('multiColumnSorting')];
    const filters = instance.getPlugin('filters') as FiltersPluginLike | undefined;

    return {
      sorting: (sortingPlugins as (SortingPluginLike | undefined)[])
        .find(plugin => plugin?.isSorted() === true) ?? null,
      filters: filters?.enabled === true && filters.exportConditions().length > 0 ? filters : null,
    };
  }

  /**
   * Clears the sort and the filter conditions that the column state restart of the last data update left behind. The
   * column states are gone by now, so a sort returns the rows to their unsorted order and the cleared filter shows the
   * rows it trimmed, and the indicators match the rows.
   *
   * @private
   */
  function clearRowStateAfterDataUpdate(): void {
    const rowState = rowStateToClearAfterDataUpdate;

    rowStateToClearAfterDataUpdate = null;
    rowState?.sorting?.clearSort();

    if (rowState?.filters) {
      rowState.filters.clearConditions();
      rowState.filters.filter();
    }
  }

  /**
   * Checks whether a settings update changed the columns the grid resolves, comparing them with the layout read
   * before the update.
   *
   * @private
   * @param {ColumnLayout|null} previousLayout The layout read before the update, `null` when the update could not
   * change it.
   * @param {boolean} [tolerateAppend] `true` for the `columns` path: columns added after the existing ones, or
   * dropped from the end, leave the layout as it was, because the `columns` option names every column and the
   * ones that remain keep their place.
   * @returns {boolean}
   */
  function hasColumnLayoutChanged(previousLayout: ColumnLayout | null, tolerateAppend = false): boolean {
    if (previousLayout === null) {
      return false;
    }

    const layout = readColumnLayout(false, tolerateAppend);
    const isUnchanged = tolerateAppend ?
      isColumnLayoutKept(previousLayout, layout) :
      isSameColumnLayout(previousLayout, layout);

    return !isUnchanged;
  }

  /**
   * Throws for an option the library no longer supports, then warns about the options that were removed.
   *
   * @private
   * @param {object} settings A settings object (see {@link Options}).
   */
  function assertSupportedSettings(settings: SettingsUpdate): void {
    if (isDefined(settings.rows)) {
      throwWithCause('The "rows" setting is no longer supported. Do you mean startRows, minRows or maxRows?');
    }
    if (isDefined(settings.cols)) {
      throwWithCause('The "cols" setting is no longer supported. Do you mean startCols, minCols or maxCols?');
    }
    if (isDefined(settings.ganttChart)) {
      throwWithCause('Since 8.0.0 the "ganttChart" setting is no longer supported.');
    }

    warnAboutRemovedOptions(settings as Record<string, unknown>);
  }

  /**
   * Writes one option of an `updateSettings()` payload onto the global meta.
   *
   * @private
   * @param {object} settings A settings object (see {@link Options}).
   * @param {string} key The name of the option to write.
   */
  function applyUpdatedSetting(settings: SettingsUpdate, key: string): void {
    // An `editor` of `true` names no editor, so it reads as "the setting was not passed" — and a
    // setting that is not passed leaves the previous value alone. Writing the boolean here would
    // bypass `normalizeEditorSetting()`, which only runs on the layer `updateMeta` calls, and
    // park a bare `true` on the global meta for every cell to inherit.
    const isUnpassedEditor = key === 'editor' && settings[key] === true;
    // Same shape for a `cell` that is not an array: the meta phase (`applyCellOption()`) cannot apply it and says
    // so, so parking it here would leave `getSettings().cell` reporting a value the grid never used
    // while the previously declared entries are what actually survive.
    const isUnusableCell = key === 'cell' && !Array.isArray(settings[key]);

    if (isUnpassedEditor || isUnusableCell) {
      return;
    }

    const previousValue = globalMeta[key];

    globalMeta[key] = settings[key];

    // `alter()`, ManualColumnFreeze and UndoRedo change a frozen count directly on the table meta.
    // That creates an own property which shadows the global value written above, so a later
    // `updateSettings()` would be ignored. Drop the shadow when the value really changes. A wrapper
    // re-sends every prop on each commit, and an unchanged value must not undo the state kept there.
    // Only the frozen counts are handled: other own table-meta values (the theme options) are shadows
    // kept on purpose.
    if (FROZEN_COUNT_OPTIONS.has(key) && settings[key] !== previousValue) {
      Reflect.deleteProperty(tableMeta, key);

      // The two column names share the `_fixedColumnsStart` backing field.
      if (key === 'fixedColumnsStart' || key === 'fixedColumnsLeft') {
        Reflect.deleteProperty(tableMeta, '_fixedColumnsStart');
      }
    }
  }

  /**
   * Re-syncs the grid's accessible name and description on the root element when an `updateSettings()`
   * payload names `ariaLabel`, `ariaLabelledby`, or `ariaDescribedby`.
   *
   * @private
   * @param {object} settings A settings object (see {@link Options}).
   */
  function syncRootAccessibleName(settings: SettingsUpdate): void {
    const namesOption = ['ariaLabel', 'ariaLabelledby', 'ariaDescribedby']
      .some(optionName => hasOwnProperty(settings, optionName));

    if (namesOption && instance.view) {
      instance.view.updateRootAccessibleName();
    }
  }

  /**
   * Merges an `updateSettings()` payload into the grid, option by option. The class names and the hook
   * callbacks go through their own registration, `data` and `language` are applied later, and every other
   * option is written onto the global meta on an update (the initial settings already live there).
   *
   * @private
   * @param {object} settings A settings object (see {@link Options}).
   * @param {boolean} init `true` while the grid initializes.
   * @returns {boolean} `true` when the payload changed the grid-level `type` to another one.
   */
  function mergeSettingsIntoMeta(settings: SettingsUpdate, init: boolean): boolean {
    let i;

    // An init-only option refuses an update, so a payload that names one is refused as a whole, before
    // the options in front of it are written.
    if (!init) {
      metaManager.assertNoInitOnlyUpdates(settings as Record<string, unknown>);
    }

    // eslint-disable-next-line no-restricted-syntax
    for (i in settings) {
      if (i === 'data' || i === 'language') {
        // Do nothing. loadData and language change will be triggered later

      } else if (i === 'className') {
        setClassName('className', settings.className);

      } else if (i === 'tableClassName' && instance.table) {
        setClassName('tableClassName', settings.tableClassName);

        instance.view._wt.wtOverlays.syncOverlayTableClassNames();

      } else if (Hooks.getSingleton().isRegistered(i) || Hooks.getSingleton().isDeprecated(i)) {
        registerSettingsHook(i, settings[i] as HookCallback | HookCallback[] | null | undefined);

      } else if (!init && hasOwnProperty(settings, i)) { // Update settings
        applyUpdatedSetting(settings, i);
      }
    }

    // The loop above writes the options one by one, and `type` is only a name there. Expand it once all of
    // them are in, so an `editor`, `renderer` or `validator` of the same payload wins over the type.
    if (init) {
      return false;
    }

    syncRootAccessibleName(settings);

    return metaManager.updateGlobalTypeFromSettings(settings as Record<string, unknown>);
  }

  /**
   * Picks the theme of a grid that is initializing: the `theme` option, then `themeName`, then the class
   * name already on the root container, then the theme manager's own.
   *
   * @private
   * @param {object} settings A settings object (see {@link Options}).
   * @param {string|undefined} rootContainerThemeClassName The theme class name found on the root container.
   * @param {boolean} themeOptionExists Whether the payload names `theme`.
   * @param {boolean} themeNameOptionExists Whether the payload names `themeName`.
   */
  function initializeTheme(
    settings: SettingsUpdate,
    rootContainerThemeClassName: string | undefined,
    themeOptionExists: boolean,
    themeNameOptionExists: boolean
  ): void {
    let themeName;

    if (themeOptionExists && typeof settings.theme === 'string') {
      themeName = settings.theme;

    } else if (
      themeNameOptionExists &&
      typeof settings.themeName === 'string' &&
      settings.themeName &&
      !themeOptionExists
    ) {
      themeName = settings.themeName;
      tableMeta.theme = settings.themeName;
      tableMeta.themeName = undefined;

    } else if (rootContainerThemeClassName) {
      themeName = rootContainerThemeClassName;

    } else if (instance.themeManager) {
      themeName = instance.themeManager.getClassName();
    }

    instance.useTheme(themeName ?? null);
  }

  /**
   * Initializes or updates the theme manager from a `theme` option given as an object.
   *
   * @private
   * @param {object} theme The `theme` option, a theme config or a theme builder.
   */
  function applyThemeObject(theme: GridSettings['theme']): void {
    if (instance.themeManager === null) {
      // Read the overrides from `tableMeta`, not from this payload. The options may have been
      // set by an earlier call, and the manager being rebuilt here starts with none of them.
      initializeThemeManager(theme as ThemeBuilder, readStoredThemeOverrides());
      instance.useTheme(instance.themeManager!.getClassName());

    } else {
      let themeObject;

      if (typeof (theme as { getThemeConfig?: () => unknown }).getThemeConfig !== 'function') {
        themeObject = registerTheme(theme as Parameters<typeof registerTheme>[0]);
      } else {
        themeObject = theme as ThemeBuilder;
      }

      instance.themeManager!.update(themeObject);
      instance.useTheme(instance.themeManager!.getClassName());
    }
  }

  /**
   * Moves a grid that is already initialized to the theme an update names, when that differs from the
   * current one.
   *
   * @private
   * @param {object} settings A settings object (see {@link Options}).
   * @param {string|undefined} rootContainerThemeClassName The theme class name found on the root container.
   * @param {boolean} themeOptionExists Whether the payload names `theme`.
   * @param {boolean} themeNameOptionExists Whether the payload names `themeName`.
   */
  function updateTheme(
    settings: SettingsUpdate,
    rootContainerThemeClassName: string | undefined,
    themeOptionExists: boolean,
    themeNameOptionExists: boolean
  ): void {
    const currentThemeName = instance.getCurrentThemeName();

    // Use `theme` option if it's a string and differs from current theme (takes priority over `themeName`).
    if (themeOptionExists && typeof settings.theme === 'string' && currentThemeName !== settings.theme) {
      // `destroy()`, not `unmount()`. Unmounting removes the style node but leaves the manager
      // subscribed to the shared theme object, so the next theme change re-injects its scoped
      // rules and the grid gets stuck on whatever override the dead manager still holds.
      instance.themeManager?.destroy();
      instance.useTheme(settings.theme);

    // Use `themeName` option if `theme` is not provided and the name differs from current theme.
    } else if (themeNameOptionExists && !themeOptionExists && currentThemeName !== settings.themeName) {
      // `destroy()`, not `unmount()`. Unmounting removes the style node but leaves the manager
      // subscribed to the shared theme object, so the next theme change re-injects its scoped
      // rules and the grid gets stuck on whatever override the dead manager still holds.
      instance.themeManager?.destroy();
      tableMeta.theme = settings.themeName;
      tableMeta.themeName = undefined;
      instance.useTheme(settings.themeName!);

    // Initialize or update the themeManager when theme is an object.
    } else if (
      isRootInstance(instance) &&
      !rootContainerThemeClassName &&
      isObject(settings.theme)
    ) {
      applyThemeObject(settings.theme);
    }
  }

  /**
   * Applies the `theme` and `themeName` options of a settings payload.
   *
   * @private
   * @param {object} settings A settings object (see {@link Options}).
   * @param {boolean} init `true` while the grid initializes.
   */
  function applyThemeSettings(settings: SettingsUpdate, init: boolean): void {
    const rootContainerThemeClassName = getThemeClassName(instance.rootContainer);
    const themeNameOptionExists = hasOwnProperty(settings, 'themeName');
    const themeOptionExists = hasOwnProperty(settings, 'theme');

    if (themeNameOptionExists && themeOptionExists) {
      warn('Both `theme` and `themeName` are defined in your configuration. ' +
      'These options are aliases and cannot be used together. ' +
      'The `themeName` option will be ignored.');
    }

    // Update the theme via the `theme` or `themeName` option as a string or undefined.
    if (init) {
      initializeTheme(settings, rootContainerThemeClassName, themeOptionExists, themeNameOptionExists);
    } else {
      updateTheme(settings, rootContainerThemeClassName, themeOptionExists, themeNameOptionExists);
    }
  }

  /**
   * Warns, once per instance, about a `cell` option that is neither an array nor `null` or `undefined`.
   *
   * Any non-array is a mistake worth surfacing, most often a single entry that was not wrapped in
   * an array. Ignoring it in silence would leave the previously declared entries in place and look like
   * the call did nothing at all. Such a value never reaches the global meta either (see the two filters
   * that drop it), so "ignored" covers `getSettings().cell` as well as the cell meta. Warned once per
   * instance, because a wrapper that re-sends its settings on every render would otherwise repeat it on
   * every commit.
   *
   * @private
   * @param {object} settings A settings object (see {@link Options}).
   * @param {boolean} isCellOptionRestated Whether the payload restates `cell` as an array.
   */
  function warnAboutInvalidCellOption(settings: SettingsUpdate, isCellOptionRestated: boolean): void {
    if (settings.cell !== undefined && settings.cell !== null && !isCellOptionRestated) {
      warnOnce(instance.rootElement, 'Core.invalidCellOption',
        'The "cell" option must be an array of objects. The passed value was ignored, and the previously ' +
        'declared entries were kept. Wrap a single entry in an array: cell: [{ row: 0, col: 0, ... }].');
    }
  }

  /**
   * Writes cell meta entries back by their physical coordinates.
   *
   * @private
   * @param {Array} entries The `{ physicalRow, physicalColumn, key, value }` entries to write.
   */
  function replayCellMetas(entries: CellOptionMetaEntry[]): void {
    entries.forEach(({ physicalRow, physicalColumn, key, value }) => {
      metaManager.setCellMeta(physicalRow, physicalColumn, key, value);
    });
  }

  /**
   * Writes back the cell meta a caller kept with a set of rows (see `_applySettingsAndData()`). An entry is
   * dropped when its row or column is not part of the loaded data: past the end, or one the load appended to
   * reach `minRows`, `minSpareRows`, `minCols` or `minSpareCols`. The caller's data can be shorter than when
   * the meta was kept, and meta written there would land on a filler row, or on a row an `auto` append adds
   * later, since an `auto` insert shifts no meta. A row that was a filler when the meta was set is part of
   * the caller's data by the time it comes back, so it keeps its meta.
   *
   * The fillers are the last ones inside the source data (`DataMap#isTrailingFillerRow`/`Column` past the
   * source size answers `true` with no filler at all), so a column a `columns` entry adds past the width of
   * the data is not taken for one.
   *
   * @private
   * @param {object} keptCellMetas The user-set meta and the invalid marks to write back.
   */
  function replayKeptCellMetas(keptCellMetas: KeptCellMetas): void {
    const rowCount = instance.rowIndexMapper.getNumberOfIndexes();
    const columnCount = instance.columnIndexMapper.getNumberOfIndexes();
    const sourceRowCount = instance.countSourceRows();
    const sourceColumnCount = instance.countSourceCols();
    const isFiller = ({ physicalRow, physicalColumn }: { physicalRow: number, physicalColumn: number }) =>
      (physicalRow < sourceRowCount && datamap.isTrailingFillerRow(physicalRow)) ||
      (physicalColumn < sourceColumnCount && datamap.isTrailingFillerColumn(physicalColumn));
    const isLoaded = (entry: { physicalRow: number, physicalColumn: number }) =>
      entry.physicalRow < rowCount && entry.physicalColumn < columnCount && !isFiller(entry);

    replayCellMetas(keptCellMetas.userDefined.filter(isLoaded));
    metaManager.restoreInvalidCellMetas(keptCellMetas.invalid.filter(isLoaded));
  }

  /**
   * Runs a write with the meta manager filing it as declarative `cell`-option meta.
   *
   * @private
   * @param {Function} write The write to run while recording.
   */
  function recordCellOptionMeta(write: () => void): void {
    metaManager.startCellOptionMetaRecording();

    try {
      write();
    } finally {
      metaManager.endCellOptionMetaRecording();
    }
  }

  /**
   * Clears the cell and column meta caches. Three kinds of write are snapshotted beforehand and
   * replayed afterward so they survive the clear instead of being discarded: meta set imperatively
   * through `setCellMeta` (for example, by the user or the context menu - GitHub issue #4446), meta
   * applied from the declarative `cell` option on an earlier call (GitHub issue #5661), and failed
   * validation results, which the validation flow writes straight onto the meta object rather than
   * through `setCellMeta`, so neither snapshot above can see them (GitHub issue #7553).
   *
   * @private
   * @param {boolean} isCellOptionRestated Whether the call restates the `cell` option, which replaces the
   * entries an earlier call declared.
   */
  function resetMetaCaches(isCellOptionRestated: boolean): void {
    const cellOptionCellMetas = isCellOptionRestated ? [] : metaManager.getCellOptionCellMetas();
    const userDefinedCellMetas = metaManager.getUserDefinedCellMetas();
    // Failed validation results are written straight onto the cell meta by `validateCell`, never
    // through `setCellMeta`, so the snapshot above structurally cannot see them. Without this, an
    // `updateSettings` call that merely re-states `cells` or `columns` - which every React render
    // with a `<HotColumn>` child does - silently drops the invalid-cell highlight while the cell
    // keeps the bad value.
    const invalidCellMetas = metaManager.getInvalidCellMetas();

    metaManager.clearCache();

    // Both snapshots are keyed by physical coordinates, so every value goes back onto the record it was
    // resolved to rather than onto whatever record now sits at the same visual position.
    //
    // The two replays cannot disagree, so their relative order carries no meaning: a key is filed under
    // exactly one origin, and an imperative write over a `cell`-option value has already moved that key
    // out of the option's bucket. What does matter is that both run before the restated `cell` option is
    // applied (`applyCellOption()`), which has to win over either (preserving legacy behavior). The carried-over option is
    // replayed inside its own scope, so it stays filed as declarative and the next update carries it
    // over again.
    if (cellOptionCellMetas.length > 0) {
      recordCellOptionMeta(() => replayCellMetas(cellOptionCellMetas));
    }

    // Replay before the column and `cell` option re-application, so that a value re-stated through
    // the declarative `cell` option still wins on a direct conflict (preserving legacy behavior).
    replayCellMetas(userDefinedCellMetas);

    metaManager.restoreInvalidCellMetas(invalidCellMetas);
  }

  /**
   * Re-applies the `columns` setting onto the column meta layer.
   *
   * @private
   * @param {number} columnsCount The number of leading columns to apply the setting to.
   */
  function applyColumnMeta(columnsCount: number): void {
    const columnSetting = tableMeta.columns;

    if (!columnSetting) {
      return;
    }

    for (let columnIndex = 0; columnIndex < columnsCount; columnIndex++) {
      // Use settings provided by user
      const column = isFunction(columnSetting)
        ? (columnSetting as (columnIndex: number) => Record<string, unknown>)(columnIndex)
        : columnSetting[columnIndex];

      if (column) {
        metaManager.updateColumnMeta(columnIndex, column);
      }
    }
  }

  /**
   * Puts the column configuration on the column meta layer before the data phase, where it can be.
   *
   * The column configuration must reach the meta layer BEFORE the data phase. `replaceData()`
   * both renders and runs the source-data validators, and each of them resolves a column's renderer
   * and its `sourceDataValidator` from the column meta layer - so a call that shortens `columns`
   * would otherwise paint the new data with the PREVIOUS column's renderer, and validate it against
   * the previous column's rule, blanking the source value when `allowInvalid` is `false`
   * (GitHub issue #5543).
   *
   * Only the array form is resolved this early. Its length is a physical column count that needs no
   * dataset, so it is correct here whatever `data` does in the same payload. A `columns` FUNCTION
   * has no such count before the data phase (`getInitialColumnCount()` would read the previous
   * dataset width), and probing it here would also call the user's function a second time per
   * column, per call. The meta phase stays authoritative for both forms.
   *
   * @private
   * @param {object} settings A settings object (see {@link Options}).
   * @param {boolean} isCellOptionRestated Whether the call restates the `cell` option.
   * @param {boolean} defersDataWork Whether the data the settings describe is loaded after this call.
   * @returns {{earlyColumnsSetting: Array|null, resetsColumnMetaBeforeLoad: boolean}} The array applied
   * early (`null` when none was), and whether the column meta was reset for a form that cannot be.
   */
  function applyColumnMetaBeforeLoad(
    settings: SettingsUpdate, isCellOptionRestated: boolean, defersDataWork: boolean
  ): { earlyColumnsSetting: unknown[] | null, resetsColumnMetaBeforeLoad: boolean } {
    const earlyColumnsSetting = settings.columns !== undefined && Array.isArray(tableMeta.columns)
      ? tableMeta.columns
      : null;

    if (earlyColumnsSetting !== null) {
      resetMetaCaches(isCellOptionRestated);
      // The bound is the array's own length, NOT `countCols()`. `countCols()` caps at `maxCols` and
      // counts the columns on SCREEN, while this walks PHYSICAL indexes, and the two diverge as soon
      // as a column is trimmed: with `maxCols: 2`, three `columns` entries and physical column 0
      // trimmed, the screen shows physical 1 and 2 while a `countCols()` bound stops at
      // physical 1, so physical 2 renders with nothing from `columns`.
      applyColumnMeta(earlyColumnsSetting.length);
    }

    const resetsColumnMetaBeforeLoad = defersDataWork && earlyColumnsSetting === null &&
      settings.columns !== undefined;

    if (resetsColumnMetaBeforeLoad) {
      resetMetaCaches(isCellOptionRestated);
    }

    return { earlyColumnsSetting, resetsColumnMetaBeforeLoad };
  }

  /**
   * The data phase of a call whose grid has an external data source (the DataProvider plugin).
   *
   * @private
   * @param {object} settings A settings object (see {@link Options}).
   * @param {boolean} init `true` while the grid initializes.
   * @param {object} previousDataSource The `dataProvider` value before the payload merged, and whether the grid
   * was server-backed then.
   * @param {Function} dataUpdateFunction `loadData()` on the first run, `updateData()` after it.
   */
  function applyExternalDataPhase(
    settings: SettingsUpdate,
    init: boolean,
    previousDataSource: PreviousDataSource,
    dataUpdateFunction: (data: unknown[], source: string) => void
  ): void {
    // When dataProvider is a complete server-backed config, ignore static data, the plugin loads rows.
    if (settings.data) {
      warn('The "data" setting is ignored when "hasExternalDataSource" returns `true`.');
    }

    // Replace the in-memory placeholder only when DataProvider fetches the rows again: at init, or when the update
    // sends `dataProvider` and replaces it, turns the grid server-backed (an object completed in place and sent
    // again), or sends the same object beside `columns`. A payload without `dataProvider` does not re-apply the
    // plugin, and a `data` payload or the same object sent alone does not refetch, so either would empty the grid
    // with nothing to refill it. With `columns`, the placeholder also keeps the index maps, and so the sort the
    // refetch reads, which the `columns` branch below would re-initialize.
    const shouldSyncExternalPlaceholderData = init || (hasOwnProperty(settings, 'dataProvider') && (
      !previousDataSource.isExternal ||
      settings.dataProvider !== previousDataSource.dataProvider ||
      settings.columns !== undefined
    ));

    if (shouldSyncExternalPlaceholderData) {
      dataUpdateFunction([], 'updateSettings');
    } else if (settings.columns !== undefined) {
      datamap.createMap();
      instance.initIndexMappers();
    }
  }

  /**
   * Loads the data a settings payload describes, or rebuilds the data map when only the columns or the
   * schema changed.
   *
   * @private
   * @param {object} settings A settings object (see {@link Options}).
   * @param {boolean} init `true` while the grid initializes.
   * @param {ColumnLayout|null} previousColumnLayout The column layout read before the payload merged, `null`
   * when the payload could not change it.
   * @param {object} previousDataSource The `dataProvider` value before the payload merged, and whether the grid
   * was server-backed then.
   * @param {Function} dataUpdateFunction `loadData()` on the first run, `updateData()` after it.
   */
  function applyDataPhase(
    settings: SettingsUpdate,
    init: boolean,
    previousColumnLayout: ColumnLayout | null,
    previousDataSource: PreviousDataSource,
    dataUpdateFunction: (data: unknown[], source: string) => void
  ): void {
    // Load data or create data map
    if (instance.runHooks('hasExternalDataSource') === true) {
      applyExternalDataPhase(settings, init, previousDataSource, dataUpdateFunction);

    } else if (settings.data === undefined && tableMeta.data === undefined) {
      dataUpdateFunction(null as unknown as unknown[], 'updateSettings'); // data source created just now

    } else if (settings.data !== undefined) {
      // `updateData()` keeps the index state, which would now apply to the properties of a new schema or to the
      // columns of a new `columns` option. A wrapper sends `data` with every call, so `columns` reaches this branch
      // beside it. The replacement compares the layouts and starts the state over when they differ. Columns added
      // after the existing ones keep their place, and with them the state.
      pendingColumnLayoutCheck = previousColumnLayout === null ?
        null :
        { previousLayout: previousColumnLayout, columnsPath: settings.columns !== undefined };

      try {
        dataUpdateFunction(settings.data, 'updateSettings'); // data source given as option
      } finally {
        pendingColumnLayoutCheck = null;
      }

      // The filter that clears the conditions selects a cell again, which belongs to the same data update.
      focusGridManager.keepForeignFocusWhile(() => clearRowStateAfterDataUpdate());

    } else if (settings.columns !== undefined) {
      datamap.createMap();

      // The `column` property has changed - dataset may be expanded or narrowed down. The `loadData` do the same.
      instance.initIndexMappers();

    } else if (previousColumnLayout !== null && !tableMeta.columns) {
      // Without `columns`, a new `dataSchema` can change the number of columns and the property each one reads.
      // The index mappers and the column-to-property map start over when it did, as for `columns`. A schema that
      // only changes the default values of new rows leaves the grid as it is.
      datamap.createMap();

      if (hasColumnLayoutChanged(previousColumnLayout)) {
        instance.initIndexMappers();
      }
    }
  }

  /**
   * Writes the declarative `cell` option onto the cell meta, one entry at a time.
   *
   * Applied last, so a key restated here wins over both the column meta and any imperative value the
   * replay put back (preserving legacy behavior). The writes are filed as declarative rather
   * than user-defined - which also de-marks any imperative value for the same key - so a later call
   * that does not restate `cell` replays them, and `updateSettings({ cell: [] })` still removes every
   * previously declared entry.
   *
   * @private
   * @param {Array} cells The entries of the `cell` option.
   */
  function applyCellOption(cells: Record<string, unknown>[]): void {
    recordCellOptionMeta(() => {
      cells.forEach((cell: Record<string, unknown>) => {
        // `row` and `col` locate the entry - they are not cell meta. `setCellMetaObject` writes every own
        // key, so leaving them in stores the entry's *visual* coordinates on a meta object that
        // `getCellMeta` stamps with *physical* ones, and would put two junk keys per declared cell into
        // the replay snapshot.
        const { row, col, ...cellSettings } = cell;

        instance.setCellMetaObject(row as number, col as number, cellSettings);
      });
    });
  }

  /**
   * The meta phase of a settings call: re-applies the column and cell meta once the data is in place, then
   * announces the reset.
   *
   * @private
   * @param {object} settings A settings object (see {@link Options}).
   * @param {object} columnPhase What the column pass before the load did (see `applyColumnMetaBeforeLoad()`).
   * @param {boolean} isCellOptionRestated Whether the call restates the `cell` option.
   * @param {Array|null} restoredCellOptionMetas `cell`-option meta, by physical indexes, to put back instead of
   * applying `settings.cell` (see `_applySettingsAndData()`).
   * @param {object|null} keptCellMetas The user-set meta and invalid marks to put back (see `_applySettingsAndData()`).
   * @param {boolean} gridTypeChanged Whether the call changed the grid-level `type` to another one. The cells already
   * drawn keep what the previous type's renderer wrote onto their meta (the numeric alignment class, the checkbox
   * templates), so they are reset the way a `columns` change resets them.
   */
  function applyMetaPhase(
    settings: SettingsUpdate,
    columnPhase: { earlyColumnsSetting: unknown[] | null, resetsColumnMetaBeforeLoad: boolean },
    isCellOptionRestated: boolean,
    restoredCellOptionMetas: CellOptionMetaEntry[] | null,
    keptCellMetas: KeptCellMetas | null,
    gridTypeChanged: boolean
  ): void {
    const { earlyColumnsSetting, resetsColumnMetaBeforeLoad } = columnPhase;
    const clen = instance.countCols();

    // Clear the meta caches, unless the early column pass (`applyColumnMetaBeforeLoad()`) already did it for this
    // call.
    if (earlyColumnsSetting === null && !resetsColumnMetaBeforeLoad &&
        (settings.cell !== undefined || settings.cells !== undefined || settings.columns !== undefined ||
          gridTypeChanged)) {
      resetMetaCaches(isCellOptionRestated);
    }

    // The pass for everything the early one does not handle: a `columns` FUNCTION, and a payload that
    // does not name `columns` at all (an update still has to re-read a function that reads external
    // state). Skipped when the early pass ran, because it could not add anything: for an array,
    // `getInitialColumnCount()` returns `columns.length`, so `clen` can never exceed the bound the
    // early pass already used, and re-applying would only pay `extend()` a second time per column -
    // which the React and Angular wrappers, re-sending `columns` on every commit, would pay per render.
    if (clen > 0 && earlyColumnsSetting === null) {
      applyColumnMeta(clen);
    }

    // Before the `cell` option, for the reason `resetMetaCaches()` gives: a restated `cell` entry wins
    // over a value the user set on the same key.
    if (keptCellMetas !== null) {
      replayKeptCellMetas(keptCellMetas);
    }

    if (restoredCellOptionMetas !== null) {
      recordCellOptionMeta(() => replayCellMetas(restoredCellOptionMetas));

    } else if (isCellOptionRestated) {
      applyCellOption(settings.cell as Record<string, unknown>[]);
    }

    instance.runHooks('afterCellMetaReset');
  }

  /**
   * Checks whether a payload sends `columns` beside `data`, as a wrapper does with every change of its columns.
   * The function form is left out: counting its columns calls the user's function once per source column, and a
   * wrapper that writes it inline would pay that twice on every render.
   *
   * @private
   * @param {object} settings A settings object (see {@link Options}).
   * @returns {boolean}
   */
  function isColumnsPayloadWithData(settings: SettingsUpdate): boolean {
    return settings.data !== undefined && settings.columns !== undefined &&
      !isFunction(settings.columns) && !isFunction(tableMeta.columns);
  }

  /**
   * Reads the state an `updateSettings()` call must compare against, before the payload merges into the table meta.
   *
   * @private
   * @param {object} settings A settings object (see {@link Options}).
   * @param {boolean} init `true` while the grid initializes.
   * @returns {object} The `min*` sizes, the column layout (`null` when the payload cannot change it), the root
   * `height` and `width`, and the `dataProvider` value and whether the grid is server-backed, as they stand.
   */
  function readSettingsBaseline(settings: SettingsUpdate, init: boolean) {
    return {
      // A lowered minimum is compared with the value that sized the grid.
      previousMinimumSizes: {
        minRows: tableMeta.minRows,
        minSpareRows: tableMeta.minSpareRows,
        minCols: tableMeta.minCols,
        minSpareCols: tableMeta.minSpareCols,
      },
      // A call that carries `dataSchema`, or `columns` beside `data`, may change the columns the grid resolves, and
      // the data phase can only tell by comparing them with the ones the grid has now. Without `columns`, the schema
      // decides both the number of columns and the property each one reads. The key counts even when its value is
      // `undefined`, which falls back to the schema read off the data. A call with `columns` and no `data` starts
      // the index state over on its own branch, so it needs no baseline. A `columns` function is never compared (see
      // `isColumnsPayloadWithData()`), also beside a `dataSchema` on a grid that had no `columns`.
      previousColumnLayout: !firstRun && (
        (!tableMeta.columns && hasOwnProperty(settings, 'dataSchema') && !isFunction(settings.columns)) ||
        isColumnsPayloadWithData(settings)
      ) ? readColumnLayout(true, isColumnsPayloadWithData(settings)) : null,
      // The stored `height` and `width` before this call. An unreadable value is ignored by
      // `applyRootSize()`, and the stored setting must stay on the size the grid uses. On init the
      // meta already holds the user's value, so the fallback is the schema default, `undefined` for both.
      previousRootSize: {
        height: init ? undefined : tableMeta.height,
        width: init ? undefined : tableMeta.width,
      },
      previousDataSource: {
        dataProvider: tableMeta.dataProvider,
        isExternal: !init && hadExternalDataSource,
      },
    };
  }

  /**
   * Runs what follows the render of a settings call: the theme notification, the scroll owner refresh and the layout.
   *
   * @private
   * @param {boolean} init `true` while the grid initializes.
   * @param {boolean} themeOverridesChanged Whether the call changed the theme overrides.
   * @param {boolean} scrollOwnerChanged Whether the call moved the scroll owner of an axis.
   */
  function finishSettingsUpdate(init: boolean, themeOverridesChanged: boolean, scrollOwnerChanged: boolean): void {
    // Fired after the render, so a listener reading cell sizes sees the new density. The
    // manager can be gone by now: an `afterUpdateSettings` listener is free to move the grid to a
    // class-name theme, which tears the engine down.
    if (themeOverridesChanged && instance.themeManager) {
      instance.runHooks('afterSetTheme', instance.themeManager.getClassName(), false);
    }

    if (!init && instance.view && scrollOwnerChanged) {
      instance.view._wt.wtOverlays.updateMainScrollableElements();
    }

    if (isRootInstance(instance)) {
      layoutManager?.applyConfig(tableMeta.layout as LayoutConfig | undefined);
    }
  }

  /**
   * Hands the root element's inline size to `core/rootSize.ts` and puts back the stored value of an axis whose
   * new value could not be read.
   *
   * @private
   * @param {object} settings A settings object (see {@link Options}).
   * @param {boolean} init `true` while the grid initializes.
   * @param {object} previousRootSize The stored `height` and `width` before this call.
   * @returns {object} The outcome of `applyRootSize()`.
   */
  function applyRootSizeSettings(
    settings: SettingsUpdate,
    init: boolean,
    previousRootSize: { height: unknown, width: unknown }
  ): ReturnType<typeof applyRootSize> {
    // The root's inline `height`, `width`, and `overflow*` have one writer: `core/rootSize.ts`.
    const rootSize = applyRootSize(instance, settings, init);

    rootSize.ignoredAxes.forEach((axis) => {
      globalMeta[axis] = previousRootSize[axis];
    });

    return rootSize;
  }

  /**
   * Refreshes what an `updateSettings()` call made stale on an initialized grid and fires `afterUpdateSettings`.
   *
   * @private
   * @param {object} settings A settings object (see {@link Options}).
   */
  function notifySettingsUpdated(settings: SettingsUpdate): void {
    if (instance.view) {
      instance.view._wt.wtViewport.resetHasOversizedColumnHeadersMarked();
      instance.view._wt.exportSettingsAsClassNames();
      instance.view.invalidateIndexSizesCache();
      // `_getRowHeightFromSettings` answers from the new settings at once, so the engine has to follow
      // before a scroll draw that a suspended render does not stop.
      instance.view.syncRowHeightMode();
    }

    selection.updateHighlightClassNames();
    instance.renderChangeTracker.markAllChanged();
    getValidationMessages(instance)?.syncWithSettings();
    instance.runHooks('afterUpdateSettings', settings);

    // After the hook, so a plugin a listener turned on or off is picked up too. A scroll draw that a suspended
    // render does not stop must already know who measures the rows. A listener may have destroyed the grid.
    if (instance && !instance.isDestroyed && instance.view) {
      instance.view.syncExternalRowCalculator();
    }
  }

  /**
   * Runs a callback with rendering held and puts the hold back without a render. A step that renders
   * (a sort, a cell write, a data load) only marks the next render as full, so a caller whose own render
   * follows draws once. The counter is restored directly, never through `resumeRender()`, which would paint
   * once more.
   *
   * @private
   * @param {Function} callback The work to run while rendering is held.
   * @param {boolean} keepsEntryHold `true` to never restore the counter below the value it had on entry, so a
   * step that resumes once too often cannot release a suspension made before the call (the plugins' ready
   * steps at init). `false` to floor it at zero, so a listener that resumes the caller's own suspension takes
   * it away, as it would outside this call, and the render that follows is free to paint.
   */
  function holdRenderWhile(callback: () => void, keepsEntryHold: boolean): void {
    const renderState = instance as HotInstance & CoreInternals;
    const suspendedBefore = renderState.renderSuspendedCounter;

    renderState.renderSuspendedCounter = suspendedBefore + 1;

    try {
      callback();
    } finally {
      // Never below the floor: the counter must not go negative, because the next `suspendRender()` would not
      // hold. A suspension a step or listener made on its own is kept for its own `resumeRender()`.
      renderState.renderSuspendedCounter = Math.max(
        renderState.renderSuspendedCounter - 1,
        keepsEntryHold ? suspendedBefore : 0
      );
    }
  }

  /**
   * Paints the new rows when a settings call that carries `data` throws after its data phase. The data load no
   * longer paints on its own, so a listener that throws before `fitGridToSettings()` would leave the old rows on
   * screen over the new data. A failure of the paint itself is not reported: the error that ended the call is.
   * Only a `data` payload painted in the middle of a call before, so a `columns`, `dataSchema` or `dataProvider`
   * payload needs no repaint here.
   *
   * @private
   * @param {object} settings The settings of the call that threw.
   * @param {boolean} init `true` while the grid initializes.
   */
  function repaintAfterFailedDataCall(settings: SettingsUpdate, init: boolean): void {
    if (init || firstRun || settings.data === undefined || !instance.view || instance.isDestroyed) {
      return;
    }

    try {
      instance.render();
    } catch {
      // The error that ended the call is the one to report.
    }
  }

  /**
   * Runs the data phase of a settings call without painting. The data load renders on its own, and
   * `fitGridToSettings()` renders after the meta phase, so a call that carries `data` would paint the grid
   * twice. The grid being built renders at the end of its init pass, so it is left alone, and so is a payload
   * without `data`, `columns`, `dataSchema` or `dataProvider`: it paints nothing in the middle of the call, and
   * clearing the cell meta memo for it would make every meta read inside a `batch()` or `suspendRender()` run
   * the `cells` function and the meta hooks again.
   *
   * @private
   * @param {object} settings The settings of the call.
   * @param {Function} dataPhase The data phase.
   */
  function runDataPhaseWithoutRender(settings: SettingsUpdate, dataPhase: () => void): void {
    const canChangeData = ['data', 'columns', 'dataSchema', 'dataProvider']
      .some(key => hasOwnProperty(settings, key));

    if (firstRun || !canChangeData) {
      dataPhase();

      return;
    }

    holdRenderWhile(dataPhase, false);

    // The held render also skipped the start of a full render, which makes each stored cell meta run its
    // dynamic extension again. Without it a `cells()` function or an `afterGetCellMeta` listener that reads
    // values keeps its result for the old data until the call's own render.
    metaManager.invalidateMetaExtensions();
  }

  /**
   * Fits the number of rows and columns to the minimum sizes the settings now require and renders.
   *
   * @private
   * @param {boolean} init `true` while the grid initializes.
   * @param {object} previousMinimumSizes The `min*` values that sized the grid before this call.
   */
  function fitGridToSettings(init: boolean, previousMinimumSizes: MinimumSizes): void {
    // Before `adjustRowsAndCols()`, which only ever adds. When this call replaced the data, nothing is removed:
    // the data phase already sized the new axis to the merged values, so there is no surplus left to give back.
    if (!init) {
      grid.removeSurplusRowsAndCols(previousMinimumSizes);
    }

    grid.adjustRowsAndCols();
    // The ready steps this call made the plugins owe, run before its render. The call itself holds one pass,
    // so a call nested in another pass leaves them to the outermost one.
    runOwedReadySteps(1);

    if (instance.view && !firstRun) {
      instance.render();
    }
  }

  /**
   * The body of `updateSettings()`, run with recording suppressed. It is called directly, not through
   * the instance, so a spy on `updateSettings()` sees each call once.
   *
   * With `defersDataWork` set (only `_applySettingsAndData()` passes it), the data phase, the `min*`
   * sizing and the render are skipped, and the meta phase is returned instead of run, for the caller
   * to run once its data is loaded. A `columns` value the early column pass cannot apply (`null`, or a
   * function) resets the column meta before the caller's load, because that load validates and renders
   * through the column meta layer and would otherwise read the previous columns' types; the meta phase
   * applies the function form against the loaded data.
   *
   * @private
   * @param {object} settings A settings object (see {@link Options}).
   * @param {boolean} init `true` while the grid initializes.
   * @param {boolean} [defersDataWork=false] Whether the data the settings describe is loaded after this call.
   * @param {Array|null} [restoredCellOptionMetas=null] `cell`-option meta, by physical indexes, to put back in
   * the meta phase instead of applying `settings.cell` (see `_applySettingsAndData()`).
   * @param {object|null} [keptCellMetas=null] The user-set meta and invalid marks to put back in the meta phase
   * (see `_applySettingsAndData()`).
   * @param {object} [notifiedSettings] The settings `afterUpdateSettings` receives, `settings` by default: the
   * caller's key names where core applies a normalized payload (`withCallerFixedColumnsName()`).
   * @returns {Function|null} The held-back meta phase, or `null` when it ran.
   */
  function applySettings(
    settings: SettingsUpdate, init: boolean, defersDataWork = false,
    restoredCellOptionMetas: CellOptionMetaEntry[] | null = null,
    keptCellMetas: KeptCellMetas | null = null,
    notifiedSettings: SettingsUpdate = settings,
  ): (() => void) | null {
    const dataUpdateFunction = (firstRun ? instance.loadData : instance.updateData).bind(instance);

    assertSupportedSettings(settings);

    // The `columns` option (or the state its function form reads) may change in this call - drop
    // getColHeader's index translation cache so it rebuilds against the updated settings.
    columnsSettingIndexes = null;

    // Read before the payload merges into the table meta.
    const {
      previousMinimumSizes, previousColumnLayout, previousRootSize, previousDataSource,
    } = readSettingsBaseline(settings, init);

    const gridTypeChanged = mergeSettingsIntoMeta(settings, init);

    applyThemeSettings(settings, init);

    const themeOverridesChanged = applyThemeOverrides(settings, init);

    // The `cell` option is restated when this call passes an array - including an empty one, which is how a
    // caller removes every previously declared entry. A restatement replaces what the option declared
    // before, so the earlier entries are neither replayed nor merged.
    //
    // The test is `Array.isArray`, not `isDefined`: `isDefined(null)` is true, so a `cell: null` used to
    // clear the meta cache and then throw on `null.forEach`, leaving the instance with its cache wiped and
    // the rest of the update - render, dimensions, hooks - never run. `null` reads as "not passed" and is
    // ignored silently, the way the other nullable options are cleared.
    const isCellOptionRestated = Array.isArray(settings.cell);

    warnAboutInvalidCellOption(settings, isCellOptionRestated);

    const columnPhase = applyColumnMetaBeforeLoad(settings, isCellOptionRestated, defersDataWork);

    if (!defersDataWork) {
      runDataPhaseWithoutRender(
        settings,
        () => applyDataPhase(settings, init, previousColumnLayout, previousDataSource, dataUpdateFunction)
      );
    }

    if (!firstRun && settings.language) {
      setLanguage(settings.language);
    }

    const metaPhase = () => applyMetaPhase(
      settings, columnPhase, isCellOptionRestated, restoredCellOptionMetas, keptCellMetas, gridTypeChanged
    );

    if (!defersDataWork) {
      metaPhase();
    }

    // for the first run, we need to run the source data warnings after cell meta initialization
    // otherwise there is no access to `sourceDataValidator` function
    if (firstRun && !defersDataWork) {
      runSourceDataValidators(instance, 'init');
    }

    const rootSize = applyRootSizeSettings(settings, init, previousRootSize);

    if (!init) {
      notifySettingsUpdated(notifiedSettings);

      if (!instance || instance.isDestroyed) {
        return null;
      }
    }

    if (!defersDataWork) {
      fitGridToSettings(init, previousMinimumSizes);
    }

    finishSettingsUpdate(init, themeOverridesChanged, rootSize.scrollOwnerChanged);

    if (init || hasOwnProperty(settings, 'dataProvider')) {
      hadExternalDataSource = instance.runHooks('hasExternalDataSource') === true;
    }

    return defersDataWork ? metaPhase : null;
  }

  /**
   * Gets the value of the currently focused cell.
   *
   * For column headers and row headers, returns `null`.
   *
   * @memberof Core#
   * @function getValue
   * @returns {*} The value of the focused cell.
   */
  this.getValue = function(): unknown {
    const activeSelection = instance.getSelectedRangeActive() as CellRange | undefined;

    if (tableMeta.getValue) {
      if (isFunction(tableMeta.getValue)) {
        return (tableMeta.getValue as Function).call(instance) as unknown;

      } else if (activeSelection && typeof tableMeta.getValue === 'string') {
        const rowIndex = activeSelection.highlight.row ?? 0;
        const rowData = (instance.getData() as unknown[][])[rowIndex];

        return (rowData as unknown as Record<string, unknown>)[tableMeta.getValue];
      }

    } else if (activeSelection) {
      return instance.getDataAtCell(activeSelection.highlight.row!, activeSelection.highlight.col!) as unknown;
    }

    return null;
  };

  /**
   * Returns the current global grid settings object.
   *
   * The returned object contains the settings passed to the constructor or the most recent
   * `updateSettings()` call. It reflects the
   * [grid-level](@/guides/configuration/configuration-options/configuration-options.md#set-grid-options)
   * configuration only.
   *
   * It does not include merged per-cell or per-column values. Configuration options cascade from
   * grid to column to cell (see
   * [Cascading configuration](@/guides/configuration/configuration-options/configuration-options.md#cascading-configuration)).
   * To read the effective value for a specific cell, use {@link Core#getCellMeta}. To read column-level meta, use {@link Core#getColumnMeta}.
   *
   * A hook removed through `updateSettings({ <hook>: null })` reads back as `null`, so check a hook callback
   * read from the returned object before you call it.
   *
   * @memberof Core#
   * @function getSettings
   * @returns {TableMeta} Object containing the current global grid settings.
   * @example
   * ```js
   * const hot = new Handsontable(container, {
   *   readOnly: false,
   *   columns: (index) => ({
   *     readOnly: index === 2 || index === 8,
   *   }),
   * });
   *
   * // returns `false` (global grid-level setting)
   * hot.getSettings().readOnly;
   *
   * // returns `true` for column 2 (merged column and cell meta)
   * hot.getCellMeta(0, 2).readOnly;
   * ```
   */
  this.getSettings = function() {
    return tableMeta as unknown as GridSettings;
  };

  /**
   * Clears the data from the table (the table settings remain intact) and clears the current selection.
   *
   * The method empties every cell of the data set. Neither the current selection nor the
   * [`selectionMode`](@/api/options.md#selectionmode) option limits its range. Cells set as
   * [`readOnly`](@/api/options.md#readonly) keep their values.
   *
   * @memberof Core#
   * @function clear
   * @fires Hooks#beforeChange
   * @fires Hooks#afterChange
   */
  this.clear = function(this: HotInstance & CoreInternals) {
    const countRows = this.countRows();
    const countCols = this.countCols();

    // The whole data set is emptied directly instead of through a select-all. Routing it through
    // the selection made the amount of cleared data depend on what the selection was allowed to
    // cover, so `selectionMode: 'single'` left every cell but the highlighted one untouched.
    if (countRows > 0 && countCols > 0) {
      const changes: Array<[number, number, unknown]> = [];

      collectEmptyCellChanges(changes, 0, countRows - 1, 0, countCols - 1);

      if (changes.length > 0) {
        this.setDataAtCell(changes);
      }
    }

    this.deselectCell();
  };

  /**
   * The `alter()` method lets you alter the grid's structure
   * by adding or removing rows and columns at specified positions.
   *
   * ::: tip
   * If you use an array of objects in your [`data`](@/api/options.md#data), the column-related actions won't work.
   * :::
   *
   * ```js
   * // above row 10 (by visual index), insert 1 new row
   * hot.alter('insert_row_above', 10);
   * ```
   *
   *  | Action               | With `index` | Without `index` |
   *  | -------------------- | ------------ | --------------- |
   *  | `'insert_row_above'` | Inserts rows above the `index` row. | Inserts rows above the first row. |
   *  | `'insert_row_below'` | Inserts rows below the `index` row. | Inserts rows below the last row. |
   *  | `'remove_row'`       | Removes rows, starting from the `index` row. | Removes rows, starting from the last row. |
   *  | `'insert_col_start'` | Inserts columns before the `index` column. | Inserts columns before the first column. |
   *  | `'insert_col_end'`   | Inserts columns after the `index` column. | Inserts columns after the last column. |
   *  | `'remove_col'`       | Removes columns, starting from the `index` column. | Removes columns, starting from the last column. |
   *
   * Additional information about `'insert_col_start'` and `'insert_col_end'`:
   * - Their behavior depends on your [`layoutDirection`](@/api/options.md#layoutdirection).
   * - If the provided `index` is higher than the actual number of columns, Handsontable doesn't generate
   * the columns missing in between. Instead, the new columns are inserted next to the last column.
   *
   * @memberof Core#
   * @function alter
   * @param {string} action Available operations:
   * <ul>
   *    <li> `'insert_row_above'` </li>
   *    <li> `'insert_row_below'` </li>
   *    <li> `'remove_row'` </li> </li>
   *    <li> `'insert_col_start'` </li>
   *    <li> `'insert_col_end'` </li>
   *    <li> `'remove_col'` </li>
   * </ul>
   * @param {number|number[]} [index] A visual index of the row/column before or after which the new row/column will be
   *                                inserted or removed. Can also be an array of arrays, in format `[[index, amount],...]`.
   *                                For `'remove_row'` and `'remove_col'`, rows and columns that do not exist are
   *                                never removed. An index that points outside the table (a negative one, or one at
   *                                or past the last row/column) removes nothing, and in the array format any part of
   *                                a range that falls outside the table is ignored while the rest is still removed.
   * @param {number} [amount] The amount of rows or columns to be inserted or removed (default: `1`).
   * @param {string} [source] Source indicator passed to related hooks.
   * @param {boolean} [keepEmptyRows] If set to `true`, skips the automatic adjustment that normally adds empty rows
   *                                  or columns after the operation to satisfy `minRows`, `minSpareRows`,
   *                                  `minCols`, or `minSpareCols`.
   * @example
   * ```js
   * // above row 10 (by visual index), insert 1 new row
   * hot.alter('insert_row_above', 10);
   *
   * // below row 10 (by visual index), insert 3 new rows
   * hot.alter('insert_row_below', 10, 3);
   *
   * // in the LTR layout direction: to the left of column 10 (by visual index), insert 3 new columns
   * // in the RTL layout direction: to the right of column 10 (by visual index), insert 3 new columns
   * hot.alter('insert_col_start', 10, 3);
   *
   * // in the LTR layout direction: to the right of column 10 (by visual index), insert 1 new column
   * // in the RTL layout direction: to the left of column 10 (by visual index), insert 1 new column
   * hot.alter('insert_col_end', 10);
   *
   * // remove 2 rows, starting from row 10 (by visual index)
   * hot.alter('remove_row', 10, 2);
   *
   * // remove 2 columns, starting from column 3 (by visual index)
   * hot.alter('remove_col', 3, 2);
   *
   * // remove 3 rows, starting from row 1 (by visual index)
   * // remove 2 rows, starting from row 5 (by visual index)
   * hot.alter('remove_row', [[1, 3], [5, 2]]);
   *
   * // pass a custom source string to hooks
   * hot.addHook('afterCreateRow', (index, amount, source) => {
   *   if (source === 'inventory-import') {
   *     // Run logic only for rows created by the inventory import.
   *   }
   * });
   * hot.alter('insert_row_above', 0, 1, 'inventory-import');
   *
   * // remove a row without immediately adding empty rows required by `minRows` or `minSpareRows`
   * hot.alter('remove_row', 4, 1, 'inventory-cleanup', true);
   * ```
   */
  this.alter = function(
    action: string, index: number | number[][] | undefined, amount: number, source: string, keepEmptyRows: boolean
  ) {
    operationScope.run(ALTER_OPERATION_NAMES[action] ?? action, source, () => {
      operationScope.describe({ index });
      grid.alter(action, index, amount, source, keepEmptyRows);
    });
  };

  /**
   * Returns a TD element for the given `row` and `column` arguments, if it is rendered on screen.
   * Returns `null` if the TD is not rendered on screen (probably because that part of the table is not visible),
   * or if the grid has no view yet, as inside a hook that fires during initialization.
   *
   * @memberof Core#
   * @function getCell
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @param {boolean} [topmost=false] If set to `true`, it returns the TD element from the topmost overlay. For example,
   * if the wanted cell is in the range of fixed rows, it will return a TD element from the `top` overlay.
   * @returns {HTMLTableCellElement|null} The cell's TD element.
   */
  this.getCell = function(row: number, column: number, topmost = false) {
    if (!instance.view) {
      return null;
    }

    let renderableColumnIndex: number | null = column; // Handling also column headers.
    let renderableRowIndex: number | null = row; // Handling also row headers.

    if (column >= 0) {
      if (instance.columnIndexMapper.isHidden(instance.toPhysicalColumn(column))) {
        return null;
      }

      renderableColumnIndex = instance.columnIndexMapper.getRenderableFromVisualIndex(column);
    }

    if (row >= 0) {
      if (instance.rowIndexMapper.isHidden(instance.toPhysicalRow(row))) {
        return null;
      }

      renderableRowIndex = instance.rowIndexMapper.getRenderableFromVisualIndex(row);
    }

    if (
      renderableRowIndex === null ||
      renderableColumnIndex === null ||
      renderableRowIndex === undefined ||
      renderableColumnIndex === undefined
    ) {
      return null;
    }

    return (instance.view as TableView)
      .getCellAtCoords(
        instance._createCellCoords(renderableRowIndex, renderableColumnIndex) as unknown as {row: number, col: number},
        topmost
      ) as HTMLTableCellElement | null;
  };

  /**
   * Returns the coordinates of the cell, provided as a HTML table cell element.
   *
   * @memberof Core#
   * @function getCoords
   * @param {HTMLTableCellElement} element The HTML Element representing the cell.
   * @returns {CellCoords|null} Visual coordinates object.
   * @example
   * ```js
   * hot.getCoords(hot.getCell(1, 1));
   * // it returns CellCoords object instance with props row: 1 and col: 1.
   * ```
   */
  this.getCoords = function(element: HTMLElement) {
    // No element is rendered before the view exists (a hook fired during initialization).
    if (!instance.view) {
      return null;
    }

    const renderableCoords = instance.view._wt.wtTable.getCoords(element) as CellCoords | null;

    if (renderableCoords === null) {
      return null;
    }

    const { row: renderableRow, col: renderableColumn } = renderableCoords;

    let visualRow = renderableRow;
    let visualColumn = renderableColumn;

    if (renderableRow !== null && renderableRow >= 0) {
      visualRow = instance.rowIndexMapper.getVisualFromRenderableIndex(renderableRow);
    }

    if (renderableColumn !== null && renderableColumn >= 0) {
      visualColumn = instance.columnIndexMapper.getVisualFromRenderableIndex(renderableColumn);
    }

    return instance._createCellCoords(visualRow, visualColumn) as CellCoords;
  };

  /**
   * Returns the property name that corresponds with the given column index.
   * If the data source is an array of arrays, it returns the columns index.
   *
   * Returns `null` when the index names no column that currently exists, the same way
   * {@link Core#toVisualColumn} and the other index translators report an index they cannot
   * resolve. It also returns `null` for a column declared as `{ data: null }` – a perfectly valid
   * index for a column that binds to no source property. Test the result before you use it as a
   * property name.
   *
   * @memberof Core#
   * @function colToProp
   * @param {number} column Visual column index. An argument that is not an integer comes back
   *   unchanged, so the declared type is narrower than what the method accepts at runtime.
   * @returns {string|number|null} Column property, physical column index, or `null` when the index
   *   names no column or the column binds to no property. When the column's `data` option is an
   *   accessor function, that function is returned at runtime – check `typeof` before treating the
   *   result as a property name.
   */
  this.colToProp = function(column: number) {
    return datamap.colToProp(column);
  };

  /**
   * Returns column index that corresponds with the given property.
   *
   * Returns `null` when the argument names no column that currently exists and is visible – an
   * index past the last column, or one whose column is trimmed. Both forms answer the same way: a
   * cached property and a bare physical index on array data now agree.
   *
   * A property this data set does not use is handed back unchanged, so validate with
   * `Number.isInteger()` rather than comparing against {@link Core#countCols}: `null` compares as
   * `0` and would pass such a check.
   *
   * The TypeScript declaration is narrower than what runs, at both ends. It narrows the result to
   * `number | null`, so a returned property name is not visible to the type checker, and it narrows
   * the parameter to `string | number`, so passing a `columns[].data` accessor function works at
   * runtime but does not type-check.
   *
   * @memberof Core#
   * @function propToCol
   * @param {string|number|Function} prop Property name, physical column index, or a `columns[].data`
   *   accessor function.
   * @returns {string|number|Function|null} Visual column index, `null` when the argument names no
   *   visible column, or the passed argument when it is a property this data set does not use.
   */
  this.propToCol = function(prop: string | number) {
    return datamap.propToCol(prop) as number | null;
  };

  /**
   * Translate physical row index into visual.
   *
   * This method is useful when you want to retrieve visual row index which can be reordered, moved or trimmed
   * based on a physical index.
   *
   * @memberof Core#
   * @function toVisualRow
   * @param {number} row Physical row index.
   * @returns {number} Returns visual row index.
   */
  this.toVisualRow = (row: number) =>
    instance.rowIndexMapper.getVisualFromPhysicalIndex(row) as number;

  /**
   * Translate physical column index into visual.
   *
   * This method is useful when you want to retrieve visual column index which can be reordered, moved or trimmed
   * based on a physical index.
   *
   * @memberof Core#
   * @function toVisualColumn
   * @param {number} column Physical column index.
   * @returns {number} Returns visual column index.
   */
  this.toVisualColumn = (column: number) =>
    instance.columnIndexMapper.getVisualFromPhysicalIndex(column) as number;

  /**
   * Translate visual row index into physical.
   *
   * This method is useful when you want to retrieve physical row index based on a visual index which can be
   * reordered, moved or trimmed.
   *
   * @memberof Core#
   * @function toPhysicalRow
   * @param {number} row Visual row index.
   * @returns {number} Returns physical row index.
   */
  this.toPhysicalRow = (row: number) =>
    instance.rowIndexMapper.getPhysicalFromVisualIndex(row) as number;

  /**
   * Translate visual column index into physical.
   *
   * This method is useful when you want to retrieve physical column index based on a visual index which can be
   * reordered, moved or trimmed.
   *
   * @memberof Core#
   * @function toPhysicalColumn
   * @param {number} column Visual column index.
   * @returns {number} Returns physical column index.
   */
  this.toPhysicalColumn = (column: number) =>
    instance.columnIndexMapper.getPhysicalFromVisualIndex(column) as number;

  /**
   * Returns the id of a row, as the [`rowId`](@/api/options.md#rowid) option (or `dataProvider.rowId`) defines it.
   *
   * A row's id stays with the row's record when you sort, filter, move, trim, insert, or remove rows, and when
   * you undo or redo any of those actions.
   *
   * @memberof Core#
   * @function getRowId
   * @since 19.0.0
   * @param {number} row Visual row index.
   * @returns {*} The row's id, or `null` when the row does not exist, has no id, or no row ids are configured.
   */
  this.getRowId = function(row: number): unknown {
    const physicalRow = Number.isInteger(row) && row >= 0 && row < instance.countRows() ?
      instance.toPhysicalRow(row) : null;

    return physicalRow === null ? null : rowIdentity.getRowIdAtPhysicalRow(physicalRow);
  };

  /**
   * Returns the visual index of the row that has the given id.
   *
   * The id is defined by the [`rowId`](@/api/options.md#rowid) option (or `dataProvider.rowId`).
   *
   * @memberof Core#
   * @function getVisualRowById
   * @since 19.0.0
   * @param {*} id The row's id.
   * @returns {number|null} The visual row index, or `null` when no row has the id (for example, the row was
   * removed), or the row is trimmed, filtered out, or past [`maxRows`](@/api/options.md#maxrows). A hidden row
   * keeps its visual index.
   */
  this.getVisualRowById = function(id: unknown): number | null {
    const physicalRow = rowIdentity.getPhysicalRowById(id);
    const visualRow = physicalRow === null ? null : instance.toVisualRow(physicalRow);

    // A row past `maxRows` keeps a visual index, but the grid does not show it.
    return visualRow !== null && visualRow < instance.countRows() ? visualRow : null;
  };

  /**
   * Returns the physical index of the row that has the given id.
   *
   * The id is defined by the [`rowId`](@/api/options.md#rowid) option (or `dataProvider.rowId`). Unlike
   * [`getVisualRowById()`](@/api/core.md#getvisualrowbyid), it also finds a row that is trimmed or filtered out.
   *
   * @memberof Core#
   * @function getPhysicalRowById
   * @since 19.0.0
   * @param {*} id The row's id.
   * @returns {number|null} The physical row index, or `null` when no row has the id (for example, the row was
   * removed).
   */
  this.getPhysicalRowById = function(id: unknown): number | null {
    return rowIdentity.getPhysicalRowById(id);
  };

  /**
   * Returns the id of a row, addressed by its physical index.
   *
   * Unlike [`getRowId()`](@/api/core.md#getrowid), it also reads the id of a row that is trimmed or filtered
   * out, which has no visual index. Use it with the physical row indexes that hooks such as
   * [`beforeRemoveRow`](@/api/hooks.md#beforeremoverow) pass.
   *
   * @memberof Core#
   * @function getRowIdAtPhysicalRow
   * @since 19.0.0
   * @param {number} physicalRow Physical row index.
   * @returns {*} The row's id, or `null` when the row does not exist, has no id, or no row ids are configured.
   */
  this.getRowIdAtPhysicalRow = function(physicalRow: number): unknown {
    if (!Number.isInteger(physicalRow) || physicalRow < 0 ||
        physicalRow >= instance.rowIndexMapper.getNumberOfIndexes()) {
      return null;
    }

    return rowIdentity.getRowIdAtPhysicalRow(physicalRow);
  };

  /**
   * Returns the ids of several rows at once.
   *
   * @memberof Core#
   * @function getRowIds
   * @since 19.0.0
   * @param {number[]} [rows] Visual row indexes. Without it, the method returns the ids of every row, in visual
   * order.
   * @returns {Array} The ids, in the order of `rows`, with `null` for a row that does not exist or has no id.
   */
  this.getRowIds = function(rows?: number[]): unknown[] {
    const rowsCount = instance.countRows();
    const visualRows = Array.isArray(rows) ? rows : Array.from({ length: rowsCount }, (_, row) => row);
    const physicalRows = visualRows.map(row => (Number.isInteger(row) && row >= 0 && row < rowsCount ?
      instance.toPhysicalRow(row) : null));

    return rowIdentity.getRowIdsAtPhysicalRows(physicalRows);
  };

  /**
   * Returns the visual indexes of the rows that have the given ids.
   *
   * @memberof Core#
   * @function getVisualRowsByIds
   * @since 19.0.0
   * @param {Array} ids The row ids.
   * @returns {Array<number|null>} The visual row indexes, in the order of `ids`, with `null` wherever
   * [`getVisualRowById()`](@/api/core.md#getvisualrowbyid) returns `null`.
   */
  this.getVisualRowsByIds = function(ids: unknown[]): Array<number | null> {
    return Array.isArray(ids) ? ids.map(id => instance.getVisualRowById(id)) : [];
  };

  /**
   * Returns the physical indexes of the rows that have the given ids.
   *
   * @memberof Core#
   * @function getPhysicalRowsByIds
   * @since 19.0.0
   * @param {Array} ids The row ids.
   * @returns {Array<number|null>} The physical row indexes, in the order of `ids`, with `null` for an id that no
   * row has.
   */
  this.getPhysicalRowsByIds = function(ids: unknown[]): Array<number | null> {
    return Array.isArray(ids) ? ids.map(id => rowIdentity.getPhysicalRowById(id)) : [];
  };

  /**
   * Sets a value in the row that has the given id, wherever the row is now. If no row has the id (for example,
   * the row was removed), it does nothing.
   *
   * For a visible row (one with a visual index, hidden rows included), it works like
   * [`setDataAtRowProp()`](@/api/core.md#setdataatrowprop). For a row that is trimmed or filtered out, it writes
   * to the source data with [`setSourceDataAtCell()`](@/api/core.md#setsourcedataatcell), so the value is not
   * validated and [`afterChange`](@/api/hooks.md#afterchange) does not fire for it.
   *
   * @memberof Core#
   * @function setDataAtRowIdProp
   * @since 19.0.0
   * @param {*} id The row's id.
   * @param {string|number} prop The property name, or the physical column index of a row array.
   * @param {*} value The new value.
   * @param {string} [source] The source of the change, passed on to the hooks.
   * @returns {boolean} `true` when a row has the id and the value was set, `false` otherwise.
   */
  this.setDataAtRowIdProp = function(id: unknown, prop: string | number, value: unknown, source?: string): boolean {
    const visualRow = instance.getVisualRowById(id);

    if (visualRow !== null) {
      instance.setDataAtRowProp(visualRow, prop, value, source);

      return true;
    }

    const physicalRow = rowIdentity.getPhysicalRowById(id);

    if (physicalRow === null) {
      return false;
    }

    instance.setSourceDataAtCell(physicalRow, prop, value, source);

    return true;
  };

  /**
   * @description
   * Returns the cell value at `row`, `column`.
   *
   * __Note__: If data is reordered, sorted or trimmed, the currently visible order will be used.
   *
   * @memberof Core#
   * @function getDataAtCell
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @returns {*} Data at cell.
   */
  this.getDataAtCell = function(row: number, column: number) {
    return datamap.get(row, colToPropOrIndex(instance, column));
  };

  /**
   * Returns one column's values for a block of rows, resolving the column coordinates once instead
   * of once per cell.
   *
   * This is the bulk form of `getDataAtCell()` for a full-column scan and returns the same values.
   * The physical row indexes are passed in, so a caller that has already translated them - the sort
   * gather loop has - does not pay for a second translation per cell.
   *
   * Internal API: deliberately NOT declared on the public `HotInstance` type (`core/types.ts`), so it
   * is not exposed to third-party code or the published `.d.ts`. Built-in consumers reach it through a
   * local internal type (see `HotInstanceInternal` in the ColumnSorting and Search plugins). Do not add it to
   * `HotInstance` - that would turn an implementation detail into a supported public API.
   *
   * @private
   * @memberof Core#
   * @function _getDataAtColumnForRows
   * @param {number} column Visual column index.
   * @param {Array} physicalRows Physical row indexes to read, in the order the values are wanted.
   * @returns {Array} Data at the column, in the same order as `physicalRows`.
   */
  this._getDataAtColumnForRows = function(column: number, physicalRows: (number | null)[]) {
    return datamap.getAtColumnForRows(column, physicalRows);
  };

  /**
   * Registers the cell value layer over the data source, or removes it with `null`. While a layer is
   * registered, the raw reads of `DataMap` and `DataSource` ask it first, their raw writes are offered
   * to it with their change source (`CellValueOverlay#write()`), and `afterChange` of an applied change set
   * fires only when the layer does not hold it back. A new raw write path must offer its writes too and
   * pass its change source on, or the layer cannot decline a source it lets through.
   *
   * @private
   * @param {CellValueOverlay|null} overlay The layer.
   */
  this._setValueOverlay = function(overlay: CellValueOverlay | null) {
    valueOverlay = overlay;
  };

  /**
   * Returns the cell value layer in force: `null` when none is registered or while
   * `_runWithoutValueOverlay()` runs.
   *
   * @private
   * @returns {CellValueOverlay|null}
   */
  this._getValueOverlay = function(): CellValueOverlay | null {
    return valueOverlaySuspendDepth > 0 ? null : valueOverlay;
  };

  /**
   * Runs `fn` with the cell value layer out of the way: reads and writes reach the data source. Calls
   * nest: the layer comes back only when the outermost call returns or throws.
   *
   * @private
   * @param {Function} fn The work.
   * @returns {*} What `fn` returns.
   */
  this._runWithoutValueOverlay = function<T>(fn: () => T): T {
    valueOverlaySuspendDepth += 1;

    try {
      return fn();
    } finally {
      valueOverlaySuspendDepth -= 1;
    }
  };

  /**
   * Runs `fn` on the committed values when the registered cell value layer says the feature reads them
   * (`readsCommitted(purpose)`): reads and writes inside reach the data source, as in
   * `_runWithoutValueOverlay()`. With no layer, or a layer that keeps the feature on its values, `fn` just
   * runs. The sort gather, the filter column reads and ColumnSummary call it unconditionally, once per
   * read pass, so with no layer it costs one `null` check.
   *
   * Inside any suspension (an outer `_runOnCommittedValues()` or `_runWithoutValueOverlay()`) the layer
   * answers `null`, so a nested call of any purpose reads the committed values without asking
   * `readsCommitted()`: the outermost call's answer decides for everything inside it.
   *
   * @private
   * @param {string} purpose The feature: `'sort'`, `'filter'` or `'summary'`.
   * @param {Function} fn The work.
   * @returns {*} What `fn` returns.
   */
  this._runOnCommittedValues = function<T>(purpose: CommittedReadPurpose, fn: () => T): T {
    const overlay = instance._getValueOverlay();

    if (overlay === null || !overlay.readsCommitted(purpose)) {
      return fn();
    }

    return instance._runWithoutValueOverlay(fn);
  };

  /**
   * Returns how many of the data source's rows the registered cell value layer keeps only until their
   * removal (`CellValueOverlay#countRowsPendingRemoval()`): `0` with no layer.
   *
   * @private
   * @returns {number}
   */
  this._countRowsPendingRemoval = function(): number {
    return valueOverlay?.countRowsPendingRemoval?.() ?? 0;
  };

  /**
   * Returns the physical rows the registered cell value layer keeps out of a sort or a filter, or `null`
   * when there are none. Reads the registered layer even inside `_runWithoutValueOverlay()`: the sort gather
   * runs there, and which rows stay where they are is not a value read. With no layer: one `null` check.
   *
   * @private
   * @param {string} purpose `'sort'` or `'filter'`.
   * @returns {Set<number>|null}
   */
  this._getRowsKeptInPlace = function(purpose: KeptInPlacePurpose): ReadonlySet<number> | null {
    const kept = valueOverlay?.rowsKeptInPlace?.(purpose) ?? null;

    return kept !== null && kept.size > 0 ? kept : null;
  };

  /**
   * Checks whether a physical row is one of the filler rows `minRows` / `minSpareRows` appended at the end
   * of the data (`DataMap#isTrailingFillerRow`). A row a paste or an edit past the last row created is not.
   *
   * @private
   * @param {number} physicalRow The physical row index.
   * @returns {boolean}
   */
  this._isTrailingFillerRow = function(physicalRow: number): boolean {
    return datamap.isTrailingFillerRow(physicalRow);
  };

  /**
   * Gives back the filler rows and columns at the end of the data that `minRows`, `minSpareRows`, `minCols` and
   * `minSpareCols` no longer require, as a lowered option does (`grid.removeSurplusRowsAndCols()`), with the
   * options as they are. For a caller that takes values out of the grid with no write: a filler appended
   * because a row filled up stays behind otherwise (the PendingChanges plugin's discard).
   *
   * @private
   */
  this._removeSurplusFillers = function(): void {
    grid.removeSurplusRowsAndCols({
      minRows: Infinity, minSpareRows: Infinity, minCols: Infinity, minSpareCols: Infinity,
    });
  };

  /**
   * The column counterpart of `_isTrailingFillerRow()` (`minCols` / `minSpareCols`).
   *
   * @private
   * @param {number} physicalColumn The physical column index.
   * @returns {boolean}
   */
  this._isTrailingFillerColumn = function(physicalColumn: number): boolean {
    return datamap.isTrailingFillerColumn(physicalColumn);
  };

  /**
   * Returns value at visual `row` and `prop` indexes.
   *
   * __Note__: If data is reordered, sorted or trimmed, the currently visible order will be used.
   *
   * @memberof Core#
   * @function getDataAtRowProp
   * @param {number} row Visual row index.
   * @param {string} prop Property name.
   * @returns {*} Cell value.
   */
  this.getDataAtRowProp = function(row: number, prop: string | number) {
    return datamap.get(row, prop);
  };

  /**
   * Returns the last visual row a whole-column read covers.
   *
   * The read runs in visual rows, so it has to reach `countRows()`: under NestedRows the source
   * array holds only the top-level records, and a `modifySourceLength` listener can report more rows
   * than the array has, so its length stops the read short of every row past it. The source length
   * stays in the `max` so a grid with no visual rows reads what it always did: with an empty data set
   * the end is `-1`, so `getRange()` starts at the header row and returns `[null]`, while a fully
   * trimmed one returns `[]`. When the source length wins, `getRange()` still stops at
   * `countRows()` for two different reasons: a visual index past the not-trimmed rows maps to no
   * physical row, so it skips it, and a row cut off by `maxRows` does map to one, but `getRange()`
   * clamps the range to `maxRows - 1`.
   *
   * @returns {number} Visual row index.
   */
  function getLastColumnReadRow(): number {
    return Math.max(instance.countRows(), tableMeta.data.length) - 1;
  }

  /**
   * @description
   * Returns array of column values from the data source, one value per visual row.
   * With the [`nestedRows`](@/api/options.md#nestedrows) option, the result includes the visible child rows
   * and skips the children of collapsed parents. A grid with no rows returns `[null]`, so the length
   * is one more than `countRows()` there.
   *
   * __Note__: If columns were reordered or sorted, the currently visible order will be used.
   *
   * @memberof Core#
   * @function getDataAtCol
   * @param {number} column Visual column index.
   * @returns {Array} Array of cell values.
   */
  this.getDataAtCol = function(column: number) {
    const columnData = [];
    const dataByRows = datamap.getRange(
      instance._createCellCoords(0, column) as { row: number; col: number },
      instance._createCellCoords(getLastColumnReadRow(), column) as { row: number; col: number },
      DataMap.DESTINATION_RENDERER
    );

    for (let i = 0; i < dataByRows.length; i += 1) {
      for (let j = 0; j < dataByRows[i].length; j += 1) {
        columnData.push(dataByRows[i][j]);
      }
    }

    return columnData;
  };

  /**
   * Given the object property name (e.g. `'first.name'` or `'0'`), returns an array of column's values from the table data.
   * You can also provide a column index as the first argument. The result holds one value per visual row.
   * With the [`nestedRows`](@/api/options.md#nestedrows) option, it includes the visible child rows
   * and skips the children of collapsed parents. For an existing column of a grid with no rows, it
   * returns `[null]`, so the length is one more than `countRows()` there.
   *
   * @memberof Core#
   * @function getDataAtProp
   * @param {string|number} prop Property name or physical column index.
   * @returns {Array} Array of cell values. An empty array when `prop` names no column – an index past
   *   the last column, a negative index, or a property name your data set does not use.
   */
  // TODO: Getting data from `datamap` should work on visual indexes.
  this.getDataAtProp = function(prop: string | number) {
    const columnData: unknown[] = [];
    const visualColumn = datamap.propToCol(prop);

    // No column, no values. Building a range from `null` would collapse both ends to column `0`
    // and hand back that column's data for a property this data set does not have.
    if (visualColumn === null) {
      return columnData;
    }

    const dataByRows = datamap.getRange(
      instance._createCellCoords(0, visualColumn as number) as { row: number; col: number },
      instance._createCellCoords(
        getLastColumnReadRow(), visualColumn as number
      ) as { row: number; col: number },
      DataMap.DESTINATION_RENDERER
    );

    for (let i = 0; i < dataByRows.length; i += 1) {
      for (let j = 0; j < dataByRows[i].length; j += 1) {
        columnData.push(dataByRows[i][j]);
      }
    }

    return columnData;
  };

  /**
   * Returns a clone of the source data object.
   * Optionally you can provide a cell range by using the `row`, `column`, `row2`, `column2` arguments, to get only a
   * fragment of the table data.
   *
   * __Note__: This method does not participate in data transformation. If the visual data of the table is reordered,
   * sorted or trimmed only physical indexes are correct.
   *
   * __Note__: This method may return incorrect values for cells that contain
   * [formulas](@/guides/formulas/formula-calculation/formula-calculation.md). This is because `getSourceData()`
   * operates on source data ([physical indexes](@/api/indexMapper.md)),
   * whereas formulas operate on visual data (visual indexes).
   *
   * @memberof Core#
   * @function getSourceData
   * @param {number} [row] From physical row index.
   * @param {number} [column] From physical column index (or visual index, if data type is an array of objects).
   * @param {number} [row2] To physical row index.
   * @param {number} [column2] To physical column index (or visual index, if data type is an array of objects).
   * @returns {Array[]|object[]} The table data.
   */
  this.getSourceData = function(row?: number, column?: number, row2?: number, column2?: number) {
    let data;

    if (row === undefined) {
      data = dataSource.getData();
    } else {
      data = dataSource.getByRange(
        instance._createCellCoords(row, column ?? null) as { row?: number; col?: number },
        instance._createCellCoords(row2 ?? null, column2 ?? null) as { row?: number; col?: number }
      );
    }

    return data as unknown[] | object[];
  };

  /**
   * Returns the source data object as an arrays of arrays format even when source data was provided in another format.
   * Optionally you can provide a cell range by using the `row`, `column`, `row2`, `column2` arguments, to get only a
   * fragment of the table data.
   *
   * __Note__: This method does not participate in data transformation. If the visual data of the table is reordered,
   * sorted or trimmed only physical indexes are correct.
   *
   * For an array of objects, each returned row holds a place for every column declared by the `columns` option
   * (up to `maxCols`), in visual column order. A column declared without `data` keeps its place, and its value is
   * `undefined`.
   *
   * @memberof Core#
   * @function getSourceDataArray
   * @param {number} [row] From physical row index.
   * @param {number} [column] From physical column index (or visual index, if data type is an array of objects).
   * @param {number} [row2] To physical row index.
   * @param {number} [column2] To physical column index (or visual index, if data type is an array of objects).
   * @returns {Array} An array of arrays.
   */
  this.getSourceDataArray = function(row?: number, column?: number, row2?: number, column2?: number) {
    let data;

    if (row === undefined) {
      data = dataSource.getData(true);
    } else {
      data = dataSource.getByRange(
        instance._createCellCoords(row, column ?? null) as { row?: number; col?: number },
        instance._createCellCoords(row2 ?? null, column2 ?? null) as { row?: number; col?: number },
        true
      );
    }

    return data as unknown[][];
  };

  /**
   * Returns an array of column values from the data source, one value per source row, in the order of the
   * physical row indexes. The length is the same as the result of {@link Core#countSourceRows}.
   * With the [`nestedRows`](@/api/options.md#nestedrows) option, the result includes every child row, also
   * the children of collapsed parents.
   *
   * The `column` argument is a visual index, so it follows moved and trimmed columns. A hidden column keeps
   * its index. To read a column by its physical index, translate it first with {@link Core#toVisualColumn}.
   * A trimmed column has no visual index, so this method cannot read it. For an array of arrays, read it
   * with {@link Core#getSourceData} and a physical range.
   *
   * __Note__: {@link Core#setSourceDataAtCell} takes a physical column index, so a read and a write at the
   * same number can address different columns.
   *
   * @memberof Core#
   * @function getSourceDataAtCol
   * @param {number} column Visual column index.
   * @returns {Array} Array of the column's cell values.
   */
  this.getSourceDataAtCol = function(column: number) {
    return dataSource.getAtColumn(column);
  };

  /**
   * Set the provided value in the source data set at the provided coordinates.
   *
   * This method fires [`afterSetSourceDataAtCell`](@/api/hooks.md#aftersetsourcedataatcell). It doesn't fire
   * [`beforeChange`](@/api/hooks.md#beforechange) or [`afterChange`](@/api/hooks.md#afterchange), so a custom
   * `source` never reaches those two hooks. To pass a custom `source` to `afterChange`, use
   * [`setDataAtCell()`](@/api/core.md#setdataatcell) or
   * [`setDataAtRowProp()`](@/api/core.md#setdataatrowprop).
   *
   * The hook also lists a change that the [`sourceDataValidator`](@/api/options.md#sourcedatavalidator)
   * rejects. When [`allowInvalid`](@/api/options.md#allowinvalid) is `false`, the grid doesn't store that
   * value, but the `changes` array of the hook still lists it.
   *
   * An open editor keeps what the user typed, unless the call writes the edited cell itself: then the
   * editor shows the new value.
   *
   * __Note__: this method takes physical row and column indexes. {@link Core#setDataAtCell} takes a visual
   * row and a visual column, and {@link Core#setDataAtRowProp} takes a visual row. Swapping one call for the
   * other with the same numbers can write to a different row when the grid is sorted or filtered. To
   * translate an index, use {@link Core#toVisualRow} or {@link Core#toVisualColumn}. A trimmed row has no
   * visual index, so neither of those two methods can write it.
   *
   * @memberof Core#
   * @function setSourceDataAtCell
   * @param {number|Array} row Physical row index or array of changes in format `[[row, prop, value], ...]`.
   * @param {number|string|Function} column Physical column index, prop name, or a `columns[].data`
   *   accessor function (called as `accessor(rowObject, value)`).
   * @param {*} value The value to be set at the provided coordinates.
   * @param {string} [source] Source of the change as a string. The method passes it to the
   *   `afterSetSourceDataAtCell` hook. In the array form, pass it as the fourth argument
   *   (`setSourceDataAtCell(changes, undefined, undefined, source)`): a source in the second
   *   argument only reaches the undo step, and the hook gets `undefined`.
   * @fires Hooks#afterSetSourceDataAtCell
   */

  this.setSourceDataAtCell = function(
    row: number | Array<[number, string | number | ColumnDataGetterSetterFunction, unknown]>,
    column: number | string | ColumnDataGetterSetterFunction, value: unknown, source: string
  ) {
    const operationSource = readOperationSource(row, column, source);

    operationScope.run('change', operationSource, () => setSourceDataAtCell.call(this, row, column, value, source));
  };

  /**
   * The body of `setSourceDataAtCell`, run inside its operation.
   *
   * @param {number|Array} row Physical row index or array of changes in format `[[row, prop, value], ...]`.
   * @param {number|string|Function} column Physical column index, prop name, or a `columns[].data` accessor.
   * @param {*} value The value to be set at the provided coordinates.
   * @param {string} [source] Source of the change as a string.
   */
  function setSourceDataAtCell(
    this: HotInstance,
    row: number | Array<[number, string | number | ColumnDataGetterSetterFunction, unknown]>,
    column: number | string | ColumnDataGetterSetterFunction, value: unknown, source: string
  ) {
    const input = setDataInputToArray(row, column, value);
    const isThereAnySetSourceListener = instance.hasHook('afterSetSourceDataAtCell');
    const changesForHook: Array<Array<unknown>> = [];
    const getCellProperties = (
      changeRow: number, changeProp: string | number | ColumnDataGetterSetterFunction
    ): CellProperties => {
      const visualRow = instance.toVisualRow(changeRow);

      if (typeof changeProp === 'string') {
        // A prop names its column, so the column meta resolves through the accessor-aware `propToCol`
        // cache. The meta is read the way the source-data validator reads it: by physical row, with
        // neither the `cells` function nor the get-meta hooks, so a trimmed row (no visual index) and
        // a hook that writes back to the source cannot disturb the write. A prop that names no column
        // comes back as itself and falls through to the table meta below.
        const propColumn = datamap.propToCol(changeProp);

        if (Number.isInteger(propColumn)) {
          return metaManager.getCellMetaUncached(changeRow, instance.toPhysicalColumn(propColumn as number)!, {
            visualRow: visualRow ?? changeRow,
            visualColumn: propColumn as number,
          });
        }
      }

      // A function prop resolves through the accessor-aware `propToCol` cache, so an accessor
      // column reads its own column meta (`valueSetter`, `sourceDataValidator`) instead of the
      // table-meta fallback; an unresolvable accessor comes back as the function itself and
      // falls through to that fallback below.
      const visualColumn: unknown = typeof changeProp === 'function'
        ? datamap.propToCol(changeProp)
        : instance.toVisualColumn(changeProp as number);

      if (Number.isInteger(visualColumn)) {
        // The transient read keeps a bulk source-data write from permanently materializing one
        // meta object per changed cell - the meta only feeds the `valueSetter` and the
        // source-data validator, both read-only.
        return instance.getCellMetaTransient(visualRow!, visualColumn as number);
      }

      // If there's no requested visual column, we can use the table meta as the cell properties.
      // The snapshot lacks the per-cell coordinate properties, but every consumer here reads
      // settings-level keys only.
      return {
        ...(Object.getPrototypeOf(tableMeta) as Record<string, unknown>),
        ...tableMeta,
      } as unknown as CellProperties;
    };

    // An undo or redo writes back values the source already stored. The `valueSetter` already
    // translated them when they were first written, so it does not run again – a setter that is not
    // idempotent would apply twice – and the source data validator does not judge them again: it
    // could blank a value that was accepted when it was first written. The source is read as the
    // operation reads it, so an array-form call takes it from the second argument.
    const operationSource = readOperationSource(row, column, source);
    const isReplay = isUndoRedoSource(operationSource);
    const toStoredValue = (
      changeRow: number, changeProp: string | number | ColumnDataGetterSetterFunction, changeValue: unknown,
    ) => (isReplay ? changeValue : getValueSetterValue(changeValue, getCellProperties(changeRow, changeProp), source));

    // One pass: each `valueSetter` runs once, right before its own write, so a setter can read a value
    // written earlier in the same call, and a non-idempotent setter never applies twice. The hook's
    // payload is built in the same pass, with the value the write stores. A listener does not change the
    // order: AutoColumnSize registers one in almost every grid.
    arrayEach(input, ([changeRow, changeProp, changeValue]) => {
      const newValue = toStoredValue(changeRow, changeProp, changeValue);

      if (isThereAnySetSourceListener) {
        changesForHook.push([
          changeRow,
          changeProp,
          // `changeProp` is already a prop, so it is read back as one – see `getAtCellByProp()`.
          dataSource.getAtCellByProp(changeRow, changeProp), // The previous value.
          newValue,
        ]);
      }

      if (isReplay || runSourceDataValidator(newValue, getCellProperties(changeRow, changeProp),
        source ?? 'setSourceDataAtCell')) {
        // changeProp is a physical column index, a prop name, or a `columns[].data` accessor
        // function for array-based data sources. An undo or a redo writes the prop the journal
        // recorded – a numeric one can name a key past the columns an object row declares (#5409).
        // The cell value layer gets the source as the operation reads it, so an array-form call that
        // passes it in the second argument reaches the layer with it (PendingChanges lets
        // `'pendingChanges.bypass'` through). The hook keeps getting the fourth argument.
        writeSourceChange(changeRow, changeProp, newValue, isReplay, operationSource);
      }
    });

    if (isThereAnySetSourceListener) {
      this.runHooks('afterSetSourceDataAtCell', changesForHook, source);
    }

    this.render();

    const activeEditor = instance.getActiveEditor();

    // An open editor is refreshed only when the call wrote its own cell: a write to any other cell, a
    // filtered-out row's included, must not throw away what the user is typing (the `setData*` methods
    // follow the same rule through `doesChangeAffectOpenedEditor()`). A closed editor is refreshed as before.
    if (
      activeEditor &&
      isDefined(activeEditor.refreshValue) &&
      (!activeEditor.isOpened() || doesSourceChangeAffectOpenedEditor(input, activeEditor))
    ) {
      (activeEditor.refreshValue as () => void)();

    } else if (activeEditor?.isOpened()) {
      // `refreshValue()` also repositions the editor; the write can still have resized a row above it.
      (activeEditor as BaseEditor & { refreshDimensions?: () => void }).refreshDimensions?.();
    }
  }

  /**
   * Writes one value into the source data, and journals it when a transaction records.
   *
   * @param {number|string} row The physical row index (a numeric string is accepted, as `setAtCell` does).
   * @param {number|string|Function} prop The physical column index, the prop name, or a `columns[].data` accessor.
   * @param {*} value The value to write.
   * @param {boolean} [byProp=false] `true` to write a numeric `prop` as the key it names, past the columns
   *   the first row declares (see `DataSource#setAtCell`).
   * @param {string} [source] The change source, handed to the value overlay.
   */
  function writeSourceChange(
    row: number | string, prop: string | number | ColumnDataGetterSetterFunction, value: unknown, byProp = false,
    source?: string,
  ) {
    const physicalRow = Number(row);

    if (operationScope.getRecordingTransaction() === null || !Number.isInteger(physicalRow) || physicalRow < 0) {
      dataSource.setAtCell(row, prop, value, byProp, source);

      return;
    }

    // Nothing is journaled for a write that left its layer as it was – the value the cell held, or
    // a row past the end, which `setAtCell()` never reaches. These writes were never recorded before
    // the journal, so a no-op must not become a step that empties the redo stack.
    // With no value overlay the layer is the data source (see `writeChange()` for the two paths).
    if (instance._getValueOverlay() === null) {
      const rawOldValue = dataSource.getRawAtCellByProp(physicalRow, prop);
      const oldValue = detachValue(rawOldValue);

      dataSource.setAtCell(row, prop, value, byProp, source);

      const rawNewValue = dataSource.getRawAtCellByProp(physicalRow, prop);

      if (rawNewValue !== rawOldValue) {
        recordCellChange(operationScope, { physicalRow, prop, oldValue, newValue: detachValue(rawNewValue) });
      }

      return;
    }

    const before = readCellBeforeWrite(physicalRow, prop);
    const takenByOverlay = dataSource.setAtCell(row, prop, value, byProp, source);
    const { delta, changed } = buildCellDelta(physicalRow, prop, takenByOverlay, before);

    if (changed) {
      recordCellChange(operationScope, delta);
    }
  }

  /**
   * Returns a single row of the data (array or object, depending on what data format you use).
   *
   * __Note__: This method does not participate in data transformation. If the visual data of the table is reordered,
   * sorted or trimmed only physical indexes are correct.
   *
   * @memberof Core#
   * @function getSourceDataAtRow
   * @param {number} row Physical row index.
   * @returns {Array|object} Single row of data.
   */
  this.getSourceDataAtRow = function(row: number) {
    return dataSource.getAtRow(row);
  };

  /**
   * Returns a single value from the data source.
   *
   * The `row` argument is a physical index. A numeric `column` is a visual index, so it follows moved and
   * trimmed columns. A hidden column keeps its index. To read a column by its physical index, translate it
   * first with {@link Core#toVisualColumn}, or, with an array of objects, pass the column's prop name. A
   * trimmed column has no visual index: read it by its prop name with an array of objects, or with
   * {@link Core#getSourceData} and a physical range with an array of arrays. An index past the last visible
   * column is read as a physical index.
   *
   * __Note__: {@link Core#setSourceDataAtCell} takes a physical column index, so a read and a write at the
   * same number can address different columns.
   *
   * @memberof Core#
   * @function getSourceDataAtCell
   * @param {number} row Physical row index.
   * @param {number|string|Function} column Visual column index, prop name, or a `columns[].data`
   *   accessor function (called as `column(dataRow)`).
   * @returns {*} Cell data.
   */
  this.getSourceDataAtCell = function(row: number, column: number | string | ColumnDataGetterSetterFunction) {
    return dataSource.getAtCell(row, column);
  };

  /**
   * @description
   * Returns a single row of the data.
   *
   * __Note__: If rows were reordered, sorted or trimmed, the currently visible order will be used.
   *
   * @memberof Core#
   * @function getDataAtRow
   * @param {number} row Visual row index.
   * @returns {Array} Array of row's cell data.
   */
  this.getDataAtRow = function(row: number) {
    const data = datamap.getRange(
      instance._createCellCoords(row, 0) as { row: number; col: number },
      instance._createCellCoords(row, this.countCols() - 1) as { row: number; col: number },
      DataMap.DESTINATION_RENDERER
    );

    return data[0] || [];
  };

  /**
   * @description
   * Returns a data type defined in the Handsontable settings under the `type` key ({@link Options#type}).
   * If there are cells with different types in the selected range, it returns `'mixed'`.
   *
   * __Note__: If data is reordered, sorted or trimmed, the currently visible order will be used.
   *
   * @memberof Core#
   * @function getDataType
   * @param {number} rowFrom From visual row index.
   * @param {number} columnFrom From visual column index.
   * @param {number} rowTo To visual row index.
   * @param {number} columnTo To visual column index.
   * @returns {string} Cell type (e.q: `'mixed'`, `'text'`, `'numeric'`, `'autocomplete'`).
   */
  this.getDataType = function(rowFrom: number, columnFrom: number, rowTo: number, columnTo: number) {
    const coords = rowFrom === undefined ?
      [0, 0, instance.countRows(), instance.countCols()] : [rowFrom, columnFrom, rowTo, columnTo];
    const [rowStart, columnStart] = coords;
    let [,, rowEnd, columnEnd] = coords;
    let previousType: string | null = null;
    let currentType: string | null = null;

    if (rowEnd === undefined) {
      rowEnd = rowStart;
    }
    if (columnEnd === undefined) {
      columnEnd = columnStart;
    }
    let type = 'mixed';

    rangeEach(Math.max(Math.min(rowStart, rowEnd), 0), Math.max(rowStart, rowEnd), (row) => {
      let isTypeEqual = true;

      rangeEach(Math.max(Math.min(columnStart, columnEnd), 0), Math.max(columnStart, columnEnd), (column) => {
        const cellType = instance.getCellMetaTransient(row, column);

        currentType = (cellType.type as string | null | undefined) ?? null;

        if (previousType) {
          isTypeEqual = previousType === currentType;
        } else {
          previousType = currentType;
        }

        return isTypeEqual;
      });
      type = isTypeEqual ? (currentType ?? 'mixed') : 'mixed';

      return isTypeEqual;
    });

    return type;
  };

  /**
   * Remove a property defined by the `key` argument from the cell meta object for the provided `row` and `column` coordinates.
   *
   * An index that lies outside the grid's current range is not translated – it is used as the physical index as it
   * is, the same way {@link Core#setCellMeta} writes one. With nothing trimmed, that keeps a coordinate captured
   * before the data shrank (through `updateData`, which keeps the cell meta) addressing the record it was written
   * to. With rows or columns trimmed (`trimRows`, a filter), the physical index the raw value names can be a live
   * trimmed record, or a record the grid shows at a different visual index (when the trimmed records sit before it),
   * so such a call removes the key from that record without an error – pass the visual index of the cell instead.
   *
   * @memberof Core#
   * @function removeCellMeta
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @param {string} key Property name.
   * @fires Hooks#beforeRemoveCellMeta
   * @fires Hooks#afterRemoveCellMeta
   */
  this.removeCellMeta = function(row: number, column: number, key: string) {
    operationScope.run('remove_cell_meta', undefined, () => {
      const [physicalRow, physicalColumn] = toCellMetaPhysicalCoords(row, column);

      let cachedValue = metaManager.getCellMetaKeyValue(physicalRow, physicalColumn, key);

      const hookResult = instance.runHooks('beforeRemoveCellMeta', row, column, key, cachedValue);

      if (hookResult !== false) {
        writeCellMetaChange(physicalRow, physicalColumn, key, () => {
          metaManager.removeCellMeta(physicalRow, physicalColumn, key);
        });

        instance.runHooks('afterRemoveCellMeta', row, column, key, cachedValue);
      }

      cachedValue = null;
    });
  };

  /**
   * Translates the visual coordinates a cell meta mutator receives into the physical ones the meta
   * manager stores under. An index inside the grid's current range is translated through the index
   * mappers; an index outside it is used as the physical index as it is, so a key written past the
   * current range can be read and removed again by the same coordinates. {@link Core#setCellMeta},
   * {@link Core#removeCellMeta} and `_setCellMetaDeclarative` all resolve their coordinates here, so
   * a change to the rule (for example for trimmed rows) reaches every one of them.
   *
   * @param {number} row Visual row index, or a raw index past the current range.
   * @param {number} column Visual column index, or a raw index past the current range.
   * @returns {number[]} The `[physicalRow, physicalColumn]` pair.
   */
  function toCellMetaPhysicalCoords(row: number, column: number): [number, number] {
    const physicalRow = row < instance.countRows() ? instance.toPhysicalRow(row) : row;
    const physicalColumn = column < instance.countCols() ? instance.toPhysicalColumn(column) : column;

    return [physicalRow, physicalColumn];
  }

  /**
   * Runs one cell meta write and journals it when a transaction records. Only an imperative write
   * is journaled – one made while a `cell`-option or plugin-declarative scope is open is
   * configuration being applied, not a user action. The values are kept by reference: a meta value
   * can be a function or a class instance (a `renderer`, an `editor`) whose identity matters, and
   * meta values are replaced, not mutated in place.
   *
   * @param {number} physicalRow The physical row index.
   * @param {number} physicalColumn The physical column index.
   * @param {string} key The meta key.
   * @param {Function} write The write.
   */
  function writeCellMetaChange(physicalRow: number, physicalColumn: number, key: string, write: () => void) {
    const shouldRecord = operationScope.getRecordingTransaction() !== null &&
      !UNJOURNALED_META_KEYS.has(key) &&
      metaManager.isUserDefinedMetaRecording() &&
      Number.isInteger(physicalRow) &&
      Number.isInteger(physicalColumn);

    if (!shouldRecord) {
      write();

      return;
    }

    // An `editor` write also adds or drops the `editor: true` request the meta layer keeps under its
    // own key, so that key is journaled with it, and FIRST: an undo replays the entries in reverse, and
    // restoring an absent `editor` removes the request as well, so the request must be put back after it.
    const keys = key === 'editor' ? [TYPE_EDITOR_REQUESTED_KEY, key] : [key];
    const before = keys.map(journaledKey => metaManager.getCellMetaKeyState(physicalRow, physicalColumn, journaledKey));

    write();

    keys.forEach((journaledKey, index) => {
      const after = metaManager.getCellMetaKeyState(physicalRow, physicalColumn, journaledKey);
      const previous = before[index];

      if (previous.hadOwn === after.hadOwn && previous.value === after.value && previous.origin === after.origin) {
        return;
      }

      operationScope.record({
        type: 'meta', physicalRow, physicalColumn, key: journaledKey, before: previous, after,
      });
    });
  }

  /**
   * Removes or adds one or more rows of the cell meta objects to the cell meta collections.
   *
   * @since 0.30.0
   * @memberof Core#
   * @function spliceCellsMeta
   * @param {number} visualIndex A visual index that specifies at what position to add/remove items.
   * @param {number} [deleteAmount=0] The number of items to be removed. If set to 0, no cell meta objects will be removed.
   * @param {...object} [cellMetaRows] The new cell meta row objects to be added to the cell meta collection.
   */
  this.spliceCellsMeta = function(
    this: HotInstance & CoreInternals, visualIndex: number, deleteAmount = 0, ...cellMetaRows: object[]) {
    if (cellMetaRows.length > 0 && !Array.isArray(cellMetaRows[0])) {
      throwWithCause('The 3rd argument (cellMetaRows) has to be passed as an array of cell meta objects array.');
    }

    // One operation, so the shift is journaled (`recordMetaRowsShift()` records only inside one) and the
    // meta the inserted rows get is part of the same undo step.
    operationScope.run('splice_cells_meta', undefined, () => {
      if (deleteAmount > 0) {
        const physicalRow = instance.toPhysicalRow(visualIndex);

        recordMetaRowsShift(instance, false, physicalRow, deleteAmount);
        metaManager.removeRow(physicalRow, deleteAmount);
      }

      if (cellMetaRows.length > 0) {
        arrayEach(cellMetaRows.reverse(), (cellMetaRow) => {
          const physicalRow = instance.toPhysicalRow(visualIndex);

          recordMetaRowsShift(instance, true, physicalRow, 1);
          metaManager.createRow(physicalRow);

          arrayEach(cellMetaRow as unknown[],
            (cellMeta, columnIndex) => {
              this.setCellMetaObject(visualIndex, columnIndex, cellMeta as Record<string, unknown>);
            });
        });
      }
    });

    instance.render();
  };

  /**
   * Set cell meta data object defined by `prop` to the corresponding params `row` and `column`.
   *
   * @memberof Core#
   * @function setCellMetaObject
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @param {object} prop Meta object.
   */
  this.setCellMetaObject = function(row: number, column: number, prop: Record<string, unknown>) {
    if (typeof prop === 'object') {
      operationScope.run('set_cell_meta', undefined, () => {
        objectEach(prop, (value, key) => {
          this.setCellMeta(row, column, key, value);
        });
      });
    }
  };

  /**
   * Writes a configuration-derived cell meta value declaratively. The value is applied to the cell meta
   * (so it is retained while the cell is released from the viewport by the meta eviction), but is NOT
   * recorded as user-defined, so an `updateSettings` cache reset clears it and the caller re-applies it
   * from the current configuration. Used by built-in plugins that derive cell meta from their own
   * configuration (for example ColumnSummary) and re-apply it on each update.
   *
   * This is NOT how the declarative `cell` option behaves: the option's writes are filed in their own
   * bucket and replayed across the reset, because nothing re-applies them afterwards. A write made here
   * belongs to no bucket, which is what keeps a stale value from surviving into a configuration that no
   * longer covers the cell.
   *
   * Unlike the public `setCellMeta`, this does NOT fire `beforeSetCellMeta`/`afterSetCellMeta` and is
   * not vetoable: the write is plugin-internal render state the user never requested, so it must not
   * surface through public hooks or be blocked by a `beforeSetCellMeta` veto. This matches the direct
   * meta-object write these plugins used before the viewport meta eviction was introduced.
   *
   * Internal API: deliberately NOT declared on the public `HotInstance` type (`core/types.ts`), so it
   * is not exposed to third-party code or the published `.d.ts`. Built-in consumers reach it through a
   * local internal type (see `HotInstanceInternal` in the ColumnSummary plugin). Do not add it to
   * `HotInstance` - that would turn an implementation detail into a supported public API.
   *
   * @private
   * @memberof Core#
   * @function _setCellMetaDeclarative
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @param {string} key The property name to set.
   * @param {*} value The value to write.
   */
  this._setCellMetaDeclarative = function(row: number, column: number, key: string, value: unknown) {
    const [physicalRow, physicalColumn] = toCellMetaPhysicalCoords(row, column);

    metaManager.disableUserDefinedMetaRecording();

    try {
      metaManager.setCellMeta(physicalRow, physicalColumn, key, value);
    } finally {
      metaManager.enableUserDefinedMetaRecording();
    }
  };

  /**
   * Removes a cell meta key by the PHYSICAL coordinates it is stored under, journaled for undo like
   * {@link Core#removeCellMeta}. It exists for a record the visual space cannot name: a row or column
   * a trimming map (`trimRows`, a filter) hides has no visual index, and {@link Core#removeCellMeta}
   * reads an index past the current range as a raw physical one, which then names a different record.
   * A plugin that owns a meta key uses it to clear the key from every record that carries it.
   *
   * It fires no `beforeRemoveCellMeta`/`afterRemoveCellMeta` hook, because those carry visual
   * coordinates, which such a record does not have. Call {@link Core#removeCellMeta} for every
   * record that has a visual index.
   *
   * Internal API: deliberately NOT declared on the public `HotInstance` type, the same way
   * `_setCellMetaDeclarative` is not.
   *
   * @private
   * @memberof Core#
   * @function _removeCellMetaByPhysicalIndex
   * @param {number} physicalRow Physical row index.
   * @param {number} physicalColumn Physical column index.
   * @param {string} key The property name to remove.
   */
  this._removeCellMetaByPhysicalIndex = function(physicalRow: number, physicalColumn: number, key: string) {
    operationScope.run('remove_cell_meta', undefined, () => {
      writeCellMetaChange(physicalRow, physicalColumn, key, () => {
        metaManager.removeCellMeta(physicalRow, physicalColumn, key);
      });
    });
  };

  /**
   * Writes a cell meta key by the PHYSICAL coordinates it is stored under, journaled for undo like
   * {@link Core#setCellMeta}, and fires no `beforeSetCellMeta`/`afterSetCellMeta` hook, so it cannot be
   * vetoed. It exists for a plugin that puts back meta it already owns, where the write is not an edit
   * the application made: the plugin writes the same record the model already describes, and a listener
   * that marks a document dirty or blocks edits on locked cells has nothing to act on.
   *
   * Internal API: deliberately NOT declared on the public `HotInstance` type, the same way
   * `_removeCellMetaByPhysicalIndex` is not.
   *
   * @private
   * @memberof Core#
   * @function _setCellMetaByPhysicalIndex
   * @param {number} physicalRow Physical row index.
   * @param {number} physicalColumn Physical column index.
   * @param {string} key The property name to set.
   * @param {*} value The value to write.
   */
  this._setCellMetaByPhysicalIndex = function(
    physicalRow: number, physicalColumn: number, key: string, value: unknown
  ) {
    operationScope.run('set_cell_meta', undefined, () => {
      writeCellMetaChange(physicalRow, physicalColumn, key, () => {
        metaManager.setCellMeta(physicalRow, physicalColumn, key, value);
      });
    });
  };

  /**
   * Sets a property defined by the `key` property to the meta object of a cell corresponding to params `row` and `column`.
   *
   * This method updates internal cell metadata only. It does not repaint the grid. To reflect visual changes (such as
   * `className`, `type`, or `readOnly`), call [render()](@/api/core.md#render) afterward. Because this method never
   * renders on its own, several such calls followed by one [render()](@/api/core.md#render) already cost exactly one
   * render. Wrapping them in [batch()](@/api/core.md#batch) alone does **not** repaint the grid: `batch()` only
   * suppresses renders that other operations would have triggered, so it still needs a
   * [render()](@/api/core.md#render) inside its callback. For why the repaint is a separate step, see the
   * [Understanding rendering](@/guides/optimization/rendering/rendering.md) guide.
   *
   * An index that lies outside the grid's current range is not translated – it is used as the physical index as it
   * is. {@link Core#removeCellMeta} reads such an index the same way, so a key written past the current range can
   * be removed again by the same coordinates. That holds with nothing trimmed. With rows or columns trimmed
   * (`trimRows`, a filter), the physical index the raw value names can be a live trimmed record, or a record the
   * grid shows at a different visual index (when the trimmed records sit before it), so such a call writes the key
   * onto that record – pass the visual index of the cell instead.
   *
   * @memberof Core#
   * @function setCellMeta
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @param {string} key Property name.
   * @param {string} value Property value.
   * @fires Hooks#beforeSetCellMeta
   * @fires Hooks#afterSetCellMeta
   */
  this.setCellMeta = function(row: number, column: number, key: string, value: string) {
    operationScope.run('set_cell_meta', undefined, () => {
      const allowSetCellMeta = instance.runHooks('beforeSetCellMeta', row, column, key, value);

      if (allowSetCellMeta === false) {
        return;
      }

      const [physicalRow, physicalColumn] = toCellMetaPhysicalCoords(row, column);

      writeCellMetaChange(physicalRow, physicalColumn, key, () => {
        metaManager.setCellMeta(physicalRow, physicalColumn, key, value);
      });

      instance.runHooks('afterSetCellMeta', row, column, key, value);
    });
  };

  /**
   * Get all the cells meta settings at least once generated in the table (in order of cell initialization).
   *
   * @memberof Core#
   * @function getCellsMeta
   * @returns {Array} Returns an array of ColumnSettings object instances.
   */
  this.getCellsMeta = function() {
    return metaManager.getCellsMeta();
  };

  /**
   * Returns the cell properties object for the given `row` and `column` coordinates.
   *
   * The returned object reflects the effective cell configuration after
   * [cascading configuration](@/guides/configuration/configuration-options/configuration-options.md#cascading-configuration)
   * (grid, column, and cell levels). To read global grid settings only, use {@link Core#getSettings}.
   * To read column-level meta, use {@link Core#getColumnMeta}.
   *
   * For a read-only bulk scan over many cells, use {@link Core#getCellMetaTransient} instead: it
   * returns the same data without permanently caching a meta object per cell.
   *
   * @memberof Core#
   * @function getCellMeta
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @param {object} options Execution options for the `getCellMeta` method.
   * @param {boolean} [options.skipMetaExtension=false] If `true`, skips extending the cell meta object. This means, the `cells` function, as well as the `afterGetCellMeta` and `beforeGetCellMeta` hooks, will not be called.
   * @returns {object} The cell properties object.
   * @fires Hooks#beforeGetCellMeta
   * @fires Hooks#afterGetCellMeta
   */
  this.getCellMeta = function<M extends object = CellProperties>(
    row: number, column: number, options = { skipMetaExtension: false }
  ): M {
    let physicalRow = instance.toPhysicalRow(row);
    let physicalColumn = instance.toPhysicalColumn(column);

    if (physicalRow === null) {
      physicalRow = row;
    }

    if (physicalColumn === null) {
      physicalColumn = column;
    }

    return metaManager.getCellMeta(physicalRow, physicalColumn, {
      visualRow: row,
      visualColumn: column,
      ...options
    }) as M;
  };

  /**
   * Returns the cell properties object for the given `row` and `column` coordinates without
   * retaining it in the cell meta cache.
   *
   * Like {@link Core#getCellMeta}, the returned object reflects the effective cell configuration after
   * [cascading configuration](@/guides/configuration/configuration-options/configuration-options.md#cascading-configuration)
   * and dynamic extension (the `cells` function and the `beforeGetCellMeta`/`afterGetCellMeta`
   * hooks run). Unlike `getCellMeta`, when the cell has no stored meta object the extension runs
   * on a temporary object that is not saved, so scanning many cells (for example, a whole column
   * or the entire dataset) does not permanently allocate one meta object per visited cell. Cells
   * that already carry stored meta (for example, written by {@link Core#setCellMeta} or the `cell` option)
   * return their stored object, exactly as `getCellMeta` would.
   *
   * Use this method for read-only bulk scans. Do not write to the returned object - for cells
   * without stored meta the write lands on the temporary object and is lost; use `setCellMeta`
   * to persist values.
   *
   * @memberof Core#
   * @function getCellMetaTransient
   * @since 18.1.0
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @returns {object} The cell properties object.
   * @fires Hooks#beforeGetCellMeta
   * @fires Hooks#afterGetCellMeta
   */
  this.getCellMetaTransient = function<M extends object = CellProperties>(row: number, column: number): M {
    let physicalRow = instance.toPhysicalRow(row);
    let physicalColumn = instance.toPhysicalColumn(column);

    if (physicalRow === null) {
      physicalRow = row;
    }

    if (physicalColumn === null) {
      physicalColumn = column;
    }

    return metaManager.getCellMetaTransient(physicalRow, physicalColumn, {
      visualRow: row,
      visualColumn: column,
    }) as M;
  };

  /**
   * Returns the meta information for the provided column.
   *
   * The returned object reflects the column-level configuration after
   * [cascading configuration](@/guides/configuration/configuration-options/configuration-options.md#cascading-configuration)
   * (grid and column levels). To read global grid settings only, use {@link Core#getSettings}.
   * To read the effective configuration for a specific cell, use {@link Core#getCellMeta}.
   *
   * @since 14.5.0
   * @memberof Core#
   * @function getColumnMeta
   * @param {number} column Visual column index.
   * @returns {object}
   */
  this.getColumnMeta = function(column: number) {
    return metaManager.getColumnMeta(instance.toPhysicalColumn(column));
  };

  /**
   * Returns an array of cell meta objects for specified physical row index.
   *
   * @memberof Core#
   * @function getCellMetaAtRow
   * @param {number} row Physical row index.
   * @returns {Array}
   */
  this.getCellMetaAtRow = function(row: number) {
    return metaManager.getCellsMetaAtRow(row);
  };

  /**
   * Checks if your [data format](@/guides/getting-started/binding-to-data/binding-to-data.md#compatible-data-types)
   * and [configuration options](@/guides/configuration/configuration-options/configuration-options.md)
   * allow for changing the number of columns.
   *
   * Returns `false` when your data is an array of objects,
   * or when you use the [`columns`](@/api/options.md#columns) option.
   * Otherwise, returns `true`.
   *
   * @memberof Core#
   * @function isColumnModificationAllowed
   * @returns {boolean}
   */
  this.isColumnModificationAllowed = function() {
    return !(instance.dataType === 'object' || tableMeta.columns);
  };

  /**
   * Returns the cell renderer function by given `row` and `column` arguments.
   *
   * @memberof Core#
   * @function getCellRenderer
   * @param {number|object} rowOrMeta Visual row index or cell meta object (see {@link Core#getCellMeta}).
   * @param {number} column Visual column index.
   * @returns {Function} Returns the renderer function.
   * @example
   * ```js
   * // Get cell renderer using `row` and `column` coordinates.
   * hot.getCellRenderer(1, 1);
   * // Get cell renderer using cell meta object.
   * hot.getCellRenderer(hot.getCellMeta(1, 1));
   * ```
   */
  this.getCellRenderer = function(rowOrMeta: number | Record<string, unknown>, column: number) {
    const cellRenderer = typeof rowOrMeta === 'number' ?
      (instance.getCellMeta(rowOrMeta, column) as Record<string, unknown>).renderer : rowOrMeta.renderer;

    if (typeof cellRenderer === 'string') {
      return getRenderer(cellRenderer);
    }

    return isUndefined(cellRenderer) ? getRenderer('text') : cellRenderer as BaseRenderer;
  };

  /**
   * Returns the cell editor class by the provided `row` and `column` arguments.
   *
   * @memberof Core#
   * @function getCellEditor
   * @param {number} rowOrMeta Visual row index or cell meta object (see {@link Core#getCellMeta}).
   * @param {number} column Visual column index.
   * @returns {Function|boolean} Returns the editor class or `false` is cell editor is disabled.
   * @example
   * ```js
   * // Get cell editor class using `row` and `column` coordinates.
   * hot.getCellEditor(1, 1);
   * // Get cell editor class using cell meta object.
   * hot.getCellEditor(hot.getCellMeta(1, 1));
   * ```
   */
  this.getCellEditor = function(rowOrMeta: number | Record<string, unknown>, column: number) {
    const cellEditor = typeof rowOrMeta === 'number' ?
      (instance.getCellMeta(rowOrMeta, column) as Record<string, unknown>).editor : rowOrMeta.editor;

    if (typeof cellEditor === 'string') {
      return getEditor(cellEditor);
    }

    type EditorConstructor = (new (hotInstance: HotInstance) => unknown) & { EDITOR_TYPE?: string };

    // An `editor` of `true` names no editor. The meta layers already drop it on the way in, so
    // reaching this branch means it was written straight onto the cell meta (for example by a
    // `beforeGetCellMeta` hook). Fall back to the default editor rather than returning the bare
    // boolean, which `getEditorInstance()` cannot resolve and would throw on.
    return ((isUndefined(cellEditor) || cellEditor === true) ?
      getEditor('text') : cellEditor) as EditorConstructor;
  };

  /**
   * Returns the cell validator by `row` and `column`.
   *
   * When the cell has a finite [`maxLength`](@/api/options.md#maxlength), the returned function also
   * checks the length of the value, before it runs the validator that you configured.
   *
   * A validator function can read the cell properties object through `this`. The type of the returned
   * function declares no `this`, so call it with `call()` and the cell properties object:
   * `validator.call(hot.getCellMeta(row, column), value, callback)`.
   *
   * @memberof Core#
   * @function getCellValidator
   * @param {number|object} rowOrMeta Visual row index or cell meta object (see {@link Core#getCellMeta}).
   * @param {number} column Visual column index.
   * @returns {Function|RegExp|undefined} The validator function.
   * @example
   * ```js
   * // Get cell validator using `row` and `column` coordinates.
   * hot.getCellValidator(1, 1);
   * // Get cell validator using cell meta object.
   * hot.getCellValidator(hot.getCellMeta(1, 1));
   * ```
   */
  this.getCellValidator = function(rowOrMeta: number | Record<string, unknown>, column: number) {
    const cellMeta = typeof rowOrMeta === 'number' ?
      instance.getCellMeta(rowOrMeta, column) as Record<string, unknown> : rowOrMeta;
    const cellValidator = typeof cellMeta.validator === 'string' ?
      getValidator(cellMeta.validator) :
      cellMeta.validator as ((value: unknown, callback: (valid: boolean) => void) => void) | RegExp | undefined;

    // A cell with a finite `maxLength` always has a validator, so that the editor and the change
    // pipeline validate it. The length check runs together with the configured validator, if any.
    // `validator: false` turns the configured validator off, but not the length check.
    return isMaxLengthActive(cellMeta.maxLength) ? withMaxLength(cellValidator) : cellValidator;
  };

  /**
   * Validates every cell in the data set,
   * using a [validator function](@/guides/cell-functions/cell-validator/cell-validator.md) configured for each cell.
   *
   * Doesn't validate cells that are currently [trimmed](@/guides/rows/row-trimming/row-trimming.md)
   * or [filtered](@/guides/columns/column-filter/column-filter.md),
   * as such cells are not included in the data set until you bring them back again.
   *
   * Does validate rows hidden with [`HiddenRows`](@/api/hiddenRows.md) and columns hidden with
   * [`HiddenColumns`](@/api/hiddenColumns.md). Those cells stay in the data set.
   *
   * An `autocomplete`, `dropdown`, or `multiselect` cell is validated on the value it stores, the same
   * value an edit validates. A [`valueGetter`](@/api/options.md#valuegetter) you configure yourself is
   * applied first, as before.
   *
   * After the validation, the `callback` function is fired, with the `valid` argument set to:
   * - `true` for valid cells
   * - `false` for invalid cells
   *
   * @memberof Core#
   * @function validateCells
   * @param {Function} [callback] The callback function.
   * @example
   * ```js
   * hot.validateCells((valid) => {
   *   if (valid) {
   *     // ... code for validated cells
   *   }
   * })
   * ```
   */
  this.validateCells = function(this: HotInstance & CoreInternals, callback?: (valid: boolean) => void) {
    this._validateCells(callback);
  };

  /**
   * Validates rows using their validator functions and calls callback when finished.
   *
   * If one of the cells is invalid, the callback will be fired with `'valid'` arguments as `false` - otherwise it
   *  would equal `true`.
   *
   * An `autocomplete`, `dropdown`, or `multiselect` cell is validated on the value it stores, the same
   * value an edit validates. A [`valueGetter`](@/api/options.md#valuegetter) you configure yourself is
   * applied first, as before.
   *
   * @memberof Core#
   * @function validateRows
   * @param {Array} [rows] Array of validation target visual row indexes.
   * @param {Function} [callback] The callback function.
   * @example
   * ```js
   * hot.validateRows([3, 4, 5], (valid) => {
   *   if (valid) {
   *     // ... code for validated rows
   *   }
   * })
   * ```
   */
  this.validateRows = function(this: HotInstance & CoreInternals, rows: number[], callback?: (valid: boolean) => void) {
    if (!Array.isArray(rows)) {
      throwWithCause('validateRows parameter `rows` must be an array');
    }
    this._validateCells(callback, rows);
  };

  /**
   * Validates columns using their validator functions and calls callback when finished.
   *
   * If one of the cells is invalid, the callback will be fired with `'valid'` arguments as `false` - otherwise it
   *  would equal `true`.
   *
   * An `autocomplete`, `dropdown`, or `multiselect` cell is validated on the value it stores, the same
   * value an edit validates. A [`valueGetter`](@/api/options.md#valuegetter) you configure yourself is
   * applied first, as before.
   *
   * @memberof Core#
   * @function validateColumns
   * @param {Array} [columns] Array of validation target visual columns indexes.
   * @param {Function} [callback] The callback function.
   * @example
   * ```js
   * hot.validateColumns([3, 4, 5], (valid) => {
   *   if (valid) {
   *     // ... code for validated columns
   *   }
   * })
   * ```
   */
  this.validateColumns = function(
    this: HotInstance & CoreInternals, columns: number[], callback?: (valid: boolean) => void) {
    if (!Array.isArray(columns)) {
      throwWithCause('validateColumns parameter `columns` must be an array');
    }
    this._validateCells(callback, undefined, columns);
  };

  /**
   * Validates all cells using their validator functions and calls callback when finished.
   *
   * If one of the cells is invalid, the callback will be fired with `'valid'` arguments as `false` - otherwise it would equal `true`.
   *
   * Private use intended.
   *
   * @private
   * @memberof Core#
   * @function _validateCells
   * @param {Function} [callback] The callback function.
   * @param {Array} [rows] An array of validation target visual row indexes.
   * @param {Array} [columns] An array of validation target visual column indexes.
   */
  this._validateCells = function(callback: () => void, rows: number[], columns: number[]) {
    const waitingForValidator = ValidatorsQueue();

    if (callback) {
      waitingForValidator.onQueueEmpty = callback;
    }

    let i = instance.countRows() - 1;

    while (i >= 0) {
      if (rows !== undefined && rows.indexOf(i) === -1) {
        i -= 1;
        continue;
      }
      let j = instance.countCols() - 1;

      while (j >= 0) {
        if (columns !== undefined && columns.indexOf(j) === -1) {
          j -= 1;
          continue;
        }
        waitingForValidator.addValidatorToQueue();

        // The transient read keeps a bulk validation from permanently materializing one meta
        // object per validated cell (O(rows x columns) retention). Cells with stored meta -
        // including every currently rendered cell - still receive their `valid` result on the
        // stored object, because the transient read returns the stored object for them.
        const row = i;
        const column = j;
        const cellMeta = instance.getCellMetaTransient(row, column);

        // The value an edit of the cell would validate (`getValueToValidate()`).
        instance.validateCell(getValueToValidate(row, column, cellMeta), cellMeta, (result: boolean) => {
          if (typeof result !== 'boolean') {
            throwWithCause('Validation error: result is not boolean');
          }
          if (result === false) {
            waitingForValidator.valid = false;

            // A failed result written on a throwaway object would be lost - persist it on the
            // stored meta (a DIRECT write, exactly like the edit-path validation flow; NOT
            // `setCellMeta`, which would mark the property as user-persisted and change
            // updateSettings/eviction semantics). Only failures materialize, so retention stays
            // O(invalid cells); the eviction pass already keeps `valid === false` cells.
            // `validateCell` now makes the same write, for the same reason plus the async-detach
            // case - this one is kept so the guarantee does not depend on that call site, and both
            // write the identical value on the identical object.
            const storedCellMeta = instance.getCellMeta(row, column, { skipMetaExtension: true });

            storedCellMeta.valid = false;
            writeInvalidReason(storedCellMeta, readInvalidReason(cellMeta));
            markCellMetaChanged(storedCellMeta);
          }
          waitingForValidator.removeValidatorFormQueue();
        }, 'validateCells');

        // A `beforeValidate` listener destroyed the grid, so no other cell is validated.
        if (!instance) {
          return;
        }

        j -= 1;
      }
      i -= 1;
    }

    waitingForValidator.checkIfQueueIsEmpty();
  };

  /**
   * Returns an array of row headers' values (if they are enabled). If param `row` was given, it returns the header of the given row as a string.
   *
   * @memberof Core#
   * @function getRowHeader
   * @param {number} [row] Visual row index.
   * @fires Hooks#modifyRowHeader
   * @fires Hooks#modifyRowHeaderValue
   * @returns {Array|string|number} Array of header values / single header value.
   */
  this.getRowHeader = function(row: number) {
    let rowHeader: unknown = tableMeta.rowHeaders;
    let physicalRow = row;

    if (physicalRow !== undefined) {
      physicalRow = instance.runHooks('modifyRowHeader', physicalRow);
    }

    if (physicalRow === undefined) {
      const headers: unknown[] = [];

      rangeEach(instance.countRows() - 1, (i: number) => {
        headers.push(instance.getRowHeader(i));
      });
      rowHeader = headers;

    } else if (Array.isArray(rowHeader) && rowHeader[physicalRow] !== undefined) {
      rowHeader = rowHeader[physicalRow];

    } else if (isFunction(rowHeader)) {
      rowHeader = rowHeader(physicalRow);

    } else if (rowHeader && typeof rowHeader !== 'string' && typeof rowHeader !== 'number') {
      rowHeader = physicalRow + 1;
    }

    if (row !== undefined) {
      rowHeader = instance.runHooks('modifyRowHeaderValue', rowHeader, row);
    }

    return rowHeader as string | string[];
  };

  /**
   * Returns information about if this table is configured to display row headers.
   *
   * @memberof Core#
   * @function hasRowHeaders
   * @returns {boolean} `true` if the instance has the row headers enabled, `false` otherwise.
   */
  this.hasRowHeaders = function() {
    return !!tableMeta.rowHeaders;
  };

  /**
   * Returns information about if this table is configured to display column headers.
   *
   * @memberof Core#
   * @function hasColHeaders
   * @returns {boolean} `true` if the instance has the column headers enabled, `false` otherwise.
   */
  this.hasColHeaders = function() {
    if (tableMeta.colHeaders !== undefined && tableMeta.colHeaders !== null) { // Polymer has empty value = null
      return !!tableMeta.colHeaders;
    }
    for (let i = 0, ilen = instance.countCols(); i < ilen; i++) {
      if (instance.getColHeader(i)) {
        return true;
      }
    }

    return false;
  };

  /**
   * What `hasExternalDataSource` answered at the end of the last settings update that sent `dataProvider` (or
   * at init). A payload without `dataProvider` does not re-apply the plugin, so an object completed in place
   * and followed by such an update has not been fetched yet, and recording that answer would skip the
   * placeholder when the object is sent again. A settings update compares it with the answer
   * for its own payload, because a `dataProvider` object completed in place answers `true` even before the payload
   * merges, and only the earlier answer shows that the grid was not server-backed yet.
   */
  let hadExternalDataSource = false;

  /**
   * Caches the index translation that `getColHeader` derives from the `columns` option when that
   * option is a function: the source column indexes for which `columns(index)` returns a truthy
   * settings object. Only the membership array is cached — titles are still read live from the
   * `columns` function. Rebuilt when the function reference or the column count changes; cleared
   * by `updateSettings`.
   */
  let columnsSettingIndexes: {
    columns: (...args: unknown[]) => Record<string, unknown>;
    columnsLen: number;
    indexes: number[];
  } | null = null;

  /**
   * Gets the values of column headers (if column headers are [enabled](@/api/options.md#colheaders)).
   *
   * To get an array with the values of all
   * [bottom-most](@/guides/cell-features/clipboard/clipboard.md#copy-with-headers) column headers,
   * call `getColHeader()` with no arguments.
   *
   * To get the value of the bottom-most header of a specific column, use the `column` parameter.
   *
   * To get the value of a [specific-level](@/guides/columns/column-groups/column-groups.md) header
   * of a specific column, use the `column` and `headerLevel` parameters.
   *
   * Read more:
   * - [Guides: Column groups](@/guides/columns/column-groups/column-groups.md)
   * - [Options: `colHeaders`](@/api/options.md#colheaders)
   * - [Guides: Copy with headers](@/guides/cell-features/clipboard/clipboard.md#copy-with-headers)
   *
   * ```js
   * // get the contents of all bottom-most column headers
   * hot.getColHeader();
   *
   * // get the contents of the bottom-most header of a specific column
   * hot.getColHeader(5);
   *
   * // get the contents of a specific column header at a specific level
   * hot.getColHeader(5, -2);
   * ```
   *
   * @memberof Core#
   * @function getColHeader
   * @param {number} [column] A visual column index.
   * @param {number} [headerLevel=-1] (Since 12.3.0) Header level index. Accepts positive (0 to n)
   *                                  and negative (-1 to -n) values. For positive values, 0 points to the
   *                                  topmost header. For negative values, -1 points to the bottom-most
   *                                  header (the header closest to the cells).
   * @fires Hooks#modifyColHeader
   * @fires Hooks#modifyColumnHeaderValue
   * @returns {Array|string|number} Column header values.
   */
  this.getColHeader = function(column: number, headerLevel = -1) {
    const columnIndex = instance.runHooks('modifyColHeader', column);

    if (columnIndex === undefined) {
      const out: Array<string | number | null> = [];

      const ilen = instance.countCols();

      for (let i = 0; i < ilen; i++) {
        out.push(instance.getColHeader(i) as string | number | null);
      }

      return out as string[];
    }

    let result: unknown = tableMeta.colHeaders;
    const columns = tableMeta.columns;
    const columnsFn = typeof columns === 'function' ? columns : null;
    const physicalColumn = instance.toPhysicalColumn(columnIndex as number);
    let columnSettings: Record<string, unknown> | null = null;

    if (columnsFn !== null) {
      const columnsLen = instance.countCols();

      if (columnsSettingIndexes === null || columnsSettingIndexes.columns !== columnsFn ||
          columnsSettingIndexes.columnsLen !== columnsLen) {
        const indexes: number[] = [];

        for (let index = 0; index < columnsLen; index++) {
          if (columnsFn(index)) {
            indexes.push(index);
          }
        }

        columnsSettingIndexes = { columns: columnsFn, columnsLen, indexes };
      }

      columnSettings = columnsFn(columnsSettingIndexes.indexes[physicalColumn!]) ?? null;
    }

    if (tableMeta.colHeaders === false) {
      result = null;

    } else if (columnSettings && columnSettings.title) {
      result = columnSettings.title;

    } else if (columns && !isFunction(columns) && columns[physicalColumn!] &&
               columns[physicalColumn!].title) {
      result = columns[physicalColumn!].title;

    } else if (Array.isArray(tableMeta.colHeaders) && tableMeta.colHeaders[physicalColumn!] !== undefined) {
      result = tableMeta.colHeaders[physicalColumn!];

    } else if (isFunction(tableMeta.colHeaders)) {
      result = tableMeta.colHeaders(physicalColumn!);

    } else if (tableMeta.colHeaders && typeof tableMeta.colHeaders !== 'string' &&
               typeof tableMeta.colHeaders !== 'number') {
      result = spreadsheetColumnLabel(columnIndex as number); // see #1458
    }

    result = instance.runHooks('modifyColumnHeaderValue', result, column, headerLevel);

    return result as string | string[];
  };

  /**
   * Return column width from settings (no guessing). Private use intended.
   *
   * A `null` width names no width and is returned as `undefined`, the way `AutoColumnSize#isEnabled()`
   * reads `colWidths: null`. Returned as a width, it skipped the AutoColumnSize sizes in `getColWidth()`,
   * and every column fell back to the default width.
   *
   * @private
   * @memberof Core#
   * @function _getColWidthFromSettings
   * @param {number} col Visual col index. The `colWidths` function is called with the matching physical index,
   * and the `colWidths` array is read at the entry that column was declared at, which it keeps when columns are
   * inserted or removed (`ColumnSizeSettings`). A column outside the grid gets no width from either.
   * @returns {number|undefined}
   */
  this._getColWidthFromSettings = function(col: number) {
    let width;

    // We currently don't support cell meta objects for headers (negative values)
    if (col >= 0) {
      const cellProperties = instance.getCellMeta(0, col) as Record<string, unknown>;

      width = cellProperties.width;
    }

    width ??= tableMeta.colWidths;

    if (width !== undefined && width !== null) {
      switch (typeof width) {
        case 'object': { // array, addressed by the physical column index
          if (col < 0) {
            width = (width as Record<number, unknown>)[col];
            break;
          }

          const physicalColumn = instance.toPhysicalColumn(col);
          // The grid-level array is read through the entry each column was declared at, which the column keeps
          // when columns are inserted or removed. A column inserted between others has none. A column outside
          // the index mapper has no physical index and keeps the index it was given.
          const entry = physicalColumn === null ?
            col : columnSizeSettings.getDeclaredIndex(physicalColumn, width as unknown[]);

          width = entry === null ? undefined : (width as Record<number, unknown>)[entry];
          break;
        }

        case 'function': { // called with the physical column index
          // A header, and a column outside the index mapper, keep the index they were given.
          const physicalColumn = (col >= 0 ? instance.toPhysicalColumn(col) : null) ?? col;

          width = (width as (col: number) => unknown)(physicalColumn);
          break;
        }
        default:
          break;
      }
      if (typeof width === 'string') {
        width = Number.parseInt(width, 10);
      }
    }

    return (width ?? undefined) as number | undefined;
  };

  /**
   * Returns the width of the requested column.
   *
   * Passing [`colWidths`](@/api/options.md#colwidths) to
   * [`updateSettings()`](@/api/core.md#updatesettings) discards the widths stored by
   * [`ManualColumnResize`](@/api/manualColumnResize.md), so the option applies again from that point
   * on.
   *
   * @memberof Core#
   * @function getColWidth
   * @param {number} column Visual column index.
   * @param {string} [source] The source of the call.
   * @returns {number} Column width.
   * @fires Hooks#modifyColWidth
   */
  this.getColWidth = function(column: number, source: string): number {
    let width = instance._getColWidthFromSettings(column) as number | undefined;

    width = instance.runHooks('modifyColWidth', width, column, source) as number | undefined;

    if (width === undefined) {
      width = DEFAULT_COLUMN_WIDTH;
    }

    return width;
  };

  /**
   * Resolves one row's value out of the `rowHeights` or `minRowHeights` setting. The function is called
   * with the physical row index, and the array is read at the entry the row was declared at (the physical
   * index at the time of the declaration, kept by `RowSizeSettings` across row inserts and removals), so a
   * height stays with its row when rows are moved, sorted, trimmed, filtered, collapsed, inserted, or
   * removed. Headers (negative indexes) have no physical index, so they keep the index they were given, and a row
   * outside the index mapper gets no value. A number and a string apply to every row, so they skip the translation.
   *
   * @param {string} option `rowHeights` or `minRowHeights`.
   * @param {number} row Visual row index.
   * @returns {number|undefined|null}
   */
  const resolveRowHeightByPhysicalIndex = (option: RowSizeOption, row: number) => {
    const setting: unknown = tableMeta[option];

    if (typeof setting !== 'object' && typeof setting !== 'function') {
      return resolveRowHeightSetting(setting, row);
    }

    if (row < 0) {
      return resolveRowHeightSetting(setting, row);
    }

    const physicalRow = instance.toPhysicalRow(row);

    // A row outside the index mapper has no physical index, so no entry of the array or the function applies.
    if (physicalRow === null) {
      return undefined;
    }

    if (!Array.isArray(setting)) {
      return resolveRowHeightSetting(setting, physicalRow);
    }

    const declaredIndex = rowSizeSettings.getDeclaredIndex(option, physicalRow);

    // A row created after the declaration has no entry of its own.
    return declaredIndex === null ? undefined : resolveRowHeightSetting(setting, declaredIndex);
  };

  /**
   * Tells whether the row renders at exactly the height the `rowHeights` option gives it, with
   * taller content clipped, instead of at a minimum the content can grow past. Private use intended.
   *
   * A row is exact when `rowHeights` resolves to a positive number for it and the AutoRowSize plugin is
   * off. The `minRowHeights` option is never exact.
   *
   * The one exception to "exactly" is the first row of the frozen bottom rows: it is drawn one pixel taller,
   * because that pixel is the freeze line above it, which is not part of the height the grid counts for the row.
   *
   * @private
   * @memberof Core#
   * @function _isRowHeightExact
   * @param {number} row Visual row index. The `rowHeights` array and function are read by the matching
   * physical index.
   * @returns {boolean}
   */
  this._isRowHeightExact = function(row: number) {
    if (isAutoRowSizeOn(tableMeta.autoRowSize)) {
      return false;
    }

    return isExactRowHeight(resolveRowHeightByPhysicalIndex('rowHeights', row));
  };

  /**
   * Return row height from settings (no guessing). Private use intended.
   *
   * @private
   * @memberof Core#
   * @function _getRowHeightFromSettings
   * @param {number} row Visual row index. The `rowHeights` and `minRowHeights` array and function are
   * read by the matching physical index.
   * @returns {number}
   */
  this._getRowHeightFromSettings = function(row: number) {
    const rowHeights = resolveRowHeightByPhysicalIndex('rowHeights', row);
    const hasOwnHeight = isExactRowHeight(rowHeights);

    // Resolved once: a `rowHeights` function runs for every rendered row on every draw.
    if (hasOwnHeight && !isAutoRowSizeOn(tableMeta.autoRowSize)) {
      return rowHeights;
    }

    const defaultRowHeight = (instance.stylesHandler as StylesHandler).getDefaultRowHeight(row);
    // `minRowHeights` covers the rows `rowHeights` gives no height of their own.
    const hasRowHeightsOption = tableMeta.rowHeights !== undefined && tableMeta.rowHeights !== null;
    const fallbackHeight = hasRowHeightsOption ? rowHeights : undefined;
    const height = hasOwnHeight ?
      rowHeights : (resolveRowHeightByPhysicalIndex('minRowHeights', row) ?? fallbackHeight);

    const numHeight = height;
    const numDefaultRowHeight = defaultRowHeight as number | null;

    return ((numHeight !== undefined && numHeight !== null &&
      numDefaultRowHeight !== null && numHeight < numDefaultRowHeight)
      ? numDefaultRowHeight
      : numHeight) as number | undefined;
  };

  /**
   * Returns a row's height, as recognized by Handsontable.
   *
   * Depending on your configuration, the method returns (in order of priority):
   *   1. The row height set by the [`ManualRowResize`](@/api/manualRowResize.md) plugin
   *     (if the plugin is enabled).
   *   2. The row height set by the [`rowHeights`](@/api/options.md#rowheights) configuration option
   *     (if the option is set).
   *   3. The row height as measured in the DOM by the [`AutoRowSize`](@/api/autoRowSize.md) plugin
   *     (if the plugin is enabled).
   *   4. `undefined`, if neither [`ManualRowResize`](@/api/manualRowResize.md),
   *     nor [`rowHeights`](@/api/options.md#rowheights),
   *     nor [`AutoRowSize`](@/api/autoRowSize.md) is used.
   *
   * The [`rowHeights`](@/api/options.md#rowheights) array and function are read by the physical index
   * of `row`, so a height stays with its row when rows are moved, sorted, filtered, trimmed, or collapsed.
   *
   * Passing [`rowHeights`](@/api/options.md#rowheights) to
   * [`updateSettings()`](@/api/core.md#updatesettings) discards the heights stored by
   * [`ManualRowResize`](@/api/manualRowResize.md), so the option applies again from that point on.
   *
   * A height set through [`rowHeights`](@/api/options.md#rowheights) is returned as set, even when it is
   * smaller than the default row height. A height set through
   * [`minRowHeights`](@/api/options.md#minrowheights), or through `rowHeights` while
   * [`AutoRowSize`](@/api/autoRowSize.md) is enabled, is never smaller than the default row height.
   *
   * The height returned includes 1 px of the row's bottom border.
   *
   * Mind that this method is different from the
   * [`getRowHeight()`](@/api/autoRowSize.md#getrowheight) method
   * of the [`AutoRowSize`](@/api/autoRowSize.md) plugin.
   *
   * @memberof Core#
   * @function getRowHeight
   * @param {number} row A visual row index.
   * @param {string} [source] The source of the call.
   * @returns {number|undefined} The height of the specified row, in pixels.
   * @fires Hooks#modifyRowHeight
   */
  this.getRowHeight = function(row: number, source: string): number {
    let height = instance._getRowHeightFromSettings(row) as number | undefined;

    height = instance.runHooks('modifyRowHeight', height, row, source) as number | undefined;

    return height as number;
  };

  /**
   * Returns the total number of rows in the data source.
   *
   * @memberof Core#
   * @function countSourceRows
   * @returns {number} Total number of rows.
   */
  this.countSourceRows = function() {
    return dataSource.countRows();
  };

  /**
   * Returns the total number of columns in the data source. It will take value either from schema, columns settings or the first row from the data set. Unlike [countCols()](@/api/core.md#countcols), this value is not affected by the columns configuration option.
   *
   * @memberof Core#
   * @function countSourceCols
   * @returns {number} Total number of columns.
   */
  this.countSourceCols = function() {
    return dataSource.countFirstRowKeys();
  };

  /**
   * Returns the total number of visual rows in the table.
   *
   * @memberof Core#
   * @function countRows
   * @returns {number} Total number of rows.
   */
  this.countRows = function() {
    return datamap.getLength();
  };

  /**
   * Returns the total number of rendered columns. If the columns option is defined, it returns the number of columns set in that configuration, not the number of columns in the data source.
   *
   * @memberof Core#
   * @function countCols
   * @returns {number} Total number of columns.
   */
  this.countCols = function() {
    const maxCols = tableMeta.maxCols;
    const dataLen = instance.columnIndexMapper.getNotTrimmedIndexesLength();

    return Math.min(maxCols, dataLen);
  };

  /**
   * Returns the number of rendered rows including rows that are partially or fully rendered
   * outside the table viewport.
   *
   * @memberof Core#
   * @function countRenderedRows
   * @returns {number} Returns -1 if table is not visible.
   */
  this.countRenderedRows = function(): number {
    const view = instance.view as TableView | undefined;

    return view?._wt.drawn ? view._wt.wtTable.getRenderedRowsCount() as number : -1;
  };

  /**
   * Returns the number of rendered rows that are only visible in the table viewport.
   * The rows that are partially visible are not counted.
   *
   * @memberof Core#
   * @function countVisibleRows
   * @returns {number} Number of visible rows or -1.
   */
  this.countVisibleRows = function(): number {
    const view = instance.view as TableView | undefined;

    return view?._wt.drawn ? view._wt.wtTable.getVisibleRowsCount() as number : -1;
  };

  /**
   * Returns the number of rendered rows including columns that are partially or fully rendered
   * outside the table viewport.
   *
   * @memberof Core#
   * @function countRenderedCols
   * @returns {number} Returns -1 if table is not visible.
   */
  this.countRenderedCols = function(): number {
    const view = instance.view as TableView | undefined;

    return view?._wt.drawn ? view._wt.wtTable.getRenderedColumnsCount() as number : -1;
  };

  /**
   * Returns the number of rendered columns that are only visible in the table viewport.
   * The columns that are partially visible are not counted.
   *
   * @memberof Core#
   * @function countVisibleCols
   * @returns {number} Number of visible columns or -1.
   */
  this.countVisibleCols = function(): number {
    const view = instance.view as TableView | undefined;

    return view?._wt.drawn ? view._wt.wtTable.getVisibleColumnsCount() as number : -1;
  };

  /**
   * Returns the number of rendered row headers.
   *
   * @since 14.0.0
   * @memberof Core#
   * @function countRowHeaders
   * @returns {number} Number of row headers.
   */
  this.countRowHeaders = function(): number {
    const view = instance.view as TableView | undefined;

    return view ? view.getRowHeadersCount() : 0;
  };

  /**
   * Returns the number of rendered column headers.
   *
   * @since 14.0.0
   * @memberof Core#
   * @function countColHeaders
   * @returns {number} Number of column headers.
   */
  this.countColHeaders = function(): number {
    const view = instance.view as TableView | undefined;

    return view ? view.getColumnHeadersCount() : 0;
  };

  /**
   * Returns the number of empty rows. If the optional ending parameter is `true`, returns the
   * number of empty rows at the bottom of the table.
   *
   * @memberof Core#
   * @function countEmptyRows
   * @param {boolean} [ending=false] If `true`, will only count empty rows at the end of the data source.
   * @returns {number} Count empty rows.
   */
  this.countEmptyRows = function(ending = false) {
    let emptyRows = 0;

    rangeEachReverse(instance.countRows() - 1, (visualIndex: number) => {
      if (instance.isEmptyRow(visualIndex)) {
        emptyRows += 1;

      } else if (ending === true) {
        return false;
      }
    });

    return emptyRows;
  };

  /**
   * Returns the number of empty columns. If the optional ending parameter is `true`, returns the number of empty
   * columns at right hand edge of the table.
   *
   * @memberof Core#
   * @function countEmptyCols
   * @param {boolean} [ending=false] If `true`, will only count empty columns at the end of the data source row.
   * @returns {number} Count empty cols.
   */
  this.countEmptyCols = function(ending = false) {
    let emptyColumns = 0;

    rangeEachReverse(instance.countCols() - 1, (visualIndex: number) => {
      if (instance.isEmptyCol(visualIndex)) {
        emptyColumns += 1;

      } else if (ending === true) {
        return false;
      }
    });

    return emptyColumns;
  };

  /**
   * Check if all cells in the row declared by the `row` argument are empty.
   *
   * @memberof Core#
   * @function isEmptyRow
   * @param {number} row Visual row index.
   * @returns {boolean} `true` if the row at the given `row` is empty, `false` otherwise.
   */
  this.isEmptyRow = function(row: number): boolean {
    return (tableMeta.isEmptyRow as Function).call(instance, row) as boolean;
  };

  /**
   * Check if all cells in the the column declared by the `column` argument are empty.
   *
   * @memberof Core#
   * @function isEmptyCol
   * @param {number} column Column index.
   * @returns {boolean} `true` if the column at the given `col` is empty, `false` otherwise.
   */
  this.isEmptyCol = function(column: number): boolean {
    return (tableMeta.isEmptyCol as Function).call(instance, column) as boolean;
  };

  /**
   * Select a single cell, or a single range of adjacent cells.
   *
   * To select a cell, pass its visual row and column indexes, for example: `selectCell(2, 4)`.
   *
   * To select a range, pass the visual indexes of the first and last cell in the range, for example: `selectCell(2, 4, 3, 5)`.
   *
   * If your columns have properties, you can pass those properties' values instead of column indexes, for example: `selectCell(2, 'first_name')`.
   *
   * By default, `selectCell()` also:
   *  - Scrolls the viewport to the newly-selected cells.
   *  - Switches the keyboard focus to Handsontable (by calling Handsontable's [`listen()`](#listen) method).
   *
   * @example
   * ```js
   * // select a single cell
   * hot.selectCell(2, 4);
   *
   * // select a range of cells
   * hot.selectCell(2, 4, 3, 5);
   *
   * // select a single cell, using a column property
   * hot.selectCell(2, 'first_name');
   *
   * // select a range of cells, using column properties
   * hot.selectCell(2, 'first_name', 3, 'last_name');
   *
   * // select a range of cells, without scrolling to them
   * hot.selectCell(2, 4, 3, 5, false);
   *
   * // select a range of cells, without switching the keyboard focus to Handsontable
   * hot.selectCell(2, 4, 3, 5, null, false);
   * ```
   *
   * @memberof Core#
   * @function selectCell
   * @param {number} row A visual row index.
   * @param {number|string} column A visual column index (`number`), or a column property's value (`string`).
   * @param {number} [endRow] If selecting a range: the visual row index of the last cell in the range.
   * @param {number|string} [endColumn] If selecting a range: the visual column index (or a column property's value) of the last cell in the range.
   * @param {boolean} [scrollToCell=true] If `true`, scrolls the viewport to the newly-selected cells. If `false`, keeps the previous viewport.
   * @param {boolean} [changeListener=true] If `true`, switches the keyboard focus to Handsontable. If `false`, keeps the
   * previous keyboard focus. If an element outside Handsontable (such as a custom input) currently owns the browser
   * focus, it remains focused after the call.
   * @returns {boolean} `true`: the selection was successful, `false`: the selection failed, or the grid has no view yet (as inside a hook that fires during initialization).
   */
  this.selectCell = function(
    row: number, column: number, endRow: number, endColumn: number, scrollToCell = true, changeListener = true
  ) {
    if (isUndefined(row) || isUndefined(column)) {
      return false;
    }

    const rowNum = (row === null || row === undefined) || Number.isNaN(Number(row)) ? 0 : Number(row);
    const col = (column === null || column === undefined) ||
      (typeof column === 'number' && Number.isNaN(column)) ? 0 : column;

    const coords = [
      [
        rowNum,
        col,
        isUndefined(endRow) ? undefined : endRow,
        isUndefined(endColumn) ? undefined : endColumn
      ]
    ];

    return instance.selectCells(coords, scrollToCell, changeListener) as boolean;
  };

  /**
   * Select multiple cells or ranges of cells, adjacent or non-adjacent.
   *
   * You can pass one of the below:
   * - An array of arrays (which matches the output of Handsontable's [`getSelected()`](#getselected) method).
   * - An array of [`CellRange`](@/api/cellRange.md) objects (which matches the output of Handsontable's [`getSelectedRange()`](#getselectedrange) method).
   *
   * To select multiple cells, pass the visual row and column indexes of each cell, for example: `hot.selectCells([[1, 1], [5, 5]])`.
   *
   * To select multiple ranges, pass the visual indexes of the first and last cell in each range, for example: `hot.selectCells([[1, 1, 2, 2], [6, 2, 0, 2]])`.
   *
   * If your columns have properties, you can pass those properties' values instead of column indexes, for example: `hot.selectCells([[1, 'first_name'], [5, 'last_name']])`.
   *
   * By default, `selectCell()` also:
   *  - Scrolls the viewport to the newly-selected cells.
   *  - Switches the keyboard focus to Handsontable (by calling Handsontable's [`listen()`](#listen) method).
   *
   * @example
   * ```js
   * // select non-adjacent cells
   * hot.selectCells([[1, 1], [5, 5], [10, 10]]);
   *
   * // select non-adjacent ranges of cells
   * hot.selectCells([[1, 1, 2, 2], [10, 10, 20, 20]]);
   *
   * // select cells and ranges of cells
   * hot.selectCells([[1, 1, 2, 2], [3, 3], [6, 2, 0, 2]]);
   *
   * // select cells, using column properties
   * hot.selectCells([[1, 'id', 2, 'first_name'], [3, 'full_name'], [6, 'last_name', 0, 'first_name']]);
   *
   * // select multiple ranges, using an array of `CellRange` objects
   * const selected = hot.getSelectedRange();
   *
   * selected[0].from.row = 0;
   * selected[0].from.col = 0;
   * selected[0].to.row = 5;
   * selected[0].to.col = 5;
   *
   * selected[1].from.row = 10;
   * selected[1].from.col = 10;
   * selected[1].to.row = 20;
   * selected[1].to.col = 20;
   *
   * hot.selectCells(selected);
   * ```
   *
   * @memberof Core#
   * @since 0.38.0
   * @function selectCells
   * @param {Array[]|CellRange[]} coords Visual coordinates,
   * passed either as an array of arrays (`[[rowStart, columnStart, rowEnd, columnEnd], ...]`)
   * or as an array of [`CellRange`](@/api/cellRange.md) objects.
   * @param {boolean} [scrollToCell=true] If `true`, scrolls the viewport to the newly-selected cells. If `false`, keeps the previous viewport.
   * @param {boolean} [changeListener=true] If `true`, switches the keyboard focus to Handsontable. If `false`, keeps the
   * previous keyboard focus. If an element outside Handsontable (such as a custom input) currently owns the browser
   * focus, it remains focused after the call.
   * @returns {boolean} `true`: the selection was successful, `false`: the selection failed, or the grid has no view yet (as inside a hook that fires during initialization).
   */
  this.selectCells = function(
    coords: Array<Array<number | undefined>> = [[]], scrollToCell = true, changeListener = true
  ) {
    if (!instance.view) {
      return false;
    }

    if (scrollToCell === false) {
      viewportScroller.suspend();
    }
    if (changeListener === false) {
      focusGridManager.suspend();
    }

    let wasSelected;

    try {
      wasSelected = selection.selectCells(coords);
    } finally {
      // Always release the suspended state even if `selection.selectCells` throws on malformed
      // coordinates. Otherwise the flags would leak across subsequent calls.
      // `resume()` sets the flag to false, so it runs only for the call that suspended.
      // A default call must not clear a suspend that an outer `changeListener: false` call still holds.
      viewportScroller.resume();

      if (changeListener === false) {
        focusGridManager.resume();
      }
    }

    // The selection closed the editor, and a listener of that save destroyed the grid.
    if (!instance) {
      return wasSelected;
    }

    if (wasSelected && changeListener) {
      instance.listen();
    }

    return wasSelected;
  };

  // `selectRows`, `selectColumns`, and `selectAll` do not call `listen()` on the default path.
  // `selectCells` does. Calling `listen()` here would change `isListening()` for existing callers.
  const selectWithChangeListener = <T>(changeListener: boolean, select: () => T): T => {
    if (changeListener !== false) {
      return select();
    }

    focusGridManager.suspend();

    try {
      return select();
    } finally {
      focusGridManager.resume();
    }
  };

  /**
   * Select column specified by `startColumn` visual index, column property or a range of columns finishing at `endColumn`.
   *
   * @example
   * ```js
   * // Select column using visual index.
   * hot.selectColumns(1);
   * // Select column using column property.
   * hot.selectColumns('id');
   * // Select range of columns using visual indexes.
   * hot.selectColumns(1, 4);
   * // Select range of columns using visual indexes and mark the first header as highlighted.
   * hot.selectColumns(1, 2, -1);
   * // Select range of columns using visual indexes and mark the second cell as highlighted.
   * hot.selectColumns(2, 1, 1);
   * // Select range of columns using visual indexes and move the focus position somewhere in the middle of the range.
   * hot.selectColumns(2, 5, { row: 2, col: 3 });
   * // Select range of columns using column properties.
   * hot.selectColumns('id', 'last_name');
   * // Select a column without switching the keyboard focus to Handsontable.
   * hot.selectColumns(1, 1, 0, false);
   * ```
   *
   * @memberof Core#
   * @since 0.38.0
   * @function selectColumns
   * @param {number | string} startColumn The visual column index or column property from which the selection starts.
   * @param {number | string} [endColumn=startColumn] The visual column index or column property to which the selection finishes. If `endColumn`
   * is not defined the column defined by `startColumn` will be selected.
   * @param {number | { row: number, col: number } | CellCoords} [focusPosition=0] The argument allows changing the cell/header focus
   * position. The value can take visual row index from -N to N, where negative values point to the headers and positive
   * values point to the cell range. An object with `row` and `col` properties also can be passed to change the focus
   * position horizontally.
   * @param {boolean} [changeListener=true] If `true`, the grid moves the browser focus to the selection's highlighted
   * cell, as before. Unlike `selectCells()`, the grid does not start listening. If `false`, the browser focus stays
   * on an outside input, textarea, select, or contenteditable. A focused button, the document body, or an iframe
   * still loses focus to the highlighted cell.
   * @returns {boolean} `true` if selection was successful, `false` otherwise, including when the grid has no view yet (as inside a hook that fires during initialization).
   */
  this.selectColumns = function(
    startColumn: number,
    endColumn = startColumn,
    focusPosition?: number | {row?: number, col?: number},
    changeListener = true
  ) {
    if (!instance.view) {
      return false;
    }

    return selectWithChangeListener(
      changeListener,
      () => selection.selectColumns(startColumn, endColumn, focusPosition)
    );
  };

  /**
   * Select row specified by `startRow` visual index or a range of rows finishing at `endRow`.
   *
   * @example
   * ```js
   * // Select row using visual index.
   * hot.selectRows(1);
   * // select a range of rows, using visual indexes.
   * hot.selectRows(1, 4);
   * // select a range of rows, using visual indexes, and mark the header as highlighted.
   * hot.selectRows(1, 2, -1);
   * // Select range of rows using visual indexes and mark the second cell as highlighted.
   * hot.selectRows(2, 1, 1);
   * // Select range of rows using visual indexes and move the focus position somewhere in the middle of the range.
   * hot.selectRows(2, 5, { row: 2, col: 3 });
   * // Select a row without switching the keyboard focus to Handsontable.
   * hot.selectRows(1, 1, 0, false);
   * ```
   *
   * @memberof Core#
   * @since 0.38.0
   * @function selectRows
   * @param {number} startRow The visual row index from which the selection starts.
   * @param {number} [endRow=startRow] The visual row index to which the selection finishes. If `endRow`
   * is not defined the row defined by `startRow` will be selected.
   * @param {number | { row: number, col: number } | CellCoords} [focusPosition=0] The argument allows changing the cell/header focus
   * position. The value can take visual row index from -N to N, where negative values point to the headers and positive
   * values point to the cell range. An object with `row` and `col` properties also can be passed to change the focus
   * position vertically.
   * @param {boolean} [changeListener=true] If `true`, the grid moves the browser focus to the selection's highlighted
   * cell, as before. Unlike `selectCells()`, the grid does not start listening. If `false`, the browser focus stays
   * on an outside input, textarea, select, or contenteditable. A focused button, the document body, or an iframe
   * still loses focus to the highlighted cell.
   * @returns {boolean} `true` if selection was successful, `false` otherwise, including when the grid has no view yet (as inside a hook that fires during initialization).
   */
  this.selectRows = function(
    startRow: number,
    endRow = startRow,
    focusPosition?: number | {row?: number, col?: number},
    changeListener = true
  ) {
    if (!instance.view) {
      return false;
    }

    return selectWithChangeListener(
      changeListener,
      () => selection.selectRows(startRow, endRow, focusPosition)
    );
  };

  /**
   * Deselects the current cell selection on the table.
   *
   * @memberof Core#
   * @function deselectCell
   */
  this.deselectCell = function() {
    selection.deselect();
  };

  /**
   * Select all cells in the table excluding headers and corner elements.
   *
   * The previous selection is overwritten.
   *
   * ```js
   * // Select all cells in the table along with row headers, including all headers and the corner cell.
   * // Doesn't select column headers and corner elements.
   * hot.selectAll();
   *
   * // Select all cells in the table, including row headers but excluding the corner cell and column headers.
   * hot.selectAll(true, false);
   *
   * // Select all cells in the table, including all headers and the corner cell, but move the focus.
   * // highlight to position 2, 1
   * hot.selectAll(-2, -1, {
   *    focusPosition: { row: 2, col: 1 }
   * });
   *
   * // Select all cells in the table, without headers and corner elements.
   * hot.selectAll(false);
   * // Select all cells without switching the keyboard focus to Handsontable.
   * hot.selectAll(true, true, { focusPosition: false }, false);
   * ```
   *
   * @since 0.38.2
   * @memberof Core#
   * @function selectAll
   * @param {boolean} [includeRowHeaders=false] If `true`, includes the row headers in the selection.
   * @param {boolean} [includeColumnHeaders=false] If `true`, includes the column headers in the selection.
   *
   * @param {object} [options] Additional object with options. Since 14.0.0.
   * @param {{row: number, col: number} | CellCoords | boolean} [options.focusPosition] The argument allows changing the cell/header
   * focus position. The value takes an object with a `row` and `col` properties from -N to N, where
   * negative values point to the headers and positive values point to the cell range. If `false`, the focus
   * position won't be changed. When the {@link Options#navigableHeaders} option is disabled (the default), a
   * `focusPosition` that points to a header is relocated to the nearest cell in the data set. Example:
   * ```js
   * hot.selectAll(0, 0, {
   * focusPosition: { row: 0, col: 1 },
   * disableHeadersHighlight: true
   * })
   * ```
   *
   * @param {boolean} [options.disableHeadersHighlight] If `true`, disables highlighting the headers even when
   * the logical coordinates points on them. This only suppresses the highlight shown on headers of a fully-selected
   * row or column. It doesn't affect the focus indicator on the individual cell or header that holds the focus,
   * which stays visible even when {@link Options#navigableHeaders} moves the focus onto a header.
   * @param {boolean} [changeListener=true] If `true`, the grid moves the browser focus to the selection's highlighted
   * cell, as before. Unlike `selectCells()`, the grid does not start listening. If `false`, the browser focus stays
   * on an outside input, textarea, select, or contenteditable. A focused button, the document body, or an iframe
   * still loses focus to the highlighted cell.
   */
  this.selectAll = function(
    includeRowHeaders = true,
    includeColumnHeaders = includeRowHeaders,
    options?: SelectAllOptions,
    changeListener = true
  ) {
    if (!instance.view) {
      return;
    }

    viewportScroller.skipNextScrollCycle();
    selectWithChangeListener(changeListener, () => {
      selection.selectAll(includeRowHeaders, includeColumnHeaders, options);
    });
  };

  const getIndexToScroll = (indexMapper: IndexMapper, visualIndex: number) => {
    // Looking for a visual index on the right and then (when not found) on the left.
    return indexMapper.getNearestNotHiddenIndex(visualIndex, 1, true);
  };

  /**
   * Resolves renderable row and column indexes for scrolling, accounting for hidden indexes.
   *
   * @param {number|undefined} row Visual row index.
   * @param {number|undefined} col Visual column index.
   * @returns {{renderableRow: number|undefined, renderableColumn: number|undefined}|false} Resolved
   *   renderable indexes, or `false` when scrolling target is not reachable.
   */
  const resolveRenderableScrollTarget = (row: number | undefined, col: number | undefined) => {
    const isValidRowGrid = row !== undefined && Number.isInteger(row) && row >= 0;
    const isValidColumnGrid = col !== undefined && Number.isInteger(col) && col >= 0;

    const visualRowToScroll = isValidRowGrid ? getIndexToScroll(instance.rowIndexMapper, row!) : undefined;
    const visualColumnToScroll = isValidColumnGrid ? getIndexToScroll(instance.columnIndexMapper, col!) : undefined;

    if (visualRowToScroll === null || visualColumnToScroll === null) {
      return false;
    }

    const renderableRow = isValidRowGrid ?
      (instance.rowIndexMapper.getRenderableFromVisualIndex(visualRowToScroll!) ?? undefined) : row;
    const renderableColumn = isValidColumnGrid ?
      (instance.columnIndexMapper.getRenderableFromVisualIndex(visualColumnToScroll!) ?? undefined) : col;

    return { renderableRow, renderableColumn };
  };

  /**
   * Scroll viewport to coordinates specified by the `row` and/or `col` object properties.
   *
   * The object-based signature was introduced in v14.0.0. The positional arguments form is retained
   * for backward compatibility.
   *
   * ```js
   * // scroll the viewport to the visual row index (leave the horizontal scroll untouched)
   * hot.scrollViewportTo({ row: 50 });
   *
   * // scroll the viewport to the passed coordinates so that the cell at 50, 50 will be snapped to
   * // the bottom-end table's edge.
   * hot.scrollViewportTo({
   *   row: 50,
   *   col: 50,
   *   verticalSnap: 'bottom',
   *   horizontalSnap: 'end',
   * }, () => {
   *   // callback function executed after the viewport is scrolled
   * });
   *
   * // scroll the viewport using the backward-compatible positional arguments form
   * hot.scrollViewportTo(50, 50, true, true);
   * ```
   *
   * @memberof Core#
   * @function scrollViewportTo
   * @param {object} options A dictionary containing the following parameters:
   * @param {number} [options.row] Specifies the number of visual rows along the Y axis to scroll the viewport.
   * @param {number} [options.col] Specifies the number of visual columns along the X axis to scroll the viewport.
   * @param {'top' | 'bottom'} [options.verticalSnap] Determines to which edge of the table the viewport will be scrolled based on the passed coordinates.
   * This option is a string which must take one of the following values:
   * - `top`: The viewport will be scrolled to a row in such a way that it will be positioned on the top of the viewport;
   * - `bottom`: The viewport will be scrolled to a row in such a way that it will be positioned on the bottom of the viewport;
   * - If the property is not defined the vertical auto-snapping is enabled. Depending on where the viewport is scrolled from, a row will
   * be positioned at the top or bottom of the viewport.
   * @param {'start' | 'end'} [options.horizontalSnap] Determines to which edge of the table the viewport will be scrolled based on the passed coordinates.
   * This option is a string which must take one of the following values:
   * - `start`: The viewport will be scrolled to a column in such a way that it will be positioned on the start (left edge or right, if the layout direction is set to `rtl`) of the viewport;
   * - `end`: The viewport will be scrolled to a column in such a way that it will be positioned on the end (right edge or left, if the layout direction is set to `rtl`) of the viewport;
   * - If the property is not defined the horizontal auto-snapping is enabled. Depending on where the viewport is scrolled from, a column will
   * be positioned at the start or end of the viewport.
   * @param {boolean} [options.considerHiddenIndexes=true] If `true`, we handle visual indexes, otherwise we handle only indexes which
   * may be rendered when they are in the viewport (we don't consider hidden indexes as they aren't rendered).
   * @param {Function} [callback] The callback function to call after the viewport is scrolled.
   * The callback runs once per call, unless the grid has no view yet. When nothing is scrolled, including when the `row` or `col` index
   * cannot be resolved (it is out of range, or every row or column on that axis is hidden or trimmed),
   * it runs in a microtask right after the call instead of after a scroll.
   * @returns {boolean} `true` if viewport was scrolled, `false` otherwise, including when the grid has no view yet (as inside a hook that fires during initialization).
   */
  this.scrollViewportTo = function(
    options: {row?: number, col?: number, horizontalSnap?: string, verticalSnap?: string,
      considerHiddenIndexes?: boolean},
    callback: Function
  ) {
    if (!instance.view) {
      return false;
    }

    // Support for backward compatibility arguments: (row, col, snapToBottom, snapToRight, considerHiddenIndexes)
    if (typeof options === 'number') {
      /* eslint-disable prefer-rest-params, @typescript-eslint/no-unsafe-assignment */
      options = {
        row: arguments[0],
        col: arguments[1],
        verticalSnap: arguments[2] ? 'bottom' : 'top',
        horizontalSnap: arguments[3] ? 'end' : 'start',
        considerHiddenIndexes: arguments[4] ?? true,
      };
      /* eslint-enable prefer-rest-params, @typescript-eslint/no-unsafe-assignment */
    }

    const {
      row,
      col,
      considerHiddenIndexes,
    } = options ?? {};

    let renderableRow = row;
    let renderableColumn = col;

    if (isFunction(callback)) {
      this.addHookOnce('afterScroll', callback);
    }

    if (considerHiddenIndexes === undefined || considerHiddenIndexes) {
      const resolved = resolveRenderableScrollTarget(row, col);

      if (resolved === false) {
        if (isFunction(callback)) {
          this.removeHook('afterScroll', callback);
          this._registerMicrotask(() => callback());
        }

        return false;
      }

      renderableRow = resolved.renderableRow;
      renderableColumn = resolved.renderableColumn;
    }

    const isRowInteger = Number.isInteger(renderableRow);
    const isColumnInteger = Number.isInteger(renderableColumn);
    let isScrolled = false;

    if (isRowInteger && renderableRow! >= 0 && isColumnInteger && renderableColumn! >= 0) {
      isScrolled = instance.view.scrollViewport(
        instance._createCellCoords(renderableRow!, renderableColumn!) as { row: number; col: number },
        options.horizontalSnap,
        options.verticalSnap,
      );

    } else if (isRowInteger && renderableRow! >= 0 && (isColumnInteger && renderableColumn! < 0 || !isColumnInteger)) {
      isScrolled = instance.view.scrollViewportVertically(renderableRow!, options.verticalSnap as string);

    } else if (isColumnInteger && renderableColumn! >= 0 && (isRowInteger && renderableRow! < 0 || !isRowInteger)) {
      isScrolled = instance.view.scrollViewportHorizontally(renderableColumn!, options.horizontalSnap as string);
    }

    if (isFunction(callback)) {
      if (isScrolled) {
        // fast render triggers `afterScroll` hook
        this.view.render();
      } else {
        this.removeHook('afterScroll', callback);
        this._registerMicrotask(() => callback());
      }
    }

    return isScrolled;
  };

  /**
   * Scrolls the viewport to coordinates specified by the currently focused cell.
   *
   * @since 14.0.0
   * @memberof Core#
   * @fires Hooks#afterScroll
   * @function scrollToFocusedCell
   * @param {Function} [callback] The callback function to call after the viewport is scrolled.
   * @returns {boolean} `true` if the viewport was scrolled, `false` otherwise.
   */
  this.scrollToFocusedCell = function(callback?: () => void) {
    if (!instance.selection.isSelected()) {
      return false;
    }

    if (isFunction(callback)) {
      instance.addHookOnce('afterScroll', callback);
    }

    const { highlight } = instance.getSelectedRangeActive() as CellRange;
    const isScrolled = instance.scrollViewportTo(
      highlight.toObject() as { row?: number; col?: number }
    ) as boolean;

    if (isScrolled) {
      // fast render triggers `afterScroll` hook
      (instance.view as TableView).render();

    } else if (isFunction(callback)) {
      instance.removeHook('afterScroll', callback);
      instance._registerMicrotask(() => callback());
    }

    return isScrolled;
  };

  /**
   * Removes the table from the DOM and destroys the instance of the Handsontable.
   *
   * @memberof Core#
   * @function destroy
   * @fires Hooks#afterDestroy
   */
  this.destroy = function() {
    isBeingDestroyed = true;
    // Never resumed: nothing may render a grid that is being torn down. A plugin whose `destroy()`
    // re-renders to reflect its own removal at runtime (Autofill hides the fill handle) would
    // otherwise render the view destroyed below (DEV-775).
    instance.suspendRender();
    instance._clearTimeouts();
    instance._clearMicrotasks();
    // A transaction held by a pending validator must not settle on a destroyed instance.
    operationScope.destroy();
    // Never resumed: the teardown below unregisters every trimming map, and each untrim would grow a
    // whole-column selection through `refresh()`, whose hooks reach an already destroyed
    // `EditorManager` and `DataSource` (DEV-152 review).
    selection?.suspendGridTrackingFits();

    // Drop the hidden-init visibility observer before the teardown below nulls the instance. Otherwise a
    // delivery queued while the table was becoming visible runs its callback on a destroyed instance.
    visibilityObserver?.disconnect();
    visibilityObserver = null;
    slotsResizeObserver?.disconnect();
    slotsResizeObserver = null;
    sideSlotsResizeObserver?.disconnect();
    sideSlotsResizeObserver = null;
    stopWatchingFontLoads?.();
    stopWatchingFontLoads = null;
    fontRefreshVisibilityObserver?.disconnect();
    fontRefreshVisibilityObserver = null;

    dragController.destroy();

    if (instance.view) { // in case HT is destroyed before initialization has finished
      instance.view.destroy();
    }
    if (dataSource) {
      dataSource.destroy();
    }

    dataSource = null!;
    valueOverlay = null;
    valueOverlaySuspendDepth = 0;

    if (isRootInstance(this)) {
      uninstallAccessibilityAnnouncer(instance.rootPortalElement);
      this.getFocusScopeManager().destroy();
      layoutManager?.destroy();

      instance.themeManager?.destroy();
    }

    this.getShortcutManager().destroy();
    moduleRegisterer.clear();
    metaManager.clearCache();
    foreignHotInstances.delete(this.guid);

    eventManager.destroy();

    if (editorManager) {
      editorManager.destroy();
    }

    if (instance.rootContainer) {
      empty(instance.rootContainer);
    }

    if (instance.rootPortalElement) {
      instance.rootPortalElement.remove();
    }

    // The plugin's `destroy` method is called as a consequence and it should handle
    // unregistration of plugin's maps. Some unregistered maps reset the cache.
    instance.batchExecution(() => {
      instance.rowIndexMapper.destroy();
      instance.columnIndexMapper.destroy();
      uninstallValidationMessages(instance);

      pluginsRegistry
        .getItems()
        .forEach(([, plugin]) => {
          // A plugin destroyed on its own, ahead of the grid, has no `hot` left. Its `destroy()`
          // override may read `hot` or its own nulled fields again before reaching the base class,
          // and a throw here would skip every later plugin and the `afterDestroy` hook (DEV-775).
          if ((plugin as BasePlugin).hot) {
            (plugin as BasePlugin).destroy();
          }
        });
      pluginsRegistry.clear();
      instance.runHooks('afterDestroy');
    }, true);

    Hooks.getSingleton().destroy(instance);

    objectEach(instance, (property: unknown, key: string, obj: Record<string, unknown>) => {
      // replace instance methods with post mortem
      if (isFunction(property)) {
        obj[key] = postMortem(key);

      } else if (key !== 'guid') {
        // replace instance properties with null (restores memory)
        // it should not be necessary but this prevents a memory leak side effects that show itself in Jasmine tests
        obj[key] = null;
      }
    });

    instance.isDestroyed = true;

    // replace private properties with null (restores memory)
    // it should not be necessary but this prevents a memory leak side effects that show itself in Jasmine tests
    if (datamap) {
      datamap.destroy();
    }

    datamap = null!;
    grid = null!;
    // A selection method can still be running (it closed an editor whose save destroyed the grid).
    selection?.destroy();
    selection = null!;
    editorManager = null!;
    instance = null as unknown as HotInstance;
  };

  /**
   * Replacement for all methods after the Handsontable was destroyed.
   *
   * @private
   * @param {string} method The method name.
   * @returns {Function}
   */
  function postMortem(method: string) {
    return () => {
      throwWithCause(`The "${method}" method cannot be called because this Handsontable instance has been destroyed`);
    };
  }

  /**
   * Returns the active editor class instance.
   *
   * The active editor is the editor instance associated with the currently selected cell.
   * An editor becomes active when a cell is selected and the editor is prepared (but not
   * necessarily open). If no cell is selected, the method returns `undefined`.
   *
   * @memberof Core#
   * @function getActiveEditor
   * @returns {BaseEditor | undefined} The active editor instance, or `undefined` if no cell is selected.
   */
  this.getActiveEditor = function() {
    // During the first `afterLoadData` hook (fired from `loadData` inside `init`),
    // `editorManager` has not been assigned yet. Guard so callers (e.g.
    // `setSourceDataAtCell`) invoked from that hook do not crash.
    return editorManager?.getActiveEditor();
  };

  /**
   * Reads a viewport index through the view. Answers `null` while the view does not exist yet, which is
   * the case inside a hook that fires during initialization (`afterHideColumns` with `hiddenColumns`
   * enabled), the same value the view gives before its first render. It takes the getter's name, not a
   * callback, so a call on the render path allocates nothing.
   *
   * @private
   * @param {string} getterName The name of the `TableView` getter to call.
   * @returns {number | null} The index, or `null` when there is no view.
   */
  const readViewportIndex = (getterName: ViewportGetterName): number => {
    const view = instance.view as TableView | undefined;

    // The public signature stays `number` so that strict-null consumers keep compiling, but these getters
    // already answer `null` before the first render (see their `@returns`).
    return (view ? view[getterName]() : null) as number;
  };

  /**
   * Returns the first rendered row in the DOM (usually, it is not visible in the table's viewport).
   *
   * When the {@link MergeCells} plugin is enabled with its default `virtualized: false` setting, a merged
   * cell that crosses the viewport edge extends the rendered row range, so this method can return a row
   * index further from the viewport than usual. For the actual visible viewport, use
   * {@link Core#getFirstFullyVisibleRow} or {@link Core#getFirstPartiallyVisibleRow}.
   *
   * @since 14.6.0
   * @memberof Core#
   * @function getFirstRenderedVisibleRow
   * @returns {number | null} The index, or `null` when the grid has no view yet or has not been rendered.
   */
  this.getFirstRenderedVisibleRow = function(): number {
    return readViewportIndex('getFirstRenderedVisibleRow');
  };

  /**
   * Returns the last rendered row in the DOM (usually, it is not visible in the table's viewport).
   *
   * When the {@link MergeCells} plugin is enabled with its default `virtualized: false` setting, a merged
   * cell that crosses the viewport edge extends the rendered row range, so this method can return a row
   * index further from the viewport than usual. For the actual visible viewport, use
   * {@link Core#getLastFullyVisibleRow} or {@link Core#getLastPartiallyVisibleRow}.
   *
   * @since 14.6.0
   * @memberof Core#
   * @function getLastRenderedVisibleRow
   * @returns {number | null} The index, or `null` when the grid has no view yet or has not been rendered.
   */
  this.getLastRenderedVisibleRow = function(): number {
    return readViewportIndex('getLastRenderedVisibleRow');
  };

  /**
   * Returns the first rendered column in the DOM (usually, it is not visible in the table's viewport).
   *
   * When the {@link MergeCells} plugin is enabled with its default `virtualized: false` setting, a merged
   * cell that crosses the viewport edge extends the rendered column range, so this method can return a
   * column index further from the viewport than usual. For the actual visible viewport, use
   * {@link Core#getFirstFullyVisibleColumn} or {@link Core#getFirstPartiallyVisibleColumn}.
   *
   * @since 14.6.0
   * @memberof Core#
   * @function getFirstRenderedVisibleColumn
   * @returns {number | null} The index, or `null` when the grid has no view yet or has not been rendered.
   */
  this.getFirstRenderedVisibleColumn = function(): number {
    return readViewportIndex('getFirstRenderedVisibleColumn');
  };

  /**
   * Returns the last rendered column in the DOM (usually, it is not visible in the table's viewport).
   *
   * When the {@link MergeCells} plugin is enabled with its default `virtualized: false` setting, a merged
   * cell that crosses the viewport edge extends the rendered column range, so this method can return a
   * column index further from the viewport than usual. For the actual visible viewport, use
   * {@link Core#getLastFullyVisibleColumn} or {@link Core#getLastPartiallyVisibleColumn}.
   *
   * @since 14.6.0
   * @memberof Core#
   * @function getLastRenderedVisibleColumn
   * @returns {number | null} The index, or `null` when the grid has no view yet or has not been rendered.
   */
  this.getLastRenderedVisibleColumn = function(): number {
    return readViewportIndex('getLastRenderedVisibleColumn');
  };

  /**
   * Returns the first fully visible row in the table viewport. When the table has overlays the method returns
   * the first row of the main table that is not overlapped by overlay.
   *
   * @since 14.6.0
   * @memberof Core#
   * @function getFirstFullyVisibleRow
   * @returns {number | null} The index, or `null` when the grid has no view yet or has not been rendered.
   */
  this.getFirstFullyVisibleRow = function(): number {
    return readViewportIndex('getFirstFullyVisibleRow');
  };

  /**
   * Returns the last fully visible row in the table viewport. When the table has overlays the method returns
   * the first row of the main table that is not overlapped by overlay.
   *
   * @since 14.6.0
   * @memberof Core#
   * @function getLastFullyVisibleRow
   * @returns {number | null} The index, or `null` when the grid has no view yet or has not been rendered.
   */
  this.getLastFullyVisibleRow = function(): number {
    return readViewportIndex('getLastFullyVisibleRow');
  };

  /**
   * Returns the first fully visible column in the table viewport. When the table has overlays the method returns
   * the first row of the main table that is not overlapped by overlay.
   *
   * @since 14.6.0
   * @memberof Core#
   * @function getFirstFullyVisibleColumn
   * @returns {number | null} The index, or `null` when the grid has no view yet or has not been rendered.
   */
  this.getFirstFullyVisibleColumn = function(): number {
    return readViewportIndex('getFirstFullyVisibleColumn');
  };

  /**
   * Returns the last fully visible column in the table viewport. When the table has overlays the method returns
   * the first row of the main table that is not overlapped by overlay.
   *
   * @since 14.6.0
   * @memberof Core#
   * @function getLastFullyVisibleColumn
   * @returns {number | null} The index, or `null` when the grid has no view yet or has not been rendered.
   */
  this.getLastFullyVisibleColumn = function(): number {
    return readViewportIndex('getLastFullyVisibleColumn');
  };

  /**
   * Returns the first partially visible row in the table viewport. When the table has overlays the method returns
   * the first row of the main table that is not overlapped by overlay.
   *
   * @since 14.6.0
   * @memberof Core#
   * @function getFirstPartiallyVisibleRow
   * @returns {number | null} The index, or `null` when the grid has no view yet or has not been rendered.
   */
  this.getFirstPartiallyVisibleRow = function(): number {
    return readViewportIndex('getFirstPartiallyVisibleRow');
  };

  /**
   * Returns the last partially visible row in the table viewport. When the table has overlays the method returns
   * the first row of the main table that is not overlapped by overlay.
   *
   * @since 14.6.0
   * @memberof Core#
   * @function getLastPartiallyVisibleRow
   * @returns {number | null} The index, or `null` when the grid has no view yet or has not been rendered.
   */
  this.getLastPartiallyVisibleRow = function(): number {
    return readViewportIndex('getLastPartiallyVisibleRow');
  };

  /**
   * Returns the first partially visible column in the table viewport. When the table has overlays the method returns
   * the first row of the main table that is not overlapped by overlay.
   *
   * @since 14.6.0
   * @memberof Core#
   * @function getFirstPartiallyVisibleColumn
   * @returns {number | null} The index, or `null` when the grid has no view yet or has not been rendered.
   */
  this.getFirstPartiallyVisibleColumn = function(): number {
    return readViewportIndex('getFirstPartiallyVisibleColumn');
  };

  /**
   * Returns the last partially visible column in the table viewport. When the table has overlays the method returns
   * the first row of the main table that is not overlapped by overlay.
   *
   * @since 14.6.0
   * @memberof Core#
   * @function getLastPartiallyVisibleColumn
   * @returns {number | null} The index, or `null` when the grid has no view yet or has not been rendered.
   */
  this.getLastPartiallyVisibleColumn = function(): number {
    return readViewportIndex('getLastPartiallyVisibleColumn');
  };

  /**
   * Returns plugin instance by provided its name.
   *
   * @memberof Core#
   * @function getPlugin
   * @param {string} pluginName The plugin name.
   * @returns {BasePlugin|undefined} The plugin instance or undefined if there is no plugin.
   */
  this.getPlugin = function<T extends BasePlugin = BasePlugin>(pluginName: string): T | undefined {
    return pluginsRegistry.getItem(toUpperCaseFirst(pluginName)) as T | undefined;
  };

  /**
   * Returns name of the passed plugin.
   *
   * @private
   * @memberof Core#
   * @param {BasePlugin} plugin The plugin instance.
   * @returns {string}
   */
  this.getPluginName = function(plugin: Record<string, unknown>) {
    return pluginsRegistry.getId(plugin) as string;
  };

  /**
   * Returns the Handsontable instance.
   *
   * @memberof Core#
   * @function getInstance
   * @returns {Handsontable} The Handsontable instance.
   */
  this.getInstance = function(): HotInstance {
    return instance as HotInstance;
  };

  /**
   * Adds listener to the specified hook name (only for this Handsontable instance).
   *
   * @memberof Core#
   * @function addHook
   * @see Hooks#add
   * @param {string} key Hook name (see {@link Hooks}).
   * @param {Function|Array} callback Function or array of functions.
   * @param {number} [orderIndex] Order index of the callback.
   *                              If > 0, the callback will be added after the others, for example, with an index of 1, the callback will be added before the ones with an index of 2, 3, etc., but after the ones with an index of 0 and lower.
   *                              If < 0, the callback will be added before the others, for example, with an index of -1, the callback will be added after the ones with an index of -2, -3, etc., but before the ones with an index of 0 and higher.
   *                              If 0 or no order index is provided, the callback will be added between the "negative" and "positive" indexes.
   * @example
   * ```js
   * hot.addHook('beforeInit', myCallback);
   * ```
   */
  this.addHook = function(key: string, callback: HookCallback | HookCallback[], orderIndex: number) {
    Hooks.getSingleton().add(key, callback, instance, orderIndex);
  };

  /**
   * Check if for a specified hook name there are added listeners (only for this Handsontable instance). All available
   * hooks you will find {@link Hooks}.
   *
   * @memberof Core#
   * @function hasHook
   * @see Hooks#has
   * @param {string} key Hook name.
   * @returns {boolean}
   *
   * @example
   * ```js
   * const hasBeforeInitListeners = hot.hasHook('beforeInit');
   * ```
   */
  this.hasHook = function(key: string) {
    return Hooks.getSingleton().has(key, instance) || Hooks.getSingleton().has(key);
  };

  /**
   * Adds listener to specified hook name (only for this Handsontable instance). After the listener is triggered,
   * it will be automatically removed.
   *
   * @memberof Core#
   * @function addHookOnce
   * @see Hooks#once
   * @param {string} key Hook name (see {@link Hooks}).
   * @param {Function|Array} callback Function or array of functions.
   * @param {number} [orderIndex] Order index of the callback.
   *                              If > 0, the callback will be added after the others, for example, with an index of 1, the callback will be added before the ones with an index of 2, 3, etc., but after the ones with an index of 0 and lower.
   *                              If < 0, the callback will be added before the others, for example, with an index of -1, the callback will be added after the ones with an index of -2, -3, etc., but before the ones with an index of 0 and higher.
   *                              If 0 or no order index is provided, the callback will be added between the "negative" and "positive" indexes.
   * @example
   * ```js
   * hot.addHookOnce('beforeInit', myCallback);
   * ```
   */
  this.addHookOnce = function(key: string, callback: HookCallback | HookCallback[], orderIndex: number) {
    Hooks.getSingleton().once(key, callback, instance, orderIndex);
  };

  /**
   * Removes the hook listener previously registered with {@link Core#addHook}.
   *
   * @memberof Core#
   * @function removeHook
   * @see Hooks#remove
   * @param {string} key Hook name.
   * @param {Function} callback Reference to the function which has been registered using {@link Core#addHook}.
   *
   * @example
   * ```js
   * hot.removeHook('beforeInit', myCallback);
   * ```
   */
  this.removeHook = function(key: string, callback: HookCallback) {
    Hooks.getSingleton().remove(key, callback, instance);
  };

  /**
   * Run the callbacks for the hook provided in the `key` argument using the parameters given in the other arguments.
   *
   * @memberof Core#
   * @function runHooks
   * @see Hooks#run
   * @param {string} key Hook name.
   * @param {*} [p1] Argument passed to the callback.
   * @param {*} [p2] Argument passed to the callback.
   * @param {*} [p3] Argument passed to the callback.
   * @param {*} [p4] Argument passed to the callback.
   * @param {*} [p5] Argument passed to the callback.
   * @param {*} [p6] Argument passed to the callback.
   * @returns {*}
   *
   * @example
   * ```js
   * // Run built-in hook
   * hot.runHooks('beforeInit');
   * // Run custom hook
   * hot.runHooks('customAction', 10, 'foo');
   * ```
   */
  this.runHooks = function<R = unknown>(
    key: string, p1: unknown, p2: unknown, p3: unknown, p4: unknown, p5: unknown, p6: unknown
  ): R {
    return Hooks.getSingleton().run(instance, key, p1, p2, p3, p4, p5, p6) as R;
  };

  /**
   * Get language phrase for specified dictionary key.
   *
   * @memberof Core#
   * @function getTranslatedPhrase
   * @since 0.35.0
   * @param {string} dictionaryKey Constant which is dictionary key.
   * @param {*} extraArguments Arguments which will be handled by formatters.
   * @returns {string}
   */
  this.getTranslatedPhrase = function(dictionaryKey: string, extraArguments: unknown) {
    return getTranslatedPhrase(tableMeta.language, dictionaryKey, extraArguments) as string;
  };

  /**
   * Converts instance into outerHTML of HTMLTableElement.
   *
   * @memberof Core#
   * @function toHTML
   * @since 7.1.0
   * @returns {string}
   */
  this.toHTML = () => instanceToHTML(this);

  /**
   * Converts instance into HTMLTableElement.
   *
   * @memberof Core#
   * @function toTableElement
   * @since 7.1.0
   * @returns {HTMLTableElement}
   */
  this.toTableElement = (): HTMLTableElement | null => {
    const rootDocument = instance.rootDocument as Document;

    return instanceToTableElement(instance as HotInstance, rootDocument);
  };

  this.timeouts = [];

  /**
   * Use the theme specified by the provided name.
   *
   * When the grid runs a theme object (the `theme` option set to a theme config or a `ThemeBuilder`
   * instance) and you pass a different valid theme name, the grid stops using the theme object: its
   * injected styles and icon mapping are removed, and later changes to the theme object no longer
   * affect the grid. A value that is not a valid theme name (`ht-theme-<theme-name>`) is rejected
   * with a warning, and the grid keeps its current theme, theme object included.
   *
   * @memberof Core#
   * @function useTheme
   * @since 15.0.0
   * @param {string|boolean|undefined} themeName The name of the theme to use.
   */
  this.useTheme = (themeName: string | null) => {
    const isFirstRun = !!firstRun;

    // Switching away from a theme object tears its manager down, the same way
    // `updateSettings({ theme: '<class name>' })` does. Left alive, the manager keeps its `<style>`
    // node and its subscription to the shared theme object, so a later `theme.params()` re-injects
    // the old styles and fires `afterSetTheme` with the old class name. `destroy()` also clears
    // `instance.themeManager`, so the icon helpers rebuild the manager's external icons as plain
    // glyphs on the `afterSetTheme` below. The internal callers pass the manager's own class name,
    // which keeps it. A name `stylesHandler.useTheme()` rejects keeps it too: the grid stays on its
    // current theme, so its theme object must stay as well.
    if (
      instance.themeManager &&
      isValidThemeName(themeName) &&
      instance.themeManager.getClassName() !== themeName
    ) {
      instance.themeManager.destroy();
    }

    this.stylesHandler.useTheme(themeName ?? undefined);

    const validThemeName = this.stylesHandler.getThemeName();

    if (!isFirstRun && validThemeName) {
      if (getThemeClassName(this.rootContainer)) {
        removeClass(this.rootContainer, /ht-theme-.*/g);
        addClass(this.rootContainer, validThemeName);
      }

      instance.render();
      instance.scrollViewportTo(0, 0);
    }

    this.runHooks('afterSetTheme', validThemeName, isFirstRun);
  };

  /**
   * Gets the name of the currently used theme.
   *
   * @memberof Core#
   * @function getCurrentThemeName
   * @since 15.0.0
   * @returns {string|undefined} The name of the currently used theme.
   */
  this.getCurrentThemeName = (): string | null => {
    return (instance.stylesHandler as StylesHandler).getThemeName() ?? null;
  };

  /**
   * Gets the table's root container element height.
   *
   * @memberof Core#
   * @function getTableHeight
   * @since 16.0.0
   * @returns {number}
   */
  this.getTableHeight = (): number => {
    return (instance.rootElement as HTMLElement).offsetHeight;
  };

  /**
   * Gets the table's root container element width.
   *
   * @memberof Core#
   * @function getTableWidth
   * @since 16.0.0
   * @returns {number}
   */
  this.getTableWidth = (): number => {
    return (instance.rootElement as HTMLElement).offsetWidth;
  };

  /**
   * Sets timeout. Purpose of this method is to clear all known timeouts when `destroy` method is called.
   *
   * @param {number|Function} handle Handler returned from setTimeout or function to execute (it will be automatically wraped
   *                                 by setTimeout function).
   * @param {number} [delay=0] If first argument is passed as a function this argument set delay of the execution of that function.
   * @returns {number} The timeout handle (usable with `clearTimeout`).
   * @private
   */
  this._registerTimeout = function(this: HotInstance & CoreInternals, handle: Function | number, delay = 0) {
    if (typeof handle !== 'function') {
      this.timeouts.push(handle);

      return handle;
    }

    // Captured now: `destroy()` nulls the instance's fields after `_clearTimeouts()`, so a timer registered
    // in between would otherwise read a nulled `this.timeouts` when it fires.
    const timeouts = this.timeouts;
    const timeoutId = setTimeout(() => {
      const index = timeouts.indexOf(timeoutId);

      // Drop the handle once it fired, or every call keeps one until `destroy()`.
      if (index !== -1) {
        timeouts.splice(index, 1);
      }

      handle();
    }, delay);

    this.timeouts.push(timeoutId);

    return timeoutId;
  };

  /**
   * Clears all known timeouts.
   *
   * @private
   */
  this._clearTimeouts = function(this: HotInstance & CoreInternals) {
    arrayEach(this.timeouts, (handler: ReturnType<typeof setTimeout>) => {
      clearTimeout(handler);
    });
  };

  // A Set, not an array: microtasks run in the order they were queued, so dropping the oldest entry
  // from an array would shift every entry after it, making a bulk validation over n cells O(n²).
  this.microtasks = new Set();

  /**
   * Registers a microtask callback.
   *
   * @param {Function} callback Function to be delayed in execution.
   * @private
   */
  this._registerMicrotask = function(this: HotInstance & CoreInternals, callback: Function) {
    const entry = { cancelled: false };

    this.microtasks.add(entry);
    this.rootWindow.queueMicrotask(() => {
      // A cancelled entry was dropped by `_clearMicrotasks()`, which `destroy()` calls before it clears the instance.
      if (entry.cancelled) {
        return;
      }

      // Drop the entry once it ran, or every validated edit and every data load keeps one until `destroy()`.
      this.microtasks.delete(entry);

      callback();
    });
  };

  /**
   * Clears all known microtasks (prevents pending callbacks from running).
   *
   * @private
   */
  this._clearMicrotasks = function(this: HotInstance & CoreInternals) {
    this.microtasks.forEach((entry) => {
      entry.cancelled = true;
    });
    this.microtasks.clear();
  };

  /**
   * Gets the instance of the EditorManager.
   *
   * @private
   * @returns {EditorManager}
   */
  this._getEditorManager = function() {
    return editorManager;
  };

  /**
   * Gets the instance of the DataSource.
   *
   * @private
   * @returns {DataSource}
   */
  this._getDataSource = function() {
    return dataSource;
  };

  /**
   * Moves the slots of rows a plugin just inserted through `rowIndexMapper.insertIndexes()` to the physical
   * index the rows really took in the data, in the maps that keep the `rowHeights` and `minRowHeights`
   * arrays on their rows. For a hand-built insert whose index-mapper index differs from the data's (the
   * NestedRows plugin's). Private use intended.
   *
   * @private
   * @param {number} physicalRow The physical index of the first inserted row.
   * @param {number} amount The number of inserted rows.
   */
  this._alignInsertedRowSizes = function(physicalRow: number, amount: number) {
    rowSizeSettings.alignInsertedRows(physicalRow, amount);
  };

  /**
   * Returns a copy of the maps that keep the `rowHeights` and `minRowHeights` arrays on their rows, for a
   * plugin that moves rows by rewriting the data rather than through the index mapper (NestedRows), or
   * `null` when neither option is an array. Private use intended.
   *
   * @private
   * @returns {Map<string, Array>|null} For each option, the array entry index each physical row was declared at.
   */
  this._readRowSizeOrigins = function() {
    return rowSizeSettings.readOrigins();
  };

  /**
   * Writes back the maps `_readRowSizeOrigins()` returned, after the caller rearranged them to the rows'
   * new physical indexes. Private use intended.
   *
   * @private
   * @param {Map<string, Array>} origins For each option, the array entry index of each physical row.
   */
  this._writeRowSizeOrigins = function(origins: Map<RowSizeOption, unknown[]>) {
    rowSizeSettings.writeOrigins(origins);
  };

  /**
   * Gets the instance of the MetaManager.
   *
   * @private
   * @returns {MetaManager}
   */
  this._getMetaManager = function() {
    return metaManager;
  };

  const dragController = createDragController(instance);

  instance.addHook('beforeLoadData', () => {
    dragController.cancel('dataReplace');
  });

  /**
   * Gets the drag controller, which owns the press, move and release cycle of every pointer drag in the grid.
   *
   * @private
   * @returns {DragController}
   */
  this._getDragController = function() {
    return dragController;
  };

  const shortcutManager = createShortcutManager({
    handleEvent(_event, scope) {
      if (scope === 'global') {
        return true;
      }

      return instance.isListening() as boolean;
    },
    beforeKeyDown: (event) => {
      return instance.runHooks('beforeKeyDown', event) as void | boolean;
    },
    afterKeyDown: (event) => {
      if (this.isDestroyed) { // Handsontable could be destroyed after performing action (executing a callback).
        return;
      }

      instance.runHooks('afterDocumentKeyDown', event);
    },

    ownerWindow: this.rootWindow,
  });

  const rowIdentity = new RowIdentity(instance, physicalRow => dataSource.modifyRowData(physicalRow));
  const columnSizeSettings = new ColumnSizeSettings(instance);
  const rowSizeSettings = new RowSizeSettings(instance);

  this.addHook('beforeOnCellMouseDown', (event: MouseEvent) => {
    // Releasing keys as some browser/system shortcuts break events sequence (thus the `keyup` event isn't triggered).
    if (event.ctrlKey === false && event.metaKey === false) {
      shortcutManager.releasePressedKeys();
    }
  });

  /**
   * Returns instance of a manager responsible for handling shortcuts stored in some contexts. It run actions after
   * pressing key combination in active Handsontable instance.
   *
   * @memberof Core#
   * @since 12.0.0
   * @function getShortcutManager
   * @returns {ShortcutManager} Instance of {@link ShortcutManager}
   */
  this.getShortcutManager = function() {
    return shortcutManager;
  };

  focusGridManager = new FocusGridManager(instance);

  const focusScopeManager = isRootInstance(this) ? createFocusScopeManager(instance) : null;

  let sideSlotsSyncScheduled = false;
  let lastSideSlotsWidth = 0;
  let lastSideSlotsLayout = '';

  /**
   * Describes where the side panels leave the grid: the combined side slot width and the `start`
   * slot's own width. Two panels that trade widths keep the combined width but move the grid.
   *
   * @returns {string}
   */
  const measureSideSlotsLayout = () => {
    const startSlot = instance.rootSlotStartElement;
    const startWidth = startSlot.childElementCount ? startSlot.offsetWidth : 0;

    return `${getSideSlotsWidth(instance)}:${startWidth}`;
  };

  const scheduleSideSlotsSync = () => {
    if (sideSlotsSyncScheduled) {
      return;
    }

    sideSlotsSyncScheduled = true;
    instance._registerTimeout(() => {
      sideSlotsSyncScheduled = false;

      if (!instance || instance.isDestroyed || !instance.view) {
        return;
      }

      if (getSideSlotsWidth(instance) !== lastSideSlotsWidth) {
        syncSideSlotsWidth();
      }

      lastSideSlotsLayout = measureSideSlotsLayout();
      instance.render();
    });
  };

  const syncSideSlotsWidth = () => {
    lastSideSlotsWidth = getSideSlotsWidth(instance);
    reapplyRootWidth(instance, tableMeta.width);
  };

  const mountSideSlot = (name: typeof LAYOUT_SLOTS.START | typeof LAYOUT_SLOTS.END) => {
    const slot = name === LAYOUT_SLOTS.START ? instance.rootSlotStartElement : instance.rootSlotEndElement;
    const { rootWrapperElement } = instance;

    if (slot.childElementCount > 0 && !slot.parentElement) {
      const anchor = name === LAYOUT_SLOTS.START ? rootWrapperElement.firstChild : instance.rootOverlaysElement;

      rootWrapperElement.insertBefore(slot, anchor);
      refreshSlotFilledState(name, slot);
    } else if (slot.childElementCount === 0 && slot.parentElement) {
      slot.remove();
    }
  };

  const observeSideSlotElements = () => {
    if (!sideSlotsResizeObserver && instance.rootWindow.ResizeObserver) {
      sideSlotsResizeObserver = new instance.rootWindow.ResizeObserver(() => {
        if (instance && !instance.isDestroyed && measureSideSlotsLayout() !== lastSideSlotsLayout) {
          scheduleSideSlotsSync();
        }
      });
    }

    sideSlotsResizeObserver?.disconnect();
    [instance.rootSlotStartElement, instance.rootSlotEndElement].forEach((slot) => {
      Array.from(slot.children).forEach(child => sideSlotsResizeObserver?.observe(child));
    });
  };

  const layoutManager = isRootInstance(this)
    ? new LayoutManager({
      top: instance.rootSlotTopElement,
      bottom: instance.rootSlotBottomElement,
      start: instance.rootSlotStartElement,
      end: instance.rootSlotEndElement,
    }, {
      onSlotContentChange: (name) => {
        if (!isBeingDestroyed && (name === LAYOUT_SLOTS.START || name === LAYOUT_SLOTS.END)) {
          mountSideSlot(name);
          observeSideSlotElements();

          if (instance.view) {
            syncSideSlotsWidth();
          }

          scheduleSideSlotsSync();
        }
      },
    })
    : null;

  /**
   * Return the Focus Manager responsible for managing the browser's focus in the table.
   *
   * @memberof Core#
   * @since 14.0.0
   * @function getFocusManager
   * @returns {FocusManager}
   */
  this.getFocusManager = function() {
    return focusGridManager;
  };

  /**
   * Returns the Focus Scope Manager. The module allows to register focus scopes for different parts of the grid
   * e.g. for dialogs, pagination, and other plugins that have own UI elements and need separate context.
   *
   * @memberof Core#
   * @since 16.2.0
   * @function getFocusScopeManager
   * @returns {FocusScopeManager} Instance of {@link FocusScopeManager}
   *
   * @example
   * ```js
   * hot.getFocusScopeManager().registerScope('myPluginName', containerElement, {
   *   shortcutsContextName: 'plugin:myPluginName',
   *   onActivate: (focusSource) => {
   *     // Focus the internal focusable element within the plugin UI element
   *     // depends on the activation focus source.
   *   },
   * });
   * ```
   */
  this.getFocusScopeManager = function() {
    if (!isRootInstance(instance)) {
      throwWithCause('The FocusScopeManager is only available for the main Handsontable instance.');
    }

    return focusScopeManager as FocusScopeManager;
  };

  /**
   * Returns the Layout Manager. The module manages the order of plugin UI elements within the
   * user-orderable wrapper slots (`top`, `bottom`, `start`, `end`). Use it to add or remove custom UI and
   * order it via weights or the `layout` setting. Only available for the main instance.
   *
   * @memberof Core#
   * @since 18.0.0
   * @function getLayoutManager
   * @returns {LayoutManager} Instance of {@link LayoutManager}
   *
   * @example
   * ```js
   * hot.getLayoutManager().register('myToolbar', toolbarElement, { side: 'top', weight: 100 });
   * // Dock a side panel at the grid's inline-start edge (the right edge under RTL).
   * hot.getLayoutManager().register('myPanel', panelElement, { side: 'start' });
   * ```
   */
  this.getLayoutManager = function() {
    if (!isRootInstance(instance)) {
      throwWithCause('The LayoutManager is only available for the main Handsontable instance.');
    }

    return layoutManager as LayoutManager;
  };

  const theme = mergedUserSettings.theme as ThemeBuilder | undefined;
  const themeName = mergedUserSettings.themeName;
  const rootContainerThemeClassName = getThemeClassName(instance.rootContainer);

  if (
    isRootInstance(instance) &&
    !rootContainerThemeClassName &&
    (isObject(theme) || (!theme && !themeName))
  ) {
    initializeThemeManager(theme as ThemeBuilder | undefined, readThemeOverrides(mergedUserSettings));
  }

  // Registered ahead of the plugins, so a `beforeInit` listener a plugin adds in its constructor, and every
  // listener added later, still runs after the plugins are initialized and enabled.
  instance.addHook('beforeInit', () => {
    initializePlugins(instance, pluginsRegistry.getItems().map(([, plugin]) => plugin as BasePlugin));
  });

  getPluginsNames().forEach((pluginName) => {
    const PluginClass = getPlugin(pluginName);

    if (PluginClass) {
      pluginsRegistry.addItem(pluginName, new PluginClass(this));
    }
  });

  registerAllShortcutContexts(instance);

  if (isRootInstance(this)) {
    registerAllFocusScopes(instance);
  }

  shortcutManager.setActiveContextName('grid');

  Hooks.getSingleton().run(instance, 'construct');
}
