import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { pointSocialImagesAtDeploy } from '../pointSocialImagesAtDeploy.mjs';
import { socialCardHead, socialImageHead } from '../../src/lib/social-image.mjs';

const PREVIEW = 'https://pr-1.handsontable-docs-staging.pages.dev';

const html = entries => entries
  .map(({ attrs }) => `<meta ${Object.entries(attrs).map(([key, value]) => `${key}="${value}"`).join(' ')}/>`)
  .join('');

test('points the card and the cover at the deploy, and leaves other production URLs alone', async() => {
  const dir = await mkdtemp(join(tmpdir(), 'social-deploy-'));
  const canonical = '<link rel="canonical" href="https://handsontable.com/docs/react-data-grid/api/filters/"/>'
    + '<meta property="og:url" content="https://handsontable.com/docs/react-data-grid/api/filters/"/>';

  try {
    await mkdir(join(dir, 'api'));
    await writeFile(join(dir, 'index.html'), html(socialImageHead()));
    await writeFile(join(dir, 'api/filters.html'), canonical + html(socialCardHead('api/filters', 'Filters')));

    assert.equal(await pointSocialImagesAtDeploy(dir, PREVIEW), 2);

    const cover = await readFile(join(dir, 'index.html'), 'utf8');
    const card = await readFile(join(dir, 'api/filters.html'), 'utf8');

    for (const key of ['property="og:image"', 'name="twitter:image"']) {
      assert.ok(cover.includes(`<meta ${key} content="${PREVIEW}/docs/handsontable-docs-cover.png"/>`), key);
      assert.ok(card.includes(`<meta ${key} content="${PREVIEW}/docs/social/api/filters.jpg"/>`), key);
    }

    assert.ok(card.startsWith(canonical));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('the staging workflow runs it on the deploy copy, once the address is known and before the deploy', async() => {
  const workflow = await readFile(
    resolve(dirname(fileURLToPath(import.meta.url)), '../../../.github/workflows/docs-staging.yml'), 'utf8');
  const target = workflow.indexOf('id: cf-target');
  const rewrite = workflow.indexOf('node deploy/pointSocialImagesAtDeploy.mjs deploy/preview/docs "$DEPLOY_ORIGIN"');
  const deploy = workflow.indexOf('wrangler pages deploy');

  assert.ok(target > 0 && target < rewrite && rewrite < deploy, `${target} < ${rewrite} < ${deploy}`);
  // Develop has no `develop.` alias: it is served at the project's own address.
  assert.match(workflow, /DEPLOY_ORIGIN: \$\{\{ steps\.cf-target\.outputs\.is_production == 'true' && 'https:\/\/handsontable-docs-staging\.pages\.dev' \|\| format\('https:\/\/\{0\}\.handsontable-docs-staging\.pages\.dev', steps\.cf-target\.outputs\.branch\) \}\}/);
});
