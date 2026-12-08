import { computePivot } from '../computePivot';
import { buildPreview } from '../preview';
import { defaultTotals, emptyConfig, type FieldDescriptor, type PivotConfig, type SourceRow } from '../types';

const fields: FieldDescriptor[] = [
  { key: 'region', label: 'Region', kind: 'string' },
  { key: 'country', label: 'Country', kind: 'string' },
  { key: 'year', label: 'Year', kind: 'number' },
  { key: 'revenue', label: 'Revenue', kind: 'number' },
];

const rows: SourceRow[] = [
  { region: 'A', country: 'a1', year: 2023, revenue: 1000.5 },
  { region: 'A', country: 'a2', year: 2024, revenue: 20 },
  { region: 'B', country: 'b1', year: 2023, revenue: 30 },
];

function result(partial: Partial<PivotConfig>) {
  return computePivot(rows, {
    ...emptyConfig(), values: [{ field: 'revenue', aggregation: 'sum' }], ...partial, sort: null,
  }, fields);
}

describe('buildPreview', () => {
  it('flattens the row tree depth first, with levels and kinds', () => {
    const preview = buildPreview(result({ rows: ['region', 'country'] }), 10);

    expect(preview.rows.map(r => [r.level, r.kind, r.cells[0]])).toEqual([
      [0, 'group', 'A'], [1, 'leaf', 'a1'], [1, 'leaf', 'a2'],
      [0, 'group', 'B'], [1, 'leaf', 'b1'],
      [0, 'grandTotal', 'Grand total'],
    ]);
    expect(preview.totalRows).toBe(6);
  });

  it('leaves the value cells of a group row empty when its totals show only while collapsed', () => {
    const preview = buildPreview(
      result({ rows: ['region', 'country'], totals: { ...defaultTotals(), subtotals: 'off' } }), 10
    );

    expect(preview.rows[0]?.cells).toEqual(['A', '']);
    expect(preview.rows[1]?.cells).toEqual(['a1', '1,000.50']);
  });

  it('caps the body at maxRows and still reports the full count', () => {
    const preview = buildPreview(result({ rows: ['region', 'country'] }), 2);

    expect(preview.rows).toHaveLength(2);
    expect(preview.totalRows).toBe(6);
  });

  it('formats numbers in the grid column format and leaves empty aggregates blank', () => {
    const preview = buildPreview(result({ rows: ['region'], columns: ['year'] }), 10);
    const b = preview.rows.find(r => r.cells[0] === 'B');

    expect(preview.rows[0]?.cells).toEqual(['A', '1,000.50', '20.00', '1,020.50']);
    expect(b?.cells).toEqual(['B', '30.00', '', '30.00']);
  });

  it('keeps the header rows with colspan and rowspan', () => {
    const preview = buildPreview(result({ rows: ['region'], columns: ['year'] }), 10);

    expect(preview.headers).toEqual([
      [{ label: '', colspan: 1 }, { label: 'Year', colspan: 3 }],
      [{ label: 'Row labels', colspan: 1 }, { label: '2023', colspan: 1 }, { label: '2024', colspan: 1 }, {
        label: 'Grand total', colspan: 1
      }],
    ]);
  });

  it('formats cells in their column format: percentages, whole counts, decimals', () => {
    const preview = buildPreview(result({
      rows: ['region'],
      values: [
        { field: 'revenue', aggregation: 'sum', showAs: { type: 'percentOfGrandTotal' } },
        { field: 'country', aggregation: 'distinctCount' },
        { field: 'revenue', aggregation: 'stdDev' },
      ],
    }), 10);

    expect(preview.rows.map(r => r.cells)).toEqual([
      ['A', '97.14%', '2', '693.32'],
      ['B', '2.86%', '1', ''],
      ['Grand total', '100.00%', '3', '563.23'],
    ]);
  });
});
