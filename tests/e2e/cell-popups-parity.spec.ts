import type { Page } from '@playwright/test';
import { test, expect, THEMES_TAG } from '../fixtures/test';
import {
  CellPopupParityPage,
  type PopupOwners,
  type ParityState,
  type ParityVariant,
} from '../fixtures/pages/CellPopupParityPage';

/**
 * The parity matrix of the two cell popups. The error popup and the comment open, follow and close on the same
 * triggers, whether a cell holds one of them or both (the stack). Each row of `TRIGGERS` is one trigger and
 * what it leaves on screen, and every row runs on each variant of the cell, in both directions and all three
 * themes. A popup the variant does not hold is closed in every row. The rows cover the grid's own changes too
 * (a theme switch, `loadData()`, undo and redo), and a row with `mount` builds the grid inside a shadow root or
 * an iframe (`?mount=` of the fixture page), for the pointer, the keys and Escape there.
 *
 * One row is an expected difference, and the table says so: when the cell's row is hidden, the error popup
 * closes and the comment moves to the nearest visible cell before it, alone.
 *
 * A second expected difference has no row here, because no row opens a popup in a cramped window: alone beside
 * its cell, the error popup keeps its title and two lines, while the comment shrinks to the room left, as on
 * develop (`keepsMinHeight` of the member). In a stack both minimums apply. The controller's unit test and the
 * `cramped` spot of `popup-placement.spec.ts` pin it.
 */
type Shown = 'open' | 'closed' | 'beforeCell';

interface Outcome {
  error: Shown;
  comment: Shown;
}

interface Trigger {
  name: string;
  difference?: string;
  mount?: 'shadow' | 'iframe';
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

/**
 * Moves the selection to the cell with a key, then presses Escape in the grid.
 */
async function escapeAfterKey(grid: CellPopupParityPage, page: Page) {
  await grid.selectCellWithKey(ROW, COL);
  await expect(grid.cell(ROW, COL)).toBeFocused();
  await page.keyboard.press('Escape');
}

/**
 * Hovers the cell, then presses Escape with the focus in a field of the page, outside the grid (and outside the
 * frame of a grid in an iframe).
 */
async function escapeAfterHover(grid: CellPopupParityPage, page: Page) {
  await hoverCell(grid, page);
  await grid.outsideField().focus();
  await page.keyboard.press('Escape');
}

const AWAY_AND_BACK = {
  name: 'a key moves the selection away and back',
  run: async(grid: CellPopupParityPage, page: Page) => {
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowUp');
  },
  expected: OPEN,
};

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
    then: AWAY_AND_BACK,
  },
  {
    name: 'Escape after a key opened them',
    run: escapeAfterKey,
    expected: CLOSED,
  },
  {
    name: 'Escape in a field outside the grid after the pointer opened them',
    run: escapeAfterHover,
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

TRIGGERS.push(
  {
    name: 'the theme changes after a key opened them',
    run: async(grid) => {
      await grid.selectCellWithKey(ROW, COL);
      await grid.switchTheme();
    },
    expected: CLOSED,
    then: AWAY_AND_BACK,
  },
  {
    name: 'the theme changes after the pointer opened them',
    run: async(grid, page) => {
      await hoverCell(grid, page);
      await grid.switchTheme();
    },
    expected: CLOSED,
  },
  {
    name: 'loadData drops what the cell holds after a key opened them',
    run: async(grid) => {
      await grid.selectCellWithKey(ROW, COL);
      await grid.loadSameData();
    },
    expected: CLOSED,
  },
  {
    name: 'loadData drops what the cell holds after the pointer opened them',
    run: async(grid, page) => {
      await hoverCell(grid, page);
      await grid.loadSameData();
    },
    expected: CLOSED,
  },
  {
    name: 'an undo of every step after a key opened them',
    run: async(grid) => {
      await grid.selectCellWithKey(ROW, COL);
      await grid.undoAll('undo');
    },
    expected: CLOSED,
    then: {
      name: 'a redo of every step',
      run: grid => grid.undoAll('redo'),
      expected: OPEN,
    },
  },
  {
    name: 'a key moves the selection to the cell in a shadow root',
    mount: 'shadow',
    run: grid => grid.selectCellWithKey(ROW, COL),
    expected: OPEN,
  },
  {
    name: 'the pointer rests on the cell in a shadow root',
    mount: 'shadow',
    run: hoverCell,
    expected: OPEN,
  },
  {
    name: 'Escape after a key opened them in a shadow root',
    mount: 'shadow',
    run: escapeAfterKey,
    expected: CLOSED,
  },
  {
    name: 'Escape in a field outside the grid after the pointer opened them in a shadow root',
    mount: 'shadow',
    run: escapeAfterHover,
    expected: CLOSED,
  },
  {
    name: 'Escape after a key opened them in an iframe',
    mount: 'iframe',
    run: escapeAfterKey,
    expected: CLOSED,
  },
  {
    name: 'Escape in the page around the frame after the pointer opened them in an iframe',
    mount: 'iframe',
    run: escapeAfterHover,
    expected: CLOSED,
  },
);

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
        for (const trigger of TRIGGERS) {
          const title = trigger.difference ? `${trigger.name} (expected difference: ${trigger.difference})` :
            trigger.name;

          test(title, async({ page, theme, bundle }) => {
            await page.clock.install();

            const grid = new CellPopupParityPage(page, theme, bundle);

            await grid.goto({ direction, mount: trigger.mount });
            await grid.setUpVariant(variant);
            await grid.deselect();
            await grid.parkPointer();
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

/**
 * The top rule is one for the whole stack: a popup whose cell starts less than the padding below the window's top
 * edge stands the padding (12px) below that edge, the error popup and the comment alike, and a comment under an
 * error popup stands under it.
 */
const TOP_CELL = [0, 0] as const;
const TOP_CELL_OFFSET = 5;
const TOP_PADDING = 12;

for (const direction of ['ltr', 'rtl'] as const) {
  test.describe(`cell popup parity at the window top (${direction})`, { tag: THEMES_TAG }, () => {
    for (const variant of VARIANTS) {
      test(`a key opens ${variant === 'stack' ? 'both popups' : `the ${variant} popup`} of a cell at row 0 ` +
        `${TOP_CELL_OFFSET}px below the window top, ${TOP_PADDING}px below it`, async({ page, theme, bundle }) => {
        const grid = new CellPopupParityPage(page, theme, bundle);

        await grid.goto({ direction });
        await grid.setUpVariant(variant, TOP_CELL);
        await grid.deselect();
        await grid.scrollCellToWindowTop(...TOP_CELL, TOP_CELL_OFFSET);
        await grid.selectCellWithKey(...TOP_CELL);

        await expect.poll(async() => {
          const { error, comment, cell } = await grid.boxes(...TOP_CELL);
          const first = error ?? comment;

          return {
            cellTop: cell ? Math.round(cell.top) : null,
            error: error !== null,
            comment: comment !== null,
            firstTop: first ? Math.round(first.top) : null,
            commentUnderError: error && comment ? comment.top >= error.bottom : null,
          };
        }).toEqual({
          cellTop: TOP_CELL_OFFSET,
          error: variant !== 'comment',
          comment: variant !== 'error',
          firstTop: TOP_PADDING,
          commentUnderError: variant === 'stack' ? true : null,
        });
      });
    }
  });
}

/**
 * One cell's stack at a time, and the pointer takes over. While a key-opened stack shows, the pointer resting on
 * another cell with content shows that cell's stack only, and the selected cell's stack hides. When the pointer
 * leaves, the selected cell's stack comes back. Each hovered cell holds a stack, an error alone, or a comment
 * alone, and sits where no popup of the selected cell covers it and the grid needs no scroll to show it in every
 * theme (a scroll would take the selected cell out of the grid's view).
 */
const HOVERED_CELLS: Array<{ name: string, cell: readonly [number, number], holds: ParityVariant }> = [
  { name: 'both popups', cell: [0, 0], holds: 'stack' },
  { name: 'an error alone', cell: [1, 0], holds: 'error' },
  { name: 'a comment alone', cell: [1, 4], holds: 'comment' },
];

/**
 * The owners a cell's stack leaves on screen: each popup the cell holds shows for it, the other one is closed.
 */
function ownersOf([row, col]: readonly [number, number], holds: ParityVariant): PopupOwners {
  return {
    error: holds === 'comment' ? null : `${row},${col}`,
    comment: holds === 'error' ? null : `${row},${col}`,
  };
}

/**
 * Waits for the owners, runs the clock past every popup timer, and checks that they held.
 */
async function expectOwners(grid: CellPopupParityPage, page: Page, expected: PopupOwners, step: string) {
  await expect.poll(() => grid.popupOwners(), { message: step }).toEqual(expected);
  await page.clock.runFor(PAST_ALL_TIMERS);
  await grid.settleFrames();
  expect(await grid.popupOwners(), `${step}, after every timer`).toEqual(expected);
}

for (const direction of ['ltr', 'rtl'] as const) {
  test.describe(`cell popup parity, one stack at a time (${direction})`, { tag: THEMES_TAG }, () => {
    for (const variant of VARIANTS) {
      for (const hovered of HOVERED_CELLS) {
        test(`hover another cell with ${hovered.name} while a key-opened ${variant} shows`,
          async({ page, theme, bundle }) => {
            await page.clock.install();

            const grid = new CellPopupParityPage(page, theme, bundle);

            await grid.goto({ direction });
            await grid.setUpVariant(variant);

            if (hovered.holds !== 'stack') {
              await grid.setUpVariant(hovered.holds, hovered.cell);
            }

            await grid.deselect();
            await grid.parkPointer();
            await grid.selectCellWithKey(ROW, COL);
            await expectOwners(grid, page, ownersOf(CellPopupParityPage.CELL, variant), 'a key opens the stack');

            await grid.cell(...hovered.cell).hover();
            await expectOwners(grid, page, ownersOf(hovered.cell, hovered.holds), 'the hovered stack only');

            await grid.parkPointer();
            await expectOwners(grid, page, ownersOf(CellPopupParityPage.CELL, variant),
              'the selected stack comes back after the pointer leaves');
          });
      }
    }
  });
}

/**
 * A selected cell that turns invalid in place, with the selection left where it is. A key selected the cell, so
 * its error popup opens at once, without the pointer, and the cell is linked to it: the controller reads the
 * cell's content again on each render. A cell a click selected opens nothing until the pointer rests on it, as for
 * any cell a click selects. The cell holds the error alone, or the error and a comment (the stack).
 */
const IN_PLACE_CHANGES: Array<{ name: string, run(grid: CellPopupParityPage, page: Page): Promise<void> }> = [
  {
    name: 'Ctrl+V pastes an invalid value',
    run: async(grid, page) => {
      await page.keyboard.press('ArrowUp');
      await page.keyboard.press('ArrowUp');
      await expect(grid.cell(0, 0)).toBeFocused();
      await page.keyboard.press('ControlOrMeta+c');
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('ArrowDown');
      await expect(grid.cell(ROW, COL)).toBeFocused();
      await page.keyboard.press('ControlOrMeta+v');
    },
  },
  {
    name: 'Delete empties a cell whose validator rejects an empty value',
    run: async(grid, page) => {
      await page.keyboard.press('Delete');
    },
  },
  {
    name: 'Enter commits a typed invalid value and stays on the cell',
    run: async(grid, page) => {
      await grid.stayOnEnter();
      await page.keyboard.type('500');
      await page.keyboard.press('Enter');
    },
  },
];
const IN_PLACE_SETUPS: Array<{ name: string, withComment: boolean, holds: ParityVariant }> = [
  { name: 'the error alone', withComment: false, holds: 'error' },
  { name: 'the error and a comment', withComment: true, holds: 'stack' },
];

for (const direction of ['ltr', 'rtl'] as const) {
  test.describe(`cell popup parity, a selected cell turns invalid in place (${direction})`, {
    tag: [THEMES_TAG],
  }, () => {
    for (const setup of IN_PLACE_SETUPS) {
      for (const change of IN_PLACE_CHANGES) {
        test(`a key selected the cell, ${change.name}: ${setup.name} opens at once`, async({ page, theme, bundle }) => {
          await page.clock.install();

          const grid = new CellPopupParityPage(page, theme, bundle);

          await grid.goto({ direction });
          await grid.setUpValidCell(setup.withComment);
          await grid.deselect();
          await grid.parkPointer();
          await grid.selectCellWithKey(ROW, COL);
          await expectOwners(grid, page, { error: null, comment: setup.withComment ? `${ROW},${COL}` : null },
            'a key selects the valid cell');

          await change.run(grid, page);
          await expect(grid.cell(ROW, COL)).toHaveClass(/htInvalid/);

          expect(await grid.popupOwners(), 'at once, with no timer run').toEqual(
            ownersOf(CellPopupParityPage.CELL, setup.holds));
          await expectOwners(grid, page, ownersOf(CellPopupParityPage.CELL, setup.holds), 'the error popup opens');
        });
      }

      test(`a click selected the cell, Delete empties it: ${setup.name} opens on hover only`,
        async({ page, theme, bundle }) => {
          await page.clock.install();

          const grid = new CellPopupParityPage(page, theme, bundle);

          await grid.goto({ direction });
          await grid.setUpValidCell(setup.withComment);
          await grid.deselect();
          await grid.cell(ROW, COL).click();
          await grid.parkPointer();
          await expectOwners(grid, page, { error: null, comment: null }, 'a click opens nothing at once');

          await page.keyboard.press('Delete');
          await expect(grid.cell(ROW, COL)).toHaveClass(/htInvalid/);
          await expectOwners(grid, page, { error: null, comment: null }, 'nothing opens without the pointer');

          await grid.cell(ROW, COL).hover();
          await expectOwners(grid, page, ownersOf(CellPopupParityPage.CELL, setup.holds), 'the pointer opens it');
        });
    }
  });
}

/**
 * A Tab from a field above the grid selects the first cell, and a Shift+Tab from a field below it selects the last
 * one. The entry cell is selected from the focus catcher's `focus` event, after the `keydown` ended, and the scope
 * activation runs as a keyboard move, so the entry cell's popups open at once, whatever the cell holds.
 */
const TAB_ENTRIES: Array<{ name: string, key: string, from: 'above' | 'below', cell: readonly [number, number] }> = [
  { name: 'Tab from a field above the grid', key: 'Tab', from: 'above', cell: [0, 0] },
  { name: 'Shift+Tab from a field below the grid', key: 'Shift+Tab', from: 'below', cell: [39, 4] },
];

for (const direction of ['ltr', 'rtl'] as const) {
  test.describe(`cell popup parity, Tab into the grid (${direction})`, { tag: THEMES_TAG }, () => {
    for (const entry of TAB_ENTRIES) {
      for (const variant of VARIANTS) {
        test(`${entry.name} onto a cell with the ${variant} opens it at once`, async({ page, theme, bundle }) => {
          await page.clock.install();

          const grid = new CellPopupParityPage(page, theme, bundle);

          await grid.goto({ direction });
          await grid.scrollGridToCell(...entry.cell);
          await grid.validateLikeQty(...entry.cell);
          await grid.setUpVariant(variant, entry.cell);
          await grid.deselect();
          await grid.parkPointer();

          const fields = await grid.addFieldsAroundGrid();

          await fields[entry.from].focus();
          await expectOwners(grid, page, { error: null, comment: null }, 'the field holds the focus');

          await page.keyboard.press(entry.key);
          await expect(grid.cell(...entry.cell)).toBeFocused();

          expect(await grid.popupOwners(), 'at once, with no timer run').toEqual(ownersOf(entry.cell, variant));
          await expectOwners(grid, page, ownersOf(entry.cell, variant), 'the entry cell\'s popups open');
        });
      }
    }
  });
}

/**
 * A short grid (`?stack=long`: 120 pixels, three rows under the header) in a window much taller than the popups. The
 * window, not the grid's box, is the limit of both popups, so a popup that does not fit under its cell inside the
 * grid stays at its cell's row and runs past the grid's bottom edge. It never moves up over the rows above its cell
 * or over the column header. The cell is in the Answer column, whose one-line message ('Answer yes or no') makes an
 * error popup small enough to fit in the grid's box: the size the grid's box used to move up. ArrowDown brings the
 * cell to the grid's bottom edge, where a popup at the cell's row runs past the grid's box.
 */
const SHORT_GRID_CELL = [3, 3] as const;
const ANSWER_VALUES = { valid: 'yes', invalid: 'maybe' };

for (const direction of ['ltr', 'rtl'] as const) {
  test.describe(`cell popup parity, a short grid in a tall window (${direction})`, { tag: THEMES_TAG }, () => {
    for (const variant of VARIANTS) {
      test(`the ${variant} stays at its cell's row, off the column header`, async({ page, theme, bundle }) => {
        await page.setViewportSize({ width: 1024, height: 900 });
        await page.clock.install();

        const grid = new CellPopupParityPage(page, theme, bundle);

        await grid.goto({ direction, stack: 'long' });
        await grid.setUpVariant(variant, SHORT_GRID_CELL, ANSWER_VALUES);
        await grid.deselect();
        await grid.parkPointer();
        await grid.selectCell(SHORT_GRID_CELL[0] - 1, SHORT_GRID_CELL[1]);
        await page.keyboard.press('ArrowDown');
        await expect(grid.cell(...SHORT_GRID_CELL)).toBeFocused();
        await expectOwners(grid, page, ownersOf(SHORT_GRID_CELL, variant), 'a key opens the stack');
        await grid.settleFrames();

        const state = await grid.shortGridState(...SHORT_GRID_CELL);
        const first = variant === 'comment' ? state.comment! : state.error!;
        const shown = [state.error, state.comment].filter(box => box !== null);

        expect(state.cell).not.toBeNull();
        expect(state.header).not.toBeNull();
        expect(Math.abs(first.top - state.cell!.top), 'the first popup is top aligned with its cell').toBeLessThanOrEqual(1);

        for (const box of shown) {
          expect(box!.top, 'no popup reaches up into the column header').toBeGreaterThanOrEqual(state.header!.bottom);
        }

        if (variant === 'stack') {
          expect(state.comment!.top, 'the comment stacks under the error popup').toBeGreaterThan(state.error!.bottom);
        }
      });
    }
  });
}

