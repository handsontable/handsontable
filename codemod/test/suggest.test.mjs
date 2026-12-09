import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import jscodeshift from 'jscodeshift';
import postcss from 'postcss';
import { SUGGESTERS, suggestionProblems } from '../src/lib/suggest/index.mjs';
import { printSuggestion } from '../src/lib/suggest/format.mjs';
import { suggestNumbroPattern } from '../src/lib/suggest/numbro.mjs';
import { suggestMomentDate, suggestMomentTime } from '../src/lib/suggest/moment.mjs';
import { suggestWrapperBorderCss, suggestWrapperBorderToken } from '../src/lib/suggest/wrapper-border.mjs';

/**
 * The input of a suggester for a `detect` match.
 *
 * @param {string|null} value The matched value.
 * @param {object} [siblings] The other keys of the object that holds it.
 * @param {object} [outer] The keys of the object one level up.
 * @param {object} [extra] More fields (`added`, `place`, `holder`).
 * @returns {object} The input.
 */
function input(value, siblings = {}, outer = {}, extra = {}) {
  return {
    value,
    siblings: new Map(Object.entries(siblings)),
    outer: new Map(Object.entries(outer)),
    added: new Set(),
    place: 'property',
    holder: { key: 'numericFormat', place: 'property' },
    ...extra,
  };
}

/**
 * Lines joined with line feeds.
 *
 * @param {...string} rows The lines.
 * @returns {string} The text.
 */
function lines(...rows) {
  return rows.join('\n');
}

/**
 * A `numericFormat:` property with the given options, one per line.
 *
 * @param {...string} entries The options as `key: value`.
 * @returns {string} The code.
 */
function numeric(...entries) {
  return lines('numericFormat: {', ...entries.map(entry => `  ${entry},`), '},');
}

const GROUPING = 'useGrouping: true';
const NO_GROUPING = 'useGrouping: false';
const ROUNDING = ['roundingMode: \'halfCeil\'', 'signDisplay: \'negative\''];
const DIGITS_2 = ['minimumFractionDigits: 2', 'maximumFractionDigits: 2', GROUPING, ...ROUNDING];
const DIGITS_2_PLAIN = ['minimumFractionDigits: 2', 'maximumFractionDigits: 2', NO_GROUPING, ...ROUNDING];
const ALL_DIGITS = ['minimumFractionDigits: 0', 'maximumFractionDigits: 20', GROUPING];
const ALL_DIGITS_PLAIN = ['minimumFractionDigits: 0', 'maximumFractionDigits: 20', NO_GROUPING];

/**
 * Whether a piece of code parses in the place it is meant for.
 *
 * @param {string} code The code.
 * @param {'property'|'jsx'|'object'|'css'} place Where it goes.
 * @returns {void}
 */
function assertParses(code, place) {
  if (place === 'css') {
    postcss.parse(code);

    return;
  }

  const wrapped = {
    property: `({\n  data: 'a',\n${code}\n  type: 'b',\n});`,
    jsx: `<Column\n  data="a"\n${code}\n  type="b"\n/>;`,
    object: `const value = (\n${code}\n);`,
  }[place];

  jscodeshift.withParser('tsx')(wrapped);
}

describe('suggestNumbroPattern()', () => {
  const cases = [
    ['0,0.00', {}, {}, numeric(...DIGITS_2)],
    // No decimals: Numbro did not round (1234.5 showed as 1,234.5), so every digit stays.
    ['0,0', {}, {}, numeric(...ALL_DIGITS)],
    ['0', {}, {}, numeric(...ALL_DIGITS_PLAIN)],
    ['0.00', {}, {}, numeric(...DIGITS_2_PLAIN)],
    ['0,0.[00]', {}, {}, numeric('minimumFractionDigits: 0', 'maximumFractionDigits: 2', GROUPING, ...ROUNDING)],
    ['0,0.000000', {}, {}, numeric('minimumFractionDigits: 6', 'maximumFractionDigits: 6', GROUPING, ...ROUNDING)],
    ['0.0%', {}, {}, numeric('style: \'percent\'', 'minimumFractionDigits: 1', 'maximumFractionDigits: 1',
      NO_GROUPING, ...ROUNDING)],
    ['0 %', {}, {}, numeric('style: \'percent\'', ...ALL_DIGITS_PLAIN)],
    ['$0,0.00', {}, {}, numeric('style: \'currency\'', 'currency: \'USD\'', ...DIGITS_2)],
    ['$ 0,0', { culture: 'en-US' }, {}, lines('locale: \'en-US\',',
      numeric('style: \'currency\'', 'currency: \'USD\'', ...ALL_DIGITS))],
    // The guide's own example, before the culture moved: the culture says which currency `$` is.
    ['0,0.00 $', { culture: 'de-DE' }, {}, lines('locale: \'de-DE\',',
      numeric('style: \'currency\'', 'currency: \'EUR\'', ...DIGITS_2))],
    // After `18.0.0/numeric-format-culture` moved it in this run: the locale of the column says it, once.
    ['0,0.00 $', {}, { locale: 'de-DE' }, numeric('style: \'currency\'', 'currency: \'EUR\'', ...DIGITS_2),
      { added: new Set(['locale']) }],
    ['$0,0', {}, { locale: 'ja-JP' }, numeric('style: \'currency\'', 'currency: \'JPY\'', ...ALL_DIGITS),
      { added: new Set(['locale']) }],
    // A locale the code had before: Numbro ignored it, so only an en-US one agrees with the dollar of 17.x.
    ['$0,0.00', {}, { locale: 'en-US' }, numeric('style: \'currency\'', 'currency: \'USD\'', ...DIGITS_2)],
    // A plain pattern needs no culture: the locale of the column stays as it is.
    ['0,0.00', {}, { locale: 'de-DE' }, numeric(...DIGITS_2)],
    ['0,0.00', { culture: 'pl-PL' }, {}, lines('locale: \'pl-PL\',', numeric(...DIGITS_2))],
    ['0,0.00', { culture: 'pl-PL' }, { locale: 'pl-PL' }, numeric(...DIGITS_2)],
    // In a JSX attribute: attribute syntax.
    ['0,0.00 $', { culture: 'de-DE' }, {}, lines('locale="de-DE"', 'numericFormat={{', '  style: \'currency\',',
      '  currency: \'EUR\',', '  minimumFractionDigits: 2,', '  maximumFractionDigits: 2,', '  useGrouping: true,',
      '  roundingMode: \'halfCeil\',', '  signDisplay: \'negative\',', '}}'),
    { holder: { key: 'numericFormat', place: 'jsx' } }],
    // A `NumericFormatOptions` object, or a key of a map of them: the object itself, the locale as a comment.
    ['0,0.00 $', { culture: 'de-DE' }, {}, lines('// Set locale: \'de-DE\' on the column or the grid.', '{',
      '  style: \'currency\',', '  currency: \'EUR\',', '  minimumFractionDigits: 2,', '  maximumFractionDigits: 2,',
      '  useGrouping: true,', '  roundingMode: \'halfCeil\',', '  signDisplay: \'negative\',', '}'),
    { holder: { key: 'eur', place: 'property' } }],
  ];

  for (const [pattern, siblings, outer, expected, extra] of cases) {
    it(`suggests options for ${JSON.stringify(pattern)} (${JSON.stringify({ siblings, outer })})`, () => {
      assert.equal(suggestNumbroPattern(input(pattern, siblings, outer, extra)), expected);
    });
  }

  it('reads the pattern from the object when the match is the object', () => {
    assert.equal(suggestNumbroPattern(input(null, { pattern: '0.0%' }, {}, {
      place: 'object',
      holder: { key: null, place: 'object' },
    })), lines('{', '  style: \'percent\',', '  minimumFractionDigits: 1,', '  maximumFractionDigits: 1,',
      `  ${NO_GROUPING},`, ...ROUNDING.map(entry => `  ${entry},`), '}'));
  });

  const none = [
    ['0.0a'], ['0o'], ['+0,0'], ['(0,0)'], ['00:00:00'], ['0,0.00 b'], ['0,0.00 $ %'], ['$0.0%'], ['0,0.0[0]'],
    ['00,0'], ['0,,0'], [''], ['0.'], ['0.[]'],
  ];

  for (const [pattern] of none) {
    it(`suggests nothing for ${JSON.stringify(pattern)}, which is outside the table`, () => {
      assert.equal(suggestNumbroPattern(input(pattern)), null);
    });
  }

  for (const [why, siblings, outer, extra] of [
    ['a culture Numbro did not ship', { culture: 'ar-SA' }, {}],
    ['a culture whose Numbro currency is not the one of its region', { culture: 'es-CO' }, {}],
    ['a culture it cannot read', { culture: null }, {}],
    ['a locale it cannot read', {}, { locale: null }, { added: new Set(['locale']) }],
    ['a locale the code had before, other than en-US', {}, { locale: 'de-DE' }],
    ['a culture and a locale that disagree', { culture: 'de-DE' }, { locale: 'en-US' }],
    ['a language without a region that Numbro did not ship', {}, { locale: 'de' }, { added: new Set(['locale']) }],
  ]) {
    it(`suggests no currency for ${why}`, () => {
      assert.equal(suggestNumbroPattern(input('$0,0.00', siblings, outer, extra)), null);
    });
  }

  it('suggests nothing for a plain pattern next to a culture it cannot read, which the code would drop', () => {
    assert.equal(suggestNumbroPattern(input('0,0.00', { culture: null })), null);
  });

  it('suggests nothing for a culture that is no locale tag, which Intl would reject as the locale', () => {
    assert.equal(suggestNumbroPattern(input('0,0', { culture: 'de_DE' })), null);
    assert.equal(suggestNumbroPattern(input('0,0', { culture: '' })), null);
  });

  it('suggests nothing when the numericFormat object may set a key the tool cannot see', () => {
    const opaque = { opaque: new Set(['siblings']) };

    assert.equal(suggestNumbroPattern(input('$0,0', {}, {}, opaque)), null);
    assert.equal(suggestNumbroPattern(input('0,0.00', {}, {}, opaque)), null);
  });

  it('suggests nothing from a column that may set a key the tool cannot see, when the code reads the column', () => {
    const opaque = { opaque: new Set(['outer']) };

    assert.equal(suggestNumbroPattern(input('$0,0', {}, {}, opaque)), null);
    assert.equal(suggestNumbroPattern(input('0,0', { culture: 'de-DE' }, {}, opaque)), null);
    // A plain pattern reads nothing of the column.
    assert.equal(suggestNumbroPattern(input('0,0.00', {}, {}, opaque)), numeric(...DIGITS_2));
  });

  it('suggests nothing without a pattern string', () => {
    assert.equal(suggestNumbroPattern(input(null)), null);
    assert.equal(suggestNumbroPattern(input(null, { pattern: null })), null);
  });
});

describe('suggestMomentDate()', () => {
  const options = (...entries) => lines('dateFormat: {', ...entries.map(entry => `  ${entry},`), '},');
  const note = '// The source data must be ISO 8601 dates, such as \'2024-09-22\'.';
  const padded = ['year: \'numeric\'', 'month: \'2-digit\'', 'day: \'2-digit\''];
  const cases = [
    ['DD/MM/YYYY', 'en-GB', padded],
    ['DD/MM/YY', 'en-GB', ['year: \'2-digit\'', 'month: \'2-digit\'', 'day: \'2-digit\'']],
    ['MM/DD/YYYY', 'en-US', padded],
    ['MM/DD/YY', 'en-US', ['year: \'2-digit\'', 'month: \'2-digit\'', 'day: \'2-digit\'']],
    ['M/D/YYYY', 'en-US', ['year: \'numeric\'', 'month: \'numeric\'', 'day: \'numeric\'']],
    ['M/D/YY', 'en-US', ['year: \'2-digit\'', 'month: \'numeric\'', 'day: \'numeric\'']],
    ['DD.MM.YYYY', 'de-DE', padded],
    ['DD.MM.YY', 'de-DE', ['year: \'2-digit\'', 'month: \'2-digit\'', 'day: \'2-digit\'']],
    ['D.M.YYYY', 'de-DE', ['year: \'numeric\'', 'month: \'numeric\'', 'day: \'numeric\'']],
    ['YYYY-MM-DD', 'sv-SE', padded],
    ['MMM D, YYYY', 'en-US', ['year: \'numeric\'', 'month: \'short\'', 'day: \'numeric\'']],
    ['MMMM D, YYYY', 'en-US', ['year: \'numeric\'', 'month: \'long\'', 'day: \'numeric\'']],
    ['D MMMM YYYY', 'en-GB', ['year: \'numeric\'', 'month: \'long\'', 'day: \'numeric\'']],
    ['ddd, MMM D, YYYY', 'en-US',
      ['weekday: \'short\'', 'year: \'numeric\'', 'month: \'short\'', 'day: \'numeric\'']],
    ['dddd, MMMM D, YYYY', 'en-US',
      ['weekday: \'long\'', 'year: \'numeric\'', 'month: \'long\'', 'day: \'numeric\'']],
  ];

  for (const [format, locale, entries] of cases) {
    it(`suggests ${locale} options for ${format}`, () => {
      assert.equal(suggestMomentDate(input(format)), lines(note, `locale: '${locale}',`, options(...entries)));
    });
  }

  it('keeps the locale of the column and says which one gives the order', () => {
    assert.equal(suggestMomentDate(input('DD/MM/YYYY', { locale: 'de-DE' })), lines(
      '// The locale option sets the order and the separators: en-GB shows DD/MM/YYYY.', note, options(...padded)));
  });

  it('says nothing about the order when the column already has the locale that gives it', () => {
    assert.equal(suggestMomentDate(input('DD/MM/YYYY', { locale: 'en-GB' })), lines(note, options(...padded)));
  });

  it('suggests nothing when the column may set a locale the tool cannot see (a spread, a computed key)', () => {
    assert.equal(suggestMomentDate(input('DD/MM/YYYY', {}, {}, { opaque: new Set(['siblings']) })), null);
  });

  it('writes attributes for a JSX element', () => {
    assert.equal(suggestMomentDate(input('DD.MM.YYYY', {}, {}, { place: 'jsx' })), lines(note, 'locale="de-DE"',
      'dateFormat={{', ...padded.map(entry => `  ${entry},`), '}}'));
  });

  // `L` and `LL` follow the global locale of Moment, which the tool cannot see.
  for (const format of ['YYYY/MM/DD', 'DD-MM-YYYY', 'D/M/YYYY', 'Do MMMM YYYY', 'D MMM YYYY', 'X', 'DD/MM/YYYY HH:mm',
    '[Day] DD', 'dd/mm/yyyy', '', 'H:mm', 'L', 'LL']) {
    it(`suggests nothing for ${JSON.stringify(format)}, which no locale of the table shows the same way`, () => {
      assert.equal(suggestMomentDate(input(format)), null);
    });
  }

  it('suggests nothing without a format string', () => {
    assert.equal(suggestMomentDate(input(null)), null);
  });
});

describe('suggestMomentTime()', () => {
  const options = (...entries) => lines('timeFormat: {', ...entries.map(entry => `  ${entry},`), '},');
  const note = '// The source data must be 24-hour times, such as \'14:30:00\'.';
  const cases = [
    ['HH:mm', ['hour: \'2-digit\'', 'minute: \'2-digit\'', 'hour12: false']],
    ['HH:mm:ss', ['hour: \'2-digit\'', 'minute: \'2-digit\'', 'second: \'2-digit\'', 'hour12: false']],
    ['h:mm A', ['hour: \'numeric\'', 'minute: \'2-digit\'', 'hour12: true']],
    ['h:mm a', ['hour: \'numeric\'', 'minute: \'2-digit\'', 'hour12: true']],
    ['h:mm:ss A', ['hour: \'numeric\'', 'minute: \'2-digit\'', 'second: \'2-digit\'', 'hour12: true']],
    ['h:mm:ss a', ['hour: \'numeric\'', 'minute: \'2-digit\'', 'second: \'2-digit\'', 'hour12: true']],
    ['hh:mm A', ['hour: \'2-digit\'', 'minute: \'2-digit\'', 'hour12: true']],
    ['hh:mm a', ['hour: \'2-digit\'', 'minute: \'2-digit\'', 'hour12: true']],
    ['hh:mm:ss A', ['hour: \'2-digit\'', 'minute: \'2-digit\'', 'second: \'2-digit\'', 'hour12: true']],
    ['hh:mm:ss a', ['hour: \'2-digit\'', 'minute: \'2-digit\'', 'second: \'2-digit\'', 'hour12: true']],
  ];

  // The lowercase `a` gets a note: Intl has no option for the letter case of the day period.
  const dayPeriod = '// The locale spells the day period: en-US shows \'PM\' where the Moment token a showed \'pm\'.';

  for (const [format, entries] of cases) {
    it(`suggests options for ${format}`, () => {
      const notes = format.endsWith(' a') ? [dayPeriod, note] : [note];

      assert.equal(suggestMomentTime(input(format)), lines(...notes, options(...entries)));
    });
  }

  // A fraction of a second has a separator that follows the locale (`14:30:07,123` in de-DE).
  for (const format of ['H:mm', 'h:mm', 'HH:mm A', 'mm:ss', 'HH.mm', 'LT', 'HH:mm:ss.SS', 'HH:mm:ss.SSS', '']) {
    it(`suggests nothing for ${JSON.stringify(format)}`, () => {
      assert.equal(suggestMomentTime(input(format)), null);
    });
  }
});

describe('suggestWrapperBorderCss()', () => {
  const css = (selector, declarations, extra = {}) => suggestWrapperBorderCss({
    selector, declarations: new Map(Object.entries(declarations)), ...extra,
  });
  const both = { '--ht-wrapper-border-width': '1px', '--ht-wrapper-border-color': '#a0aec0' };

  it('joins the theme class with the root wrapper and uses the width and color of the block', () => {
    assert.equal(css('.ht-theme-main', both),
      lines('.ht-theme-main.ht-root-wrapper {', '  box-shadow: 0 0 0 1px #a0aec0;', '}'));
  });

  it('uses the base border color when the block sets no color', () => {
    assert.equal(css('.ht-theme-horizon-dark', { '--ht-wrapper-border-width': '2px' }),
      lines('.ht-theme-horizon-dark.ht-root-wrapper {', '  box-shadow: 0 0 0 2px var(--ht-border-color);', '}'));
  });

  it('reads each part of a selector list, ancestors included', () => {
    assert.equal(css('.ht-theme-main,\n  .app .ht-theme-main-dark', both), lines(
      '.ht-theme-main.ht-root-wrapper,',
      '.app .ht-theme-main-dark.ht-root-wrapper {',
      '  box-shadow: 0 0 0 1px #a0aec0;',
      '}'));
  });

  it('keeps a value it cannot evaluate as it is', () => {
    assert.equal(css('.ht-theme-main', {
      '--ht-wrapper-border-width': 'calc(var(--border) * 2)',
      '--ht-wrapper-border-color': '$gray',
    }), lines('.ht-theme-main.ht-root-wrapper {', '  box-shadow: 0 0 0 calc(var(--border) * 2) $gray;', '}'));
  });

  for (const [why, selector, declarations, extra] of [
    ['no width (the default drew nothing)', '.ht-theme-main', { '--ht-wrapper-border-color': 'red' }],
    ['a zero width', '.ht-theme-main', { '--ht-wrapper-border-width': '0' }],
    ['a width of none', '.ht-theme-main', { '--ht-wrapper-border-width': 'none' }],
    ['a width keyword', '.ht-theme-main', { '--ht-wrapper-border-width': 'thin' }],
    ['two widths', '.ht-theme-main', { '--ht-wrapper-border-width': 'var(--a) var(--b)' }],
    // Every 17.x theme set the width to 0px on its class, which sits on the root wrapper.
    [':root, which the theme class overrode', ':root', both],
    ['html', 'html', both],
    ['an ancestor of the grid', '.dashboard', both],
    ['one part of a list that is no theme class', '.ht-theme-main, .app', both],
    ['the grid element inside the wrapper', '.handsontable', both],
    ['a theme class with another class, which 18.0 never puts on the wrapper', '.ht-theme-main.my-grid', both],
    ['an attribute selector', '[class*=ht-theme-main]', both],
    ['a nested selector', '&.dark', both],
    ['an interpolated selector', '.ht-theme-#{$name}', both],
    ['a pseudo-element', '.ht-theme-main::after', both],
    ['no selector', null, both],
    ['a scoped stylesheet', '.ht-theme-main', both, { scoped: true }],
    ['a color set in another rule of the sheet', '.ht-theme-main', { '--ht-wrapper-border-width': '1px' },
      { elsewhere: new Set(['--ht-wrapper-border-color']) }],
    ['a color set by another rule with the same selector', '.ht-theme-main', both,
      { elsewhere: new Set(['--ht-wrapper-border-color']), sameSelector: new Set(['--ht-wrapper-border-color']) }],
    ['a width set by another rule with the same selector', '.ht-theme-main', both,
      { elsewhere: new Set(['--ht-wrapper-border-width']), sameSelector: new Set(['--ht-wrapper-border-width']) }],
  ]) {
    it(`suggests nothing for ${why}`, () => {
      assert.equal(css(selector, declarations, extra), null);
    });
  }

  it('keeps its own color when a rule with another selector sets one too', () => {
    assert.equal(css('.ht-theme-main', both, { elsewhere: new Set(['--ht-wrapper-border-color']) }),
      lines('.ht-theme-main.ht-root-wrapper {', '  box-shadow: 0 0 0 1px #a0aec0;', '}'));
  });
});

describe('suggestWrapperBorderToken()', () => {
  const token = (themeName, tokens) => suggestWrapperBorderToken({
    themeName,
    tokens: new Map(Object.entries(tokens)),
  });

  it('turns the tokens into CSS the way the theme engine does', () => {
    assert.equal(token('my-theme', {
      wrapperBorderWidth: '1px',
      wrapperBorderColor: ['colors.palette.200', 'colors.palette.700'],
    }), lines('.ht-theme-my-theme.ht-root-wrapper {',
      '  box-shadow: 0 0 0 1px light-dark(var(--ht-colors-palette-200), var(--ht-colors-palette-700));', '}'));
    assert.equal(token('brand', { wrapperBorderWidth: 'sizing.size_1', wrapperBorderColor: '#A0AEC0' }),
      lines('.ht-theme-brand.ht-root-wrapper {', '  box-shadow: 0 0 0 var(--ht-sizing-size-1) #A0AEC0;', '}'));
    assert.equal(token('brand', { wrapperBorderWidth: '1px', wrapperBorderColor: 'tokens.borderColor' }),
      lines('.ht-theme-brand.ht-root-wrapper {', '  box-shadow: 0 0 0 1px var(--ht-border-color);', '}'));
  });

  it('uses the base border color when the theme sets no color', () => {
    assert.equal(token('brand', { wrapperBorderWidth: '1px' }),
      lines('.ht-theme-brand.ht-root-wrapper {', '  box-shadow: 0 0 0 1px var(--ht-border-color);', '}'));
  });

  for (const [why, name, tokens] of [
    ['an unknown theme name', null, { wrapperBorderWidth: '1px' }],
    ['a theme name that is no class name', 'my theme', { wrapperBorderWidth: '1px' }],
    ['no width', 'brand', { wrapperBorderColor: 'red' }],
    ['a zero width', 'brand', { wrapperBorderWidth: '0px' }],
    ['a width it cannot read', 'brand', { wrapperBorderWidth: null }],
    ['a light and dark pair of widths, which is no length', 'brand', { wrapperBorderWidth: ['1px', '2px'] }],
    ['a color it cannot read', 'brand', { wrapperBorderWidth: '1px', wrapperBorderColor: null }],
  ]) {
    it(`suggests nothing for ${why}`, () => {
      assert.equal(token(name, tokens), null);
    });
  }
});

describe('printSuggestion()', () => {
  const parts = { name: 'numericFormat', entries: [['style', 'percent']], siblings: [['locale', 'a"b']], notes: ['N'] };

  it('writes a property, a JSX attribute, or an object', () => {
    assert.equal(printSuggestion('property', parts),
      lines('// N', 'locale: \'a"b\',', 'numericFormat: {', '  style: \'percent\',', '},'));
    assert.equal(printSuggestion('jsx', parts),
      lines('// N', 'locale="a&quot;b"', 'numericFormat={{', '  style: \'percent\',', '}}'));
    assert.equal(printSuggestion('object', parts),
      lines('// N', '// Set locale: \'a"b\' on the column or the grid.', '{', '  style: \'percent\',', '}'));
  });
});

describe('every suggestion', () => {
  const numbro = ['0,0.00', '0,0', '0', '0.00', '0,0.[00]', '0.0%', '0 %', '$0,0.00', '0,0.00 $', '$ 0,0'];
  const dates = ['DD/MM/YYYY', 'MM/DD/YY', 'D.M.YYYY', 'YYYY-MM-DD', 'MMM D, YYYY', 'dddd, MMMM D, YYYY'];
  const times = ['HH:mm', 'h:mm:ss a', 'hh:mm A'];
  const places = [
    ['property', { place: 'property', holder: { key: 'numericFormat', place: 'property' } }],
    ['jsx', { place: 'jsx', holder: { key: 'numericFormat', place: 'jsx' } }],
    ['object', { place: 'object', holder: { key: null, place: 'object' } }],
  ];

  it('parses in the place it is meant for, with a key before and after it', () => {
    for (const [place, extra] of places) {
      for (const pattern of numbro) {
        assertParses(suggestNumbroPattern(input(pattern, { culture: 'de-DE' }, {}, extra)), place);
      }

      if (place !== 'object') {
        dates.forEach(format => assertParses(suggestMomentDate(input(format, { locale: 'pl-PL' }, {}, extra)), place));
        dates.forEach(format => assertParses(suggestMomentDate(input(format, {}, {}, extra)), place));
        times.forEach(format => assertParses(suggestMomentTime(input(format, {}, {}, extra)), place));
      }
    }

    assertParses(suggestWrapperBorderCss({
      selector: '.ht-theme-main, .app .ht-theme-dark',
      declarations: new Map([['--ht-wrapper-border-width', '1px']]),
    }), 'css');
  });

  it('holds options that Intl takes as they are written', () => {
    const objectOf = (text) => {
      const body = text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);

      // eslint-disable-next-line no-new-func
      return Function(`return (${body});`)();
    };

    for (const pattern of numbro) {
      const options = objectOf(suggestNumbroPattern(input(pattern)));
      const resolved = new Intl.NumberFormat('en-US', options).resolvedOptions();

      // `useGrouping: true` resolves to `'always'`, which groups four-digit numbers in every locale.
      Object.entries(options).forEach(([key, value]) => {
        assert.equal(resolved[key], key === 'useGrouping' && value === true ? 'always' : value, `${pattern}: ${key}`);
      });
    }

    for (const format of [...dates, ...times]) {
      const suggest = times.includes(format) ? suggestMomentTime : suggestMomentDate;
      const options = objectOf(suggest(input(format, { locale: 'en-US' })));
      const resolved = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...options }).resolvedOptions();

      Object.entries(options).filter(([key]) => key !== 'hour12')
        .forEach(([key, value]) => assert.equal(resolved[key], value, `${format}: ${key}`));
      assert.equal(resolved.hour12 ?? false, options.hour12 ?? false, `${format}: hour12`);
    }
  });

  // The output of Intl differs between ICU versions (spaces, `Sep` and `Sept`) except for the numeric dates, which
  // every version writes the same way: these pin the order and separators the table claims for them.
  it('shows the numeric dates of the table in the order and with the separators of the Moment format', () => {
    const date = Date.UTC(2023, 8, 5);
    const objectOf = (text) => {
      const body = text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);

      // eslint-disable-next-line no-new-func
      return Function(`return (${body});`)();
    };

    for (const [format, expected] of [['DD/MM/YYYY', '05/09/2023'], ['MM/DD/YYYY', '09/05/2023'],
      ['M/D/YY', '9/5/23'], ['DD.MM.YYYY', '05.09.2023'], ['D.M.YYYY', '5.9.2023'], ['YYYY-MM-DD', '2023-09-05']]) {
      const code = suggestMomentDate(input(format));
      const locale = /locale: '([^']+)'/.exec(code)[1];

      assert.equal(new Intl.DateTimeFormat(locale, { timeZone: 'UTC', ...objectOf(code) }).format(date), expected);
    }
  });
});

describe('the suggester registry', () => {
  it('names every suggester with the kinds of rule that can use it', () => {
    assert.deepEqual(Object.keys(SUGGESTERS).sort(), ['moment-date-format', 'moment-time-format', 'numbro-pattern',
      'wrapper-border-css', 'wrapper-border-token']);
  });

  it('checks the suggest field of a rule', () => {
    const rule = { id: '18.0.0/x', kind: 'detect', safe: false };

    assert.deepEqual(suggestionProblems({ ...rule, suggest: 'numbro-pattern' }), []);
    assert.match(suggestionProblems({ ...rule, suggest: 'nope' }).join(), /unknown suggester "nope"/);
    assert.match(suggestionProblems({ ...rule, suggest: 'wrapper-border-css' }).join(), /cssVariable/);
    assert.match(suggestionProblems({
      id: '18.0.0/y',
      kind: 'cssVariable',
      safe: true,
      from: '--a',
      to: '--b',
      suggest: 'wrapper-border-css',
    }).join(), /rewrites/);
  });
});
