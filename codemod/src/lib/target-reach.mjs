import { dirOf, packageFilesAbove } from './facts.mjs';
import { isSourceSpec, parseCatalogSpec, planRange } from './dependency-range.mjs';
import { findPins } from '../transforms/dependencies.mjs';
import { lineBelowFrom, minimumOfRange } from '../versions.mjs';

/**
 * The prefix of the facts that say a project has the Handsontable version a rewrite needs: `hot-reaches:<version>@<dir>`.
 */
export const REACH_FACT = 'hot-reaches';

const BUMPED_SECTIONS = ['dependencies', 'devDependencies', 'optionalDependencies'];
const ALL_SECTIONS = [...BUMPED_SECTIONS, 'peerDependencies'];
const PACKAGES = ['handsontable', '@handsontable/react-wrapper', '@handsontable/angular-wrapper', '@handsontable/vue3'];

/**
 * The first numbers of a version, a range floor, or a target.
 *
 * @param {string} text A version such as `19.0.0` or `18.1`.
 * @returns {number[]} The major, minor, and patch, a missing part as 0.
 */
function partsOf(text) {
  const [major = 0, minor = 0, patch = 0] = String(text).split(/[.-]/).map(item => Number.parseInt(item, 10) || 0);

  return [major, minor, patch];
}

/**
 * Whether the lowest version a range allows is at least the version.
 *
 * @param {string} spec The range as written in a `package.json`.
 * @param {string} version The version a rewrite needs.
 * @returns {boolean} `true` when every version the range allows is the version or later.
 */
function floorReaches(spec, version) {
  const floor = minimumOfRange(spec);

  if (!floor) {
    return false;
  }

  const have = partsOf(floor);
  const need = partsOf(version);

  for (let index = 0; index < 3; index += 1) {
    if (have[index] !== need[index]) {
      return have[index] > need[index];
    }
  }

  return true;
}

/**
 * What one `package.json` says about the version a rewrite needs: `true` when every install it allows has the version,
 * once the run did its work (the `dependency` rule of the plan writes a range that does), `false` when it declares
 * Handsontable and an install below the version stays allowed, and `null` when it declares none of the packages.
 *
 * A range the run writes is a plain range of `dependencies`, `devDependencies`, or `optionalDependencies` that
 * `planRange()` raises, at a package the `bump` of the plan names, and that is not below `--from`: the same spots
 * `bump()` of the `dependency` transform writes. A peer range, a `catalog:` spec, a remote source, and a dist-tag stay
 * as they are.
 *
 * @param {object} manifest The parsed `package.json`.
 * @param {string} version The version a rewrite needs.
 * @param {{bumps: Record<string, string>, fromText: string|undefined}} run What the run does to a range.
 * @returns {boolean|null} The answer.
 */
function reachOf(manifest, version, { bumps, fromText }) {
  let declared = false;
  let reached = true;

  for (const section of ALL_SECTIONS) {
    const specs = manifest[section];

    if (specs === null || typeof specs !== 'object' || Array.isArray(specs)) {
      continue;
    }

    for (const name of PACKAGES) {
      const spec = specs[name];

      if (typeof spec !== 'string') {
        continue;
      }

      declared = true;

      const target = bumps[name];
      const written = BUMPED_SECTIONS.includes(section) && target !== undefined && !parseCatalogSpec(spec)
        && !isSourceSpec(spec) && planRange(spec, target).action === 'rewrite' && !lineBelowFrom(spec, fromText)
        && floorReaches(target, version);

      if (!written && !floorReaches(spec, version)) {
        reached = false;
      }
    }
  }

  return declared ? reached : null;
}

/**
 * The facts that say which projects have the version a rewrite needs. A directory with a `package.json` that
 * declares Handsontable decides for itself. One that declares none takes the answer of the nearest `package.json`
 * above it that does (a monorepo that hoists the dependency to its root).
 *
 * @param {object} args Arguments.
 * @param {Array<{dir: string, manifest: object|null}>} args.packages Every `package.json` of the run, with its
 * directory and its parsed content (`null` when it cannot be read).
 * @param {string[]} args.versions The versions the selected rules need.
 * @param {Record<string, string>} args.bumps The `bump` of the selected `dependency` rules (package to target).
 * @param {string|undefined} args.fromText The `--from` of the run.
 * @returns {string[]} The facts, `hot-reaches:<version>@<dir>` for a directory whose project has the version.
 */
export function reachFacts({ packages, versions, bumps, fromText }) {
  const facts = [];
  const order = [...packages].sort((a, b) => (a.dir === '.' ? 0 : a.dir.length) - (b.dir === '.' ? 0 : b.dir.length));

  for (const version of versions) {
    const answers = new Map();
    const targets = Object.fromEntries(PACKAGES.map(name => [name, version]));
    // An `overrides`, `resolutions`, or `pnpm.overrides` entry that holds Handsontable below the version, or that
    // installs it from a source, wins over every range below it: it covers the package that holds it and, at the root of
    // a workspace, every package under it. The dependency rule only reports it, so the run does not move it.
    const pinned = order.filter(({ manifest }) => manifest && findPins(manifest, targets).length > 0)
      .map(({ dir }) => dir);
    const covers = (parent, dir) => parent === '.' || dir === parent || dir.startsWith(`${parent}/`);

    for (const { dir, manifest } of order) {
      const own = manifest ? reachOf(manifest, version, { bumps, fromText }) : false;
      let answer = own;

      if (pinned.some(parent => covers(parent, dir))) {
        answer = false;
      } else if (own === null) {
        const above = order.filter(other => other.dir !== dir && covers(other.dir, dir))
          .reverse().find(other => answers.get(other.dir) !== null);

        answer = above ? answers.get(above.dir) : null;
      }

      answers.set(dir, answer);

      if (answer === true) {
        facts.push(`${REACH_FACT}:${version}@${dir}`);
      }
    }
  }

  return facts;
}

/**
 * Whether the project of the file has the Handsontable version a rewrite needs: the nearest `package.json` above the
 * file, or in its directory, was judged by `reachFacts()`. A file with no `package.json` above it, or one that declares
 * Handsontable at a range that allows an older install, has not.
 *
 * @param {import('../types.mjs').Ctx} ctx The transform context.
 * @param {string} version The version a rewrite needs, such as `19.0.0`.
 * @returns {boolean} `true` when the project has it.
 */
export function projectReaches(ctx, version) {
  const [nearest] = packageFilesAbove(ctx.facts, ctx.filePath, { includeOwn: true });

  return nearest !== undefined && ctx.facts.has(`${REACH_FACT}:${version}@${dirOf(nearest)}`);
}
