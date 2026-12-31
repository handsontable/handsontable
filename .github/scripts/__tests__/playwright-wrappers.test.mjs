import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../lib/repo-root.mjs';

// The wrapper specs (tests/e2e/wrappers/) load a built wrapper, so they run in integration.yml, after the wrapper
// build, and nowhere else. Each half of that can break with every check green: a functional leg that stops ignoring
// the folder fails on a missing build, and a job that lost its trigger or its artifact runs nothing.

const read = relativePath => readFileSync(path.join(repoRoot(), relativePath), 'utf8');
const DOC = 'See tests/AGENTS.md, "Wrapper specs".';

test('the functional legs and the engines leave the wrapper specs out', () => {
  ['tests/playwright.config.ts', 'tests/playwright-engines.config.ts'].forEach((config) => {
    assert.match(read(config), /testDir: 'e2e',\n(?: *\/\/.*\n)* *testIgnore: 'wrappers\/\*\*',/,
      `${config} must ignore e2e/wrappers/. ${DOC}`);
  });
});

test('integration.yml runs the React specs on the wrapper it built', () => {
  const job = read('.github/workflows/integration.yml').match(/\n {2}react-browser:\n[\s\S]*?(?=\n {2}[\w-]+:\n)/)?.[0] ?? '';

  assert.match(job, /needs: \[ wrapper \]/, `the job must wait for the wrapper build. ${DOC}`);
  assert.match(job, /if: \$\{\{ contains\(inputs\.wrapper-matrix, '"react-wrapper"'\) \}\}/,
    `the job must run whenever the React wrapper is built. ${DOC}`);
  assert.match(job, /name: handsontable-build-umd\n/, `the fixture loads the UMD bundle. ${DOC}`);
  assert.match(job, /name: react-wrapper-build\n/, `the fixture loads the built wrapper. ${DOC}`);
  assert.match(job, /--config playwright-wrappers\.config\.ts --project=wrapper-react$/m, DOC);
  assert.match(read('tests/playwright-wrappers.config.ts'), /name: 'wrapper-react',\n *testDir: 'e2e\/wrappers\/react',/, DOC);
});

test('a change to the wrapper or to its specs builds what the job downloads', () => {
  const checks = read('.github/workflows/checks.yml');

  ['build-handsontable-es-cjs', 'test-react-wrapper'].forEach((filter) => {
    assert.match(checks, new RegExp(`\n {12}${filter}:\n(?: {14}.*\n)*? {14}- \\*react-wrapper-e2e\n`),
      `the ${filter} filter must include the React wrapper specs. ${DOC}`);
  });
  ['test', 'develop'].forEach((workflow) => {
    assert.match(read(`.github/workflows/${workflow}.yml`),
      /run-umd: \$\{\{ .*needs\.checks\.outputs\.test-react-wrapper == 'true' \}\}/,
      `${workflow}.yml must build the UMD bundle for a wrapper-only change. ${DOC}`);
  });
});
