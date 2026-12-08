import { computePivot } from '../computePivot';
import { getHeaderRole } from '../headerRoles';
import { emptyConfig, type FieldDescriptor, type PivotConfig, type SourceRow } from '../types';

const fields: FieldDescriptor[] = [
  { key: 'region', label: 'Region', kind: 'string' },
  { key: 'year', label: 'Year', kind: 'number' },
  { key: 'quarter', label: 'Quarter', kind: 'number' },
  { key: 'revenue', label: 'Revenue', kind: 'number' },
  { key: 'units', label: 'Units', kind: 'number' },
];

const rows: SourceRow[] = [
  { region: 'A', year: 2023, quarter: 1, revenue: 1, units: 1 },
  { region: 'A', year: 2023, quarter: 2, revenue: 2, units: 2 },
  { region: 'B', year: 2024, quarter: 1, revenue: 3, units: 3 },
];

function setup(partial: Partial<PivotConfig>) {
  const config: PivotConfig = { ...emptyConfig(), rows: ['region'], ...partial, sort: null };
  const result = computePivot(rows, config, fields);

  return (row: number, column: number) => getHeaderRole(result, config, fields, row, column);
}

describe('getHeaderRole', () => {
  it('maps the first column to the row labels at every level', () => {
    const role = setup({ columns: ['year', 'quarter'], values: [{ field: 'revenue', aggregation: 'sum' }] });

    expect(role(-1, 0)).toEqual({ kind: 'rowLabels' });
    expect(role(-3, 0)).toEqual({ kind: 'rowLabels' });
  });

  it('maps a values-only pivot to its values', () => {
    const role = setup({ values: [{ field: 'revenue', aggregation: 'sum' }, { field: 'units', aggregation: 'avg' }] });

    expect(role(-1, 1)).toEqual({ kind: 'value', valueIndex: 0 });
    expect(role(-1, 2)).toEqual({ kind: 'value', valueIndex: 1 });
  });

  // Year › Quarter with one value. Levels: -3 title, -2 year, -1 quarter.
  // Columns: 1 = 2023›1, 2 = 2023›2, 3 = 2023 Total, 4 = 2024›1, 5 = 2024 Total, 6 = Grand total.
  it('maps the title, the field levels, and the totals with one value', () => {
    const role = setup({ columns: ['year', 'quarter'], values: [{ field: 'revenue', aggregation: 'sum' }] });

    expect(role(-3, 2)).toEqual({ kind: 'columnFields', fields: ['year', 'quarter'] });
    expect(role(-2, 1)).toEqual({ kind: 'columnField', field: 'year' });
    // A bottom-level group label also heads exactly one value column.
    expect(role(-1, 2)).toEqual({ kind: 'columnField', field: 'quarter', valueIndex: 0 });
    expect(role(-2, 3)).toEqual({ kind: 'columnField', field: 'year' });
    expect(role(-1, 3)).toEqual({ kind: 'value', valueIndex: 0 });
    expect(role(-2, 6)).toEqual({ kind: 'value', valueIndex: 0 });
    expect(role(-1, 6)).toEqual({ kind: 'value', valueIndex: 0 });
  });

  // Year with two values. Levels: -3 title, -2 year, -1 value labels.
  it('maps the value label row with several values', () => {
    const role = setup(
      { columns: ['year'], values: [{ field: 'revenue', aggregation: 'sum' }, { field: 'units', aggregation: 'sum' }] }
    );

    expect(role(-2, 1)).toEqual({ kind: 'columnField', field: 'year' });
    expect(role(-1, 1)).toEqual({ kind: 'value', valueIndex: 0 });
    expect(role(-1, 2)).toEqual({ kind: 'value', valueIndex: 1 });
  });

  it('gives no value index when the values are the implicit Count of records', () => {
    const role = setup({ columns: ['year'] });

    expect(role(-1, 1)).toEqual({ kind: 'columnField', field: 'year' });
  });

  it('returns null outside the headers', () => {
    const role = setup({ columns: ['year'], values: [{ field: 'revenue', aggregation: 'sum' }] });

    expect(role(0, 1)).toBeNull();
    expect(role(-9, 1)).toBeNull();
    expect(role(-1, 99)).toBeNull();
  });

  it('maps the headers of values with showAs, the same field and aggregation twice', () => {
    const role = setup({ columns: ['year'],
      values: [
        { field: 'revenue', aggregation: 'sum' },
        { field: 'revenue',
          aggregation: 'sum',
          showAs: {
            type: 'differenceFrom', field: 'year', item: { kind: 'previous' }
          } },
      ] });

    // Levels: -3 title, -2 year, -1 values. Columns: 1–2 = 2023, 3–4 = 2024, 5–6 = Grand total.
    expect(role(-1, 1)).toEqual({ kind: 'value', valueIndex: 0 });
    expect(role(-1, 4)).toEqual({ kind: 'value', valueIndex: 1 });
    expect(role(-2, 4)).toEqual({ kind: 'columnField', field: 'year' });
    expect(role(-2, 6)).toEqual({ kind: 'value', valueIndex: 1 });
  });

  it('maps each copy of a repeated value to its own index', () => {
    const role = setup({
      columns: ['year'], values: [{ field: 'revenue', aggregation: 'sum' }, { field: 'revenue', aggregation: 'sum' }]
    });

    expect(role(-1, 1)).toEqual({ kind: 'value', valueIndex: 0 });
    expect(role(-1, 2)).toEqual({ kind: 'value', valueIndex: 1 });
    expect(role(-2, 6)).toEqual({ kind: 'value', valueIndex: 1 });
  });
});

