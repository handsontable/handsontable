const SYMBOLS: Record<string, string> = {
  eq: '=',
  neq: '≠',
  gt: '>',
  gte: '≥',
  lt: '<',
  lte: '≤',
  date_before: 'before',
  date_after: 'after',
  date_before_or_equal: 'on or before',
  date_after_or_equal: 'on or after',
  datetime_before: 'before',
  datetime_after: 'after',
  datetime_before_or_equal: 'on or before',
  datetime_after_or_equal: 'on or after',
  time_before: 'before',
  time_after: 'after',
  time_before_or_equal: 'on or before',
  time_after_or_equal: 'on or after',
};

/**
 * The everyday-words form of the comparisons `SYMBOLS` writes as symbols.
 */
const COMPARISON_WORDS: Record<string, string> = {
  eq: 'is',
  neq: 'is not',
  gt: 'greater than',
  gte: 'greater than or equal to',
  lt: 'less than',
  lte: 'less than or equal to',
};

/**
 * How a summary reads: `'short'` for chips and pills (`> 1000`, `1–5`), `'words'` for a sentence
 * (`greater than 1,000`, `between 1 and 5`).
 */
export type FilterSummaryStyle = 'short' | 'words';

const NUMBER_FORMAT = new Intl.NumberFormat('en-US', { maximumFractionDigits: 20 });

/**
 * Writes a condition argument; in words, a number (or numeric string) gets thousands separators.
 */
function arg(value: unknown, style: FilterSummaryStyle): string {
  if (style === 'words') {
    let n = NaN;

    if (typeof value === 'number') {
      n = value;
    } else if (typeof value === 'string' && value.trim() !== '') {
      n = Number(value);
    }

    if (Number.isFinite(n)) {
      return NUMBER_FORMAT.format(n);
    }
  }

  return String(value);
}

const WORDS: Record<string, string> = {
  begins_with: 'begins with', ends_with: 'ends with', contains: 'contains', not_contains: 'does not contain',
};

const NO_ARGS: Record<string, string> = {
  empty: 'is empty',
  not_empty: 'is not empty',
  today: 'today',
  tomorrow: 'tomorrow',
  yesterday: 'yesterday',
  date_today: 'today',
  date_tomorrow: 'tomorrow',
  date_yesterday: 'yesterday',
  datetime_today: 'today',
  datetime_tomorrow: 'tomorrow',
  datetime_yesterday: 'yesterday',
  time_today: 'today',
  time_tomorrow: 'tomorrow',
  time_yesterday: 'yesterday',
};

/**
 * Strips the `intl_` prefix from a condition name.
 */
function baseName(name: string): string {
  return name.replace(/^intl_/, '');
}

/**
 * Writes the summary of one filter condition.
 */
function one(
  condition: { name: string; args: unknown[] }, distinctCount: number | (() => number), style: FilterSummaryStyle
): string {
  const name = baseName(condition.name);
  const [a, b] = condition.args;

  if (name === 'by_value') {
    const count = Array.isArray(a) ? a.length : 0;

    return `${count} of ${typeof distinctCount === 'function' ? distinctCount() : distinctCount}`;
  }

  // `not_between` ends with `_between` too, so it is checked first.
  if (name === 'not_between' || name.endsWith('_not_between')) {
    return style === 'words' ? `not between ${arg(a, style)} and ${arg(b, style)}` : `not ${String(a)}–${String(b)}`;
  }

  if (name === 'between' || name.endsWith('_between')) {
    return style === 'words' ? `between ${arg(a, style)} and ${arg(b, style)}` : `${String(a)}–${String(b)}`;
  }

  if (NO_ARGS[name]) {
    return NO_ARGS[name] as string;
  }

  const symbol = style === 'words' ? COMPARISON_WORDS[name] ?? SYMBOLS[name] : SYMBOLS[name];

  if (symbol) {
    if (style === 'words') {
      return `${symbol} ${arg(a, style)}`;
    }

    return `${symbol} ${String(a)}`;
  }

  if (WORDS[name]) {
    return `${WORDS[name]} "${String(a)}"`;
  }

  return name;
}

/**
 * Summarizes one exported Filters column entry: a short chip label by default (`> 1000`), or in
 * everyday words with `style: 'words'` (`greater than 1,000`). `distinctCount` (the column's distinct
 * value count) is read only by a by-value condition; pass a function to compute it lazily.
 */
export function summarizeFilter(
  entry: { operation: string; conditions: { name: string; args: unknown[] }[] },
  distinctCount: number | (() => number),
  style: FilterSummaryStyle = 'short',
): string {
  const joiner = entry.operation === 'conjunction' ? ' and ' : ' or ';

  return entry.conditions.map(c => one(c, distinctCount, style)).join(joiner);
}
