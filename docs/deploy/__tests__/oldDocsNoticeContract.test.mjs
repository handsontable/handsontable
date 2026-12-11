import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const COMPONENT = fileURLToPath(new URL('../../src/components/PageTitle.astro', import.meta.url));
const ASSET = fileURLToPath(new URL('../assets/old-docs-notice.js', import.meta.url));
const INJECTOR = fileURLToPath(new URL('../injectOldDocsNotice.mjs', import.meta.url));

/**
 * Reads the value a `const NAME = <value>;` declaration assigns.
 *
 * @param {string} source The file text.
 * @param {string} name The constant's name.
 * @returns {string} The assigned value as written.
 */
function readConst(source, name) {
  const match = source.match(new RegExp(`const ${name}\\s*=\\s*([^;]+);`));

  assert.ok(match, `${name} is not declared`);

  return match[1].trim();
}

// The popup of the current docs and the notice injected into frozen versions share one
// localStorage entry on one origin. If the key or the expiry drifts, a reader who closed the
// popup on one version gets it again on another.
describe('old-docs notice contract', () => {
  it('uses the same dismissal key and expiry as PageTitle.astro', async() => {
    const [component, asset] = await Promise.all([readFile(COMPONENT, 'utf8'), readFile(ASSET, 'utf8')]);

    assert.equal(readConst(asset, 'DISMISS_KEY'), readConst(component, 'DISMISS_KEY'));
    assert.equal(readConst(asset, 'DISMISS_DAYS'), readConst(component, 'DISMISS_DAYS'));
    assert.equal(readConst(component, 'DISMISS_KEY'), "'hot-newer-version-dismissed'");
  });

  it('skips pages that carry the component the injector recognizes', async() => {
    const [component, injector] = await Promise.all([readFile(COMPONENT, 'utf8'), readFile(INJECTOR, 'utf8')]);

    assert.match(component, /id="hot-newer-version-dialog-template"/);
    assert.match(injector, /hot-newer-version-dialog-template/);
  });
});
