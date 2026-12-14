import { test } from '@playwright/test';
import path from 'node:path';
import { runTracedScenario } from '../../lib/trace-runner.mjs';
import config from './scenario.config.mjs';

const fixturePath = path.resolve(import.meta.dirname, 'fixture.html');

/**
 * Opens the column menu of the selected column. A named function, so the trace bills its CPU samples to the action.
 */
function openColumnMenu() {
  (window as any).__hot.getPlugin('dropdownMenu').open({ top: 30, left: 50 });
}

test(config.name, async({ page }) => {
  await page.goto(`file://${fixturePath}`);
  await page.waitForFunction(() => (window as any).__hot, undefined, { polling: 100 });

  await runTracedScenario({
    page,
    warmupRuns: config.warmupRuns,
    iterations: config.iterations,
    outputDir: path.resolve('output', config.name),
    setupFn: async() => {
      await page.evaluate(() => {
        (window as any).__hot.selectColumns(0);
      });
    },
    actionFn: async() => {
      await page.evaluate(openColumnMenu);
    },
    // Read back after the window closes -- a CDP round trip. It fails the run when the menu did not
    // open, or opened with a value list of another length.
    afterActionFn: async() => {
      const state = await page.evaluate(() => {
        const hot = (window as any).__hot;
        const valueList = hot.getPlugin('filters').components.get('filter_by_value')
          ?.getMultipleSelectElement();

        return {
          opened: !!hot.getPlugin('dropdownMenu').menu?.isOpened(),
          values: valueList?.getListedItems().length ?? 0,
        };
      });

      if (!state.opened || state.values !== 50000) {
        throw new Error(`${config.name}: expected an open menu with 50000 values, got ${JSON.stringify(state)}`);
      }
    },
    resetFn: async() => {
      await page.evaluate(() => {
        const hot = (window as any).__hot;

        hot.getPlugin('dropdownMenu').close();
        hot.selectColumns(0);
      });
    },
  });
});
