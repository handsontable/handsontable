import Border from 'walkontable/selection/border/border';
import Settings from 'walkontable/settings';
import { CUSTOM_SELECTION_TYPE } from 'walkontable/selection/constants';

/**
 * The custom-border rules for the `fixedColumnsEnd` line and the edge corner both lines are tested against, run
 * against a stub `this` backed by the REAL settings accessor: the methods only read `this.wot` and `this.settings`,
 * so no DOM and no overlay are built.
 */

type BorderStub = {
  wot: {
    getSetting: (key: string, ...args: unknown[]) => unknown,
    wtTable: { name: string },
    wtOverlays: { selectionVisibleRange: unknown },
  },
  settings: { selectionType?: string },
};

type Block = [number, number, number, number];

/**
 * The master's visible-range snapshot with the given last fully and last partially visible columns.
 *
 * @param {number} lastFull The last fully visible column.
 * @param {number} lastPartial The last partially visible column.
 * @returns {object}
 */
function columnsSnapshot(lastFull: number, lastPartial: number) {
  return {
    row: { full: [0, 9], partial: [0, 9] },
    column: { full: [0, lastFull], partial: [0, lastPartial] },
  };
}

/**
 * Builds the stub.
 *
 * @param {object} options The grid shape.
 * @param {number} [options.totalColumns=10] Renderable columns.
 * @param {number} [options.fixedColumnsStart=0] Frozen start columns.
 * @param {number} [options.fixedColumnsEnd=0] Requested frozen end columns.
 * @param {number} [options.fixedRowsBottom=0] Frozen bottom rows.
 * @param {object} [options.snapshot] The master's visible-range snapshot.
 * @param {string} [options.selectionType] The border's selection type.
 * @param {Array} [options.block] The merged block the `onModifyGetCellCoords` setting reports, if any.
 * @returns {object}
 */
function createBorder({ totalColumns = 10, fixedColumnsStart = 0, fixedColumnsEnd = 0, fixedRowsBottom = 0,
  snapshot = null as unknown, selectionType = CUSTOM_SELECTION_TYPE, block = null as Block | null } = {}): BorderStub {
  const hookCalls: unknown[][] = [];
  const wtSettings = new Settings({
    facade: () => {},
    data: () => '',
    table: {},
    totalRows: () => 20,
    totalColumns: () => totalColumns,
    fixedColumnsStart: () => fixedColumnsStart,
    fixedColumnsEnd: () => fixedColumnsEnd,
    fixedRowsTop: 0,
    fixedRowsBottom: () => fixedRowsBottom,
    onModifyGetCellCoords: (...args: unknown[]) => {
      hookCalls.push(args);

      return block ?? [args[0], args[1]];
    },
  });
  const wot = {
    getSetting: (key: string, ...args: unknown[]) =>
      (wtSettings.getSetting as (k: string, ...a: unknown[]) => unknown)(key, ...args),
    wtTable: { name: 'master' },
    wtOverlays: { selectionVisibleRange: snapshot },
    hookCalls,
  };

  // A real prototype chain without running the constructor (which builds DOM): the methods call each other.
  return Object.assign(Object.create(Border.prototype), { wot, settings: { selectionType } }) as BorderStub;
}

const call = <T>(border: BorderStub, method: string, ...args: unknown[]): T =>
  (Border.prototype as unknown as Record<string, (...a: unknown[]) => T>)[method].apply(border, args);

const hookCalls = (border: BorderStub) => (border.wot as unknown as { hookCalls: unknown[][] }).hookCalls;

describe('Custom border freeze-line rules', () => {
  describe('getCustomBorderEdgeCorner', () => {
    it('should resolve a merged cell to its block\'s last row and column', () => {
      const border = createBorder({ fixedColumnsEnd: 1, block: [3, 1, 5, 2] });

      expect(call(border, 'getCustomBorderEdgeCorner', [3, 1, 3, 1])).toEqual([5, 2]);
      // The `meta` source gives the whole block: the `render` one is clamped to the overlay being drawn.
      expect(hookCalls(border)).toEqual([[3, 1, false, 'meta']]);
    });

    it('should resolve it while only the bottom line exists, too', () => {
      const border = createBorder({ fixedRowsBottom: 2, block: [3, 1, 5, 2] });

      expect(call(border, 'getCustomBorderEdgeCorner', [3, 1, 3, 1])).toEqual([5, 2]);
    });

    it('should keep the corner when the hook gives no full extent', () => {
      const border = createBorder({ fixedColumnsEnd: 1 });

      expect(call(border, 'getCustomBorderEdgeCorner', [3, 1, 3, 1])).toEqual([3, 1]);
    });

    it('should not ask for the block of a range of several cells', () => {
      const border = createBorder({ fixedColumnsEnd: 1, block: [3, 1, 5, 2] });

      expect(call(border, 'getCustomBorderEdgeCorner', [3, 1, 4, 1])).toEqual([4, 1]);
      expect(hookCalls(border)).toEqual([]);
    });

    it('should not ask for the block without a bottom or end freeze line', () => {
      const border = createBorder({ block: [3, 1, 5, 2] });

      expect(call(border, 'getCustomBorderEdgeCorner', [3, 1, 3, 1])).toEqual([3, 1]);
      expect(hookCalls(border)).toEqual([]);
    });

    it('should not ask for the block of a selection, which keeps the freeze-line rules of its own', () => {
      const border = createBorder({ fixedColumnsEnd: 1, block: [3, 1, 5, 2], selectionType: 'focus' });

      expect(call(border, 'getCustomBorderEdgeCorner', [3, 1, 3, 1])).toEqual([3, 1]);
      expect(hookCalls(border)).toEqual([]);
    });
  });

  describe('isCustomEndEdgeUnderInlineEndClone', () => {
    it('should be true for the last scrollable column, at any scroll position', () => {
      // Nothing scrolled: column 8 is only partly visible, yet its end gridline is under the end clone.
      const border = createBorder({ fixedColumnsEnd: 1, snapshot: columnsSnapshot(5, 6) });

      expect([7, 8, 9].map(column => call(border, 'isCustomEndEdgeUnderInlineEndClone', column)))
        .toEqual([false, true, false]);
    });

    it('should be true for a column the snapshot reads as lined up with the end band', () => {
      const border = createBorder({ fixedColumnsEnd: 1, snapshot: columnsSnapshot(5, 5) });

      expect([4, 5, 6].map(column => call(border, 'isCustomEndEdgeUnderInlineEndClone', column)))
        .toEqual([false, true, false]);
    });

    it('should be false for a column partly shown before the band', () => {
      const border = createBorder({ fixedColumnsEnd: 1, snapshot: columnsSnapshot(5, 6) });

      expect(call(border, 'isCustomEndEdgeUnderInlineEndClone', 5)).toBe(false);
    });

    it('should be false without frozen end columns', () => {
      const border = createBorder({ snapshot: columnsSnapshot(9, 9) });

      expect(call(border, 'isCustomEndEdgeUnderInlineEndClone', 9)).toBe(false);
    });

    it('should be false when the end band covers every column and draws no freeze line', () => {
      const border = createBorder({ totalColumns: 2, fixedColumnsEnd: 2, snapshot: columnsSnapshot(1, 1) });

      expect([-1, 0, 1].map(column => call(border, 'isCustomEndEdgeUnderInlineEndClone', column)))
        .toEqual([false, false, false]);
    });

    it('should be false for a selection, which keeps the freeze-line rules of its own', () => {
      const border = createBorder({ fixedColumnsEnd: 1, snapshot: columnsSnapshot(5, 5), selectionType: 'focus' });

      expect(call(border, 'isCustomEndEdgeUnderInlineEndClone', 8)).toBe(false);
      expect(call(border, 'isCustomEndEdgeUnderInlineEndClone', 5)).toBe(false);
    });
  });
});
