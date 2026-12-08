/* eslint-disable no-bitwise */
import { computePivot, resolvePivot } from '../computePivot';
import { fallbackSorts } from '../normalizeConfig';
import { legacyComputePivot } from './helpers/legacyPivot';
import {
  type Aggregation, type ColumnKey, type FieldDescriptor, type PivotConfig, type RowSort, type SourceRow, type ValueSpec
} from '../types';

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

const fields: FieldDescriptor[] = [
  { key: 'region', label: 'Region', kind: 'string' },
  { key: 'mixed', label: 'Mixed', kind: 'string' },
  { key: 'year', label: 'Year', kind: 'number' },
  { key: 'day', label: 'Day', kind: 'date' },
  { key: 'tag', label: 'Tag', kind: 'string' },
  { key: 'amount', label: 'Amount', kind: 'number' },
  { key: 'price', label: 'Price', kind: 'number' },
];
/**
 * The aggregations the legacy engine knows, in their original order (the random picks depend on it).
 */
const LEGACY_AGGREGATIONS: Aggregation[] = ['sum', 'avg', 'count', 'min', 'max'];
const GROUPING = ['region', 'mixed', 'year', 'day', 'tag'];
const VALUE_FIELDS = ['amount', 'price', 'region', 'year', '*'];

function pick<T>(random: () => number, list: readonly T[]): T {
  return list[Math.floor(random() * list.length)] as T;
}

function makeRows(random: () => number, count: number): SourceRow[] {
  const rows: SourceRow[] = [];

  for (let i = 0; i < count; i += 1) {
    rows.push({
      region: pick(random, ['Europe', 'Asia', 'Africa', '', null, undefined, 'total', 'a › b']),
      mixed: pick(random, [1, '1', 2, '2', 'x', null, 0, '']),
      year: pick(random, [2022, 2023, 2024, null]),
      day: pick(random, ['2024-01-02', '2023-12-31', '2024-01-10', null]),
      tag: pick(random, ['t1', 't2', 't3', 't4', 't5', 't6']),
      amount: pick(random, [Math.round(random() * 100), -3, 0, null, '', '12', ' ', 'n/a', 2.5, Infinity]),
      price: random() < 0.1 ? null : Math.round(random() * 10000) / 100,
    });
  }

  return rows;
}

function makeConfig(random: () => number): PivotConfig {
  const shuffled = [...GROUPING].sort(() => random() - 0.5);
  const rowCount = Math.floor(random() * 4);
  const columnCount = Math.floor(random() * 4);
  const rows = shuffled.slice(0, rowCount);
  const columns = shuffled.slice(rowCount, rowCount + columnCount);
  const values: ValueSpec[] = [];

  for (let i = Math.floor(random() * 4); i > 0; i -= 1) {
    const field = pick(random, VALUE_FIELDS);
    const aggregation = field === '*' ? 'count' : pick(random, LEGACY_AGGREGATIONS);

    if (!values.some(v => v.field === field && v.aggregation === aggregation)) {
      values.push({ field, aggregation });
    }
  }

  return { rows, columns, values, sort: null };
}

function makeSort(random: () => number, columnKeys: ColumnKey[]): RowSort | null {
  const order = random() < 0.5 ? 'asc' : 'desc';
  const choice = random();

  if (choice < 0.2) {
    return null;
  }

  if (choice < 0.4) {
    return { by: 'label', order };
  }

  if (choice < 0.5) {
    return { by: 'value', column: 'sum:gone@grand', order };
  }

  return { by: 'value', column: pick(random, columnKeys), order };
}

describe('computePivot – equivalence with the pre-rewrite engine', () => {
  it('produces identical results for 400 random datasets and configs', () => {
    const random = prng(20261013);

    for (let i = 0; i < 400; i += 1) {
      const rows = makeRows(random, Math.floor(random() * 300));
      const base = makeConfig(random);
      // The sort only picks a column; the keys do not depend on it and are compared in full below.
      const config = { ...base, sort: makeSort(random, computePivot(rows, base, fields).columnKeys) };

      // Vitest failure message: `JSON.stringify(config)`.
      expect(computePivot(rows, config, fields)).toStrictEqual(
        legacyComputePivot(rows, config, fields)
      );
    }
  });

  it('resolvePivot equals computing, falling the sort back, and computing again', () => {
    const random = prng(7);

    for (let i = 0; i < 200; i += 1) {
      const rows = makeRows(random, Math.floor(random() * 200));
      const base = makeConfig(random);
      // The sort only picks a column; the keys do not depend on it and are compared in full below.
      const config = { ...base, sort: makeSort(random, computePivot(rows, base, fields).columnKeys) };
      const fixed = fallbackSorts(config, legacyComputePivot(rows, config, fields).columnKeys);
      const resolved = resolvePivot(rows, config, fields);

      if (fixed === config) {
        expect(resolved.config).toBe(config);
      }

      expect(resolved.config).toStrictEqual(fixed);
      // Vitest failure message: `JSON.stringify(config)`.
      expect(resolved.result).toStrictEqual(legacyComputePivot(rows, fixed, fields));
    }
  });
});
