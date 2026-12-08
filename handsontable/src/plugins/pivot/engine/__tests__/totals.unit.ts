import { describeColumnKey, encodeColumnKey } from '../columnKeys';
import { computePivot, resolvePivot } from '../computePivot';
import {
  defaultTotals, emptyConfig,
  type FieldDescriptor, type PivotConfig, type PivotRow, type PivotTotals, type SourceRow,
} from '../types';

const fields: FieldDescriptor[] = [
  { key: 'region', label: 'Region', kind: 'string' },
  { key: 'product', label: 'Product', kind: 'string' },
  { key: 'year', label: 'Year', kind: 'number' },
  { key: 'quarter', label: 'Quarter', kind: 'number' },
  { key: 'revenue', label: 'Revenue', kind: 'number' },
];

const rows: SourceRow[] = [
  { region: 'Europe', product: 'Bike', year: 2023, quarter: 1, revenue: 100 },
  { region: 'Europe', product: 'Chain', year: 2023, quarter: 2, revenue: 50 },
  { region: 'Europe', product: 'Bike', year: 2024, quarter: 1, revenue: 30 },
  { region: 'Asia', product: 'Bike', year: 2023, quarter: 1, revenue: 20 },
  { region: 'Asia', product: 'Chain', year: 2024, quarter: 2, revenue: 10 },
];

const SUM = { field: 'revenue', aggregation: 'sum' } as const;
const PERCENT = { field: 'revenue', aggregation: 'sum', showAs: { type: 'percentOfGrandTotal' } } as const;

function totals(partial: Partial<PivotTotals>): PivotTotals {
  return { ...defaultTotals(), ...partial };
}

function config(partial: Partial<PivotConfig>): PivotConfig {
  return { ...emptyConfig(), rows: ['region', 'product'], values: [SUM], ...partial };
}

function find(tree: PivotRow[], label: string): PivotRow {
  for (const row of tree) {
    if (row.label === label) {
      return row;
    }

    const child = row.__children && findOrNull(row.__children, label);

    if (child) {
      return child;
    }
  }

  throw new Error(`no row ${label}`);
}

function findOrNull(tree: PivotRow[], label: string): PivotRow | null {
  try {
    return find(tree, label);
  } catch {
    return null;
  }
}

const labels = (list: PivotRow[] | undefined) => (list ?? []).map(row => row.label);

describe('totals – defaults', () => {
  const configs: Partial<PivotConfig>[] = [
    {},
    { columns: ['year'] },
    { rows: ['region'], columns: ['year', 'quarter'], values: [SUM, PERCENT] },
    { rows: [], columns: ['year'] },
    { columns: ['year'], sort: { by: 'value', column: 'sum:revenue@grand', order: 'desc' } },
  ];

  it.each(configs)('keeps today\'s output with the default totals (%o)', (partial) => {
    const without = computePivot(rows, config(partial), fields);

    expect(computePivot(rows, config({ ...partial, totals: defaultTotals() }), fields)).toStrictEqual(without);
    expect(computePivot(rows, config({ ...partial, totals: defaultTotals() }), fields, rows)).toStrictEqual(without);
  });
});

describe('totals – Grand total row', () => {
  it('stays last with "bottom"', () => {
    expect(labels(computePivot(rows, config({ totals: totals({ grandRow: 'bottom' }) }), fields).tree)).toEqual(
      ['Asia', 'Europe', 'Grand total']
    );
  });

  it('comes first with "top", also under a value sort and a label sort', () => {
    const top = totals({ grandRow: 'top' });

    expect(labels(computePivot(rows, config({ totals: top }), fields).tree)).toEqual(['Grand total', 'Asia', 'Europe']);
    expect(labels(computePivot(
      rows, config({ totals: top, sort: { by: 'value', column: 'sum:revenue@grand', order: 'desc' } }), fields
    ).tree))
      .toEqual(['Grand total', 'Europe', 'Asia']);
    expect(labels(computePivot(rows, config({ totals: top, sort: { by: 'label', order: 'desc' } }), fields).tree))
      .toEqual(['Grand total', 'Europe', 'Asia']);
  });

  it('is dropped with "off"', () => {
    expect(labels(computePivot(rows, config({ totals: totals({ grandRow: 'off' }) }), fields).tree)).toEqual(
      ['Asia', 'Europe']
    );
  });

  it('is kept without a row field, whatever the setting', () => {
    const result = computePivot(
      rows, config({ rows: [], columns: ['year'], totals: totals({ grandRow: 'off' }) }), fields
    );

    expect(result.tree).toEqual([{ label: 'Grand total', __kind: 'grandTotal', __path: [], c1: 170, c2: 40, c3: 210 }]);
  });
});

describe('totals – Grand total column', () => {
  const byYear = (grandColumn: PivotTotals['grandColumn']) => computePivot(
    rows, config({ rows: ['region'], columns: ['year'], totals: totals({ grandColumn }) }), fields
  );

  it('comes first with "start"', () => {
    const result = byYear('start');

    expect(result.columnKeys).toEqual(['label', 'sum:revenue@grand', 'sum:revenue@"2023"', 'sum:revenue@"2024"']);
    expect(result.nestedHeaders).toEqual([
      ['', { label: 'Year', colspan: 3 }],
      ['Row labels', { label: 'Grand total', colspan: 1, visibleWhen: 'always' }, { label: '2023', colspan: 1 }, {
        label: '2024', colspan: 1
      }],
    ]);
    expect(result.collapsibleColumns).toEqual([{ row: -2, col: 1, collapsible: true }]);
    expect(result.columns.map(c => c.data)).toEqual(['label', 'c3', 'c1', 'c2']);
    expect(find(result.tree, 'Europe')).toMatchObject({ c1: 150, c2: 30, c3: 180 });
  });

  it('is dropped with "off", and the top header is no longer collapsible', () => {
    const result = byYear('off');

    expect(result.columnKeys).toEqual(['label', 'sum:revenue@"2023"', 'sum:revenue@"2024"']);
    expect(result.nestedHeaders).toEqual([
      ['', { label: 'Year', colspan: 2 }],
      ['Row labels', { label: '2023', colspan: 1 }, { label: '2024', colspan: 1 }],
    ]);
    expect(result.collapsibleColumns).toEqual([]);
    expect(result.columns.map(c => c.data)).toEqual(['label', 'c1', 'c2']);
  });

  it('shifts the outer groups\' collapsible headers with "start"', () => {
    const result = computePivot(
      rows, config({ rows: ['region'], columns: ['year', 'quarter'], totals: totals({ grandColumn: 'start' }) }), fields
    );

    expect(result.collapsibleColumns).toEqual([
      { row: -3, col: 1, collapsible: true },
      { row: -2, col: 2, collapsible: true },
      { row: -2, col: 5, collapsible: true },
    ]);
    expect(result.nestedHeaders[1]?.[1]).toEqual(
      { label: 'Grand total', colspan: 1, rowspan: 2, visibleWhen: 'always' }
    );
  });

  it('is kept without a column field', () => {
    expect(computePivot(rows, config({ totals: totals({ grandColumn: 'off' }) }), fields).columnKeys).toEqual(
      ['label', 'sum:revenue@grand']
    );
  });

  it('still sorts by a hidden Grand total column', () => {
    const sort = { by: 'value', column: 'sum:revenue@grand', order: 'desc' } as const;
    const { result, config: used } = resolvePivot(
      rows, config({ rows: ['region'], columns: ['year'], totals: totals({ grandColumn: 'off' }), sort }), fields
    );

    expect(used.sort).toEqual(sort);
    expect(labels(result.tree)).toEqual(['Europe', 'Asia', 'Grand total']);
  });
});

describe('totals – row subtotals', () => {
  it('"top" keeps the subtotal on the group row only', () => {
    const europe = find(computePivot(rows, config({ totals: totals({ subtotals: 'top' }) }), fields).tree, 'Europe');

    expect(europe.c1).toBe(180);
    expect(europe).not.toHaveProperty('__totalsWhen');
    expect(labels(europe.__children)).toEqual(['Bike', 'Chain']);
  });

  it('"bottom" adds a "<label> Total" row as the group\'s last child', () => {
    const europe = find(computePivot(rows, config({ totals: totals({ subtotals: 'bottom' }) }), fields).tree, 'Europe');

    expect(europe).toMatchObject({ c1: 180, __totalsWhen: 'collapsed' });
    expect(labels(europe.__children)).toEqual(['Bike', 'Chain', 'Europe Total']);
    expect(europe.__children?.[2]).toEqual({ label: 'Europe Total', __kind: 'subtotal', __path: ['Europe'], c1: 180 });
  });

  it('"off" marks the group row and adds no row', () => {
    const europe = find(computePivot(rows, config({ totals: totals({ subtotals: 'off' }) }), fields).tree, 'Europe');

    expect(europe).toMatchObject({ c1: 180, __totalsWhen: 'collapsed' });
    expect(labels(europe.__children)).toEqual(['Bike', 'Chain']);
  });

  it('a field\'s "none" overrides the global switch', () => {
    const europe = find(
      computePivot(rows, config({ totals: totals({ fieldSubtotals: { region: 'none' } }) }), fields).tree, 'Europe'
    );

    expect(europe.__totalsWhen).toBe('collapsed');
    expect(labels(europe.__children)).toEqual(['Bike', 'Chain']);
  });

  it('the innermost row field has no subtotals', () => {
    const result = computePivot(rows, config({ rows: ['region'], totals: totals({ subtotals: 'bottom' }) }), fields);

    expect(labels(result.tree)).toEqual(['Asia', 'Europe', 'Grand total']);
    expect(find(result.tree, 'Asia')).not.toHaveProperty('__totalsWhen');
  });

  it('keeps every "Show values as" result equal to the default with totals off', () => {
    const values = [
      SUM, PERCENT, { field: 'revenue', aggregation: 'sum', showAs: { type: 'percentOfParentRowTotal' } } as const
    ];
    const on = computePivot(rows, config({ columns: ['year'], values }), fields);
    const off = computePivot(rows, config(
      { columns: ['year'], values, totals: totals({ grandRow: 'off', grandColumn: 'off', subtotals: 'off' }) }
    ), fields);
    const cells = (row: PivotRow) => Object.fromEntries(Object.entries(row).filter(([key]) => /^c\d+$/.test(key)));

    for (const label of ['Asia', 'Europe', 'Bike', 'Chain']) {
      expect(cells(find(off.tree, label))).toEqual(cells(find(on.tree, label)));
    }
  });
});

describe('totals – custom row subtotals', () => {
  const custom = totals({ fieldSubtotals: { region: ['sum', 'avg'] } });

  it('adds one row per function as the group\'s last children', () => {
    const europe = find(computePivot(rows, config({ totals: custom }), fields).tree, 'Europe');

    expect(europe).toMatchObject({ c1: 180, __totalsWhen: 'collapsed' });
    expect(labels(europe.__children)).toEqual(['Bike', 'Chain', 'Europe Sum', 'Europe Average']);
    expect(europe.__children?.[2]).toEqual({ label: 'Europe Sum', __kind: 'subtotal', __path: ['Europe'], c1: 180 });
    expect(europe.__children?.[3]).toMatchObject({ label: 'Europe Average', __kind: 'subtotal', c1: 60 });
  });

  it('ignores the value\'s aggregation, empties a "Show values as" value and a function the field cannot take', () => {
    const values = [
      { field: 'revenue', aggregation: 'max' } as const, PERCENT, { field: 'product', aggregation: 'count' } as const
    ];
    const asia = find(computePivot(rows, config({ values, totals: custom }), fields).tree, 'Asia');

    expect(asia.__children?.[2]).toEqual(
      { label: 'Asia Sum', __kind: 'subtotal', __path: ['Asia'], c1: 30, c2: null, c3: null }
    );
    expect(asia.__children?.[3]).toEqual(
      { label: 'Asia Average', __kind: 'subtotal', __path: ['Asia'], c1: 15, c2: null, c3: null }
    );
  });

  it('keeps subtotal rows last under a value sort and a label sort', () => {
    const byValue = computePivot(
      rows, config({ totals: custom, sort: { by: 'value', column: 'sum:revenue@grand', order: 'desc' } }), fields
    );

    expect(labels(byValue.tree)).toEqual(['Europe', 'Asia', 'Grand total']);
    expect(labels(find(byValue.tree, 'Europe').__children)).toEqual(['Bike', 'Chain', 'Europe Sum', 'Europe Average']);

    const byLabel = computePivot(rows, config({ totals: custom, sort: { by: 'label', order: 'desc' } }), fields);

    expect(labels(find(byLabel.tree, 'Europe').__children)).toEqual(['Chain', 'Bike', 'Europe Sum', 'Europe Average']);

    const bottom = computePivot(
      rows, config({ totals: totals({ subtotals: 'bottom' }), sort: { by: 'label', order: 'desc' } }), fields
    );

    expect(labels(find(bottom.tree, 'Asia').__children)).toEqual(['Chain', 'Bike', 'Asia Total']);
  });

  it('computes custom cells per column slot', () => {
    const europe = find(computePivot(rows, config({ columns: ['year'], totals: custom }), fields).tree, 'Europe');

    expect(europe.__children?.[3]).toMatchObject({ label: 'Europe Average', c1: 75, c2: 30, c3: 60 });
  });
});

describe('totals – column subtotals', () => {
  const twoLevels = (t: PivotTotals) => computePivot(
    rows, config({ rows: ['region'], columns: ['year', 'quarter'], totals: t }), fields
  );

  it('marks total columns "collapsed" with the global switch off or a field\'s "none"', () => {
    for (const t of [totals({ subtotals: 'off' }), totals({ fieldSubtotals: { year: 'none' } })]) {
      const result = twoLevels(t);

      expect(result.nestedHeaders[2]).toContainEqual({ label: '2023 Total', colspan: 1, visibleWhen: 'collapsed' });
      expect(result.columnKeys).toContain('sum:revenue@"2023" › total');
    }
  });

  it('keeps total columns "always" with "bottom"', () => {
    expect(twoLevels(totals({ subtotals: 'bottom' })).nestedHeaders[2]).toContainEqual(
      { label: '2023 Total', colspan: 1, visibleWhen: 'always' }
    );
  });

  it('adds one total group per custom function', () => {
    const result = twoLevels(totals({ fieldSubtotals: { year: ['sum', 'avg'] } }));

    expect(result.columnKeys).toEqual([
      'label',
      'sum:revenue@"2023" › "1"', 'sum:revenue@"2023" › "2"',
      'sum:revenue@"2023" › total(sum)', 'sum:revenue@"2023" › total(avg)',
      'sum:revenue@"2024" › "1"', 'sum:revenue@"2024" › "2"',
      'sum:revenue@"2024" › total(sum)', 'sum:revenue@"2024" › total(avg)',
      'sum:revenue@grand',
    ]);
    expect(result.nestedHeaders).toEqual([
      ['', { label: 'Year › Quarter', colspan: 9 }],
      ['', { label: '2023', colspan: 4 }, { label: '2024', colspan: 4 }, {
        label: 'Grand total', colspan: 1, rowspan: 2, visibleWhen: 'always'
      }],
      [
        'Row labels',
        { label: '1', colspan: 1 }, { label: '2', colspan: 1 },
        { label: '2023 Sum', colspan: 1, visibleWhen: 'always' }, {
          label: '2023 Average', colspan: 1, visibleWhen: 'always'
        },
        { label: '1', colspan: 1 }, { label: '2', colspan: 1 },
        { label: '2024 Sum', colspan: 1, visibleWhen: 'always' }, {
          label: '2024 Average', colspan: 1, visibleWhen: 'always'
        },
      ],
    ]);
    expect(result.collapsibleColumns).toEqual([
      { row: -3, col: 1, collapsible: true },
      { row: -2, col: 1, collapsible: true },
      { row: -2, col: 5, collapsible: true },
    ]);

    const cell = (label: string, key: string) => find(result.tree, label)[
      result.columns[result.columnKeys.indexOf(key as never)]?.data as string
    ];

    expect(cell('Europe', 'sum:revenue@"2023" › total(sum)')).toBe(150);
    expect(cell('Europe', 'sum:revenue@"2023" › total(avg)')).toBe(75);
    expect(cell('Asia', 'sum:revenue@"2024" › total(avg)')).toBe(10);
    expect(cell('Grand total', 'sum:revenue@"2023" › total(avg)')).toBeCloseTo(170 / 3);
  });

  it('empties a "Show values as" value in a custom total column', () => {
    const result = computePivot(rows, config({ rows: ['region'],
      columns: ['year', 'quarter'],
      values: [
        PERCENT
      ],
      totals: totals({ fieldSubtotals: { year: ['sum'] } }) }), fields);
    const index = result.columnKeys.findIndex(key => key.endsWith('"2023" › total(sum)'));

    expect(find(result.tree, 'Europe')[result.columns[index]?.data as string]).toBeNull();
  });

  it('round-trips a custom total key through describeColumnKey', () => {
    const key = encodeColumnKey(SUM, ['2023'], 'total', 1, 'avg');

    expect(key).toBe('sum:revenue@"2023" › total(avg)');
    expect(describeColumnKey(key, fields)).toEqual({
      value: SUM,
      occurrence: 1,
      path: [
        '2023'
      ],
      kind: 'total',
      totalAggregation: 'avg',
      label: 'Sum of Revenue (2023 Average)',
    });
    expect(describeColumnKey('sum:revenue@"2023" › total(nope)', fields)).toBeNull();
    expect(describeColumnKey('sum:revenue@"2023" › total', fields)).not.toHaveProperty('totalAggregation');
  });
});

describe('totals – include filtered items', () => {
  const all: SourceRow[] = [...rows, { region: 'Africa', product: 'Chain', year: 2024, quarter: 2, revenue: 5 }];
  const bikes = all.filter(row => row.product === 'Bike');
  const on = totals({ includeFiltered: true });

  it('computes subtotal and grand total cells from all rows, body cells from the filtered rows', () => {
    const result = computePivot(bikes, config({ columns: ['year'], values: [SUM, PERCENT], totals: on }), fields, all);
    // c1/c2 = 2023, c3/c4 = 2024, c5/c6 = Grand total; c2/c4/c6 are the "% of Grand Total" value.

    expect(labels(result.tree)).toEqual(['Asia*', 'Europe*', 'Grand total*']);
    expect(find(result.tree, 'Asia*')).toMatchObject({ c1: 20, c3: 10, c5: 30 });
    expect(find(result.tree, 'Europe*')).toMatchObject({ c1: 150, c3: 30, c5: 180 });
    expect(find(result.tree, 'Grand total*')).toMatchObject({ c1: 170, c3: 45, c5: 215, c6: 1 });
    expect(find(result.tree, 'Asia*').__children?.[0]).toMatchObject({ label: 'Bike', c1: 20, c3: null, c5: 20 });
    expect(find(result.tree, 'Europe*').__children?.[0]).toMatchObject(
      { label: 'Bike', c1: 100, c3: 30, c5: 130, c6: 130 / 150 }
    );
    expect(result.nestedHeaders[1]?.at(-1)).toEqual({ label: 'Grand total*', colspan: 2, visibleWhen: 'always' });
  });

  it('marks bottom and custom subtotal labels', () => {
    const bottom = computePivot(bikes, config({ totals: { ...on, subtotals: 'bottom' } }), fields, all);

    expect(labels(bottom.tree)).toEqual(['Asia', 'Europe', 'Grand total*']);
    expect(find(bottom.tree, 'Europe Total*')).toMatchObject({ __kind: 'subtotal', c1: 180 });

    const custom = computePivot(
      bikes, config({ totals: { ...on, fieldSubtotals: { region: ['count'] } } }), fields, all
    );

    expect(find(custom.tree, 'Europe Count*')).toMatchObject({ __kind: 'subtotal', c1: 3 });
  });

  it('marks column total labels', () => {
    const result = computePivot(
      bikes, config({ rows: ['region'], columns: ['year', 'quarter'], totals: on }), fields, all
    );

    expect(result.nestedHeaders[2]).toContainEqual({ label: '2023 Total*', colspan: 1, visibleWhen: 'always' });
  });

  it('changes nothing while off', () => {
    expect(computePivot(bikes, config({ columns: ['year'] }), fields, all)).toStrictEqual(
      computePivot(bikes, config({ columns: ['year'] }), fields)
    );
  });
});
