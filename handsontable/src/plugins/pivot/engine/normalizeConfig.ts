import { warn as logWarning } from '../../../helpers/console';
import { groupFields, normalizeDateGroups } from './dateGroups';
import type { LabelKey } from './labels';
import { normalizeTotals } from './totals';
import {
  allowsAggregation, defaultTotals, sameTotals, showAsField, showAsItem, toShowAs,
  type ColumnKey, type FieldDescriptor, type PivotConfig, type RowSort, type ShowAs, type ValueSpec,
} from './types';

/**
 * Returns the grouping keys the source rows carry for a field (`fieldLabelKeys` over the source
 * rows), or `null` when they are not known yet (no data).
 */
export type LabelKeysOf = (field: string, descriptor?: FieldDescriptor) => ReadonlySet<LabelKey> | null;

const LABEL_ASC: RowSort = { by: 'label', order: 'asc' };

/**
 * Returns the sort that applies to the sibling groups of every row field.
 */
export function effectiveSort(config: PivotConfig): RowSort {
  return config.sort ?? LABEL_ASC;
}

/**
 * Merges a partial config into the previous one and validates it against the fields.
 *
 * A value whose aggregation its field kind does not allow (`allowsAggregation`) becomes Count, with
 * a warning. A `showAs` is reset to absent, silently, when it is malformed, its base field is not a
 * row or column field, or its `{ kind: 'value' }` base item is not among `labelKeys(field)` (the
 * check is skipped without `labelKeys`, or while it returns `null`). Repeated values are kept (two
 * "Sum of Revenue" are two columns); repeated row and column fields are dropped.
 *
 * Totals (`input.totals` merged over `previous.totals`, so a partial change keeps the other settings)
 * go through `normalizeTotals`: missing settings get their defaults, and field subtotals of fields no
 * longer in rows or columns are dropped. Totals equal to the defaults are dropped, since absent means
 * the defaults; so `totals: defaultTotals()` clears earlier settings.
 *
 * Date groups (`input.dateGroups`, else `previous.dateGroups`; `{}` clears them) go through
 * `normalizeDateGroups`, and the fields they add (`orderDate#years`) are known fields from then on; an
 * added key whose unit is not grouped is unknown (dropped with a warning).
 */
export function normalizeConfig(
  input: Partial<PivotConfig>,
  previous: PivotConfig,
  fields: FieldDescriptor[],
  warn: (message: string) => void = message => logWarning(`[pivot] ${message}`),
  labelKeys?: LabelKeysOf,
): PivotConfig {
  const dateGroups = normalizeDateGroups(
    input.dateGroups !== undefined ? input.dateGroups : previous.dateGroups, fields
  );
  const known = new Map(groupFields(fields, dateGroups).map(f => [f.key, f]));
  const sort = input.sort !== undefined ? input.sort : previous.sort;
  const keepKnown = (kind: string) => (key: string) => {
    if (!known.has(key)) {
      warn(`Unknown ${kind} field "${key}" was dropped.`);

      return false;
    }

    return true;
  };
  let rows = [...new Set((input.rows ?? previous.rows).filter(keepKnown('row')))];
  let columns = [...new Set((input.columns ?? previous.columns).filter(keepKnown('column')))];
  const overlap = columns.filter(key => rows.includes(key));

  for (const key of overlap) {
    warn(`Field "${key}" cannot be in rows and columns at once; the new placement wins.`);
  }

  if (input.columns !== undefined) {
    rows = rows.filter(key => !overlap.includes(key));
  } else {
    columns = columns.filter(key => !overlap.includes(key));
  }

  const values: ValueSpec[] = [];
  const baseFields = new Set([...rows, ...columns]);
  const keysByField = new Map<string, ReadonlySet<LabelKey> | null>();
  const keysOf = (field: string) => {
    if (!keysByField.has(field)) {
      keysByField.set(field, labelKeys ? labelKeys(field, known.get(field)) : null);
    }

    return keysByField.get(field) ?? null;
  };
  const keepShowAs = (input: ShowAs | undefined): ShowAs | null => {
    const showAs = input === undefined ? null : toShowAs(input);
    const field = showAs && showAsField(showAs);
    const item = showAs && showAsItem(showAs);

    if (showAs === null || (field !== null && !baseFields.has(field))) {
      return null;
    }

    if (field !== null && item?.kind === 'value') {
      const keys = keysOf(field);

      return keys === null || keys.has(item.key) ? showAs : null;
    }

    return showAs;
  };
  // Values may repeat (decided 2026-11-02); only rows and columns hold a field once.
  const push = (value: ValueSpec) => {
    values.push(value);
  };

  for (const value of input.values ?? previous.values) {
    const field = known.get(value.field);

    if (!field) {
      warn(`Unknown value field "${value.field}" was dropped.`);
      continue;
    }

    const showAs = keepShowAs(value.showAs);
    const withShowAs = (spec: ValueSpec): ValueSpec => (showAs ? { ...spec, showAs } : spec);

    if (!allowsAggregation(field.kind, value.aggregation)) {
      warn(`"${value.aggregation}" is not available for "${value.field}"; it uses count instead.`);
      push(withShowAs({ field: value.field, aggregation: 'count' }));
      continue;
    }

    push(withShowAs({ field: value.field, aggregation: value.aggregation }));
  }

  const result: PivotConfig = { rows, columns, values, sort: sort ? { ...sort } : null };

  if (dateGroups) {
    result.dateGroups = dateGroups;
  }

  const totals = input.totals || previous.totals ? { ...previous.totals, ...input.totals } : null;

  const normalized = totals ? normalizeTotals(totals, [...rows, ...columns]) : null;

  return normalized && !sameTotals(normalized, defaultTotals()) ? { ...result, totals: normalized } : result;
}

/**
 * Tells whether a sort is by label or by a column that exists.
 */
function isValid(sort: RowSort, columnKeys: ColumnKey[]): boolean {
  return sort.by === 'label' || columnKeys.includes(sort.column);
}

/**
 * Clears a value sort whose column no longer exists.
 */
export function fallbackSorts(config: PivotConfig, columnKeys: ColumnKey[]): PivotConfig {
  if (config.sort === null || isValid(config.sort, columnKeys)) {
    return config;
  }

  return { ...config, sort: null };
}
