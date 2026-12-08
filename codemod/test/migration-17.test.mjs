import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildPlan, loadManifests } from '../src/manifest.mjs';
import { transformFile } from '../src/runner.mjs';
import { compareVersions, parseVersion } from '../src/versions.mjs';

const manifests = await loadManifests();
const inRange = manifest => compareVersions(parseVersion(manifest.version), parseVersion('17.0.0')) >= 0
  && compareVersions(parseVersion(manifest.version), parseVersion('19.0.0')) <= 0;
// The migrations of a default run from 16.2: 17.0 to 19.0.
const chain = manifests.filter(inRange);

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

  it('reports a read of the undoRedo property once, from 17.0', async() => {
    const source = 'import Handsontable from \'handsontable\';\n'
      + 'const hot = new Handsontable(el, {});\n'
      + 'hot.undo();\n'
      + 'export const history = hot.undoRedo;\n';
    const { output, entries } = await runChain('a.js', source);
    const undo = entries.filter(entry => entry.severity === 'manual' && entry.ruleId.endsWith('/core-undo-methods'));

    assert.deepEqual(undo.map(entry => `${entry.ruleId}:${entry.line}`), ['17.0.0/core-undo-methods:4']);
    assert.equal((output.match(/TODO\(handsontable-codemod [\d.]+\/core-undo-methods/g) ?? []).length, 1, output);
    assert.match(output, /hot\.getPlugin\('undoRedo'\)\.undo\(\);/);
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

  it('leaves a path of the list alone and still matches the others', async() => {
    const source = 'import Handsontable from \'handsontable\';\n'
      + 'type A = Handsontable.plugins.Skipped.Settings;\n'
      + 'type B = Handsontable.plugins.Kept.Settings;\n';
    const { entries } = await transformFile({ filePath: 'a.ts', source, plan, options: {} });

    assert.deepEqual(entries.map(entry => entry.line), [3]);
  });
});
