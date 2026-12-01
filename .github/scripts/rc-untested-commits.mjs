#!/usr/bin/env node

/**
 * Fails a release candidate build when the release branch moved after the run was dispatched.
 *
 * `rc-build` checks out the branch head and that tree is what gets published, while `rc-test`
 * tests `github.sha`, the commit the dispatch was created at. A run can wait a long time before it
 * starts, queued behind another RC run of the same branch, so merges that land meanwhile would
 * ship without passing the RC test gate. The only commits allowed on top of `github.sha` are the
 * version bumps that earlier RC runs pushed, which change version strings alone.
 *
 * Usage: git log --format='%H%x09%an%x09%s' "<dispatch sha>..HEAD" | node rc-untested-commits.mjs <version>
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const BUMP_AUTHOR = 'github-actions[bot]';

/**
 * Parse `git log --format='%H%x09%an%x09%s'` output.
 *
 * @param {string} log The log text, one commit per line.
 * @returns {Array<{sha: string, author: string, subject: string}>} The commits, in log order.
 */
export function parseLog(log) {
  return log.split('\n').filter(line => line.trim()).map((line) => {
    const [sha, author, ...subject] = line.split('\t');

    return { sha, author, subject: subject.join('\t') };
  });
}

/**
 * The commits that are not a version bump of an earlier RC run.
 *
 * @param {Array<{sha: string, author: string, subject: string}>} commits The commits on top of the dispatched commit.
 * @param {string} version The stable version the release candidates lead to, for example `19.1.0`.
 * @returns {Array<{sha: string, author: string, subject: string}>} The commits the RC test gate has not seen.
 */
export function untestedCommits(commits, version) {
  const prefix = `${version}-rc`;
  const isBump = ({ author, subject }) => author === BUMP_AUTHOR
    && subject.startsWith(prefix) && /^\d+$/.test(subject.slice(prefix.length));

  return commits.filter(commit => !isBump(commit));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [, , version] = process.argv;

  if (!version) {
    console.error('Usage: rc-untested-commits.mjs <version>, with `git log --format=%H%x09%an%x09%s` on stdin.');
    process.exit(1);
  }

  const untested = untestedCommits(parseLog(readFileSync(0, 'utf8')), version);

  if (untested.length > 0) {
    console.error('::error::The release branch moved after this run was dispatched, so the RC tests would not cover what gets published. Dispatch the run again from the new head.');
    untested.forEach(({ sha, author, subject }) => console.error(`  ${sha.slice(0, 10)} ${author}: ${subject}`));
    process.exit(1);
  }

  console.log('The release branch did not move since the dispatch.');
}
