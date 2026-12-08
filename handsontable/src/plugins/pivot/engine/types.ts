import type { DateUnit } from './dateUnits';
import { BLANK, type LabelKey } from './labels';

/**
 * How a value summarizes its source rows. Excel's names are in `AGGREGATION_LABELS`.
 */
export type Aggregation =
  | 'sum' | 'count' | 'distinctCount' | 'avg' | 'median' | 'min' | 'max'
  | 'product' | 'countNumbers' | 'stdDev' | 'stdDevP' | 'var' | 'varP';
export type SortOrder = 'asc' | 'desc';
export type FieldKind = 'string' | 'number' | 'date';

/**
 * How a field reads a grouped date (`docs/specs/2026-11-12-pivot-date-grouping-design.md`): the date
 * field's key and the unit this field stands for. The grouped date field itself carries its finest
 * unit; each coarser unit is an added field (`<dateKey>#<unit>`).
 */
export interface FieldGroup {
  field: string;
  unit: DateUnit;
  /**
   * The locale of the month names (`Jan`); absent means `en-US`.
   */
  locale?: string;
  /**
   * The label of the item that holds the blank and unreadable dates (`<1/3/2022`: the earliest date of
   * the source rows, `beforeDateLabel`); absent when no rows were given or none has a readable date,
   * and the item then reads `(blank)`.
   */
  blank?: string;
  /**
   * The date field's own label (`Order date`), set on the grouped date field only: its `label` names
   * its finest unit (`Months (Order date)`), while a value on it reads raw dates and keeps this name
   * (`Latest Order date`, `dateLabelOf`).
   */
  dateLabel?: string;
}

export interface FieldDescriptor {
  key: string;
  label: string;
  kind: FieldKind;
  /**
   * Set on a grouped date field and its added fields (`groupFields`).
   */
  group?: FieldGroup;
}

/**
 * The base item of a "Show values as" calculation: the previous or next sibling in label order, or one
 * value of the base field (a grouping key, compared as the engine groups).
 */
export type BaseItem = { kind: 'previous' } | { kind: 'next' } | { kind: 'value'; key: LabelKey };

/**
 * A "Show values as" calculation on top of a value's aggregation. Absent means "No Calculation".
 */
export type ShowAs =
  | { type: 'percentOfGrandTotal' }
  | { type: 'percentOfColumnTotal' }
  | { type: 'percentOfRowTotal' }
  | { type: 'percentOfParentRowTotal' }
  | { type: 'percentOfParentColumnTotal' }
  | { type: 'percentOfParentTotal'; field: string }
  | { type: 'percentOf'; field: string; item: BaseItem }
  | { type: 'differenceFrom'; field: string; item: BaseItem }
  | { type: 'percentDifferenceFrom'; field: string; item: BaseItem }
  | { type: 'runningTotalIn'; field: string }
  | { type: 'percentRunningTotalIn'; field: string }
  | { type: 'rankAscending'; field: string }
  | { type: 'rankDescending'; field: string };

/**
 * One value of the pivot: a field, its aggregation, and an optional "Show values as" calculation.
 * Values may repeat; a value is addressed by its index in `PivotConfig.values`, and copies of the same
 * triple (`sameValue`) are told apart by their occurrence number (`valueOccurrences`).
 */
export interface ValueSpec {
  field: string;
  aggregation: Aggregation;
  showAs?: ShowAs;
}

/**
 * The key of a value: `<agg>[~<showAs code>][#<n>]:<field>` (built in `columnKeys.ts`); `#<n>` numbers
 * the second and later copies of the same value.
 */
export type ValueKey = `${Aggregation}:${string}` | `${Aggregation}~${string}` | `${Aggregation}#${string}`;
export type ColumnKey = 'label' | `${ValueKey}@${string}`;
/**
 * The table sort: every row level sorted by its label or by one value column.
 */
export type RowSort = ({ by: 'label' } | { by: 'value'; column: ColumnKey }) & { order: SortOrder };

/**
 * The subtotals of one row or column field: `'auto'` follows `PivotTotals.subtotals`, `'none'` turns
 * them off, and a list shows one subtotal per function (Excel's custom subtotals). A missing key is
 * `'auto'`.
 */
export type FieldSubtotals = 'auto' | 'none' | Aggregation[];

/**
 * Where totals show. Totals are always computed; these settings only decide what is shown and where
 * (`docs/specs/2026-11-10-pivot-totals-design.md`).
 */
export interface PivotTotals {
  /**
   * The Grand total row. Always shown without a row field.
   */
  grandRow: 'off' | 'top' | 'bottom';
  /**
   * The Grand total column group. Always shown without a column field.
   */
  grandColumn: 'off' | 'start' | 'end';
  /**
   * Row subtotals; `'off'` also hides column subtotals while their group is expanded.
   */
  subtotals: 'off' | 'top' | 'bottom';
  /**
   * Computes subtotals and grand totals from every source row (`totalRows`), not only the filtered ones.
   */
  includeFiltered: boolean;
  /**
   * Per-field overrides of `subtotals`, by row or column field key.
   */
  fieldSubtotals: Record<string, FieldSubtotals>;
}

export interface PivotConfig {
  rows: string[];
  columns: string[];
  values: ValueSpec[];
  /**
   * The table sort, set by a pivot grid header click; `null` sorts rows by label A–Z.
   */
  sort: RowSort | null;
  /**
   * Where totals show; absent means the defaults (`defaultTotals`).
   */
  totals?: PivotTotals;
  /**
   * Date grouping: date field key → units, coarse to fine (`normalizeDateGroups`). The finest unit is
   * read by the date field itself, each coarser one by an added field `<dateKey>#<unit>`. Absent: no
   * date field is grouped.
   */
  dateGroups?: Record<string, DateUnit[]>;
}

export type SourceRow = Record<string, unknown>;
export type RowKind = 'leaf' | 'group' | 'subtotal' | 'grandTotal';

export interface PivotRow {
  label: string;
  __kind: RowKind;
  /**
   * The row field values from the top down to this row (raw values; `(blank)` is the engine's `BLANK`
   * key). Empty for Grand total.
   */
  __path: LabelKey[];
  __children?: PivotRow[];
  /**
   * Set on a group row whose value cells show only while it is collapsed (its subtotals sit at the
   * bottom, are off, or are custom).
   */
  __totalsWhen?: 'collapsed';
  [prop: string]: unknown;
}

export interface HeaderCell {
  label: string;
  colspan?: number;
  rowspan?: number;
  visibleWhen?: 'collapsed' | 'expanded' | 'always';
}

export interface PivotColumn {
  data: string;
  /**
   * `intl-date` / `date` only for a date value column typed like its raw column (`applyDateDisplays`).
   */
  type: 'text' | 'numeric' | 'intl-date' | 'date';
  numericFormat?: Intl.NumberFormatOptions;
  /**
   * The raw column's date format, with an `intl-date` / `date` type.
   */
  dateFormat?: Intl.DateTimeFormatOptions;
  locale?: string;
  className?: string;
}

export interface CollapsibleHeader {
  row: number;
  col: number;
  collapsible: true;
}

export interface PivotResult {
  tree: PivotRow[];
  columns: PivotColumn[];
  columnKeys: ColumnKey[];
  nestedHeaders: (string | HeaderCell)[][];
  collapsibleColumns: CollapsibleHeader[];
  isEmpty: boolean;
}

export const BLANK_LABEL = '(blank)';
export const GRAND = 'grand';
export const RECORDS_FIELD = '*';
/**
 * Every aggregation, in menu order.
 */
export const AGGREGATIONS: readonly Aggregation[] = [
  'sum', 'count', 'distinctCount', 'avg', 'median', 'min', 'max',
  'product', 'countNumbers', 'stdDev', 'stdDevP', 'var', 'varP',
];

/**
 * The functions a custom subtotal offers, in menu order (Excel's field settings: no Distinct Count or
 * Median).
 */
export const SUBTOTAL_AGGREGATIONS: readonly Aggregation[] = [
  'sum', 'count', 'avg', 'max', 'min', 'product', 'countNumbers', 'stdDev', 'stdDevP', 'var', 'varP',
];

/**
 * The aggregations a menu lists first; the rest go under "More".
 */
export const MAIN_AGGREGATIONS: readonly Aggregation[] = AGGREGATIONS.slice(0, 7);

/**
 * The name of each aggregation (Excel's names).
 */
export const AGGREGATION_LABELS: Record<Aggregation, string> = {
  sum: 'Sum',
  count: 'Count',
  distinctCount: 'Distinct Count',
  avg: 'Average',
  median: 'Median',
  min: 'Min',
  max: 'Max',
  product: 'Product',
  countNumbers: 'Count Numbers',
  stdDev: 'StdDev',
  stdDevP: 'StdDevp',
  var: 'Var',
  varP: 'Varp',
};

/**
 * Every "Show values as" type, in menu order.
 */
export const SHOW_AS_TYPES: readonly ShowAs['type'][] = [
  'percentOfGrandTotal', 'percentOfColumnTotal', 'percentOfRowTotal', 'percentOfParentRowTotal',
  'percentOfParentColumnTotal', 'percentOfParentTotal', 'percentOf', 'differenceFrom',
  'percentDifferenceFrom', 'runningTotalIn', 'percentRunningTotalIn', 'rankAscending', 'rankDescending',
];

/**
 * The name of each "Show values as" type (Excel's names).
 */
export const SHOW_AS_LABELS: Record<ShowAs['type'], string> = {
  percentOfGrandTotal: '% of Grand Total',
  percentOfColumnTotal: '% of Column Total',
  percentOfRowTotal: '% of Row Total',
  percentOfParentRowTotal: '% of Parent Row Total',
  percentOfParentColumnTotal: '% of Parent Column Total',
  percentOfParentTotal: '% of Parent Total',
  percentOf: '% Of',
  differenceFrom: 'Difference From',
  percentDifferenceFrom: '% Difference From',
  runningTotalIn: 'Running Total In',
  percentRunningTotalIn: '% Running Total In',
  rankAscending: 'Rank Smallest to Largest',
  rankDescending: 'Rank Largest to Smallest',
};

const KIND_AGGREGATIONS: Record<FieldKind, readonly Aggregation[]> = {
  number: AGGREGATIONS,
  date: ['max', 'min', 'distinctCount'],
  string: ['count', 'distinctCount'],
};

/**
 * What the engine accepts beyond the menus: Count on a date field is offered nowhere, but an API
 * config with it keeps working ("Count of Order date").
 */
const KIND_ACCEPTED: Record<FieldKind, ReadonlySet<Aggregation>> = {
  number: new Set(AGGREGATIONS),
  date: new Set<Aggregation>([...KIND_AGGREGATIONS.date, 'count']),
  string: new Set(KIND_AGGREGATIONS.string),
};

/**
 * The names of the aggregations a date field offers, where they differ from `AGGREGATION_LABELS`.
 */
const DATE_LABELS: Partial<Record<Aggregation, string>> = {
  max: 'Latest',
  min: 'Earliest',
  distinctCount: 'Number of days',
};

/**
 * Returns the aggregations a field of `kind` offers, in menu order: every one for numbers; Latest
 * (Max), Earliest (Min), and Number of days (Distinct Count) for dates; Count and Distinct Count for
 * text.
 */
export function aggregationsForKind(kind: FieldKind): Aggregation[] {
  return [...KIND_AGGREGATIONS[kind]];
}

/**
 * Tells whether the engine accepts `aggregation` on a field of `kind`: what `aggregationsForKind`
 * offers, plus Count on a date field (kept for configs set from code).
 */
export function allowsAggregation(kind: FieldKind, aggregation: Aggregation): boolean {
  return KIND_ACCEPTED[kind].has(aggregation);
}

/**
 * Returns the menu name of an aggregation on a field of `kind`: "Latest", "Earliest", and "Number of
 * days" for Max, Min, and Distinct Count of a date; Excel's names (`AGGREGATION_LABELS`) otherwise.
 * An unknown field (`undefined`) gets Excel's names.
 */
export function aggregationLabel(aggregation: Aggregation, kind: FieldKind | undefined): string {
  return (kind === 'date' ? DATE_LABELS[aggregation] : undefined) ?? AGGREGATION_LABELS[aggregation];
}

/**
 * The "Show values as" types that need a base field.
 */
const WITH_FIELD = new Set<ShowAs['type']>([
  'percentOfParentTotal', 'percentOf', 'differenceFrom', 'percentDifferenceFrom',
  'runningTotalIn', 'percentRunningTotalIn', 'rankAscending', 'rankDescending',
]);

/**
 * The "Show values as" types that need a base item too.
 */
const WITH_ITEM = new Set<ShowAs['type']>(['percentOf', 'differenceFrom', 'percentDifferenceFrom']);

/**
 * Returns the base field of a "Show values as" calculation, or `null` for the types without one.
 */
export function showAsField(showAs: ShowAs): string | null {
  return 'field' in showAs ? showAs.field : null;
}

/**
 * Returns the base item of a "Show values as" calculation, or `null` for the types without one.
 */
export function showAsItem(showAs: ShowAs): BaseItem | null {
  return 'item' in showAs ? showAs.item : null;
}

/**
 * Tells whether a value is a label key.
 */
function isLabelKey(key: unknown): key is LabelKey {
  return typeof key === 'string' || typeof key === 'number' || key === BLANK;
}

/**
 * Reads an unknown input as a base item. Returns `null` for an invalid input.
 */
function toBaseItem(input: unknown): BaseItem | null {
  if (typeof input !== 'object' || input === null) {
    return null;
  }

  const item = input as { kind?: unknown; key?: unknown };

  if (item.kind === 'previous' || item.kind === 'next') {
    return { kind: item.kind };
  }

  return item.kind === 'value' && isLabelKey(item.key) ? { kind: 'value', key: item.key } : null;
}

/**
 * Checks an untrusted "Show values as" object and returns a fresh, well-formed copy (only the
 * properties its type uses), or `null` when it is malformed.
 */
export function toShowAs(input: unknown): ShowAs | null {
  if (typeof input !== 'object' || input === null) {
    return null;
  }

  const raw = input as { type?: unknown; field?: unknown; item?: unknown };
  const type = raw.type as ShowAs['type'];

  if (!SHOW_AS_TYPES.includes(type)) {
    return null;
  }

  if (!WITH_FIELD.has(type)) {
    return { type } as ShowAs;
  }

  if (typeof raw.field !== 'string') {
    return null;
  }

  if (!WITH_ITEM.has(type)) {
    return { type, field: raw.field } as ShowAs;
  }

  const item = toBaseItem(raw.item);

  return item ? { type, field: raw.field, item } as ShowAs : null;
}

/**
 * Compares two grouping keys as the engine's `Map` groups them (SameValueZero).
 */
function sameKey(a: LabelKey, b: LabelKey): boolean {
  return a === b || (Number.isNaN(a) && Number.isNaN(b));
}

/**
 * Tells whether two base items are equal.
 */
function sameItem(a: BaseItem, b: BaseItem): boolean {
  return a.kind === b.kind && (a.kind !== 'value' || sameKey(a.key, (b as { key: LabelKey }).key));
}

/**
 * Tells whether two "Show values as" settings are equal.
 */
function sameShowAs(a: ShowAs | undefined, b: ShowAs | undefined): boolean {
  if (a === undefined || b === undefined) {
    return a === b;
  }

  if (a.type !== b.type || showAsField(a) !== showAsField(b)) {
    return false;
  }

  const itemA = showAsItem(a);
  const itemB = showAsItem(b);

  return itemA === null || itemB === null ? itemA === itemB : sameItem(itemA, itemB);
}

/**
 * Tells whether two values are the same value: field, aggregation, and "Show values as" (deep; base
 * item keys compare strictly, so `2023` and `'2023'` differ).
 */
export function sameValue(a: ValueSpec, b: ValueSpec): boolean {
  return a.field === b.field && a.aggregation === b.aggregation && sameShowAs(a.showAs, b.showAs);
}

/**
 * Copies a value, its "Show values as" included. Never use `structuredClone` on values or configs: a
 * base item key may be the `BLANK` symbol, which it cannot clone.
 */
export function cloneValue(value: ValueSpec): ValueSpec {
  const { showAs, ...rest } = value;
  const copy = showAs && toShowAs(showAs);

  return copy ? { ...rest, showAs: copy } : { ...rest };
}

/**
 * Copies a config deeply (safe for the `BLANK` symbol, unlike `structuredClone`).
 */
export function cloneConfig(config: PivotConfig): PivotConfig {
  const copy: PivotConfig = {
    rows: [...config.rows],
    columns: [...config.columns],
    values: config.values.map(cloneValue),
    sort: config.sort ? { ...config.sort } : null,
  };

  if (config.totals) {
    copy.totals = cloneTotals(config.totals);
  }

  if (config.dateGroups) {
    copy.dateGroups = Object.fromEntries(Object.entries(config.dateGroups).map(([key, units]) => [key, [...units]]));
  }

  return copy;
}

/**
 * Returns the default totals: today's layout (Grand total row at the bottom, Grand total column at
 * the end, subtotals on the group rows, filtered rows only, no per-field overrides).
 */
export function defaultTotals(): PivotTotals {
  return { grandRow: 'bottom', grandColumn: 'end', subtotals: 'top', includeFiltered: false, fieldSubtotals: {} };
}

/**
 * Returns the totals a config uses: its own, or the defaults when it has none.
 */
export function totalsOf(config: PivotConfig): PivotTotals {
  return config.totals ?? defaultTotals();
}

/**
 * Copies the totals settings deeply.
 */
function cloneTotals(totals: PivotTotals): PivotTotals {
  const fieldSubtotals: Record<string, FieldSubtotals> = {};

  for (const [field, subtotals] of Object.entries(totals.fieldSubtotals)) {
    fieldSubtotals[field] = Array.isArray(subtotals) ? [...subtotals] : subtotals;
  }

  return { ...totals, fieldSubtotals };
}

/**
 * Tells whether two fields' subtotals settings are equal.
 */
function sameFieldSubtotals(a: FieldSubtotals, b: FieldSubtotals): boolean {
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((aggregation, i) => aggregation === b[i]);
  }

  return a === b;
}

/**
 * Tells whether two totals settings are the same (a missing field subtotal equals `'auto'`).
 */
export function sameTotals(a: PivotTotals, b: PivotTotals): boolean {
  const keys = new Set([...Object.keys(a.fieldSubtotals), ...Object.keys(b.fieldSubtotals)]);

  return a.grandRow === b.grandRow
    && a.grandColumn === b.grandColumn
    && a.subtotals === b.subtotals
    && a.includeFiltered === b.includeFiltered
    && [...keys].every(key => sameFieldSubtotals(a.fieldSubtotals[key] ?? 'auto', b.fieldSubtotals[key] ?? 'auto'));
}

/**
 * Tells whether two configs are the same: rows, columns, and values in order (values with
 * `sameValue`), the sort, the date groups, and the totals (absent totals equal the defaults, a missing field
 * subtotal equals `'auto'`). Use it instead of a JSON compare, which drops a `BLANK` base item and
 * reads `NaN` and `Infinity` as `null`.
 */
export function sameConfig(a: PivotConfig, b: PivotConfig): boolean {
  const sameList = (x: readonly string[], y: readonly string[]) => x.length === y.length && x.every(
    (key, i) => key === y[i]
  );
  const sameSort = (x: RowSort | null, y: RowSort | null) => (x === null || y === null
    ? x === y
    : x.by === y.by && x.order === y.order && (x.by === 'label' || x.column === (y as { column: ColumnKey }).column));

  return sameList(a.rows, b.rows)
    && sameList(a.columns, b.columns)
    && a.values.length === b.values.length
    && a.values.every((value, i) => sameValue(value, b.values[i] as ValueSpec))
    && sameSort(a.sort, b.sort)
    && sameTotals(totalsOf(a), totalsOf(b))
    && sameDateGroups(a.dateGroups ?? {}, b.dateGroups ?? {});
}

/**
 * Tells whether two date group maps are equal.
 */
function sameDateGroups(a: Record<string, DateUnit[]>, b: Record<string, DateUnit[]>): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);

  return [...keys].every((key) => {
    const x = a[key] ?? [];
    const y = b[key] ?? [];

    return x.length === y.length && x.every((unit, i) => unit === y[i]);
  });
}

/**
 * Returns an empty pivot config. It has the default totals, left absent (`totalsOf`).
 */
export function emptyConfig(): PivotConfig {
  return { rows: [], columns: [], values: [], sort: null };
}
