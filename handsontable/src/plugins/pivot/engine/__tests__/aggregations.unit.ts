import { accumulate, createAccumulator, finalize } from '../aggregations';
import { RECORDS_FIELD } from '../types';

function run(values: unknown[], agg: Parameters<typeof finalize>[1], field = 'x') {
  const acc = createAccumulator();

  values.forEach(v => accumulate(acc, v));

  return finalize(acc, agg, field);
}

describe('aggregations', () => {
  it('sums, averages, mins, and maxes numeric values only', () => {
    const values = [10, '5', null, '', 'abc', -3, undefined];

    expect(run(values, 'sum')).toBe(12);
    expect(run(values, 'avg')).toBe(4);
    expect(run(values, 'min')).toBe(-3);
    expect(run(values, 'max')).toBe(10);
  });

  it('counts non-empty values, or records for the records field', () => {
    expect(run([1, null, '', 'a', 0], 'count')).toBe(3);
    expect(run([undefined, undefined], 'count', RECORDS_FIELD)).toBe(2);
  });

  it('returns null when there are no rows at all', () => {
    expect(run([], 'count')).toBeNull();
    expect(run([], 'sum')).toBeNull();
  });

  it('returns null for numeric aggregations with no numeric values', () => {
    expect(run(['a', null], 'sum')).toBeNull();
    expect(run(['a', null], 'avg')).toBeNull();
    expect(run(['a', null], 'count')).toBe(1);
  });
});

describe('aggregations – Count Numbers', () => {
  it('counts numeric values only', () => {
    expect(run([2, '3', null, '', 'abc', -4, undefined, '5'], 'countNumbers')).toBe(4);
  });

  it('is zero for rows without a numeric value, empty without rows (like Count)', () => {
    expect(run(['a', null, ''], 'countNumbers')).toBe(0);
    expect(run([], 'countNumbers')).toBeNull();
  });
});
