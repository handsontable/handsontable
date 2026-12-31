import { test } from 'node:test';
import assert from 'node:assert/strict';
import { playwrightRuns } from '../playwright-runs.mjs';

test('runs functional specs on the default theme and wrapper specs through their own config', () => {
  assert.deepEqual(playwrightRuns(['e2e/grid.spec.ts', 'e2e/wrappers/react/a.spec.ts', 'e2e/paste.spec.ts']), [
    {
      args: ['--project=e2e-main', 'e2e/grid.spec.ts', 'e2e/paste.spec.ts'],
      specs: ['e2e/grid.spec.ts', 'e2e/paste.spec.ts'],
    },
    {
      args: ['--config', 'playwright-wrappers.config.ts', 'e2e/wrappers/react/a.spec.ts'],
      specs: ['e2e/wrappers/react/a.spec.ts'],
    },
  ]);
});

test('starts no command for a kind of spec that is not in the list', () => {
  assert.equal(playwrightRuns(['e2e/grid.spec.ts']).length, 1);
  assert.equal(playwrightRuns(['e2e/wrappers/react/a.spec.ts']).length, 1);
  assert.deepEqual(playwrightRuns([]), []);
});
