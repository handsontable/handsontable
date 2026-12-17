import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { repoRoot } from '../lib/repo-root.mjs';
import { job, jobIds, steps } from '../lib/workflow-text.mjs';

// A release runs the publish.yml of its own branch, so a mistake here shows up only in a real
// release. These tests pin how the workflow uses the release line, and run the real step scripts of
// the merge, the branch cut and the pre-release against a throwaway `origin`.

const root = repoRoot();
const publishYml = readFileSync(path.join(root, '.github/workflows/publish.yml'), 'utf8');
const DOC = 'See .ai/RELEASES.md.';

/**
 * A step of a publish.yml job.
 *
 * @param {string} id The job id.
 * @param {string} name The step's name.
 * @returns {string} The step's text.
 */
function step(id, name) {
  const found = steps(job(publishYml, id)).find(body => new RegExp(`^(?:- | {8})name: ${name}$`, 'm').test(body));

  assert.ok(found, `publish.yml: ${id} has no step named "${name}"`);

  return found;
}

test('every npm publish takes its tag from the release line', () => {
  const tags = [...publishYml.matchAll(/npm publish .*--tag (\S+)$/gm)].map(([, tag]) => tag);

  assert.deepEqual(tags, ['"$NPM_TAG"', '"$NPM_TAG"', '"$NPM_TAG"'], `A fixed tag publishes an LTS patch as latest or rc. ${DOC}`);
  assert.match(step('first-rc-publish', 'Publish'), /NPM_TAG: \$\{\{ needs\.first-rc-build\.outputs\.rc-npm-tag \}\}/);
  assert.match(step('rc-publish', 'Publish'), /NPM_TAG: \$\{\{ needs\.rc-build\.outputs\.rc-npm-tag \}\}/);
  assert.match(step('stable-publish', 'Publish'), /NPM_TAG: \$\{\{ needs\.stable-prepare\.outputs\.npm-tag \}\}/);
});

// GitHub reads a value that does not exist as an empty string and reports nothing. With `is-patch`
// empty, a patch takes the route of a minor and is merged into develop.
test('every value a job reads from another job or step exists', () => {
  for (const id of jobIds(publishYml)) {
    const body = job(publishYml, id).replace(/^\s*#.*$/gm, '');
    const [, inline, list = ''] = /^ {4}needs:(?: (.+))?\n((?: {6}- .+\n)*)/m.exec(body) ?? [];
    const needs = `${inline ?? ''} ${list}`.match(/[\w-]*\w[\w-]*/g) ?? [];

    for (const [, source, output] of body.matchAll(/\bneeds\.([\w-]+)\.(?:outputs\.([\w-]+)|result)/g)) {
      assert.ok(needs.includes(source), `${id} reads needs.${source}, which is not in its \`needs\``);

      if (output) {
        const [, declared = ''] = /^ {4}outputs:\n((?: {6}.*\n)*)/m.exec(job(publishYml, source)) ?? [];

        assert.match(declared, new RegExp(`^ {6}${output}: `, 'm'), `${id} reads needs.${source}.outputs.${output}, which ${source} does not declare`);
      }
    }

    for (const [, source] of body.matchAll(/\bsteps\.([\w-]+)\.(?:outputs|outcome|conclusion)\b/g)) {
      assert.match(body, new RegExp(`^ {6}(?:- |  )id: ${source}$`, 'm'), `${id} reads steps.${source}, and no step of it has that id`);
    }
  }
});

test('the release line is resolved before anything is pushed', () => {
  for (const [id, push] of [['first-rc-build', 'Commit and push'], ['stable-prepare', 'Commit and push']]) {
    const body = job(publishYml, id);
    const resolved = body.indexOf('name: Resolve the release line\n');

    assert.ok(resolved > -1 && resolved < body.indexOf(`name: ${push}\n`), `${id} must fail on a wrong version before it pushes`);
  }

  for (const id of ['rc-check', 'stable-prepare']) {
    assert.match(step(id, 'Resolve the release line'), /release-line\.mjs resolve '\$\{\{ steps\.version\.outputs\.version \}\}'$/m);
  }

  assert.match(step('first-rc-build', 'Resolve the release line'), /release-line\.mjs first-rc /,
    'first-rc-build cuts from develop, so it must refuse a patch');
});

test('a patch RC is checked before the RC job writes anything', () => {
  assert.match(step('rc-check', 'Verify the patch continues the previous release'), /if: \$\{\{ steps\.line\.outputs\.is-patch == 'true' \}\}/);
  assert.ok(step('rc-check', 'Verify the patch continues the previous release')
    .includes("release-line.mjs check-branch '${{ steps.version.outputs.version }}' 'origin/${{ github.ref_name }}'\n"));
});

test('the RC check runs the scripts of the release branch with read access only', () => {
  const body = job(publishYml, 'rc-check');

  assert.match(body, /^ {4}permissions:\n {6}contents: read\b[^\n]*\n {4}\S/m, 'without its own block the job can push and mint the npm publish token');
  assert.match(body, /uses: actions\/checkout@[\s\S]*?\n {10}persist-credentials: false$/m);
});

test('only an X.Y.0 release is merged into develop by the workflow', () => {
  assert.match(step('stable-merge', 'Merge to develop'), /^ {8}if: \$\{\{ needs\.stable-prepare\.outputs\.is-patch != 'true' \}\}$/m);
  assert.match(step('stable-merge', 'Prepare the merge-back pull request'), /^ {8}if: \$\{\{ needs\.stable-prepare\.outputs\.is-patch == 'true' \}\}$/m);
  assert.match(step('stable-merge', 'Prepare the merge-back pull request'), /^ {8}continue-on-error: true$/m,
    'a failed pull request must not hold back the npm publish');
});

test('an LTS release gives the GitHub "Latest" mark back, after the last edit of the release', () => {
  const names = steps(job(publishYml, 'stable-prepare')).map(body => /^(?:- | {8})name: (.+)$/m.exec(body)?.[1]);

  assert.equal(names.at(-1), 'Keep the newest release marked as Latest');
  assert.match(step('stable-prepare', 'Keep the newest release marked as Latest'),
    /^ {8}if: \$\{\{ !cancelled\(\) && steps\.line\.outputs\.is-lts == 'true' \}\}$/m, 'a failed step above must not leave the mark on the LTS release');
});

test('the docs preview follows the npm publish, and its failure does not fail the RC', () => {
  const body = job(publishYml, 'rc-docs-preview');

  assert.match(body, /^ {4}needs: \[rc-build, rc-publish\]$/m, 'the preview of an RC that was not published names a version nobody can install');
  assert.match(body, /^ {4}continue-on-error: true$/m, 'componentsource.yml builds its package only after a green Publish run');
  assert.match(body, /^ {4}permissions:\n {6}actions: write$/m);
  assert.match(readFileSync(path.join(root, '.github/workflows/docs-staging.yml'), 'utf8'), /^ {2}workflow_dispatch:$/m);

  withOrigin(({ runStep, readLog }) => {
    runStep('rc-docs-preview', 'Start the docs staging deployment', { 'github.ref_name': 'release/18.1.4', 'secrets.GITHUB_TOKEN': 'workflow' });

    assert.match(readLog(), /^\[workflow\] workflow run docs-staging\.yml --repo \S+ --ref release\/18\.1\.4$/m);
  });
});

test('the merge job may push the branches and open the merge-back pull request', () => {
  assert.match(job(publishYml, 'stable-merge'), /^ {4}permissions:\n {6}contents: write\n {6}pull-requests: write\b/m);
});

test('the branch cut publishes nothing', () => {
  const body = job(publishYml, 'cut-release-branch');

  assert.match(body, /^ {4}if: github\.event_name == 'workflow_dispatch' && inputs\.cut-release != ''$/m);
  assert.match(body, /^ {4}permissions:\n {6}contents: read\b/m);
  assert.match(steps(body)[0], /if: \$\{\{ github\.ref != 'refs\/heads\/develop' \}\}\n[\s\S]*exit 1$/m, 'the rules of an older line must not cut a branch');
  assert.doesNotMatch(body, /npm publish|nuget push|gh release/);
  assert.doesNotMatch(body, /run: [^\n]*inputs\.cut-release/, 'the typed version must reach the shell as an env var, never as code');

  for (const id of jobIds(publishYml).filter(name => name !== 'cut-release-branch')) {
    assert.doesNotMatch(job(publishYml, id), /^ {4}needs:.*cut-release-branch/m, `${id} must not follow the branch cut`);
  }
});

// The workflow is ported to older lines together with what it calls. This test travels with it, so
// a port that forgets a script fails on that branch and not in the middle of a release.
test('every script publish.yml runs exists', () => {
  const called = new Set([...publishYml.matchAll(/(?:node|bash) (?:\.\/)?((?:\.github|docs|scripts|bin)\/[\w./-]+\.(?:mjs|js|sh))/g)]
    .map(([, file]) => file));

  assert.ok(called.size > 10, 'the pattern no longer finds the scripts publish.yml runs');

  for (const file of [...called, 'bin/changelog', 'scripts/utils/pre-release.mjs', '.github/workflows/docs-staging.yml']) {
    assert.ok(existsSync(path.join(root, file)), `publish.yml runs ${file}, which this branch does not have. ${DOC}`);
  }
});

/**
 * The script of a step, with its `${{ }}` expressions replaced.
 *
 * @param {string} body The step's text.
 * @param {Record<string, string>} values Expression to value.
 * @returns {{script: string, env: Record<string, string>}} The script and the step's env.
 */
function render(body, values) {
  const fill = text => text.replace(/\$\{\{ (.+?) \}\}/g, (_, expression) => {
    assert.ok(expression in values, `the test gives no value for \${{ ${expression} }}`);

    return values[expression];
  });
  const [, inline] = /^ {8}run: (?!\|)(.+)$/m.exec(body) ?? [];
  const [, block = ''] = /^ {8}run: \|\n((?: {10}.*\n|\n)*)/m.exec(`${body}\n`) ?? [];
  const [, env = ''] = /^ {8}env:\n((?: {10}.*\n)*)/m.exec(body) ?? [];

  return {
    script: fill(inline ?? block.replace(/^ {10}/gm, '')),
    env: Object.fromEntries([...env.matchAll(/^ {10}([A-Z_]+): (.*)$/gm)].map(([, name, value]) => [name, fill(value)])),
  };
}

const REPO = 'handsontable/handsontable';
const pkg = version => `{\n  "name": "handsontable",\n  "version": "${version}"\n}\n`;
const changelog = (...versions) => `<!-- UNVERSIONED -->\n\n${versions.map(version => `## [${version}] - 2026-01-01\n\n### Fixed\n- A fix.\n`).join('\n')}`;

/**
 * Builds an `origin` with 18.1.3 (on lts/18.x) and 19.0.0 (on master) released, a patch branch with
 * one commit for each line, and a clone that runs the workflow's steps. `gh` is a stub that records
 * its calls, and github.com URLs lead to the local `origin`.
 *
 * @param {Function} body The test body.
 */
function withOrigin(body) {
  const dir = mkdtempSync(path.join(tmpdir(), 'release-flow-'));
  const [origin, clone, bin, temp] = ['origin.git', 'clone', 'bin', 'temp'].map(name => path.join(dir, name));
  const env = {
    PATH: `${bin}${path.delimiter}${process.env.PATH}`,
    HOME: dir,
    LC_ALL: 'C',
    GIT_CONFIG_GLOBAL: path.join(dir, 'gitconfig'),
    GIT_CONFIG_NOSYSTEM: '1',
    RUNNER_TEMP: temp,
    GITHUB_OUTPUT: path.join(temp, 'output'),
    GITHUB_STEP_SUMMARY: path.join(temp, 'summary'),
    RELEASE_BRANCH_PREFIX: 'release/',
    LTS_BRANCH_PREFIX: 'lts/',
    GH_LOG: path.join(temp, 'gh.log'),
    GH_RELEASES: '[]',
    GH_DENY: '',
    GH_PR: '',
  };
  const author = { GIT_AUTHOR_NAME: 'A', GIT_AUTHOR_EMAIL: 'a@test.invalid', GIT_COMMITTER_NAME: 'A', GIT_COMMITTER_EMAIL: 'a@test.invalid' };
  const git = (...args) => execFileSync('git', args, {
    cwd: clone, env: { ...env, ...author }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
  const commit = (message, files) => {
    for (const [file, content] of Object.entries(files)) {
      mkdirSync(path.dirname(path.join(clone, file)), { recursive: true });
      writeFileSync(path.join(clone, file), content);
    }
    git('add', '--all');
    git('commit', '--quiet', '-m', message);
  };
  const runStep = (id, name, values, extraEnv = {}) => {
    const { script, env: stepEnv } = render(step(id, name), { 'github.repository': REPO, 'github.server_url': 'https://github.com', ...values });
    const file = path.join(temp, 'step.sh');

    // The workflow writes to /tmp, which every test file running at the same time shares.
    writeFileSync(file, script.replaceAll('/tmp/', `${temp}/`));

    return spawnSync('bash', ['-e', file], { cwd: clone, env: { ...env, ...stepEnv, ...extraEnv }, encoding: 'utf8' });
  };

  try {
    [clone, bin, temp].forEach(folder => mkdirSync(folder));
    // `useConfigOnly` makes a step that forgot to set the bot's identity fail here, as it does in CI.
    writeFileSync(env.GIT_CONFIG_GLOBAL, [
      '[user]', '\tuseConfigOnly = true', '[commit]', '\tgpgsign = false',
      ...['', 'x-access-token:app@', 'x-access-token:workflow@'].flatMap(login => [
        `[url "${origin}"]`, `\tinsteadOf = https://${login}github.com/${REPO}.git`]),
      '',
    ].join('\n'));
    writeFileSync(path.join(bin, 'gh'), [
      '#!/usr/bin/env bash',
      'echo "[${GH_TOKEN:-$GITHUB_TOKEN}] $*" >> "$GH_LOG"',
      'case "$1 $2" in',
      '  "release list") echo "$GH_RELEASES" ;;',
      '  "pr list") echo "$GH_PR" ;;',
      '  "pr create") if [ "$GH_TOKEN" = "$GH_DENY" ] || [ "$GH_DENY" = "all" ]; then exit 1; fi; echo "https://github.com/pr/1" ;;',
      'esac',
      '',
    ].join('\n'));
    chmodSync(path.join(bin, 'gh'), 0o755);

    execFileSync('git', ['init', '--quiet', '--bare', '--initial-branch=develop', origin], { env });
    git('init', '--quiet', '--initial-branch=develop');
    git('remote', 'add', 'origin', `https://github.com/${REPO}.git`);
    ['release-line.mjs', 'patch-merge-back.mjs', 'rc-prerelease-tag.mjs', 'release-merge-check.sh', 'slack-rc-commits.mjs', 'purge-jsdelivr-cache.mjs'].forEach(file =>
      cpSync(path.join(root, '.github/scripts', file), path.join(clone, '.github/scripts', file)));
    cpSync(path.join(root, 'bin/lib/published-entries.js'), path.join(clone, 'bin/lib/published-entries.js'));
    commit('18.1.3', { 'CHANGELOG.md': changelog('18.1.3'), 'handsontable/package.json': pkg('18.1.3') });
    git('tag', '18.1.3');
    git('branch', 'lts/18.x');
    commit('19.0.0', { 'CHANGELOG.md': changelog('19.0.0', '18.1.3'), 'handsontable/package.json': pkg('19.0.0') });
    git('tag', '19.0.0');
    git('branch', 'master');
    git('branch', 'release/19.0.0');
    commit('Next minor (#20)', { 'feature.js': 'next minor' });
    git('checkout', '--quiet', '-b', 'release/19.0.1', '19.0.0');
    commit('19.0.1', { 'CHANGELOG.md': changelog('19.0.1', '19.0.0', '18.1.3'), 'handsontable/package.json': pkg('19.0.1'), 'fix.js': 'x' });
    git('checkout', '--quiet', '-b', 'release/18.1.4', '18.1.3');
    commit('18.1.4', { 'CHANGELOG.md': changelog('18.1.4', '18.1.3'), 'handsontable/package.json': pkg('18.1.4'), 'fix.js': 'x' });
    git('push', '--quiet', 'origin', '--all');
    git('push', '--quiet', 'origin', '--tags');
    // A CI checkout holds the release branch only, and every other branch as a remote one.
    git('checkout', '--quiet', '--detach');
    git('branch', '--list', '--format=%(refname:short)').split('\n').filter(name => !name.startsWith('('))
      .forEach(name => git('branch', '--quiet', '-D', name));
    git('fetch', '--quiet', 'origin');

    const onOrigin = ref => execFileSync('git', ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], { cwd: origin, env, encoding: 'utf8' }).trim();
    const readLog = () => (existsSync(env.GH_LOG) ? readFileSync(env.GH_LOG, 'utf8') : '');

    body({ git, runStep, onOrigin, readLog, env, clone, commit });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * Runs the steps of `stable-merge` for a patch, in order.
 *
 * @param {object} origin What `withOrigin` gives.
 * @param {Function} origin.git Runs git in the clone.
 * @param {Function} origin.runStep Runs a step of the workflow in the clone.
 * @param {string} version The patch.
 * @param {string} target The branch it merges into.
 * @param {object} [extraEnv] More env for the pull request step.
 * @returns {void}
 */
function mergePatch({ git, runStep }, version, target, extraEnv) {
  const values = {
    'needs.stable-prepare.outputs.version': version,
    'needs.stable-prepare.outputs.release-branch': `release/${version}`,
    'needs.stable-prepare.outputs.merge-target': target,
    'needs.stable-prepare.outputs.is-lts': String(target !== 'master'),
    'steps.release-token.outputs.token': 'app',
    'secrets.GITHUB_TOKEN': 'workflow',
  };

  git('checkout', '--quiet', `release/${version}`);

  for (const name of ['Check merge compatibility', 'Merge to the release line', 'Move version tag to the post-merge commit', 'Prepare the merge-back pull request']) {
    const { status, stderr, stdout } = runStep('stable-merge', name, values, name.startsWith('Prepare') ? extraEnv : {});

    assert.equal(status, 0, `"${name}" failed:\n${stdout}\n${stderr}`);
  }
}

test('an LTS patch moves lts/18.x only: master and develop stay where they are', () => {
  withOrigin((origin) => {
    const before = [origin.onOrigin('master'), origin.onOrigin('develop')];

    mergePatch(origin, '18.1.4', 'lts/18.x');

    assert.deepEqual([origin.onOrigin('master'), origin.onOrigin('develop')], before);
    assert.equal(origin.onOrigin('lts/18.x'), origin.onOrigin('release/18.1.4'));
    assert.match(origin.readLog(), new RegExp(`git/refs/tags/18\\.1\\.4 -X PATCH -f sha=${origin.onOrigin('lts/18.x')}`), 'the tag follows the LTS branch');
  });
});

test('a patch of the newest line moves master, and leaves develop to the pull request', () => {
  withOrigin((origin) => {
    const before = [origin.onOrigin('lts/18.x'), origin.onOrigin('develop')];

    mergePatch(origin, '19.0.1', 'master');

    assert.deepEqual([origin.onOrigin('lts/18.x'), origin.onOrigin('develop')], before);
    assert.equal(origin.onOrigin('master'), origin.onOrigin('release/19.0.1'));
    assert.equal(origin.onOrigin('merge/19.0.1-to-develop^1'), origin.onOrigin('develop'));
    assert.equal(origin.onOrigin('merge/19.0.1-to-develop^2'), origin.onOrigin('release/19.0.1'));
    assert.match(origin.readLog(), /\[app\] pr create .*--base develop --head merge\/19\.0\.1-to-develop/);
    assert.match(readFileSync(origin.env.GITHUB_OUTPUT, 'utf8'), /^pr-url=https:\/\/github\.com\/pr\/1$/m);
  });
});

test('after its merge-back, the next release from develop merges into master with no conflict', () => {
  withOrigin((origin) => {
    mergePatch(origin, '19.0.1', 'master');
    origin.git('fetch', '--quiet', 'origin');
    origin.git('checkout', '--quiet', '-b', 'release/19.1.0', 'origin/merge/19.0.1-to-develop');
    origin.commit('19.1.0', { 'CHANGELOG.md': changelog('19.1.0', '19.0.1', '19.0.0', '18.1.3'), 'handsontable/package.json': pkg('19.1.0') });

    assert.doesNotThrow(() => origin.git('merge-tree', '--write-tree', 'origin/master', 'HEAD'));
  });
});

test('the pull request falls back to the workflow token, then to a link, and a re-run keeps the branch', () => {
  withOrigin((origin) => {
    mergePatch(origin, '19.0.1', 'master', { GH_DENY: 'app' });
    assert.match(origin.readLog(), /\[workflow\] pr create/);
    assert.match(readFileSync(origin.env.GITHUB_STEP_SUMMARY, 'utf8'), /approve the workflows to run/);

    const pushed = origin.onOrigin('merge/19.0.1-to-develop');

    writeFileSync(origin.env.GITHUB_OUTPUT, '');
    mergePatch(origin, '19.0.1', 'master', { GH_DENY: 'all' });
    assert.equal(origin.onOrigin('merge/19.0.1-to-develop'), pushed);

    const output = readFileSync(origin.env.GITHUB_OUTPUT, 'utf8');

    assert.match(output, /^pr-url=$/m, 'a link is not a pull request, so Slack must not report one');
    assert.match(output, /^compare-url=https:\/\/github\.com\/handsontable\/handsontable\/compare\/develop\.\.\.merge/m);
  });
});

test('a re-run says so when the merge-back branch misses a later release commit', () => {
  withOrigin((origin) => {
    mergePatch(origin, '19.0.1', 'master');
    writeFileSync(origin.env.GH_LOG, '');
    mergePatch(origin, '19.0.1', 'master', { GH_PR: 'https://github.com/pr/1' });
    assert.doesNotMatch(origin.readLog(), /pr create/, 'a re-run finds the open pull request');
    assert.equal(readFileSync(origin.env.GITHUB_OUTPUT, 'utf8').match(/^note=Review it and merge it/gm).length, 2, 'nothing changed, so nothing to warn about');

    origin.git('checkout', '--quiet', 'release/19.0.1');
    origin.commit('19.0.1', { 'hot.config.js': 'new release date' });
    origin.git('push', '--quiet', 'origin', 'release/19.0.1');
    mergePatch(origin, '19.0.1', 'master');
    assert.match(readFileSync(origin.env.GITHUB_OUTPUT, 'utf8'), /^note=.*Delete the branch and re-run/m);
  });
});

test('the Slack message names the branch, the docs and the next step of each kind of release', () => {
  withOrigin(({ runStep }) => {
    const notify = (version, isLts, isPatch, target, mergeBack = {}) => {
      const values = {
        'needs.stable-build.outputs.version': version,
        'needs.stable-publish.result': 'success',
        'needs.stable-publish-nuget.result': 'success',
        'needs.stable-publish.outputs.docs-result': 'success',
        'needs.stable-build.outputs.develop-merge-pr': '',
        'needs.stable-build.outputs.develop-merge-result': isPatch ? 'skipped' : 'success',
        'github.run_id': '1',
        'needs.stable-prepare.outputs.is-lts': String(isLts),
        'needs.stable-prepare.outputs.is-patch': String(isPatch),
        'needs.stable-prepare.outputs.merge-target': target,
        'needs.stable-merge.outputs.merge-back-pr': mergeBack.pr ?? '',
        'needs.stable-merge.outputs.merge-back-compare': mergeBack.compare ?? '',
        'needs.stable-merge.outputs.merge-back-note': mergeBack.note ?? '',
      };
      const { status, stdout, stderr } = runStep('stable-notify', 'Prepare and send Slack message', values);

      assert.equal(status, 0, stderr);

      return JSON.stringify(JSON.parse(stdout.slice(stdout.indexOf('{'))));
    };

    const lts = notify('18.1.4', true, true, 'lts/18.x', { pr: 'https://github.com/pr/1', note: 'Review it.' });

    assert.match(lts, /tree\/lts\/18\.x\|lts\/18\.x>/);
    assert.match(lts, /blob\/lts\/18\.x\/CHANGELOG\.md/);
    assert.match(lts, /handsontable\.com\/docs\/18\.1\/javascript-data-grid/);
    assert.match(lts, /Next step.*https:\/\/github\.com\/pr\/1\|the prepared pull request>\. Review it\./);
    assert.match(lts, /:white_check_mark: :github:/);

    const minor = notify('19.1.0', false, false, 'master');

    assert.match(minor, /tree\/master\|master>/);
    assert.match(minor, /handsontable\.com\/docs\/javascript-data-grid/);
    assert.doesNotMatch(minor, /Next step|Non-critical failures/);

    for (const mergeBack of [{}, { compare: 'https://github.com/compare', note: 'Open it.' }]) {
      const failed = notify('19.0.1', false, true, 'master', mergeBack);

      assert.match(failed, /:x: :github:/, 'a patch with no pull request is not done');
      assert.match(failed, /Non-critical failures/);
      assert.equal(failed.includes('https://github.com/compare|open it here>. Open it.'), 'compare' in mergeBack);
    }
  });
});

test('the Slack message of an RC checks the branch the release merges into, and lists the fixes of rc1', () => {
  withOrigin(({ git, commit, runStep }) => {
    const notify = (rcVersion, target, previous) => {
      const { status, stdout, stderr } = runStep('rc-notify', 'Prepare and send Slack message', {
        'needs.rc-build.outputs.rc-version': rcVersion,
        'needs.rc-build.outputs.changelog-synced': 'false',
        'needs.rc-build.outputs.merge-target': target,
        'needs.rc-build.outputs.previous-version': previous,
        'needs.rc-publish.result': 'success',
        'needs.rc-publish-nuget.result': 'success',
        'github.ref_name': `release/${rcVersion.replace(/-rc\d+$/, '')}`,
        'github.run_id': '1',
      });

      assert.equal(status, 0, stderr);

      return JSON.stringify(JSON.parse(stdout.slice(stdout.indexOf('{'))));
    };

    // The message names the target only when the merge conflicts, so make it conflict.
    git('checkout', '--quiet', '-B', 'lts/18.x', 'origin/lts/18.x');
    commit('Conflict', { 'fix.js': 'other' });
    git('push', '--quiet', 'origin', 'lts/18.x');
    git('checkout', '--quiet', 'release/18.1.4');
    commit('Fix the crash (#50)', { 'crash.js': 'x' });
    git('push', '--quiet', 'origin', 'release/18.1.4');

    const lts = notify('18.1.4-rc1', 'lts/18.x', '18.1.3');

    assert.match(lts, /Merge into `lts\/18\.x`/);
    assert.doesNotMatch(lts, /`master`/);
    assert.match(lts, /Fix the crash/, 'rc1 has no earlier RC, so its list starts at the previous release');

    git('tag', '18.1.4-rc1');
    commit('Fix the leak (#51)', { 'leak.js': 'x' });

    const second = notify('18.1.4-rc2', 'lts/18.x', '18.1.3');

    assert.match(second, /Fix the leak/);
    assert.doesNotMatch(second, /Fix the crash/);
  });
});

test('cut-release refuses a line whose publish.yml cannot release a patch, and creates the branch otherwise', () => {
  withOrigin(({ git, commit, runStep, onOrigin }) => {
    const valuesFor = ref => ({
      'inputs.cut-release': '19.0.2',
      'steps.base.outputs.base-ref': 'release/19.0.1',
      'steps.base.outputs.base-sha': git('rev-parse', ref),
      'steps.base.outputs.previous-version': '19.0.1',
      'steps.base.outputs.extra-commits': '0',
      'steps.release-token.outputs.token': 'app',
    });

    assert.equal(runStep('cut-release-branch', 'Verify the base can release a patch', valuesFor('origin/release/19.0.1')).status, 1,
      'a base with no publish.yml at all');

    git('checkout', '--quiet', 'release/19.0.1');
    commit('Old workflow', { '.github/workflows/publish.yml': 'on:\n  push:\n' });
    assert.equal(runStep('cut-release-branch', 'Verify the base can release a patch', valuesFor('HEAD')).status, 1, 'an old publish.yml');

    commit('Mention the new flow', { '.github/workflows/publish.yml': '# publish-rc: see release-line.mjs\non:\n  push:\n' });
    assert.equal(runStep('cut-release-branch', 'Verify the base can release a patch', valuesFor('HEAD')).status, 1, 'a comment is not the flow');

    for (const line of [/^ +publish-rc:.*$/m, /^ +run: node \.github\/scripts\/release-line\.mjs .*$/gm]) {
      commit('Half a port', { '.github/workflows/publish.yml': publishYml.replace(line, '') });
      assert.equal(runStep('cut-release-branch', 'Verify the base can release a patch', valuesFor('HEAD')).status, 1, `a base without ${line}`);
    }

    commit('Port the release workflow', { '.github/workflows/publish.yml': publishYml });
    assert.equal(runStep('cut-release-branch', 'Verify the base can release a patch', valuesFor('HEAD')).status, 0);
    assert.equal(runStep('cut-release-branch', 'Verify the base can release a patch', valuesFor('HEAD~1')).status, 1,
      'the base counts, not the branch the run has checked out');

    const values = valuesFor('HEAD');
    const { status, stderr } = runStep('cut-release-branch', 'Create release branch', values);

    assert.equal(status, 0, stderr);
    assert.equal(onOrigin('release/19.0.2'), values['steps.base.outputs.base-sha']);
    assert.equal(runStep('cut-release-branch', 'Create release branch', values).status, 1, 'an existing branch is never moved');
  });
});

test('the first RC of a patch creates the pre-release, and later ones move it', () => {
  withOrigin(({ runStep, readLog, clone }) => {
    writeFileSync(path.join(clone, '.github/scripts/release-notes.mjs'), 'console.log("notes");\n');

    const values = { 'needs.rc-build.outputs.rc-version': '19.0.1-rc1', 'needs.rc-build.outputs.is-patch': 'true', 'secrets.GITHUB_TOKEN': 'workflow' };
    const minor = { ...values, 'needs.rc-build.outputs.rc-version': '19.1.0-rc4', 'needs.rc-build.outputs.is-patch': 'false' };

    assert.equal(runStep('rc-release', 'Update GitHub release', minor).status, 1, 'a minor starts from its pre-release, so a missing one is an error');
    assert.doesNotMatch(readLog(), /release create/);

    const first = runStep('rc-release', 'Update GitHub release', values);

    assert.equal(first.status, 0, first.stderr);
    assert.match(readLog(), /\[workflow\] release create 19\.0\.1-rc1 --verify-tag --prerelease --title 19\.0\.1-rc /,
      'the App token would start this workflow again, as the first RC of a minor');

    const second = runStep('rc-release', 'Update GitHub release', { ...values, 'needs.rc-build.outputs.rc-version': '19.0.1-rc2' },
      { GH_RELEASES: JSON.stringify([{ tagName: '19.0.1-rc1', isPrerelease: true }]) });

    assert.equal(second.status, 0, second.stderr);
    assert.match(readLog(), /release edit 19\.0\.1-rc1 --tag 19\.0\.1-rc2 /);
  });
});

test('an LTS release leaves the "Latest" mark on the newest release', () => {
  withOrigin(({ runStep, readLog }) => {
    runStep('stable-prepare', 'Keep the newest release marked as Latest', { 'steps.line.outputs.latest-version': '19.0.0', 'secrets.GITHUB_TOKEN': 'workflow' });

    assert.match(readLog(), /release edit 19\.0\.0 --latest /);
  });
});

test('the CDN purge covers the npm tag the release moved, and no other', () => {
  withOrigin(({ clone, runStep }) => {
    const stub = `data:text/javascript,${encodeURIComponent('globalThis.fetch = async() => ({ ok: true, status: 200 });')}`;
    const purge = (version, npmTag) => {
      const { status, stdout, stderr } = runStep('stable-publish', 'Purge jsDelivr CDN cache',
        { 'needs.stable-build.outputs.version': version, 'needs.stable-prepare.outputs.npm-tag': npmTag }, { NODE_OPTIONS: `--import=${stub}` });

      assert.equal(status, 0, stderr);

      return new Set([...stdout.matchAll(/^Purging @(\S+) cache/gm)].map(([, tag]) => tag));
    };

    ['dist/a.js', 'styles/a.css'].forEach((file) => {
      mkdirSync(path.dirname(path.join(clone, 'handsontable/tmp', file)), { recursive: true });
      writeFileSync(path.join(clone, 'handsontable/tmp', file), '');
    });

    assert.deepEqual(purge('18.1.4', 'lts-18'), new Set(['lts-18', '18', '18.1']));
    assert.deepEqual(purge('19.0.1', 'latest'), new Set(['latest', '19', '19.0']));
  });
});

test('the changelog section of a patch is built at rc1 only', () => {
  withOrigin(({ runStep, env, clone }) => {
    const npm = path.join(path.dirname(clone), 'bin/npm');
    const values = rc => ({ 'steps.version.outputs.version': '19.0.2', 'steps.rc-version.outputs.rc-version': `19.0.2-rc${rc}` });

    writeFileSync(npm, '#!/usr/bin/env bash\necho "npm $*" >> "$GH_LOG"\n');
    chmodSync(npm, 0o755);

    assert.equal(runStep('rc-build', 'Update changelog RC version and date', values(1)).status, 0);
    assert.match(readFileSync(env.GH_LOG, 'utf8'), /^npm run changelog consume$/m);
    assert.equal(runStep('rc-build', 'Update changelog RC version and date', values(2)).status, 1,
      'a section that disappeared after rc1 must not be rebuilt from the few entries still pending');
  });
});

test('an RC with no section and no pending entry stops before the build', () => {
  withOrigin(({ git, runStep, clone }) => {
    const check = version => runStep('rc-check', 'Verify there is a changelog to publish', { 'steps.version.outputs.version': version }).status;

    git('checkout', '--quiet', 'release/19.0.1');
    assert.equal(check('19.0.2'), 1);

    mkdirSync(path.join(clone, '.changelogs'));
    writeFileSync(path.join(clone, '.changelogs/7.json'), '{}');
    assert.equal(check('19.0.2'), 0);
  });
});
