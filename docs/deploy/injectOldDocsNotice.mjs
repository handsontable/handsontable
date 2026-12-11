// Adds the "old docs" banner and popup to every previously-built, frozen docs
// version (9.0 to 18.1) at assembly time.
//
// The current docs show that notice from `PageTitle.astro`, but the frozen
// versions are extracted verbatim from per-version Docker images on every
// deploy and are never rebuilt, so readers of a version that is not the latest
// would keep the one-line banner of their own build. This script gives all of
// them the same notice from one place.
//
// Both versions (the page's and the latest) are baked into the HTML, because
// every release reassembles the whole site: nothing is fetched in the browser.
// The behavior and the styles are two static files, `assets/old-docs-notice.js`
// and `.css`, copied once into `<docs>/_old-docs-notice/` with a content hash
// in their names. A hash, not a `?v=` query, because the CDN caches a file for
// as long as its URL stays the same, and a deploy that changes the asset would
// otherwise pair the new HTML with the old script.
//
// Three markups exist in the frozen builds, and the rule for each is different:
//
// - Astro (>= 17.1): static multi-page HTML with no client router. The old
//   `#hot-newer-version-banner` (an `<aside>`, or a `<div>` in builds of a later
//   develop) is replaced in place by the new banner.
//   The new banner has its own ids, because the frozen page script still writes
//   to the old ones (it checks that they exist, so a page without them is left
//   alone), and the stylesheet hides a leftover old aside as well.
// - VuePress (9.0 to 17.0): a server-rendered Vue app. Editing the markup inside
//   `<div id="app">` makes the next client-side route change fail to update the
//   page (a hydration mismatch), so NOTHING inside `#app` is changed. The banner
//   goes just before `#app`, visually hidden and inert, which still lets crawlers
//   and text extractors read it. The script moves it into the page once the Vue
//   app exists, and only then hides the old banner, so a reader without
//   JavaScript keeps the old one.
// - Pages with neither anchor (VuePress 404 shells, example pages) are left
//   byte-identical, and so are pages that already carry the new popup template
//   (a build made from the current `PageTitle.astro`) or this script's banner.
//
// Run it after `rewriteVersionedPaths.mjs`: that script prefixes every
// `href="/docs/` with the version, and this one's asset URLs must not carry one.
//
// Usage: node injectOldDocsNotice.mjs <dir> <version> <latestVersion>
//        node injectOldDocsNotice.mjs --install-assets <docsDir>

import { createHash } from 'node:crypto';
import { chmod, mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, extname, join, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ASSETS_DIR = join(dirname(fileURLToPath(import.meta.url)), 'assets');
const ASSET_URL_BASE = '/docs/_old-docs-notice/';
const ASSET_DIR_NAME = '_old-docs-notice';

// A build made from the current PageTitle.astro already shows the notice.
const CURRENT_BUILD_MARKER = 'hot-newer-version-dialog-template';
// This script's own banner; the markers of an injected page, not the hash.
const INJECTED_MARKER = 'id="hot-old-docs-banner"';

const FRAMEWORK_PREFIXES = ['javascript-data-grid', 'react-data-grid', 'angular-data-grid', 'vue-data-grid'];
const DEFAULT_PREFIX = 'javascript-data-grid';
const VERSION_PATTERN = /^\d+\.\d+$/;

// The frozen Astro builds carry the old banner as an `<aside>`, and a build made from a later
// develop carries it as a `<div role="note">`. Only the opening tag is matched here: the end is
// found by counting, see findOldBanner().
const ASTRO_OLD_BANNER_OPEN_PATTERN = /<(aside|div)\b[^>]*\bid="hot-newer-version-banner"[^>]*>/;
const ASTRO_TITLE_PATTERN = /\bid="_top"/;
const VUEPRESS_APP_PATTERN = /<div id="app"/;
// A guide page renders `<main class="page">`, an API page `<main class="page api">`.
const VUEPRESS_PAGE_PATTERN = /<main class="page[ "]/;

const INFO_ICON = '<svg class="hot-old-docs-banner__icon" aria-hidden="true" focusable="false" width="18" height="18" '
  + 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" '
  + 'stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg>';
const CLOSE_ICON = '<svg aria-hidden="true" focusable="false" width="16" height="16" viewBox="0 0 24 24" fill="none" '
  + 'stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const ARROW_ICON = '<svg class="hot-old-docs-dialog__arrow" aria-hidden="true" focusable="false" width="16" height="16" '
  + 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" '
  + 'stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';

/**
 * @param {string} value
 * @returns {string} The value, safe in HTML text and in a double-quoted attribute.
 */
export function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * @param {string} version - "major.minor".
 * @returns {[number, number]}
 */
function parseMinor(version) {
  const [major, minor] = version.split('.').map(Number);

  return [major, minor];
}

/**
 * @param {string} version - The version of the page.
 * @param {string} latestVersion - The latest version.
 * @returns {boolean} True when `version` is older than `latestVersion`.
 */
export function isOlderThan(version, latestVersion) {
  const [major, minor] = parseMinor(version);
  const [latestMajor, latestMinor] = parseMinor(latestVersion);

  return major < latestMajor || (major === latestMajor && minor < latestMinor);
}

/**
 * Writes a file by writing a sibling temp file and renaming it over the target,
 * so that a crash or a full disk never leaves half a page behind: the deploy
 * either sees the old file or the new one. The temp name does not end in
 * `.html`, so a leftover is not mistaken for a page by a later run.
 *
 * @param {string} file - The file to write.
 * @param {string} content - Its new text.
 * @returns {Promise<void>}
 */
async function writeFileAtomic(file, content) {
  const temp = `${file}.${process.pid}.tmp`;

  try {
    // The page keeps the permissions it had; a new file keeps the default ones.
    const mode = await stat(file).then((info) => info.mode & 0o777, () => null);

    await writeFile(temp, content, 'utf-8');

    if (mode !== null) {
      await chmod(temp, mode);
    }

    await rename(temp, file);
  } catch (error) {
    await rm(temp, { force: true });
    throw error;
  }
}

/**
 * Reads the two asset files and names them by their content. The same call
 * serves the `<link>`/`<script>` tags and the copy, so the two cannot drift.
 *
 * @returns {Promise<{ css: { name: string, content: string }, js: { name: string, content: string } }>}
 */
export async function loadNoticeAssets() {
  const load = async (fileName, extension) => {
    const content = await readFile(join(ASSETS_DIR, fileName), 'utf-8');
    const hash = createHash('sha256').update(content).digest('hex').slice(0, 10);

    return { name: `notice.${hash}.${extension}`, content };
  };

  return {
    css: await load('old-docs-notice.css', 'css'),
    js: await load('old-docs-notice.js', 'js'),
  };
}

/**
 * Writes the two assets to `<docsDir>/_old-docs-notice/`, where
 * `/docs/_old-docs-notice/` serves them.
 *
 * @param {string} docsDir - The directory that is served as `/docs`.
 * @returns {Promise<string[]>} The file names written.
 */
export async function installNoticeAssets(docsDir) {
  const { css, js } = await loadNoticeAssets();
  const target = join(docsDir, ASSET_DIR_NAME);

  await mkdir(target, { recursive: true });
  await writeFileAtomic(join(target, css.name), css.content);
  await writeFileAtomic(join(target, js.name), js.content);

  return [css.name, js.name];
}

/**
 * The framework prefix of a page, from its path inside the version directory.
 * The flat 9.0 to 12.0 layout has none, so those pages use the JavaScript one.
 *
 * @param {string} relativePath - Path of the page relative to the version directory.
 * @returns {string}
 */
export function frameworkPrefixOf(relativePath) {
  const [first] = relativePath.split(sep);

  return FRAMEWORK_PREFIXES.includes(first) ? first : DEFAULT_PREFIX;
}

/**
 * Finds the whole old banner element, from its opening tag to its closing one.
 * A lazy match up to the first closing tag would stop inside a `<div>` banner
 * that holds divs of its own and leave half of it in the page, so the opening
 * and closing tags of the same name are counted instead.
 *
 * @param {string} html
 * @returns {{ start: number, end: number }|null} The offsets of the element, or null when it is
 *   missing or never closes.
 */
function findOldBanner(html) {
  const open = ASTRO_OLD_BANNER_OPEN_PATTERN.exec(html);

  if (!open) {
    return null;
  }

  const tagPattern = new RegExp(`<(/?)${open[1]}\\b[^>]*>`, 'gi');
  let depth = 1;

  tagPattern.lastIndex = open.index + open[0].length;

  for (let tag = tagPattern.exec(html); tag; tag = tagPattern.exec(html)) {
    depth += tag[1] ? -1 : 1;

    if (depth === 0) {
      return { start: open.index, end: tag.index + tag[0].length };
    }
  }

  return null;
}

function actionLinks(version, latestVersion, prefix) {
  const base = `https://handsontable.com/docs/${prefix}/`;

  return {
    latest: base,
    compare: `${base}changes-between-versions/?from=${version}&to=${latestVersion}`,
  };
}

/**
 * The banner. On a VuePress page it is staged: visually hidden and inert until
 * the script moves it into the page.
 *
 * @param {{ version: string, latestVersion: string, prefix: string, staged: boolean }} options
 * @returns {string}
 */
export function bannerHtml({ version, latestVersion, prefix, staged }) {
  const current = escapeHtml(version);
  const latest = escapeHtml(latestVersion);
  const links = actionLinks(version, latestVersion, prefix);
  const stagedAttributes = staged ? ' data-staged inert' : '';

  return `<div id="hot-old-docs-banner" class="hot-old-docs hot-old-docs-banner" role="note"`
    + ` data-current="${current}" data-latest="${latest}" data-prefix="${escapeHtml(prefix)}"${stagedAttributes}>`
    + `<div class="hot-old-docs-banner__message">${INFO_ICON}`
    + `<p class="hot-old-docs-banner__text">This page documents Handsontable ${current}. `
    + `The latest version is ${latest}.</p></div>`
    + '<div class="hot-old-docs-banner__actions">'
    + `<a class="hot-old-docs-button" data-compare href="${escapeHtml(links.compare)}"`
    + ` aria-label="See what changed between ${current} and ${latest}">See what changed</a>`
    + `<a class="hot-old-docs-button hot-old-docs-button--primary" data-switch href="${escapeHtml(links.latest)}">`
    + `Switch to ${latest}</a>`
    + '</div></div>';
}

/**
 * The popup, in a `<template>` so that its text is no part of the page until
 * the script clones it. The order of the buttons is the order of the DOM.
 *
 * @param {{ version: string, latestVersion: string, prefix: string }} options
 * @returns {string}
 */
export function dialogTemplateHtml({ version, latestVersion, prefix }) {
  const current = escapeHtml(version);
  const latest = escapeHtml(latestVersion);
  const links = actionLinks(version, latestVersion, prefix);

  return '<template id="hot-old-docs-dialog-template">'
    + '<dialog id="hot-old-docs-dialog" class="hot-old-docs hot-old-docs-dialog"'
    + ' aria-labelledby="hot-old-docs-dialog-title" aria-describedby="hot-old-docs-dialog-description">'
    + '<header class="hot-old-docs-dialog__header">'
    + '<h2 id="hot-old-docs-dialog-title" class="hot-old-docs-dialog__title">You&#39;re viewing old docs</h2>'
    + `<form method="dialog"><button type="submit" class="hot-old-docs-dialog__close" aria-label="Close">${CLOSE_ICON}</button></form>`
    + '</header>'
    + '<div class="hot-old-docs-dialog__body">'
    + `<p id="hot-old-docs-dialog-description" class="hot-old-docs-dialog__text">This page documents Handsontable ${current}. `
    + `The latest version is ${latest}.</p>`
    + '<div class="hot-old-docs-dialog__grid hot-old-docs-dialog__versions" aria-hidden="true">'
    + `<div class="hot-old-docs-dialog__version"><span class="hot-old-docs-dialog__caption">This page</span>`
    + `<span class="hot-old-docs-dialog__number">${current}</span></div>`
    + '<div class="hot-old-docs-dialog__version hot-old-docs-dialog__version--latest">'
    + `<span class="hot-old-docs-dialog__caption">Latest</span><span class="hot-old-docs-dialog__number">${latest}</span></div>`
    + `${ARROW_ICON}</div></div>`
    + '<footer class="hot-old-docs-dialog__footer"><div class="hot-old-docs-dialog__grid">'
    + `<a class="hot-old-docs-button" data-compare href="${escapeHtml(links.compare)}"`
    + ` aria-label="See what changed between ${current} and ${latest}">See what changed</a>`
    + `<a class="hot-old-docs-button hot-old-docs-button--primary" data-switch href="${escapeHtml(links.latest)}">`
    + `Switch to ${latest}</a></div>`
    + `<form method="dialog"><button type="submit" class="hot-old-docs-dialog__stay">Stay on version ${current}</button></form>`
    + '</footer></dialog></template>';
}

function headTags({ css, js }) {
  return `<link rel="stylesheet" href="${ASSET_URL_BASE}${css.name}">`
    + `<script defer src="${ASSET_URL_BASE}${js.name}"></script>`;
}

/**
 * Returns the page with the notice, or null when the page is not one to touch.
 *
 * @param {string} html
 * @param {{ version: string, latestVersion: string, prefix: string, assets: object }} options
 * @returns {string|null}
 */
export function injectIntoPage(html, { version, latestVersion, prefix, assets }) {
  if (html.includes(CURRENT_BUILD_MARKER) || html.includes(INJECTED_MARKER)) {
    return null;
  }

  const headEnd = html.indexOf('</head>');
  const bodyEnd = html.lastIndexOf('</body>');

  if (headEnd === -1 || bodyEnd === -1 || bodyEnd < headEnd) {
    return null;
  }

  const options = { version, latestVersion, prefix };
  let withBanner;

  const oldBanner = ASTRO_TITLE_PATTERN.test(html) ? findOldBanner(html) : null;

  if (oldBanner) {
    // Sliced in, not passed to String#replace, so that `$` in the markup is never read as a pattern.
    withBanner = `${html.slice(0, oldBanner.start)}${bannerHtml({ ...options, staged: false })}${html.slice(oldBanner.end)}`;
  } else if (VUEPRESS_APP_PATTERN.test(html) && VUEPRESS_PAGE_PATTERN.test(html)) {
    const appStart = html.search(VUEPRESS_APP_PATTERN);

    withBanner = `${html.slice(0, appStart)}${bannerHtml({ ...options, staged: true })}${html.slice(appStart)}`;
  } else {
    return null;
  }

  // The offsets moved, so find the two anchors again in the new text.
  const newHeadEnd = withBanner.indexOf('</head>');
  const newBodyEnd = withBanner.lastIndexOf('</body>');

  return `${withBanner.slice(0, newHeadEnd)}${headTags(assets)}${withBanner.slice(newHeadEnd, newBodyEnd)}`
    + `${dialogTemplateHtml(options)}${withBanner.slice(newBodyEnd)}`;
}

/**
 * Injects the notice into every `.html` file under `dir` that has an anchor
 * for it. A version that is not older than the latest is left alone.
 *
 * @param {string} dir - Directory containing one version's built docs.
 * @param {string} version - The version of the build, e.g. "17.1".
 * @param {string} latestVersion - The latest version, e.g. "19.0".
 * @returns {Promise<number>} Number of files that were changed.
 */
export async function injectOldDocsNotice(dir, version, latestVersion) {
  for (const [label, value] of [['version', version], ['latestVersion', latestVersion]]) {
    if (!VERSION_PATTERN.test(String(value))) {
      throw new Error(`Expected ${label} as "major.minor", got "${value}".`);
    }
  }

  if (!isOlderThan(version, latestVersion)) {
    console.log(`Version ${version} is not older than ${latestVersion}; no old-docs notice added.`);

    return 0;
  }

  const assets = await loadNoticeAssets();
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  const htmlFiles = entries
    .filter((entry) => entry.isFile() && extname(entry.name) === '.html')
    .map((entry) => join(entry.parentPath ?? entry.path, entry.name));

  let changedCount = 0;

  for (const file of htmlFiles) {
    const original = await readFile(file, 'utf-8');
    const rewritten = injectIntoPage(original, {
      version,
      latestVersion,
      prefix: frameworkPrefixOf(relative(dir, file)),
      assets,
    });

    if (rewritten !== null) {
      await writeFileAtomic(file, rewritten);
      changedCount += 1;
    }
  }

  return changedCount;
}

// See rewriteVersionedPaths.mjs: process.argv[1] can be relative, so it is
// resolved the way Node resolves import.meta.url before the comparison.
const isMainModule = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMainModule) {
  const args = process.argv.slice(2);

  try {
    if (args[0] === '--install-assets') {
      const [, docsDir] = args;

      if (!docsDir) {
        throw new Error('Usage: node injectOldDocsNotice.mjs --install-assets <docsDir>');
      }

      const names = await installNoticeAssets(docsDir);

      console.log(`Copied the old-docs notice assets to ${join(docsDir, ASSET_DIR_NAME)}: ${names.join(', ')}.`);
    } else {
      const [dir, version, latestVersion] = args;

      if (!dir || !version || !latestVersion) {
        throw new Error('Usage: node injectOldDocsNotice.mjs <dir> <version> <latestVersion>');
      }

      const changedCount = await injectOldDocsNotice(dir, version, latestVersion);

      console.log(`Added the old-docs notice to ${changedCount} file(s) under ${dir}.`);

      // Every deployed frozen build had at least one documentation page with an
      // anchor when this was written. A build with none would keep its old
      // banner and nothing else would say so, so say so in the deploy log.
      if (changedCount === 0 && isOlderThan(version, latestVersion)) {
        console.warn(`No page under ${dir} took the old-docs notice - the build's markup may have changed.`);
      }
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
