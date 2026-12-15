/**
 * The class of a row that is kept in the TBODY while its source row is outside the rendered band,
 * because it holds the browser focus. The stylesheet takes such a row out of the table's flow.
 */
export const PERSISTED_ROW_CLASSNAME = 'htPersistedRow';

/**
 * The class of the first row of the rendered band while it is not the first child of the TBODY: a
 * persisted row stands before it. The stylesheet gives it the first-row borders the first child has
 * otherwise. A selector that counts the rows (`:nth-child(1 of …)`) is not used: a pseudo-class of the
 * `nth` family on a body row makes the browser restyle every sibling row on each row insert or removal.
 */
export const BAND_FIRST_ROW_CLASSNAME = 'htBandFirstRow';

/**
 * The class of the last row of the rendered band while it is not the last child of the TBODY, the twin of
 * `BAND_FIRST_ROW_CLASSNAME` for the last-row borders.
 */
export const BAND_LAST_ROW_CLASSNAME = 'htBandLastRow';

/**
 * How many row elements one side of the kept row gains and loses on a draw. The front of a group is
 * its low-index end, the back its high-index end.
 */
export interface RowGroupChange {
  /** Elements to take away from the low-index end of the group. */
  dropFront: number;
  /** Elements to take away from the high-index end of the group. */
  dropBack: number;
  /** Elements to add at the low-index end of the group. */
  addFront: number;
  /** Elements to add at the high-index end of the group. */
  addBack: number;
}

/**
 * What a draw knows about the row that holds the focus and the rows around it.
 */
export interface KeptRowInput {
  /** The source row the kept element shows. */
  sourceRow: number;
  /** Whether the kept row was inside the band the previous draw rendered. */
  wasInBand: boolean;
  /** For a kept row outside that band: whether it stands before the band's rows in the TBODY. */
  wasLeading: boolean;
  /** The number of row elements in the TBODY, the kept row not counted when it is outside the band. */
  bandCount: number;
  /** The source row the first band element held after the previous draw. */
  lastOffset: number;
  /** The source row the first band element holds on this draw. */
  nextOffset: number;
  /** The number of rows this draw renders. */
  nextSize: number;
  /** Whether the band elements are known to hold `lastOffset`, `lastOffset + 1`, … in order. */
  rowsKnown: boolean;
  /** Whether this draw may move a surviving row's element with its row. */
  recyclingAllowed: boolean;
}

/**
 * The moves a draw makes around the kept row. None of them moves the kept row itself.
 */
export interface KeptRowPlan {
  /** Whether the kept row is inside the band this draw renders. */
  inBand: boolean;
  /** For a kept row outside the band: whether it stands before the band's rows. */
  leading: boolean;
  /** The change of the rows before the kept row. */
  before: RowGroupChange;
  /** The change of the rows after the kept row. */
  after: RowGroupChange;
}

/**
 * Resolves how a contiguous group of row elements turns into the group the draw needs. When the two
 * ranges are comparable and overlap, the group loses or gains elements at its low-index end so every
 * row that stays keeps its element; the rest of the difference is settled at the high-index end.
 *
 * @param {number} currentStart The source row the group's first element holds.
 * @param {number} currentCount The number of elements in the group.
 * @param {number} targetStart The source row the group's first element must hold.
 * @param {number} targetCount The number of elements the group must have.
 * @param {boolean} aligned Whether the two start rows may be compared.
 * @returns {RowGroupChange}
 */
export function planRowGroupChange(
  currentStart: number,
  currentCount: number,
  targetStart: number,
  targetCount: number,
  aligned: boolean,
): RowGroupChange {
  const shift = aligned && currentCount > 0 && targetCount > 0 ? targetStart - currentStart : 0;
  const dropFront = shift > 0 && shift < currentCount ? shift : 0;
  const addFront = shift < 0 && -shift < targetCount ? -shift : 0;
  const settled = currentCount - dropFront + addFront;

  return {
    dropFront,
    addFront,
    dropBack: Math.max(0, settled - targetCount),
    addBack: Math.max(0, targetCount - settled),
  };
}

/**
 * Plans a draw around the row that holds the focus. The row keeps its element and its place in the
 * TBODY: inside the band it stands at its own index, outside it stands before the band when its row
 * index is lower and after the band when it is higher. Every other element is moved, added or
 * removed around it.
 *
 * @param {KeptRowInput} input The kept row and the two bands.
 * @returns {KeptRowPlan}
 */
export function planKeptRow(input: KeptRowInput): KeptRowPlan {
  const { sourceRow, wasInBand, wasLeading, bandCount, lastOffset, nextOffset, nextSize } = input;
  const inBand = nextSize > 0 && sourceRow >= nextOffset && sourceRow < nextOffset + nextSize;
  const leading = !inBand && sourceRow < nextOffset;
  const aligned = input.rowsKnown && (wasInBand || input.recyclingAllowed);
  let currentBefore = bandCount;

  if (wasInBand) {
    currentBefore = sourceRow - lastOffset;
  } else if (wasLeading) {
    currentBefore = 0;
  }

  const currentAfter = bandCount - currentBefore - (wasInBand ? 1 : 0);
  let targetBefore = nextSize;

  if (inBand) {
    targetBefore = sourceRow - nextOffset;
  } else if (leading) {
    targetBefore = 0;
  }

  const targetAfter = nextSize - targetBefore - (inBand ? 1 : 0);

  return {
    inBand,
    leading,
    before: planRowGroupChange(lastOffset, currentBefore, nextOffset, targetBefore, aligned),
    after: planRowGroupChange(
      wasInBand ? sourceRow + 1 : lastOffset,
      currentAfter,
      nextOffset + nextSize - targetAfter,
      targetAfter,
      aligned,
    ),
  };
}
