import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  SOCIAL_IMAGE,
  pageSlug,
  socialCardHead,
  socialCardPath,
  socialImageHead,
  withSocialCard,
} from '../social-image.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const docsRoot = resolve(here, '../../..');

/**
 * Returns the meta entries keyed by their `property` or `name`.
 *
 * @returns {Map<string, string>}
 */
function metaByKey() {
  return new Map(socialImageHead().map(({ attrs }) => [attrs.property ?? attrs.name, attrs.content]));
}

test('the head entries name the image with an absolute URL for Open Graph and X', () => {
  const meta = metaByKey();

  assert.equal(meta.get('og:image'), 'https://handsontable.com/docs/handsontable-docs-cover.png');
  assert.equal(meta.get('twitter:image'), meta.get('og:image'));
  assert.equal(meta.get('og:image:width'), String(SOCIAL_IMAGE.width));
  assert.equal(meta.get('og:image:height'), String(SOCIAL_IMAGE.height));
  assert.ok(meta.get('og:image:alt'));
  assert.equal(meta.get('twitter:image:alt'), meta.get('og:image:alt'));
  assert.ok(SOCIAL_IMAGE.url.endsWith(`/docs/${SOCIAL_IMAGE.file}`));
});

test('the declared size matches the PNG in docs/public', () => {
  const png = readFileSync(resolve(docsRoot, 'public', SOCIAL_IMAGE.file));

  // PNG signature, then the IHDR chunk: width and height are big-endian at bytes 16 and 20.
  assert.equal(png.subarray(1, 4).toString('latin1'), 'PNG');
  assert.equal(png.subarray(12, 16).toString('latin1'), 'IHDR');
  assert.equal(png.readUInt32BE(16), SOCIAL_IMAGE.width);
  assert.equal(png.readUInt32BE(20), SOCIAL_IMAGE.height);
});

test('the docs config puts the social image entries in the Starlight head', () => {
  const config = readFileSync(resolve(docsRoot, 'astro.config.mjs'), 'utf8');

  assert.match(config, /^import \{ socialImageHead \} from '\.\/src\/lib\/social-image\.mjs';$/m);
  assert.match(config, /^\s*\.\.\.socialImageHead\(\),$/m);
});

test('the docs build draws the cards that the page tags point at', () => {
  const config = readFileSync(resolve(docsRoot, 'astro.config.mjs'), 'utf8');

  // Without this integration every page would point at an image that does not exist.
  assert.match(config, /^import \{ listCardPages, renderCards \} from '\.\/src\/lib\/social-card\.mjs';$/m);
  assert.match(config, /'astro:build:done': async\(\{ dir, logger \}\) => \{\s*await renderCards\(\{\s*pages: listCardPages\(/);
  assert.match(config, /^\s*socialCardsIntegration\(\),$/m);
});

test('pageSlug derives the slug from a permalink', () => {
  assert.equal(pageSlug('/'), 'index');
  assert.equal(pageSlug('/column-sorting'), 'column-sorting');
  assert.equal(pageSlug('/api/'), 'api');
  assert.equal(pageSlug('/api/hidden-columns'), 'api/hidden-columns');
});

test('a page card has a path of its own, and the landing page has none', () => {
  assert.equal(socialCardPath('api/filters'), 'social/api/filters.jpg');
  assert.equal(socialCardPath('index'), null);
});

test('the card entries come as one group, with og:image before its size and alt', () => {
  const url = 'https://handsontable.com/docs/social/column-sorting.jpg';
  const alt = 'Handsontable DataGrid docs: Column sorting';

  // Open Graph reads a structured property (width, height, alt) as part of the og:image above it.
  assert.deepEqual(
    socialCardHead('column-sorting', 'Column sorting').map(({ attrs }) => [attrs.property ?? attrs.name, attrs.content]),
    [
      ['og:image', url],
      ['og:image:width', '1160'],
      ['og:image:height', '600'],
      ['og:image:alt', alt],
      ['twitter:image', url],
      ['twitter:image:alt', alt],
    ]
  );
});

test('withSocialCard adds the card to the page head and keeps the other entries', () => {
  const title = { tag: 'title', content: 'Column sorting | Handsontable DataGrid for React' };
  const { head } = withSocialCard({ title: 'Column sorting', head: [title] }, 'column-sorting');

  assert.deepEqual(head[0], title);
  assert.equal(head[1].attrs.content, 'https://handsontable.com/docs/social/column-sorting.jpg');
  assert.equal(head.length, 7);
});

test('withSocialCard leaves the landing page and a page with its own og:image alone', () => {
  const landing = { title: 'Handsontable DataGrid documentation' };
  const own = {
    title: 'Column sorting',
    head: [{ tag: 'meta', attrs: { property: 'og:image', content: 'https://handsontable.com/own.png' } }],
  };

  assert.equal(withSocialCard(landing, 'index'), landing);
  assert.equal(withSocialCard(own, 'column-sorting'), own);
});
