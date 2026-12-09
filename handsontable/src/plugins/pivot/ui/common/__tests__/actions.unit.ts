import { AGGREGATIONS, BLANK, type FieldDescriptor, type PivotConfig, type ShowAs } from '../../../engine';
import {
  addToZone, aggregationsFor, checkField, defaultAggregation, defaultZone, dropInto, droppedAt, leavingPills,
  hasValue, isFieldUsed, removeChip, removeField, setAggregation, setShowAs, canSwapAxes, swapAxes,
  isDuplicateDrop,
} from '../actions';

const fields: FieldDescriptor[] = [
  { key: 'region', label: 'Region', kind: 'string' },
  { key: 'country', label: 'Country', kind: 'string' },
  { key: 'orderDate', label: 'Order date', kind: 'date' },
  { key: 'year', label: 'Year', kind: 'number' },
  { key: 'revenue', label: 'Revenue', kind: 'number' },
];

function config(partial: Partial<PivotConfig> = {}): PivotConfig {
  return { rows: [], columns: [], values: [], sort: null, ...partial };
}

const field = (key: string) => fields.find(f => f.key === key) as FieldDescriptor;
const sum = (f: string) => ({ field: f, aggregation: 'sum' as const });
const count = (f: string) => ({ field: f, aggregation: 'count' as const });
const grand: ShowAs = { type: 'percentOfGrandTotal' };

describe('aggregationsFor / defaultAggregation', () => {
  it('offers every aggregation for numbers, Latest, Earliest, and Number of days for dates, Count and Distinct Count for text', () => {
    expect(aggregationsFor(field('revenue'))).toEqual([...AGGREGATIONS]);
    expect(aggregationsFor(undefined)).toEqual([...AGGREGATIONS]);
    expect(aggregationsFor(field('orderDate'))).toEqual(['max', 'min', 'distinctCount']);
    expect(aggregationsFor(field('region'))).toEqual(['count', 'distinctCount']);
  });

  it('defaults to Sum for numbers, Latest for dates, and Count for text', () => {
    expect(defaultAggregation(field('revenue'))).toBe('sum');
    expect(defaultAggregation(field('orderDate'))).toBe('max');
    expect(defaultAggregation(field('region'))).toBe('count');
  });
});

describe('isFieldUsed / hasValue', () => {
  it('tells whether a field is in rows, columns, or values', () => {
    const c = config({ rows: ['region'], columns: ['year'], values: [sum('revenue')] });

    expect(['region', 'year', 'revenue', 'country'].map(k => isFieldUsed(c, k))).toEqual([true, true, true, false]);
  });

  it('tells whether a field + aggregation pair exists', () => {
    const c = config({ values: [sum('revenue')] });

    expect(hasValue(c, 'revenue', 'sum')).toBe(true);
    expect(hasValue(c, 'revenue', 'avg')).toBe(false);
  });

  it('compares the Show values as too (field + aggregation + showAs)', () => {
    const c = config({ values: [{ ...sum('revenue'), showAs: grand }] });

    expect(hasValue(c, 'revenue', 'sum')).toBe(false);
    expect(hasValue(c, 'revenue', 'sum', { type: 'percentOfGrandTotal' })).toBe(true);
    expect(hasValue(c, 'revenue', 'sum', { type: 'percentOfRowTotal' })).toBe(false);
  });
});

describe('addToZone', () => {
  it('appends a field to Rows', () => {
    expect(addToZone(config({ rows: ['region'] }), 'country', 'rows', fields).rows).toEqual(['region', 'country']);
  });

  it('moves a field off the other axis', () => {
    const next = addToZone(config({ rows: ['region', 'year'] }), 'year', 'columns', fields);

    expect(next.rows).toEqual(['region']);
    expect(next.columns).toEqual(['year']);
  });

  it('keeps the field in Values when it is added to an axis', () => {
    expect(
      addToZone(config({ values: [count('region')] }), 'region', 'rows', fields).values
    ).toEqual([count('region')]);
  });

  it('leaves the config alone when the field is already in that zone', () => {
    const c = config({ rows: ['region', 'country'] });

    expect(addToZone(c, 'region', 'rows', fields)).toEqual(c);
  });

  it('adds a value with the given aggregation, or the default one', () => {
    expect(
      addToZone(config(), 'revenue', 'values', fields, 'avg').values
    ).toEqual([{ field: 'revenue', aggregation: 'avg' }]);
    expect(addToZone(config(), 'region', 'values', fields).values).toEqual([count('region')]);
  });

  it('adds a copy of a value that is already there', () => {
    const c = config({ values: [sum('revenue')] });

    expect(addToZone(c, 'revenue', 'values', fields, 'sum').values).toEqual([sum('revenue'), sum('revenue')]);
    expect(addToZone(c, 'revenue', 'values', fields).values).toEqual([sum('revenue'), sum('revenue')]);
  });

  it('never copies a row or column field', () => {
    const c = config({ rows: ['region'], columns: ['country'] });

    expect(addToZone(c, 'region', 'rows', fields)).toBe(c);
    expect(addToZone(c, 'country', 'columns', fields)).toBe(c);
    expect(addToZone(c, 'region', 'columns', fields)).toMatchObject({ rows: [], columns: ['country', 'region'] });
  });
});

describe('dropInto', () => {
  it('drops a list field into Rows at the given index', () => {
    expect(
      dropInto(config({ rows: ['region'] }), { zone: 'list', field: 'country' }, 'rows', 0, fields).rows
    ).toEqual(['country', 'region']);
  });

  it('reorders a chip within its zone (slots count before the chip is taken out)', () => {
    const c = config({ rows: ['region', 'country', 'orderDate'] });

    expect(
      dropInto(c, { zone: 'rows', field: 'region' }, 'rows', 3, fields).rows
    ).toEqual(['country', 'orderDate', 'region']);
    expect(
      dropInto(c, { zone: 'rows', field: 'orderDate' }, 'rows', 0, fields).rows
    ).toEqual(['orderDate', 'region', 'country']);
  });

  it('reorders values by index', () => {
    const c = config({ values: [sum('revenue'), count('region')] });

    expect(
      dropInto(c, { zone: 'values', index: 1 }, 'values', 0, fields).values
    ).toEqual([count('region'), sum('revenue')]);
  });

  it('moves a value chip to an axis without its aggregation', () => {
    const next = dropInto(config({ values: [sum('year')] }), { zone: 'values', index: 0 }, 'columns', 0, fields);

    expect(next.values).toEqual([]);
    expect(next.columns).toEqual(['year']);
  });

  it('moves an axis chip into Values with the default aggregation', () => {
    const next = dropInto(config({ rows: ['region'] }), { zone: 'rows', field: 'region' }, 'values', 0, fields);

    expect(next.rows).toEqual([]);
    expect(next.values).toEqual([count('region')]);
  });

  it('adds a copy when a field moves into Values next to its own value', () => {
    const c = config({ rows: ['region'], values: [count('region')] });

    expect(
      dropInto(c, { zone: 'rows', field: 'region' }, 'values', 1, fields)
    ).toMatchObject({ rows: [], values: [count('region'), count('region')] });
    expect(
      dropInto(c, { zone: 'list', field: 'region' }, 'values', 0, fields)
    ).toMatchObject({ rows: ['region'], values: [count('region'), count('region')] });
  });

  it('moves, never copies, a field dropped on Rows or Columns while it is on an axis', () => {
    const c = config({ rows: ['region', 'country'], columns: ['orderDate'] });

    expect(dropInto(c, { zone: 'list', field: 'region' }, 'rows', 2, fields).rows).toEqual(['country', 'region']);
    expect(
      dropInto(c, { zone: 'list', field: 'region' }, 'columns', 0, fields)
    ).toMatchObject({ rows: ['country'], columns: ['region', 'orderDate'] });
    expect(
      dropInto(c, { zone: 'rows', field: 'region' }, 'columns', 1, fields)
    ).toMatchObject({ rows: ['country'], columns: ['orderDate', 'region'] });
    expect(
      dropInto(c, { zone: 'columns', field: 'orderDate' }, 'rows', 0, fields)
    ).toMatchObject({ rows: ['orderDate', 'region', 'country'], columns: [] });
  });

  it('moves one copy of a repeated value by index', () => {
    const c = config({ values: [sum('revenue'), count('region'), sum('revenue')] });

    expect(
      dropInto(c, { zone: 'values', index: 2 }, 'values', 0, fields).values
    ).toEqual([sum('revenue'), sum('revenue'), count('region')]);
    expect(dropInto(c, { zone: 'values', index: 2 }, 'rows', 0, fields)).toMatchObject(
      { rows: ['revenue'], values: [sum('revenue'), count('region')] }
    );
  });

  it('ignores a value index that does not exist', () => {
    const c = config();

    expect(dropInto(c, { zone: 'values', index: 3 }, 'rows', 0, fields)).toEqual(c);
  });
});

describe('isDuplicateDrop', () => {
  const layout = config({ rows: ['region'], columns: ['year'], values: [{ field: 'revenue', aggregation: 'sum' }] });
  const list = (field: string) => ({ zone: 'list' as const, field });

  it('blocks a new copy of a field over the axis zone that holds it', () => {
    expect(isDuplicateDrop(layout, list('region'), 'rows', [])).toBe(true);
    expect(isDuplicateDrop(layout, list('year'), 'columns', [])).toBe(true);
  });

  it('lets a field move to the other axis, and new fields in', () => {
    expect(isDuplicateDrop(layout, list('region'), 'columns', [])).toBe(false);
    expect(isDuplicateDrop(layout, list('country'), 'rows', [])).toBe(false);
  });

  it('Values take copies', () => {
    expect(isDuplicateDrop(layout, list('revenue'), 'values', [])).toBe(false);
  });

  it('blocks Filters for a field that already has a filter', () => {
    expect(isDuplicateDrop(layout, list('region'), 'filters', ['region'])).toBe(true);
    expect(isDuplicateDrop(layout, list('country'), 'filters', ['region'])).toBe(false);
  });

  it('never blocks a pill: it reorders in its own zone or moves', () => {
    expect(isDuplicateDrop(layout, { zone: 'rows', field: 'region' }, 'rows', [])).toBe(false);
    expect(isDuplicateDrop(layout, { zone: 'rows', field: 'region' }, 'filters', ['region'])).toBe(false);
  });
});

describe('removeChip / removeField', () => {
  it('removes one chip', () => {
    const c = config({ rows: ['region'], values: [count('region'), sum('revenue')] });

    expect(removeChip(c, { zone: 'rows', field: 'region' }).rows).toEqual([]);
    expect(removeChip(c, { zone: 'values', index: 0 }).values).toEqual([sum('revenue')]);
  });

  it('removes one copy of a repeated value by index', () => {
    const avg = { field: 'revenue', aggregation: 'avg' as const };

    expect(
      removeChip(config({ values: [sum('revenue'), avg, sum('revenue')] }), { zone: 'values', index: 2 }).values
    ).toEqual([sum('revenue'), avg]);
  });

  it('removes a field from every zone', () => {
    const next = removeField(
      config({ rows: ['region'], columns: ['country'], values: [count('region'), sum('revenue')] }), 'region'
    );

    expect(next.rows).toEqual([]);
    expect(next.columns).toEqual(['country']);
    expect(next.values).toEqual([sum('revenue')]);
  });
});

describe('setAggregation', () => {
  it('replaces the aggregation in place', () => {
    expect(setAggregation(config({ values: [sum('revenue'), count('region')] }), 0, 'avg').values)
      .toEqual([{ field: 'revenue', aggregation: 'avg' }, count('region')]);
  });

  it('allows a change that copies another value, and changes only that copy', () => {
    const avg = { field: 'revenue', aggregation: 'avg' as const };

    expect(setAggregation(config({ values: [sum('revenue'), avg] }), 0, 'avg').values).toEqual([avg, avg]);
    expect(
      setAggregation(config({ values: [sum('revenue'), sum('revenue')] }), 1, 'avg').values
    ).toEqual([sum('revenue'), avg]);
  });

  it('keeps the Show values as, and returns the same config for the same aggregation or a missing index', () => {
    const c = config(
      {
        values: [
          { ...sum('revenue'), showAs: grand },
          { field: 'revenue', aggregation: 'avg' as const, showAs: grand },
        ],
      }
    );

    expect(setAggregation(c, 0, 'avg').values[0]).toEqual({ field: 'revenue', aggregation: 'avg', showAs: grand });
    expect(setAggregation(c, 0, 'sum')).toBe(c);
    expect(setAggregation(c, 4, 'avg')).toBe(c);
  });
});

describe('setShowAs', () => {
  const diff = (key: string | typeof BLANK): ShowAs => (
    { type: 'differenceFrom', field: 'year', item: { kind: 'value', key } }
  );

  it('sets, replaces, and clears the Show values as of one value', () => {
    const c = config({ columns: ['year'], values: [sum('revenue'), count('region')] });
    const set = setShowAs(c, 0, grand);

    expect(set.values).toEqual([{ ...sum('revenue'), showAs: grand }, count('region')]);
    expect(setShowAs(set, 0, diff(BLANK)).values[0]).toEqual({ ...sum('revenue'), showAs: diff(BLANK) });
    expect(setShowAs(set, 0, null).values[0]).toEqual(sum('revenue'));
    expect(setShowAs(set, 0, null).values[0]).not.toHaveProperty('showAs');
  });

  it('returns the same config for a missing index or the same showAs', () => {
    const c = config({ values: [sum('revenue'), { ...sum('revenue'), showAs: grand }] });

    expect(setShowAs(c, 5, grand)).toBe(c);
    expect(setShowAs(c, 1, { type: 'percentOfGrandTotal' })).toBe(c);
    expect(setShowAs(c, 0, null)).toBe(c);
  });

  it('allows a change that copies another value', () => {
    const c = config({ values: [sum('revenue'), { ...sum('revenue'), showAs: grand }] });

    expect(setShowAs(c, 0, grand).values).toEqual(
      [{ ...sum('revenue'), showAs: grand }, { ...sum('revenue'), showAs: grand }]
    );
    expect(setShowAs(c, 1, null).values).toEqual([sum('revenue'), sum('revenue')]);
  });
});

describe('defaultZone', () => {
  it('puts a number with 2–12 distinct values in Columns', () => {
    expect(defaultZone(field('year'), () => 4)).toBe('columns');
    expect(defaultZone(field('year'), () => 12)).toBe('columns');
  });

  it('puts any other number in Values', () => {
    expect(defaultZone(field('revenue'), () => 13)).toBe('values');
    expect(defaultZone(field('revenue'), () => 1)).toBe('values');
  });

  it('puts everything else in Rows', () => {
    expect(defaultZone(field('region'), () => 4)).toBe('rows');
    expect(defaultZone(field('orderDate'), () => 4)).toBe('rows');
  });
});

describe('checkField', () => {
  it('adds a number to Values as Sum by default', () => {
    expect(checkField(config(), field('revenue')).values).toEqual([sum('revenue')]);
  });

  it('uses the zone a defaultZone callback picks', () => {
    expect(checkField(config(), field('year'), () => 'columns').columns).toEqual(['year']);
    expect(checkField(config(), field('region'), () => 'values').values).toEqual([count('region')]);
  });

  it('leaves a used field alone', () => {
    const c = config({ columns: ['region'] });

    expect(checkField(c, field('region'))).toEqual(c);
  });
});

describe('swapAxes / canSwapAxes', () => {
  it('moves every row field to columns and every column field to rows, keeping their order, values, and sort', () => {
    const sort = { by: 'label' as const, order: 'desc' as const };
    const before = config(
      { rows: ['region', 'country'], columns: ['year'], values: [{ ...sum('revenue'), showAs: grand }], sort }
    );
    const after = swapAxes(before);

    expect(after).toEqual(
      { rows: ['year'], columns: ['region', 'country'], values: [{ ...sum('revenue'), showAs: grand }], sort }
    );
    expect(after.values).toBe(before.values);
    expect(swapAxes(after)).toEqual(before);
  });

  it('swaps a single axis into the other one', () => {
    expect(swapAxes(config({ rows: ['region'] }))).toEqual(config({ columns: ['region'] }));
    expect(swapAxes(config({ columns: ['year'] }))).toEqual(config({ rows: ['year'] }));
  });

  it('returns the same config when Rows and Columns are both empty', () => {
    const empty = config({ values: [sum('revenue')] });

    expect(swapAxes(empty)).toBe(empty);
  });

  it('allows a swap with a field on either axis', () => {
    expect(canSwapAxes(config())).toBe(false);
    expect(canSwapAxes(config({ values: [sum('revenue')] }))).toBe(false);
    expect(canSwapAxes(config({ rows: ['region'] }))).toBe(true);
    expect(canSwapAxes(config({ columns: ['year'] }))).toBe(true);
  });
});

describe('leavingPills / droppedAt', () => {
  it('lists the axis pills a drop takes out of another zone, never the dragged chip', () => {
    const before = config({ rows: ['region', 'country'], columns: ['year'] });
    const fromList = dropInto(before, { zone: 'list', field: 'country' }, 'columns', 0, fields);
    const fromRows = dropInto(before, { zone: 'rows', field: 'country' }, 'columns', 0, fields);

    expect(leavingPills(before, fromList, { zone: 'list', field: 'country' })).toEqual([{ zone: 'rows', index: 1 }]);
    expect(leavingPills(before, fromRows, { zone: 'rows', field: 'country' })).toEqual([]);
    expect(
      leavingPills(
        before,
        dropInto(before, { zone: 'list', field: 'revenue' }, 'values', 0, fields),
        { zone: 'list', field: 'revenue' }
      )
    ).toEqual([]);
  });

  it('finds where the dropped pill sits in the new config', () => {
    const before = config({ rows: ['region', 'country'], values: [sum('revenue'), count('region')] });
    const drop = (source: Parameters<typeof dropInto>[1], zone: Parameters<typeof dropInto>[2], index: number) => (
      droppedAt(before, source, zone, index, dropInto(before, source, zone, index, fields))
    );

    expect(drop({ zone: 'rows', field: 'region' }, 'rows', 2)).toBe(1);
    expect(drop({ zone: 'list', field: 'year' }, 'columns', 0)).toBe(0);
    expect(drop({ zone: 'values', index: 0 }, 'values', 2)).toBe(1);
    expect(drop({ zone: 'list', field: 'year' }, 'values', 9)).toBe(2);
    expect(drop({ zone: 'rows', field: 'country' }, 'values', 1)).toBe(1);
  });
});
