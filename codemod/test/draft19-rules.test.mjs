import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { VERSIONS_DIR, buildPlan, loadManifests } from '../src/manifest.mjs';
import { COMMON_NAME_PRECHECK } from '../src/adapters/css.mjs';
import { transformFile } from '../src/runner.mjs';
import { inPlainProject, migrate } from './helpers/plain-project.mjs';

const manifests = await loadManifests(VERSIONS_DIR);
const TODO = 'TODO(handsontable-codemod';
const HOT = 'import Handsontable from \'handsontable\';\n';

/**
 * Run the rules with the given ids over a text three times, each run on the output of the one before.
 *
 * @param {string} filePath File name.
 * @param {string} source Starting text.
 * @param {string[]} only Rule ids.
 * @param {{reportOnly?: boolean}} [options] `reportOnly` runs the rules as if every one said `safe: false`.
 * @returns {Promise<Array<{output: string, changed: boolean, entries: object[]}>>} The three results.
 */
async function runs(filePath, source, only, { reportOnly = false } = {}) {
  const plan = buildPlan(reportOnly
    ? manifests.map(manifest => ({ ...manifest, rules: manifest.rules.map(rule => ({ ...rule, safe: false })) }))
    : manifests, only);
  const results = [];
  let text = source;

  for (let run = 0; run < 3; run += 1) {
    const result = await transformFile({ filePath, source: text, plan });

    results.push(result);
    text = result.output;
  }

  return results;
}

/**
 * The entries of one rule, as `severity:line` texts.
 *
 * @param {{entries: object[]}} result A run result.
 * @param {string} ruleId Rule id.
 * @returns {string[]} The entries.
 */
function lines(result, ruleId) {
  return result.entries.filter(entry => entry.ruleId === ruleId).map(entry => `${entry.severity}:${entry.line}`);
}

/**
 * Assert that runs 2 and 3 change nothing and report what run 1 reported for a rule.
 *
 * @param {Array<{changed: boolean, entries: object[]}>} results The three runs.
 * @param {string} ruleId Rule id.
 * @returns {void}
 */
function assertStable(results, ruleId) {
  assert.equal(results[1].changed, false, 'run 2 changed the file');
  assert.equal(results[2].changed, false, 'run 3 changed the file');
  const standing = result => lines(result, ruleId).filter(item => !item.startsWith('changed')).length;

  // A TODO that run 1 adds moves the lines below it, so the runs are compared by how many entries they report.
  assert.equal(standing(results[1]), standing(results[0]), 'run 2 reports another number of entries');
  assert.equal(standing(results[2]), standing(results[0]), 'run 3 reports another number of entries');
}

describe('export columnHeaders passed from a variable', () => {
  const RULES = ['18.0.0/export-column-headers', '19.0.0/export-column-headers'];
  const base = `${HOT}export function save(hot: Handsontable) {
  const plugin = hot.getPlugin('exportFile');
  const base = { filename: 'trades', columnHeaders: true };

  plugin.downloadFile('csv', base);
}
`;

  for (const ruleId of RULES) {
    it(`${ruleId} reports the call that passes a same-file const object, and names the variable`, async() => {
      const results = await runs('a.ts', base, [ruleId]);
      const entry = results[0].entries.find(item => item.ruleId === ruleId);

      assert.equal(entry.severity, 'manual');
      assert.equal(entry.line, 6);
      assert.match(entry.message, /`base`/);
      assert.match(entry.message, /columnHeaders/);
      assert.ok(results[0].output.split('\n').findIndex(row => row.includes(`${TODO} ${ruleId})`))
        === results[0].output.split('\n').findIndex(row => row.includes('plugin.downloadFile')) - 1,
      'the TODO stands right above the call');
      assertStable(results, ruleId);
    });
  }

  it('reports a member read of a const object and a let object the same way, and a spread-free object only', async() => {
    const source = `${HOT}const opts = { csv: { columnHeaders: true } };
const hot = new Handsontable(document.body, { exportFile: true });

hot.getPlugin('exportFile').exportAsString('csv', opts.csv);
`;
    const [first] = await runs('a.js', source, ['19.0.0/export-column-headers']);

    assert.deepEqual(lines(first, '19.0.0/export-column-headers'), ['manual:5']);
  });

  it('is silent for an object that does not set the key, an unresolved argument, and another receiver', async() => {
    const source = `${HOT}import { settings } from './settings';
const plain = { filename: 'trades' };
const chart = { downloadFile(kind, options) {} };
const base = { columnHeaders: true };

export function save(hot, other) {
  const plugin = hot.getPlugin('exportFile');

  plugin.downloadFile('csv', plain);
  plugin.downloadFile('csv', settings);
  plugin.downloadFile('csv', other);
  chart.downloadFile('png', base);
}
`;
    const [first] = await runs('a.js', source, ['19.0.0/export-column-headers']);

    assert.deepEqual(lines(first, '19.0.0/export-column-headers'), []);
  });

  it('keeps renaming an inline object, and spelling the plugin key with a capital letter', async() => {
    const source = `${HOT}export function save() {
  const hot = new Handsontable(document.body, {});
  hot.getPlugin('exportFile').exportAsBlob('csv', { columnHeaders: false });
  hot.getPlugin('ExportFile').exportAsBlob('csv', { columnHeaders: false });
  hot.getPlugin('ExportFile').downloadFile('csv', { filename: 'a', columnHeaders: true });
}
`;
    const [first] = await runs('a.js', source, ['19.0.0/export-column-headers']);

    assert.deepEqual(lines(first, '19.0.0/export-column-headers'), ['changed:4', 'changed:5', 'changed:6']);
    assert.equal(first.output.match(/colHeaders/g).length, 3);
    assert.doesNotMatch(first.output, /columnHeaders/);
  });
});

describe('19.0.0/resize-state-methods on a call it keeps', () => {
  const RULE = '19.0.0/resize-state-methods';

  it('names the method in the TODO and in the entry, for a plugin the file cannot confirm', async() => {
    const source = `${HOT}const pluginName = 'manualRowResize';
export function save() {
  const hot = new Handsontable(document.body, {});
  hot.getPlugin(pluginName).saveManualRowHeights();
  hot.getPlugin('manualColumnResize').loadManualColumnWidths();
}
`;
    const results = await runs('a.js', source, [RULE]);
    const [entry] = results[0].entries.filter(item => item.ruleId === RULE);
    const todos = results[0].output.split('\n').filter(row => row.includes(TODO));

    assert.deepEqual(lines(results[0], RULE), ['manual:5', 'changed:6']);
    assert.match(entry.message, /^Replace saveManualRowHeights\(\) with your own store/);
    assert.equal(todos.length, 1);
    assert.ok(todos[0].includes(`${TODO} ${RULE}): Replace saveManualRowHeights() with your own store`));
    assertStable(results, RULE);
  });

  it('names the method for a result that is used and for a call with no braces', async() => {
    const source = `${HOT}export function save() {
  const hot = new Handsontable(document.body, {});
  const columns = hot.getPlugin('manualColumnResize');
  const widths = columns.loadManualColumnWidths();

  if (widths) columns.saveManualColumnWidths();
}
`;
    const [first] = await runs('a.js', source, [RULE]);
    const todos = first.output.split('\n').filter(row => row.includes(TODO));

    assert.equal(todos.length, 2);
    assert.match(todos[0], /Remove loadManualColumnWidths\(\) by hand/);
    assert.match(todos[1], /Remove saveManualColumnWidths\(\) by hand/);
  });
});

describe('a kept call that is the whole body of a statement without braces', () => {
  const RULE = '19.0.0/resize-state-methods';

  it('gets its TODO on the line above and keeps the statement on its own line, and stays stable', async() => {
    const source = `${HOT}export function save(ready) {
  const hot = new Handsontable(document.body, {});
  const columns = hot.getPlugin('manualColumnResize');

  if (ready) columns.saveManualColumnWidths();
}
`;
    const results = await runs('a.js', source, [RULE]);
    const rows = results[0].output.split('\n');
    const at = rows.findIndex(row => row.includes(`${TODO} ${RULE})`));

    assert.equal(rows[at - 1], '');
    assert.equal(rows[at + 1], '  if (ready) columns.saveManualColumnWidths();');
    assert.equal(rows[at + 2], '}');
    assert.equal(results[1].changed, false);
    assert.equal(results[2].changed, false);
  });
});

describe('the fields of the new detect forms', () => {
  it('check pluginRegistration, withoutPlugin, and precheck', async() => {
    const { validateDetectRule } = await import('../src/transforms/detect.mjs');
    const base = { id: 'x/r', kind: 'detect', files: ['js'], message: 'm', match: { pluginRegistration: 'Loading' } };

    assert.deepEqual(validateDetectRule(base), []);
    assert.deepEqual(validateDetectRule({ ...base,
      match: { pluginRegistration: 'Loading', withoutPlugin: 'Dialog' } }), []);
    assert.match(validateDetectRule({ ...base, match: { pluginRegistration: '' } })[0], /pluginRegistration must be/);
    assert.match(validateDetectRule({ ...base, match: { pluginRegistration: 'A', withoutPlugin: 1 } })[0],
      /withoutPlugin must be/);
    assert.match(validateDetectRule({ ...base, files: ['js', 'css'] })[0], /reads js only/);
    assert.deepEqual(validateDetectRule({ ...base, requires: 'none', precheck: 'key' }), []);
    assert.match(validateDetectRule({ ...base, precheck: 'key' })[0], /goes with "requires": "none"/);
    assert.match(validateDetectRule({ ...base, requires: 'none', precheck: '(' })[0], /not a valid regular expression/);
  });
});

describe('19.0.0/checked-menu-item-property reads menu items, not every object with a checked key', () => {
  const RULE = '19.0.0/checked-menu-item-property';

  it('reports the items of contextMenu and dropdownMenu in every form they take', async() => {
    const source = `${HOT}const grid = new Handsontable(el, {
  contextMenu: {
    items: {
      sync: { name: 'Sync', checked: true, callback() {} },
      plain: { checked: () => false },
      sub: { name: 'More', submenu: { items: { deep: { key: 'deep', checked: 'mixed' } } } },
    },
  },
  dropdownMenu: ['filter_by_value', { key: 'flag', name: 'Flag', checked: true }, { name: 'Other', checked: false }],
});
const detached = { name: 'Detached', callback() {}, checked: true };
`;
    const [first] = await runs('a.js', source, [RULE]);

    // Line 7 holds the submenu item too, and one entry per line is reported.
    assert.deepEqual(lines(first, RULE), ['review:5', 'review:6', 'review:7', 'review:10', 'review:12']);
  });

  it('reports a menu defined in JSX and in an items array', async() => {
    const source = `import { HotTable } from '@handsontable/react-wrapper';
export const A = () => (
  <HotTable
    data={[]}
    contextMenu={{ items: [{ name: 'Sync', checked: true }] }}
    dropdownMenu={['filter_by_value', { key: 'flag', name: 'Flag', checked: true }]}
  />
);
`;
    const [first] = await runs('a.tsx', source, [RULE]);

    assert.deepEqual(lines(first, RULE), ['review:5', 'review:6']);
  });

  it('is silent for a checked key of an object that is no menu item, in a file that has a menu', async() => {
    const source = `${HOT}export const editorState = { undo: false, checked: true };
export const item = { key: 'x', checked: true };
new Handsontable(el, {
  contextMenu: ['row_above', 'row_below'],
  columns: [{ type: 'checkbox', checked: true }],
  cells() { return { checked: true }; },
});
`;
    const [first] = await runs('a.js', source, [RULE]);

    assert.deepEqual(lines(first, RULE), []);
  });

  it('rejects the menu-item place for a rule that reads templates', async() => {
    const { validateDetectRule } = await import('../src/transforms/detect.mjs');
    const rule = {
      id: 'x/r',
      kind: 'detect',
      files: ['js', 'template'],
      message: 'm',
      match: { property: 'checked', in: 'menu-item' },
    };

    assert.match(validateDetectRule(rule)[0], /in "menu-item" reads js only/);
    assert.match(validateDetectRule({ ...rule, files: ['js'], match: { property: 'checked', in: 'menu' } })[0],
      /in must be "option-object" or "menu-item"/);
  });
});

describe('19.0.0/dropdown-strict-false in templates', () => {
  const RULE = '19.0.0/dropdown-strict-false';

  it('reports a bound strict=false attribute of a dropdown column in a Vue template', async() => {
    const source = `<template>
  <HotTable :settings="settings">
    <HotColumn data="side" type="dropdown" :source="['Buy', 'Sell']" :strict="false" />
    <HotColumn data="flag" type="dropdown" :source="['Buy']" :strict="true" />
    <HotColumn data="text" type="dropdown" :source="['Buy']" strict="false" />
  </HotTable>
</template>

<script setup lang="ts">
import { HotTable, HotColumn } from '@handsontable/vue3';
const settings = { licenseKey: 'k' };
</script>
`;
    const results = await runs('A.vue', source, [RULE]);

    assert.deepEqual(lines(results[0], RULE), ['review:3']);
    assertStable(results, RULE);
  });

  it('reports an Angular binding, and stays silent when the template has no dropdown', async() => {
    const page = type => `<!-- handsontable -->\n<hot-table [settings]="s">\n  <hot-column type="${type}" `
      + '[strict]="false"></hot-column>\n</hot-table>\n';
    const dropdown = page('dropdown');
    const none = page('text');

    assert.deepEqual(lines((await runs('a.html', dropdown, [RULE]))[0], RULE), ['review:3']);
    assert.deepEqual(lines((await runs('a.html', none, [RULE]))[0], RULE), []);
  });
});

describe('19.0.0/loading-without-dialog follows what the file imports, not the local names', () => {
  const RULE = '19.0.0/loading-without-dialog';
  const BASE = 'import Handsontable from \'handsontable/base\';\n';

  it('adds Dialog for a Loading plugin imported under another name, and reports it when the rule only reports', async() => {
    const source = `${BASE}import { registerPlugin, Loading as LoadingPlugin } from 'handsontable/plugins';
registerPlugin(LoadingPlugin);
new Handsontable(document.body, { loading: true });
`;
    const results = await runs('a.js', source, [RULE]);
    const reported = await runs('a.js', source, [RULE], { reportOnly: true });

    assert.deepEqual(lines(results[0], RULE), ['changed:3']);
    assert.match(results[0].output, /import \{ registerPlugin, Loading as LoadingPlugin, Dialog \}/);
    assert.match(results[0].output, /registerPlugin\(Dialog\);\nregisterPlugin\(LoadingPlugin\);/);
    assertStable(results, RULE);
    assert.deepEqual(lines(reported[0], RULE), ['manual:3']);
    assert.equal(reported[0].output.includes('registerPlugin(Dialog)'), false);
    assertStable(reported, RULE);
  });

  it('reports the plain name, a namespace import, a plugin entry point, and a renamed registerPlugin', async() => {
    const source = `${BASE}import { registerPlugin as register, Loading } from 'handsontable/plugins';
import * as plugins from 'handsontable/plugins';
import { Loading as Own } from 'handsontable/plugins/loading';
register(Loading);
plugins.registerPlugin(plugins.Loading);
register(Own);
`;
    const [first] = await runs('a.js', source, [RULE], { reportOnly: true });
    const [rewritten] = await runs('a.js', source, [RULE]);

    assert.deepEqual(lines(first, RULE), ['manual:5', 'manual:6', 'manual:7']);
    // One registration of Dialog covers the others: the file registers Dialog after the first edit.
    assert.deepEqual(lines(rewritten, RULE), ['changed:5']);
  });

  it('leaves a registration it cannot place, and one in a file that imports the full package without using it',
    async() => {
      const braceless = `${BASE}import { registerPlugin, Loading } from 'handsontable/plugins';
if (window.useLoading) registerPlugin(Loading);
`;
      const unused = `import Handsontable from 'handsontable';
import { registerPlugin, Loading } from 'handsontable/plugins';
registerPlugin(Loading);
`;
      const taken = `import { Dialog } from '@mui/material';
${BASE}import { registerPlugin, Loading } from 'handsontable/plugins';
registerPlugin(Loading);
`;

      for (const [source, expected] of [[braceless, ['manual:3']], [unused, ['manual:3']], [taken, ['manual:4']]]) {
        const results = await runs('a.js', source, [RULE]);

        assert.equal(results[0].output.includes('registerPlugin(Dialog)'), false, source);
        assert.deepEqual(lines(results[0], RULE), expected, source);
        assertStable(results, RULE);
      }
    });

  it('reports nothing in a file that registers every plugin: registerAllPlugins(), registerAllModules(), the full '
    + 'package in use', async() => {
    const sources = {
      all: `${BASE}import { registerAllPlugins, registerPlugin, Loading } from 'handsontable/plugins';
registerAllPlugins();
registerPlugin(Loading);
`,
      modules: `${BASE}import { registerAllModules } from 'handsontable/registry';
import { registerPlugin, Loading } from 'handsontable/plugins';
registerPlugin(Loading);
registerAllModules();
`,
      member: `import * as ht from 'handsontable/registry';
import { registerPlugin, Loading } from 'handsontable/plugins';
registerPlugin(Loading);
ht.registerAllModules();
`,
      aliased: `import { registerAllModules as everything } from 'handsontable/registry';
import { registerPlugin, Loading } from 'handsontable/plugins';
everything();
registerPlugin(Loading);
`,
      full: `import Handsontable from 'handsontable';
import { registerPlugin, Loading } from 'handsontable/plugins';
registerPlugin(Loading);
new Handsontable(document.body, { loading: true });
`,
      sideEffect: 'import \'handsontable\';\nimport { registerPlugin, Loading } from \'handsontable/plugins\';\n'
        + 'registerPlugin(Loading);\n',
      required: 'const Handsontable = require(\'handsontable\');\n'
        + 'const { registerPlugin, Loading } = require(\'handsontable/plugins\');\nregisterPlugin(Loading);\n',
    };

    for (const [name, source] of Object.entries(sources)) {
      for (const reportOnly of [false, true]) {
        const results = await runs('a.js', source, [RULE], { reportOnly });

        assert.deepEqual(lines(results[0], RULE), [], `${name}, report only: ${reportOnly}`);
        assert.equal(results[0].output, source, `${name} stays as it was`);
      }
    }
  });

  it('still reports a registerAll function that is not the one of Handsontable, and a type-only import of the package',
    async() => {
      const sources = {
        local: `${BASE}import { registerPlugin, Loading } from 'handsontable/plugins';
function registerAllPlugins() {}
registerAllPlugins();
registerPlugin(Loading);
`,
        other: `${BASE}import { registerAllPlugins } from 'my-registry';
import { registerPlugin, Loading } from 'handsontable/plugins';
registerAllPlugins();
registerPlugin(Loading);
`,
        typeOnly: `import type Core from 'handsontable';
${BASE}import { registerPlugin, Loading } from 'handsontable/plugins';
registerPlugin(Loading);
export const grid: Core | null = null;
`,
      };

      for (const [name, source] of Object.entries(sources)) {
        const results = await runs(name === 'typeOnly' ? 'a.ts' : 'a.js', source, [RULE]);

        assert.equal(results[0].changed, true, name);
        assert.match(results[0].output, /registerPlugin\(Dialog\)/, name);
        assertStable(results, RULE);
      }
    });

  it('keeps every comment of a registration: one above it moves with the pair, any other reports and stays',
    async() => {
      const head = `${BASE}import { registerPlugin, Loading } from 'handsontable/plugins';\n\n`;
      const kept = {
        above: ['// the spinner\nregisterPlugin(Loading);\n',
          /\/\/ the spinner\nregisterPlugin\(Dialog\);\n\s*registerPlugin\(Loading\);/],
        inside: ['registerPlugin(/* which plugin */ Loading);\n',
          /registerPlugin\(Dialog\);\n\s*registerPlugin\(\/\* which plugin \*\/ Loading\);/],
      };
      const loose = {
        beforeSemicolon: 'registerPlugin(Loading) /* keep me */;\n',
        endOfLine: 'registerPlugin(Loading) // keep me\n',
        afterStatement: 'registerPlugin(Loading); // keep me\n',
        twoBlocks: 'registerPlugin(Loading); /* one */ /* two */\n',
        beforeCall: '/* one */ registerPlugin(Loading); // two\n',
        afterCallee: 'registerPlugin /* keep me */ (Loading);\n',
        beforeParen: 'registerPlugin(Loading /* keep me */);\n',
      };

      for (const [name, [body, expected]] of Object.entries(kept)) {
        const results = await runs('a.js', head + body, [RULE]);

        assert.match(results[0].output, expected, name);
        assert.equal(results[0].output.split('the spinner').length - 1, name === 'above' ? 1 : 0, name);
        assert.deepEqual(lines(results[0], RULE), [name === 'above' ? 'changed:5' : 'changed:4'], name);
        assertStable(results, RULE);
      }

      for (const [name, body] of Object.entries(loose)) {
        const results = await runs('a.js', head + body, [RULE]);
        const comment = /\/[*/] ?keep me|\/\* one \*\/|\/\* two \*\/|\/\/ two/.exec(body)[0];

        if (name === 'beforeParen') {
          // The comment is attached to the argument, which moves to the new call with it.
          assert.match(results[0].output, /registerPlugin\(Loading \/\* keep me \*\/\)/, name);
        } else if (name === 'afterCallee') {
          // The parser attaches the comment to the argument, so it moves with it and stays in the call.
          assert.match(results[0].output, /registerPlugin\(\/\* keep me \*\/ Loading\)/, name);
        } else {
          assert.equal(results[0].output.includes('registerPlugin(Dialog)'), false, name);
          assert.deepEqual(lines(results[0], RULE), ['manual:4'], name);
        }

        assert.equal(results[0].output.includes(comment.trim()), true, `${name}: the comment is still there`);
        assertStable(results, RULE);
      }
    });

  it('reports a registration taken with require(), and one with the plugin as the second argument', async() => {
    const IMPORT = 'import { registerPlugin, Loading } from \'handsontable/plugins\';\n';
    const sources = {
      destructured: 'const { registerPlugin, Loading } = require(\'handsontable/plugins\');\n'
        + 'registerPlugin(Loading);\n',
      renamed: 'const { registerPlugin: add, Loading: Spinner } = require(\'handsontable/plugins/loading\');\n'
        + 'add(Spinner);\n',
      namespace: 'const plugins = require(\'handsontable/plugins\');\nplugins.registerPlugin(plugins.Loading);\n',
      inline: 'const { registerPlugin } = require(\'handsontable/registry\');\n'
        + 'registerPlugin(require(\'handsontable/plugins\').Loading);\n',
      legacy: `${IMPORT}registerPlugin('loading', Loading);\n`,
      legacyOther: `${IMPORT}registerPlugin(Loading, 'loading');\n`,
    };

    for (const [name, source] of Object.entries(sources)) {
      const input = name === 'inline' ? `${BASE}${source}` : source;
      const results = await runs('a.js', input, [RULE]);

      assert.equal(results[0].output.includes('registerPlugin(Dialog)'), false, name);
      assert.equal(results[0].output.includes('Dialog }'), false, name);
      assert.deepEqual(lines(results[0], RULE).map(item => item.replace(/:\d+$/, '')), ['manual'], name);
      assertStable(results, RULE);
    }
  });

  it('counts a Dialog registered with require() or with two arguments as a registration of Dialog', async() => {
    const sources = [
      'const { registerPlugin, Loading, Dialog } = require(\'handsontable/plugins\');\nregisterPlugin(Dialog);\n'
        + 'registerPlugin(Loading);\n',
      'import { registerPlugin, Loading, Dialog } from \'handsontable/plugins\';\nregisterPlugin(\'dialog\', Dialog);\n'
        + 'registerPlugin(Loading);\n',
    ];

    for (const source of sources) {
      const results = await runs('a.js', `${BASE}${source}`, [RULE]);

      assert.deepEqual(lines(results[0], RULE), [], source);
      assert.equal(results[0].output, `${BASE}${source}`);
    }
  });

  it('lets a registration of Dialog cover the Loading registrations of the blocks inside it, up to a function',
    async() => {
      const head = `${BASE}import { registerPlugin, Loading, Dialog } from 'handsontable/plugins';\n\n`;
      const nested = `${head}function boot() {
  registerPlugin(Dialog);
  if (window.ready) {
    registerPlugin(Loading);
  }
}
`;
      const sibling = `${head}function boot() {
  if (window.ready) {
    registerPlugin(Dialog);
  }
  registerPlugin(Loading);
}
`;
      const callback = `${head}function boot() {
  registerPlugin(Dialog);
  window.onload = () => {
    registerPlugin(Loading);
  };
}
`;

      const covered = await runs('a.js', nested, [RULE]);

      assert.equal(covered[0].output, nested);
      assert.deepEqual(lines(covered[0], RULE), []);

      // A Dialog in a block that does not enclose the call is no cover, and neither is one outside the function.
      for (const source of [sibling, callback]) {
        const results = await runs('a.js', source, [RULE]);

        assert.equal(results[0].output.split('registerPlugin(Dialog)').length - 1, 2, source);
        assertStable(results, RULE);
      }
    });

  it('adds the two lines in the line ending and the indentation of the file', async() => {
    const lf = `${BASE}import { registerPlugin, Loading } from 'handsontable/plugins';\n\n`
      + 'function setup() {\n\tregisterPlugin(Loading);\n}\n';
    const crlf = lf.replace(/\n/g, '\r\n');
    const results = await runs('a.js', crlf, [RULE]);

    assert.equal(results[0].output, crlf.replace('Loading }', 'Loading, Dialog }')
      .replace('\tregisterPlugin(Loading);', '\tregisterPlugin(Dialog);\r\n\tregisterPlugin(Loading);'));
    assertStable(results, RULE);
  });

  it('does not place a call where another binding owns the name Dialog (a local, a parameter, a catch)', async() => {
    const bad = {
      local: 'async function setup() {\n  const Dialog = (await import(\'./Dialog.js\')).default;\n'
        + '  registerPlugin(Loading);\n}\n',
      parameter: 'function configure(Dialog) {\n  registerPlugin(Loading);\n}\n',
      destructured: 'const Grid = ({ Dialog }) => {\n  registerPlugin(Loading);\n};\n',
      catching: 'try { run(); } catch (Dialog) {\n  registerPlugin(Loading);\n}\n',
    };

    for (const [name, body] of Object.entries(bad)) {
      const source = `${BASE}import { registerPlugin, Loading } from 'handsontable/plugins';\n${body}`;
      const results = await runs('a.js', source, [RULE]);

      assert.equal(results[0].output.includes('registerPlugin(Dialog)'), false, name);
      assert.equal(results[0].output.includes('{ registerPlugin, Loading, Dialog }'), false, name);
      assert.equal(lines(results[0], RULE).length, 1, name);
      assert.match(lines(results[0], RULE)[0], /^manual:/, name);
      assertStable(results, RULE);
    }
  });

  it('reports and does not edit a registerPlugin that the file takes from another module or declares itself', async() => {
    const own = [
      'import { registerPlugin } from \'my-registry\';\nregisterPlugin(Loading);',
      'function registerPlugin() {}\nregisterPlugin(Loading);',
      'const configure = registerPlugin => registerPlugin(Loading);',
    ];

    for (const line of own) {
      const source = `${BASE}import { Loading } from 'handsontable/plugins';\n${line}\n`;
      const results = await runs('a.js', source, [RULE]);

      assert.equal(results[0].output.includes('registerPlugin(Dialog)'), false, line);
      assert.equal(results[0].output.includes('{ Loading, Dialog }'), false, line);
      assert.deepEqual(lines(results[0], RULE).map(item => item.split(':')[0]), ['manual'], line);
      assertStable(results, RULE);
    }
  });

  it('reports an optional registerPlugin call and keeps the ?. (the call may do nothing)', async() => {
    const source = `${BASE}import { registerPlugin, Loading } from 'handsontable/plugins';\n`
      + 'registerPlugin?.(Loading);\n';
    const results = await runs('a.js', source, [RULE]);

    assert.equal(results[0].output.includes('registerPlugin(Dialog)'), false);
    assert.equal(results[0].output.includes('registerPlugin?.(Loading);'), true);
    assert.deepEqual(lines(results[0], RULE), ['manual:3']);
    assertStable(results, RULE);
  });

  it('checks the name the Dialog import will get when Dialog is also imported under an alias', async() => {
    const source = `${BASE}import { registerPlugin, Loading } from 'handsontable/plugins';\n`
      + 'import { Dialog as HotDialog } from \'handsontable/plugins/dialog\';\n'
      + 'export function f(Dialog) {\n  registerPlugin(Loading);\n}\n';
    const results = await runs('a.js', source, [RULE]);

    assert.equal(results[0].output.includes('registerPlugin(Dialog)'), false);
    assert.equal(results[0].output.includes('Loading, Dialog'), false);
    assert.deepEqual(lines(results[0], RULE), ['manual:5']);
    assertStable(results, RULE);
  });

  it('places the call in a function that does not shadow the name, and checks the namespace name too', async() => {
    const ok = `${BASE}import { registerPlugin, Loading } from 'handsontable/plugins';\n`
      + 'function a() {\n  registerPlugin(Loading);\n}\n';
    const namespaced = `${BASE}import * as plugins from 'handsontable/plugins';\n`
      + 'import { registerPlugin } from \'handsontable/plugins\';\n'
      + 'function a(plugins) {\n  registerPlugin(plugins.Loading);\n}\n';

    assert.deepEqual(lines((await runs('a.js', ok, [RULE]))[0], RULE), ['changed:4']);
    assert.deepEqual(lines((await runs('a.js', namespaced, [RULE]))[0], RULE), ['manual:5']);
  });

  it('is silent when the file registers Dialog, under any local name', async() => {
    const alias = `${BASE}import { registerPlugin, Loading, Dialog as DialogPlugin } from 'handsontable/plugins';
registerPlugin(Loading);
registerPlugin(DialogPlugin);
`;
    const namespaced = `${BASE}import * as plugins from 'handsontable/plugins';
plugins.registerPlugin(plugins.Loading);
plugins.registerPlugin(plugins.Dialog);
`;

    assert.deepEqual(lines((await runs('a.js', alias, [RULE]))[0], RULE), []);
    assert.deepEqual(lines((await runs('a.js', namespaced, [RULE]))[0], RULE), []);
  });

  it('is not fooled by a local name that only spells Loading or Dialog', async() => {
    const other = `${BASE}import { registerPlugin } from 'handsontable/plugins';
import { Loading } from './my-loading';
registerPlugin(Loading);
`;
    const decoy = `${BASE}import { registerPlugin, Loading } from 'handsontable/plugins';
import { Dialog } from './my-dialog';
registerPlugin(Loading);
registerPlugin(Dialog);
`;
    const text = `${BASE}import { registerPlugin, Loading } from 'handsontable/plugins';
// registerPlugin(Dialog) would go here
registerPlugin(Loading);
`;

    assert.deepEqual(lines((await runs('a.js', other, [RULE]))[0], RULE), []);
    assert.deepEqual(lines((await runs('a.js', decoy, [RULE]))[0], RULE), ['manual:4']);
    assert.deepEqual(lines((await runs('a.js', text, [RULE]))[0], RULE), ['changed:4']);
  });
});

describe('19.0.0/loading-without-dialog covers a registration only when the Dialog statement is certain to run', () => {
  const RULE = '19.0.0/loading-without-dialog';
  const BASE = 'import Handsontable from \'handsontable/base\';\n';
  const HEAD = `${BASE}import { registerPlugin, Loading, Dialog, Filters } from 'handsontable/plugins';\n\n`;
  const PAIRS = /registerPlugin\(Dialog\);\s*registerPlugin\(Loading\);/;

  /**
   * Run a body three times and return the first result with the number of `registerPlugin(Dialog)` calls it ends with.
   *
   * @param {string} body The text after the imports.
   * @param {string} [head] The imports.
   * @returns {Promise<{results: object[], dialogs: number}>} The runs and the count.
   */
  async function check(body, head = HEAD) {
    const results = await runs('a.js', head + body, [RULE]);

    assertStable(results, RULE);

    return { results, dialogs: results[0].output.split('registerPlugin(Dialog)').length - 1 };
  }

  it('does not let a Dialog after a nested block cover it when a return can skip the Dialog', async() => {
    const body = `function f(a, b) {
  if (a) {
    registerPlugin(Loading);
  }
  if (b) return;
  registerPlugin(Dialog);
}
`;
    const { results, dialogs } = await check(body);

    assert.deepEqual(lines(results[0], RULE), ['changed:6']);
    assert.equal(dialogs, 2);
    assert.match(results[0].output, /if \(a\) \{\n\s+registerPlugin\(Dialog\);\n\s+registerPlugin\(Loading\);\n {2}\}/);
  });

  it('lets a Dialog before the block cover it, in the same function, whatever stands between', async() => {
    const body = `function f(a, b) {
  registerPlugin(Dialog);
  make();
  if (b) return;
  if (a) {
    registerPlugin(Loading);
  }
}
`;
    const { results, dialogs } = await check(body);

    assert.deepEqual(lines(results[0], RULE), []);
    assert.equal(results[0].output, HEAD + body);
    assert.equal(dialogs, 1);
  });

  it('does not let a Dialog before a function cover the Loading registration inside it', async() => {
    const body = `registerPlugin(Dialog);

function f() {
  registerPlugin(Loading);
}

class A {
  static {
    registerPlugin(Loading);
  }
}
`;
    const { results, dialogs } = await check(body);

    assert.deepEqual(lines(results[0], RULE), ['changed:12', 'changed:7']);
    assert.equal(dialogs, 3);
  });

  it('does not let a Dialog after the call cover it when anything that may leave the list stands between', async() => {
    const bodies = [
      'function f(b) {\n  registerPlugin(Loading);\n  if (b) return;\n  registerPlugin(Dialog);\n}\n',
      'registerPlugin(Loading);\nif (window.x) {\n  throw new Error(\'x\');\n}\nregisterPlugin(Dialog);\n',
      'registerPlugin(Loading);\nnew Handsontable(document.body, { loading: true });\nregisterPlugin(Dialog);\n',
      'async function f() {\n  registerPlugin(Loading);\n  await load();\n  registerPlugin(Dialog);\n}\n',
      'function f() {\n  registerPlugin(Loading);\n  make();\n  registerPlugin(Dialog);\n}\n',
      'registerPlugin(Loading);\nlabel: {\n  if (window.x) break label;\n}\nregisterPlugin(Dialog);\n',
      // A member read may run a getter that throws.
      'registerPlugin(Loading);\nregisterPlugin(window.plugins.Filters);\nregisterPlugin(Dialog);\n',
    ];

    for (const body of bodies) {
      const { results, dialogs } = await check(body);

      assert.equal(results[0].changed, true, body);
      assert.equal(dialogs, 2, body);
      assert.match(results[0].output, PAIRS, body);
    }
  });

  it('does not trust a registerPlugin of another module between the two registrations', async() => {
    const source = `${BASE}import { registerPlugin } from 'my-registry';
import { Loading, Dialog, Filters } from 'handsontable/plugins';
registerPlugin(Loading);
registerPlugin(Filters);
registerPlugin(Dialog);
`;
    const adjacent = source.replace('registerPlugin(Filters);\n', '');
    const results = await runs('a.js', source, [RULE]);
    const entries = lines(results[0], RULE);

    assert.equal(entries.length, 1);
    assert.match(entries[0], /^manual:/);
    // The entry leaves a marker, and no second Dialog call is written for a callee the tool does not know.
    assert.equal(results[0].output.split('registerPlugin(Dialog)').length - 1, 1);
    assertStable(results, RULE);
    // With nothing between it is the same: a Dialog call of an unknown callee stands for no registration.
    assert.match(lines((await runs('a.js', adjacent, [RULE]))[0], RULE).join(), /^manual:\d+$/);

    const member = `${BASE}import { registerPlugin, Loading, Dialog } from 'handsontable/plugins';
registerPlugin(Loading);
registry.registerPlugin(Dialog);
`;
    const added = await runs('a.js', member, [RULE]);

    const decoys = [
      // Another export under the name registers nothing.
      `${BASE}const { Loading, Dialog, getPlugin: register } = require('handsontable/plugins');
import { registerPlugin } from 'handsontable/plugins';
registerPlugin(Loading);
register(Dialog);
`,
      // A registry of the project, with a member that only spells the plugin.
      `${BASE}import { registerPlugin, Loading, Dialog } from 'handsontable/plugins';
import * as mine from './my-registry';
registerPlugin(Loading);
mine.registerPlugin(mine.Dialog, Dialog);
`,
    ];

    for (const decoy of decoys) {
      const [first] = await runs('a.js', decoy, [RULE]);

      assert.equal(lines(first, RULE).length, 1, decoy);
    }

    // A placeable Loading call next to it gets its own Dialog call.
    assert.match(added[0].output, /registerPlugin\(Dialog\);\n\s*registerPlugin\(Loading\);/);
    assertStable(added, RULE);
  });

  it('reports a Loading call that has code of its own after it in the statement, whatever Dialog follows', async() => {
    const bodies = [
      'do registerPlugin(Loading); while (check());\nregisterPlugin(Dialog);\n',
      'if (window.x) registerPlugin(Loading);\nregisterPlugin(Dialog);\n',
    ];

    for (const body of bodies) {
      const { results, dialogs } = await check(body);

      assert.deepEqual(lines(results[0], RULE), ['manual:4'], body);
      assert.equal(dialogs, 1, body);
    }
  });

  it('does not let a Dialog after the block cover a Loading registration nested in a block of the list', async() => {
    const body = `if (window.x) {
  registerPlugin(Loading);
}
registerPlugin(Dialog);
`;
    const { results, dialogs } = await check(body);

    assert.deepEqual(lines(results[0], RULE), ['changed:5']);
    assert.equal(dialogs, 2);
  });

  it('lets a Dialog after the call cover it when only plain registrations and constants stand between', async() => {
    const bodies = [
      'registerPlugin(Loading);\nregisterPlugin(Filters);\nconst limit = 10;\nregisterPlugin(Dialog);\n',
      'function f() {\n  registerPlugin(Loading);\n  registerPlugin(Loading);\n  registerPlugin(Dialog);\n}\n',
    ];

    for (const body of bodies) {
      const { results, dialogs } = await check(body);

      assert.deepEqual(lines(results[0], RULE), [], body);
      assert.equal(results[0].output, HEAD + body);
      assert.equal(dialogs, 1);
    }
  });

  it('covers the later registrations of a list with the Dialog it adds in front of the first one', async() => {
    const body = `function f(a) {
  registerPlugin(Loading);
  if (a) {
    registerPlugin(Loading);
  }
  registerPlugin(Loading);
}
`;
    const { results, dialogs } = await check(body);

    assert.deepEqual(lines(results[0], RULE), ['changed:5']);
    assert.equal(dialogs, 1);
  });

  it('reports every Loading registration, and changes nothing, when another module owns the name Dialog', async() => {
    const head = `${BASE}import { registerPlugin, Loading } from 'handsontable/plugins';\n`
      + 'import { Dialog } from \'my-ui\';\n\n';
    const body = `registerPlugin(Loading);
registerPlugin(Loading);

function f(a) {
  if (a) {
    registerPlugin(Loading);
  }
}
`;
    const { results, dialogs } = await check(body, head);

    assert.deepEqual(lines(results[0], RULE).sort(), ['manual:10', 'manual:5', 'manual:6']);
    assert.equal(dialogs, 0);
    assert.equal(results[0].output.split(TODO).length - 1, 3);
    assert.equal(results[0].output.replace(/^[ \t]*\/\/ TODO.*\n/gm, ''), head + body);
  });

  it('reports the registrations that a failed edit would have covered', async() => {
    // The first edit takes the name Dialog for the import from `handsontable/plugins`, so the one for the entry of the
    // plugin cannot use it: that registration and the ones after it in its list are reported.
    const head = `${BASE}import { registerPlugin, Loading } from 'handsontable/plugins';\n`
      + 'import { Loading as Spinner } from \'handsontable/plugins/loading\';\n\n';
    const body = `function a() {
  registerPlugin(Loading);
}

function b() {
  registerPlugin(Spinner);
  registerPlugin(Spinner);
}
`;
    const { results } = await check(body, head);

    assert.deepEqual(lines(results[0], RULE).sort(), ['changed:6', 'manual:10', 'manual:11']);
  });
});

describe('Handsontable.helper.sanitize through an alias of the namespace', () => {
  const RULE = '19.0.0/helper-sanitize';

  it('reports a call on a destructured helper and a call on a destructured function', async() => {
    const source = `import HT from 'handsontable';
const { helper } = HT;
const { sanitize } = helper;

export const a = helper.sanitize('<i>a</i>');
export const b = sanitize('<i>b</i>');
export const c = HT.helper.sanitize('<i>c</i>');
`;
    const results = await runs('a.js', source, [RULE]);

    assert.deepEqual(lines(results[0], RULE), ['manual:5', 'manual:6', 'manual:7']);
    assert.equal(results[0].output.split(TODO).length - 1, 3);
    assertStable(results, RULE);
  });

  it('reports a reference without a call, and an exported alias whose uses are in other files', async() => {
    const source = `import HT from 'handsontable';
import DOMPurify from 'dompurify';
const { helper: tools } = HT;

export const sanitizer = HT.helper.sanitize;
export const { sanitize } = HT.helper;
export const clean = tools.sanitize;
export const other = DOMPurify.sanitize('<b>e</b>');
export const kept = HT.helper.isDate;
`;
    const results = await runs('a.js', source, [RULE]);

    assert.deepEqual(lines(results[0], RULE), ['manual:5', 'manual:6', 'manual:7']);
    assertStable(results, RULE);
  });

  it('stays silent for a local alias that nothing reads, another object, and a name that only looks alike', async() => {
    const source = `import HT from 'handsontable';
import DOMPurify from 'dompurify';
const helper = { sanitize: value => value };
const { sanitize } = DOMPurify;
const unused = HT.helper.sanitize;

export const a = helper.sanitize('x');
export const b = sanitize('x');
export const c = DOMPurify.sanitize('x');
`;
    const [first] = await runs('a.js', source, [RULE]);

    assert.deepEqual(lines(first, RULE), []);
  });

  it('does not take a destructured name of another object for the helper', async() => {
    const source = `import HT from 'handsontable';
import utils from './utils';
const { helper } = utils;

export const a = helper.sanitize('x');
export const b = new HT(document.body, {});
`;
    const [first] = await runs('a.js', source, [RULE]);

    assert.deepEqual(lines(first, RULE), []);
  });
});

describe('Handsontable.helper.sanitize in a run that holds both migrations', () => {
  const OLD = '18.0.0/helper-sanitize';
  const NEW = '19.0.0/helper-sanitize';
  const source = `${HOT}export const clean = Handsontable.helper.sanitize('<b>x</b>');\n`;

  it('reports the spot once, under the earlier rule, with what the later rule says', async() => {
    const [first] = await runs('a.js', source, [OLD, NEW]);
    const entries = first.entries.filter(entry => entry.severity === 'manual');

    assert.equal(entries.length, 1);
    assert.equal(entries[0].ruleId, OLD);
    assert.match(entries[0].message, /19\.0 removes it, so the call throws a TypeError\./);
    assert.match(entries[0].message, /came from 17\.x relied on the sanitizing/);
  });

  it('does not talk about 19.0 in a run of the 18.0 migration alone', async() => {
    const [first] = await runs('a.js', source, [OLD]);
    const [entry] = first.entries.filter(item => item.severity === 'manual');

    assert.equal(entry.ruleId, OLD);
    assert.doesNotMatch(entry.message, /19\.0|TypeError/);
  });

  it('leaves the marker of the earlier rule and changes nothing in runs 2 and 3', async() => {
    const [first, second, third] = await runs('a.js', source, [OLD, NEW]);

    assert.equal((first.output.match(/TODO\(handsontable-codemod/g) ?? []).length, 1, first.output);
    assert.ok(first.output.includes(`TODO(handsontable-codemod ${OLD}):`), first.output);
    assert.equal(second.changed, false);
    assert.equal(third.changed, false);
  });

  it('still says what 19.0 does in a run of the 19.0 migration alone', async() => {
    const [first] = await runs('a.js', source, [NEW]);
    const [entry] = first.entries.filter(item => item.severity === 'manual');

    assert.equal(entry.ruleId, NEW);
    assert.match(entry.message, /19\.0 removes it, so the call throws a TypeError\./);
  });
});

describe('19.0.0/auto-row-size-use-headers says when the read still answers', () => {
  const RULE = '19.0.0/auto-row-size-use-headers';
  // `getSetting()` of a plugin merges the settings the grid gave over the defaults, so a key the grid sets is returned
  // although the default is gone.
  const source = `${HOT}const hot = new Handsontable(el, { autoRowSize: { useHeaders: false } });\n`
    + 'const used = hot.getPlugin(\'autoRowSize\').getSetting(\'useHeaders\');\n';

  it('says that the read returns undefined unless the grid sets the key in the autoRowSize option', async() => {
    const [first] = await runs('a.js', source, [RULE]);
    const [entry] = first.entries.filter(item => item.ruleId === RULE);

    assert.match(entry.message, /returns undefined, unless you set it in the autoRowSize option\./);
  });
});

describe('19.0.0/icon-pseudo-element-selectors in a stylesheet with no other mark of Handsontable', () => {
  const RULE = '19.0.0/icon-pseudo-element-selectors';
  const GENERIC = ['changeType', 'collapsibleIndicator', 'columnSorting.sortAction'];
  const UNIQUE = ['htAutocompleteArrow', 'htUISelectCaption', 'ht-page-first', 'ht-page-prev', 'ht-page-next',
    'ht-page-last', 'ht-page-size-section__select-wrapper', 'ht-multi-select-chip-remove', 'ht-notification__close',
    'htCheckboxRendererInput', 'htUIRadio', 'ht-multi-select-editor-item-selected', 'ht_nestingButton',
    'htDropdownMenu .htItemWrapper span.selected', 'htSubmenu .htItemWrapper', 'th.beforeHiddenColumn',
    'th.afterHiddenColumn', 'th.beforeHiddenRow', 'th.afterHiddenRow'];

  /**
   * The `severity:line` texts that the rule reports in a file.
   *
   * @param {string} filePath File name.
   * @param {string} source File text.
   * @returns {Promise<string[]>} The entries.
   */
  async function reported(filePath, source) {
    const results = await runs(filePath, source, [RULE]);

    // A marker the first run wrote is not a mark of Handsontable: the next runs report the same classes, each one
    // line lower (the marker is a line of its own).
    const classes = result => lines(result, RULE).map(item => item.split(':')[0]);

    assert.deepEqual(classes(results[1]), classes(results[0]));
    assert.deepEqual(classes(results[2]), classes(results[0]));
    assert.equal(results[1].changed, false);

    return lines(results[0], RULE);
  }

  it('reads a class of Handsontable alone as a Handsontable stylesheet (manual), also with no other mark', async() => {
    for (const name of UNIQUE) {
      assert.deepEqual(await reported('a.css', `.${name}::before { content: ''; }\n`), ['manual:1'], name);
    }
  });

  it('reports a common name as review in a stylesheet that names nothing else, and keeps the other class silent', async() => {
    const source = '.changeType::before { color: red; }\n.my-card::before { content: ""; }\n'
      + '.changeType { color: red; }\n';

    assert.deepEqual(await reported('a.css', source), ['review:1']);
    assert.deepEqual(await reported('a.scss', source), ['review:1']);

    for (const name of GENERIC) {
      assert.deepEqual(await reported('a.css', `.${name}::after { color: red; }\n`), ['review:1'], name);
    }

    assert.deepEqual(await reported('a.css', '.my-card::before { content: ""; }\n'), []);
  });

  it('reports a common name as manual once the stylesheet has a mark of Handsontable of its own', async() => {
    const marks = ['a { color: var(--ht-foreground-color); }', '.htCore { margin: 0; }',
      '.ht-theme-main { margin: 0; }',
      '.ht_master { margin: 0; }', '/* The Handsontable grid. */', '.pika-single { margin: 0; }'];

    for (const mark of marks) {
      assert.deepEqual(await reported('a.css', `${mark}\n.changeType::before { color: red; }\n`), ['manual:2'], mark);
    }
  });

  it('does not count its own comment as a mark of Handsontable', async() => {
    const [first] = await runs('a.css', '.changeType::before { color: red; }\n', [RULE]);

    assert.ok(first.output.includes(TODO), 'the review entry is marked in the code');
    assert.deepEqual(lines(first, RULE), ['review:1']);
    assert.deepEqual(lines(await transformFile({ filePath: 'a.css',
      source: first.output,
      plan: buildPlan(manifests, [RULE]) }), RULE), ['review:2']);
  });

  it('reads a common name in a script as before: only in a file that uses Handsontable', async() => {
    assert.deepEqual(await reported('a.js', 'const css = ".changeType::before { color: red; }";\n'), []);
    assert.deepEqual(await reported('a.js', `${HOT}const css = ".changeType::before { color: red; }";\n`),
      ['manual:2']);
  });

  it('is checked on load: unmarked needs a css file, hot-file, a precheck, and a review or warning message', async() => {
    const { validateDetectRule } = await import('../src/transforms/detect.mjs');
    const base = {
      id: 'x/r',
      kind: 'detect',
      files: ['css'],
      message: 'm',
      match: { selector: 'a' },
      precheck: 'a',
      unmarked: { severity: 'review', message: 'n' },
    };

    assert.deepEqual(validateDetectRule(base), []);
    assert.deepEqual(validateDetectRule({ ...base,
      requires: 'hot-file',
      unmarked: { severity: 'warning', message: 'n' } }), []);
    assert.match(validateDetectRule({ ...base, unmarked: 'review' })[0], /must be an object/);
    assert.match(validateDetectRule({ ...base, unmarked: { severity: 'manual', message: 'n' } })[0],
      /severity" must be review or warning/);
    assert.match(validateDetectRule({ ...base, unmarked: { severity: 'review' } })[0], /message" is required/);
    assert.match(validateDetectRule({ ...base, unmarked: { severity: 'review', message: 'n', extra: 1 } })[0],
      /unknown field "extra"/);
    assert.match(validateDetectRule({ ...base, files: ['js'] })[0],
      /goes with "requires": "hot-file" and a "files" list/);
    assert.match(validateDetectRule({ ...base, requires: 'none' })[0], /goes with "requires": "hot-file"/);
    assert.match(validateDetectRule({ ...base, precheck: undefined })[0], /needs a "precheck"/);
  });
});

describe('19.0.0/sr-sp-language-code and the files of the language', () => {
  const RULE = '19.0.0/sr-sp-language-code';
  const SCRIPT = '19.0.0/sr-sp-language-script';
  const PUBLISHED = ['handsontable/i18n/languages/sr-SP', 'handsontable/i18n/languages/sr-SP.js',
    'handsontable/i18n/languages/sr-SP.mjs', 'handsontable/languages/sr-SP', 'handsontable/languages/sr-SP.js',
    'handsontable/languages/sr-SP.mjs', 'handsontable/dist/languages/sr-SP.js',
    'handsontable/dist/languages/sr-SP.min.js'];

  it('reports every published path of the file as a side-effect import, a default import, require(), and import()', async() => {
    const plan = buildPlan(manifests, [RULE]);

    for (const path of PUBLISHED) {
      for (const text of [`import '${path}';\n`, `import serbian from '${path}';\n`,
        `const serbian = require('${path}');\n`,
        `const serbian = await import('${path}');\n`]) {
        const result = await transformFile({ filePath: 'a.js', source: text, plan });

        assert.deepEqual(result.entries.map(entry => entry.line), [1], text);
      }
    }
  });

  it('does not report the new file, a longer name, or a path of another package', async() => {
    const plan = buildPlan(manifests, [RULE]);
    const names = ['handsontable/languages/sr-Latn-RS.js', 'handsontable/i18n/languages/sr-Latn-RS',
      'handsontable/dist/languages/sr-Latn-RS.min.js', 'handsontable/languages/sr-SPA.js',
      'handsontable/languages/sr-SP.json', 'other/languages/sr-SP.js', './languages/sr-SP.js'];

    for (const name of names) {
      const result = await transformFile({ filePath: 'a.js', source: `${HOT}import '${name}';\n`, plan });

      assert.deepEqual(result.entries, [], name);
    }
  });

  it('reports the script tag of a page for the published files, and nothing else', async() => {
    const plan = buildPlan(manifests, [SCRIPT]);
    const report = async(src, tag = 'script') => (await transformFile({
      filePath: 'a.html', source: `<${tag} src="${src}"></${tag}>\n`, plan,
    })).entries.map(entry => entry.line);

    for (const src of ['https://cdn.jsdelivr.net/npm/handsontable/dist/languages/sr-SP.min.js',
      'https://cdn.jsdelivr.net/npm/handsontable@18.1.3/dist/languages/sr-SP.js',
      'https://unpkg.com/handsontable/dist/languages/sr-SP.js', '/node_modules/handsontable/languages/sr-SP.mjs',
      'node_modules/handsontable/i18n/languages/sr-SP.js']) {
      assert.deepEqual(await report(src), [1], src);
    }

    for (const src of ['https://cdn.jsdelivr.net/npm/handsontable/dist/languages/sr-Latn-RS.min.js',
      './languages/sr-SP.js', 'https://cdn.jsdelivr.net/npm/handsontable/dist/languages/sr-SP.min.js.map',
      'https://example.com/handsontable/dist/handsontable.js']) {
      assert.deepEqual(await report(src), [], src);
    }
  });
});

describe('19.0.0/icon-pseudo-element-selectors reads a nested selector as resolved', () => {
  const RULE = '19.0.0/icon-pseudo-element-selectors';
  const HOT_SCSS = '.htAutocompleteArrow { color: red; }\n';

  /**
   * Report lines and classes of the rule for a file.
   *
   * @param {string} filePath File name.
   * @param {string} source File text.
   * @returns {Promise<string[]>} `line:severity` for each entry.
   */
  async function reported(filePath, source) {
    const result = await transformFile({ filePath, source, plan: buildPlan(manifests, [RULE]) });

    return result.entries.filter(entry => entry.ruleId === RULE).map(entry => `${entry.line}:${entry.severity}`);
  }

  it('keeps the precheck of the Vue adapter equal to the precheck of the rule', () => {
    const rule = manifests.flatMap(manifest => manifest.rules).find(item => item.id === RULE);

    assert.equal(COMMON_NAME_PRECHECK.source, rule.precheck);
    assert.equal(COMMON_NAME_PRECHECK.flags, 'i');
  });

  it('resolves & against every parent, through comma lists and at-rules, and a nested descendant', async() => {
    const cases = [
      ['.changeType { &::before {} }\n', ['1:review']],
      ['.changeType {\n  &:after {}\n}\n', ['2:review']],
      ['.a, .changeType {\n  &::before {}\n}\n', ['2:review']],
      ['.changeType {\n  @media print {\n    &::before {}\n  }\n}\n', ['3:review']],
      ['.page {\n  .changeType {\n    &::before {}\n    &:hover {}\n  }\n}\n', ['3:review']],
      ['.changeType {\n  .inner::before {}\n}\n', ['2:review']],
      ['.changeType {\n  &.active {}\n}\n', []],
      ['.my-card {\n  &::before {}\n}\n', []],
      ['.changeType::before {\n  &:hover {}\n}\n', ['1:review']],
    ];

    for (const [source, expected] of cases) {
      assert.deepEqual(await reported('a.scss', source), expected, source);
    }

    assert.deepEqual(await reported('a.css', '.changeType {\n  &::before {}\n}\n'), ['2:review']);
  });

  it('reports a nested selector as manual when the stylesheet names the grid anywhere', async() => {
    assert.deepEqual(await reported('a.scss', `${HOT_SCSS}.changeType {\n  &::before {}\n}\n`), ['3:manual']);
    assert.deepEqual(await reported('a.scss', '.htAutocompleteArrow {\n  &::after {}\n}\n'), ['2:manual']);
  });

  it('does not repeat a match inside a rule that matched on its own', async() => {
    const source = '.changeType::before {\n  a: b;\n  &:hover { c: d; }\n  .x { e: f; }\n}\n';

    assert.deepEqual(await reported('a.scss', source), ['1:review']);
  });

  it('counts a Vue file as a grid file when its template or script uses the wrapper, for every style block', async() => {
    const style = '<style lang="scss">\n.changeType {\n  &::before {}\n}\n</style>\n';
    const hot = '<template><hot-table :data="rows" /></template>\n';
    const imported = '<script setup>\nimport { HotTable } from \'@handsontable/vue3\';\n</script>\n';
    const plain = '<template><div /></template>\n<script setup>\nconst a = 1;\n</script>\n';

    assert.deepEqual(await reported('a.vue', hot + style), ['4:manual']);
    assert.deepEqual(await reported('a.vue', imported + style), ['6:manual']);
    assert.deepEqual(await reported('a.vue', plain + style), ['7:review']);
    assert.deepEqual(await reported('a.vue', style), ['3:review']);
  });

  it('reads each rule of a page style element at its own line, and judges a page by its marks', async() => {
    const page = (marks, head = '') => `<!doctype html>\n<html>\n<head>${head}\n<style>\n.changeType::before {}\n\n`
      + `.collapsibleIndicator::after {}\n</style>\n</head>\n<body>${marks}</body>\n</html>\n`;

    assert.deepEqual(await reported('a.html', page('')), ['5:review', '7:review']);
    assert.deepEqual(await reported('a.html', page('<hot-table></hot-table>')), ['5:manual', '7:manual']);
    assert.deepEqual(await reported('a.html', page('', '<link href="handsontable.min.css">')),
      ['5:manual', '7:manual']);
  });
});

describe('an HTML page with no mark of Handsontable is judged only in a project that depends on it', () => {
  const PAGE = '<!doctype html>\n<style>\n.changeType::before {}\n</style>\n';
  const ARGS = ['--from', '18.1', '--only', '19.0.0/icon-pseudo-element-selectors', '--dry-run',
    '--json'];

  /**
   * The `severity:file:line` of every entry of a run over the files.
   *
   * @param {Record<string, string>} files The project files.
   * @returns {Promise<string[]>} The entries.
   */
  async function entriesOf(files) {
    let found;

    await inPlainProject(files, async(dir) => {
      found = JSON.parse((await migrate(dir, ARGS)).stdout).entries
        .map(entry => `${entry.severity}:${entry.file}:${entry.line}`);
    });

    return found;
  }

  it('reports it for review when a package.json above it declares handsontable or a wrapper', async() => {
    const declares = name => `{ "dependencies": { "${name}": "^18.1.0" } }\n`;

    for (const name of ['handsontable', '@handsontable/react-wrapper', '@handsontable/vue3']) {
      assert.deepEqual(await entriesOf({ 'package.json': declares(name), 'pages/a.html': PAGE }),
        ['review:pages/a.html:3'], name);
    }

    assert.deepEqual(await entriesOf({ 'package.json': '{ "devDependencies": { "handsontable": "^18.1.0" } }\n',
      'a.html': PAGE }), ['review:a.html:3']);
  });

  it('says nothing for a page of a project that declares no Handsontable', async() => {
    assert.deepEqual(await entriesOf({ 'package.json': '{ "dependencies": { "react": "^18" } }\n', 'a.html': PAGE }),
      []);
    // A stylesheet has no such check: the run itself says the project uses Handsontable.
    assert.deepEqual(await entriesOf({ 'package.json': '{ "dependencies": { "react": "^18" } }\n',
      'a.css': '.changeType::before {}\n' }), ['review:a.css:1']);
  });

  it('judges a page with a mark of its own whatever the project declares', async() => {
    const page = `${PAGE}<hot-table></hot-table>\n`;

    assert.deepEqual(await entriesOf({ 'package.json': '{ "dependencies": { "react": "^18" } }\n', 'a.html': page }),
      ['manual:a.html:3']);
  });
});

describe('the two rules that rewrite and report', () => {
  const IDS = ['19.0.0/col-widths-null', '19.0.0/loading-without-dialog'];
  const rules = IDS.map(id => manifests.flatMap(manifest => manifest.rules).find(rule => rule.id === id));

  it('rewrite by default, so --list counts them as rewrites, and keep a valid detect matcher for the rest', async() => {
    const { validateDetectRule } = await import('../src/transforms/detect.mjs');

    for (const rule of rules) {
      assert.equal(rule.safe, true, rule.id);
      assert.deepEqual(validateDetectRule({ ...rule, kind: 'detect' }), [], rule.id);
    }
  });

  it('say what they changed in the entry of a rewritten spot, and keep the old message for the spots they leave', () => {
    for (const rule of rules) {
      assert.match(rule.message, /^[A-Z][a-z]+ /, `${rule.id}: the report of a spot left alone starts with a verb`);
    }

    assert.match(rules[0].changedMessage, /^Changed colWidths from null to 50/);
  });
});

describe('the sr-SP rules only report', () => {
  const IDS = ['19.0.0/sr-sp-language-code', '19.0.0/sr-sp-language-script', '19.0.0/sr-sp-language-attribute'];

  it('are detect rules that never edit, with the manual class', () => {
    for (const id of IDS) {
      const rule = manifests.flatMap(manifest => manifest.rules).find(item => item.id === id);

      assert.equal(rule.kind, 'detect', id);
      assert.equal(rule.safe, false, id);
    }
  });

  it('report srSP imported from handsontable/i18n, by name or by destructuring a require', async() => {
    const plan = buildPlan(manifests, ['19.0.0/sr-sp-language-code']);

    for (const source of [`${HOT}import { srSP, registerLanguageDictionary } from 'handsontable/i18n';\n`,
      `${HOT}const { srSP } = require('handsontable/i18n');\n`]) {
      const result = await transformFile({ filePath: 'a.js', source, plan, options: { markers: false } });

      assert.deepEqual(result.entries.map(entry => `${entry.severity}:${entry.line}`), ['manual:2'], source);
      assert.equal(result.output, source);
    }
  });
});

describe('19.0.0/col-widths-null says what a rewrite leaves to check', () => {
  const RULE = '19.0.0/col-widths-null';
  const SOURCE = `${HOT}new Handsontable(el, { data: [[1]], colWidths: null });\n`;

  it('tells the truth about a hook in another file after the value became 50', async() => {
    const [first] = await runs('a.js', SOURCE, [RULE]);
    const [changed] = first.entries.filter(entry => entry.severity === 'changed');

    assert.doesNotMatch(changed.message, /receives undefined/);
    assert.match(changed.message, /modifyColWidth callback or a getColWidth\(\) read in another file/);
    assert.match(changed.message, /18\.1 gave them null[^.]*and they get 50 now/);
  });

  it('keeps the value, and the old text, when the file reads the width or hooks it by name', async() => {
    for (const body of ['hot.addHook(\'modifyColWidth\', width => width ?? 80);\n', 'hot.getColWidth(0) === null;\n']) {
      const source = `${HOT}const hot = new Handsontable(el, { data: [[1]], colWidths: null });\n${body}`;
      const [first] = await runs('a.js', source, [RULE]);
      const [entry] = first.entries;

      assert.equal(first.output.includes('colWidths: null'), true, body);
      assert.equal(entry.severity, 'review');
      assert.match(entry.message, /now receives undefined for a column with no width/);
    }
  });
});
