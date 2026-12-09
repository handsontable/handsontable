import { aggregationsForKind, regroupDate, sameValue } from '../../engine';
import type { Aggregation, DateUnit, FieldDescriptor, PivotConfig, ShowAs, ValueSpec } from '../../engine';

/**
 * A zone of a pivot UI. Filters live outside the config; the other three are config lists.
 */
export type Zone = 'filters' | 'rows' | 'columns' | 'values';
/**
 * A zone backed by a `PivotConfig` list.
 */
export type ConfigZone = 'rows' | 'columns' | 'values';
/**
 * Rows or Columns. A field sits in at most one of them.
 */
export type AxisZone = 'rows' | 'columns';
/**
 * A chip in a config zone. Value chips are addressed by index, since Values may hold a field more than once.
 */
export type ChipRef = { zone: AxisZone; field: string } | { zone: 'values'; index: number };
/**
 * Where a placed field comes from: the field list (or any menu), or a chip.
 */
export type FieldSource = { zone: 'list'; field: string } | ChipRef;
/**
 * Returns the units a date field with no grouping gets when it goes into Rows or Columns (wire it to
 * `controller.autoDateUnits`). Without it, adding a date never groups it.
 */
export type AutoDateUnits = (field: string) => DateUnit[];

/**
 * A number field with this many distinct values (inclusive) is a category: `defaultZone` puts it in
 * Columns. Mirrors the core's `inferDefaultConfig`.
 */
export const CATEGORY_DISTINCT_VALUES = { min: 2, max: 12 } as const;

/**
 * Returns the aggregations a field offers, in menu order (`aggregationsForKind`): every one for numbers
 * (and unknown fields); Latest (Max), Earliest (Min), and Number of days (Distinct Count) for dates;
 * Count and Distinct Count for text.
 */
export function aggregationsFor(field: FieldDescriptor | undefined): Aggregation[] {
  return aggregationsForKind(field?.kind ?? 'number');
}

/**
 * Returns the aggregation a field gets by default in Values: Sum for numbers, Latest (Max) for dates,
 * Count otherwise.
 */
export function defaultAggregation(field: FieldDescriptor | undefined): Aggregation {
  if (field?.kind === 'number') {
    return 'sum';
  }

  return field?.kind === 'date' ? 'max' : 'count';
}

/**
 * Tells whether the value (field + aggregation + "Show values as") is already in Values. Without
 * `showAs` it looks for the value without one ("No Calculation"). Values may repeat, so this only
 * informs; nothing is rejected for it.
 */
export function hasValue(config: PivotConfig, field: string, aggregation: Aggregation, showAs?: ShowAs): boolean {
  const value: ValueSpec = showAs ? { field, aggregation, showAs } : { field, aggregation };

  return config.values.some(v => sameValue(v, value));
}

/**
 * Tells whether a field is used in rows, columns, or values.
 */
export function isFieldUsed(config: PivotConfig, key: string): boolean {
  return config.rows.includes(key) || config.columns.includes(key) || config.values.some(v => v.field === key);
}

/**
 * Returns the field a chip or source stands for, or `undefined` for a value index that does not exist.
 */
export function sourceField(config: PivotConfig, source: FieldSource): string | undefined {
  return source.zone === 'values' ? config.values[source.index]?.field : source.field;
}

/**
 * Returns the list with `item` inserted at `index`, clamped to the list.
 */
function insertAt<T>(list: T[], index: number, item: T): T[] {
  const next = list.slice();

  next.splice(Math.max(0, Math.min(index, next.length)), 0, item);

  return next;
}

/**
 * Moves the item at `from` to the slot `to`, where `to` counts slots before the item is taken out.
 */
function reorder<T>(list: T[], from: number, to: number): T[] {
  const next = list.slice();
  const [item] = next.splice(from, 1);

  return insertAt(next, to > from ? to - 1 : to, item as T);
}

/**
 * Places a field in rows or columns at `index`, removing it from both lists first.
 */
function placeAxis(config: PivotConfig, key: string, zone: AxisZone, index: number): PivotConfig {
  const existing = config[zone].indexOf(key);
  const target = existing >= 0 && existing < index ? index - 1 : index;
  const next = { ...config, rows: config.rows.filter(r => r !== key), columns: config.columns.filter(c => c !== key) };

  next[zone] = insertAt(next[zone], target, key);

  return next;
}

/**
 * Groups a date field that just went into Rows or Columns, when it has no grouping yet: its place is
 * taken by the automatic units' fields, coarse to fine, the date field last (Excel's automatic date
 * grouping; spec `2026-11-12-pivot-date-grouping-design.md`). Anything else comes back as is.
 */
function autoGroup(
  config: PivotConfig, key: string, fields: FieldDescriptor[], autoUnits: AutoDateUnits | undefined,
): PivotConfig {
  const field = fields.find(f => f.key === key);

  if (!autoUnits || field?.kind !== 'date' || field.group || config.dateGroups?.[key]) {
    return config;
  }

  const units = autoUnits(key);

  return units.length > 0 ? regroupDate(config, key, units) : config;
}

/**
 * Returns the config after `source` is placed in `zone` at slot `index` (counted in the zone's current
 * list). A chip placed in its own zone is reordered. A chip placed in another zone moves there: into
 * Values with the field's default aggregation, out of Values without its aggregation. A field moved
 * to an axis leaves the other axis, and a field already on an axis is moved, never copied. Values may
 * repeat: a drop into Values that copies a value is accepted. A date field with no grouping that goes
 * into Rows or Columns from the list or Values is grouped by `autoUnits` at its slot.
 */
export function dropInto(
  config: PivotConfig,
  source: FieldSource,
  zone: ConfigZone,
  index: number,
  fields: FieldDescriptor[],
  autoUnits?: AutoDateUnits,
): PivotConfig {
  const key = sourceField(config, source);

  if (key === undefined) {
    return config;
  }

  if (source.zone === 'values' && zone === 'values') {
    return { ...config, values: reorder(config.values, source.index, index) };
  }

  if (zone !== 'values' && source.zone === zone) {
    const list = config[zone];

    return { ...config, [zone]: reorder(list, list.indexOf(key), index) };
  }

  if (zone === 'values') {
    const aggregation = defaultAggregation(fields.find(f => f.key === key));
    const next = source.zone === 'list' ? config : removeChip(config, source);

    return { ...next, values: insertAt(next.values, index, { field: key, aggregation }) };
  }

  const next = source.zone === 'values' ? removeChip(config, source) : config;
  const placed = placeAxis(next, key, zone, index);

  return source.zone === 'rows' || source.zone === 'columns' ? placed : autoGroup(placed, key, fields, autoUnits);
}

/**
 * True when a new copy of a field (a field list row or a raw header: `source.zone === 'list'`) is
 * dragged onto a zone that already holds it: Rows or Columns with that field, or Filters when the
 * field already has a filter (`filtered`). Values take copies, and a pill never counts (it reorders in
 * its own zone or moves). Hosts show such a zone as blocked and ignore a drop there.
 */
export function isDuplicateDrop(
  config: PivotConfig, source: FieldSource, zone: Zone, filtered: readonly string[],
): boolean {
  if (source.zone !== 'list') {
    return false;
  }

  if (zone === 'filters') {
    return filtered.includes(source.field);
  }

  return zone !== 'values' && config[zone].includes(source.field);
}

/**
 * The axis pills (by zone and index in `config`) that the change to `next` takes out of their zone,
 * besides the dragged chip itself: a field moved between Rows and Columns from the field list or a
 * header. Drag feedback marks them as leaving.
 */
export function leavingPills(
  config: PivotConfig, next: PivotConfig, source: FieldSource,
): { zone: AxisZone; index: number }[] {
  const out: { zone: AxisZone; index: number }[] = [];

  (['rows', 'columns'] as const).forEach((zone) => {
    config[zone].forEach((key, index) => {
      if (!next[zone].includes(key) && !(source.zone === zone && source.field === key)) {
        out.push({ zone, index });
      }
    });
  });

  return out;
}

/**
 * Where the pill that `dropInto(config, source, zone, index)` placed sits in `next` (its index in
 * `next[zone]`). Values may repeat, so a value is found by its slot, never by field.
 */
export function droppedAt(
  config: PivotConfig, source: FieldSource, zone: ConfigZone, index: number, next: PivotConfig,
): number {
  if (zone !== 'values') {
    return next[zone].indexOf(sourceField(config, source) as string);
  }

  const slot = source.zone === 'values' && index > source.index ? index - 1 : index;

  return Math.max(0, Math.min(slot, next.values.length - 1));
}

/**
 * Returns the config with the field appended to `zone`. Rows and Columns take the field off the other
 * axis; a field already in that zone is left where it is; a date with no grouping is grouped by
 * `autoUnits` (see `dropInto`). Values use `aggregation`, or the field's default, and accept a copy of
 * a value that is already there.
 */
export function addToZone(
  config: PivotConfig,
  key: string,
  zone: ConfigZone,
  fields: FieldDescriptor[],
  aggregation?: Aggregation,
  autoUnits?: AutoDateUnits,
): PivotConfig {
  if (zone === 'values') {
    const value = { field: key, aggregation: aggregation ?? defaultAggregation(fields.find(f => f.key === key)) };

    return { ...config, values: [...config.values, value] };
  }

  if (config[zone].includes(key)) {
    return config;
  }

  return dropInto(config, { zone: 'list', field: key }, zone, config[zone].length, fields, autoUnits);
}

/**
 * Returns the config without the chip.
 */
export function removeChip(config: PivotConfig, chip: ChipRef): PivotConfig {
  if (chip.zone === 'values') {
    return { ...config, values: config.values.filter((_, i) => i !== chip.index) };
  }

  return { ...config, [chip.zone]: config[chip.zone].filter(k => k !== chip.field) };
}

/**
 * Returns the config without the field in any zone.
 */
export function removeField(config: PivotConfig, key: string): PivotConfig {
  return {
    ...config,
    rows: config.rows.filter(r => r !== key),
    columns: config.columns.filter(c => c !== key),
    values: config.values.filter(v => v.field !== key),
  };
}

/**
 * Returns the config without any field of the grouped date `date` (its added fields and the date key
 * itself, in every zone) and without its grouping (`regroupDate(config, date, null)`, Ungroup): the
 * field list's date heading unchecked. A filter is not config: the controller keeps a filter on the
 * date as a raw filter, as Ungroup does.
 */
export function removeDate(config: PivotConfig, date: string): PivotConfig {
  return removeField(regroupDate(config, date, null), date);
}

/**
 * Returns the config with the aggregation of the value at `index` replaced; its "Show values as"
 * stays. A change that copies another value is accepted. A missing index or the same aggregation
 * returns the same config.
 */
export function setAggregation(config: PivotConfig, index: number, aggregation: Aggregation): PivotConfig {
  const value = config.values[index];

  if (!value || value.aggregation === aggregation) {
    return config;
  }

  return { ...config, values: config.values.map((v, i) => (i === index ? { ...v, aggregation } : v)) };
}

/**
 * Returns the config with the "Show values as" of the value at `index` replaced, or removed with
 * `null` ("No Calculation"). A missing index or the same `showAs` returns the same config; a change
 * that copies another value is accepted.
 */
export function setShowAs(config: PivotConfig, index: number, showAs: ShowAs | null): PivotConfig {
  const value = config.values[index];

  if (!value) {
    return config;
  }

  const { showAs: _current, ...rest } = value;
  const next: ValueSpec = showAs ? { ...rest, showAs } : rest;

  if (sameValue(value, next)) {
    return config;
  }

  return { ...config, values: config.values.map((v, i) => (i === index ? next : v)) };
}

/**
 * The default placement of a checked or dropped field: a number field with 2–12 distinct values goes
 * to Columns, any other number field to Values, everything else to Rows. `distinctCount` returns a
 * field's distinct value count (for example `key => controller.getColumnGroupCount([key])`).
 */
export function defaultZone(field: FieldDescriptor, distinctCount: (key: string) => number): ConfigZone {
  if (field.kind !== 'number') {
    return 'rows';
  }

  const count = distinctCount(field.key);

  return count >= CATEGORY_DISTINCT_VALUES.min && count <= CATEGORY_DISTINCT_VALUES.max ? 'columns' : 'values';
}

/**
 * Returns the config after the field is checked (or dropped on the panel). `zoneOf` picks where it goes
 * (Values use the field's default aggregation; without `zoneOf`, numbers go to Values and the rest to
 * Rows; a date with no grouping is grouped by `autoUnits`). A used field is left alone.
 */
export function checkField(
  config: PivotConfig,
  field: FieldDescriptor,
  zoneOf: (field: FieldDescriptor) => ConfigZone = f => (f.kind === 'number' ? 'values' : 'rows'),
  autoUnits?: AutoDateUnits,
): PivotConfig {
  if (isFieldUsed(config, field.key)) {
    return config;
  }

  return addToZone(config, field.key, zoneOf(field), [field], undefined, autoUnits);
}

/**
 * Why Rows and Columns cannot be swapped: `'empty'` (nothing in either), or `null` when they can.
 */
export type SwapBlock = 'empty' | null;

/**
 * Tells why `swapAxes` cannot run on `config`, or `null` when it can.
 */
export function swapAxesBlock(config: PivotConfig): SwapBlock {
  return config.rows.length === 0 && config.columns.length === 0 ? 'empty' : null;
}

/**
 * Tells whether Rows and Columns can be swapped (see `swapAxesBlock`).
 */
export function canSwapAxes(config: PivotConfig): boolean {
  return swapAxesBlock(config) === null;
}

/**
 * Returns the config with every Rows field moved to Columns and every Columns field moved to Rows,
 * each keeping its order. Values and the table sort stay (the core clears a value sort whose column
 * is gone). Both axes empty returns `config` itself. A second swap restores the layout.
 */
export function swapAxes(config: PivotConfig): PivotConfig {
  if (config.rows.length === 0 && config.columns.length === 0) {
    return config;
  }

  return { ...config, rows: config.columns.slice(), columns: config.rows.slice() };
}
