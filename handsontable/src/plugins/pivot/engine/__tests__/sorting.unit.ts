import { computePivot } from '../computePivot';
import { emptyConfig, type FieldDescriptor, type PivotConfig, type SourceRow } from '../types';

const fields: FieldDescriptor[] = [
  { key: 'region', label: 'Region', kind: 'string' },
  { key: 'product', label: 'Product', kind: 'string' },
  { key: 'year', label: 'Year', kind: 'number' },
  { key: 'quarter', label: 'Quarter', kind: 'number' },
  { key: 'revenue', label: 'Revenue', kind: 'number' },
];

const rows: SourceRow[] = [
  { region: 'A', product: 'p1', year: 2023, quarter: 1, revenue: 10 },
  { region: 'A', product: 'p2', year: 2024, quarter: 2, revenue: 40 },
  { region: 'B', product: 'p1', year: 2023, quarter: 2, revenue: 30 },
  { region: 'C', product: 'p1', year: 2024, quarter: 1, revenue: 30 },
  { region: null, product: 'p1', year: 2024, quarter: 1, revenue: 99 },
  { region: 'D', product: 'p1', year: 2023, quarter: 1, revenue: null },
];

function pivot(partial: Partial<PivotConfig>) {
  return computePivot(rows, {
    ...emptyConfig(),
    rows: ['region'],
    values: [{ field: 'revenue', aggregation: 'sum' }],
    ...partial,
  }, fields);
}

const labels = (r: ReturnType<typeof pivot>) => r.tree.map(x => x.label);

describe('computePivot – sorting', () => {
  it('sorts by label descending, keeping (blank) and Grand total last', () => {
    expect(labels(pivot({ sort: { by: 'label', order: 'desc' } })))
      .toEqual(['D', 'C', 'B', 'A', '(blank)', 'Grand total']);
  });

  it('sorts by a grand total value, empty aggregates last, ties by label', () => {
    const result = pivot({ sort: { by: 'value', column: 'sum:revenue@grand', order: 'desc' } });

    expect(labels(result)).toEqual(['A', 'B', 'C', 'D', '(blank)', 'Grand total']);
  });

  it('sorts ascending by value with empty aggregates still last', () => {
    const result = pivot({ sort: { by: 'value', column: 'sum:revenue@grand', order: 'asc' } });

    expect(labels(result)).toEqual(['B', 'C', 'A', 'D', '(blank)', 'Grand total']);
  });

  it('gives each copy of a repeated value its own column, labels, and sort', () => {
    const sum = { field: 'revenue', aggregation: 'sum' as const };
    const result = pivot(
      { columns: ['year'], values: [sum, sum], sort: { by: 'value', column: 'sum#2:revenue@grand', order: 'asc' } }
    );

    expect(result.columnKeys).toEqual([
      'label',
      'sum:revenue@"2023"',
      'sum#2:revenue@"2023"',
      'sum:revenue@"2024"',
      'sum#2:revenue@"2024"',
      'sum:revenue@grand',
      'sum#2:revenue@grand',
    ]);
    expect(result.nestedHeaders.at(-1)?.slice(1, 3)).toEqual(['Sum of Revenue', 'Sum of Revenue 2']);
    expect(labels(result)).toEqual(['B', 'C', 'A', 'D', '(blank)', 'Grand total']);
    expect(result.tree[0]?.c5).toBe(30);
    expect(result.tree[0]?.c6).toBe(30);
  });

  it('sorts by a per-column-value column', () => {
    const result = pivot({ columns: ['year'], sort: { by: 'value', column: 'sum:revenue@"2023"', order: 'desc' } });

    expect(labels(result).slice(0, 3)).toEqual(['B', 'A', 'C']);
  });

  it('applies the table sort at every row level', () => {
    const result = pivot({ rows: ['region', 'product'], sort: { by: 'label', order: 'desc' } });

    expect(labels(result)[0]).toBe('D');
    expect(result.tree.find(r => r.label === 'A')?.__children?.map(c => c.label)).toEqual(['p2', 'p1']);
  });

  it('orders column values A–Z within their parent, totals last in their group', () => {
    const result = pivot({ columns: ['year', 'quarter'] });

    expect(result.columnKeys).toEqual([
      'label',
      'sum:revenue@"2023" › "1"', 'sum:revenue@"2023" › "2"', 'sum:revenue@"2023" › total',
      'sum:revenue@"2024" › "1"', 'sum:revenue@"2024" › "2"', 'sum:revenue@"2024" › total',
      'sum:revenue@grand',
    ]);
  });

  it('keeps column values A–Z whatever the row sort', () => {
    const result = pivot({ columns: ['year'], sort: { by: 'label', order: 'desc' } });

    expect(result.columnKeys).toEqual(['label', 'sum:revenue@"2023"', 'sum:revenue@"2024"', 'sum:revenue@grand']);
  });

  it('keeps a blank column value last', () => {
    const blankFirst: SourceRow[] = [{ region: 'A', product: null, year: 2023, quarter: 1, revenue: 1 }, ...rows];
    const result = computePivot(blankFirst, {
      ...emptyConfig(), rows: ['region'], columns: ['product'], values: [{ field: 'revenue', aggregation: 'sum' }],
    }, fields);

    expect(result.columnKeys.at(-2)).toMatch(/blank|\(blank\)/i);
  });

  it('sorts rows by a subtotal column and by a nested leaf column', () => {
    const bySubtotal = pivot(
      { columns: ['year', 'quarter'], sort: { by: 'value', column: 'sum:revenue@"2024" › total', order: 'desc' } }
    );

    expect(labels(bySubtotal).slice(0, 2)).toEqual(['A', 'C']);

    const byLeaf = pivot(
      { columns: ['year', 'quarter'], sort: { by: 'value', column: 'sum:revenue@"2023" › "2"', order: 'desc' } }
    );

    expect(labels(byLeaf)[0]).toBe('B');
  });
});
