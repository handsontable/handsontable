import { KEY as SEPARATOR_NAME } from '../../../../../utils/menu/predefinedItems/separator';
import type { HotInstance } from '../../../../../core/types';
import { BLANK } from '../../../engine';
import type { FieldDescriptor, FieldItem, HeaderRole, PivotConfig, ShowAs } from '../../../engine';
import { englishLabels } from '../../common/__tests__/helpers/labels';
import { toMenuEntries } from '../../common/menu';
import { showAsItems } from '../../common/menus';
import type { MenuContext, PivotMenuItem } from '../../common/menus';
import { PIVOT_ENTRY_KEY, hasPivotHeaderItems, pivotHeaderItems, sourceFieldItems } from '../items';

/**
 * The main aggregations of a number field; the rest sit under "More".
 */
const MAIN = ['Sum', 'Count', 'Distinct Count', 'Average', 'Median', 'Min', 'Max'];
const MORE = ['Product', 'Count Numbers', 'StdDev', 'StdDevp', 'Var', 'Varp'];
/**
 * The "Subtotals" functions of a text field, in the order of Excel's field settings.
 */
const SUBTOTAL_FUNCTIONS = [
  'Sum', 'Count', 'Average', 'Max', 'Min', 'Product', 'Count Numbers', 'StdDev', 'StdDevp', 'Var', 'Varp',
];
/**
 * The items of a value: the aggregations, "More", "Show values as", and "Remove".
 */
const VALUE_ITEMS = [...MAIN, 'More', SEPARATOR_NAME, 'Show values as', SEPARATOR_NAME, 'Remove'];
/**
 * The start of "Show values as": No Calculation and the five total types.
 */
const TOTAL_SHOW_AS = [
  'No Calculation', '% of Grand Total', '% of Column Total', '% of Row Total', '% of Parent Row Total',
  '% of Parent Column Total',
];

const fields: FieldDescriptor[] = [
  { key: 'region', label: 'Region', kind: 'string' },
  { key: 'category', label: 'Category', kind: 'string' },
  { key: 'year', label: 'Year', kind: 'number' },
  { key: 'quarter', label: 'Quarter', kind: 'number' },
  { key: 'revenue', label: 'Revenue', kind: 'number' },
  { key: 'orderDate', label: 'Order date', kind: 'date' },
];

type Call = ['change', Partial<PivotConfig>] | ['filter', string];

/**
 * Builds a pivot config.
 *
 * @param {object} [partial] The keys to set.
 * @returns {PivotConfig}
 */
function config(partial: Partial<PivotConfig> = {}): PivotConfig {
  return { rows: [], columns: [], values: [], sort: null, ...partial };
}

/**
 * Builds a menu context that records its calls.
 *
 * @param {object} [partial] The config keys to set.
 * @param {object} [extra] Context fields to replace.
 * @returns {MenuContext}
 */
function context(
  partial: Partial<PivotConfig> = {}, extra: Partial<MenuContext> = {},
): MenuContext & { calls: Call[] } {
  const calls: Call[] = [];

  return {
    calls,
    config: config(partial),
    fields,
    labels: englishLabels(),
    change: p => calls.push(['change', p]),
    openFilter: f => calls.push(['filter', f]),
    ...extra,
  };
}

const names = (items: PivotMenuItem[]) => items.map(i => i.name);
const find = (items: PivotMenuItem[], name: string) => {
  const item = items.find(i => i.name === name);

  if (!item) {
    throw new Error(`No item "${name}" in ${JSON.stringify(names(items))}`);
  }

  return item;
};
const sub = (items: PivotMenuItem[], ...path: string[]) => path
  .reduce((level, name) => find(level, name).submenu?.items ?? [], items);
const click = (items: PivotMenuItem[], name: string) => find(items, name).callback?.();
const checked = (items: PivotMenuItem[]) => items.filter(i => i.checked).map(i => i.name);
const sum = (field: string) => ({ field, aggregation: 'sum' as const });

/**
 * Returns the key paths the menu runs the items by (`toMenuEntries`), at every depth.
 *
 * @param {PivotMenuItem[]} items The builder items.
 * @returns {string[]}
 */
function keyPaths(items: PivotMenuItem[]): string[] {
  const collect = (entries: PivotMenuItem[]): string[] => entries
    .flatMap(entry => [entry.key as string, ...collect(entry.submenu?.items ?? [])]);

  return collect(toMenuEntries({} as HotInstance, items));
}

describe('sourceFieldItems', () => {
  const inner = (field: string, ctx: MenuContext) => sub(sourceFieldItems(field, ctx), 'Pivot');

  it('groups everything in one Pivot submenu, with no filter item', () => {
    const items = sourceFieldItems('category', context());

    expect(names(items)).toEqual(['Pivot']);
    expect(items[0]?.key).toBe(PIVOT_ENTRY_KEY);
    expect(names(inner('category', context()))).toEqual(['Add to Rows', 'Add to Columns', 'Add to Values']);
    expect(names(sub(inner('category', context()), 'Add to Values'))).toEqual(['Count', 'Distinct Count']);
    expect(inner('category', context()).every(i => !i.disabled)).toBe(true);
  });

  it('adds the field to the end of rows', () => {
    const ctx = context({ rows: ['region'] });

    click(inner('category', ctx), 'Add to Rows');
    expect(ctx.calls).toEqual([['change', { rows: ['region', 'category'], columns: [], values: [] }]]);
  });

  it('moves a row field to the end of columns', () => {
    const ctx = context({ rows: ['quarter'], columns: ['year'] });

    click(inner('quarter', ctx), 'Add to Columns');
    expect(ctx.calls).toEqual([['change', { rows: [], columns: ['year', 'quarter'], values: [] }]]);
  });

  it('lists the aggregations of a number in the "Add to Values" submenu, the rest under "More"', () => {
    const ctx = context();
    const items = sub(inner('revenue', ctx), 'Add to Values');

    expect(names(items)).toEqual([...MAIN, 'More']);
    expect(names(sub(items, 'More'))).toEqual(MORE);

    click(items, 'Average');
    click(sub(items, 'More'), 'Product');
    expect(ctx.calls).toEqual([
      ['change', { rows: [], columns: [], values: [{ field: 'revenue', aggregation: 'avg' }] }],
      ['change', { rows: [], columns: [], values: [{ field: 'revenue', aggregation: 'product' }] }],
    ]);
  });

  it('names the date aggregations Latest, Earliest, and Number of days', () => {
    const ctx = context();
    const items = sub(inner('orderDate', ctx), 'Add to Values');

    expect(names(items)).toEqual(['Latest', 'Earliest', 'Number of days']);
    click(items, 'Latest');
    expect(ctx.calls).toEqual([
      ['change', { rows: [], columns: [], values: [{ field: 'orderDate', aggregation: 'max' }] }],
    ]);
  });

  it('adds a copy of an aggregation the field already has', () => {
    const ctx = context({ values: [sum('revenue')] });
    const items = sub(inner('revenue', ctx), 'Add to Values');

    expect(find(items, 'Sum')).toMatchObject({ checked: false, disabled: false });
    click(items, 'Sum');
    expect(ctx.calls).toEqual([['change', { rows: [], columns: [], values: [sum('revenue'), sum('revenue')] }]]);
  });

  it('disables the zone that holds the field and offers Remove for a used field', () => {
    const ctx = context({
      rows: ['region'], columns: ['year'], values: [{ field: 'region', aggregation: 'count' }, sum('revenue')],
    });
    const items = inner('region', ctx);

    expect(names(items)).toEqual(['Add to Rows', 'Add to Columns', 'Add to Values', SEPARATOR_NAME, 'Remove']);
    expect(find(items, 'Add to Rows').disabled).toBe(true);
    expect(find(items, 'Add to Columns').disabled).toBe(false);
    click(items, 'Remove');
    expect(ctx.calls).toEqual([['change', { rows: [], columns: ['year'], values: [sum('revenue')] }]]);
  });

  it('gives every item a unique key path under the Pivot entry', () => {
    const keys = keyPaths(sourceFieldItems('revenue', context({ rows: ['revenue'] })));

    expect(keys[0]).toBe('pivot');
    expect(keys.slice(1).every(k => k.startsWith('pivot:'))).toBe(true);
    expect(keys).toContain('pivot:add_to_rows');
    expect(keys).toContain('pivot:add_to_values:agg_more:agg_product');
    expect(keys).toContain('pivot:remove');
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe('pivotHeaderItems', () => {
  const twoColumns = {
    rows: ['region', 'category'],
    columns: ['year', 'quarter'],
    values: [sum('revenue'), { field: 'year', aggregation: 'count' as const }],
  };

  it('gives the row labels header one submenu per row field', () => {
    const items = pivotHeaderItems({ kind: 'rowLabels' }, context(twoColumns));

    expect(names(items)).toEqual(['Region', 'Category']);
    expect(names(sub(items, 'Region'))).toEqual(['Filter Region…', 'Remove', SEPARATOR_NAME, 'Subtotals']);
    expect(names(sub(items, 'Region', 'Subtotals')))
      .toEqual(['Automatic', 'None', SEPARATOR_NAME, ...SUBTOTAL_FUNCTIONS]);
    expect(names(sub(items, 'Category')))
      .toEqual(['Filter Category…', 'Remove', SEPARATOR_NAME, 'Subtotals (only for outer fields)']);
  });

  it('inside a field submenu "Subtotals" is a submenu of its own, disabled for the innermost field', () => {
    const ctx = context(twoColumns);
    const items = pivotHeaderItems({ kind: 'rowLabels' }, ctx);
    const subtotals = sub(items, 'Region', 'Subtotals');

    expect(find(sub(items, 'Region'), 'Subtotals')).toMatchObject({ disabled: false });
    expect(checked(subtotals)).toEqual(['Automatic']);
    expect(find(sub(items, 'Category'), 'Subtotals (only for outer fields)')).toMatchObject({ disabled: true });
    expect(find(sub(items, 'Category'), 'Subtotals (only for outer fields)').submenu).toBeUndefined();
    click(subtotals, 'None');
    click(subtotals, 'Sum');
    expect(ctx.calls).toEqual([
      ['change', { totals: expect.objectContaining({ fieldSubtotals: { region: 'none' } }) }],
      ['change', { totals: expect.objectContaining({ fieldSubtotals: { region: ['sum'] } }) }],
    ]);
  });

  it('the own field of a column field header gets "Subtotals" as a submenu after a separator', () => {
    const ctx = context(twoColumns);
    const items = pivotHeaderItems({ kind: 'columnField', field: 'year' }, ctx);

    expect(names(items).slice(0, 4)).toEqual(['Filter Year…', 'Remove', SEPARATOR_NAME, 'Subtotals']);
    expect(names(sub(items, 'Subtotals'))).toEqual(['Automatic', 'None', SEPARATOR_NAME, ...SUBTOTAL_FUNCTIONS]);
    click(sub(items, 'Subtotals'), 'None');
    expect(ctx.calls).toEqual([
      ['change', { totals: expect.objectContaining({ fieldSubtotals: { year: 'none' } }) }],
    ]);
    expect(find(pivotHeaderItems({ kind: 'columnField', field: 'quarter' }, ctx), 'Subtotals (only for outer fields)'))
      .toMatchObject({ disabled: true });
  });

  it('row field items filter and remove the field from rows only', () => {
    const ctx = context({ ...twoColumns, values: [{ field: 'region', aggregation: 'count' }] });
    const region = sub(pivotHeaderItems({ kind: 'rowLabels' }, ctx), 'Region');

    click(region, 'Filter Region…');
    click(region, 'Remove');

    expect(ctx.calls).toEqual([
      ['filter', 'region'],
      ['change', {
        rows: ['category'], columns: ['year', 'quarter'], values: [{ field: 'region', aggregation: 'count' }],
      }],
    ]);
  });

  it('offers no filter item when the context cannot open a filter', () => {
    const items = pivotHeaderItems({ kind: 'rowLabels' }, context(twoColumns, { openFilter: undefined }));

    expect(names(sub(items, 'Region'))).toEqual(['Remove', SEPARATOR_NAME, 'Subtotals']);
  });

  it('a column field header without a value gets that field flat and the other column fields as submenus', () => {
    const ctx = context({ rows: ['region'], columns: ['year', 'quarter'] });
    const items = pivotHeaderItems({ kind: 'columnField', field: 'quarter' }, ctx);

    expect(names(items)).toEqual([
      'Filter Quarter…', 'Remove', SEPARATOR_NAME, 'Subtotals (only for outer fields)', SEPARATOR_NAME, 'Year',
    ]);

    click(items, 'Filter Quarter…');
    click(sub(items, 'Year'), 'Remove');
    expect(ctx.calls).toEqual([
      ['filter', 'quarter'],
      ['change', { rows: ['region'], columns: ['quarter'], values: [] }],
    ]);
  });

  it('the column fields title gets one submenu per column field', () => {
    const items = pivotHeaderItems({ kind: 'columnFields', fields: ['year', 'quarter'] }, context(twoColumns));

    expect(names(items)).toEqual(['Year', 'Quarter']);
  });

  it('a value header gets the aggregations, More, Show values as, and Remove, then every column field', () => {
    const ctx = context(twoColumns);
    const items = pivotHeaderItems({ kind: 'value', valueIndex: 0 }, ctx);

    expect(names(items)).toEqual([...VALUE_ITEMS, SEPARATOR_NAME, 'Year', 'Quarter']);
    expect(names(sub(items, 'More'))).toEqual(MORE);
    expect(checked(items)).toEqual(['Sum']);

    click(items, 'Average');
    click(items, 'Remove');
    expect(ctx.calls).toEqual([
      ['change', {
        ...twoColumns, values: [{ field: 'revenue', aggregation: 'avg' }, { field: 'year', aggregation: 'count' }],
      }],
      ['change', { ...twoColumns, values: [{ field: 'year', aggregation: 'count' }] }],
    ]);
  });

  it('a date value header lists Latest, Earliest, and Number of days, without More', () => {
    const ctx = context({ rows: ['region'], values: [{ field: 'orderDate', aggregation: 'max' }] });
    const items = pivotHeaderItems({ kind: 'value', valueIndex: 0 }, ctx);

    expect(names(items)).toEqual([
      'Latest', 'Earliest', 'Number of days', SEPARATOR_NAME, 'Show values as', SEPARATOR_NAME, 'Remove',
    ]);
    expect(checked(items)).toEqual(['Latest']);
    click(items, 'Earliest');
    expect(ctx.calls).toEqual([
      ['change', { rows: ['region'], columns: [], values: [{ field: 'orderDate', aggregation: 'min' }] }],
    ]);
  });

  it('a value header changes the aggregation to Distinct Count and to one under More', () => {
    const ctx = context(twoColumns);
    const items = pivotHeaderItems({ kind: 'value', valueIndex: 0 }, ctx);

    click(items, 'Distinct Count');
    click(sub(items, 'More'), 'StdDev');
    expect(ctx.calls).toEqual([
      ['change', {
        ...twoColumns,
        values: [{ field: 'revenue', aggregation: 'distinctCount' }, { field: 'year', aggregation: 'count' }],
      }],
      ['change', {
        ...twoColumns,
        values: [{ field: 'revenue', aggregation: 'stdDev' }, { field: 'year', aggregation: 'count' }],
      }],
    ]);
  });

  it('checks the More item matching the current aggregation; the menu entry of More carries no check', () => {
    const items = pivotHeaderItems(
      { kind: 'value', valueIndex: 0 }, context({ values: [{ field: 'revenue', aggregation: 'varP' }] })
    );
    const entries = toMenuEntries({} as HotInstance, items);

    expect(checked(sub(items, 'More'))).toEqual(['Varp']);
    expect(find(entries, 'More').checked).toBeUndefined();
    expect(checked(sub(entries, 'More'))).toEqual(['Varp']);
  });

  it('Show values as is the full list: No Calculation, the total types, and the base field types', () => {
    const ctx = context({ rows: ['region'], columns: ['year'], values: [sum('revenue')] });
    const show = sub(pivotHeaderItems({ kind: 'value', valueIndex: 0 }, ctx), 'Show values as');

    expect(names(show)).toEqual(names(showAsItems(0, ctx)));
    expect(names(show).slice(0, TOTAL_SHOW_AS.length)).toEqual(TOTAL_SHOW_AS);
    expect(names(sub(show, 'Difference From'))).toEqual(['Region', 'Year']);
    expect(names(sub(show, 'Difference From', 'Year'))).toEqual(['(previous)', '(next)']);
    expect(names(sub(show, 'Running Total In'))).toEqual(['Region', 'Year']);
    expect(checked(show)).toEqual(['No Calculation']);
  });

  it('sets a total type, and No Calculation clears it', () => {
    const base = { rows: ['region'], columns: ['year'] };
    const ctx = context({ ...base, values: [{ ...sum('revenue'), showAs: { type: 'percentOfGrandTotal' } }] });
    const show = sub(pivotHeaderItems({ kind: 'value', valueIndex: 0 }, ctx), 'Show values as');

    expect(checked(show)).toEqual(['% of Grand Total']);
    click(show, '% of Row Total');
    click(show, 'No Calculation');
    expect(ctx.calls).toEqual([
      ['change', { ...base, values: [{ ...sum('revenue'), showAs: { type: 'percentOfRowTotal' } }] }],
      ['change', { ...base, values: [sum('revenue')] }],
    ]);
  });

  it('a base field choice is checked down its path; No Calculation clears it, an aggregation keeps it', () => {
    const showAs: ShowAs = { type: 'differenceFrom', field: 'year', item: { kind: 'previous' } };
    const ctx = context({ rows: ['region'], columns: ['year'], values: [{ ...sum('revenue'), showAs }] });
    const items = pivotHeaderItems({ kind: 'value', valueIndex: 0 }, ctx);
    const show = sub(items, 'Show values as');

    expect(find(toMenuEntries({} as HotInstance, items), 'Show values as').checked).toBeUndefined();
    expect(checked(show)).toEqual(['Difference From']);
    expect(checked(sub(show, 'Difference From'))).toEqual(['Year']);
    expect(checked(sub(show, 'Difference From', 'Year'))).toEqual(['(previous)']);
    expect(find(show, 'No Calculation').disabled).toBe(false);

    click(show, 'No Calculation');
    click(items, 'Average');
    expect(ctx.calls).toEqual([
      ['change', { rows: ['region'], columns: ['year'], values: [sum('revenue')] }],
      ['change', { rows: ['region'], columns: ['year'], values: [{ field: 'revenue', aggregation: 'avg', showAs }] }],
    ]);
  });

  it('lists a base value by the label the field shows, such as the blank item of a grouped date', () => {
    const fieldItems = () => ({
      items: [{ key: BLANK, label: '<1/1/2022' }, { key: 1, label: 'Qtr1' }] as FieldItem[], total: 2,
    });
    const list = (key: unknown) => sub(pivotHeaderItems({ kind: 'value', valueIndex: 0 }, context({
      rows: ['region'],
      columns: ['year'],
      values: [{
        ...sum('revenue'),
        showAs: { type: 'percentOf', field: 'year', item: { kind: 'value', key } } as ShowAs,
      }],
    }, { fieldItems })), 'Show values as', '% Of', 'Year');

    expect(names(list(1))).toEqual(['(previous)', '(next)', SEPARATOR_NAME, '<1/1/2022', 'Qtr1']);
    expect(checked(list(BLANK))).toEqual(['<1/1/2022']);
    expect(checked(list(1))).toEqual(['Qtr1']);
    expect(checked(list(7))).toEqual([]);
  });

  it('allows a Show values as choice that copies another value', () => {
    const items = pivotHeaderItems({ kind: 'value', valueIndex: 0 }, context({
      rows: ['region'], values: [sum('revenue'), { ...sum('revenue'), showAs: { type: 'percentOfGrandTotal' } }],
    }));
    const show = sub(items, 'Show values as');

    expect(find(show, '% of Grand Total').disabled).toBe(false);
    expect(find(show, '% of Row Total').disabled).toBe(false);
  });

  it('allows an aggregation that copies another value', () => {
    const items = pivotHeaderItems(
      { kind: 'value', valueIndex: 1 }, context({ values: [sum('revenue'), { field: 'revenue', aggregation: 'avg' }] })
    );

    expect(find(items, 'Sum').disabled).toBe(false);
    expect(find(items, 'Average')).toMatchObject({ checked: true, disabled: false });
  });

  it('a non-numeric value offers Count and Distinct Count, and Show values as', () => {
    const items = pivotHeaderItems(
      { kind: 'value', valueIndex: 0 }, context({ values: [{ field: 'region', aggregation: 'count' }] })
    );

    expect(names(items)).toEqual([
      'Count', 'Distinct Count', SEPARATOR_NAME, 'Show values as', SEPARATOR_NAME, 'Remove',
    ]);
  });

  it('a column field header with one value keeps the field flat and puts the value in a submenu named after it', () => {
    const ctx = context({ rows: ['region'], columns: ['year'], values: [sum('revenue')] });
    const items = pivotHeaderItems({ kind: 'columnField', field: 'year', valueIndex: 0 }, ctx);
    const value = sub(items, 'Sum of Revenue');

    expect(names(items)).toEqual([
      'Filter Year…', 'Remove', SEPARATOR_NAME, 'Subtotals (only for outer fields)', SEPARATOR_NAME, 'Sum of Revenue',
    ]);
    expect(names(value)).toEqual(VALUE_ITEMS);
    expect(names(sub(value, 'More'))).toEqual(MORE);

    click(sub(value, 'More'), 'Product');
    click(sub(value, 'Show values as'), '% of Grand Total');
    click(value, 'Remove');
    click(items, 'Remove');
    expect(ctx.calls).toEqual([
      ['change', { rows: ['region'], columns: ['year'], values: [{ field: 'revenue', aggregation: 'product' }] }],
      ['change', {
        rows: ['region'], columns: ['year'], values: [{ ...sum('revenue'), showAs: { type: 'percentOfGrandTotal' } }],
      }],
      ['change', { rows: ['region'], columns: ['year'], values: [] }],
      ['change', { rows: ['region'], columns: [], values: [sum('revenue')] }],
    ]);
  });

  it('the implicit Count of records has no value items', () => {
    const noValues = context({ rows: ['region'], columns: ['year'] });

    expect(names(pivotHeaderItems({ kind: 'value' }, noValues))).toEqual(['Year']);
    expect(names(pivotHeaderItems({ kind: 'columnField', field: 'year' }, noValues)))
      .toEqual(['Filter Year…', 'Remove', SEPARATOR_NAME, 'Subtotals (only for outer fields)']);
  });

  it('gives every item of a header a unique key path', () => {
    const ctx = context(twoColumns);
    const menus = [
      pivotHeaderItems({ kind: 'rowLabels' }, ctx),
      pivotHeaderItems({ kind: 'columnFields', fields: ['year', 'quarter'] }, ctx),
      pivotHeaderItems({ kind: 'value', valueIndex: 0 }, ctx),
      pivotHeaderItems({ kind: 'value', valueIndex: 1 }, ctx),
      pivotHeaderItems({ kind: 'columnField', field: 'quarter', valueIndex: 0 }, ctx),
    ];

    menus.forEach((items) => {
      const keys = keyPaths(items);

      expect(new Set(keys).size).toBe(keys.length);
    });
    expect(keyPaths(menus[0] as PivotMenuItem[])).toEqual(expect.arrayContaining([
      'row_0', 'row_0:filter', 'row_0:remove', 'row_0:field_subtotals:field_subtotals_none', 'row_1:remove',
    ]));
    expect(keyPaths(menus[4] as PivotMenuItem[])).toEqual(expect.arrayContaining([
      'filter', 'remove', 'value:agg_sum', 'value:agg_more:agg_product',
      'value:show_as:show_as_differenceFrom:base_year:item_previous', 'value:remove', 'column_0:remove',
    ]));
  });

  it('keys a field submenu by its index on the axis, never by the field key', () => {
    const items = pivotHeaderItems({ kind: 'columnField', field: 'year' }, context(twoColumns));

    expect(find(items, 'Quarter').key).toBe('column_1');
  });
});

describe('hasPivotHeaderItems', () => {
  it('is true exactly when pivotHeaderItems lists something', () => {
    const configs: Partial<PivotConfig>[] = [
      {},
      { rows: ['region'] },
      { columns: ['year'] },
      { values: [sum('revenue')] },
      { rows: ['region'], columns: ['year'] },
      { rows: ['region'], columns: ['year', 'quarter'], values: [sum('revenue')] },
    ];
    const roles: HeaderRole[] = [
      { kind: 'rowLabels' },
      { kind: 'columnFields', fields: ['year'] },
      { kind: 'columnField', field: 'year' },
      { kind: 'columnField', field: 'year', valueIndex: 0 },
      { kind: 'value' },
      { kind: 'value', valueIndex: 0 },
    ];

    configs.forEach((partial) => {
      roles.forEach((role) => {
        const ctx = context(partial);

        expect([partial, role, hasPivotHeaderItems(role, ctx.config)])
          .toEqual([partial, role, pivotHeaderItems(role, ctx).length > 0]);
      });
    });
  });

  it('is false for the Row labels header without row fields and a value header without values or column fields', () => {
    expect(hasPivotHeaderItems({ kind: 'rowLabels' }, config({ columns: ['year'] }))).toBe(false);
    expect(hasPivotHeaderItems({ kind: 'value' }, config({ rows: ['region'] }))).toBe(false);
  });
});
