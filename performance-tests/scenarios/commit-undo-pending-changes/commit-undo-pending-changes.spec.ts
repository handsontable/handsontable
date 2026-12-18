import { test } from '@playwright/test';
import path from 'node:path';
import { runTracedScenario } from '../../lib/trace-runner.mjs';
import { injectHookTimer, getHookTiming, saveHookTimings } from '../../lib/hook-timing.mjs';
import config from './scenario.config.mjs';

const fixturePath = path.resolve(import.meta.dirname, 'fixture.html');

const PENDING_STEPS = 1000;

/**
 * Commits the session, undoes the commit and redoes it. A named function declaration, not an inline arrow:
 * script run straight from `page.evaluate` is billed from CPU samples, and a sample on an anonymous frame is
 * dropped.
 */
function commitUndoRedo(): void {
  const hot = (window as any).__hot;
  const undoRedo = hot.getPlugin('undoRedo');

  hot.getPlugin('pendingChanges').commit();
  undoRedo.undo();
  undoRedo.redo();
}

test(config.name, async({ page }) => {
  await page.goto(`file://${fixturePath}`);
  await page.waitForFunction(() => (window as any).__hot, undefined, { polling: 100 });

  const hookDeltas: number[] = [];
  const outputDir = path.resolve('output', config.name);

  /**
   * Opens the state every window starts from: 1000 pending cells in 1000 undo steps. It fails the run when
   * the session holds anything else, so the scenario never measures the merge of an empty group.
   *
   * @param {boolean} undoFirst Whether the committed step from the window before is undone first.
   */
  const prepare = async(undoFirst: boolean) => {
    const state = await page.evaluate((undo) => {
      const w = window as any;
      const hot = w.__hot;
      const undoRedo = hot.getPlugin('undoRedo');

      if (undo) {
        // Takes the committed values out again, so the next session edits the same clean cells.
        undoRedo.undo();
      }

      w.__applyPendingSteps();

      return [
        undoRedo.doneActions.length,
        hot.getPlugin('pendingChanges').getChanges().cells.length,
        w.__data[0][1],
      ];
    }, undoFirst);
    const expected = [PENDING_STEPS, PENDING_STEPS, 'B1'];

    if (JSON.stringify(state) !== JSON.stringify(expected)) {
      throw new Error(`${config.name}: expected [undo steps, pending cells, data of B1] to be ` +
        `${JSON.stringify(expected)} before the window, got ${JSON.stringify(state)}`);
    }

    // The reset's own undo fired the hooks: this clears what it stored.
    await injectHookTimer(page, 'beforeUndo', 'afterUndo');
  };

  await runTracedScenario({
    page,
    warmupRuns: config.warmupRuns,
    iterations: config.iterations,
    outputDir,
    setupFn: () => prepare(false),
    actionFn: async() => {
      await page.evaluate(commitUndoRedo);
    },
    // Read back after the window closes: a CDP round trip inside it would be billed to the action. It also
    // fails the run when the commit was not one step, or left something pending or unwritten, which would
    // otherwise read as a fast commit.
    afterActionFn: async() => {
      const state = await page.evaluate(() => {
        const w = window as any;
        const hot = w.__hot;
        const undoRedo = hot.getPlugin('undoRedo');

        return [
          undoRedo.doneActions.length,
          undoRedo.undoneActions.length,
          hot.getPlugin('pendingChanges').getChanges().cells.length,
          w.__data[0][1],
          w.__data[999][1],
        ];
      });
      const expected = [1, 0, 0, 'pending 0', 'pending 999'];

      if (JSON.stringify(state) !== JSON.stringify(expected)) {
        throw new Error(`${config.name}: expected [undo steps, redo steps, pending cells, data of B1, data ` +
          `of B1000] to be ${JSON.stringify(expected)} after the window, got ${JSON.stringify(state)}`);
      }

      // The undo of the commit alone, inside the window.
      const timing = await getHookTiming(page, 'beforeUndo', 'afterUndo');

      if (timing.deltaMs != null) {
        hookDeltas.push(timing.deltaMs);
      }
    },
    resetFn: () => prepare(true),
  });

  await saveHookTimings(outputDir, hookDeltas);
});
