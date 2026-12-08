import {
  AGGREGATIONS, defaultTotals,
  type Aggregation, type FieldSubtotals, type PivotTotals,
} from './types';

/**
 * How the subtotals of one row field show: on the group row, as a "<label> Total" row at the bottom
 * of the group, not at all, or as one row per custom function.
 */
export type RowSubtotalMode = 'top' | 'bottom' | 'off' | Aggregation[];

/**
 * How the total of one outer column group shows: always, only while the group is collapsed, or as one
 * total group per custom function.
 */
export type ColumnSubtotalMode = 'always' | 'collapsed' | Aggregation[];

/**
 * Returns the value when it is one of the allowed ones, and the fallback otherwise.
 */
function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? value as T : fallback;
}

/**
 * Normalizes one field's subtotals setting. Returns `null` for an invalid input.
 */
function normalizeFieldSubtotals(input: unknown): FieldSubtotals | null {
  if (input === 'none') {
    return 'none';
  }

  if (!Array.isArray(input)) {
    return null;
  }

  const list = AGGREGATIONS.filter(aggregation => input.includes(aggregation));

  return list.length === 0 ? 'none' : list;
}

/**
 * Checks untrusted totals and returns a fresh copy: missing or invalid settings get their defaults,
 * `fieldSubtotals` keeps only the entries of `fieldKeys` (the row and column fields), a custom list is
 * deduped in `AGGREGATIONS` order (unknown names dropped), an empty list becomes `'none'`, and
 * `'auto'` (or an invalid entry) is dropped, since a missing key means `'auto'`.
 */
export function normalizeTotals(input: Partial<PivotTotals>, fieldKeys: readonly string[]): PivotTotals {
  const defaults = defaultTotals();
  const fieldSubtotals: Record<string, FieldSubtotals> = {};
  const raw = (
    typeof input.fieldSubtotals === 'object' && input.fieldSubtotals !== null ? input.fieldSubtotals : {}
  ) as Record<string, unknown>;

  for (const key of fieldKeys) {
    const subtotals = Object.hasOwn(raw, key) ? normalizeFieldSubtotals(raw[key]) : null;

    if (subtotals !== null) {
      fieldSubtotals[key] = subtotals;
    }
  }

  return {
    grandRow: pick(input.grandRow, ['off', 'top', 'bottom'], defaults.grandRow),
    grandColumn: pick(input.grandColumn, ['off', 'start', 'end'], defaults.grandColumn),
    subtotals: pick(input.subtotals, ['off', 'top', 'bottom'], defaults.subtotals),
    includeFiltered: typeof input.includeFiltered === 'boolean' ? input.includeFiltered : defaults.includeFiltered,
    fieldSubtotals,
  };
}

/**
 * Returns how the subtotals of row field `field` show: its custom list, `'off'` for `'none'`, else the
 * global `subtotals` switch.
 */
export function rowSubtotalMode(totals: PivotTotals, field: string): RowSubtotalMode {
  const own = totals.fieldSubtotals[field] ?? 'auto';

  if (Array.isArray(own)) {
    return own;
  }

  return own === 'none' ? 'off' : totals.subtotals;
}

/**
 * Returns how the totals of column field `field`'s groups show: its custom list, `'collapsed'` for
 * `'none'` or the global `'off'`, else `'always'` (column subtotals always come after their group).
 */
export function columnSubtotalMode(totals: PivotTotals, field: string): ColumnSubtotalMode {
  const own = totals.fieldSubtotals[field] ?? 'auto';

  if (Array.isArray(own)) {
    return own;
  }

  return own === 'none' || totals.subtotals === 'off' ? 'collapsed' : 'always';
}

/**
 * Returns the mark of a total label: `'*'` while totals include filtered items, else `''`.
 */
export function totalMark(totals: PivotTotals): string {
  return totals.includeFiltered ? '*' : '';
}
