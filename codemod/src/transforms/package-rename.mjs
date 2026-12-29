import { stringValue } from '../lib/ast.mjs';
import { findDynamicImports, findImports, findReExports, findRequires } from '../lib/imports.mjs';
import { templateRaw } from '../lib/literals.mjs';
import { escapeRegExp } from '../lib/regexp.mjs';
import { reportInstead, rewrites } from '../lib/safety.mjs';
import { replaceStringLiteral } from '../lib/string-literal.mjs';
import { blankHtmlComments, blankToolComments } from '../lib/tool-comments.mjs';
import { problemsOf } from '../lib/validate.mjs';

/**
 * At-rules that load another stylesheet by its module name.
 */
const LOADING_AT_RULES = /^(?:import|use|forward|require|reference|plugin|config)$/i;

/**
 * Check the shape of a rule.
 *
 * @param {import('../types.mjs').Rule} rule A `packageRename` rule.
 */
function assertRule(rule) {
  const pairs = Object.entries(rule.packages);

  if (pairs.length === 0 || pairs.some(([from, to]) => typeof to !== 'string' || to === '' || to === from)) {
    throw new Error(`Rule ${rule.id} needs a "packages" map of old package name to new package name.`);
  }
}

/**
 * The patterns of one renamed package.
 *
 * @typedef {object} Renamed
 * @property {string} from The old name.
 * @property {string} to The new name.
 * @property {RegExp} specifier A whole module specifier of the package: its name or a path in it, also after `~` or a
 * path that ends in `node_modules/`.
 * @property {RegExp} parameter The same inside the parameters of an at-rule, where a quote or a parenthesis stands
 * before it.
 * @property {RegExp} mention See `mentionOf()`.
 * @property {RegExp} address The name in front of a path or a version, which a sentence about the package does not hold.
 */

/**
 * The pattern of a package name as a word of its own. A package of another scope (`@acme/handsontable-pro`) is another
 * package.
 *
 * @param {string} name The package name.
 * @returns {RegExp} The pattern.
 */
export function mentionOf(name) {
  return new RegExp(`(?<![\\w.@-])(?<!@[\\w.-]+/)${escapeRegExp(name)}(?![\\w-])`);
}

/**
 * Build the patterns of a rule for the packages that a text names.
 *
 * @param {import('../types.mjs').Rule} rule A `packageRename` rule.
 * @param {string} source The text of the part.
 * @returns {Renamed[]} The packages the text names.
 */
function packagesIn(rule, source) {
  return Object.entries(rule.packages).filter(([from]) => source.includes(from)).map(([from, to]) => {
    const name = escapeRegExp(from);

    return {
      from,
      to,
      specifier: new RegExp(`^(~|(?:[^:]*/)?node_modules/)?${name}(?=/|$)`),
      parameter: new RegExp(`(["'(\\s](?:~|(?:[^"'()\\s:]*/)?node_modules/)?)${name}(?=[/"')\\s])`, 'g'),
      mention: mentionOf(from),
      address: new RegExp(`${mentionOf(from).source}(?=/\\w|@\\d)`),
    };
  });
}

/**
 * The new spelling of a module specifier.
 *
 * @param {import('../types.mjs').Rule} rule A `packageRename` rule.
 * @param {string} specifier The module name or path as written.
 * @returns {string|null} The new one, or `null` when it is not in a package of the rule.
 */
export function renameSpecifier(rule, specifier) {
  const item = packagesIn(rule, specifier).find(candidate => candidate.specifier.test(specifier));

  return item ? specifier.replace(item.specifier, `$1${item.to}`) : null;
}

/**
 * The paths of the string literals that name a module in a script: imports, re-exports, `require()`, `import()`,
 * `import x = require()`, and TypeScript import types.
 *
 * @param {import('../types.mjs').Ctx} ctx Context of a `js` part.
 * @param {(value: string) => boolean} matches Whether a specifier counts.
 * @returns {object[]} NodePaths of the literals.
 */
function specifiersOf({ j, root }, matches) {
  const argumentOf = (path) => {
    if (path.node.type === 'ImportExpression') {
      return path.get('source');
    }

    if (path.node.type === 'TSImportType') {
      return path.node.argument.type === 'TSLiteralType' ? path.get('argument', 'literal') : path.get('argument');
    }

    return path.get('arguments', 0);
  };
  const equals = root.find(j.TSImportEqualsDeclaration)
    .filter(({ node }) => node.moduleReference?.type === 'TSExternalModuleReference'
      && matches(stringValue(node.moduleReference.expression) ?? ''))
    .paths();

  return [
    ...findImports(j, root, matches).map(path => path.get('source')),
    ...findReExports(j, root, matches).map(path => path.get('source')),
    ...findRequires(j, root, matches).map(argumentOf),
    ...findDynamicImports(j, root, matches).map(argumentOf),
    ...equals.map(path => path.get('moduleReference', 'expression')),
  ];
}

/**
 * Report a string that names an old package in a place the rule does not know.
 *
 * @param {import('../types.mjs').Ctx} ctx The transform context.
 * @param {import('../types.mjs').Rule} rule The rule.
 * @param {number|undefined} line One-based line in the part.
 * @param {Renamed} item The package.
 * @param {object} [extra] More fields of the entry.
 * @returns {void}
 */
function reportMention(ctx, rule, line, item, extra = {}) {
  ctx.report({
    ruleId: rule.id,
    severity: 'manual',
    line,
    message: `Replace ${item.from} with ${item.to} in this string by hand, when it names the package. The tool renames `
      + 'only the module names of imports, and it cannot tell what this string does.'
      + `${ctx.endsAt ? ` When the string holds a version too, use ${ctx.endsAt}.` : ''}`,
    ...extra,
  });
}

/**
 * Rename the packages in a script.
 *
 * @param {import('../types.mjs').Ctx} ctx Context of a `js` part.
 * @param {import('../types.mjs').Rule} rule The rule.
 * @param {Renamed[]} packages The packages the part names.
 * @returns {void}
 */
function renameInScript(ctx, rule, packages) {
  const { j, root } = ctx;
  const itemOf = value => packages.find(item => item.specifier.test(value));
  const handled = new Set();

  specifiersOf(ctx, value => itemOf(value) !== undefined).forEach((path) => {
    const before = stringValue(path.node);
    const item = itemOf(before);
    const after = before.replace(item.specifier, `$1${item.to}`);
    const line = path.node.loc?.start?.line;

    handled.add(path.node);

    if (!rewrites(rule)) {
      reportInstead(ctx, rule, line, `Import from '${after}' instead of '${before}'.`);

      return;
    }

    if (path.node.type === 'TemplateLiteral') {
      path.node.quasis[0].value = { raw: after, cooked: after };
    } else {
      replaceStringLiteral(j, path, text => text.replace(before, after));
    }

    ctx.markChanged();
    ctx.report({
      ruleId: rule.id, severity: 'changed', line, message: `Replaced '${before}' with '${after}' in an import.`,
    });
  });

  // A sentence can name the package, so in a string with a space only a path or a version counts.
  const visit = (node, value) => {
    const item = handled.has(node) ? undefined
      : packages.find(({ mention, address }) => (/\s/.test(value) ? address : mention).test(value));

    if (item) {
      reportMention(ctx, rule, node.loc?.start?.line, item);
    }
  };

  root.find(j.Literal).filter(({ node }) => typeof node.value === 'string')
    .forEach(({ node }) => visit(node, node.value));
  root.find(j.TemplateElement).filter(({ parent }) => !handled.has(parent.node))
    .forEach(({ node }) => visit(node, templateRaw(node) ?? ''));
  root.find(j.RegExpLiteral).forEach(({ node }) => visit(node, node.pattern));

  // A reference directive is a comment, so the tree holds no string for it.
  for (const { 1: name, index } of ctx.source.matchAll(/^[ \t]*\/\/\/[ \t]*<reference\s+types=["']([^"']+)["']/gm)) {
    const item = itemOf(name);

    if (item) {
      reportMention(ctx, rule, ctx.source.slice(0, index).split('\n').length, item, { todo: false });
    }
  }
}

/**
 * Rename the packages in a stylesheet.
 *
 * @param {import('../types.mjs').Ctx} ctx Context of a `css` part.
 * @param {import('../types.mjs').Rule} rule The rule.
 * @param {Renamed[]} packages The packages the part names.
 * @returns {void}
 */
function renameInStylesheet(ctx, rule, packages) {
  ctx.root.walkAtRules((node) => {
    const line = node.source?.start?.line;

    packages.forEach((item) => {
      const { params } = node;
      // The parameters start right after a space that the node does not hold.
      const isModule = LOADING_AT_RULES.test(node.name) && ` ${params}`.search(item.parameter) !== -1;

      if (!isModule) {
        if (item.mention.test(params)) {
          reportMention(ctx, rule, line, item);
        }

        return;
      }

      const instruction = `Replace ${item.from} with ${item.to} in this @${node.name}.`;

      if (!rewrites(rule)) {
        reportInstead(ctx, rule, line, instruction);
      } else if (ctx.css.replaceInAtRule(node, item.parameter, `$1${item.to}`) === true) {
        ctx.markChanged();
        ctx.report({
          ruleId: rule.id,
          severity: 'changed',
          line,
          message: `Replaced ${item.from} with ${item.to} in an @${node.name}.`,
        });
      } else {
        ctx.report({
          ruleId: rule.id,
          severity: 'manual',
          line,
          message: `${instruction} The tool could not edit it.`,
        });
      }
    });
  });

  ctx.root.walkDecls((node) => {
    const item = packages.find(({ mention }) => mention.test(node.value));

    if (item) {
      reportMention(ctx, rule, node.source?.start?.line, item);
    }
  });
}

/**
 * Report the addresses of the old packages in a page or a template, which the tool never edits. No later migration names
 * the old package, so the entry says which version the run ends at.
 *
 * @param {import('../types.mjs').Ctx} ctx Context of a `template` part.
 * @param {import('../types.mjs').Rule} rule The rule.
 * @param {Renamed[]} packages The packages the part names.
 * @returns {void}
 */
function reportInTemplate(ctx, rule, packages) {
  const text = blankHtmlComments(blankToolComments(ctx.source));

  packages.forEach((item) => {
    for (const { index } of text.matchAll(new RegExp(`${item.mention.source}(?=[/@"'])`, 'g'))) {
      ctx.report({
        ruleId: rule.id,
        severity: 'manual',
        line: text.slice(0, index).split('\n').length,
        message: `Replace ${item.from} with ${item.to} here by hand${ctx.endsAt ? `, at version ${ctx.endsAt}` : ''}. `
          + `${item.from} gets no new versions.`,
      });
    }
  });
}

/**
 * Renames a package in the module names of scripts and stylesheets (`handsontable-pro` to `handsontable`).
 *
 * A rule has `packages`, a map of old package name to new one. The name matches alone or in front of a path
 * (`handsontable-pro/dist/handsontable.full.css`), also after `~` or `node_modules/`. The kind runs before every other
 * one, because the matchers of all the others know only the current names: a file that still imports the old package is
 * no Handsontable file to them. A string that names the package anywhere else (a bundler alias, `jest.mock()`,
 * `declare module`, a CDN URL, a regular expression) is reported, unless it is text with spaces that holds no path or
 * version, and so is every address in a page or a template. `package.json` is the work of
 * the `rename` map of a `dependency` rule.
 *
 * @type {import('../types.mjs').Transform}
 */
const packageRename = {
  kinds: ['packageRename'],
  fileKinds: ['js', 'css', 'template'],

  /**
   * @param {import('../types.mjs').Rule} rule A `packageRename` rule.
   * @returns {string[]} The problems of the rule.
   */
  validate(rule) {
    return problemsOf(() => assertRule(rule));
  },

  /**
   * @param {import('../types.mjs').Ctx} ctx Context of a `js`, `css`, or `template` part.
   * @param {import('../types.mjs').Rule[]} rules `packageRename` rules.
   * @returns {void}
   */
  apply(ctx, rules) {
    rules.forEach((rule) => {
      const packages = packagesIn(rule, ctx.source);

      if (packages.length === 0) {
        return;
      }

      if (ctx.fileKind === 'js') {
        renameInScript(ctx, rule, packages);
      } else if (ctx.fileKind === 'css') {
        renameInStylesheet(ctx, rule, packages);
      } else {
        reportInTemplate(ctx, rule, packages);
      }
    });
  },
};

export default packageRename;
