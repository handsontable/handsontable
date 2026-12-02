// Removes the canonical link from a previously-built, frozen docs version.
//
// Older docs versions are served with `X-Robots-Tag: noindex` (worker
// `withIndexingHeaders()`), so search engines drop them. Most of them also
// carry a `<link rel="canonical">` that points at the current, unversioned
// page. A `noindex` page with a canonical that points elsewhere sends two
// conflicting signals, and a search engine may apply the `noindex` to the
// canonical target - the current docs. So the canonical goes: a `noindex`
// page does not need one.
//
// Two places hold it:
//
// - The HTML of every build, in either attribute order: VuePress
//   (<= 17.0) writes `<link href="..." rel="canonical" />`, Astro (>= 17.1)
//   writes `<link rel="canonical" href="..."/>`.
// - The VuePress app bundle (`assets/js/app.*.js`). Its root mixin runs
//   `updateCanonicalLink()` on mount and on every route change: it removes
//   the canonical, then inserts `this.$canonicalUrl` again. Only the insert
//   is disabled, so after hydration the page holds no canonical either.
//   Astro adds none on the client.
//
// Usage: node stripCanonicalLinks.mjs <dir>

import { readdir, readFile, writeFile } from 'node:fs/promises';
import { basename, extname, join, relative, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

/**
 * A `<link>` tag whose `rel` is `canonical`, quoted or not, in any case. The
 * whitespace before `rel` keeps a `data-rel` attribute from matching.
 */
const CANONICAL_LINK_PATTERN = /<link\b[^>]*\srel=(["']?)canonical\1[^>]*>/gi;

/**
 * The VuePress app bundle, which holds the root mixin.
 */
const VUEPRESS_APP_BUNDLE_PATTERN = /^app\.[\w-]+\.js$/;

/**
 * The guard of the insert in the minified VuePress 1 `updateCanonicalLink()`,
 * the same in every deployed VuePress build (9.0 to 17.0). Replaced with
 * `!1&&`, so the insert never runs and the patch cannot match twice.
 */
const VUEPRESS_CANONICAL_INSERT_PATTERN = /this\.\$canonicalUrl&&(document\.head\.insertAdjacentHTML\("beforeend",)/g;

/**
 * Strips the canonical link from every `.html` file under `dir`, and disables
 * the client-side canonical insert in every `.js` file under `assets/js/`.
 *
 * @param {string} dir - Directory containing one version's built docs.
 * @returns {Promise<number>} Number of files that were changed.
 */
export async function stripCanonicalLinks(dir) {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  const files = entries
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath ?? entry.path, entry.name));
  const htmlFiles = files.filter((file) => extname(file) === '.html');
  const bundleFiles = files.filter(
    (file) => extname(file) === '.js' && relative(dir, file).split(sep).slice(0, 2).join('/') === 'assets/js'
  );

  let changedCount = 0;
  let patchedBundleCount = 0;

  for (const file of [...htmlFiles, ...bundleFiles]) {
    const original = await readFile(file, 'utf-8');
    const isHtml = extname(file) === '.html';
    const rewritten = isHtml
      ? original.replace(CANONICAL_LINK_PATTERN, '')
      : original.replace(VUEPRESS_CANONICAL_INSERT_PATTERN, '!1&&$1');

    if (rewritten !== original) {
      await writeFile(file, rewritten, 'utf-8');
      changedCount += 1;
      patchedBundleCount += isHtml ? 0 : 1;
    }
  }

  // Every deployed VuePress build matched when this was written. A build that
  // does not would bring its canonical back on the client, and nothing else
  // would show it, so say so in the deploy log.
  const hasAppBundle = bundleFiles.some((file) => VUEPRESS_APP_BUNDLE_PATTERN.test(basename(file)));

  if (hasAppBundle && patchedBundleCount === 0) {
    console.warn(
      `No VuePress canonical insert found in ${dir}/assets/js - the client may still add a canonical link.`
    );
  }

  return changedCount;
}

// See rewriteVersionedPaths.mjs: process.argv[1] can be relative, so it is
// resolved the way Node resolves import.meta.url before the comparison.
const isMainModule = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMainModule) {
  const [dir] = process.argv.slice(2);

  if (!dir) {
    console.error('Usage: node stripCanonicalLinks.mjs <dir>');
    process.exitCode = 1;
  } else {
    const changedCount = await stripCanonicalLinks(dir);

    console.log(`Removed the canonical link in ${changedCount} file(s) under ${dir}.`);
  }
}
