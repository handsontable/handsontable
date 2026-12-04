import {
  computeCellAnchoredListTop,
  computeFlippedListBottom,
  countMultiSelectListRows,
  getCellAnchorRect,
} from '../multiSelectList';
import { getInlineStartFlipOffset, opensAboveCell, opensTowardInlineStart } from '../editorList';

/**
 * The cases the fixture replay cannot reach, worked out by hand from the multi-select editor's formulas:
 * the row cap (the fixtures do not record the entry height), the anchor box in each direction, and the
 * boundaries of the side decisions the editor lists share.
 */

describe('countMultiSelectListRows', () => {
  const read = {
    availableHeight: 200,
    entryHeight: 30,
    chromeHeight: 10,
    searchHeight: 0,
    entriesCount: 10,
    visibleRows: null,
    naturalHeight: 300,
  };

  it('shows every entry of a list that fits, or `visibleRows` of them', () => {
    expect(countMultiSelectListRows({ ...read, availableHeight: 500 })).toBe(10);
    expect(countMultiSelectListRows({ ...read, availableHeight: 500, visibleRows: 4 })).toBe(4);
  });

  it('shows one entry fewer than fit when the list does not fit', () => {
    // floor(200 / 30) - 1
    expect(countMultiSelectListRows(read)).toBe(5);
  });

  it('counts a list as fitting when the room equals its entries plus its chrome', () => {
    // 300 + 10: a room of 310 fits every entry; 309 trims to floor(309 / 30) - 1.
    expect(countMultiSelectListRows({ ...read, availableHeight: 310 })).toBe(10);
    expect(countMultiSelectListRows({ ...read, availableHeight: 309 })).toBe(9);
  });

  it('takes chrome beyond one entry of slack, and the search field, off the room', () => {
    // floor((200 - 30) / 30) - 1; without the chrome beyond one entry it would be 5.
    expect(countMultiSelectListRows({ ...read, chromeHeight: 60 })).toBe(4);
    // floor((200 - 40) / 30) - 1
    expect(countMultiSelectListRows({ ...read, searchHeight: 40 })).toBe(4);
  });

  it('never shows fewer than one entry, nor more than `visibleRows`', () => {
    expect(countMultiSelectListRows({ ...read, availableHeight: 20 })).toBe(1);
    expect(countMultiSelectListRows({ ...read, visibleRows: 3 })).toBe(3);
    // A `visibleRows` of 0 does not cap a list that is trimmed.
    expect(countMultiSelectListRows({ ...read, visibleRows: 0 })).toBe(5);
  });

  it('shows nothing for a list without entries', () => {
    expect(countMultiSelectListRows({ ...read, entriesCount: 0, naturalHeight: 0, availableHeight: 0 })).toBe(0);
  });
});

describe('getCellAnchorRect', () => {
  const root = { top: 10, left: 100, width: 500, height: 300 };
  const cell = { top: 40, start: 60, width: 80, height: 25 };

  it('counts `start` from the root\'s left edge in an LTR grid', () => {
    expect(getCellAnchorRect(root, cell, 'ltr')).toEqual({ top: 50, left: 160, width: 80, height: 25 });
  });

  it('counts `start` from the root\'s right edge in an RTL grid', () => {
    // 600 - 60 - 80
    expect(getCellAnchorRect(root, cell, 'rtl')).toEqual({ top: 50, left: 460, width: 80, height: 25 });
  });
});

describe('computeCellAnchoredListTop', () => {
  it('puts the wrapper on the anchor\'s bottom edge, against the containing block, with no clamp', () => {
    expect(computeCellAnchoredListTop({ top: 50, height: 25 }, { top: 0 })).toBe(75);
    expect(computeCellAnchoredListTop({ top: 50, height: 25 }, { top: -20 })).toBe(95);
    expect(computeCellAnchoredListTop({ top: 5000, height: 25 }, { top: 0 })).toBe(5025);
  });
});

describe('computeFlippedListBottom', () => {
  it('lifts a list that opens above its cell by the cell\'s height and 1px', () => {
    expect(computeFlippedListBottom(29)).toBe(30);
  });
});

describe('the side rules the editor lists share', () => {
  it('opens a list above its cell only when it does not fit below and the room above is larger by more than the cell', () => {
    expect(opensAboveCell(100, 200, 50, 30)).toBe(true);
    expect(opensAboveCell(50, 200, 50, 30)).toBe(false);
    expect(opensAboveCell(100, 80, 50, 30)).toBe(false);
    expect(opensAboveCell(100, 81, 50, 30)).toBe(true);
  });

  it('opens a list toward the inline start only when it does not fit toward the end and the start has more room', () => {
    expect(opensTowardInlineStart(200, 300, 150)).toBe(true);
    expect(opensTowardInlineStart(150, 300, 150)).toBe(false);
    expect(opensTowardInlineStart(200, 150, 150)).toBe(false);
  });

  it('moves a flipped list back by what it overhangs its cell by', () => {
    expect(getInlineStartFlipOffset(207, 101)).toBe(-106);
  });
});
