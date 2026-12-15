import { SCROLL_OFFSET_STEP } from './rowScrollScale';
import type { RowScrollScale } from './rowScrollScale';

/**
 * The element or window that scrolls the rows, with what its offsets are measured against.
 */
export interface RowScroller {
  element: HTMLElement | Window | null;
  rootWindow: Window;
  rowScrollScale: RowScrollScale;
  /**
   * The distance from the start of the scroller's content to the top of the hider. Not 0 only when the window
   * scrolls the rows.
   */
  hiderOffset: number;
}

/**
 * @param {RowScroller} scroller The scroller of the rows.
 * @returns {number} The offset the browser holds.
 */
function readNativeOffset({ element, rootWindow }: RowScroller): number {
  return element === rootWindow ? rootWindow.scrollY : (element as HTMLElement).scrollTop;
}

/**
 * @param {RowScroller} scroller The scroller of the rows.
 * @param {number} offset The offset to hand to the browser.
 */
function writeNativeOffset({ element, rootWindow }: RowScroller, offset: number): void {
  if (element === rootWindow) {
    rootWindow.scrollTo(rootWindow.scrollX, offset);
  } else {
    (element as HTMLElement).scrollTop = offset;
  }
}

/**
 * Writes a scroll offset and pins the row offset it stands for, so the rows land on the exact pixel although
 * the scroll offset was rounded.
 *
 * @param {RowScroller} scroller The scroller of the rows.
 * @param {number} rowOffset The row offset, relative to the hider.
 */
function scrollScaledRowsTo(scroller: RowScroller, rowOffset: number): void {
  const { rowScrollScale, hiderOffset } = scroller;
  const current = readNativeOffset(scroller) - hiderOffset;
  let target = rowScrollScale.toScrollOffset(rowOffset);

  // Two row offsets can share one scroll offset. The browser fires no `scroll` event for an offset it already
  // holds, and the event is what draws the rows, so take a neighbor: the pin makes it just as exact.
  if (Math.abs(target - current) < SCROLL_OFFSET_STEP && rowScrollScale.toRowOffset(current) !== rowOffset) {
    target = rowScrollScale.stepAwayFrom(current, SCROLL_OFFSET_STEP);
  }

  writeNativeOffset(scroller, target + hiderOffset);

  const reached = readNativeOffset(scroller) - hiderOffset;

  // The browser is not there when the page cannot scroll that far, or when it scrolls smoothly. The pair would
  // be a wrong one then, and the even mapping takes the scroll to the row it aims at.
  if (Math.abs(reached - target) <= SCROLL_OFFSET_STEP) {
    rowScrollScale.pin(reached, rowOffset);
  } else {
    rowScrollScale.unpin();
  }
}

/**
 * Scrolls the rows to a position given as a sum of row heights.
 *
 * @param {RowScroller} scroller The scroller of the rows.
 * @param {number} position The position, measured like the offset of the scroller.
 * @returns {boolean} Whether the rows moved.
 */
export function scrollRowsTo(scroller: RowScroller, position: number): boolean {
  const { rowScrollScale, hiderOffset } = scroller;
  const readPosition = () => rowScrollScale.toRowOffset(readNativeOffset(scroller) - hiderOffset) + hiderOffset;

  if (!rowScrollScale.isScaled()) {
    const oldOffset = readNativeOffset(scroller);

    if (position === oldOffset) {
      return false;
    }

    writeNativeOffset(scroller, position);

    return oldOffset !== readNativeOffset(scroller);
  }

  const oldPosition = readPosition();

  if (position === oldPosition) {
    return false;
  }

  scrollScaledRowsTo(scroller, position - hiderOffset);

  return oldPosition !== readPosition();
}

/**
 * Keeps the rows at an offset after the range of the scale changed. The scroll offset is left alone, and no
 * scroll gesture in progress is disturbed, unless keeping it would put rows out of reach.
 *
 * @param {RowScroller} scroller The scroller of the rows.
 * @param {number} rowOffset The row offset, relative to the hider.
 */
function keepRowsAt(scroller: RowScroller, rowOffset: number): void {
  const { rowScrollScale, hiderOffset } = scroller;
  const current = readNativeOffset(scroller) - hiderOffset;

  if (rowScrollScale.canHold(current, rowOffset)) {
    rowScrollScale.pin(current, rowOffset);

    return;
  }

  // The refused pair can still be pinned from before the change, and would read as the position asked for.
  rowScrollScale.unpin();
  scrollRowsTo(scroller, Math.min(rowOffset, rowScrollScale.getLastRowOffset()) + hiderOffset);
}

/**
 * The heights a change of the scroll range is made of.
 */
export interface RowRange {
  /**
   * The height of all the rows with the column headers.
   */
  contentHeight: number;
  /**
   * The tallest the hider can be.
   */
  maxElementHeight: number;
  /**
   * Gives the hider the height it takes in the new range.
   */
  resizeHider: () => void;
  /**
   * Reads the height of the visible part of the hider, without the horizontal scrollbar.
   */
  readViewportHeight: () => number;
}

/**
 * Changes the range the rows scroll in and keeps what the user looks at: the rows in the viewport, or the page
 * content below the grid.
 *
 * @param {RowScroller} scroller The scroller of the rows.
 * @param {RowRange} range The new range.
 */
export function changeRowRange(scroller: RowScroller, range: RowRange): void {
  const { rowScrollScale, hiderOffset } = scroller;
  const oldElementHeight = rowScrollScale.getElementHeight() ?? 0;
  // Read before the hider is resized: a shorter one makes the browser pull the offset back.
  const scrollOffset = readNativeOffset(scroller) - hiderOffset;

  range.resizeHider();

  const viewportHeight = range.readViewportHeight();
  const wasPastEnd = rowScrollScale.isPastEnd(scrollOffset, viewportHeight);
  const rowOffset = rowScrollScale.toRowOffsetInViewport(scrollOffset, viewportHeight);

  rowScrollScale.setRange(range.contentHeight, range.maxElementHeight, viewportHeight);

  if (!wasPastEnd) {
    keepRowsAt(scroller, rowOffset);

    return;
  }

  const target = scrollOffset + (rowScrollScale.getElementHeight() ?? 0) - oldElementHeight + hiderOffset;

  rowScrollScale.unpin();

  if (Math.abs(readNativeOffset(scroller) - target) > SCROLL_OFFSET_STEP) {
    writeNativeOffset(scroller, target);
  }
}

/**
 * Brings the range up to date with a viewport that changed its height, and nothing else. It runs before a draw
 * picks its rows: the browser moves the scroll offset of a viewport that grew at the end, and on the old range
 * that offset stands for rows further up, so the draw would leave the viewport short of rows.
 *
 * @param {RowScroller} scroller The scroller of the rows.
 * @param {Function} readViewportHeight Reads the height of the visible part of the hider.
 */
export function followViewportHeight(scroller: RowScroller, readViewportHeight: () => number): void {
  const { rowScrollScale } = scroller;

  if (!rowScrollScale.isScaled()) {
    return;
  }

  const viewportHeight = readViewportHeight();

  if (viewportHeight === rowScrollScale.getViewportHeight()) {
    return;
  }

  changeRowRange(scroller, {
    contentHeight: rowScrollScale.getContentHeight(),
    maxElementHeight: rowScrollScale.getElementHeight() ?? Infinity,
    resizeHider: () => {},
    readViewportHeight: () => viewportHeight,
  });
}
