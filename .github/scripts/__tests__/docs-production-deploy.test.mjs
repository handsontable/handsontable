import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { repoRoot } from '../lib/repo-root.mjs';
import { job, jobIds, steps } from '../lib/workflow-text.mjs';
import { permissionsOf, withoutComments } from '../lib/workflow-permissions.mjs';

// Every production docs deploy runs from the latest prod-docs branch, so a push to an older branch
// cannot publish with its own, older deploy scripts. This file pins the workflow half of that:
//
//   1. the jobs and what each one may hold (secrets, token scopes, concurrency);
//   2. when each job runs, in particular that nothing runs after a failed image build;
//   3. what a dry run skips;
//   4. the resolver, by running its script against a stubbed `gh`.

const root = repoRoot();
const raw = readFileSync(path.join(root, '.github/workflows/docs-production.yml'), 'utf8');
// Comments explain the jobs and name the tools, so every structural check reads the file without them.
const workflow = withoutComments(raw);
const jobBody = id => job(workflow, id);
const stepNamed = (id, name) => steps(jobBody(id)).find(step => step.includes(`name: ${name}`));

const SECRET_MARKERS = [/\bwrangler\b/, /CLOUDFLARE_/, /CRAWLER_API_KEY/];
const DRY_RUN_SKIP = /^ {8}if: \$\{\{ !inputs\.dry-run \}\}$/m;

test('the workflow has four jobs, and no workflow-level concurrency', () => {
  assert.deepEqual(jobIds(workflow), ['image', 'resolve', 'delegate', 'deploy']);
  // A group at the workflow level with cancel-in-progress would let a push to an older branch
  // cancel a running deploy of the latest one.
  assert.doesNotMatch(workflow, /^concurrency:/m);
});

test('manual runs take deploy-only and dry-run, both booleans that default to false', () => {
  for (const input of ['deploy-only', 'dry-run']) {
    assert.match(workflow, new RegExp(`^ {6}${input}:\\n(?: {8}.*\\n)*? {8}type: boolean\\n(?: {8}.*\\n)*? {8}default: false$`, 'm'), input);
  }
  assert.match(workflow, /^ {4}branches:\n {6}- 'prod-docs\/\*\*'$/m);
});

test('wrangler, the Cloudflare credentials and the Algolia key live in the deploy job only', () => {
  for (const marker of SECRET_MARKERS) {
    assert.match(jobBody('deploy'), marker, `deploy lacks ${marker}`);

    for (const id of ['image', 'resolve', 'delegate']) {
      assert.doesNotMatch(jobBody(id), marker, `${id} must not carry ${marker}`);
    }
  }
});

test('deploy runs one at a time and never cancels, a dry run uses its own group', () => {
  const deploy = jobBody('deploy');

  assert.match(deploy, /^ {6}group: .*'docs-production-deploy'/m);
  assert.match(deploy, /^ {6}cancel-in-progress: false$/m);
  assert.match(deploy, /^ {6}group: \$\{\{ inputs\.dry-run && format\('docs-production-dry-run-\{0\}', github\.ref\) \|\| 'docs-production-deploy' \}\}$/m);
});

test('image keeps one cancellable group per ref', () => {
  const image = jobBody('image');

  assert.match(image, /^ {6}group: docs-image-\$\{\{ github\.ref \}\}$/m);
  assert.match(image, /^ {6}cancel-in-progress: true$/m);
});

test('image runs only on a prod-docs/<MAJOR.MINOR> ref, and not for deploy-only or a dry run', () => {
  const condition = /^ {4}if: (.*)$/m.exec(jobBody('image'))?.[1] ?? '';

  assert.match(condition, /startsWith\(github\.ref, 'refs\/heads\/prod-docs\/'\)/);
  assert.match(condition, /github\.ref != 'refs\/heads\/prod-docs\/latest'/);
  assert.match(condition, /!inputs\.deploy-only/);
  assert.match(condition, /!inputs\.dry-run/);
});

test('image keeps its token on the docs build step', () => {
  const build = stepNamed('image', 'Docker build');

  assert.ok(build, 'image has no "Docker build" step');
  assert.match(build, /^ {10}GITHUB_TOKEN: \$\{\{ secrets\.GITHUB_TOKEN \}\}$/m);
});

test('only image may write packages, only delegate may write actions, deploy reads packages', () => {
  const grants = Object.fromEntries(jobIds(workflow).map(id => [id, permissionsOf(jobBody(id), 4)]));

  assert.deepEqual(grants.image, { contents: 'read', packages: 'write' });
  assert.deepEqual(grants.resolve, { contents: 'read' });
  assert.deepEqual(grants.delegate, { contents: 'read', actions: 'write' });
  assert.deepEqual(grants.deploy, { contents: 'read', packages: 'read' });
  assert.deepEqual(permissionsOf(workflow, 0), { contents: 'read' });
});

test('delegate dispatches this workflow on the latest branch with deploy-only', () => {
  const delegate = jobBody('delegate');

  assert.match(delegate, /gh workflow run docs-production\.yml --repo "\$GITHUB_REPOSITORY" --ref "\$LATEST_BRANCH" -f deploy-only=true/);
  assert.match(delegate, /^ {10}LATEST_BRANCH: \$\{\{ needs\.resolve\.outputs\.latest \}\}$/m);
});

test('delegate hands a deploy over from a prod-docs/<MAJOR.MINOR> ref only', () => {
  const condition = /^ {4}if: (.*)$/m.exec(jobBody('delegate'))?.[1] ?? '';

  // A manual dispatch on develop or a feature branch resolves the latest branch too, and without
  // this guard it would delegate a production deploy to it.
  assert.match(condition, /startsWith\(github\.ref, 'refs\/heads\/prod-docs\/'\)/);
  assert.match(condition, /github\.ref != 'refs\/heads\/prod-docs\/latest'/);
  assert.match(condition, /!inputs\.dry-run/);
  assert.match(condition, /github\.ref_name != needs\.resolve\.outputs\.latest/);
});

test('delegate labels a run it only guessed as best effort', () => {
  const delegate = jobBody('delegate');

  assert.match(delegate, /best effort, may be another dispatch/);
});

test('resolve runs after a successful or a skipped image job, never after a failed one', () => {
  const resolve = jobBody('resolve');
  const condition = /^ {4}if: (.*)$/m.exec(resolve)?.[1] ?? '';

  assert.match(resolve, /^ {4}needs: \[image\]$/m);
  assert.match(condition, /!cancelled\(\)/);
  assert.match(condition, /needs\.image\.result == 'success'/);
  assert.match(condition, /needs\.image\.result == 'skipped'/);
  assert.doesNotMatch(condition, /failure|always\(\)/);
  assert.match(condition, /github\.ref != 'refs\/heads\/prod-docs\/latest'/);
});

test('delegate and deploy wait for resolve, so they inherit its gate', () => {
  for (const id of ['delegate', 'deploy']) {
    const body = jobBody(id);

    const condition = /^ {4}if: (.*)$/m.exec(body)?.[1] ?? '';

    assert.match(body, /^ {4}needs: \[resolve\]$/m, id);
    // GitHub: "a failure or skip applies to all jobs in the dependency chain from the point of
    // failure or skip onwards". `image` is skipped on every deploy-only and dry-run run, so a job
    // two steps down the chain is skipped with it unless its own condition holds a status function.
    // That is the delegated deploy: it would report "skipped" and publish nothing, with no red check.
    // `!cancelled()` replaces the implicit success(), and the explicit resolve result puts back the
    // part of success() that matters: nothing runs after a failed or skipped resolve.
    assert.match(condition, /!cancelled\(\)/, `${id} needs its own status function`);
    assert.match(condition, /needs\.resolve\.result == 'success'/, id);
    // always() would run after a cancel, and would let the job start on a failed resolve.
    assert.doesNotMatch(condition, /always\(\)|failure\(\)/, id);
  }
});

test('deploy runs on the latest branch, or for a dry run on any ref', () => {
  const condition = /^ {4}if: (.*)$/m.exec(jobBody('deploy'))?.[1] ?? '';

  assert.match(condition, /\(inputs\.dry-run \|\| github\.ref_name == needs\.resolve\.outputs\.latest\)/);
});

test('deploy fails closed before it assembles anything', () => {
  const names = steps(jobBody('deploy')).map(step => /name: (.*)$/m.exec(step)?.[1] ?? step.split('\n')[0]);
  const guard = stepNamed('deploy', 'Verify this ref is the latest docs branch');

  assert.ok(guard, 'deploy has no fail-closed step');
  assert.equal(names[0], 'Verify this ref is the latest docs branch', 'the guard must be the first step');
  assert.ok(names.indexOf('Verify this ref is the latest docs branch') < names.indexOf('Assemble production docs (all versions)'));
  assert.match(guard, DRY_RUN_SKIP);
  assert.match(guard, /^ {10}LATEST_BRANCH: \$\{\{ needs\.resolve\.outputs\.latest \}\}$/m);
  assert.match(guard, /\[ -z "\$LATEST_BRANCH" \] \|\| \[ "\$GITHUB_REF_NAME" != "\$LATEST_BRANCH" \]/);
  assert.match(guard, /exit 1/);
});

test('every step that runs before a checkout leaves the workflow default directory', () => {
  // The workflow runs `run` steps in ./docs/ by default, which does not exist before
  // actions/checkout: such a step fails with "No such file or directory" on every run.
  for (const id of jobIds(workflow)) {
    const body = jobBody(id);
    const jobOverride = /^ {4}defaults:\n {6}run:\n {8}working-directory: \.$/m.test(body);

    for (const step of steps(body)) {
      if (/uses: actions\/checkout@/.test(step)) {
        break;
      }

      if (/^ {8}run: /m.test(step) || /^- run: /.test(step)) {
        assert.ok(
          jobOverride || /^ {8}working-directory: /m.test(step),
          `${id}: a run step before the checkout needs its own working-directory:\n${step}`,
        );
      }
    }
  }
});

test('deploy also stops when the assembly resolves another latest version than the branch', () => {
  const check = stepNamed('deploy', 'Verify the assembled latest version matches this branch');
  const names = steps(jobBody('deploy')).map(step => /name: (.*)$/m.exec(step)?.[1] ?? '');

  assert.ok(check, 'deploy lacks the assembled-version check');
  assert.match(check, DRY_RUN_SKIP);
  assert.match(check, /"prod-docs\/\$assembled"/);
  assert.ok(names.indexOf('Assemble production docs (all versions)') < names.indexOf('Verify the assembled latest version matches this branch'));
  assert.ok(names.indexOf('Verify the assembled latest version matches this branch') < names.indexOf('Add Cloudflare worker to production deploy'));
});

test('deploy logs in to ghcr.io before it pulls the images', () => {
  const names = steps(jobBody('deploy')).map(step => /name: (.*)$/m.exec(step)?.[1] ?? '');

  assert.ok(names.includes('Docker login into GHCR'));
  assert.ok(names.indexOf('Docker login into GHCR') < names.indexOf('Assemble production docs (all versions)'));
});

test('a dry run assembles and adds the worker, and skips ensureProject, wrangler and Algolia', () => {
  for (const name of ['Assemble production docs (all versions)', 'Add Cloudflare worker to production deploy']) {
    assert.doesNotMatch(stepNamed('deploy', name) ?? '', /^ {8}if:/m, `${name} must run in a dry run`);
  }

  for (const name of [
    'Ensure Cloudflare Pages production project exists',
    'Deploy production to Cloudflare Pages',
    'Algolia crawler start',
  ]) {
    const step = stepNamed('deploy', name);

    assert.ok(step, `deploy has no "${name}" step`);
    assert.match(step, DRY_RUN_SKIP, `${name} must skip in a dry run`);
  }
});

test('a dry run uploads a review sample, not the whole site, and a real run uploads nothing', () => {
  const collect = stepNamed('deploy', 'Collect the dry-run review files');
  const upload = stepNamed('deploy', 'Upload the dry-run review files');

  assert.ok(collect, 'deploy has no dry-run collect step');
  assert.ok(upload, 'deploy has no dry-run upload step');
  assert.match(collect, /^ {8}if: \$\{\{ inputs\.dry-run \}\}$/m);
  assert.match(upload, /^ {8}if: \$\{\{ inputs\.dry-run \}\}$/m);
  // The whole multi-version tree is too large for an artifact.
  assert.doesNotMatch(upload, /^ {10}path: docs\/deploy\/docs$/m);
  assert.match(upload, /^ {10}path: \$\{\{ runner\.temp \}\}\/docs-dry-run$/m);
  assert.match(upload, /^ {10}retention-days: \d+$/m);

  // A listing of every file, then the HTML of one version per generation, the root pages of the latest.
  assert.match(collect, /file-listing\.tsv/);
  assert.match(collect, /for version in 9\.0 12\.4 14\.6 17\.0 17\.1 18\.1; do/);
  assert.match(collect, /-name '\*\.html'/);
  assert.match(collect, /docs\/_old-docs-notice/);
  assert.match(collect, /docs\/index\.html docs\/404\.html 404\.html/);
});

test('the listing step of a dry run is a file list: path and size, one per line', () => {
  const collect = stepNamed('deploy', 'Collect the dry-run review files') ?? '';

  assert.match(collect, /find \. -type f -printf '%P\\t%s\\n'/);
});

// The assembly script, read as text: the order of its calls is what keeps the old-docs notice working.

const assembly = withoutComments(readFileSync(path.join(root, 'docs/deploy/build_current_version.sh'), 'utf8'));

test('the old-docs notice is injected per version after the path rewrite and the canonical strip', () => {
  const loopStart = assembly.indexOf('for version in');
  const loopEnd = assembly.indexOf('\ndone');
  const loop = assembly.slice(loopStart, loopEnd);
  const rewrite = loop.indexOf('node rewriteVersionedPaths.mjs');
  const strip = loop.indexOf('node stripCanonicalLinks.mjs');
  const inject = loop.indexOf('node injectOldDocsNotice.mjs "./docs/docs/$version" "$version" "$LATEST_VERSION"');

  assert.ok(loopStart !== -1 && loopEnd > loopStart, 'the version loop was not found');
  assert.ok(rewrite !== -1 && strip !== -1 && inject !== -1, 'the loop must call all three scripts');
  // The asset URLs must stay unversioned, so the injector cannot run before the rewrite.
  assert.ok(rewrite < inject, 'the injector must run after rewriteVersionedPaths.mjs');
  assert.ok(strip < inject, 'the injector must run after stripCanonicalLinks.mjs');
});

// The fail-closed checks and the job conditions, run for real. A text match cannot tell `exit 1`
// from `exit 0`, or `&&` from `||`; these run the step scripts and evaluate the `if:` expressions.

/**
 * The shell script of a step, dedented.
 *
 * @param {string} jobId The job.
 * @param {string} name The step name.
 * @returns {string} The `run:` block.
 */
function stepScript(jobId, name) {
  const step = steps(job(raw, jobId)).find(block => block.includes(`name: ${name}`));

  assert.ok(step, `${jobId} has no "${name}" step`);

  const [, body] = step.split(/^ {8}run: \|\n/m);

  assert.ok(body, `"${name}" has no run block`);

  return body.split('\n').filter(line => line.startsWith(' '.repeat(10)) || line === '').map(line => line.slice(10)).join('\n');
}

/**
 * Runs a step script the way GitHub runs a `run:` step (`bash -e`), in a scratch directory.
 *
 * @param {string} script The script.
 * @param {Record<string, string>} env Its environment.
 * @param {Record<string, string>} [files] Files to create first, by relative path.
 * @returns {number | null} The exit status.
 */
function runStep(script, env, files = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'docs-production-step-'));

  try {
    for (const [relativePath, content] of Object.entries(files)) {
      mkdirSync(path.dirname(path.join(dir, relativePath)), { recursive: true });
      writeFileSync(path.join(dir, relativePath), content);
    }

    return spawnSync('bash', ['-eo', 'pipefail', '-c', script], { cwd: dir, env: { PATH: process.env.PATH, ...env } }).status;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('the latest-branch guard passes the latest branch only', () => {
  const script = stepScript('deploy', 'Verify this ref is the latest docs branch');

  assert.equal(runStep(script, { GITHUB_REF_NAME: 'prod-docs/19.0', LATEST_BRANCH: 'prod-docs/19.0' }), 0);
  assert.notEqual(runStep(script, { GITHUB_REF_NAME: 'prod-docs/18.1', LATEST_BRANCH: 'prod-docs/19.0' }), 0);
  assert.notEqual(runStep(script, { GITHUB_REF_NAME: 'prod-docs/19.0', LATEST_BRANCH: '' }), 0);
});

test('the assembled-version check passes only when the assembly resolved this branch', () => {
  const script = stepScript('deploy', 'Verify the assembled latest version matches this branch');
  const assembled = version => ({ 'deploy/LATEST_DOCS_VERSION': version });

  assert.equal(runStep(script, { GITHUB_REF_NAME: 'prod-docs/19.0' }, assembled('19.0')), 0);
  assert.notEqual(runStep(script, { GITHUB_REF_NAME: 'prod-docs/19.0' }, assembled('19.1')), 0);
  assert.notEqual(runStep(script, { GITHUB_REF_NAME: 'prod-docs/19.0' }), 0, 'a missing file must fail');
});

test('no fail-closed check, and no job that decides a deploy, may continue on error', () => {
  for (const name of ['Verify this ref is the latest docs branch', 'Verify the assembled latest version matches this branch']) {
    assert.doesNotMatch(stepNamed('deploy', name), /continue-on-error/, name);
  }

  for (const id of ['image', 'resolve', 'delegate', 'deploy']) {
    const [header] = jobBody(id).split(/^ {4}steps:$/m);

    assert.doesNotMatch(header, /continue-on-error/, id);
  }
});

/**
 * Evaluates a job's `if:` in a scenario. Covers the subset the file uses: `!cancelled()`,
 * `startsWith()`, property paths, string literals, `==`, `!=`, `!`, `&&`, `||`, and parentheses.
 * Anything else throws, so a new construct in a condition fails this test until it is covered.
 *
 * @param {string} id The job.
 * @param {object} context `github`, `inputs`, `needs`, and `cancelled`.
 * @returns {boolean} Whether the job runs.
 */
function jobRuns(id, context) {
  const condition = /^ {4}if: \$\{\{ (.*) \}\}$/m.exec(jobBody(id))?.[1];

  assert.ok(condition, `${id} has no if: \${{ }} condition`);

  const expression = condition
    .replace(/inputs\.([a-z-]+)/g, (match, name) => `inputs[${JSON.stringify(name)}]`)
    .replace(/==/g, '===')
    .replace(/!===/g, '!==');
  const leftover = expression
    .replace(/'[^']*'/g, '')
    .replace(/inputs\["[a-z-]+"\]/g, '')
    .replace(/\b(github|needs|startsWith|cancelled)\b(\.[a-z_]+)*/g, '')
    .replace(/[\s()!=&|,]/g, '');

  assert.equal(leftover, '', `${id}: unsupported construct in "${condition}"`);

  const startsWith = (value, prefix) => String(value).toLowerCase().startsWith(prefix.toLowerCase());
  const evaluate = new Function('github', 'inputs', 'needs', 'startsWith', 'cancelled', `return (${expression});`);

  return Boolean(evaluate(context.github, context.inputs, context.needs, startsWith, () => context.cancelled));
}

/**
 * Walks the four jobs in order for one run, the way GitHub would.
 *
 * @param {object} scenario `ref`, optional `inputs`, `imageFails`, and `cancelled`.
 * @returns {{ image: boolean, resolve: boolean, delegate: boolean, deploy: boolean }} Which jobs run.
 */
function runJobs({ ref, inputs = {}, imageFails = false, cancelled = false }) {
  const github = { ref: `refs/heads/${ref}`, ref_name: ref };
  const allInputs = { 'deploy-only': false, 'dry-run': false, ...inputs };
  const needs = { image: { result: 'skipped' }, resolve: { result: 'skipped', outputs: { latest: '' } } };
  const context = { github, inputs: allInputs, needs, cancelled };
  const ran = { image: jobRuns('image', context) && !cancelled };

  if (ran.image) {
    needs.image.result = imageFails ? 'failure' : 'success';
  }

  ran.resolve = jobRuns('resolve', context);

  if (ran.resolve) {
    needs.resolve = { result: 'success', outputs: { latest: 'prod-docs/19.0' } };
  }

  ran.delegate = jobRuns('delegate', context);
  ran.deploy = jobRuns('deploy', context);

  return ran;
}

const JOB_SCENARIOS = [
  ['a push to the latest branch builds and deploys', { ref: 'prod-docs/19.0' }, { image: true, resolve: true, delegate: false, deploy: true }],
  ['a push to an older branch builds and delegates', { ref: 'prod-docs/18.1' }, { image: true, resolve: true, delegate: true, deploy: false }],
  ['a failed image build stops everything after it', { ref: 'prod-docs/18.1', imageFails: true }, { image: true, resolve: false, delegate: false, deploy: false }],
  ['a delegated deploy-only run deploys without a build', { ref: 'prod-docs/19.0', inputs: { 'deploy-only': true } }, { image: false, resolve: true, delegate: false, deploy: true }],
  ['a dry run on a pull request branch assembles only', { ref: 'docs/feature', inputs: { 'dry-run': true } }, { image: false, resolve: true, delegate: false, deploy: true }],
  ['a dry run on an older branch never delegates', { ref: 'prod-docs/18.1', inputs: { 'dry-run': true } }, { image: false, resolve: true, delegate: false, deploy: true }],
  ['a plain dispatch on develop does nothing', { ref: 'develop' }, { image: false, resolve: true, delegate: false, deploy: false }],
  ['prod-docs/latest is ignored', { ref: 'prod-docs/latest' }, { image: false, resolve: false, delegate: false, deploy: false }],
  ['a cancelled run starts nothing', { ref: 'prod-docs/18.1', cancelled: true }, { image: false, resolve: false, delegate: false, deploy: false }],
];

for (const [label, scenario, expected] of JOB_SCENARIOS) {
  test(`job conditions: ${label}`, () => {
    assert.deepEqual(runJobs(scenario), expected);
  });
}

// The assembly script, run for real against stubbed `docker` and `node`. The stubs log every call,
// so the tests read the order of the calls, not the text of the script.

/**
 * Runs `build_current_version.sh` with two frozen versions: 17.0 in the nested VuePress layout and
 * 18.1 in the flat Astro one.
 *
 * @param {{ failInstall?: boolean, failInject?: string }} [options] Make `--install-assets`, or the
 *   injection of one version, exit non-zero.
 * @returns {{ status: number | null, output: string, calls: string[] }} The outcome and the `node`
 *   calls, one per entry.
 */
function assemble({ failInstall = false, failInject = '' } = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'docs-production-assemble-'));

  try {
    const stubDir = path.join(dir, 'bin');

    mkdirSync(stubDir);
    writeFileSync(path.join(dir, 'build_current_version.sh'),
      readFileSync(path.join(root, 'docs/deploy/build_current_version.sh'), 'utf8'));
    writeFileSync(path.join(dir, 'calls.txt'), '');
    writeFileSync(path.join(stubDir, 'node'), [
      '#!/bin/bash',
      'echo "$*" >> "$STUB_LOG"',
      'case "$1" in',
      '  getListOrPreviousVersions.mjs) printf \'LATEST_VERSION=19.0\\nPREVIOUS_VERSIONS="17.0 18.1"\\n\' ;;',
      '  injectOldDocsNotice.mjs)',
      '    if [ "$2" = --install-assets ] && [ -n "$FAIL_INSTALL" ]; then exit 1; fi',
      '    if [ -n "$FAIL_INJECT" ] && [ "$3" = "$FAIL_INJECT" ]; then exit 1; fi ;;',
      'esac',
      '',
    ].join('\n'));
    // `docker cp` of a version's nested path works for 17.0 only, as on the real images.
    writeFileSync(path.join(stubDir, 'docker'), [
      '#!/bin/bash',
      'case "$1" in',
      '  create) echo image-id ;;',
      '  cp)',
      '    case "$2" in *:/usr/share/nginx/html/docs/18.1) exit 1 ;; esac',
      '    mkdir -p "$3/docs" && touch "$3/docs/404.html" ;;',
      'esac',
      '',
    ].join('\n'));
    chmodSync(path.join(stubDir, 'node'), 0o755);
    chmodSync(path.join(stubDir, 'docker'), 0o755);

    const result = spawnSync('bash', ['build_current_version.sh'], {
      cwd: dir,
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${stubDir}${path.delimiter}${process.env.PATH}`,
        STUB_LOG: path.join(dir, 'calls.txt'),
        FAIL_INSTALL: failInstall ? '1' : '',
        FAIL_INJECT: failInject,
      },
    });
    const calls = readFileSync(path.join(dir, 'calls.txt'), 'utf8').split('\n').filter(Boolean);

    return { status: result.status, output: `${result.stdout}${result.stderr}`, calls };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const INSTALL_CALL = 'injectOldDocsNotice.mjs --install-assets ./docs/docs';
const injectCall = version => `injectOldDocsNotice.mjs ./docs/docs/${version} ${version} 19.0`;

test('the assembly installs the notice assets once, before any page links them', () => {
  const { status, calls } = assemble();

  assert.equal(status, 0);
  assert.equal(calls.filter(call => call === INSTALL_CALL).length, 1);
  // A VuePress page's staged banner is hidden only by the installed stylesheet.
  assert.ok(calls.indexOf(INSTALL_CALL) < calls.indexOf(injectCall('17.0')));
  assert.ok(calls.indexOf(injectCall('17.0')) !== -1 && calls.indexOf(injectCall('18.1')) !== -1);
});

test('the assembly injects each version after its path rewrite and canonical strip', () => {
  const { calls } = assemble();
  const rewrite = calls.indexOf('rewriteVersionedPaths.mjs ./docs/docs/18.1 18.1');

  assert.ok(rewrite !== -1 && rewrite < calls.indexOf(injectCall('18.1')));

  for (const version of ['17.0', '18.1']) {
    const strip = calls.indexOf(`stripCanonicalLinks.mjs ./docs/docs/${version}`);

    assert.ok(strip !== -1 && strip < calls.indexOf(injectCall(version)), version);
  }
});

test('a failed asset install injects no page, warns, and the assembly goes on', () => {
  const { status, output, calls } = assemble({ failInstall: true });

  assert.equal(status, 0);
  assert.deepEqual(calls.filter(call => call.startsWith('injectOldDocsNotice.mjs ./docs/docs/')), []);
  assert.match(output, /::warning::The old-docs notice assets were not installed/);
  assert.ok(calls.includes('stripCanonicalLinks.mjs ./docs/docs/18.1'), 'the versions are still assembled');
});

test('a failed injection of one version warns, and the next version is still injected', () => {
  const { status, output, calls } = assemble({ failInject: '17.0' });

  assert.equal(status, 0);
  assert.match(output, /::warning::The old-docs notice was not added to version 17\.0/);
  assert.ok(calls.includes(injectCall('18.1')));
});

// The resolver, run for real. `gh` is a stub that prints a fixed tag list and records its arguments.

const STEP_NAME = 'Find the latest stable release minor';

/**
 * The shell script of the resolver step.
 *
 * @returns {string} The `run:` block, dedented.
 */
function resolverScript() {
  const step = steps(job(raw, 'resolve')).find(block => block.includes(`name: ${STEP_NAME}`));

  assert.ok(step, `resolve has no "${STEP_NAME}" step`);

  const [, body] = step.split(/^ {8}run: \|\n/m);

  assert.ok(body, 'the resolver step has no run block');

  return body.split('\n').filter(line => line.startsWith(' '.repeat(10)) || line === '').map(line => line.slice(10)).join('\n');
}

/**
 * Runs the resolver against a stubbed `gh` that lists `tags`.
 *
 * @param {string[]} tags The tag names, as `gh release list` prints them.
 * @returns {{ status: number | null, output: string, args: string, stdout: string }} The outcome.
 */
function resolve(tags) {
  const dir = mkdtempSync(path.join(tmpdir(), 'docs-production-resolve-'));

  try {
    const stubDir = path.join(dir, 'bin');
    const ghPath = path.join(stubDir, 'gh');

    writeFileSync(path.join(dir, 'tags.txt'), tags.map(tag => `${tag}\n`).join(''));
    writeFileSync(path.join(dir, 'script.sh'), resolverScript());
    writeFileSync(path.join(dir, 'output.txt'), '');
    writeFileSync(path.join(dir, 'args.txt'), '');
    // The stub ignores `--jq`: the real flag prints one tag name per line, and so does the stub.
    mkdirSync(stubDir);
    writeFileSync(ghPath, '#!/bin/bash\nprintf \'%s\\n\' "$*" >> "$GH_STUB_ARGS"\ncat "$GH_STUB_TAGS"\n');
    chmodSync(ghPath, 0o755);

    const result = spawnSync('bash', [path.join(dir, 'script.sh')], {
      encoding: 'utf8',
      env: {
        PATH: `${stubDir}${path.delimiter}${process.env.PATH}`,
        GITHUB_OUTPUT: path.join(dir, 'output.txt'),
        GITHUB_REPOSITORY: 'handsontable/handsontable',
        GH_STUB_TAGS: path.join(dir, 'tags.txt'),
        GH_STUB_ARGS: path.join(dir, 'args.txt'),
      },
    });

    return {
      status: result.status,
      output: readFileSync(path.join(dir, 'output.txt'), 'utf8').trim(),
      args: readFileSync(path.join(dir, 'args.txt'), 'utf8'),
      stdout: result.stdout,
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('the resolver compares minors as numbers', () => {
  assert.equal(resolve(['9.2.0', '9.0.0', '10.0.0', '9.1.3']).output, 'latest=prod-docs/10.0');
  assert.equal(resolve(['10.0.0', '9.0.0', '19.0.0', '18.1.3']).output, 'latest=prod-docs/19.0');
  assert.equal(resolve(['18.9.0', '18.10.0', '18.2.1']).output, 'latest=prod-docs/18.10');
});

test('a patch released later on an older line does not move the result', () => {
  // `gh release list` is newest first: 18.1.4 came out after 19.0.0.
  assert.equal(resolve(['18.1.4', '19.0.0', '18.1.3', '18.1.0']).output, 'latest=prod-docs/19.0');
});

test('the resolver accepts a v prefix and drops anything that is not a stable release tag', () => {
  assert.equal(resolve(['v18.1.0', 'v17.0.2']).output, 'latest=prod-docs/18.1');
  assert.equal(resolve(['19.1.0-rc.1', 'nightly', '18.1.3']).output, 'latest=prod-docs/18.1');
});

test('the resolver asks for stable releases only, and reads a hundred of them', () => {
  const { args } = resolve(['18.1.0']);

  assert.match(args, /release list/);
  assert.match(args, /--exclude-pre-releases/);
  assert.match(args, /--exclude-drafts/);
  assert.match(args, /--limit 100/);
  assert.match(args, /--repo handsontable\/handsontable/);
});

test('the resolver fails, and writes no output, when the list holds no stable release', () => {
  for (const tags of [[], ['19.0.0-rc.1', 'latest']]) {
    const result = resolve(tags);

    assert.notEqual(result.status, 0, JSON.stringify(tags));
    assert.equal(result.output, '', JSON.stringify(tags));
    assert.match(result.stdout, /Could not resolve the latest docs version/);
  }
});
