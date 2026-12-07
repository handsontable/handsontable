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
 * The environments a `.browserslistrc` line belongs to, the way Browserslist reads the file: the queries before any
 * `[section]` line are the `defaults` ones, a section line names one or more environments separated by spaces, and a
 * query belongs to every environment of the section it stands in. A comma ends a line, as it does there, so a section
 * header is recognized after the split.
 *
 * @param {string} text The file text.
 * @returns {Array<{query: string, line: number, envs: string[]}>} Each query with its one-based line and the names of
 * the environments it belongs to.
 */
function readRc(text) {
  const found = [];
  let envs = ['defaults'];

  text.split(/\r\n|\r|\n/).forEach((raw, index) => {
    raw.replace(/#.*/, '').split(',').map(part => part.trim()).filter(Boolean).forEach((part) => {
      const section = /^\[(.*)\]$/.exec(part);

      if (section) {
        envs = section[1].split(/\s+/).filter(Boolean);

        return;
      }

      splitQueries(part).forEach(query => found.push({ query, line: index + 1, envs }));
    });
  });

  return found;
}

/**
 * The queries of a `.browserslistrc`: one or more per line, `#` starts a comment, and a `[section]` line names an
 * environment, so the queries of every section count.
 *
 * @param {string} text The file text.
 * @returns {Array<{query: string, line: number}>} Each query with its one-based line.
 */
export function queriesOfRc(text) {
  return readRc(text).map(({ query, line }) => ({ query, line }));
}

/**
 * The queries of a `.browserslistrc` by environment. Browserslist evaluates one environment at a time: the queries of
 * the section of that environment, or the `defaults` ones when it has no section. So a `[development]` section never
 * changes what `[production]` selects, and a section line that names several environments gives the same queries to each.
 *
 * @param {string} text The file text.
 * @returns {string[][]} One list of queries per environment name the file mentions, in the order of first appearance.
 */
export function scopesOfRc(text) {
  const scopes = new Map();

  readRc(text).forEach(({ query, envs }) => {
    envs.forEach(env => scopes.set(env, [...(scopes.get(env) ?? []), query]));
  });

  return [...scopes.values()];
}

/**
 * The queries of the `browserslist` key of a `package.json`: a string, a list of strings, or an object of
 * environments whose values are either. Anything else holds no query.
 *
 * @param {unknown} value The value of the key.
 * @returns {string[]} The queries.
 */
export function queriesOfPackage(value) {
  return scopesOfPackage(value).flat();
}

/**
 * The queries of the `browserslist` key of a `package.json` by environment: a string or a list is one environment (the
 * `defaults` one), and each key of an object is its own. See `scopesOfRc()`.
 *
 * @param {unknown} value The value of the key.
 * @returns {string[][]} One list of queries per environment.
 */
export function scopesOfPackage(value) {
  if (typeof value === 'string') {
    return [splitQueries(value)];
  }

  if (Array.isArray(value)) {
    return [value.filter(item => typeof item === 'string').flatMap(splitQueries)];
  }

  if (value !== null && typeof value === 'object') {
    return Object.values(value).flatMap(scopesOfPackage);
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
 * `not chrome < 130`, `not safari <= 18.1`: a browser name, `<` or `<=`, and a version.
 */
const NOT_BELOW = new RegExp(`^not\\s+([a-z_]+)\\s*(<=|<)\\s*(${VERSION})$`, 'i');

/**
 * Whether `not <browser> <operator> <version>` takes out every version of the browser below its minimum. Only the
 * two forms that cover all of them are proven, and every other `not` (`not chrome 110`, `not chrome > 100`, a range, `not
 * last 2 chrome versions`) is left to the user.
 *
 * Browserslist compares versions as floats (`parseFloat()`: `18.10` is 18.1), and the tool compares them as numbers
 * (see `selectsBelow()`). The query is proven only when both agree, so a spelling that the two read differently
 * (`not safari < 18.10`, which leaves Safari 18.1 in the result) is never proven.
 *
 * - `<` takes out every version below `V`, so it covers when `V` is at the minimum or above. A browser with whole
 *   versions has nothing between `129` and `130`, so `< 129.5` covers too, and `< 129` does not.
 * - `<=` takes out every version up to `V`, so it covers when `V` is at the last version below the minimum (`129`,
 *   `18.1`). A minimum with no known version before it (a minor of 0, or more than two numbers) needs `V` at the minimum.
 *
 * @param {string} minimum The minimum version text of the browser.
 * @param {string} operator `<` or `<=`.
 * @param {string} version The version text of the `not` query.
 * @returns {boolean} `true` when the query removes every version below the minimum.
 */
function removesAllBelow(minimum, operator, version) {
  const wanted = partsOf(minimum);
  const written = partsOf(version);
  const whole = wanted.length === 1;
  let lastText = null;

  if (whole) {
    lastText = String(wanted[0] - 1);
  } else if (wanted.length === 2 && wanted[1] > 0) {
    lastText = `${wanted[0]}.${wanted[1] - 1}`;
  }

  const last = lastText === null ? wanted : partsOf(lastText);
  const floatOf = Number.parseFloat(version);

  if (lastText === null) {
    return compareParts(written, wanted) >= 0 && floatOf >= Number.parseFloat(minimum);
  }

  if (operator === '<=') {
    return compareParts(written, last) >= 0 && floatOf >= Number.parseFloat(lastText);
  }

  return whole ? compareParts(written, last) > 0 && floatOf > Number.parseFloat(lastText)
    : compareParts(written, wanted) >= 0 && floatOf >= Number.parseFloat(minimum);
}

/**
 * The browser whose every version below the minimum a `not` query provably takes out (`removesAllBelow()`).
 *
 * @param {string} query One query, trimmed.
 * @param {{minimums: Record<string, string>, aliases?: Record<string, string>}} spec The minimums and the aliases.
 * @returns {string|null} The Browserslist name of the browser, or `null` for any other query.
 */
function removalOf(query, spec) {
  const match = NOT_BELOW.exec(query);

  if (!match) {
    return null;
  }

  const lower = match[1].toLowerCase();
  const name = spec.aliases?.[lower] ?? lower;
  const minimum = Object.hasOwn(spec.minimums, name) ? spec.minimums[name] : undefined;

  return minimum !== undefined && removesAllBelow(minimum, match[2], match[3]) ? name : null;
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
 * exception: a `not` query that provably takes out every version of a browser below its minimum (`removalOf()`:
 * `not chrome < 130`, `not chrome <= 129`) and comes after a query of the same browser that is below the minimum
 * cancels that query (`chrome >= 100` then `not chrome < 130` selects nothing below 130). The tool does not evaluate
 * Browserslist, so it moves both queries to `unchecked`. Any other `not` of a listed browser (`not chrome 110`, `not
 * chrome > 100`, `not chrome <= 109`, `not last 2 chrome versions`) leaves versions in, so the query before it stays
 * below. A query that names only
 * browsers with no minimum (`ie 11`, `samsung 12`, `node 18`, `op_mini all`, `dead`, `maintained node versions`) cannot
 * select a browser the minimums cover and is left out too. A query with `and` is an intersection that the tool cannot
 * judge, and any other form (`defaults`, `last 2 versions`, `> 0.5%`, `extends x`) needs the data of Browserslist: those
 * are in `unchecked`.
 *
 * @param {string[]} queries The queries of one environment.
 * @param {{minimums: Record<string, string>, aliases?: Record<string, string>}} spec The minimums by Browserslist
 * name, and the other names of a browser.
 * @returns {{below: string[], unchecked: string[]}} The queries below the minimum and the queries not checked, in the
 * order they were given.
 */
export function judgeQueries(queries, spec) {
  return judgeScopes([queries], spec);
}

/**
 * Read the queries of one environment: the verdict of each, and the position of the last `not` that takes out a browser.
 *
 * @param {string[]} queries The queries of one environment, in order.
 * @param {{minimums: Record<string, string>, aliases?: Record<string, string>}} spec The minimums and the aliases.
 * @returns {{items: Array<{query: string, kind: string, browser?: string, removes: string|null}>, lastRemoval: Map}}
 * The items in order, and the index of the last provable `not` by browser.
 */
function readScope(queries, spec) {
  const lastRemoval = new Map();
  const items = queries.map((query, index) => {
    const removes = removalOf(query, spec);

    if (removes !== null) {
      lastRemoval.set(removes, index);
    }

    return { query, removes, ...judgeQuery(query, spec) };
  });

  return { items, lastRemoval };
}

/**
 * Judge the queries of every environment of one configuration. Browserslist selects the browsers of one environment at a
 * time, so a `not` takes out only what an earlier query of its own environment selected (`judgeQueries()` describes the
 * rule). A query that stands in several environments is below the minimum when it is not cancelled in one of them, and
 * is reported once.
 *
 * @param {string[][]} scopes The queries of each environment, as `scopesOfRc()` and `scopesOfPackage()` give them.
 * @param {{minimums: Record<string, string>, aliases?: Record<string, string>}} spec The minimums by Browserslist
 * name, and the other names of a browser.
 * @returns {{below: string[], unchecked: string[]}} The queries below the minimum and the queries not checked, each
 * once, in the order of the environments and then of the queries.
 */
export function judgeScopes(scopes, spec) {
  const read = scopes.map(queries => readScope(queries, spec));
  const cancelled = ({ items, lastRemoval }, index) => items[index].kind === 'below'
    && (lastRemoval.get(items[index].browser) ?? -1) > index;
  const standing = new Set();

  read.forEach((scope) => {
    scope.items.forEach((item, index) => {
      if (item.kind === 'below' && !cancelled(scope, index)) {
        standing.add(item.query);
      }
    });
  });

  const below = new Set();
  const unchecked = new Set();

  read.forEach((scope) => {
    // The first query of each browser that a `not` of this environment took out for good.
    const firstCancelled = new Map();

    scope.items.forEach((item, index) => {
      if (item.kind === 'below' && !standing.has(item.query) && !firstCancelled.has(item.browser)) {
        firstCancelled.set(item.browser, index);
      }
    });
    scope.items.forEach((item, index) => {
      if (item.kind === 'below' && standing.has(item.query)) {
        below.add(item.query);
      } else if (item.kind === 'below' || item.kind === 'unchecked'
        || (item.removes !== null && (firstCancelled.get(item.removes) ?? Infinity) < index)) {
        unchecked.add(item.query);
      }
    });
  });

  return { below: [...below], unchecked: [...unchecked] };
}
