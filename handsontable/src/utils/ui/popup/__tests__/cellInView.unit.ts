import {
  getRenderedPopupCell,
  isIndexInView,
  isPopupCellInGridView,
  isPopupCellInView,
} from '../cellInView';

/**
 * The view state a test sets on the stub grid.
 */
interface ViewState {
  rows: { first: number | null, last: number | null, fixedStart: number, fixedEnd: number, count: number };
  cols: { first: number | null, last: number | null, fixedStart: number, fixedEnd: number, count: number };
  hiddenRows: number[];
  hiddenCols: number[];
  unrendered: string[];
  cellRect: { left: number, top: number, right: number, bottom: number };
}

/**
 * Builds a stand-in for the grid the check reads: the view's bands, the index mappers, `getCell()`, and the
 * client size of the document element (1000 by 800).
 *
 * @param {ViewState} state The view state, read on every call.
 * @returns {object}
 */
function createHost(state: ViewState) {
  const td = document.createElement('td');

  td.getBoundingClientRect = () => ({
    ...state.cellRect,
    width: state.cellRect.right - state.cellRect.left,
    height: state.cellRect.bottom - state.cellRect.top,
    x: state.cellRect.left,
    y: state.cellRect.top,
    toJSON: () => ({}),
  });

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
    getCell: jest.fn((row: number, col: number) => (state.unrendered.includes(`${row},${col}`) ? null : td)),
    view: {
      getFirstPartiallyVisibleRow: () => state.rows.first,
      getLastPartiallyVisibleRow: () => state.rows.last,
      getFirstPartiallyVisibleColumn: () => state.cols.first,
      getLastPartiallyVisibleColumn: () => state.cols.last,
      countFixedRowsTop: () => state.rows.fixedStart,
      countFixedRowsBottom: () => state.rows.fixedEnd,
      countFixedColumnsStart: () => state.cols.fixedStart,
      countFixedColumnsEnd: () => state.cols.fixedEnd,
    },
  };
}

/**
 * A view of 100 rows and 20 columns scrolled to rows 10 to 20 and columns 3 to 8, with no frozen band, and a cell
 * box inside the window.
 *
 * @returns {ViewState}
 */
function createState(): ViewState {
  return {
    rows: { first: 10, last: 20, fixedStart: 0, fixedEnd: 0, count: 100 },
    cols: { first: 3, last: 8, fixedStart: 0, fixedEnd: 0, count: 20 },
    hiddenRows: [],
    hiddenCols: [],
    unrendered: [],
    cellRect: { left: 100, top: 100, right: 150, bottom: 123 },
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
    it('answers true for a rendered cell in the scrolled band of both axes', () => {
      expect(isPopupCellInGridView(createHost(createState()), { row: 12, col: 4 })).toBe(true);
    });

    it('answers false for a cell outside the scrolled band of either axis', () => {
      const host = createHost(createState());

      expect(isPopupCellInGridView(host, { row: 21, col: 4 })).toBe(false);
      expect(isPopupCellInGridView(host, { row: 12, col: 9 })).toBe(false);
    });

    it('answers true for a cell in a frozen band outside the scrolled band', () => {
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
