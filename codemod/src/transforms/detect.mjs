import { readFileSync } from 'node:fs';
import postcss from 'postcss';
import {
  attributeName,
  calleeName,
  findOf,
  isPatternTarget,
  lineOfNode,
  memberName,
  propertyName,
  rootFrom,
  stringValue,
  typeArguments,
  unwrapNode,
  unwrapPath,
} from '../lib/ast.mjs';
import { addFact } from '../lib/facts.mjs';
import { hotBindingsOf, receiverOfGrid } from '../lib/hot-bindings.mjs';
import {
  findDynamicImports,
  findImports,
  findReExports,
  findRequires,
  getImportedBindings,
} from '../lib/imports.mjs';
import { createLineCounter, hasAttribute, scanScripts, scanStyles } from '../lib/inline-script.mjs';
import { GENERIC_OPTIONS, KNOWN_OPTIONS, analyzeOptionObjects, isClaimed } from '../lib/option-objects.mjs';
import { dynamicOptionSites, optionOfAttribute, templateOptionSites } from '../lib/option-sites.mjs';
import { printTree } from '../lib/print.mjs';
import { createHop, isReference } from '../lib/resolve.mjs';
import { suggestFor } from '../lib/suggest/index.mjs';
import { findReferences, identifierIndex, lookup, referenceSpace } from '../lib/scope.mjs';
import { withMatchCount } from '../lib/spots.mjs';
import { blankCodeComments, blankHtmlComments, blankToolComments } from '../lib/tool-comments.mjs';
import { CSS_PRECHECK } from '../adapters/css.mjs';
import { TEMPLATE_PRECHECK } from '../adapters/template.mjs';

/**
 * A rule reports its matches one by one up to this number per part. A part with more matches gets one entry, at
 * the first match, that says how many there were. The limit is per part, so a Vue file with several script
 * blocks can report a rule more than once.
 */
export const COLLAPSE_AFTER = 5;

const FILE_KINDS = ['js', 'css', 'template'];
const SEVERITIES = ['manual', 'review', 'warning'];
const REQUIRES = ['hot-file', 'option-object', 'none'];
const JS_ONLY_MATCHERS = ['import', 'property', 'call', 'hook', 'string', 'missingOption', 'namespaceMember',
  'annotatedObject', 'pluginRegistration'];
const ANY_MATCHERS = ['regex', 'selector'];
const VALUE_KINDS = [true, false, null, 'array', 'function', 'object'];
const REGISTER_ALL = new Set(['registerAllPlugins', 'registerAllModules']);
const REGISTER_MODULES = new Set(['registerAllModules']);

/**
 * The fields each matcher may carry besides its own key. A field with no entry here is a typo.
 */
const MODIFIERS = {
  import: [],
  property: ['withKey', 'siblingKey', 'siblingValueIsNot', 'withoutSiblingKey', 'valueMatches', 'viaReference',
    'valueIs', 'in', 'above', 'flags'],
  annotatedObject: ['recordEntries', 'withKey', 'flags'],
  call: ['argMatches', 'argIndex', 'argHasKey', 'argSetsKey', 'argIsCall', 'minArgs', 'maxArgs', 'receiver', 'flags'],
  hook: [],
  namespaceMember: [],
  pluginRegistration: ['withoutPlugin'],
  string: ['flags'],
  selector: ['flags'],
  regex: ['in', 'code', 'flags'],
  missingOption: ['whenAnyKey', 'whenValueMatches', 'reportUnresolved', 'unlessFileMatches', 'flags'],
};

/**
 * The `property` name that stands for every hook Handsontable registers (`REGISTERED_HOOKS`, kept in
 * `lib/hook-names.json`), so a rule can ask for a hook set to a value without listing the names.
 */
const ANY_HOOK = '<hook>';
const HOOK_NAMES = JSON.parse(readFileSync(new URL('../lib/hook-names.json', import.meta.url), 'utf8'));

const WRAPPERS = new Set(['TSAsExpression', 'TSSatisfiesExpression', 'TSNonNullExpression', 'TSTypeAssertion',
  'ParenthesizedExpression']);
const MEMBERS = new Set(['MemberExpression', 'OptionalMemberExpression']);
const MAX_STRING_DEPTH = 8;

/**
 * The key paths a `property` matcher looks for, as segment lists. `<hook>` is every registered hook.
 *
 * @param {{property: string|string[]}} spec A `property` matcher.
 * @returns {string[][]} The paths.
 */
function propertyPaths(spec) {
  return listOf(spec.property).flatMap(dotted => (dotted === ANY_HOOK ? HOOK_NAMES.map(name => [name])
    : [dotted.split('.')]));
}

/**
 * Turn a manifest field that holds one value or a list into a list.
 *
 * @param {unknown} value A value or an array of values.
 * @returns {unknown[]} The values.
 */
function listOf(value) {
  return Array.isArray(value) ? value : [value];
}

/**
 * Tell whether a manifest field is a name or a non-empty list of names, none of them empty. An empty list passes
 * `every()` and then matches nothing, so a typo of that kind would silence a rule without a word.
 *
 * @param {unknown} value A value or an array of values.
 * @returns {boolean} `true` for a name, or a list of at least one name.
 */
function isNameList(value) {
  const names = listOf(value);

  return names.length > 0 && names.every(item => typeof item === 'string' && item.length > 0);
}

/**
 * Tell whether a value is a plain object.
 *
 * @param {unknown} value Value to test.
 * @returns {boolean} `true` for a non-null, non-array object.
 */
function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Name of the matcher a spec uses, or the compound it is.
 *
 * @param {object} spec A matcher object from a rule's `match`.
 * @returns {string[]} The matcher keys the object carries.
 */
function matcherKeys(spec) {
  return Object.keys(spec).filter(key => [...JS_ONLY_MATCHERS, ...ANY_MATCHERS, 'anyOf', 'allOf'].includes(key));
}

/**
 * Check a `match` tree and return the problems found. Pure: it does not read files.
 *
 * @param {unknown} spec A matcher object, or an `anyOf` or `allOf` compound of them.
 * @param {string[]} files The rule's `files`.
 * @param {string} where Path used in problem texts.
 * @returns {string[]} Problem descriptions, empty when the tree is valid.
 */
function validateMatch(spec, files, where) {
  if (!isObject(spec)) {
    return [`${where} must be an object`];
  }

  const keys = matcherKeys(spec);

  if (keys.length !== 1) {
    return [`${where} must name exactly one matcher (${[...JS_ONLY_MATCHERS, ...ANY_MATCHERS, 'anyOf', 'allOf']
      .join(', ')}), found ${keys.length}`];
  }

  const [key] = keys;

  if (key === 'anyOf' || key === 'allOf') {
    const extra = Object.keys(spec).filter(field => field !== key);

    if (!Array.isArray(spec[key]) || spec[key].length === 0) {
      return [`${where}.${key} must be a non-empty array`];
    }

    return [
      ...extra.map(field => `${where} has unknown field "${field}"`),
      ...spec[key].flatMap((item, index) => validateMatch(item, files, `${where}.${key}[${index}]`)),
    ];
  }

  const problems = Object.keys(spec)
    .filter(field => field !== key && !MODIFIERS[key].includes(field))
    .map(field => `${where} has unknown field "${field}" for the ${key} matcher`);

  const readable = ['property', 'annotatedObject', 'missingOption'].includes(key) ? ['js', 'template'] : ['js'];

  if (JS_ONLY_MATCHERS.includes(key) && files.some(file => !readable.includes(file))) {
    problems.push(`${where}: the ${key} matcher reads js only${readable.length > 1 ? ', and templates' : ''}, `
      + `so "files" must be ${JSON.stringify(readable)} or a part of it`);
  }

  if (spec.reportUnresolved !== undefined && (spec.reportUnresolved !== true || key !== 'missingOption'
    || !Array.isArray(spec.whenAnyKey))) {
    problems.push(`${where}.reportUnresolved must be true, and goes with missingOption and whenAnyKey`);
  }

  if (key === 'missingOption' && typeof spec.missingOption !== 'string') {
    problems.push(`${where}.missingOption must be a key name`);
  }

  if (spec.whenAnyKey !== undefined && (!Array.isArray(spec.whenAnyKey) || spec.whenAnyKey.length === 0
    || spec.whenAnyKey.some(item => typeof item !== 'string' || !item))) {
    problems.push(`${where}.whenAnyKey must be a non-empty array of key names`);
  }

  if (['import', 'call', 'hook'].includes(key) && !isNameList(spec[key])) {
    problems.push(`${where}.${key} must be a name or a non-empty list of names`);
  }

  if (spec.withKey !== undefined && (typeof spec.withKey !== 'string' || !spec.withKey)) {
    problems.push(`${where}.withKey must be a key name`);
  }

  if (spec.receiver !== undefined && !isPluginReceiverSpec(spec.receiver) && (typeof spec.receiver !== 'string'
    || !spec.receiver)) {
    problems.push(`${where}.receiver must be "instance", "grid", the text of the receiver, or { "plugin": key }`);
  }

  if (spec.argHasKey !== undefined && (key !== 'call' || !isNameList(spec.argHasKey))) {
    problems.push(`${where}.argHasKey must be a key name or a list of them, and goes with call`);
  }

  if (spec.argSetsKey !== undefined && (key !== 'call' || !isNameList(spec.argSetsKey))) {
    problems.push(`${where}.argSetsKey must be a key name or a list of them, and goes with call`);
  }

  if (spec.argIsCall !== undefined && (key !== 'call' || !isNameList(spec.argIsCall))) {
    problems.push(`${where}.argIsCall must be a function name or a list of them, and goes with call`);
  }

  if (spec.argIndex !== undefined && (key !== 'call' || spec.argMatches === undefined
    || !Number.isInteger(spec.argIndex) || spec.argIndex < 0)) {
    problems.push(`${where}.argIndex must be a whole number from 0, and goes with argMatches`);
  }

  for (const field of ['minArgs', 'maxArgs']) {
    if (spec[field] !== undefined && (key !== 'call' || !Number.isInteger(spec[field]) || spec[field] < 0)) {
      problems.push(`${where}.${field} must be a whole number from 0, and goes with call`);
    }
  }

  if (isPluginReceiverSpec(spec.receiver) && !isNameList(spec.receiver.plugin)) {
    problems.push(`${where}.receiver.plugin must be a plugin key or a non-empty list of keys`);
  }

  if (['string', 'selector', 'regex'].includes(key) && typeof spec[key] !== 'string') {
    problems.push(`${where}.${key} must be a regular expression source`);
  }

  if (key === 'property' && !isNameList(spec.property)) {
    problems.push(`${where}.property must be a dotted key path or a list of them (${ANY_HOOK} is every hook)`);
  }

  if (key === 'annotatedObject' && !isNameList(spec.annotatedObject)) {
    problems.push(`${where}.annotatedObject must be a type name or a list of them`);
  }

  if (spec.siblingKey !== undefined && (typeof spec.siblingKey !== 'string' || !spec.siblingKey
    || listOf(spec.property).some(item => item.includes('.')))) {
    problems.push(`${where}.siblingKey must be a key name, and goes with a property of one segment`);
  }

  if (spec.siblingValueIsNot !== undefined && (spec.siblingKey === undefined
    || !listOf(spec.siblingValueIsNot).every(kind => kind === false || kind === null))) {
    problems.push(`${where}.siblingValueIsNot must be false, null, or a list of them, and goes with siblingKey`);
  }

  if (spec.withoutSiblingKey !== undefined && (typeof spec.withoutSiblingKey !== 'string' || !spec.withoutSiblingKey
    || listOf(spec.property).some(item => item.includes('.')) || spec.siblingKey !== undefined)) {
    problems.push(`${where}.withoutSiblingKey must be a key name, and goes with a property of one segment and no `
      + 'siblingKey');
  }

  if (key === 'pluginRegistration' && (typeof spec.pluginRegistration !== 'string' || !spec.pluginRegistration)) {
    problems.push(`${where}.pluginRegistration must be a plugin export name such as Loading`);
  }

  if (spec.withoutPlugin !== undefined && (typeof spec.withoutPlugin !== 'string' || !spec.withoutPlugin)) {
    problems.push(`${where}.withoutPlugin must be a plugin export name such as Dialog`);
  }

  if (key === 'namespaceMember' && !isNameList(spec.namespaceMember)) {
    problems.push(`${where}.namespaceMember must be a member path after the namespace or a list of them`);
  }

  const places = {
    regex: ['strings'],
    property: ['option-object', 'menu-item', 'column', 'grid', 'cell'],
  }[key] ?? ['option-object'];

  if (spec.in !== undefined && !places.includes(spec.in)) {
    problems.push(`${where}.in must be ${places.map(place => `"${place}"`).join(' or ')}`);
  }

  const aboveIsName = typeof spec.above === 'string' && spec.above !== '';

  if (spec.above !== undefined && (!aboveIsName || !['column', 'cell'].includes(spec.in))) {
    problems.push(`${where}.above must be an option name, and goes with in "column" or "cell"`);
  }

  if (spec.in === 'menu-item' && files.some(file => file !== 'js')) {
    problems.push(`${where}: in "menu-item" reads js only, so "files" must be ["js"]`);
  }

  if (spec.code !== undefined && (spec.code !== true || key !== 'regex')) {
    problems.push(`${where}.code must be true, and goes with regex`);
  }

  if (spec.valueIs !== undefined) {
    if (!VALUE_KINDS.includes(spec.valueIs)) {
      problems.push(`${where}.valueIs must be true, false, null, "array", "function", or "object"`);
    }

    if (files.includes('template') && ![true, false, null, 'array', 'function'].includes(spec.valueIs)) {
      problems.push(`${where}: in a template, valueIs reads true, false, null, "array", and "function" only, `
        + 'so "files" must not list template');
    }
  }

  for (const field of ['valueMatches', 'argMatches', 'whenValueMatches', 'unlessFileMatches', 'flags']) {
    if (field in spec && typeof spec[field] !== 'string') {
      problems.push(`${where}.${field} must be a string`);
    }
  }

  if (spec.viaReference !== undefined && (spec.viaReference !== true
    || (spec.valueMatches === undefined && !['array', 'function', null].includes(spec.valueIs)))) {
    problems.push(`${where}.viaReference must be true, and goes with valueMatches, or with valueIs "array" or `
      + '"function" (or null)');
  }

  if (spec.recordEntries !== undefined && (spec.recordEntries !== true || key !== 'annotatedObject'
    || typeof spec.withKey !== 'string')) {
    problems.push(`${where}.recordEntries must be true, and goes with annotatedObject and withKey`);
  }

  if (typeof spec.flags === 'string' && !/^[imsu]*$/.test(spec.flags)) {
    problems.push(`${where}.flags may hold only i, m, s, and u`);
  }

  for (const field of ['string', 'selector', 'regex', 'valueMatches', 'argMatches', 'whenValueMatches',
    'unlessFileMatches']) {
    if (typeof spec[field] === 'string') {
      try {
        regexOf(spec[field], spec.flags ?? '');
      } catch (error) {
        problems.push(`${where}.${field} is not a valid regular expression: ${error.message}`);
      }
    }
  }

  return problems;
}

/**
 * Check the `unmarked` field of a rule: what the rule reports in a stylesheet with no Handsontable marker.
 *
 * @param {object} rule A `detect` rule that has `unmarked`.
 * @param {string[]} files The `files` of the rule.
 * @returns {string[]} Problem descriptions, empty when the field is valid.
 */
function validateUnmarked(rule, files) {
  const { unmarked } = rule;

  if (typeof unmarked !== 'object' || unmarked === null || Array.isArray(unmarked)) {
    return ['"unmarked" must be an object with a "severity" and a "message"'];
  }

  const problems = Object.keys(unmarked)
    .filter(field => field !== 'severity' && field !== 'message')
    .map(field => `"unmarked" has unknown field "${field}"`);

  if (!['review', 'warning'].includes(unmarked.severity)) {
    problems.push('"unmarked.severity" must be review or warning');
  }

  if (typeof unmarked.message !== 'string' || unmarked.message === '') {
    problems.push('"unmarked.message" is required');
  }

  if ((rule.requires ?? 'hot-file') !== 'hot-file' || !files.includes('css')) {
    problems.push('"unmarked" goes with "requires": "hot-file" and a "files" list that has css');
  }

  if (typeof rule.precheck !== 'string') {
    problems.push('"unmarked" needs a "precheck": the cheap test that lets a stylesheet with no marker be read');
  }

  return problems;
}

/**
 * Check the fields of one `detect` rule that the manifest validator does not check, and return the problems
 * found. The shipped rules are pinned against it by `test/detect.test.mjs`.
 *
 * @param {object} rule A `detect` rule.
 * @returns {string[]} Problem descriptions, empty when the rule is valid.
 */
export function validateDetectRule(rule) {
  const problems = [];
  const files = Array.isArray(rule.files) ? rule.files : [];

  if (typeof rule.message !== 'string' || rule.message === '') {
    problems.push('"message" is required');
  }

  if (files.length === 0 || files.some(file => !FILE_KINDS.includes(file))) {
    problems.push(`"files" must be a non-empty list of ${FILE_KINDS.join(', ')}`);
  }

  if (rule.severity !== undefined && !SEVERITIES.includes(rule.severity)) {
    problems.push(`"severity" must be one of ${SEVERITIES.join(', ')}`);
  }

  if (rule.requires !== undefined && !REQUIRES.includes(rule.requires)) {
    problems.push(`"requires" must be one of ${REQUIRES.join(', ')}`);
  }

  if (rule.unlessFileMatches !== undefined) {
    if (typeof rule.unlessFileMatches !== 'string') {
      problems.push('"unlessFileMatches" must be a string');
    } else {
      try {
        regexOf(rule.unlessFileMatches);
      } catch (error) {
        problems.push(`"unlessFileMatches" is not a valid regular expression: ${error.message}`);
      }
    }
  }

  if (rule.precheck !== undefined) {
    if (typeof rule.precheck !== 'string' || (rule.requires !== 'none' && rule.unmarked === undefined)) {
      problems.push('"precheck" must be a regular expression source, and goes with "requires": "none" or with '
        + '"unmarked"');
    } else {
      try {
        regexOf(rule.precheck, 'i');
      } catch (error) {
        problems.push(`"precheck" is not a valid regular expression: ${error.message}`);
      }
    }
  }

  if (rule.unmarked !== undefined) {
    problems.push(...validateUnmarked(rule, files));
  }

  if (rule.mergeKey !== undefined && (typeof rule.mergeKey !== 'string' || rule.mergeKey === '')) {
    problems.push('"mergeKey" must be a string');
  }

  if (rule.unresolvedMessage !== undefined && (typeof rule.unresolvedMessage !== 'string'
    || !rule.unresolvedMessage.includes('{sources}'))) {
    problems.push('"unresolvedMessage" must be a string with a {sources} placeholder');
  }

  if (rule.variableMessage !== undefined && (typeof rule.variableMessage !== 'string' || rule.variableMessage === '')) {
    problems.push('"variableMessage" must be a string');
  }

  return [...problems, ...validateMatch(rule.match, files, 'match')];
}

/**
 * Build a regular expression from a manifest source and flags.
 *
 * @param {string|undefined} source Pattern source, or `undefined`.
 * @param {string} [flags] Flags.
 * @returns {RegExp|null} The expression, or `null` when there is no source.
 */
function regexOf(source, flags = '') {
  return typeof source === 'string' ? new RegExp(source, flags) : null;
}

/**
 * A `match` tree with its regular expressions built, so a rule compiles once per run.
 *
 * @typedef {object} Compiled
 * @property {'anyOf'|'allOf'|'matcher'} type Node type.
 * @property {Compiled[]} [children] Children of a compound.
 * @property {string} [key] Matcher name.
 * @property {object} [spec] The manifest object of a matcher.
 * @property {Record<string, RegExp|null>} [re] The expressions of a matcher by field name.
 */

/**
 * Compile a validated `match` tree.
 *
 * @param {object} spec The matcher object or compound.
 * @returns {Compiled} The compiled node.
 */
function compileMatch(spec) {
  const [key] = matcherKeys(spec);

  if (key === 'anyOf' || key === 'allOf') {
    return { type: key, children: spec[key].map(compileMatch) };
  }

  const flags = spec.flags ?? '';

  return {
    type: 'matcher',
    key,
    spec,
    re: {
      primary: ['string', 'selector'].includes(key) || (key === 'regex' && spec.in === 'strings')
        ? regexOf(spec[key], flags.replace('g', '')) : null,
      raw: key === 'regex' ? regexOf(spec.regex, `${flags.replace('g', '')}g`) : null,
      value: regexOf(spec.valueMatches, flags),
      arg: regexOf(spec.argMatches, flags),
      whenValue: regexOf(spec.whenValueMatches, flags),
      unlessFile: regexOf(spec.unlessFileMatches, flags),
    },
  };
}

const compiledRules = new WeakMap();

/**
 * Validate and compile a rule once.
 *
 * @param {import('../types.mjs').Rule} rule A `detect` rule.
 * @returns {{tree: Compiled, files: string[], requires: string, severity: string, unlessFile: RegExp|null,
 * precheck: RegExp|null, unmarked: {severity: string, message: string}|null}} The compiled rule.
 * @throws {Error} When the rule is invalid.
 */
function compileRule(rule) {
  if (!compiledRules.has(rule)) {
    const problems = validateDetectRule(rule);

    if (problems.length > 0) {
      throw new Error(`${rule.id}: ${problems.join('; ')}`);
    }

    compiledRules.set(rule, {
      tree: compileMatch(rule.match),
      files: rule.files,
      requires: rule.requires ?? 'hot-file',
      severity: rule.severity ?? 'manual',
      unlessFile: regexOf(rule.unlessFileMatches),
      precheck: regexOf(rule.precheck, 'i'),
      unmarked: rule.unmarked ?? null,
    });
  }

  return compiledRules.get(rule);
}

/**
 * Wrap a function so it runs once and keeps its value.
 *
 * @param {Function} compute The function.
 * @returns {Function} The memoized function.
 */
function memo(compute) {
  let done = false;
  let value;

  return () => {
    if (!done) {
      value = compute();
      done = true;
    }

    return value;
  };
}

/**
 * The one-based line of a text offset.
 *
 * @param {string} source The text.
 * @param {number} index Character offset.
 * @returns {number} The line.
 */
function lineAt(source, index) {
  let line = 1;

  for (let position = source.indexOf('\n'); position !== -1 && position < index;
    position = source.indexOf('\n', position + 1)) {
    line += 1;
  }

  return line;
}

/**
 * Collect the plain strings an expression holds: string literals, no-expression template literals, the text
 * of a template literal with expressions, and what sits inside arrays, objects, call and `new` arguments, `+`,
 * and `?:`. Functions are not entered.
 *
 * @param {object|null|undefined} node An expression node.
 * @param {string[]} [out] Accumulator.
 * @param {number} [depth] Recursion guard.
 * @returns {string[]} The strings.
 */
export function stringsIn(node, out = [], depth = 0) {
  const target = unwrapNode(node);

  if (!target || depth > MAX_STRING_DEPTH) {
    return out;
  }

  const text = stringValue(target);

  if (text !== null) {
    out.push(text);

    return out;
  }

  const next = child => stringsIn(child, out, depth + 1);

  switch (target.type) {
    case 'TemplateLiteral':
      target.quasis.forEach(quasi => out.push(quasi.value.cooked ?? quasi.value.raw));
      break;
    case 'ArrayExpression':
      target.elements.forEach(next);
      break;
    case 'NewExpression':
    case 'CallExpression':
    case 'OptionalCallExpression':
      target.arguments.forEach(next);
      break;
    case 'ObjectExpression':
      target.properties.forEach(property => next(property.type === 'ObjectProperty' ? property.value : null));
      break;
    case 'BinaryExpression':
      if (target.operator === '+') {
        next(target.left);
        next(target.right);
      }

      break;
    case 'ConditionalExpression':
      next(target.consequent);
      next(target.alternate);
      break;
    default:
  }

  return out;
}

/**
 * Text of a receiver expression: `fireEvent`, `this`, or `a.b`.
 *
 * @param {object} node An expression node.
 * @returns {string|null} The text, or `null` for anything else.
 */
function receiverText(node) {
  const target = unwrapNode(node);

  if (target.type === 'Identifier') {
    return target.name;
  }

  if (target.type === 'ThisExpression') {
    return 'this';
  }

  if (MEMBERS.has(target.type) && !target.computed && target.property.type === 'Identifier') {
    const base = receiverText(target.object);

    return base === null ? null : `${base}.${target.property.name}`;
  }

  return null;
}

/**
 * Per-part state shared by every rule of one `apply` call. The js analyses are built on first use, after the
 * transforms that ran before have edited the tree.
 *
 * @typedef {object} Env
 * @property {import('../types.mjs').Ctx} ctx The transform context.
 * @property {string} source Text of the part.
 * @property {object|null} j The jscodeshift API.
 * @property {object} root The parsed form of the part.
 * @property {(type: object) => object} find `root.find(type)` of a js part, computed once per type. A detect rule never
 * edits the tree, and the state lives for one `apply()` call, so nothing can make a cached result stale.
 * @property {string} requires The `requires` of the rule being evaluated.
 * @property {() => import('../lib/hot-bindings.mjs').HotBindings} bindings Hot bindings of the part.
 * @property {() => import('../lib/option-objects.mjs').OptionObject[]} optionList Option objects of the part.
 * @property {() => Set<object>} optionNodes The nodes of those objects.
 * @property {() => Map<object, string>} optionRoles The level of each of those objects (`grid`, `column`, `cell`,
 * `hooks`), by node.
 * @property {() => Set<object>} claimedNodes The object literals that another receiver than the grid takes
 * (`analyzeOptionObjects()`). A `property` matcher skips a key in one.
 * @property {() => import('../lib/option-sites.mjs').DynamicSite[]} dynamicSites The assignments and `setCellMeta()`
 * calls of the part (`dynamicOptionSites()`), read once for every rule.
 * @property {() => ReturnType<import('../lib/resolve.mjs').createHop>} resolver The one-hop resolver of the part.
 * @property {(key: string, compute: () => *) => *} cached A value of the part computed once per key, for a reading that
 * many matches of one rule share.
 * @property {() => string} clean The text of the part without the comments the tool wrote.
 * @property {() => string} code The text of a js part without any comment.
 * @property {() => string} markup The text of a template or a page without the HTML comments (and the comments of the
 * tool).
 */

/**
 * Build the state for one part.
 *
 * @param {import('../types.mjs').Ctx} ctx The transform context.
 * @returns {Env} The state.
 */
function createEnv(ctx) {
  // A `detect` rule never edits the tree, so what it reads stays valid for the next version and the next transform
  // until an edit is recorded (see `ctx.derived()`).
  const shared = (key, compute) => memo(() => (ctx.derived ? ctx.derived(`detect:${key}`, compute) : compute()));
  const bindings = memo(() => hotBindingsOf(ctx));
  const analysis = shared('analysis', () => analyzeOptionObjects(ctx.j, ctx.root, bindings(), {
    componentTemplates: ctx.componentTemplates,
  }));
  const optionList = memo(() => analysis().objects);
  const optionNodes = shared('optionNodes', () => new Set(optionList().map(item => item.path.node)));
  const optionRoles = shared('optionRoles', () => new Map(optionList().map(item => [item.path.node, item.role])));
  const claimedNodes = memo(() => analysis().claimed);
  const resolver = shared('resolver', () => createHop(ctx.j, ctx.root, { stable: true }));
  const dynamicSites = shared('dynamicSites', () => dynamicOptionSites(ctx.j, ctx.root));
  const find = findOf(ctx);
  const cache = new Map();

  return {
    ctx,
    source: ctx.source,
    j: ctx.j,
    root: ctx.root,
    find,
    dynamicSites,
    requires: 'hot-file',
    bindings,
    optionList,
    optionNodes,
    optionRoles,
    claimedNodes,
    resolver,
    identifiers: shared('identifiers', () => identifierIndex(ctx.j, ctx.root)),
    objectPaths: shared('objectPaths', () => new Map(ctx.root.find(ctx.j.ObjectExpression).paths()
      .map(path => [path.node, path]))),
    cached: (key, compute) => {
      if (!cache.has(key)) {
        cache.set(key, compute());
      }

      return cache.get(key);
    },
    clean: memo(() => blankToolComments(ctx.source)),
    code: memo(() => blankCodeComments(ctx.parser, ctx.source)),
    markup: memo(() => blankHtmlComments(blankToolComments(ctx.source))),
  };
}

/**
 * One match of a matcher.
 *
 * @typedef {object} Match
 * @property {number|undefined} line One-based line inside the part.
 * @property {number} [column] Zero-based column of a JSX attribute, so the marker of the match finds its element when
 * several elements share the line.
 * @property {object} [element] The JSX element of the attribute. Two matches on one line count as one when they sit in
 * one element, and as two when they sit in different ones.
 * @property {object} [site] NodePath of the matched property or JSX attribute (`property` matcher), which a
 * suggester reads (`suggestionInputOf()`).
 * @property {object} [object] The matched object literal node (`annotatedObject` matcher), likewise.
 */

/**
 * The match for a node. A JSX attribute also names its element and its column, because elements can share a line.
 *
 * @param {object} path NodePath of the node.
 * @param {object} [extra] More fields of the match.
 * @returns {Match} The match.
 */
function matchAt(path, extra = {}) {
  const { node } = path;
  const element = node.type === 'JSXAttribute' && path.parent?.node.type === 'JSXOpeningElement'
    ? path.parent.node : null;

  return {
    line: lineOfNode(node),
    ...(element && node.loc?.start ? { column: node.loc.start.column, element } : {}),
    ...extra,
  };
}

/**
 * Find the matches of an `import` matcher: imports, re-exports, `require()`, and `import()` of a module or a
 * file inside it.
 *
 * @param {Env} env Part state.
 * @param {Compiled} node The compiled matcher.
 * @returns {Match[]} The matches.
 */
function matchImport(env, node) {
  const names = listOf(node.spec.import);
  const isMatch = moduleName => names.some(name => moduleName === name || moduleName.startsWith(`${name}/`));
  const { j } = env;
  // Every rule with an `import` matcher asks the same four questions, so the tree is read once for each node type.
  const root = rootFrom(env.find);

  // `import x = require('m')` (TypeScript) is an import of the module as much as a call of `require()`.
  const importEquals = env.find(j.TSImportEqualsDeclaration).filter((path) => {
    const reference = path.node.moduleReference;

    return reference.type === 'TSExternalModuleReference' && isMatch(stringValue(reference.expression) ?? '\u0000');
  }).paths();

  return [...[findImports, findReExports, findDynamicImports, findRequires]
    .flatMap(find => find(j, root, isMatch)), ...importEquals]
    .map(path => ({ line: lineOfNode(path.node) }));
}

/**
 * Climb out of type assertions and parentheses.
 *
 * @param {object} path A NodePath.
 * @returns {object} The outermost NodePath of the wrapped expression.
 */
function climbWrappers(path) {
  let current = path;

  while (current.parent && WRAPPERS.has(current.parent.node.type) && current.parent.node.expression === current.node) {
    current = current.parent;
  }

  return current;
}

/**
 * The property or JSX attribute that holds an object literal as its value.
 *
 * @param {object} container NodePath of an `ObjectExpression`.
 * @returns {object|null} NodePath of the `ObjectProperty` or `JSXAttribute`, or `null`.
 */
function holderOf(container) {
  const outer = climbWrappers(container);
  const parent = outer.parent;

  if (!parent) {
    return null;
  }

  if ((parent.node.type === 'ObjectProperty' || parent.node.type === 'Property') && parent.node.value === outer.node) {
    return parent;
  }

  if (parent.node.type === 'JSXExpressionContainer' && parent.parent?.node.type === 'JSXAttribute') {
    return parent.parent;
  }

  return null;
}

const MENU_SETTINGS = new Set(['contextMenu', 'dropdownMenu']);
const MENU_ITEM_KEYS = ['callback', 'submenu', 'hidden', 'disabled', 'renderer', 'isCommand'];

/**
 * The key or attribute name of a property or JSX attribute path.
 *
 * @param {object} path NodePath of an `ObjectProperty` or a `JSXAttribute`.
 * @returns {string|null} The name.
 */
function holderName(path) {
  return path.node.type === 'JSXAttribute' ? attributeName(path.node) : propertyName(path.node);
}

/**
 * Whether an object literal is the item of a context menu or a column menu. It is when it stands where the menu's
 * items stand: an element of the `contextMenu` or `dropdownMenu` array, a value or element of its `items`, or the same
 * inside a `submenu` of an item. It is also when it has the shape of an item: a `name` and one of the keys only an
 * item sets (`callback`, `submenu`, `hidden`, `disabled`, `renderer`, `isCommand`).
 *
 * @param {object} objectPath NodePath of an `ObjectExpression`.
 * @returns {boolean} `true` for a menu item.
 */
function isMenuItem(objectPath) {
  const keys = new Set(objectPath.node.properties.map(item => propertyName(item)));

  if (keys.has('name') && MENU_ITEM_KEYS.some(key => keys.has(key))) {
    return true;
  }

  const outer = climbWrappers(objectPath);
  const parent = outer.parent;
  let items = null;

  if (parent?.node.type === 'ArrayExpression') {
    items = parent;
  } else if ((parent?.node.type === 'ObjectProperty' || parent?.node.type === 'Property')
    && parent.node.value === outer.node && parent.parent?.node.type === 'ObjectExpression') {
    items = parent.parent;
  }

  const holder = items ? holderOf(items) : null;

  if (!holder) {
    return false;
  }

  if (items.node.type === 'ArrayExpression' && MENU_SETTINGS.has(holderName(holder))) {
    return true;
  }

  const owner = holderName(holder) === 'items' && holder.node.type !== 'JSXAttribute' ? holder.parent : null;
  const ownerHolder = owner?.node.type === 'ObjectExpression' ? holderOf(owner) : null;

  if (!ownerHolder) {
    return false;
  }

  if (MENU_SETTINGS.has(holderName(ownerHolder))) {
    return true;
  }

  return holderName(ownerHolder) === 'submenu' && ownerHolder.parent?.node.type === 'ObjectExpression'
    && isMenuItem(ownerHolder.parent);
}

/**
 * Resolve where a property sits for a dotted key path: below which option object, or on which JSX element.
 *
 * @param {object} propertyPath NodePath of the last property (or JSX attribute) of the path.
 * @param {string[]} segments The key path split at the dots.
 * @returns {{object: object|null, element: object|null}|null} The `ObjectExpression` NodePath that holds the
 * first key, or the NodePath of the JSX opening element whose attribute holds it. `null` when the property is
 * not at that path.
 */
function resolveOrigin(propertyPath, segments) {
  if (propertyPath.node.type === 'JSXAttribute') {
    return segments.length === 1 ? { object: null, element: propertyPath.parent } : null;
  }

  let container = propertyPath.parent;

  if (container?.node.type !== 'ObjectExpression') {
    return null;
  }

  for (let index = segments.length - 2; index >= 0; index--) {
    const holder = holderOf(container);

    if (!holder) {
      return null;
    }

    if (holder.node.type === 'JSXAttribute') {
      return index === 0 && attributeName(holder.node) === segments[0]
        ? { object: null, element: holder.parent } : null;
    }

    if (propertyName(holder.node) !== segments[index] || holder.parent?.node.type !== 'ObjectExpression') {
      return null;
    }

    container = holder.parent;
  }

  return { object: container, element: null };
}

/**
 * The value expression of a property or JSX attribute.
 *
 * @param {object} node An `ObjectProperty`, `ObjectMethod`, or `JSXAttribute` node.
 * @returns {object|null|undefined} The value node, `null` for a method or a bare attribute.
 */
function valueOfProperty(node) {
  if (node.type === 'JSXAttribute') {
    return node.value?.type === 'JSXExpressionContainer' ? node.value.expression : node.value;
  }

  return node.type === 'ObjectMethod' ? null : node.value;
}

/**
 * The NodePath of the value expression of a property or JSX attribute.
 *
 * @param {object} path NodePath of an `ObjectProperty`, `JSXAttribute`, or `ObjectMethod`.
 * @returns {object|null} NodePath of the value, `null` for a method or a bare attribute.
 */
function valuePathOf(path) {
  if (path.node.type === 'JSXAttribute') {
    if (path.node.value?.type === 'JSXExpressionContainer') {
      return path.get('value', 'expression');
    }

    return path.node.value ? path.get('value') : null;
  }

  return path.node.type === 'ObjectMethod' ? null : path.get('value');
}

/**
 * Whether an expression is `null`, or can be: a branch of a conditional (`on ? log : null`) or an operand of `??`,
 * `||`, and `&&` (`log ?? null`) is.
 *
 * @param {object} node An expression node.
 * @returns {boolean} `true` when the expression is or can be `null`.
 */
function isNullIn(node) {
  const target = unwrapNode(node);

  if (target.type === 'ConditionalExpression') {
    return isNullIn(target.consequent) || isNullIn(target.alternate);
  }

  if (target.type === 'LogicalExpression') {
    return isNullIn(target.left) || isNullIn(target.right);
  }

  return target.type === 'NullLiteral' || (target.type === 'Literal' && target.value === null && !target.regex);
}

/**
 * Whether the value of a property is of the kind a `valueIs` modifier asks for.
 *
 * @param {object|null} property The `ObjectProperty`, `ObjectMethod`, or `JSXAttribute` node, `null` for an
 * assignment.
 * @param {object|null|undefined} value The value node.
 * @param {boolean|null|'array'|'function'|'object'} expected `true`, `false`, `null`, or a kind name.
 * @returns {boolean} `true` when the value is that.
 */
function isValueKind(property, value, expected) {
  const node = value ? unwrapNode(value) : null;

  if (property?.type === 'ObjectMethod') {
    return expected === 'function';
  }

  if (!node) {
    // `<HotTable formulas />`: an attribute with no value is `true` in JSX.
    return expected === true && property?.type === 'JSXAttribute';
  }

  switch (expected) {
    case 'array':
      return node.type === 'ArrayExpression';
    case 'object':
      return node.type === 'ObjectExpression';
    case 'function':
      return node.type === 'ArrowFunctionExpression' || node.type === 'FunctionExpression';
    case null:
      return isNullIn(node);
    default:
      return (node.type === 'BooleanLiteral' || (node.type === 'Literal' && typeof node.value === 'boolean'))
        && node.value === expected;
  }
}

/**
 * Whether an object literal or a JSX element certainly does not set a key: no property or attribute of that name, and
 * no spread whose source cannot be read (one hop, in the same file) or that sets it.
 *
 * @param {Env} env Part state.
 * @param {{object?: object, element?: object}} origin The object or element a property belongs to.
 * @param {string} key Key name.
 * @returns {boolean} `true` when the key is certainly not set.
 */
function certainlyLacks(env, origin, key) {
  return lacksOwn(env, origin, key) && !enclosingSets(env, origin.element ?? origin.object, key);
}

/**
 * Whether an option object or a wrapper element that encloses a path sets a key, which every column inside it reads
 * (`<HotTable dateFormat="..."><HotColumn type="date" /></HotTable>`, `{ dateFormat, columns: [{ type: 'date' }] }`).
 *
 * @param {Env} env Part state.
 * @param {object} path NodePath of the object or element whose enclosers are read. It is not read itself.
 * @param {string} key Key name.
 * @returns {boolean} `true` when an encloser names the key.
 */
function enclosingSets(env, path, key) {
  for (let current = path.parent; current; current = current.parent) {
    const { node } = current;

    if (node.type === 'ObjectExpression' && env.optionNodes().has(node)
      && node.properties.some(item => propertyName(item) === key)) {
      return true;
    }

    let attributes = [];

    if (node.type === 'JSXOpeningElement') {
      attributes = node.attributes;
    } else if (node.type === 'JSXElement') {
      attributes = node.openingElement.attributes;
    }

    if (attributes.some(item => item.type === 'JSXAttribute' && attributeName(item) === key)) {
      return true;
    }
  }

  return false;
}

/**
 * Whether the object or element itself, with its spreads, certainly lacks a key.
 *
 * @param {Env} env Part state.
 * @param {{object?: object, element?: object}} origin The object or element a property belongs to.
 * @param {string} key Key name.
 * @returns {boolean} `true` when the key is certainly not set there.
 */
function lacksOwn(env, origin, key) {
  if (origin.element) {
    const attributes = origin.element.node.attributes;

    return !attributes.some(item => item.type === 'JSXSpreadAttribute'
      || (item.type === 'JSXAttribute' && attributeName(item) === key));
  }

  const own = origin.object.node.properties.some(item => propertyName(item) === key);
  // A computed key can be the key, and a spread can carry it.
  const computed = origin.object.node.properties
    .some(item => (item.type === 'ObjectProperty' || item.type === 'ObjectMethod') && propertyName(item) === null);
  const spreads = own || computed ? null : env.resolver().spreadsOf(origin.object, { exact: true });

  // A source with a spread of its own, a computed key, or the key itself may set it.
  return !own && !computed && spreads !== null && spreads.every(spread => spread.node.properties.every((item) => {
    const name = item.type === 'ObjectProperty' || item.type === 'ObjectMethod' ? propertyName(item) : null;

    return name !== null && name !== key;
  }));
}

/**
 * Whether an expression is the global `undefined`, the value that means "no value": a name no declaration binds.
 *
 * @param {object|null} path NodePath of the expression, `null` when there is none.
 * @returns {boolean} `true` for an unshadowed `undefined`.
 */
function isUndefinedName(path) {
  return Boolean(path) && unwrapNode(path.node).type === 'Identifier' && unwrapNode(path.node).name === 'undefined'
    && lookup(unwrapPath(path), 'undefined') === null;
}

/**
 * The level of the cascade the object or element of a property configures: `grid` for the settings of a grid or a
 * `<HotTable>` element, `column` for an object of the `columns` option (or one that `columns()` returns) or a
 * `<HotColumn>` element, `cell` for an object of the `cell` option, one that `cells()` returns, or the object of
 * `setCellMetaObject()`.
 *
 * @param {Env} env Part state.
 * @param {{object: object|null, element: object|null}} origin The object or element a property belongs to.
 * @returns {string|undefined} `grid`, `column`, `cell`, or another role of `findOptionObjects`, or `undefined`.
 */
function roleOfOrigin(env, origin) {
  if (origin.element) {
    return { HotTable: 'grid', HotColumn: 'column' }[env.bindings().getComponent(origin.element)];
  }

  return env.optionRoles().get(origin.object.node);
}

/**
 * The options that hold the objects of a lower level of the cascade: `columns` holds columns, `cell` and `cells` hold
 * cells.
 */
const LOWER_LEVEL_OPTIONS = new Set(['columns', 'cell', 'cells']);

/**
 * The node types of a function.
 */
const FUNCTION_TYPES = new Set([
  'FunctionExpression', 'ArrowFunctionExpression', 'ObjectMethod', 'FunctionDeclaration',
]);

/**
 * A grid of the part that a `new` expression makes (`gridsOfPart()`).
 *
 * @typedef {object} Grid
 * @property {object} settings NodePath of the settings object literal of `new Handsontable(element, { ... })`.
 * @property {Array<object|null>} updates NodePaths of the object literals of its `updateSettings()` calls, `null` for an
 * argument that is not one.
 */

/**
 * A value of a key at a level above that the tool cannot read: a spread or a name it does not follow, or an argument
 * of `updateSettings()` that is not an object literal.
 */
const UNKNOWN_VALUE = Symbol('unknown value');

/**
 * The values an object literal gives a key: the value of each property of that name, and, for a spread, the values the
 * spread object gives. A spread of an object literal of the file that nothing changes is read
 * (`resolver().spreadsOf()` with `exact`, to any depth); any other spread gives `UNKNOWN_VALUE`.
 *
 * @param {Env} env Part state.
 * @param {object} objectPath NodePath of an `ObjectExpression`.
 * @param {string} key The key.
 * @param {Set<object>} [seen] The objects read so far, so objects that spread each other end.
 * @returns {Array<object|symbol>} The value nodes, or `UNKNOWN_VALUE`.
 */
function objectValues(env, objectPath, key, seen = new Set()) {
  const { node } = objectPath;

  if (seen.has(node)) {
    return [];
  }

  seen.add(node);

  const values = node.properties.filter(item => propertyName(item) === key)
    .map(item => valueOfProperty(item) ?? UNKNOWN_VALUE);

  if (!node.properties.some(item => item.type === 'SpreadElement' || item.type === 'SpreadProperty')) {
    return values;
  }

  const spreads = env.resolver().spreadsOf(objectPath, { exact: true });

  return spreads === null ? [...values, UNKNOWN_VALUE]
    : [...values, ...spreads.flatMap(spread => objectValues(env, spread, key, seen))];
}

/**
 * The literal an expression holds: the literal itself, or the one a name of the file holds for its whole life (one
 * hop).
 *
 * @param {Env} env Part state.
 * @param {object|null} path NodePath of an expression, or `null`.
 * @param {string} type `ObjectExpression` or `ArrayExpression`.
 * @returns {object|null} NodePath of the literal, or `null` when the expression holds no literal the tool can read.
 */
function literalOf(env, path, type) {
  const target = path ? unwrapPath(path) : null;

  if (!target?.node) {
    return null;
  }

  if (target.node.type === type) {
    return target;
  }

  const held = isReference(target.node) ? env.resolver().hop(target) : null;
  const value = held ? unwrapPath(held) : null;

  return value?.node.type === type ? value : null;
}

/**
 * The NodePath of the value of a key of an object literal (the last property of that name).
 *
 * @param {object} objectPath NodePath of an `ObjectExpression`.
 * @param {string} key The key.
 * @returns {object|null} NodePath of the value, or `null`.
 */
function propertyValuePath(objectPath, key) {
  const index = objectPath.node.properties.findLastIndex(item => propertyName(item) === key);

  return index === -1 ? null : valuePathOf(objectPath.get('properties', index));
}

/**
 * The NodePaths of the attributes of a JSX element.
 *
 * @param {object} openingElement NodePath of a `JSXOpeningElement`.
 * @returns {object[]} The attribute paths.
 */
function attributePaths(openingElement) {
  return openingElement.node.attributes.map((item, index) => openingElement.get('attributes', index));
}

/**
 * The values a JSX element gives a key: the attribute of that name, the key in its `settings` object (a literal, or a
 * name that holds one), and `UNKNOWN_VALUE` for a spread attribute or a `settings` value the tool cannot read.
 *
 * @param {Env} env Part state.
 * @param {object} openingElement NodePath of a `JSXOpeningElement`.
 * @param {string} key The key.
 * @returns {Array<object|symbol>} The values.
 */
function elementValues(env, openingElement, key) {
  return attributePaths(openingElement).flatMap((attribute) => {
    if (attribute.node.type === 'JSXSpreadAttribute') {
      return [UNKNOWN_VALUE];
    }

    const name = attributeName(attribute.node);

    if (name === key) {
      return [valueOfProperty(attribute.node) ?? UNKNOWN_VALUE];
    }

    if (name !== 'settings') {
      return [];
    }

    const settings = literalOf(env, valuePathOf(attribute), 'ObjectExpression');

    return settings ? objectValues(env, settings, key) : [UNKNOWN_VALUE];
  });
}

/**
 * The column objects of an array the `columns` option holds: its object literals, from a literal or a name that holds
 * one. A computed array, or an item that is not an object literal, gives nothing.
 *
 * @param {Env} env Part state.
 * @param {object|null} valuePath NodePath of the value of `columns`, or `null`.
 * @returns {object[]} NodePaths of the `ObjectExpression` items.
 */
function columnObjectsOf(env, valuePath) {
  const array = literalOf(env, valuePath, 'ArrayExpression');

  return array ? array.node.elements.map((item, index) => array.get('elements', index))
    .filter(item => item.node?.type === 'ObjectExpression') : [];
}

/**
 * The values the columns of a grid object or element give a key: the object literals of its `columns` array (also
 * the one of the `settings` of an element), and its `<HotColumn>` children.
 *
 * @param {Env} env Part state.
 * @param {{object: object|null, element: object|null}} holder The grid.
 * @param {string} key The key.
 * @returns {Array<object|symbol>} The values.
 */
function columnValues(env, holder, key) {
  const element = holder.element ?? settingsElementOf(holder.object);
  const columns = holder.object ? columnObjectsOf(env, propertyValuePath(holder.object, 'columns')) : [];
  const values = [];

  if (element) {
    for (const attribute of attributePaths(element)) {
      const name = attribute.node.type === 'JSXAttribute' ? attributeName(attribute.node) : null;
      const settings = name === 'settings' && holder.element
        ? literalOf(env, valuePathOf(attribute), 'ObjectExpression') : null;

      if (name === 'columns') {
        columns.push(...columnObjectsOf(env, valuePathOf(attribute)));
      } else if (settings) {
        columns.push(...columnObjectsOf(env, propertyValuePath(settings, 'columns')));
      }
    }

    const elementPath = element.parent;

    elementPath.node.children.forEach((child, index) => {
      const childPath = elementPath.get('children', index);

      if (child.type === 'JSXElement' && env.bindings().getComponent(childPath) === 'HotColumn') {
        values.push(...elementValues(env, childPath.get('openingElement'), key));
      }
    });
  }

  return [...values, ...columns.flatMap(column => objectValues(env, column, key))];
}

/**
 * The grid or column that holds the object or element of a property, one level up the cascade: the object or wrapper
 * element whose `columns`, `cell`, or `cells` option holds it, or the `<HotTable>` element around a `<HotColumn>`.
 *
 * @param {Env} env Part state.
 * @param {{object: object|null, element: object|null}} origin The object or element a property belongs to.
 * @returns {{object: object|null, element: object|null}|null} The holder, or `null` when the file does not show it
 * (the option holds a name, or the object is built elsewhere).
 */
function holderAbove(env, origin) {
  if (origin.element) {
    const parent = origin.element.parent?.parent;

    return parent?.node.type === 'JSXElement' && env.bindings().getComponent(parent) === 'HotTable'
      ? { object: null, element: parent.get('openingElement') } : null;
  }

  for (let path = origin.object.parent; path && path.node.type !== 'Program'; path = path.parent) {
    const { node } = path;

    if (node.type === 'JSXAttribute' && LOWER_LEVEL_OPTIONS.has(attributeName(node))) {
      return { object: null, element: path.parent };
    }

    if (['ObjectProperty', 'Property', 'ObjectMethod'].includes(node.type)
      && LOWER_LEVEL_OPTIONS.has(propertyName(node))
      && path.parent?.node.type === 'ObjectExpression') {
      return { object: path.parent, element: null };
    }
  }

  return null;
}

/**
 * The grids of the part that a `new` expression makes, each with the object literals of its settings: the settings
 * object of `new Handsontable(element, { ... })` that the finder is sure of, written there or held by a name of the file
 * for its whole life (one hop; two grids made from one such object share it), and the argument of each
 * `updateSettings()` call on a name that holds the grid for its whole life (`null` for an argument that is not an
 * object literal). Read once per part.
 *
 * @param {Env} env Part state.
 * @returns {{byCreation: Map<object, Grid>, bySettings: Map<object, Grid>}} The grids, by the node of the `new`
 * expression and by the node of each of their settings objects.
 */
function gridsOfPart(env) {
  return env.cached('gridsOfPart', () => {
    const byCreation = new Map();
    const bySettings = new Map();
    const sure = new Set(env.optionList()
      .filter(item => item.role === 'grid' && item.confidence === 'high')
      .map(item => item.path.node));

    env.find(env.j.NewExpression).forEach((path) => {
      const settings = path.node.arguments.length > 1 ? literalOf(env, path.get('arguments', 1), 'ObjectExpression')
        : null;

      if (settings && sure.has(settings.node)) {
        // Two grids made from one settings object share it, so the updates of either count above its columns.
        const grid = bySettings.get(settings.node) ?? { settings, updates: [] };

        byCreation.set(path.node, grid);
        bySettings.set(settings.node, grid);
      }
    });

    env.find(env.j.CallExpression).forEach((path) => {
      const callee = unwrapNode(path.node.callee);
      const isUpdate = ['MemberExpression', 'OptionalMemberExpression'].includes(callee.type)
        && memberName(callee) === 'updateSettings' && path.node.arguments.length > 0;
      const grid = isUpdate ? gridOfReceiver(env, unwrapPath(path.get('callee')).get('object'), byCreation) : null;

      if (grid) {
        const argument = literalOf(env, path.get('arguments', 0), 'ObjectExpression');

        grid.updates.push(argument);

        if (argument) {
          bySettings.set(argument.node, grid);
        }
      }
    });

    return { byCreation, bySettings };
  });
}

/**
 * The grid a receiver of a call holds: a name of the file that holds a `new Handsontable(...)` expression for its
 * whole life (one hop).
 *
 * @param {Env} env Part state.
 * @param {object|null} receiver NodePath of the receiver, or `null`.
 * @param {Map<object, Grid>} [byCreation] The grids by `new` expression (`gridsOfPart()`).
 * @returns {Grid|null} The grid, or `null` when the tool cannot tell which grid the receiver holds.
 */
function gridOfReceiver(env, receiver, byCreation = gridsOfPart(env).byCreation) {
  const target = receiver ? unwrapPath(receiver) : null;
  const held = target?.node && isReference(target.node) ? env.resolver().hop(target) : null;

  return held ? byCreation.get(unwrapNode(held.node)) ?? null : null;
}

/**
 * The values a grid of the part gives a key: its settings, each of its `updateSettings()` objects, and, for a cell,
 * the columns of each of them.
 *
 * @param {Env} env Part state.
 * @param {Grid} grid The grid.
 * @param {string} role `column` or `cell`.
 * @param {string} key The key.
 * @returns {Array<object|symbol>} The values.
 */
function gridValues(env, grid, role, key) {
  return [grid.settings, ...grid.updates].flatMap((objectPath) => {
    if (objectPath === null) {
      return [UNKNOWN_VALUE];
    }

    const columns = role === 'cell' ? columnValues(env, { object: objectPath, element: null }, key) : [];

    return [...objectValues(env, objectPath, key), ...columns];
  });
}

/**
 * The values that the option objects and wrapper elements of a higher level than a role give a key anywhere in the
 * part: the fallback of the `above` modifier when the holder of a property is not in sight. Only the objects the finder
 * is sure of count, and their own keys. Read once per part, role, and key.
 *
 * @param {Env} env Part state.
 * @param {string} role `column` or `cell`.
 * @param {string} key The key.
 * @param {boolean} [bound] For an object a component template binds: leave out the objects of other grids.
 * @returns {object[]} The value nodes of a grid (or, for a cell, a grid or a column) of the part.
 */
function higherLevelValues(env, role, key, bound = false) {
  return env.cached(`higherLevelValues:${role}:${key}:${bound}`, () => {
    const higher = role === 'cell' ? ['grid', 'column'] : ['grid'];
    const components = role === 'cell' ? ['HotTable', 'HotColumn'] : ['HotTable'];
    const values = [];

    // An object the finder only guesses to be a grid (`medium`) is not a level above: a column preset built with
    // `Object.assign({ type, dateFormat }, overrides)` has the keys of a grid.
    // An object a template binds has its grid in sight: the `<hot-table>`. The settings another tag binds, the
    // settings of `new Handsontable()`, and a JSX wrapper are other grids, so only what may reach that grid counts
    // (an `updateSettings()` the tool cannot tie to a grid, an annotated object).
    const otherGrid = origin => bound && ['settings-binding', 'new', 'jsx-settings'].includes(origin.split(':')[0]);

    for (const { path, role: level, confidence, origin } of env.optionList()) {
      if (confidence === 'high' && higher.includes(level) && path.node.type === 'ObjectExpression'
        && !otherGrid(origin)) {
        values.push(...path.node.properties.filter(item => propertyName(item) === key)
          .map(item => valueOfProperty(item) ?? UNKNOWN_VALUE));
      }
    }

    env.find(env.j.JSXOpeningElement).forEach((path) => {
      if (!bound && components.includes(env.bindings().getComponent(path))) {
        values.push(...path.node.attributes
          .filter(attribute => attribute.type === 'JSXAttribute' && attributeName(attribute) === key)
          .map(attribute => valueOfProperty(attribute) ?? UNKNOWN_VALUE));
      }
    });

    return values;
  });
}

/**
 * The objects of the part that a template binds, by node, with each `<hot-table>` that binds them (`boundBy` of
 * `analyzeOptionObjects()`). Read once per part.
 *
 * @param {Env} env Part state.
 * @returns {Map<object, import('../lib/option-objects.mjs').BoundTag[]>} The tags by object node.
 */
function boundTags(env) {
  return env.cached('boundTags', () => new Map(env.optionList().filter(item => item.boundBy)
    .map(item => [item.path.node, item.boundBy])));
}

/**
 * The values one `<hot-table>` gives a key: a plain attribute and a bound string literal are the string they say, any
 * other bound value is `UNKNOWN_VALUE`. A `settings` binding gives the values of the objects it holds when it binds a
 * name the finder follows (`tag.settings`), the value of the key in an object literal written in the attribute, and
 * `UNKNOWN_VALUE` for anything else, as does `v-bind`. For a cell, the columns the same tag binds, and the columns of
 * its settings objects, are a level above too.
 *
 * @param {Env} env Part state.
 * @param {import('../lib/option-objects.mjs').BoundTag} tag The tag.
 * @param {string} role `column` or `cell`.
 * @param {string} key The key.
 * @returns {Array<object|symbol>} The values, as value nodes or `UNKNOWN_VALUE`.
 */
function tagValues(env, tag, role, key) {
  const literal = text => (text === null ? UNKNOWN_VALUE : { type: 'StringLiteral', value: text });
  const values = [];

  tag.attributes.forEach(({ attribute, option, bound, value }) => {
    if (option === key) {
      values.push(literal(bound ? literalOfExpression(value) : value));
    } else if (option === 'settings' && tag.settings.length > 0) {
      tag.settings.forEach(objectPath => values.push(...objectValues(env, objectPath, key)));
    } else if (option === 'settings' || attribute === 'v-bind') {
      if (!/^\s*\{/.test(value ?? '')) {
        values.push(UNKNOWN_VALUE);
      } else if (valueOfKey(value, key) !== null) {
        values.push(literal(literalOfExpression(valueOfKey(value, key))));
      }
    }
  });

  if (role === 'cell') {
    env.optionList().filter(item => item.role === 'column' && item.boundBy?.includes(tag))
      .forEach(item => values.push(...objectValues(env, item.path, key)));
    tag.settings.forEach(objectPath => values.push(...columnValues(env, { object: objectPath, element: null }, key)));
  }

  return values;
}

/**
 * The values the level above the object or element of a property gives a key (the `above` modifier).
 *
 * - A holder in sight: its own values (an element also through its `settings`), and, for a cell, those of its
 *   columns. A grid that `new Handsontable(...)` makes also counts the objects of its `updateSettings()` calls, because
 *   each call merges into the settings the grid has.
 * - An `updateSettings()` object of a grid the tool knows: the values of that grid.
 * - No holder in sight, or an `updateSettings()` object of a receiver the tool cannot follow: the values of every
 *   higher level of the part (`higherLevelValues()`).
 * - An object a component template binds (`boundBy`): also the values of each `<hot-table>` that binds it
 *   (`tagValues()`).
 *
 * @param {Env} env Part state.
 * @param {{object: object|null, element: object|null}} origin The object or element a property belongs to.
 * @param {string} role `column` or `cell`.
 * @param {string} key The key.
 * @returns {Array<object|symbol>} The values.
 */
function valuesAbove(env, origin, role, key) {
  // A template binds the array that holds the object: the `<hot-table>` is a level above it too, beside what the
  // script shows.
  const tags = origin.object ? boundTags(env).get(origin.object.node) ?? [] : [];
  const bound = tags.flatMap(tag => tagValues(env, tag, role, key));

  return [...bound, ...scriptValuesAbove(env, origin, role, key, tags.length > 0)];
}

/**
 * The values the script gives a key above the object or element of a property (`valuesAbove()` without the template).
 *
 * @param {Env} env Part state.
 * @param {{object: object|null, element: object|null}} origin The object or element a property belongs to.
 * @param {string} role `column` or `cell`.
 * @param {string} key The key.
 * @param {boolean} bound Whether a component template binds the object.
 * @returns {Array<object|symbol>} The values.
 */
function scriptValuesAbove(env, origin, role, key, bound) {
  const holder = holderAbove(env, origin);

  if (holder === null) {
    return higherLevelValues(env, role, key, bound);
  }

  if (holder.object) {
    const grid = gridsOfPart(env).bySettings.get(holder.object.node);

    if (grid) {
      return gridValues(env, grid, role, key);
    }

    if (isUpdateSettingsArgument(env, holder.object)) {
      return higherLevelValues(env, role, key, bound);
    }
  }

  const own = holder.element ? elementValues(env, holder.element, key) : objectValues(env, holder.object, key);

  return role === 'cell' ? [...own, ...columnValues(env, holder, key)] : own;
}

/**
 * The text of a value that is a string literal: `'text'`, `"text"`, a template literal with no expression, or a JSX
 * attribute string.
 *
 * @param {object|symbol|null|undefined} value A value node, or `UNKNOWN_VALUE`.
 * @returns {string|null} The text, or `null` for any other value.
 */
function literalText(value) {
  if (!value || typeof value === 'symbol') {
    return null;
  }

  const node = unwrapNode(value.type === 'JSXExpressionContainer' ? value.expression : value);

  return node.type === 'TemplateLiteral' && node.expressions.length > 0 ? null : stringValue(node);
}

/**
 * Whether the level above sets a key to something else than the property does: some value above, and one of them
 * that is not the same string literal as the property's own value. A value the tool cannot read counts as another.
 *
 * @param {Array<object|symbol>} values The values above (`valuesAbove()`).
 * @param {object|null|undefined} own The value node of the property.
 * @returns {boolean} `true` when the property may drop an option of the level above.
 */
function differsAbove(values, own) {
  const text = literalText(own);

  return values.length > 0 && (text === null || values.some(value => literalText(value) !== text));
}

/**
 * Whether an object is the argument of an `updateSettings()` call of a grid, as the option object finder says.
 *
 * @param {Env} env Part state.
 * @param {object|null} objectPath NodePath of an `ObjectExpression`, or `null`.
 * @returns {boolean} `true` for `hot.updateSettings({ ... })`.
 */
function isUpdateSettingsArgument(env, objectPath) {
  return objectPath !== null && env.optionList()
    .some(item => item.path.node === objectPath.node && item.origin.startsWith('updateSettings'));
}

/**
 * The `<HotTable>` element whose `settings` attribute is an object literal.
 *
 * @param {object|null} objectPath NodePath of an `ObjectExpression`, or `null`.
 * @returns {object|null} NodePath of the `JSXOpeningElement`, or `null` when the object is not such a value.
 */
function settingsElementOf(objectPath) {
  const container = objectPath?.parent;
  const attribute = container?.node.type === 'JSXExpressionContainer' ? container.parent : null;

  return attribute?.node.type === 'JSXAttribute' && attributeName(attribute.node) === 'settings'
    ? attribute.parent : null;
}

/**
 * The cell object an assignment sets a key of inside a `cells` function: `cellProperties.type = 'text'`, where
 * `cellProperties` is a `const` or `let` of that function that holds an object literal and that the function returns.
 * An assignment to any other object (`input.type = 'checkbox'` in a renderer) is not a cell.
 *
 * @param {Env} env Part state.
 * @param {object} assignment NodePath of the `AssignmentExpression`.
 * @returns {{object: object, element: null}|null} The origin of the cell (its object literal), or `null`.
 */
function cellOfAssignment(env, assignment) {
  const target = unwrapNode(assignment.node.left.object);
  let fn = assignment.parent;

  while (fn && !FUNCTION_TYPES.has(fn.node.type)) {
    fn = fn.parent;
  }

  const binding = fn && target.type === 'Identifier' ? lookup(assignment.get('left', 'object'), target.name) : null;

  if (!binding || !['const', 'let', 'var'].includes(binding.kind) || !binding.init
    || unwrapNode(binding.init).type !== 'ObjectExpression' || !isCellsFunction(fn)) {
    return null;
  }

  const declarator = env.j(fn).find(env.j.VariableDeclarator).paths().find(path => path.node === binding.node);

  if (!declarator || enclosingFunction(declarator) !== fn.node || !returnsName(env, fn, target.name)) {
    return null;
  }

  return { object: unwrapPath(declarator.get('init')), element: null };
}

/**
 * The nearest function around a path.
 *
 * @param {object} path A NodePath.
 * @returns {object|null} The function node, or `null`.
 */
function enclosingFunction(path) {
  for (let current = path.parent; current; current = current.parent) {
    if (FUNCTION_TYPES.has(current.node.type)) {
      return current.node;
    }
  }

  return null;
}

/**
 * Whether a function is the value of a `cells` option: `cells(row, col) { ... }`, `cells: function () {...}`, or
 * `cells={(row, col) => {...}}`.
 *
 * @param {object} fn NodePath of a function.
 * @returns {boolean} `true` for the function of a `cells` option.
 */
function isCellsFunction(fn) {
  if (fn.node.type === 'ObjectMethod') {
    return propertyName(fn.node) === 'cells';
  }

  let path = fn;

  while (['TSAsExpression', 'ParenthesizedExpression', 'JSXExpressionContainer'].includes(path.parent?.node.type)) {
    path = path.parent;
  }

  const { node } = path.parent ?? {};

  return (['ObjectProperty', 'Property'].includes(node?.type) && propertyName(node) === 'cells'
      && node.value === path.node)
    || (node?.type === 'JSXAttribute' && attributeName(node) === 'cells');
}

/**
 * Whether a function returns a name: a `return name` statement of the function itself, not of a function inside it.
 *
 * @param {Env} env Part state.
 * @param {object} fn NodePath of a function.
 * @param {string} name The name.
 * @returns {boolean} `true` when the function returns the name.
 */
function returnsName(env, fn, name) {
  return env.j(fn).find(env.j.ReturnStatement).paths().some(path => enclosingFunction(path) === fn.node
    && unwrapNode(path.node.argument ?? { type: 'EmptyStatement' }).type === 'Identifier'
    && unwrapNode(path.node.argument).name === name);
}

/**
 * Find the matches of a `property` matcher: an object property or JSX attribute at a dotted key path.
 *
 * @param {Env} env Part state.
 * @param {Compiled} node The compiled matcher.
 * @returns {Match[]} The matches.
 */
function matchProperty(env, node) {
  if (env.ctx.fileKind === 'template') {
    return matchTemplateProperty(env, node);
  }

  const { j } = env;
  const { spec, re } = node;
  const paths = propertyPaths(spec);
  const place = spec.in ?? (env.requires === 'option-object' ? 'option-object' : null);
  const optionOnly = ['option-object', 'column', 'grid', 'cell'].includes(place);
  const seen = new Set();
  const matches = [];

  const visit = (path) => {
    if (seen.has(path.node)) {
      return;
    }

    seen.add(path.node);

    const name = path.node.type === 'JSXAttribute' ? attributeName(path.node) : propertyName(path.node);

    for (const segments of paths) {
      if (segments[segments.length - 1] !== name) {
        continue;
      }

      const origin = resolveOrigin(path, segments);

      if (!origin) {
        continue;
      }

      if (optionOnly && !(origin.element ? env.bindings().getComponent(origin.element)
        : env.optionNodes().has(origin.object.node))) {
        continue;
      }

      // An object that another receiver than the grid takes (`form.updateSettings({ ... })`) is not Handsontable's.
      if (origin.object && isClaimed(origin.object, env.claimedNodes())) {
        continue;
      }

      if (['column', 'grid', 'cell'].includes(spec.in) && roleOfOrigin(env, origin) !== spec.in) {
        continue;
      }

      if (spec.above !== undefined
        && !differsAbove(valuesAbove(env, origin, spec.in, spec.above), valueOfProperty(path.node))) {
        continue;
      }

      if (spec.in === 'menu-item' && !(origin.object && isMenuItem(origin.object))) {
        continue;
      }

      const value = valueOfProperty(path.node);

      if (spec.siblingKey !== undefined) {
        const members = origin.element
          ? origin.element.node.attributes.filter(item => item.type === 'JSXAttribute')
          : origin.object.node.properties;
        const nameOf = item => (origin.element ? attributeName(item) : propertyName(item));
        const named = members.filter(item => nameOf(item) === spec.siblingKey);

        if (named.length === 0) {
          continue;
        }

        // The last member of that name is the one that counts. A sibling set to `false` or `null` is off.
        const effective = named[named.length - 1];

        if (spec.siblingValueIsNot !== undefined
          && listOf(spec.siblingValueIsNot).some(kind => isValueKind(effective, valueOfProperty(effective), kind))) {
          continue;
        }
      }

      if (spec.withoutSiblingKey !== undefined && !certainlyLacks(env, origin, spec.withoutSiblingKey)) {
        continue;
      }

      if (spec.withKey !== undefined) {
        const target = unwrapNode(value);

        const hasKey = target?.type === 'ObjectExpression'
          && target.properties.some(item => propertyName(item) === spec.withKey);

        if (!hasKey) {
          continue;
        }
      }

      let variable = false;

      if (re.value) {
        let text = stringValue(unwrapNode(value));
        const target = value ? unwrapNode(value) : null;

        if (text === null && spec.viaReference && target && isReference(target)
          && !isUndefinedName(valuePathOf(path))) {
          const valuePath = valuePathOf(path);
          const resolved = valuePath ? env.resolver().hop(valuePath) : null;

          text = resolved ? stringValue(resolved.node) : null;
          // A reference that does not resolve (or resolves to another reference or a call) may hold a matching string.
          // One that resolves to an object or another literal does not.
          variable = resolved === null || isReference(resolved.node) || resolved.node.type === 'CallExpression';
        }

        if (!variable && (text === null || !re.value.test(text))) {
          continue;
        }
      }

      if (spec.valueIs !== undefined && !isValueKind(path.node, value, spec.valueIs)) {
        const target = value ? unwrapNode(value) : null;

        // With `viaReference`, a name that holds an array or a function in the same file counts as one (a `const`, or a
        // function declaration), and a name the tool cannot follow (an import, a parameter, a `let`) matches with the
        // `variableMessage`, because it may hold one.
        if (!(spec.viaReference && target && isReference(target)) || isUndefinedName(valuePathOf(path))) {
          continue;
        }

        const valuePath = valuePathOf(path);
        const resolved = valuePath ? env.resolver().hop(valuePath) : null;

        // A function declaration is a function: no `variableMessage` for it, and no match for the other kind.
        const declaration = resolved === null && valuePath && target.type === 'Identifier'
          && lookup(valuePath, target.name, 'value')?.kind === 'function';
        const held = resolved?.node ?? null;
        let verdict = 'skip';

        if (declaration ? spec.valueIs === 'function' : held !== null && isValueKind(null, held, spec.valueIs)) {
          verdict = 'match';
        } else if (!declaration && (held === null || isReference(held) || held.type === 'CallExpression')) {
          verdict = 'variable';
        }

        if (verdict === 'skip') {
          continue;
        }

        variable = verdict === 'variable';
      }

      matches.push(matchAt(path, { ...(variable ? { variable: true } : {}), site: path }));
    }
  };

  [j.ObjectProperty, j.Property, j.ObjectMethod, j.JSXAttribute]
    .filter(Boolean)
    .forEach(type => env.find(type).forEach(visit));

  if (spec.in === 'menu-item' || spec.in === 'grid') {
    return matches;
  }

  // With `above`, a column reads no dynamic site: `setCellMeta()` sets a cell.
  if (spec.above !== undefined && spec.in !== 'cell') {
    return matches;
  }

  const dynamic = matchDynamicProperty(env, node, spec.in === 'cell' ? site => isCellSiteBelow(env, site, spec.above)
    : null);

  return [...matches, ...dynamic];
}

/**
 * Whether a dynamic site sets a cell, and, with `above`, one below a level that sets the key to something else. An
 * assignment counts only on the object a `cells` function returns (`cellOfAssignment()`): any other assignment sets a
 * key of an object the tool cannot place (`input.type = 'checkbox'` in a renderer). A `setCellMeta()` call on a name
 * that holds a grid reads that grid, and any other call reads every higher level of the part.
 *
 * @param {Env} env Part state.
 * @param {import('../lib/option-sites.mjs').DynamicSite} site The site.
 * @param {string|undefined} above The `above` key, or `undefined`.
 * @returns {boolean} `true` when the site counts.
 */
function isCellSiteBelow(env, site, above) {
  if (site.form === 'assignment') {
    const origin = site.path ? cellOfAssignment(env, site.path) : null;

    return origin !== null
      && (above === undefined || differsAbove(valuesAbove(env, origin, 'cell', above), site.value));
  }

  if (above === undefined) {
    return true;
  }

  const grid = gridOfReceiver(env, site.receiver ?? null);
  const values = grid ? gridValues(env, grid, 'cell', above) : higherLevelValues(env, 'cell', above);

  return differsAbove(values, site.value);
}

/**
 * Whether a value node is an object literal with a key.
 *
 * @param {object|null|undefined} value A value node.
 * @param {string} key Key name.
 * @returns {boolean} `true` for an object literal that sets the key.
 */
function objectHasKey(value, key) {
  const target = value ? unwrapNode(value) : null;

  return target?.type === 'ObjectExpression' && target.properties.some(item => propertyName(item) === key);
}

/**
 * Find the places a `property` matcher's option is set by assignment (`column.dateFormat = ...`) or by
 * `setCellMeta()` in a Handsontable file. A dotted path matches `a.b = ...` and `x.a.b = ...`, and a value of `a`
 * that is an object literal with `b`. The `valueMatches` and `withKey` modifiers apply to the assigned value.
 *
 * @param {Env} env Part state.
 * @param {Compiled} node The compiled matcher.
 * @param {((site: object) => boolean)|null} [keep] Which sites may count, or `null` for every site.
 * @returns {Match[]} The matches.
 */
function matchDynamicProperty(env, node, keep = null) {
  const { spec, re } = node;

  if (!env.bindings().isHotFile || spec.siblingKey !== undefined || spec.withoutSiblingKey !== undefined) {
    return [];
  }

  const paths = propertyPaths(spec);
  const bindings = env.bindings();
  const matches = (site, segments) => {
    const last = segments[segments.length - 1];
    const before = segments[segments.length - 2];
    const set = site.name === last && (segments.length === 1 || site.parent === before);
    const holds = segments.length > 1 && site.name === before && objectHasKey(site.value, last);

    if (!set && !holds) {
      return false;
    }

    if (set && spec.withKey !== undefined && !objectHasKey(site.value, spec.withKey)) {
      return false;
    }

    if (spec.valueIs !== undefined && !isValueKind(null, site.value, spec.valueIs)) {
      return false;
    }

    if (re.value) {
      const text = site.value ? stringValue(unwrapNode(site.value)) : null;

      return text !== null && re.value.test(text);
    }

    return true;
  };

  return env.dynamicSites()
    // A call on a receiver the file shows to be another object (not the grid) sets nothing of ours.
    .filter(site => !site.receiver || receiverOfGrid(site.receiver, bindings) !== 'other')
    .filter(site => paths.some(segments => matches(site, segments)))
    // After the name test, so only the sites of the key pay for the more costly test of `keep`.
    .filter(site => keep === null || keep(site))
    .map(site => ({ line: site.line }));
}

/**
 * A template attribute whose value is an expression: Vue `:name` and `v-bind:name`, Angular `[name]` and `bind-name`.
 */
const BOUND_ATTRIBUTE = /^(?::|v-bind:|bind-|\[)/;

/**
 * The text a string literal says, when the whole expression is one: `'auto'`, `"auto"`, or a template literal with no
 * expression in it. Any other expression (a name, a conditional, a call) gives `null`.
 *
 * @param {string|null|undefined} expression The text of a bound attribute.
 * @returns {string|null} The text inside the quotes.
 */
function literalOfExpression(expression) {
  const match = /^\s*(['"`])((?:(?!\1)[^\\]|\\.)*)\1\s*$/s.exec(expression ?? '');

  return match && !(match[1] === '`' && /\$\{/.test(match[2])) ? match[2] : null;
}

/**
 * The text of the value of one key in the object literal a `settings` binding holds (`{ height: 'auto', data }`): from
 * after the colon to the comma or brace that ends it, with quotes and brackets kept whole. A key written as a shorthand,
 * or not written, gives `null`.
 *
 * @param {string|null} text The text of the binding.
 * @param {string} key The option name.
 * @returns {string|null} The text of the value.
 */
function valueOfKey(text, key) {
  const start = new RegExp(`(?<![\\w$.])(?:${key}|'${key}'|"${key}")\\s*:\\s*`).exec(text ?? '');

  if (!start) {
    return null;
  }

  const from = start.index + start[0].length;
  let depth = 0;
  let quote = null;
  let end = from;

  for (; end < text.length; end += 1) {
    const char = text[end];

    if (quote !== null) {
      if (char === '\\') {
        end += 1;
      } else if (char === quote) {
        quote = null;
      }
    } else if (char === '\'' || char === '"' || char === '`') {
      quote = char;
    } else if ('([{'.includes(char)) {
      depth += 1;
    } else if (')]}'.includes(char)) {
      if (depth === 0) {
        break;
      }

      depth -= 1;
    } else if (char === ',' && depth === 0) {
      break;
    }
  }

  const value = text.slice(from, end).trim();

  return value === '' ? null : value;
}

/**
 * Whether a bound expression is a function or an array literal, as a `valueIs` modifier asks.
 *
 * @param {string|null} expression The text of the expression.
 * @param {boolean|null|'array'|'function'} expected What the modifier wants.
 * @returns {boolean} `true` when the text is that.
 */
function expressionIs(expression, expected) {
  const text = expression?.trim() ?? '';

  switch (expected) {
    case 'array':
      return text.startsWith('[');
    case 'function':
      return /^(?:async\s+)?(?:function\b|(?:\([^()]*\)|[A-Za-z_$][\w$]*)\s*=>)/.test(text);
    default:
      return text === String(expected);
  }
}

/**
 * Find the matches of a `property` matcher in a template: attributes of the wrapper tags (`<hot-column>`,
 * `<HotColumn>`, ...) that bind the option, in kebab-case or camel-case, with `:`, `v-bind:`, or `[...]`, and
 * `settings` bindings that name it. The option is the first segment of the dotted path. For a longer path, an
 * attribute whose value is an object literal must name the next segment, while a value that is a reference is kept,
 * because the template cannot say what it holds. The `valueMatches` modifier tests the attribute value, and a bound
 * attribute that holds one string literal (`:height="'auto'"`) is tested by the text of the literal too. An option
 * written in an object literal of a `settings` binding (`:settings="{ height: 'auto' }"`) is read the same way. The
 * `valueIs` modifier reads `true`, `false`, and `null` written out, and an array literal or a function (an arrow or a
 * `function` expression) in a bound attribute. A bound name (`:col-widths="widths"`) is never followed.
 *
 * @param {Env} env Part state.
 * @param {Compiled} node The compiled matcher.
 * @returns {Match[]} The matches.
 */
function matchTemplateProperty(env, node) {
  const { spec, re } = node;

  if (spec.siblingKey !== undefined || spec.withoutSiblingKey !== undefined) {
    return [];
  }
  const paths = propertyPaths(spec);
  const named = word => new RegExp(`(?<![\\w$])${word}(?![\\w$])`);

  // A template has no nesting the tool reads, so the level above is any `<hot-table>` of the part that sets the key,
  // or that binds `settings` to something other than an object literal (a name the tool does not follow).
  // The two lists are asked for apart: a `settings` binding is read key by key only when `settings` is not a name asked for.
  const table = site => /^hot-?table$/i.test(site.tag);

  if (spec.above !== undefined && !templateOptionSites(env.markup(), [spec.above]).some(table)
    && !templateOptionSites(env.markup(), ['settings']).some(site => table(site) && !/^\s*\{/.test(site.value ?? ''))) {
    return [];
  }

  return templateOptionSites(env.markup(), paths.map(segments => segments[0]))
    .filter((site) => {
      if (spec.in === 'column' && !/column/i.test(site.tag)) {
        return false;
      }

      // A template has no element of a cell, and the grid is the `<hot-table>` element.
      if (spec.in === 'cell' || (spec.in === 'grid' && !/^hot-?table$/i.test(site.tag))) {
        return false;
      }

      const needs = [...paths.filter(segments => segments[0] === site.name && segments.length > 1)
        .map(segments => segments[1]), ...(spec.withKey === undefined ? [] : [spec.withKey])];
      const literal = site.value !== null && /^\s*\{/.test(site.value.replace(/^['"]/, ''));

      if (needs.length > 0 && literal && !needs.some(word => named(word).test(site.value))) {
        return false;
      }

      // The expression the option is set to: a bound attribute holds one, and a `settings` binding holds an object
      // literal that may set the option. An attribute with no binding holds text, which no `valueIs` reads.
      const direct = optionOfAttribute(site.attribute) === site.name;
      const bound = BOUND_ATTRIBUTE.test(site.attribute);
      let expression = valueOfKey(site.value, site.name);

      if (direct) {
        expression = bound ? site.value : null;
      }

      if (spec.valueIs !== undefined && !expressionIs(expression, spec.valueIs)) {
        return false;
      }

      if (!re.value) {
        return true;
      }

      return (site.value !== null && re.value.test(site.value))
        || (expression !== null && literalOfExpression(expression) !== null
          && re.value.test(literalOfExpression(expression)));
    })
    .map(site => ({ line: site.line }));
}

/**
 * Find the matches of an `annotatedObject` matcher: an object literal that a type annotation, `as`, or `satisfies`
 * names with one of the listed types (the last segment of a qualified name counts), as in
 * `const format: NumericFormatOptions = { ... }`. With `recordEntries` and `withKey`, it matches instead each entry of an
 * object annotated `Record<K, Type>` whose value is an object literal that sets the key, at that key, as in
 * `{ fxRate: { pattern: '0.00' } } satisfies Record<string, NumericFormatOptions>`.
 *
 * @param {Env} env Part state.
 * @param {Compiled} node The compiled matcher.
 * @returns {Match[]} The matches, at the object.
 */
function matchAnnotatedObject(env, node) {
  const { j } = env;
  const names = new Set(listOf(node.spec.annotatedObject));
  const records = node.spec.recordEntries === true;
  const lastName = (type) => {
    const reference = type?.type === 'TSTypeAnnotation' ? type.typeAnnotation : type;
    const typeName = reference?.type === 'TSTypeReference' ? reference.typeName : null;

    return typeName?.type === 'TSQualifiedName' ? typeName.right.name : typeName?.name;
  };
  const named = (type) => {
    if (!records) {
      return names.has(lastName(type));
    }

    // `Record<K, Named>`: the values of the object are the named type.
    const reference = type?.type === 'TSTypeAnnotation' ? type.typeAnnotation : type;

    return lastName(reference) === 'Record' && reference.typeName.type === 'Identifier'
      && names.has(lastName(typeArguments(reference)[1]));
  };

  const matches = [];
  const report = (object) => {
    if (!records) {
      matches.push({ line: lineOfNode(object), object });

      return;
    }

    for (const entry of object.properties) {
      const value = entry.type === 'ObjectProperty' ? unwrapNode(entry.value) : null;
      const key = value?.type === 'ObjectExpression'
        ? value.properties.find(property => propertyName(property) === node.spec.withKey) : null;

      if (key) {
        matches.push({ line: lineOfNode(key), object: value });
      }
    }
  };

  env.find(j.VariableDeclarator).forEach((path) => {
    const init = path.node.init ? unwrapNode(path.node.init) : null;

    if (init?.type === 'ObjectExpression' && named(path.node.id.typeAnnotation)) {
      report(init);
    }
  });

  [j.TSAsExpression, j.TSSatisfiesExpression].filter(Boolean).forEach((type) => {
    env.find(type).forEach((path) => {
      const expression = records ? unwrapNode(path.node.expression) : path.node.expression;

      if (expression.type === 'ObjectExpression' && named(path.node.typeAnnotation)) {
        report(expression);
      }
    });
  });

  return matches;
}

/**
 * Whether the `receiver` of a `call` matcher names a plugin: `{ "plugin": "loading" }`.
 *
 * @param {unknown} receiver The `receiver` field.
 * @returns {boolean} `true` for an object with a `plugin` field.
 */
function isPluginReceiverSpec(receiver) {
  return typeof receiver === 'object' && receiver !== null && !Array.isArray(receiver) && 'plugin' in receiver;
}

/**
 * Whether the first argument of a call may set one of the keys: an object literal that names a key, or any argument that
 * is not an object literal with plain keys (a name, a call result, a spread, a computed key). A name is not followed:
 * passing it to the call is one of the uses that may change the object it holds.
 *
 * @param {object} callPath NodePath of the call.
 * @param {string[]} keys The key names.
 * @returns {boolean} `false` only when the argument is an object literal that certainly sets none of them, or when the
 * call has no argument.
 */
function argumentMayHaveKey(callPath, keys) {
  const [argument] = callPath.node.arguments;

  if (argument === undefined) {
    return false;
  }

  const target = unwrapNode(argument);

  if (target.type !== 'ObjectExpression') {
    return true;
  }

  return target.properties.some((item) => {
    const plain = item.type === 'ObjectProperty' || item.type === 'ObjectMethod';

    return !plain || propertyName(item) === null || keys.includes(propertyName(item));
  });
}

/**
 * The arguments that `argMatches` tests: the one at `argIndex`, or all of them without it. A spread at or before that
 * place can move the argument, so every argument is tested then.
 *
 * @param {object} call The call node.
 * @param {number} [index] The `argIndex` of the matcher.
 * @returns {object[]} The argument nodes.
 */
function testedArguments(call, index) {
  const { arguments: passed } = call;

  if (index === undefined || passed.slice(0, index + 1).some(argument => argument.type === 'SpreadElement')) {
    return passed;
  }

  return passed.slice(index, index + 1);
}

/**
 * The value of the first argument of a call: the argument itself, or what a `const` of the same file holds for a name
 * (one hop).
 *
 * @param {Env} env Part state.
 * @param {object} callPath NodePath of the call.
 * @returns {object|null} The node, or `null` for a call with no argument, a spread, or a name the file does not show.
 */
function firstArgumentValue(env, callPath) {
  const [argument] = callPath.node.arguments;

  if (argument === undefined || argument.type === 'SpreadElement') {
    return null;
  }

  const target = unwrapPath(callPath.get('arguments', 0));

  return isReference(target.node) ? env.resolver().hop(target)?.node ?? null : target.node;
}

/**
 * Whether a call passes what the `argSetsKey`, `argIsCall`, `minArgs`, and `maxArgs` fields of a matcher ask for. An
 * argument the file does not show does not match, except that a spread may pass the arguments `minArgs` asks for.
 *
 * @param {Env} env Part state.
 * @param {object} callPath NodePath of the call.
 * @param {object} spec A `call` matcher.
 * @returns {boolean} `true` when every field the matcher has holds.
 */
function argumentsMatch(env, callPath, spec) {
  const { arguments: passed } = callPath.node;
  const hasSpread = passed.some(argument => argument.type === 'SpreadElement');

  if ((spec.maxArgs !== undefined && (hasSpread || passed.length > spec.maxArgs))
    || (spec.minArgs !== undefined && !hasSpread && passed.length < spec.minArgs)) {
    return false;
  }

  if (spec.argSetsKey === undefined && spec.argIsCall === undefined) {
    return true;
  }

  const value = firstArgumentValue(env, callPath);

  if (value === null) {
    return false;
  }

  if (spec.argSetsKey !== undefined && !(value.type === 'ObjectExpression'
    && value.properties.some(item => listOf(spec.argSetsKey).includes(propertyName(item))))) {
    return false;
  }

  return spec.argIsCall === undefined || ((value.type === 'CallExpression' || value.type === 'OptionalCallExpression')
    && listOf(spec.argIsCall).includes(calleeName(value.callee)));
}

/**
 * Find the matches of a `call` matcher: calls of a method or function by name.
 *
 * @param {Env} env Part state.
 * @param {Compiled} node The compiled matcher.
 * @returns {Match[]} The matches.
 */
function matchCall(env, node) {
  const { j } = env;
  const { spec, re } = node;
  const names = listOf(spec.call);
  const matches = [];

  [j.CallExpression, j.OptionalCallExpression].filter(Boolean).forEach(type => env.find(type).forEach((path) => {
    if (!names.includes(calleeName(path.node.callee))) {
      return;
    }

    if (spec.receiver !== undefined) {
      const callee = unwrapNode(path.node.callee);

      if (!MEMBERS.has(callee.type)) {
        return;
      }

      const receiver = path.get('callee', 'object');
      let isMatch = receiverText(callee.object) === spec.receiver;

      if (isPluginReceiverSpec(spec.receiver)) {
        // `x.getPlugin('<key>')`, or a name or `this` member the file sets from it. A receiver that is the plugin on
        // some paths and something else on others counts too, as it does for the method rules.
        const keys = listOf(spec.receiver.plugin);

        isMatch = env.bindings().isPluginReceiver(receiver, keys) || env.bindings().isPartlyPlugin(receiver, keys);
      } else if (spec.receiver === 'instance') {
        // A rule with this receiver only reports, so a `this` that may be the grid counts too.
        isMatch = env.bindings().isInstance(receiver) || env.bindings().isPossibleGrid(receiver);
      } else if (spec.receiver === 'grid') {
        // A confirmed instance, or a receiver the file does not show (a parameter, a global, a call result).
        isMatch = receiverOfGrid(receiver, env.bindings()) !== 'other';
      }

      if (!isMatch) {
        return;
      }
    }

    if (re.arg && !testedArguments(path.node, spec.argIndex)
      .some(argument => stringsIn(argument).some(text => re.arg.test(text)))) {
      return;
    }

    if (spec.argHasKey !== undefined && !argumentMayHaveKey(path, listOf(spec.argHasKey))) {
      return;
    }

    if (!argumentsMatch(env, path, spec)) {
      return;
    }

    matches.push({ line: lineOfNode(path.node) });
  }));

  return matches;
}

/**
 * Whether a module name is a Handsontable package or a subpath of one.
 *
 * @param {string} source Module name.
 * @returns {boolean} `true` for `handsontable` and `handsontable/...`.
 */
function isHandsontableModule(source) {
  return source === 'handsontable' || source.startsWith('handsontable/');
}

/**
 * The names a CommonJS file takes from a module with `require()`: `const { Loading, registerPlugin: reg } =
 * require('handsontable/plugins')` gives `Loading` and `registerPlugin` with their local names, and `const plugins =
 * require('handsontable/plugins')` a namespace.
 *
 * @param {Env} env Part state.
 * @param {string|((moduleName: string) => boolean)} source Module name, or a test on it.
 * @returns {{named: Array<{imported: string, local: string}>, namespaces: Set<string>}} The destructured names, and
 * the names that hold the whole module.
 */
function requireBindings(env, source) {
  const named = [];
  const namespaces = new Set();

  findRequires(env.j, env.root, source).forEach((path) => {
    const declarator = path.parent.node;

    if (declarator.type !== 'VariableDeclarator' || declarator.init !== path.node) {
      return;
    }

    if (declarator.id.type === 'Identifier') {
      namespaces.add(declarator.id.name);

      return;
    }

    for (const property of declarator.id.type === 'ObjectPattern' ? declarator.id.properties : []) {
      const target = property.value?.type === 'AssignmentPattern' ? property.value.left : property.value;

      if ((property.type === 'ObjectProperty' || property.type === 'Property') && !property.computed
        && property.key.type === 'Identifier' && target?.type === 'Identifier') {
        named.push({ imported: property.key.name, local: target.name });
      }
    }
  });

  return { named, namespaces };
}

/**
 * The local names under which a file takes a plugin from the `handsontable/plugins` entry point or from the plugin's
 * own entry point (`handsontable/plugins/loading`), with `import` or `require()`, and the local names of a namespace
 * import of either.
 *
 * @param {Env} env Part state.
 * @param {string} name The plugin export, such as `Loading`.
 * @returns {{named: Set<string>, namespaces: Set<string>}} The aliases of the plugin and the namespace imports.
 */
function pluginAliases(env, name) {
  const own = `handsontable/plugins/${name.charAt(0).toLowerCase()}${name.slice(1)}`;
  const isEntry = source => source === 'handsontable/plugins' || source === own;
  const imports = getImportedBindings(env.j, env.root, isEntry).filter(binding => binding.kind === 'value');
  const required = requireBindings(env, isEntry);

  return {
    named: new Set([...imports.filter(binding => binding.form === 'named' && binding.imported === name)
      .map(binding => binding.local), ...required.named.filter(item => item.imported === name)
      .map(item => item.local)]),
    namespaces: new Set([...imports.filter(binding => binding.form === 'namespace').map(binding => binding.local),
      ...required.namespaces]),
  };
}

/**
 * Whether an expression is `require('handsontable/plugins')` or `require('handsontable/plugins/<name>')`.
 *
 * @param {object} node An expression node.
 * @param {string} own The module of the plugin's own entry point.
 * @returns {boolean} `true` for such a call.
 */
function isPluginModuleRequire(node, own) {
  const target = unwrapNode(node);

  return target.type === 'CallExpression' && target.callee.type === 'Identifier' && target.callee.name === 'require'
    && ['handsontable/plugins', own].includes(stringValue(target.arguments[0]));
}

/**
 * Find the `registerPlugin()` calls of one plugin, by what the file imports or requires, whatever the local name is:
 * `registerPlugin(Loading)`, `registerPlugin(LoadingPlugin)` after `import { Loading as LoadingPlugin }`,
 * `registerPlugin(plugins.Loading)` after `import * as plugins` or `const plugins = require('handsontable/plugins')`,
 * and the legacy form that puts the plugin second (`registerPlugin('loading', Loading)`). The callee is any call named
 * `registerPlugin`, or a local name of that import. Whether the callee is the real `registerPlugin` of Handsontable
 * is not decided here: a rule that edits asks `placeable()`.
 *
 * @param {Env} env Part state.
 * @param {string} name The plugin export.
 * @returns {Match[]} One match per call.
 */
function findPluginRegistrations(env, name) {
  const { j, root } = env;
  const aliases = pluginAliases(env, name);
  const own = `handsontable/plugins/${name.charAt(0).toLowerCase()}${name.slice(1)}`;
  const registrars = new Set(['registerPlugin', ...getImportedBindings(j, root, isHandsontableModule)
    .filter(binding => binding.form === 'named' && binding.imported === 'registerPlugin')
    .map(binding => binding.local), ...requireBindings(env, isHandsontableModule).named
    .filter(item => item.imported === 'registerPlugin').map(item => item.local)]);
  const matches = [];
  const seen = new Set();

  [j.CallExpression, j.OptionalCallExpression].filter(Boolean).forEach(type => env.find(type).forEach((path) => {
    // An optional call is a `CallExpression` of the first type and an `OptionalCallExpression` of the second.
    if (path.node.arguments.length === 0 || seen.has(path.node) || !registrars.has(calleeName(path.node.callee))) {
      return;
    }

    seen.add(path.node);

    const isPlugin = path.node.arguments.some((argument, index) => {
      const target = unwrapNode(argument);

      if (target.type === 'Identifier' ? aliases.named.has(target.name)
        : MEMBERS.has(target.type) && memberName(target) === name
          && ((target.object.type === 'Identifier' && aliases.namespaces.has(target.object.name))
            || isPluginModuleRequire(target.object, own))) {
        return true;
      }

      return env.bindings().resolveNamespaceMember(path.get('arguments', index)) === `plugins.${name}`;
    });

    if (isPlugin) {
      matches.push({ line: lineOfNode(path.node), path });
    }
  }));

  return matches;
}

/**
 * Whether a call to `registerAllPlugins()` or `registerAllModules()` is Handsontable's: the name is a named import or
 * a destructured `require()` of a Handsontable module, or the call is a member of a namespace or default import of one
 * (`Handsontable.registerAllModules()`). A function of the same name that the file declares or imports from another
 * module may do anything, and a name no declaration explains does not exist.
 *
 * @param {Env} env Part state.
 * @param {object} path NodePath of a call.
 * @param {Set<string>} names The function names that count.
 * @param {{imports: object[], required: object}} sources What the part imports and requires from Handsontable. The
 * caller reads it once, because each read walks the whole tree.
 * @returns {boolean} `true` for a call of the Handsontable function.
 */
function isRegisterAllCall(env, path, names, { imports, required }) {
  const callee = unwrapNode(path.node.callee);

  if (callee.type === 'Identifier') {
    const bound = lookup(path.get('callee'), callee.name);

    return bound !== null && (imports.some(item => item.form === 'named' && item.specifier.node.local === bound.idNode
      && names.has(item.imported))
      || required.named.some(item => item.local === callee.name && names.has(item.imported)));
  }

  const holder = MEMBERS.has(callee.type) && callee.object.type === 'Identifier' ? callee.object.name : null;

  return holder !== null && names.has(calleeName(callee))
    && (imports.some(item => item.local === holder && item.form !== 'named')
      || required.namespaces.has(holder) || (holder === 'Handsontable' && lookup(path.get('callee'), holder) === null));
}

/**
 * Whether the part registers every plugin in some other way than `registerPlugin()` calls: it calls
 * `registerAllPlugins()` or `registerAllModules()` of Handsontable (the first registers `Dialog` and `Loading` together,
 * the second calls the first), or it loads the full `handsontable` package, whose entry point calls
 * `registerAllModules()` when it runs. A value import of the package counts only when the code reads the name it binds
 * (an import that no code uses is dropped by a bundler, because the package does not declare its entry point as a side
 * effect: see `importsFullPackage()`), and `import 'handsontable'` and `require('handsontable')` always run the entry
 * point.
 *
 * @param {import('../types.mjs').Ctx} ctx The transform context of a `js` part.
 * @returns {boolean} `true` when every plugin is registered whatever the `registerPlugin()` calls say.
 */
export function registersEverything(ctx) {
  return registersThrough(ctx, REGISTER_ALL);
}

/**
 * Whether the part registers every module: the cell types, editors, renderers, and validators as well as the plugins. It
 * is `registersEverything()` without `registerAllPlugins()`, which registers the plugins only.
 *
 * @param {import('../types.mjs').Ctx} ctx The transform context of a `js` part.
 * @returns {boolean} `true` for a `registerAllModules()` call of Handsontable or a load of the full package.
 */
export function registersAllModules(ctx) {
  return registersThrough(ctx, REGISTER_MODULES);
}

/**
 * Whether the part calls one of the given register functions of Handsontable, or loads the full `handsontable` package.
 *
 * @param {import('../types.mjs').Ctx} ctx The transform context of a `js` part.
 * @param {Set<string>} names The function names that count.
 * @returns {boolean} `true` for such a call or a load that runs the entry point of the package.
 */
function registersThrough(ctx, names) {
  const env = createEnv(ctx);
  const { j, root } = env;
  const calls = [j.CallExpression, j.OptionalCallExpression].filter(Boolean)
    .flatMap(type => env.find(type).paths());

  const sources = {
    imports: getImportedBindings(j, root, isHandsontableModule).filter(item => item.kind === 'value'),
    required: requireBindings(env, isHandsontableModule),
  };

  if (calls.some(path => isRegisterAllCall(env, path, names, sources))
    || findRequires(j, root, 'handsontable').length > 0) {
    return true;
  }

  if (findImports(j, root, 'handsontable').some(declaration => declaration.node.specifiers.length === 0
    && declaration.node.importKind !== 'type')) {
    return true;
  }

  return getImportedBindings(j, root, 'handsontable').filter(binding => binding.kind === 'value').some((binding) => {
    const declared = lookup(binding.declaration, binding.local);

    return declared !== null
      && findReferences(j, root, declared).some(reference => referenceSpace(reference) === 'value');
  });
}

/**
 * Whether the part imports the full `handsontable` package as a value, whether or not code reads the name. A bundler
 * may keep such an import and so register every plugin, or drop it, so a rule that cannot tell reports and does not
 * rewrite.
 *
 * @param {import('../types.mjs').Ctx} ctx The transform context of a `js` part.
 * @returns {boolean} `true` for a value import of `handsontable`.
 */
export function importsFullPackage(ctx) {
  const env = createEnv(ctx);

  return getImportedBindings(env.j, env.root, 'handsontable').some(binding => binding.kind === 'value');
}

/**
 * Find the places that register a plugin when another plugin it needs is not registered in the same part.
 * `pluginRegistration` names the plugin export (`Loading`), `withoutPlugin` the one that must be registered next to it
 * (`Dialog`). The matches are the registrations of the first, and none when the part also registers the second, or
 * registers every plugin (see `registersEverything()`).
 *
 * @param {Env} env Part state.
 * @param {Compiled} node The compiled matcher.
 * @returns {Match[]} The matches.
 */
function matchPluginRegistration(env, node) {
  const { pluginRegistration: name, withoutPlugin } = node.spec;

  if (env.ctx.fileKind !== 'js') {
    return [];
  }

  if (withoutPlugin && (findPluginRegistrations(env, withoutPlugin).length > 0 || registersEverything(env.ctx))) {
    return [];
  }

  return findPluginRegistrations(env, name);
}

/**
 * Whether the receiver of an `add()` or `once()` call is the global hook registry: `Handsontable.hooks`, or a
 * `const` of this file that holds it (`const globalHooks = Handsontable.hooks`).
 *
 * @param {Env} env Part state.
 * @param {object} callPath NodePath of the call.
 * @returns {boolean} `true` for a call on the registry.
 */
function isHooksRegistry(env, callPath) {
  if (['hooks.add', 'hooks.once'].includes(env.bindings().resolveNamespaceMember(callPath.get('callee')))) {
    return true;
  }

  const receiver = unwrapPath(callPath.get('callee')).get('object');

  if (unwrapNode(receiver.node).type !== 'Identifier') {
    return false;
  }

  const alias = env.resolver().hop(receiver);

  return Boolean(alias) && alias.node.type !== 'Identifier' && env.bindings().resolveNamespaceMember(alias) === 'hooks';
}

/**
 * The `hook` matches on component elements that the tool does not know as Handsontable wrappers: a component with a
 * hook as a prop and at least two other known options, one of them not a common name (`<DeskGrid data columns
 * afterColumnMove={...}>`, where `DeskGrid` is a re-exported `HotTable`). A DOM tag never matches, and neither does a
 * wrapper, which the property matcher already covers.
 *
 * @param {Env} env Part state.
 * @param {string[]} names The hook names.
 * @returns {Match[]} The matches, at the attribute.
 */
function matchHookOnElements(env, names) {
  if (!env.bindings().isHotFile) {
    return [];
  }

  const matches = [];

  env.find(env.j.JSXElement).forEach((path) => {
    const opening = path.node.openingElement;
    const isComponent = opening.name.type === 'JSXMemberExpression'
      || (opening.name.type === 'JSXIdentifier' && /^[A-Z]/.test(opening.name.name));

    if (!isComponent || env.bindings().getComponent(path)) {
      return;
    }

    const known = opening.attributes.map(item => attributeName(item)).filter(name => KNOWN_OPTIONS.has(name));

    for (const attribute of opening.attributes) {
      const hook = attributeName(attribute);

      if (names.includes(hook)) {
        const others = known.filter(name => name !== hook);

        if (others.length >= 2 && others.some(name => !GENERIC_OPTIONS.has(name))) {
          matches.push({
            line: lineOfNode(attribute),
            ...(attribute.loc?.start ? { column: attribute.loc.start.column, element: opening } : {}),
          });
        }
      }
    }
  });

  return matches;
}

/**
 * Find the matches of a `hook` matcher: a hook used as an option key, a JSX prop, or the name in `addHook()`,
 * `addHookOnce()`, `Handsontable.hooks.add()`, or `Handsontable.hooks.once()`. The name may come one hop away in the
 * same file (a `const`, or a member of a `const` object, also `as const`), the registry may be a `const` alias of
 * `Handsontable.hooks`, and the option key may sit in an object annotated `Events` or `Partial<Events>`. A component
 * that is not a known wrapper counts when it sets other known options (see `matchHookOnElements()`).
 *
 * @param {Env} env Part state.
 * @param {Compiled} node The compiled matcher.
 * @returns {Match[]} The matches.
 */
function matchHook(env, node) {
  const names = listOf(node.spec.hook);
  const keyed = matchProperty({ ...env, requires: 'option-object' }, {
    ...node,
    spec: { property: names, in: 'option-object' },
    re: {},
  });
  const calls = [];

  [env.j.CallExpression, env.j.OptionalCallExpression].filter(Boolean).forEach(type => env.find(type)
    .forEach((path) => {
      const callee = unwrapNode(path.node.callee);
      const name = calleeName(callee);

      if (!['addHook', 'addHookOnce', 'add', 'once'].includes(name) || path.node.arguments.length === 0) {
        return;
      }

      const hookName = env.resolver().stringOf(path.get('arguments', 0));

      if (hookName === null || !names.includes(hookName)) {
        return;
      }

      if (name === 'addHook' || name === 'addHookOnce' || (MEMBERS.has(callee.type) && isHooksRegistry(env, path))) {
        calls.push({ line: lineOfNode(path.node) });
      }
    }));

  return [...keyed, ...calls, ...matchHookOnElements(env, names)];
}

/**
 * Find the matches of a `namespaceMember` matcher: a read of `<namespace>.<path>` where the root is the file's own
 * `Handsontable` binding (a default import, a namespace import, or the global), with no call needed.
 *
 * @param {Env} env Part state.
 * @param {Compiled} node The compiled matcher.
 * @returns {Match[]} The matches.
 */
function matchNamespaceMember(env, node) {
  const names = listOf(node.spec.namespaceMember);
  const matches = [];

  [env.j.MemberExpression, env.j.OptionalMemberExpression].filter(Boolean).forEach(type => env.find(type)
    .forEach((path) => {
      if (names.includes(env.bindings().resolveNamespaceMember(path))) {
        matches.push({ line: lineOfNode(path.node) });
      }
    }));

  return matches;
}

/**
 * Collect the string literals and template text of a js part.
 *
 * @param {Env} env Part state.
 * @param {RegExp} pattern Test for one string.
 * @param {(text: string) => string} [normalize] Applied to each string before the test.
 * @returns {Match[]} One match per string that passes.
 */
function matchStrings(env, pattern, normalize = text => text) {
  const matches = [];
  const { j } = env;

  env.find(j.Literal).forEach((path) => {
    if (typeof path.node.value === 'string' && pattern.test(normalize(path.node.value))) {
      matches.push({ line: lineOfNode(path.node) });
    }
  });
  env.find(j.TemplateElement).forEach((path) => {
    if (pattern.test(normalize(path.node.value.cooked ?? path.node.value.raw))) {
      matches.push({ line: lineOfNode(path.node) });
    }
  });

  return matches;
}

/**
 * Find every match of a pattern in the raw text of a part.
 *
 * @param {Env} env Part state.
 * @param {RegExp} pattern A global expression.
 * @param {string} [text] The text to search, the part without the comments of the tool by default.
 * @returns {Match[]} One match per hit, with its line.
 */
function matchRaw(env, pattern, text = env.clean()) {
  return [...text.matchAll(pattern)].map(hit => ({ line: lineAt(text, hit.index) }));
}

/**
 * Find the quoted values of a part that is raw text (a template, a stylesheet), and test each one as a whole.
 * Every quote character starts a candidate that ends at the next one of its own kind (on the same line for `'` and
 * `"`), and the candidates overlap, so an apostrophe in the prose of a page cannot hide a later attribute value.
 *
 * @param {Env} env Part state.
 * @param {RegExp} pattern A non-global expression, tested against the text between two quotes.
 * @param {string} [text] The text to read. Defaults to the part without the comments of the tool.
 * @returns {Match[]} One match per quoted value that passes.
 */
function matchQuotedValues(env, pattern, text = env.clean()) {
  const matches = [];

  for (let start = 0; start < text.length; start += 1) {
    const quote = text[start];

    if (quote !== '"' && quote !== '\'' && quote !== '`') {
      continue;
    }

    let end = start + 1;

    while (end < text.length && text[end] !== quote && (quote === '`' || (text[end] !== '\n' && text[end] !== '\r'))) {
      end += 1;
    }

    if (text[end] === quote && pattern.test(text.slice(start + 1, end))) {
      matches.push({ line: lineAt(text, start) });
    }
  }

  return matches;
}

/**
 * The functional wrappers of component styles: `:deep(...)`, `:global(...)`, and `::v-deep(...)` hold a selector and
 * keep its meaning.
 */
const SELECTOR_FUNCTIONS = /(?:::?v-deep|:deep|:global)\(/g;

/**
 * The combinator-like markers of component styles that carry no selector of their own: `::v-deep`, `:v-deep`,
 * `::ng-deep`, `/deep/`, and `>>>`. They all mean "a descendant, past the component scope".
 */
const SELECTOR_MARKERS = /::?v-deep|::ng-deep|\/deep\/|>>>/g;

/**
 * Take the style-scoping wrappers out of a selector, so a rule that looks for `.ht-grid >` sees it inside
 * `:deep(.ht-grid) > ...`, `::v-deep .ht-grid >`, `:global(.ht-grid) >`, `::ng-deep .ht-grid >`, and `>>>`. A function
 * wrapper is replaced by its content, a marker by a space. The text is only tested, never edited, and the report
 * keeps the line of the original rule.
 *
 * @param {string} selector Selector text.
 * @returns {string} The selector without the wrappers.
 */
export function normalizeSelector(selector) {
  let text = selector;

  for (let match = SELECTOR_FUNCTIONS.exec(text); match; match = SELECTOR_FUNCTIONS.exec(text)) {
    let depth = 1;
    let index = match.index + match[0].length;

    while (index < text.length && depth > 0) {
      if (text[index] === '(') {
        depth += 1;
      } else if (text[index] === ')') {
        depth -= 1;
      }

      index += 1;
    }

    const inner = text.slice(match.index + match[0].length, depth === 0 ? index - 1 : index);

    text = `${text.slice(0, match.index)}${inner}${text.slice(index)}`;
    SELECTOR_FUNCTIONS.lastIndex = match.index;
  }

  SELECTOR_FUNCTIONS.lastIndex = 0;

  return text.replace(SELECTOR_MARKERS, ' ');
}

/**
 * Split a selector list at its top-level commas. A comma inside parentheses, brackets, braces (a Sass interpolation),
 * or a string is part of one selector.
 *
 * @param {string} selector A selector list.
 * @returns {string[]} The trimmed selectors.
 */
function splitSelectorList(selector) {
  const parts = [];
  let depth = 0;
  let quote = null;
  let from = 0;

  for (let index = 0; index < selector.length; index += 1) {
    const char = selector[index];

    if (quote !== null) {
      quote = char === quote ? null : quote;
    } else if (char === '"' || char === '\'') {
      quote = char;
    } else if (char === '(' || char === '[' || char === '{') {
      depth += 1;
    } else if (char === ')' || char === ']' || char === '}') {
      depth -= 1;
    } else if (char === ',' && depth === 0) {
      parts.push(selector.slice(from, index).trim());
      from = index + 1;
    }
  }

  parts.push(selector.slice(from).trim());

  return parts.filter(part => part !== '');
}

/**
 * The most selectors a nested rule resolves to. A deeper list of lists is cut here, so a stylesheet cannot make the
 * product of its comma lists grow without bound.
 */
const MAX_RESOLVED = 64;

/**
 * The selectors a rule has once its parents are applied, as Sass and native CSS nesting read them: a nested selector
 * with `&` takes the parent's selector in its place, one without it is a descendant of the parent (a leading
 * combinator stays: `> .b` is `.a > .b`), and every comma-separated parent gives its own selector. An at-rule between
 * two rules (`@media`) adds nothing. Only a rule with a rule above it gets a list; any other rule has none, because
 * its own selector is already the whole one.
 *
 * @param {object} rule A postcss rule.
 * @returns {string[]} The resolved selectors, empty when the rule is not nested in another rule.
 */
function resolvedSelectors(rule) {
  const chain = [];

  for (let node = rule; node; node = node.parent) {
    if (node.type === 'rule') {
      chain.unshift(node);
    }
  }

  if (chain.length < 2) {
    return [];
  }

  let resolved = [''];

  for (const item of chain) {
    const next = [];

    for (const parent of resolved) {
      for (const own of splitSelectorList(item.selector)) {
        next.push(own.includes('&') ? own.replaceAll('&', parent) : `${parent} ${own}`.trim());
      }
    }

    resolved = next.slice(0, MAX_RESOLVED);
  }

  return resolved;
}

/**
 * The rules of a stylesheet whose selector matches. The selector is tested as written, and a nested rule is also tested
 * as resolved against its parents (`.a { &::before {} }` is `.a::before`), unless a rule above it already matched, so
 * a match is not repeated for every rule inside it.
 *
 * @param {object} root A postcss root.
 * @param {RegExp} pattern A non-global expression.
 * @param {number} [lineOffset] Lines before the text of the root inside its file.
 * @returns {Match[]} One match per rule, at the line of the rule.
 */
function matchStylesheetRules(root, pattern, lineOffset = 0) {
  const matches = [];
  const matched = new Set();

  root.walkRules((rule) => {
    const own = pattern.test(normalizeSelector(rule.selector));
    let found = own;

    if (!found) {
      let above = rule.parent;

      while (above && !(above.type === 'rule' && matched.has(above))) {
        above = above.parent;
      }

      found = above ? false : resolvedSelectors(rule).some(selector => pattern.test(normalizeSelector(selector)));
    }

    if (found) {
      matched.add(rule);
      matches.push({ line: rule.source?.start?.line === undefined ? undefined : rule.source.start.line + lineOffset });
    }
  });

  return matches;
}

/**
 * The text of a page with the content of its `<style>` elements blanked (every character but a line break becomes a
 * space), so a raw search of the rest cannot read a stylesheet that was read as one.
 *
 * @param {string} text The page.
 * @param {Array<{index: number, body: string}>} styles The elements.
 * @returns {string} The text, as long as the page.
 */
function withoutStyleBodies(text, styles) {
  let output = '';
  let from = 0;

  for (const style of styles) {
    output += text.slice(from, style.index) + style.body.replace(/[^\r\n]/g, ' ');
    from = style.index + style.body.length;
  }

  return output + text.slice(from);
}

/**
 * Find the matches of a `selector` matcher. In a stylesheet it tests the selector of every rule, in js it tests
 * string literals and template text, and in a template it tests each rule of every `<style>` element, read as a
 * stylesheet, and the raw text of the rest.
 *
 * @param {Env} env Part state.
 * @param {Compiled} node The compiled matcher.
 * @returns {Match[]} The matches.
 */
function matchSelector(env, node) {
  const pattern = node.re.primary;

  if (env.ctx.fileKind === 'js') {
    return matchStrings(env, pattern, normalizeSelector);
  }

  if (env.ctx.fileKind === 'css') {
    return matchStylesheetRules(env.root, pattern);
  }

  const text = env.clean();
  const lineOf = createLineCounter(text);
  const read = [];
  const matches = [];

  for (const style of scanStyles(text)) {
    let root = null;

    try {
      root = postcss.parse(style.body);
    } catch {
      // A block that is not a stylesheet (a template expression in it) stays in the raw text.
    }

    if (root !== null) {
      read.push(style);
      matches.push(...matchStylesheetRules(root, pattern, lineOf(style.index) - 1));
    }
  }

  return [...matches, ...matchRaw(env, new RegExp(pattern.source, `${pattern.flags.replace('g', '')}g`),
    withoutStyleBodies(text, read))];
}

/**
 * What a `missingOption` check needs to know about one grid configuration.
 *
 * @typedef {object} Candidate
 * @property {number|undefined} line Line of the object or the JSX element.
 * @property {Map<string, object|null>} keys Own keys with their value nodes.
 * @property {boolean} unknown `true` when a spread, a computed key, or an unresolved `settings` hides keys.
 * @property {string[]} unresolved What hides the keys, as text for a message: a spread (`...props`), the `settings` prop, a
 * computed key.
 */

/**
 * Mark a candidate unknown and remember what hid its keys.
 *
 * @param {Env} env Part state.
 * @param {Candidate} candidate The candidate.
 * @param {object|string} source The node of a spread argument or a prop, or a description.
 * @returns {void}
 */
function markUnknown(env, candidate, source) {
  const text = typeof source === 'string' ? source : printTree(env.j, source).trim().replace(/\s+/g, ' ');

  candidate.unknown = true;
  candidate.unresolved.push(text.length > 40 ? `${text.slice(0, 37)}...` : text);
}

/**
 * Read the keys of an object literal into a candidate. A spread is read when it stands for an object literal of
 * this file (one hop, through a `const` or a member of one): its keys count, and its own spreads are read the same
 * way, so a local that holds markup and a spread of something unknown marks the candidate unknown with the markup
 * visible. Any spread that does not resolve, and a spread that leads back to an object being read, marks the
 * candidate unknown, because it may set the key.
 *
 * @param {Env} env Part state.
 * @param {object} objectNode An `ObjectExpression` node.
 * @param {Candidate} candidate The candidate to fill.
 * @param {object|null} [objectPath] NodePath of the object, which lets its spreads resolve.
 * @param {Set<object>} [reading] The object literals being read, from the outermost to this one.
 * @returns {void}
 */
function readKeys(env, objectNode, candidate, objectPath = null, reading = new Set([objectNode])) {
  objectNode.properties.forEach((property, index) => {
    if (property.type === 'SpreadElement' || property.type === 'SpreadProperty'
      || property.type === 'ExperimentalSpreadProperty') {
      const spread = objectPath ? resolveSpread(env, objectPath.get('properties', index, 'argument')) : null;

      if (spread && !reading.has(spread.node)) {
        reading.add(spread.node);
        readKeys(env, spread.node, candidate, spread, reading);
        reading.delete(spread.node);
      } else {
        markUnknown(env, candidate, `the spread ...${printTree(env.j, property.argument)}`);
      }

      return;
    }

    if (property.type !== 'ObjectProperty' && property.type !== 'ObjectMethod') {
      return;
    }

    const name = propertyName(property);

    if (name === null) {
      markUnknown(env, candidate, 'a computed key');
    } else {
      candidate.keys.set(name, valueOfProperty(property));
    }
  });
}

/**
 * The object literal a spread argument stands for, when it is written there or one hop away.
 *
 * @param {Env} env Part state.
 * @param {object} argumentPath NodePath of the spread argument.
 * @returns {object|null} NodePath of the `ObjectExpression`, or `null`.
 */
function resolveSpread(env, argumentPath) {
  const target = unwrapPath(argumentPath);
  const resolved = target.node.type === 'ObjectExpression' ? target : env.resolver().hop(target, { exact: true });

  return resolved?.node.type === 'ObjectExpression' ? resolved : null;
}

/**
 * Describe a `<HotTable>` element: its attributes merged with the object in `settings={...}` and with the object
 * literals its spread attributes stand for (`<HotTable {...settings}>`). An unresolvable `settings` or spread attribute
 * marks the element unknown.
 *
 * @param {Env} env Part state.
 * @param {object} elementPath NodePath of the `JSXElement`.
 * @returns {Candidate} The candidate.
 */
function describeElement(env, elementPath) {
  const candidate = {
    line: lineOfNode(elementPath.node.openingElement),
    keys: new Map(),
    unknown: false,
    unresolved: [],
  };

  elementPath.node.openingElement.attributes.forEach((attribute, index) => {
    if (attribute.type === 'JSXSpreadAttribute') {
      const spread = resolveSpread(env, elementPath.get('openingElement', 'attributes', index, 'argument'));

      if (spread) {
        readKeys(env, spread.node, candidate, spread);
      } else {
        markUnknown(env, candidate, `the spread ...${printTree(env.j, attribute.argument)}`);
      }

      return;
    }

    if (attribute.type !== 'JSXAttribute' || attributeName(attribute) === null) {
      markUnknown(env, candidate, 'an attribute it cannot read');

      return;
    }

    const name = attributeName(attribute);

    if (name !== 'settings') {
      candidate.keys.set(name, valueOfProperty(attribute));

      return;
    }

    const valuePath = elementPath.get('openingElement', 'attributes', index, 'value', 'expression');
    let resolved = unwrapNode(valueOfProperty(attribute));
    let resolvedPath = resolved?.type === 'ObjectExpression' ? unwrapPath(valuePath) : null;

    if (resolved?.type === 'Identifier') {
      resolvedPath = env.resolver().hop(valuePath, { exact: true });
      resolved = resolvedPath ? resolvedPath.node : unwrapNode(lookup(valuePath, resolved.name)?.init);
    }

    if (resolved?.type === 'ObjectExpression') {
      readKeys(env, resolved, candidate, resolvedPath);
    } else {
      markUnknown(env, candidate, 'the settings prop');
    }
  });

  return candidate;
}

/**
 * Find where the arguments of a call end, by counting parentheses and skipping strings, template literals, and
 * comments. This is a raw-text scan, not a parse.
 *
 * @param {string} text The script text.
 * @param {number} start Offset just after the opening parenthesis.
 * @returns {number} The offset of the closing parenthesis, or the end of the text when it never closes.
 */
function closeOfCall(text, start) {
  let depth = 1;

  for (let index = start; index < text.length; index += 1) {
    const char = text[index];

    if (char === '\'' || char === '"' || char === '`') {
      for (index += 1; index < text.length && text[index] !== char; index += 1) {
        index += text[index] === '\\' ? 1 : 0;
      }
    } else if (char === '/' && text[index + 1] === '/') {
      index = text.indexOf('\n', index) === -1 ? text.length : text.indexOf('\n', index);
    } else if (char === '/' && text[index + 1] === '*') {
      index = text.indexOf('*/', index) === -1 ? text.length : text.indexOf('*/', index) + 1;
    } else if (char === '(') {
      depth += 1;
    } else if (char === ')') {
      depth -= 1;

      if (depth === 0) {
        return index;
      }
    }
  }

  return text.length;
}

/**
 * The `missingOption` check for the inline scripts of an HTML page, which the tool does not parse: a
 * `new Handsontable(` call whose arguments hold an object literal and never name the key. A call that passes its
 * settings by a variable is skipped, because the page says nothing about what that holds.
 *
 * @param {Env} env Part state of a `template` part.
 * @param {Compiled} node The compiled matcher.
 * @returns {Match[]} The matches, with the line of each call in the file.
 */
function matchInlineMissingOption(env, node) {
  const key = new RegExp(`\\b${node.spec.missingOption}\\b`);
  const matches = [];
  const lineOfOffset = createLineCounter(env.source);

  for (const script of scanScripts(env.source)) {
    if (hasAttribute(script.attributes, 'src')) {
      continue;
    }

    for (const call of script.body.matchAll(/\bnew\s+Handsontable\s*\(/g)) {
      const open = call.index + call[0].length;
      const args = script.body.slice(open, closeOfCall(script.body, open));

      if (args.includes('{') && !key.test(args)) {
        matches.push({ line: lineOfOffset(script.bodyStart + call.index) });
      }
    }
  }

  return matches;
}

/**
 * Find the matches of a `missingOption` matcher. It looks at the grid configurations the file builds itself: an
 * object passed to `new Handsontable(element, {...})` (directly or through one variable), and every `<HotTable>`
 * element with its `settings` object merged in. It does not look at `updateSettings()` objects, spreads,
 * annotated objects, or column and cell objects, because a missing key there proves nothing. A configuration that
 * hides keys behind a spread, a computed key, or an `settings` it cannot resolve is skipped.
 *
 * @param {Env} env Part state.
 * @param {Compiled} node The compiled matcher.
 * @returns {Match[]} The matches.
 */
function matchMissingOption(env, node) {
  const { spec, re } = node;
  // Only a check that also needs visible markup can be hedged: without it, an unread source proves nothing.
  const hedges = spec.reportUnresolved === true;

  if (re.unlessFile?.test(env.clean())) {
    return [];
  }

  if (env.ctx.fileKind === 'template') {
    return matchInlineMissingOption(env, node);
  }

  const candidates = env.optionList()
    .filter(item => item.confidence === 'high' && item.role === 'grid'
      && ['new', 'new:identifier'].includes(item.origin))
    .map((item) => {
      const candidate = { line: lineOfNode(item.path.node), keys: new Map(), unknown: false, unresolved: [] };

      readKeys(env, item.path.node, candidate, item.path);

      return candidate;
    });

  env.find(env.j.JSXElement).forEach((path) => {
    if (env.bindings().getComponent(path) === 'HotTable') {
      candidates.push(describeElement(env, path));
    }
  });

  return candidates
    .filter((candidate) => {
      if (candidate.keys.has(spec.missingOption) || (candidate.unknown && !hedges)) {
        return false;
      }

      return !spec.whenAnyKey || spec.whenAnyKey.some(key => candidate.keys.has(key)
        && (!re.whenValue || stringsIn(candidate.keys.get(key)).some(text => re.whenValue.test(text))));
    })
    .map(candidate => ({
      line: candidate.line,
      ...(candidate.unknown ? { hedge: [...new Set(candidate.unresolved)] } : {}),
    }));
}

/**
 * Evaluate a compiled match tree against one part.
 *
 * - A matcher returns its matches.
 * - `anyOf` returns the matches of every child.
 * - `allOf` returns the matches of its first child, and only when every other child matches somewhere in the
 *   part. The other children are conditions: they report nothing.
 *
 * @param {Env} env Part state.
 * @param {Compiled} node The compiled tree.
 * @returns {Match[]} The matches.
 */
function evaluate(env, node) {
  if (node.type === 'anyOf') {
    return node.children.flatMap(child => evaluate(env, child));
  }

  if (node.type === 'allOf') {
    const [first, ...gates] = node.children;

    return gates.every(gate => evaluate(env, gate).length > 0) ? evaluate(env, first) : [];
  }

  switch (node.key) {
    case 'import':
      return matchImport(env, node);
    case 'property':
      return matchProperty(env, node);
    case 'call':
      return matchCall(env, node);
    case 'hook':
      return matchHook(env, node);
    case 'annotatedObject':
      return env.ctx.fileKind === 'js' ? matchAnnotatedObject(env, node) : [];
    case 'pluginRegistration':
      return matchPluginRegistration(env, node);
    case 'namespaceMember':
      return matchNamespaceMember(env, node);
    case 'string':
      return matchStrings(env, node.re.primary);
    case 'selector':
      return matchSelector(env, node);
    case 'regex':
      // `code: true` reads a js part without its comments, and a template without its HTML comments.
      if (node.spec.in === 'strings') {
        return env.ctx.fileKind === 'js' ? matchStrings(env, node.re.primary)
          : matchQuotedValues(env, node.re.primary, node.spec.code === true ? env.markup() : env.clean());
      }

      return matchRaw(env, node.re.raw, readableText(env, node.spec.code === true));
    default:
      return matchMissingOption(env, node);
  }
}

/**
 * The text a `regex` matcher reads: the part without the comments of the tool, and with `code: true` also without the
 * comments of the language (js comments, or HTML comments in a template). A stylesheet keeps its comments.
 *
 * @param {Env} env Part state.
 * @param {boolean} code Whether the matcher says `code: true`.
 * @returns {string} The text.
 */
function readableText(env, code) {
  if (code && env.ctx.fileKind === 'js') {
    return env.code();
  }

  return code && env.ctx.fileKind === 'template' ? env.markup() : env.clean();
}

/**
 * Drop the matches that share a line, keeping the first of each, and order them by line.
 *
 * @param {Match[]} matches The matches.
 * @returns {Match[]} Unique matches by line, unknown lines last.
 */
function uniqueByLine(matches) {
  const seen = new Set();
  const elements = new Map();
  const unique = matches.filter((match) => {
    if (match.line === undefined) {
      return true;
    }

    // Two JSX elements on one line are two spots: each gets its own marker.
    if (match.element && !elements.has(match.element)) {
      elements.set(match.element, elements.size);
    }

    const key = match.element ? `${match.line}:${elements.get(match.element)}` : match.line;

    const fresh = !seen.has(key);

    seen.add(key);

    return fresh;
  });

  return unique.sort((a, b) => (a.line ?? Infinity) - (b.line ?? Infinity));
}

/**
 * The message of one match: the rule's `message`, its `variableMessage` for a value that comes from a variable, or its
 * `unresolvedMessage` for a grid with sources the tool could not read, with `{sources}` replaced by their names.
 *
 * @param {import('../types.mjs').Rule} rule A `detect` rule.
 * @param {Match} match The match.
 * @returns {string} The message.
 */
function messageOf(rule, match) {
  if (match.hedge && rule.unresolvedMessage) {
    return rule.unresolvedMessage.replace('{sources}', match.hedge.join(', '));
  }

  return match.variable && rule.variableMessage ? rule.variableMessage : rule.message;
}

/**
 * Whether a stylesheet, or a page, names Handsontable: a component of the grid (`ctx.hotComponent`, a Vue file whose
 * template or script uses it, which makes every `<style>` block of it marked), or a mark in the text. The comments of
 * the tool are not read, or the marker of a first run would turn a `review` entry into a `manual` one in the second.
 *
 * @param {Env} env Part state.
 * @returns {boolean} `true` when the part is marked.
 */
function isMarked(env) {
  const text = env.clean();

  return env.ctx.hotComponent === true || CSS_PRECHECK.test(text)
    || (env.ctx.fileKind === 'template' && TEMPLATE_PRECHECK.test(text));
}

/**
 * The string a value holds: a string literal or a template without expressions, or one that a `const` of the same
 * file one hop away holds.
 *
 * @param {Env} env Part state.
 * @param {object|null} valuePath NodePath of the value.
 * @returns {string|null} The string, or `null` when the tool cannot read one.
 */
function stringAt(env, valuePath) {
  const node = valuePath?.node ? unwrapNode(valuePath.node) : null;

  if (!node) {
    return null;
  }

  const text = stringValue(node);

  if (text !== null || !isReference(node)) {
    return text;
  }

  const resolved = env.resolver().hop(valuePath);

  return resolved ? stringValue(resolved.node) : null;
}

/**
 * The keys an object literal or a JSX element sets, each with the string it holds (`null` for a value that is no
 * string the tool can read). A spread is not read.
 *
 * @param {Env} env Part state.
 * @param {object|null} holder NodePath of an `ObjectExpression` or a `JSXOpeningElement`.
 * @returns {Map<string, string|null>} The keys.
 */
function stringKeysOf(env, holder) {
  const keys = new Map();
  const node = holder?.node;
  const items = node?.type === 'ObjectExpression' ? 'properties' : 'attributes';

  if (!node || (node.type !== 'ObjectExpression' && node.type !== 'JSXOpeningElement')) {
    return keys;
  }

  node[items].forEach((item, index) => {
    const name = item.type === 'JSXAttribute' ? attributeName(item) : propertyName(item);

    if (typeof name === 'string' && ['ObjectProperty', 'Property', 'JSXAttribute'].includes(item.type)) {
      keys.set(name, stringAt(env, valuePathOf(holder.get(items, index))));
    }
  });

  return keys;
}

/**
 * Whether an object literal or a JSX element may set a key the tool cannot name: a spread, a computed key, a method,
 * or a getter or setter. Its keys are then not all known, so a suggestion that reads them (a culture, a locale) could
 * be wrong.
 *
 * @param {object|null|undefined} node An `ObjectExpression` or a `JSXOpeningElement` node.
 * @returns {boolean} `true` when some key cannot be read.
 */
function hasOpaqueKeys(node) {
  if (node?.type === 'JSXOpeningElement') {
    return node.attributes.some(item => item.type !== 'JSXAttribute');
  }

  if (node?.type !== 'ObjectExpression') {
    return false;
  }

  return node.properties.some(item => !['ObjectProperty', 'Property'].includes(item.type)
    || (item.kind !== undefined && item.kind !== 'init') || item.method === true
    || typeof propertyName(item) !== 'string');
}

/**
 * The calls that write keys on the object of their first argument.
 */
const KEY_WRITERS = new Set(['Object.assign', 'Object.defineProperty', 'Object.defineProperties', 'Reflect.set',
  'Reflect.defineProperty', 'Reflect.deleteProperty']);
const CALLS = new Set(['CallExpression', 'OptionalCallExpression']);

/**
 * The dotted name of a callee whose object is a plain name (`Object.assign`), else `null`.
 *
 * @param {object} callee The callee node.
 * @returns {string|null} The name.
 */
function dottedCallee(callee) {
  const node = unwrapNode(callee);

  return MEMBERS.has(node.type) && node.object.type === 'Identifier' && memberName(node) !== null
    ? `${node.object.name}.${memberName(node)}` : null;
}

/**
 * Where an object literal sits under the `const` or `let` that holds it: the binding and the keys from the binding down
 * to the object (`const c = { numericFormat: { ... } }` gives `['numericFormat']` for the inner object; an array
 * element gives its index as text). `null` for an object no variable holds as a literal (an argument, a JSX attribute,
 * a return value): no name then reaches it to write a key later.
 *
 * @param {object|null} objectPath NodePath of an `ObjectExpression`.
 * @returns {{binding: object, keys: string[]}|null} The place.
 */
function heldPlaceOf(objectPath) {
  const keys = [];
  let current = objectPath;

  while (current?.parent) {
    const parent = current.parent;
    const { type } = parent.node;

    if (WRAPPERS.has(type)) {
      current = parent;
    } else if (['ObjectProperty', 'Property'].includes(type) && parent.node.value === current.node
      && parent.parent?.node.type === 'ObjectExpression') {
      const name = propertyName(parent.node);

      if (typeof name !== 'string') {
        return null;
      }

      keys.unshift(name);
      current = parent.parent;
    } else if (type === 'ArrayExpression') {
      keys.unshift(String(parent.node.elements.indexOf(current.node)));
      current = parent;
    } else if (type === 'VariableDeclarator' && parent.node.init === current.node
      && parent.node.id.type === 'Identifier') {
      const binding = lookup(current, parent.node.id.name);

      return binding ? { binding, keys } : null;
    } else {
      return null;
    }
  }

  return null;
}

/**
 * The member writes through a binding: each says which object it writes a key on (`target`, the keys from the binding
 * down, `*` for a computed key) and which key (`*` for one the tool cannot name). An assignment, an update, a
 * `delete`, a destructuring target, and `Object.assign()` (or another call of `KEY_WRITERS`) on a member chain count.
 * A write through another name (an alias, a loop variable, a parameter) is not seen.
 *
 * @param {Env} env Part state.
 * @param {object} binding The binding.
 * @returns {Array<{target: string[], key: string}>} The writes.
 */
function keyWritesOf(env, binding) {
  return env.cached(binding.idNode, () => findReferences(env.j, env.root, binding, env.identifiers())
    .flatMap((reference) => {
      const keys = [];
      let top = reference;

      for (;;) {
        const parent = top.parent;

        if (WRAPPERS.has(parent?.node.type)) {
          top = parent;
        } else if (MEMBERS.has(parent?.node.type) && parent.node.object === top.node) {
          keys.push(memberKey(parent.node));
          top = parent;
        } else {
          break;
        }
      }

      const holder = top.parent?.node;

      if (holder && CALLS.has(holder.type) && holder.arguments[0] === top.node
        && KEY_WRITERS.has(dottedCallee(holder.callee))) {
        return [{ target: keys, key: '*' }];
      }

      const written = (holder?.type === 'AssignmentExpression' && holder.left === top.node)
        || holder?.type === 'UpdateExpression'
        || (holder?.type === 'UnaryExpression' && holder.operator === 'delete')
        || isPatternTarget(top);

      return written && keys.length > 0 ? [{ target: keys.slice(0, -1), key: keys.at(-1) }] : [];
    }));
}

/**
 * The key a member read names: the name, or the text of a string or number literal in brackets, else `*`.
 *
 * @param {object} member A `MemberExpression` node.
 * @returns {string} The key.
 */
function memberKey(member) {
  const property = unwrapNode(member.property);

  if (member.computed && (typeof property.value === 'string' || typeof property.value === 'number')) {
    return String(property.value);
  }

  const name = memberName(member);

  return name === null ? '*' : String(name);
}

/**
 * Whether two key paths may name the same object: equal length, and each key equal or `*` on either side.
 *
 * @param {string[]} left Keys.
 * @param {string[]} right Keys.
 * @returns {boolean} `true` when they may.
 */
function samePlace(left, right) {
  return left.length === right.length && left.every((key, index) => key === '*' || right[index] === '*'
    || key === right[index]);
}

/**
 * Whether the file may change the keys of an object literal after it is written: a write through the variable that
 * holds it sets a key on it (`col.locale = 'fr-FR'`, `c.numericFormat.culture = 'de-DE'`) or replaces it or an object
 * above it. A write elsewhere in the same variable (`settings.data = rows`) does not count.
 *
 * @param {Env} env Part state.
 * @param {object|null} objectPath NodePath of an `ObjectExpression`.
 * @returns {boolean} `true` when a key may differ from the literal.
 */
function writtenLater(env, objectPath) {
  const place = objectPath?.node.type === 'ObjectExpression' ? heldPlaceOf(objectPath) : null;

  if (!place) {
    return false;
  }

  return keyWritesOf(env, place.binding).some(({ target, key }) => samePlace(target, place.keys)
    || (target.length < place.keys.length && samePlace([...target, key], place.keys.slice(0, target.length + 1))));
}

/**
 * The NodePath of an object literal node, for a match that keeps the node only (an annotated object). The map of
 * every object of the part is built once, so many matches cost one walk.
 *
 * @param {Env} env Part state.
 * @param {object} node An `ObjectExpression` node.
 * @returns {object|null} Its NodePath.
 */
function pathOfObject(env, node) {
  return env.objectPaths().get(node) ?? null;
}

/**
 * The keys of a plain object literal node, for a match that has no path (an annotated object): each string literal
 * as it is written, `null` for any other value.
 *
 * @param {object} object An `ObjectExpression` node.
 * @returns {Map<string, string|null>} The keys.
 */
function literalKeysOf(object) {
  const keys = new Map();

  object.properties.forEach((item) => {
    const name = propertyName(item);

    if (typeof name === 'string' && (item.type === 'ObjectProperty' || item.type === 'Property')) {
      keys.set(name, stringValue(unwrapNode(item.value)));
    }
  });

  return keys;
}

/**
 * The keys of an object literal or a JSX element that this run wrote (an option an earlier rule moved there): a node
 * the transforms built has no `loc`.
 *
 * @param {object|null} holder NodePath of an `ObjectExpression` or a `JSXOpeningElement`.
 * @returns {Set<string>} The names.
 */
function addedKeysOf(holder) {
  const node = holder?.node;
  const items = node?.type === 'ObjectExpression' ? node.properties : node?.attributes ?? [];

  return new Set(items.filter(item => !item.loc)
    .map(item => (item.type === 'JSXAttribute' ? attributeName(item) : propertyName(item)))
    .filter(name => typeof name === 'string'));
}

/**
 * What a suggester reads about one match (`DetectInput` in `lib/suggest/index.mjs`): the string at the matched key,
 * the keys of the object or element that holds it, the keys one level up (the column of a `numericFormat`), and
 * where the matched key and the key that holds its object stand (an object literal or a JSX attribute), so the code
 * is written in the syntax of the place. A match with no place in the tree (a template part, an assignment or a
 * `setCellMeta()` call) gets `null`.
 *
 * @param {Env} env Part state.
 * @param {Match} match The match.
 * @returns {import('../lib/suggest/index.mjs').DetectInput|null} The input.
 */
function suggestionInputOf(env, match) {
  if (match.object) {
    return {
      value: null,
      siblings: literalKeysOf(match.object),
      outer: new Map(),
      opaque: new Set(hasOpaqueKeys(match.object) || writtenLater(env, pathOfObject(env, match.object))
        ? ['siblings'] : []),
      added: new Set(),
      place: 'object',
      holder: { key: null, place: 'object' },
    };
  }

  const path = match.site;

  if (!path) {
    return null;
  }

  const holder = path.parent;
  const above = holder?.node.type === 'ObjectExpression' ? holderOf(holder) : null;
  let outer = null;

  if (above?.node.type === 'JSXAttribute') {
    outer = above.parent;
  } else if (above?.parent?.node.type === 'ObjectExpression') {
    outer = above.parent;
  }

  let holderKey = null;

  if (above?.node.type === 'JSXAttribute') {
    holderKey = attributeName(above.node);
  } else if (above && ['ObjectProperty', 'Property'].includes(above.node.type)) {
    holderKey = propertyName(above.node);
  }

  return {
    value: stringAt(env, valuePathOf(path)),
    siblings: stringKeysOf(env, holder),
    outer: stringKeysOf(env, outer),
    opaque: new Set([[holder, 'siblings'], [outer, 'outer']]
      .filter(([at]) => hasOpaqueKeys(at?.node) || writtenLater(env, at)).map(([, level]) => level)),
    added: addedKeysOf(outer),
    place: path.node.type === 'JSXAttribute' ? 'jsx' : 'property',
    holder: {
      key: typeof holderKey === 'string' ? holderKey : null,
      place: above?.node.type === 'JSXAttribute' ? 'jsx' : 'property',
    },
  };
}

/**
 * The suggestion of each match of a rule that names a suggester (`suggest`), for the matches that get one.
 *
 * A match on a whole object that is the value of a `numericFormat` key whose `pattern` another match reads (an inline
 * `{ pattern } as NumericFormatOptions` in a column) gets none and does not count for its line: the key match speaks
 * for the spot, and reads the column. A line whose other matches do not all have the same code gets none at all,
 * because the report names a suggestion by its line only (one entry stands for every match of a line, and a collapsed
 * entry labels each suggestion with the line).
 *
 * @param {Env} env Part state.
 * @param {import('../types.mjs').Rule} rule The rule.
 * @param {Match[]} matches The matches.
 * @returns {Map<Match, import('../types.mjs').Suggestion>} The suggestions, by match.
 */
function suggestionsOf(env, rule, matches) {
  const suggestions = new Map();

  if (typeof rule.suggest !== 'string' || env.ctx.fileKind !== 'js') {
    return suggestions;
  }

  const readObjects = new Set(matches.filter((match) => {
    const above = match.site?.parent ? holderOf(match.site.parent) : null;
    const key = above?.node.type === 'JSXAttribute' ? attributeName(above.node) : propertyName(above?.node ?? {});

    return key === 'numericFormat';
  }).map(match => match.site.parent.node));
  const codesByLine = new Map();

  matches.forEach((match) => {
    if (match.object && readObjects.has(match.object)) {
      return;
    }

    const input = suggestionInputOf(env, match);
    const code = input ? suggestFor(rule, input) : null;

    if (code !== null) {
      suggestions.set(match, { line: match.line ?? null, code });
    }

    if (match.line !== undefined) {
      codesByLine.set(match.line, (codesByLine.get(match.line) ?? new Set()).add(code));
    }
  });

  matches.forEach((match) => {
    if (codesByLine.get(match.line)?.size > 1) {
      suggestions.delete(match);
    }
  });

  return suggestions;
}

/**
 * Apply one rule to a part: evaluate it, report the matches, and record the rule's fact.
 *
 * @param {Env} env Part state.
 * @param {import('../types.mjs').Rule} rule A `detect` rule.
 * @returns {void}
 */
function applyRule(env, rule) {
  const compiled = compileRule(rule);
  const { ctx } = env;

  if (!compiled.files.includes(ctx.fileKind)) {
    return;
  }

  if (ctx.fileKind === 'js' && compiled.requires === 'hot-file' && !env.bindings().isHotFile) {
    return;
  }

  if (compiled.unlessFile?.test(env.clean())) {
    return;
  }

  env.requires = compiled.requires;

  const found = evaluate(env, compiled.tree);
  const suggestions = suggestionsOf(env, rule, found);
  const matches = uniqueByLine(found);

  if (matches.length === 0) {
    return;
  }

  // A stylesheet (or a page with `<style>` elements) with no Handsontable marker of its own: the rule reports what a
  // reader has to check. A page in a project that declares no Handsontable is no business of the rule at all.
  const unmarked = (ctx.fileKind === 'css' || ctx.fileKind === 'template') && compiled.unmarked !== null
    && !isMarked(env) ? compiled.unmarked : null;

  if (unmarked !== null && ctx.fileKind === 'template' && ctx.projectUsesHandsontable === false) {
    return;
  }
  const shown = unmarked
    ? { ...rule, message: unmarked.message, variableMessage: undefined, unresolvedMessage: undefined } : rule;
  const severity = unmarked ? unmarked.severity : compiled.severity;

  if (typeof rule.emitsFact === 'string') {
    addFact(ctx, rule.emitsFact);
  }

  if (matches.length <= COLLAPSE_AFTER) {
    matches.forEach(match => ctx.report({
      ruleId: rule.id,
      severity,
      line: match.line,
      ...(match.column !== undefined ? { markColumn: match.column } : {}),
      ...(suggestions.has(match) ? { suggestions: [suggestions.get(match)] } : {}),
      message: messageOf(shown, match),
      ...(rule.mergeKey && match.line !== undefined
        ? { mergeKey: `${rule.mergeKey}:${match.line}`, merge: 'earliest' } : {}),
    }));

    return;
  }

  const spotMessage = shown.variableMessage && matches.every(match => match.variable)
    ? shown.variableMessage : shown.message;

  ctx.report({
    ruleId: rule.id,
    severity,
    line: matches[0].line,
    lines: matches.map(match => match.line),
    ...(matches.some(match => match.column !== undefined) ? { markColumns: matches.map(match => match.column) } : {}),
    ...(suggestions.size > 0 ? { suggestions: matches.filter(match => suggestions.has(match))
      .map(match => suggestions.get(match)) } : {}),
    spotMessage,
    message: withMatchCount(spotMessage, matches.length),
  });
}

/**
 * The `registerPlugin()` calls of one plugin in a `js` part, the way the `pluginRegistration` matcher finds them: by
 * what the file imports, under any local name. A rule that rewrites uses it to place an edit.
 *
 * @param {import('../types.mjs').Ctx} ctx The transform context of a `js` part.
 * @param {string} name The plugin export, such as `Loading`.
 * @returns {Array<{line: number, path: object}>} One entry per call, with the NodePath of the call.
 */
export function findRegistrations(ctx, name) {
  return findPluginRegistrations(createEnv(ctx), name);
}

/**
 * The detect form of a rule that is not a `detect` rule, per rule and severity, so `compileRule()` compiles it once.
 *
 * @type {WeakMap<object, Map<string, object>>}
 */
const reportForms = new WeakMap();

/**
 * Report the spots a rule that rewrites could not rewrite. A rule of another kind (`optionValue`, a `custom` module)
 * keeps the `match`, `files`, `requires`, and `message` of a `detect` rule, edits the tree first, and then calls this
 * function: every spot it rewrote no longer matches, and every spot it left alone is reported as the `detect` rule
 * did. A rule that does not rewrite (`safe: false`) calls it without editing anything, so all its spots are reported.
 *
 * The matchers read the tree as it is now, so a caller edits the tree of a `js` part, not the text of a template.
 *
 * @param {import('../types.mjs').Ctx} ctx The transform context of a `js` or `template` part.
 * @param {import('../types.mjs').Rule} rule A rule with the fields of a `detect` rule.
 * @param {object} [options] Options.
 * @param {string} [options.severity] The class of the entries, `manual` by default (`review`, or `warning`).
 * @returns {void}
 */
export function reportMatches(ctx, rule, { severity = 'manual' } = {}) {
  if (!reportForms.has(rule)) {
    reportForms.set(rule, new Map());
  }

  const forms = reportForms.get(rule);

  if (!forms.has(severity)) {
    forms.set(severity, { ...rule, kind: 'detect', safe: false, severity });
  }

  applyRule(createEnv(ctx), forms.get(severity));
}

/**
 * Handles `detect` rules: report-only checks for the parts of an upgrade that a tool cannot rewrite. A rule says
 * what to look for (`match`), in which part kinds (`files`), and what to tell the user (`message`). It never edits
 * a file.
 *
 * Rule fields: `match`, `files` (`js`, `css`, `template`), `message`, optional `severity` (`manual` by default,
 * `review` for a spot where the behavior changed and the code may already be right, or `warning`), `requires` (`hot-file` by default: a js part must import or use Handsontable; `option-object`:
 * `property` and `hook` matchers must sit in an option object or on a `<HotTable>` or `<HotColumn>` element;
 * `none`), and `emitsFact` (a fact name added when the rule matches).
 *
 * Matchers, one per object (`js` only unless noted):
 *
 * - `import`: a module name, or a list. Matches an import, a re-export, `require()`, or `import()` of the module or
 *   of `name/...`.
 * - `property`: a dotted key path, or a list, such as `numericFormat.pattern`. Matches an object property or a JSX
 *   attribute. `withKey` needs an object value with that key. `valueMatches` is a regular expression tested against
 *   a string literal or a template literal without expressions, so a non-literal value never matches it. With
 *   `viaReference`, a value that is an identifier or a member read (`DATE_FORMAT`, `FORMATS.date`) is followed one hop
 *   to a `const` of the same file and tested as that literal, and one the tool cannot resolve (an import, a parameter,
 *   a `let`) matches too, with the rule's `variableMessage` as its message. `in: "option-object"` needs the object to
 *   be found by `findOptionObjects` (any confidence) or the attribute to sit on a Handsontable wrapper component. A key in an
 *   object literal that a receiver other than the grid takes (`form.updateSettings({ ... })`, with a local object, an
 *   imported library, or a plugin as the receiver) never matches, with or without `in`.
 * - `call`: a method or function name, or a list. `argMatches` is tested against every string literal inside the
 *   arguments, also inside `new MouseEvent('mousedown')`. `receiver` is `"instance"` (a confirmed grid instance),
 *   `"grid"` (a confirmed instance or a receiver the file does not show, never one it shows to be another object),
 *   `{ plugin: key }` (`x.getPlugin('<key>')`, or a name or `this` member set from it), or the text of the receiver, such
 *   as `fireEvent`.
 *   `argHasKey` keeps only a call whose first argument may set one of the keys: an object literal that names a key,
 *   or any argument that is not an object literal with plain keys (a name is not followed).
 *   `argIndex` limits `argMatches` to the argument at that place, counted from 0.
 *   `argSetsKey` is the strict form: the first argument is an object literal that names one of the keys, or a name that
 *   a `const` of the file sets to one. `argIsCall` keeps a call whose first argument is the result of a call of that
 *   function (`getBoundingClientRect`), directly or through a `const`. `maxArgs` keeps a call that certainly passes no
 *   more arguments than that, and `minArgs` one that may pass at least that many (a spread may pass any number).
 * - `hook`: a hook name, or a list, used as an option key in an option object (also one annotated `Events` or
 *   `Partial<Events>`), as a prop of a `<HotTable>` or of a component that sets other known options, in `addHook()` and
 *   `addHookOnce()`, or in `add()` and `once()` on `Handsontable.hooks` or a `const` alias of it. The name may be a
 *   `const` or a member of a `const` object in the same file.
 * - `namespaceMember`: a member path after the namespace, or a list, such as `helper.log`. Matches a read of
 *   `Handsontable.helper.log`, called or not, when `Handsontable` is the file's own import or global. A destructured
 *   alias (`const { log } = Handsontable.helper`) is not followed.
 * - `string`: a regular expression tested against string literals and template text.
 * - `selector` (`js`, `css`, `template`): a regular expression tested against the selector of every stylesheet
 *   rule, against string literals in js, and against the raw text of a template. A selector nested in SCSS
 *   is tested as written, so `.a { > .b {} }` does not match `.a >`. The scoping wrappers of component styles are taken
 *   out first (`normalizeSelector()`): `:deep(.a)`, `:global(.a)`, `::v-deep(.a)` become `.a`, and `::v-deep`, `::ng-deep`,
 *   `/deep/`, and `>>>` become a space. The report keeps the line of the original rule.
 * - `regex` (`js`, `css`, `template`): a regular expression on the raw text of the part, with a line per hit.
 * - `missingOption`: reports each grid configuration the file builds (`new Handsontable(element, {...})`, directly
 *   or through one variable, and every `<HotTable>` element with its `settings` object) that lacks the key. A
 *   configuration with a computed key, an unresolved `settings`, or a spread that is not an object literal of this file
 *   (one hop, with no spread of its own) is skipped. A spread that is one adds its keys. `whenAnyKey` limits it to
 *   configurations that set one of those keys, and with `whenValueMatches` only when that key holds a matching
 *   string. `unlessFileMatches` skips files whose text matches.
 * - `anyOf` and `allOf`: lists of matchers. `anyOf` reports the matches of all of them. `allOf` reports the matches
 *   of the first one and needs every other matcher to match somewhere in the same part.
 *
 * Every match becomes one entry with its line. A rule with more than `COLLAPSE_AFTER` matches in one part
 * becomes one entry, at the first match, that carries the count.
 *
 * @type {import('../types.mjs').Transform}
 */
const detect = {
  kinds: ['detect'],
  fileKinds: ['js', 'css', 'template'],
  validate: validateDetectRule,

  /**
   * The rules that may still run on a file the adapter's precheck rejected (it never says Handsontable): the ones with
   * a `precheck` of their own that the file matches and `requires: "none"`, or `unmarked` when the adapter reads a
   * stylesheet or a template. Every other rule keeps the guard.
   *
   * @param {import('../types.mjs').Rule[]} rules `detect` rules.
   * @param {string} source Text of the file.
   * @param {string[]} [fileKinds] The part kinds of the adapter that rejected the file.
   * @returns {import('../types.mjs').Rule[]} The rules to run.
   */
  rescue(rules, source, fileKinds = []) {
    const text = blankToolComments(source);

    return rules.filter(rule => typeof rule.precheck === 'string'
      && (rule.requires === 'none' || (rule.unmarked !== undefined
        && (fileKinds.includes('css') || fileKinds.includes('template'))))
      && compileRule(rule).precheck.test(text));
  },

  /**
   * @param {import('../types.mjs').Ctx} ctx Context of a `js`, `css`, or `template` part.
   * @param {import('../types.mjs').Rule[]} rules `detect` rules.
   * @returns {void}
   */
  apply(ctx, rules) {
    const env = createEnv(ctx);

    rules.forEach(rule => applyRule(env, rule));
  },
};

export default detect;
