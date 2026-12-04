import { adapterFor } from '../../../src/adapters/index.mjs';
import { stringValue } from '../../../src/lib/ast.mjs';
import { hotBindingsOf } from '../../../src/lib/hot-bindings.mjs';
import { createLineCounter, scanScripts } from '../../../src/lib/inline-script.mjs';
import { templateOptionSites, wrapperTags } from '../../../src/lib/option-sites.mjs';
import { rewrites } from '../../../src/lib/safety.mjs';
import { replaceStringLiteral } from '../../../src/lib/string-literal.mjs';
import { projectReaches } from '../../../src/lib/target-reach.mjs';
import { blankHtmlComments, blankToolComments } from '../../../src/lib/tool-comments.mjs';
import exportRename from '../../../src/transforms/export-rename.mjs';
import { reportMatches } from '../../../src/transforms/detect.mjs';
import { rewriteOptionValues } from '../../../src/transforms/options.mjs';

const OLD = 'sr-SP';
const NEW = 'sr-Latn-RS';
const LANGUAGE_INDEXES = ['handsontable/i18n', 'handsontable/i18n/languages', 'handsontable/languages'];
const FILE = /^(handsontable\/(?:i18n\/|dist\/)?languages\/)sr-SP((?:\.min)?(?:\.m?js)?)$/;
const URL_FILE = new RegExp('^((?:.*[/@])?handsontable(?:@([^/]*))?/(?:i18n/|dist/)?languages/)sr-SP'
  + '((?:\\.min)?(?:\\.m?js)?(?:[?#].*)?)$');
const NPM_HOST = /^https?:\/\/(?:cdn\.jsdelivr\.net\/npm|unpkg\.com)\//;
const EDITABLE_TEMPLATE = /\.(?:vue|html?)$/i;
const BOUND_NAME = /^(?:v-bind:|bind-|:|\[)/;
const GRID_TAG = /^(?:hot-table|HotTable)$/;
const TEXT_ELEMENTS = /<(textarea|title|style|xmp)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;
const MENTION_PRECHECK = /sr-SP|srSP/i;
const STRING_MENTION = /^\s*sr-SP\s*$/i;
const PATH_MENTION = new RegExp('(?:^|[/@])handsontable(?:@[^/]*)?/(?:i18n/|dist/)?languages/sr-SP'
  + '(?:\\.min)?(?:\\.m?js)?(?:[?#].*)?$');
const LOCALE_METHODS = new Set(['toLocaleString', 'toLocaleDateString', 'toLocaleTimeString', 'localeCompare',
  'toLocaleUpperCase', 'toLocaleLowerCase']);
const LOCALE_TEXT = [
  /\bIntl\s*\.\s*\w+\s*\(\s*(?:\[\s*)?['"`]sr-SP['"`]/gi,
  /\.\s*(?:toLocale\w*|localeCompare)\s*\(\s*['"`]sr-SP['"`]/gi,
  /\blocales?\s*:\s*['"`]sr-SP['"`]/gi,
];
const NEEDS = 'The sr-Latn-RS language file ships from Handsontable 19.0, which the dependency rule of this migration '
  + 'asks for.';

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
 * Whether the rule may edit this part. The run must have found that every use of `sr-SP` in it can move (the `joint`
 * fact, see `scan()`), and the project of the file must have Handsontable 19.0 once the run is done.
 *
 * @param {import('../../../src/types.mjs').Ctx} ctx The transform context.
 * @param {import('../../../src/types.mjs').Rule} rule The rule.
 * @returns {boolean} `true` when the rule may rewrite.
 */
function mayRewrite(ctx, rule) {
  return rewrites(rule) && ctx.facts.has(`joint:${rule.joint}`) && projectReaches(ctx, rule.needsVersion);
}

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
 * Change `language: 'sr-SP'` to `language: 'sr-Latn-RS'` in the grid option objects and on the grid wrapper elements the
 * engine trusts, with the checks of an `optionValue` rule.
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
    levels: ['grid'],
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
  if (!MENTION_PRECHECK.test(ctx.source) || !hotBindingsOf(ctx).isHotFile || !mayRewrite(ctx, rule)) {
    return false;
  }

  renameModules(ctx, rule);
  renameDictionary(ctx, rule);
  renameLanguageOption(ctx, rule);

  return true;
}

/**
 * The offset ranges of the `<textarea>`, `<title>`, `<style>`, and `<xmp>` elements: their text is no markup, so a tag or
 * an attribute inside it is no element of the page.
 *
 * @param {string} text The text of a page, without its comments.
 * @returns {Array<[number, number]>} Start and end of each element.
 */
function elementRanges(text) {
  return [...text.matchAll(TEXT_ELEMENTS)].map(match => [match.index, match.index + match[0].length]);
}

/**
 * The offset ranges of the text the tool does not edit as markup: the bodies of the `<script>` elements and the
 * `<textarea>`, `<title>`, `<style>`, and `<xmp>` elements.
 *
 * @param {string} text The text of a page, without its comments.
 * @returns {Array<[number, number]>} Start and end of each range.
 */
function textRanges(text) {
  return [...scanScripts(text).map(script => [script.bodyStart, script.bodyStart + script.body.length]),
    ...elementRanges(text)];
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
 * Whether an address with no version names a file that the installed package decides: a path below `node_modules`, or
 * an npm CDN address that serves the latest release. A vendored copy or a server path does not follow the package.
 *
 * @param {string} url The `src` value.
 * @returns {boolean} `true` for an address that follows the installed version.
 */
function followsPackage(url) {
  return /(?:^|\/)node_modules\//.test(url) || NPM_HOST.test(url);
}

/**
 * Replace text in a part by offsets and store the result, so the page reads as it will print.
 *
 * @param {import('../../../src/types.mjs').Ctx} ctx The transform context of a `template` part.
 * @param {Array<{at: number, length: number, text: string}>} edits Non-overlapping replacements.
 * @returns {void}
 */
function applyEdits(ctx, edits) {
  let output = ctx.root.content;

  for (const edit of [...edits].sort((a, b) => b.at - a.at)) {
    output = output.slice(0, edit.at) + edit.text + output.slice(edit.at + edit.length);
  }

  ctx.root.content = output;
  ctx.markChanged();
}

/**
 * The `script` mode: the `src` of `<script>` elements of a page. An address that pins a version below 19 stays: the
 * file does not exist there. An address with no version changes only when it follows the installed package.
 *
 * @param {import('../../../src/types.mjs').Ctx} ctx The transform context of a `template` part.
 * @param {import('../../../src/types.mjs').Rule} rule The rule.
 * @returns {boolean} Whether the part was edited.
 */
function applyScript(ctx, rule) {
  const text = ctx.root.content;
  const needed = Number(rule.needsVersion.split('.')[0]);
  const may = mayRewrite(ctx, rule);
  const lineAt = createLineCounter(text);
  const blanked = blankHtmlComments(blankToolComments(text));
  const skipped = elementRanges(blanked);
  const edits = [];

  for (const script of scanScripts(blanked)) {
    const match = /(?<![\w-])src\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/.exec(script.attributes);

    if (!match || skipped.some(([start, end]) => script.index >= start && script.index < end)) {
      continue;
    }

    const value = match[1] ?? match[2] ?? match[3];
    const parts = URL_FILE.exec(value);

    if (!parts) {
      continue;
    }

    const major = majorOf(parts[2]);
    const allowed = parts[2] === undefined || major === null ? may && followsPackage(value)
      : (major >= needed && rewrites(rule) && ctx.facts.has(`joint:${rule.joint}`));

    if (!allowed) {
      continue;
    }

    const valueStart = script.index + '<script'.length + match.index + match[0].length - value.length
      - (match[3] === undefined ? 1 : 0);

    edits.push({ at: valueStart + parts[1].length, length: OLD.length, text: NEW, line: lineAt(valueStart), value });
  }

  if (edits.length === 0) {
    return false;
  }

  applyEdits(ctx, edits);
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
 * The `attribute` mode: the `language` attribute of a grid wrapper element (`<hot-table>`, `<HotTable>`) in an editable
 * template (a Vue `<template>` or an HTML page). A plain attribute and a bound one that holds one string literal are
 * changed. A binding to a name or an expression, a column element, and a template that is a part of a `.ts` file (an
 * Angular inline template, which no adapter prints) are only reported.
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
  const blanked = blankHtmlComments(blankToolComments(text));
  const ranges = textRanges(blanked);
  const lineAt = createLineCounter(text);
  const edits = [];

  for (const site of templateOptionSites(blanked, ['language'])) {
    if (site.valueStart === null || !GRID_TAG.test(site.tag)
      || ranges.some(([start, end]) => site.valueStart >= start && site.valueStart < end)) {
      continue;
    }

    const bound = BOUND_NAME.test(site.attribute);
    const literal = /^(\s*)(['"`])sr-sp\2(\s*)$/i.exec(site.value);
    const plain = /^sr-sp$/i.test(site.value);

    if (bound ? literal !== null : plain) {
      edits.push({
        at: site.valueStart + (bound ? literal[1].length + 1 : 0),
        length: OLD.length,
        text: NEW,
        line: lineAt(site.valueStart),
      });
    }
  }

  if (edits.length === 0) {
    return false;
  }

  applyEdits(ctx, edits);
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
 * Whether a string or a name sits where a locale goes and no Handsontable language: an argument of an `Intl` call, of
 * `toLocaleString()` and its relatives, or the value of a `locale` property.
 *
 * @param {object} path NodePath of a string literal or a template element.
 * @returns {boolean} `true` for a locale.
 */
function isLocaleContext(path) {
  let current = path.parent;

  while (current && ['ArrayExpression', 'TSAsExpression', 'TSNonNullExpression', 'ParenthesizedExpression',
    'TemplateLiteral'].includes(current.node.type)) {
    current = current.parent;
  }

  const node = current?.node;

  if (!node) {
    return false;
  }

  if (['CallExpression', 'NewExpression', 'OptionalCallExpression'].includes(node.type)) {
    const callee = node.callee;

    return ['MemberExpression', 'OptionalMemberExpression'].includes(callee.type)
      && ((callee.object.type === 'Identifier' && callee.object.name === 'Intl')
        || (callee.property.type === 'Identifier' && LOCALE_METHODS.has(callee.property.name)));
  }

  if (node.type === 'ObjectProperty' && !node.computed) {
    const key = node.key.type === 'Identifier' ? node.key.name : node.key.value;

    return key === 'locale' || key === 'locales';
  }

  return false;
}

/**
 * The names a file binds from an import or a `require()` of something other than an `sr-SP` file, under the local name
 * `srSP` or any other: a default import of the renamed file keeps its local name `srSP`, and that is no use of the old
 * dictionary.
 *
 * @param {object} j The jscodeshift API.
 * @param {object} root The parsed Collection.
 * @returns {Set<string>} The local names.
 */
function boundLocals(j, root) {
  const names = new Set();

  root.find(j.ImportDeclaration).forEach((path) => {
    if (PATH_MENTION.test(String(path.node.source.value))) {
      return;
    }

    for (const specifier of path.node.specifiers) {
      const imported = specifier.type === 'ImportSpecifier' ? (specifier.imported.name ?? specifier.imported.value)
        : 'default';

      if (imported !== 'srSP') {
        names.add(specifier.local.name);
      }
    }
  });

  root.find(j.VariableDeclarator).forEach((path) => {
    const init = path.node.init?.type === 'AwaitExpression' ? path.node.init.argument : path.node.init;
    const loads = init?.type === 'CallExpression' && (init.callee.type === 'Import'
      || (init.callee.type === 'Identifier' && init.callee.name === 'require'));
    const source = loads ? stringValue(init.arguments[0]) : null;

    if (source !== null && !PATH_MENTION.test(source)) {
      if (path.node.id.type === 'Identifier') {
        names.add(path.node.id.name);
      } else if (path.node.id.type === 'ObjectPattern') {
        path.node.id.properties.forEach(property => property.value?.type === 'Identifier'
          && names.add(property.value.name));
      }
    }
  });

  return names;
}

/**
 * The uses of `sr-SP` that stay in a `js` part: a string that is the code or the path of a published language file,
 * and the name `srSP`, except a locale (`Intl`, `toLocaleString()`, the `locale` option) and the local name of an
 * import of the renamed file.
 *
 * @param {object} part A `js` part.
 * @returns {Array<{line: number, what: string}>} The mentions.
 */
function jsMentions(part) {
  const { j, root } = part;
  const locals = boundLocals(j, root);
  const found = [];
  const lineOf = node => (node.loc?.start.line ?? 1) + part.lineOffset;

  root.find(j.Node).forEach((path) => {
    const { node } = path;
    let text = null;

    if (node.type === 'StringLiteral' || (node.type === 'Literal' && typeof node.value === 'string')) {
      text = node.value;
    } else if (node.type === 'TemplateElement') {
      text = node.value.cooked;
    }

    if (text !== null) {
      if ((STRING_MENTION.test(text) || PATH_MENTION.test(text)) && !isLocaleContext(path)) {
        found.push({ line: lineOf(node), what: `the string "${text.trim()}"` });
      }

      return;
    }

    if (node.type === 'Identifier' && node.name === 'srSP') {
      const parent = path.parent?.node;
      const asProperty = parent && (((parent.type === 'MemberExpression' || parent.type === 'OptionalMemberExpression')
        && parent.property === node && !parent.computed)
        || (parent.type === 'ObjectProperty' && parent.key === node && !parent.shorthand)
        || (parent.type === 'ImportSpecifier' && parent.imported === node));

      if (asProperty || !locals.has('srSP')) {
        found.push({ line: lineOf(node), what: 'the name srSP' });
      }
    }
  });

  return found;
}

/**
 * The uses of `sr-SP` that stay in a template or a page: a wrapper element that names the code in any attribute, an
 * attribute of a `<script>` element, and the text of an inline `<script>` (read as text, never as code).
 *
 * @param {string} text The text of the template part.
 * @param {number} lineOffset The zero-based line the part starts on.
 * @returns {Array<{line: number, what: string, kind: 'script'|'attribute'|'body'}>} The mentions.
 */
function templateMentions(text, lineOffset) {
  const blanked = blankHtmlComments(blankToolComments(text));
  const lineAt = createLineCounter(text);
  const found = [];
  const scripts = scanScripts(blanked);
  const ranges = elementRanges(blanked);
  const inside = index => ranges.some(([start, end]) => index >= start && index < end);

  for (const script of scripts) {
    if (inside(script.index)) {
      continue;
    }

    if (/sr-SP/i.test(script.attributes)) {
      found.push({ line: lineAt(script.index) + lineOffset, kind: 'script', what: 'a <script> attribute' });
    }

    let body = script.body;

    for (const pattern of LOCALE_TEXT) {
      body = body.replace(pattern, match => ' '.repeat(match.length));
    }

    const at = body.search(/sr-SP|srSP/i);

    if (at !== -1) {
      found.push({
        line: lineAt(script.bodyStart + at) + lineOffset,
        kind: 'body',
        what: 'an inline <script>, which the tool does not read as code',
      });
    }
  }

  for (const tag of wrapperTags(blanked)) {
    if (!inside(tag.index) && /sr-SP/i.test(tag.text)) {
      found.push({
        line: lineAt(tag.index + tag.text.search(/sr-SP/i)) + lineOffset,
        kind: 'attribute',
        what: `a <${tag.tag}> element`,
      });
    }
  }

  return found;
}

/**
 * Every use of `sr-SP` that a text still holds, by the parts the adapter of the file gives it.
 *
 * @param {string} text The text of a file.
 * @param {string} filePath The project-relative path.
 * @returns {Array<{line: number, what: string, kind?: string}>} The mentions, in order of their lines.
 * @throws {Error} When the file cannot be parsed.
 */
function mentionsIn(text, filePath) {
  const adapter = adapterFor(filePath);

  if (!adapter || !['js', 'vue', 'template'].includes(adapter.fileKind)) {
    return [];
  }

  const found = [];

  for (const part of adapter.parse(text, filePath).parts) {
    if (part.fileKind === 'js') {
      found.push(...jsMentions(part));
    } else if (part.fileKind === 'template') {
      found.push(...templateMentions(part.source, part.lineOffset));
    }
  }

  return found.sort((a, b) => a.line - b.line);
}

/**
 * Decide, before any file is edited, whether the run can move every use of the `sr-SP` language code: the registration
 * (the language file, the `srSP` dictionary) and the selection (`language`) are not aliases at run time, so a project
 * with one moved and the other not shows English. Every file that mentions `sr-SP`, `srSP`, or a path of a published
 * language file is rewritten in memory with the selected rules. The run rewrites when no file is left with a mention,
 * every project that has a mention has Handsontable 19.0 once the run is done, and no such file was skipped or failed.
 * With `--only`, the modes that are not selected leave their mentions behind, which blocks the run too.
 *
 * @param {object} env What the runner gives.
 * @param {string[]} env.files The project files of the run.
 * @param {(file: string) => Promise<{text: string, usable: boolean, reason: string|null}>} env.read The text of a file,
 * and why the run would not analyze it.
 * @param {(file: string, text: string) => Promise<{output: string, entries: object[]}>} env.simulate The rewrite of a
 * file with the selected rules, in memory.
 * @param {(file: string) => boolean} env.reaches Whether the project of a file has the version.
 * @returns {Promise<{apply: boolean, blockers: string[]}>} The verdict, and the first spots that block it.
 */
async function scan({ files, read, simulate, reaches }) {
  const blockers = [];

  for (const file of files) {
    const raw = await read(file);

    if (!MENTION_PRECHECK.test(raw.text)) {
      continue;
    }

    if (!raw.usable) {
      blockers.push(`${file} mentions sr-SP and ${raw.reason}`);
    } else if (!reaches(file)) {
      blockers.push(`${file} mentions sr-SP, and its project does not have Handsontable 19.0 once this run is done`);
    } else {
      try {
        const { output, entries } = await simulate(file, raw.text);
        const failure = entries.find(entry => entry.ruleId === 'parse-error' || entry.ruleId === 'transform-error');
        const [spot] = failure ? [] : mentionsIn(output, file);

        if (failure) {
          blockers.push(`${file} mentions sr-SP and could not be rewritten: ${failure.message}`);
        } else if (spot) {
          blockers.push(`${file}:${spot.line} has ${spot.what}, which the tool cannot move`);
        }
      } catch (error) {
        blockers.push(`${file} mentions sr-SP and could not be read: ${error.message}`);
      }
    }
  }

  return { apply: blockers.length === 0, blockers };
}

/**
 * Report the uses of `sr-SP` that the old matchers do not find, in a part the rule did not rewrite: each is a spot the
 * tool cannot move, and one of them keeps every other use where it is.
 *
 * @param {import('../../../src/types.mjs').Ctx} ctx The transform context.
 * @param {import('../../../src/types.mjs').Rule} rule The rule.
 * @param {Set<number>} reported The lines the old matchers reported already.
 * @returns {void}
 */
function reportMentions(ctx, rule, reported) {
  const text = ctx.fileKind === 'js' ? null : ctx.root.content;
  let spots;

  try {
    spots = ctx.fileKind === 'js' ? jsMentions(ctx) : templateMentions(text, 0);
  } catch {
    return;
  }

  const wanted = { code: ['js'], script: ['script', 'body'], attribute: ['attribute'] }[rule.mode];

  for (const spot of spots) {
    const line = spot.line - (ctx.fileKind === 'js' ? ctx.lineOffset : 0);

    if ((ctx.fileKind === 'js' || wanted.includes(spot.kind)) && !reported.has(line)) {
      reported.add(line);
      ctx.report({
        ruleId: rule.id,
        severity: 'manual',
        line,
        message: spot.kind === 'body'
          ? 'Replace the sr-SP language code with sr-Latn-RS in this inline script by hand. The tool does not read the '
            + 'JavaScript inside an HTML page, so it moved no sr-SP use of this run: the registration and the '
            + `selection are not aliases, and a half-moved project falls back to English. ${rule.message}`
          : rule.message,
      });
    }
  }
}

/**
 * The three `19.0.0/sr-sp-language-*` rules, picked by `mode`. Handsontable 19.0 deprecates the `sr-SP` language code
 * and ships the same dictionary as `sr-Latn-RS`. The registration and the selection are not aliases at run time, so the
 * rules move every use in the run together or none (see `scan()`):
 *
 * - `code` (`js`): the language file in an import, a re-export, `require()`, and `import()`, the `srSP` dictionary of
 *   the language index modules, and `language: 'sr-SP'` in a grid option object or on a grid wrapper element.
 * - `script` (`template`): the `src` of a `<script>` element that loads the language file.
 * - `attribute` (`template`): the `language` attribute of a grid wrapper element.
 *
 * `Intl.*('sr-SP')`, `toLocaleString('sr-SP')`, and the `locale` option are never read: they name a locale, not a
 * Handsontable language code. Every other string that is `sr-SP` or the path of a published language file, and the name
 * `srSP`, is a use the tool cannot move: it is reported, and it stops the rewrite of the whole run.
 *
 * @type {{fileKinds: string[], scan: Function, apply: Function}}
 */
export default {
  fileKinds: ['js', 'template'],
  scan,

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

    if (modes[rule.mode] !== ctx.fileKind || !MENTION_PRECHECK.test(ctx.source)) {
      return;
    }

    const reported = new Set();
    const recording = Object.create(ctx, {
      report: {
        value: (entry) => {
          if (entry.severity !== 'changed') {
            [entry.line, ...(entry.lines ?? [])].forEach(line => reported.add(line));
          }

          ctx.report(entry);
        },
      },
    });
    const rewriters = { code: applyCode, script: applyScript, attribute: applyAttribute };
    const rewrote = rewriters[rule.mode](recording, rule);

    reportMatches(recording, reportRuleOf(rule, rewrote), {
      text: ctx.fileKind === 'template' ? ctx.root.content : undefined,
    });

    // After a rewrite too: a use that stays is a half-moved project, and the run found none before it edited (`scan()`).
    reportMentions(ctx, rule, reported);
  },
};
