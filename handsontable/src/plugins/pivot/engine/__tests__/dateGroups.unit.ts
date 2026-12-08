import { compareFieldKeys, fieldLabel, groupFields, keyKind, normalizeDateGroups, readField } from '../dateGroups';
import { BLANK, type LabelKey } from '../labels';
import { normalizeConfig } from '../normalizeConfig';
import { cloneConfig, emptyConfig, sameConfig, type FieldDescriptor } from '../types';

const fields: FieldDescriptor[] = [
  { key: 'region', label: 'Region', kind: 'string' },
  { key: 'orderDate', label: 'Order date', kind: 'date' },
  { key: 'shipDate', label: 'Ship date', kind: 'date' },
  { key: 'revenue', label: 'Revenue', kind: 'number' },
];

describe('groupFields', () => {
  it('adds a field per coarser unit before the date field, coarse to fine; the date field reads the finest unit', () => {
    expect(groupFields(fields, { orderDate: ['years', 'quarters', 'months'] })).toEqual([
      fields[0],
      { key: 'orderDate#years',
        label: 'Years (Order date)',
        kind: 'string',
        group: {
          field: 'orderDate', unit: 'years'
        } },
      { key: 'orderDate#quarters',
        label: 'Quarters (Order date)',
        kind: 'string',
        group: {
          field: 'orderDate', unit: 'quarters'
        } },
      { ...fields[1],
        label: 'Months (Order date)',
        group: {
          field: 'orderDate', unit: 'months', dateLabel: 'Order date'
        } },
      fields[2],
      fields[3],
    ]);
  });

  it('is idempotent and names each added field after its date', () => {
    const groups = { orderDate: ['years' as const, 'months' as const], shipDate: ['years' as const, 'days' as const] };
    const once = groupFields(fields, groups);

    expect(groupFields(once, groups)).toEqual(once);
    expect(once.map(f => f.label)).toEqual(
      ['Region', 'Years (Order date)', 'Months (Order date)', 'Years (Ship date)', 'Days (Ship date)', 'Revenue']
    );
    expect(groupFields(once, undefined)).toEqual(fields);
  });

  it('passes the locale to the groups', () => {
    expect(groupFields(fields, { orderDate: ['months'] }, 'de-DE')[1]?.group).toEqual(
      { field: 'orderDate', unit: 'months', locale: 'de-DE', dateLabel: 'Order date' }
    );
  });

  it('labels blank dates "<" and the earliest date of the rows, in the locale, and keeps that label', () => {
    const rows = [{ orderDate: '2023-05-02' }, { orderDate: null }, { orderDate: '2022-01-03' }, { orderDate: 'n/a' }];
    const groups = { orderDate: ['years' as const, 'months' as const] };
    const grouped = groupFields(fields, groups, undefined, rows);

    expect(grouped[1]?.group).toEqual({ field: 'orderDate', unit: 'years', blank: '<1/3/2022' });
    expect(grouped[2]?.group).toEqual(
      { field: 'orderDate', unit: 'months', blank: '<1/3/2022', dateLabel: 'Order date' }
    );
    expect(groupFields(grouped, groups)[2]?.group?.blank).toBe('<1/3/2022');
    expect(groupFields(fields, groups, 'de-DE', rows)[2]?.group?.blank).toBe('<3.1.2022');
    expect(groupFields(fields, groups, undefined, [{ orderDate: null }])[2]?.group?.blank).toBeUndefined();
  });
});

describe('readField and fieldLabel', () => {
  const [, years, date] = groupFields(
    fields, { orderDate: ['years', 'quarters'] }, undefined, [{ orderDate: '2022-01-03' }]
  ) as FieldDescriptor[];

  it('reads the unit of a grouped field and the raw cell of any other', () => {
    expect(readField({ orderDate: '2023-05-02' }, date as FieldDescriptor)).toBe(2);
    expect(readField({ orderDate: '2023-05-02' }, years as FieldDescriptor)).toBe(2023);
    expect(readField({ orderDate: 'n/a' }, years as FieldDescriptor)).toBeNull();
    expect(readField({ region: 'North' }, fields[0] as FieldDescriptor)).toBe('North');
  });

  it('labels unit keys and compares them as numbers', () => {
    expect(fieldLabel(date, 2)).toBe('Qtr2');
    expect(fieldLabel(years, 2023)).toBe('2023');
    expect(fieldLabel(years, BLANK)).toBe('<1/3/2022');
    expect(fieldLabel(groupFields(fields, { orderDate: ['years', 'quarters'] })[1], BLANK)).toBe('(blank)');
    expect(fieldLabel(fields[0], BLANK)).toBe('(blank)');
    expect(fieldLabel(fields[0], 'North')).toBe('North');
    expect(keyKind(date)).toBe('number');
    expect(keyKind(fields[1])).toBe('date');
  });

  it('sorts the blank item of a grouped date first, of any other field last', () => {
    expect(([2, BLANK, 1] as LabelKey[]).sort(compareFieldKeys(years))).toEqual([BLANK, 1, 2]);
    expect((['b', BLANK, 'a'] as LabelKey[]).sort(compareFieldKeys(fields[0]))).toEqual(['a', 'b', BLANK]);
  });
});

describe('normalizeDateGroups', () => {
  it('drops unknown and non-date fields and unknown units, sorts and dedupes units', () => {
    expect(normalizeDateGroups({
      orderDate: ['months', 'years', 'months', 'hours'],
      region: ['years'],
      nope: ['years'],
      shipDate: [],
    }, fields)).toEqual({ orderDate: ['years', 'months'] });
    expect(normalizeDateGroups({ shipDate: ['weeks'] }, fields)).toBeUndefined();
    expect(normalizeDateGroups(null, fields)).toBeUndefined();
  });
});

describe('normalizeConfig with dateGroups', () => {
  const warn = jest.fn();

  beforeEach(() => warn.mockClear());

  it('keeps added fields of grouped units and drops the others with a warning', () => {
    const config = normalizeConfig({
      rows: ['orderDate#years', 'orderDate#months', 'orderDate'],
      columns: ['orderDate#quarters'],
      values: [{ field: 'orderDate#years', aggregation: 'distinctCount' }],
      dateGroups: { orderDate: ['years', 'quarters', 'months'] },
    }, emptyConfig(), fields, warn);

    expect(config.rows).toEqual(['orderDate#years', 'orderDate']);
    expect(config.columns).toEqual(['orderDate#quarters']);
    expect(config.values).toEqual([{ field: 'orderDate#years', aggregation: 'distinctCount' }]);
    expect(config.dateGroups).toEqual({ orderDate: ['years', 'quarters', 'months'] });
    expect(warn).toHaveBeenCalledWith('Unknown row field "orderDate#months" was dropped.');
  });

  it('keeps the previous groups, clears them with {}, and leaves the key absent without groups', () => {
    const grouped = normalizeConfig(
      { dateGroups: { orderDate: ['years', 'months'] }, rows: ['orderDate#years'] }, emptyConfig(), fields, warn
    );
    const kept = normalizeConfig({ columns: ['region'] }, grouped, fields, warn);
    const cleared = normalizeConfig({ dateGroups: {} }, kept, fields, warn);

    expect(kept.dateGroups).toEqual({ orderDate: ['years', 'months'] });
    expect(kept.rows).toEqual(['orderDate#years']);
    expect(cleared.rows).toEqual([]);
    expect('dateGroups' in cleared).toBe(false);
    expect('dateGroups' in normalizeConfig({}, emptyConfig(), fields, warn)).toBe(false);
  });

  it('is covered by sameConfig and cloneConfig', () => {
    const a = { ...emptyConfig(), dateGroups: { orderDate: ['years' as const, 'months' as const] } };
    const copy = cloneConfig(a);

    expect(copy).toEqual(a);
    expect(copy.dateGroups?.orderDate).not.toBe(a.dateGroups.orderDate);
    expect(sameConfig(a, copy)).toBe(true);
    expect(sameConfig(a, { ...a, dateGroups: { orderDate: ['years'] } })).toBe(false);
    expect(sameConfig(emptyConfig(), { ...emptyConfig(), dateGroups: {} })).toBe(true);
  });
});
