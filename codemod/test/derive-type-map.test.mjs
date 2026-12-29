import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const TOOL = fileURLToPath(new URL('../tools/derive-type-map.mjs', import.meta.url));

/**
 * Whether the tool finds the TypeScript package of the monorepo. An install of this package alone has none.
 *
 * @returns {boolean} `true` when it resolves.
 */
function hasTypescript() {
  try {
    createRequire(TOOL).resolve('typescript');

    return true;
  } catch {
    return false;
  }
}

describe('derive-type-map', { skip: !hasTypescript() && 'typescript is not installed' }, () => {
  it('compares a package that says export = with one that says export default', async() => {
    const dir = await mkdtemp(join(tmpdir(), 'codemod-type-map-'));
    const body = 'declare class Handsontable {}\ndeclare namespace Handsontable {\n  interface Kept {}\n';
    const packages = {
      old: `${body}  interface Gone {}\n}\nexport = Handsontable;\nexport as namespace Handsontable;\n`,
      new: `${body}  interface Added {}\n}\nexport default Handsontable;\n`,
    };

    try {
      for (const [name, typings] of Object.entries(packages)) {
        await mkdir(join(dir, name));
        await writeFile(join(dir, name, 'package.json'),
          JSON.stringify({ name: 'handsontable', version: '1.0.0', types: 'index.d.ts' }));
        await writeFile(join(dir, name, 'index.d.ts'), typings);
      }

      await promisify(execFile)(process.execPath,
        [TOOL, '--old', join(dir, 'old'), '--new', join(dir, 'new'), '--out', join(dir, 'diff.json')]);

      const { entryPoints, namespace } = JSON.parse(await readFile(join(dir, 'diff.json'), 'utf8'));

      assert.deepEqual(entryPoints.changed, {});
      assert.deepEqual(namespace.removed.map(item => item.path), ['Handsontable.Gone']);
      assert.deepEqual(namespace.added.map(item => item.path), ['Handsontable.Added']);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
