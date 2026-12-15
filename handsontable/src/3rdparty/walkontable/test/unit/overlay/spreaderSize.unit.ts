import { RowScrollScale } from '../../../src/overlay/scroll/rowScrollScale';
import { SpreaderSize } from '../../../src/overlay/spreaderSize';
import type { SpreaderSizeDeps } from '../../../src/overlay/spreaderSize';

const VIEWPORT = 400;

/**
 * Builds a SpreaderSize over one column of rows, with the parts of the engine it talks to played by stubs.
 *
 * @param {number} limit The tallest the browser lets an element be.
 * @returns {object}
 */
function createSpreaderSize(limit: number) {
  const hider = document.createElement('div');
  const rowScrollScale = new RowScrollScale();
  const getMaxElementHeight = jest.fn(() => limit);
  const changeRowRange = jest.fn((contentSize: number, maxHeight: number, resizeHider: () => void) => {
    resizeHider();
    rowScrollScale.setRange(contentSize, maxHeight, VIEWPORT);
  });
  let contentHeight = 0;
  const overlay = { adjustElementsSize: () => {}, sumCellSizes: () => 100 };
  const deps = {
    wtSettings: {
      getSetting: () => 1,
      getSettingPure: () => undefined,
    },
    geometryReader: { getMaxElementHeight },
    rowScrollScale,
    wtTable: { hider, holder: document.createElement('div') },
    getWtViewport: () => ({
      getRowHeaderWidth: () => 0,
      getColumnHeaderHeight: () => 0,
      getColumnHeaderHeightFraction: () => 0,
    }),
    getTopOverlay: () => ({
      ...overlay,
      sumCellSizes: () => contentHeight,
      changeRowRange,
    }),
    getInlineStartOverlay: () => overlay,
    getInlineEndOverlay: () => overlay,
    getBottomOverlay: () => overlay,
  } as unknown as SpreaderSizeDeps;
  const spreaderSize = new SpreaderSize(deps);

  return {
    hider,
    rowScrollScale,
    getMaxElementHeight,
    changeRowRange,
    resize(height: number) {
      contentHeight = height;
      spreaderSize.adjustElementsSize();
    },
  };
}

describe('SpreaderSize', () => {
  it('should not ask for the limit, nor touch the scroll range, for a grid no browser limits', () => {
    const engine = createSpreaderSize(33554428);

    engine.resize(900000);

    expect(parseFloat(engine.hider.style.height)).toBeCloseTo(900000, 0);
    expect(engine.getMaxElementHeight).not.toHaveBeenCalled();
    expect(engine.changeRowRange).not.toHaveBeenCalled();
  });

  it('should keep the height of the rows while they fit under the limit', () => {
    const engine = createSpreaderSize(33554428);

    engine.resize(20000000);

    expect(parseFloat(engine.hider.style.height)).toBeCloseTo(20000000, 0);
    expect(engine.hider.style.overflowY).toBe('');
    expect(engine.rowScrollScale.isScaled()).toBe(false);
    expect(engine.changeRowRange).not.toHaveBeenCalled();
  });

  it('should cap the height below the limit, and clip the rows there', () => {
    const engine = createSpreaderSize(33554428);

    engine.resize(40000000);

    const height = parseFloat(engine.hider.style.height);

    expect(height).toBeLessThan(33554428);
    expect(height).toBeGreaterThan(33554428 * 0.98);
    expect(height % 64).toBe(0);
    expect(engine.hider.style.overflowY).toBe('clip');
    expect(engine.rowScrollScale.isScaled()).toBe(true);
    expect(engine.changeRowRange).toHaveBeenCalledTimes(1);
  });

  it('should drop the cap when the rows fit again', () => {
    const engine = createSpreaderSize(33554428);

    engine.resize(40000000);
    engine.resize(20000000);

    expect(parseFloat(engine.hider.style.height)).toBeCloseTo(20000000, 0);
    expect(engine.hider.style.overflowY).toBe('');
    expect(engine.rowScrollScale.isScaled()).toBe(false);
    expect(engine.changeRowRange).toHaveBeenCalledTimes(2);
  });
});
