import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { devNull, tmpdir } from 'node:os';
import path from 'node:path';
import {
  buildMergeBack,
  extractSection,
  insertSection,
  raiseCategoryHeadings,
  unmatchedCommits,
} from '../patch-merge-back.mjs';

const GIT_ENV = {
  ...process.env,
  LC_ALL: 'C',
  GIT_CONFIG_GLOBAL: devNull,
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: 'patch-merge-back test',
  GIT_AUTHOR_EMAIL: 'patch-merge-back@test.invalid',
  GIT_COMMITTER_NAME: 'patch-merge-back test',
  GIT_COMMITTER_EMAIL: 'patch-merge-back@test.invalid',
};

delete GIT_ENV.GIT_DIR;
delete GIT_ENV.GIT_WORK_TREE;
delete GIT_ENV.GIT_INDEX_FILE;

const DOCS = 'docs/content/guides/upgrade-and-migration';
const link = number => `[#${number}](https://github.com/handsontable/handsontable/pull/${number})`;
const changelog = (...sections) => ['# Changelog', '', '<!-- UNVERSIONED -->', '', ...sections].join('\n');
const section = (version, ...numbers) => [
  `## [${version}] - 2026-01-01`, '', '### Fixed', ...numbers.map(number => `- Fixed ${number}. ${link(number)}`), '', '',
].join('\n');
const docsPage = (...sections) => ['[[toc]]', '', ...sections].join('\n');
const docsSection = (version, ...numbers) => [
  `## ${version}`, '', '#### Fixed', ...numbers.map(number => `- Fixed ${number}. ${link(number)}`), '', '',
].join('\n');
const pkg = version => `{\n  "name": "x",\n  "version": "${version}",\n  "exports": { "a": "b" }\n}\n`;
const hotConfig = (version, date) => `module.exports = {\n  HOT_FILENAME: 'handsontable',\n  HOT_VERSION: '${version}',\n  HOT_RELEASE_DATE: '${date}',\n};\n`;
const entry = number => `${JSON.stringify({
  issuesOrigin: 'private', title: `Fixed ${number}.`, type: 'fixed', issueOrPR: number, breaking: false, framework: 'none',
})}\n`;

test('a section is read up to the next version, in both heading styles', () => {
  const text = changelog(section('2.0.1', 7), section('2.0.0', 5));

  assert.match(extractSection(text, '2.0.1'), /^## \[2\.0\.1\][\s\S]*#7/);
  assert.doesNotMatch(extractSection(text, '2.0.1'), /2\.0\.0/);
  assert.match(extractSection(docsPage(docsSection('2.0.1', 7), docsSection('2.0.0', 5)), '2.0.1'), /^## 2\.0\.1\n/);
  assert.equal(extractSection(text, '2.0.10'), null);
});

test('a section lands above the first lower version, so an LTS patch sits below the newest release', () => {
  const newest = insertSection(changelog(section('2.0.0', 5)), section('2.0.1', 7), '2.0.1');
  const lts = insertSection(changelog(section('2.0.0', 5), section('1.1.3', 3)), section('1.1.4', 7), '1.1.4');
  const headings = text => [...text.matchAll(/^## \[(.+?)\]/gm)].map(([, version]) => version);

  assert.deepEqual(headings(newest), ['2.0.1', '2.0.0']);
  assert.deepEqual(headings(lts), ['2.0.0', '1.1.4', '1.1.3']);
  assert.ok(newest.startsWith('# Changelog\n\n<!-- UNVERSIONED -->\n\n## [2.0.1]'), 'the marker `changelog consume` writes under must stay on top');
});

test('inserting a section twice keeps one copy', () => {
  const once = insertSection(changelog(section('2.0.0', 5)), section('2.0.1', 7), '2.0.1');

  assert.equal(insertSection(once, section('2.0.1', 7), '2.0.1'), once);
});

test('category headings that skip a level are raised, the rest of the section stays', () => {
  const skipped = '## 2.0.1\n\n#### Added\n- A #### b\n\n#### Fixed\n- C';

  assert.equal(raiseCategoryHeadings(skipped), '## 2.0.1\n\n### Added\n- A #### b\n\n### Fixed\n- C');

  const nested = '## 2.0.1\n\n### Fixed\n\n#### Core\n- C';

  assert.equal(raiseCategoryHeadings(nested), nested, 'a level 4 heading under a level 3 one skips nothing');
});

test('a release commit is matched by the pull request it picks, not by one it mentions', () => {
  const develop = ['Fix a (#100)', 'Fix b (#200)'];
  const release = [
    { sha: '1'.repeat(40), author: 'A', subject: 'Fix a (#100) (#101)' },
    { sha: '2'.repeat(40), author: 'A', subject: 'Fix b (18.1 backport of #200) (#201)' },
    { sha: '3'.repeat(40), author: 'A', subject: 'DEV-1: Fix only here (#301)' },
    { sha: '6'.repeat(40), author: 'A', subject: 'Fix the regression from #200 (#302)' },
    { sha: '4'.repeat(40), author: 'github-actions[bot]', subject: '2.0.1-rc1' },
    { sha: '5'.repeat(40), author: 'github-actions[bot]', subject: '2.0.0' },
  ];

  assert.deepEqual(unmatchedCommits(release, develop).map(({ subject }) => subject),
    ['DEV-1: Fix only here (#301)', 'Fix the regression from #200 (#302)']);
});

/**
 * A repository where 2.0.0 is out, `develop` moved on, and `release/2.0.1` holds one picked fix and
 * one fix made only there, both already released as 2.0.1.
 *
 * @param {Function} body The test body, called with the repository's helpers.
 */
function withRelease(body) {
  const cwd = mkdtempSync(path.join(tmpdir(), 'patch-merge-back-'));
  const git = (...args) => execFileSync('git', args, {
    cwd, env: GIT_ENV, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
  const write = (files) => {
    for (const [file, content] of Object.entries(files)) {
      mkdirSync(path.dirname(path.join(cwd, file)), { recursive: true });
      writeFileSync(path.join(cwd, file), content);
    }
  };
  const commit = (message, files) => {
    write(files);
    git('add', '--all');
    git('commit', '--quiet', '--no-gpg-sign', '-m', message);
  };

  try {
    git('init', '--quiet', '--initial-branch=develop');
    commit('base', {
      'CHANGELOG.md': changelog(section('2.0.0', 5), section('1.1.3', 3)),
      [`${DOCS}/changelog/changelog.md`]: docsPage(docsSection('2.0.0', 5), docsSection('1.1.3', 3)),
      [`${DOCS}/changelog-2/changelog-2.md`]: docsPage(docsSection('2.0.0', 5)),
      'handsontable/package.json': pkg('2.0.0'),
      'wrappers/vue3/package.json': pkg('2.0.0'),
      'docs/package.json': pkg('1.0.0'),
      'hot.config.js': hotConfig('2.0.0', '01/01/2026'),
      'src.js': 'a',
    });
    git('tag', '2.0.0');
    git('branch', 'release/2.0.1');
    commit('Fix seven (#7)', { 'src.js': 'develop version of the fix', '.changelogs/7.json': entry(7) });
    commit('Add eight (#8)', { '.changelogs/8.json': entry(8) });
    git('checkout', '--quiet', 'release/2.0.1');
    commit('Fix seven (#7) (#70)', { 'src.js': 'adapted version of the fix' });
    commit('DEV-9: Fix only on the release branch (#9)', { 'only-here.js': 'x' });
    commit('Release data', {
      'CHANGELOG.md': changelog(section('2.0.1', 7), section('2.0.0', 5), section('1.1.3', 3)),
      [`${DOCS}/changelog/changelog.md`]: docsPage(docsSection('2.0.1', 7), docsSection('2.0.0', 5), docsSection('1.1.3', 3)),
      [`${DOCS}/changelog-2/changelog-2.md`]: docsPage(docsSection('2.0.1', 7), docsSection('2.0.0', 5)),
      'handsontable/package.json': pkg('2.0.1'),
      'wrappers/vue3/package.json': pkg('2.0.1'),
      'hot.config.js': hotConfig('2.0.1', '02/02/2026'),
    });
    git('update-ref', 'refs/remotes/origin/develop', 'develop');
    git('update-ref', 'refs/remotes/origin/release/2.0.1', 'release/2.0.1');

    body({ cwd, git, commit });
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

const INPUT = { version: '2.0.1', releaseRef: 'origin/release/2.0.1', developRef: 'origin/develop', env: GIT_ENV };

test('the merge-back of a current-line patch holds release data only, on top of develop', () => {
  withRelease(({ cwd, git }) => {
    const { commit } = buildMergeBack({ ...INPUT, isLts: false, cwd });

    assert.deepEqual(git('diff', '--name-status', 'origin/develop', commit).split('\n').sort(), [
      'D\t.changelogs/7.json',
      'M\tCHANGELOG.md',
      `M\t${DOCS}/changelog-2/changelog-2.md`,
      `M\t${DOCS}/changelog/changelog.md`,
      'M\thandsontable/package.json',
      'M\thot.config.js',
      'M\twrappers/vue3/package.json',
    ]);
    assert.equal(git('show', `${commit}:src.js`), 'develop version of the fix', 'the source stays as develop has it');
    assert.equal(git('show', `${commit}:handsontable/package.json`), pkg('2.0.1').trim(), 'only the version line changes');
    assert.equal(git('show', `${commit}:hot.config.js`), hotConfig('2.0.1', '02/02/2026').trim(), '`Handsontable.version` comes from here');
  });
});

test('it has both branches as parents, so a later release from develop merges into master cleanly', () => {
  withRelease(({ cwd, git }) => {
    const { commit } = buildMergeBack({ ...INPUT, isLts: false, cwd });

    assert.equal(git('log', '-1', '--format=%P', commit), `${git('rev-parse', 'develop')} ${git('rev-parse', 'release/2.0.1')}`);
  });
});

test('an LTS patch brings its docs changelog only, so the next minor still lists the same fix', () => {
  withRelease(({ cwd, git }) => {
    const { commit } = buildMergeBack({ ...INPUT, isLts: true, cwd });

    assert.equal(git('log', '-1', '--format=%P', commit), git('rev-parse', 'develop'));
    assert.deepEqual(git('diff', '--name-status', 'origin/develop', commit).split('\n').sort(), [
      `M\t${DOCS}/changelog-2/changelog-2.md`,
      `M\t${DOCS}/changelog/changelog.md`,
    ], 'a section in CHANGELOG.md beside the pending entry would fail `changelog consume` on every pull request');
    assert.match(git('show', `${commit}:${DOCS}/changelog/changelog.md`), /^## 2\.0\.1$/m);
  });
});

test('a section from a line with level 4 category headings lands at level 3, as develop has them', () => {
  withRelease(({ cwd, git }) => {
    for (const isLts of [true, false]) {
      const { commit } = buildMergeBack({ ...INPUT, isLts, cwd });

      for (const page of ['changelog/changelog.md', 'changelog-2/changelog-2.md']) {
        assert.match(extractSection(git('show', `${commit}:${DOCS}/${page}`), '2.0.1'), /^### Fixed$/m, page);
      }
    }
  });
});

test('a version develop already passed is never lowered', () => {
  withRelease(({ cwd, git, commit }) => {
    git('checkout', '--quiet', 'develop');
    commit('newer', { 'handsontable/package.json': pkg('2.1.0') });
    git('update-ref', 'refs/remotes/origin/develop', 'develop');

    const { commit: merged } = buildMergeBack({ ...INPUT, isLts: false, cwd });

    assert.equal(git('show', `${merged}:handsontable/package.json`), pkg('2.1.0').trim());
  });
});

test('the description names the fix that develop does not have, without its task ID', () => {
  withRelease(({ cwd }) => {
    const { body } = buildMergeBack({ ...INPUT, isLts: false, cwd });

    assert.match(body, /Fix only on the release branch \(#9\)/);
    assert.doesNotMatch(body, /DEV-9/, 'a task ID in a pull request attaches that task to it for good');
    assert.doesNotMatch(body, /Fix seven/, 'a picked fix is already on develop');
    assert.match(body, /Create a merge commit/);
    assert.match(body, /^\[skip changelog\]$/m);
  });
});

test('only task IDs leave a commit subject, not every word of that shape', () => {
  withRelease(({ cwd, git, commit }) => {
    git('checkout', '--quiet', 'release/2.0.1');
    commit('DEV-9: Fix UTF-8 paste for CVE-2026-1234, see PRO-12 (#91)', { 'paste.js': 'x' });
    git('update-ref', 'refs/remotes/origin/release/2.0.1', 'release/2.0.1');

    assert.match(buildMergeBack({ ...INPUT, isLts: false, cwd }).body, /^- \[ \] \w{10} Fix UTF-8 paste for CVE-2026-1234, see \(#91\)$/m);
  });
});

test('a missing changelog-N section is reported, not fatal', () => {
  withRelease(({ cwd, git, commit }) => {
    git('checkout', '--quiet', 'release/2.0.1');
    commit('forgot the page', { [`${DOCS}/changelog-2/changelog-2.md`]: docsPage(docsSection('2.0.0', 5)) });
    git('update-ref', 'refs/remotes/origin/release/2.0.1', 'release/2.0.1');

    assert.match(buildMergeBack({ ...INPUT, isLts: false, cwd }).body, /changelog-2\.md.*no 2\.0\.1 section/);
  });
});

test('an entry that only looks published stays on develop, and the description asks a person to decide', () => {
  withRelease(({ cwd, git, commit }) => {
    git('checkout', '--quiet', 'develop');
    commit('Fix seven, reported in an issue', {
      '.changelogs/7.json': JSON.stringify({ ...JSON.parse(entry(7)), issuesOrigin: 'public', title: 'Fixed seven, in the words of develop.' }),
    });
    git('update-ref', 'refs/remotes/origin/develop', 'develop');

    const { commit: merge, body } = buildMergeBack({ ...INPUT, isLts: false, cwd });

    assert.match(git('ls-tree', '-r', '--name-only', merge), /^\.changelogs\/7\.json$/m);
    assert.match(body, /### To do by hand\n\n- \[ \] `\.changelogs\/7\.json`: #7 is already cited in \[2\.0\.1\]/);
    assert.doesNotMatch(body, /8\.json/);
    assert.doesNotMatch(buildMergeBack({ ...INPUT, isLts: true, cwd }).body, /7\.json/, 'the next minor lists an LTS fix again');
  });
});

test('the checkout and the branches stay as they were', () => {
  withRelease(({ cwd, git }) => {
    const before = [git('rev-parse', 'HEAD'), git('rev-parse', 'develop'), git('rev-parse', 'origin/develop')];

    buildMergeBack({ ...INPUT, isLts: false, cwd });

    assert.deepEqual([git('rev-parse', 'HEAD'), git('rev-parse', 'develop'), git('rev-parse', 'origin/develop')], before);
    assert.equal(git('status', '--porcelain'), '');
    assert.equal(git('worktree', 'list').split('\n').length, 1);
  });
});

test('a hand run with no tags fetched, or with a wrong version, says so and leaves nothing behind', () => {
  withRelease(({ cwd, git }) => {
    git('tag', '--delete', '2.0.0');

    for (const isLts of [true, false]) {
      assert.throws(() => buildMergeBack({ ...INPUT, isLts, cwd }), /No stable release found below 2\.0\.1/);
    }

    assert.throws(() => buildMergeBack({ ...INPUT, version: '2.0', isLts: false, cwd }), /not a stable version/);
    assert.equal(git('worktree', 'list').split('\n').length, 1);
  });
});
