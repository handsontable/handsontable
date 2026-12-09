import { printSuggestion } from './format.mjs';

/**
 * The Numbro patterns the tool translates, and nothing else: an optional currency sign (`$`, before or after, with or
 * without a space), `0` or `0,0` (digit grouping), fixed decimals (`.00`) or optional ones (`.[00]`), and an optional
 * percent sign. Every other Numbro feature (`a` for abbreviations, `o` for ordinals, `b` for bytes, `+` and `(` for
 * signs, `:` for times) has no `Intl.NumberFormat` counterpart, so such a pattern gets no suggestion. The place and the
 * spacing of the currency and percent signs follow the locale in `Intl.NumberFormat`, not the pattern.
 */
const PATTERN = /^(\$ ?)?(0(?:,0)?)(?:\.(0+)|\.\[(0+)\])?( ?%)?( ?\$)?$/;

/**
 * The currency that `$` showed for each culture of Numbro 2.5, the version Handsontable 17.1 shipped, taken from the
 * `currency.code` of its language files. Numbro read `$` as the currency of the culture, so `'0,0.00 $'` with `de-DE`
 * showed euros. `en-US` is Numbro's built-in culture. Four cultures are left out because their Numbro code is not the
 * currency of the region (`es-CO` and `fr-CA` hold EUR and USD, `ko-KR` holds KPW, `es-SV` holds SVC), so no
 * `Intl.NumberFormat` currency both shows what 17.x showed and makes sense. A culture outside the table gets no
 * currency suggestion: Numbro did not ship it.
 */
const CULTURE_CURRENCY = new Map(Object.entries({
  'en-US': 'USD',
  bg: 'BGN',
  'cs-CZ': 'CZK',
  'da-DK': 'DKK',
  'de-AT': 'EUR',
  'de-CH': 'CHF',
  'de-DE': 'EUR',
  'de-LI': 'CHF',
  el: 'EUR',
  'en-AU': 'AUD',
  'en-GB': 'GBP',
  'en-IE': 'EUR',
  'en-NZ': 'NZD',
  'en-ZA': 'ZAR',
  'es-AR': 'ARS',
  'es-CL': 'CLP',
  'es-CR': 'CRC',
  'es-ES': 'EUR',
  'es-MX': 'MXN',
  'es-NI': 'NIO',
  'es-PE': 'PEN',
  'es-PR': 'USD',
  'et-EE': 'EUR',
  'fa-IR': 'IRR',
  'fi-FI': 'EUR',
  'fil-PH': 'PHP',
  'fr-CH': 'CHF',
  'fr-FR': 'EUR',
  'he-IL': 'ILS',
  'hu-HU': 'HUF',
  id: 'IDR',
  'it-CH': 'CHF',
  'it-IT': 'EUR',
  'ja-JP': 'JPY',
  'lv-LV': 'EUR',
  'nb-NO': 'NOK',
  nb: 'NOK',
  'nl-BE': 'EUR',
  'nl-NL': 'EUR',
  nn: 'NOK',
  'pl-PL': 'PLN',
  'pt-BR': 'BRL',
  'pt-PT': 'EUR',
  'ro-RO': 'RON',
  ro: 'RON',
  'ru-RU': 'RUB',
  'ru-UA': 'UAH',
  'sk-SK': 'EUR',
  sl: 'EUR',
  'sr-Cyrl-RS': 'RSD',
  'sv-SE': 'SEK',
  'th-TH': 'THB',
  'tr-TR': 'TRY',
  'uk-UA': 'UAH',
  'zh-CN': 'CNY',
  'zh-MO': 'MOP',
  'zh-SG': 'SGD',
  'zh-TW': 'TWD',
}));

/**
 * The culture Numbro used when the options named none. Handsontable 17.x passed no other, whatever `locale` said.
 */
const DEFAULT_CULTURE = 'en-US';

/**
 * The culture whose currency `$` showed in 17.x, as far as the tool can tell, or `undefined` when it cannot.
 *
 * - A `culture` next to the pattern is it, when the column or grid sets no other `locale`.
 * - A `locale` of the column that this run wrote (`18.0.0/numeric-format-culture` moved the culture there) is it.
 * - A `locale` the code already had says nothing about 17.x, where Numbro ignored it: only `en-US` agrees with
 *   Numbro's default, any other value is unknown.
 * - With neither, it is Numbro's default.
 *
 * @param {import('./index.mjs').DetectInput} input The keys around the match.
 * @returns {string|null|undefined} The culture, `null` for one the tool cannot read, `undefined` for a conflict.
 */
function cultureOf({ siblings, outer, added }) {
  const locale = outer.has('locale') ? outer.get('locale') : undefined;

  if (siblings.has('culture')) {
    const culture = siblings.get('culture');

    return locale === undefined || locale === culture ? culture : undefined;
  }

  if (locale === undefined) {
    return DEFAULT_CULTURE;
  }

  return added?.has('locale') || locale === DEFAULT_CULTURE ? locale : undefined;
}

/**
 * Whether a culture is a tag `Intl` takes as a locale (`de-DE`, not `de_DE`), so the suggestion can name it.
 *
 * @param {string} tag The culture.
 * @returns {boolean} `true` for a valid tag.
 */
function isLocaleTag(tag) {
  try {
    return Intl.getCanonicalLocales(tag).length === 1;
  } catch {
    return false;
  }
}

/**
 * Suggest `Intl.NumberFormat` options for a Numbro `numericFormat.pattern`.
 *
 * A pattern with decimals gives both fraction digit counts, because `Intl.NumberFormat` has other defaults for each
 * style and the numeric renderer uses `numericFormat` as given. A pattern with no decimals did not round in Numbro
 * (`'0,0'` showed 1234.5 as `1,234.5`), so it gives `maximumFractionDigits: 20`, which shows every digit too.
 * `useGrouping` is always set: `true` groups four-digit numbers too, as Numbro did, where the default of some locales
 * (`pl-PL`, `es-ES`) does not. A pattern with decimals also gives `roundingMode: 'halfCeil'`, because Numbro rounded a
 * negative tie toward zero (-1.005 to `-1.00`), and `signDisplay: 'negative'`, because Numbro showed no sign on a
 * number that rounds to zero (`0.00`, not `-0.00`). The
 * suggestion names `locale` only while the culture still sits in `numericFormat`, so it never asks for a second one.
 * A culture the tool cannot read, or one that is no locale tag (`de_DE`), gives no suggestion, because the code would
 * drop it or name a `locale` that `Intl` rejects. A spread, a computed key, or a getter in the `numericFormat` object
 * gives none, because it may set the culture; one in the column does so for a pattern whose code reads the column (a
 * currency, a culture to move to `locale`). A currency pattern also needs
 * the culture of 17.x (`cultureOf()`): without it the currency would be a guess.
 *
 * The code is the `numericFormat` key with its `locale` sibling when the pattern sits in a `numericFormat` (or the
 * attribute of a JSX element), and the bare options object otherwise (a `NumericFormatOptions` constant, an entry of
 * a map of them), where a `locale` turns into a comment that says where to set it.
 *
 * @param {import('./index.mjs').DetectInput} input The matched value and the keys around it. The pattern is the value
 * of the match, or the `pattern` key of the object that matched.
 * @returns {string|null} The suggested code, or `null` for a pattern outside the table.
 */
export function suggestNumbroPattern(input) {
  const { value, siblings } = input;
  const holder = input.holder ?? { key: 'numericFormat', place: 'property' };
  const shape = holder.key === 'numericFormat' ? holder.place : 'object';
  const pattern = value ?? siblings.get('pattern') ?? null;
  const parts = typeof pattern === 'string' ? PATTERN.exec(pattern) : null;

  if (!parts) {
    return null;
  }

  const [, before, integer, fixed, optional, percent, after] = parts;
  const currency = before !== undefined || after !== undefined;
  const opaque = input.opaque ?? new Set();

  if (opaque.has('siblings')) {
    return null;
  }

  if ((before !== undefined && after !== undefined) || (currency && percent !== undefined)) {
    return null;
  }

  const inner = siblings.has('culture') ? siblings.get('culture') : undefined;

  if (inner === null || (inner !== undefined && !isLocaleTag(inner))) {
    return null;
  }

  if (opaque.has('outer') && (currency || inner !== undefined)) {
    return null;
  }

  const entries = [];

  if (percent !== undefined) {
    entries.push(['style', 'percent']);
  }

  if (currency) {
    const culture = cultureOf(input);
    const code = typeof culture === 'string' ? CULTURE_CURRENCY.get(culture) : undefined;

    if (code === undefined) {
      return null;
    }

    entries.push(['style', 'currency'], ['currency', code]);
  }

  if (fixed === undefined && optional === undefined) {
    entries.push(['minimumFractionDigits', 0], ['maximumFractionDigits', 20]);
  } else {
    const digits = (fixed ?? optional).length;

    entries.push(['minimumFractionDigits', optional === undefined ? digits : 0], ['maximumFractionDigits', digits]);
  }

  entries.push(['useGrouping', integer !== '0']);

  if (fixed !== undefined || optional !== undefined) {
    entries.push(['roundingMode', 'halfCeil'], ['signDisplay', 'negative']);
  }

  return printSuggestion(shape, {
    name: 'numericFormat',
    entries,
    siblings: inner !== undefined && !input.outer.has('locale') ? [['locale', inner]] : [],
  });
}
