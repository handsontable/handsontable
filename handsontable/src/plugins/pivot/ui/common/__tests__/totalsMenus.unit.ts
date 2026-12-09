import { englishLabels } from './helpers/labels';
import { isSeparator } from '../menus';
import type { PivotMenuItem } from '../menus';
import { defaultTotals, type FieldDescriptor, type PivotConfig, type PivotTotals } from '../../../engine';
import type { MenuContext } from '../menus';
import { moreItems, subtotalItems } from '../totalsMenus';

const fields: FieldDescriptor[] = [
  { key: 'region', label: 'Region', kind: 'string' },
  { key: 'year', label: 'Year', kind: 'number' },
  { key: 'quarter', label: 'Quarter', kind: 'number' },
  { key: 'orderDate', label: 'Order date', kind: 'date' },
];

function config(partial: Partial<PivotConfig> = {}): PivotConfig {
  return { rows: ['region', 'year'], columns: ['quarter', 'orderDate'], values: [], sort: null, ...partial };
}

function withTotals(totals: Partial<PivotTotals>, partial: Partial<PivotConfig> = {}): PivotConfig {
  return config({ ...partial, totals: { ...defaultTotals(), ...totals } });
}

function context(c: PivotConfig): MenuContext & { calls: Partial<PivotConfig>[] } {
  const calls: Partial<PivotConfig>[] = [];

  return { calls, config: c, fields, labels: englishLabels(), change: p => calls.push(p) };
}

const names = (items: PivotMenuItem[]) => items.filter(i => !isSeparator(i)).map(i => i.name);
const item = (items: PivotMenuItem[], name: string) => items.find(i => i.name === name) as PivotMenuItem;
const checked = (items: PivotMenuItem[]) => items.filter(i => i.checked).map(i => i.name);
const allKeys = (items: PivotMenuItem[]): string[] => items
  .filter(i => !isSeparator(i))
  .flatMap(i => [i.key as string, ...allKeys(i.submenu?.items ?? [])]);

describe('moreItems', () => {
  it('lists the grand totals, subtotals, a separator, and Include filtered items', () => {
    const items = moreItems(context(config()));

    expect(names(items)).toEqual(
      ['Grand total row', 'Grand total column', 'Subtotals', 'Include filtered items in totals']
    );
    expect(isSeparator(items[3] as PivotPivotMenuItem)).toBe(true);
    expect(names(item(items, 'Grand total row').submenu?.items ?? [])).toEqual(['Off', 'Top', 'Bottom']);
    expect(names(item(items, 'Grand total column').submenu?.items ?? [])).toEqual(['Off', 'Left', 'Right']);
    expect(names(item(items, 'Subtotals').submenu?.items ?? [])).toEqual(['Off', 'Top of group', 'Bottom of group']);
  });

  it('checks the defaults without a totals key', () => {
    const items = moreItems(context(config()));

    expect(checked(item(items, 'Grand total row').submenu?.items ?? [])).toEqual(['Bottom']);
    expect(checked(item(items, 'Grand total column').submenu?.items ?? [])).toEqual(['Right']);
    expect(checked(item(items, 'Subtotals').submenu?.items ?? [])).toEqual(['Top of group']);
    expect(item(items, 'Include filtered items in totals').checked).toBe(false);
  });

  it('checks the current picks', () => {
    const items = moreItems(
      context(withTotals({ grandRow: 'off', grandColumn: 'start', subtotals: 'bottom', includeFiltered: true }))
    );

    expect(checked(item(items, 'Grand total row').submenu?.items ?? [])).toEqual(['Off']);
    expect(checked(item(items, 'Grand total column').submenu?.items ?? [])).toEqual(['Left']);
    expect(checked(item(items, 'Subtotals').submenu?.items ?? [])).toEqual(['Bottom of group']);
    expect(item(items, 'Include filtered items in totals').checked).toBe(true);
  });

  it('changes one setting and keeps the others', () => {
    const fieldSubtotals = { region: 'none' as const };
    const ctx = context(withTotals({ grandColumn: 'start', fieldSubtotals }));
    const items = moreItems(ctx);

    item(item(items, 'Grand total row').submenu?.items ?? [], 'Top').callback?.();
    item(item(items, 'Grand total column').submenu?.items ?? [], 'Off').callback?.();
    item(item(items, 'Subtotals').submenu?.items ?? [], 'Off').callback?.();
    item(items, 'Include filtered items in totals').callback?.();

    const base = { ...defaultTotals(), grandColumn: 'start' as const, fieldSubtotals };

    expect(ctx.calls).toEqual([
      { totals: { ...base, grandRow: 'top' } },
      { totals: { ...base, grandColumn: 'off' } },
      { totals: { ...base, subtotals: 'off' } },
      { totals: { ...base, includeFiltered: true } },
    ]);
  });

  it('starts from the defaults without a totals key, and Include filtered items toggles off', () => {
    const plain = context(config());

    item(item(moreItems(plain), 'Grand total column').submenu?.items ?? [], 'Left').callback?.();
    expect(plain.calls).toEqual([{ totals: { ...defaultTotals(), grandColumn: 'start' } }]);

    const on = context(withTotals({ includeFiltered: true }));

    item(moreItems(on), 'Include filtered items in totals').callback?.();
    expect(on.calls).toEqual([{ totals: defaultTotals() }]);
  });

  it('uses unique keys without colons', () => {
    const keys = allKeys(moreItems(context(config())));

    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.some(k => k.includes(':'))).toBe(false);
  });
});

describe('subtotalItems', () => {
  const FUNCTIONS = [
    'Sum',
    'Count',
    'Average',
    'Max',
    'Min',
    'Product',
    'Count Numbers',
    'StdDev',
    'StdDevp',
    'Var',
    'Varp',
  ];
  const submenu = (field: string, c: PivotConfig) => {
    const ctx = context(c);

    return { ctx, items: subtotalItems(field, ctx).submenu?.items ?? [] };
  };

  it('offers Automatic, None, a separator, and the functions in Excel order', () => {
    const { items } = submenu('region', config());

    expect(subtotalItems('region', context(config())).name).toBe('Subtotals');
    expect(names(items)).toEqual(['Automatic', 'None', ...FUNCTIONS]);
    expect(isSeparator(items[2] as PivotPivotMenuItem)).toBe(true);
  });

  it('names the functions for the field kind', () => {
    const { items } = submenu('orderDate', config({ columns: ['orderDate', 'quarter'] }));

    expect(names(items)).toContain('Latest');
    expect(names(items)).toContain('Earliest');
  });

  it('checks Automatic for a missing key, None, or the custom functions', () => {
    expect(checked(submenu('region', config()).items)).toEqual(['Automatic']);
    expect(checked(submenu('region', withTotals({ fieldSubtotals: { region: 'none' } })).items)).toEqual(['None']);
    expect(
      checked(submenu('region', withTotals({ fieldSubtotals: { region: ['sum', 'avg'] } })).items)
    ).toEqual(['Sum', 'Average']);
  });

  it('sets None and Automatic, keeping the other settings', () => {
    const c = withTotals({ grandRow: 'top', fieldSubtotals: { region: ['sum'], quarter: 'none' } });
    const { ctx, items } = submenu('region', c);

    item(items, 'None').callback?.();
    item(items, 'Automatic').callback?.();
    expect(ctx.calls).toEqual([
      { totals: { ...defaultTotals(), grandRow: 'top', fieldSubtotals: { region: 'none', quarter: 'none' } } },
      { totals: { ...defaultTotals(), grandRow: 'top', fieldSubtotals: { quarter: 'none' } } },
    ]);
  });

  it('starts a list with a function picked while Automatic or None is checked', () => {
    const auto = submenu('region', config());
    const none = submenu('quarter', withTotals({ fieldSubtotals: { quarter: 'none' } }));

    item(auto.items, 'Average').callback?.();
    item(none.items, 'Max').callback?.();
    expect(auto.ctx.calls).toEqual([{ totals: { ...defaultTotals(), fieldSubtotals: { region: ['avg'] } } }]);
    expect(none.ctx.calls).toEqual([{ totals: { ...defaultTotals(), fieldSubtotals: { quarter: ['max'] } } }]);
  });

  it('toggles a function in the list, in AGGREGATIONS order', () => {
    const { ctx, items } = submenu('region', withTotals({ fieldSubtotals: { region: ['sum', 'max'] } }));

    item(items, 'Average').callback?.();
    item(items, 'Sum').callback?.();
    expect(ctx.calls).toEqual([
      { totals: { ...defaultTotals(), fieldSubtotals: { region: ['sum', 'avg', 'max'] } } },
      { totals: { ...defaultTotals(), fieldSubtotals: { region: ['max'] } } },
    ]);
  });

  it('turns to None when the last function is unchecked', () => {
    const { ctx, items } = submenu('region', withTotals({ fieldSubtotals: { region: ['count'] } }));

    item(items, 'Count').callback?.();
    expect(ctx.calls).toEqual([{ totals: { ...defaultTotals(), fieldSubtotals: { region: 'none' } } }]);
  });

  it('is disabled on the innermost row field and the innermost column field', () => {
    for (const field of ['year', 'orderDate']) {
      const entry = subtotalItems(field, context(config()));

      expect(entry.name).toBe('Subtotals (only for outer fields)');
      expect(entry.disabled).toBe(true);
      expect(entry.submenu).toBeUndefined();
    }

    expect(subtotalItems('region', context(config())).disabled).toBe(false);
    expect(subtotalItems('quarter', context(config())).disabled).toBe(false);
  });

  it('is disabled for a field outside Rows and Columns', () => {
    expect(subtotalItems('region', context(config({ rows: [] }))).disabled).toBe(true);
  });

  it('uses unique keys without colons, distinct from moreItems', () => {
    const ctx = context(config());
    const keys = allKeys([subtotalItems('region', ctx), ...moreItems(ctx)]);

    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.some(k => k.includes(':'))).toBe(false);
  });
});
