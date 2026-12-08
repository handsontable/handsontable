import { computePivot } from '../computePivot';
import {
  emptyConfig,
  type Aggregation,
  type FieldDescriptor,
  type PivotConfig,
  type PivotRow,
  type ShowAs,
  type SourceRow,
  type ValueSpec
} from '../types';

const fields: FieldDescriptor[] = [
  { key: 'region', label: 'Region', kind: 'string' },
  { key: 'product', label: 'Product', kind: 'string' },
  { key: 'year', label: 'Year', kind: 'number' },
  { key: 'quarter', label: 'Quarter', kind: 'number' },
  { key: 'revenue', label: 'Revenue', kind: 'number' },
  { key: 'units', label: 'Units', kind: 'number' },
];

const rows: SourceRow[] = [
  { region: 'Europe', product: 'Bike v1.2', year: 2023, quarter: 1, revenue: 100, units: 1 },
  { region: 'Europe', product: 'Chain', year: 2024, quarter: 2, revenue: 50, units: 2 },
  { region: 'Asia', product: 'Bike v1.2', year: 2023, quarter: 2, revenue: 30, units: null },
  { region: null, product: 'Chain', year: 2024, quarter: 2, revenue: 20, units: 4 },
];

function config(partial: Partial<PivotConfig>): PivotConfig {
  return { ...emptyConfig(), ...partial };
}

function byLabel(tree: PivotRow[], label: string): PivotRow {
  const row = tree.find(r => r.label === label);

  if (!row) {
    throw new Error(`no row ${label}`);
  }

  return row;
}

describe('computePivot – layout and aggregation', () => {
  it('returns an empty result when there are no rows and no values', () => {
    const result = computePivot(rows, emptyConfig(), fields);

    expect(result.isEmpty).toBe(true);
    expect(result.tree).toEqual([]);
  });

  it('builds one level of groups plus a grand total row, without a column field', () => {
    const result = computePivot(
      rows, config({ rows: ['region'], values: [{ field: 'revenue', aggregation: 'sum' }] }), fields
    );

    expect(result.columnKeys).toEqual(['label', 'sum:revenue@grand']);
    expect(result.nestedHeaders).toEqual([['Row labels', 'Sum of Revenue']]);
    expect(result.collapsibleColumns).toEqual([]);
    expect(result.tree.map(r => r.label)).toEqual(['Asia', 'Europe', '(blank)', 'Grand total']);
    expect(byLabel(result.tree, 'Europe').c1).toBe(150);
    expect(byLabel(result.tree, 'Grand total')).toMatchObject({ __kind: 'grandTotal', c1: 200 });
    expect(byLabel(result.tree, 'Europe').__kind).toBe('leaf');
  });

  it('nests groups; parents carry subtotals and children', () => {
    const result = computePivot(
      rows, config({ rows: ['region', 'product'], values: [{ field: 'revenue', aggregation: 'sum' }] }), fields
    );
    const europe = byLabel(result.tree, 'Europe');

    expect(europe.__kind).toBe('group');
    expect(europe.c1).toBe(150);
    expect(europe.__children?.map(r => [r.label, r.c1])).toEqual([['Bike v1.2', 100], ['Chain', 50]]);
  });

  it('defaults to Count of records when rows are set but values are not', () => {
    const result = computePivot(rows, config({ rows: ['region'] }), fields);

    expect(result.nestedHeaders).toEqual([['Row labels', 'Count of records']]);
    expect(byLabel(result.tree, 'Europe').c1).toBe(2);
  });

  it('returns a single grand total row when values are set but rows are not', () => {
    const result = computePivot(rows, config({ values: [{ field: 'units', aggregation: 'count' }] }), fields);

    expect(result.tree).toEqual([{ label: 'Grand total', __kind: 'grandTotal', __path: [], c1: 3 }]);
  });

  it('builds collapsible column groups with Grand total inside the field group', () => {
    const result = computePivot(rows, config({
      rows: ['region'],
      columns: ['year'],
      values: [{ field: 'revenue', aggregation: 'sum' }, { field: 'units', aggregation: 'avg' }],
    }), fields);

    expect(result.columnKeys).toEqual([
      'label',
      'sum:revenue@"2023"', 'avg:units@"2023"',
      'sum:revenue@"2024"', 'avg:units@"2024"',
      'sum:revenue@grand', 'avg:units@grand',
    ]);
    expect(result.nestedHeaders).toEqual([
      ['', { label: 'Year', colspan: 6 }],
      ['', { label: '2023', colspan: 2 }, { label: '2024', colspan: 2 }, {
        label: 'Grand total', colspan: 2, visibleWhen: 'always'
      }],
      [
        'Row labels',
        'Sum of Revenue',
        'Average of Units',
        'Sum of Revenue',
        'Average of Units',
        'Sum of Revenue',
        'Average of Units'
      ],
    ]);
    expect(result.collapsibleColumns).toEqual([{ row: -3, col: 1, collapsible: true }]);

    const asia = byLabel(result.tree, 'Asia');

    expect([asia.c1, asia.c2, asia.c3, asia.c4]).toEqual([30, null, null, null]);
  });

  it('omits the value-label level with a single value', () => {
    const result = computePivot(
      rows, config({ rows: ['region'], columns: ['year'], values: [{ field: 'revenue', aggregation: 'sum' }] }), fields
    );

    expect(result.nestedHeaders).toEqual([
      ['', { label: 'Year', colspan: 3 }],
      ['Row labels', { label: '2023', colspan: 1 }, { label: '2024', colspan: 1 }, {
        label: 'Grand total', colspan: 1, visibleWhen: 'always'
      }],
    ]);
    expect(result.collapsibleColumns).toEqual([{ row: -2, col: 1, collapsible: true }]);
  });

  it('computes avg totals from source rows, not from child averages', () => {
    const data: SourceRow[] = [
      { region: 'A', product: 'x', units: 1 },
      { region: 'A', product: 'x', units: 1 },
      { region: 'A', product: 'y', units: 4 },
    ];
    const result = computePivot(
      data, config({ rows: ['region', 'product'], values: [{ field: 'units', aggregation: 'avg' }] }), fields
    );

    expect(byLabel(result.tree, 'A').c1).toBe(2);
  });

  it('formats avg with two decimals and count with none', () => {
    const result = computePivot(rows, config({
      rows: ['region'],
      values: [{ field: 'units', aggregation: 'avg' }, { field: 'units', aggregation: 'count' }],
    }), fields);

    expect(result.nestedHeaders).toEqual([['Row labels', 'Average of Units', 'Count of Units']]);
    expect(result.columns[1]).toMatchObject(
      { type: 'numeric', numericFormat: { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: true } }
    );
    expect(result.columns[2]).toMatchObject({ numericFormat: { maximumFractionDigits: 0, useGrouping: true } });
  });

  it('formats sum with two decimals for a fractional field and none for an integer field', () => {
    const data: SourceRow[] = [
      { region: 'A', revenue: 10, units: 1 },
      { region: 'A', revenue: 2.5, units: 2 },
    ];
    const result = computePivot(data, config({
      rows: ['region'],
      values: [{ field: 'revenue', aggregation: 'sum' }, { field: 'units', aggregation: 'sum' }],
    }), fields);

    expect(result.columns[1]).toMatchObject(
      { numericFormat: { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: true } }
    );
    expect(result.columns[2]).toMatchObject({ numericFormat: { maximumFractionDigits: 0, useGrouping: true } });
  });

  it('returns an empty tree but full headers when no source rows survive', () => {
    const result = computePivot(
      [], config({ rows: ['region'], values: [{ field: 'revenue', aggregation: 'sum' }] }), fields
    );

    expect(result.isEmpty).toBe(true);
    expect(result.tree).toEqual([]);
    expect(result.columnKeys).toEqual(['label', 'sum:revenue@grand']);
  });
});

describe('computePivot – multiple column fields', () => {
  const nested = (values: PivotConfig['values']) => computePivot(
    rows, config({ rows: ['region'], columns: ['year', 'quarter'], values }), fields
  );

  it('nests column groups, with a total per outer group and Grand total last', () => {
    const result = nested([{ field: 'revenue', aggregation: 'sum' }]);

    expect(result.columnKeys).toEqual([
      'label',
      'sum:revenue@"2023" › "1"', 'sum:revenue@"2023" › "2"', 'sum:revenue@"2023" › total',
      'sum:revenue@"2024" › "2"', 'sum:revenue@"2024" › total',
      'sum:revenue@grand',
    ]);
    expect(result.nestedHeaders).toEqual([
      ['', { label: 'Year › Quarter', colspan: 6 }],
      ['', { label: '2023', colspan: 3 }, { label: '2024', colspan: 2 }, {
        label: 'Grand total', colspan: 1, rowspan: 2, visibleWhen: 'always'
      }],
      [
        'Row labels',
        { label: '1', colspan: 1 }, { label: '2', colspan: 1 }, {
          label: '2023 Total', colspan: 1, visibleWhen: 'always'
        },
        { label: '2', colspan: 1 }, { label: '2024 Total', colspan: 1, visibleWhen: 'always' },
      ],
    ]);
    expect(result.collapsibleColumns).toEqual([
      { row: -3, col: 1, collapsible: true },
      { row: -2, col: 1, collapsible: true },
      { row: -2, col: 4, collapsible: true },
    ]);

    const europe = byLabel(result.tree, 'Europe');

    expect([europe.c1, europe.c2, europe.c3, europe.c4, europe.c5, europe.c6]).toEqual([100, null, 100, 50, 50, 150]);
    expect(byLabel(result.tree, 'Grand total')).toMatchObject({ c1: 100, c2: 30, c3: 130, c4: 70, c5: 70, c6: 200 });
  });

  it('adds the value-label level below the innermost field with several values', () => {
    const result = nested([{ field: 'revenue', aggregation: 'sum' }, { field: 'units', aggregation: 'count' }]);

    expect(result.nestedHeaders).toHaveLength(4);
    expect(result.nestedHeaders[1]?.at(-1)).toEqual(
      { label: 'Grand total', colspan: 2, rowspan: 2, visibleWhen: 'always' }
    );
    expect(result.nestedHeaders[2]?.[3]).toEqual({ label: '2023 Total', colspan: 2, visibleWhen: 'always' });
    expect(result.nestedHeaders[3]?.[0]).toBe('Row labels');
    expect(result.nestedHeaders[3]).toHaveLength(13);
    expect(result.collapsibleColumns).toEqual([
      { row: -4, col: 1, collapsible: true },
      { row: -3, col: 1, collapsible: true },
      { row: -3, col: 7, collapsible: true },
    ]);
  });

  it('computes avg subtotals from source rows, not from child averages', () => {
    const data: SourceRow[] = [
      { region: 'A', year: 1, quarter: 1, units: 1 },
      { region: 'A', year: 1, quarter: 1, units: 1 },
      { region: 'A', year: 1, quarter: 2, units: 4 },
    ];
    const result = computePivot(data, config(
      { rows: ['region'], columns: ['year', 'quarter'], values: [{ field: 'units', aggregation: 'avg' }] }
    ), fields);

    expect(result.columnKeys[3]).toBe('avg:units@"1" › total');
    expect(byLabel(result.tree, 'A').c3).toBe(2);
  });

  it('spans the outer total over every deeper field level', () => {
    const data: SourceRow[] = [{ region: 'A', product: 'p', year: 1, quarter: 1, revenue: 1 }];
    const result = computePivot(data, config(
      { rows: ['region'], columns: ['year', 'quarter', 'product'], values: [{ field: 'revenue', aggregation: 'sum' }] }
    ), fields);

    expect(result.columnKeys).toEqual([
      'label',
      'sum:revenue@"1" › "1" › "p"',
      'sum:revenue@"1" › "1" › total',
      'sum:revenue@"1" › total',
      'sum:revenue@grand',
    ]);
    expect(result.nestedHeaders).toEqual([
      ['', { label: 'Year › Quarter › Product', colspan: 4 }],
      ['', { label: '1', colspan: 3 }, { label: 'Grand total', colspan: 1, rowspan: 3, visibleWhen: 'always' }],
      ['', { label: '1', colspan: 2 }, { label: '1 Total', colspan: 1, rowspan: 2, visibleWhen: 'always' }],
      ['Row labels', { label: 'p', colspan: 1 }, { label: '1 Total', colspan: 1, visibleWhen: 'always' }],
    ]);
    expect(result.collapsibleColumns).toEqual([
      { row: -4, col: 1, collapsible: true },
      { row: -3, col: 1, collapsible: true },
      { row: -2, col: 1, collapsible: true },
    ]);
  });
});

describe('computePivot – number formats of the new aggregations and showAs', () => {
  const FRACTION = { useGrouping: true, minimumFractionDigits: 2, maximumFractionDigits: 2 };
  const WHOLE = { useGrouping: true, maximumFractionDigits: 0 };
  const PERCENT = { style: 'percent', minimumFractionDigits: 2, maximumFractionDigits: 2 };
  const dated: FieldDescriptor[] = [...fields, { key: 'day', label: 'Day', kind: 'date' }];
  const data: SourceRow[] = [
    { region: 'A', revenue: 2.5, units: 1, day: '2024-01-02' },
    { region: 'A', revenue: 3, units: 2, day: '2024-01-03' },
  ];

  function formats(values: ValueSpec[]): unknown[] {
    return computePivot(data, config({ rows: ['region'], values }), dated).columns.slice(1);
  }

  it('formats counts as whole numbers and statistics as fractions', () => {
    const whole = formats(
      ['count', 'distinctCount', 'countNumbers'].map(a => ({ field: 'revenue', aggregation: a as Aggregation }))
    );
    const fraction = formats(['avg', 'median', 'stdDev', 'stdDevP', 'var', 'varP'].map(
      a => ({ field: 'units', aggregation: a as Aggregation })
    ));

    whole.forEach(column => expect(column).toMatchObject({ type: 'numeric', numericFormat: WHOLE }));
    fraction.forEach(column => expect(column).toMatchObject({ type: 'numeric', numericFormat: FRACTION }));
  });

  it('formats sum, product, min, and max in the field\'s own format', () => {
    for (const aggregation of ['sum', 'product', 'min', 'max'] as const) {
      expect(formats([{ field: 'revenue', aggregation }, { field: 'units', aggregation }]))
        .toMatchObject([{ numericFormat: FRACTION }, { numericFormat: WHOLE }]);
    }
  });

  it('shows Min and Max of a date field as text', () => {
    expect(formats([{ field: 'day', aggregation: 'min' }, { field: 'day', aggregation: 'max' }]))
      .toEqual([{ data: 'c1', type: 'text' }, { data: 'c2', type: 'text' }]);
  });

  it('formats every percent showAs as a percentage with two decimals', () => {
    const showAs: ShowAs[] = [
      { type: 'percentOfGrandTotal' }, { type: 'percentOfColumnTotal' }, { type: 'percentOfRowTotal' },
      { type: 'percentOfParentRowTotal' }, { type: 'percentOfParentColumnTotal' },
      { type: 'percentOfParentTotal', field: 'region' },
      { type: 'percentOf', field: 'region', item: { kind: 'previous' } },
      { type: 'percentDifferenceFrom', field: 'region', item: { kind: 'next' } },
      { type: 'percentRunningTotalIn', field: 'region' },
    ];

    formats(showAs.map(s => ({ field: 'units', aggregation: 'sum', showAs: s })))
      .forEach(column => expect(column).toMatchObject({ type: 'numeric', numericFormat: PERCENT }));
  });

  it('formats ranks as whole numbers', () => {
    expect(formats([
      { field: 'revenue', aggregation: 'avg', showAs: { type: 'rankAscending', field: 'region' } },
      { field: 'revenue', aggregation: 'sum', showAs: { type: 'rankDescending', field: 'region' } },
    ])).toMatchObject([{ numericFormat: WHOLE }, { numericFormat: WHOLE }]);
  });

  it('formats differences and running totals in the value\'s own format', () => {
    const item = { kind: 'previous' } as const;

    expect(formats([
      { field: 'units', aggregation: 'sum', showAs: { type: 'differenceFrom', field: 'region', item } },
      { field: 'revenue', aggregation: 'sum', showAs: { type: 'differenceFrom', field: 'region', item } },
      { field: 'units', aggregation: 'avg', showAs: { type: 'runningTotalIn', field: 'region' } },
      { field: 'revenue', aggregation: 'count', showAs: { type: 'runningTotalIn', field: 'region' } },
    ])).toMatchObject([
      { numericFormat: WHOLE }, { numericFormat: FRACTION }, { numericFormat: FRACTION }, { numericFormat: WHOLE }
    ]);
  });
});
