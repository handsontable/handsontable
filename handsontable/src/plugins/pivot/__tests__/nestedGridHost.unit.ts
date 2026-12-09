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

describe('NestedGridHost and the box of the source grid', () => {
  let inlineStyle: string | null;

  beforeEach(() => {
    inlineStyle = raw.rootElement.getAttribute('style');
  });

  afterEach(() => {
    // The host goes first, so the render below finds no listener of a destroyed host.
    host?.destroy();
    host = null;

    if (inlineStyle === null) {
      raw.rootElement.removeAttribute('style');
    } else {
      raw.rootElement.setAttribute('style', inlineStyle);
    }
  });

  /**
   * Returns the size settings of a nested grid.
   *
   * @param {HotInstance} grid The nested grid.
   * @returns {{ width: unknown, height: unknown }}
   */
  function sizeOf(grid: HotInstance): { width: unknown; height: unknown } {
    const { width, height } = grid.getSettings() as unknown as Record<string, unknown>;

    return { width, height };
  }

  it('follows the inline size core writes on the source root when the source grid renders', () => {
    const target = mount();
    const grid = target.getGrid();

    raw.rootElement.style.width = '600px';
    raw.rootElement.style.height = '400px';
    target.show();

    expect(sizeOf(grid)).toEqual({ width: '600px', height: '400px' });

    // What core does when a layout slot resizes: a new inline size, then a render of the source grid.
    raw.rootElement.style.width = '320px';
    raw.rootElement.style.height = '360px';
    raw.render();

    expect(sizeOf(grid)).toEqual({ width: '320px', height: '360px' });
  });

  it('does not touch the nested grid when the source grid renders with the same size', () => {
    const target = mount();
    const grid = target.getGrid();

    raw.rootElement.style.height = '400px';
    target.show();

    const updateSettings = jest.spyOn(grid, 'updateSettings');

    raw.render();

    expect(updateSettings).not.toHaveBeenCalled();
    updateSettings.mockRestore();
  });

  it('leaves the size alone while the view is hidden, and reads it on the next show', () => {
    const target = mount();
    const grid = target.getGrid();

    raw.rootElement.style.height = '400px';
    target.show();
    target.hide();
    raw.rootElement.style.height = '250px';
    raw.render();

    expect(sizeOf(grid).height).toBe('400px');

    target.show();

    expect(sizeOf(grid).height).toBe('250px');
  });

  it('stops listening to the source grid on destroy', () => {
    const target = mount();
    const grid = target.getGrid();

    target.show();

    const updateSettings = jest.spyOn(grid, 'updateSettings');

    target.destroy();
    host = null;
    raw.rootElement.style.height = '123px';

    expect(() => raw.render()).not.toThrow();
    expect(updateSettings).not.toHaveBeenCalled();
  });
});

describe('NestedGridHost and the theme of the source grid', () => {
  it('puts the theme class and the scope class of the theme engine on the nested root', () => {
    const target = mount();
    const grid = target.getGrid();
    const themeName = raw.getCurrentThemeName() as string;
    const scopeClassName = raw.themeManager?.scopeClassName as string;

    expect(themeName).toMatch(/^ht-theme-/);
    expect(scopeClassName).toMatch(/^ht-scope-/);

    target.useTheme(themeName);

    expect(grid.rootElement.classList.contains(themeName)).toBe(true);
    expect(grid.rootElement.classList.contains(scopeClassName)).toBe(true);
    expect(grid.getCurrentThemeName()).toBe(themeName);
  });

  it('clears the row sizes the nested grid measured under the previous color scheme and density', () => {
    const target = mount();
    const grid = target.getGrid();
    const useTheme = jest.spyOn(grid, 'useTheme');

    target.useTheme(raw.getCurrentThemeName());

    // The same name: only `useTheme()` drops the cached row height of the nested grid.
    expect(useTheme).toHaveBeenCalledWith(raw.getCurrentThemeName());
    useTheme.mockRestore();
  });

  it('does nothing before the nested grid exists', () => {
    expect(() => mount().useTheme('ht-theme-main')).not.toThrow();
  });
});
