import { test, expect, THEMES_TAG } from '../fixtures/test';
import { PopupViewportPage, type ListFlipState } from '../fixtures/pages/PopupViewportPage';

/**
 * An autocomplete list that was trimmed to fit the room below its cell still wants its full height. The
 * side it opens on is decided from that wanted height: it goes above the cell as soon as the room below
 * cannot hold it whole and there is more room above. Deciding from the trimmed height it has now flips the
 * list up to one row late as the window scrolls, which this spec reads one pixel at a time.
 */
test.use({ viewport: { width: 1000, height: 500 } });

const SCROLL_STEPS = 40;

test.describe('autocomplete list: the side follows its wanted height while the window scrolls', { tag: THEMES_TAG }, () => {
  test('flips above the cell as soon as the room below cannot hold the whole list', async({ page, theme, bundle }) => {
    const grid = new PopupViewportPage(page, theme, bundle);

    await grid.goto({ dir: 'ltr', top: 1000 });
    await grid.centerCell(2, 4);
    await grid.openEditorList(2, 4);

    // The height the list wants, which the room around its cell trims.
    const wanted = await grid.wantedListHeight();

    const trimmed = await grid.listFlipState(2, 4);

    // The precondition: the list is trimmed, so the height it has differs from the one it wants.
    expect(trimmed.listHeight).toBeLessThan(wanted);

    const states: ListFlipState[] = [trimmed];

    for (let step = 0; step < SCROLL_STEPS; step += 1) {
      await grid.scrollWindowBy(-1);
      states.push(await grid.listFlipState(2, 4));
    }

    const mismatches = states
      .map((state, step) => ({
        step,
        below: state.below,
        flippedUp: state.flippedUp,
        expected: wanted > state.below && state.above > state.below + state.cellHeight,
      }))
      .filter(({ flippedUp, expected }) => flippedUp !== expected);

    expect(mismatches).toEqual([]);
    // The scroll crosses the boundary, or the loop proves nothing.
    expect(states.some(state => state.flippedUp)).toBe(true);
    expect(states.some(state => !state.flippedUp)).toBe(true);
  });
});
