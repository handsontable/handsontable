import { generateSales } from './fixtures';
import { countColumnGroups } from '../cardinality';
import { groupFields } from '../dateGroups';

describe('countColumnGroups', () => {
  it('counts distinct grouping keys, with every empty value as one blank key', () => {
    const rows = [{ f: 'a' }, { f: 'b' }, { f: 'a' }, { f: null }, { f: '' }, {}];

    expect(countColumnGroups(rows, ['f'], 10)).toBe(3);
  });

  it('counts by display label, as the column layout groups: a number and the same text count once', () => {
    expect(countColumnGroups([{ f: 1 }, { f: 1 }, { f: 2 }, { f: '1' }], ['f'], 10)).toBe(2);
    expect(countColumnGroups([{ f: null }, { f: '(blank)' }], ['f'], 10)).toBe(1);
  });

  it('counts only the combinations of several fields that occur', () => {
    const rows = [{ a: 1, b: 'x' }, { a: 1, b: 'y' }, { a: 2, b: 'x' }, { a: 1, b: 'x' }];

    expect(countColumnGroups(rows, ['a', 'b'], 10)).toBe(3);
  });

  it('does not confuse values that contain the key separator', () => {
    const rows = [{ a: 'p|q', b: 'r' }, { a: 'p', b: 'q|r' }];

    expect(countColumnGroups(rows, ['a', 'b'], 10)).toBe(2);
  });

  it('returns 0 for no fields', () => {
    expect(countColumnGroups([{ f: 1 }], [], 10)).toBe(0);
  });

  it('returns limit + 1 as soon as the count exceeds the limit', () => {
    const rows = Array.from({ length: 1000 }, (_, i) => ({ f: i }));

    expect(countColumnGroups(rows, ['f'], 50)).toBe(51);
  });

  it('returns the exact count when it equals the limit', () => {
    const rows = Array.from({ length: 50 }, (_, i) => ({ f: `v${i}` }));

    expect(countColumnGroups(rows, ['f'], 50)).toBe(50);
  });

  it('counts the sales order dates past 50, and Years × Quarters exactly', () => {
    const { data, fields } = generateSales();
    const grouped = groupFields(fields, { orderDate: ['years', 'quarters', 'months'] });

    expect(countColumnGroups(data, ['orderDate'], 50)).toBe(51);
    expect(countColumnGroups(data, ['orderDate#years'], 50, grouped)).toBe(3);
    expect(countColumnGroups(data, ['orderDate#years', 'orderDate#quarters'], 50, grouped)).toBe(12);
  });

  it('matches a label count on mixed values, for one to three fields', () => {
    const pool = [1, '1', 2, 'a', 'a,b', null, '', undefined, 0, -0, 'n1', 's"x"', '(blank)'];
    const rows = Array.from(
      { length: 400 }, (_, i) => ({ a: pool[i % 13], b: pool[(i * 7) % 11], c: pool[(i * 5) % 9] })
    );
    const part = (value: unknown) => JSON.stringify(
      value === null || value === undefined || value === '' ? '(blank)' : String(value)
    );
    const expected = (fields: string[]) => new Set(
      rows.map(row => fields.map(f => part((row as Record<string, unknown>)[f])).join(','))
    ).size;

    for (const fields of [['a'], ['a', 'b'], ['a', 'b', 'c'], ['c', 'a']]) {
      expect(countColumnGroups(rows, fields, 1000)).toBe(expected(fields));
    }
  });
});
