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
 * @param {Record<string, string>} [scenario.seed] Files the base commit also holds.
 * @param {string[][]} [scenario.moves] `git mv` pairs the head commit makes.
 * @param {string[]} [scenario.removes] Files the head commit deletes.
 * @param {Record<string, string>} [scenario.later] Files the base branch commits after the head forked.
 * @param {boolean} [scenario.mergeLater] Merge that later base commit into the head.
 * @param {(fork: string) => object} [scenario.envAt] Extra environment computed from the fork commit.
 * @returns {{status: number, stdout: string, stderr: string}} The run.
 */
function run({
  files = {}, pr = { body: '', labels: [] }, status = 'draft', env = {}, seed = {}, moves = [], removes = [], later = null,
  mergeLater = false, envAt = () => ({}),
} = {}) {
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
      ...seed,
    });
    git(root, 'add', '-A');
    git(root, 'commit', '-q', '-m', 'base');

    const fork = git(root, 'rev-parse', 'HEAD');

    git(root, 'checkout', '-q', '-b', 'head');
    for (const [from, to] of moves) {
      mkdirSync(path.dirname(path.join(root, to)), { recursive: true });
      git(root, 'mv', from, to);
    }
    for (const file of removes) {
      git(root, 'rm', '-q', file);
    }
    write(root, { 'src/a.ts': 'export const a = 2;\n', ...files });
    git(root, 'add', '-A');
    git(root, 'commit', '-q', '-m', 'head');

    if (later) {
      git(root, 'checkout', '-q', 'base');
      write(root, later);
      git(root, 'add', '-A');
      git(root, 'commit', '-q', '-m', 'base moves on');
      git(root, 'checkout', '-q', 'head');
      if (mergeLater) {
        git(root, 'merge', '-q', '--no-edit', 'base');
      }
    }

    const extra = {};

    if (pr) {
      extra.GATE_PR_FILE = path.join(root, '.git', 'pr.json');
      writeFileSync(extra.GATE_PR_FILE, JSON.stringify(pr));
    }

    const result = spawnSync('node', [CLI], {
      cwd: root,
      env: { ...GIT_ENV, GATE_BASE: 'base', GATE_MODE: 'block', GITHUB_ACTIONS: 'true', ...extra, ...env, ...envAt(fork) },
      encoding: 'utf8',
    });

    return { status: result.status, stdout: result.stdout, stderr: result.stderr };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

/**
 * Assert a red verdict: exit 1 with the ❌ verdict printed, and no crash on stderr. An exit code alone would also
 * pass for a CLI that throws.
 *
 * @param {{status: number, stdout: string, stderr: string}} result The run.
 */
function assertRed(result) {
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stdout, /^❌ This pull request changes something users/m, result.stdout);
  assert.doesNotMatch(result.stderr, /Error\b|\n\s+at /, result.stderr);
}

const BREAKING = { '.changelogs/14700.json': JSON.stringify({ type: 'removed', breaking: true }) };
const MANIFEST = 'codemod/versions/20.0.0/manifest.json';
const RULES = 'codemod/versions/20.0.0/rules/detect.json';
const A_RULE = { id: '20.0.0/a-rule', kind: 'detect', match: { regex: 'a' } };
const ANOTHER_RULE = { id: '20.0.0/another-rule', kind: 'detect', match: { regex: 'b' } };

/**
 * The text of a draft manifest that includes `rules/detect.json`.
 *
 * @param {object} [extra] Fields to add or replace.
 * @param {string} [space] The JSON indentation.
 * @returns {string} The manifest text.
 */
const manifest = (extra = {}, space = 0) => `${JSON.stringify({
  version: '20.0.0', from: '19.0', status: 'draft', guide: { url: 'https://example.com', source: GUIDE },
  include: ['rules/detect.json'], ...extra,
}, null, space)}\n`;
const rules = (...items) => `${JSON.stringify({ rules: items })}\n`;
const WITH_RULE = { [MANIFEST]: manifest(), [RULES]: rules(A_RULE) };

test('a pull request with no trigger passes', () => {
  const result = run();

  assert.equal(result.status, 0, result.stdout);
  assert.match(result.stdout, /✅ Pass: no `Breaking change` label/);
});

test('a breaking changelog entry with no rule fails in block mode and passes in warn mode', () => {
  const blocked = run({ files: BREAKING });
  const warned = run({ files: BREAKING, env: { GATE_MODE: 'warn' } });

  assertRed(blocked);
  assert.match(blocked.stdout, /\.changelogs\/14700\.json/);
  assert.match(blocked.stdout, /codemod\/versions\/20\.0\.0\/rules\//);
  assert.doesNotMatch(blocked.stdout, /19\.0\.0/, 'a released manifest is not a place for a new rule');
  assert.equal(warned.status, 0);
  assert.match(warned.stdout, /❌/);
});

test('the label in the pull request file fires, as a name or as a gh object', () => {
  assertRed(run({ pr: { body: '', labels: ['Breaking change'] } }));
  assertRed(run({ pr: { body: '', labels: [{ name: 'Breaking change' }] } }));
});

test('a rule in the draft passes, and so does the marker in the description', () => {
  const rule = run({ seed: WITH_RULE, files: { ...BREAKING, [RULES]: rules(A_RULE, ANOTHER_RULE) } });
  const marker = run({
    files: BREAKING,
    pr: { body: '[no codemod rule: the change moves a menu by pixels]', labels: [] },
  });

  assert.equal(rule.status, 0, rule.stdout);
  assert.match(rule.stdout, /changes the draft codemod \(`codemod\/versions\/20\.0\.0\/`\): `20\.0\.0\/another-rule`/);
  assert.equal(marker.status, 0, marker.stdout);
  assert.match(marker.stdout, /the change moves a menu by pixels/);
});

test('a new heading in the draft guide fires, and a prose edit does not', () => {
  const heading = run({ files: { [GUIDE]: `${GUIDE_TEXT}\n### 2. Another change\n` } });
  const prose = run({ files: { [GUIDE]: GUIDE_TEXT.replace('Text.', 'Other text.') } });

  assertRed(heading);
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

test('an unreadable pull request file fails the run in Actions, even with no trigger', () => {
  const result = run({ pr: null, env: { GATE_PR_FILE: '/nonexistent/pr.json' } });

  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stderr, /::error::codemod-rule-gate: could not read/);
});

test('outside Actions an unreadable pull request file is judged with no labels and no description', () => {
  const result = run({ pr: null, env: { GATE_PR_FILE: '/nonexistent/pr.json', GITHUB_ACTIONS: '' } });

  assert.equal(result.status, 0, result.stdout);
  assert.match(result.stderr, /could not read .*judging with no labels/);
});

const LATER_HEADING = { [GUIDE]: `${GUIDE_TEXT}\n### 2. A change of another pull request\n\nText.\n` };

test('a heading the base gained after the fork is not this pull request\'s, merged in or not', () => {
  assert.equal(run({ later: LATER_HEADING }).status, 0);

  const merged = run({ later: LATER_HEADING, mergeLater: true });

  assert.equal(merged.status, 0, merged.stdout);
  assert.match(merged.stdout, /✅ Pass: no `Breaking change` label/);
});

test('a stale base after a merge from the live base reads that merge as the pull request\'s own change', () => {
  // Why the job fetches the live base tip: diffed from the fork commit, the merged heading looks like ours.
  const stale = run({ later: LATER_HEADING, mergeLater: true, envAt: fork => ({ GATE_BASE: fork }) });

  assertRed(stale);
  assert.match(stale.stdout, /A change of another pull request/);
});

test('a rule file moved out of the draft does not answer a breaking entry, and one moved in and included does', () => {
  const parked = 'codemod/parked/detect.json';

  assertRed(run({ seed: WITH_RULE, files: BREAKING, moves: [[RULES, parked]] }));
  assert.equal(run({
    seed: { [MANIFEST]: manifest({ include: [] }), [parked]: rules(A_RULE) },
    files: { ...BREAKING, [MANIFEST]: manifest() },
    moves: [[parked, RULES]],
  }).status, 0);
});

test('a reformatted manifest, a reordered rule, or a removed rule does not answer a breaking entry', () => {
  const seed = { [MANIFEST]: manifest(), [RULES]: rules(A_RULE, ANOTHER_RULE) };

  assertRed(run({ seed, files: { ...BREAKING, [MANIFEST]: manifest({}, 4) } }));
  assertRed(run({ seed, files: { ...BREAKING, [RULES]: rules(ANOTHER_RULE, A_RULE) } }));
  assertRed(run({ seed, files: { ...BREAKING, [RULES]: rules(A_RULE) } }));
  assert.equal(run({ seed, files: { ...BREAKING, [RULES]: rules(A_RULE, { ...ANOTHER_RULE, severity: 'review' }) } })
    .status, 0, 'an edited rule answers');
  assert.equal(run({ seed, files: { ...BREAKING, [MANIFEST]: manifest({
    notAutomated: [{ guide: 'a-change', heading: 'A change', kind: 'behavior', reason: 'No pattern finds it.' }],
  }) } }).status, 0, 'a new entry answers');
});

test('a rule the base gained after the fork is not this pull request\'s answer', () => {
  // Why the diff is base...head: base..head would read the base's later rule as the pull request removing it,
  // and a two-dot diff of the manifest as a change of the pull request's own.
  const result = run({ seed: WITH_RULE, files: BREAKING, later: { [RULES]: rules(A_RULE, ANOTHER_RULE) } });

  assertRed(result);
});

test('a changelog entry the base edited after the fork is not this pull request\'s trigger', () => {
  // Why the diff is base...head: base..head lists every file the base changed since the fork as the pull
  // request's own, and the gate would read another pull request's breaking entry at the head.
  const entry = '.changelogs/14600.json';
  const result = run({
    seed: { [entry]: JSON.stringify({ title: 'Removed a thing', type: 'removed', breaking: true }) },
    later: { [entry]: JSON.stringify({ title: 'Removed the thing.', type: 'removed', breaking: true }) },
  });

  assert.equal(result.status, 0, result.stdout);
  assert.match(result.stdout, /✅ Pass: no `Breaking change` label/);
});

test('a rule the base dropped after the fork is not this pull request\'s answer either', () => {
  // The answer is read from the merge-base: against the live tip, the dropped rule would read as one the
  // pull request adds.
  const seed = { [MANIFEST]: manifest(), [RULES]: rules(A_RULE, ANOTHER_RULE) };
  const result = run({ seed, files: BREAKING, later: { [RULES]: rules(A_RULE) } });

  assertRed(result);
});

test('a pull request that marks the draft released, deletes it, or breaks it is still judged against it', () => {
  assertRed(run({ seed: WITH_RULE, files: { ...BREAKING, [MANIFEST]: manifest({ status: 'released' }) } }));
  assertRed(run({ seed: WITH_RULE, files: { ...BREAKING, [MANIFEST]: '{ not json' } }));
});

test('a guide prose edit is judged against the merge-base, not a base that gained a heading later', () => {
  const prose = { [GUIDE]: GUIDE_TEXT.replace('Text.', 'Other text.') };
  const result = run({ files: prose, later: LATER_HEADING });

  assert.equal(result.status, 0, result.stdout);
  assert.match(result.stdout, /✅ Pass: no `Breaking change` label/);
});

test('a draft manifest that does not parse at the head warns', () => {
  const result = run({ files: { ...BREAKING, [MANIFEST]: '{ not json' } });

  assert.match(result.stderr, /::warning::codemod-rule-gate: could not parse codemod\/versions\/20\.0\.0\/manifest\.json at the head/);
});

test('a draft the base gained after the fork does not judge a pull request whose tree has none', () => {
  // The drafts are read at the merge-base and the head, never at the live tip.
  const result = run({ files: BREAKING, status: 'released', later: { [MANIFEST]: manifest() } });

  assert.equal(result.status, 0, result.stdout);
  assert.match(result.stdout, /Skipped: no `codemod\/versions/);
});

test('a pull request that drops or repoints the draft guide still has its new heading judged', () => {
  const heading = { [GUIDE]: `${GUIDE_TEXT}\n### 2. Another change\n` };
  const { guide, ...noGuide } = JSON.parse(manifest());

  assert.ok(guide);
  assertRed(run({ seed: WITH_RULE, files: { ...heading, [MANIFEST]: `${JSON.stringify(noGuide)}\n` } }));
  assertRed(run({
    seed: WITH_RULE,
    files: { ...heading, [MANIFEST]: manifest({ guide: { url: 'https://example.com', source: 'docs/other.md' } }) },
  }));

  // The marker answers a removed section, never an added one: repointing must not turn the new heading into a removal.
  const marker = { body: '[no codemod rule: an earlier pull request covered it]', labels: [] };
  const repointed = run({
    seed: WITH_RULE, pr: marker,
    files: { ...heading, [MANIFEST]: manifest({ guide: { url: 'https://example.com', source: 'docs/other.md' } }) },
  });
  const dropped = run({ seed: WITH_RULE, pr: marker, files: { ...heading, [MANIFEST]: `${JSON.stringify(noGuide)}\n` } });

  assertRed(repointed);
  assert.match(repointed.stdout, /but the guide gains a section/);
  assertRed(dropped);
  assert.match(dropped.stdout, /but the guide gains a section/);
});

test('a renamed guide with the same headings is no new section, and neither is a delete and an add', () => {
  const moved = 'docs/content/guides/upgrade-and-migration/migrating-from-19.0-to-20.0/moved.md';
  const repointed = manifest({ guide: { url: 'https://example.com', source: moved } });
  const renamed = run({ seed: WITH_RULE, moves: [[GUIDE, moved]], files: { [MANIFEST]: repointed } });

  assert.equal(renamed.status, 0, renamed.stdout);
  assert.match(renamed.stdout, /✅ Pass: no `Breaking change` label/);

  // Rewritten enough that git does not pair the two files: still the same headings.
  const rewritten = `${GUIDE_TEXT}\n${Array.from({ length: 80 }, (_, i) => `New paragraph ${i} of the moved guide.`).join('\n\n')}\n`;
  const pairless = run({ seed: WITH_RULE, removes: [GUIDE], files: { [moved]: rewritten, [MANIFEST]: repointed } });

  assert.equal(pairless.status, 0, pairless.stdout);
  assert.match(pairless.stdout, /✅ Pass: no `Breaking change` label/);
});

test('rule files of shapes the codemod loader rejects are no answer and no crash', () => {
  const objectRules = run({ seed: WITH_RULE, files: { [RULES]: `${JSON.stringify({ rules: { id: 'x' } })}\n` } });

  assert.equal(objectRules.status, 0, objectRules.stdout);
  assert.equal(objectRules.stderr, '');
  assertRed(run({ seed: WITH_RULE, files: { ...BREAKING, [RULES]: `${JSON.stringify([A_RULE, ANOTHER_RULE])}\n` } }));
  assertRed(run({ seed: WITH_RULE, files: { ...BREAKING, [RULES]: rules(A_RULE, null, 'x') } }));
});

test('an include path with a ./ prefix is read like the loader reads it', () => {
  const result = run({
    seed: WITH_RULE,
    files: {
      ...BREAKING,
      [MANIFEST]: manifest({ include: ['rules/detect.json', './rules/new.json'] }),
      'codemod/versions/20.0.0/rules/new.json': rules(ANOTHER_RULE),
    },
  });

  assert.equal(result.status, 0, result.stdout);
  assert.match(result.stdout, /`20\.0\.0\/another-rule`/);
});
