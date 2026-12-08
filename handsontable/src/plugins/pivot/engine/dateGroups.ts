import {
  beforeDateLabel, DATE_UNITS, dateUnit, dateUnitLabel, earliestDate, groupedLabel, type DateUnit
} from './dateUnits';
import { BLANK, compareLabelKeys, displayLabel, type LabelKey } from './labels';
import type { FieldDescriptor, FieldKind, SourceRow } from './types';

/**
 * Returns the key of the field a date grouping adds for `unit`: `orderDate#years`.
 */
export function groupedKey(field: string, unit: DateUnit): string {
  return `${field}#${unit}`;
}

/**
 * Tells whether a field is one a date grouping added (Years, Quarters, …), not the date field itself.
 */
export function isAddedField(field: FieldDescriptor | undefined): boolean {
  return field?.group !== undefined && field.group.field !== field.key;
}

/**
 * Checks untrusted date groups against the fields: drops entries for unknown or non-date fields and
 * unknown units, sorts and dedupes the units (coarse to fine), and drops empty entries. Returns
 * `undefined` when nothing is left.
 */
export function normalizeDateGroups(
  input: unknown, fields: readonly FieldDescriptor[]
): Record<string, DateUnit[]> | undefined {
  if (typeof input !== 'object' || input === null) {
    return undefined;
  }

  const result: Record<string, DateUnit[]> = {};

  for (const [key, units] of Object.entries(input as Record<string, unknown>)) {
    const field = fields.find(f => f.key === key);

    if (!field || field.kind !== 'date' || isAddedField(field) || !Array.isArray(units)) {
      continue;
    }

    const kept = DATE_UNITS.filter(unit => units.includes(unit));

    if (kept.length > 0) {
      result[key] = kept;
    }
  }

  return Object.keys(result).length > 0 ? result : undefined;
}

/**
 * Returns the field list with date grouping applied: each grouped date field reads its finest unit
 * (`group`, kind stays `date`) and is named after it (`Months (Order date)`, its own label kept in
 * `group.dateLabel`), and comes after one added text field per coarser unit, coarse to fine, so the
 * list reads from the longest period to the shortest,
 * named after its date as newer Excel does (`{ key: 'orderDate#years', label: 'Years (Order date)',
 * kind: 'string', group }`). With `rows` (every source row, filtered or not, or a lookup of a date's
 * earliest time in them), each group gets the label of its blank dates (`group.blank`, `<` and the
 * earliest date); without, a group keeps the one it has.
 * Idempotent: added fields and groups already in `fields` are rebuilt from `dateGroups`.
 */
export function groupFields(
  fields: readonly FieldDescriptor[],
  dateGroups: Record<string, DateUnit[]> | undefined,
  locale?: string,
  rows?: readonly SourceRow[] | ((dateKey: string) => number | null),
): FieldDescriptor[] {
  const hasGroups = dateGroups !== undefined && Object.keys(dateGroups).length > 0;

  if (!hasGroups && fields.every(f => f.group === undefined)) {
    return fields as FieldDescriptor[];
  }

  const result: FieldDescriptor[] = [];

  for (const field of fields) {
    if (isAddedField(field)) {
      continue;
    }

    const { group: previous, ...grouped } = field;
    const base = previous?.dateLabel === undefined ? grouped : { ...grouped, label: previous.dateLabel };
    const units = base.kind === 'date' ? dateGroups?.[base.key] : undefined;

    if (!units || units.length === 0) {
      result.push(base);
      continue;
    }

    let first: number | null = null;

    if (rows !== undefined) {
      first = typeof rows === 'function' ? rows(base.key) : earliestDate(rows, base.key);
    }

    let blank = previous?.blank;

    if (rows) {
      blank = first === null ? undefined : beforeDateLabel(first, locale);
    }

    const extras = { ...(locale ? { locale } : {}), ...(blank ? { blank } : {}) };

    const finest = units[units.length - 1] as DateUnit;

    for (const unit of units.slice(0, -1)) {
      result.push({
        key: groupedKey(base.key, unit),
        label: groupedLabel(unit, base.label),
        kind: 'string',
        group: { field: base.key, unit, ...extras },
      });
    }

    result.push({
      ...base,
      label: groupedLabel(finest, base.label),
      group: { field: base.key, unit: finest, ...extras, dateLabel: base.label },
    });
  }

  return result;
}

/**
 * Returns the date field's own label for a field that reads raw dates (a value on it: `Latest Order
 * date`): `group.dateLabel` of a grouped date field, else `label`.
 */
export function dateLabelOf(field: FieldDescriptor): string {
  return field.group?.dateLabel ?? field.label;
}

/**
 * Reads the value a row, column, or filter groups `row` by: the unit key of a grouped date field
 * (`dateUnit`, `null` for a blank or unreadable date), else the raw cell.
 */
export function readField(row: SourceRow, field: FieldDescriptor): unknown {
  const group = field.group;

  return group ? dateUnit(row[group.field], group.unit) : row[field.key];
}

/**
 * Returns the reader of a field key for grouping (`readField`); an unknown field reads the raw cell.
 */
export function fieldReader(field: FieldDescriptor | undefined, key: string): (row: SourceRow) => unknown {
  const group = field?.group;

  if (!group) {
    return row => row[key];
  }

  const { field: source, unit } = group;

  return row => dateUnit(row[source], unit);
}

/**
 * Returns the reader of a value field: an added field reads its unit (so Count and Distinct Count of
 * Years work), anything else the raw cell (a grouped date field in Values reads raw dates).
 */
export function valueReader(field: FieldDescriptor | undefined, key: string): (row: SourceRow) => unknown {
  return isAddedField(field) ? fieldReader(field, key) : row => row[key];
}

/**
 * Returns the label of a grouping key of `field`: the unit label of a grouped date (`Qtr1`, `Jan`; its
 * blank dates `group.blank`, `<1/3/2022`), else `displayLabel`.
 */
export function fieldLabel(field: FieldDescriptor | undefined, key: LabelKey): string {
  const group = field?.group;

  if (group && key === BLANK && group.blank) {
    return group.blank;
  }

  return group && key !== BLANK && typeof key === 'number' ? dateUnitLabel(
    group.unit, key, group.locale
  ) : displayLabel(key);
}

/**
 * Returns the kind a field's grouping keys compare as: numbers for a grouped date (chronological,
 * whatever the label), the field's own kind otherwise.
 */
export function keyKind(field: FieldDescriptor | undefined): FieldKind {
  return field?.group ? 'number' : field?.kind ?? 'string';
}

/**
 * Returns the comparator of a field's grouping keys in label order (A–Z): `compareLabelKeys` by
 * `keyKind`, with `BLANK` last, except the blank dates of a grouped date field, which come first (they
 * are the dates before the earliest one, `<1/3/2022`, as in newer Excel).
 */
export function compareFieldKeys(field: FieldDescriptor | undefined): (a: LabelKey, b: LabelKey) => number {
  const kind = keyKind(field);

  if (!field?.group) {
    return (a, b) => compareLabelKeys(a, b, kind);
  }

  return (a, b) => {
    if (a === BLANK || b === BLANK) {
      if (a === b) {
        return 0;
      }

      return a === BLANK ? -1 : 1;
    }

    return compareLabelKeys(a, b, kind);
  };
}
