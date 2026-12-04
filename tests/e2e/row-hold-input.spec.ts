import { test, expect, THEMES_TAG, CROSS_BROWSER_TAG } from '../fixtures/test';
import { RowHoldPage } from '../fixtures/pages/RowHoldPage';

/**
 * The row hold and the scrolls it must stay out of.
 *
 * A hold is for a scroll nothing explains. A wheel, a key, a scrollbar drag and a touch pan explain
 * theirs, and the grid explains its own (`scrollViewportTo()`, a selection that scrolls, a plugin that
 * writes the offset): none of them may start a hold, and each of the user's ends one. Every test here
 * first moves the viewport far enough for rows to leave the rendered rows, and reads the held rows
 * themselves, so a hold that started and ended again unseen still fails.
 */

/**
 * How many held rows, in the tree and in the master table, the grid has.
 *
 * @param {RowHoldPage} grid The page.
 * @returns {Promise<object>}
 */
async function holdState(grid: RowHoldPage): Promise<{ hold: boolean; heldRows: number; masterHeldRows: number }> {
  const snapshot = await grid.snapshot();

  return {
    hold: snapshot.hold,
    heldRows: snapshot.treeRows.filter(row => row.held).length,
    masterHeldRows: snapshot.masterHeldMarks.length,
  };
}

const NO_HOLD = { hold: false, heldRows: 0, masterHeldRows: 0 };

test.describe('Row hold: the user\'s own scrolls', { tag: [THEMES_TAG, CROSS_BROWSER_TAG] }, () => {
  let grid: RowHoldPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new RowHoldPage(page, theme, bundle);
    await grid.goto('row-headers');
  });

  test('a wheel starts no hold', async() => {
    for (let step = 0; step < 8; step++) {
      await grid.wheel(90);
      expect(await holdState(grid), `after wheel step ${step + 1}`).toEqual(NO_HOLD);
    }
  });

  test('arrow keys and Page Down start no hold', async() => {
    await grid.cell(1, 1).click();

    for (let press = 0; press < 25; press++) {
      await grid.page.keyboard.press('ArrowDown');
    }

    await expect.poll(async() => (await grid.selectionState()).highlight).toEqual([26, 1]);
    await expect.poll(() => grid.scrollPosition(), { message: 'the arrow keys to scroll the grid' })
      .toBeGreaterThan(0);
    await grid.waitForFrames();
    expect(await holdState(grid), 'after the arrow keys').toEqual(NO_HOLD);

    const afterArrows = await grid.scrollPosition();

    await grid.page.keyboard.press('PageDown');
    await grid.page.keyboard.press('PageDown');
    await expect.poll(() => grid.scrollPosition(), { message: 'Page Down to scroll the grid on' })
      .toBeGreaterThan(afterArrows);
    await grid.waitForFrames();
    expect(await holdState(grid), 'after Page Down').toEqual(NO_HOLD);
  });

  test('a scrollbar drag starts no hold', async() => {
    await grid.dragScrollbarBy(600);

    expect(await holdState(grid)).toEqual(NO_HOLD);
  });

  test('a wheel ends a hold', async() => {
    await grid.scrollByScript('scrollTop', 8);
    await expect.poll(() => grid.holdActive()).toBe(true);

    await grid.wheel(90);

    await expect.poll(() => holdState(grid)).toEqual(NO_HOLD);
  });

  test('a key that scrolls ends a hold', async() => {
    await grid.scrollByScript('scrollTop', 8);
    await expect.poll(() => grid.holdActive()).toBe(true);

    const { first } = await grid.visibleRows();
    const before = await grid.scrollPosition();

    await grid.cell(first + 2, 1).click();
    expect(await grid.holdActive(), 'a press that scrolls nothing leaves the hold on').toBe(true);

    await grid.page.keyboard.press('PageDown');
    await expect.poll(() => grid.scrollPosition(), { message: 'Page Down to scroll the grid' })
      .toBeGreaterThan(before);

    await expect.poll(() => holdState(grid)).toEqual(NO_HOLD);
  });

  test('a scrollbar drag ends a hold', async() => {
    await grid.scrollByScript('scrollTop', 8);
    await expect.poll(() => grid.holdActive()).toBe(true);

    await grid.dragScrollbarBy(300);

    await expect.poll(() => holdState(grid)).toEqual(NO_HOLD);
  });
});

test.describe('Row hold: a touch pan', { tag: THEMES_TAG }, () => {
  test.use({ hasTouch: true });

  let grid: RowHoldPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new RowHoldPage(page, theme, bundle);
    await grid.goto('row-headers');
  });

  test('a touch pan starts no hold', async() => {
    await grid.panTouchUp(200);
    await grid.panTouchUp(200);

    await expect.poll(() => holdState(grid)).toEqual(NO_HOLD);
  });

  test('a touch pan ends a hold', async() => {
    await grid.scrollByScript('scrollTop', 8);
    await expect.poll(() => grid.holdActive()).toBe(true);

    await grid.panTouchUp(200);

    await expect.poll(() => holdState(grid)).toEqual(NO_HOLD);
  });
});

test.describe('Row hold: the grid\'s own scrolls', { tag: [THEMES_TAG, CROSS_BROWSER_TAG] }, () => {
  let grid: RowHoldPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new RowHoldPage(page, theme, bundle);
  });

  test('scrollViewportTo() starts no hold, a few rows away or far away', async() => {
    await grid.goto('row-headers');

    for (const row of [14, 18, 22, 26, 150, 154]) {
      const before = await grid.scrollPosition();

      await grid.callGrid('scrollViewportTo', { row, col: 0, verticalSnap: 'bottom' });
      await expect.poll(() => grid.scrollPosition(), { message: `scrollViewportTo() to reach row ${row}` })
        .toBeGreaterThan(before);
      await grid.waitForFrames();
      expect(await holdState(grid), `after scrollViewportTo() to row ${row}`).toEqual(NO_HOLD);
    }
  });

  test('a selection that scrolls starts no hold', async() => {
    await grid.goto('row-headers');

    for (const row of [13, 17, 21, 25, 200, 204]) {
      const before = await grid.scrollPosition();

      await grid.callGrid('selectCell', row, 1);
      await expect.poll(() => grid.scrollPosition(), { message: `selectCell() to scroll to row ${row}` })
        .toBeGreaterThan(before);
      await grid.waitForFrames();
      expect(await holdState(grid), `after selectCell() on row ${row}`).toEqual(NO_HOLD);
    }
  });

  test('updateSettings() and render() start no hold on a scrolled grid', async() => {
    await grid.goto('row-headers');
    await grid.wheel(400);

    await grid.callGrid('updateSettings', { colWidths: 80 });
    expect(await holdState(grid), 'after updateSettings()').toEqual(NO_HOLD);

    await grid.callGrid('render');
    expect(await holdState(grid), 'after render()').toEqual(NO_HOLD);

    await grid.callGrid('updateSettings', { fixedRowsTop: 1 });
    expect(await holdState(grid), 'after updateSettings() that freezes a row').toEqual(NO_HOLD);
    await expect(grid.grid.locator('.ht_clone_top').getByTestId('cell-0-1')).toHaveText('r0c1');
  });

  test('a wheel over the freeze bar, which the plugin answers by writing the offset, starts no hold', async() => {
    await grid.goto('row-headers', { freezeBar: true });

    const box = await grid.freezeBar().boundingBox();

    expect(box, 'the freeze bar is drawn').not.toBeNull();

    for (let step = 0; step < 8; step++) {
      const before = await grid.scrollPosition();

      await grid.page.mouse.move(box!.x + (box!.width / 2), box!.y + (box!.height / 2));
      await grid.page.mouse.wheel(0, 90);
      await expect.poll(() => grid.scrollPosition(), { message: `wheel step ${step + 1} over the bar to scroll` })
        .toBeGreaterThan(before);
      await grid.waitForFrames();
      expect(await holdState(grid), `after wheel step ${step + 1} over the freeze bar`).toEqual(NO_HOLD);
    }
  });
});
