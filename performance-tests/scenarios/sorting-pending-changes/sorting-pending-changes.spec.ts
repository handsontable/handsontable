import { test } from '@playwright/test';
import path from 'node:path';
import { runTracedScenario } from '../../lib/trace-runner.mjs';
import { injectHookTimer, getHookTiming, saveHookTimings } from '../../lib/hook-timing.mjs';
import config from './scenario.config.mjs';

const fixturePath = path.resolve(import.meta.dirname, 'fixture.html');

test(config.name, async({ page }) => {
  await page.goto(`file://${fixturePath}`);
  await page.waitForFunction(() => (window as any).__hot, undefined, { polling: 100 });

  // The scenario measures nothing new unless the overlay really holds the edit in the sorted column.
  const pending = await page.evaluate(() => (window as any).__hot.getPlugin('pendingChanges').getChanges().cells
    .map(({ physicalRow, prop }: { physicalRow: number, prop: number }) => [physicalRow, prop]));

  if (JSON.stringify(pending) !== '[[0,0]]') {
    throw new Error(`Expected one pending edit at (0, 0), got ${JSON.stringify(pending)}`);
  }

  // Inject hook timing for sort measurement
  await injectHookTimer(page, 'beforeColumnSort', 'afterColumnSort');

  const hookDeltas: number[] = [];
  const outputDir = path.resolve('output', config.name);
  let sortAscending = true;

  await runTracedScenario({
    page,
    warmupRuns: config.warmupRuns,
    iterations: config.iterations,
    outputDir,
    actionFn: async() => {
      const sortOrder = sortAscending ? 'asc' : 'desc';

      // Alternate sort direction across iterations
      await page.evaluate((order) => {
        const hot = (window as any).__hot;
        const sortPlugin = hot.getPlugin('columnSorting');

        sortPlugin.sort({ column: 0, sortOrder: order });
      }, sortOrder);

      sortAscending = !sortAscending;

    },
    // Read back after the window closes -- this is a CDP round trip, and inside the
    // window it would be billed to the action on measured iterations only, making them
    // a different shape from the warmups.
    afterActionFn: async() => {
      const timing = await getHookTiming(page, 'beforeColumnSort', 'afterColumnSort');

      if (timing.deltaMs != null) {
        hookDeltas.push(timing.deltaMs);
      }
    },
    resetFn: async() => {
      // Clear sort between iterations
      await page.evaluate(() => {
        const hot = (window as any).__hot;
        const sortPlugin = hot.getPlugin('columnSorting');

        sortPlugin.clearSort();
      });

      // Reset hook timer store for next iteration
      await injectHookTimer(page, 'beforeColumnSort', 'afterColumnSort');

      // Reset sort direction to ensure consistent starting state for measured iterations
      sortAscending = true;
    },
  });

  await saveHookTimings(outputDir, hookDeltas);
});
