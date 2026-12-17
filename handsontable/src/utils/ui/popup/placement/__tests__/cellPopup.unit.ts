import {
  computeCellPopupPosition,
  CELL_POPUP_PADDING,
  resolveCellPopupLimit,
} from '../cellPopup';

const viewport = { width: 1000, height: 800 };
const bounds = { left: 100, top: 50, right: 700, bottom: 500 };
const popup = { width: 120, height: 30 };

describe('cellPopup placement', () => {
  describe('resolveCellPopupLimit', () => {
    it('cuts the grid box to the viewport', () => {
      expect(resolveCellPopupLimit(viewport, { left: -20, top: -5, right: 1200, bottom: 900 }))
        .toEqual({ left: 0, top: 0, right: 1000, bottom: 800 });
    });

    it('takes the viewport when the grid has no box', () => {
      expect(resolveCellPopupLimit(viewport)).toEqual({ left: 0, top: 0, right: 1000, bottom: 800 });
      expect(resolveCellPopupLimit(viewport, { left: 10, top: 10, right: 10, bottom: 200 }))
        .toEqual({ left: 0, top: 0, right: 1000, bottom: 800 });
    });
  });

  describe('computeCellPopupPosition', () => {
    it('opens at the inline end of the cell, top-aligned, in LTR', () => {
      expect(computeCellPopupPosition({
        cell: { left: 200, top: 100, width: 50, height: 23 }, popup, viewport, bounds, direction: 'ltr',
      })).toEqual({ left: 250, top: 100 });
    });

    it('flips to the inline start in LTR when the inline end leaves the grid box', () => {
      expect(computeCellPopupPosition({
        cell: { left: 600, top: 100, width: 50, height: 23 }, popup, viewport, bounds, direction: 'ltr',
      })).toEqual({ left: 480, top: 100 });
    });

    it('opens on the left of the cell in RTL, and flips to the right at the grid edge', () => {
      expect(computeCellPopupPosition({
        cell: { left: 400, top: 100, width: 50, height: 23 }, popup, viewport, bounds, direction: 'rtl',
      })).toEqual({ left: 280, top: 100 });
      expect(computeCellPopupPosition({
        cell: { left: 150, top: 100, width: 50, height: 23 }, popup, viewport, bounds, direction: 'rtl',
      })).toEqual({ left: 200, top: 100 });
    });

    it('stays at its cell, with no block-axis clamp, when the cell is above the window', () => {
      expect(computeCellPopupPosition({
        cell: { left: 200, top: -40, width: 50, height: 23 },
        popup,
        viewport,
        bounds: { left: 100, top: -100, right: 700, bottom: 350 },
        direction: 'ltr',
      })).toEqual({ left: 250, top: -40 });
    });

    it('stays at its cell, with no block-axis clamp, when the cell is below the window', () => {
      expect(computeCellPopupPosition({
        cell: { left: 200, top: 820, width: 50, height: 23 },
        popup,
        viewport,
        bounds: { left: 100, top: 500, right: 700, bottom: 950 },
        direction: 'ltr',
      })).toEqual({ left: 250, top: 820 });
    });

    it('keeps the padding from the bottom and the top of the limit', () => {
      expect(computeCellPopupPosition({
        cell: { left: 200, top: 490, width: 50, height: 23 }, popup, viewport, bounds, direction: 'ltr',
      })).toEqual({ left: 250, top: 500 - 30 - CELL_POPUP_PADDING });
      expect(computeCellPopupPosition({
        cell: { left: 200, top: 40, width: 50, height: 23 }, popup, viewport, bounds, direction: 'ltr',
      })).toEqual({ left: 250, top: 50 + CELL_POPUP_PADDING });
    });

    it('stays at its cell when the cell starts 1 to 11 px below the top of the limit', () => {
      [51, 55, 61].forEach((top) => {
        expect(computeCellPopupPosition({
          cell: { left: 200, top, width: 50, height: 23 }, popup, viewport, bounds, direction: 'ltr',
        })).toEqual({ left: 250, top });
      });
    });

    it('takes the viewport as the limit for a popup larger than the grid box', () => {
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
});
