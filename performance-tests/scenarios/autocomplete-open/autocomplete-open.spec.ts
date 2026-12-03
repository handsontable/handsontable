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
        (window as any).__hot.selectCell(0, 0);
      });
    },
    actionFn: async() => {
      await page.evaluate(() => {
        (window as any).__hot.getActiveEditor().beginEditing();
      });
    },
    resetFn: async() => {
      await page.evaluate(() => {
        const hot = (window as any).__hot;

        hot.getActiveEditor().finishEditing(true);
        hot.selectCell(0, 0);
      });
    },
  });
});
