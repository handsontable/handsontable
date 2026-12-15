import { test } from '@playwright/test';
import path from 'node:path';
import { runTracedScenario } from '../../lib/trace-runner.mjs';
import config from './scenario.config.mjs';

const fixturePath = path.resolve(import.meta.dirname, 'fixture.html');

/**
 * Opens the editor of the selected autocomplete cell and waits until its list is drawn: the editor
 * loads its choices in a deferred query, after `beginEditing()` returned. A named function, so the
 * trace bills its CPU samples to the action.
 *
 * @returns {Promise<void>} Resolved in the frame the open list holds an option.
 */
function openAutocompleteEditor(): Promise<void> {
  (window as any).__hot.getActiveEditor().beginEditing();

  return new Promise((resolve, reject) => {
    const deadline = performance.now() + 5000;
    const check = () => {
      if (document.querySelector('.ht-editor__list[data-ht-open] .ht-listbox__option')) {
        resolve();
      } else if (performance.now() > deadline) {
        reject(new Error('The list of choices was not drawn'));
      } else {
        requestAnimationFrame(check);
      }
    };

    check();
  });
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

        // A windowed list draws some of its options, and each one carries the size of the whole list.
        const option = document.querySelector('.ht-editor__list[data-ht-open] .ht-listbox__option');

        return { opened: !!editor?.isOpened(), choices: Number(option?.getAttribute('aria-setsize') ?? 0) };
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
