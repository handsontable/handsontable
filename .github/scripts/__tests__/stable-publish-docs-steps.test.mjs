import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { repoRoot } from '../lib/repo-root.mjs';

// The two DEV-2925 scripts run inside `stable-publish` AFTER the job checks out
// the prod-docs branch. That branch was cut before these scripts existed, so the
// checkout DELETES them from the working tree -- running them from
// `.github/scripts/` there ENOENTs and blocks the docs push on exactly the patch
// releases the feature targets. The fix: the `Create or update docs production
// branch` step copies them into $RUNNER_TEMP (which survives the branch switch)
// BEFORE the checkout, and both consumers run from that copy. Pin that shape, since
// no fixture test can see the branch switch.

const publishYml = readFileSync(path.join(repoRoot(), '.github/workflows/publish.yml'), 'utf8');

/**
 * The body of a named job's step, from its `- name:` line to the next step.
 *
 * @param {string} name The step name.
 * @param {string} [id] The step id, for a name several jobs use.
 * @returns {string} The step body.
 */
function step(name, id) {
  const lines = publishYml.split('\n');
  const start = lines.findIndex((line, i) => new RegExp(`^\\s+- name:\\s*${name}\\s*$`).test(line)
    && (!id || lines[i + 1].trim() === `id: ${id}`));

  assert.notEqual(start, -1, `publish.yml: no step named "${name}"`);

  let end = lines.length;

  for (let i = start + 1; i < lines.length; i++) {
    if (/^\s+- name:\s/.test(lines[i])) { end = i; break; }
  }

  return lines.slice(start, end).join('\n');
}

const DELTA_SCRIPT = 'sync-release-docs-delta.mjs';
const VERSION_SCRIPT = 'set-package-version.mjs';
const CHANGELOG_SCRIPT = 'update-docs-changelog.mjs';

test('the docs branch step preserves the three scripts in $RUNNER_TEMP before the checkout', () => {
  const body = step('Create or update docs production branch');
  // Anchor to the start of a command line, so a comment that merely mentions
  // `git checkout` does not count as the checkout.
  const copyIndex = body.search(/^\s*cp /m);
  const checkoutIndex = body.search(/^\s*git checkout/m);

  assert.ok(copyIndex !== -1, 'publish.yml: the docs branch step must copy the DEV-2925 scripts before checkout');
  assert.ok(
    checkoutIndex !== -1 && copyIndex < checkoutIndex,
    'publish.yml: the script copy must run BEFORE the branch checkout deletes them'
  );

  const copyLine = body.split('\n').find(line => line.trimStart().startsWith('cp '));

  assert.match(copyLine, new RegExp(`\\.github/scripts/${DELTA_SCRIPT}`));
  assert.match(copyLine, new RegExp(`\\.github/scripts/${VERSION_SCRIPT}`));
  assert.match(copyLine, new RegExp(`\\.github/scripts/${CHANGELOG_SCRIPT}`));
  assert.match(copyLine, /"\$RUNNER_TEMP\/"/);
});

test('both scripts are run from $RUNNER_TEMP, never from the prod-docs working tree', () => {
  const delta = step('Sync release docs delta to the docs branch');
  const version = step('Update core version in docs branch');

  assert.match(delta, new RegExp(`node "\\$RUNNER_TEMP/${DELTA_SCRIPT}"`));
  assert.match(version, new RegExp(`node "\\$RUNNER_TEMP/${VERSION_SCRIPT}"`));

  // The failure mode this guards: invoking them from `.github/scripts/`, which the
  // prod-docs checkout has removed.
  assert.doesNotMatch(delta, new RegExp(`node \\.github/scripts/${DELTA_SCRIPT}`));
  assert.doesNotMatch(version, new RegExp(`node \\.github/scripts/${VERSION_SCRIPT}`));
});

// Every prod-docs branch has its own `update-docs-changelog.mjs`, as old as the branch. The copy on
// `prod-docs/18.1` read `CHANGELOG_CONTENT` only, so once the workflow passed `CHANGELOG_FILE` it saw
// no content, skipped the section with exit 0, and 18.1.4 went missing from the changelog page.
test('the docs changelog step runs the release copy of its script, whatever the prod-docs branch has', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'docs-changelog-step-'));
  const temp = path.join(root, 'temp');
  const checkout = path.join(root, 'checkout');
  const page = path.join(checkout, 'docs/content/guides/upgrade-and-migration/changelog/changelog.md');
  const command = /^\s*run: (.+)$/m.exec(step('Update docs changelog', 'docs-changelog'))[1]
    .replace(/\$\{\{ needs\.stable-build\.outputs\.version \}\}/, '2.0.1');

  try {
    mkdirSync(temp);
    mkdirSync(path.dirname(page), { recursive: true });
    mkdirSync(path.join(checkout, '.github/scripts'), { recursive: true });
    copyFileSync(path.join(repoRoot(), '.github/scripts', CHANGELOG_SCRIPT), path.join(temp, CHANGELOG_SCRIPT));
    writeFileSync(path.join(checkout, '.github/scripts', CHANGELOG_SCRIPT), '');
    writeFileSync(path.join(temp, 'changelog.md'), '### Fixed\n- Fixed seven.\n');
    writeFileSync(page, '[[toc]]\n\n## 2.0.0\n');

    execFileSync('bash', ['-e', '-c', command], {
      cwd: checkout, env: { ...process.env, RUNNER_TEMP: temp, CHANGELOG_FILE: path.join(temp, 'changelog.md') },
    });

    assert.match(readFileSync(page, 'utf8'), /## 2\.0\.1\n[\s\S]*- Fixed seven\.\n[\s\S]*## 2\.0\.0/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
