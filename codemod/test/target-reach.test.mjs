import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { reachFacts } from '../src/lib/target-reach.mjs';
import { inPlainProject, migrate } from './helpers/plain-project.mjs';

const BUMPS = { handsontable: '19.0.0', '@handsontable/react-wrapper': '19.0.0' };

/**
 * The directories that have the version after the run, for the `package.json` files given.
 *
 * @param {Record<string, object|null>} packages Manifest by directory.
 * @param {object} [run] What the run does.
 * @param {Record<string, string>} [run.bumps] The `bump` of the selected dependency rules.
 * @param {string} [run.fromText] The `--from` of the run.
 * @returns {string[]} The directories.
 */
function reached(packages, { bumps = BUMPS, fromText = '18.1' } = {}) {
  return reachFacts({
    packages: Object.entries(packages).map(([dir, manifest]) => ({ dir, manifest })),
    versions: ['19.0.0'],
    bumps,
    fromText,
  }).map(fact => fact.slice(fact.indexOf('@') + 1)).sort();
}

const deps = (spec, section = 'dependencies', name = 'handsontable') => ({ [section]: { [name]: spec } });

describe('the projects that have the Handsontable version a rewrite needs once the run did its work', () => {
  it('counts a range that the dependency rule raises, and a range that already needs the version', () => {
    assert.deepEqual(reached({ '.': deps('^18.1.0') }), ['.']);
    assert.deepEqual(reached({ '.': deps('~18.1.2', 'devDependencies') }), ['.']);
    assert.deepEqual(reached({ '.': deps('^19.0.0') }), ['.']);
    assert.deepEqual(reached({ '.': deps('19.0.0', 'peerDependencies') }), ['.']);
    assert.deepEqual(reached({ '.': deps('^18.1.0', 'dependencies', '@handsontable/react-wrapper') }), ['.']);
  });

  it('does not count a range the run leaves, or one that still allows an older install', () => {
    assert.deepEqual(reached({ '.': deps('^18.1.0') }, { bumps: {} }), [], 'the dependency rule is not selected');
    assert.deepEqual(reached({ '.': deps('>=17 <20') }), [], 'a compound range that admits 19 and 17');
    assert.deepEqual(reached({ '.': deps('^18.1.0', 'peerDependencies') }), [], 'a peer range is never edited');
    assert.deepEqual(reached({ '.': deps('catalog:') }), [], 'a catalog spec');
    assert.deepEqual(reached({ '.': deps('workspace:*') }), [], 'a workspace spec');
    assert.deepEqual(reached({ '.': deps('github:handsontable/handsontable') }), [], 'a remote source');
    assert.deepEqual(reached({ '.': deps('latest') }), [], 'a dist-tag');
    assert.deepEqual(reached({ '.': deps('^17.0.0') }, { fromText: '18.1' }), [], 'a range below --from');
    assert.deepEqual(reached({ '.': null }), [], 'a package.json that cannot be read');
    assert.deepEqual(reached({ '.': { name: 'app' } }), [], 'a package that declares nothing');
  });

  it('needs every Handsontable package of the file to reach it', () => {
    assert.deepEqual(reached({
      '.': { dependencies: { handsontable: '^18.1.0', '@handsontable/react-wrapper': 'catalog:' } },
    }), []);
    assert.deepEqual(reached({
      '.': { dependencies: { handsontable: '^18.1.0' }, peerDependencies: { handsontable: '>=18' } },
    }), []);
  });

  it('does not count a project that a pin holds below the version, nor a package under a root pin', () => {
    const range = deps('^18.1.0');

    assert.deepEqual(reached({ '.': { ...range, overrides: { handsontable: '18.1.0' } } }), []);
    assert.deepEqual(reached({ '.': { ...range, resolutions: { '**/handsontable': '~18.1.0' } } }), []);
    assert.deepEqual(reached({ '.': { ...range, pnpm: { overrides: { 'handsontable@^18': '^18.1.0' } } } }), []);
    assert.deepEqual(reached({ '.': { ...range, overrides: { handsontable: 'github:handsontable/handsontable' } } }),
      []);
    assert.deepEqual(reached({ '.': { ...range, overrides: { handsontable: '^19.0.0' } } }), ['.'], 'a pin at 19');
    assert.deepEqual(reached({ '.': { overrides: { handsontable: '18.1.0' } }, 'apps/web': range }), [],
      'a root pin covers the workspace');
    assert.deepEqual(reached({ '.': range, 'apps/web': { ...range, overrides: { handsontable: '18.1.0' } } }), ['.'],
      'a pin of one package leaves the root alone');
  });

  it('gives a package that declares nothing the answer of the nearest package above it that does', () => {
    assert.deepEqual(reached({ '.': deps('^18.1.0'), 'packages/a': { name: 'a' } }), ['.', 'packages/a']);
    assert.deepEqual(reached({ '.': { name: 'root' }, 'packages/a': deps('^18.1.0') }), ['packages/a']);
    assert.deepEqual(reached({
      '.': deps('^18.1.0'),
      'packages/a': deps('catalog:'),
      'packages/a/inner': { name: 'inner' },
    }), ['.']);
  });
});

describe('19.0.0/sr-sp-language-* in a run', () => {
  const APP = 'import Handsontable from \'handsontable\';\nimport \'handsontable/languages/sr-SP\';\n\n'
    + 'new Handsontable(document.body, { data: [[1]], language: \'sr-SP\' });\n';
  const PAGE = '<script src="node_modules/handsontable/dist/languages/sr-SP.js"></script>\n'
    + '<hot-table language="sr-SP"></hot-table>\n';

  /**
   * Migrate a project and read back the app file, the page, and the `package.json`.
   *
   * @param {string} range The `handsontable` range of the project.
   * @param {string[]} [args] Extra arguments.
   * @returns {Promise<{app: string, page: string, manifest: string, entries: object[]}>} What the run left.
   */
  async function run(range, args = []) {
    const manifest = `{ "dependencies": { "handsontable": ${JSON.stringify(range)} } }\n`;
    let result;

    await inPlainProject({ 'package.json': manifest, 'src/app.js': APP, 'src/page.html': PAGE }, async(dir) => {
      const { stdout } = await migrate(dir, ['--from', '18.1', '--json', '--no-todo', ...args]);

      result = {
        app: await readFile(join(dir, 'src/app.js'), 'utf8'),
        page: await readFile(join(dir, 'src/page.html'), 'utf8'),
        manifest: await readFile(join(dir, 'package.json'), 'utf8'),
        entries: JSON.parse(stdout).entries,
      };
    });

    return result;
  }

  it('renames the registration, the selection, and the range in one run', async() => {
    const result = await run('^18.1.0');

    assert.match(result.manifest, /"handsontable": "\^19\.0\.0"/);
    assert.match(result.app, /import 'handsontable\/languages\/sr-Latn-RS';/);
    assert.match(result.app, /language: 'sr-Latn-RS'/);
    assert.match(result.page, /languages\/sr-Latn-RS\.js"/);
    assert.match(result.page, /language="sr-Latn-RS"/);
    const srEntries = result.entries.filter(entry => entry.ruleId.includes('sr-sp'));

    assert.equal(srEntries.length, 4);
    assert.equal(srEntries.every(entry => entry.severity === 'changed'), true);
  });

  it('leaves the code and reports it when the range is not raised by this run', async() => {
    for (const range of ['catalog:', '>=17 <20', 'workspace:*']) {
      const result = await run(range);

      assert.equal(result.app, APP, range);
      assert.equal(result.page, PAGE, range);
      assert.equal(result.entries.filter(entry => entry.ruleId.includes('sr-sp') && entry.severity === 'manual').length,
        4, range);
    }
  });

  it('leaves the code when --only leaves the dependency rule out, and rewrites it when the range already needs 19', async() => {
    const only = ['--only', '19.0.0/sr-sp-language-*'];

    assert.equal((await run('^18.1.0', only)).app, APP);
    assert.match((await run('^19.0.0', only)).app, /sr-Latn-RS/);
  });

  it('changes nothing in a second run', async() => {
    await inPlainProject({
      'package.json': '{ "dependencies": { "handsontable": "^18.1.0" } }\n', 'src/app.js': APP, 'src/page.html': PAGE,
    }, async(dir) => {
      await migrate(dir, ['--from', '18.1', '--json']);

      const second = JSON.parse((await migrate(dir, ['--from', '18.1', '--json'])).stdout);

      assert.deepEqual(second.changedFiles, []);
      assert.deepEqual(second.entries.filter(entry => entry.ruleId.includes('sr-sp')), []);
    });
  });
});
