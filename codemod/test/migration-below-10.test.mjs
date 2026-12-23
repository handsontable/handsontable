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
  const dir = await mkdtemp(join(tmpdir(), 'codemod-migration-below-10-'));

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
 * What a run left to the user under a rule of 8.0 to 10.0, as `[rule id, line]` in the order of the lines.
 *
 * @param {object} result The result of `run()`.
 * @param {string} file The file.
 * @returns {Array<[string, number|null]>} The entries.
 */
function below10(result, file) {
  return result.report.entries
    .filter(entry => entry.file === file && entry.severity !== 'changed' && /^(?:8|9|10)\./.test(entry.ruleId))
    .map(entry => [entry.ruleId, entry.line ?? null])
    .sort((a, b) => (a[1] ?? 0) - (b[1] ?? 0) || (a[0] < b[0] ? -1 : 1));
}

/**
 * Run a project twice from a version to the current release. No package may count as below `--from`, and the second
 * run must change no file.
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
    assert.deepEqual(first.report.entries.filter(entry => entry.ruleId === 'below-from'), []);
    await check(first, read);

    const written = await Promise.all(Object.keys(files).map(read));
    const second = await run({ cwd: dir, from, allowDirty: true });

    assert.equal(second.exitCode, 0);
    assert.deepEqual(await Promise.all(Object.keys(files).map(read)), written);
  });
}

const PLAIN = {
  'package.json': packageOf({ handsontable: '^7.0.0' }),
  'src/grid.js': `import Handsontable from 'handsontable';

const hot = new Handsontable(document.body, {
  data,
  formulas: true,
  observeChanges: true,
  modifyRow: row => row + 1,
  afterLoadData(initialLoad) {
    console.log(initialLoad);
  },
  afterRender() {
    console.log('rendered');
  },
});

hot.getPlugin('manualRowMove').moveRows([0], 3);
hot.getPlugin('formulas').recalculateFull();
hot.getSourceData()[0][0] = '=POW(2, 3)';
`,
};

const REACT = {
  'package.json': packageOf({ '@handsontable/react': '^3.1.3', handsontable: '^7.4.2' }),
  'src/Grid.tsx': `import { HotTable } from '@handsontable/react';

export const Grid = () => (
  <HotTable
    data={rows}
    headerTooltips
    afterColumnResize={(column, size) => save(column, size)}
    beforeOnCellMouseDown={(event, coords, TD, controller) => {
      controller.cells = true;
    }}
  />
);
`,
};

const ANGULAR = {
  'package.json': packageOf({ '@handsontable/angular': '^6.0.0', handsontable: '^8.4.0', hyperformula: '^0.6.2' }),
  'src/fill.ts': `import Handsontable from 'handsontable';

export function listen(hot: Handsontable) {
  hot.addHook('beforeAutofill', (start, end, data) => check(start, end, data));
  hot.addHook('beforeRender', () => check());
}
`,
};

const VUE = {
  'package.json': packageOf({ '@handsontable/vue': '^9.0.0', handsontable: '^9.0.2' }),
  'src/Grid.vue': `<template>
  <hot-table :data="rows" :after-render="save" />
</template>

<script>
import { HotTable } from '@handsontable/vue';

export default { components: { HotTable } };
</script>
`,
};

describe('a project below 10.0 runs through to the current release', () => {
  it('selects every migration from 7.0, 7.4, 8.4, and 9.0', async() => {
    const versionsFrom = async from => (await resolvePlan({ cwd: tmpdir(), from })).selected.map(item => item.version);
    const all = ['8.0.0', '9.0.0', '10.0.0', '11.0.0', '12.0.0', '13.0.0', '14.0.0', '15.0.0', '16.0.0', '16.1.0',
      '17.0.0', '18.0.0', '18.1.0', '19.0.0'];

    for (const [from, skipped] of [['7', 0], ['7.0', 0], ['7.4', 0], ['8', 1], ['8.4', 1], ['9.0', 2], ['10.0', 3]]) {
      assert.deepEqual(await versionsFrom(from), all.slice(skipped), from);
    }
  });

  it('refuses a project on 6.2 and names only the guide of the step with no manifest', async() => {
    await withProject(PLAIN, async(dir) => {
      const { exitCode, error } = await run({ cwd: dir, from: '6.2', allowDirty: true });

      assert.equal(exitCode, 2);
      assert.deepEqual(error.match(/migration-from-[\d.]+-to-[\d.]+\d/g), ['migration-from-6.2-to-7.0']);
    });
  });

  it('migrates a JavaScript project on 7.0', async() => {
    await migrateTwice(PLAIN, '7.0', async(first, read) => {
      assert.deepEqual(below10(first, 'src/grid.js'), [
        ['9.0.0/formulas-without-engine', 5],
        ['9.0.0/observe-changes', 6],
        ['8.0.0/modify-index-hooks', 7],
        ['8.0.0/load-data-hook', 8],
        ['10.0.0/render-hooks', 11],
        ['8.0.0/move-methods', 16],
        ['9.0.0/formulas-methods', 17],
        ['8.0.0/source-data-write', 18],
        ['9.0.0/formula-function-names', 18],
      ]);
      assert.deepEqual(below10(first, 'package.json'), [['9.0.0/dependency-hyperformula-missing', null]]);
      assert.deepEqual(JSON.parse(await read('package.json')).dependencies, { handsontable: '^19.0.0' });
    });
  });

  it('migrates a React project on 7.4, whose wrapper has a version number of its own', async() => {
    await migrateTwice(REACT, '7.4', async(first, read) => {
      assert.deepEqual(below10(first, 'src/Grid.tsx'), [
        ['9.0.0/header-tooltips', 6],
        ['8.0.0/resize-hooks', 7],
        ['10.0.0/cell-mouse-hooks', 8],
      ]);
      assert.deepEqual(JSON.parse(await read('package.json')).dependencies, {
        '@handsontable/react': '^16.1.0', handsontable: '^19.0.0',
      });
    });
  });

  it('migrates an Angular project on 8.4, and names every HyperFormula guide its range needs', async() => {
    await migrateTwice(ANGULAR, '8.4', async(first, read) => {
      assert.deepEqual(below10(first, 'src/fill.ts'), [
        ['9.0.0/autofill-hooks', 4],
        ['10.0.0/render-hooks', 5],
      ]);

      const formulas = first.report.entries.filter(entry => /dependency-hyperformula$/.test(entry.ruleId));

      assert.deepEqual(formulas.map(entry => entry.ruleId), ['15.0.0/dependency-hyperformula']);

      for (const guide of ['migration-from-0.6-to-1.0', 'migration-from-1.x-to-2.0', 'migration-from-2.x-to-3.0']) {
        assert.ok(formulas[0].message.includes(guide), guide);
      }

      assert.deepEqual(JSON.parse(await read('package.json')).dependencies, {
        '@handsontable/angular': '^16.1.0', handsontable: '^19.0.0', hyperformula: '^0.6.2',
      });
    });
  });

  it('migrates a Vue project on 9.0', async() => {
    await migrateTwice(VUE, '9.0', async(first, read) => {
      assert.deepEqual(below10(first, 'src/Grid.vue'), [['10.0.0/render-hooks-template', 2]]);
      assert.deepEqual(JSON.parse(await read('package.json')).dependencies, {
        '@handsontable/vue': '^16.1.0', handsontable: '^19.0.0',
      });
    });
  });

  it('gives the HyperFormula text of 10.0 to a run that stops there', async() => {
    await withProject(ANGULAR, async(dir) => {
      const { report } = await run({ cwd: dir, from: '8.4', to: '10.0', allowDirty: true });
      const formulas = report.entries.filter(entry => /hyperformula/.test(entry.ruleId));

      assert.deepEqual(formulas.map(entry => entry.ruleId), ['10.0.0/dependency-hyperformula']);
      assert.match(formulas[0].message, /raise it to \^1\.1\.0/);
    });
  });

  it('points at the range of the root when a workspace package needs HyperFormula', async() => {
    await withProject({
      'package.json': packageOf({ hyperformula: '^0.6.2' }),
      'packages/a/package.json': packageOf({ handsontable: '^8.4.0' }),
      'packages/a/grid.js': 'import Handsontable from \'handsontable\';\n\nnew Handsontable(el, { formulas: true });\n',
    }, async(dir) => {
      const { report } = await run({ cwd: dir, from: '8.4', to: '9.0', allowDirty: true });
      const entries = report.entries.filter(entry => entry.ruleId === '9.0.0/dependency-hyperformula-missing');

      assert.equal(entries.length, 1);
      assert.match(entries[0].message, /^Check the hyperformula range \^0\.6\.2 in package\.json\./);
    });
  });
});
