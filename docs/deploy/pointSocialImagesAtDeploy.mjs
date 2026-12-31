#!/usr/bin/env node

// Points the link-preview images of a staging or pull request deploy at that
// deploy.
//
// A docs build writes production URLs into the `og:image` and `twitter:image`
// tags. A card that is not released yet answers 404 there, so a preview link
// shared on Slack would show a broken image. `docs-staging.yml` runs this on the
// copy it deploys. The production deploy never runs it.
//
// Usage: node pointSocialImagesAtDeploy.mjs <dir> <origin>

import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const IMAGE_TAG_PATTERN = /((?:property="og:image"|name="twitter:image") content=")https:\/\/handsontable\.com(?=\/docs\/)/g;

/**
 * Rewrites the image tags of every `.html` file under `dir`.
 *
 * @param {string} dir The directory that is deployed at `/docs/`.
 * @param {string} origin The address of the deploy, with no trailing slash.
 * @returns {Promise<number>} The number of rewritten files.
 */
export async function pointSocialImagesAtDeploy(dir, origin) {
  let count = 0;

  for (const file of await readdir(dir, { recursive: true })) {
    if (file.endsWith('.html')) {
      const path = join(dir, file);
      const original = await readFile(path, 'utf8');
      const rewritten = original.replace(IMAGE_TAG_PATTERN, `$1${origin}`);

      if (rewritten !== original) {
        await writeFile(path, rewritten);
        count += 1;
      }
    }
  }

  return count;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [dir, origin] = process.argv.slice(2);

  if (!dir || !origin) {
    console.error('Usage: node pointSocialImagesAtDeploy.mjs <dir> <origin>');
    process.exit(1);
  }

  console.log(`Pointed the social images of ${await pointSocialImagesAtDeploy(dir, origin)} pages at ${origin}.`);
}
