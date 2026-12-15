import { RowScrollScale } from '../../../src/overlay/scroll/rowScrollScale';

const VIEWPORT = 400;

/**
 * A scale over `contentHeight` pixels of rows, held in an element that can take `maxHeight` of them.
 *
 * @param {number} contentHeight The height of all the rows.
 * @param {number} maxHeight The tallest the element can be.
 * @returns {RowScrollScale}
 */
function createScale(contentHeight: number, maxHeight: number): RowScrollScale {
  const scale = new RowScrollScale();

  scale.setRange(contentHeight, maxHeight, VIEWPORT);

  return scale;
}

describe('RowScrollScale', () => {
  describe('while the rows fit in the element', () => {
    it('should keep the element as tall as the rows, and every offset as it is', () => {
      const scale = createScale(5000, 10000);

      expect(scale.isScaled()).toBe(false);
      expect(scale.getElementHeight()).toBe(5000);

      [-20, 0, 0.5, 1234.5, 4600, 9999].forEach((offset) => {
        expect(scale.toRowOffset(offset)).toBe(offset);
        expect(scale.toScrollOffset(offset)).toBe(offset);
      });
    });

    it('should not scale when the rows are exactly as tall as the element can be', () => {
      expect(createScale(10000, 10000).isScaled()).toBe(false);
    });

    it('should ignore a pinned pair', () => {
      const scale = createScale(5000, 10000);

      scale.pin(100, 900);

      expect(scale.toRowOffset(100)).toBe(100);
    });

    it('should report no element height before the first range is set', () => {
      expect(new RowScrollScale().getElementHeight()).toBeNull();
    });
  });

  describe('past the height of the element', () => {
    it('should cap the element and map both ends onto both ends', () => {
      const scale = createScale(30000, 10000);

      expect(scale.isScaled()).toBe(true);
      expect(scale.getElementHeight()).toBe(10000);
      expect(scale.toRowOffset(0)).toBe(0);
      expect(scale.toRowOffset(10000 - VIEWPORT)).toBe(30000 - VIEWPORT);
      expect(scale.toScrollOffset(0)).toBe(0);
      expect(scale.toScrollOffset(30000 - VIEWPORT)).toBe(10000 - VIEWPORT);
    });

    it('should shift offsets beyond the ends one to one', () => {
      // A page scrolled above or below the grid, or a scroll range a few pixels longer than the estimate.
      const scale = createScale(30000, 10000);

      expect(scale.toRowOffset(-50)).toBe(-50);
      expect(scale.toScrollOffset(-50)).toBe(-50);
      expect(scale.toRowOffset(10000 - VIEWPORT + 17)).toBe(30000 - VIEWPORT + 17);
      expect(scale.toScrollOffset(30000 - VIEWPORT + 17)).toBe(10000 - VIEWPORT + 17);
    });

    it('should move forward with every step of the scroll', () => {
      const scale = createScale(30000, 10000);

      scale.pin(2000, 9000);

      let previous = scale.toRowOffset(0);

      for (let offset = 1; offset <= 10000 - VIEWPORT; offset++) {
        const current = scale.toRowOffset(offset);

        expect(current).toBeGreaterThan(previous);
        previous = current;
      }
    });

    it('should give whole row offsets between the ends, so rows are never drawn on half pixels', () => {
      const scale = createScale(30001, 10000);

      [1, 333, 4567, 9000].forEach((offset) => {
        expect(Number.isInteger(scale.toRowOffset(offset))).toBe(true);
      });
    });

    it('should never give an end for an offset that is not the end', () => {
      // Scrolled to the end, the rows past the last one drawn are unreachable by a further scroll.
      const scale = createScale(3000000, 10000);

      expect(scale.toScrollOffset(1)).toBe(1);
      expect(scale.toScrollOffset(3000000 - VIEWPORT - 1)).toBe(10000 - VIEWPORT - 1);
    });

    it('should return the exact row offset of a pinned scroll offset, and keep both ends', () => {
      const scale = createScale(30000, 10000);

      scale.pin(5000, 15123);

      expect(scale.toRowOffset(5000)).toBe(15123);
      expect(scale.toRowOffset(0)).toBe(0);
      expect(scale.toRowOffset(10000 - VIEWPORT)).toBe(30000 - VIEWPORT);
    });

    it('should drop the pin on an end, where the mapping is exact without it', () => {
      const scale = createScale(30000, 10000);

      scale.pin(0, 40);
      expect(scale.toRowOffset(0)).toBe(0);

      scale.pin(10000 - VIEWPORT, 20000);
      expect(scale.toRowOffset(10000 - VIEWPORT)).toBe(30000 - VIEWPORT);
    });

    it('should drop the pin on request', () => {
      const scale = createScale(30000, 10000);
      const unpinned = scale.toRowOffset(5000);

      scale.pin(5000, 15123);
      scale.unpin();

      expect(scale.toRowOffset(5000)).toBe(unpinned);
    });
  });

  describe('canHold()', () => {
    it('should hold a pair near the even mapping', () => {
      const scale = createScale(30000, 10000);
      const even = scale.toRowOffset(5000);

      expect(scale.canHold(5000, even)).toBe(true);
      expect(scale.canHold(5000, even + 500)).toBe(true);
    });

    it('should refuse a pair that leaves one side much steeper than the other', () => {
      const scale = createScale(30000, 10000);

      expect(scale.canHold(9000, 5000)).toBe(false);
      expect(scale.canHold(1000, 25000)).toBe(false);
    });

    it('should refuse a pair that puts rows out of reach', () => {
      const scale = createScale(30000, 10000);

      expect(scale.canHold(0, 500)).toBe(false);
      expect(scale.canHold(10000 - VIEWPORT, 20000)).toBe(false);
      expect(scale.canHold(5000, 30000)).toBe(false);
    });

    it('should hold only equal offsets when nothing is scaled', () => {
      const scale = createScale(5000, 10000);

      expect(scale.canHold(1000, 1000)).toBe(true);
      expect(scale.canHold(1000, 1200)).toBe(false);
    });
  });

  it('should go back to plain offsets when the rows fit again', () => {
    const scale = createScale(30000, 10000);

    scale.pin(5000, 15123);
    scale.setRange(8000, 10000, VIEWPORT);

    expect(scale.isScaled()).toBe(false);
    expect(scale.toRowOffset(5000)).toBe(5000);
    expect(scale.getElementHeight()).toBe(8000);
  });

  it('should stay usable when the viewport is taller than the element can be', () => {
    const scale = new RowScrollScale();

    scale.setRange(30000, 10000, 12000);

    expect(Number.isFinite(scale.toRowOffset(10))).toBe(true);
    expect(Number.isFinite(scale.toScrollOffset(10))).toBe(true);
  });
});
