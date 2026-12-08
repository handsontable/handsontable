import { summarizeFilter } from '../summarizeFilter';

describe('summarizeFilter', () => {
  it('summarizes by_value as "k of n"', () => {
    expect(
      summarizeFilter({ operation: 'conjunction', conditions: [{ name: 'by_value', args: [['A', 'B']] }] }, 5)
    ).toBe('2 of 5');
  });

  it('summarizes comparison and text conditions', () => {
    expect(summarizeFilter({ operation: 'conjunction', conditions: [{ name: 'gt', args: [1000] }] }, 0)).toBe('> 1000');
    expect(summarizeFilter({ operation: 'conjunction', conditions: [{ name: 'contains', args: ['bi'] }] }, 0)).toBe(
      'contains "bi"'
    );
    expect(summarizeFilter({ operation: 'conjunction', conditions: [{ name: 'between', args: [1, 5] }] }, 0)).toBe(
      '1–5'
    );
    expect(summarizeFilter({ operation: 'conjunction', conditions: [{ name: 'empty', args: [] }] }, 0)).toBe(
      'is empty'
    );
  });

  it('joins two conditions with the operation', () => {
    const entry = { operation: 'disjunction', conditions: [{ name: 'lt', args: [5] }, { name: 'gt', args: [10] }] };

    expect(summarizeFilter(entry, 0)).toBe('< 5 or > 10');
  });

  it('falls back to the raw condition name', () => {
    expect(summarizeFilter({ operation: 'conjunction', conditions: [{ name: 'intl_date_today', args: [] }] }, 0)).toBe(
      'today'
    );
    expect(summarizeFilter({ operation: 'conjunction', conditions: [{ name: 'mystery', args: [] }] }, 0)).toBe(
      'mystery'
    );
  });

  it('handles intl date conditions with arguments', () => {
    expect(
      summarizeFilter({ operation: 'conjunction', conditions: [{ name: 'intl_date_before', args: ['2024-01-01'] }] }, 0)
    ).toBe('before 2024-01-01');
    expect(summarizeFilter({
      operation: 'conjunction', conditions: [{ name: 'intl_datetime_after_or_equal', args: ['2024-01-01T10:00'] }]
    }, 0)).toBe('on or after 2024-01-01T10:00');
    expect(summarizeFilter(
      { operation: 'conjunction', conditions: [{ name: 'intl_date_between', args: ['2024-01-01', '2024-02-01'] }] }, 0
    )).toBe('2024-01-01–2024-02-01');
  });

  it('handles date_today and intl_date_yesterday conditions', () => {
    expect(summarizeFilter({ operation: 'conjunction', conditions: [{ name: 'date_today', args: [] }] }, 0)).toBe(
      'today'
    );
    expect(
      summarizeFilter({ operation: 'conjunction', conditions: [{ name: 'intl_date_yesterday', args: [] }] }, 0)
    ).toBe('yesterday');
  });

  it('guards by_value against non-array args', () => {
    expect(summarizeFilter({ operation: 'conjunction', conditions: [{ name: 'by_value', args: [null] }] }, 5)).toBe(
      '0 of 5'
    );
    expect(
      summarizeFilter({ operation: 'conjunction', conditions: [{ name: 'by_value', args: [undefined] }] }, 5)
    ).toBe('0 of 5');
  });

  it('reads a lazy distinct count only for a by-value condition', () => {
    const count = jest.fn(() => 7);

    expect(summarizeFilter({ operation: 'conjunction', conditions: [{ name: 'gt', args: [1] }] }, count)).toBe('> 1');
    expect(count).not.toHaveBeenCalled();
    expect(
      summarizeFilter({ operation: 'conjunction', conditions: [{ name: 'by_value', args: [['a']] }] }, count)
    ).toBe('1 of 7');
  });
});

describe('summarizeFilter – everyday words', () => {
  const words = (name: string, args: unknown[], operation = 'conjunction') => summarizeFilter(
    { operation, conditions: [{ name, args }] }, 4, 'words'
  );

  it('phrases comparisons in words, with grouped numbers', () => {
    expect(words('gt', [1000])).toBe('greater than 1,000');
    expect(words('gte', ['2500.5'])).toBe('greater than or equal to 2,500.5');
    expect(words('lt', [5])).toBe('less than 5');
    expect(words('lte', [5])).toBe('less than or equal to 5');
    expect(words('eq', ['Europe'])).toBe('is Europe');
    expect(words('neq', [3])).toBe('is not 3');
    expect(words('between', [1000, 20000])).toBe('between 1,000 and 20,000');
    expect(words('not_between', [1, 5])).toBe('not between 1 and 5');
    expect(words('intl_date_between', ['2024-01-01', '2024-02-01'])).toBe('between 2024-01-01 and 2024-02-01');
  });

  it('keeps the phrases that are already words', () => {
    expect(words('contains', ['bi'])).toBe('contains "bi"');
    expect(words('intl_date_before', ['2024-01-01'])).toBe('before 2024-01-01');
    expect(words('empty', [])).toBe('is empty');
    expect(words('by_value', [['A']])).toBe('1 of 4');
  });

  it('joins two conditions with the operation', () => {
    const entry = { operation: 'disjunction', conditions: [{ name: 'lt', args: [5] }, { name: 'gt', args: [10] }] };

    expect(summarizeFilter(entry, 0, 'words')).toBe('less than 5 or greater than 10');
  });

  it('writes not_between as "not a–b" in the short form, not as between', () => {
    expect(summarizeFilter({ operation: 'conjunction', conditions: [{ name: 'not_between', args: [1, 5] }] }, 0)).toBe(
      'not 1–5'
    );
  });

  it('keeps the short form by default', () => {
    expect(summarizeFilter({ operation: 'conjunction', conditions: [{ name: 'gt', args: [1000] }] }, 0)).toBe('> 1000');
  });
});
