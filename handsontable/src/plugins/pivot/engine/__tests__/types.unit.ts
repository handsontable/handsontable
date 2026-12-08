import {
  AGGREGATIONS, AGGREGATION_LABELS, MAIN_AGGREGATIONS, SHOW_AS_LABELS, SHOW_AS_TYPES,
  aggregationLabel, aggregationsForKind, allowsAggregation, sameConfig, sameValue,
  type PivotConfig, type ValueSpec,
} from '../types';
import { valueKey } from '../columnKeys';
import { BLANK, type LabelKey } from '../labels';

describe('aggregation constants', () => {
  it('lists every aggregation in menu order, the first seven as the main ones', () => {
    expect(AGGREGATIONS).toEqual([
      'sum', 'count', 'distinctCount', 'avg', 'median', 'min', 'max',
      'product', 'countNumbers', 'stdDev', 'stdDevP', 'var', 'varP',
    ]);
    expect(MAIN_AGGREGATIONS).toEqual(AGGREGATIONS.slice(0, 7));
  });

  it('labels every aggregation with Excel names', () => {
    expect(AGGREGATION_LABELS).toEqual({
      sum: 'Sum',
      count: 'Count',
      distinctCount: 'Distinct Count',
      avg: 'Average',
      median: 'Median',
      min: 'Min',
      max: 'Max',
      product: 'Product',
      countNumbers: 'Count Numbers',
      stdDev: 'StdDev',
      stdDevP: 'StdDevp',
      var: 'Var',
      varP: 'Varp',
    });
  });

  it('lists every Show values as type in menu order, with labels', () => {
    expect(SHOW_AS_TYPES).toEqual([
      'percentOfGrandTotal', 'percentOfColumnTotal', 'percentOfRowTotal', 'percentOfParentRowTotal',
      'percentOfParentColumnTotal', 'percentOfParentTotal', 'percentOf', 'differenceFrom',
      'percentDifferenceFrom', 'runningTotalIn', 'percentRunningTotalIn', 'rankAscending', 'rankDescending',
    ]);
    expect(SHOW_AS_LABELS).toEqual({
      percentOfGrandTotal: '% of Grand Total',
      percentOfColumnTotal: '% of Column Total',
      percentOfRowTotal: '% of Row Total',
      percentOfParentRowTotal: '% of Parent Row Total',
      percentOfParentColumnTotal: '% of Parent Column Total',
      percentOfParentTotal: '% of Parent Total',
      percentOf: '% Of',
      differenceFrom: 'Difference From',
      percentDifferenceFrom: '% Difference From',
      runningTotalIn: 'Running Total In',
      percentRunningTotalIn: '% Running Total In',
      rankAscending: 'Rank Smallest to Largest',
      rankDescending: 'Rank Largest to Smallest',
    });
  });
});

describe('aggregationsForKind', () => {
  it('offers every aggregation for numbers', () => {
    expect(aggregationsForKind('number')).toEqual([...AGGREGATIONS]);
  });

  it('offers Latest, Earliest, and Number of days for dates, in that order', () => {
    expect(aggregationsForKind('date')).toEqual(['max', 'min', 'distinctCount']);
  });

  it('offers Count and Distinct Count for text', () => {
    expect(aggregationsForKind('string')).toEqual(['count', 'distinctCount']);
  });

  it('still accepts Count on a date field, so an API config keeps working', () => {
    expect(allowsAggregation('date', 'count')).toBe(true);
    expect(allowsAggregation('date', 'max')).toBe(true);
    expect(allowsAggregation('date', 'sum')).toBe(false);
    expect(allowsAggregation('string', 'count')).toBe(true);
    expect(allowsAggregation('string', 'min')).toBe(false);
    expect(allowsAggregation('number', 'varP')).toBe(true);
  });

  it('returns a fresh array each time', () => {
    const list = aggregationsForKind('number');

    list.pop();
    expect(aggregationsForKind('number')).toHaveLength(13);
  });
});

describe('sameValue', () => {
  const sum: ValueSpec = { field: 'revenue', aggregation: 'sum' };

  it('compares field and aggregation', () => {
    expect(sameValue(sum, { field: 'revenue', aggregation: 'sum' })).toBe(true);
    expect(sameValue(sum, { field: 'revenue', aggregation: 'avg' })).toBe(false);
    expect(sameValue(sum, { field: 'units', aggregation: 'sum' })).toBe(false);
  });

  it('compares showAs deeply, absent equal to absent only', () => {
    const grand: ValueSpec = { ...sum, showAs: { type: 'percentOfGrandTotal' } };

    expect(sameValue(grand, { ...sum, showAs: { type: 'percentOfGrandTotal' } })).toBe(true);
    expect(sameValue(grand, sum)).toBe(false);
    expect(sameValue(sum, { ...sum, showAs: undefined })).toBe(true);
    expect(sameValue(grand, { ...sum, showAs: { type: 'percentOfRowTotal' } })).toBe(false);
  });

  it('compares base fields and base items, telling 2023 from "2023" and BLANK', () => {
    const diff = (item: ValueSpec['showAs']): ValueSpec => ({ ...sum, showAs: item });
    const year2023 = diff({ type: 'differenceFrom', field: 'year', item: { kind: 'value', key: 2023 } });

    expect(
      sameValue(year2023, diff({ type: 'differenceFrom', field: 'year', item: { kind: 'value', key: 2023 } }))
    ).toBe(true);
    expect(
      sameValue(year2023, diff({ type: 'differenceFrom', field: 'year', item: { kind: 'value', key: '2023' } }))
    ).toBe(false);
    expect(
      sameValue(year2023, diff({ type: 'differenceFrom', field: 'year', item: { kind: 'value', key: BLANK } }))
    ).toBe(false);
    expect(sameValue(year2023, diff({ type: 'differenceFrom', field: 'year', item: { kind: 'previous' } }))).toBe(
      false
    );
    expect(sameValue(year2023, diff({ type: 'percentOf', field: 'year', item: { kind: 'value', key: 2023 } }))).toBe(
      false
    );
    expect(
      sameValue(year2023, diff({ type: 'differenceFrom', field: 'quarter', item: { kind: 'value', key: 2023 } }))
    ).toBe(false);
    expect(sameValue(
      diff({ type: 'runningTotalIn', field: 'year' }),
      diff({ type: 'runningTotalIn', field: 'year' }),
    )).toBe(true);
  });
});

describe('valueKey', () => {
  it('keeps the old key for a value without showAs', () => {
    expect(valueKey({ field: 'revenue', aggregation: 'sum' })).toBe('sum:revenue');
  });

  it('adds a showAs code after a tilde', () => {
    expect(valueKey({ field: 'revenue', aggregation: 'sum', showAs: { type: 'percentOfGrandTotal' } }))
      .toBe('sum~{"type":"percentOfGrandTotal"}:revenue');
  });
});

describe('sameConfig', () => {
  const base: PivotConfig = {
    rows: ['region'],
    columns: ['year'],
    sort: null,
    values: [{ field: 'revenue',
      aggregation: 'sum' as const,
      showAs: {
        type: 'differenceFrom' as const, field: 'region', item: { kind: 'value' as const, key: BLANK }
      } }],
  };

  it('compares rows, columns, values (deep, with sameValue), and sort', () => {
    expect(sameConfig(base, { ...base, values: base.values.map(v => ({ ...v })) })).toBe(true);
    expect(sameConfig(base, { ...base, rows: [] })).toBe(false);
    expect(sameConfig(base, { ...base, columns: ['region'] })).toBe(false);
    expect(sameConfig(base, { ...base, sort: { by: 'label', order: 'desc' } })).toBe(false);
    expect(
      sameConfig({ ...base, sort: { by: 'label', order: 'desc' } }, { ...base, sort: { by: 'label', order: 'desc' } })
    ).toBe(true);
  });

  it('tells a BLANK base item from a string one and NaN from Infinity (JSON cannot)', () => {
    const withKey = (key: LabelKey): PivotConfig => ({
      ...base,
      values: [{ field: 'revenue',
        aggregation: 'sum' as const,
        showAs: {
          type: 'percentOf' as const, field: 'region', item: { kind: 'value' as const, key }
        } }],
    });

    expect(sameConfig(withKey(BLANK), withKey(BLANK))).toBe(true);
    expect(sameConfig(withKey(BLANK), withKey('(blank)'))).toBe(false);
    expect(sameConfig(withKey(Number.NaN), withKey(Infinity))).toBe(false);
    expect(sameConfig(withKey(2023), withKey('2023'))).toBe(false);
  });

  it('compares the value order', () => {
    const a: PivotConfig = { ...base,
      values: [
        { field: 'revenue', aggregation: 'sum' as const }, { field: 'revenue', aggregation: 'avg' as const }
      ] };

    expect(sameConfig(a, { ...a, values: [...a.values].reverse() })).toBe(false);
  });
});

describe('aggregationLabel', () => {
  it('names date aggregations Latest, Earliest, and Number of days', () => {
    expect(aggregationLabel('max', 'date')).toBe('Latest');
    expect(aggregationLabel('min', 'date')).toBe('Earliest');
    expect(aggregationLabel('distinctCount', 'date')).toBe('Number of days');
    expect(aggregationLabel('count', 'date')).toBe('Count');
  });

  it('keeps Excel names for numbers and text', () => {
    expect(aggregationLabel('max', 'number')).toBe('Max');
    expect(aggregationLabel('min', 'number')).toBe('Min');
    expect(aggregationLabel('distinctCount', 'string')).toBe('Distinct Count');
    expect(aggregationLabel('sum', 'number')).toBe('Sum');
  });
});
