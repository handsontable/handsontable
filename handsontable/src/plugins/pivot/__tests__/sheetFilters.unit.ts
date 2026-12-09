import { SheetFilters } from '../controller/sheetFilters';
import type { SourceRow } from '../engine';

const ROWS = [
  { region: 'North', year: 2023 },
  { region: 'South', year: 2024 },
  { region: null, year: 2024 },
  { region: 'North', year: 2024 },
] as unknown as SourceRow[];

describe('SheetFilters (the filters of a pivot in its own sheet tab)', () => {
  let onChange: jest.Mock;
  let filters: SheetFilters;

  beforeEach(() => {
    onChange = jest.fn();
    filters = new SheetFilters({ readRows: () => ROWS, onChange });
  });

  it('passes every row while no field is filtered', () => {
    expect(ROWS.every(row => filters.passes(row))).toBe(true);
    expect(filters.getFilteredFields()).toEqual([]);
    expect(filters.getFieldFilter('region')).toBeNull();
  });

  it('keeps the rows with the raw values of a field, compared strictly', () => {
    filters.setFieldValues('year', [2024]);

    expect(ROWS.map(row => filters.passes(row))).toEqual([false, true, true, true]);
    expect(onChange).toHaveBeenCalledTimes(1);

    filters.setFieldValues('year', ['2024']);
    expect(ROWS.some(row => filters.passes(row))).toBe(false);
  });

  it('keeps rows by display label, with a blank cell as an empty value', () => {
    filters.setFieldFilter('region', ['North']);
    expect(ROWS.map(row => filters.passes(row))).toEqual([true, false, false, true]);
    expect(filters.getFieldFilter('region')).toEqual({ kind: 'values', values: ['North'] });

    filters.setFieldValues('region', ['']);
    expect(ROWS.map(row => filters.passes(row))).toEqual([false, false, true, false]);
  });

  it('combines the filters of two fields and lists each with a summary', () => {
    filters.setFieldValues('region', ['North']);
    filters.setFieldValues('year', [2024]);

    expect(ROWS.map(row => filters.passes(row))).toEqual([false, false, false, true]);
    expect(filters.getFilteredFields().map(entry => entry.field)).toEqual(['region', 'year']);
    expect(filters.getFilteredFields().every(entry => typeof entry.summary === 'string' && entry.summary !== ''))
      .toBe(true);
  });

  it('clears one filter or all of them, and reports only a real change', () => {
    filters.setFieldValues('region', ['North']);
    filters.setFieldValues('year', [2024]);
    onChange.mockClear();

    filters.clearFilter('region');
    expect(filters.getFieldFilter('region')).toBeNull();
    expect(onChange).toHaveBeenCalledTimes(1);

    filters.clearFilter('region');
    expect(onChange).toHaveBeenCalledTimes(1);

    filters.clearAllFilters();
    expect(filters.getFilteredFields()).toEqual([]);
    expect(onChange).toHaveBeenCalledTimes(2);

    filters.clearAllFilters();
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it('exports its filters as plain data and takes them back', () => {
    filters.setFieldValues('region', ['North', null]);

    const exported = filters.exportConditions();

    expect(exported).toEqual([{ field: 'region', values: ['North', ''] }]);

    const copy = new SheetFilters({ readRows: () => ROWS, onChange }, exported);

    expect(ROWS.map(row => copy.passes(row))).toEqual([true, false, true, true]);

    filters.importConditions([]);
    expect(filters.getFilteredFields()).toEqual([]);
  });

  it('opens no filter by condition', () => {
    expect(() => filters.openFilter()).not.toThrow();
    expect(onChange).not.toHaveBeenCalled();
  });
});
