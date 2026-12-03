import { test } from '@playwright/test';
import path from 'node:path';
import { runTracedScenario } from '../../lib/trace-runner.mjs';
import config from './scenario.config.mjs';

const fixturePath = path.resolve(import.meta.dirname, 'fixture.html');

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
      await page.evaluate(() => {
        (window as any).__hot.getPlugin('contextMenu').open({ top: 120, left: 200 });
      });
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
