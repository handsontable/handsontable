import { computePivot } from '../computePivot';
import { BLANK } from '../labels';
import { buildPreview } from '../preview';
import { emptyConfig, type FieldDescriptor, type PivotConfig, type PivotRow, type SourceRow } from '../types';

const fields: FieldDescriptor[] = [
  { key: 'region', label: 'Region', kind: 'string' },
  { key: 'country', label: 'Country', kind: 'string' },
  { key: 'year', label: 'Year', kind: 'number' },
  { key: 'revenue', label: 'Revenue', kind: 'number' },
];

const rows: SourceRow[] = [
  { region: 'Europe', country: 'Germany', year: 2023, revenue: 10 },
  { region: 'Europe', country: '', year: 2024, revenue: 20 },
  { region: null, country: 'Chile', year: 2023, revenue: 30 },
];

function config(partial: Partial<PivotConfig>): PivotConfig {
  return { ...emptyConfig(), values: [{ field: 'revenue', aggregation: 'sum' }], ...partial };
}

function byLabel(tree: PivotRow[], label: string): PivotRow {
  const row = tree.find(r => r.label === label);

  if (!row) {
    throw new Error(`no row ${label}`);
  }

  return row;
}

describe('computePivot – row paths', () => {
  it('gives each leaf row its raw row field value', () => {
    const { tree } = computePivot(rows, config({ rows: ['region'] }), fields);

    expect(byLabel(tree, 'Europe').__path).toEqual(['Europe']);
  });

  it('keeps the path from the top on group and leaf rows with two row fields', () => {
    const { tree } = computePivot(rows, config({ rows: ['region', 'country'] }), fields);
    const europe = byLabel(tree, 'Europe');

    expect(europe.__path).toEqual(['Europe']);
    expect(byLabel(europe.__children ?? [], 'Germany').__path).toEqual(['Europe', 'Germany']);
  });

  it('uses the blank key for (blank) groups', () => {
    const { tree } = computePivot(rows, config({ rows: ['region', 'country'] }), fields);

    expect(byLabel(tree, '(blank)').__path).toEqual([BLANK]);
    expect(byLabel(byLabel(tree, 'Europe').__children ?? [], '(blank)').__path).toEqual(['Europe', BLANK]);
  });

  it('keeps numbers as numbers', () => {
    const { tree } = computePivot(rows, config({ rows: ['year'] }), fields);

    expect(byLabel(tree, '2023').__path).toEqual([2023]);
  });

  it('gives the Grand total row an empty path', () => {
    const { tree } = computePivot(rows, config({ rows: ['region'] }), fields);

    expect(byLabel(tree, 'Grand total').__path).toEqual([]);
  });

  it('gives the lone Grand total row an empty path without row fields', () => {
    const { tree } = computePivot(rows, config({}), fields);

    expect(tree).toEqual([{ label: 'Grand total', __kind: 'grandTotal', __path: [], c1: 60 }]);
  });

  it('leaves the preview cells unchanged (it reads only column props)', () => {
    const preview = buildPreview(computePivot(rows, config({ rows: ['region'] }), fields), 10);

    expect(preview.rows.map(r => r.cells)).toEqual([['Europe', '30'], ['(blank)', '30'], ['Grand total', '60']]);
  });
});
