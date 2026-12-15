import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildPlan, loadManifests } from '../src/manifest.mjs';
import { compareVersions, parseVersion } from '../src/versions.mjs';
import { transformFile } from '../src/runner.mjs';
import { createRegistry } from '../src/transforms/index.mjs';

const manifests = await loadManifests();
const HEAD = 'import Handsontable from \'handsontable\';\nconst hot = new Handsontable(el, {});\n';
const SHAPES = {
  'a resize-state call whose result is used': {
    code: 'const widths = hot.getPlugin(\'manualColumnResize\').loadManualColumnWidths();\n',
    ids: ['resize-state-methods'],
  },
  'a sanitize call with an extra argument': {
    code: 'const v = Handsontable.helper.sanitize(html, extra);\n',
    ids: ['helper-sanitize'],
  },
  'an export option that a later spread can set': {
    code: 'hot.getPlugin(\'exportFile\').downloadFile(\'csv\', { columnHeaders: false, ...overrides });\n',
    ids: ['export-column-headers'],
  },
  'a re-export of a type that two migrations rename': {
    code: 'export type { Settings } from \'handsontable/plugins/exportFile\';\n',
    ids: { '18.0.0': ['type-exportfile-settings'], '19.0.0': ['export-settings-type'] },
    file: 'a.ts',
  },
  'a re-export of the options type of the data provider': {
    code: 'export type { DataProviderOptions } from \'handsontable/plugins/dataProvider\';\n',
    ids: { '18.0.0': ['type-dataprovider-options'], '19.0.0': ['data-provider-options-type'] },
    file: 'a.ts',
  },
  'a read of the undoRedo property of the core': {
    code: 'const history = hot.undoRedo;\n',
    ids: ['core-undo-methods'],
    versions: ['17.0.0', '18.0.0'],
  },
  'a Pikaday selector in a stylesheet': {
    code: '.pika-single {\n  border-radius: 4px;\n}\n',
    ids: { '18.0.0': ['pikaday-leftovers'], '18.1.0': ['pikaday-theme-leftovers'] },
    file: 'a.css',
    head: '',
    versions: ['18.0.0', '18.1.0'],
  },
  'a Pikaday selector in SCSS with a line comment': {
    code: '// theme\n.pika-single {\n  border-radius: 4px;\n}\n',
    ids: { '18.0.0': ['pikaday-leftovers'], '18.1.0': ['pikaday-theme-leftovers'] },
    file: 'a.scss',
    head: '',
    versions: ['18.0.0', '18.1.0'],
  },
};

/**
 * Run the rules of some migrations over a text.
 *
 * @param {string} source File text.
 * @param {string[]} versions Manifest versions to load.
 * @param {string[]|Record<string, string[]>} slugs The slugs of the rules to run: the same in every loaded version, or
 * the slugs of each version.
 * @param {string} [filePath] File name, which picks the adapter.
 * @returns {Promise<{output: string, entries: object[], changed: boolean}>} The result.
 */
function run(source, versions, slugs, filePath = 'a.js') {
  const only = versions.flatMap(version => (Array.isArray(slugs) ? slugs : slugs[version] ?? [])
    .map(slug => `${version}/${slug}`));
  const plan = buildPlan(manifests.filter(manifest => versions.includes(manifest.version)), only);

  return transformFile({ filePath, source, plan, options: {} });
}

const todos = text => (text.match(/TODO\(handsontable-codemod/g) ?? []).length;
const manual = result => result.entries.filter(entry => entry.severity === 'manual');

describe('twin rules of two migrations report one spot once', () => {
  for (const [label, shape] of Object.entries(SHAPES)) {
    const { code, ids, file = 'a.js', head = HEAD } = shape;
    const [early, late] = shape.versions ?? ['18.0.0', '19.0.0'];

    describe(label, () => {
      it('leaves one marker and one entry in a run that holds both, owned by the earliest', async() => {
        const first = await run(`${head}${code}`, [early, late], ids, file);
        const second = await run(first.output, [early, late], ids, file);

        assert.equal(todos(first.output), 1, first.output);
        assert.equal(manual(first).length, 1);
        assert.ok(manual(first)[0].ruleId.startsWith(`${early}/`), manual(first)[0].ruleId);
        assert.ok(first.output.includes(`TODO(handsontable-codemod ${early}/`), first.output);
        assert.equal(second.changed, false);
        assert.equal(todos(second.output), 1);
      });

      it('leaves no second marker when a later migration runs over code the earlier one marked', async() => {
        const earlier = await run(`${head}${code}`, [early], ids, file);
        const later = await run(earlier.output, [late], ids, file);
        const again = await run(later.output, [late], ids, file);

        assert.equal(todos(earlier.output), 1);
        assert.equal(todos(later.output), 1, later.output);
        assert.equal(manual(later).length, 1, 'the later migration still reports the spot');
        assert.equal(again.changed, false);
      });

      it('still marks the spot when the earlier migration did not', async() => {
        const only = await run(`${head}${code}`, [late], ids, file);

        assert.equal(todos(only.output), 1, only.output);
        assert.ok(only.output.includes(`TODO(handsontable-codemod ${late}/`), only.output);
      });
    });
  }

  it('reports each Pikaday rule of a stylesheet once when the earlier migration lists them as one entry', async() => {
    const source = '.pika-single { top: 0; }\n'.repeat(4) + '.pika-title { top: 0; }\n'.repeat(2);
    const { ids, versions } = SHAPES['a Pikaday selector in a stylesheet'];
    const early = await run(source, ['18.0.0'], ids, 'a.css');
    const both = await run(source, versions, ids, 'a.css');

    assert.deepEqual(both.entries.map(entry => [entry.ruleId, entry.lines]),
      [['18.0.0/pikaday-leftovers', [1, 2, 3, 4, 5, 6]]]);
    assert.equal(both.entries[0].message, early.entries[0].message);
  });

  it('keeps a marker for each of two different spots', async() => {
    const source = `${HEAD}${SHAPES['a resize-state call whose result is used'].code}`
      + 'const heights = hot.getPlugin(\'manualRowResize\').loadManualRowHeights();\n';
    const result = await run(source, ['18.0.0', '19.0.0'], ['resize-state-methods']);

    assert.equal(todos(result.output), 2, result.output);
    assert.equal(manual(result).length, 2);
  });

  it('keeps an entry for each of two spots on one line, each owned by the earliest', async() => {
    const source = `${HEAD}const widths = hot.getPlugin('manualColumnResize').loadManualColumnWidths(), `
      + 'heights = hot.getPlugin(\'manualRowResize\').loadManualRowHeights();\n';
    const result = await run(source, ['18.0.0', '19.0.0'], ['resize-state-methods']);

    assert.deepEqual(manual(result).map(entry => entry.ruleId), [
      '18.0.0/resize-state-methods',
      '18.0.0/resize-state-methods',
    ]);
  });

  it('pairs a spot with the later twin after the earlier one rewrote another spot of the line', async() => {
    const source = `${HEAD}hot.getPlugin('manualColumnResize').saveManualColumnWidths(); `
      + 'const widths = hot.getPlugin(\'manualColumnResize\').loadManualColumnWidths();\n';
    const result = await run(source, ['18.0.0', '19.0.0'], ['resize-state-methods']);

    assert.deepEqual(result.entries.map(entry => `${entry.ruleId}:${entry.severity}`), [
      '18.0.0/resize-state-methods:changed',
      '18.0.0/resize-state-methods:manual',
    ]);
    assert.match(manual(result)[0].message, /loadManualColumnWidths\(\) is removed in 19\.0/);
  });

  it('declares as twins every rule that repeats a rule of an earlier migration', () => {
    const fields = {
      exportRename: rule => [rule.source, rule.from, rule.to],
      optionRename: rule => [rule.from, rule.to, rule.context],
      methodRemove: rule => [[...(rule.methods ?? [])].sort(), rule.receiver],
      methodMove: rule => [Object.entries(rule.methods ?? {}).sort(), Object.keys(rule.properties ?? {}).sort(),
        rule.receiver, rule.via],
      callUnwrap: rule => [rule.callee],
      cssVariable: rule => [rule.from, rule.to],
      themeToken: rule => [rule.from, rule.to],
      namespaceType: rule => [rule.from, rule.to],
      exportRemoved: rule => [rule.source, rule.name],
      importSource: rule => [rule.from, Object.keys(rule.exports ?? {}).sort()],
      detect: rule => (rule.mergeKey ? [rule.mergeKey] : null),
    };
    const signature = (rule) => {
      const parts = fields[rule.kind]?.(rule);

      return parts ? JSON.stringify([rule.kind, parts]) : null;
    };
    const seen = new Map();
    const missing = [];

    const ordered = [...manifests]
      .sort((a, b) => compareVersions(parseVersion(a.version), parseVersion(b.version)));

    for (const manifest of ordered) {
      for (const rule of manifest.rules) {
        const key = signature(rule);

        if (key === null) {
          continue;
        }

        for (const earlier of seen.get(key) ?? []) {
          if (!(rule.twins ?? []).includes(earlier)) {
            missing.push(`${rule.id} repeats ${earlier} and does not list it in twins`);
          }
        }
      }

      for (const rule of manifest.rules) {
        const key = signature(rule);

        if (key !== null) {
          seen.set(key, [...seen.get(key) ?? [], rule.id]);
        }
      }
    }

    assert.deepEqual(missing, []);
  });

  it('gives a chained run and the same migrations run one at a time the same output on the twinned fixtures', async() => {
    const twinned = manifests.flatMap(manifest => manifest.rules.filter(rule => rule.twins).map(rule => rule.id));
    const names = new Set(twinned.map(id => id.split('/')[1]));

    assert.ok(names.size >= 5);

    for (const [file, source] of [
      ['a.css', '.pika-single { border-radius: 4px; }\n.pika-prev, .pika-next { opacity: 0.5; }\n'],
      ['a.ts', 'export type { Settings } from \'handsontable/plugins/exportFile\';\n'
        + 'export type { DataProviderOptions } from \'handsontable/plugins/dataProvider\';\n'],
    ]) {
      const chained = await transformFile({ filePath: file, source, plan: buildPlan(manifests, []), options: {} });
      let text = source;

      for (const manifest of manifests) {
        const stepPlan = buildPlan([manifest], []);
        const step = await transformFile({ filePath: file, source: text, plan: stepPlan, options: {} });

        text = step.output;
      }

      assert.equal(text, chained.output, file);
    }
  });

  it('lists every twin of a twin, oldest first, so a step-by-step upgrade finds the marker of any of them', () => {
    const byId = new Map(manifests.flatMap(manifest => manifest.rules.map(rule => [rule.id, rule])));
    const versionOf = id => parseVersion(id.split('/')[0]);

    for (const rule of byId.values()) {
      const twins = rule.twins ?? [];

      assert.deepEqual(twins.flatMap(id => byId.get(id).twins ?? []).filter(id => !twins.includes(id)), [], rule.id);
      assert.deepEqual(twins, [...twins].sort((x, y) => compareVersions(versionOf(x), versionOf(y))), rule.id);
      assert.equal(new Set(twins).size, twins.length, rule.id);
    }
  });

  it('names an earlier rule of the same kind in the data of every twin', () => {
    const byId = new Map(manifests.flatMap(manifest => manifest.rules.map(rule => [rule.id, { rule, manifest }])));
    const twinned = [...byId.values()].filter(({ rule }) => rule.twins);

    assert.ok(twinned.length >= 3);

    for (const { rule, manifest } of twinned) {
      for (const id of rule.twins) {
        const found = byId.get(id);

        assert.ok(found, `${rule.id} names ${id}, which is no rule`);
        assert.equal(found.rule.kind, rule.kind, `${rule.id} and ${id} are of one kind`);
        const order = compareVersions(parseVersion(found.manifest.version), parseVersion(manifest.version));

        assert.ok(order < 0, `${id} is not earlier than ${rule.id}`);
      }
    }
  });
});

/**
 * Run two fake rules, `18.0.0/a` and its twin `19.0.0/a`, that each say something of their own about a statement.
 *
 * @param {object} args Arguments.
 * @param {string} args.source File text.
 * @param {string[]} [args.versions] The migrations in the plan.
 * @param {'todo'|'report'} args.how How the rules leave their note: `ctx.todo()` on the statement, or a `manual` entry
 * on its line that gets a generic marker.
 * @returns {Promise<{output: string, changed: boolean, entries: object[]}>} The outcome.
 */
async function runChain({ source, versions = ['18.0.0', '19.0.0'], how }) {
  const TEXTS = { '18.0.0/a': 'Check the early thing. It is early.', '19.0.0/a': 'Check the late thing. It is late.' };
  const transform = {
    kinds: ['detect'],
    fileKinds: ['js'],
    apply(ctx, rules) {
      for (const rule of rules) {
        const [statement] = ctx.root.find(ctx.j.ExpressionStatement).paths();

        if (how === 'todo') {
          ctx.todo(statement.node, rule.id, TEXTS[rule.id]);
        } else {
          ctx.report({ ruleId: rule.id,
            severity: 'manual',
            line: statement.node.loc.start.line,
            message: TEXTS[rule.id] });
        }
      }
    },
    rescue: rules => rules,
  };
  const manifestsOf = versions.map(version => ({
    version,
    rules: [{
      id: `${version}/a`,
      kind: 'detect',
      safe: true,
      version,
      guide: 'x',
      guideUrl: `https://example.com/${version}`,
      ...(version === '19.0.0' ? { twins: ['18.0.0/a'] } : {}),
    }],
  }));

  return transformFile({
    filePath: 'a.js',
    source,
    plan: buildPlan(manifestsOf),
    registry: createRegistry([transform], ['detect'], new Set()),
    options: {},
  });
}

describe('a chained run keeps the earlier twin and says what the later one says', () => {
  const source = 'call();\n';

  for (const how of ['todo', 'report']) {
    describe(`a note left through ${how === 'todo' ? 'ctx.todo()' : 'a report entry and a generic marker'}`, () => {
      it('puts the later text in the entry and the comment, under the id and link of the earlier rule', async() => {
        const first = await runChain({ source, how });
        const [entry, ...others] = first.entries.filter(item => item.severity === 'manual');

        assert.equal(others.length, 0);
        assert.equal(entry.ruleId, '18.0.0/a');
        assert.equal(entry.message, 'Check the late thing. It is late.');
        assert.equal(entry.guideUrl, 'https://example.com/18.0.0');
        assert.equal(entry.marked, true);
        assert.equal(first.output,
          '// TODO(handsontable-codemod 18.0.0/a): Check the late thing. It is late. See https://example.com/18.0.0\n'
          + 'call();\n');
      });

      it('changes nothing in runs 2 and 3, and adds no second marker', async() => {
        const first = await runChain({ source, how });
        const second = await runChain({ source: first.output, how });
        const third = await runChain({ source: second.output, how });

        assert.equal(second.changed, false, second.output);
        assert.equal(third.changed, false, third.output);
        assert.equal(todos(third.output), 1);
        assert.equal(second.entries.filter(item => item.severity === 'manual')[0].message,
          'Check the late thing. It is late.');
      });

      it('adds no second marker when the later migration alone runs over the marked code', async() => {
        const first = await runChain({ source, how });
        const later = await runChain({ source: first.output, how, versions: ['19.0.0'] });

        assert.equal(later.changed, false, later.output);
        assert.equal(todos(later.output), 1);
      });

      it('says only what the earlier rule says in a run of its migration alone', async() => {
        const early = await runChain({ source, how, versions: ['18.0.0'] });

        assert.equal(early.entries[0].message, 'Check the early thing. It is early.');
        assert.ok(early.output.includes('Check the early thing. It is early.'), early.output);
      });
    });
  }

  it('leaves the entry of a migration that lies after the spot alone: two spots, two entries', async() => {
    const result = await runChain({ source: 'call();\ncall();\n', how: 'report' });
    const entries = result.entries.filter(item => item.severity === 'manual');

    assert.equal(entries.length, 1, 'both rules look at the first statement only');
  });
});

const WRAPPERS = { '15.0.0': '@handsontable/react', '16.0.0': '@handsontable/angular', '16.1.0': '@handsontable/vue' };

/**
 * Run three migrations that each report the import of one package, and a 17.0.0 one that reports all three.
 *
 * @param {string} source File text.
 * @param {object} [args] Arguments.
 * @param {string[]} [args.versions] The migrations in the plan.
 * @param {string} [args.filePath] File name.
 * @returns {Promise<{output: string, changed: boolean, entries: object[]}>} The outcome.
 */
function runWrappers(source, { versions = [...Object.keys(WRAPPERS), '17.0.0'], filePath = 'a.js' } = {}) {
  const all = Object.values(WRAPPERS);
  const twins = Object.keys(WRAPPERS).map(version => `${version}/wrapper`);

  return transformFile({
    filePath,
    source,
    plan: buildPlan(versions.map(version => ({
      version,
      rules: [{
        id: `${version}/wrapper`,
        kind: 'detect',
        safe: false,
        version,
        files: ['js'],
        requires: 'none',
        match: { import: version === '17.0.0' ? all : [WRAPPERS[version]] },
        message: `Replace this import, says ${version}.`,
        guideUrl: `https://example.com/${version}`,
        ...(version === '17.0.0' ? { twins } : {}),
      }],
    }))),
    options: {},
  });
}

const spots = result => result.entries.map(entry => `${entry.ruleId}:${(entry.lines ?? [entry.line]).join(',')}`);
const importsOf = (name, count) => Array.from({ length: count }, (_, index) => `import ${name}${index} from '`
  + `@handsontable/${name}';\n`).join('');

describe('a later rule that repeats several earlier ones', () => {
  const three = 'import { A } from \'@handsontable/react\';\nimport { B } from \'@handsontable/angular\';\n'
    + 'import { C } from \'@handsontable/vue\';\n';

  it('leaves one entry and one marker per spot, each owned by the rule that found it first', async() => {
    const first = await runWrappers(three);
    const second = await runWrappers(first.output);

    assert.deepEqual(spots(first), ['15.0.0/wrapper:1', '16.0.0/wrapper:2', '16.1.0/wrapper:3']);
    assert.ok(first.entries.every(entry => entry.message === 'Replace this import, says 17.0.0.'));
    assert.equal(todos(first.output), 3, first.output);
    assert.equal(second.changed, false, second.output);
    assert.equal(second.entries.length, 3);
  });

  it('keeps the spot of a migration that the range leaves out, owned by the later rule', async() => {
    const result = await runWrappers(three, { versions: ['16.1.0', '17.0.0'] });

    assert.deepEqual(spots(result), ['16.1.0/wrapper:3', '17.0.0/wrapper:1', '17.0.0/wrapper:2']);
    assert.equal(todos(result.output), 3, result.output);
  });

  it('leaves no second marker when the migrations run one at a time', async() => {
    let text = three;

    for (const version of [...Object.keys(WRAPPERS), '17.0.0']) {
      text = (await runWrappers(text, { versions: [version] })).output;
    }

    assert.equal(todos(text), 3, text);
    assert.doesNotMatch(text, /TODO\(handsontable-codemod 17\.0\.0/);
  });

  for (const [label, line] of Object.entries({
    'in the order of the migrations': 'import { A } from \'@handsontable/react\'; '
      + 'import { B } from \'@handsontable/vue\';\n',
    'in the other order': 'import { B } from \'@handsontable/vue\'; import { A } from \'@handsontable/react\';\n',
  })) {
    it(`reports two spots of one line once each, ${label}`, async() => {
      const result = await runWrappers(line);

      assert.deepEqual(spots(result), ['15.0.0/wrapper:1', '16.1.0/wrapper:1']);
    });
  }

  it('merges a group the later rule collapses into the entries of the earlier rules, without a wrong count', async() => {
    const source = importsOf('react', 3) + importsOf('angular', 3);
    const result = await runWrappers(source);

    assert.deepEqual(spots(result), ['15.0.0/wrapper:1', '15.0.0/wrapper:2', '15.0.0/wrapper:3', '16.0.0/wrapper:4',
      '16.0.0/wrapper:5', '16.0.0/wrapper:6']);
    assert.ok(result.entries.every(entry => entry.message === 'Replace this import, says 17.0.0.'));
    assert.equal(todos(result.output), 6, result.output);
  });

  it('keeps the count of the earlier group when both rules collapse', async() => {
    const result = await runWrappers(importsOf('react', 6) + importsOf('angular', 1));

    assert.deepEqual(spots(result), ['15.0.0/wrapper:1,2,3,4,5,6', '16.0.0/wrapper:7']);
    assert.equal(result.entries[0].message, 'Replace this import, says 17.0.0. This part has 6 matches.');
    assert.equal(result.entries[1].message, 'Replace this import, says 17.0.0.');
  });

  it('loses no spot that only the later rule finds', async() => {
    const seven = await runWrappers(importsOf('vue', 6) + importsOf('react', 1), { versions: ['16.1.0', '17.0.0'] });
    const eight = await runWrappers(importsOf('react', 2) + importsOf('vue', 6), { versions: ['16.1.0', '17.0.0'] });

    assert.deepEqual(spots(seven), ['16.1.0/wrapper:1,2,3,4,5,6', '17.0.0/wrapper:7']);
    assert.equal(seven.entries[1].message, 'Replace this import, says 17.0.0.');
    assert.equal(todos(seven.output), 7, seven.output);
    assert.deepEqual(spots(eight), ['16.1.0/wrapper:3,4,5,6,7,8', '17.0.0/wrapper:1,2']);
    assert.equal(eight.entries[1].message, 'Replace this import, says 17.0.0. This part has 2 matches.');
  });

  it('gives line numbers of the file in a Vue script block', async() => {
    const result = await runWrappers(`<template><div /></template>\n<script>\n${three}</script>\n`,
      { filePath: 'a.vue' });

    assert.deepEqual(spots(result), ['15.0.0/wrapper:3', '16.0.0/wrapper:4', '16.1.0/wrapper:5']);
  });

  /**
   * Run fake rules that hand their own entries to the context, under the ids of their migrations.
   *
   * @param {string} source File text.
   * @param {Record<string, (ctx: object, id: string) => void>} rules What each rule does, by id, oldest first.
   * @param {object} [fields] Fields for every rule.
   * @returns {Promise<{output: string, entries: object[]}>} The outcome.
   */
  function runFake(source, rules, fields = {}) {
    const ids = Object.keys(rules);
    const last = ids.at(-1);
    const transform = {
      kinds: ['detect', 'callUnwrap'],
      fileKinds: ['js'],
      apply: (ctx, selected) => selected.forEach(rule => rules[rule.id](ctx, rule.id)),
      rescue: selected => selected,
    };

    return transformFile({
      filePath: 'a.js',
      source,
      plan: buildPlan(ids.map((id) => {
        const version = id.split('/')[0];

        return {
          version,
          rules: [{ id,
            kind: 'detect',
            safe: true,
            version,
            guideUrl: `https://example.com/${version}`,
            ...(id === last ? { twins: ids.slice(0, -1) } : {}),
            ...fields }],
        };
      })),
      registry: createRegistry([transform], ['detect', 'callUnwrap'], new Set()),
      options: {},
    });
  }

  const told = result => result.entries.map(entry => `${entry.ruleId}: ${entry.message}`);
  const replaceCalls = (...names) => (ctx, id) => ctx.root.find(ctx.j.CallExpression)
    .filter(path => names.includes(path.node.callee.name))
    .forEach(path => ctx.todo(path, id, `Replace ${path.node.callee.name}(), says ${id.split('/')[0]}.`));

  it('gives each of two spots of one line the text of the later rule for that spot, in either order', async() => {
    for (const source of ['const a = first(), b = second();\n', 'const a = second(), b = first();\n']) {
      const result = await runFake(source, {
        '15.0.0/call': replaceCalls('first'),
        '16.0.0/call': replaceCalls('second'),
        '17.0.0/call': replaceCalls('first', 'second'),
      });

      assert.deepEqual(told(result), [
        '15.0.0/call: Replace first(), says 17.0.0.',
        '16.0.0/call: Replace second(), says 17.0.0.',
      ], source);
    }
  });

  it('keeps a spot that only the later rule finds next to one of an earlier rule on the same line', async() => {
    for (const source of ['const a = first(), b = second();\n', 'const a = second(), b = first();\n']) {
      const result = await runFake(source, {
        '16.0.0/call': replaceCalls('second'),
        '17.0.0/call': replaceCalls('first', 'second'),
      });

      assert.deepEqual(told(result).sort(), [
        '16.0.0/call: Replace second(), says 17.0.0.',
        '17.0.0/call: Replace first(), says 17.0.0.',
      ], source);
      assert.equal(todos(result.output), 2, result.output);
    }
  });

  it('pairs no spot with an edit of the earlier rule, also when no rule knows the column', async() => {
    const result = await runFake('call();\n', {
      '16.0.0/a': (ctx, ruleId) => ctx.report({ ruleId, severity: 'changed', line: 1, message: 'Rewrote it.' }),
      '17.0.0/a': (ctx, ruleId) => ctx.report({ ruleId, severity: 'manual', line: 1, message: 'Check the rest.' }),
    }, { kind: 'callUnwrap' });

    assert.deepEqual(told(result), ['16.0.0/a: Rewrote it.', '17.0.0/a: Check the rest.']);
  });

  it('keeps the count of the earlier group when the later rule leaves its note with `ctx.todo()`', async() => {
    const result = await runFake('a();\nb();\n', {
      '16.0.0/a': (ctx, ruleId) => ctx.report({
        ruleId, severity: 'manual', line: 1, lines: [1, 2], message: 'Early. This part has 2 matches.',
      }),
      '17.0.0/a': (ctx, ruleId) => ctx.root.find(ctx.j.CallExpression)
        .forEach(path => ctx.todo(path, ruleId, 'Late.')),
    });

    assert.deepEqual(told(result), ['16.0.0/a: Late. This part has 2 matches.']);
  });

  it('pairs the spots of rules that ask for a look (`review`)', async() => {
    const look = (ctx, ruleId) => ctx.report({
      ruleId, severity: 'manual', line: 1, message: `Look, says ${ruleId}.`,
    });
    const result = await runFake('call();\n', { '16.0.0/a': look, '17.0.0/a': look },
      { safe: false, severity: 'review' });

    assert.deepEqual(told(result), ['16.0.0/a: Look, says 17.0.0/a.']);
    assert.equal(result.entries[0].severity, 'review');
  });

  it('keeps the suggestions and the marker places of the spots that stay with the later rule', async() => {
    const result = await runFake('a();\nb(); c();\nd();\n', {
      '16.0.0/a': (ctx, ruleId) => ctx.report({
        ruleId, severity: 'manual', line: 1, markColumn: 0, message: 'Early.',
      }),
      '17.0.0/a': (ctx, ruleId) => ctx.report({
        ruleId,
        severity: 'manual',
        line: 1,
        lines: [1, 2, 3],
        markColumns: [0, 5, 0],
        suggestions: [1, 2, 3].map(line => ({ line, code: `fix${line}` })),
        spotMessage: 'Late.',
        message: 'Late. This part has 3 matches.',
      }),
    });

    assert.deepEqual(told(result), ['16.0.0/a: Late.', '17.0.0/a: Late. This part has 2 matches.']);
    assert.deepEqual(result.entries[1].lines, [2, 3]);
    assert.deepEqual(result.entries[1].suggestions, [{ line: 2, code: 'fix2' }, { line: 3, code: 'fix3' }]);
    assert.match(result.output, /\/\/ TODO\(handsontable-codemod 16\.0\.0\/a\)[^\n]*\na\(\);\n/);
    assert.match(result.output, /\bb\(\);\s*\/\/ TODO\(handsontable-codemod 17\.0\.0\/a\)[^\n]*\n\s*c\(\);/,
      result.output);
  });
});
