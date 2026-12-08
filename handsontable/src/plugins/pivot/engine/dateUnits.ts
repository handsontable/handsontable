import type { SourceRow } from './types';
import { dateTime } from './valueStore';

/**
 * A part of the calendar a date field can be grouped by (Excel's Group by units, without times).
 */
export type DateUnit = 'years' | 'quarters' | 'months' | 'days';

/**
 * Every date unit, coarse to fine.
 */
export const DATE_UNITS: readonly DateUnit[] = ['years', 'quarters', 'months', 'days'];

/**
 * The name of each unit, as the Group by menu and the added fields show it.
 */
export const DATE_UNIT_LABELS: Record<DateUnit, string> = {
  years: 'Years',
  quarters: 'Quarters',
  months: 'Months',
  days: 'Days',
};

const DAY = 86_400_000;
const LEAP_YEAR_START = Date.UTC(2000, 0, 1);
/**
 * Memoized unit keys per unit, by raw date string: a source has few distinct dates and many rows.
 */
const cache: Record<DateUnit, Map<string, number | null>> = {
  years: new Map(), quarters: new Map(), months: new Map(), days: new Map(),
};
const CACHE_LIMIT = 100_000;

/**
 * Computes the key of a date value for the given unit. Returns `null` for an unparseable date.
 */
function computeUnit(value: string, unit: DateUnit): number | null {
  const time = dateTime(value);

  if (time === null) {
    return null;
  }

  const date = new Date(time);
  const month = date.getUTCMonth();

  switch (unit) {
    case 'years': return date.getUTCFullYear();
    case 'quarters': return Math.floor(month / 3) + 1;
    case 'months': return month + 1;
    // Day of a leap year, so 1 March is day 61 in every year and 29 February has its own key.
    default: return Math.round((Date.UTC(2000, month, date.getUTCDate()) - LEAP_YEAR_START) / DAY) + 1;
  }
}

/**
 * Returns the unit key of a stored date (`dateTime`: ISO dates and date-times): the year, the quarter
 * (1–4), the month (1–12), or the day (1–366, the day of a leap year, so a day keeps its key in every
 * year). `null` for a blank or unreadable value.
 */
export function dateUnit(value: unknown, unit: DateUnit): number | null {
  if (typeof value !== 'string') {
    return null;
  }

  const memo = cache[unit];
  let key = memo.get(value);

  if (key === undefined) {
    key = computeUnit(value, unit);

    if (memo.size >= CACHE_LIMIT) {
      memo.clear();
    }

    memo.set(value, key);
  }

  return key;
}

const monthFormats = new Map<string, Intl.DateTimeFormat>();

/**
 * Returns the short month name in the given locale. Formatters are cached per locale.
 */
function shortMonth(month: number, locale: string): string {
  let format = monthFormats.get(locale);

  if (!format) {
    format = new Intl.DateTimeFormat(locale, { month: 'short', timeZone: 'UTC' });
    monthFormats.set(locale, format);
  }

  return format.format(Date.UTC(2000, month - 1, 1));
}

/**
 * Returns the label of a unit key, as Excel shows it: `2023`, `Qtr1`, `Jan` (short month in
 * `locale`), `1-Jan` (day, short month).
 */
export function dateUnitLabel(unit: DateUnit, key: number, locale = 'en-US'): string {
  switch (unit) {
    case 'years': return String(key);
    case 'quarters': return `Qtr${key}`;
    case 'months': return shortMonth(key, locale);
    default: {
      const date = new Date(LEAP_YEAR_START + ((key - 1) * DAY));

      return `${date.getUTCDate()}-${shortMonth(date.getUTCMonth() + 1, locale)}`;
    }
  }
}

/**
 * Adds calendar months to a UTC time, clamped to the end of the target month (31 January + 1 month
 * is the last day of February, not 2 March).
 */
function addMonths(time: number, months: number): number {
  const date = new Date(time);
  const day = date.getUTCDate();

  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months);

  const monthEnd = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();

  date.setUTCDate(Math.min(day, monthEnd));

  return date.getTime();
}

/**
 * Returns the earliest and latest readable date of `key` in `rows` (`Infinity`, `-Infinity` when none).
 */
function dateSpan(rows: readonly SourceRow[], key: string): { min: number; max: number } {
  let min = Infinity;
  let max = -Infinity;

  for (const row of rows) {
    const time = dateTime(row[key]);

    if (time !== null) {
      min = Math.min(min, time);
      max = Math.max(max, time);
    }
  }

  return { min, max };
}

/**
 * Returns the earliest readable date of `key` in `rows` (a time, read as UTC), or `null` when none.
 */
export function earliestDate(rows: readonly SourceRow[], key: string): number | null {
  const { min } = dateSpan(rows, key);

  return min === Infinity ? null : min;
}

const shortDateFormats = new Map<string, Intl.DateTimeFormat>();

/**
 * Returns the label of the item that holds the blank and unreadable dates of a grouped date field, as
 * newer Excel shows it: `<` and the field's earliest date as a short date in `locale` (`<1/3/2022`).
 */
export function beforeDateLabel(time: number, locale = 'en-US'): string {
  let format = shortDateFormats.get(locale);

  if (!format) {
    format = new Intl.DateTimeFormat(locale, { timeZone: 'UTC' });
    shortDateFormats.set(locale, format);
  }

  return `<${format.format(time)}`;
}

/**
 * Returns the name of the field a date grouping adds, as newer Excel names it: the unit and the date
 * field's label (`Years (Order date)`).
 */
export function groupedLabel(unit: DateUnit, dateLabel: string): string {
  return `${DATE_UNIT_LABELS[unit]} (${dateLabel})`;
}

/**
 * Returns the units a date field is grouped by when it is added to Rows or Columns, from its
 * earliest and latest date in `rows`, as Excel's automatic grouping does: dates in more than one
 * calendar year, or one full calendar year, give years, quarters, months; dates within one year
 * that span more than a month give months, days; anything shorter (or no readable date) none.
 */
export function autoDateUnits(rows: readonly SourceRow[], key: string): DateUnit[] {
  const { min, max } = dateSpan(rows, key);

  if (min === Infinity) {
    return [];
  }

  const first = new Date(min);
  const last = new Date(max);
  const sameYear = first.getUTCFullYear() === last.getUTCFullYear();
  const fullYear = first.getUTCMonth() === 0 && first.getUTCDate() === 1
    && last.getUTCMonth() === 11 && last.getUTCDate() === 31;

  if (!sameYear || fullYear) {
    return ['years', 'quarters', 'months'];
  }

  return max > addMonths(min, 1) ? ['months', 'days'] : [];
}
