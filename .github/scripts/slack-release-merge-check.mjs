import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { escapeMrkdwn } from './slack-rc-commits.mjs';

export const MAX_SECTION_TEXT = 3000;

const HEADING = '*Merge into `master`*\n';

/**
 * Builds the "Merge into master" section text of the RC Slack message. Slack rejects a
 * section text over 3000 characters, so a long conflict list stops at the last file that
 * fits and ends with a count of the rest.
 *
 * @param {object} options The section input.
 * @param {'clean'|'conflicts'|'skipped'} options.status The result of `checkMerge()`.
 * @param {string} options.branch The release branch.
 * @param {string[]} [options.files] The conflicted files.
 * @param {string} [options.reason] Why the check was skipped.
 * @returns {string}
 */
export function buildMergeCheckSection({ status, branch, files = [], reason = '' }) {
  if (status === 'clean') {
    return `${HEADING}:white_check_mark: \`${branch}\` merges into \`master\` with no conflicts.`;
  }

  if (status !== 'conflicts') {
    return `${HEADING}:grey_question: Check skipped: ${reason || 'unknown error'}. See the run log.`;
  }

  const count = `${files.length} ${files.length === 1 ? 'file' : 'files'}`;
  const intro = `${HEADING}:warning: \`${branch}\` conflicts with \`master\` in ${count}.`
    + ' Resolve them before the stable release.';
  const lines = files.map(file => `• \`${escapeMrkdwn(file)}\``);
  let shown = lines.length;
  let text = [intro, ...lines].join('\n');

  while (text.length > MAX_SECTION_TEXT && shown > 0) {
    shown -= 1;
    text = `${[intro, ...lines.slice(0, shown)].join('\n')}\n…and ${lines.length - shown} more`;
  }

  return text;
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
 * @returns {{status: 'clean'|'conflicts'|'skipped', files: string[], reason?: string}}
 */
export function checkMerge(base, head, { cwd = process.cwd() } = {}) {
  const missing = [base, head].find(ref => !refExists(ref, cwd));

  if (missing) {
    return { status: 'skipped', files: [], reason: `\`${missing}\` not found` };
  }

  const run = spawnSync('git', ['merge-tree', '--write-tree', '--name-only', '--no-messages', base, head], {
    cwd,
    encoding: 'utf8',
  });

  if (run.status === 0) {
    return { status: 'clean', files: [] };
  }

  if (run.status === 1) {
    const files = [...new Set(run.stdout.split('\n').slice(1).filter(Boolean))];

    return { status: 'conflicts', files };
  }

  const detail = (run.stderr || run.error?.message || '').trim().split('\n')[0];
  const suffix = detail ? ` (${escapeMrkdwn(detail)})` : '';

  return { status: 'skipped', files: [], reason: `\`git merge-tree\` failed${suffix}` };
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
