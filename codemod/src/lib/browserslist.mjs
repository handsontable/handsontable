/**
 * Reads a Browserslist configuration and judges the queries it can: an explicit version of a browser. Browserslist
 * itself answers a query such as `defaults` or `last 2 versions` from usage data, which the tool does not have and
 * does not add as a dependency, so those are listed as not checked and never guessed.
 *
 * @module lib/browserslist
 */

import { lstat } from 'node:fs/promises';
import { join, posix } from 'node:path';
import { NotUtf8Error, formatSize, readUtf8, stripBom } from './text-file.mjs';

const CONFIG_FILES = ['.browserslistrc', 'browserslist'];
const VERSION = String.raw`\d+(?:\.\d+)*`;
/**
 * The other browsers Browserslist knows by name, and the other names of the ones it does. A query that names one of them
 * and a version (`ie 11`, `samsung 12`, `node 18`) is a query for a browser that the minimums do not cover, so it is
 * left out. A word that is none of them (`since 2020`) is a query of another kind and is not checked.
 */
const OTHER_BROWSERS = new Set(['ie', 'explorer', 'ie_mob', 'explorermobile', 'opera', 'op_mob', 'operamobile',
  'op_mini', 'operamini', 'android', 'bb', 'blackberry', 'and_chr', 'chromeandroid', 'and_ff', 'firefoxandroid',
  'and_uc', 'ucandroid', 'and_qq', 'qqandroid', 'samsung', 'baidu', 'kaios', 'node']);

/**
 * `chrome >= 110`, `Safari 14.1`, `ios_saf 15.2-15.3`, `chrome 100-110`: a browser name, an optional comparison, and
 * a version or a range of versions.
 */
const EXPLICIT = new RegExp(`^([a-z_]+)\\s*(>=|<=|>|<)?\\s*(${VERSION})(?:\\s*-\\s*(${VERSION}))?$`, 'i');

/**
 * Read one Browserslist configuration file. A link is not followed, as nothing else in the tool follows one. A file that
 * exists and cannot be used (a link, a directory, too large, not UTF-8, unreadable) comes back with the reason in
 * `skipped`, so the caller can say that it was not checked, and the tool never fails on it. A missing file is no file.
 *
 * @param {string} cwd The project directory.
 * @param {string} file Project-relative path of the file.
 * @param {number} maxBytes The largest file to read.
 * @param {boolean} directoryIsNone `true` when a directory of that name is no configuration and is not reported (the
 * extensionless `browserslist`: Browserslist reads it only when it is a file, and a package or a folder can have that
 * name).
 * @returns {Promise<{file: string, text?: string, skipped?: string}|null>} The path with the text, or with the reason it
 * was not read, or `null` when there is no file.
 */
async function readConfigFile(cwd, file, maxBytes, directoryIsNone) {
  const skip = reason => ({
    file,
    skipped: `${reason} Its Browserslist queries were not checked, so check them by hand.`,
  });

  try {
    const stats = await lstat(join(cwd, file));

    if (stats.isSymbolicLink()) {
      return skip('The file is a symbolic link, which the tool does not follow.');
    }

    if (!stats.isFile()) {
      return directoryIsNone ? null : skip('The path is not a regular file.');
    }

    if (stats.size > maxBytes) {
      return skip(`The file is ${formatSize(stats.size)}, above the limit of ${formatSize(maxBytes)}. Raise the limit `
        + 'with --max-file-size.');
    }

    return { file, text: stripBom(await readUtf8(join(cwd, file))) };
  } catch (error) {
    if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') {
      return null;
    }

    return error instanceof NotUtf8Error ? skip('The file is not valid UTF-8.')
      : skip(`The file could not be read: ${error?.code ?? error?.message ?? error}.`);
  }
}

/**
 * Find the Browserslist configuration files that apply to a `package.json`, the way Browserslist looks for them: from
 * the directory of the package upward, in the first directory that holds a configuration. A directory holds the file
 * `.browserslistrc`, the extensionless file `browserslist`, or a `package.json` with a `browserslist` key (`keyDirs`).
 * Both files of one directory are returned, because the tool does not know which one wins. The search ends at the
 * project directory and never reads above it.
 *
 * @param {string} cwd The project directory.
 * @param {string} packageFile Project-relative path of the `package.json`.
 * @param {number} maxBytes The largest file to read.
 * @param {Set<string>} [keyDirs] The project-relative directories (`.` for the project directory) whose `package.json`
 * has a `browserslist` key, the directory of the package included. The search stops at the first of them.
 * @returns {Promise<Array<{file: string, text?: string, skipped?: string}>>} The files of the nearest directory that
 * has any, each with its text or the reason it was not read. It is empty when that directory holds a `package.json` key
 * instead, and when no directory holds a configuration.
 */
export async function findBrowserslistFiles(cwd, packageFile, maxBytes, keyDirs = new Set()) {
  let dir = posix.dirname(packageFile);

  for (;;) {
    const found = [];

    for (const name of CONFIG_FILES) {
      const file = dir === '.' ? name : posix.join(dir, name);
      const read = await readConfigFile(cwd, file, maxBytes, name === 'browserslist');

      if (read) {
        found.push(read);
      }
    }

    const parent = posix.dirname(dir);

    if (found.length > 0 || keyDirs.has(dir) || dir === '.' || parent === dir) {
      return found;
    }

    dir = parent;
  }
}

/**
 * Split the text of one query line into its queries. Browserslist reads `,` and `or` as "or", so
 * `chrome >= 110, firefox >= 110` and `chrome >= 110 or firefox >= 110` are two queries each.
 *
 * @param {string} text One line, or one string of a `package.json`.
 * @returns {string[]} The queries, trimmed, with no empty one.
 */
export function splitQueries(text) {
  return text.split(/,|\s+or\s+/i).map(query => query.trim()).filter(Boolean);
}

/**
 * The queries of a `.browserslistrc`: one or more per line, `#` starts a comment, and a `[section]` line names an
 * environment, so the queries of every section count.
 *
 * @param {string} text The file text.
 * @returns {Array<{query: string, line: number}>} Each query with its one-based line.
 */
export function queriesOfRc(text) {
  const found = [];

  text.split(/\r\n|\r|\n/).forEach((raw, index) => {
    const line = raw.replace(/#.*/, '').trim();

    if (line === '' || /^\[.*\]$/.test(line)) {
      return;
    }

    splitQueries(line).forEach(query => found.push({ query, line: index + 1 }));
  });

  return found;
}

/**
 * The queries of the `browserslist` key of a `package.json`: a string, a list of strings, or an object of
 * environments whose values are either. Anything else holds no query.
 *
 * @param {unknown} value The value of the key.
 * @returns {string[]} The queries.
 */
export function queriesOfPackage(value) {
  if (typeof value === 'string') {
    return splitQueries(value);
  }

  if (Array.isArray(value)) {
    return value.filter(item => typeof item === 'string').flatMap(splitQueries);
  }

  if (value !== null && typeof value === 'object') {
    return Object.values(value).flatMap(queriesOfPackage);
  }

  return [];
}

/**
 * Split a version into its numbers.
 *
 * @param {string} text A version such as `18.2`.
 * @returns {number[]} The numbers.
 */
function partsOf(text) {
  return text.split('.').map(Number);
}

/**
 * Compare two versions number by number, a missing number counting as 0, so `18.2` is above `18` and `18.0` equals it.
 *
 * @param {number[]} a Left numbers.
 * @param {number[]} b Right numbers.
 * @returns {number} Negative when `a` is lower.
 */
export function compareParts(a, b) {
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0);

    if (difference !== 0) {
      return difference;
    }
  }

  return 0;
}

/**
 * A query that starts with a name and then `all`, `current`, `lts`, or a version: `op_mini all`, `node current`.
 */
const NAMED_BROWSER = /^([a-z_]+)\s+(?:all|current|lts|\d)/i;

/**
 * Whether a query can never select a browser the minimums cover, because every browser it names is another one (or
 * it names Node.js, or the dead browsers, none of which is Chrome, Edge, Firefox, or Safari): `op_mini all`,
 * `maintained node versions`, `current node`, `last 2 ie versions`, `dead`.
 *
 * @param {string} query One query, trimmed.
 * @returns {boolean} `true` when the query is of no interest to the check.
 */
function neverCovered(query) {
  if (/^dead$/i.test(query) || /^(?:current|maintained)\s+node(?:\s+versions?)?$/i.test(query)) {
    return true;
  }

  const named = NAMED_BROWSER.exec(query);

  if (named && OTHER_BROWSERS.has(named[1].toLowerCase())) {
    return true;
  }

  const last = /^(?:last\s+\d+|unreleased)\s+([a-z_]+)\s+versions?$/i.exec(query);

  return last !== null && OTHER_BROWSERS.has(last[1].toLowerCase());
}

/**
 * Whether a query selects a version below a minimum, judged with whole numbers only (never a float, which reads `18.10`
 * as below `18.2`). A browser whose minimum has no minor (Chrome 130) has whole versions only. One whose minimum has a
 * minor (Safari 18.2) has minors, so the last release below the minimum is `18.1`.
 *
 * - `<` and `<=` always take in older versions.
 * - `> n` selects from `floor(n) + 1` for whole versions. For a browser with minors it selects a version below the
 *   minimum when `n` is lower than the last minor before it, so `> 18` and `> 18.0` select 18.1, and `> 18.1` does not.
 * - `>= n` and a bare version start at `n`, which a whole-version browser rounds up (`>= 129.5` starts at 130).
 *
 * @param {string} minimum The minimum version text of the browser.
 * @param {string|undefined} operator The comparison, if any.
 * @param {string} version The version text of the query, or the low end of its range.
 * @returns {boolean} `true` when the query selects something below the minimum.
 */
function selectsBelow(minimum, operator, version) {
  if (operator === '<' || operator === '<=') {
    return true;
  }

  const wanted = partsOf(minimum);
  const written = partsOf(version);
  const whole = wanted.length === 1;

  if (operator === '>') {
    if (whole) {
      return written[0] + 1 < wanted[0];
    }

    // The last release before the minimum. A minimum with minor 0 has no known one, so `> n` counts as below when `n`
    // is lower than the minimum itself.
    const [major, minor] = wanted;

    return compareParts(written, minor > 0 ? [major, minor - 1] : [major, 0]) < 0;
  }

  if (whole && operator === '>=' && written.slice(1).some(part => part > 0)) {
    return written[0] + 1 < wanted[0];
  }

  return compareParts(written, wanted) < 0;
}

/**
 * The browsers with a minimum that a `not` query names: `not chrome < 130`, `not safari 17`, `not last 2 chrome
 * versions`. Such a query can take out the versions an earlier query of the same browser selected.
 *
 * @param {string} query One query, trimmed.
 * @param {{minimums: Record<string, string>, aliases?: Record<string, string>}} spec The minimums and the aliases.
 * @returns {Set<string>} The Browserslist names, empty for a query without `not` or one that names no listed browser.
 */
function negatedBrowsers(query, spec) {
  if (!/^not\s/i.test(query)) {
    return new Set();
  }

  const words = (query.toLowerCase().match(/[a-z_]+/g) ?? []).slice(1).map(word => spec.aliases?.[word] ?? word);

  return new Set(words.filter(name => Object.hasOwn(spec.minimums, name)));
}

/**
 * Judge one query on its own.
 *
 * @param {string} query One query, trimmed.
 * @param {{minimums: Record<string, string>, aliases?: Record<string, string>}} spec The minimums and the aliases.
 * @returns {{kind: 'below'|'unchecked'|'skip', browser?: string}} `below` for an explicit version below a minimum (with
 * the browser), `unchecked` for a query the tool cannot judge, and `skip` for a query that cannot select a browser the
 * minimums cover (and a query with `not`).
 */
function judgeQuery(query, spec) {
  if (/^not\s/i.test(query) || (!/\sand\s/i.test(query) && neverCovered(query))) {
    return { kind: 'skip' };
  }

  const match = /\sand\s/i.test(query) ? null : EXPLICIT.exec(query);

  if (!match) {
    return { kind: 'unchecked' };
  }

  const [, rawName, operator, version, high] = match;
  const lower = rawName.toLowerCase();
  const name = spec.aliases?.[lower] ?? lower;
  const minimum = spec.minimums[name];

  if (minimum === undefined) {
    return { kind: OTHER_BROWSERS.has(name) ? 'skip' : 'unchecked' };
  }

  if (operator && high !== undefined) {
    return { kind: 'unchecked' };
  }

  return selectsBelow(minimum, operator, version) ? { kind: 'below', browser: name } : { kind: 'skip' };
}

/**
 * Judge each query against the minimum versions. A query is below the minimum when it explicitly targets a version
 * of a listed browser that is lower (`selectsBelow()`: `>=` and a bare version from `n`, a range from its low end, `>`
 * from the first release above `n`, `<` and `<=` always).
 *
 * A query with `not` only removes browsers, so it can never lower a target and is left out of both lists, with one
 * exception: a `not` query that names a listed browser and comes after a query of the same browser that is below the
 * minimum may take that version out again (`chrome >= 100` then `not chrome < 130` selects nothing below 130). The tool
 * does not evaluate Browserslist, so it moves that query, and the `not` query, to `unchecked`. A query that names only
 * browsers with no minimum (`ie 11`, `samsung 12`, `node 18`, `op_mini all`, `dead`, `maintained node versions`) cannot
 * select a browser the minimums cover and is left out too. A query with `and` is an intersection that the tool cannot
 * judge, and any other form (`defaults`, `last 2 versions`, `> 0.5%`, `extends x`) needs the data of Browserslist: those
 * are in `unchecked`.
 *
 * @param {string[]} queries The queries.
 * @param {{minimums: Record<string, string>, aliases?: Record<string, string>}} spec The minimums by Browserslist
 * name, and the other names of a browser.
 * @returns {{below: string[], unchecked: string[]}} The queries below the minimum and the queries not checked, in the
 * order they were given.
 */
export function judgeQueries(queries, spec) {
  const verdicts = queries.map(query => judgeQuery(query, spec));
  const negations = queries.map(query => negatedBrowsers(query, spec));
  const below = [];
  const unchecked = [];

  queries.forEach((query, index) => {
    const { kind, browser } = verdicts[index];
    // A `not` of a listed browser may take out what an earlier query of that browser selected: the two go to `unchecked`.
    const cancelled = kind === 'below' && negations.slice(index + 1).some(names => names.has(browser));
    const cancels = [...negations[index]].some(name => verdicts.slice(0, index)
      .some(item => item.kind === 'below' && item.browser === name));

    if (kind === 'below' && !cancelled) {
      below.push(query);
    } else if (kind === 'unchecked' || cancelled || cancels) {
      unchecked.push(query);
    }
  });

  return { below, unchecked };
}
