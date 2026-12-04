import { test } from '@playwright/test';
import path from 'node:path';
import { runTracedScenario } from '../../lib/trace-runner.mjs';
import config from './scenario.config.mjs';

const fixturePath = path.resolve(import.meta.dirname, 'fixture.html');

/**
 * Opens the editor of the selected autocomplete cell. A named function, so the trace bills its CPU samples to the action.
 */
function openAutocompleteEditor() {
  (window as any).__hot.getActiveEditor().beginEditing();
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
        (window as any).__hot.selectCell(0, 0);
      });
    },
    actionFn: async() => {
      await page.evaluate(openAutocompleteEditor);
    },
    // Read back after the window closes -- a CDP round trip. It fails the run when the editor did not
    // open with every choice listed.
    afterActionFn: async() => {
      const state = await page.evaluate(() => {
        const editor = (window as any).__hot.getActiveEditor();

        return { opened: !!editor?.isOpened(), choices: editor?.htEditor?.countRows() ?? 0 };
      });

      if (!state.opened || state.choices !== 10000) {
        throw new Error(`${config.name}: expected an open list of 10000 choices, got ${JSON.stringify(state)}`);
      }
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
