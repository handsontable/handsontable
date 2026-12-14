import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateMenuTags } from '../validate-menu-tags.mjs';

function makeContentDir(pages) {
  const dir = mkdtempSync(join(tmpdir(), 'menu-tag-validate-'));

  for (const [file, frontmatter] of Object.entries(pages)) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), `---\ntitle: Page\n${frontmatter}\n---\n\nBody.\n`, 'utf8');
  }

  return dir;
}

test('validateMenuTags passes pending, stamped, and untagged pages', () => {
  const dir = makeContentDir({
    'a.md': 'menuTag: new',
    'b/b.md': 'menuTagVersion: "19.1"\nmenuTag: updated',
    'c.md': 'category: x',
  });

  try {
    assert.deepEqual(validateMenuTags(dir), []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('validateMenuTags names the file for an unknown tag, a YAML-number stamp, and an orphan stamp', () => {
  const dir = makeContentDir({
    'guides/x/x.md': 'menuTag: beta',
    'guides/y/y.md': 'menuTag: new\nmenuTagVersion: 19.1',
    'guides/z/z.md': 'menuTagVersion: "19.1"',
  });

  try {
    const errors = validateMenuTags(dir);

    assert.equal(errors.length, 3);
    assert.match(errors[0], /^guides\/x\/x\.md: menuTag must be one of new, updated/);
    assert.match(errors[1], /^guides\/y\/y\.md: menuTagVersion must be a quoted/);
    assert.match(errors[2], /^guides\/z\/z\.md: menuTagVersion without menuTag/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('every page in docs/content passes', () => {
  const contentDir = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'content');

  assert.deepEqual(validateMenuTags(contentDir), []);
});
