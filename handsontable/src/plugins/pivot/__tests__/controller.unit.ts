import { PivotController, type FiltersPort, type PivotView } from '../controller/controller';
import { BLANK, defaultTotals, type FieldDescriptor, type PivotResult, type ValueSpec } from '../engine';

const fields: FieldDescriptor[] = [
  { key: 'region', label: 'Region', kind: 'string' },
  { key: 'revenue', label: 'Revenue', kind: 'number' },
];
const rows = [{ region: 'A', revenue: 1 }, { region: 'B', revenue: 2 }];

/**
 * A fake raw grid over `data`: only what the controller reads.
 */
function fakeRaw(data: Record<string, unknown>[] = rows) {
  return {
    countRows: () => data.length,
    countSourceRows: () => data.length,
    toPhysicalRow: (r: number) => r,
    getSourceData: () => data.map(row => ({ ...row })),
  } as never;
}

/**
 * A pivot view that records nothing but its calls.
 */
function fakeView(): PivotView {
  return { show: jest.fn(), setVisible: jest.fn(), getGrid: () => ({}) as never };
}

/**
 * A filters port without any filter.
 */
function fakeFilters(): FiltersPort {
  return {
    getFilteredFields: () => [],
    openFilter: jest.fn(),
    clearFilter: jest.fn(),
    clearAllFilters: jest.fn(),
    getFieldFilter: () => null,
    setFieldFilter: jest.fn(),
    getColumnValues: () => [],
    setFieldValues: jest.fn(),
  };
}

/**
 * A controller over the two-row fake grid, with the results its view was shown.
 */
function setup() {
  const shown: PivotResult[] = [];
  const view: PivotView = {
    show: jest.fn((result: PivotResult) => { shown.push(result); }),
    setVisible: jest.fn(),
    getGrid: () => ({}) as never,
  };
  const controller = new PivotController({ raw: fakeRaw(), fields, view, filters: fakeFilters() });

  return { controller, view, shown };
}

describe('PivotController', () => {
  it('emits commandsChange when a command is added or removed, and passes run options through', () => {
    const { controller } = setup();
    const changes = jest.fn();
    const run = jest.fn();

    controller.on('commandsChange', changes);

    const remove = controller.addCommand({ key: 'summarize', label: 'Summarize your data', start: true, run });

    expect(changes).toHaveBeenCalledTimes(1);
    expect(controller.getCommands()[0]?.start).toBe(true);

    const focusAfterFinish = () => {};

    controller.getCommands()[0]?.run({ focusAfterFinish });
    expect(run).toHaveBeenCalledWith({ focusAfterFinish });
    remove();
    remove();
    expect(changes).toHaveBeenCalledTimes(2);
  });

  it('ignores a stray `source` in the pivot settings: it never reaches the config', () => {
    const { controller } = setup();
    // `Pivot` passes every `pivot` setting but the option keys as the initial config.
    const initial = new PivotController({
      raw: fakeRaw(),
      fields,
      view: fakeView(),
      filters: fakeFilters(),
      initialConfig: { rows: ['region'], source: { rows: [0] } } as never,
    });

    controller.setConfig({ rows: ['region'], source: { rows: [0] } } as never);
    expect(Object.keys(controller.getConfig())).not.toContain('source');
    expect(initial.getConfig().rows).toEqual(['region']);
    expect(Object.keys(initial.getConfig())).not.toContain('source');
  });

  it('keeps the commands UIs add (a menu lists them), in order, until their remover runs', () => {
    const { controller } = setup();
    const run = jest.fn();
    const removeA = controller.addCommand({ key: 'a', label: 'A…', run });
    const removeB = controller.addCommand({ key: 'b', label: 'B', run: () => {} });

    expect(controller.getCommands().map(c => c.label)).toEqual(['A…', 'B']);
    controller.getCommands()[0]?.run();
    expect(run).toHaveBeenCalledTimes(1);
    removeA();
    removeA();
    expect(controller.getCommands().map(c => c.key)).toEqual(['b']);
    removeB();
    expect(controller.getCommands()).toEqual([]);
  });

  it('does not compute while the pivot is off', () => {
    const { controller, view } = setup();

    controller.setConfig({ rows: ['region'] });
    expect(view.show).not.toHaveBeenCalled();
  });

  it('computes on enable, and on every config change while on', () => {
    const { controller, shown } = setup();
    const toggles: boolean[] = [];

    controller.on('toggle', on => toggles.push(on));
    controller.setConfig({ rows: ['region'], values: [{ field: 'revenue', aggregation: 'sum' }] });
    controller.enablePivot();
    expect(shown).toHaveLength(1);
    controller.setConfig({ values: [{ field: 'revenue', aggregation: 'max' }] });
    expect(shown).toHaveLength(2);
    expect(toggles).toEqual([true]);
  });

  it('recomputes on re-enable only when dirty', () => {
    const { controller, shown } = setup();

    controller.setConfig({ rows: ['region'] });
    controller.enablePivot();
    controller.disablePivot();
    controller.enablePivot();
    expect(shown).toHaveLength(1);
    controller.disablePivot();
    controller.markDirty();
    controller.enablePivot();
    expect(shown).toHaveLength(2);
  });

  it('applies initialConfig silently', () => {
    const seen = jest.fn();
    const onConfigChange = jest.fn();
    const controller = new PivotController({
      raw: fakeRaw(),
      fields,
      view: fakeView(),
      filters: fakeFilters(),
      initialConfig: { rows: ['region'] },
      onConfigChange,
    });

    controller.on('configChange', seen);
    expect(controller.getConfig().rows).toEqual(['region']);
    expect(seen).not.toHaveBeenCalled();
    expect(onConfigChange).not.toHaveBeenCalled();
  });

  it('emits configChange with the normalized config', () => {
    const { controller } = setup();
    const seen = jest.fn();

    controller.on('configChange', seen);
    controller.setConfig({ rows: ['region', 'region'] });
    expect(seen).toHaveBeenCalledWith(expect.objectContaining({ rows: ['region'] }));
  });

  it('ignores a config change that normalizes to the current config', () => {
    const { controller, shown } = setup();
    const seen = jest.fn();
    const warn = jest.spyOn(console, 'warn').mockImplementationOnce(() => {});

    try {
      controller.setConfig({ rows: ['region'] });
      controller.enablePivot();
      controller.on('configChange', seen);
      controller.setConfig({ rows: ['region', 'region'] });
      controller.setConfig({ columns: ['nope'] });
      expect(shown).toHaveLength(1);
      expect(seen).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });

  it('reset clears rows, columns, values, sort, and totals', () => {
    const { controller } = setup();

    controller.setConfig({
      rows: ['region'],
      values: [{ field: 'revenue', aggregation: 'sum' }],
      totals: { ...defaultTotals(), grandRow: 'off' },
    });
    controller.reset();
    expect(controller.getConfig()).toEqual({ rows: [], columns: [], values: [], sort: null });
  });

  it('applies sort fallbacks after a recompute', () => {
    const { controller } = setup();

    controller.setConfig({
      rows: ['region'],
      values: [{ field: 'revenue', aggregation: 'sum' }],
      sort: { by: 'value', column: 'sum:revenue@2020', order: 'desc' },
    });
    controller.enablePivot();
    expect(controller.getConfig().sort).toBeNull();
  });

  it('emits filterChange and recomputes when on', () => {
    const { controller, shown } = setup();
    const seen = jest.fn();

    controller.on('filterChange', seen);
    controller.setConfig({ rows: ['region'] });
    controller.enablePivot();
    controller.handleFilterChange();
    expect(seen).toHaveBeenCalledTimes(1);
    expect(shown).toHaveLength(2);
  });

  it('emits configChange and onConfigChange when enablePivot applies sort fallback', () => {
    const onConfigChange = jest.fn();
    const controller = new PivotController({
      raw: fakeRaw(), fields, view: fakeView(), filters: fakeFilters(), onConfigChange,
    });

    controller.setConfig({
      rows: ['region'],
      values: [{ field: 'revenue', aggregation: 'sum' }],
      sort: { by: 'value', column: 'sum:revenue@2020', order: 'desc' },
    });

    const configChangeSpy = jest.fn();

    controller.on('configChange', configChangeSpy);
    onConfigChange.mockClear();

    controller.enablePivot();

    expect(configChangeSpy).toHaveBeenCalledTimes(1);
    expect(configChangeSpy).toHaveBeenCalledWith(expect.objectContaining({ sort: null }));
    expect(onConfigChange).toHaveBeenCalledTimes(1);
  });

  it('handleFilterChange while off marks dirty and recomputes on re-enable', () => {
    const { controller, shown } = setup();

    controller.setConfig({ rows: ['region'] });
    controller.enablePivot();
    controller.disablePivot();
    controller.handleFilterChange();
    controller.enablePivot();
    expect(shown).toHaveLength(2);
  });

  it('exposes the last column keys', () => {
    const { controller } = setup();

    expect(controller.getColumnKeys()).toEqual([]);
    controller.setConfig({ rows: ['region'], values: [{ field: 'revenue', aggregation: 'sum' }] });
    controller.enablePivot();
    expect(controller.getColumnKeys()).toEqual(['label', 'sum:revenue@grand']);
  });

  describe('default config on load', () => {
    const defaults = { rows: ['region'], values: [{ field: 'revenue', aggregation: 'sum' as const }] };

    /**
     * A controller over the two-row fake grid with extra deps (`defaults`).
     */
    function withDefaults(extra: object = {}) {
      return new PivotController({ raw: fakeRaw(), fields, view: fakeView(), filters: fakeFilters(), ...extra });
    }

    it('seeds from deps.defaults on an empty config', () => {
      const controller = withDefaults({ defaults });

      controller.seedDefaults();
      expect(controller.getConfig()).toMatchObject(defaults);
    });

    it('seeds from the heuristic when no defaults are given', () => {
      const controller = withDefaults();

      controller.seedDefaults();
      expect(controller.getConfig().rows).toEqual(['region']);
    });

    it('leaves a non-empty config untouched', () => {
      const controller = withDefaults({ defaults });

      controller.setConfig({ rows: ['region'] });
      controller.seedDefaults();
      expect(controller.getConfig().values).toEqual([]);
    });

    it('does not seed when the pivot is turned on', () => {
      const controller = withDefaults({ defaults });

      controller.enablePivot();
      expect(controller.getConfig().rows).toEqual([]);
    });

    it('keeps a reset config empty across off and on', () => {
      const controller = withDefaults({ defaults });

      controller.seedDefaults();
      controller.enablePivot();
      controller.reset();
      controller.disablePivot();
      controller.enablePivot();
      expect(controller.getConfig()).toMatchObject({ rows: [], columns: [], values: [] });
    });

    it('does not seed with defaults: false', () => {
      const controller = withDefaults({ defaults: false });
      const listener = jest.fn();

      controller.on('configChange', listener);
      controller.seedDefaults();
      expect(controller.getConfig()).toMatchObject({ rows: [], columns: [], values: [] });
      expect(listener).not.toHaveBeenCalled();
    });

    it('emits configChange when it seeds', () => {
      const controller = withDefaults({ defaults });
      const listener = jest.fn();

      controller.on('configChange', listener);
      controller.seedDefaults();
      expect(listener).toHaveBeenCalledTimes(1);
    });
  });

  describe('column group count', () => {
    const wideFields: FieldDescriptor[] = [
      ...fields,
      { key: 'day', label: 'Day', kind: 'string' },
      { key: 'year', label: 'Year', kind: 'number' },
      { key: 'week', label: 'Week', kind: 'number' },
    ];
    const wideRows = () => Array.from({ length: 60 }, (_, i) => ({
      region: i % 2 ? 'A' : 'B', revenue: i, day: `d${i}`, year: 2020 + (i % 3), week: i % 20,
    }));

    /**
     * A controller over 60 rows with wide fields (60 days, 3 years, 20 weeks).
     */
    function wide(extra: object = {}, data = wideRows()) {
      const view = fakeView();
      const controller = new PivotController({
        raw: fakeRaw(data), fields: wideFields, view, filters: fakeFilters(), ...extra,
      });

      return { controller, data, view };
    }

    let warn: jest.SpyInstance;

    beforeEach(() => {
      warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    });

    afterEach(() => {
      warn.mockRestore();
    });

    it('reports the number of leaf column groups that columns would produce, capped at 51', () => {
      const { controller } = wide();

      expect(controller.getColumnGroupCount([])).toBe(0);
      expect(controller.getColumnGroupCount(['year'])).toBe(3);
      expect(controller.getColumnGroupCount(['year', 'region'])).toBe(6);
      expect(controller.getColumnGroupCount(['week'])).toBe(20);
      expect(controller.getColumnGroupCount(['year', 'week'])).toBe(51);
      expect(controller.getColumnGroupCount(['day'])).toBe(51);
    });

    it('counts all source rows, filtered or not', () => {
      const { controller } = wide();
      const fake = controller.getGrids().raw as unknown as { countRows: () => number };

      fake.countRows = () => 1;
      expect(controller.getColumnGroupCount(['year'])).toBe(3);
    });

    it('memoizes the count until the data changes', () => {
      const { controller, data } = wide();

      expect(controller.getColumnGroupCount(['year', 'region'])).toBe(6);
      data[0]!.year = 1999;
      expect(controller.getColumnGroupCount(['year', 'region'])).toBe(6);
      controller.markDirty();
      expect(controller.getColumnGroupCount(['year', 'region'])).toBe(7);
    });

    it('accepts columns with any number of groups, without a warning', () => {
      const { controller } = wide();

      controller.setConfig({ rows: ['region'], columns: ['year'] });
      controller.setConfig({ columns: ['year', 'week'] });
      expect(controller.getConfig().columns).toEqual(['year', 'week']);
      controller.setConfig({ columns: ['day'] });
      expect(controller.getConfig().columns).toEqual(['day']);
      expect(warn).not.toHaveBeenCalled();
    });

    it('keeps wide initial columns when the pivot is enabled', () => {
      const { controller, view } = wide({ initialConfig: { rows: ['region'], columns: ['year', 'week'] } });

      controller.enablePivot();
      expect(controller.getConfig().columns).toEqual(['year', 'week']);
      expect(view.show).toHaveBeenCalledTimes(1);
      expect(warn).not.toHaveBeenCalled();
    });

    it('keeps wide default columns', () => {
      const { controller } = wide({ defaults: { rows: ['region'], columns: ['day'] } });

      controller.seedDefaults();
      expect(controller.getConfig()).toMatchObject({ rows: ['region'], columns: ['day'] });
    });
  });

  it('previews a config without applying it or firing events', () => {
    const { controller, view } = setup();
    const listener = jest.fn();

    controller.on('configChange', listener);

    const preview = controller.preview({
      ...controller.getConfig(),
      rows: ['region'],
      values: [{ field: 'revenue', aggregation: 'sum' }],
    }, 1);

    expect(preview.rows).toEqual([{ level: 0, kind: 'leaf', cells: ['A', '1'] }]);
    expect(preview.totalRows).toBe(3);
    expect(controller.getConfig().rows).toEqual([]);
    expect(view.show).not.toHaveBeenCalled();
    expect(listener).not.toHaveBeenCalled();
  });

  describe('field values and by-value filters', () => {
    const allFields: FieldDescriptor[] = [
      ...fields,
      { key: 'year', label: 'Year', kind: 'number' },
      { key: 'day', label: 'Day', kind: 'date' },
    ];
    const data = [
      { region: 'Europe', revenue: 10.5, year: 2024, day: '2024-01-10' },
      { region: 'Asia', revenue: 2, year: 2023, day: '2023-12-31' },
      { region: null, revenue: 3, year: 9, day: '2024-01-02' },
      { region: 'Americas', revenue: 4, year: 2023, day: '' },
    ];

    /**
     * A raw grid whose visible rows are `visible` (physical indexes), as a filter leaves them.
     */
    function withData(visible: number[], ownFilter: string | null = null) {
      const source = data.map(row => ({ ...row }));
      const raw = {
        countRows: () => visible.length,
        countSourceRows: () => source.length,
        toPhysicalRow: (r: number) => visible[r],
        getSourceData: () => source.map(row => ({ ...row })),
      } as never;
      const filters: FiltersPort = {
        ...fakeFilters(),
        getFieldFilter: (field: string) => (field === ownFilter ? { kind: 'values', values: [2023] } : null),
      };

      return {
        controller: new PivotController({ raw, fields: allFields, view: fakeView(), filters }),
        filters,
        source,
      };
    }

    it('lists distinct labels of the surviving rows in display order, (blank) last', () => {
      const { controller } = withData([0, 1, 2, 3]);

      expect(controller.getFieldValues('region'))
        .toEqual({ values: ['Americas', 'Asia', 'Europe', '(blank)'], total: 4 });
      expect(controller.getFieldValues('year')).toEqual({ values: ['9', '2023', '2024'], total: 3 });
      expect(controller.getFieldValues('revenue').values).toEqual(['2', '3', '4', '10.5']);
      expect(controller.getFieldValues('day').values)
        .toEqual(['2023-12-31', '2024-01-02', '2024-01-10', '(blank)']);
    });

    it('cuts the list at limit and still reports the total', () => {
      const { controller } = withData([0, 1, 2, 3]);

      expect(controller.getFieldValues('region', 2)).toEqual({ values: ['Americas', 'Asia'], total: 4 });
    });

    it('uses the rows other filters leave', () => {
      const { controller } = withData([0, 1]);

      expect(controller.getFieldValues('region')).toEqual({ values: ['Asia', 'Europe'], total: 2 });
    });

    it('lists every source row for a field with its own filter, so the filter can be widened again', () => {
      const { controller } = withData([1, 3], 'year');

      expect(controller.getFieldValues('year').values).toEqual(['9', '2023', '2024']);
    });

    it('returns an empty list for an unknown field', () => {
      const { controller } = withData([0, 1, 2, 3]);

      expect(controller.getFieldValues('nope')).toEqual({ values: [], total: 0 });
    });

    it('reads the data again after markDirty', () => {
      const { controller, source } = withData([0, 1, 2, 3]);

      expect(controller.getFieldValues('region').total).toBe(4);
      (source[0] as Record<string, unknown>).region = 'Oceania';
      controller.markDirty();
      expect(controller.getFieldValues('region').values).toContain('Oceania');
    });

    it('reads a by-value filter back as display labels in display order', () => {
      const { controller } = withData([1, 3], 'year');

      expect(controller.getFieldFilter('year')).toEqual({ kind: 'values', keep: ['2023'] });
      expect(controller.getFieldFilter('region')).toBeNull();
    });

    it('passes condition filters through and delegates setFieldFilter', () => {
      const { controller, filters } = withData([0, 1, 2, 3]);

      filters.getFieldFilter = () => ({ kind: 'condition', summary: '> 1000', sentence: 'greater than 1,000' });
      expect(controller.getFieldFilter('revenue'))
        .toEqual({ kind: 'condition', summary: '> 1000', sentence: 'greater than 1,000' });
      controller.setFieldFilter('region', ['Asia']);
      controller.setFieldFilter('region', null);
      expect(filters.setFieldFilter).toHaveBeenNthCalledWith(1, 'region', ['Asia']);
      expect(filters.setFieldFilter).toHaveBeenNthCalledWith(2, 'region', null);
    });
  });

  it('maps pivot grid headers to roles from the last result', () => {
    const { controller } = setup();

    expect(controller.getHeaderRole(-1, 0)).toBeNull();
    controller.setConfig({ rows: ['region'], values: [{ field: 'revenue', aggregation: 'sum' }] });
    controller.enablePivot();
    expect(controller.getHeaderRole(-1, 0)).toEqual({ kind: 'rowLabels' });
    expect(controller.getHeaderRole(-1, 1)).toEqual({ kind: 'value', valueIndex: 0 });
  });
});

describe('PivotController – Show values as', () => {
  it('maps value headers of the same field and aggregation with different showAs to their own index', () => {
    const { controller } = setup();

    controller.setConfig({
      rows: ['region'],
      values: [
        { field: 'revenue', aggregation: 'sum' },
        { field: 'revenue', aggregation: 'sum', showAs: { type: 'percentOfGrandTotal' } },
      ],
    });
    controller.enablePivot();
    expect(controller.getHeaderRole(-1, 1)).toEqual({ kind: 'value', valueIndex: 0 });
    expect(controller.getHeaderRole(-1, 2)).toEqual({ kind: 'value', valueIndex: 1 });
  });

  it('previews new aggregations and showAs in the column format', () => {
    const { controller } = setup();
    const preview = controller.preview({
      rows: ['region'],
      columns: [],
      sort: null,
      values: [
        { field: 'revenue', aggregation: 'median' },
        { field: 'revenue', aggregation: 'sum', showAs: { type: 'percentOfColumnTotal' } },
      ],
    });

    expect(preview.headers.at(-1)?.map(h => h.label))
      .toEqual(['Row labels', 'Median of Revenue', 'Sum of Revenue (% of Column Total)']);
    expect(preview.rows.map(r => r.cells))
      .toEqual([['A', '1.00', '33.33%'], ['B', '2.00', '66.67%'], ['Grand total', '1.50', '100.00%']]);
  });
});

describe('PivotController#getFieldItems', () => {
  it('lists grouping keys with labels in display order, cut to limit, with the full count', () => {
    const data = [{ region: 'B', revenue: 2023 }, { region: '', revenue: 9 }, { region: 'A', revenue: 2023 }];
    const controller = new PivotController({ raw: fakeRaw(data), fields, view: fakeView(), filters: fakeFilters() });

    expect(controller.getFieldItems('region')).toEqual({
      items: [{ key: 'A', label: 'A' }, { key: 'B', label: 'B' }, { key: BLANK, label: '(blank)' }],
      total: 3,
    });
    expect(controller.getFieldItems('revenue', 1)).toEqual({ items: [{ key: 9, label: '9' }], total: 2 });
    expect(controller.getFieldItems('nope')).toEqual({ items: [], total: 0 });
  });
});

describe('PivotController – showAs base items', () => {
  const data = [{ region: 'A', revenue: 1 }, { region: '', revenue: 2 }, { region: 'B', revenue: 3 }];

  /**
   * A controller over `source`; `isDataReady` tells it that the raw grid has loaded its data.
   */
  function make(isDataReady: boolean, source: Record<string, unknown>[] = data) {
    const controller = new PivotController({
      raw: fakeRaw(source), fields, view: fakeView(), filters: fakeFilters(),
    });

    if (isDataReady) {
      controller.markDataReady();
    }

    return controller;
  }

  const diff = (key: string | typeof BLANK): ValueSpec => ({
    field: 'revenue',
    aggregation: 'sum',
    showAs: { type: 'differenceFrom', field: 'region', item: { kind: 'value', key } },
  });

  it('keeps a base item value the source rows carry, and resets one they do not', () => {
    const controller = make(true);

    controller.setConfig({ rows: ['region'], values: [diff('B'), { ...diff('Z'), aggregation: 'avg' }] });
    expect(controller.getConfig().values).toEqual([diff('B'), { field: 'revenue', aggregation: 'avg' }]);
  });

  it('skips the check before the raw data exists', () => {
    const controller = make(false);

    controller.setConfig({ rows: ['region'], values: [diff('Z')] });
    expect(controller.getConfig().values).toEqual([diff('Z')]);
  });

  it('returns a config with a BLANK base item (structuredClone cannot copy it)', () => {
    const controller = make(true);

    controller.setConfig({ rows: ['region'], values: [diff(BLANK)] });

    const config = controller.getConfig();

    expect(config.values).toEqual([diff(BLANK)]);
    expect(config.values[0]?.showAs).not.toBe(controller.getConfig().values[0]?.showAs);
  });

  it('resets a base item the data no longer carries on the next recompute, and emits configChange', () => {
    const live = data.map(row => ({ ...row }));
    const controller = make(true, live);
    const seen = jest.fn();

    controller.setConfig({ rows: ['region'], values: [diff('B'), diff(BLANK)] });
    controller.on('configChange', seen);
    live.splice(2, 1);
    controller.markDirty();
    controller.enablePivot();
    expect(controller.getConfig().values).toEqual([{ field: 'revenue', aggregation: 'sum' }, diff(BLANK)]);
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it('keeps the config (no configChange) when the base items still exist after a data change', () => {
    const controller = make(true);
    const seen = jest.fn();

    controller.setConfig({ rows: ['region'], values: [diff(BLANK)] });
    controller.on('configChange', seen);
    controller.markDirty();
    controller.enablePivot();
    expect(controller.getConfig().values).toEqual([diff(BLANK)]);
    expect(seen).not.toHaveBeenCalled();
  });
});
