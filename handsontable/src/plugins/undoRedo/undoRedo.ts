import type { HotInstance } from '../../core/types';
import type { OperationTransaction } from '../../core/operationScope';
import { stripOverlayChanges, type JournalOp } from '../../dataMap/dataJournal';
import { BasePlugin } from '../base';
import { Hooks } from '../../core/hooks';
import { deepClone } from '../../helpers/object';
import { warnOnce } from '../../helpers/console';
import { GridStateTracker, type GridStateSnapshot } from './snapshot/gridState';
import { createStep, type SelectionSnapshot, type StepRecord, type StepSelectionTarget } from './entry';
import { isStructural, restoreStep, type RestoreDirection } from './restore';
import { collectRestoredCells, toCellChanges, toVisibleCells, type RestoredCell } from './restoredCells';
import { addressesChangedColumn, type ColumnChangeTest } from './stepColumns';
import { copyRows, hasSameRows } from './sameRows';
import { haveSameIndexMaps } from '../../translations/indexMapperSnapshot';
import { LICENSE } from './feature.generated';

/**
 * `HotInstance` augmented with the internal `_getValueToValidate` method. It exists on the Core runtime
 * object but is intentionally NOT part of the public `HotInstance` type, so it is not exposed to
 * third-party code. The re-validation of restored cells reads the value it validates through it.
 */
type HotInstanceInternal = HotInstance & {
  _getValueToValidate(row: number, column: number): unknown;
};

const SHORTCUTS_GROUP = 'undoRedo';

export interface UndoRedoAction {
  actionType: string;
  /**
   * The source of the outermost operation the step records. An action registered through `done()`
   * carries only what it declares itself.
   */
  source?: string;
  /**
   * The name of every operation the step ran, the outermost one first.
   */
  operations?: string[];
  /**
   * The source of every operation the step ran, in the order of `operations`.
   */
  sources?: Array<string | undefined>;
  [key: string]: unknown;
}

export interface UndoRedoActionResult {
  wasUndone?: boolean;
}

/**
 * The shape of an action registered through `done()`: it knows how to reverse and replay itself.
 */
interface CustomAction {
  actionType?: string;
  canUndo?: (hot: HotInstance) => boolean;
  canRedo?: (hot: HotInstance) => boolean;
  undo: (hot: HotInstance, callback: (result?: UndoRedoActionResult) => void) => void;
  redo: (hot: HotInstance, callback: (result?: { wasRedone?: boolean }) => void) => void;
}

export const PLUGIN_KEY = 'undoRedo';
export const PLUGIN_PRIORITY = 1000;

/**
 * The change sources that never record an undo step: the undo and redo replays themselves, and the
 * rows and columns the grid adds on its own (`minSpareRows` and the like).
 */
const BLOCKED_SOURCES: ReadonlySet<string | undefined> = new Set(['UndoRedo.undo', 'UndoRedo.redo', 'auto']);

Hooks.getSingleton().register('beforeUndo');
Hooks.getSingleton().register('afterUndo');
Hooks.getSingleton().register('beforeRedo');
Hooks.getSingleton().register('afterRedo');

/**
 * What a transaction that ends a step group takes in when its step is recorded.
 */
interface GroupMerge {
  /**
   * The group.
   */
  group: object;
  /**
   * The journal entries the transaction had recorded when it asked for the merge. The cell changes a value
   * overlay took in them belong to the layer the group was recorded over, like the ones in the group's own
   * steps, so they are left out of the merged step. What the transaction records later is kept.
   */
  earlierEntries: ReadonlySet<JournalOp>;
  /**
   * The last of those entries, which can still grow: a later cell write may join it.
   */
  lastEarlierEntry: JournalOp | undefined;
  /**
   * How many cell changes that last entry held when the transaction asked.
   */
  lastEarlierChanges: number;
}

/**
 * Returns a transaction's journal without the cell changes a value overlay took before the transaction asked
 * to end a step group. Entries are shared unless changes were taken out of them.
 *
 * @param {JournalOp[]} journal The journal of the transaction (and of the ones that joined it).
 * @param {GroupMerge} merge What the transaction recorded when it asked.
 * @returns {JournalOp[]}
 */
function stripEarlierOverlayChanges(journal: JournalOp[], merge: GroupMerge): JournalOp[] {
  const stripped: JournalOp[] = [];

  journal.forEach((op) => {
    if (op.type !== 'cells' || !merge.earlierEntries.has(op)) {
      stripped.push(op);

      return;
    }

    const earlierChanges = op === merge.lastEarlierEntry ? merge.lastEarlierChanges : op.changes.length;
    const changes = op.changes.filter((delta, index) => index >= earlierChanges || delta.overlay === undefined);

    if (changes.length === op.changes.length) {
      stripped.push(op);

    } else if (changes.length > 0) {
      stripped.push({ ...op, changes });
    }
  });

  return stripped;
}

/**
 * Tells whether a value is a non-null object.
 *
 * @param {*} value The value to test.
 * @returns {boolean}
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/**
 * Tells whether a value is an action registered through `done()`.
 *
 * @param {*} value The value to test.
 * @returns {boolean}
 */
function isCustomAction(value: unknown): value is CustomAction {
  return isRecord(value) && typeof value.undo === 'function' && typeof value.redo === 'function';
}

/**
 * Tells whether a journal adds or removes rows and columns only at the end of each axis, the way the
 * grid's own `auto` rows do. Any other row or column change renumbers the rows and columns the
 * recorded steps address.
 *
 * Each entry tells it for itself (`atAxisEnd`, read when it was recorded): the axis lengths at settle
 * time also count what other steps changed while this journal's transaction waited for a validator.
 *
 * @param {JournalOp[]} journal The journal.
 * @returns {boolean}
 */
function changesOnlyAxisEnds(journal: JournalOp[]): boolean {
  return journal.every(op => (
    op.type !== 'insertRows' && op.type !== 'insertColumns' &&
    op.type !== 'removeRows' && op.type !== 'removeColumns'
  ) || op.atAxisEnd);
}

/**
 * The object form of the `undo` option.
 */
export interface UndoRedoSettings {
  /**
   * The largest number of steps the undo stack keeps: a whole number from `0` up, or `Infinity` (the
   * default). Past it, the oldest step is dropped; `0` keeps none. Any other value is ignored with a
   * warning, and the previous limit stays.
   */
  maxHistory?: number;
}

/**
 * Tells whether a value is a valid `maxHistory`.
 *
 * @param {*} value The value to test.
 * @returns {boolean}
 */
function isValidMaxHistory(value: unknown): value is number {
  return value === Infinity || (Number.isInteger(value) && (value as number) >= 0);
}

/**
 * @description
 * The UndoRedo plugin lets you undo and redo certain actions done in the table.
 *
 * The plugin is enabled by default. Each user action – an edit, a paste, a row removal, a sort, a
 * [`batch()`](@/api/core.md#batch) of calls – is recorded as one step. For the list of tracked actions and
 * the known limitations, see [Undo and redo](@/guides/accessories-and-menus/undo-redo/undo-redo.md).
 * @example
 * ```js
 * undo: true
 * ```
 * @class UndoRedo
 * @plugin UndoRedo
 */
export class UndoRedo extends BasePlugin {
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
   * Returns whether the plugin handles its own settings keys without a dedicated key list.
   */
  static get SETTING_KEYS(): true {
    return true;
  }

  /**
   * The list of registered action do undo.
   *
   * @private
   * @type {Array}
   */
  doneActions: unknown[] = [];

  /**
   * The list of registered action do redo.
   *
   * @private
   * @type {Array}
   */
  undoneActions: unknown[] = [];

  /**
   * Set while new actions must not be recorded.
   */
  #ignoreNewActions = false;

  /**
   * Captures and restores the grid state. Exists while the plugin is enabled.
   */
  #tracker: GridStateTracker | null = null;

  /**
   * The grid state after the last recorded (or restored) change – the state the next step starts from.
   */
  #lastState: GridStateSnapshot | null = null;

  /**
   * The dataset array the history was recorded on, as the last data load or update installed it.
   */
  #datasetArray: unknown[] | null = null;

  /**
   * A copy of the dataset array the history was recorded on: the rows the last data load or update, or the
   * last step that added or removed rows, left. A copy, because the application can reorder or replace the
   * rows of the live array in place, and the live array then no longer tells what the history was made on.
   * An `updateData()` call that brings the same rows keeps the history; one that brings other rows drops it.
   * It exists only while there is a history to protect: it is taken when a transaction opens, and dropped with
   * the history, so a wrapper that passes `data` on every render pays nothing for it.
   */
  #datasetRows: unknown[] | null = null;

  /**
   * What the plugin keeps for each recorded step, keyed by the step object the stacks hold.
   */
  #records = new WeakMap<object, StepRecord>();

  /**
   * The transactions that opened while new actions were ignored. Decided when a transaction opens, not
   * when it settles: a change waiting for a validator settles after the caller that asked to ignore it
   * has already returned.
   */
  #ignoredTransactions = new WeakSet<OperationTransaction>();
  /**
   * The structure epoch each transaction opened in. A transaction that outlives its epoch – a `batch()`
   * that calls `updateData()` – journaled changes to a dataset that is gone, so it is not recorded.
   */
  #openEpochs = new WeakMap<OperationTransaction, number>();

  /**
   * The selection each open transaction started with.
   */
  #selectionsBefore = new WeakMap<OperationTransaction, SelectionSnapshot>();

  /**
   * The structure epoch. A step is only ever restored in the epoch it was recorded in.
   */
  #epoch = 0;

  /**
   * The transactions that opened and have not settled yet – most often a change waiting for its
   * validator.
   */
  #pending = new Set<OperationTransaction>();

  /**
   * The transactions that settled while another one was held after it had already changed the grid,
   * listed under that one (the host). They are recorded in the host's step.
   */
  #joined = new Map<OperationTransaction, OperationTransaction[]>();

  /**
   * The largest number of steps the undo stack keeps (`undo: { maxHistory }`).
   */
  #maxHistory = Infinity;

  /**
   * The field each physical column showed when the recorded steps were made – what a `columns`
   * settings update is compared against. `null` while no recorded step is kept.
   */
  #columnProps: unknown[] | null = null;

  /**
   * Set when a `columns` settings update came while a transaction was pending, so its check could not
   * run. It runs once the last pending transaction settles.
   */
  #owesColumnsCheck = false;

  /**
   * The change sources another plugin asked never to record: writes that are not the user's actions. Kept
   * while the plugin is disabled, because the plugin that added one adds it once, when it is enabled itself.
   */
  #unrecordedSources = new Set<string>();

  /**
   * The open step group, or `null`. A plain object used as an identity: every step recorded while it is open
   * is tagged with it, and the tagged steps are the top run of the undo stack (and, once undone, the bottom
   * run of the redo stack), so they can be replaced by one step or removed without leaving a hole.
   */
  #stepGroup: object | null = null;

  /**
   * The group each tagged step belongs to. A step keeps its tag when it moves between the stacks.
   */
  #stepGroups = new WeakMap<object, object>();

  /**
   * The group each transaction closed while it ran (`_closeStepGroup()`): its own step still belongs to it.
   */
  #closedGroups = new WeakMap<OperationTransaction, object>();

  /**
   * The group each transaction's step takes in when it is recorded (`_mergeStepGroup()`), with the part of
   * the transaction's own journal that was written before it asked.
   */
  #mergingGroups = new WeakMap<OperationTransaction, GroupMerge>();

  /**
   * The flag that determines if new actions should be ignored.
   *
   * @private
   * @type {boolean}
   */
  get ignoreNewActions(): boolean {
    return this.#ignoreNewActions;
  }

  /**
   * Sets the flag that determines if new actions should be ignored.
   *
   * @private
   */
  set ignoreNewActions(value: boolean) {
    this.#ignoreNewActions = value;
  }

  /**
   * Checks if the plugin is enabled in the handsontable settings. This method is executed in {@link Hooks#beforeInit}
   * hook and if it returns `true` then the {@link UndoRedo#enablePlugin} method is called.
   *
   * @returns {boolean}
   */
  isEnabled(): boolean {
    return !!this.hot.getSettings().undo;
  }

  /**
   * Enables the plugin functionality for this Handsontable instance.
   */
  enablePlugin() {
    if (this.enabled) {
      return;
    }

    const scope = this.hot._getOperationScope();

    this.#maxHistory = this.#readMaxHistory(Infinity);
    this.#tracker = new GridStateTracker(this.hot);
    this.#lastState = null;
    scope.setJournaling(true);
    scope.addOpenListener(this.#onTransactionOpen);
    scope.addSettleListener(this.#onTransactionSettle);

    this.#setDatasetArray(this.hot.getSettings().data);

    this.addHook('afterChange', this.#onAfterChange);
    this.addHook('afterLoadData', this.#onAfterLoadData);
    this.addHook('afterUpdateData', this.#onAfterUpdateData);
    this.registerShortcuts();

    super.enablePlugin();
  }

  /**
   * Applies a settings update. Runs for every `updateSettings()` call (`SETTING_KEYS` is `true`), so it
   * must not disable and enable the plugin: `disablePlugin()` clears the history.
   *
   * @param {object} [newSettings] The settings passed to `updateSettings()`.
   */
  updatePlugin(newSettings?: Record<string, unknown>): void {
    if (newSettings !== undefined && 'undo' in newSettings) {
      this.#maxHistory = this.#readMaxHistory(this.#maxHistory);
    }

    // A lowered limit drops the oldest steps now, not only when the next one is recorded.
    this.#dropSteps(Math.max(0, this.doneActions.length - this.#maxHistory), 0);
    this.#checkSettingsUpdate(newSettings !== undefined && 'columns' in newSettings);

    super.updatePlugin(newSettings);
  }

  /**
   * Checks the history against a settings update right away, so the stacks and their hooks never
   * report steps that can no longer be restored. Settings that change the row count or the set of
   * index maps drop the whole history. A `columns` update that changes which field a column shows
   * drops only the steps that address such a column, with every step older than them, and keeps
   * the rest: a cell write is recorded by field, so it survives any reshape.
   *
   * It runs only while no transaction is pending. While one is, the next transaction to open checks
   * the row count and the index maps, and the `columns` check is owed: it runs once the last pending
   * transaction settles (`#owesColumnsCheck`).
   *
   * @param {boolean} namesColumns `true` when the update names `columns`.
   */
  #checkSettingsUpdate(namesColumns: boolean) {
    const tracker = this.#tracker;
    const lastState = this.#lastState;

    if (this.#pending.size > 0) {
      this.#owesColumnsCheck ||= namesColumns;

      return;
    }

    // An empty history has nothing to protect, and the next transaction captures the state anyway.
    // `updateSettings()` runs on every render in the React wrapper, so this skips a capture there.
    if (
      tracker === null || lastState === null ||
      (this.doneActions.length === 0 && this.undoneActions.length === 0)
    ) {
      return;
    }

    const current = tracker.capture();

    if (
      current.rows.length !== lastState.rows.length ||
      !haveSameIndexMaps(current.rows, lastState.rows) ||
      !haveSameIndexMaps(current.columns, lastState.columns)
    ) {
      this.#resetHistory();

      return;
    }

    const columnCountChanged = current.columns.length !== lastState.columns.length;

    if (columnCountChanged || namesColumns) {
      const recordedProps = this.#columnProps;
      const props = this.#readColumnProps();

      if (recordedProps === null) {
        // No recorded step says which fields it was made on, so a new column count cannot be checked.
        if (columnCountChanged) {
          this.#resetHistory();

          return;
        }
      } else if (
        recordedProps.length !== props.length || recordedProps.some((prop, column) => prop !== props[column])
      ) {
        const isChanged: ColumnChangeTest = physicalColumn => physicalColumn >= props.length ||
          physicalColumn >= recordedProps.length || recordedProps[physicalColumn] !== props[physicalColumn];

        this.#dropStepsWhere(record => addressesChangedColumn(this.hot, record, isChanged));
      } else if (!this.hot.isColumnModificationAllowed()) {
        // Every column shows the field it showed, but with `columns` set a column insert or removal
        // cannot be replayed anymore: `alter()` refuses it.
        this.#dropStepsWhere(record => record.journal.some(op => op.type === 'insertColumns' ||
          op.type === 'removeColumns'));
      }

      this.#columnProps = this.doneActions.length > 0 || this.undoneActions.length > 0 ? props : null;
    }

    // The update is a change made outside any step: the next step starts from it, and the check a
    // transaction runs when it opens compares against it.
    this.#lastState = current;
  }

  /**
   * Reads the field each physical column shows now. A column with no visual index gets a value of
   * its own, so it never compares equal.
   *
   * @returns {Array}
   */
  #readColumnProps(): unknown[] {
    const count = this.hot.columnIndexMapper.getNumberOfIndexes();
    const props = new Array<unknown>(count);

    for (let physicalColumn = 0; physicalColumn < count; physicalColumn += 1) {
      const visualColumn = this.hot.toVisualColumn(physicalColumn);

      props[physicalColumn] = visualColumn === null ? Symbol('trimmed column') : this.hot.colToProp(visualColumn);
    }

    return props;
  }

  /**
   * Drops every recorded step that fails the test, together with every step that can only be undone
   * or redone after it – so the stacks keep no hole. Legacy `done()` actions are kept unless such a
   * step sits above them.
   *
   * @param {Function} fails Tells whether a step cannot be restored anymore.
   */
  #dropStepsWhere(fails: (record: StepRecord) => boolean) {
    const lastFailing = (stack: unknown[]) => {
      for (let index = stack.length - 1; index >= 0; index -= 1) {
        const step = stack[index];
        const record = isRecord(step) ? this.#records.get(step) : undefined;

        if (record !== undefined && fails(record)) {
          return index;
        }
      }

      return -1;
    };

    this.#dropSteps(lastFailing(this.doneActions) + 1, lastFailing(this.undoneActions) + 1);
  }

  /**
   * Disables the plugin functionality for this Handsontable instance.
   */
  disablePlugin() {
    super.disablePlugin();
    this.clear();
    this.unregisterShortcuts();
    this.#stopRecording();
  }

  /**
   * Registers shortcuts responsible for performing undo/redo.
   *
   * @private
   */
  registerShortcuts() {
    const shortcutManager = this.hot.getShortcutManager();
    const gridContext = shortcutManager.getContext('grid');
    const runOnlyIf = (event?: KeyboardEvent): boolean => {
      return !(event?.altKey); // right ALT in some systems triggers ALT+CTR
    };
    const config = {
      runOnlyIf,
      group: SHORTCUTS_GROUP,
    };

    gridContext?.addShortcuts([{
      keys: [['Control/Meta', 'z']],
      callback: () => {
        this.undo();
      },
    }, {
      keys: [['Control/Meta', 'y'], ['Control/Meta', 'Shift', 'z']],
      callback: () => {
        this.redo();
      },
    }], { ...config });
  }

  /**
   * Unregister shortcuts responsible for performing undo/redo.
   *
   * @private
   */
  unregisterShortcuts() {
    const shortcutManager = this.hot.getShortcutManager();
    const gridContext = shortcutManager.getContext('grid');

    gridContext?.removeShortcutsByGroup(SHORTCUTS_GROUP);
  }

  /**
   * Stash information about performed actions.
   *
   * Every change made through the grid's API is recorded automatically. Use this method for a change
   * the grid cannot see – for example, state your own code keeps outside the grid – by registering an
   * action that knows how to reverse and replay itself.
   *
   * @example
   * ```js
   * // Register a custom action for state kept outside the grid.
   * function setUnits(units) {
   *   const undoRedo = hot.getPlugin('undoRedo');
   *   const previousUnits = currentUnits;
   *
   *   undoRedo.done(() => ({
   *     actionType: 'units',
   *     undo(instance, callback) {
   *       currentUnits = previousUnits;
   *       instance.render();
   *       callback();
   *     },
   *     redo(instance, callback) {
   *       currentUnits = units;
   *       instance.render();
   *       callback();
   *     },
   *   }), 'units');
   *
   *   currentUnits = units;
   *   hot.render();
   * }
   * ```
   * @fires Hooks#beforeUndoStackChange
   * @fires Hooks#afterUndoStackChange
   * @fires Hooks#beforeRedoStackChange
   * @fires Hooks#afterRedoStackChange
   * @param {Function} wrappedAction The action descriptor wrapped in a closure.
   * @param {string} [source] Source of the action. It is defined just for more general actions (not related to plugins).
   */
  done(wrappedAction: Function, source?: string) {
    if (this.#ignoreNewActions || this.#isBlockedSource(source)) {
      return;
    }

    // A wrappedAction returns `null` when the operation changed nothing. A no-op must not stack an
    // action, clear the redo stack, or fire any stack-change hook.
    const newAction: unknown = wrappedAction();

    if (newAction === null) {
      return;
    }

    this.#pushStep(newAction, source);
  }

  /**
   * Undo the last action performed to the table.
   *
   * @fires Hooks#beforeUndoStackChange
   * @fires Hooks#afterUndoStackChange
   * @fires Hooks#beforeRedoStackChange
   * @fires Hooks#afterRedoStackChange
   * @fires Hooks#beforeUndo
   * @fires Hooks#afterUndo
   */
  undo(): void {
    if (!this.isUndoAvailable()) {
      return;
    }

    const step = this.doneActions[this.doneActions.length - 1];
    const record = isRecord(step) ? this.#records.get(step) : undefined;

    if (record === undefined) {
      this.#undoCustomAction();

      return;
    }

    if (this.#dropIfStale(record) || !this.#canRestore(record.before)) {
      return;
    }

    // As for a redo, the stack changes only once every `beforeUndo` listener accepts the step: a
    // vetoed undo stays available.
    // A listener of any hook below can destroy the grid, which clears `this.hot` and the stacks.
    if (this.hot.runHooks('beforeUndo', step) === false || !this.hot) {
      return;
    }

    this.#takeStep(this.doneActions, 'beforeUndoStackChange', 'afterUndoStackChange');

    if (!this.hot) {
      return;
    }

    const undoneActionsCopy = this.undoneActions.slice();

    this.hot.runHooks('beforeRedoStackChange', undoneActionsCopy);

    // A listener that vetoes a row or column change of the replay leaves the grid as it was, and the
    // step goes back where it came from.
    const wasUndone = this.#restore(record, 'undo');

    if (!this.hot) {
      return;
    }

    if (wasUndone) {
      this.undoneActions.push(step);
    } else {
      this.#putBackStep(this.doneActions, step, 'beforeUndoStackChange', 'afterUndoStackChange');
    }

    if (!this.hot) {
      return;
    }

    this.hot.runHooks('afterRedoStackChange', undoneActionsCopy, this.undoneActions.slice());

    if (wasUndone && this.hot) {
      this.hot.runHooks('afterUndo', step);
    }
  }

  /**
   * Redo the previous action performed to the table (used to reverse an undo).
   *
   * @fires Hooks#beforeUndoStackChange
   * @fires Hooks#afterUndoStackChange
   * @fires Hooks#beforeRedoStackChange
   * @fires Hooks#afterRedoStackChange
   * @fires Hooks#beforeRedo
   * @fires Hooks#afterRedo
   */
  redo(): void {
    if (!this.isRedoAvailable()) {
      return;
    }

    const step = this.undoneActions[this.undoneActions.length - 1];
    const record = isRecord(step) ? this.#records.get(step) : undefined;

    if (record === undefined) {
      this.#redoCustomAction();

      return;
    }

    if (this.#dropIfStale(record) || !this.#canRestore(record.after)) {
      return;
    }

    // The stack changes only once every `beforeRedo` listener accepts the step: a vetoed redo stays
    // available, to be retried once the condition that vetoed it no longer applies.
    // A listener of any hook below can destroy the grid, which clears `this.hot` and the stacks.
    if (this.hot.runHooks('beforeRedo', step) === false || !this.hot) {
      return;
    }

    this.#takeStep(this.undoneActions, 'beforeRedoStackChange', 'afterRedoStackChange');

    if (!this.hot) {
      return;
    }

    const doneActionsCopy = this.doneActions.slice();

    this.hot.runHooks('beforeUndoStackChange', doneActionsCopy);

    const wasRedone = this.#restore(record, 'redo');

    if (!this.hot) {
      return;
    }

    if (wasRedone) {
      this.doneActions.push(step);
      this.#trimUndoStack();
    } else {
      this.#putBackStep(this.undoneActions, step, 'beforeRedoStackChange', 'afterRedoStackChange');
    }

    if (!this.hot) {
      return;
    }

    this.hot.runHooks('afterUndoStackChange', doneActionsCopy, this.doneActions.slice());

    if (wasRedone && this.hot) {
      this.hot.runHooks('afterRedo', step);
    }
  }

  /**
   * Checks if undo action is available. It is not while an action that already changed the grid
   * waits for an asynchronous validator: the grid then holds half of a step no recorded state
   * describes.
   *
   * @returns {boolean} Return `true` if undo can be performed, `false` otherwise.
   */
  isUndoAvailable(): boolean {
    return this.doneActions.length > 0 && !this.#hasHeldChange();
  }

  /**
   * Checks if redo action is available. It is not while an action that already changed the grid
   * waits for an asynchronous validator: the grid then holds half of a step no recorded state
   * describes.
   *
   * @returns {boolean} Return `true` if redo can be performed, `false` otherwise.
   */
  isRedoAvailable(): boolean {
    return this.undoneActions.length > 0 && !this.#hasHeldChange();
  }

  /**
   * Clears undo and redo history.
   */
  clear(): void {
    this.doneActions.length = 0;
    this.undoneActions.length = 0;
    this.#columnProps = null;
  }

  /**
   * Makes a change source one that never records an undo step, the way the grid's own `auto` rows do not.
   * It is judged by the source of the outermost operation: such a write made inside another action is part
   * of that action's step. As for `auto`, a row or column such a write adds or removes anywhere but at the
   * end of its axis drops the history.
   *
   * @private
   * @param {string} source The change source.
   */
  _addUnrecordedSource(source: string): void {
    this.#unrecordedSources.add(source);
  }

  /**
   * Takes back {@link UndoRedo#_addUnrecordedSource}.
   *
   * @private
   * @param {string} source The change source.
   */
  _removeUnrecordedSource(source: string): void {
    this.#unrecordedSources.delete(source);
  }

  /**
   * Opens a step group: every step recorded from now on belongs to it, until it is closed, merged or dropped.
   * Does nothing while a group is open, or while the plugin is disabled. A history reset does not close it:
   * what is recorded after the reset still belongs to it.
   *
   * A group that was closed with its steps left on the stacks is opened again, not replaced by a new one,
   * in two cases: when `step` is one of its steps (the caller reopens the group because an undo or a redo of
   * that step brought its state back), and when the operation that runs now is the one that closed it.
   *
   * @private
   * @param {object} [step] A step whose group is to be opened again, when it has one.
   */
  _beginStepGroup(step?: unknown): void {
    if (!this.enabled || this.#stepGroup !== null) {
      return;
    }

    const transaction = this.hot._getOperationScope().current();
    const ofStep = isRecord(step) ? this.#stepGroups.get(step) : undefined;
    const closedHere = transaction === null ? undefined : this.#closedGroups.get(transaction);

    this.#stepGroup = ofStep ?? closedHere ?? {};
  }

  /**
   * Closes the open step group and leaves its steps where they are, still its own: what is recorded from now
   * on belongs to no group. The step of the operation that runs now is the group's last one. Used when the
   * caller has nothing left for the group to end (a session with nothing pending anymore), so that later
   * steps are not removed or merged with it. Does nothing with no group open.
   *
   * @private
   */
  _closeStepGroup(): void {
    const group = this.#stepGroup;
    const transaction = this.hot._getOperationScope().current();

    this.#stepGroup = null;

    if (group !== null && transaction !== null) {
      this.#closedGroups.set(transaction, group);
    }
  }

  /**
   * Closes the open step group and removes its steps from both stacks, without undoing them: the caller put
   * the grid back itself, and what it left of the group's changes becomes a change made outside any step.
   * The stack hooks announce it, and cannot veto it. When the grid then has another row or column count, or
   * other index maps, than before the group's first step, the older steps no longer describe it and the
   * whole history is dropped. Does nothing with no group open.
   *
   * @private
   * @fires Hooks#beforeUndoStackChange
   * @fires Hooks#afterUndoStackChange
   * @fires Hooks#beforeRedoStackChange
   * @fires Hooks#afterRedoStackChange
   */
  _dropStepGroup(): void {
    const group = this.#stepGroup;

    this.#stepGroup = null;

    if (group !== null) {
      this.#dropGroupSteps(group);
    }
  }

  /**
   * Closes the open step group and makes the operation that runs now end it: when that operation's step is
   * recorded, the group's steps at the top of the undo stack are replaced by it. The one step that results
   * starts where the group's first step started and holds every data change the group made, without the cell
   * changes a value overlay took in the group's steps (they never reached the data source). Its undo is the
   * undo of every step it took in, from the last to the first.
   *
   * Call it inside an operation, before the operation changes anything it wants in the step as its own:
   * the cell changes a value overlay took in the operation before the call are left out too, as the group's
   * are (an edit made earlier in the `batch()` that ends the group). The merge waits for the operation's
   * step: an operation that settles later (a write of it waits for a validator) merges then, and one that
   * records no step drops the group's steps the way {@link UndoRedo#_dropStepGroup} does. So does a call made
   * outside any operation. Does nothing with no group open.
   *
   * @private
   * @fires Hooks#beforeUndoStackChange
   * @fires Hooks#afterUndoStackChange
   * @fires Hooks#beforeRedoStackChange
   * @fires Hooks#afterRedoStackChange
   */
  _mergeStepGroup(): void {
    const group = this.#stepGroup;
    const transaction = this.hot._getOperationScope().current();

    this.#stepGroup = null;

    if (group === null) {
      return;
    }

    if (transaction === null) {
      this.#dropGroupSteps(group);

      return;
    }

    const lastEntry = transaction.journal[transaction.journal.length - 1];

    this.#mergingGroups.set(transaction, {
      group,
      earlierEntries: new Set(transaction.journal),
      lastEarlierEntry: lastEntry,
      lastEarlierChanges: lastEntry?.type === 'cells' ? lastEntry.changes.length : 0,
    });
  }

  /**
   * Returns the records of a group's steps at the top of the undo stack, the oldest first.
   *
   * @param {object} [group] The group.
   * @returns {StepRecord[]} An empty list for no group.
   */
  #readGroupRun(group: object | undefined): StepRecord[] {
    const run: StepRecord[] = [];

    if (group === undefined) {
      return run;
    }

    const count = this.#countGroupRun(this.doneActions, group, true);

    for (let index = this.doneActions.length - count; index < this.doneActions.length; index += 1) {
      const step = this.doneActions[index];
      const record = isRecord(step) ? this.#records.get(step) : undefined;

      // Every tagged step has a record: only a recorded step is tagged.
      if (record !== undefined) {
        run.push(record);
      }
    }

    return run;
  }

  /**
   * Counts the steps of a group at one end of a stack: the top of the undo stack, the bottom of the redo
   * stack. A legacy `done()` action is never tagged, so it ends the run.
   *
   * @param {Array} stack The stack.
   * @param {object} group The group.
   * @param {boolean} fromTop `true` to count down from the top.
   * @returns {number}
   */
  #countGroupRun(stack: unknown[], group: object, fromTop: boolean): number {
    let count = 0;

    while (count < stack.length) {
      const step = stack[fromTop ? stack.length - 1 - count : count];

      if (!isRecord(step) || this.#stepGroups.get(step) !== group) {
        break;
      }

      count += 1;
    }

    return count;
  }

  /**
   * Tells whether a stack holds a step of a group.
   *
   * @param {Array} stack The stack.
   * @param {object} group The group.
   * @returns {boolean}
   */
  #holdsGroupStep(stack: unknown[], group: object): boolean {
    return stack.some(step => isRecord(step) && this.#stepGroups.get(step) === group);
  }

  /**
   * Removes a group's steps from both stacks and makes the current grid state the one the next step starts
   * from, or drops the history when the grid no longer has the shape the older steps were recorded on.
   *
   * @param {object} group The group.
   */
  #dropGroupSteps(group: object) {
    const undoCount = this.#countGroupRun(this.doneActions, group, true);
    const redoCount = this.#countGroupRun(this.undoneActions, group, false);
    const firstIndex = this.doneActions.length - undoCount;
    const firstStep = this.doneActions[firstIndex];
    const baseline = isRecord(firstStep) ? this.#records.get(firstStep)?.before : undefined;

    this.#dropFromStack(this.doneActions, undoCount, 'beforeUndoStackChange', 'afterUndoStackChange', firstIndex);

    // A stack-change listener can destroy the grid, which clears `this.hot` and the stacks.
    if (!this.hot) {
      return;
    }

    this.#dropFromStack(this.undoneActions, redoCount, 'beforeRedoStackChange', 'afterRedoStackChange');

    if (!this.hot) {
      return;
    }

    // A legacy `done()` action ends a run, so a step of the group can sit under one. It cannot be taken out
    // without leaving a hole, and left there it would be undone or redone against a grid the caller put
    // back itself: the undo of a row insert whose row is gone already removes another record.
    if (this.#holdsGroupStep(this.doneActions, group) || this.#holdsGroupStep(this.undoneActions, group)) {
      this.#resetHistory();

      return;
    }

    // `#columnProps` needs no reset here: every settings update drops it while both stacks are empty
    // (`#dropSteps()` from `updatePlugin()`), before anything compares it.
    this.#followDroppedGroup(baseline);
  }

  /**
   * After a group's steps were removed: what stays of them in the grid is a change made outside any step.
   * It is judged against the state before the group's first step, the one the older steps lead up to, and
   * the next step then starts from the grid as it is. While a transaction is pending the base state stays:
   * it is where that transaction's step starts.
   *
   * @param {GridStateSnapshot} [baseline] The state before the group's first step, when it had one on the
   *   undo stack.
   */
  #followDroppedGroup(baseline: GridStateSnapshot | undefined) {
    const current = this.#tracker?.capture() ?? null;

    if (current === null) {
      return;
    }

    if (baseline !== undefined) {
      this.#detectStructureChange(current, baseline);
    }

    // A history reset above cleared the pending transactions too, and the next one captures the state anyway.
    if (this.#pending.size === 0) {
      this.#lastState = current;
    }
  }

  /**
   * Tells whether a change source never records a step: one of `BLOCKED_SOURCES`, or one another plugin
   * added.
   *
   * @param {string} [source] The change source.
   * @returns {boolean}
   */
  #isBlockedSource(source: string | undefined): boolean {
    return BLOCKED_SOURCES.has(source) || (source !== undefined && this.#unrecordedSources.has(source));
  }

  /**
   * Pops the step at the top of a stack, announcing the change through the stack's two hooks.
   *
   * @param {Array} stack The stack.
   * @param {string} beforeHook The hook fired before the change.
   * @param {string} afterHook The hook fired after the change.
   */
  #takeStep(
    stack: unknown[],
    beforeHook: 'beforeUndoStackChange' | 'beforeRedoStackChange',
    afterHook: 'afterUndoStackChange' | 'afterRedoStackChange',
  ) {
    const stackCopy = this.#copyForStackHooks(stack, beforeHook, afterHook);

    if (stackCopy === null) {
      stack.pop();

      return;
    }

    this.hot.runHooks(beforeHook, stackCopy);

    // A listener of the hook can destroy the grid, which clears `this.hot`.
    if (!this.hot) {
      return;
    }

    stack.pop();
    this.hot.runHooks(afterHook, stackCopy, stack.slice());
  }

  /**
   * Copies a stack for the hook pair that announces its change, or returns `null` when neither hook
   * has a listener. The copy is the first argument of both hooks, so a listener of the `after` hook
   * alone needs it too. Without a listener nothing can read a copy or veto the change, and copying
   * the whole stack on every recorded action made a long run of actions quadratic.
   *
   * @param {Array} stack The stack.
   * @param {string} beforeHook The hook fired before the change.
   * @param {string} afterHook The hook fired after the change.
   * @returns {Array|null}
   */
  #copyForStackHooks(
    stack: unknown[],
    beforeHook: 'beforeUndoStackChange' | 'beforeRedoStackChange',
    afterHook: 'afterUndoStackChange' | 'afterRedoStackChange',
  ): unknown[] | null {
    return this.hot.hasHook(beforeHook) || this.hot.hasHook(afterHook) ? stack.slice() : null;
  }

  /**
   * Puts a step that could not be restored back on the stack `#takeStep()` took it from, announced
   * through the same two hooks, so a listener of the stack hooks is never told the step left for good.
   *
   * @param {Array} stack The stack.
   * @param {*} step The step.
   * @param {string} beforeHook The hook fired before the change.
   * @param {string} afterHook The hook fired after the change.
   */
  #putBackStep(
    stack: unknown[],
    step: unknown,
    beforeHook: 'beforeUndoStackChange' | 'beforeRedoStackChange',
    afterHook: 'afterUndoStackChange' | 'afterRedoStackChange',
  ) {
    const stackCopy = this.#copyForStackHooks(stack, beforeHook, afterHook);

    if (stackCopy === null) {
      stack.push(step);

      return;
    }

    this.hot.runHooks(beforeHook, stackCopy);

    // A listener of the hook can destroy the grid, which clears `this.hot`.
    if (!this.hot) {
      return;
    }

    stack.push(step);
    this.hot.runHooks(afterHook, stackCopy, stack.slice());
  }

  /**
   * Puts a step on the undo stack and clears the redo stack, announcing both changes. A
   * `beforeUndoStackChange` listener returning `false` keeps the step off the stack. A recorded step pushed
   * while a step group is open is tagged with it.
   *
   * @param {*} step The step.
   * @param {string} [source] The source of the change the step records.
   * @param {number} [replaces=0] How many steps at the top of the stack the step takes the place of: the
   *   steps of the group it merged.
   * @param {object|null} [group] The group to tag the step with. A step that merged a group is in none:
   *   a group opened while it ran starts after it.
   * @returns {boolean} `true` when the step was stacked.
   */
  #pushStep(
    step: unknown, source: string | undefined, replaces = 0, group: object | null = this.#stepGroup,
  ): boolean {
    const doneActionsCopy = this.#copyForStackHooks(this.doneActions, 'beforeUndoStackChange', 'afterUndoStackChange');

    // A listener of any hook below can destroy the grid, which clears `this.hot` and the stacks.
    if (
      doneActionsCopy !== null &&
      (this.hot.runHooks('beforeUndoStackChange', doneActionsCopy, source) === false || !this.hot)
    ) {
      return false;
    }

    // Taken before the push, as it always was. The redo stack is empty after the first step of a run.
    const undoneActionsCopy = this.undoneActions.slice();

    this.doneActions.splice(this.doneActions.length - replaces, replaces, step);

    // A legacy `done()` action has no record, so it is never part of a group.
    if (group !== null && isRecord(step) && this.#records.has(step)) {
      this.#stepGroups.set(step, group);
    }

    // A step of the legacy `done()` opens no transaction, so the rows are copied here.
    this.#ensureDatasetRows();
    this.#trimUndoStack();

    if (doneActionsCopy !== null) {
      this.hot.runHooks('afterUndoStackChange', doneActionsCopy, this.doneActions.slice());
    }

    if (!this.hot) {
      return false;
    }

    this.hot.runHooks('beforeRedoStackChange', undoneActionsCopy);

    if (!this.hot) {
      return false;
    }

    this.undoneActions.length = 0;

    this.hot.runHooks('afterRedoStackChange', undoneActionsCopy, this.undoneActions.slice());

    return true;
  }

  /**
   * Drops the oldest steps past `maxHistory`. Runs inside the stack-change hook pair of whoever pushed
   * onto the undo stack. The dropped steps' records go with them (they are weakly held).
   */
  #trimUndoStack() {
    if (this.doneActions.length > this.#maxHistory) {
      this.doneActions.splice(0, this.doneActions.length - this.#maxHistory);
    }
  }

  /**
   * Reads `maxHistory` from the `undo` option. A value that is not a whole number from `0` up (or
   * `Infinity`) is ignored with a warning, the way the plugins' own option validators do it.
   *
   * @param {number} fallback The limit to keep when the value is not valid.
   * @returns {number}
   */
  #readMaxHistory(fallback: number): number {
    const { undo } = this.hot.getSettings();

    if (!isRecord(undo) || !('maxHistory' in undo) || undo.maxHistory === undefined) {
      return Infinity;
    }

    if (isValidMaxHistory(undo.maxHistory)) {
      return undo.maxHistory;
    }

    warnOnce(this.hot, `undo.maxHistory.${String(undo.maxHistory)}`,
      `${this.pluginName} Plugin: "maxHistory" option is not valid and it will be ignored.`);

    return fallback;
  }

  /**
   * Drops the oldest `undoCount` steps of the undo stack and the bottom `redoCount` steps of the redo
   * stack – the ones that can only be redone after every other – announcing each stack that changes.
   * A drop is not a user action, so it cannot be vetoed.
   *
   * @param {number} undoCount How many steps to drop from the undo stack.
   * @param {number} redoCount How many steps to drop from the redo stack.
   */
  #dropSteps(undoCount: number, redoCount: number) {
    this.#dropFromStack(this.doneActions, undoCount, 'beforeUndoStackChange', 'afterUndoStackChange');

    // A stack-change listener can destroy the grid, which clears `this.hot` and the stacks.
    if (!this.hot) {
      return;
    }

    this.#dropFromStack(this.undoneActions, redoCount, 'beforeRedoStackChange', 'afterRedoStackChange');

    if (!this.hot) {
      return;
    }

    if (this.doneActions.length === 0 && this.undoneActions.length === 0) {
      this.#columnProps = null;
    }
  }

  /**
   * Drops `count` steps of a stack from `start`, announcing the change through the stack's two hooks.
   *
   * @param {Array} stack The stack.
   * @param {number} count How many steps to drop.
   * @param {string} beforeHook The hook fired before the change.
   * @param {string} afterHook The hook fired after the change.
   * @param {number} [start=0] The index of the first step to drop.
   */
  #dropFromStack(
    stack: unknown[],
    count: number,
    beforeHook: 'beforeUndoStackChange' | 'beforeRedoStackChange',
    afterHook: 'afterUndoStackChange' | 'afterRedoStackChange',
    start = 0,
  ) {
    if (count <= 0 || stack.length === 0) {
      return;
    }

    const stackCopy = this.#copyForStackHooks(stack, beforeHook, afterHook);

    if (stackCopy === null) {
      stack.splice(start, count);

      return;
    }

    this.hot.runHooks(beforeHook, stackCopy);

    if (!this.hot) {
      return;
    }

    stack.splice(start, count);
    this.hot.runHooks(afterHook, stackCopy, stack.slice());
  }

  /**
   * Returns the pending recorded transaction that already changed the grid and still waits for a
   * validator - the host a transaction that settles meanwhile joins. Its changes were made before the
   * other transaction's and it makes more after them, so the two can only be undone together: undone
   * apart, one of them replays at addresses the other has renumbered. An unrecorded transaction is
   * never a host: it records no step, so whatever joined it would be lost with it.
   *
   * @returns {OperationTransaction|undefined}
   */
  #findHost(): OperationTransaction | undefined {
    for (const transaction of this.#pending) {
      if (transaction.holds > 0 && this.#hasOpenStep(transaction) && !this.#isUnrecorded(transaction)) {
        return transaction;
      }
    }

    return undefined;
  }

  /**
   * Tells whether a transaction that is still running already has a part of its step that nothing else may
   * come between: a change it journaled, or a step group it ends (`_mergeStepGroup()`). The group's steps
   * sit at the top of the undo stack until the transaction's own step takes them in, so a step recorded
   * meanwhile would land on top of them and leave them behind as steps of their own, and an undo would take
   * one of them out from under the merge.
   *
   * @param {OperationTransaction} transaction The transaction.
   * @returns {boolean}
   */
  #hasOpenStep(transaction: OperationTransaction): boolean {
    return transaction.journal.length > 0 || this.#mergingGroups.has(transaction);
  }

  /**
   * Tells whether a pending transaction, recorded or not, already changed the grid and still waits
   * for a validator. While one does, undo and redo wait: a restore would work around a half-made
   * change, and an undone row change would move what it already wrote away from the rows its journal
   * names.
   *
   * @returns {boolean}
   */
  #hasHeldChange(): boolean {
    for (const transaction of this.#pending) {
      if (transaction.holds > 0 && this.#hasOpenStep(transaction)) {
        return true;
      }
    }

    return false;
  }

  /**
   * Tells whether a transaction records no step: one opened while `ignoreNewActions` was set, or one
   * whose root source is blocked.
   *
   * @param {OperationTransaction} transaction The transaction.
   * @returns {boolean}
   */
  #isUnrecorded(transaction: OperationTransaction): boolean {
    return this.#ignoredTransactions.has(transaction) || this.#isBlockedSource(transaction.source);
  }

  /**
   * Lists a transaction and the ones that joined it, with their journals merged in the order the
   * entries were recorded.
   *
   * @param {OperationTransaction} transaction The transaction that settled.
   * @param {OperationTransaction[]} joined The transactions that joined it.
   * @returns {OperationTransaction} The transaction itself, or a view of the whole group.
   */
  #mergeJoined(transaction: OperationTransaction, joined: OperationTransaction[]): OperationTransaction {
    if (joined.length === 0) {
      return transaction;
    }

    const scope = this.hot._getOperationScope();
    const group = [transaction, ...joined];

    return {
      ...transaction,
      journal: group.flatMap(member => member.journal)
        .sort((left, right) => scope.getEntryOrder(left) - scope.getEntryOrder(right)),
      operations: group.flatMap(member => member.operations),
      sources: group.flatMap(member => member.sources),
    };
  }

  /**
   * Drops the whole history when the grid changed shape outside any recorded step – `updateData`, or
   * settings that reshape the data – since the step was recorded. Its snapshots are sized for a
   * dataset that is gone, so restoring one could only corrupt the grid.
   *
   * @param {StepRecord} record The step about to be restored.
   * @returns {boolean} `true` when the history was dropped.
   */
  #dropIfStale(record: StepRecord): boolean {
    this.#detectStructureChange();

    return record.epoch !== this.#epoch;
  }

  /**
   * Tells whether the state a step goes back to can be restored now. A step whose source shape was
   * recorded by a plugin that is disabled since (NestedRows) cannot, and it stays on its stack with
   * no hook fired.
   *
   * @param {GridStateSnapshot} target The state the step goes back to.
   * @returns {boolean}
   */
  #canRestore(target: GridStateSnapshot): boolean {
    return this.#tracker !== null && this.#tracker.canRestoreSourceStructures(target);
  }

  /**
   * Starts a new structure epoch when, since the last recorded state and without any step recording
   * the change, the row or column count changed, or a plugin that owns an index map was turned on or
   * off (the set of map names changed). Every step recorded before is dropped. A plugin that a
   * settings update disables and enables again keeps its map names, so it drops nothing.
   *
   * @param {GridStateSnapshot} [current] The grid state now, when the caller captured it already.
   * @param {GridStateSnapshot|null} [lastState] The state to compare with, when it is not the last recorded
   *   one.
   */
  #detectStructureChange(current = this.#tracker?.capture() ?? null, lastState = this.#lastState) {

    if (current === null || lastState === null) {
      return;
    }

    if (
      current.rows.length !== lastState.rows.length ||
      current.columns.length !== lastState.columns.length ||
      !haveSameIndexMaps(current.rows, lastState.rows) ||
      !haveSameIndexMaps(current.columns, lastState.columns)
    ) {
      this.#resetHistory();
    }
  }

  /**
   * Drops the whole history and starts a new structure epoch. The stack hooks announce it, so a toolbar
   * that follows them disables its buttons (the public `clear()` stays silent, as it always was).
   */
  #resetHistory() {
    this.#dropSteps(this.doneActions.length, this.undoneActions.length);
    this.#epoch += 1;
    this.#lastState = null;
    this.#datasetRows = null;
    this.#pending.clear();
    this.#joined.clear();
    this.#owesColumnsCheck = false;
  }

  /**
   * Restores a recorded step and brings the viewport back to where the step happened.
   *
   * @param {StepRecord} record The step.
   * @param {string} direction `undo` or `redo`.
   * @returns {boolean} `false` when a listener vetoed the replay and the grid was left as it was.
   */
  #restore(record: StepRecord, direction: RestoreDirection): boolean {
    const tracker = this.#tracker;

    if (tracker === null) {
      return false;
    }

    const source = direction === 'undo' ? 'UndoRedo.undo' : 'UndoRedo.redo';
    let restoredCells: RestoredCell[] = [];
    const wasRestored = this.hot._getOperationScope().suppress(() => {
      if (!restoreStep(this.hot, tracker, record, direction)) {
        return false;
      }

      // The render the restore ends with runs listeners, and one of them can destroy the grid.
      if (!this.hot) {
        return false;
      }

      restoredCells = collectRestoredCells(this.hot, record, direction);

      const changes = toCellChanges(this.hot, restoredCells);

      // The restore writes the source directly, which fires no `afterChange`. Listeners that follow
      // the data (column summaries, filters, formulas, the host) hear about the restored cells once.
      // Still inside the suppressed scope, so what a listener writes in reply is not recorded.
      if (changes.length > 0) {
        this.hot.runHooks('afterChange', changes, source);
      }

      return true;
    });

    // Same for the `afterChange` listeners above: the grid is gone, so there is no state to capture.
    if (!this.hot) {
      return false;
    }

    this.#lastState = tracker.capture();

    if (!wasRestored) {
      return false;
    }

    // Suppressed, so what the validators and their `afterValidate` listeners write in reply is not
    // recorded – a recorded step would empty the redo stack. They answer in a microtask, and the hold
    // `validateCell()` takes keeps them suppressed then too. The same goes for what a selection
    // listener writes when the selection is put back.
    this.hot._getOperationScope().suppress(() => {
      this.#revalidateChangedCells(restoredCells, record.journal.some(isStructural));

      // The render of the re-validation runs listeners too.
      if (!this.hot) {
        return;
      }

      this.#restoreSelection(record.selection[direction], direction);
    });

    return true;
  }

  /**
   * Puts back the selection a step recorded for the direction, when it recorded one.
   *
   * @param {object|null} target The selection to put back.
   * @param {string} direction `undo` or `redo`.
   */
  #restoreSelection(target: StepSelectionTarget | null, direction: RestoreDirection) {
    if (target === null) {
      return;
    }

    if (target.kind === 'cells') {
      if (direction === 'undo') {
        // The viewport follows the focused cell first and the ranges are put back without
        // scrolling, so an undo made from another cell does not jump the view to the restored range.
        this.hot.scrollToFocusedCell();
      }

      this.hot.selectCells(target.ranges, false, false);

      return;
    }

    this.hot.deselectCell();

    // An `afterDeselect` listener can destroy the grid.
    if (!this.hot) {
      return;
    }

    if (target.kind === 'rows') {
      this.hot.selectRows(target.from, target.to);
    } else {
      this.hot.selectColumns(target.from, target.to);
    }
  }

  /**
   * Validates the visible cells a restore wrote, so their `valid` flag describes the restored values.
   * The restore writes the source directly, which the validation of a change never sees, and the
   * journal does not carry `valid` – a recorded flag would be the verdict on another value.
   *
   * @param {RestoredCell[]} restoredCells The cells the restore wrote.
   * @param {boolean} structural `true` when the restore inserted or removed rows or columns.
   */
  #revalidateChangedCells(restoredCells: RestoredCell[], structural: boolean) {
    const cells = toVisibleCells(this.hot, restoredCells);

    if (cells.length === 0) {
      return;
    }

    const validated = cells.filter(([row, column]) => (
      this.hot.getCellValidator(this.hot.getCellMetaTransient(row, column))
    ));

    // The restore rendered already. A validation changes what a cell shows (its `valid` class), and a
    // restored row or column changes which columns are on screen – AutoColumnSize measures only what the
    // previous draw showed, so it sizes a column the restore brought back on the next render. An undo
    // of an edit needs neither, and skips the second render.
    if (validated.length === 0) {
      if (structural) {
        this.hot.render();
      }

      return;
    }

    let pending = validated.length;
    const onValidated = () => {
      pending -= 1;

      if (pending === 0 && this.hot && !this.hot.isDestroyed) {
        this.hot.render();
      }
    };

    // The value an edit of the cell would validate: for a key/value or multiselect cell that is the stored
    // value, and its `valueGetter` output fails its own validator.
    for (let index = 0; index < validated.length; index++) {
      // A `beforeValidate` listener runs inside `validateCell()` and can destroy the grid, which clears
      // `this.hot` for the cells that follow.
      if (!this.hot) {
        return;
      }

      const [row, column] = validated[index];

      this.hot.validateCell(
        (this.hot as HotInstanceInternal)._getValueToValidate(row, column), this.hot.getCellMeta(row, column),
        onValidated, 'UndoRedo.revalidate',
      );
    }
  }

  /**
   * Undoes an action registered through `done()`, the way such actions have always been undone: the
   * action reverses itself and reports back through a callback.
   */
  #undoCustomAction() {
    const pendingAction = this.doneActions[this.doneActions.length - 1];

    if (!isCustomAction(pendingAction) || pendingAction.canUndo?.(this.hot) === false) {
      return;
    }

    const actionClone = deepClone(pendingAction);

    // As for a recorded step, a vetoed undo leaves the stack alone. A listener of any hook below can
    // destroy the grid, which clears `this.hot` and both stacks.
    if (this.hot.runHooks('beforeUndo', actionClone) === false || !this.hot) {
      return;
    }

    this.#takeStep(this.doneActions, 'beforeUndoStackChange', 'afterUndoStackChange');

    if (!this.hot) {
      return;
    }

    this.#ignoreNewActions = true;

    const undoneActionsCopy = this.undoneActions.slice();

    this.hot.runHooks('beforeRedoStackChange', undoneActionsCopy);

    if (!this.hot) {
      return;
    }

    let wasUndone = true;

    try {
      pendingAction.undo(this.hot, (result) => {
        this.#ignoreNewActions = false;
        wasUndone = result?.wasUndone !== false;

        if (wasUndone) {
          this.undoneActions.push(pendingAction);
        } else {
          this.#putBackStep(this.doneActions, pendingAction, 'beforeUndoStackChange', 'afterUndoStackChange');
        }
      });
    } catch (error) {
      // An action that throws never reaches its settle callback. The flag is reset so later actions
      // are still recorded, and the partially applied action is discarded.
      this.#ignoreNewActions = false;
      throw error;
    } finally {
      this.#lastState = this.hot ? this.#tracker?.capture() ?? null : null;
    }

    if (!this.hot) {
      return;
    }

    this.hot.runHooks('afterRedoStackChange', undoneActionsCopy, this.undoneActions.slice());

    if (wasUndone && this.hot) {
      this.hot.runHooks('afterUndo', actionClone);
    }
  }

  /**
   * Redoes an action registered through `done()`.
   */
  #redoCustomAction() {
    const pendingAction = this.undoneActions[this.undoneActions.length - 1];

    if (!isCustomAction(pendingAction) || pendingAction.canRedo?.(this.hot) === false) {
      return;
    }

    const actionClone = deepClone(pendingAction);

    // As for a recorded step, a vetoed redo leaves the stack alone. A listener of any hook below can
    // destroy the grid, which clears `this.hot` and both stacks.
    if (this.hot.runHooks('beforeRedo', actionClone) === false || !this.hot) {
      return;
    }

    this.#takeStep(this.undoneActions, 'beforeRedoStackChange', 'afterRedoStackChange');

    if (!this.hot) {
      return;
    }

    this.#ignoreNewActions = true;

    const doneActionsCopy = this.doneActions.slice();

    this.hot.runHooks('beforeUndoStackChange', doneActionsCopy);

    if (!this.hot) {
      return;
    }

    let wasRedone = true;

    try {
      pendingAction.redo(this.hot, (result) => {
        this.#ignoreNewActions = false;
        wasRedone = result?.wasRedone !== false;

        if (wasRedone) {
          this.doneActions.push(pendingAction);
          this.#trimUndoStack();
        } else {
          this.#putBackStep(this.undoneActions, pendingAction, 'beforeRedoStackChange', 'afterRedoStackChange');
        }
      });
    } catch (error) {
      this.#ignoreNewActions = false;
      throw error;
    } finally {
      this.#lastState = this.hot ? this.#tracker?.capture() ?? null : null;
    }

    if (!this.hot) {
      return;
    }

    this.hot.runHooks('afterUndoStackChange', doneActionsCopy, this.doneActions.slice());

    // As for an undo, an action that reports it could not redo is not announced as redone.
    if (wasRedone && this.hot) {
      this.hot.runHooks('afterRedo', actionClone);
    }
  }

  /**
   * Stops listening to the operation scope and drops the grid state tracker.
   */
  #stopRecording() {
    const scope = this.hot._getOperationScope();

    scope.removeOpenListener(this.#onTransactionOpen);
    scope.removeSettleListener(this.#onTransactionSettle);
    scope.setJournaling(false);
    this.#tracker?.destroy();
    this.#tracker = null;
    this.#lastState = null;
    this.#stepGroup = null;
    this.#datasetRows = null;
    this.#datasetArray = null;
    this.#pending.clear();
    this.#joined.clear();
    this.#owesColumnsCheck = false;
  }

  /**
   * Starts a step: remembers the selection and whether the step is to be recorded at all, and brings
   * the base state up to date, so a change made outside any operation (a plugin reacting to a
   * setting) belongs to no step.
   *
   * While a held recorded transaction that already changed the grid is pending, the base state stays
   * where it was: those changes are that transaction's, not changes made outside any step, and the
   * step it records – which this transaction joins – starts before them. A held unrecorded one does
   * not keep it: this transaction records a step of its own, which starts after those changes.
   *
   * @param {OperationTransaction} transaction The transaction that opened.
   */
  #onTransactionOpen = (transaction: OperationTransaction) => {
    if (this.#ignoreNewActions) {
      this.#ignoredTransactions.add(transaction);
    }

    if (this.#findHost() === undefined) {
      const current = this.#tracker?.capture() ?? null;

      // A held unrecorded change made its rows and columns inside its own transaction, which its
      // settle judges against its journal – they are not changes made outside any step.
      if (!this.#hasHeldChange()) {
        this.#detectStructureChange(current);
      }

      this.#lastState = current;
    }

    this.#ensureDatasetRows();
    this.#openEpochs.set(transaction, this.#epoch);
    this.#selectionsBefore.set(transaction, this.hot.getSelected());
    // Added last, so a capture that throws leaves nothing pending.
    this.#pending.add(transaction);
  };

  /**
   * Follows the rows the grid itself added to or removed from the dataset array (a step, or the filler rows
   * of `minSpareRows`), so that a later `updateData()` with that array still reads as the same rows. The
   * copy is taken only when the row count moved, or while a plugin reshapes the source (NestedRows); an
   * application that changed the array in place without a step is not followed, so its change drops the history.
   */
  #followGridRows() {
    const rows = this.#datasetRows;
    const live = this.#datasetArray;

    if (rows === null || live === null) {
      return;
    }

    if (rows.length !== live.length || (this.#lastState?.sourceStructures.size ?? 0) > 0) {
      this.#datasetRows = copyRows(live);
    }
  }

  /**
   * Remembers the dataset array a data load or update installed. The copy of its rows is taken when a
   * transaction opens (`#ensureDatasetRows()`), or kept up when a history survives an update.
   *
   * @param {Array|undefined|null} array The dataset array.
   */
  #setDatasetArray(array: unknown[] | null | undefined) {
    this.#datasetArray = Array.isArray(array) ? array : null;
    this.#datasetRows = null;
  }

  /**
   * Copies the rows of the dataset array once a step may be recorded on them.
   */
  #ensureDatasetRows() {
    if (this.#datasetRows === null) {
      this.#datasetRows = copyRows(this.#datasetArray);
    }
  }

  /**
   * Tells whether a step is recorded or being recorded.
   *
   * @returns {boolean}
   */
  #holdsHistory(): boolean {
    return this.doneActions.length > 0 || this.undoneActions.length > 0 || this.#pending.size > 0;
  }

  /**
   * Records a finished step, then runs the `columns` check a settings update made while a transaction
   * was pending owes, once none is pending anymore.
   *
   * @param {OperationTransaction} transaction The settled transaction.
   */
  #onTransactionSettle = (transaction: OperationTransaction) => {
    this.#recordSettled(transaction);
    this.#followGridRows();

    if (this.#owesColumnsCheck && this.#pending.size === 0) {
      this.#owesColumnsCheck = false;
      this.#checkSettingsUpdate(true);
    }
  };

  /**
   * Records a finished step. The state before it is the state the previous step ended in – read now,
   * not when the transaction opened, so a step that committed while this one waited for a validator
   * is not undone together with it.
   *
   * The exception is a transaction that settles while a recorded one is held after it already changed
   * the grid (`#findHost()`): it joins that one's step, and the two are undone together.
   *
   * @param {OperationTransaction} transaction The settled transaction.
   */
  #recordSettled(transaction: OperationTransaction) {
    const tracker = this.#tracker;
    const joined = this.#joined.get(transaction) ?? [];
    const isUnrecorded = this.#isUnrecorded(transaction);
    const merge = this.#mergingGroups.get(transaction);
    const mergedGroup = merge?.group;

    this.#pending.delete(transaction);
    this.#joined.delete(transaction);

    if (tracker === null) {
      return;
    }

    const host = this.#findHost();

    if (host !== undefined) {
      const hostJoined = this.#joined.get(host) ?? [];

      // An unrecorded transaction stays unrecorded, and is judged the way it is below.
      if (isUnrecorded && !changesOnlyAxisEnds(transaction.journal)) {
        this.#resetHistory();

        return;
      }

      // The host's step is the one this transaction's changes end up in, so it ends the group. A host
      // that ends a group already keeps it: a group opened after that one closed recorded nothing on the
      // stack, because every step made while the host waits joins the host.
      if (merge !== undefined && !this.#mergingGroups.has(host)) {
        this.#mergingGroups.set(host, merge);
      }

      // The ones that joined an unrecorded transaction go on to the host.
      this.#joined.set(host, hostJoined.concat(isUnrecorded ? joined : [transaction, ...joined]));

      return;
    }

    const after = tracker.capture();
    const ownBefore = this.#lastState ?? after;
    const group = this.#mergeJoined(transaction, joined);

    this.#lastState = after;

    if (isUnrecorded) {
      // Rows or columns an unrecorded change added or removed anywhere but at the end renumber the ones
      // every recorded step addresses, so the history is dropped. At the end they are harmless: a
      // restore fits the axis to them.
      if (!changesOnlyAxisEnds(group.journal)) {
        this.#resetHistory();
      }

      this.#dropMergedGroup(mergedGroup);

      return;
    }

    if (
      (group.journal.length === 0 && after === ownBefore) ||
      this.#openEpochs.get(transaction) !== this.#epoch
    ) {
      this.#dropMergedGroup(mergedGroup);

      return;
    }

    // The steps of the group this transaction ends become part of its step: the step starts where the
    // first of them started, and replays their journals before its own. A journal is replayed against the
    // grid the entries before it left, and the undo stack is in that order, so the journals joined in stack
    // order are one valid journal.
    const run = this.#readGroupRun(mergedGroup);
    const before = run.length === 0 ? ownBefore : run[0].before;
    const ownJournal = merge === undefined ? group.journal : stripEarlierOverlayChanges(group.journal, merge);
    const journal = run.length === 0 ?
      ownJournal : run.flatMap(record => stripOverlayChanges(record.journal)).concat(ownJournal);
    const { step, selection } = createStep(
      this.hot, journal === group.journal ? group : { ...group, journal }, before,
      this.#selectionsBefore.get(transaction));

    this.#records.set(step, {
      epoch: this.#epoch,
      before,
      after,
      journal,
      selection,
    });

    // A step that merged a group is in none. Any other one is in the group its transaction closed, or in
    // the open one.
    const stepGroup = mergedGroup === undefined ? this.#closedGroups.get(transaction) ?? this.#stepGroup : null;

    if (!this.#pushStep(step, transaction.source, run.length, stepGroup)) {
      // The steps of a group that is closed must not stay behind as steps of their own.
      if (this.hot) {
        this.#dropMergedGroup(mergedGroup);
      }

      return;
    }

    // The last stack hook of the push can destroy the grid.
    if (!this.hot) {
      return;
    }

    // The fields the kept steps were made on. A step that inserted or removed columns renumbers them,
    // and it drops with every older step on any `columns` change, so the latest numbering is the one
    // every kept step shares. An owed check still needs the fields from before the update.
    if (
      !this.#owesColumnsCheck &&
      (this.#columnProps === null || this.#columnProps.length !== this.hot.columnIndexMapper.getNumberOfIndexes())
    ) {
      this.#columnProps = this.#readColumnProps();
    }
  }

  /**
   * Drops the steps of the group a transaction was to merge, when the transaction recorded no step.
   *
   * @param {object} [group] The group, when the transaction ended one.
   */
  #dropMergedGroup(group: object | undefined) {
    if (group !== undefined) {
      this.#dropGroupSteps(group);
    }
  }

  /**
   * Listens to the data change and if the source is `loadData` then clears the undo and redo history.
   *
   * @param {Array} changes The data changes.
   * @param {string} source The source of the change.
   */
  #onAfterChange = (changes: unknown[][], source: string) => {
    if (source === 'loadData') {
      this.#resetHistory();
    }
  };

  /**
   * Remembers the dataset array a data load installed. The history is dropped by `#onAfterChange`.
   *
   * @param {Array} sourceData The loaded data.
   */
  #onAfterLoadData = (sourceData: unknown[]) => {
    this.#setDatasetArray(sourceData);
  };

  /**
   * Drops the history after `updateData()` brings other rows: the recorded steps describe the dataset
   * it replaced. A call that brings the same rows, in the same array or in a copy of it, or rows that hold the
   * values the grid shows (an immutable row update), replaces nothing, so the steps stay valid. A wrapper
   * passes `data` again on every render, so this is the common case.
   *
   * @param {Array} sourceData The data the call installed.
   */
  #onAfterUpdateData = (sourceData: unknown[]) => {
    // The rows a step that has not settled yet added or removed are the grid's own.
    if (this.#pending.size > 0) {
      this.#followGridRows();
    }

    const previousArray = this.#datasetArray;
    const previousRows = this.#datasetRows;

    this.#setDatasetArray(sourceData);

    if (!this.#keepsHistory(previousArray, previousRows, sourceData)) {
      this.#resetHistory();
    }

    // A history that stays goes on with the rows it was kept on.
    this.#datasetRows = this.#holdsHistory() ? copyRows(sourceData) : null;
  };

  /**
   * Tells whether the history describes the data an `updateData()` call installed.
   *
   * @param {Array|null} previousArray The dataset array the history was recorded on.
   * @param {Array|null} previousRows A copy of its rows.
   * @param {Array} sourceData The data the call installed.
   * @returns {boolean}
   */
  #keepsHistory(previousArray: unknown[] | null, previousRows: unknown[] | null, sourceData: unknown[]): boolean {
    // Nothing to protect, so nothing is compared and the state is not captured: a wrapper passes `data` on
    // every render.
    if (!this.#holdsHistory()) {
      return true;
    }

    // A step that is still pending is history too: its edit is already in the rows, and its handler can pass
    // them again.
    if (!hasSameRows(previousRows, sourceData, true)) {
      return false;
    }

    // A recorded source shape (NestedRows) names the array it was captured on, and a copy is another one.
    if (previousArray !== sourceData && (this.#lastState?.sourceStructures.size ?? 0) > 0) {
      return false;
    }

    // While a transaction is pending its partial changes are its own, as in `#checkSettingsUpdate()`.
    if (this.#pending.size > 0) {
      return true;
    }

    // Rows added or removed in the array in place still change the row count the history was recorded on.
    // The columns are left to `#checkSettingsUpdate()`, which keeps the steps that address no changed column.
    const current = this.#tracker?.capture() ?? null;
    const lastState = this.#lastState;

    return current === null || lastState === null || (
      current.rows.length === lastState.rows.length && haveSameIndexMaps(current.rows, lastState.rows)
    );
  }

  /**
   * Destroys the plugin instance.
   */
  destroy() {
    this.clear();
    this.#stopRecording();
    this.doneActions = [];
    this.undoneActions = [];
    super.destroy();
  }
}
