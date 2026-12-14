import type { Page } from '@playwright/test';
import { test, expect, THEMES_TAG } from '../fixtures/test';
import {
  CellPopupParityPage,
  type ParityState,
  type ParityVariant,
} from '../fixtures/pages/CellPopupParityPage';

/**
 * The parity matrix of the two cell popups. The error popup and the comment open, follow and close on the same
 * triggers, whether a cell holds one of them or both (the stack). Each row of `TRIGGERS` is one trigger and
 * what it leaves on screen, and every row runs on each variant of the cell, in both directions and all three
 * themes. A popup the variant does not hold is closed in every row.
 *
 * One row is an expected difference, and the table says so: when the cell's row is hidden, the error popup
 * closes and the comment moves to the nearest visible cell before it, alone.
 */
type Shown = 'open' | 'closed' | 'beforeCell';

interface Outcome {
  error: Shown;
  comment: Shown;
}

interface Trigger {
  name: string;
  difference?: string;
  run(grid: CellPopupParityPage, page: Page): Promise<void>;
  expected: Outcome;
  then?: {
    name: string;
    run(grid: CellPopupParityPage, page: Page): Promise<void>;
    expected: Outcome;
  };
}

const [ROW, COL] = CellPopupParityPage.CELL;
const OTHER_CELL = [5, 2] as const;
const CELL_IN_VIEW = [0, 3] as const;
const OPEN: Outcome = { error: 'open', comment: 'open' };
const CLOSED: Outcome = { error: 'closed', comment: 'closed' };
const PAST_ALL_TIMERS = 1000;
const HOVER_DELAY = 300;
const GRID_SCROLL_AWAY = 600;

/**
 * Hovers the cell with the pointer and runs the clock past the shared hover delay.
 */
async function hoverCell(grid: CellPopupParityPage, page: Page) {
  await grid.parkPointer();
  await grid.cell(ROW, COL).hover();
  await page.clock.runFor(HOVER_DELAY);
}

const TRIGGERS: Trigger[] = [
  {
    name: 'a key moves the selection to the cell',
    run: grid => grid.selectCellWithKey(ROW, COL),
    expected: OPEN,
  },
  {
    name: 'the pointer rests on the cell',
    run: hoverCell,
    expected: OPEN,
  },
  {
    name: 'the API selects the cell',
    run: grid => grid.selectCell(ROW, COL),
    expected: CLOSED,
    then: {
      name: 'a key moves the selection away and back',
      run: async(grid, page) => {
        await page.keyboard.press('ArrowDown');
        await page.keyboard.press('ArrowUp');
      },
      expected: OPEN,
    },
  },
  {
    name: 'Escape after a key opened them',
    run: async(grid, page) => {
      await grid.selectCellWithKey(ROW, COL);
      await expect(grid.cell(ROW, COL)).toBeFocused();
      await page.keyboard.press('Escape');
    },
    expected: CLOSED,
  },
  {
    name: 'a press on another cell',
    run: async(grid) => {
      await grid.selectCellWithKey(ROW, COL);
      await grid.cell(...OTHER_CELL).click();
    },
    expected: CLOSED,
  },
  {
    name: 'the API moves the selection to another cell after the pointer opened them',
    run: async(grid, page) => {
      await hoverCell(grid, page);
      await grid.selectCell(...CELL_IN_VIEW);
    },
    expected: OPEN,
  },
  {
    name: 'Enter opens the cell editor',
    run: async(grid, page) => {
      await grid.selectCellWithKey(ROW, COL);
      await page.keyboard.press('Enter');
    },
    expected: CLOSED,
  },
  {
    name: 'the grid scrolls the cell out of its view after a key opened them',
    run: async(grid) => {
      await grid.selectCellWithKey(ROW, COL);
      await grid.scrollGrid(GRID_SCROLL_AWAY);
    },
    expected: CLOSED,
    then: {
      name: 'the grid scrolls the cell back',
      run: grid => grid.scrollGrid(0),
      expected: OPEN,
    },
  },
  {
    name: 'the grid scrolls after the pointer opened them',
    run: async(grid, page) => {
      await hoverCell(grid, page);
      await grid.scrollGrid(GRID_SCROLL_AWAY);
    },
    expected: CLOSED,
  },
  {
    name: 'the cell\'s row is hidden while the cell is selected',
    difference: 'the error popup closes, and the comment moves to the nearest visible cell before it, alone',
    run: async(grid) => {
      await grid.selectCellWithKey(ROW, COL);
      await grid.setRowHidden(true);
    },
    expected: { error: 'closed', comment: 'beforeCell' },
    then: {
      name: 'the row is shown again',
      run: grid => grid.setRowHidden(false),
      expected: OPEN,
    },
  },
];

const VARIANTS: ParityVariant[] = ['stack', 'error', 'comment'];

/**
 * Names what a popup's box shows: closed, open at its cell, or (with the cell's row hidden) at the cell before it.
 */
function shown(box: ParityState['error'], state: ParityState): Shown | 'elsewhere' {
  if (box === null) {
    return 'closed';
  }

  if (state.cell !== null) {
    return 'open';
  }

  if (state.cellBefore !== null && box.top >= state.cellBefore.top - 1 && box.top <= state.cellBefore.bottom + 1) {
    return 'beforeCell';
  }

  return 'elsewhere';
}

/**
 * What the variant leaves on screen for an outcome: a popup the cell does not hold is always closed.
 */
function forVariant(outcome: Outcome, variant: ParityVariant): Outcome {
  return {
    error: variant === 'comment' ? 'closed' : outcome.error,
    comment: variant === 'error' ? 'closed' : outcome.comment,
  };
}

/**
 * Waits for the outcome, runs the clock past every popup timer, and checks that the outcome held.
 */
async function expectOutcome(grid: CellPopupParityPage, page: Page, expected: Outcome, step: string) {
  const read = async() => {
    const state = await grid.parityState();

    return { error: shown(state.error, state), comment: shown(state.comment, state) };
  };

  await expect.poll(read, { message: step }).toEqual(expected);
  await page.clock.runFor(PAST_ALL_TIMERS);
  await grid.settleFrames();
  expect(await read(), `${step}, after every timer`).toEqual(expected);
}

for (const direction of ['ltr', 'rtl'] as const) {
  test.describe(`cell popup parity (${direction})`, { tag: THEMES_TAG }, () => {
    for (const variant of VARIANTS) {
      test.describe(`the cell holds ${variant === 'stack' ? 'both popups' : `the ${variant} popup alone`}`, () => {
        let grid: CellPopupParityPage;

        test.beforeEach(async({ page, theme, bundle }) => {
          await page.clock.install();
          grid = new CellPopupParityPage(page, theme, bundle);
          await grid.goto({ direction });
          await grid.setUpVariant(variant);
          await grid.deselect();
          await grid.parkPointer();
        });

        for (const trigger of TRIGGERS) {
          const title = trigger.difference ? `${trigger.name} (expected difference: ${trigger.difference})` :
            trigger.name;

          test(title, async({ page }) => {
            await trigger.run(grid, page);
            await expectOutcome(grid, page, forVariant(trigger.expected, variant), trigger.name);

            if (trigger.then) {
              await trigger.then.run(grid, page);
              await expectOutcome(grid, page, forVariant(trigger.then.expected, variant), trigger.then.name);
            }
          });
        }
      });
    }
  });
}
