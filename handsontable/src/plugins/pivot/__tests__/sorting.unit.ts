import type { HotInstance } from '../../../core/types';
import type { PivotConfig } from '../engine';
import { generateSales } from '../engine/__tests__/fixtures';
import type { PivotController } from '../controller/controller';
import { mountPivot } from './helpers/mount';

const LAYOUT: PivotConfig = {
  rows: ['region', 'country'],
  columns: ['orderDate#years'],
  values: [{ field: 'revenue', aggregation: 'sum' }],
  sort: null,
  dateGroups: { orderDate: ['years', 'quarters', 'months'] },
};

/**
 * The parts of the ColumnSorting plugin of the pivot view the tests call.
 */
interface ColumnSortingApi {
  sort(config: { column: number; sortOrder: string }): void;
  clearSort(): void;
  getSortConfig(): unknown;
}

/**
 * The parts of the Filters plugin of the source grid the tests call.
 */
interface FiltersApi {
  clearConditions(): void;
  filter(): void;
  exportConditions(): unknown[];
}

/**
 * A row of the pivot tree.
 */
interface TreeNode {
  label: string;
  __children?: TreeNode[];
  [key: string]: unknown;
}

let mounted: { raw: HotInstance; controller: PivotController; pivot: HotInstance };

/**
 * Returns the ColumnSorting plugin of the pivot view.
 *
 * @returns {ColumnSortingApi}
 */
function sorting(): ColumnSortingApi {
  return mounted.pivot.getPlugin('columnSorting') as unknown as ColumnSortingApi;
}

/**
 * Returns the physical column of a column key in the last result.
 *
 * @param {string} key The column key.
 * @returns {number}
 */
function columnOf(key: string): number {
  return mounted.controller.getLastResult()?.columnKeys.indexOf(key as never) as number;
}

// One grid for the file: building it is most of a test's cost. Each test starts from LAYOUT with no
// raw filters; `setConfig` with an equal config does nothing, so a test that only reads resets for free.
beforeAll(() => {
  const host = document.createElement('div');

  host.dataset.shared = '';
  document.body.appendChild(host);

  const { fields } = generateSales({ rows: 300, seed: 2 });
  const { raw, controller } = mountPivot(
    { pivot: { fields, ...LAYOUT, enabled: true } }, host, { rows: 300, seed: 2 },
  );

  mounted = { raw, controller, pivot: controller.getGrids().pivot };
});

beforeEach(() => {
  const filters = mounted.raw.getPlugin('filters') as unknown as FiltersApi;

  if (filters.exportConditions().length > 0) {
    filters.clearConditions();
    filters.filter();
  }

  mounted.controller.setConfig(LAYOUT);
});

afterAll(() => {
  mounted.raw.destroy();
  document.body.innerHTML = '';
});

describe('pivot header sorting', () => {
  it('a header click sorts by that column, sets the indicator, and does not permute rows itself', () => {
    const { controller } = mounted;
    const grandColumn = columnOf('sum:revenue@grand');

    sorting().sort({ column: grandColumn, sortOrder: 'desc' });

    expect(controller.getConfig().sort).toEqual({ by: 'value', column: 'sum:revenue@grand', order: 'desc' });
    expect(sorting().getSortConfig()).toEqual([{ column: grandColumn, sortOrder: 'desc' }]);

    // The pivot is a tree, so rows are ordered among siblings at every level, not globally.
    const assertSiblingsDescending = (nodes: TreeNode[]) => {
      const values = nodes.filter(r => r.label !== 'Grand total').map(r => r[`c${grandColumn}`] as number);

      expect([...values].sort((a, b) => b - a)).toEqual(values);
      nodes.forEach(node => node.__children && assertSiblingsDescending(node.__children));
    };
    const tree = controller.getLastResult()?.tree as unknown as TreeNode[];

    expect(tree.length).toBeGreaterThan(1);
    assertSiblingsDescending(tree);
  });

  it('sorts each copy of a repeated value on its own, with the indicator on the clicked copy', () => {
    const { controller } = mounted;
    const sum = { field: 'revenue', aggregation: 'sum' as const };

    controller.setConfig({ values: [sum, sum] });

    const second = columnOf('sum#2:revenue@grand');

    expect(controller.getConfig().values).toEqual([sum, sum]);
    expect(second).toBe(columnOf('sum:revenue@grand') + 1);
    sorting().sort({ column: second, sortOrder: 'asc' });
    expect(controller.getConfig().sort).toEqual({ by: 'value', column: 'sum#2:revenue@grand', order: 'asc' });
    expect(sorting().getSortConfig()).toEqual([{ column: second, sortOrder: 'asc' }]);
    expect(controller.getHeaderRole(-1, second)).toEqual({ kind: 'value', valueIndex: 1 });

    // Removing the sorted copy leaves one value: its number goes, and the sort clears.
    controller.setConfig({ values: [sum] });
    expect(controller.getConfig().sort).toBeNull();
  });

  it('a header click on Row labels sorts by label', () => {
    const { controller } = mounted;

    sorting().sort({ column: 0, sortOrder: 'asc' });
    expect(controller.getConfig().sort).toEqual({ by: 'label', order: 'asc' });
  });

  it('clearing the sort resets the table sort and the indicator', () => {
    const { controller, pivot } = mounted;

    sorting().sort({ column: 0, sortOrder: 'desc' });
    sorting().clearSort();
    expect(controller.getConfig().sort).toBeNull();
    expect((pivot.getSourceData() as unknown as TreeNode[]).map(r => r.label)[0]).toBe('Americas');
  });

  it('clears the indicator when the sorted column disappears after a filter', () => {
    const { raw, controller } = mounted;
    const col2022 = columnOf('sum:revenue@"2022"');

    sorting().sort({ column: col2022, sortOrder: 'desc' });
    expect(col2022).toBeGreaterThan(0);
    controller.setFieldFilter('orderDate#years', ['2023', '2024']);
    expect(raw.countRows()).toBeGreaterThan(0);

    expect(controller.getConfig().sort).toBeNull();
    expect(sorting().getSortConfig()).toEqual([]);
  });

  it.each([
    ['a year total', 'sum:revenue@"2023" › total'],
    ['a nested leaf', 'sum:revenue@"2023" › "Qtr2"'],
    ['Grand total', 'sum:revenue@grand'],
  ])('a header click on %s column sorts by it with nested columns', (_name, key) => {
    const { controller } = mounted;

    controller.setConfig({ columns: ['orderDate#years', 'orderDate#quarters'] });

    const column = columnOf(key);

    expect(column).toBeGreaterThan(0);
    sorting().sort({ column, sortOrder: 'desc' });
    expect(controller.getConfig().sort).toEqual({ by: 'value', column: key, order: 'desc' });
    expect(sorting().getSortConfig()).toEqual([{ column, sortOrder: 'desc' }]);

    const values = ((controller.getLastResult()?.tree ?? []) as unknown as TreeNode[])
      .filter(r => r.label !== 'Grand total')
      .map(r => (r[`c${column}`] as number | null) ?? -Infinity);

    expect([...values].sort((a, b) => b - a)).toEqual(values);
  });
});
