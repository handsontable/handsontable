import type { HeaderRole, PivotConfig } from '../../engine';
import { isFieldUsed, removeChip } from '../common/actions';
import type { AxisZone } from '../common/actions';
import { fieldLabel, valueChipLabels } from '../common/labels';
import { addToItems, aggregationItems, removeFieldItem, separator } from '../common/menus';
import type { MenuContext, PivotMenuItem } from '../common/menus';
import { groupByItems, subtotalItems } from '../common/totalsMenus';

/**
 * The key of the "Pivot" entry in the column menu of the source grid. List it in the `dropdownMenu`
 * option to place the entry in a custom item list.
 */
export const PIVOT_ENTRY_KEY = 'pivot';

/**
 * Joins item groups with separators, skipping empty groups.
 *
 * @param {PivotMenuItem[][]} groups The groups.
 * @returns {PivotMenuItem[]}
 */
function sections(groups: PivotMenuItem[][]): PivotMenuItem[] {
  return groups
    .filter(group => group.length > 0)
    .flatMap((group, index) => (index === 0 ? group : [separator(), ...group]));
}

/**
 * The "Remove" item of one pill: a row or column field leaves its axis only, a value leaves Values.
 *
 * @param {object} chip The pill.
 * @param {MenuContext} ctx The menu context.
 * @returns {PivotMenuItem}
 */
function removeItem(chip: Parameters<typeof removeChip>[1], ctx: MenuContext): PivotMenuItem {
  const next = removeChip(ctx.config, chip);

  return {
    key: 'remove',
    name: ctx.labels.remove,
    callback: () => ctx.change({ rows: next.rows, columns: next.columns, values: next.values }),
  };
}

/**
 * The column menu entry of a source column: one "Pivot" submenu with "Add to Rows", "Add to Columns",
 * "Add to Values" (a submenu of the aggregations of the field, with "More"), and "Remove" when the
 * field is used. It has no filter item: the filter items of the grid are in the same menu.
 *
 * @param {string} field The field key of the column.
 * @param {MenuContext} ctx The menu context.
 * @returns {PivotMenuItem[]}
 */
export function sourceFieldItems(field: string, ctx: MenuContext): PivotMenuItem[] {
  const add = addToItems(field, { ...ctx, openFilter: undefined });
  const remove = isFieldUsed(ctx.config, field) ? [removeFieldItem(field, ctx)] : [];

  return [{ key: PIVOT_ENTRY_KEY, name: ctx.labels.pivot, submenu: { items: sections([add, remove]) } }];
}

/**
 * The items of a row or column field: "Filter <Field>…", "Remove" (from that axis only), "Subtotals"
 * (a submenu), and the "Group by" items of a date field.
 *
 * @param {AxisZone} zone The axis of the field.
 * @param {string} field The field key.
 * @param {MenuContext} ctx The menu context.
 * @returns {PivotMenuItem[]}
 */
function axisFieldItems(zone: AxisZone, field: string, ctx: MenuContext): PivotMenuItem[] {
  const filter: PivotMenuItem[] = ctx.openFilter
    ? [{
      key: 'filter',
      name: ctx.labels.filterField(fieldLabel(field, ctx.fields)),
      callback: () => ctx.openFilter?.(field),
    }]
    : [];

  return [
    ...filter,
    removeItem({ zone, field }, ctx),
    separator(),
    subtotalItems(field, ctx),
    ...groupByItems(field, ctx),
  ];
}

/**
 * The items of the value at `index`: the aggregations with "More", "Show values as" with every type,
 * base field, and base item, and "Remove". Empty for the implicit Count of records (no index).
 *
 * @param {number|undefined} index The index of the value in `config.values`.
 * @param {MenuContext} ctx The menu context.
 * @returns {PivotMenuItem[]}
 */
function valueItems(index: number | undefined, ctx: MenuContext): PivotMenuItem[] {
  if (index === undefined || !ctx.config.values[index]) {
    return [];
  }

  return [...aggregationItems(index, ctx), separator(), removeItem({ zone: 'values', index }, ctx)];
}

/**
 * One submenu per listed field of an axis, named after the field and keyed by its index on the axis
 * (`row_0`), never by the field key.
 *
 * @param {AxisZone} zone The axis.
 * @param {string[]} list The fields to list.
 * @param {MenuContext} ctx The menu context.
 * @returns {PivotMenuItem[]}
 */
function fieldSubmenus(zone: AxisZone, list: string[], ctx: MenuContext): PivotMenuItem[] {
  const keyBase = zone === 'rows' ? 'row' : 'column';

  return list.map(field => ({
    key: `${keyBase}_${ctx.config[zone].indexOf(field)}`,
    name: fieldLabel(field, ctx.fields),
    submenu: { items: axisFieldItems(zone, field, ctx) },
  }));
}

/**
 * The items of a header of the pivot view, by its role. The menu button is on the bottom header row
 * only, so every header below the column fields also lists the other column fields as submenus. A
 * column field header that heads one value keeps the items of the field at the top level and puts
 * the items of the value in a submenu named after the value, so the two "Remove" items never meet.
 *
 * @param {HeaderRole} role What the header stands for.
 * @param {MenuContext} ctx The menu context.
 * @returns {PivotMenuItem[]}
 */
export function pivotHeaderItems(role: HeaderRole, ctx: MenuContext): PivotMenuItem[] {
  const { config } = ctx;

  switch (role.kind) {
    case 'rowLabels':
      return fieldSubmenus('rows', config.rows, ctx);
    case 'columnFields':
      return fieldSubmenus('columns', role.fields.filter(field => config.columns.includes(field)), ctx);
    case 'columnField': {
      const items = valueItems(role.valueIndex, ctx);
      const valueSubmenu: PivotMenuItem[] = items.length > 0
        ? [{
          key: 'value',
          name: valueChipLabels(config.values, ctx.fields)[role.valueIndex as number] as string,
          submenu: { items },
        }]
        : [];

      return sections([
        config.columns.includes(role.field) ? axisFieldItems('columns', role.field, ctx) : [],
        valueSubmenu,
        fieldSubmenus('columns', config.columns.filter(field => field !== role.field), ctx),
      ]);
    }
    case 'value':
      return sections([valueItems(role.valueIndex, ctx), fieldSubmenus('columns', config.columns, ctx)]);
    default:
      return [];
  }
}

/**
 * Tells whether `pivotHeaderItems(role, ctx)` would list anything, without building the items: it
 * runs on every header render. A header without items gets no menu button.
 *
 * @param {HeaderRole} role What the header stands for.
 * @param {PivotConfig} config The pivot layout.
 * @returns {boolean}
 */
export function hasPivotHeaderItems(role: HeaderRole, config: PivotConfig): boolean {
  switch (role.kind) {
    case 'rowLabels':
      return config.rows.length > 0;
    case 'columnFields':
      return role.fields.some(field => config.columns.includes(field));
    case 'columnField':
    case 'value':
      return config.columns.length > 0 || (role.valueIndex !== undefined && !!config.values[role.valueIndex]);
    default:
      return false;
  }
}
