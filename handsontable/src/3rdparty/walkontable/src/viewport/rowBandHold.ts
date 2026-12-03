/**
 * The most husk rows a hold keeps in the TBODY. Past it the rows farthest from the filled band are
 * removed, which a screen reader that counts the rows before its cursor does notice. The value is the
 * largest measured one at which the slowest band step stays below 8 ms: layout and paint of a step
 * grow with the rows the TBODY holds, by about 3 ms per 1,000 husks.
 */
export const ROW_BAND_HOLD_MAX_HUSK_ROWS = 500;

/**
 * How many held rows stay filled on each side of the band a draw computed. A reader's cursor stands a
 * few rows inside the band, and the rows right behind it must keep their cells. The band's other edge
 * needs them too once the reader turns back: the cursor can then stand on the band's first row, with
 * no scroll left to move the band, and the row it steps to next must have cells. The margin only
 * covers rows the TBODY already holds, so a reader that keeps its direction pays for one side.
 */
export const ROW_BAND_HOLD_MARGIN = 4;

/**
 * An inclusive range of rows.
 */
export interface RowBand {
  startRow: number;
  endRow: number;
}

/**
 * What a master draw hands the hold before it computes its bands.
 */
export interface RowBandHoldDrawInput {
  /** Whether this grid may hold at all (element-scrolled, not `renderAllRows`). */
  allowed: boolean;
  /** The vertical scroll position at the start of the draw. */
  scrollPosition: number;
  /** The host's render epoch. */
  renderEpoch: number;
  /** The number of rows. */
  totalRows: number;
  /** Classifies a scroll that moved the grid since the last draw; called at most once. */
  consumeScroll: () => boolean;
}

/**
 * What the hold answers for the draw.
 */
export interface RowBandHoldDrawPlan {
  /**
   * The draw keeps every row element it has: rows that leave the filled band become husks.
   */
  active: boolean;
  /**
   * A hold that kept rows ended on this draw, so the draw must render and drop them.
   */
  ended: boolean;
}

/**
 * Keeps the row elements of the master table in place while the grid is scrolled by something it
 * cannot see.
 *
 * A screen reader in reading mode moves its cursor cell by cell, and the browser scrolls the grid to
 * follow it: a `scroll` with no input before it. When a row element before the cursor is then removed
 * or given another row, the reader loses its place. So a draw whose scroll is not attributed to an
 * input (see `ScrollAttribution`) enters a hold. While it lasts, the filled rows are the band the draw
 * computed plus {@link ROW_BAND_HOLD_MARGIN} held rows on each side, and every other row that was
 * rendered since the hold began stays in the TBODY as a husk: the same element, in row order, with its
 * height and no cells (`RowsRenderer`). A band that moves back over husks fills them again in place.
 *
 * The hold ends when an attributed scroll arrives, when the host's render epoch or the row count
 * changes, and when the computed band does not touch the rows the TBODY holds (a jump).
 *
 * @class RowBandHold
 */
export class RowBandHold {
  /**
   * The most husk rows the TBODY may hold. Internal: a measurement may change it on an instance.
   *
   * @type {number}
   */
  maxHuskRows = ROW_BAND_HOLD_MAX_HUSK_ROWS;

  /**
   * Whether a hold is in progress.
   *
   * @type {boolean}
   */
  #active = false;

  /**
   * Whether a draw of this hold has resolved a band, so the TBODY may hold husks or margin rows.
   *
   * @type {boolean}
   */
  #engaged = false;

  /**
   * The scroll position the previous draw saw, `null` before the first draw.
   *
   * @type {number | null}
   */
  #scrollPosition: number | null = null;

  /**
   * The render epoch the hold started in.
   *
   * @type {number}
   */
  #renderEpoch = 0;

  /**
   * The row count the hold started with.
   *
   * @type {number}
   */
  #totalRows = 0;

  /**
   * Whether a hold is in progress.
   *
   * @returns {boolean}
   */
  get active(): boolean {
    return this.#active;
  }

  /**
   * Decides, at the start of a master draw, whether the draw holds its rows.
   *
   * @param {RowBandHoldDrawInput} input The state of the grid at the start of the draw.
   * @returns {RowBandHoldDrawPlan}
   */
  beginDraw(input: RowBandHoldDrawInput): RowBandHoldDrawPlan {
    const wasEngaged = this.#active && this.#engaged;
    const previousPosition = this.#scrollPosition;
    const moved = previousPosition !== null && previousPosition !== input.scrollPosition;

    this.#scrollPosition = input.scrollPosition;

    if (!input.allowed) {
      return this.#end(wasEngaged);
    }

    const wasActive = this.#active;

    if (this.#active && (this.#renderEpoch !== input.renderEpoch || this.#totalRows !== input.totalRows)) {
      this.#active = false;
    }

    if (moved) {
      const attributed = input.consumeScroll();

      if (attributed) {
        this.#active = false;

      } else if (!wasActive) {
        this.#active = true;
        this.#engaged = false;
        this.#renderEpoch = input.renderEpoch;
        this.#totalRows = input.totalRows;
      }
    }

    if (!this.#active) {
      return this.#end(wasEngaged);
    }

    return { active: true, ended: false };
  }

  /**
   * Resolves the rows a holding draw fills: the band the draw computed, and the margin on each side
   * of it. The margin never reaches past the rows the TBODY already holds, so it adds no row element
   * of its own. Answers `null`, and ends the hold, when the computed band does
   * not touch the rows the TBODY holds; the draw then renders the computed band alone and drops every
   * other row.
   *
   * @param {RowBand} held The rows the TBODY holds, filled or husk.
   * @param {RowBand} computed The band the draw computed.
   * @param {number} totalRows The number of rows.
   * @returns {RowBand | null}
   */
  resolveBand(held: RowBand, computed: RowBand, totalRows: number): RowBand | null {
    if (!this.#active) {
      return null;
    }

    if (computed.startRow > held.endRow + 1 || computed.endRow < held.startRow - 1) {
      this.#active = false;
      this.#engaged = false;

      return null;
    }

    this.#engaged = true;

    return {
      startRow: Math.max(
        0, computed.startRow - ROW_BAND_HOLD_MARGIN, Math.min(held.startRow, computed.startRow)),
      endRow: Math.min(
        totalRows - 1, computed.endRow + ROW_BAND_HOLD_MARGIN, Math.max(held.endRow, computed.endRow)),
    };
  }

  /**
   * Ends the hold.
   *
   * @param {boolean} wasEngaged Whether the hold had resolved a band.
   * @returns {RowBandHoldDrawPlan}
   */
  #end(wasEngaged: boolean): RowBandHoldDrawPlan {
    this.#active = false;
    this.#engaged = false;

    return { active: false, ended: wasEngaged };
  }
}
