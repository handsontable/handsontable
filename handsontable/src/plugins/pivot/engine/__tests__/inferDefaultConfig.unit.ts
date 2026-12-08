import { generateSales } from './fixtures';
import { inferDefaultConfig } from '../inferDefaultConfig';
import type { FieldDescriptor } from '../types';

describe('inferDefaultConfig', () => {
  it('picks region / no column / sum of revenue for the sales dataset (no number field has 2 to 12 values)', () => {
    const { data, fields } = generateSales();

    expect(inferDefaultConfig(data, fields)).toEqual({
      rows: ['region'], columns: [], values: [{ field: 'revenue', aggregation: 'sum' }],
    });
  });

  it('returns no rows when there is no string field', () => {
    const fields: FieldDescriptor[] = [{ key: 'n', label: 'N', kind: 'number' }];

    expect(inferDefaultConfig([{ n: 1 }, { n: 2 }], fields).rows).toEqual([]);
  });

  it('returns no column when no number field has 2 to 12 distinct values', () => {
    const fields: FieldDescriptor[] = [
      { key: 's', label: 'S', kind: 'string' },
      { key: 'a', label: 'A', kind: 'number' },
      { key: 'b', label: 'B', kind: 'number' },
    ];
    const rows = Array.from({ length: 30 }, (_, i) => ({ s: 'x', a: 1, b: i }));
    const result = inferDefaultConfig(rows, fields);

    expect(result.columns).toEqual([]);
    expect(result.values).toEqual([{ field: 'b', aggregation: 'sum' }]);
  });

  it('returns no values when the only number field is the column', () => {
    const fields: FieldDescriptor[] = [
      { key: 's', label: 'S', kind: 'string' },
      { key: 'y', label: 'Y', kind: 'number' },
    ];
    const result = inferDefaultConfig([{ s: 'a', y: 1 }, { s: 'b', y: 2 }], fields);

    expect(result).toEqual({ rows: ['s'], columns: ['y'], values: [] });
  });
});
