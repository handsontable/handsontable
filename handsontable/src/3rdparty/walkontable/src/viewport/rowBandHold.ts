/**
 * The most rows a held band may render. A union that would pass it drops the hold, and the draw
 * renders the plain new band.
 */
export const ROW_BAND_HOLD_MAX_ROWS = 300;

/**
 * How many rows a held band grows past the newly computed band on the side it grows toward, so the
 * next reading steps land inside the rendered rows and resolve as fast draws.
 */
export const ROW_BAND_HOLD_GROW_AHEAD = 4;

/**
 * An inclusive range of rendered rows.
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
  /** The rendered row band may only grow on this draw. */
  active: boolean;
  /** A hold that had grown the band ended on this draw, so the band must be computed and rendered again. */
  ended: boolean;
}

/**
 * Keeps the rendered row band from moving while the grid is scrolled by something it cannot see.
 *
 * A screen reader in reading mode moves its cursor cell by cell, and the browser scrolls the grid to
 * follow it: a `scroll` with no input before it. When the rendered row band then moves, the rows
 * before the cursor are removed or re-used, and the reader loses its place by exactly those rows. So a
 * draw whose scroll is not attributed to an input (see `ScrollAttribution`) enters a hold: the band is
 * the union of the band it had and the band the draw computed, and no row element is removed, rotated
 * or re-used. Every draw keeps the held band until the hold ends.
 *
 * The hold ends when an attributed scroll arrives, when the host's render epoch or the row count
 * changes, when the newly computed band does not touch the held one (a jump), and when the union
 * would pass {@link ROW_BAND_HOLD_MAX_ROWS}.
 *
 * @class RowBandHold
 */
export class RowBandHold {
  /**
   * The most rows a held band may render. Internal: a measurement may change it on an instance.
   *
   * @type {number}
   */
  maxRows = ROW_BAND_HOLD_MAX_ROWS;

  /**
   * Whether a hold is in progress.
   *
   * @type {boolean}
   */
  #active = false;

  /**
   * Whether the hold has grown the band past what a draw without it would render.
   *
   * @type {boolean}
   */
  #grown = false;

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
   * Decides, at the start of a master draw, whether the draw holds the band.
   *
   * @param {RowBandHoldDrawInput} input The state of the grid at the start of the draw.
   * @returns {RowBandHoldDrawPlan}
   */
  beginDraw(input: RowBandHoldDrawInput): RowBandHoldDrawPlan {
    const wasGrown = this.#active && this.#grown;
    const moved = this.#scrollPosition !== null && this.#scrollPosition !== input.scrollPosition;

    this.#scrollPosition = input.scrollPosition;

    if (!input.allowed) {
      this.#active = false;

      return { active: false, ended: wasGrown };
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
        this.#grown = false;
        this.#renderEpoch = input.renderEpoch;
        this.#totalRows = input.totalRows;
      }
    }

    return { active: this.#active, ended: wasGrown && !this.#active };
  }

  /**
   * Resolves the band a holding draw renders: the union of the band the DOM holds and the band the
   * draw computed, grown a few rows ahead on the side it grows toward. Answers `null`, and ends the
   * hold, when the two bands do not touch or the union would pass the cap; the draw then renders the
   * computed band alone.
   *
   * @param {RowBand} held The band the DOM holds.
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

      return null;
    }

    const growsDown = computed.endRow > held.endRow;
    const growsUp = computed.startRow < held.startRow;
    const startRow = growsUp ?
      Math.max(0, computed.startRow - ROW_BAND_HOLD_GROW_AHEAD) : held.startRow;
    const endRow = growsDown ?
      Math.min(totalRows - 1, computed.endRow + ROW_BAND_HOLD_GROW_AHEAD) : held.endRow;

    if (endRow - startRow + 1 > this.maxRows) {
      this.#active = false;

      return null;
    }

    if (growsDown || growsUp || computed.startRow > held.startRow || computed.endRow < held.endRow) {
      this.#grown = true;
    }

    return { startRow, endRow };
  }
}
