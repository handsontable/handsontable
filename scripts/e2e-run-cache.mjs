/**
 * Green-run cache for the local E2E hooks — agent-agnostic run-once semantics.
 *
 * The Stop hook (Claude, turn end) and the pre-push hook (everyone) both run the
 * touched Playwright specs. Without coordination a spec proven green at Stop is
 * re-proven at push (and on every subsequent push). This cache records a green
 * run keyed by CONTENT — the spec file plus the environment it ran against (the
 * built dist bundle + the shared fixtures/pages) — so an unchanged spec against
 * an unchanged environment is skipped, no matter which tool ran it first.
 *
 * Invalidation is automatic: editing the spec, rebuilding the dist, or touching
 * a fixture changes the key → the spec runs again. CI remains authoritative and
 * always runs the full project on the PR.
 *
 * The cache lives in the checkout's git directory — `<root>/.git/` in a normal
 * clone, `<main>/.git/worktrees/<name>/` in a linked worktree. Per-checkout,
 * never committed, survives tmpdir cleanups, and vanishes with the checkout.
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { gitDir } from '../.github/scripts/lib/repo-root.mjs';

const CACHE_FILE = 'hot-e2e-green.json';
const MAX_ENTRIES = 200;

/**
 * Absolute path of the cache file for the checkout at `root`. Goes through
 * `gitDir()` rather than `<root>/.git`, because in a linked worktree `.git` is a
 * FILE — joining onto it yields a path that can never be read or written
 * (ENOTDIR), which silently disabled the cache in every worktree.
 *
 * @param {string} root Repo root.
 * @returns {string|null} The cache path, or null when `root` is not a checkout.
 */
export function cacheFile(root) {
  const dir = gitDir(root);

  return dir ? path.join(dir, CACHE_FILE) : null;
}

/**
 * SHA-256 of a file's bytes ('' when unreadable).
 *
 * @param {string} p Absolute file path.
 * @returns {string} Hex digest, or '' on failure.
 */
function fileHash(p) {
  try {
    return createHash('sha256').update(readFileSync(p)).digest('hex');
  } catch {
    return '';
  }
}

/**
 * Recursively list files under a directory (sorted, absolute).
 *
 * @param {string} dir Absolute directory path.
 * @returns {string[]} Absolute file paths (empty when the dir is missing).
 */
function listFiles(dir) {
  if (!existsSync(dir)) {
    return [];
  }

  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter(e => e.isFile())
    .map(e => path.join(e.parentPath ?? e.path, e.name))
    .sort();
}

/**
 * Hash of the environment a spec runs against: BOTH dist bundles the fixtures
 * can load (`?bundle=` umd → `handsontable.js`, full-min →
 * `handsontable.full.min.js`), the fixture-served HyperFormula artifact plus
 * `tests/package.json` that pins it (the formulas fixture loads the engine
 * from tests/node_modules — reinstalling a different version must invalidate
 * the cache, or the hook skips formulas specs against an engine they never
 * ran on), the theme stylesheets (the fixtures pull `handsontable.min.css` +
 * `ht-theme-<theme>.min.css` per the ?theme= project), every file under
 * tests/fixtures (page objects, demo pages), the hyperformula-ui module the formula-builder
 * fixture imports, and the Playwright config.
 * Hashing only part of that set lets a rebuild or reinstall of the rest slip
 * through as "environment unchanged". '' when any required input is absent
 * (never skip then).
 *
 * @param {string} root Repo root.
 * @returns {string} Hex digest, or '' when the environment is incomplete.
 */
export function envHash(root) {
  const inputs = [
    'handsontable/dist/handsontable.js',
    'handsontable/dist/handsontable.full.min.js',
    'tests/package.json',
    'tests/node_modules/hyperformula/dist/hyperformula.full.min.js',
    // The formula-builder fixture imports this module as the plugin's `builder`.
    'tests/node_modules/hyperformula-ui/dist/index.js',
  ].map(rel => fileHash(path.join(root, rel)));

  if (inputs.some(input => !input)) {
    return '';
  }
  const h = createHash('sha256');

  inputs.forEach(input => h.update(input));

  // Theme CSS the demo fixtures load — a styles-only rebuild must invalidate the
  // cache (the per-theme render depends on it), even though the JS is unchanged.
  for (const css of ['handsontable', 'ht-theme-main', 'ht-theme-horizon', 'ht-theme-classic']) {
    h.update(fileHash(path.join(root, `handsontable/styles/${css}.min.css`)));
  }

  // The CDN files of `handsontable/settingsSchema`, loaded by the settings schema fixture next to the bundles above.
  // Not required: a spec that does not load them must not be re-run, or skipped, because they are absent.
  for (const file of ['handsontable.settings-schema.js', 'handsontable.settings-schema.min.js']) {
    h.update(fileHash(path.join(root, `handsontable/dist/${file}`)));
  }

  for (const f of listFiles(path.join(root, 'tests/fixtures'))) {
    h.update(f).update(fileHash(f));
  }
  // The recorded popup placements `e2e/popup-placement.spec.ts` compares with: a re-recorded file re-runs it.
  for (const f of listFiles(path.join(root, 'tests/placement-fixtures'))) {
    h.update(f).update(fileHash(f));
  }
  // The wrapper builds the specs under `e2e/wrappers/` load, and the config that runs them. Not required, for the
  // same reason as the settings schema files.
  for (const file of ['wrappers/react-wrapper/dist/react-handsontable.js', 'tests/playwright-wrappers.config.ts']) {
    h.update(fileHash(path.join(root, file)));
  }
  h.update(fileHash(path.join(root, 'tests/playwright.config.ts')));

  return h.digest('hex');
}

/**
 * Cache key for one spec in one environment.
 *
 * @param {string} root Repo root.
 * @param {string} spec Spec path relative to `tests/` (e.g. `e2e/grid.spec.ts`).
 * @param {string} env Result of `envHash(root)`.
 * @returns {string} The composed key, or '' when the spec is unreadable.
 */
export function specKey(root, spec, env) {
  const sh = fileHash(path.join(root, 'tests', spec));

  return sh && env ? `${spec}#${sh.slice(0, 16)}#${env.slice(0, 16)}` : '';
}

/**
 * Read the cache ({ keys: string[] }).
 *
 * @param {string|null} file The cache path (from `cacheFile()`), or null when
 *   the root is not a checkout.
 * @returns {Set<string>} Recorded green keys.
 */
function readCache(file) {
  if (!file) {
    return new Set();
  }

  try {
    return new Set(JSON.parse(readFileSync(file, 'utf8')).keys);
  } catch {
    return new Set();
  }
}

/**
 * Split specs into { toRun, skipped } based on recorded green runs.
 *
 * @param {string} root Repo root.
 * @param {string[]} specs Spec paths relative to `tests/`.
 * @returns {{ toRun: string[], skipped: string[] }} Partitioned specs.
 */
export function filterCached(root, specs) {
  const env = envHash(root);
  const cache = readCache(cacheFile(root));
  const toRun = [];
  const skipped = [];

  for (const s of specs) {
    const key = specKey(root, s, env);

    (key && cache.has(key) ? skipped : toRun).push(s);
  }

  return { toRun, skipped };
}

/**
 * Record specs as green for the current content/environment. Best-effort.
 *
 * @param {string} root Repo root.
 * @param {string[]} specs Spec paths relative to `tests/` that just passed.
 * @returns {void}
 */
export function recordGreen(root, specs) {
  // Resolved first: `envHash()` hashes the whole dist bundle and every fixture,
  // so bailing out on a missing cache file up front skips that work entirely.
  const file = cacheFile(root);

  if (!file) {
    return;
  }
  const env = envHash(root);

  if (!env) {
    return;
  }
  const keys = readCache(file);

  for (const s of specs) {
    const key = specKey(root, s, env);

    if (key) {
      keys.add(key);
    }
  }

  try {
    writeFileSync(file, JSON.stringify({ keys: [...keys].slice(-MAX_ENTRIES) }));
  } catch { /* cache is an optimization — never fail the hook over it */ }
}
