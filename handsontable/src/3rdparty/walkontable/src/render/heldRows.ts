/**
 * The class of a row that stays in the TBODY during a row hold while its source row is outside the
 * filled band: a husk (no cells), or the row that holds the browser focus (cells kept).
 */
export const HELD_ROW_CLASSNAME = 'htHeldRow';

/**
 * The class of the first row of the rendered band while it is not the first child of the TBODY: a
 * persisted row or rows of a row hold stand before it. The stylesheet gives it the first-row borders
 * the first child has otherwise. A selector that counts the rows (`:nth-child(1 of …)`) is not used:
 * a pseudo-class of the `nth` family on a body row makes the browser restyle every sibling row on
 * each row insert or removal.
 */
export const BAND_FIRST_ROW_CLASSNAME = 'htBandFirstRow';

/**
 * The class of the last row of the rendered band while it is not the last child of the TBODY, the twin of
 * {@link BAND_FIRST_ROW_CLASSNAME} for the last-row borders.
 */
export const BAND_LAST_ROW_CLASSNAME = 'htBandLastRow';

/**
 * An inclusive range of source rows. Empty when `to < from`.
 */
export interface HeldRowRange {
  from: number;
  to: number;
}

/**
 * The rows the TBODY holds during a row hold, before a draw.
 */
export interface HeldRowsState {
  /**
   * The source row of the first row element.
   */
  start: number;
  /**
   * The number of row elements, filled and husk.
   */
  count: number;
  /**
   * The first source row of the filled band.
   */
  filledStart: number;
  /**
   * The last source row of the filled band.
   */
  filledEnd: number;
}

/**
 * What a holding draw does to the rows of the TBODY. No element moves: rows are added at the two
 * ends, and the others change state in place.
 */
export interface HeldRowsPlan {
  /**
   * New row elements to add before the first one.
   */
  prepend: number;
  /**
   * New row elements to add after the last one.
   */
  append: number;
  /**
   * The rows that were filled and are outside the next band: they become husks.
   */
  leaving: HeldRowRange[];
  /**
   * The rows the TBODY already holds that enter the band: husks to fill again.
   */
  entering: HeldRowRange[];
  /**
   * The rows that were filled and stay filled. Empty when the two bands share no row.
   */
  staying: HeldRowRange;
}

/**
 * How many rows a trim removes from each end of the TBODY.
 */
export interface HeldRowsTrim {
  leading: number;
  trailing: number;
}

/**
 * The rows another table holds during a row hold, as a table that mirrors it sees them.
 */
export interface HeldRowsMirror {
  /**
   * The source row of the mirrored table's first row element.
   */
  start: number;
  /**
   * The number of row elements the mirrored table holds, filled and husk.
   */
  count: number;
  /**
   * The source row of the row the mirrored table keeps outside its held rows because it holds the
   * focus (its persisted row), `null` when it keeps none.
   */
  persistedRow: number | null;
  /**
   * The source row of the row whose cells the mirrored table keeps outside its filled band because
   * the row holds the focus (a held row or its persisted row), `null` when it keeps none. The husk
   * of that row keeps its row headers in the table that mirrors.
   */
  keptRow: number | null;
}

/**
 * The rows of a band a render leaves as the previous render left them.
 */
export interface RowPaintWindow {
  /**
   * The first visible row the render paints; the rows before it are left alone.
   */
  paintFromRow: number;
  /**
   * The first visible row of the run a row hold keeps untouched.
   */
  keptRowsFrom: number;
  /**
   * The visible row after the last row of that run.
   */
  keptRowsTo: number;
}

/**
 * Tells whether the row, cell and row-header renderers leave a row as the previous render left it.
 *
 * @param {RowPaintWindow} paintWindow The rows the render leaves alone.
 * @param {number} visibleRowIndex The visible row index.
 * @returns {boolean}
 */
export function isRowPaintSkipped(paintWindow: RowPaintWindow, visibleRowIndex: number): boolean {
  return visibleRowIndex < paintWindow.paintFromRow ||
    (visibleRowIndex >= paintWindow.keptRowsFrom && visibleRowIndex < paintWindow.keptRowsTo);
}

/**
 * Tells whether a range holds no row.
 *
 * @param {HeldRowRange} range The range.
 * @returns {boolean}
 */
export function isEmptyRange(range: HeldRowRange): boolean {
  return range.to < range.from;
}

/**
 * Lists the ranges of the list that hold a row.
 *
 * @param {HeldRowRange[]} ranges The ranges.
 * @returns {HeldRowRange[]}
 */
function withoutEmpty(ranges: HeldRowRange[]): HeldRowRange[] {
  return ranges.filter(range => !isEmptyRange(range));
}

/**
 * Plans a holding draw: which rows are added, which lose their cells and which get them back, given
 * the rows the TBODY holds and the band the draw fills. The next band must touch or overlap the held
 * rows, so the rows stay one contiguous run.
 *
 * @param {HeldRowsState} state The rows the TBODY holds.
 * @param {number} nextStart The first source row of the band the draw fills.
 * @param {number} nextEnd The last source row of the band the draw fills.
 * @returns {HeldRowsPlan}
 */
export function planHeldRows(state: HeldRowsState, nextStart: number, nextEnd: number): HeldRowsPlan {
  const { start, count, filledStart, filledEnd } = state;
  const end = start + count - 1;

  return {
    prepend: Math.max(0, start - nextStart),
    append: Math.max(0, nextEnd - end),
    leaving: withoutEmpty([
      { from: filledStart, to: Math.min(filledEnd, nextStart - 1) },
      { from: Math.max(filledStart, nextEnd + 1), to: filledEnd },
    ]),
    entering: withoutEmpty([
      { from: Math.max(nextStart, start), to: Math.min(nextEnd, filledStart - 1, end) },
      { from: Math.max(nextStart, filledEnd + 1, start), to: Math.min(nextEnd, end) },
    ]),
    staying: { from: Math.max(filledStart, nextStart), to: Math.min(filledEnd, nextEnd) },
  };
}

/**
 * Plans the removal of husk rows once their number passes the cap. The rows farthest from the filled
 * band go first: the trim takes from the end with more rows outside the band, then from the other
 * one, until half the cap is left. Removing rows in one large step, not one per draw, keeps the
 * number of draws that change the row count before a reader's cursor low.
 *
 * @param {number} leading The number of rows before the filled band.
 * @param {number} trailing The number of rows after the filled band.
 * @param {number} maxHuskRows The cap.
 * @returns {HeldRowsTrim}
 */
export function planHeldRowsTrim(leading: number, trailing: number, maxHuskRows: number): HeldRowsTrim {
  const total = leading + trailing;

  if (total <= maxHuskRows) {
    return { leading: 0, trailing: 0 };
  }

  let excess = total - Math.floor(maxHuskRows / 2);
  const fromLarger = Math.min(excess, Math.max(leading, trailing));

  excess -= fromLarger;

  return leading >= trailing ?
    { leading: fromLarger, trailing: excess } :
    { leading: excess, trailing: fromLarger };
}

/**
 * Plans the removal of held rows in a table that mirrors another one: every row the mirrored table
 * does not hold any more goes, so the two tables keep one row element per row, in the same order. A
 * screen reader finds the row header of a master cell at the cell's row position in the inline-start
 * clone, so a row the master holds and the clone does not would shift every header after it.
 *
 * @param {HeldRowsMirror} own The rows this table holds.
 * @param {HeldRowsMirror} mirrored The rows the mirrored table holds.
 * @returns {HeldRowsTrim}
 */
export function planHeldRowsMirrorTrim(
  own: Pick<HeldRowsMirror, 'start' | 'count'>,
  mirrored: HeldRowsMirror,
): HeldRowsTrim {
  return {
    leading: Math.min(own.count, Math.max(0, mirrored.start - own.start)),
    trailing: Math.min(own.count, Math.max(0, (own.start + own.count) - (mirrored.start + mirrored.count))),
  };
}
