import {
  computeErrorPopupPosition,
  computeStackedErrorPopupPosition,
  ERROR_POPUP_PADDING,
  resolveErrorPopupLimit,
} from '../errorPopup';

const viewport = { width: 1000, height: 800 };
const bounds = { left: 100, top: 50, right: 700, bottom: 500 };
const popup = { width: 120, height: 30 };

describe('errorPopup placement', () => {
  describe('resolveErrorPopupLimit', () => {
    it('cuts the grid box to the viewport', () => {
      expect(resolveErrorPopupLimit(viewport, { left: -20, top: -5, right: 1200, bottom: 900 }))
        .toEqual({ left: 0, top: 0, right: 1000, bottom: 800 });
    });

    it('takes the viewport when the grid has no box', () => {
      expect(resolveErrorPopupLimit(viewport)).toEqual({ left: 0, top: 0, right: 1000, bottom: 800 });
      expect(resolveErrorPopupLimit(viewport, { left: 10, top: 10, right: 10, bottom: 200 }))
        .toEqual({ left: 0, top: 0, right: 1000, bottom: 800 });
    });
  });

  describe('computeErrorPopupPosition', () => {
    it('opens at the inline end of the cell, top-aligned, in LTR', () => {
      expect(computeErrorPopupPosition({
        cell: { left: 200, top: 100, width: 50, height: 23 }, popup, viewport, bounds, direction: 'ltr',
      })).toEqual({ left: 250, top: 100 });
    });

    it('flips to the inline start in LTR when the inline end leaves the grid box', () => {
      expect(computeErrorPopupPosition({
        cell: { left: 600, top: 100, width: 50, height: 23 }, popup, viewport, bounds, direction: 'ltr',
      })).toEqual({ left: 480, top: 100 });
    });

    it('opens on the left of the cell in RTL, and flips to the right at the grid edge', () => {
      expect(computeErrorPopupPosition({
        cell: { left: 400, top: 100, width: 50, height: 23 }, popup, viewport, bounds, direction: 'rtl',
      })).toEqual({ left: 280, top: 100 });
      expect(computeErrorPopupPosition({
        cell: { left: 150, top: 100, width: 50, height: 23 }, popup, viewport, bounds, direction: 'rtl',
      })).toEqual({ left: 200, top: 100 });
    });

    it('keeps the padding from the bottom and the top of the limit', () => {
      expect(computeErrorPopupPosition({
        cell: { left: 200, top: 490, width: 50, height: 23 }, popup, viewport, bounds, direction: 'ltr',
      })).toEqual({ left: 250, top: 500 - 30 - ERROR_POPUP_PADDING });
      expect(computeErrorPopupPosition({
        cell: { left: 200, top: 40, width: 50, height: 23 }, popup, viewport, bounds, direction: 'ltr',
      })).toEqual({ left: 250, top: 50 + ERROR_POPUP_PADDING });
    });

    it('takes the viewport as the limit for a popup larger than the grid box', () => {
      expect(computeErrorPopupPosition({
        cell: { left: 110, top: 60, width: 20, height: 23 },
        popup: { width: 280, height: 200 },
        viewport,
        bounds: { left: 100, top: 50, right: 300, bottom: 150 },
        direction: 'ltr',
      })).toEqual({ left: 130, top: 60 });
    });

    it('stays at the top of its cell, not over the column headers, when it is taller than a small grid', () => {
      expect(computeErrorPopupPosition({
        cell: { left: 199, top: 178, width: 83, height: 29 },
        popup: { width: 280, height: 220 },
        viewport: { width: 1200, height: 1129 },
        bounds: { left: 50, top: 119, right: 1150, bottom: 322 },
        direction: 'ltr',
      })).toEqual({ left: 282, top: 178 });
    });

    it('caps the size to the room inside the viewport when the viewport is too small too', () => {
      expect(computeErrorPopupPosition({
        cell: { left: 110, top: 60, width: 20, height: 23 },
        popup: { width: 280, height: 200 },
        viewport: { width: 200, height: 100 },
        bounds: { left: 100, top: 50, right: 300, bottom: 150 },
        direction: 'ltr',
      })).toEqual({ left: 12, top: 12, maxWidth: 176, maxHeight: 76 });
    });
  });

  describe('computeStackedErrorPopupPosition', () => {
    const base = { left: 250, top: 100, right: 450, bottom: 190 };

    it('goes flush under the base box on its inline-start edge', () => {
      expect(computeStackedErrorPopupPosition({ base, popup, gap: 0, viewport, bounds, direction: 'ltr' }))
        .toEqual({ left: 250, top: 190 });
      expect(computeStackedErrorPopupPosition({ base, popup, gap: 0, viewport, bounds, direction: 'rtl' }))
        .toEqual({ left: 330, top: 190 });
    });

    it('goes flush above the base box when there is no room below inside the limit', () => {
      const low = { left: 250, top: 400, right: 450, bottom: 480 };

      expect(computeStackedErrorPopupPosition({ base: low, popup, gap: 0, viewport, bounds, direction: 'ltr' }))
        .toEqual({ left: 250, top: 370 });
    });

    describe('a comment box on a small grid', () => {
      const comment = { left: 282, top: 178, right: 520, bottom: 269 };
      const message = { width: 280, height: 69 };
      const smallGrid = { left: 50, top: 119, right: 1150, bottom: 322 };

      it('goes under the comment box inside the viewport when the grid box has no room under or over it', () => {
        const position = computeStackedErrorPopupPosition({
          base: comment,
          popup: message,
          gap: 4,
          viewport: { width: 1200, height: 1129 },
          bounds: smallGrid,
          direction: 'ltr',
        });

        expect(position).toEqual({ left: 282, top: 273 });
        expect(position.top - comment.bottom).toBe(4);
      });

      it('goes over the comment box inside the viewport when the viewport has no room under it', () => {
        expect(computeStackedErrorPopupPosition({
          base: comment,
          popup: message,
          gap: 4,
          viewport: { width: 1200, height: 300 },
          bounds: smallGrid,
          direction: 'ltr',
        })).toEqual({ left: 282, top: 178 - 4 - 69 });
      });
    });

    describe('beside the comment box, when the viewport has no room under or over it', () => {
      const message = { width: 280, height: 69 };
      const bounds = { left: 0, top: 0, right: 1200, bottom: 322 };

      it('goes on its inline-end side, top-aligned with it', () => {
        expect(computeStackedErrorPopupPosition({
          base: { left: 282, top: 20, right: 520, bottom: 280 },
          popup: message,
          gap: 4,
          viewport: { width: 1200, height: 300 },
          bounds,
          direction: 'ltr',
        })).toEqual({ left: 524, top: 20 });
      });

      it('goes on its inline-start side when the inline end has no room', () => {
        expect(computeStackedErrorPopupPosition({
          base: { left: 400, top: 20, right: 638, bottom: 280 },
          popup: message,
          gap: 4,
          viewport: { width: 850, height: 300 },
          bounds,
          direction: 'ltr',
        })).toEqual({ left: 116, top: 20 });
      });

      it('takes the left side first in RTL', () => {
        expect(computeStackedErrorPopupPosition({
          base: { left: 400, top: 20, right: 638, bottom: 280 },
          popup: message,
          gap: 4,
          viewport: { width: 1200, height: 300 },
          bounds,
          direction: 'rtl',
        })).toEqual({ left: 116, top: 20 });
      });

      it('is clamped to the viewport on the inline-end side when no side has room', () => {
        expect(computeStackedErrorPopupPosition({
          base: { left: 282, top: 20, right: 520, bottom: 280 },
          popup: message,
          gap: 4,
          viewport: { width: 700, height: 300 },
          bounds,
          direction: 'ltr',
        })).toEqual({ left: 700 - 280 - 12, top: 20 });
      });
    });
  });
});
