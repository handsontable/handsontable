import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { repoRoot } from '../lib/repo-root.mjs';
import { job, steps } from '../lib/workflow-text.mjs';

const publishYml = fs.readFileSync(path.join(repoRoot(), '.github/workflows/publish.yml'), 'utf8');
const CONFLICTS = '*Merge into `master`*\n:warning: `release/19.1.0` has conflicts with `master`.'
  + ' Resolve them before the stable release.';

/**
 * The merge check lines of a notify job's Slack step, from the fetch to `esac`.
 *
 * @param {string} id The job id in publish.yml.
 * @returns {string} The shell snippet.
 */
function mergeCheck(id) {
  const step = steps(job(publishYml, id)).find(text => text.includes('name: Prepare and send Slack message'));
  const [snippet = ''] = step.match(/^ *git fetch --quiet origin master[\s\S]*?^ *esac$/m) ?? [];

  assert.match(snippet, /git merge-tree/, `no merge check found in ${id}`);

  return snippet.replace(/^ {10}/gm, '');
}

/**
 * Creates a repository with `master` (also as `origin/master`) and `release/19.1.0` checked out.
 *
 * @param {object} [options] The options.
 * @param {boolean} [options.conflict] Whether both branches change the same line.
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
 * Runs a job's merge check in a directory and returns the section it sets.
 *
 * @param {string} id The job id in publish.yml.
 * @param {string} cwd The directory.
 * @returns {string} `$MERGE_SECTION`.
 */
function run(id, cwd) {
  return execFileSync('bash', ['-e', '-c', `${mergeCheck(id)}\nprintf %s "$MERGE_SECTION"`], {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, RELEASE_BRANCH: 'release/19.1.0' },
    stdio: ['ignore', 'pipe', 'ignore'],
  });
}

['first-rc-notify', 'rc-notify'].forEach((id) => {
  test(`${id}: no section when the release branch merges cleanly`, () => {
    assert.equal(run(id, createRepo()), '');
  });

  test(`${id}: a conflict notice when it does not`, () => {
    assert.equal(run(id, createRepo({ conflict: true })), CONFLICTS);
  });

  test(`${id}: "skipped" instead of a clean result when git fails, without failing the step`, () => {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'merge-check-'));

    assert.match(run(id, cwd), /^\*Merge into `master`\*\n:grey_question: Merge check skipped \(git exit \d+\)\./);
  });
});
