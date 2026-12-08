import type { HotInstance } from '../../../core/types';
import { defaultTotals } from '../engine';
import type { PivotConfig, PivotTotals } from '../engine';
import type { PivotController } from '../controller/controller';
import { mountPivot } from './helpers/mount';

const columns = [
  { data: 'region', title: 'Region', type: 'text' },
  { data: 'country', title: 'Country', type: 'text' },
  { data: 'year', title: 'Year', type: 'numeric' },
  { data: 'quarter', title: 'Quarter', type: 'numeric' },
  { data: 'revenue', title: 'Revenue', type: 'numeric' },
];

const DATA = [
  { region: 'Europe', country: 'Germany', year: 2023, quarter: 1, revenue: 10 },
  { region: 'Europe', country: 'France', year: 2023, quarter: 2, revenue: 20 },
  { region: 'Europe', country: 'Germany', year: 2024, quarter: 1, revenue: 30 },
  { region: 'Asia', country: 'Japan', year: 2023, quarter: 1, revenue: 40 },
];

const LAYOUT: PivotConfig = {
  rows: ['region', 'country'],
  columns: ['year'],
  values: [{ field: 'revenue', aggregation: 'sum' }],
  sort: null,
};
const GRAND = 'sum:revenue@grand';

/**
 * The parts of the Filters plugin of the source grid the tests call.
 */
interface FiltersApi {
  addCondition(column: number, name: string, args: unknown[]): void;
  clearConditions(): void;
  filter(): void;
  exportConditions(): unknown[];
}

/**
 * The parts of the NestedRows plugin of the pivot view the tests call.
 */
interface NestedRowsApi {
  collapseParent(row: number): void;
  expandParent(row: number): void;
  collapseAll(): void;
  expandAll(): void;
}

/**
 * The parts of the CollapsibleColumns plugin of the pivot view the tests call.
 */
interface CollapsibleColumnsApi {
  collapseSection(coords: { row: number; col: number }): void;
  expandAll(): void;
}

/**
 * The parts of the ColumnSorting plugin of the pivot view the tests call.
 */
interface ColumnSortingApi {
  sort(config: { column: number; sortOrder: string }): void;
  getSortConfig(): unknown;
}

/**
 * The part of the NestedHeaders plugin of the pivot view the tests call.
 */
interface NestedHeadersApi {
  getHeaderSettings(row: number, column: number): { label?: string } | null;
}

let mounted: { raw: HotInstance; controller: PivotController; pivot: HotInstance };

/**
 * Returns the default totals with a patch applied.
 *
 * @param {Partial<PivotTotals>} patch The totals to change.
 * @returns {PivotTotals}
 */
function totals(patch: Partial<PivotTotals>): PivotTotals {
  return { ...defaultTotals(), ...patch };
}

/**
 * Returns a plugin of the pivot view, typed by the caller.
 *
 * @param {string} key The plugin key.
 * @returns {object}
 */
function pivotPlugin<T>(key: string): T {
  return mounted.pivot.getPlugin(key as never) as unknown as T;
}

/**
 * Returns the Filters plugin of the source grid.
 *
 * @returns {FiltersApi}
 */
function rawFilters(): FiltersApi {
  return mounted.raw.getPlugin('filters') as unknown as FiltersApi;
}

/**
 * Returns the visual row of the pivot view with a row label.
 *
 * @param {string} label The row label.
 * @returns {number}
 */
function rowOf(label: string): number {
  const { pivot } = mounted;

  for (let row = 0; row < pivot.countRows(); row += 1) {
    if (pivot.getDataAtCell(row, 0) === label) {
      return row;
    }
  }

  throw new Error(`no row ${label}`);
}

/**
 * Returns the column of the pivot view with a column key.
 *
 * @param {string} key The column key.
 * @returns {number}
 */
function columnOf(key: string): number {
  const index = mounted.controller.getColumnKeys().indexOf(key as never);

  if (index < 0) {
    throw new Error(`no column ${key}`);
  }

  return index;
}

/**
 * Returns the rendered text of a cell of the pivot view.
 *
 * @param {number} row The visual row.
 * @param {number} column The visual column.
 * @returns {string | null | undefined}
 */
function shown(row: number, column: number): string | null | undefined {
  return mounted.pivot.getCell(row, column)?.textContent;
}

// One grid for the file; each test starts from LAYOUT (default totals), no raw filters, all expanded.
beforeAll(() => {
  const host = document.createElement('div');

  host.dataset.shared = '';
  document.body.appendChild(host);

  const { raw, controller } = mountPivot({
    data: DATA.map(row => ({ ...row })),
    columns,
    pivot: { ...LAYOUT, enabled: true },
  }, host);

  mounted = { raw, controller, pivot: controller.getGrids().pivot };
  // jsdom has no layout, so the viewport would render only a few rows: render them all to read cells.
  mounted.pivot.updateSettings({ viewportRowRenderingOffset: 100 } as never);
});

beforeEach(() => {
  const { controller } = mounted;
  const filters = rawFilters();

  if (filters.exportConditions().length > 0) {
    filters.clearConditions();
    filters.filter();
  }

  controller.setConfig({ ...LAYOUT, totals: defaultTotals() });
  pivotPlugin<NestedRowsApi>('nestedRows').expandAll();
  pivotPlugin<CollapsibleColumnsApi>('collapsibleColumns').expandAll();
});

afterAll(() => {
  mounted.raw.destroy();
  document.body.innerHTML = '';
});

describe('pivot grid totals', () => {
  it('gives subtotal rows the subtotal class', () => {
    const { controller, pivot } = mounted;

    controller.setConfig({ totals: totals({ subtotals: 'bottom' }) });

    const row = rowOf('Europe Total');

    expect(pivot.getCell(row, 1)?.classList.contains('ht-pivot-row--subtotal')).toBe(true);
    expect(pivot.getCell(rowOf('Europe'), 1)?.classList.contains('ht-pivot-row--group')).toBe(true);
  });

  it('renders a collapsed-only group row empty while expanded and fills it on collapse', () => {
    const { controller, pivot } = mounted;
    const nested = pivotPlugin<NestedRowsApi>('nestedRows');

    controller.setConfig({ totals: totals({ subtotals: 'bottom' }) });

    const europe = rowOf('Europe');
    const grand = columnOf(GRAND);

    expect(shown(europe, 0)).toBe('Europe');
    expect(shown(europe, grand)).toBe('');
    // The data stays in the tree.
    expect(pivot.getDataAtCell(europe, grand)).toBe(60);

    nested.collapseParent(europe);
    expect(shown(rowOf('Europe'), grand)).toBe('60');

    nested.expandParent(rowOf('Europe'));
    expect(shown(rowOf('Europe'), grand)).toBe('');

    nested.collapseAll();
    expect(shown(rowOf('Europe'), grand)).toBe('60');
    nested.expandAll();
    expect(shown(rowOf('Europe'), grand)).toBe('');
  });

  it('keeps value cells of top subtotals and leaf rows', () => {
    const grand = columnOf(GRAND);

    expect(shown(rowOf('Europe'), grand)).toBe('60');
    expect(shown(rowOf('Germany'), grand)).toBe('40');
  });

  it('getCellSource: null for an empty-rendered cell, the group rows on collapse and on a subtotal row', () => {
    const { controller } = mounted;

    controller.setConfig({ totals: totals({ subtotals: 'bottom' }) });

    const grand = columnOf(GRAND);

    expect(controller.getCellSource(rowOf('Europe'), grand)).toBeNull();
    expect(controller.getCellSource(rowOf('Europe'), 0)?.physicalRows).toEqual([0, 1, 2]);
    expect(controller.getCellSource(rowOf('Europe Total'), grand)).toMatchObject({
      rowPath: [{ field: 'region', key: 'Europe' }],
      physicalRows: [0, 1, 2],
    });

    pivotPlugin<NestedRowsApi>('nestedRows').collapseParent(rowOf('Europe'));
    expect(controller.getCellSource(rowOf('Europe'), grand)?.physicalRows).toEqual([0, 1, 2]);
  });

  describe('include filtered items in totals', () => {
    beforeEach(() => {
      const filters = rawFilters();

      filters.addCondition(mounted.raw.propToCol('year') as number, 'by_value', [[2023]]);
      filters.filter();
    });

    it('computes totals over all source rows only while it is on', () => {
      const { controller, pivot } = mounted;

      expect(pivot.getDataAtCell(rowOf('Europe'), columnOf(GRAND))).toBe(30);

      controller.setConfig({ totals: totals({ includeFiltered: true }) });

      expect(pivot.getDataAtCell(rowOf('Europe*'), columnOf(GRAND))).toBe(60);
      expect(pivot.getDataAtCell(rowOf('Germany'), columnOf('sum:revenue@"2023"'))).toBe(10);
    });

    it('drills a total cell to all matching source rows, a body cell to the surviving ones', () => {
      const { controller } = mounted;

      controller.setConfig({ totals: totals({ includeFiltered: true }) });

      expect(controller.getCellSource(rowOf('Europe*'), columnOf(GRAND))?.physicalRows).toEqual([0, 1, 2]);
      expect(controller.getCellSource(rowOf('Germany'), columnOf(GRAND))?.physicalRows).toEqual([0, 2]);
      expect(controller.getCellSource(rowOf('Germany'), columnOf('sum:revenue@"2023"'))?.physicalRows).toEqual([0]);
    });

    it('drills a total cell to the surviving rows while it is off', () => {
      const { controller } = mounted;

      expect(controller.getCellSource(rowOf('Germany'), columnOf(GRAND))?.physicalRows).toEqual([0]);
    });

    it('previews with all source rows while it is on', () => {
      const { controller } = mounted;
      const preview = controller.preview({ ...LAYOUT, totals: totals({ includeFiltered: true }) });
      const europe = preview.rows.find(row => row.cells[0] === 'Europe*');

      expect(europe?.cells.at(-1)).toBe('60');
    });
  });

  describe('column totals', () => {
    const NESTED: Partial<PivotConfig> = { columns: ['year', 'quarter'] };
    const hiddenKeys = () => mounted.controller.getColumnKeys()
      .filter((_, col) => mounted.pivot.columnIndexMapper.isHidden(col));

    it('shows collapsed-only total columns while their group is collapsed, across a reload', () => {
      const { controller } = mounted;
      const nestedHeaders = pivotPlugin<NestedHeadersApi>('nestedHeaders');

      controller.setConfig({ ...NESTED, totals: totals({ subtotals: 'off' }) });

      const total = 'sum:revenue@"2023" › total';

      expect(hiddenKeys()).toContain(total);

      const year = controller.getLastResult()?.collapsibleColumns
        .find(({ row, col }) => nestedHeaders.getHeaderSettings(row, col)?.label === '2023');

      pivotPlugin<CollapsibleColumnsApi>('collapsibleColumns').collapseSection({ row: year!.row, col: year!.col });
      expect(hiddenKeys()).not.toContain(total);
      expect(hiddenKeys()).toContain('sum:revenue@"2023" › "1"');

      // A sort reloads the same layout and keeps the collapsed group.
      pivotPlugin<ColumnSortingApi>('columnSorting').sort({ column: columnOf(GRAND), sortOrder: 'desc' });
      expect(controller.getConfig().sort).not.toBeNull();
      expect(hiddenKeys()).not.toContain(total);
      expect(hiddenKeys()).toContain('sum:revenue@"2023" › "1"');
    });

    it('drops the grand total column and the top collapsible header with the grand column off', () => {
      const { controller } = mounted;

      controller.setConfig({ ...NESTED, totals: totals({ grandColumn: 'off' }) });

      const result = controller.getLastResult()!;

      expect(result.columnKeys).not.toContain(GRAND);
      expect(result.collapsibleColumns.some(({ row }) => row === 0)).toBe(false);
      expect(hiddenKeys()).toEqual([]);
    });

    it('sorts and drills the grand total column when it comes first', () => {
      const { controller, pivot } = mounted;
      const columnSorting = pivotPlugin<ColumnSortingApi>('columnSorting');

      controller.setConfig({ totals: totals({ grandColumn: 'start' }) });

      expect(columnOf(GRAND)).toBe(1);
      expect(pivot.getDataAtCell(rowOf('Europe'), 1)).toBe(60);

      columnSorting.sort({ column: 1, sortOrder: 'asc' });
      expect(controller.getConfig().sort).toEqual({ by: 'value', column: GRAND, order: 'asc' });
      expect(columnSorting.getSortConfig()).toEqual([{ column: 1, sortOrder: 'asc' }]);
      expect(controller.getCellSource(rowOf('Germany'), 1)?.physicalRows).toEqual([0, 2]);
    });
  });
});
