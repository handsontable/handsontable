import { compareFieldKeys, fieldLabel, fieldReader } from './dateGroups';
import { toLabelKey, type LabelKey } from './labels';
import type { FieldDescriptor, SourceRow } from './types';

/**
 * Sorts keys in display order for `field` and returns their display labels, each label once (a number
 * and a numeric string share a label, so they share an entry).
 */
function sortedLabels(keys: Iterable<LabelKey>, field: FieldDescriptor): string[] {
  const sorted = [...keys].sort(compareFieldKeys(field));

  return [...new Set(sorted.map(key => fieldLabel(field, key)))];
}

/**
 * Returns the distinct grouping keys of `field` (a descriptor, or a key read as a raw cell) in `rows`,
 * compared as the engine groups them; a grouped date field gives its unit keys.
 */
export function fieldLabelKeys(rows: readonly SourceRow[], field: FieldDescriptor | string): Set<LabelKey> {
  const keys = new Set<LabelKey>();
  const read = typeof field === 'string' ? fieldReader(undefined, field) : fieldReader(field, field.key);

  for (const row of rows) {
    keys.add(toLabelKey(read(row)));
  }

  return keys;
}

/**
 * Returns the distinct display labels of `field` in `rows`, in the order the engine shows them
 * (numbers numerically, dates chronologically, date units by key, text A–Z, `(blank)` last; a grouped
 * date's blank dates first, `<1/3/2022`).
 */
export function fieldValueLabels(rows: readonly SourceRow[], field: FieldDescriptor): string[] {
  return sortedLabels(fieldLabelKeys(rows, field), field);
}

/**
 * One value of a field as a menu lists it: the grouping key (the engine's, so `2023` stays a number)
 * and its display label.
 */
export interface FieldItem {
  key: LabelKey;
  label: string;
}

/**
 * Returns the distinct values of `field` in `rows` as grouping keys with their display labels, in
 * display order (`(blank)` last, a grouped date's blank dates first), each label once (the first key in display order keeps it).
 */
export function fieldItems(rows: readonly SourceRow[], field: FieldDescriptor): FieldItem[] {
  const sorted = [...fieldLabelKeys(rows, field)].sort(compareFieldKeys(field));
  const items = new Map<string, FieldItem>();

  for (const key of sorted) {
    const label = fieldLabel(field, key);

    if (!items.has(label)) {
      items.set(label, { key, label });
    }
  }

  return [...items.values()];
}

/**
 * Returns the grouping key of one raw cell of the column `field` filters: the unit key of a grouped
 * date (the cell is the date column's), else the cell itself.
 */
function keyOfRaw(field: FieldDescriptor | undefined): (value: unknown) => LabelKey {
  const group = field?.group;

  if (!field || !group) {
    return toLabelKey;
  }

  const read = fieldReader(field, field.key);

  return value => toLabelKey(read({ [group.field]: value }));
}

/**
 * Maps display labels to the raw cell values that carry them, as Handsontable's by-value filter
 * compares them: strictly, with `null` and `undefined` read as `''`. Each value once, in first-seen
 * order; labels that no value carries are dropped. With a grouped date `field`, the labels are unit
 * labels (`2023`, `Qtr1`) and `values` the date column's raw values.
 */
export function valuesForLabels(
  values: readonly unknown[], labels: readonly string[], field?: FieldDescriptor
): unknown[] {
  const wanted = new Set(labels);
  const kept = new Set<unknown>();
  const keyOf = keyOfRaw(field);

  for (const value of values) {
    if (wanted.has(fieldLabel(field, keyOf(value)))) {
      kept.add(value === null || value === undefined ? '' : value);
    }
  }

  return [...kept];
}

/**
 * Turns the values of a by-value filter back into display labels for `field`, each label once, in
 * display order (a grouped date field: the unit labels of the raw dates).
 */
export function labelsOfValues(values: readonly unknown[], field: FieldDescriptor): string[] {
  return sortedLabels(new Set(values.map(keyOfRaw(field))), field);
}
