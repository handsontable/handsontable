import { BasePlugin } from '../base';
import { throwWithCause } from '../../helpers/errors';
import { hasOwnProperty, deepClone } from '../../helpers/object';
import { warn } from '../../helpers/console';
import { rangeEach } from '../../helpers/number';
import { arrayEach, arrayReduce } from '../../helpers/array';
import * as C from '../../i18n/constants';
import { registerMenuEntries } from '../../utils/menu/menuEntries';
import {
  top as menuItemTop,
  bottom as menuItemBottom,
  left as menuItemLeft,
  right as menuItemRight,
  noBorders as menuItemNoBorders,
} from './contextMenuItem';
import {
  createId,
  createContextMenuCustomBorder,
  createDefaultCustomBorder,
  createSingleEmptyBorder,
  createEmptyBorders,
  extendDefaultBorder,
  hasLeftRightTypeOptions,
  hasStartEndTypeOptions,
  toInlinePropName,
  normalizeBorder,
  denormalizeBorder,
  getShiftedIndexAfterInsert,
  getShiftedIndexAfterRemove,
  resolveRangeBorderSide,
  getViewportUnionRanges,
  isIndexInViewportUnion,
} from './utils';
import type { BorderSettings, BorderObject, CustomBorderConfig, BordersCellProperties } from './utils';
import { detectSelectionType, normalizeSelectionFactory } from '../../selection';
import { isDefined } from '../../helpers/mixed';
import type { HotInstance } from '../../core/types';
import type VisualSelection from '../../selection/highlight/visualSelection';
import { LICENSE } from './feature.generated';

export const PLUGIN_KEY = 'customBorders';
export const PLUGIN_PRIORITY = 335;

export type { BorderSettings, BorderObject };

/**
 * The four sides a border can be applied to.
 */
type BorderSide = 'top' | 'bottom' | 'start' | 'end';

/**
 * `HotInstance` with the `_removeCellMetaByPhysicalIndex` and `_setCellMetaByPhysicalIndex` methods,
 * which exist on the Core runtime object but are not part of the `HotInstance` type.
 */
type HotInstanceInternal = HotInstance & {
  _removeCellMetaByPhysicalIndex(physicalRow: number, physicalColumn: number, key: string): void;
  _setCellMetaByPhysicalIndex(physicalRow: number, physicalColumn: number, key: string, value: unknown): void;
};

/**
 * Type guard returning true when the given value is a non-null object.
 *
 * @param {unknown} value The value to test.
 * @returns {boolean}
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/**
 * Type guard returning true when the value can be used as a custom-border configuration
 * record. Cascaded or partial `borders` meta is a record without `id`/`row`/`col`.
 *
 * @param {unknown} value The value to test.
 * @returns {boolean}
 */
function isCustomBorderConfig(value: unknown): value is CustomBorderConfig {
  return isRecord(value);
}

/**
 * Type guard for cell coordinate objects with `row` and `col` number properties.
 *
 * @param {unknown} value The value to test.
 * @returns {boolean}
 */
function isCellCoord(value: unknown): value is { row: number; col: number } {
  return isRecord(value) && typeof value.row === 'number' && typeof value.col === 'number';
}

/**
 * The border model version `CustomBorders#captureState()` records.
 */
interface BorderModelState {
  readonly version: number;
}

/**
 * Tells whether a value is a state `CustomBorders#captureState()` recorded.
 *
 * @param {*} value The value to test.
 * @returns {boolean}
 */
function isBorderModelState(value: unknown): value is BorderModelState {
  return isRecord(value) && typeof value.version === 'number';
}

const SUPPORTED_STYLES = ['dashed', 'dotted', 'solid'];

/**
 * Default number of border configuration entries applied per background batch when
 * `customBordersProgressive` is enabled. Sized so a batch stays within a frame budget.
 */
const DEFAULT_PROGRESSIVE_CHUNK_SIZE = 5000;

/**
 * @plugin CustomBorders
 * @class CustomBorders
 *
 * @description
 * This plugin enables an option to apply custom borders through the context menu (configurable with context menu key
 * `borders`).
 *
 * To initialize Handsontable with predefined custom borders, provide cell coordinates and border styles in a form
 * of an array.
 *
 * When a border property is set to `true` or to an empty object `{}`, the default style is applied:
 * **1px solid black**. For a single cell, and in `setBorders()`, a falsy value (`false`, `''`) hides that side.
 * In a `range` configuration with a range-level `border` object, an empty side (`{}`, `''`, or `true`) takes that
 * border's style instead.
 *
 * The plugin also integrates with the {@link ContextMenu} plugin. Adding `'borders'` to the
 * [`contextMenu`](@/api/options.md#contextmenu) items enables users to apply or remove borders on selected cells
 * directly from the right-click menu. A border added from the menu is 1px wide and takes its color from the
 * `--ht-custom-borders-default-color` theme variable, so it stays visible in dark color schemes. Its stored
 * `color` is `'var(--ht-custom-borders-default-color, #000)'`, which falls back to black when no theme is loaded.
 *
 * See [`customBorders` configuration option](@/api/options.md#customBorders) or go to
 * [Custom cell borders demo](@/guides/cell-features/formatting-cells/formatting-cells.md#custom-cell-borders) for more examples.
 *
 * @example
 * ```js
 * // Enable custom borders with context menu integration.
 * // When a border property is an empty object, the default style (1px solid black) is applied.
 * new Handsontable(container, {
 *   customBorders: [
 *     {
 *       range: {
 *         from: { row: 1, col: 1 },
 *         to: { row: 3, col: 4 },
 *       },
 *       top: {},    // default: 1px solid black
 *       bottom: {}, // default: 1px solid black
 *       start: {},  // default: 1px solid black
 *       end: {},    // default: 1px solid black
 *     },
 *     {
 *       row: 2,
 *       col: 2,
 *       start: { width: 2, color: 'red', style: 'dotted' },
 *       end: { width: 1, color: 'green', style: 'dashed' },
 *       top: true,  // default: 1px solid black
 *       bottom: {}, // default: 1px solid black
 *     },
 *   ],
 *   // Enable the 'borders' item in the context menu so users can
 *   // apply or remove borders from the right-click menu.
 *   contextMenu: ['borders'],
 * });
 * ```
 */
export class CustomBorders extends BasePlugin {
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
   * Returns the settings keys that trigger the plugin update on `updateSettings()`. Beside the
   * plugin key itself this covers `customBordersProgressive`, which changes how the very same
   * configuration is applied - without it, switching only that option would stay inert until some
   * unrelated `customBorders` update happened to come along.
   */
  static get SETTING_KEYS(): string[] | boolean {
    return [PLUGIN_KEY, 'customBordersProgressive'];
  }

  /**
   * The border model behind {@link CustomBorders#savedBorders}.
   */
  #savedBorders: BorderObject[] = [];

  /**
   * `true` when a trim or a filter changed the visible rows and the border model has not been rebuilt
   * from the `borders` meta yet. The rebuild walks every user-defined meta key, so it runs once, the
   * next time anything reads or writes the model (the render's viewport sync, `getBorders()`, a
   * structural change), instead of once per `trimRow()` call.
   */
  #isModelRebuildPending: boolean = false;
  /**
   * The visible rows (physical indexes in visual order) as they were when the running
   * `updateSettings()` call started. The index mapper replaces the array on every cache update and
   * never mutates it, so holding the reference is a free snapshot. `null` outside an update.
   */
  #visibleRowsBeforeUpdate: number[] | null = null;

  /**
   * Positions of the saved borders in the `savedBorders` array, keyed by the border id.
   * Lets bulk border operations locate an existing border in O(1) instead of scanning the array.
   */
  #savedBordersIndex: Map<string, number> = new Map();

  /**
   * Cache of the plugin-created custom selections keyed by the border id. Under viewport
   * virtualization this holds only the selections currently in the rendered range.
   */
  #customSelectionsCache: Map<string, VisualSelection> = new Map();

  /**
   * Visual-row index of the saved borders: maps a visual row to the borders on that row. Lets the
   * viewport sync collect only the borders inside the rendered range in O(viewport) instead of
   * scanning every saved border each render. Rebuilt lazily from `savedBorders` when marked stale.
   */
  #bordersByRow: Map<number, BorderObject[]> = new Map();

  /**
   * When `true`, `#bordersByRow` is stale and rebuilt on the next viewport sync. Set whenever the
   * `savedBorders` model changes; keeps the per-frame sync cost bounded by the viewport, not the
   * total border count.
   */
  #bordersByRowDirty: boolean = true;

  /**
   * Visual-row index of the borders a progressive `updateSettings()` replace is taking over from.
   * The viewport sync keeps drawing them, cell by cell, until the new configuration reaches the cell
   * or the load ends. `null` outside such a replace.
   */
  #outgoingBordersByRow: Map<number, BorderObject[]> | null = null;

  /**
   * Ids of the rendered selections in `#customSelectionsCache` that draw an outgoing border rather
   * than one of the current model. The viewport sync replaces them as soon as the model holds a
   * border for the same cell.
   */
  #outgoingSelectionIds: Set<string> = new Set();

  /**
   * The borders on screen when `updatePlugin()` started a progressive replace, handed over to
   * `changeBorderSettings()` once the model reset is done. `null` when the update is not one.
   */
  #carriedBorders: BorderObject[] | null = null;

  /**
   * `true` from an `enablePlugin()` until the borders the settings declare are applied. `updatePlugin()`
   * and `onDataReady()` apply them themselves; otherwise the ready step does (at init, and after a direct
   * `enablePlugin()` call).
   */
  #declaredBordersOwed = false;

  /**
   * During a `createCustomBorders` pass, holds the `row,col` keys already written in this pass, so a
   * cell touched for the first time can skip the existing-meta merge read (there is nothing to merge
   * on a fresh cell - the pass starts after the previous borders' meta is cleared). Only cells hit by
   * an overlapping range are re-read. Outside a config pass this is `null`, so every other code path
   * (e.g. `setBorders`) keeps reading existing meta and merges as before. Cuts a full O(N)
   * `getCellMeta` pass out of applying a large, non-overlapping `customBorders` config.
   *
   * A progressive load keeps the Set alive across its batches (see {@link #inConfigPass} for why
   * that does not leak the skip into the gaps between them).
   */
  #configPassTouched: Set<string> | null = null;

  /**
   * `true` only while `createCustomBorders` is running. A progressive load must keep
   * {@link #configPassTouched} alive across all of its batches, so that ranges overlapping across a
   * batch boundary still merge - but the Set alone cannot gate the first-touch skip, because the
   * batches are separated by timeouts during which application code can call the public API. Without
   * this flag a `setBorders` call landing in such a gap would treat the cell as a first touch, skip
   * the existing-meta read, and silently drop the sides already on that cell.
   */
  #inConfigPass: boolean = false;

  /**
   * Guards the plugin's own `borders` cell-meta writes so the `afterSetCellMeta` /
   * `afterRemoveCellMeta` listeners react only to external writes (UndoRedo restoring meta, user
   * code calling `setCellMeta` directly). Without it every internal write would re-enter the model
   * upsert it originated from.
   */
  #isInternalMetaWrite: boolean = false;

  /**
   * Whether a render following external `borders` cell-meta writes is already scheduled. External
   * writes arrive one cell at a time (UndoRedo restores the meta of an undone row/column removal
   * cell by cell), so the render is coalesced into a single pass for the whole synchronous batch
   * instead of one full render per cell.
   */
  #isMetaSyncRenderScheduled: boolean = false;

  /**
   * Pending border configuration entries for a progressive (background-batched) application, or
   * `null` when no progressive load is in flight. Set when `customBordersProgressive` is enabled.
   */
  #progressiveQueue: CustomBorderConfig[] | null = null;
  /**
   * Advances whenever the border model changes, so UndoRedo can tell whether a step changed it.
   */
  #modelVersion = 0;

  /**
   * Index of the next entry in `#progressiveQueue` to apply.
   */
  #progressiveIndex: number = 0;

  /**
   * Number of entries applied per progressive batch.
   */
  #progressiveChunkSize: number = DEFAULT_PROGRESSIVE_CHUNK_SIZE;

  /**
   * Monotonic generation token for the active progressive load. Bumped on start, finish, flush, and
   * cancel; a scheduled batch aborts if its captured token no longer matches, so stale timers become
   * no-ops without needing to track and clear individual timeout handles.
   */
  #progressiveToken: number = 0;

  /**
   * Physical row index of each saved border captured before a row move, parallel to `savedBorders`.
   * Used to re-derive each border's visual row after the move reorders the visual index mapping.
   * `null` when no move is in progress.
   */
  #rowMoveSnapshot: (number | null)[] | null = null;

  /**
   * Physical column index of each saved border captured before a column move, parallel to
   * `savedBorders`. Used to re-derive each border's visual column after the move reorders the
   * visual index mapping. `null` when no move is in progress.
   */
  #columnMoveSnapshot: (number | null)[] | null = null;

  /**
   * Saved borders. Reading them completes a model rebuild a trim or a filter deferred.
   *
   * @private
   * @type {Array}
   */
  get savedBorders(): BorderObject[] {
    this.#flushPendingModelRebuild();

    return this.#savedBorders;
  }

  /**
   * Replaces the saved borders.
   *
   * @private
   */
  set savedBorders(borders: BorderObject[]) {
    this.#savedBorders = borders;
  }

  /**
   * Checks if the plugin is enabled in the handsontable settings. This method is executed in {@link Hooks#beforeInit}
   * hook and if it returns `true` then the {@link CustomBorders#enablePlugin} method is called.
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

    registerMenuEntries(this, () => this.#createMenuEntries(), { contextMenu: {} });
    this.addHook('beforeCreateRow', this.#onBeforeCreateRow);
    this.addHook('afterCreateRow', this.#onAfterCreateRow);
    this.addHook('beforeRemoveRow', this.#onBeforeRemoveRow);
    this.addHook('afterRemoveRow', this.#onAfterRemoveRow);
    this.addHook('beforeCreateCol', this.#onBeforeCreateCol);
    this.addHook('afterCreateCol', this.#onAfterCreateCol);
    this.addHook('beforeRemoveCol', this.#onBeforeRemoveCol);
    this.addHook('afterRemoveCol', this.#onAfterRemoveCol);
    this.addHook('beforeRowMove', this.#onBeforeRowMove);
    this.addHook('afterRowMove', this.#onAfterRowMove);
    this.addHook('afterDetachChild', this.#onAfterDetachChild);
    this.addHook('beforeColumnMove', this.#onBeforeColumnMove);
    this.addHook('afterColumnMove', this.#onAfterColumnMove);
    this.addHook('beforeViewRender', this.#onBeforeViewRender);
    this.addHook('afterSetCellMeta', this.#onAfterSetCellMeta);
    this.addHook('afterRemoveCellMeta', this.#onAfterRemoveCellMeta);
    this.addHook('beforeFilter', this.#onBeforeTrimmingChange);
    this.addHook('afterFilter', this.#onAfterFilter);
    this.addHook('beforeTrimRow', this.#onBeforeTrimmingChange);
    this.addHook('beforeUntrimRow', this.#onBeforeTrimmingChange);
    this.addHook('afterTrimRow', this.#onAfterTrimmingChange);
    this.addHook('afterUntrimRow', this.#onAfterTrimmingChange);
    // Ahead of the `afterUpdateSettings` listener that runs `TrimRows#updatePlugin()`, so it reads the
    // visible rows from before the update.
    this.addHook('afterUpdateSettings', this.#onUpdateSettingsStart, -1);
    this.addHook('afterUpdateSettings', this.#onAfterUpdateSettings);
    this.addHook('beforeLoadData', this.#onBeforeDataReplacement);
    this.addHook('beforeUpdateData', this.#onBeforeDataReplacement);
    // Ahead of the application's own `afterLoadData` listeners: one that trims or filters (to re-apply a
    // saved filter) marks a model rebuild from the meta, and that rebuild must not see the meta
    // `loadData` just dropped. The registration order moves on `updatePlugin()`, the order index does not.
    this.addHook('afterLoadData', this.#onAfterLoadData, -1);

    this.#declaredBordersOwed = true;

    super.enablePlugin();
  }

  /**
   * Disables the plugin functionality for this Handsontable instance.
   */
  disablePlugin() {
    this.#cancelProgressiveApply();
    this.#visibleRowsBeforeUpdate = null;
    this.hideBorders();

    super.disablePlugin();
  }

  /**
   * Updates the plugin's state.
   *
   * This method is executed when [`updateSettings()`](@/api/core.md#updatesettings) is invoked with any of the following configuration options:
   *  - [`customBorders`](@/api/options.md#customborders)
   */
  updatePlugin() {
    this.#carriedBorders = this.#collectBordersForProgressiveReplace();

    try {
      // Disabling the plugin destroys every rendered border. A progressive replace keeps them drawn
      // until the new ones land, so it swaps the model in place and leaves the hooks registered.
      if (this.#carriedBorders === null) {
        // The `afterUpdateSettings` listener the cycle re-registers can still run in this pass, and the
        // snapshot belongs to it: `disablePlugin()` alone would hand it `null` and force a rebuild.
        const visibleRowsBefore = this.#visibleRowsBeforeUpdate;

        this.disablePlugin();
        this.enablePlugin();
        this.#visibleRowsBeforeUpdate = visibleRowsBefore;
      }

      if (this.isDataWorkDeferred()) {
        this.deferDataWork();
      } else {
        this.#declaredBordersOwed = false;
        this.changeBorderSettings();
      }
    } finally {
      this.#carriedBorders = null;
    }

    super.updatePlugin();
  }

  /**
   * Applies the borders the settings declare once the data they describe is loaded. Core's
   * `_applySettingsAndData()` applies settings ahead of their data, and `updatePlugin()` holds the
   * pass back then: run against the rows the grid still held, it dropped every border outside them and
   * wrote the rest into cell meta the load then cleared.
   *
   * @private
   */
  onDataReady() {
    if (this.takeDeferredDataWork()) {
      this.#declaredBordersOwed = false;
      this.changeBorderSettings(false);
    }
  }

  /**
   * Applies the borders the settings declare when no `updatePlugin()` or `onDataReady()` applied them: at
   * init, and after a direct `enablePlugin()` call. Core runs it once after each enable or update, when the
   * data is loaded and the view exists.
   *
   * At init it runs before the `init` hook and the first render, so it does not render: that render syncs
   * the master table's borders, and the overlay clones it builds get theirs from one more render, scheduled
   * for `afterInit`. On a grid already drawn, it renders once.
   *
   * @private
   */
  onGridReady() {
    if (!this.#declaredBordersOwed) {
      return;
    }

    const isInitPass = this.isInitReadyStep();

    this.#declaredBordersOwed = false;
    this.changeBorderSettings(!isInitPass);

    if (isInitPass && this.savedBorders.length > 0) {
      this.hot.addHookOnce('afterInit', this.#onAfterInitRender);
    }
  }

  /**
   * Renders once more after the first render of the grid, which builds the overlay clones that still need a
   * selection pass for the declared borders.
   */
  #onAfterInitRender = () => {
    this.hot.render();
  };

  /**
   * Set custom borders.
   *
   * @example
   * ```js
   * const customBordersPlugin = hot.getPlugin('customBorders');
   *
   * // Using an array of arrays (produced by `.getSelected()` method).
   * customBordersPlugin.setBorders([[1, 1, 2, 2], [6, 2, 0, 2]], {start: {width: 2, color: 'blue'}});
   *
   * // Using an array of CellRange objects (produced by `.getSelectedRange()` method).
   * //  Selecting a cell range.
   * hot.selectCell(0, 0, 2, 2);
   * // Returning selected cells' range with the getSelectedRange method.
   * customBordersPlugin.setBorders(hot.getSelectedRange(), {start: {hide: false, width: 2, color: 'blue'}});
   * ```
   *
   * @param {Array[]|CellRange[]} selectionRanges Array of selection ranges.
   * @param {object} borderObject Object with `top`, `bottom`, `start`, and `end` properties.
   * Each side object can include:
   * - `width` (`number`) Border width in pixels (default: `1`).
   * - `color` (`string`) CSS border color value (default: `'#000'`).
   * - `hide` (`boolean`) Hides a border side when set to `true`.
   * Legacy aliases `left` and `right` are also supported and are normalized to `start` and `end`.
   */
  setBorders(selectionRanges: unknown[], borderObject?: Record<string, unknown>): void {
    this.runOperation('custom_borders', () => this.#setBorders(selectionRanges, borderObject));
  }

  /**
   * The body of `setBorders()`, run inside its operation.
   *
   * @param {Array} selectionRanges The ranges to set the borders of.
   * @param {object} [borderObject] The border descriptor.
   */
  #setBorders(selectionRanges: unknown[], borderObject?: Record<string, unknown>): void {
    let borderKeys = ['top', 'bottom', 'start', 'end'];
    let normBorder: Record<string, unknown> | null = null;

    if (borderObject) {
      this.checkSettingsCohesion([borderObject]);

      borderKeys = Object.keys(borderObject);
      normBorder = normalizeBorder(borderObject);
    }

    const selectionType = detectSelectionType(selectionRanges);
    const selectionSchemaNormalizer = normalizeSelectionFactory(selectionType, {
      createCellCoords: this.hot._createCellCoords.bind(this.hot),
      createCellRange: this.hot._createCellRange.bind(this.hot),
    });

    arrayEach(selectionRanges, (selection: unknown) => {
      selectionSchemaNormalizer(selection).forAll((row: number, col: number) => {
        arrayEach(borderKeys, (borderKey: string) => {
          this.prepareBorderFromCustomAdded(row, col, normBorder, toInlinePropName(borderKey));
        });

        return true;
      });
    });

    /*
    A forced render is used (not a fast `view.render()`) so the `beforeViewRender` hook fires and
    `#syncViewportSelections` materializes the custom selections for the just-changed, in-viewport
    borders before the selection borders are drawn. A fast draw can be skipped when Walkontable
    detects no cell/viewport change, which would leave the new border model unrendered.
    */
    this.hot.render();
  }

  /**
   * Get custom borders.
   *
   * @example
   * ```js
   * const customBordersPlugin = hot.getPlugin('customBorders');
   *
   * // Using an array of arrays (produced by `.getSelected()` method).
   * customBordersPlugin.getBorders([[1, 1, 2, 2], [6, 2, 0, 2]]);
   * // Using an array of CellRange objects (produced by `.getSelectedRange()` method).
   * customBordersPlugin.getBorders(hot.getSelectedRange());
   * // Using without param - return all customBorders.
   * customBordersPlugin.getBorders();
   * ```
   *
   * @param {Array[]|CellRange[]} selectionRanges Array of selection ranges.
   * @returns {object[]} Returns array of border objects.
   */
  getBorders(selectionRanges?: unknown[]): Record<string, unknown>[] {
    if (!Array.isArray(selectionRanges)) {
      return this.savedBorders;
    }

    const selectionType = detectSelectionType(selectionRanges);
    const selectionSchemaNormalizer = normalizeSelectionFactory(selectionType, {
      createCellCoords: this.hot._createCellCoords.bind(this.hot),
      createCellRange: this.hot._createCellRange.bind(this.hot),
    });
    const selectedBorders: Record<string, unknown>[] = [];

    arrayEach(selectionRanges, (selection: unknown) => {
      selectionSchemaNormalizer(selection).forAll((row: number, col: number) => {
        arrayEach(this.savedBorders, (border) => {
          if (border.row === row && border.col === col) {
            selectedBorders.push(denormalizeBorder(border));
          }
        });

        return true;
      });
    });

    return selectedBorders;
  }

  /**
   * Clear custom borders.
   *
   * @example
   * ```js
   * const customBordersPlugin = hot.getPlugin('customBorders');
   *
   * // Using an array of arrays (produced by `.getSelected()` method).
   * customBordersPlugin.clearBorders([[1, 1, 2, 2], [6, 2, 0, 2]]);
   * // Using an array of CellRange objects (produced by `.getSelectedRange()` method).
   * customBordersPlugin.clearBorders(hot.getSelectedRange());
   * // Using without param - clear all customBorders.
   * customBordersPlugin.clearBorders();
   * ```
   *
   * @param {Array[]|CellRange[]} selectionRanges Array of selection ranges.
   */
  clearBorders(selectionRanges?: unknown[]): void {
    this.runOperation('custom_borders', () => this.#clearBorders(selectionRanges));
  }

  /**
   * Returns the version of the border model, for UndoRedo. The borders themselves live in the
   * `borders` cell meta, which the undo journal restores; the model is rebuilt from it.
   *
   * @private
   * @param {*} previous The value the previous capture returned.
   * @returns {object}
   */
  captureState(previous: unknown): unknown {
    if (isBorderModelState(previous) && previous.version === this.#modelVersion) {
      return previous;
    }

    return { version: this.#modelVersion };
  }

  /**
   * Rebuilds the border model from the `borders` cell meta an undo or a redo restored, at the cells'
   * current visual coordinates – a restored row or column order moved them without any move hook.
   *
   * @private
   * @param {*} state The recorded state.
   */
  restoreState(state: unknown): void {
    if (isBorderModelState(state)) {
      this.#rebuildModelFromMeta();
    }
  }

  /**
   * Marks the border model for a rebuild from the `borders` cell meta. The sheets bar calls it when a sheet
   * comes back: core writes the sheet's kept cell meta back with its rows, so the meta holds the sheet's
   * borders, a border on a row the filters hide included. The rebuild is deferred like the one a filter or
   * a trim asks for, and runs the first time anything reads the model (the next render at the latest). The
   * view-state restore runs with the index cache suspended, so a rebuild run from there translated each
   * physical index through the order from before the restored sort or move, and drew the border on
   * another record.
   *
   * @private
   */
  _rebuildFromCellMeta(): void {
    this.#deferRebuildAfterIndexChange();
  }

  /**
   * The state is a version only. The borders live in the `borders` cell meta, and UndoRedo reads the
   * columns a step changed from its journal.
   *
   * @private
   * @returns {number[]}
   */
  getStateColumns(): readonly number[] {
    return [];
  }

  /**
   * Returns every `borders` entry of the user-defined cell meta, keyed by physical coordinates.
   */
  #collectBorderedMetas(): { physicalRow: number, physicalColumn: number, value: unknown }[] {
    return this.hot._getMetaManager().getUserDefinedCellMetas()
      .filter(({ key }) => key === 'borders');
  }

  /**
   * Rebuilds the border model and its rendered selections from the stored `borders` cell meta.
   *
   * @param {Array} [bordered] The `borders` meta entries to rebuild from. When omitted, they are
   * collected from the meta manager; a caller that already knows them passes them to skip that walk.
   * @param {boolean} [keepRendered=false] Leaves the rendered selections in place, for a progressive
   * replace that keeps drawing them.
   */
  #rebuildModelFromMeta(
    bordered: { physicalRow: number, physicalColumn: number, value: unknown }[] = this.#collectBorderedMetas(),
    keepRendered = false,
  ) {
    this.#isModelRebuildPending = false;
    this.#cancelProgressiveApply();

    if (!keepRendered) {
      this.#destroyAllSelections();
    }

    this.savedBorders = [];
    this.#rebuildSavedBordersIndex();
    this.#bordersByRow.clear();
    this.#bordersByRowDirty = true;

    bordered.forEach(({ physicalRow, physicalColumn, value }) => {
      const row: number | null = this.hot.toVisualRow(physicalRow);
      const column: number | null = this.hot.toVisualColumn(physicalColumn);
      // A copy: the model edits its border objects in place, and the meta value belongs to the
      // undo journal.
      const descriptor: unknown = deepClone(value);

      if (row === null || column === null || !isCustomBorderConfig(descriptor)) {
        return;
      }

      // The meta is restored already, so only the model is filled in. Writing the meta again would
      // fire the meta hooks once per bordered cell, and a vetoing listener would drop the border.
      const border = extendDefaultBorder(createEmptyBorders(row, column), normalizeBorder(descriptor));

      if (this.countHide(border) < 4) {
        this.insertBorderIntoSettings(border, undefined);
      }
    });
  }

  /**
   * The body of `clearBorders()`, run inside its operation.
   *
   * @param {Array} [selectionRanges] The ranges to clear the borders of.
   */
  #clearBorders(selectionRanges?: unknown[]): void {
    if (selectionRanges) {
      this.setBorders(selectionRanges);

    } else {
      this.#resetBorderModel();
      this.hot.render();
    }
  }

  /**
   * Insert WalkontableSelection instance into Walkontable settings.
   *
   * @private
   * @param {object} border Object with `row` and `col`, `start`, `end`, `top` and `bottom`, `id` and `border` ({Object} with `color`, `width` and `cornerVisible` property) properties.
   * @param {string} [place] Coordinate where add/remove border - `top`, `bottom`, `start`, `end`.
   */
  insertBorderIntoSettings(border: BorderObject, place: string | undefined) {
    const hasSavedBorders = this.checkSavedBorders(border);

    if (!hasSavedBorders) {
      this.savedBorders.push(border);
      this.#savedBordersIndex.set(border.id, this.savedBorders.length - 1);
    }

    this.#modelVersion += 1;

    // Only the model is updated here; the rendered custom selection is created (or refreshed) by
    // `#syncViewportSelections` on the next view render, and only if the border is inside the
    // rendered range. This is what makes the plugin scale: selections and their border DOM are
    // materialized for the viewport, not for every bordered cell. `place` is accepted for backward
    // compatibility but no longer drives an incremental per-side toggle - the sync rebuilds the
    // visible selection from the (already updated) border model, which carries the final side styles.
    //
    // The row index is patched for this one border rather than invalidated wholesale. Marking it
    // dirty would make the next render rebuild it from the whole of `savedBorders`, so a progressive
    // load - which renders once per batch - would rebuild a growing array once per batch and cost
    // O(borders² / chunkSize) over the load, in the exact path the batching exists to speed up.
    this.#indexBorderByRow(border);

    // Drop any selection currently rendering this cell so the sync recreates it from the updated
    // border object. The border id is coordinate-based and unchanged by a style edit, so without this
    // the sync would keep the stale selection (it only adds/removes by id). No-op during bulk config
    // load, when nothing is rendered yet.
    this.#destroyBorderSelection(border.id);
  }

  /**
   * Prepare borders from setting (single cell).
   *
   * @private
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @param {object} borderDescriptor Object with `row` and `col`, `start`, `end`, `top` and `bottom` properties.
   * @param {string} [place] Coordinate where add/remove border - `top`, `bottom`, `start`, `end`.
   */
  prepareBorderFromCustomAdded(
    row: number, column: number, borderDescriptor: CustomBorderConfig | null, place: string | undefined
  ) {
    const nrOfRows = this.hot.countRows();
    const nrOfColumns = this.hot.countCols();

    if (row >= nrOfRows || column >= nrOfColumns) {
      return;
    }

    let border: BorderObject = createEmptyBorders(row, column);

    if (borderDescriptor) {
      // A descriptor means "update these sides": start from the cell's existing borders so the
      // sides it does not mention are kept, then layer the descriptor on top. With no descriptor
      // the border stays all-hidden, which is the "clear this cell" intent handled below.
      border = this.#mergeBaseFromExisting(row, column, this.#readExistingBordersForMerge(row, column));
      border = extendDefaultBorder(border, borderDescriptor);
    }

    // When every side is hidden (e.g. `setBorders(range)` with no style object, used to clear a
    // cell) the border is removed entirely - dropped from the model and its cell meta - rather than
    // stored as an all-hidden object. The rendered selection is reconciled by the viewport sync.
    if (this.countHide(border) === 4) {
      this.removeAllBorders(row, column);

      return;
    }

    // A vetoed meta write must not reach the model - otherwise `getBorders()` would report a border
    // that `getCellMeta().borders` knows nothing about, and clearing the model later would try to
    // remove a meta key that was never written.
    if (!this.#writeBordersMeta(row, column, denormalizeBorder(border))) {
      return;
    }

    this.insertBorderIntoSettings(border, place);
  }

  /**
   * Prepare borders from setting (object).
   *
   * @private
   * @param {object} range {CellRange} The CellRange object.
   * @param {object} customBorder Object with `start`, `end`, `top` and `bottom` properties.
   */
  prepareBorderFromCustomAddedRange(
    range: { from: { row: number; col: number }; to: { row: number; col: number } },
    customBorder: CustomBorderConfig
  ) {
    const lastRowIndex = Math.min(range.to.row, this.hot.countRows() - 1);
    const lastColumnIndex = Math.min(range.to.col, this.hot.countCols() - 1);

    rangeEach(range.from.row, lastRowIndex, (rowIndex: number) => {
      rangeEach(range.from.col, lastColumnIndex, (colIndex: number) => {
        const { border, add } = this.#buildRangeCellBorder(rowIndex, colIndex, customBorder, range);

        // `#buildRangeCellBorder` already merged this cell's existing borders, so overlapping
        // ranges accumulate their sides in the model. The rendered selection is (re)built from the
        // merged model by `#syncViewportSelections` on the next view render. A cell whose meta
        // write is vetoed is skipped entirely, so the model never gets ahead of the meta.
        if (add > 0 && this.#writeBordersMeta(rowIndex, colIndex, denormalizeBorder(border))) {
          this.insertBorderIntoSettings(border, undefined);
        }
      });
    });
  }

  /**
   * Reads the cell's existing borders for a merge, unless this is the first time the cell is touched
   * within a `createCustomBorders` pass - in which case the cell is known to be border-free (the pass
   * runs after the previous borders' meta is cleared), so the read is skipped and `undefined` is
   * returned. Outside a config pass (`#configPassTouched` is `null`) it always reads, preserving the
   * merge behavior of `setBorders` and other callers. Skipping the first-touch read removes a full
   * O(N) `getCellMeta` pass from applying a large, non-overlapping config.
   *
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @returns {unknown} The existing `borders` meta value, or `undefined` when the read is skipped.
   */
  #readExistingBordersForMerge(row: number, column: number): unknown {
    const seen = this.#configPassTouched;

    if (seen === null || !this.#inConfigPass) {
      return this.hot.getCellMeta<BordersCellProperties>(row, column).borders;
    }

    const key = `${row},${column}`;
    const shouldRead = seen.has(key);

    seen.add(key);

    return shouldRead ? this.hot.getCellMeta<BordersCellProperties>(row, column).borders : undefined;
  }

  /**
   * Builds the merge base for a cell from whatever `borders` meta it currently
   * resolves. Cascaded or partial records (column or cell meta without `id`/`row`/`col`)
   * are accepted the same way the `afterSetCellMeta` listener accepts a partial write:
   * start from empty (hidden) sides and layer the normalized existing object on top.
   * Bookkeeping fields always describe this cell – they can be missing or stale when
   * the meta is a cascaded record or a detached snapshot (DEV-2513).
   *
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @param {*} existing The resolved `borders` meta, or `undefined`.
   * @returns {object} A complete plugin-shaped border object for this cell.
   */
  #mergeBaseFromExisting(row: number, column: number, existing: unknown): BorderObject {
    const border = createEmptyBorders(row, column);

    if (!isCustomBorderConfig(existing)) {
      return border;
    }

    return extendDefaultBorder(border, normalizeBorder(deepClone(existing)));
  }

  /**
   * Writes or removes the plugin-owned `borders` cell meta with the re-entrancy guard raised, so
   * the external-write listeners ignore it. Pass `null` to remove the meta.
   *
   * Both `setCellMeta` and `removeCellMeta` are vetoable - a `beforeSetCellMeta` /
   * `beforeRemoveCellMeta` listener returning `false` makes them a no-op (an app blocking border
   * edits on locked cells, for example). The write is therefore verified against the resulting meta
   * and reported back, so callers can leave the border model untouched instead of recording a border
   * that has no cell meta behind it. The verification only runs when a matching `before*` listener
   * is registered - without one no veto is possible, and skipping the read keeps the
   * config-application path free of a per-border `getCellMeta` resolution.
   *
   * The removal is verified against the own property, not the resolved value: a `borders` key
   * cascading from the grid or column level survives `removeCellMeta` (which deletes the own key
   * only), so a resolved read would report a veto that never happened. The check covers the
   * cascade; a `borders` key supplied by a `cells` function is written back as an own property and
   * is unsupported - such values are not plugin-owned and never enter the border model.
   *
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @param {object|null} value The denormalized border object, or `null` to remove.
   * @returns {boolean} `true` when the meta now matches the requested write, `false` when it was vetoed.
   */
  #writeBordersMeta(row: number, column: number, value: Record<string, unknown> | null): boolean {
    // Sampled before the write: a `runOnce` veto listener removes itself the moment it fires, so
    // probing afterwards would read `false` for a write that was in fact vetoed.
    const isVetoable = this.hot.hasHook(value === null ? 'beforeRemoveCellMeta' : 'beforeSetCellMeta');

    this.#isInternalMetaWrite = true;

    try {
      if (value === null) {
        this.hot.removeCellMeta(row, column, 'borders');
      } else {
        this.hot.setCellMeta(row, column, 'borders', value);
      }
    } finally {
      this.#isInternalMetaWrite = false;
    }

    if (!isVetoable) {
      return true;
    }

    // Same effective resolution as `getCellMeta`; the cell already holds stored meta after the
    // write above, so the transient read returns that stored object with its own properties
    // observable.
    const written = this.hot.getCellMetaTransient<BordersCellProperties>(row, column);

    return value === null ? !hasOwnProperty(written, 'borders') : written.borders === value;
  }

  /**
   * Builds the border object for a single cell of a range configuration. The cell's existing
   * borders are merged first, so a cell touched by several overlapping ranges keeps every side.
   * Each side that lies on a range edge is resolved through {@link resolveRangeBorderSide}, so an
   * empty side inherits the range-level `border` style instead of the default.
   *
   * @param {number} rowIndex Visual row index of the cell.
   * @param {number} colIndex Visual column index of the cell.
   * @param {object} customBorder The range configuration object.
   * @param {object} range The `{ from, to }` range the configuration applies to.
   * @returns {object} The merged border and the number of sides applied to this cell.
   */
  #buildRangeCellBorder(
    rowIndex: number,
    colIndex: number,
    customBorder: CustomBorderConfig,
    range: { from: { row: number; col: number }; to: { row: number; col: number } }
  ): { border: BorderObject; add: number } {
    const existing = this.#readExistingBordersForMerge(rowIndex, colIndex);
    const border = this.#mergeBaseFromExisting(rowIndex, colIndex, existing);
    let add = 0;

    const applyEdge = (isEdge: boolean, sideKey: BorderSide) => {
      // `range.to.row`/`range.to.col` may lie beyond the table; those cells are never iterated.
      if (isEdge && hasOwnProperty(customBorder, sideKey)) {
        border[sideKey] = resolveRangeBorderSide(customBorder[sideKey], customBorder.border);
        add += 1;
      }
    };

    applyEdge(rowIndex === range.from.row, 'top');
    applyEdge(rowIndex === range.to.row, 'bottom');
    applyEdge(colIndex === range.from.col, 'start');
    applyEdge(colIndex === range.to.col, 'end');

    if (isRecord(customBorder.border)) {
      border.border = customBorder.border;
    }

    return { border, add };
  }

  /**
   * Remove border (triggered from context menu).
   *
   * @private
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   */
  removeAllBorders(row: number, column: number) {
    // The meta removal is vetoable, so it runs first: when a `beforeRemoveCellMeta` listener blocks
    // it the cell keeps its `borders` meta, and dropping the border from the model anyway would
    // leave `getBorders()` and `getCellMeta().borders` disagreeing.
    if (!this.#writeBordersMeta(row, column, null)) {
      return;
    }

    this.#dropBorderFromModel(row, column);
  }

  /**
   * Drops the border of a cell from the model, the row index and the rendered selections. The
   * meta is not touched: callers have already removed it, or know it is gone.
   *
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   */
  #dropBorderFromModel(row: number, column: number) {
    const borderId = createId(row, column);

    this.spliceBorder(borderId);
    this.#unindexBorderByRow(row, borderId);
    this.#dropOutgoingBorder(row, borderId);
    // Destroy the rendered selection if this border is currently in the viewport working set; if it
    // is off-screen there is nothing rendered to remove.
    this.#destroyBorderSelection(borderId);
  }

  /**
   * Set borders for each cell re. To border position.
   *
   * @private
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @param {string} place Coordinate where add/remove border - `top`, `bottom`, `start`, `end` and `noBorders`.
   * @param {boolean} remove True when remove borders, and false when add borders.
   */
  setBorder(row: number, column: number, place: string, remove: boolean | undefined) {
    const meta = this.hot.getCellMeta<BordersCellProperties>(row, column).borders;
    const bordersMeta = this.#mergeBaseFromExisting(row, column, meta);

    if (remove) {
      bordersMeta[place] = createSingleEmptyBorder();

      const hideCount = this.countHide(bordersMeta);

      if (hideCount === 4) {
        this.removeAllBorders(row, column);

      } else if (this.#writeBordersMeta(row, column, denormalizeBorder(bordersMeta))) {
        this.insertBorderIntoSettings(bordersMeta, undefined);
      }

    } else {
      bordersMeta[place] = createContextMenuCustomBorder();

      // The meta is written first so a vetoed write leaves the model untouched.
      if (this.#writeBordersMeta(row, column, denormalizeBorder(bordersMeta))) {
        this.insertBorderIntoSettings(bordersMeta, undefined);
      }
    }
  }

  /**
   * Prepare borders based on cell and border position.
   *
   * @private
   * @param {CellRange[]} selected An array of CellRange objects.
   * @param {string} place Coordinate where add/remove border - `top`, `bottom`, `left`, `right` and `noBorders`.
   * @param {boolean} remove True when remove borders, and false when add borders.
   */
  prepareBorder(
    selected: Record<string, unknown>[],
    place: string, remove: boolean | undefined
  ) {
    this.runOperation('custom_borders', () => this.#prepareBorder(selected, place, remove));
  }

  /**
   * The body of `prepareBorder()`, run inside its operation.
   *
   * @param {CellRange[]} selected An array of CellRange objects.
   * @param {string} place Coordinate where add/remove border.
   * @param {boolean} remove True when remove borders, and false when add borders.
   */
  #prepareBorder(
    selected: Record<string, unknown>[],
    place: string, remove: boolean | undefined
  ) {
    arrayEach(selected, (item) => {
      if (!isCellCoord(item.start) || !isCellCoord(item.end)) {
        return;
      }

      const { start, end } = { start: item.start, end: item.end };

      if (start.row === end.row && start.col === end.col) {
        if (place === 'noBorders') {
          this.removeAllBorders(start.row, start.col);
        } else {
          this.setBorder(start.row, start.col, place, remove);
        }

      } else {
        switch (place) {
          case 'noBorders':
            rangeEach(start.col, end.col, (colIndex) => {
              rangeEach(start.row, end.row, (rowIndex) => {
                this.removeAllBorders(rowIndex, colIndex);
              });
            });
            break;

          case 'top':
            rangeEach(start.col, end.col, (topCol) => {
              this.setBorder(start.row, topCol, place, remove);
            });
            break;

          case 'bottom':
            rangeEach(start.col, end.col, (bottomCol) => {
              this.setBorder(end.row, bottomCol, place, remove);
            });
            break;

          case 'start':
            rangeEach(start.row, end.row, (rowStart) => {
              this.setBorder(rowStart, start.col, place, remove);
            });
            break;

          case 'end':
            rangeEach(start.row, end.row, (rowEnd) => {
              this.setBorder(rowEnd, end.col, place, remove);
            });
            break;
          default:
            break;
        }
      }
    });

    // Border changes above only updated the model; render so `#syncViewportSelections` materializes
    // the visible selections for the changed cells.
    this.hot.render();
  }

  /**
   * Create borders from settings.
   *
   * @private
   * @param {Array} customBorders Object with `row` and `col`, `start`, `end`, `top` and `bottom` properties.
   */
  createCustomBorders(customBorders: CustomBorderConfig[]) {
    // Own the first-touch tracking Set only when one is not already active. A progressive load keeps
    // a single Set across all its batches (so overlapping ranges split across batches still merge
    // correctly); a plain synchronous call owns and clears it here.
    const ownsPass = this.#configPassTouched === null;
    const wasInConfigPass = this.#inConfigPass;

    if (ownsPass) {
      this.#configPassTouched = new Set();
    }

    this.#inConfigPass = true;

    try {
      arrayEach(customBorders, (customBorder: CustomBorderConfig) => {
        const normCustomBorder = normalizeBorder(customBorder);

        if (normCustomBorder.range) {
          this.prepareBorderFromCustomAddedRange(normCustomBorder.range, normCustomBorder);

        } else {
          this.prepareBorderFromCustomAdded(
            normCustomBorder.row ?? 0, normCustomBorder.col ?? 0, normCustomBorder, undefined);
        }
      });
    } finally {
      this.#inConfigPass = wasInConfigPass;

      if (ownsPass) {
        this.#configPassTouched = null;
      }
    }
  }

  /**
   * Count hide property in border object.
   *
   * @private
   * @param {object} border Object with `row` and `col`, `start`, `end`, `top` and `bottom`, `id` and
   *                        `border` ({Object} with `color`, `width` and `cornerVisible` property) properties.
   * @returns {number}
   */
  countHide(border: BorderObject) {
    const { top, bottom, start, end } = border;
    const values: (BorderSettings | undefined)[] = [top, bottom, start, end];

    return arrayReduce(values, (accumulator: number, value) => {
      let result = accumulator;

      if (value && value.hide) {
        result += 1;
      }

      return result;
    }, 0);
  }

  /**
   * Hide custom borders. Destroys the rendered working-set selections; the `savedBorders` model is
   * kept so the borders can be re-materialized if the plugin is re-enabled.
   *
   * @private
   */
  hideBorders() {
    this.#destroyAllSelections();
  }

  /**
   * Destroys every plugin-owned custom selection and clears the rendered working set. Selections
   * added to `highlight.customSelections` by other code are left untouched - the plugin only owns
   * the entries tracked in its working-set cache. Does not touch the `savedBorders` model.
   */
  #destroyAllSelections() {
    const { customSelections } = this.hot.selection.highlight;
    const owned = new Set(this.#customSelectionsCache.values());

    for (let index = customSelections.length - 1; index >= 0; index--) {
      if (owned.has(customSelections[index])) {
        customSelections[index].destroy();
        customSelections.splice(index, 1);
      }
    }

    this.#customSelectionsCache.clear();
    this.#outgoingSelectionIds.clear();
  }

  /**
   * Clears the entire border model and its rendered working set: cancels any in-flight progressive
   * load, removes the `borders` meta from every cell that carries it, rebuilds `savedBorders` and its
   * indexes from what is left, and destroys the rendered selections. Shared by `clearBorders()`
   * (clear all) and `changeBorderSettings()` (a fresh array config / `updateSettings` replace). Does
   * not render.
   *
   * The meta is removed by the PHYSICAL coordinates it is stored under, not by the model's. The model
   * keeps the VISUAL coordinates a border was set at, and they stop naming that record once rows are
   * sorted, moved or trimmed: a filter that hid the bordered row left `removeCellMeta` reading the
   * stale index as a raw physical one, so the meta stayed on the record - the grid stopped painting
   * the border while the XLSX export still wrote it and an unrelated undo painted it again. A record
   * a trimming map hides has no visual index at all, so it is cleared through
   * `_removeCellMetaByPhysicalIndex`, which is journaled like `removeCellMeta` but fires no meta hook.
   *
   * @param {boolean} [keepRendered=false] Leaves the rendered selections in place, for a progressive
   * replace that keeps drawing them. Any other reset also drops the borders such a replace carries.
   */
  #resetBorderModel(keepRendered = false) {
    this.#cancelProgressiveApply();

    if (!keepRendered) {
      this.#carriedBorders = null;
    }

    const hot = this.hot as HotInstanceInternal;
    const metaManager = hot._getMetaManager();
    const bordered = this.#collectBorderedMetas();
    const survivors: typeof bordered = [];
    const rowCount = hot.countRows();
    const columnCount = hot.countCols();

    bordered.forEach(({ physicalRow, physicalColumn }) => {
      const row: number | null = hot.toVisualRow(physicalRow);
      const column: number | null = hot.toVisualColumn(physicalColumn);

      if (row !== null && column !== null && row < rowCount && column < columnCount) {
        // A `beforeRemoveCellMeta` listener can veto this removal; such a cell keeps its meta, and
        // the rebuild below gives it its model entry back at its current visual coordinates. The
        // value is read again, as the listener that vetoed may also have changed it.
        if (!this.#writeBordersMeta(row, column, null)) {
          const meta = metaManager.getCellMetaIfExists(physicalRow, physicalColumn);

          if (meta !== undefined && hasOwnProperty(meta, 'borders')) {
            survivors.push({ physicalRow, physicalColumn, value: meta.borders });
          }
        }

        return;
      }

      this.#isInternalMetaWrite = true;

      try {
        hot._removeCellMetaByPhysicalIndex(physicalRow, physicalColumn, 'borders');
      } finally {
        this.#isInternalMetaWrite = false;
      }
    });

    // Rebuilt from the meta that survived (the vetoed removals), so `getBorders()` and
    // `getCellMeta().borders` cannot disagree. Unless `keepRendered` is set, it also destroys the
    // rendered selections. The survivors are passed in, so the clear walks the cell meta once, not twice.
    this.#rebuildModelFromMeta(survivors, keepRendered);
  }

  /**
   * Rebuilds the visual-row index (`#bordersByRow`) from `savedBorders`. Runs at most once per model
   * change (guarded by `#bordersByRowDirty`), never per render, so the per-frame viewport sync stays
   * bounded by the viewport rather than the total border count.
   */
  #rebuildBordersByRow() {
    this.#bordersByRow.clear();

    arrayEach(this.savedBorders, (border) => {
      const rowBorders = this.#bordersByRow.get(border.row);

      if (rowBorders) {
        rowBorders.push(border);
      } else {
        this.#bordersByRow.set(border.row, [border]);
      }
    });

    this.#bordersByRowDirty = false;
  }

  /**
   * Patches a single border into the visual-row index, replacing any entry the row bucket already
   * holds for the same id (a style edit re-inserts a fresh border object for the same cell). Runs
   * only when the index is current - while it is dirty the next sync rebuilds it from scratch, so
   * patching it would be wasted work.
   *
   * @param {object} border The border to index.
   */
  #indexBorderByRow(border: BorderObject) {
    if (this.#bordersByRowDirty) {
      return;
    }

    // A border removed by `checkSavedBorders` (all four sides hidden) is no longer in the model, so
    // it must leave the index rather than enter it.
    if (!this.#savedBordersIndex.has(border.id)) {
      this.#unindexBorderByRow(border.row, border.id);

      return;
    }

    const rowBorders = this.#bordersByRow.get(border.row);

    if (!rowBorders) {
      this.#bordersByRow.set(border.row, [border]);

      return;
    }

    const at = rowBorders.findIndex(indexed => indexed.id === border.id);

    if (at === -1) {
      rowBorders.push(border);
    } else {
      rowBorders[at] = border;
    }
  }

  /**
   * Forgets the outgoing border of one cell, so a running progressive replace does not draw it again
   * after the cell was cleared on purpose (a removal, or a new configuration that hides every side).
   *
   * @param {number} row Visual row index the border sits on.
   * @param {string} borderId The id of the border to forget.
   */
  #dropOutgoingBorder(row: number, borderId: string) {
    const rowBorders = this.#outgoingBordersByRow?.get(row);

    if (!rowBorders) {
      return;
    }

    const at = rowBorders.findIndex(border => border.id === borderId);

    if (at > -1) {
      rowBorders.splice(at, 1);
    }
  }

  /**
   * Drops a single border from the visual-row index. Runs only when the index is current, for the
   * same reason as {@link #indexBorderByRow}.
   *
   * @param {number} row Visual row index the border sits on.
   * @param {string} borderId The id of the border to drop.
   */
  #unindexBorderByRow(row: number, borderId: string) {
    if (this.#bordersByRowDirty) {
      return;
    }

    const rowBorders = this.#bordersByRow.get(row);

    if (!rowBorders) {
      return;
    }

    const at = rowBorders.findIndex(indexed => indexed.id === borderId);

    if (at === -1) {
      return;
    }

    rowBorders.splice(at, 1);

    if (rowBorders.length === 0) {
      this.#bordersByRow.delete(row);
    }
  }

  /**
   * Synchronizes the rendered custom selections with the current viewport. Creates selections for
   * bordered cells that entered the rendered range and destroys those that left it, so the selection
   * manager only ever iterates and draws O(viewport) borders regardless of how many are configured.
   * Called on every view render (`beforeViewRender`), before the selection borders are drawn.
   */
  #syncViewportSelections() {
    this.#flushPendingModelRebuild();

    if (this.#bordersByRowDirty) {
      this.#rebuildBordersByRow();
    }

    const view = this.hot.view;
    const firstRow = view.getFirstRenderedVisibleRow();
    const lastRow = view.getLastRenderedVisibleRow();
    const firstColumn = view.getFirstRenderedVisibleColumn();
    const lastColumn = view.getLastRenderedVisibleColumn();

    // Nothing rendered (e.g. detached table or headers only) - drop the whole working set.
    if (firstRow === null || lastRow === null || firstColumn === null || lastColumn === null) {
      if (this.#customSelectionsCache.size > 0) {
        this.#destroyAllSelections();
      }

      return;
    }

    // Frozen rows/columns are rendered by the overlay clones even when the master rendered range
    // excludes them, so the working window is the union of the frozen areas and the master range.
    const fixedRowsTop = this.hot.view.countFixedRowsTop();
    const fixedRowsBottom = this.hot.view.countFixedRowsBottom();
    const fixedColumnsStart = this.hot.view.countFixedColumnsStart();
    const totalRows = this.hot.countRows();
    const totalColumns = this.hot.countCols();
    // The start columns have priority over the end ones when the two bands would overlap.
    const fixedColumnsEnd = this.hot.view.countFixedColumnsEnd();
    const rowRanges = getViewportUnionRanges(firstRow, lastRow, fixedRowsTop, fixedRowsBottom, totalRows);
    const shouldBeVisible = new Set<string>();
    const isColumnInWindow = (column: number) => isIndexInViewportUnion(
      column, firstColumn, lastColumn, fixedColumnsStart, fixedColumnsEnd, totalColumns
    );

    arrayEach(rowRanges, ([fromRow, toRow]) => {
      for (let row = fromRow; row <= toRow; row++) {
        this.#syncRowSelections(this.#bordersByRow.get(row), isColumnInWindow, shouldBeVisible);
        this.#syncOutgoingRowSelections(this.#outgoingBordersByRow?.get(row), isColumnInWindow, shouldBeVisible);
      }
    });

    // Remove selections that scrolled out of the rendered range.
    arrayEach(Array.from(this.#customSelectionsCache.keys()), (borderId) => {
      if (!shouldBeVisible.has(borderId)) {
        this.#destroyBorderSelection(borderId);
      }
    });
  }

  /**
   * Makes sure every model border of one row that lies in the working window has a rendered
   * selection, and records it as one that should stay visible.
   *
   * @param {object[]|undefined} rowBorders The model borders on the row.
   * @param {Function} isColumnInWindow Tells whether a visual column is in the working window.
   * @param {Set<string>} shouldBeVisible Collects the ids that should stay rendered.
   */
  #syncRowSelections(
    rowBorders: BorderObject[] | undefined,
    isColumnInWindow: (column: number) => boolean,
    shouldBeVisible: Set<string>
  ) {
    if (!rowBorders) {
      return;
    }

    arrayEach(rowBorders, (border) => {
      if (!isColumnInWindow(border.col)) {
        return;
      }

      shouldBeVisible.add(border.id);

      // The cell still shows the border of the previous configuration: replace it in this pass.
      if (this.#outgoingSelectionIds.has(border.id)) {
        this.#destroyBorderSelection(border.id);
      }

      if (!this.#customSelectionsCache.has(border.id)) {
        this.#addSelectionForBorder(border);
      }
    });
  }

  /**
   * Keeps drawing the borders of the previous configuration on one row, for the cells the model of
   * a running progressive replace has not reached yet.
   *
   * @param {object[]|undefined} rowBorders The outgoing borders on the row.
   * @param {Function} isColumnInWindow Tells whether a visual column is in the working window.
   * @param {Set<string>} shouldBeVisible Collects the ids that should stay rendered.
   */
  #syncOutgoingRowSelections(
    rowBorders: BorderObject[] | undefined,
    isColumnInWindow: (column: number) => boolean,
    shouldBeVisible: Set<string>
  ) {
    if (!rowBorders) {
      return;
    }

    arrayEach(rowBorders, (border) => {
      // A cell the model holds a border for is drawn from the model.
      if (this.#savedBordersIndex.has(border.id) || !isColumnInWindow(border.col)) {
        return;
      }

      shouldBeVisible.add(border.id);

      if (!this.#customSelectionsCache.has(border.id)) {
        this.#addSelectionForBorder(border);
        this.#outgoingSelectionIds.add(border.id);
      }
    });
  }

  /**
   * Creates and registers a rendered custom selection for a single border, keyed by its id in the
   * working-set cache. The `Border` DOM itself is created lazily by the selection manager when the
   * cell is inside the overlay's rendered range.
   *
   * @param {object} border The border model to render.
   */
  #addSelectionForBorder(border: BorderObject) {
    const borderCoords = this.hot._createCellCoords(border.row, border.col);
    const visualCellRange = this.hot._createCellRange(borderCoords, borderCoords, borderCoords);
    const { customSelections } = this.hot.selection.highlight;

    this.hot.selection.highlight.addCustomSelection({ border, visualCellRange });
    this.#customSelectionsCache.set(border.id, customSelections[customSelections.length - 1]);
  }

  /**
   * Splice border from savedBorders.
   *
   * @private
   * @param {string} borderId Border id name as string.
   */
  spliceBorder(borderId: string) {
    this.#flushPendingModelRebuild();

    const index = this.#savedBordersIndex.get(borderId) ?? -1;

    if (index > -1) {
      this.savedBorders.splice(index, 1);
      this.#rebuildSavedBordersIndex();
    }
  }

  /**
   * Rebuilds the id-to-position index of the saved borders after positions have shifted.
   */
  #rebuildSavedBordersIndex() {
    this.#modelVersion += 1;
    this.#savedBordersIndex.clear();

    arrayEach(this.savedBorders, (border, index) => {
      this.#savedBordersIndex.set(border.id, index);
    });
  }

  /**
   * Check if an border already exists in the savedBorders array, and if true update border in savedBorders.
   *
   * @private
   * @param {object} border Object with `row` and `col`, `start`, `end`, `top` and `bottom`, `id` and
   *                        `border` ({Object} with `color`, `width` and `cornerVisible` property) properties.
   *
   * @returns {boolean}
   */
  checkSavedBorders(border: BorderObject) {
    this.#flushPendingModelRebuild();

    let check = false;

    const hideCount = this.countHide(border);

    if (hideCount === 4) {
      this.spliceBorder(border.id);
      this.#dropOutgoingBorder(border.row, border.id);
      check = true;

    } else {
      const index = this.#savedBordersIndex.get(border.id);

      if (index !== undefined) {
        this.savedBorders[index] = border;
        check = true;
      }
    }

    return check;
  }

  /**
   * Change borders from settings.
   *
   * @private
   * @param {boolean} [render=true] If `true`, a render is forced after the border model is rebuilt
   * so `#syncViewportSelections` materializes the visible selections. Pass `false` from the ready step
   * at init: the core's first render follows and performs the sync, and rendering here would paint the
   * grid before later-priority plugins (e.g. NestedHeaders) build their state, leaving corrupted header
   * DOM behind (#11031).
   */
  changeBorderSettings(render = true) {
    const customBorders = this.hot.getSettings()[PLUGIN_KEY];

    if (Array.isArray(customBorders)) {
      const bordersClone = deepClone(customBorders.filter(isRecord));

      this.checkSettingsCohesion(bordersClone);

      // A fresh array config replaces the previous borders (this is also the `updateSettings` path).
      // Reset the model and clear the previous cells' meta first so `prepareBorderFromCustomAdded`
      // starts from a clean slate instead of merging the new config onto stale meta.
      this.#resetBorderModel(this.#carriedBorders !== null);

      const progressive = this.#resolveProgressiveSetting();

      if (progressive.enabled && bordersClone.length > 0) {
        // Apply borders in background batches: render the grid now so it is interactive immediately;
        // batches fill in and `afterCustomBordersUpdate` fires on drain. The borders of a replaced
        // configuration stay drawn until the batches reach their cells.
        this.#startProgressiveApply(bordersClone, progressive.chunkSize);

        if (this.#carriedBorders) {
          this.#adoptOutgoingBorders(this.#carriedBorders);
        }

        if (render) {
          this.hot.render();
        }

        return;
      }

      this.createCustomBorders(bordersClone);

    } else if (customBorders !== undefined) {
      this.createCustomBorders(this.savedBorders);
    }

    if (render) {
      this.hot.render();
    }

    this.hot.runHooks('afterCustomBordersUpdate');
  }

  /**
   * Returns the borders on screen when the update that `updatePlugin()` handles replaces them
   * progressively, or `null` when it does not. Takes the borders of a running replace too, so a
   * second `updateSettings()` call keeps drawing what the first one has not replaced yet.
   *
   * @returns {object[]|null}
   */
  #collectBordersForProgressiveReplace(): BorderObject[] | null {
    const customBorders = this.hot.getSettings()[PLUGIN_KEY];

    if (!this.enabled
        || !Array.isArray(customBorders)
        || !customBorders.some(isRecord)
        || !this.#resolveProgressiveSetting().enabled) {
      return null;
    }

    const carried: BorderObject[] = [];

    this.#outgoingBordersByRow?.forEach((rowBorders) => {
      arrayEach(rowBorders, (border) => {
        carried.push(border);
      });
    });
    arrayEach(this.savedBorders, (border) => {
      carried.push(border);
    });

    return carried;
  }

  /**
   * Indexes the carried borders by visual row, the last one winning for an id, and marks every
   * selection that is rendered right now as one that draws an outgoing border.
   *
   * @param {object[]} borders The borders the progressive replace takes over from.
   */
  #adoptOutgoingBorders(borders: BorderObject[]) {
    const byId = new Map<string, BorderObject>();

    arrayEach(borders, (border) => {
      byId.set(border.id, border);
    });

    const byRow = new Map<number, BorderObject[]>();

    byId.forEach((border) => {
      const rowBorders = byRow.get(border.row);

      if (rowBorders) {
        rowBorders.push(border);
      } else {
        byRow.set(border.row, [border]);
      }
    });

    this.#outgoingBordersByRow = byRow;
    this.#outgoingSelectionIds = new Set(this.#customSelectionsCache.keys());
  }

  /**
   * Reads and normalizes the `customBordersProgressive` setting.
   *
   * @returns {{ enabled: boolean, chunkSize: number }}
   */
  #resolveProgressiveSetting(): { enabled: boolean, chunkSize: number } {
    const setting = this.hot.getSettings().customBordersProgressive;

    if (setting === true) {
      return { enabled: true, chunkSize: DEFAULT_PROGRESSIVE_CHUNK_SIZE };
    }

    if (isRecord(setting)) {
      const size = typeof setting.chunkSize === 'number' && setting.chunkSize > 0
        ? Math.floor(setting.chunkSize)
        : DEFAULT_PROGRESSIVE_CHUNK_SIZE;

      return { enabled: true, chunkSize: size };
    }

    return { enabled: false, chunkSize: DEFAULT_PROGRESSIVE_CHUNK_SIZE };
  }

  /**
   * Starts a progressive (background-batched) application of a border configuration. The first batch
   * is scheduled asynchronously so the initial grid render is not blocked.
   *
   * @param {Array} borders The border configuration entries to apply.
   * @param {number} chunkSize The number of entries to apply per batch.
   */
  #startProgressiveApply(borders: CustomBorderConfig[], chunkSize: number) {
    this.#progressiveToken += 1;
    this.#progressiveQueue = borders;
    this.#progressiveIndex = 0;
    this.#progressiveChunkSize = chunkSize;
    // One first-touch tracking Set shared across every batch (overlap-merge correctness).
    this.#configPassTouched = new Set();

    this.#scheduleProgressiveChunk(this.#progressiveToken);
  }

  /**
   * Schedules the next progressive batch on a timeout so the browser can paint between batches.
   * `_registerTimeout` auto-clears on `destroy`; the generation token guards against stale runs.
   *
   * @param {number} token The generation token captured when the load started.
   */
  #scheduleProgressiveChunk(token: number) {
    this.hot._registerTimeout(() => this.#processProgressiveChunk(token), 0);
  }

  /**
   * Applies one progressive batch, renders so the newly in-viewport borders appear, then schedules
   * the next batch or finishes. Aborts if the load was canceled/superseded (token mismatch).
   *
   * @param {number} token The generation token captured when the load started.
   */
  #processProgressiveChunk(token: number) {
    if (token !== this.#progressiveToken || this.#progressiveQueue === null) {
      return;
    }

    const queue = this.#progressiveQueue;
    const end = Math.min(this.#progressiveIndex + this.#progressiveChunkSize, queue.length);

    // Loading the configured borders is not a user action, so it is never an undo step.
    this.hot._getOperationScope().suppress(() => {
      this.createCustomBorders(queue.slice(this.#progressiveIndex, end));
    });
    this.#progressiveIndex = end;

    // The last batch ends the replace: the render below drops what the old configuration left behind.
    if (end >= queue.length) {
      this.#outgoingBordersByRow = null;
    }

    this.hot.render();

    if (this.#progressiveIndex >= queue.length) {
      this.#finishProgressiveApply();
    } else {
      this.#scheduleProgressiveChunk(token);
    }
  }

  /**
   * Applies all remaining progressive batches synchronously and finishes. Used when the border model
   * must be complete immediately - e.g. before a structural change remaps coordinates.
   */
  #flushProgressiveApply() {
    if (this.#progressiveQueue === null) {
      return;
    }

    const queue = this.#progressiveQueue;

    // The flush runs from the hooks of a user action. The borders it writes are the rest of the
    // configured load, so they must not join that action's undo step.
    this.hot._getOperationScope().suppress(() => {
      while (this.#progressiveIndex < queue.length) {
        const end = Math.min(this.#progressiveIndex + this.#progressiveChunkSize, queue.length);

        this.createCustomBorders(queue.slice(this.#progressiveIndex, end));
        this.#progressiveIndex = end;
      }
    });

    this.#finishProgressiveApply();
  }

  /**
   * Finalizes a progressive load: clears the queue and pass state, invalidates any pending batch
   * (token bump), and fires `afterCustomBordersUpdate` to signal the borders are complete.
   */
  #finishProgressiveApply() {
    this.#progressiveToken += 1;
    this.#progressiveQueue = null;
    this.#progressiveIndex = 0;
    this.#configPassTouched = null;
    this.#outgoingBordersByRow = null;
    this.hot.runHooks('afterCustomBordersUpdate');
  }

  /**
   * Cancels an in-flight progressive load without firing the completion hook (the borders are being
   * discarded/replaced). Invalidates pending batches via the token bump.
   */
  #cancelProgressiveApply() {
    if (this.#progressiveQueue === null) {
      return;
    }

    this.#progressiveToken += 1;
    this.#progressiveQueue = null;
    this.#progressiveIndex = 0;
    this.#configPassTouched = null;
    this.#outgoingBordersByRow = null;
  }

  /**
   * Checks the settings cohesion. The properties such like "left"/"right" are supported only
   * in the LTR mode and the "left"/"right" options can not be used together with "start"/"end" properties.
   *
   * @private
   * @param {object[]} customBorders The user defined custom border objects array.
   */
  checkSettingsCohesion(customBorders: CustomBorderConfig[]) {
    const hasLeftOrRight = hasLeftRightTypeOptions(customBorders);
    const hasStartOrEnd = hasStartEndTypeOptions(customBorders);

    if (hasLeftOrRight && hasStartOrEnd) {
      throwWithCause('The "left"/"right" and "start"/"end" options should not be used together. ' +
                      'Please use only the option "start"/"end".');
    }

    if (this.hot.isRtl() && hasLeftOrRight) {
      throwWithCause('The "left"/"right" properties are not supported for RTL. Please use option "start"/"end".');
    }

    this.#validateStyleSettings(customBorders);
  }

  /**
   * Validate the style settings. If the style value is not supported, the property is removed from the configuration.
   *
   * @private
   * @param {object[]} customBorders The user defined custom border objects array.
   */
  #validateStyleSettings(customBorders: CustomBorderConfig[]) {
    customBorders.forEach((customBorder) => {
      Object.keys(customBorder).forEach((key) => {
        const side = customBorder[key];

        if (!isRecord(side)) {
          return;
        }

        const { style } = side;

        if (isDefined(style) && typeof style === 'string' && !SUPPORTED_STYLES.includes(style)) {
          // eslint-disable-next-line max-len
          warn(`The "${style}" border style is not supported. Please use one of the following styles: ${SUPPORTED_STYLES.join(', ')}.
The border style will be ignored.`);

          delete side.style;

        } else if (isDefined(style) && style === 'solid') {
          // 'solid' is the default style
          delete side.style;
        }
      });
    });
  }
  /**
   * Re-synchronizes the saved borders and their rendered custom selections after rows or columns
   * are inserted or removed. Each saved border's coordinate on the given axis is passed through
   * `mapIndex`; a result of `-1` means the border's cell no longer exists and the border is dropped,
   * otherwise the border moves to the new coordinate. The cell meta is left untouched - Handsontable
   * already shifts it, and this method only realigns the plugin's own bookkeeping to that meta.
   *
   * @param {string} axis The coordinate axis to shift - `'row'` or `'col'`.
   * @param {Function} mapIndex Maps an old visual index to its new index, or `-1` when removed.
   */
  #shiftBorders(axis: 'row' | 'col', mapIndex: (index: number) => number) {
    // The in-flight progressive load was already flushed from the matching `before*` hook, while the
    // queue's coordinates still matched the grid. Flushing here instead would be too late: the core
    // shifts the cell meta before it fires the `after*` hooks, so the flushed entries would write
    // their `borders` meta onto post-shift cells the configuration never targeted.
    const survivors: BorderObject[] = [];

    arrayEach(this.savedBorders, (border) => {
      const nextIndex = mapIndex(border[axis]);

      if (nextIndex === -1) {
        return;
      }

      border[axis] = nextIndex;
      border.id = createId(border.row, border.col);
      survivors.push(border);
    });

    this.savedBorders.length = 0;
    arrayEach(survivors, border => this.savedBorders.push(border));

    // No render here: the `afterCreate*`/`afterRemove*` hooks fire from inside `alter()`, before it
    // finishes rewriting the column/row headers, and `alter()` renders once it is done. Forcing a
    // render mid-`alter()` paints a header row the closing render then treats as up to date, so the
    // labels stay bound to their pre-insert columns while the new column is appended at the end -
    // clicking a header then selects a different column than the one the label sits on (#11031).
    this.#rebuildWorkingSetFromModel(false);
  }

  /**
   * Re-synchronizes the saved borders and their rendered custom selections after a row or column
   * move. Each border's new visual index on the given axis is derived from the physical index
   * captured before the move, so the border follows the cell it was applied to.
   *
   * @param {string} axis The coordinate axis to remap - `'row'` or `'col'`.
   * @param {Array} snapshot Physical indexes captured before the move, parallel to `savedBorders`.
   * @param {Function} toVisualIndex Translates a physical index to its current visual index.
   */
  #applyMoveSnapshot(
    axis: 'row' | 'col',
    snapshot: (number | null)[],
    toVisualIndex: (physicalIndex: number) => number | null
  ) {
    arrayEach(this.savedBorders, (border, index) => {
      const physicalIndex = snapshot[index];

      if (typeof physicalIndex !== 'number') {
        return;
      }

      const visualIndex = toVisualIndex(physicalIndex);

      if (typeof visualIndex !== 'number') {
        return;
      }

      border[axis] = visualIndex;
      border.id = createId(border.row, border.col);
    });

    this.#rebuildWorkingSetFromModel();
  }

  /**
   * Reindexes the model after a structural change has rewritten border coordinates and ids, then
   * drops and re-renders the working set so the viewport sync rebuilds it from the updated model.
   * Tearing the selections down first also avoids transient id collisions (a shifted border's new id
   * can equal another border's not-yet-shifted old id). Shared by `#shiftBorders` and
   * `#applyMoveSnapshot`.
   *
   * @param {boolean} [render=true] If `true`, a render is forced so `#syncViewportSelections`
   * rebuilds the working set. Pass `false` when the caller runs inside an operation that renders on
   * its own afterwards - rendering from within such an operation paints a half-updated grid.
   */
  #rebuildWorkingSetFromModel(render = true) {
    this.#rebuildSavedBordersIndex();
    this.#bordersByRowDirty = true;
    this.#destroyAllSelections();

    if (render) {
      this.hot.render();
    }
  }

  /**
   * Destroys the custom selection for the given border id and removes it from the highlight
   * collection and the id cache. Used when a border's cell is removed from the table.
   *
   * @param {string} borderId The id of the border whose selection should be destroyed.
   */
  #destroyBorderSelection(borderId: string) {
    this.#outgoingSelectionIds.delete(borderId);

    const customSelection = this.#customSelectionsCache.get(borderId);

    if (!customSelection) {
      return;
    }

    const { customSelections } = this.hot.selection.highlight;
    const index = customSelections.indexOf(customSelection);

    if (index > -1) {
      customSelections.splice(index, 1);
    }

    customSelection.destroy();
    this.#customSelectionsCache.delete(borderId);
  }

  /**
   * Creates the border entries of the context menu. None while the `customBorders` setting is off.
   *
   * @returns {object[]}
   */
  #createMenuEntries() {
    if (!this.hot.getSettings()[PLUGIN_KEY]) {
      return [];
    }

    return [{
      key: 'borders',
      name(this: HotInstance): string {
        return this.getTranslatedPhrase(C.CONTEXTMENU_ITEMS_BORDERS);
      },
      disabled(this: HotInstance): boolean {
        const range = this.getSelectedRangeActive();

        if (!range) {
          return true;
        }

        if (range.isSingleHeader()) {
          return true;
        }

        return this.selection.isSelectedByCorner();
      },
      submenu: {
        items: [
          menuItemTop(this),
          menuItemRight(this),
          menuItemBottom(this),
          menuItemLeft(this),
          menuItemNoBorders(this)
        ]
      }
    }];
  }

  /**
   * `beforeViewRender` hook callback. Synchronizes the rendered custom-border selections with the
   * current viewport so only visible borders are materialized and drawn.
   *
   * The sync runs *before* the draw, not after it. The draw resolves the new rendered range
   * (`createCalculators`) before firing `beforeViewRender`, so the range this reads is already the
   * one about to be painted; the overlay clones then draw their selections, and the master draws
   * its own at the end of the same cycle. Syncing from `afterViewRender` instead would land between
   * those two, so a selection created there reached the master but missed the clones - a border
   * scrolled back into a frozen row or column stayed invisible until an unrelated render.
   */
  #onBeforeViewRender = () => {
    this.#syncViewportSelections();
  };

  /**
   * `beforeFilter`, `beforeTrimRow` and `beforeUntrimRow` hook callback. A progressive load still in
   * flight is completed here, while its visual coordinates still name the rows it was configured
   * for: completed from the `after*` hooks, its pending batches landed on the rows the trim had
   * shifted into those positions (review round 12).
   */
  #onBeforeTrimmingChange = () => {
    this.#flushProgressiveApply();
  };

  /**
   * `afterUpdateSettings` hook callback, registered ahead of every plugin's own update. It stands in
   * for a `beforeUpdateSettings` hook, which the core does not have, and records the visible rows
   * before `TrimRows#updatePlugin()` writes the trimming map.
   */
  #onUpdateSettingsStart = () => {
    this.#visibleRowsBeforeUpdate = this.hot.rowIndexMapper.getNotTrimmedIndexes();
  };

  /**
   * `afterUpdateSettings` hook callback. `updateSettings({ trimRows })` writes the trimming map in
   * `TrimRows#updatePlugin` without firing `afterTrimRow`, so the model kept the visual rows the
   * borders were drawn at while their records moved (review round 12). The rebuild is skipped when
   * the visible rows did not change: the React and Angular wrappers re-send `trimRows` on every
   * render or settings change (the Vue wrapper drops an unchanged value), and the rebuild walks every
   * bordered cell (DEV-3553). A progressive load still in flight completes
   * after the map changed on this path only.
   *
   * @param {object} settings The settings passed to `updateSettings()`.
   */
  #onAfterUpdateSettings = (settings: Record<string, unknown>) => {
    const visibleRowsBefore = this.#visibleRowsBeforeUpdate;

    this.#visibleRowsBeforeUpdate = null;

    if (!settings || !hasOwnProperty(settings, 'trimRows')) {
      return;
    }

    const visibleRows = this.hot.rowIndexMapper.getNotTrimmedIndexes();

    // While the mapper batches operations (`hot.batch()`, or a bare `suspendOperations()`) it does not
    // rebuild its cache, so `trimRows: false` (which only unregisters the map) leaves the very same
    // array behind and the comparison would pass.
    if (
      !this.hot.rowIndexMapper.isBatched &&
      (
        visibleRowsBefore === visibleRows ||
        (
          visibleRowsBefore !== null &&
          visibleRowsBefore.length === visibleRows.length &&
          visibleRowsBefore.every((physicalRow, visualRow) => physicalRow === visibleRows[visualRow])
        )
      )
    ) {
      return;
    }

    this.#deferRebuildAfterIndexChange();
    this.#scheduleMetaSyncRender();
  };

  /**
   * `beforeLoadData` and `beforeUpdateData` hook callback. Runs a rebuild a trim or a filter deferred
   * while the `borders` meta is still there: `loadData` drops the cell meta and keeps the model, so a
   * rebuild left for later read no meta and emptied the model, and `trimRow(0); loadData(same)` lost
   * a border that `loadData(same)` alone keeps (review round 12).
   */
  #onBeforeDataReplacement = () => {
    this.#flushPendingModelRebuild();
  };

  /**
   * `afterLoadData` hook callback. `loadData` drops the cell meta and keeps the model, so the border
   * stays drawn while its `borders` meta is gone, and the next rebuild from the meta (a trim, an
   * untrim, a filter) found nothing and emptied the model. Writing the model back into the meta
   * makes the two agree again, so the border survives what it survived before the rebuild existed.
   *
   * This is a restore, not an edit, so it writes through `_setCellMetaByPhysicalIndex`: no
   * `beforeSetCellMeta`/`afterSetCellMeta` hook fires (an application that blocks `borders` edits on locked
   * cells, or marks a document dirty on a meta write, sees nothing), nothing can be vetoed, and the model
   * is never changed here. An entry past the loaded data gets its meta too, at the raw index `setCellMeta`
   * would use, so a later `updateData()` that regrows the grid finds model and meta in agreement.
   *
   * The model is read without flushing a pending rebuild: one made after `#onBeforeDataReplacement`
   * would read the meta `loadData` just dropped, and this hook runs ahead of the listeners that can
   * make one. A `_applySettingsAndData()` call that declares `customBorders` replaces the model in its own
   * `onDataReady()`, so there is nothing to restore.
   */
  #onAfterLoadData = () => {
    if (this.hasDeferredDataWork()) {
      return;
    }

    const rowCount = this.hot.countRows();
    const columnCount = this.hot.countCols();
    const hot = this.hot as HotInstanceInternal;

    arrayEach(this.#savedBorders, (border) => {
      const physicalRow = border.row < rowCount ? hot.toPhysicalRow(border.row) : border.row;
      const physicalColumn = border.col < columnCount ? hot.toPhysicalColumn(border.col) : border.col;

      hot._setCellMetaByPhysicalIndex(physicalRow, physicalColumn, 'borders', denormalizeBorder(border));
    });
  };

  /**
   * `afterFilter` hook callback. A filter changes which record sits at each visual row, while the
   * model keeps the visual coordinates a border was set at. Rebuilding from the `borders` meta
   * (stored by physical coordinates) moves every border back onto its record, and gives a border
   * that an undo restored onto a filtered-out record its model entry once the record is visible. The
   * filter renders right after this hook, and the render's viewport sync runs the rebuild.
   */
  #onAfterFilter = () => {
    this.#deferRebuildAfterIndexChange();
  };

  /**
   * `afterTrimRow` and `afterUntrimRow` hook callback. Same reason as {@link CustomBorders#onAfterFilter}:
   * a trim changes the visual index of every record below it, and an untrim brings back a record
   * whose border an undo restored while it was trimmed. The trim does not render, so a render is
   * scheduled; its viewport sync runs the rebuild once for the whole burst of trim calls.
   *
   * @param {number[]} currentTrimConfig The physical rows trimmed before the change.
   * @param {number[]} destinationTrimConfig The physical rows trimmed after the change.
   * @param {boolean} actionPossible `true` when the configuration was valid.
   * @param {boolean} stateChanged `true` when the set of trimmed rows changed.
   */
  #onAfterTrimmingChange = (
    currentTrimConfig: number[],
    destinationTrimConfig: number[],
    actionPossible: boolean,
    stateChanged: boolean,
  ) => {
    if (!stateChanged) {
      return;
    }

    this.#deferRebuildAfterIndexChange();
    this.#scheduleMetaSyncRender();
  };

  /**
   * Marks the border model for a rebuild from the meta after the visible rows changed. A
   * progressive load still in flight is completed first, while its coordinates still describe the
   * rows it was configured for, so the rebuild (which cancels the load) cannot drop its pending
   * batches.
   *
   * The rebuild itself is deferred: it walks every user-defined meta key, and a loop of `trimRow()`
   * calls rebuilt the whole model once per call (6.3 s for 100 calls at 50,000 border entries). It
   * runs once, from `#flushPendingModelRebuild()`, the next time the model is read or
   * written.
   */
  #deferRebuildAfterIndexChange() {
    this.#flushProgressiveApply();
    this.#isModelRebuildPending = true;
    // The model changes now, as far as UndoRedo is concerned; the deferred rebuild keeps this
    // version, so a later step does not record the change again.
    this.#modelVersion += 1;
  }

  /**
   * Runs the model rebuild a trim or a filter deferred, if one is pending. Every reader and writer of
   * the model calls it first: the `savedBorders` getter, the id-index helpers, the render's viewport
   * sync, the external meta listeners and the `before*` structural hooks. `captureState()` does not:
   * the deferral already advanced the model version, and the rebuild keeps it. The last
   * one matters: the core shifts the meta before the `after*` hooks, so a rebuild from there would
   * read the shifted meta and the shift would then move the borders a second time.
   */
  #flushPendingModelRebuild() {
    if (!this.#isModelRebuildPending) {
      return;
    }

    const version = this.#modelVersion;

    this.#rebuildModelFromMeta();
    this.#modelVersion = version;
  }

  /**
   * `afterSetCellMeta` hook callback. Follows an external write of the `borders` cell meta (e.g.
   * UndoRedo restoring the meta of an undone row/column removal, or user code calling
   * `setCellMeta` directly) by upserting the matching entry in the border model, so the model and
   * the meta cannot diverge. The plugin's own writes are excluded by the re-entrancy guard.
   *
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @param {string} key The meta key that was written.
   * @param {*} value The written value.
   */
  #onAfterSetCellMeta = (row: number, column: number, key: string, value: unknown) => {
    if (this.#isInternalMetaWrite || key !== 'borders' || !isRecord(value)) {
      return;
    }

    this.#flushPendingModelRebuild();

    // The written value may be a complete plugin-shaped border object (UndoRedo restoring the meta
    // of an undone removal) or a partial user-authored one (e.g. `{ top: { width: 2 } }` passed to
    // `setCellMeta` directly), so it must not be required to carry the internal `id`/`row`/`col`
    // bookkeeping fields. Routing it through `prepareBorderFromCustomAdded` treats it as a border
    // descriptor for the write's coordinates. The meta key was already replaced by this write (the
    // previous sides are gone), so the descriptor defines the cell's borders: the canonical
    // (complete, denormalized) object is written back to the meta, an all-hidden result clears the
    // cell, and the model entry is upserted - so meta and model cannot diverge.
    this.prepareBorderFromCustomAdded(
      row, column, normalizeBorder(deepClone(value) as CustomBorderConfig), undefined,
    );

    // `setCellMeta` does not render, and the model update above dropped the cell's previous rendered
    // selection so the viewport sync can rebuild it. Without a render the old border DOM is gone
    // and the new one waits for some unrelated render - the cell would appear to lose its border.
    this.#scheduleMetaSyncRender();
  };

  /**
   * Schedules a single render for a batch of external `borders` cell-meta writes.
   *
   * The writes arrive per cell (`setCellMetaObject` fans a restored meta object out into one
   * `setCellMeta` call per key, and UndoRedo replays one entry per removed cell), so rendering
   * from the listener itself would run a full render for every bordered cell of the restored
   * range. The microtask runs after the synchronous write batch but before the browser can paint,
   * so the borders are still rebuilt within the same frame - no intermediate blank state. The
   * microtask is registered through the core, which cancels pending ones on `destroy`.
   */
  #scheduleMetaSyncRender() {
    if (this.#isMetaSyncRenderScheduled) {
      return;
    }

    this.#isMetaSyncRenderScheduled = true;

    this.hot._registerMicrotask(() => {
      this.#isMetaSyncRenderScheduled = false;

      this.hot.render();
    });
  }

  /**
   * `afterRemoveCellMeta` hook callback. Follows an external removal of the `borders` cell meta by
   * dropping the matching entry from the border model and its rendered selection.
   *
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @param {string} key The removed meta key.
   */
  #onAfterRemoveCellMeta = (row: number, column: number, key: string) => {
    if (this.#isInternalMetaWrite || key !== 'borders') {
      return;
    }

    this.#flushPendingModelRebuild();
    this.#dropBorderFromModel(row, column);
  };

  /**
   * Applies any in-flight progressive load synchronously, so the border model is complete and its
   * coordinates still describe the grid as the configuration meant them. Every structural change
   * runs this from its `before*` hook: the core shifts the cell meta before firing the matching
   * `after*` hook, so a queue drained from there would write its `borders` meta onto cells the
   * configuration never targeted, leaving the meta and the model permanently out of step. The
   * row/column move handlers flush from their `before*` hooks for the same reason.
   *
   * Auto-inserted rows and columns (`minSpareRows` / `minSpareCols`) append at the end and shift
   * nothing, so they keep the load progressive instead of forcing it to complete.
   *
   * The `before*` hooks are vetoable, and the flush runs before the veto outcome is known - a
   * later listener may still cancel the operation. A vetoed attempt therefore completes the load:
   * nothing shifts, so the flushed model stays correct, but the remaining configuration is applied
   * synchronously in that call. This is a deliberate trade-off - draining from the `after*` side
   * corrupts the meta coordinates (the reason the flush lives here), and an already-applied queue
   * cannot be re-armed.
   *
   * @param {string} [source] Source that triggered the structural change.
   */
  #flushBeforeStructuralChange(source?: string) {
    this.#flushPendingModelRebuild();

    if (source === 'auto') {
      return;
    }

    this.#flushProgressiveApply();
  }

  /**
   * `beforeCreateRow` hook callback.
   *
   * @param {number} index Visual index of the first row about to be created.
   * @param {number} amount Number of rows about to be created.
   * @param {string} [source] Source that triggered the row creation.
   */
  #onBeforeCreateRow = (index: number, amount: number, source?: string) => {
    this.#flushBeforeStructuralChange(source);
  };

  /**
   * `beforeRemoveRow` hook callback.
   *
   * @param {number} index Visual index of the first row about to be removed.
   * @param {number} amount Number of rows about to be removed.
   * @param {Array} physicalRows Physical indexes of the rows about to be removed.
   * @param {string} [source] Source that triggered the row removal.
   */
  #onBeforeRemoveRow = (index: number, amount: number, physicalRows: number[], source?: string) => {
    this.#flushBeforeStructuralChange(source);
  };

  /**
   * `beforeCreateCol` hook callback.
   *
   * @param {number} index Visual index of the first column about to be created.
   * @param {number} amount Number of columns about to be created.
   * @param {string} [source] Source that triggered the column creation.
   */
  #onBeforeCreateCol = (index: number, amount: number, source?: string) => {
    this.#flushBeforeStructuralChange(source);
  };

  /**
   * `beforeRemoveCol` hook callback.
   *
   * @param {number} index Visual index of the first column about to be removed.
   * @param {number} amount Number of columns about to be removed.
   * @param {Array} physicalColumns Physical indexes of the columns about to be removed.
   * @param {string} [source] Source that triggered the column removal.
   */
  #onBeforeRemoveCol = (index: number, amount: number, physicalColumns: number[], source?: string) => {
    this.#flushBeforeStructuralChange(source);
  };

  /**
   * `afterCreateRow` hook callback. Shifts every border at or below the insertion point down.
   *
   * @param {number} index Visual index of the first newly created row.
   * @param {number} amount Number of created rows.
   * @param {string} [source] Source that triggered the row creation.
   */
  #onAfterCreateRow = (index: number, amount: number, source?: string) => {
    if (source === 'auto') {
      return;
    }

    this.#shiftBorders('row', currentIndex => getShiftedIndexAfterInsert(currentIndex, index, amount));
  };

  /**
   * `afterRemoveRow` hook callback. Drops borders on removed rows and shifts the rest up.
   *
   * @param {number} index Visual index of the first removed row.
   * @param {number} amount Number of removed rows.
   */
  #onAfterRemoveRow = (index: number, amount: number) => {
    this.#shiftBorders('row', currentIndex => getShiftedIndexAfterRemove(currentIndex, index, amount));
  };

  /**
   * `afterCreateCol` hook callback. Shifts every border at or after the insertion point right.
   *
   * @param {number} index Visual index of the first newly created column.
   * @param {number} amount Number of created columns.
   * @param {string} [source] Source that triggered the column creation.
   */
  #onAfterCreateCol = (index: number, amount: number, source?: string) => {
    // Auto-inserted columns (e.g. `minSpareCols`) append at the end and, like auto rows, do NOT
    // shift cell meta in the core (`DataMap#createCol` skips `metaManager.createColumn` for
    // `source === 'auto'`). Shifting the border model here would then diverge from the meta, so skip
    // it - mirrors `#onAfterCreateRow`.
    if (source === 'auto') {
      return;
    }

    this.#shiftBorders('col', currentIndex => getShiftedIndexAfterInsert(currentIndex, index, amount));
  };

  /**
   * `afterRemoveCol` hook callback. Drops borders on removed columns and shifts the rest left.
   *
   * @param {number} index Visual index of the first removed column.
   * @param {number} amount Number of removed columns.
   */
  #onAfterRemoveCol = (index: number, amount: number) => {
    this.#shiftBorders('col', currentIndex => getShiftedIndexAfterRemove(currentIndex, index, amount));
  };

  /**
   * `beforeRowMove` hook callback. Snapshots each saved border's physical row so it can be
   * re-derived after the move reorders the visual index mapping.
   *
   * @param {Array} movedRows Visual row indexes being moved.
   * @param {number} finalIndex Target start index for the moved rows.
   * @param {number|undefined} dropIndex Drop index of the move.
   * @param {boolean} movePossible Whether the move is possible.
   */
  #onBeforeRowMove = (
    movedRows: number[], finalIndex: number, dropIndex: number | undefined, movePossible: boolean
  ) => {
    // Snapshot needs the complete model; finish any in-flight progressive load first.
    this.#flushProgressiveApply();
    this.#rowMoveSnapshot = movePossible
      ? this.savedBorders.map(border => this.hot.toPhysicalRow(border.row))
      : null;
  };

  /**
   * `afterRowMove` hook callback. Re-derives each border's visual row from the pre-move snapshot.
   *
   * @param {Array} movedRows Visual row indexes that were moved.
   * @param {number} finalIndex Target start index for the moved rows.
   * @param {number|undefined} dropIndex Drop index of the move.
   * @param {boolean} movePossible Whether the move was possible.
   * @param {boolean} orderChanged Whether the move changed the row order.
   */
  #onAfterRowMove = (
    movedRows: number[], finalIndex: number, dropIndex: number | undefined,
    movePossible: boolean, orderChanged: boolean
  ) => {
    const snapshot = this.#rowMoveSnapshot;

    this.#rowMoveSnapshot = null;

    // NestedRows moves the rows under fixed physical indexes, so the snapshot names the old places. The cell meta has
    // moved with the rows.
    if (this.hot.getPlugin('nestedRows')?.getTreeMoves()?.getReportedMoves()) {
      this.#deferRebuildAfterIndexChange();
      this.#scheduleMetaSyncRender();

      return;
    }

    if (!snapshot || !orderChanged) {
      return;
    }

    this.#applyMoveSnapshot('row', snapshot, physicalIndex => this.hot.toVisualRow(physicalIndex));
  };

  /**
   * `afterDetachChild` hook callback. The row hooks of a detach report other indexes than the rows take, so the borders
   * are read from the cell meta, which has moved with the rows.
   */
  #onAfterDetachChild = () => {
    this.#deferRebuildAfterIndexChange();
    this.#scheduleMetaSyncRender();
  };

  /**
   * `beforeColumnMove` hook callback. Snapshots each saved border's physical column so it can be
   * re-derived after the move reorders the visual index mapping.
   *
   * @param {Array} movedColumns Visual column indexes being moved.
   * @param {number} finalIndex Target start index for the moved columns.
   * @param {number|undefined} dropIndex Drop index of the move.
   * @param {boolean} movePossible Whether the move is possible.
   */
  #onBeforeColumnMove = (
    movedColumns: number[], finalIndex: number, dropIndex: number | undefined, movePossible: boolean
  ) => {
    // Snapshot needs the complete model; finish any in-flight progressive load first.
    this.#flushProgressiveApply();
    this.#columnMoveSnapshot = movePossible
      ? this.savedBorders.map(border => this.hot.toPhysicalColumn(border.col))
      : null;
  };

  /**
   * `afterColumnMove` hook callback. Re-derives each border's visual column from the pre-move
   * snapshot.
   *
   * @param {Array} movedColumns Visual column indexes that were moved.
   * @param {number} finalIndex Target start index for the moved columns.
   * @param {number|undefined} dropIndex Drop index of the move.
   * @param {boolean} movePossible Whether the move was possible.
   * @param {boolean} orderChanged Whether the move changed the column order.
   */
  #onAfterColumnMove = (
    movedColumns: number[], finalIndex: number, dropIndex: number | undefined,
    movePossible: boolean, orderChanged: boolean
  ) => {
    const snapshot = this.#columnMoveSnapshot;

    this.#columnMoveSnapshot = null;

    if (!snapshot || !orderChanged) {
      return;
    }

    this.#applyMoveSnapshot('col', snapshot, physicalIndex => this.hot.toVisualColumn(physicalIndex));
  };

  /**
   * Destroys the plugin instance.
   */
  destroy() {
    // Cancel any in-flight progressive load and release the border model / working-set graphs so a
    // destroyed instance does not retain them for the page lifetime.
    this.#cancelProgressiveApply();
    this.#isModelRebuildPending = false;
    this.savedBorders = [];
    this.#savedBordersIndex.clear();
    this.#bordersByRow.clear();
    this.#customSelectionsCache.clear();
    this.#outgoingBordersByRow = null;
    this.#outgoingSelectionIds.clear();
    this.#carriedBorders = null;
    this.#rowMoveSnapshot = null;
    this.#columnMoveSnapshot = null;

    super.destroy();
  }
}
