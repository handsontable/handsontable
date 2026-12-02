import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { stripCanonicalLinks } from '../stripCanonicalLinks.mjs';

async function withFixtureDir(files, run) {
  const dir = await mkdtemp(join(tmpdir(), 'strip-canonical-links-'));

  try {
    for (const [relativePath, content] of Object.entries(files)) {
      const filePath = join(dir, relativePath);

      await mkdir(join(filePath, '..'), { recursive: true });
      await writeFile(filePath, content, 'utf-8');
    }

    await run(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// The two shapes the frozen builds ship, copied from the live pages.
const VUEPRESS_HEAD = '<head><meta charset="utf-8">' +
  '<link href="https://handsontable.com/docs/javascript-data-grid/installation/" rel="canonical" />' +
  '<link rel="icon" href="/docs/12.4/favicon.png"></head>';
const ASTRO_HEAD = '<head><meta charset="utf-8">' +
  '<link rel="canonical" href="https://handsontable.com/docs/javascript-data-grid/installation/"/>' +
  '<link rel="stylesheet" href="/docs/17.1/_astro/index.css"></head>';

test('removes the canonical link in both attribute orders and keeps the other links', async() => {
  await withFixtureDir(
    {
      'javascript-data-grid/installation/index.html': VUEPRESS_HEAD,
      'react-data-grid/installation/index.html': ASTRO_HEAD,
    },
    async(dir) => {
      const changedCount = await stripCanonicalLinks(dir);
      const vuepress = await readFile(join(dir, 'javascript-data-grid/installation/index.html'), 'utf-8');
      const astro = await readFile(join(dir, 'react-data-grid/installation/index.html'), 'utf-8');

      assert.equal(changedCount, 2);
      assert.doesNotMatch(vuepress, /canonical/);
      assert.doesNotMatch(astro, /canonical/);
      assert.match(vuepress, /<link rel="icon" href="\/docs\/12\.4\/favicon\.png">/);
      assert.match(astro, /<link rel="stylesheet" href="\/docs\/17\.1\/_astro\/index\.css">/);
    }
  );
});

test('removes a self-canonical and an unquoted or upper-case rel too, but not a data-rel', async() => {
  const dataRel = '<link data-rel="canonical" href="https://handsontable.com/docs/">';

  await withFixtureDir(
    {
      'a.html': '<link href="https://handsontable.com/docs/16.2/javascript-data-grid/" rel="canonical" />',
      'b.html': '<LINK REL=canonical HREF="https://handsontable.com/docs/">',
      'c.html': dataRel,
    },
    async(dir) => {
      assert.equal(await stripCanonicalLinks(dir), 2);
      assert.equal(await readFile(join(dir, 'a.html'), 'utf-8'), '');
      assert.equal(await readFile(join(dir, 'b.html'), 'utf-8'), '');
      assert.equal(await readFile(join(dir, 'c.html'), 'utf-8'), dataRel);
    }
  );
});

// The `updateCanonicalLink()` method of the VuePress 1 root mixin, as minified
// in the live 12.4 and 16.2 app bundles. It runs on mount and on every route
// change, so a canonical stripped from the HTML comes back after hydration
// unless the insert is disabled.
const VUEPRESS_12_4_BUNDLE = 'updateCanonicalLink(){fo(),this.$canonicalUrl&&' +
  'document.head.insertAdjacentHTML("beforeend",bo(this.$canonicalUrl))}';
const VUEPRESS_16_2_BUNDLE = 'updateCanonicalLink(){bo(),this.$canonicalUrl&&' +
  'document.head.insertAdjacentHTML("beforeend",yo(this.$canonicalUrl))}';

test('disables the client-side canonical insert in the VuePress app bundle, once', async() => {
  await withFixtureDir(
    {
      'assets/js/app.1613f2f5.js': VUEPRESS_12_4_BUNDLE,
      'assets/js/app.b3dfa665.js': VUEPRESS_16_2_BUNDLE,
    },
    async(dir) => {
      assert.equal(await stripCanonicalLinks(dir), 2);

      const old = await readFile(join(dir, 'assets/js/app.1613f2f5.js'), 'utf-8');
      const recent = await readFile(join(dir, 'assets/js/app.b3dfa665.js'), 'utf-8');

      assert.equal(old, 'updateCanonicalLink(){fo(),!1&&' +
        'document.head.insertAdjacentHTML("beforeend",bo(this.$canonicalUrl))}');
      assert.equal(recent, 'updateCanonicalLink(){bo(),!1&&' +
        'document.head.insertAdjacentHTML("beforeend",yo(this.$canonicalUrl))}');

      assert.equal(await stripCanonicalLinks(dir), 0);
    }
  );
});

test('is idempotent and leaves files with no canonical, and non-HTML files, untouched', async() => {
  const sitemap = '<urlset><url><loc>https://handsontable.com/docs/16.2/</loc></url></urlset>';
  const prose = '<p>Set rel="canonical" on a link to name the preferred URL.</p>';
  // The VuePress insert, but outside `assets/js/`: only the app bundles are patched.
  const script = VUEPRESS_16_2_BUNDLE;

  await withFixtureDir(
    {
      'index.html': ASTRO_HEAD,
      'prose.html': prose,
      'sitemap.xml': sitemap,
      '_astro/app.js': script,
    },
    async(dir) => {
      assert.equal(await stripCanonicalLinks(dir), 1);
      assert.equal(await stripCanonicalLinks(dir), 0);
      assert.equal(await readFile(join(dir, 'prose.html'), 'utf-8'), prose);
      assert.equal(await readFile(join(dir, 'sitemap.xml'), 'utf-8'), sitemap);
      assert.equal(await readFile(join(dir, '_astro/app.js'), 'utf-8'), script);
    }
  );
});

test('warns when a VuePress app bundle is present but none had the canonical insert', async(t) => {
  const warn = t.mock.method(console, 'warn', () => {});

  await withFixtureDir(
    {
      'index.html': VUEPRESS_HEAD,
      'assets/js/app.0000.js': 'updateCanonicalLink(){}',
    },
    async(dir) => {
      await stripCanonicalLinks(dir);
    }
  );

  assert.equal(warn.mock.callCount(), 1);
  assert.match(warn.mock.calls[0].arguments[0], /canonical insert/);

  await withFixtureDir(
    {
      'index.html': VUEPRESS_HEAD,
      'assets/js/app.b3dfa665.js': VUEPRESS_16_2_BUNDLE,
    },
    async(dir) => {
      await stripCanonicalLinks(dir);
    }
  );

  assert.equal(warn.mock.callCount(), 1);
});
