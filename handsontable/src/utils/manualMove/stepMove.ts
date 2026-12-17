/**
 * The direction of a one-place move: `-1` toward the lower visual indexes, `1` toward the higher ones.
 */
export type StepDirection = -1 | 1;

/**
 * What the step needs to know about the axis it moves along.
 */
export interface StepAxis {
  /**
   * The number of visual indexes the grid draws on the axis (`countCols()` or `countRows()`): the indexes a move
   * may address.
   */
  length: number;
  /**
   * Tells whether the visual index is hidden (drawn with no size).
   */
  isHidden(visualIndex: number): boolean;
  /**
   * Returns the drop index right after the visible index `visualIndex`, the one a pointer drop at its far edge
   * gives. A column steps over the hidden columns after it, a row asks `getLowerHalfDropIndex()`.
   */
  dropIndexAfter(visualIndex: number): number;
}

/**
 * Finds the nearest visible index from `visualIndex` (included) in the direction, or `null` when none is left.
 *
 * @param {number} visualIndex The visual index to start from.
 * @param {StepDirection} direction The direction to walk in.
 * @param {StepAxis} axis The axis.
 * @returns {number | null}
 */
function findVisible(visualIndex: number, direction: StepDirection, axis: StepAxis): number | null {
  let index = visualIndex;

  while (index >= 0 && index < axis.length) {
    if (!axis.isHidden(index)) {
      return index;
    }

    index += direction;
  }

  return null;
}

/**
 * Gets the drop index that moves the block of visual indexes from `start` to `end` one visible place in the
 * direction: past the nearest visible index in front of it, so hidden indexes in between are stepped over the way a
 * pointer drop steps over them. Returns `null` when no visible index is left in that direction.
 *
 * The result is a drop index (where a pointer would release the block), for `dragColumns()` and `dragRows()`.
 *
 * @param {number} start The first visual index of the block.
 * @param {number} end The last visual index of the block.
 * @param {StepDirection} direction The direction of the move.
 * @param {StepAxis} axis The axis.
 * @returns {number | null}
 */
export function getStepDropIndex(start: number, end: number, direction: StepDirection, axis: StepAxis): number | null {
  if (start < 0 || end >= axis.length || start > end) {
    return null;
  }

  if (direction === -1) {
    return findVisible(start - 1, -1, axis);
  }

  const passed = findVisible(end + 1, 1, axis);

  // The plugin walks past hidden indexes without knowing that `maxCols` or `maxRows` ends the drawn axis, so a drop
  // index past that end would move the block where the grid draws nothing.
  return passed === null ? null : Math.min(axis.dropIndexAfter(passed), axis.length);
}

/**
 * Gets the drop index that puts a block of `count` indexes, now starting at `currentStart`, back at
 * `originalStart`.
 *
 * @param {number} currentStart The visual index the block starts at now.
 * @param {number} originalStart The visual index the block started at.
 * @param {number} count The number of indexes in the block.
 * @returns {number}
 */
export function getRestoreDropIndex(currentStart: number, originalStart: number, count: number): number {
  return originalStart < currentStart ? originalStart : originalStart + count;
}

/**
 * Gets the drop index of one step like `getStepDropIndex()`, and walks on past the places where the block may not be
 * dropped, to the nearest one where it may. Returns `null` when none is left in that direction.
 *
 * @param {number} start The first visual index of the block.
 * @param {number} end The last visual index of the block.
 * @param {StepDirection} direction The direction of the move.
 * @param {StepAxis} axis The axis.
 * @param {Function} canDrop Tells whether the block may be dropped at the drop index.
 * @returns {number | null}
 */
export function getAllowedStepDropIndex(
  start: number, end: number, direction: StepDirection, axis: StepAxis, canDrop: (dropIndex: number) => boolean
): number | null {
  let dropIndex = getStepDropIndex(start, end, direction, axis);

  while (dropIndex !== null && !canDrop(dropIndex)) {
    // The refused place counts as a part of the block, so the next step looks past it.
    dropIndex = direction === -1 ?
      getStepDropIndex(dropIndex, end, direction, axis) :
      getStepDropIndex(start, dropIndex - 1, direction, axis);
  }

  return dropIndex;
}
