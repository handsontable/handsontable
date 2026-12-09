import { BasePlugin } from '../base';
import { throwWithCause } from '../../helpers/errors';
import { hasOwnProperty, isPlainObject } from '../../helpers/object';
import { registerMenuEntries } from '../../utils/menu/menuEntries';
import { isRootInstance } from '../../utils/rootInstance';
import * as C from '../../i18n/constants';
import type { HotInstance } from '../../core/types';
import { PivotController } from './controller/controller';
import type { FiltersPort } from './controller/controller';
import { FiltersBridge } from './controller/filtersBridge';
import type { ColumnKey, FieldDescriptor, FieldKind, PivotConfig, RowSort, SortOrder } from './engine';
import { LICENSE, PLUGIN_DEPS } from './feature.generated';
import type { PivotViewHost } from './grid/host';
import { NestedGridHost } from './grid/nestedGridHost';
import { PivotGridView } from './grid/pivotView';
import type { PivotEmptyReason } from './grid/viewModel';
import type { PivotSettings } from './types';
import { createPivotEntry } from './ui/contextMenu';
import { createPivotUiContext } from './ui/context';
import type { PivotUiContext } from './ui/context';
import { mountDrillThrough } from './ui/drillThrough/drillThrough';
import type { DrillThrough } from './ui/drillThrough/drillThrough';
import { requireDialogPlugin } from './ui/common/dialog';
import { createFieldsUiState, mountFieldsUi } from './ui/fieldsUi';
import type { FieldsUi, FieldsUiState } from './ui/fieldsUi';
import { mountHeaderMenu, sourceHeaderEntries } from './ui/headerMenu/headerMenu';
import type { HeaderMenu } from './ui/headerMenu/headerMenu';
import { mountWizard } from './ui/wizard/wizard';
import type { Wizard } from './ui/wizard/wizard';

export const PLUGIN_KEY = 'pivot';
export const PLUGIN_PRIORITY = 420;

/**
 * The keys of the `pivot` object that are not part of the pivot layout.
 */
const OPTION_KEYS: readonly (keyof PivotSettings)[] = [
  'defaults', 'fields', 'enabled', 'fieldsUi', 'wizard', 'headerMenu', 'drillThrough',
];

/**
 * The keys of the `pivot` object that are the pivot layout.
 */
const LAYOUT_KEYS: readonly (keyof PivotConfig & keyof PivotSettings)[] = [
  'rows', 'columns', 'values', 'sort', 'totals', 'dateGroups',
];

/**
 * The keys of the `pivot` object the controller is built from. An update that names one builds a new
 * controller; any other update keeps the controller, and with it the layout and the shown view.
 */
const CONTROLLER_KEYS: readonly (keyof PivotSettings)[] = ['fields', 'defaults'];

/**
 * Where the pivot view is shown. A later step adds a sheet tab of the SheetsBar plugin.
 */
export type PivotDestination = 'current';

/**
 * The options of {@link Pivot#showPivot}.
 */
export interface ShowPivotOptions {
  /**
   * Where the pivot view is shown. Defaults to `'current'`: the view takes the place of the source rows.
   */
  destination?: PivotDestination;
}

/**
 * What the ready step applies after an enable or an update.
 */
interface StartState {
  /**
   * Whether an empty layout is filled with the default one.
   */
  seed: boolean;
  /**
   * The layout keys an update named.
   */
  layout: Partial<PivotConfig>;
  /**
   * Whether the pivot view is shown.
   */
  shown: boolean;
}

/**
 * The state a new controller takes over from the one an update replaced.
 */
interface CarriedState {
  config: Partial<PivotConfig>;
  shown: boolean;
  keepsDefaults: boolean;
}

/**
 * Returns the layout keys a `pivot` payload names.
 *
 * @param {PivotSettings} payload The `pivot` object of an `updateSettings()` call.
 * @returns {Partial<PivotConfig>}
 */
function layoutOf(payload: PivotSettings): Partial<PivotConfig> {
  const layout: Record<string, unknown> = {};

  LAYOUT_KEYS.forEach((key) => {
    if (hasOwnProperty(payload, key) && payload[key] !== undefined) {
      layout[key] = payload[key];
    }
  });

  return layout as Partial<PivotConfig>;
}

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
   * The context of the mounted UI parts, or `null` before the ready step.
   *
   * @type {PivotUiContext | null}
   */
  #uiContext: PivotUiContext | null = null;
  /**
   * The header menu of the pivot view (the `headerMenu` option).
   *
   * @type {HeaderMenu | null}
   */
  #headerMenu: HeaderMenu | null = null;
  /**
   * The drill-through of the pivot view (the `drillThrough` option).
   *
   * @type {DrillThrough | null}
   */
  #drillThrough: DrillThrough | null = null;
  /**
   * The guided wizard (the `wizard` option), while the Dialog plugin is on.
   *
   * @type {Wizard | null}
   */
  #wizard: Wizard | null = null;
  /**
   * What the next ready step applies, or `null` when it only mounts the UI.
   *
   * @type {StartState | null}
   */
  #startState: StartState | null = null;
  /**
   * The state the next enable takes over from the controller an update replaced.
   *
   * @type {CarriedState | null}
   */
  #carried: CarriedState | null = null;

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
    const carried = this.#carried;
    const initialConfig: Record<string, unknown> = carried ? { ...carried.config } : { ...settings };
    // A layout the user emptied stays empty when an update builds a new controller.
    const defaults = carried && !carried.keepsDefaults ? false : settings.defaults;

    this.#carried = null;
    OPTION_KEYS.forEach(key => delete initialConfig[key]);
    this.#startState = { seed: true, layout: {}, shown: carried ? carried.shown : settings.enabled === true };

    this.#filters = this.createFiltersPort();
    this.#host = this.createViewHost();
    this.#controller = new PivotController({
      raw: this.hot,
      fields: Array.isArray(settings.fields) ? settings.fields : fieldsFromColumns(this.hot),
      view: new PivotGridView(this.#host),
      filters: this.#filters,
      grandTotalLabel: this.#getGrandTotalLabel,
      initialConfig,
      defaults,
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
    // The entries read the options when a menu is built, so an update needs no new registration.
    registerMenuEntries(this, this.#createContextMenuEntries, { contextMenu: { inDefaults: true } });
    registerMenuEntries(this, this.#createDropdownMenuEntries, { dropdownMenu: { inDefaults: true } });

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

    const start = this.#startState;

    this.#startState = null;
    controller.markDataReady();
    // The nested grid is built here, where the DOM of the source grid exists.
    this.#host?.getGrid();

    if (start) {
      this.#applyStartState(controller, start);
    }

    this.#mountUi(controller);
  }

  /**
   * Updates the plugin's state.
   *
   * This method is executed when [`updateSettings()`](@/api/core.md#updatesettings) is invoked with any of the
   * following configuration options:
   *  - [`pivot`](@/api/options.md#pivot)
   *
   * The pivot layout and the shown view are state the user builds at runtime, so an update keeps them:
   * only a layout key or the `enabled` key the update names changes them. An update that names `fields`
   * or `defaults` builds a new controller, which takes the layout and the shown view over.
   *
   * @param {object} [newSettings] The settings the `updateSettings()` call carried.
   */
  updatePlugin(newSettings?: Record<string, unknown>): void {
    const controller = this.#controller;
    const payload = (isPlainObject(newSettings?.[PLUGIN_KEY]) ? newSettings?.[PLUGIN_KEY] : {}) as PivotSettings;

    if (!controller) {
      this.disablePlugin();
      this.enablePlugin();

    } else {
      const layout = layoutOf(payload);
      const shown = hasOwnProperty(payload, 'enabled') ? payload.enabled === true : controller.isPivotOn();

      if (CONTROLLER_KEYS.some(key => hasOwnProperty(payload, key))) {
        const config = { ...controller.getConfig(), ...layout };

        this.disablePlugin();
        this.#carried = { config, shown, keepsDefaults: hasOwnProperty(payload, 'defaults') };
        this.enablePlugin();

      } else {
        // The UI parts follow the options; the ready step mounts them again.
        this.#unmountUi();
        this.#startState = { seed: false, layout, shown };
      }
    }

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
   * Shows the pivot view in place of the source rows, with the fields UI open, as the Pivot switch of
   * the fields UI does. Does nothing while the plugin is disabled or the view is already shown.
   *
   * @param {object} [options] Where the view is shown.
   * @param {string} [options.destination='current'] `'current'`: the view takes the place of the source rows.
   * @fires Hooks#afterPivotToggle
   */
  showPivot(options: ShowPivotOptions = {}): void {
    const controller = this.#controller;

    // One destination exists for now; the option is read so that a new one needs no new method.
    if (!controller || (options.destination ?? 'current') !== 'current') {
      return;
    }

    this.#fieldsUi?.open();
    controller.enablePivot();
  }

  /**
   * Shows the source rows again. Does nothing while the plugin is disabled or the view is hidden.
   *
   * @fires Hooks#afterPivotToggle
   */
  hidePivot(): void {
    this.#controller?.disablePivot();
  }

  /**
   * Tells whether the pivot view is shown.
   *
   * @returns {boolean}
   */
  isPivotShown(): boolean {
    return this.#controller?.isPivotOn() === true;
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
   * Starts the guided wizard an empty layout offers (the `wizard` option): the "Create a pivot table"
   * dialog. It does nothing while the option is off, while the Dialog plugin is off, or while a dialog
   * is shown on the grid.
   *
   * @private
   */
  _startWizard(): void {
    this.#wizard?.open();
  }

  /**
   * Applies what an enable or an update left for the ready step: the default layout, the layout keys
   * an update named, and the shown view.
   *
   * @param {PivotController} controller The controller.
   * @param {StartState} start The state to apply.
   */
  #applyStartState(controller: PivotController, start: StartState): void {
    if (start.seed) {
      controller.seedDefaults();
    }

    if (Object.keys(start.layout).length > 0) {
      controller.setConfig(start.layout);
    }

    if (start.shown) {
      controller.enablePivot();
    } else {
      controller.disablePivot();
    }
  }

  /**
   * Mounts the UI parts the options name, once per enable or update: the fields UI (`fieldsUi`), the
   * header menu of the pivot view (`headerMenu`), and the drill-through (`drillThrough`).
   *
   * @param {PivotController} controller The controller the UI talks to.
   */
  #mountUi(controller: PivotController): void {
    if (this.#uiContext) {
      return;
    }

    const wizard = this.getSetting('wizard') !== false;
    const context = createPivotUiContext({
      hot: this.hot,
      controller,
      eventManager: this.eventManager,
      wizard,
      // The wizard is a dialog of the Dialog plugin: with `dialog` off the guide is not offered.
      guide: wizard && requireDialogPlugin(this.hot, 'wizard') !== null,
      startWizard: () => this._startWizard(),
    });

    this.#uiContext = context;

    if (context.guide) {
      this.#wizard = mountWizard(context, { focusFieldsUi: () => this.#fieldsUi?.focus() });
    }

    this.#fieldsUi = mountFieldsUi(
      context, this.getSetting('fieldsUi') === 'toolbar' ? 'toolbar' : 'sidebar', this.#fieldsUiState
    );

    if (this.getSetting('headerMenu') !== false) {
      this.#headerMenu = mountHeaderMenu(context);
    }

    if (this.getSetting('drillThrough') !== false) {
      this.#drillThrough = mountDrillThrough(context);
    }
  }

  /**
   * Destroys the mounted UI parts.
   */
  #unmountUi(): void {
    this.#wizard?.destroy();
    this.#wizard = null;
    this.#drillThrough?.destroy();
    this.#drillThrough = null;
    this.#headerMenu?.destroy();
    this.#headerMenu = null;
    this.#fieldsUi?.destroy();
    this.#fieldsUi = null;
    this.#uiContext = null;
  }

  /**
   * Destroys the UI parts, the controller, the view host, and the filters port.
   */
  #release(): void {
    this.#unmountUi();
    this.#startState = null;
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
   * Returns the "Create pivot table" entry of the context menu.
   *
   * @returns {object[]}
   */
  #createContextMenuEntries = (): { key: string }[] => {
    const context = this.#uiContext;

    return context ? [createPivotEntry(context, () => this.showPivot())] : [];
  };

  /**
   * Returns the "Pivot" entry of the column menu of the source grid (the `headerMenu` option).
   *
   * @returns {object[]}
   */
  #createDropdownMenuEntries = (): { key: string }[] => {
    const context = this.#uiContext;

    return context && this.#headerMenu ? sourceHeaderEntries(context) : [];
  };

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
