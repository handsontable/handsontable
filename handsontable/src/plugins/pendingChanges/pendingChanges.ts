import { BasePlugin } from '../base';
import { warnOnce } from '../../helpers/console';
import { detachValue, recordCellChange } from '../../dataMap/dataJournal';
import { PendingStore, type PendingCellEntry } from './pendingStore';
import { LICENSE } from './feature.generated';
import type { CellValueOverlay, CellProp } from '../../dataMap/valueOverlay';
import type { CellChange } from '../../settings';
import type { PendingChangeSet } from './types';

export const PLUGIN_KEY = 'pendingChanges';
export const PLUGIN_PRIORITY = 345;

/**
 * The change source of the commit's writes and of the `afterChange` call it fires.
 */
const COMMIT_SOURCE = 'pendingChanges.commit';

/**
 * @plugin PendingChanges
 * @class PendingChanges
 *
 * @description
 * The `PendingChanges` plugin holds the user's edits as pending changes. The grid shows them right away,
 * but your data changes only when you call `commit()`. `discard()` throws them away. While changes are
 * pending, `afterChange` waits: it fires once, with every change, on commit, and never on discard.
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
    };
  }

  /**
   * Returns the validators of the object option's keys. An invalid value is reported and ignored.
   */
  static get SETTINGS_VALIDATORS() {
    return {
      autoStart: (value: unknown) => typeof value === 'boolean',
      removed: (value: unknown) => value === 'strike' || value === 'hide',
      blockCommitOnInvalid: (value: unknown) => typeof value === 'boolean',
      showPrevious: (value: unknown) => typeof value === 'boolean',
    };
  }

  /**
   * The pending cell values.
   */
  #store = new PendingStore();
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
   * The overlay registered with core.
   */
  #overlay: CellValueOverlay = {
    has: (physicalRow, prop) => this.#isActive && this.#store.has(physicalRow, prop),
    get: (physicalRow, prop) => this.#store.get(physicalRow, prop),
    write: (physicalRow, prop, value, committed) => this.#onOverlayWrite(physicalRow, prop, value, committed),
    holdChanges: changes => this.#onOverlayHoldChanges(changes),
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
    this.#autoStart = this.getSetting('autoStart') === true;
    this.#isActive = this.#autoStart;
    this.addHook('afterLoadData', this.#onAfterLoadData);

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

    } else if (this.#autoStart && this.#store.size === 0) {
      this.#isActive = false;
    }

    this.#autoStart = autoStart;

    super.updatePlugin();
  }

  /**
   * Disables the plugin functionality for this Handsontable instance. Pending changes are dropped.
   */
  disablePlugin() {
    super.disablePlugin();

    if (this.#store.size > 0) {
      warnOnce(this.hot, 'pendingChanges.disabledWithChanges',
        'The PendingChanges plugin was disabled with pending changes. They were discarded.');
    }

    this.hot._setValueOverlay(null);
    this.#resetSession();
  }

  /**
   * Opens a session. Edits made from now on are pending until {@link PendingChanges#commit} or
   * {@link PendingChanges#discard}. With `autoStart: true` a session is always open, and this does nothing.
   *
   * @since 19.1.0
   */
  start(): void {
    this.#isActive = true;
  }

  /**
   * Checks whether a session is open, so edits are held as pending changes.
   *
   * @since 19.1.0
   * @returns {boolean} `true` while a session is open.
   */
  isActive(): boolean {
    return this.#isActive;
  }

  /**
   * Writes every pending change to the data source, then fires `afterChange` once with all of them.
   * The session ends; with `autoStart: true` a new one opens right away.
   *
   * @since 19.1.0
   * @fires Hooks#beforeCommitChanges
   * @fires Hooks#afterChange
   * @fires Hooks#afterCommitChanges
   * @returns {boolean} `false` when nothing is pending or `beforeCommitChanges` returned `false`.
   */
  commit(): boolean {
    if (this.#store.size === 0) {
      return false;
    }

    const changeSet = this.getChanges();

    if (this.hot.runHooks('beforeCommitChanges', changeSet) === false) {
      return false;
    }

    const changes = this.#toAfterChangeTuples(changeSet);

    this.runOperation('commitChanges', () => {
      // With the overlay in force the writes would go straight back into the store.
      this.hot._runWithoutValueOverlay(() => {
        changeSet.cells.forEach(({ physicalRow, prop, newValue }) => {
          this.#writeSourceCell(physicalRow, prop, newValue);
        });
      });
    }, undefined, COMMIT_SOURCE);

    this.#closeSession();
    this.hot.render();

    if (changes.length > 0) {
      this.hot.runHooks('afterChange', changes, COMMIT_SOURCE);
    }

    this.hot.runHooks('afterCommitChanges', changeSet);

    return true;
  }

  /**
   * Throws every pending change away. The grid shows the data source again, and `afterChange` does not
   * fire. The session ends; with `autoStart: true` a new one opens right away.
   *
   * @since 19.1.0
   * @fires Hooks#beforeDiscardChanges
   * @fires Hooks#afterDiscardChanges
   * @returns {boolean} `false` when nothing is pending or `beforeDiscardChanges` returned `false`.
   */
  discard(): boolean {
    if (this.#store.size === 0) {
      return false;
    }

    const changeSet = this.getChanges();

    if (this.hot.runHooks('beforeDiscardChanges', changeSet) === false) {
      return false;
    }

    this.#closeSession();
    this.hot.render();
    this.hot.runHooks('afterDiscardChanges', changeSet);

    return true;
  }

  /**
   * Returns the pending changes: the cells, by physical row and column property, and the inserted and
   * removed rows and columns (always empty in this release). The result is a detached copy.
   *
   * @since 19.1.0
   * @returns {object} The pending change set: `cells`, `insertedRows`, `removedRows`, `insertedColumns`,
   * `removedColumns`.
   */
  getChanges(): PendingChangeSet {
    return {
      cells: this.#store.entries().map(entry => ({ ...entry, valid: this.#isEntryValid(entry) })),
      insertedRows: [],
      removedRows: [],
      insertedColumns: [],
      removedColumns: [],
    };
  }

  /**
   * Checks whether anything is pending.
   *
   * @since 19.1.0
   * @returns {boolean} `true` when anything is pending.
   */
  hasChanges(): boolean {
    return this.#store.size > 0;
  }

  /**
   * Checks whether a cell holds a pending value.
   *
   * @since 19.1.0
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @returns {boolean} `true` when the cell holds a pending value.
   */
  isCellChanged(row: number, column: number): boolean {
    const address = this.#toAddress(row, column);

    return address !== null && this.#store.has(address.physicalRow, address.prop);
  }

  /**
   * Returns the value the data source holds for a cell, ignoring its pending value.
   *
   * @since 19.1.0
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @returns {*} The committed value.
   */
  getCommittedDataAtCell(row: number, column: number): unknown {
    return this.hot._runWithoutValueOverlay(() => this.hot.getDataAtCell(row, column));
  }

  /**
   * Ends the session: drops the store, and opens a new session when `autoStart` is on.
   */
  #closeSession() {
    this.#resetSession();
    this.#isActive = this.getSetting('autoStart') === true;
  }

  /**
   * Writes a stored value to the data source as it is, and records the write in the open undo step.
   * `setDataAtCell()` already ran the column's `valueSetter` before the value reached the store, so the
   * write skips `setSourceDataAtCell()`, which would run the setter (and the `sourceDataValidator`, which
   * an edit never runs) once more. The data source still runs `modifySourceData`. Runs with the overlay
   * suspended, so both reads see the data source.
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
    dataSource.setAtCell(physicalRow, prop, value, true);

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
   * Turns a change set into `afterChange` tuples `[visualRow, prop, oldValue, newValue]`, one per cell,
   * with the prop a plain `setDataAtCell()` reports. A cell whose record has no visual row (trimmed) is
   * left out.
   *
   * @param {object} changeSet The change set.
   * @returns {Array}
   */
  #toAfterChangeTuples(changeSet: PendingChangeSet): CellChange[] {
    return changeSet.cells.reduce<CellChange[]>((changes, cell) => {
      const visualRow = this.hot.toVisualRow(cell.physicalRow);

      if (visualRow !== null) {
        changes.push([visualRow, cell.prop, cell.oldValue, cell.newValue] as CellChange);
      }

      return changes;
    }, []);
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

    return { physicalRow, prop };
  }

  /**
   * Reads the `valid` flag of a pending cell. A cell with no visual position, or never validated, counts
   * as valid.
   *
   * @param {object} entry The store entry.
   * @returns {boolean}
   */
  #isEntryValid(entry: PendingCellEntry): boolean {
    const visualRow = this.hot.toVisualRow(entry.physicalRow);
    const visualColumn = this.hot.propToCol(entry.prop as string | number);

    if (visualRow === null || !Number.isInteger(visualColumn)) {
      return true;
    }

    return this.hot.getCellMetaTransient(visualRow, visualColumn as number).valid !== false;
  }

  /**
   * Drops the session state without firing anything.
   */
  #resetSession() {
    this.#store.clear();
    this.#hasStarted = false;
    this.#isActive = false;
  }

  /**
   * A load replaces the data the pending values described, so the session ends silently.
   */
  #onAfterLoadData = () => {
    this.#resetSession();
    this.#isActive = this.getSetting('autoStart') === true;
  };

  /**
   * Takes a raw write into the store while a session is open.
   *
   * @param {number} physicalRow The physical row index.
   * @param {string|number|Function} prop The column property.
   * @param {*} value The value being written.
   * @param {*} committed What the data source holds now.
   * @returns {boolean} `true` when the write went into the store.
   */
  #onOverlayWrite(physicalRow: number, prop: CellProp, value: unknown, committed: unknown): boolean {
    if (!this.#isActive) {
      return false;
    }

    this.#store.set(physicalRow, prop, committed, value);

    return true;
  }

  /**
   * Holds `afterChange` back while a session is open, and only then: with no session every write went
   * to the source (`write()` declined it), so core must fire the call as usual.
   *
   * @param {Array} changes The applied changes.
   * @returns {boolean} `true` when the `afterChange` call is held back.
   */
  #onOverlayHoldChanges(changes: CellChange[]): boolean {
    if (!this.#isActive) {
      return false;
    }

    if (!this.#hasStarted && this.#store.size > 0 && changes.length > 0) {
      this.#hasStarted = true;
      this.hot.runHooks('afterStartChanges');
    }

    return true;
  }
}
