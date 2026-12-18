import { BasePlugin } from '../base';
import { registerConflict } from '../base/conflictRegistry';
import { error as logError, warn, warnOnce } from '../../helpers/console';
import { stringify } from '../../helpers/mixed';
import { isPlainObject } from '../../helpers/object';
import { formatCellValue, type RendererWithValueFormatter } from '../../renderers/renderCell';
import { announce } from '../../utils/a11yAnnouncer';
import { registerMenuEntries } from '../../utils/menu/menuEntries';
import { canReadSheetNameUnquoted, formatSheetName, rewriteSheetReferences } from '../../utils/formulaReferences';
import {
  PENDING_CHANGES_ANNOUNCE_BLOCKED_INVALID_MANY,
  PENDING_CHANGES_ANNOUNCE_BLOCKED_INVALID_ONE,
  PENDING_CHANGES_ANNOUNCE_DISCARDED,
  PENDING_CHANGES_ANNOUNCE_REVERTED_MANY,
  PENDING_CHANGES_ANNOUNCE_REVERTED_ONE,
  PENDING_CHANGES_ANNOUNCE_SAVED_MANY,
  PENDING_CHANGES_ANNOUNCE_SAVED_ONE,
  PENDING_CHANGES_CELL_AFFECTED,
  PENDING_CHANGES_CELL_CHANGED_FROM,
  PENDING_CHANGES_CELL_DECREASED_BY,
  PENDING_CHANGES_CELL_INCREASED_BY,
  PENDING_CHANGES_CELL_NEW_COLUMN,
  PENDING_CHANGES_CELL_NEW_ROW,
  PENDING_CHANGES_CELL_REMOVED,
  PENDING_CHANGES_CELL_UNSAVED,
} from '../../i18n/constants';
import {
  decorateImpactCell,
  decoratePendingCell,
  decorateStructureCell,
  decorateStructureHeader,
  undecoratePendingCell,
  DECORATED_CELL_SELECTOR,
  DECORATED_HEADER_SELECTOR,
  TEXT_LIKE_RENDERER_TYPES,
  type StructureKind,
} from './decoration';
import { detachValue, getOverlayCellState, recordCellChange } from '../../dataMap/dataJournal';
import { PendingStore, toIndexAfterRemoval, type PendingCellEntry } from './pendingStore';
import {
  DependsOnIndex,
  ImpactBaselines,
  WalkedSources,
  isSameImpactValue,
  toImpactDelta,
  type ImpactBudget,
} from './impact';
import { CarriedFlags } from './carriedFlags';
import { restoreItem } from './contextMenuItem/restoreItem';
import { revertItem } from './contextMenuItem/revertItem';
import {
  EMPTY_STRUCTURE,
  INSERTED,
  REMOVED,
  StructureState,
  hasFlag,
  type StructureAxis,
  type StructureSnapshot,
} from './structure';
import type { NotedRecord } from './structure';
import { LICENSE } from './feature.generated';
import { toOverlayProp } from '../../dataMap/dataSource';
import { countLowerIndexes, getFirstInsertedIndex } from '../../translations/indexShift';
import type { CellValueOverlay, CellProp } from '../../dataMap/valueOverlay';
import type { CellChange, CellProperties } from '../../settings';
import type {
  PendingAffectedCell,
  PendingCellAddress,
  PendingCellChange,
  PendingChangeSet,
  PendingChangesSummary,
} from './types';
import type { HotInstance } from '../../core/types';

export const PLUGIN_KEY = 'pendingChanges';
export const PLUGIN_PRIORITY = 345;

// NestedRows inserts, removes and moves rows by rewriting its tree: it fires the row hooks by hand, ignores a
// `beforeRemoveRow` veto when it detaches a child, and does not go through the index mapper hooks the pending
// values and the structure flags follow. A flag would then sit on another record, and a commit or a discard
// would remove that record.
registerConflict(PLUGIN_KEY, 'nestedRows');
// A data provider sends every change to the server when it is made and loads rows through `fetchRows`, which
// ends a session. A layer of edits it never sees cannot work until it saves a whole commit at once. The check is
// the setting, so a `dataProvider` object that is not complete yet keeps the plugin off too.
registerConflict(PLUGIN_KEY, 'dataProvider');

/**
 * The change source of the commit's writes and of the `afterChange` call it fires.
 */
const COMMIT_SOURCE = 'pendingChanges.commit';

/**
 * The source of the validator calls the plugin makes itself: a discarded cell's committed value, and a
 * bypassed cell's pending value.
 */
const REVALIDATE_SOURCE = 'pendingChanges.revalidate';

/**
 * `HotInstance` augmented with the internal `_getValueToValidate` method. The method exists on the Core runtime
 * object but is deliberately kept off the public `HotInstance` type (it is the value an edit of a cell
 * validates, the stored entry for the list cell types). This plugin is an internal consumer and reaches it
 * through this local type, the way ColumnSorting reaches `_getDataAtColumnForRows`.
 */
type HotInstanceInternal = HotInstance & {
  _getValueToValidate(row: number, column: number): unknown;
};

/**
 * The change source an application writes with to keep a write out of the session (a server push).
 */
const BYPASS_SOURCE = 'pendingChanges.bypass';

/**
 * The hook fired once per operation that changed what is pending.
 */
const CHANGES_UPDATE_HOOK = 'afterUpdateChanges';

/**
 * The change source MergeCells clears the cells a merge covers with: its registered plugin name
 * (`this.pluginName`), whose first letter the plugin registry upper-cases.
 */
const MERGE_CELLS_SOURCE = 'MergeCells';

/**
 * The change sources whose writes reach the data source during a session, with their `afterChange` fired at
 * once: ColumnSummary's results (derived from the committed values, so committed data themselves), MergeCells
 * clearing the cells a merge covers (layout, not an edit: held as pending, a merge in the settings opened a
 * session at init, and a discard put the cleared values back under the merge), and `'pendingChanges.bypass'`,
 * the source an application writes with to keep a write out of the session.
 */
const PASS_THROUGH_SOURCES: ReadonlySet<string> = new Set([
  'ColumnSummary.set',
  'ColumnSummary.reset',
  MERGE_CELLS_SOURCE,
  BYPASS_SOURCE,
]);

/**
 * The sources of UndoRedo's replays. A replay of a write that reached the data source is offered under them
 * and must reach it again; a write the session took comes back through `restoreCell()` instead.
 */
const REPLAY_SOURCES: ReadonlySet<string> = new Set(['UndoRedo.undo', 'UndoRedo.redo']);

/**
 * The change source of the rows and columns `discard()` removes, and of the values a discard or a reverted
 * cell gives up, as the listeners of the held changes hear them (`Core#_addHeldChangesListener()`).
 */
const DISCARD_SOURCE = 'pendingChanges.discard';

/**
 * The change source of the pending values an undo or a redo puts back, as the listeners of the held changes
 * hear them.
 */
const RESTORE_SOURCE = 'pendingChanges.restore';

/**
 * The sources whose inserts and removals change the structure at once instead of joining the session: the
 * plugin's own commit and discard, UndoRedo's replays (the snapshot restores the flags) and the bypass source.
 * Not `'auto'`: a paste past the last row inserts with it, and its rows hold the pasted pending values.
 */
const STRUCTURE_PASS_THROUGH_SOURCES: ReadonlySet<string> = new Set([
  COMMIT_SOURCE, DISCARD_SOURCE, 'UndoRedo.undo', 'UndoRedo.redo', BYPASS_SOURCE,
]);

/**
 * A cell whose shown value changed with no write: the cell, the value it shows now (`oldValue`, the committed
 * one after a discard) and the value it showed before (`newValue`, the pending one given up).
 */
type ShownValueChange = Pick<PendingCellChange, 'physicalRow' | 'prop' | 'oldValue' | 'newValue'>;

/**
 * The sources the SheetsBar plugin writes formula text with after a sheet rename: its API and its UI source
 * (`SOURCE_API`, `SOURCE_UI` in `sheetsBar.ts`) with `.rename`. Listed, not matched by a pattern: a source
 * of an application that only looks alike must stay a pending change.
 */
const SHEET_RENAME_SOURCES: ReadonlySet<string> = new Set(['SheetsBar.api.rename', 'SheetsBar.ui.rename']);

/**
 * Tells whether a change source is the SheetsBar plugin's write of formula text after a sheet rename
 * (`'SheetsBar.api.rename'`, `'SheetsBar.ui.rename'`). The text it writes is the committed text with the new
 * sheet name, which belongs in the data source: the engine no longer knows the old name.
 *
 * @param {string} [source] The change source.
 * @returns {boolean}
 */
function isSheetRenameSource(source: string | undefined): boolean {
  return source !== undefined && SHEET_RENAME_SOURCES.has(source);
}

/**
 * Tells whether a change names a cell with no property: a cell of a `{ data: null }` column, which the data
 * layer writes to the data source without offering it to the value layer.
 *
 * @param {Array} change The change, `[visualRow, prop, oldValue, newValue]`.
 * @returns {boolean}
 */
function hasNoProp(change: readonly unknown[]): boolean {
  return change[1] === null || change[1] === undefined;
}

/**
 * Tells whether a column property is a `columns[].data` accessor function.
 *
 * @param {*} prop The value `colToProp()` answered.
 * @returns {boolean}
 */
function isAccessorProp(prop: unknown): prop is Exclude<CellProp, string | number> {
  return typeof prop === 'function';
}

/**
 * Runs a step of a commit that may call listeners, and keeps the error one of them throws instead of letting it
 * skip the steps after it.
 *
 * @param {Array} errors The list the error is added to.
 * @param {Function} step The step to run.
 * @returns {boolean} `true` when the step finished without an error.
 */
function collectError(errors: unknown[], step: () => void): boolean {
  try {
    step();

    return true;
  } catch (error) {
    errors.push(error);

    return false;
  }
}

/**
 * The source the Formulas plugin writes formula text back with, after the engine rewrote references.
 */
const FORMULA_WRITE_BACK_SOURCE = 'Formulas.syncSourceData';

/**
 * The hooks that follow a physical change of the rows or columns.
 */
const STRUCTURE_AFTER_HOOKS = ['afterCreateRow', 'afterCreateCol', 'afterRemoveRow', 'afterRemoveCol'] as const;

/**
 * The `orderIndex` of the `beforeRemoveRow` / `beforeRemoveCol` listeners that turn a removal into a mark: after
 * every listener that can veto or widen the removal, and before the last order, where ColumnSummary prepares its
 * endpoints for a removal that goes ahead and must not run for one this plugin vetoes.
 */
const REMOVAL_VETO_ORDER = Number.MAX_SAFE_INTEGER - 1;

/**
 * The `orderIndex` of the decorating `afterRenderer` listener: after every listener that rewrites the cell.
 */
const AFTER_RENDERER_ORDER = 3;

/**
 * The most committed values of formula cells one grid keeps (`showImpact`), for the sheet shown and the sheets
 * the sheets bar hides together. Past it the dependents of a change are not collected: one edit of a cell
 * that many formulas read would otherwise read every one of them.
 */
const IMPACT_DEPENDENTS_LIMIT = 50_000;

/**
 * Tells whether two column layouts declare the same `dependsOn` options: the same properties, in order, and the
 * same entries.
 *
 * @param {object[]} left A layout.
 * @param {object[]} right Another one.
 * @returns {boolean}
 */
function isSameDependsOnLayout(
  left: Array<{ prop: CellProp; dependsOn: unknown }>,
  right: Array<{ prop: CellProp; dependsOn: unknown }>,
): boolean {
  const isSameEntries = (a: unknown, b: unknown) => a === b || (Array.isArray(a) && Array.isArray(b) &&
    a.length === b.length && a.every((entry, index) => Object.is(entry, b[index])));

  return left.length === right.length && left.every((column, index) => (
    column.prop === right[index].prop && isSameEntries(column.dependsOn, right[index].dependsOn)
  ));
}

/**
 * The sorting plugins `commit()` sorts again through. They never run together on one grid
 * (`multiColumnSorting/AGENTS.md`), so at most one of them is sorted.
 */
const SORTING_PLUGIN_KEYS = ['multiColumnSorting', 'columnSorting'] as const;

/**
 * A sort config entry: a VISUAL column and its order.
 */
interface SortConfigEntry {
  column: number;
  sortOrder: string;
}

/**
 * The part of a sorting plugin `commit()` reads and calls. Structural, so this file imports nothing from
 * another plugin.
 */
interface SortingView {
  isSorted(): boolean;
  getSortConfig(): SortConfigEntry | SortConfigEntry[] | undefined;
  sort(sortConfig?: SortConfigEntry | SortConfigEntry[]): void;
}

/**
 * A cell by record: physical row and column, or a header's negative index.
 */
interface RecordCoords {
  row: number;
  col: number;
  isHeaderRow: boolean;
  isHeaderColumn: boolean;
}

/**
 * One selection layer by record, as `commit()` keeps it across the re-filter and the re-sort.
 */
interface CapturedSelectionLayer {
  from: RecordCoords;
  to: RecordCoords;
  highlight: RecordCoords;
  spansAllRows: boolean;
  rowsDownwards: boolean;
}

/**
 * The part of the Filters plugin `commit()` reads and calls.
 */
interface FilteringView {
  enabled: boolean;
  _getAppliedConditionColumns(): number[];
  _reapplyAppliedConditions(): void;
}

/**
 * Tells whether a raw cell value is a formula, the way the formula engine reads one: text that starts with
 * `=`. An escaped formula (`'=text`) starts with the apostrophe, so it is not one.
 *
 * @param {*} value The raw value.
 * @returns {boolean}
 */
const isFormulaText = (value: unknown): value is string => typeof value === 'string' && value.startsWith('=');

/**
 * A cell as the formula engine is told about it: `[physicalRow, prop, valueBefore, valueNow]`, raw values. The
 * format of `afterSetSourceDataAtCell`, without an accessor function as the prop (no engine cell has one).
 */
type EngineCellChange = [number, string | number, unknown, unknown];

/**
 * The part of the Formulas plugin the session calls: the engine is told about cells whose shown value changed
 * without a data write. Structural, so this file imports nothing from it.
 */
interface FormulaEngineView {
  enabled: boolean;
  _writeCellsToEngine(changes: EngineCellChange[]): void;
  _getDependentColumns(cells: Array<[number, string | number]>): number[];
  _setHeldFormulaTexts(holder: HeldFormulaTexts | null): void;
  _isWritingPeerRewrites(): boolean;
  _runSyncingPeers<T>(callback: () => T): T;
  _toEngineCells(cells: Array<[number, string | number, unknown]>): EngineCell[];
  _writeEngineCells(cells: EngineCell[]): void;
  _getDependentCells(
    cells: Array<[number, string | number]>,
    limit: number,
    isKnown?: (address: EngineCell['address'], physicalRow: number | null, physicalColumn: number | null) => boolean,
  ): { cells: DependentCell[]; isComplete: boolean };
  _toEngineAddresses(cells: Array<[number, number]>): Array<EngineCell['address'] | null>;
  _fromEngineCells(
    cells: Array<{ address: EngineCell['address']; value: unknown; raw: boolean }>,
  ): Array<{ physicalRow: number; physicalColumn: number; value: unknown } | null>;
  addEngineDetachListener(listener: () => void): () => void;
  sheetId: number | null;
  engine: { validateFormula?(formula: string): boolean } | null;
}

/**
 * A formula cell that depends on a cell of the grid (`Formulas#_getDependentCells()`): its engine address, its
 * physical row and column on the sheet shown (`null` on another sheet), and its value now.
 */
interface DependentCell {
  address: EngineCell['address'];
  physicalRow: number | null;
  physicalColumn: number | null;
  value: unknown;
}

/**
 * A cell as the formula engine holds it, with the value to write there (`Formulas#_toEngineCells()`).
 */
interface EngineCell {
  address: { sheet: number, row: number, col: number };
  value: unknown;
}

/**
 * A sheet switch of the sheets bar while it runs: the departing and the arriving sheet, the departing sheet's
 * session once it is captured, and whether the switch's load ran.
 */
interface SheetSwitch {
  from: number | null;
  to: number;
  session: SheetSession | null;
  loaded: boolean;
  /**
   * The committed values of the departing sheet's formula cells that pending changes reached, by engine address.
   */
  impact: Array<{ address: EngineCell['address']; committed: unknown; owner: number }>;
}

/**
 * The part of the SheetsBar plugin this plugin reads. Structural, so this file imports nothing from it.
 */
interface SheetsView {
  enabled: boolean;
  getSheets(): Array<{ id: number, isActive: boolean }>;
}

/**
 * The session of a sheet the sheets bar does not show: what the plugin holds for it, by physical index, until
 * the sheet is shown again.
 */
interface SheetSession {
  /**
   * The sheet's data array when it was left, or `null` for a duplicate's copy. A return on another array (the
   * host replaced the data) ends the session.
   */
  data: unknown;
  /**
   * The physical row and column counts when the sheet was left.
   */
  rowCount: number;
  columnCount: number;
  entries: PendingCellEntry[];
  flags: Record<StructureAxis, Array<[number, number]>>;
  carried: Record<StructureAxis, Array<[number, number]>>;
  unvalidatedWrites: Array<{ physicalRow: number, prop: CellProp }>;
  isActive: boolean;
  hasStarted: boolean;
  /**
   * The committed values of the stored cells as the formula engine holds them, written there if the plugin is
   * turned off while the sheet is not shown.
   */
  committedEngineCells: EngineCell[];
}

/**
 * A formula cell whose text lives outside the formula engine: `[physicalRow, prop, formulaText]`.
 */
type HeldFormulaText = [number, string | number, string];

/**
 * What the session hands the Formulas plugin: the committed formula text of the cells that show a pending
 * value, which the engine does not hold, and where the text a row or column change rewrote goes.
 */
interface HeldFormulaTexts {
  list(): HeldFormulaText[];
  rewrite(cells: HeldFormulaText[]): void;
}

/**
 * The part of the UndoRedo plugin this plugin calls. Structural, so this file imports nothing from it.
 */
interface StepHistory {
  _addUnrecordedSource(source: string): void;
  _removeUnrecordedSource(source: string): void;
  _beginStepGroup(step?: unknown): void;
  _closeStepGroup(): void;
  _mergeStepGroup(): void;
  _dropStepGroup(): void;
}

/**
 * Tells whether two structures of a session list the same rows and columns.
 *
 * @param {object} a A structure.
 * @param {object} b Another one.
 * @returns {boolean}
 */
function isSameStructure(a: Readonly<StructureSnapshot>, b: Readonly<StructureSnapshot>): boolean {
  if (a === b) {
    return true;
  }

  const isSameList = (left: number[], right: number[]) => (
    left.length === right.length && left.every((value, index) => value === right[index])
  );

  return isSameList(a.insertedRows, b.insertedRows) && isSameList(a.removedRows, b.removedRows) &&
    isSameList(a.insertedColumns, b.insertedColumns) && isSameList(a.removedColumns, b.removedColumns);
}

/**
 * Tells whether an undo step holds a commit: its own `commitChanges` step, or the step of an operation the
 * commit ran inside (a `batch()`).
 *
 * @param {*} step The step UndoRedo hands to its hooks.
 * @returns {boolean}
 */
function isCommitStep(step: unknown): boolean {
  return isPlainObject(step) && Array.isArray(step.sources) && step.sources.includes(COMMIT_SOURCE);
}

/**
 * Formats an old value for the crossed-out text of a cell, or returns `null` when it formats the same as the
 * value the cell shows (`1.001` and `1.004` under a `0.00` format). The old value would then repeat the new one,
 * struck through, and a screen reader would read "1.00 changed from 1.00"; the cell keeps its highlight and its
 * description.
 *
 * @param {*} previous The old value.
 * @param {*} shown The value the renderer drew.
 * @param {object} cellProperties The cell meta object.
 * @param {Function} renderer The cell's text-like renderer.
 * @returns {string|null}
 */
function formatDistinctPrevious(
  previous: unknown, shown: unknown, cellProperties: CellProperties, renderer: RendererWithValueFormatter,
): string | null {
  const previousText = stringify(formatCellValue(previous, cellProperties, renderer));

  return previousText === stringify(formatCellValue(shown, cellProperties, renderer)) ? null : previousText;
}

/**
 * The description phrase of a cell of an inserted or marked row or column, by what the cell belongs to.
 */
const STRUCTURE_PHRASES: Readonly<Record<StructureKind, string>> = {
  removed: PENDING_CHANGES_CELL_REMOVED,
  newRow: PENDING_CHANGES_CELL_NEW_ROW,
  newColumn: PENDING_CHANGES_CELL_NEW_COLUMN,
};

/**
 * What a cell meta held as `readOnly` before the plugin forced it: whether it was the object's own property,
 * its value, and the weak reference the plugin lists the meta under.
 */
interface ForcedReadOnly {
  own: boolean;
  value: CellProperties['readOnly'];
  ref: WeakRef<CellProperties>;
}

/**
 * How many forced cell metas the plugin lists before it first drops the references to collected ones.
 */
const FORCED_REFS_PRUNE_SIZE = 1024;

/**
 * What `commit()` re-applies after its flush: the Filters plugin when the rows are filtered again, and the
 * sorting plugin when they are sorted again.
 */
interface ReapplyPlan {
  filters: FilteringView | null;
  sorting: SortingView | null;
}

/**
 * What the write phase of a commit hands on: the cells it wrote, and the re-filter and re-sort to run once
 * `afterChange` has fired.
 */
interface CommitWrite {
  written: PendingCellEntry[];
  plan: ReapplyPlan | null;
}

/**
 * Tells whether a kept sheet session holds anything pending: a value, or a flagged row or column.
 *
 * @param {object} session The session.
 * @returns {boolean}
 */
function isSessionPending(session: SheetSession): boolean {
  return session.entries.length > 0 || session.flags.row.length > 0 || session.flags.column.length > 0;
}

/**
 * Groups ascending visual indexes into runs of consecutive ones, `[start, length]` each: the form `alter()` takes.
 *
 * @param {number[]} visualIndexes The visual indexes, ascending.
 * @returns {Array<number[]>}
 */
function toVisualRuns(visualIndexes: number[]): number[][] {
  const runs: number[][] = [];

  visualIndexes.forEach((visualIndex) => {
    const last = runs[runs.length - 1];

    if (last !== undefined && last[0] + last[1] === visualIndex) {
      last[1] += 1;
    } else {
      runs.push([visualIndex, 1]);
    }
  });

  return runs;
}

/**
 * @plugin PendingChanges
 * @class PendingChanges
 *
 * @description
 * The `PendingChanges` plugin holds the user's edits as pending changes. The grid shows them right away,
 * but your data changes only when you call `commit()`. `discard()` throws them away. While changes are
 * pending, `afterChange` waits: it fires once, with every change, on commit, and never on discard.
 *
 * Sessions: a session runs from the first pending change to the next commit or discard. With `autoStart: true`
 * (the default) every edit is pending, and a new session opens after each commit and discard. With
 * `autoStart: false`, edits go straight to your data until you call {@link PendingChanges#start}.
 *
 * Saving: {@link PendingChanges#commit} writes the pending changes at once. A cell with a validator (every
 * `numeric` cell) reaches the pending changes when its validator answers, and until then `commit()` and
 * `discard()` return `false`; {@link PendingChanges#commitAsync} waits for the validators, then commits. With
 * `blockCommitOnInvalid: true` (the default) a commit is refused while a pending cell is invalid.
 *
 * Rows and columns: a row or column inserted during a session is in your data at once, marked as new, and a
 * discard removes it. A removed one stays in your data, marked for removal and read-only, until the commit
 * removes it. {@link PendingChanges#restoreRows} and {@link PendingChanges#restoreColumns}, and the "Restore
 * row" and "Restore column" items of the context menu, take the mark off.
 *
 * Reverting cells: {@link PendingChanges#discardCells}, and the "Revert change" item of the context menu, put
 * changed cells back to their committed values and keep the rest of the session pending.
 *
 * Writes past the session: a write made with the change source `'pendingChanges.bypass'` (a value your server
 * pushes) goes to your data at once. On a cell the user changed, it becomes the value the cell is changed
 * from.
 *
 * Events: `afterStartChanges`, `beforeCommitChanges`, `afterCommitChanges`, `beforeDiscardChanges`,
 * `afterDiscardChanges`, and `afterUpdateChanges`, which fires once per operation that changed what is
 * pending, with the counts, so you can keep a Save button and an "N unsaved changes" label up to date.
 *
 * With the SheetsBar plugin, each sheet keeps its own pending changes while another sheet is shown. The
 * methods act on the sheet shown; {@link PendingChanges#hasChangesOnAnySheet} answers for every sheet.
 *
 * Impact: with `showImpact: true`, a cell whose value follows from a pending change (a formula cell that depends
 * on a changed cell, or a cell of a column whose `dependsOn` option names a changed cell's column) shows what the
 * change does to it, and {@link PendingChanges#getChanges} lists it in `affected`. Such a cell is never written.
 *
 * @example
 * ```js
 * const hot = new Handsontable(container, { data, pendingChanges: true });
 * const pendingChanges = hot.getPlugin('pendingChanges');
 *
 * saveButton.addEventListener('click', () => pendingChanges.commit());
 * discardButton.addEventListener('click', () => pendingChanges.discard());
 * ```
 */
export class PendingChanges extends BasePlugin {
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
   * Returns the license token of the plugin, its display name, where it is checked, and the tiers that
   * include it.
   */
  static get LICENSE() {
    return LICENSE;
  }

  /**
   * Returns the default settings applied when the plugin is enabled without explicit configuration.
   */
  static get DEFAULT_SETTINGS() {
    return {
      autoStart: true,
      removed: 'strike',
      blockCommitOnInvalid: true,
      showPrevious: false,
      reapplyViewOnCommit: true,
      showImpact: false,
    };
  }

  /**
   * Returns the validators of the object option's keys. An invalid value is reported and ignored. `undefined`
   * is accepted and reads as the key's default: a wrapper sends a prop left unset as `undefined` on every
   * render, and a rejected value would warn on each of them (Loading's `title` does the same).
   */
  static get SETTINGS_VALIDATORS() {
    return {
      autoStart: (value: unknown) => value === undefined || typeof value === 'boolean',
      removed: (value: unknown) => value === undefined || value === 'strike' || value === 'hide',
      blockCommitOnInvalid: (value: unknown) => value === undefined || typeof value === 'boolean',
      showPrevious: (value: unknown) => value === undefined || typeof value === 'boolean',
      reapplyViewOnCommit: (value: unknown) => value === undefined || typeof value === 'boolean',
      showImpact: (value: unknown) => value === undefined || typeof value === 'boolean',
    };
  }

  /**
   * The pending cell values.
   */
  #store = new PendingStore();
  /**
   * The structure of the session as `afterUpdateChanges` last reported it (the cached snapshot object, so an
   * unchanged structure is told by identity).
   */
  #reportedStructure: Readonly<StructureSnapshot> = EMPTY_STRUCTURE;
  /**
   * The number of flagged rows and columns as `afterUpdateChanges` last reported it. It tells a row or column
   * inserted and then marked, which no list of the change set names, from none.
   */
  #reportedFlagged = 0;
  /**
   * Whether a check for `afterUpdateChanges` is queued for the end of the task: a change was made outside any
   * operation, so no settled operation will check it.
   */
  #isChangeCheckQueued = false;
  /**
   * Whether a session is open.
   */
  #isActive = false;
  /**
   * Whether `afterStartChanges` already fired in the open session.
   */
  #hasStarted = false;
  /**
   * The `autoStart` value the plugin applied last, so an update can tell that it changed.
   */
  #autoStart = false;
  /**
   * The `showPrevious` value the plugin applied last, so an update can tell that it changed.
   */
  #showPrevious = false;
  /**
   * The `showImpact` value the plugin applied last.
   */
  #showImpact = false;
  /**
   * Which columns follow which (`dependsOn`), or `null` while it has to be built again. Built only with
   * `showImpact`, on the first question after a settings update, a load or a column insert or removal.
   */
  #dependsOnIndex: DependsOnIndex | null = null;
  /**
   * The columns the `dependsOn` index was built from, so a settings update that sends the same layout again (a
   * wrapper does on every render) keeps the index instead of building it again.
   */
  #dependsOnColumns: Array<{ prop: CellProp; dependsOn: unknown }> = [];
  /**
   * The index built from `#dependsOnColumns`.
   */
  #builtDependsOnIndex: DependsOnIndex | null = null;
  /**
   * How many committed values of formula cells the grid keeps, shared by the sheet shown and the hidden ones.
   */
  #impactBudget: ImpactBudget = { limit: IMPACT_DEPENDENTS_LIMIT, used: 0 };
  /**
   * The committed values of the formula cells of the sheet shown that pending changes reached, by physical row
   * and column, or `null` without `showImpact`.
   */
  #baselines: ImpactBaselines | null = null;
  /**
   * The committed values of the formula cells of sheets the grid does not show (a sheets bar workbook on one
   * engine) that pending changes reached, by engine sheet id, then by the engine's row and column.
   */
  #hiddenBaselines = new Map<number, ImpactBaselines>();
  /**
   * The formula engine `#hiddenBaselines` names sheets of, kept for a removal made while the sheet shown has no
   * Formulas plugin on.
   */
  #hiddenBaselinesEngine: { getSheetName(sheetId: number): string | undefined } | null = null;
  /**
   * Whether a sheet switch brought another sheet: its committed values, kept by engine address, are taken over on
   * the next read (`#getShownBaselines()`).
   */
  #isImpactArriving = false;
  /**
   * The source cells of the sheet shown whose formula dependents were collected in the session.
   */
  #walkedSources = new WalkedSources();
  /**
   * The plugin's own validator calls still running: a bypassed cell's pending value validated again
   * (`#revalidatePending()`). Core does not list them, because they hold no change.
   */
  #revalidations = 0;
  /**
   * Raised when the session state is dropped (a load, a disable), so the answer of a revalidation started
   * before it is not counted against the revalidations started after it.
   */
  #revalidationGeneration = 0;
  /**
   * The cells written into the store since core last finished a validated change set. A write that
   * `setSourceDataAtCell()` makes runs no validator, so `afterSetSourceDataAtCell` validates these again.
   */
  #unvalidatedWrites: Array<{ physicalRow: number, prop: CellProp }> = [];
  /**
   * The cells whose shown value an undo or a redo changed since the last one finished
   * (`#onOverlayRestore()`), by physical row, in the shape `#toGivenUpTuples()` takes: `newValue` is the
   * value shown before the restore, `oldValue` the one shown after it. Sent to the listeners of the held
   * changes once the restore is through, and dropped with the session.
   */
  #restoredChanges: ShownValueChange[] = [];

  /**
   * The cells the formula engine may hold another value for than the grid shows: the data source was written
   * under a pending value, and the Formulas plugin hands every source write to the engine. Filled by
   * `#noteEngineStaleCell()`, emptied by `#syncFormulaEngine()` once the write that caused it is through.
   *
   * @type {Array<{ physicalRow: number, prop: (string|number) }>}
   */
  #engineStaleCells: Array<{ physicalRow: number, prop: string | number }> = [];
  /**
   * The `commitAsync()` call waiting for validations in flight, or `null`. One at a time: a second call
   * gets the same promise.
   */
  #commitWait: {
    promise: Promise<boolean>,
    resolve: (committed: boolean) => void,
    reject: (reason: unknown) => void,
  } | null = null;
  /**
   * The `removed` value the plugin applied last, so an update can tell that it changed.
   */
  #removedMode: 'strike' | 'hide' = 'strike';
  /**
   * The rows and columns the session inserted and marked, in registered index maps. `null` while the plugin is
   * disabled.
   */
  #structure: StructureState | null = null;
  /**
   * The rows and columns the last session handed over with their flag (`#closeSession(carried)`): no undo
   * step holds such a flag, so the plugin puts it back after a restore UndoRedo makes. `null` while the
   * plugin is disabled.
   */
  #carried: CarriedFlags | null = null;
  /**
   * Stops observing the flag maps, or `null` while the plugin is disabled.
   */
  #unobserveStructure: (() => void) | null = null;
  /**
   * The data array the session describes: the one the last load or data update brought. A data update with
   * another array ends the session; the same array sent again (a framework wrapper does that on every render)
   * keeps it.
   */
  #sessionData: unknown = null;
  /**
   * The number of physical rows right before a data update, while the row index map still describes the data
   * the session holds, or `null` outside an update.
   */
  #rowCountBeforeUpdate: number | null = null;
  /**
   * The records of the rows of the session before a data update, by physical row (`Structure#takeNotedRecords()`),
   * or `null` outside an update and with nothing pending.
   */
  #notedBeforeUpdate: ReadonlyArray<NotedRecord | null | undefined> | null = null;
  /**
   * Whether changes were pending right before a data update.
   */
  #hadChangesBeforeUpdate = false;
  /**
   * Whether a write no change set holds back (`setSourceDataAtCell()`) put the first value of a session in the
   * store: `afterStartChanges` is owed, and the operation's settle fires it (`#reportChanges()`).
   */
  #isStartOwed = false;
  /**
   * The physical column of each `columns[].data` accessor function a held cell is keyed by, noted when the
   * cell is first held. A settings update that brings new function instances for the same columns (a
   * framework wrapper builds them on every render) moves the cells to the new ones by it.
   */
  #accessorColumns = new WeakMap<Exclude<CellProp, string | number>, { physicalColumn: number, columnCount: number }>();
  /**
   * Whether the `afterGetCellMeta` listener is registered. It is only while a row or column is marked or a cell
   * meta is still forced read-only: a listener on that hook makes every transient meta read run the hook, and
   * AutoColumnSize reads the meta of every row it samples after a structural change.
   */
  #listensToCellMeta = false;
  /**
   * Whether UndoRedo is undoing or redoing a step: the index maps it writes back hold the flags of that step.
   * Not read from the operation scope, which is suppressed during a settings update too.
   */
  #isRestoringStep = false;
  /**
   * Whether a `loadData()` is running: the index maps it resets are not put back.
   */
  #isLoadingData = false;
  /**
   * The sessions of the sheets the sheets bar does not show, by sheet id: each sheet keeps its own session
   * while another one is shown.
   */
  #sheetSessions = new Map<number, SheetSession>();
  /**
   * The sheet switch running now (`beforeSheetTabChange` to `afterSheetTabChange`), with the departing sheet's
   * session once it is captured, or `null`. Its load moves the sessions instead of ending one.
   */
  #sheetSwitch: SheetSwitch | null = null;
  /**
   * Removes the listener the Formulas plugin calls before it lets go of its engine, or `null`.
   */
  #removeEngineDetachListener: (() => void) | null = null;
  /**
   * Whether the plugin's own commit or discard is removing rows or columns right now.
   */
  #isRemovingStructure = false;
  /**
   * Whether a commit has flushed the store into the data source and removes the marked rows and columns: the
   * stored cells hold no committed text of their own then.
   */
  #isFlushed = false;
  /**
   * Whether the `beforeCommitChanges` listeners are running: a `commit()` or a `discard()` made there is
   * refused.
   */
  #isAskingCommit = false;

  /**
   * `true` while the listeners of a hook that follows a physical row or column change run
   * (`STRUCTURE_AFTER_HOOKS`). Formula text written back then was rewritten for that change.
   */
  #structureWriteBack = false;
  /**
   * How many rows and columns the running commit removed that the change set lists as removed (a row inserted
   * and then marked is in no list). Counted in the plugin's own `beforeRemoveRow` / `beforeRemoveCol` listener,
   * which runs after every listener that can veto.
   */
  #committedRemovals = 0;
  /**
   * The physical indexes each removal of the running commit or discard took, in call order, so the selection
   * and the `afterChange` rows can be renumbered through them. Empty outside a commit or a discard.
   */
  #structureRemovals: Array<{ axis: StructureAxis, physicalIndexes: number[] }> = [];
  /**
   * The `readOnly` a stored cell meta had before the plugin forced it on a marked cell: whether it was the
   * object's own property, and its value. A meta is given it back by the next meta extension after its mark
   * is gone. Weak, so a meta the grid evicted (a cell scrolled out of view) is not kept alive.
   */
  #forcedReadOnly = new WeakMap<CellProperties, ForcedReadOnly>();
  /**
   * Weak references to the metas in `#forcedReadOnly`, so all of them can be given their `readOnly` back at
   * once: when nothing is marked any more, before core snapshots the user's cell meta, and when the plugin is
   * disabled. Empty while nothing is marked, so the listener can return early.
   */
  #forcedRefs = new Set<WeakRef<CellProperties>>();
  /**
   * The size of `#forcedRefs` at which the references to collected metas are dropped from it.
   */
  #forcedRefsPruneSize = FORCED_REFS_PRUNE_SIZE;
  /**
   * The overlay registered with core.
   */
  #overlay: CellValueOverlay = {
    has: (physicalRow, prop) => this.#isActive && this.#store.has(physicalRow, prop),
    get: (physicalRow, prop) => this.#store.get(physicalRow, prop),
    write: (physicalRow, prop, value, committed, source) => (
      this.#onOverlayWrite(physicalRow, prop, value, committed, source)
    ),
    restoreCell: (physicalRow, prop, held, value) => this.#onOverlayRestore(physicalRow, prop, held, value),
    holdChanges: (changes, source) => this.#onOverlayHoldChanges(changes, source),
    // Sorting, filters and ColumnSummary use the committed values until commit (AG Grid parity), and
    // a summary result is written past the store, so it never becomes a pending change. `true` with an
    // empty store too: the reads are the same then, and the sort gather keeps its fast path.
    readsCommitted: () => true,
    // The rows inserted during the session have no committed values, so a sort would drop them to the end and
    // a filter would hide them. Both leave them where the user put them; the commit sorts and filters them.
    rowsKeptInPlace: () => (this.#isActive ? this.#readStructure().keptRows : null),
    // The marked rows stay in the data until the commit removes them: they do not count against `maxRows`.
    // Asked on every `countRows()`: read from the counts, with no list built.
    countRowsPendingRemoval: () => (this.#isActive ? this.#structure?.markedRowCount ?? 0 : 0),
    // `has()` answers `false` for every cell then, so the bulk reads keep their fast paths and
    // `getSourceData()` returns the rows exactly as a grid without the plugin does.
    isEmpty: () => !this.#isActive || this.#store.size === 0,
  };

  /**
   * The committed formula text of the cells that show a pending value, handed to the Formulas plugin: the engine
   * holds the pending value of such a cell, so it cannot rewrite the committed text for a row or column change,
   * and a discard after a change it does not take back (a bypass insert, an inserted row it cannot remove,
   * another grid's change) would put text written for the old layout into the engine and the data.
   */
  #heldFormulaTexts: HeldFormulaTexts = {
    list: () => this.#listCommittedFormulas(),
    rewrite: cells => this.#rewriteCommittedFormulas(cells),
  };

  /**
   * Checks if the plugin is enabled in the handsontable settings.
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

    this.hot._setValueOverlay(this.#overlay);
    // `afterUpdateChanges` fires once per operation: when the outermost one settles, after an asynchronous
    // validator it waited for, and after every settle listener (UndoRedo records the step there), so a listener
    // that writes or commits records its step after the operation's. A change made outside any operation is
    // checked where it ends (a discard, a restore, a load) or, failing that, at the end of the task.
    this.hot._getOperationScope().addAfterSettleListener(this.#onOperationSettle);
    this.#store.setFirstChangeListener(this.#onFirstStoreChange);
    // With no `afterUpdateChanges` listener a write notes nothing for the change check.
    this.#store.setTracking(() => this.hot.hasHook(CHANGES_UPDATE_HOOK));
    this.#reportedStructure = EMPTY_STRUCTURE;
    this.#reportedFlagged = 0;
    // On the plugin instance, whether it is enabled or not: it reads the text only while it rewrites formulas.
    this.#getFormulasPlugin()?._setHeldFormulaTexts(this.#heldFormulaTexts);
    // The Formulas plugin can let go of its engine before this plugin ends the session: it is updated first
    // (`updateSettings({ formulas: false, pendingChanges: false })`), or alone, or the grid is destroyed. The
    // engine, which other grids may read, must not keep the pending values then.
    this.#removeEngineDetachListener = this.#getFormulasPlugin()
      ?.addEngineDetachListener(this.#onFormulaEngineDetach) ?? null;
    // A server push is not a user action, so it is never an undo step.
    this.#getHistory()?._addUnrecordedSource(BYPASS_SOURCE);
    // The mapper hooks, not `afterCreateRow` / `afterRemoveRow`: they fire for every physical insert and
    // removal (a bypass, an UndoRedo replay, a data fit) and carry physical indexes.
    this.hot.rowIndexMapper.addLocalHook('indexesInserted', this.#onRowIndexesInserted);
    this.hot.rowIndexMapper.addLocalHook('indexesRemoved', this.#onRowIndexesRemoved);
    this.hot.columnIndexMapper.addLocalHook('indexesInserted', this.#onColumnIndexesInserted);
    this.hot.columnIndexMapper.addLocalHook('indexesRemoved', this.#onColumnIndexesRemoved);
    this.#autoStart = this.getSetting('autoStart') === true;
    this.#isActive = this.#autoStart;
    this.#showPrevious = this.getSetting('showPrevious') === true;
    this.#applyShowImpact(this.getSetting('showImpact') === true);
    this.#removedMode = this.getSetting('removed') === 'hide' ? 'hide' : 'strike';
    // Here and never on the first insert or mark: registering an index map drops the undo history.
    this.#structure = new StructureState(this.hot);
    this.#carried = new CarriedFlags(this.hot);
    // A restore UndoRedo makes writes the maps with no code of this plugin running.
    this.#unobserveStructure = this.#structure.observe(this.#onStructureMapChange);
    // Around every listener of the hooks that follow a physical row or column change: the Formulas plugin
    // writes the formula text the engine rewrote for the change back from its own listener of the hook.
    STRUCTURE_AFTER_HOOKS.forEach((hookName) => {
      this.addHook(hookName, this.#onStructureListenersStart, Number.MIN_SAFE_INTEGER);
      this.addHook(hookName, this.#onStructureListenersEnd, Number.MAX_SAFE_INTEGER);
    });
    this.addHook('afterCreateRow', this.#onAfterCreateRow);
    this.addHook('afterCreateCol', this.#onAfterCreateCol);
    // After every listener that changes the list or can veto, and one
    // order before the listeners that prepare for a removal that does happen (`REMOVAL_VETO_ORDER`).
    this.addHook('beforeRemoveRow', this.#onBeforeRemoveRow, REMOVAL_VETO_ORDER);
    this.addHook('beforeRemoveCol', this.#onBeforeRemoveCol, REMOVAL_VETO_ORDER);
    this.hot._getMetaManager().addLocalHook('beforeCellMetaSnapshot', this.#onBeforeCellMetaSnapshot);
    this.addHook('afterRemoveRow', this.#onAfterRemoveRow);
    this.addHook('afterRemoveCol', this.#onAfterRemoveCol);
    this.#sessionData = this.hot.getSettings().data ?? null;
    // Last: a listener before it that vetoes hands it `false`, and nothing is restored then.
    this.addHook('beforeUndo', this.#onBeforeStepRestore, Number.MAX_SAFE_INTEGER);
    this.addHook('beforeRedo', this.#onBeforeStepRestore, Number.MAX_SAFE_INTEGER);
    this.addHook('afterUndo', this.#onAfterStepRestore);
    this.addHook('afterRedo', this.#onAfterStepRestore);
    // Last, after the Formulas plugin brought its engine in line with the data source's side of the restored
    // writes. It does that before these hooks for a recorded step; only the writes of a legacy `done()` action
    // are written in its own listener of them, so the order is a safeguard for that case.
    this.addHook('afterUndo', this.#onAfterStepRestoreEngine, Number.MAX_SAFE_INTEGER);
    this.addHook('afterRedo', this.#onAfterStepRestoreEngine, Number.MAX_SAFE_INTEGER);
    this.addHook('beforeLoadData', this.#onBeforeLoadData);
    // First: the pending values described the data that is gone, and a listener that reads the new data (the
    // Formulas plugin fills its engine from these hooks, ahead of the default order) would read them over it.
    this.addHook('afterLoadData', this.#onAfterLoadData, Number.MIN_SAFE_INTEGER);
    this.addHook('beforeUpdateData', this.#onBeforeUpdateData);
    this.addHook('afterUpdateData', this.#onAfterUpdateData, Number.MIN_SAFE_INTEGER);
    // Each sheet of the sheets bar keeps its own session. Last: an application's listener may cancel the switch
    // or change the departing sheet first.
    this.addHook('beforeSheetTabChange', this.#onBeforeSheetTabChange, Number.MAX_SAFE_INTEGER);
    this.addHook('afterSheetTabStateCapture', this.#onAfterSheetTabStateCapture, Number.MAX_SAFE_INTEGER);
    this.addHook('afterSheetTabChange', this.#onAfterSheetTabChange, Number.MIN_SAFE_INTEGER);
    this.addHook('afterSheetTabRemove', this.#onAfterSheetTabRemove);
    this.addHook('afterSheetTabRename', this.#onAfterSheetTabRename);
    this.addHook('afterSheetTabAdd', this.#onAfterSheetTabAdd);
    this.addHook('afterSetSourceDataAtCell', this.#onAfterSetSourceDataAtCell);
    // A bypass write reaches the formula engine through the Formulas plugin's own listeners, which run before
    // these: `afterChange` first, so an application's listener already reads results calculated from the
    // pending values, and `afterSetSourceDataAtCell` last, after the listener that writes the engine.
    this.addHook('afterChange', this.#onAfterBypassChange, Number.MIN_SAFE_INTEGER);
    this.addHook('afterSetSourceDataAtCell', this.#onAfterBypassSourceWrite, Number.MAX_SAFE_INTEGER);
    // Last (ColumnSorting does the same), so the commit is queued after any callback an editor's own listener
    // queues, such as its reopen on the Pagination page a rejected record moved to. Not load-bearing today: an
    // editor that waits for such a reopen still reads `isOpened()`, so the wait resolves to `false` either way
    // (`commitAsyncPagination.unit.js` pins the result, not the order).
    this.addHook('postAfterValidate', this.#onPostAfterValidate, Number.MAX_SAFE_INTEGER);
    // Order 3: after every listener that rewrites a cell's content - the default-order ones (AutoLink, which
    // links the cell's text and moves the content root into an anchor, the Formulas `HYPERLINK` wrap) and the
    // Formulas show-formulas paint (1) and description (2). Run earlier, AutoLink linked the old value and the
    // hidden message, and a later rewrite emptied the decoration. The description part still lands, because
    // the cell painter composes the parts after the last listener.
    this.addHook('afterRenderer', this.#onAfterRenderer, AFTER_RENDERER_ORDER);
    this.addHook('afterGetRowHeader', this.#onAfterGetRowHeader);
    this.addHook('afterGetColHeader', this.#onAfterGetColHeader);
    // The `dependsOn` index reads the column meta: a new `columns`, `data` or `dataSchema` can change it.
    this.addHook('afterUpdateSettings', this.#onAfterUpdateSettings);
    // Before any write: the committed result of a formula cell can be read only until the formula engine gets
    // the pending value, which the Formulas plugin writes after the data layer took it.
    this.addHook('beforeChange', this.#onBeforeChange);
    // The context menu only: a new entry in the dropdown menu's defaults would be a visible change for every
    // `dropdownMenu: true` grid (`utils/menu/AGENTS.md`). Hidden unless the selection touches a mark.
    registerMenuEntries(this, () => [
      restoreItem('row', this.#restoreItemSource),
      restoreItem('column', this.#restoreItemSource),
      revertItem(this.#revertItemSource),
    ], {
      contextMenu: {},
    });
    // The decoration and its description part are plugin state, which `renderMode: 'onChange'` cannot
    // see (`utils/cellDescription/AGENTS.md`).
    this.hot.markAllCellsChanged();

    super.enablePlugin();
  }

  /**
   * Applies new settings in place. The store, the session and the overlay registration stay: the React
   * and Vue wrappers send the option again on every render, and a reset would drop the user's edits.
   * `autoStart` turned on opens a session. Turned off, it closes the session only when nothing is
   * pending; otherwise the session stays open until `commit()` or `discard()`.
   */
  updatePlugin() {
    const autoStart = this.getSetting('autoStart') === true;

    if (autoStart) {
      this.#isActive = true;

    } else if (this.#autoStart && !this.hasChanges()) {
      this.#isActive = false;
    }

    this.#autoStart = autoStart;

    const showPrevious = this.getSetting('showPrevious') === true;

    if (showPrevious !== this.#showPrevious) {
      this.#showPrevious = showPrevious;
      this.hot.markAllCellsChanged();
    }

    const showImpact = this.getSetting('showImpact') === true;

    if (showImpact !== this.#showImpact) {
      this.#applyShowImpact(showImpact);
      this.hot.markAllCellsChanged();
    }

    const removedMode = this.getSetting('removed') === 'hide' ? 'hide' : 'strike';

    if (removedMode !== this.#removedMode) {
      this.#removedMode = removedMode;
      this.#syncRemovedView();
      this.hot.markAllCellsChanged();
    }

    super.updatePlugin();
  }

  /**
   * Disables the plugin functionality for this Handsontable instance. Pending changes are dropped.
   */
  disablePlugin() {
    super.disablePlugin();
    this.hot.rowIndexMapper.removeLocalHook('indexesInserted', this.#onRowIndexesInserted);
    this.hot.rowIndexMapper.removeLocalHook('indexesRemoved', this.#onRowIndexesRemoved);
    this.hot.columnIndexMapper.removeLocalHook('indexesInserted', this.#onColumnIndexesInserted);
    this.hot.columnIndexMapper.removeLocalHook('indexesRemoved', this.#onColumnIndexesRemoved);
    this.hot._getMetaManager().removeLocalHook('beforeCellMetaSnapshot', this.#onBeforeCellMetaSnapshot);
    this.#dropCommitWait();

    if (this.hasChanges()) {
      warnOnce(this.hot, 'pendingChanges.disabledWithChanges',
        'The PendingChanges plugin was disabled with pending changes. They were discarded.');
    }

    // The mapper hooks are gone, so the removals below reach the flag maps unannounced: the observer must not
    // take them for a restart of the index mapper.
    this.#unobserveStructure?.();
    this.#unobserveStructure = null;

    let engineChanges: EngineCellChange[] = [];

    // The store's own mapper hooks are gone, and the cells it holds must still follow the removals below: the
    // formula engine is told about them by their physical rows afterwards.
    this.hot.rowIndexMapper.addLocalHook('indexesRemoved', this.#onDisablingRowsRemoved);
    this.hot.columnIndexMapper.addLocalHook('indexesRemoved', this.#onDisablingColumnsRemoved);

    try {
      // What a discard does to the data: the rows and columns the session inserted go, or they would stay
      // behind as blank records. No discard hook fires. Destroying the grid does not come here (it disables
      // no plugin), so its data is left as it is then.
      if (this.#hasFlagged(INSERTED)) {
        this.#runSyncingPeers(() => this.#removeFlagged(INSERTED, DISCARD_SOURCE));
      }

      // Before the store is dropped. The formula engine still holds the pending values.
      engineChanges = this.#toCommittedEngineChanges();
    } finally {
      this.hot.rowIndexMapper.removeLocalHook('indexesRemoved', this.#onDisablingRowsRemoved);
      this.hot.columnIndexMapper.removeLocalHook('indexesRemoved', this.#onDisablingColumnsRemoved);
      this.#finishDisabling();
    }

    // After the pending layer is gone, as in a discard: the engine holds what the grid shows now.
    this.#writeCellsToFormulaEngine(engineChanges);
    this.#endHiddenSheetSessions();
    this.#sheetSwitch = null;
    this.#reportWhenSettled();
  }

  /**
   * Checks for `afterUpdateChanges` now, or, inside an open operation (a `batch()`), once that operation
   * settled: the plugin's own after-settle listener is gone while it is disabled, so a disable made inside an
   * operation would otherwise never report the changes it dropped.
   */
  #reportWhenSettled() {
    const scope = this.hot._getOperationScope();

    if (!scope.isOpen()) {
      this.#reportChanges();

      return;
    }

    const reportOnce = () => {
      scope.removeAfterSettleListener(reportOnce);
      this.#reportChanges();
    };

    scope.addAfterSettleListener(reportOnce);
  }

  /**
   * Drops everything the plugin holds and takes its drawing off the grid.
   */
  #finishDisabling() {
    this.#structureRemovals = [];
    this.hot._getOperationScope().removeAfterSettleListener(this.#onOperationSettle);
    this.hot._setValueOverlay(null);
    this.#getFormulasPlugin()?._setHeldFormulaTexts(null);
    this.#removeEngineDetachListener?.();
    this.#removeEngineDetachListener = null;
    this.#getHistory()?._removeUnrecordedSource(BYPASS_SOURCE);
    this.#resetSession();
    this.#restoredChanges = [];
    this.#applyShowImpact(false);
    this.#dropStepGroup();
    this.#structure?.destroy();
    this.#structure = null;
    this.#carried = null;
    // `afterRenderer` is gone, so the next paint would take off the class and the description only, and
    // leave the marker in a cell whose renderer keeps its own DOM (a custom renderer that does not empty
    // the cell). The elements go now, and every cell is painted again for `renderMode: 'onChange'`.
    this.hot.rootElement.querySelectorAll<HTMLTableCellElement>(DECORATED_CELL_SELECTOR)
      .forEach(TD => undecoratePendingCell(TD));
    this.hot.rootElement.querySelectorAll<HTMLTableCellElement>(DECORATED_HEADER_SELECTOR)
      .forEach(TH => decorateStructureHeader(TH, null));
    this.hot.markAllCellsChanged();
  }

  /**
   * Destroys the plugin instance. A waiting `commitAsync()` resolves to `false`: nothing would settle it later.
   */
  destroy() {
    this.#dropCommitWait();
    this.#store.setFirstChangeListener(null);
    this.hot._getOperationScope().removeAfterSettleListener(this.#onOperationSettle);
    this.#sheetSessions.clear();
    this.#sheetSwitch = null;
    super.destroy();
  }

  /**
   * Opens a session. Edits made from now on are pending until {@link PendingChanges#commit} or
   * {@link PendingChanges#discard}. With `autoStart: true` a session is always open, and this does nothing.
   *
   * @since 20.0.0
   */
  start(): void {
    this.#isActive = true;
  }

  /**
   * Checks whether a session is open, so edits are held as pending changes.
   *
   * @since 20.0.0
   * @returns {boolean} `true` while a session is open.
   */
  isActive(): boolean {
    return this.#isActive;
  }

  /**
   * Writes every pending change to the data source, then fires `afterChange` once, filters and sorts again
   * (`reapplyViewOnCommit`), and fires `afterCommitChanges`. `afterChange` runs before the rows move, so it
   * names every changed row the grid showed, also one the commit then filters out. It names rows by their
   * visual index, so a change in a row that a filter already hides is written but is not in that call;
   * `afterCommitChanges` gets every change.
   * The session ends; with `autoStart: true` a new one opens right away. An open editor is saved first, as
   * Enter saves it. A cell with a validator then waits for its answer, so `commit()` returns `false` and the
   * value is pending; {@link PendingChanges#commitAsync} waits for it.
   *
   * With undo and redo on, a commit is one undo step, which takes the place of the steps recorded since the
   * session's first pending change. Undoing it puts the data back as it was before that change, with nothing
   * pending; redoing it writes the data again. Neither fires `beforeCommitChanges` or `afterCommitChanges`:
   * `afterChange` fires with the source `UndoRedo.undo` or `UndoRedo.redo`, and `afterUndo` and `afterRedo`
   * receive the step, whose `changeSet` is the committed change set. A row or column marked for removal that
   * the commit could not remove stays marked through both.
   *
   * @since 20.0.0
   * @fires Hooks#beforeCommitChanges
   * @fires Hooks#afterChange
   * @fires Hooks#afterCommitChanges
   * @returns {boolean} `false` when nothing is pending, a change waits for its validator
   * (`hasPendingValidations()`), a pending cell is invalid (`blockCommitOnInvalid`), `beforeCommitChanges`
   * returned `false`, or the call is made from a `beforeCommitChanges` listener.
   */
  commit(): boolean {
    // Before the in-flight check: a validated cell's save starts a validation, and the commit then refuses
    // here. Its value is pending either way, never lost.
    this.#saveOpenEditor();

    // A change still waiting for its validator would be left for the next session: never commit part of a set.
    if (this.hasPendingValidations()) {
      return false;
    }

    return this.#commitStoredChanges();
  }

  /**
   * Waits for every change that waits for its validator, then commits, as {@link PendingChanges#commit}
   * does. An open editor is saved first. Use it for a "Save" button: an edit to a cell with a validator
   * (every `numeric` cell) reaches the pending changes a moment after the edit, and `commit()` returns
   * `false` until then.
   *
   * The promise resolves to `false` when nothing is pending, when a pending cell is invalid
   * (`blockCommitOnInvalid`), when `beforeCommitChanges` returns `false`, when an editor is open once the
   * validations are done (the validator refused the value under `allowInvalid: false`), and when
   * `loadData()` or disabling the plugin drops the pending changes during the wait. A call made while
   * another waits returns the same promise. It rejects with the error of a listener that throws during the
   * commit; after a wait, that error is also logged to the console. It resolves to `false` at once while the
   * plugin is disabled, and when the grid is destroyed during the wait.
   *
   * A validator that never answers keeps the promise pending until `loadData()`, disabling the plugin or
   * destroying the grid.
   *
   * @since 20.0.0
   * @fires Hooks#beforeCommitChanges
   * @fires Hooks#afterChange
   * @fires Hooks#afterCommitChanges
   * @returns {Promise<boolean>} Resolves to `true` when the changes were committed.
   */
  commitAsync(): Promise<boolean> {
    // Nothing settles a wait started now: no `postAfterValidate` listener runs.
    if (!this.enabled) {
      return Promise.resolve(false);
    }

    if (this.#commitWait !== null) {
      return this.#commitWait.promise;
    }

    this.#saveOpenEditor();

    if (!this.hasPendingValidations()) {
      // Inside the executor, so a listener that throws rejects the promise instead of throwing from the call.
      return new Promise<boolean>((resolvePromise) => {
        resolvePromise(this.#commitStoredChanges());
      });
    }

    let resolve!: (committed: boolean) => void;
    let reject!: (reason: unknown) => void;
    const promise = new Promise<boolean>((resolvePromise, rejectPromise) => {
      resolve = resolvePromise;
      reject = rejectPromise;
    });

    this.#commitWait = { promise, resolve, reject };

    return promise;
  }

  /**
   * Throws every pending change away. The grid shows the data source again, and `afterChange` does not
   * fire. The session ends; with `autoStart: true` a new one opens right away. An open editor is closed
   * without saving.
   *
   * A discard cannot be undone: the undo and redo steps recorded since the session's first pending change are
   * removed, and the discard records no step of its own. The steps recorded before that stay, unless the
   * discard could not remove a row or column the session inserted (a filter or TrimRows trims it), which
   * drops the whole undo history.
   *
   * Do not call it inside `batch()` or from a listener that runs inside another action (`beforeChange`,
   * `afterChange`, `beforeCommitChanges`, `afterCommitChanges`, and so on), an undo, a redo or a settings update. There it changes
   * nothing, logs a warning and returns `false`: that action's undo step would not know about the rows and
   * columns the discard removes. Call it after the action, for example from a button's click handler.
   *
   * @since 20.0.0
   * @fires Hooks#beforeDiscardChanges
   * @fires Hooks#afterDiscardChanges
   * @returns {boolean} `false` when nothing is pending, a change waits for its validator
   * (`hasPendingValidations()`), the call is made inside another action, or `beforeDiscardChanges` returned
   * `false`.
   */
  discard(): boolean {
    // A change still waiting for its validator would land after the discard and come back as pending.
    if (this.hasPendingValidations()) {
      return false;
    }

    if (!this.hasChanges()) {
      return false;
    }

    // The removal of the inserted rows and columns is not recorded, so it must not happen inside an action
    // that is: its step would hold snapshots with the rows and a journal without their removal. Nor inside
    // an unrecorded pass (an undo or a redo and its listeners, a settings update): a restore that is
    // half-way would go on over a session that is gone.
    const scope = this.hot._getOperationScope();

    if (scope.isActive() || scope.isSuppressed()) {
      warn('PendingChanges: discard() was called inside batch() or inside another action, and did nothing. ' +
        'Call it after the action has finished.');

      return false;
    }

    // The commit that asked goes on with the change set it holds: a session ended under it would be
    // reported as saved.
    if (this.#isAskingCommit) {
      warn('PendingChanges: discard() was called from a beforeCommitChanges listener, and did nothing. ' +
        'Return false from the listener to stop the commit, and call discard() after it.');

      return false;
    }

    const changeSet = this.getChanges();

    if (this.hot.runHooks('beforeDiscardChanges', changeSet) === false) {
      return false;
    }

    // After the veto: a `false` from discard() changes nothing, the editor included.
    this.#cancelOpenEditor();

    // Read before the discard ends the session.
    const hadStructure = this.#hasStructure();
    // The visual rows of the cells, read before the store lets them go. With inserted or marked rows and
    // columns the index maps change, and their listeners hear of that instead.
    const givenUp = hadStructure ? [] : this.#toGivenUpTuples(changeSet.cells);

    this.#structureRemovals = [];
    // One render for the removed rows and columns, the unmarked ones and the values.
    this.hot.suspendRender();

    try {
      // Unrecorded, and not under an `auto` source: the session's steps go below, so nothing may record the
      // removal of the rows they inserted, and an unrecorded row change in the middle of the data made under
      // a blocked source would drop the whole history.
      this.hot._getOperationScope().suppress(() => {
        this.#discardSession();
        // A pending value that filled a `minSpareRows` row made the grid append another filler. The value is
        // gone, so that filler is surplus: left there, every such discard grew the data by one empty row, and
        // UndoRedo, which compares the row count with the one before the session, dropped the whole history.
        this.hot._removeSurplusFillers();
      });
      // After the rows are gone: UndoRedo compares the grid with the state before the session's first step.
      this.#dropStepGroup();

      // As in a commit: with inserted or marked rows or columns the index map update marks every cell.
      if (!hadStructure) {
        this.#markCellsChanged(changeSet);
      }

      this.hot.render();

      // After the close: the store is empty, so the validator reads the committed value.
      this.#revalidateDiscarded(changeSet);
      // No hook reports a discarded value: the plugins that follow the shown values hear of it here.
      this.hot._notifyHeldChanges(givenUp, DISCARD_SOURCE, true);
    } finally {
      this.hot.resumeRender();
      this.#structureRemovals = [];
    }

    this.#warnCarriedOver(INSERTED);
    this.#announce(this.hot.getTranslatedPhrase(PENDING_CHANGES_ANNOUNCE_DISCARDED));
    this.hot.runHooks('afterDiscardChanges', changeSet);
    this.#reportChanges();

    return true;
  }

  /**
   * Returns the pending changes: the cells, by physical row and column property, and the rows and columns
   * inserted and removed during the session, by physical index, ascending. `cells` holds the changes of cells
   * that existed before the session. The values entered into an inserted row or column are part of it and are
   * listed in `insertedCells`. The cells of a removed row or column are in neither list: they are not
   * committed. A row or column inserted and then removed in the same session is in no list. Every index is
   * the one the row or column has now, before the commit. The result is a detached copy.
   *
   * | Key | Type | What it holds |
   * | --- | --- | --- |
   * | `cells` | `Array<object>` | One entry per changed cell of a row and column that existed before the session: `physicalRow`, `prop`, `oldValue`, `newValue`, and `valid` |
   * | `insertedCells` | `Array<object>` | The values entered into the inserted rows and columns, in the same shape: `physicalRow`, `prop`, `oldValue`, `newValue`, and `valid` |
   * | `insertedRows` | `number[]` | The inserted rows, by physical index before the commit |
   * | `removedRows` | `number[]` | The rows marked for removal, by physical index before the commit |
   * | `insertedColumns` | `number[]` | The inserted columns, by physical index before the commit |
   * | `removedColumns` | `number[]` | The columns marked for removal, by physical index before the commit |
   * | `affected` | `Array<object>` | With `showImpact: true`, the cells of the sheet shown whose value follows from the pending changes and differs from the value they had before them: `physicalRow`, `prop`, `oldValue`, `newValue`. Reported, never written: they recalculate by themselves. `[]` with `showImpact: false` |
   *
   * Building the change set reads every pending cell. To keep a count up to date, listen to
   * `afterUpdateChanges`, which carries the counts.
   *
   * A cell is `affected` when it is a formula cell that depends, directly or not, on a pending cell, or a cell
   * of a column whose `dependsOn` option names the column of a pending cell of its row. A cell that is pending
   * itself is never affected, and neither is a cell of an inserted or marked row or column, or a cell with no
   * visual row or column (a filter hides it). `hasChanges()` does not count them.
   *
   * With the [`rowId`](@/api/options.md#rowid) option set, the change set also names the rows by their ids,
   * which stay with their records, so you can send them to a server: every entry of `cells` and
   * `insertedCells` has a `rowId`, and `removedRowIds` and `insertedRowIds` list the ids of `removedRows`
   * and `insertedRows`, in the same order. The id is read from the saved data, so an inserted row has `null`
   * until the commit.
   *
   * @since 20.0.0
   * @returns {object} The pending change set: `cells`, `insertedCells`, `insertedRows`, `removedRows`,
   * `insertedColumns`, `removedColumns`, `affected`, and with the `rowId` option `removedRowIds` and
   * `insertedRowIds`.
   */
  getChanges(): PendingChangeSet {
    const structure = this.#readStructure();
    const rowIdSetting = this.hot.getSettings().rowId;
    const namesRowIds = rowIdSetting !== undefined && rowIdSetting !== null && rowIdSetting !== false;
    const toCellChange = (entry: PendingCellEntry): PendingCellChange => ({
      ...entry,
      valid: this.#isEntryValid(entry),
      ...(namesRowIds ? { rowId: this.#readRowId(entry.physicalRow) } : null),
    });
    const toRowIds = (physicalRows: number[]) => physicalRows.map(row => this.#readRowId(row));

    return {
      cells: this.#entriesOfKind('changed').map(toCellChange),
      insertedCells: this.#entriesOfKind('inserted').map(toCellChange),
      insertedRows: structure.insertedRows.slice(),
      removedRows: structure.removedRows.slice(),
      insertedColumns: structure.insertedColumns.slice(),
      removedColumns: structure.removedColumns.slice(),
      affected: this.#collectAffected(),
      ...(namesRowIds ? {
        insertedRowIds: toRowIds(structure.insertedRows),
        removedRowIds: toRowIds(structure.removedRows),
      } : null),
    };
  }

  /**
   * Reads the id of a physical row for the change set. A `rowId` function that throws (one that reads a field
   * a blank inserted row does not have yet) reads as no id, as the record tracking reads it, so the change set,
   * the commit, and the discard that build it still work.
   *
   * @param {number} physicalRow The physical row index.
   * @returns {*} The id, or `null` when the row has none.
   */
  #readRowId(physicalRow: number): unknown {
    try {
      return this.hot.getRowIdAtPhysicalRow(physicalRow);

    } catch {
      return null;
    }
  }

  /**
   * Checks whether anything is pending.
   *
   * @since 20.0.0
   * @returns {boolean} `true` when anything is pending.
   */
  hasChanges(): boolean {
    return this.#store.size > 0 || this.#hasStructure();
  }

  /**
   * Checks whether anything is pending on any sheet. With the SheetsBar plugin each sheet keeps its own
   * pending changes while another sheet is shown, and {@link PendingChanges#hasChanges} answers for the sheet
   * shown. Use this one to warn the user before the page closes. Without the SheetsBar plugin it answers what
   * {@link PendingChanges#hasChanges} answers.
   *
   * @since 20.0.0
   * @returns {boolean} `true` when anything is pending on any sheet.
   */
  hasChangesOnAnySheet(): boolean {
    return this.hasChanges() || [...this.#sheetSessions.values()].some(session => isSessionPending(session));
  }

  /**
   * Checks whether a change waits for its validator. Such a change reaches the pending changes when the
   * validator answers, a moment after the edit (every `numeric` cell has a validator), so
   * {@link PendingChanges#commit} and {@link PendingChanges#discard} return `false` meanwhile, and
   * {@link PendingChanges#commitAsync} waits. A pending value validated again after a
   * `'pendingChanges.bypass'` write to its cell counts too, until its validator answers.
   *
   * @since 20.0.0
   * @returns {boolean} `true` while a change waits for its validator.
   */
  hasPendingValidations(): boolean {
    // The plugin's own revalidations, then core's own list of the change sets that wait for their
    // validators, the one ColumnSorting's header sort waits on. A set leaves it in the step that writes it,
    // before the answer's `postAfterValidate`. A pass-through set goes to the data source and never reaches
    // the store, so it counts only when it writes a cell that holds a pending value: a commit made before it
    // lands would write the pending value and then the pass-through value over it.
    return this.#revalidations > 0 || this.hot._getWaitingChangeSets()
      .some(({ changes, source }) => source === undefined || !PASS_THROUGH_SOURCES.has(source) ||
        this.#writesPendingCell(changes));
  }

  /**
   * Checks whether a cell holds a pending value. A cell of a row or column inserted or removed during the
   * session is part of that row or column, so it answers `false`.
   *
   * @since 20.0.0
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @returns {boolean} `true` when the cell holds a pending value.
   */
  isCellChanged(row: number, column: number): boolean {
    const address = this.#toAddress(row, column);

    return address !== null && this.#store.has(address.physicalRow, address.prop) &&
      !this.#isStructureCell(address.physicalRow, address.prop);
  }

  /**
   * Returns how many cell metas the plugin lists as forced read-only. For the plugin's own tests.
   *
   * @private
   * @returns {number}
   */
  _countForcedCellMetas(): number {
    return this.#forcedRefs.size;
  }

  /**
   * Returns the value the data source holds for a cell, ignoring its pending value.
   *
   * With the Formulas plugin, formulas are calculated from the pending values, so:
   * - for a cell whose pending value is a formula, this returns the raw committed value (a committed formula as
   *   its text, not its result),
   * - for an unchanged formula cell, this returns the value calculated from the pending values.
   *
   * @since 20.0.0
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @returns {*} The committed value.
   */
  getCommittedDataAtCell(row: number, column: number): unknown {
    const address = this.#store.size === 0 ? null : this.#toAddress(row, column);

    if (address !== null && this.#holdsPendingFormula(address.physicalRow, address.prop)) {
      return this.#store.getCommitted(address.physicalRow, address.prop);
    }

    return this.hot._runWithoutValueOverlay(() => this.hot.getDataAtCell(row, column));
  }

  /**
   * Takes the removal mark off rows, so a commit keeps them. The edits a row held before it was marked are
   * pending again, and in `removed: 'hide'` the rows show again. A row that was inserted during the session and
   * then marked is an inserted row again. One call is one undo step.
   *
   * The "Restore row" item of the context menu does the same for the marked rows of the selection.
   *
   * @since 20.0.0
   * @param {number[]} rows Physical row indexes, as `getChanges().removedRows` lists them, so
   * `restoreRows(getChanges().removedRows)` restores every marked row.
   * @returns {boolean} `true` when at least one of the rows was marked.
   */
  restoreRows(rows: number[]): boolean {
    return this.#unmark('row', rows);
  }

  /**
   * Takes the removal mark off columns, so a commit keeps them. The edits a column held before it was marked are
   * pending again, and in `removed: 'hide'` the columns show again. A column that was inserted during the session
   * and then marked is an inserted column again. One call is one undo step.
   *
   * The "Restore column" item of the context menu does the same for the marked columns of the selection.
   *
   * @since 20.0.0
   * @param {number[]} columns Physical column indexes, as `getChanges().removedColumns` lists them.
   * @returns {boolean} `true` when at least one of the columns was marked.
   */
  restoreColumns(columns: number[]): boolean {
    return this.#unmark('column', columns);
  }

  /**
   * Reverts changed cells: each one shows its committed value again, and the rest of the session stays
   * pending. Nothing is written to your data, so `afterChange` does not fire. One call is one undo step: an
   * undo makes the values pending again.
   *
   * The cells are named by their physical row and their column property, the address
   * {@link PendingChanges#getChanges} reports in `cells`, so a sort, a filter or a moved row never makes the
   * call revert another record, and `discardCells(getChanges().cells.filter(...))` reverts the cells you pick.
   *
   * A cell is skipped when it holds no pending value, when its row or column does not exist, and when it
   * belongs to a row or column inserted or marked for removal during the session (listed in `insertedCells`,
   * or in no list): such a cell is part of its row or column, which {@link PendingChanges#discard}, a row or
   * column removal, or {@link PendingChanges#restoreRows} handles.
   *
   * The "Revert change" item of the context menu does the same for the changed cells of the selection.
   *
   * @since 20.0.0
   * @param {object[]} cells The cells, each as `{ physicalRow, prop }`. An entry of `getChanges().cells` works
   * as is.
   * @returns {boolean} `true` when at least one cell was reverted. `false` when none was, and while a change waits
   * for its validator (see {@link PendingChanges#hasPendingValidations}).
   */
  discardCells(cells: PendingCellAddress[]): boolean {
    return this.#revertCells(cells);
  }

  /**
   * Ends the session: drops the store and the flags, and opens a new session when `autoStart` is on.
   *
   * @param {number|null} [carried] The flag the rows and columns still in the data keep, into the next session:
   * `REMOVED` after a commit that could not remove them, `INSERTED` after a discard that could not (a filter or
   * TrimRows trims them, or an application vetoed the removal). `null` drops every flag.
   */
  #closeSession(carried: number | null = null) {
    this.#dropSessionImpact();
    this.#resetSession(carried);
    // A row or column carried over keeps the session open, also with `autoStart` off.
    this.#isActive = this.getSetting('autoStart') === true || this.#hasStructure();
  }

  /**
   * Commits the session: the gate, `beforeCommitChanges`, the flush, the removals, the re-apply, the events.
   * The flush and the events run in one `commitChanges` operation, so with UndoRedo the commit is one undo
   * step, which takes in every step the session recorded (`UndoRedo#_mergeStepGroup()`). The step carries
   * the committed change set as `changeSet`, unless the commit ran inside another operation (a `batch()`),
   * whose step it is then part of.
   *
   * @returns {boolean} `false` when nothing is pending, a pending cell is invalid, or `beforeCommitChanges`
   * returned `false`.
   */
  #commitStoredChanges(): boolean {
    if (this.#isAskingCommit) {
      warn('PendingChanges: commit() was called from a beforeCommitChanges listener, and did nothing. ' +
        'The commit that fired the hook is still running.');

      return false;
    }

    // Nothing pending, or nothing this commit can carry out: the only things left are rows or columns marked
    // for removal that a filter or TrimRows trims (an earlier commit carried them over). No hook fires.
    if (!this.hasChanges()) {
      return false;
    }

    if (!this.#hasCommittableChanges()) {
      this.#warnCarriedOver(REMOVED);

      return false;
    }

    const initialSet = this.getChanges();

    if (this.#refusesInvalidChanges(initialSet)) {
      return false;
    }

    const changeSet = this.#askBeforeCommit(initialSet);

    if (changeSet === null) {
      return false;
    }

    // One operation around the flush, the re-apply AND the events: a write a listener makes in reply (the
    // ColumnSummary refresh on `afterChange`) joins the commit's step, as it joins a plain edit's.
    return this.runOperation('commitChanges', () => {
      // Before anything changes: the session's steps become this operation's step when it is recorded.
      this.#getHistory()?._mergeStepGroup();

      const errors: unknown[] = [];
      const { written, plan } = this.#writeCommit(changeSet, errors);
      const changedData = this.#fireCommitEvents(changeSet, written, () => this.#reapplyAfterCommit(plan, errors));

      // Once the flush starts, a listener that throws does not stop the commit: the data source and the session
      // stay in step, the events fire, and the first error reaches the caller after them. Later errors are
      // dropped on purpose: `commit()` documents one error, and `AggregateError` would change what a caller
      // catches.
      if (errors.length > 0) {
        throw errors[0];
      }

      return changedData;
    }, { changeSet }, COMMIT_SOURCE);
  }

  /**
   * Fires `beforeCommitChanges` and answers with the change set to commit. A listener that changed what is
   * pending (a write, a revert, a restore) gets the commit checked again on what is pending now: the commit
   * carries that set, or is refused when nothing is left, a change waits for its validator or a pending cell
   * is invalid. Without that the flush wrote cells the gate never saw, and `afterCommitChanges` reported a set
   * the data did not hold. A `commit()` or a `discard()` made by a listener is refused while it runs.
   *
   * @param {object} changeSet The change set that passed the gate.
   * @returns {object|null} The change set to commit, `null` when the commit does not go ahead.
   */
  #askBeforeCommit(changeSet: PendingChangeSet): PendingChangeSet | null {
    const writes = this.#store.writes;
    const version = this.#structure?.version;
    let isAllowed = false;

    this.#isAskingCommit = true;

    try {
      isAllowed = this.hot.runHooks('beforeCommitChanges', changeSet) !== false;
    } finally {
      this.#isAskingCommit = false;
    }

    if (!isAllowed) {
      return null;
    }

    if (this.#store.writes === writes && this.#structure?.version === version) {
      return changeSet;
    }

    if (this.hasPendingValidations() || !this.hasChanges() || !this.#hasCommittableChanges()) {
      return null;
    }

    const currentSet = this.getChanges();

    return this.#refusesInvalidChanges(currentSet) ? null : currentSet;
  }

  /**
   * Writes a commit to the grid with one render: the flush, the removals and the end of the session. The
   * re-filter and the re-sort come after `afterChange` (`#reapplyAfterCommit()`), with a render of their own.
   *
   * @param {object} changeSet The change set being committed.
   * @param {Array} errors Collects the errors listeners throw once the flush starts.
   * @returns {{ written: object[], plan: object|null }} The cells written to the data source, and what to
   * re-apply once `afterChange` has fired.
   */
  #writeCommit(changeSet: PendingChangeSet, errors: unknown[]): CommitWrite {
    // Read before the commit ends the session.
    const hadStructure = this.#hasStructure();
    let commitWrite: CommitWrite = { written: [], plan: null };

    this.#structureRemovals = [];
    this.#committedRemovals = 0;
    // One render for the flush and the removals. Not `batch()`: listeners of the removal hooks run inside,
    // and `batch()` does not resume rendering when one of them throws.
    this.hot.suspendRender();

    try {
      commitWrite = this.#commitSession(changeSet, errors);

      // The values on screen stay as they were, so `renderMode: 'onChange'` would skip these cells. With
      // inserted or marked rows or columns the change set's indexes are stale after the removals, and nothing
      // needs marking: the end of the session rewrote the flag maps, and an index map update marks every cell.
      if (!hadStructure) {
        this.#markCellsChanged(changeSet);
      }

      this.hot.render();
    } finally {
      this.hot.resumeRender();
    }

    this.#warnCarriedOver(REMOVED);

    return commitWrite;
  }

  /**
   * Filters and sorts again after a commit, with one render, and keeps the selection on its records. It runs
   * after `afterChange`, so that call can name every written cell by the visual row it has: a row the
   * re-filter hides has none afterwards, and `afterChange` would have to leave its cell out. Nothing to
   * re-apply (no relevant column, the option off, an external data source) costs no render.
   *
   * @param {object|null} plan What to re-apply, from `#planReapply()`.
   * @param {Array} errors Collects the errors listeners throw.
   */
  #reapplyAfterCommit(plan: ReapplyPlan | null, errors: unknown[]) {
    if (plan === null) {
      return;
    }

    // Read here, not before the flush: an `afterChange` listener may have moved the selection.
    const selection = this.#captureSelection();

    this.hot.suspendRender();

    try {
      // Inside the operation, so with UndoRedo the re-filter and the re-sort join the commit step.
      collectError(errors, () => this.#runReapply(plan));
      collectError(errors, () => this.#restoreSelection(selection));
      this.hot.render();
    } finally {
      this.hot.resumeRender();
    }
  }

  /**
   * Announces a commit and fires its events, inside the commit's operation and after its render: `afterChange`
   * with the visual rows the written cells have before the re-filter and the re-sort, then the re-apply, then
   * `afterCommitChanges`.
   *
   * @param {object} changeSet The committed change set.
   * @param {object[]} written The cells written to the data source.
   * @param {Function} reapply Filters and sorts again; called once, also when an `afterChange` listener throws.
   * @returns {boolean} `true` when the commit changed the data.
   */
  #fireCommitEvents(changeSet: PendingChangeSet, written: PendingCellEntry[], reapply: () => void): boolean {
    // After the removals and before the re-apply: every written cell whose row was shown has its visual row.
    const changes = this.#toAfterChangeTuples(written);
    // What reached the data: the cells, the inserted rows and columns, and the removals that went ahead. A
    // marked row or column that is still there (an application vetoed its removal) is not counted.
    const committedCount = changeSet.cells.length + changeSet.insertedRows.length +
      changeSet.insertedColumns.length + this.#committedRemovals;

    // A row inserted and then marked is in no list of the change set, but its removal changed the data.
    const changedData = committedCount > 0 || this.#structureRemovals.length > 0;

    this.#structureRemovals = [];
    this.#announceSaved(committedCount);

    try {
      if (changes.length > 0) {
        // The listeners of the held changes heard these when they were made.
        this.hot._reportHeldChanges(changes, COMMIT_SOURCE);
      }
    } finally {
      reapply();
    }

    // Fired also when nothing was committed: `beforeCommitChanges` fired, and a listener that started
    // something there (a spinner) ends it here.
    this.hot.runHooks('afterCommitChanges', changeSet);

    return changedData;
  }

  /**
   * The work of a discard: the rows and columns the session inserted are removed, the session ends (the marks
   * and the pending values go), and the selection is put back on its records. Everything that changes the grid
   * is here, so the caller decides whether it is recorded.
   */
  #discardSession() {
    const removes = this.#hasFlagged(INSERTED);
    const selection = removes ? this.#captureSelection() : null;

    if (removes) {
      // The ones inserted and then marked too. Their cells leave the store with them.
      this.#runSyncingPeers(() => this.#removeFlagged(INSERTED, DISCARD_SOURCE));
    }

    // After the removals, so the physical rows are the ones the grid has now, and before the close empties the
    // store. The formula engine holds the pending values (Formulas wrote each edit), and nothing but this
    // tells it they are gone.
    const engineChanges = this.#toCommittedEngineChanges();

    // An inserted row or column no removal reached (a filter or TrimRows trims it, or an application vetoed the
    // removal) stays flagged, so the next discard can still remove it. Its mark, if it had one, goes.
    this.#closeSession(INSERTED);
    // After the close, so the dependents the engine write validates, and any listener, read committed values.
    this.#writeCellsToFormulaEngine(engineChanges);

    if (selection !== null) {
      this.#restoreSelection(selection);
    }
  }

  /**
   * The work of a commit, inside its operation: the flush, the removal of the marked rows and columns, the end
   * of the session, and the selection put back on its records after a removal. A listener that throws in one of
   * these steps does not skip the rest: its error is collected, and a cell whose write threw keeps its committed
   * value and is left out of the cells written.
   *
   * @param {object} changeSet The change set being committed.
   * @param {Array} errors Collects the errors listeners throw.
   * @returns {{ written: object[], plan: object|null }} The cells written to the data source, and the re-apply
   * planned for after `afterChange`.
   */
  #commitSession(changeSet: PendingChangeSet, errors: unknown[]): CommitWrite {
    const toWrite = this.#store.entries().filter(({ physicalRow, prop }) => !this.#isMarkedCell(physicalRow, prop));
    // Before the flush and the removals: a column removal renumbers the props the plan reads.
    const plan = this.#planReapply(changeSet, toWrite);
    const removes = this.#hasFlagged(REMOVED);
    const selection = removes ? this.#captureSelection() : null;

    // With the overlay in force the writes would go straight back into the store. Before any removal, so the
    // store's physical keys are still valid.
    const written: PendingCellEntry[] = [];

    this.hot._runWithoutValueOverlay(() => {
      toWrite.forEach((entry) => {
        if (collectError(errors, () => this.#writeSourceCell(entry.physicalRow, entry.prop, entry.newValue))) {
          written.push(entry);
        }
      });
      // The flushed cells hold their pending value in the data source now: their committed text is no longer
      // held outside the engine, so the removal below must not rewrite it over the flushed value.
      this.#isFlushed = true;

      // Still past the pending layer: the formula text the engine rewrites for the removal must reach the data
      // source. The store holds the flushed cells until the session closes, so with the layer in force such a
      // cell would take the rewritten text as a pending value and lose it at the close.
      if (removes) {
        collectError(errors, () => this.#removeFlagged(REMOVED, COMMIT_SOURCE));
      }

      this.#isFlushed = false;
    });

    // Before `afterChange` and the re-apply, so a write a listener of either makes lands in the next session,
    // not in the store this clears. A mark no removal reached stays.
    this.#closeSession(REMOVED);

    if (selection !== null) {
      collectError(errors, () => this.#restoreSelection(selection));
    }

    return { written, plan };
  }

  /**
   * The store's cells as the formula engine must read them once the session is gone: from the pending value
   * back to the committed one, the raw value the data source holds (a formula as its text).
   *
   * @returns {Array[]} The cells as `[physicalRow, prop, pendingValue, committedValue]`.
   */
  #toCommittedEngineChanges(): EngineCellChange[] {
    return this.#toEngineChanges(({ oldValue, newValue }) => [newValue, oldValue]);
  }

  /**
   * Lists the store's cells for the formula engine. A cell whose column is an accessor function is left out:
   * no engine cell is addressed by one.
   *
   * @param {Function} toValues Returns `[valueBefore, valueNow]` for a stored cell.
   * @param {object|null} [formulas] The Formulas plugin to build for, the enabled one by default.
   * @returns {Array[]} The cells as `[physicalRow, prop, valueBefore, valueNow]`.
   */
  #toEngineChanges(
    toValues: (entry: PendingCellEntry) => [unknown, unknown],
    formulas: FormulaEngineView | null = this.#getFormulaEngine(),
  ): EngineCellChange[] {
    const changes: EngineCellChange[] = [];

    // Nothing to build without an engine: a discard of thousands of cells then costs nothing here.
    if (formulas === null) {
      return changes;
    }

    this.#store.entries().forEach((entry) => {
      if (typeof entry.prop !== 'function') {
        changes.push([entry.physicalRow, entry.prop, ...toValues(entry)]);
      }
    });

    return changes;
  }

  /**
   * Tells the formula engine what the grid shows now for cells whose value changed without a data write: the
   * cells of a session that ended go back to their committed values. One call, so the engine recalculates
   * once. Without the Formulas plugin it does nothing.
   *
   * @param {Array[]} changes The cells as `[physicalRow, prop, valueBefore, valueNow]`, raw values.
   */
  #writeCellsToFormulaEngine(changes: EngineCellChange[]) {
    if (changes.length > 0) {
      this.#getFormulaEngine()?._writeCellsToEngine(changes);
    }
  }

  /**
   * Tells whether the pending value of a cell is a formula, with the Formulas plugin on. A read of such a cell,
   * even past the pending layer, ends in the formula engine, which holds the pending formula and answers with
   * its result, so the committed value has to come from the store: the raw value the data source holds. A
   * pending plain value needs none of this, also over a committed formula: the engine holds a value there, and
   * the Formulas plugin then hands the read to the data source.
   *
   * @param {number} physicalRow The physical row index.
   * @param {string|number|Function} prop The column property.
   * @returns {boolean}
   */
  #holdsPendingFormula(physicalRow: number, prop: CellProp): boolean {
    return this.#store.has(physicalRow, prop) && this.#getFormulaEngine() !== null &&
      isFormulaText(this.#store.get(physicalRow, prop));
  }

  /**
   * Tells whether formula text written back now was rewritten for a physical change of the rows or columns:
   * the listeners of such a change run, or the plugin itself removes rows or columns (its hooks are gone while
   * `disablePlugin()` does). A cell move rewrites references too, and those stay pending with the moved values.
   *
   * @returns {boolean}
   */
  #isStructureWriteBack(): boolean {
    return this.#structureWriteBack || this.#isRemovingStructure ||
      this.#getFormulaEngine()?._isWritingPeerRewrites() === true;
  }

  /**
   * Lists the committed formula text of the cells that show a pending value: the engine holds the pending value
   * there, so a row or column change cannot rewrite that text in the engine. A cell whose column is an accessor
   * function is left out, as no engine cell is addressed by one.
   *
   * @returns {Array[]} The cells as `[physicalRow, prop, committedFormula]`.
   */
  #listCommittedFormulas(): HeldFormulaText[] {
    const cells: HeldFormulaText[] = [];

    if (!this.#isActive || this.#isFlushed) {
      return cells;
    }

    this.#store.entries().forEach(({ physicalRow, prop, oldValue }) => {
      if (typeof prop !== 'function' && typeof oldValue === 'string' && isFormulaText(oldValue)) {
        cells.push([physicalRow, prop, oldValue]);
      }
    });

    return cells;
  }

  /**
   * Takes the committed formula text a row or column change rewrote: into the store, as the cell's committed
   * value, and into the data source, past the pending layer, the way the Formulas plugin writes the text of the
   * cells nobody holds. Written raw, so the engine, which shows the pending value, is not told.
   *
   * @param {Array[]} cells The cells as `[physicalRow, prop, rewrittenFormula]`.
   */
  #rewriteCommittedFormulas(cells: HeldFormulaText[]) {
    this.hot._runWithoutValueOverlay(() => {
      cells.forEach(([physicalRow, prop, formula]) => {
        this.#writeSourceCell(physicalRow, prop, formula);
        this.#store.rebase(physicalRow, prop, formula);
      });
    });
    // A pending value equal to the rewritten text leaves nothing pending.
    this.#syncStepGroup();
  }

  /**
   * Runs a removal of the session's own rows or columns that no undo step records (a discard, a disable) so
   * that the other grids on the formula engine still get the formulas it rewrote in their sheets.
   *
   * @param {Function} callback The removal.
   */
  #runSyncingPeers(callback: () => void) {
    const formulas = this.#getFormulaEngine();

    if (formulas === null) {
      callback();
    } else {
      formulas._runSyncingPeers(callback);
    }
  }

  /**
   * Notes a cell whose value in the formula engine is about to differ from what the grid shows.
   *
   * @param {number} physicalRow The physical row index.
   * @param {string|number|Function} prop The column property.
   */
  #noteEngineStaleCell(physicalRow: number, prop: CellProp) {
    if (typeof prop !== 'function' && this.#getFormulaEngine() !== null) {
      this.#engineStaleCells.push({ physicalRow, prop });
    }
  }

  /**
   * Writes what the grid shows now into the formula engine, for every noted cell, in one engine batch. The
   * value is read here, not when the cell was noted, and written to the same address: whatever happened to the
   * cell in between, the engine ends up holding what the grid shows there.
   */
  #syncFormulaEngine() {
    if (this.#engineStaleCells.length === 0) {
      return;
    }

    const cells = this.#engineStaleCells;
    const dataSource = this.hot._getDataSource();
    const rowCount = this.hot.countSourceRows();
    const seen = new Set<string>();
    const changes: EngineCellChange[] = [];

    this.#engineStaleCells = [];
    cells.forEach(({ physicalRow, prop }) => {
      const key = `${physicalRow}:${typeof prop}:${prop}`;

      if (physicalRow < rowCount && !seen.has(key)) {
        seen.add(key);
        // Through the pending layer: the pending value of a cell the session holds, the committed one otherwise.
        changes.push([physicalRow, prop, null, dataSource.getRawAtCellByProp(physicalRow, prop)]);
      }
    });

    this.#writeCellsToFormulaEngine(changes);
  }

  /**
   * Returns the Formulas plugin while it calculates this grid's cells. `enabled`, not `isEnabled()`: a license
   * key can leave the setting on and the plugin off.
   *
   * @returns {object|null}
   */
  #getFormulaEngine(): FormulaEngineView | null {
    const formulas = this.#getFormulasPlugin();

    return formulas?.enabled === true ? formulas : null;
  }

  /**
   * Returns the Formulas plugin instance, enabled or not, or `undefined` when it is not registered.
   *
   * @returns {object|undefined}
   */
  #getFormulasPlugin(): FormulaEngineView | undefined {
    return this.hot.getPlugin('formulas');
  }

  /**
   * Announces how many changes a commit saved: the changed cells, the inserted rows and columns, and the rows
   * and columns it removed. The values of an inserted row or column are part of it, not changes of their own.
   * A commit that saved nothing announces nothing.
   *
   * Before `afterChange`, so a listener that announces its own result (an app's toast) comes later and takes
   * the live region: `announce()` writes 100 ms after the call and a newer polite call within that time cancels
   * the pending write, so "N changes saved" is then REPLACED, never read before it.
   *
   * @param {number} count The number of changes that reached the data.
   */
  #announceSaved(count: number) {
    if (count === 0) {
      return;
    }

    this.#announce(count === 1
      ? this.hot.getTranslatedPhrase(PENDING_CHANGES_ANNOUNCE_SAVED_ONE)
      : this.hot.getTranslatedPhrase(PENDING_CHANGES_ANNOUNCE_SAVED_MANY, { count }));
  }

  /**
   * Checks whether a commit would change anything: a stored cell to write, an inserted row or column to keep,
   * or a marked row or column `alter()` can reach (one with a visual index).
   *
   * @returns {boolean}
   */
  #hasCommittableChanges(): boolean {
    const structure = this.#structure;

    if (this.#store.size > 0 || structure === null || structure.hasAny(INSERTED)) {
      return true;
    }

    return structure.indexesWith('row', REMOVED).some(physicalRow => this.hot.toVisualRow(physicalRow) !== null) ||
      structure.indexesWith('column', REMOVED)
        .some(physicalColumn => this.hot.toVisualColumn(physicalColumn) !== null);
  }

  /**
   * Warns once per grid when a commit left marked rows or columns in the data, or a discard left inserted ones:
   * a filter or TrimRows trims them, so `alter()` could not reach them, or an application vetoed their removal.
   * They keep their flag in the next session.
   *
   * @param {number} flag `REMOVED` after a commit, `INSERTED` after a discard.
   */
  #warnCarriedOver(flag: number) {
    if (!this.#hasFlagged(flag)) {
      return;
    }

    if (flag === REMOVED) {
      warnOnce(this.hot, 'pendingChanges.carriedOverMarks',
        'PendingChanges: some rows or columns marked for removal were not removed (filtered out, trimmed, or ' +
        'kept by a beforeRemoveRow or beforeRemoveCol listener). They stay marked: show them and commit again.');
    } else {
      warnOnce(this.hot, 'pendingChanges.carriedOverInserts',
        'PendingChanges: some inserted rows or columns were not removed by the discard (filtered out, trimmed, ' +
        'or kept by a beforeRemoveRow or beforeRemoveCol listener). They stay new: show them and discard again.');
    }
  }

  /**
   * Counts the rows or columns a removal of the running commit is about to take that the change set lists as
   * removed: the ones marked and not inserted in the session.
   *
   * @param {string} axis `'row'` or `'column'`.
   * @param {number[]} physicalIndexes The physical indexes about to be removed.
   */
  #countCommittedRemovals(axis: StructureAxis, physicalIndexes: number[]) {
    const structure = this.#structure;

    if (structure !== null) {
      this.#committedRemovals += physicalIndexes
        .filter(physicalIndex => structure.flagsOf(axis, physicalIndex) === REMOVED).length;
    }
  }

  /**
   * Checks whether any row or column carries a flag.
   *
   * @param {number} flag `INSERTED` or `REMOVED`.
   * @returns {boolean}
   */
  #hasFlagged(flag: number): boolean {
    return this.#structure?.hasAny(flag) === true;
  }

  /**
   * Removes the rows, then the columns, that carry `flag`, through `alter()` by their visual runs. A record
   * with no visual index (trimmed) cannot be removed that way and is left; the caller decides what that means.
   * Rows first: a row removal moves no column.
   *
   * @param {number} flag `REMOVED` for a commit, `INSERTED` for a discard.
   * @param {string} source `COMMIT_SOURCE` or `DISCARD_SOURCE`.
   */
  #removeFlagged(flag: number, source: string) {
    const axes: StructureAxis[] = ['row', 'column'];

    axes.forEach((axis) => {
      const visualIndexes = (this.#structure?.indexesWith(axis, flag) ?? [])
        .map(physicalIndex => (axis === 'row'
          ? this.hot.toVisualRow(physicalIndex)
          : this.hot.toVisualColumn(physicalIndex)))
        .filter((visualIndex): visualIndex is number => visualIndex !== null)
        .sort((a, b) => a - b);

      if (visualIndexes.length > 0) {
        this.#isRemovingStructure = true;

        try {
          this.hot.alter(axis === 'row' ? 'remove_row' : 'remove_col', toVisualRuns(visualIndexes), 1, source);
        } finally {
          this.#isRemovingStructure = false;
        }
      }
    });
  }

  /**
   * Follows a physical index through the removals of the running commit or discard, in order.
   *
   * @param {string} axis `'row'` or `'column'`.
   * @param {number} physicalIndex The index before the removals.
   * @returns {number|null} The index after them, or `null` when one of them took it.
   */
  #renumber(axis: StructureAxis, physicalIndex: number): number | null {
    let index: number | null = physicalIndex;

    this.#structureRemovals.forEach(({ axis: removalAxis, physicalIndexes }) => {
      if (index === null || removalAxis !== axis) {
        return;
      }

      const lower = countLowerIndexes(physicalIndexes, index);

      index = physicalIndexes[lower] === index ? null : index - lower;
    });

    return index;
  }

  /**
   * Saves an open editor before a commit, the way an outside click does, so the value the user is typing is
   * part of the commit (AG Grid's `commitBatchEdit`). Only while a session is open: with none, the save would
   * write the data source. An editor already saving (waiting for its validator) is left to finish:
   * `BaseEditor#finishEditing()` returns at once while it waits.
   */
  #saveOpenEditor() {
    if (this.#isActive && this.hot.getActiveEditor()?.isOpened()) {
      this.hot._getEditorManager().closeEditorAndSaveChanges();
    }
  }

  /**
   * Closes an open editor without saving it, for a discard that goes ahead (AG Grid's `cancelBatchEdit`).
   */
  #cancelOpenEditor() {
    // An editor waiting for its validator never gets here: `discard()` refuses while a change is in flight.
    if (this.hot.getActiveEditor()?.isOpened()) {
      this.hot._getEditorManager().closeEditorAndRestoreOriginalValue(false);
    }
  }

  /**
   * Writes a stored value to the data source as it is, and records the write in the open undo step.
   * `setDataAtCell()` already ran the column's `valueSetter` before the value reached the store, so the
   * write skips `setSourceDataAtCell()`, which would run the setter (and the `sourceDataValidator`, which
   * an edit never runs) once more. It skips `modifySourceData` too: `setSourceDataAtCell()` ran it before the
   * value reached the store, and `setDataAtCell()` never runs it, so a grid with the plugin runs it as often as
   * one without. Runs with the overlay suspended, so both reads see the data source.
   *
   * @param {number} physicalRow The physical row index.
   * @param {string|number|Function} prop The column property.
   * @param {*} value The stored value.
   */
  #writeSourceCell(physicalRow: number, prop: CellProp, value: unknown) {
    const dataSource = this.hot._getDataSource();
    const rawOldValue = dataSource.getRawAtCellByProp(physicalRow, prop);
    const oldValue = detachValue(rawOldValue);

    // `byProp`: a numeric prop names the property, the form the undo journal records and replays.
    dataSource.setAtCell(physicalRow, prop, value, true, undefined, false);

    const rawNewValue = dataSource.getRawAtCellByProp(physicalRow, prop);

    if (rawNewValue !== rawOldValue) {
      recordCellChange(this.hot._getOperationScope(), {
        physicalRow,
        prop,
        oldValue,
        newValue: detachValue(rawNewValue),
      });
    }
  }

  /**
   * Turns the cells a commit wrote into `afterChange` tuples `[visualRow, prop, oldValue, newValue]`, one per
   * cell, with the prop a plain `setDataAtCell()` reports. Called after the commit's removals and before
   * its re-filter and re-sort: each cell's physical row and numeric prop is followed through the removals
   * first, so the tuple names the row and column the cell has when `afterChange` fires. A cell whose record
   * has no visual row (trimmed before the commit) is left out; `afterCommitChanges` lists it.
   *
   * @param {object[]} cells The stored cells.
   * @returns {Array}
   */
  #toAfterChangeTuples(cells: PendingCellEntry[]): CellChange[] {
    const columnsMove = this.hot.isColumnModificationAllowed();

    return cells.reduce<CellChange[]>((changes, cell) => {
      const physicalRow = this.#renumber('row', cell.physicalRow);
      const prop = typeof cell.prop === 'number' && columnsMove ? this.#renumber('column', cell.prop) : cell.prop;
      const visualRow = physicalRow === null ? null : this.hot.toVisualRow(physicalRow);

      if (visualRow !== null && prop !== null) {
        changes.push([visualRow, prop, cell.oldValue, cell.newValue] as CellChange);
      }

      return changes;
    }, []);
  }

  /**
   * Builds the tuples the listeners of the held changes get for cells whose pending value is given up: the
   * cell goes from its pending value back to the committed one. A cell with no visual row is left out, as
   * `afterChange` leaves it out.
   *
   * @param {object[]} cells The cells, with `oldValue` as the committed value and `newValue` as the pending one.
   * @returns {Array}
   */
  #toGivenUpTuples(
    cells: ShownValueChange[]
  ): CellChange[] {
    return cells.reduce<CellChange[]>((changes, { physicalRow, prop, oldValue, newValue }) => {
      const visualRow = this.hot.toVisualRow(physicalRow);

      if (visualRow !== null) {
        changes.push([visualRow, prop, newValue, oldValue]);
      }

      return changes;
    }, []);
  }

  /**
   * Checks whether a change set writes a cell the store holds. The changes carry visual rows and the props
   * `setDataAtCell()` resolved; the store keys a numeric string of an array row as its index
   * (`toOverlayProp()`).
   *
   * @param {Array} changes The changes, `[visualRow, prop, oldValue, newValue]`.
   * @returns {boolean}
   */
  #writesPendingCell(changes: CellChange[]): boolean {
    if (this.#store.size === 0) {
      return false;
    }

    const dataSource = this.hot._getDataSource();

    return changes.some(([row, prop]) => {
      const physicalRow = this.hot.toPhysicalRow(row);

      return physicalRow !== null &&
        this.#store.has(physicalRow, toOverlayProp(prop as CellProp, dataSource.modifyRowData(physicalRow)));
    });
  }

  /**
   * Checks whether any row or column is inserted or marked. Costs nothing, so the per-cell paths ask it.
   *
   * @returns {boolean}
   */
  #hasStructure(): boolean {
    return this.#structure !== null && !this.#structure.isEmpty;
  }

  /**
   * Returns the structure of the session, or an empty one while the plugin is disabled.
   *
   * @returns {object}
   */
  #readStructure(): Readonly<StructureSnapshot> {
    return this.#structure === null ? EMPTY_STRUCTURE : this.#structure.read();
  }

  /**
   * Checks whether a cell belongs to a row or column the session inserted or marked: such a cell is part of
   * that row or column, not a change of its own. A numeric prop names a physical column only where a column
   * can be inserted or removed at all (array rows with no `columns` option).
   *
   * @param {number} physicalRow The physical row.
   * @param {string|number|Function} prop The column property.
   * @returns {boolean}
   */
  #isStructureCell(physicalRow: number, prop: CellProp): boolean {
    const structure = this.#structure;

    if (structure === null || structure.isEmpty) {
      return false;
    }

    return structure.flagsOf('row', physicalRow) !== 0 ||
      (typeof prop === 'number' && this.hot.isColumnModificationAllowed() && structure.flagsOf('column', prop) !== 0);
  }

  /**
   * Tells what a visual cell or header belongs to: a row or column marked for removal (`'removed'`; drawn only
   * in `'strike'`, because `'hide'` paints no such cell), an inserted row (`'newRow'`), an inserted column
   * (`'newColumn'`), or nothing (`null`). A mark wins over an insert, and a row over a column. A negative index
   * (a header) names no row or column.
   *
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @returns {string|null}
   */
  #structureKindOf(row: number, column: number): StructureKind | null {
    const structure = this.#structure;

    if (structure === null || structure.isEmpty) {
      return null;
    }

    const physicalRow = row >= 0 ? this.hot.toPhysicalRow(row) : null;
    const physicalColumn = column >= 0 ? this.hot.toPhysicalColumn(column) : null;
    const rowFlags = physicalRow === null ? 0 : structure.flagsOf('row', physicalRow);
    const columnFlags = physicalColumn === null ? 0 : structure.flagsOf('column', physicalColumn);

    if (hasFlag(rowFlags, REMOVED) || hasFlag(columnFlags, REMOVED)) {
      return 'removed';
    }

    if (hasFlag(rowFlags, INSERTED)) {
      return 'newRow';
    }

    return hasFlag(columnFlags, INSERTED) ? 'newColumn' : null;
  }

  /**
   * Checks whether a cell carries the marker of its inserted row or column: there is no header to carry it,
   * and the cell is the first one rendered in that row or column.
   *
   * @param {string} kind What the cell belongs to.
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @returns {boolean}
   */
  #carriesStructureMarker(kind: StructureKind, row: number, column: number): boolean {
    if (kind === 'newRow') {
      return !this.hot.hasRowHeaders() && this.hot.columnIndexMapper.getRenderableFromVisualIndex(column) === 0;
    }

    return kind === 'newColumn' && !this.hot.hasColHeaders() &&
      this.hot.rowIndexMapper.getRenderableFromVisualIndex(row) === 0;
  }

  /**
   * Checks whether a cell is in a row or a column marked for removal: its value is not committed.
   *
   * @param {number} physicalRow The physical row.
   * @param {string|number|Function} prop The column property.
   * @returns {boolean}
   */
  #isMarkedCell(physicalRow: number, prop: CellProp): boolean {
    const structure = this.#structure;

    if (structure === null || structure.isEmpty) {
      return false;
    }

    return hasFlag(structure.flagsOf('row', physicalRow), REMOVED) ||
      (typeof prop === 'number' && this.hot.isColumnModificationAllowed() &&
        hasFlag(structure.flagsOf('column', prop), REMOVED));
  }

  /**
   * Returns the stored cells of one kind: `'changed'` for a cell that existed before the session, `'inserted'`
   * for a value entered into a row or column the session inserted. A cell of a marked row or column is of
   * neither kind.
   *
   * @param {string} kind `'changed'` or `'inserted'`.
   * @returns {object[]}
   */
  #entriesOfKind(kind: 'changed' | 'inserted'): PendingCellEntry[] {
    return this.#store.entries().filter(({ physicalRow, prop }) => {
      if (!this.#isStructureCell(physicalRow, prop)) {
        return kind === 'changed';
      }

      return kind === 'inserted' && !this.#isMarkedCell(physicalRow, prop);
    });
  }

  /**
   * Fires `afterUpdateChanges` when what is pending differs from what it last reported: a cell added, dropped or
   * changed (its pending or committed value, or its physical index), the lists of inserted and marked rows and
   * columns, or the number of flagged ones. A change taken back before this runs (inside the same operation) reports nothing. Inside
   * an operation it waits: the operation's settle checks once for all of it.
   */
  #reportChanges() {
    // Also a suppressed pass (a load, a settings update) that runs inside an operation: its settle reports.
    if (this.hot._getOperationScope().isOpen()) {
      return;
    }

    if (this.#isStartOwed) {
      this.#isStartOwed = false;

      if (this.#store.size > 0) {
        this.#notifyStarted();
      }
    }

    const cellsChanged = this.#store.takeChanged();
    const structure = this.#readStructure();
    const flagged = this.#structure?.flaggedCount ?? 0;
    const structureChanged = flagged !== this.#reportedFlagged || !isSameStructure(structure, this.#reportedStructure);

    this.#reportedStructure = structure;
    this.#reportedFlagged = flagged;

    if ((cellsChanged || structureChanged) && this.hot.hasHook(CHANGES_UPDATE_HOOK)) {
      this.hot.runHooks(CHANGES_UPDATE_HOOK, this.#summarizeChanges(structure, this.hasChanges()));
    }
  }

  /**
   * Counts the pending changes without building the change set: `getChanges()` copies every cell and reads its
   * validity, so its cost grows with the session, on every operation. With no inserted or marked row or column
   * the counts cost nothing; otherwise one pass over the stored cells' addresses.
   *
   * @param {object} structure The structure of the session.
   * @param {boolean} hasChanges What `hasChanges()` answers.
   * @returns {object}
   */
  #summarizeChanges(structure: Readonly<StructureSnapshot>, hasChanges: boolean): PendingChangesSummary {
    let cells = this.#store.size;
    let insertedCells = 0;

    if (!structure.isEmpty) {
      cells = 0;
      this.#store.forEachAddress((physicalRow, prop) => {
        if (!this.#isStructureCell(physicalRow, prop)) {
          cells += 1;

        } else if (!this.#isMarkedCell(physicalRow, prop)) {
          insertedCells += 1;
        }
      });
    }

    const insertedRows = structure.insertedRows.length;
    const removedRows = structure.removedRows.length;
    const insertedColumns = structure.insertedColumns.length;
    const removedColumns = structure.removedColumns.length;

    return {
      hasChanges,
      total: cells + insertedRows + removedRows + insertedColumns + removedColumns,
      cells,
      insertedCells,
      insertedRows,
      removedRows,
      insertedColumns,
      removedColumns,
    };
  }

  /**
   * Checks for `afterUpdateChanges` at the end of the task, once: a change made outside any operation that no
   * caller checks itself (a restore of the flag maps after a settings update, a formula text another grid's
   * change rewrote).
   */
  #queueChangeCheck() {
    if (this.#isChangeCheckQueued) {
      return;
    }

    this.#isChangeCheckQueued = true;
    this.hot._registerMicrotask(() => {
      this.#isChangeCheckQueued = false;
      this.#reportChanges();
    });
  }

  /**
   * Fires `afterStartChanges` on the first change of the session, a cell or a row or column.
   */
  #notifyStarted() {
    if (!this.#hasStarted) {
      this.#hasStarted = true;
      this.hot.runHooks('afterStartChanges');
    }
  }

  /**
   * Checks whether an insert or a removal joins the session.
   *
   * @param {string} [source] The change source.
   * @returns {boolean}
   */
  #holdsStructure(source?: string): boolean {
    return this.#isActive && (source === undefined || !STRUCTURE_PASS_THROUGH_SOURCES.has(source));
  }

  /**
   * Flags the rows or columns an insert created during the session, except the fillers the `min*` options
   * append. Runs inside the insert's operation, so UndoRedo records the flag in the insert's step.
   *
   * @param {string} axis `'row'` or `'column'`.
   * @param {number|null} firstPhysicalIndex The physical index of the first created row or column.
   * @param {number} amount The number of created rows or columns.
   * @param {string} [source] The change source.
   */
  #flagInserted(axis: StructureAxis, firstPhysicalIndex: number | null, amount: number, source?: string) {
    if (this.#structure === null || firstPhysicalIndex === null || amount <= 0 || !this.#holdsStructure(source)) {
      return;
    }

    const physicalIndexes: number[] = [];

    for (let physicalIndex = firstPhysicalIndex; physicalIndex < firstPhysicalIndex + amount; physicalIndex++) {
      const isFiller = axis === 'row'
        ? this.hot._isTrailingFillerRow(physicalIndex)
        : this.hot._isTrailingFillerColumn(physicalIndex);

      if (!isFiller) {
        physicalIndexes.push(physicalIndex);
      }
    }

    if (physicalIndexes.length > 0) {
      this.#beginStepGroup();
      // No repaint of the plugin's own: the insert paints its rows or columns itself.
      this.#structure.addFlag(axis, physicalIndexes, INSERTED, false);
      this.#noteRecords(axis, physicalIndexes);
      this.#describePendingStep();
      this.#notifyStarted();
    }
  }

  /**
   * Marks rows or columns for removal, hides them in `'hide'`, closes an editor open on one of them without
   * saving (as a real removal does) and asks for a repaint of every cell, which the removal's own closing
   * render makes.
   *
   * @param {string} axis `'row'` or `'column'`.
   * @param {number[]} physicalIndexes The physical indexes.
   */
  #mark(axis: StructureAxis, physicalIndexes: number[]) {
    this.#beginStepGroup();
    this.#structure?.addFlag(axis, physicalIndexes, REMOVED, this.#removedMode === 'hide');
    this.#noteRecords(axis, physicalIndexes);
    this.#syncCellMetaListener();
    this.#closeEditorOnMarked();
    this.#notifyStarted();
    this.#refreshMarkedMeta(false);
  }

  /**
   * Takes the removal mark off rows or columns in one operation, so one undo marks them again. The step joins
   * the session's step group while something stays pending; with nothing left the group closes after it, as
   * after the last pending edit undone. A carried mark the call takes off is forgotten by the carried list too,
   * so a later restore UndoRedo makes does not put it back.
   *
   * @param {string} axis `'row'` or `'column'`.
   * @param {number[]} physicalIndexes The physical indexes.
   * @returns {boolean} `true` when a mark was taken off.
   */
  #unmark(axis: StructureAxis, physicalIndexes: number[]): boolean {
    const structure = this.#structure;

    if (!this.enabled || structure === null || !Array.isArray(physicalIndexes) || !structure.hasAny(REMOVED)) {
      return false;
    }

    return this.runOperation('restoreStructure', () => {
      const restored = structure.removeFlag(axis, physicalIndexes, REMOVED);

      if (restored.length === 0) {
        return false;
      }

      this.#carried?.removeFlag(axis, restored, REMOVED);
      this.#syncStepGroup();
      this.#refreshMarkedMeta();

      return true;
    });
  }

  /**
   * Checks whether a cell holds a pending value of its own that `discardCells()` can revert: not a cell of an
   * inserted or marked row or column.
   *
   * @param {number} physicalRow The physical row index.
   * @param {string|number|Function} prop The column property.
   * @returns {boolean}
   */
  #isRevertible(physicalRow: number, prop: CellProp): boolean {
    return this.#isActive && this.#store.has(physicalRow, prop) && !this.#isStructureCell(physicalRow, prop);
  }

  /**
   * Picks the cells `discardCells()` reverts: well-formed, pending, not part of an inserted or marked row or
   * column, each once.
   *
   * @param {object[]} cells The cells asked for.
   * @returns {object[]}
   */
  #toRevertibleCells(cells: PendingCellAddress[]): PendingCellAddress[] {
    const picked = new Map<number, Set<CellProp>>();
    const result: PendingCellAddress[] = [];

    cells.forEach((cell) => {
      if (!isPlainObject(cell) || !Number.isInteger(cell.physicalRow) || cell.physicalRow < 0) {
        return;
      }

      const prop = this.#toStoreProp(cell.physicalRow, cell.prop);
      const props = picked.get(cell.physicalRow) ?? new Set<CellProp>();

      if (props.has(prop) || !this.#isRevertible(cell.physicalRow, prop)) {
        return;
      }

      props.add(prop);
      picked.set(cell.physicalRow, props);
      result.push({ physicalRow: cell.physicalRow, prop });
    });

    return result;
  }

  /**
   * Reverts the pending value of cells (`discardCells()`, the "Revert change" menu entry). The store entries
   * are deleted directly, never by writing the committed value back: `setDataAtCell()` would run the column's
   * `valueSetter` on a value that already passed it, and the validators and `beforeChange` on a value nobody
   * typed. What the session does when a pending value disappears without a write is done here: the deletion is
   * journaled as a write the overlay took (held before, not after), so an undo puts the value back through
   * `restoreCell()` and a redo takes it out again; the step group follows (`#syncStepGroup()`); the formula
   * engine gets the committed values in one batch; the cells and their declared dependents are marked for
   * `renderMode: 'onChange'`; a cell whose pending value was invalid is validated again on its committed value.
   *
   * @param {object[]} cells The cells asked for.
   * @returns {boolean} `true` when at least one cell was reverted.
   */
  #revertCells(cells: PendingCellAddress[]): boolean {
    if (!this.enabled || !this.#isActive || this.#store.size === 0 || !Array.isArray(cells) ||
        this.hasPendingValidations()) {
      return false;
    }

    const targets = this.#toRevertibleCells(cells);

    if (targets.length === 0) {
      return false;
    }

    return this.runOperation('discardCells', () => {
      const scope = this.hot._getOperationScope();
      const engineChanges: EngineCellChange[] = [];
      const invalid: PendingCellAddress[] = [];
      const givenUp: ShownValueChange[] = [];
      const hasEngine = this.#getFormulaEngine() !== null;

      targets.forEach(({ physicalRow, prop }) => {
        const pending = this.#store.get(physicalRow, prop);
        const committed = this.#store.getCommitted(physicalRow, prop);

        givenUp.push({ physicalRow, prop, oldValue: committed, newValue: pending });

        if (!this.#isEntryValid({ physicalRow, prop, oldValue: committed, newValue: pending })) {
          invalid.push({ physicalRow, prop });
        }

        this.#store.delete(physicalRow, prop);
        recordCellChange(scope, {
          physicalRow,
          prop,
          oldValue: detachValue(pending),
          newValue: detachValue(committed),
          overlay: getOverlayCellState(true, false),
        });

        if (typeof prop !== 'function' && hasEngine) {
          engineChanges.push([physicalRow, prop, pending, committed]);
        }
      });

      // After the deletion: with nothing pending the group closes, with the revert as its last step.
      this.#syncStepGroup();
      // After the store lost the cells, so the dependents the engine validates read the committed values.
      this.#writeCellsToFormulaEngine(engineChanges);

      targets.forEach(({ physicalRow, prop }) => {
        const cell = this.#toVisualCell(physicalRow, prop);

        // The decoration is plugin state, which `renderMode: 'onChange'` cannot see.
        if (cell !== null) {
          this.hot.markCellChanged(cell.row, cell.column);
        }

        this.#markDeclaredDependents(physicalRow, prop);
      });

      this.hot.render();
      this.#revalidateReverted(invalid);
      this.hot._notifyHeldChanges(this.#toGivenUpTuples(givenUp), DISCARD_SOURCE, true);
      this.#announce(targets.length === 1
        ? this.hot.getTranslatedPhrase(PENDING_CHANGES_ANNOUNCE_REVERTED_ONE)
        : this.hot.getTranslatedPhrase(PENDING_CHANGES_ANNOUNCE_REVERTED_MANY, { count: targets.length }));

      return true;
    });
  }

  /**
   * Runs the validator again on the committed value of reverted cells whose pending value was invalid, as
   * `#revalidateDiscarded()` does for a discard. A cell with no visual position keeps its meta.
   *
   * @param {object[]} cells The reverted cells whose pending value was invalid.
   */
  #revalidateReverted(cells: PendingCellAddress[]) {
    cells.forEach(({ physicalRow, prop }) => {
      const cell = this.#toVisualCell(physicalRow, prop);

      if (cell === null) {
        return;
      }

      this.hot.validateCell(
        this.#getValueToValidate(cell.row, cell.column),
        this.hot.getCellMeta(cell.row, cell.column),
        () => {},
        REVALIDATE_SOURCE,
      );
    });
  }

  /**
   * Says on the undo step of the running insert or removal that it is pending: the rows or columns are
   * inserted for the session, or only marked. The step of a mark has an empty journal, so its `amount` is `0`
   * and its `index` is `null`; `markedIndexes` names what it marked. Only the outermost operation describes
   * its step, so a mark or an insert made inside another operation (a `batch()`) carries no details.
   *
   * @param {number[]} [markedIndexes] The physical indexes a removal marked.
   */
  #describePendingStep(markedIndexes?: number[]) {
    this.hot._getOperationScope().describe(
      markedIndexes === undefined ? { pending: true } : { pending: true, markedIndexes: markedIndexes.slice() });
  }

  /**
   * Closes an editor open on a marked cell, dropping what it holds.
   */
  #closeEditorOnMarked() {
    const highlight = this.hot.getSelectedRangeActive()?.highlight;

    if (highlight && this.hot.getActiveEditor()?.isOpened() &&
        this.#isMarkedVisual(highlight.row ?? -1, highlight.col ?? -1)) {
      this.hot._getEditorManager().closeEditorAndRestoreOriginalValue(false);
    }
  }

  /**
   * Checks whether a visual cell is in a row or a column marked for removal. A header index (negative) names
   * no row or column.
   *
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @returns {boolean}
   */
  #isMarkedVisual(row: number, column: number): boolean {
    const structure = this.#structure;

    if (structure === null) {
      return false;
    }

    const physicalRow = row >= 0 ? this.hot.toPhysicalRow(row) : null;
    const physicalColumn = column >= 0 ? this.hot.toPhysicalColumn(column) : null;

    return (physicalRow !== null && hasFlag(structure.flagsOf('row', physicalRow), REMOVED)) ||
      (physicalColumn !== null && hasFlag(structure.flagsOf('column', physicalColumn), REMOVED));
  }

  /**
   * Tells the structure state that the mapper is inserting or removing indexes, and asks for a repaint when
   * flagged rows or columns move with it. With rendering on, the change runs inside an insert or a removal,
   * which makes a full render when it is done; one from here would paint state that call has not finished
   * writing.
   *
   * @param {string} axis `'row'` or `'column'`.
   * @param {number[]|null} removedIndexes The physical indexes being removed, or `null` for an insert.
   */
  #noteShift(axis: StructureAxis, removedIndexes: number[] | null) {
    const structure = this.#structure;

    if (structure === null) {
      return;
    }

    const hadStructure = !structure.isEmpty;

    // A restore UndoRedo makes and a load write the flag maps back around the shift.
    const isPlainShift = !this.#isRestoringStep && !this.#isLoadingData;

    if (removedIndexes === null) {
      structure.noteInserted(axis, isPlainShift);
    } else {
      structure.noteRemoved(axis, removedIndexes, isPlainShift);
    }

    // The plugin's own commit or discard removes many rows and paints once when it is done.
    if (hadStructure && !this.#isRemovingStructure) {
      this.#refreshMarkedMeta(this.hot.isRenderSuspended());
    }
  }

  /**
   * Registers the `afterGetCellMeta` listener while it has work (a marked row or column, or a cell meta still
   * forced read-only), and takes it off otherwise.
   */
  #syncCellMetaListener() {
    const isNeeded = this.enabled && (this.#structure?.hasAny(REMOVED) === true || this.#forcedRefs.size > 0);

    if (isNeeded === this.#listensToCellMeta) {
      return;
    }

    this.#listensToCellMeta = isNeeded;

    if (isNeeded) {
      this.hot.addHook('afterGetCellMeta', this.#onAfterGetCellMeta);
    } else {
      this.hot.removeHook('afterGetCellMeta', this.#onAfterGetCellMeta);
    }
  }

  /**
   * Makes every cell meta run its extension again, so `afterGetCellMeta` sets or restores `readOnly` after a
   * mark or its end, and paints the grid. The memo of the extensions is dropped here and not left to the
   * render: a mark is made inside `alter()`, and a `getCellMeta()` call made before the next full render would
   * read the meta from before it. Every cell is marked for the paint, because `renderMode: 'onChange'` cannot
   * see plugin state.
   *
   * @param {boolean} [render] `false` leaves the paint to the caller's own full render: a mark is made from
   * inside `alter()`, which paints at its end, and a render from inside one of its hooks would paint state the
   * call has not finished writing.
   */
  #refreshMarkedMeta(render = true) {
    if (!this.#hasStructure()) {
      this.#restoreForcedReadOnly();
    }

    this.#syncCellMetaListener();
    this.hot._getMetaManager().invalidateMetaExtensions();
    this.hot.markAllCellsChanged();

    if (render) {
      this.hot.render();
    } else {
      this.hot.forceFullRender = true;
    }
  }

  /**
   * Gives every cell meta the plugin forced `readOnly` on its own value back.
   */
  #restoreForcedReadOnly() {
    this.#forcedRefs.forEach((ref) => {
      const cellProperties = ref.deref();
      const original = cellProperties === undefined ? undefined : this.#forcedReadOnly.get(cellProperties);

      if (cellProperties !== undefined && original !== undefined) {
        this.#restoreReadOnly(cellProperties, original);
        this.#forcedReadOnly.delete(cellProperties);
      }
    });
    this.#forcedRefs.clear();
    this.#forcedRefsPruneSize = FORCED_REFS_PRUNE_SIZE;
    this.#syncCellMetaListener();
  }

  /**
   * Remembers the `readOnly` a stored cell meta holds, before the plugin forces it.
   *
   * @param {object} cellProperties The cell meta.
   */
  #trackForcedReadOnly(cellProperties: CellProperties) {
    const ref = new WeakRef(cellProperties);

    this.#forcedReadOnly.set(cellProperties, {
      own: Object.prototype.hasOwnProperty.call(cellProperties, 'readOnly'),
      value: cellProperties.readOnly,
      ref,
    });
    this.#forcedRefs.add(ref);

    // A long scroll through a marked column lists a reference per painted cell, and the grid drops the metas
    // of the cells that leave the viewport: their references go here, so the list stays near the live ones.
    if (this.#forcedRefs.size >= this.#forcedRefsPruneSize) {
      this.#forcedRefs.forEach((listed) => {
        if (listed.deref() === undefined) {
          this.#forcedRefs.delete(listed);
        }
      });
      this.#forcedRefsPruneSize = Math.max(FORCED_REFS_PRUNE_SIZE, this.#forcedRefs.size * 2);
    }
  }

  /**
   * Gives a cell meta the `readOnly` it had before the plugin forced it: its own value, or none, so the
   * column's and the grid's value show through again.
   *
   * @param {object} cellProperties The cell meta.
   * @param {object} original Whether `readOnly` was the meta's own property, and its value.
   */
  #restoreReadOnly(cellProperties: CellProperties, original: ForcedReadOnly) {
    if (original.own) {
      cellProperties.readOnly = original.value;
    } else {
      delete cellProperties.readOnly;
    }
  }

  /**
   * Checks whether a cell meta object is the one the grid stores for its cell, not a transient copy
   * (`getCellMetaTransient()`).
   *
   * @param {object} cellProperties The cell meta, stamped with its physical row and column.
   * @returns {boolean}
   */
  #isStoredMeta(cellProperties: CellProperties): boolean {
    return this.hot._getMetaManager().getCellMetaIfExists(cellProperties.row, cellProperties.col) === cellProperties;
  }

  /**
   * Makes the hiding maps the view of the marks the `removed` option asks for: every marked row and column
   * hidden in `'hide'`, none in `'strike'`. The marks are the truth. It is no undo step: it runs from a settings
   * update or from a restore UndoRedo makes, and neither is recorded.
   */
  #syncRemovedView() {
    this.#structure?.syncHiding(this.#removedMode === 'hide');
  }

  /**
   * Opens the session's step group for an inserted row or column or a mark: every step recorded from now on
   * is in it, until `commit()` merges the group into one step, the session ends another way and the group is
   * dropped, or nothing is pending anymore and it is closed (`#syncStepGroup()`). Not when the session starts:
   * with `autoStart` a session is always open, and what is done before the first pending change must stay a
   * step of its own. The plugin keeps no flag of its own: UndoRedo ignores a call made while a group is
   * open, and forgets the group when it is turned off.
   */
  #beginStepGroup() {
    this.#getHistory()?._beginStepGroup();
  }

  /**
   * Tells whether nothing is pending that a step group would have to end: no pending value, and no inserted
   * or marked row or column but the carried ones, which belong to no group.
   *
   * @returns {boolean}
   */
  #isSessionClean(): boolean {
    const structure = this.#structure;

    return this.#store.size === 0 &&
      (structure === null || structure.isEmpty || this.#carried?.covers(structure) === true);
  }

  /**
   * Keeps the step group in step with the session after a change that can end or begin "something is
   * pending": a group lives only while something is. With nothing pending the group is closed, so the steps
   * recorded next (a sort, a resize, a comment) are ordinary steps, which no later discard removes and no
   * later commit takes in; the steps the group already holds keep it. With something pending a group is
   * open: a new one, or the one `step` was recorded in, when an undo or a redo of that step made something
   * pending again.
   *
   * @param {object} [step] The step UndoRedo is undoing or redoing.
   */
  #syncStepGroup(step?: unknown) {
    if (this.#isSessionClean()) {
      this.#getHistory()?._closeStepGroup();
      // Nothing is pending, so nothing is affected: a committed value kept now would outlive what it measured,
      // and a later server write under it would read as an impact no commit or discard could take off.
      this.#dropSessionImpact();
    } else {
      this.#getHistory()?._beginStepGroup(step);
    }
  }

  /**
   * Ends the session's step group with its steps removed from both undo stacks: the session ended without a
   * commit, so no step may bring its pending changes back.
   */
  #dropStepGroup() {
    this.#getHistory()?._dropStepGroup();
  }

  /**
   * Returns the UndoRedo plugin (also while it is disabled), or `undefined` in a build without it.
   *
   * @returns {object|undefined}
   */
  #getHistory(): StepHistory | undefined {
    return this.hot.getPlugin('undoRedo');
  }

  /**
   * Resolves a store address to its visual cell, or `null` when the record has no visual row or the property
   * names no visible column.
   *
   * @param {number} physicalRow The physical row index.
   * @param {string|number|Function} prop The column property.
   * @returns {object|null}
   */
  #toVisualCell(physicalRow: number, prop: CellProp): { row: number, column: number } | null {
    const row = this.hot.toVisualRow(physicalRow);
    const column = this.hot.propToCol(prop as string | number);

    if (row === null || !Number.isInteger(column) || (column as number) < 0) {
      return null;
    }

    return { row, column: column as number };
  }

  /**
   * Resolves a visual cell to its store address, or `null` when either index names no cell.
   *
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @returns {object|null}
   */
  #toAddress(row: number, column: number): { physicalRow: number; prop: CellProp } | null {
    const physicalRow = this.hot.toPhysicalRow(row);
    const prop = this.hot.colToProp(column);

    if (physicalRow === null || prop === null || prop === undefined) {
      return null;
    }

    return { physicalRow, prop: this.#toStoreProp(physicalRow, prop) };
  }

  /**
   * Turns a column property into the key the store holds the cell under. Core normalises every prop before it
   * asks the overlay (`toOverlayProp()`): a numeric string that names a column of an array row
   * (`columns: [{ data: '1' }]`) is stored as its index. `colToProp()` still answers the string, so a lookup
   * with it missed the cell: no marker, no "Revert change", `isCellChanged()` answering `false`.
   *
   * @param {number} physicalRow The physical row index.
   * @param {string|number|Function} prop The column property.
   * @returns {string|number|Function}
   */
  #toStoreProp(physicalRow: number, prop: CellProp): CellProp {
    return typeof prop === 'string' ? toOverlayProp(prop, this.hot._getDataSource().modifyRowData(physicalRow)) : prop;
  }

  /**
   * Reads the `valid` flag of a pending cell. A row with no visual position (a filter or another trimming map
   * hides it) is read from the meta stored for its physical row, where the validator's answer stays. A cell
   * whose property names no column, or a cell never validated (its column has no validator), counts as valid.
   *
   * @param {object} entry The store entry.
   * @returns {boolean}
   */
  #isEntryValid(entry: PendingCellEntry): boolean {
    const visualRow = this.hot.toVisualRow(entry.physicalRow);
    const visualColumn = this.hot.propToCol(entry.prop as string | number);

    if (!Number.isInteger(visualColumn)) {
      return true;
    }

    if (visualRow === null) {
      const physicalColumn = this.hot.toPhysicalColumn(visualColumn as number);

      return physicalColumn === null || this.hot._getMetaManager()
        .getCellMetaIfExists(entry.physicalRow, physicalColumn)?.valid !== false;
    }

    return this.hot.getCellMetaTransient(visualRow, visualColumn as number).valid !== false;
  }

  /**
   * Tells whether `blockCommitOnInvalid` refuses the commit of a change set: the option is on and a pending
   * cell is invalid. Read at commit time, so an `updateSettings()` applies to the next commit. The gate runs
   * before `beforeCommitChanges`: a refused commit is not about to happen, so nothing is told it is. A refused
   * commit is announced (only with `ariaTags` on), since the user pressed "Save" and nothing else tells a
   * screen reader user it did not happen.
   *
   * @param {object} changeSet The change set.
   * @returns {boolean}
   */
  #refusesInvalidChanges(changeSet: PendingChangeSet): boolean {
    if (this.getSetting('blockCommitOnInvalid') === false) {
      return false;
    }

    // The values of inserted rows and columns are committed too. The cells of marked ones are not, so they
    // are in neither list and never block.
    const invalidCount = changeSet.cells.filter(({ valid }) => !valid).length +
      changeSet.insertedCells.filter(({ valid }) => !valid).length;

    if (invalidCount === 0) {
      return false;
    }

    // Polite, like "N changes saved": the result of a command the user waits on, and an app that answers the
    // `false` return with its own polite message replaces this one within 100 ms.
    this.#announce(invalidCount === 1
      ? this.hot.getTranslatedPhrase(PENDING_CHANGES_ANNOUNCE_BLOCKED_INVALID_ONE)
      : this.hot.getTranslatedPhrase(PENDING_CHANGES_ANNOUNCE_BLOCKED_INVALID_MANY, { count: invalidCount }));

    return true;
  }

  /**
   * Plans filtering and sorting the rows again by the values the commit writes. During the session the filters and
   * the sort read the committed values (`readsCommitted()`), so the rows kept the visibility and the order
   * those gave them, and the commit changed them. The filter runs when a committed cell is in a column with
   * an applied condition. The sort runs when a committed cell is in a sorted column, or when the filter
   * ran: the sort orders only the rows the filter shows, so a row the re-filter shows would otherwise keep
   * its unsorted place. The filter goes first for the same reason. A commit that inserts a row runs both, on
   * any applied condition and any sort: the row took its place by hand during the session. Nothing runs with
   * `reapplyViewOnCommit: false`, or while a `hasExternalDataSource` listener answers `true`: the application
   * filters and sorts on its server. (The DataProvider plugin answers it too, but `dataProvider` keeps this plugin
   * off.) Planned before the flush and the removals (a column removal renumbers the props this reads), run
   * after them.
   *
   * @param {object} changeSet The change set being committed.
   * @param {object[]} writtenCells The cells the commit writes.
   * @returns {object|null} The plugins to re-apply through, or `null` with nothing to re-apply.
   */
  #planReapply(changeSet: PendingChangeSet, writtenCells: PendingCellEntry[]): ReapplyPlan | null {
    if (this.getSetting('reapplyViewOnCommit') === false || this.hot.runHooks('hasExternalDataSource') === true) {
      return null;
    }

    const committedColumns = this.#getPhysicalColumns(writtenCells);
    const insertsRows = changeSet.insertedRows.length > 0;
    const filters: FilteringView | undefined = this.hot.getPlugin('filters');
    // The applied conditions, not the live ones: a condition added and not applied yet stays unapplied.
    const appliedColumns = filters?.enabled === true ? filters._getAppliedConditionColumns() : [];
    const sorting = SORTING_PLUGIN_KEYS
      .map((key): SortingView | undefined => this.hot.getPlugin(key))
      .find(plugin => plugin?.isSorted() === true);

    // Only when a view could use them, and not when an inserted row re-applies every view anyway. The cells of
    // the removed rows and columns count too: their removal changes every formula that reads them (a range
    // shrinks, a reference becomes `#REF!`), so a commit that only removes rows can make a formula column stale.
    if (!insertsRows && (sorting !== undefined || appliedColumns.length > 0)) {
      this.#addFormulaDependentColumns([...writtenCells, ...this.#listRemovedCells(changeSet)], committedColumns);
    }

    const refilters = filters !== undefined &&
      (insertsRows ? appliedColumns.length > 0 : appliedColumns.some(column => committedColumns.has(column)));
    const resorts = sorting !== undefined &&
      (refilters || insertsRows || this.#isSortedByAny(sorting, committedColumns));

    if (!refilters && !resorts) {
      return null;
    }

    return { filters: refilters ? filters : null, sorting: resorts ? sorting : null };
  }

  /**
   * Lists the cells of the rows and columns a commit removes, for the formula dependents walk: every column of a
   * removed row, every row of a removed column. Built only while a sort or a filter is applied, and only with the
   * Formulas plugin on.
   *
   * @param {object} changeSet The change set being committed.
   * @returns {object[]} The cells, as `{ physicalRow, prop }`.
   */
  #listRemovedCells(changeSet: PendingChangeSet): Array<Pick<PendingCellEntry, 'physicalRow' | 'prop'>> {
    const cells: Array<Pick<PendingCellEntry, 'physicalRow' | 'prop'>> = [];

    if (this.#getFormulaEngine() === null) {
      return cells;
    }

    const columnCount = this.hot.countCols();
    const rowCount = this.hot.countSourceRows();

    changeSet.removedRows.forEach((physicalRow) => {
      for (let column = 0; column < columnCount; column += 1) {
        const prop = this.hot.colToProp(column);

        if (prop !== null) {
          cells.push({ physicalRow, prop });
        }
      }
    });
    changeSet.removedColumns.forEach((physicalColumn) => {
      const column = this.hot.toVisualColumn(physicalColumn);
      const prop = column === null ? null : this.hot.colToProp(column);

      if (prop === null) {
        return;
      }

      for (let physicalRow = 0; physicalRow < rowCount; physicalRow += 1) {
        cells.push({ physicalRow, prop });
      }
    });

    return cells;
  }

  /**
   * Adds the columns of the formulas that read a committed cell, directly or through other formulas: their
   * values change with it, so a sort or a filter on one of them is as stale as on the cell's own column.
   * Without the Formulas plugin it adds nothing.
   *
   * @param {object[]} cells The cells the commit writes or removes.
   * @param {Set<number>} columns The physical columns to add to.
   */
  #addFormulaDependentColumns(
    cells: Array<Pick<PendingCellEntry, 'physicalRow' | 'prop'>>, columns: Set<number>,
  ) {
    const formulas = this.#getFormulaEngine();

    if (formulas === null) {
      return;
    }

    const addresses: Array<[number, string | number]> = [];

    cells.forEach(({ physicalRow, prop }) => {
      if (typeof prop !== 'function') {
        addresses.push([physicalRow, prop]);
      }
    });

    formulas._getDependentColumns(addresses).forEach(column => columns.add(column));
  }

  /**
   * Runs what `#planReapply()` planned: the filter, then the sort.
   *
   * @param {object|null} plan The plan, or `null` with nothing to re-apply.
   */
  #runReapply(plan: ReapplyPlan | null) {
    plan?.filters?._reapplyAppliedConditions();
    // The current config again: the plugin sorts from the order it took before the first sort.
    plan?.sorting?.sort(plan.sorting.getSortConfig());
  }

  /**
   * Reads the selection by record: every layer's corners and the active cell as physical rows and columns
   * (a header keeps its negative index), and whether a layer spans every row, as a column selection does.
   *
   * @returns {object[]|null} The layers, the active one last, or `null` with nothing selected.
   */
  #captureSelection(): CapturedSelectionLayer[] | null {
    const ranges = this.hot.getSelectedRange();

    if (!ranges || ranges.length === 0) {
      return null;
    }

    const lastRow = this.hot.countRows() - 1;

    return ranges.map(({ from, to, highlight }) => ({
      from: this.#toRecordCoords(from),
      to: this.#toRecordCoords(to),
      highlight: this.#toRecordCoords(highlight),
      spansAllRows: lastRow > 0 && Math.min(from.row ?? 0, to.row ?? 0) <= 0 &&
        Math.max(from.row ?? 0, to.row ?? 0) >= lastRow,
      rowsDownwards: (from.row ?? 0) <= (to.row ?? 0),
    }));
  }

  /**
   * Selects the records `#captureSelection()` read, where they are now, without scrolling the viewport and
   * without taking the keyboard or the browser focus. When the active cell's record is hidden now, the
   * selection is dropped: the core drops a selection a trim strands the same way, and moving it to another
   * record would make the next key act on a row the user never picked. Any other layer whose first corner
   * is hidden is dropped, and one whose second corner is hidden shrinks to its first.
   *
   * @param {object[]|null} layers The captured layers.
   */
  #restoreSelection(layers: CapturedSelectionLayer[] | null) {
    if (layers === null) {
      return;
    }

    const active = layers[layers.length - 1];

    // A layer that spans every row (a column selection) keeps spanning them, whichever row hides.
    if (!active.spansAllRows && this.#toVisualCoords(active.highlight) === null) {
      this.hot.deselectCell();

      return;
    }

    const lastRow = this.hot.countRows() - 1;
    const coords: number[][] = [];

    layers.forEach((layer) => {
      if (layer.spansAllRows) {
        // A header row keeps its index, so a column selection keeps its header.
        const headerRows = [layer.from, layer.to].filter(({ isHeaderRow }) => isHeaderRow).map(({ row }) => row);
        const top = headerRows.length > 0 ? Math.min(...headerRows) : 0;
        const fromColumn = this.#toVisualColumn(layer.from);
        const toColumn = this.#toVisualColumn(layer.to);

        if (fromColumn !== null && toColumn !== null) {
          coords.push(layer.rowsDownwards
            ? [top, fromColumn, lastRow, toColumn]
            : [lastRow, fromColumn, top, toColumn]);
        }

        return;
      }

      const from = this.#toVisualCoords(layer.from);
      const to = this.#toVisualCoords(layer.to);

      if (from !== null) {
        coords.push(to === null ? [from.row, from.col, from.row, from.col] : [from.row, from.col, to.row, to.col]);
      }
    });

    if (coords.length === 0) {
      this.hot.deselectCell();

      return;
    }

    this.hot.selectCells(coords, false, false);
  }

  /**
   * Turns visual coordinates into record coordinates: physical rows and columns, a header kept as it is.
   *
   * @param {object} coords The visual coordinates.
   * @returns {object}
   */
  #toRecordCoords(coords: { row: number | null, col: number | null }): RecordCoords {
    const row = coords.row ?? 0;
    const col = coords.col ?? 0;

    return {
      row: row < 0 ? row : this.hot.toPhysicalRow(row),
      col: col < 0 ? col : this.hot.toPhysicalColumn(col),
      isHeaderRow: row < 0,
      isHeaderColumn: col < 0,
    };
  }

  /**
   * Turns record coordinates back into visual ones, or `null` when the record has no visual row or column.
   *
   * @param {object} coords The record coordinates.
   * @returns {object|null}
   */
  #toVisualCoords(coords: RecordCoords): { row: number, col: number } | null {
    const physicalRow = coords.isHeaderRow ? null : this.#renumber('row', coords.row);
    const row = coords.isHeaderRow ? coords.row : physicalRow !== null && this.hot.toVisualRow(physicalRow);
    const col = this.#toVisualColumn(coords);

    return typeof row !== 'number' || col === null ? null : { row, col };
  }

  /**
   * Turns the column of record coordinates back into a visual one, or `null` when it has none.
   *
   * @param {object} coords The record coordinates.
   * @returns {number|null}
   */
  #toVisualColumn(coords: RecordCoords): number | null {
    if (coords.isHeaderColumn) {
      return coords.col;
    }

    const physicalColumn = this.#renumber('column', coords.col);

    return physicalColumn === null ? null : this.hot.toVisualColumn(physicalColumn);
  }

  /**
   * Checks whether a sorting plugin sorts by any of the given columns. A sort config names visual columns.
   *
   * @param {object} sorting The sorting plugin.
   * @param {Set<number>} physicalColumns Physical column indexes.
   * @returns {boolean}
   */
  #isSortedByAny(sorting: SortingView, physicalColumns: Set<number>): boolean {
    const sortConfigs = sorting.getSortConfig();

    return Array.isArray(sortConfigs) && sortConfigs.some(({ column }) => {
      return physicalColumns.has(this.hot.toPhysicalColumn(column));
    });
  }

  /**
   * Returns the physical columns of stored cells. A cell is keyed by its column property, which
   * `propToCol()` turns into a visual column; a property that names no visible column is left out.
   *
   * @param {object[]} cells The stored cells.
   * @returns {Set<number>} Physical column indexes.
   */
  #getPhysicalColumns(cells: PendingCellEntry[]): Set<number> {
    const columns = new Set<number>();

    cells.forEach(({ prop }) => {
      const visualColumn = this.hot.propToCol(prop as string | number);

      if (Number.isInteger(visualColumn)) {
        columns.add(this.hot.toPhysicalColumn(visualColumn as number));
      }
    });

    return columns;
  }

  /**
   * Marks the cells of a change set for the next paint, so `renderMode: 'onChange'` takes their decoration
   * off (a commit leaves their values as they are on screen).
   *
   * @param {object} changeSet The change set.
   */
  #markCellsChanged(changeSet: PendingChangeSet) {
    changeSet.cells.forEach(({ physicalRow, prop }) => {
      const cell = this.#toVisualCell(physicalRow, prop);

      if (cell !== null) {
        this.hot.markCellChanged(cell.row, cell.column);
      }

      this.#markDeclaredDependents(physicalRow, prop);
    });
  }

  /**
   * Marks the cells of `dependsOn` columns that follow a cell for the next paint: their value changes with no
   * write of their own, which `renderMode: 'onChange'` cannot see.
   *
   * @param {number} physicalRow The physical row of the written cell.
   * @param {string|number|Function} prop Its column property.
   */
  #markDeclaredDependents(physicalRow: number, prop: CellProp) {
    if (!this.#showImpact) {
      return;
    }

    const row = this.hot.toVisualRow(physicalRow);

    if (row === null) {
      return;
    }

    this.#getDependsOnIndex().getDependents(prop).forEach((physicalColumn) => {
      const column = this.hot.toVisualColumn(physicalColumn);

      if (column !== null) {
        this.hot.markCellChanged(row, column);
      }
    });
  }

  /**
   * Runs the validator again on the committed value of every discarded cell whose pending value was invalid:
   * the validator wrote `valid` for the pending value, and the discard put the committed one back. A cell
   * whose pending value was valid keeps its meta, which says valid, as it did before the edit. No render per
   * answer: core's answer repaints a rendered cell itself and marks its meta changed for the next paint.
   *
   * @param {object} changeSet The discarded change set.
   */
  #revalidateDiscarded(changeSet: PendingChangeSet) {
    const columnsMove = this.hot.isColumnModificationAllowed();

    changeSet.cells.forEach(({ physicalRow, prop, valid }) => {
      // The change set names the cells as they were before the discard removed the inserted rows and columns.
      const row = this.#renumber('row', physicalRow);
      const column = typeof prop === 'number' && columnsMove ? this.#renumber('column', prop) : prop;
      const cell = valid || row === null || column === null ? null : this.#toVisualCell(row, column);

      if (cell === null) {
        return;
      }

      this.hot.validateCell(
        this.#getValueToValidate(cell.row, cell.column),
        this.hot.getCellMeta(cell.row, cell.column),
        () => {},
        REVALIDATE_SOURCE,
      );
    });
  }

  /**
   * Makes a bypass write's value the committed value of a cell that holds a pending value (a product decision):
   * the grid keeps showing the user's value, `discard()` returns to the written one, and
   * `commit()` writes the user's. An equal value drops the entry. `value` is what the data source stores: the
   * write is offered after `valueSetter`, `modifyData` and `modifySourceData` ran.
   *
   * @param {number} physicalRow The physical row index.
   * @param {string|number|Function} prop The column property.
   * @param {*} value The value the data source gets.
   */
  #rebaseCell(physicalRow: number, prop: CellProp, value: unknown) {
    this.#store.rebase(physicalRow, prop, value);
    // An equal value drops the entry, which can leave nothing pending.
    this.#syncStepGroup();

    // The Formulas plugin writes the value the data source got into its engine, while the grid still shows
    // the pending one. With an equal value nothing is held any more, and the engine is right.
    if (this.#store.has(physicalRow, prop)) {
      this.#noteEngineStaleCell(physicalRow, prop);
    }

    const cell = this.#toVisualCell(physicalRow, prop);

    // The cell shows the same pending value, so `renderMode: 'onChange'` would not repaint it, while the
    // crossed-out committed value changed, or the decoration has to come off.
    if (cell !== null) {
      this.hot.markCellChanged(cell.row, cell.column);
    }

    // The committed value of the cells that follow it changed too, so their difference did.
    this.#markDeclaredDependents(physicalRow, prop);

    this.#revalidateIfValidated(physicalRow, prop);
  }

  /**
   * Validates a pending value again when its cell has a validator. A cell without one has no `valid` to fix,
   * and counting it in flight would make a `commit()` right after the write refuse for nothing. A cell with no
   * visual position cannot be validated (core validates visual cells), so it keeps the answer it has.
   *
   * @param {number} physicalRow The physical row index.
   * @param {string|number|Function} prop The column property.
   */
  #revalidateIfValidated(physicalRow: number, prop: CellProp) {
    const cell = this.#store.has(physicalRow, prop) ? this.#toVisualCell(physicalRow, prop) : null;

    if (cell !== null && this.hot.getCellValidator(this.hot.getCellMetaTransient(cell.row, cell.column))) {
      this.#revalidatePending(physicalRow, prop);
    }
  }

  /**
   * Validates the pending value of a bypassed cell again. A `setDataAtCell()` bypass write was validated, and
   * its answer wrote the server value's `valid` onto the meta of a cell that shows, and will commit, the
   * pending value. The call is made in a microtask, so no `beforeValidate` listener runs inside the data write,
   * and it counts as a validation in flight (`hasPendingValidations()`) from now until it answers, so no commit
   * reads the server value's answer. A `setSourceDataAtCell()` bypass is validated too: `write()` cannot tell
   * the two apart, and it costs one validator call per server value written to an edited cell.
   *
   * @param {number} physicalRow The physical row index.
   * @param {string|number|Function} prop The column property.
   */
  #revalidatePending(physicalRow: number, prop: CellProp) {
    const generation = this.#revalidationGeneration;

    this.#revalidations += 1;
    this.hot._registerMicrotask(() => {
      const cell = this.enabled && this.#store.has(physicalRow, prop) ? this.#toVisualCell(physicalRow, prop) : null;
      const cellMeta = cell === null ? null : this.hot.getCellMeta(cell.row, cell.column);

      if (cell === null || cellMeta === null || !this.hot.getCellValidator(cellMeta)) {
        this.#endRevalidation(generation);

        return;
      }

      this.hot.validateCell(this.#getValueToValidate(cell.row, cell.column), cellMeta, () => {
        this.#endRevalidation(generation);
      }, REVALIDATE_SOURCE);
    });
  }

  /**
   * Counts a revalidation out and lets a waiting `commitAsync()` go on. Core's answer has already repainted
   * the cell.
   *
   * @param {number} generation The `#revalidationGeneration` the revalidation started in.
   */
  #endRevalidation(generation: number) {
    // A load or a disable reset the count while this call ran: it is no longer counted.
    if (generation !== this.#revalidationGeneration) {
      return;
    }

    this.#revalidations -= 1;

    if (this.enabled) {
      this.#checkCommitWait();
    }
  }

  /**
   * Reads the value an edit of a cell would validate (`Core#_getValueToValidate()`), which is not on the
   * public `HotInstance` type.
   *
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @returns {*}
   */
  #getValueToValidate(row: number, column: number): unknown {
    return (this.hot as HotInstanceInternal)._getValueToValidate(row, column);
  }

  /**
   * Announces the result of a commit or a discard as a status, while the grid writes ARIA attributes.
   *
   * @param {string|null} message The translated message.
   */
  #announce(message: string | null) {
    if (this.hot.getSettings().ariaTags && message) {
      announce(message, 'polite');
    }
  }

  /**
   * Formats the committed value of a cell the way its renderer would, or returns `null` for a cell whose
   * renderer is not text-like (`TEXT_LIKE_RENDERER_TYPES`). The value is read with the overlay suspended,
   * so the column's `valueGetter` runs, then formatted by the precedence `formatCellValue()` owns.
   *
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @param {*} value The value the renderer drew.
   * @param {object} cellProperties The cell meta object.
   * @returns {string|null}
   */
  #formatPrevious(row: number, column: number, value: unknown, cellProperties: CellProperties): string | null {
    const renderer = this.#getTextLikeRenderer(cellProperties);

    if (renderer === null) {
      return null;
    }

    return formatDistinctPrevious(this.getCommittedDataAtCell(row, column), value, cellProperties, renderer);
  }

  /**
   * Returns the cell's renderer when it is text-like (`TEXT_LIKE_RENDERER_TYPES`): only such a cell shows an old
   * value or a difference. `null` for any other renderer.
   *
   * @param {object} cellProperties The cell meta object.
   * @returns {Function|null}
   */
  #getTextLikeRenderer(cellProperties: CellProperties): RendererWithValueFormatter | null {
    const renderer = this.hot.getCellRenderer(cellProperties) as RendererWithValueFormatter & {
      RENDERER_TYPE?: string;
    };

    return typeof renderer?.RENDERER_TYPE === 'string' && TEXT_LIKE_RENDERER_TYPES.has(renderer.RENDERER_TYPE)
      ? renderer
      : null;
  }

  /**
   * Tells whether committed values are kept for formula cells of the sheet shown: such a cell can be affected
   * while the sheet shown holds nothing pending (another sheet's change reached it).
   *
   * @returns {boolean}
   */
  #holdsImpact(): boolean {
    return this.#baselines !== null && (this.#isImpactArriving || this.#baselines.size > 0);
  }

  /**
   * Decorates a cell whose value follows from the pending changes and differs from the committed one: a number
   * in a text-like cell shows the difference in the cell's own format, any other value in a text-like cell its
   * committed value crossed out, and every such cell the class, the dotted marker and the description.
   *
   * @param {HTMLTableCellElement} TD The rendered cell element.
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @param {*} value The value the renderer drew.
   * @param {object} cellProperties The cell meta object.
   */
  #decorateImpact(
    TD: HTMLTableCellElement, row: number, column: number, value: unknown, cellProperties: CellProperties,
  ) {
    const baseline = this.#getImpactBaseline(row, column);

    if (baseline === null || isSameImpactValue(baseline.committed, value)) {
      return;
    }

    const renderer = this.#getTextLikeRenderer(cellProperties);
    let delta = renderer === null ? null : toImpactDelta(baseline.committed, value);
    const deltaText = delta === null ? '' : stringify(formatCellValue(delta.amount, cellProperties, renderer!));

    // A difference the cell's number format rounds to zero ("↑ $0.00") would read as no change: the old value,
    // crossed out, says what changed instead.
    if (delta !== null && deltaText === stringify(formatCellValue(0, cellProperties, renderer!))) {
      delta = null;
    }

    const previousText = renderer === null || delta !== null
      ? null
      : stringify(formatCellValue(baseline.committed, cellProperties, renderer));
    let message = '';

    if (delta !== null) {
      message = this.hot.getTranslatedPhrase(
        delta.direction === 'up' ? PENDING_CHANGES_CELL_INCREASED_BY : PENDING_CHANGES_CELL_DECREASED_BY,
        { value: deltaText },
      ) ?? '';

    } else if (previousText) {
      message = this.hot.getTranslatedPhrase(PENDING_CHANGES_CELL_CHANGED_FROM, { value: previousText }) ?? '';
    }

    decorateImpactCell(TD, {
      description: this.hot.getTranslatedPhrase(PENDING_CHANGES_CELL_AFFECTED) ?? '',
      delta: delta === null ? null : { direction: delta.direction, text: deltaText },
      previousText,
      message,
      ariaTags: !!cellProperties.ariaTags,
    });
  }

  /**
   * Ends the `commitAsync()` wait once no change waits for its validator. The commit runs after the validator
   * answer that ran last has let go of the edit's undo step (`_runAfterValidatorAnswer()`): started inside it,
   * the commit would join the edit's step. An editor open by then (the validator refused its value and
   * reopened it) holds a value the commit would leave out, so the wait resolves to `false`.
   *
   * A listener that throws during the commit (`beforeCommitChanges`, `afterChange`, `afterCommitChanges`, a
   * re-filter or re-sort listener) rejects the promise with its error, which is also logged: the commit runs
   * inside core's validator answer, where nothing else would show it. The error is not thrown on, because it
   * would leave core's loop of queued answer callbacks and strand the ones queued after this one (an editor's
   * reopen on a rejected value).
   */
  #checkCommitWait() {
    if (this.#commitWait === null || this.hasPendingValidations()) {
      return;
    }

    const { resolve, reject } = this.#commitWait;

    this.#commitWait = null;
    this.hot._runAfterValidatorAnswer(() => {
      try {
        resolve(this.hot.getActiveEditor()?.isOpened() ? false : this.#commitStoredChanges());

      } catch (error) {
        logError('The PendingChanges commit that commitAsync() waited for threw an error:', error);
        reject(error);
      }
    });
  }

  /**
   * Resolves a waiting `commitAsync()` with `false`: the changes it waited to commit are gone.
   */
  #dropCommitWait() {
    this.#commitWait?.resolve(false);
    this.#commitWait = null;
  }

  /**
   * Ends the session with no hook fired and no row removed, and opens a new one when `autoStart` is on: the
   * data the session described is gone.
   */
  #endSessionSilently() {
    this.#dropCommitWait();
    this.#dropSessionImpact();
    // The data the physical keys named is gone, whichever sheet's session reached the cells.
    this.#baselines?.clear();
    this.#resetSession();
    this.#dropStepGroup();
    this.#isActive = this.getSetting('autoStart') === true;
    this.hot.markAllCellsChanged();
  }

  /**
   * Drops the session state without firing anything.
   *
   * @param {number|null} [carried] The flag the rows and columns still in the data keep, or `null` for none.
   */
  #resetSession(carried: number | null = null) {
    // A commit hands its marked rows and columns no removal reached to the next session, and their edits with
    // them: `restoreRows()` makes those edits pending again. Read before the flags are reset.
    const keptCells = carried === REMOVED ?
      this.#store.entries().filter(({ physicalRow, prop }) => this.#isMarkedCell(physicalRow, prop)) : [];

    this.#store.clear();
    this.#structure?.clearRecords();
    keptCells.forEach(({ physicalRow, prop, oldValue, newValue }) => {
      this.#store.set(physicalRow, prop, oldValue, newValue);
    });
    this.#structure?.reset(
      this.#removedMode === 'hide', flags => (carried !== null && hasFlag(flags, carried) ? carried : 0),
    );
    // What is left is what the session hands over. No step records it.
    this.#carried?.replace(this.#structure);

    if (carried !== null && this.#structure !== null) {
      this.#noteRecords('row', keptCells.map(({ physicalRow }) => physicalRow));
      this.#noteRecords('row', this.#structure.indexesWith('row', carried));
    }

    // Nothing is marked any more. Not left to the next meta extension: a load or a disable may never run one
    // for these objects, and the listener returns early only while this is empty.
    if (!this.#hasStructure()) {
      this.#restoreForcedReadOnly();
    }

    this.#syncCellMetaListener();
    this.#unvalidatedWrites = [];
    this.#engineStaleCells = [];
    // A listener that throws between the two leaves it set.
    this.#structureWriteBack = false;
    // A load or a disable drops the cells those calls were for; a commit or a discard never gets here with
    // one running, because both refuse while it is above zero. Their answers are then ignored.
    this.#revalidations = 0;
    this.#revalidationGeneration += 1;
    this.#hasStarted = false;
    this.#isStartOwed = false;
    this.#isActive = false;
  }

  /**
   * Turns the impact tracking on or off. Off, nothing is held, and the per-cell cost is one boolean.
   *
   * @param {boolean} showImpact The `showImpact` setting.
   */
  #applyShowImpact(showImpact: boolean) {
    this.#showImpact = showImpact;
    this.#dependsOnIndex = null;
    this.#walkedSources.clear();
    this.#isImpactArriving = false;
    this.#baselines?.clear();
    this.#hiddenBaselines.forEach(baselines => baselines.clear());
    this.#hiddenBaselines.clear();
    this.#hiddenBaselinesEngine = null;
    this.#baselines = showImpact ? new ImpactBaselines(this.#impactBudget) : null;
  }

  /**
   * Keeps the committed value of every formula cell that depends, directly or not, on a cell about to change,
   * the first time the cell changes in a session: the formula engine then holds the pending value, and the
   * committed result cannot be read any more. A cell of another sheet on the engine is kept by its engine
   * address, for the time that sheet is shown. A formula cell that holds a pending value itself (a formula the
   * user overwrote) is left out: it shows the user's value.
   *
   * @param {number} physicalRow The physical row of the cell about to change.
   * @param {string|number|Function} prop Its column property.
   */
  #captureFormulaBaselines(physicalRow: number, prop: CellProp) {
    const baselines = this.#getShownBaselines();
    const formulas = baselines === null || typeof prop === 'function' ? null : this.#getFormulaEngine();

    if (formulas === null || baselines!.isFull || !this.#walkedSources.markWalked(physicalRow, prop)) {
      return;
    }

    const budget = this.#impactBudget;
    // A cell kept already, or one the session holds (it shows the user's value), needs no value: leaving them
    // out spares a recalculation `batchEvaluation` holds when the walk reaches nothing new.
    const isKnown = (
      address: { sheet: number; row: number; col: number },
      row: number | null,
      column: number | null,
    ) => {
      if (row === null || column === null) {
        return this.#hiddenBaselines.get(address.sheet)?.has(address.row, address.col) === true;
      }

      const visualColumn = this.hot.toVisualColumn(column);
      const dependentProp = visualColumn === null ? null : this.hot.colToProp(visualColumn);

      return baselines!.has(row, column) ||
        (dependentProp !== null && this.#store.has(row, dependentProp as CellProp));
    };
    const { cells, isComplete } = formulas._getDependentCells([[physicalRow, prop as string | number]],
      budget.limit - budget.used, isKnown);
    const owner = this.#getSessionOwner();
    let isCaptured = isComplete;

    cells.forEach(({ address, physicalRow: row, physicalColumn: column, value }) => {
      if (row === null || column === null) {
        isCaptured = this.#getHiddenBaselines(address.sheet).capture(address.row, address.col, value, owner, true) &&
          isCaptured;

        return;
      }

      const visualRow = this.hot.toVisualRow(row);
      const visualColumn = this.hot.toVisualColumn(column);

      isCaptured = baselines!.capture(row, column, value, owner) && isCaptured;

      if (visualRow !== null && visualColumn !== null) {
        this.hot.markCellChanged(visualRow, visualColumn);
      }
    });

    if (!isCaptured) {
      warnOnce(this.hot, 'pendingChanges.impactLimit',
        `PendingChanges: showImpact tracks at most ${IMPACT_DEPENDENTS_LIMIT} formula cells. The cells past ` +
        'that limit are not shown as affected.');
    }
  }

  /**
   * Reads the committed values kept for the sheet shown as engine addresses, while the Formulas plugin is still
   * bound to that sheet: the sheets bar is about to show another one.
   *
   * @returns {object[]}
   */
  #exportShownImpact(): SheetSwitch['impact'] {
    const entries = this.#getShownBaselines()?.entries() ?? [];
    const formulas = entries.length === 0 ? null : this.#getFormulaEngine();

    if (formulas === null) {
      return [];
    }

    const addresses = formulas._toEngineAddresses(entries.map(({ row, column }) => [row, column]));
    const impact: SheetSwitch['impact'] = [];

    entries.forEach(({ committed, owner }, index) => {
      const address = addresses[index];

      if (address !== null) {
        impact.push({ address, committed, owner });
      }
    });

    return impact;
  }

  /**
   * Keeps the committed values of the departing sheet by engine address for the time another sheet is shown, and
   * notes that the arriving sheet's are to be taken back once the grid shows it (`#getShownBaselines()`).
   *
   * @param {object[]} impact The departing sheet's values, from `#exportShownImpact()`.
   */
  #stashShownImpact(impact: SheetSwitch['impact']) {
    if (this.#baselines === null) {
      return;
    }

    this.#baselines.clear();
    this.#walkedSources.clear();
    this.#dependsOnIndex = null;
    impact.forEach(({ address, committed, owner }) => {
      this.#getHiddenBaselines(address.sheet).capture(address.row, address.col, committed, owner);
    });
    this.#isImpactArriving = true;
  }

  /**
   * Returns the committed values kept for the sheet shown, or `null` without `showImpact`. After a sheet switch
   * it first takes over the values kept for the arriving sheet by engine address, once the Formulas plugin is
   * bound to that sheet and the grid holds its rows.
   *
   * @returns {ImpactBaselines|null}
   */
  #getShownBaselines(): ImpactBaselines | null {
    const baselines = this.#baselines;

    if (baselines === null || !this.#isImpactArriving) {
      return baselines;
    }

    this.#isImpactArriving = false;

    const formulas = this.#getFormulaEngine();
    const sheetId = formulas?.sheetId ?? null;
    const kept = sheetId === null ? undefined : this.#hiddenBaselines.get(sheetId);

    if (kept === undefined) {
      return baselines;
    }

    const entries = kept.entries();
    const cells = formulas!._fromEngineCells(entries.map(({ row, column, committed, raw }) => ({
      address: { sheet: sheetId!, row, col: column }, value: committed, raw,
    })));

    kept.clear();
    this.#hiddenBaselines.delete(sheetId!);
    cells.forEach((cell, index) => {
      if (cell !== null) {
        baselines.capture(cell.physicalRow, cell.physicalColumn, cell.value, entries[index].owner);
      }
    });

    return baselines;
  }

  /**
   * Moves the committed values of the sheet shown with their records after a physical insert or removal. The
   * walked sources are forgotten: a source walked twice costs one walk, a source kept on a wrong row would skip
   * one.
   *
   * @param {string} axis `'row'` or `'column'`.
   * @param {Function} toIndex Returns the new physical index, or `null` for a removed one.
   */
  #remapImpact(axis: StructureAxis, toIndex: (index: number) => number | null) {
    if (this.#baselines === null) {
      return;
    }

    if (axis === 'row') {
      this.#baselines.remapRows(toIndex);
    } else {
      this.#baselines.remapColumns(toIndex);
    }

    this.#walkedSources.clear();
  }

  /**
   * Drops the committed values kept for the formula cells that depend on a cell whose committed value changed
   * (a server write), on this sheet and on the others. They are not captured again in the session: the engine
   * holds the pending values, so their new committed result is unknown.
   *
   * @param {number} physicalRow The physical row of the written cell.
   * @param {string|number|Function} prop Its column property.
   */
  #dropDependentBaselines(physicalRow: number, prop: CellProp) {
    const baselines = this.#getShownBaselines();
    const formulas = baselines === null || typeof prop === 'function' ? null : this.#getFormulaEngine();

    if (formulas === null || (baselines!.size === 0 && this.#hiddenBaselines.size === 0)) {
      return;
    }

    // Every reached cell is dropped as the walk reaches it and reported as known, so no value is read and a
    // `batchEvaluation` hold stays.
    formulas._getDependentCells([[physicalRow, prop as string | number]], Infinity, (address, row, column) => {
      if (row === null || column === null) {
        this.#hiddenBaselines.get(address.sheet)?.delete(address.row, address.col);
      } else if (baselines!.delete(row, column)) {
        const visualRow = this.hot.toVisualRow(row);
        const visualColumn = this.hot.toVisualColumn(column);

        if (visualRow !== null && visualColumn !== null) {
          this.hot.markCellChanged(visualRow, visualColumn);
        }
      }

      return true;
    });
  }

  /**
   * Drops the committed values kept for an engine sheet the engine no longer has (the sheets bar removed the
   * sheet before `afterSheetTabRemove`): the engine gives a freed sheet id to the next sheet added, and that
   * sheet would show them as its own.
   */
  #dropRemovedEngineSheets() {
    const engine = this.#hiddenBaselines.size === 0
      ? null
      : (this.hot.getPlugin('formulas')?.engine ?? this.#hiddenBaselinesEngine);

    if (!engine) {
      return;
    }

    this.#hiddenBaselines.forEach((baselines, engineSheetId) => {
      if (engine.getSheetName(engineSheetId) === undefined) {
        baselines.clear();
        this.#hiddenBaselines.delete(engineSheetId);
      }
    });
  }

  /**
   * Returns the committed values kept for a sheet the grid does not show, created on first use.
   *
   * @param {number} sheetId The engine sheet id.
   * @returns {ImpactBaselines}
   */
  #getHiddenBaselines(sheetId: number): ImpactBaselines {
    let baselines = this.#hiddenBaselines.get(sheetId);

    if (baselines === undefined) {
      baselines = new ImpactBaselines(this.#impactBudget);
      this.#hiddenBaselines.set(sheetId, baselines);
      this.#hiddenBaselinesEngine = this.hot.getPlugin('formulas')?.engine ?? this.#hiddenBaselinesEngine;
    }

    return baselines;
  }

  /**
   * The sheet the session shown belongs to: the sheets bar's id of the sheet shown, or `-1` without it. A
   * committed value a session captures is that sheet's, and goes when its session is committed or discarded.
   *
   * @returns {number}
   */
  #getSessionOwner(): number {
    const sheets: SheetsView | undefined = this.hot.getPlugin('sheetsBar');

    return sheets?.getSheets().find(({ isActive }) => isActive)?.id ?? -1;
  }

  /**
   * Drops what the impact tracking holds for the session shown, as it ends (a commit, a discard, a load): the
   * committed values it captured, on this sheet and the hidden ones, and the sources it walked. The cells keep
   * their values on screen after a commit, so they are marked for the next paint first.
   */
  #dropSessionImpact() {
    if (this.#baselines === null) {
      return;
    }

    const owner = this.#getSessionOwner();

    this.#markBaselineCellsChanged();
    this.#baselines.dropOwner(owner);
    this.#hiddenBaselines.forEach(baselines => baselines.dropOwner(owner));
    this.#walkedSources.clear();
  }

  /**
   * Marks every formula cell of the sheet shown a committed value is held for, so `renderMode: 'onChange'`
   * takes its decoration off.
   */
  #markBaselineCellsChanged() {
    this.#getShownBaselines()?.entries().forEach(({ row: physicalRow, column: physicalColumn }) => {
      const row = this.hot.toVisualRow(physicalRow);
      const column = this.hot.toVisualColumn(physicalColumn);

      if (row !== null && column !== null) {
        this.hot.markCellChanged(row, column);
      }
    });
  }

  /**
   * Returns the `dependsOn` index, built from the column meta when a settings update, a load or a column insert
   * or removal dropped it. Each column that declares something unusable is reported once per build.
   *
   * @returns {DependsOnIndex}
   */
  #getDependsOnIndex(): DependsOnIndex {
    if (this.#dependsOnIndex !== null) {
      return this.#dependsOnIndex;
    }

    const columns = Array.from({ length: this.hot.columnIndexMapper.getNumberOfIndexes() }, (_, physicalColumn) => {
      // The option by the physical column, never by a visual index that may not exist. A column always has one
      // in the grid today (nothing trims columns), so the property is read through it.
      const visualColumn = this.hot.toVisualColumn(physicalColumn) ?? physicalColumn;

      return {
        prop: this.hot.colToProp(visualColumn) as CellProp,
        dependsOn: this.hot._getMetaManager().getColumnMeta(physicalColumn).dependsOn,
      };
    });

    if (this.#builtDependsOnIndex !== null && isSameDependsOnLayout(columns, this.#dependsOnColumns)) {
      this.#dependsOnIndex = this.#builtDependsOnIndex;

      return this.#dependsOnIndex;
    }

    const { index, problems } = DependsOnIndex.build(columns);

    problems.forEach(({ column, entry }) => {
      warnOnce(this.hot, `pendingChanges.dependsOn.${String(columns[column].prop)}.${String(entry)}`,
        `PendingChanges: the "dependsOn" option of column ${column} names something that is not another ` +
        'column of the grid. It must be an array of column properties. The entry was ignored.');
    });
    this.#dependsOnColumns = columns;
    this.#builtDependsOnIndex = index;
    this.#dependsOnIndex = index;

    return index;
  }

  /**
   * Returns the committed value of a cell that follows from the pending changes, wrapped so `undefined` can be a
   * value, or `null` when the cell is not a dependent: a formula cell a committed value is held for, or a cell
   * of a `dependsOn` column whose row holds a pending cell in a column it follows. A cell that is pending itself
   * (a formula the user overwrote, a computed column edited by hand) is never a dependent.
   *
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @returns {object|null}
   */
  #getImpactBaseline(row: number, column: number): { committed: unknown } | null {
    const baselines = this.#getShownBaselines();
    const address = baselines === null ? null : this.#toAddress(row, column);
    const physicalColumn = address === null ? null : this.hot.toPhysicalColumn(column);

    if (address === null || physicalColumn === null || this.#store.has(address.physicalRow, address.prop)) {
      return null;
    }

    const baseline = baselines!.get(address.physicalRow, physicalColumn);

    if (baseline !== undefined) {
      return { committed: baseline.committed };
    }

    if (this.#store.size === 0) {
      return null;
    }

    const precedents = this.#getDependsOnIndex().getPrecedents(physicalColumn);

    if (precedents.some(prop => this.#store.has(address.physicalRow, prop))) {
      return { committed: this.getCommittedDataAtCell(row, column) };
    }

    return null;
  }

  /**
   * Lists the cells of the sheet shown whose value follows from the pending changes and differs from the
   * committed one: the formula cells a committed value is held for, and the cells of `dependsOn` columns in
   * rows that hold a pending cell. Sorted by physical row, then by visual column. A cell with no visual row or
   * column is left out (its value is read through the visual cell), and so is a cell of an inserted or marked
   * row or column.
   *
   * @returns {object[]}
   */
  #collectAffected(): PendingAffectedCell[] {
    const baselines = this.#getShownBaselines();

    if (baselines === null || (this.#store.size === 0 && baselines.size === 0)) {
      return [];
    }

    const candidates = new Map<number, Set<number>>();
    const add = (physicalRow: number, physicalColumn: number) => {
      const columns = candidates.get(physicalRow) ?? new Set<number>();

      columns.add(physicalColumn);
      candidates.set(physicalRow, columns);
    };

    baselines.entries().forEach(({ row, column }) => add(row, column));

    const index = this.#store.size === 0 ? null : this.#getDependsOnIndex();

    if (index !== null && !index.isEmpty) {
      this.#store.forEachAddress((physicalRow, prop) => {
        index.getDependents(prop).forEach(physicalColumn => add(physicalRow, physicalColumn));
      });
    }

    const affected: Array<PendingAffectedCell & { column: number }> = [];

    candidates.forEach((physicalColumns, physicalRow) => {
      const row = this.hot.toVisualRow(physicalRow);

      physicalColumns.forEach((physicalColumn) => {
        const column = row === null ? null : this.hot.toVisualColumn(physicalColumn);
        const cell = column === null ? null : this.#readAffectedCell(row!, column);

        if (cell !== null) {
          affected.push({ physicalRow, column: column!, ...cell });
        }
      });
    });

    return affected
      .sort((a, b) => a.physicalRow - b.physicalRow || a.column - b.column)
      .map(({ physicalRow, prop, oldValue, newValue }) => ({ physicalRow, prop, oldValue, newValue }));
  }

  /**
   * Reads a candidate of `affected`: its property, its committed value and its value now, or `null` when it is
   * not a dependent, shows its committed value, or belongs to an inserted or marked row or column.
   *
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @returns {object|null}
   */
  #readAffectedCell(row: number, column: number): Omit<PendingAffectedCell, 'physicalRow'> | null {
    const baseline = this.#getImpactBaseline(row, column);

    if (baseline === null || (this.#hasStructure() && this.#structureKindOf(row, column) !== null)) {
      return null;
    }

    const newValue = this.hot.getDataAtCell(row, column);

    if (isSameImpactValue(baseline.committed, newValue)) {
      return null;
    }

    return { prop: this.hot.colToProp(column) as CellProp, oldValue: baseline.committed, newValue };
  }

  /**
   * What the "Revert change" context menu entry reads and calls.
   */
  #revertItemSource = {
    countStored: (): number => (this.#isActive ? this.#store.size : 0),
    forEachChanged: (callback: (physicalRow: number, prop: CellProp) => void) => {
      this.#store.forEachAddress((physicalRow, prop) => {
        if (!this.#isStructureCell(physicalRow, prop)) {
          callback(physicalRow, prop);
        }
      });
    },
    isChanged: (physicalRow: number, prop: CellProp): boolean => (
      this.#isRevertible(physicalRow, this.#toStoreProp(physicalRow, prop))
    ),
    revert: (cells: PendingCellAddress[]): boolean => this.#revertCells(cells),
  };

  /**
   * What the "Restore row" and "Restore column" context menu entries read and call.
   */
  #restoreItemSource = {
    // Every marked index, a row inserted and then marked included (it is in no list of the change set).
    getMarked: (axis: StructureAxis): readonly number[] => (
      this.#structure?.hasAny(REMOVED) === true ? this.#structure.indexesWith(axis, REMOVED) : []
    ),
    restore: (axis: StructureAxis, physicalIndexes: number[]): boolean => this.#unmark(axis, physicalIndexes),
  };

  /**
   * Keeps the committed values of the formula cells a change set can reach, before anything is written.
   *
   * @param {Array} changes The changes, as `[visualRow, prop, oldValue, newValue]`.
   * @param {string} [source] The change source.
   */
  #onBeforeChange = (changes: (CellChange | null)[], source?: string) => {
    if (this.#baselines === null || !this.#isActive || (source !== undefined && PASS_THROUGH_SOURCES.has(source))) {
      return;
    }

    const dataSource = this.hot._getDataSource();

    changes.forEach((change) => {
      const physicalRow = change === null ? null : this.hot.toPhysicalRow(change[0]);

      // A row past the last one has no record yet: nothing reads it.
      if (physicalRow !== null && physicalRow < this.hot.rowIndexMapper.getNumberOfIndexes()) {
        this.#captureFormulaBaselines(
          physicalRow, toOverlayProp(change![1] as CellProp, dataSource.modifyRowData(physicalRow)),
        );
      }
    });
  };

  /**
   * Drops the `dependsOn` index when the columns may have changed.
   *
   * @param {object} settings The settings of the update.
   */
  #onAfterUpdateSettings = (settings: Record<string, unknown>) => {
    if ('columns' in settings || 'data' in settings || 'dataSchema' in settings) {
      this.#dependsOnIndex = null;
    }

    if ('sheetsBar' in settings) {
      this.#dropOrphanedSheetSessions();
    }

    if ('columns' in settings) {
      this.#remapAccessorProps();
    }
  };

  /**
   * Notes the physical column of a `columns[].data` accessor function the first time a cell is held under it.
   *
   * @param {string|number|Function} prop The column property.
   */
  #noteAccessorColumn(prop: CellProp) {
    if (typeof prop !== 'function' || this.#accessorColumns.has(prop)) {
      return;
    }

    const column = this.#accessorToColumn(prop);

    if (column !== null) {
      const physicalColumn = this.hot.toPhysicalColumn(column);

      if (physicalColumn !== null) {
        this.#accessorColumns.set(prop, { physicalColumn, columnCount: this.hot.countCols() });
      }
    }
  }

  /**
   * Finds the accessor function that replaced one no column has any more: the one in the same physical column,
   * when the columns kept their number and that column is an accessor column too. Any other layout (a column
   * added or removed ahead of it, a property in its place) cannot say which column the cell belongs to now.
   *
   * @param {Function} accessor The accessor function no column has.
   * @returns {Function|null} Its replacement, or `null`.
   */
  #findReplacingAccessor(accessor: Exclude<CellProp, string | number>): CellProp | null {
    const noted = this.#accessorColumns.get(accessor);

    if (noted === undefined || noted.columnCount !== this.hot.countCols()) {
      return null;
    }

    const column = this.hot.toVisualColumn(noted.physicalColumn);
    const target: unknown = column === null ? null : this.hot.colToProp(column);

    return isAccessorProp(target) ? target : null;
  }

  /**
   * Returns the visual column a `columns[].data` accessor function belongs to now.
   *
   * @param {Function} accessor The accessor function.
   * @returns {number|null} The visual column, or `null` when no column has the function.
   */
  #accessorToColumn(accessor: Exclude<CellProp, string | number>): number | null {
    // Through `colToProp()`: the public `propToCol()` type takes no function. Read once per accessor.
    const columnCount = this.hot.countCols();

    for (let column = 0; column < columnCount; column += 1) {
      const prop: unknown = this.hot.colToProp(column);

      if (prop === accessor) {
        return column;
      }
    }

    return null;
  }

  /**
   * Moves the held cells of `columns[].data` accessor functions the columns no longer have to the property
   * their column has now: the cells are keyed by the function itself, so new instances of the same columns
   * would leave them where no column reads them, while a commit still wrote them through the old functions.
   * A cell whose column is gone is dropped, with a warning.
   */
  #remapAccessorProps() {
    const props = new Map<CellProp, CellProp | null>();

    this.#store.entries().forEach(({ prop }) => {
      if (typeof prop !== 'function' || props.has(prop) || this.#accessorToColumn(prop) !== null) {
        return;
      }

      props.set(prop, this.#findReplacingAccessor(prop));
    });

    if ([...props.values()].includes(null)) {
      warn('PendingChanges: a settings update removed columns that held pending changes. Those changes were ' +
        'dropped.');
    }

    this.#store.replaceProps(props);
    props.forEach((target) => {
      if (target !== null) {
        this.#noteAccessorColumn(target);
      }
    });
  }

  /**
   * Drops the sessions kept for sheets the sheets bar no longer has. A settings update that declares other
   * sheets, or turns the bar off, rebuilds the workbook with no hook per sheet, and sheet ids are never
   * reused, so such a session could never come back: it would only keep `hasChangesOnAnySheet()` answering
   * `true`.
   */
  #dropOrphanedSheetSessions() {
    const sheets: SheetsView | undefined = this.hot.getPlugin('sheetsBar');
    const liveIds = new Set(sheets?.enabled === true ? sheets.getSheets().map(sheet => sheet.id) : []);

    const dropsPending = [...this.#sheetSessions.keys()]
      .filter(sheetId => !liveIds.has(sheetId))
      .map(sheetId => this.#dropSheetSession(sheetId))
      .some(wasPending => wasPending);

    if (dropsPending) {
      warn('PendingChanges: The sheets of the sheets bar were replaced or the bar was turned off while sheets ' +
        'that are not shown held pending changes. They were dropped. Commit or discard them first.');
    }
  }

  /**
   * A sheet got another name. The engine and the committed formula text follow on their own (the engine
   * renames its references, the sheets bar rewrites the data); the pending formula text is known here only,
   * on the sheet shown and in the sessions kept for the others. Left with the old name, a commit would write
   * references to a sheet that no longer exists.
   *
   * @param {number} sheetId The renamed sheet.
   * @param {string} oldName Its name before.
   * @param {string} newName Its name now.
   */
  #onAfterSheetTabRename = (sheetId: unknown, oldName: unknown, newName: unknown) => {
    if (typeof oldName !== 'string' || typeof newName !== 'string') {
      return;
    }

    const nameText = formatSheetName(newName, !canReadSheetNameUnquoted(this.#getFormulasPlugin()?.engine, newName));
    const oldNameKey = oldName.toLowerCase();
    const rename = (value: unknown): unknown => (isFormulaText(value)
      ? rewriteSheetReferences(value, reference => (reference.name.toLowerCase() === oldNameKey ? nameText : null))
      : value);

    this.#store.entries().forEach(({ physicalRow, prop, oldValue, newValue }) => {
      const renamed = rename(newValue);

      if (renamed !== newValue) {
        this.#store.set(physicalRow, prop, oldValue, renamed);
      }
    });

    this.#sheetSessions.forEach((session) => {
      session.entries = session.entries
        .map(entry => ({ ...entry, oldValue: rename(entry.oldValue), newValue: rename(entry.newValue) }));
      session.committedEngineCells = session.committedEngineCells
        .map(cell => ({ ...cell, value: rename(cell.value) }));
    });

    // The rename wrote the committed text into the engine under every cell that holds a pending value
    // (`#rebaseCell()` noted them): the engine gets what the grid shows back.
    this.#syncFormulaEngine();
    this.hot.render();
  };

  /**
   * The Formulas plugin is about to let go of its engine, with the session still open: the engine gets the
   * committed values back, as a discard gives them, while the plugin can still write them. The session goes on
   * without the engine. A new engine the plugin binds later is filled from the data through the pending layer.
   */
  #onFormulaEngineDetach = () => {
    // A grid being destroyed has dropped its overlay already, and its index mappers and data with it: nothing
    // can be read or written any more (see "Known limits").
    const formulas = this.#getFormulasPlugin();

    // The plugin is being turned off, so `#getFormulaEngine()` no longer answers for it; it still writes here.
    // A sheet switch turns Formulas off for a sheet without formulas: the departing sheet keeps its pending
    // values in its engine sheet, as a sheet that is not shown does.
    if (
      formulas !== undefined && this.#store.size > 0 && this.hot._getValueOverlay() === this.#overlay &&
      this.#sheetSwitch === null
    ) {
      formulas._writeCellsToEngine(this.#toEngineChanges(({ oldValue, newValue }) => [newValue, oldValue], formulas));
    }
  };

  /**
   * The listeners of a hook that follows a physical row or column change start to run.
   */
  #onStructureListenersStart = () => {
    this.#structureWriteBack = true;
  };

  /**
   * The listeners of a hook that follows a physical row or column change have run.
   */
  #onStructureListenersEnd = () => {
    this.#structureWriteBack = false;
  };

  /**
   * An undo or a redo is through. It restored pending values with no hook (`#onOverlayRestore()`), and wrote
   * the data source under cells that keep their pending value (`#rebaseCell()`), which the Formulas plugin
   * handed to its engine: the engine gets what the grid shows for those cells.
   */
  #onAfterStepRestoreEngine = () => {
    const restored = this.#restoredChanges;

    this.#restoredChanges = [];
    this.#syncFormulaEngine();
    // No hook reports a restored pending value: the plugins that follow the shown values hear of it here.
    this.hot._notifyHeldChanges(this.#toGivenUpTuples(restored), RESTORE_SOURCE);
    // Last on `afterUndo` / `afterRedo`: a restore runs unrecorded, so no operation settles after it.
    this.#reportChanges();
  };

  /**
   * Notes that the sheets bar is about to switch sheets. Nothing changes yet: a listener can still refuse the
   * switch, and then no load follows and the microtask forgets the note.
   *
   * @param {number|null|boolean} oldSheetId The sheet being left, or `false` when a listener before this one
   * refused the switch.
   * @param {number} newSheetId The sheet being shown.
   */
  #onBeforeSheetTabChange = (oldSheetId: unknown, newSheetId: unknown) => {
    if (oldSheetId === false || typeof newSheetId !== 'number') {
      return;
    }

    const sheetSwitch: SheetSwitch = {
      from: typeof oldSheetId === 'number' ? oldSheetId : null,
      to: newSheetId,
      session: null,
      loaded: false,
      impact: [],
    };

    this.#sheetSwitch = sheetSwitch;
    this.hot._registerMicrotask(() => {
      if (this.#sheetSwitch === sheetSwitch) {
        this.#sheetSwitch = null;
      }
    });
  };

  /**
   * Captures the departing sheet's session, after the application's listeners of the capture and while the
   * grid still shows that sheet (the Formulas plugin is still bound to it, so the engine cells can be read).
   *
   * @param {number} sheetId The sheet being left.
   */
  #onAfterSheetTabStateCapture = (sheetId: unknown) => {
    if (this.#sheetSwitch !== null && this.#sheetSwitch.from === sheetId) {
      this.#sheetSwitch.session = this.#captureSession(this.#sessionData);
      this.#sheetSwitch.impact = this.#exportShownImpact();
    }
  };

  /**
   * The switch is through.
   */
  #onAfterSheetTabChange = () => {
    this.#sheetSwitch = null;
    // Once per switch, with the arriving sheet's session in place.
    this.#reportChanges();
  };

  /**
   * A removed sheet takes its kept session with it (its rows and its engine sheet are gone).
   *
   * @param {number} sheetId The removed sheet.
   */
  #onAfterSheetTabRemove = (sheetId: unknown) => {
    if (typeof sheetId === 'number' && this.#dropSheetSession(sheetId)) {
      warn('PendingChanges: a sheet with pending changes was removed. Its pending changes were dropped.');
    }
  };

  /**
   * Forgets what the plugin keeps for a sheet the sheets bar no longer has: its kept session, and the
   * committed values that session kept on the other sheets.
   *
   * @param {number} sheetId The sheet.
   * @returns {boolean} `true` when its kept session held pending changes.
   */
  #dropSheetSession(sheetId: number): boolean {
    const session = this.#sheetSessions.get(sheetId);

    // The committed values its session kept on the other sheets: the changes they followed are gone.
    this.#getShownBaselines()?.dropOwner(sheetId);
    this.#hiddenBaselines.forEach(baselines => baselines.dropOwner(sheetId));
    this.#dropRemovedEngineSheets();
    this.#sheetSessions.delete(sheetId);

    return session !== undefined && isSessionPending(session);
  }

  /**
   * A duplicate of a sheet starts with a copy of that sheet's session: its data is a copy of the sheet's data
   * (inserted and marked rows included), so the copy shows what the sheet shows.
   *
   * @param {number} sheetId The new sheet.
   * @param {string} name Its name.
   * @param {number|null} duplicateOfId The sheet it copies, or `null` for a new sheet.
   */
  #onAfterSheetTabAdd = (sheetId: unknown, name: unknown, duplicateOfId: unknown) => {
    if (typeof sheetId !== 'number' || typeof duplicateOfId !== 'number') {
      return;
    }

    const sheets: SheetsView | undefined = this.hot.getPlugin('sheetsBar');
    const isShown = sheets?.getSheets().find(({ id }) => id === duplicateOfId)?.isActive === true;
    const source = isShown ? this.#captureSession(null) : this.#sheetSessions.get(duplicateOfId);

    if (source === undefined || source === null) {
      return;
    }

    // The copy's engine sheet is another one; its first visit feeds it from its data through the pending layer.
    this.#sheetSessions.set(sheetId, {
      ...source,
      data: null,
      entries: source.entries.map(entry => ({ ...entry })),
      flags: { row: source.flags.row.slice(), column: source.flags.column.slice() },
      carried: { row: source.carried.row.slice(), column: source.carried.column.slice() },
      unvalidatedWrites: source.unvalidatedWrites.slice(),
      committedEngineCells: [],
    });
  };

  /**
   * Reads the session of the sheet shown, for keeping while another sheet is shown. `null` when it holds
   * nothing at all: such a sheet starts a fresh session on its return.
   *
   * @param {*} data The sheet's data array.
   * @returns {object|null}
   */
  #captureSession(data: unknown): SheetSession | null {
    const structure = this.#structure;
    const entries = this.#store.entries();
    const carried = this.#carried?.export() ?? { row: [], column: [] };
    const flags: SheetSession['flags'] = { row: [], column: [] };

    (['row', 'column'] as const).forEach((axis) => {
      const indexes = new Set([
        ...(structure?.indexesWith(axis, INSERTED) ?? []), ...(structure?.indexesWith(axis, REMOVED) ?? []),
      ]);

      indexes.forEach(index => flags[axis].push([index, structure!.flagsOf(axis, index)]));
    });

    if (entries.length === 0 && flags.row.length === 0 && flags.column.length === 0 && !this.#isActive) {
      return null;
    }

    return {
      data,
      rowCount: this.hot.rowIndexMapper.getNumberOfIndexes(),
      columnCount: this.hot.columnIndexMapper.getNumberOfIndexes(),
      entries,
      flags,
      carried,
      unvalidatedWrites: this.#unvalidatedWrites.slice(),
      isActive: this.#isActive,
      hasStarted: this.#hasStarted,
      committedEngineCells: this.#getFormulaEngine()?._toEngineCells(entries
        .filter(({ prop }) => typeof prop !== 'function')
        .map(({ physicalRow, prop, oldValue }): [number, string | number, unknown] => (
          [physicalRow, prop as string | number, oldValue]
        ))) ?? [],
    };
  }

  /**
   * The load of a sheet switch is through: the departing sheet keeps its session, and the arriving sheet's
   * comes back. Before the Formulas plugin's own listener feeds the engine from the loaded data, which it reads
   * through the pending layer, so the engine gets the arriving sheet's pending values. The undo history starts
   * over with the load, so the session's step group goes; its pending values stay.
   *
   * @param {object} sheetSwitch The switch.
   * @param {*} data The loaded data array.
   */
  #swapSheetSessions(sheetSwitch: SheetSwitch, data: unknown) {
    if (sheetSwitch.from !== null) {
      if (sheetSwitch.session === null) {
        this.#sheetSessions.delete(sheetSwitch.from);
      } else {
        this.#sheetSessions.set(sheetSwitch.from, sheetSwitch.session);
      }
    }

    const arriving = this.#sheetSessions.get(sheetSwitch.to) ?? null;

    this.#sheetSessions.delete(sheetSwitch.to);
    this.#dropCommitWait();
    this.#stashShownImpact(sheetSwitch.impact);
    this.#resetSession();
    this.#dropStepGroup();
    this.#isActive = this.getSetting('autoStart') === true;

    if (arriving !== null) {
      this.#restoreSession(arriving, data);
    }

    this.hot.markAllCellsChanged();
  }

  /**
   * Puts a kept session back on the sheet the grid shows again. A sheet whose data was replaced or resized while
   * it was not shown has other records under the kept physical indexes: its session ends, with a warning.
   *
   * @param {object} session The kept session.
   * @param {*} data The loaded data array.
   */
  #restoreSession(session: SheetSession, data: unknown) {
    const keepsRecords = (session.data === null || session.data === data) &&
      session.rowCount === this.hot.rowIndexMapper.getNumberOfIndexes() &&
      session.columnCount === this.hot.columnIndexMapper.getNumberOfIndexes();

    if (!keepsRecords) {
      if (isSessionPending(session)) {
        warnOnce(this.hot, 'pendingChanges.sheetDataReplaced',
          'PendingChanges: the data of a sheet with pending changes was replaced while the sheet was not shown. ' +
          'Its pending changes were dropped.');
      }

      return;
    }

    const hide = this.#removedMode === 'hide';

    session.entries.forEach(({ physicalRow, prop, oldValue, newValue }) => {
      this.#store.set(physicalRow, prop, oldValue, newValue);
    });
    this.#noteRecords('row', session.entries.map(({ physicalRow }) => physicalRow));
    (['row', 'column'] as const).forEach((axis) => {
      [INSERTED, REMOVED].forEach((flag) => {
        const indexes = session.flags[axis].filter(([, flags]) => hasFlag(flags, flag)).map(([index]) => index);

        if (indexes.length > 0) {
          this.#structure?.addFlag(axis, indexes, flag, hide);
          this.#noteRecords(axis, indexes);
        }
      });
    });
    this.#carried?.import(session.carried);
    this.#unvalidatedWrites = session.unvalidatedWrites.slice();
    this.#isActive = session.isActive || this.#hasStructure();
    this.#hasStarted = session.hasStarted;
    this.#syncCellMetaListener();

    if (this.#hasStructure()) {
      this.#refreshMarkedMeta(false);
    }
  }

  /**
   * Ends the sessions of the sheets the sheets bar does not show, as the plugin is turned off: the formula
   * engine gets their committed values back. Their inserted rows and columns stay in their data (see Known
   * limits).
   */
  #endHiddenSheetSessions() {
    const sessions = [...this.#sheetSessions.values()];

    this.#sheetSessions.clear();

    if (!sessions.some(session => isSessionPending(session))) {
      return;
    }

    warnOnce(this.hot, 'pendingChanges.disabledWithHiddenChanges',
      'The PendingChanges plugin was disabled with pending changes on sheets that are not shown. ' +
      'They were discarded.');

    const cells = sessions.flatMap(session => session.committedEngineCells);

    if (cells.length > 0) {
      this.#getFormulasPlugin()?._writeEngineCells(cells);
    }
  }

  /**
   * Keeps the stored cells on their records while `disablePlugin()` removes the inserted rows.
   *
   * @param {number[]} removedIndexes The physical indexes the row index mapper removed.
   */
  #onDisablingRowsRemoved = (removedIndexes: number[]) => {
    this.#store.removeRows(removedIndexes);
  };

  /**
   * Keeps the stored cells on their records while `disablePlugin()` removes the inserted columns.
   *
   * @param {number[]} removedIndexes The physical indexes the column index mapper removed.
   */
  #onDisablingColumnsRemoved = (removedIndexes: number[]) => {
    if (this.hot.isColumnModificationAllowed()) {
      this.#store.removeColumns(removedIndexes);
    }
  };

  /**
   * Notes that UndoRedo starts to undo or redo a step. A listener that vetoed it ran before this one and handed
   * it `false`: nothing is restored, so nothing is noted, and a bypass write in the same task syncs the engine.
   * The microtask ends the note for a step whose replay a row or column hook vetoed, which fires no `after`
   * hook either.
   *
   * @param {*} step The step, or `false` when a listener before this one vetoed it.
   */
  #onBeforeStepRestore = (step: unknown) => {
    if (step === false) {
      return;
    }

    this.#isRestoringStep = true;
    this.hot._registerMicrotask(() => {
      this.#isRestoringStep = false;
    });
  };

  /**
   * Notes that UndoRedo finished undoing or redoing a step, and puts the carried flags back.
   *
   * @param {object} step The step.
   */
  #onAfterStepRestore = (step: unknown) => {
    this.#isRestoringStep = false;
    this.#reapplyCarriedFlags(isCommitStep(step));
    // Here and not per restored cell (`#onOverlayRestore()`): the snapshot the restore wrote can also bring
    // inserted or marked rows and columns back, or take the last ones away, with no code of the plugin
    // running, and the step is known here.
    this.#followRestoredSession(step);
  };

  /**
   * Does for a pending change an undo or a redo made what an edit does for its own: the first one of a
   * session fires `afterStartChanges`, and the step group follows whether something is pending.
   *
   * @param {object} step The step UndoRedo is undoing or redoing.
   */
  #followRestoredSession(step: unknown) {
    if (!this.#isSessionClean()) {
      this.#notifyStarted();
    }

    this.#syncStepGroup(step);
  }

  /**
   * Puts the flags of the carried rows and columns back after a restore UndoRedo made. The restore wrote the
   * flag maps of the moment its step describes, and no step describes a carried flag: the undo of the commit
   * that carried a mark over goes back to before the session that made the mark, and an older step that
   * inserted or removed rows has every map written back.
   *
   * After a commit step, in either direction, nothing is pending but what is carried now, so every other
   * flag goes: a redo of a commit would otherwise bring back the marks that commit carried over then, also
   * the ones a discard has taken off since.
   *
   * @param {boolean} isCommit Whether the restored step holds a commit.
   */
  #reapplyCarriedFlags(isCommit: boolean) {
    const structure = this.#structure;
    const carried = this.#carried;

    if (structure === null || carried === null || (carried.isEmpty && !(isCommit && this.#hasStructure()))) {
      return;
    }

    const hide = this.#removedMode === 'hide';
    const axes: StructureAxis[] = ['row', 'column'];

    if (isCommit) {
      structure.reset(hide);
    }

    axes.forEach((axis) => {
      [INSERTED, REMOVED].forEach((flag) => {
        structure.addFlag(axis, carried.indexesWith(axis, flag), flag, hide);
        this.#noteRecords(axis, carried.indexesWith(axis, flag));
      });
    });
    // The session is open already: a carried row or column kept it open when the session before it ended.
    this.#refreshMarkedMeta();
  }

  /**
   * Notes that a load began: it restarts the index mappers, and the flags that resets are not put back.
   */
  #onBeforeLoadData = () => {
    this.#isLoadingData = true;
  };

  /**
   * A load replaces the data the pending values described, so the session ends silently.
   *
   * @param {Array} data The loaded data array.
   */
  #onAfterLoadData = (data: unknown) => {
    this.#isLoadingData = false;
    this.#dependsOnIndex = null;
    this.#sessionData = data;

    // A sheet switch loads the arriving sheet: the departing session is kept for its sheet, the arriving one
    // comes back. Any other load ends the session of the sheet shown, and only that one.
    if (this.#sheetSwitch !== null && !this.#sheetSwitch.loaded) {
      this.#sheetSwitch.loaded = true;
      this.#swapSheetSessions(this.#sheetSwitch, data);

      return;
    }

    this.#endSessionSilently();
    this.#reportChanges();
  };

  /**
   * Notes the row object each of the rows has now, so a data update that brings the same array back can tell a
   * record that moved (`#hasShiftedRecords()`). Rows only: a column has no record.
   *
   * @param {string} axis `'row'` or `'column'`.
   * @param {number[]} physicalIndexes The physical indexes.
   */
  #noteRecords(axis: StructureAxis, physicalIndexes: readonly number[]) {
    const structure = this.#structure;

    if (axis !== 'row' || structure === null || physicalIndexes.length === 0) {
      return;
    }

    physicalIndexes.forEach((physicalRow) => {
      structure.noteRecord(physicalRow, this.#readRawRecord(physicalRow), this.#readKeyedRowId(physicalRow));
    });
  }

  /**
   * Returns the row object the data array holds at a physical index. Read past the `modifyRowData` hook: a
   * listener may hand out a new object on every call, which says nothing about whether the record moved.
   *
   * @param {number} physicalRow The physical row index.
   * @returns {*}
   */
  #readRawRecord(physicalRow: number): unknown {
    const data = this.hot._getDataSource().data as unknown;

    return Array.isArray(data) ? data[physicalRow] : undefined;
  }

  /**
   * Reads the id the `rowId` option reads from a row's record: the option set to a property or a function.
   * Generated ids (`rowId: true`) belong to the row index, not to the record, so they read as none.
   *
   * @param {number} physicalRow The physical row index.
   * @returns {*} The id, or `null`.
   */
  #readKeyedRowId(physicalRow: number): unknown {
    const { rowId } = this.hot.getSettings();

    return typeof rowId === 'string' || typeof rowId === 'function' ? this.#readRowId(physicalRow) : null;
  }

  /**
   * Notes the number of physical rows, and the records of the rows of the session, before a data update
   * rebuilds the index maps.
   */
  #onBeforeUpdateData = () => {
    this.#rowCountBeforeUpdate = this.hot.rowIndexMapper.getNumberOfIndexes();
    this.#hadChangesBeforeUpdate = this.hasChanges();
    this.#notedBeforeUpdate = this.#structure !== null && this.#hadChangesBeforeUpdate ?
      this.#structure.takeNotedRecords() : null;
  };

  /**
   * Tells whether the same array came back from a data update with its records moved: a row that holds a
   * pending cell or carries a flag holds another row object than when it joined the session (rows were spliced
   * off ahead of it in place, or the array was reordered). Rows spliced off the end move no record, and the
   * index maps drop their flags and records and the store their cells, so the session goes on. Unless a row
   * the update cut off the end is still in the array at a lower index (a row spliced off the middle moved it
   * up): the records noted before the update tell (`Structure#hasCutOffMovedRecords()`). Compared by
   * identity, so a session with marks only is checked too, and an equal value on another record is not taken
   * for the same record. The row count does not decide it: rows spliced off and as many appended, or a
   * `reverse()`, keep the count and move every record.
   *
   * The rows are read from the data array itself, not through `modifyRowData`: a listener may hand out a new
   * object on every call. A row whose object was replaced counts as the same record when the `rowId` option
   * reads the same id from it (a property or a function; generated ids follow the row index).
   *
   * @param {number|null} rowCountBefore The number of physical rows before the update.
   * @returns {boolean}
   */
  #hasShiftedRecords(rowCountBefore: number | null): boolean {
    if (rowCountBefore === null) {
      return false;
    }

    const structure = this.#structure;
    const notedBefore = this.#notedBeforeUpdate;
    const readId = (physicalRow: number) => this.#readKeyedRowId(physicalRow);

    if (structure === null) {
      return false;
    }

    if (structure.hasMovedRecords(physicalRow => this.#readRawRecord(physicalRow), readId)) {
      return true;
    }

    const rows = this.hot._getDataSource().data as unknown;

    return notedBefore !== null && Array.isArray(rows) && structure.hasCutOffMovedRecords(notedBefore, rows, readId);
  }

  /**
   * A data update with another array replaces the records the pending values and the flags described, so the
   * session ends as on a load: nothing is removed and no hook fires. Kept, a flag would sit on another record,
   * and a commit or a discard would remove that record. The same array sent again keeps the session: a
   * framework wrapper sends its `data` prop on every render, and the array holds the session's inserted rows.
   * Not when it comes back with its records moved (`#hasShiftedRecords()`): an application spliced rows off
   * ahead of a held cell in place, and the session's physical indexes name other records.
   *
   * @param {Array} data The data array the update brought.
   */
  #onAfterUpdateData = (data: unknown) => {
    const rowCountBefore = this.#rowCountBeforeUpdate;
    const keepsSession = data === this.#sessionData && !this.#hasShiftedRecords(rowCountBefore);
    // Asked before the update too: an update that brings fewer rows has dropped the pending cells of the rows
    // past the new end by now, and with them, maybe, all the session held.
    const hadChanges = this.#hadChangesBeforeUpdate || this.hasChanges();

    this.#rowCountBeforeUpdate = null;
    this.#notedBeforeUpdate = null;
    this.#hadChangesBeforeUpdate = false;

    if (keepsSession) {
      return;
    }

    this.#sessionData = data;

    if (hadChanges) {
      warnOnce(this.hot, 'pendingChanges.dataReplaced',
        'PendingChanges: updateData() or updateSettings() replaced the data while changes were pending. ' +
        'They were dropped. Commit or discard before replacing the data, or pass the same array.');
    }

    this.#endSessionSilently();
    this.#reportChanges();
  };

  /**
   * Moves the pending values of the rows after an insert with their records. The mapper fires this for every
   * physical insert, pending or not (a bypass, an UndoRedo replay), before its maps take the new slots.
   *
   * @param {number[]} insertedIndexes The physical indexes the row index mapper inserted.
   * @param {'start'|'end'} [mode] Where the rows go.
   */
  #onRowIndexesInserted = (insertedIndexes: number[], mode: 'start' | 'end' = 'start') => {
    this.#noteShift('row', null);

    if (insertedIndexes.length === 0) {
      return;
    }

    const countBefore = this.hot.rowIndexMapper.getNumberOfIndexes() - insertedIndexes.length;
    const firstRow = getFirstInsertedIndex(insertedIndexes, mode, countBefore);

    this.#store.insertRows(firstRow, insertedIndexes.length);
    this.#remapImpact('row', row => (row >= firstRow ? row + insertedIndexes.length : row));
    this.#remapRestoredChanges(row => (row >= firstRow ? row + insertedIndexes.length : row));
  };

  /**
   * Moves the cells an undo or a redo restored (`#restoredChanges`) with their records, when the same restore
   * goes on to insert or remove rows. A cell of a removed row is dropped: its row is gone from the grid.
   *
   * @param {Function} toRowAfter Maps a physical row to its index after the change, or to `null`.
   */
  #remapRestoredChanges(toRowAfter: (physicalRow: number) => number | null) {
    if (this.#restoredChanges.length === 0) {
      return;
    }

    this.#restoredChanges = this.#restoredChanges.reduce<ShownValueChange[]>((moved, change) => {
      const physicalRow = toRowAfter(change.physicalRow);

      if (physicalRow !== null) {
        moved.push({ ...change, physicalRow });
      }

      return moved;
    }, []);
  }

  /**
   * Drops the pending values of removed rows and moves the later ones up.
   *
   * @param {number[]} removedIndexes The physical rows the row index mapper removed.
   */
  #onRowIndexesRemoved = (removedIndexes: number[]) => {
    this.#noteShift('row', removedIndexes);
    this.#store.removeRows(removedIndexes);
    this.#remapImpact('row', toIndexAfterRemoval(removedIndexes));
    this.#remapRestoredChanges(toIndexAfterRemoval(removedIndexes));
  };

  /**
   * Moves the pending values of array data after a column insert. Only array rows with no `columns`
   * option can gain a column, and there a numeric prop is the physical column.
   *
   * @param {number[]} insertedIndexes The physical indexes the column index mapper inserted.
   * @param {'start'|'end'} [mode] Where the columns go.
   */
  #onColumnIndexesInserted = (insertedIndexes: number[], mode: 'start' | 'end' = 'start') => {
    this.#noteShift('column', null);

    if (insertedIndexes.length === 0) {
      return;
    }

    const countBefore = this.hot.columnIndexMapper.getNumberOfIndexes() - insertedIndexes.length;
    const firstColumn = getFirstInsertedIndex(insertedIndexes, mode, countBefore);

    // The committed values are kept by physical column, which every insert moves, and so does the index.
    this.#remapImpact('column', column => (column >= firstColumn ? column + insertedIndexes.length : column));
    this.#dependsOnIndex = null;

    if (this.hot.isColumnModificationAllowed()) {
      this.#store.insertColumns(firstColumn, insertedIndexes.length);
    }
  };

  /**
   * Drops the pending values of removed columns of array data and moves the later ones.
   *
   * @param {number[]} removedIndexes The physical columns the column index mapper removed.
   */
  #onColumnIndexesRemoved = (removedIndexes: number[]) => {
    this.#noteShift('column', removedIndexes);
    this.#remapImpact('column', toIndexAfterRemoval(removedIndexes));
    this.#dependsOnIndex = null;

    if (this.hot.isColumnModificationAllowed()) {
      this.#store.removeColumns(removedIndexes);
    }
  };

  /**
   * An operation settled: one check for `afterUpdateChanges` covers every change it made.
   */
  #onOperationSettle = () => {
    this.#reportChanges();
  };

  /**
   * The store changed for the first time since the last check. Inside an operation the settle checks it;
   * outside one, the end of the task does, unless the caller checks first.
   */
  #onFirstStoreChange = () => {
    if (!this.hot._getOperationScope().isOpen()) {
      this.#queueChangeCheck();
    }
  };

  /**
   * Repaints after a flag map was written by someone else than the plugin.
   */
  #onStructureMapChange = () => {
    const structure = this.#structure;

    // The plugin's own writes and the shifts the mapper makes are known to the structure state.
    if (structure === null || !structure.takeForeignWrite()) {
      return;
    }

    if (this.#isRestoringStep || this.#isLoadingData) {
      // A restore UndoRedo made put the flags of another moment back, and a load brings other data: the new
      // flags stand. (A load ends the session in `afterLoadData`.)
      structure.dropReplacedFlags();

    } else if (!structure.restoreReplacedFlags()) {
      // The index mapper restarted with the data kept (a settings update that changes `columns` or
      // `dataSchema`), and an axis that held flags has another length now. Its flags cannot be put back, so the
      // session ends, as it does when the data is replaced: left half-valid, a commit or a discard would act
      // on what is left of it.
      warnOnce(this.hot, 'pendingChanges.layoutChanged',
        'PendingChanges: a settings update changed the columns of the grid while rows or columns were ' +
        'inserted or marked for removal. The pending changes were dropped. Commit or discard before it.');
      this.#endSessionSilently();
      this.#queueChangeCheck();

      return;
    }

    // A restore may bring the hiding maps of the other `removed` mode back with the marks.
    this.#syncRemovedView();
    // A restore runs with rendering suspended, so the render asked for here is made once, at its end.
    this.#refreshMarkedMeta(this.hot.isRenderSuspended());
  };

  /**
   * Flags the rows an insert created during the session. The hook carries the visual index of the first
   * created row, which core resolves from its physical index after the insert.
   *
   * @param {number} visualRow The visual index of the first created row.
   * @param {number} amount The number of created rows.
   * @param {string} [source] The change source.
   */
  #onAfterCreateRow = (visualRow: number, amount: number, source?: string) => {
    this.#flagInserted('row', this.hot.toPhysicalRow(visualRow), amount, source);
  };

  /**
   * Flags the columns an insert created during the session.
   *
   * @param {number} visualColumn The visual index of the first created column.
   * @param {number} amount The number of created columns.
   * @param {string} [source] The change source.
   */
  #onAfterCreateCol = (visualColumn: number, amount: number, source?: string) => {
    this.#flagInserted('column', this.hot.toPhysicalColumn(visualColumn), amount, source);
  };

  /**
   * Turns a row removal during the session into a mark: the rows stay in the data until `commit()`. Runs
   * after every other listener that can veto, so the list is final and an earlier veto shows as a
   * `false` first argument. Returning `false` makes core remove and journal nothing. A removal of nothing but
   * the filler rows `minRows` / `minSpareRows` appended goes ahead, as their insert was never flagged: core gives
   * them back that way when the option is lowered, and they are still trailing fillers when this runs.
   *
   * @param {number|boolean} index The visual index, or `false` after an earlier veto.
   * @param {number} amount The number of rows.
   * @param {number[]} physicalRows The physical rows to remove.
   * @param {string} [source] The change source.
   * @returns {boolean|undefined} `false` when the rows were marked.
   */
  #onBeforeRemoveRow = (index: number | boolean, amount: number, physicalRows: number[], source?: string) => {
    if (index !== false && source === COMMIT_SOURCE) {
      this.#countCommittedRemovals('row', physicalRows);
    }

    if (index === false || !this.#holdsStructure(source) ||
        physicalRows.every(physicalRow => this.hot._isTrailingFillerRow(physicalRow))) {
      return undefined;
    }

    this.#mark('row', physicalRows);
    this.#describePendingStep(physicalRows);

    return false;
  };

  /**
   * Turns a column removal during the session into a mark, as `#onBeforeRemoveRow` does for rows.
   *
   * @param {number|boolean} index The visual index, or `false` after an earlier veto.
   * @param {number} amount The number of columns.
   * @param {number[]} physicalColumns The physical columns to remove.
   * @param {string} [source] The change source.
   * @returns {boolean|undefined} `false` when the columns were marked.
   */
  #onBeforeRemoveCol = (index: number | boolean, amount: number, physicalColumns: number[], source?: string) => {
    if (index !== false && source === COMMIT_SOURCE) {
      this.#countCommittedRemovals('column', physicalColumns);
    }

    if (index === false || !this.#holdsStructure(source) ||
        physicalColumns.every(physicalColumn => this.hot._isTrailingFillerColumn(physicalColumn))) {
      return undefined;
    }

    this.#mark('column', physicalColumns);
    this.#describePendingStep(physicalColumns);

    return false;
  };

  /**
   * Gives every cell meta its own `readOnly` back before core snapshots what the user set on the cells (a
   * settings update clears the cell meta and replays that snapshot). Left forced, the plugin's `true` was read
   * as the user's own value and replayed, so the cell stayed read-only after its mark was gone. The metas are
   * extended again on the next read, which forces the marked ones again.
   */
  #onBeforeCellMetaSnapshot = () => {
    if (this.#forcedRefs.size > 0) {
      this.#restoreForcedReadOnly();
      this.hot._getMetaManager().invalidateMetaExtensions();
    }
  };

  /**
   * Makes a cell of a marked row or column read-only, and gives a cell whose mark is gone its own `readOnly`
   * back. Through meta, so the editor, Delete, paste, Autofill and the checkbox toggle all refuse the cell and
   * it carries `aria-readonly`. With nothing marked and nothing forced it costs two checks.
   *
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @param {object} cellProperties The cell meta, stamped with its physical row and column.
   */
  #onAfterGetCellMeta = (row: number, column: number, cellProperties: CellProperties) => {
    const structure = this.#structure;
    // Only marks matter here. A session that only inserted rows leaves this at two checks: a structural change
    // makes AutoColumnSize read the meta of every row it samples, which is every row of a large grid.
    const hasMarks = structure !== null && structure.hasAny(REMOVED);

    if (!hasMarks && this.#forcedRefs.size === 0) {
      return;
    }

    const original = this.#forcedReadOnly.get(cellProperties);

    // The meta is stamped with its physical row and column, so no index is translated.
    if (hasMarks && (hasFlag(structure.flagsOf('row', cellProperties.row), REMOVED) ||
        hasFlag(structure.flagsOf('column', cellProperties.col), REMOVED))) {
      // Only a stored meta is remembered: a transient one is thrown away after the read, with the forced value.
      if (original === undefined && this.#isStoredMeta(cellProperties)) {
        this.#trackForcedReadOnly(cellProperties);
      }

      if (cellProperties.readOnly !== true) {
        cellProperties.readOnly = true;
      }

    } else if (original !== undefined) {
      this.#restoreReadOnly(cellProperties, original);
      this.#forcedReadOnly.delete(cellProperties);
      this.#forcedRefs.delete(original.ref);
    }
  };

  /**
   * Records what a row removal of the plugin's own commit or discard really took (an application can still
   * veto one), ascending.
   *
   * @param {number} index The visual index.
   * @param {number} amount The number of rows.
   * @param {number[]} physicalRows The removed physical rows.
   * @param {string} [source] The change source.
   */
  #onAfterRemoveRow = (index: number, amount: number, physicalRows: number[], source?: string) => {
    if (source === COMMIT_SOURCE || source === DISCARD_SOURCE) {
      this.#structureRemovals.push({ axis: 'row', physicalIndexes: physicalRows.slice().sort((a, b) => a - b) });
    }
  };

  /**
   * Records what a column removal of the plugin's own commit or discard really took.
   *
   * @param {number} index The visual index.
   * @param {number} amount The number of columns.
   * @param {number[]} physicalColumns The removed physical columns.
   * @param {string} [source] The change source.
   */
  #onAfterRemoveCol = (index: number, amount: number, physicalColumns: number[], source?: string) => {
    if (source === COMMIT_SOURCE || source === DISCARD_SOURCE) {
      this.#structureRemovals.push({
        axis: 'column',
        physicalIndexes: physicalColumns.slice().sort((a, b) => a - b),
      });
    }
  };

  /**
   * Checks the `commitAsync()` wait after every validator answer.
   */
  #onPostAfterValidate = () => {
    this.#checkCommitWait();
  };

  /**
   * A bypass `setDataAtCell()` write is through: the Formulas plugin wrote its values into the engine, also
   * for the cells that keep their pending value.
   *
   * @param {Array[]|null} changes The applied changes.
   * @param {string} [source] The change source.
   */
  #onAfterBypassChange = (changes: CellChange[] | null, source?: string) => {
    // Inside an undo or a redo the engine is brought in line once, when the restore is through.
    if (source !== undefined && PASS_THROUGH_SOURCES.has(source) && !this.#isRestoringStep) {
      this.#syncFormulaEngine();
    }
  };

  /**
   * A bypass `setSourceDataAtCell()` write is through, as above.
   *
   * @param {Array[]} changes The written changes.
   * @param {string} [source] The change source.
   */
  #onAfterBypassSourceWrite = (changes: CellChange[], source?: string) => {
    if (source !== undefined && PASS_THROUGH_SOURCES.has(source) && !this.#isRestoringStep) {
      this.#syncFormulaEngine();
    }
  };

  /**
   * Validates the pending values a `setSourceDataAtCell()` call put into the store. It runs no validator, so
   * the cell meta still held the answer for the value before, and the gate would have read that.
   */
  #onAfterSetSourceDataAtCell = () => {
    const writes = this.#unvalidatedWrites;

    this.#unvalidatedWrites = [];
    writes.forEach(({ physicalRow, prop }) => this.#revalidateIfValidated(physicalRow, prop));
  };

  /**
   * Decorates a cell of an inserted or marked row or column, or a cell that holds a pending value, and takes
   * the decoration off a recycled cell element. Runs for every painted cell, so with nothing pending it costs
   * one attribute check, one size check, one read of the cached structure and one impact check; with inserted
   * or marked rows or columns two index translations and two map reads more, and no `isCellChanged()` while no
   * cell holds a pending value; with pending values one index translation (`isCellChanged()`) and two map
   * lookups; and with `showImpact` on, a cell that holds no pending value one committed-value lookup more.
   *
   * @param {HTMLTableCellElement} TD The rendered cell element.
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @param {string|number} prop The column property.
   * @param {*} value The cell value.
   * @param {object} cellProperties The cell meta object.
   */
  #onAfterRenderer = (
    TD: HTMLTableCellElement, row: number, column: number, prop: string | number, value: unknown,
    cellProperties: CellProperties,
  ) => {
    undecoratePendingCell(TD);

    const hasStructure = this.#hasStructure();

    if (this.#store.size === 0 && !hasStructure && !this.#holdsImpact()) {
      return;
    }

    const kind = hasStructure ? this.#structureKindOf(row, column) : null;

    if (kind !== null) {
      decorateStructureCell(TD, {
        kind,
        description: this.hot.getTranslatedPhrase(STRUCTURE_PHRASES[kind]) ?? '',
        withMarker: this.#carriesStructureMarker(kind, row, column),
        ariaTags: !!cellProperties.ariaTags,
      });

      return;
    }

    // Only rows or columns pending: no cell holds a value of its own, so `isCellChanged()` is not asked; a formula
    // dependent of a cell the session no longer holds can still keep a committed value.
    if (this.#store.size === 0) {
      if (this.#holdsImpact()) {
        this.#decorateImpact(TD, row, column, value, cellProperties);
      }

      return;
    }

    if (!this.isCellChanged(row, column)) {
      if (this.#baselines !== null) {
        this.#decorateImpact(TD, row, column, value, cellProperties);
      }

      return;
    }

    const previousText = this.#showPrevious ? this.#formatPrevious(row, column, value, cellProperties) : null;

    decoratePendingCell(TD, {
      description: this.hot.getTranslatedPhrase(PENDING_CHANGES_CELL_UNSAVED) ?? '',
      previousText,
      previousMessage: previousText
        ? this.hot.getTranslatedPhrase(PENDING_CHANGES_CELL_CHANGED_FROM, { value: previousText }) ?? ''
        : '',
      ariaTags: !!cellProperties.ariaTags,
    });
  };

  /**
   * Draws an inserted or marked row on its header.
   *
   * @param {number} row Visual row index.
   * @param {HTMLTableCellElement} TH The header element.
   */
  #onAfterGetRowHeader = (row: number, TH: HTMLTableCellElement) => {
    decorateStructureHeader(TH, row >= 0 ? this.#structureKindOf(row, -1) : null);
  };

  /**
   * Draws an inserted or marked column on its header. A header that spans several columns (a nested header
   * above them) names none of them, so it is left plain.
   *
   * @param {number} column Visual column index.
   * @param {HTMLTableCellElement} TH The header element.
   */
  #onAfterGetColHeader = (column: number, TH: HTMLTableCellElement) => {
    decorateStructureHeader(TH, column >= 0 && TH.colSpan <= 1 ? this.#structureKindOf(-1, column) : null);
  };

  /**
   * Takes a raw write into the store while a session is open.
   *
   * @param {number} physicalRow The physical row index.
   * @param {string|number|Function} prop The column property.
   * @param {*} value The value being written.
   * @param {*} committed What the data source holds now.
   * @param {string} [source] The change source.
   * @returns {boolean} `true` when the write went into the store.
   */
  #onOverlayWrite(
    physicalRow: number, prop: CellProp, value: unknown, committed: unknown, source?: string,
  ): boolean {
    if (!this.#isActive) {
      return false;
    }

    // The rows or columns moved in the data source, so the formula text the engine rewrote for them belongs
    // there too: held as pending, every formula below an inserted row became a changed cell, and a discard
    // left the data source with text for another layout. A cell that holds a pending value keeps the rewrite
    // as its pending value, below: that is the text the engine rewrote.
    if (source === FORMULA_WRITE_BACK_SOURCE && this.#isStructureWriteBack() && !this.#store.has(physicalRow, prop)) {
      return false;
    }

    // A renamed sheet: the committed formula text gets the new name in the data source. A cell that holds a
    // pending value keeps it over the new committed text (`#onAfterSheetTabRename` renames its references).
    if (isSheetRenameSource(source)) {
      if (this.#store.has(physicalRow, prop)) {
        this.#rebaseCell(physicalRow, prop, value);
      }

      return false;
    }

    const isReplay = source !== undefined && REPLAY_SOURCES.has(source);

    if (isReplay || (source !== undefined && PASS_THROUGH_SOURCES.has(source))) {
      // The committed value of this cell changes, so the committed results kept for its formula dependents no
      // longer hold, and the engine, which holds the pending values, cannot give the new ones.
      if (isReplay || source === BYPASS_SOURCE) {
        this.#dropDependentBaselines(physicalRow, prop);
      }

      // A merge covers the cell: its pending value would show nowhere and the commit would write it under the
      // merge, so it goes with the cleared value.
      if (source === MERGE_CELLS_SOURCE && this.#store.has(physicalRow, prop)) {
        this.#dropCoveredCell(physicalRow, prop);

        return false;
      }

      // The data source gets a new value under a cell the session holds: the user's value stays pending
      // over it. A replay does that when it undoes a write made before the session.
      if ((isReplay || source === BYPASS_SOURCE) && this.#store.has(physicalRow, prop)) {
        this.#rebaseCell(physicalRow, prop, value);
      } else if (this.#store.has(physicalRow, prop)) {
        // A summary result under a pending value is no new baseline, but the Formulas plugin hands it to the
        // engine, while the grid keeps showing the pending value.
        this.#noteEngineStaleCell(physicalRow, prop);
      }

      return false;
    }

    // The net for the writes no `beforeChange` precedes (`setSourceDataAtCell()`): a cell walked before returns
    // at once.
    this.#captureFormulaBaselines(physicalRow, prop);
    this.#noteAccessorColumn(prop);
    this.#store.set(physicalRow, prop, committed, value);
    // After the write: typing the committed value back leaves nothing pending.
    this.#syncStepGroup();
    this.#markDeclaredDependents(physicalRow, prop);
    this.#unvalidatedWrites.push({ physicalRow, prop });

    // A write no change set holds back (`setSourceDataAtCell()`) can open the session too: no `holdChanges`
    // call follows it. Owed, not fired: the operation's settle fires it once every write of the call is in
    // the store, as `holdChanges` does for a change set.
    if (this.#store.has(physicalRow, prop)) {
      this.#noteRecords('row', [physicalRow]);
      this.#isStartOwed = true;
    }

    return true;
  }

  /**
   * Drops the pending value of a cell a merge covers. The merge's own write clears the cell in the data source
   * and fires `afterChange`, so the plugins that follow the shown values hear of it there.
   *
   * @param {number} physicalRow The physical row index.
   * @param {string|number|Function} prop The column property.
   */
  #dropCoveredCell(physicalRow: number, prop: CellProp) {
    this.#store.delete(physicalRow, prop);
    this.#syncStepGroup();

    const cell = this.#toVisualCell(physicalRow, prop);

    if (cell !== null) {
      this.hot.markCellChanged(cell.row, cell.column);
    }
  }

  /**
   * Puts a cell of the session back as a recorded write left it (an undo or a redo of a pending edit). The
   * committed value is read now, not taken from the record: a bypass write may have changed it since, and a
   * cell that is not held shows it. Nothing happens with no session open: the layer the write was made in
   * is gone. Fires no hook, as a restore must not. UndoRedo validates every visible cell a restore changed,
   * so the cell is not noted in `#unvalidatedWrites`. What an edit does for the session besides (the step
   * group, `afterStartChanges`) is done once per restore, in `#onAfterStepRestore`.
   *
   * @param {number} physicalRow The physical row index.
   * @param {string|number|Function} prop The column property.
   * @param {boolean} held Whether the session holds the cell after the replay.
   * @param {*} value The value it holds then.
   */
  #onOverlayRestore(physicalRow: number, prop: CellProp, held: boolean, value: unknown) {
    if (!this.#isActive) {
      return;
    }

    // A redo writes the pending value into the formula engine afterwards, with no `beforeChange`.
    this.#captureFormulaBaselines(physicalRow, prop);

    const wasHeld = this.#store.has(physicalRow, prop);
    const pendingBefore = wasHeld ? this.#store.get(physicalRow, prop) : undefined;

    // First, so the read below reaches the data source: the store no longer holds the cell.
    this.#store.delete(physicalRow, prop);

    const committed = this.hot._getDataSource().getRawAtCellByProp(physicalRow, prop);

    if (held) {
      this.#store.set(physicalRow, prop, committed, value);
      this.#noteRecords('row', [physicalRow]);
    }

    const shownBefore = wasHeld ? pendingBefore : committed;
    const shownAfter = held ? value : committed;

    // By physical row: the same restore can still insert or remove rows, so the visual row is read once it
    // is through (`#onAfterStepRestoreEngine`).
    if (!Object.is(shownBefore, shownAfter)) {
      this.#restoredChanges.push({ physicalRow, prop, oldValue: shownAfter, newValue: shownBefore });
    }

    // No hook fires for a restored pending value, so the Formulas plugin does not hear of it.
    this.#noteEngineStaleCell(physicalRow, prop);

    const cell = this.#toVisualCell(physicalRow, prop);

    // The decoration is plugin state, which `renderMode: 'onChange'` cannot see.
    if (cell !== null) {
      this.hot.markCellChanged(cell.row, cell.column);
    }

    this.#markDeclaredDependents(physicalRow, prop);
  }

  /**
   * Holds `afterChange` back while a session is open, and only then: with no session every write went
   * to the source (`write()` declined it), so core must fire the call as usual.
   *
   * @param {Array} changes The applied changes.
   * @param {string} source The change source. A pass-through source wrote its whole set to the data source.
   * @returns {boolean} `true` when the `afterChange` call is held back.
   */
  #onOverlayHoldChanges(changes: CellChange[], source: string): boolean {
    // Core offers the call at the end of a change set it validated: its writes have their answers.
    this.#unvalidatedWrites = [];

    if (!this.#isActive || PASS_THROUGH_SOURCES.has(source) || isSheetRenameSource(source)) {
      return false;
    }

    // A cell of a `{ data: null }` column has no property, so its write never reached the layer: it is in
    // the data source, and its `afterChange` is due now.
    const written = changes.filter(change => hasNoProp(change));

    if (written.length === changes.length && changes.length > 0) {
      return false;
    }

    if (this.#store.size > 0 && changes.length > 0) {
      this.#notifyStarted();
    }

    if (written.length > 0) {
      this.hot.runHooks('afterChange', written, source);
    }

    return true;
  }
}
