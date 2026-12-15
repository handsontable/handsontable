/**
 * How much steeper or flatter than the even mapping a pinned side may get before the pin is refused.
 */
const MAX_SLOPE_DRIFT = 2;

/**
 * How far apart two whole scroll offsets can be before the browser tells them apart. It keeps the offset in
 * a 32-bit float, which holds only the even numbers from about 16.8 million drawn pixels on (half as many CSS
 * pixels at a device pixel ratio of 2).
 */
export const SCROLL_OFFSET_STEP = 2;

/**
 * Maps the vertical scroll offset the browser holds onto the offset of the rows, and back.
 *
 * A browser caps the height of one element (about 33.5 million pixels in Chromium at a device pixel ratio
 * of 1, half of that at 2, and about 8.9 million in Firefox), so the hider cannot always be as tall as the rows
 * it stands for. Past the cap it takes the tallest height it can, and one pixel of scroll stands for more than
 * one pixel of rows.
 *
 * Two offsets exist from there on, and every reader needs to know which one it wants:
 * - the **scroll offset** is what the browser holds (`scrollTop`, `scrollY`, a box inside the hider),
 * - the **row offset** is how many pixels of rows lie above the viewport (a sum of row heights).
 *
 * While the rows fit, the two are the same number and every method here returns what it was given.
 *
 * Both offsets are relative to the top of the hider. Past the cap, the mapping runs in a straight line
 * from one end to the other, so both ends are always reachable. A pin bends that line through one exact
 * pair: after a scroll to a row, the row stands on its pixel although the scroll offset is a rounded one,
 * and rows added or measured anywhere in the grid do not move the viewport. Outside the two ends the
 * offsets move one to one, which covers a page scrolled above or below the grid.
 *
 * @class RowScrollScale
 */
export class RowScrollScale {
  /**
   * The height of all the rows with the column headers.
   */
  #contentHeight = 0;
  /**
   * The height the hider takes, or `null` before it was sized.
   */
  #elementHeight: number | null = null;
  /**
   * The height of the visible part of the hider.
   */
  #viewportHeight = 0;
  /**
   * The row offset with the last row at the bottom of the viewport.
   */
  #lastRowOffset = 0;
  /**
   * The scroll offset with the last row at the bottom of the viewport.
   */
  #lastScrollOffset = 0;
  /**
   * The pair of offsets the mapping is bent through.
   */
  #pin: { scrollOffset: number, rowOffset: number } | null = null;

  /**
   * Sets the two ranges to map between. A pin that the new ranges outgrew is for the caller to renew.
   *
   * @param {number} contentHeight The height of all the rows with the column headers.
   * @param {number} maxElementHeight The tallest the hider can be.
   * @param {number} viewportHeight The height of the visible part of the hider.
   */
  setRange(contentHeight: number, maxElementHeight: number, viewportHeight: number): void {
    const elementHeight = Math.min(contentHeight, maxElementHeight);

    this.#contentHeight = contentHeight;
    this.#elementHeight = elementHeight;
    this.#viewportHeight = viewportHeight;
    // At least one pixel of range, so a viewport taller than the element divides by no zero.
    this.#lastScrollOffset = Math.max(elementHeight - viewportHeight, 1);
    this.#lastRowOffset = this.#lastScrollOffset + (contentHeight - elementHeight);

    if (!this.isScaled()) {
      this.#pin = null;
    }
  }

  /**
   * Whether the rows are taller than the hider can be.
   *
   * @returns {boolean}
   */
  isScaled(): boolean {
    return this.#elementHeight !== null && this.#contentHeight > this.#elementHeight;
  }

  /**
   * The height the hider takes. Read it from here, never back from `hider.style.height`: the browser
   * writes a large length out with six significant digits, so a copy of the string is another height.
   *
   * @returns {number | null} `null` before the hider was sized.
   */
  getElementHeight(): number | null {
    return this.#elementHeight;
  }

  /**
   * The height of all the rows with the column headers.
   *
   * @returns {number}
   */
  getContentHeight(): number {
    return this.#contentHeight;
  }

  /**
   * The height of the visible part of the hider that the range was set for.
   *
   * @returns {number}
   */
  getViewportHeight(): number {
    return this.#viewportHeight;
  }

  /**
   * The row offset with the last row at the bottom of the viewport.
   *
   * @returns {number}
   */
  getLastRowOffset(): number {
    return this.#lastRowOffset;
  }

  /**
   * The row offset that a scroll offset stands for.
   *
   * @param {number} scrollOffset The scroll offset.
   * @returns {number}
   */
  toRowOffset(scrollOffset: number): number {
    if (!this.isScaled() || scrollOffset <= 0) {
      return scrollOffset;
    }

    if (scrollOffset >= this.#lastScrollOffset) {
      return scrollOffset + this.#lastRowOffset - this.#lastScrollOffset;
    }

    if (this.#pin === null) {
      return Math.round(scrollOffset * this.#getSlope());
    }

    const { scrollOffset: pinnedScroll, rowOffset: pinnedRow } = this.#pin;

    if (scrollOffset <= pinnedScroll) {
      return Math.round(pinnedRow * (scrollOffset / pinnedScroll));
    }

    const progress = (scrollOffset - pinnedScroll) / (this.#lastScrollOffset - pinnedScroll);

    return Math.round(pinnedRow + (progress * (this.#lastRowOffset - pinnedRow)));
  }

  /**
   * The row offset that a scroll offset stands for, when the viewport may have changed its height since the
   * range was set. The browser pulls the scroll offset of a viewport that grew at the end back to its new end.
   * Read on the old range, that offset is one of rows above the end.
   *
   * @param {number} scrollOffset The scroll offset.
   * @param {number} viewportHeight The height the viewport has now.
   * @returns {number}
   */
  toRowOffsetInViewport(scrollOffset: number, viewportHeight: number): number {
    const hasGrown = this.isScaled() && viewportHeight > this.#viewportHeight;
    const end = (this.#elementHeight ?? 0) - viewportHeight;

    if (hasGrown && scrollOffset >= end - SCROLL_OFFSET_STEP) {
      return scrollOffset + this.#lastRowOffset - this.#lastScrollOffset;
    }

    return this.toRowOffset(scrollOffset);
  }

  /**
   * Whether a page that scrolls the rows is scrolled past them, to what it shows below the grid.
   *
   * @param {number} scrollOffset The scroll offset.
   * @param {number} viewportHeight The height of the viewport.
   * @returns {boolean} `false` while nothing is scaled.
   */
  isPastEnd(scrollOffset: number, viewportHeight: number): boolean {
    return this.isScaled() && scrollOffset > (this.#elementHeight ?? 0) - viewportHeight + SCROLL_OFFSET_STEP;
  }

  /**
   * The whole scroll offset nearest to a row offset on the even mapping. Many row offsets share one, so
   * the caller pins the pair it writes.
   *
   * @param {number} rowOffset The row offset.
   * @returns {number}
   */
  toScrollOffset(rowOffset: number): number {
    if (!this.isScaled() || rowOffset <= 0) {
      return rowOffset;
    }

    if (rowOffset >= this.#lastRowOffset) {
      return rowOffset - this.#lastRowOffset + this.#lastScrollOffset;
    }

    return this.#clampBetweenEnds(Math.round(rowOffset / this.#getSlope()));
  }

  /**
   * The nearest scroll offset that differs from the given one and lies between the ends.
   *
   * @param {number} scrollOffset The scroll offset to step away from.
   * @param {number} step The number of pixels to step.
   * @returns {number}
   */
  stepAwayFrom(scrollOffset: number, step: number): number {
    return scrollOffset + step < this.#lastScrollOffset ? scrollOffset + step : scrollOffset - step;
  }

  /**
   * Bends the mapping through the given pair. On an end, or while nothing is scaled, the mapping is exact
   * without a pin and none is kept.
   *
   * @param {number} scrollOffset The scroll offset.
   * @param {number} rowOffset The row offset it must stand for.
   */
  pin(scrollOffset: number, rowOffset: number): void {
    const isBetweenEnds = scrollOffset > 0 && scrollOffset < this.#lastScrollOffset;

    this.#pin = this.isScaled() && isBetweenEnds ? { scrollOffset, rowOffset } : null;
  }

  /**
   * Puts the even mapping back.
   */
  unpin(): void {
    this.#pin = null;
  }

  /**
   * Whether the given pair can stay as it is: both ends stay reachable, and neither side of the pair gets
   * much steeper than the even mapping, which would make the scroll race through the rows there.
   *
   * @param {number} scrollOffset The scroll offset.
   * @param {number} rowOffset The row offset.
   * @returns {boolean}
   */
  canHold(scrollOffset: number, rowOffset: number): boolean {
    if (!this.isScaled()) {
      return scrollOffset === rowOffset;
    }

    if (scrollOffset <= 0 || scrollOffset >= this.#lastScrollOffset) {
      return Math.abs(this.toRowOffset(scrollOffset) - rowOffset) < 1;
    }

    const slope = this.#getSlope();
    const isNearSlope = (value: number) => value >= slope / MAX_SLOPE_DRIFT && value <= slope * MAX_SLOPE_DRIFT;

    return isNearSlope(rowOffset / scrollOffset) &&
      isNearSlope((this.#lastRowOffset - rowOffset) / (this.#lastScrollOffset - scrollOffset));
  }

  /**
   * How many pixels of rows one pixel of scroll stands for on the even mapping.
   *
   * @returns {number}
   */
  #getSlope(): number {
    return this.#lastRowOffset / this.#lastScrollOffset;
  }

  /**
   * Keeps a scroll offset off both ends.
   *
   * @param {number} scrollOffset The scroll offset.
   * @returns {number}
   */
  #clampBetweenEnds(scrollOffset: number): number {
    return Math.max(Math.min(scrollOffset, this.#lastScrollOffset - 1), 1);
  }
}
