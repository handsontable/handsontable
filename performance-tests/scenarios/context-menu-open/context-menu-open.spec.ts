import { test } from '@playwright/test';
import path from 'node:path';
import { runTracedScenario } from '../../lib/trace-runner.mjs';
import config from './scenario.config.mjs';

const fixturePath = path.resolve(import.meta.dirname, 'fixture.html');

/**
 * Opens the default context menu. A named function, so the trace bills its CPU samples to the action.
 */
function openContextMenu() {
  (window as any).__hot.getPlugin('contextMenu').open({ top: 120, left: 200 });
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
        (window as any).__hot.selectCell(2, 2);
      });
    },
    actionFn: async() => {
      await page.evaluate(openContextMenu);
    },
    // Read back after the window closes -- a CDP round trip. It fails the run when the menu did not
    // open with its items.
    afterActionFn: async() => {
      const state = await page.evaluate(() => {
        const menu = (window as any).__hot.getPlugin('contextMenu').menu;

        return { opened: !!menu?.isOpened(), items: menu?.getDrawnItems?.().length ?? 0 };
      });

      if (!state.opened || state.items === 0) {
        throw new Error(`${config.name}: expected an open menu with items, got ${JSON.stringify(state)}`);
      }
    },
    resetFn: async() => {
      await page.evaluate(() => {
        const hot = (window as any).__hot;

        hot.getPlugin('contextMenu').close();
        hot.selectCell(2, 2);
      });
    },
  });
});
