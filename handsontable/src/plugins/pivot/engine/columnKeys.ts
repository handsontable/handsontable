import { dateLabelOf } from './dateGroups';
import { BLANK, type LabelKey } from './labels';
import {
  AGGREGATIONS, AGGREGATION_LABELS, RECORDS_FIELD, aggregationLabel, SHOW_AS_LABELS, showAsField, showAsItem, toShowAs,
  type Aggregation, type BaseItem, type ColumnKey, type FieldDescriptor, type ShowAs, type ValueKey, type ValueSpec,
} from './types';

/**
 * Where a value column sits: under a leaf column group, in the total of an outer group, or in Grand total.
 */
export type ColumnKeyKind = 'leaf' | 'total' | 'grand';

/**
 * A `ColumnKey` taken apart: the value, the column-value labels from the outermost field, and the kind.
 */
export interface ColumnKeyDescription {
  value: ValueSpec;
  /**
   * Which copy of the value this is: 1 for the first, 2 for the second copy of the same value, …
   */
  occurrence: number;
  path: string[];
  kind: ColumnKeyKind;
  /**
   * The function of a custom subtotal column (`kind: 'total'` only); absent for the automatic total.
   */
  totalAggregation?: Aggregation;
  label: string;
}

const SEPARATOR = ' › ';
const TOTAL = 'total';
const GRAND_KEY = 'grand';
const QUOTED = /^"(?:[^"\\]|\\.)*"/;
const CUSTOM_TOTAL = /^total\((\w+)\)$/;
/**
 * A copy number as `valueKey` writes it: `#2` and up, no leading zero.
 */
const OCCURRENCE = /^#([2-9]|[1-9]\d+)(?=:)/;

/**
 * Returns the human label of a value, e.g. "Sum of Revenue", with its "Show values as" name in
 * parentheses when it has one: "Sum of Revenue (% of Grand Total)". A date field reads "Latest Order
 * date", "Earliest Order date", and "Number of days in Order date" (Count stays "Count of Order date").
 * A second or later copy of the same value (`occurrence` > 1) gets its number after the name, as
 * Excel's "Sum of Revenue2": "Sum of Revenue 2", "Sum of Revenue 2 (% of Grand Total)".
 */
export function valueLabel(value: ValueSpec, fields: FieldDescriptor[], occurrence = 1): string {
  const number = occurrence > 1 ? ` ${occurrence}` : '';
  const suffix = value.showAs ? ` (${SHOW_AS_LABELS[value.showAs.type]})` : '';

  return `${nameOf(value, fields)}${number}${suffix}`;
}

/**
 * Builds the base name of a value: its aggregation and its field (for example "Sum of Revenue").
 */
function nameOf(value: ValueSpec, fields: FieldDescriptor[]): string {
  if (value.field === RECORDS_FIELD) {
    return 'Count of records';
  }

  const field = fields.find(f => f.key === value.field);
  const name = aggregationLabel(value.aggregation, field?.kind);
  const fieldName = field ? dateLabelOf(field) : value.field;

  if (field?.kind === 'date' && (value.aggregation === 'max' || value.aggregation === 'min')) {
    return `${name} ${fieldName}`;
  }

  if (field?.kind === 'date' && value.aggregation === 'distinctCount') {
    return `${name} in ${fieldName}`;
  }

  return `${name} of ${fieldName}`;
}

/**
 * Returns which copy each value is: 1 for the first of its kind, 2 for the second exact copy (same
 * field, aggregation, and "Show values as", compared by `valueKey`), and so on.
 */
export function valueOccurrences(values: readonly ValueSpec[]): number[] {
  const seen = new Map<string, number>();

  return values.map((value) => {
    const key = valueKey(value);
    const occurrence = (seen.get(key) ?? 0) + 1;

    seen.set(key, occurrence);

    return occurrence;
  });
}

/**
 * Returns the label of every value with copies numbered (`valueLabel` with `valueOccurrences`): the
 * text of the value chips, pills, and column headers.
 */
export function valueLabels(values: readonly ValueSpec[], fields: FieldDescriptor[]): string[] {
  const occurrences = valueOccurrences(values);

  return values.map((value, i) => valueLabel(value, fields, occurrences[i]));
}

/**
 * Encodes a base item key as JSON: a string as a JSON string, a finite number as a JSON number,
 * `BLANK` as `null`, and a non-finite number as `{"number":"Infinity"}`, so `2023` and `'2023'` differ.
 */
function encodeItemKey(key: LabelKey): string {
  if (key === BLANK) {
    return 'null';
  }

  if (typeof key === 'number' && !Number.isFinite(key)) {
    return `{"number":${JSON.stringify(String(key))}}`;
  }

  return JSON.stringify(key);
}

/**
 * Decodes the JSON form of a base item key. Returns `undefined` for a malformed key.
 */
function decodeItemKey(json: unknown): LabelKey | undefined {
  if (json === null) {
    return BLANK;
  }

  if (typeof json === 'string' || (typeof json === 'number' && Number.isFinite(json))) {
    return json;
  }

  const number = typeof json === 'object' ? (json as { number?: unknown }).number : undefined;

  return number === 'Infinity' || number === '-Infinity' || number === 'NaN' ? Number(number) : undefined;
}

/**
 * Encodes a base item of "Show values as" as canonical JSON.
 */
function encodeItem(item: BaseItem): string {
  return item.kind === 'value'
    ? `{"kind":"value","key":${encodeItemKey(item.key)}}`
    : `{"kind":${JSON.stringify(item.kind)}}`;
}

/**
 * Builds the code of a "Show values as" calculation: its JSON with a fixed property order (`type`,
 * `field`, `item`), e.g. `{"type":"differenceFrom","field":"year","item":{"kind":"value","key":2023}}`.
 */
function showAsCode(showAs: ShowAs): string {
  const field = showAsField(showAs);
  const item = showAsItem(showAs);
  const parts = [`"type":${JSON.stringify(showAs.type)}`];

  if (field !== null) {
    parts.push(`"field":${JSON.stringify(field)}`);
  }

  if (item !== null) {
    parts.push(`"item":${encodeItem(item)}`);
  }

  return `{${parts.join(',')}}`;
}

/**
 * Returns the end (exclusive) of the JSON object that starts at `start`, skipping braces inside strings.
 */
function scanObject(text: string, start: number): number | null {
  if (text[start] !== '{') {
    return null;
  }

  let depth = 0;
  let inString = false;

  for (let i = start; i < text.length; i += 1) {
    const char = text[i];

    if (inString) {
      if (char === '\\') {
        i += 1;
      } else if (char === '"') {
        inString = false;
      }
    } else if (char === '"') {
      inString = true;
    } else if (char === '{') {
      depth += 1;
    } else if (char === '}') {
      depth -= 1;

      if (depth === 0) {
        return i + 1;
      }
    }
  }

  return null;
}

/**
 * Parses a "Show values as" code; only the canonical code `showAsCode` builds is accepted.
 */
function parseShowAsCode(code: string): ShowAs | null {
  let json: unknown;

  try {
    json = JSON.parse(code);
  } catch {
    return null;
  }

  const raw = json as { item?: { kind?: unknown; key?: unknown } };

  if (raw.item && typeof raw.item === 'object' && raw.item.kind === 'value') {
    const key = decodeItemKey(raw.item.key);

    if (key === undefined) {
      return null;
    }

    raw.item = { ...raw.item, key };
  }

  const showAs = toShowAs(json);

  return showAs && showAsCode(showAs) === code ? showAs : null;
}

/**
 * Builds the stable key of a value: `<agg>:<field>` (e.g. `sum:revenue`), or with "Show values as"
 * `<agg>~<showAs code>:<field>` (e.g. `sum~{"type":"percentOfGrandTotal"}:revenue`). The code is JSON
 * with every string (field keys, base item values) JSON-quoted, so no label can end it early. A second
 * or later copy of the same value carries its number before the field: `sum#2:revenue`.
 */
export function valueKey(value: ValueSpec, occurrence = 1): ValueKey {
  const head = value.showAs ? `${value.aggregation}~${showAsCode(value.showAs)}` : value.aggregation;

  return `${head}${occurrence > 1 ? `#${occurrence}` : ''}:${value.field}` as ValueKey;
}

/**
 * Builds the key of a value column. Each column-value label is a JSON string, and the labels are
 * joined with " › " (e.g. `sum:revenue@"2023" › "1"`). A total ends with an unquoted ` › total`, and
 * Grand total is the unquoted `grand`, so no label can collide with them. `occurrence` numbers a
 * repeated value (`valueKey`). A custom subtotal column (`totalAggregation`, kind `'total'`) ends with
 * ` › total(<aggregation>)` instead: `sum:revenue@"2023" › total(avg)`.
 */
export function encodeColumnKey(
  value: ValueSpec,
  path: string[],
  kind: ColumnKeyKind,
  occurrence = 1,
  totalAggregation?: Aggregation,
): ColumnKey {
  const prefix = valueKey(value, occurrence);

  if (kind === 'grand') {
    return `${prefix}@${GRAND_KEY}`;
  }

  const encoded = path.map(label => JSON.stringify(label)).join(SEPARATOR);

  const total = totalAggregation ? `${TOTAL}(${totalAggregation})` : TOTAL;

  return `${prefix}@${kind === 'total' ? `${encoded}${SEPARATOR}${total}` : encoded}`;
}

interface ParsedPath {
  path: string[];
  kind: ColumnKeyKind;
  totalAggregation?: Aggregation;
}

/**
 * Parses the path part of a column key (after `@`). Returns `null` for a malformed path.
 */
function parsePath(text: string): ParsedPath | null {
  if (text === GRAND_KEY) {
    return { path: [], kind: 'grand' };
  }

  const path: string[] = [];
  let rest = text;

  for (;;) {
    const match = QUOTED.exec(rest);

    if (!match) {
      return null;
    }

    path.push(JSON.parse(match[0]) as string);
    rest = rest.slice(match[0].length);

    if (rest === '') {
      return { path, kind: 'leaf' };
    }

    if (!rest.startsWith(SEPARATOR)) {
      return null;
    }

    rest = rest.slice(SEPARATOR.length);

    if (rest === TOTAL) {
      return { path, kind: 'total' };
    }

    const custom = CUSTOM_TOTAL.exec(rest);

    if (custom) {
      const aggregation = AGGREGATIONS.find(name => name === custom[1]);

      return aggregation ? { path, kind: 'total', totalAggregation: aggregation } : null;
    }
  }
}

/**
 * Builds the display label of a column key: the value label and where the column sits.
 */
function describeLabel(value: ValueSpec, occurrence: number, parsed: ParsedPath, fields: FieldDescriptor[]): string {
  const { path, kind, totalAggregation } = parsed;
  const total = totalAggregation ? ` ${AGGREGATION_LABELS[totalAggregation]}` : ' Total';
  const where = kind === 'grand' ? 'Grand total' : `${path.join(SEPARATOR)}${kind === 'total' ? total : ''}`;

  return `${valueLabel(value, fields, occurrence)} (${where})`;
}

/**
 * Takes a `ColumnKey` apart and gives it a readable label, e.g. "Sum of Revenue (2023 › 1)". Returns
 * `null` for the label column and for keys that do not name a known field.
 */
export function describeColumnKey(key: string, fields: FieldDescriptor[]): ColumnKeyDescription | null {
  const head = parseValueHead(key);

  if (!head) {
    return null;
  }

  // Field keys may contain ':' or '@', so try every known field and prefer the longest match.
  const fieldKeys = [RECORDS_FIELD, ...fields.map(f => f.key)].sort((a, b) => b.length - a.length);

  for (const field of fieldKeys) {
    if (!head.rest.startsWith(`${field}@`)) {
      continue;
    }

    const parsed = parsePath(head.rest.slice(field.length + 1));

    if (parsed) {
      const value: ValueSpec = head.showAs ? { field, aggregation: head.aggregation, showAs: head.showAs } : {
        field, aggregation: head.aggregation
      };

      return {
        value, occurrence: head.occurrence, ...parsed, label: describeLabel(value, head.occurrence, parsed, fields)
      };
    }
  }

  return null;
}

/**
 * Reads the aggregation, the optional "Show values as" code, and the optional copy number at the start
 * of a key. Returns them and the rest of the key after the `:` (`<field>@<path>`).
 */
function parseValueHead(key: string): {
  aggregation: Aggregation; showAs: ShowAs | null; occurrence: number; rest: string
} | null {
  for (const aggregation of AGGREGATIONS) {
    let end = aggregation.length;
    let showAs: ShowAs | null = null;

    if (!key.startsWith(aggregation) || ![':', '~', '#'].includes(key[end] as string)) {
      continue;
    }

    if (key[end] === '~') {
      const close = scanObject(key, end + 1);

      showAs = close === null ? null : parseShowAsCode(key.slice(end + 1, close));

      if (close === null || showAs === null) {
        return null;
      }

      end = close;
    }

    const number = key[end] === '#' ? OCCURRENCE.exec(key.slice(end)) : null;

    if (key[end] === '#' && number === null) {
      return null;
    }

    end += number ? number[0].length : 0;

    if (key[end] !== ':') {
      return null;
    }

    return { aggregation, showAs, occurrence: number ? Number(number[1]) : 1, rest: key.slice(end + 1) };
  }

  return null;
}
