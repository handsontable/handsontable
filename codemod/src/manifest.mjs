import { access, readdir, readFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ManifestError } from './errors.mjs';
import { leavesDirectory } from './lib/paths.mjs';
import { REPORT_ONLY_KINDS, requiresSafe } from './lib/safety.mjs';
import { suggestionProblems } from './lib/suggest/index.mjs';
import { registry } from './transforms/index.mjs';

/**
 * Absolute path of the package root (the directory that holds `versions/`).
 */
export const PACKAGE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Absolute path of the directory with one subdirectory per version.
 */
export const VERSIONS_DIR = join(PACKAGE_ROOT, 'versions');

/**
 * Field types the validator knows.
 *
 * - `string`: a non-empty string.
 * - `strings`: an array of non-empty strings.
 * - `object`: a plain object.
 * - `boolean`: `true` or `false`.
 * - `objects`: an array whose items are all plain objects.
 * - `stringOrStrings`: a non-empty string or an array of non-empty strings.
 * - `stringOrObject`: a non-empty string or a plain object.
 * - `index`: a non-negative integer.
 * - `scalar`: a string, a number, a boolean, or `null`.
 * - `isNull`: `null`.
 */
const FIELD_TYPES = {
  string: value => typeof value === 'string' && value.length > 0,
  strings: value => Array.isArray(value) && value.length > 0 && value.every(item => typeof item === 'string' && item),
  stringOrStrings: value => (typeof value === 'string' && value.length > 0)
    || (Array.isArray(value) && value.length > 0 && value.every(item => typeof item === 'string' && item)),
  object: value => value !== null && typeof value === 'object' && !Array.isArray(value),
  boolean: value => typeof value === 'boolean',
  objects: value => Array.isArray(value) && value.every(item => item !== null && typeof item === 'object'
    && !Array.isArray(item)),
  stringOrObject: value => (typeof value === 'string' && value.length > 0)
    || (value !== null && typeof value === 'object' && !Array.isArray(value)),
  index: value => Number.isInteger(value) && value >= 0,
  isNull: value => value === null,
  scalar: value => value === null || ['string', 'number', 'boolean'].includes(typeof value),
};

/**
 * Fields every rule may carry. `id` and `kind` are required, the rest is optional. `safe` is required too, except for
 * the kinds that only report (see `lib/safety.mjs`); `validateRule()` checks that apart from this table.
 */
export const COMMON_FIELDS = {
  required: { id: 'string', kind: 'string' },
  optional: {
    guide: 'string',
    inGuide: 'boolean',
    safe: 'boolean',
    minConfidence: 'string',
    message: 'string',
    advice: 'string',
    twins: 'strings',
    twinText: 'string',
    severity: 'string',
    example: 'example',
    suggest: 'string',
  },
};

/**
 * The keys of the `example` field of a rule: the code before the migration (optional) and the code after it.
 */
const EXAMPLE_KEYS = ['before', 'after'];

/**
 * Check the `example` field of a rule: a plain object with a non-empty string `after`, an optional non-empty string
 * `before`, and no other key. Both strings may hold line breaks.
 *
 * @param {unknown} example The value of the field.
 * @returns {string[]} Problem descriptions, empty when the value is valid.
 */
export function exampleProblems(example) {
  if (example === null || typeof example !== 'object' || Array.isArray(example)) {
    return ['field "example" must be an object with the string fields "before" (optional) and "after"'];
  }

  const problems = Object.keys(example).filter(key => !EXAMPLE_KEYS.includes(key))
    .map(key => `field "example" has the unknown key "${key}" (allowed: ${EXAMPLE_KEYS.join(', ')})`);

  for (const key of EXAMPLE_KEYS) {
    if (key in example && (typeof example[key] !== 'string' || example[key].trim() === '')) {
      problems.push(`field "example.${key}" must be a non-empty string`);
    }
  }

  if (!('after' in example)) {
    problems.push('field "example" needs an "after" string: the shape the code should have');
  }

  return problems;
}

/**
 * The classes of work a report entry of a rule can belong to, in the field `severity` of a rule that only reports:
 * `manual` (the default) for code that stops working, throws, is removed, or is deprecated, and `review` for a spot
 * where the behavior changed and the code may already be right. A `detect` rule may also say `warning`.
 */
export const REPORT_CLASSES = Object.freeze(['manual', 'review']);

/**
 * The rule kinds and the fields each one requires on top of the common ones.
 *
 * The field sets are provisional. The author of a kind's transform owns its row: add the fields the
 * transform reads, and mirror the change in `manifest.schema.json`. Rules may carry extra properties that
 * are not listed here, so a transform can grow without breaking manifests that already exist. The
 * `manifest.test.mjs` parity test pins the kind list and each required list against the schema file.
 */
export const RULE_KINDS = {
  packageRename: { required: { packages: 'object' }, optional: {} },
  importSource: {
    required: { from: 'string', exports: 'object' },
    optional: {
      fallback: 'object',
      moduleRemoved: 'boolean',
      todo: 'boolean',
      runtimeAdvice: 'string',
      reason: 'string',
    },
  },
  exportRename: {
    required: { source: 'stringOrStrings', from: 'string', to: 'string' },
    optional: { toSource: 'stringOrStrings', note: 'string', reason: 'string', todo: 'boolean' },
  },
  namespaceType: {
    required: { from: 'stringOrStrings' },
    optional: {
      to: 'object',
      removed: 'boolean',
      except: 'strings',
      positions: 'string',
      optionKeys: 'object',
      noKeyAdvice: 'string',
      note: 'string',
      reason: 'string',
      todo: 'boolean',
    },
  },
  exportRemoved: {
    required: { source: 'stringOrStrings', name: 'stringOrStrings' },
    optional: { except: 'strings', optionKeys: 'object', noKeyAdvice: 'string' },
  },
  optionRename: { required: { from: 'string', to: 'string' }, optional: { context: 'object' } },
  optionMove: {
    required: { from: 'string', to: 'string' },
    optional: {
      report: 'string',
      reportWithout: 'string',
      readerAdvice: 'string',
      levels: 'strings',
      levelAdvice: 'string',
      onlyTypes: 'strings',
      typeAdvice: 'string',
    },
  },
  optionRemove: { required: { name: 'string' }, optional: { todo: 'boolean', readerAdvice: 'string' } },
  optionValue: {
    required: { name: 'string', from: 'isNull', to: 'scalar' },
    optional: {
      levels: 'strings',
      changedMessage: 'string',
      leftover: 'string',
      unlessFileMentions: 'string',
      match: 'object',
      files: 'strings',
      requires: 'string',
      unlessFileMatches: 'string',
      variableMessage: 'string',
    },
  },
  methodRemove: { required: { methods: 'strings', receiver: 'stringOrObject' }, optional: {} },
  methodMove: {
    required: { methods: 'object', via: 'object', receiver: 'stringOrObject' },
    optional: { properties: 'object', undefinedWhen: 'string' },
  },
  callUnwrap: { required: { callee: 'string' }, optional: { arg: 'index' } },
  cssVariable: {
    required: { from: 'string' },
    optional: { to: 'string', removed: 'boolean', zeroAdvice: 'string', scopedAdvice: 'string' },
  },
  themeToken: { required: { from: 'string' }, optional: { to: 'string', removed: 'boolean', callees: 'strings' } },
  dependency: {
    required: {},
    optional: {
      rename: 'object',
      bump: 'object',
      replaced: 'object',
      add: 'objects',
      reportMissing: 'objects',
      reportPresent: 'objects',
      facts: 'objects',
      browserslist: 'object',
    },
  },
  detect: {
    required: { match: 'object' },
    optional: {
      emitsFact: 'string',
      severity: 'string',
      files: 'strings',
      requires: 'string',
      unlessFileMatches: 'string',
      mergeKey: 'string',
      variableMessage: 'string',
      unresolvedMessage: 'string',
      unmarked: 'object',
      todo: 'boolean',
    },
  },
  custom: {
    required: { module: 'string' },
    optional: { match: 'object', files: 'strings', requires: 'string' },
  },
};

const STATUSES = ['released', 'draft'];
const CONFIDENCES = ['high', 'medium'];
const SEMVER = /^\d+\.\d+\.\d+$/;
const FROM_PATTERN = /^\d+(?:\.\d+){0,2}$/;

/**
 * Compare two lists of version numbers, a missing part counting as 0.
 *
 * @param {number[]} a Left numbers.
 * @param {number[]} b Right numbers.
 * @returns {number} Negative, zero, or positive.
 */
function compareParts(a, b) {
  for (let index = 0; index < 3; index += 1) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0);

    if (difference !== 0) {
      return difference;
    }
  }

  return 0;
}

/**
 * Check one rule and return the problems found.
 *
 * @param {object} rule The raw rule from a manifest.
 * @param {string} version Version of the manifest that owns the rule.
 * @returns {string[]} Problem descriptions, empty when the rule is valid.
 */
export function validateRule(rule, version) {
  if (!FIELD_TYPES.object(rule)) {
    return ['the rule is not an object'];
  }

  const problems = [];
  const kindSpec = RULE_KINDS[rule.kind];

  if (!kindSpec) {
    problems.push(`unknown kind "${rule.kind}" (known: ${Object.keys(RULE_KINDS).join(', ')})`);
  }

  const required = { ...COMMON_FIELDS.required, ...kindSpec?.required };
  const optional = { ...COMMON_FIELDS.optional, ...kindSpec?.optional };

  for (const [field, type] of Object.entries(required)) {
    if (!(field in rule)) {
      problems.push(`missing required field "${field}"`);
    } else if (!FIELD_TYPES[type](rule[field])) {
      problems.push(`field "${field}" must be of type ${type}`);
    }
  }

  for (const [field, type] of Object.entries(optional)) {
    if (type === 'example') {
      if (field in rule) {
        problems.push(...exampleProblems(rule[field]));
      }
    } else if (field in rule && !FIELD_TYPES[type](rule[field])) {
      problems.push(`field "${field}" must be of type ${type}`);
    }
  }

  if (typeof rule.suggest === 'string') {
    problems.push(...suggestionProblems(rule));
  }

  const hasNullKey = FIELD_TYPES.object(rule.optionKeys) && Object.values(rule.optionKeys).includes(null);
  const uses = field => typeof rule[field] === 'string' && rule[field].includes('{optionKey}');

  if (hasNullKey && uses('advice') && typeof rule.noKeyAdvice !== 'string') {
    problems.push('"optionKeys" maps a plugin to null (no option) and the advice uses {optionKey}, so the rule needs '
      + 'a "noKeyAdvice" text for that plugin');
  }

  // `noKeyAdvice` stands in for the advice only. `export-removed.mjs` expands the message with the message itself in
  // that place, so a `{optionKey}` in it would print an empty key for the plugin that has none, whatever `noKeyAdvice`
  // says.
  if (hasNullKey && uses('message')) {
    problems.push('"optionKeys" maps a plugin to null (no option) and the message uses {optionKey}, which would be '
      + 'empty for that plugin and which "noKeyAdvice" does not replace in the message: take {optionKey} out of the '
      + 'message and put it in the advice');
  }

  if (rule.inGuide === false && 'guide' in rule) {
    problems.push('"inGuide": false says the guide does not describe the change, so the rule cannot also name a '
      + '"guide" anchor: drop one of them');
  }

  if (kindSpec && requiresSafe(rule.kind) && !('safe' in rule)) {
    problems.push('missing required field "safe" (true: the tool applies the rewrite, false: it only reports)');
  }

  if (kindSpec && !requiresSafe(rule.kind) && rule.safe === true) {
    problems.push(`${rule.kind} rules only report, so "safe" must be false or omitted`);
  }

  if (typeof rule.id === 'string' && !rule.id.startsWith(`${version}/`)) {
    problems.push(`id "${rule.id}" must start with "${version}/"`);
  }

  if (typeof rule.id === 'string' && rule.id.startsWith(`${version}/`) && rule.id.length === version.length + 1) {
    problems.push('id has no slug after the version prefix');
  }

  if (kindSpec && rule.kind !== 'detect' && typeof rule.severity === 'string') {
    if (!REPORT_CLASSES.includes(rule.severity)) {
      problems.push(`"severity" must be one of ${REPORT_CLASSES.join(', ')}`);
    } else if (rule.safe === true && requiresSafe(rule.kind)) {
      problems.push('"severity" names the class of what a rule only reports, and a rule with "safe": true rewrites: '
        + 'its entries are the work it could not do, which is always "manual"');
    }
  }

  if (typeof rule.twinText === 'string' && !['latest', 'earliest'].includes(rule.twinText)) {
    problems.push('"twinText" must be latest or earliest');
  }

  if (typeof rule.twinText === 'string' && !Array.isArray(rule.twins)) {
    problems.push('"twinText" needs "twins"');
  }

  if ('minConfidence' in rule && typeof rule.minConfidence === 'string' && !CONFIDENCES.includes(rule.minConfidence)) {
    problems.push(`minConfidence must be one of ${CONFIDENCES.join(', ')}`);
  }

  return problems;
}

/**
 * The classes of a `notAutomated` item, so a reader can skip or group them without reading the reason:
 *
 * - `behavior`: a change of run-time behavior that no pattern in the code of a project marks.
 * - `compiler`: a change that the TypeScript compiler reports where it matters.
 * - `default`: a default value that changed.
 * - `deprecation`: something that still works in this version, with a warning or a later removal.
 * - `not-breaking`: a change that breaks nothing, such as a bug fix or a new way that is a choice.
 */
export const NOT_AUTOMATED_KINDS = Object.freeze(['behavior', 'compiler', 'default', 'deprecation', 'not-breaking']);

/**
 * Check the `notAutomated` list of a manifest: the parts of the migration that have no rule, each with the reason and
 * its `kind` (`NOT_AUTOMATED_KINDS`). An item names a section of the guide by its anchor (`guide`), or, for a change
 * the guide has no section for, by a short `title`.
 *
 * @param {unknown} list The `notAutomated` value.
 * @returns {string[]} Problem descriptions.
 */
function validateNotAutomated(list) {
  if (!Array.isArray(list) || list.length === 0) {
    return ['"notAutomated" must be a non-empty array of { "guide" or "title", "kind", "reason" } objects '
      + '(a "guide" item may add "heading" and "partial")'];
  }

  const problems = [];
  const seen = new Set();

  list.forEach((item, index) => {
    const name = FIELD_TYPES.object(item) ? item.guide ?? item.title : undefined;

    if (!FIELD_TYPES.object(item) || !FIELD_TYPES.string(item.reason) || !FIELD_TYPES.string(name)
      || ('guide' in item && 'title' in item)) {
      problems.push(`"notAutomated[${index}]" must be an object with a string "reason" and exactly one of the `
        + 'string fields "guide" and "title"');

      return;
    }

    if (!NOT_AUTOMATED_KINDS.includes(item.kind)) {
      problems.push(`"notAutomated[${index}]" must have a "kind": one of ${NOT_AUTOMATED_KINDS.join(', ')}`);
    }

    if ('heading' in item && (!('guide' in item) || !FIELD_TYPES.string(item.heading))) {
      problems.push(`"notAutomated[${index}]" may have a string "heading" only next to "guide"`);
    }

    if ('partial' in item && (!('guide' in item) || item.partial !== true)) {
      problems.push(`"notAutomated[${index}]" may have "partial": true only next to "guide"`);
    }

    if (seen.has(name)) {
      problems.push(`"notAutomated[${index}]" repeats "${name}"`);
    }

    seen.add(name);
  });

  return problems;
}

/**
 * Check the top-level shape of a manifest, without its rules.
 *
 * @param {object} raw The parsed manifest.
 * @param {string} dirName Name of the version directory.
 * @returns {string[]} Problem descriptions.
 */
function validateHeader(raw, dirName) {
  const problems = [];

  if (!FIELD_TYPES.object(raw)) {
    return ['the manifest is not an object'];
  }

  if (raw.version !== dirName) {
    problems.push(`"version" is ${JSON.stringify(raw.version)} but the directory is "${dirName}"`);
  }

  if (!SEMVER.test(dirName)) {
    problems.push(`directory name "${dirName}" is not a full semver version`);
  }

  if (!STATUSES.includes(raw.status)) {
    problems.push(`"status" must be one of ${STATUSES.join(', ')}`);
  }

  if ('published' in raw && (typeof raw.published !== 'boolean' || raw.status !== 'draft')) {
    problems.push('"published" must be a boolean and belongs to a draft manifest only: it says that the packages of '
      + 'the version are on npm, which a released manifest always means');
  }

  if (typeof raw.from !== 'string' || !FROM_PATTERN.test(raw.from)) {
    problems.push('"from" must name the version line the migration starts from, such as "17" or "18.0"');
  } else if (SEMVER.test(dirName)
    && compareParts(raw.from.split('.').map(Number), dirName.split('.').map(Number)) >= 0) {
    problems.push(`"from" (${raw.from}) must be below the version "${dirName}"`);
  }

  // Only a draft may leave the guide out: the page of the release that follows a draft does not exist until its
  // release is planned. A released manifest always names its guide.
  if ('guide' in raw || raw.status !== 'draft') {
    if (!FIELD_TYPES.object(raw.guide) || !FIELD_TYPES.string(raw.guide.url) || !FIELD_TYPES.string(raw.guide.source)) {
      problems.push('"guide" must be an object with string fields "url" and "source"'
        + `${raw.status === 'draft' ? '' : ' (only a draft manifest may leave it out)'}`);
    }
  }

  if ('include' in raw && !FIELD_TYPES.strings(raw.include)) {
    problems.push('"include" must be a non-empty array of relative file paths');
  }

  if ('inlineScriptChecks' in raw && !FIELD_TYPES.strings(raw.inlineScriptChecks)) {
    problems.push('"inlineScriptChecks" must be a non-empty array of short phrases');
  }

  if ('rules' in raw && !Array.isArray(raw.rules)) {
    problems.push('"rules" must be an array');
  }

  if ('notAutomated' in raw) {
    problems.push(...validateNotAutomated(raw.notAutomated));
  }

  return problems;
}

/**
 * Check whether a path exists.
 *
 * @param {string} path File or directory path.
 * @returns {Promise<boolean>} `true` when it exists.
 */
async function exists(path) {
  return access(path).then(() => true, () => false);
}

/**
 * Resolve a path that a manifest names against its version directory and refuse paths that leave it.
 *
 * @param {string} dir Version directory.
 * @param {string} name Relative path from the manifest.
 * @param {string} label Where the path came from, for the error message.
 * @returns {string} Absolute path.
 */
function resolveInside(dir, name, label) {
  const absolute = resolve(dir, name);
  const inside = relative(dir, absolute);

  if (isAbsolute(name) || inside.startsWith('..') || inside.split(sep)[0] === '..' || leavesDirectory(inside)) {
    throw new ManifestError(`${label}: "${name}" must stay inside the version directory`);
  }

  return absolute;
}

/**
 * Load one `versions/<semver>/manifest.json`: validate it, merge the included files, and resolve custom
 * modules. Throws a `ManifestError` that lists every problem found.
 *
 * @param {string} dir Absolute path of the version directory.
 * @returns {Promise<import('./types.mjs').Manifest>} The loaded manifest.
 */
export async function loadManifest(dir) {
  const dirName = dir.split(sep).pop();
  const file = join(dir, 'manifest.json');
  const label = `versions/${dirName}/manifest.json`;
  let raw;

  try {
    raw = JSON.parse(await readFile(file, 'utf8'));
  } catch (error) {
    throw new ManifestError(`${label}: cannot read or parse the file (${error.message})`);
  }

  const problems = validateHeader(raw, dirName).map(problem => `${label}: ${problem}`);
  const rawRules = [...(Array.isArray(raw.rules) ? raw.rules : [])];

  for (const include of FIELD_TYPES.strings(raw.include) ? raw.include : []) {
    const includeLabel = `${label} include "${include}"`;
    const includePath = resolveInside(dir, include, includeLabel);
    let included;

    try {
      included = JSON.parse(await readFile(includePath, 'utf8'));
    } catch (error) {
      problems.push(`${includeLabel}: cannot read or parse the file (${error.message})`);
      continue;
    }

    if (!FIELD_TYPES.object(included) || !Array.isArray(included.rules)) {
      problems.push(`${includeLabel}: the file must be an object with a "rules" array`);
      continue;
    }

    rawRules.push(...included.rules);
  }

  const seen = new Set();
  const rules = [];

  rawRules.forEach((rule, index) => {
    const ruleLabel = `${label} rules[${index}]${typeof rule?.id === 'string' ? ` (${rule.id})` : ''}`;

    const shape = validateRule(rule, dirName);

    for (const problem of shape) {
      problems.push(`${ruleLabel}: ${problem}`);
    }

    if (shape.length === 0) {
      for (const problem of registry.validate(rule)) {
        problems.push(`${ruleLabel}: ${problem}`);
      }
    }

    if (typeof rule?.id === 'string') {
      if (seen.has(rule.id)) {
        problems.push(`${ruleLabel}: duplicate id`);
      }

      seen.add(rule.id);
    }

    rules.push(rule);
  });

  // A manifest with no guide has no page for an anchor to point into, so an anchor in it is a mistake: it would
  // link a section of a page that is not there.
  if (!('guide' in raw)) {
    rawRules.forEach((rule, index) => {
      if (FIELD_TYPES.object(rule) && 'guide' in rule) {
        problems.push(`${label} rules[${index}]${typeof rule.id === 'string' ? ` (${rule.id})` : ''}: names the guide `
          + `anchor ${JSON.stringify(rule.guide)}, but the manifest has no "guide": add the "guide" of the manifest `
          + 'first, or drop the anchor');
      }
    });

    (Array.isArray(raw.notAutomated) ? raw.notAutomated : []).forEach((item, index) => {
      if (FIELD_TYPES.object(item) && 'guide' in item) {
        problems.push(`${label} notAutomated[${index}]: names the guide anchor ${JSON.stringify(item.guide)}, but the `
          + 'manifest has no "guide": add the "guide" of the manifest first, or use a "title"');
      }
    });
  }

  const guideUrl = raw.guide?.url ?? null;

  const loadedRules = await Promise.all(rules.map(async(rule) => {
    const sectionUrl = guideUrl && rule?.guide ? `${guideUrl}#${rule.guide}` : guideUrl;
    const loaded = {
      ...(rule?.kind && REPORT_ONLY_KINDS.includes(rule.kind) ? { safe: false } : {}),
      ...rule,
      version: dirName,
      guideUrl: rule?.inGuide === false ? null : sectionUrl,
    };

    if (rule?.kind === 'custom' && typeof rule.module === 'string') {
      try {
        loaded.modulePath = resolveInside(dir, rule.module, `${label} (${rule.id})`);

        if (!(await exists(loaded.modulePath))) {
          problems.push(`${label} (${rule.id}): custom module "${rule.module}" does not exist`);
        }
      } catch (error) {
        problems.push(error.message);
      }
    }

    return loaded;
  }));

  if (problems.length > 0) {
    throw new ManifestError(problems.join('\n'));
  }

  return {
    version: dirName,
    from: raw.from,
    status: raw.status,
    published: raw.published === true,
    guide: raw.guide ?? null,
    inlineScriptChecks: raw.inlineScriptChecks ?? [],
    notAutomated: raw.notAutomated ?? [],
    rules: loadedRules,
    dir,
  };
}

/**
 * Discover and load every manifest under a versions directory, in ascending version order.
 *
 * @param {string} [versionsDir] Directory that holds one subdirectory per version.
 * @returns {Promise<import('./types.mjs').Manifest[]>} The loaded manifests.
 */
export async function loadManifests(versionsDir = VERSIONS_DIR) {
  const entries = await readdir(versionsDir, { withFileTypes: true });
  const directories = entries.filter(entry => entry.isDirectory() && !entry.name.startsWith('.'));
  const dirs = directories.filter(entry => SEMVER.test(entry.name)).map(entry => entry.name);
  const stray = directories.filter(entry => !SEMVER.test(entry.name)).map(entry => `"${entry.name}"`);
  const manifests = [];

  // A manifest in a directory with another name would never load, and its rules would be missing from every run.
  if (stray.length > 0) {
    const one = stray.length === 1;

    throw new ManifestError(`${versionsDir} holds ${one ? 'a directory' : 'directories'} that ${one ? 'is' : 'are'} `
      + `not named for a full semver version (major.minor.patch): ${stray.join(', ')}. `
      + `Rename ${one ? 'it' : 'them'} or move ${one ? 'it' : 'them'} out of the versions directory.`);
  }

  for (const name of dirs) {
    manifests.push(await loadManifest(join(versionsDir, name)));
  }

  const numeric = version => version.split('.').map(Number);
  const sorted = manifests.sort((a, b) => {
    const [x, y] = [numeric(a.version), numeric(b.version)];

    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
  });
  const ids = new Set(sorted.flatMap(manifest => manifest.rules.map(rule => rule.id)));
  const unknown = sorted.flatMap(manifest => manifest.rules.flatMap(rule => (rule.twins ?? [])
    .filter(twin => !ids.has(twin)).map(twin => `${rule.id} lists the twin "${twin}", which is no rule`)));

  // A twin that names no rule never takes part in the merge of a spot, so the repeated report would go unnoticed.
  if (unknown.length > 0) {
    throw new ManifestError(unknown.join('\n'));
  }

  return sorted;
}

/**
 * Whether a rule id is named by an `--only` pattern: the full id, or a prefix that ends in `*`
 * (`18.0.0/type-*`).
 *
 * @param {string} pattern The pattern.
 * @param {string} id A rule id.
 * @returns {boolean} `true` when the pattern names the id.
 */
export function matchesOnly(pattern, id) {
  return pattern.endsWith('*') ? id.startsWith(pattern.slice(0, -1)) : pattern === id;
}

/**
 * Group the rules of the selected manifests into a plan, optionally keeping only some rule ids.
 *
 * @param {import('./types.mjs').Manifest[]} manifests Selected manifests in ascending version order.
 * @param {string[]} [only] Rule ids to keep, or prefixes that end in `*`. Empty or absent keeps every rule.
 * @returns {import('./types.mjs').Plan} The plan. Versions left without rules are dropped.
 */
export function buildPlan(manifests, only = []) {
  const keep = only.length > 0 ? only : null;
  const rulesById = new Map();
  const versions = [];

  for (const manifest of manifests) {
    const rules = manifest.rules.filter(rule => !keep || keep.some(pattern => matchesOnly(pattern, rule.id)));

    rules.forEach(rule => rulesById.set(rule.id, rule));

    if (rules.length > 0) {
      versions.push({ version: manifest.version, rules });
    }
  }

  const inlineScriptChecks = [...new Set(manifests.flatMap(manifest => manifest.inlineScriptChecks ?? []))];
  const notAutomated = manifests.flatMap(manifest => (manifest.notAutomated ?? []).map(item => ({
    ...item,
    version: manifest.version,
    guideUrl: manifest.guide ? `${manifest.guide.url}${item.guide ? `#${item.guide}` : ''}` : null,
  })));

  return { versions, rulesById, inlineScriptChecks, notAutomated };
}
