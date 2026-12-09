import { AGGREGATIONS, DATE_UNITS, SUBTOTAL_AGGREGATIONS, regroupDate, totalsOf } from '../../engine';
import type { Aggregation, DateUnit, FieldSubtotals, PivotConfig, PivotTotals } from '../../engine';
import { separator } from './menus';
import type { MenuContext, PivotMenuItem } from './menus';

/**
 * Emits the config's totals with `patch` merged over them, as one whole `totals` object.
 */
function emitTotals(ctx: MenuContext, patch: Partial<PivotTotals>): void {
  ctx.change({ totals: { ...totalsOf(ctx.config), ...patch } });
}

/**
 * A submenu of one totals setting: one item per choice, the current one checked.
 */
function choiceItem<K extends 'grandRow' | 'grandColumn' | 'subtotals'>(
  ctx: MenuContext,
  setting: K,
  key: string,
  name: string,
  choices: ReadonlyArray<[PivotTotals[K], string]>,
): PivotMenuItem {
  const current = totalsOf(ctx.config)[setting];
  const items = choices.map(([choice, label]): PivotMenuItem => ({
    key: `${key}_${choice}`,
    name: label,
    checked: current === choice,
    radio: true,
    callback: () => emitTotals(ctx, { [setting]: choice }),
  }));

  return { key, name, submenu: { items } };
}

/**
 * Items for the "More" (⋯) button of the toolbar and the sidebar: "Grand total row ▸"
 * (Off, Top, Bottom), "Grand total column ▸" (Off, Left, Right), "Subtotals ▸" (Off, Top of group,
 * Bottom of group), a separator, and the "Include filtered items in totals" check item. A submenu's
 * current pick is checked (the defaults without a `totals` key); the parents are not, since each
 * always has a pick. Every pick emits a whole `totals` object with that one setting changed.
 */
export function moreItems(ctx: MenuContext): PivotMenuItem[] {
  const { includeFiltered } = totalsOf(ctx.config);
  const { labels } = ctx;

  return [
    choiceItem(ctx, 'grandRow', 'grand_row', labels.grandTotalRow, [
      ['off', labels.off], ['top', labels.top], ['bottom', labels.bottom],
    ]),
    choiceItem(ctx, 'grandColumn', 'grand_column', labels.grandTotalColumn, [
      ['off', labels.off], ['start', labels.left], ['end', labels.right],
    ]),
    choiceItem(ctx, 'subtotals', 'subtotals', labels.subtotals, [
      ['off', labels.off], ['top', labels.topOfGroup], ['bottom', labels.bottomOfGroup],
    ]),
    separator(),
    {
      key: 'include_filtered',
      name: ctx.labels.includeFiltered,
      checked: includeFiltered,
      callback: () => emitTotals(ctx, { includeFiltered: !includeFiltered }),
    },
  ];
}

/**
 * Returns the custom list with `aggregation` toggled, in `AGGREGATIONS` order. Picking one while
 * Automatic or None is set starts a list with it alone; unchecking the last one gives `'none'`.
 */
function toggleSubtotal(current: FieldSubtotals, aggregation: Aggregation): FieldSubtotals {
  if (!Array.isArray(current)) {
    return [aggregation];
  }

  const next = current.includes(aggregation)
    ? current.filter(a => a !== aggregation)
    : [...current, aggregation];

  return next.length === 0 ? 'none' : AGGREGATIONS.filter(a => next.includes(a));
}

/**
 * The "Subtotals ▸" item of a Rows or Columns field (the field list chip, the header menu, the
 * toolbar pill): Automatic, None, a separator, and the custom functions in Excel's field-settings
 * order (`SUBTOTAL_AGGREGATIONS`, named for the field's kind). The current setting is checked; a
 * function toggles itself in the custom list. Automatic removes the field's override. The innermost
 * row field and the innermost column field have no groups, so their item is disabled ("Subtotals
 * (only for outer fields)"); a field outside Rows and Columns gets a disabled "Subtotals".
 */
export function subtotalItems(field: string, ctx: MenuContext): PivotMenuItem {
  const { config, fields } = ctx;
  const axis = [config.rows, config.columns].find(list => list.includes(field));

  if (!axis) {
    return { key: 'field_subtotals', name: ctx.labels.subtotals, disabled: true };
  }

  if (axis.at(-1) === field) {
    return { key: 'field_subtotals', name: ctx.labels.onlyOuterFields(ctx.labels.subtotals), disabled: true };
  }

  const totals = totalsOf(config);
  const current = totals.fieldSubtotals[field] ?? 'auto';
  const set = (next: FieldSubtotals): void => {
    const { [field]: _previous, ...others } = totals.fieldSubtotals;

    emitTotals(ctx, { fieldSubtotals: next === 'auto' ? others : { ...others, [field]: next } });
  };
  const kind = fields.find(f => f.key === field)?.kind;
  const functions = SUBTOTAL_AGGREGATIONS.map((aggregation): PivotMenuItem => ({
    key: `field_subtotal_${aggregation}`,
    name: ctx.labels.aggregation(aggregation, kind),
    checked: Array.isArray(current) && current.includes(aggregation),
    callback: () => set(toggleSubtotal(current, aggregation)),
  }));

  return {
    key: 'field_subtotals',
    name: ctx.labels.subtotals,
    disabled: false,
    submenu: {
      items: [
        {
          key: 'field_subtotals_auto',
          name: ctx.labels.automatic,
          checked: current === 'auto',
          callback: () => set('auto'),
        },
        {
          key: 'field_subtotals_none',
          name: ctx.labels.none,
          checked: current === 'none',
          callback: () => set('none'),
        },
        separator(),
        ...functions,
      ],
    },
  };
}

/**
 * Returns the date field a Rows, Columns, or Values field stands for: the field itself for a date
 * (grouped or not), the date of a field date grouping added (Years, Quarters), else `null`.
 */
export function dateFieldOf(field: string, ctx: Pick<MenuContext, 'fields'>): string | null {
  const descriptor = ctx.fields.find(f => f.key === field);

  if (descriptor?.group) {
    return descriptor.group.field;
  }

  return descriptor?.kind === 'date' ? field : null;
}

/**
 * The date grouping items of a date field and its added fields, under "Subtotals ▸" in the Rows and
 * Columns pill label menus and the header menu's field submenu (spec
 * `2026-11-12-pivot-date-grouping-design.md`, "Group by"): a separator, the disabled "Group by"
 * heading, one check item per unit (`group_<unit>`: Years, Quarters, Months, Days; the grouped ones
 * checked), and "Ungroup" (`ungroup`, disabled while nothing is grouped). A unit toggles itself;
 * unchecking the last one is Ungroup. Each pick emits the whole regrouped config (`regroupDate`): a new
 * unit with no placed field of its date goes to the zone `field` sits in. Empty for any other field.
 */
export function groupByItems(field: string, ctx: MenuContext): PivotMenuItem[] {
  const date = dateFieldOf(field, ctx);

  if (date === null) {
    return [];
  }

  const { config } = ctx;
  const units = config.dateGroups?.[date] ?? [];
  const zone = (['columns', 'rows'] as const).find(name => config[name].includes(field));
  const emit = (next: PivotConfig) => ctx.change({
    rows: next.rows,
    columns: next.columns,
    values: next.values,
    totals: totalsOf(next),
    dateGroups: next.dateGroups ?? {},
  });
  const toggle = (unit: DateUnit): DateUnit[] => (
    units.includes(unit) ? units.filter(u => u !== unit) : [...units, unit]
  );

  return [
    separator(),
    { key: 'group_by', name: ctx.labels.groupBy, disabled: true },
    ...DATE_UNITS.map((unit): PivotMenuItem => ({
      key: `group_${unit}`,
      name: ctx.labels.dateUnit(unit),
      checked: units.includes(unit),
      callback: () => emit(regroupDate(config, date, toggle(unit), zone)),
    })),
    {
      key: 'ungroup',
      name: ctx.labels.ungroup,
      disabled: units.length === 0,
      callback: () => emit(regroupDate(config, date, null)),
    },
  ];
}
