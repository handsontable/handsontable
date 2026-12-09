import { englishLabels } from './helpers/labels';
import { isSeparator } from '../menus';
import type { PivotMenuItem } from '../menus';
import type { DateUnit, FieldDescriptor, PivotConfig } from '../../../engine';
import { addToZone, checkField, dropInto, removeDate } from '../actions';
import { addToItems, axisAddItems, type MenuContext } from '../menus';
import { groupByItems } from '../totalsMenus';

const fields: FieldDescriptor[] = [
  { key: 'region', label: 'Region', kind: 'string' },
  { key: 'orderDate', label: 'Order date', kind: 'date' },
  { key: 'revenue', label: 'Revenue', kind: 'number' },
];
const YQM: DateUnit[] = ['years', 'quarters', 'months'];
const groupedFields: FieldDescriptor[] = [
  fields[0] as FieldDescriptor,
  { ...fields[1] as FieldDescriptor, group: { field: 'orderDate', unit: 'months' } },
  { key: 'orderDate#years', label: 'Years', kind: 'string', group: { field: 'orderDate', unit: 'years' } },
  { key: 'orderDate#quarters', label: 'Quarters', kind: 'string', group: { field: 'orderDate', unit: 'quarters' } },
  fields[2] as FieldDescriptor,
];
const auto = () => YQM;
const labels = englishLabels();
const base: PivotConfig = { rows: ['region'], columns: [], values: [], sort: null };

describe('automatic date grouping in the shared actions', () => {
  it('groups a date dropped into Rows at the drop slot, coarse to fine, the date last', () => {
    const next = dropInto(
      { ...base, rows: ['region', 'product'] }, { zone: 'list', field: 'orderDate' }, 'rows', 1, fields, auto
    );

    expect(next.rows).toEqual(['region', 'orderDate#years', 'orderDate#quarters', 'orderDate', 'product']);
    expect(next.dateGroups).toEqual({ orderDate: YQM });
  });

  it('groups on add, check, and a move out of Values, never in Values or without autoUnits', () => {
    expect(
      addToZone(base, 'orderDate', 'columns', fields, undefined, auto).columns
    ).toEqual(['orderDate#years', 'orderDate#quarters', 'orderDate']);
    expect(
      checkField(base, fields[1] as FieldDescriptor, undefined, auto).rows
    ).toEqual(['region', 'orderDate#years', 'orderDate#quarters', 'orderDate']);
    expect(
      dropInto(
        { ...base, values: [{ field: 'orderDate', aggregation: 'max' }] },
        { zone: 'values', index: 0 },
        'columns',
        0,
        fields,
        auto
      ).columns
    )
      .toEqual(['orderDate#years', 'orderDate#quarters', 'orderDate']);
    expect(addToZone(base, 'orderDate', 'values', fields, undefined, auto).dateGroups).toBeUndefined();
    expect(addToZone(base, 'orderDate', 'rows', fields).rows).toEqual(['region', 'orderDate']);
    expect(addToZone(base, 'orderDate', 'rows', fields, undefined, () => []).dateGroups).toBeUndefined();
  });

  it('adds only the date itself when it is grouped already', () => {
    const grouped = { ...base, columns: ['orderDate#years'], dateGroups: { orderDate: YQM } };

    expect(
      addToZone(grouped, 'orderDate', 'rows', groupedFields, undefined, auto)
    ).toMatchObject({ rows: ['region', 'orderDate'], columns: ['orderDate#years'] });
  });

  it('passes the groups through the add menus', () => {
    const change = jest.fn();
    const ctx: MenuContext = { config: base, fields, labels, change, autoDateUnits: auto };

    axisAddItems('columns', ctx).find(item => item.key === 'orderDate')?.callback?.();
    expect(change).toHaveBeenLastCalledWith(
      expect.objectContaining(
        { columns: ['orderDate#years', 'orderDate#quarters', 'orderDate'], dateGroups: { orderDate: YQM } }
      )
    );

    addToItems('region', { ...ctx, config: { ...base, rows: [] } })[0]?.callback?.();
    expect(change).toHaveBeenLastCalledWith({ rows: ['region'], columns: [], values: [] });
  });
});

describe('groupByItems', () => {
  const config: PivotConfig = {
    ...base,
    rows: ['orderDate#years', 'orderDate#quarters', 'orderDate'],
    dateGroups: { orderDate: YQM },
  };
  const items = (field: string, conf = config, list = groupedFields) => {
    const change = jest.fn();

    return { change, items: groupByItems(field, { config: conf, fields: list, labels, change }) };
  };
  const pick = (list: PivotMenuItem[], key: string) => list.find(item => item.key === key) as PivotMenuItem;

  it('lists Group by with the grouped units checked, then Ungroup, for the date and its added fields', () => {
    const { items: list } = items('orderDate#quarters');

    expect(list.map(item => [item.key, item.name, item.checked ?? null, item.disabled ?? false])).toEqual([
      [undefined, '---------', null, false],
      ['group_by', 'Group by', null, true],
      ['group_years', 'Years', true, false],
      ['group_quarters', 'Quarters', true, false],
      ['group_months', 'Months', true, false],
      ['group_days', 'Days', false, false],
      ['ungroup', 'Ungroup', null, false],
    ]);
    expect(items('region').items).toEqual([]);
    expect(items('orderDate', base, fields).items.find(item => item.key === 'ungroup')?.disabled).toBe(true);
  });

  it('a unit toggles itself and Ungroup clears the groups', () => {
    const { change, items: list } = items('orderDate');

    pick(list, 'group_months').callback?.();
    expect(change).toHaveBeenLastCalledWith(
      expect.objectContaining(
        { rows: ['orderDate#years', 'orderDate'], dateGroups: { orderDate: ['years', 'quarters'] } }
      )
    );

    pick(list, 'group_days').callback?.();
    expect(change).toHaveBeenLastCalledWith(
      expect.objectContaining({ rows: ['orderDate#years', 'orderDate#quarters', 'orderDate#months', 'orderDate'] })
    );

    pick(list, 'ungroup').callback?.();
    expect(change).toHaveBeenLastCalledWith(expect.objectContaining({ rows: ['orderDate'], dateGroups: {} }));
  });

  it('unchecking every unit one by one ungroups the date, as Ungroup does', () => {
    let conf = config;
    const change = jest.fn((next: Partial<PivotConfig>) => {
      conf = { ...conf, ...next };
    });
    const uncheck = (unit: DateUnit) => pick(
      groupByItems('orderDate', { config: conf, fields: groupedFields, labels, change }), `group_${unit}`
    ).callback?.();

    uncheck('months');
    uncheck('years');
    uncheck('quarters');

    expect(conf.rows).toEqual(['orderDate']);
    expect(conf.dateGroups).toEqual({});
    expect(
      groupByItems('orderDate', { config: conf, fields, labels, change }).find(item => item.key === 'ungroup')?.disabled
    ).toBe(true);
  });

  it('groups an ungrouped date into the zone it sits in', () => {
    const { change, items: list } = items('orderDate', { ...base, columns: ['orderDate'] }, fields);

    pick(list, 'group_years').callback?.();
    expect(change).toHaveBeenLastCalledWith(
      expect.objectContaining({ columns: ['orderDate'], dateGroups: { orderDate: ['years'] } })
    );
  });
});

describe('removeDate', () => {
  it('takes every field of the date out of the zones and ends its grouping; other dates stay grouped', () => {
    const config: PivotConfig = {
      ...base,
      rows: ['region', 'orderDate#years', 'orderDate#quarters'],
      columns: ['orderDate'],
      values: [{ field: 'revenue', aggregation: 'sum' }, { field: 'orderDate', aggregation: 'max' }],
      dateGroups: { orderDate: YQM, shipDate: ['years'] },
    };

    expect(removeDate(config, 'orderDate')).toMatchObject({
      rows: ['region'],
      columns: [],
      values: [
        { field: 'revenue', aggregation: 'sum' },
      ],
      dateGroups: { shipDate: ['years'] },
    });
  });
});
