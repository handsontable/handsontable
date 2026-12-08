import Handsontable from '../../../base';
import { registerAllModules } from '../../../registry';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';
import type { HotInstance } from '../../../core/types';
import { computePivot, emptyConfig } from '../engine';
import type { CollapsibleHeader, PivotConfig } from '../engine';
import { generateSales } from '../engine/__tests__/fixtures';
import { NestedGridHost } from '../grid/nestedGridHost';
import { buildPivotViewModel } from '../grid/viewModel';

registerAllModules();

const { data, columns, fields } = generateSales({ rows: 200, seed: 1 });
const config: PivotConfig = {
  ...emptyConfig(),
  rows: ['region'],
  columns: ['orderDate#years'],
  values: [{ field: 'revenue', aggregation: 'sum' }],
  dateGroups: { orderDate: ['years', 'quarters', 'months'] },
};

/**
 * The parts of the CollapsibleColumns plugin of the nested grid the tests call.
 */
interface CollapsibleColumnsApi {
  collapseSection(coords: { row: number; col: number }): void;
  expandSection(coords: { row: number; col: number }): void;
}

/**
 * The part of the ColumnSorting plugin of the nested grid the tests call.
 */
interface ColumnSortingApi {
  getSortConfig(): unknown;
}

let raw: HotInstance;
let host: NestedGridHost | null = null;

/**
 * Builds a host on the shared source grid. The `afterEach` destroys it.
 *
 * @returns {NestedGridHost}
 */
function mount(): NestedGridHost {
  host = new NestedGridHost(raw, { onSortRequest: jest.fn(), emptyMessage: () => 'empty' });

  return host;
}

/**
 * Computes a config over the sales data and loads the result into a host.
 *
 * @param {NestedGridHost} target The host.
 * @param {PivotConfig} pivotConfig The pivot config.
 * @returns {ReturnType<typeof computePivot>}
 */
function load(target: NestedGridHost, pivotConfig: PivotConfig): ReturnType<typeof computePivot> {
  const result = computePivot(data, pivotConfig, fields);

  target.update(buildPivotViewModel(result, pivotConfig));

  return result;
}

/**
 * Returns the CollapsibleColumns plugin of a nested grid.
 *
 * @param {HotInstance} hot The nested grid.
 * @returns {CollapsibleColumnsApi}
 */
function collapsibleOf(hot: HotInstance): CollapsibleColumnsApi {
  return hot.getPlugin('collapsibleColumns') as unknown as CollapsibleColumnsApi;
}

// The source grid is only the anchor of the pivot view and nothing writes to it, so the file shares
// one; each test gets a new NestedGridHost, destroyed after it.
beforeAll(() => {
  const container = document.createElement('div');

  document.body.appendChild(container);
  raw = new Handsontable(container, {
    data, columns, licenseKey: TEST_LICENSE_KEY, injectCoreCss: false,
  } as never) as unknown as HotInstance;
});

afterAll(() => {
  raw.destroy();
  document.body.innerHTML = '';
});

afterEach(() => {
  host?.destroy();
  host = null;
});

describe('NestedGridHost', () => {
  it('sizes its row headers to the nested rows (indent, collapse button, and number)', () => {
    const grid = mount().getGrid();
    const autoRowHeaderSize = grid.getPlugin('autoRowHeaderSize') as unknown as { isEnabled(): boolean };

    // The default width clipped the row numbers of a four-level tree in horizon.
    expect(autoRowHeaderSize.isEnabled()).toBe(true);
  });

  it('keeps cells read-only without the dimmed read-only look', () => {
    const target = mount();
    const hot = target.getGrid();

    target.show();
    load(target, config);

    const meta = hot.getCellMeta(0, 1);

    // Selection, the header menu, and drill-through still work on these cells, so they must not look disabled.
    expect(meta.readOnly).toBe(true);
    expect(meta.readOnlyStyling).toBe(false);
    expect(hot.getCell(0, 1)?.classList.contains(meta.readOnlyCellClassName as string)).toBe(false);
    expect(hot.getCell(0, 1)?.getAttribute('aria-readonly')).toBe('true');
  });

  it.each([
    ['hidden', false],
    ['visible', true],
  ])('destroys a filled %s grid without errors or orphans', (_name, visible) => {
    const target = mount();

    if (visible) {
      target.show();
    }

    load(target, config);
    expect(target.isShown()).toBe(visible);
    expect(raw.getLayoutManager().getActiveGridReplacement()).toBe(visible ? 'pivot' : null);
    expect(raw.rootGridElement.querySelector('.ht-pivot-view')).not.toBeNull();
    expect(() => target.destroy()).not.toThrow();
    expect(document.querySelector('.ht-pivot-view')).toBeNull();
    expect(raw.getLayoutManager().getActiveGridReplacement()).toBeNull();
    expect(raw.rootGridElement.classList.contains('ht-grid-replaced')).toBe(false);
  });

  it('collapses an outer column group to its totals, and the field header to Grand total only', () => {
    const target = mount();
    const nested: PivotConfig = { ...config, columns: ['orderDate#years', 'orderDate#quarters'] };
    const hot = target.getGrid();
    const collapsible = collapsibleOf(hot);

    target.show();

    const result = load(target, nested);
    const visibleKeys = () => result.columnKeys.filter((_, col) => !hot.columnIndexMapper.isHidden(col));
    const [top, firstYear] = result.collapsibleColumns as [CollapsibleHeader, CollapsibleHeader];
    const without2022Leaves = result.columnKeys.filter(key => !/^sum:revenue@"2022" › "/.test(key));

    expect(visibleKeys()).toEqual(result.columnKeys);

    collapsible.collapseSection({ row: firstYear.row, col: firstYear.col });
    expect(visibleKeys()).toEqual(without2022Leaves);
    expect(visibleKeys()).toContain('sum:revenue@"2022" › total');

    collapsible.collapseSection({ row: top.row, col: top.col });
    expect(visibleKeys()).toEqual(['label', 'sum:revenue@grand']);

    collapsible.expandSection({ row: top.row, col: top.col });
    expect(visibleKeys()).toEqual(without2022Leaves);
  });

  it('keeps collapsed column groups across a reload with the same layout, and expands them on a new layout', () => {
    const target = mount();
    const nested: PivotConfig = { ...config, columns: ['orderDate#years', 'orderDate#quarters'] };
    const hot = target.getGrid();
    const visible = () => Array.from({ length: hot.countCols() }, (_, col) => col)
      .filter(col => !hot.columnIndexMapper.isHidden(col));

    target.show();

    const result = load(target, nested);
    const [top, firstYear] = result.collapsibleColumns as [CollapsibleHeader, CollapsibleHeader];

    collapsibleOf(hot).collapseSection({ row: firstYear.row, col: firstYear.col });

    const collapsed = visible();

    expect(collapsed.length).toBeLessThan(result.columnKeys.length);

    const sorted: PivotConfig = { ...nested, sort: { by: 'value', column: 'sum:revenue@grand', order: 'desc' } };

    load(target, sorted);
    expect(visible()).toEqual(collapsed);
    expect((hot.getPlugin('columnSorting') as unknown as ColumnSortingApi).getSortConfig())
      .toEqual([{ column: result.columnKeys.length - 1, sortOrder: 'desc' }]);

    collapsibleOf(hot).collapseSection({ row: top.row, col: top.col });
    load(target, nested);
    expect(visible()).toEqual([0, result.columnKeys.length - 1]);

    const wider: PivotConfig = { ...nested, values: [...nested.values, { field: 'units', aggregation: 'sum' }] };
    const widerResult = load(target, wider);

    expect(visible()).toHaveLength(widerResult.columnKeys.length);
  });
});
