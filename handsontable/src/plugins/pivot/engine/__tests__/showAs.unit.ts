import { buildColumnLayout } from '../columnLayout';
import { computePivot } from '../computePivot';
import { BLANK, displayLabel } from '../labels';
import { applyShowAs } from '../showAs';
import type { FieldDescriptor, PivotConfig, PivotRow, ShowAs, SourceRow, ValueSpec } from '../types';

const fields: FieldDescriptor[] = [
  { key: 'region', label: 'Region', kind: 'string' },
  { key: 'country', label: 'Country', kind: 'string' },
  { key: 'year', label: 'Year', kind: 'number' },
  { key: 'quarter', label: 'Quarter', kind: 'string' },
  { key: 'revenue', label: 'Revenue', kind: 'number' },
];

// First-seen order differs from label order on purpose (South before North, Norway before Finland,
// Peru before Chile): sibling sequences must follow the label order.
const rows: SourceRow[] = [
  { region: 'South', country: 'Peru', year: 2023, quarter: 'Q2', revenue: 8 },
  { region: 'South', country: 'Peru', year: 2024, quarter: 'Q1', revenue: 12 },
  { region: 'North', country: 'Norway', year: 2023, quarter: 'Q1', revenue: 10 },
  { region: 'North', country: 'Norway', year: 2023, quarter: 'Q2', revenue: 20 },
  { region: 'North', country: 'Norway', year: 2024, quarter: 'Q1', revenue: 30 },
  { region: 'North', country: 'Finland', year: 2023, quarter: 'Q1', revenue: 5 },
  { region: 'North', country: 'Finland', year: 2024, quarter: 'Q2', revenue: 15 },
  { region: 'South', country: 'Chile', year: 2024, quarter: 'Q1', revenue: 4 },
  { region: 'South', country: 'Chile', year: 2024, quarter: 'Q2', revenue: 6 },
];

type Cells = (number | null)[];

/**
 * Sum of Revenue, hand-computed. Columns: 2023 › Q1, 2023 › Q2, 2023 Total, 2024 › Q1, 2024 › Q2,
 * 2024 Total, Grand total.
 */
const RAW: Record<string, Cells> = {
  North: [15, 20, 35, 30, 15, 45, 80],
  'North › Finland': [5, null, 5, null, 15, 15, 20],
  'North › Norway': [10, 20, 30, 30, null, 30, 60],
  South: [null, 8, 8, 16, 6, 22, 30],
  'South › Chile': [null, null, null, 4, 6, 10, 10],
  'South › Peru': [null, 8, 8, 12, null, 12, 20],
  'Grand total': [15, 28, 43, 46, 21, 67, 110],
};
const PATHS = Object.keys(RAW);
const n = null;

function config(values: ValueSpec[], sort: PivotConfig['sort'] = null): PivotConfig {
  return { rows: ['region', 'country'], columns: ['year', 'quarter'], values, sort };
}

/**
 * Flattens the tree into `"North › Finland" → row`, Grand total as "Grand total".
 */
function byPath(tree: PivotRow[]): Map<string, PivotRow> {
  const map = new Map<string, PivotRow>();
  const walk = (list: PivotRow[]) => list.forEach((row) => {
    map.set(row.__kind === 'grandTotal' ? 'Grand total' : row.__path.map(displayLabel).join(' › '), row);
    walk(row.__children ?? []);
  });

  walk(tree);

  return map;
}

/**
 * Computes Sum of Revenue and Sum of Revenue with `showAs` side by side; checks the plain value is
 * untouched and returns the shown cells of every row.
 */
function shown(showAs: ShowAs, source: SourceRow[] = rows): Record<string, Cells> {
  const result = computePivot(source, config([
    { field: 'revenue', aggregation: 'sum' },
    { field: 'revenue', aggregation: 'sum', showAs },
  ]), fields);
  const out: Record<string, Cells> = {};

  for (const [path, row] of byPath(result.tree)) {
    const plain: Cells = [];
    const cells: Cells = [];

    for (let column = 1; column < result.columnKeys.length; column += 2) {
      plain.push(row[`c${column}`] as number | null);
      cells.push(row[`c${column + 1}`] as number | null);
    }

    if (source === rows) {
      // Vitest failure message: `plain value of ${path}`.
      expect(plain).toEqual(RAW[path]);
    }

    out[path] = cells;
  }

  return out;
}

function map(fn: (path: string, value: number, column: number) => number | null): Record<string, Cells> {
  return Object.fromEntries(
    PATHS.map(path => [path, (RAW[path] as Cells).map((v, c) => (v === null ? null : fn(path, v, c)))])
  );
}

const raw = (path: string, column: number) => (RAW[path] as Cells)[column] as number;

describe('applyShowAs', () => {
  it('keeps the column layout of the fixture', () => {
    const layout = buildColumnLayout(rows, config([{ field: 'revenue', aggregation: 'sum' }]), fields);

    expect(layout.columnKeys.slice(1)).toEqual([
      'sum:revenue@"2023" › "Q1"', 'sum:revenue@"2023" › "Q2"', 'sum:revenue@"2023" › total',
      'sum:revenue@"2024" › "Q1"', 'sum:revenue@"2024" › "Q2"', 'sum:revenue@"2024" › total',
      'sum:revenue@grand',
    ]);
  });

  it('leaves values without showAs untouched and exits before reading the layout', () => {
    const tree: PivotRow[] = [{ label: 'Grand total', __kind: 'grandTotal', __path: [], c1: 3 }];
    const layout = buildColumnLayout(rows, config([{ field: 'revenue', aggregation: 'sum' }]), fields);
    const guarded = { ...layout, get columnKeys(): never { throw new Error('read'); } };

    expect(() => applyShowAs(tree, config([{ field: 'revenue', aggregation: 'sum' }]), guarded, fields)).not.toThrow();
    expect(tree[0]?.c1).toBe(3);
  });

  it('% of Grand Total', () => {
    expect(shown({ type: 'percentOfGrandTotal' })).toEqual(map((_, v) => v / 110));
  });

  it('% of Column Total', () => {
    expect(shown({ type: 'percentOfColumnTotal' })).toEqual(map((_, v, c) => v / raw('Grand total', c)));
  });

  it('% of Row Total', () => {
    expect(shown({ type: 'percentOfRowTotal' })).toEqual(map((path, v) => v / raw(path, 6)));
  });

  it('% of Parent Row Total (top level and Grand total divide by the Grand total row)', () => {
    const parent: Record<string, string> = {
      North: 'Grand total',
      South: 'Grand total',
      'Grand total': 'Grand total',
      'North › Finland': 'North',
      'North › Norway': 'North',
      'South › Chile': 'South',
      'South › Peru': 'South',
    };

    expect(shown({ type: 'percentOfParentRowTotal' })).toEqual(map((path, v, c) => v / raw(parent[path] as string, c)));
    expect(shown({ type: 'percentOfParentRowTotal' })['Grand total']).toEqual([1, 1, 1, 1, 1, 1, 1]);
  });

  it('% of Parent Column Total (quarters by their year, years and Grand total by Grand total)', () => {
    const parent = [2, 2, 6, 5, 5, 6, 6];

    expect(shown({ type: 'percentOfParentColumnTotal' })).toEqual(
      map((path, v, c) => v / raw(path, parent[c] as number))
    );
    expect(shown({ type: 'percentOfParentColumnTotal' }).North).toEqual(
      [15 / 35, 20 / 35, 35 / 80, 30 / 45, 15 / 45, 45 / 80, 1]
    );
  });

  describe('% of Parent Total', () => {
    it('with a row base field: 100% on its level, the ratio below, empty above', () => {
      expect(shown({ type: 'percentOfParentTotal', field: 'region' })).toEqual({
        North: [1, 1, 1, 1, 1, 1, 1],
        'North › Finland': [5 / 15, n, 5 / 35, n, 15 / 15, 15 / 45, 20 / 80],
        'North › Norway': [10 / 15, 20 / 20, 30 / 35, 30 / 30, n, 30 / 45, 60 / 80],
        South: [n, 1, 1, 1, 1, 1, 1],
        'South › Chile': [n, n, n, 4 / 16, 6 / 6, 10 / 22, 10 / 30],
        'South › Peru': [n, 8 / 8, 8 / 8, 12 / 16, n, 12 / 22, 20 / 30],
        'Grand total': [n, n, n, n, n, n, n],
      });
    });

    it('with an inner row base field: groups and Grand total empty', () => {
      expect(shown({ type: 'percentOfParentTotal', field: 'country' })).toEqual(
        map(path => (path.includes(' › ') ? 1 : null))
      );
    });

    it('with a column base field: 100% on its level, the ratio below, empty above', () => {
      const result = shown({ type: 'percentOfParentTotal', field: 'year' });

      expect(result.North).toEqual([15 / 35, 20 / 35, 1, 30 / 45, 15 / 45, 1, n]);
      expect(result['South › Chile']).toEqual([n, n, n, 4 / 10, 6 / 10, 1, n]);
      expect(result['Grand total']).toEqual([15 / 43, 28 / 43, 1, 46 / 67, 21 / 67, 1, n]);
    });

    it('with the inner column base field: year totals and Grand total empty', () => {
      expect(shown({ type: 'percentOfParentTotal', field: 'quarter' })).toEqual(
        map((_, __, c) => ([2, 5, 6].includes(c) ? null : 1))
      );
    });
  });

  describe('Difference From', () => {
    it('year (previous): the first year is its own base (empty), Grand total column empty', () => {
      expect(shown({ type: 'differenceFrom', field: 'year', item: { kind: 'previous' } })).toEqual({
        North: [n, n, n, 30 - 15, 15 - 20, 45 - 35, n],
        'North › Finland': [n, n, n, n, n, 15 - 5, n],
        'North › Norway': [n, n, n, 30 - 10, n, 30 - 30, n],
        South: [n, n, n, n, 6 - 8, 22 - 8, n],
        'South › Chile': [n, n, n, n, n, n, n],
        'South › Peru': [n, n, n, n, n, 12 - 8, n],
        'Grand total': [n, n, n, 46 - 15, 21 - 28, 67 - 43, n],
      });
    });

    it('year (next): the last year is its own base', () => {
      const result = shown({ type: 'differenceFrom', field: 'year', item: { kind: 'next' } });

      expect(result.North).toEqual([15 - 30, 20 - 15, 35 - 45, n, n, n, n]);
      expect(result['Grand total']).toEqual([15 - 46, 28 - 21, 43 - 67, n, n, n, n]);
    });

    it('a row base item value; a missing base cell is empty', () => {
      // South › Chile and South › Peru have no North › Chile / North › Peru to compare with.
      expect(shown({ type: 'differenceFrom', field: 'region', item: { kind: 'value', key: 'North' } })).toEqual({
        North: [n, n, n, n, n, n, n],
        'North › Finland': [n, n, n, n, n, n, n],
        'North › Norway': [n, n, n, n, n, n, n],
        South: [n, 8 - 20, 8 - 35, 16 - 30, 6 - 15, 22 - 45, 30 - 80],
        'South › Chile': [n, n, n, n, n, n, n],
        'South › Peru': [n, n, n, n, n, n, n],
        'Grand total': [n, n, n, n, n, n, n],
      });
    });

    it('a base item value that does not exist empties every cell', () => {
      const result = shown({ type: 'differenceFrom', field: 'year', item: { kind: 'value', key: 2022 } });

      expect(Object.values(result).flat().every(v => v === null)).toBe(true);
    });
  });

  it('% Of country (next): the base cell shows 100%, group rows and Grand total empty', () => {
    expect(shown({ type: 'percentOf', field: 'country', item: { kind: 'next' } })).toEqual({
      North: [n, n, n, n, n, n, n],
      'North › Finland': [5 / 10, n, 5 / 30, n, n, 15 / 30, 20 / 60],
      'North › Norway': [1, 1, 1, 1, n, 1, 1],
      South: [n, n, n, n, n, n, n],
      'South › Chile': [n, n, n, 4 / 12, n, 10 / 12, 10 / 20],
      'South › Peru': [n, 1, 1, 1, n, 1, 1],
      'Grand total': [n, n, n, n, n, n, n],
    });
  });

  it('% Of year (previous): the first year is its own base (100%)', () => {
    const result = shown({ type: 'percentOf', field: 'year', item: { kind: 'previous' } });

    expect(result.North).toEqual([1, 1, 1, 30 / 15, 15 / 20, 45 / 35, n]);
    expect(result.South).toEqual([n, 1, 1, n, 6 / 8, 22 / 8, n]);
  });

  it('% Difference From year 2023 (a number base item matches the column label)', () => {
    expect(shown({ type: 'percentDifferenceFrom', field: 'year', item: { kind: 'value', key: 2023 } })).toEqual({
      North: [n, n, n, (30 - 15) / 15, (15 - 20) / 20, (45 - 35) / 35, n],
      'North › Finland': [n, n, n, n, n, (15 - 5) / 5, n],
      'North › Norway': [n, n, n, (30 - 10) / 10, n, (30 - 30) / 30, n],
      South: [n, n, n, n, (6 - 8) / 8, (22 - 8) / 8, n],
      'South › Chile': [n, n, n, n, n, n, n],
      'South › Peru': [n, n, n, n, n, (12 - 8) / 8, n],
      'Grand total': [n, n, n, (46 - 15) / 15, (21 - 28) / 28, (67 - 43) / 43, n],
    });
  });

  it('Running Total In country: in label order, restarting under each region', () => {
    expect(shown({ type: 'runningTotalIn', field: 'country' })).toEqual({
      North: [n, n, n, n, n, n, n],
      'North › Finland': [5, n, 5, n, 15, 15, 20],
      'North › Norway': [5 + 10, 20, 5 + 30, 30, n, 15 + 30, 20 + 60],
      South: [n, n, n, n, n, n, n],
      'South › Chile': [n, n, n, 4, 6, 10, 10],
      'South › Peru': [n, 8, 8, 4 + 12, n, 10 + 12, 10 + 20],
      'Grand total': [n, n, n, n, n, n, n],
    });
  });

  it('Running Total In year: along the years, per quarter', () => {
    const result = shown({ type: 'runningTotalIn', field: 'year' });

    expect(result.North).toEqual([15, 20, 35, 15 + 30, 20 + 15, 35 + 45, n]);
    expect(result['South › Peru']).toEqual([n, 8, 8, 12, n, 8 + 12, n]);
  });

  it('% Running Total In year', () => {
    const result = shown({ type: 'percentRunningTotalIn', field: 'year' });

    expect(result.North).toEqual([15 / 45, 20 / 35, 35 / 80, 1, 1, 1, n]);
    expect(result['South › Chile']).toEqual([n, n, n, 1, 1, 1, n]);
    expect(result['Grand total']).toEqual([15 / 61, 28 / 49, 43 / 110, 1, 1, 1, n]);
  });

  it('Rank Smallest to Largest region: compared at the same position on every other field', () => {
    const result = shown({ type: 'rankAscending', field: 'region' });

    expect(result.North).toEqual([1, 2, 2, 2, 2, 2, 2]);
    expect(result.South).toEqual([n, 1, 1, 1, 1, 1, 1]);
    // Each country exists under one region only: a sequence of one.
    expect(result['North › Finland']).toEqual([1, n, 1, n, 1, 1, 1]);
    expect(result['Grand total']).toEqual([n, n, n, n, n, n, n]);
  });

  describe('ties, empty cells, and division by zero', () => {
    const tied: SourceRow[] = [
      { region: 'A', country: 'a', year: 2023, quarter: 'Q1', revenue: 30 },
      { region: 'A', country: 'b', year: 2023, quarter: 'Q1', revenue: 20 },
      { region: 'A', country: 'c', year: 2023, quarter: 'Q1', revenue: 10 },
      { region: 'A', country: 'd', year: 2023, quarter: 'Q1', revenue: 20 },
      { region: 'A', country: 'e', year: 2023, quarter: 'Q1', revenue: null },
    ];
    const column = (result: Record<string, Cells>, c: number) => ['A › a', 'A › b', 'A › c', 'A › d', 'A › e'].map(
      p => result[p]?.[c]
    );

    it('ranks share a rank on ties (1, 2, 2, 4); empty cells get no rank', () => {
      expect(column(shown({ type: 'rankDescending', field: 'country' }, tied), 0)).toEqual([1, 2, 4, 2, n]);
      expect(column(shown({ type: 'rankAscending', field: 'country' }, tied), 0)).toEqual([4, 2, 1, 2, n]);
    });

    it('an empty cell stays empty in a running total', () => {
      expect(column(shown({ type: 'runningTotalIn', field: 'country' }, tied), 0)).toEqual([30, 50, 60, 80, n]);
    });

    const zero: SourceRow[] = [
      { region: 'A', country: 'a', year: 2023, quarter: 'Q1', revenue: 5 },
      { region: 'A', country: 'a', year: 2024, quarter: 'Q1', revenue: -5 },
      { region: 'A', country: 'b', year: 2023, quarter: 'Q1', revenue: 0 },
      { region: 'A', country: 'b', year: 2024, quarter: 'Q1', revenue: 3 },
    ];

    it('a zero divisor gives an empty cell', () => {
      expect(shown({ type: 'percentOfRowTotal' }, zero)['A › a']).toEqual([n, n, n, n, n]);
      expect(shown({ type: 'percentRunningTotalIn', field: 'year' }, zero)['A › a']).toEqual([n, n, n, n, n]);
      expect(
        shown({ type: 'percentDifferenceFrom', field: 'country', item: { kind: 'value', key: 'b' } }, zero)['A › a']
      ).toEqual([n, n, (-5 - 3) / 3, (-5 - 3) / 3, (0 - 3) / 3]);
    });
  });

  it('matches a BLANK base item to the (blank) row', () => {
    const source: SourceRow[] = [
      { region: 'A', country: '', year: 2023, quarter: 'Q1', revenue: 4 },
      { region: 'A', country: 'x', year: 2023, quarter: 'Q1', revenue: 10 },
    ];
    const result = shown({ type: 'differenceFrom', field: 'country', item: { kind: 'value', key: BLANK } }, source);

    expect(result['A › x']).toEqual([6, 6, 6]);
    expect(result['A › (blank)']).toEqual([n, n, n]);
  });

  it('works without column fields', () => {
    const result = computePivot(rows, {
      rows: ['region'],
      columns: [],
      values: [
        { field: 'revenue', aggregation: 'sum', showAs: { type: 'percentOfGrandTotal' } }
      ],
      sort: null,
    }, fields);

    expect(result.tree.map(r => [r.label, r.c1])).toEqual(
      [['North', 80 / 110], ['South', 30 / 110], ['Grand total', 1]]
    );
  });

  it('sorts by the shown value', () => {
    const showAs: ShowAs = { type: 'rankDescending', field: 'region' };
    const value: ValueSpec = { field: 'revenue', aggregation: 'sum', showAs };
    const raw = computePivot(rows, config(
      [{ field: 'revenue', aggregation: 'sum' }], { by: 'value', column: 'sum:revenue@grand', order: 'asc' }
    ), fields);
    const ranked = computePivot(rows, config([value], {
      by: 'value', column: 'sum~{"type":"rankDescending","field":"region"}:revenue@grand', order: 'asc',
    }), fields);

    expect(raw.tree.map(r => r.label)).toEqual(['South', 'North', 'Grand total']);
    // North ranks 1, South 2: ascending by rank puts North first.
    expect(ranked.tree.map(r => [r.label, r.c7])).toEqual([['North', 1], ['South', 2], ['Grand total', null]]);
  });
});
