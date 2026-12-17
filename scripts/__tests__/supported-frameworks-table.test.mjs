/**
 * Pins the newest row of the "Supported versions" table in the supported-frameworks guide to the
 * `peerDependencies` the wrappers declare. The table is a copy of those ranges for readers, so a
 * wrapper that moves its range (a raised Angular upper limit, a new minimum in a major) fails here
 * until the guide moves with it.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const GUIDE = 'docs/content/guides/technical-specification/supported-frameworks/supported-frameworks.md';

// The table's framework columns and where each one's range is declared.
const COLUMNS = {
  React: { wrapper: 'wrappers/react-wrapper/package.json', dependency: 'react' },
  Angular: { wrapper: 'wrappers/angular-wrapper/package.json', dependency: '@angular/core' },
  Vue: { wrapper: 'wrappers/vue3/package.json', dependency: 'vue' },
};

const readJson = file => JSON.parse(readFileSync(path.join(ROOT, file), 'utf8'));

/**
 * Reads the rows of the first table under the `## Supported versions` heading.
 *
 * @param {string} markdown The guide's source.
 * @returns {{ header: string[], rows: string[][] }} The header cells and the body rows' cells.
 */
function readSupportedVersionsTable(markdown) {
  const section = markdown.split(/^## Supported versions$/m)[1]?.split(/^## /m)[0];

  assert.ok(section, `${GUIDE} has no "## Supported versions" section`);

  const lines = section.split('\n').map(line => line.trim());
  const start = lines.findIndex(line => line.startsWith('|'));
  const tableLines = [];

  for (let i = start; i >= 0 && i < lines.length && lines[i].startsWith('|'); i += 1) {
    tableLines.push(lines[i]);
  }

  assert.ok(tableLines.length >= 3, `${GUIDE}: the "Supported versions" section has no table with rows`);

  const cells = line => line.slice(1, -1).split('|').map(cell => cell.trim());
  const [header, , ...rows] = tableLines.map(cells);

  return { header, rows };
}

/**
 * Turns a `peerDependencies` range into the words the guide uses for it.
 *
 * @param {string} range A semver range, such as `>=16.0.0 <23.0.0`.
 * @returns {string} The cell text, such as `16 to 22`.
 */
function describeRange(range) {
  let match = /^>=(\d+)\.0\.0 <(\d+)\.0\.0$/.exec(range);

  if (match) {
    return `${match[1]} to ${Number(match[2]) - 1}`;
  }

  match = /^>=(\d+)\.0\.0$/.exec(range);

  if (match) {
    return `${match[1]} or newer`;
  }

  match = /^\^(\d+\.\d+\.\d+)$/.exec(range);

  if (match) {
    return `${match[1]} or newer`;
  }

  throw new Error(`no wording for the range "${range}": add a rule to describeRange()`);
}

const { header, rows } = readSupportedVersionsTable(readFileSync(path.join(ROOT, GUIDE), 'utf8'));

test('the newest row names the current Handsontable major', () => {
  const { version } = readJson('handsontable/package.json');
  const major = version.split('.')[0];

  assert.equal(header[0], 'Handsontable', `${GUIDE}: the first column must be "Handsontable"`);
  assert.equal(rows[0][0], `\`${major}.x\``, `${GUIDE}: the first row must be the current line, \`${major}.x\``);
});

test('the newest row matches the peerDependencies of each wrapper', () => {
  const newest = Object.fromEntries(header.map((name, index) => [name, rows[0][index]]));

  for (const [column, { wrapper, dependency }] of Object.entries(COLUMNS)) {
    const range = readJson(wrapper).peerDependencies?.[dependency];

    assert.ok(range, `${wrapper} declares no "${dependency}" peer dependency`);
    assert.ok(column in newest, `${GUIDE}: the table has no "${column}" column`);
    assert.equal(
      newest[column],
      describeRange(range),
      `${GUIDE}: the "${column}" cell of the newest row must match "${dependency}": "${range}" in ${wrapper}`,
    );
  }
});

test('the React wrapper declares the same range for react and react-dom', () => {
  const { wrapper } = COLUMNS.React;
  const peers = readJson(wrapper).peerDependencies ?? {};

  assert.equal(
    peers['react-dom'],
    peers.react,
    `${wrapper}: "react-dom" must declare the same peer range as "react", which the guide's React column describes`,
  );
});
