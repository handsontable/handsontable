import { test, expect, THEMES_TAG, CROSS_BROWSER_TAG } from '../fixtures/test';
import { PopupViewportPage, type ListFlipState } from '../fixtures/pages/PopupViewportPage';

/**
 * An editor list that was trimmed to fit the room below its cell still wants its full height. The side it
 * opens on is decided from that height: it goes above the cell as soon as the room below cannot hold the list
 * whole and there is more room above (`opensAboveCell()`). Deciding from the trimmed height it has now flips
 * the list up to one row late as the window scrolls, and deciding from a height smaller than the list renders
 * at lets it overhang the viewport by the difference before it flips.
 *
 * The expectation comes from the list as the browser renders it: the spec opens the list where it fits whole,
 * measures its box, and then scrolls the window one pixel at a time. It never reads the editor's own figure
 * for the height it wants, which is the function under test.
 */
test.use({ viewport: { width: 1000, height: 1400 } });

const SCROLL_STEPS = 40;
/**
 * The room below the cell, in pixels past the list's height, where each scroll starts: the list fits whole.
 */
const START_MARGIN = 15;
const LISTS = [
  { name: 'autocomplete', col: 4, extra: 'none' },
  { name: 'dropdown', col: 3, extra: 'none' },
  { name: 'handsontable', col: 5, extra: 'handsontable' },
] as const;
/**
 * The look the grid has: the project's theme, or none at all. A grid with no valid theme takes the editors'
 * legacy path, where the target height also counts the borders of the list's own table, and the frame of its
 * container comes on top of that: the wanted height must still equal the rendered one.
 */
const LOOKS = ['themed', 'no theme'] as const;

/**
 * The rule the editors decide the side with, in the figures the browser rendered.
 *
 * @param {number} listHeight The height of the untrimmed list.
 * @param {ListFlipState} state The room around the cell.
 * @returns {boolean} Whether the list opens above the cell.
 */
function opensAbove(listHeight: number, state: ListFlipState): boolean {
  return listHeight > state.below && state.above > state.below + state.cellHeight;
}

test.describe('editor list: the side follows its rendered height while the window scrolls', {
  tag: [THEMES_TAG, CROSS_BROWSER_TAG],
}, () => {
  for (const { name, col, extra, look } of LISTS.flatMap(list => LOOKS.map(look => ({ ...list, look })))) {
    test.describe(`${name} list, ${look}`, () => {
      let grid: PopupViewportPage;
      let untrimmedHeight: number;

      test.beforeEach(async({ page, theme, bundle }) => {
        grid = new PopupViewportPage(page, look === 'no theme' ? 'none' : theme, bundle);

        await grid.goto({ dir: 'ltr', top: 1000, extra });
        // Room for the whole list below the cell: the box it renders is its untrimmed height.
        await grid.placeCellWithRoomBelow(2, col, 800);

        const open = await grid.openEditorList(2, col);
        const state = await grid.listFlipState(2, col);

        untrimmedHeight = open.bottom - open.top;
        // The precondition: nothing trimmed the list, and it opened below its cell.
        expect(state.below).toBeGreaterThan(untrimmedHeight);
        expect(state.flippedUp).toBe(false);
        await grid.closeEditor();
      });

      /**
       * Opens the list with the cell where it fits whole, and scrolls the window up one pixel at a time so the
       * room below the cell shrinks by one pixel a step. Returns the state after each step.
       *
       * @param {number} viewportHeight The height of the window.
       * @param {number} startRoom The room below the cell when the list opens.
       * @param {boolean} fitsWhole Whether the list fits whole below the cell where it opens.
       * @returns {Promise<ListFlipState[]>}
       */
      async function scrollAcross(
        viewportHeight: number, startRoom: number, fitsWhole: boolean
      ): Promise<ListFlipState[]> {
        await grid.page.setViewportSize({ width: 1000, height: viewportHeight });
        await grid.placeCellWithRoomBelow(2, col, startRoom);
        await grid.openEditorList(2, col);

        const opened = await grid.listFlipState(2, col);

        // The precondition: the list opens below the cell, as tall as it was measured when it fits whole and
        // trimmed to the room when it does not.
        expect(opened.flippedUp).toBe(false);

        if (fitsWhole) {
          expect(Math.abs(opened.listHeight - untrimmedHeight)).toBeLessThan(1);
        } else {
          expect(opened.listHeight).toBeLessThan(untrimmedHeight);
        }

        const states = [opened];

        for (let step = 0; step < SCROLL_STEPS; step += 1) {
          await grid.scrollWindowBy(-1);
          states.push(await grid.listFlipState(2, col));
        }

        return states;
      }

      /**
       * Compares each state's side with the rule, and checks that the scroll crossed the boundary.
       *
       * @param {ListFlipState[]} states The states the scroll went through.
       */
      function expectSidesToFollowRule(states: ListFlipState[]) {
        const mismatches = states
          .map((state, step) => ({
            step,
            below: state.below,
            flippedUp: state.flippedUp,
            expected: opensAbove(untrimmedHeight, state),
          }))
          .filter(({ flippedUp, expected }) => flippedUp !== expected);

        expect(mismatches).toEqual([]);
        // The scroll crosses the boundary, or the loop proves nothing.
        expect(states.some(state => state.flippedUp)).toBe(true);
        expect(states.some(state => !state.flippedUp)).toBe(true);
      }

      test('flips above the cell as soon as the room below is shorter than the list renders', async() => {
        // A window tall enough that there is always more room above than below plus the cell where the room
        // below crosses the list's height: the rule's first condition is the one that decides.
        const states = await scrollAcross(Math.ceil(untrimmedHeight * 2 + 200), untrimmedHeight + START_MARGIN, true);
        const first = states.findIndex(state => state.flippedUp);

        expectSidesToFollowRule(states);
        // It flips on the first pixel the room below is shorter than the list, not a pixel or two later.
        expect(states[first - 1].below).toBeGreaterThanOrEqual(untrimmedHeight);
        expect(states[first].below).toBeLessThan(untrimmedHeight);
      });

      // Without a theme the rows of the choice lists have no height, so the list of an autocomplete or a dropdown
      // renders 3px tall and the handsontable list fits the half window: there is nothing to trim.
      if (look === 'themed') {
        test('flips above the cell as soon as there is more room above than below and the cell', async() => {
          // A short window: the list does not fit on either side for a while, and the second condition decides.
          // The list is trimmed below the boundary, and still decides with the height it wants.
          const viewportHeight = 500;
          const states = await scrollAcross(viewportHeight, Math.floor(viewportHeight / 2), false);

          expectSidesToFollowRule(states);
          expect(states.some(state => state.listHeight < untrimmedHeight)).toBe(true);
        });
      }
    });
  }
});
