import { computeCommentEditorPosition, computeSelectionBorderReach } from '../commentEditor';
import type { CommentEditorPlacementInput } from '../commentEditor';

/**
 * The cases the fixture replay cannot reach, worked out by hand from `Comments#refreshEditor()`: scrollbars
 * that take space (Playwright's Chromium hides them), a merged block, an anchor at a neighbor of a hidden row,
 * and the asymmetric RTL fit test.
 */

const input: CommentEditorPlacementInput = {
  cell: { top: 100, left: 200, width: 100, height: 30 },
  anchorWidth: 100,
  anchorRowOffset: 0,
  spansColumns: false,
  blockHeight: undefined,
  editor: { width: 240, height: 90 },
  viewport: { innerWidth: 1000, innerHeight: 800 },
  scrollbars: { vertical: 0, horizontal: 0 },
  scroll: { x: 50, y: 70 },
  direction: 'ltr',
};

describe('computeCommentEditorPosition', () => {
  it('opens top-aligned with the cell, at its inline end, in page coordinates', () => {
    expect(computeCommentEditorPosition(input)).toEqual({ x: 350, y: 170, flipsUp: false });
  });

  it('moves 1px back onto the last border of a block that spans columns', () => {
    expect(computeCommentEditorPosition({ ...input, spansColumns: true }).x).toBe(349);
  });

  it('moves down by the anchor row when it is anchored at the row above a hidden one', () => {
    expect(computeCommentEditorPosition({ ...input, anchorRowOffset: 30 }).y).toBe(200);
  });

  describe('in an LTR grid', () => {
    it('flips to the left of the cell, 1px before it, when it does not fit before the vertical scrollbar', () => {
      // 200 + 100 + 240 = 540 fits a 550px viewport, and not one whose scrollbar takes 15px of it.
      const narrow = { ...input, viewport: { innerWidth: 550, innerHeight: 800 } };

      expect(computeCommentEditorPosition(narrow).x).toBe(350);
      expect(computeCommentEditorPosition({ ...narrow, scrollbars: { vertical: 15, horizontal: 0 } }).x).toBe(9);
    });

    it('does not flip an editor that ends exactly at the edge', () => {
      // 200 + 100 + 240 = 540
      expect(computeCommentEditorPosition({ ...input, viewport: { innerWidth: 540, innerHeight: 800 } }).x)
        .toBe(350);
      expect(computeCommentEditorPosition({ ...input, viewport: { innerWidth: 539, innerHeight: 800 } }).x)
        .toBe(9);
    });
  });

  describe('in an RTL grid', () => {
    const rtl = { ...input, direction: 'rtl' as const };

    it('opens on the left of the cell', () => {
      // 500 + 0 + 100 - (240 + 100)
      expect(computeCommentEditorPosition({ ...rtl, cell: { ...input.cell, left: 500 }, scroll: { x: 0, y: 70 } }).x)
        .toBe(260);
    });

    it('flips to the right of the anchor, 1px past it, only when it would start before the window\'s scroll offset', () => {
      // 200 + 50 + 100 - 340 = 10, which is before 50.
      expect(computeCommentEditorPosition(rtl).x).toBe(351);
    });

    it('does not flip an editor that starts exactly at the window\'s scroll offset', () => {
      // 240 + 50 + 100 - 340 = 50; one pixel to the left flips: 239 + 50 + 100 + 1.
      expect(computeCommentEditorPosition({ ...rtl, cell: { ...input.cell, left: 240 } }).x).toBe(50);
      expect(computeCommentEditorPosition({ ...rtl, cell: { ...input.cell, left: 239 } }).x).toBe(390);
    });

    it('reads no viewport width', () => {
      const position = computeCommentEditorPosition({
        ...rtl,
        cell: { ...input.cell, left: 500 },
        scroll: { x: 0, y: 70 },
        viewport: { innerWidth: 100, innerHeight: 800 },
        scrollbars: { vertical: 15, horizontal: 0 },
      });

      expect(position.x).toBe(260);
    });
  });

  describe('on the vertical axis', () => {
    it('flips up, its bottom 1px above the cell\'s, when it does not fit above the viewport\'s bottom', () => {
      // 720 + 90 > 800: 720 + 70 - (90 - 30 + 1)
      expect(computeCommentEditorPosition({ ...input, cell: { ...input.cell, top: 720 } }))
        .toEqual({ x: 350, y: 729, flipsUp: true });
    });

    it('does not flip an editor that ends exactly at the viewport\'s bottom', () => {
      // 710 + 90 = 800
      expect(computeCommentEditorPosition({ ...input, cell: { ...input.cell, top: 710 } }))
        .toEqual({ x: 350, y: 780, flipsUp: false });
      expect(computeCommentEditorPosition({ ...input, cell: { ...input.cell, top: 711 } }).flipsUp).toBe(true);
    });

    it('counts the horizontal scrollbar', () => {
      const cell = { ...input.cell, top: 700 };

      expect(computeCommentEditorPosition({ ...input, cell }).flipsUp).toBe(false);
      expect(computeCommentEditorPosition({ ...input, cell, scrollbars: { vertical: 0, horizontal: 15 } }))
        .toEqual({ x: 350, y: 709, flipsUp: true });
    });

    it('lines a flipped editor up with the bottom of the merged block it takes the height of', () => {
      // 720 + 70 - (90 - 60 + 1)
      expect(computeCommentEditorPosition({ ...input, cell: { ...input.cell, top: 720 }, blockHeight: 60 }).y)
        .toBe(759);
    });
  });
});

describe('computeSelectionBorderReach', () => {
  it('reaches the selection border, never above the window\'s top edge', () => {
    expect(computeSelectionBorderReach(1, 170, 70)).toBe(1);
    expect(computeSelectionBorderReach(1, 70, 70)).toBe(0);
  });
});
