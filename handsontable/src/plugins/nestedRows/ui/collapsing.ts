import type { default as CellCoords } from '../../../3rdparty/walkontable/src/cell/coords';
import type { HotInstance } from '../../../core/types';
import type { SelectionState } from '../../../selection/types';
import type { NestedRows } from '../nestedRows';
import { hasTouchList, stopImmediatePropagation } from '../../../helpers/dom/event';
import { armPressRelease, getCoordsWithinGrid } from '../../../helpers/dom/pointerRelease';
import { isLongPressReplay } from '../../../helpers/dom/longPress';
import { throwWithCause } from '../../../helpers/errors';
import { arrayEach } from '../../../helpers/array';
import { rangeEach } from '../../../helpers/number';
import { eventTargetEl, hasClass } from '../../../helpers/dom/element';
import BaseUI from './_base';
import HeadersUI from './headers';
import type DataManager from '../data/dataManager';
import type { RowObject } from '../data/dataManager';

const actionDictionary = new Map([
  ['collapse', {
    beforeHook: 'beforeRowCollapse',
    afterHook: 'afterRowCollapse',
  }],
  ['expand', {
    beforeHook: 'beforeRowExpand',
    afterHook: 'afterRowExpand',
  }],
]);

/**
 * The row object under each corner of one selection layer. A corner on a header keeps its negative
 * row number.
 */
interface SelectionRecords {
  from: RowObject | number;
  to: RowObject | number;
  highlight: RowObject | number;
}

/**
 * Class responsible for the UI for collapsing and expanding groups.
 *
 * @private
 * @class
 * @augments BaseUI
 */
class CollapsingUI extends BaseUI {
  /**
   * Reference to the DataManager instance.
   *
   * @type {object}
   */
  declare dataManager: DataManager;
  /**
   * Array of currently collapsed rows.
   *
   * @type {Array}
   */
  declare collapsedRows: number[];
  /**
   * Object for stashing and restoring collapsed rows state.
   *
   * @type {object}
   */
  collapsedRowsStash: {
    stash: (forceRender?: boolean) => void;
    shiftStash: (baseIndex: number, targetIndex?: number | null, delta?: number) => void;
    applyStash: (forceRender?: boolean) => void;
    trimStash: (realElementIndex: number, amount: number) => void;
  };
  /**
   * Stashed copy of collapsed rows from the last stash operation.
   *
   * @type {Array|undefined}
   */
  declare lastCollapsedRows: number[] | undefined;
  /**
   * Whether this stash holds the selection's grid-tracking grow (see `collapsedRowsStash.stash()`).
   */
  #holdsGridTrackingFits = false;
  /**
   * Whether a collapse is putting a selection it stranded back on a row that is still shown (see
   * `#restoreSelection()`).
   */
  #isRestoringSelection = false;
  /**
   * The row objects each selection layer was on when the stash opened, or `null` (see
   * `#captureSelectionRecords()`). A header keeps its negative row number.
   */
  #selectionRecords: { layers: SelectionRecords[], state: SelectionState } | null = null;
  /**
   * Drops the press on a button that waits for its release (see `toggleState()`). The listeners of a press
   * that is still held go with the plugin's event manager when it is disabled or destroyed.
   */
  #disposePress: (() => void) | null = null;

  /**
   * Initializes the collapsing UI component and sets up the stash mechanism for preserving collapsed row state across operations.
   */
  constructor(nestedRowsPlugin: NestedRows, hotInstance: HotInstance) {
    super(nestedRowsPlugin, hotInstance);

    /**
     * Reference to the TrimRows plugin.
     */
    this.dataManager = this.plugin.dataManager!;
    this.collapsedRows = [];
    this.collapsedRowsStash = {
      stash: (forceRender = false) => {
        // Read before anything changes, and only by the stash that opens the bracket: a second
        // `stash()` before `applyStash()` runs on a grid the first one already expanded.
        if (this.lastCollapsedRows === undefined) {
          this.#selectionRecords = this.#captureSelectionRecords();
          this.lastCollapsedRows = this.collapsedRows.slice(0);
        } else {
          // The bracket is already open, so the parents it stashed are expanded and no longer in
          // `collapsedRows`. Replacing the stash with `collapsedRows` lost them: an `alter()` removing
          // several groups stashes once per group, and the parents stayed expanded. Only a parent
          // collapsed since the bracket opened is added.
          this.collapsedRows.forEach((row) => {
            if (!this.lastCollapsedRows!.includes(row)) {
              this.lastCollapsedRows!.push(row);
            }
          });
        }

        // The expand below is transient: `applyStash()` collapses the same parents again, after the
        // insert, removal or move it brackets - for a removal a tick later. A whole-column selection
        // must not grow onto that height, or its highlights reach past the rows the re-collapse takes
        // away (`TR was expected to be rendered but is not`). The grow is held until `applyStash()`,
        // which then fits the selection to the grid the operation actually left (DEV-152).
        // Held only when there is something to expand, so a stash with nothing collapsed - every row
        // removal stashes - cannot leave a hold behind on a path that never applies it.
        if (!this.#holdsGridTrackingFits && this.lastCollapsedRows.length > 0) {
          this.#holdsGridTrackingFits = true;
          this.hot.selection.suspendGridTrackingFits();
        }

        // Workaround for wrong indexes being set in the trimRows plugin
        this.#expandMultipleChildren(this.lastCollapsedRows ?? [], forceRender, true);
      },
      shiftStash: (baseIndex: number, targetIndex: number | null | undefined = undefined, delta = 1) => {
        const targetIdx = targetIndex === null || targetIndex === undefined ? Infinity : targetIndex;

        arrayEach(this.lastCollapsedRows ?? [], (elem: number, i: number) => {
          if (elem >= baseIndex && elem < targetIdx) {
            this.lastCollapsedRows![i] = elem + delta;
          }
        });
      },
      applyStash: (forceRender = true) => {
        let isCollapsed = false;

        try {
          this.#collapseMultipleChildren(this.lastCollapsedRows ?? [], forceRender, true);
          this.lastCollapsedRows = undefined;
          isCollapsed = true;
        } finally {
          // A re-collapse that threw drops the held grows: applying them runs the selection hooks.
          this.releaseGridTrackingFits(isCollapsed);
        }

        this.#restoreSelectionRecords();
      },
      trimStash: (realElementIndex: number, amount: number) => {
        rangeEach(realElementIndex, realElementIndex + amount - 1, (i: number) => {
          const indexOfElement = this.lastCollapsedRows!.indexOf(i);

          if (indexOfElement > -1) {
            this.lastCollapsedRows!.splice(indexOfElement, 1);
          }
        });
      }
    };
  }

  /**
   * Records the row OBJECT under every corner of the selection, so `applyStash()` can put the
   * selection back on the same rows once the operation the stash brackets is done (DEV-509).
   *
   * An insert, a removal or a detach changes the tree, so neither the visual nor the physical row
   * of a selected record survives it: the stash expands every parent, the operation shifts the
   * selection by a number measured in that expanded space (a removed parent counts as one row,
   * whatever its subtree), and the re-collapse runs afterwards, for a removal a tick later. The row
   * object is the one thing that stays the same.
   *
   * @returns {object|null} The row objects of each layer and the selection itself, or `null` when
   * there is no selection or a corner names no row.
   */
  #captureSelectionRecords(): { layers: SelectionRecords[], state: SelectionState } | null {
    const ranges = this.hot.getSelectedRange();

    if (!ranges || ranges.length === 0) {
      return null;
    }

    const toRecord = (row: number | null): RowObject | number | null => {
      if (row === null || row < 0) {
        return row;
      }

      const physicalRow = this.hot.toPhysicalRow(row);

      return physicalRow === null ? null : this.dataManager.getDataObject(physicalRow) ?? null;
    };
    const records = ranges.map(({ from, to, highlight }) => ({
      from: toRecord(from.row),
      to: toRecord(to.row),
      highlight: toRecord(highlight.row),
    }));
    const isResolved = records.every(({ from, to, highlight }) => from !== null && to !== null && highlight !== null);

    return isResolved ?
      { layers: records as SelectionRecords[], state: this.hot.selection.exportSelection() } : null;
  }

  /**
   * Forgets the rows the stash recorded for the selection. The plugin calls it when the user or the
   * app changes the selection while the stash is open (a new selection, a focus move, a drop that
   * is not a trim's repair), when it is disabled, and before a row move, which selects the moved
   * rows itself. The selection is then theirs, and `applyStash()` must not move it or bring it back.
   */
  dropSelectionRecords(): void {
    this.#selectionRecords = null;
  }

  /**
   * Puts the selection back on the rows it was on when the stash opened. It does nothing when one of
   * those rows is gone or hidden by a collapse (the operation removed it, or the selection was inside
   * the removed rows): what the operation left is then the answer, as before.
   */
  #restoreSelectionRecords(): void {
    const records = this.#selectionRecords;

    this.#selectionRecords = null;

    if (records === null || !this.hot.selection || !this.plugin.enabled) {
      return;
    }

    const toVisualRow = (record: RowObject | number): number | null => {
      if (typeof record === 'number') {
        return record;
      }

      const physicalRow = this.dataManager.getRowIndex(record);

      return physicalRow === null ? null : this.hot.toVisualRow(physicalRow);
    };
    const layers: Array<{ from: number, to: number, highlight: number } | null> = [];
    const gridTrackingLayers = new Set(records.state.rowExtentSpansGrid);

    for (let index = 0; index < records.layers.length; index++) {
      // A layer whose row extent tracks the grid keeps its extent through the grid-tracking repair, so
      // its corners do not decide the restore: a whole column ends on the last row, and a removal of
      // that row must not cancel the move of the other layers. Its focus still names a row and moves
      // with it (`relayRows()` reads only `highlight` for such a layer); a focus row that is gone
      // leaves the layer to the default repair.
      if (gridTrackingLayers.has(index)) {
        const highlight = toVisualRow(records.layers[index].highlight);

        layers.push(highlight === null ? null : { from: highlight, to: highlight, highlight });

        continue;
      }

      const from = toVisualRow(records.layers[index].from);
      const to = toVisualRow(records.layers[index].to);
      const highlight = toVisualRow(records.layers[index].highlight);

      if (from === null || to === null || highlight === null) {
        return;
      }

      layers.push({ from, to, highlight });
    }

    this.hot.selection.relayRows(layers, records.state);
  }

  /**
   * Runs a change of the tree and keeps the stashed parents on their row objects, so `applyStash()` collapses the same
   * parents after it. The change has to rewrite the cache of the data manager.
   *
   * @private
   * @param {Function} rewriteTree Changes the tree.
   */
  keepStashedParentsWhile(rewriteTree: () => void): void {
    const restoreStashedParents = this.captureStashedParents();

    rewriteTree();
    restoreStashedParents();
  }

  /**
   * Captures the row objects of the stashed parents, for a change of the tree that ends in another hook.
   *
   * @private
   * @returns {Function} Points the stash at the rows the same parents take after the change.
   */
  captureStashedParents(): () => void {
    const parents = (this.lastCollapsedRows ?? []).map(row => this.dataManager.getDataObject(row));

    return () => {
      this.lastCollapsedRows = parents
        .map(parent => this.dataManager.getRowIndex(parent))
        .filter((row): row is number => row !== null);
    };
  }

  /**
   * Releases the selection's grid-tracking grow this stash holds, if it holds it. `applyStash()` calls
   * it once the parents are collapsed again, so the held grow is applied to the re-collapsed grid.
   * `disablePlugin()` calls it for a stash that is never applied - a removal's deferred re-collapse
   * overtaken by a disable or an `updateSettings()` - so the hold cannot outlive the stash. Its expand
   * stays in place then, so the held grow is applied to the expanded grid. During a destroy `Core` has
   * already suspended the grow for good, so nothing is applied there.
   *
   * @param {boolean} applyPending Whether to apply the grows recorded while the hold lasted.
   */
  releaseGridTrackingFits(applyPending: boolean): void {
    if (!this.#holdsGridTrackingFits) {
      return;
    }

    this.#holdsGridTrackingFits = false;
    this.hot.selection?.resumeGridTrackingFits(applyPending);
  }

  /**
   * Collapse the children of the row passed as an argument.
   *
   * @param {number|object} row The parent row.
   * @param {boolean} [forceRender=true] Whether to render the table after the function ends.
   * @param {boolean} [doTrimming=true] I determine whether collapsing should envolve trimming rows.
   * @returns {Array}
   */
  collapseChildren(row: number, forceRender = true, doTrimming = true): number[] {
    return this.plugin.runOperation('collapse_rows', () => this.#collapseChildren(row, forceRender, doTrimming));
  }

  /**
   * The body of `collapseChildren()`, run inside its undo step.
   *
   * @param {number|object} row The parent row.
   * @param {boolean} forceRender Whether to render the table after the function ends.
   * @param {boolean} doTrimming Whether collapsing should trim the rows.
   * @returns {Array}
   */
  #collapseChildren(row: number, forceRender: boolean, doTrimming: boolean): number[] {
    const rowsToCollapse: number[] = [];
    let rowObject: Record<string, unknown> | null | undefined = null;
    let rowIndex: number | null = null;
    let rowsToTrim: number[] | null = null;

    if (isNaN(row)) {
      rowObject = row as unknown as Record<string, unknown>;
      rowIndex = this.dataManager.getRowIndex(rowObject);
    } else {
      rowObject = this.dataManager.getDataObject(row);
      rowIndex = row;
    }

    const hasChildren = !!rowObject && this.dataManager.hasChildren(rowObject);

    if (hasChildren) {
      arrayEach(rowObject!.__children as unknown[], (elem) => {
        const childIndex = this.dataManager.getRowIndex(elem);

        // Skip children the cache does not know about - `getRowIndex` returns `null` for a row
        // object that is no longer part of the current nested structure.
        if (childIndex !== null) {
          rowsToCollapse.push(childIndex);
        }
      });
    }

    rowsToTrim = this.collapseRows(rowsToCollapse, true, false);

    if (doTrimming) {
      this.trimRows(rowsToTrim);
    }

    if (forceRender) {
      this.renderTable();
    }

    // Only a row that actually has children can be collapsed. Without this check pressing Enter on a
    // leaf row header would record that leaf as a collapsed parent.
    if (hasChildren && rowIndex !== null && this.collapsedRows.indexOf(rowIndex) === -1) {
      this.collapsedRows.push(rowIndex);
    }

    return rowsToTrim;
  }

  /**
   * Collapse multiple children.
   *
   * @param {Array} rows Rows to collapse (including their children).
   * @param {boolean} [forceRender=true] `true` if the table should be rendered after finishing the function.
   * @param {boolean} [doTrimming=true] I determine whether collapsing should envolve trimming rows.
   */
  collapseMultipleChildren(rows: number[] | RowObject[], forceRender = true, doTrimming = true) {
    this.plugin.runOperation('collapse_rows', () => this.#collapseMultipleChildren(rows, forceRender, doTrimming));
  }

  /**
   * The body of `collapseMultipleChildren()`, run inside its undo step.
   *
   * @param {Array} rows Rows to collapse (including their children).
   * @param {boolean} forceRender `true` if the table should be rendered after finishing the function.
   * @param {boolean} doTrimming Whether collapsing should trim the rows.
   */
  #collapseMultipleChildren(rows: number[] | RowObject[], forceRender: boolean, doTrimming: boolean) {
    const rowsToTrim: number[] = [];

    arrayEach(rows as number[], (elem: number) => {
      // Not `push(...rows)`: a parent with many children would overflow the call stack.
      arrayEach(this.#collapseChildren(elem, false, false), (row: number) => {
        rowsToTrim.push(row);
      });
    });

    if (doTrimming) {
      this.trimRows(rowsToTrim);
    }

    if (forceRender) {
      this.renderTable();
    }
  }

  /**
   * Collapse a single row.
   *
   * @param {number} rowIndex Index of the row to collapse.
   * @param {boolean} [recursive=true] `true` if it should collapse the row's children.
   */
  collapseRow(rowIndex: number, recursive = true) {
    this.collapseRows([rowIndex], recursive);
  }

  /**
   * Collapse multiple rows.
   *
   * @param {Array} rowIndexes Array of row indexes to collapse.
   * @param {boolean} [recursive=true] `true` if it should collapse the rows' children.
   * @param {boolean} [doTrimming=true] I determine whether collapsing should envolve trimming rows.
   * @returns {Array} Rows prepared for trimming (or trimmed, if doTrimming == true).
   */
  collapseRows(rowIndexes: number[], recursive = true, doTrimming = false): number[] {
    const rowsToTrim: number[] = [];

    arrayEach(rowIndexes, (elem: number) => {
      rowsToTrim.push(elem);

      if (recursive) {
        this.collapseChildRows(elem, rowsToTrim);
      }
    });

    if (doTrimming) {
      this.trimRows(rowsToTrim);
    }

    return rowsToTrim;
  }

  /**
   * Collapse child rows of the row at the provided index.
   *
   * @param {number} parentIndex Index of the parent node.
   * @param {Array} [rowsToTrim=[]] Array of rows to trim. Defaults to an empty array.
   * @param {boolean} [recursive] `true` if the collapsing process should be recursive.
   * @param {boolean} [doTrimming=true] I determine whether collapsing should envolve trimming rows.
   */
  collapseChildRows(parentIndex: number, rowsToTrim: number[] = [], recursive?: boolean, doTrimming = false) {
    if (this.dataManager.hasChildren(parentIndex)) {
      const parentObject = this.dataManager.getDataObject(parentIndex);

      arrayEach(parentObject!.__children ?? [], (elem: unknown) => {
        const elemIndex = this.dataManager.getRowIndex(elem);

        if (elemIndex !== null) {
          rowsToTrim.push(elemIndex);
          this.collapseChildRows(elemIndex, rowsToTrim);
        }
      });
    }

    if (doTrimming) {
      this.trimRows(rowsToTrim);
    }
  }

  /**
   * Expand a single row.
   *
   * @param {number} rowIndex Index of the row to expand.
   * @param {boolean} [recursive=true] `true` if it should expand the row's children recursively.
   */
  expandRow(rowIndex: number, recursive = true) {
    this.expandRows([rowIndex], recursive);
  }

  /**
   * Expand multiple rows.
   *
   * @param {Array} rowIndexes Array of indexes of the rows to expand.
   * @param {boolean} [recursive=true] `true` if it should expand the rows' children recursively.
   * @param {boolean} [doTrimming=true] I determine whether collapsing should envolve trimming rows.
   * @returns {Array} Array of row indexes to be untrimmed.
   */
  expandRows(rowIndexes: number[], recursive = true, doTrimming = false): number[] {
    const rowsToUntrim: number[] = [];

    arrayEach(rowIndexes, (elem: number) => {
      rowsToUntrim.push(elem);

      if (recursive) {
        this.expandChildRows(elem, rowsToUntrim);
      }
    });

    if (doTrimming) {
      this.untrimRows(rowsToUntrim);
    }

    return rowsToUntrim;
  }

  /**
   * Expand child rows of the provided index.
   *
   * @param {number} parentIndex Index of the parent row.
   * @param {Array} [rowsToUntrim=[]] Array of the rows to be untrimmed.
   * @param {boolean} [recursive] `true` if it should expand the rows' children recursively.
   * @param {boolean} [doTrimming=false] I determine whether collapsing should envolve trimming rows.
   */
  expandChildRows(parentIndex: number, rowsToUntrim: number[] = [], recursive?: boolean, doTrimming = false) {
    if (this.dataManager.hasChildren(parentIndex)) {
      const parentObject = this.dataManager.getDataObject(parentIndex);

      arrayEach(parentObject!.__children ?? [], (elem: RowObject) => {
        if (!this.isAnyParentCollapsed(elem)) {
          const elemIndex = this.dataManager.getRowIndex(elem);

          if (elemIndex !== null) {
            rowsToUntrim.push(elemIndex);
            this.expandChildRows(elemIndex, rowsToUntrim);
          }
        }
      });
    }

    if (doTrimming) {
      this.untrimRows(rowsToUntrim);
    }
  }

  /**
   * Expand the children of the row passed as an argument.
   *
   * @param {number|object} row Parent row.
   * @param {boolean} [forceRender=true] Whether to render the table after the function ends.
   * @param {boolean} [doTrimming=true] If set to `true`, the trimming will be applied when the function finishes.
   * @returns {number[]}
   */
  expandChildren(row: number, forceRender = true, doTrimming = true): number[] {
    return this.plugin.runOperation('expand_rows', () => this.#expandChildren(row, forceRender, doTrimming));
  }

  /**
   * The body of `expandChildren()`, run inside its undo step.
   *
   * @param {number|object} row Parent row.
   * @param {boolean} forceRender Whether to render the table after the function ends.
   * @param {boolean} doTrimming Whether the rows should be untrimmed when the function finishes.
   * @returns {number[]}
   */
  #expandChildren(row: number, forceRender: boolean, doTrimming: boolean): number[] {
    const rowsToExpand: number[] = [];
    let rowObject: Record<string, unknown> | null | undefined = null;
    let rowIndex: number | null = null;
    let rowsToUntrim: number[] | null = null;

    if (isNaN(row)) {
      rowObject = row as unknown as Record<string, unknown>;
      rowIndex = this.dataManager.getRowIndex(row);
    } else {
      rowObject = this.dataManager.getDataObject(row);
      rowIndex = row;
    }

    const collapsedIndex = rowIndex === null ? -1 : this.collapsedRows.indexOf(rowIndex);

    // `indexOf` returns -1 for a row that is not collapsed, and `splice(-1, 1)` would drop the last
    // tracked parent instead of doing nothing.
    if (collapsedIndex > -1) {
      this.collapsedRows.splice(collapsedIndex, 1);
    }

    if (rowObject && this.dataManager.hasChildren(rowObject)) {
      arrayEach(rowObject.__children as unknown[], (elem) => {
        const childIndex = this.dataManager.getRowIndex(elem);

        if (childIndex !== null) {
          rowsToExpand.push(childIndex);
        }
      });
    }

    rowsToUntrim = this.expandRows(rowsToExpand, true, false);

    if (doTrimming) {
      this.untrimRows(rowsToUntrim);
    }

    if (forceRender) {
      this.renderTable();
    }

    return rowsToUntrim;
  }

  /**
   * Expand multiple rows' children.
   *
   * @param {Array} rows Array of rows which children are about to be expanded.
   * @param {boolean} [forceRender=true] `true` if the table should render after finishing the function.
   * @param {boolean} [doTrimming=true] `true` if the rows should be untrimmed after finishing the function.
   */
  expandMultipleChildren(rows: number[] | RowObject[], forceRender = true, doTrimming = true) {
    this.plugin.runOperation('expand_rows', () => this.#expandMultipleChildren(rows, forceRender, doTrimming));
  }

  /**
   * The body of `expandMultipleChildren()`, run inside its undo step.
   *
   * @param {Array} rows Array of rows which children are about to be expanded.
   * @param {boolean} forceRender `true` if the table should render after finishing the function.
   * @param {boolean} doTrimming `true` if the rows should be untrimmed after finishing the function.
   */
  #expandMultipleChildren(rows: number[] | RowObject[], forceRender: boolean, doTrimming: boolean) {
    const rowsToUntrim: number[] = [];

    arrayEach(rows as number[], (elem: number) => {
      // Not `push(...rows)`: a parent with many children would overflow the call stack.
      arrayEach(this.#expandChildren(elem, false, false), (row: number) => {
        rowsToUntrim.push(row);
      });
    });

    if (doTrimming) {
      this.untrimRows(rowsToUntrim);
    }

    if (forceRender) {
      this.renderTable();
    }
  }

  /**
   * Returns the physical indexes of the parent rows that are collapsed right now.
   *
   * The list is sorted ascending so hook payloads are stable and comparable between calls.
   *
   * @returns {number[]} Physical row indexes of collapsed parents.
   */
  getCollapsedParents(): number[] {
    return this.collapsedRows.slice().sort((a, b) => a - b);
  }

  /**
   * Collapses or expands the given parent rows and fires the matching pair of hooks.
   *
   * This is the single choke point for every collapse and expand in the plugin - the row header
   * button, the Enter shortcut, and the public plugin methods all run through it, so all of them
   * produce the same state change and the same hooks.
   *
   * @param {number[]} parents Physical row indexes of the parents to act on.
   * @param {string} action Either `'collapse'` or `'expand'`.
   * @param {boolean} [shouldRunHooks=true] `false` skips both hooks - used when replaying state that the
   * user already chose, such as restoring after an `updateSettings` call.
   * @param {boolean} [forceRender=true] `false` leaves the render to the caller, for the cases where one
   * runs right afterwards anyway.
   * @returns {boolean} `true` if the collapsed state actually changed.
   * @fires Hooks#beforeRowCollapse
   * @fires Hooks#afterRowCollapse
   * @fires Hooks#beforeRowExpand
   * @fires Hooks#afterRowExpand
   */
  toggleCollapsedRows(
    parents: number[],
    action: 'collapse' | 'expand',
    shouldRunHooks = true,
    forceRender = true
  ): boolean {
    return this.applyCollapsedRowsChange(parents, action, shouldRunHooks, forceRender).performed;
  }

  /**
   * Same as `toggleCollapsedRows`, but it also reports whether a `before*` hook blocked the action.
   *
   * A caller that performs two passes needs that apart from `performed`: `performed` is `false` both
   * when a hook blocked the change and when there was simply nothing to do, and those two cases call
   * for opposite decisions.
   *
   * @param {number[]} parents Physical row indexes of the parents to act on.
   * @param {string} action Either `'collapse'` or `'expand'`.
   * @param {boolean} [shouldRunHooks=true] `false` skips both hooks.
   * @param {boolean} [forceRender=true] `false` leaves the render to the caller.
   * @returns {{performed: boolean, vetoed: boolean}} `performed` says the collapsed state changed,
   * `vetoed` says a `before*` hook returned `false`.
   * @fires Hooks#beforeRowCollapse
   * @fires Hooks#afterRowCollapse
   * @fires Hooks#beforeRowExpand
   * @fires Hooks#afterRowExpand
   */
  applyCollapsedRowsChange(
    parents: number[],
    action: 'collapse' | 'expand',
    shouldRunHooks = true,
    forceRender = true
  ): { performed: boolean, vetoed: boolean } {
    // A user's collapse or expand is one undo step. A replay of a state chosen earlier (a settings
    // update, a data reload) runs hook-silent and is not recorded.
    if (!shouldRunHooks) {
      return this.#applyCollapsedRowsChange(parents, action, false, forceRender);
    }

    return this.plugin.runOperation(action === 'collapse' ? 'collapse_rows' : 'expand_rows',
      () => this.#applyCollapsedRowsChange(parents, action, true, forceRender));
  }

  /**
   * The body of `applyCollapsedRowsChange()`.
   *
   * @param {number[]} parents Physical row indexes of the parents to act on.
   * @param {string} action Either `'collapse'` or `'expand'`.
   * @param {boolean} shouldRunHooks `false` skips both hooks.
   * @param {boolean} forceRender `false` leaves the render to the caller.
   * @returns {{performed: boolean, vetoed: boolean}}
   */
  #applyCollapsedRowsChange(
    parents: number[],
    action: 'collapse' | 'expand',
    shouldRunHooks: boolean,
    forceRender: boolean
  ): { performed: boolean, vetoed: boolean } {
    const actionTranslator = actionDictionary.get(action);

    if (!actionTranslator) {
      throwWithCause(`Unsupported action is passed (${action}).`);
    }

    if (!Array.isArray(parents)) {
      return { performed: false, vetoed: false };
    }

    const isCollapse = action === 'collapse';
    // Two conditions, and both are about whether the user is the one collapsing.
    //
    // `shouldRunHooks` separates a gesture from a replay: every path that re-collapses a state the
    // user chose earlier - `updatePlugin()`, `#onAfterUpdateData()` - passes `false` here precisely
    // because it is not a new action. The marker is opt-IN rather than opt-out so that any collapse
    // path added later leaves the selection alone until it says otherwise.
    //
    // `isListening()` separates the grid from the page around it. `selectCell()` scrolls and takes
    // the focus, which is right when the user is working IN the grid and rude when they are not: an
    // app calling `collapseAll()` from its own toolbar button would otherwise have the focus yanked
    // off that button mid-keyboard-navigation. A grid the user is not in keeps the behaviour it has
    // always had - the core drops the stranded selection and nothing takes its place.
    //
    // Read before the trim: afterwards the highlight's visual row no longer names the record the
    // user picked.
    const selectionAnchor = isCollapse && shouldRunHooks && this.hot.isListening() ?
      this.#captureSelectionAnchor() : null;
    const currentCollapsedRows = this.getCollapsedParents();
    // The action is possible only when every index points at a row that really has children. An
    // impossible action still reports through the hooks, matching the CollapsibleColumns plugin.
    const actionPossible = parents.length > 0 && parents.every(parent => this.#isCollapsibleParent(parent));
    const destinationCollapsedRows = this.#getDestinationCollapsedRows(currentCollapsedRows, parents, isCollapse);

    if (shouldRunHooks) {
      const isActionAllowed = this.hot.runHooks(
        actionTranslator!.beforeHook,
        currentCollapsedRows,
        destinationCollapsedRows,
        actionPossible,
      );

      if (isActionAllowed === false) {
        return { performed: false, vetoed: true };
      }
    }

    if (actionPossible) {
      const changeCollapsedRows = () => {
        if (isCollapse) {
          this.#collapseMultipleChildren(parents, false, true);
        } else {
          this.#expandMultipleChildren(parents, false, true);
        }
      };

      // A collapse or an expand the user asked for changes which rows are shown, not which rows are
      // selected, so the selection follows its records across the trim (DEV-509): rows B, C, and D
      // selected and B expanded leaves B, its children, C, and D selected, where the visual
      // coordinates alone would leave B and its first two children. Gated on `shouldRunHooks` like
      // the anchor above: a replay of a state chosen earlier leaves the selection to its caller.
      if (shouldRunHooks) {
        this.hot.selection.followRecordsWhile('row', changeCollapsedRows);
      } else {
        changeCollapsedRows();
      }
    }

    const isActionPerformed = !this.#isSameCollapsedState(currentCollapsedRows);

    if (isActionPerformed && forceRender) {
      this.renderTable();
    }

    // After `collapsedRows` has been updated and the table repainted, so an `afterSelection`
    // consumer reading `getCollapsedParents()` sees the collapse that caused the move - and before
    // `afterRowCollapse`, so that hook reports the selection the user is left with.
    if (selectionAnchor !== null) {
      this.#restoreSelection(selectionAnchor);
    }

    if (shouldRunHooks) {
      this.hot.runHooks(
        actionTranslator!.afterHook,
        currentCollapsedRows,
        destinationCollapsedRows,
        actionPossible,
        isActionPerformed,
      );
    }

    return { performed: isActionPerformed, vetoed: false };
  }

  /**
   * Builds the collapsed-parents list the grid will hold once the action finishes.
   *
   * @param {number[]} currentCollapsedRows Physical indexes of the currently collapsed parents.
   * @param {number[]} parents Physical indexes of the parents being collapsed or expanded.
   * @param {boolean} isCollapse `true` for a collapse, `false` for an expand.
   * @returns {number[]} Physical row indexes, sorted ascending.
   */
  #getDestinationCollapsedRows(currentCollapsedRows: number[], parents: number[], isCollapse: boolean): number[] {
    const collapsible = parents.filter(parent => this.#isCollapsibleParent(parent));

    if (isCollapse) {
      const destination = currentCollapsedRows.slice();

      collapsible.forEach((parent) => {
        if (destination.indexOf(parent) === -1) {
          destination.push(parent);
        }
      });

      return destination.sort((a, b) => a - b);
    }

    return currentCollapsedRows.filter(parent => collapsible.indexOf(parent) === -1);
  }

  /**
   * Checks whether the physical row index points at a row that can be collapsed, meaning it exists
   * and has children.
   *
   * @param {number} parent Physical row index.
   * @returns {boolean}
   */
  #isCollapsibleParent(parent: number): boolean {
    if (!Number.isInteger(parent) || parent < 0) {
      return false;
    }

    const rowObject = this.dataManager.getDataObject(parent);

    return !!rowObject && this.dataManager.hasChildren(rowObject);
  }

  /**
   * Compares the collapsed-parents list against a snapshot taken before an action ran.
   *
   * @param {number[]} snapshot Physical row indexes captured before the action.
   * @returns {boolean} `true` when nothing changed.
   */
  #isSameCollapsedState(snapshot: number[]): boolean {
    const current = this.getCollapsedParents();

    return current.length === snapshot.length && current.every((row, index) => row === snapshot[index]);
  }

  /**
   * Tells whether a collapse is, right now, putting a selection it stranded back on a row that is
   * still shown. That move repairs a selection the user already had, so the plugin announces no row
   * level for it, whichever entry point collapsed: a user gesture announces the collapse itself, and
   * the public methods announce nothing.
   *
   * @returns {boolean}
   */
  isRestoringSelection(): boolean {
    return this.#isRestoringSelection;
  }

  /**
   * Collapse all collapsable rows.
   */
  collapseAll() {
    this.toggleCollapsedRows(this.#getTopLevelParents(), 'collapse');
  }

  /**
   * Expand all collapsable rows.
   *
   * Acts on the top-level parents, which leaves a parent that was collapsed inside another one
   * collapsed. Use `NestedRows#expandAll` to expand every level.
   */
  expandAll() {
    this.toggleCollapsedRows(this.#getTopLevelParents(), 'expand');
  }

  /**
   * Physical row indexes of every top-level row that has children.
   *
   * @returns {number[]}
   */
  #getTopLevelParents(): number[] {
    const data = this.dataManager.getData() ?? [];
    const parents: number[] = [];

    arrayEach(data, (elem: RowObject) => {
      if (this.dataManager.hasChildren(elem)) {
        const rowIndex = this.dataManager.getRowIndex(elem);

        if (rowIndex !== null) {
          parents.push(rowIndex);
        }
      }
    });

    return parents;
  }

  /**
   * Collapsed parents ordered from the shallowest to the deepest, so an ancestor is always handled
   * before its own descendants.
   *
   * @returns {number[]} Physical row indexes.
   */
  getCollapsedParentsShallowestFirst(): number[] {
    return this.getCollapsedParents()
      .map(row => ({ row, level: this.dataManager.getRowLevel(row) ?? 0 }))
      .sort((a, b) => a.level - b.level)
      .map(({ row }) => row);
  }

  /**
   * Records where the selection sits, so a collapse that trims it away can put it back somewhere.
   *
   * The PHYSICAL row is what is kept: the highlight stores a VISUAL row, and the trim is exactly
   * what invalidates that. Read from the ACTIVE range rather than the last one, because the active
   * layer is the one `Selection#deselectIfHighlightStranded()` judges - reading a different layer
   * would fire on a selection the core left alone, or stay silent on the one it dropped.
   *
   * @returns {{physicalRow: number, column: number}|null} The anchor, or `null` when there is no
   * selection or the highlight names no row.
   */
  #captureSelectionAnchor(): { physicalRow: number, column: number } | null {
    const highlight = this.hot.getSelectedRangeActive()?.highlight;

    // A highlight on a column header names no row, so a row trim cannot strand it.
    if (!highlight || highlight.row === null || highlight.row < 0 || highlight.col === null) {
      return null;
    }

    const physicalRow = this.hot.toPhysicalRow(highlight.row);

    if (physicalRow === null) {
      return null;
    }

    return { physicalRow, column: highlight.col };
  }

  /**
   * Puts the selection back on the nearest row that is still visible, when a collapse left the grid
   * with none at all.
   *
   * Collapsing is backed by a trimming map, so a collapsed row leaves visual index space altogether.
   * The selection holds a VISUAL row, which the trim invalidates, and
   * `Selection#deselectIfHighlightStranded()` then drops it: DOM focus falls back to `<body>` and the
   * grid stops answering the keyboard until the user clicks into it again.
   *
   * The walk starts at the record the user actually picked, and only then climbs to its ancestors.
   * Starting at the parent is wrong, because the core drops a selection for two different reasons:
   * the picked row was trimmed, OR it survived while rows ABOVE it were trimmed, which slides its
   * visual index down until the stored one is past the last row. In that second case the record is
   * still on screen - collapsing one section must not move the user onto the parent of another.
   *
   * From there it keeps climbing until a row with a visual index turns up, rather than stopping at
   * the first ancestor this plugin did not collapse: another trimming map can be hiding it, since
   * Filters, `trimRows` and Pagination all share this index space.
   *
   * Only the "dropped it entirely" case is filled in. A selection whose extent tracks the grid - a
   * full-column selection anchored in the column header, or a select-all - is CLAMPED by the core
   * rather than dropped, and survives the trim in a form the user still recognises; replacing that
   * with a single cell would throw away a repair the core deliberately made.
   *
   * @param {{physicalRow: number, column: number}} anchor Where the selection was before the trim.
   */
  #restoreSelection(anchor: { physicalRow: number, column: number }) {
    if (this.hot.getSelectedRangeActive()) {
      return;
    }

    let physicalRow: number | null = anchor.physicalRow;

    while (physicalRow !== null) {
      const visualRow = this.hot.toVisualRow(physicalRow);

      if (visualRow !== null) {
        this.#isRestoringSelection = true;

        try {
          this.hot.selectCell(visualRow, anchor.column);
        } finally {
          this.#isRestoringSelection = false;
        }

        return;
      }

      const parent = this.dataManager.getRowParent(physicalRow);

      physicalRow = parent === null ? null : this.dataManager.getRowIndex(parent);
    }
  }

  /**
   * Trim rows.
   *
   * @param {Array} rows Physical row indexes.
   */
  trimRows(rows: number[]) {
    this.hot.batchExecution(() => {
      arrayEach(rows, (physicalRow: number) => {
        this.plugin.collapsedRowsMap!.setValueAtIndex(physicalRow, true);
      });
    }, true);
  }

  /**
   * Untrim rows.
   *
   * @param {Array} rows Physical row indexes.
   */
  untrimRows(rows: number[]) {
    this.hot.batchExecution(() => {
      arrayEach(rows, (physicalRow: number) => {
        this.plugin.collapsedRowsMap!.setValueAtIndex(physicalRow, false);
      });
    }, true);
  }

  /**
   * Check if all child rows are collapsed.
   *
   * @private
   * @param {number|object|null} row The parent row. `null` for the top level.
   * @returns {boolean}
   */
  areChildrenCollapsed(row: number): boolean {
    let rowObj: Record<string, unknown> | null | undefined = isNaN(row)
      ? row as unknown as Record<string, unknown>
      : this.dataManager.getDataObject(row);
    let allCollapsed = true;

    // Checking the children of the top-level "parent"
    if (rowObj === null || rowObj === undefined) {
      rowObj = {
        __children: this.dataManager.data
      };

    }

    if (rowObj && this.dataManager.hasChildren(rowObj)) {
      arrayEach(rowObj.__children as unknown[], (elem) => {
        const rowIndex = this.dataManager.getRowIndex(elem);

        if (rowIndex === null || !this.plugin.collapsedRowsMap!.getValueAtIndex(rowIndex)) {
          allCollapsed = false;

          return false;
        }
      });
    }

    return allCollapsed;
  }

  /**
   * Check if any of the row object parents are collapsed.
   *
   * @private
   * @param {object} rowObj Row object.
   * @returns {boolean}
   */
  isAnyParentCollapsed(rowObj: RowObject | null): boolean {
    let parent: RowObject | null = rowObj;

    while (parent !== null) {
      parent = this.dataManager.getRowParent(parent);
      const parentIndex = this.dataManager.getRowIndex(parent);

      if (parentIndex !== null && this.collapsedRows.indexOf(parentIndex) > -1) {
        return true;
      }
    }

    return false;
  }

  /**
   * Toggle collapsed state. Callback for the `beforeOnCellMousedown` hook. A press on the button is
   * claimed at once, so it selects nothing, but the row toggles when the pointer is released over the same
   * button: moving it off before letting go cancels the toggle. A tap toggles at once, because Walkontable
   * replays it at `touchend`.
   *
   * @private
   * @param {MouseEvent} event `mousedown` event.
   * @param {object} coords Coordinates of the clicked cell/header.
   */
  toggleState(event: Event, coords: CellCoords, _TD?: HTMLTableCellElement) {
    if ((coords as { col: number }).col >= 0) {
      return;
    }

    const row = this.translateTrimmedRow((coords as { row: number }).row);

    // By ancestor, not by the target's own class: the button hosts a real icon element whose
    // markup a theme `icons` renderer may extend, and the press may then target that markup.
    if (eventTargetEl(event)!.closest(`.${HeadersUI.CSS_CLASSES.button}`) !== null) {
      if (hasTouchList(event)) {
        // A tap acts at once. A long press is replayed with the finger still down and acts on nothing.
        if (!isLongPressReplay(event)) {
          this.#toggleByUser(row);
        }

      } else {
        this.#armPress(event as MouseEvent, row);
      }

      stopImmediatePropagation(event);
    }
  }

  /**
   * Toggles a parent the way the button does.
   *
   * @param {number} physicalRow Physical row index of the parent.
   */
  #toggleByUser(physicalRow: number) {
    this.plugin.toggleParentByUser(physicalRow, this.areChildrenCollapsed(physicalRow) ? 'expand' : 'collapse');
  }

  /**
   * Waits for the release of a press on a button, and toggles the row there when it is over the button of
   * the same row.
   *
   * @param {MouseEvent} event The `mousedown` event.
   * @param {number} physicalRow Physical row index of the pressed parent.
   */
  #armPress(event: MouseEvent, physicalRow: number) {
    // The header resolves to the same row at the release, whatever node a render put there.
    const isSameButton = (releaseTarget: HTMLElement | null) => {
      const button = releaseTarget?.closest<HTMLElement>(`.${HeadersUI.CSS_CLASSES.button}`) ?? null;
      const header = button?.closest<HTMLElement>('th') ?? null;
      const coords = getCoordsWithinGrid(this.hot, header);

      return !!coords && coords.col !== null && coords.col < 0 && coords.row !== null &&
        this.translateTrimmedRow(coords.row) === physicalRow;
    };

    this.#disposePress?.();
    this.#disposePress = armPressRelease(this.plugin.eventManager, this.hot.rootDocument, event, {
      isSame: isSameButton,
      onRelease: () => {
        this.#disposePress = null;
        this.#toggleByUser(physicalRow);
      },
      onCancel: () => {
        this.#disposePress = null;
      },
    });
  }

  /**
   * Translate visual row after trimming to physical base row index.
   *
   * @private
   * @param {number} row Row index.
   * @returns {number} Base row index.
   */
  translateTrimmedRow(row: number): number {
    return this.hot.toPhysicalRow(row);
  }

  /**
   * Translate physical row after trimming to visual base row index.
   *
   * @private
   * @param {number} row Row index.
   * @returns {number} Base row index.
   */
  untranslateTrimmedRow(row: number): number {
    return this.hot.toVisualRow(row);
  }

  /**
   * Helper function to render the table.
   *
   * @private
   */
  renderTable() {
    this.hot.render();
  }
}

export default CollapsingUI;
