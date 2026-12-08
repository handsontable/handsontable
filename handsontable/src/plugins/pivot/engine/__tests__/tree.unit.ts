import { computePivot } from '../computePivot';
import { emptyConfig, type FieldDescriptor, type PivotRow, type SourceRow, type ValueSpec } from '../types';

const fields: FieldDescriptor[] = [
  { key: 'region', label: 'Region', kind: 'string' },
  { key: 'product', label: 'Product', kind: 'string' },
  { key: 'year', label: 'Year', kind: 'number' },
  { key: 'revenue', label: 'Revenue', kind: 'number' },
  { key: 'day', label: 'Day', kind: 'date' },
];

const rows: SourceRow[] = [
  { region: 'Europe', product: 'Bike', year: 2023, revenue: 100, day: '2023-03-01' },
  { region: 'Europe', product: 'Chain', year: 2023, revenue: 50, day: '2023-01-15' },
  { region: 'Europe', product: 'Bike', year: 2024, revenue: 30, day: '2024-05-01' },
  { region: 'Asia', product: 'Bike', year: 2023, revenue: 20, day: '2023-07-01' },
  { region: 'Asia', product: 'Tire', year: 2024, revenue: 10, day: 'n/a' },
  { region: 'Asia', product: 'Tire', year: 2024, revenue: 40, day: '2024-02-01' },
  { region: 'Africa', product: null, year: 2024, revenue: 'x', day: null },
];

/**
 * Computes Region × Year and returns each region's cells (and Grand total's) as [2023, 2024, grand]
 * per value: `{ Europe: [[v1 2023, v1 2024, v1 grand], [v2 …]] }`.
 */
function cells(values: ValueSpec[]): Record<string, unknown[][]> {
  const { tree } = computePivot(rows, { ...emptyConfig(), rows: ['region'], columns: ['year'], values }, fields);
  const out: Record<string, unknown[][]> = {};

  tree.forEach((row: PivotRow) => {
    out[row.label] = values.map((_, i) => [0, 1, 2].map(slot => row[`c${(slot * values.length) + i + 1}`]));
  });

  return out;
}

describe('aggregateTree – new aggregations', () => {
  it('computes Distinct Count per cell; totals are not the sum of their parts', () => {
    expect(cells([{ field: 'product', aggregation: 'distinctCount' }])).toEqual({
      Europe: [[2, 1, 2]],
      Asia: [[1, 1, 2]],
      Africa: [[null, 0, 0]],
      'Grand total': [[2, 2, 3]],
    });
  });

  it('computes Median per cell from its own source rows', () => {
    expect(cells([{ field: 'revenue', aggregation: 'median' }])).toEqual({
      Europe: [[75, 30, 50]],
      Asia: [[20, 25, 20]],
      Africa: [[null, null, null]],
      'Grand total': [[50, 30, 35]],
    });
  });

  it('returns the stored date string for Min and Max of a date field', () => {
    expect(cells([{ field: 'day', aggregation: 'min' }, { field: 'day', aggregation: 'max' }])).toEqual({
      Europe: [['2023-01-15', '2024-05-01', '2023-01-15'], ['2023-03-01', '2024-05-01', '2024-05-01']],
      Asia: [['2023-07-01', '2024-02-01', '2023-07-01'], ['2023-07-01', '2024-02-01', '2024-02-01']],
      Africa: [[null, null, null], [null, null, null]],
      'Grand total': [['2023-01-15', '2024-02-01', '2023-01-15'], ['2023-07-01', '2024-05-01', '2024-05-01']],
    });
  });

  it('computes Product, Count Numbers, StdDev, and Var', () => {
    const result = cells([
      { field: 'revenue', aggregation: 'product' },
      { field: 'revenue', aggregation: 'countNumbers' },
      { field: 'revenue', aggregation: 'stdDev' },
      { field: 'revenue', aggregation: 'varP' },
    ]);

    expect(result.Europe?.[0]).toEqual([5000, 30, 150000]);
    expect(result.Europe?.[1]).toEqual([2, 1, 3]);
    // 100, 50, 30: mean 60, squared deviations 1600 + 100 + 900 = 2600
    expect(result.Europe?.[2]?.[1]).toBeNull();
    expect(result.Europe?.[2]?.[2]).toBeCloseTo(Math.sqrt(1300), 10);
    expect(result.Europe?.[3]?.[2]).toBeCloseTo(2600 / 3, 10);
    expect(result.Africa?.[1]).toEqual([null, 0, 0]);
  });

  it('keeps stored and flat values apart when they are mixed', () => {
    const result = cells([
      { field: 'revenue', aggregation: 'sum' },
      { field: 'product', aggregation: 'distinctCount' },
      { field: 'revenue', aggregation: 'avg' },
      { field: 'revenue', aggregation: 'median' },
      { field: 'day', aggregation: 'max' },
    ]);

    expect(result['Grand total']).toEqual([
      [170, 80, 250],
      [2, 2, 3],
      [170 / 3, 80 / 3, 250 / 6],
      [50, 30, 35],
      ['2023-07-01', '2024-05-01', '2024-05-01'],
    ]);
  });

  it('nests: every row group aggregates its own source rows', () => {
    const { tree } = computePivot(rows, {
      ...emptyConfig(),
      rows: ['region', 'year'],
      values: [{ field: 'product', aggregation: 'distinctCount' }, { field: 'revenue', aggregation: 'median' }],
    }, fields);
    const europe = tree.find(r => r.label === 'Europe') as PivotRow;

    expect([europe.c1, europe.c2]).toEqual([2, 50]);
    expect(europe.__children?.map(r => [r.label, r.c1, r.c2])).toEqual([['2023', 2, 75], ['2024', 1, 30]]);
  });
});

describe('sorting by a date Min/Max column', () => {
  const dated: SourceRow[] = [
    { region: 'Asia', day: '2024-02-01' },
    { region: 'Oceania', day: 'n/a' },
    { region: 'Europe', day: '2024-05-01' },
    { region: 'Africa', day: null },
    { region: 'America', day: '2023-12-31T23:00' },
  ];

  function sorted(order: 'asc' | 'desc'): string[] {
    const { tree } = computePivot(dated, {
      ...emptyConfig(),
      rows: ['region'],
      values: [{ field: 'day', aggregation: 'max' }],
      sort: { by: 'value', column: 'max:day@grand', order },
    }, fields);

    return tree.map(row => row.label);
  }

  it('sorts ascending by date, empty cells last by label', () => {
    expect(sorted('asc')).toEqual(['America', 'Asia', 'Europe', 'Africa', 'Oceania', 'Grand total']);
  });

  it('sorts descending by date, empty cells still last by label', () => {
    expect(sorted('desc')).toEqual(['Europe', 'Asia', 'America', 'Africa', 'Oceania', 'Grand total']);
  });
});
