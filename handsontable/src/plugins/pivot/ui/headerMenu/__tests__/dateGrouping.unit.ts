import { KEY as SEPARATOR_NAME } from '../../../../../utils/menu/predefinedItems/separator';
import type { DateUnit, FieldDescriptor, PivotConfig } from '../../../engine';
import { englishLabels } from '../../common/__tests__/helpers/labels';
import type { MenuContext } from '../../common/menus';
import { pivotHeaderItems, sourceFieldItems } from '../items';

const YQM: DateUnit[] = ['years', 'quarters', 'months'];
const plain: FieldDescriptor[] = [
  { key: 'region', label: 'Region', kind: 'string' },
  { key: 'orderDate', label: 'Order date', kind: 'date' },
  { key: 'revenue', label: 'Revenue', kind: 'number' },
];
const grouped: FieldDescriptor[] = [
  plain[0] as FieldDescriptor,
  { ...plain[1] as FieldDescriptor, group: { field: 'orderDate', unit: 'months' } },
  { key: 'orderDate#years', label: 'Years', kind: 'string', group: { field: 'orderDate', unit: 'years' } },
  { key: 'orderDate#quarters', label: 'Quarters', kind: 'string', group: { field: 'orderDate', unit: 'quarters' } },
  plain[2] as FieldDescriptor,
];

/**
 * Builds a menu context that records the changes.
 *
 * @param {object} config The config keys to set.
 * @param {FieldDescriptor[]} fields The fields.
 * @param {object} [extra] Context fields to replace.
 * @returns {{ ctx: MenuContext, changes: object[] }}
 */
function context(config: Partial<PivotConfig>, fields: FieldDescriptor[], extra: Partial<MenuContext> = {}) {
  const changes: Partial<PivotConfig>[] = [];
  const ctx: MenuContext = {
    config: { rows: [], columns: [], values: [], sort: null, ...config },
    fields,
    labels: englishLabels(),
    change: partial => changes.push(partial),
    ...extra,
  };

  return { ctx, changes };
}

describe('header menu date grouping', () => {
  it('lists Group by flat in the submenu of a grouped date field, after Subtotals', () => {
    const { ctx, changes } = context(
      { rows: ['orderDate#years', 'orderDate'], dateGroups: { orderDate: YQM } }, grouped
    );
    const [years] = pivotHeaderItems({ kind: 'rowLabels' }, ctx);
    const items = years?.submenu?.items ?? [];
    const names = items.map(item => item.name);

    expect(years?.name).toBe('Years');
    expect(names.slice(names.indexOf('Subtotals')))
      .toEqual(['Subtotals', SEPARATOR_NAME, 'Group by', 'Years', 'Quarters', 'Months', 'Days', 'Ungroup']);
    expect(items.find(item => item.name === 'Group by')).toMatchObject({ disabled: true });
    expect(items.filter(item => item.checked).map(item => item.name)).toEqual(['Years', 'Quarters', 'Months']);

    items.find(item => item.name === 'Ungroup')?.callback?.();
    expect(changes.at(-1)).toMatchObject({ rows: ['orderDate'], dateGroups: {} });
  });

  it('groups a date added through "Pivot ▸ Add to Rows" of the source header', () => {
    const { ctx, changes } = context({}, plain, { autoDateUnits: () => YQM });
    const items = sourceFieldItems('orderDate', ctx)[0]?.submenu?.items ?? [];

    items.find(item => item.name === 'Add to Rows')?.callback?.();
    expect(changes.at(-1)).toMatchObject({
      rows: ['orderDate#years', 'orderDate#quarters', 'orderDate'], dateGroups: { orderDate: YQM },
    });
  });
});
