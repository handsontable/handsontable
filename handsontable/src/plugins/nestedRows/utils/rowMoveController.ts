import type { HotInstance } from '../../../core/types';
import { isUndefined } from '../../../helpers/mixed';
import { warn } from '../../../helpers/console';
import { toSingleLine } from '../../../helpers/templateLiteralTag';
import { recordMetaRowsShift } from '../../../dataMap/dataJournal';
import type { CellMetaKeyStateEntry } from '../../../dataMap/metaManager/metaLayers/cellMeta';
import type { TreeMoveOrigin, TreeMovePosition, TreeMoves } from '../../../utils/manualMove/keyboardMove';
import type { NestedRowsShape } from '../data/dataManager';
import { getSingleRowMoves } from './singleRowMoves';
import type { SingleRowMove } from './singleRowMoves';
import type { IndexMap } from '../../../translations';

interface CollapsedRowsStash {
  stash(): void;
  applyStash(flag: boolean): void;
}

interface CollapsingUI {
  areChildrenCollapsed(parent: Record<string, unknown> | null): boolean;
  collapsedRowsStash: CollapsedRowsStash;
  keepStashedParentsWhile(rewriteTree: () => void): void;
  dropSelectionRecords(): void;
}

interface DataManager {
  translateTrimmedRow(rowIndex: number): number;
  isParent(physicalRowIndex: number): boolean;
  isRowHighestLevel(physicalRowIndex: number): boolean;
  getRowParent(index: number): Record<string, unknown> | null;
  getRowIndex(object: Record<string, unknown> | null): number | null;
  getDataObject(physicalRowIndex: number): Record<string, unknown> | null;
  countChildren(object: Record<string, unknown> | null): number;
  moveRow(
    fromPhysicalIndex: number, toPhysicalIndex: number, movedToCollapsed: boolean, moveToLastChild: boolean
  ): void;
  rewriteCache(): void;
  untranslateTrimmedRow(index: number): number;
  captureRowState(): () => void;
  captureShape(previous: unknown): NestedRowsShape | undefined;
  canRestoreShape(shape: NestedRowsShape): boolean;
  restoreShape(shape: NestedRowsShape): void;
  getRowTreePath(physicalRow: number): number[] | null;
  getRowTreePosition(physicalRow: number): { level: number, position: number, setSize: number } | null;
}

interface NestedRowsPlugin {
  hot: HotInstance;
  dataManager: DataManager;
  collapsingUI: CollapsingUI;
  collapsedRowsMap: IndexMap | null;
}

/**
 * Helper class for the row-move-related operations. It makes the moves of a drag, and tells the keyboard move and the
 * menu items of ManualRowMove where a row can go (`TreeMoves`).
 *
 * @private
 * @class RowMoveController
 */
export default class RowMoveController implements TreeMoves {
  /**
   * Reference to the Nested Rows plugin instance.
   *
   * @type {NestedRows}
   */
  declare plugin: NestedRowsPlugin;
  /**
   * Reference to the Handsontable instance.
   *
   * @type {Handsontable.Core}
   */
  declare hot: HotInstance;
  /**
   * Reference to the Data Manager class instance.
   *
   * @type {DataManager}
   */
  declare dataManager: DataManager;
  /**
   * Reference to the Collapsing UI class instance.
   *
   * @type {CollapsingUI}
   */
  declare collapsingUI: CollapsingUI;
  /**
   * Flag indicating if the rows were moved to a collapsed parent.
   *
   * @type {boolean}
   */
  movedToCollapsed: boolean = false;
  /**
   * Returns the text that names a row in an announcement.
   */
  #getRowLabel: (physicalRow: number) => string;
  /**
   * Whether a move made through `run()` is in progress. It keeps the shape of the selection, where a drag selects the
   * moved rows from the first column to the last.
   */
  #isRunning = false;
  /**
   * Whether a move is changing the tree now.
   */
  #isRewriting = false;
  /**
   * Whether the last move made through `run()` moved the rows. `dragRows()` cannot tell: it returns `false` for a move
   * the tree made and for one it refused.
   */
  #hasMoved = false;
  /**
   * The tree the next move puts back, or `null` when the next move is an ordinary one.
   */
  #shapeToRestore: NestedRowsShape | null = null;
  /**
   * The single row moves the current move is made of, by physical index, while `afterRowMove` runs. `null` otherwise.
   */
  #reportedMoves: SingleRowMove[] | null = null;

  /**
   * Initializes the row move controller with references to the NestedRows plugin, the Handsontable instance, the data manager, and the collapsing UI.
   */
  constructor(plugin: NestedRowsPlugin, getRowLabel: (physicalRow: number) => string) {
    this.#getRowLabel = getRowLabel;
    this.plugin = plugin;
    this.hot = plugin.hot;
    this.dataManager = plugin.dataManager;
    this.collapsingUI = plugin.collapsingUI;
  }

  /**
   * Moves the rows in the tree. ManualRowMove calls it in place of its own move, once every `beforeRowMove` listener let
   * the move through.
   *
   * @param {Array} rows Array of visual row indexes to be moved.
   * @param {number} finalIndex Visual row index, being a start index for the moved rows. Points to where the elements
   *   will be placed after the moving action. To check the visualization of the final index, please take a look at
   *   [documentation](@/guides/rows/row-moving/row-moving.md).
   * @param {undefined|number} dropIndex Visual row index, being a drop index for the moved rows. Points to where we
   *   are going to drop the moved elements. To check visualization of drop index please take a look at
   *   [documentation](@/guides/rows/row-moving/row-moving.md).
   * @param {boolean} movePossible Indicates if it's possible to move rows to the desired position.
   * @fires Hooks#afterRowMove
   */
  makeMove(rows: number[], finalIndex: number, dropIndex: number | undefined, movePossible: boolean) {
    const improperUsage = this.displayAPICompatibilityWarning({ rows, finalIndex, dropIndex, movePossible });

    if (improperUsage) {
      return;
    }

    const physicalStartIndexes = rows.map(row => this.dataManager.translateTrimmedRow(row));
    let targetParent: Record<string, unknown> | null = null;
    let moves: SingleRowMove[];

    this.movedToCollapsed = false;

    if (this.#shapeToRestore !== null) {
      const shape = this.#shapeToRestore;

      moves = this.#rewriteTree(physicalStartIndexes, () => {
        this.dataManager.restoreShape(shape);
      });

    } else {
      const { physicalDropIndex } = this.#resolveDrop(dropIndex ?? 0, this.#isRunning);

      if (physicalStartIndexes.some(physicalRow => !this.shouldAllowMoving(physicalRow, physicalDropIndex))) {
        return;
      }

      targetParent = this.getTargetParent(physicalDropIndex === this.hot.countSourceRows(), physicalDropIndex);

      this.movedToCollapsed = this.collapsingUI.areChildrenCollapsed(targetParent);
      moves = this.#rewriteTree(physicalStartIndexes, () => {
        this.moveRows(physicalStartIndexes, physicalDropIndex, targetParent);
        this.dataManager.rewriteCache();
      });
    }

    this.#reportedMoves = moves;

    try {
      this.hot.runHooks('afterRowMove',
        rows, finalIndex, dropIndex, movePossible, movePossible && this.isRowOrderChanged(rows, finalIndex));
    } finally {
      this.#reportedMoves = null;
    }

    // Not necessary - added to keep compatibility with other plugins (namely: columnSummary).
    this.hot.render();

    if (!this.#isRunning) {
      this.selectCells(rows, dropIndex, targetParent);
    }
  }

  /**
   * Gets the moves of single rows the current move is made of, one after another, by physical index. The visual indexes
   * `afterRowMove` gets do not name the real places once other rows are trimmed or hidden between them.
   *
   * @returns {SingleRowMove[]|null} `null` when no move is being reported through `afterRowMove`.
   */
  getReportedMoves(): SingleRowMove[] | null {
    return this.#reportedMoves;
  }

  /**
   * Tells whether the rows can move at all: a parent and a top-level row cannot.
   *
   * @param {number[]} rows The visual indexes of the rows.
   * @returns {boolean}
   */
  canMove(rows: number[]): boolean {
    return rows.every((row) => {
      const physicalRow = this.dataManager.translateTrimmedRow(row);

      return !this.dataManager.isParent(physicalRow) && !this.dataManager.isRowHighestLevel(physicalRow);
    });
  }

  /**
   * Tells whether a drop of rows that can move is allowed, and leaves them visible. A drag may drop rows into a
   * collapsed parent, where they disappear. A step never does: the rows could not go any further from there.
   *
   * @param {number} dropIndex The visual drop index.
   * @returns {boolean}
   */
  canDrop(dropIndex: number): boolean {
    const { physicalDropIndex } = this.#resolveDrop(dropIndex, true);

    if (physicalDropIndex === 0) {
      return false;
    }

    return !this.collapsingUI.areChildrenCollapsed(
      this.getTargetParent(physicalDropIndex === this.hot.countSourceRows(), physicalDropIndex));
  }

  /**
   * Gets the drop index a step uses instead of the one it found. They differ when hidden rows are in front of the drop
   * index, and the rows would get a parent that nobody sees: the step drops them in front of those hidden rows.
   *
   * @param {number} dropIndex The visual drop index.
   * @returns {number}
   */
  getStepDropIndex(dropIndex: number): number {
    return this.#resolveDrop(dropIndex, true).dropIndex;
  }

  /**
   * Gets the drop index `dragRows()` uses instead of the one it was called with, so the final index, the hooks and the
   * selection agree with the place the rows take. See `getStepDropIndex()`.
   *
   * @param {number} dropIndex The visual drop index.
   * @returns {number}
   */
  getDropIndex(dropIndex: number): number {
    // The way back to a recorded shape is exact already.
    return this.#shapeToRestore === null ? this.#resolveDrop(dropIndex, this.#isRunning).dropIndex : dropIndex;
  }

  /**
   * Runs `drag`, a `dragRows()` call, and tells whether it moved the rows. The selection stays on the rows it was on.
   *
   * @param {Function} drag Makes the move.
   * @returns {boolean} `true` when the rows moved.
   */
  run(drag: () => void): boolean {
    this.#hasMoved = false;
    this.#isRunning = true;

    try {
      drag();
    } finally {
      this.#isRunning = false;
    }

    return this.#hasMoved;
  }

  /**
   * Tells whether the last `run()` moved the rows, also when a listener of the move hooks threw.
   *
   * @returns {boolean}
   */
  hasMoved(): boolean {
    return this.#hasMoved;
  }

  /**
   * Tells whether a move is changing the tree now. It expands and collapses the parents meanwhile, which can drop the
   * selection for that time.
   *
   * @returns {boolean}
   */
  isRewriting(): boolean {
    return this.#isRewriting;
  }

  /**
   * Records where the rows are in the tree, so that a canceled move can put them back. A visual index does not say it:
   * the same index can belong to another parent.
   *
   * @param {number[]} rows The visual indexes of the rows.
   * @returns {TreeMoveOrigin}
   */
  captureOrigin(rows: number[]): TreeMoveOrigin {
    return { paths: this.#readPaths(rows), shape: this.dataManager.captureShape(undefined) };
  }

  /**
   * Tells whether the rows are at the recorded place.
   *
   * @param {TreeMoveOrigin} origin The recorded place.
   * @param {number[]} rows The visual indexes of the rows.
   * @returns {boolean}
   */
  isAtOrigin(origin: TreeMoveOrigin, rows: number[]): boolean {
    return this.#readPaths(rows) === origin.paths;
  }

  /**
   * Puts the tree back as it was when the place was recorded. Data replaced since holds other row objects: the move back
   * is then an ordinary one.
   *
   * @param {TreeMoveOrigin} origin The recorded place.
   * @param {Function} drag Makes the move.
   * @returns {boolean} `true` when the rows moved.
   */
  restore(origin: TreeMoveOrigin, drag: () => void): boolean {
    const shape = origin.shape as NestedRowsShape | undefined;

    this.#shapeToRestore = shape && this.dataManager.canRestoreShape(shape) ? shape : null;

    try {
      return this.run(drag);
    } finally {
      this.#shapeToRestore = null;
    }
  }

  /**
   * Gets where a row sits in the tree, for the announcement of a step.
   *
   * @param {number} row The visual index of the row.
   * @returns {TreeMovePosition|null} `null` when there is no parent to name, such as one that another plugin trims or
   * hides.
   */
  getPosition(row: number): TreeMovePosition | null {
    const physicalRow = this.dataManager.translateTrimmedRow(row);
    const treePosition = this.dataManager.getRowTreePosition(physicalRow);
    const parentRow = this.dataManager.getRowIndex(this.dataManager.getRowParent(physicalRow));

    if (treePosition === null || parentRow === null || !this.#isShown(parentRow)) {
      return null;
    }

    return {
      parent: this.#getRowLabel(parentRow),
      level: treePosition.level,
      childPosition: treePosition.position,
      childCount: treePosition.setSize,
    };
  }

  /**
   * Reads the paths of the rows in the tree.
   *
   * @param {number[]} rows The visual indexes of the rows.
   * @returns {string}
   */
  #readPaths(rows: number[]): string {
    return rows
      .map(row => this.dataManager.getRowTreePath(this.dataManager.translateTrimmedRow(row))?.join() ?? '')
      .join('|');
  }

  /**
   * Captures the cell meta of the moved rows by row object.
   *
   * @param {number[]} physicalRows The physical indexes of the moved rows before the move.
   * @returns {Function} Moves the cell meta to the new places of the rows. Call it once the rows that are trimmed are up
   * to date, because the cell meta is written by visual index.
   */
  #captureCellsMeta(physicalRows: number[]): () => void {
    const metaManager = this.hot._getMetaManager();
    const movedRows = physicalRows.map((physicalRow) => {
      const keyStates: CellMetaKeyStateEntry[] = [];

      metaManager.captureRowMetaKeyStates(physicalRow, keyStates);

      return {
        physicalRow,
        row: this.dataManager.getDataObject(physicalRow),
        cells: metaManager.getCellsMetaAtRowWithPhysicalColumns(physicalRow),
        trimmedCellsKeyStates: keyStates
          .filter(({ physicalColumn }) => this.hot.columnIndexMapper.isTrimmed(physicalColumn)),
      };
    });

    return () => {
      const moves = movedRows.flatMap(({ physicalRow, row, cells, trimmedCellsKeyStates }) => {
        const finalRow = this.dataManager.getRowIndex(row);

        return finalRow === null ? [] : [{ from: physicalRow, to: finalRow, cells, trimmedCellsKeyStates }];
      });

      // Every removal is recorded right before its insertion: UndoRedo reads only such a pair as a move of the data, and
      // maps a cell that a listener writes in the same step through it.
      const singleMoves = getSingleRowMoves(moves);

      singleMoves.forEach(({ from, to }) => {
        recordMetaRowsShift(this.hot, false, from, 1, true);
        metaManager.removeRow(from, 1);
        recordMetaRowsShift(this.hot, true, to, 1, true);
        metaManager.createRow(to, 1);
      });

      // A row that stayed at its index still has its cell meta. Written again, it would be recorded for an undo that
      // removes it.
      const movedTo = new Set(singleMoves.map(({ finalRow }) => finalRow));

      moves.filter(({ to }) => movedTo.has(to)).forEach(({ to, cells, trimmedCellsKeyStates }) => {
        cells
          .filter(({ physicalColumn }) => !this.hot.columnIndexMapper.isTrimmed(physicalColumn))
          .forEach(({ physicalColumn, meta }) => {
            this.hot.setCellMetaObject(
              this.hot.toVisualRow(to), this.hot.toVisualColumn(physicalColumn) ?? physicalColumn, meta);
          });

        this.#writeTrimmedCellsMeta(to, trimmedCellsKeyStates);
      });
    };
  }

  /**
   * Writes the cell meta of a moved row in the trimmed columns. Such a column has no visual index, so
   * `setCellMetaObject()` would write to another column, and no listener could be told which cell it is.
   *
   * @param {number} physicalRow The physical index of the row after the move.
   * @param {CellMetaKeyStateEntry[]} keyStates The cell meta of the row before the move.
   */
  #writeTrimmedCellsMeta(physicalRow: number, keyStates: CellMetaKeyStateEntry[]) {
    const metaManager = this.hot._getMetaManager();

    keyStates.forEach(({ physicalColumn, key, state }) => {
      const before = metaManager.getCellMetaKeyState(physicalRow, physicalColumn, key);

      metaManager.applyCellMetaKeyState(physicalRow, physicalColumn, key, state);
      this.hot._getOperationScope().record({ type: 'meta', physicalRow, physicalColumn, key, before, after: state });
    });
  }

  /**
   * Converts a visual drop index into the physical one. The drop index after the last row is the end of the source.
   *
   * @param {number|undefined} dropIndex The visual drop index.
   * @returns {number}
   */
  #getPhysicalDropIndex(dropIndex: number | undefined): number {
    return dropIndex === this.hot.countRows() ?
      this.hot.countSourceRows() : this.dataManager.translateTrimmedRow(dropIndex ?? 0);
  }

  /**
   * Finds where rows dropped at the visual index go. When the rows before the drop index are trimmed or hidden, the
   * place belongs to the parent of the last of them, which can be a parent that nobody sees. The rows go right behind
   * the shown row above instead, and with no such row the drop is refused.
   *
   * @param {number} dropIndex The visual drop index.
   * @param {boolean} isStep Whether a step makes the drop. A drag can drop into a collapsed parent, a step cannot.
   * @returns {{ dropIndex: number, physicalDropIndex: number }} The visual and the physical drop index to use. The
   * physical one is `0` for a refused drop.
   */
  #resolveDrop(dropIndex: number, isStep: boolean): { dropIndex: number, physicalDropIndex: number } {
    const physicalDropIndex = this.#getPhysicalDropIndex(dropIndex);

    if (!this.#hasUnseenTargetParent(physicalDropIndex, isStep)) {
      return { dropIndex, physicalDropIndex };
    }

    const rowAbove = this.#getShownRowAbove(dropIndex);

    // TrimRows and HiddenRows can leave out a parent and keep its children. The rows then stay among those.
    if ((rowAbove === null || !isStep) && this.#isShownChild(physicalDropIndex)) {
      return { dropIndex, physicalDropIndex };
    }

    if (rowAbove === null) {
      return { dropIndex, physicalDropIndex: 0 };
    }

    const physicalRowAbove = this.dataManager.translateTrimmedRow(rowAbove);
    const rowObject = this.dataManager.getDataObject(physicalRowAbove);
    // A drag behind a collapsed parent goes behind the rows it collapsed.
    const collapsedCount = !isStep && this.dataManager.isParent(physicalRowAbove) &&
      this.collapsingUI.areChildrenCollapsed(rowObject) ? this.dataManager.countChildren(rowObject) : 0;

    let behindRowAbove = physicalRowAbove + collapsedCount + 1;

    // The collapsed rows can end with a parent nobody sees either: the place in front of it
    // names the collapsed parent, which takes the rows as its last children.
    while (behindRowAbove > physicalRowAbove + 1 && this.#hasUnseenTargetParent(behindRowAbove, isStep)) {
      behindRowAbove -= 1;
    }

    return { dropIndex: rowAbove + 1, physicalDropIndex: behindRowAbove };
  }

  /**
   * Tells whether the row is shown and has a parent.
   *
   * @param {number} physicalRow The physical index of the row.
   * @returns {boolean}
   */
  #isShownChild(physicalRow: number): boolean {
    return physicalRow < this.hot.countSourceRows() && this.dataManager.getRowParent(physicalRow) !== null &&
      this.#isShown(physicalRow);
  }

  /**
   * Tells whether rows dropped at the index would get a parent that nobody sees.
   *
   * @param {number} physicalDropIndex The physical drop index.
   * @param {boolean} isStep Whether a step makes the drop. For a drag, a parent inside a collapsed one counts as seen.
   * @returns {boolean}
   */
  #hasUnseenTargetParent(physicalDropIndex: number, isStep: boolean): boolean {
    if (physicalDropIndex === 0) {
      return false;
    }

    const targetParent = this.getTargetParent(physicalDropIndex === this.hot.countSourceRows(), physicalDropIndex);
    // A top-level row without children becomes the parent of the rows dropped behind it.
    const parentRow = this.dataManager.getRowIndex(targetParent) ?? physicalDropIndex - 1;

    return !this.#isShown(parentRow) && (isStep || !this.#isOnlyCollapsed(parentRow));
  }

  /**
   * Tells whether nothing but a collapsed parent keeps the row out of view.
   *
   * @param {number} physicalRow The physical index of the row.
   * @returns {boolean}
   */
  #isOnlyCollapsed(physicalRow: number): boolean {
    const { trimmingMapsCollection, hidingMapsCollection } = this.hot.rowIndexMapper;

    return ![trimmingMapsCollection, hidingMapsCollection]
      .flatMap(collection => Array.from<IndexMap>(collection.collection.values()))
      .some(map => map !== this.plugin.collapsedRowsMap && map.getValueAtIndex(physicalRow) === true);
  }

  /**
   * Gets the closest row above the drop index that is not hidden. A trimmed row has no visual index, so it is never one.
   *
   * @param {number} dropIndex The visual drop index.
   * @returns {number|null} The visual index of the row, or `null` when there is none.
   */
  #getShownRowAbove(dropIndex: number): number | null {
    let row = dropIndex - 1;

    while (row >= 0 && !this.#isShown(this.dataManager.translateTrimmedRow(row))) {
      row -= 1;
    }

    return row < 0 ? null : row;
  }

  /**
   * Tells whether the user can see the row: it is neither trimmed nor hidden.
   *
   * @param {number} physicalRow The physical index of the row.
   * @returns {boolean}
   */
  #isShown(physicalRow: number): boolean {
    return !this.hot.rowIndexMapper.isTrimmed(physicalRow) && !this.hot.rowIndexMapper.isHidden(physicalRow);
  }

  /**
   * Changes the tree, and keeps what is stored next to it on its rows: the collapsed parents, the values of the row
   * index maps, and the cell meta of the moved rows.
   *
   * @param {number[]} physicalRows The physical indexes of the moved rows before the change.
   * @param {Function} rewriteTree Changes the tree and its cache.
   * @returns {SingleRowMove[]} The moves of single rows the change is made of.
   */
  #rewriteTree(physicalRows: number[], rewriteTree: () => void): SingleRowMove[] {
    const movedRows = physicalRows.map(from => ({ from, row: this.dataManager.getDataObject(from) }));

    this.#isRewriting = true;

    try {
      // Stash the current state of collapsed rows
      this.collapsingUI.collapsedRowsStash.stash();

      try {
        // The physical indexes stay in place while the rows move under them, so each of these follows the row objects.
        const restoreRowState = this.dataManager.captureRowState();
        const restoreCellsMeta = this.#captureCellsMeta(physicalRows);

        this.collapsingUI.keepStashedParentsWhile(rewriteTree);
        this.#hasMoved = true;
        restoreRowState();
        restoreCellsMeta();

      } finally {
        if (!this.#isRunning) {
          // A drag selects the moved rows after the move, so the stash does not put the selection back on the rows it
          // was on before.
          this.collapsingUI.dropSelectionRecords();
        }

        // A cell meta listener can throw: the parents collapse again all the same.
        this.collapsingUI.collapsedRowsStash.applyStash(false);
      }

    } finally {
      this.#isRewriting = false;
    }

    return getSingleRowMoves(movedRows.flatMap(({ from, row }) => {
      const to = this.dataManager.getRowIndex(row);

      return to === null ? [] : [{ from, to }];
    }));
  }

  /**
   * Display a `dragRows`/`moveRows` method compatibility warning if needed.
   *
   * @param {object} beforeMoveRowHookArgs A set of arguments from the `beforeMoveRow` hook.
   * @returns {boolean} `true` if is a result of an improper usage of the moving API.
   */
  displayAPICompatibilityWarning(beforeMoveRowHookArgs: Record<string, unknown>) {
    const {
      rows,
      finalIndex,
      dropIndex,
      movePossible
    } = beforeMoveRowHookArgs;
    let shouldTerminate = false;

    if (isUndefined(dropIndex)) {
      warn(toSingleLine`Since version 8.0.0 of the Handsontable the 'moveRows' method isn't used for moving rows\x20
      when the NestedRows plugin is enabled. Please use the 'dragRows' method instead.`);

      // TODO: Trying to mock real work of the `ManualRowMove` plugin. That plugin fires no
      // `afterRowMove` for a move it hands over to this one.
      this.hot.runHooks('afterRowMove', rows, finalIndex, dropIndex, movePossible, false);

      shouldTerminate = true;
    }

    return shouldTerminate;
  }

  /**
   * Check if the moving action should be allowed.
   *
   * @param {number} physicalRowIndex Physical start row index.
   * @param {number} physicalDropIndex Physical drop index.
   * @returns {boolean} `true` if it should continue with the moving action.
   */
  shouldAllowMoving(physicalRowIndex: number, physicalDropIndex: number) {
    /*
       We can't move rows when any of them is:
       - a parent
       - a top-level element
       - is being moved to the top level
       - is being moved to the position of any of the moved rows (not changing position)
    */

    return !(
      this.dataManager.isParent(physicalRowIndex) ||
      this.dataManager.isRowHighestLevel(physicalRowIndex) ||
      physicalRowIndex === physicalDropIndex ||
      physicalDropIndex === 0
    );
  }

  /**
   * Get the target row parent.
   *
   * @param {boolean} dropToLastRow `true` if the row is moved to the last row of the table.
   * @param {number} physicalDropIndex Physical drop row index.
   * @returns {object|null} The target row parent.
   */
  getTargetParent(dropToLastRow: boolean, physicalDropIndex: number) {
    let targetParent = this.dataManager.getRowParent(dropToLastRow ? physicalDropIndex - 1 : physicalDropIndex);

    // If we try to move an element to the place of a top-level parent, snap the element to the previous top-level
    // parent's children instead
    if (targetParent === null || targetParent === undefined) {
      targetParent = this.dataManager.getRowParent(physicalDropIndex - 1);
    }

    return targetParent;
  }

  /**
   * Move the rows at the provided coordinates.
   *
   * @param {number[]} physicalStartIndexes Physical indexes of the rows about to be moved.
   * @param {number} physicalDropIndex Physical drop index.
   * @param {object} targetParent Parent of the destination row.
   */
  moveRows(physicalStartIndexes: number[], physicalDropIndex: number, targetParent: Record<string, unknown> | null) {
    const moveToLastChild = physicalDropIndex === (this.dataManager.getRowIndex(targetParent) ?? 0) +
      this.dataManager.countChildren(targetParent) + 1;

    this.hot.batchRender(() => {
      physicalStartIndexes.forEach((physicalStartIndex: number) => {
        this.dataManager.moveRow(physicalStartIndex, physicalDropIndex, this.movedToCollapsed, moveToLastChild);
      });
    });
  }

  /**
   * Select cells after the move.
   *
   * @param {Array} rows Array of visual row indexes to be moved.
   * @param {undefined|number} dropIndex Visual row index, being a drop index for the moved rows. Points to where we
   *   are going to drop the moved elements. To check visualization of drop index please take a look at
   *   [documentation](@/guides/rows/row-moving/row-moving.md).
   * @param {object|null} targetParent The parent the rows were dropped into.
   */
  selectCells(rows: number[], dropIndex: number | undefined, targetParent: Record<string, unknown> | null) {
    const rowsLen = rows.length;
    let startRow = 0;
    let endRow = 0;

    if (this.movedToCollapsed) {
      let parentIndex = this.dataManager.getRowIndex(targetParent);

      // The parent can be inside a collapsed parent itself: the closest one that is shown stands for it.
      while (parentIndex !== null && this.hot.rowIndexMapper.isTrimmed(parentIndex)) {
        parentIndex = this.dataManager.getRowIndex(this.dataManager.getRowParent(parentIndex));
      }

      startRow = parentIndex === null ? 0 : this.dataManager.untranslateTrimmedRow(parentIndex);
      endRow = startRow;

    } else if ((rows[rowsLen - 1] ?? 0) < (dropIndex ?? 0)) {
      endRow = (dropIndex ?? 0) - 1;
      startRow = endRow - rowsLen + 1;

    } else {
      startRow = dropIndex ?? 0;
      endRow = startRow + rowsLen - 1;
    }

    this.hot.selectCells([[startRow, 0, endRow, this.hot.countCols() - 1]], false);
  }

  // TODO: Reimplementation of function which is inside the `ManualRowMove` plugin.
  /**
   * Indicates if order of rows was changed.
   *
   * @param {Array} movedRows Array of visual row indexes to be moved.
   * @param {number} finalIndex Visual row index, being a start index for the moved rows. Points to where the elements
   *   will be placed after the moving action. To check the visualization of the final index, please take a look at
   *   [documentation](@/guides/rows/row-moving/row-moving.md).
   * @returns {boolean}
   */
  isRowOrderChanged(movedRows: number[], finalIndex: number) {
    return movedRows.some((row: number, nrOfMovedElement: number) => row - nrOfMovedElement !== finalIndex);
  }
}
