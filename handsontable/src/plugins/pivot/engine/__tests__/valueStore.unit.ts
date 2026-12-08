/* eslint-disable no-bitwise */
import { addToEntry, createEntry, dateTime, finalizeEntry, storeKindOf, type StoreKind } from '../valueStore';
import type { Aggregation, FieldDescriptor } from '../types';

function run(values: unknown[], kind: StoreKind, aggregation: Aggregation = 'count') {
  const entry = createEntry(kind);

  values.forEach(v => addToEntry(entry, kind, v));

  return finalizeEntry(entry, kind, aggregation);
}

function moments(values: unknown[], aggregation: Aggregation) {
  return run(values, 'moments', aggregation);
}

function prng(seed: number): () => number {
  let state = seed >>> 0;

  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;

    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);

    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The textbook two-pass variance (sum of squared deviations from the mean), as the reference.
 */
function twoPass(values: number[]) {
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const m2 = values.reduce((a, b) => a + ((b - mean) ** 2), 0);

  return { varP: m2 / values.length, var: m2 / (values.length - 1) };
}

const fields: FieldDescriptor[] = [
  { key: 'product', label: 'Product', kind: 'string' },
  { key: 'revenue', label: 'Revenue', kind: 'number' },
  { key: 'day', label: 'Day', kind: 'date' },
];

describe('valueStore – which values use it', () => {
  it('stores Distinct Count, Median, Min/Max of a date field, Product, StdDev, and Var only', () => {
    expect(storeKindOf({ field: 'product', aggregation: 'distinctCount' }, fields)).toBe('distinct');
    expect(storeKindOf({ field: 'revenue', aggregation: 'median' }, fields)).toBe('median');
    expect(storeKindOf({ field: 'day', aggregation: 'min' }, fields)).toBe('dateMin');
    expect(storeKindOf({ field: 'day', aggregation: 'max' }, fields)).toBe('dateMax');
    expect(storeKindOf({ field: 'revenue', aggregation: 'product' }, fields)).toBe('moments');
    expect(storeKindOf({ field: 'revenue', aggregation: 'stdDev' }, fields)).toBe('moments');
    expect(storeKindOf({ field: 'revenue', aggregation: 'stdDevP' }, fields)).toBe('moments');
    expect(storeKindOf({ field: 'revenue', aggregation: 'var' }, fields)).toBe('moments');
    expect(storeKindOf({ field: 'revenue', aggregation: 'varP' }, fields)).toBe('moments');
    expect(storeKindOf({ field: 'revenue', aggregation: 'min' }, fields)).toBeNull();
    expect(storeKindOf({ field: 'revenue', aggregation: 'countNumbers' }, fields)).toBeNull();
    expect(storeKindOf({ field: 'revenue', aggregation: 'sum' }, fields)).toBeNull();
    expect(storeKindOf({ field: 'day', aggregation: 'count' }, fields)).toBeNull();
  });
});

describe('valueStore – Distinct Count', () => {
  it('counts distinct non-empty values as the engine groups them', () => {
    expect(run(['a', 'a', 'b', null, '', undefined, 2023, '2023', 2023], 'distinct')).toBe(4);
  });

  it('is zero for rows with only empty values, empty without an entry', () => {
    expect(run([null, ''], 'distinct')).toBe(0);
    expect(finalizeEntry(undefined, 'distinct', 'distinctCount')).toBeNull();
  });
});

describe('valueStore – Median', () => {
  it('takes the middle value of an odd count', () => {
    expect(run([5, '1', 'x', null, 3], 'median')).toBe(3);
  });

  it('takes the mean of the two middle values of an even count', () => {
    expect(run([10, 1, 4, 3], 'median')).toBe(3.5);
  });

  it('matches a sort-based median on random data, with duplicates and sorted runs', () => {
    const random = prng(11);

    for (let length = 1; length <= 300; length += 1) {
      const pool = length % 3 === 0 ? 5 : 1000;
      const numbers = Array.from({ length }, () => Math.floor(random() * pool) - (pool / 2));

      if (length % 7 === 0) {
        numbers.sort((x, y) => x - y);
      }

      const sorted = [...numbers].sort((x, y) => x - y);
      const middle = length >> 1;
      const expected = length % 2 === 1 ? sorted[middle] : (
        (sorted[middle - 1] as number) + (sorted[middle] as number)
      ) / 2;

      expect(run(numbers, 'median')).toBe(expected);
    }
  });

  it('grows past its initial capacity', () => {
    expect(run(Array.from({ length: 101 }, (_, i) => 100 - i), 'median')).toBe(50);
  });

  it('is empty without a numeric value', () => {
    expect(run(['x', null], 'median')).toBeNull();
    expect(finalizeEntry(undefined, 'median', 'median')).toBeNull();
  });
});

describe('valueStore – Min/Max of a date field', () => {
  const days = ['2024-01-10', 'not a date', '2023-12-31', null, '2024-02-30', '2024-03-01', ''];

  it('returns the stored string of the earliest and latest date, skipping unparseable values', () => {
    expect(run(days, 'dateMin')).toBe('2023-12-31');
    expect(run(days, 'dateMax')).toBe('2024-03-01');
  });

  it('compares times within a day', () => {
    expect(run(['2024-01-10T10:00', '2024-01-10 09:30:15', '2024-01-10T23:59:59.5Z'], 'dateMin')).toBe(
      '2024-01-10 09:30:15'
    );
    expect(run(['2024-01-10T10:00', '2024-01-10 09:30:15', '2024-01-10T23:59:59.5Z'], 'dateMax')).toBe(
      '2024-01-10T23:59:59.5Z'
    );
  });

  it('keeps the first of equal dates', () => {
    expect(run(['2024-01-10', ' 2024-01-10 '], 'dateMin')).toBe('2024-01-10');
    expect(run(['2024-01-10', ' 2024-01-10 '], 'dateMax')).toBe('2024-01-10');
  });

  it('is empty without a parseable date', () => {
    expect(run(['x', null, 20240110], 'dateMin')).toBeNull();
    expect(finalizeEntry(undefined, 'dateMax', 'max')).toBeNull();
  });

  it('parses ISO dates and date-times, and nothing else', () => {
    expect(dateTime('2024-01-10')).toBe(Date.UTC(2024, 0, 10));
    expect(dateTime('2024-01-10T10:20:30.5')).toBe(Date.UTC(2024, 0, 10, 10, 20, 30, 500));
    expect(dateTime('2024-02-29')).toBe(Date.UTC(2024, 1, 29));
    expect(dateTime('2023-02-29')).toBeNull();
    expect(dateTime('2024-13-01')).toBeNull();
    expect(dateTime('2024-01-10T25:00')).toBeNull();
    expect(dateTime('10/01/2024')).toBeNull();
    expect(dateTime(Date.UTC(2024, 0, 10))).toBeNull();
    expect(dateTime(null)).toBeNull();
  });
});

describe('valueStore – Product, StdDev, Var', () => {
  const values = [2, '3', null, '', 'abc', -4, undefined, '5'];

  it('multiplies numeric values only', () => {
    expect(moments(values, 'product')).toBe(-120);
    expect(moments([0, 7], 'product')).toBe(0);
  });

  it('computes sample and population variance and standard deviation', () => {
    // 2, 3, -4, 5: mean 1.5, squared deviations 0.25 + 2.25 + 30.25 + 12.25 = 45
    expect(moments(values, 'varP')).toBeCloseTo(45 / 4, 12);
    expect(moments(values, 'var')).toBeCloseTo(45 / 3, 12);
    expect(moments(values, 'stdDevP')).toBeCloseTo(Math.sqrt(45 / 4), 12);
    expect(moments(values, 'stdDev')).toBeCloseTo(Math.sqrt(45 / 3), 12);
  });

  it('leaves the sample ones empty below two numeric values, the population ones zero for one', () => {
    expect(moments([7, 'x', null], 'stdDev')).toBeNull();
    expect(moments([7, 'x', null], 'var')).toBeNull();
    expect(moments([7], 'stdDevP')).toBe(0);
    expect(moments([7], 'varP')).toBe(0);
  });

  it('leaves every one empty without a numeric value', () => {
    for (const aggregation of ['product', 'stdDev', 'stdDevP', 'var', 'varP'] as const) {
      expect(moments(['a', null, ''], aggregation)).toBeNull();
      expect(finalizeEntry(undefined, 'moments', aggregation)).toBeNull();
    }
  });

  it('matches a naive two-pass variance on random data, also far from zero (Welford)', () => {
    const random = prng(7);

    for (const offset of [0, 1e9]) {
      const numbers = Array.from({ length: 5000 }, () => offset + (Math.round(random() * 1e6) / 100));
      const expected = twoPass(numbers);

      expect(moments(numbers, 'var') as number / expected.var).toBeCloseTo(1, 9);
      expect(moments(numbers, 'varP') as number / expected.varP).toBeCloseTo(1, 9);
    }
  });
});
