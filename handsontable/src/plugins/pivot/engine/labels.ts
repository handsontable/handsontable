import { isEmptyValue } from './aggregations';
import { BLANK_LABEL, type FieldKind } from './types';

export const BLANK: unique symbol = Symbol('blank');
export type LabelKey = string | number | typeof BLANK;

/**
 * Normalizes a source value into a grouping key.
 */
export function toLabelKey(value: unknown): LabelKey {
  if (isEmptyValue(value)) {
    return BLANK;
  }

  return typeof value === 'number' ? value : String(value);
}

/**
 * Returns the display text of a grouping key.
 */
export function displayLabel(key: LabelKey): string {
  return key === BLANK ? BLANK_LABEL : String(key);
}

/**
 * Compares two keys ascending for the given field kind. BLANK always sorts last.
 */
export function compareLabelKeys(a: LabelKey, b: LabelKey, kind: FieldKind): number {
  if (a === BLANK || b === BLANK) {
    if (a === b) {
      return 0;
    }

    return a === BLANK ? 1 : -1;
  }

  if (kind === 'number' && typeof a === 'number' && typeof b === 'number') {
    return a - b;
  }

  const sa = String(a);
  const sb = String(b);

  if (kind === 'date') {
    if (sa < sb) {
      return -1;
    }

    return sa > sb ? 1 : 0;
  }

  return sa.localeCompare(sb);
}
