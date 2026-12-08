import { describeColumnKey, encodeColumnKey, valueLabel, valueLabels, valueOccurrences } from '../columnKeys';
import { groupFields } from '../dateGroups';
import { BLANK } from '../labels';
import { SHOW_AS_TYPES, type BaseItem, type FieldDescriptor, type ShowAs, type ValueSpec } from '../types';

const fields: FieldDescriptor[] = [
  { key: 'revenue', label: 'Revenue', kind: 'number' },
  { key: 'a:b', label: 'Odd', kind: 'number' },
  { key: 'a:b@c', label: 'Odder', kind: 'number' },
];
const sum = { field: 'revenue', aggregation: 'sum' as const };

describe('column keys', () => {
  it('encodes leaf, subtotal, and grand total keys', () => {
    expect(encodeColumnKey(sum, ['2023', 'Q1'], 'leaf')).toBe('sum:revenue@"2023" › "Q1"');
    expect(encodeColumnKey(sum, ['2023'], 'total')).toBe('sum:revenue@"2023" › total');
    expect(encodeColumnKey(sum, [], 'grand')).toBe('sum:revenue@grand');
  });

  it('round-trips labels that contain quotes, separators, and marker words', () => {
    const path = ['a "q" › b', 'total', 'grand', '\\'];
    const key = encodeColumnKey(sum, path, 'leaf');

    expect(describeColumnKey(key, fields)).toEqual({
      value: sum, occurrence: 1, path, kind: 'leaf', label: `Sum of Revenue (${path.join(' › ')})`
    });
    expect(describeColumnKey(encodeColumnKey(sum, ['grand'], 'total'), fields)).toMatchObject(
      { path: ['grand'], kind: 'total' }
    );
  });

  it('describes keys with readable labels', () => {
    expect(describeColumnKey('sum:revenue@"2023" › "Q1"', fields)?.label).toBe('Sum of Revenue (2023 › Q1)');
    expect(describeColumnKey('sum:revenue@"2023" › total', fields)?.label).toBe('Sum of Revenue (2023 Total)');
    expect(describeColumnKey('sum:revenue@"2023" › "Q1" › total', fields)?.label).toBe(
      'Sum of Revenue (2023 › Q1 Total)'
    );
    expect(describeColumnKey('sum:revenue@grand', fields)?.label).toBe('Sum of Revenue (Grand total)');
    expect(describeColumnKey('count:*@grand', fields)?.label).toBe('Count of records (Grand total)');
  });

  it('matches the longest field key when a field key contains @ or :', () => {
    expect(describeColumnKey('max:a:b@c@"x"', fields)).toMatchObject(
      { value: { field: 'a:b@c', aggregation: 'max' }, path: ['x'] }
    );
    expect(describeColumnKey('max:a:b@"x"', fields)).toMatchObject(
      { value: { field: 'a:b', aggregation: 'max' }, path: ['x'] }
    );
  });

  it('returns null for the label column and malformed keys', () => {
    expect(describeColumnKey('label', fields)).toBeNull();
    expect(describeColumnKey('sum:revenue@2023', fields)).toBeNull();
    expect(describeColumnKey('sum:nope@grand', fields)).toBeNull();
    expect(describeColumnKey('sum:revenue@"a" › ', fields)).toBeNull();
  });

  it('keeps the old keys for values without showAs', () => {
    expect(encodeColumnKey({ field: 'revenue', aggregation: 'avg' }, ['2023'], 'leaf')).toBe('avg:revenue@"2023"');
    expect(encodeColumnKey({ field: 'revenue', aggregation: 'sum', showAs: undefined }, [], 'grand')).toBe(
      'sum:revenue@grand'
    );
  });

  it('describes keys of the new aggregations, telling var from varP', () => {
    for (const aggregation of [
      'distinctCount', 'median', 'product', 'countNumbers', 'stdDev', 'stdDevP', 'var', 'varP'
    ] as const) {
      const value = { field: 'revenue', aggregation };

      expect(describeColumnKey(encodeColumnKey(value, ['x'], 'leaf'), fields)).toMatchObject(
        { value, path: ['x'], kind: 'leaf' }
      );
    }
  });
});

describe('column keys of repeated values', () => {
  const grand: ShowAs = { type: 'percentOfGrandTotal' };

  it('numbers the second and later copies in the key, before the field', () => {
    expect(encodeColumnKey(sum, ['2023'], 'leaf', 1)).toBe('sum:revenue@"2023"');
    expect(encodeColumnKey(sum, ['2023'], 'leaf', 2)).toBe('sum#2:revenue@"2023"');
    expect(encodeColumnKey(sum, [], 'grand', 3)).toBe('sum#3:revenue@grand');
    expect(encodeColumnKey({ ...sum, showAs: grand }, [], 'grand', 2)).toBe(
      'sum~{"type":"percentOfGrandTotal"}#2:revenue@grand'
    );
  });

  it('round-trips the number, also with showAs and odd field keys', () => {
    expect(describeColumnKey('sum#2:revenue@"2023" › total', fields)).toEqual({
      value: sum, occurrence: 2, path: ['2023'], kind: 'total', label: 'Sum of Revenue 2 (2023 Total)',
    });
    expect(describeColumnKey(encodeColumnKey({ ...sum, showAs: grand }, [], 'grand', 2), fields))
      .toMatchObject(
        { value: { ...sum, showAs: grand }, occurrence: 2, label: 'Sum of Revenue 2 (% of Grand Total) (Grand total)' }
      );
    expect(describeColumnKey('max#12:a:b@c@"x"', fields)).toMatchObject(
      { value: { field: 'a:b@c', aggregation: 'max' }, occurrence: 12 }
    );
  });

  it('rejects a number that does not re-encode', () => {
    expect(describeColumnKey('sum#1:revenue@grand', fields)).toBeNull();
    expect(describeColumnKey('sum#02:revenue@grand', fields)).toBeNull();
    expect(describeColumnKey('sum#:revenue@grand', fields)).toBeNull();
    expect(describeColumnKey('sum#x:revenue@grand', fields)).toBeNull();
  });

  it('counts copies of the exact value only', () => {
    const values: ValueSpec[] = [
      sum, { ...sum, showAs: grand }, sum, { field: 'revenue', aggregation: 'avg' }, { ...sum, showAs: grand }, sum
    ];

    expect(valueOccurrences(values)).toEqual([1, 1, 2, 1, 2, 3]);
    expect(valueLabels(values, fields)).toEqual([
      'Sum of Revenue', 'Sum of Revenue (% of Grand Total)', 'Sum of Revenue 2', 'Average of Revenue',
      'Sum of Revenue 2 (% of Grand Total)', 'Sum of Revenue 3',
    ]);
  });
});

describe('column keys with showAs', () => {
  const items: BaseItem[] = [
    { kind: 'previous' },
    { kind: 'next' },
    { kind: 'value', key: 2023 },
    { kind: 'value', key: '2023' },
    { kind: 'value', key: BLANK },
    { kind: 'value', key: 'a › b ~ c: "d" @ e } {' },
    { kind: 'value', key: Infinity },
    { kind: 'value', key: -2.5 },
  ];

  function showAsOf(type: ShowAs['type'], item: BaseItem): ShowAs {
    switch (type) {
      case 'percentOfGrandTotal':
      case 'percentOfColumnTotal':
      case 'percentOfRowTotal':
      case 'percentOfParentRowTotal':
      case 'percentOfParentColumnTotal':
        return { type };
      case 'percentOf':
      case 'differenceFrom':
      case 'percentDifferenceFrom':
        return { type, field: 'a:b', item };
      default:
        return { type, field: 'a:b' };
    }
  }

  it('round-trips every showAs type and base item on every column kind', () => {
    const seen = new Set<string>();

    for (const type of SHOW_AS_TYPES) {
      for (const item of items) {
        const value: ValueSpec = { field: 'a:b@c', aggregation: 'sum', showAs: showAsOf(type, item) };

        for (const [path, kind] of [[['x › y', '~'], 'leaf'], [['2023'], 'total'], [[], 'grand']] as const) {
          const key = encodeColumnKey(value, [...path], kind);
          const described = describeColumnKey(key, fields);

          seen.add(key);
          // Vitest failure message: `key`.
          expect(described).toMatchObject({ value, path, kind });
          expect(described?.value.showAs).toStrictEqual(value.showAs);
        }
      }
    }

    // Distinct showAs values give distinct keys (types without an item repeat across items).
    expect(seen.size).toBe(3 * (5 + (3 * items.length) + 5));
  });

  it('builds a readable key: the showAs JSON after a tilde', () => {
    const value: ValueSpec = { field: 'revenue',
      aggregation: 'sum',
      showAs: {
        type: 'differenceFrom', field: 'year', item: { kind: 'value', key: 2023 }
      } };

    expect(encodeColumnKey(value, ['North'], 'leaf'))
      .toBe('sum~{"type":"differenceFrom","field":"year","item":{"kind":"value","key":2023}}:revenue@"North"');
    expect(encodeColumnKey(
      { ...value, showAs: { type: 'percentOf', field: 'year', item: { kind: 'value', key: BLANK } } }, [], 'grand'
    ))
      .toBe('sum~{"type":"percentOf","field":"year","item":{"kind":"value","key":null}}:revenue@grand');
  });

  it('labels the value with its showAs suffix', () => {
    const value: ValueSpec = { field: 'revenue', aggregation: 'sum', showAs: { type: 'percentOfGrandTotal' } };

    expect(describeColumnKey(encodeColumnKey(value, [], 'grand'), fields)?.label).toBe(
      'Sum of Revenue (% of Grand Total) (Grand total)'
    );
  });

  it('rejects malformed or non-canonical showAs codes', () => {
    expect(describeColumnKey('sum~{"type":"nope"}:revenue@grand', fields)).toBeNull();
    expect(describeColumnKey('sum~{"type":"percentOf","field":"year"}:revenue@grand', fields)).toBeNull();
    expect(describeColumnKey('sum~{"type":"runningTotalIn"}:revenue@grand', fields)).toBeNull();
    expect(describeColumnKey('sum~{ "type":"percentOfGrandTotal"}:revenue@grand', fields)).toBeNull();
    expect(describeColumnKey('sum~{"type":"percentOfGrandTotal":revenue@grand', fields)).toBeNull();
    expect(describeColumnKey('sum~:revenue@grand', fields)).toBeNull();
  });
});

describe('valueLabel', () => {
  const people: FieldDescriptor[] = [{ key: 'revenue', label: 'Revenue', kind: 'number' }];

  it('names the aggregation and the field', () => {
    expect(valueLabel({ field: 'revenue', aggregation: 'distinctCount' }, people)).toBe('Distinct Count of Revenue');
    expect(valueLabel({ field: 'revenue', aggregation: 'stdDevP' }, people)).toBe('StdDevp of Revenue');
    expect(valueLabel({ field: '*', aggregation: 'count' }, people)).toBe('Count of records');
  });

  it('adds the showAs label in parentheses', () => {
    expect(valueLabel({ field: 'revenue', aggregation: 'sum', showAs: { type: 'percentOfGrandTotal' } }, people))
      .toBe('Sum of Revenue (% of Grand Total)');
    expect(valueLabel({ field: 'revenue',
      aggregation: 'avg',
      showAs: {
        type: 'differenceFrom', field: 'year', item: { kind: 'previous' }
      } }, people))
      .toBe('Average of Revenue (Difference From)');
    expect(
      valueLabel({ field: '*', aggregation: 'count', showAs: { type: 'rankDescending', field: 'region' } }, people)
    )
      .toBe('Count of records (Rank Largest to Smallest)');
  });

  it('names date values Latest, Earliest, and Number of days in', () => {
    const dates: FieldDescriptor[] = [{ key: 'orderDate', label: 'Order date', kind: 'date' }];

    expect(valueLabel({ field: 'orderDate', aggregation: 'max' }, dates)).toBe('Latest Order date');
    expect(valueLabel({ field: 'orderDate', aggregation: 'min' }, dates)).toBe('Earliest Order date');
    expect(valueLabel({ field: 'orderDate', aggregation: 'distinctCount' }, dates)).toBe(
      'Number of days in Order date'
    );
    expect(valueLabel({ field: 'orderDate', aggregation: 'count' }, dates)).toBe('Count of Order date');
    expect(valueLabel({ field: 'orderDate', aggregation: 'max', showAs: { type: 'percentOfGrandTotal' } }, dates))
      .toBe('Latest Order date (% of Grand Total)');
    expect(describeColumnKey('max:orderDate@grand', dates)?.label).toBe('Latest Order date (Grand total)');
  });

  it('names a value on a grouped date field after the date, not its finest unit (values read raw dates)', () => {
    const grouped = groupFields(
      [{ key: 'orderDate', label: 'Order date', kind: 'date' }], { orderDate: ['years', 'months'] }
    );

    expect(grouped.map(f => f.label)).toEqual(['Years (Order date)', 'Months (Order date)']);
    expect(
      valueLabels([{ field: 'orderDate', aggregation: 'max' }, { field: 'orderDate', aggregation: 'count' }], grouped)
    )
      .toEqual(['Latest Order date', 'Count of Order date']);
    expect(valueLabel({ field: 'orderDate#years', aggregation: 'count' }, grouped)).toBe('Count of Years (Order date)');
  });
});
