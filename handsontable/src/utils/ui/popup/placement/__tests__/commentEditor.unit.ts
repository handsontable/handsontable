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

  it('opens at the cell\'s own left edge when the anchor column comes before the rendered ones', () => {
    // 200 + 50 + 0
    expect(computeCommentEditorPosition({ ...input, anchorWidth: 0 }).x).toBe(250);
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

  describe('with a gutter at the left edge', () => {
    // A 15px gutter on both edges: the box runs from 15 to 985, and page x = 0 sits 15px from the viewport's
    // left edge when the window is not scrolled.
    const gutter = {
      ...input,
      viewport: { innerWidth: 1000, innerHeight: 800, boxLeft: 15, boxRight: 985 },
      scroll: { x: 0, y: 70 },
    };

    it('opens at the cell\'s inline end in page coordinates, which the gutter shifts from the viewport\'s', () => {
      // 200 - 15 + 100
      expect(computeCommentEditorPosition(gutter).x).toBe(285);
    });

    it('flips to the left of the cell when it does not fit before the box\'s right edge', () => {
      // 200 + 100 + 240 = 540 fits a box ending at 540, and not one ending at 539.
      expect(computeCommentEditorPosition({ ...gutter, viewport: { ...gutter.viewport, boxRight: 540 } }).x).toBe(285);
      expect(computeCommentEditorPosition({ ...gutter, viewport: { ...gutter.viewport, boxRight: 539 } }).x)
        .toBe(200 - 15 - 240 - 1);
    });
  });

  describe('with an origin the caller measured', () => {
    // A transformed root element shifts the page's origin by 20px and its box moves with the scroll, so
    // the origin is not the box's left edge less the scroll offset.
    it('takes page x = 0 from `originX` and not from the box and the scroll', () => {
      const scrolled = {
        ...input,
        viewport: { innerWidth: 1000, innerHeight: 800, boxLeft: -30, boxRight: 955, originX: -30 },
        scroll: { x: 50, y: 70 },
      };

      // 200 + 30 + 100, where the box less the scroll would give 200 + 80 + 100.
      expect(computeCommentEditorPosition(scrolled).x).toBe(330);
      expect(computeCommentEditorPosition({
        ...scrolled,
        viewport: { innerWidth: 1000, innerHeight: 800, boxLeft: -30, boxRight: 955 },
      }).x).toBe(380);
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

    it('keeps the 1px of a block that spans columns, except when it flips', () => {
      const spanning = { ...rtl, spansColumns: true };
      const roomy = { ...spanning, cell: { ...input.cell, left: 500 }, scroll: { x: 0, y: 70 } };

      // 500 + 0 + 100 - 1 - (240 + 100)
      expect(computeCommentEditorPosition(roomy).x).toBe(259);
      // A flip writes x again: 200 + 50 + 100 + 1.
      expect(computeCommentEditorPosition(spanning).x).toBe(351);
    });

    it('flips to 1px past the cell\'s own left edge when the anchor column comes before the rendered ones', () => {
      // 200 + 50 + 0 - 240 = 10, which is before 50: 200 + 50 + 0 + 1.
      expect(computeCommentEditorPosition({ ...rtl, anchorWidth: 0 }).x).toBe(251);
    });

    it('does not flip an editor that starts exactly at the window\'s scroll offset', () => {
      // 240 + 50 + 100 - 340 = 50; one pixel to the left flips: 239 + 50 + 100 + 1.
      expect(computeCommentEditorPosition({ ...rtl, cell: { ...input.cell, left: 240 } }).x).toBe(50);
      expect(computeCommentEditorPosition({ ...rtl, cell: { ...input.cell, left: 239 } }).x).toBe(390);
    });

    describe('under a transformed root element', () => {
      // The origin is where the transform and the scroll put it, so the visible left edge (viewport x = 0, which
      // `boxLeft` is here) is `-originX` in page coordinates, and is the scroll offset only on a page nothing moves.
      const shifted = (originX: number, left: number) => ({
        ...rtl,
        cell: { ...input.cell, left },
        scroll: { x: -50, y: 70 },
        viewport: { innerWidth: 1000, innerHeight: 800, boxLeft: 0, boxRight: 1000, originX },
      });

      it('stays on the left of the cell while the editor starts inside the viewport, for a page shifted right', () => {
        // 250 - 20 - 240 = -10: 10px inside the viewport, which the scroll offset (-50) would not tell.
        expect(computeCommentEditorPosition(shifted(20, 250)).x).toBe(-10);
        // The same editor flips once it starts before the viewport: 230 - 20 + 100 + 1.
        expect(computeCommentEditorPosition(shifted(20, 230)).x).toBe(311);
      });

      it('flips when the editor starts before the viewport, for a page shifted left', () => {
        // 250 + 20 - 240 = 30: 10px inside the viewport.
        expect(computeCommentEditorPosition(shifted(-20, 250)).x).toBe(30);
        // 230 + 20 - 240 = 10: 10px before the viewport, and past the scroll offset (-50) the old test used:
        // 230 + 20 + 100 + 1.
        expect(computeCommentEditorPosition(shifted(-20, 230)).x).toBe(351);
      });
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
    // 1px below the window's top edge, the editor reaches up by that 1px of a 3px overhang.
    expect(computeSelectionBorderReach(3, 71, 70)).toBe(1);
  });
});
