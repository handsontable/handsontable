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
  const dir = await mkdtemp(join(tmpdir(), 'codemod-migration-below-14-'));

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

/**
 * What a run left to the user under a rule of 11.0 to 14.0, as `[rule id, line]` in the order of the lines.
 *
 * @param {object} result The result of `run()`.
 * @param {string} file The file.
 * @returns {Array<[string, number|null]>} The entries.
 */
function below14(result, file) {
  return result.report.entries
    .filter(entry => entry.file === file && entry.severity !== 'changed' && /^1[1-4]\./.test(entry.ruleId))
    .map(entry => [entry.ruleId, entry.line ?? null])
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

const REACT = {
  'package.json': packageOf({ '@handsontable/react': '^10.0.0', handsontable: '^10.0.0', hyperformula: '^1.2.0' }),
  'src/Grid.tsx': `import { HotTable } from '@handsontable/react';
import Handsontable from 'handsontable/base';

const comments: Handsontable.comments.Settings = { displayDelay: 100 };

export const Grid = () => (
  <HotTable
    comments={comments}
    afterChange={(changes, source) => {
      if (source === 'spliceRow') {
        console.log(changes);
      }
    }}
  />
);
`,
};

const VUE = {
  'package.json': packageOf({ '@handsontable/vue3': '^11.1.0', handsontable: '^11.1.0', vue: '^3.2.0' }),
  'src/Grid.vue': `<template>
  <hot-table ref="grid" :settings="settings" />
</template>

<script>
import { HotTable } from '@handsontable/vue3';

export default {
  components: { HotTable },
  data() {
    return { settings: { afterDocumentKeyDown: () => this.save() } };
  },
  methods: {
    replace(rows) {
      this.$refs.grid.hotInstance.updateSettings({ data: rows });
    },
    table() {
      return this.$refs.grid.hotInstance.view.wt.wtTable;
    },
  },
};
</script>
`,
};

const PLAIN = {
  'package.json': packageOf({ handsontable: '^12.4.0' }),
  'src/grid.js': `import Handsontable from 'handsontable';

const hot = new Handsontable(document.body, {
  beforeAutofillInsidePopulate: () => {},
});

hot.alter('insert_row');
hot.alter('insert_col', 2, 1);
hot.alter('remove_row', 1);
export const add = index => hot.alter('insert_row', index);
export const first = hot.columnIndexMapper.getFirstNotHiddenIndex(0, 1, true, 1);
hot.populateFromArray(0, 0, [['a']], 1, 1, 'fill', 'overwrite', 'down', []);
`,
};

const ANGULAR = {
  'package.json': packageOf({ '@handsontable/angular': '^13.1.0', handsontable: '^13.1.0' }),
  'src/menu.ts': `import Handsontable from 'handsontable';
import { Filters } from 'handsontable/plugins/filters/index.d.ts';

export function open(hot: Handsontable, event: MouseEvent, filters: Filters) {
  hot.getPlugin('contextMenu').open({ pageX: event.pageX, pageY: event.pageY });

  return filters;
}
`,
};

describe('a project below 14.0 runs through to the current release', () => {
  it('selects every migration from 10.0, 11.1, 12.4, and 13.1', async() => {
    const versionsFrom = async from => (await resolvePlan({ cwd: tmpdir(), from })).selected.map(item => item.version);
    const all = ['11.0.0', '12.0.0', '13.0.0', '14.0.0', '15.0.0', '16.0.0', '16.1.0', '17.0.0', '18.0.0', '18.1.0',
      '19.0.0'];

    for (const [from, skipped] of [['10', 0], ['10.0', 0], ['11', 1], ['11.1', 1], ['12.4', 2], ['13.1', 3]]) {
      assert.deepEqual(await versionsFrom(from), all.slice(skipped), from);
    }
  });

  it('refuses a project on 9.0 and names only the guide of the step with no manifest', async() => {
    await withProject(PLAIN, async(dir) => {
      const { exitCode, error } = await run({ cwd: dir, from: '9.0', allowDirty: true });

      assert.equal(exitCode, 2);
      assert.deepEqual(error.match(/migration-from-[\d.]+-to-[\d.]+\d/g), ['migration-from-9.0-to-10.0']);
    });
  });

  it('migrates a React project on 10.0', async() => {
    await migrateTwice(REACT, '10.0', async(first, read) => {
      assert.deepEqual(below14(first, 'src/Grid.tsx'), [
        ['11.0.0/ns-option-settings', 4],
        ['11.0.0/change-source-splice', 10],
      ]);
      assert.deepEqual(below14(first, 'package.json'), [['11.0.0/dependency-register-modules', null]]);

      const formulas = first.report.entries.filter(entry => /hyperformula/i.test(entry.ruleId)
        && entry.file === 'package.json');

      assert.deepEqual(formulas.map(entry => entry.ruleId), ['15.0.0/dependency-hyperformula']);
      assert.match(formulas[0].message, /migration-from-1\.x-to-2\.0/);
      assert.deepEqual(JSON.parse(await read('package.json')).dependencies, {
        '@handsontable/react': '^16.1.0', handsontable: '^19.0.0', hyperformula: '^1.2.0',
      });
    });
  });

  it('gives the HyperFormula text of 12.0 to a run that stops below 15.0', async() => {
    await withProject(REACT, async(dir) => {
      const { report } = await run({ cwd: dir, from: '10.0', to: '14.0', allowDirty: true });
      const formulas = report.entries.filter(entry => /hyperformula/.test(entry.ruleId));

      assert.deepEqual(formulas.map(entry => entry.ruleId), ['12.0.0/dependency-hyperformula']);
      assert.match(formulas[0].message, /raise it to \^2\.0\.0/);
    });
  });

  it('does not ask for the modules when a file of the project registers all of them', async() => {
    const files = {
      ...REACT,
      'src/main.js': 'import { registerAllModules } from \'handsontable/registry\';\n\nregisterAllModules();\n',
    };

    await withProject(files, async(dir) => {
      const result = await run({ cwd: dir, from: '10.0', allowDirty: true });

      assert.deepEqual(below14(result, 'package.json'), []);
    });
  });

  it('migrates a Vue project on 11.1', async() => {
    await migrateTwice(VUE, '11.1', async(first, read) => {
      assert.deepEqual(below14(first, 'src/Grid.vue'), [
        ['12.0.0/after-document-key-down', 11],
        ['12.0.0/update-settings-data', 15],
        ['12.0.0/view-wt', 18],
      ]);
      assert.deepEqual(JSON.parse(await read('package.json')).dependencies, {
        '@handsontable/vue3': '^19.0.0', handsontable: '^19.0.0', vue: '^3.2.0',
      });
    });
  });

  it('migrates a JavaScript project on 12.4 with the three rewrites', async() => {
    await migrateTwice(PLAIN, '12.4', async(first, read) => {
      assert.deepEqual(below14(first, 'src/grid.js'), [
        ['13.0.0/before-autofill-inside-populate', 4],
        ['13.0.0/alter-insert-actions', 10],
      ]);

      const code = (await read('src/grid.js')).split('\n').filter(line => !line.trim().startsWith('//'));

      assert.deepEqual(code.slice(6, 12), [
        'hot.alter(\'insert_row_below\');',
        'hot.alter(\'insert_col_start\', 2, 1);',
        'hot.alter(\'remove_row\', 1);',
        'export const add = index => hot.alter(\'insert_row\', index);',
        'export const first = hot.columnIndexMapper.getNearestNotHiddenIndex(0, 1, true);',
        'hot.populateFromArray(0, 0, [[\'a\']], 1, 1, \'fill\', \'overwrite\');',
      ]);
    });
  });

  it('migrates an Angular project on 13.1', async() => {
    await migrateTwice(ANGULAR, '13.1', async(first, read) => {
      assert.deepEqual(below14(first, 'src/menu.ts'), [
        ['14.0.0/type-definition-paths', 2],
        ['14.0.0/menu-open-position', 5],
      ]);
      assert.deepEqual(JSON.parse(await read('package.json')).dependencies, {
        '@handsontable/angular': '^16.1.0', handsontable: '^19.0.0',
      });
    });
  });
});
