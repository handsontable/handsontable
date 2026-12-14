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
 * shown in the slot of a component whose own scroller is in its shadow root. A second scroller beside the
 * first, in the same root, holds nothing a popup is placed against, and its scroll must leave every popup in
 * place. The last block puts the grid in an iframe inside the scroller and its menus in the page around the
 * frame: the comment editor and the editor lists render inside the frame and move with it.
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

    const POPUP_CASES: Array<{
      popup: PopupName,
      title: string,
      open: () => Promise<void>,
      anchor: PopupAnchor,
    }> = [
      {
        popup: 'comment', title: 'the comment editor', open: () => grid.showComment(2, 1), anchor: { cell: [2, 1] },
      },
      {
        popup: 'multiSelectList',
        title: 'a multi-select list',
        open: () => grid.openEditor(2, 2, 'multiSelectList'),
        anchor: { cell: [2, 2] },
      },
      {
        popup: 'editorList',
        title: 'a handsontable editor list',
        open: () => grid.openEditor(2, 3, 'editorList'),
        anchor: { cell: [2, 3] },
      },
      {
        popup: 'contextMenu',
        title: 'the context menu',
        open: () => grid.openContextMenuOnCell(2, 1),
        anchor: { cell: [2, 1] },
      },
      {
        popup: 'columnMenu', title: 'the column menu', open: () => grid.openColumnMenu(1), anchor: { headerButton: 1 },
      },
    ];

    for (const { popup, title: popupTitle, open, anchor } of POPUP_CASES) {
      test(`${popupTitle} moves with its anchor`, async() => {
        await open();
        await expectFollowsBothWays(popup, anchor);
      });

      test(`${popupTitle} stays in place when a scroller beside the grid scrolls`, async() => {
        await open();

        const offset = await grid.offsetFromAnchor(popup, anchor);

        expect(offset).not.toBeNull();

        await grid.waitFrames();

        expect(await grid.scrollOtherScrollerBy(SCROLL_DISTANCE)).toBe(SCROLL_DISTANCE);
        await grid.expectKeepsOffset(popup, anchor, offset!);
      });
    }

    // In `slotted` the grid sits in the document, as in `none`, so a listener on the document heard its own
    // scroll before this change too: the case would prove nothing there.
    if (nesting !== 'slotted') {
      test('a context menu opened at a point closes when the grid scrolls its own rows', async() => {
        // A menu with no anchor cannot follow the grid's content, so it closes on a scroll inside the grid. The
        // grid's own holder sits in the same root as the grid, so this is the scroll a listener on the document
        // alone never heard in a shadow root.
        await grid.openContextMenuAt(300, 120);
        await grid.scrollGridBy(100);

        await expect.poll(() => grid.isShown('contextMenu')).toBe(false);
      });
    }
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
