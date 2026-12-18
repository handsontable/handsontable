/**
 * Core type definitions that don't belong to any single subsystem.
 * Canonical home for HotInstance, RangeType, and internal Core helper types.
 */

import type { HookCallback } from './hooks/bucket';
import type { PluginTypeMap } from '../plugins/types';
import type { BasePlugin } from '../plugins/base';
import type { IndexMapper } from '../translations';
import type CellCoords from '../3rdparty/walkontable/src/cell/coords';
import type CellRange from '../3rdparty/walkontable/src/cell/range';
import type { Events, GridSettings, ValidatorCallback } from './settings';
import type { RenderChangeTracker } from './incrementalRender/renderChangeTracker';
import type { InvalidCellMetaEntry } from '../dataMap/metaManager/metaLayers/cellMeta';
import type { CellChange, CellProperties, ColumnDataGetterSetterFunction, SettingsUpdate } from '../settings';
import type { default as SelectionManager } from '../selection/selection';
import type { default as ViewInstance } from '../tableView';
import type { ShortcutManager } from '../shortcuts/manager';
import type { DragController } from '../dragController/dragController';
import type { FocusGridManager as FocusManagerInstance } from '../focusManager/grid';
import type { FocusScopeManager as FocusScopeManagerInstance } from '../focusManager/scopeManager';
import type { LayoutManager } from './layout';
import type { MinimumSizes } from './minimumSizes';
import type { TrackedRecordHandle } from './waitingRecords';
import type { default as EditorManagerInstance } from '../editorManager';
import type { default as DataSourceInstance } from '../dataMap/dataSource';
import type { CellValueOverlay, CommittedReadPurpose, KeptInPlacePurpose } from '../dataMap/valueOverlay';
import type { default as MetaManagerInstance } from '../dataMap/metaManager';
import type { OperationScope } from './operationScope';
import type { BaseEditor as BaseEditorInstance } from '../editors/baseEditor/baseEditor';
import type { StylesHandler } from '../utils/stylesHandler';
import type { ThemeManager } from '../themes/engine/manager';
import type { BaseRenderer } from '../renderers/baseRenderer';

/**
 * Represents a selection range with start/end row/col coordinates.
 */
/**
 * One key of the meta the `cell` option wrote on a cell, addressed by physical indexes.
 */
export interface CellOptionMetaEntry {
  physicalRow: number;
  physicalColumn: number;
  key: string;
  value: unknown;
}

/**
 * The cell meta a caller took away with a set of rows and brings back with them, addressed by physical
 * indexes: the keys set through `setCellMeta()` (or an undo of one), and the cells whose meta holds
 * `valid: false`, which the validation flow writes without `setCellMeta()`.
 */
export interface KeptCellMetas {
  userDefined: CellOptionMetaEntry[];
  invalid: InvalidCellMetaEntry[];
}

export interface RangeType {
  startRow: number;
  startCol: number;
  endRow: number;
  endCol: number;
}

/**
 * Represents the Grid helper used in Core.
 */
export interface GridHelperInstance {
  alter(action: string, index?: number | number[][], amount?: number, source?: string, keepEmptyRows?: boolean): void;
  populateFromArray(
    start: CellCoords, input: unknown[][], end?: CellCoords, source?: string,
    method?: string, direction?: string, deltas?: unknown[]
  ): object | false | undefined;
  runAlter(
    action: string, index?: number | number[][], amount?: number, source?: string,
    keepEmptyRows?: boolean
  ): void;
  adjustRowsAndCols(): void;
  removeSurplusRowsAndCols(previous: MinimumSizes): void;
  [key: string]: unknown;
}

/**
 * Represents the ViewportScroller used in Core.
 */
export interface ViewportScrollerInstance {
  scrollTo(cellCoords: CellCoords, ...args: unknown[]): void;
  suspend(): void;
  resume(): void;
  skipNextScrollCycle(): void;
  [key: string]: unknown;
}

/**
 * Options for `selectAll`.
 *
 * `focusPosition` is one cell, or `false` to leave the focus where it is. A plain object
 * needs both `row` and `col`. A `CellCoords` instance is accepted too. `selectAll` ignores
 * an object that has only one of them.
 */
export interface SelectAllOptions {
  focusPosition?: { row: number; col: number } | CellCoords | boolean;
  disableHeadersHighlight?: boolean;
}

/**
 * Handsontable Core instance interface.
 * Provides type-safe access to the Core API without requiring circular imports.
 *
 * The `addHook`/`addHookOnce`/`removeHook` methods form a three-rung overload ladder:
 * 1. Strict -- a known hook name with a callback typed as `Events[K]`. Unannotated inline arrow
 *    functions get full parameter inference from this rung.
 * 2. Lenient -- a known hook name with any explicitly-annotated callback. `HookCallback` is the
 *    sound function "top type" (see `core/hooks/bucket.ts`), so a callback whose annotations don't
 *    exactly match the declared hook signature is still accepted, matching the runtime behavior and
 *    keeping previously-compiling listener code compiling.
 * 3. Fallback -- any string, for dynamically-named and plugin-local hooks.
 */
export interface HotInstance {
  // Lifecycle & hooks
  addHook<K extends keyof Events>(key: K, callback: Events[K] | Array<Events[K]>, orderIndex?: number): void;
  addHook<K extends keyof Events>(key: K, callback: HookCallback | HookCallback[], orderIndex?: number): void;
  addHook(key: string, callback: HookCallback | HookCallback[], orderIndex?: number): void;
  addHookOnce<K extends keyof Events>(key: K, callback: Events[K] | Array<Events[K]>, orderIndex?: number): void;
  addHookOnce<K extends keyof Events>(key: K, callback: HookCallback | HookCallback[], orderIndex?: number): void;
  addHookOnce(key: string, callback: HookCallback | HookCallback[], orderIndex?: number): void;
  removeHook<K extends keyof Events>(key: K, callback: Events[K]): void;
  removeHook<K extends keyof Events>(key: K, callback: HookCallback): void;
  removeHook(key: string, callback: HookCallback): void;
  runHooks<R = unknown>(name: string, ...args: unknown[]): R;
  hasHook(name: string): boolean;

  // Settings
  getSettings(): GridSettings;
  updateSettings(settings: SettingsUpdate, init?: boolean): void;

  // Selection
  selection: SelectionManager;
  getSelectedRange(): CellRange[] | undefined;
  getSelectedRangeActive(): CellRange | undefined;
  getSelectedRangeLast(): CellRange | undefined;
  getSelected(): number[][] | undefined;
  getSelectedActive(): number[] | undefined;
  getSelectedLast(): number[] | undefined;
  getActiveSelectionLayerIndex(): number;
  selectCell(
    row: number, column: number, endRow?: number, endCol?: number, scrollToCell?: boolean, changeListener?: boolean
  ): boolean;
  selectCells(
    selectionRanges?: (number | undefined)[][] | unknown[], scrollToCell?: boolean, changeListener?: boolean
  ): boolean;
  selectColumns(start: number, end?: number, focusPosition?: unknown, changeListener?: boolean): boolean;
  selectRows(start: number, end?: number, focusPosition?: unknown, changeListener?: boolean): boolean;
  selectAll(
    includeRowHeaders?: boolean,
    includeColumnHeaders?: boolean,
    options?: SelectAllOptions,
    changeListener?: boolean
  ): void;
  deselectCell(): void;

  // Index mapping
  rowIndexMapper: IndexMapper;
  columnIndexMapper: IndexMapper;
  toPhysicalRow(row: number): number;
  toPhysicalColumn(column: number): number;
  toVisualRow(row: number): number;
  toVisualColumn(column: number): number;
  /**
   * Both answer `null` when the argument names no column that currently exists and is visible.
   * `colToProp` also answers `null` for a column declared as `{ data: null }`, which binds to no
   * source property. The `null` is part of the contract, not an edge case – validate the result
   * before using it as an index or a property name.
   *
   * The parameters stay narrower than what runs: `propToCol` resolves a `columns[].data` accessor
   * function at runtime and hands an unmatched property straight back, and `colToProp` hands back
   * any non-integer argument, but neither is accepted here.
   */
  propToCol(prop: string | number): number | null;
  colToProp(column: number): string | number | null;

  // Row identity
  getRowId(row: number): unknown;
  getVisualRowById(id: unknown): number | null;
  getPhysicalRowById(id: unknown): number | null;
  getRowIdAtPhysicalRow(physicalRow: number): unknown;
  getPhysicalRowOfChange(change: readonly unknown[]): number | null;
  getRowIds(rows?: number[]): unknown[];
  getVisualRowsByIds(ids: unknown[]): Array<number | null>;
  getPhysicalRowsByIds(ids: unknown[]): Array<number | null>;
  setDataAtRowIdProp(id: unknown, prop: string | number, value: unknown, source?: string): boolean;

  // Data access
  getSchema(): unknown[] | Record<string, unknown>;
  getData(row?: number, column?: number, row2?: number, column2?: number): unknown[][];
  getDataAtCell(row: number, column: number): unknown;
  getDataAtCol(column: number): unknown[];
  getDataAtRow(row: number): unknown[];
  getDataAtRowProp(row: number, prop: string): unknown;
  getSourceData(row?: number, column?: number, row2?: number, column2?: number): unknown[] | object[];
  getSourceDataArray(row?: number, column?: number, row2?: number, column2?: number): unknown[][];
  getSourceDataAtCell(row: number, column: number | string | ColumnDataGetterSetterFunction): unknown;
  getSourceDataAtCol(column: number): unknown[];
  getSourceDataAtRow(row: number): unknown;
  getDataType(rowFrom: number, columnFrom: number, rowTo: number, columnTo: number): string;
  getCopyableData(row: number, column: number): string;
  getCopyableSourceData(row: number, column: number): unknown;
  setDataAtCell(row: number | unknown[][], column?: number | string | null, value?: unknown, source?: string): void;
  setDataAtRowProp(row: number | unknown[][], prop?: string | number, value?: unknown, source?: string): void;
  setSourceDataAtCell(
    row: number | unknown[][], column?: number | string | ColumnDataGetterSetterFunction,
    value?: unknown, source?: string
  ): void;
  loadData(data: unknown[], source?: string): void;
  updateData(data: unknown[][] | object[], source?: string): void;
  emptySelectedCells(source?: string): void;
  populateFromArray(
    row: number, column: number, input: unknown[][], endRow?: number | null, endCol?: number | null,
    source?: string, method?: string
  ): object | false | undefined;

  // Cell meta
  getCellMeta<M extends object = CellProperties>(row: number, column: number, options?: object): M;
  getCellMetaTransient<M extends object = CellProperties>(row: number, column: number): M;
  getCellMetaAtRow(row: number): Record<string, unknown>[];
  setCellMeta(row: number, column: number, key: string, value: unknown): void;
  setCellMetaObject(row: number, column: number, prop: Record<string, unknown>): void;
  removeCellMeta(row: number, column: number, key: string): void;
  spliceCellsMeta(visualIndex: number, deleteAmount?: number, ...cellMetaRows: unknown[]): void;
  getCellsMeta(): Record<string, unknown>[];
  getColumnMeta(column: number): Record<string, unknown>;
  getCellRenderer(rowOrMeta: number | Record<string, unknown>, column?: number): BaseRenderer;
  getCellEditor(rowOrMeta: number | Record<string, unknown>, column?: number):
    (new (hotInstance: HotInstance) => unknown) & { EDITOR_TYPE?: string };
  getCellValidator(rowOrMeta: number | Record<string, unknown>, column?: number):
    ((value: unknown, callback: ValidatorCallback) => void) | RegExp | undefined;
  validateCell(
    value: unknown, cellProperties: Record<string, unknown>, callback: (valid: boolean) => void, source?: string
  ): void;

  // Dimensions
  countRows(): number;
  countCols(): number;
  countSourceRows(): number;
  countSourceCols(): number;
  countRenderedRows(): number;
  countRenderedCols(): number;
  countVisibleRows(): number;
  countVisibleCols(): number;
  countRowHeaders(): number;
  countColHeaders(): number;
  getColWidth(column: number, source?: string): number;
  getRowHeight(row: number, source?: string): number;
  _getColWidthFromSettings(col: number): number | undefined;
  _getRowHeightFromSettings(row: number): number | undefined;
  _isRowHeightExact(row: number): boolean;
  getColHeader(column?: number, headerLevel?: number): string | string[];
  getRowHeader(row?: number): string | string[];
  hasColHeaders(): boolean;
  hasRowHeaders(): boolean;

  // Alter
  alter(action: string, index?: number | number[][], amount?: number, source?: string, keepEmptyRows?: boolean): void;
  /**
   * @deprecated Since 19.0.0. This method will be removed in 20.0.0. Change the data yourself and
   * write it back with `populateFromArray()`, or use `alter()` with `insert_col`/`remove_col`.
   */
  spliceCol(column: number, index: number, amount: number, ...elements: unknown[]): void;
  /**
   * @deprecated Since 19.0.0. This method will be removed in 20.0.0. Change the data yourself and
   * write it back with `populateFromArray()`, or use `alter()` with `insert_row`/`remove_row`.
   */
  spliceRow(row: number, index: number, amount: number, ...elements: unknown[]): void;

  // Rendering
  render(): void;
  markCellChanged(row: number, column: number): void;
  markAllCellsChanged(): void;
  renderChangeTracker: RenderChangeTracker;
  forceFullRender: boolean;
  batchRender(wrappedOperations: () => unknown): unknown;
  batchExecution(wrappedOperations: () => unknown, forceFlushChanges?: boolean): unknown;
  batch(wrappedOperations: () => unknown): unknown;
  runOperation<T>(name: string, callback: () => T, source?: string): T;
  refreshDimensions(): void;
  isRenderSuspended(): boolean;
  suspendRender(): void;
  resumeRender(): void;
  validateCells(callback?: (valid: boolean) => void): void;
  validateRows(rows: number[], callback?: (valid: boolean) => void): void;
  validateColumns(columns: number[], callback?: (valid: boolean) => void): void;
  scrollViewportTo(
    options: {
      row?: number; col?: number; horizontalSnap?: string; verticalSnap?: string; considerHiddenIndexes?: boolean;
    } | number,
    ...args: unknown[]
  ): boolean;
  scrollToFocusedCell(callback?: () => void): boolean;

  // View
  view: ViewInstance;
  getCell(row: number, column: number, topmost?: boolean): HTMLTableCellElement | null;
  getCoords(element: HTMLElement): CellCoords | null;
  getFirstFullyVisibleRow(): number;
  getFirstFullyVisibleColumn(): number;
  getLastFullyVisibleRow(): number;
  getLastFullyVisibleColumn(): number;
  getFirstPartiallyVisibleRow(): number;
  getFirstPartiallyVisibleColumn(): number;
  getLastPartiallyVisibleRow(): number;
  getLastPartiallyVisibleColumn(): number;
  getFirstRenderedVisibleRow(): number;
  getFirstRenderedVisibleColumn(): number;
  getLastRenderedVisibleRow(): number;
  getLastRenderedVisibleColumn(): number;

  // Coordinates factory
  _createCellCoords(row: number | null, column: number | null): CellCoords;
  _createCellRange(
    highlight: { row: number | null; col: number | null } | CellCoords,
    from?: { row: number | null; col: number | null } | CellCoords,
    to?: { row: number | null; col: number | null } | CellCoords
  ): CellRange;

  // Plugins
  getPlugin<K extends keyof PluginTypeMap>(pluginName: K): PluginTypeMap[K];
  getPlugin(pluginName: string): BasePlugin;
  getPluginName(plugin: object): string;

  // Managers
  getShortcutManager(): ShortcutManager;
  getFocusManager(): FocusManagerInstance;
  getFocusScopeManager(): FocusScopeManagerInstance;
  getLayoutManager(): LayoutManager;
  _getEditorManager(): EditorManagerInstance;
  _getDataSource(): DataSourceInstance;
  _getMetaManager(): MetaManagerInstance;
  _getDragController(): DragController;
  _alignInsertedRowSizes(physicalRow: number, amount: number): void;
  _readRowSizeOrigins(): Map<'rowHeights' | 'minRowHeights', unknown[]> | null;
  _writeRowSizeOrigins(origins: Map<'rowHeights' | 'minRowHeights', unknown[]>): void;
  _getOperationScope(): OperationScope;
  _hasPendingValidation(): boolean;
  _isAnsweringStaleValidation(): boolean;
  _getValidationCallId(): number | null;
  _applySettingsAndData(
    settings: Partial<GridSettings>, data: unknown[], source: string, cellOptionMetas?: CellOptionMetaEntry[] | null,
    keptCellMetas?: KeptCellMetas | null
  ): void;
  _isDataWorkDeferred(): boolean;
  _setValueOverlay(overlay: CellValueOverlay | null): void;
  _getValueOverlay(): CellValueOverlay | null;
  _runWithoutValueOverlay<T>(fn: () => T): T;
  _runOnCommittedValues<T>(purpose: CommittedReadPurpose, fn: () => T): T;
  _getRowsKeptInPlace(purpose: KeptInPlacePurpose): ReadonlySet<number> | null;
  _countRowsPendingRemoval(): number;
  _isTrailingFillerRow(physicalRow: number): boolean;
  _removeSurplusFillers(): void;
  _isTrailingFillerColumn(physicalColumn: number): boolean;
  _batchExecutionWithoutHooks<T>(wrappedOperations: () => T, forceFlushChanges?: boolean): T;
  _isDataLoadPending(): boolean;
  _runInPluginLifecyclePass<T>(callback: () => T): T;
  _isHeldMetaPhaseRunning(): boolean;
  _isRunningInitReadySteps(): boolean;
  _replaceInitPassSettings(settings: Record<string, unknown>): Record<string, unknown> | null;
  _addSettingsFilter(filter: (settings: SettingsUpdate) => SettingsUpdate): void;
  _removeSettingsFilter(filter: (settings: SettingsUpdate) => SettingsUpdate): void;
  _requirePlugin(pluginKey: string, requirer: object): void;
  _releasePlugin(pluginKey: string, requirer: object): void;
  _isPluginRequired(pluginKey: string): boolean;
  _getWaitingChangeSets(): Array<{ changes: CellChange[], source: string | undefined }>;
  _trackRecord(visualRow: number, visualColumn?: number): TrackedRecordHandle | null;
  _runAfterValidatorAnswer(callback: () => void): void;
  _addHeldChangesListener(listener: (changes: CellChange[], source: string) => void, orderIndex?: number): void;
  _removeHeldChangesListener(listener: (changes: CellChange[], source: string) => void): void;
  _notifyHeldChanges(changes: CellChange[], source: string, discarded?: boolean): void;
  _isNotifyingDiscardedChanges(): boolean;
  _reportHeldChanges(changes: CellChange[], source: string): void;
  _isReportingHeldChanges(): boolean;
  _addDroppedChangesListener(
    listener: (changes: CellChange[], source: string | undefined, rejectedChanges: CellChange[]) => void
  ): void;
  _addRowRevealer(revealer: () => (visualRow: number) => boolean): void;
  _removeRowRevealer(revealer: () => (visualRow: number) => boolean): void;
  _prepareRowReveal(): (visualRow: number) => boolean;
  _removeDroppedChangesListener(
    listener: (changes: CellChange[], source: string | undefined, rejectedChanges: CellChange[]) => void
  ): void;

  // DOM references
  rootElement: HTMLElement;
  rootDocument: Document;
  rootWindow: Window & typeof globalThis;
  rootPortalElement: HTMLElement;
  rootSlotTopElement: HTMLElement;
  rootGridElement: HTMLElement;
  rootGridContentElement: HTMLElement;
  rootSlotBottomElement: HTMLElement;
  rootSlotStartElement: HTMLElement;
  rootSlotEndElement: HTMLElement;
  rootOverlaysElement: HTMLElement;
  rootWrapperElement: HTMLElement;
  rootContainer: HTMLElement;
  table: HTMLTableElement;
  container: HTMLElement;

  // State
  guid: string;
  isRtl(): boolean;
  isLtr(): boolean;
  isDestroyed: boolean;
  isListening(): boolean;
  listen(): void;
  unlisten(): void;
  isColumnModificationAllowed(): boolean;
  getDirectionFactor(): number;
  getInitialColumnCount(): number;
  getCurrentThemeName(): string | null;
  getTranslatedPhrase(dictionaryKey: string, extraArguments?: unknown): string;
  getActiveEditor(): BaseEditorInstance | undefined;
  destroyEditor(revertOriginal?: boolean, prepareEditorAfterDestroy?: boolean): void;
  dataType: string;
  getTableHeight(): number;
  getTableWidth(): number;
  getValue(): unknown;

  // Styles
  stylesHandler: StylesHandler;

  // Theme management
  themeManager: ThemeManager | null | undefined;
  useTheme(themeName: string | null): void;

  // Execution control
  suspendExecution(): void;
  resumeExecution(forceFlushChanges?: boolean): void;
  isExecutionSuspended(): boolean;

  // Index mapper initialization
  initIndexMappers(): void;

  // Empty row/col checks
  countEmptyRows(ending?: boolean): number;
  countEmptyCols(ending?: boolean): number;
  isEmptyRow(row: number): boolean;
  isEmptyCol(column: number): boolean;

  // Internal
  _registerTimeout(callback: Function | ReturnType<typeof setTimeout>, delay?: number): ReturnType<typeof setTimeout>;
  _registerImmediate(handle: Function): void;
  _registerMicrotask(callback: Function): void;
  _clearMicrotasks(): void;
  _clearTimeouts(): void;

  // Lifecycle
  init(): void;
  destroy(): void;
  constructor: Function;

  // Allow additional properties
  [key: string]: unknown;
}
