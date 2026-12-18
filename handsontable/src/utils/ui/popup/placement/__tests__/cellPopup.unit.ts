import {
  computeCellPopupPosition,
  computeStackedCellPopupPosition,
  CELL_POPUP_PADDING,
  resolveCellPopupFollow,
  resolveCellPopupLimit,
} from '../cellPopup';

const viewport = { width: 1000, height: 800 };
const bounds = { left: 100, top: 50, right: 700, bottom: 500 };
const popup = { width: 120, height: 30 };

describe('cellPopup placement', () => {
  describe('resolveCellPopupLimit', () => {
    it('takes the window as the limit', () => {
      expect(resolveCellPopupLimit(viewport)).toEqual({ left: 0, top: 0, right: 1000, bottom: 800 });
    });
  });

  describe('resolveCellPopupFollow', () => {
    const inWindow = { left: 200, top: 100, width: 50, height: 23 };
    const afterWindow = { left: 1100, top: 100, width: 50, height: 23 };
    const belowWindow = { left: 200, top: 820, width: 50, height: 23 };

    it('keeps a popup that opens inside the window, and marks it beside a cell in the window', () => {
      expect(resolveCellPopupFollow(false, true, inWindow, viewport)).toEqual({ followsCell: false, besideCell: true });
      expect(resolveCellPopupFollow(true, true, afterWindow, viewport))
        .toEqual({ followsCell: false, besideCell: false });
    });

    it('lets a shown popup that was beside its cell go with the cell out of the window', () => {
      expect(resolveCellPopupFollow(true, false, afterWindow, viewport))
        .toEqual({ followsCell: true, besideCell: true });
      expect(resolveCellPopupFollow(true, false, belowWindow, viewport))
        .toEqual({ followsCell: true, besideCell: true });
    });

    it('keeps a popup opened for a cell outside the window inside it until the cell comes in', () => {
      expect(resolveCellPopupFollow(false, false, afterWindow, viewport))
        .toEqual({ followsCell: false, besideCell: false });
      expect(resolveCellPopupFollow(false, false, inWindow, viewport))
        .toEqual({ followsCell: false, besideCell: true });
    });
  });

  describe('computeCellPopupPosition', () => {
    it('opens at the inline end of the cell, top-aligned, in LTR', () => {
      expect(computeCellPopupPosition({
        cell: { left: 200, top: 100, width: 50, height: 23 }, popup, viewport, bounds, direction: 'ltr',
      })).toEqual({ left: 250, top: 100 });
    });

    it('stays at the inline end in LTR when it leaves the grid box, and flips to the inline start at the window edge', () => {
      expect(computeCellPopupPosition({
        cell: { left: 600, top: 100, width: 50, height: 23 }, popup, viewport, bounds, direction: 'ltr',
      })).toEqual({ left: 650, top: 100 });
      expect(computeCellPopupPosition({
        cell: { left: 900, top: 100, width: 50, height: 23 }, popup, viewport, bounds, direction: 'ltr',
      })).toEqual({ left: 780, top: 100 });
    });

    it('opens on the left of the cell in RTL past the grid edge, and flips to the right at the window edge', () => {
      expect(computeCellPopupPosition({
        cell: { left: 400, top: 100, width: 50, height: 23 }, popup, viewport, bounds, direction: 'rtl',
      })).toEqual({ left: 280, top: 100 });
      expect(computeCellPopupPosition({
        cell: { left: 150, top: 100, width: 50, height: 23 }, popup, viewport, bounds, direction: 'rtl',
      })).toEqual({ left: 30, top: 100 });
      expect(computeCellPopupPosition({
        cell: { left: 80, top: 100, width: 50, height: 23 }, popup, viewport, bounds, direction: 'rtl',
      })).toEqual({ left: 130, top: 100 });
    });

    it('keeps a shown popup at its cell, with no block-axis clamp, when the cell is above the window', () => {
      expect(computeCellPopupPosition({
        cell: { left: 200, top: -40, width: 50, height: 23 },
        popup,
        viewport,
        bounds: { left: 100, top: -100, right: 700, bottom: 350 },
        direction: 'ltr',
        followsCell: true,
      })).toEqual({ left: 250, top: -40 });
    });

    it('keeps a shown popup at its cell, with no block-axis clamp, when the cell is below the window', () => {
      expect(computeCellPopupPosition({
        cell: { left: 200, top: 820, width: 50, height: 23 },
        popup,
        viewport,
        bounds: { left: 100, top: 500, right: 700, bottom: 950 },
        direction: 'ltr',
        followsCell: true,
      })).toEqual({ left: 250, top: 820 });
    });

    it('keeps a shown popup beside its cell, with no inline-axis clamp, when the cell is before or after the window', () => {
      expect(computeCellPopupPosition({
        cell: { left: -80, top: 100, width: 50, height: 23 },
        popup,
        viewport,
        bounds: { left: -300, top: 50, right: 300, bottom: 500 },
        direction: 'ltr',
        followsCell: true,
      })).toEqual({ left: -30, top: 100 });
      expect(computeCellPopupPosition({
        cell: { left: 1100, top: 100, width: 50, height: 23 },
        popup,
        viewport,
        bounds: { left: 700, top: 50, right: 1300, bottom: 500 },
        direction: 'ltr',
        followsCell: true,
      })).toEqual({ left: 1150, top: 100 });
    });

    it('opens a popup inside the window when its cell is outside the window', () => {
      expect(computeCellPopupPosition({
        cell: { left: 200, top: 820, width: 50, height: 23 },
        popup,
        viewport,
        bounds: { left: 100, top: 500, right: 700, bottom: 950 },
        direction: 'ltr',
      })).toEqual({ left: 250, top: 800 - 30 - CELL_POPUP_PADDING });
      expect(computeCellPopupPosition({
        cell: { left: 1100, top: 100, width: 50, height: 23 },
        popup,
        viewport,
        bounds: { left: 700, top: 50, right: 1300, bottom: 500 },
        direction: 'ltr',
      })).toEqual({ left: 1000 - 120 - CELL_POPUP_PADDING, top: 100 });
      expect(computeCellPopupPosition({
        cell: { left: 1100, top: 100, width: 50, height: 23 },
        popup,
        viewport,
        bounds: { left: 700, top: 50, right: 1300, bottom: 500 },
        direction: 'rtl',
      })).toEqual({ left: 1000 - 120 - CELL_POPUP_PADDING, top: 100 });
    });

    it('is moved back inside the window when the grid\'s own scroll took the cell out of the grid box and the window', () => {
      expect(computeCellPopupPosition({
        cell: { left: 200, top: -40, width: 50, height: 23 },
        popup,
        viewport,
        bounds: { left: 100, top: 16, right: 700, bottom: 216 },
        direction: 'ltr',
      })).toEqual({ left: 250, top: CELL_POPUP_PADDING });
    });

    it('stays at its cell past the bottom and the top of the grid box', () => {
      expect(computeCellPopupPosition({
        cell: { left: 200, top: 490, width: 50, height: 23 }, popup, viewport, bounds, direction: 'ltr',
      })).toEqual({ left: 250, top: 490 });
      expect(computeCellPopupPosition({
        cell: { left: 200, top: 40, width: 50, height: 23 }, popup, viewport, bounds, direction: 'ltr',
      })).toEqual({ left: 250, top: 40 });
    });

    it('keeps the padding from the bottom and the top of the window', () => {
      expect(computeCellPopupPosition({
        cell: { left: 200, top: 790, width: 50, height: 23 }, popup, viewport, bounds, direction: 'ltr',
      })).toEqual({ left: 250, top: 800 - 30 - CELL_POPUP_PADDING });
      expect(computeCellPopupPosition({
        cell: { left: 200, top: 5, width: 50, height: 23 }, popup, viewport, bounds, direction: 'ltr',
      })).toEqual({ left: 250, top: CELL_POPUP_PADDING });
    });

    it('moves to the padding when the cell starts 1 to 11 px below the top of the window', () => {
      [1, 5, 11].forEach((top) => {
        expect(computeCellPopupPosition({
          cell: { left: 200, top, width: 50, height: 23 }, popup, viewport, bounds, direction: 'ltr',
        })).toEqual({ left: 250, top: CELL_POPUP_PADDING });
      });
    });

    it('stays at its cell when the cell starts the padding or more below the top of the window', () => {
      [12, 30].forEach((top) => {
        expect(computeCellPopupPosition({
          cell: { left: 200, top, width: 50, height: 23 }, popup, viewport, bounds, direction: 'ltr',
        })).toEqual({ left: 250, top });
      });
    });

    it('ignores the grid box for a popup larger than it', () => {
      expect(computeCellPopupPosition({
        cell: { left: 110, top: 60, width: 20, height: 23 },
        popup: { width: 280, height: 200 },
        viewport,
        bounds: { left: 100, top: 50, right: 300, bottom: 150 },
        direction: 'ltr',
      })).toEqual({ left: 130, top: 60 });
    });

    it('stays at the top of its cell, not over the column headers, when it is taller than a small grid', () => {
      expect(computeCellPopupPosition({
        cell: { left: 199, top: 178, width: 83, height: 29 },
        popup: { width: 280, height: 220 },
        viewport: { width: 1200, height: 1129 },
        bounds: { left: 50, top: 119, right: 1150, bottom: 322 },
        direction: 'ltr',
      })).toEqual({ left: 282, top: 178 });
    });

    it('caps the size to the room inside the viewport when the viewport is too small too', () => {
      expect(computeCellPopupPosition({
        cell: { left: 110, top: 60, width: 20, height: 23 },
        popup: { width: 280, height: 200 },
        viewport: { width: 200, height: 100 },
        bounds: { left: 100, top: 50, right: 300, bottom: 150 },
        direction: 'ltr',
      })).toEqual({ left: 12, top: 12, maxWidth: 176, maxHeight: 76 });
    });
  });

  describe('a cell sliding under a band', () => {
    it('keeps the popup at a cell partly under the top band, where the limit would move it down', () => {
      const cell = { left: 200, top: 5, width: 50, height: 23 };

      expect(computeCellPopupPosition({ cell, popup, viewport, bounds, direction: 'ltr' }))
        .toEqual({ left: 250, top: CELL_POPUP_PADDING });
      expect(computeCellPopupPosition({
        cell, popup, viewport, bounds, direction: 'ltr', slidesUnderBand: { top: true, bottom: false },
      })).toEqual({ left: 250, top: 5 });
    });

    it('keeps the bottom clamp when only the top band is crossed', () => {
      expect(computeCellPopupPosition({
        cell: { left: 200, top: 780, width: 50, height: 23 },
        popup,
        viewport,
        bounds,
        direction: 'ltr',
        slidesUnderBand: { top: true, bottom: false },
      })).toEqual({ left: 250, top: 800 - 30 - CELL_POPUP_PADDING });
    });

    it('keeps the popup at a cell partly under the bottom band', () => {
      expect(computeCellPopupPosition({
        cell: { left: 200, top: 480, width: 50, height: 23 },
        popup,
        viewport,
        bounds,
        direction: 'ltr',
        slidesUnderBand: { top: false, bottom: true },
      })).toEqual({ left: 250, top: 480 });
    });

    it('keeps a stacked popup under its base while the cell slides under the top band', () => {
      const base = { left: 250, top: -20, right: 400, bottom: 5 };

      expect(computeStackedCellPopupPosition({ base, popup, viewport, gap: 4, direction: 'ltr' }))
        .toEqual({ left: 250, top: CELL_POPUP_PADDING });
      expect(computeStackedCellPopupPosition({
        base, popup, viewport, gap: 4, direction: 'ltr', slidesUnderBand: { top: true, bottom: false },
      })).toEqual({ left: 250, top: 9 });
    });
  });

  describe('computeCellPopupPosition with a reserve', () => {
    it('places the popup as before while the reserve fits under it', () => {
      expect(computeCellPopupPosition({
        cell: { left: 200, top: 100, width: 50, height: 23 }, popup, viewport, bounds, direction: 'ltr', reserve: 50,
      })).toEqual({ left: 250, top: 100 });
    });

    it('moves the popup up so the reserve and the padding fit under it inside the window', () => {
      expect(computeCellPopupPosition({
        cell: { left: 200, top: 430, width: 50, height: 23 }, popup, viewport, bounds, direction: 'ltr', reserve: 50,
      })).toEqual({ left: 250, top: 430 });
      expect(computeCellPopupPosition({
        cell: { left: 200, top: 730, width: 50, height: 23 }, popup, viewport, bounds, direction: 'ltr', reserve: 50,
      })).toEqual({ left: 250, top: 800 - CELL_POPUP_PADDING - 50 - 30 });
    });

    it('caps the popup to the room the reserve leaves', () => {
      expect(computeCellPopupPosition({
        cell: { left: 200, top: 20, width: 50, height: 23 },
        popup: { width: 120, height: 400 },
        viewport: { width: 1000, height: 300 },
        direction: 'ltr',
        reserve: 60,
      })).toEqual({ left: 250, top: CELL_POPUP_PADDING, maxHeight: 300 - (CELL_POPUP_PADDING * 2) - 60 });
    });

    it('ignores the grid box when the popup and the reserve do not fit it', () => {
      expect(computeCellPopupPosition({
        cell: { left: 200, top: 100, width: 50, height: 23 },
        popup: { width: 120, height: 400 },
        viewport,
        bounds,
        direction: 'ltr',
        reserve: 60,
      })).toEqual({ left: 250, top: 100 });
    });
  });

  describe('computeStackedCellPopupPosition', () => {
    const gap = 4;

    it('goes under the base, a gap apart, with the base\'s left edge in LTR', () => {
      expect(computeStackedCellPopupPosition({
        base: { left: 250, top: 100, right: 400, bottom: 140 }, popup, viewport, gap, direction: 'ltr',
      })).toEqual({ left: 250, top: 144 });
    });

    it('stays under its base, at full size and with no clamp, when the base left the window with its cell', () => {
      expect(computeStackedCellPopupPosition({
        base: { left: 250, top: -700, right: 400, bottom: -660 },
        popup,
        viewport,
        gap,
        direction: 'ltr',
        minHeight: 10,
      })).toEqual({ left: 250, top: -656 });
      expect(computeStackedCellPopupPosition({
        base: { left: 250, top: 900, right: 400, bottom: 940 },
        popup,
        viewport,
        gap,
        direction: 'rtl',
      })).toEqual({ left: 280, top: 944 });
    });

    it('lines its right edge up with the base\'s right edge in RTL', () => {
      expect(computeStackedCellPopupPosition({
        base: { left: 250, top: 100, right: 400, bottom: 140 }, popup, viewport, gap, direction: 'rtl',
      })).toEqual({ left: 280, top: 144 });
    });

    it('goes above the base when there is no room under it in the window and there is room above', () => {
      expect(computeStackedCellPopupPosition({
        base: { left: 200, top: 420, right: 320, bottom: 470 }, popup, viewport, gap, direction: 'ltr',
      })).toEqual({ left: 200, top: 474 });
      expect(computeStackedCellPopupPosition({
        base: { left: 200, top: 720, right: 320, bottom: 770 }, popup, viewport, gap, direction: 'ltr',
      })).toEqual({ left: 200, top: 686 });
    });

    it('stays under the base past the grid box', () => {
      expect(computeStackedCellPopupPosition({
        base: { left: 200, top: 60, right: 320, bottom: 470 }, popup, viewport, gap, direction: 'ltr',
      })).toEqual({ left: 200, top: 474 });
    });

    it('shrinks to the room under the base when the whole popup fits on no side', () => {
      const shortViewport = { width: 1000, height: 500 };

      expect(computeStackedCellPopupPosition({
        base: { left: 200, top: 100, right: 320, bottom: 300 },
        popup: { width: 240, height: 200 },
        viewport: shortViewport,
        gap,
        direction: 'ltr',
        minHeight: 40,
      })).toEqual({ left: 200, top: 304, maxHeight: 500 - CELL_POPUP_PADDING - 304 });
    });

    it('shrinks to the room above the base when there is more room above', () => {
      const shortViewport = { width: 1000, height: 500 };

      expect(computeStackedCellPopupPosition({
        base: { left: 200, top: 350, right: 320, bottom: 400 },
        popup: { width: 240, height: 400 },
        viewport: shortViewport,
        gap,
        direction: 'ltr',
        minHeight: 40,
      })).toEqual({ left: 200, top: CELL_POPUP_PADDING, maxHeight: 350 - gap - CELL_POPUP_PADDING });
    });

    it('does not shrink without a minimum height, and does not cover the base while the viewport has room', () => {
      const result = computeStackedCellPopupPosition({
        base: { left: 200, top: 100, right: 320, bottom: 300 },
        popup: { width: 240, height: 200 },
        viewport,
        gap,
        direction: 'ltr',
      });

      expect(result).toEqual({ left: 200, top: 304 });
    });

    it('does not shrink under its minimum height, and stays under its base past the window edge when even that fits nowhere', () => {
      expect(computeStackedCellPopupPosition({
        base: { left: 110, top: 30, right: 190, bottom: 70 },
        popup: { width: 150, height: 60 },
        viewport: { width: 400, height: 100 },
        gap,
        direction: 'ltr',
        minHeight: 40,
      })).toEqual({ left: 110, top: 74, maxHeight: 40 });
    });

    it('moves a popup that leaves the inline end of the window back into it, and not one that leaves the grid box', () => {
      expect(computeStackedCellPopupPosition({
        base: { left: 650, top: 100, right: 690, bottom: 140 }, popup, viewport, gap, direction: 'ltr',
      })).toEqual({ left: 650, top: 144 });
      expect(computeStackedCellPopupPosition({
        base: { left: 950, top: 100, right: 990, bottom: 140 }, popup, viewport, gap, direction: 'ltr',
      })).toEqual({ left: 1000 - 120 - CELL_POPUP_PADDING, top: 144 });
    });

    it('ignores the grid box for a popup larger than it', () => {
      expect(computeStackedCellPopupPosition({
        base: { left: 110, top: 60, right: 300, bottom: 90 },
        popup: { width: 280, height: 200 },
        viewport,
        gap,
        direction: 'ltr',
      })).toEqual({ left: 110, top: 94 });
    });

    it('caps the width to the viewport and stays under its base when the viewport is too small too', () => {
      expect(computeStackedCellPopupPosition({
        base: { left: 110, top: 60, right: 190, bottom: 80 },
        popup: { width: 280, height: 200 },
        viewport: { width: 200, height: 100 },
        gap,
        direction: 'ltr',
      })).toEqual({ left: 12, top: 84, maxWidth: 176 });
    });
  });

  describe('computeCellPopupPosition with a minimum height', () => {
    it('caps the popup to the room, as without one, while the room holds the minimum', () => {
      expect(computeCellPopupPosition({
        cell: { left: 200, top: 20, width: 50, height: 23 },
        popup: { width: 120, height: 200 },
        viewport: { width: 1000, height: 100 },
        direction: 'ltr',
        minHeight: 60,
      })).toEqual({ left: 250, top: 20, maxHeight: 100 - (CELL_POPUP_PADDING * 2) });
    });

    it('does not cap a popup alone under its minimum: it runs past the window edge', () => {
      expect(computeCellPopupPosition({
        cell: { left: 200, top: 20, width: 50, height: 23 },
        popup: { width: 120, height: 200 },
        viewport: { width: 1000, height: 50 },
        direction: 'ltr',
        minHeight: 60,
      })).toEqual({ left: 250, top: CELL_POPUP_PADDING, maxHeight: 60 });
    });

    it('does not cap the popup under its minimum to keep the reserve', () => {
      expect(computeCellPopupPosition({
        cell: { left: 200, top: 20, width: 50, height: 23 },
        popup: { width: 120, height: 400 },
        viewport: { width: 1000, height: 300 },
        direction: 'ltr',
        reserve: 60,
        minHeight: 250,
      })).toEqual({ left: 250, top: CELL_POPUP_PADDING, maxHeight: 250 });
    });

    it('leaves a popup shorter than its minimum as it is', () => {
      expect(computeCellPopupPosition({
        cell: { left: 200, top: 20, width: 50, height: 23 },
        popup: { width: 120, height: 40 },
        viewport: { width: 1000, height: 50 },
        direction: 'ltr',
        minHeight: 60,
      })).toEqual({ left: 250, top: CELL_POPUP_PADDING });
    });
  });

  describe('the split of a short window between an error popup and a comment', () => {
    const gap = 4;
    const cell = { left: 200, top: 20, width: 50, height: 23 };
    const error = { width: 120, height: 150, minHeight: 70 };
    const comment = { width: 120, height: 200, minHeight: 40 };

    /**
     * Places the error popup with the comment's minimum kept free under it, then the comment under the error popup,
     * as the two owners do.
     *
     * @param {number} height The window's height.
     * @returns {{ error: { top: number, bottom: number }, comment: { top: number, bottom: number } }}
     */
    function placeStack(height: number) {
      const viewportOfHeight = { width: 1000, height };
      const base = computeCellPopupPosition({
        cell,
        popup: { width: error.width, height: error.height },
        viewport: viewportOfHeight,
        direction: 'ltr',
        reserve: comment.minHeight + gap,
        minHeight: error.minHeight,
      });
      const baseBottom = base.top + (base.maxHeight ?? error.height);
      const stacked = computeStackedCellPopupPosition({
        base: { left: base.left, top: base.top, right: base.left + error.width, bottom: baseBottom },
        popup: { width: comment.width, height: comment.height },
        viewport: viewportOfHeight,
        gap,
        direction: 'ltr',
        minHeight: comment.minHeight,
      });

      return {
        error: { top: base.top, bottom: baseBottom },
        comment: { top: stacked.top, bottom: stacked.top + (stacked.maxHeight ?? comment.height) },
      };
    }

    it('shrinks neither while the window holds both', () => {
      expect(placeStack(600)).toEqual({ error: { top: 20, bottom: 170 }, comment: { top: 174, bottom: 374 } });
    });

    it('shrinks the comment first', () => {
      expect(placeStack(300)).toEqual({ error: { top: 20, bottom: 170 }, comment: { top: 174, bottom: 288 } });
    });

    it('shrinks the error popup once the comment is at its minimum', () => {
      expect(placeStack(180)).toEqual({ error: { top: 12, bottom: 124 }, comment: { top: 128, bottom: 168 } });
    });

    it('keeps both at their minimums, one under the other, when the window holds only that', () => {
      expect(placeStack(130)).toEqual({ error: { top: 12, bottom: 82 }, comment: { top: 86, bottom: 126 } });
    });

    it('keeps both at their minimums with no overlap, past the window edge, in a window below their sum', () => {
      expect(placeStack(100)).toEqual({ error: { top: 12, bottom: 82 }, comment: { top: 86, bottom: 126 } });
    });
  });
});
