import { BasePlugin } from '../base';
import { throwWithCause } from '../../helpers/errors';
import { hasOwnProperty, isPlainObject } from '../../helpers/object';
import { registerMenuEntries } from '../../utils/menu/menuEntries';
import { isRootInstance } from '../../utils/rootInstance';
import * as C from '../../i18n/constants';
import type { HotInstance } from '../../core/types';
import type { IconKey } from '../../themes/types';
import { warn, warnOnce } from '../../helpers/console';
import { localeLowerCase } from '../../helpers/string';
import { announce } from '../../utils/a11yAnnouncer';
import { PivotController } from './controller/controller';
import type { FiltersPort } from './controller/controller';
import { FiltersBridge } from './controller/filtersBridge';
import { SheetFilters } from './controller/sheetFilters';
import type { SheetFilterEntry } from './controller/sheetFilters';
import { GridSource, SheetSource, captureSourceSnapshot, keepsSameRows } from './controller/source';
import type { PivotSource, SourceSnapshot } from './controller/source';
import { applySourceChanges } from './controller/sourceChanges';
import type { SourceChanges } from './controller/sourceChanges';
import type { ColumnKey, FieldDescriptor, FieldKind, PivotConfig, RowSort, SortOrder } from './engine';
import { LICENSE, PLUGIN_DEPS } from './feature.generated';
import type { PivotViewHost } from './grid/host';
import { NestedGridHost } from './grid/nestedGridHost';
import { PivotGridView } from './grid/pivotView';
import type { PivotEmptyReason } from './grid/viewModel';
import type { PivotSettings } from './types';
import { createPivotEntry } from './ui/contextMenu';
import type { PivotDestination } from './ui/contextMenu';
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
 * The options of {@link Pivot#showPivot}.
 */
export interface ShowPivotOptions {
  /**
   * Where the pivot table goes. `'current'` (the default): it takes the place of the source rows of
   * the grid, or of the active sheet tab. `'newSheet'`: a new sheet tab of the SheetsBar plugin shows
   * it, and the source tab keeps its rows.
   */
  destination?: PivotDestination;
  /**
   * The layout the pivot table starts with. Left out, a new pivot table starts with the default layout.
   */
  config?: Partial<PivotConfig>;
}

/**
 * One pivot table of the grid, as {@link Pivot#getPivots} describes it.
 */
export interface PivotDescriptor {
  /**
   * The id of the sheet tab that shows the pivot table, or `null` without the SheetsBar plugin.
   */
  sheetId: number | null;
  /**
   * The id of the sheet the pivot table reads its rows from, or `null` without the SheetsBar plugin.
   */
  sourceSheetId: number | null;
  /**
   * `'current'` when the pivot table takes the place of the rows of its own sheet, `'newSheet'` when
   * it has a sheet tab of its own.
   */
  destination: PivotDestination;
  /**
   * Whether the tab shows the pivot table (`false`: it shows its source rows).
   */
  isShown: boolean;
  /**
   * The layout: `rows`, `columns`, `values`, `sort`, `totals`, and `dateGroups`.
   */
  config: PivotConfig;
}

/**
 * The parts of the SheetsBar plugin the Pivot plugin calls: its public API, and the one private seam
 * the bar keeps for a plugin that owns a sheet (`_setSheetTabMark()`).
 */
interface SheetsBarApi {
  enabled: boolean;
  getSheets(): { id: number; name: string; isActive: boolean }[];
  getSheetData(idOrName: number | string): unknown[] | null;
  addSheet(
    name?: string, data?: unknown[], settings?: Record<string, unknown>, source?: string
  ): { id: number; name: string } | null;
  setActiveSheet(idOrName: number | string, source?: string): boolean;
  /**
   * The bar's private seam for a plugin that owns a sheet: an icon before the tab's name and a
   * description for assistive technology. See `_setSheetTabMark()` in the SheetsBar plugin.
   */
  _setSheetTabMark?(sheetId: number, mark: { icon: IconKey; description: () => string } | null): void;
}

/**
 * The icon the tab of a pivot table shows before its name. The themes have no icon of a pivot table
 * as a whole; of the four zone icons this one is a table outline with rows.
 */
const PIVOT_TAB_ICON: IconKey = 'pivotRows';

/**
 * The parts of a pivot table that are mounted once per pivot and options update: they hang on the
 * nested grid of that pivot. The fields UI is not one of them: the grid has one, and it follows the
 * active pivot.
 */
interface SessionUi {
  context: PivotUiContext;
  wizard: Wizard | null;
  headerMenu: HeaderMenu | null;
  drillThrough: DrillThrough | null;
}

/**
 * One pivot table: its controller (the layout, the shown state), the host of its view, and its
 * filters. Without the SheetsBar plugin the grid has one. With it, each sheet tab that has a pivot
 * table has one, keyed by the id of the tab.
 */
interface PivotSession {
  /**
   * The id of the sheet tab that shows the pivot, or `null` without sheet tabs.
   */
  id: number | null;
  /**
   * The id of the sheet the rows come from: `id` for a pivot shown in place of its own sheet.
   */
  sourceId: number | null;
  destination: PivotDestination;
  controller: PivotController;
  host: PivotViewHost;
  filters: FiltersPort;
  /**
   * Where the rows come from: the grid, or a sheet that is not loaded.
   */
  source: PivotSource;
  ui: SessionUi | null;
  /**
   * Whether the user laid the pivot table out or showed it. The pivot table a visited tab gets for
   * its fields UI is dropped when the tab is left untouched.
   */
  touched: boolean;
}

/**
 * What a new session is built from.
 */
interface SessionSeed {
  id: number | null;
  sourceId: number | null;
  destination: PivotDestination;
  fields: FieldDescriptor[];
  initialConfig?: Partial<PivotConfig>;
  defaults?: PivotSettings['defaults'];
  filters?: SheetFilterEntry[];
}

/**
 * The source tag of the sheet the plugin adds for a pivot table, and of the switch to it.
 */
const SOURCE_CREATE = 'Pivot.create';
/**
 * The source tag of the two sheet switches a drill-through of a pivot in its own tab makes to write
 * to its source sheet.
 */
const SOURCE_WRITE = 'Pivot.drillThrough';
/**
 * The phrase of each reason a pivot view has no rows.
 */
const EMPTY_PHRASES: Record<PivotEmptyReason, string> = {
  layout: C.PIVOT_EMPTY_LAYOUT,
  filters: C.PIVOT_EMPTY_FILTERS,
  source: C.PIVOT_EMPTY_SOURCE_REMOVED,
};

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
 * The state a new session takes over from the one an update replaced.
 */
interface CarriedState {
  id: number | null;
  sourceId: number | null;
  destination: PivotDestination;
  fields: FieldDescriptor[];
  filters: SheetFilterEntry[];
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
 * @since 20.0.0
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
   * The pivot tables, by the id of the sheet tab that shows each (`null` without the SheetsBar plugin).
   *
   * @type {Map<number|null, PivotSession>}
   */
  #sessions = new Map<number | null, PivotSession>();
  /**
   * Whether the grid has sheet tabs: the SheetsBar plugin was enabled at the last ready step or sheet hook.
   *
   * @type {boolean}
   */
  #hasSheets = false;
  /**
   * The id of the sheet whose rows the grid holds, or `null` without sheet tabs. During a sheet switch
   * it still names the sheet being left.
   *
   * @type {number|null}
   */
  #loadedSheetId: number | null = null;
  /**
   * What each source sheet of a pivot in its own tab looked like when the grid last held it.
   *
   * @type {Map<number, SourceSnapshot>}
   */
  #snapshots = new Map<number, SourceSnapshot>();
  /**
   * `true` while a drill-through of a pivot in its own tab loads its source sheet to write to it.
   *
   * @type {boolean}
   */
  #isWritingToSheet = false;
  /**
   * The mounted fields UI: the field pane or the zone bar. The grid has one; it shows the pivot of
   * the active sheet tab.
   *
   * @type {FieldsUi | null}
   */
  #fieldsUi: FieldsUi | null = null;
  /**
   * The pivot the fields UI shows.
   *
   * @type {PivotSession | null}
   */
  #bound: PivotSession | null = null;
  /**
   * The state of the fields UI that outlives an update of the plugin.
   *
   * @type {FieldsUiState}
   */
  #fieldsUiState: FieldsUiState = createFieldsUiState();
  /**
   * What the next ready step applies, or `null` when it only mounts the UI.
   *
   * @type {StartState | null}
   */
  #startState: StartState | null = null;
  /**
   * The state the next enable takes over from the pivots an update replaced.
   *
   * @type {CarriedState[] | null}
   */
  #carried: CarriedState[] | null = null;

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

    this.#carried = null;

    if (carried) {
      carried.forEach(state => this.#restoreSession(state, settings));
      this.#startState = {
        seed: true, layout: {}, shown: carried.find(state => state.id === this.#loadedSheetId)?.shown === true,
      };

    } else {
      const initialConfig: Record<string, unknown> = { ...settings };

      OPTION_KEYS.forEach(key => delete initialConfig[key]);

      const session = this.#createSession({
        id: null,
        sourceId: null,
        destination: 'current',
        fields: this.#readFields(settings),
        initialConfig,
        defaults: settings.defaults,
      });

      // A layout or a shown view the settings declare is a pivot table; a bare `pivot: true` is not one yet.
      session.touched = Object.keys(initialConfig).length > 0 || settings.enabled === true;
      this.#startState = { seed: true, layout: {}, shown: settings.enabled === true };
    }

    this.addHook('afterChange', this.#onAfterChange);
    this.addHook('afterSetSourceDataAtCell', this.#onSourceDataChange);
    this.addHook('afterCreateRow', this.#onSourceDataChange);
    this.addHook('afterRemoveRow', this.#onSourceDataChange);
    this.addHook('afterLoadData', this.#onSourceDataLoad);
    this.addHook('afterUpdateData', this.#onSourceDataLoad);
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
    // The sheet tabs of the SheetsBar plugin: each tab has its own pivot table.
    this.addHook('beforeSheetTabChange', this.#onBeforeSheetTabChange);
    this.addHook('afterSheetTabChange', this.#onAfterSheetTabChange);
    this.addHook('afterSheetTabAdd', this.#onAfterSheetTabAdd);
    this.addHook('afterSheetTabRemove', this.#onAfterSheetTabRemove);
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
    if (this.#sessions.size === 0) {
      return;
    }

    const start = this.#startState;

    this.#startState = null;
    this.#syncSheetsMode();
    this.#sessions.forEach(session => session.controller.markDataReady());

    // A sheet switch applies the options of the arriving sheet: `afterSheetTabChange` binds its pivot.
    if (this.#isSwitchingSheets()) {
      return;
    }

    const session = this.#activeSession();

    if (session) {
      // The nested grid is built here, where the DOM of the source grid exists.
      session.host.getGrid();

      if (start) {
        this.#applyStartState(session, start);
      }
    }

    this.#syncActiveSession();
  }

  /**
   * Updates the plugin's state.
   *
   * This method is executed when [`updateSettings()`](@/api/core.md#updatesettings) is invoked with any of the
   * following configuration options:
   *  - [`pivot`](@/api/options.md#pivot)
   *
   * The pivot layout and the shown view are state the user builds at runtime, so an update keeps them:
   * only a layout key or the `enabled` key the update names changes them, for the pivot table of the
   * active sheet tab. An update that names `fields` or `defaults` builds new controllers, which take the
   * layouts and the shown views over.
   *
   * @param {object} [newSettings] The settings the `updateSettings()` call carried.
   */
  updatePlugin(newSettings?: Record<string, unknown>): void {
    const payload = (isPlainObject(newSettings?.[PLUGIN_KEY]) ? newSettings?.[PLUGIN_KEY] : {}) as PivotSettings;

    if (this.#sessions.size === 0) {
      this.disablePlugin();
      this.enablePlugin();

    } else if (this.#hasSheets && this.isDataWorkDeferred()) {
      // The SheetsBar plugin applies a sheet's own `pivot` options (a switch, `updateSheetSettings()`).
      // A layout and the shown view belong to a tab, not to the options: only the UI parts follow.
      this.#unmountUi();

    } else {
      this.#applyUpdate(payload);
    }

    super.updatePlugin();
  }

  /**
   * Disables the plugin functionality for this Handsontable instance.
   */
  disablePlugin(): void {
    super.disablePlugin();

    const active = this.#activeSession();

    // Shows the source rows again and fires `afterPivotToggle(false)` while the controller still exists.
    if (active?.destination === 'current') {
      active.controller.disablePivot();
    }

    this.#release();
  }

  /**
   * Returns the controller: the API to read and change the pivot layout, to show and hide the pivot
   * view, and to read what a pivot cell stands for. The pivot UI uses nothing else.
   *
   * With the SheetsBar plugin each sheet tab has its own pivot table, and so its own controller: the
   * method returns the one of the active tab. Call it again after a tab change.
   *
   * @returns {PivotController}
   */
  getController(): PivotController {
    const session = this.#activeSession();

    if (!session) {
      throwWithCause('The Pivot plugin is not enabled, so it has no controller.');
    }

    return (session as PivotSession).controller;
  }

  /**
   * Shows a pivot table, with the fields UI open. Does nothing while the plugin is disabled.
   *
   * With the destination `'current'` the pivot view takes the place of the source rows, as the Pivot
   * switch of the fields UI does. With the SheetsBar plugin that is the active sheet tab: each tab has
   * its own pivot table.
   *
   * With the destination `'newSheet'` the plugin adds a sheet tab (named "Pivot 1", "Pivot 2", and so
   * on) beside the others and shows there a pivot table of the rows of the active sheet. The source
   * tab keeps its rows. This destination needs the SheetsBar plugin: without it the method warns once
   * and does nothing.
   *
   * @param {object} [options] Where the view is shown.
   * @param {string} [options.destination='current'] `'current'` or `'newSheet'`.
   * @param {object} [options.config] The layout the pivot table gets. Left out, a new pivot table starts
   * with the default layout, and an existing one keeps its own.
   * @fires Hooks#afterPivotToggle
   */
  showPivot(options: ShowPivotOptions = {}): void {
    const destination = options.destination ?? 'current';

    if (!this.enabled || (destination !== 'current' && destination !== 'newSheet')) {
      return;
    }

    if (destination === 'newSheet') {
      this.#showInNewSheet(options.config);

      return;
    }

    const session = this.#activeSession();

    if (!session) {
      return;
    }

    if (options.config) {
      session.controller.setConfig(options.config);
    }

    this.#fieldsUi?.open();
    session.controller.enablePivot();
  }

  /**
   * Shows the source rows again. Does nothing while the plugin is disabled or the view is hidden, and
   * on a sheet tab made for a pivot table, which has no source rows of its own to show.
   *
   * @fires Hooks#afterPivotToggle
   */
  hidePivot(): void {
    const session = this.#activeSession();

    if (session?.destination === 'current') {
      session.controller.disablePivot();
    }
  }

  /**
   * Tells whether the pivot view is shown (with the SheetsBar plugin: on the active sheet tab).
   *
   * @returns {boolean}
   */
  isPivotShown(): boolean {
    return this.#activeSession()?.controller.isPivotOn() === true;
  }

  /**
   * Returns the pivot tables of the grid: one without the SheetsBar plugin, and with it one for each
   * sheet tab that has a pivot table. A tab whose pivot table was never shown or laid out is left out.
   *
   * @returns {object[]} Each with `sheetId`, `sourceSheetId`, `destination`, `isShown`, and `config`.
   */
  getPivots(): PivotDescriptor[] {
    return [...this.#sessions.values()].filter(session => this.#isKept(session)).map(session => ({
      sheetId: session.id,
      sourceSheetId: session.sourceId,
      destination: session.destination,
      isShown: session.controller.isPivotOn(),
      config: session.controller.getConfig(),
    }));
  }

  /**
   * Destroys the plugin instance.
   */
  destroy(): void {
    this.#release();
    this.#snapshots.clear();

    super.destroy();
  }

  /**
   * Returns what the keys an object `pivot` option of a sheet leaves out reset to, for the SheetsBar
   * plugin. Only the options that describe the UI are a sheet's own. The layout keys, `enabled`,
   * `fields`, and `defaults` are left out, so the options of one sheet never change the pivot table
   * of another.
   *
   * @private
   * @returns {object}
   */
  _getObjectSettingDefaults(): Record<string, unknown> {
    const { fieldsUi, wizard, headerMenu, drillThrough } = Pivot.DEFAULT_SETTINGS;

    return { fieldsUi, wizard, headerMenu, drillThrough };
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
   * Creates the host that shows a pivot view: a nested grid in the grid area of the source grid.
   *
   * @private
   * @param {string} [key] The key of the grid replacement and of the focus scope. Each pivot table
   * of a grid with sheet tabs has its own.
   * @returns {PivotViewHost}
   */
  createViewHost(key?: string): PivotViewHost {
    return new NestedGridHost(this.hot, {
      onSortRequest: this.#onSortRequest,
      emptyMessage: this.#getEmptyMessage,
      ...(key === undefined ? {} : { key }),
    });
  }

  /**
   * Starts the guided wizard an empty layout offers (the `wizard` option): the "Create a pivot table"
   * dialog. It does nothing while the option is off, while the Dialog plugin is off, or while a dialog
   * is shown on the grid.
   *
   * @private
   */
  _startWizard(): void {
    this.#activeSession()?.ui?.wizard?.open();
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
   * Returns the source fields of the rows the grid holds: the `fields` option, or the columns.
   *
   * @param {PivotSettings} settings The `pivot` setting.
   * @returns {FieldDescriptor[]}
   */
  #readFields(settings: PivotSettings): FieldDescriptor[] {
    return Array.isArray(settings.fields) ? settings.fields : fieldsFromColumns(this.hot);
  }

  /**
   * Returns the SheetsBar plugin while it is enabled.
   *
   * @returns {SheetsBarApi|null}
   */
  #getSheetsBar(): SheetsBarApi | null {
    const sheetsBar = this.hot.getPlugin('sheetsBar') as unknown as SheetsBarApi | undefined;

    return sheetsBar?.enabled ? sheetsBar : null;
  }

  /**
   * Returns the id of the active sheet tab, or `null` without sheet tabs.
   *
   * @returns {number|null}
   */
  #getActiveSheetId(): number | null {
    return this.#getSheetsBar()?.getSheets().find(sheet => sheet.isActive)?.id ?? null;
  }

  /**
   * Returns the pivot table of the sheet the grid holds (without sheet tabs: the one of the grid).
   *
   * @returns {PivotSession|null}
   */
  #activeSession(): PivotSession | null {
    return this.#sessions.get(this.#loadedSheetId) ?? null;
  }

  /**
   * Returns the pivot tables that read the rows the grid holds now.
   *
   * @returns {PivotSession[]}
   */
  #sessionsOfLoadedSheet(): PivotSession[] {
    return [...this.#sessions.values()].filter(session => session.sourceId === this.#loadedSheetId);
  }

  /**
   * Tells whether the SheetsBar plugin is between two sheets: its active sheet is already the arriving
   * one, and the grid's hooks report the load of its rows, not a change of the source data.
   *
   * @returns {boolean}
   */
  #isSwitchingSheets(): boolean {
    return this.#hasSheets && this.#getActiveSheetId() !== this.#loadedSheetId;
  }

  /**
   * Tells whether a pivot table is one the user has: it has a tab of its own, it is shown, or it was
   * laid out. The pivot table every other visited tab gets for its fields UI is dropped when the tab
   * is left.
   *
   * @param {PivotSession} session The pivot table.
   * @returns {boolean}
   */
  #isKept(session: PivotSession): boolean {
    return session.destination === 'newSheet' || session.touched || session.controller.isPivotOn();
  }

  /**
   * Follows the SheetsBar plugin being on or off. The first time it is on, the pivot table of the grid
   * becomes the one of the active sheet tab. When it goes off, the pivot table of the sheet the grid
   * holds becomes the one of the grid, and the others are dropped.
   */
  #syncSheetsMode(): void {
    const hasSheets = this.#getSheetsBar() !== null;

    if (hasSheets === this.#hasSheets) {
      return;
    }

    const session = this.#activeSession();
    const id = hasSheets ? this.#getActiveSheetId() : null;

    this.#sessions.forEach((other) => {
      if (other !== session) {
        this.#destroySession(other);
      }
    });
    this.#sessions.clear();
    this.#snapshots.clear();
    this.#hasSheets = hasSheets;
    this.#loadedSheetId = id;

    if (session) {
      this.#markTab(session, false);
      session.id = id;
      session.sourceId = id;
      this.#sessions.set(id, session);
    }
  }

  /**
   * Builds a pivot table: its filters, its source, the host of its view, and its controller.
   *
   * @param {SessionSeed} seed What the pivot table is built from.
   * @returns {PivotSession}
   */
  #createSession(seed: SessionSeed): PivotSession {
    const ownTab = seed.destination === 'newSheet';
    const host = this.createViewHost(seed.id === null ? undefined : `${PLUGIN_KEY}:${seed.id}`);
    const session = { ...seed, host, ui: null, touched: false } as unknown as PivotSession;

    if (ownTab) {
      const filters = new SheetFilters({
        readRows: () => session.source.readRows(),
        onChange: () => {
          session.source.invalidate();
          session.controller.handleFilterChange();
        },
      }, seed.filters);

      session.filters = filters;
      session.source = new SheetSource({
        getData: () => (session.sourceId === null
          ? null
          : this.#getSheetsBar()?.getSheetData(session.sourceId) ?? null),
        getSnapshot: () => this.#snapshots.get(session.sourceId as number) ?? null,
        passes: row => filters.passes(row),
        write: changes => this.#writeToSheet(session, changes),
      });
    } else {
      session.filters = this.createFiltersPort();
      session.source = new GridSource(this.hot);
    }

    session.controller = new PivotController({
      raw: this.hot,
      source: session.source,
      fields: seed.fields,
      view: new PivotGridView(host, () => session.source.isAvailable()),
      filters: session.filters,
      grandTotalLabel: this.#getGrandTotalLabel,
      initialConfig: seed.initialConfig ?? {},
      defaults: seed.defaults,
      onConfigChange: config => this.#onSessionConfigChange(session, config),
      onToggle: isShown => this.#onSessionToggle(session, isShown),
    });
    this.#sessions.set(seed.id, session);
    this.#markTab(session, true);

    return session;
  }

  /**
   * Marks the sheet tab of a pivot table that has its own tab with the pivot icon, or clears the mark.
   * The SheetsBar plugin draws it and keeps it by sheet id. A pivot table shown in place of the rows of
   * a sheet leaves the tab plain: that tab is still a data sheet, and the Pivot switch gives the rows back.
   *
   * @param {PivotSession} session The pivot table.
   * @param {boolean} isMarked `true` to mark the tab, `false` to clear the mark.
   */
  #markTab(session: PivotSession, isMarked: boolean): void {
    if (session.destination !== 'newSheet' || session.id === null) {
      return;
    }

    // Not `#getSheetsBar()`: a mark is cleared also while the bar is disabled.
    const sheetsBar = this.hot.getPlugin('sheetsBar') as unknown as SheetsBarApi | undefined;

    sheetsBar?._setSheetTabMark?.(session.id, isMarked ? {
      icon: PIVOT_TAB_ICON,
      description: () => this.hot.getTranslatedPhrase(C.PIVOT_LABEL) ?? '',
    } : null);
  }

  /**
   * Builds the pivot table an update of the plugin replaced, with the layout and the shown view it had.
   *
   * @param {CarriedState} state What the replaced pivot table had.
   * @param {PivotSettings} settings The `pivot` setting.
   */
  #restoreSession(state: CarriedState, settings: PivotSettings): void {
    const isLoaded = state.destination === 'current' && state.id === this.#loadedSheetId;
    const session = this.#createSession({
      id: state.id,
      sourceId: state.sourceId,
      destination: state.destination,
      // The columns of the grid describe only the sheet it holds.
      fields: Array.isArray(settings.fields) || isLoaded ? this.#readFields(settings) : state.fields,
      initialConfig: state.config,
      // A layout the user emptied stays empty when an update builds a new controller.
      defaults: state.keepsDefaults ? settings.defaults : false,
      filters: state.filters,
    });

    session.touched = true;

    if (state.id !== this.#loadedSheetId) {
      session.controller.setActive(false);

      if (state.shown) {
        session.controller.enablePivot();
      }
    }
  }

  /**
   * Builds the pivot table of a sheet tab that has none, for its fields UI: off, with the default layout.
   *
   * @param {number} id The id of the sheet the grid holds.
   * @returns {PivotSession}
   */
  #createSessionOfSheet(id: number): PivotSession {
    const settings = this.#readSettings();
    const session = this.#createSession({
      id, sourceId: id, destination: 'current', fields: this.#readFields(settings), defaults: settings.defaults,
    });

    session.controller.markDataReady();
    session.controller.seedDefaults();
    session.touched = false;

    return session;
  }

  /**
   * Destroys a pivot table: its UI parts, its controller, and the host of its view.
   *
   * @param {PivotSession} session The pivot table.
   */
  #destroySession(session: PivotSession): void {
    if (this.#bound === session) {
      this.#bindFieldsUi(null);
    }

    this.#unmountSessionUi(session);
    this.#markTab(session, false);
    session.controller.destroy();
    session.host.destroy();
    this.#sessions.delete(session.id);
  }

  /**
   * Makes the pivot table of the sheet the grid holds the active one: the others hide their view, the
   * fields UI shows this one, and its view shows when it is on. A tab without a pivot table gets one
   * that is off, and loses it again when the user leaves the tab without using it.
   */
  #syncActiveSession(): void {
    if (this.#hasSheets) {
      this.#loadedSheetId = this.#getActiveSheetId();
    }

    const id = this.#loadedSheetId;
    let session = this.#sessions.get(id) ?? null;

    if (!session && id !== null) {
      session = this.#createSessionOfSheet(id);
    }

    [...this.#sessions.values()].forEach((other) => {
      if (other === session) {
        return;
      }

      other.controller.setActive(false);

      if (!this.#isKept(other)) {
        this.#destroySession(other);
      }
    });

    this.#bindFieldsUi(session);
    session?.controller.setActive(true);
  }

  /**
   * Applies what an enable or an update left for the ready step: the default layout, the layout keys
   * an update named, and the shown view.
   *
   * @param {PivotSession} session The pivot table of the sheet the grid holds.
   * @param {StartState} start The state to apply.
   */
  #applyStartState(session: PivotSession, start: StartState): void {
    const { controller } = session;
    const wasTouched = session.touched;

    if (start.seed) {
      controller.seedDefaults();
      // The default layout is not the user's.
      session.touched = wasTouched;
    }

    if (Object.keys(start.layout).length > 0) {
      controller.setConfig(start.layout);
    }

    if (start.shown) {
      controller.enablePivot();
    } else if (session.destination === 'current') {
      controller.disablePivot();
    }
  }

  /**
   * Applies an `updateSettings()` call that carries `pivot` to the pivot table of the active tab.
   *
   * @param {PivotSettings} payload The `pivot` object of the call.
   */
  #applyUpdate(payload: PivotSettings): void {
    const active = this.#activeSession();
    const layout = layoutOf(payload);
    const shown = hasOwnProperty(payload, 'enabled')
      ? payload.enabled === true
      : active?.controller.isPivotOn() === true;

    if (CONTROLLER_KEYS.some(key => hasOwnProperty(payload, key))) {
      const keepsDefaults = hasOwnProperty(payload, 'defaults');
      const carried = [...this.#sessions.values()]
        .filter(session => session === active || this.#isKept(session))
        .map(session => this.#carry(session, keepsDefaults));
      const carriedActive = carried.find(state => state.id === this.#loadedSheetId);

      if (carriedActive) {
        carriedActive.config = { ...carriedActive.config, ...layout };
        carriedActive.shown = shown;
      }

      this.disablePlugin();
      this.#carried = carried;
      this.enablePlugin();

    } else {
      // The UI parts follow the options; the ready step mounts them again.
      this.#unmountUi();
      this.#startState = { seed: false, layout, shown };
    }
  }

  /**
   * Reads what a new pivot table takes over from one an update replaces.
   *
   * @param {PivotSession} session The pivot table.
   * @param {boolean} keepsDefaults Whether the update names `defaults`.
   * @returns {CarriedState}
   */
  #carry(session: PivotSession, keepsDefaults: boolean): CarriedState {
    return {
      id: session.id,
      sourceId: session.sourceId,
      destination: session.destination,
      fields: session.controller.getSourceFields(),
      filters: session.filters instanceof SheetFilters ? session.filters.exportConditions() : [],
      config: session.controller.getConfig(),
      shown: session.controller.isPivotOn(),
      keepsDefaults,
    };
  }

  /**
   * Shows a pivot table of the rows of the active sheet in a new sheet tab.
   *
   * @param {object} [config] The layout the pivot table starts with.
   */
  #showInNewSheet(config?: Partial<PivotConfig>): void {
    const sheetsBar = this.#getSheetsBar();

    if (!sheetsBar) {
      warnOnce(this.hot, 'pivot.showPivot.newSheet', 'The `newSheet` destination of `showPivot()` needs the ' +
        'SheetsBar plugin. Set `sheetsBar: true`, or use the `current` destination.');

      return;
    }

    this.#syncSheetsMode();

    const active = this.#activeSession();
    const sourceId = active?.destination === 'newSheet' ? active.sourceId : this.#loadedSheetId;

    // A pivot table of a pivot table's own tab reads the same source sheet, while that sheet exists.
    if (!active || sourceId === null || this.#isSwitchingSheets() || !active.controller.hasSource()) {
      return;
    }

    const fields = active.controller.getSourceFields();

    if (active.destination === 'current') {
      this.#snapshots.set(sourceId, captureSourceSnapshot(this.hot, fields));
    }

    const sheet = sheetsBar.addSheet(this.#nextSheetName(sheetsBar), [], undefined, SOURCE_CREATE);

    if (!sheet) {
      return;
    }

    const settings = this.#readSettings();
    const session = this.#createSession({
      id: sheet.id,
      sourceId,
      destination: 'newSheet',
      fields,
      ...(config ? { initialConfig: config } : {}),
      defaults: settings.defaults,
    });

    session.controller.setActive(false);
    session.controller.markDataReady();
    session.controller.seedDefaults();
    session.controller.enablePivot();
    sheetsBar.setActiveSheet(sheet.id, SOURCE_CREATE);
    this.#fieldsUi?.open();
    announce(this.hot.getTranslatedPhrase(C.PIVOT_ANNOUNCE_CREATED_IN_SHEET, { name: sheet.name }) as string, 'polite');
  }

  /**
   * Returns the name of the next pivot sheet: the translated "Pivot 1", "Pivot 2", and so on, with
   * the first number no sheet uses. Sheet names are compared without case, as the SheetsBar plugin does.
   *
   * @param {SheetsBarApi} sheetsBar The SheetsBar plugin.
   * @returns {string}
   */
  #nextSheetName(sheetsBar: SheetsBarApi): string {
    const locale = this.hot.getSettings().locale;
    const taken = new Set(sheetsBar.getSheets().map(sheet => localeLowerCase(sheet.name, locale)));
    let index = 1;
    let name = '';

    do {
      name = this.hot.getTranslatedPhrase(C.PIVOT_SHEET_NAME, { n: index }) as string;
      index += 1;
    } while (taken.has(localeLowerCase(name, locale)));

    return name;
  }

  /**
   * Writes the changes of a drill-through to the source sheet of a pivot table in its own tab. The
   * SheetsBar plugin has no write to a sheet that is not loaded, so the plugin loads the source sheet,
   * writes through the grid's API (validators, hooks, and formulas run as for any edit), and loads the
   * pivot tab again. Returns `false` when the SheetsBar plugin refused the switch and nothing was written.
   *
   * @param {PivotSession} session The pivot table.
   * @param {SourceChanges} changes The changes.
   * @returns {boolean}
   */
  #writeToSheet(session: PivotSession, changes: SourceChanges): boolean {
    const sheetsBar = this.#getSheetsBar();
    const { id, sourceId } = session;

    if (!sheetsBar || id === null || sourceId === null || sheetsBar.getSheetData(sourceId) === null) {
      return false;
    }

    if (sourceId === this.#loadedSheetId) {
      applySourceChanges(this.hot, changes);

      return true;
    }

    this.#isWritingToSheet = true;

    try {
      if (!sheetsBar.setActiveSheet(sourceId, SOURCE_WRITE)) {
        warn('The Pivot plugin could not write to the source sheet: the SheetsBar plugin refused the switch to it.');

        return false;
      }

      try {
        applySourceChanges(this.hot, changes);
      } finally {
        sheetsBar.setActiveSheet(id, SOURCE_WRITE);
      }
    } finally {
      this.#isWritingToSheet = false;

      // A refused switch back leaves the source sheet on screen: its own pivot table takes over.
      if (this.#loadedSheetId !== id) {
        this.#syncActiveSession();
      }
    }

    return true;
  }

  /**
   * Mounts the UI parts of a pivot table that hang on its view, once per pivot table and options
   * update: the wizard (`wizard`), the header menu (`headerMenu`), and the drill-through (`drillThrough`).
   *
   * @param {PivotSession} session The pivot table.
   * @returns {SessionUi}
   */
  #mountSessionUi(session: PivotSession): SessionUi {
    if (session.ui) {
      return session.ui;
    }

    const wizard = this.getSetting('wizard') !== false;
    const context = createPivotUiContext({
      hot: this.hot,
      controller: session.controller,
      eventManager: this.eventManager,
      wizard,
      // The wizard is a dialog of the Dialog plugin: with `dialog` off the guide is not offered.
      guide: wizard && requireDialogPlugin(this.hot, 'wizard') !== null,
      ownTab: session.destination === 'newSheet',
      startWizard: () => this._startWizard(),
    });
    const ui: SessionUi = { context, wizard: null, headerMenu: null, drillThrough: null };

    session.ui = ui;

    if (context.guide) {
      ui.wizard = mountWizard(context, { focusFieldsUi: () => this.#fieldsUi?.focus() });
    }

    if (this.getSetting('headerMenu') !== false) {
      ui.headerMenu = mountHeaderMenu(context);
    }

    if (this.getSetting('drillThrough') !== false) {
      ui.drillThrough = mountDrillThrough(context);
    }

    return ui;
  }

  /**
   * Destroys the UI parts of a pivot table.
   *
   * @param {PivotSession} session The pivot table.
   */
  #unmountSessionUi(session: PivotSession): void {
    const { ui } = session;

    if (!ui) {
      return;
    }

    session.ui = null;
    ui.wizard?.destroy();
    ui.drillThrough?.destroy();
    ui.headerMenu?.destroy();
  }

  /**
   * Shows a pivot table in the fields UI (the `fieldsUi` option), in place of the one it showed.
   *
   * @param {PivotSession|null} session The pivot table, or `null` to take the fields UI away.
   */
  #bindFieldsUi(session: PivotSession | null): void {
    if (this.#bound === session && (this.#fieldsUi !== null || session === null)) {
      return;
    }

    this.#fieldsUi?.destroy();
    this.#fieldsUi = null;
    this.#bound = session;

    if (session) {
      this.#fieldsUi = mountFieldsUi(
        this.#mountSessionUi(session).context,
        this.getSetting('fieldsUi') === 'toolbar' ? 'toolbar' : 'sidebar',
        this.#fieldsUiState,
      );
    }
  }

  /**
   * Destroys the mounted UI parts of every pivot table.
   */
  #unmountUi(): void {
    this.#bindFieldsUi(null);
    this.#sessions.forEach(session => this.#unmountSessionUi(session));
  }

  /**
   * Destroys the UI parts, the controllers, the view hosts, and the filters ports.
   */
  #release(): void {
    this.#unmountUi();
    this.#startState = null;
    [...this.#sessions.values()].forEach(session => this.#destroySession(session));
  }

  /**
   * Returns the filters port of the active pivot table when it is the built-in bridge, which takes
   * the forwarded hooks.
   *
   * @returns {FiltersBridge | null}
   */
  #getFiltersBridge(): FiltersBridge | null {
    const filters = this.#activeSession()?.filters;

    return filters instanceof FiltersBridge ? filters : null;
  }

  /**
   * Returns the "Create pivot table" entry of the context menu. With the SheetsBar plugin it opens a
   * submenu with the two destinations.
   *
   * @returns {object[]}
   */
  #createContextMenuEntries = (): { key: string }[] => {
    return [createPivotEntry(this.hot, {
      hasSheets: this.#getSheetsBar() !== null,
      isShown: () => this.isPivotShown(),
      show: destination => this.#showFromMenu(destination),
    })];
  };

  /**
   * A pick of the "Create pivot table" entry. With sheet tabs the pick may replace the whole grid area
   * by a view in another tab, so the focus goes to the fields UI once the menu has closed: the cell
   * the menu opened from is no longer on screen.
   *
   * @param {PivotDestination} destination The picked destination.
   */
  #showFromMenu(destination: PivotDestination): void {
    this.showPivot({ destination });

    if (this.#hasSheets && this.isPivotShown()) {
      this.hot._registerTimeout(() => this.#fieldsUi?.focus(), 0);
    }
  }

  /**
   * Returns the "Pivot" entry of the column menu of the source grid (the `headerMenu` option).
   *
   * @returns {object[]}
   */
  #createDropdownMenuEntries = (): { key: string }[] => {
    const ui = this.#activeSession()?.ui;

    return ui?.headerMenu ? sourceHeaderEntries(ui.context) : [];
  };

  /**
   * The layout of a pivot table changed: fires the `afterPivotConfigChange` hook.
   *
   * @param {PivotSession} session The pivot table.
   * @param {object} config The new pivot config.
   */
  #onSessionConfigChange(session: PivotSession, config: object): void {
    session.touched = true;
    this.hot.runHooks('afterPivotConfigChange', config);
  }

  /**
   * A pivot view was shown or hidden by its switch or the API: fires the `afterPivotToggle` hook.
   *
   * @param {PivotSession} session The pivot table.
   * @param {boolean} isShown Whether the pivot view is shown.
   */
  #onSessionToggle(session: PivotSession, isShown: boolean): void {
    session.touched = true;
    this.hot.runHooks('afterPivotToggle', isShown);
  }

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
    return this.hot.getTranslatedPhrase(EMPTY_PHRASES[reason]) as string;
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

    // Only the shown view takes a header click.
    this.#activeSession()?.controller.setConfig({ sort });
  };

  /**
   * The source data changed: every pivot table of these rows recomputes the next time it is shown.
   */
  #onSourceDataChange = (): void => {
    if (this.#isSwitchingSheets()) {
      return;
    }

    this.#sessionsOfLoadedSheet().forEach((session) => {
      session.controller.markDirty();

      if (session.filters instanceof FiltersBridge) {
        session.filters.clearCounts();
      }
    });
  };

  /**
   * The grid loaded data. A load the SheetsBar plugin makes to show a sheet changes no source data.
   *
   * @param {Array} sourceData The loaded data.
   * @param {boolean} initialLoad Whether it is the first load.
   * @param {string} [source] The source of the load.
   */
  #onSourceDataLoad = (sourceData: unknown, initialLoad: boolean, source?: string): void => {
    if (typeof source !== 'string' || !source.endsWith('.switch')) {
      this.#onSourceDataChange();
    }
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
    if (!this.#isSwitchingSheets()) {
      this.#sessionsOfLoadedSheet().forEach(session => session.controller.markDirty());
    }
  };

  /**
   * The visual order of the source rows changed.
   */
  #onSourceRowOrderChange = (): void => {
    if (!this.#isSwitchingSheets()) {
      this.#sessionsOfLoadedSheet().forEach(session => session.controller.markRowOrderChanged());
    }
  };

  /**
   * The filters of the source grid ran. A pivot table in its own tab follows the filters of its source
   * sheet from the snapshot taken when the user leaves that sheet.
   */
  #onAfterFilter = (): void => {
    const session = this.#activeSession();

    if (session?.destination === 'current' && !this.#isSwitchingSheets()) {
      session.controller.handleFilterChange();
    }
  };

  /**
   * Passes the options the pivot views follow (their size, language, and locale) to the view hosts.
   *
   * @param {object} changed The settings the `updateSettings()` call carried.
   */
  #onAfterUpdateSettings = (changed: object): void => {
    this.#sessions.forEach(session => session.host.syncSettings(changed));
  };

  /**
   * Passes a theme change to the view hosts.
   *
   * @param {string|boolean|undefined} themeName The theme class name.
   */
  #onAfterSetTheme = (themeName: string | boolean | undefined): void => {
    this.#sessions.forEach(session => session.host.useTheme(typeof themeName === 'string' ? themeName : null));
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

  /**
   * The user leaves a sheet. While the grid still holds it, the plugin takes the snapshot the pivot
   * tables in their own tabs read this sheet through: which rows pass its filters, and how it shows
   * its columns. A pivot table whose surviving rows changed recomputes the next time it is shown.
   *
   * @param {number} oldSheetId The id of the sheet being left.
   */
  #onBeforeSheetTabChange = (oldSheetId: number): void => {
    this.#syncSheetsMode();

    const dependents = [...this.#sessions.values()]
      .filter(session => session.destination === 'newSheet' && session.sourceId === oldSheetId);

    if (dependents.length === 0 || oldSheetId !== this.#loadedSheetId) {
      return;
    }

    const fields = (dependents[0] as PivotSession).controller.getSourceFields();
    const snapshot = captureSourceSnapshot(this.hot, fields);
    const isSame = keepsSameRows(this.#snapshots.get(oldSheetId) ?? null, snapshot);

    this.#snapshots.set(oldSheetId, snapshot);

    if (!isSame) {
      dependents.forEach(session => session.controller.markDirty());
    }
  };

  /**
   * Another sheet tab is active: its pivot table takes the fields UI and shows its view.
   *
   * @param {number} oldSheetId The id of the sheet that was left.
   * @param {number} newSheetId The id of the active sheet.
   */
  #onAfterSheetTabChange = (oldSheetId: number, newSheetId: number): void => {
    this.#syncSheetsMode();

    // The two switches of a write to a source sheet: the pivot tab stays the one on screen.
    if (this.#isWritingToSheet) {
      this.#loadedSheetId = newSheetId;

      return;
    }

    this.#syncActiveSession();
  };

  /**
   * A sheet was added. The copy of a tab that has a pivot table gets a copy of it: the same layout,
   * and for a pivot table in its own tab the same source sheet. The copy of a source sheet gets no
   * pivot tables.
   *
   * @param {number} sheetId The id of the new sheet.
   * @param {string} name The name of the new sheet.
   * @param {number|null} duplicateOfId The id of the sheet it copies, or `null`.
   */
  #onAfterSheetTabAdd = (sheetId: number, name: string, duplicateOfId: number | null): void => {
    this.#syncSheetsMode();

    const original = duplicateOfId === null ? null : this.#sessions.get(duplicateOfId) ?? null;

    if (!original || !this.#isKept(original) || this.#sessions.has(sheetId)) {
      return;
    }

    const state = this.#carry(original, false);
    const copy = this.#createSession({
      id: sheetId,
      sourceId: state.destination === 'newSheet' ? state.sourceId : sheetId,
      destination: state.destination,
      fields: state.fields,
      initialConfig: state.config,
      defaults: false,
      filters: state.filters,
    });

    copy.touched = true;
    copy.controller.setActive(false);
    copy.controller.markDataReady();

    if (state.shown) {
      copy.controller.enablePivot();
    }
  };

  /**
   * A sheet was removed. Its own pivot table goes with it. A pivot table in another tab that read its
   * rows stays, with a message in place of its rows: removing a tab never removes another tab.
   *
   * @param {number} sheetId The id of the removed sheet.
   */
  #onAfterSheetTabRemove = (sheetId: number): void => {
    this.#syncSheetsMode();

    const own = this.#sessions.get(sheetId);

    if (own) {
      this.#destroySession(own);
    }

    this.#snapshots.delete(sheetId);
    this.#sessions.forEach((session) => {
      if (session.sourceId === sheetId) {
        session.source.invalidate();
        session.controller.markDirty();
        // The view on screen shows the message at once.
        session.controller.handleFilterChange();
      }
    });
  };
}
