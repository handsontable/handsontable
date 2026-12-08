import type { PivotConfig } from '../engine';
import { generateSales } from '../engine/__tests__/fixtures';
import type { HotInstance } from '../../../core/types';
import type { PivotController } from '../controller/controller';
import { mountPivot } from './helpers/mount';

const YQM = ['years', 'quarters', 'months'] as const;
const LAYOUT: PivotConfig = {
  rows: ['region'], columns: [], values: [{ field: 'revenue', aggregation: 'sum' }], sort: null, dateGroups: {},
};

interface Mounted {
  raw: HotInstance;
  controller: PivotController;
  pivot: HotInstance;
}

interface LoosePlugin {
  [method: string]: (...args: unknown[]) => unknown;
}

type Node = { label: string; __children?: Node[] };

let mounted: Mounted;
const host = document.createElement('div');

host.dataset.shared = '';

/**
 * Returns the Filters plugin of `hot` with loose types.
 *
 * @param {HotInstance} hot The grid.
 * @returns {LoosePlugin}
 */
function filtersOf(hot: HotInstance): LoosePlugin {
  return hot.getPlugin('filters' as never) as unknown as LoosePlugin;
}

/**
 * The visual index of the `orderDate` column of `hot`.
 *
 * @param {HotInstance} hot The grid.
 * @returns {number}
 */
function dateColumn(hot: HotInstance): number {
  return hot.propToCol('orderDate') as number;
}

/**
 * The visible `orderDate` values of `hot`.
 *
 * @param {HotInstance} hot The grid.
 * @returns {string[]}
 */
function datesOf(hot: HotInstance): string[] {
  return hot.getDataAtCol(dateColumn(hot)) as string[];
}

const labels = (nodes: Node[]) => nodes.map(node => node.label);

// One grid for the file. Each test starts from LAYOUT (no grouping) with no raw filters.
beforeAll(() => {
  document.body.appendChild(host);

  const { fields } = generateSales({ rows: 1, seed: 2 });
  const { raw, controller } = mountPivot(
    { pivot: { fields, ...LAYOUT, enabled: true } }, host, { rows: 300, seed: 2 },
  );

  mounted = { raw, controller, pivot: controller.getGrids().pivot };
});

beforeEach(() => {
  mounted.controller.clearAllFilters();
  mounted.controller.setConfig(LAYOUT);
});

afterAll(() => {
  mounted.raw.destroy();
  host.remove();
});

describe('date grouping in the controller', () => {
  it('lists the added fields before their date field, coarse to fine', () => {
    const { controller } = mounted;

    controller.setConfig({ rows: ['orderDate'], dateGroups: { orderDate: [...YQM] } });

    const fields = controller.getFields();
    const at = fields.findIndex(f => f.key === 'orderDate');

    expect(fields.slice(at - 2, at + 1)).toMatchObject([
      {
        key: 'orderDate#years',
        label: 'Years (Order date)',
        kind: 'string',
        group: { field: 'orderDate', unit: 'years', locale: 'en-US' },
      },
      {
        key: 'orderDate#quarters',
        label: 'Quarters (Order date)',
        kind: 'string',
        group: { field: 'orderDate', unit: 'quarters', locale: 'en-US' },
      },
      {
        key: 'orderDate',
        label: 'Months (Order date)',
        kind: 'date',
        group: { field: 'orderDate', unit: 'months', locale: 'en-US', dateLabel: 'Order date' },
      },
    ]);
  });

  it('picks the automatic units from the span of the dates', () => {
    expect(mounted.controller.autoDateUnits('orderDate')).toEqual([...YQM]);
    expect(mounted.controller.autoDateUnits('region')).toEqual([]);
  });

  it('groups a placed date at its place and shows Years › Quarters › Months', () => {
    const { controller } = mounted;

    controller.setConfig({ rows: ['orderDate', 'region'] });
    controller.setDateGroup('orderDate', [...YQM]);

    expect(controller.getConfig().rows).toEqual(['orderDate#years', 'orderDate#quarters', 'orderDate', 'region']);

    const tree = controller.getLastResult()?.tree as unknown as Node[];

    expect(labels(tree)).toEqual(['2022', '2023', '2024', 'Grand total']);
    expect(labels(tree[0]?.__children ?? [])).toEqual(['Qtr1', 'Qtr2', 'Qtr3', 'Qtr4']);
    expect(labels(tree[0]?.__children?.[0]?.__children ?? [])).toEqual(['Jan', 'Feb', 'Mar']);
  });

  it('unchecking the finest unit moves the date key to the next unit; Ungroup leaves raw dates', () => {
    const { controller } = mounted;

    controller.setConfig({
      rows: ['orderDate#years', 'orderDate#quarters', 'orderDate'], dateGroups: { orderDate: [...YQM] },
    });
    controller.setDateGroup('orderDate', ['years', 'quarters']);
    expect(controller.getConfig().rows).toEqual(['orderDate#years', 'orderDate']);
    expect(controller.getFields().some(f => f.key === 'orderDate#quarters')).toBe(false);

    controller.setDateGroup('orderDate', null);
    expect(controller.getConfig().rows).toEqual(['orderDate']);
    expect(controller.getConfig().dateGroups).toBeUndefined();
    expect(controller.getFieldValues('orderDate').values[0]).toMatch(/^2022-01-\d\d$/);
  });

  it('filters Years and Quarters together on the one date column, each reading its own labels', () => {
    const { controller, raw } = mounted;

    controller.setConfig({
      rows: ['orderDate#years', 'orderDate#quarters'], dateGroups: { orderDate: ['years', 'quarters', 'months'] },
    });
    controller.setFieldFilter('orderDate#years', ['2023']);
    controller.setFieldFilter('orderDate#quarters', ['Qtr1', 'Qtr4']);

    expect(controller.getFieldFilter('orderDate#years')).toEqual({ kind: 'values', keep: ['2023'] });
    expect(controller.getFieldFilter('orderDate#quarters')).toEqual({ kind: 'values', keep: ['Qtr1', 'Qtr4'] });
    expect(controller.getFieldFilter('orderDate')).toBeNull();
    expect(controller.getFilteredFields().map(f => f.field)).toEqual(['orderDate#years', 'orderDate#quarters']);

    const dates = datesOf(raw);

    expect(dates.length).toBeGreaterThan(0);
    expect(dates.every(d => d.startsWith('2023-') && ['01', '02', '03', '10', '11', '12'].includes(d.slice(5, 7))))
      .toBe(true);

    // Widening one field keeps the other's filter.
    controller.setFieldFilter('orderDate#years', null);
    expect(controller.getFieldFilter('orderDate#quarters')).toEqual({ kind: 'values', keep: ['Qtr1', 'Qtr4'] });
    expect(new Set(datesOf(raw).map(d => d.slice(0, 4)))).toEqual(new Set(['2022', '2023', '2024']));

    // Ungroup takes the added fields' filters with them.
    controller.setDateGroup('orderDate', null);
    expect(filtersOf(raw).exportConditions()).toEqual([]);
  });

  it('keeps a filter on the date field itself, as raw dates, through Ungroup', () => {
    const { controller, raw } = mounted;

    controller.setConfig({ rows: ['orderDate'], dateGroups: { orderDate: ['years', 'months'] } });
    controller.setFieldFilter('orderDate', ['Jan']);
    controller.setDateGroup('orderDate', null);

    const dates = datesOf(raw);

    expect(dates.length).toBeGreaterThan(0);
    expect(dates.every(d => d.slice(5, 7) === '01')).toBe(true);
    expect(controller.getFieldFilter('orderDate')?.kind).toBe('values');
  });

  it('drills a grouped cell through to the rows of that quarter', () => {
    const { controller, pivot } = mounted;

    controller.setConfig({
      rows: ['orderDate#years', 'orderDate#quarters'], columns: [], dateGroups: { orderDate: [...YQM] },
    });

    // Row 1 is 2022 › Qtr1 (row 0 is 2022).
    const source = controller.getCellSource(1, 1);
    const dates = (source?.physicalRows ?? [])
      .map(row => mounted.raw.getSourceDataAtRow(row) as unknown as { orderDate: string });

    expect(pivot.getDataAtCell(1, 0)).toBe('Qtr1');
    expect(source?.title).toContain('2022 › Qtr1');
    expect(source?.fields).toEqual(['orderDate', 'revenue']);
    expect(dates.length).toBeGreaterThan(0);
    expect(dates.every(d => d.orderDate >= '2022-01-01' && d.orderDate <= '2022-03-31')).toBe(true);
  });
});

describe('a grouped date whose fields all leave the zones', () => {
  const placed = ['orderDate#years', 'orderDate#quarters', 'orderDate'];

  it('is ungrouped in the same change', () => {
    const { controller } = mounted;

    controller.setConfig({ rows: ['region', ...placed], dateGroups: { orderDate: [...YQM] } });
    controller.setConfig({ rows: ['region'] });

    expect(controller.getConfig().dateGroups).toBeUndefined();
    expect(controller.getFields().some(f => f.key === 'orderDate#years')).toBe(false);
  });

  it('stays grouped while one of its fields is placed', () => {
    const { controller } = mounted;

    controller.setConfig({ rows: placed, dateGroups: { orderDate: [...YQM] } });
    controller.setConfig({ rows: [], columns: ['orderDate#quarters'] });

    expect(controller.getConfig().dateGroups).toEqual({ orderDate: [...YQM] });
  });

  it('stays grouped with a value on an added field, not with one on the date (raw dates)', () => {
    const { controller } = mounted;

    controller.setConfig({ rows: placed, dateGroups: { orderDate: [...YQM] } });
    controller.setConfig({ rows: ['region'], values: [{ field: 'orderDate#years', aggregation: 'count' }] });
    expect(controller.getConfig().dateGroups).toEqual({ orderDate: [...YQM] });

    controller.setConfig({ values: [{ field: 'orderDate', aggregation: 'max' }] });
    expect(controller.getConfig().dateGroups).toBeUndefined();
    expect(controller.getConfig().values).toEqual([{ field: 'orderDate', aggregation: 'max' }]);
  });

  it('stays grouped while one of its fields is filtered', () => {
    const { controller } = mounted;

    controller.setConfig({ rows: placed, dateGroups: { orderDate: [...YQM] } });
    controller.setFieldFilter('orderDate#years', ['2023']);
    controller.setConfig({ rows: ['region'] });

    expect(controller.getConfig().dateGroups).toEqual({ orderDate: [...YQM] });
    expect(controller.getFieldFilter('orderDate#years')).toEqual({ kind: 'values', keep: ['2023'] });
  });

  it('stays grouped with a raw filter on the date column', () => {
    const { controller, raw } = mounted;

    controller.setConfig({ rows: placed, dateGroups: { orderDate: [...YQM] } });
    filtersOf(raw).addCondition(dateColumn(raw), 'not_empty', []);
    filtersOf(raw).filter();
    controller.setConfig({ rows: ['region'] });

    expect(controller.getConfig().dateGroups).toEqual({ orderDate: [...YQM] });
  });
});

describe('blank dates of a grouped date field', () => {
  const data = () => [
    { region: 'North', orderDate: '2023-05-02', revenue: 1 },
    { region: 'North', orderDate: null, revenue: 2 },
    { region: 'South', orderDate: '2022-01-03', revenue: 4 },
    { region: 'South', orderDate: 'n/a', revenue: 8 },
    { region: 'South', orderDate: '2024-11-30', revenue: 16 },
  ];
  const fields = [
    { key: 'region', label: 'Region', kind: 'string' as const },
    { key: 'orderDate', label: 'Order date', kind: 'date' as const },
    { key: 'revenue', label: 'Revenue', kind: 'number' as const },
  ];
  const blankHost = document.createElement('div');
  let grid: Mounted;

  blankHost.dataset.shared = '';

  /**
   * Mounts a grid over `data()`, with no `columns` setting. Its own grid: the shared one has no blank
   * dates. Tests that change the data mount their own.
   *
   * @returns {Mounted}
   */
  function mount(): Mounted {
    const { raw, controller } = mountPivot({
      data: data(), columns: undefined, pivot: { fields, ...LAYOUT, enabled: true },
    }, blankHost);

    return { raw, controller, pivot: controller.getGrids().pivot };
  }

  beforeAll(() => {
    document.body.appendChild(blankHost);
    grid = mount();
  });

  beforeEach(() => {
    grid.controller.clearAllFilters();
    grid.controller.setConfig({
      ...LAYOUT, rows: ['orderDate#years', 'orderDate'], dateGroups: { orderDate: ['years', 'months'] },
    });
  });

  afterAll(() => {
    grid.raw.destroy();
    blankHost.remove();
  });

  it('puts them first in one item labeled "<" and the earliest date, Z–A last', () => {
    const { controller } = grid;
    const tree = controller.getLastResult()?.tree as unknown as (Node & { c1: number })[];

    expect(tree.map(row => [row.label, row.c1]))
      .toEqual([['<1/3/2022', 10], ['2022', 4], ['2023', 1], ['2024', 16], ['Grand total', 31]]);
    expect(labels(tree[0]?.__children ?? [])).toEqual(['<1/3/2022']);
    expect(controller.getFieldValues('orderDate#years').values).toEqual(['<1/3/2022', '2022', '2023', '2024']);
    expect(controller.getFieldValues('orderDate').values).toEqual(['<1/3/2022', 'Jan', 'May', 'Nov']);

    controller.setConfig({ sort: { by: 'label', order: 'desc' } });
    expect(labels(controller.getLastResult()?.tree as unknown as Node[]))
      .toEqual(['2024', '2023', '2022', '<1/3/2022', 'Grand total']);
  });

  it('filters the item to the blank and unreadable raw dates, and back', () => {
    const { controller, raw } = grid;

    controller.setFieldFilter('orderDate#years', ['<1/3/2022']);

    expect(datesOf(raw)).toEqual([null, 'n/a']);
    expect(controller.getFieldFilter('orderDate#years')).toEqual({ kind: 'values', keep: ['<1/3/2022'] });

    controller.setFieldFilter('orderDate#years', ['2022', '2023', '2024']);
    expect(datesOf(raw)).toEqual(['2023-05-02', '2022-01-03', '2024-11-30']);
    // The label still names the earliest date of every row, filtered or not.
    expect(controller.getFieldValues('orderDate#years').values[0]).toBe('<1/3/2022');
  });

  it('drills the item through to the blank-date rows', () => {
    const source = grid.controller.getCellSource(0, 1);

    expect(source?.title).toContain('<1/3/2022');
    expect(source?.physicalRows).toEqual([1, 3]);
  });

  it('follows the earliest date when the data changes, and shows no item without blanks', () => {
    const own = mount();

    try {
      own.controller.setConfig({ rows: ['orderDate#years'], dateGroups: { orderDate: ['years', 'months'] } });
      own.raw.setDataAtRowProp(2, 'orderDate', '2022-02-15');
      expect(own.controller.getFieldValues('orderDate#years').values[0]).toBe('<2/15/2022');

      own.raw.setDataAtRowProp([[1, 'orderDate', '2023-01-01'], [3, 'orderDate', '2023-01-02']] as never);
      expect(own.controller.getFieldValues('orderDate#years').values).toEqual(['2022', '2023', '2024']);
    } finally {
      own.raw.destroy();
    }
  });
});

describe('date field filters over a grouping change', () => {
  const dates = () => datesOf(mounted.raw);
  const grouped = (rows: string[]) => mounted.controller.setConfig({ rows, dateGroups: { orderDate: [...YQM] } });

  it('carries a Quarters filter to the date key when Quarters becomes the finest unit', () => {
    const { controller } = mounted;

    grouped(['orderDate#years', 'orderDate#quarters', 'orderDate']);
    controller.setFieldFilter('orderDate#quarters', ['Qtr1']);
    controller.setDateGroup('orderDate', ['years', 'quarters']);

    expect(controller.getFieldFilter('orderDate')).toEqual({ kind: 'values', keep: ['Qtr1'] });
    expect(controller.getFilteredFields()).toEqual([{ field: 'orderDate', summary: '1 of 4' }]);
    expect(dates().every(d => ['01', '02', '03'].includes(d.slice(5, 7)))).toBe(true);
  });

  it('carries a Months filter to the Months field when Days is checked', () => {
    const { controller } = mounted;

    grouped(['orderDate#years', 'orderDate#quarters', 'orderDate']);
    controller.setFieldFilter('orderDate', ['Jan']);
    controller.setDateGroup('orderDate', [...YQM, 'days']);

    expect(controller.getFieldFilter('orderDate#months')).toEqual({ kind: 'values', keep: ['Jan'] });
    expect(controller.getFieldFilter('orderDate')).toBeNull();
    expect(controller.getFilteredFields()).toEqual([{ field: 'orderDate#months', summary: '1 of 12' }]);
    expect(dates().every(d => d.slice(5, 7) === '01')).toBe(true);
  });

  it('takes the filter of an unchecked unit with it', () => {
    const { controller, raw } = mounted;

    grouped(['orderDate#years', 'orderDate#quarters', 'orderDate']);
    controller.setFieldFilter('orderDate', ['Jan']);
    controller.setDateGroup('orderDate', ['years', 'quarters']);

    expect(controller.getFilteredFields()).toEqual([]);
    expect(filtersOf(raw).exportConditions()).toEqual([]);
  });

  it('turns the date field filter into a plain raw filter on Ungroup', () => {
    const { controller } = mounted;

    grouped(['orderDate#years', 'orderDate#quarters', 'orderDate']);
    controller.setFieldFilter('orderDate#years', ['2023']);
    controller.setFieldFilter('orderDate', ['Jan']);
    controller.setDateGroup('orderDate', null);

    const kept = dates();

    expect(kept.length).toBeGreaterThan(0);
    expect(kept.every(d => d.slice(5, 7) === '01')).toBe(true);
    expect(new Set(kept.map(d => d.slice(0, 4))).size).toBeGreaterThan(1);
    expect(controller.getFilteredFields().map(f => f.field)).toEqual(['orderDate']);

    const filter = controller.getFieldFilter('orderDate');

    expect(filter?.kind === 'values' && filter.keep.every(label => label.slice(5, 7) === '01')).toBe(true);
  });

  it('never reads raw dates as unit labels they do not match exactly', () => {
    const { controller, raw } = mounted;
    const column = controller.getGrids().raw.getSourceDataAtCol(dateColumn(raw)) as string[];
    const january = [...new Set(column.filter(d => d.startsWith('2023-01')))];

    controller.setConfig({ rows: ['orderDate#years', 'orderDate'], dateGroups: { orderDate: ['years', 'quarters'] } });
    filtersOf(raw).addCondition(dateColumn(raw), 'by_value', [january]);
    filtersOf(raw).filter();

    expect(controller.getFieldFilter('orderDate')).toMatchObject({ kind: 'condition' });
    expect(controller.getFilteredFields().map(f => f.field)).toEqual(['orderDate']);
  });

  it('keeps a condition filter on the date column when a unit field is filtered', () => {
    const { controller, raw } = mounted;
    const filters = filtersOf(raw);

    grouped(['orderDate#years', 'orderDate#quarters', 'orderDate']);
    filters.addCondition(dateColumn(raw), 'date_after', ['2023-06-01']);
    filters.filter();
    controller.setFieldFilter('orderDate#years', ['2023']);

    const kept = dates();

    expect(kept.length).toBeGreaterThan(0);
    expect(kept.every(d => d > '2023-06-01' && d.startsWith('2023-'))).toBe(true);
    expect(controller.getFieldFilter('orderDate#years')).toEqual({ kind: 'values', keep: ['2023'] });
    expect(controller.getFieldFilter('orderDate')).toMatchObject({ kind: 'condition' });
    expect(controller.getFilteredFields().map(f => f.field)).toEqual(['orderDate#years', 'orderDate']);

    // Clearing the unit filter leaves the condition.
    controller.setFieldFilter('orderDate#years', null);
    expect(dates().every(d => d > '2023-06-01')).toBe(true);
    expect(new Set(dates().map(d => d.slice(0, 4)))).toEqual(new Set(['2023', '2024']));
  });

  it('recomputes once per grouping change and announces the config before the filters', () => {
    const { controller, pivot } = mounted;
    const events: string[] = [];
    const onConfig = () => events.push('config');
    const onFilter = () => events.push('filter');
    let loads = 0;
    const onLoad = () => {
      loads += 1;
    };

    grouped(['orderDate#years', 'orderDate#quarters', 'orderDate']);
    controller.setFieldFilter('orderDate#quarters', ['Qtr1']);
    controller.on('configChange', onConfig);
    controller.on('filterChange', onFilter);
    pivot.addHook('afterLoadData', onLoad);

    try {
      controller.setDateGroup('orderDate', ['years', 'months']);

      expect(events).toEqual(['config', 'filter']);
      expect(loads).toBe(1);
    } finally {
      controller.off('configChange', onConfig);
      controller.off('filterChange', onFilter);
      pivot.removeHook('afterLoadData', onLoad);
    }
  });

  it('announces a filter that moved to another field even when the raw filter stays the same', () => {
    const { controller } = mounted;
    const events: string[] = [];
    const onConfig = () => events.push('config');
    const onFilter = () => events.push('filter');

    grouped(['orderDate#years', 'orderDate#quarters', 'orderDate']);
    controller.setFieldFilter('orderDate#quarters', ['Qtr1']);
    controller.on('configChange', onConfig);
    controller.on('filterChange', onFilter);

    try {
      // Quarters becomes the finest unit: same raw dates, now the date field's filter.
      controller.setDateGroup('orderDate', ['years', 'quarters']);
      expect(events).toEqual(['config', 'filter']);

      // Ungroup: same raw dates, now a plain raw filter.
      events.length = 0;
      controller.setDateGroup('orderDate', null);
      expect(events).toEqual(['config', 'filter']);
      expect(controller.getFilteredFields().map(f => f.field)).toEqual(['orderDate']);
    } finally {
      controller.off('configChange', onConfig);
      controller.off('filterChange', onFilter);
    }
  });
});
