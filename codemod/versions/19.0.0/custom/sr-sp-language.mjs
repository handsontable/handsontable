import { stringValue } from '../../../src/lib/ast.mjs';
import { hotBindingsOf } from '../../../src/lib/hot-bindings.mjs';
import { createLineCounter, scanScripts } from '../../../src/lib/inline-script.mjs';
import { templateOptionSites } from '../../../src/lib/option-sites.mjs';
import { rewrites } from '../../../src/lib/safety.mjs';
import { replaceStringLiteral } from '../../../src/lib/string-literal.mjs';
import { projectReaches } from '../../../src/lib/target-reach.mjs';
import { blankHtmlComments, blankToolComments } from '../../../src/lib/tool-comments.mjs';
import exportRename from '../../../src/transforms/export-rename.mjs';
import { reportMatches } from '../../../src/transforms/detect.mjs';
import { rewriteOptionValues } from '../../../src/transforms/options.mjs';

const OLD = 'sr-SP';
const NEW = 'sr-Latn-RS';
const LANGUAGE_INDEXES = ['handsontable/i18n/languages', 'handsontable/languages'];
const FILE = /^(handsontable\/(?:i18n\/|dist\/)?languages\/)sr-SP((?:\.min)?(?:\.m?js)?)$/;
const URL_FILE = new RegExp('^((?:.*[/@])?handsontable(?:@([^/]*))?/(?:i18n/|dist/)?languages/)sr-SP'
  + '((?:\\.min)?(?:\\.m?js)?(?:[?#].*)?)$');
const EDITABLE_TEMPLATE = /\.(?:vue|html?)$/i;
const BOUND_NAME = /^(?:v-bind:|bind-|:|\[)/;

/**
 * The module name of the `sr-Latn-RS` language file that stands for a `sr-SP` one: the same folder, extension, and
 * `.min`. `null` for any other module name, so only the files the 18.1 and 19.0 packages publish are renamed.
 *
 * @param {string} name A module name.
 * @returns {string|null} The new module name, or `null`.
 */
function renamedModule(name) {
  const match = FILE.exec(name);

  return match ? `${match[1]}${NEW}${match[2]}` : null;
}

/**
 * The rule as a `detect` rule that reads the code a rewrite left: the same fields, with the `matchAfterRewrite`
 * matcher in the place of `match`. The old `match` also names the word `srSP`, which is still the local name of a
 * default import that now loads the `sr-Latn-RS` file.
 *
 * @type {WeakMap<object, object>}
 */
const afterRewrite = new WeakMap();

/**
 * The rule to report with, after the rewrite pass.
 *
 * @param {import('../../../src/types.mjs').Rule} rule The rule.
 * @param {boolean} rewrote Whether the rewrite pass ran.
 * @returns {import('../../../src/types.mjs').Rule} The rule, or its form for the code that a rewrite left.
 */
function reportRuleOf(rule, rewrote) {
  if (!rewrote || !rule.matchAfterRewrite) {
    return rule;
  }

  if (!afterRewrite.has(rule)) {
    afterRewrite.set(rule, { ...rule, match: rule.matchAfterRewrite });
  }

  return afterRewrite.get(rule);
}

/**
 * Whether the project has the Handsontable version that ships `sr-Latn-RS`.
 *
 * @param {import('../../../src/types.mjs').Ctx} ctx The transform context.
 * @param {import('../../../src/types.mjs').Rule} rule The rule.
 * @returns {boolean} `true` when the rule may rewrite.
 */
function mayRewrite(ctx, rule) {
  return rewrites(rule) && projectReaches(ctx, rule.needsVersion);
}

/**
 * The sentence every changed entry of the rule ends with.
 */
const NEEDS = 'The sr-Latn-RS language file ships from Handsontable 19.0, which the dependency rule of this migration '
  + 'asks for.';

/**
 * Rename the language file in the module specifiers of a `js` part: `import`, `export ... from`, `require()`,
 * `import()`, and `import x = require()`. The extension and the folder stay. Only the file names the packages publish
 * are renamed, and the local name of a default import stays, because the file it names still holds the dictionary.
 *
 * @param {import('../../../src/types.mjs').Ctx} ctx The transform context of a `js` part.
 * @param {import('../../../src/types.mjs').Rule} rule The rule.
 * @returns {void}
 */
function renameModules(ctx, rule) {
  const { j, root } = ctx;
  const spots = [];

  root.find(j.ImportDeclaration).forEach(path => spots.push(path.get('source')));

  for (const type of [j.ExportNamedDeclaration, j.ExportAllDeclaration]) {
    root.find(type).filter(path => path.node.source).forEach(path => spots.push(path.get('source')));
  }

  root.find(j.CallExpression).filter(path => path.node.arguments.length > 0 && (
    (path.node.callee.type === 'Identifier' && path.node.callee.name === 'require')
    || path.node.callee.type === 'Import')).forEach(path => spots.push(path.get('arguments', 0)));
  root.find(j.TSImportEqualsDeclaration).filter(path => path.node.moduleReference?.type === 'TSExternalModuleReference')
    .forEach(path => spots.push(path.get('moduleReference', 'expression')));

  for (const spot of spots) {
    const name = stringValue(spot.node);
    const renamed = name === null ? null : renamedModule(name);

    if (renamed === null || (spot.node.type !== 'StringLiteral' && spot.node.type !== 'Literal')) {
      continue;
    }

    const line = spot.node.loc?.start.line;

    replaceStringLiteral(j, spot, text => text.replace(OLD, NEW));
    ctx.markChanged();
    ctx.report({
      ruleId: rule.id,
      severity: 'changed',
      line,
      message: `Replaced the language file "${name}" with "${renamed}". Handsontable 19.0 deprecates the sr-SP `
        + `language code, because IANA deprecated the SP region subtag, and 20.0 removes it. ${NEEDS}`,
    });
  }
}

/**
 * Rename the `srSP` dictionary of the language index modules to `srLatnRS`, with the rules of an `exportRename` rule:
 * the references follow, a collision keeps the local name, and a re-export or a namespace read is reported.
 *
 * @param {import('../../../src/types.mjs').Ctx} ctx The transform context of a `js` part.
 * @param {import('../../../src/types.mjs').Rule} rule The rule.
 * @returns {void}
 */
function renameDictionary(ctx, rule) {
  exportRename.apply(ctx, [{
    id: rule.id,
    kind: 'exportRename',
    safe: true,
    source: LANGUAGE_INDEXES.flatMap(name => [name, `${name}/index`, `${name}/index.js`, `${name}/index.mjs`]),
    from: 'srSP',
    to: 'srLatnRS',
    reason: NEEDS,
  }]);
}

/**
 * Change `language: 'sr-SP'` to `language: 'sr-Latn-RS'` in the option objects and on the wrapper elements the engine
 * trusts, with the checks of an `optionValue` rule.
 *
 * @param {import('../../../src/types.mjs').Ctx} ctx The transform context of a `js` part.
 * @param {import('../../../src/types.mjs').Rule} rule The rule.
 * @returns {void}
 */
function renameLanguageOption(ctx, rule) {
  rewriteOptionValues(ctx, [{
    id: rule.id,
    kind: 'optionValue',
    safe: true,
    name: 'language',
    from: OLD,
    to: NEW,
    ignoreCase: true,
    changedMessage: `Changed the language from ${OLD} to ${NEW}. Handsontable 19.0 deprecates the ${OLD} language `
      + `code, because IANA deprecated the SP region subtag, and 20.0 removes it. The phrases are the same. ${NEEDS}`,
  }]);
}

/**
 * The `code` mode: a `js` part.
 *
 * @param {import('../../../src/types.mjs').Ctx} ctx The transform context of a `js` part.
 * @param {import('../../../src/types.mjs').Rule} rule The rule.
 * @returns {boolean} Whether the rewrite pass ran.
 */
function applyCode(ctx, rule) {
  if (!/sr-SP|srSP|sr-sp/i.test(ctx.source) || !hotBindingsOf(ctx).isHotFile || !mayRewrite(ctx, rule)) {
    return false;
  }

  renameModules(ctx, rule);
  renameDictionary(ctx, rule);
  renameLanguageOption(ctx, rule);

  return true;
}

/**
 * The offset ranges of the bodies of the `<script>` elements, which the tool does not read as markup.
 *
 * @param {string} text The text of a page.
 * @returns {Array<[number, number]>} Start and end of each body.
 */
function scriptBodies(text) {
  return scanScripts(text).map(script => [script.bodyStart, script.bodyStart + script.body.length]);
}

/**
 * The major version a `@version` segment of a CDN address names, `null` for a tag such as `latest`.
 *
 * @param {string|undefined} segment The text after the `@`.
 * @returns {number|null} The major version.
 */
function majorOf(segment) {
  const match = /^[\^~v>=\s]*(\d+)/.exec(segment ?? '');

  return match ? Number(match[1]) : null;
}

/**
 * The `script` mode: the `src` of `<script>` elements of a page. An address that pins a version below 19 stays: the
 * file does not exist there.
 *
 * @param {import('../../../src/types.mjs').Ctx} ctx The transform context of a `template` part.
 * @param {import('../../../src/types.mjs').Rule} rule The rule.
 * @returns {boolean} Whether the part was edited.
 */
function applyScript(ctx, rule) {
  const text = ctx.root.content;
  const needed = Number(rule.needsVersion.split('.')[0]);
  const inProject = rewrites(rule) && projectReaches(ctx, rule.needsVersion);
  const edits = [];

  for (const script of scanScripts(blankHtmlComments(blankToolComments(text)))) {
    const match = /(?<![\w-])src\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/.exec(script.attributes);

    if (!match) {
      continue;
    }

    const value = match[1] ?? match[2] ?? match[3];
    const parts = URL_FILE.exec(value);

    if (!parts) {
      continue;
    }

    const major = majorOf(parts[2]);

    if (major === null ? !inProject : major < needed || !rewrites(rule)) {
      continue;
    }

    const valueStart = script.index + '<script'.length + match.index + match[0].length - value.length
      - (match[3] === undefined ? 1 : 0);

    edits.push({ at: valueStart + parts[1].length, line: createLineCounter(text)(valueStart), value });
  }

  if (edits.length === 0) {
    return false;
  }

  let output = text;

  for (const edit of [...edits].sort((a, b) => b.at - a.at)) {
    output = output.slice(0, edit.at) + NEW + output.slice(edit.at + OLD.length);
  }

  ctx.root.content = output;
  ctx.markChanged();

  edits.forEach(edit => ctx.report({
    ruleId: rule.id,
    severity: 'changed',
    line: edit.line,
    message: `Replaced the language file "${edit.value}" with the ${NEW} one. Handsontable 19.0 deprecates the `
      + `${OLD} language code, because IANA deprecated the SP region subtag, and 20.0 removes it. ${NEEDS}`,
  }));

  return true;
}

/**
 * The `attribute` mode: the `language` attribute of a wrapper element in an editable template (a Vue `<template>` or
 * an HTML page). A plain attribute and a bound one that holds one string literal are changed. A binding to a name or
 * an expression, and a template that is a part of a `.ts` file (an Angular inline template, which no adapter prints),
 * are only reported.
 *
 * @param {import('../../../src/types.mjs').Ctx} ctx The transform context of a `template` part.
 * @param {import('../../../src/types.mjs').Rule} rule The rule.
 * @returns {boolean} Whether the part was edited.
 */
function applyAttribute(ctx, rule) {
  if (!mayRewrite(ctx, rule) || !EDITABLE_TEMPLATE.test(ctx.filePath)) {
    return false;
  }

  const text = ctx.root.content;
  const bodies = scriptBodies(text);
  const lineAt = createLineCounter(text);
  const edits = [];

  for (const site of templateOptionSites(blankHtmlComments(blankToolComments(text)), ['language'])) {
    if (site.valueStart === null || bodies.some(([start, end]) => site.valueStart >= start && site.valueStart < end)) {
      continue;
    }

    const bound = BOUND_NAME.test(site.attribute);
    const literal = /^(\s*)(['"`])sr-sp\2(\s*)$/i.exec(site.value);
    const plain = /^sr-sp$/i.test(site.value);

    if (bound ? literal !== null : plain) {
      const inner = site.valueStart + (bound ? literal[1].length + 1 : 0);

      edits.push({ at: inner, line: lineAt(site.valueStart), length: OLD.length });
    }
  }

  if (edits.length === 0) {
    return false;
  }

  let output = text;

  for (const edit of [...edits].sort((a, b) => b.at - a.at)) {
    output = output.slice(0, edit.at) + NEW + output.slice(edit.at + edit.length);
  }

  ctx.root.content = output;
  ctx.markChanged();

  edits.forEach(edit => ctx.report({
    ruleId: rule.id,
    severity: 'changed',
    line: edit.line,
    message: `Changed the language from ${OLD} to ${NEW}. Handsontable 19.0 deprecates the ${OLD} language code, `
      + `because IANA deprecated the SP region subtag, and 20.0 removes it. The phrases are the same. ${NEEDS}`,
  }));

  return true;
}

/**
 * The three `19.0.0/sr-sp-language-*` rules, picked by `mode`. Handsontable 19.0 deprecates the `sr-SP` language code
 * and ships the same dictionary as `sr-Latn-RS`. The rewrite renames the registration and the selection together:
 *
 * - `code` (`js`): the language file in an import, a re-export, `require()`, and `import()`, the `srSP` dictionary of
 *   the language index modules, and `language: 'sr-SP'` in an option object or on a wrapper element.
 * - `script` (`template`): the `src` of a `<script>` element that loads the language file.
 * - `attribute` (`template`): the `language` attribute of a wrapper element.
 *
 * A rule rewrites only when the project has Handsontable 19.0 once the run did its work (`needsVersion`, see
 * `lib/target-reach.mjs`): the file does not exist in 18.1, so a rename in a project that stays on 18.1 would break an
 * import, and a `language` that names a language nobody registered falls back to English. Everything else is reported
 * through the matchers of a `detect` rule. `Intl.*('sr-SP')`, `toLocaleString('sr-SP')`, and the `locale` option are
 * never read: they name a locale, not a Handsontable language code.
 *
 * @type {{fileKinds: string[], apply: Function}}
 */
export default {
  fileKinds: ['js', 'template'],

  /**
   * @param {import('../../../src/types.mjs').Ctx} ctx Context of a js or template part.
   * @param {import('../../../src/types.mjs').Rule} rule A `custom` rule with a `mode`.
   * @returns {void}
   */
  apply(ctx, rule) {
    const modes = { code: 'js', script: 'template', attribute: 'template' };

    if (!(rule.mode in modes)) {
      throw new Error(`${rule.id}: unknown mode "${rule.mode}".`);
    }

    if (modes[rule.mode] !== ctx.fileKind || !/sr-SP|srSP/i.test(ctx.source)) {
      return;
    }

    const rewriters = { code: applyCode, script: applyScript, attribute: applyAttribute };
    const rewrote = rewriters[rule.mode](ctx, rule);

    reportMatches(ctx, reportRuleOf(rule, rewrote), {
      text: ctx.fileKind === 'template' ? ctx.root.content : undefined,
    });
  },
};
