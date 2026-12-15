import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../lib/repo-root.mjs';
import { job, jobIds, steps } from '../lib/workflow-text.mjs';

const root = repoRoot();
const read = name => readFileSync(path.join(root, '.github/workflows', name), 'utf8');
const publishYml = read('publish.yml');
const componentsourceYml = read('componentsource.yml');
const testYml = read('test.yml');

const DOC = 'See .ai/CI.md, the entry on cutting a release candidate.';
const RC_DISPATCH = "github.event_name == 'workflow_dispatch' && inputs.publish-rc && startsWith(github.ref, 'refs/heads/release/')";

/**
 * The `on:` block of a workflow, the text between `on:` and the next top-level key.
 *
 * @param {string} source The workflow file's contents.
 * @returns {string} The block's text.
 */
function triggers(source) {
  const [, block = ''] = source.match(/^on:\n((?:(?: {2}.*| *#.*|)\n)*)/m) ?? [];

  return block;
}

/**
 * One trigger of a workflow, the text from its two-space key to the next trigger.
 *
 * @param {string} source The workflow file's contents.
 * @param {string} name The trigger, for example `push`.
 * @returns {string} The trigger's text, or an empty string when the workflow does not have it.
 */
function trigger(source, name) {
  const blocks = triggers(source).split(/^ {2}(?=[a-z_]+:)/m);

  return blocks.find(block => block.startsWith(`${name}:`)) ?? '';
}

/**
 * The job ids a job lists under `needs:`.
 *
 * @param {string} id The job id in publish.yml.
 * @returns {string[]} The job ids it needs.
 */
function needsOf(id) {
  const [, list = ''] = job(publishYml, id).match(/^ {4}needs: *(.+)$/m) ?? [];

  return list.replace(/[[\]]/g, '').split(',').map(name => name.trim()).filter(Boolean);
}

/**
 * Every job a job waits for, directly or through another job.
 *
 * @param {string} id The job id in publish.yml.
 * @returns {Set<string>} The job ids upstream of it.
 */
function upstreamOf(id) {
  const seen = new Set();
  const queue = [...needsOf(id)];

  while (queue.length) {
    const next = queue.shift();

    if (!seen.has(next)) {
      seen.add(next);
      queue.push(...needsOf(next));
    }
  }

  return seen;
}

/**
 * The step of a publish.yml job that carries a name.
 *
 * @param {string} id The job id.
 * @param {string} name The step's `name:`.
 * @returns {string} The step's text, or an empty string when the job has no such step.
 */
function step(id, name) {
  return steps(job(publishYml, id)).find(body => body.includes(`name: ${name}\n`)) ?? '';
}

test('a push to a release branch does not start the Publish workflow', () => {
  assert.equal(trigger(publishYml, 'push'), '',
    `publish.yml must have no push trigger: a merge to release/** is not a request for a release candidate. ${DOC}`);
});

test('the Publish workflow takes a publish-rc checkbox, off by default', () => {
  assert.match(trigger(publishYml, 'workflow_dispatch'), /^ {6}publish-rc:\n {8}description: .*\n {8}type: boolean\n {8}default: false$/m,
    `publish.yml needs a boolean publish-rc input that defaults to false, so a plain dispatch cuts nothing. ${DOC}`);
});

test('the RC path starts only from a publish-rc dispatch on a release branch', () => {
  assert.ok(job(publishYml, 'rc-check').includes(`    if: ${RC_DISPATCH}\n`),
    `rc-check must run only for a publish-rc dispatch on refs/heads/release/. ${DOC}`);
  assert.ok(job(publishYml, 'rc-build').includes(`    if: ${RC_DISPATCH} && needs.rc-check.outputs.allowed == 'true'\n`),
    `rc-build must keep the dispatch condition and the rc-check verdict. ${DOC}`);
});

test('no RC job waits for a push event, and each one runs after rc-check', () => {
  const rcJobs = jobIds(publishYml).filter(id => id.startsWith('rc-'));

  assert.ok(rcJobs.includes('rc-build') && rcJobs.includes('rc-publish'), 'publish.yml lost its rc-build or rc-publish job');

  for (const id of rcJobs) {
    assert.doesNotMatch(job(publishYml, id), /github\.event_name == 'push'/, `${id} still waits for a push event. ${DOC}`);

    if (id !== 'rc-check') {
      assert.ok(upstreamOf(id).has('rc-check'), `${id} does not wait for rc-check, so it can run without the dispatch condition`);
    }
  }
});

test('the on-demand experimental publish still skips release branches', () => {
  assert.match(job(publishYml, 'pre-release-dispatch'), /^ {6}!startsWith\(github\.ref_name, 'release\/'\) &&$/m,
    'pre-release-dispatch must skip release/ refs, or one dispatch with both boxes ticked publishes twice');
});

test('RC runs of one release branch queue, and no other run shares their group', () => {
  const [, block = ''] = publishYml.match(/^concurrency:\n((?: {2}.*\n)+)/m) ?? [];
  const [, group = ''] = block.match(/^ {2}group: (.+)$/m) ?? [];

  assert.notEqual(group, '', `publish.yml needs a top-level concurrency group: two RC runs would pick the same rcN. ${DOC}`);
  assert.ok(group.includes("github.event_name == 'workflow_dispatch' && inputs.publish-rc && format('rc-{0}', github.ref_name)"),
    'only a publish-rc dispatch may take the per-branch RC group');
  assert.ok(group.includes("format('publish-{0}', github.run_id)"), 'every other run must get a group of its own, so it never queues');
  assert.doesNotMatch(group, /github\.workflow/,
    'the group must not start from github.workflow: test.yml, called as rc-test, takes Publish-<ref> and a match deadlocks the run');
  assert.match(block, /^ {2}cancel-in-progress: false$/m,
    'a running RC must never be cancelled by the next one: it may have pushed the version bump without the tag');
});

test('the GitHub pre-release is found by its version, not by the previous RC number', () => {
  const body = step('rc-release', 'Update GitHub release');

  assert.notEqual(body, '', 'rc-release lost its "Update GitHub release" step');
  assert.match(body, /node \.github\/scripts\/rc-prerelease-tag\.mjs "\$\{VERSION\}"/,
    'the step must read the current tag with rc-prerelease-tag.mjs');
  assert.doesNotMatch(body, /RC_NUMBER - 1/,
    'the previous RC number is not where the release sits after a run that stopped between the tag and this step');
});

test('the GitHub pre-release moves in a job of its own, so a failure there never re-runs the version bump', () => {
  const build = steps(job(publishYml, 'rc-build'));
  const names = build.map(body => (body.match(/^(?:- | {2})name: (.+)$/m) ?? [])[1]).filter(Boolean);

  assert.deepEqual(needsOf('rc-release'), ['rc-build'], 'rc-release must run right after rc-build');
  assert.doesNotMatch(job(publishYml, 'rc-build'), /gh release edit/,
    'rc-build must not edit the release: a re-run of rc-build finds the tag it just created and cuts the next number');
  assert.deepEqual(names.slice(names.indexOf('Commit and push') + 1), ['Publication summary'],
    'after "Commit and push" rc-build may only write its summary, or a late failure re-runs the bump');

  for (const id of ['rc-publish', 'rc-publish-nuget']) {
    assert.ok(needsOf(id).includes('rc-release'), `${id} must wait for rc-release`);
    assert.match(job(publishYml, id), /^ {4}if: .*needs\.rc-release\.result == 'success'/m,
      `${id} must not publish an RC whose GitHub pre-release did not move`);
  }
});

test('rc-build refuses a branch that moved after the dispatch, before it writes anything', () => {
  const build = steps(job(publishYml, 'rc-build'));
  const guard = build.findIndex(body => body.includes('name: Verify the branch did not move since the dispatch\n'));
  const checkout = build.findIndex(body => body.includes('uses: actions/checkout@'));
  const firstWrite = build.findIndex(body => body.includes('name: Set version and release date\n'));

  assert.ok(guard > -1, 'rc-build needs the guard: rc-test tests github.sha, and rc-build publishes the branch head');
  assert.ok(checkout > -1 && checkout < guard, 'the guard reads the checked-out history');
  assert.ok(firstWrite > -1 && guard < firstWrite, 'the guard must run before the version bump');
  assert.ok(build[guard].includes('{{ github.sha }}..HEAD"'), 'the guard must compare the dispatched commit with the branch head');
  assert.match(build[guard], /node \.github\/scripts\/rc-untested-commits\.mjs/, 'the guard must use rc-untested-commits.mjs');
});

test('the RC npm publish skips a package version that is already on npm', () => {
  const body = step('rc-publish', 'Publish');
  const check = body.indexOf('https://registry.npmjs.org/');
  const publish = body.indexOf('npm publish "./$TARBALL" --tag "$NPM_TAG"');

  assert.ok(publish > -1, 'rc-publish lost its npm publish command');
  assert.ok(check > -1 && check < publish, 'the loop must ask the registry for each version before it publishes it');
  assert.match(body.slice(check, publish), /^ {14}continue$/m,
    'a version that is already on npm must be skipped, or a re-run after a partial publish fails on the first package');
});

test('the RC NuGet publish tolerates a package that is already on NuGet', () => {
  assert.match(step('rc-publish-nuget', 'Publish NuGet package'), /^ {12}--skip-duplicate/m,
    'dotnet nuget push needs --skip-duplicate, or a re-run after a successful push fails with a conflict');
});

test('the ComponentSource build accepts a manual RC run of Publish', () => {
  const body = job(componentsourceYml, 'build-componentsource');

  assert.match(body,
    /github\.event\.workflow_run\.event == 'workflow_dispatch' &&\n +startsWith\(github\.event\.workflow_run\.head_branch, 'release\/'\)/,
    'an RC Publish run is a workflow_dispatch on a release branch; without this arm no package is built after an RC');
  assert.doesNotMatch(body, /workflow_run\.event == 'push'/, 'Publish no longer runs on a push');
  assert.match(body, /github\.event\.workflow_run\.event == 'release'/, 'the first RC and the stable release still arrive as release events');
});

test('the Tests workflow runs on every push to a release branch, with the full matrix', () => {
  const push = trigger(testYml, 'push');

  assert.match(push, /^ {6}- 'master'$/m, 'test.yml lost its master push trigger');
  assert.match(push, /^ {6}- 'release\/\*\*'$/m,
    `test.yml must run on a push to release/**: Publish no longer tests each push as rc-test. ${DOC}`);

  for (const input of ['full-matrix', 'jasmine-full-matrix']) {
    const [, expression = ''] = testYml.match(new RegExp(`^ {6}${input}: \\$\\{\\{ (.+) \\}\\}$`, 'm')) ?? [];

    assert.ok(expression.includes("startsWith(github.ref, 'refs/heads/release/')"),
      `${input} must be on for a release branch push, the matrix each push got as rc-test`);
  }
});
