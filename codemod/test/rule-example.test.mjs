import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { runDocument } from '../src/json-output.mjs';
import { codeBlock } from '../src/lib/markdown.mjs';
import { PACKAGE_ROOT, buildPlan, exampleProblems, loadManifests, validateRule } from '../src/manifest.mjs';
import { Report, renderConsole, renderMarkdown } from '../src/report.mjs';
import { transformFile } from '../src/runner.mjs';
import { inPlainProject, migrate, migrateBin } from './helpers/plain-project.mjs';

const EXAMPLE = { before: 'hot.spliceCol(1, 1, 1);', after: 'hot.alter(\'remove_row\', 1);' };
const BASE_RULE = {
  id: '19.0.0/x',
  kind: 'detect',
  safe: false,
  match: { property: 'afterChange' },
  message: 'Check it.',
};
const VERSION = '19.0.0';
const GRID = [
  'import Handsontable from \'handsontable\';',
  '',
  'const hot = new Handsontable(document.querySelector(\'#grid\'), { data: [[1]], afterChange: logChange });',
  '',
  'hot.updateSettings({ afterChange: null });',
  'hot.updateSettings({ beforeKeyDown: tracking ? onKey : null });',
  'hot.updateSettings({ afterSelection: onSelect ?? null });',
  '',
].join('\n');
const PROJECT = { 'package.json': '{ "dependencies": { "handsontable": "^18.1.0" } }\n', 'src/grid.js': GRID };
const ARGS = ['--from', '18.1', '--only', '19.0.0/hook-set-to-null', '--dry-run'];

/**
 * Count the non-overlapping occurrences of a text.
 *
 * @param {string} text The text to search.
 * @param {string} part What to count.
 * @returns {number} How many times `part` stands in `text`.
 */
function count(text, part) {
  return text.split(part).length - 1;
}

/**
 * A report with three entries of one rule, so a rule group has more than one entry to print.
 *
 * @param {object} [extra] Fields to add to every entry, such as an `example`.
 * @returns {Report} The report.
 */
function threeEntries(extra = {}) {
  const report = new Report();

  [3, 8, 12].forEach((line) => {
    report.add({
      ruleId: '19.0.0/x',
      severity: 'manual',
      file: 'src/a.js',
      line,
      message: 'Replace this call.',
      guideUrl: 'https://example.com/g#x',
      ...extra,
    });
  });

  return report;
}

describe('the example field of a rule', () => {
  it('accepts an after string, with or without a before string, with line breaks', () => {
    assert.deepEqual(validateRule({ ...BASE_RULE, example: { after: 'a();' } }, VERSION), []);
    assert.deepEqual(validateRule({ ...BASE_RULE, example: EXAMPLE }, VERSION), []);
    assert.deepEqual(validateRule({ ...BASE_RULE, example: { before: 'a();\nb();', after: 'c();\n\nd();' } }, VERSION),
      []);
    assert.deepEqual(validateRule(BASE_RULE, VERSION), []);
  });

  it('rejects a value of the wrong type', () => {
    for (const example of ['a();', 42, null, true, [], [{ after: 'a();' }]]) {
      assert.match(validateRule({ ...BASE_RULE, example }, VERSION).join(), /"example" must be an object/);
    }

    assert.match(validateRule({ ...BASE_RULE, example: { after: 5 } }, VERSION).join(),
      /"example.after" must be a non-empty/);
    assert.match(validateRule({ ...BASE_RULE, example: { before: ['a();'], after: 'b();' } }, VERSION).join(),
      /"example.before" must be a non-empty string/);
  });

  it('rejects an empty string, a string of white space, and a missing after', () => {
    assert.match(validateRule({ ...BASE_RULE, example: { after: '' } }, VERSION).join(),
      /"example.after" must be a non-empty/);
    assert.match(validateRule({ ...BASE_RULE, example: { after: ' \n ' } }, VERSION).join(), /"example.after"/);
    assert.match(validateRule({ ...BASE_RULE, example: { before: '', after: 'a();' } }, VERSION).join(),
      /"example.before" must be a non-empty/);
    assert.match(validateRule({ ...BASE_RULE, example: { before: 'a();' } }, VERSION).join(),
      /needs an "after" string/);
    assert.match(validateRule({ ...BASE_RULE, example: {} }, VERSION).join(), /needs an "after" string/);
  });

  it('rejects an unknown key', () => {
    const problems = validateRule({ ...BASE_RULE, example: { after: 'a();', language: 'js' } }, '19.0.0');

    assert.equal(problems.length, 1);
    assert.match(problems[0], /unknown key "language"/);
    assert.deepEqual(exampleProblems({ after: 'a();', before: 'b();' }), []);
  });

  it('is described by the schema with the same rules', async() => {
    const schema = JSON.parse(await readFile(join(PACKAGE_ROOT, 'src', 'manifest.schema.json'), 'utf8'));
    const { example } = schema.$defs.rule.properties;

    assert.equal(example.type, 'object');
    assert.equal(example.additionalProperties, false);
    assert.deepEqual(example.required, ['after']);
    assert.deepEqual(Object.keys(example.properties).sort(), ['after', 'before']);
    assert.equal(example.properties.after.minLength, 1);
  });

  it('reaches the loaded rule', async() => {
    const rules = (await loadManifests()).flatMap(manifest => manifest.rules);
    const rule = rules.find(item => item.id === '19.0.0/splice-methods');

    assert.equal(typeof rule.example.after, 'string');
    assert.ok(rule.example.after.length > 0);
  });
});

describe('the example in a run', () => {
  const rule = {
    ...BASE_RULE,
    version: '19.0.0',
    guideUrl: 'https://example.com/g#x',
    severity: 'manual',
    files: ['js'],
    requires: 'hot-file',
  };
  const source = 'import Handsontable from \'handsontable\';\nnew Handsontable(el, { afterChange: null });\n';

  it('goes from the rule to its entries, like the guide link', async() => {
    const withExample = await transformFile({
      filePath: 'a.js',
      source,
      plan: buildPlan([{ version: '19.0.0', rules: [{ ...rule, example: EXAMPLE }] }]),
      options: { markers: false },
    });
    const without = await transformFile({
      filePath: 'a.js',
      source,
      plan: buildPlan([{ version: '19.0.0', rules: [rule] }]),
      options: { markers: false },
    });

    assert.equal(withExample.entries.length, 1);
    assert.deepEqual(withExample.entries[0].example, EXAMPLE);
    assert.equal(withExample.entries[0].guideUrl, 'https://example.com/g#x');
    assert.equal(without.entries.length, 1);
    assert.equal('example' in without.entries[0], false);
  });
});

describe('the example in the console report', () => {
  it('prints once per rule group, below the guide link, with the code indented', () => {
    const text = renderConsole(threeEntries({ example: { before: 'a();\n\nb();', after: 'c();' } }));

    assert.equal(count(text, 'Example:'), 1);
    assert.equal(count(text, 'Before:'), 1);
    assert.equal(count(text, 'After:'), 1);
    assert.match(text, new RegExp('Guide: https://example\\.com/g#x\\n {2}Example:\\n {4}Before:\\n {6}a\\(\\);\\n\\n '
      + '{6}b\\(\\);\\n {4}After:\\n {6}c\\(\\);\\n'));
    assert.doesNotMatch(text, / +\n/);
  });

  it('prints once when the group is cut at the limit', () => {
    const text = renderConsole(threeEntries({ example: EXAMPLE }), { limit: 1 });

    assert.match(text, /\+2 more/);
    assert.equal(count(text, 'Example:'), 1);
  });

  it('prints only the after code when the example has no before', () => {
    const text = renderConsole(threeEntries({ example: { after: 'c();' } }));

    assert.equal(count(text, 'Before:'), 0);
    assert.match(text, /Example:\n {4}After:\n {6}c\(\);\n/);
  });

  it('leaves a rule without an example as it was', () => {
    const text = renderConsole(threeEntries());

    assert.doesNotMatch(text, /Example:|Before:|After:/);
    assert.match(text, /Guide: https:\/\/example\.com\/g#x\n\n/);
  });

  it('spells out a control character of the example', () => {
    const text = renderConsole(threeEntries({ example: { after: 'a();\u001b[31m' } }));

    assert.equal(text.includes('\u001b'), false);
    assert.match(text, /\\x1b\[31m/);
  });
});

describe('the example in the Markdown report', () => {
  it('prints once per rule group, in fenced blocks, below the guide link', () => {
    const text = renderMarkdown(threeEntries({ example: EXAMPLE }));

    assert.equal(count(text, 'Example:'), 1);
    assert.match(text, new RegExp('Guide: https://example\\.com/g#x\\n\\nExample:\\n\\nBefore:\\n\\n```\\n'
      + 'hot\\.spliceCol\\(1, 1, 1\\);\\n```\\n\\n'));
    assert.match(text, /After:\n\n```\nhot\.alter\('remove_row', 1\);\n```\n\n/);
    assert.equal(count(text, 'hot.spliceCol'), 1);
  });

  it('opens a fence that no line of the example can close', () => {
    const after = 'const a = `x`;\n```\nnot a fence\n````\ndone';
    const text = renderMarkdown(threeEntries({ example: { after } }));
    const block = text.slice(text.indexOf('After:'));
    const [, open] = block.match(/\n(`{3,})\n/);

    assert.equal(open.length, 5);
    assert.equal(block.split(`\n${open}\n`).length, 3, 'the block opens and closes exactly once');
    assert.ok(block.includes(`${after}\n${open}\n`));
  });

  it('keeps every blank line of the code, in a fence of three backticks and in a longer one', () => {
    const plain = 'a();\n\n\nb();\n\n\n\nc();';
    const longer = 'x();\n\n\n````\n\n\n\ny();\n\n\nz();';

    for (const [label, after] of [['three backticks', plain], ['five backticks', longer]]) {
      const text = renderMarkdown(threeEntries({ example: { before: after, after } }));
      const fence = label === 'three backticks' ? '```' : '`````';

      assert.equal(text.split(`${fence}\n${after}\n${fence}\n`).length, 3,
        `${label}: before and after keep their text`);
      // Outside the blocks the report still has at most one blank line in a row.
      assert.doesNotMatch(text.split(fence).filter((part, index) => index % 2 === 0).join('|'), /\n\n\n/);
    }
  });

  it('keeps every blank line of the code in the console report too', () => {
    const text = renderConsole(threeEntries({ example: { after: 'a();\n\n\nb();' } }));

    assert.ok(text.includes('      a();\n\n\n      b();\n'), text);
  });

  it('writes a block with a fence of three backticks when the code has none', () => {
    assert.equal(codeBlock('a();\nb();\n'), '```\na();\nb();\n```');
    assert.equal(codeBlock('`a`'), '```\n`a`\n```');
    assert.equal(codeBlock('a\r\nb'), '```\na\nb\n```');
    assert.equal(codeBlock('```js'), '````\n```js\n````');
  });

  it('leaves a rule without an example as it was', () => {
    const text = renderMarkdown(threeEntries());

    assert.doesNotMatch(text, /Example:|Before:|After:|```/);
    assert.match(text, /Guide: https:\/\/example\.com\/g#x\n\nReplace this call\.\n\n- \[ \] `src\/a\.js:3`\n/);
  });
});

describe('the example in the JSON document', () => {
  /**
   * The `entries` of the document of a run with the given report.
   *
   * @param {Report} report The report.
   * @returns {object[]} The entries.
   */
  function entriesOf(report) {
    const result = { report, changedFiles: [], diffs: [], notes: [], notAutomated: [], from: '18.1', to: '19.0' };

    return runDocument({ tool: { name: 'codemod', version: '0.0.0' }, result, dryRun: true, exitCode: 0 }).entries;
  }

  it('is on every entry of a rule that has one, with before and after', () => {
    const entries = entriesOf(threeEntries({ example: EXAMPLE }));

    assert.equal(entries.length, 3);
    entries.forEach(entry => assert.deepEqual(entry.example, EXAMPLE));
  });

  it('leaves out before when the example has none', () => {
    const [entry] = entriesOf(threeEntries({ example: { after: 'c();' } }));

    assert.deepEqual(entry.example, { after: 'c();' });
    assert.equal('before' in entry.example, false);
  });

  it('has no example key on an entry of a rule without one', () => {
    const entries = entriesOf(threeEntries());

    entries.forEach(entry => assert.equal('example' in entry, false));
  });

  it('keeps the schema version, because a new field is not a new version', async() => {
    const { SCHEMA_VERSION } = await import('../src/json-output.mjs');

    assert.equal(SCHEMA_VERSION, 1);
  });
});

describe('the examples of the shipped rules', () => {
  const FORBIDDEN = /sanitize\(|licenseKey|non-commercial-and-evaluation/i;
  const NEVER_INSERT = ['helper-sanitize', 'html-without-sanitizer', 'license-key-missing',
    'non-commercial-license-key',
    'sanitizer-source', 'sanitizer-new-sources', 'browserslist-targets'];

  /**
   * Every rule of every manifest, drafts included.
   *
   * @returns {Promise<object[]>} The rules.
   */
  async function allRules() {
    return (await loadManifests()).flatMap(manifest => manifest.rules);
  }

  it('hold no sanitizer call, license key, or evaluation key', async() => {
    const withExample = (await allRules()).filter(rule => rule.example);

    assert.ok(withExample.length >= 20, 'the shipped manifests carry examples');

    for (const rule of withExample) {
      for (const [key, text] of Object.entries(rule.example)) {
        assert.doesNotMatch(text, FORBIDDEN, `${rule.id} example.${key}`);
        assert.doesNotMatch(text, /browserslist/i, `${rule.id} example.${key} must not edit a Browserslist target`);
      }
    }
  });

  it('carry the caveat of the guide that belongs to the decision they show', async() => {
    const rules = new Map((await allRules()).map(rule => [rule.id, rule]));
    const caveats = {
      '19.0.0/dropdown-strict-false': /keep type: 'dropdown' and leave allowInvalid at its default of true/,
      '18.1.0/column-move-hooks': /Keep beforeColumnMove and afterColumnMove for an actual column move/,
      '18.0.0/theme-token-wrapper-border-width': /\.ht-root-wrapper \{ box-shadow: 0 0 0 1px #a0aec0; \}/,
      '18.0.0/theme-token-wrapper-border-color': /\.ht-root-wrapper \{ box-shadow: 0 0 0 1px #a0aec0; \}/,
    };

    for (const [id, caveat] of Object.entries(caveats)) {
      assert.match(rules.get(id).example.after, caveat, id);
    }
  });

  it('are not on a rule that never inserts code', async() => {
    const rules = await allRules();

    for (const slug of NEVER_INSERT) {
      const named = rules.filter(rule => rule.id.split('/')[1] === slug);

      assert.ok(named.length > 0, `a rule named ${slug} exists`);
      named.forEach(rule => assert.equal(rule.example, undefined, `${rule.id} must not carry an example`));
    }
  });

  it('are all on rules that only report', async() => {
    for (const rule of (await allRules()).filter(item => item.example)) {
      assert.equal(rule.safe, false, `${rule.id} has an example and rewrites code`);
    }
  });

  it('match the rule text: a message that holds the code does not repeat it in full', async() => {
    for (const rule of (await allRules()).filter(item => item.example)) {
      const message = rule.message ?? rule.advice ?? '';

      assert.ok(!message.includes(rule.example.after), `${rule.id} repeats the whole example in its text`);
    }
  });
});

describe('the example through the command line', () => {
  it('shows once in the console and on each entry of --json', async() => {
    await inPlainProject(PROJECT, async(dir) => {
      const text = await migrate(dir, [...ARGS, '.']);
      const json = await migrate(dir, [...ARGS, '--json', '.']);
      const entries = JSON.parse(json.stdout).entries;

      assert.equal(text.status, 0);
      assert.equal(count(text.stdout, 'Example:'), 1);
      assert.match(text.stdout, /Guide: .*\n {2}Example:\n {4}Before:\n/);
      assert.equal(entries.length, 3);
      entries.forEach((entry) => {
        assert.match(entry.example.before, /updateSettings\(\{ afterChange: null \}\)/);
        assert.match(entry.example.after, /afterChange: logChange/);
      });
    });
  });

  it('shows in the report file as fenced blocks', async() => {
    await inPlainProject(PROJECT, async(dir) => {
      const result = await migrate(dir, [...ARGS, '--report', 'report.md', '.']);
      const report = await readFile(join(dir, 'report.md'), 'utf8');

      assert.equal(result.status, 0);
      assert.equal(count(report, 'Example:'), 1);
      assert.match(report, /Before:\n\n```\nconst hot = new Handsontable\(container, \{\n {2}afterChange: logChange,/);
    });
  });

  it('shows in the output of the real executable', async() => {
    await inPlainProject(PROJECT, async(dir) => {
      const { status, stdout } = migrateBin(dir, [...ARGS, '--json', '.']);
      const entries = JSON.parse(stdout).entries;

      assert.equal(status, 0);
      assert.equal(entries.length, 3);
      assert.ok(entries.every(entry => typeof entry.example?.after === 'string'));
    });
  });
});
