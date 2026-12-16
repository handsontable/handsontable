import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { repoRoot } from '../lib/repo-root.mjs';

const SCRIPT = path.join(repoRoot(), '.github/scripts/release-merge-check.sh');
const CONFLICTS = '*Merge into `master`*\n:warning: `release/19.1.0` has conflicts with `master`.'
  + ' Resolve them before the stable release.';

const GIT_ENV = {
  ...process.env,
  GIT_CONFIG_GLOBAL: os.devNull,
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: 'release-merge-check test',
  GIT_AUTHOR_EMAIL: 'release-merge-check@test.invalid',
  GIT_COMMITTER_NAME: 'release-merge-check test',
  GIT_COMMITTER_EMAIL: 'release-merge-check@test.invalid',
};

delete GIT_ENV.GIT_DIR;
delete GIT_ENV.GIT_WORK_TREE;

/**
 * Creates a repository with `master` (also as `origin/<target>`) and `release/19.1.0` checked out.
 * Each file in `conflicting` gets a different change on both branches.
 *
 * @param {string[]} [conflicting] The files both branches change.
 * @param {string} [target] The branch the release merges into.
 * @returns {string} The repository directory.
 */
function createRepo(conflicting = [], target = 'master') {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'merge-check-'));
  const git = (...args) => execFileSync('git', args, { cwd, env: GIT_ENV, stdio: 'ignore' });
  const commit = (files, content) => {
    files.forEach(file => fs.writeFileSync(path.join(cwd, file), content));
    git('add', '.');
    git('commit', '-m', content);
  };

  git('init', '--initial-branch=master');
  commit(['CHANGELOG.md', 'README.md', 'pnpm-lock.yaml'], 'base\n');
  commit(['README.md', ...conflicting], 'hotfix\n');
  git('update-ref', `refs/remotes/origin/${target}`, 'master');
  git('checkout', '-b', 'release/19.1.0', 'HEAD~1');
  commit(['CHANGELOG.md', ...conflicting], 'release\n');

  return cwd;
}

/**
 * Runs the script in a directory. Throws when it exits with a non-zero code.
 *
 * @param {string} cwd The directory.
 * @param {string[]} [target] The merge target, when it is not the default.
 * @returns {string} What it prints.
 */
function run(cwd, ...target) {
  return execFileSync('bash', [SCRIPT, 'release/19.1.0', ...target], {
    cwd,
    env: GIT_ENV,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
}

test('prints nothing when the release branch merges cleanly', () => {
  assert.equal(run(createRepo()), '');
});

test('prints a conflict notice when it does not', () => {
  assert.equal(run(createRepo(['README.md'])), CONFLICTS);
});

test('checks an LTS patch against its LTS branch, and names that branch', () => {
  assert.equal(run(createRepo(['README.md'], 'lts/18.x'), 'lts/18.x'), CONFLICTS.replaceAll('`master`', '`lts/18.x`'));
  assert.equal(run(createRepo([], 'lts/18.x'), 'lts/18.x'), '');
});

test('prints nothing when pnpm-lock.yaml is the only conflict, as the stable merge resolves it', () => {
  assert.equal(run(createRepo(['pnpm-lock.yaml'])), '');
});

test('still prints the notice when pnpm-lock.yaml conflicts next to another file', () => {
  assert.equal(run(createRepo(['pnpm-lock.yaml', 'README.md'])), CONFLICTS);
});

test('prints "skipped" instead of nothing when git fails, and still exits 0', () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'merge-check-'));

  assert.match(run(cwd), /^\*Merge into `master`\*\n:grey_question: Merge check skipped \(git exit \d+\)\./);
});
