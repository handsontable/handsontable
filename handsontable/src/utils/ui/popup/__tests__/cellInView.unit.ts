import {
  getRenderedPopupCell,
  isIndexInView,
  isIndexWhollyInView,
  isPopupCellInGridView,
  isPopupCellInView,
  isPopupCellPartlyInGridView,
} from '../cellInView';

/**
 * A box in the viewport.
 */
interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * One axis of the view state: the partially and the fully visible bounds of the scrolled part, and the frozen
 * bands.
 */
interface AxisState {
  first: number | null;
  last: number | null;
  fullyFirst: number | null;
  fullyLast: number | null;
  fixedStart: number;
  fixedEnd: number;
  count: number;
}

/**
 * The view state a test sets on the stub grid.
 */
interface ViewState {
  rows: AxisState;
  cols: AxisState;
  viewport: { width: number, height: number };
  hiddenRows: number[];
  hiddenCols: number[];
  unrendered: string[];
  cellRect: Rect;
  rects: Record<string, Rect>;
}

/**
 * Builds a stand-in for the grid the check reads: the view's bands, the index mappers, `getCell()`, and the
 * client size of the document element (1000 by 800).
 *
 * @param {ViewState} state The view state, read on every call.
 * @returns {object}
 */
function createHost(state: ViewState) {
  const createCell = (key: string) => {
    const td = document.createElement('td');

    td.getBoundingClientRect = () => {
      const rect = state.rects[key] ?? state.cellRect;

      return {
        ...rect,
        width: rect.right - rect.left,
        height: rect.bottom - rect.top,
        x: rect.left,
        y: rect.top,
        toJSON: () => ({}),
      };
    };

    return td;
  };

  return {
    rootDocument: { documentElement: { clientWidth: 1000, clientHeight: 800 } } as unknown as Document,
    rowIndexMapper: {
      getRenderableFromVisualIndex: (index: number) => (state.hiddenRows.includes(index) ? null : index),
    },
    columnIndexMapper: {
      getRenderableFromVisualIndex: (index: number) => (state.hiddenCols.includes(index) ? null : index),
    },
    countRows: () => state.rows.count,
    countCols: () => state.cols.count,
    getCell: jest.fn((row: number, col: number) => (
      state.unrendered.includes(`${row},${col}`) ? null : createCell(`${row},${col}`)
    )),
    view: {
      getFirstPartiallyVisibleRow: () => state.rows.first,
      getLastPartiallyVisibleRow: () => state.rows.last,
      getFirstPartiallyVisibleColumn: () => state.cols.first,
      getLastPartiallyVisibleColumn: () => state.cols.last,
      getFirstFullyVisibleRow: () => state.rows.fullyFirst,
      getLastFullyVisibleRow: () => state.rows.fullyLast,
      getFirstFullyVisibleColumn: () => state.cols.fullyFirst,
      getLastFullyVisibleColumn: () => state.cols.fullyLast,
      getViewportHeight: () => state.viewport.height,
      getViewportWidth: () => state.viewport.width,
      hasHorizontalScroll: () => false,
      hasVerticalScroll: () => false,
      countFixedRowsTop: () => state.rows.fixedStart,
      countFixedRowsBottom: () => state.rows.fixedEnd,
      countFixedColumnsStart: () => state.cols.fixedStart,
      countFixedColumnsEnd: () => state.cols.fixedEnd,
    },
  };
}

/**
 * A view of 100 rows and 20 columns scrolled to rows 10 to 20 and columns 3 to 8 (rows 11 to 19 and columns 4 to
 * 7 fully visible), 600 by 300 pixels, with no frozen band, and a cell box of 50 by 23 inside the window.
 *
 * @returns {ViewState}
 */
function createState(): ViewState {
  return {
    rows: { first: 10, last: 20, fullyFirst: 11, fullyLast: 19, fixedStart: 0, fixedEnd: 0, count: 100 },
    cols: { first: 3, last: 8, fullyFirst: 4, fullyLast: 7, fixedStart: 0, fixedEnd: 0, count: 20 },
    viewport: { width: 600, height: 300 },
    hiddenRows: [],
    hiddenCols: [],
    unrendered: [],
    cellRect: { left: 100, top: 100, right: 150, bottom: 123 },
    rects: {},
  };
}

describe('cellInView', () => {
  describe('isIndexInView', () => {
    const band = { first: 5, last: 10, fixedStart: 2, fixedEnd: 1, count: 20 };

    it('counts the frozen start band and the frozen end band as in view', () => {
      expect(isIndexInView(0, band)).toBe(true);
      expect(isIndexInView(1, band)).toBe(true);
      expect(isIndexInView(19, band)).toBe(true);
    });

    it('counts the scrolled band from the first to the last partially visible index, both included', () => {
      expect(isIndexInView(4, band)).toBe(false);
      expect(isIndexInView(5, band)).toBe(true);
      expect(isIndexInView(10, band)).toBe(true);
      expect(isIndexInView(11, band)).toBe(false);
      expect(isIndexInView(18, band)).toBe(false);
    });

    it('counts only the frozen bands when the scrolled band shows nothing', () => {
      expect(isIndexInView(5, { ...band, first: null })).toBe(false);
      expect(isIndexInView(5, { ...band, last: null })).toBe(false);
      expect(isIndexInView(0, { ...band, first: null, last: null })).toBe(true);
    });
  });

  describe('isIndexWhollyInView', () => {
    const band = {
      first: 5, last: 10, fullyFirst: 6, fullyLast: 9, fixedStart: 2, fixedEnd: 1, count: 20, oversized: false,
    };

    it('counts the frozen start band and the frozen end band as in view', () => {
      expect(isIndexWhollyInView(0, band)).toBe(true);
      expect(isIndexWhollyInView(1, band)).toBe(true);
      expect(isIndexWhollyInView(19, band)).toBe(true);
    });

    it('counts the scrolled band from the first to the last fully visible index, both included', () => {
      expect(isIndexWhollyInView(5, band)).toBe(false);
      expect(isIndexWhollyInView(6, band)).toBe(true);
      expect(isIndexWhollyInView(9, band)).toBe(true);
      expect(isIndexWhollyInView(10, band)).toBe(false);
    });

    it('counts the partially visible band for an index larger than the room of the axis', () => {
      const oversized = { ...band, oversized: true };

      expect(isIndexWhollyInView(4, oversized)).toBe(false);
      expect(isIndexWhollyInView(5, oversized)).toBe(true);
      expect(isIndexWhollyInView(10, oversized)).toBe(true);
      expect(isIndexWhollyInView(11, oversized)).toBe(false);
    });

    it('counts no scrolled index when nothing is fully visible and the index fits the room', () => {
      expect(isIndexWhollyInView(7, { ...band, fullyFirst: null, fullyLast: null })).toBe(false);
      expect(isIndexWhollyInView(0, { ...band, fullyFirst: null, fullyLast: null })).toBe(true);
    });
  });

  describe('getRenderedPopupCell', () => {
    it('does not look a cell up when its row or its column is hidden', () => {
      const state = createState();
      const host = createHost(state);

      state.hiddenRows = [12];

      expect(getRenderedPopupCell(host, { row: 12, col: 4 })).toBeNull();

      state.hiddenRows = [];
      state.hiddenCols = [4];

      expect(getRenderedPopupCell(host, { row: 12, col: 4 })).toBeNull();
      expect(host.getCell).not.toHaveBeenCalled();
    });

    it('asks for the topmost cell element', () => {
      const host = createHost(createState());

      expect(getRenderedPopupCell(host, { row: 12, col: 4 })).not.toBeNull();
      expect(host.getCell).toHaveBeenCalledWith(12, 4, true);
    });
  });

  describe('isPopupCellInGridView', () => {
    it('answers true for a rendered cell fully visible on both axes', () => {
      expect(isPopupCellInGridView(createHost(createState()), { row: 12, col: 4 })).toBe(true);
      expect(isPopupCellInGridView(createHost(createState()), { row: 19, col: 7 })).toBe(true);
    });

    it('answers false for a cell a header or a frozen band partly covers', () => {
      const host = createHost(createState());

      expect(isPopupCellInGridView(host, { row: 10, col: 4 })).toBe(false);
      expect(isPopupCellInGridView(host, { row: 20, col: 4 })).toBe(false);
      expect(isPopupCellInGridView(host, { row: 12, col: 3 })).toBe(false);
      expect(isPopupCellInGridView(host, { row: 12, col: 8 })).toBe(false);
    });

    it('keeps the partial rule on an axis where the cell is larger than the viewport', () => {
      const state = createState();
      const host = createHost(state);

      state.cellRect = { left: 100, top: 100, right: 150, bottom: 401 };

      expect(isPopupCellInGridView(host, { row: 10, col: 4 })).toBe(true);
      expect(isPopupCellInGridView(host, { row: 12, col: 3 })).toBe(false);

      state.cellRect = { left: 100, top: 100, right: 701, bottom: 123 };

      expect(isPopupCellInGridView(host, { row: 12, col: 3 })).toBe(true);
      expect(isPopupCellInGridView(host, { row: 10, col: 4 })).toBe(false);
    });

    it('takes the frozen bands out of the room a cell has to fit in', () => {
      const state = createState();
      const host = createHost(state);

      state.rows.fixedStart = 2;
      state.rects = {
        '0,4': { left: 100, top: 0, right: 150, bottom: 23 },
        '1,4': { left: 100, top: 23, right: 150, bottom: 46 },
      };
      state.cellRect = { left: 100, top: 100, right: 150, bottom: 354 };

      expect(isPopupCellInGridView(host, { row: 10, col: 4 })).toBe(false);

      state.cellRect = { left: 100, top: 100, right: 150, bottom: 355 };

      expect(isPopupCellInGridView(host, { row: 10, col: 4 })).toBe(true);
    });

    it('answers false for a cell outside the scrolled band of either axis', () => {
      const host = createHost(createState());

      expect(isPopupCellInGridView(host, { row: 21, col: 4 })).toBe(false);
      expect(isPopupCellInGridView(host, { row: 12, col: 9 })).toBe(false);
    });

    it('answers true for a cell in a frozen band, whatever the scrolled band shows', () => {
      const state = createState();

      state.rows.fixedStart = 2;
      state.cols.fixedEnd = 1;

      expect(isPopupCellInGridView(createHost(state), { row: 1, col: 19 })).toBe(true);
    });

    it('answers false for a hidden or unrendered cell', () => {
      const state = createState();
      const host = createHost(state);

      state.unrendered = ['12,4'];

      expect(isPopupCellInGridView(host, { row: 12, col: 4 })).toBe(false);

      state.unrendered = [];
      state.hiddenCols = [4];

      expect(isPopupCellInGridView(host, { row: 12, col: 4 })).toBe(false);
    });
  });

  describe('isPopupCellPartlyInGridView', () => {
    it('answers true for a cell a header or a frozen band partly covers', () => {
      const host = createHost(createState());

      expect(isPopupCellPartlyInGridView(host, { row: 10, col: 3 })).toBe(true);
      expect(isPopupCellPartlyInGridView(host, { row: 20, col: 8 })).toBe(true);
    });

    it('answers false for a cell outside the scrolled band, and true in a frozen band', () => {
      const state = createState();
      const host = createHost(state);

      expect(isPopupCellPartlyInGridView(host, { row: 21, col: 4 })).toBe(false);

      state.rows.fixedStart = 2;

      expect(isPopupCellPartlyInGridView(host, { row: 1, col: 4 })).toBe(true);
    });
  });

  describe('isPopupCellInView', () => {
    it('answers true for a cell in the grid view whose box is inside the window', () => {
      expect(isPopupCellInView(createHost(createState()), { row: 12, col: 4 })).toBe(true);
    });

    it('answers false for a cell in the grid view whose box is wholly outside the window', () => {
      const state = createState();
      const host = createHost(state);
      const outside = [
        { left: 100, top: -23, right: 150, bottom: 0 },
        { left: -50, top: 100, right: 0, bottom: 123 },
        { left: 100, top: 800, right: 150, bottom: 823 },
        { left: 1000, top: 100, right: 1050, bottom: 123 },
      ];

      outside.forEach((rect) => {
        state.cellRect = rect;

        expect(isPopupCellInView(host, { row: 12, col: 4 })).toBe(false);
      });
    });

    it('answers true for a cell box that is only partly inside the window', () => {
      const state = createState();

      state.cellRect = { left: 980, top: 790, right: 1030, bottom: 813 };

      expect(isPopupCellInView(createHost(state), { row: 12, col: 4 })).toBe(true);
    });

    it('answers false for a cell outside the grid view whatever its box', () => {
      expect(isPopupCellInView(createHost(createState()), { row: 50, col: 4 })).toBe(false);
    });
  });
});
