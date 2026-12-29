import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { resolvePlan, run } from '../src/runner.mjs';

/**
 * Run a callback with a directory that holds the given files, and remove it afterwards.
 *
 * @param {Record<string, string>} files File contents by relative path.
 * @param {(dir: string) => Promise<void>} callback Test body.
 * @returns {Promise<void>}
 */
async function withProject(files, callback) {
  const dir = await mkdtemp(join(tmpdir(), 'codemod-migration-below-7-'));

  try {
    for (const [name, content] of Object.entries(files)) {
      await mkdir(dirname(join(dir, name)), { recursive: true });
      await writeFile(join(dir, name), content);
    }

    await callback(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/**
 * The text of a `package.json`.
 *
 * @param {object} manifest The content.
 * @returns {string} The text.
 */
const json = manifest => `${JSON.stringify(manifest, null, 2)}\n`;

/**
 * One 6.x project, written with the names of the Pro packages. `communityOf()` writes it with the community names.
 */
const PRO = {
  'package.json': json({
    dependencies: { '@handsontable-pro/react': '^2.1.0', 'handsontable-pro': '^6.2.3', react: '^16.8.0' },
  }),
  'src/grid.js': `import Handsontable from 'handsontable-pro';
import 'handsontable-pro/dist/handsontable.full.css';

const hot = new Handsontable(document.body, {
  data,
  modifyRow: row => row + 1,
  afterTrimRow(rows) {
    console.log(rows);
  },
});

hot.selectCellByProp(0, 'name');
hot.getPlugin('undoRedo').undo();
hot.alter('insert_row', 1);
`,
  'src/legacy.js': `const Handsontable = require('handsontable-pro');
const hot = new Handsontable(el, { licenseKey: key, persistentState: true });

hot.undo();
import('handsontable-pro/languages/pl-PL');
`,
  'src/typed.ts': `import * as Handsontable from 'handsontable-pro';
import { HotTable } from '@handsontable-pro/react';

let comment: Handsontable.CommentObject;
let settings: import('handsontable-pro').GridSettings;
`,
  'src/Grid.jsx': `import { HotTable } from '@handsontable-pro/react';

export const Grid = () => <HotTable data={rows} colWidths={null} contextMenu />;
`,
  'src/module.ts': `import { HotTableModule } from '@handsontable-pro/angular';

export const settings = { modules: [HotTableModule] };
`,
  'src/index.js': `export { default } from 'handsontable-pro';
`,
  'src/a.css': `@import "~handsontable-pro/dist/handsontable.full.css";

.pika-single { color: red; }
`,
  'src/b.scss': `@import '../node_modules/handsontable-pro/dist/handsontable.full';
@import url('~handsontable-pro/dist/handsontable.full.min.css');
`,
  'src/Grid.vue': `<template>
  <hot-table :persistent-state="true" />
</template>

<script>
import { HotTable } from '@handsontable-pro/vue';

export default { components: { HotTable } };
</script>

<style>
@import '~handsontable-pro/dist/handsontable.full.css';
</style>
`,
  'page.html': `<link rel="stylesheet" href="node_modules/handsontable-pro/dist/handsontable.full.min.css">
<script src="node_modules/handsontable-pro/dist/handsontable.full.min.js"></script>
<div id="grid"></div>
`,
};

/**
 * The same project with the names of the community packages.
 *
 * @param {Record<string, string>} files The Pro project.
 * @returns {Record<string, string>} The community project.
 */
const communityOf = files => Object.fromEntries(Object.entries(files)
  .map(([name, text]) => [name, text.replaceAll('@handsontable-pro/', '@handsontable/')
    .replaceAll('handsontable-pro', 'handsontable')]));

const RENAME = '7.0.0/package-rename';

/**
 * What a run says, without the entries about the names of the packages.
 *
 * @param {object} result The result of `run()`.
 * @returns {string[]} The entries, sorted.
 */
const spotsOf = result => result.report.entries
  .filter(entry => entry.ruleId !== RENAME && !/^Renamed /.test(entry.message))
  .map(entry => `${entry.file}:${entry.line ?? ''} ${entry.ruleId} ${entry.severity}`)
  .sort();

const rangesOf = async dir => JSON.parse(await readFile(join(dir, 'package.json'), 'utf8'));

describe('a run from 6.2 to the current release', () => {
  it('finds the same spots in a Pro project as in a community one, and writes the same files', async() => {
    const outcome = async(files) => {
      let found;

      await withProject(files, async(dir) => {
        const options = { cwd: dir, from: '6.2', allowDirty: true };
        const first = await run(options);
        const read = () => Promise.all(Object.keys(files).map(name => readFile(join(dir, name), 'utf8')));
        const written = await read();
        const second = await run(options);

        assert.equal(first.exitCode, 0);
        assert.equal(second.exitCode, 0);
        assert.deepEqual(await read(), written, 'the second run changes nothing');
        found = { spots: spotsOf(first), written, entries: first.report.entries };
      });

      return found;
    };
    const [pro, community] = await Promise.all([outcome(PRO), outcome(communityOf(PRO))]);

    assert.ok(community.spots.length > 20, community.spots.join('\n'));
    assert.deepEqual(pro.spots, community.spots);

    Object.keys(PRO).filter(name => name !== 'page.html').forEach((name) => {
      const index = Object.keys(PRO).indexOf(name);

      assert.doesNotMatch(pro.written[index], /handsontable-pro/, name);
      assert.equal(pro.written[index], community.written[index], name);
    });

    // A page is never edited, so its two URLs are reported.
    assert.deepEqual(pro.entries.filter(entry => entry.file === 'page.html' && entry.ruleId === RENAME)
      .map(entry => [entry.line, entry.severity, /version 19\.0\.0/.test(entry.message)]),
    [[1, 'manual', true], [2, 'manual', true]]);
  });

  it('reports a grid without a license key once', async() => {
    await withProject({ 'package.json': PRO['package.json'], 'src/grid.js': PRO['src/grid.js'] }, async(dir) => {
      const { report } = await run({ cwd: dir, from: '6.2', allowDirty: true });

      assert.deepEqual(report.entries.filter(entry => /license-key/.test(entry.ruleId)).map(entry => entry.ruleId),
        ['7.0.0/license-key-missing']);
    });
  });

  it('refuses a project below 6 and says that no guide covers it', async() => {
    await withProject({ 'package.json': json({ dependencies: { handsontable: '^5.0.0' } }) }, async(dir) => {
      const { exitCode, error } = await run({ cwd: dir, allowDirty: true });

      assert.equal(exitCode, 2);
      assert.match(error, /^Handsontable 5\.0\.0 is older than the oldest version this tool migrates from \(6\)\./);
    });
  });
});

describe('the version of a project on handsontable-pro', () => {
  const core = { 'node_modules/handsontable/package.json': json({ name: 'handsontable', version: '6.2.2' }) };
  const pro = { 'node_modules/handsontable-pro/package.json': json({ name: 'handsontable-pro', version: '6.2.3' }) };
  const declared = { 'package.json': json({ dependencies: { 'handsontable-pro': '^6.2.3' } }) };
  const root19 = {
    'package.json': json({ dependencies: { handsontable: '^19.0.0' } }),
    'node_modules/handsontable/package.json': json({ name: 'handsontable', version: '19.0.0' }),
    'packages/legacy/package.json': declared['package.json'],
  };

  for (const [title, files, version, paths] of [
    ['a range only', declared, '6.2.3'],
    // The Pro package depends on this exact core, whose version the Pro range does not admit.
    ['Pro and the core it depends on, installed', { ...declared, ...core, ...pro }, '6.2.3'],
    ['a layout that hoists the core only', { ...declared, ...core }, '6.2.3'],
    ['a layout that shows Pro only (pnpm)', { ...declared, ...pro }, '6.2.3'],
    ['an install with no range', { ...core, ...pro }, '6.2.2'],
    ['a Pro install with no core and no range', pro, '6.2.3'],
    ['both packages declared on one line',
      { 'package.json': json({ dependencies: { handsontable: '^6.2.2', 'handsontable-pro': '^6.2.3' } }) }, '6.2.2'],
    ['a Pro package in a monorepo on 19.0', root19, '6.2.3', ['packages/legacy']],
    ['a Pro package below a root that declares nothing',
      { 'package.json': json({ private: true }), 'packages/legacy/package.json': declared['package.json'] }, '6.2.3'],
    ['an installed Pro package whose range names no version, below a root on 19.0', {
      ...root19,
      'packages/legacy/package.json': json({ dependencies: { 'handsontable-pro': 'catalog:' } }),
      'packages/legacy/node_modules/handsontable-pro/package.json': pro['node_modules/handsontable-pro/package.json'],
    }, '6.2.3', ['packages/legacy']],
  ]) {
    it(`reads ${title}`, async() => {
      await withProject(files, async(dir) => {
        assert.equal((await resolvePlan({ cwd: dir, paths })).fromText, version);
      });
    });
  }

  it('asks for --from when one file declares the two packages on different lines', async() => {
    const files = { 'package.json': json({ dependencies: { handsontable: '^19.0.0', 'handsontable-pro': '^6.2.3' } }) };

    await withProject(files, async(dir) => {
      await assert.rejects(resolvePlan({ cwd: dir }),
        /handsontable .*\^19\.0\.0.*handsontable-pro .*\^6\.2\.3.*--from/s);
    });
  });

  it('names the Pro package when its range is no version', async() => {
    await withProject({ 'package.json': json({ dependencies: { 'handsontable-pro': 'latest' } }) }, async(dir) => {
      await assert.rejects(resolvePlan({ cwd: dir }), /names handsontable-pro as "latest"/);
    });
  });

  it('does not take the version of a root on 19.0 for a Pro range that is no version', async() => {
    const files = {
      ...root19,
      'packages/legacy/package.json': json({ dependencies: { 'handsontable-pro': 'latest' } }),
    };

    await withProject(files, async(dir) => {
      await assert.rejects(resolvePlan({ cwd: dir, paths: ['packages/legacy'] }), /names handsontable-pro as "latest"/);
    });
  });

  it('asks for --from when the installed Pro is outside its own range', async() => {
    await withProject({ ...pro, 'package.json': json({ dependencies: { 'handsontable-pro': '^5.0.0' } }) },
      async(dir) => {
        await assert.rejects(resolvePlan({ cwd: dir }), /node_modules holds handsontable-pro 6\.2\.3/);
      });
  });
});

describe('handsontable-pro in a package.json', () => {
  const migrate = async(manifest, check, options = {}) => {
    await withProject({ 'package.json': typeof manifest === 'string' ? manifest : json(manifest) }, async(dir) => {
      const { exitCode, report } = await run({ cwd: dir, from: '6.2', allowDirty: true, ...options });

      assert.equal(exitCode, 0);
      await check({ dir, entries: report.entries, manifest: await rangesOf(dir) });
    });
  };

  it('renames the package in place and keeps the layout of the file', async() => {
    await withProject({
      'package.json': '{\n\t"dependencies": {\n\t\t"axios" : "1.0.0",\n\t\t"handsontable-pro" : "~6.2.3"\n\t}\n}',
    }, async(dir) => {
      await run({ cwd: dir, from: '6.2', to: '7.0', allowDirty: true });
      assert.equal(await readFile(join(dir, 'package.json'), 'utf8'),
        '{\n\t"dependencies": {\n\t\t"axios" : "1.0.0",\n\t\t"handsontable" : "~7.0.0"\n\t}\n}');
    });
  });

  it('renames the wrappers and gives them the release that goes with 7.0', async() => {
    await migrate({ dependencies: {
      '@handsontable-pro/angular': '^3.0.0',
      '@handsontable-pro/react': '^2.1.0',
      '@handsontable-pro/vue': '3.1.0',
      'handsontable-pro': '^6.2.3',
    } }, ({ manifest, entries }) => {
      assert.deepEqual(manifest.dependencies, {
        '@handsontable/angular': '^4.0.0',
        '@handsontable/react': '^3.0.0',
        '@handsontable/vue': '4.0.0',
        handsontable: '^7.0.0',
      });
      assert.ok(entries.every(entry => entry.severity === 'changed'), JSON.stringify(entries));
    }, { to: '7.0' });
  });

  it('keeps an open range that admits 7.0', async() => {
    await migrate({ dependencies: { 'handsontable-pro': '>=6.0.0' } }, ({ manifest }) => {
      assert.deepEqual(manifest.dependencies, { handsontable: '>=6.0.0' });
    }, { to: '7.0' });
  });

  it('removes the Pro package next to the community one', async() => {
    for (const dependencies of [
      { handsontable: '^6.2.2', 'handsontable-pro': '^6.2.3', react: '^16.0.0' },
      { handsontable: '^6.2.2', 'handsontable-pro': '^6.2.3' },
    ]) {
      await migrate({ dependencies }, ({ manifest }) => {
        assert.equal(manifest.dependencies.handsontable, '^7.0.0');
        assert.ok(!('handsontable-pro' in manifest.dependencies));
      }, { to: '7.0' });
    }
  });

  for (const [title, manifest] of [
    ['an x-range', { dependencies: { 'handsontable-pro': '6.x' } }],
    ['a range that stops below 7', { dependencies: { 'handsontable-pro': '>=6.2.3 <7' } }],
    ['alternatives', { dependencies: { 'handsontable-pro': '^5.0.0 || ^6.0.0' } }],
    ['a tag', { dependencies: { 'handsontable-pro': 'latest' } }],
    ['a repository', { dependencies: { 'handsontable-pro': 'git+ssh://git@example.com/pro.git' } }],
    ['a local file', { dependencies: { 'handsontable-pro': 'file:vendor/pro.tgz' } }],
    ['a catalog', { dependencies: { 'handsontable-pro': 'catalog:' } }],
    ['the community package below --from', { dependencies: { handsontable: '^5.0.0', 'handsontable-pro': '^6.2.3' } }],
    ['a peer range', { peerDependencies: { 'handsontable-pro': '^6.0.0' } }],
    ['a peer range that admits 7', { peerDependencies: { 'handsontable-pro': '>=6.0.0' } }],
    ['the community package with a range the tool cannot raise',
      { dependencies: { handsontable: '6.x', 'handsontable-pro': '^6.2.3' } }],
    ['the community package in another section',
      { dependencies: { 'handsontable-pro': '^6.2.3' }, devDependencies: { handsontable: '^6.2.2' } }],
    ['an override', { overrides: { 'handsontable-pro': '6.2.3' } }],
    ['a nested override', { overrides: { grid: { 'handsontable-pro': '6.2.3' } } }],
    ['a resolution', { resolutions: { '**/handsontable-pro': '6.2.3' } }],
    ['a pnpm override', { pnpm: { overrides: { 'grid>handsontable-pro': '6.2.3' } } }],
    ['an alias in an override', { overrides: { grid: 'npm:handsontable-pro@6.2.3' } }],
    ['an override of what the package depends on', { overrides: { 'handsontable-pro': { moment: '2.29.4' } } }],
    ['a pnpm override of what the package depends on',
      { pnpm: { overrides: { 'handsontable-pro>moment': '2.29.4' } } }],
    ['a script', { scripts: { copy: 'cp node_modules/handsontable-pro/dist/handsontable.full.css public/' } }],
    ['a bundled dependency', { bundledDependencies: ['handsontable-pro'] }],
    ['a patch', { pnpm: { patchedDependencies: { 'handsontable-pro@6.2.3': 'patches/pro.patch' } } }],
    ['a Jest mapping', { jest: { moduleNameMapper: { '^handsontable-pro$': '<rootDir>/mock.js' } } }],
    ['an alias', { dependencies: { grid: 'npm:handsontable-pro@6.2.3' } }],
    ['an alias under the new name', { dependencies: { handsontable: 'npm:handsontable-pro@6.2.3' } }],
  ]) {
    it(`reports ${title}, with the version the run ends at, and leaves the Pro entry`, async() => {
      await migrate(manifest, ({ manifest: written, entries }) => {
        const found = entries.filter(entry => entry.severity === 'manual' && /handsontable-pro/.test(entry.message));

        assert.equal(found.length, 1, JSON.stringify(entries));
        assert.match(found[0].message, /19\.0\.0/);
        assert.match(JSON.stringify(written), /handsontable-pro/);
      });
    });
  }

  it('leaves a range below --from and says so', async() => {
    await migrate({ dependencies: { 'handsontable-pro': '^5.0.0' } }, ({ manifest, entries }) => {
      assert.deepEqual(manifest.dependencies, { 'handsontable-pro': '^5.0.0' });
      assert.deepEqual(entries.map(entry => entry.ruleId), ['below-from']);
    });
  });

  it('says that a Pro package is below --from in a run that starts above 6', async() => {
    for (const from of ['7.0', '17', '18.1']) {
      await migrate({ dependencies: { 'handsontable-pro': '^6.2.3', '@handsontable-pro/react': '^2.1.0' } },
        ({ entries }) => {
          assert.deepEqual(entries.map(entry => entry.ruleId), ['below-from']);
          assert.match(entries[0].message, /handsontable-pro \^6\.2\.3.*with --from 6/s);
        }, { from });
    }
  });

  it('adds and asks for no package next to a Pro package below --from', async() => {
    const js = 'import Handsontable from \'handsontable\';\nimport moment from \'moment\';\n'
      + 'import { HyperFormula } from \'hyperformula\';\n'
      + 'new Handsontable(el, { formulas: { engine: HyperFormula }, licenseKey: k(moment) });\n';

    for (const from of ['7.0', '17']) {
      const text = json({ dependencies: { 'handsontable-pro': '^6.2.3' } });

      await withProject({ 'package.json': text, 'a.js': js }, async(dir) => {
        const { report } = await run({ cwd: dir, from, allowDirty: true });

        assert.equal(await readFile(join(dir, 'package.json'), 'utf8'), text);
        assert.deepEqual(report.entries.filter(entry => entry.file === 'package.json').map(entry => entry.ruleId),
          ['below-from']);
      });
    }
  });

  it('says nothing about text that describes the project', async() => {
    await migrate({ name: 'handsontable-pro', description: 'A fork of handsontable-pro/react.' }, ({ entries }) => {
      assert.deepEqual(entries, []);
    });
  });

  it('asks for the same packages next to a Pro range it cannot raise as next to a community one', async() => {
    const js = 'import Handsontable from \'handsontable-pro\';\nimport moment from \'moment\';\n'
      + 'import numbro from \'numbro\';\nnew Handsontable(el, { formulas: true, licenseKey: k(moment, numbro) });\n';
    const idsFor = async(name) => {
      let ids;

      await withProject({
        'package.json': json({ dependencies: { [name]: '6.x' } }), 'a.js': js.replace('handsontable-pro', name),
      }, async(dir) => {
        const { report } = await run({ cwd: dir, from: '6.2', allowDirty: true });

        ids = report.entries.filter(({ file, ruleId }) => file === 'package.json' && /dependency-/.test(ruleId))
          .map(({ ruleId, severity, message }) => [ruleId, severity, message]);
      });

      return ids;
    };
    const community = await idsFor('handsontable');

    assert.ok(community.length >= 3, JSON.stringify(community));
    assert.deepEqual(await idsFor('handsontable-pro'), community);
  });
});

describe('a Pro name that no rule can rewrite', () => {
  it('gives a Vue block of another scope no new path', async() => {
    const vue = '<template><hot-table /></template>\n<style src="@acme/handsontable-pro/dist/a.css"></style>\n'
      + '<style src="./vendor/handsontable-pro/b.css"></style>\n';

    await withProject({ 'a.vue': vue }, async(dir) => {
      const { report } = await run({ cwd: dir, from: '6.2', allowDirty: true });

      assert.doesNotMatch(JSON.stringify(report.entries), /acme\/handsontable\/|vendor\/handsontable\//);
    });
  });

  it('reads a page with a common class name as one of the grid when package.json declares a Pro package', async() => {
    const page = '<style>\n.columnSorting.sortAction::before { color: red; }\n</style>\n';
    const spotsFor = async(dependencies) => {
      let spots;

      await withProject({ 'package.json': json({ dependencies }), 'a.html': page }, async(dir) => {
        const { report } = await run({ cwd: dir, from: '6.2', allowDirty: true });

        spots = report.entries.filter(entry => entry.file === 'a.html').map(entry => entry.ruleId);
      });

      return spots;
    };

    assert.deepEqual(await spotsFor({ 'handsontable-pro': '^6.2.3' }), ['19.0.0/icon-pseudo-element-selectors']);
    assert.deepEqual(await spotsFor({ '@handsontable-pro/vue': '^3.1.0' }), ['19.0.0/icon-pseudo-element-selectors']);
    assert.deepEqual(await spotsFor({ axios: '1.0.0' }), []);
  });

  it('names the Pro path of a Vue block with a src', async() => {
    const vue = '<template><hot-table /></template>\n'
      + '<style src="handsontable-pro/dist/handsontable.full.css"></style>\n';

    await withProject({ 'a.vue': vue }, async(dir) => {
      const { report } = await run({ cwd: dir, from: '6.2', allowDirty: true });

      assert.ok(report.entries.some(entry => entry.line === 2
        && /handsontable-pro\/dist\/handsontable\.full\.css.* handsontable\/dist/s.test(entry.message)),
      JSON.stringify(report.entries));
    });
  });
});
