import { test, expect, THEMES_TAG, BUNDLES_TAG, CROSS_BROWSER_TAG } from '../fixtures/test';
import {
  PopupShadowScrollPage,
  type PopupAnchor,
  type PopupName,
  type ShadowNesting,
} from '../fixtures/pages/PopupShadowScrollPage';

/**
 * A scroll of an element that holds the grid moves every popup's anchor, and the popup has to follow it. The
 * `scroll` event does not cross a shadow root, so a scroller inside the shadow root that holds the grid is
 * heard only by a listener inside that root. The grid is taller than the scroller and fills it at every
 * position the tests scroll to, so the part of the grid the scroller shows keeps its size and place, and no
 * observer of the grid's box can stand in for the event.
 *
 * Every case runs with the scroller and the grid in the document (the control), in one shadow root, and with
 * the scroller in an outer shadow root and the grid in a shadow root inside it, and with the grid in the document
 * shown in the slot of a component whose own scroller is in its shadow root. The last block puts the grid in
 * an iframe inside the scroller and its menus in the page around the frame.
 */
test.use({ viewport: { width: 1280, height: 720 } });

const SCROLL_DISTANCE = 60;

const NESTINGS: Array<{ nesting: ShadowNesting, title: string }> = [
  { nesting: 'none', title: 'a scroller and a grid in the document' },
  { nesting: 'one', title: 'a scroller and a grid in one shadow root' },
  { nesting: 'two', title: 'a scroller in a shadow root around the grid\'s own shadow root' },
  { nesting: 'slotted', title: 'a scroller in a component\'s shadow root that the grid is slotted into' },
];

for (const { nesting, title } of NESTINGS) {
  test.describe(`popups follow ${title}`, { tag: [THEMES_TAG, BUNDLES_TAG, CROSS_BROWSER_TAG] }, () => {
    let grid: PopupShadowScrollPage;

    test.beforeEach(async({ page, theme, bundle }) => {
      grid = new PopupShadowScrollPage(page, theme, bundle);

      await grid.goto(nesting);
    });

    /**
     * Scrolls the scroller down and back up, and expects the popup to keep its distance from its anchor after
     * each scroll.
     *
     * @param {PopupName} popup The open popup.
     * @param {PopupAnchor} anchor What the popup is placed against.
     */
    const expectFollowsBothWays = async(popup: PopupName, anchor: PopupAnchor) => {
      const offset = await grid.offsetFromAnchor(popup, anchor);

      expect(offset).not.toBeNull();

      await grid.waitFrames();

      await grid.scrollScrollerBy(SCROLL_DISTANCE);
      await grid.expectKeepsOffset(popup, anchor, offset!);

      await grid.scrollScrollerBy(-SCROLL_DISTANCE);
      await grid.expectKeepsOffset(popup, anchor, offset!);
    };

    test('the comment editor moves with its cell', async() => {
      await grid.showComment(2, 1);
      await expectFollowsBothWays('comment', { cell: [2, 1] });
    });

    test('a multi-select list moves with its cell', async() => {
      await grid.openEditor(2, 2, 'multiSelectList');
      await expectFollowsBothWays('multiSelectList', { cell: [2, 2] });
    });

    test('a handsontable editor list moves with its cell', async() => {
      await grid.openEditor(2, 3, 'editorList');
      await expectFollowsBothWays('editorList', { cell: [2, 3] });
    });

    test('the context menu moves with the cell it opened on', async() => {
      await grid.openContextMenuOnCell(2, 1);
      await expectFollowsBothWays('contextMenu', { cell: [2, 1] });
    });

    test('the column menu moves with its header button', async() => {
      await grid.openColumnMenu(1);
      await expectFollowsBothWays('columnMenu', { headerButton: 1 });
    });

    test('a context menu opened at a point closes when the grid scrolls its own rows', async() => {
      // A menu with no anchor cannot follow the grid's content, so it closes on a scroll inside the grid. The
      // grid's own holder sits in the same root as the grid, so this is the scroll a listener on the document
      // alone never heard in a shadow root.
      await grid.openContextMenuAt(300, 120);
      await grid.scrollGridBy(100);

      await expect.poll(() => grid.isShown('contextMenu')).toBe(false);
    });
  });
}

test.describe('menus in the page follow a scroller in a shadow root around the grid\'s frame', {
  tag: [THEMES_TAG, BUNDLES_TAG, CROSS_BROWSER_TAG],
}, () => {
  let grid: PopupShadowScrollPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new PopupShadowScrollPage(page, theme, bundle);

    await grid.goto('frame');
  });

  // The menus render in a `uiContainer` of the page, outside the frame, so a scroll that moves the frame moves
  // their anchor and not them. The observer of the grid's box sees its own frame only, so the `scroll` event is
  // the one signal.
  for (const { popup, title, open, anchor } of [
    {
      popup: 'contextMenu' as const,
      title: 'the context menu moves with the cell it opened on',
      open: () => grid.openContextMenuOnCell(2, 1),
      anchor: { cell: [2, 1] as [number, number] },
    },
    {
      popup: 'columnMenu' as const,
      title: 'the column menu moves with its header button',
      open: () => grid.openColumnMenu(1),
      anchor: { headerButton: 1 },
    },
  ]) {
    test(title, async() => {
      await open();

      const offset = await grid.offsetFromAnchor(popup, anchor);

      expect(offset).not.toBeNull();

      await grid.scrollScrollerBy(SCROLL_DISTANCE);
      await grid.expectKeepsOffset(popup, anchor, offset!);

      await grid.scrollScrollerBy(-SCROLL_DISTANCE);
      await grid.expectKeepsOffset(popup, anchor, offset!);
    });
  }
});
