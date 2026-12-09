import type { FieldDescriptor } from '../../../engine';
import { isYearLike, suggestColumns, suggestFilters, suggestNumbers, suggestRows } from '../suggest';

const fields: FieldDescriptor[] = [
  { key: 'region', label: 'Region', kind: 'string' },
  { key: 'country', label: 'Country', kind: 'string' },
  { key: 'category', label: 'Category', kind: 'string' },
  { key: 'product', label: 'Product', kind: 'string' },
  { key: 'orderDate', label: 'Order date', kind: 'date' },
  { key: 'year', label: 'Year', kind: 'number' },
  { key: 'quarter', label: 'Quarter', kind: 'number' },
  { key: 'units', label: 'Units', kind: 'number' },
  { key: 'revenue', label: 'Revenue', kind: 'number' },
];
const COUNTS: Record<string, number> = {
  region: 5, country: 13, category: 3, product: 13, orderDate: 13, year: 3, quarter: 4, units: 13, revenue: 13,
};
const count = (key: string) => COUNTS[key] ?? 0;
const all = (c: { best: string[]; more: string[] }) => [...c.best, ...c.more].sort();

describe('suggestions', () => {
  it('down the side: the first text field is suggested, the best-suited follow by fewest values, the rest fold away', () => {
    const choices = suggestRows(fields, count, []);

    expect(choices.suggested).toBe('region');
    expect(choices.best).toEqual(['region', 'category', 'country']);
    expect(choices.more).toEqual(['product', 'orderDate', 'year', 'quarter', 'units', 'revenue']);
    expect(all(choices)).toEqual(fields.map(f => f.key).sort());
  });

  it('down the side leaves out the fields already used at other levels', () => {
    const choices = suggestRows(fields, count, ['region']);

    expect(choices.suggested).toBe('country');
    expect(all(choices)).not.toContain('region');
  });

  it('across the top: dates and few-valued numbers first, the first (Order date) suggested, without the side fields', () => {
    const choices = suggestColumns(fields, count, ['region']);

    expect(choices.suggested).toBe('orderDate');
    expect(choices.best).toEqual(['orderDate', 'year', 'quarter']);
    expect(all(choices)).not.toContain('region');
    expect(all(choices)).toHaveLength(fields.length - 1);
  });

  it('numbers: numeric fields first, the last one suggested as the core default does, a year-like field never', () => {
    const choices = suggestNumbers(fields, count);

    expect(choices.suggested).toBe('revenue');
    expect(choices.best).toEqual(['revenue', 'units']);
    expect(choices.more).toContain('year');
    expect(all(choices)).toHaveLength(fields.length);
    expect(suggestNumbers([{ key: 'fiscalYear', label: 'Fiscal year', kind: 'number' }], () => 40).suggested)
      .toBeNull();
  });

  it('narrow down: text fields with the fewest values first, no suggestion', () => {
    const choices = suggestFilters(fields, count, ['category']);

    expect(choices.suggested).toBeNull();
    expect(choices.best).toEqual(['region', 'country', 'product']);
    expect(all(choices)).not.toContain('category');
  });

  it('tells year-like fields by name', () => {
    expect(isYearLike({ key: 'year', label: 'Year', kind: 'number' })).toBe(true);
    expect(isYearLike({ key: 'revenue', label: 'Revenue', kind: 'number' })).toBe(false);
  });
});
