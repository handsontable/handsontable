import Border from 'walkontable/selection/border/border';
import Settings from 'walkontable/settings';

/**
 * The `fixedRowsBottom` freeze-line rules of `Border` for a row that scrolling lined up with the bottom rows,
 * run against a stub `this` backed by the REAL settings accessor: the methods only read `this.wot` and
 * `this.settings`, so no DOM and no overlay are built.
 */

type BorderStub = {
  wot: {
    getSetting: (key: string) => unknown,
    wtTable: { name: string },
    wtOverlays: { selectionVisibleRange: unknown, bottomCloneCoversLinedUpRow: () => boolean },
    wtSettings: Settings,
  },
  settings: { selectionType?: string },
};

/**
 * The master's visible-range snapshot with the given last fully and last partially visible rows.
 *
 * @param {number} lastFull The last fully visible row.
 * @param {number} lastPartial The last partially visible row.
 * @param {boolean} [bottomCloneCoversLinedUpRow=true] Whether the bottom clone is taller than the counted
 *   height of the frozen bottom rows, so it covers the bottom border of a row lined up with it.
 * @returns {object}
 */
function rowsSnapshot(lastFull: number, lastPartial: number, bottomCloneCoversLinedUpRow = true,
                      lastPartialRowVisibleHeight: number | null = null) {
  return {
    row: { full: [0, lastFull], partial: [0, lastPartial] }, bottomCloneCoversLinedUpRow, lastPartialRowVisibleHeight,
  };
}

/**
 * Builds the stub.
 *
 * @param {object} options The grid shape.
 * @param {number} [options.totalRows=20] Renderable rows.
 * @param {number} [options.fixedRowsBottom=0] Frozen bottom rows.
 * @param {string} [options.overlay='master'] The name of the table that owns the border.
 * @param {object} [options.snapshot] The master's visible-range snapshot.
 * @param {string} [options.selectionType] The border's selection type.
 * @param {Array} [options.columnHeaders=[]] The column header renderers (one per header row).
 * @param {boolean} [options.externalRowCalculator=false] Whether AutoRowSize supplies the row heights.
 * @param {number} [options.fixedRowsTop=0] Frozen top rows.
 * @param {string} [options.cellBorderWidth] The cells' rendered bottom border width (below 100% zoom it is
 *   inflated past the whole pixel, which the hider compensation carries).
 * @returns {object}
 */
function createBorder({ totalRows = 20, fixedRowsBottom = 0, overlay = 'master', snapshot = null as unknown,
  selectionType = 'focus', columnHeaders = [] as unknown[], externalRowCalculator = false, fixedRowsTop = 0,
  cellBorderWidth = undefined as string | undefined } = {}): BorderStub {
  const wtSettings = new Settings({
    facade: () => {},
    data: () => '',
    table: {},
    totalRows: () => totalRows,
    totalColumns: () => 10,
    fixedRowsTop: () => fixedRowsTop,
    fixedRowsBottom: () => fixedRowsBottom,
    columnHeaders,
    externalRowCalculator,
    stylesHandler: cellBorderWidth === undefined ? null : { getStyleForTD: () => cellBorderWidth },
  });
  const wot = {
    getSetting: (key: string) => wtSettings.getSetting(key),
    wtTable: { name: overlay },
    wtOverlays: {
      selectionVisibleRange: snapshot,
      // The real method reads the bottom clone's height once per draw; the stub answers from the snapshot.
      bottomCloneCoversLinedUpRow: () =>
        (snapshot as { bottomCloneCoversLinedUpRow?: boolean } | null)?.bottomCloneCoversLinedUpRow === true,
    },
    wtSettings,
  };

  // A real prototype chain without running the constructor (which builds DOM): the methods call each other.
  return Object.assign(Object.create(Border.prototype), { wot, settings: { selectionType } }) as BorderStub;
}

const call = <T>(border: BorderStub, method: string, ...args: unknown[]): T =>
  (Border.prototype as unknown as Record<string, (...a: unknown[]) => T>)[method].apply(border, args);

describe('Border bottom freeze-line predicates', () => {
  describe('isRowLinedUpWithBottomFreezeLine', () => {
    it('should be true for a scrollable row that is the last one shown, and shown whole', () => {
      const border = createBorder({ fixedRowsBottom: 2, snapshot: rowsSnapshot(9, 9) });

      expect([8, 9, 10].map(row => call(border, 'isRowLinedUpWithBottomFreezeLine', row)))
        .toEqual([false, true, false]);
    });

    it('should be false while another row is partly shown below it', () => {
      const border = createBorder({ fixedRowsBottom: 2, snapshot: rowsSnapshot(9, 10) });

      expect(call(border, 'isRowLinedUpWithBottomFreezeLine', 9)).toBe(false);
    });

    it('should be false for the last scrollable row, which the index rule covers', () => {
      const border = createBorder({ totalRows: 20, fixedRowsBottom: 2, snapshot: rowsSnapshot(17, 17) });

      expect(call(border, 'isRowLinedUpWithBottomFreezeLine', 17)).toBe(false);
      expect(call(border, 'isFrozenBottomBoundaryEdge', 17)).toBe(true);
    });

    it('should be false without frozen bottom rows, where the row ends at the viewport edge', () => {
      const border = createBorder({ fixedRowsBottom: 0, snapshot: rowsSnapshot(9, 9) });

      expect(call(border, 'isRowLinedUpWithBottomFreezeLine', 9)).toBe(false);
    });

    it('should be false while the bottom clone is as tall as counted, so the row keeps its border in view', () => {
      const border = createBorder({ fixedRowsBottom: 2, snapshot: rowsSnapshot(9, 9, false) });

      expect(call(border, 'isRowLinedUpWithBottomFreezeLine', 9)).toBe(false);
      expect(call(border, 'isEdgeOnBottomFreezeLine', 9)).toBe(false);
      expect(call(border, 'isBottomHandleOccludedByClone', 9)).toBe(false);
    });

    it('should be false before the first draw took a snapshot', () => {
      const border = createBorder({ fixedRowsBottom: 2, snapshot: null });

      expect(call(border, 'isRowLinedUpWithBottomFreezeLine', 9)).toBe(false);
    });
  });

  describe('isEdgeOnBottomFreezeLine', () => {
    it('should be true for the last scrollable row at any scroll position', () => {
      const border = createBorder({ totalRows: 20, fixedRowsBottom: 2, snapshot: rowsSnapshot(9, 10) });

      expect(call(border, 'isEdgeOnBottomFreezeLine', 17)).toBe(true);
    });

    it('should be true for a selection on a lined-up row', () => {
      const border = createBorder({ fixedRowsBottom: 2, snapshot: rowsSnapshot(9, 9) });

      expect([8, 9].map(row => call(border, 'isEdgeOnBottomFreezeLine', row))).toEqual([false, true]);
    });

    it('should be false for a custom border on a lined-up row, which no frozen overlay draws', () => {
      const border = createBorder({
        fixedRowsBottom: 2, snapshot: rowsSnapshot(9, 9), selectionType: 'custom-selection',
      });

      expect(call(border, 'isEdgeOnBottomFreezeLine', 9)).toBe(false);
      expect(call(border, 'isRowLinedUpWithBottomFreezeLine', 9)).toBe(true);
    });
  });

  describe('isBottomHandleOccludedByClone', () => {
    it('should pull the mobile bottom handle inside on a lined-up row, in the master only', () => {
      const snapshot = rowsSnapshot(9, 9);

      expect(call(createBorder({ fixedRowsBottom: 2, snapshot }), 'isBottomHandleOccludedByClone', 9)).toBe(true);
      expect(call(createBorder({ fixedRowsBottom: 2, snapshot, overlay: 'bottom' }),
        'isBottomHandleOccludedByClone', 9)).toBe(false);
    });
  });

  describe('isCustomBottomEdgeUnderBottomClone', () => {
    const CUSTOM = 'custom-selection';

    it('should be true for a custom border on the last scrollable row, at any scroll position', () => {
      const border = createBorder({
        totalRows: 20, fixedRowsBottom: 2, snapshot: rowsSnapshot(9, 10), selectionType: CUSTOM,
      });

      expect([16, 17].map(row => call(border, 'isCustomBottomEdgeUnderBottomClone', row))).toEqual([false, true]);
    });

    it('should be true for a custom border on a row the snapshot reads as lined up', () => {
      const border = createBorder({ fixedRowsBottom: 2, snapshot: rowsSnapshot(9, 9), selectionType: CUSTOM });

      expect([8, 9].map(row => call(border, 'isCustomBottomEdgeUnderBottomClone', row))).toEqual([false, true]);
    });

    it('should be true where the row below shows no more than the hider\'s first-row pixel', () => {
      // No column header and no AutoRowSize: the calculators count 1px of row 10, the pixel the bottom clone covers.
      const border = createBorder({
        fixedRowsBottom: 2, snapshot: rowsSnapshot(9, 10, true, 1), selectionType: CUSTOM,
      });

      expect([8, 9].map(row => call(border, 'isCustomBottomEdgeUnderBottomClone', row))).toEqual([false, true]);
      expect(call(border, 'isRowLinedUpWithBottomFreezeLine', 9)).toBe(false);
    });

    it('should be false where the row below shows more than that pixel', () => {
      const border = createBorder({
        fixedRowsBottom: 2, snapshot: rowsSnapshot(9, 10, true, 2), selectionType: CUSTOM,
      });

      expect(call(border, 'isCustomBottomEdgeUnderBottomClone', 9)).toBe(false);
    });

    it('should allow the calculators\' rounding of that pixel, and no more than half a pixel of it', () => {
      const shown = (visibleHeight: number) => call(createBorder({
        fixedRowsBottom: 2, snapshot: rowsSnapshot(9, 10, true, visibleHeight), selectionType: CUSTOM,
      }), 'isCustomBottomEdgeUnderBottomClone', 9);

      expect([1.4, 1.5, 1.6].map(shown)).toEqual([true, true, false]);
    });

    it('should read the pixel below 100% zoom, where the cells\' border is inflated past it', () => {
      // At 90% a 1px border renders 1.11111px wide, which the hider compensation carries.
      const shown = (visibleHeight: number) => call(createBorder({
        fixedRowsBottom: 2,
        snapshot: rowsSnapshot(9, 10, true, visibleHeight),
        selectionType: CUSTOM,
        cellBorderWidth: '1.11111px',
      }), 'isCustomBottomEdgeUnderBottomClone', 9);

      expect([1.11, 1.6, 1.62].map(shown)).toEqual([true, true, false]);
    });

    it('should be false for a row of the bottom band, which the bottom clone draws itself', () => {
      // A short grid: the calculators count row 18, a frozen bottom row, as the last fully visible one.
      const border = createBorder({
        totalRows: 20, fixedRowsBottom: 2, snapshot: rowsSnapshot(18, 19, true, 1), selectionType: CUSTOM,
      });

      expect(call(border, 'isCustomBottomEdgeUnderBottomClone', 18)).toBe(false);
    });

    it('should be false for a row of the top band, even where the two bands meet', () => {
      // Rows 0-17 are frozen at the top and 18-19 at the bottom: row 17 is the "last scrollable" row by index.
      const border = createBorder({
        totalRows: 20, fixedRowsTop: 18, fixedRowsBottom: 2, snapshot: rowsSnapshot(17, 17), selectionType: CUSTOM,
      });

      expect(call(border, 'isFrozenBottomBoundaryEdge', 17)).toBe(true);
      expect(call(border, 'isCustomBottomEdgeUnderBottomClone', 17)).toBe(false);
    });

    it('should be true for the first scrollable row after the top band when it ends on the line', () => {
      const border = createBorder({
        totalRows: 20, fixedRowsTop: 17, fixedRowsBottom: 2, snapshot: rowsSnapshot(17, 17), selectionType: CUSTOM,
      });

      expect(call(border, 'isCustomBottomEdgeUnderBottomClone', 17)).toBe(true);
    });

    it('should be false for that shape when a column header owns the first-row pixel', () => {
      const withHeaders = createBorder({
        fixedRowsBottom: 2, snapshot: rowsSnapshot(9, 10, true, 1), selectionType: CUSTOM, columnHeaders: [() => {}],
      });
      const withHeadersAndAutoRowSize = createBorder({
        fixedRowsBottom: 2,
        snapshot: rowsSnapshot(9, 10, true, 1),
        selectionType: CUSTOM,
        columnHeaders: [() => {}],
        externalRowCalculator: true,
      });

      expect(call(withHeaders, 'isCustomBottomEdgeUnderBottomClone', 9)).toBe(false);
      expect(call(withHeadersAndAutoRowSize, 'isCustomBottomEdgeUnderBottomClone', 9)).toBe(false);
    });

    it('should be true for that shape under AutoRowSize, whose row heights carry the first-row pixel', () => {
      const border = createBorder({
        fixedRowsBottom: 2, snapshot: rowsSnapshot(9, 10, true, 1), selectionType: CUSTOM, externalRowCalculator: true,
      });

      expect(call(border, 'isCustomBottomEdgeUnderBottomClone', 9)).toBe(true);
      expect(call(createBorder({
        fixedRowsBottom: 2, snapshot: rowsSnapshot(9, 10, true, 2), selectionType: CUSTOM, externalRowCalculator: true,
      }), 'isCustomBottomEdgeUnderBottomClone', 9)).toBe(false);
    });

    it('should be false while the bottom clone is as tall as counted', () => {
      const border = createBorder({
        fixedRowsBottom: 2, snapshot: rowsSnapshot(9, 10, false, 1), selectionType: CUSTOM,
      });

      expect(call(border, 'isCustomBottomEdgeUnderBottomClone', 9)).toBe(false);
    });

    it('should be false for a selection, which keeps the freeze-line rules of its own', () => {
      const border = createBorder({ fixedRowsBottom: 2, snapshot: rowsSnapshot(9, 10, true, 1) });

      expect(call(border, 'isCustomBottomEdgeUnderBottomClone', 9)).toBe(false);
      expect(call(border, 'isCustomBottomEdgeUnderBottomClone', 17)).toBe(false);
      expect(call(border, 'isEdgeOnBottomFreezeLine', 9)).toBe(false);
    });

    it('should be false without frozen bottom rows, and before the first draw took a snapshot', () => {
      expect(call(createBorder({ snapshot: rowsSnapshot(9, 9), selectionType: CUSTOM }),
        'isCustomBottomEdgeUnderBottomClone', 9)).toBe(false);
      expect(call(createBorder({ fixedRowsBottom: 2, snapshot: null, selectionType: CUSTOM }),
        'isCustomBottomEdgeUnderBottomClone', 9)).toBe(false);
    });
  });
});
