import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { SCHEMA_VERSION, runDocument } from '../src/json-output.mjs';
import { SUGGESTERS } from '../src/lib/suggest/index.mjs';
import { PACKAGE_ROOT, buildPlan, loadManifests, validateRule } from '../src/manifest.mjs';
import { Report, renderConsole, renderMarkdown } from '../src/report.mjs';
import { transformFile } from '../src/runner.mjs';
import { createRegistry } from '../src/transforms/index.mjs';
import { inPlainProject, migrate, migrateBin } from './helpers/plain-project.mjs';

const CODE = 'numericFormat: {\n  style: \'percent\'\n}';
const GRID = [
  'import Handsontable from \'handsontable\';',
  '',
  'new Handsontable(document.querySelector(\'#grid\'), {',
  '  columns: [',
  '    { type: \'numeric\', numericFormat: { pattern: \'0.00\' } },',
  '    { type: \'numeric\', numericFormat: { pattern: \'0.0a\' } },',
  '  ],',
  '});',
  '',
].join('\n');
const PROJECT = { 'package.json': '{ "dependencies": { "handsontable": "^17.1.0" } }\n', 'src/grid.js': GRID };
const ARGS = ['--from', '17.1', '--only', '18.0.0/numbro-pattern', '--dry-run'];
const SUGGESTED = [
  'numericFormat: {', '  minimumFractionDigits: 2,', '  maximumFractionDigits: 2,', '  useGrouping: false,',
  '  roundingMode: \'halfCeil\',', '  signDisplay: \'negative\',', '},',
].join('\n');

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
 * A report with two entries of one rule, the first with a suggestion, and one collapsed entry with two.
 *
 * @param {string} [code] The code of the first suggestion.
 * @returns {Report} The report.
 */
function sampleReport(code = CODE) {
  const report = new Report();
  const base = { ruleId: '18.0.0/x', severity: 'manual', file: 'src/a.js', message: 'Replace it.' };

  report.add({ ...base, line: 3, guideUrl: 'https://example.com/g#x', suggestions: [{ line: 3, code }] });
  report.add({ ...base, line: 8, guideUrl: 'https://example.com/g#x' });
  report.add({
    ...base,
    ruleId: '18.0.0/y',
    line: 1,
    lines: [1, 2, 3, 4, 5, 6],
    message: 'Fix it.',
    suggestions: [{ line: 2, code: 'a()' }, { line: 5, code: 'b()' }],
  });

  return report;
}

describe('a suggestion in the console report', () => {
  it('prints under its entry, labeled, with the code indented below the label', () => {
    const text = renderConsole(sampleReport());

    assert.ok(text.includes([
      '    [manual] src/a.js:3',
      '      Suggested:',
      '        numericFormat: {',
      '          style: \'percent\'',
      '        }',
      '    [manual] src/a.js:8',
    ].join('\n')));
    assert.doesNotMatch(text, / +\n/);
  });

  it('names the line of each suggestion of a collapsed entry', () => {
    const text = renderConsole(sampleReport());

    assert.match(text, /Lines: 1-6\.\n {4}Suggested for line 2:\n {6}a\(\)\n {4}Suggested for line 5:\n {6}b\(\)\n/);
  });

  it('prints the code that several lines of a collapsed entry share once, with every line', () => {
    const report = new Report();
    const lines = Array.from({ length: 300 }, (_, index) => index + 1);

    report.add({
      ruleId: '18.0.0/y',
      severity: 'manual',
      file: 'src/a.js',
      line: 1,
      lines,
      message: 'Fix it.',
      suggestions: [
        ...lines.filter(line => line !== 7).map(line => ({ line, code: 'a()' })),
        { line: 7, code: 'b()' },
      ],
    });
    const text = renderConsole(report);
    const markdown = renderMarkdown(report);

    assert.equal(count(text, 'Suggested'), 2);
    assert.match(text, /Suggested for lines 1-6, 8-300:\n {6}a\(\)\n {4}Suggested for line 7:\n {6}b\(\)\n/);
    assert.equal(count(markdown, 'Suggested'), 2);
    assert.match(markdown, /Suggested for lines 1-6, 8-300:/);
  });

  it('is cut with its entry at the limit', () => {
    const report = new Report();

    [3, 8].forEach(line => report.add({
      ruleId: '18.0.0/x',
      severity: 'manual',
      file: 'src/a.js',
      line,
      message: 'Replace it.',
      suggestions: [{ line, code: `code${line}()` }],
    }));
    const text = renderConsole(report, { limit: 1 });

    assert.equal(count(text, 'Suggested:'), 1);
    assert.match(text, /code3\(\)/);
    assert.doesNotMatch(text, /code8\(\)/);
  });

  it('spells out a control character of the code', () => {
    const text = renderConsole(sampleReport('a\u001b[31m()'));

    assert.match(text, /a\\x1b\[31m\(\)/);
    assert.ok(!text.includes('\u001b'));
  });

  it('leaves an entry without a suggestion as it was', () => {
    const text = renderConsole(sampleReport());

    assert.equal(count(text, 'Suggested'), 3);
  });
});

describe('a suggestion in the Markdown report', () => {
  it('prints a fenced block inside the list item of its entry', () => {
    const text = renderMarkdown(sampleReport(), { from: '17.1', to: '18.0' });

    assert.ok(text.includes([
      '- [ ] `src/a.js:3`',
      '',
      '  Suggested:',
      '',
      '  ```',
      '  numericFormat: {',
      '    style: \'percent\'',
      '  }',
      '  ```',
      '',
      '- [ ] `src/a.js:8`',
    ].join('\n')));
    assert.match(text, /Suggested for line 2:\n\n {2}```\n {2}a\(\)\n {2}```\n\n {2}Suggested for line 5:/);
  });

  it('opens a fence that no line of the code can close', () => {
    const text = renderMarkdown(sampleReport('```js\nx\n```'), { from: '17.1', to: '18.0' });

    assert.match(text, / {2}````\n {2}```js\n {2}x\n {2}```\n {2}````\n/);
  });
});

describe('a suggestion in the JSON document', () => {
  /**
   * The `entries` of the document of a run with the given report.
   *
   * @param {Report} report The report.
   * @returns {object[]} The entries.
   */
  function entriesOf(report) {
    const result = { report, changedFiles: [], diffs: [], notes: [], notAutomated: [], from: '17.1', to: '18.0' };

    return runDocument({ tool: { name: 'codemod', version: '0.0.0' }, result, dryRun: true, exitCode: 0 }).entries;
  }

  it('is on the entry it belongs to, as line and code, and on no other', () => {
    const entries = entriesOf(sampleReport());
    const byLine = new Map(entries.map(entry => [`${entry.ruleId}:${entry.line}`, entry]));

    assert.deepEqual(byLine.get('18.0.0/x:3').suggestions, [{ line: 3, code: CODE }]);
    assert.equal('suggestions' in byLine.get('18.0.0/x:8'), false);
    assert.deepEqual(byLine.get('18.0.0/y:1').suggestions, [{ line: 2, code: 'a()' }, { line: 5, code: 'b()' }]);
  });

  it('writes one kind of line break, as the reports do, for code copied from a CRLF stylesheet', () => {
    const [entry] = entriesOf(sampleReport('a {\r\n  b: c\r\n    d;\r}'));

    assert.equal(entry.suggestions[0].code, 'a {\n  b: c\n    d;\n}');
  });

  it('keeps the schema version, because a new field is not a new version', () => {
    assert.equal(SCHEMA_VERSION, 1);
  });
});

describe('a suggestion in a run', () => {
  it('reaches the report and never the file', async() => {
    const [manifest] = (await loadManifests()).filter(item => item.version === '18.0.0');
    const result = await transformFile({
      filePath: 'src/grid.js',
      source: GRID,
      plan: buildPlan([manifest], ['18.0.0/numbro-pattern']),
      options: {},
    });

    assert.deepEqual(result.entries.map(entry => entry.suggestions ?? []), [[{ line: 5, code: SUGGESTED }], []]);
    assert.ok(result.changed);
    assert.ok(!result.output.includes('minimumFractionDigits'));
  });
});

describe('where a suggestion comes from', () => {
  /**
   * The suggestions of every entry of a run of the 18.0 rules on one file.
   *
   * @param {string} filePath The file name.
   * @param {string} source The text.
   * @param {string[]} only The rule ids.
   * @returns {Promise<Array<object[]|null>>} The `suggestions` of each entry, `null` for none, in report order.
   */
  async function suggestionsIn(filePath, source, only) {
    const [manifest] = (await loadManifests()).filter(item => item.version === '18.0.0');
    const result = await transformFile({ filePath, source, plan: buildPlan([manifest], only), options: {} });

    return result.entries.map(entry => entry.suggestions ?? null);
  }

  const numbro = ['18.0.0/numbro-pattern'];
  const grid = (...columns) => ['import Handsontable from \'handsontable\';', '',
    'new Handsontable(document.body, {', `  columns: [${columns.join(', ')}],`, '});', ''].join('\n');

  it('keeps the code of two matches on one line when it is the same', async() => {
    const column = '{ numericFormat: { pattern: \'0.00\' } }';

    assert.deepEqual(await suggestionsIn('a.js', grid(column, column), numbro), [[{ line: 4, code: SUGGESTED }]]);
  });

  it('drops the code of two matches on one line when it differs, because one entry stands for both', async() => {
    const source = grid('{ numericFormat: { pattern: \'0.00\' } }', '{ numericFormat: { pattern: \'0,0\' } }');

    assert.deepEqual(await suggestionsIn('a.js', source, numbro), [null]);
  });

  it('drops the code of every match of a line in a collapsed entry when their code differs', async() => {
    const row = '<HotColumn type="date" dateFormat="DD/MM/YYYY" /><HotColumn type="date" dateFormat="MM/DD/YYYY" />';
    const source = [
      'import { HotTable, HotColumn } from \'@handsontable/react-wrapper\';',
      '',
      'export const T = () => (',
      '  <HotTable>',
      `    ${row}`,
      `    ${row}`,
      `    ${row}`,
      '    <HotColumn type="date" dateFormat="DD/MM/YYYY" />',
      '  </HotTable>',
      ');',
      '',
    ].join('\n');
    const [suggestions] = await suggestionsIn('a.jsx', source, ['18.0.0/moment-date-format']);

    assert.deepEqual(suggestions.map(item => item.line), [8]);
  });

  it('gives a NumericFormatOptions object that a column holds none of its own: the pattern speaks for it', async() => {
    const source = [
      'import Handsontable from \'handsontable\';',
      'import type { NumericFormatOptions } from \'handsontable/cellTypes\';',
      '',
      'new Handsontable(document.body, {',
      '  columns: [{',
      '    type: \'numeric\',',
      '    numericFormat: {',
      '      pattern: \'0,0.00 $\',',
      '      culture: \'de-DE\',',
      '    } as NumericFormatOptions,',
      '  }],',
      '});',
      '',
    ].join('\n');
    const codes = (await suggestionsIn('a.ts', source, ['18.0.0/numeric-format-culture', '18.0.0/numbro-pattern']))
      .flatMap(list => list ?? []).map(item => item.code);

    assert.equal(codes.length, 1);
    assert.match(codes[0], /currency: 'EUR'/);
  });

  it('gives a one-line NumericFormatOptions object none of its own, and keeps the one of its key', async() => {
    const source = [
      'import Handsontable from \'handsontable\';',
      'import type { NumericFormatOptions } from \'handsontable/cellTypes\';',
      '',
      'new Handsontable(document.body, {',
      '  columns: [{ type: \'numeric\', numericFormat: { pattern: \'$0,0\' } as NumericFormatOptions }],',
      '});',
      '',
    ].join('\n');
    const suggestions = (await suggestionsIn('a.ts', source, numbro)).flatMap(list => list ?? []);

    assert.equal(suggestions.length, 1);
    assert.match(suggestions[0].code, /currency: 'USD'/);
  });

  it('gives none where a spread, a computed key, or a getter may set what the code reads', async() => {
    const spread = [
      'import Handsontable from \'handsontable\';',
      '',
      'const base = { culture: \'de-DE\' };',
      'const rest = { locale: \'de-DE\' };',
      '',
      'new Handsontable(document.body, {',
      '  columns: [',
      '    { type: \'numeric\', numericFormat: { ...base, pattern: \'$0,0\' } },',
      '    { type: \'numeric\', numericFormat: { [\'culture\']: \'de-DE\', pattern: \'0,0.00\' } },',
      '    { type: \'numeric\', numericFormat: { get culture() { return \'de-DE\'; }, pattern: \'0,0\' } },',
      '    { ...rest, type: \'numeric\', numericFormat: { pattern: \'$0,0.00\' } },',
      '  ],',
      '});',
      '',
    ].join('\n');

    assert.deepEqual(await suggestionsIn('a.js', spread, numbro), [null, null, null, null]);

    const date = [
      'import Handsontable from \'handsontable\';',
      '',
      'const rest = { locale: \'de-DE\' };',
      '',
      'new Handsontable(document.body, {',
      '  columns: [{ type: \'date\', dateFormat: \'DD/MM/YYYY\', ...rest }],',
      '});',
      '',
    ].join('\n');

    assert.deepEqual(await suggestionsIn('a.js', date, ['18.0.0/moment-date-format']), [null]);
  });

  it('gives none where the file writes a key the code reads through the name that holds the object', async() => {
    const file = (declaration, write) => ['import Handsontable from \'handsontable\';', '', declaration, write, '',
      'new Handsontable(document.body, settings);', ''].join('\n');
    const numbroColumn = 'const settings = { columns: [{ type: \'numeric\', numericFormat: { pattern: \'$0,0\' } }] };';
    const dateColumn = 'const settings = { columns: [{ type: \'date\', dateFormat: \'DD/MM/YYYY\' }] };';
    const date = ['18.0.0/moment-date-format'];

    for (const write of [
      'settings.columns[0].numericFormat.culture = \'de-DE\';',
      'settings.columns[0].locale = \'de-DE\';',
      'settings.columns[i].numericFormat[key] = value;',
      'Object.assign(settings.columns[0].numericFormat, { culture: \'de-DE\' });',
      'settings.columns[0].numericFormat = other;',
      'settings.columns = other;',
    ]) {
      assert.deepEqual(await suggestionsIn('a.js', file(numbroColumn, write), numbro), [null], write);
    }

    for (const write of ['settings.columns[0].locale = \'fr-FR\';', 'delete settings.columns[0].locale;',
      'Object.defineProperty(settings.columns[0], \'locale\', { value: \'fr-FR\' });']) {
      assert.deepEqual(await suggestionsIn('a.js', file(dateColumn, write), date), [null], write);
    }

    // A write elsewhere in the same variable leaves the object alone.
    for (const write of ['settings.data = rows;', 'settings.columns[1].locale = \'fr-FR\';']) {
      assert.notEqual((await suggestionsIn('a.js', file(dateColumn, write), date))[0], null, write);
    }

    const annotated = ['import type { NumericFormatOptions } from \'handsontable/cellTypes\';', '',
      'const eur: NumericFormatOptions = { pattern: \'0,0.00 $\' };', 'eur.culture = \'de-DE\';', ''].join('\n');

    assert.deepEqual(await suggestionsIn('a.ts', annotated, numbro), [null]);
  });

  it('keeps the suggestion of a plain pattern in a column with a spread, which reads nothing of the column', async() => {
    const source = grid('{ ...base, type: \'numeric\', numericFormat: { pattern: \'0.00\' } }');

    assert.deepEqual(await suggestionsIn('a.js', source, numbro), [[{ line: 4, code: SUGGESTED }]]);
  });

  it('keeps the suggestion of a NumericFormatOptions constant and of an entry of a map of them', async() => {
    const source = [
      'import type { NumericFormatOptions } from \'handsontable/cellTypes\';',
      '',
      'export const eur: NumericFormatOptions = { pattern: \'0,0.00 $\', culture: \'de-DE\' };',
      'export const formats: Record<string, NumericFormatOptions> = {',
      '  pln: { pattern: \'0,0.00\', culture: \'pl-PL\' },',
      '};',
      '',
    ].join('\n');
    const suggestions = (await suggestionsIn('a.ts', source, numbro)).flatMap(list => list ?? []);

    assert.deepEqual(suggestions.map(item => [item.line, item.code.split('\n')[0]]), [
      [3, '// Set locale: \'de-DE\' on the column or the grid.'],
      [5, '// Set locale: \'pl-PL\' on the column or the grid.'],
    ]);
  });

  it('drops the code when the report merges two entries of one spot that disagree', () => {
    const report = new Report();
    const base = { ruleId: '18.0.0/x', severity: 'manual', file: 'a.js', line: 3, message: 'Replace it.' };

    report.add({ ...base, suggestions: [{ line: 3, code: 'a()' }] });
    report.add({ ...base, suggestions: [{ line: 3, code: 'a()' }] });
    assert.deepEqual(report.entries.map(entry => entry.suggestions), [[{ line: 3, code: 'a()' }]]);

    report.add({ ...base, suggestions: [{ line: 3, code: 'b()' }] });
    assert.deepEqual(report.entries.map(entry => entry.suggestions), [undefined]);
  });

  it('writes attributes for a JSX element and reads its locale as the outer one', async() => {
    const element = pattern => [
      'import { HotColumn } from \'@handsontable/react-wrapper\';',
      '',
      `export const C = () => <HotColumn type="numeric" numericFormat={{ pattern: '${pattern}' }} locale="en-US" />;`,
      '',
    ].join('\n');

    const code = ['numericFormat={{', '  style: \'currency\',', '  currency: \'USD\',', '  minimumFractionDigits: 2,',
      '  maximumFractionDigits: 2,', '  useGrouping: true,', '  roundingMode: \'halfCeil\',',
      '  signDisplay: \'negative\',', '}}'].join('\n');

    assert.deepEqual(await suggestionsIn('a.jsx', element('$0,0.00'), numbro), [[{ line: 3, code }]]);
    // A locale of the element that 17.x ignored, and not en-US: the currency is not known.
    assert.deepEqual(await suggestionsIn('a.jsx', element('$0,0.00').replace('en-US', 'de-DE'), numbro), [null]);
  });

  it('gives none in a CSS module or an Angular component stylesheet, which cannot reach the wrapper', async() => {
    const css = '.ht-theme-main {\n  --ht-wrapper-border-width: 1px;\n}\n';
    const only = ['18.0.0/css-wrapper-border-width'];
    const vue = `<template>\n  <hot-table />\n</template>\n\n<style module>\n${css}</style>\n`;

    assert.deepEqual(await suggestionsIn('grid.component.css', css, only), [null]);
    // CSS Modules rename the class, so `.ht-theme-main` there never matches the wrapper.
    assert.deepEqual(await suggestionsIn('grid.module.css', css, only), [null]);
    assert.deepEqual(await suggestionsIn('grid.module.scss', css, only), [null]);
    // Another block of the same file sets the color, so the color that reached the border is not known.
    assert.deepEqual(await suggestionsIn('Grid.vue', `${vue.replace('<style module>', '<style>')}\n<style>\n`
      + '.ht-theme-main {\n  --ht-wrapper-border-color: red;\n}\n</style>\n', only), [null]);
    assert.deepEqual(await suggestionsIn('Grid.vue', vue, only), [null]);
    assert.notEqual((await suggestionsIn('grid.css', css, only))[0], null);
  });

  it('gives none where a later rule with the same selector sets the width or the color', async() => {
    const only = ['18.0.0/css-wrapper-border-width'];
    const first = '.ht-theme-main {\n  --ht-wrapper-border-width: 1px;\n  --ht-wrapper-border-color: red;\n}\n';

    for (const later of ['--ht-wrapper-border-color: blue', '--ht-wrapper-border-width: 2px']) {
      const [suggestions] = await suggestionsIn('grid.css', `${first}.ht-theme-main {\n  ${later};\n}\n`, only);

      assert.equal(suggestions, null, later);
    }

    // A selector list shares a member with the later rule, in any order.
    const list = '.ht-theme-main, .ht-theme-main-dark {\n  --ht-wrapper-border-width: 1px;\n'
      + '  --ht-wrapper-border-color: red;\n}\n';

    for (const later of ['.ht-theme-main-dark', '.ht-theme-main-dark, .ht-theme-main', '.ht-theme-main-dark,\n.x']) {
      const [suggestions] = await suggestionsIn('grid.css',
        `${list}${later} {\n  --ht-wrapper-border-color: blue;\n}\n`, only);

      assert.equal(suggestions, null, later);
    }

    // A rule that repeats the same values (a media query) changes nothing.
    const repeated = `${list}@media (prefers-color-scheme: dark) {\n  .ht-theme-main {\n`
      + '    --ht-wrapper-border-width: 1px;\n  }\n}\n';

    assert.notEqual((await suggestionsIn('grid.css', repeated, only))[0], null);

    // Another theme in the same stylesheet changes nothing for this one.
    const other = `${first}.ht-theme-horizon {\n  --ht-wrapper-border-color: blue;\n}\n`;

    assert.notEqual((await suggestionsIn('grid.css', other, only))[0], null);
  });

  it('gives none for a theme whose name it cannot read', async() => {
    const source = [
      'import { getTheme } from \'handsontable/themes\';',
      '',
      'getTheme(\'main\')?.params({ tokens: { wrapperBorderWidth: \'1px\' } });',
      '',
    ].join('\n');

    assert.deepEqual(await suggestionsIn('a.js', source, ['18.0.0/theme-token-wrapper-border-width']), [null]);
  });

  it('gives none for tokens with a computed key, a method, or an accessor, which may set the color', async() => {
    const only = ['18.0.0/theme-token-wrapper-border-width'];
    const theme = tokens => ['import { registerTheme } from \'handsontable/themes\';', '',
      `registerTheme('my-theme', { tokens: { wrapperBorderWidth: '1px', ${tokens} } });`, ''].join('\n');

    assert.deepEqual(await suggestionsIn('a.js', theme('[\'wrapperBorderColor\']: \'#f00\''), only), [null]);
    assert.deepEqual(await suggestionsIn('a.js', theme('get wrapperBorderColor() { return \'#f00\'; }'), only), [null]);
    assert.notEqual((await suggestionsIn('a.js', theme('wrapperBorderColor: \'#f00\''), only))[0], null);
  });

  it('gives a suggestion of a TODO on a node with no line a line of null', async() => {
    const transform = {
      kinds: ['detect'],
      fileKinds: ['js'],
      apply(ctx, rules) {
        const node = ctx.j.expressionStatement(ctx.j.identifier('built'));

        ctx.todo(node, rules[0].id, 'Replace it.', undefined, { suggestions: [{ code: 'a()' }] });
      },
      rescue: rules => rules,
    };
    const rule = { id: '18.0.0/a', kind: 'detect', safe: false, version: '18.0.0', guideUrl: 'https://example.com/g' };
    const result = await transformFile({
      filePath: 'a.js',
      source: 'x();\n',
      plan: buildPlan([{ version: '18.0.0', rules: [rule] }]),
      registry: createRegistry([transform], ['detect'], new Set()),
      options: { markers: false },
    });

    assert.deepEqual(result.entries.map(entry => entry.suggestions), [[{ line: null, code: 'a()' }]]);
  });
});

describe('the suggest field of a rule', () => {
  const rule = {
    id: '18.0.0/x',
    kind: 'detect',
    safe: false,
    match: { property: 'numericFormat.pattern' },
    message: 'Replace it.',
  };

  it('accepts a known suggester of the kind', () => {
    assert.deepEqual(validateRule({ ...rule, suggest: 'numbro-pattern' }, '18.0.0'), []);
  });

  it('rejects an unknown name, a suggester of another kind, and a value of the wrong type', () => {
    assert.match(validateRule({ ...rule, suggest: 'nope' }, '18.0.0').join('\n'), /unknown suggester "nope"/);
    assert.match(validateRule({ ...rule, suggest: 'wrapper-border-css' }, '18.0.0').join('\n'), /cssVariable/);
    assert.notDeepEqual(validateRule({ ...rule, suggest: 1 }, '18.0.0'), []);
  });

  it('rejects a rule that rewrites', () => {
    const rename = {
      id: '18.0.0/x',
      kind: 'cssVariable',
      safe: true,
      from: '--a',
      to: '--b',
      suggest: 'wrapper-border-css',
    };

    assert.match(validateRule(rename, '18.0.0').join('\n'), /rewrites/);
  });

  it('is described by the schema with the names of the registry', async() => {
    const schema = JSON.parse(await readFile(join(PACKAGE_ROOT, 'src/manifest.schema.json'), 'utf8'));
    const found = JSON.stringify(schema).match(/"suggest":\{[^}]*"enum":\[([^\]]*)\]/);

    assert.ok(found, 'the schema has no suggest enum');
    assert.deepEqual(JSON.parse(`[${found[1]}]`).sort(), Object.keys(SUGGESTERS).sort());
  });

  it('is on the five rules of the 18.0 migration and on no other shipped rule', async() => {
    const ids = (await loadManifests()).flatMap(manifest => manifest.rules)
      .filter(item => typeof item.suggest === 'string').map(item => `${item.id} ${item.suggest}`).sort();

    assert.deepEqual(ids, [
      '18.0.0/css-wrapper-border-width wrapper-border-css',
      '18.0.0/moment-date-format moment-date-format',
      '18.0.0/moment-time-format moment-time-format',
      '18.0.0/numbro-pattern numbro-pattern',
      '18.0.0/theme-token-wrapper-border-width wrapper-border-token',
    ]);
  });
});

describe('a suggestion through the command line', () => {
  it('shows in the console and on its entry of --json', async() => {
    await inPlainProject(PROJECT, async(dir) => {
      const text = await migrate(dir, [...ARGS, '.']);
      const json = await migrate(dir, [...ARGS, '--json', '.']);
      const entries = JSON.parse(json.stdout).entries;

      assert.equal(text.status, 0);
      assert.equal(count(text.stdout, 'Suggested:'), 1);
      assert.ok(text.stdout.includes([
        'src/grid.js:5',
        '      Suggested:',
        '        numericFormat: {',
        '          minimumFractionDigits: 2,',
      ].join('\n')));
      assert.deepEqual(entries.map(entry => entry.suggestions ?? null), [[{ line: 5, code: SUGGESTED }], null]);
    });
  });

  it('shows in the report file as a fenced block', async() => {
    await inPlainProject(PROJECT, async(dir) => {
      const result = await migrate(dir, [...ARGS, '--report', 'report.md', '.']);
      const report = await readFile(join(dir, 'report.md'), 'utf8');

      assert.equal(result.status, 0);
      assert.match(report, /`src\/grid\.js:5`\n\n {2}Suggested:\n\n {2}```\n {2}numericFormat: \{\n/);
    });
  });

  it('shows in the output of the real executable', async() => {
    await inPlainProject(PROJECT, async(dir) => {
      const { status, stdout } = migrateBin(dir, [...ARGS, '--json', '.']);
      const entries = JSON.parse(stdout).entries;

      assert.equal(status, 0);
      assert.deepEqual(entries[0].suggestions, [{ line: 5, code: SUGGESTED }]);
    });
  });
});
