import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { run } from '../src/runner.mjs';
import { compareVersions, parseVersion } from '../src/versions.mjs';
import { loadReleasedManifests } from './helpers/manifests.mjs';

const GUIDES = 'https://handsontable.com/docs/javascript-data-grid/';
// One spot for each change that a migration below 17.0 and the 17.0 one both report: the switch of the wrapper
// packages, the legacy stylesheet, and the PersistentState plugin.
const GRID = `import Handsontable from 'handsontable';
import 'handsontable/dist/handsontable.full.min.css';
import { HotTable } from '@handsontable/react';
import { HotTableModule } from '@handsontable/angular';
import { HotTable as VueTable } from '@handsontable/vue';

export const hot = new Handsontable(document.body, {
  persistentState: true,
});
`;
const SHARED_LINES = [2, 3, 4, 5, 8];
// The PersistentState spots that rules of other kinds and file types find: a template binding and the types.
const TEMPLATE = `<template>
  <HotTable :persistent-state="true" />
</template>
`;
const TYPES = `import type { PersistentState } from 'handsontable/plugins/persistentState';
import Handsontable from 'handsontable';

export type Core = Handsontable.plugins.PersistentState;
`;
const PACKAGE = `${JSON.stringify({
  dependencies: { handsontable: '^14.0.0', '@handsontable/react': '^14.0.0' },
}, null, 2)}\n`;

const todos = text => (text.match(/TODO\(handsontable-codemod/g) ?? []).length;
const leftToUser = result => result.report.entries
  .filter(entry => (entry.severity === 'manual' || entry.severity === 'review') && entry.scope !== 'run');

/**
 * Run a callback with a directory that holds the given files, and remove it afterwards.
 *
 * @param {Record<string, string>} files File contents by relative path.
 * @param {(dir: string) => Promise<void>} callback Test body.
 * @returns {Promise<void>}
 */
async function withFiles(files, callback) {
  const dir = await mkdtemp(join(tmpdir(), 'codemod-below-17-'));

  try {
    await writeAll(dir, files);
    await callback(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/**
 * Write files below a directory.
 *
 * @param {string} dir The directory.
 * @param {Record<string, string>} files File contents by relative path.
 * @returns {Promise<void>}
 */
async function writeAll(dir, files) {
  for (const [name, content] of Object.entries(files)) {
    await mkdir(dirname(join(dir, name)), { recursive: true });
    await writeFile(join(dir, name), content);
  }
}

/**
 * The manifest of a migration, shaped as the shipped ones are.
 *
 * @param {string} version The version.
 * @param {string} from The line it migrates from.
 * @param {string} guide The `<from>-to-<to>` part of its guide.
 * @param {object} reports What it reports.
 * @param {string[]} reports.imports The wrapper packages it replaces.
 * @param {boolean} [reports.stylesheet] Whether it reports the legacy stylesheet.
 * @param {boolean} [reports.state] Whether it reports the PersistentState option.
 * @param {Record<string, string[]>} [twins] The twins of each rule, by slug.
 * @returns {string} The text of the file.
 */
function manifestOf(version, from, guide, { imports, stylesheet = false, state = false }, twins = {}) {
  const detect = (slug, match) => ({
    id: `${version}/${slug}`,
    kind: 'detect',
    safe: false,
    inGuide: false,
    files: ['js'],
    requires: 'hot-file',
    match,
    message: `Replace the ${slug}, says ${version}.`,
    ...(twins[slug] ? { twins: twins[slug] } : {}),
  });

  return JSON.stringify({
    version,
    from,
    status: 'released',
    guide: { url: `${GUIDES}migration-from-${guide}`, source: `docs/${guide}.md` },
    rules: [
      { id: `${version}/dependencies`,
        kind: 'dependency',
        safe: true,
        inGuide: false,
        bump: { handsontable: version },
        replaced: Object.fromEntries(imports.map(name => [name, `${name} is replaced, says ${version}.`])) },
      detect('wrapper', { import: imports }),
      ...(stylesheet ? [detect('stylesheet', { import: ['handsontable/dist/handsontable.full.min.css'] })] : []),
      ...(state ? [detect('state', { property: 'persistentState' })] : []),
    ],
  });
}

describe('a run that starts below 17.0, with a manifest for each of those migrations', () => {
  const created = mkdtemp(join(tmpdir(), 'codemod-below-17-versions-'));

  before(async() => {
    await writeAll(await created, {
      '15.0.0/manifest.json': manifestOf('15.0.0', '14', '14.6-to-15.0', { imports: ['@handsontable/react'] }),
      '16.0.0/manifest.json': manifestOf('16.0.0', '15', '15.3-to-16.0', { imports: ['@handsontable/angular'] }),
      '16.1.0/manifest.json': manifestOf('16.1.0', '16.0', '16.0-to-16.1',
        { imports: ['@handsontable/vue'], stylesheet: true, state: true }),
      '17.0.0/manifest.json': manifestOf('17.0.0', '16.1', '16.2-to-17.0', {
        imports: ['@handsontable/react', '@handsontable/angular', '@handsontable/vue'], stylesheet: true, state: true,
      }, {
        wrapper: ['15.0.0/wrapper', '16.0.0/wrapper', '16.1.0/wrapper'],
        stylesheet: ['16.1.0/stylesheet'],
        state: ['16.1.0/state'],
      }),
    });
  });

  after(async() => rm(await created, { recursive: true, force: true }));

  // The owner of each shared line: the first migration of the run that reports it.
  const FULL = ['16.1.0/stylesheet', '15.0.0/wrapper', '16.0.0/wrapper', '16.1.0/wrapper', '16.1.0/state'];
  const STARTS = {
    14: FULL,
    '14.0': FULL,
    14.6: FULL,
    15.3: FULL.with(1, '17.0.0/wrapper'),
    '16.0': FULL.with(1, '17.0.0/wrapper').with(2, '17.0.0/wrapper'),
    16.2: ['17.0.0/stylesheet', '17.0.0/wrapper', '17.0.0/wrapper', '17.0.0/wrapper', '17.0.0/state'],
  };

  for (const [from, owners] of Object.entries(STARTS)) {
    it(`reports each shared spot once from ${from}, and changes nothing in a second run`, async() => {
      await withFiles({ 'grid.js': GRID }, async(dir) => {
        const options = { cwd: dir, from, versionsDir: await created, allowDirty: true };
        const first = await run(options);
        const written = await readFile(join(dir, 'grid.js'), 'utf8');
        const second = await run(options);

        assert.equal(first.exitCode, 0);
        assert.deepEqual(first.report.notes, []);
        assert.deepEqual(leftToUser(first).sort((a, b) => a.line - b.line).map(entry => [entry.line, entry.ruleId]),
          SHARED_LINES.map((line, index) => [line, owners[index]]));
        assert.ok(leftToUser(first).every(entry => / says 17\.0\.0\.$/.test(entry.message)));
        assert.equal(todos(written), SHARED_LINES.length, written);
        assert.equal(await readFile(join(dir, 'grid.js'), 'utf8'), written);
        assert.equal(leftToUser(second).length, SHARED_LINES.length);
      });
    });
  }

  it('raises the range once, to the last version, and names the replaced package once', async() => {
    await withFiles({ 'package.json': PACKAGE }, async(dir) => {
      const result = await run({ cwd: dir, from: '14.0', versionsDir: await created, allowDirty: true });
      const changed = result.report.entries.filter(entry => entry.severity === 'changed');

      assert.match(await readFile(join(dir, 'package.json'), 'utf8'), /"handsontable": "\^17\.0\.0"/);
      assert.equal(changed.length, 1);
      assert.equal(leftToUser(result).length, 1);
      assert.equal(leftToUser(result)[0].ruleId, '15.0.0/dependencies');
    });
  });

  it('refuses a project below the first of them and names only the guides of the steps with no manifest', async() => {
    await withFiles({ 'grid.js': GRID }, async(dir) => {
      const options = { cwd: dir, from: '13.1', versionsDir: await created, allowDirty: true };
      const { exitCode, error } = await run(options);

      assert.equal(exitCode, 2);
      assert.deepEqual(error.match(/migration-from-[\d.]+-to-[\d.]+\d/g), ['migration-from-13.1-to-14.0']);
      assert.equal(await readFile(join(dir, 'grid.js'), 'utf8'), GRID);
    });
  });
});

describe('a run from the start of every shipped migration up to 17.0', () => {
  it('reports each spot that a migration shares with 17.0 once', async() => {
    const starts = (await loadReleasedManifests())
      .filter(manifest => compareVersions(parseVersion(manifest.version), parseVersion('17.0.0')) <= 0)
      .map(manifest => manifest.from);

    assert.ok(starts.includes('16.1'));

    for (const from of starts) {
      const files = { 'grid.js': GRID, 'Grid.vue': TEMPLATE, 'types.ts': TYPES, 'package.json': PACKAGE };

      await withFiles(files, async(dir) => {
        const result = await run({ cwd: dir, from, to: '17.0', allowDirty: true });
        const linesOf = file => leftToUser(result).filter(entry => entry.file === file).map(entry => entry.line)
          .sort((a, b) => a - b);
        const replaced = leftToUser(result).filter(entry => /@handsontable\/react\b/.test(entry.message)
          && entry.file === 'package.json');

        assert.deepEqual(linesOf('grid.js'), SHARED_LINES, `--from ${from}`);
        assert.deepEqual(linesOf('Grid.vue'), [2], `--from ${from}`);
        assert.deepEqual(linesOf('types.ts'), [1, 4], `--from ${from}`);
        assert.equal(replaced.length, 1, `--from ${from}`);
      });
    }
  });
});
