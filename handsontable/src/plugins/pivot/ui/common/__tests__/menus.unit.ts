import { englishLabels } from './helpers/labels';
import { isSeparator } from '../menus';
import type { PivotMenuItem } from '../menus';
import {
  BLANK,
  type FieldDescriptor,
  type FieldItem,
  type PivotConfig,
  type ShowAs,
  type ValueSpec,
} from '../../../engine';
import * as menus from '../menus';
import {
  BASE_ITEM_LIMIT, addToItems, aggregationItems, axisAddItems, filterAddItems, moveItems, moveSubmenu,
  removeFieldItem, showAsItems, valueAddItems,
  type MenuContext,
} from '../menus';

const fields: FieldDescriptor[] = [
  { key: 'region', label: 'Region', kind: 'string' },
  { key: 'year', label: 'Year', kind: 'number' },
  { key: 'quarter', label: 'Quarter', kind: 'number' },
  { key: 'revenue', label: 'Revenue', kind: 'number' },
  { key: 'orderDate', label: 'Order date', kind: 'date' },
];

const MAIN = ['Sum', 'Count', 'Distinct Count', 'Average', 'Median', 'Min', 'Max'];
const MORE = ['Product', 'Count Numbers', 'StdDev', 'StdDevp', 'Var', 'Varp'];

function config(partial: Partial<PivotConfig> = {}): PivotConfig {
  return { rows: [], columns: [], values: [], sort: null, ...partial };
}

function context(c: PivotConfig, extra: Partial<MenuContext> = {}): MenuContext & { calls: unknown[] } {
  const calls: unknown[] = [];

  return {
    calls,
    config: c,
    fields,
    labels: englishLabels(),
    change: p => calls.push(p),
    openFilter: f => calls.push(['open', f]),
    clearAllFilters: () => calls.push(['clearAll']),
    ...extra,
  };
}

const names = (items: PivotMenuItem[]) => items.filter(i => !isSeparator(i)).map(i => i.name);
const item = (items: PivotMenuItem[], name: string) => items.find(i => i.name === name) as PivotMenuItem;
const allKeys = (items: PivotMenuItem[]): string[] => items
  .filter(i => !isSeparator(i))
  .flatMap(i => [i.key as string, ...allKeys(i.submenu?.items ?? [])]);

describe('axisAddItems', () => {
  it('lists every field not in that zone', () => {
    const ctx = context(config({ rows: ['region'], columns: ['year'] }));

    expect(names(axisAddItems('rows', ctx))).toEqual(['Year', 'Quarter', 'Revenue', 'Order date']);
    expect(names(axisAddItems('columns', ctx))).toEqual(['Region', 'Quarter', 'Revenue', 'Order date']);
  });

  it('moves a field off the other axis', () => {
    const ctx = context(config({ rows: ['region'], columns: ['year'] }));

    item(axisAddItems('rows', ctx), 'Year').callback?.();
    expect(ctx.calls).toEqual([{ rows: ['region', 'year'], columns: [], values: [] }]);
  });

  it('appends a column as the innermost column field', () => {
    const ctx = context(config({ columns: ['year'] }));

    item(axisAddItems('columns', ctx), 'Quarter').callback?.();
    expect(ctx.calls).toEqual([{ rows: [], columns: ['year', 'quarter'], values: [] }]);
  });
});

describe('valueAddItems', () => {
  it('offers field ▸ main aggregations and More ▸, per field kind, without Show values as', () => {
    const items = valueAddItems(context(config()));
    const revenue = item(items, 'Revenue').submenu?.items ?? [];

    expect(names(items)).toEqual(['Region', 'Year', 'Quarter', 'Revenue', 'Order date']);
    expect(names(item(items, 'Region').submenu?.items ?? [])).toEqual(['Count', 'Distinct Count']);
    expect(names(item(items, 'Order date').submenu?.items ?? [])).toEqual(['Latest', 'Earliest', 'Number of days']);
    expect(names(revenue)).toEqual([...MAIN, 'More']);
    expect(names(item(revenue, 'More').submenu?.items ?? [])).toEqual(MORE);
    expect(revenue.some(i => isSeparator(i))).toBe(false);
  });

  it('names a grouped date by its own label: a value on it reads raw dates (Latest Order date)', () => {
    const grouped: FieldDescriptor[] = [
      {
        key: 'orderDate',
        label: 'Months (Order date)',
        kind: 'date',
        group: { field: 'orderDate', unit: 'months', dateLabel: 'Order date' },
      },
      {
        key: 'orderDate#years',
        label: 'Years (Order date)',
        kind: 'string',
        group: { field: 'orderDate', unit: 'years' },
      },
    ];

    expect(names(valueAddItems(context(config(), { fields: grouped })))).toEqual(['Order date', 'Years (Order date)']);
  });

  it('adds a copy of an existing value: nothing is checked or disabled', () => {
    const ctx = context(
      config({ values: [{ field: 'revenue', aggregation: 'sum' }, { field: 'revenue', aggregation: 'var' }] })
    );
    const sub = item(valueAddItems(ctx), 'Revenue').submenu?.items ?? [];

    expect(item(sub, 'Sum')).toMatchObject({ checked: false, disabled: false });
    expect(item(item(sub, 'More').submenu?.items ?? [], 'Var')).toMatchObject({ checked: false, disabled: false });
    item(sub, 'Sum').callback?.();
    expect(ctx.calls).toEqual([{ rows: [],
      columns: [],
      values: [
        {
          field: 'revenue',
          aggregation: 'sum',
        }, { field: 'revenue', aggregation: 'var' }, { field: 'revenue', aggregation: 'sum' },
      ] }]);
  });

  it('adds a "More" aggregation', () => {
    const ctx = context(config());

    item(
      item(item(valueAddItems(ctx), 'Revenue').submenu?.items ?? [], 'More').submenu?.items ?? [], 'StdDevp'
    ).callback?.();
    expect(ctx.calls).toEqual([{ rows: [], columns: [], values: [{ field: 'revenue', aggregation: 'stdDevP' }] }]);
  });

  it('adds Sum while only Sum with a Show values as exists', () => {
    const ctx = context(
      config({ values: [{ field: 'revenue', aggregation: 'sum', showAs: { type: 'percentOfGrandTotal' } }] })
    );
    const sum = item(item(valueAddItems(ctx), 'Revenue').submenu?.items ?? [], 'Sum');

    expect(sum).toMatchObject({ checked: false, disabled: false });
  });
});

describe('filterAddItems', () => {
  it('lists every field and opens its filter', () => {
    const ctx = context(config());
    const items = filterAddItems(ctx, false);

    expect(names(items)).toEqual(['Region', 'Year', 'Quarter', 'Revenue', 'Order date']);
    item(items, 'Year').callback?.();
    expect(ctx.calls).toEqual([['open', 'year']]);
  });

  it('adds "Clear all filters" while a filter is active', () => {
    const ctx = context(config());
    const items = filterAddItems(ctx, true);

    expect(names(items).at(-1)).toBe('Clear all filters');
    item(items, 'Clear all filters').callback?.();
    expect(ctx.calls).toEqual([['clearAll']]);
  });
});

describe('aggregationItems', () => {
  const values: ValueSpec[] = [{ field: 'revenue', aggregation: 'sum' }, { field: 'revenue', aggregation: 'avg' }];

  it('lists the main aggregations, More ▸, a separator, and Show values as ▸', () => {
    const items = aggregationItems(0, context(config({ values })));

    expect(items.map(i => (isSeparator(i) ? '---' : i.name))).toEqual([...MAIN, 'More', '---', 'Show values as']);
    expect(names(item(items, 'More').submenu?.items ?? [])).toEqual(MORE);
    expect(names(item(items, 'Show values as').submenu?.items ?? [])[0]).toBe('No Calculation');
    expect(allKeys(items).filter(k => k.includes(':'))).toEqual([]);
  });

  it('checks the current one and leaves the others enabled, a copy of another value too', () => {
    const ctx = context(config({ values }));
    const items = aggregationItems(0, ctx);

    expect(item(items, 'Sum')).toMatchObject({ checked: true });
    expect(item(items, 'Average')).toMatchObject({ checked: false, disabled: false });
    item(items, 'Average').callback?.();
    expect(ctx.calls).toEqual([{ rows: [], columns: [], values: [values[1], values[1]] }]);
    expect(item(items, 'Count')).toMatchObject({ checked: false, disabled: false });
    expect(item(items, 'More').checked).toBeFalsy();
    expect(item(items, 'Show values as').checked).toBeFalsy();
  });

  it('checks More ▸ when the current aggregation is a "More" one, and Show values as ▸ when one is set', () => {
    const items = aggregationItems(
      0,
      context(
        config({ values: [{ field: 'revenue', aggregation: 'stdDev', showAs: { type: 'percentOfGrandTotal' } }] })
      )
    );

    expect(item(items, 'More').checked).toBe(true);
    expect(item(item(items, 'More').submenu?.items ?? [], 'StdDev').checked).toBe(true);
    expect(item(items, 'Show values as').checked).toBe(true);
  });

  it('leaves an aggregation with another Show values as enabled', () => {
    const grand: ShowAs = { type: 'percentOfGrandTotal' };
    const items = aggregationItems(
      1,
      context(
        config(
          {
            values: [{ field: 'revenue', aggregation: 'sum' }, { field: 'revenue', aggregation: 'avg', showAs: grand }],
          }
        )
      )
    );

    expect(item(items, 'Sum').disabled).toBe(false);
  });

  it('changes the aggregation in place and keeps the Show values as', () => {
    const grand: ShowAs = { type: 'percentOfGrandTotal' };
    const ctx = context(
      config({ values: [values[0] as ValueSpec, { field: 'revenue', aggregation: 'avg', showAs: grand }] })
    );

    item(item(aggregationItems(1, ctx), 'More').submenu?.items ?? [], 'Product').callback?.();
    expect(ctx.calls).toEqual(
      [{ rows: [], columns: [], values: [values[0], { field: 'revenue', aggregation: 'product', showAs: grand }] }]
    );
  });

  it('hides More ▸ when the field has no "More" aggregation', () => {
    const text = aggregationItems(0, context(config({ values: [{ field: 'region', aggregation: 'count' }] })));
    const date = aggregationItems(0, context(config({ values: [{ field: 'orderDate', aggregation: 'max' }] })));

    expect(names(text)).toEqual(['Count', 'Distinct Count', 'Show values as']);
    expect(names(date)).toEqual(['Latest', 'Earliest', 'Number of days', 'Show values as']);
  });

  it('names the aggregations of a date value Latest, Earliest, and Number of days, the current one checked', () => {
    const ctx = context(config({ values: [{ field: 'orderDate', aggregation: 'min' }] }));
    const items = aggregationItems(0, ctx);

    expect(items.filter(i => i.checked).map(i => i.name)).toEqual(['Earliest']);
    item(items, 'Number of days').callback?.();
    expect(ctx.calls).toEqual(
      [{ rows: [], columns: [], values: [{ field: 'orderDate', aggregation: 'distinctCount' }] }]
    );
  });

  it('offers no Count for a date value set to Count from code', () => {
    const items = aggregationItems(0, context(config({ values: [{ field: 'orderDate', aggregation: 'count' }] })));

    expect(names(items)).toEqual(['Latest', 'Earliest', 'Number of days', 'Show values as']);
    expect(items.some(i => i.checked && i.key !== 'show_as')).toBe(false);
  });

  it('is empty for a missing index', () => {
    expect(aggregationItems(5, context(config()))).toEqual([]);
  });
});

describe('showAsItems', () => {
  const sum: ValueSpec = { field: 'revenue', aggregation: 'sum' };
  const years: FieldItem[] = [
    { key: 2023, label: '2023' },
    { key: 2024, label: '2024' },
    { key: BLANK, label: '(blank)' },
  ];
  const fieldItems = (field: string, limit: number) => {
    const list = field === 'year' ? years : [{ key: 'Asia', label: 'Asia' }, { key: 'Europe', label: 'Europe' }];

    return { items: list.slice(0, limit), total: list.length };
  };
  const withAxes = (value: ValueSpec = sum, extra: ValueSpec[] = []) => context(
    config({ rows: ['region'], columns: ['year'], values: [value, ...extra] }),
    { fieldItems },
  );
  const sub = (items: PivotMenuItem[], ...path: string[]) => path.reduce(
    (list, name) => item(list, name).submenu?.items ?? [], items
  );

  it('lists No Calculation, the total types, a separator, then the base types, in the spec order', () => {
    const items = showAsItems(0, withAxes());

    expect(items.map(i => (isSeparator(i) ? '---' : i.name))).toEqual([
      'No Calculation', '% of Grand Total', '% of Column Total', '% of Row Total', '% of Parent Row Total',
      '% of Parent Column Total', '% of Parent Total', '---', '% Of', 'Difference From', '% Difference From',
      'Running Total In', '% Running Total In', 'Rank Smallest to Largest', 'Rank Largest to Smallest',
    ]);
    expect(item(items, 'No Calculation').checked).toBe(true);
    expect(allKeys(items).filter(k => k.includes(':'))).toEqual([]);
  });

  it('offers row fields, then column fields, as base fields', () => {
    const items = showAsItems(0, withAxes());

    expect(names(sub(items, '% of Parent Total'))).toEqual(['Region', 'Year']);
    expect(names(sub(items, 'Running Total In'))).toEqual(['Region', 'Year']);
    expect(names(sub(items, 'Difference From'))).toEqual(['Region', 'Year']);
  });

  it('offers (previous), (next), and the field values as base items', () => {
    const items = showAsItems(0, withAxes());

    expect(sub(items, 'Difference From', 'Year').map(i => (isSeparator(i) ? '---' : i.name)))
      .toEqual(['(previous)', '(next)', '---', '2023', '2024', '(blank)']);
  });

  it('emits the picked type, base field, and base item, keeping the value key type', () => {
    const ctx = withAxes();
    const items = showAsItems(0, ctx);

    item(items, '% of Grand Total').callback?.();
    item(sub(items, 'Rank Largest to Smallest'), 'Year').callback?.();
    item(sub(items, 'Difference From', 'Year'), '(previous)').callback?.();
    item(sub(items, '% Of', 'Year'), '2023').callback?.();
    item(sub(items, '% Difference From', 'Year'), '(blank)').callback?.();

    expect(ctx.calls.map(c => (c as PivotConfig).values[0]?.showAs)).toEqual([
      { type: 'percentOfGrandTotal' },
      { type: 'rankDescending', field: 'year' },
      { type: 'differenceFrom', field: 'year', item: { kind: 'previous' } },
      { type: 'percentOf', field: 'year', item: { kind: 'value', key: 2023 } },
      { type: 'percentDifferenceFrom', field: 'year', item: { kind: 'value', key: BLANK } },
    ]);
  });

  it('No Calculation clears the Show values as', () => {
    const ctx = withAxes({ ...sum, showAs: { type: 'percentOfRowTotal' } });

    item(showAsItems(0, ctx), 'No Calculation').callback?.();
    expect(ctx.calls).toEqual([{ rows: ['region'], columns: ['year'], values: [sum] }]);
  });

  it('checks the current choice at every level', () => {
    const items = showAsItems(
      0, withAxes({ ...sum, showAs: { type: 'differenceFrom', field: 'year', item: { kind: 'value', key: 2024 } } })
    );

    expect(item(items, 'No Calculation').checked).toBe(false);
    expect(item(items, 'Difference From').checked).toBe(true);
    expect(item(items, '% Of').checked).toBeFalsy();
    expect(item(sub(items, 'Difference From'), 'Year').checked).toBe(true);
    expect(item(sub(items, 'Difference From'), 'Region').checked).toBeFalsy();
    expect(item(sub(items, 'Difference From', 'Year'), '2024').checked).toBe(true);
    expect(item(sub(items, 'Difference From', 'Year'), '2023').checked).toBeFalsy();
    expect(item(sub(items, 'Difference From', 'Year'), '(previous)').checked).toBeFalsy();
    expect(item(sub(items, '% Of', 'Year'), '2024').checked).toBeFalsy();
  });

  it('checks a base field without items and (previous)', () => {
    const items = showAsItems(
      0, withAxes({ ...sum, showAs: { type: 'percentOf', field: 'region', item: { kind: 'previous' } } })
    );
    const ranked = showAsItems(0, withAxes({ ...sum, showAs: { type: 'runningTotalIn', field: 'region' } }));

    expect(item(sub(items, '% Of', 'Region'), '(previous)').checked).toBe(true);
    expect(item(sub(ranked, 'Running Total In'), 'Region').checked).toBe(true);
  });

  it('leaves a pick that copies another value enabled', () => {
    const grand: ShowAs = { type: 'percentOfGrandTotal' };
    const rank: ShowAs = { type: 'rankAscending', field: 'region' };
    const prev: ShowAs = { type: 'differenceFrom', field: 'year', item: { kind: 'value', key: 2023 } };
    const items = showAsItems(
      0, withAxes({ ...sum, showAs: grand }, [sum, { ...sum, showAs: rank }, { ...sum, showAs: prev }])
    );

    expect(item(items, 'No Calculation').disabled).toBe(false);
    expect(item(items, '% of Grand Total')).toMatchObject({ checked: true, disabled: false });
    expect(item(sub(items, 'Rank Smallest to Largest'), 'Region').disabled).toBe(false);
    expect(item(sub(items, 'Rank Smallest to Largest'), 'Year').disabled).toBe(false);
    expect(item(sub(items, 'Difference From', 'Year'), '2023').disabled).toBe(false);
    expect(item(sub(items, 'Difference From', 'Year'), '2024').disabled).toBe(false);
  });

  it('disables the base types with "(needs a row or column field)" without row or column fields', () => {
    const items = showAsItems(0, context(config({ values: [sum] }), { fieldItems }));
    const base = [
      '% of Parent Total',
      '% Of',
      'Difference From',
      '% Difference From',
      'Running Total In',
      '% Running Total In',
      'Rank Smallest to Largest',
      'Rank Largest to Smallest',
    ];

    for (const name of base) {
      expect(item(items, `${name} (needs a row or column field)`)).toMatchObject({ disabled: true });
      expect(item(items, `${name} (needs a row or column field)`).submenu).toBeUndefined();
    }

    expect(item(items, '% of Grand Total').disabled).toBeFalsy();
  });

  it(`lists up to ${BASE_ITEM_LIMIT} values, then "… N more" disabled`, () => {
    const many = Array.from({ length: 73 }, (_, i) => ({ key: i, label: String(i) }));
    const limits: number[] = [];
    const ctx = withAxes(sum);

    ctx.fieldItems = (_field, limit) => {
      limits.push(limit);

      return { items: many.slice(0, limit), total: many.length };
    };

    const list = sub(showAsItems(0, ctx), 'Difference From', 'Year');

    expect(limits).toContain(BASE_ITEM_LIMIT);
    expect(names(list)).toHaveLength(2 + BASE_ITEM_LIMIT + 1);
    expect(list.at(-1)).toMatchObject({ name: '… 23 more', disabled: true });
  });

  it('offers only (previous) and (next) without a fieldItems source', () => {
    const items = showAsItems(0, context(config({ rows: ['region'], values: [sum] })));

    expect(names(sub(items, 'Difference From', 'Region'))).toEqual(['(previous)', '(next)']);
  });

  it('is empty for a missing index', () => {
    expect(showAsItems(3, withAxes())).toEqual([]);
  });
});

describe('chip menus', () => {
  it('are gone: pills have no ▾ menu', () => {
    for (const name of ['rowChipItems', 'columnChipItems', 'valueChipItems', 'filterChipItems']) {
      expect(menus).not.toHaveProperty(name);
    }
  });
});

describe('addToItems', () => {
  it('offers Add to Rows, Add to Columns, and Add to Values ▸', () => {
    const ctx = context(config({ rows: ['region'] }), { openFilter: undefined });
    const items = addToItems('region', ctx);

    expect(names(items)).toEqual(['Add to Rows', 'Add to Columns', 'Add to Values']);
    expect(item(items, 'Add to Rows').disabled).toBe(true);
    expect(names(item(items, 'Add to Values').submenu?.items ?? [])).toEqual(['Count', 'Distinct Count']);
    item(items, 'Add to Columns').callback?.();
    expect(ctx.calls).toEqual([{ rows: [], columns: ['region'], values: [] }]);
  });

  it('lists the main aggregations and More ▸ under Add to Values, no Show values as', () => {
    const sub = item(addToItems('revenue', context(config())), 'Add to Values').submenu?.items ?? [];

    expect(names(sub)).toEqual([...MAIN, 'More']);
  });

  it('adds Filter <Field>… with an openFilter callback', () => {
    expect(names(addToItems('year', context(config()))).at(-1)).toBe('Filter Year…');
  });
});

describe('removeFieldItem', () => {
  it('removes the field from every zone', () => {
    const ctx = context(config({ rows: ['region'], values: [{ field: 'region', aggregation: 'count' }] }));

    removeFieldItem('region', ctx).callback?.();
    expect(ctx.calls).toEqual([{ rows: [], columns: [], values: [] }]);
  });
});

describe('moveItems', () => {
  const MOVES = ['Move up', 'Move down', 'Move to beginning', 'Move to end'];

  it('offers the four moves within the zone, then a move to each other zone', () => {
    const items = moveItems({ zone: 'rows', field: 'year' }, context(config({ rows: ['region', 'year', 'quarter'] })));

    expect(names(items.filter(i => !menus.isSeparator(i)))).toEqual([...MOVES, 'Move to Columns', 'Move to Values']);
    expect(items.filter(i => i.disabled)).toEqual([]);
  });

  it('reorders an axis pill', () => {
    const rows = ['region', 'year', 'quarter'];
    const run = (name: string): unknown => {
      const ctx = context(config({ rows }));

      item(moveItems({ zone: 'rows', field: 'year' }, ctx), name).callback?.();

      return (ctx.calls[0] as PivotConfig).rows;
    };

    expect(run('Move up')).toEqual(['year', 'region', 'quarter']);
    expect(run('Move down')).toEqual(['region', 'quarter', 'year']);
    expect(run('Move to beginning')).toEqual(['year', 'region', 'quarter']);
    expect(run('Move to end')).toEqual(['region', 'quarter', 'year']);
  });

  it('disables the moves that change nothing', () => {
    const rows = ['region', 'year'];
    const disabled = (field: string): string[] => names(
      moveItems({ zone: 'rows', field }, context(config({ rows }))).filter(i => i.disabled)
    );

    expect(disabled('region')).toEqual(['Move up', 'Move to beginning']);
    expect(disabled('year')).toEqual(['Move down', 'Move to end']);
    expect(names(moveItems({ zone: 'rows', field: 'region' }, context(config({ rows: ['region'] })))
      .filter(i => i.disabled))).toEqual(MOVES);
  });

  it('reorders a value by its index, copies included', () => {
    const values = [
      { field: 'revenue', aggregation: 'sum' as const },
      { field: 'revenue', aggregation: 'sum' as const },
      { field: 'year', aggregation: 'max' as const },
    ];
    const ctx = context(config({ values }));

    item(moveItems({ zone: 'values', index: 2 }, ctx), 'Move up').callback?.();
    expect((ctx.calls[0] as PivotConfig).values.map(v => v.field)).toEqual(['revenue', 'year', 'revenue']);
  });

  it('moves an axis pill to the end of the other axis', () => {
    const ctx = context(config({ rows: ['region', 'year'], columns: ['quarter'] }));

    item(moveItems({ zone: 'rows', field: 'region' }, ctx), 'Move to Columns').callback?.();
    expect(ctx.calls).toEqual([{ rows: ['year'], columns: ['quarter', 'region'], values: [] }]);
  });

  it('moves an axis pill into Values with the default aggregation', () => {
    const ctx = context(config({ rows: ['revenue'] }));

    item(moveItems({ zone: 'rows', field: 'revenue' }, ctx), 'Move to Values').callback?.();
    expect(ctx.calls).toEqual([{ rows: [], columns: [], values: [{ field: 'revenue', aggregation: 'sum' }] }]);
  });

  it('moves a value to an axis without its aggregation', () => {
    const ctx = context(config({ values: [{ field: 'year', aggregation: 'max' }] }));
    const items = moveItems({ zone: 'values', index: 0 }, ctx);

    expect(names(items.filter(i => !menus.isSeparator(i)))).toEqual([...MOVES, 'Move to Rows', 'Move to Columns']);
    item(items, 'Move to Rows').callback?.();
    expect(ctx.calls).toEqual([{ rows: ['year'], columns: [], values: [] }]);
  });

  it('wraps the items in a Move submenu', () => {
    const ctx = context(config({ rows: ['region'] }));
    const submenu = moveSubmenu({ zone: 'rows', field: 'region' }, ctx);

    expect(submenu.name).toBe('Move');
    expect(submenu.submenu?.items.length).toBe(7);
  });
});
