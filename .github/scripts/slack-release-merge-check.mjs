import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { escapeMrkdwn } from './slack-rc-commits.mjs';

const HEADING = '*Merge into `master`*\n';

/**
 * Builds the "Merge into master" section text of the RC Slack message.
 *
 * @param {object} options The section input.
 * @param {'clean'|'conflicts'|'skipped'} options.status The result of `checkMerge()`.
 * @param {string} options.branch The release branch.
 * @param {string} [options.reason] Why the check was skipped.
 * @returns {string}
 */
export function buildMergeCheckSection({ status, branch, reason = '' }) {
  if (status === 'clean') {
    return `${HEADING}:white_check_mark: \`${branch}\` merges into \`master\` with no conflicts.`;
  }

  if (status === 'conflicts') {
    return `${HEADING}:warning: \`${branch}\` has conflicts with \`master\`. Resolve them before the stable release.`;
  }

  return `${HEADING}:grey_question: Check skipped: ${reason || 'unknown error'}. See the run log.`;
}

/**
 * Tells whether a ref names a commit in the repository.
 *
 * @param {string} ref The ref to check.
 * @param {string} cwd The repository directory.
 * @returns {boolean}
 */
function refExists(ref, cwd) {
  const run = spawnSync('git', ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], { cwd, stdio: 'ignore' });

  return run.status === 0;
}

/**
 * Merges `head` into `base` in memory with `git merge-tree --write-tree`. Git writes only
 * loose objects: no ref, index, or working tree file changes.
 *
 * @param {string} base The ref to merge into, for example `origin/master`.
 * @param {string} head The ref to merge, for example `HEAD` on the release branch.
 * @param {object} [options] The options.
 * @param {string} [options.cwd] The repository directory.
 * @returns {{status: 'clean'|'conflicts'|'skipped', reason?: string}}
 */
export function checkMerge(base, head, { cwd = process.cwd() } = {}) {
  const missing = [base, head].find(ref => !refExists(ref, cwd));

  if (missing) {
    return { status: 'skipped', reason: `\`${missing}\` not found` };
  }

  const run = spawnSync('git', ['merge-tree', '--write-tree', '--quiet', base, head], { cwd, encoding: 'utf8' });

  if (run.status === 0) {
    return { status: 'clean' };
  }

  if (run.status === 1) {
    return { status: 'conflicts' };
  }

  const detail = (run.stderr || run.error?.message || '').trim().split('\n')[0];
  const suffix = detail ? ` (${escapeMrkdwn(detail)})` : '';

  return { status: 'skipped', reason: `\`git merge-tree\` failed${suffix}` };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const [base, head, branch] = process.argv.slice(2);

  if (!base || !head || !branch) {
    process.stderr.write('Usage: node slack-release-merge-check.mjs <base-ref> <head-ref> <release-branch>\n');
    process.exitCode = 1;
  } else {
    const result = checkMerge(base, head);

    process.stderr.write(`Merge check of ${head} into ${base}: ${JSON.stringify(result)}\n`);
    process.stdout.write(buildMergeCheckSection({ ...result, branch }));
  }
}
