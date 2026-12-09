import { KEY as SEPARATOR } from '../../../../utils/menu/predefinedItems/separator';
import type { MenuItemConfig } from '../../../../utils/menu/types';
import { BLANK, MAIN_AGGREGATIONS, SHOW_AS_TYPES, dateLabelOf } from '../../engine';
import type {
  Aggregation, BaseItem, FieldDescriptor, FieldItem, LabelKey, PivotConfig, ShowAs,
} from '../../engine';
import { addToZone, aggregationsFor, dropInto, removeField, setAggregation, setShowAs } from './actions';
import type { AutoDateUnits, AxisZone, ChipRef, ConfigZone } from './actions';
import { fieldLabel } from './labels';
import type { PivotLabels } from './labels';

/**
 * One row of a pivot menu, in the shape the menu library takes (`MenuItemConfig`): a command
 * (`callback`), a submenu anchor (`submenu.items`), or a separator (`separator()`). The builders set
 * plain values only, so the items can be read and run without a menu.
 */
export interface PivotMenuItem extends MenuItemConfig {
  /**
   * The item's key, unique among its siblings. A separator has none.
   */
  key?: string;
  name: string;
  disabled?: boolean;
  checked?: boolean;
  /**
   * Marks a checked item as one choice of a set, so it is announced as a radio item.
   */
  radio?: boolean;
  callback?: () => void;
  submenu?: { items: PivotMenuItem[] };
}

/**
 * What the menu builders read and call. One context serves the toolbar, the field list (draft or
 * live), and the header menu. Callbacks without a target (`openFilter`, …) are bound by the caller,
 * for example to the anchor element of the opened menu.
 */
export interface MenuContext {
  config: PivotConfig;
  fields: FieldDescriptor[];
  /**
   * The translated labels (`PivotUiContext#labels`).
   */
  labels: PivotLabels;
  /**
   * Receives the changed config keys – pass it to `applyChange`, or merge it into a draft. Field
   * changes carry `rows`, `columns`, and `values`; totals changes carry a whole `totals` object
   * (merged over `totalsOf(config)`), so a shallow merge into a draft is enough.
   */
  change(partial: Partial<PivotConfig>): void;
  /**
   * Opens the filter UI for a field. Without it, no "Filter <Field>…" item is offered.
   */
  openFilter?(field: string): void;
  clearAllFilters?(): void;
  /**
   * Returns up to `limit` values of a field as grouping keys with labels, and the full count – the
   * base items of "Show values as" (wire it to `controller.getFieldItems(field, limit)`). Without it,
   * a base item list offers only "(previous)" and "(next)".
   */
  fieldItems?(field: string, limit: number): { items: FieldItem[]; total: number };
  /**
   * The units a date field with no grouping gets when a menu adds it to Rows or Columns (wire it to
   * `controller.autoDateUnits`). Without it, a date is added ungrouped.
   */
  autoDateUnits?: AutoDateUnits;
}

/**
 * How many values a "Show values as" base item list shows before "… N more".
 */
export const BASE_ITEM_LIMIT = 50;

/**
 * Returns a separator item.
 */
export function separator(): PivotMenuItem {
  return { name: SEPARATOR };
}

/**
 * Tells whether an item is a separator.
 */
export function isSeparator(item: PivotMenuItem): boolean {
  return item.name === SEPARATOR;
}

/**
 * Passes the changed lists of `next` to the context's `change`.
 */
function emit(ctx: MenuContext, next: PivotConfig): void {
  // An add that groups a date (`addToZone`) also changes the date groups.
  const groups = next.dateGroups !== ctx.config.dateGroups && next.dateGroups ? { dateGroups: next.dateGroups } : {};

  ctx.change({ rows: next.rows, columns: next.columns, values: next.values, ...groups });
}

/**
 * Items for the Rows or Columns [+] menu: every field not already in that zone. A field on the other
 * axis is moved.
 */
export function axisAddItems(zone: AxisZone, ctx: MenuContext): PivotMenuItem[] {
  const { config, fields } = ctx;

  return fields.filter(f => !config[zone].includes(f.key)).map(f => ({
    key: f.key,
    name: f.label,
    callback: () => emit(ctx, addToZone(config, f.key, zone, fields, undefined, ctx.autoDateUnits)),
  }));
}

/**
 * Splits `aggregations` into the main list and "More ▸" (hidden when empty), each item built by `build`.
 */
function withMore(
  aggregations: Aggregation[], labels: PivotLabels, build: (aggregation: Aggregation) => PivotMenuItem,
): PivotMenuItem[] {
  const main = aggregations.filter(a => MAIN_AGGREGATIONS.includes(a)).map(build);
  const more = aggregations.filter(a => !MAIN_AGGREGATIONS.includes(a)).map(build);

  if (more.length === 0) {
    return main;
  }

  return [
    ...main,
    { key: 'agg_more', name: labels.more, checked: more.some(i => i.checked), submenu: { items: more } },
  ];
}

/**
 * The aggregation submenu for adding `field` to Values: the main aggregations and "More ▸". Every
 * pick adds a value; one that is there already gets a copy (values may repeat).
 */
function addValueSubmenu(field: FieldDescriptor | undefined, key: string, ctx: MenuContext): PivotMenuItem[] {
  return withMore(aggregationsFor(field), ctx.labels, aggregation => ({
    key: `agg_${aggregation}`,
    name: ctx.labels.aggregation(aggregation, field?.kind),
    checked: false,
    disabled: false,
    callback: () => emit(ctx, addToZone(ctx.config, key, 'values', ctx.fields, aggregation)),
  }));
}

/**
 * Items for the Values [+] menu: field ▸ the main aggregations and "More ▸" (no "Show values as": the
 * value does not exist yet). A grouped date keeps its own name (`Order date`, not `Months (Order date)`):
 * a value on it reads raw dates.
 */
export function valueAddItems(ctx: MenuContext): PivotMenuItem[] {
  return ctx.fields.map(f => ({
    key: f.key, name: dateLabelOf(f), submenu: { items: addValueSubmenu(f, f.key, ctx) },
  }));
}

/**
 * The "Clear all filters" item.
 */
export function clearAllFiltersItem(ctx: MenuContext): PivotMenuItem {
  return {
    key: 'clear_all_filters', name: ctx.labels.clearAllFilters, callback: () => ctx.clearAllFilters?.(),
  };
}

/**
 * Items for the Filters [+] menu: every field (opens its filter), plus "Clear all filters" while any
 * filter is active.
 */
export function filterAddItems(ctx: MenuContext, hasFilters: boolean): PivotMenuItem[] {
  const items: PivotMenuItem[] = ctx.fields.map(f => ({
    key: f.key, name: f.label, callback: () => ctx.openFilter?.(f.key),
  }));

  return hasFilters ? [...items, separator(), clearAllFiltersItem(ctx)] : items;
}

/**
 * The "Filter <Field>…" item, or nothing when the context cannot open a filter.
 */
function filterFieldItems(field: string, ctx: MenuContext): PivotMenuItem[] {
  if (!ctx.openFilter) {
    return [];
  }

  return [{
    key: 'filter',
    name: ctx.labels.filterField(fieldLabel(field, ctx.fields)),
    callback: () => ctx.openFilter?.(field),
  }];
}

/**
 * The aggregation menu of the value at `index` (a Values pill's label, the toolbar's value chip, the
 * header menu's value header): the main aggregations the field allows, "More ▸" (hidden when empty),
 * a separator, and "Show values as ▸" (`showAsItems`). The current aggregation is checked (and "More ▸"
 * when it is one of those, "Show values as ▸" while one is set); the others stay enabled, a pick that
 * copies another value included. A pick keeps the "Show values as". Empty for a missing index.
 */
export function aggregationItems(index: number, ctx: MenuContext): PivotMenuItem[] {
  const { config, fields } = ctx;
  const value = config.values[index];

  if (!value) {
    return [];
  }

  const field = fields.find(f => f.key === value.field);
  const aggregations = withMore(aggregationsFor(field), ctx.labels, (aggregation) => {
    const current = value.aggregation === aggregation;

    return {
      key: `agg_${aggregation}`,
      name: ctx.labels.aggregation(aggregation, field?.kind),
      checked: current,
      disabled: false,
      callback: () => emit(ctx, setAggregation(config, index, aggregation)),
    };
  });

  return [
    ...aggregations,
    separator(),
    {
      key: 'show_as',
      name: ctx.labels.showValuesAs,
      checked: value.showAs !== undefined,
      submenu: { items: showAsItems(index, ctx) },
    },
  ];
}

type ShowAsType = ShowAs['type'];

/**
 * The types without a base field, listed before the separator ("% of Parent Total ▸" closes that group).
 */
const TOTAL_TYPES = new Set<ShowAsType>([
  'percentOfGrandTotal', 'percentOfColumnTotal', 'percentOfRowTotal', 'percentOfParentRowTotal',
  'percentOfParentColumnTotal',
]);
/**
 * The types that also need a base item.
 */
const ITEM_TYPES = new Set<ShowAsType>(['percentOf', 'differenceFrom', 'percentDifferenceFrom']);

/**
 * Returns the text a base item key is compared by.
 */
function keyLabel(key: LabelKey): string {
  return key === BLANK ? '(blank)' : String(key);
}

/**
 * Tells whether two base items pick the same entry of a list. Values compare by label: the lists offer
 * each label once, and a column base field matches by label anyway.
 */
function sameItem(a: BaseItem, b: BaseItem): boolean {
  return a.kind === b.kind && (a.kind !== 'value' || keyLabel(a.key) === keyLabel((b as { key: LabelKey }).key));
}

/**
 * The "Show values as" menu of the value at `index`: "No Calculation", the five total types,
 * "% of Parent Total ▸ <base field>", a separator, then "% Of", "Difference From", "% Difference From"
 * (each `▸ <base field> ▸ (previous) / (next) / <values>`), and "Running Total In", "% Running Total
 * In", and the two ranks (each `▸ <base field>`). Base fields are the row fields, then the column
 * fields; with none, those items are disabled with "(needs a row or column field)". Values come from
 * `ctx.fieldItems` (up to `BASE_ITEM_LIMIT`, then a disabled "… N more"). The current choice is checked
 * at every level; a pick that copies another value is allowed. Empty for a missing index.
 */
export function showAsItems(index: number, ctx: MenuContext): PivotMenuItem[] {
  const value = ctx.config.values[index];

  if (!value) {
    return [];
  }

  const { labels } = ctx;
  const pick = (showAs: ShowAs | null): PickState => pickState(index, ctx, value.showAs, showAs);
  const items: PivotMenuItem[] = [{ key: 'show_as_none', name: labels.noCalculation, ...pick(null) }];

  SHOW_AS_TYPES.forEach((type) => {
    if (TOTAL_TYPES.has(type)) {
      items.push({ key: `show_as_${type}`, name: labels.showAs(type), ...pick({ type } as ShowAs) });

      return;
    }

    items.push(baseTypeItem(type, ctx, pick));

    if (type === 'percentOfParentTotal') {
      items.push(separator());
    }
  });

  return items;
}

/**
 * The state of a "Show values as" pick: whether it is the current one, and what it does.
 */
type PickState = Pick<PivotMenuItem, 'checked' | 'disabled' | 'callback'>;

/**
 * Tells whether `showAs` is the value's current calculation: the same type, base field, and base item.
 */
function isCurrentShowAs(current: ShowAs | undefined, showAs: ShowAs): boolean {
  if (current?.type !== showAs.type) {
    return false;
  }

  if (('field' in showAs ? showAs.field : null) !== ('field' in current ? current.field : null)) {
    return false;
  }

  return !('item' in showAs) || ('item' in current && sameItem(current.item, showAs.item));
}

/**
 * Builds the state of the pick that sets `showAs` (`null`: "No Calculation") on the value at `index`.
 */
function pickState(
  index: number, ctx: MenuContext, current: ShowAs | undefined, showAs: ShowAs | null,
): PickState {
  const next = setShowAs(ctx.config, index, showAs);
  const checked = showAs === null ? current === undefined : isCurrentShowAs(current, showAs);

  return { checked, disabled: false, callback: () => emit(ctx, next) };
}

/**
 * The base item list of a type on a base field: "(previous)", "(next)", a separator, the field's
 * values (up to `BASE_ITEM_LIMIT`), and a disabled "… N more" when the list is cut.
 */
function baseItemList(
  type: ShowAsType, field: string, ctx: MenuContext, pick: (showAs: ShowAs) => PickState,
): PivotMenuItem[] {
  const { labels } = ctx;
  const make = (key: string, name: string, item: BaseItem): PivotMenuItem => ({
    key, name, ...pick({ type, field, item } as ShowAs),
  });
  const { items, total } = ctx.fieldItems?.(field, BASE_ITEM_LIMIT) ?? { items: [], total: 0 };
  const list = [
    make('item_previous', labels.previous, { kind: 'previous' }),
    make('item_next', labels.next, { kind: 'next' }),
  ];

  if (items.length > 0) {
    list.push(
      separator(),
      ...items.map((entry, i) => make(`item_${i}`, entry.label, { kind: 'value', key: entry.key })),
    );
  }

  if (total > items.length) {
    list.push({ key: 'item_more', name: labels.moreValues(total - items.length), disabled: true });
  }

  return list;
}

/**
 * The item of a type that needs a base field: a submenu of the row fields, then the column fields
 * (each with a base item list for the types that need one), or a disabled item while there is none.
 */
function baseTypeItem(
  type: ShowAsType, ctx: MenuContext, pick: (showAs: ShowAs) => PickState,
): PivotMenuItem {
  const { config, fields, labels } = ctx;
  const name = labels.showAs(type);
  const baseFields = [...config.rows, ...config.columns];

  if (baseFields.length === 0) {
    return { key: `show_as_${type}`, name: labels.needsBaseField(name), disabled: true };
  }

  const items = baseFields.map((field): PivotMenuItem => {
    const base = { key: `base_${field}`, name: fieldLabel(field, fields) };

    if (ITEM_TYPES.has(type)) {
      const list = baseItemList(type, field, ctx, pick);

      return { ...base, checked: list.some(i => i.checked), submenu: { items: list } };
    }

    return { ...base, ...pick({ type, field } as ShowAs) };
  });

  return { key: `show_as_${type}`, name, checked: items.some(i => i.checked), submenu: { items } };
}

/**
 * Items for one field's "Add to" menu (the field list's Enter menu, the header menu's data view):
 * "Add to Rows", "Add to Columns", "Add to Values ▸", and "Filter <Field>…" when the context can
 * open a filter. A zone that already holds the field is disabled.
 */
export function addToItems(field: string, ctx: MenuContext): PivotMenuItem[] {
  const { config, fields } = ctx;
  const axis = (zone: AxisZone): PivotMenuItem => ({
    key: `add_to_${zone}`,
    name: ctx.labels.addTo(zone),
    disabled: config[zone].includes(field),
    callback: () => emit(ctx, addToZone(config, field, zone, fields, undefined, ctx.autoDateUnits)),
  });

  return [
    axis('rows'),
    axis('columns'),
    {
      key: 'add_to_values',
      name: ctx.labels.addTo('values'),
      submenu: { items: addValueSubmenu(fields.find(f => f.key === field), field, ctx) },
    },
    ...filterFieldItems(field, ctx),
  ];
}

/**
 * The "Remove" item that takes a field out of every zone.
 */
export function removeFieldItem(field: string, ctx: MenuContext): PivotMenuItem {
  return { key: 'remove', name: ctx.labels.remove, callback: () => emit(ctx, removeField(ctx.config, field)) };
}

/**
 * The zones a pill can move between.
 */
const MOVE_ZONES: readonly ConfigZone[] = ['rows', 'columns', 'values'];

/**
 * Items that move a pill without a drag (WCAG 2.5.7), in Excel's order: "Move up", "Move down",
 * "Move to beginning", "Move to end" within the pill's zone, then "Move to <zone>" for each other
 * zone, which appends the field there. Each does what the same drop does (`dropInto`): a field moved
 * into Values gets its default aggregation, and a value moved to an axis loses its aggregation. An
 * item that would change nothing is disabled.
 */
export function moveItems(chip: ChipRef, ctx: MenuContext): PivotMenuItem[] {
  const { config, fields, labels } = ctx;
  const list: readonly unknown[] = config[chip.zone];
  const index = chip.zone === 'values' ? chip.index : config[chip.zone].indexOf(chip.field);
  const last = list.length - 1;
  const move = (zone: ConfigZone, slot: number) => (): void => {
    emit(ctx, dropInto(config, chip, zone, slot, fields, ctx.autoDateUnits));
  };
  // `dropInto` counts slots before the pill is taken out, so one place down is two slots on.
  const within = (key: string, name: string, slot: number, disabled: boolean): PivotMenuItem => ({
    key, name, disabled, callback: move(chip.zone, slot),
  });

  return [
    within('move_up', labels.moveUp, index - 1, index <= 0),
    within('move_down', labels.moveDown, index + 2, index >= last),
    within('move_to_beginning', labels.moveToBeginning, 0, index <= 0),
    within('move_to_end', labels.moveToEnd, list.length, index >= last),
    separator(),
    ...MOVE_ZONES.filter(zone => zone !== chip.zone).map((zone): PivotMenuItem => ({
      key: `move_to_${zone}`,
      name: labels.moveTo(zone),
      callback: move(zone, config[zone].length),
    })),
  ];
}

/**
 * The "Move" item of a pill menu: `moveItems` as a submenu.
 */
export function moveSubmenu(chip: ChipRef, ctx: MenuContext): PivotMenuItem {
  return { key: 'move', name: ctx.labels.move, submenu: { items: moveItems(chip, ctx) } };
}
