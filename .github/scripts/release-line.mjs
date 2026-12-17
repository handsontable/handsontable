#!/usr/bin/env node

/**
 * Decides what kind of release a version is, and everything that follows from it: the branch it is
 * cut from, the branch it merges into, and the npm dist-tags it publishes under. `publish.yml` asks
 * this script once per run and uses the answer in every job, so the rules live here only.
 *
 *   X.Y.0              a major or a minor of the newest line, cut from develop
 *   X.Y.Z, newest      a patch of the newest line, cut from the previous release
 *   X.Y.Z, older       a patch of an LTS line, when `lts/<major>.x` exists on origin
 *
 * Usage:
 *   release-line.mjs resolve <version>               Writes the line's outputs to $GITHUB_OUTPUT.
 *   release-line.mjs first-rc <version>              The same, and refuses a patch.
 *   release-line.mjs base <version>                  Finds the commit a patch is cut from.
 *   release-line.mjs check-branch <version> <ref>    Refuses a patch branch cut from the wrong place.
 *
 * Every command fails when npm or origin cannot be read: a guess here would move npm `latest`.
 */

import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const DIST_TAGS_URL = 'https://registry.npmjs.org/-/package/handsontable/dist-tags';
const STABLE_VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

/**
 * Parses a stable version.
 *
 * @param {string} version The version, for example `19.0.1`.
 * @returns {number[]|null} Major, minor and patch, or null when it is not a stable version.
 */
function parse(version) {
  const match = STABLE_VERSION.exec(version ?? '');

  return match ? match.slice(1).map(Number) : null;
}

/**
 * Compares two stable versions by number.
 *
 * @param {string} a A version.
 * @param {string} b A version.
 * @returns {number} Negative when `a` is lower, positive when it is higher, 0 when they are equal.
 */
export function compareVersions(a, b) {
  const [left, right] = [parse(a), parse(b)];
  const index = left.findIndex((part, i) => part !== right[i]);

  return index === -1 ? 0 : left[index] - right[index];
}

/**
 * The highest stable version in a list of tags.
 *
 * @param {string[]} tags The tags.
 * @returns {string|null} The version, or null when no tag is a stable version.
 */
function newestStable(tags) {
  return tags.filter(parse).sort(compareVersions).at(-1) ?? null;
}

/**
 * Decides the release line of a version.
 *
 * @param {object} state What the decision depends on.
 * @param {string} state.version The stable version the release leads to.
 * @param {string} state.npmLatest The version npm `latest` points at.
 * @param {string} [state.npmRc] The version npm `rc` points at.
 * @param {number[]} state.ltsMajors The majors that have an `lts/<major>.x` branch.
 * @param {string[]} state.majorTags The tags of the version's major.
 * @returns {{isLts: boolean, isPatch: boolean, mergeTarget: string, npmTag: string, rcNpmTag: string, latestVersion: string}}
 * The line.
 */
export function resolveLine({ version, npmLatest, npmRc, ltsMajors, majorTags }) {
  if (!parse(version)) {
    throw new Error(`"${version}" is not a stable version. Expected X.Y.Z.`);
  }

  if (!parse(npmLatest)) {
    throw new Error(`npm \`latest\` of handsontable is "${npmLatest}", not a stable version, so the release line is unknown.`);
  }

  const [major, , patch] = parse(version);
  const isPatch = patch > 0;
  const common = { isPatch, latestVersion: npmLatest };

  if (ltsMajors.includes(major)) {
    if (!isPatch) {
      throw new Error(`${version} is not a patch, and ${major} is an LTS line: an LTS line takes patch releases only.`);
    }

    // `lts-<major>` is one pointer for the whole major, and the LTS branch continues its last release.
    const newest = newestStable(majorTags.filter(tag => tag.startsWith(`${major}.`)));

    if (newest !== null && compareVersions(version, newest) < 0) {
      throw new Error(`${version} is lower than ${newest}, the newest ${major}.x release. An LTS line continues its newest release only.`);
    }

    return {
      ...common, isLts: true, mergeTarget: `lts/${major}.x`, npmTag: `lts-${major}`, rcNpmTag: `rc-lts-${major}`,
    };
  }

  if (compareVersions(version, npmLatest) < 0) {
    throw new Error(`${version} is lower than ${npmLatest}, the npm \`latest\`, and origin has no lts/${major}.x branch. `
      + 'Publishing it would move `latest` back to an older version.');
  }

  // `rc` is one pointer for every line. A patch RC must not take it from the next release's RC.
  const rcBase = (npmRc ?? '').replace(/-rc\d*$/, '');
  const isBehindRc = parse(rcBase) !== null && compareVersions(version, rcBase) < 0;

  return {
    ...common, isLts: false, mergeTarget: 'master', npmTag: 'latest', rcNpmTag: isBehindRc ? `rc-${major}` : 'rc',
  };
}

/**
 * Decides the line of a release that starts from a GitHub pre-release, which is cut from develop.
 *
 * @param {object} state The `resolveLine` state.
 * @returns {object} The line.
 */
export function resolveFirstRc(state) {
  const line = resolveLine(state);

  if (line.isPatch) {
    throw new Error(`${state.version} is a patch, and a GitHub pre-release is always cut from develop. `
      + 'Delete this pre-release, then run Publish on develop with `cut-release` set to the version. See .ai/RELEASES.md.');
  }

  return line;
}

/**
 * Runs git.
 *
 * @param {string} cwd The repository.
 * @param {string[]} args The arguments.
 * @returns {string} The trimmed output.
 */
function git(cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

/**
 * Resolves a ref to a commit.
 *
 * @param {string} cwd The repository.
 * @param {string} ref The ref.
 * @returns {string|null} The commit, or null when the ref does not exist.
 */
function commitOf(cwd, ref) {
  try {
    return git(cwd, 'rev-parse', '--verify', '--quiet', `${ref}^{commit}`);
  } catch {
    // `--verify --quiet` exits 1 for a ref that does not exist, which is an answer here.
    return null;
  }
}

/**
 * Tells whether a commit is in the history of another one.
 *
 * @param {string} cwd The repository.
 * @param {string} ancestor The older commit.
 * @param {string} descendant The newer commit.
 * @returns {boolean}
 */
function contains(cwd, ancestor, descendant) {
  try {
    git(cwd, 'merge-base', '--is-ancestor', ancestor, descendant);

    return true;
  } catch (error) {
    if (error.status === 1) {
      return false;
    }

    throw error;
  }
}

/**
 * The stable release right before a patch, within its minor.
 *
 * @param {string} version The patch version.
 * @param {string[]} tags The repository's tags.
 * @returns {string} The previous version. It throws when the minor has no release below the patch.
 */
export function previousRelease(version, tags) {
  if (!parse(version)) {
    throw new Error(`"${version}" is not a stable version. Expected X.Y.Z.`);
  }

  const [major, minor] = parse(version);
  const previous = newestStable(tags.filter(tag => tag.startsWith(`${major}.${minor}.`) && parse(tag) && compareVersions(tag, version) < 0));

  if (previous === null) {
    throw new Error(`No stable release found below ${version} in its minor, so there is nothing to patch. Are the tags fetched?`);
  }

  return previous;
}

/**
 * The commits a release tag can stand for, the release branch side first.
 *
 * `stable-merge` moves the tag onto the commit that merges the release branch into master. That
 * commit is not in the release branch, but its second parent is. When the merge fast-forwards, or
 * the move fails, the tag is a commit of the release branch itself.
 *
 * @param {string} cwd The repository.
 * @param {string} tag The release tag.
 * @returns {string[]} The commits.
 */
function releaseCommits(cwd, tag) {
  return [commitOf(cwd, `refs/tags/${tag}^2`), commitOf(cwd, `refs/tags/${tag}`)].filter(Boolean);
}

/**
 * Finds the previous release of a patch and its commits.
 *
 * @param {string} cwd The repository.
 * @param {string} version The patch version.
 * @returns {{previous: string, commits: string[]}} The previous version and the commits its tag can stand for.
 */
function previousCommits(cwd, version) {
  const previous = previousRelease(version, git(cwd, 'tag', '--list').split('\n'));

  return { previous, commits: releaseCommits(cwd, previous) };
}

/**
 * Refuses a branch that holds work from develop made after the previous release, which a patch would
 * ship unreleased. Picks and ports are commits of their own, so they pass.
 *
 * It looks for commits of develop's own line, its first parents. A search for merge commits would miss
 * a fast-forward, and would refuse the merge of a release into its LTS branch. What develop only took
 * over from a release branch is not on that line either. A squashed merge of develop is one new commit,
 * so it passes: a person has to spot it in the list of commits that `base` prints.
 *
 * @param {object} options The input.
 * @param {string} options.version The patch version.
 * @param {string} options.ref The branch.
 * @param {string} options.previous The previous release.
 * @param {string[]} options.commits The commits its tag can stand for.
 * @param {string} options.develop The develop ref.
 * @param {string} options.cwd The repository.
 */
function refuseDevelopWork({ version, ref, previous, commits, develop, cwd }) {
  const released = commits.map(commit => `^${commit}`);
  const ownLine = new Set(git(cwd, 'rev-list', '--first-parent', develop, ...released).split('\n'));
  const taken = git(cwd, 'log', '--format=%H %s', ref, ...released)
    .split('\n')
    .filter(line => line && ownLine.has(line.slice(0, 40)));

  if (taken.length > 0) {
    throw new Error(`${ref} took commits from develop made after the ${previous} release, so ${version} would ship `
      + `unreleased changes: ${taken.length} in total, the newest is ${taken[0].slice(0, 10)} ${taken[0].slice(41)}. `
      + 'A revert does not remove them. See .ai/RELEASES.md.');
  }
}

/**
 * Finds the commit a patch release is cut from: the LTS branch for an LTS patch, else the previous
 * release branch while it exists, else the release tag, which holds the released files either way.
 *
 * @param {object} options The input.
 * @param {string} options.version The patch version.
 * @param {boolean} options.isLts Whether the version belongs to an LTS line.
 * @param {string} options.mergeTarget The branch the release merges into.
 * @param {string} [options.develop] The develop ref.
 * @param {string} [options.cwd] The repository, with every branch under `origin/`.
 * @returns {{ref: string, sha: string, previous: string, extraCommits: Array<{sha: string, subject: string}>}}
 * The base, and the commits it has on top of the previous release.
 */
export function patchBase({ version, isLts, mergeTarget, develop = 'origin/develop', cwd = process.cwd() }) {
  const [major, minor] = parse(version);
  const newest = newestStable(git(cwd, 'tag', '--list', `${major}.${minor}.*`).split('\n'));

  if (newest !== null && compareVersions(newest, version) >= 0) {
    throw new Error(`${newest} is already released, so ${version} cannot be cut.`);
  }

  const { previous, commits } = previousCommits(cwd, version);
  const branch = isLts ? `origin/${mergeTarget}` : `origin/release/${previous}`;
  const branchSha = commitOf(cwd, branch);
  const isUsable = branchSha !== null && commits.some(commit => contains(cwd, commit, branchSha));

  if (isLts && !isUsable) {
    throw new Error(`${branch} does not contain the ${previous} release. Bring that release into the branch first.`);
  }

  const [ref, sha] = isUsable ? [branch, branchSha] : [previous, commitOf(cwd, `refs/tags/${previous}`)];

  refuseDevelopWork({ version, ref, previous, commits, develop, cwd });

  const log = git(cwd, 'log', '--no-merges', '--format=%H %s', sha, ...commits.map(commit => `^${commit}`));

  return {
    ref,
    sha,
    previous,
    extraCommits: log.split('\n').filter(Boolean).map(line => ({ sha: line.slice(0, 40), subject: line.slice(41) })),
  };
}

/**
 * Refuses a patch branch that does not continue the previous release, or that took work from
 * develop made after it. Either one would ship unreleased changes as a patch.
 *
 * @param {object} options The input.
 * @param {string} options.version The patch version.
 * @param {string} options.ref The release branch.
 * @param {string} [options.develop] The develop ref.
 * @param {string} [options.cwd] The repository.
 * @returns {string} The previous release the branch continues.
 */
export function checkPatchBranch({ version, ref, develop = 'origin/develop', cwd = process.cwd() }) {
  const { previous, commits } = previousCommits(cwd, version);

  // This check comes first: after a merge-back develop contains the release too, so containing it does
  // not prove where a branch was cut.
  refuseDevelopWork({ version, ref, previous, commits, develop, cwd });

  if (!commits.some(commit => contains(cwd, commit, ref))) {
    throw new Error(`${ref} does not contain the ${previous} release. Cut the branch again with \`cut-release\`.`);
  }

  return previous;
}

/**
 * Reads the state the decision depends on from npm and from origin.
 *
 * @param {string} version The version.
 * @returns {Promise<object>} The `resolveLine` state.
 */
async function readState(version) {
  const response = await fetch(DIST_TAGS_URL, { signal: AbortSignal.timeout(30000) });

  if (!response.ok) {
    throw new Error(`npm answered ${response.status} for ${DIST_TAGS_URL}, so the release line is unknown.`);
  }

  const { latest, rc } = await response.json();
  const heads = git(process.cwd(), 'ls-remote', '--heads', 'origin', 'refs/heads/lts/*');
  const tags = git(process.cwd(), 'ls-remote', '--tags', '--refs', 'origin', `refs/tags/${version.split('.')[0]}.*`);

  return {
    version,
    npmLatest: latest,
    npmRc: rc,
    ltsMajors: [...heads.matchAll(/refs\/heads\/lts\/(\d+)\.x$/gm)].map(([, major]) => Number(major)),
    majorTags: [...tags.matchAll(/refs\/tags\/(.+)$/gm)].map(([, tag]) => tag),
  };
}

/**
 * Prints step outputs, and writes them to $GITHUB_OUTPUT when the script runs in a workflow.
 *
 * @param {Record<string, string|boolean>} outputs The outputs.
 */
function writeOutputs(outputs) {
  const text = Object.entries(outputs).map(([name, value]) => `${name}=${value}\n`).join('');

  process.stdout.write(text);

  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, text);
  }
}

const writeLine = line => writeOutputs({
  'is-lts': line.isLts,
  'is-patch': line.isPatch,
  'merge-target': line.mergeTarget,
  'npm-tag': line.npmTag,
  'rc-npm-tag': line.rcNpmTag,
  'latest-version': line.latestVersion,
});

const COMMANDS = {
  resolve: async version => writeLine(resolveLine(await readState(version))),

  'first-rc': async version => writeLine(resolveFirstRc(await readState(version))),

  base: async(version) => {
    const line = resolveLine(await readState(version));

    if (!line.isPatch) {
      throw new Error(`${version} is a major or a minor. Start it with a GitHub pre-release named ${version}-rc. See .ai/RELEASES.md.`);
    }

    const { ref, sha, previous, extraCommits } = patchBase({ version, ...line });

    writeOutputs({ 'base-ref': ref, 'base-sha': sha, 'previous-version': previous, 'extra-commits': extraCommits.length });
    extraCommits.forEach(({ sha: commit, subject }) => console.error(`  on top of ${previous}: ${commit.slice(0, 10)} ${subject}`));
  },

  'check-branch': async(version, ref) => {
    writeOutputs({ 'previous-version': checkPatchBranch({ version, ref }) });
  },
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [command, version, ref] = process.argv.slice(2);

  if (!COMMANDS[command] || !version || (command === 'check-branch' && !ref)) {
    console.error('Usage: release-line.mjs resolve|first-rc|base <version>, or release-line.mjs check-branch <version> <ref>');
    process.exitCode = 1;
  } else {
    try {
      await COMMANDS[command](version, ref);
    } catch (error) {
      console.error(`::error::${error.message}`);
      process.exitCode = 1;
    }
  }
}
