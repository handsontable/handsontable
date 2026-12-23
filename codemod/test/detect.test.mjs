import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { VERSIONS_DIR, buildPlan, loadManifest, loadManifests } from '../src/manifest.mjs';
import { transformFile } from '../src/runner.mjs';
import { COLLAPSE_AFTER, stringsIn, validateDetectRule } from '../src/transforms/detect.mjs';
import { anchorsOf } from './helpers/guide-anchors.mjs';
import { guidePath, skipWithoutGuides } from './helpers/guide-source.mjs';
import { parse } from './helpers/parse.mjs';

/**
 * Build a `detect` rule with working defaults.
 *
 * @param {object} fields Fields that differ from the defaults.
 * @returns {object} The rule, shaped like a loaded manifest rule.
 */
function rule(fields) {
  return {
    id: 'x/r',
    kind: 'detect',
    version: 'x',
    safe: false,
    guideUrl: null,
    files: ['js'],
    message: 'm',
    ...fields,
  };
}

/**
 * Run one rule over a file.
 *
 * @param {object} detectRule A rule from `rule()`.
 * @param {string} source File text.
 * @param {string} [filePath] File name, which picks the adapter.
 * @param {Set<string>} [facts] Shared facts.
 * @returns {Promise<{skipped: string|null, changed: boolean, lines: Array<number|null>, entries: object[]}>} The
 * outcome with the reported lines.
 */
async function run(detectRule, source, filePath = 'a.ts', facts = new Set()) {
  const plan = { versions: [{ version: 'x', rules: [detectRule] }], rulesById: new Map([[detectRule.id, detectRule]]) };
  const result = await transformFile({ filePath, source, plan, facts, options: { markers: false } });

  return { ...result, lines: result.entries.map(entry => entry.line) };
}

const HOT = 'import Handsontable from "handsontable";\n';

const SHIPPED_VERSIONS = (await loadManifests()).map(manifest => manifest.version);

describe('shipped detect rules', () => {
  for (const version of SHIPPED_VERSIONS) {
    it(`are valid and point at a heading of the ${version} guide`, async(context) => {
      const manifest = await loadManifest(join(VERSIONS_DIR, version));
      const rules = manifest.rules.filter(item => item.kind === 'detect');

      // A draft that has no rules yet has nothing to check.
      assert.ok(rules.length > 0 || (manifest.status === 'draft' && manifest.rules.length === 0));

      for (const item of rules) {
        assert.deepEqual(validateDetectRule(item), [], item.id);
        assert.equal(item.safe, false, item.id);
        assert.doesNotMatch(item.message, /—/, item.id);
      }

      if (!manifest.guide || skipWithoutGuides(context, [manifest])) {
        return;
      }

      const anchors = anchorsOf(await readFile(guidePath(manifest), 'utf8'));
      const anchored = [
        ...rules.filter(candidate => candidate.guide),
        ...manifest.rules.filter(candidate => candidate.kind === 'custom' && candidate.guide),
      ];

      for (const item of anchored) {
        // The guide of a draft is edited by other people, so a missing anchor is a diagnostic there, as in
        // `checkAnchors()`, and fails for a released manifest.
        if (manifest.status === 'draft' && !anchors.has(item.guide)) {
          context.diagnostic(`draft ${version}: ${item.id} anchor ${item.guide} is not a heading of the guide`);
        } else {
          assert.ok(anchors.has(item.guide), `${item.id} anchor ${item.guide}`);
        }
      }
    });
  }

  it('lists the 18.0 and 18.1 rule ids', async() => {
    const ids = async version => (await loadManifest(join(VERSIONS_DIR, version))).rules
      .filter(item => item.kind === 'detect' || item.id.includes('sanitizer')).map(item => item.id).sort();

    assert.deepEqual(await ids('18.0.0'), [
      '18.0.0/date-default-format',
      '18.0.0/helper-typings-only',
      '18.0.0/html-without-sanitizer',
      '18.0.0/moment-date-format',
      '18.0.0/moment-time-format',
      '18.0.0/numbro-pattern',
      '18.0.0/pikaday-leftovers',
      '18.0.0/time-default-format',
      '18.0.0/wrapper-dom-selectors',
    ]);
    assert.deepEqual(await ids('18.1.0'), [
      '18.1.0/column-move-hooks',
      '18.1.0/license-key-missing',
      '18.1.0/loading-markup',
      '18.1.0/pikaday-theme-leftovers',
      '18.1.0/sanitizer-new-sources',
      '18.1.0/sanitizer-source',
      '18.1.0/synthetic-header-mousedown',
    ]);
  });
});

describe('validateDetectRule', () => {
  it('accepts a minimal rule', () => {
    assert.deepEqual(validateDetectRule(rule({ match: { regex: 'x' }, files: ['css'] })), []);
  });

  it('reports a missing message, bad files, severity, requires, and an unknown field', () => {
    const problems = validateDetectRule({
      files: ['js', 'json'],
      severity: 'loud',
      requires: 'sometimes',
      match: { property: 'a', nope: 1 },
    }).join('\n');

    assert.match(problems, /"message" is required/);
    assert.match(problems, /"files" must be/);
    assert.match(problems, /"severity" must be/);
    assert.match(problems, /"requires" must be/);
    assert.match(problems, /unknown field "nope"/);
  });

  it('wants exactly one matcher per object and a js-only matcher only with js files', () => {
    assert.match(validateDetectRule(rule({ match: { property: 'a', call: 'b' } })).join(), /exactly one matcher/);
    assert.match(validateDetectRule(rule({ match: {} })).join(), /exactly one matcher/);
    assert.match(validateDetectRule(rule({ match: { property: 'a' }, files: ['js', 'css'] })).join(),
      /reads js only/);
    assert.match(validateDetectRule(rule({ match: { anyOf: [] } })).join(), /non-empty array/);
  });

  it('rejects an invalid pattern and flags other than i, m, s, u', () => {
    assert.match(validateDetectRule(rule({ match: { string: '(' } })).join(), /not a valid regular expression/);
    assert.match(validateDetectRule(rule({ match: { string: 'a', flags: 'g' } })).join(), /flags may hold only/);
  });

  it('checks the type of every modifier a matcher reads, so a typo fails at load and not in a file', () => {
    const missing = extra => rule({ match: { missingOption: 'sanitizer', ...extra } });

    assert.deepEqual(validateDetectRule(missing({ whenAnyKey: ['strict'] })), []);
    assert.deepEqual(validateDetectRule(rule({ match: { property: 'a', withKey: 'b' } })), []);
    assert.deepEqual(validateDetectRule(rule({ match: { call: 'a', receiver: 'instance' } })), []);

    for (const whenAnyKey of ['strict', [], [1], [''], {}, null]) {
      assert.match(validateDetectRule(missing({ whenAnyKey })).join(), /whenAnyKey must be a non-empty array/,
        JSON.stringify(whenAnyKey));
    }

    for (const withKey of [1, '', ['b'], null]) {
      assert.match(validateDetectRule(rule({ match: { property: 'a', withKey } })).join(), /withKey must be a key name/,
        JSON.stringify(withKey));
    }

    assert.deepEqual(validateDetectRule(rule({ match: { call: 'a', receiver: { plugin: 'loading' } } })), []);
    assert.deepEqual(validateDetectRule(rule({ match: { call: 'a', receiver: { plugin: ['loading', 'dialog'] } } })),
      []);

    for (const plugin of [1, '', [], [''], null, undefined]) {
      assert.match(validateDetectRule(rule({ match: { call: 'a', receiver: { plugin } } })).join(),
        /receiver\.plugin must be a plugin key/, JSON.stringify(plugin));
    }

    for (const receiver of [1, '', ['instance'], null]) {
      assert.match(validateDetectRule(rule({ match: { call: 'a', receiver } })).join(), /receiver must be/,
        JSON.stringify(receiver));
    }

    for (const key of ['import', 'call', 'hook']) {
      for (const value of [1, '', [1], [''], null, []]) {
        assert.match(validateDetectRule(rule({ match: { [key]: value } })).join(),
          /must be a name or a non-empty list of names/, `${key} ${JSON.stringify(value)}`);
      }

      assert.deepEqual(validateDetectRule(rule({ match: { [key]: 'a' } })), [], key);
      assert.deepEqual(validateDetectRule(rule({ match: { [key]: ['a', 'b'] } })), [], key);
    }

    // An empty list passes `every()` and matches nothing, which would silence the rule without a word.
    const lists = {
      property: /property must be a dotted key path/,
      annotatedObject: /must be a type name/,
      namespaceMember: /must be a member path/,
    };

    for (const [key, message] of Object.entries(lists)) {
      for (const value of [[], [''], ['a', '']]) {
        assert.match(validateDetectRule(rule({ match: { [key]: value } })).join(), message,
          `${key} ${JSON.stringify(value)}`);
      }
    }
  });

  it('makes the transform throw on an invalid rule', async() => {
    const result = await run(rule({ match: { property: 'a', nope: 1 } }), `${HOT}const a = { a: 1 };\n`);

    assert.equal(result.entries[0].ruleId, 'transform-error');
  });
});

describe('import matcher', () => {
  const importRule = rule({ requires: 'none', match: { import: ['numbro'] } });

  it('finds an import, a re-export, a require, and a dynamic import, and the files inside the module', async() => {
    const source = `${HOT}import numbro from 'numbro';\nexport * from 'numbro/languages';\n`
      + 'const a = require("numbro");\nconst b = import("numbro/dist/x");\n';

    assert.deepEqual((await run(importRule, source)).lines, [2, 3, 4, 5]);
  });

  it('does not match a module that only shares the prefix', async() => {
    const source = `${HOT}import x from 'numbro-extra';\nimport y from 'my-numbro';\n`;

    assert.deepEqual((await run(importRule, source)).lines, []);
  });
});

describe('namespaceMember matcher', () => {
  const member = rule({ match: { namespaceMember: ['helper.log', 'helper.isIE'] } });

  it('matches a read of the member through the file\'s own Handsontable binding, called or not', async() => {
    const source = `${HOT}Handsontable.helper.log('a');\nconst f = Handsontable.helper.isIE;\n`
      + 'Handsontable?.helper.log("b");\nHandsontable.helper.isNumeric(1);\n';

    assert.deepEqual((await run(member, source)).lines, [2, 3, 4]);
  });

  it('ignores a same-shaped chain on another object and a name that only shares the prefix', async() => {
    const source = `${HOT}const other = { helper: { log() {} } };\nother.helper.log();\n`
      + 'Handsontable.helper.logger();\nHandsontable.helper;\n';

    assert.deepEqual((await run(member, source)).lines, []);
  });

  it('reads through a namespace import and the global build', async() => {
    const namespace = 'import * as HOT from "handsontable";\nHOT.helper.log(1);\n';
    const global = '/* Handsontable global */\nHandsontable.helper.log(1);\n';

    assert.deepEqual((await run(member, namespace)).lines, [2]);
    assert.deepEqual((await run(member, global)).lines, [2]);
  });

  it('wants a member path or a list of them', () => {
    assert.match(validateDetectRule(rule({ match: { namespaceMember: 1 } })).join(), /namespaceMember must be/);
    assert.match(validateDetectRule(rule({ match: { namespaceMember: 'a', files: ['css'] }, files: ['css'] })).join(),
      /reads js only/);
  });
});

describe('property matcher', () => {
  const pattern = rule({ match: { property: 'numericFormat.pattern' } });

  it('matches the dotted path and not a same-named key elsewhere', async() => {
    const source = `${HOT}const a = { numericFormat: { pattern: '0.00' } };\nconst b = { pattern: 'x' };\n`
      + 'const c = { format: { pattern: "y" } };\n';

    assert.deepEqual((await run(pattern, source)).lines, [2]);
  });

  it('sees through a type assertion between the keys', async() => {
    const source = `${HOT}const a = { numericFormat: { pattern: '0.00' } as object };\n`;

    assert.deepEqual((await run(pattern, source)).lines, [2]);
  });

  it('matches a JSX attribute for a one-segment path', async() => {
    const source = 'import { HotColumn } from "@handsontable/react-wrapper";\n'
      + 'const a = <HotColumn dateFormat="DD/MM/YYYY" />;\n';
    const result = await run(rule({ match: { property: 'dateFormat' } }), source, 'a.tsx');

    assert.deepEqual(result.lines, [2]);
  });

  it('matches a nested path under a JSX attribute', async() => {
    const source = 'import { HotTable } from "@handsontable/react-wrapper";\n'
      + 'const a = <HotTable loading={{ title: "<b>x</b>" }} />;\n';
    const result = await run(rule({ match: { property: 'loading.title' } }), source, 'a.tsx');

    assert.deepEqual(result.lines, [2]);
  });

  it('tests valueMatches on string literals and template literals only', async() => {
    const matcher = rule({ match: { property: 'dateFormat', valueMatches: '.' } });
    const source = `${HOT}const a = { dateFormat: 'DD/MM/YYYY' };\nconst b = { dateFormat: \`h:mm\` };\n`
      + 'const c = { dateFormat: { year: "numeric" } };\nconst d = { dateFormat: fmt };\n'
      + 'const e = { dateFormat: `${x}` };\n'; // eslint-disable-line no-template-curly-in-string

    assert.deepEqual((await run(matcher, source)).lines, [2, 3]);
  });

  it('tests valueIs on values that are not strings', async() => {
    const matcher = value => rule({ match: { property: 'opt', valueIs: value } });
    const source = `${HOT}const a = { opt: true };
const b = { opt: false };
const c = { opt: null };
const d = { opt: [1] };
const e = { opt: () => 1 };
const f = { opt() {} };
const g = { opt: { x: 1 } };
const h = { opt: 'text' };
`;
    const lines = async value => (await run(matcher(value), source)).lines;

    assert.deepEqual(await lines(true), [2]);
    assert.deepEqual(await lines(false), [3]);
    assert.deepEqual(await lines(null), [4]);
    assert.deepEqual(await lines('array'), [5]);
    assert.deepEqual(await lines('function'), [6, 7]);
    assert.deepEqual(await lines('object'), [8]);
  });

  it('rejects a valueIs it cannot test', () => {
    const problems = value => validateDetectRule(rule({ match: { property: 'opt', valueIs: value } }));

    assert.deepEqual(problems('array'), []);
    assert.match(problems('string')[0], /valueIs must be true, false, null, "array", "function", or "object"/);
    const inTemplate = value => validateDetectRule(rule({ files: ['js', 'template'],
      match: { property: 'opt', valueIs: value } }));

    assert.match(inTemplate('object')[0],
      /in a template, valueIs reads true, false, null, "array", and "function" only/);
    assert.deepEqual(inTemplate('array'), []);
    assert.deepEqual(inTemplate('function'), []);
    assert.deepEqual(inTemplate(false), []);
    assert.match(validateDetectRule(rule({ match: { property: 'opt', valueIs: true, viaReference: true } }))[0],
      /viaReference must be true, and goes with valueMatches, or with valueIs "array" or "function"/);
    assert.deepEqual(
      validateDetectRule(rule({ match: { property: 'opt', valueIs: 'array', viaReference: true } })), []);
  });

  it('follows a name to null with viaReference, reports a name it cannot follow, and never takes undefined for a name',
    async() => {
      const matcher = rule({ variableMessage: 'variable',
        match: { property: 'opt', valueIs: null, viaReference: true } });
      const kind = entry => `${entry.line}:${entry.message.startsWith('variable') ? 'variable' : 'null'}`;
      const followed = `${HOT}const holdsNull = null;
const maybe = flag ? null : 100;
const fallback = read() ?? null;
const number = 100;
const list = [1];
const a = { opt: holdsNull };
const b = { opt: maybe };
const c = { opt: fallback };
const d = { opt: number };
const e = { opt: list };
const f = { opt: undefined };
`;
      const unknown = `${HOT}const alias = holdsNull;
const g = { opt: alias };
const h = { opt: imported };
function use(param) {
  return { opt: param };
}
function shadow(undefined) {
  return { opt: undefined };
}
`;

      assert.deepEqual((await run(matcher, followed)).entries.map(kind), ['7:null', '8:null', '9:null']);
      assert.deepEqual((await run(matcher, unknown)).entries.map(kind),
        ['3:variable', '4:variable', '6:variable', '9:variable']);
    });

  it('rejects viaReference with a valueIs that has no reference to follow, and accepts null', () => {
    const problems = value => validateDetectRule(rule({
      match: { property: 'opt', valueIs: value, viaReference: true } }));

    assert.deepEqual(problems(null), []);
    assert.deepEqual(problems('function'), []);
    assert.match(problems(false)[0],
      /viaReference must be true, and goes with valueMatches, or with valueIs "array" or/);
    assert.deepEqual(validateDetectRule(rule({ match: { property: 'width', valueIs: null, in: 'column' } })), []);
    assert.match(validateDetectRule(rule({ match: { property: 'width', in: 'table' } }))[0],
      /\.in must be "option-object" or "menu-item" or "column" or "grid" or "cell"/);
  });

  it('reads a property in a column only: an object of columns, a HotColumn, a hot-column', async() => {
    const matcher = rule({ files: ['js', 'template'], match: { property: 'width', valueIs: null, in: 'column' } });
    const script = 'import Handsontable from "handsontable";\n'
      + 'import { HotTable, HotColumn } from "@handsontable/react-wrapper";\n'
      + 'new Handsontable(el, { width: null, columns: [{ width: null }, { width: 5 }] });\n'
      + 'const grid = <HotTable width={null}><HotColumn width={null} /><HotColumn width={5} /></HotTable>;\n'
      + 'const other = { width: null };\n';
    const template = '<template>\n  <hot-table :width="null">\n    <hot-column :width="null" />\n'
      + '    <hot-column :width="5" />\n  </hot-table>\n</template>\n<script setup>\n'
      + 'import { HotTable } from "@handsontable/vue3";\n</script>\n';

    assert.deepEqual((await run(matcher, script, 'a.jsx')).lines, [3, 4]);
    assert.deepEqual((await run(matcher, template, 'a.vue')).lines, [3]);
  });

  it('reads a property at the level of the grid or of a cell only', async() => {
    const grid = rule({ files: ['js', 'template'], match: { property: 'type', in: 'grid' } });
    const cell = rule({ files: ['js', 'template'], match: { property: 'type', in: 'cell' } });
    const script = 'import Handsontable from "handsontable";\n'
      + 'import { HotTable, HotColumn } from "@handsontable/react-wrapper";\n'
      + 'const hot = new Handsontable(el, {\n'
      + '  type: "numeric", columns: [{ type: "text" }], cell: [{ type: "date" }] });\n'
      + 'new Handsontable(el, { cells() { return { type: "date" }; } });\n'
      + 'const grid = <HotTable type="numeric"><HotColumn type="text" /></HotTable>;\n'
      + 'hot.setCellMeta(0, 0, "type", "text");\n'
      + 'hot.getSettings().type = "text";\n'
      + 'const other = { type: "click" };\n';
    const template = '<template>\n  <hot-table type="numeric">\n    <hot-column type="text" />\n  </hot-table>\n'
      + '</template>\n<script setup>\nimport { HotTable } from "@handsontable/vue3";\n</script>\n';

    // The grid level never reads an assignment; the cell level reads setCellMeta() and no assignment.
    assert.deepEqual((await run(grid, script, 'a.jsx')).lines, [4, 6]);
    assert.deepEqual((await run(cell, script, 'a.jsx')).lines, [4, 5, 7]);
    assert.deepEqual((await run(grid, template, 'a.vue')).lines, [2]);
    assert.deepEqual((await run(cell, template, 'a.vue')).entries, []);
  });

  it('reads a column or cell property with above only when the level above sets the key too', async() => {
    const column = rule({ files: ['js', 'template'], match: { property: 'type', in: 'column', above: 'type' } });
    const cell = rule({ files: ['js', 'template'], match: { property: 'type', in: 'cell', above: 'type' } });
    const script = 'import Handsontable from "handsontable";\n'
      + 'import { HotTable, HotColumn } from "@handsontable/react-wrapper";\n'
      + 'new Handsontable(el, { type: "numeric", columns: [{ type: "text" }] });\n'
      + 'new Handsontable(el, { columns: [{ type: "text" }] });\n'
      + 'new Handsontable(el, { columns: [{ type: "dropdown" }], cell: [{ type: "text" }] });\n'
      + 'new Handsontable(el, { cell: [{ type: "text" }] });\n'
      + 'new Handsontable(el, { ...base, columns: [{ type: "text" }] });\n'
      + 'const a = <HotTable type="numeric"><HotColumn type="text" /></HotTable>;\n'
      + 'const b = <HotTable><HotColumn type="text" /></HotTable>;\n'
      + 'const c = <HotTable settings={{ type: "numeric" }}><HotColumn type="text" /></HotTable>;\n';

    // A spread on the grid may set the key, so the column counts.
    assert.deepEqual((await run(column, script, 'a.jsx')).lines, [3, 7, 8, 10]);
    assert.deepEqual((await run(cell, script, 'a.jsx')).lines, [5]);

    // A holder the file does not show: any grid of the part that sets the key counts, and none means no match.
    const hidden = 'import Handsontable from "handsontable";\nconst columns = [{ type: "text" }];\n'
      + 'new Handsontable(el, { columns });\n';

    assert.deepEqual((await run(column, hidden)).entries, []);
    assert.deepEqual((await run(column, `${hidden}new Handsontable(el, { type: "numeric" });\n`)).lines, [2]);

    const template = typed => `<template>\n  <hot-table${typed ? ' type="numeric"' : ''}>\n`
      + '    <hot-column type="text" />\n  </hot-table>\n</template>\n<script setup>\n'
      + 'import { HotTable } from "@handsontable/vue3";\n</script>\n';

    assert.deepEqual((await run(column, template(true), 'a.vue')).lines, [3]);
    assert.deepEqual((await run(column, template(false), 'a.vue')).entries, []);
  });

  it('reads a spread of the grid object through an object literal of the file that nothing changes', async() => {
    const column = rule({ match: { property: 'type', in: 'column', above: 'type' } });
    const source = 'import Handsontable from "handsontable";\n'
      + 'const typed = { type: "numeric" };\nconst plain = { rowHeaders: true };\n'
      + 'const changed = { rowHeaders: true };\nchanged.type = "numeric";\n'
      + 'const nested = { ...typed };\nconst loopA = { ...loopB };\nconst loopB = { ...loopA };\n'
      + 'new Handsontable(el, { ...typed, columns: [{ type: "text" }] });\n'
      + 'new Handsontable(el, { ...plain, columns: [{ type: "text" }] });\n'
      + 'new Handsontable(el, { ...imported, columns: [{ type: "text" }] });\n'
      + 'new Handsontable(el, { ...changed, columns: [{ type: "text" }] });\n'
      + 'new Handsontable(el, { ...nested, columns: [{ type: "text" }] });\n'
      + 'new Handsontable(el, { ...loopA, columns: [{ type: "text" }] });\n';

    // A literal that sets the key (also through another spread), a name the tool cannot read, and a literal the file
    // changes may set it. A plain literal and objects that only spread each other do not.
    assert.deepEqual((await run(column, source)).lines, [9, 11, 12, 13]);
  });

  it('reads the level above a wrapper element through its attributes, its settings, and its columns', async() => {
    const column = rule({ match: { property: 'type', in: 'column', above: 'type' } });
    const cell = rule({ match: { property: 'type', in: 'cell', above: 'type' } });
    const script = lines => 'import { HotTable, HotColumn } from "@handsontable/react-wrapper";\n'
      + `${lines.join('\n')}\n`;

    // A spread attribute and a settings prop the tool cannot read may set the key; an untyped grid sets nothing.
    assert.deepEqual((await run(column, script([
      'const a = <HotTable {...props}><HotColumn type="text" /></HotTable>;',
      'const b = <HotTable settings={settings}><HotColumn type="text" /></HotTable>;',
      'const c = <HotTable settings={{ data }}><HotColumn type="text" /></HotTable>;',
    ]), 'a.jsx')).lines, [2, 3]);

    // The columns attribute of the grid holds the columns.
    assert.deepEqual((await run(column, script([
      'const a = <HotTable type="numeric" columns={[{ type: "text" }]} />;',
      'const b = <HotTable columns={[{ type: "text" }]} />;',
    ]), 'a.jsx')).lines, [2]);

    // A cell reads the grid and its columns: a HotColumn child, or the children of a settings literal.
    assert.deepEqual((await run(cell, script([
      'const a = <HotTable cell={[{ type: "text" }]}><HotColumn type="dropdown" /></HotTable>;',
      'const b = <HotTable cell={[{ type: "text" }]}><HotColumn data="x" /></HotTable>;',
      'const c = <HotTable settings={{ cells() { return { type: "text" }; } }}><HotColumn type="dropdown" />'
        + '</HotTable>;',
      'const d = <HotTable settings={{ cells() { return { type: "text" }; } }}><HotColumn data="x" />'
        + '</HotTable>;',
    ]), 'a.jsx')).lines, [2, 4]);
  });

  it('reads the level above a setCellMeta() call, an updateSettings() object, and a held column from the whole part',
    async() => {
      const column = rule({ match: { property: 'type', in: 'column', above: 'type' } });
      const cell = rule({ match: { property: 'type', in: 'cell', above: 'type' } });
      const grid = 'import Handsontable from "handsontable";\nconst hot = new Handsontable(el, { type: "numeric" });\n';
      const untyped = 'import Handsontable from "handsontable";\nconst hot = new Handsontable(el, {});\n';

      // setCellMeta() and setCellMetaObject() are cells; with no type above they are not reported.
      const meta = 'hot.setCellMeta(0, 0, "type", "text");\nhot.setCellMetaObject(0, 1, { type: "text" });\n';

      assert.deepEqual((await run(cell, `${grid}${meta}`)).lines, [3, 4]);
      assert.deepEqual((await run(cell, `${untyped}${meta}`)).entries, []);
      // A column of the part that sets the key is a level above a cell.
      assert.deepEqual((await run(cell, `${untyped}hot.updateSettings({ columns: [{ type: "dropdown" }] });\n${meta}`))
        .lines, [4, 5]);

      // updateSettings() merges into the settings of the constructor, so the constructor's type is above its objects.
      const update = 'hot.updateSettings({ columns: [{ type: "text" }] });\n'
        + 'hot.updateSettings({ cells() { return { type: "text" }; } });\n';

      assert.deepEqual((await run(column, `${grid}${update}`)).lines, [3]);
      assert.deepEqual((await run(cell, `${grid}${update}`)).lines, [4]);
      assert.deepEqual((await run(column, `${untyped}${update}`)).entries, []);

      // An assignment is never a column or a cell: a renderer that sets input.type, and the settings of the grid.
      const assignments = 'input.type = "checkbox";\nhot.getSettings().type = "text";\n';

      assert.deepEqual((await run(column, `${grid}${assignments}`)).entries, []);
      assert.deepEqual((await run(cell, `${grid}${assignments}`)).entries, []);

      // A held column falls back to the part: a typed wrapper element counts, a guessed grid object does not.
      const held = 'import { HotTable } from "@handsontable/react-wrapper";\n'
        + 'const columns = [{ type: "text" }];\n'
        + 'const preset = Object.assign({ type: "date", dateFormat: "YYYY-MM-DD", correctFormat: true }, overrides);\n';

      assert.deepEqual((await run(column, held, 'a.jsx')).entries, []);
      assert.deepEqual((await run(column, `${held}const a = <HotTable type="numeric" columns={columns} />;\n`, 'a.jsx'))
        .lines, [2]);
    });

  it('follows a settings name and the columns of a wrapper element to the level above', async() => {
    const column = rule({ match: { property: 'type', in: 'column', above: 'type' } });
    const cell = rule({ match: { property: 'type', in: 'cell', above: 'type' } });
    const script = lines => 'import { HotTable, HotColumn } from "@handsontable/react-wrapper";\n'
      + `${lines.join('\n')}\n`;

    // A settings name that holds an object literal is read: only the one with a type sets the key.
    assert.deepEqual((await run(column, script([
      'const plain = { licenseKey: "non-commercial-and-evaluation", colHeaders: true };',
      'const typed = { type: "numeric" };',
      'const a = <HotTable settings={plain}><HotColumn type="text" /></HotTable>;',
      'const b = <HotTable settings={typed}><HotColumn type="text" /></HotTable>;',
    ]), 'a.jsx')).lines, [5]);

    // A cell reads the columns prop of the grid, and the columns of its settings, as the columns above it.
    assert.deepEqual((await run(cell, script([
      'const a = <HotTable cells={(row, col) => ({ type: "text" })} columns={[{ type: "dropdown" }]} />;',
      'const b = <HotTable cells={(row, col) => ({ type: "text" })} settings={{ columns: [{ type: "dropdown" }] }} />;',
      'const c = <HotTable cells={(row, col) => ({ type: "text" })} columns={[{ data: "x" }]} />;',
    ]), 'a.jsx')).lines, [2, 3]);
  });

  it('reads the grid of a call on a name that holds it, with each of its updateSettings() objects', async() => {
    const column = rule({ match: { property: 'type', in: 'column', above: 'type' } });
    const cell = rule({ match: { property: 'type', in: 'cell', above: 'type' } });
    const head = 'import Handsontable from "handsontable";\n';

    // A setCellMeta() call on a grid with no type is not reported, though another grid of the part has one.
    assert.deepEqual((await run(cell, `${head}const a = new Handsontable(el1, { type: "numeric" });\n`
      + 'const b = new Handsontable(el2, { colHeaders: true });\nb.setCellMeta(0, 0, "type", "text");\n'
      + 'a.setCellMeta(0, 0, "type", "text");\n')).lines, [5]);

    // A later updateSettings() call of the same grid sets a type above the columns of its constructor; one of another
    // grid does not.
    assert.deepEqual((await run(column, `${head}const g = new Handsontable(el, { columns: [{ type: "text" }] });\n`
      + 'g.updateSettings({ type: "numeric" });\n')).lines, [2]);
    assert.deepEqual((await run(column, `${head}const g = new Handsontable(el, { columns: [{ type: "text" }] });\n`
      + 'const h = new Handsontable(el2, {});\nh.updateSettings({ type: "numeric" });\n')).entries, []);

    // An updateSettings() argument the tool cannot read may set the key.
    assert.deepEqual((await run(column, `${head}const g = new Handsontable(el, { columns: [{ type: "text" }] });\n`
      + 'g.updateSettings(next);\n')).lines, [2]);

    // Settings held in a name count like settings written in the constructor, also when two grids share them.
    assert.deepEqual((await run(column, `${head}const settings = { columns: [{ type: "text" }] };\n`
      + 'const g = new Handsontable(el, settings);\ng.updateSettings({ type: "numeric" });\n')).lines, [2]);
    assert.deepEqual((await run(column, `${head}const settings = { columns: [{ type: "text" }] };\n`
      + 'const g = new Handsontable(el, settings);\nconst h = new Handsontable(el2, settings);\n'
      + 'h.updateSettings({ type: "numeric" });\n')).lines, [2]);
    assert.deepEqual((await run(cell, `${head}const settings = { type: "numeric" };\n`
      + 'const g = new Handsontable(el, settings);\nconst h = new Handsontable(el2, {});\n'
      + 'h.setCellMeta(0, 0, "type", "text");\ng.setCellMeta(0, 0, "type", "text");\n')).lines, [6]);
  });

  it('reads an assignment to the object that a cells function returns as a cell', async() => {
    const cell = rule({ match: { property: 'type', in: 'cell', above: 'type' } });
    const grid = body => 'import Handsontable from "handsontable";\nnew Handsontable(el, {\n  type: "numeric",\n'
      + `  cells(row, col) {\n${body}\n  },\n});\n`;

    assert.deepEqual((await run(cell, grid('    const cellProperties = {};\n    cellProperties.type = "text";\n'
      + '    return cellProperties;'))).lines, [6]);
    // An object the function does not return, and an object made outside it, are not the cell.
    assert.deepEqual((await run(cell, grid('    const input = {};\n    input.type = "checkbox";\n'
      + '    return {};'))).entries, []);
    assert.deepEqual((await run(cell, grid('    shared.type = "text";\n    return shared;'))).entries, []);
    // A cells function under a grid with no type sets nothing below one.
    assert.deepEqual((await run(cell, grid('    const cellProperties = {};\n    cellProperties.type = "text";\n'
      + '    return cellProperties;').replace('  type: "numeric",\n', ''))).entries, []);
  });

  it('does not report a type equal to every type set above it', async() => {
    const column = rule({ match: { property: 'type', in: 'column', above: 'type' } });
    const cell = rule({ match: { property: 'type', in: 'cell', above: 'type' } });
    const head = 'import Handsontable from "handsontable";\n'
      + 'import { HotTable, HotColumn } from "@handsontable/react-wrapper";\n';

    assert.deepEqual((await run(column, `${head}new Handsontable(el, { type: "text", columns: [{ type: "text" }] });\n`
      + 'new Handsontable(el, { type: "text", columns: [{ type: "numeric" }] });\n'
      + 'new Handsontable(el, { type: kind, columns: [{ type: "text" }] });\n'
      + 'new Handsontable(el, { type: "text", columns: [{ type: kind }] });\n'
      + 'const a = <HotTable type="text"><HotColumn type="text" /></HotTable>;\n'
      + 'const b = <HotTable type={"text"}><HotColumn type={`numeric`} /></HotTable>;\n', 'a.jsx'))
      .lines, [4, 5, 6, 8]);

    // A cell compares with the grid and with every column above it.
    assert.deepEqual((await run(cell, `${head}const hot = new Handsontable(el, {\n`
      + '  type: "text", columns: [{ type: "text" }] });\n'
      + 'hot.setCellMeta(0, 0, "type", "text");\nhot.setCellMeta(0, 0, "type", "numeric");\n', 'a.jsx')).lines, [6]);
    assert.deepEqual((await run(cell, `${head}const hot = new Handsontable(el, {\n`
      + '  type: "text", columns: [{ type: "date" }] });\n'
      + 'hot.setCellMeta(0, 0, "type", "text");\n', 'a.jsx')).lines, [5]);
  });

  it('reads a settings binding of a hot-table that the tool cannot read as a level above in a template', async() => {
    const column = rule({ files: ['js', 'template'], match: { property: 'type', in: 'column', above: 'type' } });
    const template = binding => `<template>\n  <hot-table ${binding}>\n`
      + '    <hot-column type="text" />\n  </hot-table>\n</template>\n<script setup>\n'
      + 'import { HotTable } from "@handsontable/vue3";\n</script>\n';

    assert.deepEqual((await run(column, template(':settings="settings"'), 'a.vue')).lines, [3]);
    assert.deepEqual((await run(column, template(':settings="{ type: \'numeric\' }"'), 'a.vue')).lines, [3]);
    assert.deepEqual((await run(column, template(':settings="{ data: rows }"'), 'a.vue')).entries, []);
  });

  it('accepts above only as an option name with in "column" or "cell"', () => {
    const problems = match => validateDetectRule(rule({ match }));

    assert.deepEqual(problems({ property: 'type', in: 'column', above: 'type' }), []);
    assert.deepEqual(problems({ property: 'type', in: 'cell', above: 'type' }), []);
    assert.match(problems({ property: 'type', in: 'grid', above: 'type' })[0], /\.above must be an option name/);
    assert.match(problems({ property: 'type', above: 'type' })[0], /\.above must be an option name/);
    assert.match(problems({ property: 'type', in: 'column', above: '' })[0], /\.above must be an option name/);
  });

  it('keeps a call with argHasKey only when its argument may set one of the keys', async() => {
    const matcher = rule({ match: { call: 'update', argHasKey: ['rows', 'cols'] } });
    const source = `${HOT}const hot = new Handsontable(el, {});
const plain = { title: 'x' };
hot.update({ title: 'a' });
hot.update({ rows: 1 });
hot.update({ 'cols': 1, title: 'a' });
hot.update({ ...plain });
hot.update({ [key]: 1 });
hot.update({ title() {}, rows() {} });
hot.update(plain);
hot.update(next());
hot.update();
`;

    const [entry] = (await run(matcher, source)).entries;

    // Seven matches in one part make one entry that lists every line. A name is reported: the tool does not follow it.
    assert.deepEqual(entry.lines, [5, 6, 7, 8, 9, 10, 11]);
    assert.deepEqual(validateDetectRule(matcher), []);
    assert.match(validateDetectRule(rule({ match: { property: 'opt', argHasKey: 'rows' } }))[0],
      /unknown field "argHasKey" for the property matcher/);
    assert.match(validateDetectRule(rule({ match: { call: 'update', argHasKey: [] } }))[0],
      /argHasKey must be a key name or a list of them, and goes with call/);
  });

  it('tests only the argument at argIndex, and every argument after a spread', async() => {
    const matcher = rule({ match: { call: 'alter', argMatches: '^insert_row$', argIndex: 0 } });
    const source = `${HOT}const hot = new Handsontable(el, {});
hot.alter('insert_row', 1);
hot.alter('remove_row', 1, 1, 'insert_row');
hot.alter(...args, 'insert_row');
`;

    assert.deepEqual((await run(matcher, source)).lines, [3, 5]);
    assert.deepEqual(validateDetectRule(matcher), []);
    assert.match(validateDetectRule(rule({ match: { call: 'alter', argIndex: 0 } }))[0],
      /argIndex must be a whole number from 0, and goes with argMatches/);
  });

  it('keeps a call with argSetsKey only when its first argument certainly sets one of the keys', async() => {
    const matcher = rule({ match: { call: 'open', argSetsKey: ['pageX', 'pageY'] } });
    const source = `${HOT}const hot = new Handsontable(el, {});
const at = { pageX: 1, pageY: 2 };
hot.open({ pageX: 1 });
hot.open(at);
hot.open({ top: 1 });
hot.open(event);
hot.open({ ...event });
hot.open();
hot.open({ top: 1 }, { pageX: 1 });
`;

    assert.deepEqual((await run(matcher, source)).lines, [4, 5]);
    assert.deepEqual(validateDetectRule(matcher), []);
    assert.match(validateDetectRule(rule({ match: { call: 'open', argSetsKey: [] } }))[0],
      /argSetsKey must be a key name or a list of them, and goes with call/);
  });

  it('keeps a call with argIsCall only when its first argument is the result of that call', async() => {
    const matcher = rule({ match: { call: 'open', argIsCall: 'getBoundingClientRect' } });
    const source = `${HOT}const hot = new Handsontable(el, {});
const rect = button.getBoundingClientRect();
hot.open(button.getBoundingClientRect());
hot.open(rect);
hot.open(other());
hot.open(event);
hot.open({ top: 1 }, rect);
`;

    assert.deepEqual((await run(matcher, source)).lines, [4, 5]);
    assert.deepEqual(validateDetectRule(matcher), []);
    assert.match(validateDetectRule(rule({ match: { call: 'open', argIsCall: '' } }))[0],
      /argIsCall must be a function name or a list of them, and goes with call/);
  });

  it('keeps a call with maxArgs only when it certainly passes no more arguments', async() => {
    const matcher = rule({ match: { call: 'open', maxArgs: 1 } });
    const source = `${HOT}const hot = new Handsontable(el, {});
hot.open(a);
hot.open(a, b);
hot.open(...list);
hot.open();
`;

    assert.deepEqual((await run(matcher, source)).lines, [3, 6]);
    assert.deepEqual(validateDetectRule(matcher), []);
    assert.match(validateDetectRule(rule({ match: { call: 'open', maxArgs: -1 } }))[0],
      /maxArgs must be a whole number from 0, and goes with call/);
  });

  it('keeps a call with minArgs only when it may pass that many arguments', async() => {
    const matcher = rule({ match: { call: 'open', minArgs: 2 } });
    const source = `${HOT}const hot = new Handsontable(el, {});
hot.open(a);
hot.open(a, b);
hot.open(...list);
hot.open();
`;

    assert.deepEqual((await run(matcher, source)).lines, [4, 5]);
    assert.deepEqual(validateDetectRule(matcher), []);
    assert.match(validateDetectRule(rule({ match: { call: 'open', minArgs: '2' } }))[0],
      /minArgs must be a whole number from 0, and goes with call/);
  });

  it('matches without valueMatches whatever the value is', async() => {
    const source = `${HOT}const a = { dateFormat: fmt };\nconst b = { dateFormat() {} };\n`;

    assert.deepEqual((await run(rule({ match: { property: 'dateFormat' } }), source)).lines, [2, 3]);
  });

  it('needs the value to be an object with withKey', async() => {
    const matcher = rule({ match: { property: 'formulas', withKey: 'engine' } });
    const source = `${HOT}const a = { formulas: { engine: HyperFormula } };\nconst b = { formulas: true };\n`
      + 'const c = { formulas: { sheetName: "x" } };\n';

    assert.deepEqual((await run(matcher, source)).lines, [2]);
  });

  it('takes a list of paths', async() => {
    const matcher = rule({ match: { property: ['colHeaders', 'rowHeaders'] } });
    const source = `${HOT}const a = { colHeaders: true, rowHeaders: true };\n`;

    assert.deepEqual((await run(matcher, source)).lines, [2]);
  });

  it('keeps a Handsontable-less file silent by default and a hot file noisy', async() => {
    const matcher = rule({ match: { property: 'pattern' } });

    assert.deepEqual((await run(matcher, '// Handsontable\nconst a = { pattern: "x" };\n')).lines, []);
    assert.deepEqual((await run(matcher, `${HOT}const a = { pattern: 'x' };\n`)).lines, [2]);
    assert.deepEqual((await run(rule({ requires: 'none', match: { property: 'pattern' } }),
      '// Handsontable\nconst a = { pattern: "x" };\n')).lines, [2]);
  });

  it('requires an option object with in: option-object', async() => {
    const matcher = rule({ requires: 'none', match: { property: 'dateFormat', in: 'option-object' } });
    const inGrid = `${HOT}new Handsontable(el, { columns: [{ type: 'date', dateFormat: 'a' }] });\n`;
    const inColumnsOfSettings = `${HOT}const columns = [{ dateFormat: 'a' }];\nnew Handsontable(el, { columns });\n`;
    const elsewhere = `${HOT}const unrelated = { dateFormat: 'a' };\n`;

    assert.deepEqual((await run(matcher, inGrid)).lines, [2]);
    assert.deepEqual((await run(matcher, inColumnsOfSettings)).lines, [2]);
    assert.deepEqual((await run(matcher, elsewhere)).lines, []);
  });

  it('applies the rule-level requires: option-object to property matchers', async() => {
    const matcher = rule({ requires: 'option-object', match: { property: 'dateFormat' } });
    const elsewhere = `${HOT}const unrelated = { dateFormat: 'a' };\n`;

    assert.deepEqual((await run(matcher, elsewhere)).lines, []);
  });
});

describe('property matcher in templates and in dynamic forms', () => {
  const pattern = rule({ files: ['js', 'template'], match: { property: 'numericFormat.pattern' } });
  const format = rule({
    files: ['js', 'template'],
    requires: 'option-object',
    match: { property: 'dateFormat', valueMatches: '.' },
  });

  it('is valid for js and template files, and still not for css', () => {
    assert.deepEqual(validateDetectRule(pattern), []);
    assert.match(validateDetectRule(rule({ match: { property: 'a' }, files: ['js', 'css'] })).join(), /reads js only/);
  });

  it('reports a wrapper tag whose attribute binds the option, in kebab-case and camel-case', async() => {
    const source = [
      '<template>',
      '  <hot-column :numeric-format="{ pattern: \'0.0\' }" />',
      '  <HotColumn numericFormat="{ culture: \'de\' }" />',
      '  <hot-column :numeric-format="fmt" />',
      '  <div :numeric-format="{ pattern: 1 }" />',
      '</template>',
      '<script>import Handsontable from \'handsontable\';</script>',
      '',
    ].join('\n');

    assert.deepEqual((await run(pattern, source, 'a.vue')).lines, [2, 4]);
  });

  it('applies valueMatches to the attribute value of a template', async() => {
    const source = '<hot-column date-format="DD/MM/YYYY"></hot-column>\n<hot-column [dateFormat]="fmt"></hot-column>\n'
      + '<hot-column date-format></hot-column>\n';

    assert.deepEqual((await run(format, source, 'a.html')).lines, [1, 2]);
  });

  it('reports assignments and setCellMeta in a Handsontable file, and nothing in another file', async() => {
    const source = `${HOT}column.numericFormat = { pattern: '0.0' };\ncolumn.numericFormat = { culture: 'de' };\n`
      + 'column.numericFormat.pattern = 1;\nhot.setCellMeta(0, 0, \'numericFormat\', { pattern: 2 });\n'
      + 'hot.setCellMetaObject(0, 0, { numericFormat: { pattern: 3 } });\nother.pattern = 1;\n';

    assert.deepEqual((await run(pattern, source)).lines, [2, 4, 5, 6]);
    assert.deepEqual((await run(pattern, source.replace(HOT, '// x\n'))).lines, []);
  });

  it('applies valueMatches to the assigned value', async() => {
    const source = `${HOT}cell.dateFormat = 'DD.MM.YYYY';\ncell.dateFormat = format;\n`
      + 'hot.setCellMeta(0, 0, \'dateFormat\', \'MM/DD\');\n';

    assert.deepEqual((await run(format, source)).lines, [2, 4]);
  });
});

describe('siblingKey and annotatedObject matchers', () => {
  const sibling = rule({ match: { property: 'pattern', siblingKey: 'culture' } });
  const annotated = rule({ match: { annotatedObject: 'NumericFormatOptions' } });

  it('matches a property whose object also sets the sibling key, and a JSX element with both attributes', async() => {
    const source = `${HOT}const fmt = { pattern: '0,0', culture: 'de-DE' };\nconst only = { pattern: 'x' };\n`
      + 'const sheet = <Sheet pattern="a" culture="b" />;\nconst other = <Sheet pattern="a" />;\n';

    assert.deepEqual((await run(sibling, source, 'a.tsx')).lines, [2, 4]);
  });

  it('skips an object or element whose sibling is set to false or null when siblingValueIsNot says so', async() => {
    const off = rule({ match: { property: 'pattern', siblingKey: 'culture', siblingValueIsNot: [false, null] } });
    const source = `${HOT}const on = { pattern: '0', culture: true };\nconst no = { pattern: '0', culture: false };\n`
      + 'const nothing = { pattern: \'0\', culture: null };\nconst listed = { pattern: \'0\', culture: [1] };\n'
      + 'const again = { culture: true, pattern: \'0\', culture: false };\n'
      + 'const bare = <Sheet pattern="a" culture />;\nconst off2 = <Sheet pattern="a" culture={false} />;\n';

    assert.deepEqual((await run(off, source, 'a.tsx')).lines, [2, 5, 7]);
  });

  it('validates siblingValueIsNot', () => {
    assert.match(validateDetectRule(rule({ match: { property: 'a', siblingValueIsNot: false } })).join(),
      /siblingValueIsNot/);
    const withKey = siblingValueIsNot => rule({ match: { property: 'a', siblingKey: 'b', siblingValueIsNot } });

    assert.match(validateDetectRule(withKey(true)).join(), /siblingValueIsNot/);
    assert.deepEqual(validateDetectRule(withKey([false])), []);
  });

  it('does not read a template or take a dotted path', async() => {
    assert.deepEqual((await run(rule({ files: ['js', 'template'], match: sibling.match }),
      '<hot-column pattern="0" culture="x"></hot-column>\n', 'a.html')).lines, []);
    assert.match(validateDetectRule(rule({ match: { property: 'a.b', siblingKey: 'c' } })).join(), /siblingKey/);
  });

  it('matches an object literal that a type annotation, as, or satisfies names', async() => {
    const source = [
      `${HOT}const a: NumericFormatOptions = { pattern: '0' };`,
      'const b = { pattern: \'0\' } as Handsontable.NumericFormatOptions;',
      'const c = { pattern: \'0\' } satisfies NumericFormatOptions;',
      'const d: Other = { pattern: \'0\' };',
      'const e: NumericFormatOptions = makeOne();',
      '',
    ].join('\n');

    assert.deepEqual((await run(annotated, source)).lines, [2, 3, 4]);
  });
});

const listOfHooks = value => (Array.isArray(value) ? value : [value]);

describe('withoutSiblingKey, the <hook> property, and a conditional null', () => {
  const lacking = rule({ match: { property: 'type', valueMatches: '^date$', withoutSiblingKey: 'dateFormat' } });
  const hookNull = rule({ match: { property: '<hook>', valueIs: null } });

  it('matches an object or element that certainly lacks the key, and not one a spread may fill', async() => {
    const source = `${HOT}const base = { width: 1 };\nconst withFormat = { dateFormat: 'x' };\n`
      + 'const a = { type: \'date\' };\nconst b = { type: \'date\', dateFormat: \'x\' };\n'
      + 'const c = { type: \'date\', ...base };\nconst d = { type: \'date\', ...withFormat };\n'
      + 'const e = { type: \'date\', ...unknown };\nconst f = { type: \'date\', [key]: 1 };\n'
      + 'const g = <Col type="date" />;\nconst h = <Col type="date" dateFormat="x" />;\n'
      + 'const i = <Col type="date" {...p} />;\n';

    assert.deepEqual((await run(lacking, source, 'a.tsx')).lines, [4, 6, 10]);
  });

  it('does not match a column inside a grid or an element that sets the key for all of them', async() => {
    const grid = `${HOT}new Handsontable(el, { dateFormat: 'x', columns: [{ type: 'date' }] });\n`
      + 'new Handsontable(el, { columns: [{ type: \'date\' }] });\n'
      + 'const a = <HotTable dateFormat="x"><HotColumn type="date" /></HotTable>;\n'
      + 'const b = <HotTable><HotColumn type="date" /></HotTable>;\n';

    assert.deepEqual((await run(rule({ requires: 'hot-file', match: lacking.match }), grid, 'a.tsx')).lines, [3, 5]);
  });

  it('does not read a template, an assignment, or a dotted path, and says so', async() => {
    assert.deepEqual((await run(rule({ files: ['js', 'template'], match: lacking.match }),
      '<hot-column type="date"></hot-column>\n', 'a.html')).lines, []);
    assert.deepEqual((await run(lacking, `${HOT}column.type = 'date';\n`)).lines, []);
    assert.match(validateDetectRule(rule({ match: { property: 'a.b', withoutSiblingKey: 'c' } })).join(),
      /withoutSiblingKey/);
    assert.match(validateDetectRule(rule({ match: { property: 'a', siblingKey: 'b', withoutSiblingKey: 'c' } })).join(),
      /withoutSiblingKey/);
  });

  it('stops at a const object that the file changes, because the spread may then carry the key', async() => {
    const source = `${HOT}const base = { width: 1 };\nbase.dateFormat = 'x';\nconst a = { type: 'date', ...base };\n`;

    assert.deepEqual((await run(lacking, source)).lines, []);
  });

  it('takes <hook> for every registered hook, with a null or a conditional that can be null', async() => {
    const source = `${HOT}const a = { afterChange: null };\nconst b = { beforeKeyDown: on ? fn : null };\n`
      + 'const c = { afterSelection: fn ?? null };\nconst d = { afterChange: fn };\nconst e = { colHeaders: null };\n'
      + 'const f = { notAHook: null };\nconst g = { afterRender: undefined };\n';

    assert.deepEqual((await run({ ...hookNull, requires: 'hot-file' }, source)).lines, [2, 3, 4]);
  });

  it('keeps a hook list that is well formed and holds every hook a rule names', async(t) => {
    const names = JSON.parse(await readFile(new URL('../src/lib/hook-names.json', import.meta.url), 'utf8'));
    const hooksOf = match => [...listOfHooks(match.hook ?? []), ...(match.anyOf ?? match.allOf ?? []).flatMap(hooksOf)];
    const named = (await loadManifests(VERSIONS_DIR)).flatMap(manifest => manifest.rules)
      .filter(item => item.kind === 'detect').flatMap(item => hooksOf(item.match));

    assert.ok(names.length > 100 && names.every(name => /^[a-z][A-Za-z]+$/.test(name)));
    assert.equal(new Set(names).size, names.length);
    assert.deepEqual(named.filter(name => !names.includes(name)), [], 'a rule names a hook that the list lacks');

    // The list is a copy of `REGISTERED_HOOKS` in the core, which another team changes. A difference is a note for
    // whoever keeps the copy, never a failure here.
    const constants = await readFile(new URL('../../handsontable/src/core/hooks/constants.ts', import.meta.url), 'utf8')
      .catch(() => null);
    const registered = constants === null ? null : /REGISTERED_HOOKS = \[([\s\S]*?)\](?: as const)?;/.exec(constants);

    if (registered) {
      const listed = [...registered[1].matchAll(/^\s*'([A-Za-z]+)',/gm)].map(match => match[1]);
      const missing = listed.filter(name => !names.includes(name));
      const extra = names.filter(name => !listed.includes(name));

      if (missing.length > 0 || extra.length > 0) {
        t.diagnostic(`hook-names.json differs from REGISTERED_HOOKS of the core. Missing: ${missing.join(', ') || '-'}.`
          + ' '
          + `Not registered any more: ${extra.join(', ') || '-'}. Update the copy when convenient.`);
      }
    }
  });
});

describe('call matcher', () => {
  it('matches a method by name and tests argMatches inside nested arguments', async() => {
    const matcher = rule({ requires: 'none', match: { call: 'dispatchEvent', argMatches: '^mousedown$', flags: 'i' } });
    const source = `${HOT}a.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));\n`
      + 'a.dispatchEvent(new MouseEvent("MouseDown"));\na.dispatchEvent(new MouseEvent("mouseup"));\n'
      + 'b.dispatchEvent(new CustomEvent("x", { detail: "mousedown" }));\n';

    assert.deepEqual((await run(matcher, source)).lines, [2, 3, 5]);
  });

  it('takes a list of names and an optional-call form', async() => {
    const matcher = rule({ requires: 'none', match: { call: ['trigger', 'simulate'], argMatches: 'click' } });
    const source = `${HOT}$(a).trigger('click');\nsimulate(a, 'click');\na?.trigger('click');\n`;

    assert.deepEqual((await run(matcher, source)).lines, [2, 3, 4]);
  });

  it('checks the receiver by text and by confirmed instance', async() => {
    const byText = rule({ requires: 'none', match: { call: 'mouseDown', receiver: 'fireEvent' } });
    const byInstance = rule({ match: { call: 'refreshDimensions', receiver: 'instance' } });
    const text = `${HOT}fireEvent.mouseDown(a);\nuserEvent.mouseDown(a);\nmouseDown(a);\n`;
    const instance = `${HOT}const hot = new Handsontable(el, {});\nhot.refreshDimensions();\n`
      + 'other.refreshDimensions();\n';

    assert.deepEqual((await run(byText, text)).lines, [2]);
    assert.deepEqual((await run(byInstance, instance)).lines, [3]);
  });

  it('checks the receiver by the plugin it holds', async() => {
    const matcher = rule({ match: { call: 'show', receiver: { plugin: 'loading' } } });
    const source = `${HOT}const hot = new Handsontable(el, {});\n`
      + 'const loading = hot.getPlugin(\'loading\');\nconst dialog = hot.getPlugin(\'dialog\');\n'
      + 'loading.show(1);\n'
      + 'dialog.show(2);\n'
      + 'hot.getPlugin(\'loading\').show(3);\n'
      + 'hot.getPlugin(\'Loading\')?.show(4);\n'
      + 'hot.getPlugin(\'dialog\').show(5);\n'
      + 'toast.show(6);\n'
      + 'show(7);\n'
      + 'let maybe = flag ? hot.getPlugin(\'loading\') : other;\nmaybe.show(8);\n'
      + 'class A { constructor() { this.loading = hot.getPlugin(\'loading\'); } run() { this.loading.show(9); } }\n';

    assert.deepEqual((await run(matcher, source)).lines, [5, 7, 8, 13, 14]);
  });

  it('takes a list of plugin keys in the receiver', async() => {
    const matcher = rule({ match: { call: 'show', receiver: { plugin: ['loading', 'dialog'] } } });
    const source = `${HOT}const hot = new Handsontable(el, {});\nhot.getPlugin('dialog').show(1);\n`
      + 'hot.getPlugin(\'loading\').show(2);\nhot.getPlugin(\'copyPaste\').show(3);\n';

    assert.deepEqual((await run(matcher, source)).lines, [3, 4]);
  });
});

describe('hook matcher', () => {
  const hooks = rule({ match: { hook: ['beforeColumnMove', 'afterColumnMove'] } });

  it('finds an option key, addHook, addHookOnce, and Handsontable.hooks.add', async() => {
    const source = `${HOT}const hot = new Handsontable(el, { afterColumnMove() {}, data: [] });\n`
      + 'hot.addHook("beforeColumnMove", f);\nhot.addHookOnce("afterColumnMove", f);\n'
      + 'Handsontable.hooks.add("afterColumnMove", f);\nHandsontable.hooks.once("beforeColumnMove", f);\n'
      + 'hot.addHook("afterColumnSort", f);\n';

    assert.deepEqual((await run(hooks, source)).lines, [2, 3, 4, 5, 6]);
  });

  it('finds a JSX prop and ignores the name in an unrelated object', async() => {
    const source = 'import { HotTable } from "@handsontable/react-wrapper";\n'
      + 'const a = <HotTable afterColumnMove={f} />;\nconst b = { afterColumnMove: 1 };\n'
      + 'const c = <div afterColumnMove={f} />;\n';

    assert.deepEqual((await run(hooks, source, 'a.tsx')).lines, [2]);
  });

  it('finds addHook through an optional chain', async() => {
    const source = `${HOT}ref.current?.hotInstance?.addHook('afterColumnMove', f);\n`;

    assert.deepEqual((await run(hooks, source)).lines, [2]);
  });

  it('ignores addHook on a name that is not listed', async() => {
    assert.deepEqual((await run(hooks, `${HOT}hot.addHook('afterRender', f);\n`)).lines, []);
  });
});

describe('string, selector, and regex matchers', () => {
  it('string tests string literals and template text, not identifiers or comments', async() => {
    const matcher = rule({ match: { string: 'pika-single' } });
    const source = `${HOT}// pika-single\nconst pikaSingle = 1;\nq('.pika-single');\nq(\`.pika-single \${x}\`);\n`;

    assert.deepEqual((await run(matcher, source)).lines, [4, 5]);
  });

  it('selector tests stylesheet rule selectors, not declarations or comments', async() => {
    const matcher = rule({ files: ['css'], requires: 'none', match: { selector: '\\.ht-grid\\s*>' } });
    const source = '/* .ht-grid > .a */\n.ht-grid > .b {\n  content: ".ht-grid > .c";\n}\n'
      + '@media print {\n  .ht-grid > .d {}\n}\n';
    const result = await run(matcher, source, 'a.css');

    assert.deepEqual(result.lines, [2, 6]);
  });

  it('selector reads the raw text of a template and the strings of js', async() => {
    const matcher = rule({ files: ['js', 'template'], requires: 'none', match: { selector: 'pika-single' } });

    assert.deepEqual((await run(matcher, '<div class="pika-single"></div>\n<style>.pika-single {}</style>\n',
      'a.html')).lines, [1, 2]);
    assert.deepEqual((await run(matcher, `${HOT}q('.pika-single');\n`)).lines, [2]);
  });

  it('regex reports a line per hit in raw text, comments included', async() => {
    const matcher = rule({ files: ['css', 'template'], match: { regex: 'ht-grid' } });

    assert.deepEqual((await run(matcher, '/* ht-grid */\na {}\n.ht-grid {}\n', 'a.css')).lines, [1, 3]);
    assert.deepEqual((await run(matcher, '<div class="ht-grid"></div>', 'a.html')).lines, [1]);
  });
});

describe('missingOption matcher', () => {
  const license = rule({ match: { missingOption: 'licenseKey' } });

  it('reports a constructor object and a one-hop variable without the key', async() => {
    const source = `${HOT}new Handsontable(el, { data: [] });\nconst s = { data: [] };\nnew Handsontable(el, s);\n`
      + 'new Handsontable(el, { licenseKey: "k" });\n';

    assert.deepEqual((await run(license, source)).lines, [2, 3]);
  });

  it('skips a spread, a computed key, updateSettings, and an annotated object', async() => {
    const source = `${HOT}new Handsontable(el, { ...base });\nnew Handsontable(el, { [k]: 1 });\n`
      + 'hot.updateSettings({ data: [] });\nconst a: Handsontable.GridSettings = { data: [] };\n';

    assert.deepEqual((await run(license, source)).lines, []);
  });

  it('merges the attributes and the settings object of a HotTable element', async() => {
    const wrapper = 'import { HotTable } from "@handsontable/react-wrapper";\n';
    const lines = async source => (await run(license, `${wrapper}${source}`, 'a.tsx')).lines;

    assert.deepEqual(await lines('const a = <HotTable data={d} />;\n'), [2]);
    assert.deepEqual(await lines('const a = <HotTable licenseKey="k" />;\n'), []);
    assert.deepEqual(await lines('const a = <HotTable settings={{ data: [] }} />;\n'), [2]);
    assert.deepEqual(await lines('const a = <HotTable settings={{ licenseKey: "k" }} />;\n'), []);
    assert.deepEqual(await lines('const s = { data: [] };\nconst a = <HotTable settings={s} />;\n'), [3]);
    assert.deepEqual(await lines('const s = { licenseKey: "k" };\nconst a = <HotTable settings={s} />;\n'), []);
    assert.deepEqual(await lines('const a = <HotTable {...props} />;\n'), []);
    assert.deepEqual(await lines('const a = <HotTable settings={make()} />;\n'), []);
    assert.deepEqual(await lines('const a = <HotTable settings={{ ...base }} />;\n'), []);
  });

  it('skips a file that matches unlessFileMatches', async() => {
    const matcher = rule({ match: { missingOption: 'licenseKey', unlessFileMatches: 'HOT_GLOBAL_CONFIG' } });

    assert.deepEqual((await run(matcher, `${HOT}// HOT_GLOBAL_CONFIG\nnew Handsontable(el, {});\n`)).lines, []);
    assert.deepEqual((await run(matcher, `${HOT}new Handsontable(el, {});\n`)).lines, [2]);
  });

  it('needs one of whenAnyKey, and a matching string with whenValueMatches', async() => {
    const matcher = rule({
      match: { missingOption: 'sanitizer', whenAnyKey: ['colHeaders', 'contextMenu'], whenValueMatches: '<[a-z]' },
    });
    const source = `${HOT}new Handsontable(el, { colHeaders: ['<b>a</b>'] });\n`
      + 'new Handsontable(el, { colHeaders: ["a"] });\nnew Handsontable(el, { colHeaders: true });\n'
      + 'new Handsontable(el, { contextMenu: { items: { x: { name: "<i>x</i>" } } } });\n'
      + 'new Handsontable(el, { colHeaders: ["<b>a</b>"], sanitizer: s });\nnew Handsontable(el, { data: [] });\n'
      + 'new Handsontable(el, { colHeaders: headers() });\n';

    assert.deepEqual((await run(matcher, source)).lines, [2, 5]);
  });
});

describe('compound matchers', () => {
  it('allOf reports the first matcher only when every other matcher matches in the part', async() => {
    const matcher = rule({
      requires: 'none',
      match: { allOf: [{ call: 'trigger', argMatches: 'mousedown' }, { regex: 'thead' }] },
    });

    assert.deepEqual((await run(matcher, `${HOT}a.trigger('mousedown');\nq('thead th');\n`)).lines, [2]);
    assert.deepEqual((await run(matcher, `${HOT}a.trigger('mousedown');\n`)).lines, []);
  });

  it('anyOf reports every child, once per line', async() => {
    const matcher = rule({ match: { anyOf: [{ property: 'a' }, { property: 'b' }] } });

    assert.deepEqual((await run(matcher, `${HOT}const x = { a: 1, b: 2 };\nconst y = { b: 3 };\n`)).lines, [2, 3]);
  });
});

describe('rule gates and merging', () => {
  it('skips a part whose text matches unlessFileMatches, for any matcher', async() => {
    const detectRule = rule({
      files: ['css', 'js'],
      match: { selector: '\\.pika-single' },
      unlessFileMatches: 'pikaday',
    });
    const css = '.pika-single { color: red; }\n';

    assert.deepEqual((await run(detectRule, css, 'a.css')).lines, [1]);
    assert.deepEqual((await run(detectRule, `/* pikaday recipe */\n${css}`, 'a.css')).lines, []);
    assert.deepEqual((await run(rule({ match: { string: 'x' }, unlessFileMatches: 'skipme' }),
      `${HOT}const a = 'x'; // skipme\n`)).lines, []);
  });

  it('rejects a gate that is not a regular expression and a mergeKey that is not a string', () => {
    assert.match(validateDetectRule(rule({ match: { string: 'a' }, unlessFileMatches: '(' }))[0],
      /"unlessFileMatches" is not a valid regular expression/);
    assert.match(validateDetectRule(rule({ match: { string: 'a' }, unlessFileMatches: 1 }))[0],
      /"unlessFileMatches" must be a string/);
    assert.match(validateDetectRule(rule({ match: { string: 'a' }, mergeKey: 1 }))[0], /"mergeKey" must be a string/);
  });

  it('lets two rules with one mergeKey report a spot once, with the earliest rule', async() => {
    const shared = { files: ['css'], mergeKey: 'p' };
    const first = rule({ ...shared, id: 'x/one', match: { selector: '\\.pika-' }, message: 'old' });
    const second = rule({ ...shared, id: 'x/two', match: { selector: '\\.pika-single' }, message: 'new' });
    const plan = {
      versions: [{ version: 'x', rules: [first, second] }],
      rulesById: new Map([[first.id, first], [second.id, second]]),
    };
    const { entries } = await transformFile({ filePath: 'a.css', source: '.pika-single {}\n.pika-next {}\n', plan });

    assert.deepEqual(entries.map(entry => [entry.ruleId, entry.line, entry.message]), [
      ['x/one', 1, 'old'],
      ['x/one', 2, 'old'],
    ]);
  });
});

describe('reporting', () => {
  it('reports each match with the rule severity, message, and a line', async() => {
    const result = await run(rule({ severity: 'warning', message: 'Look here.', match: { property: 'a' } }),
      `${HOT}const x = { a: 1 };\n`);

    assert.deepEqual(result.entries.map(({ severity, message, line }) => ({ severity, message, line })), [
      { severity: 'warning', message: 'Look here.', line: 2 },
    ]);
    assert.equal(result.changed, false);
  });

  it(`lists up to ${COLLAPSE_AFTER} matches and collapses more into one entry with a count`, async() => {
    const matcher = rule({ match: { property: 'a' } });
    const declaration = (_, index) => `const x${index} = { a: 1 };\n`;
    const lines = count => `${HOT}${Array.from({ length: count }, declaration).join('')}`;
    const few = await run(matcher, lines(COLLAPSE_AFTER));
    const many = await run(matcher, lines(COLLAPSE_AFTER + 1));

    assert.equal(few.entries.length, COLLAPSE_AFTER);
    assert.equal(many.entries.length, 1);
    assert.equal(many.entries[0].line, 2);
    assert.match(many.entries[0].message, new RegExp(`${COLLAPSE_AFTER + 1} matches`));
    assert.deepEqual(many.entries[0].lines, [2, 3, 4, 5, 6, 7]);
    assert.doesNotMatch(many.entries[0].message, /Only the first/);
  });

  it('adds the rule fact once when the rule matches, and not otherwise', async() => {
    const matcher = rule({ emitsFact: 'uses-thing', match: { property: 'a' } });
    const facts = new Set();

    await run(matcher, `${HOT}const x = { b: 1 };\n`, 'src/a.ts', facts);
    assert.equal(facts.size, 0);

    await run(matcher, `${HOT}const x = { a: 1 };\n`, 'src/a.ts', facts);
    assert.deepEqual([...facts].sort(), ['uses-thing', 'uses-thing@src']);
  });

  it('gives a match in the value of `export default` a line and a marker', async() => {
    const detectRule = rule({ match: { call: 'getCopyableData' } });
    const plan = {
      versions: [{ version: 'x', rules: [detectRule] }],
      rulesById: new Map([[detectRule.id, detectRule]]),
    };
    const source = `${HOT}const hot = new Handsontable(el, {});\nexport default hot.getCopyableData(0, 0, 1, 1);\n`;
    const result = await transformFile({ filePath: 'a.js', source, plan, facts: new Set(), options: {} });

    assert.deepEqual(result.entries.map(entry => entry.line), [3]);
    assert.equal(result.entries[0].marked, true);
    assert.match(result.output, /\/\/ TODO\(handsontable-codemod x\/r\): m\.\nexport default hot\.getCopyableData/);
  });

  it('never edits a file', async() => {
    const source = `${HOT}const x = { a: 1 };\n`;
    const result = await run(rule({ match: { property: 'a' } }), source);

    assert.equal(result.output, source);
  });
});

describe('shipped rules on realistic input', () => {
  /**
   * Run every rule of a version over a file.
   *
   * @param {string} version Version directory.
   * @param {string} filePath File name.
   * @param {string} source File text.
   * @returns {Promise<{skipped: string|null, entries: object[]}>} The outcome.
   */
  async function runVersion(version, filePath, source) {
    const manifest = await loadManifest(join(VERSIONS_DIR, version));

    return transformFile({ filePath, source, plan: buildPlan([manifest]), options: { markers: false } });
  }

  it('reports nothing for the same names in a file that does not use Handsontable', async() => {
    const source = await readFile(join(VERSIONS_DIR, '18.0.0', '__fixtures__', 'detect-negative-non-hot', 'input.ts'),
      'utf8');
    const result = await runVersion('18.0.0', 'input.ts', source);

    assert.equal(result.skipped, null, 'the precheck must let the file through, or the test proves nothing');
    assert.deepEqual(result.entries, []);
  });

  it('reports nothing for stylesheet selectors that fit the 18.0 structure', async() => {
    const source = await readFile(join(VERSIONS_DIR, '18.0.0', '__fixtures__', 'detect-negative-css', 'input.css'),
      'utf8');
    const result = await runVersion('18.0.0', 'input.css', source);

    assert.equal(result.skipped, null);
    assert.deepEqual(result.entries, []);
  });

  it('reports nothing for grids whose keys a spread or a computed key hides', async() => {
    const source = await readFile(join(VERSIONS_DIR, '18.1.0', '__fixtures__', 'detect-license-key-negative',
      'input.ts'), 'utf8');
    const result = await runVersion('18.1.0', 'input.ts', source);

    assert.equal(result.skipped, null);
    assert.deepEqual(result.entries, []);
  });

  it('reports the 18.0 rules in an Angular template and a plain page', async() => {
    const result = await runVersion('18.0.0', 'a.component.html',
      '<style>\n  .ht-grid > .handsontable { border: 0; }\n  .pika-single { top: 0; }\n</style>\n'
      + '<hot-table></hot-table>\n');

    assert.deepEqual(result.entries.map(entry => [entry.ruleId, entry.line]), [
      ['18.0.0/wrapper-dom-selectors', 2],
      ['18.0.0/pikaday-leftovers', 3],
    ]);
  });
});

describe('sanitizer custom rules', () => {
  const SOURCE = '18.1.0/sanitizer-source';
  const NEW_SOURCES = '18.1.0/sanitizer-new-sources';

  /**
   * Run the two sanitizer rules over a file.
   *
   * @param {string} source File text.
   * @param {string} [filePath] File name.
   * @returns {Promise<{output: string, changed: boolean, entries: object[]}>} The outcome.
   */
  async function runSanitizer(source, filePath = 'a.ts') {
    const manifest = await loadManifest(join(VERSIONS_DIR, '18.1.0'));
    const plan = buildPlan([manifest], [SOURCE, NEW_SOURCES]);

    return transformFile({ filePath, source, plan, options: { markers: false } });
  }

  /**
   * Wrap a sanitizer function in a grid configuration.
   *
   * @param {string} sanitizer The function text.
   * @returns {string} A file.
   */
  const grid = sanitizer => `${HOT}new Handsontable(el, { licenseKey: 'k', sanitizer: ${sanitizer} });\n`;

  it('reports an innerHTML test that sits next to a header test as redundant and edits nothing', async() => {
    const sources = [
      '(c, s) => (s === "innerHTML" || s === "header" ? a(c) : b(c))',
      '(c, s) => (s === "password" || s === "innerHTML" || s === "header" ? a(c) : b(c))',
      '(c, s) => { switch (s) { case "header": case "innerHTML": return a(c); default: return c; } }',
      '(c, s) => { switch (s) { case "innerHTML": case "header": return a(c); default: return c; } }',
      '(c, s) => (["header", "innerHTML"].includes(s) ? a(c) : b(c))',
    ];

    for (const sanitizer of sources) {
      const result = await runSanitizer(grid(sanitizer));
      const entry = result.entries.find(item => item.ruleId === SOURCE && /innerHTML/.test(item.message));

      assert.equal(result.changed, false, sanitizer);
      assert.equal(result.output, grid(sanitizer), sanitizer);
      assert.match(entry.message, /already handles 'header'/, sanitizer);
      assert.equal(result.entries.filter(item => item.severity === 'changed').length, 0, sanitizer);
    }
  });

  it('reports every other innerHTML test without the redundant wording and edits nothing', async() => {
    const sources = [
      '(c, s) => (s === "innerHTML" ? a(c) : b(c))',
      '(c, s) => (s !== "innerHTML" ? a(c) : b(c))',
      '(c, s) => (s === "innerHTML" && x ? a(c) : b(c))',
      '(c, s) => (["x", "innerHTML"].includes(s) ? a(c) : b(c))',
      '(c, s) => { switch (s) { case "innerHTML": return a(c); case "header": return b(c); default: return c; } }',
      '(c, s) => (s === "innerHTML" || s === "password" ? a(c) : b(c))',
    ];

    for (const sanitizer of sources) {
      const result = await runSanitizer(grid(sanitizer));
      const tests = result.entries.filter(entry => entry.ruleId === SOURCE && /innerHTML/.test(entry.message));

      assert.equal(result.changed, false, sanitizer);
      assert.ok(tests.some(entry => entry.severity === 'review'), sanitizer);
      assert.equal(tests.some(entry => /already handles/.test(entry.message)), false, sanitizer);
    }
  });

  it('says nothing about a dialog branch for a sanitizer that has a source parameter and never reads it', async() => {
    const unread = '(content, source) => stripTags(content)';
    const reads = '(content, source) => (source === "dialog" ? keep(content) : stripTags(content))';
    const readsLater = '(content, source) => { log(source); return stripTags(content); }';
    const withoutSource = '(content) => stripTags(content)';
    const entriesOf = async sanitizer => (await runSanitizer(grid(sanitizer))).entries
      .filter(entry => entry.ruleId === SOURCE && /'dialog' branch/.test(entry.message));

    assert.deepEqual(await entriesOf(unread), []);
    assert.deepEqual(await entriesOf(withoutSource), []);
    assert.equal((await entriesOf(reads)).length, 1);
    assert.equal((await entriesOf(readsLater)).length, 1);
  });

  it('tells what header content arrives with, by where the function handles header', async() => {
    const innerHtml = async(sanitizer) => {
      const result = await runSanitizer(grid(sanitizer));

      return result.entries.find(item => item.ruleId === SOURCE && /innerHTML/.test(item.message)).message;
    };
    const samePlace = await innerHtml('(c, s) => (s === "innerHTML" || s === "header" ? a(c) : b(c))');
    const elsewhere = await innerHtml('(c, s) => { if (s === "header") { return a(c); } '
      + 'return s === "innerHTML" ? b(c) : c; }');
    const none = await innerHtml('(c, s) => (s === "innerHTML" ? a(c) : c)');

    assert.match(samePlace, /^Delete this 'innerHTML' test: the same condition already handles 'header'\. /);
    assert.match(samePlace, /18\.1 passes 'header' for nested header measurement/);
    assert.match(elsewhere, /^Delete this 'innerHTML' branch: 18\.1 no longer passes 'innerHTML'/);
    assert.match(elsewhere, /rendered headers already arrived as 'header', which this function handles elsewhere/);
    assert.match(none, /^Delete this 'innerHTML' branch: 18\.1 no longer passes 'innerHTML'/);
    assert.match(none, /Rendered headers arrived as 'header' and took your default branch/);
    assert.match(none, /Do not move this branch to a 'header' branch unless you want rendered headers treated/);
    assert.match(none, /changes what they show compared with 18\.0/);
    assert.doesNotMatch(none, /Move what this branch does/);
    assert.match(none, /fastInnerHTML\(\) without a context, which still sends 'innerHTML'/);
  });

  it('does not report the new sources for a sanitizer that those sources already pass through', async() => {
    const newSources = async(sanitizer) => {
      const result = await runSanitizer(grid(sanitizer));

      return result.entries.filter(entry => entry.ruleId === NEW_SOURCES).length;
    };

    // One sanitizing call on the content, whatever the source.
    assert.equal(await newSources('(html) => DOMPurify.sanitize(html)'), 0);
    assert.equal(await newSources('(html) => { return sanitizeHtml(html); }'), 0);
    assert.equal(await newSources('(html, source) => DOMPurify.sanitize(html, { USE_PROFILES: { html: true } })'), 0);
    // The content comes back unchanged for every source the function does not list.
    assert.equal(await newSources('(c, s) => (s === "innerHTML" ? DOMPurify.sanitize(c) : c)'), 0);
    assert.equal(
      await newSources('(c, s) => { if (s === "innerHTML") { return c.replace(/</g, "&lt;"); } return c; }'), 0
    );
    assert.equal(await newSources('(c, s) => { switch (s) { case "header": return a(c); default: return c; } }'), 0);
    assert.equal(await newSources('(c, s) => (s !== "header" ? c : a(c))'), 0);
    // Escaping or stripping by default, or branching in another shape, is still reported.
    assert.equal(await newSources('(c) => c.replace(/</g, "&lt;")'), 1);
    assert.equal(await newSources('(c, s) => (s === "header" ? c : a(c))'), 1);
    assert.equal(await newSources('(c, s) => { if (s === "x") { return c; } return a(c); }'), 1);
    assert.equal(await newSources('(c, s) => (s === "header" ? a(c) : escape(c))'), 1);
    assert.equal(await newSources('(c, s) => (s === "header" ? a(c) : b(c, s))'), 1);
  });

  it('does not call an innerHTML test redundant when its || chain tests another value than header', async() => {
    const result = await runSanitizer(grid('(c, src) => (src === \'innerHTML\' || src === \'x\' ? a(c) : b(c))'));
    const tests = result.entries.filter(entry => entry.ruleId === SOURCE && /innerHTML/.test(entry.message));

    assert.ok(tests.length > 0);
    assert.equal(tests.some(entry => /already handles/.test(entry.message)), false);
  });

  it('never touches a comparison of another variable or a function it cannot see', async() => {
    const other = await runSanitizer(grid('(c, s) => (mode === "innerHTML" || mode === "header" ? a(c) : s)'));
    const imported = await runSanitizer(`${HOT}import { clean } from './clean';\n`
      + 'new Handsontable(el, { sanitizer: clean });\nconst x = (c, s) => s === "innerHTML" || s === "header";\n');

    assert.equal(other.changed, false);
    assert.equal(other.entries.some(entry => /innerHTML/.test(entry.message)), false);
    assert.deepEqual(imported.entries, []);
  });

  it('reports the dialog source once per function that reads its source argument', async() => {
    const reads = await runSanitizer(grid('(c, s) => (s === "header" ? a(c) : b(c))'));
    const ignores = await runSanitizer(grid('(c) => a(c)'));
    const dialog = result => result.entries.filter(entry => entry.ruleId === SOURCE && /'dialog'/.test(entry.message));

    assert.equal(dialog(reads).length, 1);
    assert.equal(dialog(ignores).length, 0);
  });

  it('reports the new sources for a function that reads its source or escapes HTML, not a stripper', async() => {
    const newSources = result => result.entries.filter(entry => entry.ruleId === NEW_SOURCES);
    const reads = await runSanitizer(grid('(c, s) => (s === "header" ? a(c) : b(c))'));
    const escapes = await runSanitizer(grid('(c) => c.replace(/</g, "&lt;")'));
    const strips = await runSanitizer(grid('(c) => DOMPurify.sanitize(c)'));

    assert.equal(newSources(reads).length, 1);
    assert.equal(newSources(escapes).length, 1);
    assert.equal(newSources(strips).length, 0);
  });

  it('finds a sanitizer in a JSX prop and in a method shorthand', async() => {
    const jsx = await runSanitizer('import { HotTable } from "@handsontable/react-wrapper";\n'
      + 'const a = <HotTable sanitizer={(c, s) => (s === "header" || s === "innerHTML" ? a(c) : b(c))} />;\n', 'a.tsx');
    const method = await runSanitizer(`${HOT}new Handsontable(el, {\n`
      + '  sanitizer(c, s) { return s === "innerHTML" || s === "header"; },\n});\n');
    const named = await runSanitizer(`${HOT}export const clean = (c, s) => s === "header" || s === "innerHTML";\n`
      + 'new Handsontable(el, { sanitizer: clean });\n');
    const innerHtml = result => result.entries
      .filter(entry => entry.ruleId === SOURCE && /innerHTML/.test(entry.message));

    assert.equal(innerHtml(jsx).length, 1);
    assert.equal(innerHtml(method).length, 1);
    assert.equal(innerHtml(named).length, 1);
    assert.equal([jsx, method, named].some(result => result.changed), false);
  });

  it('never marks a file changed, so a second run reports the same and changes nothing', async() => {
    const source = grid('(c, s) => (s === "innerHTML" || s === "header" ? a(c) : b(c))');
    const first = await runSanitizer(source);
    const second = await runSanitizer(source);

    assert.equal(first.changed, false);
    assert.deepEqual(second.entries, first.entries);
  });

  it('does nothing in a file that never says sanitizer', async() => {
    const result = await runSanitizer(`${HOT}new Handsontable(el, { licenseKey: 'k' });\n`);

    assert.deepEqual([result.skipped, result.entries], [null, []]);
  });
});

describe('stringsIn', () => {
  it('collects strings from arrays, objects, template text, calls, and conditionals, but not functions', () => {
    const interpolated = ['c', '$', '{d}e'].join('');
    const text = `x = ["a", { k: "b" }, \`${interpolated}\`, f("g"), h ? "i" : "j", () => "k", "l" + "m"];`;
    const { root, j } = parse(text, 'ts');
    const node = root.find(j.AssignmentExpression).paths()[0].node.right;

    assert.deepEqual(stringsIn(node).sort(), ['a', 'b', 'c', 'e', 'g', 'i', 'j', 'l', 'm']);
  });
});
