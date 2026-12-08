import { BasePlugin } from '../base';
import { warnOnce } from '../../helpers/console';
import { PendingStore } from './pendingStore';
import { LICENSE } from './feature.generated';
import type { CellValueOverlay, CellProp } from '../../dataMap/valueOverlay';
import type { CellChange } from '../../settings';

export const PLUGIN_KEY = 'pendingChanges';
export const PLUGIN_PRIORITY = 345;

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
    this.#isActive = this.getSetting('autoStart') === true;
    this.addHook('afterLoadData', this.#onAfterLoadData);

    super.enablePlugin();
  }

  /**
   * Updates the plugin's state. Pending changes are dropped, as on a disable.
   */
  updatePlugin() {
    this.disablePlugin();
    this.enablePlugin();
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
