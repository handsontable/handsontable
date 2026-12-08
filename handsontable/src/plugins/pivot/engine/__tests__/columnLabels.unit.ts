import { countColumnGroups } from '../cardinality';
import { describeColumnKey } from '../columnKeys';
import { computePivot } from '../computePivot';
import { BLANK } from '../labels';
import { matchSourceRows, resolveColumnPath } from '../sourceMatch';
import type { FieldDescriptor, PivotConfig, SourceRow, ValueSpec } from '../types';

const fields: FieldDescriptor[] = [
  { key: 'region', label: 'Region', kind: 'string' },
  { key: 'year', label: 'Year', kind: 'number' },
  { key: 'tag', label: 'Tag', kind: 'string' },
  { key: 'revenue', label: 'Revenue', kind: 'number' },
];

// The number 2023 and the text '2023' show the same label; so do '' / null and the text '(blank)'.
const rows: SourceRow[] = [
  { region: 'A', year: 2023, tag: '', revenue: 1 },
  { region: 'A', year: '2023', tag: '(blank)', revenue: 2 },
  { region: 'A', year: 2024, tag: null, revenue: 4 },
];

function config(columns: string[], values: ValueSpec[]): PivotConfig {
  return { rows: ['region'], columns, values, sort: null };
}

const SUM: ValueSpec = { field: 'revenue', aggregation: 'sum' };

describe('column values group by label', () => {
  it('makes one column for the number 2023 and the text "2023"', () => {
    const result = computePivot(rows, config(['year'], [SUM]), fields);

    expect(result.columnKeys).toEqual(['label', 'sum:revenue@"2023"', 'sum:revenue@"2024"', 'sum:revenue@grand']);
    expect(result.tree.map(r => [r.label, r.c1, r.c2, r.c3])).toEqual([
      ['A', 3, 4, 7],
      ['Grand total', 3, 4, 7],
    ]);
  });

  it('makes one column for empty values and the text "(blank)"', () => {
    const result = computePivot(rows, config(['tag'], [SUM]), fields);

    expect(result.columnKeys).toEqual(['label', 'sum:revenue@"(blank)"', 'sum:revenue@grand']);
    expect(result.tree[0]).toMatchObject({ c1: 7, c2: 7 });
  });

  it('keeps every value in Running Total In Year (the merged first column is not empty)', () => {
    const running: ValueSpec = { ...SUM, showAs: { type: 'runningTotalIn', field: 'year' } };
    const result = computePivot(rows, config(['year'], [SUM, running]), fields);
    const a = result.tree[0] as Record<string, unknown>;

    // Slots: 2023 (c1 sum, c2 running), 2024 (c3, c4), Grand total (c5, c6).
    expect([a.c1, a.c2, a.c3, a.c4, a.c5, a.c6]).toEqual([3, 3, 4, 7, 7, null]);
  });

  it('counts the merged values as one column group', () => {
    expect(countColumnGroups(rows, ['year'], 50)).toBe(2);
    expect(countColumnGroups(rows, ['tag'], 50)).toBe(1);
    expect(countColumnGroups(rows, ['year', 'tag'], 50)).toBe(2);
  });

  it('drill-through of the merged column returns the rows of both types', () => {
    const result = computePivot(rows, config(['year'], [SUM]), fields);
    const description = describeColumnKey(result.columnKeys[1] as string, fields);
    const columnPath = resolveColumnPath(rows, ['year'], description?.path ?? []);

    expect(matchSourceRows(rows, [{ field: 'region', key: 'A' }], columnPath)).toEqual([0, 1]);
    expect(matchSourceRows(rows, [], [{ field: 'tag', key: BLANK }])).toEqual([0, 1, 2]);
  });

  it('row fields keep grouping by typed key', () => {
    const result = computePivot(rows, { rows: ['year'], columns: [], values: [SUM], sort: null }, fields);

    expect(result.tree.map(r => [r.label, r.c1])).toEqual([['2023', 1], ['2023', 2], ['2024', 4], ['Grand total', 7]]);
  });
});
