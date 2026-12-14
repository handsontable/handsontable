import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  collectTaggedPages,
  findLostStamps,
  findReplacedStamps,
  mergeConflictsWith,
  planStamps,
  readTagAtRef,
  stampRelease,
  unstampReplaced,
  verifyRelease,
} from '../stamp-menu-tags.mjs';

const SCRIPT = fileURLToPath(new URL('../stamp-menu-tags.mjs', import.meta.url));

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
    developTagOf: file => readTagAtRef('develop', file, repo),
    conflicts: () => mergeConflictsWith('develop', repo),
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
    stamp: ['same.md'],
    skip: [
      { file: 'absent.md', reason: 'develop has no page at this path' },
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
    const first = stampRelease({ version: '19.1.0', contentDir: dir, developTagOf: () => ({ tag: 'updated', stamp: undefined }) });

    assert.deepEqual(first, { line: '19.1', stamp: ['a.md'], skip: [] });
    assert.equal(readFileSync(join(dir, 'a.md'), 'utf8'), `---\nmenuTagVersion: "19.1"\n${page('menuTag: updated').slice(4)}`);
    assert.equal(readFileSync(join(dir, 'b.md'), 'utf8'), page('menuTagVersion: "19.0"\nmenuTag: new'));
    assert.equal(readFileSync(join(dir, 'c.md'), 'utf8'), page('category: x'));

    const second = stampRelease({ version: '19.1.0', contentDir: dir, developTagOf: () => ({ tag: 'updated', stamp: undefined }) });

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

    assert.deepEqual(verifyRelease({ version: '19.1.0', releaseRef: 'release/19.1.0', targetRef: 'HEAD', cwd: repo }), { line: '19.1', lost: [], replaced: [] });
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
      replaced: [],
    });
    assert.deepEqual(verifyRelease({ version: '19.1.1', releaseRef: 'release/19.1.0', targetRef: 'HEAD', cwd: repo }), { line: null, lost: [], replaced: [] });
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

test('a stamp that would conflict at the merge-back is taken out again, and the merge stays clean', () => {
  // Develop deletes one page and edits the first frontmatter key of two others
  // (one of them in a pick the release also got): each stamp would conflict.
  const repo = makeRepo({
    'guides/deleted.md': '---\ntype: how-to\ntitle: D\nmenuTag: updated\n---\n\nBody.\n',
    'guides/first-key.md': '---\ntype: how-to\ntitle: F\nmenuTag: updated\n---\n\nBody.\n',
    'guides/picked.md': '---\ntype: how-to\ntitle: P\nmenuTag: new\n---\n\nBody.\n',
    'guides/untouched.md': '---\ntype: how-to\ntitle: U\nmenuTag: new\n---\n\nBody.\n',
  });

  try {
    git(repo, 'checkout', '-q', '-b', 'release/19.1.0');
    commitPages(repo, { 'guides/picked.md': '---\ntype: reference\ntitle: P\nmenuTag: new\n---\n\nBody.\n' }, 'pick');

    git(repo, 'checkout', '-q', 'develop');
    git(repo, 'rm', '-q', 'docs/content/guides/deleted.md');
    commitPages(repo, {
      'guides/first-key.md': '---\ntype: reference\ntitle: F\nmenuTag: updated\n---\n\nBody.\n',
      'guides/picked.md': '---\ntype: reference\ntitle: P\nmenuTag: new\n---\n\nBody.\n',
    }, 'develop edits');

    git(repo, 'checkout', '-q', 'release/19.1.0');
    const head = git(repo, 'rev-parse', 'HEAD');
    const result = stampInRepo(repo, '19.1.0');

    assert.deepEqual(result.stamp, ['guides/untouched.md']);
    assert.deepEqual(result.skip, [
      { file: 'guides/deleted.md', reason: 'develop has no page at this path' },
      { file: 'guides/first-key.md', reason: 'the stamp would conflict at the merge into develop' },
      { file: 'guides/picked.md', reason: 'the stamp would conflict at the merge into develop' },
    ]);
    assert.equal(git(repo, 'rev-parse', 'HEAD'), head, 'the merge preview must not move HEAD');
    assert.equal(git(repo, 'status', '--porcelain'), ' M docs/content/guides/untouched.md\n', 'only the kept stamp is left in the tree');

    git(repo, 'commit', '-q', '-am', '19.1.0');
    git(repo, 'checkout', '-q', 'develop');
    git(repo, 'merge', '-q', '--no-edit', 'release/19.1.0');

    assert.deepEqual(verifyRelease({ version: '19.1.0', releaseRef: 'release/19.1.0', targetRef: 'HEAD', cwd: repo }), { line: '19.1', lost: [], replaced: [] });
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test('the command line exits 1 when a stamp was lost and 0 when every stamp is kept, also through a symlinked path', () => {
  const repo = makeRepo({ 'guides/a.md': page('menuTag: updated') });
  const link = `${repo}-link`;

  try {
    // The script reads the repository it lives in: run a copy placed in the
    // fixture, with the docs dependencies linked in.
    mkdirSync(join(repo, 'docs', 'scripts'), { recursive: true });
    mkdirSync(join(repo, 'docs', 'src', 'lib'), { recursive: true });
    copyFileSync(SCRIPT, join(repo, 'docs', 'scripts', 'stamp-menu-tags.mjs'));
    copyFileSync(fileURLToPath(new URL('../../src/lib/menu-tag.mjs', import.meta.url)), join(repo, 'docs', 'src', 'lib', 'menu-tag.mjs'));
    symlinkSync(fileURLToPath(new URL('../../node_modules', import.meta.url)), join(repo, 'docs', 'node_modules'));
    writeFileSync(join(repo, '.gitignore'), 'docs/node_modules\n');
    git(repo, 'add', '.');
    git(repo, 'commit', '-q', '-m', 'scripts');

    git(repo, 'checkout', '-q', '-b', 'release/19.1.0');
    stampInRepo(repo, '19.1.0');
    git(repo, 'commit', '-q', '-am', '19.1.0');
    git(repo, 'checkout', '-q', 'develop');
    symlinkSync(repo, link);

    const run = (...args) => {
      try {
        execFileSync(process.execPath, [join(link, 'docs', 'scripts', 'stamp-menu-tags.mjs'), ...args], { cwd: repo, stdio: 'pipe' });

        return 0;
      } catch (error) {
        return error.status;
      }
    };

    git(repo, 'merge', '-q', '--no-edit', '-s', 'ours', 'release/19.1.0');
    assert.equal(run('--verify', '19.1.0', 'release/19.1.0', 'HEAD'), 1, 'a merge that dropped the stamp must fail');
    assert.equal(run('--verify', '19.1.0', 'release/19.1.0', 'release/19.1.0'), 0);
    assert.equal(run('--verify', '19.1.0'), 1, 'missing arguments must fail, not pass silently');
  } finally {
    rmSync(link, { force: true });
    rmSync(repo, { recursive: true, force: true });
  }
});

test('a tag develop removes or changes after the stamp keeps no stamp on develop', () => {
  // The stamp is decided against develop at the release, and develop keeps
  // moving until the merge-back. Both edits below merge cleanly and would
  // leave the release's stamp on develop's tag: an orphan stamp on b.md, which
  // fails the docs build, and a stamp that hides develop's re-flag on c.md.
  const repo = makeRepo({
    'guides/a.md': page('menuTag: updated'),
    'guides/b.md': page('menuTag: updated'),
    'guides/c.md': page('menuTag: updated'),
  });

  try {
    git(repo, 'checkout', '-q', '-b', 'release/19.1.0');
    assert.deepEqual(stampInRepo(repo, '19.1.0').stamp, ['guides/a.md', 'guides/b.md', 'guides/c.md']);
    git(repo, 'commit', '-q', '-am', '19.1.0');

    git(repo, 'checkout', '-q', 'develop');
    commitPages(repo, {
      'guides/b.md': page('category: x'),
      'guides/c.md': page('menuTag: new'),
    }, 'develop drops the b tag and re-flags c after the stamp');
    git(repo, 'merge', '-q', '--no-edit', 'release/19.1.0');

    const contentDir = join(repo, 'docs', 'content');
    const stamped = /^---\nmenuTagVersion: "19\.1"\n/;

    assert.match(readFileSync(join(contentDir, 'guides/b.md'), 'utf8'), stamped, 'the merge is clean and leaves the orphan stamp');
    assert.deepEqual(verifyRelease({ version: '19.1.0', releaseRef: 'release/19.1.0', targetRef: 'HEAD', cwd: repo }), {
      line: '19.1',
      lost: [],
      replaced: ['guides/b.md', 'guides/c.md'],
    });

    assert.deepEqual(unstampReplaced({ version: '19.1.0', releaseRef: 'release/19.1.0', cwd: repo, contentDir }), ['guides/b.md', 'guides/c.md']);
    assert.equal(readFileSync(join(contentDir, 'guides/b.md'), 'utf8'), page('category: x'));
    assert.equal(readFileSync(join(contentDir, 'guides/c.md'), 'utf8'), page('menuTag: new'));
    assert.match(readFileSync(join(contentDir, 'guides/a.md'), 'utf8'), stamped, 'an untouched page keeps its stamp');

    git(repo, 'commit', '-q', '-am', 'unstamp');
    assert.deepEqual(verifyRelease({ version: '19.1.0', releaseRef: 'release/19.1.0', targetRef: 'HEAD', cwd: repo }), { line: '19.1', lost: [], replaced: [] });
    assert.deepEqual(unstampReplaced({ version: '19.1.1', releaseRef: 'release/19.1.0', cwd: repo, contentDir }), [], 'a patch release removes nothing');
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test('findReplacedStamps takes only stamps of this line that sit on a changed or removed tag', () => {
  const source = new Map([
    ['a.md', { tag: 'updated', stamp: '19.1' }],
    ['b.md', { tag: 'updated', stamp: '19.1' }],
    ['c.md', { tag: 'new', stamp: '19.1' }],
    ['d.md', { tag: 'new', stamp: '19.0' }],
    ['e.md', { tag: 'new', stamp: '19.1' }],
  ]);
  const target = new Map([
    ['a.md', { tag: 'updated', stamp: '19.1' }],
    ['b.md', { tag: null, stamp: '19.1' }],
    ['c.md', { tag: 'updated', stamp: '19.1' }],
    ['d.md', { tag: 'updated', stamp: '19.0' }],
    ['e.md', { tag: 'updated', stamp: undefined }],
  ]);

  assert.deepEqual(findReplacedStamps(source, target, '19.1'), ['b.md', 'c.md']);
});

test('a page develop moved is not stamped, so no stamp follows it to a page without a tag', () => {
  // Develop moves the page and drops its tag (a rename git detects), before the
  // stamp. Stamping the old path would merge cleanly and land the stamp on the
  // moved page with no tag, which fails the docs build.
  const body = `\n\n${'A paragraph that keeps the rename above the similarity threshold.\n'.repeat(20)}`;
  const repo = makeRepo({ 'guides/old.md': `---\ntype: how-to\ntitle: O\nmenuTag: updated\n---${body}` });

  try {
    git(repo, 'checkout', '-q', '-b', 'release/19.1.0');
    git(repo, 'checkout', '-q', 'develop');
    mkdirSync(join(repo, 'docs/content/moved'), { recursive: true });
    git(repo, 'mv', 'docs/content/guides/old.md', 'docs/content/moved/new.md');
    writeFileSync(join(repo, 'docs/content/moved/new.md'), `---\ntype: how-to\ntitle: O\n---${body}`);
    git(repo, 'commit', '-q', '-am', 'develop moves the page and drops its tag');

    git(repo, 'checkout', '-q', 'release/19.1.0');
    const result = stampInRepo(repo, '19.1.0');

    assert.deepEqual(result.stamp, []);
    assert.deepEqual(result.skip, [{ file: 'guides/old.md', reason: 'develop has no page at this path' }]);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test('a stamp that a move on develop after the stamp leaves with no tag is taken out at the merge-back', () => {
  const body = `\n\n${'A paragraph that keeps the rename above the similarity threshold.\n'.repeat(20)}`;
  const repo = makeRepo({ 'guides/old.md': `---\ntype: how-to\ntitle: O\nmenuTag: updated\n---${body}` });

  try {
    git(repo, 'checkout', '-q', '-b', 'release/19.1.0');
    assert.deepEqual(stampInRepo(repo, '19.1.0').stamp, ['guides/old.md']);
    git(repo, 'commit', '-q', '-am', '19.1.0');

    git(repo, 'checkout', '-q', 'develop');
    mkdirSync(join(repo, 'docs/content/moved'), { recursive: true });
    git(repo, 'mv', 'docs/content/guides/old.md', 'docs/content/moved/new.md');
    writeFileSync(join(repo, 'docs/content/moved/new.md'), `---\ntype: how-to\ntitle: O\n---${body}`);
    git(repo, 'commit', '-q', '-am', 'develop moves the page and drops its tag after the stamp');
    git(repo, 'merge', '-q', '--no-edit', 'release/19.1.0');

    const contentDir = join(repo, 'docs', 'content');

    assert.match(readFileSync(join(contentDir, 'moved/new.md'), 'utf8'), /^---\nmenuTagVersion: "19\.1"\n/, 'git carries the stamp across the move');
    assert.deepEqual(verifyRelease({ version: '19.1.0', releaseRef: 'release/19.1.0', targetRef: 'HEAD', cwd: repo }).replaced, ['moved/new.md']);
    assert.deepEqual(unstampReplaced({ version: '19.1.0', releaseRef: 'release/19.1.0', cwd: repo, contentDir }), ['moved/new.md']);
    assert.equal(readFileSync(join(contentDir, 'moved/new.md'), 'utf8'), `---\ntype: how-to\ntitle: O\n---${body}`);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

/**
 * Copies the stamp and validate scripts into a fixture repository (they read
 * the repository they live in), with the docs dependencies linked in, and
 * commits them.
 *
 * @param {string} repo
 */
function installScripts(repo) {
  mkdirSync(join(repo, 'docs', 'scripts'), { recursive: true });
  mkdirSync(join(repo, 'docs', 'src', 'lib'), { recursive: true });
  copyFileSync(SCRIPT, join(repo, 'docs', 'scripts', 'stamp-menu-tags.mjs'));
  copyFileSync(fileURLToPath(new URL('../validate-menu-tags.mjs', import.meta.url)), join(repo, 'docs', 'scripts', 'validate-menu-tags.mjs'));
  copyFileSync(fileURLToPath(new URL('../../src/lib/menu-tag.mjs', import.meta.url)), join(repo, 'docs', 'src', 'lib', 'menu-tag.mjs'));
  symlinkSync(fileURLToPath(new URL('../../node_modules', import.meta.url)), join(repo, 'docs', 'node_modules'));
  writeFileSync(join(repo, '.gitignore'), 'docs/node_modules\n');
  git(repo, 'add', '.');
  git(repo, 'commit', '-q', '-m', 'scripts');
}

/**
 * Runs a script of the fixture repository and returns its exit code.
 *
 * @param {string} repo
 * @param {string} script File name in `docs/scripts`.
 * @param {string[]} args
 * @param {string} [cwd]
 * @returns {number}
 */
function runScript(repo, script, args, cwd = repo) {
  try {
    execFileSync(process.execPath, [join(repo, 'docs', 'scripts', script), ...args], { cwd, stdio: 'pipe' });

    return 0;
  } catch (error) {
    return error.status;
  }
}

test('every command-line mode does its work and reports it in the exit code', () => {
  const repo = makeRepo({
    'guides/a.md': page('menuTag: updated'),
    'guides/b.md': page('menuTag: new'),
  });

  try {
    installScripts(repo);
    git(repo, 'checkout', '-q', '-b', 'release/19.1.0');

    // Stamp: the default develop ref is origin/develop, which this fixture
    // lacks, so the default must fail closed; --develop-ref must be honored.
    assert.equal(runScript(repo, 'stamp-menu-tags.mjs', ['19.1.0']), 1, 'an unknown develop ref fails');
    assert.equal(git(repo, 'status', '--porcelain'), '', 'a failed stamp writes nothing');
    assert.equal(runScript(repo, 'stamp-menu-tags.mjs', ['19.1.0', '--develop-ref', 'develop']), 0);
    assert.match(readFileSync(join(repo, 'docs/content/guides/a.md'), 'utf8'), /^---\nmenuTagVersion: "19\.1"\n/);
    assert.match(readFileSync(join(repo, 'docs/content/guides/b.md'), 'utf8'), /^---\nmenuTagVersion: "19\.1"\n/);
    git(repo, 'commit', '-q', '-am', '19.1.0');

    // Develop drops b's tag after the stamp; the merge is clean.
    git(repo, 'checkout', '-q', 'develop');
    commitPages(repo, { 'guides/b.md': page('category: x') }, 'develop drops the b tag');
    git(repo, 'merge', '-q', '--no-edit', 'release/19.1.0');

    assert.equal(runScript(repo, 'stamp-menu-tags.mjs', ['--verify', '19.1.0', 'release/19.1.0', 'HEAD']), 1, 'a stamp on a removed tag fails the check');
    assert.equal(runScript(repo, 'validate-menu-tags.mjs', [], join(repo, 'docs')), 1, 'the orphan stamp fails the validator');
    assert.equal(runScript(repo, 'stamp-menu-tags.mjs', ['--unstamp-replaced', '19.1.0', 'release/19.1.0']), 0);
    assert.equal(readFileSync(join(repo, 'docs/content/guides/b.md'), 'utf8'), page('category: x'));
    git(repo, 'commit', '-q', '-am', 'unstamp');
    assert.equal(runScript(repo, 'stamp-menu-tags.mjs', ['--verify', '19.1.0', 'release/19.1.0', 'HEAD']), 0);
    assert.equal(runScript(repo, 'validate-menu-tags.mjs', [], join(repo, 'docs')), 0);
    assert.equal(runScript(repo, 'stamp-menu-tags.mjs', ['--unstamp-replaced', '19.1.0']), 1, 'missing arguments fail');
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});
