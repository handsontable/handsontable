import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildMergeCheckSection, checkMerge, MAX_SECTION_TEXT } from '../slack-release-merge-check.mjs';
import { job, steps } from '../lib/workflow-text.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const SCRIPT = path.join(ROOT, '.github/scripts/slack-release-merge-check.mjs');
const publishYml = fs.readFileSync(path.join(ROOT, '.github/workflows/publish.yml'), 'utf8');
const HEADING = '*Merge into `master`*\n';

/**
 * Runs git in a directory.
 *
 * @param {string} cwd The repository directory.
 * @param {...string} args The git arguments.
 * @returns {string} The trimmed output.
 */
function git(cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
}

/**
 * Writes a file and commits it.
 *
 * @param {string} cwd The repository directory.
 * @param {string} file The file name.
 * @param {string} content The file content.
 */
function commitFile(cwd, file, content) {
  fs.writeFileSync(path.join(cwd, file), content);
  git(cwd, 'add', file);
  git(cwd, 'commit', '--quiet', '-m', `Change ${file}`);
}

/**
 * Creates a repository with `master` and `release/19.1.0` cut from it, both with
 * a `CHANGELOG.md` and a `package.json`.
 *
 * @returns {string} The repository directory.
 */
function createRepo() {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'merge-check-'));

  git(cwd, 'init', '--quiet', '--initial-branch=master');
  git(cwd, 'config', 'user.email', 'test@example.com');
  git(cwd, 'config', 'user.name', 'Test');
  commitFile(cwd, 'CHANGELOG.md', 'base\n');
  commitFile(cwd, 'package.json', '{ "version": "19.0.0" }\n');
  git(cwd, 'checkout', '--quiet', '-b', 'release/19.1.0');

  return cwd;
}

test('says the branch merges cleanly', () => {
  assert.equal(
    buildMergeCheckSection({ status: 'clean', branch: 'release/19.1.0', files: [] }),
    `${HEADING}:white_check_mark: \`release/19.1.0\` merges into \`master\` with no conflicts.`,
  );
});

test('lists the conflicted files', () => {
  assert.equal(
    buildMergeCheckSection({ status: 'conflicts', branch: 'release/19.1.0', files: ['CHANGELOG.md', 'a<b>.js'] }),
    [
      `${HEADING}:warning: \`release/19.1.0\` conflicts with \`master\` in 2 files.`
        + ' Resolve them before the stable release.',
      '• `CHANGELOG.md`',
      '• `a&lt;b&gt;.js`',
    ].join('\n'),
  );
});

test('says "1 file" for one conflict', () => {
  assert.match(
    buildMergeCheckSection({ status: 'conflicts', branch: 'release/19.1.0', files: ['CHANGELOG.md'] }),
    /in 1 file\. /,
  );
});

test('caps a long conflict list under the Slack limit', () => {
  const files = Array.from({ length: 300 }, (_, i) => `handsontable/src/plugins/plugin${i}/plugin${i}.ts`);
  const text = buildMergeCheckSection({ status: 'conflicts', branch: 'release/19.1.0', files });
  const shown = text.split('\n').filter(line => line.startsWith('• ')).length;

  assert.ok(text.length <= MAX_SECTION_TEXT, `section is ${text.length} characters`);
  assert.ok(shown > 0);
  assert.ok(text.endsWith(`\n…and ${300 - shown} more`));
  assert.match(text, /in 300 files\./);
});

test('says the check was skipped instead of claiming a clean merge', () => {
  assert.equal(
    buildMergeCheckSection({ status: 'skipped', branch: 'release/19.1.0', reason: '`origin/master` not found' }),
    `${HEADING}:grey_question: Check skipped: \`origin/master\` not found. See the run log.`,
  );
});

test('finds a clean merge', () => {
  const cwd = createRepo();

  commitFile(cwd, 'package.json', '{ "version": "19.1.0-rc1" }\n');
  git(cwd, 'checkout', '--quiet', 'master');
  commitFile(cwd, 'README.md', 'hotfix\n');

  assert.deepEqual(checkMerge('master', 'release/19.1.0', { cwd }), { status: 'clean', files: [] });
});

test('finds the conflicted files and leaves both branches untouched', () => {
  const cwd = createRepo();

  commitFile(cwd, 'CHANGELOG.md', 'release\n');
  commitFile(cwd, 'package.json', '{ "version": "19.1.0-rc1" }\n');
  const releaseSha = git(cwd, 'rev-parse', 'HEAD');

  git(cwd, 'checkout', '--quiet', 'master');
  commitFile(cwd, 'CHANGELOG.md', 'hotfix\n');
  commitFile(cwd, 'package.json', '{ "version": "19.0.1" }\n');
  const masterSha = git(cwd, 'rev-parse', 'HEAD');

  assert.deepEqual(checkMerge('master', 'release/19.1.0', { cwd }), {
    status: 'conflicts',
    files: ['CHANGELOG.md', 'package.json'],
  });
  assert.equal(git(cwd, 'rev-parse', 'master'), masterSha);
  assert.equal(git(cwd, 'rev-parse', 'release/19.1.0'), releaseSha);
  assert.equal(git(cwd, 'status', '--porcelain'), '');
});

test('skips when the base ref is missing', () => {
  const cwd = createRepo();

  assert.deepEqual(checkMerge('origin/master', 'HEAD', { cwd }), {
    status: 'skipped',
    files: [],
    reason: '`origin/master` not found',
  });
});

test('skips when git cannot merge the refs', () => {
  const cwd = createRepo();

  git(cwd, 'checkout', '--quiet', '--orphan', 'unrelated');
  commitFile(cwd, 'other.txt', 'x\n');

  const result = checkMerge('master', 'unrelated', { cwd });

  assert.equal(result.status, 'skipped');
  assert.match(result.reason, /^`git merge-tree` failed/);
});

test('the CLI prints a skipped section and exits 0 when a ref is missing', () => {
  const cwd = createRepo();
  const run = spawnSync(process.execPath, [SCRIPT, 'origin/master', 'HEAD', 'release/19.1.0'], {
    cwd,
    encoding: 'utf8',
  });

  assert.equal(run.status, 0, run.stderr);
  assert.equal(run.stdout, `${HEADING}:grey_question: Check skipped: \`origin/master\` not found. See the run log.`);
});

const expression = name => `$${'{{'} ${name} }}`;

[
  ['first-rc-notify', expression('needs.first-rc-build.outputs.release-branch')],
  ['rc-notify', expression('github.ref_name')],
].forEach(([notifyJob, branchExpression]) => {
  test(`${notifyJob} runs the merge check without failing the run and posts its section`, () => {
    const jobSteps = steps(job(publishYml, notifyJob));
    const checkout = jobSteps.findIndex(step => step.includes('uses: actions/checkout@'));
    const check = jobSteps.findIndex(step => step.includes('node .github/scripts/slack-release-merge-check.mjs'));
    const prepare = jobSteps.findIndex(step => step.includes('name: Prepare and send Slack message'));

    assert.ok(checkout >= 0 && checkout < check, 'checks out the repository before the merge check');
    assert.match(jobSteps[checkout], /fetch-depth: 0/);
    assert.ok(jobSteps[checkout].includes(`ref: ${branchExpression}`));
    assert.ok(check >= 0 && check < prepare, 'runs the merge check before the Slack message');
    assert.match(jobSteps[check], /id: merge-check/);
    assert.match(jobSteps[check], /continue-on-error: true/);
    assert.ok(jobSteps[check].includes('origin/master HEAD'));
    assert.match(jobSteps[prepare], /MERGE_SECTION: \$\{\{ steps\.merge-check\.outputs\.section \}\}/);
    assert.match(jobSteps[prepare], /--arg merge_section/);
    assert.match(jobSteps[prepare], /text: \$merge_section/);
  });
});

test('first-rc-notify still posts to Slack when its checkout or Node setup fails', () => {
  const jobSteps = steps(job(publishYml, 'first-rc-notify'));
  const prepare = jobSteps.findIndex(step => step.includes('name: Prepare and send Slack message'));

  jobSteps.slice(0, prepare).forEach((step) => {
    assert.match(step, /continue-on-error: true/, step.split('\n')[0]);
  });
});
