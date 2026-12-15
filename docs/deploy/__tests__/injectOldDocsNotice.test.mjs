import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import {
  bannerHtml,
  dialogTemplateHtml,
  escapeHtml,
  frameworkPrefixOf,
  injectOldDocsNotice,
  installNoticeAssets,
  isOlderThan,
  loadNoticeAssets,
} from '../injectOldDocsNotice.mjs';

const run = promisify(execFile);
const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'old-docs-notice');
const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'injectOldDocsNotice.mjs');
const LATEST = '19.0';

const fixture = (name) => readFile(join(FIXTURES, name), 'utf-8');

async function withFixtureDir(files, callback) {
  const dir = await mkdtemp(join(tmpdir(), 'inject-old-docs-notice-'));

  try {
    for (const [relativePath, content] of Object.entries(files)) {
      const filePath = join(dir, relativePath);

      await mkdir(join(filePath, '..'), { recursive: true });
      await writeFile(filePath, content, 'utf-8');
    }

    await callback(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const count = (text, needle) => text.split(needle).length - 1;

// One saved page per VuePress generation: A is the flat 9.0 to 12.0 layout, B
// the 12.1 to 14.0 one with the framework in the path, C the 14.1 to 16.2 one
// whose banner follows the content, D 17.0 with the breadcrumbs in a header,
// plus one API page.
const VUEPRESS_PAGES = [
  ['A 9.0', 'vuepress-a-9.0.html', '9.0', 'index.html'],
  ['B 12.4', 'vuepress-b-12.4.html', '12.4', 'javascript-data-grid/index.html'],
  ['C 14.6', 'vuepress-c-14.6.html', '14.6', 'javascript-data-grid/index.html'],
  ['D 17.0', 'vuepress-d-17.0.html', '17.0', 'javascript-data-grid/index.html'],
  // An API page renders `<main class="page api">`, every version from 9.0 to 17.0.
  ['D 17.0 API', 'vuepress-d-api-17.0.html', '17.0', 'javascript-data-grid/api/core/index.html'],
];

for (const [label, fixtureName, version, pagePath] of VUEPRESS_PAGES) {
  test(`VuePress ${label}: leaves everything from #app on byte-identical and stages the banner before it`, async () => {
    const original = await fixture(fixtureName);

    await withFixtureDir({ [pagePath]: original }, async (dir) => {
      const changedCount = await injectOldDocsNotice(dir, version, LATEST);
      const output = await readFile(join(dir, pagePath), 'utf-8');
      const appStart = original.indexOf('<div id="app"');
      const bodyEnd = original.lastIndexOf('</body>');

      assert.equal(changedCount, 1);
      // The whole server-rendered app and the scripts after it: editing any of
      // it breaks the next client-side route change.
      assert.ok(output.includes(original.slice(appStart, bodyEnd)));

      const bannerStart = output.indexOf('id="hot-old-docs-banner"');

      assert.ok(bannerStart !== -1 && bannerStart < output.indexOf('<div id="app"'));
      assert.match(output, /<div id="hot-old-docs-banner"[^>]* data-staged inert>/);
      assert.match(output, new RegExp(`data-current="${version.replace('.', '\\.')}" data-latest="19\\.0"`));
      assert.match(output, /<template id="hot-old-docs-dialog-template">/);
      // The old banner stays in the markup: it is hidden by the script only.
      assert.ok(output.includes('version-alert'));
    });
  });
}

for (const [label, fixtureName, version] of [
  ['17.1', 'astro-17.1.html', '17.1'],
  ['18.1', 'astro-18.1.html', '18.1'],
]) {
  test(`Astro ${label}: replaces the old aside with the new banner before the title`, async () => {
    const original = await fixture(fixtureName);

    await withFixtureDir({ 'javascript-data-grid/index.html': original }, async (dir) => {
      await injectOldDocsNotice(dir, version, LATEST);
      const output = await readFile(join(dir, 'javascript-data-grid/index.html'), 'utf-8');

      assert.equal(count(output, 'hot-newer-version-banner'), 0);
      assert.equal(count(output, 'hot-newer-version-link'), 0);
      assert.equal(count(output, 'id="hot-old-docs-banner"'), 1);
      assert.ok(output.indexOf('id="hot-old-docs-banner"') < output.indexOf('id="_top"'));
      // Visible in the static HTML: an Astro page has nothing to hydrate.
      assert.doesNotMatch(output, /data-staged/);

      // Everything from the title row on, including the frozen page script, is
      // the original text.
      const titleStart = original.indexOf('<div class="hot-title-row') !== -1
        ? original.indexOf('<div class="hot-title-row')
        : original.indexOf('<h1 id="_top"');

      assert.ok(output.includes(original.slice(titleStart, original.indexOf('</body>'))));
    });
  });
}

test('Astro: a page with the title but no old aside is not touched', async () => {
  const page = '<html><head></head><body><h1 id="_top">404</h1></body></html>';

  await withFixtureDir({ '404.html': page }, async (dir) => {
    assert.equal(await injectOldDocsNotice(dir, '18.1', LATEST), 0);
    assert.equal(await readFile(join(dir, '404.html'), 'utf-8'), page);
  });
});

test('Astro: a develop-shaped <div role="note"> banner with nested divs is removed whole', async () => {
  const original = await fixture('astro-div-banner.html');

  await withFixtureDir({ 'javascript-data-grid/index.html': original }, async (dir) => {
    assert.equal(await injectOldDocsNotice(dir, '18.1', LATEST), 1);
    const output = await readFile(join(dir, 'javascript-data-grid/index.html'), 'utf-8');

    // A lazy match up to the first </div> would leave these two behind.
    assert.equal(count(output, 'hot-newer-version-banner'), 0);
    assert.equal(count(output, 'hot-newer-version-link'), 0);
    assert.equal(count(output, 'hot-newer-version-banner__actions'), 0);
    assert.equal(count(output, 'id="hot-old-docs-banner"'), 1);
    // The markup after the banner is the original text, and the document stays balanced.
    assert.ok(output.includes(original.slice(original.indexOf('<div class="hot-title-row'), original.indexOf('</body>'))));
    assert.equal(count(output, '</div>'), count(output, '<div'));
  });
});

test('Astro: a div banner page that carries the popup template is skipped entirely', async () => {
  const original = (await fixture('astro-div-banner.html')).replace(
    '</body>',
    '<template id="hot-newer-version-dialog-template"><dialog></dialog></template></body>'
  );

  await withFixtureDir({ 'index.html': original }, async (dir) => {
    assert.equal(await injectOldDocsNotice(dir, '18.1', LATEST), 0);
    assert.equal(await readFile(join(dir, 'index.html'), 'utf-8'), original);
  });
});

test('Astro: a banner that never closes leaves the page untouched', async () => {
  const page = '<html><head></head><body><div id="hot-newer-version-banner" role="note"><div>open'
    + '<h1 id="_top">Title</h1></body></html>';

  await withFixtureDir({ 'index.html': page }, async (dir) => {
    assert.equal(await injectOldDocsNotice(dir, '18.1', LATEST), 0);
    assert.equal(await readFile(join(dir, 'index.html'), 'utf-8'), page);
  });
});

test('writes every page through a temp file, so no half-written page or leftover temp file remains', async () => {
  const files = {
    'javascript-data-grid/index.html': await fixture('astro-18.1.html'),
    'index.html': await fixture('vuepress-c-14.6.html'),
  };

  await withFixtureDir(files, async (dir) => {
    await injectOldDocsNotice(dir, '18.1', LATEST);
    const names = (await readdir(dir, { recursive: true })).filter((name) => name.endsWith('.tmp'));

    assert.deepEqual(names, []);
  });
});

test('a page whose temp file cannot be written stays untouched', async () => {
  const original = await fixture('vuepress-c-14.6.html');

  await withFixtureDir({ 'index.html': original }, async (dir) => {
    // A directory where the temp file goes makes the write fail. A page written in place would
    // not notice it and change.
    await mkdir(join(dir, `index.html.${process.pid}.tmp`));

    await assert.rejects(injectOldDocsNotice(dir, '14.6', LATEST));
    assert.equal(await readFile(join(dir, 'index.html'), 'utf-8'), original);
  });
});

test('the stylesheet hides a VuePress page\'s old banner only once the new one is in place', async () => {
  const css = (await readFile(join(dirname(SCRIPT), 'assets', 'old-docs-notice.css'), 'utf-8'))
    .replace(/\/\*[\s\S]*?\*\//g, '');
  const hidingSelectors = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, , body]) => /display:\s*none/.test(body))
    .flatMap(([, selectors]) => selectors.split(',').map((selector) => selector.trim()))
    .filter((selector) => /\.page-top|\.version-alert/.test(selector));

  // A reader without JavaScript never gets the new banner, so the old one must stay for them.
  assert.ok(hidingSelectors.length >= 2, `found ${hidingSelectors.length} selectors that hide the old banner`);

  for (const selector of hidingSelectors) {
    assert.match(selector, /^html\.hot-old-docs-ready /, selector);
  }
});

test('leaves pages with no anchor, and pages of a current build, byte-identical', async () => {
  const astro = await fixture('astro-18.1.html');
  const files = {
    '404.html': await fixture('vuepress-404-12.4.html'),
    'javascript-data-grid/demo/example1.html': '<!doctype html><html><head><title>Example</title></head><body><div id="example1"></div></body></html>',
    // A build made from the current PageTitle.astro: it has the popup template.
    'javascript-data-grid/index.html': astro.replace(
      '</body>',
      '<template id="hot-newer-version-dialog-template"><dialog></dialog></template></body>'
    ),
  };

  await withFixtureDir(files, async (dir) => {
    assert.equal(await injectOldDocsNotice(dir, '18.1', LATEST), 0);

    for (const [relativePath, content] of Object.entries(files)) {
      assert.equal(await readFile(join(dir, relativePath), 'utf-8'), content, relativePath);
    }
  });
});

test('is idempotent: a second run changes nothing', async () => {
  const files = {
    'javascript-data-grid/index.html': await fixture('vuepress-c-14.6.html'),
    'react-data-grid/index.html': await fixture('astro-18.1.html'),
  };

  await withFixtureDir(files, async (dir) => {
    const first = await injectOldDocsNotice(dir, '14.6', LATEST);
    const afterFirst = await Promise.all(Object.keys(files).map((file) => readFile(join(dir, file), 'utf-8')));
    const second = await injectOldDocsNotice(dir, '14.6', LATEST);
    const afterSecond = await Promise.all(Object.keys(files).map((file) => readFile(join(dir, file), 'utf-8')));

    assert.equal(first, 2);
    assert.equal(second, 0);
    assert.deepEqual(afterSecond, afterFirst);
  });
});

test('adds the stylesheet, the script, and the popup template once per page', async () => {
  const assets = await loadNoticeAssets();

  await withFixtureDir({ 'javascript-data-grid/index.html': await fixture('vuepress-b-12.4.html') }, async (dir) => {
    await injectOldDocsNotice(dir, '12.4', LATEST);
    await injectOldDocsNotice(dir, '12.4', LATEST);
    const output = await readFile(join(dir, 'javascript-data-grid/index.html'), 'utf-8');

    assert.equal(count(output, `<link rel="stylesheet" href="/docs/_old-docs-notice/${assets.css.name}">`), 1);
    assert.equal(count(output, `<script defer src="/docs/_old-docs-notice/${assets.js.name}"></script>`), 1);
    assert.equal(count(output, 'id="hot-old-docs-dialog-template"'), 1);
    assert.ok(output.indexOf('_old-docs-notice/') < output.indexOf('</head>'));
    // The template is the last thing before the closing body tag.
    assert.match(output, /<\/template><\/body>/);
    // The asset URLs carry no version segment: they are served once, for all.
    assert.doesNotMatch(output, /\/docs\/12\.4\/_old-docs-notice/);
  });
});

test('names the assets by their content', async () => {
  const assets = await loadNoticeAssets();

  assert.match(assets.css.name, /^notice\.[0-9a-f]{10}\.css$/);
  assert.match(assets.js.name, /^notice\.[0-9a-f]{10}\.js$/);

  await withFixtureDir({}, async (dir) => {
    const names = await installNoticeAssets(dir);

    assert.deepEqual(names, [assets.css.name, assets.js.name]);
    assert.deepEqual((await readdir(join(dir, '_old-docs-notice'))).sort(), [...names].sort());
    assert.equal(await readFile(join(dir, '_old-docs-notice', assets.js.name), 'utf-8'), assets.js.content);
  });
});

test('bakes the framework prefix of each page into its links', async () => {
  const page = await fixture('astro-18.1.html');
  const files = {
    'javascript-data-grid/a/index.html': page,
    'react-data-grid/a/index.html': page,
    'angular-data-grid/a/index.html': page,
    'vue-data-grid/a/index.html': page,
    // The flat layout of 9.0 to 12.0 has no prefix in the path.
    'getting-started/index.html': page,
  };
  const expected = {
    'javascript-data-grid/a/index.html': 'javascript-data-grid',
    'react-data-grid/a/index.html': 'react-data-grid',
    'angular-data-grid/a/index.html': 'angular-data-grid',
    'vue-data-grid/a/index.html': 'vue-data-grid',
    'getting-started/index.html': 'javascript-data-grid',
  };

  await withFixtureDir(files, async (dir) => {
    await injectOldDocsNotice(dir, '18.1', LATEST);

    for (const [file, prefix] of Object.entries(expected)) {
      const output = await readFile(join(dir, file), 'utf-8');

      assert.ok(output.includes(`data-switch href="https://handsontable.com/docs/${prefix}/"`), file);
      assert.ok(
        output.includes(`href="https://handsontable.com/docs/${prefix}/changes-between-versions/?from=18.1&amp;to=19.0"`),
        file
      );
      assert.ok(output.includes(`data-prefix="${prefix}"`), file);
    }
  });
});

test('frameworkPrefixOf reads the first path segment only', () => {
  assert.equal(frameworkPrefixOf('react-data-grid/x/index.html'), 'react-data-grid');
  assert.equal(frameworkPrefixOf('index.html'), 'javascript-data-grid');
  // A segment further down is a page name, not a framework.
  assert.equal(frameworkPrefixOf('recipes/vue-data-grid/index.html'), 'javascript-data-grid');
});

test('escapes everything it inserts', () => {
  assert.equal(escapeHtml(`<a href="x">&'</a>`), '&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;');

  const hostile = '1.0"><script>alert(1)</script>';
  const banner = bannerHtml({ version: hostile, latestVersion: LATEST, prefix: 'javascript-data-grid', staged: false });
  const template = dialogTemplateHtml({ version: hostile, latestVersion: LATEST, prefix: 'javascript-data-grid' });

  for (const markup of [banner, template]) {
    assert.doesNotMatch(markup, /<script/);
    assert.ok(markup.includes('1.0&quot;&gt;&lt;script&gt;'));
  }

  // The `&` between the two query parameters is an entity in the attribute.
  assert.ok(bannerHtml({ version: '9.0', latestVersion: LATEST, prefix: 'react-data-grid', staged: false })
    .includes('?from=9.0&amp;to=19.0'));
});

test('rejects a version that is not "major.minor"', async () => {
  await withFixtureDir({}, async (dir) => {
    await assert.rejects(() => injectOldDocsNotice(dir, '18.1.3', LATEST), /version/);
    await assert.rejects(() => injectOldDocsNotice(dir, '18.1', '19.0.0'), /latestVersion/);
    await assert.rejects(() => injectOldDocsNotice(dir, '', LATEST), /version/);
  });
});

test('adds nothing for a version that is not older than the latest', async () => {
  const page = await fixture('vuepress-b-12.4.html');

  await withFixtureDir({ 'index.html': page }, async (dir) => {
    assert.equal(await injectOldDocsNotice(dir, '19.0', '19.0'), 0);
    assert.equal(await injectOldDocsNotice(dir, '20.0', '19.0'), 0);
    assert.equal(await readFile(join(dir, 'index.html'), 'utf-8'), page);
  });
});

test('compares minors as numbers', () => {
  assert.equal(isOlderThan('9.0', '19.0'), true);
  assert.equal(isOlderThan('18.1', '19.0'), true);
  assert.equal(isOlderThan('19.0', '19.0'), false);
  assert.equal(isOlderThan('19.1', '19.0'), false);
  assert.equal(isOlderThan('10.0', '9.0'), false);
});

test('the command line exits non-zero on a bad version and zero on a good run', async () => {
  const page = await fixture('astro-17.1.html');

  await withFixtureDir({ 'javascript-data-grid/index.html': page }, async (dir) => {
    await assert.rejects(() => run('node', [SCRIPT, dir, '17.1.2', LATEST]), (error) => error.code === 1);

    const { stdout } = await run('node', [SCRIPT, dir, '17.1', LATEST]);

    assert.match(stdout, /Added the old-docs notice to 1 file\(s\)/);
  });

  await withFixtureDir({}, async (dir) => {
    const { stdout } = await run('node', [SCRIPT, '--install-assets', dir]);

    assert.match(stdout, /Copied the old-docs notice assets/);
    assert.equal((await readdir(join(dir, '_old-docs-notice'))).length, 2);
  });
});
