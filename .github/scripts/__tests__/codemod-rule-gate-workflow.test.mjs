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
  // The pull request this run is for, in this repository: another owner or number reads another description.
  assert.match(reader, /owner: context\.repo\.owner, repo: context\.repo\.repo,/);
  assert.match(reader, /pull_number: context\.payload\.pull_request\.number,/);
  assert.match(reader, /body: pr\.body \|\| '',/);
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
  // The ref the gate diffs from: the head ref here would diff the head against itself and pass every PR.
  assert.match(gate, /^\s+BASE_REF: \$\{\{ github\.event\.pull_request\.base\.ref \}\}\s*$/m);
  assert.match(gate, /GATE_PR_FILE: \$\{\{ runner\.temp \}\}\/pr\.json/);
  assert.doesNotMatch(job, /^\s*continue-on-error:/m);
  // The verdict is piped to `tee`, which exits 0: without pipefail the job could never fail.
  const script = gate.split('\n');
  const pipefail = script.findIndex(line => /^\s+set -o pipefail$/.test(line));
  const verdict = script.findIndex(line => /node \.github\/scripts\/codemod-rule-gate\.mjs \| tee /.test(line));

  assert.notEqual(pipefail, -1, 'the gate step sets no pipefail');
  assert.notEqual(verdict, -1, 'the gate step pipes no verdict to tee');
  assert.ok(pipefail < verdict, 'pipefail must be set before the line that pipes the verdict');
});

test('the gate reads the file the reader writes, and nothing else carries the description or labels', () => {
  const reader = step(/Read the live pull-request body and labels/);
  const gate = step(/Evaluate the codemod rule gate/);
  const written = reader.match(/PR_FILE: (.+)$/m)?.[1].trim();
  const read = gate.match(/GATE_PR_FILE: (.+)$/m)?.[1].trim();

  assert.ok(written, 'the reader names no PR_FILE');
  assert.equal(read, written, 'the gate reads a different file than the reader writes');
  assert.match(reader, /writeFileSync\(process\.env\.PR_FILE/);
  assert.doesNotMatch(job, /pull_request\.(body|labels)/, 'the frozen payload carries a stale description and labels');
});

test('a failed refresh of the base branch is a warning, not a red job', () => {
  const gate = step(/Evaluate the codemod rule gate/);

  assert.match(gate, /git fetch [^\n]*\\\n\s+\|\| echo "::warning::could not refresh origin\/\$\{BASE_REF\}/);
});

test('the pipeline runs on opened, reopened, and synchronize only, as the re-run advice says', () => {
  // The docs tell authors to re-run after a description or label change. Adding `edited` or `labeled` here
  // would rerun the whole Checks workflow on every label: change the docs with it.
  const orchestrator = read('.github/workflows/test.yml');
  const types = orchestrator.match(/^ {2}pull_request:\n {4}types:\n((?: {6}- .+\n)+)/m)?.[1];

  assert.deepEqual(types?.match(/- (\S+)/g).map(item => item.slice(2)), ['opened', 'reopened', 'synchronize']);
});

test('CI Gate needs the Checks module, so a red codemod-rule job blocks the merge', () => {
  const orchestrator = read('.github/workflows/test.yml');

  assert.match(orchestrator, /^ {2}checks:\n(?: {4}.*\n)*? {4}uses: \.\/\.github\/workflows\/checks\.yml$/m);
  assert.match(orchestrator, /^ {2}ci-gate:\n(?:.*\n)*? {4}needs:\n {6}- checks$/m);
});
