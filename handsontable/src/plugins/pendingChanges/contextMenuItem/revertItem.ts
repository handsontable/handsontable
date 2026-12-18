import type { HotInstance } from '../../../core/types';
import type { CellProp } from '../../../dataMap/valueOverlay';
import * as C from '../../../i18n/constants';
import type { PendingCellAddress } from '../types';

/**
 * What the "Revert change" entry needs from the plugin.
 */
export interface RevertItemSource {
  /**
   * Returns the number of cells the store holds (the changed ones and those of inserted or marked rows and
   * columns). Decides which walk is shorter.
   */
  countStored(): number;
  /**
   * Calls a function with the address of every cell that holds a pending value of its own: not a cell of an
   * inserted or marked row or column.
   */
  forEachChanged(callback: (physicalRow: number, prop: CellProp) => void): void;
  /**
   * Checks whether a cell holds a pending value of its own.
   */
  isChanged(physicalRow: number, prop: CellProp): boolean;
  /**
   * Reverts the pending value of cells, in one operation.
   */
  revert(cells: PendingCellAddress[]): boolean;
}

/**
 * The key of the entry.
 */
export const REVERT_ITEM_KEY = 'pending_changes_revert_cell';

/**
 * Lists the visual ranges of the selection, clamped to the cells (a header coordinate is negative).
 *
 * @param {Core} hot The Handsontable instance.
 * @returns {Array<number[]>} The ranges as `[fromRow, fromColumn, toRow, toColumn]`.
 */
function getSelectedBoxes(hot: HotInstance): Array<[number, number, number, number]> {
  const ranges = hot.getSelectedRange() ?? [];
  const boxes: Array<[number, number, number, number]> = [];

  ranges.forEach((range) => {
    const from = range.getTopStartCorner();
    const to = range.getBottomEndCorner();

    if (from.row === null || from.col === null || to.row === null || to.col === null) {
      return;
    }

    const box: [number, number, number, number] = [Math.max(from.row, 0), Math.max(from.col, 0), to.row, to.col];

    if (box[0] <= box[2] && box[1] <= box[3]) {
      boxes.push(box);
    }
  });

  return boxes;
}

/**
 * Counts the cells of the boxes, stopping once the count passes `limit`.
 *
 * @param {Array<number[]>} boxes The boxes.
 * @param {number} limit The count past which the exact number does not matter.
 * @returns {number}
 */
function countCells(boxes: Array<[number, number, number, number]>, limit: number): number {
  let count = 0;

  for (let i = 0; i < boxes.length && count <= limit; i += 1) {
    const [fromRow, fromColumn, toRow, toColumn] = boxes[i];

    count += (toRow - fromRow + 1) * (toColumn - fromColumn + 1);
  }

  return count;
}

/**
 * Walks the cells of the selection and keeps the visible ones that hold a pending value.
 *
 * @param {Core} hot The Handsontable instance.
 * @param {Array<number[]>} boxes The selected boxes.
 * @param {object} source What the entry needs from the plugin.
 * @returns {object[]}
 */
function walkSelection(
  hot: HotInstance, boxes: Array<[number, number, number, number]>, source: RevertItemSource,
): PendingCellAddress[] {
  const found = new Map<string, PendingCellAddress>();

  boxes.forEach(([fromRow, fromColumn, toRow, toColumn]) => {
    for (let row = fromRow; row <= toRow; row += 1) {
      const physicalRow = hot.toPhysicalRow(row);

      if (physicalRow !== null && !hot.rowIndexMapper.isHidden(physicalRow)) {
        for (let column = fromColumn; column <= toColumn; column += 1) {
          const physicalColumn = hot.toPhysicalColumn(column);
          const prop = hot.colToProp(column) as CellProp;

          if (physicalColumn !== null && !hot.columnIndexMapper.isHidden(physicalColumn) &&
              source.isChanged(physicalRow, prop)) {
            // Keyed by the column, not by the property: two accessor functions of one factory have the same
            // source text, so a key made of the property would take them for one cell.
            found.set(`${physicalRow}:${physicalColumn}`, { physicalRow, prop });
          }
        }
      }
    }
  });

  return Array.from(found.values());
}

/**
 * Walks the pending cells and keeps the visible ones the selection touches.
 *
 * @param {Core} hot The Handsontable instance.
 * @param {Array<number[]>} boxes The selected boxes.
 * @param {object} source What the entry needs from the plugin.
 * @returns {object[]}
 */
function walkPending(
  hot: HotInstance, boxes: Array<[number, number, number, number]>, source: RevertItemSource,
): PendingCellAddress[] {
  const found: PendingCellAddress[] = [];

  source.forEachChanged((physicalRow, prop) => {
    const row = hot.toVisualRow(physicalRow);
    const column = hot.propToCol(prop as string | number);

    if (row === null || !Number.isInteger(column) || (column as number) < 0 ||
        hot.rowIndexMapper.isHidden(physicalRow)) {
      return;
    }

    const physicalColumn = hot.toPhysicalColumn(column as number);

    if (physicalColumn === null || hot.columnIndexMapper.isHidden(physicalColumn)) {
      return;
    }

    if (boxes.some(([fromRow, fromColumn, toRow, toColumn]) => (
      row >= fromRow && row <= toRow && (column as number) >= fromColumn && (column as number) <= toColumn
    ))) {
      found.push({ physicalRow, prop });
    }
  });

  return found;
}

/**
 * Lists the cells of the selection that hold a pending value of their own and that the user can see. It walks
 * the selection or the pending cells, whichever is smaller, so a whole-column selection costs the number of
 * pending cells, and a one-cell selection costs one lookup. A cell of an inserted or marked row or column is
 * left out: the row or column is reverted as a whole (`discard()`, a row removal, "Restore row").
 *
 * @param {Core} hot The Handsontable instance.
 * @param {object} source What the entry needs from the plugin.
 * @returns {object[]} The cells, by physical row and column property.
 */
export function getSelectedPending(hot: HotInstance, source: RevertItemSource): PendingCellAddress[] {
  const stored = source.countStored();

  if (stored === 0) {
    return [];
  }

  const boxes = getSelectedBoxes(hot);

  if (boxes.length === 0) {
    return [];
  }

  return countCells(boxes, stored) <= stored ? walkSelection(hot, boxes, source) : walkPending(hot, boxes, source);
}

/**
 * Builds the context menu entry that reverts the pending value of the cells of the selection to their committed
 * value, in one undoable operation, and leaves the rest of the session pending. It is hidden unless the
 * selection touches a cell that holds a pending value.
 *
 * @param {object} source What the entry needs from the plugin.
 * @returns {object}
 */
export function revertItem(source: RevertItemSource) {
  return {
    key: REVERT_ITEM_KEY,
    name(this: HotInstance): string {
      const count = getSelectedPending(this, source).length;

      return this.getTranslatedPhrase(C.PENDING_CHANGES_CONTEXTMENU_REVERT_CELL, count > 1 ? 1 : 0) as string;
    },
    callback(this: HotInstance) {
      source.revert(getSelectedPending(this, source));
    },
    // As `hidden()`: `executeCommand()` asks `disabled` only, and a command is never taken out of the menu's
    // executor, so the entry of a plugin that is off must answer here too (`utils/menu/AGENTS.md`).
    disabled(this: HotInstance): boolean {
      return getSelectedPending(this, source).length === 0;
    },
    hidden(this: HotInstance): boolean {
      return getSelectedPending(this, source).length === 0;
    },
  };
}
