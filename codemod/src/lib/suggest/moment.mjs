import { printSuggestion } from './format.mjs';

const NUMERIC = ['year', 'numeric'];
const SHORT_YEAR = ['year', '2-digit'];
const PADDED_MONTH = ['month', '2-digit'];
const PADDED_DAY = ['day', '2-digit'];
const MONTH = ['month', 'numeric'];
const DAY = ['day', 'numeric'];

/**
 * The Moment date formats the tool translates, each with the `Intl.DateTimeFormat` options and the locale that show a
 * date the same way. `Intl` options carry no order and no separators, the locale decides them, so a format is in the
 * table only when a locale shows it exactly (checked with the ICU of Node 22 on 5 September 2023; a short month
 * is left out where `en-GB` writes `Sept`). Any other format gets no suggestion: the order would change. `L` and
 * `LL` are left out too, because they follow the global locale of Moment, which the tool cannot see.
 */
const DATE_FORMATS = new Map([
  ['DD/MM/YYYY', ['en-GB', [NUMERIC, PADDED_MONTH, PADDED_DAY]]],
  ['DD/MM/YY', ['en-GB', [SHORT_YEAR, PADDED_MONTH, PADDED_DAY]]],
  ['MM/DD/YYYY', ['en-US', [NUMERIC, PADDED_MONTH, PADDED_DAY]]],
  ['MM/DD/YY', ['en-US', [SHORT_YEAR, PADDED_MONTH, PADDED_DAY]]],
  ['M/D/YYYY', ['en-US', [NUMERIC, MONTH, DAY]]],
  ['M/D/YY', ['en-US', [SHORT_YEAR, MONTH, DAY]]],
  ['DD.MM.YYYY', ['de-DE', [NUMERIC, PADDED_MONTH, PADDED_DAY]]],
  ['DD.MM.YY', ['de-DE', [SHORT_YEAR, PADDED_MONTH, PADDED_DAY]]],
  ['D.M.YYYY', ['de-DE', [NUMERIC, MONTH, DAY]]],
  ['YYYY-MM-DD', ['sv-SE', [NUMERIC, PADDED_MONTH, PADDED_DAY]]],
  ['MMM D, YYYY', ['en-US', [NUMERIC, ['month', 'short'], DAY]]],
  ['MMMM D, YYYY', ['en-US', [NUMERIC, ['month', 'long'], DAY]]],
  ['D MMMM YYYY', ['en-GB', [NUMERIC, ['month', 'long'], DAY]]],
  ['ddd, MMM D, YYYY', ['en-US', [['weekday', 'short'], NUMERIC, ['month', 'short'], DAY]]],
  ['dddd, MMMM D, YYYY', ['en-US', [['weekday', 'long'], NUMERIC, ['month', 'long'], DAY]]],
]);

const HOUR = ['hour', '2-digit'];
const MINUTE = ['minute', '2-digit'];
const SECOND = ['second', '2-digit'];
const H24 = ['hour12', false];
const H12 = ['hour12', true];

/**
 * The Moment time formats the tool translates. A time has one order in every locale, so the table names no locale:
 * the locale only spells the day period (`PM` or `pm`). An unpadded `H` is left out, because `Intl` pads a 24-hour
 * hour, and so is a 12-hour format without `a` or `A`, because `Intl` always shows the day period. Fractions of a
 * second are left out, because their separator follows the locale (`14:30:07,123` in `de-DE`).
 */
const TIME_FORMATS = new Map([
  ['HH:mm', [HOUR, MINUTE, H24]],
  ['HH:mm:ss', [HOUR, MINUTE, SECOND, H24]],
  ['h:mm A', [['hour', 'numeric'], MINUTE, H12]],
  ['h:mm a', [['hour', 'numeric'], MINUTE, H12]],
  ['h:mm:ss A', [['hour', 'numeric'], MINUTE, SECOND, H12]],
  ['h:mm:ss a', [['hour', 'numeric'], MINUTE, SECOND, H12]],
  ['hh:mm A', [HOUR, MINUTE, H12]],
  ['hh:mm a', [HOUR, MINUTE, H12]],
  ['hh:mm:ss A', [HOUR, MINUTE, SECOND, H12]],
  ['hh:mm:ss a', [HOUR, MINUTE, SECOND, H12]],
]);

/**
 * Suggest `Intl.DateTimeFormat` options for a Moment `dateFormat`.
 *
 * The suggestion sets the `locale` that shows the old order, unless the object that holds `dateFormat` sets a
 * `locale` already: then it keeps that one and says which locale gives the old order. An object with a spread, a
 * computed key, or a getter gets none, because it may set a `locale` the tool cannot see. It reminds that the source
 * data must be ISO 8601, because 18.0 parses nothing else.
 *
 * @param {import('./index.mjs').DetectInput} input The matched value and the keys around it.
 * @returns {string|null} The suggested code, or `null` for a format outside the table.
 */
export function suggestMomentDate({ value, siblings, opaque, place: shape = 'property' }) {
  const found = typeof value === 'string' ? DATE_FORMATS.get(value) : undefined;

  if (!found || opaque?.has('siblings')) {
    return null;
  }

  const [locale, entries] = found;
  const notes = [];

  if (siblings.has('locale') && siblings.get('locale') !== locale) {
    notes.push(`The locale option sets the order and the separators: ${locale} shows ${value}.`);
  }

  notes.push('The source data must be ISO 8601 dates, such as \'2024-09-22\'.');

  return printSuggestion(shape, {
    name: 'dateFormat',
    entries,
    siblings: siblings.has('locale') ? [] : [['locale', locale]],
    notes,
  });
}

/**
 * Suggest `Intl.DateTimeFormat` options for a Moment `timeFormat`. It reminds that the source data must
 * be 24-hour times, because 18.0 parses nothing else, and, for the lowercase token `a`, that the locale spells the day
 * period (`Intl` has no option for its letter case).
 *
 * @param {import('./index.mjs').DetectInput} input The matched value and the keys around it.
 * @returns {string|null} The suggested code, or `null` for a format outside the table.
 */
export function suggestMomentTime({ value, place: shape = 'property' }) {
  const entries = typeof value === 'string' ? TIME_FORMATS.get(value) : undefined;

  if (!entries) {
    return null;
  }

  const notes = [];

  if (value.endsWith(' a')) {
    notes.push('The locale spells the day period: en-US shows \'PM\' where the Moment token a showed \'pm\'.');
  }

  notes.push('The source data must be 24-hour times, such as \'14:30:00\'.');

  return printSuggestion(shape, {
    name: 'timeFormat',
    entries,
    notes,
  });
}
