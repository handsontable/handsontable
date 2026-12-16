import type { default as CellCoords } from '../../3rdparty/walkontable/src/cell/coords';
import type { GridSettings } from '../../core/settings';
import { BasePlugin } from '../base';
import DataManager, { isNestedRowsShape, type RowObject } from './data/dataManager';
import CollapsingUI from './ui/collapsing';
import HeadersUI from './ui/headers';
import ContextMenuUI from './ui/contextMenu';
import { isValidDataSource } from './utils/isValidDataSource';
import { error } from '../../helpers/console';
import { hasOwnProperty } from '../../helpers/object';
import { htmlToPlainText } from '../../helpers/string';
import type { TrimmingMap } from '../../translations';
import { EDITOR_EDIT_GROUP as SHORTCUTS_GROUP_EDITOR, GRID_GROUP } from '../../shortcuts/contexts';
import RowMoveController from './utils/rowMoveController';
import { announce } from '../../utils/a11yAnnouncer';
import {
  addCellDescriptionPart,
  CELL_DESCRIPTION_RANK,
  findCellsWithLevelDescription,
  redescribeRenderedCell,
} from '../../utils/cellDescription/cellDescription';
import { isGridBodyCovered } from '../../shortcuts/guards';
import {
  NESTED_ROWS_ANNOUNCEMENT_COLLAPSED,
  NESTED_ROWS_ANNOUNCEMENT_EXPANDED,
  NESTED_ROWS_ANNOUNCEMENT_LEVEL,
  NESTED_ROWS_ANNOUNCEMENT_LEVEL_COLLAPSED,
  NESTED_ROWS_ANNOUNCEMENT_LEVEL_EXPANDED,
} from '../../i18n/constants';
import { LICENSE } from './feature.generated';

export const PLUGIN_KEY = 'nestedRows';
export const PLUGIN_PRIORITY = 300;
const SHORTCUTS_GROUP = PLUGIN_KEY;
/**
 * The source the fill handle inserts its rows with (`Autofill#addRow()`).
 */
const AUTOFILL_INSERT_SOURCE = 'Autofill.fill';

/**
 * The selection sources that re-lay a selection the user already has (a structural shift, a clamp, a
 * data load). The highlight they report is not a move the user made, so it announces no row level.
 */
const SILENT_SELECTION_SOURCES = ['shift', 'refresh', 'loadData', 'updateData', 'deselect'];

/**
 * Error message for the wrong data type error.
 */
const WRONG_DATA_TYPE_ERROR = 'The Nested Rows plugin requires an Array of Objects as a dataset to be' +
  ' provided. The plugin has been disabled.';

/**
 * A cell in a row that a collapsed parent hides, as `NestedRows#clearCollapsedRows()` reads it.
 */
interface CollapsedRowCell {
  rowObject: RowObject | null | undefined;
  prop: string | number;
}

/**
 * The parents the user collapsed, as `NestedRows#captureState()` records them.
 */
interface CollapsedParentsState {
  readonly collapsedRows: readonly number[];
}

/**
 * Where the active highlight sat when the plugin last looked: the record under it, and whether it was
 * on a header of that row.
 */
interface HighlightPosition {
  physicalRow: number | null;
  isHeader: boolean;
}

/**
 * The data cell that carries the level description of its row, by its physical coordinates, which a
 * collapse, a sort or a column move does not change.
 */
interface LevelCell {
  physicalRow: number;
  physicalColumn: number;
}

/**
 * The cell a tree key acts on: its visual row, and the column the walk to a parent keeps.
 */
interface TreeKeyTarget {
  row: number;
  column: number;
}

/**
 * Tells whether a value is a state `NestedRows#captureState()` recorded.
 *
 * @param {*} value The value to test.
 * @returns {boolean}
 */
function isCollapsedParentsState(value: unknown): value is CollapsedParentsState {
  return typeof value === 'object' && value !== null &&
    'collapsedRows' in value && Array.isArray(value.collapsedRows);
}

/**
 * @plugin NestedRows
 * @class NestedRows
 *
 * @description
 * Plugin responsible for displaying and operating on data sources with nested structures.
 */
export class NestedRows extends BasePlugin {
  /**
   * Returns the plugin key used to identify and access this plugin within Handsontable.
   */
  static get PLUGIN_KEY() {
    return PLUGIN_KEY;
  }

  /**
   * Returns the priority value that determines the plugin's initialization order relative to other plugins.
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
   * Reference to the DataManager instance.
   *
   * @private
   * @type {object}
   */
  dataManager: DataManager | null = null;
  /**
   * Reference to the HeadersUI instance.
   *
   * @private
   * @type {object}
   */
  headersUI: HeadersUI | null = null;
  /**
   * Reference to the CollapsingUI instance.
   *
   * @private
   * @type {object}
   */
  collapsingUI: CollapsingUI | null = null;
  /**
   * Reference to the ContextMenuUI instance.
   *
   * @private
   * @type {object}
   */
  contextMenuUI: ContextMenuUI | null = null;
  /**
   * Reference to the RowMoveController instance.
   *
   * @private
   * @type {object}
   */
  rowMoveController: RowMoveController | null = null;
  /**
   * Map of skipped rows by plugin.
   *
   * @private
   * @type {null|TrimmingMap}
   */
  collapsedRowsMap: TrimmingMap | null = null;
  /**
   * Allows skipping the render cycle if set as `true`.
   *
   * @type {boolean}
   */
  #skipRender = false;
  /**
   * Allows skipping the internal Core methods call if set as `true`.
   *
   * @type {boolean}
   */
  #skipCoreAPIModifiers = false;
  /**
   * Tree paths of the parents that were collapsed when `updateData()` started, kept only until the
   * new structure is cached and they can be collapsed again.
   *
   * @type {number[][]}
   */
  #collapsedParentPaths: number[][] = [];

  /**
   * Tree paths held by a stash that an outer operation left open when `updateData()` started.
   * `null` means there was no open stash.
   *
   * @type {number[][]|null}
   */
  #stashedParentPaths: number[][] | null = null;

  /**
   * `true` while `updatePlugin()` tears the plugin down only to build it again. The treegrid row
   * attributes stay on the rows then: the next draw writes only the values that changed, so a
   * rebuild of an unchanged tree - every re-render in React - touches none of them.
   *
   * @type {boolean}
   */
  #isRebuilding = false;

  /**
   * The row an insert through the Core API was anchored on, recorded in `beforeCreateRow` and consumed
   * by the `beforeDataSplice` call that follows it. See `#onBeforeCreateRow`.
   *
   * @type {RowObject|null}
   */
  #insertAnchor: RowObject | null = null;

  /**
   * `true` from an enable held back until the `loadData()` that brings the plugin its data. Core's
   * `_applySettingsAndData()` (the sheets bar on a sheet switch) applies the settings while the grid
   * still holds the previous dataset, and an enable then takes its data from the load that follows,
   * through `#onBeforeLoadData`, instead of validating the previous dataset, which is not nested and
   * would turn the plugin off.
   *
   * @type {boolean}
   */
  #awaitsDataLoad = false;

  /**
   * `true` while the plugin is off because the data it was given is not an array of objects. The user's
   * `nestedRows` setting is left as it was, and the next `loadData()` or `updateData()` with an array of
   * objects, or an `updateSettings()` call that carries `nestedRows`, turns the plugin back on.
   *
   * @type {boolean}
   */
  #waitsForObjectData = false;

  /**
   * Where the active highlight sat after the last selection change, or `null` while nothing is
   * selected. The level announcement compares the next highlight with it, by record and not by visual
   * row, so a collapse above the highlight does not read as a move.
   *
   * @type {HighlightPosition|null}
   */
  #lastHighlight: HighlightPosition | null = null;

  /**
   * The data cell the level of its row is described on, or `null`. Only the cell the highlight reached
   * on a move to another row carries it, so a move between the cells of one row stays silent.
   *
   * @type {LevelCell|null}
   */
  #levelCell: LevelCell | null = null;

  /**
   * `true` while `toggleParentByUser()` changes the tree. A collapse can move the selection onto the
   * collapsed parent, and that move must not add a level announcement to the one the toggle makes.
   *
   * @type {boolean}
   */
  #isUserToggleRunning = false;

  /**
   * Checks if the plugin is enabled in the handsontable settings. This method is executed in {@link Hooks#beforeInit}
   * hook and if it returns `true` then the {@link NestedRows#enablePlugin} method is called.
   *
   * It answers `false` while the plugin waits for data it can handle, so a settings update that does not
   * carry `nestedRows` does not turn it on over the same data.
   *
   * @returns {boolean}
   */
  isEnabled(): boolean {
    return !this.#waitsForObjectData && !!this.hot.getSettings()[PLUGIN_KEY];
  }

  /**
   * Enables the plugin functionality for this Handsontable instance.
   */
  enablePlugin() {
    if (this.enabled) {
      return;
    }

    // A collapse only folds the children away: the filter still evaluates them, so their values
    // must stay in the Filters plugin's "Filter by value" list (DEV-512).
    this.collapsedRowsMap = this.hot.rowIndexMapper.createAndRegisterIndexMap('nestedRows', 'trimming', false, {
      keepsRowsInFilterScope: true,
    });

    this.dataManager = new DataManager(this, this.hot);
    // `beforeCacheUpdate` drops the counts before the public `afterRowSequenceCacheUpdate` hook
    // runs, and `cacheUpdated` again: a read in between would refill them from the old state.
    this.hot.rowIndexMapper.addLocalHook('beforeCacheUpdate', this.#onRowIndexCacheUpdated);
    this.hot.rowIndexMapper.addLocalHook('cacheUpdated', this.#onRowIndexCacheUpdated);
    this.collapsingUI = new CollapsingUI(this, this.hot);
    this.headersUI = new HeadersUI(this, this.hot);
    this.contextMenuUI = new ContextMenuUI(this, this.hot);
    this.rowMoveController = new RowMoveController(
      this as unknown as ConstructorParameters<typeof RowMoveController>[0],
      physicalRow => this.#getRowLabel(physicalRow)
    );

    this.addHook('beforeViewRender', this.#onBeforeViewRender);
    this.addHook('modifyRowData', this.onModifyRowData.bind(this));
    this.addHook('modifySourceLength', this.onModifySourceLength.bind(this));
    this.addHook('beforeDataSplice', this.onBeforeDataSplice.bind(this));
    this.addHook('filterData', this.#onFilterData);
    this.addHook('modifyFiltersMatchedRows', this.#onModifyFiltersMatchedRows);
    this.addHook('afterContextMenuDefaultOptions', this.#onAfterContextMenuDefaultOptions);
    this.addHook('afterGetRowHeader', this.#onAfterGetRowHeader);
    this.addHook('beforeOnCellMouseDown', this.#onBeforeOnCellMouseDown);
    // `orderIndex: -1` puts the subtree expansion ahead of every default-order listener, so each of
    // them reads the final removal list. At the default order a lower-priority plugin (Formulas, 260)
    // saw the parent alone and removed only that row from HyperFormula. See `#onBeforeRemoveRow`.
    this.addHook('beforeRemoveRow', this.#onBeforeRemoveRow, -1);
    this.addHook('afterRemoveRow', this.#onAfterRemoveRow);
    this.addHook('afterSelection', this.#onAfterSelection);
    this.addHook('afterDeselect', this.#onAfterDeselect);
    this.addHook('afterSelectionFocusSet', this.#onUserSelectionInput);
    this.addHook('beforeKeyDown', this.#onUserSelectionInput);
    this.addHook('beforeAddChild', this.#onBeforeAddChild);
    this.addHook('afterAddChild', this.#onAfterAddChild);
    this.addHook('beforeDetachChild', this.#onBeforeDetachChild);
    this.addHook('afterDetachChild', this.#onAfterDetachChild);
    this.addHook('modifyRowHeaderWidth', this.#onModifyRowHeaderWidth);
    this.addHook('beforeCreateRow', this.#onBeforeCreateRow);
    this.addHook('afterCreateRow', this.#onAfterCreateRow);
    this.addHook('beforeRowMove', this.#onBeforeRowMove);
    this.addHook('beforeLoadData', this.#onBeforeLoadData, 1);
    this.addHook('beforeUpdateData', this.#onBeforeUpdateData);
    this.addHook('afterUpdateData', this.#onAfterUpdateData);
    this.addHook('afterUpdateSettings', this.#onAfterUpdateSettings);
    this.addHook('afterSelection', this.#onHighlightChange);
    this.addHook('afterSelectionFocusSet', this.#onHighlightChange);
    this.addHook('afterDeselect', this.#onHighlightDeselect);
    this.addHook('afterRenderer', this.#onAfterRenderer);

    this.registerShortcuts();
    super.enablePlugin();
  }

  /**
   * Disables the plugin functionality for this Handsontable instance.
   *
   * The header decoration is stripped last, after the hooks are gone. `afterGetRowHeader` is the
   * only code that ever removes it, and Walkontable recycles `<th>` elements, so anything left in
   * one once that hook is unregistered stays for the instance's life (DEV-2982). Stripping before
   * the teardown would leave a window: `unregisterMap()` fires the public
   * `afterRowSequenceCacheUpdate` hook, and a consumer rendering from it would re-decorate the
   * headers while `afterGetRowHeader` is still registered.
   */
  disablePlugin() {
    this.hot.rowIndexMapper.removeLocalHook('beforeCacheUpdate', this.#onRowIndexCacheUpdated);
    this.hot.rowIndexMapper.removeLocalHook('cacheUpdated', this.#onRowIndexCacheUpdated);
    this.hot.rowIndexMapper.unregisterMap('nestedRows');

    this.unregisterShortcuts();
    super.disablePlugin();

    // A stash still open here is never applied: a fresh CollapsingUI replaces this one, and the expand
    // it made stays in place. The grow it held is applied now, so a whole-column selection covers the
    // rows that expand brought back. Only AFTER the hooks are gone: a removal's stash window also
    // skips renders (`#skipRender`), and the grow renders.
    this.collapsingUI?.releaseGridTrackingFits(true);
    // The rows the stash recorded for the selection need no drop here: `#restoreSelectionRecords()`
    // bails while the plugin is disabled, and an enable builds a new CollapsingUI without them.

    this.headersUI!.removeRenderedLevelIndicators();

    if (!this.#isRebuilding) {
      this.headersUI!.removeRenderedRowAttributes();
      this.#levelCell = null;
    }
  }

  /**
   * Updates the plugin's state.
   *
   * This method is executed when [`updateSettings()`](@/api/core.md#updatesettings) is invoked with any of the following configuration options:
   *  - [`nestedRows`](@/api/options.md#nestedrows)
   *
   * Whenever the data manager is empty – which is every enable transition, because `enablePlugin()`
   * builds a fresh one – the source data is taken from the settings. See the plugin's `AGENTS.md` for
   * why it cannot come from `getSourceData()`.
   */
  updatePlugin() {
    // `disablePlugin` unregisters the trimming map and `enablePlugin` builds a brand new CollapsingUI,
    // so the collapsed state has to be copied out before the teardown and replayed afterwards.
    // Without this every `updateSettings` call that carries the `nestedRows` key expands the grid -
    // which, in React, is every parent re-render.
    const collapsedParents = this.collapsingUI?.getCollapsedParents() ?? [];

    // The rebuild expands the collapsed parents and collapses them again. In one update of the row index nothing sees
    // the expanded grid: the selection, a visual index, would be on a child there, and the collapse would drop it.
    // With no collapsed parent the index has to stay live: `disablePlugin()` can apply a grow of the selection that an
    // open stash holds.
    const isRebuilt = collapsedParents.length > 0 ?
      this.hot._batchExecutionWithoutHooks(() => this.#rebuild(collapsedParents)) : this.#rebuild(collapsedParents);

    if (isRebuilt) {
      super.updatePlugin();
    }
  }

  /**
   * Turns the plugin off and on again over the same data, with the same parents collapsed.
   *
   * @param {number[]} collapsedParents The physical indexes of the collapsed parents.
   * @returns {boolean} `false` when the plugin stays off, because it cannot handle the data.
   */
  #rebuild(collapsedParents: number[]): boolean {
    this.#isRebuilding = true;
    this.disablePlugin();
    this.#isRebuilding = false;

    // We store a state of the data manager.
    let currentSourceData = this.dataManager!.getData();
    const isDataManagerEmpty = currentSourceData === null;

    if (isDataManagerEmpty && this.isDataLoadPending()) {
      this.enablePlugin();
      this.#awaitsDataLoad = true;

      return true;
    }

    if (isDataManagerEmpty) {
      currentSourceData = this.hot.getSettings().data as RowObject[];

      // Checked before the second `enablePlugin()`. On an enable transition the first one already
      // ran inside `BasePlugin#onUpdateSettings`, so this only skips the rebuild, not the whole
      // build-up.
      if (!this.#acceptsData(currentSourceData)) {
        this.headersUI!.removeRenderedRowAttributes();

        return false;
      }
    }

    this.enablePlugin();

    // After enabling plugin previously stored data is restored.
    this.dataManager!.updateWithData(currentSourceData!);

    if (collapsedParents.length > 0) {
      // Replaying a state the user already chose is not a new action, so the hooks stay silent. Firing
      // them here would report a collapse on every settings update.
      this.collapsingUI!.toggleCollapsedRows(collapsedParents, 'collapse', false);
    }

    return true;
  }

  /**
   * Sizes the row header to the depth of the tree. Core runs it once after each enable or update, when the
   * data is loaded, before the next render: `enablePlugin()` builds a new `HeadersUI` whose width cache starts
   * empty, and left empty the header keeps the grid default and clips the indentation and the collapse button.
   *
   * @private
   */
  onGridReady() {
    this.headersUI!.updateRowHeaderWidth(undefined, false);
  }

  /**
   * Keeps the row index maps in step with a plugin that `updateSettings()` just turned on or off.
   *
   * @private
   * @param {object} newSettings New set of settings passed to the `updateSettings()` method.
   */
  onUpdateSettings(newSettings: Record<string, unknown>) {
    const wasEnabled = this.enabled;

    if (hasOwnProperty(newSettings, PLUGIN_KEY)) {
      this.#stopWaitingForObjectData();
    }

    super.onUpdateSettings(newSettings);

    if (wasEnabled === this.enabled || this.#awaitsDataLoad) {
      return;
    }

    // The toggle renumbers the physical space, so an editor open over it addresses a record that is
    // about to move or disappear. It is discarded rather than committed: saving would write the
    // in-progress value through coordinates the shrink has already invalidated.
    const activeEditor = this.hot.getActiveEditor();

    if (activeEditor?.isOpened()) {
      activeEditor.cancelChanges();
    }

    this.hot.rowIndexMapper.fitToLength(this.hot.countSourceRows());

    // Nothing else clamps here: `updateSettings()` follows this hook with `adjustRowsAndCols()` and a
    // render, neither of which touches the selection, so a range laid over the flattened tree would
    // survive into the shorter grid and append records on the next fill or paste.
    //
    // Sourced as `updateData`, which is what this is from the selection's point of view, and which
    // `core.ts` lists in `ignoreScrollSources`. Left unsourced, `refresh()` labels itself `refresh`,
    // which is NOT in that list, so a toggle scrolled the viewport back onto the selected cell -
    // measured, a grid scrolled to row 11 jumped back to the top.
    this.hot.selection.markSource('updateData');

    try {
      this.hot.selection.refresh();
    } finally {
      this.hot.selection.markEndSource();
    }

    // Every recorded undo step addresses rows by their physical index in the previous numbering, and
    // flattening the tree renumbers them – even when the row count stays the same, which the undo
    // stack cannot detect on its own. `loadData` drops the history for the same reason.
    this.hot.getPlugin('undoRedo')?.clear();

    // The grid needs two draw passes to settle on the new row count - the second one, the Core's own,
    // runs right after this hook. Measured without this line, on a `height: 'auto'` grid: an off/on
    // round trip paints four of the six rows and stays there until something unrelated nudges it.
    this.hot.render();
  }

  /**
   * Register shortcuts responsible for toggling collapsible columns.
   *
   * @private
   */
  registerShortcuts() {
    const context = this.hot.getShortcutManager().getContext('grid');

    context?.addShortcut({
      keys: [['Enter']],
      callback: () => {
        const row = this.collapsingUI!.translateTrimmedRow(this.#getFocusedRowHeader()!);

        this.toggleParentByUser(row, this.collapsingUI!.areChildrenCollapsed(row) ? 'expand' : 'collapse');

        // prevent default Enter behavior (move to the next row within a selection range)
        return false;
      },
      runOnlyIf: () => this.#getFocusedRowHeader() !== null,
      group: SHORTCUTS_GROUP,
      relativeToGroup: SHORTCUTS_GROUP_EDITOR,
      position: 'before',
    });

    context?.addShortcuts([{
      keys: [['ArrowRight', 'Control/Meta']],
      callback: () => this.#runTreeArrowCommand('ArrowRight'),
      runOnlyIf: () => this.#getFocusedRowHeaderRow() !== null,
    }, {
      keys: [['ArrowLeft', 'Control/Meta']],
      callback: () => this.#runTreeArrowCommand('ArrowLeft'),
      runOnlyIf: () => this.#getFocusedRowHeaderRow() !== null,
    }], {
      captureCtrl: true,
      group: SHORTCUTS_GROUP,
      relativeToGroup: GRID_GROUP,
      position: 'before',
    });

    context?.addShortcuts([{
      keys: [['Shift', 'Alt', 'ArrowRight']],
      callback: () => this.#runTreeKeyCommand('ArrowRight'),
    }, {
      keys: [['Shift', 'Alt', 'ArrowLeft']],
      callback: () => this.#runTreeKeyCommand('ArrowLeft'),
    }], {
      runOnlyIf: () => this.#getTreeKeyTarget() !== null,
      group: SHORTCUTS_GROUP,
      relativeToGroup: GRID_GROUP,
      position: 'before',
    });
  }

  /**
   * Collapses or expands a parent row in answer to a user gesture - the row header button, a key
   * pressed on a focused row header, or <kbd>Shift</kbd>+<kbd>Alt</kbd>+arrow pressed on any cell of
   * the row - and announces the result to assistive technologies through a polite live region.
   *
   * The public methods do not announce: an app calling them knows what it changed and can tell the
   * user itself, and `collapseAll()` would otherwise queue one message per parent.
   *
   * The <kbd>Ctrl</kbd>/<kbd>Cmd</kbd>+arrow keys reach this method too. On a focused row header they
   * replace the grid's own jump to the row's edge outright - with nothing to expand, collapse, or walk
   * up to, they do nothing - so the chord means one thing on a tree row's header. From a cell the jump
   * is untouched. The plain arrows are left to the grid's navigation, which is the WAI-ARIA treegrid
   * pattern's cell-focus mode: there the arrows only move the focus. The number of rows shown counts
   * rendered rows, so rows the `HiddenRows` plugin hides are left out.
   *
   * A collapse can move the selection onto the collapsed parent. The level announcement of that move
   * is held back, so one gesture is confirmed by one message.
   *
   * @private
   * @param {number} physicalRow Physical index of the parent row.
   * @param {'collapse'|'expand'} action The change to make.
   * @returns {boolean} `true` when the state changed.
   */
  toggleParentByUser(physicalRow: number, action: 'collapse' | 'expand'): boolean {
    const { rowIndexMapper } = this.hot;
    const rowsBefore = rowIndexMapper.getRenderableIndexesLength();
    let performed = false;

    this.#isUserToggleRunning = true;

    try {
      performed = this.collapsingUI!.toggleCollapsedRows([physicalRow], action);
    } finally {
      this.#isUserToggleRunning = false;
    }

    if (performed) {
      // The description names the state the row had when the highlight reached it, and the toggle changed
      // it. A toggle that did nothing leaves it as it was.
      this.#clearLevelDescription();
    }

    if (performed && this.hot.getSettings().ariaTags) {
      const label = this.#getRowLabel(physicalRow);
      const message = action === 'expand' ?
        this.hot.getTranslatedPhrase(NESTED_ROWS_ANNOUNCEMENT_EXPANDED, {
          label,
          count: rowIndexMapper.getRenderableIndexesLength() - rowsBefore,
        }) :
        this.hot.getTranslatedPhrase(NESTED_ROWS_ANNOUNCEMENT_COLLAPSED, { label });

      announce(String(message ?? ''), 'polite');
    }

    return performed;
  }

  /**
   * Unregister shortcuts responsible for toggling collapsible columns.
   *
   * @private
   */
  unregisterShortcuts() {
    this.hot.getShortcutManager()
      .getContext('grid')
      ?.removeShortcutsByGroup(SHORTCUTS_GROUP);
  }

  /**
   * Collapses every top-level parent row, which hides all of their descendants.
   *
   * A parent that was already collapsed inside another one stays collapsed.
   *
   * @fires Hooks#beforeRowCollapse
   * @fires Hooks#afterRowCollapse
   */
  collapseAll(): void {
    if (!this.#isOperational()) {
      return;
    }

    this.collapsingUI!.collapseAll();
  }

  /**
   * Expands every collapsed parent row at every nesting level, so no row stays hidden.
   *
   * @fires Hooks#beforeRowExpand
   * @fires Hooks#afterRowExpand
   */
  expandAll(): void {
    if (!this.#isOperational()) {
      return;
    }

    this.collapsingUI!.toggleCollapsedRows(this.collapsingUI!.getCollapsedParentsShallowestFirst(), 'expand');
  }

  /**
   * Collapses a parent row, which hides its children.
   *
   * @param {number} row Visual row index of the parent.
   * @returns {boolean} `true` if the collapsed state changed. `false` when the row is not a parent,
   * when it is already collapsed, or when the {@link Hooks#beforeRowCollapse} hook blocked the action.
   * @fires Hooks#beforeRowCollapse
   * @fires Hooks#afterRowCollapse
   */
  collapseParent(row: number): boolean {
    return this.#toggleParentAt(row, 'collapse');
  }

  /**
   * Expands a parent row, which shows its children again.
   *
   * @param {number} row Visual row index of the parent.
   * @returns {boolean} `true` if the collapsed state changed. `false` when the row is not a parent,
   * when it is already expanded, or when the {@link Hooks#beforeRowExpand} hook blocked the action.
   * @fires Hooks#beforeRowExpand
   * @fires Hooks#afterRowExpand
   */
  expandParent(row: number): boolean {
    return this.#toggleParentAt(row, 'expand');
  }

  /**
   * Collapses an expanded parent row, or expands a collapsed one. This is the same action as clicking
   * the button in the row header or pressing Enter on it.
   *
   * @param {number} row Visual row index of the parent.
   * @returns {boolean} `true` if the collapsed state changed.
   * @fires Hooks#beforeRowCollapse
   * @fires Hooks#afterRowCollapse
   * @fires Hooks#beforeRowExpand
   * @fires Hooks#afterRowExpand
   */
  toggleParent(row: number): boolean {
    const physicalRow = this.#toPhysicalParentRow(row);

    if (physicalRow === null) {
      return false;
    }

    const isCollapsed = this.dataManager!.isParent(physicalRow) &&
      this.collapsingUI!.areChildrenCollapsed(physicalRow);

    return this.collapsingUI!.toggleCollapsedRows([physicalRow], isCollapsed ? 'expand' : 'collapse');
  }

  /**
   * Returns the physical row indexes of every parent row that is collapsed.
   *
   * The indexes are physical, not visual, because a parent collapsed inside another collapsed parent
   * is trimmed and therefore has no visual index at all. Physical indexes are also what you want to
   * store when saving the state. Convert one with {@link Core#toVisualRow}.
   *
   * @returns {number[]} Physical row indexes, sorted ascending.
   */
  getCollapsedParents(): number[] {
    if (!this.#isOperational()) {
      return [];
    }

    return this.collapsingUI!.getCollapsedParents();
  }

  /**
   * Checks whether a parent row is collapsed.
   *
   * @param {number} row Visual row index of the parent.
   * @returns {boolean} `true` if the row is a parent and its children are hidden.
   */
  isParentCollapsed(row: number): boolean {
    const physicalRow = this.#toPhysicalParentRow(row);

    // A row without children is never collapsed. The check matters because
    // `areChildrenCollapsed` answers "are all children collapsed", which is vacuously `true`
    // for a row that has none.
    if (physicalRow === null || !this.dataManager!.isParent(physicalRow)) {
      return false;
    }

    return this.collapsingUI!.areChildrenCollapsed(physicalRow);
  }

  /**
   * Checks whether a row has children.
   *
   * @param {number} row Visual row index.
   * @returns {boolean}
   */
  isParent(row: number): boolean {
    const physicalRow = this.#toPhysicalRow(row);

    if (physicalRow === null) {
      return false;
    }

    return this.dataManager!.isParent(physicalRow);
  }

  /**
   * Returns how deeply a row is nested. Top-level rows are at level `0`.
   *
   * @param {number} row Visual row index.
   * @returns {number|null} The nesting level, or `null` when the row does not exist.
   */
  getRowLevel(row: number): number | null {
    const physicalRow = this.#toPhysicalRow(row);

    if (physicalRow === null) {
      return null;
    }

    return this.dataManager!.getRowLevel(physicalRow);
  }

  /**
   * Returns the parent of a row.
   *
   * A visible row always has visible ancestors, so the returned index is visual like the argument.
   *
   * @param {number} row Visual row index.
   * @returns {number|null} Visual row index of the parent, or `null` for a top-level row.
   */
  getRowParent(row: number): number | null {
    const physicalRow = this.#toPhysicalRow(row);

    if (physicalRow === null) {
      return null;
    }

    const parentObject = this.dataManager!.getRowParent(physicalRow);
    const parentPhysicalRow = this.dataManager!.getRowIndex(parentObject);

    if (parentPhysicalRow === null) {
      return null;
    }

    const parentVisualRow = this.hot.toVisualRow(parentPhysicalRow);

    return parentVisualRow === null ? null : parentVisualRow;
  }

  /**
   * Counts the children of a row.
   *
   * @param {number} row Visual row index.
   * @param {boolean} [recursive=false] `true` counts every descendant, `false` counts only the direct
   * children.
   * @returns {number}
   */
  countChildren(row: number, recursive = false): number {
    const physicalRow = this.#toPhysicalRow(row);

    if (physicalRow === null) {
      return 0;
    }

    if (recursive) {
      return this.dataManager!.countChildren(physicalRow);
    }

    const rowObject = this.dataManager!.getDataObject(physicalRow);

    return (rowObject?.__children ?? []).length;
  }

  /**
   * Expands every ancestor of a row, so that a row hidden inside collapsed parents becomes visible.
   *
   * Takes a physical row index, because the row you want to reveal is hidden and therefore has no
   * visual index.
   *
   * @param {number} row Physical row index of the row to reveal.
   * @returns {boolean} `true` if anything was expanded.
   * @fires Hooks#beforeRowExpand
   * @fires Hooks#afterRowExpand
   */
  expandToRow(row: number): boolean {
    if (!this.#isOperational() || !Number.isInteger(row) || row < 0) {
      return false;
    }

    const collapsedAncestors: number[] = [];
    let parentObject = this.dataManager!.getRowParent(row);

    while (parentObject !== null) {
      const parentRow = this.dataManager!.getRowIndex(parentObject);

      if (parentRow === null) {
        break;
      }

      if (this.collapsingUI!.getCollapsedParents().indexOf(parentRow) > -1) {
        collapsedAncestors.push(parentRow);
      }

      parentObject = this.dataManager!.getRowParent(parentObject);
    }

    if (collapsedAncestors.length === 0) {
      return false;
    }

    // Shallowest first, so an ancestor is expanded before its own descendants.
    return this.collapsingUI!.toggleCollapsedRows(collapsedAncestors.reverse(), 'expand');
  }

  /**
   * Shows rows down to the given nesting level and collapses everything deeper.
   *
   * Level `0` leaves only the top-level rows visible.
   *
   * This runs as two steps - an expand and a collapse - so it fires both pairs of hooks. Returning
   * `false` from {@link Hooks#beforeRowExpand} cancels the whole call and leaves the grid as it was.
   * Returning `false` from {@link Hooks#beforeRowCollapse} blocks only the collapse step, so the
   * expand step stays applied.
   *
   * @param {number} level The deepest nesting level that stays expanded.
   * @fires Hooks#beforeRowCollapse
   * @fires Hooks#afterRowCollapse
   * @fires Hooks#beforeRowExpand
   * @fires Hooks#afterRowExpand
   */
  expandToLevel(level: number): void {
    if (!this.#isOperational() || !Number.isInteger(level) || level < 0) {
      return;
    }

    this.runOperation('expand_to_level', () => this.#expandToLevel(level));
  }

  /**
   * The body of `expandToLevel()`, run inside its operation.
   *
   * @param {number} level The deepest level whose parents stay expanded.
   */
  #expandToLevel(level: number): void {

    const toCollapse: number[] = [];
    const toExpand: number[] = [];

    // `batch` suspends rendering as well as index-map recalculation. This runs two passes, and each
    // one renders on its own, so without it the grid would render the intermediate state where the
    // deeper rows are briefly untrimmed.
    this.hot.batch(() => {
      const data = this.dataManager!.getData() ?? [];

      this.#eachParent(data, (parentRow: number, parentLevel: number) => {
        if (parentLevel >= level) {
          toCollapse.push(parentRow);
        } else {
          toExpand.push(parentRow);
        }
      });

      // Expand from the shallowest down, so each parent is reachable when its turn comes, then
      // collapse from the deepest up.
      //
      // The expand pass is checked for a veto, not for `performed`: `performed` is also `false` when
      // every shallower parent is already open, which is the common case and must not stop the
      // collapse pass. A `beforeRowExpand` veto cancels the whole call, so the grid keeps the state it
      // had. A veto on the collapse pass below leaves the expand applied - see the method's JSDoc.
      if (toExpand.length > 0 && this.collapsingUI!.applyCollapsedRowsChange(toExpand, 'expand').vetoed) {
        return;
      }

      if (toCollapse.length > 0) {
        this.collapsingUI!.toggleCollapsedRows(toCollapse.reverse(), 'collapse');
      }
    });
  }

  /**
   * Clears a column range, including the rows that collapsed parents hide.
   *
   * A collapsed parent's descendants are trimmed, so they have no visual index, and a clear that
   * walks the visual rows of a column - the predefined "Clear column" menu item - never reaches them
   * (DEV-150). `clearVisibleRows` clears the visual rows exactly as it would without this plugin,
   * with its validators, its `beforeChange`/`afterChange` hooks, and its selection untouched. The
   * rows hidden under a collapsed parent that is visible at or above `endRow` are then cleared in the
   * source data, by row object, so a listener that restructures the tree during the visible clear
   * cannot redirect the write. They report through `afterSetSourceDataAtCell`, not `afterChange`,
   * and are not validated, as every `setSourceDataAtCell()` write. Read-only cells and rows trimmed
   * by another plugin (TrimRows) are skipped, as the visible clear skips them.
   *
   * Both writes run in one `change` operation, so UndoRedo records them as one undo step.
   *
   * @private
   * @param {number} endRow The last visual row the clear reaches.
   * @param {number} startColumn The first visual column to clear.
   * @param {number} endColumn The last visual column to clear.
   * @param {string} source The change source both writes carry.
   * @param {Function} clearVisibleRows Clears the visual rows.
   */
  clearCollapsedRows(
    endRow: number, startColumn: number, endColumn: number, source: string, clearVisibleRows: () => void
  ): void {
    const cells: CollapsedRowCell[] = [];

    if (this.#isOperational()) {
      this.#eachCollapsedRowCell(endRow, startColumn, endColumn, (cell) => {
        cells.push(cell);
      });
    }

    if (cells.length === 0) {
      clearVisibleRows();

      return;
    }

    this.runOperation('change', () => {
      clearVisibleRows();

      const writes: [number, string | number, null][] = [];

      cells.forEach(({ rowObject, prop }) => {
        const physicalRow = this.dataManager!.getRowIndex(rowObject);

        if (physicalRow !== null) {
          writes.push([physicalRow, prop, null]);
        }
      });

      if (writes.length > 0) {
        this.hot.setSourceDataAtCell(writes, undefined, undefined, source);
      }
    }, undefined, source);
  }

  /**
   * Tells whether a column range holds an editable cell in a row that a collapsed parent hides.
   * The "Clear column" item reads it to stay enabled when every visible cell is read-only.
   *
   * @private
   * @param {number} endRow The last visual row to look under.
   * @param {number} startColumn The first visual column.
   * @param {number} endColumn The last visual column.
   * @returns {boolean}
   */
  hasEditableCollapsedRowCell(endRow: number, startColumn: number, endColumn: number): boolean {
    let found = false;

    if (this.#isOperational()) {
      this.#eachCollapsedRowCell(endRow, startColumn, endColumn, () => {
        found = true;

        return false;
      });
    }

    return found;
  }

  /**
   * Calls back for every editable cell, in a column range, of the rows hidden under a collapsed
   * parent that is visible at or above `endRow`. A parent collapsed inside a collapsed parent is not
   * visible, and its rows are reached through the outer parent's subtree, so no row is visited twice.
   *
   * @param {number} endRow The last visual row to look under.
   * @param {number} startColumn The first visual column.
   * @param {number} endColumn The last visual column.
   * @param {Function} callback Receives the cell. Returning `false` stops the walk.
   */
  #eachCollapsedRowCell(
    endRow: number, startColumn: number, endColumn: number, callback: (cell: CollapsedRowCell) => void | boolean
  ): void {
    const descendants = new Set<number>();

    this.collapsingUI!.getCollapsedParents().forEach((physicalParent) => {
      const visualParent = this.hot.toVisualRow(physicalParent);

      if (visualParent !== null && visualParent <= endRow) {
        this.#collectDescendants(this.dataManager!.getDataObject(physicalParent), descendants);
      }
    });

    for (const physicalRow of descendants) {
      if (!this.#isTrimmedByAnotherMap(physicalRow) &&
          this.#eachEditableCellInRow(physicalRow, startColumn, endColumn, callback) === false) {
        return;
      }
    }
  }

  /**
   * Calls back for every editable cell of one physical row in a column range. The cell meta is read
   * by physical coordinates: the row is trimmed, so a visual read would resolve to another row.
   *
   * @param {number} physicalRow The physical row index.
   * @param {number} startColumn The first visual column.
   * @param {number} endColumn The last visual column.
   * @param {Function} callback Receives the cell. Returning `false` stops the walk.
   * @returns {boolean} `false` when the callback stopped the walk.
   */
  #eachEditableCellInRow(
    physicalRow: number, startColumn: number, endColumn: number,
    callback: (cell: CollapsedRowCell) => void | boolean
  ): boolean {
    const metaManager = this.hot._getMetaManager();
    const rowObject = this.dataManager!.getDataObject(physicalRow);

    // A range anchored in the row header starts at column -1, which names no cell.
    for (let visualColumn = Math.max(startColumn, 0); visualColumn <= endColumn; visualColumn++) {
      const physicalColumn = this.hot.toPhysicalColumn(visualColumn) ?? visualColumn;
      const { readOnly } = metaManager.getCellMetaTransient(
        physicalRow, physicalColumn, { visualRow: physicalRow, visualColumn },
      );

      const prop = this.hot.colToProp(visualColumn);

      if (!readOnly && prop !== null && callback({ rowObject, prop }) === false) {
        return false;
      }
    }

    return true;
  }

  /**
   * Tells whether a row is trimmed by a map other than this plugin's own, which is how TrimRows
   * keeps a row out of the grid.
   *
   * @param {number} physicalRow The physical row index.
   * @returns {boolean}
   */
  #isTrimmedByAnotherMap(physicalRow: number): boolean {
    return this.hot.rowIndexMapper.trimmingMapsCollection.get()
      .some(map => map !== this.collapsedRowsMap && map.getValueAtIndex(physicalRow) === true);
  }

  /**
   * Walks the nested structure depth-first and calls back for every row that has children.
   *
   * @param {Array} nodes Row objects to walk.
   * @param {Function} callback Receives the physical row index and the nesting level.
   * @param {number} [level=0] The nesting level of `nodes`.
   */
  #eachParent(nodes: RowObject[], callback: (row: number, level: number) => void, level = 0): void {
    nodes.forEach((node: RowObject) => {
      if (!this.dataManager!.hasChildren(node)) {
        return;
      }

      const physicalRow = this.dataManager!.getRowIndex(node);

      if (physicalRow !== null) {
        callback(physicalRow, level);
      }

      this.#eachParent((node.__children ?? []) as RowObject[], callback, level + 1);
    });
  }

  /**
   * Tells whether the plugin can act on the grid right now.
   *
   * `disablePlugin()` unregisters the `nestedRows` index map but leaves `collapsingUI` and
   * `collapsedRowsMap` in place, so a write to the map afterwards is silently dropped. Without this
   * check the public methods would report a state change that never reached the grid.
   *
   * @returns {boolean}
   */
  #isOperational(): boolean {
    return this.enabled && !!this.dataManager && !!this.collapsingUI;
  }

  /**
   * Translates a visual row index into a physical one.
   *
   * @param {number} row Visual row index.
   * @returns {number|null} `null` when the argument is not a valid, existing visual row.
   */
  #toPhysicalRow(row: number): number | null {
    if (!this.#isOperational() || !Number.isInteger(row) || row < 0) {
      return null;
    }

    const physicalRow = this.hot.toPhysicalRow(row);

    return physicalRow === null || physicalRow === undefined ? null : physicalRow;
  }

  /**
   * Translates a visual row index into a physical one, for the methods that act on a parent row.
   *
   * Returns `null` when the plugin is not ready, so the caller can bail out before reaching the
   * CollapsingUI. Whether the row is really a parent is decided by the CollapsingUI, which reports it
   * through the hooks.
   *
   * @param {number} row Visual row index.
   * @returns {number|null}
   */
  #toPhysicalParentRow(row: number): number | null {
    return this.#toPhysicalRow(row);
  }

  /**
   * Collapses or expands a single parent, addressed by its visual row index.
   *
   * @param {number} row Visual row index of the parent.
   * @param {string} action Either `'collapse'` or `'expand'`.
   * @returns {boolean} `true` if the collapsed state changed.
   */
  #toggleParentAt(row: number, action: 'collapse' | 'expand'): boolean {
    const physicalRow = this.#toPhysicalParentRow(row);

    if (physicalRow === null) {
      return false;
    }

    return this.collapsingUI!.toggleCollapsedRows([physicalRow], action);
  }

  /**
   * `beforeRowMove` hook callback.
   *
   * @param {Array} rows Array of visual row indexes to be moved.
   * @param {number} finalIndex Visual row index, being a start index for the moved rows. Points to where the elements
   *   will be placed after the moving action. To check the visualization of the final index, please take a look at
   *   [documentation](@/guides/rows/row-summary/row-summary.md).
   * @param {undefined|number} dropIndex Visual row index, being a drop index for the moved rows. Points to where we
   *   are going to drop the moved elements. To check visualization of drop index please take a look at
   *   [documentation](@/guides/rows/row-summary/row-summary.md).
   * @param {boolean} movePossible Indicates if it's possible to move rows to the desired position.
   * @fires Hooks#afterRowMove
   * @returns {boolean}
   */
  #onBeforeRowMove = (rows: number[], finalIndex: number, dropIndex: number | undefined, movePossible: boolean) => {
    return this.rowMoveController!.onBeforeRowMove(rows, finalIndex, dropIndex, movePossible);
  };

  /**
   * Enable the modify hook skipping flag - allows retrieving the data from Handsontable without this plugin's
   * modifications.
   *
   * @private
   */
  disableCoreAPIModifiers(): void {
    this.#skipCoreAPIModifiers = true;
  }

  /**
   * Disable the modify hook skipping flag.
   *
   * @private
   */
  enableCoreAPIModifiers(): void {
    this.#skipCoreAPIModifiers = false;
  }

  /**
   * `beforeOnCellMousedown` hook callback. The row toggles when the press is released over its button.
   *
   * @param {MouseEvent} event Mousedown event.
   * @param {object} coords Cell coords.
   * @param {HTMLElement} TD Clicked cell.
   */
  #onBeforeOnCellMouseDown = (event: Event, coords: CellCoords, TD: HTMLTableCellElement) => {
    this.collapsingUI!.toggleState(event, coords, TD);
  };

  /**
   * The modifyRowData hook callback.
   *
   * @private
   * @param {number} row Visual row index.
   * @returns {boolean}
   */
  onModifyRowData(row: number): unknown {
    if (this.#skipCoreAPIModifiers) {
      return;
    }

    return this.dataManager!.getDataObject(row);
  }

  /**
   * Modify the source data length to match the length of the nested structure.
   *
   * @private
   * @returns {number}
   */
  onModifySourceLength() {
    if (this.#skipCoreAPIModifiers) {
      return;
    }

    return this.dataManager!.countAllRows();
  }

  /**
   * Returns what the keyboard move and the menu items of ManualRowMove ask about the tree, or `null` while the plugin
   * moves no rows.
   *
   * @private
   * @returns {RowMoveController|null}
   */
  getTreeMoves(): RowMoveController | null {
    return this.#isOperational() ? this.rowMoveController : null;
  }

  /**
   * Returns the shape of the nested source, for UndoRedo. When it did not change since the previous
   * capture, the previous shape itself is returned.
   *
   * @private
   * @param {*} previous The value the previous capture returned.
   * @returns {object|undefined}
   */
  captureSourceStructure(previous: unknown): unknown {
    if (!this.#isOperational()) {
      return undefined;
    }

    return this.dataManager!.captureShape(previous);
  }

  /**
   * Puts the nested source back into a shape `captureSourceStructure()` returned.
   *
   * @private
   * @param {*} state The recorded shape.
   */
  restoreSourceStructure(state: unknown): void {
    if (this.#isOperational() && isNestedRowsShape(state)) {
      this.dataManager!.restoreShape(state);
    }
  }

  /**
   * Returns the parents the user collapsed, for UndoRedo. The rows they trim are restored with the
   * rest of the index maps. When the list did not change since the previous capture, the previous
   * state itself is returned.
   *
   * @private
   * @param {*} previous The value the previous capture returned.
   * @returns {object|undefined}
   */
  captureState(previous: unknown): unknown {
    if (!this.#isOperational()) {
      return undefined;
    }

    const collapsedRows = this.collapsingUI!.collapsedRows;

    if (
      isCollapsedParentsState(previous) &&
      previous.collapsedRows.length === collapsedRows.length &&
      previous.collapsedRows.every((row, index) => row === collapsedRows[index])
    ) {
      return previous;
    }

    return { collapsedRows: collapsedRows.slice() };
  }

  /**
   * Puts back the collapsed parents a `captureState()` call recorded.
   *
   * @private
   * @param {*} state The recorded state.
   */
  restoreState(state: unknown): void {
    if (this.#isOperational() && isCollapsedParentsState(state)) {
      this.collapsingUI!.collapsedRows = state.collapsedRows.slice();
    }
  }

  /**
   * The collapse map only changes which rows are shown, not which rows are selected, so an undo or a
   * redo of a collapse or an expand moves the selection with its rows, as the action itself did
   * (DEV-509).
   *
   * @private
   * @returns {string[]}
   */
  getShownRowsTrimmingMaps(): readonly string[] {
    return ['nestedRows'];
  }

  /**
   * The collapsed parents are rows, so a `columns` settings update never makes a collapse unsafe to
   * undo.
   *
   * @private
   * @returns {number[]}
   */
  getStateColumns(): readonly number[] {
    return [];
  }

  /**
   * @private
   * @param {number} index The index where the data was spliced.
   * @param {number} amount An amount of items to remove.
   * @param {object} element An element to add.
   * @returns {boolean}
   */
  onBeforeDataSplice(index: number, amount: number, element: Record<string, unknown>) {
    const anchor = this.#insertAnchor;

    // Defensive: `#onBeforeCreateRow` replaces the anchor before every Core insert anyway.
    this.#insertAnchor = null;

    if (this.#skipCoreAPIModifiers) {
      return true;
    }

    // An insert below the last row of the tree. The splice index alone reads as "past the end", which
    // the check below would hand to the Core as a top-level append, so the new rows join the anchor's
    // parent instead. Only the end is handled here: there every level lands at the same flattened
    // position, so the index maps and the cell meta the Core already shifted stay in step.
    if (anchor !== null && index === this.dataManager!.countAllRows() && this.#endsWithSubtreeOf(anchor)) {
      this.dataManager!.appendSiblings(anchor, element as unknown as RowObject[]);

      return false;
    }

    if (this.dataManager!.isRowHighestLevel(index)) {
      return true;
    }

    this.dataManager!.spliceData(index, amount, [element]);

    return false;
  }

  /**
   * The row index mapper's `beforeCacheUpdate` and `cacheUpdated` local hook callback. Drops the
   * data manager's reachable-sibling counts around a cache change (a trim, an untrim, a collapse, a
   * filter), so `aria-posinset`/`aria-setsize` are recounted on the next read.
   */
  #onRowIndexCacheUpdated = () => {
    this.dataManager?.invalidateSetPositions();
  };

  /**
   * `modifyFiltersMatchedRows` hook callback. Keeps the tree whole while the Filters plugin filters:
   * a matching row keeps its ancestors, so it is never shown without its parents (and a collapse
   * cannot leave the grid empty), and its descendants, so a matching parent shows its whole subtree
   * (DEV-512). A row that matches only through blank cells keeps its ancestors but not its
   * subtree, so an empty parent cell cannot bring back the children the filter excluded.
   *
   * @param {number[]} matchedRows Physical indexes of the rows that match every condition.
   * @param {number[]} blankMatchedRows Physical indexes of the matching rows whose every conditioned
   * column reads empty.
   * @returns {number[]}
   */
  #onModifyFiltersMatchedRows = (matchedRows: number[], blankMatchedRows: number[]) => {
    return this.dataManager!.getRowsToKeepForMatches(matchedRows, blankMatchedRows);
  };

  /**
   * Provide custom source data filtering. It's handled by core method and replaces the native filtering.
   *
   * @param {number} index The index where the data filtering starts.
   * @param {number} amount An amount of rows which filtering applies to.
   * @param {number} physicalRows Physical row indexes.
   * @returns {Array}
   */
  #onFilterData = (index: number, amount: number, physicalRows: number[]) => {
    this.collapsingUI!.collapsedRowsStash.stash();
    this.collapsingUI!.collapsedRowsStash.trimStash(physicalRows[0], amount);
    this.collapsingUI!.collapsedRowsStash.shiftStash(physicalRows[0], null, (-1) * amount);
    this.dataManager!.filterData(index, amount, physicalRows);

    this.#skipRender = true;

    return this.dataManager!.getData()!.slice(); // Data contains reference sometimes.
  };

  /**
   * `afterContextMenuDefaultOptions` hook callback.
   *
   * @param {object} defaultOptions The default context menu items order.
   * @returns {boolean}
   */
  #onAfterContextMenuDefaultOptions = (defaultOptions: { items: unknown[]; [key: string]: unknown }) => {
    type DefaultOptions = { items: { key: string; [k: string]: unknown }[]; [key: string]: unknown };

    return this.contextMenuUI!.appendOptions(defaultOptions as DefaultOptions);
  };

  /**
   * Returns the visual row of the row header that holds the focus, or `null` when the focus is
   * anywhere else - on a cell, on a column header, or on a selection of several rows.
   *
   * A click on a row header selects the whole row: the highlight sits on the header, and the range
   * runs to the last column. That still counts as a focused row header, so the keys answer the same
   * way whether the header was reached by a click or by the keyboard.
   *
   * The Ctrl/Cmd+arrow chords claim the key whenever this answers a row, even while an overlay
   * covers the grid body, so they never fall through to the grid's jump to the row's edge: that
   * jump moved the selection onto a covered cell, fired the selection hooks, and was only then put
   * back on the header.
   *
   * @returns {number|null}
   */
  #getFocusedRowHeaderRow(): number | null {
    const activeRange = this.hot.getSelectedRangeActive();
    const highlight = activeRange?.highlight;

    if (!highlight || !this.hot.selection.isCellVisible(highlight) ||
        highlight.col !== -1 || highlight.row === null || highlight.row < 0 ||
        activeRange.from.row !== highlight.row || activeRange.to.row !== highlight.row) {
      return null;
    }

    return highlight.row;
  }

  /**
   * Returns the visual row of the focused row header that a tree key may act on: the one
   * `#getFocusedRowHeaderRow()` answers, or `null` while an overlay covers the grid
   * body, where a collapse would change rows the user cannot see.
   *
   * @returns {number|null}
   */
  #getFocusedRowHeader(): number | null {
    return isGridBodyCovered(this.hot) ? null : this.#getFocusedRowHeaderRow();
  }

  /**
   * Returns the cell a <kbd>Shift</kbd>+<kbd>Alt</kbd>+arrow chord acts on, or `null` when the chord
   * does not apply: the highlight of a single selection range of one row, on a data cell or on the row
   * header, while nothing covers the grid body. Several selected ranges are left alone, because the
   * walk to a parent would replace them with one cell. Unlike the <kbd>Ctrl</kbd>/<kbd>Cmd</kbd> chords, it does not
   * need the focus on a row header, so the tree can be operated with `navigableHeaders` off.
   *
   * @returns {TreeKeyTarget|null}
   */
  #getTreeKeyTarget(): TreeKeyTarget | null {
    const activeRange = this.hot.getSelectedRangeActive();
    const highlight = activeRange?.highlight;

    if (!highlight || this.hot.getSelectedRange()?.length !== 1 || isGridBodyCovered(this.hot) ||
        !this.hot.selection.isCellVisible(highlight)) {
      return null;
    }

    const { row, col } = highlight;

    if (row === null || col === null || row < 0 ||
        activeRange.from.row !== row || activeRange.to.row !== row) {
      return null;
    }

    return { row, column: col };
  }

  /**
   * Runs the treegrid command of a <kbd>Shift</kbd>+<kbd>Alt</kbd>+arrow chord on the highlighted
   * row, and claims the chord.
   *
   * @param {'ArrowLeft'|'ArrowRight'} key The arrow of the pressed chord.
   * @returns {boolean} Always `false`, which stops the other shortcuts bound to the key.
   */
  #runTreeKeyCommand(key: 'ArrowLeft' | 'ArrowRight'): boolean {
    const target = this.#getTreeKeyTarget();

    if (target) {
      this.#getTreeArrowCommand(key, target.row, target.column)?.();
    }

    return false;
  }

  /**
   * Resolves what a tree chord does on a row, or `null` when it does nothing. Two chords share it:
   * <kbd>Ctrl</kbd>/<kbd>Cmd</kbd>+arrow on a focused row header, and <kbd>Shift</kbd>+<kbd>Alt</kbd>+arrow
   * on any cell of the row. Both are claimed either way, so the first never reaches the grid's jump
   * to the row's edge from a row header.
   *
   * The inline-end chord (`ArrowRight`, or `ArrowLeft` in RTL) expands a collapsed parent. The
   * inline-start chord collapses an expanded parent, and otherwise moves the focus to the parent
   * row, in the column the chord was pressed in. An expanded parent's or a leaf's inline-end chord
   * and a top-level row's inline-start chord do nothing. So does the walk to a parent that is not
   * rendered (trimmed by another plugin, or hidden), because a focus moved there would leave the
   * keyboard user with no visible position.
   *
   * @param {'ArrowLeft'|'ArrowRight'} key The arrow of the pressed chord.
   * @param {number|null} visualRow The visual row the chord acts on, `null` when there is none.
   * @param {number} column The visual column the walk to a parent keeps, `-1` for the row header.
   * @returns {Function|null}
   */
  #getTreeArrowCommand(
    key: 'ArrowLeft' | 'ArrowRight', visualRow: number | null, column: number
  ): (() => void) | null {
    if (visualRow === null) {
      return null;
    }

    const physicalRow = this.collapsingUI!.translateTrimmedRow(visualRow);
    const isParent = this.dataManager!.isParent(physicalRow);
    const isCollapsed = isParent && this.collapsingUI!.areChildrenCollapsed(physicalRow);
    const isInlineEnd = (key === 'ArrowRight') !== this.hot.isRtl();

    if (isInlineEnd) {
      return isCollapsed ? () => this.toggleParentByUser(physicalRow, 'expand') : null;
    }

    if (isParent && !isCollapsed) {
      return () => this.toggleParentByUser(physicalRow, 'collapse');
    }

    const parent = this.dataManager!.getRowParent(physicalRow);
    const parentPhysicalRow = parent ? this.dataManager!.getRowIndex(parent) : null;
    const parentVisualRow = parentPhysicalRow === null ? null : this.hot.toVisualRow(parentPhysicalRow);

    if (parentVisualRow === null || this.hot.rowIndexMapper.isHidden(parentPhysicalRow!)) {
      return null;
    }

    return () => this.hot.selectCell(parentVisualRow, column);
  }

  /**
   * Runs the treegrid command of a <kbd>Ctrl</kbd>/<kbd>Cmd</kbd>+arrow chord, and claims the chord so
   * the grid does not also move the selection.
   *
   * @param {'ArrowLeft'|'ArrowRight'} key The arrow of the pressed chord.
   * @returns {boolean} Always `false`, which stops the other shortcuts bound to the key.
   */
  #runTreeArrowCommand(key: 'ArrowLeft' | 'ArrowRight'): boolean {
    this.#getTreeArrowCommand(key, this.#getFocusedRowHeader(), -1)?.();

    return false;
  }

  /**
   * Returns the text that names a row in an announcement: the text its row header shows, or its
   * 1-based row number when the header shows nothing. No column is guessed to hold a name - the first
   * one may as well be an ID, a price, or a checkbox. The text is read from the rendered header
   * rather than from `rowHeaders`, because a header configured as HTML would otherwise be announced
   * with its markup. A gesture starts on the row or on its header, so that header is rendered whenever
   * the grid shows row headers. The parent of a moved row can be scrolled out of view: its header is then
   * read from the settings, as the text its HTML shows.
   *
   * @param {number} physicalRow Physical row index.
   * @returns {string}
   */
  #getRowLabel(physicalRow: number): string {
    const visualRow = this.hot.toVisualRow(physicalRow);

    if (visualRow === null) {
      return '';
    }

    let rowHeader = this.hot.getCell(visualRow, -1, true)?.querySelector('.rowHeader')?.textContent;

    if (typeof rowHeader !== 'string') {
      rowHeader = this.hot.hasRowHeaders() ? htmlToPlainText(String(this.hot.getRowHeader(visualRow))) : '';
    }

    return rowHeader.trim() === '' ? `${visualRow + 1}` : rowHeader.trim();
  }

  /**
   * Reads where a highlight sits, in the terms the level announcement compares.
   *
   * @param {CellCoords} highlight The active highlight.
   * @returns {HighlightPosition}
   */
  #readHighlightPosition(highlight: CellCoords): HighlightPosition {
    const { row, col } = highlight;
    const physicalRow = row === null || row < 0 ? null : this.hot.toPhysicalRow(row);

    return { physicalRow, isHeader: col === null || col < 0 };
  }

  /**
   * Tells whether a highlight that just changed should announce the level of its row: the grid has
   * ARIA on and listens to the keyboard, the change is not a re-lay of an existing selection, no
   * toggle gesture is announcing already, no collapse is putting a stranded selection back on a
   * parent, and the highlight reached another row or stepped from the
   * row's header into one of its cells. A move between the cells of one row stays silent.
   *
   * @param {HighlightPosition|null} previous Where the highlight sat before.
   * @param {HighlightPosition} current Where it sits now.
   * @returns {boolean}
   */
  #shouldAnnounceRowLevel(previous: HighlightPosition | null, current: HighlightPosition): boolean {
    if (this.#isUserToggleRunning || this.collapsingUI!.isRestoringSelection() ||
        !this.hot.getSettings().ariaTags || !this.hot.isListening() ||
        SILENT_SELECTION_SOURCES.includes(this.hot.selection.getSelectionSource())) {
      return false;
    }

    return previous === null || previous.physicalRow !== current.physicalRow ||
      (previous.isHeader && !current.isHeader);
  }

  /**
   * Returns the level of a row, its position among its siblings, and a parent's state as one phrase
   * ("Level 2, 1 of 3"). It is read when it is used, so a filter or a toggle that changed the numbers
   * is spoken as they are now.
   *
   * @param {number} physicalRow Physical row index.
   * @returns {string|null} The phrase, or `null` when the row is not in the tree.
   */
  #getRowLevelText(physicalRow: number): string | null {
    const treePosition = this.dataManager!.getRowTreePosition(physicalRow);

    if (!treePosition) {
      return null;
    }

    let phrase = NESTED_ROWS_ANNOUNCEMENT_LEVEL;

    if (this.dataManager!.isParent(physicalRow)) {
      phrase = this.collapsingUI!.areChildrenCollapsed(physicalRow) ?
        NESTED_ROWS_ANNOUNCEMENT_LEVEL_COLLAPSED : NESTED_ROWS_ANNOUNCEMENT_LEVEL_EXPANDED;
    }

    return String(this.hot.getTranslatedPhrase(phrase, { ...treePosition }) ?? '');
  }

  /**
   * Tells a screen reader the level of a row, its position among its siblings, and a parent's state.
   * Screen readers do not read `aria-level`, `aria-posinset` and `aria-setsize` off the row while the
   * focus is on one of its cells, so the same values are given to the cell the highlight reached, as
   * part of its description. A polite live region message made the same moment replaced the
   * announcement of the cell on VoiceOver, and the user heard the level and not the cell. A row
   * header has no description, so a highlight on one, or a row selected by its header, still gets the
   * message.
   *
   * @param {number} physicalRow Physical row index.
   * @param {CellCoords} highlight The active highlight, which sits on a cell or on a row header.
   */
  #announceRowLevel(physicalRow: number, highlight: CellCoords): void {
    const text = this.#getRowLevelText(physicalRow);

    if (!text) {
      return;
    }

    // A row selected by its header highlights a cell, but the press went to the header, so no cell holds
    // the focus and there is no description to wait for.
    if (highlight.col === null || highlight.col < 0 || this.hot.selection.isSelectedByRowHeader()) {
      announce(text, 'polite');

      return;
    }

    const physicalColumn = this.hot.toPhysicalColumn(highlight.col);

    if (physicalColumn !== null) {
      this.#levelCell = { physicalRow, physicalColumn };
      this.#writeLevelDescription(this.#levelCell, text);
    }
  }

  /**
   * Writes the level description onto the elements that show a cell now. A selection change draws with
   * a fast draw, which runs no cell renderer, so the description cannot wait for a paint: the render the
   * selection makes right after this is the one the focus follows, and the description has to be on the
   * cell before that. A cell that is not drawn yet is painted later with the description, by
   * `#onAfterRenderer`. The master table and the overlay that holds the cell, when it has one, are two
   * elements. The copies a frozen corner adds sit under that overlay and are not the focus.
   *
   * @param {LevelCell} cell The cell, by its physical coordinates.
   * @param {string} text The description.
   */
  #writeLevelDescription(cell: LevelCell, text: string): void {
    const visualRow = this.hot.toVisualRow(cell.physicalRow);
    const visualColumn = this.hot.toVisualColumn(cell.physicalColumn);

    if (visualRow === null || visualColumn === null) {
      return;
    }

    const master = this.hot.getCell(visualRow, visualColumn);
    const topmost = this.hot.getCell(visualRow, visualColumn, true);

    [master, topmost === master ? null : topmost].forEach((TD) => {
      if (TD) {
        redescribeRenderedCell(
          this.hot, TD, CELL_DESCRIPTION_RANK.ROW_LEVEL, text, !!this.hot.getSettings().ariaTags,
        );
      }
    });
  }

  /**
   * Takes the level description off the cell it was given to, on every copy of it. A paint adds the
   * description to each copy a frozen corner draws (up to four tables), so the copies are found by the
   * reference they hold and not by the coordinates of the cell.
   */
  #clearLevelDescription(): void {
    const cell = this.#levelCell;

    this.#levelCell = null;

    if (cell !== null) {
      findCellsWithLevelDescription(this.hot).forEach((TD) => {
        redescribeRenderedCell(
          this.hot, TD, CELL_DESCRIPTION_RANK.ROW_LEVEL, null, !!this.hot.getSettings().ariaTags,
        );
      });
    }
  }

  /**
   * Tells whether a highlight sits on the cell that carries the level description.
   *
   * @param {CellCoords|undefined} highlight The active highlight.
   * @returns {boolean}
   */
  #isLevelCell(highlight: CellCoords | undefined): boolean {
    const cell = this.#levelCell;

    return cell !== null && !!highlight && highlight.row !== null && highlight.col !== null &&
      this.hot.toPhysicalRow(highlight.row) === cell.physicalRow &&
      this.hot.toPhysicalColumn(highlight.col) === cell.physicalColumn;
  }

  /**
   * `afterRenderer` hook callback. Adds the level description to the one cell that carries it. It is
   * added while the cell is painted, so the description is part of the cell when the focus lands on it.
   *
   * @param {HTMLTableCellElement} TD The rendered cell element.
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   */
  #onAfterRenderer = (TD: HTMLTableCellElement, row: number, column: number) => {
    const cell = this.#levelCell;

    if (cell !== null && this.hot.toPhysicalRow(row) === cell.physicalRow &&
        this.hot.toPhysicalColumn(column) === cell.physicalColumn) {
      addCellDescriptionPart(TD, CELL_DESCRIPTION_RANK.ROW_LEVEL, this.#getRowLevelText(cell.physicalRow));
    }
  };

  /**
   * `afterSelection` and `afterSelectionFocusSet` hook callback. Records where the highlight sits and
   * describes its cell with the level of its row when it reached another row. A highlight that left the
   * described cell takes the description off it.
   */
  #onHighlightChange = () => {
    const highlight = this.hot.getSelectedRangeActive()?.highlight;
    const previous = this.#lastHighlight;
    const current = highlight ? this.#readHighlightPosition(highlight) : null;

    this.#lastHighlight = current;

    if (!this.#isLevelCell(highlight)) {
      this.#clearLevelDescription();
    }

    if (highlight && current && current.physicalRow !== null && this.#shouldAnnounceRowLevel(previous, current)) {
      this.#announceRowLevel(current.physicalRow, highlight);
    }
  };

  /**
   * `afterDeselect` hook callback. Forgets the highlight, so the next selection announces its row, and
   * takes the description off the cell that carried it.
   */
  #onHighlightDeselect = () => {
    this.#lastHighlight = null;
    this.#clearLevelDescription();
  };

  /**
   * `afterUpdateSettings` hook callback. The treegrid row attributes are written from
   * `afterGetRowHeader`, which stops firing once `rowHeaders` is switched off, so the rows rendered
   * until then are cleared here. Only a call that names `rowHeaders` can switch them off, so any
   * other call skips the walk.
   *
   * @param {object} newSettings The settings object passed to `updateSettings()`.
   */
  #onAfterUpdateSettings = (newSettings: Partial<GridSettings>) => {
    if ('rowHeaders' in newSettings && !this.hot.hasRowHeaders()) {
      this.headersUI!.removeRenderedRowAttributes();
    }
  };

  /**
   * `afterGetRowHeader` hook callback.
   *
   * @param {number} row Row index.
   * @param {HTMLElement} TH Row header element.
   */
  #onAfterGetRowHeader = (row: number, TH: HTMLTableCellElement) => {
    this.headersUI!.appendLevelIndicators(row, TH);
  };

  /**
   * `modifyRowHeaderWidth` hook callback.
   *
   * The indentation this plugin draws needs a floor under the row header width. Another handler may
   * already have answered per row header level - `AutoRowHeaderSize` does - so an array is widened
   * entry by entry rather than being fed to `Math.max`, which would turn it into `NaN`.
   *
   * @param {number|number[]} rowHeaderWidth The initial row header width(s).
   * @returns {number|number[]}
   */
  #onModifyRowHeaderWidth = (rowHeaderWidth: number | number[]) => {
    const minimumWidth = this.headersUI!.rowHeaderWidthCache ?? 0;

    if (Array.isArray(rowHeaderWidth)) {
      // Only the first level. The cached minimum is the room THIS plugin's own header needs for its
      // indentation and its collapse button; the levels after it come from
      // `afterGetRowHeaderRenderers` and draw neither, so raising them to a deep tree's minimum
      // would inflate a narrow numbering column for nothing.
      return rowHeaderWidth.map((levelWidth, headerLevel) => (
        headerLevel === 0 ? Math.max(minimumWidth, levelWidth) : levelWidth
      ));
    }

    return Math.max(minimumWidth, rowHeaderWidth);
  };

  /**
   * `afterSelection` hook callback. A selection the user or the app makes while the collapsed rows
   * stash is open (a removal collapses the parents again a tick later) is theirs, so the rows the
   * stash recorded for the selection are dropped. A re-lay the operation itself makes (`shift`,
   * `refresh`) keeps them.
   */
  #onAfterSelection = () => {
    const source = this.hot.selection.getSelectionSource();

    if (source !== 'shift' && source !== 'refresh') {
      this.collapsingUI?.dropSelectionRecords();
    }
  };

  /**
   * `afterDeselect` hook callback. A drop that repairs a trim (`trim`) or that a structural shift made
   * (`shift`) belongs to the operation: the states the tree passes through can strand a selection
   * whose rows all survive, and the stash puts it back. Any other drop is the user's or the app's,
   * also when a listener of the operation's own hooks makes it, so the selection is not brought back.
   */
  #onAfterDeselect = () => {
    const source = this.hot.selection.getSelectionSource();

    if (source !== 'trim' && source !== 'shift') {
      this.collapsingUI?.dropSelectionRecords();
    }
  };

  /**
   * `afterSelectionFocusSet` and `beforeKeyDown` hook callback. A focus move inside the selection
   * (Enter, Tab) is the user's, so the stash does not put the focus back on the row it recorded.
   * The key press is read as well, because a focus move made while the selection is still in
   * progress (`alter()` leaves it so) fires no `afterSelectionFocusSet`. A key press that starts an
   * operation (the context menu's "Remove row") runs before that operation's stash records anything.
   */
  #onUserSelectionInput = () => {
    this.collapsingUI?.dropSelectionRecords();
  };

  /**
   * `onAfterRemoveRow` hook callback.
   *
   * @param {number} index Removed row.
   * @param {number} amount Amount of removed rows.
   * @param {Array} logicRows An array of the removed physical rows.
   * @param {string} source Source of action.
   */
  #onAfterRemoveRow = (index: number, amount: number, logicRows: unknown[], source: string) => {
    if (source === this.pluginName) {
      return;
    }

    // Collapsing the stashed parents again is part of the removal, and it runs a tick later. The
    // removal's undo step is held open until then; otherwise the collapse records a step of its own,
    // and the first undo expands the parents. During an undo replay the hold keeps it unrecorded.
    const scope = this.hot._getOperationScope();
    const hasStash = (this.collapsingUI!.lastCollapsedRows?.length ?? 0) > 0;
    const hold = hasStash || scope.isSuppressed() ? scope.hold() : null;
    const reapplyStash = () => {
      this.#skipRender = false;
      this.headersUI!.updateRowHeaderWidth();
      this.collapsingUI!.collapsedRowsStash.applyStash();
    };

    this.hot._registerTimeout(() => {
      try {
        if (hold === null) {
          reapplyStash();
        } else {
          hold.resume(reapplyStash);
        }
      } finally {
        hold?.release();
      }
    });
  };

  /**
   * Adds every descendant of the given node, at every depth, to the set of rows to remove.
   *
   * Bounded by the flatten cache, never by the live tree. `getRowIndex()` answers `null` for a row object the
   * cache does not know, and a row the cache does not know has no index to remove. Taking the subtree's SIZE
   * from the live `__children` instead – through `countChildren()`, and adding a contiguous range after the
   * parent – produces indexes past the parent's own subtree whenever the two disagree, and those rows belong
   * to another branch: a child pushed straight into the source data followed by a plain `render()` (nothing on
   * that path re-caches) then deletes a sibling parent and its children outright.
   *
   * @param {object} node The parent node whose descendants are collected.
   * @param {Set} removedRows Accumulator of physical indexes to remove.
   */
  #collectDescendants = (node: RowObject | null | undefined, removedRows: Set<number>) => {
    const children = node?.__children;

    // A truthy non-array `__children` must stop the walk here. `cacheNode()` iterates whatever it is given, so
    // a string is cached as one node per character, and treating those as rows corrupts the data.
    if (!Array.isArray(children)) {
      return;
    }

    children.forEach((child: RowObject) => {
      const childRowIndex = this.dataManager!.getRowIndex(child);

      // Stop at a node the cache does not know, rather than walking past it. `cacheNode()` caches a parent
      // before its children, so in a consistent cache an unknown node has no known descendants and this
      // changes nothing. It matters when the cache and the tree have drifted: a descendant the cache still
      // remembers from an earlier shape would hand back an index that now addresses a different row.
      if (childRowIndex === null) {
        return;
      }

      removedRows.add(childRowIndex);

      this.#collectDescendants(child, removedRows);
    });
  };

  /**
   * Callback for the `beforeRemoveRow` change list of removed physical indexes by reference. Removing a parent
   * node has the effect of removing its whole subtree, at every depth – removing the parent object from the
   * source array takes every descendant with it, so a descendant left out of this list would survive in the
   * index maps as a row with no data behind it.
   *
   * Registered with `orderIndex: -1`, so it runs before every default-order `beforeRemoveRow` listener. A
   * listener that reads the list, or vetoes the removal based on it, has to see the whole subtree. Registration
   * order alone cannot guarantee that: it follows `PLUGIN_PRIORITY`, and it changes when this plugin is enabled
   * at runtime.
   *
   * @param {number} index Visual index of starter row.
   * @param {number} amount Amount of rows to be removed.
   * @param {Array} physicalRows List of physical indexes.
   */
  #onBeforeRemoveRow = (index: number, amount: number, physicalRows: number[]) => {
    const modifiedPhysicalRows = Array.from(physicalRows.reduce((removedRows: Set<number>, physicalIndex: number) => {
      // Purely an optimization – the accumulator is a Set, so re-walking a subtree adds nothing. An ancestor
      // already listed this row, which means its descendants are already collected, and without this a
      // selection spanning a parent and its children walks the same subtree once per row in it.
      if (removedRows.has(physicalIndex)) {
        return removedRows;
      }

      removedRows.add(physicalIndex);

      if (this.dataManager!.isParent(physicalIndex)) {
        this.#collectDescendants(this.dataManager!.getDataObject(physicalIndex), removedRows);
      }

      return removedRows;
    }, new Set<number>()));

    // Modifying hook's argument by the reference.
    physicalRows.length = 0;

    // Never `push(...list)` here: the list now holds one entry per descendant, and a spread that wide
    // overflows the call stack (measured between 80k and 130k rows).
    modifiedPhysicalRows.forEach((physicalIndex) => {
      physicalRows.push(physicalIndex);
    });
  };

  /**
   * `beforeAddChild` hook callback.
   */
  #onBeforeAddChild = () => {
    this.collapsingUI!.collapsedRowsStash.stash();
  };

  /**
   * `afterAddChild` hook callback.
   *
   * @param {object} parent Parent element.
   * @param {object} element New child element.
   */
  #onAfterAddChild = (parent: RowObject, element: RowObject | undefined) => {
    const newChildRowIndex = this.dataManager!.getRowIndex(element);

    if (newChildRowIndex !== null) {
      this.collapsingUI!.collapsedRowsStash.shiftStash(newChildRowIndex);
    }

    this.collapsingUI!.collapsedRowsStash.applyStash();

    this.headersUI!.updateRowHeaderWidth(undefined);
  };

  /**
   * `beforeDetachChild` hook callback.
   */
  #onBeforeDetachChild = () => {
    this.collapsingUI!.collapsedRowsStash.stash();
  };

  /**
   * `afterDetachChild` hook callback.
   *
   * @param {object} parent Parent element.
   * @param {object} element New child element.
   * @param {number} finalElementRowIndex The final row index of the detached element.
   */
  #onAfterDetachChild = (parent: Record<string, unknown>, element: Record<string, unknown>,
                         finalElementRowIndex: number) => {
    this.collapsingUI!.collapsedRowsStash.shiftStash(finalElementRowIndex, null, -1);
    this.collapsingUI!.collapsedRowsStash.applyStash();

    this.headersUI!.updateRowHeaderWidth(undefined);
  };

  /**
   * Checks whether the last row of the flattened tree is the provided row or one of its descendants,
   * which is when a sibling appended after it lands at the end of the flattened tree.
   *
   * @param {object} rowObject The row object to check.
   * @returns {boolean}
   */
  #endsWithSubtreeOf(rowObject: RowObject): boolean {
    let node: RowObject | null | undefined = this.dataManager!.getDataObject(this.dataManager!.countAllRows() - 1);

    while (node) {
      if (node === rowObject) {
        return true;
      }

      node = this.dataManager!.getRowParent(node);
    }

    return false;
  }

  /**
   * Returns the row object an insert is anchored on, or `null` for an insert that names no row.
   *
   * Two inserts name a row: one with a row index, and the fill handle's, which appends past the
   * last row while it continues the rows the user drags from, so it is anchored on the last row the
   * user sees. That is the last RENDERED row, not `countRows() - 1`: HiddenRows keeps a hidden row in
   * the visual space, so the last visual row can be one the user cannot see. The fill handle passes
   * no index on purpose: an explicit one would make the Core move the last row's index map values (a
   * hidden row, a manual height) onto the new row. Any other insert with no row index
   * (`minSpareRows`, `minRows`, a paste or an edit past the last row, `alter('insert_row_below')`)
   * keeps appending a top-level row. The plugin's own hand-built inserts never reach the Core splice.
   *
   * @param {number} index The visual index of the row the insert is anchored on.
   * @param {string} [source] The source of the call.
   * @returns {object|null}
   */
  #findInsertAnchor(index: number, source?: string): RowObject | null {
    if (typeof source === 'string' && source.startsWith('NestedRows.')) {
      return null;
    }

    let anchorRow: number | null = null;

    if (Number.isInteger(index) && index >= 0 && index < this.hot.countRows()) {
      anchorRow = index;

    } else if (source === AUTOFILL_INSERT_SOURCE) {
      const renderableRows = this.hot.rowIndexMapper.getRenderableIndexesLength();

      anchorRow = renderableRows > 0 ? this.hot.rowIndexMapper.getVisualFromRenderableIndex(renderableRows - 1) : null;
    }

    const physicalRow = anchorRow === null ? null : this.hot.toPhysicalRow(anchorRow);

    return physicalRow === null ? null : (this.dataManager!.getDataObject(physicalRow) ?? null);
  }

  /**
   * `beforeCreateRow` hook callback. Records the row an insert is anchored on (see
   * `#findInsertAnchor()`), so that `onBeforeDataSplice()` can tell "below the last row" from a
   * plain append. Every Core insert runs this hook before it splices, and the anchor is replaced on
   * every call, so the anchor of an insert a listener vetoed never reaches the next one.
   *
   * @param {number} index The visual index of the row the insert is anchored on.
   * @param {number} amount The number of rows to insert.
   * @param {string} [source] The source of the call.
   */
  #onBeforeCreateRow = (index: number, amount: number, source?: string) => {
    this.#insertAnchor = this.#findInsertAnchor(index, source);
  };

  /**
   * `afterCreateRow` hook callback.
   */
  #onAfterCreateRow = () => {
    this.dataManager!.rewriteCache();
  };

  /**
   * `beforeViewRender` hook callback.
   *
   * @param {boolean} force Indicates if the render call was triggered by a change of settings or data.
   * @param {object} skipRender An object, holder for skipRender functionality.
   */
  #onBeforeViewRender = (force: boolean, skipRender: { skipRender: boolean }) => {
    if (this.#skipRender) {
      skipRender.skipRender = true;
    }
  };

  /**
   * Checks the incoming data and turns the plugin off when it cannot work with it.
   *
   * @param {Array} data The source data.
   * @returns {boolean} `true` when the plugin accepts the data.
   */
  #acceptsData(data: unknown[]): boolean {
    if (isValidDataSource(data)) {
      return true;
    }

    error(WRONG_DATA_TYPE_ERROR);

    this.disablePlugin();
    this.#waitForObjectData();

    return false;
  }

  /**
   * Keeps the plugin off until it gets data it can handle. The plugin's own hooks are gone once it is
   * disabled, so the next data load is watched through hooks added on the Handsontable instance.
   * `beforeLoadData` takes `orderIndex: 1` for the same reason the plugin's own listener does: the sheets
   * bar redirects the load at the default order, and the data checked here has to be the redirected one.
   */
  #waitForObjectData() {
    if (this.#waitsForObjectData) {
      return;
    }

    this.#waitsForObjectData = true;
    this.hot.addHook('beforeLoadData', this.#onBeforeLoadDataWhileWaiting, 1);
    this.hot.addHook('beforeUpdateData', this.#onBeforeUpdateDataWhileWaiting);
  }

  /**
   * Stops watching the data loads that `#waitForObjectData()` started watching.
   */
  #stopWaitingForObjectData() {
    if (!this.#waitsForObjectData) {
      return;
    }

    this.#waitsForObjectData = false;
    this.hot.removeHook('beforeLoadData', this.#onBeforeLoadDataWhileWaiting);
    this.hot.removeHook('beforeUpdateData', this.#onBeforeUpdateDataWhileWaiting);
  }

  /**
   * Turns the plugin back on for incoming data it can handle, when the settings still ask for it.
   *
   * @param {Array} data The incoming data.
   * @returns {boolean} `true` when the plugin is on and takes the data.
   */
  #resumeFor(data: unknown[]): boolean {
    if (!isValidDataSource(data)) {
      return false;
    }

    this.#stopWaitingForObjectData();

    if (!this.isEnabled() || this.isHardConflictBlocked()) {
      return false;
    }

    this.enablePlugin();

    return this.enabled;
  }

  /**
   * `beforeLoadData` hook callback, added while the plugin waits for data it can handle.
   *
   * @param {Array} data The source data.
   */
  #onBeforeLoadDataWhileWaiting = (data: unknown[]) => {
    if (this.#resumeFor(data)) {
      this.#onBeforeLoadData(data);
    }
  };

  /**
   * `beforeUpdateData` hook callback, added while the plugin waits for data it can handle.
   *
   * @param {Array} data The source data.
   */
  #onBeforeUpdateDataWhileWaiting = (data: unknown[]) => {
    if (this.#resumeFor(data)) {
      this.#onBeforeUpdateData(data);
    }
  };

  /**
   * Forgets which parents are collapsed, and untrims the rows that collapse had hidden.
   *
   * All three stores are keyed by physical row index, and none of those indexes means anything once
   * the data is replaced: the collapsed-parents list, the trimming map, and the stash an outer
   * operation left open.
   *
   * @param {boolean} untrimRows `true` also clears the trimming map. `loadData()` passes `false`,
   * because `initIndexMappers()` resets every map moments later and doing it twice costs a second
   * row index cache rebuild.
   */
  #clearCollapsedState(untrimRows: boolean) {
    if (!this.collapsingUI) {
      return;
    }

    if (this.collapsingUI.lastCollapsedRows) {
      this.collapsingUI.lastCollapsedRows = [];
    }

    // Nothing is trimmed when no parent is collapsed, and the early return is load-bearing:
    // `core.unit.js` asserts exactly one `cacheUpdated` on init with `nestedRows: true`, and a data
    // load runs on every grid init.
    if (this.collapsingUI.collapsedRows.length === 0) {
      return;
    }

    this.collapsingUI.collapsedRows.length = 0;

    if (untrimRows) {
      this.collapsedRowsMap?.clear();
    }
  }

  /**
   * Translates physical row indexes into tree paths, dropping the rows the current cache does not
   * know about.
   *
   * @param {number[]} rows Physical row indexes.
   * @returns {number[][]}
   */
  #toTreePaths(rows: number[]): number[][] {
    return rows
      .map(row => this.dataManager!.getRowTreePath(row))
      .filter((path): path is number[] => path !== null);
  }

  /**
   * Translates tree paths back into physical row indexes, keeping only the rows that still exist and
   * still have children.
   *
   * Order is left alone. Collapsing changes which rows are trimmed, not their physical indexes, so
   * an ancestor and its descendant can be collapsed in either order for the same result.
   *
   * @param {number[][]} paths Tree paths.
   * @returns {number[]} Physical row indexes.
   */
  #toCollapsibleRows(paths: number[][]): number[] {
    return paths
      .map(path => this.dataManager!.getRowIndexByTreePath(path))
      .filter((row): row is number => row !== null && this.dataManager!.hasChildren(row));
  }

  /**
   * `beforeLoadData` hook callback.
   *
   * `loadData()` resets the rows' states, so the collapsed parents are dropped along with them.
   *
   * @param {Array} data The source data.
   */
  #onBeforeLoadData = (data: unknown[]) => {
    this.#awaitsDataLoad = false;

    if (!this.#acceptsData(data)) {
      return;
    }

    this.#clearCollapsedState(false);

    this.dataManager!.setData(data as RowObject[]);
    this.dataManager!.rewriteCache();
  };

  /**
   * `beforeUpdateData` hook callback.
   *
   * `updateData()` keeps the rows' states, so the collapsed parents have to survive the swap. They
   * cannot be carried over as physical row indexes: those shift as soon as any parent gains or
   * loses a child, and the stale indexes then hide the wrong rows - parent rows included. The
   * parents are remembered as tree paths instead, and collapsed again in `afterUpdateData`, once
   * the index maps have been resized to the new data.
   *
   * @param {Array} data The source data.
   */
  #onBeforeUpdateData = (data: unknown[]) => {
    if (!this.#acceptsData(data)) {
      return;
    }

    const openStash = this.collapsingUI?.lastCollapsedRows;

    this.#collapsedParentPaths = this.#toTreePaths(this.collapsingUI?.getCollapsedParents() ?? []);
    // An outer operation - add child, detach child, remove row, row move - may hold the collapsed
    // state in an open stash instead, having expanded the grid for the duration. That copy has to
    // be re-pointed as well, or `applyStash()` collapses whatever now sits at the old indexes.
    this.#stashedParentPaths = openStash ? this.#toTreePaths(openStash) : null;

    this.#clearCollapsedState(true);

    this.dataManager!.setData(data as RowObject[]);
    this.dataManager!.rewriteCache();
  };

  /**
   * `afterUpdateData` hook callback.
   *
   * Collapses the parents that were collapsed before the update and are still parents in the new
   * data, and re-points an open stash at the same rows. A parent that the new data dropped, or that
   * no longer has children, is simply forgotten.
   */
  #onAfterUpdateData = () => {
    const paths = this.#collapsedParentPaths;
    const stashedPaths = this.#stashedParentPaths;

    this.#collapsedParentPaths = [];
    this.#stashedParentPaths = null;

    if (!this.collapsingUI || !this.dataManager) {
      return;
    }

    if (stashedPaths !== null) {
      this.collapsingUI.lastCollapsedRows = this.#toCollapsibleRows(stashedPaths);
    }

    const parentsToCollapse = this.#toCollapsibleRows(paths);

    if (parentsToCollapse.length === 0) {
      return;
    }

    // Replaying a state the user already chose is not a new action, so the hooks stay silent. The caller paints
    // once this hook returns (`replaceData()` for `updateData()`, `fitGridToSettings()` for `updateSettings()`),
    // so a render here would be a second one.
    this.collapsingUI.toggleCollapsedRows(parentsToCollapse, 'collapse', false, false);

    // The Core clamped the selection before this hook ran, against a grid that was still fully
    // expanded. Trimming does not re-clamp it - `selection.commit()` only follows hidden indexes -
    // so without this the highlight can sit past the last row. It is a part of the data update, so it carries the
    // same source: a keyboard move in progress ends on any other selection.
    this.hot.selection.markSource('updateData');

    try {
      this.hot.selection.refresh();
    } finally {
      this.hot.selection.markEndSource();
    }
  };

  /**
   * Destroys the plugin instance.
   */
  destroy() {
    this.#stopWaitingForObjectData();
    super.destroy();
  }
}
