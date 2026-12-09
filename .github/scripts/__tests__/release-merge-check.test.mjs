import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { repoRoot } from '../lib/repo-root.mjs';

const SCRIPT = path.join(repoRoot(), '.github/scripts/release-merge-check.sh');

/**
 * Creates a repository with `master` (also as `origin/master`) and `release/19.1.0` checked out.
 *
 * @param {object} [options] The options.
 * @param {boolean} [options.conflict] Whether both branches change the same file.
 * @returns {string} The repository directory.
 */
function createRepo({ conflict = false } = {}) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'merge-check-'));
  const git = (...args) => execFileSync('git', args, { cwd, stdio: 'ignore' });
  const commit = (file, content) => {
    fs.writeFileSync(path.join(cwd, file), content);
    git('add', file);
    git('-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-m', file);
  };

  git('init', '--initial-branch=master');
  commit('CHANGELOG.md', 'base\n');
  commit('README.md', 'hotfix\n');
  git('update-ref', 'refs/remotes/origin/master', 'master');
  git('checkout', '-b', 'release/19.1.0', 'HEAD~1');
  commit(conflict ? 'README.md' : 'CHANGELOG.md', 'release\n');

  return cwd;
}

/**
 * Runs the script in a directory. Throws when it exits with a non-zero code.
 *
 * @param {string} cwd The directory.
 * @returns {string} What it prints.
 */
function run(cwd) {
  return execFileSync('bash', [SCRIPT, 'release/19.1.0'], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
}

test('prints nothing when the release branch merges cleanly', () => {
  assert.equal(run(createRepo()), '');
});

test('prints a conflict notice when it does not', () => {
  assert.equal(
    run(createRepo({ conflict: true })),
    '*Merge into `master`*\n:warning: `release/19.1.0` has conflicts with `master`. Resolve them before the stable release.',
  );
});

test('prints "skipped" instead of nothing when git fails, and still exits 0', () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'merge-check-'));

  assert.match(run(cwd), /^\*Merge into `master`\*\n:grey_question: Merge check skipped \(git exit \d+\)\./);
});
