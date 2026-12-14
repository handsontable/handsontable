import assert from 'node:assert/strict';
import test from 'node:test';
import matter from 'gray-matter';
import {
  isMenuTagVisible,
  isStampingVersion,
  menuTagError,
  readMenuTag,
  stampSource,
  toLine,
} from '../menu-tag.mjs';

test('toLine maps stable, patch, and pre-release versions to MAJOR.MINOR', () => {
  assert.equal(toLine('19.0.0'), '19.0');
  assert.equal(toLine('19.1.3'), '19.1');
  assert.equal(toLine('20.0.0-rc1'), '20.0');
  assert.equal(toLine('0.0.0-next-abc1234-20261214'), '0.0');
  assert.equal(toLine(''), null);
  assert.equal(toLine('19.1'), null);
  assert.equal(toLine(undefined), null);
});

test('isStampingVersion is true only for a stable X.Y.0 release', () => {
  assert.equal(isStampingVersion('19.1.0'), true);
  assert.equal(isStampingVersion('20.0.0'), true);
  assert.equal(isStampingVersion('19.0.1'), false);
  assert.equal(isStampingVersion('19.1.0-rc1'), false);
  assert.equal(isStampingVersion('19.1'), false);
  assert.equal(isStampingVersion(undefined), false);
});

test('a page without a tag never shows a chip', () => {
  assert.equal(isMenuTagVisible({ tag: null, stamp: undefined }, '19.0.0'), false);
  assert.equal(isMenuTagVisible({ tag: null, stamp: '19.0' }, '19.0.0'), false);
});

test('a pending (unstamped) tag shows in every build, as every tag did before', () => {
  for (const version of ['19.0.0', '19.1.0-rc3', '20.0.0', '18.1.3']) {
    assert.equal(isMenuTagVisible({ tag: 'updated', stamp: undefined }, version), true, version);
  }
});

test('a stamped tag shows only in builds of its own line', () => {
  const stamped = { tag: 'new', stamp: '19.1' };

  assert.equal(isMenuTagVisible(stamped, '19.1.0'), true, 'prod-docs/19.1');
  assert.equal(isMenuTagVisible(stamped, '19.1.2'), true, 'a 19.1 patch');
  assert.equal(isMenuTagVisible(stamped, '19.1.0-rc2'), true, 'a 19.1 RC');
  assert.equal(isMenuTagVisible(stamped, '19.2.0'), false, 'next minor');
  assert.equal(isMenuTagVisible(stamped, '20.0.0'), false, 'next major');
  assert.equal(isMenuTagVisible(stamped, '19.0.0'), false, 'an older line');
});

test('a stamped tag shows when the build version cannot be read', () => {
  assert.equal(isMenuTagVisible({ tag: 'updated', stamp: '19.1' }, ''), true);
});

test('readMenuTag lowercases the tag and passes the stamp through', () => {
  assert.deepEqual(readMenuTag({ menuTag: 'Updated', menuTagVersion: '19.1' }), { tag: 'updated', stamp: '19.1' });
  assert.deepEqual(readMenuTag({ title: 'x' }), { tag: null, stamp: undefined });
});

test('menuTagError accepts a valid tag, a valid stamp, and no tag at all', () => {
  assert.equal(menuTagError({ title: 'x' }), null);
  assert.equal(menuTagError({ menuTag: 'new' }), null);
  assert.equal(menuTagError({ menuTag: 'updated', menuTagVersion: '19.1' }), null);
});

test('menuTagError rejects an unknown tag, a YAML-number stamp, and a stamp without a tag', () => {
  assert.match(menuTagError({ menuTag: 'beta' }), /menuTag must be one of new, updated, got "beta"/);
  // `menuTagVersion: 19.10` without quotes reaches the page as the number 19.1.
  assert.match(menuTagError(matter('---\nmenuTag: new\nmenuTagVersion: 19.10\n---\n').data), /quoted "MAJOR\.MINOR" string.*got 19\.1/);
  assert.match(menuTagError({ menuTag: 'new', menuTagVersion: '19.1.0' }), /got "19\.1\.0"/);
  assert.match(menuTagError({ menuTagVersion: '19.1' }), /menuTagVersion without menuTag/);
});

test('stampSource writes the stamp as the first frontmatter line and keeps every other byte', () => {
  const source = '---\ntitle: Page\nmenuTag: updated\n---\n\nBody: `---`\n';
  const stamped = stampSource(source, '19.1');

  assert.equal(stamped, '---\nmenuTagVersion: "19.1"\ntitle: Page\nmenuTag: updated\n---\n\nBody: `---`\n');
  assert.deepEqual(readMenuTag(matter(stamped).data), { tag: 'updated', stamp: '19.1' });
});

test('stampSource keeps CRLF line endings and leaves a page without frontmatter alone', () => {
  assert.equal(stampSource('---\r\ntitle: Page\r\n---\r\n', '20.0'), '---\r\nmenuTagVersion: "20.0"\r\ntitle: Page\r\n---\r\n');
  assert.equal(stampSource('# No frontmatter\n', '20.0'), '# No frontmatter\n');
});

test('stampSource refuses a value that is not a release line', () => {
  assert.throws(() => stampSource('---\ntitle: x\n---\n', '19.1.0'), /Not a release line/);
});

test('the sidebar shows a pending tag, and a stamped tag only on its own line', async () => {
  const { mkdtempSync, rmSync, writeFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { getMenuTag } = await import('../../sidebar.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'menu-tag-sidebar-'));

  try {
    writeFileSync(join(dir, 'pending.md'), '---\ntitle: P\nmenuTag: Updated\n---\n');
    writeFileSync(join(dir, 'stamped.md'), '---\nmenuTagVersion: "19.1"\ntitle: S\nmenuTag: new\n---\n');
    writeFileSync(join(dir, 'none.md'), '---\ntitle: N\n---\n');

    assert.equal(getMenuTag('pending', '20.0.0', dir), 'updated');
    assert.equal(getMenuTag('stamped', '19.1.3', dir), 'new');
    assert.equal(getMenuTag('stamped', '19.2.0', dir), null);
    assert.equal(getMenuTag('none', '19.1.0', dir), null);
    assert.equal(getMenuTag('missing', '19.1.0', dir), null);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('unstampSource removes only the frontmatter stamp and keeps every other byte', async () => {
  const { stampSource, unstampSource } = await import('../menu-tag.mjs');
  const source = '---\ntitle: A\nmenuTag: new\n---\n\nmenuTagVersion: "19.1" in the body stays.\n';

  assert.equal(unstampSource(stampSource(source, '19.1')), source);
  assert.equal(unstampSource('---\r\ntype: how-to\r\nmenuTagVersion: "19.1"\r\n---\r\n'), '---\r\ntype: how-to\r\n---\r\n');
  assert.equal(unstampSource(source), source);
  assert.equal(unstampSource('No frontmatter.\nmenuTagVersion: "19.1"\n'), 'No frontmatter.\nmenuTagVersion: "19.1"\n');
});

test('menuTagError accepts a capitalized tag, as the sidebar does', async () => {
  const { menuTagError, readMenuTag, isMenuTagVisible } = await import('../menu-tag.mjs');

  assert.equal(menuTagError({ menuTag: 'Updated' }), null);
  assert.equal(menuTagError({ menuTag: 'NEW', menuTagVersion: '19.1' }), null);
  assert.equal(isMenuTagVisible(readMenuTag({ menuTag: 'Updated' }), '19.1.0'), true);
  assert.match(menuTagError({ menuTag: 'Fresh' }), /menuTag must be one of new, updated/);
  assert.match(menuTagError({ menuTag: true }), /menuTag must be one of new, updated/);
});
