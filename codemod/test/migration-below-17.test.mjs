import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { resolvePlan, run } from '../src/runner.mjs';
import { loadReleasedManifests } from './helpers/manifests.mjs';

/**
 * Run a callback with a directory that holds the given files, and remove it afterwards.
 *
 * @param {Record<string, string>} files File contents by relative path.
 * @param {(dir: string) => Promise<void>} callback Test body.
 * @returns {Promise<void>}
 */
async function withProject(files, callback) {
  const dir = await mkdtemp(join(tmpdir(), 'codemod-migration-below-17-'));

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
 * The text of a `package.json` with the given dependencies.
 *
 * @param {Record<string, string>} dependencies The dependencies.
 * @returns {string} The text.
 */
const packageOf = dependencies => `${JSON.stringify({ dependencies }, null, 2)}\n`;

const REACT = {
  'package.json': packageOf({
    '@handsontable/react': '^14.6.0', handsontable: '^14.6.0', hyperformula: '^2.6.2', react: '^18.0.0',
  }),
  'src/Grid.jsx': `import Pikaday from 'pikaday';
import { HotTable, HotColumn, BaseEditorComponent } from '@handsontable/react';
import 'handsontable/dist/handsontable.full.min.css';

class StarEditor extends BaseEditorComponent {
  open() {
    this.picker = new Pikaday();
  }
}

export const Grid = ({ options, stars, Stars }) => (
  <HotTable settings={options}>
    <HotColumn data="rate" renderer={stars} />
    <HotColumn data="score">
      <Stars hot-renderer />
      <StarEditor hot-editor />
    </HotColumn>
  </HotTable>
);
`,
};

const ANGULAR = {
  'package.json': packageOf({ '@handsontable/angular': '^15.3.0', handsontable: '^15.3.0' }),
  'src/grid.component.ts': `import { Component } from '@angular/core';
import { HotTableRegisterer } from '@handsontable/angular';
import Handsontable from 'handsontable';

@Component({
  selector: 'app-grid',
  template: \`
    <hot-table hotId="grid" [data]="rows" [settings]="settings">
      <hot-column *ngFor="let column of columns" [data]="column.data"></hot-column>
    </hot-table>
  \`,
})
export class GridComponent {
  private registerer = new HotTableRegisterer();

  settings: Handsontable.GridSettings = {
    modifyData(row) {
      console.log(row);
    },
  };
}
`,
  'src/grid.css': `#grid > .ht_master {
  overflow: hidden;
}

.ht-theme-main {
  --ht-icon-active-button-border-color: #123456;
}
`,
};

const VUE = {
  'package.json': packageOf({ '@handsontable/vue': '^16.0.0', handsontable: '^16.0.0', vue: '^2.7.0' }),
  'src/Grid.vue': `<template>
  <hot-table :settings="settings" />
</template>

<script>
import { HotTable } from '@handsontable/vue';
import 'handsontable/dist/handsontable.full.css';

export default {
  components: { HotTable },
  data() {
    return { settings: { persistentState: true, manualColumnResize: true } };
  },
};
</script>
`,
};

/**
 * What a run left to the user under a rule of 15.0, 16.0, or 16.1, as `[rule id, line]` in the order of the lines.
 *
 * @param {object} result The result of `run()`.
 * @param {string} file The file.
 * @returns {Array<[string, number|undefined]>} The entries.
 */
function below17(result, file) {
  return result.report.entries
    .filter(entry => entry.file === file && entry.severity !== 'changed' && /^1(?:5|6)\./.test(entry.ruleId))
    .map(entry => [entry.ruleId, entry.line])
    .sort((a, b) => (a[1] ?? 0) - (b[1] ?? 0) || (a[0] < b[0] ? -1 : 1));
}

/**
 * Run a project twice from a version to the current release. The second run must change no file.
 *
 * @param {Record<string, string>} files The project.
 * @param {string} from The version it is on.
 * @param {(first: object, read: (name: string) => Promise<string>) => Promise<void>} check The assertions on the
 * first run.
 * @returns {Promise<void>}
 */
async function migrateTwice(files, from, check) {
  await withProject(files, async(dir) => {
    const read = name => readFile(join(dir, name), 'utf8');
    const first = await run({ cwd: dir, from, allowDirty: true });

    assert.equal(first.exitCode, 0);
    assert.deepEqual(first.report.notes, []);
    await check(first, read);

    const written = await Promise.all(Object.keys(files).map(read));
    const second = await run({ cwd: dir, from, allowDirty: true });

    assert.equal(second.exitCode, 0);
    assert.deepEqual(await Promise.all(Object.keys(files).map(read)), written);
  });
}

describe('a project below 17.0 runs through to the current release', () => {
  it('selects every migration from 14.6, from 15.3, and from 16.0', async() => {
    const versionsFrom = async from => (await resolvePlan({ cwd: tmpdir(), from })).selected.map(item => item.version);
    const all = ['15.0.0', '16.0.0', '16.1.0', '17.0.0', '18.0.0', '18.1.0', '19.0.0'];

    for (const [from, skipped] of [['14', 0], ['14.0', 0], ['14.6', 0], ['15', 1], ['15.3', 1], ['16.0', 2]]) {
      assert.deepEqual(await versionsFrom(from), all.slice(skipped), from);
    }
  });

  it('migrates a React project on 14.6', async() => {
    await migrateTwice(REACT, '14.6', async(first, read) => {
      assert.deepEqual(below17(first, 'src/Grid.jsx'), [
        ['15.0.0/legacy-wrapper-imports', 2],
        ['16.1.0/legacy-stylesheet', 3],
        ['15.0.0/react-editor-components', 5],
        ['15.0.0/react-settings-prop', 12],
        ['15.0.0/react-renderer-editor-props', 13],
        ['15.0.0/react-renderer-components', 15],
        ['15.0.0/react-editor-components', 16],
      ]);
      assert.deepEqual(below17(first, 'package.json').map(([id]) => id), [
        '15.0.0/dependencies', '15.0.0/dependency-hyperformula', '15.0.0/dependency-pikaday',
      ]);

      // The last release of the old wrapper line the tool knows, and the current release of the core.
      assert.deepEqual(JSON.parse(await read('package.json')).dependencies, {
        '@handsontable/react': '^16.1.0', handsontable: '^19.0.0', hyperformula: '^2.6.2', react: '^18.0.0',
      });
    });
  });

  it('migrates an Angular project on 15.3 and renames the theme variable', async() => {
    await migrateTwice(ANGULAR, '15.3', async(first, read) => {
      assert.deepEqual(below17(first, 'src/grid.component.ts'), [
        ['16.0.0/legacy-wrapper-imports', 2],
        ['16.0.0/angular-component-inputs', 8],
        ['16.0.0/angular-component-inputs', 9],
        ['16.0.0/angular-table-registerer', 14],
        ['16.0.0/modify-data-visual-row', 17],
      ]);
      assert.deepEqual(below17(first, 'src/grid.css'), [['16.0.0/container-selectors', 1]]);
      assert.match(await read('src/grid.css'), /--ht-icon-button-active-border-color: #123456;/);
      assert.doesNotMatch(await read('src/grid.css'), /active-button/);
      assert.deepEqual(JSON.parse(await read('package.json')).dependencies, {
        '@handsontable/angular': '^16.1.0', handsontable: '^19.0.0',
      });
    });
  });

  it('migrates a Vue 2 project on 16.0', async() => {
    await migrateTwice(VUE, '16.0', async(first) => {
      assert.deepEqual(below17(first, 'src/Grid.vue'), [
        ['16.1.0/legacy-wrapper-imports', 6],
        ['16.1.0/legacy-stylesheet', 7],
        ['16.1.0/persistent-state', 12],
      ]);
      assert.deepEqual(below17(first, 'package.json').map(([id]) => id), ['16.1.0/dependencies']);
    });
  });

  it('looks for the same code in 16.1 and in 17.0, because a run that goes on would hide a difference', async() => {
    const manifests = await loadReleasedManifests();
    const matchOf = (version, slug) => manifests
      .find(manifest => manifest.version === version).rules
      .find(rule => rule.id === `${version}/${slug}`).match;

    for (const slug of ['legacy-stylesheet', 'persistent-state', 'persistent-state-template']) {
      assert.deepEqual(matchOf('16.1.0', slug), matchOf('17.0.0', slug), slug);
    }
  });

  it('reports editor={false} on <HotTable> once, with the text of 19.0 only when the run gets there', async() => {
    const files = {
      'src/Grid.jsx': `import { HotTable, HotColumn } from '@handsontable/react';

export const Grid = () => (
  <HotTable data={[]} editor={false}>
    <HotColumn data="score" editor={false} />
  </HotTable>
);
`,
    };
    const entriesOf = async(to) => {
      let entries = null;

      await withProject(files, async(dir) => {
        const { report } = await run({ cwd: dir, from: '14.6', to, allowDirty: true });

        entries = report.entries.filter(entry => /editor-(?:false|props)$/.test(entry.ruleId));
      });

      return entries.map(({ ruleId, line, message }) => [ruleId, line, message.split('.')[0]]);
    };

    assert.deepEqual(await entriesOf('18.1'), [
      ['15.0.0/react-table-editor-false', 4,
        'Keep editor={false} as it is, and set it on each <HotColumn> too if you stay below 19'],
    ]);
    assert.deepEqual(await entriesOf('19.0'), [
      ['15.0.0/react-table-editor-false', 4, 'Check the columns this editor setting reaches'],
      ['19.0.0/editor-false', 5, 'Check the columns this editor setting reaches'],
    ]);
  });

  it('keeps the text of the wrapper that a file imports when the run goes on to 17.0', async() => {
    for (const [name, from, replacement] of [
      ['@handsontable/react', '14.6', /@handsontable\/react-wrapper\. /],
      ['@handsontable/angular', '15.3', /@handsontable\/angular-wrapper, which needs Angular 16/],
      ['@handsontable/vue', '16.0', /@handsontable\/vue3, which needs Vue 3/],
    ]) {
      await withProject({ 'grid.js': `import * as wrapper from '${name}';\n\nexport { wrapper };\n` }, async(dir) => {
        const { report } = await run({ cwd: dir, from, allowDirty: true });
        const imports = report.entries.filter(entry => entry.ruleId.endsWith('/legacy-wrapper-imports'));

        assert.equal(imports.length, 1, name);
        assert.match(imports[0].message, replacement);
      });
    }
  });

  it('says that the old Angular wrapper blocks the install next to Handsontable 17.0 or later', async() => {
    for (const from of ['14.6', '15.3', '16.0', '16.1']) {
      const files = {
        'package.json': packageOf({ '@handsontable/angular': '^14.0.0 || ^15.0.0 || ^16.0.0', handsontable: '>=14' }),
      };

      await withProject(files, async(dir) => {
        const { report } = await run({ cwd: dir, from, allowDirty: true });
        const replaced = report.entries.filter(entry => /^@handsontable\/angular (?:has|was)/.test(entry.message));

        assert.equal(replaced.length, 1, from);
        assert.match(replaced[0].message, /16\.2, accepts only handsontable 16\.x/, from);
      });
    }
  });

  it('says what 16.1 deprecates when the run stops there, and what 17.0 removed when it goes on', async() => {
    const stylesheetOf = async(to) => {
      let message = null;

      await withProject(VUE, async(dir) => {
        const { report } = await run({ cwd: dir, from: '16.0', to, allowDirty: true });

        message = report.entries.find(entry => entry.ruleId === '16.1.0/legacy-stylesheet').message;
      });

      return message;
    };

    assert.match(await stylesheetOf('16.1'), /themeName: 'ht-theme-classic'/);
    assert.match(await stylesheetOf('17.0'), /Handsontable 17\.0 removed/);
  });
});
