import { test, expect, THEMES_TAG, CROSS_BROWSER_TAG } from '../fixtures/test';
import { PopupViewportPage } from '../fixtures/pages/PopupViewportPage';

/**
 * Content inserted above the grid moves the grid, and with it the anchor of every popup around it: the
 * window does not scroll and nothing resizes, so no `scroll` or `resize` event says it happened. Each popup
 * has to find out by itself, and move by the distance its anchor moved.
 *
 * Every case opens a popup, puts a block above the grid and waits until the popup has moved down by exactly
 * the block's height.
 */
test.use({ viewport: { width: 1280, height: 720 } });

const BLOCK_HEIGHT = 100;

test.describe('popups follow an anchor that a reflow moved', { tag: [THEMES_TAG, CROSS_BROWSER_TAG] }, () => {
  for (const dir of ['ltr', 'rtl'] as const) {
    test.describe(`${dir} page`, () => {
      let grid: PopupViewportPage;

      test.beforeEach(async({ page, theme, bundle }) => {
        grid = new PopupViewportPage(page, theme, bundle);

        await grid.goto({ dir, layout: 'plain', x: 200 });
      });

      test('the comment editor moves with its cell', async() => {
        const before = await grid.showComment(2, 1);

        await grid.insertBlockAbove(BLOCK_HEIGHT);
        await grid.expectMovedDown(() => grid.commentBox(), before.top, BLOCK_HEIGHT);
      });

      test('an autocomplete list moves with its cell', async() => {
        const before = await grid.openEditorList(2, 4);

        await grid.insertBlockAbove(BLOCK_HEIGHT);
        await grid.expectMovedDown(() => grid.editorListBox(), before.top, BLOCK_HEIGHT);
      });

      test('a multi-select list moves with its cell', async() => {
        const before = await grid.openMultiSelectList(2, 2);

        await grid.insertBlockAbove(BLOCK_HEIGHT);
        await grid.expectMovedDown(() => grid.multiSelectListBox(), before.top, BLOCK_HEIGHT);
      });

      test('the context menu moves with the cell it opened on', async() => {
        const before = await grid.openContextMenuOnCell(2, 1);

        await grid.insertBlockAbove(BLOCK_HEIGHT);
        await grid.expectMovedDown(() => grid.contextMenuBox(), before.top, BLOCK_HEIGHT);
      });

      test('the column menu moves with its header button', async() => {
        const before = await grid.openColumnMenu(1);

        await grid.insertBlockAbove(BLOCK_HEIGHT);
        await grid.expectMovedDown(() => grid.columnMenuBox(), before.top, BLOCK_HEIGHT);
      });
    });
  }

  test('a submenu follows with its parent menu, reflow after reflow', async({ page, theme, bundle }) => {
    const grid = new PopupViewportPage(page, theme, bundle);

    await grid.goto({ dir: 'ltr', layout: 'plain', x: 200 });

    const menu = await grid.openContextMenuOnCell(2, 1);
    const submenu = await grid.openAlignmentSubmenu();

    await grid.insertBlockAbove(BLOCK_HEIGHT);
    await grid.expectMovedDown(() => grid.contextMenuBox(), menu.top, BLOCK_HEIGHT);
    await grid.expectMovedDown(() => grid.submenuBox(), submenu.top, BLOCK_HEIGHT);

    await grid.insertBlockAbove(BLOCK_HEIGHT / 2);
    await grid.expectMovedDown(() => grid.contextMenuBox(), menu.top, BLOCK_HEIGHT * 1.5);
    await grid.expectMovedDown(() => grid.submenuBox(), submenu.top, BLOCK_HEIGHT * 1.5);
  });

  test('the Filters condition list follows with the column menu it opened in', async({ page, theme, bundle }) => {
    const grid = new PopupViewportPage(page, theme, bundle);

    await grid.goto({ dir: 'ltr', layout: 'plain', x: 200 });

    const before = await grid.openConditionList(1);

    await grid.insertBlockAbove(BLOCK_HEIGHT);
    await grid.expectMovedDown(() => grid.conditionListBox(), before.top, BLOCK_HEIGHT);
  });

  test('the context menu closes when the grid it belongs to is removed', async({ page, theme, bundle }) => {
    const grid = new PopupViewportPage(page, theme, bundle);

    await grid.goto({ dir: 'ltr', layout: 'plain', x: 200 });
    await grid.openContextMenuOnCell(2, 1);
    await grid.removeGridBox();

    await expect.poll(() => grid.contextMenuBox()).toBeNull();
  });
});

/**
 * An ancestor that clips the grid (a panel with `overflow: hidden`) leaves its root only partly visible, and a
 * move of a few pixels changes nothing about how much of it shows. The observer watches the part that shows, so
 * a move of that size is still found.
 */
test.describe('popups follow a clipped anchor that moved by a few pixels', { tag: [THEMES_TAG, CROSS_BROWSER_TAG] }, () => {
  const SMALL_MOVE = 3;

  test('the comment editor moves with its cell', async({ page, theme, bundle }) => {
    const grid = new PopupViewportPage(page, theme, bundle);

    await grid.goto({ dir: 'ltr', layout: 'plain', x: 200, clip: 'ancestor' });

    const before = await grid.showComment(2, 1);

    // Let the observer report where the root is (it takes a frame or more), so the move below is a change of
    // an observer that is armed and not a late first entry, which reports any move.
    await grid.waitFrames(8);
    await grid.insertBlockAbove(SMALL_MOVE);
    await grid.expectMovedDown(() => grid.commentBox(), before.top, SMALL_MOVE);
  });
});

/**
 * A scrolled page that gets content above its grid. The browser keeps what the user looks at where it is
 * (scroll anchoring): it scrolls down by the height of the new content, so the grid stays where it was in the
 * viewport and nothing the observer watches changes. A popup that sits in page coordinates (the comment editor,
 * a menu) is then a block too high, and only the window's `scroll` says so.
 */
test.describe('popups follow an anchor that scroll anchoring kept in place', { tag: [THEMES_TAG, CROSS_BROWSER_TAG] }, () => {
  const SCROLLED_BY = 100;
  let grid: PopupViewportPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new PopupViewportPage(page, theme, bundle);

    await grid.goto({ dir: 'ltr', layout: 'plain', x: 200, place: 'flow' });
    await grid.scrollWindowTo(SCROLLED_BY);
  });

  /**
   * Inserts the block and waits for the browser to scroll the page down by it.
   */
  async function insertBlockAndAwaitAnchoring() {
    await grid.insertBlockAbove(BLOCK_HEIGHT);
    // The precondition of every case: the browser did keep the grid in place by scrolling.
    await expect.poll(() => grid.scrollY()).toBe(SCROLLED_BY + BLOCK_HEIGHT);
  }

  /**
   * How far a popup's top is from the top of a cell.
   *
   * @param {object} popup The popup's box.
   * @param {number} popup.top The popup's top.
   * @param {object} cell The cell's box.
   * @param {number} cell.top The cell's top.
   * @returns {number}
   */
  const offsetTo = (popup: { top: number }, cell: { top: number }) => popup.top - cell.top;

  test('the comment editor stays at its cell', async() => {
    const before = await grid.showComment(2, 1);
    const offset = offsetTo(before, await grid.cellBox(2, 1));

    await insertBlockAndAwaitAnchoring();
    await grid.expectKeepsOffset(() => grid.commentBox(), () => grid.cellBox(2, 1), offset);
  });

  test('the context menu stays at its cell', async() => {
    const before = await grid.openContextMenuOnCell(2, 1);
    const offset = offsetTo(before, await grid.cellBox(2, 1));

    await insertBlockAndAwaitAnchoring();
    await grid.expectKeepsOffset(() => grid.contextMenuBox(), () => grid.cellBox(2, 1), offset);
  });

  test('the column menu stays at its header button', async() => {
    const before = await grid.openColumnMenu(1);
    const offset = offsetTo(before, await grid.cellBox(0, 1));

    await insertBlockAndAwaitAnchoring();
    await grid.expectKeepsOffset(() => grid.columnMenuBox(), () => grid.cellBox(0, 1), offset);
  });

  test('an autocomplete list stays at its cell', async() => {
    const before = await grid.openEditorList(2, 4);
    const offset = offsetTo(before, await grid.cellBox(2, 4));

    await insertBlockAndAwaitAnchoring();
    await grid.expectKeepsOffset(() => grid.editorListBox(), () => grid.cellBox(2, 4), offset);
  });

  test('a multi-select list stays at its cell', async() => {
    const before = await grid.openMultiSelectList(2, 2);
    const offset = offsetTo(before, await grid.cellBox(2, 2));

    await insertBlockAndAwaitAnchoring();
    await grid.expectKeepsOffset(() => grid.multiSelectListBox(), () => grid.cellBox(2, 2), offset);
  });
});

/**
 * Two moves of the grid that come with an event the menus ignore: a window resize that moves the grid on the page,
 * and a scroll of the window under a grid in a `position: fixed` box, which moves the grid on the page and leaves it
 * where it is on the screen. Neither changes where the menu sits on the page, so only the observer on the grid's root
 * finds out that its anchor moved.
 */
test.describe('an open menu follows a grid that a resize or a scroll moved on the page', { tag: [THEMES_TAG, CROSS_BROWSER_TAG] }, () => {
  const menus = [
    { name: 'context menu', open: (grid: PopupViewportPage) => grid.openContextMenuOnCell(2, 1), read: 'contextMenuBox', row: 2 },
    { name: 'column menu', open: (grid: PopupViewportPage) => grid.openColumnMenu(1), read: 'columnMenuBox', row: 0 },
  ] as const;

  for (const { name, open, read, row } of menus) {
    test(`the ${name} moves with a grid that a window resize moved`, async({ page, theme, bundle }) => {
      const grid = new PopupViewportPage(page, theme, bundle);

      // An RTL page in the flow puts the grid at the viewport's right edge, so a narrower window moves it left.
      await grid.goto({ dir: 'rtl', layout: 'plain', x: 200, place: 'flow' });

      const cellBefore = await grid.cellBox(row, 1);
      const offset = (await open(grid)).left - cellBefore.left;

      await page.setViewportSize({ width: 1000, height: 720 });
      // The precondition: the resize did move the anchor.
      await expect.poll(async() => Math.round((await grid.cellBox(row, 1)).left - cellBefore.left)).toBe(-280);
      await grid.expectKeepsOffset(() => grid[read](), () => grid.cellBox(row, 1), offset, 'left');
    });

    test(`the ${name} stays at a grid in a fixed box through a scroll of the window`, async({ page, theme, bundle }) => {
      const grid = new PopupViewportPage(page, theme, bundle);

      await grid.goto({ dir: 'ltr', layout: 'plain', x: 200, place: 'fixed' });

      const cellBefore = await grid.cellBox(row, 1);
      const offset = (await open(grid)).top - cellBefore.top;

      await grid.scrollWindowBy(300);
      // The precondition: the window scrolled and the grid stayed where it was on the screen.
      await expect.poll(() => grid.scrollY()).toBe(300);
      expect(Math.round((await grid.cellBox(row, 1)).top - cellBefore.top)).toBe(0);
      await grid.expectKeepsOffset(() => grid[read](), () => grid.cellBox(row, 1), offset);
    });
  }
});

/**
 * A sidebar that opens next to the grid narrows it and moves its left edge right. The grid's new box lies inside
 * its old one, so the observer on the grid's root, whose root is shrunk to the old box, sees no entry: a menu
 * has to find the move through the grid's size.
 */
test.describe('an open menu follows a grid that a sidebar narrowed and moved', { tag: [THEMES_TAG, CROSS_BROWSER_TAG] }, () => {
  const SIDEBAR_WIDTH = 200;
  const menus = [
    { name: 'context menu', open: (grid: PopupViewportPage) => grid.openContextMenuOnCell(2, 1), read: 'contextMenuBox', row: 2 },
    { name: 'column menu', open: (grid: PopupViewportPage) => grid.openColumnMenu(1), read: 'columnMenuBox', row: 0 },
  ] as const;

  for (const { name, open, read, row } of menus) {
    test(`the ${name} moves with the grid`, async({ page, theme, bundle }) => {
      const grid = new PopupViewportPage(page, theme, bundle);

      await grid.goto({ dir: 'ltr', layout: 'plain', x: 20, place: 'flow' });
      await grid.makeGridFillRow();

      const cellBefore = await grid.cellBox(row, 1);
      const offset = (await open(grid)).left - cellBefore.left;

      await grid.waitFrames(8);
      await grid.openSidebar(SIDEBAR_WIDTH);
      // The precondition: the sidebar moved the cell right, by its width.
      await expect.poll(async() => Math.round((await grid.cellBox(row, 1)).left - cellBefore.left)).toBe(SIDEBAR_WIDTH);
      await grid.expectKeepsOffset(() => grid[read](), () => grid.cellBox(row, 1), offset, 'left');
    });
  }
});

/**
 * A scroll of the window moves the anchor in the viewport and not on the page, and the page-absolute comment
 * editor rides along with it. It is not a reflow: the editor stays exactly where a window scroll leaves it,
 * focused or not, also when its cell has left the window (it does not hide and is not pinned to the edge).
 */
test.describe('a scroll of the window leaves a shown comment editor where it is', { tag: [THEMES_TAG, CROSS_BROWSER_TAG] }, () => {
  for (const focused of [false, true]) {
    test(`${focused ? 'a focused' : 'an unfocused'} editor rides along through a scroll of the window and back`, async({ page, theme, bundle }) => {
      const grid = new PopupViewportPage(page, theme, bundle);

      await grid.goto({ dir: 'ltr', layout: 'plain', x: 200 });

      const before = await grid.showComment(2, 1);

      if (focused) {
        await grid.focusCommentEditor();
      }

      // 150: the cell stays in the window; 750 on top of it: the cell is far above the window; then back.
      for (const distance of [150, 750, -900]) {
        await grid.scrollWindowBy(distance);
        await grid.waitFrames();

        const scrollY = await grid.scrollY();

        await expect.poll(async() => {
          const box = await grid.commentBox();

          return box === null ? null : Math.round(box.top);
        }).toBe(Math.round(before.top - scrollY));
      }
    });
  }
});

/**
 * An editor list that was closed, or hidden because its cell left the rendered range, is watched again once it
 * is back: a reflow after that still moves it.
 */
test.describe('an editor list is watched again after it was closed or hidden', { tag: [THEMES_TAG, CROSS_BROWSER_TAG] }, () => {
  const lists = [
    { name: 'autocomplete', row: 2, col: 4, open: 'openEditorList', read: 'editorListBox' },
    { name: 'multi-select', row: 2, col: 2, open: 'openMultiSelectList', read: 'multiSelectListBox' },
  ] as const;

  for (const { name, row, col, open, read } of lists) {
    test(`a ${name} list that was closed and opened again, after the window scrolled`, async({ page, theme, bundle }) => {
      const grid = new PopupViewportPage(page, theme, bundle);

      await grid.goto({ dir: 'ltr', layout: 'plain', x: 200 });
      await grid[open](row, col);
      await grid.closeEditor();
      await grid.scrollWindowBy(150);
      await grid.waitFrames();

      const before = await grid[open](row, col);

      await grid.insertBlockAbove(BLOCK_HEIGHT);
      await grid.expectMovedDown(() => grid[read](), before.top, BLOCK_HEIGHT);
    });

    test(`a ${name} list that was hidden for a scroll, while the window scrolled and came back`, async({ page, theme, bundle }) => {
      const grid = new PopupViewportPage(page, theme, bundle);

      await grid.goto({ dir: 'ltr', layout: 'plain', x: 200, rows: 200 });

      const before = await grid[open](row, col);

      await grid.scrollGridTo(199);
      await expect.poll(() => grid[read]()).toBeNull();
      await grid.scrollWindowBy(150);
      await grid.waitFrames();
      await grid.scrollWindowBy(-150);
      await grid.waitFrames();
      await grid.scrollGridTo(0);
      await expect.poll(() => grid[read]()).not.toBeNull();

      await grid.insertBlockAbove(BLOCK_HEIGHT);
      await grid.expectMovedDown(() => grid[read](), before.top, BLOCK_HEIGHT);
    });
  }

  test('an autocomplete list that came back with no choice to show, then got one from a keystroke', async({ page, theme, bundle }) => {
    const grid = new PopupViewportPage(page, theme, bundle);

    await grid.goto({ dir: 'ltr', layout: 'plain', x: 200, rows: 200 });
    await grid.openEditorList(2, 4);
    await grid.replaceEditorText('zz');
    await expect.poll(() => grid.editorListBox()).toBeNull();

    await grid.scrollGridTo(199);
    await grid.scrollGridTo(0);
    await grid.waitFrames();
    await grid.replaceEditorText('Option');
    await expect.poll(() => grid.editorListBox()).not.toBeNull();

    const before = (await grid.editorListBox())!;

    await grid.insertBlockAbove(BLOCK_HEIGHT);
    await grid.expectMovedDown(() => grid.editorListBox(), before.top, BLOCK_HEIGHT);
  });
});

/**
 * A grid box that moves and narrows on every frame for a second (a CSS transition on `top` and `width`) is the
 * hardest case for the follower: every frame is a move. The `ResizeObserver` it keeps on the anchor must not
 * raise `ResizeObserver loop completed with undelivered notifications` (error trackers log it as a window
 * `error` event), and the popup must end at its anchor. Chromium only: the message is the engine's own.
 */
test.describe('a grid box that moves and narrows for a second', { tag: THEMES_TAG }, () => {
  const TRANSITION_MS = 1000;
  const DISTANCE = 120;
  // The intersection observer is armed again at every place the box reaches, so the most a frame asks for is one.
  // A follower that also re-arms from the callback of a `ResizeObserver` it built again on each arming is near two.
  const SPARE_OBSERVERS = 5;
  const popups = [
    {
      name: 'comment editor',
      row: 2,
      open: (grid: PopupViewportPage) => grid.showComment(2, 1),
      read: (grid: PopupViewportPage) => grid.commentBox(),
    },
    {
      name: 'context menu',
      // A cell with no comment: a right click selects the cell, and the selection opens a comment that is on it.
      row: 3,
      open: (grid: PopupViewportPage) => grid.openContextMenuOnCell(3, 1),
      read: (grid: PopupViewportPage) => grid.contextMenuBox(),
    },
  ] as const;

  for (const { name, row, open, read } of popups) {
    test(`the ${name} ends at its anchor, with no ResizeObserver error`, async({ page, theme, bundle }) => {
      const grid = new PopupViewportPage(page, theme, bundle);

      await grid.trackObservers();
      await grid.goto({ dir: 'ltr', layout: 'plain', x: 200, top: 120 });
      await grid.sizeBox(700);

      const cellBefore = await grid.cellBox(row, 1);
      const popupBefore = await open(grid);
      const offset = { top: popupBefore.top - cellBefore.top, left: popupBefore.left - cellBefore.left };

      await grid.waitFrames(30);
      await grid.resetObserverTally();
      await grid.animateBox({ top: 120 + DISTANCE, width: 500 }, TRANSITION_MS);
      // The precondition: the box really moves by the distance.
      await expect.poll(async() => Math.round((await grid.cellBox(row, 1)).top - cellBefore.top), { timeout: 5000 })
        .toBe(DISTANCE);
      await grid.waitFrames(30);

      await grid.expectKeepsOffset(() => read(grid), () => grid.cellBox(row, 1), offset.top, 'top');
      await grid.expectKeepsOffset(() => read(grid), () => grid.cellBox(row, 1), offset.left, 'left');

      const tally = await grid.observerTally();

      expect(tally.errors).toEqual([]);
      expect(tally.intersection).toBeLessThanOrEqual(tally.frames + SPARE_OBSERVERS);
      // The resize observer lives as long as the anchor watch does: it is not built again on each arming.
      expect(tally.resize).toBeLessThanOrEqual(2);
    });
  }
});
