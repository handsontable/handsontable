import { BLANK } from '../engine';
import type { HotInstance } from '../../../core/types';
import type { PivotController } from '../controller/controller';
import { mountPivot, removeFreshMounts } from './helpers/mount';

const columns = [
  { data: 'region', title: 'Region', type: 'text' },
  { data: 'country', title: 'Country', type: 'text' },
  { data: 'year', title: 'Year', type: 'numeric' },
  { data: 'quarter', title: 'Quarter', type: 'numeric' },
  { data: 'revenue', title: 'Revenue', type: 'numeric' },
  { data: 'units', title: 'Units', type: 'numeric' },
];

const SUM_REVENUE = [{ field: 'revenue', aggregation: 'sum' as const }];

interface Mounted {
  raw: HotInstance;
  controller: PivotController;
  grid: HotInstance;
}

interface CollapsingUI {
  collapsedRows: number[];
  expandAll(): void;
  collapseChildren(row: number): void;
}

interface LoosePlugin {
  [method: string]: (...args: unknown[]) => unknown;
}

const fresh: HotInstance[] = [];

/**
 * The source rows of every test in this file.
 *
 * @returns {object[]}
 */
function rows() {
  return [
    { region: 'Europe', country: 'Germany', year: 2023, quarter: 1, revenue: 10, units: 1 },
    { region: 'Europe', country: 'France', year: 2023, quarter: 2, revenue: 20, units: 2 },
    { region: 'Europe', country: 'Germany', year: 2024, quarter: 1, revenue: 30, units: 3 },
    { region: 'Asia', country: 'Japan', year: 2023, quarter: 1, revenue: 40, units: 4 },
    { region: null, country: 'Chile', year: 2024, quarter: 1, revenue: 50, units: 5 },
  ];
}

/**
 * Mounts a source grid over `rows()` with the pivot view shown: region › country in rows,
 * year › quarter in columns, and the sum of revenue.
 *
 * @param {object} [pivot] Pivot settings merged over the default layout.
 * @param {HTMLElement} [parent] The element the grid container is appended to.
 * @returns {Mounted}
 */
function mountGrid(pivot: Record<string, unknown> = {}, parent?: HTMLElement): Mounted {
  const { raw, controller } = mountPivot({
    data: rows(),
    columns,
    columnSorting: true,
    pivot: {
      rows: ['region', 'country'], columns: ['year', 'quarter'], values: SUM_REVENUE, enabled: true, ...pivot,
    },
  }, parent);

  return { raw, controller, grid: controller.getGrids().pivot };
}

/**
 * Mounts a grid that the `afterEach` of this file destroys.
 *
 * @param {object} [pivot] Pivot settings merged over the default layout.
 * @returns {Mounted}
 */
function mount(pivot: Record<string, unknown> = {}): Mounted {
  const mounted = mountGrid(pivot);

  fresh.push(mounted.raw);

  return mounted;
}

/**
 * Returns a plugin of `hot` with loose types.
 *
 * @param {HotInstance} hot The grid.
 * @param {string} key The plugin key.
 * @returns {LoosePlugin}
 */
function pluginOf(hot: HotInstance, key: string): LoosePlugin {
  return hot.getPlugin(key as never) as unknown as LoosePlugin;
}

/**
 * Returns the collapsing UI of the pivot grid's NestedRows plugin.
 *
 * @param {HotInstance} grid The pivot grid.
 * @returns {CollapsingUI | undefined}
 */
function collapsingOf(grid: HotInstance): CollapsingUI | undefined {
  return (grid.getPlugin('nestedRows' as never) as unknown as { collapsingUI?: CollapsingUI }).collapsingUI;
}

/**
 * The visual pivot grid row whose label is `label` (the first one, depth first).
 *
 * @param {HotInstance} grid The pivot grid.
 * @param {string} label The row label.
 * @returns {number}
 */
function rowOf(grid: HotInstance, label: string): number {
  for (let row = 0; row < grid.countRows(); row += 1) {
    if (grid.getDataAtCell(row, 0) === label) {
      return row;
    }
  }

  throw new Error(`no row ${label}`);
}

/**
 * The index of the pivot column with the column key `key`.
 *
 * @param {PivotController} controller The controller.
 * @param {string} key The column key.
 * @returns {number}
 */
function columnOf(controller: PivotController, key: string): number {
  const index = controller.getColumnKeys().indexOf(key as never);

  if (index < 0) {
    throw new Error(`no column ${key}`);
  }

  return index;
}

// Destroy the fresh mounts and drop what they left behind; a shared grid lives in a `data-shared`
// host until its afterAll.
afterEach(() => {
  fresh.splice(0).forEach((raw) => {
    if (!raw.isDestroyed) {
      raw.destroy();
    }
  });
  removeFreshMounts();
});

describe('PivotController#getCellSource', () => {
  // One grid for the tests that read the default layout: building it is most of a test's cost. Each
  // test starts with no raw filters, no raw sort, and every row group expanded.
  describe('on a shared grid', () => {
    let shared: Mounted;
    const host = document.createElement('div');

    host.dataset.shared = '';

    beforeAll(() => {
      document.body.appendChild(host);
      shared = mountGrid({}, host);
    });

    beforeEach(() => {
      const filters = pluginOf(shared.raw, 'filters');
      const sorting = pluginOf(shared.raw, 'columnSorting');
      const collapsing = collapsingOf(shared.grid);

      if ((filters.exportConditions() as unknown[]).length > 0) {
        filters.clearConditions();
        filters.filter();
      }

      if (sorting.isSorted()) {
        sorting.clearSort();
      }

      if (collapsing && collapsing.collapsedRows.length > 0) {
        collapsing.expandAll();
      }
    });

    afterAll(() => {
      shared.raw.destroy();
      host.remove();
    });

    it('describes a leaf row × a leaf column', () => {
      const { controller, grid } = shared;
      const column = columnOf(controller, 'sum:revenue@"2023" › "1"');

      expect(controller.getCellSource(rowOf(grid, 'Germany'), column)).toEqual({
        title: 'Sum of Revenue · Europe › Germany · 2023 › 1',
        rowPath: [{ field: 'region', key: 'Europe' }, { field: 'country', key: 'Germany' }],
        columnPath: [{ field: 'year', key: 2023 }, { field: 'quarter', key: 1 }],
        fields: ['region', 'country', 'year', 'quarter', 'revenue'],
        physicalRows: [0],
      });
    });

    it('describes a group row × a group total column', () => {
      const { controller, grid } = shared;
      const column = columnOf(controller, 'sum:revenue@"2023" › total');
      const source = controller.getCellSource(rowOf(grid, 'Europe'), column);

      expect(source).toMatchObject({
        title: 'Sum of Revenue · Europe · 2023',
        rowPath: [{ field: 'region', key: 'Europe' }],
        columnPath: [{ field: 'year', key: 2023 }],
        physicalRows: [0, 1],
      });
    });

    it('describes the Grand total row × the Grand total column', () => {
      const { controller, grid } = shared;
      const source = controller.getCellSource(rowOf(grid, 'Grand total'), columnOf(controller, 'sum:revenue@grand'));

      expect(source).toMatchObject({
        title: 'Sum of Revenue · Grand total', rowPath: [], columnPath: [], physicalRows: [0, 1, 2, 3, 4],
      });
    });

    it('leaves out the path that adds nothing', () => {
      const { controller, grid } = shared;
      const total2024 = columnOf(controller, 'sum:revenue@"2024" › total');

      expect(controller.getCellSource(rowOf(grid, 'Grand total'), total2024)).toMatchObject({
        title: 'Sum of Revenue · 2024', physicalRows: [2, 4],
      });
      expect(controller.getCellSource(rowOf(grid, 'Asia'), columnOf(controller, 'sum:revenue@grand'))).toMatchObject({
        title: 'Sum of Revenue · Asia', physicalRows: [3],
      });
    });

    it('matches (blank) row groups to empty values', () => {
      const { controller, grid } = shared;
      const source = controller.getCellSource(rowOf(grid, 'Chile'), columnOf(controller, 'sum:revenue@grand'));

      expect(source).toMatchObject({
        title: 'Sum of Revenue · (blank) › Chile',
        rowPath: [{ field: 'region', key: BLANK }, { field: 'country', key: 'Chile' }],
        physicalRows: [4],
      });
    });

    it('returns physical rows of the surviving rows only, in visual order', () => {
      const { raw, controller, grid } = shared;
      const filters = pluginOf(raw, 'filters');

      filters.addCondition(1, 'by_value', [['Germany', 'Japan', 'Chile']]);
      filters.filter();
      pluginOf(raw, 'columnSorting').sort({ column: 4, sortOrder: 'desc' });

      const grand = controller.getCellSource(rowOf(grid, 'Grand total'), columnOf(controller, 'sum:revenue@grand'));
      const europe = controller
        .getCellSource(rowOf(grid, 'Europe'), columnOf(controller, 'sum:revenue@"2023" › total'));

      expect(grand?.physicalRows).toEqual([4, 3, 2, 0]);
      expect(europe?.physicalRows).toEqual([0]);
    });

    it('follows collapsed row groups', () => {
      const { controller, grid } = shared;

      collapsingOf(grid)?.collapseChildren(rowOf(grid, 'Asia'));

      expect(grid.getDataAtCell(1, 0)).toBe('Europe');
      expect(controller.getCellSource(1, columnOf(controller, 'sum:revenue@grand'))).toMatchObject({
        title: 'Sum of Revenue · Europe',
      });
    });
  });

  it('opens the whole row path from the Row labels column, with every value field', () => {
    const { controller, grid } = mount({ values: [...SUM_REVENUE, { field: 'units', aggregation: 'max' }] });

    expect(controller.getCellSource(rowOf(grid, 'Germany'), 0)).toEqual({
      title: 'Europe › Germany',
      rowPath: [{ field: 'region', key: 'Europe' }, { field: 'country', key: 'Germany' }],
      columnPath: [],
      fields: ['region', 'country', 'year', 'quarter', 'revenue', 'units'],
      physicalRows: [0, 2],
    });
    expect(controller.getCellSource(rowOf(grid, 'Grand total'), 0)).toMatchObject({
      title: 'Grand total', physicalRows: [0, 1, 2, 3, 4],
    });
  });

  it('shows no value field for Count of records', () => {
    const { controller, grid } = mount({ columns: [], values: [] });

    expect(controller.getCellSource(rowOf(grid, 'Germany'), 1)).toMatchObject({
      title: 'Count of records · Europe › Germany',
      fields: ['region', 'country'],
      physicalRows: [0, 2],
    });
  });

  it('names the value of the clicked column and lists a field once', () => {
    const { controller, grid } = mount({
      columns: [], values: [...SUM_REVENUE, { field: 'region', aggregation: 'count' }],
    });

    expect(controller.getCellSource(rowOf(grid, 'Asia'), 2)).toMatchObject({
      title: 'Count of Region · Asia',
      fields: ['region', 'country'],
    });
  });

  it('titles a "Show values as" value with its full label and opens the same rows', () => {
    const { controller, grid } = mount({
      values: [{ field: 'revenue', aggregation: 'sum', showAs: { type: 'percentOfGrandTotal' } }],
    });
    const column = columnOf(controller, 'sum~{"type":"percentOfGrandTotal"}:revenue@grand');
    const source = controller.getCellSource(rowOf(grid, 'Europe'), column);

    expect(source).toMatchObject({ title: 'Sum of Revenue (% of Grand Total) · Europe', physicalRows: [0, 1, 2] });
  });

  it('returns null for headers, outside the body, and before the first result', () => {
    const { controller } = mount();

    expect(controller.getCellSource(-1, 1)).toBeNull();
    expect(controller.getCellSource(0, -1)).toBeNull();
    expect(controller.getCellSource(100, 1)).toBeNull();
    expect(controller.getCellSource(0, 100)).toBeNull();
    expect(mount({ enabled: false }).controller.getCellSource(0, 1)).toBeNull();
  });
});

describe('PivotController – source row cache', () => {
  /**
   * Counts the reads of the raw grid's source data from now on.
   *
   * @param {HotInstance} raw The source grid.
   * @returns {{ all: number, row: number }}
   */
  function countReads(raw: HotInstance) {
    const counts = { all: 0, row: 0 };
    const target = raw as unknown as Record<string, (...args: unknown[]) => unknown>;
    const all = target.getSourceData!.bind(raw);
    const row = target.getSourceDataAtRow!.bind(raw);

    target.getSourceData = (...args) => {
      counts.all += 1;

      return all(...args);
    };
    target.getSourceDataAtRow = (...args) => {
      counts.row += 1;

      return row(...args);
    };

    return counts;
  }

  const grandSource = (controller: PivotController, grid: HotInstance) => controller
    .getCellSource(rowOf(grid, 'Grand total'), columnOf(controller, 'sum:revenue@grand'))?.physicalRows;

  it('serves repeated drill-throughs and previews without reading the raw rows again', () => {
    const { raw, controller, grid } = mount();
    const counts = countReads(raw);

    expect(grandSource(controller, grid)).toEqual([0, 1, 2, 3, 4]);
    expect(grandSource(controller, grid)).toEqual([0, 1, 2, 3, 4]);
    controller.preview({ ...controller.getConfig(), rows: ['country'] });
    controller.setConfig({ columns: ['year'] });
    expect(counts).toEqual({ all: 0, row: 0 });
  });

  it('follows a raw sort, a row move, a filter, a trim, and an edit', () => {
    const { raw, controller, grid } = mount();

    pluginOf(raw, 'columnSorting').sort({ column: 4, sortOrder: 'desc' });
    expect(grandSource(controller, grid)).toEqual([4, 3, 2, 1, 0]);

    pluginOf(raw, 'columnSorting').clearSort();
    raw.updateSettings({ manualRowMove: true } as never);
    pluginOf(raw, 'manualRowMove').moveRow(0, 3);
    expect(grandSource(controller, grid)).toEqual([1, 2, 3, 0, 4]);

    pluginOf(raw, 'filters').addCondition(1, 'by_value', [['Germany', 'Japan', 'Chile']]);
    pluginOf(raw, 'filters').filter();
    expect(grandSource(controller, grid)).toEqual([2, 3, 0, 4]);

    raw.updateSettings({ trimRows: true } as never);
    pluginOf(raw, 'trimRows').trimRow(3);
    expect(grandSource(controller, grid)).toEqual([2, 0, 4]);

    raw.setSourceDataAtCell(0, 'region' as never, 'Africa');
    expect(controller.preview({ ...controller.getConfig(), rows: ['region'] }).rows.map(r => r.cells[0]))
      .toContain('Africa');
  });
});
