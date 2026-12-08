import { regroupDate, unplacedDates } from '../regroup';
import { emptyConfig, type PivotConfig } from '../types';

const YQM = ['years', 'quarters', 'months'] as const;

function config(partial: Partial<PivotConfig>): PivotConfig {
  return { ...emptyConfig(), ...partial };
}

describe('regroupDate', () => {
  it('replaces a placed ungrouped date with every unit, coarse to fine, at its place', () => {
    const next = regroupDate(config({ rows: ['region', 'd', 'product'] }), 'd', [...YQM]);

    expect(next.rows).toEqual(['region', 'd#years', 'd#quarters', 'd', 'product']);
    expect(next.dateGroups).toEqual({ d: [...YQM] });
  });

  it('takes an unchecked unit out of every zone, with its values and subtotals', () => {
    const next = regroupDate(config({
      rows: ['d#years'],
      columns: ['d#quarters', 'd'],
      values: [{ field: 'd#quarters', aggregation: 'count' }],
      dateGroups: { d: [...YQM] },
      totals: { grandRow: 'bottom',
        grandColumn: 'end',
        subtotals: 'top',
        includeFiltered: false,
        fieldSubtotals: {
          'd#quarters': 'none', 'd#years': ['sum']
        } },
    }), 'd', ['years', 'months']);

    expect(next.rows).toEqual(['d#years']);
    expect(next.columns).toEqual(['d']);
    expect(next.values).toEqual([]);
    expect(next.totals?.fieldSubtotals).toEqual({ 'd#years': ['sum'] });
  });

  it('moves the date key to the new finest unit when the finest is unchecked', () => {
    const next = regroupDate(
      config({ rows: ['d#years', 'd#quarters', 'd'], dateGroups: { d: [...YQM] } }), 'd', ['years', 'quarters']
    );

    expect(next.rows).toEqual(['d#years', 'd']);
    expect(next.dateGroups).toEqual({ d: ['years', 'quarters'] });
  });

  it('adds a checked unit in unit order in the zone of the nearest placed unit', () => {
    const base = config({ rows: ['region', 'd#years'], columns: ['d'], dateGroups: { d: ['years', 'months'] } });

    expect(regroupDate(base, 'd', [...YQM])).toMatchObject(
      { rows: ['region', 'd#years', 'd#quarters'], columns: ['d'] }
    );
    expect(regroupDate(base, 'd', ['years', 'months', 'days'])).toMatchObject(
      { rows: ['region', 'd#years'], columns: ['d#months', 'd'] }
    );
  });

  it('puts a checked unit into the given zone when no field of the date is placed', () => {
    const base = config({ rows: ['region'], dateGroups: { d: ['years', 'months'] } });

    expect(regroupDate(base, 'd', [...YQM], 'columns').columns).toEqual(['d#quarters']);
    expect(regroupDate(base, 'd', [...YQM]).columns).toEqual([]);
  });

  it('ungroups: added fields leave, the date stays where it is', () => {
    const next = regroupDate(config(
      { rows: ['d#years', 'd', 'region'], columns: ['d#quarters'], dateGroups: { d: [...YQM], e: ['years', 'months'] } }
    ), 'd', null);

    expect(next.rows).toEqual(['d', 'region']);
    expect(next.columns).toEqual([]);
    expect(next.dateGroups).toEqual({ e: ['years', 'months'] });
    expect(
      regroupDate(config({ rows: ['d#years'], dateGroups: { d: ['years', 'months'] } }), 'd', []).dateGroups
    ).toEqual({});
  });

  it('keeps a value on the date field itself: values read raw dates', () => {
    const base = config({
      rows: ['d#years', 'd#quarters', 'd'], values: [{ field: 'd', aggregation: 'max' }], dateGroups: { d: [...YQM] }
    });

    expect(regroupDate(base, 'd', ['years', 'quarters']).values).toEqual([{ field: 'd', aggregation: 'max' }]);
    expect(regroupDate(base, 'd', ['years', 'quarters', 'months', 'days']).values).toEqual(
      [{ field: 'd', aggregation: 'max' }]
    );
    expect(regroupDate(base, 'd', null).values).toEqual([{ field: 'd', aggregation: 'max' }]);
  });

  it('drops a value on an added field whose unit loses its added key', () => {
    const base = config({ values: [
      { field: 'd#quarters', aggregation: 'count' }, { field: 'd#years', aggregation: 'count' }
    ],
    dateGroups: { d: [...YQM] } });

    expect(regroupDate(base, 'd', ['years', 'quarters']).values).toEqual([{ field: 'd#years', aggregation: 'count' }]);
  });

  it('moves a "Show values as" base field with its unit', () => {
    const value = (field: string) => (
      { field: 'revenue', aggregation: 'sum' as const, showAs: { type: 'percentOfParentTotal' as const, field } }
    );
    const base = config(
      { rows: ['d#years', 'd#quarters', 'd'], values: [value('d#quarters'), value('d')], dateGroups: { d: [...YQM] } }
    );

    // Quarters becomes the finest unit: its base follows to the date key; Months goes, so its base goes.
    expect(regroupDate(base, 'd', ['years', 'quarters']).values).toEqual(
      [value('d'), { field: 'revenue', aggregation: 'sum' }]
    );
    // Days is added: the date key now means Days, so a base meaning Months follows to d#months.
    expect(regroupDate(base, 'd', ['years', 'quarters', 'months', 'days']).values).toEqual(
      [value('d#quarters'), value('d#months')]
    );
  });
});

describe('unplacedDates', () => {
  const grouped = { d: [...YQM] };

  it('returns nothing when no date is grouped', () => {
    expect(unplacedDates(config({ rows: ['region'] }), new Set())).toEqual([]);
  });

  it('returns a grouped date with none of its fields in Rows, Columns, Values, or a filter', () => {
    expect(unplacedDates(config({ rows: ['region'], dateGroups: grouped }), new Set())).toEqual(['d']);
  });

  it('keeps a date with its date key or an added field in Rows or Columns', () => {
    expect(unplacedDates(config({ rows: ['d'], dateGroups: grouped }), new Set())).toEqual([]);
    expect(unplacedDates(config({ columns: ['d#quarters'], dateGroups: grouped }), new Set())).toEqual([]);
  });

  it('keeps a date with a value on an added field, not on the date key (raw dates)', () => {
    expect(
      unplacedDates(config({ values: [{ field: 'd#years', aggregation: 'count' }], dateGroups: grouped }), new Set())
    ).toEqual([]);
    expect(
      unplacedDates(config({ values: [{ field: 'd', aggregation: 'max' }], dateGroups: grouped }), new Set())
    ).toEqual(['d']);
  });

  it('keeps a date whose date key or an added field is filtered', () => {
    expect(unplacedDates(config({ dateGroups: grouped }), new Set(['d']))).toEqual([]);
    expect(unplacedDates(config({ dateGroups: grouped }), new Set(['d#years']))).toEqual([]);
    expect(unplacedDates(config({ dateGroups: grouped }), new Set(['dx', 'region']))).toEqual(['d']);
  });

  it('judges each grouped date on its own', () => {
    expect(
      unplacedDates(config({ rows: ['e#years'], dateGroups: { d: ['years'], e: ['years', 'months'] } }), new Set())
    ).toEqual(['d']);
  });
});
