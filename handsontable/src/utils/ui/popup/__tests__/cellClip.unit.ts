import {
  clipCellPopup,
  computeCellPopupClip,
  crossesCellPopupBlockBand,
  formatCellPopupClip,
  measureCellPopupBandEdges,
} from '../cellClip';

const NO_BANDS = { top: null, bottom: null, left: null, right: null };
const BANDS = { top: 46, bottom: 400, left: 66, right: 600 };

describe('computeCellPopupClip', () => {
  it('cuts nothing for a cell whole in the scrolled part', () => {
    const cell = { left: 100, top: 100, right: 190, bottom: 130 };
    const popup = { left: 100, top: 30, right: 300, bottom: 90 };

    expect(computeCellPopupClip(cell, popup, BANDS)).toBeNull();
  });

  it('cuts nothing when the grid has no bands', () => {
    const cell = { left: 0, top: 0, right: 90, bottom: 30 };
    const popup = { left: 0, top: 30, right: 200, bottom: 90 };

    expect(computeCellPopupClip(cell, popup, NO_BANDS)).toBeNull();
  });

  it('cuts the top of a popup whose cell crosses the column header edge', () => {
    const cell = { left: 100, top: 30, right: 190, bottom: 60 };
    const popup = { left: 100, top: 40, right: 300, bottom: 100 };

    expect(computeCellPopupClip(cell, popup, BANDS)).toEqual({ top: 6, right: null, bottom: null, left: null });
  });

  it('gives a negative inset for a popup that starts below the edge', () => {
    const cell = { left: 100, top: 30, right: 190, bottom: 60 };
    const popup = { left: 100, top: 60, right: 300, bottom: 100 };

    expect(computeCellPopupClip(cell, popup, BANDS)).toEqual({ top: -14, right: null, bottom: null, left: null });
  });

  it('cuts the inline start of a popup whose cell crosses the row header edge', () => {
    const cell = { left: 40, top: 100, right: 130, bottom: 130 };
    const popup = { left: 20, top: 130, right: 220, bottom: 200 };

    expect(computeCellPopupClip(cell, popup, BANDS)).toEqual({ top: null, right: null, bottom: null, left: 46 });
  });

  it('cuts the bottom and the right at a bottom band and an end band', () => {
    const cell = { left: 580, top: 390, right: 640, bottom: 420 };
    const popup = { left: 500, top: 300, right: 700, bottom: 450 };

    expect(computeCellPopupClip(cell, popup, BANDS)).toEqual({ top: null, right: 100, bottom: 50, left: null });
  });

  it('cuts nothing for a cell that ends exactly at an edge', () => {
    const cell = { left: 100, top: 16, right: 190, bottom: 46 };
    const popup = { left: 100, top: 20, right: 300, bottom: 100 };

    expect(computeCellPopupClip(cell, popup, BANDS)).toBeNull();
  });
});

describe('crossesCellPopupBlockBand', () => {
  it('answers for a cell across the top or the bottom band edge only', () => {
    expect(crossesCellPopupBlockBand({ left: 100, top: 30, right: 190, bottom: 60 }, BANDS))
      .toEqual({ top: true, bottom: false });
    expect(crossesCellPopupBlockBand({ left: 100, top: 390, right: 190, bottom: 420 }, BANDS))
      .toEqual({ top: false, bottom: true });
    expect(crossesCellPopupBlockBand({ left: 40, top: 100, right: 130, bottom: 130 }, BANDS))
      .toEqual({ top: false, bottom: false });
    expect(crossesCellPopupBlockBand({ left: 100, top: 46, right: 190, bottom: 76 }, BANDS))
      .toEqual({ top: false, bottom: false });
  });
});

describe('formatCellPopupClip', () => {
  it('writes an empty string for no cut', () => {
    expect(formatCellPopupClip(null)).toBe('');
  });

  it('leaves a free side far out', () => {
    expect(formatCellPopupClip({ top: 6, right: null, bottom: null, left: -3 }))
      .toBe('inset(6px -100vmax -100vmax -3px)');
  });
});

/**
 * Builds a grid root with the clones the measure reads.
 *
 * @param {Record<string, { left: number, top: number, right: number, bottom: number }>} boxes The box of each
 * clone, by class name.
 * @param {boolean} rtl Whether the grid is right to left.
 * @returns {{ rootElement: HTMLElement, isRtl(): boolean }}
 */
function createGrid(boxes: Record<string, { left: number, top: number, right: number, bottom: number }>, rtl = false) {
  const rootElement = document.createElement('div');

  Object.entries(boxes).forEach(([className, box]) => {
    const clone = document.createElement('div');

    clone.className = className;
    clone.getBoundingClientRect = () => ({
      ...box, x: box.left, y: box.top, width: box.right - box.left, height: box.bottom - box.top, toJSON: () => ({}),
    });
    rootElement.appendChild(clone);
  });

  return { rootElement, isRtl: () => rtl };
}

describe('measureCellPopupBandEdges', () => {
  it('reads the inner edge of each clone with a size', () => {
    const grid = createGrid({
      ht_clone_top: { left: 16, top: 16, right: 552, bottom: 46 },
      ht_clone_bottom: { left: 16, top: 16, right: 16, bottom: 16 },
      ht_clone_inline_start: { left: 16, top: 16, right: 66, bottom: 252 },
    });

    expect(measureCellPopupBandEdges(grid)).toEqual({ top: 46, bottom: null, left: 66, right: null });
  });

  it('puts the inline start band on the right in RTL', () => {
    const grid = createGrid({
      ht_clone_inline_start: { left: 500, top: 16, right: 552, bottom: 252 },
      ht_clone_inline_end: { left: 16, top: 16, right: 100, bottom: 252 },
    }, true);

    expect(measureCellPopupBandEdges(grid)).toEqual({ top: null, bottom: null, left: 100, right: 500 });
  });

  it('ignores a clone that is not a child of the root', () => {
    const grid = createGrid({});
    const wrapper = document.createElement('div');
    const nested = document.createElement('div');

    nested.className = 'ht_clone_top';
    nested.getBoundingClientRect = () => ({
      left: 0, top: 0, right: 100, bottom: 50, x: 0, y: 0, width: 100, height: 50, toJSON: () => ({}),
    });
    wrapper.appendChild(nested);
    grid.rootElement.appendChild(wrapper);

    expect(measureCellPopupBandEdges(grid).top).toBeNull();
  });
});

describe('clipCellPopup', () => {
  it('writes the cut on the popup and clears it once the cell crosses no edge', () => {
    const grid = createGrid({ ht_clone_top: { left: 16, top: 16, right: 552, bottom: 46 } });
    const popup = document.createElement('div');

    popup.getBoundingClientRect = () => ({
      left: 100, top: 40, right: 300, bottom: 100, x: 100, y: 40, width: 200, height: 60, toJSON: () => ({}),
    });

    const edges = measureCellPopupBandEdges(grid);

    clipCellPopup(popup, { left: 100, top: 30, right: 190, bottom: 60 }, edges);

    expect(popup.style.clipPath).toBe('inset(6px -100vmax -100vmax -100vmax)');

    clipCellPopup(popup, { left: 100, top: 60, right: 190, bottom: 90 }, edges);

    expect(popup.style.clipPath).toBe('');
  });
});
