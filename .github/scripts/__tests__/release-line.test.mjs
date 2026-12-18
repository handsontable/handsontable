import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { devNull, tmpdir } from 'node:os';
import path from 'node:path';
import {
  checkPatchBranch,
  patchBase,
  previousRelease,
  resolveFirstRc,
  resolveLine,
} from '../release-line.mjs';
import { repoRoot } from '../lib/repo-root.mjs';

// The state of the registry and of origin after 19.0.0: 18 is the newest maintained older major.
const AFTER_19_0_0 = {
  npmLatest: '19.0.0', npmRc: '19.0.0-rc12', ltsMajors: [16, 18], majorTags: ['18.0.0', '18.1.0', '18.1.3', '18.1.3-rc1', '18.2.0-rc1'],
};

// Same isolation as lts-branch-tag-fetch.test.mjs: a developer's git config or a hook's GIT_DIR
// must not reach the fixture.
const GIT_ENV = {
  ...process.env,
  LC_ALL: 'C',
  GIT_CONFIG_GLOBAL: devNull,
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: 'release-line test',
  GIT_AUTHOR_EMAIL: 'release-line@test.invalid',
  GIT_COMMITTER_NAME: 'release-line test',
  GIT_COMMITTER_EMAIL: 'release-line@test.invalid',
};

delete GIT_ENV.GIT_DIR;
delete GIT_ENV.GIT_WORK_TREE;
delete GIT_ENV.GIT_INDEX_FILE;

test('a new major publishes as latest and merges into master', () => {
  assert.deepEqual(resolveLine({ version: '20.0.0', ...AFTER_19_0_0 }), {
    isLts: false,
    isPatch: false,
    mergeTarget: 'master',
    npmTag: 'latest',
    rcNpmTag: 'rc',
    latestVersion: '19.0.0',
  });
});

test('a new minor of the newest major behaves as a major', () => {
  const line = resolveLine({ version: '19.1.0', ...AFTER_19_0_0 });

  assert.equal(line.npmTag, 'latest');
  assert.equal(line.rcNpmTag, 'rc');
  assert.equal(line.mergeTarget, 'master');
  assert.equal(line.isPatch, false);
});

test('a patch of the newest release publishes as latest', () => {
  assert.deepEqual(resolveLine({ version: '19.0.1', ...AFTER_19_0_0 }), {
    isLts: false,
    isPatch: true,
    mergeTarget: 'master',
    npmTag: 'latest',
    rcNpmTag: 'rc',
    latestVersion: '19.0.0',
  });
});

test('a patch RC leaves npm rc alone while it points at a newer release', () => {
  const line = resolveLine({ version: '19.0.1', ...AFTER_19_0_0, npmRc: '19.1.0-rc3' });

  assert.equal(line.rcNpmTag, 'rc-19');
  assert.equal(line.npmTag, 'latest');
});

test('an LTS patch stays on its own branch and npm tags', () => {
  assert.deepEqual(resolveLine({ version: '18.1.4', ...AFTER_19_0_0 }), {
    isLts: true,
    isPatch: true,
    mergeTarget: 'lts/18.x',
    npmTag: 'lts-18',
    rcNpmTag: 'rc-lts-18',
    latestVersion: '19.0.0',
  });
});

test('a finished stable run can be re-run, when its version is already latest', () => {
  assert.equal(resolveLine({ version: '19.0.1', ...AFTER_19_0_0, npmLatest: '19.0.1' }).npmTag, 'latest');
});

test('versions compare as numbers, not as text', () => {
  assert.equal(resolveLine({ version: '19.0.10', ...AFTER_19_0_0, npmLatest: '19.0.9' }).npmTag, 'latest');
});

test('a version below latest with no LTS branch is refused', () => {
  assert.throws(() => resolveLine({ version: '17.1.1', ...AFTER_19_0_0 }), /17\.1\.1 is lower than 19\.0\.0.*lts\/17\.x/s);
  assert.throws(
    () => resolveLine({ version: '19.0.2', ...AFTER_19_0_0, npmLatest: '19.1.0' }),
    /19\.0\.2 is lower than 19\.1\.0/
  );
});

test('an LTS line takes patches only', () => {
  assert.throws(() => resolveLine({ version: '18.2.0', ...AFTER_19_0_0 }), /LTS line takes patch releases only/);
});

test('an LTS line continues its newest release only, and a finished run can be re-run', () => {
  assert.throws(() => resolveLine({ version: '18.0.1', ...AFTER_19_0_0 }), /18\.0\.1 is lower than 18\.1\.3/);
  assert.equal(resolveLine({ version: '18.1.3', ...AFTER_19_0_0 }).npmTag, 'lts-18');
});

test('an unreadable registry or a malformed version is refused, never guessed', () => {
  assert.throws(() => resolveLine({ version: '19.0.1', ...AFTER_19_0_0, npmLatest: undefined }), /npm `latest`/);
  assert.throws(() => resolveLine({ version: '19.0.1-rc1', ...AFTER_19_0_0 }), /not a stable version/);
  assert.throws(() => resolveLine({ version: '19.0', ...AFTER_19_0_0 }), /not a stable version/);
  assert.throws(() => resolveLine({ version: '019.0.1', ...AFTER_19_0_0 }), /not a stable version/);
});

test('the pre-release path accepts a major or a minor and sends a patch to cut-release', () => {
  assert.equal(resolveFirstRc({ version: '20.0.0', ...AFTER_19_0_0 }).npmTag, 'latest');
  assert.equal(resolveFirstRc({ version: '19.1.0', ...AFTER_19_0_0 }).npmTag, 'latest');
  assert.throws(() => resolveFirstRc({ version: '19.0.1', ...AFTER_19_0_0 }), /cut-release/);
  assert.throws(() => resolveFirstRc({ version: '18.1.4', ...AFTER_19_0_0 }), /cut-release/);
  assert.throws(() => resolveFirstRc({ version: '18.2.0', ...AFTER_19_0_0 }), /patch releases only/);
});

test('the previous release is the highest stable tag of the same minor below the version', () => {
  const tags = ['18.1.3', '19.0.0-rc12', '19.0.0', '19.0.1', '19.0.10', '19.1.0', '19.0.2-rc1'];

  assert.equal(previousRelease('19.0.2', tags), '19.0.1');
  assert.equal(previousRelease('19.0.11', tags), '19.0.10');
  assert.throws(() => previousRelease('20.0.1', tags), /No stable release found below 20\.0\.1/);
  assert.throws(() => previousRelease('19.0', tags), /not a stable version/);
});

/**
 * A repository shaped like the real one: `develop` cuts `release/1.0.0`, the stable run merges
 * that branch into `master`, and the version tag moves onto the merge commit (unless told not to).
 *
 * @param {object} [options] The fixture options.
 * @param {boolean} [options.moveTag] Whether the stable run moved the tag.
 * @returns {{cwd: string, git: Function, commit: Function, publish: Function}} The repository.
 */
function createRepo({ moveTag = true } = {}) {
  const cwd = mkdtempSync(path.join(tmpdir(), 'release-line-'));
  const git = (...args) => execFileSync('git', args, {
    cwd, env: GIT_ENV, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
  const commit = (file) => {
    writeFileSync(path.join(cwd, file), file);
    git('add', file);
    git('commit', '--quiet', '--no-gpg-sign', '-m', file);

    return git('rev-parse', 'HEAD');
  };
  const publish = branch => git('update-ref', `refs/remotes/origin/${branch}`, branch);

  git('init', '--quiet', '--initial-branch=develop');
  commit('base');
  git('branch', 'master');
  commit('feature');
  git('checkout', '--quiet', '-b', 'release/1.0.0');
  commit('release-1.0.0');
  git('tag', '1.0.0');
  git('checkout', '--quiet', 'master');
  commit('only-on-master');
  git('merge', '--quiet', '--no-ff', '--no-gpg-sign', '-m', 'Merge release/1.0.0', 'release/1.0.0');

  if (moveTag) {
    git('tag', '--force', '1.0.0');
  }

  git('checkout', '--quiet', 'develop');
  commit('next-feature');
  ['develop', 'master', 'release/1.0.0'].forEach(publish);

  return { cwd, git, commit, publish };
}

/**
 * Runs a test body in a fixture repository and removes it afterwards.
 *
 * @param {object} options The `createRepo` options.
 * @param {Function} body The test body.
 */
function withRepo(options, body) {
  const repo = createRepo(options);

  try {
    body(repo);
  } finally {
    rmSync(repo.cwd, { recursive: true, force: true });
  }
}

const LINE = { version: '1.0.1', isLts: false, mergeTarget: 'master' };

test('a patch is cut from the previous release branch while it exists, extra commits included', () => {
  withRepo({}, ({ cwd, git, commit, publish }) => {
    git('checkout', '--quiet', 'release/1.0.0');
    const tip = commit('ci-fix-after-the-release');

    publish('release/1.0.0');

    const base = patchBase({ ...LINE, cwd });

    assert.equal(base.ref, 'origin/release/1.0.0');
    assert.equal(base.sha, tip);
    assert.deepEqual(base.extraCommits.map(({ subject }) => subject), ['ci-fix-after-the-release']);
  });
});

test('a patch is cut from the release tag once that branch is deleted, and the branch check accepts it', () => {
  withRepo({}, ({ cwd, git, commit }) => {
    git('update-ref', '-d', 'refs/remotes/origin/release/1.0.0');

    const base = patchBase({ ...LINE, cwd });

    assert.equal(base.ref, '1.0.0');
    assert.equal(base.sha, git('rev-parse', '1.0.0^{commit}'));
    assert.deepEqual(base.extraCommits, []);

    git('checkout', '--quiet', '-b', 'release/1.0.1', base.sha);
    commit('picked-fix');
    assert.doesNotThrow(() => checkPatchBranch({ version: '1.0.1', ref: 'release/1.0.1', cwd }));
  });
});

test('an LTS patch is cut from the LTS branch', () => {
  withRepo({}, ({ cwd, git }) => {
    git('update-ref', 'refs/remotes/origin/lts/1.x', '1.0.0^{commit}');

    const base = patchBase({ version: '1.0.1', isLts: true, mergeTarget: 'lts/1.x', cwd });

    assert.equal(base.ref, 'origin/lts/1.x');
    assert.equal(base.sha, git('rev-parse', '1.0.0^{commit}'));
  });
});

test('cutting a version that is not above every release of its minor is refused', () => {
  withRepo({}, ({ cwd, git }) => {
    git('tag', '1.0.2', 'release/1.0.0');

    assert.throws(() => patchBase({ ...LINE, cwd }), /1\.0\.2 is already released/);
  });
});

for (const moveTag of [true, false]) {
  test(`a branch cut from the previous release passes when the tag ${moveTag ? 'moved to the master merge' : 'never moved'}`, () => {
    withRepo({ moveTag }, ({ cwd, git, commit }) => {
      git('checkout', '--quiet', '-b', 'release/1.0.1', 'release/1.0.0');
      commit('picked-fix');

      assert.doesNotThrow(() => checkPatchBranch({ version: '1.0.1', ref: 'release/1.0.1', cwd }));
    });
  });

  test(`a patch branch cut from develop is refused when the tag ${moveTag ? 'moved' : 'never moved'}`, () => {
    withRepo({ moveTag }, ({ cwd, git, commit }) => {
      git('checkout', '--quiet', '-b', 'release/1.0.1', 'develop');
      commit('picked-fix');

      assert.throws(() => checkPatchBranch({ version: '1.0.1', ref: 'release/1.0.1', cwd }), /1\.0\.0/);
    });
  });
}

test('a patch branch that merged develop in after the previous release is refused', () => {
  withRepo({}, ({ cwd, git }) => {
    git('checkout', '--quiet', '-b', 'release/1.0.1', 'release/1.0.0');
    git('merge', '--quiet', '--no-ff', '--no-gpg-sign', '-m', 'Merge develop', 'develop');

    assert.throws(() => checkPatchBranch({ version: '1.0.1', ref: 'release/1.0.1', cwd }), /took commits from develop/);
  });
});

test('commits added to the previous release branch after the release are allowed, also when develop has them', () => {
  withRepo({}, ({ cwd, git, commit, publish }) => {
    git('checkout', '--quiet', 'release/1.0.0');
    commit('port-of-the-release-workflow');
    publish('release/1.0.0');
    git('checkout', '--quiet', 'develop');
    git('merge', '--quiet', '--no-ff', '--no-gpg-sign', '-m', 'Merge release/1.0.0', 'release/1.0.0');
    publish('develop');
    git('checkout', '--quiet', '-b', 'release/1.0.1', patchBase({ ...LINE, cwd }).sha);
    commit('picked-fix');

    assert.equal(checkPatchBranch({ version: '1.0.1', ref: 'release/1.0.1', cwd }), '1.0.0');
  });
});

for (const [how, named, bringDevelopIn] of [
  ['a merge', '1 in total, the newest is \\w{10} next-feature', git => git('merge', '--quiet', '--no-ff', '--no-gpg-sign', '-m', 'Merge develop', 'develop')],
  ['a fast-forward, which leaves no merge commit', '2 in total, the newest is \\w{10} Merge 1\\.0\\.0', (git) => {
    git('checkout', '--quiet', 'develop');
    git('merge', '--quiet', '--no-ff', '--no-gpg-sign', '-m', 'Merge 1.0.0', 'release/1.0.0');
    git('checkout', '--quiet', 'release/1.0.0');
    git('merge', '--quiet', '--ff-only', 'develop');
  }],
]) {
  test(`develop work that reached the previous release branch by ${how} is refused, at the cut and at the RC`, () => {
    withRepo({}, ({ cwd, git, publish }) => {
      git('checkout', '--quiet', 'release/1.0.0');
      bringDevelopIn(git);
      ['develop', 'release/1.0.0'].forEach(publish);
      git('branch', 'release/1.0.1', 'release/1.0.0');

      assert.throws(() => patchBase({ ...LINE, cwd }), new RegExp(`origin/release/1\\.0\\.0 took commits from develop.*: ${named}`));
      assert.throws(() => checkPatchBranch({ version: '1.0.1', ref: 'release/1.0.1', cwd }), new RegExp(`release/1\\.0\\.1 took commits from develop.*: ${named}`));
    });
  });
}

test('an LTS branch that holds the merge of its own release passes, also when the tag never moved', () => {
  withRepo({ moveTag: false }, ({ cwd, git, publish }) => {
    git('checkout', '--quiet', '-b', 'lts/1.x', 'release/1.0.0~1');
    git('merge', '--quiet', '--no-ff', '--no-gpg-sign', '-m', 'Merge release/1.0.0', 'release/1.0.0');
    publish('lts/1.x');

    const base = patchBase({ version: '1.0.1', isLts: true, mergeTarget: 'lts/1.x', cwd });

    assert.equal(base.sha, git('rev-parse', 'lts/1.x'));
    assert.equal(checkPatchBranch({ version: '1.0.1', ref: 'lts/1.x', cwd }), '1.0.0');
  });
});

test('an LTS branch without the previous release is refused, never replaced by the release tag', () => {
  withRepo({}, ({ cwd, git }) => {
    const cut = () => patchBase({ version: '1.0.1', isLts: true, mergeTarget: 'lts/1.x', cwd });

    assert.throws(cut, /origin\/lts\/1\.x does not contain the 1\.0\.0 release/);

    git('update-ref', 'refs/remotes/origin/lts/1.x', 'release/1.0.0~1');
    assert.throws(cut, /origin\/lts\/1\.x does not contain the 1\.0\.0 release/);
  });
});

for (const [first, second] of [['2026-01-01', '2026-02-01'], ['2026-02-01', '2026-01-01']]) {
  test(`develop work is found whatever the commit dates are (develop ${first}, release ${second})`, () => {
    withRepo({}, ({ cwd, git, commit, publish }) => {
      const dated = (date, file) => {
        commit(file);
        execFileSync('git', ['commit', '--amend', '--quiet', '--no-edit', '--no-gpg-sign', '--date', date],
          { cwd, env: { ...GIT_ENV, GIT_COMMITTER_DATE: `${date}T00:00:00Z` } });
      };

      git('checkout', '--quiet', 'develop');
      dated(first, 'unreleased-feature');
      git('branch', 'before-merge-back');
      git('checkout', '--quiet', 'release/1.0.0');
      dated(second, 'final-release-commit');
      git('tag', '--force', '1.0.0');
      publish('release/1.0.0');
      git('checkout', '--quiet', 'develop');
      git('merge', '--quiet', '--no-ff', '--no-gpg-sign', '-m', 'Merge 1.0.0', 'release/1.0.0');
      publish('develop');
      git('checkout', '--quiet', '-b', 'release/1.0.1', 'release/1.0.0');
      git('merge', '--quiet', '--no-ff', '--no-gpg-sign', '-m', 'Merge old develop', 'before-merge-back');

      assert.throws(() => checkPatchBranch({ version: '1.0.1', ref: 'release/1.0.1', cwd }), /took commits from develop/);
    });
  });
}

/**
 * Runs the script as the workflow does, with npm replaced by a fixed answer.
 *
 * @param {string} cwd The repository.
 * @param {string[]} args The script's arguments.
 * @param {object} [npm] npm's answer.
 * @returns {{status: number, names: string[], stderr: string}} The exit code and the names of the outputs.
 */
function runCli(cwd, args, npm = { ok: true, status: 200, tags: { latest: '1.0.0', rc: '1.0.0-rc1' } }) {
  const stub = `globalThis.fetch = async() => ({ ok: ${npm.ok}, status: ${npm.status}, json: async() => (${JSON.stringify(npm.tags)}) });`;
  const { status, stdout, stderr } = spawnSync(process.execPath,
    ['--import', `data:text/javascript,${encodeURIComponent(stub)}`, path.join(repoRoot(), '.github/scripts/release-line.mjs'), ...args],
    { cwd, env: { ...GIT_ENV, GITHUB_OUTPUT: '' }, encoding: 'utf8' });

  return { status, stderr, names: [...stdout.matchAll(/^([a-z-]+)=/gm)].map(([, name]) => name) };
}

// GitHub turns an output that does not exist into an empty string, so a renamed one would route a
// patch as a minor with every check green.
test('publish.yml reads only outputs that the script writes', () => {
  const publishYml = readFileSync(path.join(repoRoot(), '.github/workflows/publish.yml'), 'utf8');
  const read = step => new Set([...publishYml.matchAll(new RegExp(`steps\\.${step}\\.outputs\\.([a-z-]+)`, 'g'))].map(([, name]) => name));

  withRepo({}, ({ cwd, git }) => {
    git('remote', 'add', 'origin', cwd);

    const written = {
      line: runCli(cwd, ['resolve', '1.0.1']).names,
      base: runCli(cwd, ['base', '1.0.1']).names,
      branch: runCli(cwd, ['check-branch', '1.0.1', 'release/1.0.0']).names,
    };

    assert.deepEqual(runCli(cwd, ['first-rc', '1.1.0']).names, written.line);

    for (const [step, names] of Object.entries(written)) {
      assert.ok(read(step).size > 0, `publish.yml reads nothing from the "${step}" step`);

      for (const name of read(step)) {
        assert.ok(names.includes(name), `publish.yml reads steps.${step}.outputs.${name}, which the script does not write`);
      }
    }
  });

  // A job hands the line to later jobs under the same name, so a swapped pair shows here.
  for (const [, name, source] of publishYml.matchAll(/^ {6}([a-z-]+): \$\{\{ (?:steps\.(?:line|branch)|needs\.rc-check)\.outputs\.([a-z-]+) \}\}$/gm)) {
    assert.equal(name, source);
  }
});

test('an unreadable npm or origin stops the run', () => {
  withRepo({}, ({ cwd, git }) => {
    assert.equal(runCli(cwd, ['resolve', '1.0.1']).status, 1, 'no origin to ask for LTS branches');

    git('remote', 'add', 'origin', cwd);
    assert.equal(runCli(cwd, ['resolve', '1.0.1']).status, 0);
    assert.equal(runCli(cwd, ['resolve', '1.0.1'], { ok: false, status: 503, tags: {} }).status, 1);
    assert.equal(runCli(cwd, ['resolve', '1.0.1'], { ok: true, status: 200, tags: {} }).status, 1);
  });
});
