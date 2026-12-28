import { attributeName, findOf, propertyName } from '../lib/ast.mjs';
import {
  judgeScopes, queriesOfPackage, queriesOfRc, scopesOfPackage, scopesOfRc,
} from '../lib/browserslist.mjs';
import {
  aliasRange, isRemoteSource, isSourceSpec, parseCatalogSpec, planRange, rangeAdmits,
} from '../lib/dependency-range.mjs';
import { addFact, dirOf, factSite, hasFactFor } from '../lib/facts.mjs';
import { memberPosition, scanJson } from '../lib/json-edit.mjs';
import { redact } from '../lib/redact.mjs';
import { rewrites } from '../lib/safety.mjs';
import { problemsOf } from '../lib/validate.mjs';
import { BELOW_FROM_RULE_ID, SKIPPED_RULE_ID } from '../report.mjs';
import {
  CORE_PACKAGES, hasOwnWrapperNumbers, isBeforeSharedNumbers, lineBelowFrom, minimumOfRange, oldestLineOfWrapper,
} from '../versions.mjs';
import { registersAllModules } from './detect.mjs';
import { mentionOf } from './package-rename.mjs';

/**
 * A path that names a test, a mock, or a story.
 */
const TEST_FILE = new RegExp('(?:^|/)(?:__tests__|__mocks__|tests?|specs?|e2e|cypress|stories)/'
  + '|\\.(?:test|spec|cy|e2e|stories)\\.[^/]+$'
  + '|(?:^|/)(?:tests?|specs?|setup-?tests?|(?:jest|vitest)\\.setup)\\.[^/]+$', 'i');

/**
 * The `package.json` sections that declare dependencies.
 */
const SECTIONS = ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'];

/**
 * Sections a new dependency may go to, in order of preference.
 */
const ADD_SECTIONS = ['dependencies', 'devDependencies'];

/**
 * Cheap test for the phase 1 scan: the names every run looks for. `scanPrecheck()` adds the modules that the facts of
 * the rules in the plan import, so a file that imports `moment` without ever naming Handsontable is still parsed,
 * and a module only one migration asks about (`core-js`) makes the scan parse more files only when that migration
 * runs.
 */
const SCAN_PRECHECK = /handsontable|hyperformula|numbro|moment|dompurify|pikaday/i;
const prechecks = new WeakMap();

/**
 * The phase 1 precheck for the `dependency` rules of a plan.
 *
 * @param {import('../types.mjs').Rule[]} rules The rules of the step.
 * @returns {RegExp} `SCAN_PRECHECK`, plus every module a fact of the rules imports that it does not name.
 */
function scanPrecheck(rules) {
  if (!prechecks.has(rules)) {
    const imports = rules.flatMap(rule => (rule.facts ?? []).flatMap(fact => [].concat(fact.when?.import ?? [])));
    const modules = [...new Set(imports)]
      .filter(name => typeof name === 'string' && !SCAN_PRECHECK.test(name))
      .map(name => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));

    prechecks.set(rules, modules.length === 0
      ? SCAN_PRECHECK : new RegExp(`${SCAN_PRECHECK.source}|${modules.join('|')}`, 'i'));
  }

  return prechecks.get(rules);
}

/**
 * An `npm:` alias spec: `npm:handsontable@^17.0.0` names the package and its range.
 */
const NPM_ALIAS = /^npm:((?:@[\w.-]+\/)?[\w.-]+)@(.+)$/;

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
 * Tell whether an import path names a module or a file inside it.
 *
 * @param {unknown} path The path from an import, `require()`, or `import()`.
 * @param {string} name Module name, for example `numbro`.
 * @returns {boolean} `true` for `numbro` and `numbro/languages/de-DE`, not for `numbro-extra`.
 */
function isModulePath(path, name) {
  return typeof path === 'string' && (path === name || path.startsWith(`${name}/`));
}

/**
 * Tell whether a js file imports a module, by `import`, `export ... from`, `require()`, `import()`, or
 * `import x = require()`.
 *
 * @param {object} j The jscodeshift API.
 * @param {object} root The parsed file, a jscodeshift Collection.
 * @param {string} name Module name.
 * @param {(type: object) => object} [find] Finds the paths of a node type (see `findOf()`).
 * @returns {object|null} The first such statement in source order, or `null` when none names the module.
 */
function firstImport(j, root, name, find = type => root.find(type)) {
  const isRequire = callee => (callee.type === 'Identifier' && callee.name === 'require') || callee.type === 'Import';
  const found = [];
  const collect = (type, test) => Boolean(type) && find(type).forEach((path) => {
    if (test(path.node)) {
      found.push(path.node);
    }
  });

  [j.ImportDeclaration, j.ExportNamedDeclaration, j.ExportAllDeclaration, j.ImportExpression]
    .forEach(type => collect(type, node => isModulePath(node.source?.value, name)));
  collect(j.CallExpression, node => isRequire(node.callee) && isModulePath(node.arguments[0]?.value, name));
  collect(j.TSImportEqualsDeclaration, node => isModulePath(node.moduleReference?.expression?.value, name));

  return earliest(found);
}

/**
 * The node that comes first in the source.
 *
 * @param {object[]} nodes AST nodes.
 * @returns {object|null} The node with the lowest start offset, or `null` for an empty list.
 */
function earliest(nodes) {
  return nodes.reduce((first, node) => (first === null || (node.start ?? Infinity) < (first.start ?? Infinity)
    ? node : first), null);
}

/**
 * Name of an object property key or JSX attribute name, or `null` for a computed key.
 *
 * @param {object} node An `ObjectProperty`, `Property`, or `JSXAttribute` node.
 * @returns {string|null} The name.
 */
function keyName(node) {
  return node.type === 'JSXAttribute' ? attributeName(node) : propertyName(node);
}

/**
 * Tell whether an object expression has a key.
 *
 * @param {object|undefined} node A node that may be an `ObjectExpression`.
 * @param {string} key Key name.
 * @returns {boolean} `true` when the node is an object with that key.
 */
function objectHasKey(node, key) {
  return node?.type === 'ObjectExpression'
    && node.properties.some(property => keyName(property) === key);
}

/**
 * Tell whether a js file sets a property, as an object property or a JSX attribute.
 *
 * @param {object} j The jscodeshift API.
 * @param {object} root The parsed file, a jscodeshift Collection.
 * @param {string} name Property name.
 * @param {string} [withKey] When set, the value must be an object that has this key.
 * @param {(type: object) => object} [find] Finds the paths of a node type (see `findOf()`).
 * @returns {object|null} The first such property or attribute in source order, or `null` when there is none.
 */
function firstProperty(j, root, name, withKey, find = type => root.find(type)) {
  const valueOf = node => (node.type === 'JSXAttribute' ? node.value?.expression : node.value);
  const found = [];

  [j.ObjectProperty, j.Property, j.JSXAttribute].filter(Boolean).forEach(type => find(type).forEach((path) => {
    if (keyName(path.node) === name && (withKey === undefined || objectHasKey(valueOf(path.node), withKey))) {
      found.push(path.node);
    }
  }));

  return earliest(found);
}

/**
 * Test one `when` condition of a fact rule against a parsed js file. Pure: it reads the tree and nothing else.
 *
 * - `{ "import": "name" }`: the file imports the module `name` or a file inside it (`name/...`), through
 *   `import`, `export ... from`, `require()`, `import()`, or `import x = require()`.
 * - `{ "property": "name" }`: the file sets an object property or JSX attribute called `name`.
 *   `{ "property": "name", "withKey": "key" }` also needs its value to be an object literal with that key.
 *
 * A condition with neither field never matches.
 *
 * @param {object} j The jscodeshift API bound to the file's parser.
 * @param {object} root The parsed file, a jscodeshift Collection.
 * @param {object} when The condition: `{ import }` or `{ property, withKey }`, all fields optional strings.
 * @returns {boolean} `true` when the file matches.
 */
export function matchesWhen(j, root, when) {
  return findWhen(j, root, when) !== null;
}

/**
 * Find the first match of one `when` condition, as `matchesWhen` reads it.
 *
 * @param {object} j The jscodeshift API bound to the file's parser.
 * @param {object} root The parsed file, a jscodeshift Collection.
 * @param {object} when The condition: `{ import }` or `{ property, withKey }`.
 * @param {(type: object) => object} [find] Finds the paths of a node type (see `findOf()`).
 * @returns {{line: number|undefined}|null} The line of the first match (`undefined` for a node with no position),
 * or `null` when the file does not match.
 */
export function findWhen(j, root, when, find = undefined) {
  let node = null;

  if (typeof when?.import === 'string') {
    node = firstImport(j, root, when.import, find);
  } else if (typeof when?.property === 'string') {
    node = firstProperty(j, root, when.property, when.withKey, find);
  }

  return node === null ? null : { line: node.loc?.start?.line };
}

/**
 * Phase 1: evaluate the `facts` of every rule against one js part and record the ones that match. A `property`
 * condition counts only in a file that names Handsontable, because `formulas` and `engine` are common words.
 * `{ "registersAllModules": true }` needs the bindings of the file, so it is answered here and not by `findWhen()`. A test
 * or a story does not count, because the application never loads it.
 *
 * @param {import('../types.mjs').Ctx} ctx The transform context of a js part.
 * @param {import('../types.mjs').Rule[]} rules The module's rules for one version.
 * @returns {void}
 */
function collectFacts(ctx, rules) {
  const mentionsHandsontable = /handsontable/i.test(ctx.source);
  const dir = dirOf(ctx.filePath);
  const find = findOf(ctx);

  for (const rule of rules) {
    for (const fact of Array.isArray(rule.facts) ? rule.facts : []) {
      const needsMention = typeof fact.when?.property === 'string';

      if (ctx.facts.has(`${fact.name}@${dir}`) || (needsMention && !mentionsHandsontable)) {
        continue;
      }

      if (fact.when?.registersAllModules === true) {
        if (!TEST_FILE.test(ctx.filePath) && registersAllModules(ctx)) {
          addFact(ctx, fact.name);
        }

        continue;
      }

      const found = findWhen(ctx.j, ctx.root, fact.when, find);

      if (found) {
        addFact(ctx, fact.name, found.line);
      }
    }
  }
}

/**
 * List the names a `package.json` declares in one section.
 *
 * @param {object} manifest The parsed `package.json`.
 * @param {string} section Section name.
 * @returns {object} The section, or an empty object when it is missing or not an object.
 */
function sectionOf(manifest, section) {
  return isObject(manifest[section]) ? manifest[section] : {};
}

/**
 * Tell whether any dependency section declares a package.
 *
 * @param {object} manifest The parsed `package.json`.
 * @param {string} name Package name.
 * @returns {boolean} `true` when a section lists it.
 */
function declares(manifest, name) {
  return SECTIONS.some(section => name in sectionOf(manifest, section));
}

/**
 * Pad a partial version (`2`, `2.1`) to three numbers.
 *
 * @param {string|null} version The version text.
 * @returns {string|null} `MAJOR.MINOR.PATCH`, or `null` when there is no version.
 */
function fullVersion(version) {
  return version === null ? null : [...version.split('-')[0].split('.'), '0', '0'].slice(0, 3).join('.');
}

/**
 * Whether two ranges of one package can resolve to the same version: one admits the lowest version of the other.
 * `^3.4.0` and `^3.0.0` can, `>=2.0.0` and `^3.0.0` can, `^2.7.0` and `^3.0.0` cannot, and a spec that names no
 * version (`catalog:`, `workspace:*`) is not known to. The lowest version that a text reads out of an upper bound only
 * (`<3` gives 3) is not in its own range, so it does not count.
 *
 * @param {string} declared The range a `package.json` above declares.
 * @param {string} wanted The range the rule would add.
 * @returns {boolean} `true` when the two overlap.
 */
function compatible(declared, wanted) {
  const lowestDeclared = fullVersion(minimumOfRange(declared));
  const lowestWanted = fullVersion(minimumOfRange(wanted));

  return (lowestWanted !== null && rangeAdmits(declared, lowestWanted) === true)
    || (lowestDeclared !== null && rangeAdmits(declared, lowestDeclared) === true
      && rangeAdmits(wanted, lowestDeclared) === true);
}

/**
 * Whether every section that declares a package gives it a range that can resolve to a wanted one. A spec that names no
 * version (`catalog:`, `workspace:*`, a git URL) does not fit, because the tool cannot see what it installs.
 *
 * @param {object} manifest The parsed `package.json`.
 * @param {string} name Package name.
 * @param {string} wanted The wanted range.
 * @returns {boolean} `true` when no declared range falls short.
 */
function everyRangeFits(manifest, name, wanted) {
  return SECTIONS.filter(section => name in sectionOf(manifest, section)).every((section) => {
    const spec = String(sectionOf(manifest, section)[name]);

    return !isSourceSpec(spec) && compatible(aliasRange(spec) ?? spec, wanted);
  });
}

/**
 * The nearest `package.json` above this one that declares a package, with the range it gives.
 *
 * @param {import('../types.mjs').Ctx} ctx The transform context of the `package.json`.
 * @param {string} name Package name.
 * @returns {{file: string, range: string}|null} The file and the range, or `null` when no file above declares it.
 */
function declaredAbove(ctx, name) {
  for (const { file, manifest } of ctx.ancestors ?? []) {
    if (manifest === null) {
      continue;
    }

    const section = SECTIONS.find(candidate => name in sectionOf(manifest, candidate));

    if (section) {
      return { file, range: String(sectionOf(manifest, section)[name]) };
    }
  }

  return null;
}

/**
 * The hosts of an item, as a list. `handsontable-pro` counts as `handsontable`: a Pro range that the tool cannot raise
 * stays in the file under its old name, and the project needs the same packages. A Pro range below `--from` does not
 * count: the run leaves that package alone, so it must not get what a later version needs.
 *
 * @param {import('../types.mjs').Ctx} ctx The transform context of the `package.json`.
 * @param {string|string[]|undefined} names One name or several.
 * @returns {string[]} The names.
 */
function hostsOf(ctx, names) {
  const list = [names].flat().filter(Boolean);

  if (!list.includes('handsontable')) {
    return list;
  }

  const isLeftOver = SECTIONS.some((section) => {
    const range = sectionOf(ctx.root, section)['handsontable-pro'];

    return typeof range === 'string' && belowLineOf(ctx, section, 'handsontable', range) === null;
  });

  return isLeftOver ? [...list, 'handsontable-pro'] : list;
}

/**
 * Tell whether the `package.json` declares at least one package of a list.
 *
 * @param {import('../types.mjs').Ctx} ctx The transform context of the `package.json`.
 * @param {string|string[]|undefined} names One name or several. Absent means no condition.
 * @returns {boolean} `true` when no condition is set or one of the names is declared.
 */
function dependsOnAny(ctx, names) {
  const list = hostsOf(ctx, names);

  return list.length === 0 || list.some(name => declares(ctx.root, name));
}

/**
 * The range each `package.json` entry had before the run changed it, so a chain of migrations (17 to 18.0 to 18.1)
 * reports the net change once, from the range the user wrote.
 *
 * @type {WeakMap<object, Map<string, string>>}
 */
const writtenRanges = new WeakMap();

/**
 * Write a new range into a `package.json` entry. The text is edited by offset when the file has a `JsonDocument`,
 * so nothing outside the value changes. A scan that disagrees with the parsed file edits nothing.
 *
 * @param {import('../types.mjs').Ctx} ctx The transform context of the `package.json`.
 * @param {string} section Section name.
 * @param {string} name Package name.
 * @param {string} value The new range.
 * @returns {boolean} `true` when the range was written.
 */
function setRange(ctx, section, name, value) {
  if (ctx.json) {
    return ctx.json.setString(section, name, value);
  }

  ctx.root[section][name] = value;

  return true;
}

/**
 * The packages of one `package.json` that were left alone because their range is below `--from`, in the order the
 * run found them. Two migration steps that find the same package list it once.
 *
 * @type {WeakMap<object, Array<{name: string, range: string, line: string}>>}
 */
const belowFrom = new WeakMap();

/**
 * The line of a range that sits below `--from`, or `null` when it does not. The range of a wrapper with a numbering of
 * its own does not name a line the tool can run from, so the `handsontable` range that it is installed with gives the
 * line: the one of the same section first, and a peer range last. Below `--from 10.0` that range also decides whether the
 * wrapper is below at all, because until then the wrapper can belong to the line of `--from`.
 *
 * @param {import('../types.mjs').Ctx} ctx The transform context of the `package.json`.
 * @param {string} section The section that declares the package.
 * @param {string} name The package name.
 * @param {string} range Its range.
 * @returns {string|null} The line, or `null`.
 */
function belowLineOf(ctx, section, name, range) {
  const own = lineBelowFrom(range, ctx.fromText);

  if (own === null || !hasOwnWrapperNumbers(name, range)) {
    return own;
  }

  const core = [section, 'dependencies', 'devDependencies', ...SECTIONS]
    .flatMap(candidate => CORE_PACKAGES.map(item => sectionOf(ctx.root, candidate)[item]))
    .find(candidate => typeof candidate === 'string');
  const line = core === undefined ? null : lineBelowFrom(core, ctx.fromText);

  return isBeforeSharedNumbers(ctx.fromText) ? line : line ?? oldestLineOfWrapper(name, range);
}

/**
 * Report that a package declares a range below `--from`. The tool does not raise it: the steps that lead from that
 * version were not selected, so a raised range would claim a migration that did not happen. One entry per
 * `package.json` lists every such package, and a later step replaces it with the same, longer list.
 *
 * @param {import('../types.mjs').Ctx} ctx The transform context of the `package.json`.
 * @param {{name: string, range: string, line: string}} found The package, its range, and the line of the range.
 * @returns {void}
 */
function reportBelowFrom(ctx, found) {
  const list = belowFrom.get(ctx.root) ?? [];

  belowFrom.set(ctx.root, list);

  if (!list.some(item => item.name === found.name && item.range === found.range)) {
    list.push(found);
  }

  const lowest = list.map(item => item.line).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))[0];
  const declared = list.map(item => `${item.name} ${redact(item.range)}`).join(' and ');

  ctx.report({
    ruleId: BELOW_FROM_RULE_ID,
    severity: 'warning',
    mergeKey: 'below-from',
    message: `${ctx.filePath} declares ${declared}, which ${list.length === 1 ? 'is' : 'are'} below --from `
      + `${ctx.fromText}. It was not changed. Run the tool on that package with --from ${lowest}.`,
  });
}

/**
 * Report a peer range that sits below the target, and leave it alone. A peer range is the contract a package makes with
 * its consumers: raising it drops the older versions for every project that installs the package, and the code of the
 * package may still run on them. The tool does not know which versions the package supports, so the entry says how to
 * widen it and when to raise it.
 *
 * @param {import('../types.mjs').Ctx} ctx The transform context of the `package.json`.
 * @param {import('../types.mjs').Rule} rule The `dependency` rule that found the range.
 * @param {{name: string, original: string, value: string, mergeKey: string}} change The package, the range the user
 * wrote, the range a bump would write, and the merge key of the spot.
 * @returns {void}
 */
function reportPeerBelow(ctx, rule, { name, original, value, mergeKey }) {
  const [major] = (minimumOfRange(original) ?? '').split('.');
  const [targetMajor] = value.replace(/^\D*/, '').split('.');
  const widened = major && major !== targetMajor ? ` For example "${redact(original)} || ${value}".` : '';

  ctx.report({
    ruleId: rule.id,
    severity: 'manual',
    mergeKey,
    message: `${name} "${redact(original)}" in peerDependencies is below ${value}, and the tool left it. `
      + 'Raising a peer range drops the older versions for every consumer of this package, so widen it by hand '
      + `to cover the versions you still support, or set it to ${value} when you do not.${widened}`,
  });
}

/**
 * Report a dependency that takes its range from a pnpm catalog. The range lives in `pnpm-workspace.yaml`, so the
 * entry says to set it there: replacing the spec in `package.json` would take the package out of the catalog. The
 * tool edits neither file. When the workspace file is found and has an entry, the report names its current value. An
 * entry that already admits the target, sits above it, or is a source (a path, a link) gets no report.
 *
 * @param {import('../types.mjs').Ctx} ctx The transform context of the `package.json`.
 * @param {import('../types.mjs').Rule} rule A `dependency` rule with a `bump` map.
 * @param {object} found What was found.
 * @param {string} found.name The package name.
 * @param {string} found.section The `package.json` section that holds the spec.
 * @param {string} found.spec The spec as written (`catalog:` or `catalog:<name>`).
 * @param {string} found.target The target version.
 * @param {{name: string|null}} found.catalog The catalog the spec names, `null` for the default one.
 * @param {string} found.mergeKey Merge key of the spot.
 * @returns {void}
 */
function reportCatalog(ctx, rule, { name, section, spec, target, catalog, mergeKey }) {
  const place = catalog.name ? `catalogs.${catalog.name}` : 'catalog';
  const range = ctx.catalog?.catalogs.get(catalog.name ?? '')?.get(name);
  const file = ctx.catalog?.file ?? 'pnpm-workspace.yaml';
  const lead = `${name} "${redact(spec)}" in ${section} takes its range from the pnpm catalog.`;

  if (range && (['keep', 'skip'].includes(planRange(range, target).action) || rangeAdmits(range, target) === true)) {
    return;
  }

  ctx.report({
    ruleId: rule.id,
    severity: 'manual',
    mergeKey,
    message: range
      ? `${lead} The ${place} section of ${file} has "${redact(range)}". `
        + `Set it to ^${target} there, not in package.json.`
      : `${lead} Set it to ^${target} in the ${place} section of ${file}, not in package.json.`,
  });
}

/**
 * Raise the range of every listed package that the `package.json` declares, keeping the operator style. A compound
 * or open range that already allows the target version (`>=17.1.0 <19`, `*`) is left alone and not reported, and so
 * is a range that starts at or above it. A simple caret, tilde, or exact range below the target is raised even when
 * it admits the target (`^18.0.0` becomes `^18.1.0`). Two migration steps that touch the same entry produce one
 * report entry that states the net change.
 *
 * @param {import('../types.mjs').Ctx} ctx The transform context of the `package.json`.
 * @param {import('../types.mjs').Rule} rule A rule with a `bump` map of package name to target version.
 * @returns {void}
 */
function bump(ctx, rule) {
  const written = writtenRanges.get(ctx.root) ?? new Map();

  writtenRanges.set(ctx.root, written);

  for (const [name, target] of Object.entries(isObject(rule.bump) ? rule.bump : {})) {
    for (const section of SECTIONS) {
      const current = sectionOf(ctx.root, section)[name];

      if (typeof current !== 'string') {
        continue;
      }

      const key = `${section}:${name}`;
      const original = written.get(key) ?? current;
      const mergeKey = `range:${key}`;
      const catalog = parseCatalogSpec(current);

      if (catalog) {
        reportCatalog(ctx, rule, { name, section, spec: current, target, catalog, mergeKey });
        continue;
      }

      const plan = planRange(current, target);
      const line = plan.action === 'rewrite' || plan.action === 'manual'
        ? belowLineOf(ctx, section, name, current) : null;

      if (line) {
        reportBelowFrom(ctx, { name, range: current, line });
        continue;
      }

      if (plan.action === 'rewrite' && section === 'peerDependencies') {
        // A peer range that admits the target needs nothing: the consumers of the package can already install it.
        if (rangeAdmits(current, target) !== true) {
          reportPeerBelow(ctx, rule, { name, original: current, value: plan.value, mergeKey });
        }
      } else if (plan.action === 'rewrite' && !rewrites(rule)) {
        ctx.report({
          ruleId: rule.id,
          severity: 'manual',
          mergeKey,
          message: `Update ${name} in ${section} from "${redact(original)}" to "${plan.value}".`,
        });
      } else if (plan.action === 'rewrite' && !setRange(ctx, section, name, plan.value)) {
        ctx.report({
          ruleId: rule.id,
          severity: 'manual',
          mergeKey,
          message: `Could not edit ${name} in ${section} without reformatting package.json. `
            + `Set it from "${redact(original)}" to "${plan.value}" by hand.`,
        });
      } else if (plan.action === 'rewrite') {
        written.set(key, original);
        ctx.markChanged();
        ctx.report({
          ruleId: rule.id,
          severity: 'changed',
          mergeKey,
          message: `Updated ${name} in ${section} from "${redact(original)}" to "${plan.value}".`,
        });
      } else if (plan.action === 'manual') {
        ctx.report({
          ruleId: rule.id,
          severity: 'manual',
          mergeKey,
          message: `${name} "${redact(current)}" in ${section} ${plan.reason}. Set it to ^${target} by hand.`,
        });
      } else if (plan.action === 'skip' && isRemoteSource(current)) {
        ctx.report({
          ruleId: rule.id,
          severity: 'manual',
          mergeKey,
          message: `${name} "${redact(current)}" in ${section} installs from a repository or a URL, so the tool `
            + `cannot tell its version. Point it at ${target} by hand.`,
        });
      }
    }
  }
}

/**
 * The package a `overrides`, `resolutions`, or `pnpm.overrides` key names, when it is Handsontable or a wrapper:
 * `handsontable`, `handsontable@^17`, `**\/handsontable`, `some-lib>handsontable`, `@handsontable/vue3`.
 *
 * @param {string} key The key as written.
 * @param {string[]} names The package names the rule bumps.
 * @returns {string|null} The package name, or `null` for any other key.
 */
function overriddenPackage(key, names) {
  const parts = key.split('>').pop().replace(/^(?:\*\*\/)+/, '').split('/');
  const packages = [];

  // A yarn path names packages one under another (`some-lib/handsontable`), and a scoped one is two segments.
  for (let index = 0; index < parts.length; index += 1) {
    if (parts[index].startsWith('@') && index + 1 < parts.length) {
      packages.push(`${parts[index]}/${parts[index + 1]}`);
      index += 1;
    } else {
      packages.push(parts[index]);
    }
  }

  const last = packages[packages.length - 1] ?? '';
  const at = last.lastIndexOf('@');
  const bare = at > 0 ? last.slice(0, at) : last;

  return names.find(name => bare === name) ?? null;
}

/**
 * Visit every entry of `overrides`, `resolutions`, and `pnpm.overrides` whose key names one of the packages.
 *
 * @param {import('../types.mjs').Ctx} ctx The transform context of the `package.json`.
 * @param {string[]} names The package names.
 * @param {(pin: {label: string, name: string, value: string}) => void} callback Called with the place of the entry
 * (`overrides["handsontable"]`), the package, and the value.
 * @param {object} [options] Options.
 * @param {boolean} [options.aliases] Also visit an entry whose value is an `npm:` alias of one of the packages.
 * @returns {void}
 */
function eachPin(ctx, names, callback, { aliases = false } = {}) {
  const visit = (label, key, value, inherited = null) => {
    const alias = aliases && typeof value === 'string' ? NPM_ALIAS.exec(value.trim())?.[1] : undefined;
    const name = inherited ?? overriddenPackage(key, names) ?? names.find(item => item === alias);

    if (isObject(value)) {
      Object.entries(value).forEach(([childKey, child]) => {
        visit(`${label}.${childKey}`, childKey, child, childKey === '.' ? name : null);
      });
    } else if (name && typeof value === 'string') {
      callback({ label, name, value });
    }
  };
  const containers = [
    ['overrides', ctx.root.overrides],
    ['resolutions', ctx.root.resolutions],
    ['pnpm.overrides', isObject(ctx.root.pnpm) ? ctx.root.pnpm.overrides : undefined],
  ];

  containers.filter(([, value]) => isObject(value)).forEach(([label, value]) => {
    Object.entries(value).forEach(([key, child]) => visit(`${label}["${key}"]`, key, child));
  });
}

/**
 * Why the tool leaves a renamed package to the user, or `null` when it can rename it. The new name goes in only with a
 * range that the bump of the same rule raises, or that admits the target already: the old range under the new name
 * would install a release of the new package without what the old one had, or none at all.
 *
 * @param {import('../types.mjs').Ctx} ctx The transform context of the `package.json`.
 * @param {string} section The section that declares the old package.
 * @param {string} range Its range.
 * @param {string} to The new name.
 * @param {string} target The version the rule raises the new package to.
 * @returns {string|null} The reason, as a clause that follows the range.
 */
function renameObstacle(ctx, section, range, to, target) {
  const canRaise = spec => ['rewrite', 'keep'].includes(planRange(spec, target).action);
  const beside = sectionOf(ctx.root, section)[to];

  if (section === 'peerDependencies') {
    return 'is a peer range, which the consumers of this package rely on';
  }

  if (typeof beside === 'string') {
    if (belowLineOf(ctx, section, to, beside)) {
      return `stands next to ${to} "${redact(beside)}", which is below --from ${ctx.fromText}`;
    }

    return canRaise(beside) ? null : `stands next to ${to} "${redact(beside)}", which the tool cannot raise`;
  }

  const other = SECTIONS.find(name => typeof sectionOf(ctx.root, name)[to] === 'string');

  if (other) {
    return `stands in another section than ${to}, which is in ${other}`;
  }

  return canRaise(range) ? null : 'is not a range the tool can raise';
}

/**
 * The keys of a `package.json` that describe the project, or that list its own folders. A package name in one of them
 * loads nothing.
 */
const DESCRIPTIVE_KEYS = new Set(['name', 'version', 'description', 'keywords', 'homepage', 'bugs', 'repository',
  'license', 'author', 'contributors', 'workspaces']);

/**
 * The parts of a `package.json` that can name a package outside the dependency sections: `scripts`, `jest`,
 * `bundledDependencies`, `pnpm.patchedDependencies`, and so on.
 *
 * @param {object} manifest The parsed `package.json`.
 * @returns {Array<[string, unknown]>} The name of each part and its value.
 */
function placesOf(manifest) {
  return Object.entries(manifest)
    .filter(([key]) => !SECTIONS.includes(key) && !DESCRIPTIVE_KEYS.has(key))
    .flatMap(([key, value]) => (key === 'pnpm' && isObject(value)
      ? Object.entries(value).map(([child, item]) => [`pnpm.${child}`, item]) : [[key, value]]));
}

/**
 * Every key and every string of a JSON value.
 *
 * @param {unknown} value The value.
 * @returns {string[]} The texts.
 */
function stringsOf(value) {
  if (typeof value === 'string') {
    return [value];
  }

  if (Array.isArray(value)) {
    return value.flatMap(stringsOf);
  }

  return isObject(value) ? Object.entries(value).flatMap(([key, child]) => [key, ...stringsOf(child)]) : [];
}

/**
 * Report the Pro packages whose range is below `--from`. A run that starts above 6 selects no rule that knows their
 * names, and it reads no file that imports one, so without this entry it would end with an empty report.
 *
 * @param {import('../types.mjs').Ctx} ctx The transform context of the `package.json`.
 * @returns {void}
 */
function reportOldBelowFrom(ctx) {
  for (const section of SECTIONS) {
    for (const [name, range] of Object.entries(sectionOf(ctx.root, section))) {
      const isOld = name === 'handsontable-pro' || name.startsWith('@handsontable-pro/');
      const line = isOld && typeof range === 'string'
        ? belowLineOf(ctx, section, name.replace('handsontable-pro', 'handsontable'), range) : null;

      if (line) {
        reportBelowFrom(ctx, { name, range, line });
      }
    }
  }
}

/**
 * Give the packages of the `rename` map of a rule their new names, with the ranges they have: the bump that follows
 * raises them. An old package next to the new one is removed. Every other place that names an old package is reported.
 * No later migration names it, so the entry says which version the whole run ends at.
 *
 * @param {import('../types.mjs').Ctx} ctx The transform context of the `package.json`.
 * @param {import('../types.mjs').Rule} rule A rule with a `rename` map of old package name to new one.
 * @returns {void}
 */
function renamePackages(ctx, rule) {
  const renames = isObject(rule.rename) ? rule.rename : {};
  const report = (from, mergeKey, lead) => {
    const to = renames[from];
    const version = ctx.endsAt || rule.bump.handsontable;
    const advice = to === 'handsontable' ? `Replace it with ${to} ^${version} by hand.`
      : `Replace it by hand with the wrapper package that goes with Handsontable ${version}.`;

    ctx.report({ ruleId: rule.id, severity: 'manual', mergeKey: `rename:${mergeKey}`, message: `${lead} ${advice}` });
  };

  for (const [from, to] of Object.entries(renames)) {
    for (const section of SECTIONS) {
      const range = sectionOf(ctx.root, section)[from];

      if (typeof range !== 'string') {
        continue;
      }

      // reportOldBelowFrom() reports it.
      if (belowLineOf(ctx, section, to, range)) {
        continue;
      }

      const declared = `${from} "${redact(range)}" in ${section}`;
      const obstacle = renameObstacle(ctx, section, range, to, rule.bump[to]);

      if (obstacle !== null || !rewrites(rule)) {
        report(from, `${section}:${from}`, `${declared}${obstacle ? ` ${obstacle}` : ' has a new name'}.`);
        continue;
      }

      const isBeside = typeof sectionOf(ctx.root, section)[to] === 'string';
      const isEdited = isBeside ? ctx.json?.removeMember(section, from) : ctx.json?.renameMember(section, from, to);

      if (!isEdited) {
        report(from, `${section}:${from}`, `${declared} could not be edited without reformatting package.json.`);
        continue;
      }

      ctx.markChanged();
      ctx.report({
        ruleId: rule.id,
        severity: 'changed',
        mergeKey: `rename:${section}:${from}`,
        message: isBeside ? `Removed ${declared}, because ${to} next to it now holds the same code.`
          : `Renamed ${from} to ${to} in ${section}.`,
      });
    }
  }

  const pinned = new Set();

  eachPin(ctx, Object.keys(renames), ({ label, name, value }) => {
    const container = label.replace(/\[.*$/s, '');

    pinned.add(container);
    report(name, `pin:${label}`,
      `${label} pins ${name} to "${redact(value)}", and the tool does not edit ${container}.`);
  }, { aliases: true });

  placesOf(ctx.root).filter(([place]) => !pinned.has(place)).forEach(([place, value]) => {
    const text = stringsOf(value);
    const from = Object.keys(renames).find(name => text.some(item => mentionOf(name).test(item)));

    if (from) {
      report(from, `place:${place}`, `${place} names ${from}, and the tool does not edit ${place}.`);
    }
  });

  for (const section of SECTIONS) {
    for (const [key, spec] of Object.entries(sectionOf(ctx.root, section))) {
      const alias = typeof spec === 'string' ? NPM_ALIAS.exec(spec.trim()) : null;

      // The bump reports an alias that stands under the name of a package it raises, or of the old package.
      if (alias && alias[1] in renames && !(key in renames) && !(key in rule.bump)) {
        report(alias[1], `alias:${section}:${key}`,
          `${key} in ${section} is an alias of ${alias[1]}@${redact(alias[2])}.`);
      }
    }
  }
}

/**
 * Report the pins that hold a package below the target version: an entry of `overrides`, `resolutions`, or
 * `pnpm.overrides` that names Handsontable or a wrapper, and an `npm:` alias to one of them under another name.
 * The tool never edits them: each is one `manual` entry, and two migration steps report it once.
 *
 * @param {import('../types.mjs').Ctx} ctx The transform context of the `package.json`.
 * @param {import('../types.mjs').Rule} rule A rule with a `bump` map of package name to target version.
 * @returns {void}
 */
function reportPins(ctx, rule) {
  const bumps = isObject(rule.bump) ? rule.bump : {};
  const names = Object.keys(bumps);

  if (names.length === 0) {
    return;
  }

  const below = (spec, name) => {
    if (typeof spec !== 'string' || spec.startsWith('$') || planRange(spec, bumps[name]).action === 'skip') {
      return false;
    }

    const alias = NPM_ALIAS.exec(spec.trim());

    return rangeAdmits(alias ? alias[2] : spec, bumps[name]) !== true;
  };

  eachPin(ctx, names, ({ label, name, value }) => {
    if (isRemoteSource(value)) {
      ctx.report({
        ruleId: rule.id,
        severity: 'manual',
        mergeKey: `pin:${label}`,
        message: `${label} pins ${name} to "${redact(value)}", which installs from a repository or a URL, so the tool `
          + `cannot tell its version. Point it at ${bumps[name]} by hand. `
          + `The tool does not edit ${label.replace(/\[.*$/s, '')}.`,
      });
    } else if (below(value, name)) {
      ctx.report({
        ruleId: rule.id,
        severity: 'manual',
        mergeKey: `pin:${label}`,
        message: `${label} pins ${name} to "${redact(value)}", which does not allow ${bumps[name]}. `
          + `Update or remove it by hand. The tool does not edit ${label.replace(/\[.*$/s, '')}.`,
      });
    }
  });

  for (const section of SECTIONS) {
    for (const [key, spec] of Object.entries(sectionOf(ctx.root, section))) {
      const alias = typeof spec === 'string' ? NPM_ALIAS.exec(spec.trim()) : null;

      // A package that is its own alias is reported by the range bump.
      if (alias && names.includes(alias[1]) && alias[1] !== key && below(spec, alias[1])) {
        ctx.report({
          ruleId: rule.id,
          severity: 'manual',
          mergeKey: `alias:${section}:${key}`,
          message: `${key} in ${section} is an alias of ${alias[1]}@${redact(alias[2])}, which does not allow `
            + `${bumps[alias[1]]}. Update it by hand.`,
        });
      }
    }
  }
}

/**
 * Report script and stylesheet URLs of an HTML page that pin Handsontable or a wrapper to a version below the target:
 * `.../npm/handsontable@17.1.0/...`, `unpkg.com/handsontable@17/...`, `.../ajax/libs/handsontable/17.1.0/...`. The
 * page is never edited, so each one is a `manual` entry with its line, and two migration steps report it once.
 *
 * @param {import('../types.mjs').Ctx} ctx The transform context of a `template` part of an HTML file.
 * @param {import('../types.mjs').Rule} rule A rule with a `bump` map of package name to target version.
 * @returns {void}
 */
function reportCdnPins(ctx, rule) {
  const bumps = isObject(rule.bump) ? rule.bump : {};

  for (const attribute of ctx.source.matchAll(/\b(?:src|href)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) {
    const url = attribute[1] ?? attribute[2];
    const line = ctx.source.slice(0, attribute.index).split('\n').length;

    for (const [name, target] of Object.entries(bumps)) {
      const escaped = name.replace(/[.*+?^${}()|[\]\\/]/g, match => `\\${match}`);
      const pinned = new RegExp(`(?:[/]|^)${escaped}@([0-9][^/?#]*)`).exec(url)
        ?? new RegExp(`/${escaped}/([0-9]+\\.[0-9]+\\.[0-9]+[^/?#]*)/`).exec(url);

      if (pinned && rangeAdmits(pinned[1], target) !== true) {
        const isOwnLine = isBeforeSharedNumbers(ctx.fromText) && hasOwnWrapperNumbers(name, pinned[1]);
        const below = !isOwnLine && lineBelowFrom(pinned[1], ctx.fromText)
          ? ` This URL is below --from ${ctx.fromText}, so the earlier steps were not checked for this page. `
            + 'Follow the earlier migration guides for it.'
          : '';

        ctx.report({
          ruleId: rule.id,
          severity: 'manual',
          line,
          mergeKey: `cdn:${line}:${name}`,
          message: `${name} ${pinned[1]} is loaded from a URL here, which does not allow ${target}. `
            + `The tool does not edit HTML pages. Update the URL by hand.${below}`,
        });
      }
    }
  }
}

/**
 * Report packages that have no release for the target version and name the package that replaces them.
 *
 * @param {import('../types.mjs').Ctx} ctx The transform context of the `package.json`.
 * @param {import('../types.mjs').Rule} rule A rule with a `replaced` map of old package to advice text.
 * @returns {void}
 */
function reportReplaced(ctx, rule) {
  for (const [name, advice] of Object.entries(isObject(rule.replaced) ? rule.replaced : {})) {
    if (declares(ctx.root, name)) {
      // Two migrations can name the same package (17.0 removed the legacy wrappers, 18.0 still names them): a chained
      // run reports it once, from the earliest migration.
      ctx.report({
        ruleId: rule.id,
        severity: 'manual',
        message: `${name} ${advice}`,
        mergeKey: `replaced:${name}`,
        merge: 'earliest',
      });
    }
  }
}

/**
 * Add a dependency to a section. Keys stay in alphabetical order when they already were, and the new key goes last
 * otherwise. A missing section is created before `devDependencies`, or last. The text is edited by offset (see
 * `JsonDocument`), so the only new bytes are the new line.
 *
 * @param {import('../types.mjs').Ctx} ctx The transform context of the `package.json`.
 * @param {string} section Section name.
 * @param {string} name Package name.
 * @param {string} range Version range.
 * @returns {boolean} `true` when the dependency was added. `false` edits nothing: the scan of the text and the
 * parsed file disagree.
 */
function addMember(ctx, section, name, range) {
  if (!ctx.json) {
    const manifest = ctx.root;

    if (!isObject(manifest[section])) {
      manifest[section] = {};
    }

    const keys = Object.keys(manifest[section]);
    const entries = Object.entries(manifest[section]);

    entries.splice(memberPosition(keys, name), 0, [name, range]);
    Object.keys(manifest[section]).forEach(key => delete manifest[section][key]);
    entries.forEach(([key, value]) => {
      manifest[section][key] = value;
    });

    return true;
  }

  return ctx.json.addMember(section, name, range);
}

/**
 * Add the packages a rule asks for when their fact is present for this project, the project depends on the
 * host package, and the package is not declared yet. A package that has no section to go to (the host is only
 * a peer dependency) is reported instead.
 *
 * @param {import('../types.mjs').Ctx} ctx The transform context of the `package.json`.
 * @param {import('../types.mjs').Rule} rule A rule with an `add` list of `{ name, range, whenFact, onlyIfDependsOn }`.
 * @returns {void}
 */
function addPackages(ctx, rule) {
  for (const item of Array.isArray(rule.add) ? rule.add : []) {
    if (declares(ctx.root, item.name) || !dependsOnAny(ctx, item.onlyIfDependsOn)
      || (item.whenFact && !hasFactFor(ctx, item.whenFact))) {
      continue;
    }

    // A package of a monorepo can take the package from the root, so a declaration above this one counts. When it
    // shares no version with the new range, the install may end with two versions, and the tool does not edit the
    // other file.
    const above = declaredAbove(ctx, item.name);

    if (above && !compatible(above.range, item.range)) {
      ctx.report({
        ruleId: rule.id,
        severity: 'manual',
        message: `Update ${item.name} in ${above.file} to ${item.range}. `
          + `It is declared there as "${redact(above.range)}", which does not allow ${item.range}, `
          + `so the tool did not add ${item.name} to this package.json.`,
      });
      continue;
    }

    // A file above that the tool cannot read may declare it: the add would be a guess.
    const unreadable = above ? null : (ctx.ancestors ?? []).find(ancestor => ancestor.manifest === null);

    if (unreadable) {
      ctx.report({
        ruleId: rule.id,
        severity: 'manual',
        message: `Check ${item.name} in ${unreadable.file}: the tool could not read it as JSON, so it cannot `
          + `tell whether ${item.name} is declared there. It did not add ${item.name}@${item.range} to this `
          + 'package.json.',
      });
      continue;
    }

    const hosts = hostsOf(ctx, item.onlyIfDependsOn);
    const section = ADD_SECTIONS.find(candidate => hosts.some(host => host in sectionOf(ctx.root, candidate)))
      ?? (hosts.some(host => host in sectionOf(ctx.root, 'optionalDependencies')) ? 'dependencies' : null);

    if (!section) {
      ctx.report({
        ruleId: rule.id,
        severity: 'manual',
        message: `Add ${item.name}@${item.range} to your own dependencies. This package.json lists Handsontable `
          + 'only as a peer dependency.',
      });
      continue;
    }

    if (!rewrites(rule)) {
      ctx.report({
        ruleId: rule.id,
        severity: 'manual',
        message: `Add ${item.name}@${item.range} to ${section}. Handsontable no longer installs it.`,
      });
      continue;
    }

    if (!addMember(ctx, section, item.name, item.range)) {
      ctx.report({
        ruleId: rule.id,
        severity: 'manual',
        message: `Could not add ${item.name} to ${section} without reformatting package.json. Add `
          + `${item.name}@${item.range} by hand. Handsontable no longer installs it.`,
      });
      continue;
    }

    ctx.markChanged();
    ctx.report({
      ruleId: rule.id,
      severity: 'changed',
      message: `Added ${item.name} "${item.range}" to ${section}. Handsontable no longer installs it.`,
    });
  }
}

/**
 * Report packages the `package.json` does declare, for a rule that says a declared package needs a decision (a
 * deprecated package, say). With `whenFact`, only when phase 1 found that fact for this project, and with `unlessFact`,
 * only when it did not. Two migrations that give an item the same `mergeKey` report it once, with the text of the later
 * one: an entry about a `package.json` has no line, so `twins` cannot pair the two. Nothing is edited.
 *
 * @param {import('../types.mjs').Ctx} ctx The transform context of the `package.json`.
 * @param {import('../types.mjs').Rule} rule A rule with a `reportPresent` list of
 * `{ name, message, unlessRange?, whenFact?, unlessFact?, mergeKey?, onlyIfDependsOn? }`.
 * @returns {void}
 */
function reportPresent(ctx, rule) {
  for (const item of Array.isArray(rule.reportPresent) ? rule.reportPresent : []) {
    if (!declares(ctx.root, item.name) || !dependsOnAny(ctx, item.onlyIfDependsOn)
      || (item.whenFact && !hasFactFor(ctx, item.whenFact))
      || (item.unlessFact && hasFactFor(ctx, item.unlessFact))
      || (item.unlessRange && everyRangeFits(ctx.root, item.name, item.unlessRange))) {
      continue;
    }

    ctx.report({
      ruleId: rule.id,
      severity: 'manual',
      message: item.message,
      ...(item.mergeKey ? { mergeKey: item.mergeKey } : {}),
    });
  }
}

/**
 * Join names for a sentence: `A`, `A and B`, `A, B, and C`.
 *
 * @param {string[]} items The names.
 * @returns {string} The text.
 */
function listOf(items) {
  if (items.length <= 2) {
    return items.join(' and ');
  }

  return `${items.slice(0, -1).join(', ')}, and ${items.at(-1)}`;
}

/**
 * The one-based line of a top-level key of a `package.json`, or `undefined` when the text cannot be scanned.
 *
 * @param {import('../types.mjs').Ctx} ctx The transform context of the `package.json`.
 * @param {string} key The key.
 * @returns {number|undefined} The line.
 */
function lineOfKey(ctx, key) {
  try {
    const member = scanJson(ctx.json?.text ?? '')?.members.find(item => item.key === key);

    return member ? ctx.json.text.slice(0, member.keyStart).split('\n').length : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The most queries one message of the Browserslist check names. The rest are counted ("and 5 more").
 */
const MAX_QUERIES_LISTED = 10;

/**
 * Report one Browserslist configuration against the minimum browsers of a release: a `manual` entry that names the
 * queries below the minimum, and a `review` entry that names the queries the tool cannot judge. Nothing is edited.
 *
 * @param {import('../types.mjs').Ctx} ctx The transform context of the `package.json`.
 * @param {import('../types.mjs').Rule} rule The rule that holds the minimums.
 * @param {object} found What the configuration holds.
 * @param {string} found.file The file the configuration is in.
 * @param {Array<{query: string, line?: number}>} found.queries Its queries, with their lines when it has them.
 * @param {string[][]} found.scopes The same queries by environment, which Browserslist evaluates one at a time.
 * @param {number} [found.line] The line of the configuration, for a `package.json`.
 * @returns {void}
 */
function reportConfig(ctx, rule, { file, queries, scopes, line }) {
  const spec = rule.browserslist;
  const names = spec.names ?? {};
  const minimums = listOf(Object.entries(spec.minimums).map(([key, version]) => `${names[key] ?? key} ${version}`));
  const judged = judgeScopes(scopes, spec);
  // A file can repeat a query many times. Each one is said once, and a long list is cut, so the message stays short.
  const below = [...new Set(judged.below)];
  const unchecked = [...new Set(judged.unchecked)];
  const lineOf = list => line ?? queries.find(item => item.query === list[0])?.line;
  const shown = list => list.slice(0, MAX_QUERIES_LISTED);
  // One list: "a, b, and c", or "a, b, ..., j, and 5 more" when the rest is only counted.
  const named = list => (list.length > MAX_QUERIES_LISTED
    ? `${shown(list).join(', ')}, and ${list.length - MAX_QUERIES_LISTED} more` : listOf(list));

  if (below.length > 0) {
    ctx.report({
      ruleId: rule.id,
      severity: 'manual',
      file,
      line: lineOf(below),
      todo: false,
      quoted: shown(below),
      message: `Raise the Browserslist targets in ${file} to the ${spec.release} minimums: ${minimums}. `
        + `${named(below)} ${below.length === 1 ? 'targets' : 'target'} an older version, and ${spec.release} does `
        + 'not support it. The tool never edits a Browserslist configuration.',
    });
  }

  if (unchecked.length > 0) {
    const one = unchecked.length === 1;
    const those = one ? 'that query' : 'those queries';

    ctx.report({
      ruleId: rule.id,
      severity: 'review',
      file,
      line: lineOf(unchecked),
      todo: false,
      quoted: shown(unchecked),
      message: `Check what ${named(unchecked)} in ${file} ${one ? 'selects' : 'select'}, because the tool cannot judge `
        + `${those} without the data of Browserslist. ${one ? 'It is' : 'They are'} fine when no browser below the `
        + `${spec.release} minimums (${minimums}) is in the result: run npx browserslist in the project to see it.`,
    });
  }
}

/**
 * Report the Browserslist configuration that applies to a package against the minimum browsers a rule names, the way
 * Browserslist finds it: the `browserslist` key of the `package.json`, and the files next to it (`.browserslistrc` and
 * `browserslist`, read by the runner). A package with none of its own gets the configuration of the nearest directory
 * above it that has one: the files the runner read there, or the key of a `package.json` above it. A package that does
 * not declare one of the packages in `onlyIfDependsOn` is not checked, and a package with no configuration says nothing.
 *
 * @param {import('../types.mjs').Ctx} ctx The transform context of the `package.json`.
 * @param {import('../types.mjs').Rule} rule A rule with a `browserslist` object.
 * @returns {void}
 */
function reportBrowserslist(ctx, rule) {
  const spec = rule.browserslist;

  if (!isObject(spec) || !dependsOnAny(ctx, spec.onlyIfDependsOn)) {
    return;
  }

  const files = ctx.browserslistrc === null || ctx.browserslistrc === undefined ? [] : [].concat(ctx.browserslistrc);
  const own = 'browserslist' in ctx.root;

  if (own) {
    reportConfig(ctx, rule, {
      file: ctx.filePath,
      queries: queriesOfPackage(ctx.root.browserslist).map(query => ({ query })),
      scopes: scopesOfPackage(ctx.root.browserslist),
      line: lineOfKey(ctx, 'browserslist'),
    });
  }

  for (const config of files) {
    if (config.skipped) {
      // The file exists and the tool could not use it. Say so as for any other file it skipped.
      ctx.report({ ruleId: SKIPPED_RULE_ID, severity: 'warning', file: config.file, message: config.skipped });
    } else {
      reportConfig(ctx, rule, {
        file: config.file,
        queries: queriesOfRc(config.text),
        scopes: scopesOfRc(config.text),
      });
    }
  }

  // The runner stops at the first directory that holds a file or a key, so a key above the package counts only when no
  // file stands nearer.
  const above = ctx.ancestors?.find(item => item.manifest !== null && 'browserslist' in item.manifest);

  if (!own && files.length === 0 && above) {
    reportConfig(ctx, rule, {
      file: above.file,
      queries: queriesOfPackage(above.manifest.browserslist).map(query => ({ query })),
      scopes: scopesOfPackage(above.manifest.browserslist),
    });
  }
}

/**
 * Check the items of a rule's `add`, `reportMissing`, `reportPresent`, and `facts` lists.
 *
 * @param {import('../types.mjs').Rule} rule A `dependency` rule.
 * @returns {void}
 * @throws {Error} When an item has no `name`, an `add` item no `range`, or a `reportPresent` item no `message`.
 */
function assertItems(rule) {
  const needs = { add: ['name', 'range'], reportMissing: ['name'], reportPresent: ['name', 'message'] };

  for (const [list, fields] of Object.entries(needs)) {
    (Array.isArray(rule[list]) ? rule[list] : []).forEach((item, index) => {
      for (const field of fields) {
        if (typeof item?.[field] !== 'string' || item[field] === '') {
          throw new Error(`Rule ${rule.id}: "${list}[${index}].${field}" must be a string.`);
        }
      }

      if (item.unlessRange !== undefined
        && (list !== 'reportPresent' || typeof item.unlessRange !== 'string' || item.unlessRange === '')) {
        throw new Error(`Rule ${rule.id}: "${list}[${index}].unlessRange" must be a range in a reportPresent item.`);
      }

      for (const field of ['unlessFact', 'mergeKey']) {
        if (item[field] !== undefined
          && (list !== 'reportPresent' || typeof item[field] !== 'string' || item[field] === '')) {
          throw new Error(`Rule ${rule.id}: "${list}[${index}].${field}" must be a name in a reportPresent item.`);
        }
      }

      // An `add` item picks the section of the package it adds to from the packages it depends on, so without
      // `onlyIfDependsOn` it would claim the project lists Handsontable as a peer dependency only.
      const hosts = item.onlyIfDependsOn;
      const named = typeof hosts === 'string' ? [hosts] : hosts;

      if ((hosts !== undefined || list === 'add') && (!Array.isArray(named) || named.length === 0
        || named.some(host => typeof host !== 'string' || host === ''))) {
        throw new Error(`Rule ${rule.id}: "${list}[${index}].onlyIfDependsOn" must be a package name or a non-empty `
          + 'list of package names.');
      }
    });
  }

  (Array.isArray(rule.facts) ? rule.facts : []).forEach((fact, index) => {
    if (fact.when?.registersAllModules !== undefined && fact.when.registersAllModules !== true) {
      throw new Error(`Rule ${rule.id}: "facts[${index}].when.registersAllModules" must be true.`);
    }
  });

  for (const [from, to] of Object.entries(isObject(rule.rename) ? rule.rename : {})) {
    if (typeof rule.bump?.[to] !== 'string') {
      throw new Error(`Rule ${rule.id}: "rename.${from}" must name a package of "bump".`);
    }
  }

  if ('reportOnly' in rule) {
    throw new Error(`Rule ${rule.id}: "reportOnly" is now "reportMissing".`);
  }

  if ('browserslist' in rule) {
    assertBrowserslist(rule);
  }
}

/**
 * Check the `browserslist` object of a rule: the minimum version of each browser, the name of the release, and the
 * packages that make a `package.json` worth checking.
 *
 * @param {import('../types.mjs').Rule} rule A `dependency` rule with a `browserslist` field.
 * @returns {void}
 * @throws {Error} When a field is missing or has the wrong shape.
 */
function assertBrowserslist(rule) {
  const spec = rule.browserslist;
  const fail = (text) => {
    throw new Error(`Rule ${rule.id}: "browserslist" ${text}`);
  };
  const isText = value => typeof value === 'string' && value !== '';
  const isVersion = value => typeof value === 'string' && /^\d+(?:\.\d+)*$/.test(value);
  const mapOf = (field, test, what) => {
    if (spec[field] !== undefined && (!isObject(spec[field]) || !Object.values(spec[field]).every(test))) {
      fail(`"${field}" must map a name to ${what}.`);
    }
  };

  if (!isObject(spec)) {
    fail('must be an object.');
  }

  if (!isObject(spec.minimums) || Object.keys(spec.minimums).length === 0
    || !Object.values(spec.minimums).every(isVersion)) {
    fail('"minimums" must map the Browserslist name of a browser to a version such as "130" or "18.2".');
  }

  if (!isText(spec.release)) {
    fail('"release" must name the release the minimums belong to, such as "Handsontable 19.0".');
  }

  if (!isText(spec.onlyIfDependsOn) && !(Array.isArray(spec.onlyIfDependsOn) && spec.onlyIfDependsOn.length > 0
    && spec.onlyIfDependsOn.every(isText))) {
    fail('"onlyIfDependsOn" must be a package name or a non-empty list of package names.');
  }

  mapOf('names', isText, 'a display name');
  mapOf('aliases', value => isText(value) && value in spec.minimums, 'the name of a browser in "minimums"');
}

/**
 * Report packages Handsontable used to install and no longer does, when the project imports them and does not
 * declare them. Nothing is added.
 *
 * @param {import('../types.mjs').Ctx} ctx The transform context of the `package.json`.
 * @param {import('../types.mjs').Rule} rule A rule with a `reportMissing` list of
 * `{ name, range?, shippedIn?, whenFact?, onlyIfDependsOn?, message? }`. `shippedIn` is the release that shipped
 * `range` (17.1.0 when left out).
 * @returns {void}
 */
function reportMissing(ctx, rule) {
  for (const item of Array.isArray(rule.reportMissing) ? rule.reportMissing : []) {
    if (declares(ctx.root, item.name) || !dependsOnAny(ctx, item.onlyIfDependsOn)
      || (item.whenFact && !hasFactFor(ctx, item.whenFact))) {
      continue;
    }

    const above = item.aboveMessage ? declaredAbove(ctx, item.name) : null;

    if (above) {
      ctx.report({
        ruleId: rule.id,
        severity: 'manual',
        message: item.aboveMessage.replace('{range}', () => redact(above.range)).replace('{file}', () => above.file),
      });
      continue;
    }

    const site = item.whenFact ? factSite(ctx, item.whenFact) : null;
    const where = site ? `${site} imports it` : 'Your code imports it';
    const version = item.range
      ? ` Handsontable ${item.shippedIn ?? '17.1.0'} shipped ${item.name} ${item.range}, so that range is a safe start.`
      : '';

    ctx.report({
      ruleId: rule.id,
      severity: 'manual',
      message: item.message
        ?? `Add ${item.name} to your dependencies. ${where}, and Handsontable no longer installs it.${version}`
        + ' The tool never adds it.',
    });
  }
}

/**
 * Handles `dependency` rules. In phase 2 it edits a `package.json`: it raises the Handsontable package
 * ranges, reports replaced wrapper packages, adds packages that a project now has to install itself, and
 * reports the ones it will not add. In phase 1 it scans js parts for the facts those steps read.
 *
 * A rule whose `safe` is not `true` never edits code. It reports `manual` entries instead, and leaves a TODO comment
 * when the rule asks for one (see `lib/safety.mjs`).
 *
 * @type {import('../types.mjs').Transform}
 */
const dependencies = {
  kinds: ['dependency'],
  fileKinds: ['json', 'js', 'template'],
  scan: { fileKinds: ['js', 'template'], precheck: scanPrecheck },

  /**
   * @param {import('../types.mjs').Rule} rule A `dependency` rule.
   * @returns {string[]} The problems of the rule.
   */
  validate(rule) {
    return problemsOf(() => assertItems(rule));
  },

  /**
   * @param {import('../types.mjs').Ctx} ctx The transform context.
   * @param {import('../types.mjs').Rule[]} rules The module's rules for one version.
   * @returns {void}
   */
  apply(ctx, rules) {
    if (ctx.fileKind === 'js') {
      collectFacts(ctx, rules);

      return;
    }

    if (ctx.fileKind === 'template') {
      if (/\.html?$/i.test(ctx.filePath)) {
        rules.forEach(rule => reportCdnPins(ctx, rule));
      }

      return;
    }

    if (!isObject(ctx.root)) {
      return;
    }

    for (const rule of rules) {
      reportOldBelowFrom(ctx);
      renamePackages(ctx, rule);
      bump(ctx, rule);
      reportPins(ctx, rule);
      reportReplaced(ctx, rule);
      addPackages(ctx, rule);
      reportMissing(ctx, rule);
      reportPresent(ctx, rule);
      reportBrowserslist(ctx, rule);
    }
  },
};

export default dependencies;
