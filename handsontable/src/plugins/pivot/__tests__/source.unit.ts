import { GridSource, SheetSource, captureSourceSnapshot, keepsSameRows } from '../controller/source';
import type { SourceSnapshot } from '../controller/source';
import type { SourceRow } from '../engine';
import type { HotInstance } from '../../../core/types';
import { mountPivot, removeFreshMounts } from './helpers/mount';

const ROWS = [
  { region: 'North', revenue: 10 },
  { region: 'South', revenue: 20 },
  { region: 'North', revenue: 30 },
  { region: 'East', revenue: 40 },
] as unknown as SourceRow[];

/**
 * Builds a snapshot that keeps the given physical rows of a sheet of `rowCount` rows.
 *
 * @param {number[]} physicalRows The surviving physical rows.
 * @param {number} rowCount The number of source rows.
 * @returns {SourceSnapshot}
 */
function snapshotOf(physicalRows: number[], rowCount: number): SourceSnapshot {
  return {
    physicalRows,
    rowCount,
    locale: 'pl-PL',
    dateDisplays: new Map(),
    columns: new Map([['revenue', { definition: { data: 'revenue', type: 'numeric' }, header: 'Revenue', width: 90 }]]),
  };
}

describe('Pivot sources', () => {
  afterEach(() => {
    removeFreshMounts();
  });

  describe('GridSource', () => {
    it('reads the rows, the surviving rows, a row copy, and a column from the grid', () => {
      const { raw, data } = mountPivot();
      const source = new GridSource(raw);

      expect(source.isAvailable()).toBe(true);
      expect(source.readRows()).toHaveLength(data.length);
      expect(source.countRows()).toBe(raw.countRows());
      expect(source.readPhysicalRows().slice(0, 3)).toEqual([0, 1, 2]);
      expect(source.readRow(1)).toEqual(raw.getSourceDataAtRow(1));
      expect(source.readRow(1)).not.toBe(source.readRows()[1]);
      expect(source.getColumn('revenue').definition).toBe(
        (raw.getSettings().columns as { data: string }[]).find(column => column.data === 'revenue'));
      expect(source.getColumn('missing')).toEqual({ definition: { data: 'missing' } });

      raw.destroy();
    });

    it('follows the filters of the grid and writes through its API', () => {
      const { raw } = mountPivot();
      const source = new GridSource(raw);
      const filters = raw.getPlugin('filters') as unknown as {
        addCondition(column: number, name: string, args: unknown[]): void; filter(): void;
      };
      const regionColumn = raw.propToCol('region') as number;
      const region = raw.getSourceDataAtRow(0) as { region: string };

      filters.addCondition(regionColumn, 'eq', [region.region]);
      filters.filter();

      expect(source.countRows()).toBe(raw.countRows());
      expect(source.readPhysicalRows().every(row => (source.readRows()[row] as never as { region: string })
        .region === region.region)).toBe(true);

      expect(source.applyChanges({
        edits: [{ physicalRow: 0, prop: 'revenue', value: 12345 }],
        removed: [],
        added: [],
      })).toBe(true);
      expect((raw.getSourceDataAtRow(0) as { revenue: number }).revenue).toBe(12345);

      raw.destroy();
    });
  });

  describe('SheetSource', () => {
    /**
     * Builds a sheet source over `ROWS`.
     *
     * @param {object} [overrides] The callbacks to replace.
     * @returns {SheetSource}
     */
    function sheetSource(overrides: Record<string, unknown> = {}): SheetSource {
      return new SheetSource({
        getData: () => ROWS,
        getSnapshot: () => null,
        passes: () => true,
        write: () => true,
        ...overrides,
      });
    }

    it('reads every row of the sheet when no snapshot was taken', () => {
      const source = sheetSource();

      expect(source.isAvailable()).toBe(true);
      expect(source.readRows()).toBe(ROWS);
      expect(source.readPhysicalRows()).toEqual([0, 1, 2, 3]);
      expect(source.countRows()).toBe(4);
      expect(source.getLocale()).toBeUndefined();
      expect(source.getColumn('revenue')).toEqual({ definition: { data: 'revenue' } });
    });

    it('keeps the rows and the order of the snapshot, and the rows added after it', () => {
      const source = sheetSource({ getSnapshot: () => snapshotOf([2, 0], 3) });

      // Rows 2 and 0 survived the filters of the sheet; row 3 was added after the snapshot.
      expect(source.readPhysicalRows()).toEqual([2, 0, 3]);
      expect(source.getLocale()).toBe('pl-PL');
      expect(source.getColumn('revenue').width).toBe(90);
    });

    it('leaves out a row the sheet no longer has', () => {
      const source = sheetSource({ getData: () => ROWS.slice(0, 2), getSnapshot: () => snapshotOf([3, 1, 0], 4) });

      expect(source.readPhysicalRows()).toEqual([1, 0]);
    });

    it('applies the filters of the pivot and caches until it is invalidated', () => {
      let kept = 'North';
      const passes = jest.fn((row: SourceRow) => (row as never as { region: string }).region === kept);
      const source = sheetSource({ passes });

      expect(source.readPhysicalRows()).toEqual([0, 2]);
      source.readPhysicalRows();
      expect(passes).toHaveBeenCalledTimes(4);

      kept = 'East';
      expect(source.readPhysicalRows()).toEqual([0, 2]);
      source.invalidate();
      expect(source.readPhysicalRows()).toEqual([3]);
    });

    it('answers with no rows once the sheet is gone', () => {
      const source = sheetSource({ getData: () => null });

      expect(source.isAvailable()).toBe(false);
      expect(source.readRows()).toEqual([]);
      expect(source.readPhysicalRows()).toEqual([]);
    });

    it('returns a copy of a row and hands the changes to the owner', () => {
      const write = jest.fn(() => false);
      const source = sheetSource({ write });
      const changes = { edits: [], removed: [1], added: [] };

      expect(source.readRow(1)).toEqual(ROWS[1]);
      expect(source.readRow(1)).not.toBe(ROWS[1]);
      expect(source.applyChanges(changes)).toBe(false);
      expect(write).toHaveBeenCalledWith(changes);
    });
  });

  describe('snapshots', () => {
    it('captures the surviving rows, the row count, and the columns of the grid', () => {
      const { raw, controller, data } = mountPivot();
      const snapshot = captureSourceSnapshot(raw as HotInstance, controller.getSourceFields());

      expect(snapshot.rowCount).toBe(data.length);
      expect(snapshot.physicalRows).toHaveLength(data.length);
      expect(snapshot.columns.get('revenue')?.definition.data).toBe('revenue');

      raw.destroy();
    });

    it('tells whether two snapshots keep the same rows in the same order', () => {
      expect(keepsSameRows(snapshotOf([0, 1], 2), snapshotOf([0, 1], 2))).toBe(true);
      expect(keepsSameRows(snapshotOf([0, 1], 2), snapshotOf([1, 0], 2))).toBe(false);
      expect(keepsSameRows(snapshotOf([0, 1], 2), snapshotOf([0, 1], 3))).toBe(false);
      expect(keepsSameRows(snapshotOf([0], 2), snapshotOf([0, 1], 2))).toBe(false);
      expect(keepsSameRows(null, snapshotOf([0], 1))).toBe(false);
      expect(keepsSameRows(null, null)).toBe(true);
    });
  });
});
