import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../lib/repo-root.mjs';

// The CI half of the codemod rule gate. `codemod-rule-gate-cli.test.mjs` proves what the CLI judges when it
// is handed the base branch's live tip and the live pull request; this pins that the `codemod-rule` job in
// `checks.yml` hands it exactly those, that it blocks, and that the orchestrator's `CI Gate` needs the
// module the job is in. Text-based, like `presence-gate-workflow.test.mjs`.

const read = file => readFileSync(path.join(repoRoot(), file), 'utf8');
const lines = read('.github/workflows/checks.yml').split('\n');
const start = lines.findIndex(line => /^ {2}codemod-rule:$/.test(line));
const end = lines.findIndex((line, i) => i > start && /^ {2}[A-Za-z0-9_-]+:$/.test(line));
const job = lines.slice(start, end === -1 ? undefined : end).join('\n');

/**
 * The text of one step of the job, from its `- name:` line to the next step.
 *
 * @param {RegExp} name The step name.
 * @returns {string} The step text, empty when the step is missing.
 */
function step(name) {
  const jobLines = job.split('\n');
  const at = jobLines.findIndex(line => /^\s+-\s+name:/.test(line) && name.test(line));
  const next = jobLines.findIndex((line, i) => i > at && /^\s+-\s+(name|uses):/.test(line));

  return at === -1 ? '' : jobLines.slice(at, next === -1 ? undefined : next).join('\n');
}

test('checks.yml has a pull-request-only codemod-rule job with the full history', () => {
  assert.notEqual(start, -1, 'checks.yml has no `codemod-rule` job');
  assert.match(job, /^ {4}name: codemod rule$/m);
  assert.match(job, /^ {4}if: github\.event_name == 'pull_request'$/m);
  assert.match(job, /fetch-depth: 0/, 'the merge-base with the base branch needs the full history');
});

test('the job reads the live body and labels, and a failed read fails the job', () => {
  const reader = step(/Read the live pull-request body and labels/);

  assert.notEqual(reader, '', 'the job has no step that reads the live pull request');
  assert.match(reader, /github\.rest\.pulls\.get/);
  assert.match(reader, /labels: pr\.labels\.map\(label => label\.name\)/);
  assert.doesNotMatch(reader, /^\s*continue-on-error:/m, 'a blocking gate must not pass for want of the label');
  assert.doesNotMatch(job, /payload\.pull_request\.(body|labels)/, 'the frozen payload is stale after an edit');
});

test('the gate diffs from the live tip of the base branch, never the payload base SHA, and blocks', () => {
  const gate = step(/Evaluate the codemod rule gate/);

  assert.notEqual(gate, '', 'the job has no `Evaluate the codemod rule gate` step');
  assert.doesNotMatch(gate, /base\.sha/);
  assert.match(gate, /git fetch [^\n]*origin "\+refs\/heads\/\$\{BASE_REF\}:refs\/remotes\/origin\/\$\{BASE_REF\}"/);
  assert.match(gate, /GATE_BASE="origin\/\$\{BASE_REF\}" node \.github\/scripts\/codemod-rule-gate\.mjs/);
  assert.match(gate, /^\s+GATE_MODE: block\s*$/m);
  assert.match(gate, /GATE_BASE_REF: \$\{\{ github\.event\.pull_request\.base\.ref \}\}/);
  assert.match(gate, /GATE_PR_FILE: \$\{\{ runner\.temp \}\}\/pr\.json/);
  assert.doesNotMatch(job, /^\s*continue-on-error:/m);
});

test('CI Gate needs the Checks module, so a red codemod-rule job blocks the merge', () => {
  const orchestrator = read('.github/workflows/test.yml');

  assert.match(orchestrator, /^ {2}checks:\n(?: {4}.*\n)*? {4}uses: \.\/\.github\/workflows\/checks\.yml$/m);
  assert.match(orchestrator, /^ {2}ci-gate:\n(?:.*\n)*? {4}needs:\n {6}- checks$/m);
});
