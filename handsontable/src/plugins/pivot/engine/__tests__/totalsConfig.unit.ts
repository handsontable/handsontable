import { normalizeConfig } from '../normalizeConfig';
import {
  cloneConfig, defaultTotals, emptyConfig, sameConfig, totalsOf,
  type FieldDescriptor, type PivotConfig, type PivotTotals,
} from '../types';

const fields: FieldDescriptor[] = [
  { key: 'region', label: 'Region', kind: 'string' },
  { key: 'product', label: 'Product', kind: 'string' },
  { key: 'year', label: 'Year', kind: 'number' },
  { key: 'revenue', label: 'Revenue', kind: 'number' },
];

const base: PivotConfig = { ...emptyConfig(), rows: ['region', 'product'], columns: ['year'] };

describe('totals config', () => {
  it('defaults to today\'s totals', () => {
    expect(defaultTotals()).toEqual(
      { grandRow: 'bottom', grandColumn: 'end', subtotals: 'top', includeFiltered: false, fieldSubtotals: {} }
    );
    expect(totalsOf(emptyConfig())).toEqual(defaultTotals());
  });

  it('leaves a config without totals without totals', () => {
    expect(normalizeConfig({ rows: ['region'] }, emptyConfig(), fields)).not.toHaveProperty('totals');
  });

  it('fills missing keys with defaults', () => {
    const result = normalizeConfig({ totals: { grandRow: 'top' } as PivotTotals }, base, fields);

    expect(result.totals).toEqual({ ...defaultTotals(), grandRow: 'top' });
  });

  it('merges a partial change over the previous totals', () => {
    const previous = { ...base, totals: { ...defaultTotals(), grandColumn: 'off' as const, includeFiltered: true } };
    const result = normalizeConfig({ totals: { grandRow: 'top' } as PivotTotals }, previous, fields);

    expect(result.totals).toEqual({ ...defaultTotals(), grandRow: 'top', grandColumn: 'off', includeFiltered: true });
  });

  it('drops totals equal to the defaults, so default settings replace earlier ones', () => {
    const previous = { ...base, totals: { ...defaultTotals(), grandRow: 'off' as const } };
    const result = normalizeConfig({ totals: defaultTotals() }, previous, fields);

    expect(result).not.toHaveProperty('totals');
  });

  it('replaces invalid settings with defaults', () => {
    const result = normalizeConfig({
      totals: { grandRow: 'left', grandColumn: 7, subtotals: null, includeFiltered: 'yes' } as unknown as PivotTotals
    }, base, fields);

    expect(totalsOf(result)).toEqual(defaultTotals());
  });

  it('keeps previous totals when the input has none', () => {
    const previous = { ...base, totals: { ...defaultTotals(), grandColumn: 'off' as const } };

    expect(normalizeConfig({ values: [] }, previous, fields).totals?.grandColumn).toBe('off');
  });

  it('drops field subtotals of fields no longer in rows or columns, and keeps a moved field\'s', () => {
    const previous = { ...base,
      totals: {
        ...defaultTotals(),
        fieldSubtotals: { region: 'none' as const, year: ['sum' as const], product: 'none' as const }
      } };
    const result = normalizeConfig({ rows: ['product'], columns: ['region'] }, previous, fields);

    expect(result.totals?.fieldSubtotals).toEqual({ region: 'none', product: 'none' });
  });

  it('dedupes a custom list in AGGREGATIONS order, drops unknown names and "auto", and turns an empty list into "none"', () => {
    const fieldSubtotals = {
      region: ['max', 'sum', 'nope', 'max', 'avg'], product: [], year: 'auto'
    } as unknown as PivotTotals['fieldSubtotals'];
    const result = normalizeConfig({ totals: { ...defaultTotals(), fieldSubtotals } }, base, fields);

    expect(result.totals?.fieldSubtotals).toEqual({ region: ['sum', 'avg', 'max'], product: 'none' });
  });

  it('compares and clones totals', () => {
    const custom: PivotConfig = { ...base, totals: { ...defaultTotals(), fieldSubtotals: { region: ['sum'] } } };
    const copy = cloneConfig(custom);

    expect(sameConfig(base, { ...base, totals: defaultTotals() })).toBe(true);
    expect(sameConfig(base, custom)).toBe(false);
    expect(sameConfig(custom, { ...base, totals: { ...defaultTotals(), fieldSubtotals: { region: ['avg'] } } })).toBe(
      false
    );
    expect(sameConfig(base, { ...base, totals: { ...defaultTotals(), includeFiltered: true } })).toBe(false);
    expect(copy).toEqual(custom);
    expect(copy.totals?.fieldSubtotals.region).not.toBe(custom.totals?.fieldSubtotals.region);
    expect(sameConfig(copy, custom)).toBe(true);
    expect(cloneConfig(base)).not.toHaveProperty('totals');
  });
});
