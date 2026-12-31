/**
 * Returns the first physical index a block of inserted indexes takes. The index mapper hands its
 * `indexesInserted` listeners the indexes it inserted and the mode: `end` puts the block one index
 * after the first of them, never past the count from before the insert.
 *
 * @param {number[]} insertedIndexes The physical indexes the index mapper inserted, ascending.
 * @param {'start'|'end'} mode Where the block goes.
 * @param {number} countBefore The number of indexes before the insert.
 * @returns {number}
 */
export function getFirstInsertedIndex(
  insertedIndexes: number[], mode: 'start' | 'end', countBefore: number,
): number {
  return mode === 'end' ? Math.min(insertedIndexes[0] + 1, countBefore) : insertedIndexes[0];
}

/**
 * Returns how many items of an ascending list are lower than a value (binary search).
 *
 * @param {number[]} sorted The list, ascending.
 * @param {number} value The value.
 * @returns {number}
 */
export function countLowerIndexes(sorted: number[], value: number): number {
  let low = 0;
  let high = sorted.length;

  while (low < high) {
    const middle = Math.floor((low + high) / 2);

    if (sorted[middle] < value) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }

  return low;
}
