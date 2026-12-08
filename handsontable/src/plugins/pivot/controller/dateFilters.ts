import { fieldLabel, readField, toLabelKey, type FieldDescriptor } from '../engine';
import type { RawFieldFilter } from './controller';

/**
 * The by-value filters set on the fields of one grouped date (Years, Quarters, Order date). They all
 * address the date's one raw column, so the raw filter keeps the dates every field keeps; this state
 * remembers each field's own labels, so each field reads its filter back and changes it alone.
 */
export interface DateFilterState {
  /**
   * The raw values the raw filter keeps (what was last set); the state is stale once the raw filter
   * holds anything else (a filter set in Handsontable's own menu).
   */
  values: unknown[];
  /**
   * The kept labels per field key of the date.
   */
  keeps: Record<string, string[]>;
  /**
   * Raw values a filter on the date column kept before any field filter (or that a field filter left
   * behind when its unit went away), or `null` for none.
   */
  base: unknown[] | null;
}

/**
 * Maps a blank cell value (`null` or `undefined`) to `''`, and keeps any other value.
 *
 * @param {unknown} value The raw cell value.
 * @returns {unknown}
 */
function rawKey(value: unknown): unknown {
  return value === null || value === undefined ? '' : value;
}

/**
 * Tells whether a state still describes the raw filter's values (same set of values).
 */
export function isCurrent(
  state: DateFilterState | undefined,
  values: readonly unknown[] | null,
): state is DateFilterState {
  if (!state || values === null) {
    return false;
  }

  const own = new Set(state.values);

  return own.size === new Set(values).size && values.every(value => own.has(value));
}

/**
 * Returns the label that `field` gives to a raw date value.
 *
 * @param {FieldDescriptor} field The field (a grouped date unit, or the date field).
 * @param {unknown} value The raw date value.
 * @returns {string}
 */
function labelOf(field: FieldDescriptor, value: unknown): string {
  const group = field.group;
  const key = group ? readField({ [group.field]: value }, field) : value;

  return fieldLabel(field, toLabelKey(key));
}

/**
 * Returns the raw values of `column` (the date column's cells) that pass `base` and every field's kept
 * labels, each once, blanks as `''`; `null` when nothing constrains them (no filter).
 */
export function keptValues(
  column: readonly unknown[],
  keeps: Record<string, string[]>,
  base: readonly unknown[] | null,
  fields: readonly FieldDescriptor[],
): unknown[] | null {
  const checks = Object.entries(keeps).map(([key, labels]) => ({
    field: fields.find(f => f.key === key),
    labels: new Set(labels),
  }));

  if (base === null && checks.length === 0) {
    return null;
  }

  const allowed = base === null ? null : new Set(base);
  const kept = new Set<unknown>();

  for (const cell of column) {
    const value = rawKey(cell);

    if ((allowed === null || allowed.has(value))
      && checks.every(({ field, labels }) => field !== undefined && labels.has(labelOf(field, value)))) {
      kept.add(value);
    }
  }

  return [...kept];
}

/**
 * Carries a date's field filters over a grouping change: each field's labels follow its unit to the
 * unit's new key (`renames`, from `dateKeyRenames`: the date key may now stand for another unit, and
 * an added key may become the date key); a field whose unit goes away takes its filter with it.
 */
export function regroupState(
  state: DateFilterState,
  renames: ReadonlyMap<string, string | null>,
): Record<string, string[]> {
  const keeps: Record<string, string[]> = {};

  for (const [key, labels] of Object.entries(state.keeps)) {
    const to = renames.has(key) ? renames.get(key) as string | null : key;

    if (to !== null) {
      keeps[to] = labels;
    }
  }

  return keeps;
}

/**
 * The by-value part of a column's raw filter: its values alone, or the by-value list kept next to
 * other conditions; `null` for none.
 */
export function rawValuePart(raw: RawFieldFilter | null): unknown[] | null {
  if (raw === null) {
    return null;
  }

  return raw.kind === 'values' ? raw.values : raw.values ?? null;
}
