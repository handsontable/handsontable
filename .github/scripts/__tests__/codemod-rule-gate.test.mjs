import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  MARKER, evaluateCodemodRuleGate, guideHeadings, isSkippedBase, markerReason, renderVerdict,
} from '../lib/codemod-rule-gate.mjs';
import { repoRoot } from '../lib/repo-root.mjs';

// The codemod rule gate: a pull request that a reader of the next release has to react to (the
// `Breaking change` label, a changelog entry that says `breaking` or `deprecated`, a new or changed
// heading of the draft migration guide) also changes the draft codemod manifest or its rules, or it says
// why not with `[no codemod rule: <reason>]` in the description.

const GUIDE = 'docs/content/guides/upgrade-and-migration/migrating-from-19.0-to-20.0/migrating-from-19.0-to-20.0.md';
const DRAFT = { dir: 'codemod/versions/20.0.0', version: '20.0.0', guideSource: GUIDE };
const GUIDE_TEXT = [
  '---',
  'title: Migrating from 19.0 to 20.0',
  '---',
  '',
  '# Migrating from 19.0 to 20.0',
  '',
  '## Changes in specific features',
  '',
  '### 1. The list editors edit in a single-line input',
  '',
  'Some text.',
  '',
  '```bash',
  '## a shell comment in an example, not a heading',
  '```',
  '',
].join('\n');

/**
 * The gate's inputs for a pull request into develop with nothing in it, with the given overrides.
 *
 * @param {object} overrides Fields to replace.
 * @returns {object} The inputs.
 */
function pr(overrides = {}) {
  return {
    baseRef: 'develop',
    labels: [],
    body: '',
    changes: [],
    changelogEntries: [],
    drafts: [DRAFT],
    guides: [],
    ...overrides,
  };
}

const change = (path, status = 'M') => ({ status, oldPath: path, path });
const BREAKING_ENTRY = { path: '.changelogs/14700.json', entry: { type: 'removed', breaking: true } };
const DEPRECATED_ENTRY = { path: '.changelogs/14701.json', entry: { type: 'deprecated', breaking: false } };
const FIXED_ENTRY = { path: '.changelogs/14702.json', entry: { type: 'fixed', breaking: false } };
const NEW_SECTION = GUIDE_TEXT.replace('Some text.', 'Some text.\n\n### 2. The fooBar option is removed\n');

test('a pull request with no trigger passes', () => {
  const result = evaluateCodemodRuleGate(pr({
    changes: [change('handsontable/src/core.ts'), change(FIXED_ENTRY.path, 'A')],
    changelogEntries: [FIXED_ENTRY],
  }));

  assert.equal(result.pass, true);
  assert.equal(result.reason, 'no-trigger');
  assert.deepEqual(result.triggers, []);
});

test('each trigger alone fails a pull request that changes no rule', () => {
  const cases = {
    label: pr({ labels: ['Breaking change'] }),
    breaking: pr({ changes: [change(BREAKING_ENTRY.path, 'A')], changelogEntries: [BREAKING_ENTRY] }),
    deprecated: pr({ changes: [change(DEPRECATED_ENTRY.path, 'A')], changelogEntries: [DEPRECATED_ENTRY] }),
    heading: pr({ changes: [change(GUIDE)], guides: [{ source: GUIDE, base: GUIDE_TEXT, head: NEW_SECTION }] }),
  };

  for (const [type, input] of Object.entries(cases)) {
    const result = evaluateCodemodRuleGate(input);

    assert.equal(result.pass, false, type);
    assert.equal(result.reason, 'missing-rule', type);
    assert.deepEqual(result.triggers.map(trigger => trigger.type), [type], type);
  }
});

test('the label matches by name, in any letter case, and no other label fires', () => {
  assert.equal(evaluateCodemodRuleGate(pr({ labels: ['breaking change'] })).pass, false);
  assert.equal(evaluateCodemodRuleGate(pr({ labels: ['Breaking'] })).pass, true);
  assert.equal(evaluateCodemodRuleGate(pr({ labels: ['Requires Manual QA'] })).pass, true);
});

test('a changelog entry fires only when the pull request adds or edits it', () => {
  // A file the diff deletes is not an entry of this pull request, and an entry the CLI could not read
  // (`entry: null`) carries no flag to judge.
  assert.equal(evaluateCodemodRuleGate(pr({
    changes: [change(BREAKING_ENTRY.path, 'D')],
    changelogEntries: [BREAKING_ENTRY],
  })).pass, true);
  assert.equal(evaluateCodemodRuleGate(pr({
    changes: [change(BREAKING_ENTRY.path, 'A')],
    changelogEntries: [{ path: BREAKING_ENTRY.path, entry: null }],
  })).pass, true);
  assert.equal(evaluateCodemodRuleGate(pr({
    changes: [change(BREAKING_ENTRY.path, 'M')],
    changelogEntries: [BREAKING_ENTRY],
  })).pass, false);
});

test('a guide edit fires only when its headings change, never for prose or a comment in a code block', () => {
  const prose = GUIDE_TEXT.replace('Some text.', 'Some other text.');
  const inFence = GUIDE_TEXT.replace('## a shell comment', '## another shell comment');
  const renamed = GUIDE_TEXT.replace('edit in a single-line input', 'edit in a one-line input');
  const added = { source: GUIDE, base: null, head: GUIDE_TEXT };
  const judge = guide => evaluateCodemodRuleGate(pr({ changes: [change(GUIDE)], guides: [guide] }));

  assert.equal(judge({ source: GUIDE, base: GUIDE_TEXT, head: prose }).pass, true);
  assert.equal(judge({ source: GUIDE, base: GUIDE_TEXT, head: inFence }).pass, true);
  assert.equal(judge({ source: GUIDE, base: GUIDE_TEXT, head: renamed }).pass, false);
  assert.equal(judge({ source: GUIDE, base: GUIDE_TEXT, head: GUIDE_TEXT.replace('### 1.', '### 2.') }).pass, true,
    'a renumbered change keeps its anchor');
  assert.equal(judge({ source: GUIDE, base: GUIDE_TEXT, head: GUIDE_TEXT.replace('list editors', '`list editors`') }).pass,
    true, 'a code span keeps the anchor the docs site gives the heading');
  assert.equal(judge({ source: GUIDE, base: GUIDE_TEXT, head: GUIDE_TEXT.replace('### 1.', '## 1.') }).pass, false,
    'a heading that changes its level is another section');
  assert.equal(judge(added).pass, false, 'a new guide brings new headings');
});

test('a heading removed or copied fires, and a swap of two sections does not', () => {
  const two = `${GUIDE_TEXT}\n### 2. The fooBar option is removed\n\nText.\n`;
  const swapped = `${GUIDE_TEXT.replace('### 1. The list editors edit in a single-line input', '### 2. The fooBar option is removed')
  }\n### 1. The list editors edit in a single-line input\n\nText.\n`;
  const copied = `${two}\n### 3. The fooBar option is removed\n`;
  const judge = head => evaluateCodemodRuleGate(pr({ changes: [change(GUIDE)], guides: [{ source: GUIDE, base: two, head }] }));
  const removed = judge(GUIDE_TEXT);

  assert.equal(removed.pass, false);
  assert.match(removed.triggers[0].detail, /- ### The fooBar option is removed/);
  assert.equal(judge(swapped).pass, true, 'a move changes no anchor');
  assert.equal(judge(copied).pass, false, 'a second copy is a new section');
});

test('a new section of the guide takes a rule or an entry, never the marker; a removed one may take the marker', () => {
  const body = '[no codemod rule: an earlier pull request covered it]';
  const judge = guide => evaluateCodemodRuleGate(pr({ body, changes: [change(GUIDE)], guides: [guide] }));
  const added = judge({ source: GUIDE, base: GUIDE_TEXT, head: NEW_SECTION });
  const removed = judge({ source: GUIDE, base: NEW_SECTION, head: GUIDE_TEXT });

  assert.equal(added.pass, false);
  assert.equal(added.markerRefused, true);
  assert.match(renderVerdict(added), /but the guide gains a section/);
  assert.equal(removed.pass, true);
  assert.equal(removed.reason, 'marker');
  assert.equal(evaluateCodemodRuleGate(pr({ body, labels: ['Breaking change'] })).pass, true,
    'a label alone may take the marker');

  const withLabel = evaluateCodemodRuleGate(pr({
    body, labels: ['Breaking change'], changes: [change(GUIDE)], guides: [{ source: GUIDE, base: GUIDE_TEXT, head: NEW_SECTION }],
  }));

  assert.equal(withLabel.pass, false, 'a new section refuses the marker beside another trigger too');
  assert.equal(withLabel.markerRefused, true);

  const two = `${GUIDE_TEXT}\n### 2. The fooBar option is removed\n`;
  const copied = judge({ source: GUIDE, base: two, head: `${two}\n### 3. The fooBar option is removed\n` });

  assert.equal(copied.markerRefused, true, 'a second copy of a heading is a new section');
  assert.match(copied.triggers[0].detail, /\(\+ ### The fooBar option is removed\)/);
});

test('the marker reason may hold one level of brackets', () => {
  const nested = evaluateCodemodRuleGate(pr({
    labels: ['Breaking change'], body: '[no codemod rule: the change in [the menu] has no pattern in code]',
  }));

  assert.equal(nested.pass, true);
  assert.equal(nested.markerReason, 'the change in [the menu] has no pattern in code');
});

test('with the drafts\' content read, only a new or changed rule or entry answers, whatever files changed', () => {
  const judge = answered => evaluateCodemodRuleGate(pr({
    labels: ['Breaking change'],
    changes: [change('codemod/versions/20.0.0/manifest.json')],
    drafts: [{ ...DRAFT, answered }],
  }));
  const answered = judge(['20.0.0/a-rule']);

  assert.equal(judge([]).pass, false, 'a touched manifest with no new rule or entry answers nothing');
  assert.equal(answered.pass, true);
  assert.deepEqual(answered.answered, ['20.0.0/a-rule']);
  assert.match(renderVerdict(answered), /`20\.0\.0\/a-rule`/);
});

test('a change to the draft manifest or its rules passes, and a fixture or another version does not', () => {
  const trigger = { labels: ['Breaking change'] };
  const judge = path => evaluateCodemodRuleGate(pr({ ...trigger, changes: [change(path)] }));

  for (const path of [
    'codemod/versions/20.0.0/manifest.json',
    'codemod/versions/20.0.0/rules/detect.json',
    'codemod/versions/20.0.0/rules/options.json',
  ]) {
    const result = judge(path);

    assert.equal(result.pass, true, path);
    assert.equal(result.reason, 'rule-changed', path);
  }

  for (const path of [
    'codemod/versions/20.0.0/__fixtures__/detect-foo/input.js',
    'codemod/versions/19.0.0/rules/detect.json',
    'codemod/test/draft-manifest.test.mjs',
    'codemod/src/transforms/detect.mjs',
  ]) {
    assert.equal(judge(path).pass, false, path);
  }
});

test('a rule deleted or moved out of the draft answers nothing, and one moved into it does', () => {
  const judge = changes => evaluateCodemodRuleGate(pr({ labels: ['Breaking change'], changes })).pass;
  const RULE = 'codemod/versions/20.0.0/rules/old.json';

  assert.equal(judge([{ status: 'D', oldPath: RULE, path: RULE }]), false);
  assert.equal(judge([{ status: 'R', oldPath: RULE, path: 'codemod/old.json' }]), false);
  assert.equal(judge([{ status: 'R', oldPath: 'codemod/old.json', path: RULE }]), true);
});

test('the marker passes when it is prose with a real reason', () => {
  const judge = body => evaluateCodemodRuleGate(pr({ labels: ['Breaking change'], body }));
  const real = judge('### Context\nThe PR changes focus.\n\n[no codemod rule: a focus change has no pattern in user code]');

  assert.equal(real.pass, true);
  assert.equal(real.reason, 'marker');
  assert.equal(real.markerReason, 'a focus change has no pattern in user code');
  assert.equal(judge('[No Codemod Rule: the markup change has no selector]').pass, true, 'any letter case');

  for (const body of [
    '<!-- [no codemod rule: a focus change has no pattern] -->',
    '`[no codemod rule: a focus change has no pattern]`',
    '```\n[no codemod rule: a focus change has no pattern]\n```',
    '[no codemod rule: <reason>]',
    '[no codemod rule: …]',
    '[no codemod rule: not needed]',
    '[no codemod rule:]',
    '[skip changelog]',
  ]) {
    assert.equal(judge(body).pass, false, body);
  }
});

test('the marker of the pull request template is inert', () => {
  // The template documents the marker inside an HTML comment, with the `<reason>` placeholder, so a body
  // opened from it passes nothing until the author writes a marker of their own.
  const template = readFileSync(path.join(repoRoot(), '.github/PULL_REQUEST_TEMPLATE.md'), 'utf8');

  assert.ok(template.includes(MARKER), 'the PR template no longer documents the marker');
  assert.equal(markerReason(template), null);
  // The line that documents it, read as prose outside the comment: the placeholder alone passes nothing.
  const markerLine = template.split('\n').find(line => line.includes(MARKER));

  assert.ok(!markerLine.includes('<!--') && !markerLine.includes('-->'), 'the marker line must be prose on its own');
  assert.equal(markerReason(markerLine), null, 'the placeholder alone passes nothing');
});

test('a base branch outside develop is skipped, and so is a head with no draft manifest', () => {
  for (const baseRef of ['master', 'release/20.0.0', 'prod-docs/19.0']) {
    const result = evaluateCodemodRuleGate(pr({ baseRef, labels: ['Breaking change'] }));

    assert.equal(isSkippedBase(baseRef), true, baseRef);
    assert.equal(result.pass, true, baseRef);
    assert.equal(result.reason, 'skipped-base', baseRef);
  }

  for (const baseRef of ['develop', 'feature/DEV-1_x', 'masterpiece', 'feature/release/x', 'docs/prod-docs/x', '',
    undefined]) {
    assert.equal(isSkippedBase(baseRef), false, String(baseRef));
  }

  const noDraft = evaluateCodemodRuleGate(pr({ drafts: [], labels: ['Breaking change'] }));

  assert.equal(noDraft.pass, true);
  assert.equal(noDraft.reason, 'no-draft');
});

test('a guide of a released version fires nothing', () => {
  const released = 'docs/content/guides/upgrade-and-migration/migrating-from-18.1-to-19.0/x.md';

  // The CLI hands in only the guides of draft manifests; a guide it was not asked about is ignored.
  assert.equal(evaluateCodemodRuleGate(pr({
    changes: [change(released)],
    guides: [{ source: released, base: GUIDE_TEXT, head: NEW_SECTION }],
  })).pass, true);
});

test('guideHeadings strips a closing sequence of hashes, never a hash that ends a word', () => {
  assert.deepEqual(guideHeadings('## Use C#\n### Closed ###\n### C# and F#  \n'),
    ['## Use C#', '### Closed', '### C# and F#']);
});

test('guideHeadings reads the h2 and h3 lines outside code fences, front matter included', () => {
  assert.deepEqual(guideHeadings(NEW_SECTION), [
    '## Changes in specific features',
    '### The list editors edit in a single-line input',
    '### The fooBar option is removed',
  ]);
  assert.deepEqual(guideHeadings('~~~\n## not a heading\n~~~\n## A heading  \n'), ['## A heading']);
  assert.deepEqual(guideHeadings(null), []);
});

test('the red verdict tells an agent what fired, where the rule goes, both ways out, and where to read', () => {
  const text = renderVerdict(evaluateCodemodRuleGate(pr({
    labels: ['Breaking change'],
    changes: [change(BREAKING_ENTRY.path, 'A')],
    changelogEntries: [BREAKING_ENTRY],
  })));

  assert.match(text, /❌/);
  assert.match(text, /`Breaking change` label/);
  assert.match(text, /\.changelogs\/14700\.json/);
  assert.match(text, /codemod\/versions\/20\.0\.0\/rules\//);
  assert.match(text, /notAutomated/);
  assert.match(text, /\[no codemod rule: <reason>\]/);
  assert.match(text, /three words/);
  assert.match(text, /re-run/i);
  assert.match(text, /`codemod-rule` skill/);
});

test('a green verdict names its reason', () => {
  assert.match(renderVerdict(evaluateCodemodRuleGate(pr())), /✅/);
  assert.match(
    renderVerdict(evaluateCodemodRuleGate(pr({ labels: ['Breaking change'], body: '[no codemod rule: a focus change has no pattern]' }))),
    /a focus change has no pattern/,
  );
});
