import { BLANK, compareLabelKeys, displayLabel, toLabelKey } from '../labels';

describe('labels', () => {
  it('maps empty values to BLANK and shows it as (blank)', () => {
    expect(toLabelKey(null)).toBe(BLANK);
    expect(toLabelKey(undefined)).toBe(BLANK);
    expect(toLabelKey('')).toBe(BLANK);
    expect(displayLabel(BLANK)).toBe('(blank)');
    expect(displayLabel(2024)).toBe('2024');
  });

  it('compares numbers numerically, dates chronologically, strings by locale', () => {
    expect(compareLabelKeys(9, 10, 'number')).toBeLessThan(0);
    expect(compareLabelKeys('2024-01-10', '2024-01-02', 'date')).toBeGreaterThan(0);
    expect(compareLabelKeys('apple', 'Banana', 'string')).toBeLessThan(0);
  });

  it('puts BLANK last', () => {
    expect(compareLabelKeys(BLANK, 'a', 'string')).toBeGreaterThan(0);
    expect(compareLabelKeys('a', BLANK, 'string')).toBeLessThan(0);
    expect(compareLabelKeys(BLANK, BLANK, 'string')).toBe(0);
  });
});
