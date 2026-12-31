import {
  addClass,
  hasClass,
  removeClass,
  setAttribute,
} from '../../helpers/dom/element';
import { A11Y_GRIDCELL } from '../../helpers/a11y';
import { isNumeric, clamp } from '../../helpers/number';
import { toSingleLine } from '../../helpers/templateLiteralTag';
import { isLeftClick, isRightClick, isTouchEvent } from '../../helpers/dom/event';
import { warn } from '../../helpers/console';
import {
  ACTIVE_HEADER_TYPE,
  COLUMN_TYPE,
  HEADER_TYPE,
} from '../../selection';
import { BasePlugin } from '../base';
import { mixin } from '../../helpers/object';
import localHooks from '../../mixins/localHooks';
import StateManager from './stateManager';
import { createColumnVisibilityAdapter } from './stateManager/columnVisibility';
import { createColumnArrangementAdapter } from './stateManager/columnArrangement';
import type { HeaderNodeData } from './stateManager/headersTree';
import type { ColumnDropMode, HeaderVisibility } from './stateManager/utils';
import type CellCoords from '../../3rdparty/walkontable/src/cell/coords';
import type CellRange from '../../3rdparty/walkontable/src/cell/range';
import GhostTable from './utils/ghostTable';
import { resolveRowspanNavigationContextRow } from './utils/navigation';
import { getEndOverlayHeaders } from '../../utils/endOverlayHeaders';
import { FONT_REMEASURE_ORDER_INDEX } from '../../core/fontLoad';
import { LICENSE } from './feature.generated';

/**
 * A single configured nested header. Declares the header label and how it spans and behaves.
 */
export interface NestedHeaderSettings {
  /**
   * The header label.
   */
  label?: string;
  /**
   * The number of columns the header spans.
   */
  colspan?: number;
  /**
   * The number of header rows the header spans.
   */
  rowspan?: number;
  /**
   * CSS class name(s) added to the header element.
   */
  headerClassName?: string;
  /**
   * For a header inside a collapsible group, sets in which collapse state it (and its columns) stays
   * visible: `'collapsed'` (only while collapsed), `'expanded'` (only while expanded), or `'always'`
   * (both states). When omitted, the header defaults to `'expanded'` - hidden when the group collapses.
   * See the `CollapsibleColumns` plugin.
   */
  visibleWhen?: HeaderVisibility;
  /**
   * Controls what a group does when a column move (with the `ManualColumnMove` plugin) drops a foreign
   * column - one belonging to another group - into its span. When `'adopt'` (default), the group stays
   * a single banner and adopts that column as a child. When `'split'`, the group keeps its identity and
   * renders as several same-label banners around the foreign column (it splits). A group always reclaims
   * its own columns moved back into its span, regardless of this setting. Set per group; meaningful only
   * on a header that spans columns.
   */
  columnDropMode?: ColumnDropMode;
  [key: string]: unknown;
}

/**
 * A single cell in the `nestedHeaders` configuration: a plain label or a configured header object.
 */
export type NestedHeader = string | number | NestedHeaderSettings;

export const PLUGIN_KEY = 'nestedHeaders';
export const PLUGIN_PRIORITY = 280;

/**
 * The attributes that give an element inside a header label an accessible name.
 */
const NAMING_ATTRIBUTES = ['alt', 'aria-label', 'aria-labelledby', 'title'];
const NAMING_ATTRIBUTES_SELECTOR = NAMING_ATTRIBUTES.map(name => `[${name}]`).join(', ');

/**
 * Checks whether a rendered header label names its header: it has text, or an element in it that is
 * not hidden from assistive technology carries a non-empty naming attribute (an `<img alt="Q1">`, an
 * icon with an `aria-label`). A label of markup with no name (an `aria-hidden` icon, an `<img>` with no
 * `alt`) names nothing.
 *
 * @param {Element} label The header's `.colHeader` element.
 * @returns {boolean}
 */
function hasLabelName(label: Element): boolean {
  if ((label.textContent ?? '').trim() !== '') {
    return true;
  }

  if (label.childElementCount === 0) {
    return false;
  }

  return Array.from(label.querySelectorAll(NAMING_ATTRIBUTES_SELECTOR)).some(element =>
    !isHiddenWithinLabel(element, label) &&
    NAMING_ATTRIBUTES.some(name => (element.getAttribute(name) ?? '').trim() !== ''));
}

/**
 * Checks whether an element of a header label is hidden from assistive technology by the label's own markup.
 * The walk stops at the label: the header around it can carry `aria-hidden="true"` for a reason of its own
 * (the accessibility tree hides a copy of a header that another table exposes), which says nothing about
 * whether the label names its header.
 *
 * @param {Element} element An element inside the label.
 * @param {Element} label The header's `.colHeader` element.
 * @returns {boolean}
 */
function isHiddenWithinLabel(element: Element, label: Element): boolean {
  for (let node: Element | null = element; node !== null && node !== label; node = node.parentElement) {
    if (node.getAttribute('aria-hidden') === 'true') {
      return true;
    }
  }

  return false;
}

/**
 * The header group membership a column move left behind, as `NestedHeaders#captureState()` records it.
 */
interface MembershipState {
  readonly version: number;
  /**
   * The state manager's config version when the overrides were recorded. Overrides from another
   * `nestedHeaders` configuration name columns and groups of that one.
   */
  readonly configVersion: number;
  readonly overrides: ReadonlyArray<readonly [number, ReadonlyArray<readonly [number, number]>]>;
}

/**
 * The header group membership a column move left behind, as `NestedHeaders#_exportViewState()` returns
 * it: `[physicalColumn, [[headerLevel, ownerIdentity], ...]]` entries.
 */
export type ColumnMembershipViewState = Array<[number, Array<[number, number]>]>;

/**
 * Tells whether a value is a membership state `NestedHeaders#captureState()` recorded.
 *
 * @param {*} value The value to test.
 * @returns {boolean}
 */
function isMembershipState(value: unknown): value is MembershipState {
  return typeof value === 'object' && value !== null &&
    'version' in value && typeof value.version === 'number' &&
    'configVersion' in value && typeof value.configVersion === 'number' &&
    'overrides' in value && Array.isArray(value.overrides);
}

/**
 * @plugin NestedHeaders
 * @class NestedHeaders
 *
 * @description
 * The plugin allows to create a nested header structure, using the HTML's colspan and rowspan attributes.
 *
 * To make any header wider (covering multiple table columns), it's corresponding configuration array element should be
 * provided as an object with `label` and `colspan` properties. The `label` property defines the header's label,
 * while the `colspan` property defines a number of columns that the header should cover.
 *
 * To make any header taller (covering multiple header rows), provide a `rowspan` property that defines the number
 * of header rows that the header should span. Cells covered by a rowspan can use an empty string `''` in the
 * corresponding positions in the lower header rows, but those placeholders are optional.
 *
 * You can also set custom class names to any of the headers by providing the `headerClassName` property.
 *
 * __Note__ that the plugin supports a *nested* structure, which means, any header cannot be wider than it's "parent". In
 * other words, headers cannot overlap each other.
 * @example
 *
 * ::: only-for javascript
 * ```js
 * const container = document.getElementById('example');
 * const hot = new Handsontable(container, {
 *   data: getData(),
 *   nestedHeaders: [
 *     ['A', {label: 'B', colspan: 8, headerClassName: 'htRight'}, 'C'],
 *     ['D', {label: 'E', colspan: 4}, {label: 'F', colspan: 4}, 'G'],
 *     ['H', {label: 'I', colspan: 2}, {label: 'J', colspan: 2}, {label: 'K', colspan: 2}, {label: 'L', colspan: 2}, 'M'],
 *     ['N', 'O', 'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W']
 *  ],
 * ```
 * :::
 *
 * ::: only-for react
 * ```jsx
 * <HotTable
 *   data={getData()}
 *   nestedHeaders={[
 *     ['A', {label: 'B', colspan: 8, headerClassName: 'htRight'}, 'C'],
 *     ['D', {label: 'E', colspan: 4}, {label: 'F', colspan: 4}, 'G'],
 *     ['H', {label: 'I', colspan: 2}, {label: 'J', colspan: 2}, {label: 'K', colspan: 2}, {label: 'L', colspan: 2}, 'M'],
 *     ['N', 'O', 'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W']
 *  ]}
 * />
 * ```
 * :::
 *
 * ::: only-for angular
 * ```ts
 * settings = {
 *   data: getData(),
 *   nestedHeaders: [
 *     ["A", { label: "B", colspan: 8, headerClassName: "htRight" }, "C"],
 *     ["D", { label: "E", colspan: 4 }, { label: "F", colspan: 4 }, "G"],
 *     [
 *       "H",
 *       { label: "I", colspan: 2 },
 *       { label: "J", colspan: 2 },
 *       { label: "K", colspan: 2 },
 *       { label: "L", colspan: 2 },
 *       "M",
 *     ],
 *     ["N", "O", "P", "Q", "R", "S", "T", "U", "V", "W"],
 *   ],
 * };
 * ```
 *
 * ```html
 * <hot-table [settings]="settings"></hot-table>
 * ```
 * :::
 */
export class NestedHeaders extends BasePlugin {
  /**
   * Registers a local hook listener. Provided by the `localHooks` mixin. The plugin runs
   * `afterHeaderStateRebuild` each time it builds the header state from the `nestedHeaders` setting,
   * which resets every flag another plugin wrote into that state (CollapsibleColumns' `collapsible`).
   *
   * @private
   */
  declare addLocalHook: (key: string, callback: Function) => this;
  /**
   * Removes a local hook listener. Provided by the `localHooks` mixin.
   *
   * @private
   */
  declare removeLocalHook: (key: string, callback: Function) => this;
  /**
   * Runs the local hook listeners registered under the given name. Provided by the `localHooks` mixin.
   *
   * @private
   */
  declare runLocalHooks: (key: string, ...args: unknown[]) => void;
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
   * Manages the state tree of nested header spans and their visibility.
   */
  #stateManager = new StateManager();
  /**
   * Set by afterColumnMove when a move runs inside a batched (suspended) index operation. The
   * structure cannot be re-derived there (the mapper's caches are stale until resume), so the rebuild
   * is deferred to the cacheUpdated that fires on resume, where the visual<->physical mapping is fresh.
   */
  #structureRebuildPending = false;
  /**
   * The physical indexes of the columns a move is relocating, captured in `beforeColumnMove` (where
   * the pre-move mapping is fresh). After the move, `#reparentMovedColumns` translates them to their
   * new visual positions and re-parents them into the cohesive group they were dropped inside. Cleared
   * once consumed, or by `afterColumnMove` when the move changed nothing. Null when no move is in flight.
   */
  #movedPhysicalColumns: number[] | null = null;
  /**
   * The column index sequence captured in `beforeColumnMove`, before the move is applied. Compared
   * against the post-move sequence so a move that leaves the order as it is skips re-parenting -
   * recomputing membership there would needlessly drop a column's existing adoption. Null when no move
   * is in flight.
   */
  #preMoveColumnSequence: number[] | null = null;
  /**
   * A copy of the column index sequence the header tree was last derived against. A cache update that
   * leaves the sequence a different permutation of the same columns re-derives the tree, whatever wrote
   * the order: `setIndexesSequence()` (UndoRedo, a ViewState or SheetsBar restore) reports the `'update'`
   * source, not `'move'`. A sequence of another length is an insert or a removal, which
   * `afterCreateCol`/`afterRemoveCol` derive on their own. Null until the first derive, and from
   * `beforeLoadData` until the `afterLoadData` derive: a data load re-initializes the column order, which
   * is not a reorder, and the derive that follows the load covers it.
   */
  #derivedColumnSequence: number[] | null = null;
  /**
   * Handler bound to columnIndexMapper's cacheUpdated local hook. Keeps header colspan state
   * in sync with the current hiding map whenever visibility or column order changes.
   */
  #onColumnIndexMapperCacheUpdated = ({ indexesSequenceChanged, hiddenIndexesChanged }: {
    indexesSequenceChanged: boolean, hiddenIndexesChanged: boolean
  }) => {
    if (!this.enabled) {
      return;
    }

    // A column move changes the visual<->physical mapping without mutating the authored settings, so
    // re-derive the header tree to make the structure (labels and group spans) follow the data; a
    // group whose columns are no longer adjacent renders as multiple same-label banners. A non-batched
    // move carries the 'move' change source on this cache update. A batched / suspended move's cache
    // update fires on resume with the source already cleared, so afterColumnMove flags a pending
    // rebuild for that case. Any other write that leaves a different permutation of the same columns
    // (`setIndexesSequence()`, source 'update') re-derives too. All of them re-derive here, where the
    // mapping is fresh. Insert / remove change the length and rebuild through their own paths
    // (afterCreateCol, afterRemoveCol), which would otherwise be double-processed (e.g. re-applying a
    // collapse twice).
    const isColumnMove = indexesSequenceChanged && this.hot.columnIndexMapper.indexesChangeSource === 'move';
    const isReordered = indexesSequenceChanged && this.#isReorderedSinceDerive();

    if (isColumnMove || isReordered || this.#structureRebuildPending) {
      // Re-parent the moved columns first (cohesive groups adopt/release members), then re-derive so
      // the tree reflects both the new arrangement and the membership changes.
      this.#reparentMovedColumns();
      this.#rebuildState();

      // Only release the captured move state once it has been consumed here. A move that splits a
      // collapsed group makes CollapsibleColumns expand it from its own beforeColumnMove handler; that
      // expansion mutates the hiding map and fires a synchronous cacheUpdated (hiddenIndexesChanged
      // only) before moveIndexes runs. Clearing the capture unconditionally on that intermediate update
      // dropped #movedPhysicalColumns, so the real move's cacheUpdated found nothing to re-parent.
      this.#structureRebuildPending = false;
      this.#movedPhysicalColumns = null;
      this.#preMoveColumnSequence = null;
    }

    // syncVisibility must run on every cache update (including a pure column move) so the tree's
    // colspan / isHidden stay aligned with the current visual<->physical mapping (DEV-1717).
    this.#stateManager.syncVisibility(createColumnVisibilityAdapter(this.hot));

    // Rebuilding the ghost table to re-measure widths is expensive (it builds and measures a
    // detached DOM table). Only column visibility changes can alter the measured widths, so skip
    // the rebuild on pure sequence changes (e.g. manualColumnMove) - the widths map is keyed by
    // physical column and a move does not change them.
    if (hiddenIndexesChanged) {
      this.ghostTable.buildWidthsMap();
    }
  };
  /**
   * Handler bound to the afterColumnMove hook. A non-batched move is re-derived directly by
   * #onColumnIndexMapperCacheUpdated (the cache update carries the 'move' source). A batched move's
   * cache update fires on resume with the source already cleared, so flag a pending rebuild here -
   * the resume cache update consumes it once the mapping is fresh.
   */
  #onAfterColumnMove = (movedColumns: number[], finalIndex: number, dropIndex: number | undefined,
                        movePossible: boolean, orderChanged: boolean) => {
    if (!this.enabled) {
      return;
    }

    // A move that leaves the order as it is never reaches the index mapper, so no cache update consumes the
    // capture of `#onBeforeColumnMove`. Release it here, or a later reorder that skips `beforeColumnMove`
    // (`manualColumnFreeze`) would re-parent the stale columns.
    if (orderChanged === false) {
      this.#movedPhysicalColumns = null;
      this.#preMoveColumnSequence = null;
    }

    if (this.hot.columnIndexMapper.isBatched) {
      this.#structureRebuildPending = true;
    }
  };
  /**
   * Handler bound to the beforeColumnMove hook. Captures the moved columns as physical indexes while
   * the pre-move mapping is fresh; `#reparentMovedColumns` consumes them after the move to re-parent
   * each into the cohesive group it lands inside (or standalone).
   *
   * @param {number[]} movedColumns Visual indexes of the columns being moved.
   * @param {number} finalIndex The target visual index (unused).
   * @param {number|undefined} dropIndex The drop visual index (unused).
   * @param {boolean} movePossible Whether the move can be performed.
   */
  #onBeforeColumnMove = (movedColumns: number[], finalIndex: number, dropIndex: number | undefined,
                         movePossible: boolean) => {
    if (this.enabled && movePossible !== false) {
      this.#movedPhysicalColumns = movedColumns.map(visualColumn => this.hot.toPhysicalColumn(visualColumn));
      this.#preMoveColumnSequence = this.hot.columnIndexMapper.getIndexesSequence();
    }
  };
  /**
   * Reports whether the column order is a different permutation of the columns the header tree was last
   * derived against.
   *
   * @returns {boolean}
   */
  #isReorderedSinceDerive(): boolean {
    const derived = this.#derivedColumnSequence;
    const sequence = this.hot.columnIndexMapper.getIndexesSequence();

    return derived !== null && derived.length === sequence.length &&
      derived.some((physicalColumn, index) => physicalColumn !== sequence[index]);
  }

  /**
   * Remembers the column order the header tree has just been derived against.
   */
  #markDerived(): void {
    this.#derivedColumnSequence = this.hot.columnIndexMapper.getIndexesSequence().slice();
  }

  /**
   * Re-derives the header tree for the current column order and remembers that order.
   */
  #rebuildState(): void {
    this.#stateManager.rebuildState();
    this.#markDerived();
  }

  /**
   * Re-parents the columns captured by `#onBeforeColumnMove` after the move completes. Translates the
   * stored physical indexes to their new visual positions (the mapping is fresh by the time this runs)
   * and hands them to the state manager, which records the membership overrides the derive needs to
   * keep `columnDropMode: 'adopt'` groups cohesive.
   */
  #reparentMovedColumns() {
    const movedPhysicalColumns = this.#movedPhysicalColumns;
    const previous = this.#preMoveColumnSequence;

    if (movedPhysicalColumns === null || previous === null) {
      return;
    }

    // A cache update that leaves the column order unchanged must not re-parent: recomputing membership
    // for the captured columns would drop a prior adoption and split the group. A no-op move (e.g.
    // clicking a selected group header) no longer reaches this point, since it skips the index mapper.
    // Only re-parent when the order actually changed.
    const sequence = this.hot.columnIndexMapper.getIndexesSequence();

    if (previous.length === sequence.length &&
        previous.every((physicalColumn, index) => physicalColumn === sequence[index])) {
      return;
    }

    // The capture is only valid for the move that produced this cache update. A hard-vetoed move
    // (a beforeColumnMove handler returning false) leaves the capture set with no move performed, and
    // a later 'move' cache update from another path (e.g. manualColumnFreeze calling moveIndexes
    // directly, which skips beforeColumnMove) would then re-parent the stale columns. moveIndexes
    // rebuilds the sequence as the non-moved columns in their original order with the moved columns
    // reinserted, so removing the captured columns from both sequences must leave identical residuals.
    // When they differ, this update came from a different reordering - skip rather than misapply it.
    if (!this.#capturedMoveExplainsReorder(movedPhysicalColumns, previous, sequence)) {
      return;
    }

    const movedVisualColumns: number[] = [];

    movedPhysicalColumns.forEach((physicalColumn) => {
      const visualColumn = this.hot.columnIndexMapper.getVisualFromPhysicalIndex(physicalColumn);

      if (visualColumn !== null) {
        movedVisualColumns.push(visualColumn);
      }
    });

    this.#stateManager.reparentColumns(movedVisualColumns);
  }
  /**
   * Reports whether the captured moved columns account for the whole reordering between the pre-move
   * and current physical index sequences. Removing those columns from both sequences must leave
   * identical residuals, which holds by construction for any single `moveIndexes` call and fails when
   * the cache update came from an unrelated reordering consuming a stale capture.
   *
   * @param {number[]} movedPhysicalColumns The physical indexes captured before the move.
   * @param {number[]} previousSequence The physical index sequence captured before the move.
   * @param {number[]} currentSequence The physical index sequence after the move.
   * @returns {boolean} `true` when the captured columns explain the observed reordering.
   */
  #capturedMoveExplainsReorder(movedPhysicalColumns: number[], previousSequence: number[],
                               currentSequence: number[]): boolean {
    const movedSet = new Set(movedPhysicalColumns);
    const residualBefore = previousSequence.filter(physicalColumn => !movedSet.has(physicalColumn));
    const residualAfter = currentSequence.filter(physicalColumn => !movedSet.has(physicalColumn));

    return residualBefore.length === residualAfter.length &&
      residualBefore.every((physicalColumn, index) => physicalColumn === residualAfter[index]);
  }
  /**
   * Stores the initial focus coordinates before a column header click initiates a range selection.
   */
  #focusInitialCoords: { row: number, col: number, clone: () => CellCoords } | null = null;
  /**
   * Indicates whether a column selection drag triggered by a nested header click is currently in progress.
   */
  #isColumnsSelectionInProgress = false;
  /**
   * The selection layer present when the pointer went down. An earlier hook can replace that layer
   * before `afterOnCellMouseDown` (a Ctrl click on a sortable header does). The same object means
   * the layer was already there, so the click adds a layer. Coordinates alone cannot tell that
   * apart from a rewrite of the same columns.
   */
  #selectionLayerAtPress: CellRange | null = null;
  /**
   * Holds the columns to be selected when the pointer moves over a nested header during a drag. The selection
   * is applied in the `afterOnCellMouseOver` hook so that it stays gated by `stopImmediatePropagation` called
   * in a `beforeOnCellMouseOver` listener - mirroring how the mouse-down path applies its selection in
   * `afterOnCellMouseDown`. Reset on every `beforeOnCellMouseOver` to avoid applying a stale range.
   */
  #columnsToSelectOnMouseOver: [number, number, number] | null = null;
  /**
   * Keeps the last highlight position made by column selection. The coords are necessary to scroll
   * the viewport to the correct position when the nested header is clicked when the `navigableHeaders`
   * option is disabled.
   */
  #recentlyHighlightCoords: { row: number | null, col: number | null } | null = null;
  /**
   * Stores the header row level used as context for horizontal navigation when entering
   * and leaving rowspanned headers.
   */
  #rowspanHeaderNavigationContextRow: number | null = null;
  /**
   * Stores the expected next highlight coordinates after keyboard navigation. If the next
   * keyboard move starts from different coordinates, the horizontal navigation context
   * is considered stale and should be reset.
   */
  #expectedNextKeyboardHighlightCoords: { row: number; col: number } | null = null;
  /**
   * Determines if the widths map should be updated.
   */
  #updateWidthsMap = false;
  /**
   * Custom helper for getting widths of the nested headers.
   */
  // @TODO This should be changed after refactor handsontable/utils/ghostTable.
  ghostTable = new GhostTable({
    hot: this.hot,
    headersStateManager: this.#stateManager,
  });
  /**
   * The flag which determines that the nested header settings contains overlapping headers
   * configuration.
   */
  detectedOverlappedHeaders = false;
  /**
   * Determines if the current nested headers state contains headers with `rowspan`.
   */
  #hasRowspanHeaders = false;
  /**
   * `true` from an enable or update until the header state is built. A data load builds it at once, so the
   * ready step of a call whose load already built it builds nothing.
   */
  #stateOwed = false;

  /**
   * Returns whether the plugin is enabled based on the presence of the `nestedHeaders` settings key.
   */
  isEnabled(): boolean {
    return !!this.hot.getSettings()[PLUGIN_KEY];
  }

  /**
   * Enables the plugin by registering all required hooks and initializing the header state.
   */
  enablePlugin() {
    if (this.enabled) {
      return;
    }

    const { nestedHeaders } = this.hot.getSettings();

    if (!Array.isArray(nestedHeaders) || !Array.isArray(nestedHeaders[0])) {
      warn(toSingleLine`Your Nested Headers plugin configuration is invalid. The settings has to be\x20
                        passed as an array of arrays e.q. [['A1', { label: 'A2', colspan: 2 }]]`);
    }

    this.addHook('beforeLoadData', this.#onBeforeLoadData);
    this.addHook('afterLoadData', this.#onAfterLoadData);
    this.addHook('afterCreateCol', this.#onAfterCreateCol);
    this.addHook('afterRemoveCol', this.#onAfterRemoveCol);
    this.addHook('beforeColumnMove', this.#onBeforeColumnMove);
    this.addHook('afterColumnMove', this.#onAfterColumnMove);
    this.addHook('beforeOnCellMouseDown', this.#onBeforeOnCellMouseDown);
    this.addHook('afterOnCellMouseDown', this.#onAfterOnCellMouseDown);
    this.addHook('beforeOnCellMouseOver', this.#onBeforeOnCellMouseOver);
    this.addHook('afterOnCellMouseOver', this.#onAfterOnCellMouseOver);
    this.addHook('beforeOnCellMouseUp', this.#onBeforeOnCellMouseUp);
    this.addHook('beforeSelectionHighlightSet', this.#onBeforeSelectionHighlightSet);
    this.addHook('modifyTransformStart', this.#onModifyTransformStart);
    this.addHook('afterSelection', this.#updateFocusHighlightPosition);
    this.addHook('afterSelectionFocusSet', this.#updateFocusHighlightPosition);
    this.addHook('beforeViewportScrollHorizontally', this.#onBeforeViewportScrollHorizontally);
    this.addHook('afterGetColumnHeaderRenderers', this.#onAfterGetColumnHeaderRenderers);
    this.addHook('modifyColWidth', this.#onModifyColWidth);
    this.addHook('modifyColumnHeaderHeight', this.#onModifyColumnHeaderHeight);
    this.addHook('modifyColumnHeaderValue', this.#onModifyColumnHeaderValue);
    this.addHook('beforeHighlightingColumnHeader', this.#onBeforeHighlightingColumnHeader);
    this.addHook('beforeCopy', this.#onBeforeCopy);
    this.addHook('beforeSelectColumns', this.#onBeforeSelectColumns);
    this.addHook('beforeViewRender', this.#onBeforeViewRender);
    this.addHook('afterFontsLoad', this.#onAfterFontsLoad, FONT_REMEASURE_ORDER_INDEX);
    this.addHook('afterViewportColumnCalculatorOverride', this.#onAfterViewportColumnCalculatorOverride);
    this.addHook('modifyFocusedElement', this.#onModifyFocusedElement);
    // Sync the header tree's hidden state from the hiding map *before* the focus highlight is
    // repositioned, so #updateFocusHighlightPosition reads up-to-date colspan / isHidden values.
    this.hot.columnIndexMapper.addLocalHook('cacheUpdated', this.#onColumnIndexMapperCacheUpdated);
    this.hot.columnIndexMapper.addLocalHook('cacheUpdated', this.#updateFocusHighlightPosition);
    this.hot.rowIndexMapper.addLocalHook('cacheUpdated', this.#updateFocusHighlightPosition);

    this.#stateOwed = true;
    super.enablePlugin();
  }

  /**
   * Updates the plugin state when Handsontable settings change, rebuilding the header tree and refreshing column widths.
   * The rebuild runs in the plugin's ready step, once the call returns and the data is loaded.
   */
  updatePlugin() {
    this.#stateOwed = true;
    super.updatePlugin();
  }

  /**
   * Builds the header tree after an enable or update, unless the call's data load built it already. Core runs it
   * once after each enable or update, when the data is loaded.
   *
   * @private
   */
  onGridReady() {
    if (this.#stateOwed) {
      this.#buildHeaderState();
    }

    // The grid's single accessibility tree asks where a header starts, to expose a group that crosses a
    // freeze line once. Through the view, not a hook, so no hook listener runs for every header cell.
    this.hot.view.setColumnHeaderStartResolver(this.#resolveHeaderStart);
  }

  /**
   * Answers which visual column the header over a visual column starts in, on one header level.
   *
   * @param {number} headerLevel The header level (`0` is the farthest from the cells).
   * @param {number} visualColumn The visual column.
   * @returns {number}
   */
  #resolveHeaderStart = (headerLevel: number, visualColumn: number): number =>
    this.#stateManager.findLeftMostColumnIndex(headerLevel, visualColumn);

  /**
   * Builds the header tree from the `nestedHeaders` setting against the loaded columns, and marks the column widths
   * for a rebuild.
   */
  #buildHeaderState() {
    const { nestedHeaders } = this.hot.getSettings();

    this.#stateOwed = false;
    this.#rowspanHeaderNavigationContextRow = null;
    this.#expectedNextKeyboardHighlightCoords = null;
    this.#stateManager.setColumnsLimit(this.hot.countCols());
    // Derive the header structure against the live column arrangement so it follows column moves.
    this.#stateManager.setColumnArrangement(createColumnArrangementAdapter(this.hot));

    if (Array.isArray(nestedHeaders)) {
      this.detectedOverlappedHeaders = this.#stateManager.setState(nestedHeaders);
      this.#markDerived();
    }

    this.#hasRowspanHeaders = this.#stateManager
      .mapNodes(({ origRowspan }: { origRowspan: number }) => (origRowspan > 1 ? true : undefined))
      .length > 0;

    if (this.#hasRowspanHeaders) {
      addClass(this.hot.rootElement, 'htHasRowspanHeaders');
    } else {
      removeClass(this.hot.rootElement, 'htHasRowspanHeaders');
    }

    if (this.detectedOverlappedHeaders) {
      warn(toSingleLine`Your Nested Headers plugin setup contains overlapping headers. This kind of configuration\x20
                        is currently not supported.`);
    }

    // Derive tree colspan / isHidden state from the current hiding map. This covers columns
    // that were already hidden before the plugin initialized (e.g. HiddenColumns configured
    // together with nestedHeaders). Future changes are handled by #onColumnIndexMapperCacheUpdated.
    this.#stateManager.syncVisibility(createColumnVisibilityAdapter(this.hot));

    this.#updateWidthsMap = true;

    if (Array.isArray(nestedHeaders)) {
      this.runLocalHooks('afterHeaderStateRebuild');
    }
  }

  /**
   * Disables the plugin by removing all registered hooks, clearing header state, and resetting visual indicators.
   */
  disablePlugin() {
    this.hot.rowIndexMapper
      .removeLocalHook('cacheUpdated', this.#updateFocusHighlightPosition);
    this.hot.columnIndexMapper
      .removeLocalHook('cacheUpdated', this.#updateFocusHighlightPosition);
    this.hot.columnIndexMapper
      .removeLocalHook('cacheUpdated', this.#onColumnIndexMapperCacheUpdated);

    this.clearColspans();
    // The view does not exist yet when a plugin is turned off during the first settings pass.
    this.hot.view?.setColumnHeaderStartResolver(null);
    this.#stateManager.clear();
    this.#derivedColumnSequence = null;
    this.#rowspanHeaderNavigationContextRow = null;
    this.#expectedNextKeyboardHighlightCoords = null;
    this.#selectionLayerAtPress = null;
    removeClass(this.hot.rootElement, 'htHasRowspanHeaders');
    this.ghostTable.clear();

    super.disablePlugin();
  }

  /**
   * Returns the header group membership column moves recorded, for UndoRedo. When it did not change
   * since the previous capture, the previous state itself is returned.
   *
   * @private
   * @param {*} previous The value the previous capture returned.
   * @returns {object}
   */
  captureState(previous: unknown): unknown {
    const version = this.#stateManager.getMembershipOverridesVersion();

    if (isMembershipState(previous) && previous.version === version) {
      return previous;
    }

    return {
      version,
      configVersion: this.#stateManager.getConfigVersion(),
      overrides: this.#stateManager.exportMembershipOverrides(),
    };
  }

  /**
   * The group membership changes only with a column move, insertion or removal, or a new
   * `nestedHeaders` configuration. The UndoRedo check of a `columns` settings update drops a step
   * that moved, inserted or removed columns on its own, and a configuration names headers, not
   * fields – so the membership itself never makes a step unsafe to undo.
   *
   * @private
   * @returns {number[]}
   */
  getStateColumns(): readonly number[] {
    return [];
  }

  /**
   * Puts back the header group membership a `captureState()` call recorded and derives the headers
   * from it. The column order is already restored by then. Overrides recorded under another
   * `nestedHeaders` configuration are not put back, but the headers are still derived again, for
   * the restored column order.
   *
   * @private
   * @param {*} state The recorded state.
   */
  restoreState(state: unknown): void {
    if (!isMembershipState(state)) {
      return;
    }

    if (state.configVersion === this.#stateManager.getConfigVersion()) {
      this.#stateManager.importMembershipOverrides(state.overrides);
    }

    this.#rebuildState();
    this.#stateManager.syncVisibility(createColumnVisibilityAdapter(this.hot));
  }

  /**
   * Returns the header group membership column moves recorded, for the sheets bar to keep with a sheet's
   * column order. `null` when the plugin is off.
   *
   * @private
   * @returns {Array|null} The overrides, as `[physicalColumn, [[headerLevel, ownerIdentity], ...]]` entries.
   */
  _exportViewState(): ColumnMembershipViewState | null {
    if (!this.enabled) {
      return null;
    }

    return this.#stateManager.exportMembershipOverrides();
  }

  /**
   * Puts back the header group membership {@link NestedHeaders#_exportViewState} returned, or clears it
   * for `null`, and derives the headers from it when it changed. Hook-silent: the sheets bar calls it on a
   * switch, after the sheet's column order is written back, so the derive sees both. A column past the
   * end of the data is dropped.
   *
   * @private
   * @param {Array|null} state The overrides, as `[physicalColumn, [[headerLevel, ownerIdentity], ...]]` entries.
   */
  _importViewState(state: ColumnMembershipViewState | null): void {
    if (!this.enabled) {
      return;
    }

    const columnsCount = this.hot.columnIndexMapper.getNumberOfIndexes();
    const overrides = (state ?? []).filter(([physicalColumn]) => physicalColumn < columnsCount);

    if (JSON.stringify(overrides) === JSON.stringify(this.#stateManager.exportMembershipOverrides())) {
      return;
    }

    this.#stateManager.importMembershipOverrides(overrides);
    this.#rebuildState();
    this.#stateManager.syncVisibility(createColumnVisibilityAdapter(this.hot));
  }

  /**
   * Returns the internal state manager that tracks the nested header spans and their layout configuration.
   */
  getStateManager() {
    return this.#stateManager;
  }

  /**
   * Returns the number of nested header rows currently configured in the plugin.
   */
  getLayersCount() {
    return this.#stateManager.getLayersCount();
  }

  /**
   * Returns the header settings node for the specified header level and column index.
   */
  getHeaderSettings(headerLevel: number, columnIndex: number) {
    return this.#stateManager.getHeaderSettings(headerLevel, columnIndex);
  }

  /**
   * Removes all colspan and rowspan attributes from the rendered header cells in all overlays.
   */
  clearColspans() {
    if (!this.hot.view) {
      return;
    }

    const { _wt: wt } = this.hot.view;
    const headerLevels = (wt.getSetting('columnHeaders') as unknown[]).length;
    const mainHeaders = wt.wtTable.THEAD;
    const topHeaders = wt.wtOverlays.topOverlay.clone?.wtTable.THEAD;
    const topLeftCornerHeaders = wt.wtOverlays.topInlineStartCornerOverlay?.clone?.wtTable.THEAD ?? null;

    if (!mainHeaders || !topHeaders) {
      return;
    }

    for (let i = 0; i < headerLevels; i++) {
      const masterLevel = mainHeaders.childNodes[i];

      if (!masterLevel) {
        break;
      }

      const topLevel = topHeaders.childNodes[i];
      const topLeftCornerLevel = topLeftCornerHeaders ? topLeftCornerHeaders.childNodes[i] : null;

      for (let j = 0, masterNodes = masterLevel.childNodes.length; j < masterNodes; j++) {
        const masterChild = masterLevel.childNodes[j] as HTMLElement;

        masterChild.removeAttribute('colspan');
        masterChild.removeAttribute('rowspan');
        masterChild.style.display = '';
        removeClass(masterChild, 'hiddenHeader');

        if (topLevel && topLevel.childNodes[j]) {
          const topChild = topLevel.childNodes[j] as HTMLElement;

          topChild.removeAttribute('colspan');
          topChild.removeAttribute('rowspan');
          topChild.style.display = '';
          removeClass(topChild, 'hiddenHeader');
        }

        if (topLeftCornerHeaders && topLeftCornerLevel && topLeftCornerLevel.childNodes[j]) {
          const cornerChild = topLeftCornerLevel.childNodes[j] as HTMLElement;

          cornerChild.removeAttribute('colspan');
          cornerChild.removeAttribute('rowspan');
          cornerChild.style.display = '';
          removeClass(cornerChild, 'hiddenHeader');
        }
      }

      // The inline-end clones render only the last columns, so their cells do not line up with the
      // master's by position and are cleared on their own.
      getEndOverlayHeaders(this.hot).forEach((endHeaders) => {
        const endLevel = endHeaders.childNodes[i];

        endLevel?.childNodes.forEach((endChild) => {
          (endChild as HTMLElement).removeAttribute('colspan');
          (endChild as HTMLElement).removeAttribute('rowspan');
          (endChild as HTMLElement).style.display = '';
          removeClass(endChild as HTMLElement, 'hiddenHeader');
        });
      });
    }
  }

  /**
   * Creates and returns a header renderer function for the specified header layer level.
   */
  headerRendererFactory(headerLevel: number) {
    const fixedColumnsStart = this.hot.view._wt.getSetting('fixedColumnsStart') as number;
    const fixedColumnsEnd = (this.hot.view._wt.getSetting('fixedColumnsEnd') as number | undefined) ?? 0;
    const totalColumns = this.hot.view._wt.getSetting('totalColumns') as number;
    const firstEndColumn = fixedColumnsEnd > 0 ? totalColumns - fixedColumnsEnd : Infinity;

    return (renderedColumnIndex: number, TH: HTMLTableCellElement) => {
      const { columnIndexMapper } = this.hot;

      let visualColumnIndex = columnIndexMapper.getVisualFromRenderableIndex(renderedColumnIndex);

      if (visualColumnIndex === null) {
        visualColumnIndex = renderedColumnIndex;
      }

      TH.removeAttribute('colspan');
      TH.removeAttribute('rowspan');
      TH.style.display = '';
      removeClass(TH, 'hiddenHeader');
      removeClass(TH, 'hiddenHeaderText');
      removeClass(TH, 'htRowspanHeader');
      removeClass(TH, 'htRowspanBottomLevel');

      let groupOriginColumn = visualColumnIndex;
      const rendererHeaderSettings: Partial<HeaderNodeData> =
        this.#stateManager.getHeaderSettings(headerLevel, visualColumnIndex) ?? {};
      const {
        colspan,
        isHidden,
        isPlaceholder,
        isRowspanPlaceholder,
      } = rendererHeaderSettings;
      // The settings the cell is drawn from: its own, or the origin group's for an end continuation cell.
      let groupSettings = rendererHeaderSettings;
      let isEndContinuation = false;

      if (isRowspanPlaceholder) {
        addClass(TH, 'hiddenHeader');
        TH.style.display = 'none';

      } else if (isPlaceholder || isHidden) {
        addClass(TH, 'hiddenHeader');

        // A group that starts before the end band and reaches into it has no header cell of its own on the
        // end clones. The first end column carries the rest of it (mirrors a group that starts in the
        // start band and reaches past it).
        if (isPlaceholder && !isHidden && renderedColumnIndex === firstEndColumn && this.#isEndOverlayHeader(TH)) {
          const continuation = this.#renderEndGroupContinuation(
            TH, headerLevel, visualColumnIndex, renderedColumnIndex
          );

          if (continuation) {
            groupOriginColumn = continuation.originColumn;
            groupSettings = continuation.originSettings;
            isEndContinuation = true;
          }
        }

      } else {
        this.#applyColspan(TH, colspan, visualColumnIndex, renderedColumnIndex, fixedColumnsStart, firstEndColumn);
        this.#applyRowspan(TH, groupSettings.rowspan, headerLevel);
      }

      // A continuation cell shows the label of the group's origin column, but it is rendered for the column it
      // sits on: `TableView#updateCellHeader` maps the column to a rendered index of the clone, and the origin
      // column is not in the end clone (an update of an existing cell would then draw an empty label).
      this.hot.view.appendColHeader(
        visualColumnIndex,
        TH,
        (_colIndex: number, level: number) => this.getColumnHeaderValue(groupOriginColumn, level),
        headerLevel,
      );

      // The hidden-column indicator added by HiddenColumns must appear only on the header closest
      // to the cells (the one whose bottom edge reaches the last header row). Upper-level headers -
      // group parents, or single-column headers stacked above - would point at an internal or
      // duplicated boundary, so strip the indicator from every header that does not touch the cells.
      const reachesCells = headerLevel + (groupSettings.rowspan ?? 1) === this.getLayersCount();

      if (!reachesCells) {
        removeClass(TH, ['beforeHiddenColumn', 'afterHiddenColumn']);
        this.#markUnlabeledGroupHeader(TH);
      }

      if ((!isPlaceholder && !isHidden && !isRowspanPlaceholder) || isEndContinuation) {
        const { headerClassNames } = groupSettings;
        const innerHeaderDiv = TH.querySelector('div.relative') as HTMLElement;

        if (innerHeaderDiv && headerClassNames && headerClassNames.length > 0) {
          removeClass(innerHeaderDiv,
            (this.hot.getColumnMeta(visualColumnIndex).headerClassName as string | string[] | undefined) ?? []);
          addClass(innerHeaderDiv, headerClassNames);
        }
      }
    };
  }

  /**
   * Turns a header above the bottom header row that shows no label into a plain cell: `role="gridcell"`
   * with no `scope`. Such a header (a group row shorter than the column count leaves one over each column
   * it does not cover) names no column, so as a column header it gives a screen reader an empty name to
   * read for every cell below it. Walkontable writes `role="columnheader"` and `scope` again on every draw
   * before this renderer runs, so a recycled header that gets a label is a column header again.
   *
   * @param {HTMLTableCellElement} TH The header element.
   */
  #markUnlabeledGroupHeader(TH: HTMLTableCellElement) {
    if (!this.hot.getSettings().ariaTags || hasClass(TH, 'hiddenHeader')) {
      return;
    }

    const label = TH.querySelector('.colHeader');

    if (!label || hasLabelName(label)) {
      return;
    }

    setAttribute(TH, [A11Y_GRIDCELL()]);
    TH.removeAttribute('scope');
  }

  /**
   * Checks whether the header cell belongs to one of the clones that render the `fixedColumnsEnd` columns.
   */
  #isEndOverlayHeader(TH: HTMLTableCellElement): boolean {
    return getEndOverlayHeaders(this.hot).some(thead => thead.contains(TH));
  }

  /**
   * Renders the part of a group header that lies in the end band when the group starts before it.
   * Returns the group's origin column and settings, or `undefined` when the cell is not such a continuation.
   */
  #renderEndGroupContinuation(
    TH: HTMLTableCellElement,
    headerLevel: number,
    visualColumnIndex: number,
    renderedColumnIndex: number,
  ): { originColumn: number, originSettings: Partial<HeaderNodeData> } | undefined {
    const { columnIndexMapper } = this.hot;
    const originColumn = this.#stateManager.findLeftMostColumnIndex(headerLevel, visualColumnIndex);

    if (originColumn === visualColumnIndex) {
      return undefined;
    }

    const originSettings: Partial<HeaderNodeData> =
      this.#stateManager.getHeaderSettings(headerLevel, originColumn) ?? {};
    const originRendered = columnIndexMapper.getRenderableFromVisualIndex(originColumn);

    if (originRendered === null || !originSettings.colspan || originSettings.isHidden) {
      return undefined;
    }

    const rest = originRendered + originSettings.colspan - renderedColumnIndex;

    if (rest < 1) {
      return undefined;
    }

    removeClass(TH, 'hiddenHeader');

    if (rest > 1) {
      TH.setAttribute('colspan', String(rest));
    }

    this.#applyRowspan(TH, originSettings.rowspan, headerLevel);

    return { originColumn, originSettings };
  }

  /**
   * Applies colspan attribute and related CSS classes to a header cell.
   */
  #applyColspan(
    TH: HTMLTableCellElement,
    colspan: number | undefined,
    visualColumnIndex: number,
    renderedColumnIndex: number,
    fixedColumnsStart: number,
    firstEndColumn = Infinity,
  ) {
    if (colspan === undefined || colspan <= 1) {
      return;
    }

    const { wtOverlays } = this.hot.view._wt;
    const isTopInlineStartOverlay = wtOverlays.topInlineStartCornerOverlay?.clone?.wtTable.THEAD?.contains(TH);
    const isInlineStartOverlay = wtOverlays.inlineStartOverlay?.clone?.wtTable.THEAD?.contains(TH);
    const isTopOverlay = wtOverlays.topOverlay?.clone?.wtTable.THEAD?.contains(TH);

    if (isTopOverlay && visualColumnIndex < fixedColumnsStart) {
      addClass(TH, 'hiddenHeaderText');
    }

    // The end clones show the label of a group that reaches into the end band, so the top overlay hides it.
    if (isTopOverlay && renderedColumnIndex + colspan > firstEndColumn) {
      addClass(TH, 'hiddenHeaderText');
    }

    const correctedColspan = isTopInlineStartOverlay || isInlineStartOverlay ?
      Math.min(colspan, fixedColumnsStart - renderedColumnIndex) : colspan;

    if (correctedColspan > 1) {
      TH.setAttribute('colspan', String(correctedColspan));
    }
  }

  /**
   * Applies rowspan attribute and related CSS classes to a header cell.
   */
  #applyRowspan(TH: HTMLTableCellElement, rowspan: number | undefined, headerLevel: number) {
    if (rowspan === undefined || rowspan <= 1) {
      return;
    }

    const isBottomMostRowspanHeader = headerLevel + rowspan === this.getLayersCount();

    addClass(TH, 'htRowspanHeader');

    if (isBottomMostRowspanHeader) {
      addClass(TH, 'htRowspanBottomLevel');
    }

    TH.setAttribute('rowspan', String(rowspan));
  }

  /**
   * Returns the display value for a nested header cell at the given visual column index and header level.
   */
  getColumnHeaderValue(visualColumnIndex: number, headerLevel: number) {
    const {
      isHidden,
      isPlaceholder,
      isRowspanPlaceholder,
    }: Partial<HeaderNodeData> = this.#stateManager.getHeaderSettings(headerLevel, visualColumnIndex) ?? {};

    if (isPlaceholder || isHidden || isRowspanPlaceholder) {
      return '';
    }

    return this.hot.getColHeader(visualColumnIndex, headerLevel);
  }

  /**
   * Updates the focus highlight position in the selection model to reflect the current nested header layout.
   */
  readonly #updateFocusHighlightPosition = () => {
    const selection = this.hot?.getSelectedRangeActive();

    if (!selection) {
      return;
    }

    const { highlight } = selection;
    const isNestedHeadersRange = highlight.row !== null && highlight.col !== null &&
      highlight.isHeader() && highlight.col >= 0;

    if (isNestedHeadersRange && highlight.row !== null && highlight.col !== null) {
      const {
        isRowspanPlaceholder,
      }: Partial<HeaderNodeData> = this.#stateManager.getHeaderSettings(highlight.row, highlight.col) ?? {};
      const normalizedHighlightRow = isRowspanPlaceholder ?
        this.#findRenderableHeaderRow(highlight.row, highlight.col) :
        highlight.row;
      const columnIndex = this.#stateManager.findLeftMostColumnIndex(normalizedHighlightRow, highlight.col);
      const focusHighlight = this.hot.selection.highlight.getFocus();
      const focusVisualCellRange = focusHighlight.visualCellRange;

      if (focusVisualCellRange === null) {
        return;
      }

      // Correct the highlight/focus selection to highlight the correct TH element
      focusVisualCellRange.highlight.row = normalizedHighlightRow;
      focusVisualCellRange.highlight.col = columnIndex;
      focusVisualCellRange.from.row = normalizedHighlightRow;
      focusVisualCellRange.from.col = columnIndex;
      focusVisualCellRange.to.row = normalizedHighlightRow;
      focusVisualCellRange.to.col = columnIndex;
      focusHighlight.commit();
    }
  };

  /**
   * Finds the first visible header row for the passed coordinates. If the passed coordinates point
   * to a rowspan placeholder, the method traverses up through header levels to find the header cell
   * that visually represents that placeholder.
   *
   * @param {number} headerRow A negative row index that points to a column header level.
   * @param {number} visualColumnIndex A visual column index.
   * @returns {number}
   */
  #findRenderableHeaderRow(headerRow: number, visualColumnIndex: number) {
    const highestHeaderRow = -this.getLayersCount();

    for (let row = headerRow; row >= highestHeaderRow; row--) {
      const {
        isRowspanPlaceholder,
      }: Partial<HeaderNodeData> = this.#stateManager.getHeaderSettings(row, visualColumnIndex) ?? {};

      if (!isRowspanPlaceholder) {
        return row;
      }
    }

    return headerRow;
  }

  /**
   * Returns the rowspan of the root header node for the passed coordinates.
   *
   * @param {number} headerRow A negative row index that points to a column header level.
   * @param {number} visualColumnIndex A visual column index.
   * @returns {number}
   */
  #getRootHeaderRowspan(headerRow: number, visualColumnIndex: number) {
    const rootColumnIndex = this.#stateManager.findLeftMostColumnIndex(headerRow, visualColumnIndex);
    const {
      rowspan = 1,
    }: Partial<HeaderNodeData> = this.#stateManager.getHeaderSettings(headerRow, rootColumnIndex) ?? {};

    return rowspan;
  }

  /**
   * Checks whether the passed header coordinates point to a visible and navigable header cell.
   *
   * @param {number} headerRow A negative row index that points to a column header level.
   * @param {number} visualColumnIndex A visual column index.
   * @returns {boolean}
   */
  #isNavigableHeaderCell(headerRow: number, visualColumnIndex: number) {
    const headerSettings = this.#stateManager.getHeaderSettings(headerRow, visualColumnIndex);

    if (!headerSettings) {
      return false;
    }

    const {
      isPlaceholder,
      isRowspanPlaceholder,
      isHidden,
    } = headerSettings;

    if (isRowspanPlaceholder) {
      return headerRow < -1;
    }

    return !isPlaceholder && !isRowspanPlaceholder && !isHidden;
  }

  /**
   * Finds the nearest visual column index in the given direction that can be navigated to
   * in the provided header row.
   *
   * @param {number} headerRow A negative row index that points to a column header level.
   * @param {number} visualColumnIndex A visual column index to start searching from.
   * @param {number} direction A direction of the search (`-1` for left, `1` for right).
   * @returns {number|null}
   */
  #findNearestNavigableHeaderColumn(headerRow: number, visualColumnIndex: number, direction: number) {
    if (![-1, 1].includes(direction)) {
      return null;
    }

    for (
      let column = visualColumnIndex;
      column >= 0 && column < this.hot.countCols();
      column += direction
    ) {
      if (this.#isNavigableHeaderCell(headerRow, column)) {
        return column;
      }
    }

    return null;
  }

  /**
   * Allows to control to which column index the viewport will be scrolled. To ensure that the viewport
   * is scrolled to the correct column for the nested header the most left and the most right visual column
   * indexes are used.
   *
   * @param {number} visualColumn A visual column index to which the viewport will be scrolled.
   * @param {{ value: 'auto' | 'start' | 'end' }} snapping If `'start'`, viewport is scrolled to show
   * the cell on the left of the table. If `'end'`, viewport is scrolled to show the cell on the right of
   * the table. When `'auto'`, the viewport is scrolled only when the column is outside of the viewport.
   * @returns {number}
   */
  #onBeforeViewportScrollHorizontally = (visualColumn: number, snapping: { value: string }) => {
    const selection = this.hot.getSelectedRangeActive();

    if (!selection) {
      return visualColumn;
    }

    const { highlight } = selection;
    const { navigableHeaders } = this.hot.getSettings();
    const isSelectedByColumnHeader = this.hot.selection.isSelectedByColumnHeader();
    const highlightRow = navigableHeaders ? highlight.row : this.#recentlyHighlightCoords?.row;
    const highlightColumn = isSelectedByColumnHeader ? visualColumn : highlight.col;
    const isNestedHeadersRange = highlightRow !== null && highlightRow !== undefined &&
      highlightColumn !== null && highlightColumn !== undefined &&
      highlightRow < 0 && highlightColumn >= 0;

    this.#recentlyHighlightCoords = null;

    if (!isNestedHeadersRange || highlightRow === null || highlightRow === undefined ||
        highlightColumn === null || highlightColumn === undefined) {
      return visualColumn;
    }

    const firstVisibleColumn = this.hot.getFirstFullyVisibleColumn();
    const lastVisibleColumn = this.hot.getLastFullyVisibleColumn();
    const viewportWidth = lastVisibleColumn - firstVisibleColumn + 1;
    const mostLeftColumnIndex = this.#stateManager.findLeftMostColumnIndex(highlightRow, highlightColumn);
    const mostRightColumnIndex = this.#stateManager.findRightMostColumnIndex(highlightRow, highlightColumn);
    const headerWidth = mostRightColumnIndex - mostLeftColumnIndex + 1;

    if (mostLeftColumnIndex < firstVisibleColumn && mostRightColumnIndex > lastVisibleColumn) {
      return mostLeftColumnIndex;
    }

    if (isSelectedByColumnHeader) {
      let scrollColumnIndex = null;

      if (mostLeftColumnIndex >= firstVisibleColumn && mostRightColumnIndex > lastVisibleColumn) {
        if (headerWidth > viewportWidth) {
          snapping.value = 'start';
          scrollColumnIndex = mostLeftColumnIndex;
        } else {
          snapping.value = 'end';
          scrollColumnIndex = mostRightColumnIndex;
        }

      } else if (mostLeftColumnIndex < firstVisibleColumn && mostRightColumnIndex <= lastVisibleColumn) {
        if (headerWidth > viewportWidth) {
          snapping.value = 'end';
          scrollColumnIndex = mostRightColumnIndex;
        } else {
          snapping.value = 'start';
          scrollColumnIndex = mostLeftColumnIndex;
        }
      }

      return scrollColumnIndex;
    }

    return mostLeftColumnIndex <= firstVisibleColumn ? mostLeftColumnIndex : mostRightColumnIndex;
  };

  /**
   * Adjusts the column highlight start index and width to align with the nested header spanning
   * configuration. Redirects a non-root (`hiddenHeader`) column onto the group's visible origin `<th>`
   * for `HEADER_TYPE` (header-selection highlight) and `COLUMN_TYPE` (the `currentColClassName`
   * row/column highlight) alike, since both can resolve to a group-level header cell once the
   * selection's header extent spans more than the leaf level.
   */
  #onBeforeHighlightingColumnHeader = (
    visualColumn: number, headerLevel: number,
    highlightMeta: { columnCursor: number, selectionType: string, selectionWidth: number }
  ) => {
    const headerNodeData = this.#stateManager.getHeaderTreeNodeData(headerLevel, visualColumn);

    if (!headerNodeData) {
      return visualColumn;
    }

    const {
      columnCursor,
      selectionType,
      selectionWidth,
    } = highlightMeta;
    const {
      isRoot,
      colspan = 1,
    }: Partial<HeaderNodeData> = this.#stateManager.getHeaderSettings(headerLevel, visualColumn) ?? {};

    if (selectionType === HEADER_TYPE || selectionType === COLUMN_TYPE) {
      if (!isRoot) {
        return headerNodeData.columnIndex as number;
      }

    } else if (selectionType === ACTIVE_HEADER_TYPE) {
      if (colspan > selectionWidth - columnCursor || !isRoot) {
        return null;
      }
    }

    return visualColumn;
  };

  /**
   * Enriches copied data with nested column header labels when column headers are included in the copy range.
   */
  #onBeforeCopy = (
    data: unknown[][],
    copyableRanges: { startRow: number, startCol: number, endRow: number, endCol: number }[],
    { columnHeadersCount }: { columnHeadersCount: number }
  ) => {
    if (columnHeadersCount === 0) {
      return;
    }

    for (let rangeIndex = 0; rangeIndex < copyableRanges.length; rangeIndex++) {
      const { startRow, startCol, endRow, endCol } = copyableRanges[rangeIndex];
      const rowsCount = endRow - startRow + 1;
      const columnsCount = startCol - endCol + 1;

      if (startRow >= 0 || columnsCount === 1) {
        break;
      }

      for (let column = startCol; column <= endCol; column++) {
        for (let row = startRow; row <= endRow; row++) {
          const zeroBasedColumnHeaderLevel = rowsCount + row;
          const zeroBasedColumnIndex = column - startCol;

          if (zeroBasedColumnIndex === 0) {
            continue; // eslint-disable-line no-continue
          }

          const isRoot = this.#stateManager.getHeaderTreeNodeData(row, column)?.isRoot;

          if (isRoot === false) {
            data[zeroBasedColumnHeaderLevel][zeroBasedColumnIndex] = '';
          }
        }
      }
    }
  };

  /**
   * Allows blocking the column selection that is controlled by the core Selection module.
   *
   * @param {MouseEvent} event Mouse event.
   * @param {CellCoords} coords Cell coords object containing the visual coordinates of the clicked cell.
   * @param {CellCoords} TD The table cell or header element.
   * @param {object} controller An object with properties `row`, `column` and `cell`. Each property contains
   *                            a boolean value that allows or disallows changing the selection for that particular area.
   */
  #onBeforeOnCellMouseDown = (
    event: MouseEvent, coords: { row: number, col: number }, TD: HTMLTableCellElement,
    controller: { column: boolean }
  ) => {
    // A release outside the grid never reaches a cell mouseup, so the previous drag flag
    // would still be set. Every press starts clean. The header's after hook sets it again.
    this.#isColumnsSelectionInProgress = false;
    this.#rowspanHeaderNavigationContextRow = null;
    this.#expectedNextKeyboardHighlightCoords = null;

    const { selection } = this.hot;

    this.#selectionLayerAtPress = selection.isSelected() ? selection.getSelectedRange().current() ?? null : null;

    const headerNodeData = this._getHeaderTreeNodeDataByCoords(coords);

    if (headerNodeData) {
      controller.column = true;
    }
  };

  /**
   * Initiates a column selection when a nested header cell is clicked, selecting all columns covered by the header span.
   */
  #onAfterOnCellMouseDown = (event: MouseEvent, coords: CellCoords) => {
    const layerAtPress = this.#selectionLayerAtPress;

    this.#selectionLayerAtPress = null;

    if (coords.row === null || coords.col === null) {
      return;
    }

    const narrowedCoords = { row: coords.row, col: coords.col };
    const headerNodeData = this._getHeaderTreeNodeDataByCoords(narrowedCoords);

    if (!headerNodeData) {
      return;
    }

    const { selection } = this.hot;
    const currentSelection = selection.isSelected() ? selection.getSelectedRange().current() : null;
    const anchor = event.shiftKey ? this.#resolveShiftClickAnchor(currentSelection) : null;

    // A Shift+click extends the range, so the focus stays on the header the range started from.
    this.#focusInitialCoords = anchor ?? { row: coords.row, col: coords.col, clone: () => coords.clone() };
    this.#isColumnsSelectionInProgress = true;
    let columnsToSelect: [number, number, number] | null = null;
    const {
      columnIndex,
      origColspan,
    } = headerNodeData;

    const allowRightClickSelection = !selection.inInSelection(coords as unknown as CellCoords);

    if (event.shiftKey && currentSelection) {
      columnsToSelect = anchor ?
        this.#getColumnsToSelectFromAnchor(anchor, headerNodeData, coords.row) :
        this.#getColumnsToSelectFromRange(currentSelection, headerNodeData, coords);

    } else if (isLeftClick(event) || (isRightClick(event) && allowRightClickSelection) || isTouchEvent(event)) {
      columnsToSelect = [columnIndex, columnIndex + origColspan - 1, coords.row];
    }

    if (columnsToSelect === null) {
      return;
    }

    // Sorting already selected one column of this header.
    if (!event.shiftKey && this.#ctrlClickRewroteColumnInsideHeader(columnsToSelect, layerAtPress)) {
      this.hot.deselectCell();
    }

    selection.selectColumns(...columnsToSelect);
  };

  /**
   * Sorting's `selectColumns` writes one full-height column range during the press. On a rowspan
   * group that range is the leaf, so the columns sit inside the header rather than matching it.
   *
   * @param {Array<number>} columnsToSelect The `[startColumn, endColumn, headerRow]` triple this click selects.
   * @param {CellRange | null} layerAtPress The selection layer at pointer down.
   * @returns {boolean}
   */
  #ctrlClickRewroteColumnInsideHeader(
    columnsToSelect: [number, number, number],
    layerAtPress: CellRange | null,
  ): boolean {
    if (this.hot.getShortcutManager().isCtrlPressed() === false) {
      return false;
    }

    const layers = this.hot.selection.getSelectedRange();

    if (layers.size() !== 1) {
      return false;
    }

    const layer = layers.current();

    if (!layer || layer === layerAtPress) {
      return false;
    }

    const topRow = Math.min(layer.from.row ?? 0, layer.to.row ?? 0);
    const bottomRow = Math.max(layer.from.row ?? 0, layer.to.row ?? 0);
    const startCol = Math.min(layer.from.col ?? 0, layer.to.col ?? 0);
    const endCol = Math.max(layer.from.col ?? 0, layer.to.col ?? 0);
    const headerStart = Math.min(columnsToSelect[0], columnsToSelect[1]);
    const headerEnd = Math.max(columnsToSelect[0], columnsToSelect[1]);

    return topRow < 0 &&
      bottomRow === this.hot.countRows() - 1 &&
      startCol >= headerStart &&
      endCol <= headerEnd;
  }

  /**
   * Finds the header cell a Shift+click extends the column range from: the focus of the current range when
   * it sits in a header row. Without `navigableHeaders` the focus is a cell, so the anchor is the header the
   * range started from (the first corner of the range) or, when that is a cell too, the bottom header of its
   * column. Returns `null` when the range does not start under a nested header (a row header or the corner).
   */
  #resolveShiftClickAnchor = (currentSelection: CellRange | null | undefined) => {
    if (!currentSelection) {
      return null;
    }

    const { highlight, from } = currentSelection;
    const source = highlight.row !== null && highlight.row < 0 ? highlight : this.#findRangeStartHeader(from) ?? from;

    if (source.row === null || source.col === null) {
      return null;
    }

    // A snapshot, so a later change of the selection cannot move the anchor.
    const anchor = source.clone();

    anchor.row = Math.min(source.row, -1);

    return this._getHeaderTreeNodeDataByCoords({ row: anchor.row, col: source.col }) ?
      { row: anchor.row, col: source.col, clone: () => anchor.clone() } :
      null;
  };

  /**
   * Finds the header the current column range started from when the focus does not say (no `navigableHeaders`).
   * That is the header `#focusInitialCoords` recorded, as long as the first corner of the range still sits
   * under it: `selectColumns()` rebuilds that corner from the start column and the clicked level, so the corner
   * alone cannot tell a group from one of its leaf headers.
   */
  #findRangeStartHeader = (from: CellCoords): CellCoords | null => {
    const recorded = this.#focusInitialCoords;

    if (!recorded || from.row === null || from.row >= 0 || from.col === null) {
      return null;
    }

    const nodeData = this._getHeaderTreeNodeDataByCoords(recorded);

    if (!nodeData || from.col < nodeData.columnIndex || from.col >= nodeData.columnIndex + nodeData.origColspan) {
      return null;
    }

    return recorded.clone();
  };

  /**
   * Computes the columns a Shift+click selects when the range is extended from the anchor header: from the
   * anchor's side of its span to the far side of the clicked header's span.
   */
  #getColumnsToSelectFromAnchor = (
    anchor: { row: number, col: number },
    clickedNodeData: HeaderNodeData,
    clickedLevel: number | null,
  ): [number, number, number] => {
    // `_getHeaderTreeNodeDataByCoords()` resolved this anchor already.
    const anchorNodeData = this._getHeaderTreeNodeDataByCoords(anchor)!;
    const anchorStart = anchorNodeData.columnIndex;
    const anchorEnd = anchorStart + anchorNodeData.origColspan - 1;
    const clickedStart = clickedNodeData.columnIndex;
    const clickedEnd = clickedStart + clickedNodeData.origColspan - 1;
    const level = clickedLevel ?? 0;

    if (clickedEnd < anchorStart) {
      return [anchorEnd, clickedStart, level];
    }

    if (clickedStart > anchorEnd) {
      return [anchorStart, clickedEnd, level];
    }

    return [Math.min(anchorStart, clickedStart), Math.max(anchorEnd, clickedEnd), level];
  };

  /**
   * Computes the columns a Shift+click selects when the range does not start under a nested header, from the
   * corners of the current range.
   */
  #getColumnsToSelectFromRange = (
    currentSelection: CellRange,
    { columnIndex, origColspan }: HeaderNodeData,
    coords: CellCoords,
  ): [number, number, number] => {
    if ((coords.col ?? 0) < (currentSelection.from.col ?? 0)) {
      return [currentSelection.getTopEndCorner().col ?? 0, columnIndex, coords.row ?? 0];
    }

    if ((coords.col ?? 0) > (currentSelection.from.col ?? 0)) {
      return [currentSelection.getTopStartCorner().col ?? 0, columnIndex + origColspan - 1, coords.row ?? 0];
    }

    return [columnIndex, columnIndex + origColspan - 1, coords.row ?? 0];
  };

  /**
   * Computes the column selection range when the pointer moves over a nested header cell during a drag
   * selection and stores it for the `afterOnCellMouseOver` hook to apply. Blocks the core's default
   * selection handling through the `controller` so the range is driven solely by this plugin. The actual
   * selection is deferred to `afterOnCellMouseOver` so it stays cancellable through `stopImmediatePropagation`.
   */
  #onBeforeOnCellMouseOver = (
    event: MouseEvent, coords: { row: number, col: number }, TD: HTMLElement,
    controller: { column: boolean, cell: boolean }
  ) => {
    this.#columnsToSelectOnMouseOver = null;

    if (!this.hot.view.isMouseDown() || controller.column || this.hot._getDragController().isPressCancelled()) {
      return;
    }

    // Whole-column extension belongs to a drag that started on a header. A drag that started
    // on a cell stays a cell range, the same as a grid without nested headers.
    if (!this.#isColumnsSelectionInProgress) {
      return;
    }

    const headerNodeData = this._getHeaderTreeNodeDataByCoords(coords);

    if (!headerNodeData) {
      return;
    }

    const {
      columnIndex,
      origColspan,
    } = headerNodeData;

    const selectedRange = this.hot.getSelectedRangeActive();

    if (!selectedRange) {
      return;
    }

    const topStartCoords = selectedRange.getTopStartCorner();
    const bottomEndCoords = selectedRange.getBottomEndCorner();
    const { from } = selectedRange;

    controller.column = true;
    controller.cell = true;

    const headerLevel = clamp(coords.row ?? 0, -Infinity, -1);
    let columnsToSelect: [number, number, number];

    if ((coords.col ?? 0) < (from.col ?? 0)) {
      columnsToSelect = [bottomEndCoords.col ?? 0, columnIndex, headerLevel];

    } else if ((coords.col ?? 0) > (from.col ?? 0)) {
      columnsToSelect = [topStartCoords.col ?? 0, columnIndex + origColspan - 1, headerLevel];

    } else {
      columnsToSelect = [columnIndex, columnIndex + origColspan - 1, headerLevel];
    }

    this.#columnsToSelectOnMouseOver = columnsToSelect;
  };

  /**
   * Applies the column selection computed in `beforeOnCellMouseOver`. Running in the `afterOnCellMouseOver`
   * hook keeps the selection cancellable - the core skips this hook when `stopImmediatePropagation` is called
   * in a `beforeOnCellMouseOver` listener, so a drag over nested headers can be blocked the same way it is for
   * regular column headers.
   */
  #onAfterOnCellMouseOver = () => {
    if (this.#columnsToSelectOnMouseOver === null) {
      return;
    }

    const columnsToSelect = this.#columnsToSelectOnMouseOver;

    this.#columnsToSelectOnMouseOver = null;
    this.hot.selection.selectColumns(...columnsToSelect);
  };

  /**
   * Clears the in-progress column selection flag when the pointer button is released.
   */
  #onBeforeOnCellMouseUp = () => {
    this.#isColumnsSelectionInProgress = false;
  };

  /**
   * Adjusts the selection highlight position when navigable headers are enabled and a multi-column header is selected.
   */
  #onBeforeSelectionHighlightSet = () => {
    const { navigableHeaders } = this.hot.getSettings();

    if (!this.hot.view.isMouseDown() || !this.#isColumnsSelectionInProgress || !navigableHeaders) {
      return;
    }

    const selectedRange = this.hot.getSelectedRangeLast();

    if (!selectedRange) {
      return;
    }

    const columnStart = selectedRange.getTopStartCorner().col;
    const columnEnd = selectedRange.getBottomEndCorner().col;
    const headerNodeData = this.#stateManager.getHeaderTreeNodeData(
      this.#focusInitialCoords!.row, this.#focusInitialCoords!.col
    );

    if (!headerNodeData) {
      return;
    }

    const { columnIndex, origColspan } = headerNodeData;

    selectedRange.setHighlight(this.#focusInitialCoords as unknown as CellCoords);

    if (columnStart !== null && columnEnd !== null && (
      origColspan > selectedRange.getWidth() ||
        columnIndex < columnStart ||
        columnIndex + origColspan - 1 > columnEnd)) {

      const headerLevel = this.#stateManager
        .findTopMostEntireHeaderLevel(
          clamp(columnStart, columnIndex, columnIndex + origColspan - 1),
          clamp(columnEnd, columnIndex, columnIndex + origColspan - 1),
        );

      selectedRange.highlight.row = headerLevel;
      selectedRange.highlight.col = selectedRange.from.col;
    }
  };

  /**
   * Corrects the keyboard navigation delta when traversing across rowspanned nested header cells.
   */
  #onModifyTransformStart = (delta: { row: number, col: number }) => {
    const activeRange = this.hot.getSelectedRangeActive();

    if (!activeRange) {
      return;
    }

    const { highlight } = activeRange;
    const {
      row: expectedRow,
      col: expectedColumn,
    } = this.#expectedNextKeyboardHighlightCoords ?? {};

    if (Number.isInteger(expectedRow) && Number.isInteger(expectedColumn)) {
      if (highlight.row !== expectedRow || highlight.col !== expectedColumn) {
        this.#rowspanHeaderNavigationContextRow = null;
      }
    }

    const highlightRow = highlight.row ?? 0;
    const highlightCol = highlight.col ?? 0;
    const initialDeltaRow = delta.row;
    const initialDeltaColumn = delta.col;
    let targetColumn = highlightCol + delta.col;
    let targetRow = highlightRow + delta.row;

    if (delta.row !== 0 && targetColumn >= 0) {
      const rowDirection = Math.sign(delta.row);
      const lowestHeaderRow = -1;
      const highestHeaderRow = -this.getLayersCount();
      let adjustedNextRow = targetRow;

      while (adjustedNextRow <= lowestHeaderRow && adjustedNextRow >= highestHeaderRow) {
        const {
          isRowspanPlaceholder,
        }: Partial<HeaderNodeData> = this.#stateManager.getHeaderSettings(adjustedNextRow, targetColumn) ?? {};

        if (!isRowspanPlaceholder) {
          break;
        }

        adjustedNextRow += rowDirection;
      }

      delta.row = adjustedNextRow - highlightRow;
      targetRow = adjustedNextRow;
    }

    if (initialDeltaRow === 0 && initialDeltaColumn !== 0 && highlightRow < 0) {
      if (this.#rowspanHeaderNavigationContextRow !== null) {
        const contextTargetColumn = this.#findNearestNavigableHeaderColumn(
          this.#rowspanHeaderNavigationContextRow,
          targetColumn,
          Math.sign(initialDeltaColumn),
        );

        if (contextTargetColumn !== null) {
          targetColumn = contextTargetColumn;
          targetRow = this.#rowspanHeaderNavigationContextRow;
        }
      }

      if (targetColumn < 0 && initialDeltaColumn < 0 && this.#rowspanHeaderNavigationContextRow !== null) {
        targetRow = this.#rowspanHeaderNavigationContextRow;
      }

      const currentHeaderStartColumn = this.#stateManager.findLeftMostColumnIndex(highlightRow, highlightCol);
      const currentHeaderEndColumn = this.#stateManager.findRightMostColumnIndex(highlightRow, highlightCol);
      const {
        isRowspanPlaceholder: isTargetRowspanPlaceholder,
      }: Partial<HeaderNodeData> = this.#stateManager.getHeaderSettings(targetRow, targetColumn) ?? {};
      const isTargetInsideCurrentHeader = targetRow === highlightRow &&
        targetColumn >= currentHeaderStartColumn &&
        targetColumn <= currentHeaderEndColumn;
      const shouldKeepLogicalRowForRowspan = targetRow === highlightRow &&
        isTargetRowspanPlaceholder &&
        initialDeltaColumn > 0 &&
        highlightRow < -1;

      if (!isTargetInsideCurrentHeader && !shouldKeepLogicalRowForRowspan) {
        targetRow = this.#findRenderableHeaderRow(targetRow, targetColumn);
      }
      delta.row = targetRow - highlightRow;

      const targetHeaderRowspan = this.#getRootHeaderRowspan(targetRow, targetColumn);

      if (targetHeaderRowspan > 1 && !Number.isInteger(this.#rowspanHeaderNavigationContextRow)) {
        this.#rowspanHeaderNavigationContextRow = resolveRowspanNavigationContextRow(
          highlightRow,
          targetColumn,
          -this.getLayersCount(),
          (headerRow: number, visualColumn: number) => {
            const settings = this.#stateManager.getHeaderSettings(headerRow, visualColumn);

            return settings ? { ...settings, isRowspanPlaceholder: settings.isRowspanPlaceholder ?? false } : null;
          },
        );
      }

    }

    const nextCoords = this.hot._createCellCoords(targetRow, targetColumn);
    const isNestedHeadersRange = nextCoords.isHeader() && (nextCoords.col ?? -1) >= 0;

    if (!isNestedHeadersRange || initialDeltaRow !== 0) {
      this.#rowspanHeaderNavigationContextRow = null;
    }

    if (isNestedHeadersRange && highlight.row !== null && highlight.col !== null &&
        nextCoords.row !== null && nextCoords.col !== null) {
      const {
        isRowspanPlaceholder: isCurrentHeaderRowspanPlaceholderForBounds,
      }: Partial<HeaderNodeData> = this.#stateManager.getHeaderSettings(highlight.row, highlight.col) ?? {};
      const {
        isRowspanPlaceholder: isNextHeaderRowspanPlaceholderForBounds,
      }: Partial<HeaderNodeData> = this.#stateManager.getHeaderSettings(nextCoords.row, nextCoords.col) ?? {};
      let visualColumnIndexStart = this.#stateManager.findLeftMostColumnIndex(nextCoords.row, nextCoords.col);
      let visualColumnIndexEnd = this.#stateManager.findRightMostColumnIndex(nextCoords.row, nextCoords.col);

      if (isNextHeaderRowspanPlaceholderForBounds) {
        const renderableNextHeaderRow = this.#findRenderableHeaderRow(nextCoords.row, nextCoords.col);

        visualColumnIndexStart = this.#stateManager.findLeftMostColumnIndex(renderableNextHeaderRow, nextCoords.col);
        visualColumnIndexEnd = this.#stateManager.findRightMostColumnIndex(renderableNextHeaderRow, nextCoords.col);
      }

      if (isCurrentHeaderRowspanPlaceholderForBounds) {
        const renderableCurrentHeaderRow = this.#findRenderableHeaderRow(highlight.row, highlight.col);

        visualColumnIndexStart =
          this.#stateManager.findLeftMostColumnIndex(renderableCurrentHeaderRow, highlight.col);
        visualColumnIndexEnd =
          this.#stateManager.findRightMostColumnIndex(renderableCurrentHeaderRow, highlight.col);

        if (initialDeltaColumn < 0) {
          visualColumnIndexStart = Math.max(visualColumnIndexStart, Math.min(highlight.col, nextCoords.col));
        } else if (initialDeltaColumn > 0) {
          visualColumnIndexEnd = Math.min(visualColumnIndexEnd, Math.max(highlight.col, nextCoords.col));
        }
      }

      if (delta.col < 0) {
        const nextColumn = highlight.col >= visualColumnIndexStart && highlight.col <= visualColumnIndexEnd ?
          visualColumnIndexStart - 1 : visualColumnIndexEnd;
        const notHiddenColumnIndex = this.hot.columnIndexMapper.getNearestNotHiddenIndex(nextColumn, -1);

        if (notHiddenColumnIndex === null) {
          // There are no visible columns anymore, so move the selection out of the table edge. This will
          // be processed by the selection Transformer class as a move selection to the previous row (if autoWrapRow is enabled).
          delta.col = -this.hot.view.countRenderableColumnsInRange(0, highlight.col);
        } else {
          delta.col = -Math.max(
            this.hot.view.countRenderableColumnsInRange(notHiddenColumnIndex, highlight.col) - 1,
            1,
          );
        }

      } else if (delta.col > 0) {
        const nextColumn = highlight.col >= visualColumnIndexStart && highlight.col <= visualColumnIndexEnd ?
          visualColumnIndexEnd + 1 : visualColumnIndexStart;
        const notHiddenColumnIndex = this.hot.columnIndexMapper.getNearestNotHiddenIndex(nextColumn, 1);

        if (notHiddenColumnIndex === null) {
          // There are no visible columns anymore, so move the selection out of the table edge. This will
          // be processed by the selection Transformer class as a move selection to the next row (if autoWrapRow is enabled).
          delta.col = this.hot.view.countRenderableColumnsInRange(highlight.col, this.hot.countCols());

          if (isCurrentHeaderRowspanPlaceholderForBounds) {
            delta.col += 1;

            if (highlight.row < -1) {
              delta.row = 1;
              delta.col = -(highlight.col + 1);
            }
          }
        } else {
          delta.col = Math.max(
            this.hot.view.countRenderableColumnsInRange(highlight.col, notHiddenColumnIndex) - 1,
            1,
          );
        }
      }
    }

    this.#expectedNextKeyboardHighlightCoords = {
      row: highlightRow + delta.row,
      col: highlightCol + delta.col,
    };
  };

  /**
   * Expands the column selection range to fully include the header spans at the start and end columns.
   */
  #onBeforeSelectColumns = (
    from: { row: number, col: number }, to: { row: number, col: number }, highlight: { clone: () => CellCoords }
  ) => {
    const headerLevel = from.row;
    const startNodeData = this._getHeaderTreeNodeDataByCoords({
      row: headerLevel,
      col: from.col,
    });
    const endNodeData = this._getHeaderTreeNodeDataByCoords({
      row: headerLevel,
      col: to.col,
    });

    this.#recentlyHighlightCoords = highlight.clone();

    if (to.col < from.col) {
      if (startNodeData) {
        from.col = startNodeData.columnIndex + startNodeData.origColspan - 1;
      }

      if (endNodeData) {
        to.col = endNodeData.columnIndex;
      }

    } else if (to.col >= from.col) {
      if (startNodeData) {
        from.col = startNodeData.columnIndex;
      }

      if (endNodeData) {
        to.col = endNodeData.columnIndex + endNodeData.origColspan - 1;
      }
    }
  };

  /**
   * Replaces the default column header renderer array with layer-specific renderers generated by this plugin.
   */
  #onAfterGetColumnHeaderRenderers = (renderersArray: unknown[]) => {
    if (this.#stateManager.getLayersCount() > 0) {
      renderersArray.length = 0;

      for (let headerLayer = 0; headerLayer < this.#stateManager.getLayersCount(); headerLayer++) {
        renderersArray.push(this.headerRendererFactory(headerLayer));
      }
    }
  };

  /**
   * Extends the viewport's rendered column range so that every nested header group intersecting
   * the viewport is rendered in full. A wide colspan straddling a viewport edge would otherwise
   * render only partially, so its `<th>` width changes as columns enter or leave the render range
   * while scrolling - which makes the center-aligned header label jump. Expanding both the start
   * and the end boundary to the group's edges keeps each colspan `<th>` at a constant width while
   * the group is visible (issue #4628).
   */
  #onAfterViewportColumnCalculatorOverride = (calc: { startColumn: number, endColumn: number }) => {
    this.#extendViewportStartColumn(calc);
    this.#extendViewportEndColumn(calc);
  };

  /**
   * Extends the viewport start column to include any header spans that begin before the calculated
   * viewport start boundary.
   */
  #extendViewportStartColumn(calc: { startColumn: number }) {
    const headerLayersCount = this.#stateManager.getLayersCount();
    let newStartColumn = calc.startColumn;
    let nonRenderable = !!headerLayersCount;

    for (let headerLayer = 0; headerLayer < headerLayersCount; headerLayer++) {
      const startColumn = this.#stateManager.findLeftMostColumnIndex(headerLayer, calc.startColumn);
      const renderedStartColumn = this.hot.columnIndexMapper.getRenderableFromVisualIndex(startColumn);

      if (startColumn >= 0) {
        nonRenderable = false;
      }

      if (isNumeric(renderedStartColumn) && renderedStartColumn !== null && renderedStartColumn < calc.startColumn) {
        newStartColumn = renderedStartColumn;
        break;
      }
    }

    calc.startColumn =
      nonRenderable ?
        (this.#stateManager.getHeaderTreeNodeData(0, newStartColumn)?.columnIndex ?? newStartColumn) :
        newStartColumn;
  }

  /**
   * Extends the viewport end column to include any header spans that end after the calculated
   * viewport end boundary, keeping a colspan header that straddles the right edge fully rendered.
   */
  #extendViewportEndColumn(calc: { endColumn: number }) {
    const columnIndexMapper = this.hot.columnIndexMapper;
    const headerLayersCount = this.#stateManager.getLayersCount();
    const visualEndColumn = columnIndexMapper.getVisualFromRenderableIndex(calc.endColumn);

    if (visualEndColumn === null) {
      return;
    }

    for (let headerLayer = 0; headerLayer < headerLayersCount; headerLayer++) {
      const endColumn = this.#stateManager.findRightMostColumnIndex(headerLayer, visualEndColumn);
      const nearestColumn = columnIndexMapper.getNearestNotHiddenIndex(endColumn, -1);
      const renderedEndColumn = nearestColumn === null ?
        null : columnIndexMapper.getRenderableFromVisualIndex(nearestColumn);

      // The top header layer holds the widest spans, so the first layer that expands the
      // boundary already yields the largest extent - no deeper layer can exceed it.
      if (renderedEndColumn !== null && renderedEndColumn > calc.endColumn) {
        calc.endColumn = renderedEndColumn;
        break;
      }
    }
  }

  /**
   * `modifyColWidth` hook callback - returns width from cache, when is greater than incoming from hook.
   *
   * When `autoColumnSize` is explicitly disabled, the user opts out of auto-sizing
   * columns based on content; the plugin respects user-provided widths and does
   * not override them with the ghost-table-measured header label width.
   */
  #onModifyColWidth = (width: number, column: number) => {
    if (this.hot.getSettings().autoColumnSize === false) {
      return width;
    }

    const cachedWidth = this.ghostTable.getWidth(column) ?? 0;

    return width > cachedWidth ? width : cachedWidth;
  };

  /**
   * Equalizes all nested column header layers' heights when rowspans are used.
   */
  #onModifyColumnHeaderHeight = (): number[] | undefined => {
    if (!this.#hasRowspanHeaders) {
      return;
    }

    const computedStyle = this.hot.rootWindow.getComputedStyle(this.hot.rootElement);
    const cellVerticalPadding = Number.parseFloat(computedStyle.getPropertyValue('--ht-cell-vertical-padding'));
    const lineHeight = Number.parseFloat(computedStyle.getPropertyValue('--ht-line-height'));
    const baseHeaderHeight = Math.round((cellVerticalPadding * 2) + lineHeight + 1);

    if (!Number.isFinite(baseHeaderHeight)) {
      return;
    }

    return (new Array(this.getLayersCount()) as number[]).fill(baseHeaderHeight);
  };

  /**
   * Listens the `modifyColumnHeaderValue` hook that overwrites the column headers values based on
   * the internal state and settings of the plugin.
   *
   * @param value The column header value.
   * @param visualColumnIndex The visual column index.
   * @param headerLevel The index of header level. The header level accepts positive (0 to N)
   *                    and negative (-1 to -N) values. For positive values, 0 points to the
   *                    top most header, and for negative direction, -1 points to the most bottom
   *                    header (the header closest to the cells).
   */
  #onModifyColumnHeaderValue = (value: string, visualColumnIndex: number, headerLevel: number): string => {
    const {
      label,
    } = this.#stateManager.getHeaderTreeNodeData(headerLevel, visualColumnIndex) ?? { label: '' };

    return label;
  };

  /**
   * Returns the leftmost DOM cell element within the nested header span at the given row and column when in a header row.
   */
  #onModifyFocusedElement = (row: number, column: number) => {
    if (row < 0) {
      return this.hot.getCell(row, this.#stateManager.findLeftMostColumnIndex(row, column), true) ?? undefined;
    }
  };

  /**
   * Forgets the column order the header tree was derived against before a data load re-initializes the
   * column index mapper. The re-initialization is not a reorder: the derive of the load's ready step covers it,
   * so the cache update it fires must not re-derive the tree first.
   */
  #onBeforeLoadData = () => {
    this.#derivedColumnSequence = null;
  };

  /**
   * Builds the header state for the loaded data at once, unless this is the initial data load (the ready step of
   * the enable covers it), so a later `afterLoadData` listener reads, and collapses, the rebuilt tree.
   */
  #onAfterLoadData = (sourceData: unknown[], initialLoad: boolean) => {
    if (!initialLoad) {
      this.#buildHeaderState();
    }
  };

  /**
   * Extends the nested headers structure when columns are inserted into the dataset, keeping the
   * header tree aligned with the grid body. Headers spanning the insertion point are widened; a
   * column inserted at a header boundary becomes a standalone header.
   *
   * @param {number} visualColumnIndex A visual column index at which the columns were inserted.
   * @param {number} amount The number of inserted columns.
   */
  #onAfterCreateCol = (visualColumnIndex: number, amount: number) => {
    // The authored header settings are keyed by physical column, but the hook reports a visual index.
    // Translate it so the structure stays aligned after a column move, where visual != physical.
    const physicalColumnIndex = this.hot.columnIndexMapper.getPhysicalFromVisualIndex(visualColumnIndex) ??
      visualColumnIndex;

    this.#stateManager.insertColumns(visualColumnIndex, physicalColumnIndex, amount);
    this.#markDerived();
    this.#updateWidthsMap = true;
  };

  /**
   * Shrinks the nested headers structure when columns are removed from the dataset, keeping the
   * header tree aligned with the grid body. Headers overlapping the removed range are shortened,
   * re-anchored, or dropped when they lose all of their columns.
   *
   * @param {number} visualColumnIndex A visual column index from which the columns were removed.
   * @param {number} amount The number of removed columns.
   * @param {number[]} physicalColumns The physical indexes of the removed columns.
   */
  #onAfterRemoveCol = (visualColumnIndex: number, amount: number, physicalColumns: number[]) => {
    this.#stateManager.removeColumns(visualColumnIndex, amount, physicalColumns);
    this.#markDerived();
    this.#updateWidthsMap = true;
  };

  /**
   * Rebuilds the widths map on the next render after the document loaded a web font, because the ghost
   * table measured the multi-column labels with the fallback font.
   */
  #onAfterFontsLoad = () => {
    this.#updateWidthsMap = true;
  };

  /**
   * Builds the widths map before the view is rendered.
   */
  #onBeforeViewRender = () => {
    if (this.#updateWidthsMap) {
      this.ghostTable
        .setLayersCount(this.getLayersCount())
        .buildWidthsMap();
      this.#updateWidthsMap = false;
    }
  };

  /**
   * Destroys the plugin instance.
   */
  destroy() {
    this.#stateManager.clear();
    this.#derivedColumnSequence = null;
    removeClass(this.hot.rootElement, 'htHasRowspanHeaders');

    super.destroy();
  }

  /**
   * Returns the header tree node data for the given coordinates, or undefined if the coordinates do not point to a header cell.
   */
  _getHeaderTreeNodeDataByCoords(coords: { row: number, col: number }): HeaderNodeData | null | undefined {
    if (coords.row >= 0 || coords.col < 0) {
      return;
    }

    return this.#stateManager.getHeaderTreeNodeData(coords.row, coords.col);
  }
}

mixin(NestedHeaders, localHooks);
