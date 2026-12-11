import { test } from '@playwright/test';
import path from 'node:path';
import { runTracedScenario } from '../../lib/trace-runner.mjs';
import config from './scenario.config.mjs';

const fixturePath = path.resolve(import.meta.dirname, 'fixture.html');

// The scenario runs with PendingChanges on. `PERF_STRUCTURE_PLUGIN=0` runs the same `alter()` calls on the
// same grid with no plugin, for a local comparison (a removal then removes its row); CI never sets it, and
// its numbers must not be saved as a golden.
const withPlugin = process.env.PERF_STRUCTURE_PLUGIN !== '0';

const PENDING_EDITS = 1000;
const STRUCTURE_CHANGES = 100;
// Inside the rows that hold pending edits, so half of the store's entries move on every insert.
const INSERT_AT = 500;
// Below the inserted rows and the pending edits: every removal marks a committed row of its own. A row both
// inserted and marked is in neither list of the change set, which is another path.
const REMOVE_FROM = 2000;

/**
 * Inserts `changes` rows above `insertAt`, then removes `changes` rows from `removeFrom` down, one `alter()`
 * call each. A named function declaration, not an inline arrow: script run straight from `page.evaluate` is
 * billed from CPU samples, and a sample on an anonymous frame is dropped.
 *
 * @param {number[]} args The number of changes of each kind, the insert index and the first removed index.
 */
function alterRows([changes, insertAt, removeFrom]: readonly [number, number, number]): void {
  const hot = (window as any).__hot;

  for (let i = 0; i < changes; i++) {
    hot.alter('insert_row_above', insertAt, 1);
  }

  for (let i = 0; i < changes; i++) {
    hot.alter('remove_row', removeFrom + i, 1);
  }
}

test(config.name, async({ page }) => {
  await page.goto(`file://${fixturePath}${withPlugin ? '' : '?plugin=0'}`);
  await page.waitForFunction(() => (window as any).__hot, undefined, { polling: 100 });

  if (withPlugin) {
    // The scenario measures the store remap only while the store holds the edits.
    const pending = await page.evaluate(
      () => (window as any).__hot.getPlugin('pendingChanges').getChanges().cells.length);

    if (pending !== PENDING_EDITS) {
      throw new Error(`Expected ${PENDING_EDITS} pending edits, got ${pending}`);
    }
  }

  await runTracedScenario({
    page,
    warmupRuns: config.warmupRuns,
    iterations: config.iterations,
    outputDir: path.resolve('output', config.name),
    actionFn: async() => {
      await page.evaluate(alterRows, [STRUCTURE_CHANGES, INSERT_AT, REMOVE_FROM] as const);
    },
    // Read back after the window closes: a CDP round trip inside it would be billed to the action.
    afterActionFn: async() => {
      if (!withPlugin) {
        return;
      }

      const structure = await page.evaluate(() => {
        const { cells, insertedRows, removedRows } = (window as any).__hot.getPlugin('pendingChanges').getChanges();

        return [cells.length, insertedRows.length, removedRows.length];
      });

      // The marked rows hold none of the edits, so all of them are still pending cells.
      if (JSON.stringify(structure) !== JSON.stringify([PENDING_EDITS, STRUCTURE_CHANGES, STRUCTURE_CHANGES])) {
        throw new Error(`Expected ${PENDING_EDITS} cells, ${STRUCTURE_CHANGES} inserted and ` +
          `${STRUCTURE_CHANGES} marked rows, got ${JSON.stringify(structure)}`);
      }
    },
    resetFn: async() => {
      await page.evaluate((plugin) => {
        const w = window as any;
        const hot = w.__hot;

        if (plugin) {
          // Removes the inserted rows, unmarks the marked ones and drops the edits.
          hot.getPlugin('pendingChanges').discard();
        } else {
          hot.loadData(w.Handsontable.helper.createSpreadsheetData(100000, 100));
        }

        w.__applyPendingEdits();
      }, withPlugin);
    },
  });
});
