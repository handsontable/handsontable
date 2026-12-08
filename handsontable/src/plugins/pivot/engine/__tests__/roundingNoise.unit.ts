import { computePivot } from '../computePivot';
import type { FieldDescriptor, PivotConfig, SourceRow, ValueSpec } from '../types';

const fields: FieldDescriptor[] = [
  { key: 'region', label: 'Region', kind: 'string' },
  { key: 'revenue', label: 'Revenue', kind: 'number' },
];

// X sums to 0.7999999999999999, Y to 0.8, Z to 0.5: X and Y display equal.
const rows: SourceRow[] = [
  { region: 'Y', revenue: 0.8 },
  { region: 'X', revenue: 0.1 },
  { region: 'X', revenue: 0.7 },
  { region: 'Z', revenue: 0.5 },
];

const SUM: ValueSpec = { field: 'revenue', aggregation: 'sum' };

function pivot(values: ValueSpec[], sort: PivotConfig['sort'] = null) {
  return computePivot(rows, { rows: ['region'], columns: [], values, sort }, fields);
}

describe('rounding noise', () => {
  it('ranks values that are equal to 12 significant digits as ties', () => {
    const desc = pivot([SUM, { ...SUM, showAs: { type: 'rankDescending', field: 'region' } }]);
    const asc = pivot([SUM, { ...SUM, showAs: { type: 'rankAscending', field: 'region' } }]);

    expect(desc.tree.map(r => [r.label, r.c2])).toEqual([['X', 1], ['Y', 1], ['Z', 3], ['Grand total', null]]);
    expect(asc.tree.map(r => [r.label, r.c2])).toEqual([['X', 2], ['Y', 2], ['Z', 1], ['Grand total', null]]);
  });

  it('a value sort breaks such ties by label', () => {
    const result = pivot([SUM], { by: 'value', column: 'sum:revenue@grand', order: 'desc' });

    expect(result.tree.map(r => r.label)).toEqual(['X', 'Y', 'Z', 'Grand total']);
  });
});
