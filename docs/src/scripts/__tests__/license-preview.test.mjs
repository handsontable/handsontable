/**
 * Guards the live license notices of the license key guide (`src/scripts/license-preview.ts`).
 *
 * The script imports internal core modules, which carry no compatibility promise. This test reads
 * the core sources (not the build, which the docs jobs do not always have) and fails when a symbol
 * the script imports is gone, when a function it calls changes its signature, or when the lock
 * content stops offering the states the guide shows.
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

/**
 * Reads the signature of an exported function, from its name to the brace that opens its body,
 * with the whitespace collapsed, e.g. `_createLicenseBar(ownerDocument: Document, className: string): HTMLElement`.
 *
 * @param {string} modulePath The module under `handsontable/src`, without the extension.
 * @param {string} name The function name.
 * @returns {string}
 */
function readSignature(modulePath, name) {
  const source = readFileSync(join(coreSrc, `${modulePath}.ts`), 'utf8');
  const start = source.indexOf(`export function ${name}(`);

  assert.ok(start >= 0, `handsontable/src/${modulePath}.ts no longer exports the function ${name}`);

  const end = source.indexOf('{\n', start);

  return source
    .slice(start + 'export function '.length, end)
    .replace(/\s+/g, ' ')
    .replace(/,\s*\)/g, ')')
    .replace(/\(\s+/g, '(')
    .trim();
}

test('every core function the script calls keeps the signature the script relies on', () => {
  // The script passes these arguments and reads `parts` and `text` of the message. A changed
  // signature fails here, so the script gets checked before the guide breaks at runtime.
  const expected = {
    'helpers/mixed': [
      '_buildMissingFeaturesMessage(features: ReadonlyArray<{ name: string; capability: string }>): ' +
        '{ text: string; parts: MessagePart[] }',
      '_createLicenseBar(ownerDocument: Document, className: string): HTMLElement',
      '_createLicenseBarBlock(ownerDocument: Document, className: string, parts: MessagePart[], ' +
        'blockClassName?: string): HTMLElement',
    ],
    'utils/licenseBranding/lockScreen': [
      'mountLicenseLock(hotInstance: HotInstance, content: LockContent): void',
    ],
    'utils/licenseBranding/poweredByBar': [
      'mountPoweredByBar(hotInstance: HotInstance): void',
    ],
    'utils/licenseNotification': [
      'mountBottomLicenseBar(hotInstance: HotInstance, barElement: HTMLElement): void',
    ],
  };

  for (const [modulePath, signatures] of Object.entries(expected)) {
    for (const signature of signatures) {
      const name = signature.slice(0, signature.indexOf('('));

      assert.equal(readSignature(modulePath, name), signature, `handsontable/src/${modulePath}.ts changed ${name}`);
    }
  }
});

test('the lock content still offers the missing and invalid states, built from no input', () => {
  const content = readFileSync(join(coreSrc, 'utils', 'licenseBranding', 'content.ts'), 'utf8');
  const lockBlock = content.slice(content.indexOf('export const LOCK_CONTENT'));

  // The script calls both with an empty lifecycle object, so neither may read one.
  assert.match(lockBlock, /\n\s*missing:\s*\(\)\s*=>/);
  assert.match(lockBlock, /\n\s*invalid:\s*\(\)\s*=>/);
});

test('the lock still finishes its mount on afterInit, after the init hook the script uses', () => {
  const lock = readFileSync(join(coreSrc, 'utils', 'licenseBranding', 'lockScreen.ts'), 'utf8');
  const core = readFileSync(join(coreSrc, 'core.ts'), 'utf8');

  const licenseSetupAt = core.indexOf('initLicenseBranding(instance)');
  const initAt = core.indexOf("runHooks('init')");
  const afterInitAt = core.indexOf("runHooks('afterInit')");

  assert.match(lock, /addHookOnce\('afterInit'/);
  assert.match(script, /\binit\(\)\s*\{/);
  assert.ok(licenseSetupAt >= 0, 'core.ts no longer runs initLicenseBranding(instance)');
  assert.ok(initAt >= 0, "core.ts no longer runs runHooks('init')");
  assert.ok(afterInitAt >= 0, "core.ts no longer runs runHooks('afterInit')");
  // The script mounts its notice in `init`, after core's own license setup has run.
  assert.ok(licenseSetupAt < initAt, 'core must set up its license notices before the init hook');
  assert.ok(initAt < afterInitAt, 'core must run the init hook before afterInit');
});

test('the script builds its grid with the license key placeholder and is keyed on previews', () => {
  assert.match(script, /\/\/ licenseKey: 'your-license-key', \/\/ get a key at https:\/\/handsontable\.com\/pricing\//);
  assert.ok(KEYED_SITE_SCRIPTS.includes('src/scripts/license-preview.ts'));
});
