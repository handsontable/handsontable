import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { inPlainProject, migrate } from './helpers/plain-project.mjs';

const HOT = 'import Handsontable from \'handsontable\';\n';
const PKG = '{ "dependencies": { "handsontable": "^18.1.0" } }\n';
const MOVED = 'sr-Latn-RS';

/**
 * Migrate a project and read every file back.
 *
 * @param {Record<string, string>} files The project files.
 * @param {string[]} [args] Extra arguments.
 * @returns {Promise<{after: Record<string, string>, notes: string[], entries: object[]}>} What the run left.
 */
async function run(files, args = []) {
  const result = { after: {}, notes: [], entries: [] };

  await inPlainProject({ 'package.json': PKG, ...files }, async(dir) => {
    const { stdout } = await migrate(dir, ['--from', '18.1', '--json', '--no-todo', ...args]);
    const document = JSON.parse(stdout);

    result.notes = document.notes;
    result.entries = document.entries.filter(entry => entry.ruleId.includes('sr-sp'));

    for (const name of Object.keys({ 'package.json': PKG, ...files })) {
      result.after[name] = await readFile(join(dir, name), 'utf8');
    }
  });

  return result;
}

/**
 * Assert that the run moved nothing for `sr-SP`, and say why in one note.
 *
 * @param {Awaited<ReturnType<typeof run>>} result The run.
 * @param {Record<string, string>} files The files before the run.
 * @param {RegExp} blocker What the note names first.
 * @returns {void}
 */
function assertBlocked(result, files, blocker) {
  for (const [name, text] of Object.entries(files)) {
    assert.equal(result.after[name], text, `${name} changed`);
  }

  assert.equal(result.entries.some(entry => entry.severity === 'changed'), false);
  assert.equal(result.entries.length > 0, true, 'the spots are reported');
  assert.equal(result.notes.filter(note => /did not rewrite anything/.test(note)).length, 1);
  assert.match(result.notes.join('\n'), blocker);
}

describe('the sr-SP rules move every use in the run or none', () => {
  it('moves the registration, the selection, and the index dictionary of handsontable/i18n together', async() => {
    const files = {
      'src/a.js': `${HOT}import { srSP, registerLanguageDictionary } from 'handsontable/i18n';\n\n`
        + 'registerLanguageDictionary(srSP);\nnew Handsontable(el, { data: [[1]], language: \'sr-SP\' });\n',
    };
    const { after, notes } = await run(files);

    assert.match(after['src/a.js'], /import \{ srLatnRS, registerLanguageDictionary \} from 'handsontable\/i18n'/);
    assert.match(after['src/a.js'], /registerLanguageDictionary\(srLatnRS\)/);
    assert.match(after['src/a.js'], new RegExp(`language: '${MOVED}'`));
    assert.equal(/srSP/.test(after['src/a.js']), false);
    assert.deepEqual(notes.filter(note => /did not rewrite/.test(note)), []);
  });

  it('keeps everything when a namespace read of the index names srSP (H1)', async() => {
    const files = {
      'src/a.js': `${HOT}import * as i18n from 'handsontable/i18n';\n\ni18n.registerLanguageDictionary(i18n.srSP);\n`
        + 'new Handsontable(el, { data: [[1]], language: \'sr-SP\' });\n',
    };

    assertBlocked(await run(files), files, /src\/a\.js:4 has the name srSP/);
  });

  it('keeps everything when a custom dictionary is registered under the old code (H2)', async() => {
    const files = {
      'src/a.js': `${HOT}import { registerLanguageDictionary } from 'handsontable/i18n';\n\n`
        + 'registerLanguageDictionary({ languageCode: \'sr-SP\', \'Common:ok\': \'U redu\' });\n',
      'src/b.js': `${HOT}new Handsontable(el, { data: [[1]], language: 'sr-SP' });\n`,
    };

    assertBlocked(await run(files), files, /src\/a\.js:4 has the string "sr-SP"/);
  });

  it('keeps everything when an inline script of a page selects the old code (H3)', async() => {
    const files = {
      'src/page.html': '<!doctype html>\n<html><head>\n'
        + '<script src="node_modules/handsontable/dist/handsontable.full.min.js"></script>\n'
        + '<script src="node_modules/handsontable/dist/languages/sr-SP.js"></script>\n</head><body>\n<script>\n'
        + '  new Handsontable(document.body, { data: [[1]], language: \'sr-SP\' });\n</script>\n</body></html>\n',
    };
    const result = await run(files);

    assertBlocked(result, files, /src\/page\.html:7 has an inline <script>/);
    assert.equal(result.entries.some(entry => /inline script/.test(entry.message)), true);
  });

  it('keeps everything when an override holds Handsontable below 19 (H4)', async() => {
    const source = `${HOT}import 'handsontable/languages/sr-SP';\nnew Handsontable(el, { language: 'sr-SP' });\n`;
    const files = { 'src/a.js': source };
    const pinned = (key, value) => ({ ...files,
      'package.json': JSON.stringify({
        dependencies: { handsontable: '^18.1.0' }, ...value ? { [key]: value } : {},
      }) });

    for (const [key, value] of [['overrides', { handsontable: '18.1.0' }], ['resolutions', { handsontable: '~18.1.0' }],
      ['pnpm', { overrides: { handsontable: '^18.1.0' } }]]) {
      const project = pinned(key, value);
      const result = await run(project);

      assertBlocked(result, { ...files }, /does not have Handsontable 19\.0/);
      assert.equal(result.after['package.json'].includes('18.1'), true, key);
    }
  });

  it('keeps everything when a root pin covers a package of the workspace (H4)', async() => {
    const files = {
      'package.json': JSON.stringify({ private: true, overrides: { handsontable: '18.1.0' } }),
      'apps/web/package.json': JSON.stringify({ dependencies: { handsontable: '^18.1.0' } }),
      'apps/web/src/a.js': `${HOT}import 'handsontable/languages/sr-SP';\n`,
    };
    const result = await run(files);

    assert.equal(result.after['apps/web/src/a.js'], files['apps/web/src/a.js']);
    assert.equal(result.entries.some(entry => entry.severity === 'changed'), false);
  });

  it('keeps everything in a workspace where one project with a use cannot reach 19 (H5)', async() => {
    const files = {
      'package.json': '{ "private": true }\n',
      'apps/web/package.json': '{ "dependencies": { "handsontable": "^18.1.0" } }\n',
      'apps/web/src/app.js': `${HOT}new Handsontable(el, { data: [[1]], language: 'sr-SP' });\n`,
      'packages/grid/package.json': '{ "peerDependencies": { "handsontable": ">=18" } }\n',
      'packages/grid/src/i18n.js': `${HOT}import 'handsontable/languages/sr-SP';\n`,
    };
    const result = await run(files);

    for (const name of ['apps/web/src/app.js', 'packages/grid/src/i18n.js']) {
      assert.equal(result.after[name], files[name], name);
    }

    assert.match(result.notes.join('\n'),
      /packages\/grid\/src\/i18n\.js mentions sr-SP, and its project does not have/);
  });

  it('moves a workspace when only projects that reach 19 have a use', async() => {
    const files = {
      'package.json': '{ "private": true }\n',
      'apps/web/package.json': '{ "dependencies": { "handsontable": "^18.1.0" } }\n',
      'apps/web/src/app.js': `${HOT}import 'handsontable/languages/sr-SP';\n`
        + 'new Handsontable(el, { language: \'sr-SP\' });\n',
      'packages/grid/package.json': '{ "peerDependencies": { "handsontable": ">=18" } }\n',
      'packages/grid/src/grid.js': `${HOT}new Handsontable(el, { data: [[1]] });\n`,
    };
    const result = await run(files);

    assert.match(result.after['apps/web/src/app.js'],
      /sr-Latn-RS';\nnew Handsontable\(el, \{ language: 'sr-Latn-RS' \}\)/);
  });

  it('keeps everything for a use it cannot classify, in the same file or another (M1, M2)', async() => {
    const cases = {
      'a read of the selection': `${HOT}const hot = new Handsontable(el, { language: 'sr-SP' });\n`
        + 'if (hot.getSettings().language === \'sr-SP\') run();\n',
      'a constant': `${HOT}const LANG = 'sr-SP';\nnew Handsontable(el, { language: LANG });\n`,
      'a dictionary lookup': `${HOT}Handsontable.languages.getLanguageDictionary('sr-SP');\n`,
      'a mock of the file': `${HOT}jest.mock('handsontable/i18n/languages/sr-SP');\n`,
      'a conditional': `${HOT}new Handsontable(el, { language: ok ? 'sr-SP' : 'en-US' });\n`,
      'a name': `${HOT}const dictionary = srSP;\n`,
    };

    for (const [name, source] of Object.entries(cases)) {
      const files = { 'src/a.js': source, 'src/b.js': `${HOT}import 'handsontable/languages/sr-SP';\n` };
      const result = await run(files);

      assertBlocked(result, files, /src\/a\.js:/);
      assert.equal(name.length > 0, true);
    }
  });

  it('keeps everything for an Angular inline template and a binding expression (M1, L2)', async() => {
    const files = {
      'src/grid.component.ts': 'import { Component } from \'@angular/core\';\n\n@Component({\n'
        + '  selector: \'app-grid\',\n'
        + '  template: `<hot-table [data]="rows" language="sr-SP"></hot-table>`,\n})\nexport class GridComponent {}\n',
      'src/b.js': `${HOT}import 'handsontable/languages/sr-SP';\n`,
    };

    assertBlocked(await run(files), files, /src\/grid\.component\.ts/);

    const vue = {
      'src/V.vue': '<template>\n  <HotTable :data="rows" :language="lang === \'sr-SP\' ? \'sr-SP\' : \'en-US\'" />\n'
        + '</template>\n<script setup>\nimport { HotTable } from \'@handsontable/vue3\';\n</script>\n',
      'src/b.js': `${HOT}import 'handsontable/languages/sr-SP';\n`,
    };

    assertBlocked(await run(vue), vue, /src\/V\.vue:2/);
  });

  it('does not count a locale: Intl, toLocaleString(), and the locale option', async() => {
    const files = {
      'src/a.js': `${HOT}const f = new Intl.DateTimeFormat('sr-SP');\nconst n = (1).toLocaleString('sr-SP');\n`
        + 'new Handsontable(el, { data: [[1]], locale: \'sr-SP\' });\n',
    };
    const result = await run(files);

    assert.equal(result.after['src/a.js'], files['src/a.js']);
    assert.deepEqual(result.entries, []);
    assert.deepEqual(result.notes.filter(note => /did not rewrite/.test(note)), []);
  });

  it('treats the modes that --only leaves out as uses it cannot move', async() => {
    const files = {
      'src/a.js': `${HOT}import 'handsontable/languages/sr-SP';\n`,
      'src/page.html': '<script src="node_modules/handsontable/dist/languages/sr-SP.js"></script>\n'
        + '<hot-table></hot-table>\n',
    };
    const only = ['--only', '19.0.0/sr-sp-language-code'];

    assertBlocked(await run(files, only), files, /src\/page\.html/);

    // `--only` leaves the dependency rule out, so the range has to need 19 already.
    const alone = {
      'src/a.js': files['src/a.js'],
      'package.json': '{ "dependencies": { "handsontable": "^19.0.0" } }\n',
    };

    assert.match((await run(alone, only)).after['src/a.js'], /sr-Latn-RS/);
  });

  it('does not rewrite a vendored or server path with no version (M5)', async() => {
    const files = {
      'src/page.html': '<script src="/vendor/handsontable/languages/sr-SP.js"></script>\n<hot-table></hot-table>\n',
    };

    assertBlocked(await run(files), files, /src\/page\.html/);
  });

  it('changes nothing in a second run, and reports the same spots in a blocked run', async() => {
    const files = {
      'src/a.js': `${HOT}import 'handsontable/languages/sr-SP';\nconst LANG = 'sr-SP';\n`,
    };

    await inPlainProject({ 'package.json': PKG, ...files }, async(dir) => {
      const args = ['--from', '18.1', '--json', '--no-todo'];
      const first = JSON.parse((await migrate(dir, args)).stdout);
      const second = JSON.parse((await migrate(dir, args)).stdout);
      const spots = document => document.entries.filter(entry => entry.ruleId.includes('sr-sp'))
        .map(entry => `${entry.file}:${entry.line}`);

      assert.deepEqual(spots(second), spots(first));
      assert.equal(second.changedFiles.length, 0);
    });
  });
});
