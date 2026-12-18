/**
 * A move of one row between two physical indexes.
 */
export type SingleRowMove = {
  /**
   * The index the row leaves.
   */
  from: number;
  /**
   * The index the row takes, counted once the row is out.
   */
  to: number;
};

/**
 * One of the single moves a move of several rows is made of.
 */
export type SingleRowMoveStep = SingleRowMove & {
  /**
   * The index the row has once the whole move is made.
   */
  finalRow: number;
};

/**
 * Splits a move of several rows into moves of one row each, made one after another. All the other rows keep their order.
 *
 * @param {SingleRowMove[]} moves The index of every moved row before the whole move, and its index after it.
 * @returns {SingleRowMoveStep[]} The moves in the order to make them, each with the indexes of its own moment. A row that is
 * already in its place by then is left out.
 */
export function getSingleRowMoves(moves: SingleRowMove[]): SingleRowMoveStep[] {
  // `rank` counts the rows that do not move and come before the row: where it starts, and where it ends.
  const pending = moves.slice()
    .sort((a, b) => a.from - b.from)
    .map(({ from, to }, order) => ({ from, to, startRank: from - order, endRank: 0 }));
  const ordered = pending.slice().sort((a, b) => a.to - b.to);

  ordered.forEach((row, order) => {
    row.endRank = row.to - order;
  });

  // In the order of the final indexes, so every row goes right behind the rows that are in place already.
  return ordered.flatMap((row, order) => {
    const waiting = ordered.slice(order + 1);
    const from = row.startRank +
      waiting.filter(other => other.from < row.from).length +
      ordered.slice(0, order).filter(other => other.endRank <= row.startRank).length;
    const to = row.to + waiting.filter(other => other.startRank < row.endRank).length;

    return from === to ? [] : [{ from, to, finalRow: row.to }];
  });
}
