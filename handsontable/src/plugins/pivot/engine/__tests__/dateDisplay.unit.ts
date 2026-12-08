import { computePivot } from '../computePivot';
import { applyDateDisplays, formatDateValue, type DateDisplay } from '../dateDisplay';
import { buildPreview } from '../preview';
import type { FieldDescriptor, PivotConfig, SourceRow, ValueSpec } from '../types';

const fields: FieldDescriptor[] = [
  { key: 'region', label: 'Region', kind: 'string' },
  { key: 'orderDate', label: 'Order date', kind: 'date' },
  { key: 'shipped', label: 'Shipped', kind: 'date' },
  { key: 'revenue', label: 'Revenue', kind: 'number' },
];

const rows: SourceRow[] = [
  { region: 'A', orderDate: '2024-12-27', shipped: '2024-12-30', revenue: 1 },
  { region: 'A', orderDate: '2023-01-05', shipped: null, revenue: 2 },
  { region: 'B', orderDate: '2022-06-01', shipped: '2022-06-03', revenue: 3 },
];

// The sales data's `orderDate` column: `type: 'intl-date'`, two-digit month and day, en-US.
const US: DateDisplay = {
  type: 'intl-date', dateFormat: { year: 'numeric', month: '2-digit', day: '2-digit' }, locale: 'en-US'
};
const displays = new Map<string, DateDisplay>([['orderDate', US]]);

function pivot(values: ValueSpec[]) {
  const config: PivotConfig = { rows: ['region'], columns: [], values, sort: null };

  return computePivot(rows, config, fields);
}

describe('formatDateValue', () => {
  it('formats an ISO date the way the raw column does', () => {
    expect(formatDateValue('2024-12-27', US)).toBe('12/27/2024');
    expect(formatDateValue('2024-12-27', {
      type: 'intl-date', locale: 'de-DE', dateFormat: { year: 'numeric', month: 'long', day: 'numeric' }
    }))
      .toBe('27. Dezember 2024');
  });

  it('keeps a value it cannot read as a date', () => {
    expect(formatDateValue('2024-12-27T09:30', US)).toBe('2024-12-27T09:30');
    expect(formatDateValue('soon', US)).toBe('soon');
  });
});

describe('applyDateDisplays', () => {
  it('gives a Latest/Earliest column the raw column\'s date type and format, keeping the stored cells', () => {
    const result = applyDateDisplays(
      pivot([{ field: 'orderDate', aggregation: 'max' }, { field: 'revenue', aggregation: 'sum' }]), fields, displays
    );

    expect(result.columns[1]).toEqual({ data: 'c1', type: 'intl-date', dateFormat: US.dateFormat, locale: 'en-US' });
    expect(result.columns[2]?.type).toBe('numeric');
    expect(result.tree[0]?.c1).toBe('2024-12-27');
  });

  it('leaves a date field without a known format, Number of days, and Show values as alone', () => {
    const result = pivot([
      { field: 'shipped', aggregation: 'max' },
      { field: 'orderDate', aggregation: 'distinctCount' },
      { field: 'orderDate', aggregation: 'max', showAs: { type: 'percentOfGrandTotal' } },
    ]);
    const applied = applyDateDisplays(result, fields, displays);

    expect(applied.columns).toEqual(result.columns);
  });

  it('feeds the preview, which shows the formatted date', () => {
    const result = applyDateDisplays(pivot([{ field: 'orderDate', aggregation: 'max' }]), fields, displays);

    expect(buildPreview(result, 10).rows.map(r => r.cells)).toEqual([
      ['A', '12/27/2024'], ['B', '06/01/2022'], ['Grand total', '12/27/2024'],
    ]);
  });
});
