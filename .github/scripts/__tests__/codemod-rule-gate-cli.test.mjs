import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { repoRoot } from '../lib/repo-root.mjs';

// End-to-end runs of the codemod rule gate CLI against a throwaway git repository, with the environment
// the `codemod-rule` job in checks.yml hands it (GATE_BASE = the live base tip, GATE_PR_FILE = the live
// body and labels, GATE_MODE = block). The lib tests pin the decision on synthetic inputs; these pin what
// git and the pull request file feed it: the draft manifests, the changelog entries at the head, and the
// draft guide at the merge-base and the head.

const CLI = path.join(repoRoot(), '.github/scripts/codemod-rule-gate.mjs');
const GUIDE = 'docs/guide/migrating.md';
const GUIDE_TEXT = '# Migrating\n\n## Changes\n\n### 1. One change\n\nText.\n';

/**
 * A git environment that ignores the developer's own configuration and any variable a hook exports.
 */
const GIT_ENV = (() => {
  const env = {
    ...process.env,
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 'Codemod Gate Test',
    GIT_AUTHOR_EMAIL: 'codemod-gate@test.invalid',
    GIT_COMMITTER_NAME: 'Codemod Gate Test',
    GIT_COMMITTER_EMAIL: 'codemod-gate@test.invalid',
  };

  for (const name of ['GIT_DIR', 'GIT_WORK_TREE', 'GATE_BASE', 'GATE_BASE_REF', 'GATE_HEAD', 'GATE_MODE',
    'GATE_PR_FILE', 'GITHUB_ACTIONS']) {
    delete env[name];
  }

  return env;
})();

/**
 * Run git in the repository.
 *
 * @param {string} cwd The repository root.
 * @param {...string} args Git arguments.
 * @returns {string} Trimmed stdout.
 */
function git(cwd, ...args) {
  return execFileSync('git', args, { cwd, env: GIT_ENV, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

/**
 * Write files under the repository, creating their directories.
 *
 * @param {string} root The repository root.
 * @param {Record<string, string>} files Repo-relative path to content.
 */
function write(root, files) {
  for (const [file, content] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), content);
  }
}

/**
 * Build a repository whose `base` branch holds a draft manifest and its guide, and whose `head` branch adds
 * the given files on top, then run the CLI on it.
 *
 * @param {object} scenario The scenario.
 * @param {Record<string, string>} [scenario.files] Files the head commit writes.
 * @param {object|null} [scenario.pr] The pull request file, or null for none.
 * @param {string} [scenario.status] The status of the manifest on both branches.
 * @param {object} [scenario.env] Extra environment.
 * @returns {{status: number, stdout: string, stderr: string}} The run.
 */
function run({ files = {}, pr = { body: '', labels: [] }, status = 'draft', env = {} } = {}) {
  const root = mkdtempSync(path.join(tmpdir(), 'codemod-rule-gate-'));

  try {
    git(root, 'init', '-q', '-b', 'base');
    write(root, {
      'codemod/versions/20.0.0/manifest.json': JSON.stringify({
        version: '20.0.0', from: '19.0', status, guide: { url: 'https://example.com', source: GUIDE }, rules: [],
      }),
      'codemod/versions/19.0.0/manifest.json': JSON.stringify({ version: '19.0.0', status: 'released', rules: [] }),
      [GUIDE]: GUIDE_TEXT,
      'src/a.ts': 'export const a = 1;\n',
    });
    git(root, 'add', '-A');
    git(root, 'commit', '-q', '-m', 'base');
    git(root, 'checkout', '-q', '-b', 'head');
    write(root, { 'src/a.ts': 'export const a = 2;\n', ...files });
    git(root, 'add', '-A');
    git(root, 'commit', '-q', '-m', 'head');

    const extra = {};

    if (pr) {
      extra.GATE_PR_FILE = path.join(root, '.git', 'pr.json');
      writeFileSync(extra.GATE_PR_FILE, JSON.stringify(pr));
    }

    const result = spawnSync('node', [CLI], {
      cwd: root,
      env: { ...GIT_ENV, GATE_BASE: 'base', GATE_MODE: 'block', GITHUB_ACTIONS: 'true', ...extra, ...env },
      encoding: 'utf8',
    });

    return { status: result.status, stdout: result.stdout, stderr: result.stderr };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const BREAKING = { '.changelogs/14700.json': JSON.stringify({ type: 'removed', breaking: true }) };

test('a pull request with no trigger passes', () => {
  const result = run();

  assert.equal(result.status, 0, result.stdout);
  assert.match(result.stdout, /✅ Pass: no `Breaking change` label/);
});

test('a breaking changelog entry with no rule fails in block mode and passes in warn mode', () => {
  const blocked = run({ files: BREAKING });
  const warned = run({ files: BREAKING, env: { GATE_MODE: 'warn' } });

  assert.equal(blocked.status, 1, blocked.stdout);
  assert.match(blocked.stdout, /\.changelogs\/14700\.json/);
  assert.match(blocked.stdout, /codemod\/versions\/20\.0\.0\/rules\//);
  assert.doesNotMatch(blocked.stdout, /19\.0\.0/, 'a released manifest is not a place for a new rule');
  assert.equal(warned.status, 0);
  assert.match(warned.stdout, /❌/);
});

test('the label in the pull request file fires, as a name or as a gh object', () => {
  assert.equal(run({ pr: { body: '', labels: ['Breaking change'] } }).status, 1);
  assert.equal(run({ pr: { body: '', labels: [{ name: 'Breaking change' }] } }).status, 1);
});

test('a rule in the draft passes, and so does the marker in the description', () => {
  const rule = run({
    files: { ...BREAKING, 'codemod/versions/20.0.0/rules/detect.json': '{"rules":[]}\n' },
  });
  const marker = run({
    files: BREAKING,
    pr: { body: '[no codemod rule: the change moves a menu by pixels]', labels: [] },
  });

  assert.equal(rule.status, 0, rule.stdout);
  assert.match(rule.stdout, /changes the draft codemod/);
  assert.equal(marker.status, 0, marker.stdout);
  assert.match(marker.stdout, /the change moves a menu by pixels/);
});

test('a new heading in the draft guide fires, and a prose edit does not', () => {
  const heading = run({ files: { [GUIDE]: `${GUIDE_TEXT}\n### 2. Another change\n` } });
  const prose = run({ files: { [GUIDE]: GUIDE_TEXT.replace('Text.', 'Other text.') } });

  assert.equal(heading.status, 1, heading.stdout);
  assert.match(heading.stdout, /\+ ### Another change/);
  assert.equal(prose.status, 0, prose.stdout);
});

test('a head with no draft manifest is skipped', () => {
  const result = run({ files: BREAKING, status: 'released' });

  assert.equal(result.status, 0, result.stdout);
  assert.match(result.stdout, /Skipped: no `codemod\/versions/);
});

test('a pull request into a release branch is skipped', () => {
  const result = run({ files: BREAKING, env: { GATE_BASE_REF: 'release/20.0.0' } });

  assert.equal(result.status, 0, result.stdout);
  assert.match(result.stdout, /Skipped: a pull request into `release\/20\.0\.0`/);
});

test('an unknown base is a tooling gap: skipped with a warning, never a block', () => {
  const result = run({ files: BREAKING, env: { GATE_BASE: 'no-such-ref' } });

  assert.equal(result.status, 0);
  assert.match(result.stdout, /skipped/);
  assert.match(result.stderr, /::warning title=Codemod rule gate skipped::/);
});

test('an unreadable pull request file is judged with no labels and no description, and warns', () => {
  const result = run({ files: BREAKING, pr: null, env: { GATE_PR_FILE: '/nonexistent/pr.json' } });

  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stderr, /::warning::codemod-rule-gate: could not read/);
});
