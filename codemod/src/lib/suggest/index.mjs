import { rewrites } from '../safety.mjs';
import { suggestMomentDate, suggestMomentTime } from './moment.mjs';
import { suggestNumbroPattern } from './numbro.mjs';
import { suggestWrapperBorderCss, suggestWrapperBorderToken } from './wrapper-border.mjs';

/**
 * What a suggester of a `detect` rule reads about one match.
 *
 * @typedef {object} DetectInput
 * @property {string|null} value The string value of the matched key (a literal, or a `const` one hop away), `null`
 * when the match is an object or the value is no string the tool can read.
 * @property {Map<string, string|null>} siblings The keys of the object (or JSX element) that holds the match: the
 * string value of each, `null` for a key whose value is no string the tool can read. For a match on an object, its
 * own keys.
 * @property {Map<string, string|null>} outer The same for the object one level up (the column of a `numericFormat`).
 * @property {Set<'siblings'|'outer'>} [opaque] The levels whose object may set a key the tool cannot name (a spread,
 * a computed key, a getter): a suggester that reads a key of that level gives no suggestion, because the key may be
 * set there.
 * @property {Set<string>} [added] The keys of `outer` that this run wrote, such as the `locale` that
 * `18.0.0/numeric-format-culture` moved from `numericFormat.culture`. A key the code had before says nothing about
 * what an earlier rule moved.
 * @property {import('./format.mjs').SuggestionShape} [place] Where the matched key stands: `property` (an object
 * literal), `jsx` (an attribute), or `object` for a match on a whole object.
 * @property {{key: string|null, place: import('./format.mjs').SuggestionShape}} [holder] The key that holds the
 * object of the match (`numericFormat` for a `pattern`) and where it stands; `key` is `null` when the object is no
 * value of a key.
 */

/**
 * The suggesters a rule can name in its `suggest` field, each with the rule kinds that call it. A suggester is a pure
 * function from what the transform read at one spot to the code it suggests there, or `null` when the value is outside
 * its table. A suggestion goes to the report only, never into a file.
 */
export const SUGGESTERS = Object.freeze({
  'numbro-pattern': { kinds: ['detect'], suggest: suggestNumbroPattern },
  'moment-date-format': { kinds: ['detect'], suggest: suggestMomentDate },
  'moment-time-format': { kinds: ['detect'], suggest: suggestMomentTime },
  'wrapper-border-css': { kinds: ['cssVariable'], suggest: suggestWrapperBorderCss },
  'wrapper-border-token': { kinds: ['themeToken'], suggest: suggestWrapperBorderToken },
});

/**
 * Check the `suggest` field of a rule: the name of a suggester that serves the rule's kind, on a rule that does not
 * rewrite (a suggestion is code the tool did not write).
 *
 * @param {import('../../types.mjs').Rule} rule The rule.
 * @returns {string[]} Problem descriptions, empty when the field is valid or absent.
 */
export function suggestionProblems(rule) {
  if (rule.suggest === undefined) {
    return [];
  }

  const entry = Object.hasOwn(SUGGESTERS, rule.suggest) ? SUGGESTERS[rule.suggest] : null;

  if (!entry) {
    const known = Object.keys(SUGGESTERS).join(', ');

    return [`field "suggest" names the unknown suggester "${rule.suggest}" (known: ${known})`];
  }

  if (!entry.kinds.includes(rule.kind)) {
    const kinds = entry.kinds.join(', ');

    return [`field "suggest": the suggester "${rule.suggest}" serves ${kinds} rules, not ${rule.kind}`];
  }

  return rewrites(rule) ? ['field "suggest" is for a rule that only reports, and this rule rewrites'] : [];
}

/**
 * Run the suggester a rule names.
 *
 * @param {import('../../types.mjs').Rule} rule The rule.
 * @param {object} input What the suggester reads.
 * @returns {string|null} The suggested code, or `null` when the rule has no suggester or the value is outside its
 * table.
 */
export function suggestFor(rule, input) {
  return typeof rule.suggest === 'string' && Object.hasOwn(SUGGESTERS, rule.suggest)
    ? SUGGESTERS[rule.suggest].suggest(input) : null;
}
