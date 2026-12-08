import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildPlan, validateRule } from '../src/manifest.mjs';
import { transformFile } from '../src/runner.mjs';
import { compareVersions, parseVersion } from '../src/versions.mjs';
import { loadReleasedManifests } from './helpers/manifests.mjs';

const manifests = await loadReleasedManifests();
const inRange = manifest => compareVersions(parseVersion(manifest.version), parseVersion('17.0.0')) >= 0
  && compareVersions(parseVersion(manifest.version), parseVersion('19.0.0')) <= 0;
// The migrations of a default run from 16.2: 17.0 to 19.0.
const chain = manifests.filter(inRange);
const only17 = manifests.filter(manifest => manifest.version === '17.0.0');
const HEAD = 'import Handsontable from \'handsontable\';\nconst hot = new Handsontable(el, {});\n';
const SIXTEEN = /on 16\.x whenever the undoRedo plugin was off/;
const undoEntries = entries => entries.filter(entry => entry.ruleId.endsWith('/core-undo-methods'));
const manualOf = entries => undoEntries(entries).filter(entry => entry.severity === 'manual');

/**
 * Run the rules of the 17.0 to 19.0 chain over a text.
 *
 * @param {string} filePath File name, which picks the adapter.
 * @param {string} source File text.
 * @returns {Promise<{output: string, entries: object[]}>} The result.
 */
function runChain(filePath, source) {
  return transformFile({ filePath, source, plan: buildPlan(chain, []), options: {} });
}

/**
 * Run the rules of the 17.0 migration alone over a text, as a run with `--to 17.0` does.
 *
 * @param {string} source File text.
 * @returns {Promise<{output: string, entries: object[]}>} The result.
 */
function run17(source) {
  return transformFile({ filePath: 'a.js', source, plan: buildPlan(only17, []), options: {} });
}

describe('the 16.x to 17.0 migration in a run that goes on to 19.0', () => {
  it('reports the PersistentState types from 17.0 only, not with the plugin Settings advice of 18.0', async() => {
    const source = 'import Handsontable from \'handsontable\';\n'
      + 'import type { Settings } from \'handsontable/plugins/persistentState\';\n\n'
      + 'export const layout: Settings = true;\n'
      + 'export type Legacy = Handsontable.plugins.PersistentState.Settings;\n'
      + 'export type Kept = Handsontable.plugins.ManualColumnResize.Settings;\n';
    const { output, entries } = await runChain('a.ts', source);
    const ids = entries.filter(entry => entry.severity === 'manual').map(entry => `${entry.ruleId}:${entry.line}`);

    assert.deepEqual(ids.sort(), [
      '17.0.0/ns-persistent-state:5',
      '17.0.0/persistent-state-types:2',
      '18.0.0/ns-plugin-settings:6',
    ]);
    assert.doesNotMatch(output, /GridSettings\['persistentState'\]/);
    assert.match(output, /GridSettings\['manualColumnResize'\]/);
  });

  it('reports a read of the undoRedo property once, from 17.0, with the text for a project on 16.x', async() => {
    const { output, entries } = await runChain('a.js', `${HEAD}hot.undo();\nexport const history = hot.undoRedo;\n`);

    assert.deepEqual(manualOf(entries).map(entry => `${entry.ruleId}:${entry.line}`), ['17.0.0/core-undo-methods:4']);
    assert.match(manualOf(entries)[0].message, SIXTEEN);
    assert.doesNotMatch(manualOf(entries)[0].message, /17\.x/);
    assert.equal((output.match(/TODO\(handsontable-codemod [\d.]+\/core-undo-methods/g) ?? []).length, 1, output);
    assert.match(output, /hot\.getPlugin\('undoRedo'\)\.undo\(\);/);
  });

  it('pairs the spots of one line with the 18.0 rule after a rewrite on that line', async() => {
    const stored = await runChain('a.js', `${HEAD}hot.undo(); export const history = hot.undoRedo;\n`);

    assert.deepEqual(undoEntries(stored.entries).map(entry => `${entry.ruleId}:${entry.severity}`), [
      '17.0.0/core-undo-methods:changed',
      '17.0.0/core-undo-methods:manual',
    ]);
    assert.match(manualOf(stored.entries)[0].message, /read here as a value/);

    const guarded = await runChain('a.js', `${HEAD}function f() { hot.undo(); if (hot.redo) { hot.redo(); } }\n`);
    const messages = manualOf(guarded.entries).map(entry => entry.message);

    assert.equal(messages.length, 2, messages.join('\n'));
    assert.ok(manualOf(guarded.entries).every(entry => entry.ruleId === '17.0.0/core-undo-methods'));
    assert.equal(messages.filter(message => /it is read in a test here/.test(message)).length, 1, messages.join('\n'));
    assert.equal(messages.filter(message => /a test of redo on the same receiver guards it/.test(message)).length, 1,
      messages.join('\n'));
  });
});

describe('the text of the 17.0 undo rule for a project on 16.x', () => {
  it('says when a stored member was undefined on 16.x', async() => {
    const { entries } = await run17(`${HEAD}export const history = hot.undoRedo;\n`);

    assert.match(manualOf(entries)[0].message, SIXTEEN);
  });

  it('says when a guarded member was undefined on 16.x', async() => {
    const { entries } = await run17(`${HEAD}function f() { if (hot.undo) { hot.undo(); } }\n`);

    assert.ok(manualOf(entries).length > 0);
    assert.ok(manualOf(entries).every(entry => SIXTEEN.test(entry.message)), JSON.stringify(manualOf(entries)));
  });

  it('says when an in test failed on 16.x', async() => {
    const { entries } = await run17(`${HEAD}function f() { if ('undo' in hot) { hot.undo(); } }\n`);
    const inTest = manualOf(entries).find(entry => entry.message.includes('\'undo\' in hot'));

    assert.ok(inTest, JSON.stringify(manualOf(entries)));
    assert.match(inTest.message, /is a test that failed on 16\.x whenever the undoRedo plugin was off/);
    assert.doesNotMatch(inTest.message, /17\.x/);
  });
});

describe('the except list of a namespaceType rule', () => {
  const rule = {
    id: '99.0.0/ns-all-settings',
    kind: 'namespaceType',
    safe: false,
    from: 'Handsontable.plugins.*.Settings',
    except: ['Handsontable.plugins.Skipped.Settings'],
    removed: true,
    advice: 'Use another type.',
  };
  const plan = buildPlan([{ version: '99.0.0', from: '98', status: 'released', rules: [rule], notAutomated: [] }], []);

  it('rejects a path that does not start with the namespace', async() => {
    const bad = { ...rule, except: ['plugins.Skipped.Settings'] };
    const badPlan = buildPlan([{ version: '99.0.0', from: '98', status: 'released', rules: [bad], notAutomated: [] }]);
    const { entries } = await transformFile({
      filePath: 'a.ts',
      source: 'import Handsontable from \'handsontable\';\ntype A = Handsontable.plugins.Kept.Settings;\n',
      plan: badPlan,
      options: {},
    });

    assert.equal(entries[0].ruleId, 'transform-error');
  });

  it('leaves a path of the list alone and still matches the others', async() => {
    const source = 'import Handsontable from \'handsontable\';\n'
      + 'type A = Handsontable.plugins.Skipped.Settings;\n'
      + 'type B = Handsontable.plugins.Kept.Settings;\n';
    const { entries } = await transformFile({ filePath: 'a.ts', source, plan, options: {} });

    assert.deepEqual(entries.map(entry => entry.line), [3]);
  });
});

describe('the twinText field of a rule', () => {
  const base = {
    id: '99.0.0/a',
    kind: 'methodMove',
    safe: true,
    receiver: 'instance',
    methods: { a: 'a' },
    via: { method: 'getPlugin', args: ['p'] },
  };

  it('takes latest or earliest, and only next to twins', () => {
    assert.deepEqual(validateRule({ ...base, twins: ['98.0.0/a'], twinText: 'earliest' }, '99.0.0'), []);
    assert.ok(validateRule({ ...base, twins: ['98.0.0/a'], twinText: 'first' }, '99.0.0')
      .some(problem => problem.includes('"twinText" must be latest or earliest')));
    assert.ok(validateRule({ ...base, twinText: 'earliest' }, '99.0.0')
      .some(problem => problem.includes('"twinText" needs "twins"')));
  });
});
