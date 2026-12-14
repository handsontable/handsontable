import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { stripComments } from '../../../scripts/validate-layer-order.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const stylesDir = join(__dirname, '../../styles');
const cookiebotCss = stripComments(readFileSync(join(stylesDir, 'components/cookiebot.css'), 'utf8'));
const customCss = stripComments(readFileSync(join(stylesDir, 'custom.css'), 'utf8'));
const PREFIX = ":root[data-theme='dark'] ";

/**
 * Lists the selectors of every rule in a stylesheet with no nested at-rules.
 *
 * @param {string} css The stylesheet, comments removed.
 * @returns {string[]} One entry per comma-separated selector.
 */
function listSelectors(css) {
  return [...css.matchAll(/([^{}]+)\{[^{}]*\}/g)]
    .flatMap(([, selectorList]) => selectorList.split(','))
    .map(selector => selector.trim())
    .filter(Boolean);
}

test('every Cookiebot override applies to the dark theme only, through the specificity prefix', () => {
  const selectors = listSelectors(cookiebotCss);

  assert.ok(selectors.length > 50, `expected the whole override list, found ${selectors.length} selectors`);

  const unprefixed = selectors.filter(selector => !selector.startsWith(PREFIX));

  assert.deepEqual(unprefixed, [], `selectors without the \`${PREFIX.trim()}\` prefix`);
});

test('the Cookiebot overrides stay unlayered, so Cookiebot\'s adopted sheet cannot outrank them', () => {
  assert.doesNotMatch(cookiebotCss, /@layer/);
  assert.match(customCss, /@import '\.\/components\/cookiebot\.css';/);
});
