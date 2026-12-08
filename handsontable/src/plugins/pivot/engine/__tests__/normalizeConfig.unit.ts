import { fallbackSorts, normalizeConfig } from '../normalizeConfig';
import { BLANK, type LabelKey } from '../labels';
import { emptyConfig, type FieldDescriptor, type ShowAs, type ValueSpec } from '../types';

const fields: FieldDescriptor[] = [
  { key: 'region', label: 'Region', kind: 'string' },
  { key: 'year', label: 'Year', kind: 'number' },
  { key: 'quarter', label: 'Quarter', kind: 'number' },
  { key: 'revenue', label: 'Revenue', kind: 'number' },
  { key: 'day', label: 'Day', kind: 'date' },
];

describe('normalizeConfig', () => {
  it('drops unknown fields with a warning', () => {
    const warn = jest.fn();
    const result = normalizeConfig({
      rows: ['region', 'nope'], columns: ['missing', 'year'], values: [{ field: 'x', aggregation: 'sum' }]
    }, emptyConfig(), fields, warn);

    expect(result.rows).toEqual(['region']);
    expect(result.columns).toEqual(['year']);
    expect(result.values).toEqual([]);
    expect(warn).toHaveBeenCalledTimes(3);
  });

  it('coerces numeric aggregations on non-numeric fields to count', () => {
    const warn = jest.fn();
    const result = normalizeConfig({ values: [{ field: 'region', aggregation: 'avg' }] }, emptyConfig(), fields, warn);

    expect(result.values).toEqual([{ field: 'region', aggregation: 'count' }]);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('removes duplicate row fields', () => {
    expect(normalizeConfig({ rows: ['region', 'region'] }, emptyConfig(), fields).rows).toEqual(['region']);
  });

  it('removes duplicate column fields', () => {
    expect(normalizeConfig({ columns: ['year', 'quarter', 'year'] }, emptyConfig(), fields).columns).toEqual(
      ['year', 'quarter']
    );
  });

  it('lets the new placement win when a field is in rows and columns', () => {
    const warn = jest.fn();
    const fromColumns = normalizeConfig(
      { columns: ['quarter', 'region'] }, { ...emptyConfig(), rows: ['region', 'year'] }, fields, warn
    );

    expect(fromColumns).toMatchObject({ rows: ['year'], columns: ['quarter', 'region'] });

    const fromRows = normalizeConfig(
      { rows: ['year'] }, { ...emptyConfig(), columns: ['year', 'quarter'] }, fields, warn
    );

    expect(fromRows).toMatchObject({ rows: ['year'], columns: ['quarter'] });
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it('keeps repeated values, in order', () => {
    const warn = jest.fn();
    const values: ValueSpec[] = [
      { field: 'revenue', aggregation: 'sum' },
      { field: 'revenue', aggregation: 'avg' },
      { field: 'revenue', aggregation: 'sum' },
    ];

    expect(normalizeConfig({ values }, emptyConfig(), fields, warn).values).toEqual(values);
    expect(warn).not.toHaveBeenCalled();
  });

  it('keeps a value that repeats another after count coercion', () => {
    const result = normalizeConfig({ values: [
      { field: 'region', aggregation: 'count' },
      { field: 'region', aggregation: 'sum' },
    ] }, emptyConfig(), fields, () => {});

    expect(result.values).toEqual(
      [{ field: 'region', aggregation: 'count' }, { field: 'region', aggregation: 'count' }]
    );
  });

  it('still drops a repeated row or column field while it keeps repeated values', () => {
    const result = normalizeConfig({
      rows: ['region', 'year', 'region'],
      columns: ['quarter', 'quarter'],
      values: [{ field: 'revenue', aggregation: 'sum' }, { field: 'revenue', aggregation: 'sum' }],
    }, emptyConfig(), fields);

    expect(result).toMatchObject({ rows: ['region', 'year'], columns: ['quarter'] });
    expect(result.values).toHaveLength(2);
  });

  it('takes the table sort from the input, or keeps the previous one', () => {
    const previous = { ...emptyConfig(), rows: ['region'], sort: { by: 'label' as const, order: 'desc' as const } };

    expect(normalizeConfig({ rows: ['year'] }, previous, fields).sort).toEqual({ by: 'label', order: 'desc' });
    expect(normalizeConfig({ sort: null }, previous, fields).sort).toBeNull();
  });
});

describe('normalizeConfig – aggregations by field kind', () => {
  it('keeps the aggregations each field kind allows', () => {
    const warn = jest.fn();
    const values: ValueSpec[] = [
      { field: 'region', aggregation: 'distinctCount' },
      { field: 'day', aggregation: 'min' },
      { field: 'day', aggregation: 'max' },
      { field: 'day', aggregation: 'distinctCount' },
      { field: 'revenue', aggregation: 'median' },
      { field: 'revenue', aggregation: 'varP' },
    ];

    expect(normalizeConfig({ values }, emptyConfig(), fields, warn).values).toEqual(values);
    expect(warn).not.toHaveBeenCalled();
  });

  it('turns an aggregation the field kind rejects into count, with a warning', () => {
    const warn = jest.fn();
    const result = normalizeConfig({ values: [
      { field: 'region', aggregation: 'median' },
      { field: 'day', aggregation: 'sum' },
      { field: 'day', aggregation: 'stdDev' },
    ] }, emptyConfig(), fields, warn);

    expect(result.values).toEqual([
      { field: 'region', aggregation: 'count' }, { field: 'day', aggregation: 'count' }, {
        field: 'day', aggregation: 'count'
      },
    ]);
    expect(warn).toHaveBeenCalledTimes(3);
  });

  it('keeps Count on a date field, though no menu offers it', () => {
    const warn = jest.fn();
    const values = [{ field: 'day', aggregation: 'count' as const }, { field: 'day', aggregation: 'max' as const }];

    expect(normalizeConfig({ values }, emptyConfig(), fields, warn).values).toEqual(values);
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('normalizeConfig – showAs', () => {
  const sum = (showAs?: ShowAs): ValueSpec => (
    showAs ? { field: 'revenue', aggregation: 'sum', showAs } : { field: 'revenue', aggregation: 'sum' }
  );
  const layout = { rows: ['region'], columns: ['year'] };
  const keys = new Map<string, Set<LabelKey>>(
    [['region', new Set<LabelKey>(['North', BLANK])], ['year', new Set<LabelKey>([2023, 2024])]]
  );
  const labelKeys = (field: string) => keys.get(field) ?? null;

  it('keeps the same field and aggregation with different showAs, and exact copies', () => {
    const values = [sum(), sum({ type: 'percentOfGrandTotal' }), sum({ type: 'percentOfGrandTotal' }), sum(
      { type: 'percentOfRowTotal' }
    ), sum()];

    expect(normalizeConfig({ ...layout, values }, emptyConfig(), fields, () => {}).values).toEqual(values);
  });

  it('keeps a showAs whose base field is a row or column field', () => {
    const values = [
      sum({ type: 'runningTotalIn', field: 'region' }),
      sum({ type: 'differenceFrom', field: 'year', item: { kind: 'previous' } }),
      sum({ type: 'percentOfParentTotal', field: 'year' }),
    ];

    expect(normalizeConfig({ ...layout, values }, emptyConfig(), fields, () => {}, labelKeys).values).toEqual(values);
  });

  it('resets a showAs whose base field is not a row or column field, silently', () => {
    const warn = jest.fn();
    const result = normalizeConfig({ ...layout,
      values: [
        sum({ type: 'rankAscending', field: 'quarter' }),
        { field: 'revenue', aggregation: 'avg', showAs: { type: 'percentOf', field: 'nope', item: { kind: 'next' } } },
      ] }, emptyConfig(), fields, warn);

    expect(result.values).toEqual([sum(), { field: 'revenue', aggregation: 'avg' }]);
    expect(result.values[0]).not.toHaveProperty('showAs');
    expect(warn).not.toHaveBeenCalled();
  });

  it('resets a showAs when its base field leaves the rows and columns', () => {
    const previous = normalizeConfig(
      { ...layout, values: [sum({ type: 'runningTotalIn', field: 'year' })] }, emptyConfig(), fields
    );

    expect(normalizeConfig({ columns: [] }, previous, fields).values).toEqual([sum()]);
  });

  it('keeps a value that a reset makes a copy of another', () => {
    const result = normalizeConfig(
      { ...layout, values: [sum(), sum({ type: 'runningTotalIn', field: 'quarter' })] }, emptyConfig(), fields
    );

    expect(result.values).toEqual([sum(), sum()]);
  });

  it('keeps a base item value that the source rows carry, compared as the engine groups', () => {
    const values = [
      sum({ type: 'differenceFrom', field: 'year', item: { kind: 'value', key: 2023 } }),
      sum({ type: 'percentOf', field: 'region', item: { kind: 'value', key: BLANK } }),
    ];

    expect(normalizeConfig({ ...layout, values }, emptyConfig(), fields, () => {}, labelKeys).values).toEqual(values);
  });

  it('resets a base item value the source rows do not carry', () => {
    const result = normalizeConfig({ ...layout,
      values: [
        sum({ type: 'differenceFrom', field: 'year', item: { kind: 'value', key: '2023' } }),
        { field: 'revenue',
          aggregation: 'avg',
          showAs: {
            type: 'percentDifferenceFrom', field: 'region', item: { kind: 'value', key: 'South' }
          } },
      ] }, emptyConfig(), fields, () => {}, labelKeys);

    expect(result.values).toEqual([sum(), { field: 'revenue', aggregation: 'avg' }]);
  });

  it('skips the base item check without label keys, or when they are not known yet', () => {
    const values = [sum({ type: 'differenceFrom', field: 'year', item: { kind: 'value', key: 1999 } })];

    expect(normalizeConfig({ ...layout, values }, emptyConfig(), fields).values).toEqual(values);
    expect(normalizeConfig({ ...layout, values }, emptyConfig(), fields, () => {}, () => null).values).toEqual(values);
  });

  it('reads the label keys lazily, once per base field', () => {
    const lookup = jest.fn(labelKeys);

    normalizeConfig({
      ...layout, values: [sum(), sum({ type: 'percentOfGrandTotal' }), sum({ type: 'runningTotalIn', field: 'year' })]
    }, emptyConfig(), fields, () => {}, lookup);
    expect(lookup).not.toHaveBeenCalled();

    normalizeConfig({ ...layout,
      values: [
        sum({ type: 'differenceFrom', field: 'year', item: { kind: 'value', key: 2023 } }),
        sum({ type: 'percentOf', field: 'year', item: { kind: 'value', key: 2024 } }),
      ] }, emptyConfig(), fields, () => {}, lookup);
    expect(lookup).toHaveBeenCalledTimes(1);
  });

  it('resets a malformed showAs', () => {
    const result = normalizeConfig({ ...layout,
      values: [
        { field: 'revenue', aggregation: 'sum', showAs: { type: 'nope' } as unknown as ShowAs },
        { field: 'revenue', aggregation: 'avg', showAs: { type: 'percentOf', field: 'year' } as unknown as ShowAs },
      ] }, emptyConfig(), fields, () => {});

    expect(result.values).toEqual([sum(), { field: 'revenue', aggregation: 'avg' }]);
  });

  it('copies the showAs, never sharing it with the input', () => {
    const showAs: ShowAs = { type: 'differenceFrom', field: 'year', item: { kind: 'previous' } };
    const result = normalizeConfig({ ...layout, values: [sum(showAs)] }, emptyConfig(), fields);

    expect(result.values[0]?.showAs).toEqual(showAs);
    expect(result.values[0]?.showAs).not.toBe(showAs);
  });
});

describe('fallbackSorts', () => {
  it('clears a value sort that points at a missing column', () => {
    const config = {
      ...emptyConfig(),
      rows: ['region'],
      sort: { by: 'value' as const, column: 'sum:revenue@"2022"' as const, order: 'desc' as const },
    };

    expect(fallbackSorts(config, ['label', 'sum:revenue@grand']).sort).toBeNull();
  });

  it('falls back when the table sort points at a nested column that no longer exists', () => {
    const config = {
      ...emptyConfig(),
      rows: ['region'],
      columns: ['year', 'quarter'],
      sort: { by: 'value' as const, column: 'sum:revenue@"2023" › "2"' as const, order: 'asc' as const },
    };

    expect(fallbackSorts(
      config, ['label', 'sum:revenue@"2023" › "1"', 'sum:revenue@"2023" › total', 'sum:revenue@grand']
    ).sort).toBeNull();
    expect(fallbackSorts(config, ['label', 'sum:revenue@"2023" › "2"'])).toBe(config);
  });

  it('returns the same object when nothing changes', () => {
    const config = emptyConfig();

    expect(fallbackSorts(config, ['label'])).toBe(config);
  });
});
