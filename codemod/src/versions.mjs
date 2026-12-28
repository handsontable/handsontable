import { stat } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { UsageError } from './errors.mjs';
import { aliasRange, isSourceSpec, rangeAdmits, rangeFloor } from './lib/dependency-range.mjs';
import { plainName } from './lib/markdown.mjs';
import { leavesDirectory } from './lib/paths.mjs';
import { redact } from './lib/redact.mjs';
import { readUtf8, stripBom } from './lib/text-file.mjs';

/**
 * A parsed version. A partial input such as `17` or `17.1` keeps `parts` below 3 so callers can tell it
 * apart from a full version.
 *
 * @typedef {object} ParsedVersion
 * @property {number} major Major number.
 * @property {number} minor Minor number, `0` when the input had no minor part.
 * @property {number} patch Patch number, `0` when the input had no patch part.
 * @property {number} parts How many numeric parts the input had: 1, 2, or 3.
 * @property {string} prerelease Text after the first hyphen, or an empty string.
 */

const VERSION_PATTERN = /^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:-([0-9A-Za-z.-]+))?$/;

/**
 * Parse `17`, `17.1`, `18.0.0`, or `18.0.0-rc.1`. A leading `v` is accepted.
 *
 * @param {string} input Version text.
 * @returns {ParsedVersion} The parsed version.
 * @throws {UsageError} When the text is not a version.
 */
export function parseVersion(input) {
  const match = VERSION_PATTERN.exec(String(input).trim());

  if (!match) {
    throw new UsageError(`"${plainName(redact(input))}" is not a version. Use a form like 17, 17.1, or 18.0.0.`);
  }

  const [, major, minor, patch, prerelease] = match;

  return {
    major: Number(major),
    minor: Number(minor ?? 0),
    patch: Number(patch ?? 0),
    parts: [major, minor, patch].filter(part => part !== undefined).length,
    prerelease: prerelease ?? '',
  };
}

/**
 * Compare two versions as semver does. A prerelease sorts below the same release. `Infinity` is allowed in
 * any numeric part so a partial input can stand for "the end of that line".
 *
 * @param {{major: number, minor: number, patch: number, prerelease?: string}} a Left version.
 * @param {{major: number, minor: number, patch: number, prerelease?: string}} b Right version.
 * @returns {number} Negative when `a < b`, zero when equal, positive when `a > b`.
 */
export function compareVersions(a, b) {
  for (const part of ['major', 'minor', 'patch']) {
    if (a[part] !== b[part]) {
      return a[part] < b[part] ? -1 : 1;
    }
  }

  const pa = a.prerelease ?? '';
  const pb = b.prerelease ?? '';

  if (pa === pb) {
    return 0;
  }

  if (pa === '') {
    return 1;
  }

  if (pb === '') {
    return -1;
  }

  return pa < pb ? -1 : 1;
}

/**
 * Format a parsed version back to text.
 *
 * @param {ParsedVersion} version Parsed version.
 * @returns {string} Text such as `18.0.0`.
 */
export function formatVersion(version) {
  const base = `${version.major}.${version.minor}.${version.patch}`;

  return version.prerelease ? `${base}-${version.prerelease}` : base;
}

/**
 * Resolve a `--from` value to the version the project is assumed to be on. A partial input stands for the
 * end of its line: `17` means "any 17.x", so every manifest above 17.x applies, and `18.0` means "any
 * 18.0.x".
 *
 * @param {string} input The `--from` text.
 * @returns {{major: number, minor: number, patch: number, prerelease: string}} Exclusive lower bound.
 */
export function resolveFrom(input) {
  const version = parseVersion(input);

  return {
    major: version.major,
    minor: version.parts >= 2 ? version.minor : Infinity,
    patch: version.parts >= 3 ? version.patch : Infinity,
    prerelease: version.parts >= 3 ? version.prerelease : '',
  };
}

/**
 * Resolve a `--to` value to the target version. A partial input resolves against the known manifest
 * versions: `18` means the highest known 18.x. When no manifest matches the prefix, it stands for the end
 * of that line, which selects nothing new.
 *
 * @param {string} input The `--to` text.
 * @param {string[]} knownVersions Versions that have a manifest.
 * @returns {{major: number, minor: number, patch: number, prerelease: string}} Inclusive upper bound.
 */
export function resolveTo(input, knownVersions) {
  const version = parseVersion(input);

  if (version.parts === 3) {
    return version;
  }

  const matching = knownVersions
    .map(parseVersion)
    .filter(known => known.major === version.major && (version.parts === 1 || known.minor === version.minor))
    .sort(compareVersions);

  if (matching.length > 0) {
    return matching[matching.length - 1];
  }

  return {
    major: version.major,
    minor: version.parts >= 2 ? version.minor : Infinity,
    patch: Infinity,
    prerelease: '',
  };
}

/**
 * The migration guides that came before the first manifest, as `[from, to]` pairs. The tool has no manifest for
 * them, so a project below the oldest covered version is pointed at these pages. Each guide lives at
 * `migration-from-<from>-to-<to>` next to the guides the manifests name. A step leaves the list when its manifest
 * ships, and the `from` of that manifest is the line the step below it ends at (`14` for 15.0), not the start in the name
 * of its guide (14.6): no project then falls between two steps.
 */
export const EARLIER_GUIDES = [];

/**
 * The wrapper packages that had version numbers of their own before 8.4.0 (see `hasOwnWrapperNumbers()`).
 */
const WRAPPERS_WITH_OWN_NUMBERS = new Set(['@handsontable/react', '@handsontable/angular', '@handsontable/vue']);

/**
 * The major version of each of these wrappers that came out with Handsontable 7.0.
 */
const WRAPPERS_OF_7 = { '@handsontable/react': 3, '@handsontable/angular': 4, '@handsontable/vue': 4 };

/**
 * The packages that hold the grid. `handsontable-pro` ended with 6.2.3, and 7.0 merged it into `handsontable`. Its
 * version is the one of the grid, but not to the patch: 6.2.3 depends on `handsontable` 6.2.2.
 */
export const CORE_PACKAGES = ['handsontable', 'handsontable-pro'];

/**
 * The oldest version the manifests cover: the lowest `from` of all of them, read as the start of its line.
 *
 * @param {Array<{from: string}>} manifests All loaded manifests.
 * @returns {{major: number, minor: number, patch: number, prerelease: string, text: string}|null} The version,
 * with the text the manifest wrote (`17`), or `null` without manifests.
 */
export function oldestCovered(manifests) {
  const starts = manifests.map((manifest) => {
    const { major, minor, patch } = parseVersion(manifest.from);

    return { major, minor, patch, prerelease: '', text: manifest.from };
  }).sort(compareVersions);

  return starts[0] ?? null;
}

/**
 * The earlier migration steps a project still has to take by hand: the guides whose target is above the project
 * version and not above the oldest covered version.
 *
 * @param {{major: number, minor: number, patch: number, prerelease?: string}} from The project version, as
 * `resolveFrom` gives it.
 * @param {{major: number, minor: number, patch: number}} oldest The oldest covered version.
 * @param {string} guideBase URL up to and including the last slash of a manifest's guide URL.
 * @returns {Array<{from: string, to: string, url: string}>} The steps in order.
 */
export function uncoveredSteps(from, oldest, guideBase) {
  return EARLIER_GUIDES
    .filter(([, to]) => compareVersions(parseVersion(to), from) > 0 && compareVersions(parseVersion(to), oldest) <= 0)
    .map(([start, to]) => ({ from: start, to, url: `${guideBase}migration-from-${start}-to-${to}` }));
}

/**
 * Pick the manifests that run: `from < version <= to`, in ascending order. Drafts are left out unless
 * requested, and the left-out ones are returned so the caller can say so.
 *
 * @param {Array<{version: string, status: string}>} manifests All loaded manifests.
 * @param {object} range Range options.
 * @param {{major: number, minor: number, patch: number, prerelease?: string}|null} range.from Exclusive lower
 * bound, or `null` for no lower bound.
 * @param {{major: number, minor: number, patch: number, prerelease?: string}} range.to Inclusive upper bound.
 * @param {boolean} [range.includeDraft] Whether draft manifests may run.
 * @returns {{selected: object[], skippedDrafts: object[]}} The manifests to run and the drafts left out.
 */
export function selectManifests(manifests, { from, to, includeDraft = false }) {
  const inRange = manifests
    .filter((manifest) => {
      const version = parseVersion(manifest.version);

      return (from === null || compareVersions(version, from) > 0) && compareVersions(version, to) <= 0;
    })
    .sort((a, b) => compareVersions(parseVersion(a.version), parseVersion(b.version)));

  return {
    selected: inRange.filter(manifest => includeDraft || manifest.status !== 'draft'),
    skippedDrafts: includeDraft ? [] : inRange.filter(manifest => manifest.status === 'draft'),
  };
}

/**
 * Pick the default `--to`: the latest released manifest, or the latest manifest of any status when drafts
 * are allowed. A manifest with no rules never counts, so an empty draft is never the end of a default run.
 *
 * @param {Array<{version: string, status: string, rules?: unknown[]}>} manifests All loaded manifests.
 * @param {boolean} includeDraft Whether draft manifests count.
 * @returns {string|null} The version text, or `null` when no manifest qualifies.
 */
export function defaultTo(manifests, includeDraft) {
  const candidates = manifests
    .filter(manifest => includeDraft || manifest.status === 'released')
    .filter(manifest => (manifest.rules?.length ?? 1) > 0)
    .sort((a, b) => compareVersions(parseVersion(a.version), parseVersion(b.version)));

  return candidates.length > 0 ? candidates[candidates.length - 1].version : null;
}

/**
 * Take the lowest version a dependency range allows: `^17.1.0` gives `17.1.0`, `17.x` gives `17`, and
 * `>=17 <19` gives `17`, `^18 || ^17` gives `17` (the lowest over every alternative), and an
 * `npm:handsontable@^17.1.0` alias gives the minimum of the range it names. A spec that names no lowest version gives
 * `null`: `latest` and `*`, a range with an open lower end (`<18.0.0`, `<=18`, `>17`, or one alternative that has no
 * lower bound), and a spec that points at a source (`workspace:`, `file:`, `link:`, a path, a URL, a repository,
 * `catalog:`), because the digits in it belong to a file name or a tag. The caller then asks for `--from`.
 *
 * @param {string} range A dependency range from package.json.
 * @returns {string|null} The minimum version text, or `null`.
 */
export function minimumOfRange(range) {
  const text = String(range).trim();

  if (text.startsWith('npm:')) {
    const named = aliasRange(text);

    return named === null ? null : minimumOfRange(named);
  }

  if (isSourceSpec(text)) {
    return null;
  }

  return rangeFloor(text);
}

/**
 * Tell whether a dependency range sits below the version a run starts from: its lowest version is on an earlier
 * major or minor line, and it does not admit the `--from` version. `~17.1.0` is below `--from 18.0`, while `^17.0.0`
 * is not below `--from 17.1` (it admits 17.1.0) and `^18.0.0` is not below `--from 18.0`. A range of a form the
 * tool does not understand is never below.
 *
 * @param {string} range A dependency range from package.json.
 * @param {string|undefined} fromText The `--from` text of the run.
 * @returns {string|null} The line of the range (`17.1`) when it is below `fromText`, else `null`.
 */
export function lineBelowFrom(range, fromText) {
  const minimum = minimumOfRange(range);

  if (!minimum || !fromText) {
    return null;
  }

  const found = parseVersion(minimum);
  const from = parseVersion(fromText);
  const earlier = found.major < from.major
    || (found.major === from.major && found.parts >= 2 && from.parts >= 2 && found.minor < from.minor);

  const fromVersion = `${from.major}.${from.parts >= 2 ? from.minor : 0}.${from.parts >= 3 ? from.patch : 0}`;

  if (!earlier || rangeAdmits(range, fromVersion) !== false) {
    return null;
  }

  return found.parts >= 2 ? `${found.major}.${found.minor}` : String(found.major);
}

/**
 * Whether a range of a wrapper package uses the version numbers it had before 8.4.0: `@handsontable/react` 3 to 5,
 * `@handsontable/angular` 3 to 7, and `@handsontable/vue` 3 to 6 ran with Handsontable 7 and 8. Such a range says
 * nothing about the version of the grid.
 *
 * @param {string} name A package name.
 * @param {string} range Its dependency range.
 * @returns {boolean} `true` when the number is not a version of the grid.
 */
export function hasOwnWrapperNumbers(name, range) {
  const minimum = minimumOfRange(range);

  return minimum !== null && WRAPPERS_WITH_OWN_NUMBERS.has(name) && parseVersion(minimum).major < 8;
}

/**
 * The line to run the tool from for such a wrapper when no `handsontable` range below `--from` stands next to it. The
 * number says only whether the wrapper is older than 7.0, so it is the oldest line that fits: 7.0 from the release that
 * came with it, and below that release the oldest one the tool migrates from.
 *
 * @param {string} name A package name for which `hasOwnWrapperNumbers()` is `true`.
 * @param {string} range Its dependency range.
 * @returns {string} The line.
 */
export function oldestLineOfWrapper(name, range) {
  return parseVersion(minimumOfRange(range)).major < WRAPPERS_OF_7[name] ? '6' : '7.0';
}

/**
 * Whether a run starts on a line that a wrapper with a numbering of its own can belong to.
 *
 * @param {string|undefined} fromText The `--from` text of the run.
 * @returns {boolean} `true` below 10.0.
 */
export function isBeforeSharedNumbers(fromText) {
  return Boolean(fromText) && parseVersion(fromText).major < 10;
}

/**
 * What the `package.json` of a project says about its Handsontable version. `handsontable` wins over `handsontable-pro`
 * when both stand in the file on one line (the same major version).
 *
 * @param {object|null} manifest The parsed file.
 * @returns {{versions: Array<{name: string, version: string, range: string, field: string}>,
 * unversioned: {name: string, range: string, field: string}|null}} The version: none, one, or two for a file that
 * declares the two packages on different lines. `unversioned` is the first range that names no version.
 */
export function declaredVersions(manifest) {
  const ranges = CORE_PACKAGES.flatMap(name => ['dependencies', 'devDependencies', 'peerDependencies']
    .map(field => ({ name, field, range: manifest?.[field]?.[name] }))
    .filter(({ range }) => typeof range === 'string')
    .map(item => ({ ...item, version: minimumOfRange(item.range) })));
  const [first, second] = CORE_PACKAGES.map(name => ranges.find(item => item.name === name && item.version));
  const versions = [first, second].filter(Boolean);
  const { version, ...unversioned } = ranges.find(item => !item.version) ?? { version: null };

  return {
    versions: versions.length === 2 && parseVersion(first.version).major === parseVersion(second.version).major
      ? [first] : versions,
    unversioned: unversioned.name ? unversioned : null,
  };
}

/**
 * Find an installed package by walking up from a directory.
 *
 * @param {string} name The package name.
 * @param {string} start The directory to start from.
 * @param {(dir: string) => boolean} reachedTop Whether a directory is the last one to look in.
 * @returns {Promise<{name: string, version: string, source: string}|null>} The package, or `null`.
 */
async function findInstalled(name, start, reachedTop) {
  for (let dir = start; ; dir = dirname(dir)) {
    const found = await readJson(join(dir, 'node_modules', name, 'package.json'));

    if (typeof found?.version === 'string') {
      return { name, version: found.version, source: `node_modules/${name}` };
    }

    if (reachedTop(dir)) {
      return null;
    }
  }
}

/**
 * Detect the Handsontable version a project uses. The installed package wins, found by walking up from `start` to
 * `stopAt` and no further: an install in a directory above the project (a stray `~/node_modules`) says nothing about
 * the project. The range in the nearest package.json, from `start` up to `stopAt`, is the fallback.
 *
 * When both name a version and the declared range does not admit the installed one (`^17.1.0` against an installed
 * 18.0.2), the project is between two versions, and the tool does not pick one: it asks for `--from`.
 *
 * The nearest package.json that names a version also says which package to look at: `handsontable`, or
 * `handsontable-pro` in a project on 6.x. An installed core says nothing about the range of the Pro package.
 *
 * @param {string} start Directory to start from, usually the project directory.
 * @param {object} [options] Options.
 * @param {string} [options.stopAt] The highest directory whose package.json and node_modules count. Defaults to
 * `start`.
 * @returns {Promise<{version: string|null, source: string, range?: string}|null>} The version and where it came
 * from, or `null`. A `handsontable` range that names no version (`latest`) gives `version: null` with the `range`.
 * @throws {UsageError} When the installed version is outside the declared range, or when one package.json declares the
 * two packages on different lines.
 */
export async function detectInstalledVersion(start, { stopAt = start } = {}) {
  const inside = !leavesDirectory(relative(stopAt, start));
  const reachedTop = dir => dir === stopAt || dirname(dir) === dir || !inside;
  let unversioned = null;
  let declared = null;

  for (let dir = start; declared === null; dir = dirname(dir)) {
    const found = declaredVersions(await readJson(join(dir, 'package.json')));
    const where = relative(stopAt, dir).split(sep).join('/');
    const file = `${where ? `${where}/` : ''}package.json`;

    if (found.versions.length > 1) {
      throw new UsageError(`${file} declares ${found.versions
        .map(({ name, range }) => `${name} "${redact(range)}"`).join(' and ')}, which are different versions of the `
        + 'grid. Pass --from to say which one to migrate from.');
    }

    const [version] = found.versions;

    declared = version ? { ...version, source: `${file} ${version.field}` } : null;
    unversioned ??= found.unversioned && { ...found.unversioned, source: `${file} ${found.unversioned.field}` };

    if (reachedTop(dir)) {
      break;
    }
  }

  const named = (declared ?? unversioned)?.name;
  let installed = null;

  for (const name of named ? [named] : CORE_PACKAGES) {
    installed ??= await findInstalled(name, start, reachedTop);
  }

  if (installed === null) {
    if (declared) {
      return { version: declared.version, source: declared.source };
    }

    return unversioned && {
      version: null,
      range: unversioned.range,
      source: unversioned.source,
      name: unversioned.name,
    };
  }

  const full = /^\d+\.\d+\.\d+/.exec(installed.version)?.[0];
  const text = declared?.range.trim().startsWith('npm:') ? aliasRange(declared.range.trim()) : declared?.range;

  if (declared && full && text && rangeAdmits(text, full) === false) {
    throw new UsageError(`node_modules holds ${installed.name} ${installed.version}, but ${declared.source} names `
      + `"${redact(declared.range)}", which does not allow it. The project is between two versions. Pass --from `
      + 'to say which one to migrate from.');
  }

  return { version: installed.version, source: installed.source };
}

/**
 * Detect the version for a run. Each path argument is searched on its own, from its directory up to `cwd`, so
 * `migrate packages/a` from a monorepo root finds the package of `packages/a`. With no path, `cwd` is searched.
 *
 * @param {string} cwd Project directory.
 * @param {string[]} [paths] Path arguments relative to `cwd`.
 * @returns {Promise<{version: string|null, source: string, sources?: string[], range?: string}|null>} The version and
 * where it came from, or `null`. `sources` lists where each path argument found it. See `detectInstalledVersion` for
 * `version: null`.
 * @throws {UsageError} When the paths resolve to different versions.
 */
export async function detectProjectVersion(cwd, paths = []) {
  const found = [];

  for (const path of paths.length > 0 ? paths : ['.']) {
    const absolute = resolve(cwd, path);
    const info = await stat(absolute).catch(() => null);
    const detected = await detectInstalledVersion(info?.isFile() ? dirname(absolute) : absolute, { stopAt: cwd });

    if (detected) {
      found.push({ path, ...detected });
    }
  }

  const versioned = found.filter(item => item.version !== null);

  if (new Set(versioned.map(item => item.version)).size > 1) {
    const list = versioned.map(item => `${item.path}: ${item.version}`).join(', ');

    throw new UsageError(`The paths use different Handsontable versions (${list}). `
      + 'Pass --from to say which one to migrate from, or run each path on its own.');
  }

  return versioned[0] ? { ...versioned[0], sources: versioned.map(item => item.source) } : (found[0] ?? null);
}

/**
 * Read and parse a JSON file, treating a missing or unreadable file as absent.
 *
 * @param {string} path File path.
 * @returns {Promise<object|null>} The parsed value, or `null`.
 */
async function readJson(path) {
  try {
    return JSON.parse(stripBom(await readUtf8(path)));
  } catch {
    // A missing or malformed file only means this source cannot name a version.
    return null;
  }
}
