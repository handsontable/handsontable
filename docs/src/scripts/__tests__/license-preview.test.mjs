/**
 * Guards the live license notices of the license key guide (`src/scripts/license-preview.ts`).
 *
 * The script imports internal core modules, which carry no compatibility promise. This test reads
 * the core sources (not the build, which the docs jobs do not always have) and fails when a symbol
 * the script imports is gone, or when the lock content stops offering the states the guide shows.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { KEYED_SITE_SCRIPTS } from '../../plugins/preview-license-key.mjs';

const docsRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const coreSrc = join(docsRoot, '..', 'handsontable', 'src');
const script = readFileSync(join(docsRoot, 'src', 'scripts', 'license-preview.ts'), 'utf8');

/**
 * Lists the named imports of the script per module, e.g. `{ 'utils/licenseBranding/content': ['LOCK_CONTENT'] }`.
 *
 * @returns {Record<string, string[]>}
 */
function readCoreImports() {
  const imports = {};

  for (const match of script.matchAll(/import\s*\{([^}]+)\}\s*from\s*'handsontable\/([^']+)'/g)) {
    imports[match[2]] = match[1].split(',').map(name => name.trim()).filter(Boolean);
  }

  return imports;
}

test('every core symbol the script imports is still exported', () => {
  const imports = readCoreImports();

  assert.ok(Object.keys(imports).length >= 5, 'the script should import its core helpers by name');

  for (const [modulePath, names] of Object.entries(imports)) {
    const source = readFileSync(join(coreSrc, `${modulePath}.ts`), 'utf8');

    for (const name of names) {
      assert.match(
        source,
        new RegExp(`export\\s+(?:const|function)\\s+${name}\\b`),
        `handsontable/src/${modulePath}.ts no longer exports ${name}`,
      );
    }
  }
});

test('the lock content still offers the missing and invalid states', () => {
  const content = readFileSync(join(coreSrc, 'utils', 'licenseBranding', 'content.ts'), 'utf8');
  const lockBlock = content.slice(content.indexOf('export const LOCK_CONTENT'));

  assert.match(lockBlock, /\n\s*missing:\s*\(/);
  assert.match(lockBlock, /\n\s*invalid:\s*\(/);
});

test('the lock still finishes its mount on afterInit, after the init hook the script uses', () => {
  const lock = readFileSync(join(coreSrc, 'utils', 'licenseBranding', 'lockScreen.ts'), 'utf8');
  const core = readFileSync(join(coreSrc, 'core.ts'), 'utf8');

  assert.match(lock, /addHookOnce\('afterInit'/);
  assert.match(script, /\binit\(\)\s*\{/);
  assert.ok(
    core.indexOf("runHooks('init')") < core.indexOf("runHooks('afterInit')"),
    'core must run the init hook before afterInit',
  );
});

test('the script builds its grid with the license key placeholder and is keyed on previews', () => {
  assert.match(script, /\/\/ licenseKey: 'your-license-key', \/\/ get a key at https:\/\/handsontable\.com\/pricing\//);
  assert.ok(KEYED_SITE_SCRIPTS.includes('src/scripts/license-preview.ts'));
});
