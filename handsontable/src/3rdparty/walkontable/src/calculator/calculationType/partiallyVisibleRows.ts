import type { ViewportRowsCalculator } from '../viewportRows';

/**
 * @class PartiallyVisibleRowsCalculationType
 */
export class PartiallyVisibleRowsCalculationType {
  /**
   * Total number of partially visible rows in the viewport.
   *
   * @type {number}
   */
  count: number = 0;
  /**
   * The row index of the first partially visible row in the viewport.
   *
   * @type {number|null}
   */
  startRow: number | null = null;
  /**
   * The row index of the last partially visible row in the viewport.
   *
   * @type {number|null}
   */
  endRow: number | null = null;
  /**
   * Position of the first partially visible row (in px).
   *
   * @type {number|null}
   */
  startPosition: number | null = null;
  /**
   * How many pixels of the viewport lie at or below the top of the last partially visible row, or `null`
   * when no row is visible. Less than the row's height for a row the viewport's bottom edge cuts. Not clamped
   * to the row's height, so it reads more than that when the rows end above the viewport's bottom edge.
   *
   * @type {number|null}
   */
  endRowVisibleHeight: number | null = null;
  /**
   * Determines if the viewport is visible in the trimming container.
   *
   * @type {boolean}
   */
  isVisibleInTrimmingContainer: boolean = false;

  /**
   * Initializes the calculation.
   */
  initialize(): void { // intentionally empty
  }

  /**
   * Processes the row.
   *
   * @param {number} row The row index.
   * @param {ViewportRowsCalculator} viewportCalculator The viewport calculator object.
   */
  process(row: number, viewportCalculator: ViewportRowsCalculator): void {
    const {
      totalCalculatedHeight,
      zeroBasedScrollOffset,
      innerViewportHeight,
    } = viewportCalculator;

    if (totalCalculatedHeight <= zeroBasedScrollOffset) {
      this.startRow = row;
    }

    if (
      totalCalculatedHeight >= zeroBasedScrollOffset &&
      totalCalculatedHeight <= innerViewportHeight
    ) {
      if (this.startRow === null) {
        this.startRow = row;
      }
    }

    this.endRow = row;
  }

  /**
   * Finalizes the calculation.
   *
   * @param {ViewportRowsCalculator} viewportCalculator The viewport calculator object.
   */
  finalize(viewportCalculator: ViewportRowsCalculator): void {
    const {
      scrollOffset,
      viewportHeight,
      horizontalScrollbarHeight,
      totalRows,
      needReverse,
      positionCache,
      rowHeight,
    } = viewportCalculator;

    if (!positionCache) {
      return;
    }

    // If the estimation has reached the last row and there is still some space available in the viewport,
    // we need to render in reverse in order to fill the whole viewport with rows
    if (this.endRow === totalRows - 1 && needReverse) {
      this.startRow = this.endRow;

      while (this.startRow > 0) {
        const calculatedViewportHeight = positionCache.getOffset(this.endRow) +
          rowHeight -
          positionCache.getOffset(this.startRow - 1);

        this.startRow -= 1;

        if (calculatedViewportHeight >= viewportHeight - horizontalScrollbarHeight) {
          break;
        }
      }
    }

    this.startPosition = this.startRow !== null ? positionCache.getOffset(this.startRow) : null;

    const mostBottomScrollOffset = scrollOffset + viewportHeight - horizontalScrollbarHeight;

    if (
      mostBottomScrollOffset < 0 ||
      scrollOffset > positionCache.getOffset(viewportCalculator.lastProcessedIndex) + rowHeight
    ) {
      this.isVisibleInTrimmingContainer = false;
    } else {
      this.isVisibleInTrimmingContainer = true;
    }

    if (this.endRow !== null && totalRows < this.endRow) {
      this.endRow = totalRows - 1;
    }

    if (this.startRow !== null && this.endRow !== null) {
      this.count = this.endRow - this.startRow + 1;
    }

    this.endRowVisibleHeight = this.endRow !== null ?
      mostBottomScrollOffset - positionCache.getOffset(this.endRow) : null;
  }
}
