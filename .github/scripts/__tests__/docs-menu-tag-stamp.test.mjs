import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../lib/repo-root.mjs';

// The docs sidebar chips expire because the stable release stamps every pending
// `menuTag` with its line (`docs/scripts/stamp-menu-tags.mjs`, `docs/src/lib/menu-tag.mjs`).
// The stamp must be written in `stable-prepare`, in the commit the merge-back,
// master, and the prod-docs cut all carry, and never at an RC: an RC stamp misses
// later picks to the release branch and conflicts with them. The merge to develop
// must refuse a push that lost a stamp. No fixture test can see the workflow, so
// pin its shape.

const publishYml = readFileSync(path.join(repoRoot(), '.github/workflows/publish.yml'), 'utf8');
const SCRIPT = 'docs/scripts/stamp-menu-tags.mjs';

/**
 * The body of a top-level job, from its key to the next job.
 *
 * @param {string} name The job key.
 * @returns {string}
 */
function job(name) {
  const lines = publishYml.split('\n');
  const start = lines.findIndex(line => line === `  ${name}:`);

  assert.notEqual(start, -1, `publish.yml: no job named "${name}"`);

  let end = lines.length;

  for (let i = start + 1; i < lines.length; i++) {
    if (/^ {2}[\w-]+:\s*$/.test(lines[i])) { end = i; break; }
  }

  return lines.slice(start, end).join('\n');
}

/**
 * The step names of a job, in order.
 *
 * @param {string} body A job body from {@link job}.
 * @returns {string[]}
 */
function stepNames(body) {
  return [...body.matchAll(/^\s+- name:\s*(.+?)\s*$/gm)].map(match => match[1]);
}

/**
 * The body of one step of a job.
 *
 * @param {string} body A job body from {@link job}.
 * @param {string} name The step name.
 * @returns {string}
 */
function step(body, name) {
  const lines = body.split('\n');
  const start = lines.findIndex(line => new RegExp(`^\\s+- name:\\s*${name}\\s*$`).test(line));

  assert.notEqual(start, -1, `publish.yml: no step named "${name}"`);

  let end = lines.length;

  for (let i = start + 1; i < lines.length; i++) {
    if (/^\s+- name:\s/.test(lines[i])) { end = i; break; }
  }

  return lines.slice(start, end).join('\n');
}

test('stable-prepare stamps the pending chips after the docs changelog and before the commit', () => {
  const names = stepNames(job('stable-prepare'));
  const stamp = names.indexOf('Stamp pending sidebar chips');

  assert.notEqual(stamp, -1, 'stable-prepare: no "Stamp pending sidebar chips" step');
  assert.ok(stamp > names.indexOf('Update docs changelog'), 'the stamp must run after the docs changelog update');
  assert.ok(stamp < names.indexOf('Commit and push'), 'the stamp must run before the commit that carries it');

  const body = step(job('stable-prepare'), 'Stamp pending sidebar chips');

  assert.match(body, /git fetch origin develop/, 'the skip rule reads origin/develop, so the step must fetch it');
  assert.ok(body.includes(`node ${SCRIPT} '\${{ steps.version.outputs.version }}' --develop-ref origin/develop`));
});

test('no RC job stamps the chips', () => {
  for (const name of ['first-rc-build', 'rc-build']) {
    assert.ok(!job(name).includes(SCRIPT), `${name} must not stamp: an RC stamp misses later picks to the release branch`);
  }
});

test('the merge to develop verifies the stamps before every push', () => {
  const body = step(job('stable-merge'), 'Merge to develop');
  const pushes = body.split('\n').filter(line => line.trim() === 'git push origin develop');
  const verifies = body.split('\n').filter(line => line.trim() === 'assert_menu_tag_stamps_kept');

  assert.ok(body.includes(`node ${SCRIPT} --verify "\${{ needs.stable-prepare.outputs.version }}" "origin/\${RELEASE_BRANCH}" HEAD`));

  const unstamp = body.indexOf(`node ${SCRIPT} --unstamp-replaced "\${{ needs.stable-prepare.outputs.version }}" "origin/\${RELEASE_BRANCH}"`);

  assert.notEqual(unstamp, -1, 'the merge must remove the stamps develop replaced before it verifies');
  assert.ok(unstamp < body.indexOf(`node ${SCRIPT} --verify`), 'unstamp before verify');
  assert.match(body.slice(unstamp), /git add -- docs\/content\n\s+git commit -m /, 'the removed stamps are committed before the push');
  assert.ok(pushes.length > 0);
  assert.equal(verifies.length, pushes.length, 'every push to develop must be preceded by the stamp check');

  const lines = body.split('\n').map(line => line.trim());

  lines.forEach((line, index) => {
    if (line === 'git push origin develop') {
      assert.equal(lines[index - 1], 'assert_menu_tag_stamps_kept', 'the stamp check must run right before the push');
    }
  });
});
