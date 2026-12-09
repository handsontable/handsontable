import { BasePlugin } from '../base';
import { throwWithCause } from '../../helpers/errors';
import { isPlainObject } from '../../helpers/object';
import { isRootInstance } from '../../utils/rootInstance';
import * as C from '../../i18n/constants';
import type { HotInstance } from '../../core/types';
import { PivotController } from './controller/controller';
import type { FiltersPort } from './controller/controller';
import { FiltersBridge } from './controller/filtersBridge';
import type { ColumnKey, FieldDescriptor, FieldKind, RowSort, SortOrder } from './engine';
import { LICENSE, PLUGIN_DEPS } from './feature.generated';
import type { PivotViewHost } from './grid/host';
import { NestedGridHost } from './grid/nestedGridHost';
import { PivotGridView } from './grid/pivotView';
import type { PivotEmptyReason } from './grid/viewModel';
import type { PivotSettings } from './types';
import { createPivotUiContext } from './ui/context';
import { createFieldsUiState, mountFieldsUi } from './ui/fieldsUi';
import type { FieldsUi, FieldsUiState } from './ui/fieldsUi';

export const PLUGIN_KEY = 'pivot';
export const PLUGIN_PRIORITY = 420;

/**
 * The keys of the `pivot` object that are not part of the pivot layout.
 */
const OPTION_KEYS: readonly (keyof PivotSettings)[] = [
  'defaults', 'fields', 'enabled', 'fieldsUi', 'wizard', 'headerMenu', 'drillThrough',
];

/**
 * Maps the cell type of a source column to the kind of its field.
 *
 * @param {*} type The `type` of a column.
 * @returns {FieldKind}
 */
function fieldKindOf(type: unknown): FieldKind {
  if (type === 'numeric') {
    return 'number';
  }

  return type === 'intl-date' || type === 'date' ? 'date' : 'string';
}

/**
 * Reads the source fields from the `columns` option: one field per column with a string `data`.
 *
 * @param {HotInstance} hot The source grid.
 * @returns {FieldDescriptor[]}
 */
function fieldsFromColumns(hot: HotInstance): FieldDescriptor[] {
  const { columns } = hot.getSettings();

  if (!Array.isArray(columns)) {
    return [];
  }

  return (columns as { data?: unknown; title?: string; type?: unknown }[])
    .filter(column => typeof column.data === 'string')
    .map(column => ({
      key: column.data as string,
      label: column.title ?? (column.data as string),
      kind: fieldKindOf(column.type),
    }));
}

/**
 * @plugin Pivot
 * @class Pivot
 *
 * @description
 * The plugin summarizes the rows of the grid in a pivot table: row fields become row groups, column
 * fields become column groups, and each value is aggregated (sum, count, average, and more) for every
 * group, with subtotals and grand totals.
 *
 * The pivot table takes the place of the source rows inside the same grid. The plugin reads the rows
 * that pass the grid's filters, so filtering the source rows filters the pivot table.
 *
 * To read or change the layout at runtime, use the controller returned by
 * {@link Pivot#getController}.
 *
 * @example
 * ```js
 * const hot = new Handsontable(document.getElementById('example'), {
 *   data: getData(),
 *   columns: [
 *     { data: 'region', title: 'Region' },
 *     { data: 'year', title: 'Year', type: 'numeric' },
 *     { data: 'revenue', title: 'Revenue', type: 'numeric' },
 *   ],
 *   pivot: {
 *     rows: ['region'],
 *     columns: ['year'],
 *     values: [{ field: 'revenue', aggregation: 'sum' }],
 *     enabled: true,
 *   },
 * });
 *
 * const controller = hot.getPlugin('pivot').getController();
 *
 * controller.setConfig({ rows: ['year'], columns: [] });
 * ```
 */
export class Pivot extends BasePlugin {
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
   * Returns the modules the plugin needs registered.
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
   * Returns the default settings applied when the plugin is enabled without explicit configuration. It
   * lists every key of the `pivot` object: the settings schema reads the accepted keys from here. The
   * layout keys have no default of their own, because the engine normalizes a missing one.
   */
  static get DEFAULT_SETTINGS() {
    return {
      rows: undefined,
      columns: undefined,
      values: undefined,
      sort: undefined,
      totals: undefined,
      dateGroups: undefined,
      defaults: undefined,
      fields: undefined,
      enabled: false,
      fieldsUi: 'sidebar',
      wizard: true,
      headerMenu: true,
      drillThrough: true,
    };
  }

  /**
   * Returns the validators of the options that are not part of the pivot layout. The layout keys
   * (`rows`, `columns`, `values`, `sort`, `totals`, `dateGroups`) are normalized by the engine.
   */
  static get SETTINGS_VALIDATORS() {
    return {
      enabled: (value: unknown) => typeof value === 'boolean',
      fieldsUi: (value: unknown) => value === 'sidebar' || value === 'toolbar',
      wizard: (value: unknown) => typeof value === 'boolean',
      headerMenu: (value: unknown) => typeof value === 'boolean',
      drillThrough: (value: unknown) => typeof value === 'boolean',
      fields: (value: unknown) => value === undefined || Array.isArray(value),
      defaults: (value: unknown) => value === undefined || value === false || isPlainObject(value),
    };
  }

  /**
   * The controller: the pivot config, the computation, and the API the pivot UI uses.
   *
   * @type {PivotController | null}
   */
  #controller: PivotController | null = null;
  /**
   * The host that shows the pivot view.
   *
   * @type {PivotViewHost | null}
   */
  #host: PivotViewHost | null = null;
  /**
   * The port to the filters of the source grid.
   *
   * @type {FiltersPort | null}
   */
  #filters: FiltersPort | null = null;
  /**
   * The mounted fields UI: the field pane or the zone bar.
   *
   * @type {FieldsUi | null}
   */
  #fieldsUi: FieldsUi | null = null;
  /**
   * The state of the fields UI that outlives an update of the plugin.
   *
   * @type {FieldsUiState}
   */
  #fieldsUiState: FieldsUiState = createFieldsUiState();

  /**
   * Checks if the plugin is enabled in the handsontable settings. This method is executed in {@link Hooks#beforeInit}
   * hook and if it returns `true` then the {@link Pivot#enablePlugin} method is called.
   *
   * The pivot view takes the place of the grid area of the root wrapper, which only the main
   * Handsontable instance has, so the plugin stays disabled in a nested grid.
   *
   * @returns {boolean}
   */
  isEnabled(): boolean {
    return isRootInstance(this.hot) && !!this.hot.getSettings()[PLUGIN_KEY];
  }

  /**
   * Enables the plugin functionality for this Handsontable instance.
   */
  enablePlugin(): void {
    if (this.enabled) {
      return;
    }

    const settings = this.#readSettings();
    const initialConfig: Record<string, unknown> = { ...settings };

    OPTION_KEYS.forEach(key => delete initialConfig[key]);

    this.#filters = this.createFiltersPort();
    this.#host = this.createViewHost();
    this.#controller = new PivotController({
      raw: this.hot,
      fields: Array.isArray(settings.fields) ? settings.fields : fieldsFromColumns(this.hot),
      view: new PivotGridView(this.#host),
      filters: this.#filters,
      grandTotalLabel: this.#getGrandTotalLabel,
      initialConfig,
      defaults: settings.defaults,
      onConfigChange: this.#runConfigChangeHook,
      onToggle: this.#runToggleHook,
    });

    this.addHook('afterChange', this.#onAfterChange);
    this.addHook('afterSetSourceDataAtCell', this.#onSourceDataChange);
    this.addHook('afterCreateRow', this.#onSourceDataChange);
    this.addHook('afterRemoveRow', this.#onSourceDataChange);
    this.addHook('afterLoadData', this.#onSourceDataChange);
    this.addHook('afterUpdateData', this.#onSourceDataChange);
    // Trimming changes which rows survive; sorting and moving rows change only their order.
    this.addHook('afterTrimRow', this.#onSourceRowsTrim);
    this.addHook('afterUntrimRow', this.#onSourceRowsTrim);
    this.addHook('afterColumnSort', this.#onSourceRowOrderChange);
    this.addHook('afterRowMove', this.#onSourceRowOrderChange);
    this.addHook('afterFilter', this.#onAfterFilter);
    this.addHook('afterUpdateSettings', this.#onAfterUpdateSettings);
    this.addHook('afterSetTheme', this.#onAfterSetTheme);
    this.addHook('beforeDropdownMenuSetItems', this.#onBeforeDropdownMenuSetItems);
    this.addHook('afterDropdownMenuHide', this.#onAfterDropdownMenuHide);
    // In the capture phase: the grid's own outside-click handler drops the selection on `mousedown`.
    this.eventManager.addEventListener(this.hot.rootDocument, 'pointerdown', this.#onDocumentPointerDown, true);

    super.enablePlugin();
  }

  /**
   * Seeds the default layout and shows the pivot view when the `enabled` option asks for it. Core
   * runs it once after every enable or update, when the source rows are loaded.
   *
   * @private
   */
  onGridReady(): void {
    const controller = this.#controller;

    if (!controller) {
      return;
    }

    controller.markDataReady();
    // The nested grid is built here, where the DOM of the source grid exists.
    this.#host?.getGrid();
    controller.seedDefaults();

    if (this.getSetting('enabled') === true) {
      controller.enablePivot();
    }

    this.#mountFieldsUi(controller);
  }

  /**
   * Updates the plugin's state.
   *
   * This method is executed when [`updateSettings()`](@/api/core.md#updatesettings) is invoked with any of the
   * following configuration options:
   *  - [`pivot`](@/api/options.md#pivot)
   */
  updatePlugin(): void {
    this.disablePlugin();
    this.enablePlugin();

    super.updatePlugin();
  }

  /**
   * Disables the plugin functionality for this Handsontable instance.
   */
  disablePlugin(): void {
    super.disablePlugin();
    // Shows the source rows again and fires `afterPivotToggle(false)` while the controller still exists.
    this.#controller?.disablePivot();
    this.#release();
  }

  /**
   * Returns the controller: the API to read and change the pivot layout, to show and hide the pivot
   * view, and to read what a pivot cell stands for. The pivot UI uses nothing else.
   *
   * @returns {PivotController}
   */
  getController(): PivotController {
    if (!this.#controller) {
      throwWithCause('The Pivot plugin is not enabled, so it has no controller.');
    }

    return this.#controller as PivotController;
  }

  /**
   * Destroys the plugin instance.
   */
  destroy(): void {
    this.#release();

    super.destroy();
  }

  /**
   * Creates the port to the filters of the source grid.
   *
   * @private
   * @returns {FiltersPort}
   */
  createFiltersPort(): FiltersPort {
    return new FiltersBridge(this.hot);
  }

  /**
   * Creates the host that shows the pivot view: a nested grid in the grid area of the source grid.
   *
   * @private
   * @returns {PivotViewHost}
   */
  createViewHost(): PivotViewHost {
    return new NestedGridHost(this.hot, {
      onSortRequest: this.#onSortRequest,
      emptyMessage: this.#getEmptyMessage,
    });
  }

  /**
   * Returns the `pivot` setting as an object (`true` reads as no keys).
   *
   * @returns {PivotSettings}
   */
  #readSettings(): PivotSettings {
    const settings = this.hot.getSettings()[PLUGIN_KEY];

    return isPlainObject(settings) ? settings as PivotSettings : {};
  }

  /**
   * Starts the guided wizard an empty layout offers (the `wizard` option). The wizard is not part of
   * the plugin yet, so the method does nothing; the fields UI keeps its "Guide me" button hidden until
   * it does.
   *
   * @private
   */
  _startWizard(): void {
    // Intentionally empty: the wizard dialog arrives in a later step.
  }

  /**
   * Mounts the fields UI the `fieldsUi` option names, once per enable.
   *
   * @param {PivotController} controller The controller the UI talks to.
   */
  #mountFieldsUi(controller: PivotController): void {
    if (this.#fieldsUi) {
      return;
    }

    const context = createPivotUiContext({
      hot: this.hot,
      controller,
      eventManager: this.eventManager,
      wizard: this.getSetting('wizard') !== false,
      startWizard: () => this._startWizard(),
    });

    this.#fieldsUi = mountFieldsUi(
      context, this.getSetting('fieldsUi') === 'toolbar' ? 'toolbar' : 'sidebar', this.#fieldsUiState
    );
  }

  /**
   * Destroys the fields UI, the controller, the view host, and the filters port.
   */
  #release(): void {
    this.#fieldsUi?.destroy();
    this.#fieldsUi = null;
    this.#controller?.destroy();
    this.#host?.destroy();
    this.#controller = null;
    this.#host = null;
    this.#filters = null;
  }

  /**
   * Returns the filters port when it is the built-in bridge, which takes the forwarded hooks.
   *
   * @returns {FiltersBridge | null}
   */
  #getFiltersBridge(): FiltersBridge | null {
    return this.#filters instanceof FiltersBridge ? this.#filters : null;
  }

  /**
   * Fires the `afterPivotConfigChange` hook.
   *
   * @param {object} config The new pivot config.
   */
  #runConfigChangeHook = (config: object): void => {
    this.hot.runHooks('afterPivotConfigChange', config);
  };

  /**
   * Fires the `afterPivotToggle` hook.
   *
   * @param {boolean} isShown Whether the pivot view is shown.
   */
  #runToggleHook = (isShown: boolean): void => {
    this.hot.runHooks('afterPivotToggle', isShown);
  };

  /**
   * Returns the translated "Grand total".
   *
   * @returns {string}
   */
  #getGrandTotalLabel = (): string => this.hot.getTranslatedPhrase(C.PIVOT_GRAND_TOTAL) as string;

  /**
   * Returns the translated message of an empty pivot view.
   *
   * @param {PivotEmptyReason} reason Why the view has no rows.
   * @returns {string}
   */
  #getEmptyMessage = (reason: PivotEmptyReason): string => {
    const phrase = reason === 'layout' ? C.PIVOT_EMPTY_LAYOUT : C.PIVOT_EMPTY_FILTERS;

    return this.hot.getTranslatedPhrase(phrase) as string;
  };

  /**
   * A header click of the pivot view asked for a sort. The engine sorts, through the config.
   *
   * @param {ColumnKey|null} column The key of the clicked column, or `null` for no sort.
   * @param {SortOrder|null} order The sort order, or `null` for no sort.
   */
  #onSortRequest = (column: ColumnKey | null, order: SortOrder | null): void => {
    let sort: RowSort | null = null;

    if (column !== null && order !== null) {
      sort = column === 'label' ? { by: 'label', order } : { by: 'value', column, order };
    }

    this.#controller?.setConfig({ sort });
  };

  /**
   * The source data changed: the pivot recomputes the next time it is shown.
   */
  #onSourceDataChange = (): void => {
    this.#controller?.markDirty();
    this.#getFiltersBridge()?.clearCounts();
  };

  /**
   * Cells of the source grid changed. The `afterChange` a data load ends with is skipped: its
   * `afterLoadData` or `afterUpdateData` already marked the pivot dirty, and at init core fires it after
   * the ready step, which would drop the rows the first computation just cached.
   *
   * @param {Array|null} changes The changed cells, or `null` after a data load.
   * @param {string} source The source of the change.
   */
  #onAfterChange = (changes: unknown, source: string): void => {
    if (source !== 'loadData' && source !== 'updateData') {
      this.#onSourceDataChange();
    }
  };

  /**
   * The rows that survive trimming changed.
   */
  #onSourceRowsTrim = (): void => {
    this.#controller?.markDirty();
  };

  /**
   * The visual order of the source rows changed.
   */
  #onSourceRowOrderChange = (): void => {
    this.#controller?.markRowOrderChanged();
  };

  /**
   * The filters of the source grid ran.
   */
  #onAfterFilter = (): void => {
    this.#controller?.handleFilterChange();
  };

  /**
   * Passes the options the pivot view follows (its size, language, and locale) to the view host.
   *
   * @param {object} changed The settings the `updateSettings()` call carried.
   */
  #onAfterUpdateSettings = (changed: object): void => {
    this.#host?.syncSettings(changed);
  };

  /**
   * Passes a theme change to the view host.
   *
   * @param {string|boolean|undefined} themeName The theme class name.
   */
  #onAfterSetTheme = (themeName: string | boolean | undefined): void => {
    this.#host?.useTheme(typeof themeName === 'string' ? themeName : null);
  };

  /**
   * Leaves only the filter items in the dropdown menu a field's filter button opened.
   *
   * @param {object[]} items The menu items.
   */
  #onBeforeDropdownMenuSetItems = (items: { key?: string }[]): void => {
    this.#getFiltersBridge()?.filterMenuItems(items);
  };

  /**
   * Puts the selection and the focus back after a filter menu a field's filter button opened.
   */
  #onAfterDropdownMenuHide = (): void => {
    this.#getFiltersBridge()?.handleMenuHide();
  };

  /**
   * Remembers the selection of the source grid before its outside-click handler drops it.
   */
  #onDocumentPointerDown = (): void => {
    this.#getFiltersBridge()?.snapshotSelection();
  };
}
