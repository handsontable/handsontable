import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import {
  collectTaggedPages,
  findLostStamps,
  planStamps,
  readTagAtRef,
  stampRelease,
  verifyRelease,
} from '../stamp-menu-tags.mjs';

const page = (frontmatter, body = 'Body.') => `---\ntitle: Page\n${frontmatter}\n---\n\n${body}\n`;

function makeContentDir(pages) {
  const dir = mkdtempSync(join(tmpdir(), 'menu-tag-content-'));

  writePages(dir, pages);

  return dir;
}

function writePages(dir, pages) {
  for (const [file, source] of Object.entries(pages)) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), source, 'utf8');
  }
}

function git(cwd, ...args) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'test',
      GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'test',
      GIT_COMMITTER_EMAIL: 'test@example.com',
    },
  });
}

/**
 * A repository with `docs/content` pages on a `develop` branch.
 */
function makeRepo(pages) {
  const repo = mkdtempSync(join(tmpdir(), 'menu-tag-repo-'));

  git(repo, 'init', '-q', '-b', 'develop');
  git(repo, 'config', 'commit.gpgsign', 'false');
  writePages(join(repo, 'docs', 'content'), pages);
  git(repo, 'add', '.');
  git(repo, 'commit', '-q', '-m', 'init');

  return repo;
}

function commitPages(repo, pages, message) {
  writePages(join(repo, 'docs', 'content'), pages);
  git(repo, 'add', '.');
  git(repo, 'commit', '-q', '-m', message);
}

function stampInRepo(repo, version) {
  return stampRelease({
    version,
    contentDir: join(repo, 'docs', 'content'),
    developTagOf: (file) => readTagAtRef('develop', file, repo),
  });
}

test('collectTaggedPages finds tagged and stamped pages at any depth', () => {
  const dir = makeContentDir({
    'guides/a/a.md': page('menuTag: updated'),
    'guides/b/b.md': page('category: x'),
    'recipes/c/c.md': page('menuTagVersion: "19.0"\nmenuTag: new'),
    'guides/d/notes.txt': page('menuTag: new'),
  });

  try {
    assert.deepEqual(collectTaggedPages(dir).map(({ file, tag, stamp }) => ({ file, tag, stamp })), [
      { file: 'guides/a/a.md', tag: 'updated', stamp: undefined },
      { file: 'recipes/c/c.md', tag: 'new', stamp: '19.0' },
    ]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('planStamps stamps pending pages and skips pages develop removed, changed, or stamped', () => {
  const pages = [
    { file: 'same.md', tag: 'updated', stamp: undefined },
    { file: 'absent.md', tag: 'new', stamp: undefined },
    { file: 'removed.md', tag: 'updated', stamp: undefined },
    { file: 'reflagged.md', tag: 'new', stamp: undefined },
    { file: 'stamped-on-develop.md', tag: 'new', stamp: undefined },
    { file: 'already.md', tag: 'new', stamp: '18.1' },
    { file: 'orphan.md', tag: null, stamp: '18.1' },
  ];
  const develop = {
    'same.md': { tag: 'updated', stamp: undefined },
    'removed.md': { tag: null, stamp: undefined },
    'reflagged.md': { tag: 'updated', stamp: undefined },
    'stamped-on-develop.md': { tag: 'new', stamp: '19.0' },
  };

  assert.deepEqual(planStamps(pages, (file) => develop[file]), {
    stamp: ['same.md', 'absent.md'],
    skip: [
      { file: 'removed.md', reason: 'develop removed the menuTag' },
      { file: 'reflagged.md', reason: 'develop has menuTag: updated' },
      { file: 'stamped-on-develop.md', reason: 'develop already has menuTagVersion: 19.0' },
    ],
  });
});

test('stampRelease stamps nothing for a patch or a pre-release', () => {
  const dir = makeContentDir({ 'a.md': page('menuTag: new') });

  try {
    for (const version of ['19.0.1', '19.1.0-rc1']) {
      assert.deepEqual(stampRelease({ version, contentDir: dir, developTagOf: () => undefined }), { line: null, stamp: [], skip: [] });
    }
    assert.equal(readFileSync(join(dir, 'a.md'), 'utf8'), page('menuTag: new'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('stampRelease writes the stamp as the first frontmatter line and is idempotent', () => {
  const dir = makeContentDir({
    'a.md': page('menuTag: updated'),
    'b.md': page('menuTagVersion: "19.0"\nmenuTag: new'),
    'c.md': page('category: x'),
  });

  try {
    const first = stampRelease({ version: '19.1.0', contentDir: dir, developTagOf: () => undefined });

    assert.deepEqual(first, { line: '19.1', stamp: ['a.md'], skip: [] });
    assert.equal(readFileSync(join(dir, 'a.md'), 'utf8'), `---\nmenuTagVersion: "19.1"\n${page('menuTag: updated').slice(4)}`);
    assert.equal(readFileSync(join(dir, 'b.md'), 'utf8'), page('menuTagVersion: "19.0"\nmenuTag: new'));
    assert.equal(readFileSync(join(dir, 'c.md'), 'utf8'), page('category: x'));

    const second = stampRelease({ version: '19.1.0', contentDir: dir, developTagOf: () => undefined });

    assert.deepEqual(second.stamp, []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('readTagAtRef reads a page at a ref and returns undefined for a page the ref lacks', () => {
  const repo = makeRepo({ 'guides/a.md': page('menuTag: new') });

  try {
    assert.deepEqual(readTagAtRef('develop', 'guides/a.md', repo), { tag: 'new', stamp: undefined });
    assert.equal(readTagAtRef('develop', 'guides/missing.md', repo), undefined);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test('a stamped release merges back into develop without conflicts after develop edits the same frontmatter', () => {
  // The menuTag line sits last, where release picks and badge refreshes edit
  // it: a stamp under it would conflict with those edits at the merge-back.
  const repo = makeRepo({
    'guides/a.md': '---\ntitle: A\ncategory: Rows\nmenuTag: updated\n---\n\nBody.\n',
    'guides/b.md': '---\ntitle: B\ncategory: Rows\nmenuTag: new\n---\n\nBody.\n',
  });

  try {
    git(repo, 'checkout', '-q', '-b', 'release/19.1.0');
    // A release-only fix to the frontmatter, also picked to develop below.
    commitPages(repo, { 'guides/b.md': '---\ntitle: B\ncategory: Rows and columns\nmenuTag: new\n---\n\nBody.\n' }, 'release fix');

    git(repo, 'checkout', '-q', 'develop');
    commitPages(repo, {
      'guides/a.md': '---\ntitle: A\ncategory: Rows\nmenuTag: updated\naddedIn: "19.1.0"\n---\n\nBody, newer.\n',
      'guides/b.md': '---\ntitle: B\ncategory: Rows and columns\nmenuTag: new\n---\n\nBody.\n',
    }, 'develop work and the picked fix');

    git(repo, 'checkout', '-q', 'release/19.1.0');
    assert.deepEqual(stampInRepo(repo, '19.1.0').stamp, ['guides/a.md', 'guides/b.md']);
    git(repo, 'commit', '-q', '-am', '19.1.0');

    git(repo, 'checkout', '-q', 'develop');
    git(repo, 'merge', '-q', '--no-edit', 'release/19.1.0');

    assert.deepEqual(verifyRelease({ version: '19.1.0', releaseRef: 'release/19.1.0', targetRef: 'HEAD', cwd: repo }), { line: '19.1', lost: [] });
    assert.equal(
      readFileSync(join(repo, 'docs', 'content', 'guides', 'a.md'), 'utf8'),
      '---\nmenuTagVersion: "19.1"\ntitle: A\ncategory: Rows\nmenuTag: updated\naddedIn: "19.1.0"\n---\n\nBody, newer.\n',
    );
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test('verifyRelease reports a stamp a merge resolution dropped, and accepts a tag develop removed', () => {
  const repo = makeRepo({
    'guides/a.md': page('menuTag: updated'),
    'guides/b.md': page('menuTag: new'),
  });

  try {
    git(repo, 'checkout', '-q', '-b', 'release/19.1.0');
    stampInRepo(repo, '19.1.0');
    git(repo, 'commit', '-q', '-am', '19.1.0');

    git(repo, 'checkout', '-q', 'develop');
    git(repo, 'merge', '-q', '--no-edit', '-s', 'ours', 'release/19.1.0');
    commitPages(repo, { 'guides/b.md': page('category: x') }, 'develop drops the b tag');

    assert.deepEqual(verifyRelease({ version: '19.1.0', releaseRef: 'release/19.1.0', targetRef: 'HEAD', cwd: repo }), {
      line: '19.1',
      lost: ['guides/a.md'],
    });
    assert.deepEqual(verifyRelease({ version: '19.1.1', releaseRef: 'release/19.1.0', targetRef: 'HEAD', cwd: repo }), { line: null, lost: [] });
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test('verifyRelease fails on an unknown ref instead of passing', () => {
  const repo = makeRepo({ 'guides/a.md': page('menuTag: new') });

  try {
    assert.throws(() => verifyRelease({ version: '19.1.0', releaseRef: 'origin/release/19.1.0', targetRef: 'HEAD', cwd: repo }), /Unknown git ref origin\/release\/19\.1\.0/);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test('findLostStamps ignores stamps of other lines and pages develop retagged', () => {
  const source = new Map([
    ['a.md', { tag: 'updated', stamp: '19.1' }],
    ['b.md', { tag: 'new', stamp: '19.0' }],
    ['c.md', { tag: 'new', stamp: '19.1' }],
  ]);
  const target = new Map([
    ['a.md', { tag: 'updated', stamp: undefined }],
    ['b.md', { tag: 'new', stamp: undefined }],
    ['c.md', { tag: 'updated', stamp: undefined }],
  ]);

  assert.deepEqual(findLostStamps(source, target, '19.1'), ['a.md']);
});
