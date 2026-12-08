import { deserialize as mockDeserialize, serialize as mockSerialize } from 'v8';
import type { ColumnLayout } from '../columnLayout';
import { computePivot } from '../computePivot';
import type { FieldDescriptor, PivotConfig, PivotRow, SourceRow } from '../types';

/**
 * Pins the seam between aggregation and sorting: `applyShowAs` gets the finished, unsorted tree with
 * the Grand total row and every `cN` value, and its writes are what the sort sees.
 */
const mockCalls = [] as {
  tree: PivotRow[]; snapshot: unknown; config: PivotConfig; layout: ColumnLayout; fields: FieldDescriptor[]
}[];
const mockTransform = { current: null as ((tree: PivotRow[]) => void) | null };

jest.mock('../showAs', () => ({
  // jsdom does not expose `structuredClone`; Node's serializer clones the same values.
  applyShowAs: (tree: PivotRow[], config: PivotConfig, layout: ColumnLayout, fields: FieldDescriptor[]) => {
    mockCalls.push({ tree, snapshot: mockDeserialize(mockSerialize(tree)), config, layout, fields });
    mockTransform.current?.(tree);
  },
}));

const fields: FieldDescriptor[] = [
  { key: 'region', label: 'Region', kind: 'string' },
  { key: 'country', label: 'Country', kind: 'string' },
  { key: 'year', label: 'Year', kind: 'number' },
  { key: 'revenue', label: 'Revenue', kind: 'number' },
];
const rows: SourceRow[] = [
  { region: 'South', country: 'Peru', year: 2024, revenue: 5 },
  { region: 'North', country: 'Norway', year: 2023, revenue: 10 },
  { region: 'South', country: 'Chile', year: 2023, revenue: 1 },
  { region: 'North', country: 'Finland', year: 2024, revenue: 20 },
];

function strip(row: PivotRow): unknown {
  const { __children, ...rest } = row;

  return __children ? { ...rest, __children: __children.map(strip) } : rest;
}

beforeEach(() => {
  mockCalls.length = 0;
  mockTransform.current = null;
});

describe('applyShowAs seam', () => {
  it('receives the unsorted tree in first-seen order, Grand total last, every value in place', () => {
    const config: PivotConfig = {
      rows: ['region', 'country'],
      columns: ['year'],
      values: [{ field: 'revenue', aggregation: 'sum' }],
      sort: { by: 'label', order: 'desc' },
    };
    const result = computePivot(rows, config, fields);

    expect(mockCalls).toHaveLength(1);

    const [call] = mockCalls as [typeof mockCalls[number]];

    expect(call.config).toBe(config);
    expect(call.fields).toBe(fields);
    expect(call.layout.columnKeys).toEqual(result.columnKeys);
    expect(call.tree).toBe(result.tree);
    // c1 = 2023, c2 = 2024, c3 = Grand total.
    expect((call.snapshot as PivotRow[]).map(strip)).toEqual([
      { label: 'South',
        __kind: 'group',
        __path: ['South'],
        c1: 1,
        c2: 5,
        c3: 6,
        __children: [
          { label: 'Peru', __kind: 'leaf', __path: ['South', 'Peru'], c1: null, c2: 5, c3: 5 },
          { label: 'Chile', __kind: 'leaf', __path: ['South', 'Chile'], c1: 1, c2: null, c3: 1 },
        ] },
      { label: 'North',
        __kind: 'group',
        __path: ['North'],
        c1: 10,
        c2: 20,
        c3: 30,
        __children: [
          { label: 'Norway', __kind: 'leaf', __path: ['North', 'Norway'], c1: 10, c2: null, c3: 10 },
          { label: 'Finland', __kind: 'leaf', __path: ['North', 'Finland'], c1: null, c2: 20, c3: 20 },
        ] },
      { label: 'Grand total', __kind: 'grandTotal', __path: [], c1: 11, c2: 25, c3: 36 },
    ]);
    // The sort runs after the pass: label Z–A at every level, Grand total stays last.
    expect(result.tree.map(r => r.label)).toEqual(['South', 'North', 'Grand total']);
    expect(result.tree[0]?.__children?.map(r => r.label)).toEqual(['Peru', 'Chile']);
    expect(result.tree[1]?.__children?.map(r => r.label)).toEqual(['Norway', 'Finland']);
  });

  it('sorts by the values the pass wrote', () => {
    mockTransform.current = (tree) => {
      const negate = (list: PivotRow[]) => list.forEach((row) => {
        row.c1 = -(row.c1 as number);
        negate(row.__children ?? []);
      });

      negate(tree);
    };

    const config: PivotConfig = {
      rows: ['region'],
      columns: [],
      values: [{ field: 'revenue', aggregation: 'sum' }],
      sort: { by: 'value', column: 'sum:revenue@grand', order: 'asc' },
    };
    const result = computePivot(rows, config, fields);

    expect(result.tree.map(r => [r.label, r.c1])).toEqual([['North', -30], ['South', -6], ['Grand total', -36]]);
  });

  it('is not called for an empty pivot', () => {
    computePivot(
      [], { rows: ['region'], columns: [], values: [{ field: 'revenue', aggregation: 'sum' }], sort: null }, fields
    );

    expect(mockCalls).toHaveLength(0);
  });
});
